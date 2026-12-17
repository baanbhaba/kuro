import React, { useEffect, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  DndContext,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
  arrayMove,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  Edit3,
  Folder,
  GripVertical,
  Heart,
  ListMusic,
  MoreHorizontal,
  Play,
  Plus,
  Shuffle,
  Trash2,
  Wand2,
} from 'lucide-react';
import type { Track } from '../types/player';
import { useLibraryStore } from '../store/useLibraryStore';
import { usePlayerStore } from '../store/usePlayerStore';
import { useQueueStore } from '../store/useQueueStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { formatDurationMs, formatTotalDuration } from '../utils/format';
import { Artwork } from '../components/Common/Artwork';

interface PlaylistViewProps {
  playlistId: number;
  onContextMenuTracks: (
    x: number,
    y: number,
    tracks: Track[],
    playlistId?: number,
    position?: number
  ) => void;
}

export const PlaylistView: React.FC<PlaylistViewProps> = ({
  playlistId,
  onContextMenuTracks,
}) => {
  const playlists = useLibraryStore((s) => s.playlists);
  const allTracks = useLibraryStore((s) => s.tracks);
  const refreshPlaylists = useLibraryStore((s) => s.refreshPlaylists);
  const navigate = useLibraryStore((s) => s.navigate);
  const toggleLoveTrack = useLibraryStore((s) => s.toggleLoveTrack);
  const playNow = usePlayerStore((s) => s.playNow);
  const syncMiniSnapshot = usePlayerStore((s) => s.syncMiniSnapshot);
  const currentTrack = useQueueStore((s) => s.currentTrack);
  const updateTrackInQueue = useQueueStore((s) => s.updateTrackInQueue);
  const setSmartPlaylistModal = useSettingsStore((s) => s.setSmartPlaylistModal);

  const playlist = playlists.find((p) => p.id === playlistId);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const listScrollRef = useRef<HTMLDivElement>(null);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));
  const rowVirtualizer = useVirtualizer({
    count: tracks.length,
    getScrollElement: () => listScrollRef.current,
    estimateSize: () => 56,
    overscan: 12,
  });

  useEffect(() => {
    setEditingTitle(false);
    let cancelled = false;
    void window.playerAPI.getPlaylistTracks(playlistId).then((list) => {
      if (!cancelled) setTracks(list);
    });
    return () => {
      cancelled = true;
    };
  }, [playlistId, playlists]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F2' && playlist && !editingTitle) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        e.preventDefault();
        setTitleDraft(playlist.name);
        setEditingTitle(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [playlist, editingTitle]);

  useEffect(() => {
    if (allTracks.length === 0) return;
    const byId = new Map(allTracks.map((t) => [t.id, t]));
    setTracks((prev) =>
      prev.length === 0
        ? prev
        : prev.map((t) => byId.get(t.id)).filter((t): t is Track => Boolean(t))
    );
  }, [allTracks]);

  if (!playlist) {
    return (
      <div className="h-full flex items-center justify-center text-sm text-[var(--am-text-secondary)]">
        Playlist not found.
      </div>
    );
  }

  const totalMs = tracks.reduce((s, t) => s + t.durationMs, 0);
  const isManual = playlist.kind === 'manual';
  const isFolder = playlist.kind === 'folder';

  const commitTitleRename = async () => {
    const clean = titleDraft.trim();
    setEditingTitle(false);
    if (!clean || clean === playlist.name) return;
    await window.playerAPI.updatePlaylist(playlist.id, clean, playlist.description, playlist.smartRulesJson);
    await refreshPlaylists();
  };

  const titleNode = editingTitle ? (
    <input
      autoFocus
      value={titleDraft}
      onChange={(e) => setTitleDraft(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') void commitTitleRename();
        if (e.key === 'Escape') setEditingTitle(false);
      }}
      onBlur={() => void commitTitleRename()}
      className="text-[30px] font-bold tracking-tight bg-[var(--am-bg-card)] border border-[var(--am-accent)] rounded-lg px-2 py-0.5 outline-none w-full max-w-md"
    />
  ) : (
    <div className="flex items-center gap-2 group">
      <h1
        onClick={() => {
          setTitleDraft(playlist.name);
          setEditingTitle(true);
        }}
        title="Click or press F2 to rename"
        className="text-[30px] font-bold tracking-tight cursor-pointer hover:text-[var(--am-accent)] transition-colors"
      >
        {playlist.name}
      </h1>
      <button
        title="Rename Playlist (F2)"
        onClick={() => {
          setTitleDraft(playlist.name);
          setEditingTitle(true);
        }}
        className="opacity-0 group-hover:opacity-100 p-1 rounded text-[var(--am-text-secondary)] hover:text-[var(--am-text)]"
      >
        <Edit3 className="w-4 h-4" />
      </button>
    </div>
  );
  const childPlaylists = isFolder ? playlists.filter((p) => p.parentId === playlist.id) : [];

  if (isFolder) {
    return (
      <div className="h-full overflow-y-auto px-8 py-6">
        <div className="flex items-start justify-between gap-4 mb-7">
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--am-accent)]">
              <Folder className="w-3.5 h-3.5" />
              Playlist Folder
            </div>
            <h1 className="text-[30px] font-bold tracking-tight">{playlist.name}</h1>
            <div className="text-[12px] text-[var(--am-text-secondary)]">
              {childPlaylists.length} playlists inside this folder
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={async () => {
                const name = `Playlist ${childPlaylists.length + 1}`;
                const id = await window.playerAPI.createPlaylist(name, '', 'manual', playlist.id, '');
                await refreshPlaylists();
                navigate({ type: 'playlist', playlistId: id });
              }}
              className="px-4 py-2 rounded-xl bg-[var(--am-accent)] hover:bg-[var(--am-accent-hover)] text-[var(--am-accent-fg)] text-[12px] font-semibold flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              New Playlist Here
            </button>
            <button
              onClick={async () => {
                await window.playerAPI.deletePlaylist(playlist.id);
                await refreshPlaylists();
                navigate({ type: 'songs' });
              }}
              className="px-3.5 py-2 rounded-xl bg-[var(--am-bg-card)] hover:bg-red-500/20 border border-[var(--am-border)] text-[12px] text-red-400 flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete Folder
            </button>
          </div>
        </div>

        {childPlaylists.length === 0 ? (
          <div className="py-16 text-center text-sm text-[var(--am-text-secondary)]">
            This folder is empty. Create a playlist inside it with "New Playlist Here" or the sidebar `+` button.
          </div>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-4">
            {childPlaylists.map((child) => (
              <button
                key={child.id}
                onClick={() => navigate({ type: 'playlist', playlistId: child.id })}
                className="p-3.5 rounded-2xl border border-[var(--am-border)] hover:border-[var(--am-border-strong)] bg-[var(--am-bg-card)] hover:bg-[var(--am-bg-card-hover)] flex items-center gap-3 text-left transition-colors"
              >
                <div className="w-10 h-10 rounded-xl bg-[var(--am-accent-soft)] border border-[var(--am-border)] text-[var(--am-accent)] flex items-center justify-center shrink-0">
                  {child.kind === 'smart' ? (
                    <Wand2 className="w-5 h-5" />
                  ) : (
                    <ListMusic className="w-5 h-5" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-[13.5px] font-semibold truncate">{child.name}</div>
                  <div className="text-[11.5px] text-[var(--am-text-secondary)]">
                    {child.trackCount} songs
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  const handleDragEnd = async (event: DragEndEvent) => {
    if (!isManual) return;
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = tracks.findIndex((_, i) => `pl-${i}` === active.id);
    const newIndex = tracks.findIndex((_, i) => `pl-${i}` === over.id);
    if (oldIndex === -1 || newIndex === -1) return;
    const reordered = arrayMove(tracks, oldIndex, newIndex);
    setTracks(reordered);
    await window.playerAPI.reorderPlaylistTracks(
      playlist.id,
      reordered.map((t) => t.id)
    );
    await refreshPlaylists();
  };

  return (
    <div className="h-full flex flex-col overflow-hidden">
      <div className="px-7 pt-6 pb-5 shrink-0 flex flex-col md:flex-row gap-6 items-start md:items-end border-b" style={{ borderColor: 'var(--am-border)' }}>
        <Artwork
          artHash={playlist.artHash || tracks.find((t) => t.artHash)?.artHash || ''}
          alt={playlist.name}
          size="full"
          className="w-[170px] h-[170px] border border-[var(--am-border)] shadow-xl"
          rounded="rounded-2xl"
        />
        <div className="flex-1 min-w-0 space-y-2">
          <div className="flex items-center gap-2 text-[10px] font-mono uppercase tracking-widest text-[var(--am-text-secondary)]">
            {playlist.kind === 'smart' && <Wand2 className="w-3 h-3" />}
            {playlist.kind === 'smart' ? 'Smart Playlist' : 'Playlist'}
          </div>
          {titleNode}
          {playlist.description && (
            <p className="text-xs text-[var(--am-text-secondary)]">{playlist.description}</p>
          )}
          <div className="text-[11px] font-mono text-[var(--am-text-secondary)] tabular-nums">
            {tracks.length} tracks · {formatTotalDuration(totalMs)}
          </div>

          <div className="pt-2 flex flex-wrap items-center gap-2">
            <button
              onClick={() => void playNow(tracks, 0, false)}
              disabled={tracks.length === 0}
              className="px-5 py-2 rounded-xl bg-[var(--am-accent)] hover:bg-[var(--am-accent-hover)] disabled:opacity-40 text-[var(--am-accent-fg)] text-[12.5px] font-semibold flex items-center gap-1.5"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              Play
            </button>
            <button
              onClick={() =>
                void playNow(
                  tracks,
                  tracks.length > 0 ? Math.floor(Math.random() * tracks.length) : 0,
                  true
                )
              }
              disabled={tracks.length === 0}
              className="px-4 py-2 rounded-xl bg-[var(--am-bg-card)] hover:bg-[var(--am-bg-card-hover)] disabled:opacity-40 border border-[var(--am-border)] text-[12.5px] font-semibold flex items-center gap-1.5"
            >
              <Shuffle className="w-3.5 h-3.5 text-[var(--am-accent)]" />
              Shuffle
            </button>

            {playlist.kind === 'smart' && (
              <button
                onClick={() => setSmartPlaylistModal({ mode: 'edit', playlistId: playlist.id })}
                className="px-3.5 py-2 rounded-xl bg-[var(--am-bg-card)] hover:bg-[var(--am-bg-card-hover)] border border-[var(--am-border)] text-[12px] font-medium flex items-center gap-1.5"
              >
                <Wand2 className="w-3.5 h-3.5" />
                Edit Rules
              </button>
            )}

            <button
              onClick={async () => {
                await window.playerAPI.deletePlaylist(playlist.id);
                await refreshPlaylists();
                navigate({ type: 'songs' });
              }}
              className="px-3.5 py-2 rounded-xl bg-[var(--am-bg-card)] hover:bg-red-500/20 border border-[var(--am-border)] text-[12px] text-red-400 flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete
            </button>
          </div>
        </div>
      </div>

      <div ref={listScrollRef} className="studio-scroll flex-1 overflow-y-auto px-8 py-4 pb-12">
        {tracks.length === 0 ? (
          <div className="py-16 text-center text-sm text-[var(--am-text-secondary)]">
            {playlist.kind === 'smart'
              ? 'No tracks currently match these Smart Playlist rules.'
              : 'Right-click any song in your library and choose "Add to Playlist" to add tracks here.'}
          </div>
        ) : isManual && tracks.length <= 200 ? (
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <SortableContext
              items={tracks.map((_, i) => `pl-${i}`)}
              strategy={verticalListSortingStrategy}
            >
              <div className="divide-y divide-[var(--am-border)]">
                {tracks.map((t, idx) => (
                  <SortablePlaylistRow
                    key={`${t.id}-${idx}`}
                    id={`pl-${idx}`}
                    track={t}
                    index={idx}
                    isManual={isManual}
                    isCurrent={currentTrack?.id === t.id}
                    onPlay={() => void playNow(tracks, idx, false)}
                    onLove={async () => {
                      const upd = await toggleLoveTrack(t);
                      setTracks((prev) => prev.map((x) => (x.id === upd.id ? upd : x)));
                      updateTrackInQueue(upd);
                      syncMiniSnapshot();
                    }}
                    onContextMenu={(x, y) =>
                      onContextMenuTracks(x, y, [t], isManual ? playlist.id : undefined, idx)
                    }
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>
        ) : (
          <div style={{ height: `${rowVirtualizer.getTotalSize()}px`, position: 'relative' }}>
            {rowVirtualizer.getVirtualItems().map((vRow) => {
              const t = tracks[vRow.index];
              const isCur = currentTrack?.id === t.id;
              return (
                <div
                  key={`${t.id}-${vRow.index}`}
                  onDoubleClick={() => void playNow(tracks, vRow.index, false)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    onContextMenuTracks(
                      e.clientX,
                      e.clientY,
                      [t],
                      isManual ? playlist.id : undefined,
                      vRow.index
                    );
                  }}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    height: `${vRow.size}px`,
                    transform: `translateY(${vRow.start}px)`,
                  }}
                  className={`group flex items-center justify-between px-3 rounded-xl hover:bg-[var(--am-row-hover)] transition-colors ${
                    isCur ? 'bg-[var(--am-row-selected)]' : ''
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-6 text-right text-[11px] font-mono text-[var(--am-text-tertiary)] tabular-nums">
                      {vRow.index + 1}
                    </span>
                    <Artwork
                      artHash={t.artHash}
                      alt={t.album}
                      className="w-9 h-9"
                      rounded="rounded-lg"
                      dominantColor={t.dominantColors[0]}
                    />
                    <div className="min-w-0">
                      <div className={`text-[13px] font-medium truncate ${isCur ? 'text-[var(--am-accent)]' : ''}`}>
                        {t.title}
                      </div>
                      <div className="text-[11.5px] text-[var(--am-text-secondary)] truncate">
                        {t.artist} — {t.album}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <button
                      onClick={async () => {
                        const upd = await toggleLoveTrack(t);
                        setTracks((prev) => prev.map((x) => (x.id === upd.id ? upd : x)));
                        updateTrackInQueue(upd);
                        syncMiniSnapshot();
                      }}
                      className="opacity-70 hover:opacity-100"
                    >
                      <Heart
                        className={`w-3.5 h-3.5 ${
                          t.loved ? 'fill-[var(--am-accent)] text-[var(--am-accent)]' : 'text-[var(--am-text-secondary)]'
                        }`}
                      />
                    </button>
                    <span className="text-[12px] tabular-nums text-[var(--am-text-secondary)] w-11 text-right">
                      {formatDurationMs(t.durationMs)}
                    </span>
                    <button
                      onClick={(e) =>
                        onContextMenuTracks(
                          e.clientX,
                          e.clientY,
                          [t],
                          isManual ? playlist.id : undefined,
                          vRow.index
                        )
                      }
                      className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-[var(--am-bg-card-hover)]"
                    >
                      <MoreHorizontal className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

const SortablePlaylistRow: React.FC<{
  id: string;
  track: Track;
  index: number;
  isManual: boolean;
  isCurrent: boolean;
  onPlay: () => void;
  onLove: () => Promise<void>;
  onContextMenu: (x: number, y: number) => void;
}> = ({ id, track, index, isManual, isCurrent, onPlay, onLove, onContextMenu }) => {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({
    id,
    disabled: !isManual,
  });

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
      }}
      onDoubleClick={onPlay}
      onContextMenu={(e) => {
        e.preventDefault();
        onContextMenu(e.clientX, e.clientY);
      }}
      className={`group flex items-center justify-between px-3 py-2 rounded-xl hover:bg-[var(--am-row-hover)] transition-colors ${
        isCurrent ? 'bg-[var(--am-row-selected)]' : ''
      }`}
    >
      <div className="flex items-center gap-3 min-w-0">
        {isManual ? (
          <button
            {...attributes}
            {...listeners}
            className="cursor-grab active:cursor-grabbing text-[var(--am-text-tertiary)] hover:text-[var(--am-text)]"
          >
            <GripVertical className="w-4 h-4" />
          </button>
        ) : (
          <span className="w-5 text-right text-[11px] font-mono text-[var(--am-text-tertiary)] tabular-nums">
            {index + 1}
          </span>
        )}
        <Artwork
          artHash={track.artHash}
          alt={track.album}
          className="w-9 h-9"
          rounded="rounded-lg"
          dominantColor={track.dominantColors[0]}
        />
        <div className="min-w-0">
          <div className={`text-[13px] font-medium truncate ${isCurrent ? 'text-[var(--am-accent)]' : ''}`}>
            {track.title}
          </div>
          <div className="text-[11.5px] text-[var(--am-text-secondary)] truncate">
            {track.artist} — {track.album}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        <button onClick={() => void onLove()} className="opacity-70 hover:opacity-100">
          <Heart
            className={`w-3.5 h-3.5 ${
              track.loved ? 'fill-[var(--am-accent)] text-[var(--am-accent)]' : 'text-[var(--am-text-secondary)]'
            }`}
          />
        </button>
        <span className="text-[12px] tabular-nums text-[var(--am-text-secondary)] w-11 text-right">
          {formatDurationMs(track.durationMs)}
        </span>
        <button
          onClick={(e) => onContextMenu(e.clientX, e.clientY)}
          className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-[var(--am-bg-card-hover)]"
        >
          <MoreHorizontal className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
