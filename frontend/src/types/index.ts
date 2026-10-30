export type NavSection = 'dashboard' | 'explore' | 'recent' | 'settings';

export interface NavItemConfig {
  id: NavSection;
  label: string;
  icon: string;
  badge?: string;
  disabled?: boolean;
}

export interface RepositoryItem {
  id: string;
  name: string;
  owner: string;
  url: string;
  description: string;
  language: string;
  languageColor: string;
  stars: number;
  forks: number;
  lastExplored: string;
  filesCount?: number;
  topics?: string[];
  isPinned?: boolean;
}

export interface FeatureHighlight {
  id: string;
  title: string;
  description: string;
  icon: string;
  badge?: string;
}

export interface RepoAnalysisState {
  url: string;
  isValid: boolean;
  owner?: string;
  repo?: string;
  status: 'idle' | 'analyzing' | 'completed' | 'error';
  errorMessage?: string;
}
