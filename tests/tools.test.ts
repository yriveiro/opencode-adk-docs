import { describe, expect, it, mock } from "bun:test";
import type {
  CacheManagerInterface,
  RepoStatus,
  ShellExecutor,
  UpdateResult,
} from "../src/testing";
import { createTools } from "../src/testing";

describe("Tools", () => {
  const makeCache = (
    statusOverride?: RepoStatus[],
    updateOverride?: UpdateResult[],
  ): CacheManagerInterface => ({
    getRepoPath: mock((name: string) => `/mock/${name}`),
    getStatus: mock(
      () =>
        statusOverride ?? [
          {
            name: "adk-docs",
            exists: true,
            path: "/mock/adk-docs",
            lastUpdated: new Date().toISOString(),
            ageHours: 2.5,
            isStale: false,
          },
          {
            name: "adk-python",
            exists: true,
            path: "/mock/adk-python",
            lastUpdated: new Date().toISOString(),
            ageHours: 2.5,
            isStale: false,
          },
          {
            name: "adk-samples",
            exists: false,
            path: "/mock/adk-samples",
            lastUpdated: null,
            ageHours: null,
            isStale: true,
          },
        ],
    ),
    update: mock(
      async () =>
        updateOverride ?? [
          { repo: "adk-docs", action: "skipped" as const, message: "Cache is 2.5h old" },
          { repo: "adk-python", action: "skipped" as const, message: "Cache is 2.5h old" },
          { repo: "adk-samples", action: "cloned" as const, message: "Cloned successfully" },
        ],
    ),
    getHeadSha: mock(async () => "abc123def456"),
    getSearchIndex: mock(async () => ({
      repos: { "adk-docs": null, "adk-python": null, "adk-samples": null },
      keywords: {},
    })),
    getAnchors: mock(() => null),
    getIndexStats: mock(() => ({
      repos: {
        "adk-docs": { indexed: false, sha: null, entryCount: 0, builtAt: null },
        "adk-python": { indexed: false, sha: null, entryCount: 0, builtAt: null },
        "adk-samples": { indexed: false, sha: null, entryCount: 0, builtAt: null },
      },
    })),
  });

  const mockShell: ShellExecutor = (() => ({
    text: () => Promise.resolve(""),
    quiet: () => ({ text: () => Promise.resolve("") }),
  })) as any;

  describe("adk_cache_status", () => {
    it("should return formatted status for all repos", async () => {
      const cache = makeCache();
      const tools = createTools(cache, mockShell);
      const result = await tools.adk_cache_status.execute({}, {} as any);
      expect(result).toContain("ADK Cache Status");
      expect(result).toContain("adk-docs");
      expect(result).toContain("adk-python");
      expect(result).toContain("adk-samples");
    });

    it("should indicate missing repos", async () => {
      const cache = makeCache();
      const tools = createTools(cache, mockShell);
      const result = await tools.adk_cache_status.execute({}, {} as any);
      expect(result).toContain("[missing]");
      expect(result).toContain("Not cloned yet");
    });

    it("should indicate fresh repos", async () => {
      const cache = makeCache();
      const tools = createTools(cache, mockShell);
      const result = await tools.adk_cache_status.execute({}, {} as any);
      expect(result).toContain("[fresh]");
    });
  });

  describe("adk_cache_update", () => {
    it("should return update results", async () => {
      const cache = makeCache();
      const tools = createTools(cache, mockShell);
      const result = await tools.adk_cache_update.execute({}, {} as any);
      expect(result).toContain("ADK Cache Update Results");
      expect(result).toContain("adk-docs");
      expect(result).toContain("adk-python");
      expect(result).toContain("adk-samples");
    });

    it("should pass force flag to cache update", async () => {
      const cache = makeCache();
      const tools = createTools(cache, mockShell);
      await tools.adk_cache_update.execute({ force: true }, {} as any);
      expect(cache.update).toHaveBeenCalledWith(true, mockShell);
    });

    it("should default force to false", async () => {
      const cache = makeCache();
      const tools = createTools(cache, mockShell);
      await tools.adk_cache_update.execute({}, {} as any);
      expect(cache.update).toHaveBeenCalledWith(false, mockShell);
    });

    it("should show error results", async () => {
      const cache = makeCache(undefined, [
        { repo: "adk-docs", action: "error", message: "Error: network failure" },
      ]);
      const tools = createTools(cache, mockShell);
      const result = await tools.adk_cache_update.execute({}, {} as any);
      expect(result).toContain("[error]");
      expect(result).toContain("network failure");
    });
  });

  describe("adk_search", () => {
    it("should call getSearchIndex and return formatted results", async () => {
      const cache = makeCache();
      // Override getSearchIndex to return entries
      cache.getSearchIndex = mock(async () => ({
        repos: {
          "adk-docs": null,
          "adk-python": {
            repo: "adk-python" as const,
            sha: "abc123",
            builtAt: new Date().toISOString(),
            entries: [
              {
                name: "LlmAgent",
                path: "src/google/adk/agents/llm_agent.py",
                kind: "class" as const,
                repo: "adk-python" as const,
                module: "google.adk.agents",
                line: 10,
                snippet: "An LLM-powered agent",
              },
            ],
            anchors: {},
          },
          "adk-samples": null,
        },
        keywords: {},
      }));

      const tools = createTools(cache, mockShell);
      const result = await tools.adk_search.execute({ query: "LlmAgent" }, {} as any);

      expect(result).toContain("ADK Search Results");
      expect(result).toContain("LlmAgent");
      expect(result).toContain("[class]");
      expect(result).toContain("adk-python");
    });

    it("should handle no results gracefully", async () => {
      const cache = makeCache();
      const tools = createTools(cache, mockShell);
      const result = await tools.adk_search.execute({ query: "zzzznonexistent" }, {} as any);

      expect(result).toContain("No results found");
    });
  });
});
