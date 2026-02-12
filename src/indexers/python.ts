import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import type { IndexEntry, RepoName } from "../types";

/** Convert a file path to a Python module path. */
export function fileToModule(relPath: string): string {
  return relPath
    .replace(/^src\//, "")
    .replace(/\.py$/, "")
    .replace(/\/__init__$/, "")
    .replace(/\//g, ".");
}

/** Extract the first line of a docstring (triple-quoted string). */
function extractDocstringFirstLine(lines: string[], startLine: number): string {
  for (let i = startLine; i < Math.min(startLine + 3, lines.length); i++) {
    const trimmed = lines[i].trim();
    const tripleMatch = trimmed.match(/^("""|''')(.*)$/);
    if (tripleMatch) {
      const quote = tripleMatch[1];
      const rest = tripleMatch[2];

      const singleLine = rest.match(new RegExp(`^(.+?)${quote}`));
      if (singleLine) {
        return singleLine[1].trim();
      }

      if (rest.trim()) {
        return rest.trim();
      }

      for (let j = i + 1; j < Math.min(i + 5, lines.length); j++) {
        const docLine = lines[j].trim();
        if (docLine && !docLine.startsWith(quote)) {
          return docLine;
        }
        if (docLine.includes(quote)) break;
      }
      return "";
    }
  }
  return "";
}

/** Extract a clean function/method signature from the def line(s). */
function extractSignature(line: string, lines: string[], lineIdx: number): string {
  let sig = line;

  if (!sig.includes("):") && !sig.match(/\)\s*(->\s*.+)?:\s*$/)) {
    for (let i = lineIdx + 1; i < Math.min(lineIdx + 10, lines.length); i++) {
      sig += ` ${lines[i].trim()}`;
      if (lines[i].includes("):") || lines[i].match(/\)\s*(->\s*.+)?:\s*$/)) {
        break;
      }
    }
  }

  const match = sig.match(/\(([^)]*)\)/s);
  if (match) {
    const params = match[1].replace(/\s+/g, " ").trim();
    return params.length > 150 ? `(${params.slice(0, 150)}...)` : `(${params})`;
  }
  return "";
}

/**
 * Index a single Python file.
 * Extracts classes, functions, methods, and decorators.
 */
export function indexPythonFile(content: string, filePath: string, repo: RepoName): IndexEntry[] {
  const entries: IndexEntry[] = [];
  const lines = content.split("\n");
  const module = fileToModule(filePath);

  let currentClass: string | null = null;
  let currentClassIndent = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (!line.trim() || line.trim().startsWith("#")) continue;

    const indentMatch = line.match(/^(\s*)/);
    const indent = indentMatch ? indentMatch[1].length : 0;

    if (currentClass && indent <= currentClassIndent && line.trim().length > 0) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("class ") && !trimmed.startsWith("def ")) {
        currentClass = null;
      }
    }

    const classMatch = line.match(/^(\s*)class\s+(\w+)(?:\(([^)]*)\))?\s*:/);
    if (classMatch) {
      const name = classMatch[2];
      const bases = classMatch[3]?.trim() || "";
      const lineNum = i + 1;
      const docstring = extractDocstringFirstLine(lines, lineNum);

      currentClass = name;
      currentClassIndent = indent;

      entries.push({
        name,
        path: filePath,
        kind: "class",
        repo,
        module,
        line: lineNum,
        signature: bases ? `(${bases})` : undefined,
        snippet: docstring || `class ${name}`,
      });
      continue;
    }

    const funcMatch = line.match(/^(\s*)(async\s+)?def\s+(\w+)\s*\(/);
    if (funcMatch) {
      const name = funcMatch[3];
      const lineNum = i + 1;
      const isMethod = currentClass !== null && indent > currentClassIndent;
      const signature = extractSignature(line.trim(), lines, i);
      const docstring = extractDocstringFirstLine(lines, lineNum);

      const decorators: string[] = [];
      for (let j = i - 1; j >= Math.max(0, i - 5); j--) {
        const decLine = lines[j].trim();
        if (decLine.startsWith("@")) {
          decorators.unshift(decLine);
        } else if (decLine === "" || decLine.startsWith("#")) {
        } else {
          break;
        }
      }

      const isPrivate = name.startsWith("_") && !name.startsWith("__");
      if (isPrivate && !isMethod) continue;

      const boringDunders = new Set([
        "__repr__",
        "__str__",
        "__hash__",
        "__eq__",
        "__ne__",
        "__lt__",
        "__gt__",
        "__le__",
        "__ge__",
        "__len__",
        "__bool__",
        "__contains__",
        "__getattr__",
        "__setattr__",
        "__delattr__",
      ]);
      if (boringDunders.has(name)) continue;

      const displayName = isMethod && currentClass ? `${currentClass}.${name}` : name;
      const snippet =
        docstring ||
        (decorators.length > 0 ? decorators.join(" ") : "") ||
        `${isMethod ? "method" : "function"} ${displayName}`;

      entries.push({
        name: displayName,
        path: filePath,
        kind: isMethod ? "method" : "function",
        repo,
        module,
        line: lineNum,
        signature: signature || undefined,
        snippet,
      });
    }
  }

  return entries;
}

/** Recursively collect all .py files under a directory. */
function collectPythonFiles(dir: string, base: string): string[] {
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
        if (entry === "__pycache__" || entry === ".git" || entry === "node_modules") continue;
        results.push(...collectPythonFiles(fullPath, base));
      } else if (entry.endsWith(".py")) {
        results.push(relative(base, fullPath));
      }
    } catch {}
  }
  return results;
}

/**
 * Index all Python files in a directory tree.
 * @param rootDir - Absolute path to the repo root.
 * @param subDir - Subdirectory to scan (e.g. "src/google/adk"), or null for entire repo.
 * @param repo - Repository name.
 */
export function indexPythonDir(
  rootDir: string,
  subDir: string | null,
  repo: RepoName,
): IndexEntry[] {
  const scanDir = subDir ? join(rootDir, subDir) : rootDir;
  const baseDir = rootDir;
  const files = collectPythonFiles(scanDir, baseDir);

  const allEntries: IndexEntry[] = [];

  for (const filePath of files) {
    try {
      const content = readFileSync(join(baseDir, filePath), "utf-8");
      allEntries.push(...indexPythonFile(content, filePath, repo));
    } catch {}
  }

  return allEntries;
}
