import { create } from 'zustand';
import type { RepeatMode, Track } from '../types/player';

export interface QueueState {
  contextTracks: Track[];
  playOrder: number[]; // indices into contextTracks
  contextCursor: number;
  upNext: Track[];
  history: Track[];
  currentTrack: Track | null;
  shuffle: boolean;
  repeat: RepeatMode;
  autoplay: boolean;

  playTracks: (tracks: Track[], startIndex?: number, forceShuffle?: boolean) => Track | null;
  playNext: (tracks: Track[]) => void;
  playLater: (tracks: Track[]) => void;
  playFromUpNext: (index: number) => Track | null;
  playFromHistory: (index: number) => Track | null;
  removeFromUpNext: (index: number) => void;
  reorderUpNext: (fromIndex: number, toIndex: number) => void;
  clearUpNext: () => void;
  toggleShuffle: () => void;
  setShuffle: (enabled: boolean) => void;
  cycleRepeat: () => void;
  setRepeat: (mode: RepeatMode) => void;
  toggleAutoplay: () => void;
  advanceNext: (manualSkip: boolean) => Track | null;
  goPrevious: () => Track | null;
  peekNextTrack: () => Track | null;
  appendAutoplayTracks: (tracks: Track[]) => void;
  updateTrackInQueue: (updated: Track) => void;
  removeTracksFromQueue: (trackIds: number[]) => boolean;
}

function buildOrder(len: number, startIdx: number, shuffle: boolean): number[] {
  const indices = Array.from({ length: len }, (_, i) => i);
  if (!shuffle || len <= 1) return indices;

  // Put startIdx first, shuffle the rest (Fisher-Yates)
  const rest = indices.filter((i) => i !== startIdx);
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return [startIdx, ...rest];
}

