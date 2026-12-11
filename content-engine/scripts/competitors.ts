#!/usr/bin/env bun
// Competitor firewall. Other cybersecurity training and certification providers are never named,
// cited, linked or used as a source. Applied at four points: library ingest (refresh + kb:build),
// the knowledge pack, intermediate stage outputs (keyword brief, research notes), and final lint.
//
//   bun scripts/competitors.ts check <file.md>     exit 3 when any competitor is found
//   bun scripts/competitors.ts list                print every blocked term and domain
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..");

interface Org { name: string; aliases: string[]; domains: string[] }
interface Config { organizations: Org[]; certifications: string[]; allow: string[]; case_sensitive?: string[] }
export interface Finding { term: string; owner: string; kind: "name" | "certification" | "domain"; index: number }

let cache: { cfg: Config; terms: { term: string; owner: string; kind: Finding["kind"]; re: RegExp }[]; domains: { d: string; owner: string }[] } | null = null;

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function loadCompetitors(file = join(ROOT, "config", "competitors.json")) {
  if (cache && file === join(ROOT, "config", "competitors.json")) return cache;
  const cfg = JSON.parse(readFileSync(file, "utf8")) as Config;
  const terms: NonNullable<typeof cache>["terms"] = [];
  // Only listed short forms match case (SANS, not sans-serif); everything else matches any case, so search keywords are caught.
  const caseSensitive = (t: string) => (cfg.case_sensitive ?? []).includes(t);
  const push = (term: string, owner: string, kind: Finding["kind"]) =>
    terms.push({ term, owner, kind, re: new RegExp(`(?<![A-Za-z0-9|])${esc(term)}(?![A-Za-z0-9+]|\\.(?:org|com|edu|it|team|co)\\b)`, caseSensitive(term) ? "g" : "gi") });
  for (const o of cfg.organizations) for (const t of [o.name, ...o.aliases]) push(t, o.name, "name");
  for (const c of cfg.certifications) push(c, c, "certification");
  terms.sort((a, b) => b.term.length - a.term.length);
  const domains = cfg.organizations.flatMap((o) => o.domains.map((d) => ({ d: d.toLowerCase(), owner: o.name })));
  const out = { cfg, terms, domains };
  if (file === join(ROOT, "config", "competitors.json")) cache = out;
  return out;
}

export function competitorForUrl(url: string): string | null {
  let host = "";
  try { host = new URL(url).hostname.toLowerCase(); } catch { host = url.toLowerCase().replace(/^https?:\/\//, "").split(/[/?#]/)[0]; }
  for (const { d, owner } of loadCompetitors().domains) if (host === d || host.endsWith(`.${d}`)) return owner;
  return null;
}
export const isCompetitorUrl = (url: string) => competitorForUrl(url) !== null;

/** Every competitor name, alias, certification and domain in the text, including inside link targets. */
export function findCompetitors(text: string): Finding[] {
  const { terms, domains } = loadCompetitors();
  const found: Finding[] = [];
  const taken: [number, number][] = [];
  for (const t of terms) {
    for (const m of text.matchAll(t.re)) {
      const s = m.index ?? 0, e = s + m[0].length;
      if (taken.some(([a, b]) => s < b && e > a)) continue; // longest term wins (ISC2 Certified... over ISC2)
      taken.push([s, e]);
      found.push({ term: m[0], owner: t.owner, kind: t.kind, index: s });
    }
  }
  for (const { d, owner } of domains) {
    const re = new RegExp(`(?<![A-Za-z0-9-])(?:[a-z0-9-]+\\.)*${esc(d)}\\b`, "gi");
    for (const m of text.matchAll(re)) found.push({ term: m[0], owner, kind: "domain", index: m.index ?? 0 });
  }
  return found.sort((a, b) => a.index - b.index);
}

export const mentionsCompetitor = (text: string) => findCompetitors(text).length > 0;

/**
 * For intermediate material only (research notes, keyword briefs, library chunks): replace each mention
 * with a neutral phrase so the writer never sees the name. Lines that link to a competitor domain are dropped.
 */
export function scrubCompetitors(text: string): { text: string; removed: number } {
  let removed = 0;
  const lines = text.split("\n").filter((l) => {
    const urls = l.match(/https?:\/\/[^\s)>\]"']+/g) ?? [];
    if (urls.some(isCompetitorUrl)) { removed++; return false; }
    return true;
  });
  let out = lines.join("\n");
  for (const f of findCompetitors(out).reverse()) {
    out = out.slice(0, f.index) + (f.kind === "certification" ? "another certification" : "another training provider") + out.slice(f.index + f.term.length);
    removed++;
  }
  return { text: out, removed };
}

/** Structured stage output: drop any object that points at a competitor URL, scrub names from every string. */
export function scrubJson<T>(v: T): { value: T; removed: number } {
  let removed = 0;
  const walk = (x: unknown): unknown => {
    if (typeof x === "string") { const r = scrubCompetitors(x); removed += r.removed; return r.text; }
    if (Array.isArray(x)) return x.filter((e) => {
      const url = e && typeof e === "object" && typeof (e as { url?: unknown }).url === "string" ? (e as { url: string }).url : typeof e === "string" && /^https?:/.test(e) ? e : null;
      if (url && isCompetitorUrl(url)) { removed++; return false; }
      return true;
    }).map(walk);
    if (x && typeof x === "object") return Object.fromEntries(Object.entries(x).map(([k, e]) => [k, walk(e)]));
    return x;
  };
  return { value: walk(v) as T, removed };
}

if (import.meta.main) {
  const [cmd, file] = process.argv.slice(2);
  if (cmd === "list") {
    const { cfg } = loadCompetitors();
    for (const o of cfg.organizations) console.log(`${o.name}${o.aliases.length ? ` (${o.aliases.join(", ")})` : ""}: ${o.domains.join(", ")}`);
    console.log(`Certifications: ${cfg.certifications.join(", ")}`);
  } else if (cmd === "check" && file) {
    const f = findCompetitors(readFileSync(file, "utf8"));
    for (const x of f) console.log(`${x.kind}\t${x.owner}\t"${x.term}" at ${x.index}`);
    console.log(f.length ? `${f.length} competitor mentions. Blocked.` : "Clean: no competitor mentions.");
    process.exit(f.length ? 3 : 0);
  } else {
    console.error("usage: competitors.ts check <file> | list");
    process.exit(1);
  }
}
