import React, { useMemo, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { usePlayerStore } from '../../store/usePlayerStore';
import { useSettingsStore } from '../../store/useSettingsStore';
import { EQ_BAND_LABELS } from '../../utils/eqPresets';

export const EqualizerModal: React.FC = () => {
  const open = useSettingsStore((s) => s.eqModalOpen);
  const setOpen = useSettingsStore((s) => s.setEqModalOpen);

  const eqEnabled = usePlayerStore((s) => s.eqEnabled);
  const eqPreampDb = usePlayerStore((s) => s.eqPreampDb);
  const eqBands = usePlayerStore((s) => s.eqBands);
  const eqPresets = usePlayerStore((s) => s.eqPresets);
  const activePresetName = usePlayerStore((s) => s.activePresetName);
  const crossfadeSec = usePlayerStore((s) => s.crossfadeSec);
  const soundCheckEnabled = usePlayerStore((s) => s.soundCheckEnabled);

  const setEqualizer = usePlayerStore((s) => s.setEqualizer);
  const setCrossfade = usePlayerStore((s) => s.setCrossfade);
  const setSoundCheck = usePlayerStore((s) => s.setSoundCheck);
  const saveCustomEqPreset = usePlayerStore((s) => s.saveCustomEqPreset);
  const deleteCustomEqPreset = usePlayerStore((s) => s.deleteCustomEqPreset);

  const [newPresetName, setNewPresetName] = useState('');
  const [savingPreset, setSavingPreset] = useState(false);

  const curvePath = useMemo(() => {
    const w = 440;
    const h = 64;
    const pts = eqBands.map((db, idx) => {
      const x = (idx / 9) * (w - 20) + 10;
      const y = h / 2 - (db / 12) * (h / 2 - 6);
      return [x, y] as const;
    });
    return pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  }, [eqBands]);

  if (!open) return null;

  const activePresetObj = eqPresets.find((p) => p.name === activePresetName);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Equalizer & Audio DSP"
      onClick={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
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
        {/* Header */}
        <div
          className="px-5 py-3.5 border-b flex items-center justify-between"
          style={{ borderColor: 'var(--am-border)' }}
        >
          <div className="flex items-center gap-3">
            <h2 className="text-[15px] font-bold">Equalizer</h2>
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={eqEnabled}
                onChange={(e) => void setEqualizer(e.target.checked, eqPreampDb, eqBands)}
                className="accent-[var(--am-accent)]"
              />
              <span>On</span>
            </label>
          </div>
          <button
            onClick={() => setOpen(false)}
            className="p-1 rounded-md text-[var(--am-text-secondary)] hover:text-[var(--am-text)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Preset Selector */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <select
                value={activePresetName}
                onChange={(e) => {
                  const found = eqPresets.find((p) => p.name === e.target.value);
                  if (found) {
                    void setEqualizer(true, found.preampDb, found.bands, found.name);
                  }
                }}
                className="px-3 py-1.5 rounded-lg text-[13px] bg-[var(--am-bg-card)] border border-[var(--am-border)] outline-none"
              >
                {activePresetName === 'Manual' && <option value="Manual">Manual</option>}
                {eqPresets.map((p) => (
                  <option key={p.id} value={p.name}>
                    {p.name}
                  </option>
                ))}
              </select>

              {activePresetObj && !activePresetObj.isBuiltin && (
                <button
                  title="Delete Custom Preset"
                  onClick={() => void deleteCustomEqPreset(activePresetObj.id)}
                  className="p-1.5 rounded-lg bg-[var(--am-bg-card)] hover:bg-red-500/20 text-red-400"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {savingPreset ? (
              <div className="flex items-center gap-1.5">
                <input
                  autoFocus
                  type="text"
                  value={newPresetName}
                  onChange={(e) => setNewPresetName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && newPresetName.trim()) {
                      void saveCustomEqPreset(newPresetName.trim());
                      setNewPresetName('');
                      setSavingPreset(false);
                    }
                    if (e.key === 'Escape') setSavingPreset(false);
                  }}
                  placeholder="Preset name..."
                  className="px-2.5 py-1 rounded-lg text-xs bg-[var(--am-bg-card)] border border-[var(--am-accent)] outline-none"
                />
                <button
                  onClick={() => {
                    if (newPresetName.trim()) {
                      void saveCustomEqPreset(newPresetName.trim());
                      setNewPresetName('');
                      setSavingPreset(false);
                    }
                  }}
                  className="px-2.5 py-1 rounded-lg bg-[var(--am-accent)] text-[var(--am-accent-fg)] text-xs font-semibold"
                >
                  Save
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setSavingPreset(true)}
                  className="px-3 py-1.5 rounded-lg bg-[var(--am-bg-card)] hover:bg-[var(--am-bg-card-hover)] border border-[var(--am-border)] text-xs flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Save Preset
                </button>
                <button
                  onClick={() =>
                    void setEqualizer(eqEnabled, 0, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 'Flat')
                  }
                  className="px-3 py-1.5 rounded-lg bg-[var(--am-bg-card)] hover:bg-[var(--am-bg-card-hover)] border border-[var(--am-border)] text-xs"
                >
                  Reset
                </button>
              </div>
            )}
          </div>

          {/* SVG Frequency Curve */}
          <div className="rounded-xl bg-[var(--am-bg-card)] border border-[var(--am-border)] p-2">
            <svg viewBox="0 0 440 64" className="w-full h-14 overflow-visible">
              <line x1="10" y1="32" x2="430" y2="32" stroke="rgba(128,128,136,0.28)" strokeDasharray="3 3" />
              <path d={curvePath} fill="none" stroke="var(--am-accent)" strokeWidth="2.5" strokeLinecap="round" />
            </svg>
          </div>

          {/* Preamp + 10-Band Vertical Sliders */}
          <div className="flex items-end justify-between gap-2 pt-1">
            {/* Preamp */}
            <div className="flex flex-col items-center gap-2 pr-3 border-r border-[var(--am-border)]">
              <span className="text-[10px] tabular-nums text-[var(--am-text-secondary)]">
                {eqPreampDb > 0 ? `+${eqPreampDb.toFixed(1)}` : eqPreampDb.toFixed(1)}
              </span>
              <input
                type="range"
                min={-12}
                max={12}
                step={0.5}
                value={eqPreampDb}
                onChange={(e) =>
                  void setEqualizer(eqEnabled, Number(e.target.value), eqBands, 'Manual')
                }
                style={{ writingMode: 'vertical-lr', direction: 'rtl' }}
                className="h-36 accent-[var(--am-accent)] cursor-pointer"
              />
              <span className="text-[10px] font-semibold text-[var(--am-text-tertiary)]">
                Preamp
              </span>
            </div>

            {/* 10 Bands */}
            {EQ_BAND_LABELS.map((label, idx) => (
              <div key={label} className="flex flex-col items-center gap-2 flex-1">
                <span className="text-[10px] tabular-nums text-[var(--am-text-secondary)]">
                  {eqBands[idx] > 0 ? `+${eqBands[idx].toFixed(1)}` : eqBands[idx].toFixed(1)}
                </span>
                <input
                  type="range"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={eqBands[idx]}
                  onChange={(e) => {
                    const next = [...eqBands];
                    next[idx] = Number(e.target.value);
                    void setEqualizer(true, eqPreampDb, next, 'Manual');
                  }}
                  style={{ writingMode: 'vertical-lr', direction: 'rtl' }}
                  className="h-36 accent-[var(--am-accent)] cursor-pointer"
                />
                <span className="text-[10px] font-medium text-[var(--am-text-tertiary)]">
                  {label}
                </span>
              </div>
            ))}
          </div>

          {/* Crossfade & Sound Check */}
          <div
            className="pt-4 border-t grid grid-cols-1 sm:grid-cols-2 gap-4"
            style={{ borderColor: 'var(--am-border)' }}
          >
            <div className="rounded-xl p-3 bg-[var(--am-bg-card)] border border-[var(--am-border)] space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold">Crossfade Songs</span>
                <span className="tabular-nums text-[var(--am-text-secondary)]">
                  {crossfadeSec === 0 ? 'Off (Gapless)' : `${crossfadeSec} sec`}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={12}
                step={1}
                value={crossfadeSec}
                onChange={(e) => void setCrossfade(Number(e.target.value))}
                className="w-full accent-[var(--am-accent)] cursor-pointer"
              />
            </div>

            <div className="rounded-xl p-3 bg-[var(--am-bg-card)] border border-[var(--am-border)] flex items-center justify-between">
              <div>
                <div className="text-xs font-semibold">Loudness Normalization</div>
                <div className="text-[11px] text-[var(--am-text-secondary)]">
                  Normalize loudness (-16 LUFS)
                </div>
              </div>
              <input
                type="checkbox"
                checked={soundCheckEnabled}
                onChange={(e) => void setSoundCheck(e.target.checked)}
                className="w-4 h-4 accent-[var(--am-accent)] cursor-pointer"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
