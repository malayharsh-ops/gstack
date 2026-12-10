// Evidence-bound writing. The app page has no web access, so a draft may cite only what is in the
// evidence pack: research briefs and approved snippets from the knowledge library, the registered
// authority sources, and links the person pasted into the brief. The checks below are deterministic:
// a URL outside the pack, or a figure no source states, is caught without a model call.
import { mentionsCompetitor } from "../research-core";
import { mainClause, specific, stems } from "./keywords";

export interface Source { id: string; kind: "research" | "snippet" | "archive" | "authority" | "supplied"; title: string; publisher: string; url: string; year: string; text: string }
export interface Claim { id: string; text: string; source: string; supports?: string }
export interface Evidence { sources: Source[]; claims: Claim[]; gaps: string[]; notes: string }
export interface EvidenceIssue { rule: "unlisted-url" | "own-link" | "ungrounded-figure" | "ungrounded-cve" | "misattributed-figure"; severity: "blocker" | "warning"; message: string; excerpt: string }

const PUBLISHERS: Record<string, string> = { "arxiv.org": "arXiv", "cisa.gov": "CISA", "nist.gov": "NIST", "mitre.org": "MITRE", "bleepingcomputer.com": "BleepingComputer", "thehackernews.com": "The Hacker News", "feedburner.com": "The Hacker News", "darkreading.com": "Dark Reading", "eccouncil.org": "EC-Council", "mit.edu": "MIT News", "stanford.edu": "Stanford HAI", "cmu.edu": "Carnegie Mellon CyLab", "owasp.org": "OWASP", "iso.org": "ISO", "europa.eu": "European Union", "bls.gov": "U.S. Bureau of Labor Statistics", "enisa.europa.eu": "ENISA", "first.org": "FIRST" };
export const hostOf = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, "").toLowerCase(); } catch { return ""; } };
export function publisherOf(url: string, hint = ""): string {
  if (hint) return hint;
  const host = hostOf(url);
  for (const [k, v] of Object.entries(PUBLISHERS)) if (host === k || host.endsWith(`.${k}`)) return v;
  const base = host.split(".").slice(-2, -1)[0] ?? host;
  return base ? base.charAt(0).toUpperCase() + base.slice(1) : "Source";
}
export const normUrl = (u: string) => u.trim().replace(/[).,;:!?\]>"']+$/, "").replace(/#.*$/, "").replace(/\/+$/, "").replace(/^http:/, "https:").replace(/^https:\/\/www\./, "https://").toLowerCase();
const yearOf = (s: string) => s.match(/\b(20[12]\d)\b/)?.[1] ?? "";
/** The four-digit year in a date of any shape ("2026-12-08", "Tue, 08 Dec 2026 10:00:00 +0530"); empty when there is none, never a fragment of the date. */
export const yearIn = (s: string) => s.match(/\b(?:19|20)\d{2}\b/)?.[0] ?? "";

/** The words that name what a piece is about: the title's main clause, without the field's own name.
 *  A subtitle ("A Step-by-Step Guide and Template") describes the format, not the subject. */
export function subjectOf(title: string): string[] {
  const all = specific(stems(title));
  const main = specific(stems(mainClause(title)));
  return main.length >= 2 ? main : all;
}

/** The library hits that are about this piece. The search behind them ranks by shared words, so a library
 *  that holds nothing on a subject still returns its ten nearest items, and a writer told to work from
 *  evidence then builds paragraphs around them (a licence-key story in a ransomware playbook). A hit stays
 *  only when it holds at least two of the subject's words and most of their weight, where a word shared by
 *  many hits ("incident", "response") weighs little and a rare one ("ransomware") weighs a lot. Links a
 *  person pasted never pass through here: the person chose them. */
