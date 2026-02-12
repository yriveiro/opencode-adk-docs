import type { Plugin } from "@opencode-ai/plugin";
import { createCacheManager } from "./cache";
import { createLogger } from "./logger";
import { createTools } from "./tools";

const AdkDocsPlugin: Plugin = async (ctx) => {
  const log = createLogger(ctx);
  const cache = createCacheManager(log);

  return {
    tool: createTools(cache, ctx.$),
  };
};

export default AdkDocsPlugin;
