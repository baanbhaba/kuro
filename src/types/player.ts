export interface Track {
  id: number;
  path: string;
  title: string;
  sortTitle: string;
  artist: string;
  sortArtist: string;
  albumArtist: string;
  sortAlbumArtist: string;
  album: string;
  sortAlbum: string;
  genre: string;
  composer: string;
  grouping: string;
  year: number;
  trackNumber: number;
  trackTotal: number;
  discNumber: number;
  discTotal: number;
  durationMs: number;
  bitrateKbps: number;
  sampleRate: number;
  bitDepth: number;
  codec: string;
  lossless: boolean;
  bpm: number;
  comment: string;
  compilation: boolean;
  rating: number; // 0..100 (20 per star)
  loved: boolean;
  playCount: number;
  skipCount: number;
  lastPlayedAt: number;
  dateAdded: number;
  replaygainTrackDb: number | null;
  replaygainAlbumDb: number | null;
  r128IntegratedLufs: number | null;
  lyricsPlain: string;
  lyricsSyncedLrc: string;
  artHash: string;
  dominantColors: string[];
  source?: 'local' | 'ytmusic';
  videoId?: string;
  artistBrowseId?: string;
  albumBrowseId?: string;
}

export interface YtTrack {
  id: number;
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
  id: string;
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

export interface Album {
  album: string;
  albumArtist: string;
  year: number;
  genre: string;
  trackCount: number;
  totalDurationMs: number;
  lossless: boolean;
  hiRes: boolean;
  compilation: boolean;
  dateAdded: number;
  artHash: string;
  dominantColors: string[];
  source?: 'local' | 'ytmusic';
  videoId?: string;
  artistBrowseId?: string;
  albumBrowseId?: string;
}

export interface Artist {
  artist: string;
  albumCount: number;
  trackCount: number;
  artHash: string;
  dominantColors: string[];
  source?: 'local' | 'ytmusic';
  videoId?: string;
  artistBrowseId?: string;
  albumBrowseId?: string;
}

export interface ArtistDetail {
  artist: string;
  artHash: string;
  dominantColors: string[];
  topSongs: Track[];
  albums: Album[];
  appearsOn: Album[];
}

export interface Genre {
  genre: string;
  trackCount: number;
  albumCount: number;
  artHash: string;
  dominantColors: string[];
  source?: 'local' | 'ytmusic';
  videoId?: string;
  artistBrowseId?: string;
  albumBrowseId?: string;
}

export interface Playlist {
  id: number;
  name: string;
  description: string;
  kind: 'manual' | 'smart' | 'folder';
  parentId: number | null;
  smartRulesJson: string;
  artHash: string;
  trackCount: number;
  totalDurationMs: number;
  createdAt: number;
  updatedAt: number;
}

export interface SmartRule {
  field: string;
  operator: string;
  value: string;
  value2?: string;
}

export interface SmartPlaylistRules {
  matchMode: 'all' | 'any';
  rules: SmartRule[];
  limit?: {
    enabled: boolean;
    count: number;
    orderBy: string;
  };
}

export interface EqPreset {
  id: number;
  name: string;
  preampDb: number;
  bands: number[];
  isBuiltin: boolean;
}

export interface AudioDevice {
  name: string;
  description: string;
}

export interface PlaybackState {
  playing: boolean;
  paused: boolean;
  positionSec: number;
  durationSec: number;
  volume: number;
  trackId: number | null;
  codec: string;
  sampleRate: number;
  bitDepth: number;
  bitrateKbps: number;
  audioDevice: string;
}

export interface ScanProgress {
  folder: string;
  totalFiles: number;
  scannedFiles: number;
  added: number;
  updated: number;
  removed: number;
  done: boolean;
}

export interface LibraryFolder {
  id: number;
  folderPath: string;
  lastScanAt: number;
  watchEnabled: boolean;
}

export interface RadioMix {
  id: string;
  title: string;
  subtitle: string;
  seedType: string;
  seedValue: string;
  artHash: string;
  dominantColors: string[];
  source?: 'local' | 'ytmusic';
  videoId?: string;
  artistBrowseId?: string;
  albumBrowseId?: string;
}

export interface HomeData {
  recentlyPlayed: Track[];
  heavyRotation: Album[];
  recentlyAdded: Album[];
  stationMixes: RadioMix[];
  favoriteTracks: Track[];
}

export type RepeatMode = 'off' | 'all' | 'one';

export type NavSection =
  | { type: 'home' }
  | { type: 'new' }
  | { type: 'radio' }
  | { type: 'recentlyAdded' }
  | { type: 'artists'; selectedArtist?: string }
  | { type: 'albums' }
  | { type: 'albumDetail'; album: string; albumArtist: string }
  | { type: 'songs' }
  | { type: 'genres'; selectedGenre?: string }
  | { type: 'composers'; selectedComposer?: string }
  | { type: 'compilations' }
  | { type: 'favorites' }
  | { type: 'playlist'; playlistId: number }
  | { type: 'search'; query: string }
  | {
      type: 'ytmusic';
      browseKind?: 'album' | 'artist' | 'playlist';
      browseId?: string;
    };

export interface DuplicateGroup {
  title: string;
  artist: string;
  durationMs: number;
  tracks: Track[];
}

export interface LibraryMaintenance {
  missingTracks: Track[];
  duplicateGroups: DuplicateGroup[];
}

export interface StatArtist {
  artist: string;
  playCount: number;
  totalMs: number;
  artHash: string;
}

export interface StatAlbum {
  album: string;
  albumArtist: string;
  playCount: number;
  artHash: string;
}

export interface ListeningStats {
  totalPlays: number;
  totalListeningMs: number;
  totalTracks: number;
  losslessTracks: number;
  topArtists: StatArtist[];
  topAlbums: StatAlbum[];
  topTracks: Track[];
}

export interface MiniPlayerSyncSnapshot {
  currentTrack: Track | null;
  playing: boolean;
  paused: boolean;
  positionSec: number;
  durationSec: number;
  shuffle: boolean;
  repeat: RepeatMode;
  upNext: Track[];
  dynamicTint?: boolean;
  volume?: number;
  muted?: boolean;
}

export interface PlayerAPI {
  getLibraries: () => Promise<LibraryFolder[]>;
  addLibraryFolder: (folderPath: string) => Promise<number>;
  removeLibraryFolder: (folderPath: string) => Promise<void>;
  scanLibraryFolder: (folderPath: string) => Promise<ScanProgress>;
  rescanAllLibraries: () => Promise<ScanProgress[]>;
  importAudioFiles: (paths: string[]) => Promise<Track[]>;
  findMissingAndDuplicateTracks: () => Promise<LibraryMaintenance>;
  getListeningStats: () => Promise<ListeningStats>;

