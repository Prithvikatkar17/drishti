'use client';

import React, { useState, useMemo } from 'react';
import { Search, ArrowRight } from 'lucide-react';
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

  const languages = useMemo(() => {
    const set = new Set<string>();
    repositories.forEach((r) => {
      if (r.language && r.language !== 'Undetected') set.add(r.language);
    });
    return ['all', ...Array.from(set)];
  }, [repositories]);

  const filteredRepos = useMemo(() => {
    const list = repositories.filter((repo) => {
      const matchesSearch =
        !searchQuery.trim() ||
        repo.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        repo.owner.toLowerCase().includes(searchQuery.toLowerCase()) ||
        repo.description.toLowerCase().includes(searchQuery.toLowerCase());

      const matchesLang =
        selectedLanguage === 'all' ||
        repo.language.toLowerCase() === selectedLanguage.toLowerCase();

      return matchesSearch && matchesLang;
    });

    if (limit && limit > 0) {
      return list.slice(0, limit);
    }
    return list;
  }, [repositories, searchQuery, selectedLanguage, limit]);

  return (
    <section className="space-y-4">
      {/* Header and Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-100 font-sans">
            Recent Repositories
          </h2>
          <span className="text-xs font-sans tabular-nums px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 border border-zinc-200 dark:border-zinc-800">
            {repositories.length}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400 dark:text-zinc-500" />
            <input
              type="text"
              aria-label="Filter repositories"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter..."
              className="h-8 pl-8 pr-3 rounded-md bg-white dark:bg-[#0F0F12] border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-900 dark:text-zinc-200 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-zinc-400 dark:focus:border-zinc-600 font-sans w-36 sm:w-44"
            />
          </div>

          {languages.length > 2 && (
            <select
              aria-label="Filter by language"
              value={selectedLanguage}
              onChange={(e) => setSelectedLanguage(e.target.value)}
              className="h-8 px-2 rounded-md bg-white dark:bg-[#0F0F12] border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-700 dark:text-zinc-300 font-sans focus:outline-none focus:border-zinc-400 dark:focus:border-zinc-600"
            >
              {languages.map((l) => (
                <option key={l} value={l}>
                  {l === 'all' ? 'All Languages' : l}
                </option>
              ))}
            </select>
          )}

          {onViewAll && repositories.length > (limit || 4) && (
            <button
              onClick={onViewAll}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-white dark:bg-[#0F0F12] hover:bg-zinc-50 dark:hover:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-sans text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-zinc-100 transition-colors"
            >
              <span>View all</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Projects Grid */}
      {filteredRepos.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredRepos.map((repo) => (
            <ProjectCard key={repo.id} repo={repo} onSelect={onSelectRepo} />
          ))}
        </div>
      ) : (
        <div className="rounded-lg bg-white dark:bg-[#0F0F12] border border-zinc-200 dark:border-zinc-800/80 p-6 text-center space-y-2">
          <p className="text-xs text-zinc-600 dark:text-zinc-400 font-sans">
            No repositories matched your filter.
          </p>
          <button
            onClick={() => {
              setSearchQuery('');
              setSelectedLanguage('all');
            }}
            className="text-xs text-zinc-900 dark:text-zinc-200 hover:text-zinc-950 dark:hover:text-white font-sans underline"
          >
            Reset filter
          </button>
        </div>
      )}
    </section>
  );
};
