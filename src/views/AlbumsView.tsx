import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Play, Shuffle } from 'lucide-react';
import type { Album, Track } from '../types/player';
import { useLibraryStore } from '../store/useLibraryStore';
import { usePlayerStore } from '../store/usePlayerStore';
import { Artwork } from '../components/Common/Artwork';

interface AlbumsViewProps {
  title?: string;
  albumsOverride?: Album[];
  onContextMenuTracks: (x: number, y: number, tracks: Track[]) => void;
}

export const AlbumsView: React.FC<AlbumsViewProps> = ({
  title = 'Albums',
  albumsOverride,
  onContextMenuTracks,
}) => {
  const allAlbums = useLibraryStore((s) => s.albums);
  const navigate = useLibraryStore((s) => s.navigate);
  const playNow = usePlayerStore((s) => s.playNow);
  const [sortBy, setSortBy] = useState<'title' | 'artist' | 'recentlyAdded' | 'year'>('title');

  const source = albumsOverride ?? allAlbums;

  const scrollRef = useRef<HTMLDivElement>(null);
  const [gridWidth, setGridWidth] = useState(900);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const update = () => setGridWidth(Math.max(200, el.clientWidth - 56));
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const gapPx = 16;
  const colCount = Math.max(2, Math.floor((gridWidth + gapPx) / (176 + gapPx)));

  const sorted = useMemo(() => {
    const copy = [...source];
    switch (sortBy) {
      case 'artist':
        copy.sort((a, b) => a.albumArtist.localeCompare(b.albumArtist) || a.album.localeCompare(b.album));
        break;
      case 'recentlyAdded':
        copy.sort((a, b) => b.dateAdded - a.dateAdded);
        break;
      case 'year':
        copy.sort((a, b) => b.year - a.year || a.album.localeCompare(b.album));
        break;
      default:
        copy.sort((a, b) => a.album.localeCompare(b.album));
        break;
    }
    return copy;
  }, [source, sortBy]);

  const rowCount = Math.ceil(sorted.length / colCount);
  const cardWidth = Math.max(130, (gridWidth - (colCount - 1) * gapPx) / colCount);
  const estimatedRowHeight = Math.round(cardWidth + 76);

  const rowVirtualizer = useVirtualizer({
    count: rowCount,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => estimatedRowHeight,
    overscan: 3,
  });

  return (
    <div ref={scrollRef} className="studio-scroll h-full overflow-y-auto px-7 py-5">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-[24px] font-bold tracking-tight">{title}</h1>
          <p className="text-[11.5px] font-mono text-[var(--am-text-tertiary)]">
            {sorted.length.toLocaleString()} albums
          </p>
        </div>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
          className="px-3 py-1.5 rounded-xl text-[12px] bg-[var(--am-bg-card)] border border-[var(--am-border)] outline-none hover:border-[var(--am-border-strong)] transition-colors"
        >
          <option value="title">Sort: Title</option>
          <option value="artist">Sort: Artist</option>
          <option value="recentlyAdded">Sort: Recently Added</option>
          <option value="year">Sort: Year</option>
        </select>
      </div>

      <div style={{ height: `${rowVirtualizer.getTotalSize()}px`, position: 'relative', marginBottom: 32 }}>
        {rowVirtualizer.getVirtualItems().map((vRow) => {
          const startIdx = vRow.index * colCount;
          const rowAlbums = sorted.slice(startIdx, startIdx + colCount);
          return (
            <div
              key={vRow.index}
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                width: '100%',
                transform: `translateY(${vRow.start}px)`,
                display: 'grid',
                gridTemplateColumns: `repeat(${colCount}, minmax(0, 1fr))`,
                gap: `${gapPx}px`,
              }}
            >
              {rowAlbums.map((al) => (
                <div
                  key={`${al.album}__${al.albumArtist}`}
                  className="am-card group cursor-pointer rounded-2xl p-2.5 border border-[var(--am-border)] hover:border-[var(--am-border-strong)] bg-[var(--am-bg-card)] hover:bg-[var(--am-bg-card-hover)] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]"
                  onClick={() =>
                    navigate({
                      type: 'albumDetail',
                      album: al.album,
                      albumArtist: al.albumArtist,
                    })
                  }
                  onContextMenu={async (e) => {
                    e.preventDefault();
                    const tracks = await window.playerAPI.getAlbumTracks(al.album, al.albumArtist);
                    onContextMenuTracks(e.clientX, e.clientY, tracks);
                  }}
                >
                  <div className="relative aspect-square rounded-xl overflow-hidden mb-2.5 border border-[var(--am-border)] bg-[var(--am-bg-card)]">
                    <Artwork
                      artHash={al.artHash}
                      alt={al.album}
                      className="w-full h-full group-hover:scale-[1.03] transition-transform duration-200"
                      rounded="rounded-xl"
                      dominantColor={al.dominantColors[0]}
                    />
                    <div className="absolute inset-0 bg-black/25 opacity-0 group-hover:opacity-100 transition-opacity flex items-end justify-between p-2">
                      <button
                        title="Play Album"
                        onClick={async (e) => {
                          e.stopPropagation();
                          const tracks = await window.playerAPI.getAlbumTracks(al.album, al.albumArtist);
                          await playNow(tracks, 0, false);
                        }}
                        className="w-8 h-8 rounded-full bg-[var(--am-accent)] text-[var(--am-accent-fg)] flex items-center justify-center shadow-lg hover:scale-105 transition-transform"
                      >
                        <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                      </button>
                      <button
                        title="Shuffle Album"
                        onClick={async (e) => {
                          e.stopPropagation();
                          const tracks = await window.playerAPI.getAlbumTracks(al.album, al.albumArtist);
                          const start =
                            tracks.length > 0 ? Math.floor(Math.random() * tracks.length) : 0;
                          await playNow(tracks, start, true);
                        }}
                        className="w-7 h-7 rounded-full bg-black/75 border border-white/15 text-white flex items-center justify-center hover:bg-black/90"
                      >
                        <Shuffle className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  <div className="px-0.5">
                    <div className="text-[12.5px] font-semibold truncate">{al.album}</div>
                    <div className="text-[11px] text-[var(--am-text-secondary)] truncate">
                      {al.albumArtist}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
};
