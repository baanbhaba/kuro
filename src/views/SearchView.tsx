import React, { useMemo } from 'react';
import { Play } from 'lucide-react';
import type { Track } from '../types/player';
import { useLibraryStore } from '../store/useLibraryStore';
import { usePlayerStore } from '../store/usePlayerStore';
import { Artwork } from '../components/Common/Artwork';
import { formatDurationMs } from '../utils/format';

export const SearchView: React.FC<{
  query: string;
  onContextMenuTracks: (x: number, y: number, tracks: Track[]) => void;
}> = ({ query, onContextMenuTracks }) => {
  const tracks = useLibraryStore((s) => s.tracks);
  const albums = useLibraryStore((s) => s.albums);
  const artists = useLibraryStore((s) => s.artists);
  const navigate = useLibraryStore((s) => s.navigate);
  const playNow = usePlayerStore((s) => s.playNow);

  const q = query.trim().toLowerCase();

  const matchedTracks = useMemo(
    () =>
      tracks.filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          t.artist.toLowerCase().includes(q) ||
          t.album.toLowerCase().includes(q) ||
          t.genre.toLowerCase().includes(q) ||
          t.composer.toLowerCase().includes(q)
      ),
    [tracks, q]
  );

  const matchedAlbums = useMemo(
    () =>
      albums.filter(
        (a) => a.album.toLowerCase().includes(q) || a.albumArtist.toLowerCase().includes(q)
      ),
    [albums, q]
  );

  const matchedArtists = useMemo(
    () => artists.filter((a) => a.artist.toLowerCase().includes(q)),
    [artists, q]
  );

  return (
    <div className="studio-scroll h-full overflow-y-auto px-7 py-6 space-y-8 pb-12">
      <div>
        <h1 className="text-[24px] font-bold tracking-tight">
          Search Results for “{query}”
        </h1>
        <p className="text-[11.5px] font-mono text-[var(--am-text-tertiary)]">
          {matchedTracks.length} tracks · {matchedAlbums.length} albums · {matchedArtists.length} artists
        </p>
      </div>

      {matchedArtists.length > 0 && (
        <section>
          <h2 className="text-[12px] font-semibold uppercase tracking-widest text-[var(--am-text-secondary)] mb-3">
            Artists
          </h2>
          <div className="flex flex-wrap gap-3.5">
            {matchedArtists.slice(0, 10).map((a) => (
              <button
                key={a.artist}
                onClick={() => navigate({ type: 'artists', selectedArtist: a.artist })}
                className="am-card w-32 p-3 rounded-2xl border border-[var(--am-border)] hover:border-[var(--am-border-strong)] bg-[var(--am-bg-card)] hover:bg-[var(--am-bg-card-hover)] text-center"
              >
                <Artwork
                  artHash={a.artHash}
                  alt={a.artist}
                  className="w-20 h-20 mx-auto mb-2 border border-[var(--am-border)]"
                  rounded="rounded-full"
                />
                <div className="text-[12px] font-semibold truncate">{a.artist}</div>
              </button>
            ))}
          </div>
        </section>
      )}

      {matchedAlbums.length > 0 && (
        <section>
          <h2 className="text-[12px] font-semibold uppercase tracking-widest text-[var(--am-text-secondary)] mb-3">
            Albums
          </h2>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(164px,1fr))] gap-4">
            {matchedAlbums.slice(0, 12).map((al) => (
              <button
                key={`${al.album}__${al.albumArtist}`}
                onClick={() =>
                  navigate({ type: 'albumDetail', album: al.album, albumArtist: al.albumArtist })
                }
                className="am-card text-left group p-2.5 rounded-2xl border border-[var(--am-border)] hover:border-[var(--am-border-strong)] bg-[var(--am-bg-card)] hover:bg-[var(--am-bg-card-hover)]"
              >
                <Artwork
                  artHash={al.artHash}
                  alt={al.album}
                  className="w-full aspect-square mb-2 border border-[var(--am-border)]"
                  rounded="rounded-xl"
                />
                <div className="px-0.5">
                  <div className="text-[12.5px] font-semibold truncate">{al.album}</div>
                  <div className="text-[11px] text-[var(--am-text-secondary)] truncate">
                    {al.albumArtist}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {matchedTracks.length > 0 && (
        <section>
          <h2 className="text-[12px] font-semibold uppercase tracking-widest text-[var(--am-text-secondary)] mb-3">
            Tracks
          </h2>
          <div className="rounded-2xl border border-[var(--am-border)] bg-[var(--am-bg-card)] divide-y divide-[var(--am-border)] overflow-hidden">
            {matchedTracks.slice(0, 80).map((t, idx) => (
              <div
                key={t.id}
                onDoubleClick={() => void playNow(matchedTracks, idx, false)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  onContextMenuTracks(e.clientX, e.clientY, [t]);
                }}
                className="group flex items-center justify-between px-3.5 py-2 hover:bg-[var(--am-row-hover)] cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="relative shrink-0 rounded-lg overflow-hidden border border-[var(--am-border)]">
                    <Artwork artHash={t.artHash} alt={t.album} className="w-9 h-9" rounded="rounded-lg" />
                    <button
                      onClick={() => void playNow(matchedTracks, idx, false)}
                      className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center"
                    >
                      <Play className="w-3.5 h-3.5 text-white fill-current" />
                    </button>
                  </div>
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-medium truncate">{t.title}</div>
                    <div className="text-[11px] text-[var(--am-text-secondary)] truncate">
                      {t.artist} — {t.album}
                    </div>
                  </div>
                </div>
                <span className="text-[11px] font-mono text-[var(--am-text-tertiary)] tabular-nums">
                  {formatDurationMs(t.durationMs)}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
