export type NavSection = 'dashboard' | 'explore' | 'recent' | 'settings';

export interface BackendHealth {
  status: string;
  service: string;
  version: string;
  github_token_configured: boolean;
  llm_configured: boolean;
}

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

// ---------------------------------------------------------------------------
// Phase 4: AST Parsing & Code Intelligence types
// ---------------------------------------------------------------------------

export type SymbolKind =
  | 'class'
  | 'function'
  | 'method'
  | 'interface'
  | 'struct'
  | 'enum'
  | 'import'
  | 'export'
  | string;

export interface SymbolItem {
  name: string;
  symbol_type: SymbolKind;
  file_path: string;
  start_line: number;
  end_line: number;
  parent_symbol?: string | null;
}

export interface FileSymbols {
  file_path: string;
  language: string;
  has_syntax_errors: boolean;
  syntax_error_count: number;
  symbols: SymbolItem[];
}

export interface DependencyItem {
  source_file: string;
  imported_module: string;
  resolved_target_file: string | null;
  dependency_type: 'internal' | 'external' | 'unresolved' | string;
}

export interface DependencyGraph {
  nodes: string[];
  dependencies: DependencyItem[];
  circular_dependencies: string[][];
}

export interface SymbolSummary {
  total_classes: number;
  total_functions: number;
  total_methods: number;
  total_interfaces: number;
  total_structs: number;
  total_enums: number;
  total_imports: number;
  total_exports: number;
  total_symbols: number;
}

export interface AnalyzeRepoResponse {
  owner: string;
  repo: string;
  ref: string;
  summary: SymbolSummary;
  file_symbols: FileSymbols[];
  dependency_graph: DependencyGraph;
  analyzed_files_count: number;
  skipped_files_count: number;
}

// ---------------------------------------------------------------------------
// Phase 5A: Intelligent Code Chunking types
// ---------------------------------------------------------------------------

export interface CodeChunk {
  chunk_id: string;
  repo_owner: string;
  repo_name: string;
  repo_ref: string;
  file_path: string;
  language: string;
  chunk_type: string;
  symbol_name: string | null;
  parent_symbol: string | null;
  start_line: number;
  end_line: number;
  source_code: string;
  content_hash: string;
}

export interface ChunkSummary {
  total_chunks: number;
  chunks_by_type: Record<string, number>;
  total_lines: number;
  avg_chunk_lines: number;
}

export interface ChunkRepoResponse {
  owner: string;
  repo: string;
  ref: string;
  total_files_analyzed: number;
  total_chunks: number;
  summary: ChunkSummary;
  chunks: CodeChunk[];
}

// ---------------------------------------------------------------------------
// Phase 5B: Local Embedding Generation types
// ---------------------------------------------------------------------------

export interface ChunkEmbedding {
  chunk_id: string;
  content_hash: string;
  model_name: string;
  dimensions: number;
  embedding: number[];
  normalized: boolean;
  file_path: string;
  language: string;
  chunk_type: string;
  symbol_name: string | null;
  parent_symbol: string | null;
  start_line: number;
  end_line: number;
}

export interface EmbeddingStats {
  total_chunks: number;
  successful_embeddings: number;
  failed_chunks: number;
  cache_hits: number;
  cache_misses: number;
  model_name: string;
  embedding_dimensions: number;
  processing_time_ms: number;
}

export interface EmbedRepoResponse {
  owner: string;
  repo: string;
  ref: string;
  stats: EmbeddingStats;
  embeddings: ChunkEmbedding[];
}

// ---------------------------------------------------------------------------
// Phase 5C: Local FAISS Vector Storage types
// ---------------------------------------------------------------------------

export interface StoreVectorsStats {
  total_chunks: number;
  new_vectors_inserted: number;
  existing_vectors_updated: number;
  unchanged_vectors_skipped: number;
  failed_vectors: number;
  total_vectors_stored: number;
  repository_identifier: string;
  model_name: string;
  embedding_dimensions: number;
  processing_time_ms: number;
}

