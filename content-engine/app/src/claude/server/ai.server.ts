// Claude app version of src/lib/ai.server.ts: same signature, same callers, Claude underneath.
import { route, type Task, type Usage } from "./providers.server";
import type { TextOpts } from "./gemini.server";

export type Effort = "low" | "medium" | "high";
export type Provider = Usage["provider"];

export async function generate(instructions: string, prompt: string, _runId?: string, effort: Effort = "low", opts: TextOpts = {}): Promise<{ text: string; provider: Provider; usage: Usage }> {
  const task: Task = opts.search ? "research" : opts.tier === "pro" ? "write" : "review";
  // The effort each step asked for now reaches Claude (it was dropped before), so light steps think less.
  const { text, usage } = await route(task, instructions, prompt, effort);
  return { text, provider: usage.provider, usage };
}

export function describeAiError(e: unknown): string {
  return (e as Error)?.message ?? "Something went wrong while generating.";
}
