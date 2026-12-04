'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Sidebar } from '@/components/layout/Sidebar';
import { Header } from '@/components/layout/Header';
import { RepoInputCard } from '@/components/dashboard/RepoInputCard';
import { InspectedRepositoryCard } from '@/components/dashboard/InspectedRepositoryCard';
import { FeatureHighlights } from '@/components/dashboard/FeatureHighlights';
import { RecentProjects } from '@/components/dashboard/RecentProjects';
import { ExploreView } from '@/components/views/ExploreView';
import { SettingsView } from '@/components/views/SettingsView';
import { CommandPaletteModal } from '@/components/common/CommandPaletteModal';
import { RECENT_REPOSITORIES } from '@/data/mockData';
import { NavSection, RepositoryItem, InspectRepoResponse, BackendHealth } from '@/types';

export default function Home() {
  const [currentSection, setCurrentSection] = useState<NavSection>('dashboard');
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [repositories, setRepositories] = useState<RepositoryItem[]>(RECENT_REPOSITORIES);
  const [inspectedRepoData, setInspectedRepoData] = useState<InspectRepoResponse | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [isBackendConnected, setIsBackendConnected] = useState<boolean | null>(null);
  const [backendHealth, setBackendHealth] = useState<BackendHealth | null>(null);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [requestedFile, setRequestedFile] = useState<{
    path: string;
    nonce: number;
  } | null>(null);
  const [requestedTab, setRequestedTab] = useState<{
    tab: 'architecture';
    nonce: number;
  } | null>(null);

  const repoInputRef = useRef<HTMLInputElement>(null);

  const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

  // Hydrate persisted theme preference (light by default)
  useEffect(() => {
    const timer = setTimeout(() => {
      const saved = localStorage.getItem('drishti-theme');
      const initialTheme: 'light' | 'dark' = saved === 'dark' ? 'dark' : 'light';
      setTheme(initialTheme);
      document.documentElement.classList.toggle('dark', initialTheme === 'dark');
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === 'light' ? 'dark' : 'light';
      document.documentElement.classList.toggle('dark', next === 'dark');
      localStorage.setItem('drishti-theme', next);
      return next;
    });
  }, []);

  // Check FastAPI backend health on mount and periodically
  useEffect(() => {
    let isMounted = true;

    const checkHealth = async () => {
      try {
        const res = await fetch(`${API_BASE}/health`, { method: 'GET' });
        if (isMounted) {
          setIsBackendConnected(res.ok);
          if (res.ok) {
            const healthJson = (await res.json()) as BackendHealth;
            setBackendHealth(healthJson);
          } else {
            setBackendHealth(null);
          }
        }
      } catch {
        if (isMounted) {
          setIsBackendConnected(false);
          setBackendHealth(null);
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

  const handleOpenCommandPalette = useCallback(() => {
    setIsCommandPaletteOpen(true);
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        handleOpenCommandPalette();
        return;
      }

      if (
        document.activeElement?.tagName === 'INPUT' ||
        document.activeElement?.tagName === 'TEXTAREA'
      ) {
        return;
      }

      if (e.key === '/') {
        e.preventDefault();
        handleOpenCommandPalette();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleOpenCommandPalette]);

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
    return lang && colors[lang] ? colors[lang] : '#71717A';
  };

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
        return;
      }

      const inspectData = data as InspectRepoResponse;
      setInspectedRepoData(inspectData);
      setAnalysisError(null);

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
        const filtered = prev.filter(
          (r) =>
            !(
              r.url.toLowerCase() === newRepoItem.url.toLowerCase() ||
              (r.owner.toLowerCase() === newRepoItem.owner.toLowerCase() &&
                r.name.toLowerCase() === newRepoItem.name.toLowerCase())
            )
        );
        return [newRepoItem, ...filtered];
      });

      if (currentSection !== 'dashboard') {
        setCurrentSection('dashboard');
      }
    } catch {
      const msg = `Could not connect to DRISHTI FastAPI backend at ${API_BASE}. Ensure the backend server is running.`;
      setAnalysisError(msg);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleSelectRecentRepo = (repo: RepositoryItem) => {
    if (repo.metadata && repo.structure) {
      setInspectedRepoData({
        metadata: repo.metadata,
        structure: repo.structure,
      });
      if (currentSection !== 'dashboard') {
        setCurrentSection('dashboard');
      }
    } else {
      handleAnalyzeRepo(repo.url);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAFAFA] dark:bg-[#09090B] text-zinc-950 dark:text-zinc-100 flex flex-col antialiased">
      {/* Sidebar Navigation */}
      <Sidebar
        currentSection={currentSection}
        onSelectSection={(section) => setCurrentSection(section)}
        isOpen={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
        recentCount={repositories.length}
        onSelectPinnedRepo={(url) => {
          handleAnalyzeRepo(url);
        }}
      />

      {/* Main App Workspace */}
      <div className="flex-1 lg:pl-56 flex flex-col min-h-screen">
        {/* Sticky Top Header */}
        <Header
          currentSection={currentSection}
          onOpenMobileSidebar={() => setIsMobileSidebarOpen(true)}
          onQuickFocusInput={handleOpenCommandPalette}
          isBackendConnected={isBackendConnected}
          backendHealth={backendHealth}
          activeRepoName={inspectedRepoData?.metadata.full_name}
          onClearRepo={() => setInspectedRepoData(null)}
          theme={theme}
          onToggleTheme={toggleTheme}
        />

        {/* Dynamic Main Body Content */}
        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto flex flex-col">
          {currentSection === 'dashboard' && (
            <>
              {!inspectedRepoData ? (
                <div className="max-w-5xl mx-auto px-6 sm:px-10 py-7 space-y-8 w-full">
                  <RepoInputCard
                    onAnalyze={handleAnalyzeRepo}
                    inputRef={repoInputRef}
                    isLoading={isAnalyzing}
                    apiError={analysisError}
                  />

                  <RecentProjects
                    repositories={repositories}
                    onSelectRepo={handleSelectRecentRepo}
                    onViewAll={() => setCurrentSection('recent')}
                    limit={3}
                  />

                  <FeatureHighlights />
                </div>
              ) : (
                <div className="flex-1 flex flex-col">
                  <InspectedRepositoryCard
                    key={inspectedRepoData.metadata.full_name}
                    data={inspectedRepoData}
                    onClear={() => setInspectedRepoData(null)}
                    requestedFile={requestedFile}
                    requestedTab={requestedTab}
                  />
                </div>
              )}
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
            <div className="space-y-6">
              {inspectedRepoData && (
                <InspectedRepositoryCard
                  key={inspectedRepoData.metadata.full_name}
                  data={inspectedRepoData}
                  onClear={() => setInspectedRepoData(null)}
                />
              )}
              <RecentProjects
                repositories={repositories}
                onSelectRepo={handleSelectRecentRepo}
              />
            </div>
          )}

          {currentSection === 'settings' && (
            <SettingsView
              isBackendConnected={isBackendConnected}
              backendHealth={backendHealth}
            />
          )}
        </main>
      </div>

      {/* Global ⌘K Command Palette */}
      <CommandPaletteModal
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        onAnalyzeRepo={handleAnalyzeRepo}
        activeRepo={inspectedRepoData}
        onSelectFile={(filePath) => {
          if (currentSection !== 'dashboard') {
            setCurrentSection('dashboard');
          }
          setRequestedFile((prev) => ({
            path: filePath,
            nonce: (prev?.nonce ?? 0) + 1,
          }));
        }}
        onOpenArchitecture={() => {
          if (currentSection !== 'dashboard') {
            setCurrentSection('dashboard');
          }
          setRequestedTab((prev) => ({
            tab: 'architecture',
            nonce: (prev?.nonce ?? 0) + 1,
          }));
        }}
      />
    </div>
  );
}
