// The content contract: the one planning artifact everything downstream is held to. The Strategist
// writes it as JSON, it is validated before any drafting tokens are spent, and the draft is then
// checked against it (sections, search intent, FAQ, where the certification appears).
import { similarity } from "@/lib/learning";
import { carries } from "./keywords";
import { splitSections } from "@/lib/sections";
import type { Intent, Profile } from "./profile";

export interface ContractSection { h2: string; proves: string; keyword?: string; words?: number; elements?: string[] }
export interface Contract {
  intent: Intent;
  reader_question: string;
  h1: string;
  primary_keyword: string;
  direct_answer: string;
  sections: ContractSection[];
  faq: string[];
  certification: { section: string; angle: string }[];
  cta: string;
  entities: string[];
  evidence_needed: string[];
  /** Search listing text. Planned with the outline, so no reviewer has to write it later. */
  meta_title: string;
  meta_description: string;
  slug: string;
}
export interface Issue { rule: string; severity: "blocker" | "warning"; message: string }

const INTENTS: Intent[] = ["question", "how-to", "comparison", "commercial", "informational"];
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9| ]+/g, " ").replace(/\s+/g, " ").trim();
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const list = (v: unknown) => (Array.isArray(v) ? v : []);
export const sameHeading = (a: string, b: string) => norm(a) === norm(b) || norm(a).includes(norm(b)) || norm(b).includes(norm(a)) || similarity(a, b) >= 0.6;
const FIXED = /^(faq|frequently asked|references|sources|table of contents|contents|key takeaways|tl;dr|summary|conclusion|next steps)/i;

export function contractInstruction(p: Profile, o: { productShort?: string; primary?: string; secondary: string[]; questions: string[] }): string {
  const must = [
    `intent must be one of ${INTENTS.join(", ")}; the heuristic from the title is "${p.intent}". Change it only if the reader's search clearly means something else.`,
    o.primary ? `primary_keyword: "${o.primary}".` : "primary_keyword: none of the assigned keywords matches this title, so choose it yourself: the phrase a searcher would type to find exactly this piece, built from the title's own words.",
    "h1: under 10 words, carries the primary keyword in natural wording, promises exactly what the piece delivers. When the working title already holds the keyword's words in any order, keep the working title: do not prepend or rearrange it to quote the phrase. Never bend the headline, the meta title or a sentence to fit a keyword that is about something else.",
    `sections: ${p.sections[0]} to ${p.sections[1]} H2s in reading order (do not list FAQ or References here). Every H2 must help answer reader_question; cut anything else. At least one H2 is phrased as the question readers search for.`,
    p.intent === "comparison" ? 'Comparison intent: name and compare the actual options (one H2 or H3 each) and include a section with "table" in elements.' : "",
    p.intent === "how-to" ? 'How-to intent: at least one section has "steps" in elements, in the order a reader would do them.' : "",
    o.secondary.length ? `Map each secondary keyword to the one section it fits (the "keyword" field): ${o.secondary.join("; ")}. Leave a keyword out rather than force it.` : "",
    p.faq ? `faq: ${p.faq} to ${p.faq + 2} questions this reader would ask about this piece's subject, in their words. A question about another subject does not belong, however often it is searched.${o.questions.length ? ` Assigned search questions, to use only where they pass that test: ${o.questions.join(" | ")}.` : ""}` : "faq: [] for this format.",
    p.product && o.productShort ? `certification: one or two sections in the middle of the piece where ${o.productShort} skills are a natural part of the answer (never the first section), plus the closing call to action. Each needs an angle: the skill or module it maps to.` : "certification: [] unless the brief asks for one.",
    p.code.blocks === 0 ? 'No section may have "code" in elements.' : `At most ${p.code.blocks} sections may have "code" in elements.`,
    p.words ? `The "words" budgets must add up to between ${p.words[0] || Math.round(p.words[1] * 0.7)} and ${p.words[1]}.` : "",
    "evidence_needed: the facts or figures that would make the piece stronger. The research step will source them; anything it cannot source is left out of the draft.",
  ].filter(Boolean);
  return `CONTENT CONTRACT (required). Keep the prose brief above it under 300 words: angle, reader, what to leave out. Then end with one fenced \`\`\`json block in exactly this shape:
{"intent":"...","reader_question":"the one question this piece answers, in the reader's words","h1":"...","primary_keyword":"...","direct_answer":"40 to 60 words that answer reader_question","sections":[{"h2":"...","proves":"one line: what this section must establish","keyword":"","words":200,"elements":["definition|example|steps|table|checklist|code"]}],"faq":["...?"],"certification":[{"section":"exact h2","angle":"..."}],"cta":"one call to action","entities":["up to 8 concepts to explain"],"evidence_needed":["..."],"meta_title":"60 characters or fewer, with the primary keyword","meta_description":"140 to 160 characters that state the answer and who it is for","slug":"3-to-6-lowercase-words"}
Contract rules:
${must.map((m) => `- ${m}`).join("\n")}`;
}

