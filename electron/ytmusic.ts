import crypto from 'node:crypto';
import http from 'node:http';
import vm from 'node:vm';
import { Innertube, Platform } from 'youtubei.js';
import { fetchOnlineLyrics } from './enrichment';

const PROXY_TOKEN = crypto.randomBytes(16).toString('hex');

Platform.shim.eval = async (data, env) => {
  const props: string[] = [];
  if (env.n) props.push(`n: exportedVars.nFunction(${JSON.stringify(env.n)})`);
  if (env.sig) props.push(`sig: exportedVars.sigFunction(${JSON.stringify(env.sig)})`);
  const code = `(() => { ${data.output}\nreturn { ${props.join(', ')} }; })()`;
  return vm.runInNewContext(code, {}, { timeout: 2000 });
};

const IOS_UA =
  'com.google.ios.youtube/19.29.1 (iPhone16,2; U; CPU iOS 17_5_1 like Mac OS X;)';

export interface YtTrack {
  id: number; // deterministic negative id so it never collides with SQLite track ids
  videoId: string;
  title: string;
  artist: string;
  artistBrowseId?: string;
  album: string;
  albumBrowseId?: string;
  durationMs: number;
  artUrl: string;
  codec: string;
  bitrateKbps: number;
}

export interface YtCardItem {
  kind: 'song' | 'album' | 'artist' | 'playlist' | 'video';
  id: string; // videoId or browseId
  title: string;
  subtitle: string;
  artUrl: string;
  artistBrowseId?: string;
  albumBrowseId?: string;
  durationMs?: number;
}

export interface YtSection {
  title: string;
  items: YtCardItem[];
}

export interface YtSearchResults {
  songs: YtTrack[];
  albums: YtCardItem[];
  artists: YtCardItem[];
  playlists: YtCardItem[];
}

export interface YtAlbumDetail {
  browseId: string;
  title: string;
  artist: string;
  artistBrowseId?: string;
  year: string;
  subtitle: string;
  artUrl: string;
  tracks: YtTrack[];
}

export interface YtArtistDetail {
  browseId: string;
  name: string;
  artUrl: string;
  description: string;
  topSongs: YtTrack[];
  albums: YtCardItem[];
  singles: YtCardItem[];
  related: YtCardItem[];
}

export interface YtPlaylistDetail {
  browseId: string;
  title: string;
  subtitle: string;
  artUrl: string;
  tracks: YtTrack[];
}

export interface YtAuthStatus {
  signedIn: boolean;
  accountName: string;
  accountHandle: string;
  avatarUrl: string;
}

interface CachedStream {
  url: string;
  totalLen: number;
  mimeType: string;
  expiresAt: number;
}

let ytPromise: Promise<Innertube> | null = null;
let anonYtPromise: Promise<Innertube> | null = null;
let currentCookie = '';
const streamCache = new Map<string, CachedStream>();
let proxyServer: http.Server | null = null;
let proxyPort = 0;

