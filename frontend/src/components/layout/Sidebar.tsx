'use client';

import React from 'react';
import {
  LayoutDashboard,
  Compass,
  Clock,
  Settings,
  ChevronRight,
  FolderGit2,
  ExternalLink,
} from 'lucide-react';
import { GithubIcon } from '@/components/common/GithubIcon';
import { DrishtiLogo } from '@/components/common/DrishtiLogo';
import { NavSection } from '@/types';

interface SidebarProps {
  currentSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  isOpen: boolean;
  onCloseMobile: () => void;
  recentCount?: number;
  onSelectPinnedRepo?: (url: string) => void;
  isBackendConnected?: boolean | null;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentSection,
  onSelectSection,
  isOpen,
  onCloseMobile,
  recentCount = 6,
  onSelectPinnedRepo,
  isBackendConnected = false,
}) => {
  const navItems = [
    {
      id: 'dashboard' as NavSection,
      label: 'Dashboard',
      icon: LayoutDashboard,
      description: 'Overview & repository ingestion',
    },
    {
      id: 'explore' as NavSection,
      label: 'Explore Repository',
      icon: Compass,
      description: 'AST hierarchy & code navigator',
      badge: 'Soon',
    },
    {
      id: 'recent' as NavSection,
      label: 'Recent Projects',
      icon: Clock,
      description: 'Previously indexed repositories',
      count: recentCount,
    },
    {
      id: 'settings' as NavSection,
      label: 'Settings',
      icon: Settings,
      description: 'API keys, LLM providers & UI',
    },
  ];

  const handlePinnedClick = (url: string) => {
    if (onSelectPinnedRepo) {
      onSelectPinnedRepo(url);
    } else {
      onSelectSection('recent');
    }
    onCloseMobile();
  };

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/80 backdrop-blur-sm lg:hidden transition-opacity"
          onClick={onCloseMobile}
        />
      )}

      {/* Sidebar Container */}
      <aside
        className={`fixed top-0 bottom-0 left-0 z-40 w-72 flex flex-col bg-[#0A0E17] border-r border-slate-800/80 transition-transform duration-300 ease-in-out lg:translate-x-0 ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand Header */}
        <div className="p-5 border-b border-slate-800/70">
          <DrishtiLogo size="md" showTagline={true} />
        </div>

        {/* Navigation Items */}
        <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
          <div>
            <div className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500 font-mono">
              Core Platform
            </div>
            <nav className="space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = currentSection === item.id;

                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      onSelectSection(item.id);
                      onCloseMobile();
                    }}
                    className={`w-full group flex items-center justify-between px-3 py-2.5 rounded-xl text-left text-sm font-medium transition-all duration-200 ${
                      isActive
                        ? 'bg-indigo-600/15 text-indigo-300 border border-indigo-500/30 shadow-sm shadow-indigo-950'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/80 border border-transparent'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`p-1.5 rounded-lg transition-colors ${
                          isActive
                            ? 'bg-indigo-500/20 text-indigo-400'
                            : 'text-slate-500 group-hover:text-slate-300 group-hover:bg-slate-800'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                      <span className="truncate">{item.label}</span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {item.badge && (
                        <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700/60">
                          {item.badge}
                        </span>
                      )}
                      {item.count !== undefined && (
                        <span className="text-[11px] font-mono px-1.5 py-0.2 rounded-full bg-slate-800 text-slate-400 border border-slate-700/60">
                          {item.count}
                        </span>
                      )}
                      {isActive && (
                        <div className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-pulse" />
                      )}
                    </div>
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Demonstration Repositories Shortcut Section */}
          <div className="pt-2">
            <div className="flex items-center justify-between px-3 pb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500 font-mono">
              <span className="flex items-center gap-1.5">
                <span>Sample Repos</span>
                <span className="text-[9px] px-1 py-0.2 rounded bg-amber-500/10 text-amber-400 border border-amber-500/30">
                  Demo
                </span>
              </span>
              <FolderGit2 className="w-3.5 h-3.5" />
            </div>
            <div className="space-y-1">
              <button
                onClick={() => handlePinnedClick('https://github.com/shadcn-ui/ui')}
                className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs text-slate-400 hover:text-slate-200 hover:bg-slate-900/60 transition-colors"
                title="Inspect sample repository: shadcn-ui/ui"
              >
                <span className="flex items-center gap-2 truncate">
                  <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
                  shadcn-ui/ui
                </span>
                <ChevronRight className="w-3 h-3 text-slate-600" />
              </button>
              <button
                onClick={() => handlePinnedClick('https://github.com/astral-sh/uv')}
                className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs text-slate-400 hover:text-slate-200 hover:bg-slate-900/60 transition-colors"
                title="Inspect sample repository: astral-sh/uv"
              >
                <span className="flex items-center gap-2 truncate">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                  astral-sh/uv
                </span>
                <ChevronRight className="w-3 h-3 text-slate-600" />
              </button>
              <button
                onClick={() => handlePinnedClick('https://github.com/fastapi/fastapi')}
                className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs text-slate-400 hover:text-slate-200 hover:bg-slate-900/60 transition-colors"
                title="Inspect sample repository: fastapi/fastapi"
              >
                <span className="flex items-center gap-2 truncate">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  fastapi/fastapi
                </span>
                <ChevronRight className="w-3 h-3 text-slate-600" />
              </button>
            </div>
          </div>
        </div>

        {/* Engine Status / System Box */}
        <div className="p-3 border-t border-slate-800/80 bg-[#070A10]">
          <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800/80 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                {isBackendConnected ? (
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                  </span>
                ) : (
                  <span className="flex h-2 w-2 rounded-full bg-amber-400/80 shrink-0" />
                )}
                <span className="text-[11px] font-medium text-slate-300">
                  FastAPI Engine
                </span>
              </div>
              <span
                className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                  isBackendConnected
                    ? 'text-emerald-400 bg-emerald-950/60 border-emerald-800/50'
                    : 'text-amber-400 bg-amber-950/60 border-amber-800/50'
                }`}
              >
                {isBackendConnected ? 'Connected' : 'Offline'}
              </span>
            </div>
            <p className="text-[10px] text-slate-400 leading-tight">
              {isBackendConnected
                ? 'Backend API running at :8000. Real GitHub REST integration active.'
                : 'FastAPI backend offline. Start with uvicorn app.main:app.'}
            </p>
          </div>

          {/* GitHub links */}
          <div className="pt-2 px-1 flex items-center justify-between text-[11px] text-slate-500">
            <span className="font-mono">DRISHTI v0.1</span>
            <a
              href="https://github.com"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1 hover:text-slate-300 transition-colors"
            >
              <GithubIcon className="w-3.5 h-3.5" />
              <span>GitHub</span>
              <ExternalLink className="w-2.5 h-2.5" />
            </a>
          </div>
        </div>
      </aside>
    </>
  );
};