export const useQueueStore = create<QueueState>((set, get) => ({
  contextTracks: [],
  playOrder: [],
  contextCursor: -1,
  upNext: [],
  history: [],
  currentTrack: null,
  shuffle: false,
  repeat: 'off',
  autoplay: true,

  playTracks: (tracks, startIndex = 0, forceShuffle) => {
    if (tracks.length === 0) return null;
    const clampedStart = Math.max(0, Math.min(startIndex, tracks.length - 1));
    const st = get();
    const useShuffle = forceShuffle !== undefined ? forceShuffle : st.shuffle;
    const order = buildOrder(tracks.length, clampedStart, useShuffle);
    const cursor = useShuffle ? 0 : clampedStart;
    const chosen = tracks[order[cursor]] ?? null;
    const nextHistory =
      st.currentTrack && st.currentTrack.id !== chosen?.id
        ? [st.currentTrack, ...st.history].slice(0, 100)
        : st.history;

    set({
      contextTracks: tracks,
      playOrder: order,
      contextCursor: cursor,
      currentTrack: chosen,
      shuffle: useShuffle,
      history: nextHistory,
    });
    return chosen;
  },

  playNext: (tracks) => {
    if (tracks.length === 0) return;
    set((s) => ({
      upNext: [...tracks, ...s.upNext],
    }));
  },

  playLater: (tracks) => {
    if (tracks.length === 0) return;
    set((s) => ({
      upNext: [...s.upNext, ...tracks],
    }));
  },

  removeFromUpNext: (index) => {
    set((s) => ({
      upNext: s.upNext.filter((_, i) => i !== index),
    }));
  },

  reorderUpNext: (fromIndex, toIndex) => {
    set((s) => {
      if (
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= s.upNext.length ||
        toIndex >= s.upNext.length ||
        fromIndex === toIndex
      ) {
        return s;
      }
      const copy = [...s.upNext];
      const [moved] = copy.splice(fromIndex, 1);
      copy.splice(toIndex, 0, moved);
      return { upNext: copy };
    });
  },

  clearUpNext: () => set({ upNext: [] }),

  toggleShuffle: () => {
    const s = get();
    get().setShuffle(!s.shuffle);
  },

  setShuffle: (enabled) => {
    const s = get();
    if (s.contextTracks.length === 0) {
      set({ shuffle: enabled });
      return;
    }
    const currentIdxInContext =
      s.contextCursor >= 0 && s.contextCursor < s.playOrder.length
        ? s.playOrder[s.contextCursor]
        : 0;
    const newOrder = buildOrder(s.contextTracks.length, currentIdxInContext, enabled);
    const newCursor = enabled ? 0 : currentIdxInContext;
    set({
      shuffle: enabled,
      playOrder: newOrder,
      contextCursor: newCursor,
    });
  },

  cycleRepeat: () => {
    set((s) => ({
      repeat: s.repeat === 'off' ? 'all' : s.repeat === 'all' ? 'one' : 'off',
    }));
  },

  setRepeat: (mode) => set({ repeat: mode }),

  toggleAutoplay: () => set((s) => ({ autoplay: !s.autoplay })),

  advanceNext: (manualSkip) => {
    const s = get();
    if (s.repeat === 'one' && !manualSkip && s.currentTrack) {
      return s.currentTrack;
    }

    const pushedHistory = s.currentTrack
      ? [s.currentTrack, ...s.history].slice(0, 100)
      : s.history;

    if (s.upNext.length > 0) {
      const [next, ...rest] = s.upNext;
      set({
        upNext: rest,
        currentTrack: next,
        history: pushedHistory,
      });
      return next;
    }

    if (s.contextTracks.length === 0) {
      return null;
    }

    const nextCursor = s.contextCursor + 1;
    if (nextCursor < s.playOrder.length) {
      const nextTrack = s.contextTracks[s.playOrder[nextCursor]];
      set({
        contextCursor: nextCursor,
        currentTrack: nextTrack,
        history: pushedHistory,
      });
      return nextTrack;
    }

    if (s.repeat === 'all' && s.playOrder.length > 0) {
      const nextTrack = s.contextTracks[s.playOrder[0]];
      set({
        contextCursor: 0,
        currentTrack: nextTrack,
        history: pushedHistory,
      });
      return nextTrack;
    }

    // End of queue
    set({ history: pushedHistory });
    return null;
  },

  goPrevious: () => {
    const s = get();
    if (s.history.length > 0) {
      const [prev, ...rest] = s.history;
      const curInContext =
        s.contextCursor >= 0 && s.contextCursor < s.playOrder.length
          ? s.contextTracks[s.playOrder[s.contextCursor]]
          : null;
      const prevInContext =
        s.contextCursor > 0 && s.contextCursor - 1 < s.playOrder.length
          ? s.contextTracks[s.playOrder[s.contextCursor - 1]]
          : null;

      if (
        s.upNext.length === 0 &&
        s.currentTrack &&
        curInContext?.id === s.currentTrack.id &&
        prevInContext?.id === prev.id
      ) {
        set({
          contextCursor: s.contextCursor - 1,
          currentTrack: prev,
          history: rest,
        });
        return prev;
      }

      const newUpNext = s.currentTrack ? [s.currentTrack, ...s.upNext] : s.upNext;
      set({
        currentTrack: prev,
        history: rest,
        upNext: newUpNext,
      });
      return prev;
    }
    if (s.contextCursor > 0 && s.playOrder.length > 0) {
      const prevCursor = s.contextCursor - 1;
      const prevTrack = s.contextTracks[s.playOrder[prevCursor]];
      set({
        contextCursor: prevCursor,
        currentTrack: prevTrack,
      });
      return prevTrack;
    }
    return s.currentTrack;
  },

  playFromUpNext: (index) => {
    const s = get();
    if (index < 0 || index >= s.upNext.length) return null;
    const chosen = s.upNext[index];
    const pushedHistory = s.currentTrack
      ? [s.currentTrack, ...s.history].slice(0, 100)
      : s.history;
    set({
      currentTrack: chosen,
      upNext: s.upNext.filter((_, i) => i !== index),
      history: pushedHistory,
    });
    return chosen;
  },

  playFromHistory: (index) => {
    const s = get();
    if (index < 0 || index >= s.history.length) return null;
    const chosen = s.history[index];
    const remainingHistory = s.history.filter((_, i) => i !== index);
    const nextHistory = s.currentTrack
      ? [s.currentTrack, ...remainingHistory].slice(0, 100)
      : remainingHistory;
    set({
      currentTrack: chosen,
      history: nextHistory,
    });
    return chosen;
  },

  peekNextTrack: () => {
    const s = get();
    if (s.repeat === 'one' && s.currentTrack) {
      return s.currentTrack;
    }
    if (s.upNext.length > 0) {
      return s.upNext[0];
    }
    if (s.contextTracks.length === 0) return null;
    const nextCursor = s.contextCursor + 1;
    if (nextCursor < s.playOrder.length) {
      return s.contextTracks[s.playOrder[nextCursor]] ?? null;
    }
    if (s.repeat === 'all' && s.playOrder.length > 0) {
      return s.contextTracks[s.playOrder[0]] ?? null;
    }
    return null;
  },

  appendAutoplayTracks: (tracks) => {
    if (tracks.length === 0) return;
    set((s) => {
      const existingIds = new Set<number>();
      const existingVideoIds = new Set<string>();
      const addSeen = (t: Track | null) => {
        if (!t) return;
        existingIds.add(t.id);
        if (t.videoId) existingVideoIds.add(t.videoId);
      };
      addSeen(s.currentTrack);
      s.contextTracks.forEach(addSeen);
      s.upNext.forEach(addSeen);

      const fresh = tracks.filter((t) => {
        if (existingIds.has(t.id)) return false;
        if (t.videoId && existingVideoIds.has(t.videoId)) return false;
        existingIds.add(t.id);
        if (t.videoId) existingVideoIds.add(t.videoId);
        return true;
      });
      if (fresh.length === 0) return s;
      return {
        upNext: [...s.upNext, ...fresh],
      };
    });
  },

  updateTrackInQueue: (updated) => {
    set((s) => ({
      currentTrack: s.currentTrack?.id === updated.id ? updated : s.currentTrack,
      contextTracks: s.contextTracks.map((t) => (t.id === updated.id ? updated : t)),
      upNext: s.upNext.map((t) => (t.id === updated.id ? updated : t)),
      history: s.history.map((t) => (t.id === updated.id ? updated : t)),
    }));
  },

  removeTracksFromQueue: (trackIds) => {
    if (trackIds.length === 0) return false;
    const deleted = new Set(trackIds);
    const s = get();
    const removedCurrent = Boolean(s.currentTrack && deleted.has(s.currentTrack.id));

    const newContextTracks = s.contextTracks.filter((t) => !deleted.has(t.id));
    const idxMap = new Map<number, number>();
    s.contextTracks.forEach((t, oldIdx) => {
      if (!deleted.has(t.id)) {
        const newIdx = newContextTracks.findIndex((nt) => nt.id === t.id);
        if (newIdx !== -1) idxMap.set(oldIdx, newIdx);
      }
    });

    const newOrder: number[] = [];
    let newCursor = -1;
    s.playOrder.forEach((oldIdx, orderPos) => {
      const mapped = idxMap.get(oldIdx);
      if (mapped !== undefined) {
        if (orderPos <= s.contextCursor) {
          newCursor = newOrder.length;
        }
        newOrder.push(mapped);
      }
    });

    set({
      currentTrack: removedCurrent ? null : s.currentTrack,
      contextTracks: newContextTracks,
      playOrder: newOrder,
      contextCursor: newOrder.length === 0 ? -1 : newCursor,
      upNext: s.upNext.filter((t) => !deleted.has(t.id)),
      history: s.history.filter((t) => !deleted.has(t.id)),
    });
    return removedCurrent;
  },
}));
