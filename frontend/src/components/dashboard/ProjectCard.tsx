'use client';

import React from 'react';
import {
  Star,
  GitFork,
  Clock,
  ArrowUpRight,
  Bookmark,
} from 'lucide-react';
import { RepositoryItem } from '@/types';

interface ProjectCardProps {
  repo: RepositoryItem;
  onSelect: (repo: RepositoryItem) => void;
  onTogglePin?: (id: string) => void;
}

export const ProjectCard: React.FC<ProjectCardProps> = ({
  repo,
  onSelect,
}) => {
  const formatNumber = (num: number) => {
    if (num >= 1000) {
      return (num / 1000).toFixed(1) + 'k';
    }
    return num.toString();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelect(repo);
    }
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onSelect(repo)}
      onKeyDown={handleKeyDown}
      aria-label={`Inspect demonstration repository ${repo.owner}/${repo.name}`}
      className="group relative rounded-2xl bg-[#0F141F] border border-slate-800/80 p-5 hover:border-slate-700 hover:bg-[#121927] focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all duration-200 cursor-pointer flex flex-col justify-between space-y-4"
    >
      <div className="space-y-3">
        {/* Header: Owner/Name + Sample Badge & Pin */}
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-1.5 text-xs text-slate-400 font-mono">
              <span className="truncate">{repo.owner}</span>
              <span>/</span>
              <span className="text-[9px] px-1.5 py-0.2 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20">
                Sample
              </span>
            </div>
            <h3 className="text-base font-bold text-slate-100 group-hover:text-indigo-300 transition-colors truncate font-sans">
              {repo.name}
            </h3>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {repo.isPinned && (
              <span className="p-1 rounded-lg bg-indigo-500/10 text-indigo-400 border border-indigo-500/20" title="Pinned sample repository">
                <Bookmark className="w-3.5 h-3.5 fill-current" />
              </span>
            )}
            <div className="p-1.5 rounded-lg text-slate-500 group-hover:text-slate-300 group-hover:bg-slate-800 transition-colors">
              <ArrowUpRight className="w-4 h-4" />
            </div>
          </div>
        </div>

        {/* Description */}
        <p className="text-xs text-slate-400 line-clamp-2 leading-relaxed">
          {repo.description}
        </p>

        {/* Topics Pills */}
        {repo.topics && repo.topics.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {repo.topics.slice(0, 3).map((topic) => (
              <span
                key={topic}
                className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-slate-900 text-slate-400 border border-slate-800/80"
              >
                #{topic}
              </span>
            ))}
            {repo.topics.length > 3 && (
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded text-slate-500">
                +{repo.topics.length - 3}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Footer: Language & GitHub Stats */}
      <div className="pt-3 border-t border-slate-800/60 flex items-center justify-between text-xs text-slate-400">
        {/* Programming Language Badge */}
        <div className="flex items-center gap-2">
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundColor: repo.languageColor }}
          />
          <span className="font-medium text-slate-300 font-mono text-[11px]">
            {repo.language}
          </span>
        </div>

        {/* Stars and Explored Time */}
        <div className="flex items-center gap-3 text-[11px] font-mono text-slate-400">
          <div className="flex items-center gap-1">
            <Star className="w-3.5 h-3.5 text-amber-400" />
            <span>{formatNumber(repo.stars)}</span>
          </div>

          <div className="hidden sm:flex items-center gap-1">
            <GitFork className="w-3.5 h-3.5 text-slate-500" />
            <span>{formatNumber(repo.forks)}</span>
          </div>

          <div className="flex items-center gap-1 text-slate-500">
            <Clock className="w-3 h-3" />
            <span className="truncate">{repo.lastExplored}</span>
          </div>
        </div>
      </div>
    </div>
  );
};