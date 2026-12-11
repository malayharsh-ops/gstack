// Reads one web page for the research worker (scripts/app-piece-research.ts): fetches it, turns HTML or a
// PDF into plain text, and takes the title, site name and publication date from the page's own metadata.
// No model is involved here and nothing is guessed: a field the page does not state comes back empty.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export type SkipReason = "blocked" | "not found" | "refused by the site" | "timed out" | "too large" | "not a readable page" | "empty" | "error";
export interface Page {
  /** The address the worker was asked to read. */
  url: string;
  /** The address the text finally came from, after redirects. */
  fetched_from: string;
  kind: "html" | "pdf" | "text";
  title: string; site: string;
  /** YYYY-MM-DD or YYYY from the page's metadata, or "" when it states none. */
  date: string;
  text: string;
}
export type FetchOutcome = { ok: true; page: Page } | { ok: false; reason: SkipReason; detail?: string };

// ---------- text ----------
const LIGATURES: Record<string, string> = { "\ufb00": "ff", "\ufb01": "fi", "\ufb02": "fl", "\ufb03": "ffi", "\ufb04": "ffl", "\ufb05": "st", "\ufb06": "st" };

/**
 * Typography made plain, the same way for a page and for a passage copied from it: curly quotes, long dashes,
 * ligatures, odd spaces and invisible characters. Words and digits are never changed.
 */
export function clean(s: string): string {
  return s.normalize("NFC")
    .replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, "")
    .replace(/[\u00ad\u200b-\u200d\u2060\ufeff]/g, "")
    .replace(/[\ufb00-\ufb06]/g, (c) => LIGATURES[c] ?? c)
    .replace(/[\u2018\u2019\u201a\u201b\u2032]/g, "'")
    .replace(/[\u201c\u201d\u201e\u201f\u2033\u00ab\u00bb]/g, '"')
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/[\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]/g, " ")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "");
}
/** One line of plain text: what passages are compared in. */
export const flat = (s: string) => clean(s).replace(/\s+/g, " ").trim();

const NAMED: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0", ensp: " ", emsp: " ", thinsp: " ", shy: "", zwnj: "", zwj: "",
  ndash: "\u2013", mdash: "\u2014", hellip: "\u2026", lsquo: "\u2018", rsquo: "\u2019", sbquo: "\u201a", ldquo: "\u201c", rdquo: "\u201d", bdquo: "\u201e",
  laquo: "\u00ab", raquo: "\u00bb", prime: "\u2032", minus: "\u2212", copy: "\u00a9", reg: "\u00ae", trade: "\u2122", deg: "\u00b0", times: "\u00d7",
  middot: "\u00b7", bull: "\u2022", sect: "\u00a7", para: "\u00b6", euro: "\u20ac", pound: "\u00a3", yen: "\u00a5", cent: "\u00a2", micro: "\u00b5",
  frac12: "\u00bd", frac14: "\u00bc", frac34: "\u00be", le: "\u2264", ge: "\u2265", ne: "\u2260", plusmn: "\u00b1", rarr: "\u2192", larr: "\u2190",
  eacute: "\u00e9", egrave: "\u00e8", agrave: "\u00e0", aacute: "\u00e1", uuml: "\u00fc", ouml: "\u00f6", auml: "\u00e4", ccedil: "\u00e7", ntilde: "\u00f1", szlig: "\u00df",
};
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z][a-z0-9]{1,10});/gi, (m, e: string) => {
    if (e[0] !== "#") return NAMED[e] ?? NAMED[e.toLowerCase()] ?? m;
    const n = e[1]!.toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return n >= 9 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : "";
  });
}

// ---------- HTML ----------
const attr = (tag: string, name: string) => { const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, "i")); return m ? (m[1] ?? m[2] ?? m[3] ?? "") : ""; };

/** The page's meta tags by lowercased name, property or itemprop. The first of each wins. */
export function metaOf(html: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of html.slice(0, 400_000).matchAll(/<meta\b[^>]*>/gi)) {
    const key = (attr(m[0], "property") || attr(m[0], "name") || attr(m[0], "itemprop")).toLowerCase();
    const val = flat(decodeEntities(attr(m[0], "content")));
    if (key && val && !(key in out)) out[key] = val;
  }
  return out;
}

