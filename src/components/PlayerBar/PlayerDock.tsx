import React, { useState } from 'react';
import {
  Disc3,
  Heart,
  ListMusic,
  Maximize2,
  MoreHorizontal,
  Pause,
  PictureInPicture2,
  Play,
  Quote,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Sliders,
  Volume1,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useLibraryStore } from '../../store/useLibraryStore';
import { usePlayerStore } from '../../store/usePlayerStore';
import { useQueueStore } from '../../store/useQueueStore';
import { useSettingsStore } from '../../store/useSettingsStore';
import { formatTimeSec, qualityBadgeForTrack } from '../../utils/format';
import { Artwork } from '../Common/Artwork';

interface PlayerDockProps {
  onOpenContextMenu: (x: number, y: number) => void;
}

export const PlayerDock: React.FC<PlayerDockProps> = ({ onOpenContextMenu }) => {
  const [seeking, setSeeking] = useState<number | null>(null);
  const [heartPopKey, setHeartPopKey] = useState(0);

  const navigate = useLibraryStore((s) => s.navigate);
  const toggleLoveTrack = useLibraryStore((s) => s.toggleLoveTrack);

  const currentTrack = useQueueStore((s) => s.currentTrack);
  const shuffle = useQueueStore((s) => s.shuffle);
  const repeat = useQueueStore((s) => s.repeat);
  const toggleShuffle = useQueueStore((s) => s.toggleShuffle);
  const cycleRepeat = useQueueStore((s) => s.cycleRepeat);
  const updateTrackInQueue = useQueueStore((s) => s.updateTrackInQueue);

  const playing = usePlayerStore((s) => s.playing);
  const paused = usePlayerStore((s) => s.paused);
  const positionSec = usePlayerStore((s) => s.positionSec);
  const durationSec = usePlayerStore((s) => s.durationSec);
  const volume = usePlayerStore((s) => s.volume);
  const muted = usePlayerStore((s) => s.muted);
  const eqEnabled = usePlayerStore((s) => s.eqEnabled);
  const togglePlayPause = usePlayerStore((s) => s.togglePlayPause);
  const nextTrack = usePlayerStore((s) => s.nextTrack);
  const prevTrack = usePlayerStore((s) => s.prevTrack);
  const seek = usePlayerStore((s) => s.seek);
  const setVolume = usePlayerStore((s) => s.setVolume);
  const toggleMute = usePlayerStore((s) => s.toggleMute);
  const syncNextPreload = usePlayerStore((s) => s.syncNextPreload);

  const studioPanelOpen = useSettingsStore((s) => s.studioPanelOpen);
  const studioTab = useSettingsStore((s) => s.studioTab);
  const eqModalOpen = useSettingsStore((s) => s.eqModalOpen);
  const toggleLyricsDrawer = useSettingsStore((s) => s.toggleLyricsDrawer);
  const toggleQueueDrawer = useSettingsStore((s) => s.toggleQueueDrawer);
  const setEqModalOpen = useSettingsStore((s) => s.setEqModalOpen);
  const setFullScreenOpen = useSettingsStore((s) => s.setFullScreenOpen);

  const isPlayingActive = playing && !paused;
  const effDur = durationSec > 0 ? durationSec : currentTrack ? currentTrack.durationMs / 1000 : 0;
  const displayPos = seeking !== null ? seeking : positionSec;
  const progressPct = effDur > 0 ? Math.min(100, (displayPos / effDur) * 100) : 0;
  const badge = currentTrack ? qualityBadgeForTrack(currentTrack) : null;

  const commitSeek = () => {
    if (seeking !== null) {
      void seek(seeking);
      setSeeking(null);
    }
  };

  const lyricsActive = studioPanelOpen && studioTab === 'lyrics';
  const queueActive = studioPanelOpen && studioTab === 'queue';

  return (
    <footer
      className="h-[72px] shrink-0 w-full border-t backdrop-blur-md transform-gpu flex items-stretch z-30 shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]"
      style={{
        background: 'var(--am-toolbar)',
        borderColor: 'var(--am-border)',
      }}
    >
      {/* Cell 1: Track Identity */}
      <div className="w-[300px] lg:w-[336px] shrink-0 px-4 flex items-center gap-3 min-w-0">
        {currentTrack ? (
          <>
            <button
              title="Full-Screen Player (Ctrl+Shift+F)"
              onClick={() => setFullScreenOpen(true)}
              className="am-press relative group shrink-0 rounded-lg overflow-hidden border border-[var(--am-border)] shadow-sm"
            >
              <Artwork
                artHash={currentTrack.artHash}
                alt={currentTrack.album}
                className="w-11 h-11"
                rounded="rounded-lg"
                dominantColor={currentTrack.dominantColors[0]}
              />
              <span className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 rounded-lg flex items-center justify-center transition-opacity">
                <Maximize2 className="w-3.5 h-3.5 text-white" />
              </span>
            </button>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-[12.5px] font-semibold truncate leading-tight">
                  {currentTrack.title}
                </span>
                {(badge || currentTrack.source === 'ytmusic') && (
                  <span className="shrink-0 px-1.5 py-[1px] rounded-md text-[9px] font-mono uppercase tracking-wider border border-[var(--am-border-strong)] bg-[var(--am-bg-card)] text-[var(--am-text-secondary)]">
                    {badge ? (badge.hiRes ? 'Hi-Res' : 'Lossless') : 'YT'}
                  </span>
                )}
              </div>

              <div className="text-[11px] text-[var(--am-text-secondary)] truncate mt-0.5">
                <button
                  className="hover:underline hover:text-[var(--am-text)] transition-colors"
                  onClick={() => {
                    if (currentTrack.source === 'ytmusic' && currentTrack.artistBrowseId) {
                      navigate({
                        type: 'ytmusic',
                        browseKind: 'artist',
                        browseId: currentTrack.artistBrowseId,
                      });
                    } else if (currentTrack.source !== 'ytmusic') {
                      navigate({
                        type: 'artists',
                        selectedArtist: currentTrack.albumArtist || currentTrack.artist,
                      });
                    }
                  }}
                >
                  {currentTrack.artist}
                </button>
                {currentTrack.album && (
                  <>
                    <span className="opacity-45"> · </span>
                    <button
                      className="hover:underline hover:text-[var(--am-text)] transition-colors"
                      onClick={() => {
                        if (currentTrack.source === 'ytmusic' && currentTrack.albumBrowseId) {
                          navigate({
                            type: 'ytmusic',
                            browseKind: 'album',
                            browseId: currentTrack.albumBrowseId,
                          });
                        } else if (currentTrack.source !== 'ytmusic') {
                          navigate({
                            type: 'albumDetail',
                            album: currentTrack.album,
                            albumArtist: currentTrack.albumArtist || currentTrack.artist,
                          });
                        }
                      }}
                    >
                      {currentTrack.album}
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="flex items-center gap-0.5 shrink-0">
              <button
                key={heartPopKey}
                title={currentTrack.loved ? 'Remove from Favorites' : 'Favorite'}
                onClick={async () => {
                  setHeartPopKey((k) => k + 1);
                  const upd = await toggleLoveTrack(currentTrack);
                  updateTrackInQueue(upd);
                  usePlayerStore.getState().syncMiniSnapshot();
                }}
                className="p-1.5 rounded-lg am-heart-pop hover:bg-[var(--am-bg-card-hover)] transition-colors"
              >
                <Heart
                  className={`w-3.5 h-3.5 ${
                    currentTrack.loved
                      ? 'fill-[var(--am-accent)] text-[var(--am-accent)]'
                      : 'text-[var(--am-text-tertiary)] hover:text-[var(--am-text)]'
                  }`}
                />
              </button>
              <button
                title="Track Options"
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  onOpenContextMenu(rect.left, rect.top - 12);
                }}
                className="p-1.5 rounded-lg text-[var(--am-text-tertiary)] hover:text-[var(--am-text)] hover:bg-[var(--am-bg-card-hover)] transition-colors"
              >
                <MoreHorizontal className="w-3.5 h-3.5" />
              </button>
            </div>
          </>
        ) : (
          <div className="flex items-center gap-2.5 text-[11.5px] text-[var(--am-text-tertiary)]">
            <div className="w-11 h-11 rounded-lg bg-[var(--am-bg-card)] border border-[var(--am-border)] flex items-center justify-center">
              <Disc3 className="w-4 h-4 opacity-70" />
            </div>
            <div>
              <div className="font-semibold text-[var(--am-text-secondary)]">Ready to Play</div>
              <div className="text-[11px]">Select a track</div>
            </div>
          </div>
        )}
      </div>

      {/* Cell 2: Transport + Scrub Timeline */}
      <div className="flex-1 min-w-[240px] px-5 flex flex-col justify-center gap-1.5">
        <div className="flex items-center justify-center gap-2">
          <button
            title="Shuffle"
            onClick={() => {
              toggleShuffle();
              void syncNextPreload();
            }}
            className={`am-press p-1.5 rounded-lg ${
              shuffle
                ? 'text-[var(--am-accent)] bg-[var(--am-accent-soft)]'
                : 'text-[var(--am-text-secondary)] hover:text-[var(--am-text)] hover:bg-[var(--am-bg-card-hover)]'
            }`}
          >
            <Shuffle className="w-3.5 h-3.5" />
          </button>

          <button
            title="Previous"
            onClick={() => void prevTrack()}
            className="am-press p-1.5 rounded-lg text-[var(--am-text)] hover:bg-[var(--am-bg-card-hover)]"
          >
            <SkipBack className="w-3.5 h-3.5 fill-current" />
          </button>

          <button
            title={isPlayingActive ? 'Pause (Space)' : 'Play (Space)'}
            onClick={() => void togglePlayPause()}
            className="am-press w-8 h-8 rounded-full flex items-center justify-center bg-[var(--am-accent)] hover:bg-[var(--am-accent-hover)] text-[var(--am-accent-fg)] shadow-sm transition-colors"
          >
            {isPlayingActive ? (
              <Pause className="w-3.5 h-3.5 fill-current" />
            ) : (
              <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
            )}
          </button>

          <button
            title="Next"
            onClick={() => void nextTrack(true)}
            className="am-press p-1.5 rounded-lg text-[var(--am-text)] hover:bg-[var(--am-bg-card-hover)]"
          >
            <SkipForward className="w-3.5 h-3.5 fill-current" />
          </button>

          <button
            title={`Repeat: ${repeat}`}
            onClick={() => {
              cycleRepeat();
              void syncNextPreload();
            }}
            className={`am-press p-1.5 rounded-lg ${
              repeat !== 'off'
                ? 'text-[var(--am-accent)] bg-[var(--am-accent-soft)]'
                : 'text-[var(--am-text-secondary)] hover:text-[var(--am-text)] hover:bg-[var(--am-bg-card-hover)]'
            }`}
          >
            {repeat === 'one' ? (
              <Repeat1 className="w-3.5 h-3.5" />
            ) : (
              <Repeat className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        <div className="w-full max-w-[560px] mx-auto flex items-center gap-2.5">
          <span className="w-9 text-right text-[10px] font-mono tabular-nums text-[var(--am-text-tertiary)]">
            {formatTimeSec(displayPos)}
          </span>
          <input
            type="range"
            min={0}
            max={Math.max(1, effDur)}
            step={0.25}
            value={displayPos}
            onChange={(e) => setSeeking(Number(e.target.value))}
            onMouseUp={commitSeek}
            onTouchEnd={commitSeek}
            onKeyUp={commitSeek}
            onBlur={commitSeek}
            className="am-slider flex-1 h-1"
            style={{
              background: `linear-gradient(to right, var(--am-accent) ${progressPct}%, rgba(161,161,170,0.2) ${progressPct}%)`,
              borderRadius: 999,
            }}
          />
          <span className="w-9 text-[10px] font-mono tabular-nums text-[var(--am-text-tertiary)]">
            {formatTimeSec(effDur)}
          </span>
        </div>
      </div>

      {/* Cell 3: Volume + EQ + Lyrics + Queue + MiniPlayer */}
      <div className="w-[240px] lg:w-[264px] shrink-0 px-3.5 flex items-center justify-end gap-1.5">
        <div
          onWheel={(e) => {
            e.preventDefault();
            const delta = e.deltaY < 0 ? 4 : -4;
            const base = muted ? 0 : volume;
            void setVolume(Math.max(0, Math.min(100, base + delta)), false);
          }}
          className="flex items-center gap-1.5 mr-1"
          title="Scroll wheel adjusts volume"
        >
          <button
            title={muted ? 'Unmute (M)' : 'Mute (M)'}
            onClick={() => void toggleMute()}
            className="am-press p-1 rounded-md text-[var(--am-text-secondary)] hover:text-[var(--am-text)]"
          >
            {muted || volume === 0 ? (
              <VolumeX className="w-3.5 h-3.5" />
            ) : volume < 50 ? (
              <Volume1 className="w-3.5 h-3.5" />
            ) : (
              <Volume2 className="w-3.5 h-3.5" />
            )}
          </button>
          <input
            type="range"
            min={0}
            max={100}
            value={muted ? 0 : volume}
            onChange={(e) => void setVolume(Number(e.target.value), false)}
            className="am-slider w-16 lg:w-20 h-1"
            style={{
              background: `linear-gradient(to right, var(--am-text-secondary) ${muted ? 0 : volume}%, rgba(161,161,170,0.2) ${muted ? 0 : volume}%)`,
              borderRadius: 999,
            }}
          />
        </div>

        <div className="flex items-center gap-0.5 p-0.5 rounded-lg border border-[var(--am-border)] bg-[var(--am-bg-card)]">
          <button
            title="Equalizer (Ctrl+E)"
            onClick={() => setEqModalOpen(!eqModalOpen)}
            className={`am-press p-1.5 rounded-md ${
              eqEnabled || eqModalOpen
                ? 'text-[var(--am-accent)] bg-[var(--am-accent-soft)]'
                : 'text-[var(--am-text-secondary)] hover:text-[var(--am-text)] hover:bg-[var(--am-bg-card-hover)]'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
          </button>

          <button
            title="Lyrics (L)"
            onClick={toggleLyricsDrawer}
            className={`am-press p-1.5 rounded-md ${
              lyricsActive
                ? 'text-[var(--am-accent)] bg-[var(--am-accent-soft)]'
                : 'text-[var(--am-text-secondary)] hover:text-[var(--am-text)] hover:bg-[var(--am-bg-card-hover)]'
            }`}
          >
            <Quote className="w-3.5 h-3.5" />
          </button>

          <button
            title="Playing Next (Q)"
            onClick={toggleQueueDrawer}
            className={`am-press p-1.5 rounded-md ${
              queueActive
                ? 'text-[var(--am-accent)] bg-[var(--am-accent-soft)]'
                : 'text-[var(--am-text-secondary)] hover:text-[var(--am-text)] hover:bg-[var(--am-bg-card-hover)]'
            }`}
          >
            <ListMusic className="w-3.5 h-3.5" />
          </button>

          <button
            title="MiniPlayer (Ctrl+Shift+M)"
            onClick={() => void window.playerAPI.toggleMiniPlayer()}
            className="am-press p-1.5 rounded-md text-[var(--am-text-secondary)] hover:text-[var(--am-text)] hover:bg-[var(--am-bg-card-hover)]"
          >
            <PictureInPicture2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </footer>
  );
};
