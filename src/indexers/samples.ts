import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import type { IndexEntry, RepoName } from "../types";

/** Extract the first meaningful paragraph from a README. */
function extractReadmeSnippet(content: string, maxLength = 200): string {
  const lines = content.split("\n");
  const paragraphs: string[] = [];
  let current: string[] = [];

  for (const line of lines) {
    if (line.startsWith("#") || line.match(/^\[!\[/) || line.match(/^!\[/)) {
      if (current.length > 0) {
        paragraphs.push(current.join(" "));
        current = [];
      }
      continue;
    }
    if (line.trim() === "") {
      if (current.length > 0) {
        paragraphs.push(current.join(" "));
        current = [];
      }
      continue;
    }
    current.push(line.trim());
  }
  if (current.length > 0) {
    paragraphs.push(current.join(" "));
  }

  for (const p of paragraphs) {
    const cleaned = p.replace(/\s+/g, " ").trim();
    if (cleaned.length > 20) {
      return cleaned.length > maxLength ? `${cleaned.slice(0, maxLength)}...` : cleaned;
    }
  }
  return "";
}

/** Detect the structure of a sample project. */
function detectStructure(projectDir: string): string[] {
  const structure: string[] = [];
  try {
    const entries = readdirSync(projectDir);
    for (const entry of entries) {
      if (entry === "agent.py") structure.push("agent.py");
      if (entry === "sub_agents") structure.push("sub_agents/");
      if (entry === "pyproject.toml") structure.push("pyproject.toml");
      if (entry === "tools.py") structure.push("tools.py");
      if (entry === "prompt.py") structure.push("prompt.py");
      if (entry === "config.py") structure.push("config.py");
    }
  } catch {}
  return structure;
}

/** Derive a display name from a directory name. */
function displayName(dirName: string): string {
  return dirName
    .replace(/_/g, " ")
    .replace(/-/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Index sample agent projects.
 * Each subdirectory under the scan path that contains agent.py is treated as a sample.
 *
 * @param rootDir - Absolute path to the repo root.
 * @param subDir - Subdirectory to scan (e.g. "python/agents"), or null for entire repo.
 * @param repo - Repository name.
 */
export function indexSamplesDir(
  rootDir: string,
  subDir: string | null,
  repo: RepoName,
): IndexEntry[] {
  const scanDir = subDir ? join(rootDir, subDir) : rootDir;
  const baseDir = rootDir;
  const entries: IndexEntry[] = [];

  const walk = (dir: string) => {
    let dirEntries: string[];
    try {
      dirEntries = readdirSync(dir);
    } catch {
      return;
    }

    const hasAgentPy = dirEntries.includes("agent.py");

    if (hasAgentPy) {
      const relPath = relative(baseDir, dir);
      const name = dir.split("/").pop() || relPath;
      const readmePath = join(dir, "README.md");

      let snippet = "";
      if (existsSync(readmePath)) {
        try {
          const readmeContent = readFileSync(readmePath, "utf-8");
          snippet = extractReadmeSnippet(readmeContent);
        } catch {}
      }

      const structure = detectStructure(dir);
      if (!snippet && structure.length > 0) {
        snippet = `Sample agent project with: ${structure.join(", ")}`;
      }

      const relParts = relPath.split("/");

      const category =
        relParts.length >= 3
          ? relParts.slice(0, -1).join("/")
          : relParts.slice(0, -1).join("/") || "samples";

      entries.push({
        name: displayName(name),
        path: relPath,
        kind: "sample",
        repo,
        module: category,
        snippet: snippet || `Sample agent: ${name}`,
      });

      return;
    }

    for (const entry of dirEntries) {
      if (entry.startsWith(".") || entry === "node_modules" || entry === "__pycache__") {
        continue;
      }
      const fullPath = join(dir, entry);
      try {
        if (statSync(fullPath).isDirectory()) {
          walk(fullPath);
        }
      } catch {}
    }
  };

  walk(scanDir);
  return entries;
}