export function parseContract(text: string): Contract | null {
  const m = [...text.matchAll(/```json\s*([\s\S]*?)```/g)].at(-1);
  if (!m) return null;
  try {
    const r = JSON.parse(m[1]!) as Record<string, unknown>;
    const sections = list(r["sections"]).map((s) => s as Record<string, unknown>).filter((s) => str(s["h2"])).map((s) => ({ h2: str(s["h2"]).replace(/^#+\s*/, ""), proves: str(s["proves"]), keyword: str(s["keyword"]), words: Number(s["words"]) || 0, elements: list(s["elements"]).map(String) }));
    if (!sections.length) return null;
    return {
      intent: INTENTS.includes(r["intent"] as Intent) ? (r["intent"] as Intent) : "informational",
      reader_question: str(r["reader_question"]), h1: str(r["h1"]).replace(/^#+\s*/, ""), primary_keyword: str(r["primary_keyword"]), direct_answer: str(r["direct_answer"]),
      sections, faq: list(r["faq"]).map(String).filter(Boolean),
      certification: list(r["certification"]).map((c) => c as Record<string, unknown>).filter((c) => str(c["section"])).map((c) => ({ section: str(c["section"]), angle: str(c["angle"]) })),
      cta: str(r["cta"]), entities: list(r["entities"]).map(String).filter(Boolean).slice(0, 8), evidence_needed: list(r["evidence_needed"]).map(String).filter(Boolean).slice(0, 10),
      meta_title: str(r["meta_title"]), meta_description: str(r["meta_description"]), slug: str(r["slug"]),
    };
  } catch { return null; }
}

/** Prose part of the Strategist's answer (the brief), without the JSON block. */
export const briefOf = (text: string) => text.replace(/```json\s*[\s\S]*?```/g, "").trim();

/** Checked before drafting. Blockers send the contract back to the Strategist once. */
export function validateContract(c: Contract, p: Profile, o: { primaryKeyword?: string; productNames?: string[] } = {}): Issue[] {
  const out: Issue[] = [];
  const add = (rule: string, severity: Issue["severity"], message: string) => out.push({ rule, severity, message });
  const kw = o.primaryKeyword || c.primary_keyword;
  if (!c.h1) add("h1", "blocker", "The contract has no H1.");
  if (c.h1.split(/\s+/).filter(Boolean).length > 12) add("h1", "warning", "The H1 is longer than 12 words.");
  if (kw && c.h1 && !norm(c.h1).includes(norm(kw)) && !carries(c.h1, kw) && similarity(c.h1, kw) < 0.5) add("keyword", "warning", `The H1 does not carry the primary keyword "${kw}".`);
  if (!c.reader_question) add("intent", "blocker", "State the one reader question the piece answers.");
  const dw = c.direct_answer.split(/\s+/).filter(Boolean).length;
  if (dw < 25 || dw > 80) add("direct-answer", "warning", `The direct answer is ${dw} words; aim for 40 to 60.`);
  if (c.sections.length < p.sections[0] || c.sections.length > p.sections[1]) add("sections", c.sections.length < 2 ? "blocker" : "warning", `Plan ${p.sections[0]} to ${p.sections[1]} H2 sections (found ${c.sections.length}).`);
  const has = (el: string) => c.sections.some((s) => (s.elements ?? []).some((e) => e.toLowerCase().includes(el)));
  if (c.intent === "comparison" && !has("table")) add("intent", "blocker", "Comparison intent needs a section with a comparison table.");
  if (c.intent === "how-to" && !has("steps") && !has("checklist")) add("intent", "blocker", "How-to intent needs a section with ordered steps.");
  const codeSections = c.sections.filter((s) => (s.elements ?? []).some((e) => /code|script|command/i.test(e))).length;
  if (codeSections > p.code.blocks) add("code", "blocker", p.code.blocks === 0 ? "This reader and format allow no code; remove code from the plan." : `Plan at most ${p.code.blocks} sections with code (found ${codeSections}).`);
  if (p.faq && c.faq.length < p.faq) add("faq", "blocker", `Plan at least ${p.faq} FAQ questions (found ${c.faq.length}).`);
  if (p.product) {
    if (!c.certification.length) add("certification", "blocker", "Plan where the certification is woven into the body (one or two middle sections).");
    const first = c.sections[0]?.h2 ?? "";
    if (c.certification.some((x) => sameHeading(x.section, first))) add("certification", "blocker", "Keep the certification out of the first section; answer the reader first.");
    if (c.certification.length && !c.certification.some((x) => c.sections.slice(1, Math.max(2, c.sections.length - 1)).some((s) => sameHeading(s.h2, x.section)))) add("certification", "warning", "The certification is planned only at the end; weave it into a middle section too.");
    for (const n of o.productNames ?? []) if (n && c.sections[0] && c.sections[0].h2.toLowerCase().includes(n.toLowerCase())) add("certification", "blocker", "The first H2 names the certification; open on the reader's topic.");
  }
  if (p.words) {
    const sum = c.sections.reduce((n, s) => n + (s.words || 0), 0);
    if (sum && (sum > p.words[1] * 1.15 || (p.words[0] && sum < p.words[0] * 0.6))) add("length", "warning", `Section budgets add up to ${sum} words; the piece should be ${p.words[0] || 0} to ${p.words[1]}.`);
  }
  return out;
}

/** Repairs what can be repaired without the model, so a retry is only spent on real planning faults. */
export function repairContract(c: Contract, p: Profile): Contract {
  const sections = c.sections.map((s) => ({ ...s, elements: (s.elements ?? []).filter((e) => p.code.blocks > 0 || !/code|script|command/i.test(e)) }));
  const first = sections[0]?.h2 ?? "";
  return { ...c, sections, certification: c.certification.filter((x) => !sameHeading(x.section, first)), ...metaOf(c) };
}

/** Cuts at a word boundary, never mid-word. */
export function clip(text: string, max: number): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max + 1);
  return cut.slice(0, cut.lastIndexOf(" ") > max * 0.6 ? cut.lastIndexOf(" ") : max).replace(/[\s,;:.-]+$/, "");
}

/** The search listing: the Strategist's text when it fits the limits, otherwise built from the H1 and the direct answer. */
export function metaOf(c: Pick<Contract, "h1" | "direct_answer" | "primary_keyword"> & Partial<Pick<Contract, "meta_title" | "meta_description" | "slug">>): { meta_title: string; meta_description: string; slug: string } {
  const sentence = clip(c.direct_answer, 160);
  const stop = sentence.search(/[.!?](?=[^.!?]*$)/);
  return {
    meta_title: clip(c.meta_title || c.h1, 60),
    meta_description: c.meta_description && c.meta_description.length <= 160 ? c.meta_description.trim() : c.meta_description ? clip(c.meta_description, 160) : stop > 80 ? sentence.slice(0, stop + 1) : sentence,
    slug: (c.slug || c.primary_keyword || c.h1).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").split("-").slice(0, 8).join("-"),
  };
}

/** What the writer is bound to, as text. */
export function contractBrief(c: Contract): string {
  return [
    `READER QUESTION: ${c.reader_question}`,
    `SEARCH INTENT: ${c.intent}`,
    `H1 (use exactly): ${c.h1}`,
    `DIRECT ANSWER to open with (40 to 60 words, rewrite in your own words): ${c.direct_answer}`,
    `SECTIONS (use these H2s, in this order; do not add or drop H2s):\n${c.sections.map((s, i) => `${i + 1}. ## ${s.h2}${s.words ? ` (~${s.words} words)` : ""}: ${s.proves}${s.keyword ? ` [keyword: ${s.keyword}]` : ""}${s.elements?.length ? ` [include: ${s.elements.join(", ")}]` : ""}`).join("\n")}`,
    c.faq.length ? `FAQ (an H2 "Frequently Asked Questions" with each question as an H3, answered in 40 to 70 words):\n${c.faq.map((q) => `- ${q}`).join("\n")}` : "",
    c.certification.length ? `CERTIFICATION (weave in only here, as part of the answer, then once in the closing call to action):\n${c.certification.map((x) => `- In "${x.section}": ${x.angle}`).join("\n")}` : "",
    c.cta ? `CALL TO ACTION (one, at the end): ${c.cta}` : "",
    c.entities.length ? `EXPLAIN THESE CONCEPTS: ${c.entities.join(", ")}` : "",
  ].filter(Boolean).join("\n\n");
}

/** Words a reader reads: code and the reference list do not count. */
export const bodyWords = (md: string) => (md.replace(/```[\s\S]*?```/g, "").replace(/^##\s+(references|sources)[\s\S]*/im, "").match(/[A-Za-z0-9][A-Za-z0-9'|-]*/g) ?? []).length;

/** Holds the draft to the contract. Pure; runs before any reviewer is paid for. */
export function checkDraft(md: string, c: Contract, p: Profile, o: { productNames?: string[] } = {}): Issue[] {
  const out: Issue[] = [];
  const add = (rule: string, severity: Issue["severity"], message: string) => out.push({ rule, severity, message });
  const h1 = md.match(/^#\s+(.+)$/m)?.[1]?.trim() ?? "";
  if (!h1) add("h1", "blocker", "The draft has no H1.");
  else if (c.primary_keyword && !norm(h1).includes(norm(c.primary_keyword)) && !carries(h1, c.primary_keyword) && similarity(h1, c.primary_keyword) < 0.5 && !sameHeading(h1, c.h1)) add("keyword", "warning", `The H1 does not carry the primary keyword "${c.primary_keyword}".`);
  const parts = splitSections(md).filter((s) => s.heading);
  const h2s = parts.map((s) => s.heading);
  let cursor = -1;
  for (const s of c.sections) {
    const at = h2s.findIndex((h) => sameHeading(h, s.h2));
    if (at < 0) add("section-missing", "blocker", `Planned section is missing: "${s.h2}".`);
    else { if (at < cursor) add("section-order", "warning", `Section "${s.h2}" is out of the planned order.`); cursor = Math.max(cursor, at); }
  }
  const drift = h2s.filter((h) => !FIXED.test(h) && !c.sections.some((s) => sameHeading(h, s.h2)));
  if (drift.length) add("topic-drift", drift.length > 1 ? "blocker" : "warning", `Unplanned section${drift.length > 1 ? "s" : ""} (possible topic drift): ${drift.map((d) => `"${d}"`).join(", ")}.`);
  if (p.words) {
    const n = bodyWords(md);
    const [lo, hi] = p.words;
    // A writer told "too long" trims a little everywhere. Told which sections ran past their plan, and by how much, it cuts there.
    const cut = () => {
      const rows = c.sections.flatMap((s) => { const part = parts.find((x) => sameHeading(x.heading, s.h2)); const now = part ? bodyWords(part.text) : 0; return s.words && now > s.words * 1.15 ? [{ h2: s.h2, now, plan: s.words }] : []; }).sort((a, b) => (b.now - b.plan) - (a.now - a.plan)).slice(0, 4);
      return n > hi ? ` Cut at least ${n - hi} words.${rows.length ? ` Furthest past their plan: ${rows.map((r) => `"${r.h2}" has ${r.now} words (plan ${r.plan})`).join("; ")}.` : ""} Cut repetition and asides, never a sourced fact or a planned section.` : "";
    };
    if (n > hi * 1.25 || (lo && n < lo * 0.75)) add("length", "blocker", `The body is ${n} words; the brief asks for ${lo ? `${lo} to ` : "at most "}${hi}.${cut()}`);
    else if (n > hi * 1.08 || (lo && n < lo * 0.92)) add("length", "warning", `The body is ${n} words; the brief asks for ${lo ? `${lo} to ` : "at most "}${hi}.${cut()}`);
  }
  if (p.faq) {
    const faq = parts.find((s) => /faq|frequently asked/i.test(s.heading));
    const qs = faq?.text.match(/^(###\s+|\*\*).+\?/gm)?.length ?? 0;
    if (qs < Math.min(p.faq, c.faq.length || p.faq)) add("faq", "blocker", `The FAQ has ${qs} questions as H3 headings; the contract plans ${c.faq.length || p.faq}.`);
  }
  if (c.intent === "comparison" && !/^\|.+\|\s*\n\|[\s:|-]+\|\s*\n(\|.+\|\s*\n?){2,}/m.test(md)) add("intent", "blocker", "Comparison intent: add a comparison table with at least two options.");
  if (c.intent === "how-to" && (md.match(/^\s*\d+\.\s+\S/gm)?.length ?? 0) < 3) add("intent", "blocker", "How-to intent: give the steps as a numbered list.");
  const names = (o.productNames ?? []).filter(Boolean);
  if (p.product && names.length) {
    const mentions = (t: string) => names.reduce((n, name) => n + (t.toLowerCase().split(name.toLowerCase()).length - 1), 0);
    const body = parts.filter((s) => !FIXED.test(s.heading));
    const middle = body.slice(1, Math.max(2, body.length - 1));
    if (mentions(md) === 0) add("certification", "blocker", "The certification is never mentioned.");
    else if (middle.length && !middle.some((s) => mentions(s.text) > 0)) add("certification", "blocker", "The certification appears only at the start or end; weave it into the planned middle section as part of the answer.");
    const total = mentions(md), cap = Math.max(6, Math.round(bodyWords(md) / 180));
    if (total > cap) add("certification", "warning", `The certification is named ${total} times; that reads as a pitch. Keep it to about ${cap}.`);
  }
  return out;
}
