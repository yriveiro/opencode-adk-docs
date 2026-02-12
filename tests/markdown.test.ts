import { describe, expect, it } from "bun:test";
import { indexMarkdownFile, slugify } from "../src/testing";

describe("Markdown Indexer", () => {
  describe("slugify", () => {
    it("should convert headings to URL-friendly slugs", () => {
      expect(slugify("Getting Started")).toBe("getting-started");
      expect(slugify("LLM Agent")).toBe("llm-agent");
      expect(slugify("Hello World!")).toBe("hello-world");
      expect(slugify("API & Tools")).toBe("api-tools");
    });

    it("should handle edge cases", () => {
      expect(slugify("")).toBe("");
      expect(slugify("simple")).toBe("simple");
      expect(slugify("UPPERCASE")).toBe("uppercase");
    });
  });

  describe("indexMarkdownFile", () => {
    it("should extract headings as doc-section entries", () => {
      const content = [
        "# Main Title",
        "",
        "Some intro text here.",
        "",
        "## Sub Section",
        "",
        "Details about the sub section.",
        "",
        "### Deep Section",
        "",
        "More details.",
      ].join("\n");

      const result = indexMarkdownFile(content, "docs/guide.md", "adk-docs");

      expect(result.entries.length).toBeGreaterThanOrEqual(3);
      const headingEntries = result.entries.filter((e) => e.kind === "doc-section");
      expect(headingEntries.length).toBe(3);
      expect(headingEntries[0].name).toBe("Main Title");
      expect(headingEntries[1].name).toBe("Sub Section");
      expect(headingEntries[2].name).toBe("Deep Section");
    });

    it("should set repo and path correctly", () => {
      const content = "# Test\n\nContent.";
      const result = indexMarkdownFile(content, "docs/test.md", "adk-docs");

      expect(result.entries[0].repo).toBe("adk-docs");
      expect(result.entries[0].path).toBe("docs/test.md");
    });

    it("should extract anchors with correct char offsets and line numbers", () => {
      const content = "# First\n\nParagraph.\n\n## Second\n\nMore text.";
      const result = indexMarkdownFile(content, "docs/test.md", "adk-docs");

      const anchors = result.anchors["docs/test.md"];
      expect(anchors).toBeDefined();
      expect(anchors.length).toBe(2);

      expect(anchors[0].id).toBe("first");
      expect(anchors[0].text).toBe("First");
      expect(anchors[0].line).toBe(1);
      expect(anchors[0].charOffset).toBe(0);

      expect(anchors[1].id).toBe("second");
      expect(anchors[1].text).toBe("Second");
      expect(anchors[1].line).toBe(5);
    });

    it("should extract code blocks as code-example entries", () => {
      const content = [
        "# Example Usage",
        "",
        "Here is how to use it:",
        "",
        "```python",
        "from google.adk import Agent",
        "",
        "agent = Agent(name='test')",
        "agent.run()",
        "```",
        "",
        "That was the example.",
      ].join("\n");

      const result = indexMarkdownFile(content, "docs/example.md", "adk-docs");

      const codeExamples = result.entries.filter((e) => e.kind === "code-example");
      expect(codeExamples.length).toBe(1);
      expect(codeExamples[0].name).toContain("Example Usage");
      expect(codeExamples[0].name).toContain("python");
      expect(codeExamples[0].snippet).toContain("from google.adk import Agent");
    });

    it("should skip trivially short code blocks", () => {
      const content = ["# Heading", "", "```", "short", "```"].join("\n");
      const result = indexMarkdownFile(content, "docs/test.md", "adk-docs");

      const codeExamples = result.entries.filter((e) => e.kind === "code-example");
      expect(codeExamples.length).toBe(0);
    });

    it("should extract snippet from first paragraph after heading", () => {
      const content = [
        "# Agents Overview",
        "",
        "Agents are the core building blocks of ADK applications.",
        "They process input and produce output.",
        "",
        "## Details",
      ].join("\n");

      const result = indexMarkdownFile(content, "docs/agents.md", "adk-docs");

      const first = result.entries.find((e) => e.name === "Agents Overview");
      expect(first).toBeDefined();
      expect(first?.snippet).toContain("Agents are the core building blocks");
    });

    it("should derive module/category from file path", () => {
      const content = "# Test\n\nContent.";
      const r1 = indexMarkdownFile(content, "docs/agents/llm-agent.md", "adk-docs");
      expect(r1.entries[0].module).toBe("agents");

      const r2 = indexMarkdownFile(content, "docs/tools/built-in/code-exec.md", "adk-docs");
      expect(r2.entries[0].module).toBe("tools/built-in");
    });

    it("should handle empty files gracefully", () => {
      const result = indexMarkdownFile("", "docs/empty.md", "adk-docs");
      expect(result.entries).toEqual([]);
      expect(Object.keys(result.anchors)).toHaveLength(0);
    });
  });
});
