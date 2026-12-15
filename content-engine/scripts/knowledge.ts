// Knowledge library: the EC-Council documents, products, personas, research and authority sources
// agents draw on. Local, deterministic BM25 search: no embedding provider, no network, no cost.
//
//   bun scripts/knowledge.ts build                      # chunk knowledge/sources -> knowledge/index.json + manifest.json
//   bun scripts/knowledge.ts search "agentic AI controls" [--segment framework,product] [--k 6]
//   bun scripts/knowledge.ts pack --topic "..." --keyword "..." --persona practitioner [--persona-name "SOC Analyst Sofia"] [--product CSA]
//
// Sources are refreshed from the Lovable app with the knowledge-library skill (Lovable MCP tools).
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./lib/config";
import { isCompetitorUrl, mentionsCompetitor, scrubCompetitors } from "./competitors";

export const KDIR = join(ROOT, "knowledge");
export const SEGMENTS = ["style", "brand", "policy", "process", "framework", "product", "persona", "research", "authority", "learned", "reference",
  "news", "search", "llm", "paper", "own", "keyword"] as const;
export type Segment = (typeof SEGMENTS)[number];

export interface Chunk { id: string; segment: Segment; source: string; title: string; url?: string; date?: string; text: string }
export interface Index { built: string; chunks: Chunk[]; df: Record<string, number>; avgLen: number; lens: number[] }
export interface Hit extends Chunk { score: number }

export interface Persona { name: string; role: string; segment: string; reading_level: string; summary: string; goals: string[]; pain_points: string[]; objections: string[]; products: string[]; tone: string; ctas: string[]; channels: string[] }
/** One item from scripts/refresh.ts (knowledge/sources/feeds/<category>.json). */
export interface FeedItem { title: string; url: string; date?: string; summary: string; source: string; category: string }
export interface Keyword { product: string; keyword: string; type: string; page: string; globalSv: number; usSv: number }
/** Feed category -> library segment. */
export const FEED_SEGMENT: Record<string, Segment> = { cyber_news: "news", search_updates: "search", llm_updates: "llm", ai_security_papers: "paper", own_blog: "own" };
/** Segments whose text comes from outside EC-Council: dropped whole when they touch a competitor. */
const EXTERNAL: Segment[] = ["research", "authority", "news", "search", "llm", "paper", "own"]; // own: a post that names a competitor is never offered as an internal link
export const filterStats = { dropped: 0, scrubbed: 0, keywords_dropped: 0 };

export interface Product { code: string; name: string; short: string; track: string; level: string; description: string; skills: string[]; roles: string[]; exam: string; prerequisites: string }

const CHUNK_CHARS = 1200;
const STOP = new Set("a an and are as at be by for from has have how in is it its of on or that the this to was were what when which who why will with you your can not do does".split(" "));

/** Lowercase terms; C|EH -> ceh, E|CIH -> ecih, ISO/IEC -> iso iec. Light plural stemming. */
export function tokenize(s: string): string[] {
  return s.toLowerCase().replace(/([a-z])\|([a-z])/g, "$1$2").split(/[^a-z0-9]+/)
    .filter((t) => t.length > 1 && !STOP.has(t))
    .map((t) => (t.length > 4 && t.endsWith("s") && !t.endsWith("ss") ? t.slice(0, -1) : t));
}

/** Paragraph-aware chunks of about CHUNK_CHARS, carrying the last paragraph forward for context. */
export function chunkText(text: string, size = CHUNK_CHARS): string[] {
  const paras = text.replace(/\r/g, "").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const out: string[] = [];
  let cur: string[] = [];
  let len = 0;
  for (const p of paras) {
    if (p.length > size * 1.5) { // very long paragraph: split on sentences
      for (const s of p.match(/[^.!?\n]+[.!?]?\s*/g) ?? [p]) {
        if (len + s.length > size && cur.length) { out.push(cur.join("\n\n")); cur = [cur[cur.length - 1]]; len = cur[0].length; }
        cur.push(s.trim()); len += s.length;
      }
      continue;
    }
    if (len + p.length > size && cur.length) { out.push(cur.join("\n\n")); const tail = cur[cur.length - 1]; cur = tail.length < size / 3 ? [tail] : []; len = cur.join("").length; }
    cur.push(p); len += p.length;
  }
  if (cur.length) out.push(cur.join("\n\n"));
  return out;
}

