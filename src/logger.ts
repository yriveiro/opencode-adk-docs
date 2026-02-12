import type { LogLevel } from "./types";

export interface Logger {
  debug: (msg: string) => Promise<unknown>;
  info: (msg: string) => Promise<unknown>;
  warn: (msg: string) => Promise<unknown>;
  error: (msg: string) => Promise<unknown>;
}

interface LoggingContext {
  client: {
    app: {
      log: (params: {
        body: { service: string; level: LogLevel; message: string };
      }) => Promise<unknown>;
    };
  };
}

export function createLogger(ctx: LoggingContext): Logger {
  const log = (level: LogLevel) => (msg: string) =>
    ctx.client.app.log({
      body: { service: "adk-docs", level, message: msg },
    });

  return {
    debug: log("debug"),
    info: log("info"),
    warn: log("warn"),
    error: log("error"),
  };
}
