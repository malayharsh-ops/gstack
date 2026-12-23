#!/usr/bin/env bun
// Aggregates reviewer scorecards into one weighted score, applies deterministic caps from lint,
// and decides pass / revise / stop. Pure function; no model calls.
import { readFileSync } from "node:fs";
import { rubricFor } from "./lib/config";
import type { LintResult } from "./lint";

export interface CriterionScore { id: string; score: number; evidence: string; fixes: string[] }
export interface Scorecard { reviewer: string; criteria: CriterionScore[]; blockers: string[]; summary: string }
export interface Decision {
  total: number;
  threshold: number;
  pass: boolean;
  action: "publish_ready" | "revise" | "stop_plateau" | "stop_max_passes" | "needs_human";
  blockers: string[];
  per_criterion: { id: string; label: string; weight: number; raw: number | null; capped: number | null; cap?: number; reviewer?: string }[];
  fix_list: string[];
}

export function decide(asset: string, cards: Scorecard[], lint: LintResult, pass: number, history: number[] = []): Decision {
  const r = rubricFor(asset);
  const per: Decision["per_criterion"] = [];
  let num = 0, den = 0;
  for (const c of r.criteria) {
    const own = cards.find((k) => k.reviewer === c.owner)?.criteria.find((x) => x.id === c.id)
      ?? cards.flatMap((k) => k.criteria.map((x) => ({ ...x, reviewer: k.reviewer }))).find((x) => x.id === c.id);
    const raw = own ? Math.max(0, Math.min(10, own.score)) : null;
    const cap = lint.caps[c.id];
    const capped = raw === null ? null : cap !== undefined ? Math.min(raw, cap) : raw;
    per.push({ id: c.id, label: c.label, weight: c.weight, raw, capped, cap, reviewer: c.owner });
    if (capped !== null) { num += capped * c.weight; den += 10 * c.weight; }
  }
  const total = den ? Math.round((num / den) * 1000) / 10 : 0;
  const blockers = [...lint.blockers.map((b) => `[lint:${b.id}] ${b.detail}`), ...cards.flatMap((k) => k.blockers.map((b) => `[${k.reviewer}] ${b}`))];
  const humanOnly = blockers.some((b) => /placeholders|EXPERT INPUT|AUTHOR|REVIEWER|competitor|sign-off/i.test(b))
    && blockers.every((b) => /placeholders|EXPERT INPUT|AUTHOR|REVIEWER|competitor|sign-off/i.test(b));
  const passOk = total >= r.threshold && blockers.length === 0;
  const gain = history.length ? total - history[history.length - 1] : Infinity;
  let action: Decision["action"] = "revise";
  if (passOk) action = "publish_ready";
  else if (total >= r.threshold && humanOnly) action = "needs_human";
  else if (pass >= r.max_passes) action = "stop_max_passes";
  else if (history.length && gain < r.plateau_gain) action = "stop_plateau";
  // Fix list ordered by weighted points lost, lint fixes first (cheapest, deterministic).
  const lost = per.filter((p) => p.capped !== null).map((p) => ({ ...p, lost: (10 - (p.capped ?? 10)) * p.weight })).sort((a, b) => b.lost - a.lost);
  const fix_list = [
    ...lint.fix_list.filter((f) => !f.includes("(optional)")),
    ...lost.flatMap((p) => cards.flatMap((k) => k.criteria.filter((x) => x.id === p.id).flatMap((x) => x.fixes.map((f) => `[${p.id} -${p.lost}pts] ${f}`)))),
  ];
  return { total, threshold: r.threshold, pass: passOk, action, blockers, per_criterion: per, fix_list: [...new Set(fix_list)].slice(0, 40) };
}

if (import.meta.main) {
  const [asset, lintFile, ...cardFiles] = process.argv.slice(2);
  if (!asset || !lintFile) { console.error("Usage: bun scripts/score.ts <asset> <lint.json> <scorecard.json>..."); process.exit(1); }
  const lint = JSON.parse(readFileSync(lintFile, "utf8")) as LintResult;
  const cards = cardFiles.map((f) => JSON.parse(readFileSync(f, "utf8")) as Scorecard);
  console.log(JSON.stringify(decide(asset, cards, lint, 1), null, 2));
}
