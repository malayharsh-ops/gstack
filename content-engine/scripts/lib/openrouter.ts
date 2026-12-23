// Runs an engine stage through OpenRouter, so each role can be given its own model (and fallbacks) from
// any provider. Same prompts as every other backend: the agent file, the shared context, the run's
// documents and the task. Chosen with CE_BACKEND=openrouter; the key is read from OPENROUTER_API_KEY
// and is never written to a log or a run folder.
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { ROOT } from "./config";

export interface RoleModel { model: string; fallbacks: string[]; effort: string; max_tokens: number; temperature?: number }
interface RoleEntry { tier?: string; model?: string; fallbacks?: string[]; effort?: string; max_tokens?: number; temperature?: number }
export interface RoleMap {
  base_url: string; app?: { title?: string; referer?: string }; provider?: Record<string, unknown>;
  /** How web research is done. "exa" returns short snippets; "native" lets the model browse whole pages, which a real run measured at over a million input tokens for one research stage. */
  web?: { engine?: "exa" | "native"; max_results?: number };
  tiers: Record<string, { model: string; fallbacks?: string[] }>; roles: Record<string, RoleEntry>;
}

export const useOpenRouter = (env = process.env) => env["CE_BACKEND"] === "openrouter";
export const mapPath = (env = process.env) => env["CE_OPENROUTER_MAP"] || join(ROOT, "config", "models.openrouter.json");

export function loadMap(path = mapPath()): RoleMap {
  if (!existsSync(path)) throw new Error(`No role map at ${path}`);
  const m = JSON.parse(readFileSync(path, "utf8")) as RoleMap;
  if (!m.roles?.["default"]) throw new Error("The role map needs a `default` role");
  return m;
}

/** The model a role runs on: its own entry over the default, a named tier filled in, an explicit model over the tier. */
export function roleModel(role: string, map: RoleMap = loadMap()): RoleModel {
  const e: RoleEntry = { ...map.roles["default"], ...map.roles[role] };
  const tier = e.tier ? map.tiers[e.tier] : undefined;
  if (e.tier && !tier) throw new Error(`Role ${role} names the tier "${e.tier}", which the role map does not define`);
  const model = map.roles[role]?.model ?? tier?.model ?? e.model;
  if (!model) throw new Error(`Role ${role} has no model`);
  const fallbacks = (map.roles[role]?.fallbacks ?? tier?.fallbacks ?? e.fallbacks ?? []).filter((f) => f !== model);
  return { model, fallbacks, effort: e.effort ?? "medium", max_tokens: e.max_tokens ?? 16000, ...(e.temperature === undefined ? {} : { temperature: e.temperature }) };
}

/** Every model id the map can send a request to, with the roles that use it. */
export function modelsInUse(map: RoleMap = loadMap()): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const role of Object.keys(map.roles)) {
    const r = roleModel(role, map);
    for (const id of [r.model, ...r.fallbacks]) (out[id] ??= []).push(role);
  }
  return out;
}

export interface OrCall {
  agent: string; system: string; prompt: string; schema?: z.ZodType;
  web?: { max_results: number; exclude_domains?: string[] }; usageLog?: string; stageLabel?: string;
}
export interface OrResult { text: string; model: string; usage: { input: number; output: number; cost: number | null } }

const EFFORT: Record<string, string> = { low: "low", medium: "medium", high: "high", xhigh: "high", max: "high" };

/** The request body, kept apart from the sending so it can be tested without a network. */
export function buildBody(c: OrCall, map: RoleMap = loadMap()): Record<string, unknown> {
  const r = roleModel(c.agent, map);
  const system = c.web?.exclude_domains?.length ? `${c.system}\n\nWeb research: never open, quote or cite these domains: ${c.web.exclude_domains.join(", ")}.` : c.system;
  const body: Record<string, unknown> = {
    model: r.model,
    messages: [{ role: "system", content: system }, { role: "user", content: c.prompt }],
    max_tokens: r.max_tokens,
    reasoning: { effort: EFFORT[r.effort] ?? "medium" },
    usage: { include: true },
  };
  if (r.fallbacks.length) body["models"] = [r.model, ...r.fallbacks];
  if (r.temperature !== undefined) body["temperature"] = r.temperature;
  if (map.provider) body["provider"] = map.provider;
  if (c.web) body["plugins"] = [{ id: "web", ...(map.web?.engine ? { engine: map.web.engine } : {}), max_results: Math.min(c.web.max_results, map.web?.max_results ?? c.web.max_results) }];
  if (c.schema) {
    const { $schema: _draft, ...schema } = z.toJSONSchema(c.schema) as Record<string, unknown>;
    body["response_format"] = { type: "json_schema", json_schema: { name: c.agent.replace(/[^a-zA-Z0-9_-]/g, "_"), strict: true, schema } };
  }
  return body;
}

