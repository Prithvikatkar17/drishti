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
  isSample?: boolean;
  structure?: BackendStructure;
  metadata?: BackendMetadata;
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

export interface BackendMetadata {
  name: string;
  owner: string;
  full_name: string;
  description?: string | null;
  language?: string | null;
  stars: number;
  forks: number;
  default_branch: string;
  created_at: string;
  updated_at: string;
  pushed_at?: string | null;
  visibility: string;
  is_private: boolean;
  open_issues: number;
  size_kb: number;
  topics: string[];
  html_url: string;
}

export interface BackendFileTreeItem {
  path: string;
  type: string; // 'blob' | 'tree'
  size?: number | null;
  extension?: string | null;
}

export interface BackendStructure {
  total_files: number;
  total_directories: number;
  total_size_bytes: number;
  truncated: boolean;
  extension_breakdown: Record<string, number>;
  excluded_patterns: string[];
  items: BackendFileTreeItem[];
}

export interface InspectRepoResponse {
  metadata: BackendMetadata;
  structure: BackendStructure;
  rate_limit_remaining?: number | null;
}

// ---------------------------------------------------------------------------
// Phase 3: Source-code file extraction types
// ---------------------------------------------------------------------------

export type ExtractionStatus =
  | 'success'
  | 'skipped_binary'
  | 'skipped_minified'
  | 'skipped_generated'
  | 'skipped_excluded_dir'
  | 'skipped_unsupported'
  | 'skipped_too_large'
  | 'skipped_empty'
  | 'error_not_found'
  | 'error_rate_limit'
  | 'error_encoding'
  | 'error_api';

export interface ExtractedFileItem {
  path: string;
  language: string | null;
  size_bytes: number;
  content: string | null;
  status: ExtractionStatus;
  error_message: string | null;
}

export interface FilesResponse {
  owner: string;
  repo: string;
  ref: string;
  total_requested: number;
  total_extracted: number;
  total_skipped: number;
  rate_limit_remaining: number | null;
  files: ExtractedFileItem[];
}
