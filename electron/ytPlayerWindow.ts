import { app, BrowserWindow, ipcMain, session } from 'electron';
import { ElectronBlocker } from '@ghostery/adblocker-electron';
import fs from 'node:fs';
import path from 'node:path';

export const YT_SESSION_PARTITION = 'persist:ytmusic';

const VALID_YT_COMMANDS = new Set(['load', 'play', 'pause', 'stop', 'seek', 'setVolume', 'setSpeed']);
const VIDEO_ID_RE = /^[a-zA-Z0-9_-]{6,32}$/;

function isAllowedYtNavigation(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:') return false;
    return (
      u.hostname === 'music.youtube.com' ||
      u.hostname === 'www.youtube.com' ||
      u.hostname === 'youtube.com' ||
      u.hostname === 'accounts.google.com' ||
      u.hostname.endsWith('.youtube.com')
    );
  } catch {
    return false;
  }
}

export interface YtPlayerCommand {
  cmd: 'load' | 'play' | 'pause' | 'stop' | 'seek' | 'setVolume' | 'setSpeed';
  videoId?: string;
  seconds?: number;
  volume?: number;
  muted?: boolean;
  speed?: number;
}

export interface YtPlayerEvent {
  type: 'state' | 'ended' | 'error';
  videoId: string;
  playing?: boolean;
  paused?: boolean;
  positionSec?: number;
  durationSec?: number;
  code?: number;
}

let blockerPromise: Promise<ElectronBlocker | null> | null = null;
let ytWin: BrowserWindow | null = null;
let initInFlight: Promise<void> | null = null;
let pageReady = false;
let activeTargetVideoId: string | null = null;
let lastLoadedVideoId: string | null = null;
let desiredVolume = 85;
let desiredMuted = false;
let desiredSpeed = 1;
let eventBroadcaster: ((ev: YtPlayerEvent) => void) | null = null;
let ipcWired = false;

export function setYtPlayerEventSink(sink: (ev: YtPlayerEvent) => void) {
  eventBroadcaster = sink;
  if (!ipcWired) {
    ipcWired = true;
    ipcMain.on('ytp:event', (ev, raw: YtPlayerEvent) => {
      if (!ytWin || ytWin.isDestroyed() || ev.sender !== ytWin.webContents) return;
      if (!raw || typeof raw !== 'object') return;
      if (!activeTargetVideoId || raw.videoId !== activeTargetVideoId) return;
      eventBroadcaster?.(raw);
    });
  }
}

export function ensureYtAdblocker(): Promise<ElectronBlocker | null> {
  if (!blockerPromise) {
    const cachePath = path.join(app.getPath('userData'), 'adblocker-engine.bin');
    blockerPromise = ElectronBlocker.fromPrebuiltAdsAndTracking(fetch, {
      path: cachePath,
      read: fs.promises.readFile,
      write: fs.promises.writeFile,
    })
      .then((blocker) => {
        blocker.enableBlockingInSession(session.fromPartition(YT_SESSION_PARTITION));
        return blocker;
      })
      .catch(() => null);
  }
  return blockerPromise;
}

async function execCmdOnPage(cmd: YtPlayerCommand): Promise<boolean> {
  if (!ytWin || ytWin.isDestroyed() || !pageReady) return false;
  try {
    const res = await ytWin.webContents.executeJavaScript(
      `typeof window.__amYtCmd === 'function' ? window.__amYtCmd(${JSON.stringify(cmd)}) : false;`
    );
    return Boolean(res);
  } catch {
    return false;
  }
}

async function ensureYtPlayerWindow(initialVideoId: string): Promise<void> {
  if (initInFlight) {
    await initInFlight;
    return;
  }
  if (ytWin && !ytWin.isDestroyed()) return;

  initInFlight = (async () => {
    await ensureYtAdblocker();
    if (ytWin && !ytWin.isDestroyed()) return;

    pageReady = false;
    const win = new BrowserWindow({
      show: false,
      width: 480,
      height: 360,
      webPreferences: {
        preload: path.join(__dirname, 'ytPreload.js'),
        partition: YT_SESSION_PARTITION,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: false,
      },
    });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (e, url) => {
      if (!isAllowedYtNavigation(url)) e.preventDefault();
    });
    ytWin = win;

    const cleanUa = win.webContents.userAgent.replace(/\sElectron\/\S+/g, '');
    win.webContents.setUserAgent(cleanUa);

    win.on('closed', () => {
      if (ytWin === win) {
        ytWin = null;
        pageReady = false;
        lastLoadedVideoId = null;
      }
    });

    try {
      await win.loadURL(`https://music.youtube.com/watch?v=${encodeURIComponent(initialVideoId)}`);
    } catch (err) {
      if (ytWin === win) {
        ytWin = null;
        pageReady = false;
        lastLoadedVideoId = null;
      }
      if (!win.isDestroyed()) win.destroy();
      throw err;
    }
    pageReady = true;

    for (let i = 0; i < 15; i++) {
      if (!ytWin || ytWin.isDestroyed()) return;
      if (!activeTargetVideoId) {
        await execCmdOnPage({ cmd: 'stop' });
        lastLoadedVideoId = null;
        return;
      }
      const target = activeTargetVideoId;
      const ok = await execCmdOnPage({
        cmd: 'load',
        videoId: target,
        volume: desiredVolume,
        muted: desiredMuted,
        speed: desiredSpeed,
      });
      if (ok) {
        lastLoadedVideoId = target;
        return;
      }
      await new Promise((r) => setTimeout(r, 200));
    }
  })().finally(() => {
    initInFlight = null;
  });

  await initInFlight;
}

