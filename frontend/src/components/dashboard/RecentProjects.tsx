'use client';

import React, { useState, useMemo } from 'react';
import {
  FolderGit2,
  Search,
  ArrowRight,
  Code2,
} from 'lucide-react';
import { RepositoryItem } from '@/types';
import { ProjectCard } from './ProjectCard';

interface RecentProjectsProps {
  repositories: RepositoryItem[];
  onSelectRepo: (repo: RepositoryItem) => void;
  onViewAll?: () => void;
}

export const RecentProjects: React.FC<RecentProjectsProps> = ({
  repositories,
  onSelectRepo,
  onViewAll,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedLanguage, setSelectedLanguage] = useState<string>('all');

  // Extract unique languages
  const languages = useMemo(() => {
    const set = new Set<string>();
    repositories.forEach((r) => set.add(r.language));
    return ['all', ...Array.from(set)];
  }, [repositories]);

  // Filter repositories
  const filteredRepos = useMemo(() => {
    return repositories.filter((repo) => {
      const matchesSearch =
        repo.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        repo.owner.toLowerCase().includes(searchQuery.toLowerCase()) ||
        repo.description.toLowerCase().includes(searchQuery.toLowerCase());

      const matchesLang =
        selectedLanguage === 'all' || repo.language.toLowerCase() === selectedLanguage.toLowerCase();

      return matchesSearch && matchesLang;
    });
  }, [repositories, searchQuery, selectedLanguage]);

  return (
    <section className="space-y-4">
      {/* Header and Filter Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="p-1 rounded-lg bg-indigo-500/10 text-indigo-400">
              <FolderGit2 className="w-4 h-4" />
            </span>
            <h2 className="text-base sm:text-lg font-semibold text-slate-100 font-sans">
              Recent Projects
            </h2>
            <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-slate-800 text-slate-400 border border-slate-700">
              {filteredRepos.length}
            </span>
            {/* Sample Data Indicator */}
            <span className="text-[10px] font-mono font-medium px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-300 border border-amber-500/25">
              Sample Data
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Demonstration repositories illustrating architectural topologies, language breakdowns, and AST indexing.
          </p>
        </div>

        {/* Filter and Search Bar */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Quick Search */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              aria-label="Filter repositories by name or topic"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter repositories..."
              className="h-8 pl-8 pr-3 rounded-xl bg-[#0F141F] border border-slate-800 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-colors w-40 sm:w-48 font-mono"
            />
          </div>

          {/* Language Filter Pills */}
          <div className="flex items-center gap-1 overflow-x-auto py-1">
            {languages.map((lang) => (
              <button
                key={lang}
                onClick={() => setSelectedLanguage(lang)}
                className={`px-2.5 py-1 rounded-lg text-xs font-mono transition-colors ${
                  selectedLanguage === lang
                    ? 'bg-indigo-600 text-white font-semibold shadow-sm'
                    : 'bg-slate-900/80 text-slate-400 hover:text-slate-200 border border-slate-800'
                }`}
              >
                {lang === 'all' ? 'All' : lang}
              </button>
            ))}
          </div>

          {/* Optional View All Button */}
          {onViewAll && (
            <button
              onClick={onViewAll}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-mono text-indigo-400 hover:text-indigo-300 transition-colors"
            >
              <span>View all</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Repositories Grid */}
      {filteredRepos.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredRepos.map((repo) => (
            <ProjectCard
              key={repo.id}
              repo={repo}
              onSelect={onSelectRepo}
            />
          ))}
        </div>
      ) : (
        <div className="rounded-2xl bg-[#0F141F] border border-slate-800 p-8 text-center space-y-3">
          <div className="w-10 h-10 mx-auto rounded-xl bg-slate-800 flex items-center justify-center text-slate-500">
            <Code2 className="w-5 h-5" />
          </div>
          <p className="text-sm text-slate-300 font-medium">No matching repositories found</p>
          <p className="text-xs text-slate-500">
            Try adjusting your search query or language filter.
          </p>
          <button
            onClick={() => {
              setSearchQuery('');
              setSelectedLanguage('all');
            }}
            className="text-xs text-indigo-400 hover:text-indigo-300 font-mono underline underline-offset-4"
          >
            Reset filters
          </button>
        </div>
      )}
    </section>
  );
};
