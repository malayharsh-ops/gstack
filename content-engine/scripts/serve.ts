#!/usr/bin/env bun
// The engine as a small HTTP service, so a workflow tool (the n8n workflows in n8n/) can drive a piece
// stage by stage. The service owns everything that must not drift: the prompts in agents/, the role
// map, the automatic checks, the scoring and the competitor firewall. The caller owns the order of
// work, the waiting, the approvals and the notices.
//
//   CE_SERVICE_TOKEN=<long random string> CE_BACKEND=openrouter OPENROUTER_API_KEY=... bun scripts/serve.ts
//
// Every route but /health needs "Authorization: Bearer <CE_SERVICE_TOKEN>". Keys stay in the environment.
import { timingSafeEqual, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, normalize, sep } from "node:path";
import { z } from "zod";
import { ROOT, formatFor } from "./lib/config";
import { lint } from "./lint";
import { recordVerdict } from "./calibrate";
import { refresh } from "./refresh";
import { loadMap, modelsInUse, roleModel, useOpenRouter } from "./lib/openrouter";

const RUNS = process.env["CE_RUNS_DIR"] || join(ROOT, "runs");
const TOKEN = process.env["CE_SERVICE_TOKEN"] ?? "";
const PORT = Number(process.env["PORT"] || 8787);
const MAX_BODY = 1024 * 1024;

const Person = z.object({ name: z.string().min(1), jobTitle: z.string().optional(), credentials: z.array(z.string()).optional(), sameAs: z.array(z.string()).optional(), url: z.string().optional() });
export const NewRun = z.object({
  topic: z.string().trim().min(3).max(300),
  format: z.string().default("blog:seo"),
  keyword: z.string().trim().max(200).optional(),
  persona: z.enum(["beginner", "practitioner", "executive"]).default("practitioner"),
  persona_name: z.string().max(120).optional(),
  product_codes: z.array(z.string().max(40)).max(8).optional(),
  secondary: z.array(z.string().max(120)).max(12).optional(),
  sme: z.string().max(60_000).optional(),
  product: z.string().max(60_000).optional(),
  author: Person.optional(), reviewer: Person.optional(),
  url: z.string().url().optional(),
  today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});
const Verdict = z.object({ accepted: z.boolean(), editor: z.string().max(120).optional(), notes: z.string().max(4000).optional() });
const LintBody = z.object({ markdown: z.string().min(1), format: z.string().default("blog:seo"), keyword: z.string().optional(), secondary: z.array(z.string()).optional(), persona: z.enum(["beginner", "practitioner", "executive"]).default("practitioner"), mode: z.enum(["draft", "final"]).default("final"), today: z.string().optional() });

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
const fail = (status: number, error: string, extra: Record<string, unknown> = {}) => json({ error, ...extra }, status);

export function authorized(header: string | null, token = TOKEN): boolean {
  const given = Buffer.from((header ?? "").replace(/^Bearer\s+/i, ""));
  const want = Buffer.from(token);
  return want.length > 0 && given.length === want.length && timingSafeEqual(given, want);
}

/** A run id is a folder name and nothing else. */
export const runDir = (id: string, runs = RUNS): string | null => (/^[a-z0-9][a-z0-9-]{2,90}$/.test(id) && existsSync(join(runs, id, "manifest.json")) ? join(runs, id) : null);

/** A file inside a run folder, or null when the path would leave it. */
export function fileIn(dir: string, rel: string): string | null {
  const full = normalize(join(dir, rel));
  return full.startsWith(dir + sep) && existsSync(full) && statSync(full).isFile() ? full : null;
}

const walk = (dir: string, base = ""): string[] => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name), `${base}${e.name}/`) : [`${base}${e.name}`])) : []);

