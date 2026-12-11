// Token measurement runs (not part of `bun run test`): the real pipeline code, with Claude reached
// through the Claude Code CLI so each request's token usage is recorded. See measure/README.md.
import { defineConfig, mergeConfig } from "vitest/config";
import base from "./vite.claude.config";

export default mergeConfig(base, defineConfig({
  test: { environment: "jsdom", globals: true, include: ["measure/**/*.measure.ts"], testTimeout: 3 * 3600_000, hookTimeout: 600_000, fileParallelism: false },
}));