const PUBLISHED = ["article:published_time", "citation_publication_date", "citation_online_date", "citation_date", "dc.date.issued", "dcterms.issued", "dcterms.created", "dc.date.created", "datepublished", "dc.date", "dcterms.date", "date", "pubdate", "publish-date", "publication_date", "parsely-pub-date", "sailthru.date"];
const MODIFIED = ["article:modified_time", "dcterms.modified", "dc.date.modified", "datemodified", "last-modified"];

/** YYYY-MM-DD when the value parses as a date, YYYY when only a year can be read, "" when it is neither or lies in the future. */
export function isoDate(raw: string, now = new Date()): string {
  const year = raw.match(/\b(19[89]\d|20\d\d)\b/)?.[1];
  if (!year || Number(year) > now.getFullYear()) return "";
  // A date written out in full is kept as written, so a time zone never moves it to the day before.
  const written = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  const day = written ? `${written[1]}-${written[2]!.padStart(2, "0")}-${written[3]!.padStart(2, "0")}` : "";
  const t = Date.parse(day || raw);
  if (!Number.isFinite(t)) return year;
  return t > now.getTime() + 864e5 ? "" : day || new Date(t).toISOString().slice(0, 10);
}

/** When the page says it was published, from its own metadata. A page that only says when it was modified gets that. */
export function pageDate(html: string, meta = metaOf(html), now = new Date()): string {
  const head = html.slice(0, 600_000);
  const ld = (key: string) => head.match(new RegExp(`"${key}"\\s*:\\s*"([^"]{4,40})"`))?.[1] ?? "";
  for (const raw of [...PUBLISHED.map((k) => meta[k] ?? ""), ld("datePublished"), ...MODIFIED.map((k) => meta[k] ?? ""), ld("dateModified")]) {
    const d = raw ? isoDate(raw, now) : "";
    if (d) return d;
  }
  return "";
}

const INLINE = /^(a|b|i|em|strong|span|code|sub|sup|small|mark|abbr|cite|q|u|s|time|label|font|tt|kbd|var|samp|del|ins|bdi|bdo|wbr|img|input|big|strike|dfn|data|nobr|acronym)$/i;
const NO_TEXT = /<(script|style|noscript|template|svg|iframe|canvas|select|button|object|video|audio)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;
const CHROME = /<(nav|aside|form|footer|dialog|menu)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;

function tagsToText(h: string): string {
  const t = h
    // A footnote number would glue itself to the word before it ("attacks12"). An exponent after a digit is kept.
    .replace(/<sup\b[^>]*>([\s\S]{0,60}?)<\/sup\s*>/gi, (_m, inner: string, at: number, all: string) => {
      const s = inner.replace(/<[^>]*>/g, "").trim();
      if (!/^\[?[\d,\s*]+\]?$/.test(s)) return s;
      return /\d/.test(all.slice(Math.max(0, at - 1), at)) ? `^${s}` : "";
    })
    .replace(/<!\[CDATA\[|\]\]>|<![^>]*>/g, "")
    // A table row reads "cell | cell": without the mark, two cells run together into a sentence the page never wrote.
    .replace(/<\/?([a-zA-Z][a-zA-Z0-9:-]*)\b[^>]*>/g, (m, tag: string) => (INLINE.test(tag) ? "" : /^t[dh]$/i.test(tag) ? (m[1] === "/" ? " | " : " ") : "\n"));
  return decodeEntities(t).split("\n").map((l) => clean(l).replace(/[ \t]+/g, " ").replace(/(?: ?\| ?)+$/, "").trim()).filter(Boolean).join("\n");
}

