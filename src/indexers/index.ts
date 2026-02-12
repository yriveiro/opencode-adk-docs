import type { Logger } from "../logger";
import type { AnchorEntry, EntryKind, IndexEntry, RepoIndex, RepoName } from "../types";
import { indexMarkdownDir } from "./markdown";
import { indexPythonDir } from "./python";
import { indexSamplesDir } from "./samples";

/** Configuration for how to index each repository. */
const REPO_INDEX_CONFIG: Record<
  RepoName,
  {
    markdown?: { subDir: string | null };
    python?: { subDir: string | null };
    samples?: { subDir: string | null };
  }
> = {
  "adk-docs": {
    markdown: { subDir: "docs" },
  },
  "adk-python": {
    python: { subDir: "src/google/adk" },
  },
  "adk-samples": {
    samples: { subDir: "python/agents" },
    markdown: { subDir: "python/agents" },
  },
};

/**
 * Build an index for a single repository.
 * @param repoDir - Absolute path to the repo root on disk.
 * @param repo - Which repository this is.
 * @param sha - Current git HEAD SHA.
 * @param log - Logger instance.
 */
export async function buildRepoIndex(
  repoDir: string,
  repo: RepoName,
  sha: string,
  log: Logger,
): Promise<RepoIndex> {
  const config = REPO_INDEX_CONFIG[repo];
  const allEntries: IndexEntry[] = [];
  const allAnchors: Record<string, AnchorEntry[]> = {};

  await log.info(`Building index for ${repo} (SHA: ${sha.slice(0, 8)})...`);
  if (config.markdown) {
    const result = indexMarkdownDir(repoDir, config.markdown.subDir, repo);
    allEntries.push(...result.entries);
    Object.assign(allAnchors, result.anchors);
    await log.debug(
      `${repo}: indexed ${result.entries.length} markdown entries, ${Object.keys(result.anchors).length} files with anchors`,
    );
  }

  if (config.python) {
    const entries = indexPythonDir(repoDir, config.python.subDir, repo);
    allEntries.push(...entries);
    await log.debug(`${repo}: indexed ${entries.length} Python entries`);
  }

  if (config.samples) {
    const entries = indexSamplesDir(repoDir, config.samples.subDir, repo);
    allEntries.push(...entries);
    await log.debug(`${repo}: indexed ${entries.length} sample entries`);
  }

  await log.info(`${repo}: total ${allEntries.length} entries indexed`);

  return {
    repo,
    sha,
    builtAt: new Date().toISOString(),
    entries: allEntries,
    anchors: allAnchors,
  };
}

/**
 * Build derived keyword-to-kind mappings from index entries.
 * Used as a search fallback: when a search returns zero results,
 * we can infer what kind of result the user might be looking for
 * based on keywords in their query.
 */
export function buildKeywordIndex(entries: IndexEntry[]): Record<string, EntryKind[]> {
  const keywords: Record<string, Set<EntryKind>> = {};

  for (const entry of entries) {
    const tokens = tokenize(entry.name);
    for (const token of tokens) {
      if (token.length < 2) continue;
      if (!keywords[token]) {
        keywords[token] = new Set();
      }
      keywords[token].add(entry.kind);
    }
  }

  const result: Record<string, EntryKind[]> = {};
  for (const [key, kinds] of Object.entries(keywords)) {
    result[key] = [...kinds];
  }
  return result;
}

/** Split a name into searchable tokens. */
function tokenize(name: string): string[] {
  return name
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[._\-/]/g, " ")
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length > 0);
}
