'use client';

import React from 'react';
import { Menu } from 'lucide-react';
import { GithubIcon } from '@/components/common/GithubIcon';
import { NavSection } from '@/types';

interface HeaderProps {
  currentSection: NavSection;
  onOpenMobileSidebar: () => void;
  onQuickFocusInput?: () => void;
  isBackendConnected?: boolean | null;
}

export const Header: React.FC<HeaderProps> = ({
  currentSection,
  onOpenMobileSidebar,
  isBackendConnected = false,
}) => {
  const titles: Record<NavSection, { title: string; subtitle: string }> = {
    dashboard: {
      title: 'Repository Dashboard',
      subtitle: 'Analyze GitHub codebases, inspect architecture & explore AST topology',
    },
    explore: {
      title: 'Explore Repository',
      subtitle: 'Code hierarchy, dependency maps and symbol graphs',
    },
    recent: {
      title: 'Recent Projects',
      subtitle: 'Previously analyzed repositories and sample benchmarks',
    },
    settings: {
      title: 'Settings & Integrations',
      subtitle: 'Configure GitHub personal access tokens and preferences',
    },
  };

  const info = titles[currentSection] || titles.dashboard;

  return (
    <header className="sticky top-0 z-30 h-14 bg-[#080B11]/95 backdrop-blur-md border-b border-slate-800/80 px-4 sm:px-6 lg:px-8 flex items-center justify-between">
      {/* Left: Mobile trigger & view title */}
      <div className="flex items-center gap-3">
        <button
          onClick={onOpenMobileSidebar}
          className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors"
          aria-label="Open sidebar"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3">
          <h1 className="text-sm font-semibold text-slate-100 font-sans tracking-tight">
            {info.title}
          </h1>
          <span className="hidden md:inline text-xs text-slate-500">|</span>
          <p className="hidden md:block text-xs text-slate-400 truncate max-w-md">
            {info.subtitle}
          </p>
        </div>
      </div>

      {/* Right: Status & GitHub */}
      <div className="flex items-center gap-3">
        {/* Connection Status Badge */}
        <div
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-mono border ${
            isBackendConnected
              ? 'bg-emerald-950/40 border-emerald-800/50 text-emerald-300'
              : 'bg-slate-900 border-slate-800 text-slate-400'
          }`}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
              isBackendConnected ? 'bg-emerald-400' : 'bg-amber-400'
            }`}
          />
          <span className="hidden sm:inline">
            {isBackendConnected ? 'Backend Connected' : 'Backend Offline'}
          </span>
          <span className="sm:hidden">
            {isBackendConnected ? 'Online' : 'Offline'}
          </span>
        </div>

        {/* GitHub link button */}
        <a
          href="https://github.com/Prithvikatkar17/drishti"
          target="_blank"
          rel="noopener noreferrer"
          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-slate-800/80 transition-colors"
          aria-label="GitHub Repository"
          title="GitHub Repository"
        >
          <GithubIcon className="w-4 h-4" />
        </a>
      </div>
    </header>
  );
};