export class OpenRouterError extends Error {
  constructor(public agent: string, public status: number, detail: string) { super(`${agent}: OpenRouter answered ${status}. ${detail}`.trim()); }
}

const RETRY = new Set([408, 429, 500, 502, 503, 504, 524, 529]);
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const timing = { backoffMs: 2000, attempts: 4, timeoutMs: 15 * 60_000 };

export async function callOpenRouter(c: OrCall, env = process.env): Promise<OrResult> {
  const key = env["OPENROUTER_API_KEY"];
  if (!key) throw new Error("OPENROUTER_API_KEY is not set. Put the key in the service's environment, never in a file in the repository.");
  const map = loadMap();
  const base = (env["OPENROUTER_BASE_URL"] || map.base_url).replace(/\/$/, "");
  const headers: Record<string, string> = { Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
  if (map.app?.title) headers["X-Title"] = map.app.title;
  if (map.app?.referer) headers["HTTP-Referer"] = map.app.referer;
  const body = JSON.stringify(buildBody(c, map));
  let last = "";
  for (let attempt = 1; attempt <= timing.attempts; attempt++) {
    let res: Response;
    try { res = await fetch(`${base}/chat/completions`, { method: "POST", headers, body, signal: AbortSignal.timeout(timing.timeoutMs) }); }
    catch (e) { last = (e as Error).message; if (attempt < timing.attempts) { await wait(timing.backoffMs * attempt); continue; } throw new OpenRouterError(c.agent, 0, `No answer: ${last}`); }
    const raw = await res.text();
    let data: any = null;
    try { data = JSON.parse(raw); } catch { /* a gateway page, handled below */ }
    const err = data?.error ?? data?.choices?.[0]?.error;
    const status = res.ok && err ? Number(err.code) || 502 : res.status;
    if (!res.ok || err) {
      last = String(err?.message ?? raw.slice(0, 300));
      if (RETRY.has(status) && attempt < timing.attempts) { await wait(timing.backoffMs * attempt); continue; }
      throw new OpenRouterError(c.agent, status, last);
    }
    const choice = data?.choices?.[0];
    const text = typeof choice?.message?.content === "string" ? choice.message.content : Array.isArray(choice?.message?.content) ? choice.message.content.map((p: any) => p?.text ?? "").join("") : "";
    if (choice?.finish_reason === "length") throw new Error(`${c.agent}: hit max_tokens; raise it for this role in config/models.openrouter.json`);
    if (choice?.finish_reason === "content_filter" || (!text && choice?.message?.refusal)) throw new OpenRouterError(c.agent, 200, `The model declined: ${choice?.message?.refusal ?? "content filter"}`);
    if (!text) { last = "empty answer"; if (attempt < timing.attempts) { await wait(timing.backoffMs * attempt); continue; } throw new OpenRouterError(c.agent, 200, "The model returned no text."); }
    const u = data.usage ?? {};
    const usage = { input: Number(u.prompt_tokens ?? 0), output: Number(u.completion_tokens ?? 0), cost: typeof u.cost === "number" ? u.cost : null };
    if (c.usageLog) appendFileSync(c.usageLog, JSON.stringify({
      at: new Date().toISOString(), stage: c.stageLabel ?? c.agent, role: c.agent, model: String(data.model ?? ""), asked: roleModel(c.agent, map).model,
      input: usage.input, output: usage.output, cache_read: Number(u.prompt_tokens_details?.cached_tokens ?? 0), cache_write: 0, web_searches: c.web ? 1 : 0, batch: false,
      est_usd: Number((usage.cost ?? 0).toFixed(4)), backend: "openrouter",
    }) + "\n");
    return { text, model: String(data.model ?? ""), usage };
  }
  throw new OpenRouterError(c.agent, 0, last);
}

/** A structured answer: the model's JSON, with a fenced block or stray prose around it tolerated. */
export function parseStructured<T extends z.ZodType>(text: string, schema: T): z.infer<T> | null {
  const fenced = [...text.matchAll(/```(?:json)?\s*([\s\S]*?)```/g)].at(-1)?.[1];
  const braces = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  for (const candidate of [text, fenced, braces]) {
    if (!candidate) continue;
    try { const r = schema.safeParse(JSON.parse(candidate.trim())); if (r.success) return r.data; } catch { /* try the next form */ }
  }
  return null;
}
