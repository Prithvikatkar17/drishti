'use client';

import React, { useState, useMemo, useRef } from 'react';
import {
  ArrowRight,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  CornerDownLeft,
  X,
  Code2,
  Loader2,
} from 'lucide-react';
import { GithubIcon } from '@/components/common/GithubIcon';
import { QUICK_REPOS } from '@/data/mockData';

interface RepoInputCardProps {
  onAnalyze: (url: string) => void;
  inputRef?: React.RefObject<HTMLInputElement | null>;
}

export const RepoInputCard: React.FC<RepoInputCardProps> = ({
  onAnalyze,
  inputRef: externalInputRef,
}) => {
  const [repoUrl, setRepoUrl] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const internalInputRef = useRef<HTMLInputElement>(null);
  const activeInputRef = externalInputRef || internalInputRef;

  // Pure derived state parsing for GitHub repository URL without useEffect setState
  const { parsedRepo, syntaxError } = useMemo(() => {
    const trimmed = repoUrl.trim();
    if (!trimmed) {
      return { parsedRepo: null, syntaxError: null };
    }

    // Accepts:
    // https://github.com/owner/repo
    // http://github.com/owner/repo
    // github.com/owner/repo
    // git@github.com:owner/repo
    // owner/repo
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
          ? 'Please enter a valid GitHub repository URL (e.g. https://github.com/owner/repo, owner/repo, or git@github.com:owner/repo)'
          : null;
      return { parsedRepo: null, syntaxError: err };
    }
  }, [repoUrl]);

  const activeError = submitError || syntaxError;

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = repoUrl.trim();
    if (!trimmed) {
      setSubmitError('Please provide a repository URL');
      return;
    }

    if (!parsedRepo) {
      setSubmitError('Invalid repository format. Use: https://github.com/owner/repo or owner/repo');
      return;
    }

    setSubmitError(null);
    setIsSubmitting(true);

    const fullUrl = `https://github.com/${parsedRepo.owner}/${parsedRepo.repo}`;

    // Brief simulated dispatch to show loading state
    setTimeout(() => {
      setIsSubmitting(false);
      onAnalyze(fullUrl);
    }, 350);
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
    <div className="rounded-3xl bg-[#0F141F] border border-slate-800/90 p-5 sm:p-7 shadow-xl shadow-black/40 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="p-1 rounded-lg bg-indigo-500/10 text-indigo-400">
              <Code2 className="w-4 h-4" />
            </span>
            <h2 className="text-base sm:text-lg font-semibold text-slate-100 font-sans">
              Analyze a Repository
            </h2>
          </div>
          <p className="text-xs text-slate-400">
            Enter any public GitHub repository to index AST structures, trace modules, and query the code.
          </p>
        </div>

        {/* Dynamic status pill */}
        {parsedRepo && (
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-950/60 border border-emerald-700/50 text-emerald-300 text-xs font-mono self-start sm:self-auto">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            <span>Target: {parsedRepo.owner}/{parsedRepo.repo}</span>
          </div>
        )}
      </div>

      {/* Main Input Form */}
      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="relative flex flex-col sm:flex-row items-stretch gap-2.5">
          <div className="relative flex-1 group">
            {/* Left GitHub icon */}
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500 group-focus-within:text-indigo-400 transition-colors">
              <GithubIcon className="w-5 h-5" />
            </div>

            {/* URL Input */}
            <input
              ref={activeInputRef}
              type="text"
              aria-label="GitHub Repository URL"
              value={repoUrl}
              onChange={(e) => {
                setRepoUrl(e.target.value);
                if (submitError) setSubmitError(null);
              }}
              placeholder="https://github.com/owner/repository (e.g. facebook/react)"
              className={`w-full h-12 pl-11 pr-10 rounded-2xl bg-[#080B11] border text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none transition-all duration-200 font-mono ${
                activeError
                  ? 'border-rose-500/60 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20'
                  : parsedRepo
                  ? 'border-emerald-500/50 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20'
                  : 'border-slate-800 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20'
              }`}
            />

            {/* Clear Button */}
            {repoUrl && (
              <button
                type="button"
                onClick={handleClear}
                className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-500 hover:text-slate-300 transition-colors"
                aria-label="Clear input"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Analyze Repository Button */}
          <button
            type="submit"
            disabled={!repoUrl.trim() || isSubmitting}
            className={`h-12 px-6 rounded-2xl flex items-center justify-center gap-2 font-medium text-sm transition-all duration-200 shadow-lg ${
              repoUrl.trim() && !isSubmitting
                ? 'bg-gradient-to-r from-indigo-600 via-indigo-500 to-cyan-500 hover:from-indigo-500 hover:to-cyan-400 text-white shadow-indigo-600/25 cursor-pointer active:scale-[0.98]'
                : 'bg-slate-800 text-slate-500 border border-slate-700/50 cursor-not-allowed shadow-none'
            }`}
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin text-indigo-300" />
                <span>Validating...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>Analyze Repository</span>
                <CornerDownLeft className="w-3.5 h-3.5 opacity-60 hidden sm:inline" />
              </>
            )}
          </button>
        </div>

        {/* Validation Error Message */}
        {activeError && (
          <div className="flex items-center gap-2 text-xs text-rose-400 pt-1" role="alert">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{activeError}</span>
          </div>
        )}
      </form>

      {/* Quick Suggestions Chips */}
      <div className="pt-2 border-t border-slate-800/60 flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-medium text-slate-500 font-mono">
          Quick analyze:
        </span>
        {QUICK_REPOS.map((url) => {
          const shortName = url.replace('https://github.com/', '');
          return (
            <button
              key={url}
              type="button"
              onClick={() => handleSelectQuick(url)}
              className="px-2.5 py-1 rounded-xl bg-slate-900/90 border border-slate-800 text-[11px] font-mono text-slate-300 hover:text-indigo-300 hover:border-indigo-500/40 hover:bg-indigo-950/20 transition-all duration-150 flex items-center gap-1.5"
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