const isoDate = (d?: string) => { const t = Date.parse(d ?? ""); return Number.isNaN(t) ? undefined : new Date(t).toISOString().slice(0, 10); };
/** Drops consecutive duplicate lines left by web-page captures (repeated nav labels, "CONTROLS MAPPED" x9). */
export const dedupeLines = (s: string) => s.split("\n").filter((l, i, a) => !l.trim() || l.trim() !== (a[i - 1] ?? "").trim()).join("\n");
const sha = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 16);
const readJson = <T>(p: string, fallback: T): T => (existsSync(p) ? (JSON.parse(readFileSync(p, "utf8")) as T) : fallback);

function frontmatter(md: string): { meta: Record<string, string>; body: string } {
  const m = md.match(/^---\n([\s\S]*?)\n---\n/);
  if (!m) return { meta: {}, body: md };
  const meta: Record<string, string> = {};
  for (const line of m[1].split("\n")) { const i = line.indexOf(":"); if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^"(.*)"$/, "$1"); }
  return { meta, body: md.slice(m[0].length) };
}

export const personaText = (p: Persona) => [
  `${p.name}: ${p.role} (${p.segment}; reading level ${p.reading_level})`, p.summary,
  `Goals: ${p.goals.join("; ")}`, `Pain points: ${p.pain_points.join("; ")}`, `Objections: ${p.objections.join("; ")}`,
  `Products: ${p.products.join(", ")}`, `Tone: ${p.tone}`, `CTAs: ${p.ctas.join("; ")}`, `Channels: ${p.channels.join(", ")}`,
].join("\n");

export const productText = (p: Product) => [
  `${p.name} [${p.code}] (${p.track}, ${p.level})`, p.description, `Skills: ${p.skills.join("; ")}`,
  `Roles: ${p.roles.join("; ")}`, `Exam: ${p.exam}`, `Prerequisites: ${p.prerequisites}`,
].join("\n");

