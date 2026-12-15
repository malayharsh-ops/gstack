import { describe, expect, test } from "bun:test";
import { place, renderSvg, validate, type InfographicSpec } from "../scripts/infographic";
import { buildJsonLd, faqPairs } from "../scripts/jsonld";
import { readFileSync } from "node:fs";

const spec = (n: number, extra: Partial<InfographicSpec> = {}): InfographicSpec => ({
  section: `Section ${n}`, template: "takeaways", headline: "Three moves that cut risk", items: [{ label: "Harden accounts" }, { label: "Alert on RC4" }],
  filename: `kerberoasting-detection-${n}`, alt: "Three numbered Kerberoasting detection moves that reduce credential theft risk", caption: "c", title: "t", tags: ["kerberoasting"], ...extra,
});

describe("infographics", () => {
  test("more than 3 is rejected for blogs", () => expect(validate([1, 2, 3, 4].map((n) => spec(n)), 3, "kerberoasting detection")[0]).toContain("allows 3"));
  test("3-second rule: long headline and wordy image are rejected", () => {
    const errs = validate([spec(1, { headline: "This headline is far too long to read in three seconds", items: [{ label: "word ".repeat(30) }] })], 3);
    expect(errs.join(" ")).toContain("headline over 8 words");
    expect(errs.join(" ")).toContain("3 seconds");
  });
  test("numbers need a source line", () => expect(validate([spec(1, { template: "stat", items: [{ label: "x", value: "67%" }] })], 3).join(" ")).toContain("source"));
  test("svg carries accessible title and desc", () => {
    const svg = renderSvg(spec(1));
    expect(svg).toContain("<title");
    expect(svg).toContain("<desc");
    expect(svg).toContain("#d91f26");
  });
  test("placed directly under its H2", () => {
    const md = "# T\n\n## Section 1\n\nBody.";
    const out = place(md, [spec(1)]).md.split("\n");
    expect(out[3]).toBe("");
    expect(out[4]).toContain("kerberoasting-detection-1.webp");
  });
});

describe("json-ld", () => {
  const md = readFileSync(new URL("./fixtures/strong.md", import.meta.url), "utf8");
  test("FAQ pairs come from visible text", () => expect(faqPairs(md).length).toBe(3));
  test("graph has Article with credentialed author and FAQPage", () => {
    const g = buildJsonLd({ markdown: md, format: "blog:seo", url: "https://example.org/a/", description: "d", keywords: ["k"], author: { name: "Jordan Lee", credentials: ["C|EH"] }, datePublished: "2026-12-01", dateModified: "2026-12-01", infographics: [spec(1)] })["@graph"] as Record<string, unknown>[];
    const art = g.find((n) => n["@type"] === "Article")!;
    expect((art.author as Record<string, unknown>).hasCredential).toBeDefined();
    expect(g.some((n) => n["@type"] === "FAQPage")).toBe(true);
    expect((art.image as unknown[]).length).toBe(1);
  });
});
