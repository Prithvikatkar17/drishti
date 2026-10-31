'use client';

import React from 'react';
import { Menu, Sparkles, Command, ShieldCheck } from 'lucide-react';
import { GithubIcon } from '@/components/common/GithubIcon';
import { NavSection } from '@/types';

interface HeaderProps {
  currentSection: NavSection;
  onOpenMobileSidebar: () => void;
  onQuickFocusInput: () => void;
  isBackendConnected?: boolean | null;
}

export const Header: React.FC<HeaderProps> = ({
  currentSection,
  onOpenMobileSidebar,
  onQuickFocusInput,
  isBackendConnected = false,
}) => {
  const titles: Record<NavSection, { title: string; subtitle: string }> = {
    dashboard: {
      title: 'Repository Dashboard',
      subtitle: 'Inspect codebases, understand architecture & query AI',
    },
    explore: {
      title: 'Explore Repository',
      subtitle: 'Code hierarchy, dependency maps and symbol graphs',
    },
    recent: {
      title: 'Recent Projects',
      subtitle: 'Previously analyzed open source & private repositories',
    },
    settings: {
      title: 'Settings & Integrations',
      subtitle: 'Configure GitHub personal tokens and LLM API keys',
    },
  };

  const info = titles[currentSection] || titles.dashboard;

  return (
    <header className="sticky top-0 z-30 h-16 bg-[#080B11]/90 backdrop-blur-md border-b border-slate-800/80 px-4 sm:px-6 lg:px-8 flex items-center justify-between">
      {/* Left: Mobile trigger & view title */}
      <div className="flex items-center gap-3">
        <button
          onClick={onOpenMobileSidebar}
          className="lg:hidden p-2 rounded-xl text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors"
          aria-label="Open sidebar"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-sm sm:text-base font-semibold text-slate-100 font-sans tracking-tight">
              {info.title}
            </h1>
            <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-mono font-medium px-2 py-0.5 rounded-full bg-indigo-950/60 text-indigo-300 border border-indigo-800/50">
              <Sparkles className="w-3 h-3 text-indigo-400" />
              AI Explorer
            </span>
          </div>
          <p className="hidden md:block text-[11px] text-slate-400">
            {info.subtitle}
          </p>
        </div>
      </div>

      {/* Right: Quick actions & status */}
      <div className="flex items-center gap-2 sm:gap-3">
        {/* Quick Focus Shortcut Button */}
        <button
          onClick={onQuickFocusInput}
          className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-900/80 border border-slate-800 text-xs text-slate-400 hover:text-slate-200 hover:border-slate-700 transition-colors"
          title="Press / or click to focus repository input"
        >
          <Command className="w-3.5 h-3.5 text-slate-500" />
          <span>Analyze repo</span>
          <kbd className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-400">
            /
          </kbd>
        </button>

        {/* Operational Status Badge */}
        <div
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] border ${
            isBackendConnected
              ? 'bg-emerald-950/40 border-emerald-800/40 text-emerald-300'
              : 'bg-slate-900 border-slate-800 text-slate-300'
          }`}
        >
          <ShieldCheck
            className={`w-3.5 h-3.5 ${
              isBackendConnected ? 'text-emerald-400' : 'text-amber-400'
            }`}
          />
          <span className="hidden sm:inline">
            {isBackendConnected ? 'Backend Online (FastAPI)' : 'Backend Offline (:8000)'}
          </span>
          <span className="sm:hidden">
            {isBackendConnected ? 'Online' : 'Offline'}
          </span>
        </div>

        {/* GitHub link button */}
        <a
          href="https://github.com"
          target="_blank"
          rel="noopener noreferrer"
          className="p-2 rounded-xl text-slate-400 hover:text-slate-200 hover:bg-slate-800/80 transition-colors"
          aria-label="GitHub"
        >
          <GithubIcon className="w-4 h-4" />
        </a>
      </div>
    </header>
  );
};