/** Reads every source under dir and returns chunks. dir defaults to knowledge/ (tests pass a fixture dir). */
export function collect(dir = KDIR): Chunk[] {
  const src = join(dir, "sources");
  const chunks: Chunk[] = [];
  const add = (c: Omit<Chunk, "id">) => chunks.push({ ...c, id: sha(`${c.segment}|${c.source}|${c.text}`) });

  const docsDir = join(src, "docs");
  if (existsSync(docsDir)) for (const f of readdirSync(docsDir).filter((x) => x.endsWith(".md")).sort()) {
    const { meta, body } = frontmatter(readFileSync(join(docsDir, f), "utf8"));
    const seg = (SEGMENTS as readonly string[]).includes(meta.segment) ? (meta.segment as Segment) : "reference";
    for (const t of chunkText(dedupeLines(body))) add({ segment: seg, source: meta.id ?? f.replace(/\.md$/, ""), title: meta.title ?? f, text: t });
  }
  for (const p of readJson<{ products: Product[] }>(join(src, "products.json"), { products: [] }).products)
    add({ segment: "product", source: `product:${p.code}`, title: p.name, text: productText(p) });
  for (const p of readJson<Persona[]>(join(src, "personas.json"), []))
    add({ segment: "persona", source: `persona:${p.name}`, title: p.name, text: personaText(p) });
  const bv = readJson<Record<string, unknown> | null>(join(src, "brand-visual.json"), null);
  if (bv) add({ segment: "brand", source: "brand-visual", title: "Banner and infographic brand rules", text: JSON.stringify(bv, null, 1) });
  for (const r of readJson<{ title: string; url: string; content: string; added?: string; tags?: { date?: string } }[]>(join(src, "research.json"), []))
    add({ segment: "research", source: r.url || r.title, title: r.title, url: r.url, date: isoDate(r.tags?.date ?? r.added), text: r.content });
  for (const a of readJson<{ sources: { category: string; name: string; url: string; use_for?: string }[] }>(join(dir, "authority-sources.json"), { sources: [] }).sources)
    add({ segment: "authority", source: a.url, title: a.name, url: a.url, text: `${a.name} (${a.category}): ${a.use_for ?? ""}. ${a.url}` });
  const learned = join(ROOT, "learnings", "approved.md");
  if (dir === KDIR && existsSync(learned)) for (const t of chunkText(readFileSync(learned, "utf8"))) add({ segment: "learned", source: "learnings/approved.md", title: "Approved learnings", text: t });

  // Live feeds (scripts/refresh.ts): news, search and LLM updates, papers, and our own published posts.
  const feedsDir = join(src, "feeds");
  if (existsSync(feedsDir)) for (const f of readdirSync(feedsDir).filter((x) => x.endsWith(".json")).sort())
    for (const it of readJson<FeedItem[]>(join(feedsDir, f), [])) {
      const seg = FEED_SEGMENT[it.category] ?? "research";
      add({ segment: seg, source: it.url, title: it.title, url: it.url, date: isoDate(it.date), text: `${it.title}. ${it.summary} (${it.source})` });
    }
  // Keyword library (search volumes from the ranking sheet): one chunk per product, highest US volume first.
  filterStats.keywords_dropped = 0;
  const kws = readJson<Keyword[]>(join(src, "keywords.json"), []).filter((k) => {
    if (mentionsCompetitor(k.keyword)) { filterStats.keywords_dropped++; return false; }
    return true;
  });
  const byProduct = new Map<string, Keyword[]>();
  for (const k of kws) byProduct.set(k.product, [...(byProduct.get(k.product) ?? []), k]);
  for (const [prod, list] of byProduct) {
    list.sort((a, b) => b.usSv - a.usSv || b.globalSv - a.globalSv);
    for (let i = 0; i < Math.min(list.length, 80); i += 40)
      add({ segment: "keyword", source: `keywords:${prod}`, title: `${prod} keywords by US search volume`, text: list.slice(i, i + 40).map(keywordLine).join("\n") });
  }

  // Competitor firewall: outside material that names or links another training provider is dropped;
  // internal guidance keeps its rule but loses the names.
  filterStats.dropped = 0; filterStats.scrubbed = 0;
  return chunks.flatMap((c) => {
    if (EXTERNAL.includes(c.segment) && ((c.url && isCompetitorUrl(c.url)) || mentionsCompetitor(`${c.title} ${c.text}`))) { filterStats.dropped++; return []; }
    if (c.segment === "keyword" || !mentionsCompetitor(c.text)) return [c];
    filterStats.scrubbed++;
    return [{ ...c, text: scrubCompetitors(c.text).text }];
  });
}

export const keywordLine = (k: Keyword) => `${k.keyword} (US ${k.usSv}, global ${k.globalSv}${k.page ? `, ${k.page} page` : ""}${/non/i.test(k.type) ? "" : ", branded"})`;

export function buildIndex(chunks: Chunk[]): Index {
  const df: Record<string, number> = {};
  const lens = chunks.map((c) => {
    const toks = tokenize(`${c.title} ${c.text}`);
    for (const t of new Set(toks)) df[t] = (df[t] ?? 0) + 1;
    return toks.length;
  });
  return { built: new Date().toISOString(), chunks, df, lens, avgLen: lens.reduce((a, b) => a + b, 0) / Math.max(1, lens.length) };
}

/** Segment weights: authored guidance outranks summaries when scores tie. */
const SEG_WEIGHT: Partial<Record<Segment, number>> = { style: 1.1, brand: 1.1, policy: 1.1, process: 1.05, learned: 1.2, research: 0.9 };
const HALF_LIFE: Partial<Record<Segment, number>> = { research: 90, news: 30, search: 120, llm: 120, paper: 365 };
const LIVE: Segment[] = ["research", "news", "search", "llm", "paper", "own"];

