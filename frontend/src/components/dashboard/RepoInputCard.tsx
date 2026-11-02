'use client';

import React, { useState, useMemo, useRef } from 'react';
import {
  ArrowRight,
  AlertCircle,
  CornerDownLeft,
  X,
  Code2,
  Loader2,
  CheckCircle2,
} from 'lucide-react';
import { GithubIcon } from '@/components/common/GithubIcon';
import { QUICK_REPOS } from '@/data/mockData';

interface RepoInputCardProps {
  onAnalyze: (url: string) => void;
  inputRef?: React.RefObject<HTMLInputElement | null>;
  isLoading?: boolean;
  apiError?: string | null;
}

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

  // Pure derived state parsing for GitHub repository URL
  const { parsedRepo, syntaxError } = useMemo(() => {
    const trimmed = repoUrl.trim();
    if (!trimmed) {
      return { parsedRepo: null, syntaxError: null };
    }

    const githubRegex = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([a-zA-Z0-9_.-]+)\/([a-zA-Z0-9_.-]+?)(?:\.git|\/.*)?$/;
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
    if (activeInputRef.current) {
      activeInputRef.current.focus();
    }
  };

  const handleClear = () => {
    setRepoUrl('');
    setSubmitError(null);
    if (activeInputRef.current) {
      activeInputRef.current.focus();
    }
  };

  return (
    <div className="rounded-2xl bg-[#0B0F17] border border-slate-800/90 p-5 sm:p-6 space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Code2 className="w-4 h-4 text-violet-400" />
          <h2 className="text-sm sm:text-base font-semibold text-slate-100 font-sans">
            Analyze a Repository
          </h2>
        </div>

        {parsedRepo && (
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-950/60 border border-emerald-700/50 text-emerald-300 text-xs font-mono">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            <span>Target: {parsedRepo.owner}/{parsedRepo.repo}</span>
          </div>
        )}
      </div>

      {/* Main Input Form */}
      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="flex flex-col sm:flex-row items-stretch gap-2">
          <div className="relative flex-1 group">
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500 group-focus-within:text-violet-400 transition-colors">
              <GithubIcon className="w-4 h-4" />
            </div>

            <input
              ref={activeInputRef}
              type="text"
              aria-label="GitHub Repository URL or owner/repo"
              value={repoUrl}
              onChange={(e) => {
                setRepoUrl(e.target.value);
                if (submitError) setSubmitError(null);
              }}
              placeholder="https://github.com/owner/repository or owner/repo (e.g. fastapi/fastapi)"
              className={`w-full h-11 pl-10 pr-9 rounded-xl bg-[#070A10] border text-xs sm:text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none transition-colors font-mono ${
                activeError
                  ? 'border-rose-500/70 focus:border-rose-500'
                  : parsedRepo
                  ? 'border-emerald-500/60 focus:border-emerald-500'
                  : 'border-slate-800 focus:border-violet-500'
              }`}
            />

            {repoUrl && (
              <button
                type="button"
                onClick={handleClear}
                className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-500 hover:text-slate-300 transition-colors"
                aria-label="Clear input"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <button
            type="submit"
            disabled={!repoUrl.trim() || isLoading}
            className={`h-11 px-5 rounded-xl flex items-center justify-center gap-2 font-medium text-xs sm:text-sm transition-colors ${
              repoUrl.trim() && !isLoading
                ? 'bg-violet-600 hover:bg-violet-500 text-white cursor-pointer active:scale-[0.99]'
                : 'bg-slate-800 text-slate-500 border border-slate-700/50 cursor-not-allowed'
            }`}
          >
            {isLoading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin text-violet-300" />
                <span>Analyzing...</span>
              </>
            ) : (
              <>
                <span>Analyze</span>
                <CornerDownLeft className="w-3.5 h-3.5 opacity-60 hidden sm:inline" />
              </>
            )}
          </button>
        </div>

        {activeError && (
          <div className="flex items-center gap-1.5 text-xs text-rose-400 font-mono" role="alert">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{activeError}</span>
          </div>
        )}
      </form>

      {/* Quick Suggestions Chips */}
      <div className="pt-2 border-t border-slate-800/60 flex flex-wrap items-center gap-2">
        <span className="text-[11px] text-slate-500 font-mono">
          Sample shortcuts:
        </span>
        {QUICK_REPOS.slice(0, 3).map((url) => {
          const shortName = url.replace('https://github.com/', '');
          return (
            <button
              key={url}
              type="button"
              onClick={() => handleSelectQuick(url)}
              className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-[11px] font-mono text-slate-400 hover:text-violet-300 hover:border-slate-700 transition-colors flex items-center gap-1.5"
            >
              <span>{shortName}</span>
              <ArrowRight className="w-2.5 h-2.5 text-slate-500" />
            </button>
          );
        })}
      </div>
    </div>
  );
};
