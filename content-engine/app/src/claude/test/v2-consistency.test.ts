import { describe, expect, test } from "vitest";
import { readFileSync } from "node:fs";
import { checkCitations, checkFaq, checkFiller, checkJargon, checkSourceFigures } from "../v2/consistency";
import { applyEdits } from "../v2/edits";
import { PRODUCT_PAGES, isProductPage, productPage } from "../product-pages";

const refs = "\n\n## References\n\nCISA. (2026). Advisory on automated intrusions. https://www.cisa.gov/a\n\nNIST. (2025). Incident response guide. https://csrc.nist.gov/b\n";

describe("citations and the reference list agree", () => {
  test("a citation with no entry blocks; an entry nobody cites is a warning", () => {
    const md = `# T\n\nAlerts rose (CISA, 2026). Budgets fell (Verizon, 2026).${refs}`;
    const r = checkCitations(md);
    expect(r.filter((x) => x.rule === "orphan-citation").map((x) => x.excerpt)).toEqual(["(Verizon, 2026)"]);
    expect(r.filter((x) => x.rule === "uncited-reference")).toHaveLength(1);
    expect(r.find((x) => x.rule === "uncited-reference")!.excerpt).toContain("NIST");
  });
  test("matching pairs raise nothing, including two sources in one bracket and a wrong year", () => {
    expect(checkCitations(`# T\n\nA (CISA, 2026; NIST, 2025).${refs}`)).toEqual([]);
    expect(checkCitations(`# T\n\nA (CISA, 2024). B (NIST, 2025).${refs}`).map((x) => x.rule)).toEqual(["orphan-citation"]);
    expect(checkCitations("# T\n\nNo list here (CISA, 2026).")).toEqual([]);
  });
});

describe("the FAQ against the body", () => {
  const md = (q: string, a: string) => `# T\n\n## What Is Triage\n\nTriage sorts alerts. The exam runs 4 hours.\n\n## Frequently Asked Questions\n\n### ${q}\n\n${a}\n`;
  test("a question a section already answers is replaced", () => {
    expect(checkFaq(md("What is triage?", "Sorting alerts.")).map((x) => x.rule)).toEqual(["faq-repeat"]);
    expect(checkFaq(md("Do I need to code?", "A little helps."))).toEqual([]);
  });
  test("a figure the body never states is flagged; one it states is not", () => {
    expect(checkFaq(md("How long is the exam?", "It runs 6 hours.")).map((x) => x.rule)).toEqual(["faq-figure"]);
    expect(checkFaq(md("How long is the exam?", "It runs 4 hours."))).toEqual([]);
  });
});

describe("abbreviations for a reader who is not a specialist", () => {
  const text = "# T\n\nA security information and event management (SIEM) tool feeds the SOC. The MTTR falls when EDR and XDR agree. C|EH covers this. AI helps.";
  test("spelled-out terms, product marks and everyday abbreviations pass; the rest are counted", () => {
    const r = checkJargon(text, { specialist: false, known: ["Certified Ethical Hacker (C|EH)"] });
    expect(r).toHaveLength(1);
    expect(r[0]!.excerpt).toBe("SOC, MTTR, EDR, XDR");
    expect(r[0]!.severity).toBe("blocker");
  });
  test("one or two is a warning, and a specialist reader is not checked", () => {
    expect(checkJargon("# T\n\nThe SOC is busy.", { specialist: false })[0]!.severity).toBe("warning");
    expect(checkJargon(text, { specialist: true })).toEqual([]);
    expect(checkJargon("# T\n\nSOC stands for security operations center. The SOC is busy.", { specialist: false })).toEqual([]);
  });
});

describe("standing lines and source figures", () => {
  test("a section that holds only a standing line is removed", () => {
    const r = checkFiller("# News\n\n## Events\n\nNo updates this month.\n\n## Research\n\nThree new advisories were published, and each one changes how teams patch.\n");
    expect(r.map((x) => x.message)).toEqual([expect.stringContaining('"Events"')]);
  });
  test("a rewritten piece may state only the figures its source holds", () => {
    const source = "Our survey of 1,200 analysts found 42% automate triage. The program costs $999 and saves teams about 3 hours a week in review time.";
    expect(checkSourceFigures("42% of analysts automate triage.", source)).toEqual([]);
    expect(checkSourceFigures("Nearly 60% of analysts automate triage, saving $2.5 million.", source).map((x) => x.excerpt)).toEqual(["60%", "$2.5 million"]);
    expect(checkSourceFigures("60% do.", "short")).toEqual([]);
  });
});

describe("program pages", () => {
  test("every address is in the list read from the sitemap", () => {
    const listed = new Set((JSON.parse(readFileSync("../config/product-pages.json", "utf8")).pages as { url: string }[]).map((p) => p.url));
    for (const [code, url] of Object.entries(PRODUCT_PAGES)) expect(listed.has(url), `${code}: ${url}`).toBe(true);
  });
  test("a program with no page has none, and only listed pages count as program pages", () => {
    expect(productPage("ADG")).toBe("");
    expect(isProductPage("https://www.eccouncil.org/train-certify/certified-soc-analyst-csa")).toBe(true);
    expect(isProductPage("https://www.eccouncil.org/train-certify/ceh/")).toBe(false);
  });
  test("an edit may bring in an allowed link and no other", () => {
    const body = "Explore the program when you are ready.";
    const edit = (url: string) => [{ find: "Explore the program", replace: `Explore the [program](${url})` }];
    expect(applyEdits(body, edit("https://www.eccouncil.org/train-certify/certified-soc-analyst-csa/"), isProductPage).applied).toBe(1);
    expect(applyEdits(body, edit("https://example.com/x"), isProductPage).applied).toBe(0);
    expect(applyEdits(body, edit("https://www.eccouncil.org/train-certify/certified-soc-analyst-csa/")).applied).toBe(0);
  });
});
