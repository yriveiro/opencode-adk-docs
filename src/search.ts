import type { EntryKind, IndexEntry, RepoName, SearchIndex, SearchResult } from "./types";

const DEFAULT_LIMIT = 20;

export interface SearchOptions {
  query: string;
  repo?: RepoName;
  kind?: EntryKind;
  limit?: number;
}

function tokenize(text: string): string[] {
  return text
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[._\-/]/g, " ")
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length > 0);
}

function scoreEntry(entry: IndexEntry, queryTokens: string[]): number {
  let score = 0;
  const nameTokens = tokenize(entry.name);
  const nameLower = entry.name.toLowerCase();
  const snippetLower = entry.snippet.toLowerCase();
  const moduleLower = (entry.module || "").toLowerCase();

  for (const qt of queryTokens) {
    if (nameLower === qt) {
      score += 100;
      continue;
    }

    if (nameLower.startsWith(qt)) {
      score += 60;
      continue;
    }

    if (nameLower.includes(qt)) {
      score += 40;
      continue;
    }

    if (nameTokens.some((nt) => nt === qt)) {
      score += 35;
      continue;
    }

    if (nameTokens.some((nt) => nt.startsWith(qt))) {
      score += 25;
      continue;
    }

    if (moduleLower.includes(qt)) {
      score += 15;
      continue;
    }

    if (snippetLower.includes(qt)) {
      score += 10;
      continue;
    }

    if (entry.signature?.toLowerCase().includes(qt)) {
      score += 5;
      continue;
    }

    if (entry.path.toLowerCase().includes(qt)) {
      score += 3;
    }
  }

  const matchedTokens = queryTokens.filter(
    (qt) =>
      nameLower.includes(qt) ||
      snippetLower.includes(qt) ||
      moduleLower.includes(qt) ||
      entry.path.toLowerCase().includes(qt),
  );
  if (matchedTokens.length > 1) {
    score += matchedTokens.length * 5;
  }

  return score;
}

export function search(index: SearchIndex, options: SearchOptions): SearchResult[] {
  const { query, repo, kind, limit = DEFAULT_LIMIT } = options;
  const queryTokens = tokenize(query);

  if (queryTokens.length === 0) return [];

  let allEntries: IndexEntry[] = [];
  const repoNames: RepoName[] = repo
    ? [repo]
    : (["adk-docs", "adk-python", "adk-samples"] as const);

  for (const r of repoNames) {
    const repoIndex = index.repos[r];
    if (repoIndex) {
      allEntries.push(...repoIndex.entries);
    }
  }

  if (kind) {
    allEntries = allEntries.filter((e) => e.kind === kind);
  }

  const scored: SearchResult[] = [];
  for (const entry of allEntries) {
    const score = scoreEntry(entry, queryTokens);
    if (score > 0) {
      scored.push({
        name: entry.name,
        path: entry.path,
        kind: entry.kind,
        repo: entry.repo,
        module: entry.module,
        line: entry.line,
        signature: entry.signature,
        snippet: entry.snippet,
        score,
      });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.name.localeCompare(b.name);
  });

  if (scored.length === 0 && !kind) {
    const inferredKind = inferKindFromKeywords(index.keywords, queryTokens);
    if (inferredKind) {
      for (const entry of allEntries) {
        const anyMatch = queryTokens.some(
          (qt) =>
            entry.name.toLowerCase().includes(qt) ||
            entry.snippet.toLowerCase().includes(qt) ||
            (entry.module || "").toLowerCase().includes(qt),
        );
        if (anyMatch) {
          scored.push({
            name: entry.name,
            path: entry.path,
            kind: entry.kind,
            repo: entry.repo,
            module: entry.module,
            line: entry.line,
            signature: entry.signature,
            snippet: entry.snippet,
            score: entry.kind === inferredKind ? 15 : 5,
          });
        }
      }
      scored.sort((a, b) => b.score - a.score);
    }
  }

  return scored.slice(0, limit);
}

function inferKindFromKeywords(
  keywords: Record<string, EntryKind[]>,
  queryTokens: string[],
): EntryKind | null {
  const kindCounts: Record<string, number> = {};

  for (const qt of queryTokens) {
    const kinds = keywords[qt];
    if (kinds) {
      for (const k of kinds) {
        kindCounts[k] = (kindCounts[k] || 0) + 1;
      }
    }
  }

  let bestKind: EntryKind | null = null;
  let bestCount = 0;
  for (const [kind, count] of Object.entries(kindCounts)) {
    if (count > bestCount) {
      bestCount = count;
      bestKind = kind as EntryKind;
    }
  }

  return bestKind;
}
