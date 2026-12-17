import { create } from 'zustand';
import type {
  YtAlbumDetail,
  YtArtistDetail,
  YtAuthStatus,
  YtPlaylistDetail,
  YtSearchResults,
  YtSection,
} from '../types/player';

export type YtPage =
  | { page: 'home' }
  | { page: 'explore' }
  | { page: 'library' }
  | { page: 'search'; query: string }
  | { page: 'album'; id: string }
  | { page: 'artist'; id: string }
  | { page: 'playlist'; id: string };

interface YtMusicState {
  page: YtPage;
  history: YtPage[];
  searchInput: string;
  lastSearchQuery: string;
  authStatus: YtAuthStatus;
  loading: boolean;
  authBusy: boolean;
  error: string;
  homeSections: YtSection[];
  exploreSections: YtSection[];
  librarySections: YtSection[];
  searchResults: YtSearchResults | null;
  albumDetail: YtAlbumDetail | null;
  artistDetail: YtArtistDetail | null;
  playlistDetail: YtPlaylistDetail | null;

  setPage: (page: YtPage) => void;
  pushPage: (next: YtPage) => void;
  goBack: () => void;
  setSearchInput: (q: string) => void;
  setLastSearchQuery: (q: string) => void;
  setAuthStatus: (status: YtAuthStatus) => void;
  setLoading: (loading: boolean) => void;
  setAuthBusy: (busy: boolean) => void;
  setError: (error: string) => void;
  setHomeSections: (sections: YtSection[]) => void;
  setExploreSections: (sections: YtSection[]) => void;
  setLibrarySections: (sections: YtSection[]) => void;
  setSearchResults: (results: YtSearchResults | null) => void;
  setAlbumDetail: (detail: YtAlbumDetail | null) => void;
  setArtistDetail: (detail: YtArtistDetail | null) => void;
  setPlaylistDetail: (detail: YtPlaylistDetail | null) => void;
  clearForSignOut: () => void;
}

export const useYtMusicStore = create<YtMusicState>((set) => ({
  page: { page: 'home' },
  history: [],
  searchInput: '',
  lastSearchQuery: '',
  authStatus: { signedIn: false, accountName: '', accountHandle: '', avatarUrl: '' },
  loading: false,
  authBusy: false,
  error: '',
  homeSections: [],
  exploreSections: [],
  librarySections: [],
  searchResults: null,
  albumDetail: null,
  artistDetail: null,
  playlistDetail: null,

  setPage: (page) => set({ page }),
  pushPage: (next) =>
    set((s) => {
      if (JSON.stringify(next) === JSON.stringify(s.page)) return s;
      return {
        history: [...s.history.slice(-24), s.page],
        page: next,
      };
    }),
  goBack: () =>
    set((s) => {
      if (s.history.length === 0) return s;
      const prev = s.history[s.history.length - 1];
      return {
        history: s.history.slice(0, -1),
        page: prev,
      };
    }),
  setSearchInput: (searchInput) => set({ searchInput }),
  setLastSearchQuery: (lastSearchQuery) => set({ lastSearchQuery }),
  setAuthStatus: (authStatus) => set({ authStatus }),
  setLoading: (loading) => set({ loading }),
  setAuthBusy: (authBusy) => set({ authBusy }),
  setError: (error) => set({ error }),
  setHomeSections: (homeSections) => set({ homeSections }),
  setExploreSections: (exploreSections) => set({ exploreSections }),
  setLibrarySections: (librarySections) => set({ librarySections }),
  setSearchResults: (searchResults) => set({ searchResults }),
  setAlbumDetail: (albumDetail) => set({ albumDetail }),
  setArtistDetail: (artistDetail) => set({ artistDetail }),
  setPlaylistDetail: (playlistDetail) => set({ playlistDetail }),
  clearForSignOut: () =>
    set((s) => ({
      librarySections: [],
      page: s.page.page === 'library' ? { page: 'home' } : s.page,
    })),
}));
