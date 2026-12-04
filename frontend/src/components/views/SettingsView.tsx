'use client';

import React from 'react';
import {
  Server,
  KeyRound,
  Cpu,
  Database,
  CheckCircle2,
  AlertCircle,
  Code2,
} from 'lucide-react';
import { GithubIcon } from '@/components/common/GithubIcon';
import { BackendHealth } from '@/types';

interface SettingsViewProps {
  isBackendConnected?: boolean | null;
  backendHealth?: BackendHealth | null;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  isBackendConnected = false,
  backendHealth = null,
}) => {
  const apiBase =
    typeof window !== 'undefined'
      ? (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8000')
      : 'http://localhost:8000';

  const ghConfigured = Boolean(backendHealth?.github_token_configured);
  const llmConfigured = Boolean(backendHealth?.llm_configured);

  return (
    <div className="space-y-6 max-w-4xl animate-in fade-in duration-150">
      <div className="rounded-lg bg-white dark:bg-[#0F0F12] border border-zinc-200 dark:border-zinc-800/80 p-6 sm:p-7 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-zinc-200 dark:border-zinc-800/80">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-zinc-950 dark:text-white font-sans tracking-tight">
              System &amp; Environment Diagnostics
            </h2>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1">
              Live status of the FastAPI engine, GitHub REST API quota, Gemini RAG provider, and local neural pipeline.
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-mono border self-start sm:self-auto tabular-nums ${
              isBackendConnected
                ? 'bg-emerald-50 dark:bg-[#0F0F12] border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                : 'bg-amber-50 dark:bg-[#0F0F12] border-amber-200 dark:border-amber-500/30 text-amber-700 dark:text-amber-300'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isBackendConnected ? 'bg-emerald-500 dark:bg-emerald-400' : 'bg-amber-500 dark:bg-amber-400'
              }`}
            />
            {isBackendConnected ? 'Engine Online' : 'Engine Offline'}
          </span>
        </div>

        {/* 1. FastAPI Engine */}
        <div className="p-4 rounded-lg bg-zinc-50 dark:bg-[#0F0F12] border border-zinc-200 dark:border-zinc-800/80 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-zinc-200">
              <Server className="w-4 h-4 text-zinc-600 dark:text-zinc-300" />
              <span>FastAPI Backend Engine</span>
            </div>
            <span className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 tabular-nums">
              {backendHealth?.version ? `v${backendHealth.version}` : 'Version unavailable'}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-xs font-mono">
            <div className="p-2.5 rounded-lg bg-white dark:bg-[#090A0F] border border-zinc-200 dark:border-zinc-800/80 flex items-center justify-between">
              <span className="text-zinc-500">Endpoint</span>
              <span className="text-zinc-800 dark:text-zinc-300 truncate ml-2">{apiBase}</span>
            </div>
            <div className="p-2.5 rounded-lg bg-white dark:bg-[#090A0F] border border-zinc-200 dark:border-zinc-800/80 flex items-center justify-between">
              <span className="text-zinc-500">Service</span>
              <span className="text-zinc-800 dark:text-zinc-300">{backendHealth?.service ?? 'drishti-backend'}</span>
            </div>
          </div>
        </div>

        {/* 2. External Integrations */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* GitHub REST API */}
          <div className="p-4 rounded-lg bg-zinc-50 dark:bg-[#0F0F12] border border-zinc-200 dark:border-zinc-800/80 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-zinc-200">
                <GithubIcon className="w-4 h-4 text-zinc-600 dark:text-zinc-300" />
                <span>GitHub REST API</span>
              </div>
              {ghConfigured ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-mono text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Authenticated
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[11px] font-mono text-amber-600 dark:text-amber-400">
                  <AlertCircle className="w-3.5 h-3.5" />
                  Unauthenticated
                </span>
              )}
            </div>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Rate limit:{' '}
              <span className="font-mono text-zinc-900 dark:text-zinc-200 tabular-nums">
                {ghConfigured ? '5,000 req/hr' : '60 req/hr'}
              </span>
              . {ghConfigured ? 'Private & public repositories enabled.' : 'Set GITHUB_TOKEN in backend/.env to raise quota.'}
            </p>
          </div>

          {/* Gemini RAG & Code Explanations */}
          <div className="p-4 rounded-lg bg-zinc-50 dark:bg-[#0F0F12] border border-zinc-200 dark:border-zinc-800/80 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-zinc-200">
                <KeyRound className="w-4 h-4 text-zinc-600 dark:text-zinc-300" />
                <span>Gemini RAG &amp; Explanations</span>
              </div>
              {llmConfigured ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-mono text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Configured
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[11px] font-mono text-amber-600 dark:text-amber-400">
                  <AlertCircle className="w-3.5 h-3.5" />
                  Key Unset
                </span>
              )}
            </div>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Default model:{' '}
              <code className="px-1.5 py-0.5 rounded bg-white dark:bg-[#090A0F] border border-zinc-200 dark:border-zinc-800/80 font-mono text-[11px] text-zinc-900 dark:text-zinc-200">
                gemini-3.5-flash-lite
              </code>
              . {llmConfigured ? 'Repository Q&A (/ask) and Code Explanations (/explain) active.' : 'Set GEMINI_API_KEY in backend/.env.'}
            </p>
          </div>
        </div>

        {/* 3. Local Neural & Static Pipeline Specs */}
        <div className="p-4 rounded-lg bg-zinc-50 dark:bg-[#0F0F12] border border-zinc-200 dark:border-zinc-800/80 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-zinc-200">
            <Cpu className="w-4 h-4 text-zinc-600 dark:text-zinc-300" />
            <span>Local Neural &amp; Static Analysis Pipeline</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="p-3 rounded-lg bg-white dark:bg-[#090A0F] border border-zinc-200 dark:border-zinc-800/80 space-y-1">
              <div className="flex items-center gap-1.5 text-zinc-800 dark:text-zinc-300 font-medium">
                <Code2 className="w-3.5 h-3.5 text-zinc-600 dark:text-zinc-300" />
                <span>Tree-sitter AST</span>
              </div>
              <p className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                8 languages · Zero-execution CST parsing &amp; cycle detection
              </p>
            </div>

            <div className="p-3 rounded-lg bg-white dark:bg-[#090A0F] border border-zinc-200 dark:border-zinc-800/80 space-y-1">
              <div className="flex items-center gap-1.5 text-zinc-800 dark:text-zinc-300 font-medium">
                <Cpu className="w-3.5 h-3.5 text-zinc-600 dark:text-zinc-300" />
                <span>Jina Embeddings v2</span>
              </div>
              <p className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                768-D · L2-normalized · Local CPU inference &amp; SHA-256 cache
              </p>
            </div>

            <div className="p-3 rounded-lg bg-white dark:bg-[#090A0F] border border-zinc-200 dark:border-zinc-800/80 space-y-1">
              <div className="flex items-center gap-1.5 text-zinc-800 dark:text-zinc-300 font-medium">
                <Database className="w-3.5 h-3.5 text-zinc-600 dark:text-zinc-300" />
                <span>FAISS + SQLite WAL</span>
              </div>
              <p className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                IndexIDMap2(IndexFlatIP) · Per-repo isolated vector indexes
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
