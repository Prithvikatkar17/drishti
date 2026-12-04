'use client';

import React from 'react';
import {
  LayoutDashboard,
  Compass,
  Clock,
  Settings,
} from 'lucide-react';
import { DrishtiLogo } from '@/components/common/DrishtiLogo';
import { NavSection } from '@/types';

interface SidebarProps {
  currentSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  isOpen: boolean;
  onCloseMobile: () => void;
  recentCount?: number;
  onSelectPinnedRepo?: (url: string) => void;
}

const QUICK_BENCHMARKS = [
  { label: 'fastapi/fastapi', url: 'https://github.com/fastapi/fastapi', color: '#3572A5' },
  { label: 'astral-sh/uv', url: 'https://github.com/astral-sh/uv', color: '#DEA584' },
  { label: 'pallets/click', url: 'https://github.com/pallets/click', color: '#3572A5' },
  { label: 'shadcn-ui/ui', url: 'https://github.com/shadcn-ui/ui', color: '#3178C6' },
];

export const Sidebar: React.FC<SidebarProps> = ({
  currentSection,
  onSelectSection,
  isOpen,
  onCloseMobile,
  recentCount = 4,
  onSelectPinnedRepo,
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
        className={`fixed top-0 bottom-0 left-0 z-40 w-56 flex flex-col bg-white dark:bg-[#09090B] border-r border-zinc-200 dark:border-zinc-800/80 transition-transform duration-300 ease-in-out lg:translate-x-0 ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand Header */}
        <div className="h-12 px-4 border-b border-zinc-200 dark:border-zinc-800/80 flex items-center">
          <DrishtiLogo />
        </div>

        {/* Navigation & Quick Benchmarks */}
        <div className="flex-1 overflow-y-auto px-3.5 py-5 space-y-6">
          <div>
            <div className="px-3 pb-1.5 text-[11px] font-medium text-zinc-400 dark:text-zinc-500 font-sans">
              Navigation
            </div>
            <nav className="space-y-0.5">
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
                    className={`w-full group flex items-center justify-between px-3 py-2 rounded-md text-left text-[13px] font-sans transition-colors ${
                      isActive
                        ? 'bg-zinc-100 text-zinc-950 font-medium dark:bg-zinc-800/80 dark:text-zinc-100'
                        : 'text-zinc-600 hover:text-zinc-950 hover:bg-zinc-50 dark:text-zinc-400 dark:hover:text-zinc-200 dark:hover:bg-zinc-900/60'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={`w-3.5 h-3.5 shrink-0 ${
                          isActive
                            ? 'text-zinc-950 dark:text-zinc-100'
                            : 'text-zinc-400 group-hover:text-zinc-700 dark:text-zinc-500 dark:group-hover:text-zinc-300'
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                    </div>

                    {item.count !== undefined && item.count > 0 && (
                      <span className="text-[11px] font-sans tabular-nums text-zinc-400 dark:text-zinc-500">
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
              <div className="px-3 pb-1.5 text-[11px] font-medium text-zinc-400 dark:text-zinc-500 font-sans">
                Quick Benchmarks
              </div>
              <div className="space-y-0.5">
                {QUICK_BENCHMARKS.map((repo) => (
                  <button
                    key={repo.label}
                    onClick={() => {
                      onSelectPinnedRepo(repo.url);
                      onCloseMobile();
                    }}
                    className="w-full flex items-center gap-2 px-3 py-1.5 rounded-md text-left text-xs font-sans text-zinc-600 hover:text-zinc-950 hover:bg-zinc-50 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-900/60 transition-colors"
                    title={`Inspect ${repo.label}`}
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: repo.color }}
                    />
                    <span className="truncate">{repo.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </aside>
    </>
  );
};
