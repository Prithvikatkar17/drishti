'use client';

import React from 'react';
import { Eye, Sparkles, Layers, Cpu, ArrowRight } from 'lucide-react';

interface WelcomeSectionProps {
  onLearnMore?: () => void;
}

export const WelcomeSection: React.FC<WelcomeSectionProps> = ({ onLearnMore }) => {
  return (
    <div className="relative overflow-hidden rounded-3xl bg-gradient-to-b from-[#111726] to-[#0A0E17] border border-slate-800/80 p-6 sm:p-8 lg:p-10 shadow-2xl shadow-indigo-950/20">
      {/* Decorative ambient gradients */}
      <div className="pointer-events-none absolute -top-24 -right-24 w-96 h-96 bg-indigo-500/10 rounded-full blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -left-24 w-80 h-80 bg-cyan-500/10 rounded-full blur-3xl" />
      
      {/* Subtle grid pattern background */}
      <div 
        className="pointer-events-none absolute inset-0 opacity-[0.03]" 
        style={{
          backgroundImage: 'radial-gradient(circle at 1px 1px, #fff 1px, transparent 0)',
          backgroundSize: '24px 24px',
        }}
      />

      <div className="relative z-10 max-w-3xl space-y-5">
        {/* Top Eyebrow Tag */}
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-indigo-300 text-xs font-mono font-medium">
          <Eye className="w-3.5 h-3.5 text-cyan-400" />
          <span>DRISHTI · AI-Powered Repository Explorer</span>
        </div>

        {/* Welcome Heading */}
        <div className="space-y-2">
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-white font-sans leading-tight">
            See Beyond the <span className="brand-gradient-text">Code.</span>
          </h1>
          <p className="text-sm sm:text-base text-slate-300 font-normal leading-relaxed">
            Welcome to <strong className="text-slate-100 font-semibold font-mono">DRISHTI</strong>. Provide any public or private GitHub repository to map its full architectural blueprint, trace complex execution paths, and interrogate the codebase using context-aware AI.
          </p>
        </div>

        {/* Action Button & Learn More */}
        {onLearnMore && (
          <div className="pt-1">
            <button
              onClick={onLearnMore}
              className="inline-flex items-center gap-2 text-xs font-mono font-medium text-indigo-400 hover:text-indigo-300 transition-colors group"
            >
              <span>Learn how topological blueprinting works</span>
              <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
            </button>
          </div>
        )}

        {/* Feature Highlights Pills */}
        <div className="pt-2 grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="flex items-center gap-2.5 p-3 rounded-2xl bg-slate-900/60 border border-slate-800/70 text-slate-300 text-xs">
            <div className="p-1.5 rounded-lg bg-indigo-500/10 text-indigo-400 shrink-0">
              <Layers className="w-4 h-4" />
            </div>
            <div>
              <p className="font-semibold text-slate-200">Architecture Mapping</p>
              <p className="text-[11px] text-slate-400">Auto-generated blueprints</p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 p-3 rounded-2xl bg-slate-900/60 border border-slate-800/70 text-slate-300 text-xs">
            <div className="p-1.5 rounded-lg bg-cyan-500/10 text-cyan-400 shrink-0">
              <Cpu className="w-4 h-4" />
            </div>
            <div>
              <p className="font-semibold text-slate-200">AI Code Inquiry</p>
              <p className="text-[11px] text-slate-400">Conversational reasoning</p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 p-3 rounded-2xl bg-slate-900/60 border border-slate-800/70 text-slate-300 text-xs">
            <div className="p-1.5 rounded-lg bg-purple-500/10 text-purple-400 shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <p className="font-semibold text-slate-200">Symbol Navigation</p>
              <p className="text-[11px] text-slate-400">Deep cross-file linking</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};