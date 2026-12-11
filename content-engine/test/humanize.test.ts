import { describe, expect, test } from "bun:test";
import { factGuard, hygiene, scanTells } from "../scripts/humanize";
import { lint } from "../scripts/lint";

describe("humanize: pattern scan", () => {
  test("flags strong tells on one sighting", () => {
    const r = scanTells("# T\n\nIt's not just a tool, it's a mindset. Let's dive in. Let that sink in.\n");
    expect(r.strong).toBeGreaterThanOrEqual(3);
    expect(r.hits.map((h) => h.section)).toEqual(expect.arrayContaining([1, 2, 4]));
  });

  test("ignores code blocks, inline code and quotes", () => {
    const r = scanTells("# T\n\n```\nlet's dive in\n```\n\n`let that sink in`\n\n> Let's dive in, said the vendor.\n\nPlain sentence here.\n");
    expect(r.strong).toBe(0);
  });

  test("finds title case headings and curly quotes", () => {
    const r = scanTells("# T\n\n## Protect Accounts And Devices\n\nHe said “hi”.\n");
    expect(r.hits.map((h) => h.id)).toEqual(expect.arrayContaining(["title_case_heading", "curly_quotes"]));
  });

  test("lint fails ai_tells and caps voice", () => {
    const l = lint("# Kerberoasting detection\n\nHere's the thing. It's not just an attack, it's a lesson.\n", { format: "blog:seo", mode: "draft" });
    expect(l.checks.find((c) => c.id === "ai_tells")?.pass).toBe(false);
    expect(l.caps.voice).toBeLessThanOrEqual(7);
  });
});

describe("humanize: hygiene", () => {
  test("removes invisible characters and normalizes exotic spaces", () => {
    const dirty = "Pass​word policy‮ \u{E0041}ok";
    const r = hygiene(dirty);
    expect(r.invisible).toBe(3);
    expect(r.spaces).toBe(1);
    expect(r.clean).toBe("Password policy ok");
  });

  test("lint blocks invisible characters in final mode", () => {
    const l = lint("# T\n\nA​b\n", { format: "blog:seo", mode: "final" });
    expect(l.blockers.map((b) => b.id)).toContain("invisible_chars");
  });
});

describe("humanize: fact guard", () => {
  const before = "# T\n\n## A\n\nAbout 74% of breaches involve people (Verizon, 2025). See CVE-2024-3400 and T1558.003 for C|EH learners. [EXPERT INPUT: lab note]\n\n```bash\nnmap -sV 10.0.0.1\n```\n\nhttps://example.org/report\n";
  test("accepts a rewrite that keeps every protected item", () => {
    const after = before.replace("About 74% of breaches involve people", "People are involved in about 74% of breaches");
    expect(factGuard(before, after).ok).toBe(true);
  });
  test("rejects a rewrite that drops a number, citation, CVE or code", () => {
    const after = "# T\n\n## A\n\nMost breaches involve people. See T1558.003 for C|EH learners. [EXPERT INPUT: lab note]\n\n```bash\nnmap 10.0.0.1\n```\n\nhttps://example.org/report\n";
    const g = factGuard(before, after);
    expect(g.ok).toBe(false);
    expect(g.missing.join(" ")).toContain("74%");
    expect(g.missing.join(" ")).toContain("(Verizon, 2025)");
    expect(g.missing.join(" ")).toContain("CVE-2024-3400");
    expect(g.missing).toContain("code blocks changed");
  });
  test("protects APA no-date citations", () => {
    const b = "Text (CISA, n.d.-a). More (NIST, n.d.).";
    expect(factGuard(b, "Text. More (NIST, n.d.).").missing).toContain("citations: (CISA, n.d.-a)");
  });
});
