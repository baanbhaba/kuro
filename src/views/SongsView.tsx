import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  ArrowDown,
  ArrowUp,
  Columns3,
  Heart,
  MoreHorizontal,
  Music2,
  Play,
  Shuffle,
  SlidersHorizontal,
  Star,
} from 'lucide-react';
import type { Track } from '../types/player';
import { useLibraryStore } from '../store/useLibraryStore';
import { usePlayerStore } from '../store/usePlayerStore';
import { useQueueStore } from '../store/useQueueStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { formatDurationMs, formatTotalDuration } from '../utils/format';
import { Artwork } from '../components/Common/Artwork';
import { ColumnBrowser } from './ColumnBrowser';

type SortKey =
  | 'title'
  | 'durationMs'
  | 'artist'
  | 'album'
  | 'genre'
  | 'playCount'
  | 'rating'
  | 'year'
  | 'dateAdded';

interface ColumnConfig {
  album: boolean;
  genre: boolean;
  playCount: boolean;
  rating: boolean;
  year: boolean;
}

const DEFAULT_COLUMNS: ColumnConfig = {
  album: true,
  genre: true,
  playCount: true,
  rating: true,
  year: false,
};

interface SongsViewProps {
  title?: string;
  tracksOverride?: Track[];
  onContextMenuTracks: (x: number, y: number, tracks: Track[]) => void;
}

