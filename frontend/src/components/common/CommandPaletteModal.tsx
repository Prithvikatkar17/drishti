'use client';

import React, { useState, useMemo, useEffect } from 'react';
import {
  Search,
  FileText,
  ArrowRight,
  X,
  Network,
} from 'lucide-react';
import { GithubIcon } from '@/components/common/GithubIcon';
import { InspectRepoResponse } from '@/types';

interface CommandPaletteModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAnalyzeRepo: (url: string) => void;
  activeRepo?: InspectRepoResponse | null;
  onSelectFile?: (filePath: string) => void;
  onOpenArchitecture?: () => void;
}

const BENCHMARKS = [
  { label: 'fastapi/fastapi', url: 'https://github.com/fastapi/fastapi', color: '#3572A5' },
  { label: 'astral-sh/uv', url: 'https://github.com/astral-sh/uv', color: '#DEA584' },
  { label: 'pallets/click', url: 'https://github.com/pallets/click', color: '#3572A5' },
  { label: 'shadcn-ui/ui', url: 'https://github.com/shadcn-ui/ui', color: '#3178C6' },
];

function parseGitHubTarget(raw: string): { owner: string; repo: string; url: string } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const githubRegex =
    /^(?:https?:\/\/)?(?:www\.)?github\.com\/([a-zA-Z0-9_.-]+)\/([a-zA-Z0-9_.-]+?)(?:\.git|\/.*)?$/;
  const shorthandRegex = /^([a-zA-Z0-9_.-]+)\/([a-zA-Z0-9_.-]+?)(?:\.git|\/)?$/;
  const sshRegex = /^git@github\.com:([a-zA-Z0-9_.-]+)\/([a-zA-Z0-9_.-]+?)(?:\.git|\/)?$/;

  const m = trimmed.match(githubRegex) || trimmed.match(sshRegex) || trimmed.match(shorthandRegex);
  if (!m) return null;

  const owner = m[1];
  const repo = m[2].replace(/\.git$/, '');
  return { owner, repo, url: `https://github.com/${owner}/${repo}` };
}

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  isOpen,
  onClose,
  onAnalyzeRepo,
  activeRepo,
  onSelectFile,
  onOpenArchitecture,
}) => {
  const [query, setQuery] = useState('');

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

  const parsedTarget = useMemo(() => parseGitHubTarget(query), [query]);

  const matchingFiles = useMemo(() => {
    if (!activeRepo) return [];
    const blobs = activeRepo.structure.items.filter((item) => item.type === 'blob');
    const q = query.trim().toLowerCase();
    if (!q) {
      return blobs.slice(0, 6);
    }
    return blobs
      .filter((item) => item.path.toLowerCase().includes(q))
      .slice(0, 10);
  }, [activeRepo, query]);

  const filteredBenchmarks = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return BENCHMARKS;
    return BENCHMARKS.filter((b) => b.label.toLowerCase().includes(q));
  }, [query]);

  if (!isOpen) return null;

  const handleClose = () => {
    setQuery('');
    onClose();
  };

  const handleTriggerRepo = (url: string) => {
    setQuery('');
    onClose();
    onAnalyzeRepo(url);
  };

  const handleTriggerFile = (filePath: string) => {
    setQuery('');
    onClose();
    onSelectFile?.(filePath);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (parsedTarget) {
      handleTriggerRepo(parsedTarget.url);
      return;
    }
    if (matchingFiles.length > 0 && onSelectFile) {
      handleTriggerFile(matchingFiles[0].path);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Command Palette"
      className="fixed inset-0 z-50 flex items-start justify-center pt-20 sm:pt-24 px-4"
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/75 backdrop-blur-sm transition-opacity"
        onClick={handleClose}
      />

      {/* Palette Card */}
      <div className="relative z-10 bg-white dark:bg-[#0F0F12] border border-zinc-200 dark:border-zinc-800 rounded-lg shadow-2xl max-w-xl w-full overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        <form onSubmit={handleSubmit} className="flex items-center px-3.5 h-12 border-b border-zinc-200 dark:border-zinc-800 gap-2.5">
          <Search className="w-4 h-4 text-zinc-400 dark:text-zinc-500 shrink-0" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              activeRepo
                ? `Search files in ${activeRepo.metadata.full_name} or enter owner/repo...`
                : 'Enter GitHub URL or owner/repo (e.g. pallets/click)...'
            }
            className="flex-1 bg-transparent text-sm text-zinc-950 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none font-sans min-w-0"
          />
          <button
            type="button"
            onClick={handleClose}
            className="p-1 rounded text-zinc-400 dark:text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-200 transition-colors"
            aria-label="Close command palette"
          >
            <X className="w-4 h-4" />
          </button>
        </form>

        <div className="max-h-80 overflow-y-auto divide-y divide-zinc-100 dark:divide-zinc-800/70">
          {/* Direct Repository Inspect Action */}
          {parsedTarget && (
            <div className="p-2">
              <div className="px-2 py-1 text-[11px] font-medium text-zinc-500 font-sans">
                Inspect Repository
              </div>
              <button
                type="button"
                onClick={() => handleTriggerRepo(parsedTarget.url)}
                className="w-full flex items-center justify-between px-2.5 py-2 rounded-md bg-zinc-100 hover:bg-zinc-200/80 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-left text-xs font-sans text-zinc-950 dark:text-zinc-100 transition-colors"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <GithubIcon className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400 shrink-0" />
                  <span className="truncate">
                    Inspect <span className="font-semibold">{parsedTarget.owner}/{parsedTarget.repo}</span>
                  </span>
                </span>
                <span className="text-[11px] text-zinc-500 dark:text-zinc-400 inline-flex items-center gap-1 shrink-0">
                  <span>Enter</span>
                  <ArrowRight className="w-3 h-3" />
                </span>
              </button>
            </div>
          )}

          {/* Active Repository Actions */}
          {activeRepo && onOpenArchitecture && (
            <div className="p-2">
              <div className="px-2 py-1 text-[11px] font-medium text-zinc-500 font-sans">
                Workspace Actions
              </div>
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  onClose();
                  onOpenArchitecture();
                }}
                className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800/80 text-left text-xs font-sans text-zinc-700 hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-zinc-100 transition-colors"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Network className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 shrink-0" />
                  <span className="truncate">Generate Architecture Overview</span>
                </span>
                <ArrowRight className="w-3 h-3 text-zinc-400 dark:text-zinc-600 shrink-0" />
              </button>
            </div>
          )}

          {/* Matching Files in Active Repository */}
          {activeRepo && matchingFiles.length > 0 && onSelectFile && (
            <div className="p-2">
              <div className="px-2 py-1 text-[11px] font-medium text-zinc-500 font-sans">
                Files in {activeRepo.metadata.full_name}
              </div>
              <div className="space-y-0.5">
                {matchingFiles.map((file) => (
                  <button
                    key={file.path}
                    type="button"
                    onClick={() => handleTriggerFile(file.path)}
                    className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800/80 text-left text-xs font-mono text-zinc-700 hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-zinc-100 transition-colors"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <FileText className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 shrink-0" />
                      <span className="truncate">{file.path}</span>
                    </span>
                    <ArrowRight className="w-3 h-3 text-zinc-400 dark:text-zinc-600 shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Quick Benchmarks */}
          {filteredBenchmarks.length > 0 && (
            <div className="p-2">
              <div className="px-2 py-1 text-[11px] font-medium text-zinc-500 font-sans">
                Switch Benchmark Repository
              </div>
              <div className="space-y-0.5">
                {filteredBenchmarks.map((bench) => (
                  <button
                    key={bench.label}
                    type="button"
                    onClick={() => handleTriggerRepo(bench.url)}
                    className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800/80 text-left text-xs font-sans text-zinc-700 hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-zinc-100 transition-colors"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: bench.color }}
                      />
                      <span className="truncate">{bench.label}</span>
                    </span>
                    <ArrowRight className="w-3 h-3 text-zinc-400 dark:text-zinc-600 shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="px-3.5 py-2 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#09090B] flex items-center justify-between text-[11px] text-zinc-500 font-sans">
          <span>Type owner/repo or filename</span>
          <span>ESC to close</span>
        </div>
      </div>
    </div>
  );
};
