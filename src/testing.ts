/**
 * Internal exports for testing purposes.
 * This file is NOT the plugin entry point and should NOT be imported by external consumers.
 * Only use these imports in test files.
 */

export {
  type CacheManagerInterface,
  createCacheManager,
  type IndexStats,
  type ShellExecutor,
} from "./cache";
export { CACHE_ROOT, CONFIG, REPOS, type RepoConfig } from "./config";
export {
  buildKeywordIndex,
  buildRepoIndex,
} from "./indexers/index";
export {
  indexMarkdownDir,
  indexMarkdownFile,
  slugify,
} from "./indexers/markdown";
export {
  fileToModule,
  indexPythonDir,
  indexPythonFile,
} from "./indexers/python";
export { indexSamplesDir } from "./indexers/samples";
export { createLogger, type Logger } from "./logger";
export { type SearchOptions, search } from "./search";
export { createTools } from "./tools";
export type {
  AnchorEntry,
  EntryKind,
  IndexEntry,
  LogLevel,
  RepoIndex,
  RepoName,
  RepoStatus,
  SearchIndex,
  SearchResult,
  SerializedRepoIndex,
  UpdateResult,
} from "./types";
