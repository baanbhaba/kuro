import React, { useEffect, useMemo, useState } from 'react';
import { AudioLines, Heart, MoreHorizontal, Play, Shuffle } from 'lucide-react';
import type { Track } from '../types/player';
import { useLibraryStore } from '../store/useLibraryStore';
import { usePlayerStore } from '../store/usePlayerStore';
import { useQueueStore } from '../store/useQueueStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { formatDurationMs, formatTotalDuration, qualityBadgeForTrack } from '../utils/format';
import { Artwork } from '../components/Common/Artwork';

interface AlbumDetailViewProps {
  album: string;
  albumArtist: string;
  onContextMenuTracks: (x: number, y: number, tracks: Track[]) => void;
}

export const AlbumDetailView: React.FC<AlbumDetailViewProps> = ({
  album,
  albumArtist,
  onContextMenuTracks,
}) => {
  const [tracks, setTracks] = useState<Track[]>([]);
  const [fetchingArt, setFetchingArt] = useState(false);

  const allTracks = useLibraryStore((s) => s.tracks);
  const navigate = useLibraryStore((s) => s.navigate);
  const toggleLoveTrack = useLibraryStore((s) => s.toggleLoveTrack);
  const refreshAll = useLibraryStore((s) => s.refreshAll);
  const playNow = usePlayerStore((s) => s.playNow);
  const currentTrack = useQueueStore((s) => s.currentTrack);
  const updateTrackInQueue = useQueueStore((s) => s.updateTrackInQueue);
  const onlineEnrichment = useSettingsStore((s) => s.onlineEnrichment);

  useEffect(() => {
    let cancelled = false;
    void window.playerAPI.getAlbumTracks(album, albumArtist).then((list) => {
      if (!cancelled) setTracks(list);
    });
    return () => {
      cancelled = true;
    };
  }, [album, albumArtist]);

  useEffect(() => {
    if (allTracks.length === 0) return;
    const byId = new Map(allTracks.map((t) => [t.id, t]));
    setTracks((prev) =>
      prev.length === 0
        ? prev
        : prev.map((t) => byId.get(t.id)).filter((t): t is Track => Boolean(t))
    );
  }, [allTracks]);

  const discs = useMemo(() => {
    const map = new Map<number, Track[]>();
    for (const t of tracks) {
      const d = t.discNumber || 1;
      if (!map.has(d)) map.set(d, []);
      map.get(d)!.push(t);
    }
    return Array.from(map.entries()).sort((a, b) => a[0] - b[0]);
  }, [tracks]);

  const first = tracks[0];
  const totalMs = tracks.reduce((s, t) => s + t.durationMs, 0);
  const badge = first ? qualityBadgeForTrack(first) : null;
  const multiDisc = discs.length > 1;

  return (
    <div className="studio-scroll h-full overflow-y-auto px-7 py-6">
      {/* Hero Header */}
      <div className="flex flex-col md:flex-row gap-6 items-start md:items-end pb-6 mb-6 border-b border-[var(--am-border)]">
        <Artwork
          artHash={first?.artHash ?? ''}
          alt={album}
          size="full"
          className="w-[216px] h-[216px] border border-[var(--am-border)] shadow-xl"
          rounded="rounded-2xl"
          dominantColor={first?.dominantColors[0]}
        />

        <div className="flex-1 min-w-0 space-y-2">
          <h1 className="text-[28px] font-bold tracking-tight leading-tight">{album}</h1>
          <button
            onClick={() => navigate({ type: 'artists', selectedArtist: albumArtist })}
            className="text-[16px] font-semibold text-[var(--am-text)] hover:underline block"
          >
            {albumArtist}
          </button>

          <div className="flex flex-wrap items-center gap-2 text-[11.5px] font-mono text-[var(--am-text-secondary)]">
            {first?.genre && <span>{first.genre}</span>}
            {first?.year ? <span>· {first.year}</span> : null}
            <span>· {tracks.length} tracks · {formatTotalDuration(totalMs)}</span>
            {badge && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--am-bg-card)] border border-[var(--am-border)] text-[10px] font-semibold uppercase">
                <AudioLines className="w-3 h-3" />
                {badge.label}
              </span>
            )}
          </div>

          <div className="pt-2 flex flex-wrap items-center gap-2">
            <button
              onClick={() => void playNow(tracks, 0, false)}
              className="px-5 py-2 rounded-xl bg-[var(--am-accent)] hover:bg-[var(--am-accent-hover)] text-[var(--am-accent-fg)] text-[12.5px] font-semibold flex items-center gap-1.5 transition-colors shadow-sm"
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
              className="px-4 py-2 rounded-xl bg-[var(--am-bg-card)] hover:bg-[var(--am-bg-card-hover)] border border-[var(--am-border)] text-[12.5px] font-semibold flex items-center gap-1.5 transition-colors"
            >
              <Shuffle className="w-4 h-4 text-[var(--am-accent)]" />
              Shuffle
            </button>
            {onlineEnrichment && !first?.artHash && (
              <button
                disabled={fetchingArt}
                onClick={async () => {
                  setFetchingArt(true);
                  const ok = await window.playerAPI.fetchOnlineAlbumArt(album, albumArtist);
                  if (ok) {
                    const updated = await window.playerAPI.getAlbumTracks(album, albumArtist);
                    setTracks(updated);
                    await refreshAll();
                  }
                  setFetchingArt(false);
                }}
                className="px-4 py-2 rounded-xl bg-[var(--am-bg-card)] hover:bg-[var(--am-bg-card-hover)] border border-[var(--am-border)] text-[12px] font-medium"
              >
                {fetchingArt ? 'Fetching Art...' : 'Fetch Album Art'}
              </button>
            )}
            <button
              onClick={(e) => onContextMenuTracks(e.clientX, e.clientY, tracks)}
              className="p-2 rounded-xl bg-[var(--am-bg-card)] hover:bg-[var(--am-bg-card-hover)] border border-[var(--am-border)]"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Disc & Track List */}
      <div className="space-y-6 pb-12">
        {discs.map(([discNum, discTracks]) => (
          <div key={discNum}>
            {multiDisc && (
              <div className="text-[12px] font-semibold uppercase tracking-wider text-[var(--am-text-tertiary)] pb-2 mb-1 border-b border-[var(--am-border)]">
                Disc {discNum}
              </div>
            )}
            <div className="rounded-2xl border border-[var(--am-border)] bg-[var(--am-bg-card)] divide-y divide-[var(--am-border)] overflow-hidden">
              {discTracks.map((t) => {
                const globalIdx = tracks.findIndex((x) => x.id === t.id);
                const isCur = currentTrack?.id === t.id;
                return (
                  <div
                    key={t.id}
                    onDoubleClick={() => void playNow(tracks, globalIdx, false)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      onContextMenuTracks(e.clientX, e.clientY, [t]);
                    }}
                    className={`group flex items-center justify-between px-3.5 py-2.5 hover:bg-[var(--am-row-hover)] transition-colors ${
                      isCur ? 'bg-[var(--am-row-selected)]' : ''
                    }`}
                  >
                    <div className="flex items-center gap-4 min-w-0">
                      <span className="w-6 text-right text-[13px] tabular-nums text-[var(--am-text-tertiary)] group-hover:hidden">
                        {t.trackNumber || globalIdx + 1}
                      </span>
                      <button
                        onClick={() => void playNow(tracks, globalIdx, false)}
                        className="w-6 hidden group-hover:flex items-center justify-end text-[var(--am-accent)]"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                      </button>
                      <div className="min-w-0">
                        <div className={`text-[13.5px] font-medium truncate ${isCur ? 'text-[var(--am-accent)]' : ''}`}>
                          {t.title}
                        </div>
                        {t.artist !== albumArtist && (
                          <div className="text-[11.5px] text-[var(--am-text-secondary)] truncate">
                            {t.artist}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <button
                        onClick={async () => {
                          const upd = await toggleLoveTrack(t);
                          setTracks((prev) => prev.map((x) => (x.id === upd.id ? upd : x)));
                          updateTrackInQueue(upd);
                        }}
                        className={`${t.loved ? 'opacity-100' : 'opacity-0 group-hover:opacity-75'} transition-opacity`}
                      >
                        <Heart
                          className={`w-3.5 h-3.5 ${
                            t.loved ? 'fill-[var(--am-accent)] text-[var(--am-accent)]' : 'text-[var(--am-text-secondary)]'
                          }`}
                        />
                      </button>
                      <span className="text-[12.5px] tabular-nums text-[var(--am-text-secondary)] w-11 text-right">
                        {formatDurationMs(t.durationMs)}
                      </span>
                      <button
                        onClick={(e) => onContextMenuTracks(e.clientX, e.clientY, [t])}
                        className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-[var(--am-bg-card-hover)]"
                      >
                        <MoreHorizontal className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
