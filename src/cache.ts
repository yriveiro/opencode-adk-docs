import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CACHE_ROOT, CONFIG, REPOS } from "./config";
import { buildKeywordIndex, buildRepoIndex } from "./indexers/index";
import type { Logger } from "./logger";
import type {
  AnchorEntry,
  RepoIndex,
  RepoName,
  RepoStatus,
  SearchIndex,
  SerializedRepoIndex,
  UpdateResult,
} from "./types";

/** Shell executor type for dependency injection. */
export type ShellExecutor = (
  strings: TemplateStringsArray,
  ...values: any[]
) => {
  text(): Promise<string>;
  quiet(): { text(): Promise<string> };
};

/** Interface for ADK cache operations. */
export interface CacheManagerInterface {
  getRepoPath(repoName: string): string;
  getStatus(): RepoStatus[];
  update(force: boolean, $: ShellExecutor): Promise<UpdateResult[]>;
  getHeadSha(repoName: string, $: ShellExecutor): Promise<string | null>;
  getSearchIndex($: ShellExecutor): Promise<SearchIndex>;
  getAnchors(repo: RepoName, filePath: string): AnchorEntry[] | null;
  getIndexStats(): IndexStats;
}

/** Stats about the current index state. */
export interface IndexStats {
  repos: Record<
    string,
    {
      indexed: boolean;
      sha: string | null;
      entryCount: number;
      builtAt: string | null;
    }
  >;
}

/** Path to the index cache directory. */
const INDEX_DIR = join(CACHE_ROOT, ".indexes");

/** Get the path to a repo's persisted index file. */
function indexPath(repo: string): string {
  return join(INDEX_DIR, `${repo}.json`);
}

/**
 * Creates a cache manager for ADK git repositories.
 * Handles cloning, updating, status checking, and search index management.
 */
