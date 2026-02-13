import { homedir } from "node:os";
import { join } from "node:path";

/** Root directory for cached ADK repositories. */
export const CACHE_ROOT = join(homedir(), ".cache", "opencode", "plugins", "adk-docs");

/** ADK GitHub repositories to cache. */
export const REPOS = [
  {
    name: "adk-docs",
    url: "https://github.com/google/adk-docs.git",
    sparse: "docs",
  },
  {
    name: "adk-python",
    url: "https://github.com/google/adk-python.git",
    sparse: null,
  },
  {
    name: "adk-samples",
    url: "https://github.com/google/adk-samples.git",
    sparse: "python",
  },
] as const;

/** Plugin configuration constants. */
export const CONFIG = {
  /** Maximum age of cache before it's considered stale (24 hours). */
  cacheTtlMs: 24 * 60 * 60 * 1000,
  /** Timeout for git operations (120 seconds). */
  gitTimeoutMs: 120_000,
} as const;

/** Type for a single repo configuration. */
export type RepoConfig = (typeof REPOS)[number];
