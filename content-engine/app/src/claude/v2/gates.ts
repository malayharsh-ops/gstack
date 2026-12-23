// Every deterministic check on a draft, in one place, run BEFORE any reviewer is paid for.
// Each finding is either machine-fixable ("fix": it goes to the reviser) or a human gate ("human":
// a real author and reviewer, an expert's sign-off on code, sources the library does not hold, which
// the person can have Claude Code research for the piece).
// Human gates never trigger another model pass. They block approval, not the loop.
import { lintContent, lintScorecard, type LintIssue } from "@/lib/brand-lint";
import { lintSearchReady } from "@/lib/search-ready";
import { certificationNames, lintEditorial, readability, readingLevel } from "@/lib/editorial";
import { isQuestion } from "@/lib/keywords";
import { PRODUCTS } from "@/data/products";
import type { Scorecard } from "@/lib/scoring";
import { bodyWords, checkDraft, metaOf, type Contract } from "./contract";
import { attributionRisk, checkEvidence, packText, unstatedStats, type Evidence } from "./evidence";
import { checkCode, codeBlocks } from "./code";
import { voiceReport, type VoiceReport } from "./voice";
import { checkFormat } from "./format";
import type { Profile } from "./profile";
import { checkCitations, checkFaq, checkFiller, checkJargon, checkSourceFigures } from "./consistency";
import { isProductPage, productPage } from "../product-pages";

export type Gate = "brand" | "search" | "editorial" | "contract" | "evidence" | "code" | "voice";
/** The program page a piece's call to action links to, from the website's sitemap; empty when the program has none. */
export const ctaPage = (product: string) => productPage(product);
export interface Finding { gate: Gate; rule: string; severity: "blocker" | "warning"; kind: "fix" | "human"; message: string; excerpt?: string }
export interface GateInput {
  body: string; contentType: string; subtype?: string; keywords: string[]; product: string; extraProducts: string[]; readingLevel: unknown; title?: string;
  profile: Profile; contract: Contract | null; evidence: Evidence; facts: string; signedOff: string[]; entities?: string[];
  /** The text a rewritten piece was made from. Its figures are the only ones the piece may state. */
  source?: string;
  /** Keys of the findings a named person set aside for this piece. */
  waived?: string[];
}
export interface GateReport { findings: Finding[]; voice: VoiceReport; risk: "Low" | "Medium" | "High"; fixBlockers: Finding[]; humanGates: Finding[]; warnings: Finding[]; waived: Finding[] }

// Checks of style and structure can be wrong about one particular text, so a named person may set one
// aside for that piece, with a reason. The competitor rule, placeholders, sourcing, the byline and code
// checks are never in this list.
const WAIVABLE = new Set(["topical-opening", "tldr", "keyword-stuffing", "banned-word", "ai-slop", "credential", "length", "section-missing", "topic-drift", "faq", "intent", "certification", "format", "jargon", "faq-repeat"]);
// Rules written for a search article: a direct answer under the H1, an FAQ, a reference list. A newsletter
// or a pack of social posts has none of these, and a draft told to add them grows parts its format forbids.
const ARTICLE_ONLY = new Set(["faq", "answer-first", "references"]);
export const findingKey = (f: { rule: string; message: string; excerpt?: string }) => `${f.rule}|${f.excerpt || f.message}`;
export const canWaive = (f: Finding) => f.kind === "fix" && f.severity === "blocker" && WAIVABLE.has(f.rule);