export async function runYtPlayerCommand(cmd: YtPlayerCommand): Promise<void> {
  if (!cmd || typeof cmd !== 'object' || !VALID_YT_COMMANDS.has(cmd.cmd)) {
    throw new Error('Invalid YT player command');
  }
  if (typeof cmd.volume === 'number' && Number.isFinite(cmd.volume)) {
    desiredVolume = Math.max(0, Math.min(100, cmd.volume));
  }
  if (typeof cmd.muted === 'boolean') {
    desiredMuted = cmd.muted;
  }
  if (typeof cmd.speed === 'number' && Number.isFinite(cmd.speed)) {
    desiredSpeed = Math.max(0.25, Math.min(3.0, cmd.speed));
  }

  if (cmd.cmd === 'load' && cmd.videoId) {
    if (!VIDEO_ID_RE.test(cmd.videoId)) {
      throw new Error('Invalid YouTube videoId');
    }
    const firstLoad = !ytWin || ytWin.isDestroyed();
    activeTargetVideoId = cmd.videoId;
    if (firstLoad || initInFlight) {
      await ensureYtPlayerWindow(cmd.videoId);
      if (activeTargetVideoId && activeTargetVideoId !== lastLoadedVideoId) {
        const target = activeTargetVideoId;
        const ok = await execCmdOnPage({
          cmd: 'load',
          videoId: target,
          volume: desiredVolume,
          muted: desiredMuted,
          speed: desiredSpeed,
        });
        if (ok) lastLoadedVideoId = target;
      }
      return;
    }
    if (pageReady) {
      const switched = await execCmdOnPage({
        cmd: 'load',
        videoId: cmd.videoId,
        volume: desiredVolume,
        muted: desiredMuted,
        speed: desiredSpeed,
      });
      if (switched) {
        lastLoadedVideoId = cmd.videoId;
        return;
      }
    }
    pageReady = false;
    const win = ytWin;
    if (!win || win.isDestroyed()) {
      await ensureYtPlayerWindow(cmd.videoId);
      return;
    }
    try {
      await win.loadURL(`https://music.youtube.com/watch?v=${encodeURIComponent(cmd.videoId)}`);
    } catch (err) {
      if (ytWin === win) {
        ytWin = null;
        pageReady = false;
        lastLoadedVideoId = null;
      }
      if (!win.isDestroyed()) win.destroy();
      throw err;
    }
    pageReady = true;
    if (activeTargetVideoId) {
      const target = activeTargetVideoId;
      const ok = await execCmdOnPage({
        cmd: 'load',
        videoId: target,
        volume: desiredVolume,
        muted: desiredMuted,
        speed: desiredSpeed,
      });
      if (ok) lastLoadedVideoId = target;
    } else {
      await execCmdOnPage({ cmd: 'stop' });
      lastLoadedVideoId = null;
    }
    return;
  }

  if (cmd.cmd === 'stop') {
    activeTargetVideoId = null;
    lastLoadedVideoId = null;
    await execCmdOnPage({ cmd: 'stop' });
    return;
  }

  await execCmdOnPage(cmd);
}

export function reloadYtPlayerAuthSession() {
  if (!ytWin || ytWin.isDestroyed()) return;
  pageReady = false;
  activeTargetVideoId = null;
  lastLoadedVideoId = null;
  void ytWin.loadURL('https://music.youtube.com/');
}

export function destroyYtPlayerWindow() {
  activeTargetVideoId = null;
  lastLoadedVideoId = null;
  pageReady = false;
  if (ytWin && !ytWin.isDestroyed()) {
    ytWin.destroy();
  }
  ytWin = null;
}
