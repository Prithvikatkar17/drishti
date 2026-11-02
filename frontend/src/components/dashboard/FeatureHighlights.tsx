'use client';

import React, { useState } from 'react';
import {
  Boxes,
  GitGraph,
  Code2,
  Milestone,
  CheckCircle2,
  Clock,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';

export const FeatureHighlights: React.FC = () => {
  const [showRoadmap, setShowRoadmap] = useState(false);

  const operationalPillars = [
    {
      icon: Code2,
      title: 'Tree-sitter AST Parsing',
      phase: 'Phase 1–4 · Live',
      description:
        'Safe multi-language syntax analysis across Python, TypeScript, Java, Go, Rust, C, and C++ without code execution.',
    },
    {
      icon: Boxes,
      title: 'Symbol Indexing',
      phase: 'Phase 1–4 · Live',
      description:
        'Extracts classes, methods, functions, interfaces, structs, enums, imports, and exports with line-accurate spans.',
    },
    {
      icon: GitGraph,
      title: 'Dependency Topology',
      phase: 'Phase 1–4 · Live',
      description:
        'Maps internal vs. external imports and identifies circular dependency cycles across repository source files.',
    },
  ];

  const plannedRoadmap = [
    { phase: 'Phase 5', title: 'Code Chunking & Embeddings', desc: 'Syntax-aware semantic chunking and local vector embedding.' },
    { phase: 'Phase 6', title: 'Semantic Search & RAG', desc: 'Hybrid lexical and vector retrieval across repository symbols.' },
    { phase: 'Phase 7', title: 'AI Codebase Chat', desc: 'Multi-file contextual inquiries and architectural explanations.' },
    { phase: 'Phase 8', title: 'Architecture Visualization', desc: 'Interactive interactive graph rendering of module boundaries.' },
  ];

  return (
    <div className="space-y-4 pt-2">
      {/* Implemented Capabilities Header */}
      <div className="flex items-center justify-between">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <h2 className="text-sm sm:text-base font-semibold text-slate-100 font-sans">
              Operational Engine Capabilities
            </h2>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-950/60 text-emerald-400 border border-emerald-800/40">
              Live in v0.4
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Core static analysis features currently active in DRISHTI.
          </p>
        </div>

        <button
          onClick={() => setShowRoadmap((prev) => !prev)}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-mono text-slate-300 transition-colors"
          aria-expanded={showRoadmap}
        >
          <Milestone className="w-3.5 h-3.5 text-violet-400" />
          <span>{showRoadmap ? 'Hide Roadmap' : 'View Roadmap'}</span>
          {showRoadmap ? (
            <ChevronUp className="w-3 h-3 text-slate-500" />
          ) : (
            <ChevronDown className="w-3 h-3 text-slate-500" />
          )}
        </button>
      </div>

      {/* 3 Operational Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {operationalPillars.map((pillar) => {
          const Icon = pillar.icon;
          return (
            <div
              key={pillar.title}
              className="rounded-xl bg-[#0B0F17] border border-slate-800/80 p-4 space-y-2 flex flex-col justify-between"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <div className="w-7 h-7 rounded-lg bg-violet-950/50 border border-violet-800/40 flex items-center justify-center text-violet-400">
                    <Icon className="w-4 h-4" />
                  </div>
                  <span className="text-[10px] font-mono text-emerald-400 flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>Operational</span>
                  </span>
                </div>

                <h3 className="text-xs sm:text-sm font-semibold text-slate-200">
                  {pillar.title}
                </h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  {pillar.description}
                </p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Planned Roadmap Accordion */}
      {showRoadmap && (
        <div className="rounded-xl bg-[#0B0F17] border border-slate-800/80 p-4 space-y-3 animate-in fade-in duration-150">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-amber-400" />
            <h3 className="text-xs sm:text-sm font-semibold text-slate-200">
              Upcoming Capabilities Roadmap (Phases 5–8)
            </h3>
          </div>
          <p className="text-xs text-slate-400">
            Features currently in planned development. These will be integrated incrementally following validation.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-1">
            {plannedRoadmap.map((item) => (
              <div
                key={item.phase}
                className="p-3 rounded-lg bg-slate-900/60 border border-slate-800 space-y-1"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono font-semibold text-amber-400/90">
                    {item.phase}
                  </span>
                  <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-amber-500/10 text-amber-400/80 border border-amber-500/20">
                    Planned
                  </span>
                </div>
                <h4 className="text-xs font-semibold text-slate-200">{item.title}</h4>
                <p className="text-[11px] text-slate-400 leading-normal">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
