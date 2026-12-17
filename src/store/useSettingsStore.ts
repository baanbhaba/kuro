import { create } from 'zustand';
import type { Track } from '../types/player';

export type ThemeMode = 'dark' | 'light' | 'auto';
export type SoundCheckMode = 'auto' | 'track' | 'album';
export type StudioTab = 'lyrics' | 'queue';

interface SettingsState {
  theme: ThemeMode;
  dynamicTint: boolean;
  onlineEnrichment: boolean;
  notificationsEnabled: boolean;
  showColumnBrowser: boolean;
  soundCheckMode: SoundCheckMode;
  closeToTray: boolean;
  resumeSessionOnLaunch: boolean;

  sidebarCollapsed: boolean;
  studioPanelOpen: boolean;
  studioTab: StudioTab;

  lyricsDrawerOpen: boolean;
  queueDrawerOpen: boolean;
  fullScreenOpen: boolean;

  eqModalOpen: boolean;
  settingsModalOpen: boolean;
  getInfoTracks: Track[] | null;
  smartPlaylistModal: { mode: 'create' } | { mode: 'edit'; playlistId: number } | null;

  loadSettings: () => Promise<void>;
  setTheme: (theme: ThemeMode) => void;
  setDynamicTint: (enabled: boolean) => void;
  setOnlineEnrichment: (enabled: boolean) => void;
  setNotificationsEnabled: (enabled: boolean) => void;
  setSoundCheckMode: (mode: SoundCheckMode) => void;
  setCloseToTray: (enabled: boolean) => void;
  setResumeSessionOnLaunch: (enabled: boolean) => void;
  toggleColumnBrowser: () => void;

  toggleSidebarCollapsed: () => void;
  setStudioPanelOpen: (open: boolean) => void;
  toggleStudioPanel: () => void;
  setStudioTab: (tab: StudioTab) => void;

  toggleLyricsDrawer: () => void;
  toggleQueueDrawer: () => void;
  setFullScreenOpen: (open: boolean) => void;
  syncFullScreenFromWindow: (open: boolean) => void;

  setEqModalOpen: (open: boolean) => void;
  setSettingsModalOpen: (open: boolean) => void;
  setGetInfoTracks: (tracks: Track[] | null) => void;
  setSmartPlaylistModal: (
    modal: { mode: 'create' } | { mode: 'edit'; playlistId: number } | null
  ) => void;
}

function safeParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

let themeMediaCleanup: (() => void) | null = null;
let themeApplySeq = 0;

function setDomTheme(resolved: 'dark' | 'light') {
  document.documentElement.setAttribute('data-theme', resolved);
}

