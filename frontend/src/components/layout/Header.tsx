'use client';

import React from 'react';
import { Menu, Search } from 'lucide-react';
import { GithubIcon } from '@/components/common/GithubIcon';
import { NavSection, BackendHealth } from '@/types';

interface HeaderProps {
  currentSection: NavSection;
  onOpenMobileSidebar: () => void;
  onQuickFocusInput?: () => void;
  isBackendConnected?: boolean | null;
  backendHealth?: BackendHealth | null;
}

export const Header: React.FC<HeaderProps> = ({
  currentSection,
  onOpenMobileSidebar,
  onQuickFocusInput,
  isBackendConnected = false,
  backendHealth = null,
}) => {
  const titles: Record<NavSection, { title: string; subtitle: string }> = {
    dashboard: {
      title: 'Repository Dashboard',
      subtitle: 'Inspect codebases, AST topology, semantic search & grounded Q&A',
    },
    explore: {
      title: 'Explore Repository',
      subtitle: 'Code hierarchy, dependency maps and symbol graphs',
    },
    recent: {
      title: 'Recent Projects',
      subtitle: 'Previously analyzed repositories and quick benchmarks',
    },
    settings: {
      title: 'System & Diagnostics',
      subtitle: 'Live backend runtime, GitHub API & Gemini RAG status',
    },
  };

  const info = titles[currentSection] || titles.dashboard;

  return (
    <header className="sticky top-0 z-30 h-14 bg-[#090A0F]/95 backdrop-blur-md border-b border-white/[0.07] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3">
      {/* Left: Mobile trigger & view title */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          onClick={onOpenMobileSidebar}
          className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-[#181C28] transition-colors"
          aria-label="Open sidebar"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 min-w-0">
          <h1 className="text-sm font-semibold text-slate-100 font-sans tracking-tight shrink-0">
            {info.title}
          </h1>
          <span className="hidden xl:inline text-xs text-slate-600">|</span>
          <p className="hidden xl:block text-xs text-slate-400 truncate max-w-md">
            {info.subtitle}
          </p>
        </div>
      </div>

      {/* Right: Quick Search Trigger, Diagnostics Pills & GitHub */}
      <div className="flex items-center gap-2 shrink-0">
        {onQuickFocusInput && (
          <button
            onClick={onQuickFocusInput}
            className="hidden sm:inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-[#12151F] hover:bg-[#181C28] border border-white/[0.07] text-xs text-slate-400 hover:text-slate-200 transition-colors"
            title="Focus repository URL input (⌘K or /)"
          >
            <Search className="w-3.5 h-3.5 text-slate-500" />
            <span>Inspect repo...</span>
            <kbd className="px-1.5 py-px rounded bg-[#090A0F] border border-white/[0.07] text-[10px] font-mono text-slate-400">
              ⌘K
            </kbd>
          </button>
        )}

        {/* GitHub Token & Gemini AI Pills (when backend is online) */}
        {isBackendConnected && backendHealth && (
          <div className="hidden md:flex items-center gap-1.5">
            <span
              className={`px-2 py-1 rounded-lg text-[11px] font-mono border ${
                backendHealth.github_token_configured
                  ? 'bg-[#12151F] border-white/[0.07] text-slate-300'
                  : 'bg-[#12151F] border-white/[0.07] text-slate-500'
              }`}
              title={
                backendHealth.github_token_configured
                  ? 'GitHub Token Configured (5,000 req/hr)'
                  : 'GitHub Unauthenticated (60 req/hr)'
              }
            >
              GH:{' '}
              <span
                className={
                  backendHealth.github_token_configured ? 'text-emerald-400' : 'text-amber-400'
                }
              >
                {backendHealth.github_token_configured ? '5k/hr' : '60/hr'}
              </span>
            </span>

            <span
              className="px-2 py-1 rounded-lg text-[11px] font-mono bg-[#12151F] border border-white/[0.07] text-slate-300"
              title={
                backendHealth.llm_configured
                  ? 'Gemini API Key Configured'
                  : 'Gemini API Key Not Set'
              }
            >
              Gemini:{' '}
              <span className={backendHealth.llm_configured ? 'text-emerald-400' : 'text-slate-500'}>
                {backendHealth.llm_configured ? 'Ready' : 'Unset'}
              </span>
            </span>
          </div>
        )}

        {/* Connection Status Badge */}
        <div
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-mono border tabular-nums ${
            isBackendConnected
              ? 'bg-[#12151F] border-emerald-500/30 text-emerald-300'
              : 'bg-[#12151F] border-white/[0.07] text-slate-400'
          }`}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
              isBackendConnected ? 'bg-emerald-400' : 'bg-amber-400'
            }`}
          />
          <span className="hidden sm:inline">
            {isBackendConnected
              ? `API ${backendHealth?.version ? `v${backendHealth.version}` : 'Online'}`
              : 'API Offline'}
          </span>
          <span className="sm:hidden">{isBackendConnected ? 'Online' : 'Offline'}</span>
        </div>

        {/* GitHub link button */}
        <a
          href="https://github.com/Prithvikatkar17/drishti"
          target="_blank"
          rel="noopener noreferrer"
          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-[#181C28] transition-colors"
          aria-label="GitHub Repository"
          title="GitHub Repository"
        >
          <GithubIcon className="w-4 h-4" />
        </a>
      </div>
    </header>
  );
};
