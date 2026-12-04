'use client';

import React from 'react';
import {
  Compass,
  FolderTree,
  Boxes,
  GitGraph,
  ArrowRight,
} from 'lucide-react';
import { InspectRepoResponse } from '@/types';
import { InspectedRepositoryCard } from '@/components/dashboard/InspectedRepositoryCard';

interface ExploreViewProps {
  onReturnToDashboard: () => void;
  onExploreRepo: (url: string) => void;
  inspectedRepoData?: InspectRepoResponse | null;
  onClearInspected?: () => void;
}

export const ExploreView: React.FC<ExploreViewProps> = ({
  onReturnToDashboard,
  onExploreRepo,
  inspectedRepoData,
  onClearInspected,
}) => {
  const quickBenchmarks = [
    {
      name: 'fastapi/fastapi',
      url: 'https://github.com/fastapi/fastapi',
      lang: 'Python',
      color: '#3572A5',
      desc: 'High performance Python web framework. Ideal for testing class and route method indexing.',
    },
    {
      name: 'astral-sh/uv',
      url: 'https://github.com/astral-sh/uv',
      lang: 'Rust / Python',
      color: '#DEA584',
      desc: 'High-speed package manager. Demonstrates large-scale multi-language AST parsing.',
    },
    {
      name: 'shadcn-ui/ui',
      url: 'https://github.com/shadcn-ui/ui',
      lang: 'TypeScript',
      color: '#3178C6',
      desc: 'React component system. Tests TSX interfaces, exports, and relative import graph resolution.',
    },
  ];

  if (inspectedRepoData && onClearInspected) {
    return (
      <div className="space-y-4 animate-in fade-in duration-150">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Compass className="w-4 h-4 text-zinc-600 dark:text-zinc-300" />
            <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-100 font-sans">
              Active Repository Exploration
            </h2>
          </div>
          <button
            onClick={onReturnToDashboard}
            className="text-xs font-mono text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 transition-colors"
          >
            &larr; Back to Dashboard
          </button>
        </div>

        <InspectedRepositoryCard
          key={inspectedRepoData.metadata.full_name}
          data={inspectedRepoData}
          onClear={onClearInspected}
        />
      </div>
    );
  }

  return (
    <div className="space-y-5 animate-in fade-in duration-150">
      {/* Intro Header */}
      <div className="rounded-lg bg-white dark:bg-[#0F0F12] border border-zinc-200 dark:border-zinc-800 p-5 sm:p-6 space-y-4">
        <div className="space-y-1.5 max-w-2xl">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-800 dark:text-zinc-100 text-[11px] font-mono">
            <Compass className="w-3.5 h-3.5 text-zinc-600 dark:text-zinc-300" />
            <span>Interactive Codebase Explorer</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-zinc-950 dark:text-white font-sans">
            Explore Repository Architecture
          </h2>
          <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
            Select a benchmark repository below or return to the dashboard to analyze any public or private repository.
          </p>
        </div>

        {/* 3 Steps Pipeline */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2">
          <div className="p-3.5 rounded-lg bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800/80 space-y-1.5">
            <div className="flex items-center justify-between text-zinc-500 dark:text-zinc-400">
              <span className="text-[11px] font-mono text-zinc-700 dark:text-zinc-300 font-semibold">01. Tree Topology</span>
              <FolderTree className="w-4 h-4" />
            </div>
            <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-200">Recursive Git Trees</h3>
            <p className="text-[11px] text-zinc-600 dark:text-zinc-400 leading-normal">
              Filters build artifacts and indexes files by extension and topology.
            </p>
          </div>

          <div className="p-3.5 rounded-lg bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800/80 space-y-1.5">
            <div className="flex items-center justify-between text-zinc-500 dark:text-zinc-400">
              <span className="text-[11px] font-mono text-zinc-700 dark:text-zinc-300 font-semibold">02. AST Parsing</span>
              <Boxes className="w-4 h-4" />
            </div>
            <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-200">Tree-sitter Grammars</h3>
            <p className="text-[11px] text-zinc-600 dark:text-zinc-400 leading-normal">
              Extracts classes, methods, functions, structs, enums, and exports.
            </p>
          </div>

          <div className="p-3.5 rounded-lg bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800/80 space-y-1.5">
            <div className="flex items-center justify-between text-zinc-500 dark:text-zinc-400">
              <span className="text-[11px] font-mono text-zinc-700 dark:text-zinc-300 font-semibold">03. Import Graph</span>
              <GitGraph className="w-4 h-4" />
            </div>
            <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-200">Dependency Analysis</h3>
            <p className="text-[11px] text-zinc-600 dark:text-zinc-400 leading-normal">
              Maps internal references and detects circular dependency cycles.
            </p>
          </div>
        </div>

        {/* Benchmark Repositories */}
        <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800/80 space-y-3">
          <span className="text-xs font-mono text-zinc-500 dark:text-zinc-400 uppercase tracking-wider block">
            Select a Benchmark Repository to Explore:
          </span>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {quickBenchmarks.map((bench) => (
              <button
                key={bench.name}
                onClick={() => onExploreRepo(bench.url)}
                className="group p-4 rounded-lg bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700 hover:bg-zinc-100/70 dark:hover:bg-zinc-900 text-left transition-colors flex flex-col justify-between space-y-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-zinc-950 dark:text-white group-hover:text-zinc-950 dark:group-hover:text-zinc-100 transition-colors font-mono">
                      {bench.name}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 group-hover:text-zinc-700 dark:group-hover:text-zinc-300 transition-colors" />
                  </div>
                  <p className="text-[11px] text-zinc-600 dark:text-zinc-400 line-clamp-2 leading-relaxed">
                    {bench.desc}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 pt-1 text-[11px] font-mono text-zinc-600 dark:text-zinc-400">
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: bench.color }} />
                  <span>{bench.lang}</span>
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="pt-1 flex items-center justify-between">
          <button
            onClick={onReturnToDashboard}
            className="text-xs font-mono text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 transition-colors"
          >
            &larr; Back to Repository Dashboard
          </button>
        </div>
      </div>
    </div>
  );
};
