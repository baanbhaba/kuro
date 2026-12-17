import React from 'react';
import { Music2, Play, Radio, Shuffle } from 'lucide-react';
import type { Album, RadioMix, Track } from '../types/player';
import { useLibraryStore } from '../store/useLibraryStore';
import { usePlayerStore } from '../store/usePlayerStore';
import { Artwork } from '../components/Common/Artwork';

interface HomeViewProps {
  onContextMenuTracks: (x: number, y: number, tracks: Track[]) => void;
}

export const HomeView: React.FC<HomeViewProps> = ({ onContextMenuTracks }) => {
  const homeData = useLibraryStore((s) => s.homeData);
  const tracks = useLibraryStore((s) => s.tracks);
  const scanProgress = useLibraryStore((s) => s.scanProgress);
  const navigate = useLibraryStore((s) => s.navigate);
  const addAndScanFolder = useLibraryStore((s) => s.addAndScanFolder);
  const playNow = usePlayerStore((s) => s.playNow);

  if (!homeData || tracks.length === 0) {
    return (
      <div className="h-full flex flex-col items-center justify-center p-10 text-center">
        <div className="w-16 h-16 rounded-2xl border border-[var(--am-border-strong)] bg-[var(--am-bg-card)] text-[var(--am-accent)] flex items-center justify-center mb-5 shadow-lg">
          <Music2 className="w-8 h-8" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight mb-2">
          {scanProgress ? 'Scanning Library...' : 'Welcome to Music'}
        </h1>
        <p className="text-xs text-[var(--am-text-secondary)] max-w-md mb-6">
          {scanProgress
            ? `Indexed ${scanProgress.scannedFiles}${scanProgress.totalFiles ? ` of ${scanProgress.totalFiles}` : ''} files in ${scanProgress.folder}`
            : 'Point the player at your local music folders to build your library, stations, synced lyrics, and lossless playback.'}
        </p>
        {!scanProgress && (
          <button
            onClick={() => void addAndScanFolder()}
            className="px-5 py-2.5 rounded-xl bg-[var(--am-accent)] hover:bg-[var(--am-accent-hover)] text-[var(--am-accent-fg)] text-xs font-semibold transition-colors shadow-md"
          >
            Add Music Folder
          </button>
        )}
      </div>
    );
  }

  const playMix = async (mix: RadioMix) => {
    const stationTracks = await window.playerAPI.getRadioTracks(mix.seedType, mix.seedValue, 50);
    if (stationTracks.length > 0) {
      await playNow(stationTracks, 0, false);
    }
  };

  return (
    <div className="studio-scroll h-full overflow-y-auto px-7 py-6 space-y-8 pb-10">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-[24px] font-bold tracking-tight">Home</h1>
          <p className="text-[11.5px] font-mono text-[var(--am-text-tertiary)]">
            {tracks.length.toLocaleString()} indexed tracks
          </p>
        </div>
        <button
          onClick={() => void playNow(tracks, Math.floor(Math.random() * tracks.length), true)}
          className="px-4 py-1.5 rounded-xl bg-[var(--am-bg-card)] hover:bg-[var(--am-bg-card-hover)] border border-[var(--am-border)] hover:border-[var(--am-border-strong)] text-[12px] font-semibold flex items-center gap-1.5 transition-colors shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]"
        >
          <Shuffle className="w-3.5 h-3.5 text-[var(--am-accent)]" />
          Shuffle All
        </button>
      </div>

      {/* Stations */}
      {homeData.stationMixes.length > 0 && (
        <section>
          <SectionTitle title="Stations for You" />
          <div className="grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-4">
            {homeData.stationMixes.map((mix) => (
              <button
                key={mix.id}
                onClick={() => void playMix(mix)}
                className="am-card group text-left rounded-2xl p-2.5 border border-[var(--am-border)] hover:border-[var(--am-border-strong)] bg-[var(--am-bg-card)] hover:bg-[var(--am-bg-card-hover)] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]"
              >
                <div className="relative aspect-square rounded-xl overflow-hidden mb-2.5 border border-[var(--am-border)]">
                  <Artwork
                    artHash={mix.artHash}
                    alt={mix.title}
                    className="w-full h-full group-hover:scale-[1.03] transition-transform duration-200"
                    rounded="rounded-xl"
                    dominantColor={mix.dominantColors[0]}
                  />
                  <div className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-black/75 border border-white/15 text-[9.5px] font-mono uppercase tracking-wider text-white flex items-center gap-1">
                    <Radio className="w-2.5 h-2.5" />
                    Station
                  </div>
                  <div className="absolute bottom-2 right-2 w-8 h-8 rounded-full bg-[var(--am-accent)] text-[var(--am-accent-fg)] flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shadow-lg">
                    <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                  </div>
                </div>
                <div className="px-0.5">
                  <div className="text-[12.5px] font-semibold truncate">{mix.title}</div>
                  <div className="text-[11px] text-[var(--am-text-secondary)] truncate">{mix.subtitle}</div>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Heavy Rotation */}
      {homeData.heavyRotation.length > 0 && (
        <AlbumCarousel
          title="Heavy Rotation"
          albums={homeData.heavyRotation}
          onOpenAlbum={(al) =>
            navigate({ type: 'albumDetail', album: al.album, albumArtist: al.albumArtist })
          }
          onPlayAlbum={async (al) => {
            const list = await window.playerAPI.getAlbumTracks(al.album, al.albumArtist);
            await playNow(list, 0, false);
          }}
          onContextMenuAlbum={async (x, y, al) => {
            const list = await window.playerAPI.getAlbumTracks(al.album, al.albumArtist);
            onContextMenuTracks(x, y, list);
          }}
        />
      )}

      {/* Recently Played */}
      {homeData.recentlyPlayed.length > 0 && (
        <section>
          <SectionTitle title="Recently Played" />
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
            {homeData.recentlyPlayed.slice(0, 12).map((t, idx) => (
              <div
                key={t.id}
                onDoubleClick={() => void playNow(homeData.recentlyPlayed, idx, false)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  onContextMenuTracks(e.clientX, e.clientY, [t]);
                }}
                className="group flex items-center gap-3 p-2 rounded-xl border border-transparent hover:border-[var(--am-border)] hover:bg-[var(--am-bg-card-hover)] transition-colors cursor-pointer"
              >
                <div className="relative shrink-0 rounded-lg overflow-hidden border border-[var(--am-border)]">
                  <Artwork
                    artHash={t.artHash}
                    alt={t.album}
                    className="w-10 h-10"
                    rounded="rounded-lg"
                    dominantColor={t.dominantColors[0]}
                  />
                  <button
                    onClick={() => void playNow(homeData.recentlyPlayed, idx, false)}
                    className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity"
                  >
                    <Play className="w-3.5 h-3.5 text-white fill-current" />
                  </button>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[12.5px] font-semibold truncate">{t.title}</div>
                  <div className="text-[11px] text-[var(--am-text-secondary)] truncate">
                    {t.artist} — {t.album}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Recently Added */}
      {homeData.recentlyAdded.length > 0 && (
        <AlbumCarousel
          title="Recently Added"
          albums={homeData.recentlyAdded}
          onOpenAlbum={(al) =>
            navigate({ type: 'albumDetail', album: al.album, albumArtist: al.albumArtist })
          }
          onPlayAlbum={async (al) => {
            const list = await window.playerAPI.getAlbumTracks(al.album, al.albumArtist);
            await playNow(list, 0, false);
          }}
          onContextMenuAlbum={async (x, y, al) => {
            const list = await window.playerAPI.getAlbumTracks(al.album, al.albumArtist);
            onContextMenuTracks(x, y, list);
          }}
        />
      )}
    </div>
  );
};

const SectionTitle: React.FC<{ title: string }> = ({ title }) => (
  <h2 className="text-[12px] font-semibold uppercase tracking-widest text-[var(--am-text-secondary)] mb-3.5">
    {title}
  </h2>
);

const AlbumCarousel: React.FC<{
  title: string;
  albums: Album[];
  onOpenAlbum: (al: Album) => void;
  onPlayAlbum: (al: Album) => Promise<void>;
  onContextMenuAlbum: (x: number, y: number, al: Album) => Promise<void>;
}> = ({ title, albums, onOpenAlbum, onPlayAlbum, onContextMenuAlbum }) => (
  <section>
    <SectionTitle title={title} />
    <div className="grid grid-cols-[repeat(auto-fill,minmax(168px,1fr))] gap-4">
      {albums.map((al) => (
        <div
          key={`${al.album}__${al.albumArtist}`}
          className="am-card group cursor-pointer rounded-2xl p-2.5 border border-[var(--am-border)] hover:border-[var(--am-border-strong)] bg-[var(--am-bg-card)] hover:bg-[var(--am-bg-card-hover)] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]"
          onClick={() => onOpenAlbum(al)}
          onContextMenu={(e) => {
            e.preventDefault();
            void onContextMenuAlbum(e.clientX, e.clientY, al);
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
            <button
              onClick={(e) => {
                e.stopPropagation();
                void onPlayAlbum(al);
              }}
              className="absolute bottom-2 right-2 w-8 h-8 rounded-full bg-[var(--am-accent)] text-[var(--am-accent-fg)] flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shadow-lg"
            >
              <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
            </button>
          </div>
          <div className="px-0.5">
            <div className="text-[12.5px] font-semibold truncate">{al.album}</div>
            <div className="text-[11px] text-[var(--am-text-secondary)] truncate">{al.albumArtist}</div>
          </div>
        </div>
      ))}
    </div>
  </section>
);
