// Tests for the Claude app: Lovable's own unit tests (src/lib/*.test.ts) plus the Claude runtime shims.
import { defineConfig, mergeConfig } from "vitest/config";
import base from "./vite.claude.config";

export default mergeConfig(base, defineConfig({
  test: { environment: "jsdom", globals: true, include: ["src/**/*.test.{ts,tsx}"], testTimeout: 20000 },
}));
