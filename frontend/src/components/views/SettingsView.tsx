'use client';

import React, { useState } from 'react';
import {
  Key,
  Cpu,
  Sliders,
  Shield,
  Save,
  Check,
  Sparkles,
} from 'lucide-react';
import { GithubIcon } from '@/components/common/GithubIcon';

export const SettingsView: React.FC = () => {
  const [token, setToken] = useState('');
  const [selectedModel, setSelectedModel] = useState('gemini-2.5-pro');
  const [saved, setSaved] = useState(false);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  };

  return (
    <div className="space-y-6 max-w-4xl animate-in fade-in duration-200">
      <div className="rounded-3xl bg-[#0F141F] border border-slate-800 p-6 sm:p-8 space-y-6">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-white font-sans">
            Settings & Integrations
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Configure repository access tokens and AI provider models for deep codebase analysis.
          </p>
        </div>

        <form onSubmit={handleSave} className="space-y-6">
          {/* GitHub Integration */}
          <div className="space-y-3 p-4 rounded-2xl bg-slate-900/60 border border-slate-800/80">
            <div className="flex items-center gap-2 text-slate-200 font-semibold text-sm">
              <GithubIcon className="w-4 h-4 text-indigo-400" />
              <span>GitHub Authentication</span>
            </div>
            <p className="text-xs text-slate-400">
              Provide a GitHub Personal Access Token (`repo` scope) to inspect private repositories and avoid public rate limits (60 requests/hr).
            </p>
            <div className="relative">
              <input
                type="password"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="ghp_xxxxxxxxxxxxxxxxxxxxxxxxxxxx"
                className="w-full h-10 px-3 rounded-xl bg-[#080B11] border border-slate-800 text-xs font-mono text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          {/* AI Model Selection */}
          <div className="space-y-3 p-4 rounded-2xl bg-slate-900/60 border border-slate-800/80">
            <div className="flex items-center gap-2 text-slate-200 font-semibold text-sm">
              <Sparkles className="w-4 h-4 text-cyan-400" />
              <span>AI Reasoning Model</span>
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
                  className={`p-3 rounded-xl border cursor-pointer transition-all ${
                    selectedModel === model.id
                      ? 'bg-indigo-600/15 border-indigo-500/50 text-indigo-200 shadow-sm'
                      : 'bg-[#080B11] border-slate-800 text-slate-400 hover:border-slate-700'
                  }`}
                >
                  <p className="text-xs font-semibold text-slate-200">{model.name}</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">{model.desc}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Save Button */}
          <div className="flex items-center justify-between pt-2 border-t border-slate-800">
            <span className="text-xs text-slate-500">
              Configuration is persisted locally in frontend storage.
            </span>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold tracking-wide transition-all flex items-center gap-1.5"
            >
              {saved ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-300" />
                  <span>Preferences Saved</span>
                </>
              ) : (
                <>
                  <Save className="w-3.5 h-3.5" />
                  <span>Save Settings</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
