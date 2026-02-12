import { describe, expect, it } from "bun:test";
import type { IndexEntry } from "../src/testing";
import { buildKeywordIndex } from "../src/testing";

describe("Indexer Orchestrator", () => {
  describe("buildKeywordIndex", () => {
    it("should extract keywords from entry names", () => {
      const entries: IndexEntry[] = [
        {
          name: "LlmAgent",
          path: "test.py",
          kind: "class",
          repo: "adk-python",
          snippet: "An agent",
        },
        {
          name: "BaseTool",
          path: "test.py",
          kind: "class",
          repo: "adk-python",
          snippet: "A tool",
        },
      ];

      const keywords = buildKeywordIndex(entries);

      // CamelCase should be split: "LlmAgent" -> "llm", "agent"
      expect(keywords.llm).toBeDefined();
      expect(keywords.agent).toBeDefined();
      expect(keywords.base).toBeDefined();
      expect(keywords.tool).toBeDefined();
    });

    it("should map keywords to their entry kinds", () => {
      const entries: IndexEntry[] = [
        {
          name: "create_agent",
          path: "test.py",
          kind: "function",
          repo: "adk-python",
          snippet: "",
        },
        {
          name: "AgentConfig",
          path: "test.py",
          kind: "class",
          repo: "adk-python",
          snippet: "",
        },
      ];

      const keywords = buildKeywordIndex(entries);

      // "agent" appears in both a function and a class
      expect(keywords.agent).toBeDefined();
      expect(keywords.agent).toContain("function");
      expect(keywords.agent).toContain("class");
    });

    it("should handle snake_case names", () => {
      const entries: IndexEntry[] = [
        {
          name: "create_llm_agent",
          path: "test.py",
          kind: "function",
          repo: "adk-python",
          snippet: "",
        },
      ];

      const keywords = buildKeywordIndex(entries);

      expect(keywords.create).toBeDefined();
      expect(keywords.llm).toBeDefined();
      expect(keywords.agent).toBeDefined();
    });

    it("should skip single-character tokens", () => {
      const entries: IndexEntry[] = [
        {
          name: "A",
          path: "test.py",
          kind: "class",
          repo: "adk-python",
          snippet: "",
        },
      ];

      const keywords = buildKeywordIndex(entries);

      expect(keywords.a).toBeUndefined();
    });

    it("should return empty object for empty entries", () => {
      const keywords = buildKeywordIndex([]);
      expect(Object.keys(keywords).length).toBe(0);
    });
  });
});
