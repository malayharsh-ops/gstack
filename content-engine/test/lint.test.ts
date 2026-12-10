import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { lint } from "../scripts/lint";

const strong = readFileSync(new URL("./fixtures/strong.md", import.meta.url), "utf8");
const weak = readFileSync(new URL("./fixtures/weak.md", import.meta.url), "utf8");
const opts = { format: "blog:seo", keyword: "kerberoasting detection", persona: "practitioner" as const, today: "2026-12-10" };
const check = (r: ReturnType<typeof lint>, id: string) => r.checks.find((c) => c.id === id)!;

describe("lint: strong draft", () => {
  const r = lint(strong, { ...opts, mode: "final" });
  test("answer capsule is 40 to 60 words", () => expect(check(r, "answer_capsule").pass).toBe(true));
  test("byline, reviewer and fresh date pass", () => {
    expect(check(r, "byline").pass).toBe(true);
    expect(check(r, "freshness").pass).toBe(true);
  });
  test("key takeaways and question headings pass", () => {
    expect(check(r, "key_takeaways").pass).toBe(true);
    expect(check(r, "question_h2s").pass).toBe(true);
  });
  test("every citation matches a reference", () => expect(check(r, "citations_matched").pass).toBe(true));
  test("no blockers", () => expect(r.blockers.map((b) => b.id)).toEqual([]));
  test("no aeo or aio caps", () => {
    expect(r.caps.aeo).toBeUndefined();
    expect(r.caps.aio).toBeUndefined();
  });
});

describe("lint: weak draft (the pattern seen in 17 production drafts)", () => {
  const r = lint(weak, { ...opts, mode: "final" });
  test("no capsule caps aeo at 5", () => {
    expect(check(r, "answer_capsule").pass).toBe(false);
    expect(r.caps.aeo).toBe(5);
  });
  test("no references caps geo at 4", () => expect(r.caps.geo).toBe(4));
  test("no byline caps aio", () => expect(r.caps.aio).toBeLessThanOrEqual(5));
  test("stale title year is caught", () => expect(check(r, "stale_year").pass).toBe(false));
  test("uncited statistic is caught", () => expect(check(r, "uncited_stats").pass).toBe(false));
  test("blocks guarantees, competitors, placeholders and stock AI phrasing", () => {
    const ids = r.blockers.map((b) => b.id);
    expect(ids).toContain("guarantees");
    expect(ids).toContain("competitor_mentions");
    expect(ids).toContain("placeholders");
    expect(ids).toContain("banned_phrases");
  });
  test("em dash is flagged", () => expect(check(r, "em_dash").pass).toBe(false));
  test("competitor block has no sign-off override", () => {
    const r2 = lint(weak, { ...opts, mode: "final", signoffs: { competitor_mentions: true } } as Parameters<typeof lint>[1]);
    expect(r2.blockers.map((b) => b.id)).toContain("competitor_mentions");
  });
  test("placeholders only warn in draft mode", () => {
    const r3 = lint(weak, { ...opts, mode: "draft" });
    expect(r3.checks.find((c) => c.id === "placeholders")!.severity).toBe("warn");
  });
});
