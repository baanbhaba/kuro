import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { ScanProgress, Track } from './types/player';
import { useLibraryStore } from './store/useLibraryStore';
import { usePlayerStore } from './store/usePlayerStore';
import { useQueueStore } from './store/useQueueStore';
import { useSettingsStore } from './store/useSettingsStore';
import { notifyToast } from './store/useToastStore';
import { artUrl } from './utils/format';
import { TopBar } from './components/TopBar/TopBar';
import { Sidebar } from './components/Sidebar/Sidebar';
import { PlayerDock } from './components/PlayerBar/PlayerDock';
import { StudioPanel } from './components/StudioPanel/StudioPanel';
import { FullScreenPlayer } from './components/FullScreen/FullScreenPlayer';
import { ContextMenu, type ContextMenuState } from './components/Modals/ContextMenu';
import { EqualizerModal } from './components/Modals/EqualizerModal';
import { SmartPlaylistModal } from './components/Modals/SmartPlaylistModal';
import { GetInfoModal } from './components/Modals/GetInfoModal';
import { SettingsModal } from './components/Modals/SettingsModal';
import { ToastContainer } from './components/Common/ToastContainer';
import { HomeView } from './views/HomeView';
import { SongsView } from './views/SongsView';
import { AlbumsView } from './views/AlbumsView';
import { AlbumDetailView } from './views/AlbumDetailView';
import { ArtistsView } from './views/ArtistsView';
import { GenresView } from './views/GenresView';
import { ComposersView } from './views/ComposersView';
import { RadioView } from './views/RadioView';
import { PlaylistView } from './views/PlaylistView';
import { SearchView } from './views/SearchView';
import { YouTubeMusicView } from './views/YouTubeMusicView';