export interface StoreVectorsResponse {
  success: boolean;
  owner: string;
  repo: string;
  ref: string;
  stats: StoreVectorsStats;
  message: string;
}

export interface RepositoryVectorInfo {
  repository_identifier: string;
  owner: string;
  repo: string;
  ref?: string | null;
  total_vectors: number;
  model_name: string;
  dimensions: number;
  last_updated?: string | null;
}

export interface VectorStatsResponse {
  total_vectors: number;
  repository_count: number;
  repositories: RepositoryVectorInfo[];
  model_name: string;
  embedding_dimensions: number;
  index_type: string;
  storage_dir: string;
}

export interface DeleteVectorsResponse {
  success: boolean;
  repository_identifier: string;
  deleted_vectors: number;
  remaining_total_vectors: number;
  message: string;
}

// ---------------------------------------------------------------------------
// Phase 5D: Semantic Code Search types
// ---------------------------------------------------------------------------

export interface SearchRepoRequest {
  url: string;
  query: string;
  top_k?: number;
  min_similarity?: number;
  file_path_filter?: string | null;
  language_filter?: string | null;
}

export interface SearchResultItem {
  chunk_id: string;
  file_path: string;
  language: string;
  chunk_type: string;
  symbol_name?: string | null;
  parent?: string | null;
  start_line: number;
  end_line: number;
  similarity_score: number;
  content_hash: string;
  source_code?: string | null;
}

export interface SearchRepoResponse {
  owner: string;
  repo: string;
  query: string;
  total_results: number;
  processing_time_ms: number;
  results: SearchResultItem[];
}

// ---------------------------------------------------------------------------
// Phase 6B: Repository Q&A (RAG) types
// ---------------------------------------------------------------------------

export interface AskRepoRequest {
  url: string;
  question: string;
  top_k?: number;
  min_similarity?: number;
  file_path_filter?: string | null;
  language_filter?: string | null;
}

export interface AskCitationItem {
  chunk_id: string;
  file_path: string;
  language: string;
  chunk_type: string;
  symbol_name?: string | null;
  start_line: number;
  end_line: number;
  similarity_score: number;
}

export interface AskRepoResponse {
  owner: string;
  repo: string;
  question: string;
  answer: string;
  model: string;
  citations: AskCitationItem[];
  processing_time_ms: number;
}

// ---------------------------------------------------------------------------
// Phase 7: AI Code Explanations types
// ---------------------------------------------------------------------------

export type ExplainDetailLevel = 'brief' | 'detailed' | 'beginner';

export interface ExplainCodeRequest {
  url: string;
  file_path: string;
  ref?: string | null;
  symbol_name?: string | null;
  detail_level?: ExplainDetailLevel;
}

export interface ExplainCodeResponse {
  owner: string;
  repo: string;
  file_path: string;
  language: string;
  symbol_name?: string | null;
  symbol_kind?: string | null;
  start_line: number;
  end_line: number;
  detail_level: string;
  explanation: string;
  model: string;
  processing_time_ms: number;
}

// ---------------------------------------------------------------------------
// Phase 8A: AI Repository Architecture Generator types
// ---------------------------------------------------------------------------

export type ArchitectureDiagramType = 'system' | 'dependency' | 'sequence';

export interface ArchitectureRequest {
  url: string;
  ref?: string | null;
  force_refresh?: boolean;
  diagram_type?: ArchitectureDiagramType;
}

export interface ArchitectureLayer {
  name: string;
  responsibility: string;
  technologies: string[];
  key_files: string[];
}

export interface ArchitectureResponse {
  owner: string;
  repo: string;
  branch: string;
  architecture_pattern: string;
  summary: string;
  layers: ArchitectureLayer[];
  data_flow: string[];
  mermaid_diagram: string;
  diagram_type: ArchitectureDiagramType | string;
  node_file_map: Record<string, string>;
  circular_dependencies: string[][];
  cached: boolean;
  model: string;
  latency_ms: number;
}






