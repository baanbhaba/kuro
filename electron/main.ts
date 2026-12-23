import {
  app,
  BrowserWindow,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  nativeTheme,
  Notification,
  protocol,
  screen,
  session,
  shell,
  Tray,
} from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fetchOnlineCoverArtToTemp, fetchOnlineLyrics } from './enrichment';
import {
  stopYtProxyServer,
  ytGetAlbum,
  ytGetArtist,
  ytGetAuthStatus,
  ytGetExplore,
  ytGetHome,
  ytGetLibrary,
  ytGetLyrics,
  ytGetTrackLyrics,
  ytGetPlaylist,
  ytGetStreamUrl,
  ytGetUpNext,
  ytSearch,
  ytSetCookie,
} from './ytmusic';
import {
  destroyYtPlayerWindow,
  ensureYtAdblocker,
  reloadYtPlayerAuthSession,
  runYtPlayerCommand,
  setYtPlayerEventSink,
  YT_SESSION_PARTITION,
  type YtPlayerCommand,
} from './ytPlayerWindow';

function nativeAssetPath(file: string): string {
  const packaged = path.join(process.resourcesPath, 'native', file);
  if (app.isPackaged && fs.existsSync(packaged)) {
    return packaged;
  }
  return path.resolve(__dirname, '../electron/native', file);
}

function buildAssetPath(...segments: string[]): string {
  const packaged = path.join(process.resourcesPath, ...segments);
  if (app.isPackaged && fs.existsSync(packaged)) {
    return packaged;
  }
  return path.resolve(__dirname, '../build', ...segments);
}

// Load compiled Rust N-API addon (after single-instance lock so second instance exits immediately)
app.setName('music');
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.exit(0);
}

const nativePath = nativeAssetPath('native_core.node');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const native = require(nativePath);

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'art',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
    },
  },
]);

// Migrate legacy userData dir once if needed while keeping clean app identity
const userDataDir = path.join(app.getPath('appData'), 'kuro');
const prevUserDataDir = path.join(app.getPath('appData'), 'music-player');
const legacyUserDataDir = path.join(app.getPath('appData'), 'apple-music-player');
if (!fs.existsSync(path.join(userDataDir, 'library.sqlite3'))) {
  if (fs.existsSync(path.join(prevUserDataDir, 'library.sqlite3'))) {
    try {
      fs.renameSync(prevUserDataDir, userDataDir);
    } catch {
      // ignore if rename fails across mounts
    }
  }
}
if (!fs.existsSync(path.join(userDataDir, 'library.sqlite3')) && fs.existsSync(path.join(legacyUserDataDir, 'library.sqlite3'))) {
  try {
    fs.mkdirSync(userDataDir, { recursive: true });
    for (const f of ['library.sqlite3', 'library.sqlite3-wal', 'library.sqlite3-shm']) {
      const src = path.join(legacyUserDataDir, f);
      if (fs.existsSync(src)) fs.copyFileSync(src, path.join(userDataDir, f));
    }
    const legacyArt = path.join(legacyUserDataDir, 'art-cache');
    const newArt = path.join(userDataDir, 'art-cache');
    if (fs.existsSync(legacyArt) && !fs.existsSync(newArt)) {
      fs.cpSync(legacyArt, newArt, { recursive: true });
    }
  } catch {
    // ignore migration error
  }
}
app.setPath('userData', userDataDir);

interface MiniSnapshotLike {
  playing?: boolean;
  paused?: boolean;
  track?: { title?: string; artist?: string; loved?: boolean } | null;
}

let mainWindow: BrowserWindow | null = null;
let miniWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let trayFrames: Electron.NativeImage[] = [];
let trayFrameIdx = 0;
let trayAnimTimer: NodeJS.Timeout | null = null;
let isQuitting = false;
let lastMiniSnapshot: MiniSnapshotLike | null = null;

function shouldCloseToTray(): boolean {
  try {
    const raw = native.getSetting('closeToTray');
    if (!raw) return true;
    return JSON.parse(raw) !== false;
  } catch {
    return true;
  }
}

function getSavedMiniBounds(): { x?: number; y?: number } {
  try {
    const raw = native.getSetting('miniWindowBounds');
    if (!raw) return {};
    const parsed = JSON.parse(raw) as { x?: unknown; y?: unknown };
    if (typeof parsed.x !== 'number' || typeof parsed.y !== 'number') return {};
    if (!Number.isFinite(parsed.x) || !Number.isFinite(parsed.y)) return {};
    const x = Math.round(parsed.x);
    const y = Math.round(parsed.y);
    const onScreen = screen.getAllDisplays().some(
      (d) =>
        x >= d.workArea.x - 100 &&
        x < d.workArea.x + d.workArea.width &&
        y >= d.workArea.y - 40 &&
        y < d.workArea.y + d.workArea.height
    );
    return onScreen ? { x, y } : {};
  } catch {
    return {};
  }
}

function saveMiniBounds(win: BrowserWindow) {
  if (win.isDestroyed()) return;
  try {
    const { x, y } = win.getBounds();
    native.setSetting('miniWindowBounds', JSON.stringify({ x, y }));
  } catch {
    // ignore bounds persistence error
  }
}

function hardenAppWindowNavigation(win: BrowserWindow, devUrl: string | undefined) {
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e, url) => {
    if (devUrl && url.startsWith(devUrl)) return;
    e.preventDefault();
  });
}

function isMainSender(sender: Electron.WebContents): boolean {
  return Boolean(mainWindow && !mainWindow.isDestroyed() && sender === mainWindow.webContents);
}