export function virtualIdForVideo(videoId: string): number {
  let h = 2166136261;
  for (let i = 0; i < videoId.length; i++) {
    h ^= videoId.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const pos = (h >>> 0) || 1;
  return -pos;
}

function upgradeThumb(url: string | undefined): string {
  if (!url) return '';
  return url
    .replace(/=w\d+-h\d+/g, '=w544-h544')
    .replace(/=s\d+-c/g, '=s544-c');
}

function pickThumb(thumbs: unknown): string {
  let arr: unknown[] | undefined;
  if (Array.isArray(thumbs)) {
    arr = thumbs;
  } else if (thumbs && typeof thumbs === 'object') {
    const obj = thumbs as { contents?: unknown; thumbnails?: unknown };
    if (Array.isArray(obj.contents)) arr = obj.contents;
    else if (Array.isArray(obj.thumbnails)) arr = obj.thumbnails;
  }
  if (!arr || arr.length === 0) return '';
  const best = arr[arr.length - 1] as { url?: string } | undefined;
  return upgradeThumb(best?.url);
}

function getItemThumbs(item: Record<string, unknown>): unknown {
  return item.thumbnails ?? item.thumbnail;
}

function extractText(val: unknown): string {
  if (!val) return '';
  if (typeof val === 'string') return val;
  if (typeof val === 'object' && val !== null) {
    const o = val as { text?: string; name?: string; runs?: Array<{ text?: string }> };
    if (typeof o.text === 'string') return o.text;
    if (typeof o.name === 'string') return o.name;
    if (Array.isArray(o.runs)) return o.runs.map((r) => r.text ?? '').join('');
  }
  return '';
}

export function ytSetCookie(cookie: string) {
  const normalized = cookie.trim();
  if (normalized === currentCookie) return;
  currentCookie = normalized;
  ytPromise = null;
  streamCache.clear();
}

async function getYt(): Promise<Innertube> {
  if (!ytPromise) {
    ytPromise = Innertube.create({
      cookie: currentCookie || undefined,
      generate_session_locally: true,
    }).catch((err) => {
      ytPromise = null;
      throw err;
    });
  }
  return ytPromise;
}

async function getAnonYt(): Promise<Innertube> {
  if (!anonYtPromise) {
    anonYtPromise = Innertube.create({ generate_session_locally: true }).catch((err) => {
      anonYtPromise = null;
      throw err;
    });
  }
  return anonYtPromise;
}

export async function ytGetAuthStatus(): Promise<YtAuthStatus> {
  if (!currentCookie) {
    return { signedIn: false, accountName: '', accountHandle: '', avatarUrl: '' };
  }
  try {
    const yt = await getYt();
    if (!yt.session.logged_in) {
      return { signedIn: false, accountName: '', accountHandle: '', avatarUrl: '' };
    }
    const info = await yt.account.getInfo().catch(() => null);
    const items = (info?.contents?.contents ?? []) as unknown as Array<Record<string, unknown>>;
    const active = items.find((i) => i.is_selected) ?? items[0];
    const accountName = active ? extractText(active.account_name) : 'Google Account';
    const accountHandle = active
      ? extractText(active.channel_handle) || extractText(active.account_byline)
      : 'YouTube Music';
    const avatarUrl = active ? pickThumb(active.account_photo) : '';
    return {
      signedIn: true,
      accountName: accountName || 'Google Account',
      accountHandle,
      avatarUrl,
    };
  } catch {
    return { signedIn: false, accountName: '', accountHandle: '', avatarUrl: '' };
  }
}

async function resolveStreamInfo(videoId: string, forceRefresh = false): Promise<CachedStream> {
  const existing = streamCache.get(videoId);
  if (!forceRefresh && existing && Date.now() < existing.expiresAt) {
    return existing;
  }
  const yt = await getAnonYt();
  const info = await yt.getBasicInfo(videoId, { client: 'IOS' });
  const fmt = info.chooseFormat({ type: 'audio', quality: 'best' });
  const url = await fmt.decipher(yt.session.player);
  const totalLen = Number(fmt.content_length ?? 0);
  if (!url || !totalLen) {
    throw new Error('Unable to resolve playable audio stream');
  }
  const entry: CachedStream = {
    url,
    totalLen,
    mimeType: fmt.mime_type?.split(';')[0] || 'audio/mp4',
    expiresAt: Date.now() + 3 * 60 * 60 * 1000,
  };
  streamCache.set(videoId, entry);
  return entry;
}

let proxyInitPromise: Promise<number> | null = null;

export async function ensureProxyServer(): Promise<number> {
  if (proxyServer && proxyPort > 0) return proxyPort;
  if (proxyInitPromise) return proxyInitPromise;

  proxyInitPromise = (async () => {
    const server = http.createServer(async (req, res) => {
      try {
        const parsed = new URL(req.url || '/', 'http://127.0.0.1');
        if (parsed.searchParams.get('token') !== PROXY_TOKEN) {
          res.writeHead(403);
          res.end('Forbidden');
          return;
        }
        const match = /^\/yt\/([A-Za-z0-9_-]{6,24})$/.exec(parsed.pathname);
        if (!match) {
          res.writeHead(404);
          res.end('Not Found');
          return;
        }
        const videoId = match[1];
        let info = await resolveStreamInfo(videoId, false);

        const rHeader = req.headers.range || 'bytes=0-';
        const m = /^bytes=(\d+)-(\d*)$/.exec(rHeader);
        const start = m ? Number(m[1]) : 0;
        const reqEnd = m && m[2] ? Math.min(info.totalLen - 1, Number(m[2])) : info.totalLen - 1;

        if (!Number.isFinite(start) || !Number.isFinite(reqEnd) || start < 0 || start >= info.totalLen || reqEnd < start) {
          res.writeHead(416, { 'Content-Range': `bytes */${info.totalLen}` });
          res.end();
          return;
        }

        res.writeHead(206, {
          'Content-Type': info.mimeType,
          'Accept-Ranges': 'bytes',
          'Content-Length': String(reqEnd - start + 1),
          'Content-Range': `bytes ${start}-${reqEnd}/${info.totalLen}`,
        });

        if (req.method === 'HEAD') {
          res.end();
          return;
        }

        let closed = false;
        req.on('close', () => {
          closed = true;
        });

        const CHUNK = 512 * 1024;
        let cursor = start;
        let retried = false;

        while (cursor <= reqEnd && !closed) {
          const chunkEnd = Math.min(reqEnd, cursor + CHUNK - 1);
          const up = await fetch(info.url, {
            headers: {
              Range: `bytes=${cursor}-${chunkEnd}`,
              'User-Agent': IOS_UA,
            },
          });

          if (up.status === 403 && !retried) {
            retried = true;
            info = await resolveStreamInfo(videoId, true);
            continue;
          }

          if (!up.ok) break;
          const buf = Buffer.from(await up.arrayBuffer());
          if (closed || buf.length === 0) break;
          if (!res.write(buf)) {
            await new Promise<void>((resolveDrain) => {
              if (closed) resolveDrain();
              else res.once('drain', resolveDrain);
            });
          }
          cursor += buf.length;
        }
        res.end();
      } catch {
        if (!res.headersSent) {
          res.writeHead(502);
        }
        res.end();
      }
    });

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address();
    proxyServer = server;
    proxyPort = typeof addr === 'object' && addr ? addr.port : 0;
    return proxyPort;
  })().finally(() => {
    proxyInitPromise = null;
  });

  return proxyInitPromise;
}

export function stopYtProxyServer() {
  if (proxyServer) {
    proxyServer.close();
    proxyServer = null;
    proxyPort = 0;
  }
}

export async function ytGetStreamUrl(videoId: string): Promise<string> {
  const port = await ensureProxyServer();
  await resolveStreamInfo(videoId, false);
  return `http://127.0.0.1:${port}/yt/${videoId}?token=${PROXY_TOKEN}`;
}

function mapRawTrack(item: Record<string, unknown>, fallbackAlbum = '', fallbackArt = ''): YtTrack | null {
  const videoId = String(item.id || item.video_id || '');
  if (!videoId) return null;

  const title = extractText(item.title) || 'Unknown Track';
  const artistsArr = (item.artists || item.authors) as
    | Array<{ name?: string; channel_id?: string; endpoint?: { payload?: { browseId?: string } } }>
    | undefined;
  const artistName =
    Array.isArray(artistsArr) && artistsArr.length > 0
      ? artistsArr.map((a) => a.name).filter(Boolean).join(', ')
      : extractText(item.author) || extractText(item.subtitle) || 'Unknown Artist';
  const artistBrowseId =
    artistsArr?.[0]?.channel_id || artistsArr?.[0]?.endpoint?.payload?.browseId;

  const albumObj = item.album as { name?: string; id?: string; endpoint?: { payload?: { browseId?: string } } } | undefined;
  const albumName = albumObj?.name || fallbackAlbum || '';
  const albumBrowseId = albumObj?.id || albumObj?.endpoint?.payload?.browseId;

  const durObj = item.duration as { seconds?: number } | undefined;
  const durationMs = durObj?.seconds ? durObj.seconds * 1000 : 0;
  const artUrl = pickThumb(getItemThumbs(item)) || fallbackArt;

  return {
    id: virtualIdForVideo(videoId),
    videoId,
    title,
    artist: artistName,
    artistBrowseId,
    album: albumName,
    albumBrowseId,
    durationMs,
    artUrl,
    codec: 'AAC',
    bitrateKbps: 137,
  };
}

function mapCardItem(item: Record<string, unknown>): YtCardItem | null {
  const endpoint = item.endpoint as
    | {
        payload?: {
          videoId?: string;
          browseId?: string;
          browseEndpointContextSupportedConfigs?: {
            browseEndpointContextMusicConfig?: { pageType?: string };
          };
        };
      }
    | undefined;
  const pageType =
    endpoint?.payload?.browseEndpointContextSupportedConfigs?.browseEndpointContextMusicConfig
      ?.pageType ?? '';
  const videoId = String(item.id || endpoint?.payload?.videoId || '');
  const browseId = String(endpoint?.payload?.browseId || item.id || '');
  const title = extractText(item.title) || extractText(item.name);
  if (!title) return null;

  const artUrl = pickThumb(getItemThumbs(item));
  const artistsArr = (item.artists || item.authors) as
    | Array<{ name?: string; channel_id?: string; endpoint?: { payload?: { browseId?: string } } }>
    | undefined;
  const authorObj = item.author as { name?: string; channel_id?: string } | undefined;
  const subtitle =
    extractText(item.subtitle) ||
    (Array.isArray(artistsArr) && artistsArr.length > 0
      ? artistsArr.map((a) => a.name).filter(Boolean).join(', ')
      : authorObj?.name || '');

  let kind: YtCardItem['kind'] = 'playlist';
  let id = browseId;

  if (pageType === 'MUSIC_PAGE_TYPE_ALBUM' || browseId.startsWith('MPREb_')) {
    kind = 'album';
  } else if (pageType === 'MUSIC_PAGE_TYPE_ARTIST' || browseId.startsWith('UC')) {
    kind = 'artist';
  } else if (endpoint?.payload?.videoId || item.item_type === 'song' || (!browseId && videoId)) {
    kind = 'song';
    id = endpoint?.payload?.videoId || videoId;
  } else if (item.item_type === 'video') {
    kind = 'video';
    id = endpoint?.payload?.videoId || videoId;
  }

  if (!id) return null;
  const durObj = item.duration as { seconds?: number } | undefined;

  return {
    kind,
    id,
    title,
    subtitle,
    artUrl,
    artistBrowseId: authorObj?.channel_id || artistsArr?.[0]?.channel_id,
    durationMs: durObj?.seconds ? durObj.seconds * 1000 : undefined,
  };
}

function mapSections(rawSections: unknown): YtSection[] {
  if (!Array.isArray(rawSections)) return [];
  const out: YtSection[] = [];
  for (const sec of rawSections) {
    const s = sec as {
      header?: { title?: unknown };
      title?: unknown;
      contents?: Array<Record<string, unknown>>;
    };
    const title = extractText(s.header?.title) || extractText(s.title);
    if (!title || !Array.isArray(s.contents)) continue;
    const items = s.contents
      .map(mapCardItem)
      .filter((x): x is YtCardItem => x !== null);
    if (items.length > 0) {
      out.push({ title, items });
    }
  }
  return out;
}

export async function ytGetHome(): Promise<YtSection[]> {
  const yt = await getYt();
  const home = await yt.music.getHomeFeed();
  return mapSections(home.sections);
}

export async function ytGetExplore(): Promise<YtSection[]> {
  const yt = await getYt();
  const explore = await yt.music.getExplore();
  return mapSections(explore.sections);
}

export async function ytGetLibrary(): Promise<YtSection[]> {
  if (!currentCookie) return [];
  const yt = await getYt();
  if (!yt.session.logged_in) return [];
  const lib = await yt.music.getLibrary();
  const rawContents = (lib.contents ?? []) as unknown as Array<Record<string, unknown>>;
  const libHeader = (lib.header as unknown as Record<string, unknown> | undefined) ?? {};
  const fallbackTitle = extractText(libHeader.title) || 'Your Library';
  const out: YtSection[] = [];

  for (const sec of rawContents) {
    const rawItems = (sec.items ?? sec.contents) as Array<Record<string, unknown>> | undefined;
    if (!Array.isArray(rawItems) || rawItems.length === 0) continue;
    const secHeader = sec.header as { title?: unknown } | undefined;
    const title = extractText(secHeader?.title) || extractText(sec.title) || fallbackTitle;
    const items = rawItems
      .map((item) => mapCardItem(item))
      .filter((x): x is YtCardItem => x !== null);
    if (items.length > 0) {
      out.push({ title, items });
    }
  }
  return out;
}

export async function ytSearch(query: string): Promise<YtSearchResults> {
  const trimmed = query.trim();
  if (!trimmed) {
    return { songs: [], albums: [], artists: [], playlists: [] };
  }
  const yt = await getYt();
  const [songRes, albumRes, artistRes, playlistRes] = await Promise.all([
    yt.music.search(trimmed, { type: 'song' }).catch(() => null),
    yt.music.search(trimmed, { type: 'album' }).catch(() => null),
    yt.music.search(trimmed, { type: 'artist' }).catch(() => null),
    yt.music.search(trimmed, { type: 'playlist' }).catch(() => null),
  ]);

  const songs = ((songRes?.songs?.contents ?? []) as Array<Record<string, unknown>>)
    .map((item) => mapRawTrack(item))
    .filter((t): t is YtTrack => t !== null);

  const albums = ((albumRes?.albums?.contents ?? []) as Array<Record<string, unknown>>)
    .map((item) => mapCardItem({ ...item, item_type: 'album' }))
    .filter((x): x is YtCardItem => x !== null)
    .map((x) => ({ ...x, kind: 'album' as const }));

  const artists = ((artistRes?.artists?.contents ?? []) as Array<Record<string, unknown>>)
    .map((item) => mapCardItem({ ...item, item_type: 'artist' }))
    .filter((x): x is YtCardItem => x !== null)
    .map((x) => ({ ...x, kind: 'artist' as const }));

  const playlists = ((playlistRes?.playlists?.contents ?? []) as Array<Record<string, unknown>>)
    .map((item) => mapCardItem({ ...item, item_type: 'playlist' }))
    .filter((x): x is YtCardItem => x !== null)
    .map((x) => ({ ...x, kind: 'playlist' as const }));

  return { songs, albums, artists, playlists };
}

export async function ytGetAlbum(browseId: string): Promise<YtAlbumDetail> {
  const yt = await getYt();
  const al = await yt.music.getAlbum(browseId);
  const header = al.header as unknown as Record<string, unknown> | undefined;
  const title = extractText(header?.title) || 'Album';
  const authorObj = header?.author as { name?: string; channel_id?: string } | undefined;
  const artist = authorObj?.name || extractText(header?.subtitle) || 'Unknown Artist';
  const artUrl = pickThumb(getItemThumbs(header ?? {}));
  const year = extractText(header?.year);
  const subtitle = extractText(header?.subtitle) || extractText(header?.second_subtitle);

  const tracks = ((al.contents ?? []) as unknown as Array<Record<string, unknown>>)
    .map((item) => {
      const t = mapRawTrack(item, title, artUrl);
      if (t && (!t.artist || t.artist === 'Unknown Artist')) {
        t.artist = artist;
        t.artistBrowseId = authorObj?.channel_id;
      }
      if (t) t.albumBrowseId = browseId;
      return t;
    })
    .filter((t): t is YtTrack => t !== null);

  return {
    browseId,
    title,
    artist,
    artistBrowseId: authorObj?.channel_id,
    year,
    subtitle,
    artUrl,
    tracks,
  };
}

export async function ytGetArtist(browseId: string): Promise<YtArtistDetail> {
  const yt = await getYt();
  const ar = await yt.music.getArtist(browseId);
  const header = ar.header as unknown as Record<string, unknown> | undefined;
  const name = extractText(header?.title) || 'Artist';
  const artUrl = pickThumb(getItemThumbs(header ?? {}));
  const description = extractText(header?.description);

  const topSongs: YtTrack[] = [];
  const albums: YtCardItem[] = [];
  const singles: YtCardItem[] = [];
  const related: YtCardItem[] = [];

  for (const sec of (ar.sections ?? []) as unknown as Array<Record<string, unknown>>) {
    const secHeader = sec.header as { title?: unknown } | undefined;
    const title = (extractText(secHeader?.title) || extractText(sec.title)).toLowerCase();
    const contents = (sec.contents ?? []) as Array<Record<string, unknown>>;

    if (title.includes('song')) {
      for (const item of contents) {
        const t = mapRawTrack(item, '', artUrl);
        if (t) topSongs.push(t);
      }
    } else if (title.includes('album')) {
      for (const item of contents) {
        const c = mapCardItem(item);
        if (c) albums.push({ ...c, kind: 'album' });
      }
    } else if (title.includes('single')) {
      for (const item of contents) {
        const c = mapCardItem(item);
        if (c) singles.push({ ...c, kind: 'album' });
      }
    } else if (title.includes('like') || title.includes('similar')) {
      for (const item of contents) {
        const c = mapCardItem(item);
        if (c) related.push({ ...c, kind: 'artist' });
      }
    }
  }

  return {
    browseId,
    name,
    artUrl,
    description,
    topSongs,
    albums,
    singles,
    related,
  };
}

export async function ytGetPlaylist(browseId: string): Promise<YtPlaylistDetail> {
  const yt = await getYt();
  const pl = await yt.music.getPlaylist(browseId);
  const header = pl.header as unknown as Record<string, unknown> | undefined;
  const title = extractText(header?.title) || 'Playlist';
  const subtitle = extractText(header?.subtitle) || extractText(header?.second_subtitle);
  const artUrl = pickThumb(getItemThumbs(header ?? {}));

  const tracks = ((pl.items ?? []) as unknown as Array<Record<string, unknown>>)
    .map((item) => mapRawTrack(item, title, artUrl))
    .filter((t): t is YtTrack => t !== null);

  return {
    browseId,
    title,
    subtitle,
    artUrl,
    tracks,
  };
}

export interface YtLyricsResult {
  syncedLyrics: string;
  plainLyrics: string;
}

const YT_LYRICS_CACHE = new Map<string, YtLyricsResult>();
const YT_NOISE_BRACKET_RE =
  /\s*[\(\[](?:official\s*(?:music\s*)?(?:video|audio|visualizer|lyric\s*video|hd|4k)?|lyric\s*video|lyrics?|audio|music\s*video|visualizer|explicit|clean|hq|hd|mv|m\/v|live\s*at[^\)\]]*|remaster(?:ed)?(?:\s*\d{4})?|prod\.?[^\)\]]*)[\)\]]/gi;
