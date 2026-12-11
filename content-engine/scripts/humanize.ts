#!/usr/bin/env bun
// Deterministic side of the humanize stage. Free, no model calls.
//
//   bun scripts/humanize.ts scan draft.md [--json]       # AI writing patterns, by humanizer section
//   bun scripts/humanize.ts clean draft.md [-o out.md]   # remove invisible characters, normalize exotic spaces
//   bun scripts/humanize.ts guard before.md after.md     # did a rewrite drop a protected fact?
//
// Pattern ids follow the section numbers of the vendored humanizer skill (skills/humanizer/SKILL.md,
// MIT, blader/humanizer). Only patterns that text matching can find are here; the model handles the rest.
// The invisible-character clean-up covers the "Layer A" hygiene class (zero-width, bidi, tag characters,
// exotic spaces): it fixes rendering and copy-paste bugs and removes a prompt-injection carrier.
import { readFileSync, writeFileSync } from "node:fs";
import { brand } from "./lib/config";

export interface TellHit { id: string; section: number; label: string; strong: boolean; match: string }
export interface TellReport { hits: TellHit[]; strong: number; weak: number; words: number; weakPer1000: number; bySection: Record<string, number> }

type Rule = { id: string; section: number; label: string; strong: boolean; re: RegExp[] };
const W = (words: string[]) => new RegExp(`\\b(?:${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+")).join("|")})\\b`, "gi");

