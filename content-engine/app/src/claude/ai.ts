// Every model call in the app goes through `sample`: Claude, on the signed-in person's own Claude
// account. No API keys live in the app. Long answers that come back truncated are continued.
import { need } from "./runtime";

export type Tier = "quick" | "default" | "complex";
export type Effort = "low" | "medium" | "high";
export interface ClaudeUsage { provider: "claude"; model: string; tier: Tier; effort?: Effort | undefined; inputChars: number; outputChars: number; continuations: number; durationMs: number }

export type AiCode = "rate_limited" | "usage_limit" | "not_granted" | "aborted" | "upstream" | "other";
/** A failed model call with a reason the run loop can act on: wait, pause for the person, or stop. */
export class AiError extends Error {
  code: AiCode;
  constructor(code: AiCode, message: string) { super(message); this.name = "AiError"; this.code = code; }
}

/** The runtime serves a couple of requests per person at once; the app keeps to two and queues the rest
 *  itself, so a run never floods it. A temporary upstream fault is retried twice with a growing wait; a
 *  rate limit is never retried here (the run loop decides whether to wait or pause). */
export const limits = { maxActive: 2, upstreamRetries: 2, backoffMs: 4000 };
let active = 0;
const waiting: (() => void)[] = [];
const acquire = (): Promise<void> => { if (active < limits.maxActive) { active++; return Promise.resolve(); } return new Promise<void>((r) => waiting.push(r)); };
// The slot is handed straight to the next waiter, so a newcomer can never slip in ahead of the queue.
const release = () => { const next = waiting.shift(); if (next) next(); else active--; };

/** The last failure, for callers that only get a message back from an older step and need the reason. */
export const lastAiError: { value: AiError | null } = { value: null };

/** Test and measurement seam: every labelled call passes through here. The app leaves it as a pass-through. */
export const hooks = { wrap: <T>(_label: string, _pass: number, fn: () => Promise<T>): Promise<T> => fn() };

const NO_WEB = "\n\nLIVE WEB ACCESS: none in this step. Use only the knowledge library, authority library, source material and research notes given here. Cite only URLs that appear in them. Mark any claim you cannot attribute to one of them as UNVERIFIED; never invent a source, statistic or URL.";

function toAiError(e: any, signal?: AbortSignal): AiError {
  if (e instanceof AiError) return e;
  if (signal?.aborted || e?.name === "AbortError" || e?.code === "aborted") return new AiError("aborted", "Stopped.");
  if (e?.code === "rate_limited") {
    return e?.reason === "usage_limit"
      ? new AiError("usage_limit", "Your Claude usage limit is reached for now. Nothing is lost: resume this piece when the limit resets.")
      : new AiError("rate_limited", "Claude is rate limiting this app right now. Wait a minute, then retry this step.");
  }
  if (e?.code === "not_granted") return new AiError("not_granted", "This app needs permission to ask Claude. Open it on claude.ai and allow Claude access when asked.");
  if (e?.code === "upstream_error") return new AiError("upstream", e?.message ?? "Claude had a temporary problem. Retry this step.");
  return new AiError("other", e?.message ?? "Claude could not answer.");
}

const sleep = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
  if (signal?.aborted) return reject(new AiError("aborted", "Stopped."));
  const t = setTimeout(resolve, ms);
  signal?.addEventListener("abort", () => { clearTimeout(t); reject(new AiError("aborted", "Stopped.")); }, { once: true });
});

export async function claude(instructions: string, prompt: string, opts: { tier?: Tier; effort?: Effort; search?: boolean | undefined; signal?: AbortSignal; onText?: (t: string) => void } = {}): Promise<{ text: string; usage: ClaudeUsage }> {
  const sample = await need<any>("sample");
  const started = Date.now();
  const tier: Tier = opts.tier ?? "default";
  const system = instructions + (opts.search ? NO_WEB : "");
  const first = `${system}\n\n=== TASK INPUT ===\n${prompt}`;
  const messages: { role: "user" | "assistant"; content: string }[] = [{ role: "user", content: first }];
  let text = "";
  let continuations = 0;
  let model = "";
  await acquire();
  try {
    if (opts.signal?.aborted) throw new AiError("aborted", "Stopped.");
    for (;;) {
      let res: { text: string; truncated?: boolean; modelApplied?: string };
      for (let attempt = 0; ; attempt++) {
        try {
          res = await sample(messages.length === 1 ? first : messages, { modelTier: tier, ...(opts.effort ? { effort: opts.effort } : {}), cache: false, signal: opts.signal, onText: opts.onText ? ({ text: t }: { text: string }) => opts.onText!(text + t) : undefined });
          break;
        } catch (e) {
          const err = toAiError(e, opts.signal);
          if (err.code !== "upstream" || attempt >= limits.upstreamRetries) { lastAiError.value = err; throw err; }
          await sleep(limits.backoffMs * 3 ** attempt, opts.signal);
        }
      }
      model = res.modelApplied ?? model;
      text += res.text;
      if (!res.truncated || continuations >= 4) break;
      continuations++;
      messages.splice(1, messages.length - 1, { role: "assistant", content: text }, { role: "user", content: "Continue exactly where you stopped. Do not repeat anything already written." });
    }
  } finally { release(); }
  return { text, usage: { provider: "claude", model: model || tier, tier, effort: opts.effort, inputChars: first.length, outputChars: text.length, continuations, durationMs: Date.now() - started } };
}

/** JSON answer: asks for one fenced json block and parses it (sample.json where the runtime offers it). */
export async function claudeJson<T = unknown>(instructions: string, prompt: string, opts: { tier?: Tier } = {}): Promise<T> {
  const { text } = await claude(instructions, `${prompt}\n\nReturn only one fenced \`\`\`json block.`, opts);
  const m = text.match(/```json\s*([\s\S]*?)```/) ?? text.match(/(\{[\s\S]*\})/);
  return JSON.parse(m?.[1] ?? text) as T;
}
