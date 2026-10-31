'use client';

import React, { useState } from 'react';
import {
  Save,
  Sparkles,
  AlertTriangle,
  Info,
} from 'lucide-react';
import { GithubIcon } from '@/components/common/GithubIcon';

export const SettingsView: React.FC = () => {
  const [token, setToken] = useState('');
  const [selectedModel, setSelectedModel] = useState('gemini-2.5-pro');

  return (
    <div className="space-y-6 max-w-4xl animate-in fade-in duration-200">
      <div className="rounded-3xl bg-[#0F141F] border border-slate-800 p-6 sm:p-8 space-y-6">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-xl sm:text-2xl font-bold text-white font-sans">
              Settings & Integrations
            </h2>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-300 border border-amber-500/30">
              Preview Mode (Non-Functional)
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Configure repository access tokens and AI provider models for deep codebase analysis.
          </p>
        </div>

        {/* Informational Banner about non-functional state */}
        <div className="rounded-2xl bg-amber-950/20 border border-amber-500/30 p-4 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div className="text-xs text-slate-300 space-y-1">
            <p className="font-semibold text-amber-200">
              Settings are in Preview Mode (No Backend Connected)
            </p>
            <p className="text-slate-400 leading-relaxed">
              DRISHTI is operating in static frontend mode. The configuration controls below represent options that will be active once the backend service and secret vault are deployed. Controls are currently disabled to prevent misleading behavior.
            </p>
          </div>
        </div>

        <div className="space-y-6">
          {/* GitHub Integration */}
          <div className="space-y-3 p-4 rounded-2xl bg-slate-900/40 border border-slate-800/80">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-slate-300 font-semibold text-sm">
                <GithubIcon className="w-4 h-4 text-indigo-400" />
                <span>GitHub Authentication</span>
              </div>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700/60">
                Disabled · Requires Backend
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Provide a GitHub Personal Access Token (`repo` scope) to inspect private repositories and avoid public rate limits (60 requests/hr).
            </p>
            <div className="relative">
              <input
                type="password"
                disabled
                aria-label="GitHub Personal Access Token"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="ghp_xxxxxxxxxxxxxxxxxxxxxxxxxxxx (Disabled in UI Preview)"
                className="w-full h-10 px-3 rounded-xl bg-[#080B11]/60 border border-slate-800/60 text-xs font-mono text-slate-500 placeholder:text-slate-600 cursor-not-allowed focus:outline-none"
              />
            </div>
            <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <span>Token input is disabled because no backend credential store is available.</span>
            </p>
          </div>

          {/* AI Model Selection */}
          <div className="space-y-3 p-4 rounded-2xl bg-slate-900/40 border border-slate-800/80">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-slate-300 font-semibold text-sm">
                <Sparkles className="w-4 h-4 text-cyan-400" />
                <span>AI Reasoning Model</span>
              </div>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700/60">
                Preview Only
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Select which LLM powers the architectural queries and code deconstruction.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              {[
                { id: 'gemini-2.5-pro', name: 'Gemini Pro', desc: '1M+ context window' },
                { id: 'claude-3-7-sonnet', name: 'Claude 3.7 Sonnet', desc: 'Deep architectural logic' },
                { id: 'gpt-4o', name: 'GPT-4o', desc: 'High-speed code synthesis' },
              ].map((model) => (
                <div
                  key={model.id}
                  onClick={() => setSelectedModel(model.id)}
                  className={`p-3 rounded-xl border transition-all ${
                    selectedModel === model.id
                      ? 'bg-indigo-600/10 border-indigo-500/40 text-indigo-200'
                      : 'bg-[#080B11]/60 border-slate-800/60 text-slate-400'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-slate-200">{model.name}</p>
                    {selectedModel === model.id && (
                      <span className="text-[9px] font-mono text-indigo-400 bg-indigo-950/60 px-1.5 py-0.2 rounded">
                        Selected
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5">{model.desc}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Save Button (Disabled with honest feedback) */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-800">
            <span className="text-xs text-slate-500">
              Settings persistence requires an active backend server.
            </span>
            <button
              type="button"
              disabled
              aria-disabled="true"
              className="px-4 py-2 rounded-xl bg-slate-800/80 border border-slate-700/50 text-slate-500 text-xs font-semibold tracking-wide cursor-not-allowed flex items-center justify-center gap-1.5 self-start sm:self-auto"
              title="Settings cannot be saved without an active backend service"
            >
              <Save className="w-3.5 h-3.5 opacity-50" />
              <span>Save Settings (Disabled in Frontend Mode)</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};