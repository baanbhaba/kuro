import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Clock,
  Compass,
  Disc3,
  Folder,
  Heart,
  Home,
  ListMusic,
  Mic2,
  Music,
  Plus,
  Radio,
  Settings,
  Sparkles,
  Tag,
  Users,
  Wand2,
} from 'lucide-react';
import { useLibraryStore } from '../../store/useLibraryStore';
import { useSettingsStore } from '../../store/useSettingsStore';
import type { NavSection } from '../../types/player';

export const Sidebar: React.FC = () => {
  const nav = useLibraryStore((s) => s.nav);
  const navigate = useLibraryStore((s) => s.navigate);
  const playlists = useLibraryStore((s) => s.playlists);
  const scanProgress = useLibraryStore((s) => s.scanProgress);
  const refreshPlaylists = useLibraryStore((s) => s.refreshPlaylists);

  const sidebarCollapsed = useSettingsStore((s) => s.sidebarCollapsed);
  const setSmartPlaylistModal = useSettingsStore((s) => s.setSmartPlaylistModal);
  const setSettingsModalOpen = useSettingsStore((s) => s.setSettingsModalOpen);

  const [creatingKind, setCreatingKind] = useState<'manual' | 'folder' | null>(null);
  const [creatingParentId, setCreatingParentId] = useState<number | null>(null);
  const [newPlName, setNewPlName] = useState('');
  const [expandedFolders, setExpandedFolders] = useState<Record<number, boolean>>({});
  const creatingRef = React.useRef(false);

  const isSelected = (target: NavSection) => {
    if (nav.type !== target.type) return false;
    if (nav.type === 'playlist' && target.type === 'playlist') {
      return nav.playlistId === target.playlistId;
    }
    return true;
  };

  const handleCreatePlaylist = async () => {
    if (creatingRef.current || !creatingKind) return;
    const trimmed = newPlName.trim();
    if (!trimmed) {
      setCreatingKind(null);
      setCreatingParentId(null);
      return;
    }
    creatingRef.current = true;
    try {
      const id = await window.playerAPI.createPlaylist(
        trimmed,
        '',
        creatingKind,
        creatingParentId,
        ''
      );
      await refreshPlaylists();
      if (creatingParentId !== null) {
        setExpandedFolders((prev) => ({ ...prev, [creatingParentId]: true }));
      }
      setNewPlName('');
      setCreatingKind(null);
      setCreatingParentId(null);
      navigate({ type: 'playlist', playlistId: id });
    } finally {
      creatingRef.current = false;
    }
  };

  return (
    <aside
      className={`${
        sidebarCollapsed ? 'w-[62px]' : 'w-[224px]'
      } shrink-0 h-full flex flex-col border-r backdrop-blur-md transform-gpu transition-[width] duration-200 ease-out overflow-hidden`}
      style={{
        background: 'var(--am-sidebar)',
        borderColor: 'var(--am-border)',
      }}
    >
      {/* Scrollable Navigation Sections */}
      <div className={`flex-1 overflow-y-auto ${sidebarCollapsed ? 'px-2 py-3 space-y-3' : 'px-2.5 py-3.5 space-y-5'}`}>
        {/* Explore */}
        <div className="space-y-0.5">
          {!sidebarCollapsed && <SectionHeader label="Explore" />}
          <NavItem
            collapsed={sidebarCollapsed}
            active={isSelected({ type: 'home' })}
            icon={<Home className="w-4 h-4" />}
            label="Home"
            onClick={() => navigate({ type: 'home' })}
          />
          <NavItem
            collapsed={sidebarCollapsed}
            active={isSelected({ type: 'new' })}
            icon={<Sparkles className="w-4 h-4" />}
            label="New Additions"
            onClick={() => navigate({ type: 'new' })}
          />
          <NavItem
            collapsed={sidebarCollapsed}
            active={isSelected({ type: 'radio' })}
            icon={<Radio className="w-4 h-4" />}
            label="Stations"
            onClick={() => navigate({ type: 'radio' })}
          />
          <NavItem
            collapsed={sidebarCollapsed}
            active={isSelected({ type: 'ytmusic' })}
            icon={<Compass className="w-4 h-4" />}
            label="YouTube Music"
            onClick={() => navigate({ type: 'ytmusic' })}
          />
        </div>

        {/* Collection */}
        <div className="space-y-0.5">
          {!sidebarCollapsed && <SectionHeader label="Collection" />}
          <NavItem
            collapsed={sidebarCollapsed}
            active={isSelected({ type: 'songs' })}
            icon={<Music className="w-4 h-4" />}
            label="Tracks"
            onClick={() => navigate({ type: 'songs' })}
          />
          <NavItem
            collapsed={sidebarCollapsed}
            active={isSelected({ type: 'albums' }) || nav.type === 'albumDetail'}
            icon={<Disc3 className="w-4 h-4" />}
            label="Albums"
            onClick={() => navigate({ type: 'albums' })}
          />
          <NavItem
            collapsed={sidebarCollapsed}
            active={isSelected({ type: 'artists' })}
            icon={<Mic2 className="w-4 h-4" />}
            label="Artists"
            onClick={() => navigate({ type: 'artists' })}
          />
          <NavItem
            collapsed={sidebarCollapsed}
            active={isSelected({ type: 'recentlyAdded' })}
            icon={<Clock className="w-4 h-4" />}
            label="Recent"
            onClick={() => navigate({ type: 'recentlyAdded' })}
          />
          <NavItem
            collapsed={sidebarCollapsed}
            active={isSelected({ type: 'genres' })}
            icon={<Tag className="w-4 h-4" />}
            label="Genres"
            onClick={() => navigate({ type: 'genres' })}
          />
          <NavItem
            collapsed={sidebarCollapsed}
            active={isSelected({ type: 'composers' })}
            icon={<Users className="w-4 h-4" />}
            label="Composers"
            onClick={() => navigate({ type: 'composers' })}
          />
          <NavItem
            collapsed={sidebarCollapsed}
            active={isSelected({ type: 'compilations' })}
            icon={<Disc3 className="w-4 h-4" />}
            label="Compilations"
            onClick={() => navigate({ type: 'compilations' })}
          />
          <NavItem
            collapsed={sidebarCollapsed}
            active={isSelected({ type: 'favorites' })}
            icon={<Heart className="w-4 h-4" />}
            label="Favorites"
            onClick={() => navigate({ type: 'favorites' })}
          />
        </div>

        {/* Playlists */}
        {!sidebarCollapsed ? (
          <>
            <div className="space-y-0.5 pt-1">
              <div className="px-2.5 mb-1.5 flex items-center justify-between">
                <span className="text-[10px] font-semibold uppercase tracking-widest text-[var(--am-text-tertiary)]">
                  Playlists
                </span>
                <div className="flex items-center gap-0.5">
                  <button
                    title="New Playlist"
                    onClick={() => {
                      setCreatingParentId(null);
                      setCreatingKind('manual');
                    }}
                    className="p-1 rounded-md hover:bg-[var(--am-bg-card-hover)] text-[var(--am-text-secondary)] hover:text-[var(--am-text)]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    title="New Playlist Folder"
                    onClick={() => {
                      setCreatingParentId(null);
                      setCreatingKind('folder');
                    }}
                    className="p-1 rounded-md hover:bg-[var(--am-bg-card-hover)] text-[var(--am-text-secondary)] hover:text-[var(--am-text)]"
                  >
                    <Folder className="w-3.5 h-3.5" />
                  </button>
                  <button
                    title="New Smart Playlist"
                    onClick={() => setSmartPlaylistModal({ mode: 'create' })}
                    className="p-1 rounded-md hover:bg-[var(--am-bg-card-hover)] text-[var(--am-text-secondary)] hover:text-[var(--am-text)]"
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {creatingKind && (
                <div className="px-1.5 py-1">
                  <input
                    autoFocus
                    type="text"
                    value={newPlName}
                    onChange={(e) => setNewPlName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void handleCreatePlaylist();
                      if (e.key === 'Escape') {
                        setCreatingKind(null);
                        setCreatingParentId(null);
                      }
                    }}
                    onBlur={() => void handleCreatePlaylist()}
                    placeholder={creatingKind === 'folder' ? 'Folder Name' : 'Playlist Name'}
                    className="w-full px-2.5 py-1.5 text-[12px] rounded-lg bg-[var(--am-lcd)] border border-[var(--am-border-strong)] outline-none focus:border-[var(--am-accent)]"
                  />
                </div>
              )}

              {playlists
                .filter((pl) => pl.parentId === null)
                .map((pl) => {
                  if (pl.kind === 'folder') {
                    const children = playlists.filter((c) => c.parentId === pl.id);
                    const isOpen = expandedFolders[pl.id] ?? true;
                    return (
                      <div key={pl.id} className="space-y-0.5">
                        <div className="group flex items-center gap-0.5">
                          <button
                            onClick={() =>
                              setExpandedFolders((prev) => ({ ...prev, [pl.id]: !isOpen }))
                            }
                            className="p-1 rounded-md text-[var(--am-text-tertiary)] hover:text-[var(--am-text)]"
                            title={isOpen ? 'Collapse Folder' : 'Expand Folder'}
                          >
                            {isOpen ? (
                              <ChevronDown className="w-3 h-3" />
                            ) : (
                              <ChevronRight className="w-3 h-3" />
                            )}
                          </button>
                          <div className="flex-1 min-w-0">
                            <NavItem
                              collapsed={false}
                              active={isSelected({ type: 'playlist', playlistId: pl.id })}
                              icon={<Folder className="w-3.5 h-3.5" />}
                              label={pl.name}
                              badge={children.length > 0 ? String(children.length) : undefined}
                              onClick={() => navigate({ type: 'playlist', playlistId: pl.id })}
                            />
                          </div>
                          <button
                            title="New Playlist in Folder"
                            onClick={() => {
                              setCreatingParentId(pl.id);
                              setCreatingKind('manual');
                            }}
                            className="opacity-0 group-hover:opacity-100 p-1 rounded-md hover:bg-[var(--am-bg-card-hover)] text-[var(--am-text-secondary)]"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                        {isOpen &&
                          children.map((child) => (
                            <div key={child.id} className="pl-5">
                              <NavItem
                                collapsed={false}
                                active={isSelected({ type: 'playlist', playlistId: child.id })}
                                icon={
                                  child.kind === 'smart' ? (
                                    <Wand2 className="w-3.5 h-3.5" />
                                  ) : (
                                    <ListMusic className="w-3.5 h-3.5" />
                                  )
                                }
                                label={child.name}
                                badge={child.trackCount > 0 ? String(child.trackCount) : undefined}
                                onClick={() => navigate({ type: 'playlist', playlistId: child.id })}
                              />
                            </div>
                          ))}
                      </div>
                    );
                  }
                  return (
                    <NavItem
                      key={pl.id}
                      collapsed={false}
                      active={isSelected({ type: 'playlist', playlistId: pl.id })}
                      icon={
                        pl.kind === 'smart' ? (
                          <Wand2 className="w-3.5 h-3.5" />
                        ) : (
                          <ListMusic className="w-3.5 h-3.5" />
                        )
                      }
                      label={pl.name}
                      badge={pl.trackCount > 0 ? String(pl.trackCount) : undefined}
                      onClick={() => navigate({ type: 'playlist', playlistId: pl.id })}
                    />
                  );
                })}
            </div>
          </>
        ) : (
          playlists.length > 0 && (
            <>
              <div className="space-y-0.5 pt-1">
                {playlists
                  .filter((p) => p.kind !== 'folder')
                  .slice(0, 8)
                  .map((pl) => (
                    <NavItem
                      key={pl.id}
                      collapsed={true}
                      active={isSelected({ type: 'playlist', playlistId: pl.id })}
                      icon={
                        pl.kind === 'smart' ? (
                          <Wand2 className="w-4 h-4" />
                        ) : (
                          <ListMusic className="w-4 h-4" />
                        )
                      }
                      label={pl.name}
                      onClick={() => navigate({ type: 'playlist', playlistId: pl.id })}
                    />
                  ))}
              </div>
            </>
          )
        )}
      </div>

      {/* Scan Progress Indicator */}
      {scanProgress && !scanProgress.done && (
        <div
          className="mx-2.5 mb-2 px-3 py-2 rounded-xl text-[11px] flex items-center justify-between gap-2 shrink-0"
          style={{ background: 'var(--am-bg-card)' }}
          title={`Scanning ${scanProgress.scannedFiles}${scanProgress.totalFiles > 0 ? ` / ${scanProgress.totalFiles}` : ''}`}
        >
          {!sidebarCollapsed && (
            <span className="truncate text-[var(--am-text-secondary)] tabular-nums">
              Scanning {scanProgress.scannedFiles}
              {scanProgress.totalFiles > 0 ? ` / ${scanProgress.totalFiles}` : '...'}
            </span>
          )}
          <span className="w-2 h-2 rounded-full bg-[var(--am-accent)] animate-pulse mx-auto" />
        </div>
      )}

      {/* Subtle Footer Settings Entry */}
      <div className={`shrink-0 ${sidebarCollapsed ? 'px-2 py-2.5' : 'px-2.5 py-2.5'}`}>
        <button
          onClick={() => setSettingsModalOpen(true)}
          title="Settings & Collections"
          className={`w-full rounded-lg flex items-center transition-colors text-[12.5px] font-medium text-[var(--am-text-secondary)] hover:bg-[var(--am-bg-card)] hover:text-[var(--am-text)] ${
            sidebarCollapsed ? 'justify-center py-2 px-1' : 'gap-2.5 px-2.5 py-[7px]'
          }`}
        >
          <Settings className="w-4 h-4 shrink-0" />
          {!sidebarCollapsed && <span>Settings</span>}
        </button>
      </div>
    </aside>
  );
};

