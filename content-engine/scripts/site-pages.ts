#!/usr/bin/env bun
// Product page list from the website's own sitemap page.
//   bun scripts/site-pages.ts                 try the live sitemap, keep the stored list if refused
//   bun scripts/site-pages.ts --file <saved>  read a copy saved from a browser
// Writes config/product-pages.json. Never guesses an address: only links found in the sitemap are kept.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { userAgent } from "./lib/page";

export const SITEMAP_URL = "https://www.eccouncil.org/sitemap/";
const SITE = "https://www.eccouncil.org/";
const SECTIONS = ["train-certify", "ai-courses", "skillpacks"] as const;

export type PageKind = "program" | "regional" | "hub" | "single-course" | "assessment" | "campaign";
export type SitePage = { title: string; url: string; section: string; kind: PageKind };

const HUBS = new Set([
  "ethical-hacking", "pen-testing", "network-security", "executive-management", "essentials", "cyber-technician",
  "computer-forensics", "application-security", "encryption", "blockchain", "fundamentals", "cloud-security",
  "incident-handling", "business-continuity-and-disaster-recovery", "dev-sec-ops", "soc-analyst",
]);

function decode(s: string): string {
  return s.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&#8211;|&ndash;/g, "-").replace(/&#124;/g, "|")
    .replace(/&#0?39;|&#8217;/g, "'").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
}

export function kindOf(section: string, slug: string): PageKind {
  if (!slug) return "hub";
  if (/paid-marketing|promotion|campain|campaign/.test(slug)) return "campaign";
  if (/-assessment$/.test(slug)) return "assessment";
  if (/-single-(live|video)-course$/.test(slug) || slug === "unlimited-video-courses") return "single-course";
  if (/-north-america$/.test(slug)) return "regional";
  if (section === "train-certify" && HUBS.has(slug)) return "hub";
  return "program";
}

/** Every link in the sitemap that sits under a product section, once each, in page order. */
export function parseSitemap(html: string): SitePage[] {
  const start = html.search(/<h1[^>]*>\s*Sitemap/i);
  const body = start >= 0 ? html.slice(start) : html;
  const out = new Map<string, SitePage>();
  for (const m of body.matchAll(/<a\s[^>]*href="([^"#?]+)"[^>]*>([\s\S]*?)<\/a>/g)) {
    const url = m[1].endsWith("/") ? m[1] : m[1] + "/";
    if (!url.startsWith(SITE)) continue;
    const [section, slug = "", extra] = url.slice(SITE.length).split("/");
    if (!(SECTIONS as readonly string[]).includes(section) || extra) continue;
    const title = decode(m[2]);
    if (!title || out.has(url)) continue;
    out.set(url, { title, url, section, kind: kindOf(section, slug) });
  }
  return [...out.values()];
}

export async function fetchSitemap(url = SITEMAP_URL): Promise<{ ok: true; html: string } | { ok: false; reason: string }> {
  try {
    const r = await fetch(url, { headers: { "User-Agent": userAgent(), Accept: "text/html" }, signal: AbortSignal.timeout(20000) });
    if (!r.ok) return { ok: false, reason: `HTTP ${r.status}` };
    return { ok: true, html: await r.text() };
  } catch (e) {
    return { ok: false, reason: (e as Error).message };
  }
}

if (import.meta.main) {
  const out = join(import.meta.dir, "..", "config", "product-pages.json");
  const i = process.argv.indexOf("--file");
  let html = "", source = SITEMAP_URL;
  if (i > 0) { html = readFileSync(process.argv[i + 1], "utf8"); source = "saved copy of " + SITEMAP_URL; }
  else {
    const r = await fetchSitemap();
    if (!r.ok) {
      console.log(JSON.stringify({ updated: false, reason: r.reason, kept: existsSync(out) }));
      process.exit(0);
    }
    html = r.html;
  }
  const pages = parseSitemap(html);
  if (pages.length < 20) { console.log(JSON.stringify({ updated: false, reason: `only ${pages.length} pages found`, kept: existsSync(out) })); process.exit(0); }
  const prev: SitePage[] = existsSync(out) ? JSON.parse(readFileSync(out, "utf8")).pages : [];
  const before = new Set(prev.map((p) => p.url)), now = new Set(pages.map((p) => p.url));
  writeFileSync(out, JSON.stringify({ source, fetched: new Date().toISOString().slice(0, 10), pages }, null, 2) + "\n");
  console.log(JSON.stringify({ updated: true, pages: pages.length, added: pages.filter((p) => !before.has(p.url)).map((p) => p.url), removed: prev.filter((p) => !now.has(p.url)).map((p) => p.url) }));
}
