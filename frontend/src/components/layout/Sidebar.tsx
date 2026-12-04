'use client';

import React from 'react';
import {
  LayoutDashboard,
  Compass,
  Clock,
  Settings,
  ArrowUpRight,
} from 'lucide-react';
import { GithubIcon } from '@/components/common/GithubIcon';
import { DrishtiLogo } from '@/components/common/DrishtiLogo';
import { NavSection, BackendHealth } from '@/types';

interface SidebarProps {
  currentSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  isOpen: boolean;
  onCloseMobile: () => void;
  recentCount?: number;
  onSelectPinnedRepo?: (url: string) => void;
  isBackendConnected?: boolean | null;
  backendHealth?: BackendHealth | null;
}

const QUICK_BENCHMARKS = [
  { label: 'fastapi/fastapi', url: 'https://github.com/fastapi/fastapi', lang: 'Python' },
  { label: 'astral-sh/uv', url: 'https://github.com/astral-sh/uv', lang: 'Rust' },
  { label: 'pallets/click', url: 'https://github.com/pallets/click', lang: 'Python' },
  { label: 'shadcn-ui/ui', url: 'https://github.com/shadcn-ui/ui', lang: 'TS' },
];

export const Sidebar: React.FC<SidebarProps> = ({
  currentSection,
  onSelectSection,
  isOpen,
  onCloseMobile,
  recentCount = 4,
  onSelectPinnedRepo,
  isBackendConnected = false,
  backendHealth = null,
}) => {
  const navItems = [
    {
      id: 'dashboard' as NavSection,
      label: 'Dashboard',
      icon: LayoutDashboard,
    },
    {
      id: 'explore' as NavSection,
      label: 'Explore Repository',
      icon: Compass,
    },
    {
      id: 'recent' as NavSection,
      label: 'Recent Projects',
      icon: Clock,
      count: recentCount,
    },
    {
      id: 'settings' as NavSection,
      label: 'Settings',
      icon: Settings,
    },
  ];

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm lg:hidden transition-opacity"
          onClick={onCloseMobile}
        />
      )}

      {/* Sidebar Container */}
      <aside
        className={`fixed top-0 bottom-0 left-0 z-40 w-64 flex flex-col bg-[#0D0F17] border-r border-white/[0.07] transition-transform duration-300 ease-in-out lg:translate-x-0 ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand Header */}
        <div className="p-5 border-b border-white/[0.07]">
          <DrishtiLogo size="md" showTagline={true} />
        </div>

        {/* Navigation & Quick Benchmarks */}
        <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
          <div>
            <div className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500 font-mono">
              Navigation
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
                    className={`w-full group flex items-center justify-between px-3 py-2 rounded-xl text-left text-xs font-medium transition-colors ${
                      isActive
                        ? 'bg-indigo-500/15 text-indigo-300 border border-indigo-500/30'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-[#181C28] border border-transparent'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={`w-4 h-4 ${
                          isActive ? 'text-indigo-400' : 'text-slate-500 group-hover:text-slate-300'
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                    </div>

                    {item.count !== undefined && item.count > 0 && (
                      <span className="text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded bg-[#12151F] text-slate-400 border border-white/[0.07]">
                        {item.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Quick Benchmarks */}
          {onSelectPinnedRepo && (
            <div>
              <div className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500 font-mono">
                Quick Benchmarks
              </div>
              <div className="space-y-1">
                {QUICK_BENCHMARKS.map((repo) => (
                  <button
                    key={repo.label}
                    onClick={() => {
                      onSelectPinnedRepo(repo.url);
                      onCloseMobile();
                    }}
                    className="w-full group flex items-center justify-between px-3 py-1.5 rounded-lg text-left text-xs font-mono text-slate-400 hover:text-slate-100 hover:bg-[#181C28] transition-colors"
                    title={`Inspect ${repo.label}`}
                  >
                    <span className="truncate">{repo.label}</span>
                    <span className="flex items-center gap-1 shrink-0 text-[10px] text-slate-500 group-hover:text-indigo-400">
                      <span>{repo.lang}</span>
                      <ArrowUpRight className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity" />
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Minimal Footer Status */}
        <div className="p-3 border-t border-white/[0.07] bg-[#090A0F]">
          <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-[#12151F] border border-white/[0.07] text-xs">
            <div className="flex items-center gap-2">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  isBackendConnected ? 'bg-emerald-400' : 'bg-amber-400'
                }`}
              />
              <span className="text-[11px] font-mono text-slate-300 tabular-nums">
                {isBackendConnected
                  ? `FastAPI ${backendHealth?.version ? `v${backendHealth.version}` : 'Online'}`
                  : 'FastAPI Offline'}
              </span>
            </div>
            <a
              href="https://github.com/Prithvikatkar17/drishti"
              target="_blank"
              rel="noopener noreferrer"
              className="text-slate-500 hover:text-slate-300 transition-colors"
              title="GitHub Repository"
            >
              <GithubIcon className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </aside>
    </>
  );
};