function applyThemeToDom(theme: ThemeMode) {
  themeMediaCleanup?.();
  themeMediaCleanup = null;
  const seq = ++themeApplySeq;

  if (theme === 'auto') {
    const cleanups: Array<() => void> = [];
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      const syncFromMedia = () => {
        setDomTheme(mq.matches ? 'dark' : 'light');
      };
      syncFromMedia();
      mq.addEventListener('change', syncFromMedia);
      cleanups.push(() => mq.removeEventListener('change', syncFromMedia));
    } else {
      setDomTheme('dark');
    }

    const unsubNative = window.playerAPI?.onThemeUpdated?.((resolved) => {
      if (seq === themeApplySeq && (resolved === 'dark' || resolved === 'light')) {
        setDomTheme(resolved);
      }
    });
    if (typeof unsubNative === 'function') {
      cleanups.push(unsubNative);
    }

    themeMediaCleanup = () => {
      for (const fn of cleanups) fn();
    };

    void window.playerAPI
      ?.setThemeSource?.('auto')
      ?.then?.((resolved) => {
        if (seq === themeApplySeq && (resolved === 'dark' || resolved === 'light')) {
          setDomTheme(resolved);
        }
      })
      ?.catch?.(() => {});
    return;
  }

  setDomTheme(theme);
  void window.playerAPI?.setThemeSource?.(theme)?.catch?.(() => {});
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  theme: 'dark',
  dynamicTint: true,
  onlineEnrichment: false,
  notificationsEnabled: false,
  showColumnBrowser: false,
  soundCheckMode: 'auto',
  closeToTray: true,
  resumeSessionOnLaunch: true,

  sidebarCollapsed: false,
  studioPanelOpen: false,
  studioTab: 'queue',

  lyricsDrawerOpen: false,
  queueDrawerOpen: false,
  fullScreenOpen: false,

  eqModalOpen: false,
  settingsModalOpen: false,
  getInfoTracks: null,
  smartPlaylistModal: null,

  loadSettings: async () => {
    const [
      themeRaw,
      tintRaw,
      onlineRaw,
      notifRaw,
      colRaw,
      scModeRaw,
      trayRaw,
      resumeRaw,
      railRaw,
      studioOpenRaw,
      studioTabRaw,
    ] = await Promise.all([
      window.playerAPI.getSetting('theme'),
      window.playerAPI.getSetting('dynamicTint'),
      window.playerAPI.getSetting('onlineEnrichment'),
      window.playerAPI.getSetting('notificationsEnabled'),
      window.playerAPI.getSetting('showColumnBrowser'),
      window.playerAPI.getSetting('soundCheckMode'),
      window.playerAPI.getSetting('closeToTray'),
      window.playerAPI.getSetting('resumeSessionOnLaunch'),
      window.playerAPI.getSetting('sidebarCollapsed'),
      window.playerAPI.getSetting('studioPanelOpen'),
      window.playerAPI.getSetting('studioTab'),
    ]);

    const parsedTheme = safeParse<string>(themeRaw, 'dark');
    const theme: ThemeMode =
      parsedTheme === 'light' || parsedTheme === 'auto' ? parsedTheme : 'dark';
    const dynamicTint = Boolean(safeParse(tintRaw, true));
    const onlineEnrichment = Boolean(safeParse(onlineRaw, false));
    const notificationsEnabled = Boolean(safeParse(notifRaw, false));
    const showColumnBrowser = Boolean(safeParse(colRaw, false));
    const parsedScMode = safeParse<string>(scModeRaw, 'auto');
    const soundCheckMode: SoundCheckMode =
      parsedScMode === 'track' || parsedScMode === 'album' ? parsedScMode : 'auto';
    const closeToTray = safeParse<boolean>(trayRaw, true) !== false;
    const resumeSessionOnLaunch = safeParse<boolean>(resumeRaw, true) !== false;
    const sidebarCollapsed = Boolean(safeParse(railRaw, false));
    const studioPanelOpen = Boolean(safeParse(studioOpenRaw, false));
    const parsedStudioTab = safeParse<string>(studioTabRaw, 'queue');
    const studioTab: StudioTab = parsedStudioTab === 'lyrics' ? 'lyrics' : 'queue';

    applyThemeToDom(theme);
    set({
      theme,
      dynamicTint,
      onlineEnrichment,
      notificationsEnabled,
      showColumnBrowser,
      soundCheckMode,
      closeToTray,
      resumeSessionOnLaunch,
      sidebarCollapsed,
      studioPanelOpen,
      studioTab,
      lyricsDrawerOpen: studioPanelOpen && studioTab === 'lyrics',
      queueDrawerOpen: studioPanelOpen && studioTab === 'queue',
    });
  },

  setTheme: (theme) => {
    applyThemeToDom(theme);
    set({ theme });
    void window.playerAPI.setSetting('theme', JSON.stringify(theme));
  },

  setDynamicTint: (enabled) => {
    set({ dynamicTint: enabled });
    if (!enabled) {
      document.documentElement.style.setProperty('--am-dynamic-1', '#a1a1aa');
      document.documentElement.style.setProperty('--am-dynamic-2', '#52525b');
    }
    void window.playerAPI.setSetting('dynamicTint', JSON.stringify(enabled));
  },

  setOnlineEnrichment: (enabled) => {
    set({ onlineEnrichment: enabled });
    void window.playerAPI.setSetting('onlineEnrichment', JSON.stringify(enabled));
  },

  setNotificationsEnabled: (enabled) => {
    set({ notificationsEnabled: enabled });
    void window.playerAPI.setSetting('notificationsEnabled', JSON.stringify(enabled));
  },

  setSoundCheckMode: (mode) => {
    set({ soundCheckMode: mode });
    void window.playerAPI.setSetting('soundCheckMode', JSON.stringify(mode));
  },

  setCloseToTray: (enabled) => {
    set({ closeToTray: enabled });
    void window.playerAPI.setSetting('closeToTray', JSON.stringify(enabled));
  },

  setResumeSessionOnLaunch: (enabled) => {
    set({ resumeSessionOnLaunch: enabled });
    void window.playerAPI.setSetting('resumeSessionOnLaunch', JSON.stringify(enabled));
  },

  toggleColumnBrowser: () => {
    const next = !get().showColumnBrowser;
    set({ showColumnBrowser: next });
    void window.playerAPI.setSetting('showColumnBrowser', JSON.stringify(next));
  },

  toggleSidebarCollapsed: () => {
    const next = !get().sidebarCollapsed;
    set({ sidebarCollapsed: next });
    void window.playerAPI.setSetting('sidebarCollapsed', JSON.stringify(next));
  },

  setStudioPanelOpen: (open) => {
    const tab = get().studioTab;
    set({
      studioPanelOpen: open,
      lyricsDrawerOpen: open && tab === 'lyrics',
      queueDrawerOpen: open && tab === 'queue',
    });
    void window.playerAPI.setSetting('studioPanelOpen', JSON.stringify(open));
  },

  toggleStudioPanel: () => {
    get().setStudioPanelOpen(!get().studioPanelOpen);
  },

  setStudioTab: (tab) => {
    set({
      studioPanelOpen: true,
      studioTab: tab,
      lyricsDrawerOpen: tab === 'lyrics',
      queueDrawerOpen: tab === 'queue',
    });
    void window.playerAPI.setSetting('studioPanelOpen', JSON.stringify(true));
    void window.playerAPI.setSetting('studioTab', JSON.stringify(tab));
  },

  toggleLyricsDrawer: () => {
    const s = get();
    const isShowingLyrics = s.studioPanelOpen && s.studioTab === 'lyrics';
    if (isShowingLyrics) {
      s.setStudioPanelOpen(false);
    } else {
      s.setStudioTab('lyrics');
    }
  },

  toggleQueueDrawer: () => {
    const s = get();
    const isShowingQueue = s.studioPanelOpen && s.studioTab === 'queue';
    if (isShowingQueue) {
      s.setStudioPanelOpen(false);
    } else {
      s.setStudioTab('queue');
    }
  },

  setFullScreenOpen: (open) => {
    window.playerAPI.setFullScreen(open);
    set({ fullScreenOpen: open });
  },

  syncFullScreenFromWindow: (open) => {
    set({ fullScreenOpen: open });
  },

  setEqModalOpen: (open) => set({ eqModalOpen: open }),
  setSettingsModalOpen: (open) => set({ settingsModalOpen: open }),
  setGetInfoTracks: (tracks) => set({ getInfoTracks: tracks }),
  setSmartPlaylistModal: (modal) => set({ smartPlaylistModal: modal }),
}));
