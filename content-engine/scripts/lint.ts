#!/usr/bin/env bun
// Deterministic SEO / AEO / GEO / AIO / readability / brand checks.
// Free to run, no model calls. Failed checks cap rubric criteria (config/rubric.json "caps"),
// so an LLM reviewer can never score past what the text proves.
import { readFileSync } from "node:fs";
import { brand, formatFor, rubric } from "./lib/config";
import {
  bullets, findSection, fkGrade, images, isQuestionHeading, links, paragraphs, parse, sentences, tables, words,
} from "./lib/markdown";
import { hygiene, scanTells } from "./humanize";
import { findCompetitors } from "./competitors";

export type Severity = "blocker" | "fail" | "warn";
export interface Check { id: string; pass: boolean; severity: Severity; detail: string; value?: unknown }
export interface LintOptions {
  format: string;
  keyword?: string;
  secondary?: string[];
  persona?: "beginner" | "practitioner" | "executive";
  mode?: "draft" | "final";
  today?: string; // YYYY-MM-DD
}
export interface LintResult {
  format: string;
  mode: string;
  checks: Check[];
  blockers: Check[];
  caps: Record<string, number>;
  metrics: Record<string, number | string | boolean>;
  fix_list: string[];
}

const SKIP_ANSWER = /^(key takeaways|takeaways|tl;dr|table of contents|contents|frequently asked questions|faqs?|references|sources|about the author|what to do next|next steps|conclusion)\b/i;
// (Organization, 2026) and APA no-date forms (Organization, n.d.) / (Organization [ORG], n.d.-a).
const CITE_RE = /\(([A-Z][A-Za-z0-9&.,'’ |\[\]\-]{1,90}?),\s*((?:19|20)\d\d|n\.d\.(?:-[a-z])?)[a-z]?\)/g;
const STAT_RE = /(\b\d+(?:\.\d+)?\s?%|\$\s?\d[\d,.]*\s*(?:million|billion|trillion|[MBK])?\b|\b\d[\d,.]*\s+(?:million|billion|trillion)\b|\b\d+\s+(?:out of|in)\s+\d+\b)/i;

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const count = (hay: string, needle: string) => (hay.match(new RegExp(`\\b${esc(needle)}\\b`, "gi")) ?? []).length;

function parseDate(s: string): Date | null {
  const iso = /(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (iso) return new Date(`${iso[1]}-${iso[2]}-${iso[3]}T00:00:00Z`);
  const d = Date.parse(s);
  return Number.isNaN(d) ? null : new Date(d);
}

export function lint(md: string, opts: LintOptions): LintResult {
  const fmt = formatFor(opts.format);
  const b = brand();
  const mode = opts.mode ?? "draft";
  const today = opts.today ? new Date(`${opts.today}T00:00:00Z`) : new Date();
  const doc = parse(md);
  const checks: Check[] = [];
  const add = (id: string, pass: boolean, severity: Severity, detail: string, value?: unknown) =>
    checks.push({ id, pass, severity, detail, value });
  const kw = opts.keyword?.trim().toLowerCase();
  const proseWords = words(doc.prose).length;

  // Structure
  add("single_h1", doc.h1Count === 1, "fail", doc.h1Count === 1 ? "One H1." : `Found ${doc.h1Count} H1 headings; use exactly one.`, doc.h1Count);

  // Byline block and capsule (AEO / AIO)
  const preLines = doc.preamble.split("\n").map((l) => l.trim()).filter(Boolean);
  const metaLine = (l: string) => /^(\*|_)*\s*(by\b|author:|written by|reviewed by|technically reviewed|last updated|updated:|published)/i.test(l) || /^\*?\*?(by|reviewed by|last updated)/i.test(l.replace(/[*_]/g, ""));
  const metaText = preLines.filter(metaLine).join(" \n ");
  const capsulePara = paragraphs(doc.preamble).find((p) => !p.split("\n").every(metaLine)) ?? "";
  const capsuleWords = words(capsulePara).length;
  add("answer_capsule", capsuleWords >= 40 && capsuleWords <= 60, "fail",
    capsuleWords === 0 ? "No answer paragraph between the byline and the first H2. Add a 40 to 60 word direct answer." : `Answer capsule is ${capsuleWords} words; target 40 to 60, quotable on its own.`, capsuleWords);
  if (kw) add("capsule_keyword", capsulePara.toLowerCase().includes(kw), "warn", "Primary keyword should appear in the answer capsule.");

  const bylineOk = /\bby\b/i.test(metaText) && !/\[AUTHOR\]/.test(metaText);
  const reviewerOk = /reviewed by/i.test(metaText) && !/\[REVIEWER\]/.test(metaText);
  add("byline", bylineOk && reviewerOk, "fail", bylineOk && reviewerOk ? "Byline and reviewer present." : "Add 'By <name>, <credential>' and 'Reviewed by <name>, <credential>' lines under the H1.");
  const upd = /(last updated|updated)[:\s*_]*([A-Za-z]+ \d{1,2}, \d{4}|\d{4}-\d{2}-\d{2})/i.exec(metaText);
  const updDate = upd ? parseDate(upd[2]) : null;
  const ageDays = updDate ? Math.round((today.getTime() - updDate.getTime()) / 86400000) : null;
  add("freshness", ageDays !== null && ageDays >= -1 && ageDays <= 183, "fail",
    ageDays === null ? "Add a 'Last updated: YYYY-MM-DD' line." : `Last updated ${ageDays} days ago; refresh within 6 months.`, ageDays ?? "none");
  const yearInTitle = /\b(20\d\d)\b/.exec(doc.h1 ?? "");
  add("stale_year", !yearInTitle || Number(yearInTitle[1]) >= today.getUTCFullYear(), "fail",
    yearInTitle ? `Title year ${yearInTitle[1]}.` : "No year in title.", yearInTitle?.[1] ?? "none");

  // Takeaways, FAQ, required sections, TOC
  const take = findSection(doc, /^(key takeaways|takeaways|tl;dr)/i);
  const takeN = take ? bullets(take.body).length : 0;
  const [tMin, tMax] = fmt.takeaways;
  add("key_takeaways", tMin === 0 || (takeN >= tMin && takeN <= tMax), "fail",
    take ? `Key takeaways has ${takeN} bullets; target ${tMin} to ${tMax}.` : `Add a "## Key takeaways" block with ${tMin} to ${tMax} bullets right after the answer capsule.`, takeN);

  const faq = findSection(doc, /^(frequently asked questions|faqs?)\b/i);
  const faqQs = faq ? doc.h3.filter((h) => h.line > faq.line && h.line < faq.line + faq.body.split("\n").length + 2) : [];
  const [fMin, fMax] = fmt.faq;
  add("faq", fMin === 0 || (faqQs.length >= fMin && faqQs.length <= fMax), "fail",
    `FAQ has ${faqQs.length} questions (### headings); target ${fMin} to ${fMax}.`, faqQs.length);
  const longFaq = faqQs.filter((q) => { const n = sentences(q.body.replace(/\n/g, " ")).length; return n < 1 || n > 5; });
  if (faqQs.length) add("faq_answer_length", longFaq.length === 0, "warn", longFaq.length ? `FAQ answers outside 2 to 4 sentences: ${longFaq.map((q) => q.heading).join("; ")}` : "FAQ answers sized well.");

  const missing = fmt.required_sections.filter((r) => !doc.sections.some((s) => s.heading.toLowerCase().includes(r.toLowerCase())));
  add("required_sections", missing.length === 0, "fail", missing.length ? `Missing sections: ${missing.join(", ")}.` : "All required sections present.", missing);
  if (fmt.toc) add("toc", !!findSection(doc, /^(table of contents|contents|in this article)/i), "warn", "Add a short table of contents after the takeaways.");

  // Question headings and section-level answers (AEO)
  const bodySections = doc.sections.filter((s) => !SKIP_ANSWER.test(s.heading));
  const qN = bodySections.filter((s) => isQuestionHeading(s.heading)).length;
  add("question_h2s", qN >= fmt.question_h2s_min, "fail", `${qN} question-style H2s; need at least ${fmt.question_h2s_min}.`, qN);
  const answerFails = bodySections.filter((s) => {
    const first = paragraphs(s.body.split(/\n###\s/)[0])[0];
    if (!first) return true;
    const s1 = sentences(first)[0] ?? "";
    return words(s1).length > 40;
  });
  const ratio = bodySections.length ? 1 - answerFails.length / bodySections.length : 1;
  add("section_answers", ratio >= 0.8, "fail",
    answerFails.length ? `Sections that do not open with a self-contained answer sentence of 40 words or fewer: ${answerFails.map((s) => s.heading).join("; ")}` : "Every section opens with its answer.", Math.round(ratio * 100));

  // Citations and references (GEO / sourcing)
  const refs = findSection(doc, /^references\b/i);
  const refLines = refs ? refs.body.split("\n").filter((l) => /\S/.test(l) && !/^#/.test(l)) : [];
  const refWithUrl = refLines.filter((l) => /https?:\/\//.test(l));
  add("references_section", !!refs && refWithUrl.length >= Math.min(3, fmt.citations_min), "fail",
    refs ? `References has ${refWithUrl.length} entries with URLs.` : "Add a '## References' section in APA style with working URLs.", refWithUrl.length);
  const abbr = new Map([...doc.prose.matchAll(/([A-Z][A-Za-z ,&-]{3,80}?) \[([A-Z]{2,10})\]/g)].map((m) => [m[2], m[1].trim()] as [string, string]));
  const cites = [...doc.prose.matchAll(CITE_RE)].map((m) => { const o = m[1].trim().replace(/\s*\[[^\]]*\]/, ""); return { org: abbr.get(o) ?? o, year: m[2] }; });
  const uniqueCites = [...new Map(cites.map((c) => [`${c.org}|${c.year}`, c])).values()];
  add("citation_count", uniqueCites.length >= fmt.citations_min, "fail", `${uniqueCites.length} unique (Organization, Year) citations; need ${fmt.citations_min}.`, uniqueCites.length);
  const refText = refLines.join("\n").toLowerCase();
  const unmatched = uniqueCites.filter((c) => {
    const bare = c.org.replace(/\s*\[[^\]]*\]/, "");
    const full = abbr.get(bare) ?? bare; // "CISA" -> "Cybersecurity and Infrastructure Security Agency" when defined as "Full name [CISA]"
    const key = full.toLowerCase().replace(/ et al\.?/, "").split(/[ ,&]/)[0];
    return !(refText.includes(key) && refText.includes(c.year.replace(/-[a-z]$/, "")));
  });
  add("citations_matched", unmatched.length === 0, "fail",
    unmatched.length ? `Citations with no matching References entry: ${unmatched.map((c) => `(${c.org}, ${c.year})`).join(", ")}` : "Every citation matches a reference.", unmatched.length);
  const sents = sentences(doc.prose.replace(/\n+/g, " "));
  const uncited: string[] = [];
  sents.forEach((s, i) => {
    if (!STAT_RE.test(s)) return;
    const near = s + " " + (sents[i + 1] ?? "");
    if (!new RegExp(CITE_RE.source).test(near) && !/\]\(https?:\/\//.test(near)) uncited.push(s.slice(0, 90));
  });
  add("uncited_stats", uncited.length === 0, "fail", uncited.length ? `Statistics without a citation in the same or next sentence: ${uncited.slice(0, 5).join(" | ")}` : "All statistics cited.", uncited.length);
  const tbl = tables(md);
  add("comparison_table", !fmt.comparison_table || tbl.some((n) => n >= 3), "fail", fmt.comparison_table ? `Tables with 3+ rows: ${tbl.filter((n) => n >= 3).length}. Add a comparison or framework table an engine can lift.` : "Not required.", tbl.length);

  // Placeholders and safety (publish gates)
  const ph = md.match(/\[(VERIFY|EXPERT INPUT|AUTHOR|REVIEWER)[^\]]*\]/gi) ?? [];
  add("placeholders", ph.length === 0, mode === "final" ? "blocker" : "warn",
    ph.length ? `${ph.length} open placeholders: ${[...new Set(ph.map((p) => p.slice(0, 40)))].join(", ")}. They block publication.` : "No open placeholders.", ph.length);
  const guar = (b.guarantee_patterns as string[]).filter((p) => new RegExp(p, "i").test(doc.prose));
  add("guarantees", guar.length === 0, "blocker", guar.length ? `Guaranteed-outcome language matched: ${guar.join(", ")}.` : "No guaranteed outcomes.");
  // Competitor firewall: names, aliases, certifications and domains (config/competitors.json). No override.
  const comp = [...new Set(findCompetitors(md).map((f) => (f.kind === "name" ? f.owner : f.term)))];
  add("competitor_mentions", comp.length === 0, "blocker", comp.length ? `Other training or certification providers named, cited or linked: ${comp.join(", ")}. Remove every mention and replace any source they supplied with a primary source.` : "No competitor names, certifications or links.", comp);

  // Voice (AI tells)
  const banned = (b.banned_phrases as string[]).map((p) => [p, count(doc.prose, p)] as const).filter(([, n]) => n > 0);
  const bannedN = banned.reduce((a, [, n]) => a + n, 0);
  add("banned_phrases", bannedN === 0, bannedN >= 4 ? "blocker" : "fail", bannedN ? `Stock AI phrases: ${banned.map(([p, n]) => `${p} (${n})`).join(", ")}.` : "No stock AI phrases.", bannedN);
  const dashes = (md.match(/[–—]/g) ?? []).length;
  if (b.style.forbid_em_dash) add("em_dash", dashes === 0, "fail", dashes ? `${dashes} en or em dashes; use commas, periods or parentheses.` : "No en or em dashes.", dashes);
  // Humanizer patterns (skills/humanizer): strong tells fail on one sighting, weak ones by density.
  const tells = scanTells(md);
  const tellsOk = tells.strong === 0 && tells.weakPer1000 <= 4;
  add("ai_tells", tellsOk, "fail", tellsOk ? "No strong AI writing patterns." : `${tells.strong} strong and ${tells.weak} weak AI writing patterns (${tells.weakPer1000} weak per 1,000 words): ${tells.hits.slice(0, 6).map((h) => `§${h.section} "${h.match}"`).join("; ")}. Run the humanize pass.`, { strong: tells.strong, weak: tells.weak });
  const hy = hygiene(md);
  add("invisible_chars", hy.invisible === 0, mode === "final" ? "blocker" : "warn", hy.invisible ? `${hy.invisible} invisible characters (zero-width, bidi or tag). Run: bun scripts/humanize.ts clean <file>.` : "No invisible characters.", hy.invisible);
  const starts = new Map<string, number>();
  sents.forEach((s) => { const k = words(s).slice(0, 2).join(" ").toLowerCase(); if (k) starts.set(k, (starts.get(k) ?? 0) + 1); });
  const [topStart, topN] = [...starts.entries()].sort((a, c) => c[1] - a[1])[0] ?? ["", 0];
  add("repetitive_starts", topN < 6, "warn", topN >= 6 ? `${topN} sentences start with "${topStart}". Vary sentence openings.` : "Sentence openings vary.", topN);

  // Readability
  const paras = paragraphs(doc.prose);
  const longParas = paras.filter((p) => sentences(p).length > b.style.max_paragraph_sentences);
  add("paragraph_length", longParas.length <= Math.max(1, Math.floor(paras.length * 0.05)), "fail",
    `${longParas.length} paragraphs longer than ${b.style.max_paragraph_sentences} sentences.`, longParas.length);
  const avgLen = sents.length ? words(sents.join(" ")).length / sents.length : 0;
  add("sentence_length", avgLen <= b.style.max_avg_sentence_words, "fail", `Average sentence ${avgLen.toFixed(1)} words; target ${b.style.max_avg_sentence_words} or fewer.`, Number(avgLen.toFixed(1)));
  const lengths = sents.map((s) => words(s).length);
  const mean = lengths.reduce((a, c) => a + c, 0) / (lengths.length || 1);
  const sd = Math.sqrt(lengths.reduce((a, c) => a + (c - mean) ** 2, 0) / (lengths.length || 1));
  add("sentence_variety", sd >= 5, "warn", `Sentence length spread ${sd.toFixed(1)} words; uniform rhythm reads as machine-written. Mix short and long sentences.`, Number(sd.toFixed(1)));
  const grade = fkGrade(doc.prose);
  const target = b.style.target_grade[opts.persona ?? "practitioner"];
  add("grade_level", grade <= target + 1, "fail", `Flesch-Kincaid grade ${grade.toFixed(1)}; target ${target} for ${opts.persona ?? "practitioner"} readers.`, Number(grade.toFixed(1)));
  const headingN = doc.sections.length + doc.h3.length;
  add("heading_density", proseWords / Math.max(1, headingN) <= b.style.words_per_heading * 1.4, "warn", `${Math.round(proseWords / Math.max(1, headingN))} words per heading; target about ${b.style.words_per_heading}.`);

  // Length
  const [wMin, wMax] = fmt.words;
  add("word_count", proseWords >= wMin * 0.9 && proseWords <= wMax * 1.15, "fail", `${proseWords} prose words; format target ${wMin} to ${wMax}.`, proseWords);

  // Keywords (SEO)
  if (kw) {
    const inH1 = (doc.h1 ?? "").toLowerCase().includes(kw);
    const inH2 = doc.sections.some((s) => s.heading.toLowerCase().includes(kw));
    const first100 = words(doc.prose).slice(0, 120).join(" ").toLowerCase().includes(kw);
    add("keyword_placement", inH1 && inH2 && first100, "fail", `Primary keyword in H1: ${inH1}, first 100 words: ${first100}, an H2: ${inH2}.`);
    const occ = count(doc.prose, kw);
    const density = (occ * words(kw).length * 100) / Math.max(1, proseWords);
    add("keyword_density", density <= 2.5, "blocker", `Primary keyword density ${density.toFixed(2)}% (${occ} uses). Over 2.5% reads as stuffing.`, Number(density.toFixed(2)));
    for (const sk of opts.secondary ?? []) {
      const n = count(doc.prose, sk.toLowerCase());
      if (n === 0) add(`secondary:${sk}`, false, "warn", `Secondary keyword "${sk}" not used; add once where natural.`);
    }
  }
  const lk = links(md);
  const internal = lk.filter((l) => /eccouncil\.org/i.test(l.url));
  add("internal_links", internal.length >= 2, "warn", `${internal.length} internal links to eccouncil.org; add 2 to 4 with natural anchors.`, internal.length);

  // Infographics (image search + 3-second summaries)
  const imgs = images(md);
  add("infographic_limit", imgs.length <= fmt.infographics_max, "fail", `${imgs.length} images; this format allows ${fmt.infographics_max}.`, imgs.length);
  const kwTokens = (kw ?? "").split(/\s+/).filter((t) => t.length > 2);
  const badMeta = imgs.filter((i) => {
    const file = i.src.split("/").pop() ?? "";
    const altOk = i.alt.length >= 20 && i.alt.length <= 125 && !/^(image|picture|graphic) of/i.test(i.alt);
    const fileOk = /^[a-z0-9-]+\.(png|webp|svg|jpg)$/.test(file) && (kwTokens.length === 0 || kwTokens.some((t) => file.includes(t)));
    return !(altOk && fileOk);
  });
  if (imgs.length) add("infographic_metadata", badMeta.length === 0, "fail", badMeta.length ? `Images with weak alt text or non keyword-led file names: ${badMeta.map((i) => i.src).join(", ")}` : "Image metadata ready for image search.", badMeta.length);

  // Caps from failed checks
  const caps: Record<string, number> = {};
  for (const c of rubric().caps) {
    const failed = checks.find((k) => k.id === c.check && !k.pass);
    if (failed) caps[c.criterion] = Math.min(caps[c.criterion] ?? 10, c.max);
  }
  const blockers = checks.filter((c) => !c.pass && c.severity === "blocker");
  const fix_list = checks.filter((c) => !c.pass && c.severity !== "warn").map((c) => `[${c.id}] ${c.detail}`)
    .concat(checks.filter((c) => !c.pass && c.severity === "warn").map((c) => `[${c.id}] (optional) ${c.detail}`));
  return {
    format: opts.format, mode, checks, blockers, caps,
    metrics: { words: proseWords, capsule_words: capsuleWords, question_h2s: qN, faq: faqQs.length, citations: uniqueCites.length, references: refWithUrl.length, images: imgs.length, grade: Number(grade.toFixed(1)), placeholders: ph.length, passed: checks.filter((c) => c.pass).length, total: checks.length },
    fix_list,
  };
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const file = args.find((a) => !a.startsWith("--") && !args[args.indexOf(a) - 1]?.startsWith("--"));
  const opt = (k: string) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : undefined; };
  if (!file) {
    console.error("Usage: bun scripts/lint.ts <draft.md> --format blog:seo [--keyword 'x'] [--secondary 'a,b'] [--persona practitioner] [--mode final] [--today YYYY-MM-DD]");
    process.exit(1);
  }
  const res = lint(readFileSync(file, "utf8"), {
    format: opt("format") ?? "blog:seo", keyword: opt("keyword"), secondary: opt("secondary")?.split(",").map((s) => s.trim()).filter(Boolean),
    persona: (opt("persona") as LintOptions["persona"]) ?? "practitioner", mode: (opt("mode") as "draft" | "final") ?? "draft", today: opt("today"),
  });
  console.log(JSON.stringify(res, null, 2));
  process.exit(res.blockers.length ? 2 : 0);
}