export function runState(dir: string) {
  const m = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"));
  const usageFile = join(dir, "usage.jsonl");
  const usage = existsSync(usageFile) ? readFileSync(usageFile, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
  const byRole: Record<string, { calls: number; usd: number; model: string }> = {};
  for (const u of usage) { const r = (byRole[u.role ?? u.stage] ??= { calls: 0, usd: 0, model: u.model }); r.calls++; r.usd = Number((r.usd + (u.est_usd ?? 0)).toFixed(4)); r.model = u.model; }
  const last = m.passes?.at(-1);
  return {
    id: m.id, topic: m.topic, format: m.format, status: m.status, finished: Boolean(m.finished), last_stage: m.last_stage ?? null, error: m.error ?? null,
    stages: Object.fromEntries(Object.entries(m.stages ?? {}).map(([k, v]: [string, any]) => [k, { status: v.status, note: v.note ?? "" }])),
    passes: m.passes ?? [], score: last?.total ?? null,
    cost_usd: Number(usage.reduce((a: number, u: any) => a + (u.est_usd ?? 0), 0).toFixed(4)), calls: usage.length, by_role: byRole,
    files: walk(join(dir, "final")).map((f) => `final/${f}`),
  };
}

/** Runs working on a stage right now, and how the last stage of each run ended when it ended badly. */
const busy = new Set<string>();
const lastFault = new Map<string, string>();

/**
 * Starts one stage of a run in its own process and returns at once. A stage can take minutes, so the
 * caller asks for the run's state until `working` is false. A crash or a slow model call never takes
 * the service down, and no request is held open.
 */
function startStep(id: string, args: string[]): void {
  busy.add(id);
  lastFault.delete(id);
  const p = Bun.spawn(["bun", join(ROOT, "scripts", "run.ts"), ...args, "--step"], { cwd: ROOT, env: { ...process.env, CE_RUNS_DIR: RUNS }, stdout: "pipe", stderr: "pipe" });
  void Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited])
    .then(([out, err, code]) => { if (code !== 0 && code !== 3) lastFault.set(id, `${out}\n${err}`.trim().split("\n").slice(-6).join("\n")); })
    .catch((e) => lastFault.set(id, (e as Error).message))
    .finally(() => busy.delete(id));
}
const view = (id: string, dir: string) => ({ ...runState(dir), working: busy.has(id), ...(lastFault.has(id) ? { detail: lastFault.get(id) } : {}) });

async function body<T extends z.ZodType>(req: Request, schema: T): Promise<z.infer<T> | Response> {
  const raw = await req.text();
  if (raw.length > MAX_BODY) return fail(413, "The request is larger than 1 MB.");
  let data: unknown;
  try { data = JSON.parse(raw || "{}"); } catch { return fail(400, "The request body is not JSON."); }
  const r = schema.safeParse(data);
  return r.success ? r.data : fail(400, "The request does not fit.", { issues: r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) });
}

