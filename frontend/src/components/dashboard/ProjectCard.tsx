'use client';

import React from 'react';
import { ArrowUpRight, Star, GitFork } from 'lucide-react';
import { RepositoryItem } from '@/types';

interface ProjectCardProps {
  repo: RepositoryItem;
  onSelect: (repo: RepositoryItem) => void;
}

export const ProjectCard: React.FC<ProjectCardProps> = ({ repo, onSelect }) => {
  const formatNum = (num: number) => {
    if (num >= 1000) {
      return `${(num / 1000).toFixed(1)}k`;
    }
    return num.toString();
  };

  return (
    <button
      onClick={() => onSelect(repo)}
      className="group w-full text-left rounded-lg bg-white dark:bg-[#0F0F12] border border-zinc-200 dark:border-zinc-800/80 hover:border-zinc-300 dark:hover:border-zinc-700 hover:shadow-sm dark:hover:bg-zinc-900/60 p-5 transition-all flex flex-col justify-between gap-4"
    >
      <div className="space-y-1.5 w-full">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-100 group-hover:text-zinc-950 dark:group-hover:text-white transition-colors truncate font-sans">
            <span className="font-normal text-zinc-500 dark:text-zinc-400">{repo.owner} / </span>
            {repo.name}
          </h3>

          <ArrowUpRight className="w-3.5 h-3.5 text-zinc-400 group-hover:text-zinc-700 dark:text-zinc-500 dark:group-hover:text-zinc-200 transition-colors shrink-0" />
        </div>

        <p className="text-xs text-zinc-600 dark:text-zinc-400 line-clamp-1 leading-relaxed font-sans">
          {repo.description}
        </p>
      </div>

      <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800/80 flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400 w-full font-sans tabular-nums">
        <div className="flex items-center gap-1.5">
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: repo.languageColor }}
          />
          <span className="text-zinc-700 dark:text-zinc-300">{repo.language}</span>
        </div>

        <div className="flex items-center gap-3 text-zinc-500">
          <span className="inline-flex items-center gap-1">
            <Star className="w-3 h-3" />
            {formatNum(repo.stars)}
          </span>
          <span className="inline-flex items-center gap-1">
            <GitFork className="w-3 h-3" />
            {formatNum(repo.forks)}
          </span>
        </div>
      </div>
    </button>
  );
};
