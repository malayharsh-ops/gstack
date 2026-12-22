// The deterministic layer of the restructured pipeline, tested against the faults the team's reviewers
// found by hand: a student piece full of scripts, a figure no source states, an invented link, a
// certification pitch in the first lines, a "validated" script that was never run.
import { describe, expect, test } from "vitest";
import { deriveProfile, intentOf, profileRules, wordsFromBrief } from "../v2/profile";
import { checkDraft, contractBrief, metaOf, parseContract, repairContract, validateContract, type Contract } from "../v2/contract";
import { buildPack, checkEvidence, citeYears, evidenceBrief, onSubject, parseLedger, subjectOf, suppliedSources, unstatedStats, type Evidence } from "../v2/evidence";
import { voiceReport } from "../v2/voice";
import { checkCode, codeBlocks } from "../v2/code";
import { canWaive, deterministicCards, findingKey, fixList, listingReport, measured, runGates } from "../v2/gates";
import { COMPETITORS } from "@/lib/brand-lint";
import { exportChecks } from "@/lib/export-checks";
import { rubricFor, scorecardAsk } from "../v2/rubric";
import { activeKeywords, carries, planKeywords, sharesSubject } from "../v2/keywords";
import { applyEdits, parseEdits } from "../v2/edits";
import { checkFormat } from "../v2/format";
import { holdToContract } from "../v2/rubric";

const student = deriveProfile({ type: "blog", subtype: "seo", level: "beginner", title: "Will AI Replace Cybersecurity Jobs?", brief: "For students. 1,500 to 1,800 words.", product: "CEH" });
const analyst = deriveProfile({ type: "resource", subtype: "guide", level: "practitioner", title: "Ransomware Incident Response Playbook", brief: "", product: "ECIH" });
const leader = deriveProfile({ type: "adg", subtype: "explainer", level: "leader", title: "What Is the ADG AI Governance Framework?", brief: "", product: "ADG" });
const social = deriveProfile({ type: "amplify", subtype: "social-pack", level: "beginner", title: "Social pack", brief: "", product: "CEH" });

describe("depth profile", () => {
  test("a student blog takes no code, a practitioner guide does, and derived formats skip planning", () => {
    expect(student.code.blocks).toBe(0);
    expect(student.technical).toBe("light");
    expect(student.words).toEqual([1500, 1800]);
    expect(student.faq).toBe(4);
    expect(student.product).toBe(true);
    expect(analyst.code.blocks).toBe(5);
    expect(analyst.technical).toBe("full");
    expect(leader.technical).toBe("none");
    expect(social.lane).toBe("derived");
    expect(profileRules(student)).toContain("CODE: none");
  });
  test("a student who asks for a command gets one short block", () => {
    const p = deriveProfile({ type: "blog", subtype: "seo", level: "beginner", title: "x", brief: "Include one safe command to try.", product: "CEH" });
    expect(p.code).toEqual({ blocks: 1, lines: 12 });
  });
  test("search intent is read from the title", () => {
    expect(intentOf("Will AI Replace Cybersecurity Jobs?")).toBe("question");
    expect(intentOf("Best Digital Forensics Certifications in 2027")).toBe("comparison");
    expect(intentOf("How to Build an Incident Response Plan")).toBe("how-to");
    expect(intentOf("Ethical Hacking Course Cost")).toBe("commercial");
  });
  test("the brief's word count wins", () => {
    expect(wordsFromBrief("about 800 words")).toEqual([680, 920]);
    expect(wordsFromBrief("no more than 1,200 words")).toEqual([0, 1200]);
    expect(wordsFromBrief("make it punchy")).toBeNull();
  });
});

const plan: Contract = {
  intent: "question", reader_question: "Will AI take entry-level security jobs?", h1: "Will AI Replace Cybersecurity Jobs?", primary_keyword: "will ai replace cybersecurity jobs",
  direct_answer: "No. AI automates repetitive tasks such as alert sorting and log review, and it raises demand for people who can direct, check and question it. Entry-level work is changing, not vanishing, and the skills that stay valuable are the ones you can start building now.",
  sections: [
    { h2: "What AI Already Does in Security Work", proves: "which tasks are automated", words: 300, elements: ["example"] },
    { h2: "Which Skills Stay in Demand?", proves: "judgment stays human", words: 350, elements: ["table"] },
    { h2: "How Entry-Level Roles Are Changing", proves: "roles shift", words: 350, elements: ["example"] },
    { h2: "What to Learn Next", proves: "a starting path", words: 300, elements: ["steps"] },
  ],
  faq: ["Will AI replace SOC analysts?", "Is cybersecurity still a good career?", "Do I need to code?", "Which skills should I learn first?"],
  certification: [{ section: "How Entry-Level Roles Are Changing", angle: "C|EH covers AI-assisted reconnaissance" }],
  cta: "Explore the C|EH program", entities: ["SOC", "triage"], evidence_needed: ["share of alerts automated"],
  meta_title: "Will AI Replace Cybersecurity Jobs? A Student Guide", meta_description: "AI is changing entry-level security work, not ending it. See which tasks are automated, which skills stay in demand and what to learn next.", slug: "will-ai-replace-cybersecurity-jobs",
};

