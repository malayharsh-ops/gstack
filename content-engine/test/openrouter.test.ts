import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { buildBody, callOpenRouter, loadMap, modelsInUse, parseStructured, roleModel, timing, type RoleMap } from "../scripts/lib/openrouter";
import { failNext, mockOpenRouter, seen } from "./fixtures/mock-openrouter";

const map: RoleMap = {
  base_url: "http://unused", provider: { data_collection: "deny" },
  tiers: { strong: { model: "a/strong", fallbacks: ["a/medium"] }, cheap: { model: "a/cheap" } },
  roles: { default: { tier: "strong", effort: "medium", max_tokens: 16000 }, writer: { tier: "strong", effort: "high", max_tokens: 64000 }, distributor: { tier: "cheap", effort: "low" }, auditor: { model: "b/other", fallbacks: ["a/strong", "b/other"] } },
};

describe("which model a role runs on", () => {
  test("a role takes its tier's model and fallbacks, and its own effort and length", () => {
    expect(roleModel("writer", map)).toEqual({ model: "a/strong", fallbacks: ["a/medium"], effort: "high", max_tokens: 64000 });
    expect(roleModel("distributor", map)).toEqual({ model: "a/cheap", fallbacks: [], effort: "low", max_tokens: 16000 });
  });
  test("an explicit model wins over the tier, a role not listed takes the default, and a model is never its own fallback", () => {
    expect(roleModel("auditor", map)).toMatchObject({ model: "b/other", fallbacks: ["a/strong"] });
    expect(roleModel("someone-new", map).model).toBe("a/strong");
  });
  test("a tier that does not exist is refused by name", () => {
    expect(() => roleModel("x", { ...map, roles: { ...map.roles, x: { tier: "gone" } } })).toThrow('names the tier "gone"');
  });
  test("the shipped map resolves for every agent file, and lists each model with its roles", () => {
    const shipped = loadMap(join(import.meta.dir, "..", "config", "models.openrouter.json"));
    for (const role of Object.keys(shipped.roles)) expect(roleModel(role, shipped).model).toContain("/");
    expect(Object.values(modelsInUse(shipped)).flat()).toContain("writer");
    expect(shipped.provider).toMatchObject({ data_collection: "deny" });
  });
});

describe("the request", () => {
  test("carries the role's model, its fallbacks, the provider policy and a usage request", () => {
    const b = buildBody({ agent: "writer", system: "S", prompt: "P" }, map);
    expect(b).toMatchObject({ model: "a/strong", models: ["a/strong", "a/medium"], max_tokens: 64000, reasoning: { effort: "high" }, provider: { data_collection: "deny" }, usage: { include: true } });
    expect(b["messages"]).toEqual([{ role: "system", content: "S" }, { role: "user", content: "P" }]);
    expect(b["plugins"]).toBeUndefined();
    expect(b["response_format"]).toBeUndefined();
  });
  test("web research asks for search and tells the model which domains are off limits", () => {
    const b = buildBody({ agent: "distributor", system: "S", prompt: "P", web: { max_results: 5, exclude_domains: ["blocked.example"] } }, map);
    expect(b["plugins"]).toEqual([{ id: "web", max_results: 5 }]);
    expect((b["messages"] as { content: string }[])[0]!.content).toContain("blocked.example");
    expect(b["models"]).toBeUndefined();
  });
  test("the map chooses the search engine and caps how many results a role may pull in", () => {
    const b = buildBody({ agent: "distributor", system: "S", prompt: "P", web: { max_results: 15 } }, { ...map, web: { engine: "exa", max_results: 8 } });
    expect(b["plugins"]).toEqual([{ id: "web", engine: "exa", max_results: 8 }]);
  });
  test("a structured call sends the schema", () => {
    const b = buildBody({ agent: "red-team", system: "S", prompt: "P", schema: z.object({ ok: z.boolean() }) }, map) as any;
    expect(b.response_format.json_schema).toMatchObject({ name: "red-team", strict: true });
    expect(b.response_format.json_schema.schema.properties.ok.type).toBe("boolean");
    expect(b.response_format.json_schema.schema.$schema).toBeUndefined();
  });
});

describe("reading a structured answer", () => {
  const S = z.object({ n: z.number() });
  test("plain JSON, a fenced block and JSON inside prose all read; the wrong shape does not", () => {
    expect(parseStructured('{"n":1}', S)).toEqual({ n: 1 });
    expect(parseStructured('Here it is:\n```json\n{"n":2}\n```', S)).toEqual({ n: 2 });
    expect(parseStructured('Sure. {"n":3} Done.', S)).toEqual({ n: 3 });
    expect(parseStructured('{"n":"x"}', S)).toBeNull();
    expect(parseStructured("no json", S)).toBeNull();
  });
});

describe("the call", () => {
  let server: ReturnType<typeof mockOpenRouter>;
  const dir = mkdtempSync(join(tmpdir(), "or-"));
  const mapFile = join(dir, "map.json");
  const env = () => ({ OPENROUTER_API_KEY: "test-key", OPENROUTER_BASE_URL: `http://127.0.0.1:${server.port}/api/v1`, CE_OPENROUTER_MAP: mapFile });
  beforeAll(() => {
    server = mockOpenRouter();
    writeFileSync(mapFile, JSON.stringify({ base_url: "http://unused", tiers: {}, roles: { default: { model: "mock/strategist", effort: "low", max_tokens: 100 } } }));
    process.env["CE_OPENROUTER_MAP"] = mapFile;
    timing.backoffMs = 1;
  });
  afterAll(() => { server.stop(true); delete process.env["CE_OPENROUTER_MAP"]; });

  test("sends the key as a bearer token, returns the text, and logs tokens and cost without the key", async () => {
    const log = join(dir, "usage.jsonl");
    const r = await callOpenRouter({ agent: "strategist", system: "S", prompt: "P", usageLog: log }, env());
    expect(r.text).toContain("# Brief");
    expect(seen.at(-1)).toMatchObject({ role: "strategist", auth: "Bearer test-key" });
    const line = readFileSync(log, "utf8");
    expect(JSON.parse(line)).toMatchObject({ role: "strategist", model: "mock/strategist", est_usd: 0.0123, backend: "openrouter" });
    expect(line).not.toContain("test-key");
  });
  test("a busy answer is tried again; a refused key is not", async () => {
    failNext.times = 2; failNext.status = 429;
    expect((await callOpenRouter({ agent: "strategist", system: "S", prompt: "P" }, env())).text).toContain("# Brief");
    failNext.times = 1; failNext.status = 401;
    await expect(callOpenRouter({ agent: "strategist", system: "S", prompt: "P" }, env())).rejects.toThrow("OpenRouter answered 401");
    expect(failNext.times).toBe(0);
  });
  test("no key is a plain message, not a request", async () => {
    await expect(callOpenRouter({ agent: "strategist", system: "S", prompt: "P" }, { ...env(), OPENROUTER_API_KEY: "" })).rejects.toThrow("OPENROUTER_API_KEY is not set");
  });
});
