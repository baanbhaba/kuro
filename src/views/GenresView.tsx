import React, { useMemo } from 'react';
import { ArrowLeft, Play, Radio } from 'lucide-react';
import type { Track } from '../types/player';
import { useLibraryStore } from '../store/useLibraryStore';
import { usePlayerStore } from '../store/usePlayerStore';
import { Artwork } from '../components/Common/Artwork';
import { SongsView } from './SongsView';

interface GenresViewProps {
  selectedGenre?: string;
  onContextMenuTracks: (x: number, y: number, tracks: Track[]) => void;
}

export const GenresView: React.FC<GenresViewProps> = ({
  selectedGenre,
  onContextMenuTracks,
}) => {
  const genres = useLibraryStore((s) => s.genres);
  const tracks = useLibraryStore((s) => s.tracks);
  const navigate = useLibraryStore((s) => s.navigate);
  const playNow = usePlayerStore((s) => s.playNow);

  const genreTracks = useMemo(() => {
    if (!selectedGenre) return [];
    return tracks.filter(
      (t) => (t.genre.trim() || 'Unknown Genre').toLowerCase() === selectedGenre.toLowerCase()
    );
  }, [tracks, selectedGenre]);

  if (selectedGenre) {
    return (
      <div className="h-full flex flex-col">
        <div className="px-7 py-2.5 border-b border-[var(--am-border)] flex items-center gap-2">
          <button
            onClick={() => navigate({ type: 'genres' })}
            className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--am-text-secondary)] hover:text-[var(--am-text)]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            All Genres
          </button>
        </div>
        <div className="flex-1 min-h-0">
          <SongsView
            title={selectedGenre}
            tracksOverride={genreTracks}
            onContextMenuTracks={onContextMenuTracks}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="studio-scroll h-full overflow-y-auto px-7 py-5">
      <div className="mb-5">
        <h1 className="text-[24px] font-bold tracking-tight">Genres</h1>
        <p className="text-[11.5px] font-mono text-[var(--am-text-tertiary)]">
          {genres.length} genres
        </p>
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-4 pb-10">
        {genres.map((g) => (
          <div
            key={g.genre}
            onClick={() => navigate({ type: 'genres', selectedGenre: g.genre })}
            className="am-card group relative h-[136px] rounded-2xl overflow-hidden border border-[var(--am-border)] hover:border-[var(--am-border-strong)] bg-[var(--am-bg-card)] hover:bg-[var(--am-bg-card-hover)] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] cursor-pointer"
          >
            {g.artHash && (
              <div className="absolute right-0 top-0 bottom-0 w-1/2 opacity-35 group-hover:opacity-55 transition-opacity">
                <Artwork artHash={g.artHash} alt={g.genre} className="w-full h-full" rounded="rounded-none" />
              </div>
            )}
            <div className="relative z-10 h-full p-4 flex flex-col justify-between">
              <div>
                <div className="text-[16px] font-bold truncate">{g.genre}</div>
                <div className="text-[11px] font-mono text-[var(--am-text-secondary)]">
                  {g.trackCount} tracks · {g.albumCount} albums
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={async (e) => {
                    e.stopPropagation();
                    const list = await window.playerAPI.getRadioTracks('genre', g.genre, 50);
                    await playNow(list, 0, false);
                  }}
                  className="px-2.5 py-1 rounded-full bg-[var(--am-bg-elevated)] hover:bg-[var(--am-bg-card-hover)] border border-[var(--am-border)] text-[10.5px] font-semibold flex items-center gap-1"
                >
                  <Radio className="w-3 h-3" />
                  Station
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    const list = tracks.filter(
                      (t) => (t.genre.trim() || 'Unknown Genre').toLowerCase() === g.genre.toLowerCase()
                    );
                    void playNow(list, 0, true);
                  }}
                  className="w-7 h-7 rounded-full bg-[var(--am-accent)] text-[var(--am-accent-fg)] flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shadow"
                >
                  <Play className="w-3 h-3 fill-current ml-0.5" />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
