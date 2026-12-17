import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronRight,
  FolderOpen,
  Heart,
  Info,
  ListEnd,
  ListPlus,
  Play,
  PlusCircle,
  Radio,
  Star,
  Trash2,
  User,
  Disc3,
} from 'lucide-react';
import type { Track } from '../../types/player';
import { useLibraryStore } from '../../store/useLibraryStore';
import { notifyToast } from '../../store/useToastStore';
import { usePlayerStore } from '../../store/usePlayerStore';
import { useQueueStore } from '../../store/useQueueStore';
import { useSettingsStore } from '../../store/useSettingsStore';
import { ytToTrack } from '../../utils/ytTrack';

export interface ContextMenuState {
  x: number;
  y: number;
  tracks: Track[];
  playlistId?: number;
  playlistTrackPosition?: number;
}

interface ContextMenuProps {
  menu: ContextMenuState | null;
  onClose: () => void;
}

export const ContextMenu: React.FC<ContextMenuProps> = ({ menu, onClose }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [showPlaylists, setShowPlaylists] = useState(false);

  const playlists = useLibraryStore((s) => s.playlists);
  const navigate = useLibraryStore((s) => s.navigate);
  const toggleLoveTrack = useLibraryStore((s) => s.toggleLoveTrack);
  const rateTrack = useLibraryStore((s) => s.rateTrack);
  const refreshAll = useLibraryStore((s) => s.refreshAll);
  const refreshPlaylists = useLibraryStore((s) => s.refreshPlaylists);

  const playNow = usePlayerStore((s) => s.playNow);
  const playNext = useQueueStore((s) => s.playNext);
  const playLater = useQueueStore((s) => s.playLater);
  const updateTrackInQueue = useQueueStore((s) => s.updateTrackInQueue);
  const removeTracksFromQueue = useQueueStore((s) => s.removeTracksFromQueue);
  const setGetInfoTracks = useSettingsStore((s) => s.setGetInfoTracks);

  useEffect(() => {
    setShowPlaylists(false);
    if (!menu) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onEsc);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onEsc);
    };
  }, [menu, onClose]);

  if (!menu || menu.tracks.length === 0) return null;

  const primary = menu.tracks[0];
  const isYt = primary.source === 'ytmusic';
  const multi = menu.tracks.length > 1;
  const manualPlaylists = playlists.filter((p) => p.kind === 'manual');

  const menuWidth = 232;
  const estHeight = 420;
  const left = Math.max(8, Math.min(menu.x, window.innerWidth - menuWidth - 12));
  const top =
    menu.y + estHeight > window.innerHeight - 12
      ? Math.max(8, menu.y - estHeight)
      : Math.max(8, menu.y);
  const flipSubmenuLeft = left + menuWidth + 216 > window.innerWidth;

  return (
    <div
      ref={ref}
      className="am-modal-pop fixed z-[120] w-[232px] rounded-2xl py-1.5 text-[12.5px] border backdrop-blur-2xl shadow-2xl"
      style={{
        left,
        top,
        background: 'var(--am-bg-elevated)',
        borderColor: 'var(--am-border-strong)',
        color: 'var(--am-text)',
      }}
    >
      <MenuItem
        icon={<Play className="w-3.5 h-3.5" />}
        label={multi ? `Play ${menu.tracks.length} Songs` : 'Play'}
        onClick={() => {
          void playNow(menu.tracks, 0);
          onClose();
        }}
      />
      <MenuItem
        icon={<ListPlus className="w-3.5 h-3.5" />}
        label="Play Next"
        onClick={() => {
          playNext(menu.tracks);
          void usePlayerStore.getState().syncNextPreload();
          onClose();
        }}
      />
      <MenuItem
        icon={<ListEnd className="w-3.5 h-3.5" />}
        label="Play Later"
        onClick={() => {
          playLater(menu.tracks);
          void usePlayerStore.getState().syncNextPreload();
          onClose();
        }}
      />

      <Divider />

      {!isYt && (
        <div
          className="relative"
          onMouseEnter={() => setShowPlaylists(true)}
          onMouseLeave={() => setShowPlaylists(false)}
        >
          <button
            className="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[var(--am-accent)] hover:text-[var(--am-accent-fg)] transition-colors"
            onClick={() => setShowPlaylists((v) => !v)}
          >
            <span className="flex items-center gap-2.5">
              <PlusCircle className="w-3.5 h-3.5" />
              Add to Playlist
            </span>
            <ChevronRight className="w-3.5 h-3.5 opacity-60" />
          </button>

          {showPlaylists && (
            <div
              className={`absolute top-0 w-52 max-h-64 overflow-y-auto rounded-2xl py-1.5 border backdrop-blur-2xl shadow-2xl ${
                flipSubmenuLeft ? 'right-full mr-1' : 'left-full ml-1'
              }`}
              style={{
                background: 'var(--am-bg-elevated)',
                borderColor: 'var(--am-border-strong)',
              }}
            >
              {manualPlaylists.length === 0 ? (
                <div className="px-3 py-2 text-xs text-[var(--am-text-secondary)]">
                  No manual playlists yet
                </div>
              ) : (
                manualPlaylists.map((pl) => (
                  <button
                    key={pl.id}
                    className="w-full text-left px-3 py-1.5 text-[13px] truncate hover:bg-[var(--am-accent)] hover:text-[var(--am-accent-fg)] transition-colors"
                    onClick={async () => {
                      await window.playerAPI.addTracksToPlaylist(
                        pl.id,
                        menu.tracks.map((t) => t.id)
                      );
                      await refreshPlaylists();
                      notifyToast(
                        `Added ${menu.tracks.length} track${menu.tracks.length === 1 ? '' : 's'} to "${pl.name}"`,
                        'success'
                      );
                      onClose();
                    }}
                  >
                    {pl.name}
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {!multi && (
        <>
          <MenuItem
            icon={<Radio className="w-3.5 h-3.5" />}
            label="Create Station"
            onClick={async () => {
              if (isYt && primary.videoId) {
                const up = await window.playerAPI.ytGetUpNext(primary.videoId);
                const list = up.map(ytToTrack);
                await playNow([primary, ...list.filter((t) => t.videoId !== primary.videoId)], 0);
              } else {
                const radio = await window.playerAPI.getRadioTracks(
                  'track',
                  String(primary.id),
                  40
                );
                await playNow([primary, ...radio.filter((t) => t.id !== primary.id)], 0);
              }
              onClose();
            }}
          />
          {!isYt && (
            <>
              <MenuItem
                icon={
                  <Heart
                    className={`w-3.5 h-3.5 ${primary.loved ? 'fill-[var(--am-accent)] text-[var(--am-accent)]' : ''}`}
                  />
                }
                label={primary.loved ? 'Remove Favorite' : 'Favorite'}
                onClick={async () => {
                  const upd = await toggleLoveTrack(primary);
                  updateTrackInQueue(upd);
                  usePlayerStore.getState().syncMiniSnapshot();
                  onClose();
                }}
              />
              <div className="px-3 py-1.5 flex items-center justify-between">
                <span className="text-xs text-[var(--am-text-secondary)]">Rating</span>
                <div className="flex items-center gap-0.5">
                  {[1, 2, 3, 4, 5].map((star) => {
                    const active = primary.rating >= star * 20;
                    return (
                      <button
                        key={star}
                        className="p-0.5 hover:scale-110 transition-transform"
                        onClick={async () => {
                          const nextRating = primary.rating === star * 20 ? 0 : star * 20;
                          const upd = await rateTrack(primary, nextRating);
                          updateTrackInQueue(upd);
                          usePlayerStore.getState().syncMiniSnapshot();
                          onClose();
                        }}
                      >
                        <Star
                          className={`w-3.5 h-3.5 ${
                            active ? 'fill-[var(--am-accent)] text-[var(--am-accent)]' : 'text-[var(--am-text-tertiary)]'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </>
      )}

      <Divider />

      {!multi && (
        <>
          {(!isYt || Boolean(primary.artistBrowseId)) && (
            <MenuItem
              icon={<User className="w-3.5 h-3.5" />}
              label="Go to Artist"
              onClick={() => {
                if (isYt && primary.artistBrowseId) {
                  navigate({
                    type: 'ytmusic',
                    browseKind: 'artist',
                    browseId: primary.artistBrowseId,
                  });
                } else if (!isYt) {
                  navigate({ type: 'artists', selectedArtist: primary.albumArtist || primary.artist });
                }
                onClose();
              }}
            />
          )}
          {(!isYt || Boolean(primary.albumBrowseId)) && (
            <MenuItem
              icon={<Disc3 className="w-3.5 h-3.5" />}
              label="Go to Album"
              onClick={() => {
                if (isYt && primary.albumBrowseId) {
                  navigate({
                    type: 'ytmusic',
                    browseKind: 'album',
                    browseId: primary.albumBrowseId,
                  });
                } else if (!isYt) {
                  navigate({
                    type: 'albumDetail',
                    album: primary.album,
                    albumArtist: primary.albumArtist || primary.artist,
                  });
                }
                onClose();
              }}
            />
          )}
          {!isYt && (
            <MenuItem
              icon={<FolderOpen className="w-3.5 h-3.5" />}
              label="Show in File Manager"
              onClick={() => {
                void window.playerAPI.showInFolder(primary.path);
                onClose();
              }}
            />
          )}
        </>
      )}

      {!isYt && (
        <MenuItem
          icon={<Info className="w-3.5 h-3.5" />}
          label="Track Details"
          shortcut="Ctrl+I"
          onClick={() => {
            setGetInfoTracks(menu.tracks);
            onClose();
          }}
        />
      )}

      {menu.playlistId !== undefined && menu.playlistTrackPosition !== undefined && (
        <>
          <Divider />
          <MenuItem
            icon={<Trash2 className="w-3.5 h-3.5 text-red-400" />}
            label="Remove from Playlist"
            onClick={async () => {
              await window.playerAPI.removeTrackFromPlaylist(
                menu.playlistId!,
                menu.playlistTrackPosition!
              );
              await refreshPlaylists();
              onClose();
            }}
          />
        </>
      )}

      {!isYt && (
        <MenuItem
          icon={<Trash2 className="w-3.5 h-3.5 text-red-400" />}
          label={multi ? `Remove ${menu.tracks.length} from Library` : 'Delete from Library'}
          onClick={async () => {
            const ids = menu.tracks.map((t) => t.id);
            await window.playerAPI.deleteTracks(ids);
            const removedCur = removeTracksFromQueue(ids);
            if (removedCur) {
              await usePlayerStore.getState().stopPlayback();
            } else {
              await usePlayerStore.getState().syncNextPreload();
              usePlayerStore.getState().syncMiniSnapshot();
            }
            await refreshAll();
            onClose();
          }}
        />
      )}
    </div>
  );
};

const Divider = () => <div className="my-1 border-t border-[var(--am-border)]" />;

const MenuItem: React.FC<{
  icon: React.ReactNode;
  label: string;
  shortcut?: string;
  onClick: () => void;
}> = ({ icon, label, shortcut, onClick }) => (
  <button
    onClick={onClick}
    className="w-full px-3 py-1.5 flex items-center justify-between text-left hover:bg-[var(--am-accent)] hover:text-[var(--am-accent-fg)] transition-colors"
  >
    <span className="flex items-center gap-2.5 truncate">
      {icon}
      <span className="truncate">{label}</span>
    </span>
    {shortcut && <span className="text-[11px] opacity-55 ml-2">{shortcut}</span>}
  </button>
);
