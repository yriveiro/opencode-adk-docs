/** Log levels supported by the OpenCode plugin API. */
export type LogLevel = "debug" | "info" | "warn" | "error";

/** Status of a single cached repository. */
export interface RepoStatus {
  name: string;
  exists: boolean;
  path: string;
  lastUpdated: string | null;
  ageHours: number | null;
  isStale: boolean;
}

/** Result of a cache update operation. */
export interface UpdateResult {
  repo: string;
  action: "cloned" | "updated" | "skipped" | "error";
  message: string;
}

// ────────────────────────────────────────────────
// Phase 2: Indexing & Search types
// ────────────────────────────────────────────────

/** Valid repository names. */
export type RepoName = "adk-docs" | "adk-python" | "adk-samples";

/** Entry kinds produced by indexers. */
export type EntryKind = "class" | "function" | "method" | "doc-section" | "sample" | "code-example";

/** A single indexed entry from any repository. */
export interface IndexEntry {
  /** Display name: "LlmAgent", "Callback System", "order-processing", etc. */
  name: string;
  /** Relative file path within the repo. */
  path: string;
  /** What kind of entity this is. */
  kind: EntryKind;
  /** Which repository it comes from. */
  repo: RepoName;
  /** Module path (e.g. "google.adk.agents") or doc category. */
  module?: string;
  /** Line number within the file (1-based) for source entries. */
  line?: number;
  /** Function/method signature, e.g. "(model, name, tools=None)". */
  signature?: string;
  /** Short description: docstring first line, heading text, or README excerpt. */
  snippet: string;
}

/** Character-offset anchor within a file (heading ID -> offset). */
export interface AnchorEntry {
  /** Heading slug (e.g. "getting-started"). */
  id: string;
  /** Heading text (e.g. "Getting Started"). */
  text: string;
  /** Character offset from start of file. */
  charOffset: number;
  /** Line number (1-based). */
  line: number;
}

/** Anchor map for a single file: path -> anchors. */
export type AnchorMap = Map<string, AnchorEntry[]>;

/** Index for a single repository. */
export interface RepoIndex {
  /** Which repo this index covers. */
  repo: RepoName;
  /** Git HEAD SHA when this index was built. */
  sha: string;
  /** Timestamp of index build (ISO string). */
  builtAt: string;
  /** All indexed entries. */
  entries: IndexEntry[];
  /** Anchor maps keyed by relative file path. */
  anchors: Record<string, AnchorEntry[]>;
}

/** Combined index across all repos. */
export interface SearchIndex {
  /** Per-repo indexes. */
  repos: Record<RepoName, RepoIndex | null>;
  /** Derived keyword-to-kind mappings for search fallback. */
  keywords: Record<string, EntryKind[]>;
}

/** A single search result returned to the tool caller. */
export interface SearchResult {
  /** Display name. */
  name: string;
  /** Relative file path within the repo. */
  path: string;
  /** Entry kind. */
  kind: EntryKind;
  /** Repository name. */
  repo: RepoName;
  /** Module or category. */
  module?: string;
  /** Line number. */
  line?: number;
  /** Signature for functions/methods. */
  signature?: string;
  /** Short snippet/description. */
  snippet: string;
  /** Relevance score (higher is better). */
  score: number;
}

/** Serializable form of RepoIndex for JSON persistence. */
export interface SerializedRepoIndex {
  repo: RepoName;
  sha: string;
  builtAt: string;
  entries: IndexEntry[];
  anchors: Record<string, AnchorEntry[]>;
}
