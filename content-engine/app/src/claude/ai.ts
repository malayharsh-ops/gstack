// Every model call in the app goes through `sample`: Claude, on the signed-in person's own Claude
// account. No API keys live in the app. Long answers that come back truncated are continued.
import { need } from "./runtime";

export type Tier = "quick" | "default" | "complex";
export interface ClaudeUsage { provider: "claude"; model: string; tier: Tier; inputChars: number; outputChars: number; continuations: number; durationMs: number }

const NO_WEB = "\n\nLIVE WEB ACCESS: none in this step. Use only the knowledge library, authority library, source material and research notes given here. Cite only URLs that appear in them. Mark any claim you cannot attribute to one of them as UNVERIFIED; never invent a source, statistic or URL.";

export async function claude(instructions: string, prompt: string, opts: { tier?: Tier; search?: boolean; signal?: AbortSignal; onText?: (t: string) => void } = {}): Promise<{ text: string; usage: ClaudeUsage }> {
  const sample = await need<any>("sample");
  const started = Date.now();
  const tier: Tier = opts.tier ?? "default";
  const system = instructions + (opts.search ? NO_WEB : "");
  const first = `${system}\n\n=== TASK INPUT ===\n${prompt}`;
  const messages: { role: "user" | "assistant"; content: string }[] = [{ role: "user", content: first }];
  let text = "";
  let continuations = 0;
  let model = "";
  for (;;) {
    let res: { text: string; truncated?: boolean; modelApplied?: string };
    try {
      res = await sample(messages.length === 1 ? first : messages, { modelTier: tier, cache: false, signal: opts.signal, onText: opts.onText ? ({ text: t }: { text: string }) => opts.onText!(text + t) : undefined });
    } catch (e: any) {
      if (e?.code === "rate_limited") throw new Error("Claude is rate limiting this app right now. Wait a minute, then retry this step.");
      if (e?.code === "not_granted") throw new Error("This app needs permission to ask Claude. Open it on claude.ai and allow Claude access when asked.");
      throw new Error(e?.message ?? "Claude could not answer.");
    }
    model = res.modelApplied ?? model;
    text += res.text;
    if (!res.truncated || continuations >= 4) break;
    continuations++;
    messages.splice(1, messages.length - 1, { role: "assistant", content: text }, { role: "user", content: "Continue exactly where you stopped. Do not repeat anything already written." });
  }
  return { text, usage: { provider: "claude", model: model || tier, tier, inputChars: first.length, outputChars: text.length, continuations, durationMs: Date.now() - started } };
}

/** JSON answer: asks for one fenced json block and parses it (sample.json where the runtime offers it). */
export async function claudeJson<T = unknown>(instructions: string, prompt: string, opts: { tier?: Tier } = {}): Promise<T> {
  const { text } = await claude(instructions, `${prompt}\n\nReturn only one fenced \`\`\`json block.`, opts);
  const m = text.match(/```json\s*([\s\S]*?)```/) ?? text.match(/(\{[\s\S]*\})/);
  return JSON.parse(m?.[1] ?? text) as T;
}
