import React, { useMemo } from 'react';
import type { Track } from '../types/player';

interface ColumnBrowserProps {
  tracks: Track[];
  selectedGenre: string;
  selectedArtist: string;
  selectedAlbum: string;
  onSelectGenre: (genre: string) => void;
  onSelectArtist: (artist: string) => void;
  onSelectAlbum: (album: string) => void;
}

export const ColumnBrowser: React.FC<ColumnBrowserProps> = ({
  tracks,
  selectedGenre,
  selectedArtist,
  selectedAlbum,
  onSelectGenre,
  onSelectArtist,
  onSelectAlbum,
}) => {
  const genres = useMemo(() => {
    const set = new Set<string>();
    for (const t of tracks) {
      if (t.genre.trim()) set.add(t.genre.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [tracks]);

  const artists = useMemo(() => {
    const set = new Set<string>();
    for (const t of tracks) {
      if (selectedGenre && t.genre.trim() !== selectedGenre) continue;
      set.add(t.albumArtist || t.artist);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [tracks, selectedGenre]);

  const albums = useMemo(() => {
    const set = new Set<string>();
    for (const t of tracks) {
      if (selectedGenre && t.genre.trim() !== selectedGenre) continue;
      const effArtist = t.albumArtist || t.artist;
      if (selectedArtist && effArtist !== selectedArtist) continue;
      set.add(t.album);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [tracks, selectedGenre, selectedArtist]);

  return (
    <div
      className="grid grid-cols-3 h-[196px] border-b shrink-0 text-[12px]"
      style={{
        borderColor: 'var(--am-border)',
        background: 'var(--am-bg-elevated)',
      }}
    >
      <Pane
        title={`Genres (${genres.length})`}
        items={genres}
        selected={selectedGenre}
        allLabel={`All (${genres.length} Genres)`}
        onSelect={onSelectGenre}
      />
      <Pane
        title={`Artists (${artists.length})`}
        items={artists}
        selected={selectedArtist}
        allLabel={`All (${artists.length} Artists)`}
        onSelect={onSelectArtist}
        bordered
      />
      <Pane
        title={`Albums (${albums.length})`}
        items={albums}
        selected={selectedAlbum}
        allLabel={`All (${albums.length} Albums)`}
        onSelect={onSelectAlbum}
        bordered
      />
    </div>
  );
};

const Pane: React.FC<{
  title: string;
  items: string[];
  selected: string;
  allLabel: string;
  onSelect: (val: string) => void;
  bordered?: boolean;
}> = ({ title, items, selected, allLabel, onSelect, bordered }) => (
  <div
    className={`flex flex-col h-full overflow-hidden ${bordered ? 'border-l' : ''}`}
    style={{ borderColor: 'var(--am-border)' }}
  >
    <div
      className="px-3 py-1.5 text-[11px] font-semibold text-[var(--am-text-secondary)] border-b shrink-0"
      style={{ borderColor: 'var(--am-border)' }}
    >
      {title}
    </div>
    <div className="flex-1 overflow-y-auto py-0.5">
      <button
        onClick={() => onSelect('')}
        className={`w-full px-3 py-1 text-left truncate transition-colors ${
          selected === ''
            ? 'bg-[var(--am-accent)] text-[var(--am-accent-fg)] font-medium'
            : 'hover:bg-[var(--am-row-hover)] text-[var(--am-text)]'
        }`}
      >
        {allLabel}
      </button>
      {items.map((item) => (
        <button
          key={item}
          onClick={() => onSelect(item)}
          className={`w-full px-3 py-1 text-left truncate transition-colors ${
            selected === item
              ? 'bg-[var(--am-accent)] text-[var(--am-accent-fg)] font-medium'
              : 'hover:bg-[var(--am-row-hover)] text-[var(--am-text)]'
          }`}
        >
          {item}
        </button>
      ))}
    </div>
  </div>
);
