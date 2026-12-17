import React, { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Minus,
  PanelLeft,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { useLibraryStore } from '../../store/useLibraryStore';
import { useSettingsStore } from '../../store/useSettingsStore';
import catMusicGif from '../../assets/cat-music.gif';

interface TopBarProps {
  searchInputRef: React.RefObject<HTMLInputElement | null>;
}

export const TopBar: React.FC<TopBarProps> = ({ searchInputRef }) => {
  const nav = useLibraryStore((s) => s.nav);
  const backStack = useLibraryStore((s) => s.backStack);
  const forwardStack = useLibraryStore((s) => s.forwardStack);
  const goBack = useLibraryStore((s) => s.goBack);
  const goForward = useLibraryStore((s) => s.goForward);
  const navigate = useLibraryStore((s) => s.navigate);

  const sidebarCollapsed = useSettingsStore((s) => s.sidebarCollapsed);
  const toggleSidebarCollapsed = useSettingsStore((s) => s.toggleSidebarCollapsed);

  const [searchValue, setSearchValue] = useState('');

  const handleSearchChange = (val: string) => {
    setSearchValue(val);
    if (val.trim().length > 0) {
      navigate({ type: 'search', query: val });
    } else if (nav.type === 'search') {
      navigate({ type: 'home' });
    }
  };

  return (
    <header
      className="h-[48px] shrink-0 px-3 flex items-center justify-between gap-3 border-b backdrop-blur-md drag-region transform-gpu"
      style={{
        background: 'var(--am-toolbar)',
        borderColor: 'var(--am-border)',
      }}
    >
      {/* Left: Brand + Rail Toggle + History */}
      <div className="flex items-center gap-1.5 no-drag shrink-0">
        <button
          onClick={() => navigate({ type: 'home' })}
          className="px-2 py-1 rounded-lg flex items-center gap-2 hover:bg-[var(--am-bg-card-hover)] transition-colors"
          title="Home"
        >
          <img
            src={catMusicGif}
            alt="Kuro"
            className="w-6 h-6 rounded-md object-cover border border-[var(--am-border)] select-none"
          />
          <span className="text-[13px] font-semibold tracking-tight">kuro</span>
        </button>

        <button
          onClick={toggleSidebarCollapsed}
          title={sidebarCollapsed ? 'Expand Navigation (Ctrl+\\)' : 'Collapse Navigation (Ctrl+\\)'}
          className={`am-press p-1.5 rounded-lg transition-colors ml-0.5 ${
            sidebarCollapsed
              ? 'text-[var(--am-accent)] bg-[var(--am-accent-soft)]'
              : 'text-[var(--am-text-secondary)] hover:text-[var(--am-text)] hover:bg-[var(--am-bg-card-hover)]'
          }`}
        >
          <PanelLeft className="w-4 h-4" />
        </button>

        <div className="flex items-center rounded-lg bg-[var(--am-bg-card)] overflow-hidden">
          <button
            disabled={backStack.length === 0}
            onClick={goBack}
            title="Back"
            className="am-press px-2 py-1 text-[var(--am-text-secondary)] hover:text-[var(--am-text)] hover:bg-[var(--am-bg-card-hover)] disabled:opacity-25 disabled:pointer-events-none"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
            disabled={forwardStack.length === 0}
            onClick={goForward}
            title="Forward"
            className="am-press px-2 py-1 text-[var(--am-text-secondary)] hover:text-[var(--am-text)] hover:bg-[var(--am-bg-card-hover)] disabled:opacity-25 disabled:pointer-events-none"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Center: Command Search */}
      <div className="flex-1 flex items-center justify-center px-2 min-w-[180px]">
        <div
          className="no-drag w-full max-w-[440px] flex items-center gap-2 px-3 py-1.5 rounded-xl border focus-within:border-[var(--am-border-strong)] transition-colors shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]"
          style={{
            background: 'var(--am-lcd)',
            borderColor: 'var(--am-border)',
          }}
        >
          <Search className="w-3.5 h-3.5 text-[var(--am-text-tertiary)] shrink-0" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchValue}
            onChange={(e) => handleSearchChange(e.target.value)}
            placeholder="Search tracks, albums, artists..."
            className="w-full bg-transparent text-[12.5px] outline-none placeholder:text-[var(--am-text-tertiary)]"
          />
          {searchValue ? (
            <button
              onClick={() => handleSearchChange('')}
              className="text-[11px] text-[var(--am-text-secondary)] hover:text-[var(--am-text)] px-1"
              title="Clear Search"
            >
              ✕
            </button>
          ) : (
            <kbd className="hidden sm:inline-block px-1.5 py-[1px] text-[9.5px] font-mono rounded-md border border-[var(--am-border)] text-[var(--am-text-tertiary)]">
              Ctrl+K
            </kbd>
          )}
        </div>
      </div>

      {/* Right: Compact macOS-Colored Window Controls (Right-Aligned) */}
      <div className="group flex items-center gap-2 no-drag shrink-0 pr-1">
        <button
          title="Minimize"
          aria-label="Minimize"
          onClick={() => window.playerAPI.minimizeWindow()}
          className="w-3 h-3 rounded-full bg-[#FEBC2E] hover:brightness-105 ring-1 ring-black/20 flex items-center justify-center transition-transform active:scale-90"
        >
          <Minus className="w-2 h-2 text-black/75 stroke-[3] opacity-0 group-hover:opacity-100 transition-opacity" />
        </button>
        <button
          title="Maximize"
          aria-label="Maximize"
          onClick={() => window.playerAPI.maximizeWindow()}
          className="w-3 h-3 rounded-full bg-[#28C840] hover:brightness-105 ring-1 ring-black/20 flex items-center justify-center transition-transform active:scale-90"
        >
          <Plus className="w-2 h-2 text-black/75 stroke-[3] opacity-0 group-hover:opacity-100 transition-opacity" />
        </button>
        <button
          title="Close"
          aria-label="Close"
          onClick={() => window.playerAPI.closeWindow()}
          className="w-3 h-3 rounded-full bg-[#FF5F57] hover:brightness-105 ring-1 ring-black/20 flex items-center justify-center transition-transform active:scale-90"
        >
          <X className="w-2 h-2 text-black/75 stroke-[3] opacity-0 group-hover:opacity-100 transition-opacity" />
        </button>
      </div>
    </header>
  );
};
