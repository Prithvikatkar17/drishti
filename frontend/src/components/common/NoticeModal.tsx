'use client';

import React, { useEffect } from 'react';
import { X, Sparkles, CheckCircle2, GitBranch, ArrowRight, ShieldAlert } from 'lucide-react';

interface NoticeModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  repoUrl?: string;
}

export const NoticeModal: React.FC<NoticeModalProps> = ({
  isOpen,
  onClose,
  title,
  repoUrl,
}) => {
  // Close on Escape key press
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/75 backdrop-blur-sm transition-opacity"
        onClick={onClose}
      />

      {/* Modal Card */}
      <div className="relative w-full max-w-lg rounded-2xl bg-[#0F141F] border border-slate-800 p-6 shadow-2xl shadow-indigo-950/40 z-10 animate-in fade-in zoom-in-95 duration-200">
        <div className="flex items-start justify-between pb-4 border-b border-slate-800/80">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-500/10 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h3 id="modal-title" className="text-base font-semibold text-slate-100">
                {title}
              </h3>
              <p className="text-xs text-slate-400">Phase 1: Frontend Architecture</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="py-5 space-y-4">
          {repoUrl && (
            <div className="p-3 rounded-xl bg-slate-900/90 border border-slate-800 flex items-center gap-3">
              <GitBranch className="w-4 h-4 text-cyan-400 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-medium text-slate-400 uppercase tracking-wider">
                  Target Repository
                </p>
                <p className="text-sm font-mono text-slate-200 truncate">
                  {repoUrl}
                </p>
              </div>
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            </div>
          )}

          <div className="rounded-xl bg-indigo-950/30 border border-indigo-500/20 p-4">
            <div className="flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 text-indigo-400 shrink-0 mt-0.5" />
              <div className="text-xs text-slate-300 space-y-1.5 leading-relaxed">
                <p className="font-medium text-slate-100">
                  Ready for AI Exploration Engine Integration
                </p>
                <p>
                  You are viewing the <span className="text-indigo-300 font-mono">DRISHTI</span> frontend preview. 
                  Input validation, repository parsing, and layout components are operational.
                </p>
                <p className="text-slate-400">
                  Backend pipelines for AST generation, vector indexing, and real-time LLM reasoning are scheduled for the next deployment milestone.
                </p>
              </div>
            </div>
          </div>

          <div className="border-t border-slate-800/80 pt-3">
            <p className="text-[11px] text-slate-400 font-medium mb-2">Upcoming Capabilities for this Repository:</p>
            <ul className="text-xs text-slate-300 space-y-1.5">
              <li className="flex items-center gap-2">
                <ArrowRight className="w-3.5 h-3.5 text-cyan-400" />
                Automatic system topology & component hierarchy generation
              </li>
              <li className="flex items-center gap-2">
                <ArrowRight className="w-3.5 h-3.5 text-cyan-400" />
                Multi-file context-aware interactive code chat
              </li>
              <li className="flex items-center gap-2">
                <ArrowRight className="w-3.5 h-3.5 text-cyan-400" />
                Symbol tracing and cross-dependency impact analysis
              </li>
            </ul>
          </div>
        </div>

        <div className="pt-3 border-t border-slate-800/80 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold tracking-wide transition-all duration-150 shadow-md shadow-indigo-600/20"
          >
            Acknowledge & Continue
          </button>
        </div>
      </div>
    </div>
  );
};