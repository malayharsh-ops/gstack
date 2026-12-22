// Checks of a draft against itself. Each one is a fault the team's editors or the blind reading found in
// finished drafts that no reviewer caught: a citation with no reference, a reference nobody cites,
// an FAQ that repeats the body or states a figure the body does not, an abbreviation
// the reader was never given, a standing filler line in an empty section, and a figure in a rewritten
// piece that its source does not hold. All are counted, none is judged.
import { stems } from "./keywords";

export interface SelfIssue { rule: "orphan-citation" | "uncited-reference" | "faq-repeat" | "faq-figure" | "jargon" | "filler" | "source-figure"; severity: "blocker" | "warning"; message: string; excerpt?: string }

const REFS = /^##\s+(?:references|sources)\s*$/im;
const FAQ = /^##\s+(?:faqs?|frequently asked questions)\b.*$/im;
const YEAR = "(?:(?:19|20)\\d{2}[a-z]?|n\\.d\\.)";
const CITE = new RegExp(`\\(([^()]{2,160}?,\\s*${YEAR})\\)`, "g");
const ONE = new RegExp(`^(.+?),\\s*(${YEAR})$`);
const noCode = (md: string) => md.replace(/```[\s\S]*?```/g, " ");
const short = (s: string, n = 140) => { const t = s.trim().replace(/\s+/g, " "); return t.length > n ? `${t.slice(0, n - 3).trimEnd()}...` : t; };
const key = (s: string) => s.toLowerCase().replace(/&/g, "and").replace(/\bet al\.?/g, "").replace(/[^a-z0-9]+/g, " ").trim();

