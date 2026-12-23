// Claude API layer for the headless runner.
// - One model (Claude Opus 5.5) tuned per stage with effort; swap per stage in config/models.json.
// - Prompt caching: a frozen shared context (brand, style guide, format, rubric, engine notes) sits first
//   in `system` with a 1h cache; per-run documents (draft, dossier) are cached in the first user block
//   so the four reviewers hit the cache after the first one.
// - Server-side refusal fallbacks are on: cybersecurity topics can trip the `cyber` classifier.
// - Structured outputs via betaZodOutputFormat; web search via web_search_20260318 with pause_turn handling.
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { ROOT } from "./config";
import { loadCompetitors } from "../competitors";
import { runCli, useCli as cliWanted } from "./claude-cli";
import { callOpenRouter, parseStructured, useOpenRouter } from "./openrouter";

// One backend per process: OpenRouter when asked for, else the Claude Code login, else the Claude API.
const useCli = () => !useOpenRouter() && cliWanted();

const competitorDomains = () => [...new Set(loadCompetitors().domains.map((d) => d.d))];

export type Effort = "low" | "medium" | "high" | "xhigh" | "max";
interface StageModel { model: string; effort: Effort; max_tokens: number }

const DEFAULT_MODELS: Record<string, StageModel> = {
  default: { model: "claude-opus-5-5", effort: "medium", max_tokens: 16000 },
  "keyword-researcher": { model: "claude-opus-5-5", effort: "low", max_tokens: 16000 },
  strategist: { model: "claude-opus-5-5", effort: "medium", max_tokens: 16000 },
  researcher: { model: "claude-opus-5-5", effort: "medium", max_tokens: 16000 },
  writer: { model: "claude-opus-5-5", effort: "high", max_tokens: 64000 },
  "plain-language-editor": { model: "claude-opus-5-5", effort: "low", max_tokens: 16000 },
  guardian: { model: "claude-opus-5-5", effort: "medium", max_tokens: 16000 },
  "search-reviewer": { model: "claude-opus-5-5", effort: "medium", max_tokens: 16000 },
  auditor: { model: "claude-opus-5-5", effort: "medium", max_tokens: 16000 },
  "red-team": { model: "claude-opus-5-5", effort: "medium", max_tokens: 16000 },
  "visual-director": { model: "claude-opus-5-5", effort: "low", max_tokens: 16000 },
  "repo-builder": { model: "claude-opus-5-5", effort: "medium", max_tokens: 64000 },
  distributor: { model: "claude-opus-5-5", effort: "low", max_tokens: 16000 },
  "feedback-loop": { model: "claude-opus-5-5", effort: "low", max_tokens: 16000 },
  "search-watcher": { model: "claude-opus-5-5", effort: "low", max_tokens: 16000 },
  humanizer: { model: "claude-opus-5-5", effort: "medium", max_tokens: 64000 }, // returns the whole article
  "feed-scout": { model: "claude-sonnet-5-5", effort: "low", max_tokens: 16000 },
  // Research for one piece (scripts/app-piece-research.ts): finding pages and copying passages is clerical work,
  // and a script checks every passage against the page, so the cheaper model at low effort is enough.
  "source-scout": { model: "claude-sonnet-5-5", effort: "low", max_tokens: 8000 },
  "passage-clerk": { model: "claude-sonnet-5-5", effort: "low", max_tokens: 8000 },
};

export function stageModel(agent: string): StageModel {
  const f = join(ROOT, "config", "models.json");
  const custom = existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : {};
  return { ...DEFAULT_MODELS.default, ...DEFAULT_MODELS[agent], ...custom.default, ...custom[agent] };
}

// $ per million tokens: [input, output, cache read]. Cache writes with 1h TTL bill at 2x input.
const PRICES: Record<string, [number, number, number]> = {
  "claude-opus-5-5": [4, 20, 0.2],
  "claude-sonnet-5-5": [2, 10, 0.1],
  "claude-haiku-5-5": [0.1, 0.5, 0.01],
  "claude-fable-5-2": [8, 40, 0.2],
};

// Created on first API use, so the Claude Code backend (no API key) never constructs it.
let _client: Anthropic | undefined;
export const client = new Proxy({} as Anthropic, { get: (_t, k) => Reflect.get((_client ??= new Anthropic()), k) });
const BETAS = ["server-side-fallback-2026-07-01"] as const;

export function agentPrompt(name: string): string {
  const raw = readFileSync(join(ROOT, "agents", `${name}.md`), "utf8");
  return raw.replace(/^---[\s\S]*?---\s*/, "").trim();
}

export class RefusalError extends Error {
  constructor(public agent: string, public category: string | null, explanation: string | null) {
    super(`${agent}: request declined (${category ?? "unknown"}). ${explanation ?? ""}`.trim());
  }
}

export interface CallOpts<T extends z.ZodType | undefined> {
  agent: string;
  shared: string; // frozen shared context (system, cached 1h)
  docs?: string[]; // per-run documents, cached as the first user block
  task: string; // stage-specific instruction, after the cache breakpoint
  schema?: T;
  /** search_only: the stage may search but not open pages itself (a script fetches and checks them). */
  webSearch?: { max_uses: number; allowed_domains?: string[]; search_only?: boolean };
  usageLog?: string; // path to usage.jsonl
  stageLabel?: string;
}

