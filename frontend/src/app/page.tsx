'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Sidebar } from '@/components/layout/Sidebar';
import { Header } from '@/components/layout/Header';
import { WelcomeSection } from '@/components/dashboard/WelcomeSection';
import { RepoInputCard } from '@/components/dashboard/RepoInputCard';
import { InspectedRepositoryCard } from '@/components/dashboard/InspectedRepositoryCard';
import { FeatureHighlights } from '@/components/dashboard/FeatureHighlights';
import { RecentProjects } from '@/components/dashboard/RecentProjects';
import { ExploreView } from '@/components/views/ExploreView';
import { SettingsView } from '@/components/views/SettingsView';
import { NoticeModal } from '@/components/common/NoticeModal';
import { RECENT_REPOSITORIES } from '@/data/mockData';
import { NavSection, RepositoryItem, InspectRepoResponse } from '@/types';

export default function Home() {
  const [currentSection, setCurrentSection] = useState<NavSection>('dashboard');
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [repositories, setRepositories] = useState<RepositoryItem[]>(RECENT_REPOSITORIES);
  const [inspectedRepoData, setInspectedRepoData] = useState<InspectRepoResponse | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [isBackendConnected, setIsBackendConnected] = useState<boolean | null>(null);
  const [targetRepoForNotice, setTargetRepoForNotice] = useState<string | null>(null);
  const [noticeTitle, setNoticeTitle] = useState<string>('Repository Validated');
  const [isNoticeOpen, setIsNoticeOpen] = useState(false);

  const repoInputRef = useRef<HTMLInputElement>(null);
  const inspectedSectionRef = useRef<HTMLDivElement>(null);

  const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

  // Check FastAPI backend health on mount and periodically
  useEffect(() => {
    let isMounted = true;

    const checkHealth = async () => {
      try {
        const res = await fetch(`${API_BASE}/health`, { method: 'GET' });
        if (isMounted) {
          setIsBackendConnected(res.ok);
        }
      } catch {
        if (isMounted) {
          setIsBackendConnected(false);
        }
      }
    };

    checkHealth();
    const interval = setInterval(checkHealth, 15000);
    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, [API_BASE]);

  // Focus input handler wrapped with useCallback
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

  const getLanguageColor = (lang?: string | null): string => {
    const colors: Record<string, string> = {
      TypeScript: '#3178C6',
      JavaScript: '#F7DF1E',
      Python: '#3572A5',
      Rust: '#DEA584',
      Go: '#00ADD8',
      Java: '#B07219',
      'C++': '#F34B7D',
      C: '#555555',
      Ruby: '#701516',
      PHP: '#4F5D95',
      HTML: '#E34C26',
      CSS: '#563D7C',
      Swift: '#F05138',
      Kotlin: '#A97BFF',
      Shell: '#89E051',
    };
    return lang && colors[lang] ? colors[lang] : '#6366F1';
  };

  // Real backend repository analysis handler
  const handleAnalyzeRepo = async (url: string) => {
    setIsAnalyzing(true);
    setAnalysisError(null);

    try {
      const res = await fetch(`${API_BASE}/api/repositories/inspect`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ url }),
      });

      const data = await res.json();

      if (!res.ok) {
        const errorDetail = data.detail || `Analysis failed with status ${res.status}`;
        setAnalysisError(errorDetail);
        setTargetRepoForNotice(url);
        setNoticeTitle('Analysis Notification');
        setIsNoticeOpen(true);
        return;
      }

      const inspectData = data as InspectRepoResponse;
      setInspectedRepoData(inspectData);
      setAnalysisError(null);

      // Add to recent repositories as a real inspected item
      const newRepoItem: RepositoryItem = {
        id: `${inspectData.metadata.owner}-${inspectData.metadata.name}`,
        name: inspectData.metadata.name,
        owner: inspectData.metadata.owner,
        url: inspectData.metadata.html_url,
        description: inspectData.metadata.description || 'No description provided.',
        language: inspectData.metadata.language || 'Undetected',
        languageColor: getLanguageColor(inspectData.metadata.language),
        stars: inspectData.metadata.stars,
        forks: inspectData.metadata.forks,
        lastExplored: 'Just now',
        filesCount: inspectData.structure.total_files,
        topics: inspectData.metadata.topics,
        isPinned: false,
        isSample: false,
        metadata: inspectData.metadata,
        structure: inspectData.structure,
      };

      setRepositories((prev) => {
        const filtered = prev.filter((r) => r.id !== newRepoItem.id);
        return [newRepoItem, ...filtered];
      });

      if (currentSection !== 'dashboard') {
        setCurrentSection('dashboard');
      }

      setTimeout(() => {
        inspectedSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 100);
    } catch {
      const msg = `Could not connect to DRISHTI FastAPI backend at ${API_BASE}. Ensure the backend server is running (uvicorn app.main:app).`;
      setAnalysisError(msg);
      setTargetRepoForNotice(url);
      setNoticeTitle('Backend Offline');
      setIsNoticeOpen(true);
    } finally {
      setIsAnalyzing(false);
    }
  };

  // Handle clicking a repository card in the recent grid
  const handleSelectRecentRepo = (repo: RepositoryItem) => {
    if (repo.metadata && repo.structure) {
      setInspectedRepoData({
        metadata: repo.metadata,
        structure: repo.structure,
      });
      if (currentSection !== 'dashboard') {
        setCurrentSection('dashboard');
      }
      setTimeout(() => {
        inspectedSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 100);
    } else {
      // It is a sample demonstration repository
      setTargetRepoForNotice(repo.url);
      setNoticeTitle(`[Sample Data] Demonstration Repository: ${repo.owner}/${repo.name}`);
      setIsNoticeOpen(true);
    }
  };

  return (
    <div className="min-h-screen bg-[#080B11] text-slate-100 flex flex-col antialiased">
      {/* Sidebar Navigation */}
      <Sidebar
        currentSection={currentSection}
        onSelectSection={(section) => setCurrentSection(section)}
        isOpen={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
        recentCount={repositories.length}
        isBackendConnected={isBackendConnected}
        onSelectPinnedRepo={(url) => {
          handleAnalyzeRepo(url);
        }}
      />

      {/* Main App Workspace */}
      <div className="flex-1 lg:pl-64 flex flex-col min-h-screen">
        {/* Sticky Top Header */}
        <Header
          currentSection={currentSection}
          onOpenMobileSidebar={() => setIsMobileSidebarOpen(true)}
          onQuickFocusInput={handleFocusInput}
          isBackendConnected={isBackendConnected}
        />

        {/* Dynamic Main Body Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-6">
          {currentSection === 'dashboard' && (
            <>
              {/* 1. Compact Welcome Section */}
              <WelcomeSection onLearnMore={() => setCurrentSection('explore')} />

              {/* 2. Primary Repository Input */}
              <RepoInputCard
                onAnalyze={handleAnalyzeRepo}
                inputRef={repoInputRef}
                isLoading={isAnalyzing}
                apiError={analysisError}
              />

              {/* 3. Real Inspected Repository Results */}
              {inspectedRepoData && (
                <div ref={inspectedSectionRef} className="scroll-mt-20">
                  <InspectedRepositoryCard
                    key={inspectedRepoData.metadata.full_name}
                    data={inspectedRepoData}
                    onClear={() => setInspectedRepoData(null)}
                  />
                </div>
              )}

              {/* 4. Recent Projects (Directly below repository input) */}
              <RecentProjects
                repositories={repositories}
                onSelectRepo={handleSelectRecentRepo}
                onViewAll={() => setCurrentSection('recent')}
                limit={3}
              />

              {/* 5. Core Capabilities & Roadmap */}
              <FeatureHighlights />
            </>
          )}

          {currentSection === 'explore' && (
            <ExploreView
              onReturnToDashboard={() => setCurrentSection('dashboard')}
              onExploreRepo={handleAnalyzeRepo}
              inspectedRepoData={inspectedRepoData}
              onClearInspected={() => setInspectedRepoData(null)}
            />
          )}

          {currentSection === 'recent' && (
            <div className="space-y-6 animate-in fade-in duration-200">
              {inspectedRepoData && (
                <div className="mb-6">
                  <InspectedRepositoryCard
                    data={inspectedRepoData}
                    onClear={() => setInspectedRepoData(null)}
                  />
                </div>
              )}
              <RecentProjects
                repositories={repositories}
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
              Phase 4: AST Parsing, Symbol Indexing &amp; Code Intelligence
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