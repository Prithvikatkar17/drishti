'use client';

import React, { useState, useMemo, useRef } from 'react';
import {
  AlertCircle,
  X,
  Loader2,
  CheckCircle2,
} from 'lucide-react';
import { GithubIcon } from '@/components/common/GithubIcon';

interface RepoInputCardProps {
  onAnalyze: (url: string) => void;
  inputRef?: React.RefObject<HTMLInputElement | null>;
  isLoading?: boolean;
  apiError?: string | null;
}

const QUICK_EXAMPLES = [
  { label: 'shadcn-ui/ui', url: 'https://github.com/shadcn-ui/ui' },
  { label: 'astral-sh/uv', url: 'https://github.com/astral-sh/uv' },
  { label: 'fastapi/fastapi', url: 'https://github.com/fastapi/fastapi' },
];

export const RepoInputCard: React.FC<RepoInputCardProps> = ({
  onAnalyze,
  inputRef: externalInputRef,
  isLoading = false,
  apiError = null,
}) => {
  const [repoUrl, setRepoUrl] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const internalInputRef = useRef<HTMLInputElement>(null);
  const activeInputRef = externalInputRef || internalInputRef;

  const { parsedRepo, syntaxError } = useMemo(() => {
    const trimmed = repoUrl.trim();
    if (!trimmed) {
      return { parsedRepo: null, syntaxError: null };
    }

    const githubRegex =
      /^(?:https?:\/\/)?(?:www\.)?github\.com\/([a-zA-Z0-9_.-]+)\/([a-zA-Z0-9_.-]+?)(?:\.git|\/.*)?$/;
    const shorthandRegex = /^([a-zA-Z0-9_.-]+)\/([a-zA-Z0-9_.-]+?)(?:\.git|\/)?$/;
    const sshRegex = /^git@github\.com:([a-zA-Z0-9_.-]+)\/([a-zA-Z0-9_.-]+?)(?:\.git|\/)?$/;

    const matchGithub = trimmed.match(githubRegex);
    const matchShorthand = trimmed.match(shorthandRegex);
    const matchSsh = trimmed.match(sshRegex);

    if (matchGithub) {
      return {
        parsedRepo: { owner: matchGithub[1], repo: matchGithub[2].replace(/\.git$/, '') },
        syntaxError: null,
      };
    } else if (matchSsh) {
      return {
        parsedRepo: { owner: matchSsh[1], repo: matchSsh[2].replace(/\.git$/, '') },
        syntaxError: null,
      };
    } else if (matchShorthand) {
      return {
        parsedRepo: { owner: matchShorthand[1], repo: matchShorthand[2].replace(/\.git$/, '') },
        syntaxError: null,
      };
    } else {
      const err =
        trimmed.length > 5
          ? 'Enter a valid GitHub URL (e.g. owner/repo or https://github.com/owner/repo)'
          : null;
      return { parsedRepo: null, syntaxError: err };
    }
  }, [repoUrl]);

  const activeError = submitError || syntaxError || apiError;

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = repoUrl.trim();
    if (!trimmed) {
      setSubmitError('Please provide a repository URL or shorthand');
      return;
    }

    if (!parsedRepo) {
      setSubmitError('Invalid format. Use owner/repo or https://github.com/owner/repo');
      return;
    }

    setSubmitError(null);
    const fullUrl = `https://github.com/${parsedRepo.owner}/${parsedRepo.repo}`;
    onAnalyze(fullUrl);
  };

  const handleSelectQuick = (url: string) => {
    setRepoUrl(url);
    setSubmitError(null);
    onAnalyze(url);
  };

  const handleClear = () => {
    setRepoUrl('');
    setSubmitError(null);
    if (activeInputRef.current) {
      activeInputRef.current.focus();
    }
  };

  return (
    <div className="space-y-4">
      {/* Borderless Hero Heading */}
      <div className="space-y-1.5">
        <h1 className="text-2xl sm:text-[26px] font-semibold text-zinc-950 dark:text-zinc-100 tracking-tight font-sans">
          Inspect any GitHub repository
        </h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400 font-sans">
          Explore AST symbol topology, cross-file dependencies, vector search, and grounded code Q&amp;A.
        </p>
      </div>

      {/* Sleek Command Input Bar */}
      <form onSubmit={handleSubmit} className="space-y-2.5">
        <div
          className={`h-12 bg-white dark:bg-[#0F0F12] border rounded-lg flex items-center px-3.5 gap-3 shadow-sm transition-colors ${
            activeError
              ? 'border-rose-500/70'
              : parsedRepo
              ? 'border-zinc-400 dark:border-zinc-600'
              : 'border-zinc-200 dark:border-zinc-800 focus-within:border-zinc-400 dark:focus-within:border-zinc-600'
          }`}
        >
          <GithubIcon className="w-4 h-4 text-zinc-400 dark:text-zinc-500 shrink-0" />

          <input
            ref={activeInputRef}
            type="text"
            aria-label="GitHub Repository URL or owner/repo"
            value={repoUrl}
            onChange={(e) => {
              setRepoUrl(e.target.value);
              if (submitError) setSubmitError(null);
            }}
            placeholder="https://github.com/owner/repository or owner/repo"
            className="flex-1 bg-transparent text-sm text-zinc-950 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none font-sans min-w-0"
          />

          {parsedRepo && !activeError && (
            <span className="hidden sm:inline-flex items-center gap-1 text-xs font-sans text-emerald-600 dark:text-emerald-400 shrink-0">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>
                {parsedRepo.owner}/{parsedRepo.repo}
              </span>
            </span>
          )}

          {repoUrl && (
            <button
              type="button"
              onClick={handleClear}
              className="p-1 rounded text-zinc-400 hover:text-zinc-700 dark:text-zinc-500 dark:hover:text-zinc-200 transition-colors shrink-0"
              aria-label="Clear input"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="submit"
            disabled={isLoading}
            className="px-4 py-1.5 rounded-md bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white disabled:opacity-50 text-white dark:text-zinc-950 text-xs font-medium font-sans transition-colors shrink-0 inline-flex items-center gap-1.5"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Inspecting...</span>
              </>
            ) : (
              <span>Inspect</span>
            )}
          </button>
        </div>

        {/* Inline Quick-Try Links */}
        <div className="flex items-center gap-2 flex-wrap text-xs font-sans text-zinc-500">
          <span>Try:</span>
          {QUICK_EXAMPLES.map((item, idx) => (
            <React.Fragment key={item.label}>
              <button
                type="button"
                onClick={() => handleSelectQuick(item.url)}
                disabled={isLoading}
                className="text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors disabled:opacity-50"
              >
                {item.label}
              </button>
              {idx < QUICK_EXAMPLES.length - 1 && <span className="text-zinc-300 dark:text-zinc-700">&middot;</span>}
            </React.Fragment>
          ))}
        </div>

        {/* Error Notice */}
        {activeError && (
          <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/50 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2 font-sans">
            <AlertCircle className="w-4 h-4 text-rose-500 dark:text-rose-400 shrink-0" />
            <span>{activeError}</span>
          </div>
        )}
      </form>
    </div>
  );
};
