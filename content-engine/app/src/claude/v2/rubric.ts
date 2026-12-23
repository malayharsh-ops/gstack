// Scoring that fits the reader and the writer's limits. The stock rubric asks every piece for lab-grade
// technical evidence, meta tags, internal links and first-hand lab notes. A draft cannot contain most of
// those, so no draft could pass. Here the rubric is reshaped by the depth profile, each remaining
// reviewer owns clear criteria, and anything only a person can supply is listed apart from the score.
import { getRubric, type Rubric } from "@/data/rubrics";
import type { Scorecard } from "@/lib/scoring";
import type { Profile } from "./profile";

/** Review passes when the team has not set a limit. A pass here costs a revision and two reviews. */
export const DEFAULT_PASSES = 3;

export function rubricFor(assetClass: string, settings: { threshold?: number; max_passes?: number } | null | undefined, p: Profile): Rubric {
  const base = getRubric(assetClass, settings);
  const criteria = base.criteria.map((c) => {
    if (c.id === "technical") {
      if (p.technical === "none") return { ...c, weight: 0 };
      if (p.technical === "light") return { ...c, weight: 1, description: "Concrete, safe examples a newcomer can follow. Scripts, CVE lists and ATT&CK tables are NOT expected and must not be rewarded." };
      return { ...c, description: "Working detail a practitioner can use: correct commands or configurations within the code limit, detection logic, named techniques and pitfalls. Every command and flag must exist and do what the text says." };
    }
    if (c.id === "depth" && p.depth === "beginner") return { ...c, description: "Each idea is explained fully in plain language with a concrete example and no assumed knowledge. Technical density is a fault for this reader, not depth." };
    if (c.id === "depth" && p.depth === "leader") return { ...c, description: "Decision-grade depth: trade-offs, risks, costs, ownership and what to ask the team. Tool detail is a fault for this reader." };
    if (c.id === "experience") return { ...c, weight: 2, description: "Original analysis and specific, checkable detail beyond what a generic overview says; uses the author's supplied points where given; no filler. The byline, reviewer and first-hand lab notes are supplied by people and are NOT scored here." };
    if (c.id === "originality") return { ...c, description: "Says something a generic overview does not: a clear point of view and a useful comparison, checklist or worked example. Reads as written by a person who does this work." };
    if (c.id === "sourcing") return { ...c, description: "Every statistic is in the evidence list and cited as given; no figure, study or URL from outside it. A piece that makes its case honestly without statistics, because the library has none, scores 8." };
    if (c.id === "persona") return { ...c, description: `${c.description} Depth and vocabulary match the ${p.depth} reading level throughout; one section pitched at a different reader is a failure.` };
    if (c.id === "seo") return { ...c, description: "The primary keyword sits naturally in the H1, the opening and one H2; secondary keywords appear only where they read naturally; headings match what people search for. Meta tags, the URL slug and schema are produced by the app and are NOT scored here. Links are limited to the evidence, the brief and the product data." };
    if (c.id === "cta") return { ...c, description: "One clear call to action in EC-Council phrasing, earned by the piece. A link is expected only when the brief or the product data supplies the address." };
    if (c.id === "format") return { ...c, description: c.description.replace(/\s*byline placeholder;?/i, "") };
    return c;
  }).filter((c) => c.weight > 0);
  return { ...base, criteria, maxPasses: settings?.max_passes ?? DEFAULT_PASSES };
}

const NOTHING_TO_FIX = /^\s*(?:none(?:\s+needed)?|n\/?a|no (?:change|fix)(?:es)?(?: needed)?|nothing(?: to (?:fix|change))?)\s*[.!]?\s*$/i;
const PERSON_ONLY = /\b(?:needs? a (?:person|human)|only a (?:person|human)|a (?:person|human) (?:must|has to|needs to|would have to|can) (?:supply|add|provide|confirm)|(?:a )?real (?:case|example|incident|customer|client|quote|story|deployment)s? (?:needs?|requires?|would need|must come from)|first[- ]hand (?:example|account|experience|detail)s? (?:needs?|requires?|must come from))\b/i;
/** The scoring rule, enforced rather than requested: a criterion goes under 8 only for a fault the writer
 *  can fix. When the reviewer's own fix is "nothing" or "a person must supply it", the mark is not a fault
 *  of the draft: it is held at 8 and the note goes to the person's list, where it can be acted on. */
export function holdToContract(card: Scorecard): { card: Scorecard; forPerson: string[] } {
  const forPerson: string[] = [];
  const criteria = card.criteria.map((c) => {
    if (c.score >= 8) return c;
    const fix = c.fix ?? "";
    const person = PERSON_ONLY.test(fix);
    if (!person && fix.trim() && !NOTHING_TO_FIX.test(fix)) return c;
    if (person) forPerson.push(`${c.id}: ${fix.trim()}`);
    return { ...c, score: 8, evidence: `${c.evidence ?? ""} (Marked ${c.score} by the reviewer with ${person ? "a fix only a person can supply" : "no fix named"}; counted as 8.)`.trim() };
  });
  return { card: { ...card, criteria }, forPerson };
}

/** Which criteria each model reviewer scores. Brand, search and sourcing mechanics are checked without a model. */
export const REVIEW_OWNERS: Record<string, string[]> = {
  checklist: ["voice", "persona", "seo", "aeo", "cta", "format", "depth", "originality", "experience"],
  redteam: ["accuracy", "sourcing", "technical", "depth", "persona"],
};

export function scorecardAsk(reviewer: "checklist" | "redteam", rubric: Rubric, all = false): string {
  const mine = rubric.criteria.filter((c) => all || REVIEW_OWNERS[reviewer]!.includes(c.id));
  return `SCORECARD (required). Reply with a short list of findings (at most 250 words, most serious first), then end with one fenced \`\`\`json block exactly in this shape:
{"score": 0-100, "criteria": [{"id": "<criterion id>", "score": 0-10, "evidence": "short quote or reason", "fix": "the concrete change to make in the text"}], "blockers": ["..."], "needs_person": ["..."], "summary": "one sentence"}
Score exactly these criteria:
${mine.map((c) => `- ${c.id}: ${c.label}. ${c.description}`).join("\n")}
HOW TO SCORE. Judge what is on the page, for this reader. 8 means an EC-Council editor would publish this aspect after light copy edits. 9 or 10 means it is better than most published pieces. 6 means a clear fault a reader would notice. 4 or below means it fails the reader. Score under 8 only when you can quote the text at fault and name a change the writer can make within THE WRITER'S LIMITS.
BLOCKERS are only these: a factual or technical error; a claim or figure the evidence does not support; advice that could cause harm; a promise the piece cannot keep, such as a certification guaranteeing a job; a breach of the READER RULES or the CONTENT CONTRACT that would mislead the reader. Style, polish, length and nice-to-have additions are fixes, never blockers.
NEEDS_PERSON lists improvements only a person can supply: a first-hand example, a real case, a price, a page link, an expert's quote. They never lower a score and are never blockers: when that is all that holds a criterion back, score it 8 and list the item here.
Do NOT raise a missing byline, reviewer or date, missing meta tags or schema, expert sign-off on code, or sources the library does not hold. The app tracks those.`;
}
