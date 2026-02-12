import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import { existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { type CacheManagerInterface, createCacheManager, type Logger } from "../src/testing";

describe("CacheManager", () => {
  let testCacheDir: string;
  let cache: CacheManagerInterface;

  const mockLogger: Logger = {
    debug: mock(() => Promise.resolve()),
    info: mock(() => Promise.resolve()),
    warn: mock(() => Promise.resolve()),
    error: mock(() => Promise.resolve()),
  };

  beforeEach(() => {
    testCacheDir = join(tmpdir(), `adk-docs-test-${Date.now()}`);
    cache = createCacheManager(mockLogger);
  });

  afterEach(() => {
    if (existsSync(testCacheDir)) {
      rmSync(testCacheDir, { recursive: true, force: true });
    }
  });

  describe("getRepoPath", () => {
    it("should return a path containing the repo name", () => {
      const path = cache.getRepoPath("adk-docs");
      expect(path).toContain("adk-docs");
    });

    it("should return different paths for different repos", () => {
      const path1 = cache.getRepoPath("adk-docs");
      const path2 = cache.getRepoPath("adk-python");
      expect(path1).not.toBe(path2);
    });
  });

  describe("getStatus", () => {
    it("should return status for all three repos", () => {
      const statuses = cache.getStatus();
      expect(statuses).toHaveLength(3);
      expect(statuses.map((s) => s.name)).toEqual(["adk-docs", "adk-python", "adk-samples"]);
    });

    it("should report missing repos correctly", () => {
      const statuses = cache.getStatus();
      for (const status of statuses) {
        if (!existsSync(status.path)) {
          expect(status.exists).toBe(false);
          expect(status.lastUpdated).toBeNull();
          expect(status.ageHours).toBeNull();
          expect(status.isStale).toBe(true);
        }
      }
    });
  });
});