export function onSubject<T extends { title: string; text: string }>(title: string, hits: T[]): T[] {
  const subject = subjectOf(title);
  if (!subject.length || !hits.length) return hits;
  const words = hits.map((h) => new Set(stems(`${h.title} ${h.text}`)));
  const raw = subject.map((w) => { const df = words.filter((set) => set.has(w)).length; return df ? Math.log(1 + hits.length / df) : 0; });
  // A subject word no hit contains cannot be matched by any of them; it counts as much as the rarest word that can.
  const top = Math.max(...raw, 1);
  const weight = raw.map((x) => x || top);
  const total = weight.reduce((a, x) => a + x, 0);
  const need = Math.min(2, subject.length);
  return hits.filter((_, i) => {
    const held = subject.map((w, j) => (words[i]!.has(w) ? j : -1)).filter((j) => j >= 0);
    return held.length >= need && held.reduce((a, j) => a + weight[j]!, 0) / total >= 0.5;
  });
}

/** Links the person pasted into the source material, each with the text around it. */
export function suppliedSources(material: string): Omit<Source, "id">[] {
  const out: Omit<Source, "id">[] = [];
  const lines = material.split("\n");
  lines.forEach((line, i) => {
    for (const m of line.matchAll(/https?:\/\/[^\s)>\]]+/g)) {
      const url = m[0].replace(/[).,;:!?\]>"']+$/, "");
      const title = line.slice(0, m.index).replace(/^[\s\d.)*-]+/, "").replace(/[\s(:-]+$/, "").trim() || publisherOf(url);
      out.push({ kind: "supplied", title: title.slice(0, 160), publisher: publisherOf(url), url, year: yearOf(`${line} ${lines[i + 1] ?? ""}`), text: [line, lines[i + 1] ?? "", lines[i + 2] ?? ""].join(" ").slice(0, 900) });
    }
  });
  return out;
}

