import React, { useEffect, useRef, useState } from 'react';
import { ImagePlus, X } from 'lucide-react';
import { useLibraryStore } from '../../store/useLibraryStore';
import { usePlayerStore } from '../../store/usePlayerStore';
import { useQueueStore } from '../../store/useQueueStore';
import { useSettingsStore } from '../../store/useSettingsStore';
import { formatDurationMs, formatSampleRate } from '../../utils/format';
import { Artwork } from '../Common/Artwork';

type Tab = 'details' | 'artwork' | 'lyrics' | 'sorting' | 'file';

export const GetInfoModal: React.FC = () => {
  const tracks = useSettingsStore((s) => s.getInfoTracks);
  const setTracks = useSettingsStore((s) => s.setGetInfoTracks);
  const refreshAll = useLibraryStore((s) => s.refreshAll);
  const updateTrackInQueue = useQueueStore((s) => s.updateTrackInQueue);

  const [tab, setTab] = useState<Tab>('details');
  const [saving, setSaving] = useState(false);
  const [writeToFile, setWriteToFile] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [albumArtist, setAlbumArtist] = useState('');
  const [album, setAlbum] = useState('');
  const [genre, setGenre] = useState('');
  const [composer, setComposer] = useState('');
  const [grouping, setGrouping] = useState('');
  const [year, setYear] = useState('');
  const [trackNum, setTrackNum] = useState('');
  const [trackTotal, setTrackTotal] = useState('');
  const [discNum, setDiscNum] = useState('');
  const [discTotal, setDiscTotal] = useState('');
  const [bpm, setBpm] = useState('');
  const [comment, setComment] = useState('');
  const [compilation, setCompilation] = useState(false);
  const [compilationMixed, setCompilationMixed] = useState(false);
  const [compilationTouched, setCompilationTouched] = useState(false);
  const dirtyRef = useRef<Set<string>>(new Set());

  const [sortTitle, setSortTitle] = useState('');
  const [sortArtist, setSortArtist] = useState('');
  const [sortAlbumArtist, setSortAlbumArtist] = useState('');
  const [sortAlbum, setSortAlbum] = useState('');

  const [lyricsPlain, setLyricsPlain] = useState('');
  const [lyricsSyncedLrc, setLyricsSyncedLrc] = useState('');
  const [artworkFilePath, setArtworkFilePath] = useState('');

  useEffect(() => {
    if (!tracks || tracks.length === 0) return;
    setTab('details');
    setErrorMsg('');
    setArtworkFilePath('');
    dirtyRef.current = new Set();
    const first = tracks[0];
    const multi = tracks.length > 1;

    setTitle(multi ? '' : first.title);
    setArtist(tracks.every((t) => t.artist === first.artist) ? first.artist : '');
    setAlbumArtist(tracks.every((t) => t.albumArtist === first.albumArtist) ? first.albumArtist : '');
    setAlbum(tracks.every((t) => t.album === first.album) ? first.album : '');
    setGenre(tracks.every((t) => t.genre === first.genre) ? first.genre : '');
    setComposer(tracks.every((t) => t.composer === first.composer) ? first.composer : '');
    setGrouping(tracks.every((t) => t.grouping === first.grouping) ? first.grouping : '');
    setYear(tracks.every((t) => t.year === first.year) && first.year ? String(first.year) : '');
    setTrackNum(multi ? '' : first.trackNumber ? String(first.trackNumber) : '');
    setTrackTotal(tracks.every((t) => t.trackTotal === first.trackTotal) && first.trackTotal ? String(first.trackTotal) : '');
    setDiscNum(tracks.every((t) => t.discNumber === first.discNumber) ? String(first.discNumber) : '');
    setDiscTotal(tracks.every((t) => t.discTotal === first.discTotal) ? String(first.discTotal) : '');
    setBpm(tracks.every((t) => t.bpm === first.bpm) && first.bpm ? String(first.bpm) : '');
    setComment(tracks.every((t) => t.comment === first.comment) ? first.comment : '');
    const allCompSame = tracks.every((t) => t.compilation === first.compilation);
    setCompilation(allCompSame ? first.compilation : false);
    setCompilationMixed(!allCompSame);
    setCompilationTouched(false);

    setSortTitle(multi ? '' : first.sortTitle);
    setSortArtist(tracks.every((t) => t.sortArtist === first.sortArtist) ? first.sortArtist : '');
    setSortAlbumArtist(tracks.every((t) => t.sortAlbumArtist === first.sortAlbumArtist) ? first.sortAlbumArtist : '');
    setSortAlbum(tracks.every((t) => t.sortAlbum === first.sortAlbum) ? first.sortAlbum : '');

    setLyricsPlain(multi ? '' : first.lyricsPlain);
    setLyricsSyncedLrc(multi ? '' : first.lyricsSyncedLrc);
  }, [tracks]);

  if (!tracks || tracks.length === 0) return null;

  const first = tracks[0];
  const multi = tracks.length > 1;
  const markDirty = (field: string) => {
    dirtyRef.current.add(field);
  };

  const handleSave = async () => {
    setSaving(true);
    setErrorMsg('');
    try {
      const dirty = dirtyRef.current;
      for (const t of tracks) {
        const payload: Record<string, unknown> = {};
        if (!multi && dirty.has('title') && title.trim()) payload.title = title;
        if (dirty.has('artist')) payload.artist = artist.trim() || 'Unknown Artist';
        if (dirty.has('albumArtist')) payload.albumArtist = albumArtist;
        if (dirty.has('album')) payload.album = album.trim() || 'Unknown Album';
        if (dirty.has('genre')) payload.genre = genre;
        if (dirty.has('composer')) payload.composer = composer;
        if (dirty.has('grouping')) payload.grouping = grouping;
        if (dirty.has('year')) payload.year = year.trim() ? Number(year) : 0;
        if (!multi && dirty.has('trackNum')) payload.trackNumber = trackNum.trim() ? Number(trackNum) : 0;
        if (dirty.has('trackTotal')) payload.trackTotal = trackTotal.trim() ? Number(trackTotal) : 0;
        if (dirty.has('discNum')) payload.discNumber = discNum.trim() ? Math.max(1, Number(discNum)) : 1;
        if (dirty.has('discTotal')) payload.discTotal = discTotal.trim() ? Math.max(1, Number(discTotal)) : 1;
        if (dirty.has('bpm')) payload.bpm = bpm.trim() ? Number(bpm) : 0;
        if (dirty.has('comment')) payload.comment = comment;
        if (compilationTouched) payload.compilation = compilation;

        if (!multi && dirty.has('sortTitle')) payload.sortTitle = sortTitle;
        if (dirty.has('sortArtist')) payload.sortArtist = sortArtist;
        if (dirty.has('sortAlbumArtist')) payload.sortAlbumArtist = sortAlbumArtist;
        if (dirty.has('sortAlbum')) payload.sortAlbum = sortAlbum;

        if (!multi) {
          if (dirty.has('lyricsPlain')) payload.lyricsPlain = lyricsPlain;
          if (dirty.has('lyricsSyncedLrc')) payload.lyricsSyncedLrc = lyricsSyncedLrc;
        }
        if (artworkFilePath) {
          payload.artworkFilePath = artworkFilePath;
        }

        if (Object.keys(payload).length > 0) {
          const updated = await window.playerAPI.updateTrackMetadata(t.id, payload, writeToFile);
          if (updated) updateTrackInQueue(updated);
        }
      }
      await refreshAll();
      usePlayerStore.getState().syncMiniSnapshot();
      setTracks(null);
    } catch (e) {
      setErrorMsg(String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={multi ? `${tracks.length} Items Selected` : first.title}
      onClick={(e) => {
        if (e.target === e.currentTarget) setTracks(null);
      }}
      className="fixed inset-0 z-[110] bg-black/55 backdrop-blur-md flex items-center justify-center p-4"
    >
      <div
        className="am-modal-pop w-full max-w-[580px] rounded-2xl border backdrop-blur-2xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
        style={{
          background: 'var(--am-bg-elevated)',
          borderColor: 'var(--am-border-strong)',
        }}
      >
        {/* Header */}
        <div
          className="px-5 py-3.5 border-b flex items-center justify-between"
          style={{ borderColor: 'var(--am-border)' }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <Artwork artHash={first.artHash} alt={first.album} className="w-10 h-10 border border-[var(--am-border)]" rounded="rounded-lg" />
            <div className="min-w-0">
              <div className="text-[14px] font-bold truncate">
                {multi ? `${tracks.length} Items Selected` : first.title}
              </div>
              <div className="text-[11.5px] text-[var(--am-text-secondary)] truncate">
                {multi ? 'Batch Metadata Editor' : `${first.artist} — ${first.album}`}
              </div>
            </div>
          </div>
          <button
            onClick={() => setTracks(null)}
            className="p-1 rounded-md text-[var(--am-text-secondary)] hover:text-[var(--am-text)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div
          className="px-5 pt-2.5 flex items-center gap-1 border-b"
          style={{ borderColor: 'var(--am-border)' }}
        >
          {(['details', 'artwork', 'lyrics', 'sorting', 'file'] as Tab[])
            .filter((t) => !(multi && (t === 'lyrics' || t === 'file')))
            .map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={`px-3.5 py-2 text-[12px] font-semibold capitalize border-b-2 transition-colors ${
                  tab === t
                    ? 'border-[var(--am-accent)] text-[var(--am-text)]'
                    : 'border-transparent text-[var(--am-text-secondary)] hover:text-[var(--am-text)]'
                }`}
              >
                {t}
              </button>
            ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3 text-[12.5px]">
          {tab === 'details' && (
            <>
              {!multi && (
                <Field
                  label="Title"
                  value={title}
                  onChange={(v) => {
                    markDirty('title');
                    setTitle(v);
                  }}
                />
              )}
              <Field
                label="Artist"
                value={artist}
                onChange={(v) => {
                  markDirty('artist');
                  setArtist(v);
                }}
              />
              <Field
                label="Album"
                value={album}
                onChange={(v) => {
                  markDirty('album');
                  setAlbum(v);
                }}
              />
              <Field
                label="Album Artist"
                value={albumArtist}
                onChange={(v) => {
                  markDirty('albumArtist');
                  setAlbumArtist(v);
                }}
              />
              <Field
                label="Composer"
                value={composer}
                onChange={(v) => {
                  markDirty('composer');
                  setComposer(v);
                }}
              />
              <Field
                label="Genre"
                value={genre}
                onChange={(v) => {
                  markDirty('genre');
                  setGenre(v);
                }}
              />
              <Field
                label="Grouping"
                value={grouping}
                onChange={(v) => {
                  markDirty('grouping');
                  setGrouping(v);
                }}
              />

              <div className="grid grid-cols-2 gap-3 pt-1">
                <Field
                  label="Year"
                  value={year}
                  onChange={(v) => {
                    markDirty('year');
                    setYear(v);
                  }}
                  type="number"
                />
                <Field
                  label="BPM"
                  value={bpm}
                  onChange={(v) => {
                    markDirty('bpm');
                    setBpm(v);
                  }}
                  type="number"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex items-center gap-2">
                  <span className="w-24 text-right text-[var(--am-text-secondary)] shrink-0">Track</span>
                  <input
                    type="number"
                    value={trackNum}
                    disabled={multi}
                    onChange={(e) => {
                      markDirty('trackNum');
                      setTrackNum(e.target.value);
                    }}
                    className="w-16 px-2 py-1 rounded bg-[var(--am-bg-card)] border border-[var(--am-border)]"
                  />
                  <span>of</span>
                  <input
                    type="number"
                    value={trackTotal}
                    onChange={(e) => {
                      markDirty('trackTotal');
                      setTrackTotal(e.target.value);
                    }}
                    className="w-16 px-2 py-1 rounded bg-[var(--am-bg-card)] border border-[var(--am-border)]"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-16 text-right text-[var(--am-text-secondary)] shrink-0">Disc</span>
                  <input
                    type="number"
                    value={discNum}
                    onChange={(e) => {
                      markDirty('discNum');
                      setDiscNum(e.target.value);
                    }}
                    className="w-16 px-2 py-1 rounded bg-[var(--am-bg-card)] border border-[var(--am-border)]"
                  />
                  <span>of</span>
                  <input
                    type="number"
                    value={discTotal}
                    onChange={(e) => {
                      markDirty('discTotal');
                      setDiscTotal(e.target.value);
                    }}
                    className="w-16 px-2 py-1 rounded bg-[var(--am-bg-card)] border border-[var(--am-border)]"
                  />
                </div>
              </div>

              <Field
                label="Comments"
                value={comment}
                onChange={(v) => {
                  markDirty('comment');
                  setComment(v);
                }}
              />

              <div className="flex items-center gap-2 pl-[104px] pt-1">
                <input
                  id="comp-chk"
                  type="checkbox"
                  ref={(el) => {
                    if (el) el.indeterminate = compilationMixed && !compilationTouched;
                  }}
                  checked={compilation}
                  onChange={(e) => {
                    setCompilationMixed(false);
                    setCompilationTouched(true);
                    setCompilation(e.target.checked);
                  }}
                  className="accent-[var(--am-accent)]"
                />
                <label htmlFor="comp-chk" className="cursor-pointer">
                  Album is a compilation of songs by various artists
                </label>
              </div>
            </>
          )}

          {tab === 'artwork' && (
            <div className="flex flex-col items-center gap-4 py-4">
              <Artwork
                artHash={first.artHash}
                alt={first.album}
                size="full"
                className="w-52 h-52 shadow-xl"
                rounded="rounded-2xl"
              />
              {artworkFilePath && (
                <div className="text-xs text-[var(--am-accent)] truncate max-w-full">
                  Selected: {artworkFilePath}
                </div>
              )}
              <button
                onClick={async () => {
                  const file = await window.playerAPI.pickImageFile();
                  if (file) setArtworkFilePath(file);
                }}
                className="px-4 py-2 rounded-xl bg-[var(--am-bg-card)] hover:bg-[var(--am-bg-card-hover)] border border-[var(--am-border)] flex items-center gap-2 font-medium"
              >
                <ImagePlus className="w-4 h-4" />
                Choose Cover Image...
              </button>
            </div>
          )}

          {tab === 'lyrics' && !multi && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[var(--am-text-secondary)] mb-1">
                  Synced Lyrics (.lrc format)
                </label>
                <textarea
                  rows={6}
                  value={lyricsSyncedLrc}
                  onChange={(e) => {
                    markDirty('lyricsSyncedLrc');
                    setLyricsSyncedLrc(e.target.value);
                  }}
                  placeholder="[00:12.34]Line of lyrics..."
                  className="w-full p-2.5 rounded-xl bg-[var(--am-bg-card)] border border-[var(--am-border)] font-mono text-xs outline-none focus:border-[var(--am-accent)]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[var(--am-text-secondary)] mb-1">
                  Plain Lyrics
                </label>
                <textarea
                  rows={6}
                  value={lyricsPlain}
                  onChange={(e) => {
                    markDirty('lyricsPlain');
                    setLyricsPlain(e.target.value);
                  }}
                  className="w-full p-2.5 rounded-xl bg-[var(--am-bg-card)] border border-[var(--am-border)] text-xs outline-none focus:border-[var(--am-accent)]"
                />
              </div>
            </div>
          )}

          {tab === 'sorting' && (
            <div className="space-y-3">
              {!multi && (
                <Field
                  label="Sort Title"
                  value={sortTitle}
                  onChange={(v) => {
                    markDirty('sortTitle');
                    setSortTitle(v);
                  }}
                />
              )}
              <Field
                label="Sort Artist"
                value={sortArtist}
                onChange={(v) => {
                  markDirty('sortArtist');
                  setSortArtist(v);
                }}
              />
              <Field
                label="Sort Album Artist"
                value={sortAlbumArtist}
                onChange={(v) => {
                  markDirty('sortAlbumArtist');
                  setSortAlbumArtist(v);
                }}
              />
              <Field
                label="Sort Album"
                value={sortAlbum}
                onChange={(v) => {
                  markDirty('sortAlbum');
                  setSortAlbum(v);
                }}
              />
            </div>
          )}

          {tab === 'file' && !multi && (
            <div className="space-y-2.5 p-2">
              <InfoRow label="Kind" value={first.lossless ? `${first.codec} Lossless` : first.codec} />
              <InfoRow label="Duration" value={formatDurationMs(first.durationMs)} />
              <InfoRow label="Bit Rate" value={`${first.bitrateKbps} kbps`} />
              <InfoRow
                label="Sample Rate"
                value={`${formatSampleRate(first.sampleRate)} / ${first.bitDepth}-bit`}
              />
              <InfoRow label="Play Count" value={String(first.playCount)} />
              <InfoRow label="Skip Count" value={String(first.skipCount)} />
              <InfoRow
                label="Loudness"
                value={
                  typeof first.r128IntegratedLufs === 'number'
                    ? `${first.r128IntegratedLufs.toFixed(2)} LUFS`
                    : typeof first.replaygainTrackDb === 'number'
                      ? `${first.replaygainTrackDb.toFixed(2)} dB (ReplayGain)`
                      : 'Not analyzed'
                }
              />
              <InfoRow label="Location" value={first.path} />
            </div>
          )}

          {errorMsg && <div className="text-xs text-red-400 pt-1">{errorMsg}</div>}
        </div>

        {/* Footer */}
        <div
          className="px-5 py-3.5 border-t flex items-center justify-between"
          style={{ borderColor: 'var(--am-border)' }}
        >
          <label className="flex items-center gap-2 text-xs text-[var(--am-text-secondary)] cursor-pointer">
            <input
              type="checkbox"
              checked={writeToFile}
              onChange={(e) => setWriteToFile(e.target.checked)}
              className="accent-[var(--am-accent)]"
            />
            Write tags directly to audio file
          </label>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setTracks(null)}
              className="px-4 py-1.5 rounded-lg bg-[var(--am-bg-card)] text-xs font-medium"
            >
              Cancel
            </button>
            <button
              disabled={saving}
              onClick={() => void handleSave()}
              className="px-5 py-1.5 rounded-lg bg-[var(--am-accent)] hover:bg-[var(--am-accent-hover)] disabled:opacity-50 text-[var(--am-accent-fg)] text-xs font-semibold"
            >
              {saving ? 'Saving...' : 'OK'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

const Field: React.FC<{
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
}> = ({ label, value, onChange, type = 'text' }) => (
  <div className="flex items-center gap-3">
    <label className="w-24 text-right text-[var(--am-text-secondary)] shrink-0">{label}</label>
    <input
      type={type}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="flex-1 px-2.5 py-1.5 rounded-lg bg-[var(--am-bg-card)] border border-[var(--am-border)] outline-none focus:border-[var(--am-accent)]"
    />
  </div>
);

const InfoRow: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="flex items-start gap-4">
    <span className="w-28 text-right text-[var(--am-text-secondary)] shrink-0">{label}</span>
    <span className="flex-1 break-all select-text">{value}</span>
  </div>
);
