import React from 'react';
import { Play, Radio, Sparkles } from 'lucide-react';
import { useLibraryStore } from '../store/useLibraryStore';
import { usePlayerStore } from '../store/usePlayerStore';
import { Artwork } from '../components/Common/Artwork';

export const RadioView: React.FC = () => {
  const homeData = useLibraryStore((s) => s.homeData);
  const genres = useLibraryStore((s) => s.genres);
  const artists = useLibraryStore((s) => s.artists);
  const playNow = usePlayerStore((s) => s.playNow);

  const launchStation = async (seedType: string, seedValue: string) => {
    const list = await window.playerAPI.getRadioTracks(seedType, seedValue, 60);
    if (list.length > 0) {
      await playNow(list, 0, false);
    }
  };

  return (
    <div className="studio-scroll h-full overflow-y-auto px-7 py-6 space-y-8 pb-10">
      <div>
        <h1 className="text-[24px] font-bold tracking-tight">Stations</h1>
        <p className="text-[12px] text-[var(--am-text-secondary)]">
          Dynamic stations generated from your local library.
        </p>
      </div>

      {/* Featured Personal Station */}
      <div
        onClick={() => void launchStation('personal', '')}
        className="group p-5 rounded-2xl border border-[var(--am-border)] hover:border-[var(--am-border-strong)] bg-[var(--am-bg-card)] hover:bg-[var(--am-bg-card-hover)] shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] cursor-pointer flex items-center justify-between transition-colors"
      >
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-widest text-[var(--am-text-secondary)]">
            <Sparkles className="w-3 h-3" />
            Personal Station
          </div>
          <h2 className="text-xl font-bold">My Personal Mix</h2>
          <p className="text-xs text-[var(--am-text-secondary)]">
            Continuously blends favorites, heavy rotation, and deep cuts.
          </p>
        </div>
        <div className="w-11 h-11 rounded-full bg-[var(--am-accent)] text-[var(--am-accent-fg)] flex items-center justify-center shrink-0 shadow-lg group-hover:scale-105 transition-transform">
          <Play className="w-4 h-4 fill-current ml-0.5" />
        </div>
      </div>

      {/* Genre Stations */}
      {genres.length > 0 && (
        <section>
          <h2 className="text-[12px] font-semibold uppercase tracking-widest text-[var(--am-text-secondary)] mb-3.5">
            Genre Stations
          </h2>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-4">
            {genres
              .filter((g) => g.genre !== 'Unknown Genre')
              .map((g) => (
                <button
                  key={g.genre}
                  onClick={() => void launchStation('genre', g.genre)}
                  className="am-card group p-2.5 rounded-2xl border border-[var(--am-border)] hover:border-[var(--am-border-strong)] bg-[var(--am-bg-card)] hover:bg-[var(--am-bg-card-hover)] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] text-left"
                >
                  <div className="relative aspect-square rounded-xl overflow-hidden mb-2.5 border border-[var(--am-border)]">
                    <Artwork
                      artHash={g.artHash}
                      alt={g.genre}
                      className="w-full h-full group-hover:scale-[1.03] transition-transform duration-200"
                      rounded="rounded-xl"
                      dominantColor={g.dominantColors[0]}
                    />
                    <div className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-black/75 border border-white/15 text-[9.5px] font-mono uppercase text-white flex items-center gap-1">
                      <Radio className="w-2.5 h-2.5" />
                      Radio
                    </div>
                  </div>
                  <div className="px-0.5">
                    <div className="text-[12.5px] font-semibold truncate">{g.genre}</div>
                    <div className="text-[11px] font-mono text-[var(--am-text-tertiary)]">
                      {g.trackCount} tracks
                    </div>
                  </div>
                </button>
              ))}
          </div>
        </section>
      )}

      {/* Artist Stations */}
      {(homeData?.stationMixes.length || artists.length > 0) && (
        <section>
          <h2 className="text-[12px] font-semibold uppercase tracking-widest text-[var(--am-text-secondary)] mb-3.5">
            Artist Stations
          </h2>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-4">
            {artists.slice(0, 18).map((a) => (
              <button
                key={a.artist}
                onClick={() => void launchStation('artist', a.artist)}
                className="am-card group p-3 rounded-2xl border border-[var(--am-border)] hover:border-[var(--am-border-strong)] bg-[var(--am-bg-card)] hover:bg-[var(--am-bg-card-hover)] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] text-center"
              >
                <Artwork
                  artHash={a.artHash}
                  alt={a.artist}
                  className="w-24 h-24 mx-auto mb-2.5 border border-[var(--am-border)] shadow-md"
                  rounded="rounded-full"
                  dominantColor={a.dominantColors[0]}
                />
                <div className="text-[12.5px] font-semibold truncate">{a.artist}</div>
                <div className="text-[10.5px] font-mono text-[var(--am-text-tertiary)]">Artist Radio</div>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
