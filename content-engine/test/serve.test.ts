import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mockOpenRouter, seen } from "./fixtures/mock-openrouter";

// The service reads its settings when it is loaded, so they are set first and the module is loaded after.
const dir = mkdtempSync(join(tmpdir(), "serve-"));
const TOKEN = "test-token-of-sufficient-length-0001";
let server: ReturnType<typeof mockOpenRouter>;
let svc: typeof import("../scripts/serve");
const call = (path: string, init: RequestInit & { token?: string } = {}) =>
  svc.handle(new Request(`http://svc${path}`, { ...init, headers: { "Content-Type": "application/json", Authorization: `Bearer ${init.token ?? TOKEN}` } }));

beforeAll(async () => {
  server = mockOpenRouter();
  const agents = readdirSync(join(import.meta.dir, "..", "agents")).map((f) => f.replace(/\.md$/, ""));
  const map = { base_url: "http://unused", tiers: {}, roles: Object.fromEntries([["default", { model: "mock/default", effort: "low", max_tokens: 8000 }], ...agents.map((a) => [a, { model: `mock/${a}`, fallbacks: ["mock/default"] }])]) };
  writeFileSync(join(dir, "map.json"), JSON.stringify(map));
  Object.assign(process.env, {
    CE_SERVICE_TOKEN: TOKEN, CE_RUNS_DIR: join(dir, "runs"), CE_BACKEND: "openrouter", CE_NO_REFRESH: "1", CE_OPENROUTER_MAP: join(dir, "map.json"),
    OPENROUTER_API_KEY: "test-key", OPENROUTER_BASE_URL: `http://127.0.0.1:${server.port}/api/v1`,
  });
  svc = await import("../scripts/serve");
});
afterAll(() => { server.stop(true); for (const k of ["CE_SERVICE_TOKEN", "CE_RUNS_DIR", "CE_BACKEND", "CE_NO_REFRESH", "CE_OPENROUTER_MAP", "OPENROUTER_API_KEY", "OPENROUTER_BASE_URL"]) delete process.env[k]; });

describe("who may call", () => {
  test("health is open; everything else needs the token", async () => {
    expect((await svc.handle(new Request("http://svc/health"))).status).toBe(200);
    expect((await call("/models", { token: "wrong-token-of-sufficient-length-001" })).status).toBe(401);
    expect((await svc.handle(new Request("http://svc/runs", { method: "POST", body: "{}" }))).status).toBe(401);
    expect(svc.authorized("Bearer ", "")).toBe(false);
  });
  test("a run id cannot name another folder, and a file path cannot leave the run", async () => {
    expect((await call("/runs/..%2F..%2Fetc")).status).toBe(404);
    expect(svc.runDir("../x", dir)).toBeNull();
    expect(svc.fileIn(dir, "../../etc/passwd")).toBeNull();
    expect(svc.fileIn(dir, "map.json")).toBe(join(dir, "map.json"));
  });
});

