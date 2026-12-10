// Minimal, dependency-free Markdown structure reader for scoring.
// It is deliberately conservative: code fences are stripped before any prose metric.

export interface Section {
  level: 2 | 3;
  heading: string;
  body: string; // raw markdown under the heading until the next heading of same or higher level
  line: number;
}

export interface Doc {
  raw: string;
  h1: string | null;
  h1Count: number;
  preamble: string; // text between H1 and the first H2
  sections: Section[]; // H2 sections with their full bodies (H3 included)
  h3: Section[];
  prose: string; // whole doc minus code fences, tables, images, headings, references
}

export const stripCode = (s: string) => s.replace(/```[\s\S]*?```/g, "").replace(/`[^`\n]*`/g, "code");

export function parse(raw: string): Doc {
  const text = raw.replace(/\r\n/g, "\n");
  const noCode = text.replace(/```[\s\S]*?```/g, (m) => m.replace(/[^\n]/g, " "));
  const lines = noCode.split("\n");
  const origLines = text.split("\n");
  let h1: string | null = null;
  let h1Count = 0;
  let h1Line = -1;
  const heads: { level: number; heading: string; line: number }[] = [];
  lines.forEach((l, i) => {
    const m = /^(#{1,3})\s+(.+?)\s*#*\s*$/.exec(l);
    if (!m) return;
    const level = m[1].length;
    if (level === 1) {
      h1Count++;
      if (h1 === null) { h1 = m[2].trim(); h1Line = i; }
    } else heads.push({ level, heading: m[2].trim(), line: i });
  });
  const firstH2 = heads.find((h) => h.level === 2)?.line ?? origLines.length;
  const preamble = origLines.slice(h1Line + 1, firstH2).join("\n").trim();
  const sections: Section[] = [];
  const h3: Section[] = [];
  heads.forEach((h, idx) => {
    let end = origLines.length;
    for (let j = idx + 1; j < heads.length; j++) {
      if (heads[j].level <= h.level) { end = heads[j].line; break; }
    }
    const body = origLines.slice(h.line + 1, end).join("\n").trim();
    const s = { level: h.level as 2 | 3, heading: h.heading, body, line: h.line + 1 };
    (h.level === 2 ? sections : h3).push(s);
  });
  const refIdx = sections.findIndex((s) => /^references\b/i.test(s.heading));
  const proseSrc = refIdx >= 0 ? origLines.slice(0, sections[refIdx].line - 1).join("\n") : text;
  const prose = stripCode(proseSrc)
    .split("\n")
    .filter((l) => !/^\s*(#|\||!\[|<)/.test(l))
    .join("\n");
  return { raw: text, h1, h1Count, preamble, sections, h3, prose };
}

export const words = (s: string) => (s.match(/[A-Za-z0-9][A-Za-z0-9'’\-|.]*/g) ?? []).filter((w) => /[A-Za-z0-9]/.test(w));

const ABBR = /\b(e\.g|i\.e|etc|vs|Dr|Mr|Ms|Inc|Ltd|U\.S|No|Fig)\.$/;
export function sentences(s: string): string[] {
  const clean = s.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const out: string[] = [];
  let cur = "";
  for (const tok of clean.split(/(?<=[.!?])\s+(?=[A-Z0-9"“(\[])/)) {
    cur = cur ? `${cur} ${tok}` : tok;
    if (!ABBR.test(cur)) { out.push(cur); cur = ""; }
  }
  if (cur) out.push(cur);
  return out.filter((x) => words(x).length > 0);
}

/** Prose paragraphs: blank-line separated blocks that are not lists, tables, quotes, images or headings. */
export function paragraphs(md: string): string[] {
  return stripCode(md)
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p && !/^(#|\||!\[|<|[-*+]\s|\d+\.\s|>)/.test(p));
}

export function syllables(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!w) return 0;
  if (w.length <= 3) return 1;
  const m = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "").replace(/^y/, "").match(/[aeiouy]{1,2}/g);
  return Math.max(1, m ? m.length : 1);
}

export function fkGrade(text: string): number {
  const sents = sentences(text);
  const ws = words(text);
  if (!sents.length || !ws.length) return 0;
  const syl = ws.reduce((a, w) => a + syllables(w), 0);
  return 0.39 * (ws.length / sents.length) + 11.8 * (syl / ws.length) - 15.59;
}

export const isQuestionHeading = (h: string) =>
  /\?\s*$/.test(h) || /^(what|how|why|when|which|who|where|is|are|can|should|do|does|will)\b/i.test(h);

export const findSection = (doc: Doc, re: RegExp) => doc.sections.find((s) => re.test(s.heading));

export const bullets = (md: string) => md.split("\n").filter((l) => /^\s*([-*+]|\d+\.)\s+\S/.test(l));

export function tables(md: string): number[] {
  // returns row counts (excluding header and separator) of each markdown table
  const out: number[] = [];
  const lines = stripCode(md).split("\n");
  for (let i = 0; i < lines.length - 1; i++) {
    if (/^\s*\|.*\|\s*$/.test(lines[i]) && /^\s*\|?\s*:?-{3,}/.test(lines[i + 1])) {
      let j = i + 2;
      while (j < lines.length && /^\s*\|.*\|\s*$/.test(lines[j])) j++;
      out.push(j - (i + 2));
      i = j;
    }
  }
  return out;
}

export const images = (md: string) =>
  [...md.matchAll(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g)].map((m) => ({ alt: m[1], src: m[2], title: m[3] ?? "" }));

export const links = (md: string) =>
  [...md.matchAll(/(?<!!)\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g)].map((m) => ({ text: m[1], url: m[2] }));