function isAllowedUiSender(sender: Electron.WebContents): boolean {
  return (
    isMainSender(sender) ||
    Boolean(miniWindow && !miniWindow.isDestroyed() && sender === miniWindow.webContents)
  );
}

function assertMainSender(event: Electron.IpcMainInvokeEvent) {
  if (!isMainSender(event.sender)) {
    throw new Error('Unauthorized IPC sender');
  }
}

function artCacheDir(): string {
  return path.join(app.getPath('userData'), 'art-cache');
}

function dbPath(): string {
  return path.join(app.getPath('userData'), 'library.sqlite3');
}

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function createTrayIcon(): Electron.NativeImage {
  // Render a crisp 64x64 anti-aliased RGBA PNG tray icon (squircle + beamed music note)
  const size = 64;
  const raw = Buffer.alloc(size * (1 + size * 4));

  const distRoundedBox = (x: number, y: number, cx: number, cy: number, hw: number, hh: number, r: number) => {
    const qx = Math.abs(x - cx) - (hw - r);
    const qy = Math.abs(y - cy) - (hh - r);
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
  };

  const distSeg = (px: number, py: number, ax: number, ay: number, bx: number, by: number) => {
    const pax = px - ax, pay = py - ay;
    const bax = bx - ax, bay = by - ay;
    const h = Math.max(0, Math.min(1, (pax * bax + pay * bay) / (bax * bax + bay * bay)));
    return Math.hypot(pax - bax * h, pay - bay * h);
  };

  for (let y = 0; y < size; y++) {
    const rowOff = y * (1 + size * 4);
    raw[rowOff] = 0; // filter None
    for (let x = 0; x < size; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      const dBg = distRoundedBox(px, py, 32, 32, 29, 29, 14);
      const bgAlpha = Math.max(0, Math.min(1, 0.5 - dBg));

      let r = 0, g = 0, b = 0, a = 0;
      if (bgAlpha > 0) {
        const t = py / size;
        r = Math.round(255 * (1 - t) + 230 * t);
        g = Math.round(72 * (1 - t) + 24 * t);
        b = Math.round(112 * (1 - t) + 56 * t);
        a = bgAlpha;

        // Crisp white beamed music note inside squircle
        const dHead1 = Math.hypot((px - 22) * 0.9, (py - 44) * 1.15) - 5.8;
        const dHead2 = Math.hypot((px - 42) * 0.9, (py - 40) * 1.15) - 5.8;
        const dStem1 = distSeg(px, py, 26.5, 43, 26.5, 19) - 2.3;
        const dStem2 = distSeg(px, py, 46.5, 39, 46.5, 15) - 2.3;
        const dBeam = distSeg(px, py, 26.5, 19, 46.5, 15) - 3.6;

        const dNote = Math.min(dHead1, dHead2, dStem1, dStem2, dBeam);
        const noteAlpha = Math.max(0, Math.min(1, 0.5 - dNote));
        if (noteAlpha > 0) {
          r = Math.round(r * (1 - noteAlpha) + 255 * noteAlpha);
          g = Math.round(g * (1 - noteAlpha) + 255 * noteAlpha);
          b = Math.round(b * (1 - noteAlpha) + 255 * noteAlpha);
        }
      }

      const off = rowOff + 1 + x * 4;
      raw[off] = r;
      raw[off + 1] = g;
      raw[off + 2] = b;
      raw[off + 3] = Math.round(a * 255);
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
  return nativeImage.createFromBuffer(png);
}

function sendToAllWindows(channel: string, data: unknown) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, data);
  }
  if (miniWindow && !miniWindow.isDestroyed()) {
    miniWindow.webContents.send(channel, data);
  }
}

function getAppIcon(): Electron.NativeImage {
  const iconPath = buildAssetPath('icon.png');
  if (fs.existsSync(iconPath)) {
    const img = nativeImage.createFromPath(iconPath);
    if (!img.isEmpty()) return img;
  }
  return createTrayIcon();
}

function loadTrayFrames(): Electron.NativeImage[] {
  const dir = buildAssetPath('tray-frames');
  if (!fs.existsSync(dir)) return [];
  try {
    return fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.png'))
      .sort()
      .map((f) => nativeImage.createFromPath(path.join(dir, f)))
      .filter((img) => !img.isEmpty());
  } catch {
    return [];
  }
}

function setTrayPlaying(playing: boolean) {
  if (!tray || trayFrames.length <= 1) return;
  if (playing) {
    if (trayAnimTimer) return;
    trayAnimTimer = setInterval(() => {
      if (!tray || trayFrames.length === 0) return;
      trayFrameIdx = (trayFrameIdx + 1) % trayFrames.length;
      tray.setImage(trayFrames[trayFrameIdx]);
    }, 90);
  } else {
    if (trayAnimTimer) {
      clearInterval(trayAnimTimer);
      trayAnimTimer = null;
    }
    trayFrameIdx = 0;
    tray.setImage(trayFrames[0]);
  }
}

