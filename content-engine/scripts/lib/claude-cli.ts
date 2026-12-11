// Runs an engine stage through the Claude Code CLI (`claude -p`) on the person's own Claude login,
// so the headless runner needs no API key. Same prompts, same per-stage model and effort; web search
// becomes the CLI's WebSearch/WebFetch tools; structured output uses --json-schema.
import { spawnSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { z } from "zod";

export interface CliCall {
  agent: string; model: string; effort: string; system: string; prompt: string;
  /** true gives the stage WebSearch and WebFetch; "search" gives it WebSearch only, for stages whose pages a script fetches and checks. */
  schema?: z.ZodType; web?: boolean | "search"; usageLog?: string; stageLabel?: string;
}

export const cliBin = () => process.env["CLAUDE_BIN"] || "claude";

/** True when the runner should use the CLI: forced with CE_BACKEND=cli, or by default when no API key is set. */
export function useCli(env = process.env): boolean {
  if (env["CE_BACKEND"] === "cli") return true;
  if (env["CE_BACKEND"] === "api") return false;
  return !env["ANTHROPIC_API_KEY"];
}

export function cliArgs(c: CliCall): string[] {
  const args = ["-p", "--output-format", "json", "--model", c.model, "--effort", c.effort, "--system-prompt", c.system, "--no-session-persistence", "--strict-mcp-config", "--setting-sources", ""];
  const tools = c.web === "search" ? "WebSearch" : c.web ? "WebSearch,WebFetch" : "";
  if (tools) args.push("--tools", tools, "--allowedTools", tools);
  else args.push("--tools", "");
  if (c.schema) {
    // The CLI's validator does not know the draft the "$schema" key points at and refuses the whole schema, so the key is left out.
    const { $schema: _draft, ...schema } = z.toJSONSchema(c.schema) as Record<string, unknown>;
    args.push("--json-schema", JSON.stringify(schema));
  }
  return args;
}

interface CliResult { result?: string; structured_output?: unknown; is_error?: boolean; subtype?: string; total_cost_usd?: number; usage?: { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number } }

export function runCli(c: CliCall): CliResult {
  const r = spawnSync(cliBin(), cliArgs(c), { input: c.prompt, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, timeout: 30 * 60_000 });
  if (r.error) throw new Error(`${c.agent}: could not start Claude Code (${r.error.message}). Install it and run \`claude\` once to sign in.`);
  let out: CliResult;
  try { out = JSON.parse(r.stdout); } catch { throw new Error(`${c.agent}: Claude Code returned no JSON. ${(r.stderr || r.stdout).slice(0, 300)}`); }
  if (out.is_error || r.status !== 0) throw new Error(`${c.agent}: Claude Code failed (${out.subtype ?? r.status}). ${(out.result ?? r.stderr ?? "").slice(0, 300)}`);
  if (c.usageLog) {
    const u = out.usage ?? {};
    appendFileSync(c.usageLog, JSON.stringify({ at: new Date().toISOString(), stage: c.stageLabel ?? c.agent, model: c.model, backend: "claude-code", input: u.input_tokens ?? 0, output: u.output_tokens ?? 0, cache_read: u.cache_read_input_tokens ?? 0, cache_write: u.cache_creation_input_tokens ?? 0, est_usd: 0, plan_usd_equivalent: out.total_cost_usd ?? null }) + "\n");
  }
  return out;
}
