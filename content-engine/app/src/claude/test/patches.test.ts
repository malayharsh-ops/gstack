import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { PATCHES, applyPatches, patchedFiles, patchesFor } from "../patches";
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
  test("every patch says why", () => { for (const p of patchesFor(true)) expect(p.why.length).toBeGreaterThan(10); });
});

describe("the import from the earlier app is off unless the build asks for it", () => {
  const shell = "src/routes/__root.tsx";
  const source = readFileSync(join(root, shell), "utf8");
  test("this run is a default one", () => { expect(process.env["CE_LOVABLE_IMPORT"]).not.toBe("1"); expect(PATCHES).toEqual(patchesFor(false)); });
  test("by default the page menu has no import entry and no patch belongs to it", () => {
    expect(patchesFor(false).some((p) => p.importOnly)).toBe(false);
    const page = applyPatches(shell, source, patchesFor(false));
    expect(page).not.toContain("/import");
    expect(page).not.toContain("DatabaseZap");
    expect(page).toContain("to: \"/guide\"");
  });
  test("asked for, its two patches still match exactly once and add the entry after the guide", () => {
    expect(patchesFor(true).length).toBe(patchesFor(false).length + 2);
    const page = applyPatches(shell, source, patchesFor(true));
    expect(page).toContain("{ to: \"/import\", label: \"Import from Lovable\", icon: DatabaseZap }");
    expect(page.indexOf("to: \"/import\"")).toBeGreaterThan(page.indexOf("to: \"/guide\""));
  });
  test("every other patched file is the same with and without it", () => {
    for (const f of patchedFiles().filter((x) => x !== shell)) {
      const src = readFileSync(join(root, f), "utf8");
      expect(applyPatches(f, src, patchesFor(true)), f).toBe(applyPatches(f, src, patchesFor(false)));
    }
  });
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
