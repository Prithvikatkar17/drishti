'use client';

import React, { useState, useMemo } from 'react';
import {
  FolderGit2,
  Search,
  ArrowRight,
} from 'lucide-react';
import { RepositoryItem } from '@/types';
import { ProjectCard } from './ProjectCard';

interface RecentProjectsProps {
  repositories: RepositoryItem[];
  onSelectRepo: (repo: RepositoryItem) => void;
  onViewAll?: () => void;
  limit?: number;
}

export const RecentProjects: React.FC<RecentProjectsProps> = ({
  repositories,
  onSelectRepo,
  onViewAll,
  limit,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedLanguage, setSelectedLanguage] = useState<string>('all');

  // Extract unique languages
  const languages = useMemo(() => {
    const set = new Set<string>();
    repositories.forEach((r) => {
      if (r.language && r.language !== 'Undetected') set.add(r.language);
    });
    return ['all', ...Array.from(set)];
  }, [repositories]);

  // Filter repositories
  const filteredRepos = useMemo(() => {
    const list = repositories.filter((repo) => {
      const matchesSearch =
        !searchQuery.trim() ||
        repo.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        repo.owner.toLowerCase().includes(searchQuery.toLowerCase()) ||
        repo.description.toLowerCase().includes(searchQuery.toLowerCase());

      const matchesLang =
        selectedLanguage === 'all' || repo.language.toLowerCase() === selectedLanguage.toLowerCase();

      return matchesSearch && matchesLang;
    });

    if (limit && limit > 0) {
      return list.slice(0, limit);
    }
    return list;
  }, [repositories, searchQuery, selectedLanguage, limit]);

  return (
    <section className="space-y-3">
      {/* Header and Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FolderGit2 className="w-4 h-4 text-indigo-400" />
          <h2 className="text-sm sm:text-base font-semibold text-slate-100 font-sans">
            Recent Projects
          </h2>
          <span className="text-xs font-mono tabular-nums px-2 py-0.5 rounded-full bg-[#12151F] text-slate-400 border border-white/[0.07]">
            {repositories.length}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {/* Quick Search */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              aria-label="Filter repositories"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter by name..."
              className="h-8 pl-8 pr-3 rounded-lg bg-[#0B0F17] border border-slate-800 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-violet-500 font-mono w-36 sm:w-44"
            />
          </div>

          {/* Language filter */}
          {languages.length > 2 && (
            <select
              aria-label="Filter by language"
              value={selectedLanguage}
              onChange={(e) => setSelectedLanguage(e.target.value)}
              className="h-8 px-2 rounded-lg bg-[#0B0F17] border border-slate-800 text-xs text-slate-300 font-mono focus:outline-none focus:border-violet-500"
            >
              {languages.map((l) => (
                <option key={l} value={l}>
                  {l === 'all' ? 'All Languages' : l}
                </option>
              ))}
            </select>
          )}

          {/* View All Button */}
          {onViewAll && repositories.length > (limit || 4) && (
            <button
              onClick={onViewAll}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-mono text-violet-300 hover:text-violet-200 transition-colors"
            >
              <span>View all</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Projects Grid */}
      {filteredRepos.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {filteredRepos.map((repo) => (
            <ProjectCard
              key={repo.id}
              repo={repo}
              onSelect={onSelectRepo}
            />
          ))}
        </div>
      ) : (
        <div className="rounded-xl bg-[#0B0F17] border border-slate-800 p-6 text-center space-y-2">
          <p className="text-xs text-slate-400">No repositories matched your filter.</p>
          <button
            onClick={() => {
              setSearchQuery('');
              setSelectedLanguage('all');
            }}
            className="text-xs text-violet-400 hover:text-violet-300 font-mono underline"
          >
            Reset filter
          </button>
        </div>
      )}
    </section>
  );
};
