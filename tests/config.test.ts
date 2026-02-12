import { describe, expect, it } from "bun:test";
import { CACHE_ROOT, CONFIG, REPOS } from "../src/testing";

describe("Config", () => {
  describe("CACHE_ROOT", () => {
    it("should contain adk-docs in path", () => {
      expect(CACHE_ROOT).toContain("adk-docs");
    });

    it("should be under .cache/opencode", () => {
      expect(CACHE_ROOT).toContain(".cache/opencode");
    });
  });

  describe("REPOS", () => {
    it("should define three repositories", () => {
      expect(REPOS).toHaveLength(3);
    });

    it("should include adk-docs with sparse checkout", () => {
      const adkDocs = REPOS.find((r) => r.name === "adk-docs");
      expect(adkDocs).toBeDefined();
      expect(adkDocs?.url).toContain("adk-docs");
      expect(adkDocs?.sparse).toBe("docs");
    });

    it("should include adk-python without sparse checkout", () => {
      const adkPython = REPOS.find((r) => r.name === "adk-python");
      expect(adkPython).toBeDefined();
      expect(adkPython?.url).toContain("adk-python");
      expect(adkPython?.sparse).toBeNull();
    });

    it("should include adk-samples with sparse checkout", () => {
      const adkSamples = REPOS.find((r) => r.name === "adk-samples");
      expect(adkSamples).toBeDefined();
      expect(adkSamples?.url).toContain("adk-samples");
      expect(adkSamples?.sparse).toBe("python");
    });
  });

  describe("CONFIG", () => {
    it("should have a 24-hour cache TTL", () => {
      expect(CONFIG.cacheTtlMs).toBe(24 * 60 * 60 * 1000);
    });

    it("should have a 120-second git timeout", () => {
      expect(CONFIG.gitTimeoutMs).toBe(120_000);
    });
  });
});
