import { describe, expect, test } from "bun:test";
import { z } from "zod";
import { cliArgs, useCli } from "../scripts/lib/claude-cli";

describe("Claude Code backend", () => {
  test("is the default when no API key is set", () => {
    expect(useCli({})).toBe(true);
    expect(useCli({ ANTHROPIC_API_KEY: "x" })).toBe(false);
    expect(useCli({ ANTHROPIC_API_KEY: "x", CE_BACKEND: "cli" })).toBe(true);
    expect(useCli({ CE_BACKEND: "api" })).toBe(false);
  });
  test("keeps the stage model and effort, and gives tools only to web stages", () => {
    const base = { agent: "writer", model: "claude-opus-5-5", effort: "high", system: "S", prompt: "P" };
    const a = cliArgs(base);
    expect(a).toContain("claude-opus-5-5");
    expect(a[a.indexOf("--effort") + 1]).toBe("high");
    expect(a[a.indexOf("--tools") + 1]).toBe("");
    const w = cliArgs({ ...base, web: true });
    expect(w[w.indexOf("--tools") + 1]).toBe("WebSearch,WebFetch");
  });
  test("a search-only stage gets the search tool and nothing else", () => {
    const a = cliArgs({ agent: "source-scout", model: "m", effort: "low", system: "S", prompt: "P", web: "search" });
    expect(a[a.indexOf("--tools") + 1]).toBe("WebSearch");
    expect(a[a.indexOf("--allowedTools") + 1]).toBe("WebSearch");
  });
  test("passes a JSON schema for structured stages", () => {
    const a = cliArgs({ agent: "guardian", model: "m", effort: "low", system: "S", prompt: "P", schema: z.object({ score: z.number() }) });
    const sent = JSON.parse(a[a.indexOf("--json-schema") + 1]!);
    expect(sent.properties.score.type).toBe("number");
    // The CLI refuses a schema that names its draft.
    expect(sent.$schema).toBeUndefined();
  });
});
