import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FORMAT_MAP, buildBundle, lovableStatus, writeBundle } from "../scripts/bundle";

function fakeRun(over: Record<string, unknown> = {}) {
  const dir = mkdtempSync(join(tmpdir(), "bundle-"));
  const w = (f: string, s: string) => { mkdirSync(join(dir, f, ".."), { recursive: true }); writeFileSync(join(dir, f), s); };
  w("manifest.json", JSON.stringify({
    id: "2026-12-10-kerberoasting", format: "blog:seo", topic: "Kerberoasting detection", persona: "practitioner", personaName: "SOC Analyst Sofia",
    keyword: "kerberoasting detection", secondary: ["kerberos ticket"], productCodes: ["CSA", "CTIA"], status: "publish_ready",
    passes: [{ n: 1, total: 74, action: "revise", blockers: 1 }, { n: 2, total: 86, action: "publish_ready", blockers: 0 }], ...over,
  }));
  w("02-brief.md", "# Brief\nAngle: detection first.");
  w("03-sources.json", JSON.stringify({ sources: [{ org: "MITRE", year: 2025, title: "T1558.003", url: "https://attack.mitre.org/techniques/T1558/003/" }, { org: "SANS", year: 2024, title: "Poster", url: "https://www.sans.org/posters/x" }] }));
  w("04-draft-p1.md", "draft one");
  w("04-draft-p2.md", "draft two");
  w("06-reviews-p1/guardian.json", JSON.stringify({ reviewer: "guardian", criteria: [], blockers: ["x"], summary: "" }));
  w("06-reviews-p2/guardian.json", JSON.stringify({ reviewer: "guardian", criteria: [], blockers: [], summary: "ok" }));
  w("07-decision-p1.json", JSON.stringify({ total: 74.4, threshold: 85, pass: false, per_criterion: [] }));
  w("07-decision-p2.json", JSON.stringify({ total: 86.2, threshold: 85, pass: true, per_criterion: [{ id: "accuracy", raw: 9 }] }));
  w("final/article.md", "# Kerberoasting detection\n\n## Key takeaways\ntext\n\n## How Kerberoasting works\ntext\n\n## References\n");
  w("final/metadata.json", JSON.stringify({ title: "Kerberoasting detection guide", meta_description: "d", slug: "kerberoasting-detection", internal_links: [] }));
  w("final/jsonld.json", "{}");
  w("final/lint-final.json", JSON.stringify({ blockers: [], metrics: { passed: 30, total: 30 } }));
  w("final/infographics/plan.json", JSON.stringify({ infographics: [{ section: "How Kerberoasting works", template: "flow", headline: "Four steps to a cracked ticket", items: [{ label: "Request" }], filename: "kerberoasting-detection-flow", alt: "Flow of a Kerberoasting attack", caption: "c", title: "t", tags: ["kerberos"] }] }));
  w("final/infographics/kerberoasting-detection-flow.webp", "x");
  return dir;
}

describe("lovable bundle", () => {
  test("every engine format maps to a Lovable type", () => {
    const formats = Object.keys(JSON.parse(readFileSync(join(import.meta.dir, "..", "config", "formats.json"), "utf8"))).filter((k) => !k.startsWith("_"));
    for (const f of formats) expect(FORMAT_MAP[f]).toBeDefined();
  });

  test("status mapping sends finished runs to review", () => {
    expect(lovableStatus("publish_ready")).toBe("review");
    expect(lovableStatus("needs_human")).toBe("review");
    expect(lovableStatus("needs_revision")).toBe("draft");
  });

  test("maps item, passes and visuals to the app's columns", () => {
    const b = buildBundle(fakeRun(), "2026-12-10T00:00:00Z");
    const item = b.content_item as any;
    expect(item.content_type).toBe("blog");
    expect(item.subtype).toBe("seo");
    expect(item.product).toBe("CSA");
    expect(item.extra_products).toEqual(["CTIA"]);
    expect(item.status).toBe("review");
    expect(item.pass_no).toBe(2);
    expect(item.title).toBe("Kerberoasting detection guide");
    expect(b.content_passes.map((p: any) => [p.pass_no, p.aggregate, p.passed])).toEqual([[1, 74, false], [2, 86, true]]);
    const v = b.content_visuals[0] as any;
    expect(v.section_index).toBe(1);
    expect(v.image_path).toBe("infographics/kerberoasting-detection-flow.webp");
    expect(b.files).toContain("final/infographics/kerberoasting-detection-flow.webp");
  });

  test("competitor sources never leave the engine", () => {
    const b = buildBundle(fakeRun());
    const text = JSON.stringify(b.content_item);
    expect(text).not.toContain("sans.org");
    expect(text).toContain("attack.mitre.org");
    expect(b.notes.some((n) => n.includes("Competitor filter"))).toBe(true);
  });

  test("notes a missing author and an unfinished run", () => {
    const b = buildBundle(fakeRun({ status: "needs_revision" }));
    expect((b.content_item as any).status).toBe("draft");
    expect(b.notes.join(" ")).toContain("[AUTHOR]");
    expect(b.notes.join(" ")).toContain("needs_revision");
  });

  test("writes final/lovable-bundle.json", () => {
    const dir = fakeRun();
    writeBundle(dir);
    expect(existsSync(join(dir, "final", "lovable-bundle.json"))).toBe(true);
  });
});