  getAllTracks: () => Promise<Track[]>;
  getTrackById: (id: number) => Promise<Track | null>;
  searchTracks: (query: string, limit?: number) => Promise<Track[]>;
  getAlbums: (onlyCompilations?: boolean, limit?: number) => Promise<Album[]>;
  getRecentlyAddedAlbums: (limit?: number) => Promise<Album[]>;
  getAlbumTracks: (album: string, albumArtist: string) => Promise<Track[]>;
  getArtists: () => Promise<Artist[]>;
  getArtistDetail: (artist: string) => Promise<ArtistDetail>;
  getGenres: () => Promise<Genre[]>;
  getComposers: () => Promise<Artist[]>;
  getHomeData: () => Promise<HomeData>;
  getRadioTracks: (seedType: string, seedValue: string, limit?: number) => Promise<Track[]>;

  setTrackLoved: (trackId: number, loved: boolean) => Promise<void>;
  setTrackRating: (trackId: number, rating: number) => Promise<void>;
  recordPlay: (trackId: number, completed: boolean) => Promise<void>;
  deleteTracks: (trackIds: number[]) => Promise<void>;
  updateTrackMetadata: (
    trackId: number,
    update: Record<string, unknown>,
    writeToFile?: boolean
  ) => Promise<Track | null>;
  analyzeTrackLoudness: (trackId: number) => Promise<number | null>;

  getPlaylists: () => Promise<Playlist[]>;
  getPlaylistTracks: (playlistId: number) => Promise<Track[]>;
  evaluateSmartPlaylist: (rulesJson: string) => Promise<Track[]>;
  createPlaylist: (
    name: string,
    description: string,
    kind: string,
    parentId: number | null,
    smartRulesJson: string
  ) => Promise<number>;
  updatePlaylist: (
    playlistId: number,
    name: string,
    description: string,
    smartRulesJson: string
  ) => Promise<void>;
  duplicatePlaylist: (playlistId: number) => Promise<number>;
  deletePlaylist: (playlistId: number) => Promise<void>;
  addTracksToPlaylist: (playlistId: number, trackIds: number[]) => Promise<void>;
  removeTrackFromPlaylist: (playlistId: number, position: number) => Promise<void>;
  reorderPlaylistTracks: (playlistId: number, orderedTrackIds: number[]) => Promise<void>;
  exportPlaylistFile: (playlistId: number, format: 'm3u8' | 'pls', outputPath: string) => Promise<void>;
  importPlaylistFile: (filePath: string) => Promise<number>;

