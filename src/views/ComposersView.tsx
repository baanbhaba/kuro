import React, { useMemo } from 'react';
import { ArrowLeft } from 'lucide-react';
import type { Track } from '../types/player';
import { useLibraryStore } from '../store/useLibraryStore';
import { Artwork } from '../components/Common/Artwork';
import { SongsView } from './SongsView';

export const ComposersView: React.FC<{
  selectedComposer?: string;
  onContextMenuTracks: (x: number, y: number, tracks: Track[]) => void;
}> = ({ selectedComposer, onContextMenuTracks }) => {
  const composers = useLibraryStore((s) => s.composers);
  const tracks = useLibraryStore((s) => s.tracks);
  const navigate = useLibraryStore((s) => s.navigate);

  const filtered = useMemo(() => {
    if (!selectedComposer) return [];
    return tracks.filter((t) => t.composer.toLowerCase() === selectedComposer.toLowerCase());
  }, [tracks, selectedComposer]);

  if (selectedComposer) {
    return (
      <div className="h-full flex flex-col">
        <div className="px-7 py-2.5 border-b border-[var(--am-border)]">
          <button
            onClick={() => navigate({ type: 'composers' })}
            className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--am-text-secondary)] hover:text-[var(--am-text)]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            All Composers
          </button>
        </div>
        <div className="flex-1 min-h-0">
          <SongsView
            title={selectedComposer}
            tracksOverride={filtered}
            onContextMenuTracks={onContextMenuTracks}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="studio-scroll h-full overflow-y-auto px-7 py-5">
      <div className="mb-5">
        <h1 className="text-[24px] font-bold tracking-tight">Composers</h1>
        <p className="text-[11.5px] font-mono text-[var(--am-text-tertiary)]">
          {composers.length} composers
        </p>
      </div>
      {composers.length === 0 ? (
        <p className="text-xs text-[var(--am-text-secondary)]">
          No composer tags found in your library yet. Add composer metadata via Track Details.
        </p>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-3.5 pb-10">
          {composers.map((c) => (
            <button
              key={c.artist}
              onClick={() => navigate({ type: 'composers', selectedComposer: c.artist })}
              className="am-card p-3 rounded-2xl border border-[var(--am-border)] hover:border-[var(--am-border-strong)] bg-[var(--am-bg-card)] hover:bg-[var(--am-bg-card-hover)] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] flex items-center gap-3 text-left"
            >
              <Artwork artHash={c.artHash} alt={c.artist} className="w-11 h-11 border border-[var(--am-border)]" rounded="rounded-full" />
              <div className="min-w-0">
                <div className="text-[13px] font-semibold truncate">{c.artist}</div>
                <div className="text-[11px] font-mono text-[var(--am-text-secondary)]">
                  {c.trackCount} works · {c.albumCount} albums
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
