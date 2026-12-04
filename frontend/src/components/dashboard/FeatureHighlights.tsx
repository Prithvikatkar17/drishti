'use client';

import React from 'react';
import {
  Code2,
  Layers,
  Cpu,
  Database,
  SearchCode,
  MessageSquareCode,
} from 'lucide-react';

export const FeatureHighlights: React.FC = () => {
  const subsystems = [
    {
      icon: Code2,
      title: 'Tree-sitter AST & Dependencies',
      description: '8 languages, symbols & dependency cycle checks.',
    },
    {
      icon: Layers,
      title: 'AST-Aware Code Chunking',
      description: 'Function & class chunks with SHA-256 hashes.',
    },
    {
      icon: Cpu,
      title: 'Local Jina 768-D Embeddings',
      description: '768-D local CPU vectors with SQLite caching.',
    },
    {
      icon: Database,
      title: 'Isolated FAISS Vector Storage',
      description: 'Per-repo FAISS IndexIDMap2 & SQLite metadata.',
    },
    {
      icon: SearchCode,
      title: 'Semantic Code Search',
      description: 'Cosine similarity with path & language filters.',
    },
    {
      icon: MessageSquareCode,
      title: 'Grounded RAG & Explanations',
      description: 'Grounded Q&A citations & symbol explanations.',
    },
  ];

  return (
    <div className="space-y-4 pt-8 border-t border-zinc-200/80 dark:border-zinc-800/60">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-100 font-sans">
          Intelligence Subsystems
        </h2>
        <p className="text-xs text-zinc-500 dark:text-zinc-400 font-sans hidden sm:block">
          Local static analysis, neural vector indexing, and grounded repository Q&amp;A.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {subsystems.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.title}
              className="rounded-lg bg-white dark:bg-[#0F0F12] border border-zinc-200 dark:border-zinc-800/80 p-4 space-y-1.5"
            >
              <div className="flex items-center gap-2">
                <div className="w-6 h-6 rounded-md bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-center text-zinc-700 dark:text-zinc-300 shrink-0">
                  <Icon className="w-3.5 h-3.5" />
                </div>
                <h3 className="text-xs font-semibold text-zinc-950 dark:text-zinc-100 font-sans truncate">
                  {item.title}
                </h3>
              </div>
              <p className="text-xs text-zinc-600 dark:text-zinc-400 line-clamp-1 font-sans">
                {item.description}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
};