function logUsage(path: string | undefined, label: string, msg: Anthropic.Beta.BetaMessage, batch = false) {
  if (!path) return;
  const u = msg.usage;
  const p = PRICES[msg.model] ?? PRICES["claude-opus-5-5"];
  const write = u.cache_creation_input_tokens ?? 0;
  const read = u.cache_read_input_tokens ?? 0;
  let cost = (u.input_tokens * p[0] + write * p[0] * 2 + read * p[2] + u.output_tokens * p[1]) / 1e6;
  if (batch) cost /= 2;
  appendFileSync(path, JSON.stringify({
    at: new Date().toISOString(), stage: label, model: msg.model, input: u.input_tokens, output: u.output_tokens,
    cache_read: read, cache_write: write, web_searches: u.server_tool_use?.web_search_requests ?? 0, batch, est_usd: Number(cost.toFixed(4)),
  }) + "\n");
}

function buildRequest(o: CallOpts<z.ZodType | undefined>) {
  const m = stageModel(o.agent);
  const system: Anthropic.Beta.BetaTextBlockParam[] = [{ type: "text", text: o.shared, cache_control: { type: "ephemeral", ttl: "1h" } }];
  const content: Anthropic.Beta.BetaContentBlockParam[] = [];
  if (o.docs?.length) content.push({ type: "text", text: o.docs.join("\n\n"), cache_control: { type: "ephemeral" } });
  content.push({ type: "text", text: `${agentPrompt(o.agent)}\n\n## Task\n${o.task}` });
  const tools: Anthropic.Beta.BetaToolUnion[] = o.webSearch
    ? [{ type: "web_search_20260318", name: "web_search", max_uses: o.webSearch.max_uses,
        // Competitor firewall at the source: search never returns another training provider's pages.
        ...(o.webSearch.allowed_domains ? { allowed_domains: o.webSearch.allowed_domains } : { blocked_domains: competitorDomains() }) }]
    : [];
  return { m, system, content, tools };
}

const textOf = (msg: Anthropic.Beta.BetaMessage) => msg.content.filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text").map((b) => b.text).join("");

function guard(agent: string, msg: Anthropic.Beta.BetaMessage) {
  if (msg.stop_reason === "refusal") throw new RefusalError(agent, msg.stop_details?.category ?? null, msg.stop_details?.explanation ?? null);
  if (msg.stop_reason === "max_tokens") throw new Error(`${agent}: hit max_tokens; raise it in config/models.json`);
}

/** Free-text call. Streams when max_tokens is large; loops on pause_turn for web search. */
export async function callText(o: CallOpts<undefined>): Promise<string> {
  if (useOpenRouter()) return (await callOpenRouter(orCall(o))).text;
  if (useCli()) return viaCli(o).result ?? "";
  const { m, system, content, tools } = buildRequest(o);
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content }];
  for (let i = 0; i < 6; i++) {
    const params = {
      model: m.model, max_tokens: m.max_tokens, system, messages, betas: [...BETAS], fallbacks: "default" as const,
      thinking: { type: "adaptive" as const }, output_config: { effort: m.effort }, ...(tools.length ? { tools } : {}),
    };
    const msg = m.max_tokens > 16000 ? await client.beta.messages.stream(params).finalMessage() : await client.beta.messages.create(params);
    logUsage(o.usageLog, o.stageLabel ?? o.agent, msg);
    if (msg.stop_reason === "pause_turn") { messages.push({ role: "assistant", content: msg.content }); continue; }
    guard(o.agent, msg);
    return textOf(msg);
  }
  throw new Error(`${o.agent}: web search did not finish after 6 continuations`);
}

/** Structured call validated against a zod schema. */
export async function callJson<T extends z.ZodType>(o: CallOpts<T> & { schema: T }): Promise<z.infer<T>> {
  if (useOpenRouter()) {
    // Not every model honours a response schema, so the answer is checked here and asked for once more if it does not fit.
    for (let attempt = 1; attempt <= 2; attempt++) {
      const out = await callOpenRouter({ ...orCall(o), schema: o.schema, stageLabel: `${o.stageLabel ?? o.agent}${attempt > 1 ? " (retry)" : ""}` });
      const parsed = parseStructured(out.text, o.schema);
      if (parsed !== null) return parsed;
    }
    throw new Error(`${o.agent}: structured output did not parse`);
  }
  if (useCli()) {
    const out = viaCli(o);
    const r = o.schema.safeParse(out.structured_output ?? (() => { try { return JSON.parse(out.result ?? ""); } catch { return null; } })());
    if (!r.success) throw new Error(`${o.agent}: structured output did not parse`);
    return r.data;
  }
  const { m, system, content } = buildRequest(o);
  const msg = await client.beta.messages.parse({
    model: m.model, max_tokens: m.max_tokens, system, messages: [{ role: "user", content }], betas: [...BETAS], fallbacks: "default",
    thinking: { type: "adaptive" }, output_config: { effort: m.effort, format: betaZodOutputFormat(o.schema) },
  });
  logUsage(o.usageLog, o.stageLabel ?? o.agent, msg);
  guard(o.agent, msg);
  if (msg.parsed_output == null) throw new Error(`${o.agent}: structured output did not parse`);
  return msg.parsed_output as z.infer<T>;
}

