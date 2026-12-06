import { Bell, Bookmark, FileCheck2, Moon, RefreshCw, Sun } from 'lucide-react';
import type { PortalSection } from './Header';

interface WorkspaceUtilityBarProps {
  activeSection: PortalSection;
  onNavigate: (section: PortalSection) => void;
  isDark: boolean;
  onToggleTheme: () => void;
  bookmarkCount: number;
  onOpenBookmarks: () => void;
  onFocusAlerts: () => void;
  onRefreshSync: () => void;
  refreshing: boolean;
}

export function WorkspaceUtilityBar({
  activeSection,
  onNavigate,
  isDark,
  onToggleTheme,
  bookmarkCount,
  onOpenBookmarks,
  onFocusAlerts,
  onRefreshSync,
  refreshing,
}: WorkspaceUtilityBarProps) {
  return (
    <div className="w-full mx-auto max-w-[1280px] px-4 sm:px-6 pt-3">
      <div className="glass-surface flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-2.5">
        {/* Section Quick Switcher including Answer Keys & Sync Refresh */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => onNavigate('answer-keys')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeSection === 'answer-keys'
                ? 'bg-blue-950 text-white dark:bg-amber-500 dark:text-slate-950'
                : 'bg-slate-100/80 text-slate-700 hover:bg-slate-200/80 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-700/80'
            }`}
          >
            <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Answer Keys</span>
          </button>

          <button
            type="button"
            onClick={onFocusAlerts}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100/80 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-200/80 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-700/80 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Bell className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Job Alerts</span>
          </button>

          <button
            type="button"
            onClick={onRefreshSync}
            disabled={refreshing}
            aria-label="Refresh open jobs feed"
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100/80 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-200/80 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-700/80 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{refreshing ? 'Syncing...' : 'Refresh Feed'}</span>
          </button>
        </div>

        {/* Visitor Tools: Bookmarks & Theme Toggle */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenBookmarks}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white/70 dark:bg-slate-900/70 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Bookmark className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            <span>Saved Jobs</span>
            <span className="font-mono-tabular text-xs font-semibold text-blue-900 dark:text-amber-400">
              ({bookmarkCount})
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white/70 dark:bg-slate-900/70 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isDark ? (
              <>
                <Sun className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                <span>Light Mode</span>
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5 text-blue-900" aria-hidden="true" />
                <span>Dark Mode</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
