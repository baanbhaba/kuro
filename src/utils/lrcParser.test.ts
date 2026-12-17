import { describe, expect, it } from 'vitest';
import { findActiveLyricIndex, parseLrc } from './lrcParser';

describe('lrcParser', () => {
  it('parses timestamps and sorts lines', () => {
    const lrc = `
[ar:Artist]
[00:10.50]Line A
[00:30.00][01:05.250]Chorus
[00:20.00]Line B
`;
    const parsed = parseLrc(lrc);
    expect(parsed).toEqual([
      { timeMs: 10500, text: 'Line A' },
      { timeMs: 20000, text: 'Line B' },
      { timeMs: 30000, text: 'Chorus' },
      { timeMs: 65250, text: 'Chorus' },
    ]);
  });

  it('finds active lyric index via binary search', () => {
    const lines = parseLrc('[00:05.00]First\n[00:12.00]Second\n[00:25.00]Third');
    expect(findActiveLyricIndex(lines, 1000)).toBe(-1);
    expect(findActiveLyricIndex(lines, 5000)).toBe(0);
    expect(findActiveLyricIndex(lines, 11950)).toBe(1);
    expect(findActiveLyricIndex(lines, 30000)).toBe(2);
  });

  it('handles UTF-8 BOM, colon centiseconds, offset tag, and enhanced inline timestamps', () => {
    const lrc =
      '\uFEFF[offset:500]\n' +
      '[00:02:50]<00:02.50>Hello <00:03.00>world\n' +
      '[00:10.00][Chorus]\n';
    const parsed = parseLrc(lrc);
    expect(parsed).toEqual([
      { timeMs: 2000, text: 'Hello world' },
      { timeMs: 9500, text: '[Chorus]' },
    ]);
  });
});
