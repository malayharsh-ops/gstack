// Scores an engine version out of 100 from the measurement folder, so the number in the report can be
// recomputed by anyone. Six of the seven lines are read from files the harness wrote (run results, call
// logs, the blind reading, the original app's checks on each final draft). One line is hand-audited:
// feedback-audit.json says how firmly each team review point is held, and states its own scale.
// The weights were fixed before the results were read. Line B is the engine's own reviewers marking its
// own drafts, so the script also prints the score with that line removed.
// Run after summarize, judge and inspect:  MEASURE_OUT=<dir> bun measure/efficacy.ts
// What it does not measure: whether an editor would publish the draft, facts against the live web, or
// run-to-run spread (one run per asset and version).
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PRICE } from "./summarize";

const ASSETS = ["blog", "resource", "adg", "newsletter", "postlaunch"];
const PASS_MARK = 80;
/** Steps that only exist because an earlier step's output was not good enough. */
const REDO = new Set(["fix", "revise", "polish"]);
/** Steps that run once per piece whatever the pass number on their log line says. */
const ONCE = new Set(["strategist", "persona", "researcher", "writer", "distributor", "repurposer", "feedback"]);
/** Faults in the original app's checks that are about facts and sources. */
const SOURCING = ["verify-tag", "unsourced-stat", "references"];

type Call = { label: string; pass: number | null; model: string; input: number; output: number };
type Faults = { blockers: number; byRule: Record<string, number>; placeholders: number; madeUpByline: boolean; promised: number };
type Reading = { total: number; lines: Record<string, number | null> };
const usd = (c: Call) => { const p = PRICE[c.model]!; return (c.input * p.in + c.output * p.out) / 1e6; };
const sum = (a: number[]) => a.reduce((n, x) => n + x, 0);
const mean = (a: number[]) => (a.length ? sum(a) / a.length : 0);
const r1 = (n: number) => +n.toFixed(1);
const json = (f: string) => JSON.parse(readFileSync(f, "utf8"));

