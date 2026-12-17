import React, { useState } from 'react';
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
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical, History, Infinity as InfinityIcon, Trash2, X } from 'lucide-react';
import type { Track } from '../../types/player';
import { usePlayerStore } from '../../store/usePlayerStore';
import { useQueueStore } from '../../store/useQueueStore';
import { useSettingsStore } from '../../store/useSettingsStore';
import { formatDurationMs } from '../../utils/format';
import { Artwork } from '../Common/Artwork';

export const QueueDrawer: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const [tab, setTab] = useState<'next' | 'history'>('next');

  const currentTrack = useQueueStore((s) => s.currentTrack);
  const upNext = useQueueStore((s) => s.upNext);
  const contextTracks = useQueueStore((s) => s.contextTracks);
  const playOrder = useQueueStore((s) => s.playOrder);
  const contextCursor = useQueueStore((s) => s.contextCursor);
  const history = useQueueStore((s) => s.history);
  const autoplay = useQueueStore((s) => s.autoplay);

  const reorderUpNext = useQueueStore((s) => s.reorderUpNext);
  const removeFromUpNext = useQueueStore((s) => s.removeFromUpNext);
  const clearUpNext = useQueueStore((s) => s.clearUpNext);
  const toggleAutoplay = useQueueStore((s) => s.toggleAutoplay);

  const playTrackObject = usePlayerStore((s) => s.playTrackObject);
  const playNow = usePlayerStore((s) => s.playNow);
  const syncNextPreload = usePlayerStore((s) => s.syncNextPreload);
  const toggleQueueDrawer = useSettingsStore((s) => s.toggleQueueDrawer);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));

  const upcomingFromContext: { track: Track; contextOrderIdx: number }[] = [];
  if (contextTracks.length > 0 && contextCursor >= 0) {
    for (let i = contextCursor + 1; i < playOrder.length && upcomingFromContext.length < 50; i++) {
      const t = contextTracks[playOrder[i]];
      if (t) upcomingFromContext.push({ track: t, contextOrderIdx: i });
    }
  }

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIdx = Number(String(active.id).replace('upnext-', ''));
    const newIdx = Number(String(over.id).replace('upnext-', ''));
    if (!Number.isNaN(oldIdx) && !Number.isNaN(newIdx)) {
      reorderUpNext(oldIdx, newIdx);
      void syncNextPreload();
    }
  };

  const inner = (
    <>
      {/* Sub-header */}
      <div
        className="px-3.5 py-2 border-b flex items-center justify-between shrink-0"
        style={{ borderColor: 'var(--am-border)' }}
      >
        <div className="flex items-center gap-0.5 bg-[var(--am-bg-card)] p-0.5 rounded-lg border border-[var(--am-border)]">
          <button
            onClick={() => setTab('next')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
              tab === 'next' ? 'bg-[var(--am-accent)] text-[var(--am-accent-fg)]' : 'text-[var(--am-text-secondary)] hover:text-[var(--am-text)]'
            }`}
          >
            Up Next
          </button>
          <button
            onClick={() => setTab('history')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 transition-colors ${
              tab === 'history' ? 'bg-[var(--am-accent)] text-[var(--am-accent-fg)]' : 'text-[var(--am-text-secondary)] hover:text-[var(--am-text)]'
            }`}
          >
            <History className="w-3 h-3" />
            History
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            title="Autoplay Similar Music"
            onClick={toggleAutoplay}
            className={`p-1.5 rounded-md transition-colors ${
              autoplay
                ? 'bg-[var(--am-accent-soft)] text-[var(--am-accent)]'
                : 'text-[var(--am-text-secondary)] hover:text-[var(--am-text)]'
            }`}
          >
            <InfinityIcon className="w-4 h-4" />
          </button>
          {!embedded && (
            <button
              title="Close Drawer"
              onClick={toggleQueueDrawer}
              className="p-1.5 rounded-md text-[var(--am-text-secondary)] hover:text-[var(--am-text)]"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-5">
        {tab === 'next' ? (
          <>
            {currentTrack && (
              <div>
                <div className="px-2 mb-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[var(--am-text-tertiary)]">
                  Now Playing
                </div>
                <div className="flex items-center gap-2.5 p-2 rounded-xl bg-[var(--am-accent-soft)] border border-[var(--am-border)]">
                  <Artwork
                    artHash={currentTrack.artHash}
                    alt={currentTrack.album}
                    className="w-9 h-9"
                    rounded="rounded-lg"
                    dominantColor={currentTrack.dominantColors[0]}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-[12.5px] font-semibold truncate text-[var(--am-accent)]">
                      {currentTrack.title}
                    </div>
                    <div className="text-[11px] text-[var(--am-text-secondary)] truncate">
                      {currentTrack.artist}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {upNext.length > 0 && (
              <div>
                <div className="px-2 mb-1.5 flex items-center justify-between">
                  <span className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--am-text-tertiary)]">
                    Queued ({upNext.length})
                  </span>
                  <button
                    onClick={() => {
                      clearUpNext();
                      void syncNextPreload();
                    }}
                    className="text-[11px] text-[var(--am-accent)] hover:underline"
                  >
                    Clear
                  </button>
                </div>
                <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                  <SortableContext
                    items={upNext.map((_, i) => `upnext-${i}`)}
                    strategy={verticalListSortingStrategy}
                  >
                    <div className="space-y-0.5">
                      {upNext.map((t, idx) => (
                        <SortableQueueItem
                          key={`upnext-${idx}-${t.id}`}
                          id={`upnext-${idx}`}
                          track={t}
                          onPlay={async () => {
                            const chosen = useQueueStore.getState().playFromUpNext(idx);
                            if (chosen) await playTrackObject(chosen);
                          }}
                          onRemove={() => {
                            removeFromUpNext(idx);
                            void syncNextPreload();
                          }}
                        />
                      ))}
                    </div>
                  </SortableContext>
                </DndContext>
              </div>
            )}

            {upcomingFromContext.length > 0 && (
              <div>
                <div className="px-2 mb-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[var(--am-text-tertiary)]">
                  From Context
                </div>
                <div className="space-y-0.5">
                  {upcomingFromContext.map(({ track, contextOrderIdx }) => (
                    <div
                      key={`ctx-${contextOrderIdx}-${track.id}`}
                      onDoubleClick={() => void playNow(contextTracks, playOrder[contextOrderIdx])}
                      className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg hover:bg-[var(--am-row-hover)] cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Artwork
                          artHash={track.artHash}
                          alt={track.album}
                          className="w-8 h-8"
                          rounded="rounded-md"
                        />
                        <div className="min-w-0">
                          <div className="text-[12.5px] font-medium truncate">{track.title}</div>
                          <div className="text-[11px] text-[var(--am-text-secondary)] truncate">
                            {track.artist}
                          </div>
                        </div>
                      </div>
                      <span className="text-[11px] text-[var(--am-text-tertiary)] tabular-nums">
                        {formatDurationMs(track.durationMs)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {!currentTrack && upNext.length === 0 && upcomingFromContext.length === 0 && (
              <div className="py-16 text-center text-xs text-[var(--am-text-tertiary)]">
                Queue is empty. Play a track or album to get started.
              </div>
            )}
          </>
        ) : history.length === 0 ? (
          <div className="py-16 text-center text-xs text-[var(--am-text-tertiary)]">
            No playback history in this session yet.
          </div>
        ) : (
          <div className="space-y-1">
            {history.map((t, idx) => (
              <div
                key={`hist-${idx}-${t.id}`}
                onDoubleClick={() => {
                  const chosen = useQueueStore.getState().playFromHistory(idx);
                  if (chosen) void playTrackObject(chosen);
                }}
                className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg hover:bg-[var(--am-row-hover)] cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Artwork artHash={t.artHash} alt={t.album} className="w-8 h-8" rounded="rounded-md" />
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-medium truncate">{t.title}</div>
                    <div className="text-[11px] text-[var(--am-text-secondary)] truncate">{t.artist}</div>
                  </div>
                </div>
                <span className="text-[11px] text-[var(--am-text-tertiary)] tabular-nums">
                  {formatDurationMs(t.durationMs)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );

  if (embedded) {
    return <div className="h-full flex flex-col overflow-hidden">{inner}</div>;
  }

  return (
    <aside
      className="am-drawer-in w-[320px] shrink-0 h-full border-l flex flex-col"
      style={{
        background: 'var(--am-sidebar)',
        borderColor: 'var(--am-border)',
      }}
    >
      {inner}
    </aside>
  );
};

const SortableQueueItem: React.FC<{
  id: string;
  track: Track;
  onPlay: () => void;
  onRemove: () => void;
}> = ({ id, track, onPlay, onRemove }) => {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      onDoubleClick={onPlay}
      className="group flex items-center justify-between gap-2 px-1.5 py-1.5 rounded-lg hover:bg-[var(--am-row-hover)]"
    >
      <div className="flex items-center gap-2 min-w-0">
        <button
          {...attributes}
          {...listeners}
          className="cursor-grab active:cursor-grabbing text-[var(--am-text-tertiary)] hover:text-[var(--am-text)]"
        >
          <GripVertical className="w-3.5 h-3.5" />
        </button>
        <Artwork artHash={track.artHash} alt={track.album} className="w-8 h-8" rounded="rounded-md" />
        <div className="min-w-0">
          <div className="text-[12.5px] font-medium truncate">{track.title}</div>
          <div className="text-[11px] text-[var(--am-text-secondary)] truncate">{track.artist}</div>
        </div>
      </div>
      <button
        onClick={onRemove}
        className="opacity-0 group-hover:opacity-100 p-1 text-[var(--am-text-tertiary)] hover:text-red-400"
      >
        <Trash2 className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
