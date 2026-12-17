import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useToastStore } from './useToastStore';
import { useSettingsStore } from './useSettingsStore';
import { usePlayerStore } from './usePlayerStore';
import type { PlayerAPI } from '../types/player';

function installMockApi(settingsMap: Record<string, string> = {}) {
  const setSetting = vi.fn(async (key: string, val: string) => {
    settingsMap[key] = val;
  });
  const getSetting = vi.fn(async (key: string) => settingsMap[key] ?? null);
  const setPlaybackSpeed = vi.fn(async () => {});
  const setDspOptions = vi.fn(async () => {});
  const setVolume = vi.fn(async () => {});
  const ytPlayerCmd = vi.fn(async () => {});

  const mockApi = {
    getSetting,
    setSetting,
    setPlaybackSpeed,
    setDspOptions,
    setVolume,
    ytPlayerCmd,
  } as unknown as PlayerAPI;

  Object.defineProperty(window, 'playerAPI', {
    value: mockApi,
    writable: true,
    configurable: true,
  });

  if (!window.matchMedia) {
    Object.defineProperty(window, 'matchMedia', {
      value: () => ({
        matches: true,
        addEventListener: () => {},
        removeEventListener: () => {},
      }),
      writable: true,
      configurable: true,
    });
  }

  return { setSetting, getSetting, setPlaybackSpeed, setDspOptions };
}

describe('useToastStore, useSettingsStore & usePlayerStore helpers', () => {
  beforeEach(() => {
    useToastStore.setState({ toasts: [] });
    usePlayerStore.getState().setSleepTimer(null);
    usePlayerStore.getState().clearLoopAB();
  });

  it('queues, caps, and dismisses toast notifications', () => {
    const store = useToastStore.getState();
    const id1 = store.showToast('First', 'info', 0);
    store.showToast('Second', 'success', 0);
    store.showToast('Third', 'error', 0);
    store.showToast('Fourth', 'info', 0);
    store.showToast('Fifth', 'info', 0);

    const items = useToastStore.getState().toasts;
    expect(items).toHaveLength(4);
    expect(items[0].message).toBe('Second');
    expect(items[3].message).toBe('Fifth');

    store.dismissToast(items[0].id);
    expect(useToastStore.getState().toasts.some((t) => t.id === id1)).toBe(false);
    expect(useToastStore.getState().toasts).toHaveLength(3);
  });

  it('loads and persists closeToTray and resumeSessionOnLaunch defaults and overrides', async () => {
    const { setSetting } = installMockApi({
      closeToTray: 'false',
      resumeSessionOnLaunch: 'false',
    });

    await useSettingsStore.getState().loadSettings();
    expect(useSettingsStore.getState().closeToTray).toBe(false);
    expect(useSettingsStore.getState().resumeSessionOnLaunch).toBe(false);

    useSettingsStore.getState().setCloseToTray(true);
    useSettingsStore.getState().setResumeSessionOnLaunch(true);
    expect(useSettingsStore.getState().closeToTray).toBe(true);
    expect(useSettingsStore.getState().resumeSessionOnLaunch).toBe(true);
    expect(setSetting).toHaveBeenCalledWith('closeToTray', 'true');
    expect(setSetting).toHaveBeenCalledWith('resumeSessionOnLaunch', 'true');
  });

  it('validates A-B loop bounds, sleep timer modes, and DSP/speed clamping', async () => {
    const { setPlaybackSpeed, setDspOptions } = installMockApi();
    const player = usePlayerStore.getState();

    player.setLoopA(30);
    player.setLoopB(25);
    expect(usePlayerStore.getState().loopA).toBe(25);
    expect(usePlayerStore.getState().loopB).toBeNull();

    player.setLoopB(45);
    expect(usePlayerStore.getState().loopA).toBe(25);
    expect(usePlayerStore.getState().loopB).toBe(45);
    player.clearLoopAB();
    expect(usePlayerStore.getState().loopA).toBeNull();
    expect(usePlayerStore.getState().loopB).toBeNull();

    player.setSleepTimer('track');
    expect(usePlayerStore.getState().sleepTimerMode).toBe('endOfTrack');
    player.setSleepTimer(10);
    expect(usePlayerStore.getState().sleepTimerMode).toBe('duration');
    expect(usePlayerStore.getState().sleepTimerEndsAt).not.toBeNull();
    player.setSleepTimer(null);
    expect(usePlayerStore.getState().sleepTimerMode).toBe('off');

    await player.setPlaybackSpeed(5);
    expect(setPlaybackSpeed).toHaveBeenCalledWith(2);
    await player.setDspOptions(true, -3);
    expect(setDspOptions).toHaveBeenCalledWith(true, -1);
  });

  it('persists sidebarCollapsed and synchronizes studio panel tabs with drawer toggles', async () => {
    const { setSetting } = installMockApi({
      sidebarCollapsed: 'true',
      studioPanelOpen: 'true',
      studioTab: '"queue"',
    });

    await useSettingsStore.getState().loadSettings();
    expect(useSettingsStore.getState().sidebarCollapsed).toBe(true);
    expect(useSettingsStore.getState().studioPanelOpen).toBe(true);
    expect(useSettingsStore.getState().studioTab).toBe('queue');
    expect(useSettingsStore.getState().queueDrawerOpen).toBe(true);
    expect(useSettingsStore.getState().lyricsDrawerOpen).toBe(false);

    useSettingsStore.getState().toggleSidebarCollapsed();
    expect(useSettingsStore.getState().sidebarCollapsed).toBe(false);
    expect(setSetting).toHaveBeenCalledWith('sidebarCollapsed', 'false');

    useSettingsStore.getState().toggleLyricsDrawer();
    expect(useSettingsStore.getState().studioPanelOpen).toBe(true);
    expect(useSettingsStore.getState().studioTab).toBe('lyrics');
    expect(useSettingsStore.getState().lyricsDrawerOpen).toBe(true);
    expect(useSettingsStore.getState().queueDrawerOpen).toBe(false);

    useSettingsStore.getState().toggleLyricsDrawer();
    expect(useSettingsStore.getState().studioPanelOpen).toBe(false);
    expect(useSettingsStore.getState().lyricsDrawerOpen).toBe(false);

    useSettingsStore.getState().toggleQueueDrawer();
    expect(useSettingsStore.getState().studioPanelOpen).toBe(true);
    expect(useSettingsStore.getState().studioTab).toBe('queue');
    expect(useSettingsStore.getState().queueDrawerOpen).toBe(true);
  });

  it('resolves dark, light, and auto themes with nativeTheme sync', async () => {
    installMockApi({ theme: '"auto"' });
    let themeCb: ((resolved: 'dark' | 'light') => void) | undefined;
    const setThemeSource = vi.fn(async (mode: 'dark' | 'light' | 'auto') =>
      mode === 'dark' ? 'dark' : 'light'
    );
    const onThemeUpdated = vi.fn((cb: (resolved: 'dark' | 'light') => void) => {
      themeCb = cb;
      return () => {
        themeCb = undefined;
      };
    });

    Object.assign(window.playerAPI, { setThemeSource, onThemeUpdated });

    await useSettingsStore.getState().loadSettings();
    expect(useSettingsStore.getState().theme).toBe('auto');
    expect(setThemeSource).toHaveBeenCalledWith('auto');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');

    expect(themeCb).toBeDefined();
    if (themeCb) themeCb('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');

    useSettingsStore.getState().setTheme('light');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(setThemeSource).toHaveBeenLastCalledWith('light');
  });
});
