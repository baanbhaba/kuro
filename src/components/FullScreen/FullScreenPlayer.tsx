import React, { useState } from 'react';
import {
  ChevronDown,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import { usePlayerStore } from '../../store/usePlayerStore';
import { useQueueStore } from '../../store/useQueueStore';
import { useSettingsStore } from '../../store/useSettingsStore';
import { artUrl, formatTimeSec } from '../../utils/format';
import { Artwork } from '../Common/Artwork';
import { LyricsDrawer } from '../Drawers/LyricsDrawer';

export const FullScreenPlayer: React.FC = () => {
  const fullScreenOpen = useSettingsStore((s) => s.fullScreenOpen);
  const dynamicTint = useSettingsStore((s) => s.dynamicTint);
  const setFullScreenOpen = useSettingsStore((s) => s.setFullScreenOpen);

  const currentTrack = useQueueStore((s) => s.currentTrack);
  const shuffle = useQueueStore((s) => s.shuffle);
  const repeat = useQueueStore((s) => s.repeat);
  const toggleShuffle = useQueueStore((s) => s.toggleShuffle);
  const cycleRepeat = useQueueStore((s) => s.cycleRepeat);

  const playing = usePlayerStore((s) => s.playing);
  const paused = usePlayerStore((s) => s.paused);
  const positionSec = usePlayerStore((s) => s.positionSec);
  const durationSec = usePlayerStore((s) => s.durationSec);
  const togglePlayPause = usePlayerStore((s) => s.togglePlayPause);
  const nextTrack = usePlayerStore((s) => s.nextTrack);
  const prevTrack = usePlayerStore((s) => s.prevTrack);
  const seek = usePlayerStore((s) => s.seek);

  const [seeking, setSeeking] = useState<number | null>(null);

  if (!fullScreenOpen) return null;

  const c1 = dynamicTint ? (currentTrack?.dominantColors[0] ?? '#52525b') : '#27272a';
  const c2 = dynamicTint ? (currentTrack?.dominantColors[1] ?? '#27272a') : '#18181b';
  const bgArt = currentTrack ? artUrl(currentTrack.artHash, 'thumb') : '';
  const isPlayingActive = playing && !paused;
  const effDur = durationSec > 0 ? durationSec : currentTrack ? currentTrack.durationMs / 1000 : 0;
  const displayPos = seeking !== null ? seeking : positionSec;
  const pct = effDur > 0 ? Math.min(100, (displayPos / effDur) * 100) : 0;

  return (
    <div
      className="no-drag am-fullscreen-in fixed inset-0 z-[100] bg-[#08080a] text-white flex flex-col overflow-hidden"
      style={{
        backgroundImage: `radial-gradient(circle at 22% 32%, ${c1}2e 0%, transparent 55%), radial-gradient(circle at 78% 72%, ${c2}22 0%, transparent 55%)`,
      }}
    >
      {/* Blurred Ambient Artwork Backdrop */}
      {dynamicTint && bgArt && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <img
            src={bgArt}
            alt=""
            className="w-full h-full object-cover scale-125 blur-[90px] saturate-150 opacity-30"
          />
          <div className="absolute inset-0 bg-black/45" />
        </div>
      )}

      {/* Top Controls */}
      <div className="no-drag relative z-20 px-8 pt-5 pb-2 flex items-center justify-between">
        <button
          type="button"
          onClick={() => setFullScreenOpen(false)}
          className="no-drag am-press p-2 rounded-full bg-white/10 hover:bg-white/20 backdrop-blur-xl text-white/85 hover:text-white cursor-pointer transition-colors"
          title="Exit Full Screen (Esc)"
        >
          <ChevronDown className="w-4 h-4" />
        </button>
      </div>

      {/* Main Split Content */}
      <div className="relative z-10 flex-1 min-h-0 px-10 pb-10 grid grid-cols-1 lg:grid-cols-2 gap-10 items-center">
        {/* Left: Cover Art & Transport */}
        <div className="flex flex-col items-center justify-center max-w-[440px] mx-auto w-full">
          <Artwork
            artHash={currentTrack?.artHash ?? ''}
            alt={currentTrack?.album ?? 'Music'}
            size="full"
            className={`w-[300px] h-[300px] sm:w-[350px] sm:h-[350px] border border-white/15 shadow-[0_28px_80px_rgba(0,0,0,0.65)] transition-transform duration-300 ${
              isPlayingActive ? 'scale-100' : 'scale-[0.96]'
            }`}
            rounded="rounded-2xl"
            dominantColor={c1}
          />

          <div className="w-full mt-7 text-left">
            <div className="text-2xl font-bold truncate">
              {currentTrack ? currentTrack.title : 'Not Playing'}
            </div>
            <div className="text-base text-white/70 truncate mt-0.5">
              {currentTrack
                ? `${currentTrack.artist} — ${currentTrack.album}`
                : 'Select a track from your library'}
            </div>
          </div>

          {/* Scrub Bar */}
          <div className="w-full mt-5">
            <input
              type="range"
              min={0}
              max={Math.max(1, effDur)}
              step={0.25}
              value={displayPos}
              onChange={(e) => setSeeking(Number(e.target.value))}
              onMouseUp={() => {
                if (seeking !== null) {
                  void seek(seeking);
                  setSeeking(null);
                }
              }}
              onTouchEnd={() => {
                if (seeking !== null) {
                  void seek(seeking);
                  setSeeking(null);
                }
              }}
              onKeyUp={() => {
                if (seeking !== null) {
                  void seek(seeking);
                  setSeeking(null);
                }
              }}
              onBlur={() => {
                if (seeking !== null) {
                  void seek(seeking);
                  setSeeking(null);
                }
              }}
              className="am-slider w-full h-1.5"
              style={{
                background: `linear-gradient(to right, #f4f4f5 ${pct}%, rgba(255,255,255,0.2) ${pct}%)`,
                borderRadius: 999,
              }}
            />
            <div className="flex justify-between text-[11px] font-mono tabular-nums text-white/55 mt-1.5">
              <span>{formatTimeSec(displayPos)}</span>
              <span>-{formatTimeSec(Math.max(0, effDur - displayPos))}</span>
            </div>
          </div>

          {/* Transport */}
          <div className="mt-5 flex items-center justify-center gap-7">
            <button
              onClick={toggleShuffle}
              className={`am-press ${shuffle ? 'text-white' : 'text-white/45 hover:text-white'}`}
            >
              <Shuffle className="w-4 h-4" />
            </button>
            <button onClick={() => void prevTrack()} className="am-press hover:opacity-75">
              <SkipBack className="w-6 h-6 fill-current" />
            </button>
            <button
              onClick={() => void togglePlayPause()}
              className="am-press w-14 h-14 rounded-full bg-white hover:bg-zinc-200 text-black flex items-center justify-center shadow-2xl"
            >
              {isPlayingActive ? (
                <Pause className="w-6 h-6 fill-current" />
              ) : (
                <Play className="w-6 h-6 fill-current ml-0.5" />
              )}
            </button>
            <button onClick={() => void nextTrack(true)} className="am-press hover:opacity-75">
              <SkipForward className="w-6 h-6 fill-current" />
            </button>
            <button
              onClick={cycleRepeat}
              className={`am-press ${repeat !== 'off' ? 'text-white' : 'text-white/45 hover:text-white'}`}
            >
              {repeat === 'one' ? <Repeat1 className="w-4 h-4" /> : <Repeat className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Right: Synced Lyrics */}
        <div className="h-full min-h-[320px] flex flex-col overflow-hidden">
          <LyricsDrawer embedded stage />
        </div>
      </div>
    </div>
  );
};
