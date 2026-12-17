export interface LyricLine {
  timeMs: number;
  text: string;
}

const INLINE_WORD_TS_RE = /<\d{1,3}:\d{2}(?:[.:]\d{1,3})?>/g;
const OFFSET_TAG_RE = /^offset\s*:\s*([+-]?\d+)$/i;

export function parseLrc(lrc: string): LyricLine[] {
  const cleaned = lrc.replace(/^\uFEFF/, '');
  if (!cleaned.trim()) return [];

  let offsetMs = 0;
  const rawLines: Array<{ timeMs: number; text: string }> = [];

  for (const rawLine of cleaned.split(/\r?\n/)) {
    const trimmed = rawLine.replace(/^\uFEFF/, '').trim();
    if (!trimmed) continue;

    let rest = trimmed;
    const timestamps: number[] = [];

    while (rest.startsWith('[')) {
      const closeIdx = rest.indexOf(']');
      if (closeIdx === -1) break;
      const tag = rest.slice(1, closeIdx);
      const ms = parseLrcTimestamp(tag);
      if (ms !== null) {
        timestamps.push(ms);
        rest = rest.slice(closeIdx + 1);
      } else {
        if (timestamps.length === 0) {
          const offsetMatch = OFFSET_TAG_RE.exec(tag.trim());
          if (offsetMatch) {
            const parsedOffset = Number(offsetMatch[1]);
            if (Number.isFinite(parsedOffset)) {
              offsetMs = parsedOffset;
            }
          }
          rest = '';
        }
        break;
      }
    }

    if (timestamps.length === 0) continue;
    const text = rest.replace(INLINE_WORD_TS_RE, '').replace(/\s{2,}/g, ' ').trim();
    for (const ts of timestamps) {
      rawLines.push({ timeMs: ts, text });
    }
  }

  const lines = rawLines.map((line) => ({
    timeMs: Math.max(0, line.timeMs - offsetMs),
    text: line.text,
  }));
  lines.sort((a, b) => a.timeMs - b.timeMs);
  return lines;
}

function parseFracMs(fracStr: string): number | null {
  if (!/^\d+$/.test(fracStr)) return null;
  if (fracStr.length === 1) return Number(fracStr) * 100;
  if (fracStr.length === 2) return Number(fracStr) * 10;
  return Number(fracStr.slice(0, 3));
}

function parseLrcTimestamp(tag: string): number | null {
  const parts = tag.trim().split(':');
  if (parts.length === 2) {
    const mins = Number(parts[0].trim());
    if (!Number.isFinite(mins) || mins < 0 || !/^\d+$/.test(parts[0].trim())) return null;
    const secPart = parts[1].trim();
    const dotIdx = secPart.indexOf('.');
    if (dotIdx !== -1) {
      const secs = Number(secPart.slice(0, dotIdx));
      const ms = parseFracMs(secPart.slice(dotIdx + 1));
      if (!Number.isFinite(secs) || secs < 0 || ms === null) return null;
      return mins * 60_000 + secs * 1_000 + ms;
    }
    const secs = Number(secPart);
    if (!Number.isFinite(secs) || secs < 0) return null;
    return mins * 60_000 + secs * 1_000;
  }

  if (parts.length === 3) {
    const p0 = parts[0].trim();
    const p1 = parts[1].trim();
    const p2 = parts[2].trim();
    if (!/^\d+$/.test(p0) || !/^\d+$/.test(p1)) return null;

    // [hh:mm:ss.ff] vs [mm:ss:cc]
    const dotIdx = p2.indexOf('.');
    if (dotIdx !== -1) {
      const hours = Number(p0);
      const mins = Number(p1);
      const secs = Number(p2.slice(0, dotIdx));
      const ms = parseFracMs(p2.slice(dotIdx + 1));
      if (!Number.isFinite(secs) || secs < 0 || ms === null) return null;
      return (hours * 3600 + mins * 60 + secs) * 1_000 + ms;
    }

    const mins = Number(p0);
    const secs = Number(p1);
    const ms = parseFracMs(p2);
    if (!Number.isFinite(secs) || secs < 0 || ms === null) return null;
    return mins * 60_000 + secs * 1_000 + ms;
  }

  return null;
}

/** Binary search for the active lyric line index given playback position in ms. */
export function findActiveLyricIndex(lines: LyricLine[], positionMs: number): number {
  if (lines.length === 0) return -1;
  let lo = 0;
  let hi = lines.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].timeMs <= positionMs + 120) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}
