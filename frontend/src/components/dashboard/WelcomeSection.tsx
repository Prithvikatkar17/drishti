'use client';

import React from 'react';
import { Eye, ArrowRight } from 'lucide-react';

interface WelcomeSectionProps {
  onLearnMore?: () => void;
}

export const WelcomeSection: React.FC<WelcomeSectionProps> = ({ onLearnMore }) => {
  return (
    <div className="relative overflow-hidden rounded-2xl bg-[#0B0F17] border border-slate-800/80 px-6 py-6 sm:px-8 sm:py-7">
      <div className="relative z-10 max-w-2xl space-y-2">
        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-violet-500/10 border border-violet-500/20 text-violet-300 text-[11px] font-mono">
          <Eye className="w-3 h-3 text-cyan-400" />
          <span>DRISHTI · Codebase Intelligence</span>
        </div>

        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white font-sans">
          Understand Any Codebase.
        </h1>

        <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
          Explore repository structure, discover code relationships, and understand how your software works.
        </p>

        {onLearnMore && (
          <div className="pt-1">
            <button
              onClick={onLearnMore}
              className="inline-flex items-center gap-1.5 text-xs font-mono text-indigo-400 hover:text-indigo-300 transition-colors group"
            >
              <span>Explore repository architecture</span>
              <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
