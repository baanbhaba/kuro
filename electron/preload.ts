import { contextBridge, ipcRenderer, webUtils } from 'electron';

export type NativeEventCallback = (event: { type: string; payload: unknown }) => void;

const playerAPI = {
  // Library & Scanner
  getLibraries: () => ipcRenderer.invoke('native:getLibraries'),
  addLibraryFolder: (folderPath: string) => ipcRenderer.invoke('native:addLibraryFolder', folderPath),
  removeLibraryFolder: (folderPath: string) => ipcRenderer.invoke('native:removeLibraryFolder', folderPath),
  scanLibraryFolder: (folderPath: string) => ipcRenderer.invoke('native:scanLibraryFolder', folderPath),
  rescanAllLibraries: () => ipcRenderer.invoke('native:rescanAllLibraries'),

  // Queries
  getAllTracks: () => ipcRenderer.invoke('native:getAllTracks'),
  getTrackById: (id: number) => ipcRenderer.invoke('native:getTrackById', id),
  searchTracks: (query: string, limit?: number) => ipcRenderer.invoke('native:searchTracks', query, limit),
  getAlbums: (onlyCompilations?: boolean, limit?: number) => ipcRenderer.invoke('native:getAlbums', onlyCompilations, limit),
  getRecentlyAddedAlbums: (limit?: number) => ipcRenderer.invoke('native:getRecentlyAddedAlbums', limit),
  getAlbumTracks: (album: string, albumArtist: string) => ipcRenderer.invoke('native:getAlbumTracks', album, albumArtist),
  getArtists: () => ipcRenderer.invoke('native:getArtists'),
  getArtistDetail: (artist: string) => ipcRenderer.invoke('native:getArtistDetail', artist),
  getGenres: () => ipcRenderer.invoke('native:getGenres'),
  getComposers: () => ipcRenderer.invoke('native:getComposers'),
  getHomeData: () => ipcRenderer.invoke('native:getHomeData'),
  getRadioTracks: (seedType: string, seedValue: string, limit?: number) =>
    ipcRenderer.invoke('native:getRadioTracks', seedType, seedValue, limit),

  // Track actions & Tag Editor
  setTrackLoved: (trackId: number, loved: boolean) => ipcRenderer.invoke('native:setTrackLoved', trackId, loved),
  setTrackRating: (trackId: number, rating: number) => ipcRenderer.invoke('native:setTrackRating', trackId, rating),
  recordPlay: (trackId: number, completed: boolean) => ipcRenderer.invoke('native:recordPlay', trackId, completed),
  deleteTracks: (trackIds: number[]) => ipcRenderer.invoke('native:deleteTracks', trackIds),
  updateTrackMetadata: (trackId: number, update: Record<string, unknown>, writeToFile?: boolean) =>
    ipcRenderer.invoke('native:updateTrackMetadata', trackId, update, writeToFile),
  analyzeTrackLoudness: (trackId: number) => ipcRenderer.invoke('native:analyzeTrackLoudness', trackId),

  // Playlists
  getPlaylists: () => ipcRenderer.invoke('native:getPlaylists'),
  getPlaylistTracks: (playlistId: number) => ipcRenderer.invoke('native:getPlaylistTracks', playlistId),
  evaluateSmartPlaylist: (rulesJson: string) => ipcRenderer.invoke('native:evaluateSmartPlaylist', rulesJson),
  createPlaylist: (name: string, description: string, kind: string, parentId: number | null, smartRulesJson: string) =>
    ipcRenderer.invoke('native:createPlaylist', name, description, kind, parentId, smartRulesJson),
  updatePlaylist: (playlistId: number, name: string, description: string, smartRulesJson: string) =>
    ipcRenderer.invoke('native:updatePlaylist', playlistId, name, description, smartRulesJson),
  deletePlaylist: (playlistId: number) => ipcRenderer.invoke('native:deletePlaylist', playlistId),
  addTracksToPlaylist: (playlistId: number, trackIds: number[]) =>
    ipcRenderer.invoke('native:addTracksToPlaylist', playlistId, trackIds),
  removeTrackFromPlaylist: (playlistId: number, position: number) =>
    ipcRenderer.invoke('native:removeTrackFromPlaylist', playlistId, position),
  reorderPlaylistTracks: (playlistId: number, orderedTrackIds: number[]) =>
    ipcRenderer.invoke('native:reorderPlaylistTracks', playlistId, orderedTrackIds),
  exportPlaylistFile: (playlistId: number, format: 'm3u8' | 'pls', outputPath: string) =>
    ipcRenderer.invoke('native:exportPlaylistFile', playlistId, format, outputPath),
  importPlaylistFile: (filePath: string) => ipcRenderer.invoke('native:importPlaylistFile', filePath),
  duplicatePlaylist: (playlistId: number) => ipcRenderer.invoke('native:duplicatePlaylist', playlistId),
  importAudioFiles: (paths: string[]) => ipcRenderer.invoke('native:importAudioFiles', paths),
  findMissingAndDuplicateTracks: () => ipcRenderer.invoke('native:findMissingAndDuplicateTracks'),
  getListeningStats: () => ipcRenderer.invoke('native:getListeningStats'),

  // Playback & DSP
  playTrack: (trackId: number, preferAlbum?: boolean) =>
    ipcRenderer.invoke('native:playTrack', trackId, preferAlbum),
  setNextTrack: (trackId: number | null, preferAlbum?: boolean) =>
    ipcRenderer.invoke('native:setNextTrack', trackId, preferAlbum),
  setNextStream: (virtualId: number | null, url: string | null) =>
    ipcRenderer.invoke('native:setNextStream', virtualId, url),
  pausePlayback: () => ipcRenderer.invoke('native:pausePlayback'),
  resumePlayback: () => ipcRenderer.invoke('native:resumePlayback'),
  togglePause: () => ipcRenderer.invoke('native:togglePause'),
  stopPlayback: () => ipcRenderer.invoke('native:stopPlayback'),
  seekPlayback: (seconds: number) => ipcRenderer.invoke('native:seekPlayback', seconds),
  setVolume: (volume: number, muted: boolean) => ipcRenderer.invoke('native:setVolume', volume, muted),
  setCrossfade: (seconds: number) => ipcRenderer.invoke('native:setCrossfade', seconds),
  setEqualizer: (enabled: boolean, preampDb: number, bands: number[]) =>
    ipcRenderer.invoke('native:setEqualizer', enabled, preampDb, bands),
  setSoundCheck: (enabled: boolean) => ipcRenderer.invoke('native:setSoundCheck', enabled),
  setPlaybackSpeed: (speed: number) => ipcRenderer.invoke('native:setPlaybackSpeed', speed),
  setDspOptions: (mono: boolean, balance: number) =>
    ipcRenderer.invoke('native:setDspOptions', mono, balance),
  getEqPresets: () => ipcRenderer.invoke('native:getEqPresets'),
  saveEqPreset: (name: string, preampDb: number, bands: number[]) =>
    ipcRenderer.invoke('native:saveEqPreset', name, preampDb, bands),
  deleteEqPreset: (id: number) => ipcRenderer.invoke('native:deleteEqPreset', id),
  getAudioDevices: () => ipcRenderer.invoke('native:getAudioDevices'),
  setAudioDevice: (deviceName: string) => ipcRenderer.invoke('native:setAudioDevice', deviceName),
  getPlaybackState: () => ipcRenderer.invoke('native:getPlaybackState'),

  // Settings & MPRIS
  getSetting: (key: string) => ipcRenderer.invoke('native:getSetting', key),
  setSetting: (key: string, valueJson: string) => ipcRenderer.invoke('native:setSetting', key, valueJson),
  updateMprisState: (
    playbackStatus: string,
    loopStatus: string,
    shuffle: boolean,
    volume: number,
    positionSec: number,
    trackId: number | null
  ) => ipcRenderer.invoke('native:updateMprisState', playbackStatus, loopStatus, shuffle, volume, positionSec, trackId),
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
  ) =>
    ipcRenderer.invoke(
      'native:updateMprisStreamState',
      playbackStatus,
      loopStatus,
      shuffle,
      volume,
      positionSec,
      trackId,
      title,
      artist,
      album,
      artUrl,
      durationMs
    ),

  // YouTube Music InnerTube
  ytGetAuthStatus: () => ipcRenderer.invoke('yt:getAuthStatus'),
  ytSignIn: () => ipcRenderer.invoke('yt:signIn'),
  ytSignOut: () => ipcRenderer.invoke('yt:signOut'),
  ytGetHome: () => ipcRenderer.invoke('yt:getHome'),
  ytGetExplore: () => ipcRenderer.invoke('yt:getExplore'),
  ytGetLibrary: () => ipcRenderer.invoke('yt:getLibrary'),
  ytSearch: (query: string) => ipcRenderer.invoke('yt:search', query),
  ytGetAlbum: (browseId: string) => ipcRenderer.invoke('yt:getAlbum', browseId),
  ytGetArtist: (browseId: string) => ipcRenderer.invoke('yt:getArtist', browseId),
  ytGetPlaylist: (browseId: string) => ipcRenderer.invoke('yt:getPlaylist', browseId),
  ytGetLyrics: (videoId: string) => ipcRenderer.invoke('yt:getLyrics', videoId),
  ytGetTrackLyrics: (payload: {
    videoId: string;
    artist: string;
    title: string;
    album: string;
    durationSec: number;
    forceRefresh?: boolean;
  }) => ipcRenderer.invoke('yt:getTrackLyrics', payload),
  ytGetUpNext: (videoId: string) => ipcRenderer.invoke('yt:getUpNext', videoId),
  ytGetStreamUrl: (videoId: string) => ipcRenderer.invoke('yt:getStreamUrl', videoId),
  ytPlayerCmd: (cmd: unknown) => ipcRenderer.invoke('yt:playerCmd', cmd),

  // Opt-in Online Enrichment & Local Sidecar Sync
  fetchOnlineLyrics: (trackId: number) => ipcRenderer.invoke('enrichment:fetchLyrics', trackId),
  syncLocalTrackLyrics: (trackId: number) => ipcRenderer.invoke('tracks:syncLocalLyrics', trackId),
  fetchOnlineAlbumArt: (album: string, artist: string) => ipcRenderer.invoke('enrichment:fetchAlbumArt', album, artist),

  // Dialogs & Shell
  pickFolder: () => ipcRenderer.invoke('dialog:pickFolder'),
  pickImageFile: () => ipcRenderer.invoke('dialog:pickImageFile'),
  pickPlaylistFile: () => ipcRenderer.invoke('dialog:pickPlaylistFile'),
  savePlaylistDialog: (defaultName: string, format: 'm3u8' | 'pls') =>
    ipcRenderer.invoke('dialog:savePlaylist', defaultName, format),
  showInFolder: (filePath: string) => ipcRenderer.invoke('shell:showInFolder', filePath),

  // Window & MiniPlayer
  minimizeWindow: () => ipcRenderer.send('window:minimize'),
  maximizeWindow: () => ipcRenderer.send('window:maximize'),
  setFullScreen: (enabled: boolean) => ipcRenderer.send('window:setFullScreen', enabled),
  closeWindow: () => ipcRenderer.send('window:close'),
  toggleMiniPlayer: () => ipcRenderer.invoke('window:toggleMiniPlayer'),
  resizeMiniPlayer: (expanded: boolean) => ipcRenderer.send('window:resizeMiniPlayer', expanded),
  broadcastMiniState: (snapshot: unknown) => ipcRenderer.send('mini:syncState', snapshot),
  requestMiniState: () => ipcRenderer.send('mini:requestState'),
  sendMiniCommand: (action: string, payload?: unknown) => ipcRenderer.send('mini:command', { action, payload }),

  // Subscriptions
  onNativeEvent: (cb: NativeEventCallback) => {
    const handler = (_: Electron.IpcRendererEvent, data: { type: string; payload: unknown }) => cb(data);
    ipcRenderer.on('native:event', handler);
    return () => ipcRenderer.removeListener('native:event', handler);
  },
  onYtPlayerEvent: (cb: (event: unknown) => void) => {
    const handler = (_: Electron.IpcRendererEvent, data: unknown) => cb(data);
    ipcRenderer.on('yt:playerEvent', handler);
    return () => ipcRenderer.removeListener('yt:playerEvent', handler);
  },
  onMiniSyncState: (cb: (snapshot: unknown) => void) => {
    const handler = (_: Electron.IpcRendererEvent, data: unknown) => cb(data);
    ipcRenderer.on('mini:stateUpdated', handler);
    return () => ipcRenderer.removeListener('mini:stateUpdated', handler);
  },
  onMiniCommand: (cb: (cmd: { action: string; payload?: unknown }) => void) => {
    const handler = (_: Electron.IpcRendererEvent, data: { action: string; payload?: unknown }) => cb(data);
    ipcRenderer.on('mini:commandReceived', handler);
    return () => ipcRenderer.removeListener('mini:commandReceived', handler);
  },
  onFullScreenChanged: (cb: (enabled: boolean) => void) => {
    const handler = (_: Electron.IpcRendererEvent, enabled: boolean) => cb(Boolean(enabled));
    ipcRenderer.on('window:fullScreenChanged', handler);
    return () => ipcRenderer.removeListener('window:fullScreenChanged', handler);
  },
  setThemeSource: (mode: 'dark' | 'light' | 'auto') => ipcRenderer.invoke('theme:setSource', mode),
  getResolvedTheme: () => ipcRenderer.invoke('theme:getResolved'),
  onThemeUpdated: (cb: (resolved: 'dark' | 'light') => void) => {
    const handler = (_: Electron.IpcRendererEvent, resolved: 'dark' | 'light') => cb(resolved);
    ipcRenderer.on('theme:updated', handler);
    return () => ipcRenderer.removeListener('theme:updated', handler);
  },
  notifyTrackNotification: (title: string, body: string, artHash: string) =>
    ipcRenderer.send('os:notifyTrack', { title, body, artHash }),
  getPathsForFiles: (files: File[]) =>
    files.map((f) => webUtils.getPathForFile(f)).filter((p) => Boolean(p)),
};

contextBridge.exposeInMainWorld('playerAPI', playerAPI);
