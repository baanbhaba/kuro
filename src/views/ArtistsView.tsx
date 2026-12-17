import React, { useEffect, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Play, Radio, Shuffle } from 'lucide-react';
import type { ArtistDetail, Track } from '../types/player';
import { useLibraryStore } from '../store/useLibraryStore';
import { usePlayerStore } from '../store/usePlayerStore';
import { formatDurationMs } from '../utils/format';
import { Artwork } from '../components/Common/Artwork';

interface ArtistsViewProps {
  initialArtist?: string;
  onContextMenuTracks: (x: number, y: number, tracks: Track[]) => void;
}

export const ArtistsView: React.FC<ArtistsViewProps> = ({
  initialArtist,
  onContextMenuTracks,
}) => {
  const artists = useLibraryStore((s) => s.artists);
  const allTracks = useLibraryStore((s) => s.tracks);
  const navigate = useLibraryStore((s) => s.navigate);
  const playNow = usePlayerStore((s) => s.playNow);

  const [selected, setSelected] = useState<string>(initialArtist || artists[0]?.artist || '');
  const [detail, setDetail] = useState<ArtistDetail | null>(null);
  const artistListRef = useRef<HTMLDivElement>(null);
  const artistVirtualizer = useVirtualizer({
    count: artists.length,
    getScrollElement: () => artistListRef.current,
    estimateSize: () => 56,
    overscan: 10,
  });

  useEffect(() => {
    if (initialArtist) setSelected(initialArtist);
  }, [initialArtist]);

  useEffect(() => {
    if (!selected && artists.length > 0) setSelected(artists[0].artist);
  }, [artists, selected]);

  useEffect(() => {
    if (!selected) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    void window.playerAPI.getArtistDetail(selected).then((d) => {
      if (!cancelled) setDetail(d);
    });
    return () => {
      cancelled = true;
    };
  }, [selected]);

  useEffect(() => {
    if (allTracks.length === 0) return;
    const byId = new Map(allTracks.map((t) => [t.id, t]));
    setDetail((prev) =>
      prev
        ? {
            ...prev,
            topSongs: prev.topSongs
              .map((t) => byId.get(t.id))
              .filter((t): t is Track => Boolean(t)),
          }
        : null
    );
  }, [allTracks]);

  return (
    <div className="h-full flex overflow-hidden">
      {/* Left Artist List */}
      <div
        ref={artistListRef}
        className="studio-scroll w-[250px] shrink-0 h-full overflow-y-auto border-r p-2"
        style={{ borderColor: 'var(--am-border)' }}
      >
        <div className="px-2.5 py-2 text-[10.5px] font-semibold text-[var(--am-text-tertiary)] uppercase tracking-widest">
          Artists ({artists.length})
        </div>
        <div style={{ height: `${artistVirtualizer.getTotalSize()}px`, position: 'relative' }}>
          {artistVirtualizer.getVirtualItems().map((vRow) => {
            const a = artists[vRow.index];
            const active = a.artist === selected;
            return (
              <button
                key={a.artist}
                onClick={() => setSelected(a.artist)}
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: '100%',
                  height: `${vRow.size}px`,
                  transform: `translateY(${vRow.start}px)`,
                }}
                className={`px-2.5 py-2 rounded-xl flex items-center gap-3 text-left transition-colors ${
                  active
                    ? 'bg-[var(--am-accent)] text-[var(--am-accent-fg)]'
                    : 'hover:bg-[var(--am-row-hover)]'
                }`}
              >
                <Artwork
                  artHash={a.artHash}
                  alt={a.artist}
                  className="w-8 h-8 border border-[var(--am-border)]"
                  rounded="rounded-full"
                  dominantColor={a.dominantColors[0]}
                />
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-semibold truncate">{a.artist}</div>
                  <div
                    className={`text-[11px] truncate ${
                      active ? 'opacity-80' : 'text-[var(--am-text-tertiary)]'
                    }`}
                  >
                    {a.albumCount} albums • {a.trackCount} songs
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right Artist Detail */}
      <div className="studio-scroll flex-1 h-full overflow-y-auto px-7 py-6">
        {detail ? (
          <div className="space-y-8 pb-10">
            {/* Hero */}
            <div className="flex items-center gap-6 pb-6 border-b border-[var(--am-border)]">
              <Artwork
                artHash={detail.artHash}
                alt={detail.artist}
                size="full"
                className="w-30 h-30 border border-[var(--am-border)] shadow-xl"
                rounded="rounded-full"
                dominantColor={detail.dominantColors[0]}
              />
              <div>
                <h1 className="text-[28px] font-bold tracking-tight mb-3">{detail.artist}</h1>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => void playNow(detail.topSongs, 0, false)}
                    className="px-5 py-2 rounded-xl bg-[var(--am-accent)] hover:bg-[var(--am-accent-hover)] text-[var(--am-accent-fg)] text-[12.5px] font-semibold flex items-center gap-1.5 shadow-sm"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    Play
                  </button>
                  <button
                    onClick={() =>
                      void playNow(
                        detail.topSongs,
                        detail.topSongs.length > 0
                          ? Math.floor(Math.random() * detail.topSongs.length)
                          : 0,
                        true
                      )
                    }
                    className="px-4 py-2 rounded-xl bg-[var(--am-bg-card)] hover:bg-[var(--am-bg-card-hover)] border border-[var(--am-border)] text-[12.5px] font-semibold flex items-center gap-1.5"
                  >
                    <Shuffle className="w-3.5 h-3.5 text-[var(--am-accent)]" />
                    Shuffle
                  </button>
                  <button
                    onClick={async () => {
                      const radio = await window.playerAPI.getRadioTracks('artist', detail.artist, 40);
                      await playNow(radio, 0, false);
                    }}
                    className="px-4 py-2 rounded-xl bg-[var(--am-bg-card)] hover:bg-[var(--am-bg-card-hover)] border border-[var(--am-border)] text-[12.5px] font-semibold flex items-center gap-1.5"
                  >
                    <Radio className="w-3.5 h-3.5 text-[var(--am-accent)]" />
                    Station
                  </button>
                </div>
              </div>
            </div>

            {/* Top Songs */}
            {detail.topSongs.length > 0 && (
              <section>
                <h2 className="text-[12px] font-semibold uppercase tracking-widest text-[var(--am-text-secondary)] mb-3">
                  Top Tracks
                </h2>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-2">
                  {detail.topSongs.slice(0, 10).map((t, idx) => (
                    <div
                      key={t.id}
                      onDoubleClick={() => void playNow(detail.topSongs, idx, false)}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        onContextMenuTracks(e.clientX, e.clientY, [t]);
                      }}
                      className="group flex items-center justify-between gap-3 p-2 rounded-xl border border-transparent hover:border-[var(--am-border)] hover:bg-[var(--am-row-hover)] transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Artwork
                          artHash={t.artHash}
                          alt={t.album}
                          className="w-10 h-10 border border-[var(--am-border)]"
                          rounded="rounded-lg"
                          dominantColor={t.dominantColors[0]}
                        />
                        <div className="min-w-0">
                          <div className="text-[12.5px] font-semibold truncate">{t.title}</div>
                          <div className="text-[11px] text-[var(--am-text-secondary)] truncate">
                            {t.album}
                          </div>
                        </div>
                      </div>
                      <span className="text-[11px] font-mono text-[var(--am-text-tertiary)] tabular-nums pr-1">
                        {formatDurationMs(t.durationMs)}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Albums */}
            {detail.albums.length > 0 && (
              <section>
                <h2 className="text-[12px] font-semibold uppercase tracking-widest text-[var(--am-text-secondary)] mb-3">
                  Albums
                </h2>
                <div className="grid grid-cols-[repeat(auto-fill,minmax(168px,1fr))] gap-4">
                  {detail.albums.map((al) => (
                    <div
                      key={`${al.album}__${al.albumArtist}`}
                      className="am-card group cursor-pointer rounded-2xl p-2.5 border border-[var(--am-border)] hover:border-[var(--am-border-strong)] bg-[var(--am-bg-card)] hover:bg-[var(--am-bg-card-hover)] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]"
                      onClick={() =>
                        navigate({ type: 'albumDetail', album: al.album, albumArtist: al.albumArtist })
                      }
                    >
                      <div className="relative aspect-square rounded-xl overflow-hidden mb-2.5 border border-[var(--am-border)]">
                        <Artwork
                          artHash={al.artHash}
                          alt={al.album}
                          className="w-full h-full group-hover:scale-[1.03] transition-transform duration-200"
                          rounded="rounded-xl"
                          dominantColor={al.dominantColors[0]}
                        />
                      </div>
                      <div className="px-0.5">
                        <div className="text-[12.5px] font-semibold truncate">{al.album}</div>
                        <div className="text-[11px] font-mono text-[var(--am-text-secondary)]">
                          {al.year || ''}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Appears On */}
            {detail.appearsOn.length > 0 && (
              <section>
                <h2 className="text-[12px] font-semibold uppercase tracking-widest text-[var(--am-text-secondary)] mb-3">
                  Appears On
                </h2>
                <div className="grid grid-cols-[repeat(auto-fill,minmax(168px,1fr))] gap-4">
                  {detail.appearsOn.map((al) => (
                    <div
                      key={`${al.album}__${al.albumArtist}`}
                      className="am-card group cursor-pointer rounded-2xl p-2.5 border border-[var(--am-border)] hover:border-[var(--am-border-strong)] bg-[var(--am-bg-card)] hover:bg-[var(--am-bg-card-hover)] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]"
                      onClick={() =>
                        navigate({ type: 'albumDetail', album: al.album, albumArtist: al.albumArtist })
                      }
                    >
                      <Artwork
                        artHash={al.artHash}
                        alt={al.album}
                        className="w-full aspect-square mb-2.5 border border-[var(--am-border)]"
                        rounded="rounded-xl"
                        dominantColor={al.dominantColors[0]}
                      />
                      <div className="px-0.5">
                        <div className="text-[12.5px] font-semibold truncate">{al.album}</div>
                        <div className="text-[11px] text-[var(--am-text-secondary)] truncate">
                          {al.albumArtist}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        ) : (
          <div className="h-full flex items-center justify-center text-[var(--am-text-tertiary)] text-sm">
            Select an artist to view their discography
          </div>
        )}
      </div>
    </div>
  );
};