  playTrack: (trackId: number, preferAlbum?: boolean) => Promise<void>;
  setNextTrack: (trackId: number | null, preferAlbum?: boolean) => Promise<void>;
  setNextStream: (virtualId: number | null, url: string | null) => Promise<void>;
  pausePlayback: () => Promise<void>;
  resumePlayback: () => Promise<void>;
  togglePause: () => Promise<boolean>;
  stopPlayback: () => Promise<void>;
  seekPlayback: (seconds: number) => Promise<void>;
  setVolume: (volume: number, muted: boolean) => Promise<void>;
  setCrossfade: (seconds: number) => Promise<void>;
  setEqualizer: (enabled: boolean, preampDb: number, bands: number[]) => Promise<void>;
  setSoundCheck: (enabled: boolean) => Promise<void>;
  setPlaybackSpeed: (speed: number) => Promise<void>;
  setDspOptions: (mono: boolean, balance: number) => Promise<void>;
  getEqPresets: () => Promise<EqPreset[]>;
  saveEqPreset: (name: string, preampDb: number, bands: number[]) => Promise<number>;
  deleteEqPreset: (id: number) => Promise<void>;
  getAudioDevices: () => Promise<AudioDevice[]>;
  setAudioDevice: (deviceName: string) => Promise<void>;
  getPlaybackState: () => Promise<PlaybackState>;

  getSetting: (key: string) => Promise<string | null>;
  setSetting: (key: string, valueJson: string) => Promise<void>;
  updateMprisState: (
    playbackStatus: string,
    loopStatus: string,
    shuffle: boolean,
    volume: number,
    positionSec: number,
    trackId: number | null
  ) => Promise<void>;
  updateMprisStreamState: (
    playbackStatus: string,
    loopStatus: string,
    shuffle: boolean,
    volume: number,
    positionSec: number,
    trackId: number,
    title: string,
    artist: string,
    album: string,
    artUrl: string,
    durationMs: number
  ) => Promise<void>;

  ytGetAuthStatus: () => Promise<YtAuthStatus>;
  ytSignIn: () => Promise<YtAuthStatus>;
  ytSignOut: () => Promise<YtAuthStatus>;
  ytGetHome: () => Promise<YtSection[]>;
  ytGetExplore: () => Promise<YtSection[]>;
  ytGetLibrary: () => Promise<YtSection[]>;
  ytSearch: (query: string) => Promise<YtSearchResults>;
  ytGetAlbum: (browseId: string) => Promise<YtAlbumDetail>;
  ytGetArtist: (browseId: string) => Promise<YtArtistDetail>;
  ytGetPlaylist: (browseId: string) => Promise<YtPlaylistDetail>;
  ytGetLyrics: (videoId: string) => Promise<string>;
  ytGetTrackLyrics: (payload: {
    videoId: string;
    artist: string;
    title: string;
    album: string;
    durationSec: number;
    forceRefresh?: boolean;
  }) => Promise<{ syncedLyrics: string; plainLyrics: string }>;
  ytGetUpNext: (videoId: string) => Promise<YtTrack[]>;
  ytGetStreamUrl: (videoId: string) => Promise<string>;
  ytPlayerCmd: (cmd: YtPlayerCommand) => Promise<void>;

  fetchOnlineLyrics: (trackId: number) => Promise<Track | null>;
  syncLocalTrackLyrics: (trackId: number) => Promise<Track | null>;
  fetchOnlineAlbumArt: (album: string, artist: string) => Promise<boolean>;

  pickFolder: () => Promise<string | null>;
  pickImageFile: () => Promise<string | null>;
  pickPlaylistFile: () => Promise<string | null>;
  savePlaylistDialog: (defaultName: string, format: 'm3u8' | 'pls') => Promise<string | null>;
  showInFolder: (filePath: string) => Promise<void>;
  getPathsForFiles: (files: File[]) => string[];

  minimizeWindow: () => void;
  maximizeWindow: () => void;
  setFullScreen: (enabled: boolean) => void;
  closeWindow: () => void;
  toggleMiniPlayer: () => Promise<boolean>;
  resizeMiniPlayer: (expanded: boolean) => void;
  broadcastMiniState: (snapshot: MiniPlayerSyncSnapshot) => void;
  requestMiniState: () => void;
  sendMiniCommand: (action: string, payload?: unknown) => void;

  onNativeEvent: (cb: (event: { type: string; payload: unknown }) => void) => () => void;
  onYtPlayerEvent: (cb: (event: YtPlayerEvent) => void) => () => void;
  onMiniSyncState: (cb: (snapshot: MiniPlayerSyncSnapshot) => void) => () => void;
  onMiniCommand: (cb: (cmd: { action: string; payload?: unknown }) => void) => () => void;
  onFullScreenChanged: (cb: (enabled: boolean) => void) => () => void;
  setThemeSource: (mode: 'dark' | 'light' | 'auto') => Promise<'dark' | 'light'>;
  getResolvedTheme: () => Promise<'dark' | 'light'>;
  onThemeUpdated: (cb: (resolved: 'dark' | 'light') => void) => () => void;
  notifyTrackNotification: (title: string, body: string, artHash: string) => void;
}

declare global {
  interface Window {
    playerAPI: PlayerAPI;
  }
}