const RULES: Rule[] = [
  { id: "not_x_but_y", section: 1, label: "Not X but Y", strong: true, re: [
    /\bnot (?:just|only|merely|simply) [^.;!?\n]{1,80}?,?\s+but\b/gi,
    /\bit'?s not [^.;!?\n]{1,60}[,;] it'?s\b/gi,
    /\bis not (?:just |only )?about [^.;!?\n]{1,60}[.;,] (?:it'?s|it is) about\b/gi,
    /\b(?:this|that) (?:does not|doesn't) mean [^.!?\n]{1,80}\. (?:it|this|that) means\b/gi,
  ] },
  { id: "one_line_closer", section: 2, label: "One-line closers", strong: true, re: [
    W(["let that sink in", "read that again", "that distinction matters", "that is the real win", "that's the real win", "the message was clear", "and that changes everything"]),
    /(?:^|\n)(?:[A-Z][a-z]+\.){1}\s(?:[A-Z][a-z]+\.){2,}/g, // "No prior. No nostalgia. No rules." fragment rows
  ] },
  { id: "deep_sayings", section: 3, label: "Sayings that sound deep", strong: true, re: [
    W(["the real question is", "what really matters", "the heart of the matter", "the deeper issue", "in reality,"]),
  ] },
  { id: "staged_runup", section: 4, label: "Staged run-up", strong: true, re: [
    W(["let's dive in", "let's explore", "let's break this down", "let's break it down", "here's what you need to know", "here is what you need to know", "without further ado", "here's the thing", "the thing is,", "let's be honest", "real talk", "now let's look at"]),
    /(?:^|\n)\s*(?:Honestly|Look)\?/g,
  ] },
  { id: "arguing_with_no_one", section: 5, label: "Arguing with no one", strong: true, re: [
    W(["i'm not saying", "don't get me wrong", "this is not to say", "one might be tempted", "a tempting approach would be", "you might think"]),
    /\bthis (?:isn't|is not) (?:mainly |just )?about\b/gi,
  ] },
  { id: "chatbot_residue", section: 22, label: "Chatbot residue", strong: true, re: [
    W(["i hope this helps", "great question", "you're absolutely right", "let me know if you", "would you like me to", "here is an overview"]),
    /(?:^|\n)\s*(?:Certainly|Of course|Absolutely)!/g,
  ] },
  { id: "knowledge_disclaimer", section: 23, label: "Knowledge-limit disclaimers", strong: true, re: [
    W(["as of my last", "my last training", "while specific details are limited", "based on available information", "not widely documented", "not extensively documented", "it is believed that"]),
  ] },
  { id: "ai_words", section: 12, label: "Overused AI words", strong: false, re: [] }, // built from the skill list minus brand.json banned_phrases
  { id: "inflated_significance", section: 13, label: "Inflated significance", strong: false, re: [
    W(["stands as a testament", "plays a key role", "plays a crucial role", "plays a pivotal role", "plays a vital role", "marking a pivotal", "setting the stage for", "evolving landscape", "indelible mark", "the future looks bright", "exciting times ahead", "a step in the right direction", "continues to thrive", "reflects a broader", "lasting legacy"]),
  ] },
  { id: "sales_language", section: 16, label: "Sales language", strong: false, re: [
    W(["nestled", "in the heart of", "groundbreaking", "renowned", "diverse array", "breathtaking", "must-visit", "stunning", "commitment to excellence"]),
  ] },
  { id: "borrowed_authority", section: 17, label: "Borrowed authority", strong: false, re: [
    /\b(?:experts|analysts|observers|critics) (?:argue|say|believe|agree|warn|note)\b/gi,
    /\b(?:industry reports|studies|research) (?:show|shows|suggest|suggests|indicate|indicates)\b(?![^.\n]*\(\s*[A-Z][^)]*\d{4}\))/gi,
  ] },
  { id: "copula_avoidance", section: 18, label: "Avoiding is, are, has", strong: false, re: [W(["serves as", "stands as", "functions as", "operates as", "boasts"])] },
  { id: "clipped_contrast", section: 1, label: "Not X but Y (clipped or split)", strong: false, re: [
    /\b(?:is|are) (?:a |an )?[^,.;\n]{3,60}, not (?:a |an )?[^.;\n]{3,60}\./gi,
    /;\s*(?:it|this|that) (?:isn't|is not)\b/gi,
  ] },
  { id: "self_description", section: 25, label: "Writing about the document", strong: false, re: [
    W(["in this article, we will", "in this article we will", "this article will", "in this blog post, we", "this section is organized", "as mentioned above"]),
  ] },
];

const AI_WORDS = ["actually", "additionally", "align with", "bolstered", "crucial", "enduring", "enhance", "enhances", "garner", "interplay", "intricate", "intricacies", "meticulous", "meticulously", "quietly", "showcase", "showcases", "testament", "underscore", "underscores", "valuable", "vibrant", "highlights", "landscape", "pivotal", "robust", "tapestry", "delve", "deep dive"];

/** Prose only: drops front matter, fenced and inline code, URLs, blockquotes and image lines. */
export function proseOf(md: string): string {
  return md.replace(/^---\n[\s\S]*?\n---\n/, "").replace(/```[\s\S]*?```/g, "").replace(/`[^`\n]*`/g, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\]\([^)]*\)/g, "]").replace(/https?:\/\/\S+/g, "")
    .split("\n").filter((l) => !/^\s*>/.test(l)).join("\n");
}

export function scanTells(md: string): TellReport {
  const prose = proseOf(md);
  const banned = new Set(((brand().banned_phrases as string[]) ?? []).map((p) => p.toLowerCase()));
  const hits: TellHit[] = [];
  for (const r of RULES) {
    const res = r.id === "ai_words" ? [W(AI_WORDS.filter((w) => !banned.has(w)))] : r.re;
    for (const re of res) for (const m of prose.matchAll(new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g")))
      hits.push({ id: r.id, section: r.section, label: r.label, strong: r.strong, match: m[0].trim().slice(0, 80) });
  }
  // §19 bold labels: three or more list items that open with a bold "Label:".
  const boldLabels = md.split("\n").filter((l) => /^\s*(?:[-*]|\d+\.)\s+\*\*[^*]{1,40}:?\*\*:?/.test(l));
  if (boldLabels.length >= 3) hits.push({ id: "bold_labels", section: 19, label: "Bold as decoration", strong: false, match: `${boldLabels.length} list items open with a bold label` });
  // §20 title case headings (H2/H3 with two or more capitalized non-initial long words, nothing lowercase).
  for (const h of md.matchAll(/^#{2,3}\s+(.+)$/gm)) {
    const ws = h[1].replace(/[^A-Za-z\s'-]/g, " ").split(/\s+/).filter((w) => w.length > 3).slice(1);
    if (ws.length >= 2 && ws.every((w) => /^[A-Z]/.test(w)) && !ws.every((w) => /^[A-Z]+$/.test(w)))
      hits.push({ id: "title_case_heading", section: 20, label: "Decorative headings", strong: false, match: h[1].slice(0, 80) });
  }
  // §21 curly double quotes.
  const curly = (prose.match(/[“”]/g) ?? []).length;
  if (curly) hits.push({ id: "curly_quotes", section: 21, label: "Curly quotation marks", strong: false, match: `${curly} curly quotes` });
  const words = (prose.match(/[A-Za-z0-9'’|-]+/g) ?? []).length;
  const strong = hits.filter((h) => h.strong).length;
  const weak = hits.length - strong;
  const bySection: Record<string, number> = {};
  for (const h of hits) bySection[`§${h.section} ${h.label}`] = (bySection[`§${h.section} ${h.label}`] ?? 0) + 1;
  return { hits, strong, weak, words, weakPer1000: Number(((weak * 1000) / Math.max(1, words)).toFixed(1)), bySection };
}

// ---------- invisible characters ----------
const INVISIBLE = /[\u200B-\u200D\u2060\uFEFF\u00AD\u202A-\u202E\u2066-\u2069]|[\u{E0000}-\u{E007F}]/gu;
const EXOTIC_SPACE = /[\u00A0\u2000-\u200A\u202F\u205F\u3000]/g;

export function hygiene(text: string): { clean: string; invisible: number; spaces: number } {
  const invisible = (text.match(INVISIBLE) ?? []).length;
  const spaces = (text.match(EXOTIC_SPACE) ?? []).length;
  return { clean: text.replace(INVISIBLE, "").replace(EXOTIC_SPACE, " "), invisible, spaces };
}

// ---------- fact guard ----------
const CITE = /\(([A-Z][A-Za-z0-9&.,'’ |\[\]\-]{1,90}?),\s*((?:19|20)\d\d[a-z]?|n\.d\.(?:-[a-z])?)\)/g; // (Org, 2026) and APA (Org, n.d.-a)
const uniq = (xs: string[]) => [...new Set(xs)];

export function protectedItems(md: string) {
  const code = md.match(/```[\s\S]*?```/g) ?? [];
  const urls = uniq(md.match(/https?:\/\/[^\s)>\]"]+/g) ?? []);
  const noUrl = md.replace(/https?:\/\/[^\s)>\]"]+/g, " ").replace(/```[\s\S]*?```/g, " ");
  return {
    urls,
    code,
    citations: uniq([...noUrl.matchAll(CITE)].map((m) => `(${m[1]}, ${m[2]})`)),
    numbers: uniq((noUrl.match(/(?<![\w.])\$?\d[\d,]*(?:\.\d+)?\s?%?/g) ?? []).map((n) => n.trim()).filter((n) => n.replace(/\D/g, "").length >= 2 || /[%$]/.test(n))),
    cves: uniq(noUrl.match(/\bCVE-\d{4}-\d{4,}\b/g) ?? []),
    attack: uniq(noUrl.match(/\bT\d{4}(?:\.\d{3})?\b/g) ?? []),
    credentials: uniq(noUrl.match(/\b[A-Z]{1,3}\|[A-Z]{1,6}\b/g) ?? []),
    placeholders: uniq(noUrl.match(/\[(?:[A-Z][A-Z ]{2,}|EXPERT INPUT|VERIFY)[^\]]*\]/g) ?? []),
    h2: (md.match(/^##\s/gm) ?? []).length,
  };
}

/** Accept a rewrite only if every protected item survives and code blocks and the H2 count are unchanged. */
export function factGuard(before: string, after: string): { ok: boolean; missing: string[] } {
  const a = protectedItems(before);
  const b = protectedItems(after);
  const missing: string[] = [];
  for (const k of ["urls", "citations", "numbers", "cves", "attack", "credentials", "placeholders"] as const)
    for (const x of a[k]) if (!b[k].includes(x)) missing.push(`${k}: ${x}`);
  if (a.code.join("\n") !== b.code.join("\n")) missing.push("code blocks changed");
  if (a.h2 !== b.h2) missing.push(`H2 count ${a.h2} -> ${b.h2}`);
  return { ok: missing.length === 0, missing };
}

if (import.meta.main) {
  const [cmd, f, g] = process.argv.slice(2);
  const read = (p: string) => readFileSync(p, "utf8");
  if (cmd === "scan" && f) {
    const r = scanTells(read(f));
    if (process.argv.includes("--json")) console.log(JSON.stringify(r, null, 2));
    else { console.log(`${r.strong} strong, ${r.weak} weak (${r.weakPer1000} per 1,000 words)`); console.table(r.bySection); for (const h of r.hits) console.log(`  §${h.section} ${h.strong ? "STRONG" : "weak  "} ${h.match}`); }
    process.exit(r.strong ? 2 : 0);
  } else if (cmd === "clean" && f) {
    const o = process.argv.indexOf("-o");
    const r = hygiene(read(f));
    writeFileSync(o > 0 ? process.argv[o + 1] : f, r.clean);
    console.log(`removed ${r.invisible} invisible characters, normalized ${r.spaces} exotic spaces`);
  } else if (cmd === "guard" && f && g) {
    const r = factGuard(read(f), read(g));
    console.log(r.ok ? "OK: every protected item survived" : `REJECT:\n${r.missing.map((m) => `  ${m}`).join("\n")}`);
    process.exit(r.ok ? 0 : 2);
  } else console.log("usage: bun scripts/humanize.ts scan <md> [--json] | clean <md> [-o out] | guard <before> <after>");
}
