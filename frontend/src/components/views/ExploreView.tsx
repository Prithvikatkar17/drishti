'use client';

import React from 'react';
import {
  Compass,
  Network,
  FolderTree,
  Sparkles,
  ArrowRight,
  Code2,
} from 'lucide-react';
import { QUICK_REPOS } from '@/data/mockData';

interface ExploreViewProps {
  onReturnToDashboard: () => void;
  onExploreRepo: (url: string) => void;
}

export const ExploreView: React.FC<ExploreViewProps> = ({
  onReturnToDashboard,
  onExploreRepo,
}) => {
  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <div className="rounded-3xl bg-[#0F141F] border border-slate-800 p-6 sm:p-8 space-y-6">
        <div className="space-y-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/20 text-cyan-300 text-xs font-mono">
            <Compass className="w-3.5 h-3.5" />
            <span>Interactive Codebase Topology</span>
          </div>

          <h2 className="text-2xl sm:text-3xl font-bold text-white font-sans">
            Explore Repository Architecture
          </h2>
          <p className="text-sm text-slate-400 max-w-2xl leading-relaxed">
            DRISHTI dynamically unpacks repository structures to construct dependency graphs, function call trees, and entry point paths before asking questions to AI.
          </p>
        </div>

        {/* Architecture Pipeline Visualization */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between text-xs text-slate-400 font-mono">
              <span>01. Ingestion</span>
              <FolderTree className="w-4 h-4 text-indigo-400" />
            </div>
            <h4 className="text-sm font-semibold text-slate-200">AST Parsing</h4>
            <p className="text-xs text-slate-400">
              Scans imports, exports, and function definitions without executing untrusted code.
            </p>
          </div>

          <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between text-xs text-slate-400 font-mono">
              <span>02. Graph Synthesis</span>
              <Network className="w-4 h-4 text-cyan-400" />
            </div>
            <h4 className="text-sm font-semibold text-slate-200">Topology Mapping</h4>
            <p className="text-xs text-slate-400">
              Generates directed acyclic graphs (DAGs) representing core application modules.
            </p>
          </div>

          <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between text-xs text-slate-400 font-mono">
              <span>03. AI Reasoning</span>
              <Sparkles className="w-4 h-4 text-purple-400" />
            </div>
            <h4 className="text-sm font-semibold text-slate-200">Contextual Inquiries</h4>
            <p className="text-xs text-slate-400">
              Provides multi-file answers with line references and architectural rationale.
            </p>
          </div>
        </div>

        {/* Quick Sample Ingestion Triggers */}
        <div className="pt-2 border-t border-slate-800/80 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono text-slate-400 uppercase tracking-wider">
              Try Exploring Sample Topology:
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {QUICK_REPOS.slice(0, 3).map((url) => {
              const label = url.replace('https://github.com/', '');
              return (
                <button
                  key={url}
                  onClick={() => onExploreRepo(url)}
                  className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-mono text-slate-300 hover:text-indigo-300 transition-colors flex items-center gap-1.5"
                >
                  <Code2 className="w-3.5 h-3.5 text-indigo-400" />
                  <span>Inspect {label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="pt-2 flex items-center gap-3">
          <button
            onClick={onReturnToDashboard}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold tracking-wide transition-colors flex items-center gap-2"
          >
            <span>Analyze a Repo from Dashboard</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};