export function createCacheManager(log: Logger): CacheManagerInterface {
  if (!existsSync(CACHE_ROOT)) {
    mkdirSync(CACHE_ROOT, { recursive: true });
  }

  let searchIndex: SearchIndex | null = null;

  /** Load a persisted repo index from disk. */
  function loadPersistedIndex(repo: RepoName): RepoIndex | null {
    const path = indexPath(repo);
    if (!existsSync(path)) return null;
    try {
      const raw = readFileSync(path, "utf-8");
      const data: SerializedRepoIndex = JSON.parse(raw);
      return {
        repo: data.repo,
        sha: data.sha,
        builtAt: data.builtAt,
        entries: data.entries,
        anchors: data.anchors,
      };
    } catch {
      return null;
    }
  }

  /** Persist a repo index to disk. */
  function savePersistedIndex(index: RepoIndex): void {
    if (!existsSync(INDEX_DIR)) {
      mkdirSync(INDEX_DIR, { recursive: true });
    }
    const data: SerializedRepoIndex = {
      repo: index.repo,
      sha: index.sha,
      builtAt: index.builtAt,
      entries: index.entries,
      anchors: index.anchors,
    };
    writeFileSync(indexPath(index.repo), JSON.stringify(data), "utf-8");
  }

  return {
    getRepoPath(repoName: string): string {
      return join(CACHE_ROOT, repoName);
    },

    getStatus(): RepoStatus[] {
      return REPOS.map((repo) => {
        const repoPath = join(CACHE_ROOT, repo.name);
        const exists = existsSync(repoPath);
        let lastUpdated: string | null = null;
        let ageHours: number | null = null;
        let isStale = true;

        if (exists) {
          try {
            const stat = statSync(join(repoPath, ".git", "FETCH_HEAD"));
            lastUpdated = stat.mtime.toISOString();
            ageHours = Math.round(((Date.now() - stat.mtimeMs) / (1000 * 60 * 60)) * 10) / 10;
            isStale = Date.now() - stat.mtimeMs > CONFIG.cacheTtlMs;
          } catch {
            try {
              const stat = statSync(join(repoPath, ".git", "HEAD"));
              lastUpdated = stat.mtime.toISOString();
              ageHours = Math.round(((Date.now() - stat.mtimeMs) / (1000 * 60 * 60)) * 10) / 10;
              isStale = Date.now() - stat.mtimeMs > CONFIG.cacheTtlMs;
            } catch {}
          }
        }

        return {
          name: repo.name,
          exists,
          path: repoPath,
          lastUpdated,
          ageHours,
          isStale,
        };
      });
    },

    async update(force: boolean, $: ShellExecutor): Promise<UpdateResult[]> {
      const results: UpdateResult[] = [];

      for (const repo of REPOS) {
        const repoPath = join(CACHE_ROOT, repo.name);

        try {
          if (!existsSync(repoPath)) {
            await log.info(`Cloning ${repo.name} from ${repo.url}...`);

            if (repo.sparse) {
              await $`git clone --depth 1 --filter=blob:none --sparse ${repo.url} ${repoPath}`
                .quiet()
                .text();
              await $`git -C ${repoPath} sparse-checkout set ${repo.sparse}`.quiet().text();
            } else {
              await $`git clone --depth 1 ${repo.url} ${repoPath}`.quiet().text();
            }

            results.push({
              repo: repo.name,
              action: "cloned",
              message: `Cloned ${repo.url} to ${repoPath}`,
            });
          } else {
            if (!force) {
              const status = this.getStatus().find((s) => s.name === repo.name);
              if (status && !status.isStale) {
                results.push({
                  repo: repo.name,
                  action: "skipped",
                  message: `Cache is ${status.ageHours}h old (< 24h threshold)`,
                });
                continue;
              }
            }

            await log.info(`Updating ${repo.name}...`);
            await $`git -C ${repoPath} pull --depth 1 --rebase`.quiet().text();

            results.push({
              repo: repo.name,
              action: "updated",
              message: `Updated ${repo.name} to latest`,
            });
          }
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          await log.error(`Failed to update ${repo.name}: ${message}`);
          results.push({
            repo: repo.name,
            action: "error",
            message: `Error: ${message}`,
          });
        }
      }

      searchIndex = null;

      return results;
    },

    async getHeadSha(repoName: string, $: ShellExecutor): Promise<string | null> {
      const repoPath = join(CACHE_ROOT, repoName);
      if (!existsSync(repoPath)) return null;
      try {
        const sha = await $`git -C ${repoPath} rev-parse HEAD`.quiet().text();
        return sha.trim();
      } catch {
        return null;
      }
    },

    async getSearchIndex($: ShellExecutor): Promise<SearchIndex> {
      if (searchIndex) return searchIndex;

      const repos: Record<string, RepoIndex | null> = {
        "adk-docs": null,
        "adk-python": null,
        "adk-samples": null,
      };

      const allEntries: any[] = [];

      for (const repo of REPOS) {
        const repoName = repo.name as RepoName;
        const repoPath = join(CACHE_ROOT, repoName);

        if (!existsSync(repoPath)) continue;

        const currentSha = await this.getHeadSha(repoName, $);
        if (!currentSha) continue;

        const persisted = loadPersistedIndex(repoName);
        if (persisted && persisted.sha === currentSha) {
          repos[repoName] = persisted;
          allEntries.push(...persisted.entries);
          await log.debug(`${repoName}: using cached index (SHA: ${currentSha.slice(0, 8)})`);
          continue;
        }

        const repoIndex = await buildRepoIndex(repoPath, repoName, currentSha, log);
        repos[repoName] = repoIndex;
        allEntries.push(...repoIndex.entries);

        savePersistedIndex(repoIndex);
      }

      const keywords = buildKeywordIndex(allEntries);

      searchIndex = {
        repos: repos as Record<RepoName, RepoIndex | null>,
        keywords,
      };

      return searchIndex;
    },

    getAnchors(repo: RepoName, filePath: string): AnchorEntry[] | null {
      if (!searchIndex) return null;
      const repoIndex = searchIndex.repos[repo];
      if (!repoIndex) return null;
      return repoIndex.anchors[filePath] || null;
    },

    getIndexStats(): IndexStats {
      const repoStats: IndexStats["repos"] = {};
      for (const repo of REPOS) {
        const repoIndex = searchIndex?.repos[repo.name as RepoName];
        repoStats[repo.name] = {
          indexed: !!repoIndex,
          sha: repoIndex?.sha || null,
          entryCount: repoIndex?.entries.length || 0,
          builtAt: repoIndex?.builtAt || null,
        };
      }
      return { repos: repoStats };
    },
  };
}