export function search(ix: Index, query: string, opts: { k?: number; segments?: Segment[]; today?: string } = {}): Hit[] {
  const q = [...new Set(tokenize(query))];
  if (!q.length) return [];
  const N = ix.chunks.length;
  const today = Date.parse(opts.today ?? new Date().toISOString().slice(0, 10));
  const hits: Hit[] = [];
  ix.chunks.forEach((c, i) => {
    if (opts.segments && !opts.segments.includes(c.segment)) return;
    const tf: Record<string, number> = {};
    for (const t of tokenize(`${c.title} ${c.title} ${c.text}`)) tf[t] = (tf[t] ?? 0) + 1;
    let s = 0;
    for (const t of q) {
      const f = tf[t];
      if (!f) continue;
      const idf = Math.log(1 + (N - (ix.df[t] ?? 0) + 0.5) / ((ix.df[t] ?? 0) + 0.5));
      s += idf * ((f * 2.2) / (f + 1.2 * (0.25 + 0.75 * ix.lens[i] / ix.avgLen)));
    }
    if (s <= 0) return;
    s *= SEG_WEIGHT[c.segment] ?? 1;
    const half = HALF_LIFE[c.segment];
    if (half && c.date) { // stale news sinks: research 90 days, news 30, search and LLM changes 120, papers a year
      const age = (today - Date.parse(c.date)) / 864e5;
      if (age > 0) s *= Math.pow(0.5, age / half);
    }
    hits.push({ ...c, score: Math.round(s * 1000) / 1000 });
  });
  hits.sort((a, b) => b.score - a.score);
  const seen = new Map<string, number>(); // at most 2 chunks per source so one long doc cannot flood the pack
  return hits.filter((h) => { const n = (seen.get(h.source) ?? 0) + 1; seen.set(h.source, n); return n <= 2; }).slice(0, opts.k ?? 8);
}

export function loadIndex(dir = KDIR): Index | null {
  const p = join(dir, "index.json");
  return existsSync(p) ? (JSON.parse(readFileSync(p, "utf8")) as Index) : null;
}

export function writeIndex(dir = KDIR) {
  const chunks = collect(dir);
  const ix = buildIndex(chunks);
  writeFileSync(join(dir, "index.json"), JSON.stringify(ix));
  // Manifest: what is indexed, by segment. Titles and hashes only, never content, so it is safe to commit.
  const bySource = new Map<string, { segment: Segment; title: string; chunks: number; chars: number; hash: string }>();
  for (const c of chunks) {
    const e = bySource.get(c.source) ?? { segment: c.segment, title: c.title, chunks: 0, chars: 0, hash: "" };
    e.chunks++; e.chars += c.text.length; e.hash = sha(e.hash + c.id);
    bySource.set(c.source, e);
  }
  const segments: Record<string, { sources: number; chunks: number; chars: number }> = {};
  for (const e of bySource.values()) {
    const s = (segments[e.segment] ??= { sources: 0, chunks: 0, chars: 0 });
    s.sources++; s.chunks += e.chunks; s.chars += e.chars;
  }
  const manifest = {
    built: ix.built, total_chunks: chunks.length, segments,
    sources: [...bySource.entries()].filter(([, e]) => !LIVE.includes(e.segment)).map(([id, e]) => ({ id, ...e })),
    live_items: Object.fromEntries(LIVE.map((g) => [g, [...bySource.values()].filter((e) => e.segment === g).length])),
    competitor_filter: { ...filterStats },
  };
  writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest, null, 1) + "\n");
  return manifest;
}

// ---------- run packs ----------
const LEVEL: Record<string, string[]> = { beginner: ["beginner"], practitioner: ["practitioner", "beginner"], executive: ["leader"] };

export function pickPersona(personas: Persona[], o: { level: string; name?: string; topic: string }): Persona | undefined {
  if (o.name) return personas.find((p) => p.name.toLowerCase() === o.name!.toLowerCase());
  const pool = personas.filter((p) => (LEVEL[o.level] ?? [o.level]).includes(p.reading_level));
  const ix = buildIndex(pool.map((p) => ({ id: p.name, segment: "persona" as const, source: p.name, title: p.name, text: personaText(p) })));
  const best = search(ix, o.topic, { k: 1 })[0];
  return pool.find((p) => p.name === best?.source) ?? pool[0];
}