describe("what it answers", () => {
  test("the role map, without any key", async () => {
    const r = await (await call("/models")).json() as any;
    expect(r.backend_is_openrouter).toBe(true);
    expect(r.roles.writer).toMatchObject({ model: "mock/writer", fallbacks: ["mock/default"] });
    expect(JSON.stringify(r)).not.toContain("test-key");
  });
  test("the model check names ids the live list does not hold", async () => {
    const r = await (await call("/models/check")).json() as any;
    expect(r.ok).toBe(false);
    expect(r.unknown.map((u: any) => u.id)).toContain("mock/red-team");
    expect(r.unknown.map((u: any) => u.id)).not.toContain("mock/writer");
  });
  test("the automatic checks on any text", async () => {
    const md = readFileSync(join(import.meta.dir, "fixtures", "weak.md"), "utf8");
    const r = await (await call("/lint", { method: "POST", body: JSON.stringify({ markdown: md, keyword: "kerberoasting detection" }) })).json() as any;
    expect(r.checks.length).toBeGreaterThan(10);
    expect(r.checks.some((c: any) => !c.pass)).toBe(true);
  });
  test("a long topic still makes a run the service can find", async () => {
    const r = await call("/runs", { method: "POST", body: JSON.stringify({ topic: "How to detect Kerberoasting in Active Directory before the attacker cracks a ticket", today: "2026-12-10" }) });
    expect(r.status).toBe(201);
    const id = ((await r.json()) as any).id as string;
    expect(id.length).toBeLessThanOrEqual(60);
    for (let i = 0; i < 100 && ((await (await call(`/runs/${id}`)).json()) as any).working; i++) await new Promise((x) => setTimeout(x, 100));
  });
  test("a request that does not fit is refused with the reason", async () => {
    const r = await call("/runs", { method: "POST", body: JSON.stringify({ topic: "x" }) });
    expect(r.status).toBe(400);
    expect(((await r.json()) as any).issues[0]).toContain("topic");
    expect((await call("/runs", { method: "POST", body: JSON.stringify({ topic: "A real topic", format: "nope" }) })).status).toBe(400);
  });
});

describe("a piece, stage by stage", () => {
  test("is created, advanced one stage at a time to the end, costed by role, and takes a verdict", async () => {
    const made = await call("/runs", { method: "POST", body: JSON.stringify({ topic: "Kerberoasting detection", keyword: "kerberoasting detection", today: "2026-12-10" }) });
    expect(made.status).toBe(201);
    let s = await made.json() as any;
    const id = s.id as string;
    expect(id).toMatch(/^2026-12-10-kerberoasting-detection-[0-9a-f]{6}$/);
    const order: string[] = [];
    for (let i = 0; i < 400 && !s.finished; i++) {
      if (s.working) { await new Promise((r) => setTimeout(r, 150)); s = await (await call(`/runs/${id}`)).json(); continue; }
      expect(s.error).toBeNull();
      if (s.last_stage && order.at(-1) !== s.last_stage) order.push(s.last_stage);
      const a = await call(`/runs/${id}/advance`, { method: "POST" });
      expect([200, 202]).toContain(a.status);
      s = await a.json();
    }
    expect(s.finished).toBe(true);
    expect(["publish_ready", "needs_human", "needs_revision"]).toContain(s.status);
    // One stage for each call, in the engine's order.
    expect(order.slice(0, 5)).toEqual(["knowledge", "keywords", "brief", "research", "draft-p1"]);
    expect(order).toContain("review-p1");
    expect(order).toContain("package");
    expect(s.files).toContain("final/article.md");
    expect(s.score).toBeGreaterThan(0);
    // Each role was sent to its own model, with its fallback, and research asked for the web.
    const roles = new Set(seen.map((x) => x.role));
    for (const r of ["keyword-researcher", "strategist", "researcher", "writer", "guardian", "search-reviewer", "auditor", "red-team"]) expect(roles.has(r)).toBe(true);
    expect(seen.find((x) => x.role === "researcher")).toMatchObject({ web: true, models: ["mock/researcher", "mock/default"] });
    expect(seen.find((x) => x.role === "writer")!.web).toBe(false);
    expect(s.by_role.writer.model).toBe("mock/writer");
    expect(s.cost_usd).toBeGreaterThan(0);
    // Calling again after the end changes nothing.
    expect((await call(`/runs/${id}/advance`, { method: "POST" })).status).toBe(200);
    const file = await call(`/runs/${id}/file?path=final/article.md`);
    expect(file.status).toBe(200);
    expect(await file.text()).toContain("Kerberoasting");
    expect((await call(`/runs/${id}/file?path=../../map.json`)).status).toBe(404);
    expect((await call(`/runs/${id}/verdict`, { method: "POST", body: JSON.stringify({ accepted: true, editor: "Editor" }) })).status).toBe(200);
    expect(existsSync(join(dir, "runs", id, "verdict.json"))).toBe(true);
  }, 120_000);
});
