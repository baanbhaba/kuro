import { create } from 'zustand';
import type { AudioDevice, EqPreset, RepeatMode, Track } from '../types/player';
import { ytToTrack } from '../utils/ytTrack';
import { useLibraryStore } from './useLibraryStore';
import { notifyToast } from './useToastStore';
import { useQueueStore } from './useQueueStore';
import { useSettingsStore } from './useSettingsStore';

interface PlayerStoreState {
  playing: boolean;
  paused: boolean;
  positionSec: number;
  durationSec: number;
  volume: number;
  muted: boolean;
  codec: string;
  sampleRate: number;
  bitDepth: number;
  bitrateKbps: number;
  audioDevice: string;
  devices: AudioDevice[];

  eqEnabled: boolean;
  eqPreampDb: number;
  eqBands: number[];
  eqPresets: EqPreset[];
  activePresetName: string;
  crossfadeSec: number;
  soundCheckEnabled: boolean;
  playbackSpeed: number;
  monoAudio: boolean;
  audioBalance: number;
  sleepTimerEndsAt: number | null;
  sleepTimerMode: 'off' | 'duration' | 'endOfTrack';
  loopA: number | null;
  loopB: number | null;
  playbackBackend: 'native' | 'ytmusic_win' | 'native_stream';
  initialized: boolean;

  initEngineListeners: (onTrackMetadataRefresh?: () => void) => Promise<void>;
  restoreLastSession: () => Promise<void>;
  playNow: (tracks: Track[], startIndex?: number, forceShuffle?: boolean) => Promise<void>;
  playTrackObject: (track: Track) => Promise<void>;
  togglePlayPause: () => Promise<void>;
  nextTrack: (manualSkip?: boolean) => Promise<void>;
  prevTrack: () => Promise<void>;
  seek: (seconds: number) => Promise<void>;
  setVolume: (volume: number, muted?: boolean) => Promise<void>;
  toggleMute: () => Promise<void>;
  setCrossfade: (seconds: number) => Promise<void>;
  setEqualizer: (enabled: boolean, preampDb: number, bands: number[], presetName?: string) => Promise<void>;
  setSoundCheck: (enabled: boolean) => Promise<void>;
  setPlaybackSpeed: (speed: number) => Promise<void>;
  setDspOptions: (mono: boolean, balance: number) => Promise<void>;
  setSleepTimer: (minutes: number | 'track' | null) => void;
  setLoopA: (sec?: number) => void;
  setLoopB: (sec?: number) => void;
  clearLoopAB: () => void;
  refreshAudioDevices: () => Promise<void>;
  selectAudioDevice: (deviceName: string) => Promise<void>;
  saveCustomEqPreset: (name: string) => Promise<void>;
  deleteCustomEqPreset: (id: number) => Promise<void>;
  syncNextPreload: () => Promise<void>;
  stopPlayback: () => Promise<void>;
  syncMiniSnapshot: () => void;
}

let lastNotificationTrackId: number | null = null;
let ytPlaybackMode: 'none' | 'ytmusic_win' | 'native_stream' = 'none';
let ytHasStarted = false;
let activeYtVideoId: string | null = null;
let activePlaySeq = 0;
let initPromise: Promise<void> | null = null;
let cleanupListeners: (() => void) | null = null;
let metadataRefreshCb: (() => void) | undefined;
let lastMiniBroadcastAt = 0;
let lastMiniKey = '';
let lastMprisBroadcastAt = 0;
let lastMprisKey = '';
let lastSessionSaveAt = 0;
let lastAbSeekAt = 0;
let sleepTimerInterval: ReturnType<typeof setInterval> | null = null;
let sleepFadeOriginalVol: number | null = null;
let pendingResumeTrackId: number | null = null;
let pendingResumePosSec = 0;

function saveSessionNow(posOverride?: number) {
  const q = useQueueStore.getState();
  const p = usePlayerStore.getState();
  const pos = posOverride ?? p.positionSec;
  try {
    void window.playerAPI.setSetting(
      'lastSession',
      JSON.stringify({
        currentTrack: q.currentTrack,
        upNext: q.upNext.slice(0, 60),
        contextTracks: q.contextTracks.slice(0, 200),
        contextCursor: q.contextCursor,
        playOrder: q.playOrder.slice(0, 200),
        shuffle: q.shuffle,
        repeat: q.repeat,
        positionSec: Number.isFinite(pos) ? Math.max(0, pos) : 0,
      })
    );
  } catch {
    // ignore storage errors
  }
}

function clearSleepTimerInterval(restoreVolume: boolean) {
  if (sleepTimerInterval) {
    clearInterval(sleepTimerInterval);
    sleepTimerInterval = null;
  }
  if (restoreVolume && sleepFadeOriginalVol !== null) {
    const vol = sleepFadeOriginalVol;
    sleepFadeOriginalVol = null;
    usePlayerStore.setState({ volume: vol });
    void window.playerAPI.setVolume(vol, usePlayerStore.getState().muted);
    void window.playerAPI.ytPlayerCmd({
      cmd: 'setVolume',
      volume: vol,
      muted: usePlayerStore.getState().muted,
    });
  } else {
    sleepFadeOriginalVol = null;
  }
}

