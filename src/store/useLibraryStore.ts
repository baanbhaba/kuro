import { create } from 'zustand';
import type {
  Album,
  Artist,
  Genre,
  HomeData,
  LibraryFolder,
  NavSection,
  Playlist,
  ScanProgress,
  Track,
} from '../types/player';

interface LibraryState {
  libraries: LibraryFolder[];
  tracks: Track[];
  albums: Album[];
  recentlyAddedAlbums: Album[];
  compilations: Album[];
  artists: Artist[];
  genres: Genre[];
  composers: Artist[];
  playlists: Playlist[];
  homeData: HomeData | null;

  loading: boolean;
  scanProgress: ScanProgress | null;

  nav: NavSection;
  backStack: NavSection[];
  forwardStack: NavSection[];

  navigate: (next: NavSection) => void;
  goBack: () => void;
  goForward: () => void;
  refreshAll: () => Promise<void>;
  refreshPlaylists: () => Promise<void>;
  addAndScanFolder: () => Promise<void>;
  scanFolder: (folderPath: string) => Promise<void>;
  rescanAll: () => Promise<void>;
  removeFolder: (folderPath: string) => Promise<void>;
  toggleLoveTrack: (track: Track) => Promise<Track>;
  rateTrack: (track: Track, rating: number) => Promise<Track>;
  setScanProgress: (prog: ScanProgress | null) => void;
  updateTrackLocal: (updated: Track) => void;
}

export const useLibraryStore = create<LibraryState>((set, get) => ({
  libraries: [],
  tracks: [],
  albums: [],
  recentlyAddedAlbums: [],
  compilations: [],
  artists: [],
  genres: [],
  composers: [],
  playlists: [],
  homeData: null,

  loading: true,
  scanProgress: null,

  nav: { type: 'home' },
  backStack: [],
  forwardStack: [],

  navigate: (next) => {
    const cur = get().nav;
    if (JSON.stringify(cur) === JSON.stringify(next)) return;
    set((s) => ({
      nav: next,
      backStack: [...s.backStack, cur].slice(-30),
      forwardStack: [],
    }));
  },

  goBack: () => {
    const s = get();
    if (s.backStack.length === 0) return;
    const prev = s.backStack[s.backStack.length - 1];
    set({
      nav: prev,
      backStack: s.backStack.slice(0, -1),
      forwardStack: [s.nav, ...s.forwardStack].slice(0, 30),
    });
  },

  goForward: () => {
    const s = get();
    if (s.forwardStack.length === 0) return;
    const next = s.forwardStack[0];
    set({
      nav: next,
      backStack: [...s.backStack, s.nav].slice(-30),
      forwardStack: s.forwardStack.slice(1),
    });
  },

  refreshAll: async () => {
    try {
      const [
        libraries,
        tracks,
        albums,
        recentlyAddedAlbums,
        compilations,
        artists,
        genres,
        composers,
        playlists,
        homeData,
      ] = await Promise.all([
        window.playerAPI.getLibraries(),
        window.playerAPI.getAllTracks(),
        window.playerAPI.getAlbums(false),
        window.playerAPI.getRecentlyAddedAlbums(60),
        window.playerAPI.getAlbums(true),
        window.playerAPI.getArtists(),
        window.playerAPI.getGenres(),
        window.playerAPI.getComposers(),
        window.playerAPI.getPlaylists(),
        window.playerAPI.getHomeData(),
      ]);
      set({
        libraries,
        tracks,
        albums,
        recentlyAddedAlbums,
        compilations,
        artists,
        genres,
        composers,
        playlists,
        homeData,
      });
    } finally {
      set({ loading: false });
    }
  },

  refreshPlaylists: async () => {
    const playlists = await window.playerAPI.getPlaylists();
    set({ playlists });
  },

  addAndScanFolder: async () => {
    const folder = await window.playerAPI.pickFolder();
    if (!folder) return;
    await get().scanFolder(folder);
  },

  scanFolder: async (folderPath) => {
    set({
      scanProgress: {
        folder: folderPath,
        totalFiles: 0,
        scannedFiles: 0,
        added: 0,
        updated: 0,
        removed: 0,
        done: false,
      },
    });
    try {
      await window.playerAPI.scanLibraryFolder(folderPath);
    } finally {
      await get().refreshAll();
      set({ scanProgress: null });
    }
  },

  rescanAll: async () => {
    if (get().scanProgress) return;
    set({
      scanProgress: {
        folder: 'All Libraries',
        totalFiles: 0,
        scannedFiles: 0,
        added: 0,
        updated: 0,
        removed: 0,
        done: false,
      },
    });
    try {
      await window.playerAPI.rescanAllLibraries();
    } finally {
      await get().refreshAll();
      set({ scanProgress: null });
    }
  },

  removeFolder: async (folderPath) => {
    await window.playerAPI.removeLibraryFolder(folderPath);
    await get().refreshAll();
  },

  toggleLoveTrack: async (track) => {
    const nextLoved = !track.loved;
    await window.playerAPI.setTrackLoved(track.id, nextLoved);
    const updated = { ...track, loved: nextLoved };
    get().updateTrackLocal(updated);
    return updated;
  },

  rateTrack: async (track, rating) => {
    await window.playerAPI.setTrackRating(track.id, rating);
    const updated = { ...track, rating };
    get().updateTrackLocal(updated);
    return updated;
  },

  setScanProgress: (prog) => set({ scanProgress: prog }),

  updateTrackLocal: (updated) => {
    set((s) => ({
      tracks: s.tracks.map((t) => (t.id === updated.id ? updated : t)),
      homeData: s.homeData
        ? {
            ...s.homeData,
            recentlyPlayed: s.homeData.recentlyPlayed.map((t) =>
              t.id === updated.id ? updated : t
            ),
            favoriteTracks: updated.loved
              ? s.homeData.favoriteTracks.some((t) => t.id === updated.id)
                ? s.homeData.favoriteTracks.map((t) => (t.id === updated.id ? updated : t))
                : [updated, ...s.homeData.favoriteTracks]
              : s.homeData.favoriteTracks.filter((t) => t.id !== updated.id),
          }
        : null,
    }));
  },
}));
