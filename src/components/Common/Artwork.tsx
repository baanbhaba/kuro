import React from 'react';
import { Music2 } from 'lucide-react';
import { artUrl } from '../../utils/format';

interface ArtworkProps {
  artHash: string;
  alt: string;
  size?: 'thumb' | 'full';
  className?: string;
  rounded?: string;
  dominantColor?: string;
}

export const Artwork: React.FC<ArtworkProps> = React.memo(({
  artHash,
  alt,
  size = 'thumb',
  className = '',
  rounded = 'rounded-xl',
  dominantColor,
}) => {
  const url = artUrl(artHash, size);
  const bg = dominantColor || '#52525b';

  return (
    <div
      className={`relative overflow-hidden flex items-center justify-center shrink-0 select-none ${rounded} ${className}`}
      style={{
        background: url
          ? 'var(--am-bg-card)'
          : `linear-gradient(135deg, ${bg}33, var(--am-bg-card))`,
      }}
    >
      {url ? (
        <img
          src={url}
          alt={alt}
          loading="lazy"
          decoding="async"
          draggable={false}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
        />
      ) : (
        <Music2 className="w-[38%] h-[38%] text-[var(--am-text-tertiary)]" />
      )}
    </div>
  );
});
