import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CloudDownload, Edit3, Quote, X } from 'lucide-react';
import { useLibraryStore } from '../../store/useLibraryStore';
import { usePlayerStore } from '../../store/usePlayerStore';
import { useQueueStore } from '../../store/useQueueStore';
import { useSettingsStore } from '../../store/useSettingsStore';
import { findActiveLyricIndex, parseLrc } from '../../utils/lrcParser';

export const LyricsDrawer: React.FC<{ embedded?: boolean; stage?: boolean }> = ({
  embedded = false,
  stage = false,
}) => {
  const currentTrack = useQueueStore((s) => s.currentTrack);
  const updateTrackInQueue = useQueueStore((s) => s.updateTrackInQueue);
  const updateTrackLocal = useLibraryStore((s) => s.updateTrackLocal);
  const positionSec = usePlayerStore((s) => s.positionSec);
  const durationSec = usePlayerStore((s) => s.durationSec);
  const seek = usePlayerStore((s) => s.seek);
  const toggleLyricsDrawer = useSettingsStore((s) => s.toggleLyricsDrawer);
  const onlineEnrichment = useSettingsStore((s) => s.onlineEnrichment);
  const dynamicTint = useSettingsStore((s) => s.dynamicTint);
  const setGetInfoTracks = useSettingsStore((s) => s.setGetInfoTracks);

  const [fetching, setFetching] = useState(false);
  const activeRef = useRef<HTMLButtonElement>(null);

  const syncedLines = useMemo(
    () => (currentTrack?.lyricsSyncedLrc ? parseLrc(currentTrack.lyricsSyncedLrc) : []),
    [currentTrack?.lyricsSyncedLrc]
  );

  const activeIdx = useMemo(
    () => findActiveLyricIndex(syncedLines, positionSec * 1000),
    [syncedLines, positionSec]
  );

  const isYtTrack = currentTrack?.source === 'ytmusic' && Boolean(currentTrack.videoId);
  const canFetchOnline = onlineEnrichment || isYtTrack;

  useEffect(() => {
    if (activeRef.current) {
      activeRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeIdx, syncedLines.length]);

  const handleFetchOnline = async () => {
    if (!currentTrack) return;
    setFetching(true);
    try {
      if (currentTrack.source === 'ytmusic' && currentTrack.videoId) {
        const res = await window.playerAPI.ytGetTrackLyrics({
          videoId: currentTrack.videoId,
          artist: currentTrack.artist,
          title: currentTrack.title,
          album: currentTrack.album,
          durationSec: currentTrack.durationMs > 0 ? currentTrack.durationMs / 1000 : durationSec,
          forceRefresh: true,
        });
        if (res.syncedLyrics || res.plainLyrics) {
          const fresh = useQueueStore.getState().currentTrack;
          if (fresh && fresh.id === currentTrack.id) {
            useQueueStore.getState().updateTrackInQueue({
              ...fresh,
              lyricsSyncedLrc: res.syncedLyrics || fresh.lyricsSyncedLrc,
              lyricsPlain: res.plainLyrics || fresh.lyricsPlain,
            });
          }
        }
        return;
      }

      const localUpdated = await window.playerAPI.syncLocalTrackLyrics(currentTrack.id);
      if (localUpdated) {
        updateTrackLocal(localUpdated);
        updateTrackInQueue(localUpdated);
        if (localUpdated.lyricsSyncedLrc) return;
      }

      if (onlineEnrichment) {
        const updated = await window.playerAPI.fetchOnlineLyrics(currentTrack.id);
        if (updated) {
          updateTrackLocal(updated);
          updateTrackInQueue(updated);
        }
      }
    } finally {
      setFetching(false);
    }
  };

  const toolbarRow = (
    <div
      className="px-3.5 py-2 border-b flex items-center justify-between gap-2 shrink-0"
      style={{ borderColor: 'var(--am-border)' }}
    >
      <div className="text-[11.5px] font-semibold text-[var(--am-text-secondary)]">
        {syncedLines.length > 0 ? 'Synced Lyrics' : currentTrack?.lyricsPlain ? 'Lyrics' : 'Lyrics'}
      </div>
      <div className="flex items-center gap-1">
        {currentTrack && currentTrack.id > 0 && currentTrack.source !== 'ytmusic' && (
          <button
            title="Edit Lyrics"
            onClick={() => setGetInfoTracks([currentTrack])}
            className="p-1.5 rounded-md text-[var(--am-text-secondary)] hover:text-[var(--am-text)]"
          >
            <Edit3 className="w-3.5 h-3.5" />
          </button>
        )}
        {currentTrack && (
          <button
            title={canFetchOnline ? 'Fetch Synced Lyrics' : 'Sync Local .lrc File'}
            disabled={fetching}
            onClick={() => void handleFetchOnline()}
            className="p-1.5 rounded-md text-[var(--am-text-secondary)] hover:text-[var(--am-text)]"
          >
            <CloudDownload className={`w-4 h-4 ${fetching ? 'animate-pulse text-[var(--am-accent)]' : ''}`} />
          </button>
        )}
        {!embedded && (
          <button
            onClick={toggleLyricsDrawer}
            className="p-1.5 rounded-md text-[var(--am-text-secondary)] hover:text-[var(--am-text)]"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );

  const content = (
    <div className="flex-1 overflow-y-auto px-5 py-6">
      {!currentTrack ? (
        <div className="h-full flex flex-col items-center justify-center text-center text-sm text-[var(--am-text-tertiary)]">
          <Quote className="w-8 h-8 mb-2 opacity-40" />
          Play a track to view lyrics.
        </div>
      ) : syncedLines.length > 0 ? (
        <div className="space-y-4 py-12">
          {syncedLines.map((line, idx) => {
            const isActive = idx === activeIdx;
            const past = idx < activeIdx;
            return (
              <button
                key={`${line.timeMs}-${idx}`}
                ref={isActive ? activeRef : undefined}
                onClick={() => void seek(Math.max(0, line.timeMs / 1000))}
                className={`block w-full text-left font-bold leading-snug transition-colors duration-150 ${
                  stage ? 'text-[26px]' : 'text-[17px]'
                } ${
                  stage
                    ? isActive
                      ? 'text-white'
                      : past
                        ? 'text-white/35 hover:text-white/75'
                        : 'text-white/50 hover:text-white/85'
                    : isActive
                      ? 'text-[var(--am-accent)]'
                      : past
                        ? 'text-[var(--am-text-tertiary)] hover:text-[var(--am-text-secondary)]'
                        : 'text-[var(--am-text-secondary)] hover:text-[var(--am-text)]'
                }`}
              >
                {line.text || '• • •'}
              </button>
            );
          })}
        </div>
      ) : currentTrack.lyricsPlain ? (
        <div
          className={`whitespace-pre-wrap text-[14.5px] leading-relaxed font-medium py-4 ${
            stage ? 'text-white/85' : 'text-[var(--am-text)]'
          }`}
        >
          {currentTrack.lyricsPlain}
        </div>
      ) : (
        <div className="h-full flex flex-col items-center justify-center text-center gap-3">
          <Quote className="w-9 h-9 opacity-30" />
          <div className="text-xs text-[var(--am-text-secondary)] max-w-[220px]">
            No lyrics available for this track.
          </div>
          <button
            disabled={fetching}
            onClick={() => void handleFetchOnline()}
            className="px-4 py-2 rounded-xl bg-[var(--am-bg-card)] hover:bg-[var(--am-bg-card-hover)] border border-[var(--am-border)] text-xs font-semibold flex items-center gap-2 transition-colors"
          >
            <CloudDownload className="w-4 h-4 text-[var(--am-accent)]" />
            {fetching
              ? 'Searching...'
              : canFetchOnline
                ? 'Fetch Synced Lyrics'
                : 'Sync Local .lrc'}
          </button>
        </div>
      )}
    </div>
  );

  if (stage) {
    return <div className="h-full flex flex-col overflow-hidden">{content}</div>;
  }

  if (embedded) {
    return (
      <div className="h-full flex flex-col overflow-hidden">
        {toolbarRow}
        {content}
      </div>
    );
  }

  return (
    <aside
      className="am-drawer-in w-[320px] shrink-0 h-full border-l flex flex-col"
      style={{
        background:
          dynamicTint && currentTrack?.dominantColors[0]
            ? `linear-gradient(180deg, ${currentTrack.dominantColors[0]}12, var(--am-sidebar) 38%)`
            : 'var(--am-sidebar)',
        borderColor: 'var(--am-border)',
      }}
    >
      {toolbarRow}
      {content}
    </aside>
  );
};
