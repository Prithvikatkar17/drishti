'use client';

import React from 'react';
import {
  Star,
  Clock,
  ArrowUpRight,
} from 'lucide-react';
import { RepositoryItem } from '@/types';

interface ProjectCardProps {
  repo: RepositoryItem;
  onSelect: (repo: RepositoryItem) => void;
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

  const isSample = repo.isSample !== false && !repo.metadata;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onSelect(repo)}
      onKeyDown={handleKeyDown}
      aria-label={`Inspect repository ${repo.owner}/${repo.name}`}
      className="group rounded-xl bg-[#0B0F17] border border-slate-800/80 p-4 hover:border-slate-700 hover:bg-[#0E131E] focus:outline-none focus:ring-1 focus:ring-violet-500 transition-colors cursor-pointer flex flex-col justify-between space-y-3 min-h-[140px]"
    >
      <div className="space-y-1.5">
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-0.5 min-w-0">
            <span className="text-[11px] text-slate-500 font-mono truncate block">
              {repo.owner}
            </span>
            <h3 className="text-sm font-semibold text-slate-200 group-hover:text-violet-300 transition-colors truncate font-sans">
              {repo.name}
            </h3>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isSample ? (
              <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20">
                Sample
              </span>
            ) : (
              <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                Analyzed
              </span>
            )}
            <ArrowUpRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-slate-300 transition-colors" />
          </div>
        </div>

        <p className="text-xs text-slate-400 line-clamp-2 leading-relaxed">
          {repo.description}
        </p>
      </div>

      <div className="pt-2 border-t border-slate-800/60 flex items-center justify-between text-xs text-slate-400">
        <div className="flex items-center gap-1.5">
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: repo.languageColor }}
          />
          <span className="font-mono text-[11px] text-slate-300">
            {repo.language}
          </span>
        </div>

        <div className="flex items-center gap-3 text-[11px] font-mono text-slate-500">
          <div className="flex items-center gap-1">
            <Star className="w-3 h-3 text-amber-400/80" />
            <span>{formatNumber(repo.stars)}</span>
          </div>
          <div className="flex items-center gap-1">
            <Clock className="w-3 h-3 text-slate-600" />
            <span>{repo.lastExplored}</span>
          </div>
        </div>
      </div>
    </div>
  );
};
