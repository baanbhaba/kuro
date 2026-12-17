import React, { useEffect, useState } from 'react';
import {
  Heart,
  ListMusic,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import type { MiniPlayerSyncSnapshot } from './types/player';
import { artUrl, formatTimeSec } from './utils/format';
import { Artwork } from './components/Common/Artwork';

export const MiniPlayerApp: React.FC = () => {
  const [snap, setSnap] = useState<MiniPlayerSyncSnapshot>({
    currentTrack: null,
    playing: false,
    paused: false,
    positionSec: 0,
    durationSec: 0,
    shuffle: false,
    repeat: 'off',
    upNext: [],
  });
  const [expanded, setExpanded] = useState(false);
  const [seeking, setSeeking] = useState<number | null>(null);

  useEffect(() => {
    const apply = (resolved: 'dark' | 'light') => {
      document.documentElement.setAttribute('data-theme', resolved);
    };
    void window.playerAPI?.getResolvedTheme?.().then(apply).catch(() => {});
    const unsubTheme = window.playerAPI?.onThemeUpdated?.(apply);

    const unsub = window.playerAPI.onMiniSyncState((nextSnap) => {
      setSnap(nextSnap);
    });
    window.playerAPI.requestMiniState();
    return () => {
      unsub();
      unsubTheme?.();
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT') return;
      if (e.code === 'Space') {
        e.preventDefault();
        window.playerAPI.sendMiniCommand('playPause');
      } else if (e.key === 'Escape') {
        void window.playerAPI.toggleMiniPlayer();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const toggleExpanded = () => {
    const next = !expanded;
    setExpanded(next);
    window.playerAPI.resizeMiniPlayer(next);
  };

  const track = snap.currentTrack;
  const bgArt = track ? artUrl(track.artHash, 'thumb') : '';
  const isPlaying = snap.playing && !snap.paused;
  const effDur = snap.durationSec > 0 ? snap.durationSec : track ? track.durationMs / 1000 : 0;
  const displayPos = seeking !== null ? seeking : snap.positionSec;
  const pct = effDur > 0 ? Math.min(100, (displayPos / effDur) * 100) : 0;
  const commitSeek = () => {
    if (seeking !== null) {
      window.playerAPI.sendMiniCommand('seek', seeking);
      setSeeking(null);
    }
  };

  return (
    <div
      className="relative h-screen w-screen flex flex-col overflow-hidden text-[var(--am-text)] select-none bg-[var(--am-bg)]"
    >
      {snap.dynamicTint !== false && bgArt && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <img
            src={bgArt}
            alt=""
            className="w-full h-full object-cover scale-125 blur-[50px] saturate-150 opacity-20"
          />
          <div className="absolute inset-0" style={{ background: 'var(--am-main)' }} />
        </div>
      )}
      <div className="relative z-10 h-full w-full flex flex-col overflow-hidden">
      {/* Compact Header / Main Bar */}
      <div className="h-[112px] shrink-0 p-3 flex items-center gap-3 drag-region relative">
        <div className="relative group shrink-0 no-drag rounded-xl overflow-hidden border border-white/15 shadow-lg">
          <Artwork
            artHash={track?.artHash ?? ''}
            alt={track?.album ?? 'Music'}
            className="w-[86px] h-[86px]"
            rounded="rounded-xl"
            dominantColor={track?.dominantColors[0]}
          />
          <button
            onClick={() => window.playerAPI.sendMiniCommand('playPause')}
            className="absolute inset-0 bg-black/55 opacity-0 group-hover:opacity-100 rounded-xl flex items-center justify-center transition-opacity"
          >
            {isPlaying ? (
              <Pause className="w-7 h-7 fill-current" />
            ) : (
              <Play className="w-7 h-7 fill-current ml-0.5" />
            )}
          </button>
        </div>

        <div className="flex-1 min-w-0 flex flex-col justify-between h-[84px] no-drag">
          <div className="flex items-start justify-between gap-1">
            <div className="min-w-0">
              <div className="text-[13px] font-bold truncate">
                {track ? track.title : 'Not Playing'}
              </div>
              <div className="text-[11px] text-white/65 truncate">
                {track ? `${track.artist} — ${track.album}` : 'Select a song in Music'}
              </div>
            </div>
            <button
              onClick={() => void window.playerAPI.toggleMiniPlayer()}
              className="p-1 rounded hover:bg-white/10 text-white/60 hover:text-white"
              title="Close MiniPlayer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Transport Row */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <button
                onClick={() => window.playerAPI.sendMiniCommand('toggleShuffle')}
                className={snap.shuffle ? 'text-white' : 'text-white/45 hover:text-white'}
              >
                <Shuffle className="w-3 h-3" />
              </button>
              <button
                onClick={() => window.playerAPI.sendMiniCommand('previous')}
                className="hover:opacity-75"
              >
                <SkipBack className="w-3.5 h-3.5 fill-current" />
              </button>
              <button
                onClick={() => window.playerAPI.sendMiniCommand('playPause')}
                className="hover:opacity-75"
              >
                {isPlaying ? (
                  <Pause className="w-4 h-4 fill-current" />
                ) : (
                  <Play className="w-4 h-4 fill-current" />
                )}
              </button>
              <button
                onClick={() => window.playerAPI.sendMiniCommand('next')}
                className="hover:opacity-75"
              >
                <SkipForward className="w-3.5 h-3.5 fill-current" />
              </button>
              <button
                onClick={() => window.playerAPI.sendMiniCommand('cycleRepeat')}
                className={snap.repeat !== 'off' ? 'text-white' : 'text-white/45 hover:text-white'}
              >
                {snap.repeat === 'one' ? <Repeat1 className="w-3 h-3" /> : <Repeat className="w-3 h-3" />}
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              {track && (
                <button
                  onClick={() => window.playerAPI.sendMiniCommand('toggleLove')}
                  className="p-1"
                >
                  <Heart
                    className={`w-3.5 h-3.5 ${
                      track.loved ? 'fill-white text-white' : 'text-white/45 hover:text-white'
                    }`}
                  />
                </button>
              )}
              <button
                onClick={toggleExpanded}
                title="Toggle Up Next"
                className={`p-1 rounded ${
                  expanded ? 'bg-white/20 text-white' : 'text-white/55 hover:text-white'
                }`}
              >
                <ListMusic className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Scrub Bar */}
          <div className="flex items-center gap-1.5">
            <span className="text-[9px] tabular-nums text-white/50">
              {formatTimeSec(displayPos)}
            </span>
            <input
              type="range"
              min={0}
              max={Math.max(1, effDur)}
              step={0.5}
              value={displayPos}
              onChange={(e) => setSeeking(Number(e.target.value))}
              onMouseUp={commitSeek}
              onTouchEnd={commitSeek}
              onKeyUp={commitSeek}
              onBlur={commitSeek}
              className="am-slider flex-1 h-1"
              style={{
                background: `linear-gradient(to right, #f4f4f5 ${pct}%, rgba(255,255,255,0.2) ${pct}%)`,
                borderRadius: 999,
              }}
            />
            <span className="text-[9px] tabular-nums text-white/50">
              -{formatTimeSec(Math.max(0, effDur - displayPos))}
            </span>
          </div>
        </div>
      </div>

      {/* Expanded Mini Queue */}
      {expanded && (
        <div className="flex-1 overflow-y-auto border-t border-white/10 px-3 py-2 space-y-1">
          <div className="flex items-center justify-between gap-2 px-1 pb-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-white/45">
              Playing Next
            </span>
            <div className="flex items-center gap-1.5 w-24">
              <Volume2 className="w-3 h-3 text-white/50 shrink-0" />
              <input
                type="range"
                min={0}
                max={100}
                value={snap.muted ? 0 : Math.round(snap.volume ?? 85)}
                onChange={(e) => window.playerAPI.sendMiniCommand('setVolume', Number(e.target.value))}
                className="am-slider flex-1 h-1"
                style={{
                  background: `linear-gradient(to right, #fff ${snap.muted ? 0 : snap.volume ?? 85}%, rgba(255,255,255,0.22) ${snap.muted ? 0 : snap.volume ?? 85}%)`,
                  borderRadius: 999,
                }}
              />
            </div>
          </div>
          {snap.upNext.length === 0 ? (
            <div className="py-8 text-center text-xs text-white/45">No upcoming tracks</div>
          ) : (
            snap.upNext.map((t, i) => (
              <div
                key={`${t.id}-${i}`}
                onDoubleClick={() => window.playerAPI.sendMiniCommand('playUpNextIndex', i)}
                className="group flex items-center gap-2.5 px-1.5 py-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <button
                  onClick={() => window.playerAPI.sendMiniCommand('playUpNextIndex', i)}
                  title="Play Track"
                  className="relative shrink-0 rounded-md overflow-hidden"
                >
                  <Artwork artHash={t.artHash} alt={t.album} className="w-8 h-8" rounded="rounded-md" />
                  <span className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                    <Play className="w-3 h-3 fill-current text-white" />
                  </span>
                </button>
                <div className="min-w-0 flex-1">
                  <div className="text-[12px] font-medium truncate">{t.title}</div>
                  <div className="text-[10.5px] text-white/55 truncate">{t.artist}</div>
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    window.playerAPI.sendMiniCommand('removeUpNextIndex', i);
                  }}
                  title="Remove from Queue"
                  className="opacity-0 group-hover:opacity-100 p-1 text-white/45 hover:text-red-400"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))
          )}
        </div>
      )}
      </div>
    </div>
  );
};
