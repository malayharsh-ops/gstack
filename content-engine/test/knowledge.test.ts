import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { buildIndex, buildPack, chunkText, collect, dedupeLines, search, tokenize } from "../scripts/knowledge";

const DIR = join(import.meta.dir, "fixtures", "knowledge");
const ix = buildIndex(collect(DIR));

describe("knowledge library", () => {
  test("tokenizer folds credential pipes", () => {
    expect(tokenize("C|EH and E|CIH")).toEqual(["ceh", "ecih"]);
  });

  test("chunks respect the size budget", () => {
    const text = Array.from({ length: 40 }, (_, i) => `Paragraph ${i} ${"word ".repeat(40)}`).join("\n\n");
    for (const c of chunkText(text, 600)) expect(c.length).toBeLessThan(1000);
  });

  test("dedupes repeated capture lines", () => {
    expect(dedupeLines("NAV\nNAV\nNAV\nBody")).toBe("NAV\nBody");
  });

  test("collects every segment from the fixture", () => {
    expect(new Set(ix.chunks.map((c) => c.segment))).toEqual(new Set(["style", "framework", "product", "persona", "research", "authority"]));
  });

  test("search filters by segment and ranks the right doc first", () => {
    const hits = search(ix, "minimum controls for agentic AI", { segments: ["framework", "style"] });
    expect(hits[0].title).toBe("Agent controls framework");
    expect(hits.every((h) => ["framework", "style"].includes(h.segment))).toBe(true);
  });

  test("stale research sinks below fresh research", () => {
    const hits = search(ix, "prompt injection agent tools study", { segments: ["research"], today: "2026-12-10" });
    expect(hits[0].url).toBe("https://example.org/fresh");
  });

  test("pack picks persona by reading level and product by topic", () => {
    const p = buildPack({ dir: DIR, topic: "AI governance for the board", keyword: "AI governance", format: "whitepaper", persona: "executive", today: "2026-12-10" });
    expect(p.persona).toBe("Exec Eli");
    expect(p.products).toContain("CCISO");
    expect(p.markdown).toContain("## Authority sources to prefer");
  });

  test("explicit persona and product codes win", () => {
    const p = buildPack({ dir: DIR, topic: "anything", keyword: "x", format: "blog:seo", persona: "executive", personaName: "Analyst Ana", products: ["CSA"], today: "2026-12-10" });
    expect(p.persona).toBe("Analyst Ana");
    expect(p.products).toEqual(["CSA"]);
  });
});