describe("content contract", () => {
  test("parses the Strategist's JSON and keeps the brief apart", () => {
    const c = parseContract(`Angle: reassure.\n\n\`\`\`json\n${JSON.stringify(plan)}\n\`\`\``);
    expect(c?.sections).toHaveLength(4);
    expect(c?.intent).toBe("question");
    expect(parseContract("no json here")).toBeNull();
    expect(contractBrief(plan)).toContain("## Which Skills Stay in Demand?");
  });
  test("a sound plan validates clean", () => {
    expect(validateContract(plan, student, { productNames: ["C|EH"] }).filter((i) => i.severity === "blocker")).toEqual([]);
  });
  test("planning faults are caught before any drafting tokens are spent", () => {
    const comparison = validateContract({ ...plan, intent: "comparison", sections: plan.sections.map((s) => ({ ...s, elements: [] })) }, student);
    expect(comparison.some((i) => i.rule === "intent" && i.severity === "blocker")).toBe(true);
    const pitch = validateContract({ ...plan, certification: [{ section: "What AI Already Does in Security Work", angle: "x" }] }, student);
    expect(pitch.some((i) => i.rule === "certification" && i.severity === "blocker")).toBe(true);
    const scripted = { ...plan, sections: plan.sections.map((s, i) => (i === 1 ? { ...s, elements: ["code"] } : s)) };
    expect(validateContract(scripted, student).some((i) => i.rule === "code")).toBe(true);
    expect(validateContract(repairContract(scripted, student), student).some((i) => i.rule === "code")).toBe(false);
    expect(validateContract({ ...plan, faq: ["one?"] }, student).some((i) => i.rule === "faq")).toBe(true);
  });
  const body = (extra = "", cert = "The Certified Ethical Hacker (C|EH) program teaches this.") => `# Will AI Replace Cybersecurity Jobs?\n\nNo. AI takes the repetitive work.\n\n## What AI Already Does in Security Work\n\n${"Plain words here. ".repeat(60)}\n\n## Which Skills Stay in Demand?\n\n${"Judgment matters. ".repeat(60)}\n\n## How Entry-Level Roles Are Changing\n\n${"Roles shift. ".repeat(60)} ${cert}\n\n## What to Learn Next\n\n${"Start small. ".repeat(60)}\n${extra}\n## Frequently Asked Questions\n\n### Will AI replace SOC analysts?\nNo.\n\n### Is cybersecurity still a good career?\nYes.\n\n### Do I need to code?\nA little.\n\n### Which skills should I learn first?\nNetworking.\n`;
  const loose = { ...student, words: null };
  test("the draft is held to the plan", () => {
    expect(checkDraft(body(), plan, loose, { productNames: ["C|EH"] }).filter((i) => i.severity === "blocker")).toEqual([]);
    const drifted = checkDraft(body("\n## Automated Threat Execution and the Evolving Attack Surface\n\ntext\n\n## Building an AI Security Lab\n\ntext\n"), plan, loose, { productNames: ["C|EH"] });
    expect(drifted.find((i) => i.rule === "topic-drift")?.severity).toBe("blocker");
    const dropped = checkDraft(body().replace("## Which Skills Stay in Demand?", "## Something Else Entirely About Tools"), plan, loose, { productNames: ["C|EH"] });
    expect(dropped.some((i) => i.rule === "section-missing")).toBe(true);
  });
  test("a certification that only shows up at the end is a blocker, and so is a thin FAQ", () => {
    const endOnly = body("", "").replace("Start small. ".repeat(60), `${"Start small. ".repeat(60)} Explore C|EH.`);
    expect(checkDraft(endOnly, plan, loose, { productNames: ["C|EH"] }).some((i) => i.rule === "certification" && i.severity === "blocker")).toBe(true);
    const thin = body().replace(/### Do I need to code\?[\s\S]*$/, "");
    expect(checkDraft(thin, plan, loose, { productNames: ["C|EH"] }).some((i) => i.rule === "faq")).toBe(true);
  });
  test("length is held to the brief", () => {
    expect(checkDraft(body(), plan, { ...student, words: [1500, 1800] }, { productNames: ["C|EH"] }).some((i) => i.rule === "length" && i.severity === "blocker")).toBe(true);
  });
  test("a draft that runs long is told how much to cut and which sections ran past their plan", () => {
    const tight = { ...plan, sections: plan.sections.map((x) => ({ ...x, words: 60 })) };
    const issue = checkDraft(body(), tight, { ...student, words: [0, 300] }, { productNames: ["C|EH"] }).find((i) => i.rule === "length")!;
    expect(issue.message).toMatch(/Cut at least \d+ words\./);
    expect(issue.message).toMatch(/Furthest past their plan: "[^"]+" has \d+ words \(plan 60\)/);
    expect(issue.message).toContain("never a sourced fact");
  });
});

const pack = buildPack([
  { kind: "research", title: "Agentic offensive frameworks advisory", publisher: "CISA", url: "https://www.cisa.gov/news-events/alerts/2026/11/30/defending", year: "2026", text: "The advisory describes 14 observed intrusions and recommends human approval for high-impact actions." },
  { kind: "authority", title: "NIST AI Risk Management Framework", publisher: "NIST", url: "https://www.nist.gov/itl/ai-risk-management-framework", year: "", text: "Framework for managing AI risk." },
  { kind: "research", title: "CompTIA says jobs grow", publisher: "CompTIA", url: "https://www.comptia.org/x", year: "2026", text: "x" },
  { kind: "research", title: "Duplicate", publisher: "CISA", url: "https://cisa.gov/news-events/alerts/2026/11/30/defending/", year: "2026", text: "dup" },
]);
const evidence: Evidence = { sources: pack, claims: [{ id: "C1", text: "CISA describes 14 observed intrusions.", source: "S1" }], gaps: [], notes: "" };

describe("evidence pack", () => {
  test("competitor sources and duplicates never enter the pack", () => {
    expect(pack.map((s) => s.publisher)).toEqual(["CISA", "NIST"]);
  });
  test("links pasted into the brief become citable sources", () => {
    const s = suppliedSources("1. IBM Cost of a Data Breach Report 2026 (https://www.ibm.com/reports/data-breach)\nAverage cost fell to USD 4.44 million.");
    expect(s[0]).toMatchObject({ kind: "supplied", url: "https://www.ibm.com/reports/data-breach", year: "2026" });
    expect(s[0]!.title).toContain("IBM Cost of a Data Breach");
  });
  test("a claim whose figure is not in its source is dropped from the ledger", () => {
    const l = parseLedger('```json\n{"claims":[{"text":"CISA describes 14 observed intrusions.","source":"S1"},{"text":"Automation contains breaches 98 days faster.","source":"S1"},{"text":"NIST says 60% of firms use AI.","source":"S2"},{"text":"The framework covers AI risk.","source":"S2"},{"text":"x","source":"S9"}],"gaps":["breach cost"]}\n```', pack);
    expect(l.claims.map((c) => c.text)).toEqual(["CISA describes 14 observed intrusions.", "The framework covers AI risk."]);
    expect(l.dropped).toHaveLength(3);
    expect(l.gaps).toEqual(["breach cost"]);
  });
  test("a figure no source states and a link outside the pack are blockers, with no model call", () => {
    const md = "# T\n\nOrganizations that deploy security AI contain data breaches 98 days faster and save USD 2.22 million (IBM, 2024).\n\nSee [the study](https://example.com/made-up-study). CISA describes 14 observed intrusions (CISA, 2026).\n\nExplore [student programs](https://www.eccouncil.org/academia/).\n\n## References\n\nCISA. (2026). Advisory. https://www.cisa.gov/news-events/alerts/2026/11/30/defending\n";
    const issues = checkEvidence(md, evidence);
    expect(issues.filter((i) => i.rule === "ungrounded-figure").length).toBeGreaterThanOrEqual(1);
    expect(issues.find((i) => i.rule === "unlisted-url")?.excerpt).toContain("example.com");
    expect(issues.find((i) => i.rule === "own-link")?.severity).toBe("warning");
    expect(issues.some((i) => i.excerpt.includes("14 observed"))).toBe(false);
  });
  test("product facts supplied to the piece are not treated as unsourced", () => {
    expect(checkEvidence("The exam costs $1,199 today.", evidence, "exam fee 1199")).toEqual([]);
  });
  test("a source's year is a four-digit year or nothing, whatever shape its date arrives in", () => {
    const dated = buildPack([
      { kind: "research", title: "Feed item", publisher: "The Hacker News", url: "https://thehackernews.com/2026/12/a.html", year: "Tue, 08 Dec 2026 10:00:00 +0530", text: "x" },
      { kind: "research", title: "Cut short", publisher: "The Hacker News", url: "https://thehackernews.com/2026/12/b.html", year: "Tue,", text: "x" },
      { kind: "research", title: "Plain", publisher: "CISA", url: "https://www.cisa.gov/b", year: "2025", text: "x" },
    ]);
    expect(dated.map((s) => s.year)).toEqual(["2026", "", "2025"]);
    expect(evidenceBrief({ sources: dated, claims: [], gaps: [], notes: "" })).not.toMatch(/\((?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)/);
  });
  test("a figure cited to the wrong publisher is caught, and the right citation clears it", () => {
    const two = buildPack([
      { kind: "supplied", title: "Cost of a Data Breach Report", publisher: "IBM", url: "https://www.ibm.com/reports/data-breach", year: "2026", text: "The global average cost of a data breach was USD 4.44 million." },
      { kind: "supplied", title: "Data Breach Investigations Report", publisher: "Verizon", url: "https://www.verizon.com/business/resources/reports/dbir/", year: "2026", text: "The human element was involved in 60% of breaches." },
    ]);
    const ev: Evidence = { sources: two, claims: [{ id: "C1", text: "The global average cost of a data breach was USD 4.44 million.", source: "S1" }, { id: "C2", text: "The human element was involved in 60% of breaches.", source: "S2" }], gaps: [], notes: "" };
    const wrong = checkEvidence("A breach now costs USD 4.44 million on average (Verizon, 2026).", ev);
    expect(wrong.map((i) => i.rule)).toEqual(["misattributed-figure"]);
    expect(wrong[0]!.message).toContain("cited to Verizon");
    expect(wrong[0]!.message).toContain("comes from IBM");
    expect(checkEvidence("A breach now costs USD 4.44 million on average (IBM, 2026).", ev)).toEqual([]);
    expect(checkEvidence("People were involved in 60% of breaches (Verizon, 2026), and the average cost was USD 4.44 million (IBM, 2026).", ev)).toEqual([]);
    // A figure the brief itself supplies may sit beside any citation.
    expect(checkEvidence("The course runs 40 hours a week for 5 days (Verizon, 2026).", ev, "40 hours, 5 days")).toEqual([]);
  });
  test("money amounts with decimals, and a second figure in a sentence, are held to the evidence too", () => {
    const one = buildPack([{ kind: "supplied", title: "Cost of a Data Breach Report", publisher: "IBM", url: "https://www.ibm.com/reports/data-breach", year: "2026", text: "The global average cost of a data breach was USD 4.44 million. People were involved in 60% of breaches. Costs rose 1,200% in one sector." }]);
    const ev: Evidence = { sources: one, claims: [], gaps: [], notes: "" };
    const rules = (md: string) => checkEvidence(md, ev).map((i) => i.rule);
    expect(rules("A breach now costs $9.99 million on average.")).toEqual(["ungrounded-figure"]);
    expect(rules("A breach now costs USD 9.99 million on average.")).toEqual(["ungrounded-figure"]);
    expect(rules("People were involved in 60% of breaches, and the cost reached 7.77 million.")).toEqual(["ungrounded-figure"]);
    expect(checkEvidence("People were involved in 60% of breaches, and the cost reached 7.77 million.", ev)[0]!.message).toContain("7.77 million");
    expect(rules("A breach now costs USD 4.44 million on average (IBM, 2026).")).toEqual([]);
    expect(rules("A breach now costs $4.44 million, and people were involved in 60% of breaches (IBM, 2026).")).toEqual([]);
    expect(rules("Costs rose 1,200% in one sector (IBM, 2026).")).toEqual([]);
    expect(unstatedStats("costs USD 4.44 million and $4.44 million", "USD 4.44 million")).toEqual([]);
    expect(unstatedStats("costs $9.99 million", "USD 4.44 million")).toEqual(["$9.99 million"]);
  });
  test("a CVE number no source names is a blocker; one the brief or a source names is not", () => {
    const flagged = checkEvidence("Attackers used CVE-2024-3400 within days.", evidence);
    expect(flagged.map((i) => i.rule)).toEqual(["ungrounded-cve"]);
    expect(flagged[0]!.excerpt).toContain("CVE-2024-3400");
    expect(checkEvidence("Attackers used CVE-2024-3400 within days.", evidence, "Brief: cover cve-2024-3400.")).toEqual([]);
    const withAdvisory: Evidence = { ...evidence, sources: buildPack([{ kind: "supplied", title: "Advisory", publisher: "NIST", url: "https://nvd.nist.gov/vuln/detail/CVE-2024-3400", year: "2024", text: "Command injection." }]) };
    expect(checkEvidence("Attackers used CVE-2024-3400 within days.", withAdvisory)).toEqual([]);
    expect(checkEvidence("```\nCVE-2024-3400\n```\n", evidence)).toEqual([]);
  });
  test("two sources from one publisher in one year get letters, so each citation points at one reference", () => {
    const pack = buildPack([
      { kind: "research", title: "Paper one", publisher: "arXiv cs.CR", url: "https://arxiv.org/abs/1", year: "2026", text: "Found 12 cases." },
      { kind: "research", title: "Paper two", publisher: "arXiv cs.CR", url: "https://arxiv.org/abs/2", year: "2026", text: "Found 30 cases." },
      { kind: "research", title: "Advisory", publisher: "CISA", url: "https://www.cisa.gov/a", year: "2026", text: "Lists 4 steps." },
    ]);
    expect([...citeYears(pack).values()]).toEqual(["2026a", "2026b", "2026"]);
    const brief = evidenceBrief({ sources: pack, claims: [{ id: "C1", text: "Found 12 cases.", source: "S1" }, { id: "C2", text: "Found 30 cases.", source: "S2" }, { id: "C3", text: "Lists 4 steps.", source: "S3" }], gaps: [], notes: "" });
    expect(brief).toContain("Found 12 cases. (arXiv cs.CR, 2026a)");
    expect(brief).toContain("arXiv cs.CR. (2026b). Paper two. https://arxiv.org/abs/2");
    expect(brief).toContain("(CISA, 2026)");
  });
  test("with no sources the writer is told to write without figures", () => {
    expect(evidenceBrief({ sources: [], claims: [], gaps: [], notes: "" })).toContain("Write without statistics");
    expect(evidenceBrief(evidence)).toContain("(CISA, 2026)");
  });
});

describe("voice variety signal", () => {
  test("even, stock-phrase prose scores low and varied prose scores high", () => {
    const flat = "Moreover, organizations must leverage robust tools to navigate threats. ".repeat(60);
    const lively = Array.from({ length: 40 }, (_, i) => (i % 3 === 0 ? "It works." : i % 3 === 1 ? "You run the scan, read what comes back, and decide which of the findings deserves your next hour of attention." : "Then you check the log again because the first answer is rarely the whole story.")).join(" ");
    expect(voiceReport(flat).score).toBeLessThan(70);
    expect(voiceReport(flat).findings.join(" ")).toContain("Stock transitions");
    expect(voiceReport(lively).score).toBeGreaterThan(85);
  });
});

describe("code checks", () => {
  const script = "Intro.\n\n```python\nimport http.client\nprint('ok'\n```\n\nThis human-validated script is ready.\n";
  test("code in a student piece is a blocker; unbalanced code and untested claims are too", () => {
    const issues = checkCode(script, student);
    expect(issues.find((i) => i.rule === "code-policy")?.severity).toBe("blocker");
    expect(issues.some((i) => i.rule === "code-syntax")).toBe(true);
    expect(issues.some((i) => i.rule === "code-claim")).toBe(true);
  });
  test("every block waits for a named person's sign-off, which clears the gate", () => {
    const ok = "Run this to list listening ports.\n\n```bash\nss -tulpn\n```\n";
    const id = codeBlocks(ok)[0]!.id;
    expect(checkCode(ok, analyst).map((i) => i.rule)).toEqual(["code-signoff"]);
    expect(checkCode(ok, analyst, [id])).toEqual([]);
  });
});

describe("gates", () => {
  const input = { contentType: "blog", keywords: ["will ai replace cybersecurity jobs"], product: "CEH", extraProducts: [], readingLevel: "beginner", profile: { ...student, words: null }, contract: plan, evidence, facts: "", signedOff: [] };
  test("a missing byline is a human gate and never a reason for another model pass", () => {
    const r = runGates({ ...input, body: "# Will AI Replace Cybersecurity Jobs?\n\nShort answer here.\n\n## What AI Already Does in Security Work\n\nText.\n" });
    expect(r.humanGates.some((f) => f.rule === "experience")).toBe(true);
    expect(r.fixBlockers.some((f) => f.rule === "experience")).toBe(false);
    expect(r.fixBlockers.some((f) => f.rule === "section-missing")).toBe(true);
    expect(fixList(r)[0]).toMatch(/^MUST FIX/);
    const cards = deterministicCards(r);
    expect(cards["plagiarism"]!.report).toMatch(/^Risk: (Low|Medium|High)/);
    expect(cards["seo"]!.card.blockers.length).toBeGreaterThan(0);
  });
  test("the generic phrase 'offensive security' is not a competitor; the company name is", () => {
    const generic = runGates({ ...input, contract: null, body: "# T\n\nStudents who like offensive security work often start in a SOC.\n" });
    expect(generic.findings.some((f) => f.rule === "competitor")).toBe(false);
    const named = runGates({ ...input, contract: null, body: "# T\n\nMany candidates compare this with CompTIA courses.\n" });
    expect(named.fixBlockers.some((f) => f.rule === "competitor")).toBe(true);
  });
  test("no sources in the library turns the missing reference list into a research gate, not a rewrite loop", () => {
    const r = runGates({ ...input, contract: null, evidence: { sources: [], claims: [], gaps: [], notes: "" }, body: "# T\n\nIntro.\n\n## A\n\nText.\n\n## B\n\nText.\n\n## C\n\nText.\n" });
    expect(r.humanGates.some((f) => f.rule === "references")).toBe(true);
    expect(r.fixBlockers.some((f) => f.rule === "references")).toBe(false);
  });
});

describe("reader-aware rubric", () => {
  test("a student blog is not scored on lab-grade artifacts and a leader piece not at all", () => {
    const s = rubricFor("blog:seo", null, student);
    expect(s.criteria.find((c) => c.id === "technical")?.weight).toBe(1);
    expect(s.criteria.find((c) => c.id === "technical")?.description).toContain("NOT expected");
    expect(rubricFor("adg:explainer", null, leader).criteria.some((c) => c.id === "technical")).toBe(false);
    expect(rubricFor("resource:guide", null, analyst).criteria.find((c) => c.id === "technical")?.weight).toBe(3);
    expect(scorecardAsk("redteam", s)).toContain("- accuracy:");
    expect(scorecardAsk("redteam", s)).not.toContain("- cta:");
    expect(scorecardAsk("checklist", s)).toContain("needs_person");
  });
  test("the scorecard holds reviewers to what a writer can do, and nothing a draft cannot contain is scored", () => {
    const s = rubricFor("blog:seo", null, student);
    expect(s.maxPasses).toBe(3);
    expect(rubricFor("blog:seo", { max_passes: 2 }, student).maxPasses).toBe(2);
    expect(s.criteria.find((c) => c.id === "seo")?.description).toContain("NOT scored here");
    expect(s.criteria.find((c) => c.id === "experience")?.description).not.toMatch(/blocker/i);
    expect(rubricFor("blog:authored", null, student).criteria.find((c) => c.id === "format")?.description).not.toMatch(/placeholder/i);
    const ask = scorecardAsk("checklist", s);
    expect(ask).toContain("Style, polish, length and nice-to-have additions are fixes, never blockers");
    expect(ask).toContain("missing meta tags");
  });
});

describe("keywords that fit the title", () => {
  const adg = { title: "What Is the ADG AI Governance Framework? Adopt, Defend, Govern Explained", brief: "Explainer for security leaders: what ADG is, the three pillars and the minimum controls.", keywords: ["security certification", "it security courses", "cyber security jobs", "what is cybersecurity"] };
  test("a keyword about something else is set aside, and the planner picks the primary from the title", () => {
    const k = planKeywords(adg);
    expect(k.primary).toBe("");
    expect(k.dropped).toHaveLength(4);
    expect(activeKeywords(adg)).toEqual([]);
  });
  test("keywords on the title's subject stay, in the order assigned, with questions apart", () => {
    const k = planKeywords({ title: "Will AI Replace Cybersecurity Jobs?", brief: "For students who worry about automation.", keywords: ["cybersecurity", "ai in cybersecurity", "cyber security jobs", "What Is IoT", "what is cybersecurity"] });
    // The bare head term stays in play but is not the primary: one piece is not found for "cybersecurity".
    expect(k.primary).toBe("ai in cybersecurity");
    expect(k.secondary).toEqual(["cybersecurity", "cyber security jobs"]);
    // The question about the whole field is not this piece's question: it would become an off-subject FAQ.
    expect(k.questions).toEqual([]);
    expect(k.dropped).toEqual(["What Is IoT", "what is cybersecurity"]);
  });
  test("sharing only the field's name is not sharing a subject", () => {
    const k = planKeywords({ title: "Will AI Replace Cybersecurity Jobs?", brief: "For students who worry that AI will take entry-level security jobs. Explain what to learn next.", keywords: ["cybersecurity", "learn cybersecurity", "Cybersecurity Salary", "what is dos in cyber security", "what is steganography in cyber security", "What is NIS2"] });
    expect(k.dropped).toEqual(["Cybersecurity Salary", "what is dos in cyber security", "what is steganography in cyber security", "What is NIS2"]);
    // The title names the field and the brief covers the rest, so this one fits.
    expect(k.primary).toBe("learn cybersecurity");
    expect(k.secondary).toEqual(["cybersecurity"]);
    expect(planKeywords({ title: "Will AI Replace Cybersecurity Jobs?", keywords: ["cybersecurity", "what is cybersecurity"] })).toMatchObject({ primary: "", secondary: ["cybersecurity"], questions: [], dropped: ["what is cybersecurity"] });
    expect(sharesSubject("what is dos in cyber security", "Will AI Replace Cybersecurity Jobs?")).toBe(false);
  });
  test("naming a keyword in the brief keeps it, and a piece with no title keeps its assignment", () => {
    expect(planKeywords({ ...adg, brief: `${adg.brief} Target keyword: security certification.` }).primary).toBe("security certification");
    expect(planKeywords({ title: "", keywords: ["a b", "c d"] }).dropped).toEqual([]);
    expect(sharesSubject("incident response plan", "Ransomware Incident Response Playbook")).toBe(true);
    expect(sharesSubject("security certification", adg.title)).toBe(false);
  });
});

describe("the opening rule", () => {
  const base = { contentType: "blog", keywords: [], extraProducts: [], readingLevel: "beginner", contract: null, evidence, facts: "", signedOff: [] };
  const opening = (name: string) => `# T\n\n${name} is where this piece starts, before the reader's question is answered.\n\n## A\n\nText.\n\n## B\n\nText.\n\n## C\n\nText.\n`;
  test("a certification in the first lines of a topic piece is still a blocker", () => {
    const r = runGates({ ...base, product: "CEH", profile: student, title: "Will AI Replace Cybersecurity Jobs?", body: opening("The Certified Ethical Hacker (C|EH) program") });
    expect(r.fixBlockers.some((f) => f.rule === "topical-opening")).toBe(true);
  });
  test("a piece about the product itself may name it in the opening", () => {
    const framework = runGates({ ...base, contentType: "adg", product: "ADG", profile: leader, title: "What Is the ADG AI Governance Framework?", body: opening("ADG") });
    expect(framework.findings.some((f) => f.rule === "topical-opening")).toBe(false);
    const about = runGates({ ...base, product: "CEH", profile: student, title: "What Is the C|EH Exam Like?", body: opening("The C|EH exam") });
    expect(about.findings.some((f) => f.rule === "topical-opening")).toBe(false);
  });
});

describe("links the person supplied", () => {
  test("a link pasted into the source material is listed, with or without www or a trailing slash", () => {
    const facts = "4. Defending Against Agentic Frameworks (https://www.cisa.gov/news-events/alerts/2026/11/30/defending-against-agentic-frameworks/)\nCISA reported the trend.\n5. Study (http://arxiv.org/abs/2612.04853v1).";
    const md = "# Brief\n\nCISA says defense in depth still holds ([CISA, 2026](https://cisa.gov/news-events/alerts/2026/11/30/defending-against-agentic-frameworks)). One study agrees ([arXiv, 2026](https://www.arxiv.org/abs/2612.04853v1)).\n";
    expect(checkEvidence(md, { sources: [], claims: [], gaps: [], notes: "" }, facts).filter((i) => i.rule === "unlisted-url")).toEqual([]);
    const stranger = checkEvidence(`${md}\nSee https://www.example.org/report too.\n`, { sources: [], claims: [], gaps: [], notes: "" }, facts).filter((i) => i.rule === "unlisted-url");
    expect(stranger.map((i) => i.excerpt)).toEqual(["https://www.example.org/report"]);
  });
});

describe("located edits", () => {
  const text = "# Title\n\nIn our view, triage is sorting alerts. Teams that tune rules see fewer alerts (CISA, 2026).\n\n## What Changes\n\nIn our view, the analyst's job shifts. Read the [advisory](https://www.cisa.gov/ai) first.\n\n```bash\nls -la\n```\n";
  test("an edit is applied where its text is found exactly once, across white space and quote styles", () => {
    const r = applyEdits(text, [{ find: "In our view, the analyst’s  job shifts.", replace: "The analyst's job shifts." }]);
    expect(r.applied).toBe(1);
    expect(r.body).toContain("## What Changes\n\nThe analyst's job shifts. Read the");
    expect(r.body.replace("The analyst's job shifts.", "In our view, the analyst's job shifts.")).toBe(text);
  });
  test("an edit that is ambiguous, missing, or touches structure is refused", () => {
    const r = applyEdits(text, [
      { find: "In our view,", replace: "" },
      { find: "a sentence the draft does not have", replace: "x" },
      { find: "## What Changes", replace: "## What Shifts" },
      { find: "```bash\nls -la\n```", replace: "```bash\nls\n```" },
    ]);
    expect(r.applied).toBe(0);
    expect(r.missed).toHaveLength(4);
    expect(r.body).toBe(text);
  });
  test("an edit cannot drop a citation or a link it passes over, or bring in a new link", () => {
    const r = applyEdits(text, [
      { find: "Teams that tune rules see fewer alerts (CISA, 2026).", replace: "Teams that tune rules see fewer alerts." },
      { find: "Read the [advisory](https://www.cisa.gov/ai) first.", replace: "Read the advisory first." },
      { find: "triage is sorting alerts.", replace: "triage is sorting alerts, as https://example.com/new explains." },
    ]);
    expect(r.applied).toBe(0);
    const ok = applyEdits(text, [{ find: "Teams that tune rules see fewer alerts (CISA, 2026).", replace: "Tuned rules mean fewer alerts (CISA, 2026)." }]);
    expect(ok.applied).toBe(1);
  });
  test("the reply is read from its json block, and junk yields no edits", () => {
    expect(parseEdits('Here you go.\n```json\n{"edits":[{"find":"In our view, triage","replace":"Triage"},{"find":"short","replace":"x"},{"find":12,"replace":"x"}]}\n```')).toEqual([{ find: "In our view, triage", replace: "Triage" }]);
    expect(parseEdits("I could not do this.")).toEqual([]);
  });
});

describe("the scoring rule, enforced", () => {
  const card = (criteria: { id: string; score: number; evidence?: string; fix: string }[]) => ({ score: 70, criteria: criteria.map((c) => ({ evidence: "", ...c })), blockers: [], summary: "" });
  test("a mark under 8 stands only with a fix the writer can make", () => {
    const r = holdToContract(card([
      { id: "voice", score: 7, fix: "Remove the repeated 'In our view'." },
      { id: "experience", score: 7, fix: "Keep them labeled; a real case needs a person." },
      { id: "depth", score: 6, fix: "None needed." },
      { id: "cta", score: 5, fix: "" },
      { id: "persona", score: 9, fix: "" },
    ]));
    expect(Object.fromEntries(r.card.criteria.map((c) => [c.id, c.score]))).toEqual({ voice: 7, experience: 8, depth: 8, cta: 8, persona: 9 });
    expect(r.forPerson).toEqual(["experience: Keep them labeled; a real case needs a person."]);
    expect(r.card.criteria.find((c) => c.id === "depth")!.evidence).toContain("Marked 6 by the reviewer with no fix named");
  });
  test("a fix that merely mentions people is still the writer's to make", () => {
    const r = holdToContract(card([{ id: "persona", score: 6, fix: "Explain what a real incident looks like for a person new to the field." }]));
    expect(r.card.criteria[0]!.score).toBe(6);
    expect(r.forPerson).toEqual([]);
  });
});

describe("promises the piece cannot keep", () => {
  const base = { contentType: "blog", keywords: [], extraProducts: [], readingLevel: "beginner", contract: null, evidence, facts: "", signedOff: [], product: "CEH", profile: student, title: "Will AI Replace Cybersecurity Jobs?" };
  const flagged = (text: string) => runGates({ ...base, body: `# T\n\nAnswer first.\n\n## A\n\n${text}\n` }).fixBlockers.filter((f) => f.rule === "promise");
  test("a job, salary or pass guarantee blocks, and cannot be set aside", () => {
    for (const text of ["This certification guarantees you a job in security.", "Graduates enjoy 100% placement.", "Finish the labs and you will get hired.", "The course comes with a job guarantee.", "The boot camp is guaranteed to pass you on the first attempt."]) {
      const found = flagged(text);
      expect(found, text).toHaveLength(1);
      expect(canWaive(found[0]!)).toBe(false);
    }
  });
  test("saying honestly that nothing is guaranteed is not the fault", () => {
    for (const text of ["No certification can guarantee a job.", "A credential does not guarantee you a salary; it shows what you practiced.", "Employers guarantee nothing, and neither does a course.", "```\nguarantees you a job\n```"]) expect(flagged(text), text).toHaveLength(0);
  });
});

describe("notes to the editor", () => {
  test("a handoff note left in the body blocks and cannot be set aside", () => {
    const base = { contentType: "cyber-brief", keywords: [], extraProducts: [], readingLevel: "practitioner", contract: null, evidence, facts: "", signedOff: [], product: "EC-Council (brand)", profile: social, title: "Cyber Brief" };
    const noted = runGates({ ...base, body: "# Brief\n\nThe FBI issued a warning.\n\n*Editorial handoff note (not for publication): the CISA link was kept. Please confirm.*\n" });
    const found = noted.fixBlockers.filter((f) => f.rule === "editor-note");
    expect(found).toHaveLength(1);
    expect(canWaive(found[0]!)).toBe(false);
    expect(runGates({ ...base, body: "# Brief\n\nThe editor of the journal published a note on triage. Take note: this is for publication next week.\n" }).fixBlockers.some((f) => f.rule === "editor-note")).toBe(false);
  });
});

describe("setting a check aside", () => {
  const base = { contentType: "blog", keywords: [], extraProducts: [], readingLevel: "beginner", contract: null, evidence, facts: "", signedOff: [], product: "CEH", profile: student, title: "Will AI Replace Cybersecurity Jobs?" };
  const draft = `# T\n\nThe Certified Ethical Hacker (C|EH) program is where this piece starts. A rival such as ${COMPETITORS[0]} says 73% of teams agree.\n\n## A\n\nText.\n`;
  test("a style or structure finding a person set aside no longer blocks, and stays on the record", () => {
    const before = runGates({ ...base, body: draft });
    const opening = before.fixBlockers.find((f) => f.rule === "topical-opening")!;
    expect(canWaive(opening)).toBe(true);
    const after = runGates({ ...base, body: draft, waived: [findingKey(opening)] });
    expect(after.fixBlockers.some((f) => f.rule === "topical-opening")).toBe(false);
    expect(after.waived.map((f) => f.rule)).toEqual(["topical-opening"]);
    expect(deterministicCards(after).plagiarism!.report).toContain("Set aside by a person");
  });
  test("the competitor rule, placeholders and sourcing can never be set aside", () => {
    const before = runGates({ ...base, body: `${draft}\n[VERIFY] this figure.\n` });
    const hard = before.fixBlockers.filter((f) => ["competitor", "verify-tag", "ungrounded-figure", "unsourced-stat", "references"].includes(f.rule));
    expect(hard.map((f) => f.rule)).toEqual(expect.arrayContaining(["competitor", "verify-tag"]));
    expect(hard.some(canWaive)).toBe(false);
    const after = runGates({ ...base, body: `${draft}\n[VERIFY] this figure.\n`, waived: before.fixBlockers.map(findingKey) });
    expect(after.fixBlockers.map((f) => f.rule)).toEqual(expect.arrayContaining(["competitor", "verify-tag"]));
    expect(after.waived.every(canWaive)).toBe(true);
  });
  test("a finding tied to a line is raised again when that line changes", () => {
    const quoted = `${draft}\nThe attacker's forum post called the tool "revolutionary", which is how the group marketed it.\n`;
    const word = runGates({ ...base, body: quoted }).fixBlockers.find((f) => f.rule === "banned-word")!;
    expect(runGates({ ...base, body: quoted, waived: [findingKey(word)] }).fixBlockers.some((f) => f.rule === "banned-word")).toBe(false);
    const edited = quoted.replace("which is how the group marketed it", "and this revolutionary tool will change your career");
    expect(runGates({ ...base, body: edited, waived: [findingKey(word)] }).fixBlockers.some((f) => f.rule === "banned-word")).toBe(true);
  });
});

describe("search listing and measured facts", () => {
  const input = { contentType: "blog", keywords: ["will ai replace cybersecurity jobs", "entry level security jobs"], product: "CEH", extraProducts: [], readingLevel: "beginner", profile: student, contract: plan, evidence, facts: "", signedOff: [] };
  const draft = "# Will AI Replace Cybersecurity Jobs?\n\nNo. Will AI replace cybersecurity jobs? It changes them. You still decide.\n\n## What AI Already Does in Security Work\n\nText about entry level security jobs.\n";
  test("the listing comes from the outline, fits the limits, and the export check can read it", () => {
    const filled = metaOf({ h1: plan.h1, direct_answer: plan.direct_answer, primary_keyword: plan.primary_keyword });
    expect(filled.meta_title).toBe("Will AI Replace Cybersecurity Jobs?");
    expect(filled.meta_description.length).toBeLessThanOrEqual(160);
    expect(filled.meta_description).toMatch(/[a-z.]$/);
    expect(filled.slug).toBe("will-ai-replace-cybersecurity-jobs");
    const long = metaOf({ ...plan, meta_title: "A very long meta title that keeps going well past the sixty character limit set for search listings", meta_description: "x ".repeat(120) });
    expect(long.meta_title.length).toBeLessThanOrEqual(60);
    expect(long.meta_description.length).toBeLessThanOrEqual(160);
    expect(repairContract({ ...plan, meta_title: "", meta_description: "", slug: "" }, student).meta_title).toBe(plan.h1);
    const listing = listingReport({ ...input, body: draft });
    expect(listing).toContain("in the H1 yes");
    expect(listing).toContain("| entry level security jobs | 1 |");
    const seo = deterministicCards(runGates({ ...input, body: draft }), listing)["seo"]!.report;
    expect(exportChecks(draft, { seo }, []).metaDescription).toBe(plan.meta_description);
  });
  test("reviewers are handed counts instead of guessing them", () => {
    const r = runGates({ ...input, body: draft });
    const m = measured({ ...input, body: draft }, r).join("\n");
    expect(m).toMatch(/Length: \d+ words in the body/);
    expect(m).toContain("Under the accepted range");
    expect(m).toContain("Code blocks: 0; this reader and format allow 0");
    expect(m).toContain("meta title 51 characters");
    expect(m).not.toContain("link is added by a person");
  });
  test("a draft a little past the brief is accepted, and reviewers are told not to mark it down", () => {
    const words = (n: number) => `# T\n\n${"word ".repeat(n)}\n`;
    const p = { ...student, words: [1500, 1800] as [number, number] };
    const inside = measured({ ...input, profile: p, contract: null, body: words(1900) }, runGates({ ...input, profile: p, contract: null, body: words(1900) })).join("\n");
    expect(inside).toContain("the app accepts 1380 to 1944");
    expect(inside).toContain("do not mark the length down");
    const over = measured({ ...input, profile: p, contract: null, body: words(2100) }, runGates({ ...input, profile: p, contract: null, body: words(2100) })).join("\n");
    expect(over).toMatch(/Over by 15\d words: ask for cuts/);
  });
  test("a call to action without a link is repaired with the page from the sitemap, and the byline is reported once", () => {
    const r = runGates({ ...input, body: draft });
    const cta = r.fixBlockers.filter((f) => f.rule === "cta-link");
    expect(cta).toHaveLength(1);
    expect(cta[0]!.message).toContain("https://www.eccouncil.org/train-certify/certified-ethical-hacker-ceh/");
    expect(r.humanGates.filter((f) => f.rule === "experience")).toHaveLength(1);
    const linked = runGates({ ...input, body: `${draft}\nExplore the [C|EH program](https://www.eccouncil.org/train-certify/certified-ethical-hacker-ceh/).\n` });
    expect(linked.findings.some((f) => f.rule === "cta-link" || f.rule === "own-link")).toBe(false);
    // A program the sitemap lists no page for is left to a person; no address is guessed.
    const none = runGates({ ...input, product: "ADG", body: draft });
    expect(none.humanGates.filter((f) => f.rule === "cta-link")).toHaveLength(1);
    expect(none.fixBlockers.some((f) => f.rule === "cta-link")).toBe(false);
  });
});

describe("formats with counted limits", () => {
  const w = (n: number) => Array.from({ length: n }, () => "word").join(" ");
  const pack = (o: { linkedin?: number; x1?: string; tags?: number; telegram?: boolean } = {}) => [
    `## LinkedIn\n\n${w(o.linkedin ?? 180)}\n\nRead the guide: [UTM]`,
    `## X\n\n**Post 1**\n\n${o.x1 ?? "AI speeds up triage. People still decide. [UTM]"}\n\n**Post 2**\n\nLabs build skills you can show. [UTM]`,
    `## Facebook\n\n${w(100)}\n\nRead more: [UTM]`,
    `## Instagram\n\nA short caption. Link in bio: [UTM]\n\n${Array.from({ length: o.tags ?? 3 }, (_, i) => `#tag${String.fromCharCode(97 + i)}`).join(" ")}`,
    o.telegram === false ? "" : `## Telegram\n\n${w(80)}\n\nFull guide: [UTM]`,
  ].filter(Boolean).join("\n\n");
  const social = (md: string) => checkFormat(md, "amplify", "social-pack");

  test("a social pack inside its limits has nothing to fix, and every count is reported", () => {
    const r = social(pack());
    expect(r.issues).toEqual([]);
    expect(r.counts).toContain("LinkedIn: 183 words (the format allows 150 to 220)");
    expect(r.counts).toContain("Instagram: 3 hashtags (up to 5)");
    expect(r.counts.filter((c) => c.startsWith("X post"))).toHaveLength(2);
  });
  test("a post over its limit is a blocker that says how much to cut; a little over is a warning", () => {
    expect(social(pack({ linkedin: 300 })).issues).toEqual([{ rule: "format", severity: "blocker", message: "The LinkedIn post is 303 words; the format allows 150 to 220. Cut at least 83 words." }]);
    expect(social(pack({ linkedin: 225 })).issues.map((i) => i.severity)).toEqual(["warning"]);
    const long = social(pack({ x1: `${"a".repeat(270)} [UTM]` })).issues;
    expect(long).toEqual([{ rule: "format", severity: "blocker", message: "X post 1 is 294 characters with its link; the limit is 280. Cut at least 14." }]);
    expect(social(pack({ tags: 7 })).issues[0]!.message).toContain("7 hashtags");
    expect(social(pack({ telegram: false })).issues[0]!.message).toContain("no Telegram post");
  });
  test("formats with no counted limit are left to the writer and the reviewer", () => {
    expect(checkFormat(pack({ linkedin: 900 }), "blog", "seo")).toEqual({ counts: [], issues: [] });
    expect(checkFormat(pack({ linkedin: 900 }), "amplify", "syndication")).toEqual({ counts: [], issues: [] });
    expect(checkFormat("", "amplify", "social-pack")).toEqual({ counts: [], issues: [] });
  });

  const brief = (o: { intro?: boolean; faq?: boolean; long?: boolean; subjects?: number; whitepaper?: boolean } = {}) => [
    "# Cyber Brief | December 2026",
    o.intro ? `${w(40)}.` : "",
    "Subject line options:",
    Array.from({ length: o.subjects ?? 3 }, (_, i) => `${i + 1}. **Cyber Brief: option ${i + 1}**`).join("\n"),
    "## Overview\n\nText.",
    "## Match the Pace\n\n*Banner ALT text: a banner about training.*\n\nAd copy.\n\n**Explore Training** [UTM]",
    `## The Tech Read\n\n### Pick one\n\n${o.long ? w(60) : "A short description of the pick (arXiv, 2026)."}\n\n[Read More](https://arxiv.org/abs/1) [UTM]`,
    o.whitepaper === false ? "" : "## Whitepaper\n\n### A paper\n\nShort.\n\n**Read the Paper** [UTM]",
    "## Advertisement\n\nAd.",
    "## CyberTalks\n\nText.\n\n**Watch Now**",
    "## The Exciting Webinar Line-Up\n\nText.\n\n**Register Now** [UTM]",
    "## Build Skills\n\nAd copy.",
    "## EC-Council in the News\n\nText.\n\n**Read More**",
    "## November 2026 C|EH Compete Leaderboard Recap\n\nText.",
    "## Hackerverse CTF\n\nBanner only.",
    "## Top Breaches of the Month\n\nText.",
    "## EC-Council Cybersecurity Community\n\nText.",
    "## The Cybersecurity Podcast: Learn from the Leaders\n\nText.\n\n**Listen Now**",
    o.faq ? "## What Should Analysts Know?\n\n### What is X?\n\nAnswer." : "",
  ].filter(Boolean).join("\n\n");
  const letter = (md: string) => checkFormat(md, "cyber-brief", "monthly");

  test("a newsletter in its running order, with three subject lines, has nothing to fix", () => {
    const r = letter(brief());
    expect(r.issues).toEqual([]);
    expect(r.counts[0]).toContain("Subject line options in bold, before the Overview: 3");
    expect(r.counts[1]).toContain("all 2 are within it");
  });
  test("an opening paragraph, an added FAQ, a long item and a missing section are each caught", () => {
    expect(letter(brief({ intro: true })).issues.map((i) => i.message)).toEqual(["A 40-word paragraph sits before the Overview. Only the subject lines and the title go there: fold it into the Overview or delete it."]);
    expect(letter(brief({ faq: true })).issues[0]!.message).toContain('Remove "What Should Analysts Know?"');
    const long = letter(brief({ long: true })).issues;
    expect(long).toEqual([{ rule: "format", severity: "blocker", message: 'The description under "Pick one" is 299 characters; the format allows 175 with spaces. Cut 124 or more, keeping the fact and its source label.' }]);
    expect(letter(brief({ subjects: 2 })).issues[0]!.message).toContain("2 subject line options");
    expect(letter(brief({ whitepaper: false })).issues.map((i) => i.message)).toEqual(['Section missing: "Whitepaper".']);
  });

  const base = { contentType: "amplify", subtype: "social-pack", keywords: [], extraProducts: [], readingLevel: "beginner", contract: null, evidence: { sources: [], claims: [], gaps: [], notes: "" }, facts: "", signedOff: [], product: "CEH", profile: deriveProfile({ type: "amplify", subtype: "social-pack", level: "beginner", title: "Social pack", brief: "", product: "CEH" }), title: "Social pack" };
  test("a pack of posts is not held to article rules, and its counted limits reach the checks and the reviewer", () => {
    const ok = runGates({ ...base, body: pack() });
    expect(ok.findings.filter((f) => ["faq", "answer-first", "references"].includes(f.rule))).toEqual([]);
    expect(ok.humanGates).toEqual([]);
    expect(ok.fixBlockers).toEqual([]);
    const long = runGates({ ...base, body: pack({ linkedin: 300 }) });
    const f = long.fixBlockers.find((x) => x.rule === "format")!;
    expect(f.message).toContain("Cut at least 83 words");
    expect(f.gate).toBe("contract");
    expect(canWaive(f)).toBe(true);
    const told = measured({ ...base, body: pack() }, ok).join("\n");
    expect(told).toContain("LinkedIn: 183 words (the format allows 150 to 220)");
    expect(told).toContain("never ask for an addition that would break one");
  });
  test("an article still gets its article rules", () => {
    const r = runGates({ ...base, contentType: "blog", subtype: "seo", profile: student, body: "# T\n\nIntro.\n\n## A\n\nText.\n\n## B\n\nText.\n\n## C\n\nText.\n" });
    expect(r.findings.some((f) => f.rule === "faq")).toBe(true);
    expect(measured({ ...base, contentType: "blog", subtype: "seo", profile: student, body: "# T\n\nIntro.\n" }, r).join("\n")).not.toContain("format limits");
  });
});

// A second reader, shown passed drafts without knowing which engine wrote them, found four faults the
// app's own checks had let through. Each one is pinned here.
describe("faults a blind reading found in passed drafts", () => {
  const playbook = "Ransomware Incident Response Playbook: A Step-by-Step Guide and Template";
  const hits = [
    { title: "Ransomware response checklist for hospitals", text: "How incident response teams contain ransomware in the first hour." },
    { title: "Vendor revokes leaked licence keys", text: "A penetration testing tool vendor says stolen keys were used in incident response exercises." },
    { title: "New scoring guide for vulnerabilities", text: "The guide explains how response teams rank each incident by severity." },
    { title: "Playbook automation with Ansible", text: "Write a playbook that patches servers overnight." },
  ];
  test("a library item about something else never becomes a source", () => {
    expect(subjectOf(playbook)).toEqual(["ransomware", "incident", "response", "playbook"]);
    // Sharing the common words of the field ("incident", "response") is not being about ransomware.
    expect(onSubject(playbook, hits).map((h) => h.title)).toEqual(["Ransomware response checklist for hospitals"]);
    expect(onSubject("Will AI Replace Cybersecurity Jobs?", hits)).toEqual([]);
    // With no title there is nothing to compare against, and the hits stay as found.
    expect(onSubject("", hits)).toHaveLength(4);
  });
  test("the field's own question belongs to a piece about the field, not to every piece that names it", () => {
    const q = ["what is cybersecurity"];
    expect(planKeywords({ title: "Will AI Replace Cybersecurity Jobs?", keywords: q }).dropped).toEqual(q);
    expect(planKeywords({ title: "What Is Cybersecurity? A Beginner's Guide", keywords: q }).questions).toEqual(q);
    expect(planKeywords({ title: "Cybersecurity for Beginners", keywords: q }).questions).toEqual(q);
    expect(planKeywords({ title: "Cybersecurity Careers: What Is Cybersecurity and Where to Start", keywords: q }).questions).toEqual(q);
  });
  test("a headline that already holds the keyword's words is not bent to quote the phrase", () => {
    expect(carries("Will AI Replace Cybersecurity Jobs?", "cybersecurity and ai")).toBe(true);
    expect(carries("Will AI Replace Cybersecurity Jobs?", "cybersecurity salary")).toBe(false);
    expect(carries("Anything", "")).toBe(false);
    const fits = { ...plan, primary_keyword: "cybersecurity and ai" };
    expect(validateContract(fits, student, { productNames: ["C|EH"] }).some((i) => i.rule === "keyword")).toBe(false);
    expect(validateContract({ ...plan, primary_keyword: "cybersecurity salary guide" }, student, { productNames: ["C|EH"] }).some((i) => i.rule === "keyword")).toBe(true);
  });
  test("a long piece with fewer than two sources on its subject says so to the person, and costs no model pass", () => {
    const body = "# Will AI Replace Cybersecurity Jobs?\n\nShort answer here.\n\n## What AI Already Does in Security Work\n\nText.\n\n## References\n\nCISA. (2026). Advisory. https://www.cisa.gov/a\n";
    const base = { contentType: "blog", keywords: [], product: "CEH", extraProducts: [], readingLevel: "beginner", profile: { ...student, words: null }, contract: null, facts: "", signedOff: [], body };
    const source = (id: string, kind: "research" | "authority" | "primary") => ({ id, kind, title: `Source ${id}`, publisher: "CISA", url: `https://www.cisa.gov/${id}`, year: "2026", text: "x" });
    const thin = runGates({ ...base, evidence: { sources: [source("S1", "research"), source("S2", "authority"), source("S3", "authority")], claims: [], gaps: ["share of alerts automated"], notes: "" } });
    const gate = thin.humanGates.find((f) => f.rule === "thin-sourcing");
    expect(gate?.message).toMatch(/holds one source on this subject/);
    expect(gate?.message).toContain("use Find sources for this piece");
    expect(gate?.message).toContain("The plan asked for: share of alerts automated.");
    expect(thin.fixBlockers.some((f) => f.rule === "thin-sourcing")).toBe(false);
    expect(measured({ ...base, evidence: { sources: [source("S1", "research")], claims: [], gaps: [], notes: "" } }, thin).join("\n")).toMatch(/do not ask for statistics or references the evidence does not hold/);
    const enough = runGates({ ...base, evidence: { sources: [source("S1", "research"), source("S2", "research")], claims: [], gaps: [], notes: "" } });
    expect(enough.humanGates.some((f) => f.rule === "thin-sourcing")).toBe(false);
    // Sources researched for the piece count like any other on-subject source.
    expect(runGates({ ...base, evidence: { sources: [source("S1", "primary"), source("S2", "primary")], claims: [], gaps: [], notes: "" } }).humanGates.some((f) => f.rule === "thin-sourcing")).toBe(false);
    // A social pack is written from a published piece: it has no sources of its own to be thin on.
    const pack = runGates({ ...base, contentType: "amplify", subtype: "social-pack", profile: social, evidence: { sources: [], claims: [], gaps: [], notes: "" } });
    expect(pack.humanGates.some((f) => f.rule === "thin-sourcing")).toBe(false);
  });
});
