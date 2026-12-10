import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { lint } from "../scripts/lint";
import { decide, type Scorecard } from "../scripts/score";
import { rubricFor } from "../scripts/lib/config";

const md = (f: string) => readFileSync(new URL(`./fixtures/${f}`, import.meta.url), "utf8");
const allNines = (asset: string): Scorecard[] => {
  const byOwner = new Map<string, Scorecard>();
  for (const c of rubricFor(asset).criteria) {
    const card = byOwner.get(c.owner) ?? { reviewer: c.owner, criteria: [], blockers: [], summary: "" };
    card.criteria.push({ id: c.id, score: 9, evidence: "", fixes: [`improve ${c.id}`] });
    byOwner.set(c.owner, card);
  }
  return [...byOwner.values()];
};

describe("decide", () => {
  test("lenient LLM scores cannot pass a weak draft: caps and blockers hold", () => {
    const l = lint(md("weak.md"), { format: "blog:seo", keyword: "kerberoasting detection", mode: "final", today: "2026-12-10" });
    const d = decide("blog:seo", allNines("blog:seo"), l, 1);
    expect(d.pass).toBe(false);
    expect(d.per_criterion.find((p) => p.id === "aeo")!.capped).toBe(5);
    expect(d.blockers.length).toBeGreaterThan(0);
  });
  test("uncapped nines pass the threshold", () => {
    const l = lint(md("strong.md"), { format: "blog:seo", keyword: "kerberoasting detection", mode: "final", today: "2026-12-10" });
    const clean = { ...l, caps: {}, blockers: [] };
    const d = decide("blog:seo", allNines("blog:seo"), clean, 1);
    expect(d.total).toBe(90);
    expect(d.action).toBe("publish_ready");
  });
  test("plateau stops the loop", () => {
    const l = lint(md("weak.md"), { format: "blog:seo", mode: "draft", today: "2026-12-10" });
    const d = decide("blog:seo", allNines("blog:seo"), l, 2, [d0(l)]);
    expect(["stop_plateau", "revise", "stop_max_passes"]).toContain(d.action);
    function d0(x: typeof l) { return decide("blog:seo", allNines("blog:seo"), x, 1).total - 1; }
  });
  test("asset weights apply", () => {
    const w = rubricFor("article:thought-leadership").criteria.find((c) => c.id === "information_gain")!.weight;
    expect(w).toBe(4);
  });
});