/** Numbers the pack would have to contain for a claim to count as grounded (years are ignored). */
export function figures(text: string): string[] {
  return [...new Set((text.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((n) => n.replace(/,/g, "").replace(/\.0+$/, "")).filter((n) => !/^(19|20)\d{2}$/.test(n)))];
}
const digits = (text: string) => ` ${text.replace(/(\d),(?=\d{3})/g, "$1")} `;
const states = (hay: string, n: string) => new RegExp(`(^|[^\\d.])${n.replace(".", "\\.")}(?![\\d]|\\.\\d)`).test(hay);

/** Number the sources, drop competitors and duplicates. */
export function buildPack(found: Omit<Source, "id">[], max = 14): Source[] {
  const seen = new Set<string>();
  const out: Source[] = [];
  for (const s of found) {
    const key = normUrl(s.url);
    if (!/^https:\/\//.test(key) || seen.has(key) || mentionsCompetitor(`${s.title} ${s.url} ${s.publisher}`)) continue;
    seen.add(key);
    out.push({ ...s, year: yearIn(s.year), id: `S${out.length + 1}` });
    if (out.length >= max) break;
  }
  return out;
}

export function ledgerInstruction(needs: string[]): string {
  return `You are the research step. You have NO web access. Work only from the SOURCES below.
Return one fenced \`\`\`json block: {"claims":[{"id":"C1","text":"one sentence stating the fact or figure exactly as the source states it","source":"S3","supports":"the planned H2 it helps"}],"gaps":["what the piece needs that no source states"],"notes":"at most 100 words: definitions and product facts worth using"}
Rules:
- A claim must be stated by the source you name. Copy figures exactly; never round, convert or combine them. No claim from memory.
- Authority sources (kind "authority") may be cited only for what the framework or body is and what it covers, never for figures.
- At most 12 claims; prefer the ones the outline needs. If the sources do not help this piece, return "claims": [] and list the gaps. An empty list is a correct answer.
${needs.length ? `- The outline asked for: ${needs.join(" | ")}. Put each one you cannot source under "gaps".` : ""}`;
}

export function parseLedger(text: string, sources: Source[]): { claims: Claim[]; gaps: string[]; notes: string; dropped: string[] } {
  const m = [...text.matchAll(/```json\s*([\s\S]*?)```/g)].at(-1) ?? text.match(/(\{[\s\S]*\})/);
  let raw: { claims?: unknown[]; gaps?: unknown[]; notes?: unknown } = {};
  try { raw = JSON.parse(m?.[1] ?? "{}"); } catch { raw = {}; }
  const byId = new Map(sources.map((s) => [s.id, s]));
  const claims: Claim[] = [];
  const dropped: string[] = [];
  for (const c of (Array.isArray(raw.claims) ? raw.claims : []) as Record<string, unknown>[]) {
    const text = String(c["text"] ?? "").trim();
    const src = byId.get(String(c["source"] ?? ""));
    if (!text || !src) { if (text) dropped.push(`${text} (no such source)`); continue; }
    const hay = digits(`${src.title} ${src.text}`);
    const missing = figures(text).filter((n) => !states(hay, n));
    if (missing.length && src.kind !== "authority") { dropped.push(`${text} (figure ${missing.join(", ")} is not in ${src.id})`); continue; }
    if (src.kind === "authority" && figures(text).length) { dropped.push(`${text} (authority sources are not used for figures)`); continue; }
    claims.push({ id: `C${claims.length + 1}`, text, source: src.id, supports: String(c["supports"] ?? "") });
  }
  return { claims: claims.slice(0, 12), gaps: (Array.isArray(raw.gaps) ? raw.gaps : []).map(String).filter(Boolean).slice(0, 10), notes: String(raw.notes ?? "").slice(0, 900), dropped };
}

export const apa = (s: Source, year = s.year || "n.d.") => `${s.publisher}. (${year}). ${s.title}. ${s.url}`;

/** The year to cite each source with. Two listed sources from one publisher in one year get letters (2026a, 2026b), so a citation always points at one reference. */
export function citeYears(sources: Source[]): Map<string, string> {
  const groups = new Map<string, Source[]>();
  for (const s of sources) { const k = `${s.publisher}|${s.year}`; groups.set(k, [...(groups.get(k) ?? []), s]); }
  const out = new Map<string, string>();
  for (const g of groups.values()) g.forEach((s, i) => out.set(s.id, g.length > 1 ? `${s.year || "n.d.-"}${String.fromCharCode(97 + i)}` : s.year || "n.d."));
  return out;
}

/** What the writer may cite, as text. */
export function evidenceBrief(e: Evidence): string {
  if (!e.sources.length) return "EVIDENCE: none. The library has no citable source for this topic yet. Write without statistics, percentages, money amounts or dated findings; explain mechanisms and give examples instead. Do not write a References section and do not cite anything.";
  const used = new Set(e.claims.map((c) => c.source));
  const listed = e.sources.filter((s) => used.has(s.id) || s.kind === "authority" || s.kind === "supplied");
  const years = citeYears(listed);
  const cite = (s: Source) => `(${s.publisher}, ${years.get(s.id) ?? (s.year || "n.d.")})`;
  return [
    "EVIDENCE (the only things you may cite). Statistics, percentages, money amounts and dated findings may appear ONLY if they are in CLAIMS, worded faithfully, with the in-text citation shown, in the sentence that states them. Copy each citation exactly, letter included. Anything else is written without figures.",
    e.claims.length ? `CLAIMS:\n${e.claims.map((c) => { const s = e.sources.find((x) => x.id === c.source)!; return `- ${c.text} ${cite(s)}${c.supports ? ` [for: ${c.supports}]` : ""}`; }).join("\n")}` : "CLAIMS: none could be grounded. Write without figures.",
    `REFERENCES you may list under "## References" (APA; copy each line exactly; list only the ones you cite):\n${listed.map((s) => `- ${apa(s, years.get(s.id))}`).join("\n") || "(none)"}`,
    "Never add a URL, source, study or figure that is not listed here.",
  ].join("\n\n");
}

// A statistic-like phrase. Each alternative takes the whole number, so "$4.88 million" is one figure (4.88),
// never "$4" and "88 million".
const NUM = String.raw`\d[\d,]*(?:\.\d+)?`;
const SCALE = String.raw`(?:\s?(?:thousand|million|billion|trillion)\b)?`;
const STAT = new RegExp(String.raw`\b${NUM}\s?%|[$€£]\s?${NUM}${SCALE}|\bUSD\s?${NUM}${SCALE}|\b${NUM}\s?(?:percent|million|billion|trillion)\b|\b\d+(?:\.\d+)?x\b|\b\d[\d,]*\s+(?:days?|hours?|minutes?|times|fold)\s+(?:faster|slower|more|less|longer|shorter|sooner|quicker)`, "i");

const STAT_G = new RegExp(STAT.source, "gi");
const CITED = /\(([^()]+?),\s*(?:(?:19|20)\d{2}[a-z]?|n\.d\.(?:-[a-z])?)\)/g;
const CVE = /\bCVE-\d{4}-\d{4,7}\b/gi;
/** The statistic-like phrases in a passage whose figures `hay` does not state. */
export function unstatedStats(passage: string, hay: string): string[] {
  const h = digits(hay);
  return [...passage.matchAll(STAT_G)].map((m) => m[0]).filter((x) => figures(x).some((n) => !states(h, n)));
}
/** Everything the pack states, as one searchable text. */
export const packText = (e: Evidence) => `${e.sources.map((s) => `${s.title} ${s.text}`).join(" ")} ${e.claims.map((c) => c.text).join(" ")}`;

/** Deterministic grounding check of a draft. `facts` is text the piece may state without a citation (product data, the brief, pasted source material, house references). */
export function checkEvidence(md: string, e: Evidence, facts = ""): EvidenceIssue[] {
  const out: EvidenceIssue[] = [];
  // Links in the brief, the product data and pasted source material count as listed, each normalized on
  // its own (a "www." or a trailing slash must not make a supplied link look like a stranger).
  const listed = new Set([...e.sources.map((s) => normUrl(s.url)), ...(facts.match(/https?:\/\/[^\s)>\]"']+/g) ?? []).map(normUrl)]);
  const seen = new Set<string>();
  for (const m of md.matchAll(/https?:\/\/[^\s)>\]"']+/g)) {
    const url = normUrl(m[0]);
    if (seen.has(url)) continue;
    seen.add(url);
    if (listed.has(url) || [...listed].some((l) => url.startsWith(`${l}/`))) continue;
    if (/(^|\.)eccouncil\.org$/.test(hostOf(m[0]))) out.push({ rule: "own-link", severity: "warning", message: "EC-Council link not confirmed by the library; check that the page exists before publishing.", excerpt: m[0] });
    else out.push({ rule: "unlisted-url", severity: "blocker", message: "This URL is not in the evidence list. Remove it and the claim it supports, or add the source to the brief.", excerpt: m[0] });
  }
  const hay = digits(`${e.sources.map((s) => `${s.title} ${s.text}`).join(" ")} ${e.claims.map((c) => c.text).join(" ")} ${facts}`);
  const prose = md.replace(/```[\s\S]*?```/g, "").replace(/^##\s+(references|sources)\s*\n[\s\S]*/im, "");
  const stated = digits(facts);
  const bySource = e.sources.map((s) => ({ s, hay: digits(`${s.title} ${s.text} ${e.claims.filter((c) => c.source === s.id).map((c) => c.text).join(" ")}`) }));
  const sentences = prose.split(/(?<=[.!?])\s+|\n+/);
  for (const sentence of sentences) {
    if (!STAT.test(sentence) || /^\s*(#|\|?\s*[-:| ]+\|)/.test(sentence)) continue;
    const bare = sentence.replace(/\([^()]*,\s*(?:19|20)\d{2}[a-z]?\)/g, " ");
    const missing = figures(bare).filter((n) => !states(hay, n));
    // Every statistic in the sentence is held to the evidence, not only the first one.
    const stat = missing.length ? (bare.match(STAT_G) ?? []).find((x) => figures(x).some((n) => missing.includes(n))) : undefined;
    if (stat) { out.push({ rule: "ungrounded-figure", severity: "blocker", message: `The figure "${stat.trim()}" is not stated by any source in the evidence list. Cut the figure and make the point without it.`, excerpt: sentence.trim().slice(0, 180) }); continue; }
    // A figure that one source states, cited to a different publisher, is a misattribution. Checked only when
    // the sentence cites exactly one publisher and that publisher is in the evidence list.
    const cited = [...new Set([...sentence.matchAll(CITED)].map((m) => m[1]!.trim().toLowerCase()))];
    const mine = cited.length === 1 ? bySource.filter((x) => x.s.publisher.toLowerCase() === cited[0]) : [];
    if (!mine.length) continue;
    for (const figure of sentence.replace(CITED, " ").match(STAT_G) ?? []) {
      const n = figures(figure).find((f) => !states(stated, f) && !mine.some((x) => states(x.hay, f)));
      const other = n ? bySource.find((x) => !mine.includes(x) && states(x.hay, n)) : undefined;
      if (other) { out.push({ rule: "misattributed-figure", severity: "blocker", message: `The figure "${figure.trim()}" is cited to ${mine[0]!.s.publisher}, but in the evidence list it comes from ${other.s.publisher}. Cite the source that states it, or cut the figure.`, excerpt: sentence.trim().slice(0, 180) }); break; }
    }
  }
  // A vulnerability identifier is a checkable fact. One that no source or supplied material names came from memory.
  const named = `${e.sources.map((s) => `${s.title} ${s.text} ${s.url}`).join(" ")} ${e.claims.map((c) => c.text).join(" ")} ${facts}`.toUpperCase();
  for (const id of new Set((prose.match(CVE) ?? []).map((x) => x.toUpperCase()))) {
    if (!named.includes(id)) out.push({ rule: "ungrounded-cve", severity: "blocker", message: `${id} is not named by any source in the evidence list. Cut it, or paste the advisory link into the brief.`, excerpt: (sentences.find((x) => x.toUpperCase().includes(id)) ?? id).trim().slice(0, 180) });
  }
  return out;
}

/** The Auditor's verdict, now computed rather than guessed: used for the app's attribution-risk tile. */
export function attributionRisk(issues: EvidenceIssue[], e: Evidence): "Low" | "Medium" | "High" {
  if (issues.some((i) => i.severity === "blocker")) return "High";
  return !e.sources.length || e.gaps.length || issues.length ? "Medium" : "Low";
}

/** Human-readable record of what the research step found, kept with the piece. */
export function evidenceReport(e: Evidence, dropped: string[] = []): string {
  if (!e.sources.length) return "## Evidence\n\nThe knowledge library holds no citable source for this topic, and the brief supplied none. The draft is written without statistics. To add sourced facts, paste links into the source material or request a research scan, then re-run.\n\nNo live web access was used.";
  return [
    `## Evidence pack\n\n${e.sources.length} sources from your knowledge library and the links in the brief. No live web access was used, and nothing outside this list may be cited.`,
    `| # | Source | Year | Kind |\n|---|---|---|---|\n${e.sources.map((s) => `| ${s.id} | [${s.publisher}: ${s.title.replace(/\|/g, "/")}](${s.url}) | ${s.year || "n.d."} | ${s.kind} |`).join("\n")}`,
    e.claims.length ? `## Claims the writer may use\n\n${e.claims.map((c) => `- ${c.text} (${c.source})`).join("\n")}` : "## Claims the writer may use\n\nNone could be grounded in the sources, so the draft carries no statistics.",
    e.gaps.length ? `## Gaps: wanted by the outline, not found in any source\n\n${e.gaps.map((g) => `- ${g}`).join("\n")}` : "",
    dropped.length ? `## Dropped by the grounding check\n\n${dropped.map((d) => `- ${d}`).join("\n")}` : "",
    e.notes ? `## Notes\n\n${e.notes}` : "",
  ].filter(Boolean).join("\n\n");
}
