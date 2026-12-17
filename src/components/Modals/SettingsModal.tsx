import React, { useEffect, useState } from 'react';
import {
  AudioLines,
  Check,
  Copy,
  Edit3,
  ExternalLink,
  Folder,
  FolderPlus,
  Keyboard,
  Library,
  ListMusic,
  Moon,
  Plus,
  RefreshCw,
  Sliders,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  Wrench,
  X,
} from 'lucide-react';
import type { LibraryMaintenance, ListeningStats, Playlist } from '../../types/player';
import { useLibraryStore } from '../../store/useLibraryStore';
import { usePlayerStore } from '../../store/usePlayerStore';
import {
  useSettingsStore,
  type SoundCheckMode,
  type ThemeMode,
} from '../../store/useSettingsStore';
import { notifyToast } from '../../store/useToastStore';
import { formatTotalDuration } from '../../utils/format';

type SettingsTab = 'general' | 'playback' | 'collections' | 'shortcuts';

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2];

export const SettingsModal: React.FC = () => {
  const open = useSettingsStore((s) => s.settingsModalOpen);
  const setOpen = useSettingsStore((s) => s.setSettingsModalOpen);

  const theme = useSettingsStore((s) => s.theme);
  const dynamicTint = useSettingsStore((s) => s.dynamicTint);
  const onlineEnrichment = useSettingsStore((s) => s.onlineEnrichment);
  const notificationsEnabled = useSettingsStore((s) => s.notificationsEnabled);
  const closeToTray = useSettingsStore((s) => s.closeToTray);
  const resumeSessionOnLaunch = useSettingsStore((s) => s.resumeSessionOnLaunch);
  const sidebarCollapsed = useSettingsStore((s) => s.sidebarCollapsed);
  const showColumnBrowser = useSettingsStore((s) => s.showColumnBrowser);
  const soundCheckMode = useSettingsStore((s) => s.soundCheckMode);

  const setTheme = useSettingsStore((s) => s.setTheme);
  const setDynamicTint = useSettingsStore((s) => s.setDynamicTint);
  const setOnlineEnrichment = useSettingsStore((s) => s.setOnlineEnrichment);
  const setNotificationsEnabled = useSettingsStore((s) => s.setNotificationsEnabled);
  const setCloseToTray = useSettingsStore((s) => s.setCloseToTray);
  const setResumeSessionOnLaunch = useSettingsStore((s) => s.setResumeSessionOnLaunch);
  const toggleSidebarCollapsed = useSettingsStore((s) => s.toggleSidebarCollapsed);
  const toggleColumnBrowser = useSettingsStore((s) => s.toggleColumnBrowser);
  const setSoundCheckMode = useSettingsStore((s) => s.setSoundCheckMode);
  const setEqModalOpen = useSettingsStore((s) => s.setEqModalOpen);
  const setSmartPlaylistModal = useSettingsStore((s) => s.setSmartPlaylistModal);

  const libraries = useLibraryStore((s) => s.libraries);
  const playlists = useLibraryStore((s) => s.playlists);
  const tracks = useLibraryStore((s) => s.tracks);
  const albums = useLibraryStore((s) => s.albums);
  const artists = useLibraryStore((s) => s.artists);
  const scanProgress = useLibraryStore((s) => s.scanProgress);
  const addAndScanFolder = useLibraryStore((s) => s.addAndScanFolder);
  const scanFolder = useLibraryStore((s) => s.scanFolder);
  const rescanAll = useLibraryStore((s) => s.rescanAll);
  const removeFolder = useLibraryStore((s) => s.removeFolder);
  const refreshAll = useLibraryStore((s) => s.refreshAll);
  const refreshPlaylists = useLibraryStore((s) => s.refreshPlaylists);
  const navigate = useLibraryStore((s) => s.navigate);

  const devices = usePlayerStore((s) => s.devices);
  const audioDevice = usePlayerStore((s) => s.audioDevice);
  const selectAudioDevice = usePlayerStore((s) => s.selectAudioDevice);
  const refreshAudioDevices = usePlayerStore((s) => s.refreshAudioDevices);
  const crossfadeSec = usePlayerStore((s) => s.crossfadeSec);
  const setCrossfade = usePlayerStore((s) => s.setCrossfade);
  const soundCheckEnabled = usePlayerStore((s) => s.soundCheckEnabled);
  const setSoundCheck = usePlayerStore((s) => s.setSoundCheck);
  const playbackSpeed = usePlayerStore((s) => s.playbackSpeed);
  const setPlaybackSpeed = usePlayerStore((s) => s.setPlaybackSpeed);
  const monoAudio = usePlayerStore((s) => s.monoAudio);
  const audioBalance = usePlayerStore((s) => s.audioBalance);
  const setDspOptions = usePlayerStore((s) => s.setDspOptions);
  const eqEnabled = usePlayerStore((s) => s.eqEnabled);
  const activePresetName = usePlayerStore((s) => s.activePresetName);
  const sleepTimerMode = usePlayerStore((s) => s.sleepTimerMode);
  const setSleepTimer = usePlayerStore((s) => s.setSleepTimer);

  const [tab, setTab] = useState<SettingsTab>('general');
  const [editingPlaylistId, setEditingPlaylistId] = useState<number | null>(null);
  const [draftName, setDraftName] = useState('');
  const [draftDesc, setDraftDesc] = useState('');
  const [creatingKind, setCreatingKind] = useState<'manual' | 'folder' | null>(null);
  const [newCollectionName, setNewCollectionName] = useState('');
  const [maintenance, setMaintenance] = useState<LibraryMaintenance | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(false);
  const [stats, setStats] = useState<ListeningStats | null>(null);

  useEffect(() => {
    if (!open) {
      setEditingPlaylistId(null);
      setCreatingKind(null);
      return;
    }
    if (tab === 'shortcuts') {
      void window.playerAPI.getListeningStats().then(setStats).catch(() => {});
    }
  }, [open, tab]);

  if (!open) return null;

  const beginEditPlaylist = (pl: Playlist) => {
    setEditingPlaylistId(pl.id);
    setDraftName(pl.name);
    setDraftDesc(pl.description ?? '');
  };

  const saveEditPlaylist = async (pl: Playlist) => {
    const cleanName = draftName.trim();
    if (!cleanName) return;
    await window.playerAPI.updatePlaylist(
      pl.id,
      cleanName,
      draftDesc.trim(),
      pl.smartRulesJson ?? ''
    );
    await refreshPlaylists();
    setEditingPlaylistId(null);
    notifyToast(`Updated "${cleanName}"`, 'success');
  };

  const handleCreateCollection = async () => {
    if (!creatingKind) return;
    const clean = newCollectionName.trim();
    if (!clean) {
      setCreatingKind(null);
      return;
    }
    await window.playerAPI.createPlaylist(clean, '', creatingKind, null, '');
    await refreshPlaylists();
    setNewCollectionName('');
    setCreatingKind(null);
    notifyToast(`Created ${creatingKind === 'folder' ? 'folder' : 'playlist'} "${clean}"`, 'success');
  };

  const handleDuplicatePlaylist = async (pl: Playlist) => {
    await window.playerAPI.duplicatePlaylist(pl.id);
    await refreshPlaylists();
    notifyToast(`Duplicated "${pl.name}"`, 'success');
  };

  const handleDeletePlaylist = async (pl: Playlist) => {
    await window.playerAPI.deletePlaylist(pl.id);
    await refreshPlaylists();
    if (editingPlaylistId === pl.id) setEditingPlaylistId(null);
    notifyToast(`Deleted "${pl.name}"`, 'info');
  };

  const handleImportPlaylist = async () => {
    const filePath = await window.playerAPI.pickPlaylistFile();
    if (!filePath) return;
    await window.playerAPI.importPlaylistFile(filePath);
    await refreshPlaylists();
    notifyToast('Imported playlist file', 'success');
  };

  const handleHealthCheck = async () => {
    setCheckingHealth(true);
    try {
      const res = await window.playerAPI.findMissingAndDuplicateTracks();
      setMaintenance(res);
    } finally {
      setCheckingHealth(false);
    }
  };

  const handleRemoveMissingTracks = async () => {
    if (!maintenance || maintenance.missingTracks.length === 0) return;
    await window.playerAPI.deleteTracks(maintenance.missingTracks.map((t) => t.id));
    await refreshAll();
    const res = await window.playerAPI.findMissingAndDuplicateTracks();
    setMaintenance(res);
    notifyToast('Removed missing tracks from library', 'success');
  };

  const tabs: { id: SettingsTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'general', label: 'General', icon: SlidersHorizontal },
    { id: 'playback', label: 'Playback & Audio', icon: AudioLines },
    { id: 'collections', label: 'Collections & Library', icon: Library },
    { id: 'shortcuts', label: 'Shortcuts & Stats', icon: Keyboard },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Preferences"
      onClick={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
      className="fixed inset-0 z-[110] bg-black/55 backdrop-blur-md flex items-center justify-center p-4"
    >
      <div
        className="am-modal-pop w-full max-w-[820px] h-[590px] max-h-[88vh] rounded-2xl backdrop-blur-2xl shadow-2xl overflow-hidden flex"
        style={{
          background: 'var(--am-bg-elevated)',
          boxShadow: '0 24px 72px rgba(0, 0, 0, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.06)',
        }}
      >
        {/* Left Navigation Column */}
        <aside
          className="w-[210px] shrink-0 p-3.5 flex flex-col justify-between"
          style={{ background: 'var(--am-bg-card)' }}
        >
          <div>
            <div className="px-2.5 pt-1 pb-3.5">
              <h2 className="text-[14px] font-bold tracking-tight">Settings</h2>
              <p className="text-[11px] text-[var(--am-text-tertiary)] mt-0.5">
                Player, audio & collections
              </p>
            </div>

            <nav className="space-y-1">
              {tabs.map((t) => {
                const Icon = t.icon;
                const active = tab === t.id;
                return (
                  <button
                    key={t.id}
                    onClick={() => setTab(t.id)}
                    className={`w-full px-2.5 py-2 rounded-xl flex items-center gap-2.5 text-[12.5px] font-medium transition-colors ${
                      active
                        ? 'bg-[var(--am-accent-soft)] text-[var(--am-text)] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                        : 'text-[var(--am-text-secondary)] hover:text-[var(--am-text)] hover:bg-[var(--am-bg-card-hover)]'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        active ? 'text-[var(--am-accent)]' : 'text-[var(--am-text-tertiary)]'
                      }`}
                    />
                    <span className="truncate">{t.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="px-2.5 py-2 rounded-xl bg-[var(--am-bg-card)] text-[11px] text-[var(--am-text-tertiary)] space-y-0.5">
            <div className="font-medium text-[var(--am-text-secondary)]">Library Summary</div>
            <div className="tabular-nums">
              {tracks.length} tracks · {albums.length} albums · {playlists.length} collections
            </div>
          </div>
        </aside>

        {/* Right Detail Pane */}
        <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
          <div className="px-6 pt-4 pb-3 flex items-center justify-between shrink-0">
            <h3 className="text-[15px] font-bold tracking-tight">
              {tabs.find((t) => t.id === tab)?.label}
            </h3>
            <button
              onClick={() => setOpen(false)}
              title="Close Settings"
              className="p-1.5 rounded-lg text-[var(--am-text-secondary)] hover:text-[var(--am-text)] hover:bg-[var(--am-bg-card-hover)] transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-6 pb-6 space-y-5 text-[13px]">
            {tab === 'general' && (
              <>
                <SettingsCard title="Appearance">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <div className="font-medium">Color Theme</div>
                      <div className="text-[11.5px] text-[var(--am-text-secondary)]">
                        Choose carbon dark, light, or follow system
                      </div>
                    </div>
                    <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[var(--am-lcd)]">
                      {(['dark', 'light', 'auto'] as ThemeMode[]).map((m) => (
                        <button
                          key={m}
                          onClick={() => setTheme(m)}
                          className={`px-3 py-1 rounded-md text-xs capitalize font-medium transition-colors ${
                            theme === m
                              ? 'bg-[var(--am-accent)] text-[var(--am-accent-fg)] shadow-sm'
                              : 'text-[var(--am-text-secondary)] hover:text-[var(--am-text)]'
                          }`}
                        >
                          {m}
                        </button>
                      ))}
                    </div>
                  </div>

                  <ToggleRow
                    title="Dynamic Album Art Tinting"
                    subtitle="Subtle ambient blur derived from the active track artwork"
                    checked={dynamicTint}
                    onChange={(v) => {
                      setDynamicTint(v);
                      usePlayerStore.getState().syncMiniSnapshot();
                    }}
                  />

                  <ToggleRow
                    title="Compact Navigation Sidebar"
                    subtitle="Collapse the left rail to icons only (Ctrl+\\)"
                    checked={sidebarCollapsed}
                    onChange={toggleSidebarCollapsed}
                  />

                  <ToggleRow
                    title="Show Column Browser in Tracks"
                    subtitle="Display Genre, Artist, and Album filter columns above song lists (Ctrl+B)"
                    checked={showColumnBrowser}
                    onChange={toggleColumnBrowser}
                  />
                </SettingsCard>

                <SettingsCard title="Desktop & Online">
                  <ToggleRow
                    title="Close Window to System Tray"
                    subtitle="Keep music playing in the tray when closing the main window"
                    checked={closeToTray}
                    onChange={setCloseToTray}
                  />

                  <ToggleRow
                    title="Resume Last Session on Launch"
                    subtitle="Restore your active track, queue, and playback position on startup"
                    checked={resumeSessionOnLaunch}
                    onChange={setResumeSessionOnLaunch}
                  />

                  <ToggleRow
                    title="Track Change Notifications"
                    subtitle="Show a desktop notification whenever a new song starts"
                    checked={notificationsEnabled}
                    onChange={setNotificationsEnabled}
                  />

                  <ToggleRow
                    title="Online Synced Lyrics & Artwork Enrichment"
                    subtitle="Fetch missing synced LRC lyrics from LRCLIB and covers from Cover Art Archive"
                    checked={onlineEnrichment}
                    onChange={setOnlineEnrichment}
                  />
                </SettingsCard>
              </>
            )}

            {tab === 'playback' && (
              <>
                <SettingsCard title="Output & Mixing">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <div className="font-medium">Output Device</div>
                      <div className="text-[11.5px] text-[var(--am-text-secondary)]">
                        Native libmpv + PipeWire audio routing
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <select
                        value={audioDevice}
                        onChange={(e) => void selectAudioDevice(e.target.value)}
                        className="max-w-[230px] px-3 py-1.5 rounded-lg text-xs bg-[var(--am-lcd)] outline-none"
                      >
                        {devices.map((d) => (
                          <option key={d.name} value={d.name}>
                            {d.description}
                          </option>
                        ))}
                      </select>
                      <button
                        title="Refresh Audio Devices"
                        onClick={() => void refreshAudioDevices()}
                        className="p-1.5 rounded-lg bg-[var(--am-lcd)] hover:bg-[var(--am-bg-card-hover)] text-[var(--am-text-secondary)] hover:text-[var(--am-text)] transition-colors"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <div className="font-medium">Crossfade</div>
                      <div className="text-[11.5px] text-[var(--am-text-secondary)]">
                        {crossfadeSec === 0 ? 'Gapless playback' : `Blend tracks for ${crossfadeSec}s`}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <input
                        type="range"
                        min={0}
                        max={12}
                        step={1}
                        value={crossfadeSec}
                        onChange={(e) => void setCrossfade(Number(e.target.value))}
                        className="w-36 accent-[var(--am-accent)]"
                      />
                      <span className="w-12 text-right text-xs font-mono tabular-nums text-[var(--am-text-secondary)]">
                        {crossfadeSec === 0 ? 'Off' : `${crossfadeSec}s`}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <div className="font-medium">Playback Speed</div>
                      <div className="text-[11.5px] text-[var(--am-text-secondary)]">
                        Adjust tempo without altering pitch
                      </div>
                    </div>
                    <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[var(--am-lcd)]">
                      {SPEED_OPTIONS.map((sp) => (
                        <button
                          key={sp}
                          onClick={() => void setPlaybackSpeed(sp)}
                          className={`px-2 py-1 rounded-md text-[11px] font-mono tabular-nums transition-colors ${
                            Math.abs(playbackSpeed - sp) < 0.01
                              ? 'bg-[var(--am-accent)] text-[var(--am-accent-fg)] font-semibold'
                              : 'text-[var(--am-text-secondary)] hover:text-[var(--am-text)]'
                          }`}
                        >
                          {sp}×
                        </button>
                      ))}
                    </div>
                  </div>
                </SettingsCard>

                <SettingsCard title="Loudness & DSP">
                  <ToggleRow
                    title="Loudness Normalization (Sound Check)"
                    subtitle="Keep perceived volume consistent across albums and tracks"
                    checked={soundCheckEnabled}
                    onChange={(v) => void setSoundCheck(v)}
                  />

                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <div className="font-medium">Normalization Mode</div>
                      <div className="text-[11.5px] text-[var(--am-text-secondary)]">
                        Prefer album ReplayGain when listening sequentially
                      </div>
                    </div>
                    <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[var(--am-lcd)]">
                      {(['auto', 'track', 'album'] as SoundCheckMode[]).map((mode) => (
                        <button
                          key={mode}
                          onClick={() => setSoundCheckMode(mode)}
                          className={`px-2.5 py-1 rounded-md text-xs capitalize font-medium transition-colors ${
                            soundCheckMode === mode
                              ? 'bg-[var(--am-accent)] text-[var(--am-accent-fg)]'
                              : 'text-[var(--am-text-secondary)] hover:text-[var(--am-text)]'
                          }`}
                        >
                          {mode}
                        </button>
                      ))}
                    </div>
                  </div>

                  <ToggleRow
                    title="Mono Audio"
                    subtitle="Combine left and right channels into a single mono mix"
                    checked={monoAudio}
                    onChange={(v) => void setDspOptions(v, audioBalance)}
                  />

                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <div className="font-medium">Stereo Balance</div>
                      <div className="text-[11.5px] text-[var(--am-text-secondary)]">
                        Shift left / right channel gain
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <input
                        type="range"
                        min={-1}
                        max={1}
                        step={0.05}
                        value={audioBalance}
                        onChange={(e) => void setDspOptions(monoAudio, Number(e.target.value))}
                        className="w-32 accent-[var(--am-accent)]"
                      />
                      <button
                        onClick={() => void setDspOptions(monoAudio, 0)}
                        title="Reset Balance to Center"
                        className="w-12 text-right text-xs font-mono tabular-nums text-[var(--am-text-secondary)] hover:text-[var(--am-text)]"
                      >
                        {Math.abs(audioBalance) < 0.02
                          ? 'Center'
                          : audioBalance < 0
                            ? `L ${Math.round(Math.abs(audioBalance) * 100)}%`
                            : `R ${Math.round(audioBalance * 100)}%`}
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-4 pt-1">
                    <div>
                      <div className="font-medium">10-Band Graphic Equalizer</div>
                      <div className="text-[11.5px] text-[var(--am-text-secondary)]">
                        {eqEnabled ? `Active (${activePresetName})` : 'Disabled'} · Ctrl+E
                      </div>
                    </div>
                    <button
                      onClick={() => {
                        setOpen(false);
                        setEqModalOpen(true);
                      }}
                      className="px-3.5 py-1.5 rounded-lg bg-[var(--am-lcd)] hover:bg-[var(--am-bg-card-hover)] text-xs font-semibold flex items-center gap-1.5 transition-colors"
                    >
                      <Sliders className="w-3.5 h-3.5" />
                      Open Equalizer
                    </button>
                  </div>
                </SettingsCard>

                <SettingsCard title="Sleep Timer">
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-2">
                      <Moon className="w-4 h-4 text-[var(--am-text-secondary)]" />
                      <div>
                        <div className="font-medium">Stop Playback Automatically</div>
                        <div className="text-[11.5px] text-[var(--am-text-secondary)]">
                          {sleepTimerMode === 'off'
                            ? 'Timer is off'
                            : sleepTimerMode === 'endOfTrack'
                              ? 'Stops after the current track finishes'
                              : 'Countdown active'}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[var(--am-lcd)]">
                      {(
                        [
                          { label: 'Off', val: null },
                          { label: '15m', val: 15 },
                          { label: '30m', val: 30 },
                          { label: '60m', val: 60 },
                          { label: 'Track', val: 'track' as const },
                        ] as const
                      ).map((opt) => {
                        const active =
                          (opt.val === null && sleepTimerMode === 'off') ||
                          (opt.val === 'track' && sleepTimerMode === 'endOfTrack');
                        return (
                          <button
                            key={opt.label}
                            onClick={() => {
                              setSleepTimer(opt.val);
                              notifyToast(
                                opt.val === null
                                  ? 'Sleep timer off'
                                  : opt.val === 'track'
                                    ? 'Stopping after current track'
                                    : `Sleep timer set for ${opt.val} min`,
                                'info'
                              );
                            }}
                            className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                              active
                                ? 'bg-[var(--am-accent)] text-[var(--am-accent-fg)]'
                                : 'text-[var(--am-text-secondary)] hover:text-[var(--am-text)]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </SettingsCard>
              </>
            )}

            {tab === 'collections' && (
              <>
                {/* Collections & Playlists Editor */}
                <SettingsCard
                  title="Edit Collections & Playlists"
                  action={
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => {
                          setCreatingKind('manual');
                          setNewCollectionName('');
                        }}
                        className="px-2.5 py-1 rounded-lg bg-[var(--am-accent)] text-[var(--am-accent-fg)] text-[11px] font-semibold flex items-center gap-1"
                      >
                        <Plus className="w-3 h-3" />
                        Playlist
                      </button>
                      <button
                        onClick={() => {
                          setCreatingKind('folder');
                          setNewCollectionName('');
                        }}
                        className="px-2.5 py-1 rounded-lg bg-[var(--am-lcd)] hover:bg-[var(--am-bg-card-hover)] text-[11px] font-medium flex items-center gap-1"
                      >
                        <Folder className="w-3 h-3" />
                        Folder
                      </button>
                      <button
                        onClick={() => {
                          setOpen(false);
                          setSmartPlaylistModal({ mode: 'create' });
                        }}
                        className="px-2.5 py-1 rounded-lg bg-[var(--am-lcd)] hover:bg-[var(--am-bg-card-hover)] text-[11px] font-medium flex items-center gap-1"
                      >
                        <Wand2 className="w-3 h-3" />
                        Smart
                      </button>
                      <button
                        onClick={() => void handleImportPlaylist()}
                        title="Import .m3u8 or .pls Playlist"
                        className="px-2.5 py-1 rounded-lg bg-[var(--am-lcd)] hover:bg-[var(--am-bg-card-hover)] text-[11px] font-medium flex items-center gap-1"
                      >
                        <Upload className="w-3 h-3" />
                        Import
                      </button>
                    </div>
                  }
                >
                  {creatingKind && (
                    <div className="flex items-center gap-2 p-2.5 rounded-xl bg-[var(--am-lcd)]">
                      <input
                        autoFocus
                        type="text"
                        value={newCollectionName}
                        onChange={(e) => setNewCollectionName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void handleCreateCollection();
                          if (e.key === 'Escape') setCreatingKind(null);
                        }}
                        placeholder={
                          creatingKind === 'folder' ? 'New folder name...' : 'New playlist name...'
                        }
                        className="flex-1 bg-transparent text-xs outline-none px-1"
                      />
                      <button
                        onClick={() => void handleCreateCollection()}
                        className="px-2.5 py-1 rounded-md bg-[var(--am-accent)] text-[var(--am-accent-fg)] text-[11px] font-semibold"
                      >
                        Create
                      </button>
                      <button
                        onClick={() => setCreatingKind(null)}
                        className="p-1 text-[var(--am-text-secondary)] hover:text-[var(--am-text)]"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  {playlists.length === 0 ? (
                    <div className="py-3 text-xs text-[var(--am-text-secondary)]">
                      No playlists or folders yet. Create one above to organize your music.
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {playlists.map((pl) => {
                        const isEditing = editingPlaylistId === pl.id;
                        const KindIcon =
                          pl.kind === 'folder' ? Folder : pl.kind === 'smart' ? Wand2 : ListMusic;

                        return (
                          <div
                            key={pl.id}
                            className="px-3 py-2.5 rounded-xl bg-[var(--am-lcd)] flex flex-col gap-2"
                          >
                            {isEditing ? (
                              <div className="space-y-2">
                                <div className="flex items-center gap-2">
                                  <input
                                    autoFocus
                                    type="text"
                                    value={draftName}
                                    onChange={(e) => setDraftName(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') void saveEditPlaylist(pl);
                                      if (e.key === 'Escape') setEditingPlaylistId(null);
                                    }}
                                    placeholder="Collection name"
                                    className="flex-1 px-2.5 py-1.5 rounded-lg bg-[var(--am-bg-elevated)] text-xs font-medium outline-none"
                                  />
                                  <button
                                    onClick={() => void saveEditPlaylist(pl)}
                                    className="px-2.5 py-1.5 rounded-lg bg-[var(--am-accent)] text-[var(--am-accent-fg)] text-xs font-semibold flex items-center gap-1"
                                  >
                                    <Check className="w-3 h-3" />
                                    Save
                                  </button>
                                  <button
                                    onClick={() => setEditingPlaylistId(null)}
                                    className="p-1.5 rounded-lg text-[var(--am-text-secondary)] hover:text-[var(--am-text)]"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                                <input
                                  type="text"
                                  value={draftDesc}
                                  onChange={(e) => setDraftDesc(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') void saveEditPlaylist(pl);
                                  }}
                                  placeholder="Optional description..."
                                  className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--am-bg-elevated)] text-[11.5px] text-[var(--am-text-secondary)] outline-none"
                                />
                              </div>
                            ) : (
                              <div className="flex items-center justify-between gap-3">
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <KindIcon className="w-4 h-4 text-[var(--am-text-secondary)] shrink-0" />
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-2">
                                      <span className="font-medium text-xs truncate">{pl.name}</span>
                                      <span className="px-1.5 py-[1px] rounded text-[9.5px] uppercase tracking-wider bg-[var(--am-bg-card)] text-[var(--am-text-tertiary)]">
                                        {pl.kind}
                                      </span>
                                    </div>
                                    <div className="text-[11px] text-[var(--am-text-tertiary)] truncate">
                                      {pl.kind === 'folder'
                                        ? `${playlists.filter((c) => c.parentId === pl.id).length} nested items`
                                        : `${pl.trackCount} track${pl.trackCount === 1 ? '' : 's'}${
                                            pl.description ? ` · ${pl.description}` : ''
                                          }`}
                                    </div>
                                  </div>
                                </div>

                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    title="Rename & Edit Description"
                                    onClick={() => beginEditPlaylist(pl)}
                                    className="p-1.5 rounded-lg text-[var(--am-text-secondary)] hover:text-[var(--am-text)] hover:bg-[var(--am-bg-card-hover)]"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>
                                  {pl.kind === 'smart' && (
                                    <button
                                      title="Edit Smart Rules"
                                      onClick={() => {
                                        setOpen(false);
                                        setSmartPlaylistModal({ mode: 'edit', playlistId: pl.id });
                                      }}
                                      className="p-1.5 rounded-lg text-[var(--am-text-secondary)] hover:text-[var(--am-text)] hover:bg-[var(--am-bg-card-hover)]"
                                    >
                                      <Wand2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                  {pl.kind !== 'folder' && (
                                    <button
                                      title="Duplicate Collection"
                                      onClick={() => void handleDuplicatePlaylist(pl)}
                                      className="p-1.5 rounded-lg text-[var(--am-text-secondary)] hover:text-[var(--am-text)] hover:bg-[var(--am-bg-card-hover)]"
                                    >
                                      <Copy className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                  <button
                                    title="Open Collection"
                                    onClick={() => {
                                      navigate({ type: 'playlist', playlistId: pl.id });
                                      setOpen(false);
                                    }}
                                    className="p-1.5 rounded-lg text-[var(--am-text-secondary)] hover:text-[var(--am-text)] hover:bg-[var(--am-bg-card-hover)]"
                                  >
                                    <ExternalLink className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    title="Delete Collection"
                                    onClick={() => void handleDeletePlaylist(pl)}
                                    className="p-1.5 rounded-lg text-[var(--am-text-tertiary)] hover:text-red-400 hover:bg-[var(--am-bg-card-hover)]"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </SettingsCard>

                {/* Music Library Folders */}
                <SettingsCard
                  title="Music Library Folders"
                  action={
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => void addAndScanFolder()}
                        className="px-2.5 py-1 rounded-lg bg-[var(--am-accent)] text-[var(--am-accent-fg)] text-[11px] font-semibold flex items-center gap-1"
                      >
                        <FolderPlus className="w-3 h-3" />
                        Add Folder
                      </button>
                      <button
                        onClick={() => void rescanAll()}
                        className="px-2.5 py-1 rounded-lg bg-[var(--am-lcd)] hover:bg-[var(--am-bg-card-hover)] text-[11px] font-medium flex items-center gap-1"
                      >
                        <RefreshCw
                          className={`w-3 h-3 ${scanProgress && !scanProgress.done ? 'animate-spin' : ''}`}
                        />
                        Rescan All
                      </button>
                    </div>
                  }
                >
                  {libraries.length === 0 ? (
                    <div className="py-2 text-xs text-[var(--am-text-secondary)]">
                      No music folders added yet. Add a folder or drag audio files into the window.
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {libraries.map((lib) => (
                        <div
                          key={lib.id}
                          className="px-3 py-2 rounded-xl bg-[var(--am-lcd)] flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-xs font-medium">{lib.folderPath}</div>
                            <div className="text-[10.5px] text-[var(--am-text-tertiary)]">
                              {lib.lastScanAt > 0
                                ? `Last scanned ${new Date(lib.lastScanAt * 1000).toLocaleString()}`
                                : 'Pending scan'}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              title="Rescan Folder"
                              onClick={() => void scanFolder(lib.folderPath)}
                              className="p-1.5 rounded-lg text-[var(--am-text-secondary)] hover:text-[var(--am-text)] hover:bg-[var(--am-bg-card-hover)]"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                            </button>
                            <button
                              title="Remove Folder"
                              onClick={() => void removeFolder(lib.folderPath)}
                              className="p-1.5 rounded-lg text-[var(--am-text-tertiary)] hover:text-red-400 hover:bg-[var(--am-bg-card-hover)]"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </SettingsCard>

                {/* Library Health & Maintenance */}
                <SettingsCard
                  title="Library Health"
                  action={
                    <button
                      disabled={checkingHealth}
                      onClick={() => void handleHealthCheck()}
                      className="px-2.5 py-1 rounded-lg bg-[var(--am-lcd)] hover:bg-[var(--am-bg-card-hover)] text-[11px] font-medium flex items-center gap-1"
                    >
                      <Wrench className={`w-3 h-3 ${checkingHealth ? 'animate-spin' : ''}`} />
                      {checkingHealth ? 'Checking...' : 'Check Missing & Duplicates'}
                    </button>
                  }
                >
                  {maintenance ? (
                    <div className="flex items-center justify-between gap-3 text-xs">
                      <div className="text-[var(--am-text-secondary)]">
                        {maintenance.missingTracks.length} missing files ·{' '}
                        {maintenance.duplicateGroups.length} duplicate groups
                      </div>
                      {maintenance.missingTracks.length > 0 && (
                        <button
                          onClick={() => void handleRemoveMissingTracks()}
                          className="px-2.5 py-1 rounded-lg bg-red-500/15 text-red-500 hover:bg-red-500/25 text-[11px] font-medium"
                        >
                          Clean Missing Tracks
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="text-xs text-[var(--am-text-secondary)]">
                      Scan your library database for deleted files or duplicate audio tracks.
                    </div>
                  )}
                </SettingsCard>
              </>
            )}

            {tab === 'shortcuts' && (
              <>
                <SettingsCard title="Listening & Library Overview">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <StatPill label="Tracks" value={String(stats?.totalTracks ?? tracks.length)} />
                    <StatPill
                      label="Lossless"
                      value={String(
                        stats?.losslessTracks ?? tracks.filter((t) => t.lossless).length
                      )}
                    />
                    <StatPill label="Artists" value={String(artists.length)} />
                    <StatPill
                      label="Play Time"
                      value={
                        stats ? formatTotalDuration(stats.totalListeningMs) : `${albums.length} albums`
                      }
                    />
                  </div>
                </SettingsCard>

                <SettingsCard title="Keyboard Shortcuts">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-[var(--am-text-secondary)]">
                    <Shortcut keys="Space" label="Play / Pause" />
                    <Shortcut keys="Ctrl + F / K" label="Search Library" />
                    <Shortcut keys="Ctrl + Right / Left" label="Next / Previous Track" />
                    <Shortcut keys="Ctrl + Shift + F" label="Stage Mode (Full-Screen)" />
                    <Shortcut keys="Ctrl + E" label="Open Equalizer" />
                    <Shortcut keys="Ctrl + Shift + M" label="Toggle MiniPlayer" />
                    <Shortcut keys="Ctrl + I" label="Track Details" />
                    <Shortcut keys="Ctrl + B" label="Toggle Column Browser" />
                    <Shortcut keys="Ctrl + \\" label="Collapse Sidebar" />
                    <Shortcut keys="L / Q" label="Lyrics / Queue Panel" />
                  </div>
                </SettingsCard>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

const SettingsCard: React.FC<{
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}> = ({ title, action, children }) => (
  <section className="rounded-2xl bg-[var(--am-bg-card)] p-4 space-y-3.5">
    <div className="flex items-center justify-between gap-2">
      <h4 className="text-[11px] font-bold uppercase tracking-wider text-[var(--am-text-tertiary)] flex items-center gap-1.5">
        <Sparkles className="w-3 h-3 opacity-60" />
        {title}
      </h4>
      {action}
    </div>
    <div className="space-y-3.5">{children}</div>
  </section>
);

const ToggleRow: React.FC<{
  title: string;
  subtitle: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}> = ({ title, subtitle, checked, onChange }) => (
  <div className="flex items-center justify-between gap-4">
    <div>
      <div className="font-medium">{title}</div>
      <div className="text-[11.5px] text-[var(--am-text-secondary)]">{subtitle}</div>
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative w-10 h-[22px] rounded-full transition-colors shrink-0 ${
        checked ? 'bg-[var(--am-accent)]' : 'bg-[var(--am-lcd)]'
      }`}
    >
      <span
        className={`absolute top-[2px] left-[2px] w-[18px] h-[18px] rounded-full shadow-sm transition-transform ${
          checked
            ? 'translate-x-[18px] bg-[var(--am-accent-fg)]'
            : 'translate-x-0 bg-[var(--am-text-secondary)]'
        }`}
      />
    </button>
  </div>
);

const StatPill: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="px-3 py-2.5 rounded-xl bg-[var(--am-lcd)]">
    <div className="text-[10.5px] uppercase tracking-wider text-[var(--am-text-tertiary)]">
      {label}
    </div>
    <div className="text-sm font-bold tabular-nums mt-0.5">{value}</div>
  </div>
);

const Shortcut: React.FC<{ keys: string; label: string }> = ({ keys, label }) => (
  <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-[var(--am-lcd)]">
    <span>{label}</span>
    <kbd className="px-1.5 py-0.5 rounded bg-[var(--am-bg-elevated)] text-[10px] font-mono">
      {keys}
    </kbd>
  </div>
);
