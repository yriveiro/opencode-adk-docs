import { describe, expect, it } from "bun:test";
import type { IndexEntry, RepoIndex, RepoName, SearchIndex } from "../src/testing";
import { search } from "../src/testing";

/** Helper to create a minimal SearchIndex for testing. */
function makeIndex(entries: IndexEntry[]): SearchIndex {
  const repoEntries: Record<RepoName, IndexEntry[]> = {
    "adk-docs": [],
    "adk-python": [],
    "adk-samples": [],
  };

  for (const e of entries) {
    repoEntries[e.repo].push(e);
  }

  const repos: Record<RepoName, RepoIndex | null> = {
    "adk-docs": null,
    "adk-python": null,
    "adk-samples": null,
  };

  for (const repo of Object.keys(repoEntries) as RepoName[]) {
    if (repoEntries[repo].length > 0) {
      repos[repo] = {
        repo,
        sha: "abc123",
        builtAt: new Date().toISOString(),
        entries: repoEntries[repo],
        anchors: {},
      };
    }
  }

  return { repos, keywords: {} };
}

function entry(overrides: Partial<IndexEntry> & { name: string }): IndexEntry {
  return {
    path: "test.py",
    kind: "class",
    repo: "adk-python",
    snippet: "",
    ...overrides,
  };
}

describe("Search Engine", () => {
  describe("basic search", () => {
    it("should find entries by exact name match", () => {
      const index = makeIndex([
        entry({ name: "LlmAgent", snippet: "An LLM-powered agent" }),
        entry({ name: "BaseAgent", snippet: "Base class for agents" }),
        entry({ name: "Tool", snippet: "A tool" }),
      ]);

      const results = search(index, { query: "LlmAgent" });
      expect(results.length).toBeGreaterThan(0);
      expect(results[0].name).toBe("LlmAgent");
    });

    it("should rank exact matches higher than partial matches", () => {
      const index = makeIndex([
        entry({ name: "Agent", snippet: "Generic agent" }),
        entry({ name: "LlmAgent", snippet: "LLM agent" }),
        entry({ name: "AgentConfig", snippet: "Config for agents" }),
      ]);

      const results = search(index, { query: "agent" });
      expect(results.length).toBe(3);
      // "Agent" should rank highest (exact match after lowercasing)
      expect(results[0].name).toBe("Agent");
    });

    it("should match across name tokens (CamelCase splitting)", () => {
      const index = makeIndex([
        entry({ name: "LlmAgent", snippet: "An LLM agent" }),
        entry({ name: "BaseTool", snippet: "A base tool" }),
      ]);

      const results = search(index, { query: "agent" });
      expect(results.length).toBeGreaterThan(0);
      expect(results.some((r) => r.name === "LlmAgent")).toBe(true);
    });

    it("should match in snippets", () => {
      const index = makeIndex([
        entry({ name: "Foo", snippet: "Handles callback registration" }),
        entry({ name: "Bar", snippet: "A bar thing" }),
      ]);

      const results = search(index, { query: "callback" });
      expect(results.length).toBe(1);
      expect(results[0].name).toBe("Foo");
    });
  });

  describe("filtering", () => {
    it("should filter by repo", () => {
      const index = makeIndex([
        entry({ name: "LlmAgent", repo: "adk-python" }),
        entry({
          name: "Agent Guide",
          repo: "adk-docs",
          kind: "doc-section",
          path: "docs/agents.md",
        }),
      ]);

      const results = search(index, { query: "agent", repo: "adk-python" });
      expect(results.length).toBe(1);
      expect(results[0].repo).toBe("adk-python");
    });

    it("should filter by kind", () => {
      const index = makeIndex([
        entry({ name: "LlmAgent", kind: "class" }),
        entry({ name: "create_agent", kind: "function" }),
        entry({ name: "LlmAgent.run", kind: "method" }),
      ]);

      const results = search(index, { query: "agent", kind: "class" });
      expect(results.length).toBe(1);
      expect(results[0].kind).toBe("class");
    });

    it("should respect limit", () => {
      const entries = Array.from({ length: 50 }, (_, i) =>
        entry({ name: `Agent${i}`, snippet: "An agent" }),
      );
      const index = makeIndex(entries);

      const results = search(index, { query: "agent", limit: 5 });
      expect(results.length).toBe(5);
    });
  });

  describe("multi-token queries", () => {
    it("should score higher when multiple tokens match", () => {
      const index = makeIndex([
        entry({ name: "LlmAgent", module: "google.adk.agents" }),
        entry({ name: "BaseTool", module: "google.adk.tools" }),
        entry({ name: "AgentTool", module: "google.adk.tools" }),
      ]);

      const results = search(index, { query: "agent tool" });
      // AgentTool should rank highest because both tokens match
      expect(results[0].name).toBe("AgentTool");
    });
  });

  describe("empty results", () => {
    it("should return empty array for no matches", () => {
      const index = makeIndex([entry({ name: "Foo", snippet: "A foo" })]);

      const results = search(index, { query: "zzzznonexistent" });
      expect(results).toEqual([]);
    });

    it("should return empty array for empty query", () => {
      const index = makeIndex([entry({ name: "Foo" })]);

      const results = search(index, { query: "" });
      expect(results).toEqual([]);
    });
  });

  describe("module and path matching", () => {
    it("should match on module path", () => {
      const index = makeIndex([
        entry({ name: "Foo", module: "google.adk.agents" }),
        entry({ name: "Bar", module: "google.adk.tools" }),
      ]);

      const results = search(index, { query: "agents" });
      expect(results.length).toBeGreaterThan(0);
      expect(results[0].name).toBe("Foo");
    });

    it("should match on file path", () => {
      const index = makeIndex([
        entry({ name: "MyClass", path: "src/google/adk/sessions/session.py" }),
        entry({ name: "OtherClass", path: "src/google/adk/tools/tool.py" }),
      ]);

      const results = search(index, { query: "sessions" });
      expect(results.length).toBeGreaterThan(0);
      expect(results[0].name).toBe("MyClass");
    });
  });
});
