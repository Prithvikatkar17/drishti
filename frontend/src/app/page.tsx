'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Sidebar } from '@/components/layout/Sidebar';
import { Header } from '@/components/layout/Header';
import { WelcomeSection } from '@/components/dashboard/WelcomeSection';
import { RepoInputCard } from '@/components/dashboard/RepoInputCard';
import { FeatureHighlights } from '@/components/dashboard/FeatureHighlights';
import { RecentProjects } from '@/components/dashboard/RecentProjects';
import { ExploreView } from '@/components/views/ExploreView';
import { SettingsView } from '@/components/views/SettingsView';
import { NoticeModal } from '@/components/common/NoticeModal';
import { RECENT_REPOSITORIES } from '@/data/mockData';
import { NavSection, RepositoryItem } from '@/types';

export default function Home() {
  const [currentSection, setCurrentSection] = useState<NavSection>('dashboard');
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [targetRepoForNotice, setTargetRepoForNotice] = useState<string | null>(null);
  const [noticeTitle, setNoticeTitle] = useState<string>('Repository Validated');
  const [isNoticeOpen, setIsNoticeOpen] = useState(false);
  const repoInputRef = useRef<HTMLInputElement>(null);

  // Focus input handler wrapped with useCallback to avoid unnecessary re-subscriptions
  const handleFocusInput = useCallback(() => {
    if (currentSection !== 'dashboard') {
      setCurrentSection('dashboard');
    }
    setTimeout(() => {
      if (repoInputRef.current) {
        repoInputRef.current.focus();
        repoInputRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 100);
  }, [currentSection]);

  // Keyboard shortcut listener for / and Cmd+K / Ctrl+K
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't trigger if user is already typing in an input or textarea
      if (
        document.activeElement?.tagName === 'INPUT' ||
        document.activeElement?.tagName === 'TEXTAREA'
      ) {
        return;
      }

      if (e.key === '/' || ((e.metaKey || e.ctrlKey) && e.key === 'k')) {
        e.preventDefault();
        handleFocusInput();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleFocusInput]);

  // Handle analyze action
  const handleAnalyzeRepo = (url: string) => {
    setTargetRepoForNotice(url);
    const short = url.replace('https://github.com/', '');
    setNoticeTitle(`Repository Target: ${short}`);
    setIsNoticeOpen(true);
  };

  // Handle clicking a demonstration repository card
  const handleSelectRecentRepo = (repo: RepositoryItem) => {
    setTargetRepoForNotice(repo.url);
    setNoticeTitle(`[Sample Data] Demonstration Repository: ${repo.owner}/${repo.name}`);
    setIsNoticeOpen(true);
  };

  return (
    <div className="min-h-screen bg-[#080B11] text-slate-100 flex flex-col antialiased">
      {/* Sidebar Navigation */}
      <Sidebar
        currentSection={currentSection}
        onSelectSection={(section) => setCurrentSection(section)}
        isOpen={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
        recentCount={RECENT_REPOSITORIES.length}
        onSelectPinnedRepo={(url) => {
          const match = RECENT_REPOSITORIES.find((r) => r.url === url);
          if (match) {
            handleSelectRecentRepo(match);
          } else {
            handleAnalyzeRepo(url);
          }
        }}
      />

      {/* Main App Workspace */}
      <div className="flex-1 lg:pl-72 flex flex-col min-h-screen">
        {/* Sticky Top Header */}
        <Header
          currentSection={currentSection}
          onOpenMobileSidebar={() => setIsMobileSidebarOpen(true)}
          onQuickFocusInput={handleFocusInput}
        />

        {/* Dynamic Main Body Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-8">
          {currentSection === 'dashboard' && (
            <>
              {/* 1. Welcome & Vision Section */}
              <WelcomeSection onLearnMore={() => setCurrentSection('explore')} />

              {/* 2. Repository URL Input Field & Action */}
              <RepoInputCard
                onAnalyze={handleAnalyzeRepo}
                inputRef={repoInputRef}
              />

              {/* 3. Core Capability Highlights */}
              <FeatureHighlights />

              {/* 4. Recent Projects Grid */}
              <RecentProjects
                repositories={RECENT_REPOSITORIES}
                onSelectRepo={handleSelectRecentRepo}
                onViewAll={() => setCurrentSection('recent')}
              />
            </>
          )}

          {currentSection === 'explore' && (
            <ExploreView
              onReturnToDashboard={() => setCurrentSection('dashboard')}
              onExploreRepo={handleAnalyzeRepo}
            />
          )}

          {currentSection === 'recent' && (
            <div className="space-y-6 animate-in fade-in duration-200">
              <RecentProjects
                repositories={RECENT_REPOSITORIES}
                onSelectRepo={handleSelectRecentRepo}
              />
            </div>
          )}

          {currentSection === 'settings' && <SettingsView />}
        </main>

        {/* Global Footer */}
        <footer className="mt-auto border-t border-slate-800/60 py-6 px-4 sm:px-6 lg:px-8 bg-[#06080E] text-xs text-slate-500">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="font-mono font-semibold text-slate-400">DRISHTI</span>
              <span>—</span>
              <span className="italic">See Beyond the Code.</span>
            </div>
            <p className="text-[11px] text-slate-500 font-mono">
              Phase 1: Developer Tool Frontend Dashboard
            </p>
          </div>
        </footer>
      </div>

      {/* Transparent Action Notice Modal */}
      <NoticeModal
        isOpen={isNoticeOpen}
        onClose={() => setIsNoticeOpen(false)}
        title={noticeTitle}
        repoUrl={targetRepoForNotice || undefined}
      />
    </div>
  );
}