import React from 'react';
import { ListMusic, Quote, X } from 'lucide-react';
import { useSettingsStore, type StudioTab } from '../../store/useSettingsStore';
import { LyricsDrawer } from '../Drawers/LyricsDrawer';
import { QueueDrawer } from '../Drawers/QueueDrawer';

export const StudioPanel: React.FC = () => {
  const studioPanelOpen = useSettingsStore((s) => s.studioPanelOpen);
  const studioTab = useSettingsStore((s) => s.studioTab);
  const setStudioTab = useSettingsStore((s) => s.setStudioTab);
  const setStudioPanelOpen = useSettingsStore((s) => s.setStudioPanelOpen);

  if (!studioPanelOpen) return null;

  return (
    <aside
      className="am-drawer-in w-[318px] shrink-0 h-full border-l backdrop-blur-md transform-gpu flex flex-col overflow-hidden"
      style={{
        background: 'var(--am-sidebar)',
        borderColor: 'var(--am-border)',
      }}
    >
      {/* Clean 2-Tab Header: Lyrics | Queue */}
      <div className="px-3 pt-2.5 pb-2 flex items-center justify-between gap-2 shrink-0">
        <div className="flex-1 grid grid-cols-2 gap-0.5 p-0.5 rounded-lg bg-[var(--am-bg-card)]">
          {(
            [
              { id: 'lyrics', label: 'Lyrics', icon: Quote },
              { id: 'queue', label: 'Playing Next', icon: ListMusic },
            ] as { id: StudioTab; label: string; icon: React.ComponentType<{ className?: string }> }[]
          ).map((t) => {
            const Icon = t.icon;
            const active = studioTab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setStudioTab(t.id)}
                className={`py-1 px-2 rounded-md text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                  active
                    ? 'bg-[var(--am-accent)] text-[var(--am-accent-fg)] shadow-sm'
                    : 'text-[var(--am-text-secondary)] hover:text-[var(--am-text)]'
                }`}
              >
                <Icon className="w-3 h-3" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        <button
          onClick={() => setStudioPanelOpen(false)}
          title="Close Panel"
          className="p-1.5 rounded-lg text-[var(--am-text-secondary)] hover:text-[var(--am-text)] hover:bg-[var(--am-bg-card-hover)] transition-colors"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Tab Body */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        {studioTab === 'lyrics' ? <LyricsDrawer embedded /> : <QueueDrawer embedded />}
      </div>
    </aside>
  );
};
