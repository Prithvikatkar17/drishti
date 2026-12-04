'use client';

import React, { useEffect } from 'react';
import { X, AlertCircle, GitBranch } from 'lucide-react';

interface NoticeModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  repoUrl?: string;
  errorMessage?: string | null;
}

export const NoticeModal: React.FC<NoticeModalProps> = ({
  isOpen,
  onClose,
  title,
  repoUrl,
  errorMessage,
}) => {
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
      <div className="relative w-full max-w-md rounded-2xl bg-[#0D0F17] border border-white/[0.07] p-5 shadow-2xl z-10 animate-in fade-in zoom-in-95 duration-150">
        <div className="flex items-start justify-between pb-3 border-b border-white/[0.07]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-indigo-500/10 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
              <AlertCircle className="w-4 h-4" />
            </div>
            <h3 id="modal-title" className="text-sm font-semibold text-slate-100">
              {title}
            </h3>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:text-slate-100 hover:bg-[#181C28] transition-colors"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="py-4 space-y-3">
          {repoUrl && (
            <div className="p-3 rounded-xl bg-[#12151F] border border-white/[0.07] flex items-center gap-2.5">
              <GitBranch className="w-4 h-4 text-indigo-400 shrink-0" />
              <p className="text-xs font-mono text-slate-200 truncate">{repoUrl}</p>
            </div>
          )}

          {errorMessage && (
            <div className="rounded-xl bg-rose-950/30 border border-rose-800/50 p-3.5 text-xs text-rose-200 leading-relaxed">
              {errorMessage}
            </div>
          )}
        </div>

        <div className="flex justify-end pt-2 border-t border-white/[0.07]">
          <button
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium transition-colors"
          >
            Dismiss
          </button>
        </div>
      </div>
    </div>
  );
};
