import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export interface OnlineLyricsResult {
  syncedLyrics: string;
  plainLyrics: string;
  source: string;
}

export async function fetchOnlineLyrics(
  artist: string,
  title: string,
  album: string,
  durationSec: number
): Promise<OnlineLyricsResult | null> {
  if (!artist.trim() || !title.trim()) return null;

  const params = new URLSearchParams({
    artist_name: artist.trim(),
    track_name: title.trim(),
  });
  if (album.trim()) params.set('album_name', album.trim());
  if (durationSec > 0) params.set('duration', String(Math.round(durationSec)));

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`https://lrclib.net/api/get?${params.toString()}`, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Kuro/1.0.0',
      },
    });
    if (res.ok) {
      const data = (await res.json()) as {
        syncedLyrics?: string;
        plainLyrics?: string;
      };
      if (data.syncedLyrics || data.plainLyrics) {
        return {
          syncedLyrics: data.syncedLyrics ?? '',
          plainLyrics: data.plainLyrics ?? '',
          source: 'LRCLIB',
        };
      }
    }

    // Fallback to search endpoint
    const searchParams = new URLSearchParams({
      artist_name: artist.trim(),
      track_name: title.trim(),
    });
    const searchRes = await fetch(`https://lrclib.net/api/search?${searchParams.toString()}`, {
      signal: controller.signal,
      headers: { 'User-Agent': 'Kuro/1.0.0' },
    });
    if (!searchRes.ok) return null;
    const list = (await searchRes.json()) as Array<{
      syncedLyrics?: string;
      plainLyrics?: string;
    }>;
    const best = list.find((x) => x.syncedLyrics) ?? list.find((x) => x.plainLyrics);
    if (!best) return null;
    return {
      syncedLyrics: best.syncedLyrics ?? '',
      plainLyrics: best.plainLyrics ?? '',
      source: 'LRCLIB',
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchOnlineCoverArtToTemp(
  artist: string,
  album: string
): Promise<string | null> {
  if (!artist.trim() || !album.trim()) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const q = encodeURIComponent(`release:"${album}" AND artist:"${artist}"`);
    const mbRes = await fetch(
      `https://musicbrainz.org/ws/2/release/?query=${q}&fmt=json&limit=3`,
      {
        signal: controller.signal,
        headers: {
          'User-Agent': 'Kuro/1.0.0 (local-desktop-app)',
        },
      }
    );
    if (!mbRes.ok) return null;
    const mbJson = (await mbRes.json()) as {
      releases?: Array<{ id: string }>;
    };
    const releases = mbJson.releases ?? [];
    for (const rel of releases) {
      if (!rel?.id) continue;
      const caaRes = await fetch(
        `https://coverartarchive.org/release/${rel.id}/front-500`,
        {
          signal: controller.signal,
          headers: { 'User-Agent': 'Kuro/1.0.0' },
        }
      ).catch(() => null);
      if (!caaRes || !caaRes.ok) continue;
      const arr = new Uint8Array(await caaRes.arrayBuffer());
      if (arr.byteLength < 256) continue;

      const tmpFile = path.join(
        os.tmpdir(),
        `am_cover_${rel.id}_${crypto.randomUUID()}.jpg`
      );
      await fs.writeFile(tmpFile, arr);
      return tmpFile;
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