export const SongsView: React.FC<SongsViewProps> = ({
  title = 'Songs',
  tracksOverride,
  onContextMenuTracks,
}) => {
  const allTracks = useLibraryStore((s) => s.tracks);
  const toggleLoveTrack = useLibraryStore((s) => s.toggleLoveTrack);
  const rateTrack = useLibraryStore((s) => s.rateTrack);
  const navigate = useLibraryStore((s) => s.navigate);
  const addAndScanFolder = useLibraryStore((s) => s.addAndScanFolder);

  const playNow = usePlayerStore((s) => s.playNow);
  const playing = usePlayerStore((s) => s.playing);
  const paused = usePlayerStore((s) => s.paused);
  const currentTrack = useQueueStore((s) => s.currentTrack);
  const updateTrackInQueue = useQueueStore((s) => s.updateTrackInQueue);

  const showColumnBrowser = useSettingsStore((s) => s.showColumnBrowser);
  const toggleColumnBrowser = useSettingsStore((s) => s.toggleColumnBrowser);

  const [sortKey, setSortKey] = useState<SortKey>('artist');
  const [sortAsc, setSortAsc] = useState(true);
  const [columns, setColumns] = useState<ColumnConfig>(DEFAULT_COLUMNS);
  const [colMenuOpen, setColMenuOpen] = useState(false);
  const [selectedGenre, setSelectedGenre] = useState('');
  const [selectedArtist, setSelectedArtist] = useState('');
  const [selectedAlbum, setSelectedAlbum] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());

  useEffect(() => {
    void Promise.all([
      window.playerAPI.getSetting('songsSort'),
      window.playerAPI.getSetting('songsColumns'),
    ]).then(([sortRaw, colsRaw]) => {
      if (sortRaw && !tracksOverride) {
        try {
          const parsed = JSON.parse(sortRaw) as { key?: SortKey; asc?: boolean };
          if (parsed.key) setSortKey(parsed.key);
          if (typeof parsed.asc === 'boolean') setSortAsc(parsed.asc);
        } catch {}
      }
      if (colsRaw) {
        try {
          setColumns({ ...DEFAULT_COLUMNS, ...(JSON.parse(colsRaw) as Partial<ColumnConfig>) });
        } catch {}
      }
    });
  }, [tracksOverride]);

  const baseTracks = tracksOverride ?? allTracks;

  const filtered = useMemo(() => {
    let list = baseTracks;
    if (showColumnBrowser) {
      if (selectedGenre) list = list.filter((t) => t.genre.trim() === selectedGenre);
      if (selectedArtist) list = list.filter((t) => (t.albumArtist || t.artist) === selectedArtist);
      if (selectedAlbum) list = list.filter((t) => t.album === selectedAlbum);
    }

    const sorted = [...list].sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case 'title':
          cmp = a.title.localeCompare(b.title);
          break;
        case 'artist':
          cmp =
            a.artist.localeCompare(b.artist) ||
            a.album.localeCompare(b.album) ||
            a.discNumber - b.discNumber ||
            a.trackNumber - b.trackNumber;
          break;
        case 'album':
          cmp = a.album.localeCompare(b.album) || a.discNumber - b.discNumber || a.trackNumber - b.trackNumber;
          break;
        case 'genre':
          cmp = a.genre.localeCompare(b.genre);
          break;
        case 'durationMs':
          cmp = a.durationMs - b.durationMs;
          break;
        case 'playCount':
          cmp = a.playCount - b.playCount;
          break;
        case 'rating':
          cmp = a.rating - b.rating;
          break;
        case 'year':
          cmp = a.year - b.year;
          break;
        case 'dateAdded':
          cmp = a.dateAdded - b.dateAdded;
          break;
      }
      return sortAsc ? cmp : -cmp;
    });
    return sorted;
  }, [baseTracks, showColumnBrowser, selectedGenre, selectedArtist, selectedAlbum, sortKey, sortAsc]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable
      ) {
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setSelectedIds(new Set(filtered.map((t) => t.id)));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [filtered]);

  const gridTemplateColumns = useMemo(() => {
    const cols = ['minmax(220px,2.2fr)', '66px', 'minmax(140px,1.3fr)'];
    if (columns.album) cols.push('minmax(150px,1.4fr)');
    if (columns.genre) cols.push('105px');
    if (columns.year) cols.push('56px');
    if (columns.playCount) cols.push('64px');
    if (columns.rating) cols.push('92px');
    cols.push('36px');
    return cols.join(' ');
  }, [columns]);

  const totalDurationMs = useMemo(
    () => filtered.reduce((acc, t) => acc + t.durationMs, 0),
    [filtered]
  );

  const parentRef = useRef<HTMLDivElement>(null);
  const rowVirtualizer = useVirtualizer({
    count: filtered.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 44,
    overscan: 14,
  });

  const toggleSort = (key: SortKey) => {
    let nextKey = key;
    let nextAsc = key === 'title' || key === 'artist' || key === 'album' || key === 'genre';
    if (sortKey === key) {
      nextAsc = !sortAsc;
      setSortAsc(nextAsc);
    } else {
      setSortKey(key);
      setSortAsc(nextAsc);
    }
    if (!tracksOverride) {
      void window.playerAPI.setSetting('songsSort', JSON.stringify({ key: nextKey, asc: nextAsc }));
    }
  };

  const toggleColumn = (col: keyof ColumnConfig) => {
    setColumns((prev) => {
      const next = { ...prev, [col]: !prev[col] };
      void window.playerAPI.setSetting('songsColumns', JSON.stringify(next));
      return next;
    });
  };

  const handleRowClick = (e: React.MouseEvent, track: Track) => {
    if (e.metaKey || e.ctrlKey) {
      const next = new Set(selectedIds);
      if (next.has(track.id)) next.delete(track.id);
      else next.add(track.id);
      setSelectedIds(next);
    } else if (e.shiftKey && selectedIds.size > 0) {
      const firstId = Array.from(selectedIds)[0];
      const i1 = filtered.findIndex((t) => t.id === firstId);
      const i2 = filtered.findIndex((t) => t.id === track.id);
      if (i1 !== -1 && i2 !== -1) {
        const [lo, hi] = i1 < i2 ? [i1, i2] : [i2, i1];
        setSelectedIds(new Set(filtered.slice(lo, hi + 1).map((t) => t.id)));
      }
    } else {
      setSelectedIds(new Set([track.id]));
    }
  };

  if (baseTracks.length === 0) {
    return (
      <div className="h-full flex flex-col items-center justify-center p-8 text-center">
        <div className="w-16 h-16 rounded-2xl bg-[var(--am-accent-soft)] text-[var(--am-accent)] flex items-center justify-center mb-4">
          <Music2 className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-bold mb-1">Your Music Library is Empty</h2>
        <p className="text-sm text-[var(--am-text-secondary)] max-w-md mb-5">
          Add a local music folder containing MP3, FLAC, ALAC, M4A, WAV, or OGG files to start listening.
        </p>
        <button
          onClick={() => void addAndScanFolder()}
          className="px-5 py-2.5 rounded-xl bg-[var(--am-accent)] hover:bg-[var(--am-accent-hover)] text-[var(--am-accent-fg)] text-sm font-semibold transition-colors"
        >
          Add Music Folder
        </button>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col overflow-hidden">
      {/* Header */}
      <div
        className="px-7 py-4 flex items-center justify-between border-b shrink-0"
        style={{ borderColor: 'var(--am-border)' }}
      >
        <div>
          <h1 className="text-[24px] font-bold tracking-tight">{title}</h1>
          <p className="text-[11.5px] font-mono text-[var(--am-text-secondary)] tabular-nums">
            {filtered.length.toLocaleString()} tracks · {formatTotalDuration(totalDurationMs)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            disabled={filtered.length === 0}
            onClick={() => void playNow(filtered, 0, false)}
            className="px-4 py-1.5 rounded-xl bg-[var(--am-accent)] hover:bg-[var(--am-accent-hover)] disabled:opacity-40 text-[var(--am-accent-fg)] text-[12.5px] font-semibold flex items-center gap-1.5 transition-colors shadow-sm"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            Play
          </button>
          <button
            disabled={filtered.length === 0}
            onClick={() => void playNow(filtered, Math.floor(Math.random() * filtered.length), true)}
            className="px-4 py-1.5 rounded-xl bg-[var(--am-bg-card)] hover:bg-[var(--am-bg-card-hover)] disabled:opacity-40 border border-[var(--am-border)] text-[12.5px] font-semibold flex items-center gap-1.5 transition-colors"
          >
            <Shuffle className="w-3.5 h-3.5 text-[var(--am-accent)]" />
            Shuffle
          </button>
          <button
            title="Toggle Column Browser"
            onClick={toggleColumnBrowser}
            className={`p-2 rounded-xl border transition-colors ${
              showColumnBrowser
                ? 'bg-[var(--am-accent-soft)] border-[var(--am-accent)] text-[var(--am-accent)]'
                : 'bg-[var(--am-bg-card)] border-[var(--am-border)] text-[var(--am-text-secondary)] hover:text-[var(--am-text)]'
            }`}
          >
            <Columns3 className="w-4 h-4" />
          </button>

          <div className="relative">
            <button
              title="Customize Table Columns"
              onClick={() => setColMenuOpen((v) => !v)}
              className={`p-2 rounded-xl border transition-colors ${
                colMenuOpen
                  ? 'bg-[var(--am-accent-soft)] border-[var(--am-accent)] text-[var(--am-accent)]'
                  : 'bg-[var(--am-bg-card)] border-[var(--am-border)] text-[var(--am-text-secondary)] hover:text-[var(--am-text)]'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>
            {colMenuOpen && (
              <div
                className="am-modal-pop absolute right-0 top-10 z-50 w-44 rounded-2xl border backdrop-blur-2xl p-2 space-y-1 text-xs shadow-2xl"
                style={{
                  background: 'var(--am-bg-elevated)',
                  borderColor: 'var(--am-border-strong)',
                }}
              >
                {(
                  [
                    ['album', 'Album'],
                    ['genre', 'Genre'],
                    ['year', 'Year'],
                    ['playCount', 'Plays'],
                    ['rating', 'Rating'],
                  ] as const
                ).map(([k, label]) => (
                  <label
                    key={k}
                    className="flex items-center justify-between px-2 py-1 rounded hover:bg-[var(--am-bg-card)] cursor-pointer"
                  >
                    <span>{label}</span>
                    <input
                      type="checkbox"
                      checked={columns[k]}
                      onChange={() => toggleColumn(k)}
                      className="accent-[var(--am-accent)]"
                    />
                  </label>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Column Browser */}
      {showColumnBrowser && (
        <ColumnBrowser
          tracks={baseTracks}
          selectedGenre={selectedGenre}
          selectedArtist={selectedArtist}
          selectedAlbum={selectedAlbum}
          onSelectGenre={(g) => {
            setSelectedGenre(g);
            setSelectedArtist('');
            setSelectedAlbum('');
          }}
          onSelectArtist={(a) => {
            setSelectedArtist(a);
            setSelectedAlbum('');
          }}
          onSelectAlbum={setSelectedAlbum}
        />
      )}

      {/* Table Header */}
      <div
        className="grid items-center px-6 py-2 text-[11px] font-semibold text-[var(--am-text-tertiary)] border-b shrink-0"
        style={{ borderColor: 'var(--am-border)', gridTemplateColumns }}
      >
        <SortCol label="Title" active={sortKey === 'title'} asc={sortAsc} onClick={() => toggleSort('title')} />
        <SortCol label="Time" active={sortKey === 'durationMs'} asc={sortAsc} onClick={() => toggleSort('durationMs')} right />
        <SortCol label="Artist" active={sortKey === 'artist'} asc={sortAsc} onClick={() => toggleSort('artist')} />
        {columns.album && (
          <SortCol label="Album" active={sortKey === 'album'} asc={sortAsc} onClick={() => toggleSort('album')} />
        )}
        {columns.genre && (
          <SortCol label="Genre" active={sortKey === 'genre'} asc={sortAsc} onClick={() => toggleSort('genre')} />
        )}
        {columns.year && (
          <SortCol label="Year" active={sortKey === 'year'} asc={sortAsc} onClick={() => toggleSort('year')} right />
        )}
        {columns.playCount && (
          <SortCol label="Plays" active={sortKey === 'playCount'} asc={sortAsc} onClick={() => toggleSort('playCount')} right />
        )}
        {columns.rating && (
          <SortCol label="Rating" active={sortKey === 'rating'} asc={sortAsc} onClick={() => toggleSort('rating')} />
        )}
        <span />
      </div>

      {/* Virtualized Rows */}
      <div ref={parentRef} className="studio-scroll flex-1 overflow-y-auto px-3 py-1">
        <div style={{ height: `${rowVirtualizer.getTotalSize()}px`, position: 'relative' }}>
          {rowVirtualizer.getVirtualItems().map((vRow) => {
            const track = filtered[vRow.index];
            const isCurrent = currentTrack?.id === track.id;
            const isSel = selectedIds.has(track.id);

            return (
              <div
                key={track.id}
                onClick={(e) => handleRowClick(e, track)}
                onDoubleClick={() => void playNow(filtered, vRow.index)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  const ctxTracks =
                    selectedIds.has(track.id) && selectedIds.size > 1
                      ? filtered.filter((t) => selectedIds.has(t.id))
                      : [track];
                  onContextMenuTracks(e.clientX, e.clientY, ctxTracks);
                }}
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: '100%',
                  height: `${vRow.size}px`,
                  transform: `translateY(${vRow.start}px)`,
                  gridTemplateColumns,
                }}
                className={`group grid items-center px-3 rounded-xl text-[12.5px] transition-colors ${
                  isSel
                    ? 'bg-[var(--am-row-selected)]'
                    : vRow.index % 2 === 1
                      ? 'bg-[var(--am-row-stripe)] hover:bg-[var(--am-row-hover)]'
                      : 'hover:bg-[var(--am-row-hover)]'
                }`}
              >
                {/* Title + Art + Favorite */}
                <div className="flex items-center gap-2.5 min-w-0 pr-3">
                  <div className="relative shrink-0 rounded-lg overflow-hidden border border-[var(--am-border)]">
                    <Artwork
                      artHash={track.artHash}
                      alt={track.album}
                      className="w-8 h-8"
                      rounded="rounded-lg"
                      dominantColor={track.dominantColors[0]}
                    />
                    {isCurrent && playing && !paused ? (
                      <div className="absolute inset-0 bg-black/60 flex items-center justify-center">
                        <div className="am-playing-bars flex items-end gap-[2px] h-3">
                          <span className="w-[2.5px] bg-[var(--am-accent)] rounded-full" />
                          <span className="w-[2.5px] bg-[var(--am-accent)] rounded-full" />
                          <span className="w-[2.5px] bg-[var(--am-accent)] rounded-full" />
                        </div>
                      </div>
                    ) : (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          void playNow(filtered, vRow.index);
                        }}
                        className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity"
                      >
                        <Play className="w-3.5 h-3.5 text-white fill-current" />
                      </button>
                    )}
                  </div>
                  <span
                    className={`truncate font-medium ${
                      isCurrent ? 'text-[var(--am-accent)]' : ''
                    }`}
                  >
                    {track.title}
                  </span>
                  <button
                    onClick={async (e) => {
                      e.stopPropagation();
                      const upd = await toggleLoveTrack(track);
                      updateTrackInQueue(upd);
                      usePlayerStore.getState().syncMiniSnapshot();
                    }}
                    className={`ml-auto shrink-0 transition-opacity ${
                      track.loved ? 'opacity-100' : 'opacity-0 group-hover:opacity-70'
                    }`}
                  >
                    <Heart
                      className={`w-3.5 h-3.5 ${
                        track.loved ? 'fill-[var(--am-accent)] text-[var(--am-accent)]' : 'text-[var(--am-text-secondary)]'
                      }`}
                    />
                  </button>
                </div>

                {/* Duration */}
                <div className="text-right pr-3 text-[12px] text-[var(--am-text-secondary)] tabular-nums">
                  {formatDurationMs(track.durationMs)}
                </div>

                {/* Artist */}
                <div className="truncate pr-3 text-[12.5px] text-[var(--am-text-secondary)]">
                  <button
                    className="hover:underline truncate max-w-full"
                    onClick={(e) => {
                      e.stopPropagation();
                      navigate({ type: 'artists', selectedArtist: track.albumArtist || track.artist });
                    }}
                  >
                    {track.artist}
                  </button>
                </div>

                {/* Album */}
                {columns.album && (
                  <div className="truncate pr-3 text-[12.5px] text-[var(--am-text-secondary)]">
                    <button
                      className="hover:underline truncate max-w-full"
                      onClick={(e) => {
                        e.stopPropagation();
                        navigate({
                          type: 'albumDetail',
                          album: track.album,
                          albumArtist: track.albumArtist || track.artist,
                        });
                      }}
                    >
                      {track.album}
                    </button>
                  </div>
                )}

                {/* Genre */}
                {columns.genre && (
                  <div className="truncate pr-2 text-[12px] text-[var(--am-text-tertiary)]">
                    {track.genre || '—'}
                  </div>
                )}

                {/* Year */}
                {columns.year && (
                  <div className="text-right pr-3 text-[12px] text-[var(--am-text-tertiary)] tabular-nums">
                    {track.year || '—'}
                  </div>
                )}

                {/* Plays */}
                {columns.playCount && (
                  <div className="text-right pr-3 text-[12px] text-[var(--am-text-tertiary)] tabular-nums">
                    {track.playCount || '—'}
                  </div>
                )}

                {/* Rating */}
                {columns.rating && (
                  <div
                    className="flex items-center gap-0.5"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {[1, 2, 3, 4, 5].map((star) => {
                      const active = track.rating >= star * 20;
                      return (
                        <button
                          key={star}
                          onClick={async () => {
                            const nextR = track.rating === star * 20 ? 0 : star * 20;
                            const upd = await rateTrack(track, nextR);
                            updateTrackInQueue(upd);
                            usePlayerStore.getState().syncMiniSnapshot();
                          }}
                          className={`${
                            active ? 'opacity-100' : 'opacity-0 group-hover:opacity-45 hover:!opacity-100'
                          } transition-opacity`}
                        >
                          <Star
                            className={`w-3 h-3 ${
                              active ? 'fill-[var(--am-accent)] text-[var(--am-accent)]' : 'text-[var(--am-text-tertiary)]'
                            }`}
                          />
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Actions */}
                <div className="flex items-center justify-end">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onContextMenuTracks(e.clientX, e.clientY, [track]);
                    }}
                    className="opacity-0 group-hover:opacity-100 p-1 rounded-md hover:bg-[var(--am-bg-card-hover)]"
                  >
                    <MoreHorizontal className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

const SortCol: React.FC<{
  label: string;
  active: boolean;
  asc: boolean;
  right?: boolean;
  onClick: () => void;
}> = ({ label, active, asc, right, onClick }) => (
  <button
    onClick={onClick}
    className={`flex items-center gap-1 hover:text-[var(--am-text)] transition-colors ${
      right ? 'justify-end pr-3' : 'text-left'
    } ${active ? 'text-[var(--am-text)]' : ''}`}
  >
    <span>{label}</span>
    {active && (asc ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />)}
  </button>
);
