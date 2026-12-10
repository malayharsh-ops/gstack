// Turns the measurement logs into the numbers the report quotes: calls, tokens, time and what the same
// calls would cost at API list price. Reads MEASURE_OUT/<asset>/<version>/{calls.jsonl,item.json}.
// The app never pays these prices: it runs on the viewer's Claude plan. The cost columns answer
// "what if this ran on an API key instead".
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// USD per million tokens, list price, read from the public pricing page on 2026-12-10.
export const PRICE: Record<string, { in: number; out: number; batchIn: number; batchOut: number; cacheRead: number }> = {
  "claude-haiku-5-5": { in: 0.1, out: 0.5, batchIn: 0.05, batchOut: 0.25, cacheRead: 0.01 },
  "claude-sonnet-5-5": { in: 2, out: 10, batchIn: 1, batchOut: 5, cacheRead: 0.1 },
  "claude-opus-5-5": { in: 4, out: 20, batchIn: 2, batchOut: 10, cacheRead: 0.2 },
  "claude-fable-5-2": { in: 8, out: 40, batchIn: 4, batchOut: 20, cacheRead: 0.2 },
};
type Call = { label: string; pass: number | null; tier: string; model: string; effort: string; input: number; output: number; thinking: number; ms: number; cliCostUsd: number | null };
const usd = (c: Call, model = c.model) => { const p = PRICE[model]!; return (c.input * p.in + c.output * p.out) / 1e6; };
const batch = (c: Call) => { const p = PRICE[c.model]!; return (c.input * p.batchIn + c.output * p.batchOut) / 1e6; };

export function summarize(dir: string) {
  const calls: Call[] = readFileSync(join(dir, "calls.jsonl"), "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const item = existsSync(join(dir, "item.json")) ? JSON.parse(readFileSync(join(dir, "item.json"), "utf8")) : null;
  const body: string = item?.item?.body ?? "";
  const words = (body.replace(/```[\s\S]*?```/g, " ").match(/[A-Za-z0-9][A-Za-z0-9'|-]*/g) ?? []).length;
  const passes = ((item?.passes ?? []) as { pass_no: number; aggregate: number; passed: boolean }[]).map((p) => ({ pass: p.pass_no, score: p.aggregate, passed: p.passed }));
  const sum = (f: (c: Call) => number) => calls.reduce((n, c) => n + f(c), 0);
  const byModel: Record<string, { calls: number; input: number; output: number }> = {};
  for (const c of calls) { const m = (byModel[c.model] ??= { calls: 0, input: 0, output: 0 }); m.calls++; m.input += c.input; m.output += c.output; }
  return {
    calls: calls.length, input: sum((c) => c.input), output: sum((c) => c.output), thinking: sum((c) => c.thinking),
    modelMinutes: +(sum((c) => c.ms) / 60000).toFixed(1), wallMinutes: item?.wallMs ? +(item.wallMs / 60000).toFixed(1) : null,
    costTiered: +sum((c) => usd(c)).toFixed(2), costAllSonnet: +sum((c) => usd(c, "claude-sonnet-5-5")).toFixed(2), costAllOpus: +sum((c) => usd(c, "claude-opus-5-5")).toFixed(2),
    costAllFable: +sum((c) => usd(c, "claude-fable-5-2")).toFixed(2), costBatch: +sum(batch).toFixed(2),
    byModel, steps: calls.map((c) => `${c.label}${c.pass ? `#${c.pass}` : ""}:${c.input}/${c.output}`).join(" "),
    passed: item ? !!item.passed : null, status: item?.state?.status ?? (item ? "finished" : "crashed"), outcome: item?.state?.outcome ?? null, note: item?.state?.note ?? item?.note ?? null,
    passes, words, fixOpen: item?.gates?.fix?.length ?? null, human: (item?.gates?.human ?? []).map((g: { rule: string }) => g.rule),
  };
}

if (import.meta.main) {
  const out = process.env["MEASURE_OUT"];
  if (!out) throw new Error("Set MEASURE_OUT to the folder the measurement runs wrote to.");
  const rows: Record<string, unknown> = {};
  const visit = (dir: string, key: string) => {
    if (existsSync(join(dir, "calls.jsonl"))) { rows[key] = summarize(dir); return; }
    for (const f of readdirSync(dir)) if (statSync(join(dir, f)).isDirectory() && f !== "fixtures") visit(join(dir, f), key ? `${key}/${f}` : f);
  };
  visit(out, "");
  writeFileSync(join(out, "summary.json"), JSON.stringify(rows, null, 1));
  for (const [k, r] of Object.entries(rows) as [string, ReturnType<typeof summarize>][]) {
    console.log(`${k.padEnd(22)} calls ${String(r.calls).padStart(2)}  in ${String(r.input).padStart(7)}  out ${String(r.output).padStart(7)} (thinking ${String(r.thinking).padStart(6)})  $${r.costTiered.toFixed(2)} tiered  $${r.costAllSonnet.toFixed(2)} sonnet  $${r.costAllOpus.toFixed(2)} opus  $${r.costBatch.toFixed(2)} batch  ${r.wallMinutes ?? r.modelMinutes} min  ${r.words} words  ${r.status}/${r.outcome ?? "-"}  passes ${r.passes.map((p) => `${p.score}${p.passed ? "✓" : ""}`).join(" → ") || "-"}  human [${r.human.join(", ")}]`);
  }
}
