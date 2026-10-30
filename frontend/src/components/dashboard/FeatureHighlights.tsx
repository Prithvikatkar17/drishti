'use client';

import React from 'react';
import {
  Compass,
  GitFork,
  MessageSquareCode,
  Network,
  Cpu,
  ShieldCheck,
  SearchCode,
  Sparkles,
} from 'lucide-react';

export const FeatureHighlights: React.FC = () => {
  const pillars = [
    {
      icon: Network,
      title: 'Architectural Decomposition',
      description:
        'Deconstructs directory structures into hierarchical system diagrams. Maps entry points, modules, and cross-package data flow.',
      badge: 'AST Parser',
      accentColor: 'indigo',
    },
    {
      icon: MessageSquareCode,
      title: 'AI Codebase Inquiries',
      description:
        'Ask complex contextual questions about implementations, edge cases, and architectural choices across thousands of source files.',
      badge: 'Context-Aware AI',
      accentColor: 'cyan',
    },
    {
      icon: SearchCode,
      title: 'Deep Semantic Navigation',
      description:
        'Trace symbols, functions, and definitions across commits and branches without needing local compiler or runtime setup.',
      badge: 'Zero Indexing Lag',
      accentColor: 'purple',
    },
  ];

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="space-y-0.5">
          <h2 className="text-sm font-semibold text-slate-200 uppercase tracking-wider font-mono">
            Core Capabilities
          </h2>
          <p className="text-xs text-slate-400">
            How DRISHTI turns massive code repositories into actionable architectural knowledge.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {pillars.map((pillar) => {
          const Icon = pillar.icon;
          return (
            <div
              key={pillar.title}
              className="group relative rounded-2xl bg-[#0F141F] border border-slate-800/80 p-5 hover:border-slate-700/80 transition-all duration-200 flex flex-col justify-between space-y-4"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="w-9 h-9 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center text-indigo-400 group-hover:text-indigo-300 group-hover:scale-105 transition-all">
                    <Icon className="w-5 h-5" />
                  </div>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-900 text-slate-400 border border-slate-800">
                    {pillar.badge}
                  </span>
                </div>

                <div className="space-y-1.5">
                  <h3 className="text-sm font-semibold text-slate-100 group-hover:text-indigo-300 transition-colors">
                    {pillar.title}
                  </h3>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    {pillar.description}
                  </p>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-900 flex items-center justify-between text-[11px] text-slate-500 font-mono">
                <span>Autonomous Analysis</span>
                <Sparkles className="w-3 h-3 text-indigo-400 opacity-0 group-hover:opacity-100 transition-opacity" />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
