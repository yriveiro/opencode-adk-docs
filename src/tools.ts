import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tool } from "@opencode-ai/plugin";
import type { CacheManagerInterface, ShellExecutor } from "./cache";
import { search } from "./search";
import type { EntryKind, RepoName, SearchResult } from "./types";

/** Default character limit for file reads. */
const DEFAULT_READ_LIMIT = 8000;

/** Formats cache status into a human-readable report. */
function formatStatus(cache: CacheManagerInterface): string {
  const statuses = cache.getStatus();
  const lines: string[] = ["# ADK Cache Status", ""];

  for (const status of statuses) {
    const icon = status.exists ? (status.isStale ? "[stale]" : "[fresh]") : "[missing]";
    lines.push(`${icon} **${status.name}**`);
    lines.push(`  Path: ${status.path}`);

    if (status.exists) {
      lines.push(`  Last updated: ${status.lastUpdated}`);
      lines.push(`  Age: ${status.ageHours}h`);
    } else {
      lines.push("  Not cloned yet. Run adk_cache_update to clone.");
    }

    lines.push("");
  }

  const stats = cache.getIndexStats();
  const anyIndexed = Object.values(stats.repos).some((r) => r.indexed);
  if (anyIndexed) {
    lines.push("## Index Status", "");
    for (const [name, info] of Object.entries(stats.repos)) {
      if (info.indexed) {
        lines.push(`  **${name}**: ${info.entryCount} entries (SHA: ${info.sha?.slice(0, 8)})`);
      } else {
        lines.push(`  **${name}**: not indexed`);
      }
    }
    lines.push("");
  }

  return lines.join("\n");
}

/** Format search results as a markdown report. */
function formatSearchResults(results: SearchResult[], query: string): string {
  if (results.length === 0) {
    return [
      "# ADK Search Results",
      "",
      `No results found for **"${query}"**.`,
      "",
      "Suggestions:",
      "- Try broader search terms",
      "- Check if repos are cached (use adk_cache_status)",
      "- Update caches (use adk_cache_update)",
    ].join("\n");
  }

  const lines: string[] = [
    "# ADK Search Results",
    "",
    `Found **${results.length}** results for **"${query}"**:`,
    "",
  ];

  for (const r of results) {
    const kindTag = `[${r.kind}]`;
    const location = r.line ? `${r.path}:${r.line}` : r.path;
    const sig = r.signature ? `${r.signature}` : "";

    lines.push(`### ${kindTag} ${r.name}${sig}`);
    lines.push(`- **Repo**: ${r.repo} | **Module**: ${r.module || "—"}`);
    lines.push(`- **File**: ${location}`);
    if (r.snippet) {
      lines.push(`- ${r.snippet}`);
    }
    lines.push("");
  }

  lines.push("---");
  lines.push("Use `adk_read` with `repo` and `path` to read the full content of any result.");

  return lines.join("\n");
}

/**
 * Creates the ADK tools.
 * @param cache - Cache manager instance.
 * @param $ - Shell executor (Bun.$) for running git commands.
 */
