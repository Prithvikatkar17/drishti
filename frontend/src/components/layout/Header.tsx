'use client';

import React from 'react';
import { Menu, Search, Sun, Moon } from 'lucide-react';
import { NavSection, BackendHealth } from '@/types';

interface HeaderProps {
  currentSection: NavSection;
  onOpenMobileSidebar: () => void;
  onQuickFocusInput?: () => void;
  isBackendConnected?: boolean | null;
  backendHealth?: BackendHealth | null;
  activeRepoName?: string;
  onClearRepo?: () => void;
  theme?: 'light' | 'dark';
  onToggleTheme?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  currentSection,
  onOpenMobileSidebar,
  onQuickFocusInput,
  isBackendConnected = false,
  backendHealth = null,
  activeRepoName,
  onClearRepo,
  theme = 'light',
  onToggleTheme,
}) => {
  const sectionTitles: Record<NavSection, string> = {
    dashboard: 'Overview',
    explore: 'Explore Repository',
    recent: 'Recent Projects',
    settings: 'Settings',
  };

  const statusTooltip = isBackendConnected
    ? `FastAPI ${backendHealth?.version ? `v${backendHealth.version}` : 'Online'} · GitHub: ${backendHealth?.github_token_configured ? '5,000 req/hr (Authenticated)' : '60 req/hr (Public)'
    } · Gemini AI: ${backendHealth?.llm_configured ? 'Configured' : 'Unset'}`
    : 'Backend API is offline';

  return (
    <header className="sticky top-0 z-30 h-12 bg-white/95 dark:bg-[#09090B]/95 backdrop-blur-md border-b border-zinc-200 dark:border-zinc-800/80 px-4 sm:px-6 flex items-center justify-between gap-3">
      {/* Left: Mobile trigger & clean breadcrumb */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          onClick={onOpenMobileSidebar}
          className="lg:hidden p-1.5 rounded-md text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800/80 transition-colors"
          aria-label="Open sidebar"
        >
          <Menu className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-2 text-xs font-sans min-w-0">
          {activeRepoName ? (
            <>
              <button
                onClick={onClearRepo}
                className="text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 transition-colors shrink-0"
              >
                Repositories
              </button>
              <span className="text-zinc-300 dark:text-zinc-600">/</span>
              <span className="font-medium text-zinc-950 dark:text-zinc-100 truncate">{activeRepoName}</span>
            </>
          ) : (
            <span className="font-medium text-zinc-950 dark:text-zinc-100">{sectionTitles[currentSection]}</span>
          )}
        </div>
      </div>

      {/* Right: Command trigger, theme toggle & consolidated status pill */}
      <div className="flex items-center gap-2 shrink-0">
        {onQuickFocusInput && (
          <button
            onClick={onQuickFocusInput}
            className="hidden sm:inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-zinc-50 dark:bg-[#0F0F12] hover:bg-zinc-100 dark:hover:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-sans text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 transition-colors"
            title="Focus repository input (⌘K or /)"
          >
            <Search className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500" />
            <span>Search or inspect repo...</span>
            <kbd className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-200/70 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 font-sans">
              ⌘K
            </kbd>
          </button>
        )}

        {onToggleTheme && (
          <button
            onClick={onToggleTheme}
            className="p-1.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors"
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          </button>
        )}

        <div
          className="bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 px-2.5 py-1 rounded-md text-xs font-sans text-zinc-700 dark:text-zinc-300 flex items-center gap-2"
          title={statusTooltip}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${isBackendConnected ? 'bg-emerald-500 dark:bg-emerald-400' : 'bg-amber-500 dark:bg-amber-400'
              }`}
          />
          <span>{isBackendConnected ? 'Engine Ready' : 'Engine Offline'}</span>
        </div>
      </div>
    </header>
  );
};