const HUMAN_RULES = new Set(["experience"]);
const APA = /\([^()]+,\s*(?:19|20)\d{2}[a-z]?\)/;
// "Offensive security" is a discipline as well as a company name. In a heading or at the start of a
// sentence it is capitalized like the company, so the name counts only with company context around it.
const DISCIPLINE = /"Offensive Security"/;
const COMPANY_CONTEXT = /Offensive Security(?:'s|’s| Certified| Ltd| LLC|,? Inc)|\b(?:OffSec|OSCP|OSWE|OSEP|OSED)\b/;

// A program teaches; it cannot promise a job, a salary or a pass. A sentence that says so honestly ("no
// certification can guarantee a job") is the opposite of the fault, so a negation before the phrase clears it.
const PROMISE = /\b(?:guarantee[sd]?\s+(?:you\s+|that\s+you\s+)?(?:an?\s+|the\s+|your\s+)?(?:job|employment|placement|salary|raise|promotion|interview|career|pass)|(?:job|employment|placement|salary)\s+guarantee[ds]?|guaranteed\s+(?:job|employment|placement|salary|career|pass|to\s+(?:pass|get\s+hired|land))|100%\s+(?:job\s+)?placement|you\s+will\s+(?:get\s+hired|land\s+a\s+job|be\s+hired|get\s+the\s+job)|(?:ensures?|assures?)\s+(?:you\s+)?(?:a\s+job|employment|you\s+pass))\b/i;
const NEGATED = /\b(?:no|not|never|cannot|can't|can not|doesn't|does not|don't|do not|won't|will not|nobody|nothing|neither|nor|without|isn't|is not|rather than)\b[^.!?]{0,60}$/i;
export function promises(md: string): string[] {
  return md.replace(/```[\s\S]*?```/g, " ").split(/(?<=[.!?])\s+|\n+/).filter((sentence) => { const m = sentence.match(PROMISE); return !!m && !NEGATED.test(sentence.slice(0, m.index)); }).map((x) => x.trim().slice(0, 160));
}

// A note meant for the editor ("handoff note, not for publication") is not part of the piece. The model
// writes one when it disagrees with a fix; it belongs in the review, never in the body.
const EDITOR_NOTE = /\b(?:(?:editor(?:ial)?(?:'s|’s)?|handoff|hand-off)\s+(?:handoff\s+)?note|note\s+(?:to|for)\s+(?:the\s+)?(?:editor|reviewer|team)|not\s+for\s+publication)\b/i;

export function productNames(product: string, extra: string[]) {
  return certificationNames(PRODUCTS.filter((p) => p.code === product || extra.includes(p.code))).filter((n) => n && n !== "EC-Council");
}

export function runGates(i: GateInput): GateReport {
  const names = productNames(i.product, i.extraProducts);
  const long = i.profile.lane === "long";
  // Product data, the brief and pasted source material may be stated without a citation; a figure the
  // evidence does hold still needs its citation next to it. Figures nobody holds are caught by checkEvidence.
  const held = packText(i.evidence);
  // "Answer the reader before naming a certification" holds when the certification is the pitch. When the
  // reader's question is about the product itself (a framework explainer, "What is C|EH?"), the opening has to name it.
  const subject = `${i.title ?? ""} ${i.body.match(/^#\s+(.+)$/m)?.[1] ?? ""}`.toLowerCase();
  const aboutProduct = !i.profile.product || names.some((n) => n.length > 2 && subject.includes(n.toLowerCase()));
  const page = ctaPage(i.product);
  const keep = (l: LintIssue) => {
    if (!long && ARTICLE_ONLY.has(l.rule)) return false;
    if (l.rule === "topical-opening" && aboutProduct) return false;
    if (l.rule === "competitor" && DISCIPLINE.test(l.message) && !COMPANY_CONTEXT.test(l.excerpt)) return false;
    // The byline is one human gate, reported once (by the editorial check, as a blocker for long-form).
    if (l.rule === "experience" && l.severity === "warning") return false;
    if (l.rule === "unsourced-stat" && l.severity === "warning") return !APA.test(l.excerpt) && unstatedStats(l.excerpt, i.facts).length > 0;
    return !(l.rule === "unsourced-stat" && /APA in-text citation/.test(l.message));
  };
  const uncited: Finding[] = [];
  if (long) for (const paragraph of i.body.replace(/^##\s+(?:references|sources)\s*\n[\s\S]*/im, "").split(/\n\s*\n/)) {
    if (paragraph.startsWith("```") || APA.test(paragraph)) continue;
    const loose = unstatedStats(paragraph, i.facts).filter((x) => unstatedStats(x, held).length === 0);
    if (loose.length) uncited.push({ gate: "evidence", rule: "unsourced-stat", severity: "blocker", kind: "fix", message: `"${loose[0]!.trim()}" is in the evidence list but has no citation beside it. Add the in-text citation shown in the evidence, for example (Publisher, 2026).`, excerpt: paragraph.trim().slice(0, 160) });
  }
  const fromLint = (gate: Gate, all: LintIssue[]): Finding[] => all.filter(keep).map((l) => {
    const noSources = l.rule === "references" && !i.evidence.sources.length;
    return { gate, rule: l.rule, severity: l.severity, kind: HUMAN_RULES.has(l.rule) || noSources ? "human" as const : "fix" as const, message: noSources ? "No citable source for this topic in the library yet, so the piece has no references. Use Find sources for this piece, or paste source links into the brief; the engine will not invent them." : l.message, excerpt: l.excerpt };
  });
  const findings: Finding[] = [
    ...fromLint("brand", lintContent(i.body)),
    ...fromLint("search", lintSearchReady(i.body, i.keywords.filter((k) => !isQuestion(k)))),
    ...fromLint("editorial", lintEditorial(i.body, { longForm: long && ["blog", "resource", "adg"].includes(i.contentType), level: readingLevel(i.readingLevel), products: names, entities: i.entities ?? i.contract?.entities ?? [] })),
    ...(i.contract && long ? checkDraft(i.body, i.contract, i.profile, { productNames: names }).map((c) => ({ gate: "contract" as const, kind: "fix" as const, ...c })) : []),
    ...checkFormat(i.body, i.contentType, i.subtype ?? "").issues.map((f) => ({ gate: "contract" as const, kind: "fix" as const, ...f })),
    ...checkEvidence(i.body, i.evidence, i.facts).filter((e) => !(e.rule === "own-link" && isProductPage(e.excerpt))).map((e) => ({ gate: "evidence" as const, rule: e.rule, severity: e.severity, kind: e.rule === "own-link" ? "human" as const : "fix" as const, message: e.message, excerpt: e.excerpt })),
    ...uncited,
    ...checkCode(i.body, i.profile, i.signedOff).map((c) => ({ gate: "code" as const, rule: c.rule, severity: c.severity, kind: c.kind, message: c.message, excerpt: c.excerpt })),
    ...promises(i.body).map((excerpt) => ({ gate: "brand" as const, rule: "promise", severity: "blocker" as const, kind: "fix" as const, message: "Promises an outcome no program can guarantee (a job, a salary or a pass). Say what the program teaches and what the reader can do with it.", excerpt })),
    ...(i.body.replace(/```[\s\S]*?```/g, " ").split(/\n+/).filter((line) => EDITOR_NOTE.test(line)).slice(0, 2).map((line) => ({ gate: "editorial" as const, rule: "editor-note", severity: "blocker" as const, kind: "fix" as const, message: "A note to the editor is in the body. Delete it; nothing addressed to the team belongs in the piece.", excerpt: line.trim().slice(0, 160) }))),
    // The call to action links to the program's page as the website's sitemap lists it. A program with no
    // page in the sitemap is left for a person; the engine does not guess an address.
    ...(i.profile.product && i.body && !/\]\(https?:\/\/[^)\s]*eccouncil\.org/i.test(i.body) ? [page
      ? { gate: "search" as const, rule: "cta-link", severity: "blocker" as const, kind: "fix" as const, message: `The call to action has no link. Link its program name to ${page} (markdown link, once, in the closing call to action).` }
      : { gate: "search" as const, rule: "cta-link", severity: "warning" as const, kind: "human" as const, message: "The call to action has no link, and the sitemap lists no page for this program. Add the program page link before publishing." }] : []),
    ...(long ? [...checkCitations(i.body), ...checkFaq(i.body), ...checkJargon(i.body, { specialist: i.profile.depth === "practitioner", known: names })] : []).map((c) => ({ gate: (c.rule === "orphan-citation" || c.rule === "uncited-reference" ? "evidence" : "editorial") as Gate, kind: "fix" as const, ...c })),
    ...checkFiller(i.body).map((c) => ({ gate: "editorial" as const, kind: "fix" as const, ...c })),
    ...(!long && i.source ? checkSourceFigures(i.body, `${i.source} ${i.facts}`).map((c) => ({ gate: "evidence" as const, kind: "fix" as const, ...c })) : []),
  ];
  // A long piece written from fewer than two sources on its subject is honest but thin. The engine will not
  // fill the gap from memory, so the gap is named for the person instead of being scored against the draft.
  // With no source at all, the missing reference list above already says so.
  const onSubjectSources = i.evidence.sources.filter((x) => x.kind !== "authority").length;
  if (long && ["blog", "resource", "adg"].includes(i.contentType) && i.body && onSubjectSources < 2 && !findings.some((f) => f.rule === "references" && f.kind === "human")) {
    findings.push({ gate: "evidence", rule: "thin-sourcing", severity: "warning", kind: "human", message: `The library holds ${onSubjectSources ? "one source" : "no source"} on this subject, so the piece makes its points without statistics. To lift it, use Find sources for this piece (Claude Code finds primary sources and checks each passage against the page), or paste links to primary sources into the brief, each with the passage you want cited, then run the piece again.${i.evidence.gaps.length ? ` The plan asked for: ${i.evidence.gaps.slice(0, 3).map((g) => { const t = g.trim().replace(/[.;:\s]+$/, ""); return t.length > 140 ? `${t.slice(0, 137).trimEnd()}...` : t; }).join("; ")}.` : ""}` });
  }
  // The same fault is often reported by two linters; keep one line per rule and message.
  const seen = new Set<string>();
  const unique = findings.filter((f) => { const k = `${f.rule}|${f.message}`; if (seen.has(k)) return false; seen.add(k); return true; });
  const voice = voiceReport(i.body);
  if (long) for (const v of voice.findings) unique.push({ gate: "voice", rule: "voice", severity: "warning", kind: "fix", message: v });
  const evidenceIssues = checkEvidence(i.body, i.evidence, i.facts);
  const setAside = new Set(i.waived ?? []);
  const waived = unique.filter((f) => canWaive(f) && setAside.has(findingKey(f)));
  const live = unique.filter((f) => !waived.includes(f));
  return {
    findings: live, voice, risk: attributionRisk(evidenceIssues, i.evidence), waived,
    fixBlockers: live.filter((f) => f.kind === "fix" && f.severity === "blocker"),
    humanGates: live.filter((f) => f.kind === "human"),
    warnings: live.filter((f) => f.kind === "fix" && f.severity === "warning"),
  };
}

/** What the app counted, handed to the reviewers so they judge the writing instead of guessing numbers. */
export function measured(i: GateInput, r: GateReport): string[] {
  const long = i.profile.lane === "long";
  const n = bodyWords(i.body);
  const w = i.profile.words;
  const read = readability(i.body, readingLevel(i.readingLevel));
  const outline = r.findings.filter((f) => f.gate === "contract").length;
  const meta = i.contract ? metaOf(i.contract) : null;
  const format = checkFormat(i.body, i.contentType, i.subtype ?? "").counts;
  return [
    `Length: ${n.toLocaleString("en-US")} words in the body (code and the reference list are not counted)${w ? `; the brief asks for ${w[0] ? `${w[0]} to ` : "at most "}${w[1]}, and the app accepts ${w[0] ? `${Math.round(w[0] * 0.92)} to ` : "up to "}${Math.round(w[1] * 1.08)}.${n > w[1] * 1.08 ? ` Over by ${n - Math.round(w[1] * 1.08)} words: ask for cuts.` : w[0] && n < w[0] * 0.92 ? " Under the accepted range." : " Within the accepted range: do not mark the length down or ask for cuts to hit a number."}` : "."}`,
    `Reading level: about grade ${read.grade}, ${read.average} words a sentence; the target for this reader is grade ${read.target.grade} or lower.`,
    long ? `Code blocks: ${codeBlocks(i.body).length}; this reader and format allow ${i.profile.code.blocks}.` : "",
    long && i.contract ? (outline ? `Outline: ${outline} difference${outline > 1 ? "s" : ""} from the plan, listed under AUTOMATIC CHECKS.` : "Outline: every planned section and FAQ question is present, in order.") : "",
    long && meta ? `Search listing (kept with the outline, not in the body): meta title ${meta.meta_title.length} characters, meta description ${meta.meta_description.length} characters; both within limits.` : "",
    long ? "Byline, reviewer and date: added by the app from real people, after review." : "",
    r.humanGates.some((f) => f.rule === "thin-sourcing") ? "Sources: the library holds fewer than two on this subject, and the writer may not cite from memory. The person has been told. Judge whether every statement made is supported; do not ask for statistics or references the evidence does not hold." : "",
    r.humanGates.some((f) => f.rule === "cta-link") ? "Call to action link: the sitemap lists no page for this program, so the link is added by a person." : "",
    ...format,
    format.length ? "These format limits are the team's template and the app counts them. Judge the writing inside them: never ask for an addition that would break one, ask for a replacement instead." : "",
  ].filter(Boolean);
}

/** The search listing the SEO seat used to write, now taken from the outline and checked against the draft. */
export function listingReport(i: GateInput): string {
  if (!i.contract || i.profile.lane !== "long") return "";
  const m = metaOf(i.contract);
  const plain = i.keywords.filter((k) => !isQuestion(k));
  const kw = (plain[0] ?? i.contract.primary_keyword ?? "").toLowerCase();
  const text = i.body.toLowerCase();
  const h1 = (i.body.match(/^#\s+(.+)$/m)?.[1] ?? "").toLowerCase();
  const opening = (i.body.split(/^#\s+.+$/m)[1] ?? i.body).split(/\s+/).slice(0, 120).join(" ").toLowerCase();
  const h2s = [...i.body.matchAll(/^##\s+(.+)$/gm)].map((x) => x[1]!.toLowerCase());
  const yes = (b: boolean) => (b ? "yes" : "no");
  const uses = (k: string) => text.split(k.toLowerCase()).length - 1;
  return [
    `**Meta title:** ${m.meta_title}\n_${m.meta_title.length} characters (limit 60)_`,
    `**Meta description:** ${m.meta_description}\n_${m.meta_description.length} characters (limit 160)_`,
    `**URL slug:** ${m.slug}`,
    kw ? `**Primary keyword** "${kw}": in the H1 ${yes(h1.includes(kw))}, in the opening ${yes(opening.includes(kw))}, in an H2 ${yes(h2s.some((h) => h.includes(kw)))}, in the meta title ${yes(m.meta_title.toLowerCase().includes(kw))}; used ${uses(kw)} times.` : "",
    plain.length > 1 ? `| Secondary keyword | Uses |\n|---|---|\n${plain.slice(1).map((k) => `| ${k} | ${uses(k)} |`).join("\n")}` : "",
    "_Schema (Article and FAQ) is built from the visible text when you export the package._",
  ].filter(Boolean).join("\n\n");
}

/** Instructions for the reviser, most important first, capped so the fix list stays readable. */
export function fixList(r: GateReport, maxWarnings = 12): string[] {
  return [
    ...r.fixBlockers.map((f) => `MUST FIX (${f.gate}): ${f.message}${f.excerpt ? ` → "${f.excerpt}"` : ""}`),
    ...r.warnings.slice(0, maxWarnings).map((f) => `Should fix (${f.gate}): ${f.message}${f.excerpt ? ` → "${f.excerpt}"` : ""}`),
  ];
}

/** Three of the five reviewer seats are now filled by these checks, with no model call. */
export function deterministicCards(r: GateReport, listing = ""): Record<string, { card: Scorecard; report: string }> {
  const lines = (gates: Gate[]) => r.findings.filter((f) => gates.includes(f.gate));
  const make = (title: string, gates: Gate[], extra = ""): { card: Scorecard; report: string } => {
    const mine = lines(gates);
    const aside = r.waived.filter((f) => gates.includes(f.gate));
    const blockers = mine.filter((f) => f.kind === "fix" && f.severity === "blocker");
    const human = mine.filter((f) => f.kind === "human");
    const warn = mine.filter((f) => f.kind === "fix" && f.severity === "warning");
    const score = Math.max(0, 100 - blockers.length * 15 - warn.length * 3);
    const section = (label: string, fs: Finding[]) => fs.length ? `\n\n**${label}**\n${fs.map((f) => `- ${f.message}${f.excerpt ? ` ("${f.excerpt}")` : ""}`).join("\n")}` : "";
    return {
      card: { score, criteria: [], blockers: blockers.map((b) => b.message), summary: `${blockers.length} to fix, ${warn.length} warnings, ${human.length} waiting on a person. Automatic check, no model call.` },
      report: `${extra}Score: ${score}/100\n\n_${title}: automatic check (deterministic rules, no model call)._${section("Must fix", blockers)}${section("Should fix", warn)}${section("Needs a person", human)}${section("Set aside by a person, with a reason on record", aside)}${mine.length || aside.length ? "" : "\n\nNothing found."}`,
    };
  };
  return {
    guardian: make("Brand and style", ["brand", "voice"]),
    seo: make("Search readiness and outline", ["search", "contract"], listing ? `${listing}\n\n` : ""),
    plagiarism: make("Sources and attribution", ["evidence", "editorial", "code"], `Risk: ${r.risk}\n\n`),
  };
}

/** The lint card stored with each pass, counting only what a machine can fix. */
export const lintCard = (r: GateReport) => lintScorecard(r.findings.filter((f) => f.kind === "fix").map((f) => ({ rule: f.rule as LintIssue["rule"], severity: f.severity, line: 0, excerpt: f.excerpt ?? "", message: f.message })));