const SectionHeader: React.FC<{ label: string }> = ({ label }) => (
  <div className="px-2.5 mb-1.5 text-[10px] font-semibold uppercase tracking-widest text-[var(--am-text-tertiary)]">
    {label}
  </div>
);

const NavItem: React.FC<{
  collapsed: boolean;
  active: boolean;
  icon: React.ReactNode;
  label: string;
  badge?: string;
  onClick: () => void;
}> = ({ collapsed, active, icon, label, badge, onClick }) => (
  <button
    onClick={onClick}
    title={collapsed ? label : undefined}
    className={`relative w-full rounded-lg flex items-center transition-colors ${
      collapsed ? 'justify-center py-2 px-1' : 'justify-between px-2.5 py-[6.5px]'
    } text-[12.5px] font-medium ${
      active
        ? 'bg-[var(--am-accent-soft)] text-[var(--am-text)] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
        : 'text-[var(--am-text-secondary)] hover:bg-[var(--am-bg-card)] hover:text-[var(--am-text)]'
    }`}
  >
    <span className={`flex items-center min-w-0 ${collapsed ? '' : 'gap-2.5'}`}>
      <span className={active ? 'text-[var(--am-accent)]' : 'text-[var(--am-text-secondary)]'}>
        {icon}
      </span>
      {!collapsed && <span className="truncate">{label}</span>}
    </span>
    {!collapsed && badge && (
      <span className="text-[10.5px] text-[var(--am-text-tertiary)] tabular-nums ml-2">{badge}</span>
    )}
  </button>
);
