// Reads finished measurement runs back through the engine's own checks, with no model call: what the app
// measured on each final draft, which criteria held the score down, and what is left for a person.
// Run: MEASURE_OUT=<dir> INSPECT=blog/v2,resource/v2 npx vitest run --config vitest.measure.config.ts measure/inspect.measure.ts
import { test } from "vitest";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { installFakeRuntime } from "../src/claude/test/fake-runtime";

installFakeRuntime({ sample: (async () => { throw new Error("inspect makes no model calls"); }) as any });

test("inspect", async () => {
  const out = process.env["MEASURE_OUT"]!;
  const { deriveProfile } = await import("../src/claude/v2/profile");
  const gates = await import("../src/claude/v2/gates");
  const { rubricFor } = await import("../src/claude/v2/rubric");
  const { aggregate } = await import("@/lib/scoring");
  const { assetClassOf } = await import("@/data/rubrics");
  const { readingLevel } = await import("@/lib/editorial");
  const { isQuestion } = await import("@/lib/keywords");
  const runner = await import("../src/claude/v2/runner");
  const { lintContent } = await import("@/lib/brand-lint");
  const { lintSearchReady } = await import("@/lib/search-ready");
  const { lintEditorial, certificationNames } = await import("@/lib/editorial");
  const { PRODUCTS } = await import("@/data/products");
  const { planKeywords } = await import("../src/claude/v2/keywords");
  const faults: Record<string, unknown> = {};
  for (const key of (process.env["INSPECT"] ?? "blog/v2").split(",")) {
    const file = join(out, key, "item.json");
    if (!existsSync(file)) { console.log(`\n=== ${key}: no item.json`); continue; }
    const d = JSON.parse(readFileSync(file, "utf8"));
    const item = d.item;
    const who = String(d.brief?.persona ?? "");
    const level = readingLevel(d.personaLevel ?? (/ciso|leader|director|executive/i.test(who) ? "leader" : /analyst|engineer|tester|practitioner/i.test(who) ? "practitioner" : "beginner"));
    const keywords = (item.keywords ?? []) as string[];
    const profile = deriveProfile({ type: item.content_type, subtype: item.subtype, level, brief: item.brief ?? "", title: item.title ?? "", primaryKeyword: keywords.find((k) => !isQuestion(k)) ?? "", product: item.product ?? "" });
    const report = runner.gatesFor(item, level);
    console.log(`\n=== ${key} (${item.content_type}/${item.subtype}, reader ${level}, lane ${profile.lane}, words ${JSON.stringify(profile.words)}, technical ${profile.technical}, code ${JSON.stringify(profile.code)})`);
    console.log("fix blockers:", report.fixBlockers.map((f) => `${f.rule}: ${f.message.slice(0, 110)}`));
    console.log("human gates:", report.humanGates.map((f) => `${f.rule}(${f.severity})`).join(", "), "| warnings:", report.warnings.map((w) => w.rule).join(", "));
    const rubric = rubricFor(assetClassOf(item.content_type, item.subtype), null, profile);
    const last = (d.passes ?? []).at(-1);
    if (last) {
      const agg = aggregate(last.scorecards, rubric);
      const rows = rubric.criteria.filter((c) => agg.perCriterion[c.id] !== undefined).map((c) => `${c.id} ${agg.perCriterion[c.id]} (w${c.weight})`);
      console.log(`last pass ${last.pass_no}: total ${agg.total}; ${rows.join(", ")}`);
    }
    console.log("measured:", gates.measured(runner.gateInput(item, level), report).join(" | "));
    // The same yardstick for every engine version: the checks the original app shipped with, run on the final
    // draft. The byline is left out (a person supplies it), and keywords are the ones that fit the title.
    const body = String(item.body ?? "");
    const kws = planKeywords(item);
    const old = [...lintContent(body), ...lintSearchReady(body, [kws.primary, ...kws.secondary].filter(Boolean)), ...lintEditorial(body, { longForm: ["blog", "resource", "adg"].includes(item.content_type), level, products: certificationNames(PRODUCTS.filter((p) => p.code === item.product)).filter((n) => n && n !== "EC-Council"), entities: [] })]
      .filter((l) => l.severity === "blocker" && l.rule !== "experience");
    const byRule: Record<string, number> = {};
    for (const l of old) byRule[l.rule] = (byRule[l.rule] ?? 0) + 1;
    const madeUpByline = /^\*{0,2}(?:By|Author:)\s+\S+/im.test(body) && !item.outputs?.["v2:byline"];
    const placeholders = (body.match(/\[(?:VERIFY|EXPERT INPUT|AUTHOR|REVIEWER|LINK)[^\]]*\]/gi) ?? []).length;
    const promised = gates.promises(body).length;
    faults[key] = { words: (body.match(/\S+/g) ?? []).length, blockers: old.length, byRule, placeholders, madeUpByline, promised };
    console.log("original checks on the final draft:", JSON.stringify(faults[key]));
  }
  writeFileSync(join(out, "faults.json"), JSON.stringify(faults, null, 1));
}, 600_000);
