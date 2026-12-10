// Depth profile: what this reader, format and brief allow. Decided once, before any model call, and
// then enforced by the gates, so a student piece cannot drift into scripts and ATT&CK tables and a
// leader piece is not scored on commands it should not contain.
import type { ReadingLevel } from "@/lib/editorial";

export type Intent = "question" | "how-to" | "comparison" | "commercial" | "informational";
/** long: planned, researched, reviewed. derived: rewritten from supplied source text (newsletter, post-launch text). */
export type Lane = "long" | "derived";
export interface Profile {
  lane: Lane;
  depth: ReadingLevel;
  intent: Intent;
  code: { blocks: number; lines: number };
  technical: "none" | "light" | "full";
  words: [number, number] | null;
  faq: number;
  sections: [number, number];
  references: boolean;
  /** A certification must be woven into the body, not only the closing call to action. */
  product: boolean;
}

const FORMAT_WORDS: Record<string, [number, number]> = {
  "blog:seo": [1500, 2200], "blog:pmm": [1200, 1800], "resource:guide": [2000, 3500], "adg:board-brief": [800, 1200],
};
const num = (s: string) => Number(s.replace(/,/g, ""));

/** A word range stated in the brief wins over the format default. */
export function wordsFromBrief(brief: string): [number, number] | null {
  const range = brief.match(/(\d[\d,]{2,})\s*(?:to|-|–|—)\s*(\d[\d,]{2,})\s*words/i);
  if (range) return [num(range[1]!), num(range[2]!)];
  const cap = brief.match(/(?:under|at most|no more than|max(?:imum)?(?: of)?)\s*(\d[\d,]{2,})\s*words/i);
  if (cap) return [0, num(cap[1]!)];
  const one = brief.match(/(?:about|around|roughly|~)?\s*(\d[\d,]{2,})\s*words/i);
  if (one) { const n = num(one[1]!); return [Math.round(n * 0.85), Math.round(n * 1.15)]; }
  return null;
}

export function intentOf(title: string, primaryKeyword = ""): Intent {
  const t = `${title} ${primaryKeyword}`.toLowerCase();
  if (/\b(best|top \d+|vs\.?|versus|compare|comparison|alternatives?|which .* (should|is best))\b/.test(t)) return "comparison";
  if (/\bhow to\b|step[- ]by[- ]step|\b(tutorial|playbook|template|checklist|cheat sheet|walkthrough)\b/.test(t)) return "how-to";
  if (/^(what|why|will|is|are|can|does|do|should|who|when|where)\b/.test(title.trim().toLowerCase())) return "question";
  if (/\b(cost|price|pricing|salary|worth it|certifications?|courses?|training|exam)\b/.test(t)) return "commercial";
  return "informational";
}

export function deriveProfile(input: { type: string; subtype: string; level: ReadingLevel; brief: string; title: string; primaryKeyword?: string; product?: string }): Profile {
  const { type, subtype: sub, level: depth, brief } = input;
  const ac = `${type}:${sub}`;
  const lane: Lane = type === "amplify" || type === "cyber-brief" ? "derived" : "long";
  const asks = /\b(code|script|commands?|snippet|lab|hands-on|query|queries|detection rule)\b/i.test(brief);
  let code = { blocks: 0, lines: 0 };
  if (ac === "resource:cheat-sheet") code = { blocks: 40, lines: 30 };
  else if (ac === "resource:guide") code = depth === "practitioner" ? { blocks: 5, lines: 30 } : depth === "beginner" ? { blocks: 2, lines: 15 } : { blocks: 0, lines: 0 };
  else if (type === "resource" || type === "blog") code = depth === "practitioner" ? { blocks: 2, lines: 25 } : depth === "beginner" && asks ? { blocks: 1, lines: 12 } : { blocks: 0, lines: 0 };
  const technical: Profile["technical"] = lane === "derived" || type === "adg" ? "none" : ac === "resource:cheat-sheet" || depth === "practitioner" ? "full" : depth === "beginner" ? "light" : "none";
  const faqAsk = brief.match(/(\d+)\s*(?:FAQs?|frequently asked)/i);
  const faq = lane === "derived" ? 0 : faqAsk ? Number(faqAsk[1]) : ac === "blog:seo" ? 4 : ["blog", "resource"].includes(type) && !["cheat-sheet", "report"].includes(sub) || ["adg:explainer", "adg:role-guide"].includes(ac) ? 3 : 0;
  const words = lane === "derived" ? null : wordsFromBrief(brief) ?? FORMAT_WORDS[ac] ?? null;
  const top = words ? words[1] : 2000;
  return {
    lane, depth, code, technical, words, faq,
    intent: intentOf(input.title, input.primaryKeyword),
    sections: [top <= 1200 ? 3 : 4, top <= 1200 ? 6 : top <= 2200 ? 8 : 11],
    references: lane === "long",
    product: lane === "long" && !!input.product && input.product !== "EC-Council (brand)" && type !== "adg",
  };
}

/** The same rules in words, for the planner, the writer and both reviewers. */
export function profileRules(p: Profile, personaName = "the reader"): string {
  const depth = p.depth === "beginner"
    ? `DEPTH: ${personaName} is new to this. Explain every idea in plain language with one concrete, safe example. Define each term at first use. No attack walkthroughs, no MITRE ATT&CK tables, no CVE lists.`
    : p.depth === "leader"
      ? `DEPTH: ${personaName} decides and funds. Give decisions, trade-offs, risks, costs and what to ask the team. No commands, scripts or tool tutorials.`
      : `DEPTH: ${personaName} does this work. Give working detail a practitioner can use and would not find in a generic overview.`;
  const code = p.code.blocks === 0
    ? "CODE: none. Do not include code blocks, scripts, commands or ASCII diagrams."
    : `CODE: at most ${p.code.blocks} code block${p.code.blocks > 1 ? "s" : ""}, each ${p.code.lines} lines or fewer, each introduced by a sentence that says what it does and where it runs. Use only commands, flags and functions you are certain exist; a simpler correct example beats an impressive wrong one. Never present code as tested or human-validated.`;
  const words = p.words ? `LENGTH: ${p.words[0] ? `${p.words[0]} to ` : "at most "}${p.words[1]} words in the body.` : "";
  return [depth, code, words].filter(Boolean).join("\n");
}
