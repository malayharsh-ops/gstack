// Claude app version of src/lib/providers.server.ts. Lovable chained Lovable AI, Anthropic, Gemini and
// OpenAI keys; here every task runs on Claude through the signed-in person's own Claude account, so there
// are no keys, no fallback chain and no per-token bill in the app.
import { claude, type Effort, type Tier } from "../ai";

export type Provider = "claude";
export type Task = "write" | "review" | "research";
export interface Usage { provider: Provider; model: string; tokensIn: number; tokensOut: number; costUsd: number }

/** Same task split as Lovable: drafting and planning get the strongest tier, reviews the standard one. */
export const TASK_TIER: Record<Task, Tier> = { write: "complex", review: "default", research: "default" };
const est = (n: number) => Math.ceil(n / 4);

export async function route(task: Task, system: string, prompt: string, effort?: Effort): Promise<{ text: string; usage: Usage }> {
  const { text, usage } = await claude(system, prompt, { tier: TASK_TIER[task], search: task === "research", ...(effort ? { effort } : {}) });
  if (!text.trim()) throw new Error("Claude returned an empty reply for this step. Retry it.");
  // Token counts are estimates (characters / 4); the Claude plan, not the app, carries the cost.
  return { text, usage: { provider: "claude", model: usage.model, tokensIn: est(usage.inputChars), tokensOut: est(usage.outputChars), costUsd: 0 } };
}

/** Lovable stored 768-dim embeddings for pgvector. The Claude app ranks kb_chunks with BM25 instead, so no vectors are made. */
export async function embed(texts: string[]): Promise<number[][]> {
  return texts.map(() => []);
}