/** Same request for OpenRouter: the shared context as the system message, documents and task as the user message. */
function orCall(o: CallOpts<z.ZodType | undefined>) {
  const schemaNote = o.schema ? `\n\nReturn only one JSON object that fits this schema, with no prose around it:\n${JSON.stringify(z.toJSONSchema(o.schema))}` : "";
  return {
    agent: o.agent, system: o.shared, prompt: [...(o.docs ?? []), `${agentPrompt(o.agent)}\n\n## Task\n${o.task}${schemaNote}`].join("\n\n"),
    ...(o.webSearch ? { web: { max_results: Math.min(10, o.webSearch.max_uses), ...(o.webSearch.allowed_domains ? {} : { exclude_domains: competitorDomains() }) } } : {}),
    usageLog: o.usageLog, stageLabel: o.stageLabel,
  };
}

/** Same request, run by `claude -p` on the person's Claude login (see claude-cli.ts). */
function viaCli(o: CallOpts<z.ZodType | undefined>) {
  const m = stageModel(o.agent);
  const prompt = [...(o.docs ?? []), `${agentPrompt(o.agent)}\n\n## Task\n${o.task}`].join("\n\n");
  const web = o.webSearch ? `\n\nWeb research: use ${o.webSearch.search_only ? "WebSearch only" : "WebSearch and WebFetch"}, at most ${o.webSearch.max_uses} searches. Never open or cite these domains: ${(o.webSearch.allowed_domains ? [] : competitorDomains()).join(", ")}.${o.webSearch.allowed_domains ? ` Only use: ${o.webSearch.allowed_domains.join(", ")}.` : ""}` : "";
  return runCli({ agent: o.agent, model: m.model, effort: m.effort, system: o.shared + web, prompt, schema: o.schema, web: o.webSearch?.search_only ? "search" : Boolean(o.webSearch), usageLog: o.usageLog, stageLabel: o.stageLabel });
}

/** Extracts and validates the last fenced json block of a text answer, with a cheap repair call on failure. */
export async function jsonFromText<T extends z.ZodType>(text: string, schema: T, shared: string, usageLog?: string): Promise<z.infer<T>> {
  const blocks = [...text.matchAll(/```json\s*([\s\S]*?)```/g)];
  const last = blocks.at(-1)?.[1];
  if (last) {
    const r = schema.safeParse(JSON.parse(last.trim()));
    if (r.success) return r.data;
  }
  return callJson({ agent: "feedback-loop", shared, docs: [text], task: "Extract the structured data from the document above. Do not add facts that are not in it.", schema, usageLog, stageLabel: "json-repair" });
}

/** Runs several structured reviewer calls through the Message Batches API at 50% cost. */
export async function batchJson<T extends z.ZodType>(calls: (CallOpts<T> & { schema: T; id: string })[]): Promise<Record<string, z.infer<T> | Error>> {
  if (useCli() || useOpenRouter()) {
    // No batch discount on a Claude plan or through OpenRouter; run the reviewers one after another instead.
    const out: Record<string, z.infer<T> | Error> = {};
    for (const c of calls) { try { out[c.id] = await callJson(c); } catch (e) { out[c.id] = e as Error; } }
    return out;
  }
  const requests = calls.map((o) => {
    const { m, system, content } = buildRequest(o);
    return {
      custom_id: o.id,
      params: {
        model: m.model, max_tokens: m.max_tokens, system: system as Anthropic.TextBlockParam[], thinking: { type: "adaptive" as const },
        output_config: { effort: m.effort }, messages: [{ role: "user" as const, content: content as Anthropic.ContentBlockParam[] }],
      },
    };
  });
  const batch = await client.messages.batches.create({ requests });
  let status = batch;
  while (status.processing_status !== "ended") {
    await new Promise((r) => setTimeout(r, 30_000));
    status = await client.messages.batches.retrieve(batch.id);
  }
  const out: Record<string, z.infer<T> | Error> = {};
  for await (const res of await client.messages.batches.results(batch.id)) {
    const call = calls.find((c) => c.id === res.custom_id)!;
    if (res.result.type !== "succeeded") { out[res.custom_id] = new Error(`${res.custom_id}: ${res.result.type}`); continue; }
    const msg = res.result.message as unknown as Anthropic.Beta.BetaMessage;
    logUsage(call.usageLog, `${call.stageLabel ?? call.agent} (batch)`, msg, true);
    const text = textOf(msg).replace(/^```json\s*|```\s*$/g, "").trim();
    const parsed = call.schema.safeParse((() => { try { return JSON.parse(text); } catch { return null; } })());
    out[res.custom_id] = parsed.success ? parsed.data : new Error(`${res.custom_id}: output did not match schema`);
  }
  return out;
}