function split(md: string) {
  const text = noCode(md);
  const at = text.search(REFS);
  return { prose: at < 0 ? text : text.slice(0, at), refs: at < 0 ? "" : text.slice(at).replace(REFS, "") };
}
interface Section { heading: string; body: string }
function sections(prose: string): Section[] {
  return prose.split(/^(?=##\s)/m).filter((p) => /^##\s/.test(p)).map((p) => ({ heading: p.match(/^##\s+(.+)$/m)?.[1]?.trim() ?? "", body: p.replace(/^##\s+.+$/m, "") }));
}

/** In-text citations with no entry in the reference list, and entries nothing in the text cites. */
export function checkCitations(md: string): SelfIssue[] {
  const { prose, refs } = split(md);
  if (!refs.trim()) return [];
  const entries = refs.split(/\n+/).map((l) => l.replace(/^[-*\d.\s]+/, "").trim()).filter((l) => l.length > 12);
  const cited = [...prose.matchAll(CITE)].flatMap((m) => m[1]!.split(/;\s*/).map((part) => { const one = part.trim().match(ONE); return one ? { who: one[1]!.replace(/^(?:see|e\.g\.,?|cf\.)\s+/i, "").trim(), year: one[2]!, raw: `(${part.trim()})` } : null; }).filter((x): x is { who: string; year: string; raw: string } => !!x));
  const out: SelfIssue[] = [];
  const first = (who: string) => key(who).split(" ").filter((w) => w.length > 1)[0] ?? "";
  const seen = new Set<string>();
  for (const c of cited) {
    const k = `${first(c.who)}|${c.year}`;
    if (!first(c.who) || seen.has(k)) continue;
    seen.add(k);
    if (!entries.some((e) => key(e).includes(first(c.who)) && (c.year === "n.d." ? /n\.d\./i.test(e) : e.includes(c.year.slice(0, 4))))) out.push({ rule: "orphan-citation", severity: "blocker", message: `The citation ${c.raw} has no entry in the reference list. Add the entry from the evidence list, or remove the citation and the claim it supports.`, excerpt: c.raw });
  }
  for (const e of entries) {
    const who = first(e.split(/\(|\./)[0] ?? "");
    if (who && !cited.some((c) => first(c.who) === who)) out.push({ rule: "uncited-reference", severity: "warning", message: "This reference is not cited anywhere in the text. Cite it where its claim is made, or remove the entry.", excerpt: short(e) });
  }
  return out.slice(0, 6);
}

const GENERIC = new Set(["what", "how", "why", "when", "who", "which", "does", "should", "your", "you", "the", "and", "for", "with", "this", "that", "are", "can", "into", "from", "about", "key", "takeaway", "summari", "conclus", "introduct", "overview", "next", "step", "faq", "refer", "sourc", "final", "thought", "get", "start", "more", "best", "top", "guid"]);
const about = (s: string) => stems(s).filter((t) => t.length > 2 && !GENERIC.has(t));

/** An FAQ question the body already answers under a heading, and an FAQ figure the body never states. */
export function checkFaq(md: string): SelfIssue[] {
  const { prose } = split(md);
  const all = sections(prose);
  const faq = all.find((s) => FAQ.test(`## ${s.heading}`));
  if (!faq) return [];
  const body = all.filter((s) => s !== faq);
  const bodyText = prose.replace(faq.body, " ");
  const out: SelfIssue[] = [];
  const qa = faq.body.split(/^(?=###\s)/m).filter((p) => /^###\s/.test(p)).map((p) => ({ q: p.match(/^###\s+(.+)$/m)?.[1]?.trim() ?? "", a: p.replace(/^###\s+.+$/m, "") }));
  for (const { q, a } of qa) {
    const want = [...new Set(about(q))];
    if (want.length >= 1) {
      const twin = body.find((s) => { const h = new Set(about(s.heading)); return h.size >= 1 && want.every((t) => h.has(t)) && [...h].every((t) => want.includes(t)); });
      if (twin) out.push({ rule: "faq-repeat", severity: "blocker", message: `The FAQ question "${q}" is already answered by the section "${twin.heading}". Replace it with a question the body does not answer.`, excerpt: q });
    }
    for (const fig of a.match(/\b\d[\d,.]*\s?(?:%|percent|million|billion|hours?|days?|weeks?|months?|years?|questions?|modules?|labs?)/gi) ?? []) {
      const n = fig.match(/\d[\d,.]*/)![0].replace(/[,.]$/, "");
      if (!new RegExp(`(?<![\\d.,])${n.replace(/[.]/g, "\\.")}(?![\\d])`).test(bodyText)) { out.push({ rule: "faq-figure", severity: "warning", message: `The FAQ answer states "${fig.trim()}", which the body of the piece never states. Make the two agree, or remove the figure from the answer.`, excerpt: q }); break; }
    }
  }
  return out.slice(0, 4);
}

// Abbreviations a general reader already knows, plus markup and document words that are not terms.
const PLAIN = new Set(["AI", "IT", "US", "USA", "UK", "EU", "UN", "CEO", "CIO", "CTO", "CFO", "HR", "PDF", "FAQ", "FAQS", "URL", "ID", "OK", "TV", "PC", "API", "APA", "TL", "DR", "TLDR", "II", "III", "IV", "AM", "PM", "USD", "GDP", "ROI", "KPI", "HTTP", "HTTPS", "WWW", "USB", "WIFI", "SMS", "GPS", "CV", "NA", "VS", "AND", "OR", "NOT", "THE", "MUST", "FIX"]);
/** Abbreviations used without being spelled out anywhere, for a reader who is not a specialist. */
export function checkJargon(md: string, opts: { specialist: boolean; known?: string[] }): SelfIssue[] {
  if (opts.specialist) return [];
  const { prose } = split(md);
  const text = prose.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/https?:\/\/\S+/g, " ");
  const known = new Set([...(opts.known ?? [])].flatMap((k) => k.toUpperCase().match(/[A-Z][A-Z0-9|/-]{1,}/g) ?? []).map((k) => k.replace(/[|/-]/g, "")));
  const found = new Map<string, number>();
  for (const m of text.matchAll(/\b[A-Z][A-Z0-9]{1,5}s?\b/g)) {
    const a = m[0].replace(/s$/, "");
    if (a.length < 2 || PLAIN.has(a) || known.has(a) || /^\d+$/.test(a)) continue;
    // "C|EH"-style product marks are names, not jargon.
    if (text[m.index! - 1] === "|" || text[m.index! + m[0].length] === "|") continue;
    found.set(a, (found.get(a) ?? 0) + 1);
  }
  const letters = (a: string) => a.split("").map((ch) => `${ch}[\\w'-]*`).join("[\\s-]+(?:(?:of|and|for|the|to|in|on)\\s+)?");
  const loose = [...found.keys()].filter((a) => {
    // Spelled out beside the abbreviation in either order, or defined in a sentence ("X is", "X stands for").
    const spelled = new RegExp(`${letters(a)}\\s*\\(${a}s?\\)|\\b${a}s?\\s*\\([^)]{6,80}\\)|\\b${a}\\s+(?:stands for|means|is short for|, or )`, "i");
    return !spelled.test(text);
  });
  if (!loose.length) return [];
  return [{ rule: "jargon", severity: loose.length > 2 ? "blocker" : "warning", message: `${loose.length} abbreviation${loose.length > 1 ? "s are" : " is"} never spelled out for this reader: ${loose.slice(0, 8).join(", ")}. Write each one in full the first time it appears, with the abbreviation in brackets after it.`, excerpt: loose.slice(0, 8).join(", ") }];
}

const FILLER = /\b(?:no (?:new |major |significant )?(?:updates?|news|announcements?|items?|events?|developments?)(?: to (?:report|share))?(?: (?:this|for this) (?:month|week|issue|edition|quarter))?|nothing (?:new )?to (?:report|share)(?: this (?:month|week|issue))?|stay tuned(?: for (?:more|updates))?|check back (?:soon|next (?:month|week|issue))|coming soon|to be announced|tba|content to follow)\b[.!]?/i;
/** A section that holds only a standing line ("No updates this month") should not be in the piece. */
export function checkFiller(md: string): SelfIssue[] {
  const out: SelfIssue[] = [];
  for (const s of noCode(md).split(/^(?=#{2,3}\s)/m)) {
    const heading = s.match(/^#{2,3}\s+(.+)$/m)?.[1]?.trim();
    if (!heading) continue;
    const body = s.replace(/^#{2,3}\s+.+$/m, "").trim();
    if (body.split(/\s+/).length <= 25 && FILLER.test(body)) out.push({ rule: "filler", severity: "blocker", message: `The section "${heading}" holds only a standing line, not content. Remove the section and its heading.`, excerpt: short(body, 100) });
  }
  return out.slice(0, 4);
}

/** In a piece rewritten from source text, every figure must be in that source. */
export function checkSourceFigures(md: string, source: string): SelfIssue[] {
  if (source.trim().length < 80) return [];
  const hay = source.replace(/,(?=\d{3})/g, "");
  const out: SelfIssue[] = [];
  const seen = new Set<string>();
  for (const m of noCode(md).replace(/,(?=\d{3})/g, "").matchAll(/(?<![\w.#/-])\d+(?:\.\d+)?\s?(?:%|percent\b|million\b|billion\b|x\b)|\$\s?\d+(?:\.\d+)?(?:\s?(?:million|billion|k)\b)?/gi)) {
    const n = m[0].match(/\d+(?:\.\d+)?/)![0];
    if (seen.has(n)) continue;
    seen.add(n);
    if (!new RegExp(`(?<![\\d.])${n.replace(".", "\\.")}(?![\\d])`).test(hay)) out.push({ rule: "source-figure", severity: "blocker", message: `"${m[0].trim()}" is not in the source text this piece was written from. Use the figure as the source gives it, or remove it.`, excerpt: m[0].trim() });
  }
  return out.slice(0, 4);
}