export function createTools(cache: CacheManagerInterface, $: ShellExecutor) {
  return {
    adk_cache_update: tool({
      description:
        "Clone or update the local ADK repository caches (adk-docs, adk-python, adk-samples). " +
        "Skips repos whose cache is less than 24h old unless force is true. " +
        "Use this to ensure the latest ADK documentation and source code are available locally.",
      args: {
        force: tool.schema
          .boolean()
          .optional()
          .describe("Force update regardless of cache age (default: false)"),
      },
      async execute(args) {
        const force = args.force ?? false;
        const results = await cache.update(force, $);

        const lines: string[] = ["# ADK Cache Update Results", ""];

        for (const result of results) {
          const icon =
            result.action === "error"
              ? "[error]"
              : result.action === "skipped"
                ? "[skipped]"
                : "[ok]";
          lines.push(`${icon} **${result.repo}**: ${result.message}`);
        }

        lines.push("");
        lines.push("---");
        lines.push("");
        lines.push(formatStatus(cache));

        return lines.join("\n");
      },
    }),

    adk_cache_status: tool({
      description:
        "Check the status of the local ADK repository caches. " +
        "Shows which repos are cached, their age, whether they need updating, and index statistics.",
      args: {},
      async execute() {
        return formatStatus(cache);
      },
    }),

    adk_search: tool({
      description:
        "Search the ADK documentation, Python SDK source code, and sample agents. " +
        "Searches across all cached repos by keyword. Returns ranked results with file paths " +
        "and snippets. Use adk_read to view full file content for any result. " +
        "Caches are indexed lazily on first search; indexes are rebuilt when repo SHA changes.",
      args: {
        query: tool.schema.string().describe("Search query (e.g. 'LlmAgent', 'callback', 'tool')"),
        repo: tool.schema
          .union([
            tool.schema.literal("adk-docs"),
            tool.schema.literal("adk-python"),
            tool.schema.literal("adk-samples"),
          ])
          .optional()
          .describe("Restrict search to a specific repository"),
        kind: tool.schema
          .union([
            tool.schema.literal("class"),
            tool.schema.literal("function"),
            tool.schema.literal("method"),
            tool.schema.literal("doc-section"),
            tool.schema.literal("sample"),
            tool.schema.literal("code-example"),
          ])
          .optional()
          .describe("Filter results by entry kind"),
        limit: tool.schema
          .number()
          .optional()
          .describe("Maximum number of results to return (default: 20)"),
      },
      async execute(args) {
        const index = await cache.getSearchIndex($);
        const results = search(index, {
          query: args.query,
          repo: args.repo as RepoName | undefined,
          kind: args.kind as EntryKind | undefined,
          limit: args.limit,
        });
        return formatSearchResults(results, args.query);
      },
    }),

    adk_read: tool({
      description:
        "Read the content of a file from a cached ADK repository. " +
        "Supports pagination via offset/limit (character-based) and anchor navigation " +
        "(jump to a specific heading by its slug). " +
        "Use this after adk_search to view the full content of a search result.",
      args: {
        repo: tool.schema
          .union([
            tool.schema.literal("adk-docs"),
            tool.schema.literal("adk-python"),
            tool.schema.literal("adk-samples"),
          ])
          .describe("Which repository to read from"),
        path: tool.schema.string().describe("Relative file path within the repository"),
        anchor: tool.schema
          .string()
          .optional()
          .describe("Jump to a heading anchor by slug (e.g. 'getting-started')"),
        offset: tool.schema
          .number()
          .optional()
          .describe("Character offset to start reading from (default: 0)"),
        limit: tool.schema
          .number()
          .optional()
          .describe(`Maximum characters to return (default: ${DEFAULT_READ_LIMIT})`),
      },
      async execute(args) {
        const repo = args.repo as RepoName;
        const repoPath = cache.getRepoPath(repo);
        const filePath = join(repoPath, args.path);

        if (!existsSync(filePath)) {
          return `File not found: ${args.path} in ${repo}\n\nMake sure the repo is cached (use adk_cache_update) and the path is correct.`;
        }

        let content: string;
        try {
          content = readFileSync(filePath, "utf-8");
        } catch (err) {
          return `Error reading file: ${err instanceof Error ? err.message : String(err)}`;
        }

        const totalChars = content.length;
        let startOffset = args.offset ?? 0;
        const charLimit = args.limit ?? DEFAULT_READ_LIMIT;

        if (args.anchor) {
          const anchors = cache.getAnchors(repo, args.path);
          if (anchors) {
            const anchor = anchors.find((a) => a.id === args.anchor);
            if (anchor) {
              startOffset = anchor.charOffset;
            } else {
              const available = anchors.map((a) => `  - ${a.id}: "${a.text}" (line ${a.line})`);
              return [
                `Anchor "${args.anchor}" not found in ${args.path}.`,
                "",
                "Available anchors:",
                ...available,
              ].join("\n");
            }
          }
        }

        const slice = content.slice(startOffset, startOffset + charLimit);
        const endOffset = startOffset + slice.length;
        const hasMore = endOffset < totalChars;

        const lines: string[] = [
          `# ${args.path}`,
          `**Repo**: ${repo} | **Chars**: ${startOffset}-${endOffset} of ${totalChars}`,
          "",
        ];

        if (startOffset === 0) {
          const anchors = cache.getAnchors(repo, args.path);
          if (anchors && anchors.length > 0) {
            lines.push(`**Anchors**: ${anchors.map((a) => a.id).join(", ")}`);
            lines.push("");
          }
        }

        lines.push("---", "", slice);

        if (hasMore) {
          lines.push(
            "",
            "---",
            `More content available. Use \`offset=${endOffset}\` to continue reading.`,
          );
        }

        return lines.join("\n");
      },
    }),
  };
}
