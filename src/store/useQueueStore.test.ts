import { beforeEach, describe, expect, it } from 'vitest';
import { useQueueStore } from './useQueueStore';
import type { Track } from '../types/player';

function makeTrack(id: number, title: string): Track {
  return {
    id,
    path: `/music/${id}.flac`,
    title,
    sortTitle: '',
    artist: 'Test Artist',
    sortArtist: '',
    albumArtist: 'Test Artist',
    sortAlbumArtist: '',
    album: 'Test Album',
    sortAlbum: '',
    genre: 'Electronic',
    composer: '',
    grouping: '',
    year: 2026,
    trackNumber: id,
    trackTotal: 10,
    discNumber: 1,
    discTotal: 1,
    durationMs: 180000,
    bitrateKbps: 1000,
    sampleRate: 44100,
    bitDepth: 16,
    codec: 'FLAC',
    lossless: true,
    bpm: 120,
    comment: '',
    compilation: false,
    rating: 0,
    loved: false,
    playCount: 0,
    skipCount: 0,
    lastPlayedAt: 0,
    dateAdded: 0,
    replaygainTrackDb: null,
    replaygainAlbumDb: null,
    r128IntegratedLufs: null,
    lyricsPlain: '',
    lyricsSyncedLrc: '',
    artHash: '',
    dominantColors: [],
  };
}

describe('useQueueStore', () => {
  beforeEach(() => {
    useQueueStore.setState({
      contextTracks: [],
      playOrder: [],
      contextCursor: -1,
      upNext: [],
      history: [],
      currentTrack: null,
      shuffle: false,
      repeat: 'off',
      autoplay: false,
    });
  });

  it('plays tracks in sequence and supports Play Next / Play Later / Reorder', () => {
    const t1 = makeTrack(1, 'One');
    const t2 = makeTrack(2, 'Two');
    const t3 = makeTrack(3, 'Three');
    const t4 = makeTrack(4, 'Four');

    const store = useQueueStore.getState();
    const first = store.playTracks([t1, t2], 0, false);
    expect(first?.id).toBe(1);

    store.playLater([t4]);
    store.playNext([t3]);
    expect(useQueueStore.getState().upNext.map((t) => t.id)).toEqual([3, 4]);

    store.reorderUpNext(0, 1);
    expect(useQueueStore.getState().upNext.map((t) => t.id)).toEqual([4, 3]);

    expect(store.advanceNext(true)?.id).toBe(4);
    expect(store.advanceNext(true)?.id).toBe(3);
    expect(store.advanceNext(true)?.id).toBe(2);
    expect(store.advanceNext(true)).toBeNull();
  });

  it('respects repeat one and repeat all modes', () => {
    const t1 = makeTrack(1, 'One');
    const t2 = makeTrack(2, 'Two');
    const store = useQueueStore.getState();

    store.playTracks([t1, t2], 0, false);
    store.setRepeat('one');
    expect(store.advanceNext(false)?.id).toBe(1);
    expect(store.advanceNext(true)?.id).toBe(2);

    store.setRepeat('all');
    expect(store.advanceNext(false)?.id).toBe(1);
  });

  it('updates currentTrack when jumping from Up Next or History', () => {
    const t1 = makeTrack(1, 'One');
    const t2 = makeTrack(2, 'Two');
    const t3 = makeTrack(3, 'Three');
    const store = useQueueStore.getState();

    store.playTracks([t1], 0, false);
    store.appendAutoplayTracks([t2, t3]);

    const jumped = store.playFromUpNext(1);
    expect(jumped?.id).toBe(3);
    expect(useQueueStore.getState().currentTrack?.id).toBe(3);
    expect(useQueueStore.getState().upNext.map((t) => t.id)).toEqual([2]);
    expect(useQueueStore.getState().history.map((t) => t.id)).toEqual([1]);

    const fromHist = useQueueStore.getState().playFromHistory(0);
    expect(fromHist?.id).toBe(1);
    expect(useQueueStore.getState().currentTrack?.id).toBe(1);
  });

  it('keeps contextCursor synced on goPrevious and deduplicates autoplay including currentTrack and videoId', () => {
    const t1 = makeTrack(1, 'One');
    const t2 = makeTrack(2, 'Two');
    const t3 = makeTrack(3, 'Three');
    const yt1 = { ...makeTrack(-10, 'YT One'), source: 'ytmusic' as const, videoId: 'vidA' };
    const ytDup = { ...makeTrack(-99, 'YT One Dup'), source: 'ytmusic' as const, videoId: 'vidA' };

    const store = useQueueStore.getState();
    store.playTracks([t1, t2, t3], 0, false);
    expect(store.advanceNext(true)?.id).toBe(2);
    expect(useQueueStore.getState().contextCursor).toBe(1);

    const prev = store.goPrevious();
    expect(prev?.id).toBe(1);
    expect(useQueueStore.getState().contextCursor).toBe(0);
    expect(useQueueStore.getState().upNext).toHaveLength(0);
    expect(store.advanceNext(true)?.id).toBe(2);

    store.playTracks([yt1], 0, false);
    store.appendAutoplayTracks([ytDup]);
    expect(useQueueStore.getState().upNext).toHaveLength(0);
  });

  it('purges deleted tracks from queue and reports if currentTrack was removed', () => {
    const t1 = makeTrack(1, 'One');
    const t2 = makeTrack(2, 'Two');
    const t3 = makeTrack(3, 'Three');
    const store = useQueueStore.getState();

    store.playTracks([t1, t2, t3], 0, false);
    store.playNext([t2]);
    expect(store.removeTracksFromQueue([2])).toBe(false);
    expect(useQueueStore.getState().upNext).toHaveLength(0);
    expect(useQueueStore.getState().contextTracks.map((t) => t.id)).toEqual([1, 3]);

    expect(store.removeTracksFromQueue([1])).toBe(true);
    expect(useQueueStore.getState().currentTrack).toBeNull();
  });
});