export function scoreEngine(out: string, tag: string, audit: { items: Record<string, number>[] }) {
  const faults: Record<string, Faults> = existsSync(join(out, "faults.json")) ? json(join(out, "faults.json")) : {};
  // READING names another saved blind reading in the same folder (for example the one made without the format template).
  const reading = join(out, process.env["READING"] ?? "judge-v1-v2.json");
  const judge: Record<string, Record<string, Reading>> = existsSync(reading) ? json(reading) : {};
  const runs = ASSETS.map((asset) => {
    const dir = join(out, asset, tag);
    const calls: Call[] = existsSync(join(dir, "calls.jsonl")) ? readFileSync(join(dir, "calls.jsonl"), "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
    const item = existsSync(join(dir, "item.json")) ? json(join(dir, "item.json")) : null;
    const passes = (item?.passes ?? []) as { aggregate: number }[];
    // A run counts as finished when it reached a scored review and stopped on a decision, not on an error.
    const finished = passes.length > 0;
    const spend = sum(calls.map(usd));
    const redo = sum(calls.filter((c) => REDO.has(c.label) || (!ONCE.has(c.label) && (c.pass ?? 1) >= 2)).map(usd));
    const f = faults[`${asset}/${tag}`];
    const openFix = ((item?.gates?.fix ?? []) as unknown[]).length;
    return {
      asset, calls: calls.length, finished, passed: !!item?.passed, score: passes.at(-1)?.aggregate ?? 0, passes: passes.map((p) => p.aggregate),
      spend, wasted: finished ? redo : spend, wallMinutes: item?.wallMs ? r1(item.wallMs / 60000) : null,
      sourcingFaults: f ? sum(SOURCING.map((r) => f.byRule[r] ?? 0)) + (f.madeUpByline ? 1 : 0) : null,
      faultsLeft: f ? f.blockers + f.placeholders + (f.madeUpByline ? 1 : 0) + f.promised + openFix : null,
      human: ((item?.gates?.human ?? []) as { rule: string }[]).map((g) => g.rule),
      reading: judge[asset]?.[tag] ?? null,
    };
  });
  const n = runs.length;
  const read = runs.filter((r) => r.reading);
  const checked = runs.filter((r) => r.faultsLeft !== null);
  const line = (id: string) => mean(read.map((r) => r.reading!.lines[id]).filter((x): x is number => typeof x === "number"));
  const inputs = {
    finishedShare: runs.filter((r) => r.finished).length / n,
    passShare: runs.filter((r) => r.passed).length / n,
    scoreVsPassMark: mean(runs.map((r) => (r.finished ? Math.min(1, r.score / PASS_MARK) : 0))),
    blindReading: read.length ? mean(read.map((r) => r.reading!.total)) / 100 : null,
    feedbackHeld: mean(audit.items.map((i) => i[tag] ?? 0)),
    noSourcingFaultShare: checked.length ? checked.filter((r) => r.sourcingFaults === 0).length / checked.length : null,
    blindSourcingAccuracy: read.length ? mean([line("sourcing"), line("accuracy")]) / 10 : null,
    firstTimeSpendShare: 1 - sum(runs.map((r) => r.wasted)) / (sum(runs.map((r) => r.spend)) || 1),
    faultsCleared: checked.length ? mean(checked.map((r) => Math.max(0, 1 - r.faultsLeft! / 5))) : null,
  };
  const lines = [
    { id: "A", name: "Finishes the run", max: 15, kind: "measured", points: 15 * inputs.finishedShare },
    { id: "B", name: "Clears the pass mark on its own", max: 20, kind: "measured", points: 12 * inputs.passShare + 8 * inputs.scoreVsPassMark },
    { id: "C", name: "Blind reading on the team's checklist", max: 15, kind: "judged by a model", points: 15 * (inputs.blindReading ?? 0) },
    { id: "D", name: "Team review points held", max: 20, kind: "audited by hand", points: 20 * inputs.feedbackHeld },
    { id: "E", name: "Facts and sources", max: 10, kind: "measured and judged", points: 5 * (inputs.noSourcingFaultShare ?? 0) + 5 * (inputs.blindSourcingAccuracy ?? 0) },
    { id: "F", name: "Spend that is first-time work", max: 10, kind: "measured", points: 10 * inputs.firstTimeSpendShare },
    { id: "G", name: "Faults left for a person", max: 10, kind: "measured", points: 10 * (inputs.faultsCleared ?? 0) },
  ].map((l) => ({ ...l, points: r1(l.points) }));
  return {
    total: Math.round(sum(lines.map((l) => l.points))), lines,
    // Line B is the engine marking its own work. This is the same score with that line taken out, rescaled to 100.
    withoutSelfGrade: Math.round((sum(lines.filter((l) => l.id !== "B").map((l) => l.points)) / 80) * 100),
    inputs: Object.fromEntries(Object.entries(inputs).map(([k, v]) => [k, v === null ? null : +v.toFixed(3)])),
    missing: [...(read.length < n ? [`blind reading covers ${read.length} of ${n} assets`] : []), ...(checked.length < n ? [`original checks cover ${checked.length} of ${n} assets`] : [])],
    runs: runs.map((r) => ({ asset: r.asset, calls: r.calls, finished: r.finished, passed: r.passed, passes: r.passes, usd: +r.spend.toFixed(2), reworkOrLostUsd: +r.wasted.toFixed(2), wallMinutes: r.wallMinutes, sourcingFaults: r.sourcingFaults, faultsLeft: r.faultsLeft, humanSteps: r.human, blindReading: r.reading?.total ?? null })),
  };
}

if (import.meta.main) {
  const out = process.env["MEASURE_OUT"];
  if (!out) throw new Error("Set MEASURE_OUT to the folder the measurement runs wrote to.");
  const audit = JSON.parse(readFileSync(new URL("./feedback-audit.json", import.meta.url), "utf8"));
  const result = { passMark: PASS_MARK, assets: ASSETS, v1: scoreEngine(out, "v1", audit), v2: scoreEngine(out, "v2", audit) };
  writeFileSync(join(out, "efficacy.json"), JSON.stringify(result, null, 1));
  console.log(`${"".padEnd(44)}${"max".padStart(5)}${"before".padStart(8)}${"after".padStart(8)}`);
  result.v1.lines.forEach((l, i) => console.log(`${`${l.id}. ${l.name} (${l.kind})`.padEnd(44)}${String(l.max).padStart(5)}${String(l.points).padStart(8)}${String(result.v2.lines[i]!.points).padStart(8)}`));
  console.log(`${"Engine efficacy".padEnd(44)}${"100".padStart(5)}${String(result.v1.total).padStart(8)}${String(result.v2.total).padStart(8)}`);
  console.log(`${"Without line B (the engine's own marking)".padEnd(44)}${"100".padStart(5)}${String(result.v1.withoutSelfGrade).padStart(8)}${String(result.v2.withoutSelfGrade).padStart(8)}`);
  for (const tag of ["v1", "v2"] as const) { console.log(`\n${tag} inputs`, JSON.stringify(result[tag].inputs)); if (result[tag].missing.length) console.log(`${tag} missing:`, result[tag].missing.join("; ")); }
}
