// Measurement only: a stand-in for the Claude app's `sample` that runs each request through the Claude
// Code CLI on this machine's Claude login and logs the token usage the CLI reports. The app itself
// never uses this; it exists so tokens per asset can be measured from the real pipeline code.
import { spawn } from "node:child_process";
import { appendFileSync } from "node:fs";
import { AsyncLocalStorage } from "node:async_hooks";

export const callCtx = new AsyncLocalStorage<{ label: string; pass?: number }>();
export const TIER_MODEL: Record<string, string> = { quick: "claude-haiku-5-5", default: "claude-sonnet-5-5", complex: "claude-opus-5-5" };
// The CLI adds a fixed scaffold to every request (measured with a one-word prompt: 1,125 to 1,151 tokens).
// It is subtracted so the numbers describe the prompt the app sends.
export const CLI_OVERHEAD: Record<string, number> = { "claude-haiku-5-5": 1140, "claude-sonnet-5-5": 1120, "claude-opus-5-5": 1115 };
const SYSTEM = "You are Claude.";
const MAX = Number(process.env["MEASURE_CONCURRENCY"] ?? 3);
let active = 0;
const waiting: (() => void)[] = [];
async function slot() { if (active >= MAX) await new Promise<void>((r) => waiting.push(r)); active++; }
function release() { active--; waiting.shift()?.(); }

function run(args: string[], prompt: string): Promise<any> {
  return new Promise((resolve, reject) => {
    const p = spawn(process.env["CLAUDE_BIN"] || "claude", args, { stdio: ["pipe", "pipe", "pipe"] });
    let out = "", err = "";
    p.stdout.on("data", (d) => { out += d; });
    p.stderr.on("data", (d) => { err += d; });
    p.on("error", reject);
    p.on("close", (code) => {
      try { const j = JSON.parse(out); if (j.is_error || code !== 0) reject(Object.assign(new Error(String(j.result ?? err).slice(0, 400)), { code: /rate|limit/i.test(String(j.result)) ? "rate_limited" : "upstream_error" })); else resolve(j); }
      catch { reject(Object.assign(new Error(`CLI returned no JSON: ${(err || out).slice(0, 300)}`), { code: "upstream_error" })); }
    });
    p.stdin.end(prompt);
  });
}

export function makeCliSample(logFile: string) {
  const sample: any = async (input: string | { role: string; content: string }[], opts: any = {}) => {
    const tier = opts.modelTier ?? "default";
    const model = opts.model ?? TIER_MODEL[tier] ?? TIER_MODEL["default"]!;
    const prompt = typeof input === "string" ? input : input.map((m) => `${m.role === "assistant" ? "YOUR ANSWER SO FAR" : "REQUEST"}:\n${m.content}`).join("\n\n");
    const ctx = callCtx.getStore();
    await slot();
    const started = Date.now();
    try {
      const args = ["-p", "--output-format", "json", "--model", model, "--system-prompt", SYSTEM, "--no-session-persistence", "--strict-mcp-config", "--setting-sources", "", "--tools", ""];
      if (opts.effort) args.push("--effort", opts.effort);
      let j: any;
      for (let attempt = 0; ; attempt++) {
        try { j = await run(args, prompt); break; }
        catch (e) { if (attempt >= 2) throw e; await new Promise((r) => setTimeout(r, 20000 * (attempt + 1))); }
      }
      const u = j.usage ?? {};
      const rawIn = (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0);
      appendFileSync(logFile, JSON.stringify({
        label: ctx?.label ?? "unlabelled", pass: ctx?.pass ?? null, tier, model, effort: opts.effort ?? "default",
        input: Math.max(0, rawIn - (CLI_OVERHEAD[model] ?? 1120)), output: u.output_tokens ?? 0, thinking: u.output_tokens_details?.thinking_tokens ?? 0,
        promptChars: prompt.length, outputChars: String(j.result ?? "").length, ms: Date.now() - started, cliCostUsd: j.total_cost_usd ?? null,
      }) + "\n");
      const text = String(j.result ?? "");
      opts.onText?.({ text, delta: text });
      return { text, truncated: false, modelTierApplied: tier, modelApplied: model };
    } finally { release(); }
  };
  sample.limits = async () => ({ images: false, tools: false });
  sample.json = async (input: any, opts: any) => { const r = await sample(input, opts); const m = r.text.match(/```json\s*([\s\S]*?)```/) ?? r.text.match(/(\{[\s\S]*\})/); return { ...r, value: JSON.parse(m?.[1] ?? r.text) }; };
  return sample;
}