const YT_FEAT_BRACKET_RE = /\s*[\(\[](?:feat\.?|ft\.?|with)\s+[^\)\]]+[\)\]]/gi;
const YT_FEAT_TRAILING_RE = /\s+(?:feat\.?|ft\.?)\s+.+$/i;

function cleanYtLyricsQuery(artist: string, title: string, album: string) {
  let cleanArtist = artist.replace(/\s*-\s*Topic$/i, '').trim();
  if (/vevo$/i.test(cleanArtist) && cleanArtist.length > 4) {
    cleanArtist = cleanArtist.replace(/vevo$/i, '').trim();
  }
  const primaryArtist =
    cleanArtist.split(/\s*(?:,|&|;|×|\/|\bfeat\.?\b|\bft\.?\b)\s*/i)[0]?.trim() || cleanArtist;

  let cleanTitle = title
    .replace(YT_NOISE_BRACKET_RE, '')
    .replace(/\s+-\s+Official\s+.*$/i, '')
    .replace(/\s+\|\s+.*$/i, '')
    .trim();

  if (cleanArtist) {
    const prefix = `${cleanArtist.toLowerCase()} - `;
    if (cleanTitle.toLowerCase().startsWith(prefix)) {
      cleanTitle = cleanTitle.slice(prefix.length).trim();
    }
  }
  if (primaryArtist && primaryArtist.toLowerCase() !== cleanArtist.toLowerCase()) {
    const prefix = `${primaryArtist.toLowerCase()} - `;
    if (cleanTitle.toLowerCase().startsWith(prefix)) {
      cleanTitle = cleanTitle.slice(prefix.length).trim();
    }
  }

  const baseTitle = cleanTitle
    .replace(YT_FEAT_BRACKET_RE, '')
    .replace(YT_FEAT_TRAILING_RE, '')
    .trim();

  const trimmedAlbum = album.trim();
  const lowerAlbum = trimmedAlbum.toLowerCase();
  const cleanAlbum =
    !trimmedAlbum ||
    lowerAlbum === 'single' ||
    lowerAlbum === 'youtube music' ||
    lowerAlbum === cleanTitle.toLowerCase() ||
    lowerAlbum === baseTitle.toLowerCase()
      ? ''
      : trimmedAlbum;

  return {
    cleanArtist: cleanArtist || artist.trim(),
    primaryArtist: primaryArtist || cleanArtist || artist.trim(),
    cleanTitle: cleanTitle || title.trim(),
    baseTitle: baseTitle || cleanTitle || title.trim(),
    cleanAlbum,
  };
}