export const App: React.FC = () => {
  const nav = useLibraryStore((s) => s.nav);
  const tracks = useLibraryStore((s) => s.tracks);
  const recentlyAddedAlbums = useLibraryStore((s) => s.recentlyAddedAlbums);
  const compilations = useLibraryStore((s) => s.compilations);
  const refreshAll = useLibraryStore((s) => s.refreshAll);
  const setScanProgress = useLibraryStore((s) => s.setScanProgress);
  const scanFolder = useLibraryStore((s) => s.scanFolder);

  const initEngineListeners = usePlayerStore((s) => s.initEngineListeners);
  const togglePlayPause = usePlayerStore((s) => s.togglePlayPause);
  const nextTrack = usePlayerStore((s) => s.nextTrack);
  const prevTrack = usePlayerStore((s) => s.prevTrack);

  const currentTrack = useQueueStore((s) => s.currentTrack);

  const loadSettings = useSettingsStore((s) => s.loadSettings);
  const dynamicTint = useSettingsStore((s) => s.dynamicTint);
  const toggleLyricsDrawer = useSettingsStore((s) => s.toggleLyricsDrawer);
  const toggleColumnBrowser = useSettingsStore((s) => s.toggleColumnBrowser);
  const toggleSidebarCollapsed = useSettingsStore((s) => s.toggleSidebarCollapsed);
  const setFullScreenOpen = useSettingsStore((s) => s.setFullScreenOpen);
  const syncFullScreenFromWindow = useSettingsStore((s) => s.syncFullScreenFromWindow);
  const setGetInfoTracks = useSettingsStore((s) => s.setGetInfoTracks);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [fileDragActive, setFileDragActive] = useState(false);

  useEffect(() => {
    void loadSettings().then(() => usePlayerStore.getState().restoreLastSession());
    void refreshAll().then(() => {
      const st = useLibraryStore.getState();
      if (st.libraries.some((l) => l.lastScanAt === 0)) {
        void st.rescanAll();
      }
    });
    void initEngineListeners(() => {
      void refreshAll();
    });

    let watchTimer: number | undefined;
    let lastLiveRefreshCount = 0;
    const unsub = window.playerAPI.onNativeEvent((ev) => {
      if (ev.type === 'library:scanProgress') {
        const prog = ev.payload as ScanProgress;
        if (!prog.done) {
          setScanProgress(prog);
        }
        if (!prog.done && prog.added - lastLiveRefreshCount >= 64) {
          lastLiveRefreshCount = prog.added;
          void refreshAll();
        }
        if (prog.done) {
          lastLiveRefreshCount = 0;
        }
      } else if (ev.type === 'library:folderChanged') {
        const { folder } = ev.payload as { folder: string };
        window.clearTimeout(watchTimer);
        watchTimer = window.setTimeout(() => {
          void scanFolder(folder);
        }, 1800);
      }
    });

    const unsubFs = window.playerAPI.onFullScreenChanged((enabled) => {
      syncFullScreenFromWindow(enabled);
    });

    return () => {
      window.clearTimeout(watchTimer);
      unsub();
      unsubFs();
    };
  }, []);

  // Global keyboard shortcuts inside window
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      const inInput =
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        Boolean(target?.isContentEditable);
      const inInteractiveOrDialog =
        tag === 'BUTTON' || tag === 'A' || Boolean(target?.closest('[role="dialog"]'));

      if (
        (e.metaKey || e.ctrlKey) &&
        !e.shiftKey &&
        (e.key.toLowerCase() === 'f' || e.key.toLowerCase() === 'k')
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key === '\\') {
        e.preventDefault();
        toggleSidebarCollapsed();
        return;
      }

      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && ['1', '2', '3', '4', '5'].includes(e.key)) {
        e.preventDefault();
        const lib = useLibraryStore.getState();
        const map = ['home', 'songs', 'albums', 'artists', 'ytmusic'] as const;
        const idx = Number(e.key) - 1;
        if (map[idx]) lib.navigate({ type: map[idx] });
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setFullScreenOpen(true);
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        void window.playerAPI.toggleMiniPlayer();
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        toggleLyricsDrawer();
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        toggleColumnBrowser();
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        const st = useSettingsStore.getState();
        st.setEqModalOpen(!st.eqModalOpen);
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'i') {
        e.preventDefault();
        if (currentTrack && currentTrack.source !== 'ytmusic') {
          setGetInfoTracks([currentTrack]);
        }
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key === 'ArrowRight') {
        e.preventDefault();
        void nextTrack(true);
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key === 'ArrowLeft') {
        e.preventDefault();
        void prevTrack();
        return;
      }

      if (e.key === 'Escape') {
        const st = useSettingsStore.getState();
        st.setFullScreenOpen(false);
        st.setEqModalOpen(false);
        st.setSettingsModalOpen(false);
        st.setGetInfoTracks(null);
        st.setSmartPlaylistModal(null);
        setContextMenu(null);
        return;
      }

      if (inInput) return;

      if (!e.metaKey && !e.ctrlKey && !e.altKey) {
        if (e.code === 'Space' && !inInteractiveOrDialog) {
          e.preventDefault();
          void togglePlayPause();
          return;
        }
        const st = useSettingsStore.getState();
        const hasModalOpen =
          st.eqModalOpen ||
          st.settingsModalOpen ||
          Boolean(st.getInfoTracks) ||
          Boolean(st.smartPlaylistModal);
        if (hasModalOpen) return;

        if (e.key === 'ArrowRight') {
          e.preventDefault();
          const p = usePlayerStore.getState();
          void p.seek(Math.min(p.durationSec || p.positionSec + 5, p.positionSec + 5));
          return;
        }
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          const p = usePlayerStore.getState();
          void p.seek(Math.max(0, p.positionSec - 5));
          return;
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          const p = usePlayerStore.getState();
          void p.setVolume(Math.min(100, p.volume + 5), false);
          return;
        }
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          const p = usePlayerStore.getState();
          void p.setVolume(Math.max(0, p.volume - 5), p.muted);
          return;
        }
        if (e.key.toLowerCase() === 'm') {
          e.preventDefault();
          void usePlayerStore.getState().toggleMute();
          return;
        }
        if (e.key.toLowerCase() === 'l') {
          e.preventDefault();
          toggleLyricsDrawer();
          return;
        }
        if (e.key.toLowerCase() === 'q') {
          e.preventDefault();
          useSettingsStore.getState().toggleQueueDrawer();
          return;
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    currentTrack,
    nextTrack,
    prevTrack,
    togglePlayPause,
    setFullScreenOpen,
    setGetInfoTracks,
    toggleLyricsDrawer,
    toggleColumnBrowser,
    toggleSidebarCollapsed,
  ]);

  const favoriteTracks = useMemo(() => tracks.filter((t) => t.loved), [tracks]);
  const ambientArtUrl = currentTrack ? artUrl(currentTrack.artHash, 'thumb') : null;

  const openTrackMenu = (
    x: number,
    y: number,
    ctxTracks: Track[],
    playlistId?: number,
    playlistTrackPosition?: number
  ) => {
    setContextMenu({ x, y, tracks: ctxTracks, playlistId, playlistTrackPosition });
  };

  const renderMainContent = () => {
    switch (nav.type) {
      case 'home':
        return <HomeView onContextMenuTracks={openTrackMenu} />;
      case 'new':
        return (
          <AlbumsView
            title="New Additions"
            albumsOverride={recentlyAddedAlbums}
            onContextMenuTracks={openTrackMenu}
          />
        );
      case 'radio':
        return <RadioView />;
      case 'recentlyAdded':
        return (
          <AlbumsView
            title="Recently Added"
            albumsOverride={recentlyAddedAlbums}
            onContextMenuTracks={openTrackMenu}
          />
        );
      case 'artists':
        return (
          <ArtistsView
            initialArtist={nav.selectedArtist}
            onContextMenuTracks={openTrackMenu}
          />
        );
      case 'albums':
        return <AlbumsView onContextMenuTracks={openTrackMenu} />;
      case 'albumDetail':
        return (
          <AlbumDetailView
            album={nav.album}
            albumArtist={nav.albumArtist}
            onContextMenuTracks={openTrackMenu}
          />
        );
      case 'songs':
        return <SongsView onContextMenuTracks={openTrackMenu} />;
      case 'genres':
        return (
          <GenresView
            selectedGenre={nav.selectedGenre}
            onContextMenuTracks={openTrackMenu}
          />
        );
      case 'composers':
        return (
          <ComposersView
            selectedComposer={nav.selectedComposer}
            onContextMenuTracks={openTrackMenu}
          />
        );
      case 'compilations':
        return (
          <AlbumsView
            title="Compilations"
            albumsOverride={compilations}
            onContextMenuTracks={openTrackMenu}
          />
        );
      case 'favorites':
        return (
          <SongsView
            title="Favorites"
            tracksOverride={favoriteTracks}
            onContextMenuTracks={openTrackMenu}
          />
        );
      case 'playlist':
        return (
          <PlaylistView
            playlistId={nav.playlistId}
            onContextMenuTracks={openTrackMenu}
          />
        );
      case 'search':
        return (
          <SearchView
            query={nav.query}
            onContextMenuTracks={openTrackMenu}
          />
        );
      case 'ytmusic':
        return (
          <YouTubeMusicView
            initialBrowse={
              nav.browseKind && nav.browseId
                ? { kind: nav.browseKind, id: nav.browseId }
                : undefined
            }
            onContextMenuTracks={openTrackMenu}
          />
        );
    }
  };

  const handleFileDrop = async (e: React.DragEvent) => {
    setFileDragActive(false);
    if (!e.dataTransfer?.files || e.dataTransfer.files.length === 0) return;
    e.preventDefault();
    const droppedFiles = Array.from(e.dataTransfer.files);
    const paths = window.playerAPI.getPathsForFiles(droppedFiles).filter(Boolean);
    if (paths.length === 0) return;
    try {
      const imported = await window.playerAPI.importAudioFiles(paths);
      if (imported.length > 0) {
        await refreshAll();
        await usePlayerStore.getState().playNow(imported, 0, false);
        notifyToast(
          `Imported & playing ${imported.length} track${imported.length === 1 ? '' : 's'}`,
          'success'
        );
      } else {
        notifyToast('No supported audio files found in drop', 'info');
      }
    } catch (err) {
      notifyToast(`Import failed: ${String(err)}`, 'error');
    }
  };

  return (
    <div
      onDragOver={(e) => {
        if (e.dataTransfer?.types.includes('Files')) {
          e.preventDefault();
          if (!fileDragActive) setFileDragActive(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target || !e.currentTarget.contains(e.relatedTarget as Node)) {
          setFileDragActive(false);
        }
      }}
      onDrop={(e) => void handleFileDrop(e)}
      className="h-screen w-screen flex flex-col overflow-hidden bg-[var(--am-bg)] text-[var(--am-text)] relative"
    >
      {/* Subtle Ambient Artwork Wash (GPU-cached static layer) */}
      {dynamicTint && currentTrack && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 overflow-hidden transform-gpu"
        >
          {ambientArtUrl ? (
            <img
              src={ambientArtUrl}
              alt=""
              decoding="async"
              className="w-full h-full object-cover scale-115 blur-[48px] saturate-150 opacity-[0.16] transition-opacity duration-500 transform-gpu"
            />
          ) : (
            <div
              className="w-full h-full opacity-20"
              style={{
                background: `radial-gradient(circle at 25% 25%, ${currentTrack.dominantColors[0] ?? '#52525b'}44, transparent 55%), radial-gradient(circle at 80% 80%, ${currentTrack.dominantColors[1] ?? '#3f3f46'}33, transparent 55%)`,
              }}
            />
          )}
        </div>
      )}

      {/* Top Command & Window Chrome Bar */}
      <div className="relative z-10 flex flex-col h-full w-full overflow-hidden">
      <TopBar searchInputRef={searchInputRef} />

      {/* Main Workspace Row */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        <Sidebar />

        <main
          key={`${nav.type}-${'playlistId' in nav ? nav.playlistId : 'album' in nav ? nav.album : 'selectedArtist' in nav ? nav.selectedArtist : 'selectedGenre' in nav ? nav.selectedGenre : 'selectedComposer' in nav ? nav.selectedComposer : ''}`}
          className="am-view-enter flex-1 min-w-0 h-full overflow-hidden"
          style={{ background: 'var(--am-main)' }}
        >
          {renderMainContent()}
        </main>

        <StudioPanel />
      </div>

      {/* Edge-to-Edge Bottom Player Bar */}
      <PlayerDock
        onOpenContextMenu={(x, y) => {
          if (currentTrack) openTrackMenu(x, y, [currentTrack]);
        }}
      />
      </div>

      {/* Overlays & Modals */}
      <FullScreenPlayer />
      <EqualizerModal />
      <SmartPlaylistModal />
      <GetInfoModal />
      <SettingsModal />
      <ContextMenu menu={contextMenu} onClose={() => setContextMenu(null)} />
      <ToastContainer />
      {fileDragActive && (
        <div className="pointer-events-none fixed inset-0 z-[150] bg-black/55 backdrop-blur-md flex items-center justify-center">
          <div className="px-8 py-6 rounded-2xl border border-dashed border-[var(--am-border-strong)] bg-[var(--am-bg-elevated)] backdrop-blur-2xl text-center shadow-2xl">
            <div className="text-base font-bold">Drop audio files or folders to import & play</div>
            <div className="text-xs text-[var(--am-text-secondary)] mt-1">
              FLAC, ALAC, WAV, AIFF, MP3, M4A, Ogg, Opus
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