export function pickProducts(products: Product[], o: { codes?: string[]; topic: string; persona?: Persona }): Product[] {
  if (o.codes?.length) return products.filter((p) => o.codes!.some((c) => c.toLowerCase() === p.code.toLowerCase()));
  const norm = (s: string) => s.toLowerCase().replace(/\|/g, "");
  const named = products.filter((p) => [p.short, p.code].some((n) => n.length > 2 && new RegExp(`\\b${norm(n).replace(/[^a-z0-9 -]/g, "")}\\b`).test(norm(o.topic))));
  if (named.length) return named.slice(0, 3);
  const ix = buildIndex(products.map((p) => ({ id: p.code, segment: "product" as const, source: p.code, title: p.name, text: productText(p) })));
  const hits = search(ix, o.topic, { k: 3 }).map((h) => products.find((p) => p.code === h.source)!).filter(Boolean);
  return hits.length ? hits : products.filter((p) => o.persona?.products.includes(p.code)).slice(0, 2);
}

const FORMAT_PROCESS: Record<string, string> = {
  "blog:seo": "SEO blog request keyword recommendations process", "blog:pmm": "blog process product marketing testimonials",
  "article:thought-leadership": "authored blog guidelines for authors AI-assisted writing", whitepaper: "authored guidelines plagiarism source attribution",
  "resource:guide": "editorial checklist", "resource:cheat-sheet": "editorial checklist",
};

/**
 * The knowledge pack for one run: persona card, product facts, matching brand, process and framework
 * guidance, fresh research leads and the authority list. Goes into every agent's cached run inputs.
 */