function preferAlbumGainForTrack(track: Track): boolean {
  const mode = useSettingsStore.getState().soundCheckMode;
  if (mode === 'album') return true;
  if (mode === 'track') return false;
  const q = useQueueStore.getState();
  return (
    !q.shuffle &&
    q.contextTracks.length > 1 &&
    q.contextTracks.every((t) => t.album === track.album)
  );
}

function applyDynamicTintCss(track: Track | null) {
  if (!useSettingsStore.getState().dynamicTint || !track || track.dominantColors.length === 0) {
    document.documentElement.style.setProperty('--am-dynamic-1', '#a1a1aa');
    document.documentElement.style.setProperty('--am-dynamic-2', '#52525b');
    return;
  }
  document.documentElement.style.setProperty('--am-dynamic-1', track.dominantColors[0]);
  document.documentElement.style.setProperty(
    '--am-dynamic-2',
    track.dominantColors[1] ?? track.dominantColors[0]
  );
}

function resetYtSessionState() {
  ytPlaybackMode = 'none';
  ytHasStarted = false;
  activeYtVideoId = null;
}

async function stopAllEngines(set: (partial: Partial<PlayerStoreState>) => void) {
  activePlaySeq++;
  if (ytPlaybackMode === 'ytmusic_win') {
    void window.playerAPI.ytPlayerCmd({ cmd: 'stop' });
  }
  resetYtSessionState();
  await window.playerAPI.stopPlayback();
  set({ playing: false, paused: false, positionSec: 0, playbackBackend: 'native' });
  broadcastMini(true);
}

async function fetchAutoplayTracks(track: Track): Promise<Track[]> {
  if (track.source === 'ytmusic' && track.videoId) {
    const up = await window.playerAPI.ytGetUpNext(track.videoId);
    return up.map(ytToTrack);
  }
  return window.playerAPI.getRadioTracks('track', String(track.id), 25);
}

function broadcastMini(force = false) {
  const q = useQueueStore.getState();
  const p = usePlayerStore.getState();
  const now = Date.now();

  const miniKey = `${q.currentTrack?.id ?? 'none'}|${q.currentTrack?.loved ? 1 : 0}|${q.currentTrack?.title ?? ''}|${p.playing ? 1 : 0}|${p.paused ? 1 : 0}|${q.shuffle ? 1 : 0}|${q.repeat}|${q.upNext.length}|${Math.round(p.volume)}|${p.muted ? 1 : 0}|${useSettingsStore.getState().dynamicTint ? 1 : 0}`;
  if (force || miniKey !== lastMiniKey || now - lastMiniBroadcastAt >= 450) {
    lastMiniKey = miniKey;
    lastMiniBroadcastAt = now;
    const upcoming = [...q.upNext];
    if (upcoming.length < 15 && q.contextTracks.length > 0) {
      for (let i = q.contextCursor + 1; i < q.playOrder.length && upcoming.length < 15; i++) {
        const t = q.contextTracks[q.playOrder[i]];
        if (t) upcoming.push(t);
      }
    }
    window.playerAPI.broadcastMiniState({
      currentTrack: q.currentTrack,
      playing: p.playing,
      paused: p.paused,
      positionSec: p.positionSec,
      durationSec: p.durationSec,
      shuffle: q.shuffle,
      repeat: q.repeat,
      upNext: upcoming,
      dynamicTint: useSettingsStore.getState().dynamicTint,
      volume: p.volume,
      muted: p.muted,
    });
  }

  const mprisStatus = !p.playing ? 'Stopped' : p.paused ? 'Paused' : 'Playing';
  const mprisLoop = q.repeat === 'one' ? 'Track' : q.repeat === 'all' ? 'Playlist' : 'None';
  const cur = q.currentTrack;
  const effVol = p.muted ? 0 : p.volume;
  const mprisKey = `${mprisStatus}|${mprisLoop}|${q.shuffle ? 1 : 0}|${Math.round(effVol)}|${cur?.id ?? 'none'}|${cur?.title ?? ''}`;
  if (!force && mprisKey === lastMprisKey && now - lastMprisBroadcastAt < 1000) {
    return;
  }
  lastMprisKey = mprisKey;
  lastMprisBroadcastAt = now;

  if (cur?.source === 'ytmusic') {
    void window.playerAPI.updateMprisStreamState(
      mprisStatus,
      mprisLoop,
      q.shuffle,
      effVol,
      p.positionSec,
      cur.id,
      cur.title,
      cur.artist,
      cur.album,
      cur.artHash,
      cur.durationMs
    );
  } else {
    void window.playerAPI.updateMprisState(
      mprisStatus,
      mprisLoop,
      q.shuffle,
      effVol,
      p.positionSec,
      cur?.id ?? null
    );
  }
}