export async function handle(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  if (path === "/health") return json({ ok: true, backend: process.env["CE_BACKEND"] ?? "default" });
  if (!authorized(req.headers.get("authorization"))) return fail(401, "Send the service token as a Bearer token.");

  if (path === "/models" && req.method === "GET") {
    const map = loadMap();
    return json({ backend_is_openrouter: useOpenRouter(), roles: Object.fromEntries(Object.keys(map.roles).map((r) => [r, roleModel(r, map)])), provider: map.provider ?? null });
  }
  if (path === "/models/check" && req.method === "GET") {
    const map = loadMap();
    const inUse = modelsInUse(map);
    const base = (process.env["OPENROUTER_BASE_URL"] || map.base_url).replace(/\/$/, "");
    try {
      const res = await fetch(`${base}/models`, { signal: AbortSignal.timeout(20_000) });
      if (!res.ok) return fail(502, `The model list answered ${res.status}.`);
      const known = new Set(((await res.json()) as { data: { id: string }[] }).data.map((d) => d.id));
      const unknown = Object.entries(inUse).filter(([id]) => !known.has(id)).map(([id, roles]) => ({ id, roles }));
      return json({ ok: unknown.length === 0, checked: Object.keys(inUse).length, unknown });
    } catch (e) { return fail(502, `The model list could not be read: ${(e as Error).message}`); }
  }
  if (path === "/lint" && req.method === "POST") {
    const b = await body(req, LintBody);
    if (b instanceof Response) return b;
    try { formatFor(b.format); } catch { return fail(400, `Unknown format ${b.format}.`); }
    return json(lint(b.markdown, { format: b.format, keyword: b.keyword, secondary: b.secondary ?? [], persona: b.persona, mode: b.mode, today: b.today ?? new Date().toISOString().slice(0, 10) }));
  }
  if (path === "/feeds/refresh" && req.method === "POST") {
    const r = await refresh({ today: new Date().toISOString().slice(0, 10) });
    return json({ summary: r.summary });
  }
  if (path === "/runs" && req.method === "POST") {
    const b = await body(req, NewRun);
    if (b instanceof Response) return b;
    try { formatFor(b.format); } catch { return fail(400, `Unknown format ${b.format}.`); }
    const today = b.today ?? new Date().toISOString().slice(0, 10);
    // The runner keeps at most 60 characters of an id, so the topic part is cut to leave room for the date and the suffix.
    const id = `${today}-${slug(b.topic).slice(0, 40).replace(/-$/, "")}-${randomBytes(3).toString("hex")}`;
    const inbox = join(RUNS, ".inbox", id);
    mkdirSync(inbox, { recursive: true });
    const put = (name: string, text: string) => { const f = join(inbox, name); writeFileSync(f, text); return f; };
    const args = ["create", "--id", id, "--topic", b.topic, "--format", b.format, "--persona", b.persona, "--today", today];
    if (b.keyword) args.push("--keyword", b.keyword);
    if (b.persona_name) args.push("--persona-name", b.persona_name);
    if (b.product_codes?.length) args.push("--product-code", b.product_codes.join(","));
    if (b.secondary?.length) args.push("--secondary", b.secondary.join(","));
    if (b.url) args.push("--url", b.url);
    if (b.sme) args.push("--sme", put("sme.md", b.sme));
    if (b.product) args.push("--product", put("product.md", b.product));
    if (b.author) args.push("--author", put("author.json", JSON.stringify(b.author)));
    if (b.reviewer) args.push("--reviewer", put("reviewer.json", JSON.stringify(b.reviewer)));
    startStep(id, args);
    // The run folder appears as soon as the process has read its inputs.
    for (let i = 0; i < 100 && !runDir(id) && busy.has(id); i++) await new Promise((r) => setTimeout(r, 100));
    const dir = runDir(id);
    if (!dir) return fail(500, "The run could not be created.", { detail: lastFault.get(id) ?? "" });
    return json(view(id, dir), 201);
  }

  const m = path.match(/^\/runs\/([^/]+)(?:\/(advance|verdict|file))?$/);
  if (m) {
    const dir = runDir(m[1]!);
    if (!dir) return fail(404, "No such run.");
    const id = m[1]!;
    if (!m[2] && req.method === "GET") return json(view(id, dir));
    if (m[2] === "advance" && req.method === "POST") {
      if (busy.has(id)) return json(view(id, dir), 202);
      if (runState(dir).finished) return json(view(id, dir));
      startStep(id, ["resume", dir]);
      return json(view(id, dir), 202);
    }
    if (m[2] === "verdict" && req.method === "POST") {
      const b = await body(req, Verdict);
      if (b instanceof Response) return b;
      recordVerdict(dir, { accepted: b.accepted, ...(b.editor ? { editor: b.editor } : {}), ...(b.notes ? { notes: b.notes } : {}), date: new Date().toISOString().slice(0, 10) });
      return json({ ok: true });
    }
    if (m[2] === "file" && req.method === "GET") {
      const f = fileIn(dir, url.searchParams.get("path") ?? "");
      if (!f) return fail(404, "No such file in this run.");
      const type = f.endsWith(".json") ? "application/json" : f.endsWith(".html") ? "text/html; charset=utf-8" : f.endsWith(".svg") ? "image/svg+xml" : f.endsWith(".png") ? "image/png" : f.endsWith(".webp") ? "image/webp" : f.endsWith(".pdf") ? "application/pdf" : "text/plain; charset=utf-8";
      return new Response(Bun.file(f), { headers: { "Content-Type": type, "Content-Disposition": "attachment", "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store" } });
    }
  }
  return fail(404, "No such route.");
}

if (import.meta.main) {
  if (TOKEN.length < 24) { console.error("Set CE_SERVICE_TOKEN to a random string of at least 24 characters."); process.exit(1); }
  mkdirSync(RUNS, { recursive: true });
  Bun.serve({ port: PORT, hostname: process.env["HOST"] || "0.0.0.0", fetch: (req) => handle(req).catch((e) => fail(500, (e as Error).message)) });
  console.log(`Content engine service on port ${PORT}. Backend: ${process.env["CE_BACKEND"] ?? "default"}. Runs in ${RUNS}.`);
}