function longest(h: string, tag: string): string {
  let best = "";
  for (const m of h.matchAll(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}\\s*>`, "gi"))) if (m[1]!.length > best.length) best = m[1]!;
  return best;
}

/** The readable text of an HTML page, one paragraph per line: the main or article region when the page has one, else the body without its navigation. */
export function htmlToText(html: string): string {
  const h = html.slice(0, 3_000_000).replace(/<!--[\s\S]*?-->/g, " ").replace(NO_TEXT, " ");
  for (const tag of ["main", "article"]) {
    const text = tagsToText(longest(h, tag).replace(CHROME, " "));
    if (text.length >= 800) return text;
  }
  return tagsToText((h.match(/<body\b[^>]*>([\s\S]*)/i)?.[1] ?? h).replace(CHROME, " "));
}

/** The page's own title: the sharing title when it sets one, else the title element. */
export function htmlTitle(html: string, meta = metaOf(html)): string {
  const raw = meta["og:title"] || meta["citation_title"] || meta["dc.title"] || decodeEntities((html.slice(0, 400_000).match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i)?.[1] ?? "").replace(/<[^>]*>/g, ""));
  return flat(raw).slice(0, 200);
}

// ---------- PDF ----------
const bin = (name: string) => ["/usr/bin", "/usr/local/bin", "/opt/homebrew/bin"].map((d) => join(d, name)).find((p) => existsSync(p)) ?? "";

/** Lines of one paragraph joined, and a word split across a line end made whole again. */
export function reflow(raw: string): string {
  return raw.replace(/\f/g, "\n\n").split(/\n[ \t]*\n+/)
    .map((p) => clean(p).replace(/([A-Za-z])-\n(?=[a-z])/g, "$1").replace(/\s+/g, " ").trim())
    .filter(Boolean).join("\n");
}

/** Text of a PDF through pdftotext (poppler), or null when it is not installed or the file cannot be read. */
export function pdfToText(bytes: Uint8Array): { text: string; title: string } | null {
  const tool = bin("pdftotext");
  if (!tool) return null;
  // The file is untrusted: it gets a fresh folder of its own and is only ever passed as a path.
  const dir = mkdtempSync(join(tmpdir(), "ce-pdf-"));
  try {
    const src = join(dir, "page.pdf"), out = join(dir, "page.txt");
    writeFileSync(src, bytes);
    const r = spawnSync(tool, ["-enc", "UTF-8", "-l", "60", "-q", src, out], { timeout: 60_000 });
    if (r.status !== 0 || !existsSync(out)) return null;
    const text = reflow(readFileSync(out, "utf8"));
    const info = bin("pdfinfo") ? spawnSync(bin("pdfinfo"), [src], { timeout: 15_000, encoding: "utf8" }).stdout ?? "" : "";
    const stated = flat(info.match(/^Title:\s*(.+)$/m)?.[1] ?? "").replace(/^Microsoft Word - /i, "").replace(/\.(docx?|pdf|indd)$/i, "");
    const first = text.split("\n").find((l) => l.split(" ").length >= 3 && l.length <= 200) ?? "";
    return { text, title: (stated.length >= 8 && !/^untitled/i.test(stated) ? stated : first).slice(0, 200) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// ---------- fetch ----------
/** A plain client name. Set CE_USER_AGENT to identify your organisation to the sites you read. */
export const userAgent = () => process.env["CE_USER_AGENT"] || "content-research-worker/1.0";
const READ_CAP = 12_000_000;
const NETWORK_REFUSAL = /ERR_PROXY_TUNNEL|agent[- ]proxy|host not in allowlist|proxy[^.]{0,60}(?:refused|denied|tunnel)|network settings? do(?:n't| not) allow/i;

/** arXiv asks scripts to read through export.arxiv.org. The paper is still cited at its own address. */
export function fetchUrlFor(url: string): string {
  if (!URL.canParse(url)) return url;
  const u = new URL(url);
  if (u.hostname !== "arxiv.org" && u.hostname !== "www.arxiv.org") return url;
  u.hostname = "export.arxiv.org";
  return u.toString();
}
/** The address to cite for a page that was read at `final`: the address asked for, unless a redirect moved it. */
export function citeUrl(asked: string, final: string): string {
  if (!URL.canParse(final)) return asked;
  const u = new URL(final);
  if (u.hostname === "export.arxiv.org") u.hostname = "arxiv.org";
  const same = (a: string, b: string) => a.replace(/^https?:\/\/(www\.)?/, "").replace(/\/+$/, "").toLowerCase() === b.replace(/^https?:\/\/(www\.)?/, "").replace(/\/+$/, "").toLowerCase();
  return same(asked, u.toString()) ? asked : u.toString();
}

async function readCapped(r: Response, cap: number): Promise<Uint8Array | null> {
  if (Number(r.headers.get("content-length") ?? 0) > cap) return null;
  const reader = r.body?.getReader();
  if (!reader) return new Uint8Array(await r.arrayBuffer());
  const parts: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.byteLength;
    if (n > cap) { await reader.cancel(); return null; }
    parts.push(value);
  }
  const out = new Uint8Array(n);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.byteLength; }
  return out;
}

function decodeBody(bytes: Uint8Array, contentType: string): string {
  const named = contentType.match(/charset=["']?([\w-]+)/i)?.[1] ?? new TextDecoder("latin1").decode(bytes.subarray(0, 2000)).match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1] ?? "utf-8";
  try { return new TextDecoder(named).decode(bytes); } catch (e) { if (!(e instanceof RangeError || e instanceof TypeError)) throw e; return new TextDecoder("utf-8").decode(bytes); }
}

/** Turns fetched bytes into a page. Split from the network call so it can be tested on its own. */
export function readPage(url: string, final: string, contentType: string, bytes: Uint8Array, now = new Date()): FetchOutcome {
  const type = contentType.toLowerCase();
  const isPdf = new TextDecoder("latin1").decode(bytes.subarray(0, 5)) === "%PDF-";
  let page: Page;
  if (isPdf) {
    const pdf = pdfToText(bytes);
    if (!pdf) return { ok: false, reason: "not a readable page", detail: "a PDF that pdftotext could not read (is poppler installed?)" };
    page = { url, fetched_from: final, kind: "pdf", title: pdf.title, site: "", date: "", text: pdf.text };
  } else if (/html|xml/.test(type) || (!type && /^\s*</.test(new TextDecoder("latin1").decode(bytes.subarray(0, 200))))) {
    const html = decodeBody(bytes, contentType);
    const meta = metaOf(html);
    page = { url, fetched_from: final, kind: "html", title: htmlTitle(html, meta), site: (meta["og:site_name"] || meta["citation_publisher"] || meta["dc.publisher"] || meta["dcterms.publisher"] || "").slice(0, 80), date: pageDate(html, meta, now), text: htmlToText(html) };
  } else if (/^text\/(plain|markdown)/.test(type)) {
    const text = decodeBody(bytes, contentType).split("\n").map((l) => clean(l).replace(/[ \t]+/g, " ").trim()).filter(Boolean).join("\n");
    page = { url, fetched_from: final, kind: "text", title: text.split("\n")[0]?.slice(0, 200) ?? "", site: "", date: "", text };
  } else {
    return { ok: false, reason: "not a readable page", detail: type.split(";")[0] };
  }
  page.text = page.text.slice(0, 600_000);
  if (page.text.length < 400) return { ok: false, reason: "empty" };
  if (!page.title) page.title = page.text.split("\n")[0]!.slice(0, 200);
  return { ok: true, page };
}

/**
 * Opens one page. A site the network will not reach comes back as "blocked", so the person can be told
 * which sites to allow. Nothing here looks for the same page somewhere else.
 */
export async function fetchPage(url: string, timeoutMs = 20_000): Promise<FetchOutcome> {
  let r: Response;
  try {
    r = await fetch(fetchUrlFor(url), { headers: { "User-Agent": userAgent(), Accept: "text/html,application/xhtml+xml,application/pdf;q=0.9,text/plain;q=0.8,*/*;q=0.5", "Accept-Language": "en" }, redirect: "follow", signal: AbortSignal.timeout(timeoutMs) });
  } catch (e) {
    const err = e as Error & { code?: string };
    const said = `${err.code ?? ""} ${err.name} ${err.message}`.trim();
    if (NETWORK_REFUSAL.test(said)) return { ok: false, reason: "blocked" };
    if (/timeout|abort/i.test(err.name)) return { ok: false, reason: "timed out" };
    return { ok: false, reason: "error", detail: said.slice(0, 140) };
  }
  if (!r.ok) {
    const body = await r.text().then((t) => t.slice(0, 2000), () => "");
    if ([403, 407, 502].includes(r.status) && NETWORK_REFUSAL.test(body)) return { ok: false, reason: "blocked" };
    if (r.status === 404 || r.status === 410) return { ok: false, reason: "not found" };
    if ([401, 403, 429, 451].includes(r.status)) return { ok: false, reason: "refused by the site", detail: `HTTP ${r.status}` };
    return { ok: false, reason: "error", detail: `HTTP ${r.status}` };
  }
  let bytes: Uint8Array | null;
  try { bytes = await readCapped(r, READ_CAP); } catch (e) { return { ok: false, reason: /timeout|abort/i.test((e as Error).name) ? "timed out" : "error", detail: String((e as Error).message).slice(0, 140) }; }
  if (!bytes) return { ok: false, reason: "too large" };
  return readPage(url, r.url || url, r.headers.get("content-type") ?? "", bytes);
}