function createMainWindow() {
  const devUrl = process.env.VITE_DEV_SERVER_URL;
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 620,
    frame: false,
    backgroundColor: '#1c1c1e',
    title: 'music',
    icon: getAppIcon(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  hardenAppWindowNavigation(mainWindow, devUrl);

  if (devUrl) {
    void mainWindow.loadURL(devUrl);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.on('close', (e) => {
    if (!isQuitting) {
      if (tray && shouldCloseToTray()) {
        e.preventDefault();
        mainWindow?.hide();
      } else {
        isQuitting = true;
        if (miniWindow && !miniWindow.isDestroyed()) {
          miniWindow.close();
        }
      }
    }
  });

  mainWindow.on('enter-full-screen', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('window:fullScreenChanged', true);
    }
  });

  mainWindow.on('leave-full-screen', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('window:fullScreenChanged', false);
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function openMiniPlayer() {
  if (miniWindow && !miniWindow.isDestroyed()) {
    miniWindow.focus();
    return;
  }

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  const savedPos = getSavedMiniBounds();
  miniWindow = new BrowserWindow({
    width: 340,
    height: 112,
    ...(typeof savedPos.x === 'number' && typeof savedPos.y === 'number'
      ? { x: savedPos.x, y: savedPos.y }
      : {}),
    resizable: false,
    frame: false,
    alwaysOnTop: true,
    skipTaskbar: false,
    backgroundColor: '#1c1c1e',
    title: 'MiniPlayer',
    icon: getAppIcon(),
    webPreferences: {
      preload: path.join(__dirname, 'miniPreload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  hardenAppWindowNavigation(miniWindow, devUrl);

  if (devUrl) {
    void miniWindow.loadURL(`${devUrl}/miniplayer.html`);
  } else {
    void miniWindow.loadFile(path.join(__dirname, '../dist/miniplayer.html'));
  }

  miniWindow.webContents.once('did-finish-load', () => {
    if (lastMiniSnapshot && miniWindow && !miniWindow.isDestroyed()) {
      miniWindow.webContents.send('mini:stateUpdated', lastMiniSnapshot);
    }
  });

  let moveSaveTimer: NodeJS.Timeout | null = null;
  miniWindow.on('move', () => {
    if (!miniWindow || miniWindow.isDestroyed()) return;
    if (moveSaveTimer) clearTimeout(moveSaveTimer);
    moveSaveTimer = setTimeout(() => {
      if (miniWindow && !miniWindow.isDestroyed()) saveMiniBounds(miniWindow);
    }, 250);
  });

  miniWindow.on('close', () => {
    if (moveSaveTimer) clearTimeout(moveSaveTimer);
    if (miniWindow && !miniWindow.isDestroyed()) saveMiniBounds(miniWindow);
  });

  miniWindow.on('closed', () => {
    miniWindow = null;
  });
}

function updateTrayFromSnapshot() {
  if (!tray) return;
  const snap = lastMiniSnapshot;
  const trackTitle = snap?.track?.title?.trim();
  const trackArtist = snap?.track?.artist?.trim();
  const isPlaying = Boolean(snap?.playing && !snap?.paused);
  const nowPlayingText = trackTitle
    ? `${trackTitle}${trackArtist ? ` — ${trackArtist}` : ''}`
    : '';
  tray.setToolTip(nowPlayingText ? `Kuro · ${nowPlayingText}` : 'Kuro');

  const template: Electron.MenuItemConstructorOptions[] = [
    ...(nowPlayingText
      ? [
          {
            label: nowPlayingText.length > 48 ? `${nowPlayingText.slice(0, 47)}…` : nowPlayingText,
            enabled: false,
          },
          { type: 'separator' as const },
        ]
      : []),
    {
      label: 'Show Music',
      click: () => {
        if (!mainWindow) createMainWindow();
        mainWindow?.show();
        mainWindow?.focus();
      },
    },
    {
      label: 'Toggle MiniPlayer',
      click: () => {
        if (miniWindow && !miniWindow.isDestroyed()) {
          miniWindow.close();
        } else {
          openMiniPlayer();
        }
      },
    },
    { type: 'separator' },
    {
      label: isPlaying ? 'Pause' : 'Play',
      click: () => sendToAllWindows('mini:commandReceived', { action: 'playPause' }),
    },
    {
      label: 'Next Track',
      click: () => sendToAllWindows('mini:commandReceived', { action: 'next' }),
    },
    {
      label: 'Previous Track',
      click: () => sendToAllWindows('mini:commandReceived', { action: 'previous' }),
    },
    ...(snap?.track
      ? [
          {
            label: snap.track.loved ? 'Unfavorite Track' : 'Favorite Track',
            click: () => sendToAllWindows('mini:commandReceived', { action: 'toggleLove' }),
          },
        ]
      : []),
    { type: 'separator' },
    {
      label: 'Quit Music',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ];
  tray.setContextMenu(Menu.buildFromTemplate(template));
}

function setupTray() {
  try {
    trayFrames = loadTrayFrames();
    tray = new Tray(trayFrames[0] ?? getAppIcon());
    updateTrayFromSnapshot();
    tray.on('click', () => {
      if (!mainWindow) createMainWindow();
      if (mainWindow?.isVisible()) {
        mainWindow.focus();
      } else {
        mainWindow?.show();
      }
    });
  } catch {
    tray = null;
  }
}

async function syncYtCookiesFromSession(): Promise<boolean> {
  const ytSession = session.fromPartition(YT_SESSION_PARTITION);
  const cookies = await ytSession.cookies.get({ domain: 'youtube.com' });
  const hasAuth = cookies.some(
    (c) => (c.name === 'SAPISID' || c.name === '__Secure-3PAPISID') && Boolean(c.value)
  );
  if (!hasAuth) {
    ytSetCookie('');
    return false;
  }
  ytSetCookie(cookies.map((c) => `${c.name}=${c.value}`).join('; '));
  return true;
}

let ytAuthWindow: BrowserWindow | null = null;
let ytAuthPromise: Promise<void> | null = null;

function openGoogleSignInWindow(): Promise<void> {
  if (ytAuthWindow && !ytAuthWindow.isDestroyed()) {
    ytAuthWindow.focus();
    return ytAuthPromise ?? Promise.resolve();
  }
  ytAuthPromise = new Promise<void>((resolve) => {
    const parentWin =
      mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible() ? mainWindow : undefined;
    const authWin = new BrowserWindow({
      width: 520,
      height: 720,
      title: 'Sign in with Google — music',
      icon: getAppIcon(),
      autoHideMenuBar: true,
      parent: parentWin,
      backgroundColor: '#121216',
      webPreferences: {
        partition: YT_SESSION_PARTITION,
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
      },
    });
    authWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    authWin.webContents.on('will-navigate', (e, url) => {
      try {
        const u = new URL(url);
        const ok =
          u.protocol === 'https:' &&
          (u.hostname.endsWith('.google.com') ||
            u.hostname === 'google.com' ||
            u.hostname.endsWith('.youtube.com') ||
            u.hostname === 'youtube.com' ||
            u.hostname.endsWith('.gstatic.com'));
        if (!ok) e.preventDefault();
      } catch {
        e.preventDefault();
      }
    });
    ytAuthWindow = authWin;

    const cleanUa = authWin.webContents.userAgent.replace(/\sElectron\/\S+/g, '');
    authWin.webContents.setUserAgent(cleanUa);

    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      ytAuthWindow = null;
      ytAuthPromise = null;
      if (!authWin.isDestroyed()) authWin.close();
      resolve();
    };

    const checkSignedIn = async (navUrl?: string) => {
      if (finished) return;
      if (navUrl && !/^https:\/\/(music|www)\.youtube\.com\//.test(navUrl)) return;
      if (await syncYtCookiesFromSession()) {
        finish();
      }
    };

    authWin.webContents.on('did-navigate', (_, url) => void checkSignedIn(url));
    authWin.webContents.on('did-finish-load', () => void checkSignedIn(authWin.webContents.getURL()));
    authWin.on('closed', () => {
      finished = true;
      ytAuthWindow = null;
      ytAuthPromise = null;
      resolve();
    });

    void authWin.loadURL(
      'https://accounts.google.com/ServiceLogin?service=youtube&continue=https%3A%2F%2Fmusic.youtube.com%2F'
    );
  });
  return ytAuthPromise;
}

function getDialogParent(): BrowserWindow | undefined {
  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible()) {
    return mainWindow;
  }
  const focused = BrowserWindow.getFocusedWindow();
  return focused && !focused.isDestroyed() ? focused : undefined;
}

function parseBoolSetting(raw: string | null | undefined): boolean {
  if (!raw) return false;
  try {
    return JSON.parse(raw) === true;
  } catch {
    return false;
  }
}

function parseStringSetting(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const val = JSON.parse(raw);
    return typeof val === 'string' ? val : null;
  } catch {
    return null;
  }
}

function applyElectronThemeSource(mode: string | null | undefined): 'dark' | 'light' {
  if (mode === 'light') {
    nativeTheme.themeSource = 'light';
  } else if (mode === 'dark') {
    nativeTheme.themeSource = 'dark';
  } else {
    nativeTheme.themeSource = 'system';
  }
  return nativeTheme.shouldUseDarkColors ? 'dark' : 'light';
}

function decodeLrcBuffer(buf: Buffer): string {
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
    return buf.subarray(2).toString('utf16le');
  }
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    const swapped = Buffer.from(buf.subarray(2));
    for (let i = 0; i + 1 < swapped.length; i += 2) {
      const tmp = swapped[i];
      swapped[i] = swapped[i + 1];
      swapped[i + 1] = tmp;
    }
    return swapped.toString('utf16le');
  }
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
    return buf.subarray(3).toString('utf8');
  }
  return buf.toString('utf8');
}

function readLocalSidecarLrc(audioFilePath: string): { content: string; mtimeMs: number } | null {
  try {
    const dir = path.dirname(audioFilePath);
    const ext = path.extname(audioFilePath);
    const stem = path.basename(audioFilePath, ext);
    const fullName = path.basename(audioFilePath);

    const candidates = [
      path.join(dir, `${stem}.lrc`),
      path.join(dir, `${stem}.LRC`),
      path.join(dir, `${fullName}.lrc`),
    ];

    let chosenPath: string | null = null;
    for (const c of candidates) {
      if (fs.existsSync(c) && fs.statSync(c).isFile()) {
        chosenPath = c;
        break;
      }
    }

    if (!chosenPath && fs.existsSync(dir)) {
      const targetStemLrc = `${stem.toLowerCase()}.lrc`;
      const targetFullLrc = `${fullName.toLowerCase()}.lrc`;
      for (const entry of fs.readdirSync(dir)) {
        const low = entry.toLowerCase();
        if (low === targetStemLrc || low === targetFullLrc) {
          const full = path.join(dir, entry);
          if (fs.statSync(full).isFile()) {
            chosenPath = full;
            break;
          }
        }
      }
    }

    if (!chosenPath) return null;
    const stat = fs.statSync(chosenPath);
    const content = decodeLrcBuffer(fs.readFileSync(chosenPath)).replace(/^\uFEFF/, '');
    if (!content.trim()) return null;
    return { content, mtimeMs: stat.mtimeMs };
  } catch {
    return null;
  }
}

function setupIpcHandlers() {
  const handleMain = <TArgs extends unknown[], TRes>(
    channel: string,
    handler: (ev: Electron.IpcMainInvokeEvent, ...args: TArgs) => TRes
  ) => {
    ipcMain.handle(channel, (ev, ...args) => {
      assertMainSender(ev);
      return handler(ev, ...(args as TArgs));
    });
  };

  // Library & Scanner
  handleMain('native:getLibraries', () => native.getLibraries());
  handleMain('native:addLibraryFolder', (_, p: string) => native.addLibraryFolder(p));
  handleMain('native:removeLibraryFolder', (_, p: string) => native.removeLibraryFolder(p));
  handleMain('native:scanLibraryFolder', (_, p: string) => native.scanLibraryFolder(p));
  handleMain('native:rescanAllLibraries', () => native.rescanAllLibraries());
  handleMain('native:importAudioFiles', (_, paths: string[]) => native.importAudioFiles(paths));
  handleMain('native:findMissingAndDuplicateTracks', () => native.findMissingAndDuplicateTracks());
  handleMain('native:getListeningStats', () => native.getListeningStats());

  // Queries
  handleMain('native:getAllTracks', () => native.getAllTracks());
  handleMain('native:getTrackById', (_, id: number) => native.getTrackById(id));
  handleMain('native:searchTracks', (_, q: string, limit?: number) => native.searchTracks(q, limit));
  handleMain('native:getAlbums', (_, comp?: boolean, limit?: number) => native.getAlbums(comp, limit));
  handleMain('native:getRecentlyAddedAlbums', (_, limit?: number) => native.getRecentlyAddedAlbums(limit));
  handleMain('native:getAlbumTracks', (_, album: string, artist: string) => native.getAlbumTracks(album, artist));
  handleMain('native:getArtists', () => native.getArtists());
  handleMain('native:getArtistDetail', (_, artist: string) => native.getArtistDetail(artist));
  handleMain('native:getGenres', () => native.getGenres());
  handleMain('native:getComposers', () => native.getComposers());
  handleMain('native:getHomeData', () => native.getHomeData());
  handleMain('native:getRadioTracks', (_, st: string, sv: string, limit?: number) =>
    native.getRadioTracks(st, sv, limit)
  );

  // Track actions
  handleMain('native:setTrackLoved', (_, id: number, loved: boolean) => native.setTrackLoved(id, loved));
  handleMain('native:setTrackRating', (_, id: number, rating: number) => native.setTrackRating(id, rating));
  handleMain('native:recordPlay', (_, id: number, completed: boolean) => native.recordPlay(id, completed));
  handleMain('native:deleteTracks', (_, ids: number[]) => native.deleteTracks(ids));
  handleMain('native:updateTrackMetadata', (_, id: number, upd: Record<string, unknown>, write?: boolean) =>
    native.updateTrackMetadata(id, upd, write)
  );
  handleMain('native:analyzeTrackLoudness', (_, id: number) => native.analyzeTrackLoudness(id));

  // Playlists
  handleMain('native:getPlaylists', () => native.getPlaylists());
  handleMain('native:getPlaylistTracks', (_, id: number) => native.getPlaylistTracks(id));
  handleMain('native:evaluateSmartPlaylist', (_, rulesJson: string) => native.evaluateSmartPlaylist(rulesJson));
  handleMain(
    'native:createPlaylist',
    (_, name: string, desc: string, kind: string, parentId: number | null, rules: string) =>
      native.createPlaylist(name, desc, kind, parentId, rules)
  );
  handleMain('native:updatePlaylist', (_, id: number, name: string, desc: string, rules: string) =>
    native.updatePlaylist(id, name, desc, rules)
  );
  handleMain('native:duplicatePlaylist', (_, id: number) => native.duplicatePlaylist(id));
  handleMain('native:deletePlaylist', (_, id: number) => native.deletePlaylist(id));
  handleMain('native:addTracksToPlaylist', (_, id: number, tids: number[]) =>
    native.addTracksToPlaylist(id, tids)
  );
  handleMain('native:removeTrackFromPlaylist', (_, id: number, pos: number) =>
    native.removeTrackFromPlaylist(id, pos)
  );
  handleMain('native:reorderPlaylistTracks', (_, id: number, tids: number[]) =>
    native.reorderPlaylistTracks(id, tids)
  );
  handleMain('native:exportPlaylistFile', (_, id: number, fmt: string, outPath: string) =>
    native.exportPlaylistFile(id, fmt, outPath)
  );
  handleMain('native:importPlaylistFile', (_, filePath: string) => native.importPlaylistFile(filePath));

  // Playback & DSP
  handleMain('native:playTrack', (_, id: number, preferAlbum?: boolean) =>
    native.playTrack(id, preferAlbum)
  );
  handleMain('native:setNextTrack', (_, id: number | null, preferAlbum?: boolean) =>
    native.setNextTrack(id, preferAlbum)
  );
  handleMain('native:setNextStream', (_, virtualId: number | null, url: string | null) =>
    native.setNextStream(virtualId, url)
  );
  handleMain('native:pausePlayback', () => native.pausePlayback());
  handleMain('native:resumePlayback', () => native.resumePlayback());
  handleMain('native:togglePause', () => native.togglePause());
  handleMain('native:stopPlayback', () => native.stopPlayback());
  handleMain('native:seekPlayback', (_, s: number) => native.seekPlayback(s));
  handleMain('native:setVolume', (_, v: number, muted: boolean) => native.setVolume(v, muted));
  handleMain('native:setCrossfade', (_, s: number) => native.setCrossfade(s));
  handleMain('native:setEqualizer', (_, en: boolean, pre: number, bands: number[]) =>
    native.setEqualizer(en, pre, bands)
  );
  handleMain('native:setSoundCheck', (_, en: boolean) => native.setSoundCheck(en));
  handleMain('native:setPlaybackSpeed', (_, speed: number) => native.setPlaybackSpeed(speed));
  handleMain('native:setDspOptions', (_, mono: boolean, balance: number) =>
    native.setDspOptions(mono, balance)
  );
  handleMain('native:getEqPresets', () => native.getEqPresets());
  handleMain('native:saveEqPreset', (_, name: string, pre: number, bands: number[]) =>
    native.saveEqPreset(name, pre, bands)
  );
  handleMain('native:deleteEqPreset', (_, id: number) => native.deleteEqPreset(id));
  handleMain('native:getAudioDevices', () => native.getAudioDevices());
  handleMain('native:setAudioDevice', (_, dev: string) => native.setAudioDevice(dev));
  handleMain('native:getPlaybackState', () => native.getPlaybackState());

  // Settings & MPRIS
  handleMain('native:getSetting', (_, key: string) => native.getSetting(key));
  handleMain('native:setSetting', (_, key: string, val: string) => native.setSetting(key, val));
  handleMain(
    'native:updateMprisState',
    (_, status: string, loop: string, shuffle: boolean, vol: number, pos: number, tid: number | null) =>
      native.updateMprisState(status, loop, shuffle, vol, pos, tid)
  );
  handleMain(
    'native:updateMprisStreamState',
    (
      _,
      status: string,
      loop: string,
      shuffle: boolean,
      vol: number,
      pos: number,
      tid: number,
      title: string,
      artist: string,
      album: string,
      artUrl: string,
      durationMs: number
    ) =>
      native.updateMprisStreamState(
        status,
        loop,
        shuffle,
        vol,
        pos,
        tid,
        title,
        artist,
        album,
        artUrl,
        durationMs
      )
  );

  // YouTube Music InnerTube
  handleMain('yt:getAuthStatus', async () => {
    await syncYtCookiesFromSession();
    return ytGetAuthStatus();
  });
  handleMain('yt:signIn', async () => {
    await openGoogleSignInWindow();
    await syncYtCookiesFromSession();
    reloadYtPlayerAuthSession();
    return ytGetAuthStatus();
  });
  handleMain('yt:signOut', async () => {
    const ytSession = session.fromPartition(YT_SESSION_PARTITION);
    const all = await ytSession.cookies.get({});
    for (const c of all) {
      if (/youtube\.com$|google\.com$/i.test(c.domain || '')) {
        const host = (c.domain || '').replace(/^\./, '');
        const url = `${c.secure ? 'https' : 'http'}://${host}${c.path || '/'}`;
        await ytSession.cookies.remove(url, c.name).catch(() => undefined);
      }
    }
    ytSetCookie('');
    reloadYtPlayerAuthSession();
    return ytGetAuthStatus();
  });
  handleMain('yt:getHome', () => ytGetHome());
  handleMain('yt:getExplore', () => ytGetExplore());
  handleMain('yt:getLibrary', () => ytGetLibrary());
  handleMain('yt:search', (_, query: string) => ytSearch(query));
  handleMain('yt:getAlbum', (_, browseId: string) => ytGetAlbum(browseId));
  handleMain('yt:getArtist', (_, browseId: string) => ytGetArtist(browseId));
  handleMain('yt:getPlaylist', (_, browseId: string) => ytGetPlaylist(browseId));
  handleMain('yt:getLyrics', (_, videoId: string) => ytGetLyrics(videoId));
  handleMain(
    'yt:getTrackLyrics',
    (
      _,
      payload: {
        videoId: string;
        artist: string;
        title: string;
        album: string;
        durationSec: number;
        forceRefresh?: boolean;
      }
    ) => ytGetTrackLyrics(payload)
  );
  handleMain('yt:getUpNext', (_, videoId: string) => ytGetUpNext(videoId));
  handleMain('yt:getStreamUrl', (_, videoId: string) => ytGetStreamUrl(videoId));
  handleMain('yt:playerCmd', (_, cmd: YtPlayerCommand) => runYtPlayerCommand(cmd));

  handleMain('theme:setSource', (_, mode: 'dark' | 'light' | 'auto') =>
    applyElectronThemeSource(mode)
  );
  handleMain('theme:getResolved', () =>
    nativeTheme.shouldUseDarkColors ? 'dark' : 'light'
  );

  handleMain('tracks:syncLocalLyrics', async (_, trackId: number) => {
    const track = native.getTrackById(trackId);
    if (!track || !track.filePath) return null;
    const sidecar = readLocalSidecarLrc(track.filePath);
    if (!sidecar) return null;

    let audioMtimeMs = 0;
    try {
      audioMtimeMs = fs.statSync(track.filePath).mtimeMs;
    } catch {
      audioMtimeMs = 0;
    }

    const existing = track.lyricsSyncedLrc ?? '';
    const isMissingSynced = !existing.trim();
    const sidecarNewer = sidecar.mtimeMs > audioMtimeMs;
    if (!isMissingSynced && !(sidecarNewer && sidecar.content !== existing)) {
      return null;
    }

    return native.updateTrackMetadata(
      trackId,
      { lyricsSyncedLrc: sidecar.content },
      false
    );
  });

  // Opt-in Online Enrichment
  handleMain('enrichment:fetchLyrics', async (_, trackId: number) => {
    const enabled = parseBoolSetting(native.getSetting('onlineEnrichment'));
    if (!enabled) return null;

    const track = native.getTrackById(trackId);
    if (!track) return null;
    const res = await fetchOnlineLyrics(
      track.artist,
      track.title,
      track.album,
      track.durationMs / 1000
    );
    if (!res) return null;

    const updated = await native.updateTrackMetadata(
      trackId,
      {
        lyricsSyncedLrc: res.syncedLyrics || undefined,
        lyricsPlain: res.plainLyrics || undefined,
      },
      false
    );
    return updated;
  });

  handleMain('enrichment:fetchAlbumArt', async (_, album: string, artist: string) => {
    const enabled = parseBoolSetting(native.getSetting('onlineEnrichment'));
    if (!enabled) return false;

    const tmpPath = await fetchOnlineCoverArtToTemp(artist, album);
    if (!tmpPath) return false;

    const tracks = native.getAlbumTracks(album, artist);
    if (!Array.isArray(tracks) || tracks.length === 0) {
      try {
        fs.unlinkSync(tmpPath);
      } catch {}
      return false;
    }
    let updatedAny = false;
    for (const t of tracks) {
      try {
        await native.updateTrackMetadata(t.id, { artworkFilePath: tmpPath }, false);
        updatedAny = true;
      } catch {
        // continue remaining tracks
      }
    }
    try {
      fs.unlinkSync(tmpPath);
    } catch {
      // ignore cleanup errors
    }
    return updatedAny;
  });

  // Dialogs
  handleMain('dialog:pickFolder', async () => {
    const win = getDialogParent();
    const opts: Electron.OpenDialogOptions = { properties: ['openDirectory'] };
    const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
    return res.canceled ? null : res.filePaths[0] ?? null;
  });

  handleMain('dialog:pickImageFile', async () => {
    const win = getDialogParent();
    const opts: Electron.OpenDialogOptions = {
      properties: ['openFile'],
      filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp'] }],
    };
    const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
    return res.canceled ? null : res.filePaths[0] ?? null;
  });

  handleMain('dialog:pickPlaylistFile', async () => {
    const win = getDialogParent();
    const opts: Electron.OpenDialogOptions = {
      properties: ['openFile'],
      filters: [{ name: 'Playlists', extensions: ['m3u', 'm3u8', 'pls', 'xml'] }],
    };
    const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
    return res.canceled ? null : res.filePaths[0] ?? null;
  });

  handleMain('dialog:savePlaylist', async (_, defaultName: string, format: 'm3u8' | 'pls') => {
    const win = getDialogParent();
    const opts: Electron.SaveDialogOptions = {
      defaultPath: `${defaultName}.${format}`,
      filters: [{ name: format.toUpperCase(), extensions: [format] }],
    };
    const res = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts);
    return res.canceled ? null : res.filePath ?? null;
  });

  handleMain('shell:showInFolder', (_, filePath: string) => {
    if (typeof filePath !== 'string' || !path.isAbsolute(filePath) || !fs.existsSync(filePath)) {
      throw new Error('Invalid file path');
    }
    shell.showItemInFolder(filePath);
  });

  // Window & MiniPlayer
  ipcMain.on('window:minimize', (ev) => {
    if (isMainSender(ev.sender)) mainWindow?.minimize();
  });
  ipcMain.on('window:maximize', (ev) => {
    if (!isMainSender(ev.sender) || !mainWindow) return;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  });
  ipcMain.on('window:setFullScreen', (ev, enabled: boolean) => {
    if (!isMainSender(ev.sender) || !mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.setFullScreen(Boolean(enabled));
  });
  ipcMain.on('window:close', (ev) => {
    if (!isMainSender(ev.sender)) return;
    if (tray && shouldCloseToTray()) {
      mainWindow?.hide();
    } else {
      isQuitting = true;
      app.quit();
    }
  });

  ipcMain.handle('window:toggleMiniPlayer', (ev) => {
    if (!isAllowedUiSender(ev.sender)) {
      throw new Error('Unauthorized IPC sender');
    }
    if (miniWindow && !miniWindow.isDestroyed()) {
      miniWindow.close();
      return false;
    }
    openMiniPlayer();
    return true;
  });

  ipcMain.on('window:resizeMiniPlayer', (ev, expanded: boolean) => {
    if (!isAllowedUiSender(ev.sender)) return;
    if (miniWindow && !miniWindow.isDestroyed()) {
      const h = expanded ? 430 : 112;
      miniWindow.setResizable(true);
      miniWindow.setMinimumSize(340, h);
      miniWindow.setMaximumSize(340, h);
      miniWindow.setSize(340, h);
      miniWindow.setResizable(false);
    }
  });

  ipcMain.on('mini:syncState', (ev, snapshot: MiniSnapshotLike) => {
    if (!isMainSender(ev.sender)) return;
    lastMiniSnapshot = snapshot;
    updateTrayFromSnapshot();
    if (miniWindow && !miniWindow.isDestroyed()) {
      miniWindow.webContents.send('mini:stateUpdated', snapshot);
    }
  });

  ipcMain.on('mini:requestState', (event) => {
    if (!isAllowedUiSender(event.sender)) return;
    if (lastMiniSnapshot && !event.sender.isDestroyed()) {
      event.sender.send('mini:stateUpdated', lastMiniSnapshot);
    }
  });

  ipcMain.on('mini:command', (ev, cmd: { action: string; payload?: unknown }) => {
    if (!isAllowedUiSender(ev.sender)) return;
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('mini:commandReceived', cmd);
    }
  });

  ipcMain.on('os:notifyTrack', (ev, { title, body, artHash }: { title: string; body: string; artHash: string }) => {
    if (!isMainSender(ev.sender) || !Notification.isSupported()) return;
    let iconPath = (() => {
      if (!artHash || !/^[a-f0-9]+$/i.test(artHash)) return '';
      const jpg = path.join(artCacheDir(), `${artHash}_thumb.jpg`);
      if (fs.existsSync(jpg)) return jpg;
      const webp = path.join(artCacheDir(), `${artHash}_thumb.webp`);
      return fs.existsSync(webp) ? webp : '';
    })();
    const icon = iconPath && fs.existsSync(iconPath) ? nativeImage.createFromPath(iconPath) : getAppIcon();
    new Notification({ title, body, icon, silent: true }).show();
  });
}

if (gotSingleInstanceLock) {
  app.on('second-instance', () => {
    if (!mainWindow) createMainWindow();
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

app.whenReady().then(() => {
  if (!gotSingleInstanceLock) return;
  const artDir = artCacheDir();
  fs.mkdirSync(artDir, { recursive: true });

  // Serve cached cover art securely via art://thumb/<hash> or art://full/<hash>
  protocol.handle('art', async (req) => {
    const url = new URL(req.url);
    const kind = url.hostname;
    if (kind !== 'thumb' && kind !== 'full') {
      return new Response('Not Found', { status: 404 });
    }
    const hash = url.pathname.replace(/^\/+/, '').replace(/\.(jpg|webp)$/, '');
    if (!/^[a-f0-9]{16,64}$/i.test(hash)) {
      return new Response('Not Found', { status: 404 });
    }
    const base = kind === 'full' ? hash : `${hash}_thumb`;
    const jpgPath = path.join(artDir, `${base}.jpg`);
    const webpPath = path.join(artDir, `${base}.webp`);
    let filePath = '';
    let contentType = 'image/jpeg';
    if (fs.existsSync(jpgPath)) {
      filePath = jpgPath;
      contentType = 'image/jpeg';
    } else if (fs.existsSync(webpPath)) {
      filePath = webpPath;
      contentType = 'image/webp';
    } else {
      return new Response('Not Found', { status: 404 });
    }
    try {
      const buf = await fs.promises.readFile(filePath);
      return new Response(buf, {
        status: 200,
        headers: {
          'Content-Type': contentType,
          'Cache-Control': 'public, max-age=31536000, immutable',
        },
      });
    } catch {
      return new Response('Not Found', { status: 404 });
    }
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  const cspPolicy = devUrl
    ? `default-src 'self' ${devUrl} ws://localhost:*; script-src 'self' 'unsafe-inline' 'unsafe-eval' ${devUrl}; style-src 'self' 'unsafe-inline' ${devUrl}; img-src 'self' art: data: blob: https:; font-src 'self' data: ${devUrl}; media-src 'self' blob: http://127.0.0.1:*; connect-src 'self' ${devUrl} ws://localhost:*;`
    : "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' art: data: blob: https:; font-src 'self' data:; media-src 'self' blob: http://127.0.0.1:*; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none';";

  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const isAppDoc = details.url.startsWith('file://') || (devUrl && details.url.startsWith(devUrl));
    if (!isAppDoc) {
      callback({ responseHeaders: details.responseHeaders });
      return;
    }
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [cspPolicy],
      },
    });
  });

  process.env.AM_AUDIO_WORKER_PATH = nativeAssetPath('audio-worker');
  native.initCore(dbPath(), artDir, (jsonStr: string) => {
    try {
      const parsed = JSON.parse(jsonStr) as { type?: string; payload?: { playing?: boolean; paused?: boolean } };
      if (parsed.type === 'playback:state' && parsed.payload) {
        setTrayPlaying(Boolean(parsed.payload.playing && !parsed.payload.paused));
      } else if (parsed.type === 'playback:ended') {
        setTrayPlaying(false);
      }
      sendToAllWindows('native:event', parsed);
    } catch {
      // ignore malformed event
    }
  });

  void syncYtCookiesFromSession();
  void ensureYtAdblocker();
  setYtPlayerEventSink((ev) => {
    if (ev.type === 'state') {
      setTrayPlaying(Boolean(ev.playing && !ev.paused));
    } else if (ev.type === 'ended' || ev.type === 'error') {
      setTrayPlaying(false);
    }
    sendToAllWindows('yt:playerEvent', ev);
  });
  applyElectronThemeSource(parseStringSetting(native.getSetting('theme')) ?? 'dark');
  nativeTheme.on('updated', () => {
    sendToAllWindows('theme:updated', nativeTheme.shouldUseDarkColors ? 'dark' : 'light');
  });

  setupIpcHandlers();
  createMainWindow();
  setupTray();

  try {
    globalShortcut.register('MediaPlayPause', () => {
      sendToAllWindows('mini:commandReceived', { action: 'playPause' });
    });
    globalShortcut.register('MediaNextTrack', () => {
      sendToAllWindows('mini:commandReceived', { action: 'next' });
    });
    globalShortcut.register('MediaPreviousTrack', () => {
      sendToAllWindows('mini:commandReceived', { action: 'previous' });
    });
    globalShortcut.register('MediaStop', () => {
      sendToAllWindows('mini:commandReceived', { action: 'stop' });
    });
  } catch {
    // Global shortcut registration may fail under certain Wayland compositors; MPRIS handles media keys there.
  }
});

app.on('before-quit', () => {
  isQuitting = true;
  if (trayAnimTimer) {
    clearInterval(trayAnimTimer);
    trayAnimTimer = null;
  }
  tray?.destroy();
  tray = null;
  globalShortcut.unregisterAll();
  destroyYtPlayerWindow();
  stopYtProxyServer();
  native.shutdownCore();
});

app.on('window-all-closed', () => {
  if (!tray || !shouldCloseToTray() || isQuitting) {
    app.quit();
  }
});
