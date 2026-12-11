#!/usr/bin/env bun
// Checks the rubric against real editors. An editor records a verdict on each finished run; the report
// compares those verdicts with the engine's final score and suggests a threshold. It never edits
// config/rubric.json: a threshold change is a human decision with a rubric version bump.
//
//   bun scripts/calibrate.ts verdict runs/<id> --accepted yes|no [--editor "Initials"] [--notes "..."] [--today YYYY-MM-DD]
//   bun scripts/calibrate.ts report [--runs runs] [--json]
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, rubric } from "./lib/config";

export interface Verdict { accepted: boolean; editor?: string; notes?: string; date: string }
export interface Point { run: string; format: string; score: number; accepted: boolean; criteria: Record<string, number | null> }

export const MIN_VERDICTS = 12;

/** Reads every run that has both a verdict and a final decision. */
export function collectPoints(runsDir: string): Point[] {
  if (!existsSync(runsDir)) return [];
  const out: Point[] = [];
  for (const id of readdirSync(runsDir)) {
    const dir = join(runsDir, id);
    if (!existsSync(join(dir, "verdict.json")) || !existsSync(join(dir, "manifest.json"))) continue;
    const m = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"));
    const last = Math.max(0, ...(m.passes ?? []).map((p: { n: number }) => p.n));
    const f = join(dir, `07-decision-p${last}.json`);
    if (!existsSync(f)) continue;
    const d = JSON.parse(readFileSync(f, "utf8"));
    const v: Verdict = JSON.parse(readFileSync(join(dir, "verdict.json"), "utf8"));
    out.push({ run: id, format: m.format, score: d.total, accepted: v.accepted, criteria: Object.fromEntries((d.per_criterion ?? []).map((c: { id: string; raw: number | null }) => [c.id, c.raw])) });
  }
  return out;
}

export interface ThresholdRow { threshold: number; agree: number; false_pass: number; false_fail: number; balanced: number }

/** For each candidate threshold: how often "score >= t" matches the editor. False passes cost more than false fails. */
export function sweep(points: Point[], from = 60, to = 95): ThresholdRow[] {
  const acc = points.filter((p) => p.accepted).length;
  const rej = points.length - acc;
  const rows: ThresholdRow[] = [];
  for (let t = from; t <= to; t++) {
    const fp = points.filter((p) => p.score >= t && !p.accepted).length;
    const ff = points.filter((p) => p.score < t && p.accepted).length;
    const tpr = acc ? (acc - ff) / acc : 1;
    const tnr = rej ? (rej - fp) / rej : 1;
    rows.push({ threshold: t, agree: points.length - fp - ff, false_pass: fp, false_fail: ff, balanced: Math.round(((tpr + tnr) / 2) * 1000) / 1000 });
  }
  return rows;
}

export function suggest(points: Point[], current: number): { suggested: number | null; reason: string; rows: ThresholdRow[] } {
  const rows = sweep(points);
  if (points.length < MIN_VERDICTS) return { suggested: null, reason: `${points.length} of ${MIN_VERDICTS} verdicts recorded; keep ${current} until there are enough.`, rows };
  if (points.every((p) => p.accepted) || points.every((p) => !p.accepted)) return { suggested: null, reason: "Every verdict is the same; the threshold cannot be tested yet.", rows };
  // Best balanced accuracy; ties go to fewer false passes, then to the threshold closest to the current one.
  const best = [...rows].sort((a, b) => b.balanced - a.balanced || a.false_pass - b.false_pass || Math.abs(a.threshold - current) - Math.abs(b.threshold - current))[0];
  const cur = rows.find((r) => r.threshold === current);
  if (cur && cur.balanced >= best.balanced) return { suggested: current, reason: `${current} already matches editors as well as any other threshold (balanced accuracy ${cur.balanced}).`, rows };
  return { suggested: best.threshold, reason: `${best.threshold} matches editors best (balanced accuracy ${best.balanced} vs ${cur?.balanced ?? "n/a"} at ${current}; ${best.false_pass} false passes).`, rows };
}

/** Criteria where rejected pieces scored as well as accepted ones: the rubric is not seeing what editors see. */
export function blindSpots(points: Point[]): { id: string; accepted_mean: number; rejected_mean: number }[] {
  const ids = [...new Set(points.flatMap((p) => Object.keys(p.criteria)))];
  const mean = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : NaN);
  const vals = (id: string, ok: boolean) => points.filter((p) => p.accepted === ok).map((p) => p.criteria[id]).filter((x): x is number => typeof x === "number");
  return ids.map((id) => ({ id, accepted_mean: mean(vals(id, true)), rejected_mean: mean(vals(id, false)) }))
    .filter((r) => !Number.isNaN(r.accepted_mean) && !Number.isNaN(r.rejected_mean) && r.rejected_mean >= r.accepted_mean);
}

export function recordVerdict(runDir: string, v: Verdict) {
  if (!existsSync(join(runDir, "manifest.json"))) throw new Error(`${runDir} is not a run folder`);
  writeFileSync(join(runDir, "verdict.json"), JSON.stringify(v, null, 2));
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const opt = (k: string) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : undefined; };
  if (args[0] === "verdict") {
    const dir = args[1];
    const a = opt("accepted");
    if (!dir || !a || !/^(yes|no)$/.test(a)) { console.error("usage: calibrate.ts verdict runs/<id> --accepted yes|no [--editor X] [--notes ...]"); process.exit(1); }
    recordVerdict(dir, { accepted: a === "yes", editor: opt("editor"), notes: opt("notes"), date: opt("today") ?? new Date().toISOString().slice(0, 10) });
    console.log(`verdict saved: ${join(dir, "verdict.json")}`);
  } else if (args[0] === "report") {
    const points = collectPoints(opt("runs") ?? join(ROOT, "runs"));
    const current = rubric().threshold;
    const s = suggest(points, current);
    const spots = blindSpots(points);
    if (args.includes("--json")) { console.log(JSON.stringify({ current, points: points.length, ...s, blind_spots: spots }, null, 2)); process.exit(0); }
    console.log(`Verdicts: ${points.length} (${points.filter((p) => p.accepted).length} accepted). Current threshold ${current}.`);
    console.log(s.reason);
    if (points.length) for (const r of s.rows.filter((r) => r.threshold % 5 === 0 || r.threshold === s.suggested || r.threshold === current))
      console.log(`  ${r.threshold}: agree ${r.agree}/${points.length}, false pass ${r.false_pass}, false fail ${r.false_fail}, balanced ${r.balanced}`);
    if (spots.length) console.log(`Rubric blind spots (rejected pieces scored as high as accepted): ${spots.map((x) => `${x.id} ${x.rejected_mean} vs ${x.accepted_mean}`).join("; ")}`);
    if (s.suggested !== null && s.suggested !== current) console.log("To adopt: change threshold in config/rubric.json, bump version, add a changelog line, run bun test.");
  } else {
    console.error("usage: calibrate.ts verdict|report");
    process.exit(1);
  }
}
