import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import type { AnchorEntry, IndexEntry, RepoName } from "../types";

/** Slugify a heading string into a URL-friendly anchor ID. */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\w\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Extract the first paragraph of text following a heading or file start. */
function extractSnippet(content: string, startOffset: number, maxLength = 200): string {
  const rest = content.slice(startOffset);
  const trimmed = rest.replace(/^\s*\n/, "");
  const match = trimmed.match(/^([^#].*?)(?:\n\n|\n#|$)/s);
  if (!match) return "";
  const raw = match[1].trim().replace(/\s+/g, " ");
  return raw.length > maxLength ? `${raw.slice(0, maxLength)}...` : raw;
}

/** Detect the category/module from a relative doc path. */
function docCategory(relPath: string): string {
  const parts = relPath.split("/");

  if (parts.length >= 2) {
    const start = parts[0] === "docs" ? 1 : 0;
    if (parts.length > start + 1) {
      return parts.slice(start, -1).join("/");
    }
  }
  return "root";
}

interface MarkdownIndexResult {
  entries: IndexEntry[];
  anchors: Record<string, AnchorEntry[]>;
}

/**
 * Index a single markdown file.
 * Extracts headings (as doc-section entries with anchors) and fenced code blocks (as code-example entries).
 */
export function indexMarkdownFile(
  content: string,
  filePath: string,
  repo: RepoName,
): MarkdownIndexResult {
  const entries: IndexEntry[] = [];
  const anchors: AnchorEntry[] = [];
  const module = docCategory(filePath);

  const lines = content.split("\n");
  let charOffset = 0;
  let inCodeBlock = false;
  let codeBlockStart = -1;
  let codeBlockLang = "";
  let codeBlockLines: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (line.match(/^```/)) {
      if (!inCodeBlock) {
        inCodeBlock = true;
        codeBlockStart = i + 1;
        codeBlockLang = line.replace(/^```\s*/, "").trim();
        codeBlockLines = [];
      } else {
        inCodeBlock = false;
        const codeContent = codeBlockLines.join("\n").trim();
        if (codeContent.length > 20) {
          let contextName = filePath;
          for (let j = anchors.length - 1; j >= 0; j--) {
            if (anchors[j].line <= codeBlockStart) {
              contextName = anchors[j].text;
              break;
            }
          }
          const langTag = codeBlockLang ? ` (${codeBlockLang})` : "";
          entries.push({
            name: `${contextName}${langTag}`,
            path: filePath,
            kind: "code-example",
            repo,
            module,
            line: codeBlockStart,
            snippet: codeContent.length > 200 ? `${codeContent.slice(0, 200)}...` : codeContent,
          });
        }
      }
      charOffset += line.length + 1;
      continue;
    }

    if (inCodeBlock) {
      codeBlockLines.push(line);
      charOffset += line.length + 1;
      continue;
    }

    const headingMatch = line.match(/^(#{1,6})\s+(.+)/);
    if (headingMatch) {
      const text = headingMatch[2].trim();
      const id = slugify(text);
      const lineNum = i + 1;

      anchors.push({ id, text, charOffset, line: lineNum });

      const snippet = extractSnippet(content, charOffset + line.length + 1);
      entries.push({
        name: text,
        path: filePath,
        kind: "doc-section",
        repo,
        module,
        line: lineNum,
        snippet,
      });
    }

    charOffset += line.length + 1;
  }

  return {
    entries,
    anchors: anchors.length > 0 ? { [filePath]: anchors } : {},
  };
}

/** Recursively collect all .md files under a directory. */
function collectMarkdownFiles(dir: string, base: string): string[] {
  const results: string[] = [];
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return results;
  }

  for (const entry of entries) {
    const fullPath = join(dir, entry);
    try {
      const stat = statSync(fullPath);
      if (stat.isDirectory()) {
        results.push(...collectMarkdownFiles(fullPath, base));
      } else if (entry.endsWith(".md")) {
        results.push(relative(base, fullPath));
      }
    } catch {}
  }
  return results;
}

/**
 * Index all markdown files in a directory tree.
 * @param rootDir - Absolute path to the repo root.
 * @param subDir - Subdirectory to scan (e.g. "docs").
 * @param repo - Repository name.
 */
export function indexMarkdownDir(
  rootDir: string,
  subDir: string | null,
  repo: RepoName,
): MarkdownIndexResult {
  const scanDir = subDir ? join(rootDir, subDir) : rootDir;
  const baseDir = rootDir;
  const files = collectMarkdownFiles(scanDir, baseDir);

  const allEntries: IndexEntry[] = [];
  const allAnchors: Record<string, AnchorEntry[]> = {};

  for (const filePath of files) {
    try {
      const content = readFileSync(join(baseDir, filePath), "utf-8");
      const result = indexMarkdownFile(content, filePath, repo);
      allEntries.push(...result.entries);
      Object.assign(allAnchors, result.anchors);
    } catch {}
  }

  return { entries: allEntries, anchors: allAnchors };
}
