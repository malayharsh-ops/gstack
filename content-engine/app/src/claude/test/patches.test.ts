import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { PATCHES, applyPatches, patchedFiles } from "../patches";
import { mentionsCompetitor } from "../research-core";

const root = join(__dirname, "..", "..", "..");
const built = (f: string) => applyPatches(f, readFileSync(join(root, f), "utf8"));

describe("Claude app patches over the verbatim Lovable source", () => {
  test.each(patchedFiles())("%s: every patch matches exactly once", (f) => {
    expect(() => built(f)).not.toThrow();
  });
  test("no shipped data or prompt names a competitor as a benchmark or source", () => {
    for (const f of ["src/data/content-types.ts", "src/data/glossary.ts", "src/data/rubrics.ts", "src/data/agents.ts", "src/lib/chat.functions.ts"]) {
      const offending = built(f).split("\n").filter((l) => mentionsCompetitor(l) && !/Offensive security|offensive security/.test(l));
      expect(offending, f).toEqual([]);
    }
  });
  test("every patch says why", () => { for (const p of PATCHES) expect(p.why.length).toBeGreaterThan(10); });
});

describe("competitor matcher follows config/competitors.json", () => {
  test("case-sensitive names match only in their exact case", () => {
    expect(mentionsCompetitor("a SANS course")).toBe(true);
    expect(mentionsCompetitor("a sans-serif font")).toBe(false);
  });
  test("allowed sources and EC-Council products are not blocked", () => {
    expect(mentionsCompetitor("CISA advisories")).toBe(false);
    expect(mentionsCompetitor("C|SA analysts")).toBe(false);
  });
  test("other names match in any case", () => {
    expect(mentionsCompetitor("ceh vs comptia security+")).toBe(true);
  });
});