export const usePlayerStore = create<PlayerStoreState>((set, get) => ({
  playing: false,
  paused: false,
  positionSec: 0,
  durationSec: 0,
  volume: 85,
  muted: false,
  codec: '',
  sampleRate: 0,
  bitDepth: 0,
  bitrateKbps: 0,
  audioDevice: 'auto',
  devices: [],

  eqEnabled: false,
  eqPreampDb: 0,
  eqBands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  eqPresets: [],
  activePresetName: 'Flat',
  crossfadeSec: 0,
  soundCheckEnabled: false,
  playbackSpeed: 1,
  monoAudio: false,
  audioBalance: 0,
  sleepTimerEndsAt: null,
  sleepTimerMode: 'off',
  loopA: null,
  loopB: null,
  playbackBackend: 'native',
  initialized: false,

  initEngineListeners: async (onTrackMetadataRefresh) => {
    metadataRefreshCb = onTrackMetadataRefresh;
    if (get().initialized) return;
    if (initPromise) return initPromise;

    initPromise = (async () => {
      const [presets, devices, savedDsp] = await Promise.all([
        window.playerAPI.getEqPresets(),
        window.playerAPI.getAudioDevices(),
        window.playerAPI.getSetting('dsp'),
      ]);

      set({ eqPresets: presets, devices });

      if (savedDsp) {
        try {
          const parsed = JSON.parse(savedDsp) as {
            eqEnabled?: boolean;
            eqPreampDb?: number;
            eqBands?: number[];
            activePresetName?: string;
            crossfadeSec?: number;
            soundCheckEnabled?: boolean;
            volume?: number;
            muted?: boolean;
            audioDevice?: string;
            playbackSpeed?: number;
            monoAudio?: boolean;
            audioBalance?: number;
          };
          const eqEnabled = parsed.eqEnabled ?? false;
          const eqPreampDb = parsed.eqPreampDb ?? 0;
          const eqBands = parsed.eqBands ?? [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
          const crossfadeSec = parsed.crossfadeSec ?? 0;
          const soundCheckEnabled = parsed.soundCheckEnabled ?? false;
          const volume = parsed.volume ?? 85;
          const muted = parsed.muted ?? false;
          const audioDevice = parsed.audioDevice ?? 'auto';
          const playbackSpeed = parsed.playbackSpeed ?? 1;
          const monoAudio = parsed.monoAudio ?? false;
          const audioBalance = parsed.audioBalance ?? 0;
          set({
            eqEnabled,
            eqPreampDb,
            eqBands,
            activePresetName: parsed.activePresetName ?? 'Flat',
            crossfadeSec,
            soundCheckEnabled,
            volume,
            muted,
            audioDevice,
            playbackSpeed,
            monoAudio,
            audioBalance,
          });
          await window.playerAPI.setEqualizer(eqEnabled, eqPreampDb, eqBands);
          await window.playerAPI.setCrossfade(crossfadeSec);
          await window.playerAPI.setSoundCheck(soundCheckEnabled);
          await window.playerAPI.setPlaybackSpeed(playbackSpeed);
          await window.playerAPI.setDspOptions(monoAudio, audioBalance);
          await window.playerAPI.setVolume(volume, muted);
          if (audioDevice !== 'auto') {
            await window.playerAPI.setAudioDevice(audioDevice);
          }
        } catch {
          // ignore invalid saved DSP JSON
        }
      }

      const handleTrackEnded = async (endedTrackId: number | null, crossfadedToNext: boolean) => {
        const seq = activePlaySeq;
        const q = useQueueStore.getState();
        const curBefore = q.currentTrack;
        if (endedTrackId !== null && curBefore && curBefore.id !== endedTrackId) {
          return;
        }
        if (endedTrackId && endedTrackId > 0) {
          void window.playerAPI.recordPlay(endedTrackId, true);
          metadataRefreshCb?.();
        }
        if (get().sleepTimerMode === 'endOfTrack') {
          resetYtSessionState();
          await window.playerAPI.stopPlayback();
          set({
            playing: false,
            paused: false,
            positionSec: 0,
            sleepTimerMode: 'off',
            sleepTimerEndsAt: null,
          });
          notifyToast('Sleep timer stopped playback', 'info');
          broadcastMini(true);
          return;
        }
        const next = q.advanceNext(false);
        if (next) {
          if (!crossfadedToNext) {
            await get().playTrackObject(next);
          } else {
            if (next.source === 'ytmusic') {
              ytPlaybackMode = 'native_stream';
              activeYtVideoId = next.videoId ?? null;
              ytHasStarted = true;
              set({ playbackBackend: 'native_stream' });
            } else {
              resetYtSessionState();
              set({ playbackBackend: 'native' });
            }
            applyDynamicTintCss(next);
            await get().syncNextPreload();
            broadcastMini(true);
          }
          return;
        }
        if (q.autoplay && q.currentTrack) {
          const anchor = q.currentTrack;
          const radio = await fetchAutoplayTracks(anchor);
          if (seq !== activePlaySeq) return;
          if (radio.length > 0) {
            q.appendAutoplayTracks(radio);
            const autoNext = q.advanceNext(false);
            if (autoNext) {
              await get().playTrackObject(autoNext);
              return;
            }
          }
        }
        if (seq !== activePlaySeq) return;
        resetYtSessionState();
        set({ playing: false, paused: false, positionSec: 0 });
        broadcastMini(true);
      };

      cleanupListeners?.();

      const unsubYt = window.playerAPI.onYtPlayerEvent((ev) => {
        const cur = useQueueStore.getState().currentTrack;
        if (
          ytPlaybackMode !== 'ytmusic_win' ||
          cur?.source !== 'ytmusic' ||
          cur.videoId !== activeYtVideoId ||
          ev.videoId !== activeYtVideoId
        ) {
          return;
        }
        if (ev.type === 'state') {
          const playing = Boolean(ev.playing);
          const paused = Boolean(ev.paused);
          const pos = Number(ev.positionSec ?? 0);
          const dur = Number(ev.durationSec ?? 0);
          if (playing) {
            ytHasStarted = true;
          } else if (!ytHasStarted && !paused) {
            return;
          }
          set((prev) => ({
            playing,
            paused,
            positionSec: pos,
            durationSec: dur > 0 ? dur : prev.durationSec,
          }));
          const { loopA, loopB } = get();
          if (
            loopA !== null &&
            loopB !== null &&
            loopB > loopA + 0.25 &&
            pos >= loopB &&
            Date.now() - lastAbSeekAt > 450
          ) {
            lastAbSeekAt = Date.now();
            void get().seek(loopA);
          }
          if (Date.now() - lastSessionSaveAt > 10_000) {
            lastSessionSaveAt = Date.now();
            saveSessionNow(pos);
          }
          broadcastMini(false);
        } else if (ev.type === 'ended') {
          void handleTrackEnded(cur.id, false);
        } else if (ev.type === 'error') {
          set({ playing: false, paused: false });
          notifyToast('YouTube Music playback error', 'error');
          broadcastMini(true);
        }
      });

      const unsubNative = window.playerAPI.onNativeEvent(async (ev) => {
        if (ev.type === 'playback:state') {
          if (ytPlaybackMode === 'ytmusic_win') return;
          const st = ev.payload as {
            playing: boolean;
            paused: boolean;
            positionSec: number;
            durationSec: number;
            codec: string;
            sampleRate: number;
            bitDepth: number;
            bitrateKbps: number;
            audioDevice: string;
          };
          set({
            playing: st.playing,
            paused: st.paused,
            positionSec: st.positionSec,
            durationSec: st.durationSec,
            codec: st.codec,
            sampleRate: st.sampleRate,
            bitDepth: st.bitDepth,
            bitrateKbps: st.bitrateKbps,
            audioDevice: st.audioDevice,
          });
          const { loopA, loopB } = get();
          if (
            loopA !== null &&
            loopB !== null &&
            loopB > loopA + 0.25 &&
            st.positionSec >= loopB &&
            Date.now() - lastAbSeekAt > 450
          ) {
            lastAbSeekAt = Date.now();
            void get().seek(loopA);
          }
          if (st.playing && !st.paused && Date.now() - lastSessionSaveAt > 10_000) {
            lastSessionSaveAt = Date.now();
            saveSessionNow(st.positionSec);
          }
          broadcastMini(false);
        } else if (ev.type === 'playback:ended') {
          if (ytPlaybackMode === 'ytmusic_win') return;
          const { trackId, crossfadedToNext } = ev.payload as {
            trackId: number;
            crossfadedToNext: boolean;
          };
          await handleTrackEnded(trackId, crossfadedToNext);
        } else if (ev.type === 'playback:error') {
          if (ytPlaybackMode === 'ytmusic_win') return;
          const payload = ev.payload as { message?: string } | undefined;
          set({ playing: false, paused: false });
          notifyToast(payload?.message || 'Playback error', 'error');
          broadcastMini(true);
        } else if (ev.type === 'mpris:command') {
          const cmd = ev.payload as {
            action: string;
            seconds?: number;
            volume?: number;
            loopStatus?: string;
            shuffle?: boolean;
          };
          switch (cmd.action) {
            case 'play':
              if (get().paused) {
                if (ytPlaybackMode === 'ytmusic_win') {
                  void window.playerAPI.ytPlayerCmd({ cmd: 'play' });
                  set({ paused: false });
                  broadcastMini(true);
                } else {
                  await window.playerAPI.resumePlayback();
                }
              } else if (!get().playing && useQueueStore.getState().currentTrack) {
                await get().playTrackObject(useQueueStore.getState().currentTrack!);
              }
              break;
            case 'pause':
              if (ytPlaybackMode === 'ytmusic_win') {
                void window.playerAPI.ytPlayerCmd({ cmd: 'pause' });
                set({ paused: true });
                broadcastMini(true);
              } else {
                await window.playerAPI.pausePlayback();
              }
              break;
            case 'playPause':
              await get().togglePlayPause();
              break;
            case 'stop':
              await stopAllEngines(set);
              break;
            case 'next':
              await get().nextTrack(true);
              break;
            case 'previous':
              await get().prevTrack();
              break;
            case 'seekOffset':
              await get().seek(Math.max(0, get().positionSec + (cmd.seconds ?? 0)));
              break;
            case 'setPosition':
              await get().seek(cmd.seconds ?? 0);
              break;
            case 'setVolume':
              await get().setVolume(cmd.volume ?? 85, false);
              break;
            case 'setLoop':
              useQueueStore.getState().setRepeat(
                cmd.loopStatus === 'Track' ? 'one' : cmd.loopStatus === 'Playlist' ? 'all' : 'off'
              );
              await get().syncNextPreload();
              broadcastMini(true);
              break;
            case 'setShuffle':
              useQueueStore.getState().setShuffle(Boolean(cmd.shuffle));
              await get().syncNextPreload();
              broadcastMini(true);
              break;
          }
        }
      });

      const unsubMini = window.playerAPI.onMiniCommand(async (cmd) => {
        switch (cmd.action) {
          case 'playPause':
            await get().togglePlayPause();
            break;
          case 'next':
            await get().nextTrack(true);
            break;
          case 'previous':
            await get().prevTrack();
            break;
          case 'stop':
            await stopAllEngines(set);
            break;
          case 'seek':
            await get().seek(Number(cmd.payload ?? 0));
            break;
          case 'toggleShuffle':
            useQueueStore.getState().toggleShuffle();
            await get().syncNextPreload();
            broadcastMini(true);
            break;
          case 'cycleRepeat':
            useQueueStore.getState().cycleRepeat();
            await get().syncNextPreload();
            broadcastMini(true);
            break;
          case 'toggleLove': {
            const cur = useQueueStore.getState().currentTrack;
            if (cur) {
              const nextLoved = !cur.loved;
              await window.playerAPI.setTrackLoved(cur.id, nextLoved);
              useQueueStore.getState().updateTrackInQueue({ ...cur, loved: nextLoved });
              metadataRefreshCb?.();
              broadcastMini(true);
            }
            break;
          }
          case 'setVolume':
            await get().setVolume(Number(cmd.payload ?? 85), false);
            break;
          case 'removeUpNextIndex': {
            const idx = Number(cmd.payload);
            if (!Number.isInteger(idx) || idx < 0) break;
            const q = useQueueStore.getState();
            if (idx < q.upNext.length) {
              q.removeFromUpNext(idx);
            } else {
              const orderIdx = q.contextCursor + 1 + (idx - q.upNext.length);
              if (orderIdx >= 0 && orderIdx < q.playOrder.length) {
                const nextOrder = [...q.playOrder];
                nextOrder.splice(orderIdx, 1);
                useQueueStore.setState({ playOrder: nextOrder });
              }
            }
            await get().syncNextPreload();
            broadcastMini(true);
            break;
          }
          case 'playUpNextIndex': {
            const idx = Number(cmd.payload);
            if (!Number.isInteger(idx) || idx < 0) break;
            const q = useQueueStore.getState();
            let chosen: Track | undefined;
            if (idx < q.upNext.length) {
              chosen = q.upNext[idx];
              useQueueStore.setState({
                history: q.currentTrack ? [q.currentTrack, ...q.history].slice(0, 80) : q.history,
                currentTrack: chosen ?? null,
                upNext: q.upNext.slice(idx + 1),
              });
            } else {
              const orderIdx = q.contextCursor + 1 + (idx - q.upNext.length);
              const trackIdx = q.playOrder[orderIdx];
              chosen = trackIdx !== undefined ? q.contextTracks[trackIdx] : undefined;
              if (chosen) {
                useQueueStore.setState({
                  history: q.currentTrack ? [q.currentTrack, ...q.history].slice(0, 80) : q.history,
                  upNext: [],
                  contextCursor: orderIdx,
                  currentTrack: chosen,
                });
              }
            }
            if (chosen) {
              await get().playTrackObject(chosen);
            }
            break;
          }
        }
      });

      const onBeforeUnload = () => saveSessionNow();
      window.addEventListener('beforeunload', onBeforeUnload);

      cleanupListeners = () => {
        unsubYt();
        unsubNative();
        unsubMini();
        window.removeEventListener('beforeunload', onBeforeUnload);
      };
      set({ initialized: true });
    })().finally(() => {
      initPromise = null;
    });

    return initPromise;
  },

  restoreLastSession: async () => {
    if (!useSettingsStore.getState().resumeSessionOnLaunch) return;
    if (get().playing || useQueueStore.getState().currentTrack) return;
    try {
      const raw = await window.playerAPI.getSetting('lastSession');
      if (!raw) return;
      const parsed = JSON.parse(raw) as {
        currentTrack?: Track | null;
        upNext?: Track[];
        contextTracks?: Track[];
        contextCursor?: number;
        playOrder?: number[];
        shuffle?: boolean;
        repeat?: RepeatMode;
        positionSec?: number;
      };
      if (!parsed.currentTrack) return;
      useQueueStore.setState({
        currentTrack: parsed.currentTrack,
        upNext: Array.isArray(parsed.upNext) ? parsed.upNext : [],
        contextTracks: Array.isArray(parsed.contextTracks) ? parsed.contextTracks : [parsed.currentTrack],
        contextCursor: typeof parsed.contextCursor === 'number' ? parsed.contextCursor : 0,
        playOrder: Array.isArray(parsed.playOrder) && parsed.playOrder.length > 0 ? parsed.playOrder : [0],
        shuffle: Boolean(parsed.shuffle),
        repeat: parsed.repeat === 'one' || parsed.repeat === 'all' ? parsed.repeat : 'off',
      });
      const durSec = parsed.currentTrack.durationMs > 0 ? parsed.currentTrack.durationMs / 1000 : 0;
      const posSec =
        typeof parsed.positionSec === 'number' && Number.isFinite(parsed.positionSec)
          ? Math.max(0, Math.min(durSec > 0 ? durSec : parsed.positionSec, parsed.positionSec))
          : 0;
      pendingResumeTrackId = parsed.currentTrack.id;
      pendingResumePosSec = posSec;
      set({ positionSec: posSec, durationSec: durSec });
      applyDynamicTintCss(parsed.currentTrack);
      broadcastMini(true);
    } catch {
      // ignore corrupted session JSON
    }
  },

  playNow: async (tracks, startIndex = 0, forceShuffle) => {
    const chosen = useQueueStore.getState().playTracks(tracks, startIndex, forceShuffle);
    if (chosen) {
      await get().playTrackObject(chosen);
    }
  },

  playTrackObject: async (track) => {
    const seq = ++activePlaySeq;
    const resumeSeek = pendingResumeTrackId === track.id && pendingResumePosSec > 1 ? pendingResumePosSec : 0;
    pendingResumeTrackId = null;
    pendingResumePosSec = 0;

    set({ loopA: null, loopB: null });

    if (track.source === 'ytmusic' && track.videoId) {
      ytPlaybackMode = 'ytmusic_win';
      ytHasStarted = false;
      activeYtVideoId = track.videoId;
      await window.playerAPI.stopPlayback();
      if (seq !== activePlaySeq) return;
      void window.playerAPI.ytPlayerCmd({
        cmd: 'load',
        videoId: track.videoId,
        volume: get().volume,
        muted: get().muted,
        speed: get().playbackSpeed,
      });
      set({
        playbackBackend: 'ytmusic_win',
        codec: track.codec || 'OPUS',
        sampleRate: 48000,
        bitDepth: 0,
        bitrateKbps: track.bitrateKbps || 128,
      });
      if (!track.lyricsSyncedLrc || !track.lyricsPlain) {
        void window.playerAPI
          .ytGetTrackLyrics({
            videoId: track.videoId,
            artist: track.artist,
            title: track.title,
            album: track.album,
            durationSec: track.durationMs / 1000,
          })
          .then((res) => {
            if ((!res.syncedLyrics && !res.plainLyrics) || seq !== activePlaySeq) return;
            const fresh = useQueueStore.getState().currentTrack;
            if (fresh && fresh.id === track.id) {
              useQueueStore.getState().updateTrackInQueue({
                ...fresh,
                lyricsSyncedLrc: res.syncedLyrics || fresh.lyricsSyncedLrc,
                lyricsPlain: res.plainLyrics || fresh.lyricsPlain,
              });
            }
          });
      }
    } else {
      if (ytPlaybackMode === 'ytmusic_win') {
        void window.playerAPI.ytPlayerCmd({ cmd: 'stop' });
      }
      resetYtSessionState();
      set({ playbackBackend: 'native' });
      await window.playerAPI.playTrack(track.id, preferAlbumGainForTrack(track));
      if (track.id > 0) {
        void window.playerAPI.syncLocalTrackLyrics(track.id).then((updated) => {
          if (!updated || seq !== activePlaySeq) return;
          useLibraryStore.getState().updateTrackLocal(updated);
          useQueueStore.getState().updateTrackInQueue(updated);
        });
      }
      if (seq !== activePlaySeq) return;
      if (resumeSeek > 1) {
        await window.playerAPI.seekPlayback(resumeSeek);
        if (seq !== activePlaySeq) return;
      }
    }
    set({
      playing: true,
      paused: false,
      positionSec: resumeSeek,
      durationSec: track.durationMs / 1000,
    });
    saveSessionNow(resumeSeek);
    await get().syncNextPreload();
    if (seq !== activePlaySeq) return;
    broadcastMini(true);

    applyDynamicTintCss(track);

    // Background EBU R128 loudness scan if missing & Sound Check active
    if (track.r128IntegratedLufs == null && track.id > 0 && get().soundCheckEnabled) {
      void window.playerAPI.analyzeTrackLoudness(track.id);
    }

    if (lastNotificationTrackId !== track.id) {
      lastNotificationTrackId = track.id;
      if (useSettingsStore.getState().notificationsEnabled && seq === activePlaySeq) {
        window.playerAPI.notifyTrackNotification(
          track.title,
          `${track.artist} — ${track.album}`,
          track.artHash
        );
      }
    }
  },

  togglePlayPause: async () => {
    const st = get();
    if (!st.playing) {
      const cur = useQueueStore.getState().currentTrack;
      if (cur) {
        await get().playTrackObject(cur);
      }
      return;
    }
    if (ytPlaybackMode === 'ytmusic_win') {
      const nextPaused = !st.paused;
      void window.playerAPI.ytPlayerCmd({ cmd: nextPaused ? 'pause' : 'play' });
      set({ paused: nextPaused });
      broadcastMini();
      return;
    }
    const paused = await window.playerAPI.togglePause();
    set({ paused });
    broadcastMini(true);
  },

  nextTrack: async (manualSkip = true) => {
    const seq = activePlaySeq;
    const q = useQueueStore.getState();
    const cur = q.currentTrack;
    if (manualSkip && cur && cur.id > 0 && get().positionSec < 15) {
      void window.playerAPI.recordPlay(cur.id, false);
    }
    const next = q.advanceNext(manualSkip);
    if (next) {
      await get().playTrackObject(next);
    } else if (q.autoplay && cur) {
      const radio = await fetchAutoplayTracks(cur);
      if (seq !== activePlaySeq) return;
      if (radio.length > 0) {
        q.appendAutoplayTracks(radio);
        const autoNext = q.advanceNext(false);
        if (autoNext) {
          await get().playTrackObject(autoNext);
          return;
        }
      }
      await stopAllEngines(set);
    } else {
      await stopAllEngines(set);
    }
  },

  prevTrack: async () => {
    const wasPlaying = get().playing;
    if (get().positionSec > 3.5) {
      await get().seek(0);
      return;
    }
    const prevId = useQueueStore.getState().currentTrack?.id;
    const prev = useQueueStore.getState().goPrevious();
    if (prev && (wasPlaying || prev.id !== prevId)) {
      await get().playTrackObject(prev);
    } else {
      broadcastMini(true);
    }
  },

  seek: async (seconds) => {
    if (ytPlaybackMode === 'ytmusic_win') {
      void window.playerAPI.ytPlayerCmd({ cmd: 'seek', seconds });
    } else {
      await window.playerAPI.seekPlayback(seconds);
    }
    set({ positionSec: seconds });
    broadcastMini(true);
  },

  setVolume: async (volume, muted = false) => {
    const clamped = Math.max(0, Math.min(100, volume));
    set({ volume: clamped, muted });
    await window.playerAPI.setVolume(clamped, muted);
    void window.playerAPI.ytPlayerCmd({ cmd: 'setVolume', volume: clamped, muted });
    persistDsp(get());
    broadcastMini(true);
  },

  toggleMute: async () => {
    const { volume, muted } = get();
    await get().setVolume(volume, !muted);
  },

  setCrossfade: async (seconds) => {
    set({ crossfadeSec: seconds });
    await window.playerAPI.setCrossfade(seconds);
    persistDsp(get());
  },

  setEqualizer: async (enabled, preampDb, bands, presetName) => {
    set((s) => ({
      eqEnabled: enabled,
      eqPreampDb: preampDb,
      eqBands: bands,
      activePresetName: presetName ?? s.activePresetName,
    }));
    await window.playerAPI.setEqualizer(enabled, preampDb, bands);
    persistDsp(get());
  },

  setSoundCheck: async (enabled) => {
    set({ soundCheckEnabled: enabled });
    await window.playerAPI.setSoundCheck(enabled);
    persistDsp(get());
  },

  setPlaybackSpeed: async (speed) => {
    const clamped = Math.max(0.5, Math.min(2.0, Number(speed) || 1));
    set({ playbackSpeed: clamped });
    await window.playerAPI.setPlaybackSpeed(clamped);
    if (ytPlaybackMode === 'ytmusic_win') {
      void window.playerAPI.ytPlayerCmd({ cmd: 'setSpeed', speed: clamped });
    }
    persistDsp(get());
  },

  setDspOptions: async (mono, balance) => {
    const clampedBal = Math.max(-1, Math.min(1, Number(balance) || 0));
    set({ monoAudio: mono, audioBalance: clampedBal });
    await window.playerAPI.setDspOptions(mono, clampedBal);
    persistDsp(get());
  },

  setSleepTimer: (minutes) => {
    clearSleepTimerInterval(true);
    if (minutes === null) {
      set({ sleepTimerEndsAt: null, sleepTimerMode: 'off' });
      return;
    }
    if (minutes === 'track') {
      set({ sleepTimerEndsAt: null, sleepTimerMode: 'endOfTrack' });
      notifyToast('Sleep timer set for end of current track', 'info');
      return;
    }
    const ms = Math.max(1, minutes) * 60_000;
    const endsAt = Date.now() + ms;
    set({ sleepTimerEndsAt: endsAt, sleepTimerMode: 'duration' });
    notifyToast(`Sleep timer set for ${minutes} min`, 'info');
    sleepTimerInterval = setInterval(() => {
      const remaining = endsAt - Date.now();
      const st = get();
      if (remaining <= 0) {
        const origVol = sleepFadeOriginalVol;
        clearSleepTimerInterval(false);
        set({ sleepTimerEndsAt: null, sleepTimerMode: 'off' });
        void (async () => {
          if (st.playing && !st.paused) {
            await st.togglePlayPause();
          }
          if (origVol !== null) {
            set({ volume: origVol });
            await window.playerAPI.setVolume(origVol, st.muted);
            void window.playerAPI.ytPlayerCmd({
              cmd: 'setVolume',
              volume: origVol,
              muted: st.muted,
            });
          }
        })();
        notifyToast('Sleep timer paused playback', 'info');
        return;
      }
      if (remaining <= 5000 && st.playing && !st.paused && !st.muted) {
        if (sleepFadeOriginalVol === null) {
          sleepFadeOriginalVol = st.volume;
        }
        const fadedVol = Math.max(0, sleepFadeOriginalVol * (remaining / 5000));
        void window.playerAPI.setVolume(fadedVol, false);
        void window.playerAPI.ytPlayerCmd({ cmd: 'setVolume', volume: fadedVol, muted: false });
      }
    }, 250);
  },

  setLoopA: (sec) => {
    const a = sec ?? get().positionSec;
    set((s) => ({
      loopA: a,
      loopB: s.loopB !== null && s.loopB <= a ? null : s.loopB,
    }));
  },

  setLoopB: (sec) => {
    const b = sec ?? get().positionSec;
    const a = get().loopA;
    if (a === null) {
      set({ loopA: b, loopB: null });
      return;
    }
    if (b <= a + 0.25) {
      set({ loopA: b, loopB: null });
      return;
    }
    set({ loopB: b });
  },

  clearLoopAB: () => set({ loopA: null, loopB: null }),

  refreshAudioDevices: async () => {
    const devices = await window.playerAPI.getAudioDevices();
    set({ devices });
  },

  selectAudioDevice: async (deviceName) => {
    set({ audioDevice: deviceName });
    await window.playerAPI.setAudioDevice(deviceName);
    persistDsp(get());
  },

  saveCustomEqPreset: async (name) => {
    const { eqPreampDb, eqBands } = get();
    await window.playerAPI.saveEqPreset(name, eqPreampDb, eqBands);
    const presets = await window.playerAPI.getEqPresets();
    set({ eqPresets: presets, activePresetName: name });
  },

  deleteCustomEqPreset: async (id) => {
    await window.playerAPI.deleteEqPreset(id);
    const presets = await window.playerAPI.getEqPresets();
    set({ eqPresets: presets });
  },

  syncNextPreload: async () => {
    if (ytPlaybackMode === 'ytmusic_win') {
      await window.playerAPI.setNextTrack(null);
      return;
    }
    const next = useQueueStore.getState().peekNextTrack();
    if (next?.source === 'ytmusic' && next.videoId) {
      if (get().crossfadeSec > 0) {
        try {
          const url = await window.playerAPI.ytGetStreamUrl(next.videoId);
          await window.playerAPI.setNextStream(next.id, url);
        } catch {
          await window.playerAPI.setNextStream(null, null);
        }
      } else {
        await window.playerAPI.setNextStream(null, null);
      }
      return;
    }
    await window.playerAPI.setNextTrack(
      next ? next.id : null,
      next ? preferAlbumGainForTrack(next) : false
    );
  },

  stopPlayback: async () => {
    await stopAllEngines(set);
  },

  syncMiniSnapshot: () => {
    broadcastMini(true);
  },
}));

function persistDsp(s: PlayerStoreState) {
  void window.playerAPI.setSetting(
    'dsp',
    JSON.stringify({
      eqEnabled: s.eqEnabled,
      eqPreampDb: s.eqPreampDb,
      eqBands: s.eqBands,
      activePresetName: s.activePresetName,
      crossfadeSec: s.crossfadeSec,
      soundCheckEnabled: s.soundCheckEnabled,
      playbackSpeed: s.playbackSpeed,
      monoAudio: s.monoAudio,
      audioBalance: s.audioBalance,
      volume: s.volume,
      muted: s.muted,
      audioDevice: s.audioDevice,
    })
  );
}
