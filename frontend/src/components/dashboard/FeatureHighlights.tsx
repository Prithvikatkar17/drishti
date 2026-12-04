'use client';

import React from 'react';
import {
  Code2,
  Layers,
  Cpu,
  Database,
  SearchCode,
  MessageSquareCode,
  CheckCircle2,
} from 'lucide-react';

export const FeatureHighlights: React.FC = () => {
  const subsystems = [
    {
      icon: Code2,
      title: 'Tree-sitter AST & Dependencies',
      description:
        'Parses Python, TypeScript, JavaScript, Java, Go, Rust, C, and C++ into symbol tables and cycle-checked dependency graphs.',
    },
    {
      icon: Layers,
      title: 'AST-Aware Code Chunking',
      description:
        'Splits source files along structural function and class boundaries with deterministic SHA-256 content fingerprints.',
    },
    {
      icon: Cpu,
      title: 'Local Jina 768-D Embeddings',
      description:
        'Generates unit L2-normalized vectors locally on CPU using jina-embeddings-v2-base-code with SQLite content-hash caching.',
    },
    {
      icon: Database,
      title: 'Isolated FAISS Vector Storage',
      description:
        'Persists exact inner-product indexes (IndexIDMap2) synchronized 1:1 with SQLite WAL metadata and chunk source code.',
    },
    {
      icon: SearchCode,
      title: 'Semantic Code Search',
      description:
        'Natural language and code similarity search with over-fetching filters for language, path substring, and min similarity.',
    },
    {
      icon: MessageSquareCode,
      title: 'Grounded RAG & Explanations',
      description:
        'Repository Q&A (/ask) with clickable line citations and targeted file or AST-symbol explanations (/explain) via Gemini.',
    },
  ];

  return (
    <div className="space-y-4 pt-2">
      <div className="flex items-center justify-between">
        <div className="space-y-0.5">
          <h2 className="text-sm sm:text-base font-semibold text-slate-100 font-sans">
            Active Intelligence Subsystems
          </h2>
          <p className="text-xs text-slate-400">
            End-to-end static analysis, local neural indexing, and grounded AI retrieval.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {subsystems.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.title}
              className="rounded-xl bg-[#0D0F17] border border-white/[0.07] p-4 space-y-2 flex flex-col justify-between"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <div className="w-7 h-7 rounded-lg bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400">
                    <Icon className="w-4 h-4" />
                  </div>
                  <span className="text-[10px] font-mono text-emerald-400 flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>Active</span>
                  </span>
                </div>

                <h3 className="text-xs sm:text-sm font-semibold text-slate-200">{item.title}</h3>
                <p className="text-xs text-slate-400 leading-relaxed">{item.description}</p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