export function buildPack(o: { topic: string; keyword: string; format: string; persona: string; personaName?: string; products?: string[]; today: string; dir?: string; maxChars?: number }): { markdown: string; persona?: string; products: string[]; hits: number } {
  const dir = o.dir ?? KDIR;
  const ix = loadIndex(dir) ?? buildIndex(collect(dir));
  const personas = readJson<Persona[]>(join(dir, "sources", "personas.json"), []);
  const products = readJson<{ products: Product[] }>(join(dir, "sources", "products.json"), { products: [] }).products;
  const q = `${o.topic} ${o.keyword}`;
  const persona = personas.length ? pickPersona(personas, { level: o.persona, name: o.personaName, topic: q }) : undefined;
  const prods = products.length ? pickProducts(products, { codes: o.products, topic: q, persona }) : [];
  const clip = (t: string) => (t.length > 900 ? `${t.slice(0, 900)}...` : t);
  const fmt = (hs: Hit[]) => hs.map((h) => `### ${h.title}${h.url ? ` (${h.url})` : ""}${h.date ? `, ${h.date}` : ""}\n${clip(h.text)}`).join("\n\n");
  const guidance = search(ix, `${q} ${FORMAT_PROCESS[o.format] ?? ""}`, { k: 5, segments: ["style", "brand", "policy", "process", "learned"] });
  const framework = search(ix, q, { k: 3, segments: ["framework"] }).filter((h) => h.score > 2);
  const research = search(ix, q, { k: 5, segments: ["research"], today: o.today }).filter((h) => h.score > 3);
  const authority = ix.chunks.filter((c) => c.segment === "authority");
  const news = search(ix, q, { k: 4, segments: ["news"], today: o.today }).filter((h) => h.score > 3);
  const papers = search(ix, q, { k: 3, segments: ["paper"], today: o.today }).filter((h) => h.score > 3);
  const own = search(ix, q, { k: 6, segments: ["own"] }).filter((h) => h.score > 2);
  // Search and answer-engine changes apply to every piece, so take the newest regardless of topic.
  const newest = (g: Segment, n: number) => ix.chunks.filter((c) => c.segment === g && c.date && c.date <= o.today).sort((a, b) => b.date!.localeCompare(a.date!)).slice(0, n);
  const platform = [...newest("search", 4), ...newest("llm", 3)];
  const kwChunks = ix.chunks.filter((c) => c.segment === "keyword" && prods.some((p) => c.source === `keywords:${p.code}`));
  const qt = new Set(tokenize(q));
  const kwLines = kwChunks.flatMap((c) => c.text.split("\n")).filter((l) => tokenize(l.replace(/\(.*$/, "")).some((t) => qt.has(t))).slice(0, 15);
  const fresh = readJson<{ refreshed?: string; categories?: Record<string, { newest?: string }> }>(join(dir, "sources", "freshness.json"), {});
  const ageDays = fresh.refreshed ? Math.round((Date.parse(o.today) - Date.parse(fresh.refreshed)) / 864e5) : null;
  const line = (c: Chunk) => `- ${c.date ?? ""} ${c.title} (${c.url ?? c.source})`;
  const parts = [
    "# Knowledge pack (from the EC-Council library; internal, do not quote verbatim, do not cite as a public source)",
    persona ? `## Target persona\n${personaText(persona)}` : "",
    prods.length ? `## Product facts (the only allowed source of product and exam facts; keep [VERIFY] items out of copy)\n${prods.map(productText).join("\n\n")}` : "",
    guidance.length ? `## House rules that apply to this piece\n${fmt(guidance)}` : "",
    framework.length ? `## EC-Council framework material (ADG)\n${fmt(framework)}` : "",
    ageDays === null ? "## Freshness\nLive feeds have never been refreshed. Run `bun run kb:refresh`; until then rely on web search for anything recent." : `## Freshness\nLive feeds refreshed ${fresh.refreshed} (${ageDays} days ago)${ageDays > 4 ? ". STALE: confirm anything time-sensitive with web search before using it." : "."}`,
    news.length ? `## Latest security news on this topic (confirm and cite the primary source: vendor advisory, CISA, NVD, the original research)\n${fmt(news)}` : "",
    research.length ? `## Recent research leads (summaries: open and cite the primary source, never this summary)\n${fmt(research)}` : "",
    papers.length ? `## White papers and academic research\n${fmt(papers)}` : "",
    platform.length ? `## Latest search and AI answer-engine changes (apply to how this piece is structured)\n${platform.map(line).join("\n")}` : "",
    own.length ? `## Our published posts on this topic (link where relevant; do not repeat their angle)\n${own.map(line).join("\n")}` : "",
    kwLines.length ? `## Keyword library: ranked terms for ${prods.map((p) => p.short).join(", ")}\n${kwLines.map((l) => `- ${l}`).join("\n")}` : "",
    authority.length ? `## Authority sources to prefer\n${authority.map((a) => `- ${a.text}`).join("\n")}` : "",
  ].filter(Boolean);
  let md = parts.join("\n\n");
  const max = o.maxChars ?? 20000; // about 5K tokens, cached with the run inputs
  if (md.length > max) md = md.slice(0, max) + "\n\n[pack truncated]";
  return { markdown: md, persona: persona?.name, products: prods.map((p) => p.code), hits: guidance.length + framework.length + research.length + news.length + papers.length + own.length };
}

// ---------- CLI ----------
if (import.meta.main) {
  const [cmd, ...rest] = process.argv.slice(2);
  const opt = (k: string) => { const i = rest.indexOf(`--${k}`); return i >= 0 ? rest[i + 1] : undefined; };
  if (cmd === "build") {
    const m = writeIndex();
    console.log(`Indexed ${m.total_chunks} chunks.`);
    console.table(m.segments);
  } else if (cmd === "search") {
    const ix = loadIndex() ?? buildIndex(collect());
    const segs = opt("segment")?.split(",") as Segment[] | undefined;
    for (const h of search(ix, rest[0] ?? "", { k: Number(opt("k") ?? 6), segments: segs }))
      console.log(`${h.score.toFixed(2)}  [${h.segment}] ${h.title}${h.url ? `  ${h.url}` : ""}\n      ${h.text.slice(0, 160).replace(/\s+/g, " ")}`);
  } else if (cmd === "pack") {
    const p = buildPack({ topic: opt("topic") ?? "", keyword: opt("keyword") ?? "", format: opt("format") ?? "blog:seo", persona: opt("persona") ?? "practitioner", personaName: opt("persona-name"), products: opt("product")?.split(","), today: new Date().toISOString().slice(0, 10) });
    console.log(p.markdown);
    console.error(`\npersona=${p.persona} products=${p.products.join(",")} chars=${p.markdown.length}`);
  } else {
    console.log("usage: bun scripts/knowledge.ts build | search \"query\" [--segment a,b] [--k n] | pack --topic t --keyword k --format f --persona level [--persona-name n] [--product CODE]");
  }
}
