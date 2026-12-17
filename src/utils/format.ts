import type { Track } from '../types/player';

export function formatTimeSec(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatDurationMs(ms: number): string {
  return formatTimeSec(Math.round(ms / 1000));
}

export function formatTotalDuration(ms: number): string {
  const totalMin = Math.round(ms / 60000);
  if (totalMin < 60) return `${totalMin} min`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return m > 0 ? `${h} hr ${m} min` : `${h} hr`;
}

export function artUrl(artHash: string, size: 'thumb' | 'full' = 'thumb'): string | null {
  if (!artHash) return null;
  if (artHash.startsWith('http://') || artHash.startsWith('https://')) {
    return artHash;
  }
  return `art://${size}/${artHash}`;
}

export function qualityBadgeForTrack(t: Pick<Track, 'lossless' | 'sampleRate' | 'bitDepth' | 'codec'>): {
  label: string;
  hiRes: boolean;
} | null {
  if (!t.lossless) return null;
  if (t.sampleRate > 48000 || t.bitDepth > 16) {
    return { label: 'Hi-Res Lossless', hiRes: true };
  }
  return { label: 'Lossless', hiRes: false };
}

export function formatSampleRate(hz: number): string {
  if (!hz) return '';
  const khz = hz / 1000;
  return Number.isInteger(khz) ? `${khz} kHz` : `${khz.toFixed(1)} kHz`;
}
