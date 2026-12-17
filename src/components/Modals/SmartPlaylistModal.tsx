import React, { useEffect, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import type { SmartPlaylistRules, SmartRule } from '../../types/player';
import { useLibraryStore } from '../../store/useLibraryStore';
import { useSettingsStore } from '../../store/useSettingsStore';

const FIELD_OPTIONS = [
  { value: 'title', label: 'Title', type: 'text' },
  { value: 'artist', label: 'Artist', type: 'text' },
  { value: 'albumArtist', label: 'Album Artist', type: 'text' },
  { value: 'album', label: 'Album', type: 'text' },
  { value: 'genre', label: 'Genre', type: 'text' },
  { value: 'composer', label: 'Composer', type: 'text' },
  { value: 'year', label: 'Year', type: 'int' },
  { value: 'rating', label: 'Rating (0–100)', type: 'int' },
  { value: 'playCount', label: 'Play Count', type: 'int' },
  { value: 'skipCount', label: 'Skip Count', type: 'int' },
  { value: 'bpm', label: 'BPM', type: 'int' },
  { value: 'loved', label: 'Favorite', type: 'bool' },
  { value: 'lossless', label: 'Lossless Audio', type: 'bool' },
  { value: 'dateAdded', label: 'Date Added (days ago)', type: 'date' },
  { value: 'lastPlayedAt', label: 'Last Played (days ago)', type: 'date' },
] as const;

function operatorsForField(field: string) {
  const kind = FIELD_OPTIONS.find((f) => f.value === field)?.type ?? 'text';
  if (kind === 'int') {
    return [
      { value: 'is', label: 'equals' },
      { value: 'is_not', label: 'does not equal' },
      { value: 'gt', label: 'greater than' },
      { value: 'gte', label: 'at least' },
      { value: 'lt', label: 'less than' },
      { value: 'between', label: 'in the range' },
    ];
  }
  if (kind === 'bool') {
    return [
      { value: 'is_true', label: 'is true' },
      { value: 'is_false', label: 'is false' },
    ];
  }
  if (kind === 'date') {
    return [
      { value: 'in_last_days', label: 'in the last N days' },
      { value: 'not_in_last_days', label: 'not in the last N days' },
    ];
  }
  return [
    { value: 'contains', label: 'contains' },
    { value: 'not_contains', label: 'does not contain' },
    { value: 'is', label: 'is' },
    { value: 'is_not', label: 'is not' },
    { value: 'starts_with', label: 'begins with' },
    { value: 'ends_with', label: 'ends with' },
  ];
}

export const SmartPlaylistModal: React.FC = () => {
  const modal = useSettingsStore((s) => s.smartPlaylistModal);
  const setModal = useSettingsStore((s) => s.setSmartPlaylistModal);
  const playlists = useLibraryStore((s) => s.playlists);
  const refreshPlaylists = useLibraryStore((s) => s.refreshPlaylists);
  const navigate = useLibraryStore((s) => s.navigate);

  const [name, setName] = useState('New Smart Playlist');
  const [matchMode, setMatchMode] = useState<'all' | 'any'>('all');
  const [rules, setRules] = useState<SmartRule[]>([
    { field: 'genre', operator: 'contains', value: '' },
  ]);
  const [limitEnabled, setLimitEnabled] = useState(false);
  const [limitCount, setLimitCount] = useState(25);
  const [limitOrderBy, setLimitOrderBy] = useState('most_played');
  const [previewCount, setPreviewCount] = useState<number | null>(null);

  useEffect(() => {
    if (!modal) return;
    if (modal.mode === 'edit') {
      const existing = playlists.find((p) => p.id === modal.playlistId);
      if (existing) {
        setName(existing.name);
        try {
          const parsed = JSON.parse(existing.smartRulesJson) as SmartPlaylistRules;
          setMatchMode(parsed.matchMode ?? 'all');
          setRules(parsed.rules?.length ? parsed.rules : [{ field: 'genre', operator: 'contains', value: '' }]);
          setLimitEnabled(Boolean(parsed.limit?.enabled));
          setLimitCount(parsed.limit?.count ?? 25);
          setLimitOrderBy(parsed.limit?.orderBy ?? 'most_played');
        } catch {
          // keep defaults
        }
      }
    } else {
      setName('New Smart Playlist');
      setMatchMode('all');
      setRules([{ field: 'loved', operator: 'is_true', value: 'true' }]);
      setLimitEnabled(false);
      setLimitCount(25);
      setLimitOrderBy('most_played');
    }
  }, [modal, playlists]);

  const rulesJson = JSON.stringify({
    matchMode,
    rules,
    limit: {
      enabled: limitEnabled,
      count: limitCount,
      orderBy: limitOrderBy,
    },
  } satisfies SmartPlaylistRules);

  useEffect(() => {
    if (!modal) return;
    void window.playerAPI
      .evaluateSmartPlaylist(rulesJson)
      .then((res) => setPreviewCount(res.length))
      .catch(() => setPreviewCount(null));
  }, [modal, rulesJson]);

  if (!modal) return null;

  const handleSave = async () => {
    const cleanName = name.trim() || 'Smart Playlist';
    if (modal.mode === 'edit') {
      await window.playerAPI.updatePlaylist(modal.playlistId, cleanName, '', rulesJson);
      await refreshPlaylists();
      setModal(null);
    } else {
      const pid = await window.playerAPI.createPlaylist(cleanName, '', 'smart', null, rulesJson);
      await refreshPlaylists();
      setModal(null);
      navigate({ type: 'playlist', playlistId: pid });
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={modal.mode === 'edit' ? 'Edit Smart Playlist' : 'New Smart Playlist'}
      onClick={(e) => {
        if (e.target === e.currentTarget) setModal(null);
      }}
      className="fixed inset-0 z-[110] bg-black/55 backdrop-blur-md flex items-center justify-center p-4"
    >
      <div
        className="am-modal-pop w-full max-w-[660px] rounded-2xl border backdrop-blur-2xl shadow-2xl overflow-hidden"
        style={{
          background: 'var(--am-bg-elevated)',
          borderColor: 'var(--am-border-strong)',
        }}
      >
        <div
          className="px-5 py-3.5 border-b flex items-center justify-between"
          style={{ borderColor: 'var(--am-border)' }}
        >
          <h2 className="text-[15px] font-bold">
            {modal.mode === 'edit' ? 'Edit Smart Playlist' : 'New Smart Playlist'}
          </h2>
          <button
            onClick={() => setModal(null)}
            className="p-1 rounded-md text-[var(--am-text-secondary)] hover:text-[var(--am-text)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex items-center gap-3">
            <label className="text-xs font-semibold w-24 text-[var(--am-text-secondary)]">Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="flex-1 px-3 py-1.5 rounded-lg text-[13px] bg-[var(--am-bg-card)] border border-[var(--am-border)] outline-none focus:border-[var(--am-accent)]"
            />
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span>Match</span>
            <select
              value={matchMode}
              onChange={(e) => setMatchMode(e.target.value as 'all' | 'any')}
              className="px-2.5 py-1 rounded-lg bg-[var(--am-bg-card)] border border-[var(--am-border)] outline-none"
            >
              <option value="all">all</option>
              <option value="any">any</option>
            </select>
            <span>of the following rules:</span>
          </div>

          <div className="space-y-2 max-h-[230px] overflow-y-auto pr-1">
            {rules.map((r, idx) => {
              const kind = FIELD_OPTIONS.find((f) => f.value === r.field)?.type ?? 'text';
              const ops = operatorsForField(r.field);
              return (
                <div key={idx} className="flex items-center gap-2">
                  <select
                    value={r.field}
                    onChange={(e) => {
                      const nextField = e.target.value;
                      const nextOps = operatorsForField(nextField);
                      const copy = [...rules];
                      copy[idx] = {
                        field: nextField,
                        operator: nextOps[0].value,
                        value: nextField === 'loved' || nextField === 'lossless' ? 'true' : '',
                      };
                      setRules(copy);
                    }}
                    className="px-2.5 py-1.5 rounded-lg text-xs bg-[var(--am-bg-card)] border border-[var(--am-border)] outline-none"
                  >
                    {FIELD_OPTIONS.map((f) => (
                      <option key={f.value} value={f.value}>
                        {f.label}
                      </option>
                    ))}
                  </select>

                  <select
                    value={r.operator}
                    onChange={(e) => {
                      const copy = [...rules];
                      copy[idx] = { ...r, operator: e.target.value };
                      setRules(copy);
                    }}
                    className="px-2.5 py-1.5 rounded-lg text-xs bg-[var(--am-bg-card)] border border-[var(--am-border)] outline-none"
                  >
                    {ops.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>

                  {kind !== 'bool' && (
                    <input
                      type={kind === 'int' || kind === 'date' ? 'number' : 'text'}
                      value={r.value}
                      onChange={(e) => {
                        const copy = [...rules];
                        copy[idx] = { ...r, value: e.target.value };
                        setRules(copy);
                      }}
                      placeholder={kind === 'date' ? 'Days' : 'Value...'}
                      className="flex-1 px-2.5 py-1.5 rounded-lg text-xs bg-[var(--am-bg-card)] border border-[var(--am-border)] outline-none"
                    />
                  )}

                  {r.operator === 'between' && (
                    <input
                      type="number"
                      value={r.value2 ?? ''}
                      onChange={(e) => {
                        const copy = [...rules];
                        copy[idx] = { ...r, value2: e.target.value };
                        setRules(copy);
                      }}
                      placeholder="Max"
                      className="w-20 px-2.5 py-1.5 rounded-lg text-xs bg-[var(--am-bg-card)] border border-[var(--am-border)] outline-none"
                    />
                  )}

                  <button
                    onClick={() => setRules((prev) => prev.filter((_, i) => i !== idx))}
                    disabled={rules.length <= 1}
                    className="p-1.5 rounded-lg text-[var(--am-text-secondary)] hover:text-red-400 disabled:opacity-30"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>

          <button
            onClick={() =>
              setRules((prev) => [...prev, { field: 'genre', operator: 'contains', value: '' }])
            }
            className="text-xs font-semibold text-[var(--am-accent)] flex items-center gap-1 hover:underline"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Rule
          </button>

          {/* Limit */}
          <div
            className="pt-3 border-t flex flex-wrap items-center gap-2 text-xs"
            style={{ borderColor: 'var(--am-border)' }}
          >
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={limitEnabled}
                onChange={(e) => setLimitEnabled(e.target.checked)}
                className="accent-[var(--am-accent)]"
              />
              <span>Limit to</span>
            </label>
            <input
              type="number"
              min={1}
              max={5000}
              disabled={!limitEnabled}
              value={limitCount}
              onChange={(e) => setLimitCount(Number(e.target.value))}
              className="w-20 px-2 py-1 rounded-lg bg-[var(--am-bg-card)] border border-[var(--am-border)] disabled:opacity-40"
            />
            <span>items selected by</span>
            <select
              disabled={!limitEnabled}
              value={limitOrderBy}
              onChange={(e) => setLimitOrderBy(e.target.value)}
              className="px-2.5 py-1 rounded-lg bg-[var(--am-bg-card)] border border-[var(--am-border)] disabled:opacity-40"
            >
              <option value="most_played">Most Often Played</option>
              <option value="recently_added">Most Recently Added</option>
              <option value="recently_played">Most Recently Played</option>
              <option value="highest_rating">Highest Rating</option>
              <option value="random">Random</option>
              <option value="title">Title</option>
              <option value="artist">Artist</option>
            </select>
          </div>
        </div>

        <div
          className="px-5 py-3.5 border-t flex items-center justify-between"
          style={{ borderColor: 'var(--am-border)' }}
        >
          <span className="text-xs text-[var(--am-text-secondary)]">
            {previewCount !== null ? `${previewCount} matching tracks` : ''}
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setModal(null)}
              className="px-4 py-1.5 rounded-lg bg-[var(--am-bg-card)] text-xs font-medium"
            >
              Cancel
            </button>
            <button
              onClick={() => void handleSave()}
              className="px-5 py-1.5 rounded-lg bg-[var(--am-accent)] hover:bg-[var(--am-accent-hover)] text-[var(--am-accent-fg)] text-xs font-semibold"
            >
              OK
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