export async function ytGetLyrics(videoId: string): Promise<string> {
  try {
    const yt = await getYt();
    const lyr = await yt.music.getLyrics(videoId);
    return lyr?.description?.text ?? '';
  } catch {
    return '';
  }
}

export async function ytGetTrackLyrics(params: {
  videoId: string;
  artist: string;
  title: string;
  album: string;
  durationSec: number;
  forceRefresh?: boolean;
}): Promise<YtLyricsResult> {
  const { videoId, artist, title, album, durationSec, forceRefresh } = params;
  if (!forceRefresh && videoId) {
    const cached = YT_LYRICS_CACHE.get(videoId);
    if (cached && (cached.syncedLyrics || cached.plainLyrics)) {
      return cached;
    }
  }

  const q = cleanYtLyricsQuery(artist, title, album);
  const ytPlainPromise = videoId ? ytGetLyrics(videoId) : Promise.resolve('');

  const lrcLookupPromise = (async (): Promise<YtLyricsResult> => {
    if (!q.cleanTitle) return { syncedLyrics: '', plainLyrics: '' };

    const attempts: Array<[string, string, string]> = [
      [q.cleanArtist, q.cleanTitle, q.cleanAlbum],
    ];
    if (q.cleanAlbum) {
      attempts.push([q.cleanArtist, q.cleanTitle, '']);
    }
    if (q.primaryArtist !== q.cleanArtist || q.baseTitle !== q.cleanTitle) {
      attempts.push([q.primaryArtist, q.baseTitle, '']);
    }
    if (q.cleanArtist) {
      attempts.push(['', q.baseTitle, '']);
    }

    let bestSynced = '';
    let bestPlain = '';

    for (const [a, t, alb] of attempts) {
      if (!t) continue;
      const res = await fetchOnlineLyrics(a, t, alb, durationSec);
      if (!res) continue;
      if (!bestPlain && res.plainLyrics) bestPlain = res.plainLyrics;
      if (res.syncedLyrics) {
        bestSynced = res.syncedLyrics;
        if (res.plainLyrics) bestPlain = res.plainLyrics;
        break;
      }
    }

    return { syncedLyrics: bestSynced, plainLyrics: bestPlain };
  })();

  const [lrcRes, ytPlain] = await Promise.all([lrcLookupPromise, ytPlainPromise]);
  const result: YtLyricsResult = {
    syncedLyrics: lrcRes.syncedLyrics,
    plainLyrics: lrcRes.plainLyrics || ytPlain || '',
  };

  if (videoId && (result.syncedLyrics || result.plainLyrics)) {
    if (YT_LYRICS_CACHE.size >= 200) {
      const oldestKey = YT_LYRICS_CACHE.keys().next().value;
      if (oldestKey) YT_LYRICS_CACHE.delete(oldestKey);
    }
    YT_LYRICS_CACHE.set(videoId, result);
  }

  return result;
}

export async function ytGetUpNext(videoId: string): Promise<YtTrack[]> {
  try {
    const yt = await getYt();
    const panel = await yt.music.getUpNext(videoId, true);
    return ((panel.contents ?? []) as unknown as Array<Record<string, unknown>>)
      .map((item) => mapRawTrack(item))
      .filter((t): t is YtTrack => t !== null);
  } catch {
    return [];
  }
}
