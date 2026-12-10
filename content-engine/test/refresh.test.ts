import { describe, expect, test } from "bun:test";
import { cpSync, existsSync, mkdtempSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { findCompetitors, isCompetitorUrl, scrubCompetitors, scrubJson } from "../scripts/competitors";
import { allowedItem, intake, parseFeed, parseKev, plain, refresh } from "../scripts/refresh";
import { buildPack, collect, filterStats } from "../scripts/knowledge";
import { lint } from "../scripts/lint";

const FIX = join(import.meta.dir, "fixtures", "knowledge");
const tmp = () => { const d = mkdtempSync(join(tmpdir(), "kb-")); cpSync(FIX, d, { recursive: true }); return d; };

const RSS = `<?xml version="1.0"?><rss><channel>
<item><title>CISA adds two flaws to KEV</title><link>https://www.cisa.gov/news/kev-1</link><pubDate>Mon, 07 Dec 2026 10:00:00 GMT</pubDate><description><![CDATA[<p>Agencies must patch &amp; report.</p>]]></description></item>
<item><title>Old story</title><link>https://example.com/old</link><pubDate>Tue, 01 Jan 2024 00:00:00 GMT</pubDate><description>stale</description></item>
<item><title>SANS survey says SOC teams are tired</title><link>https://example.com/sans</link><pubDate>Sun, 06 Dec 2026 00:00:00 GMT</pubDate><description>survey</description></item>
<item><title>Storm center diary</title><link>https://isc.sans.edu/diary/1</link><pubDate>Sun, 06 Dec 2026 00:00:00 GMT</pubDate><description>diary</description></item>
</channel></rss>`;
const ATOM = `<feed><entry><title>Prompt injection defenses for agents</title><link rel="alternate" href="https://arxiv.org/abs/2612.00001"/><published>2026-12-01T00:00:00Z</published><summary>We evaluate agent prompt injection defenses.</summary></entry></feed>`;
const KEV = JSON.stringify({ vulnerabilities: [{ cveID: "CVE-2026-1234", vendorProject: "Acme", product: "Gateway", vulnerabilityName: "Acme Gateway RCE", dateAdded: "2026-12-05", shortDescription: "Remote code execution.", knownRansomwareCampaignUse: "Known" }] });
const SITEMAP = `<urlset><url><loc>https://www.eccouncil.org/cybersecurity-exchange/ethical-hacking/what-is-kerberoasting/</loc><lastmod>2026-11-02</lastmod></url><url><loc>https://www.eccouncil.org/about/</loc></url></urlset>`;
const CONFIG = {
  cyber_news: { window_days: 45, sources: [{ id: "n", name: "News", url: "https://feeds.test/news", type: "rss" as const }, { id: "kev", name: "CISA KEV", url: "https://feeds.test/kev", type: "json-kev" as const }, { id: "x", name: "Broken", url: "https://feeds.test/broken", type: "rss" as const }, { id: "comp", name: "Competitor", url: "https://www.sans.org/rss", type: "rss" as const }] },
  ai_security_papers: { window_days: 365, sources: [{ id: "a", name: "arXiv", url: "https://feeds.test/atom", type: "atom" as const }, { id: "p", name: "NIST AI", url: "https://www.nist.gov/ai", type: "page" as const }] },
  own_blog: { window_days: 0, sources: [{ id: "s", name: "EC-Council", url: "https://feeds.test/sitemap", type: "sitemap" as const, match: "/cybersecurity-exchange/" }] },
};
const fetchText = async (u: string) => {
  const map: Record<string, string> = { "https://feeds.test/news": RSS, "https://feeds.test/kev": KEV, "https://feeds.test/atom": ATOM, "https://feeds.test/sitemap": SITEMAP };
  if (!map[u]) throw new Error("HTTP 404");
  return map[u];
};

describe("competitor firewall", () => {
  test("finds names, aliases, certifications and domains", () => {
    const f = findCompetitors("Compare CompTIA Security+ with the CISSP, see (ISC)2 and https://www.offsec.com/courses.").map((x) => x.term);
    expect(f).toEqual(expect.arrayContaining(["CompTIA", "Security+", "CISSP", "(ISC)2", "www.offsec.com"]));
  });
  test("does not trip on the CISA agency, EC-Council C|SA, or ordinary words", () => {
    expect(findCompetitors("CISA and the NSA advise. The Certified SOC Analyst (C|SA) and CSA track. Use a sans-serif font. A mine of data.")).toEqual([]);
  });
  test("catches the CISA certification phrasing", () => {
    expect(findCompetitors("Earn the CISA certification next.").length).toBe(1);
  });
  test("URL check covers subdomains", () => {
    expect(isCompetitorUrl("https://isc.sans.edu/diary")).toBe(true);
    expect(isCompetitorUrl("https://www.cisa.gov/kev")).toBe(false);
  });
  test("scrub replaces names and drops competitor links in intermediate material", () => {
    const r = scrubCompetitors("Gap: CompTIA covers this.\nSee https://www.comptia.org/x for more.\nKeep this line.");
    expect(r.text).toBe("Gap: another training provider covers this.\nKeep this line.");
    expect(r.removed).toBe(2);
  });
  test("scrubJson drops competitor sources from a dossier", () => {
    const { value, removed } = scrubJson({ sources: [{ url: "https://www.isc2.org/research", title: "Workforce study" }, { url: "https://www.nist.gov/x", title: "NIST" }] });
    expect(value.sources.map((s) => s.title)).toEqual(["NIST"]);
    expect(removed).toBe(1);
  });
  test("lint blocks a competitor link even with no name in the text", () => {
    const md = "# Title\n\nRead [this study](https://www.isc2.org/research) for context.\n";
    expect(lint(md, { format: "blog:seo", mode: "final" }).blockers.map((b) => b.id)).toContain("competitor_mentions");
  });
});

describe("live feeds", () => {
  test("RSS parse strips HTML and entities", () => {
    const items = parseFeed(RSS, "News", "cyber_news");
    expect(items[0]).toMatchObject({ title: "CISA adds two flaws to KEV", url: "https://www.cisa.gov/news/kev-1", date: "2026-12-07", summary: "Agencies must patch & report." });
  });
  test("Atom and KEV parse", () => {
    expect(parseFeed(ATOM, "arXiv", "ai_security_papers")[0].url).toBe("https://arxiv.org/abs/2612.00001");
    expect(parseKev(KEV, "CISA KEV", "cyber_news")[0]).toMatchObject({ url: "https://nvd.nist.gov/vuln/detail/CVE-2026-1234", date: "2026-12-05" });
  });
  test("plain decodes numeric entities", () => expect(plain("It&#39;s &#x41;")).toBe("It's A"));
  test("allowedItem refuses competitor URLs and mentions", () => {
    expect(allowedItem({ title: "GIAC exam tips", url: "https://example.com", summary: "", source: "x", category: "c" })).toBe(false);
  });

  test("refresh applies window, firewall, dedupe; records failures and freshness", async () => {
    const dir = tmp();
    const r = await refresh({ dir, today: "2026-12-10", fetchText, config: CONFIG });
    const news = JSON.parse(readFileSync(join(dir, "sources", "feeds", "cyber_news.json"), "utf8"));
    expect(news.map((i: { title: string }) => i.title)).toEqual(["CISA adds two flaws to KEV", "CVE-2026-1234: Acme Gateway RCE"]);
    const st = r.freshness.categories!.cyber_news;
    expect(st.competitor_dropped).toBe(2); // SANS mention + isc.sans.edu link
    expect(st.failed.map((f) => f.id)).toEqual(["x", "comp"]); // broken feed; competitor feed never fetched
    expect(r.freshness.categories!.ai_security_papers.pages).toEqual(["p"]);
    const own = JSON.parse(readFileSync(join(dir, "sources", "feeds", "own_blog.json"), "utf8"));
    expect(own).toHaveLength(1);
    expect(own[0].title).toBe("What is kerberoasting");
    expect(JSON.parse(readFileSync(join(dir, "sources", "freshness.json"), "utf8")).refreshed).toBe("2026-12-10");
    // second run merges instead of duplicating
    await refresh({ dir, today: "2026-12-10", fetchText, config: CONFIG });
    expect(JSON.parse(readFileSync(join(dir, "sources", "feeds", "cyber_news.json"), "utf8"))).toHaveLength(2);
  });

  test("feeds become segments and reach the pack with a freshness line", async () => {
    const dir = tmp();
    await refresh({ dir, today: "2026-12-10", fetchText, config: CONFIG });
    const segs = new Set(collect(dir).map((c) => c.segment));
    for (const s of ["news", "paper", "own"]) expect(segs.has(s as never)).toBe(true);
    const p = buildPack({ dir, topic: "Kerberoasting detection", keyword: "kerberoasting", format: "blog:seo", persona: "practitioner", today: "2026-12-10" });
    expect(p.markdown).toContain("Live feeds refreshed 2026-12-10 (0 days ago).");
    expect(p.markdown).toContain("Our published posts on this topic");
    expect(p.markdown).toContain("what-is-kerberoasting");
  });

  test("a run where every source fails does not reset freshness", async () => {
    const dir = tmp();
    await refresh({ dir, today: "2026-12-01", fetchText, config: CONFIG });
    const r = await refresh({ dir, today: "2026-12-10", fetchText: async () => { throw new Error("proxy 403"); }, config: CONFIG });
    expect(r.freshness.refreshed).toBe("2026-12-01");
    expect(r.freshness.last_attempt).toBe("2026-12-10");
  });

  test("a stale library is flagged in the pack", async () => {
    const dir = tmp();
    await refresh({ dir, today: "2026-12-01", fetchText, config: CONFIG });
    const p = buildPack({ dir, topic: "x", keyword: "x", format: "blog:seo", persona: "practitioner", today: "2026-12-10" });
    expect(p.markdown).toContain("STALE");
  });
});

describe("keyword library and intake", () => {
  test("competitor keywords never enter the library", () => {
    const dir = tmp();
    writeFileSync(join(dir, "sources", "keywords.json"), JSON.stringify([
      { product: "CEH", keyword: "ethical hacking course", type: "Non-Brand", page: "Product", globalSv: 5400, usSv: 1300 },
      { product: "CEH", keyword: "ceh vs comptia security+", type: "Non-Brand", page: "Blog", globalSv: 900, usSv: 300 },
    ]));
    const kw = collect(dir).filter((c) => c.segment === "keyword");
    expect(kw).toHaveLength(1);
    expect(kw[0].text).toContain("ethical hacking course (US 1300, global 5400, Product page)");
    expect(kw[0].text).not.toContain("comptia");
    expect(filterStats.keywords_dropped).toBe(1);
  });

  test("intake ingests files and URLs, refuses competitor URLs, scrubs names", async () => {
    const dir = tmp();
    const inDir = join(dir, "sources", "intake");
    mkdirSync(inDir, { recursive: true });
    writeFileSync(join(inDir, "my-top-blog.md"), "Our best post. Unlike Cybrary, we teach labs.");
    writeFileSync(join(inDir, "urls.txt"), "# my resources\nresearch | https://feeds.test/page\nhttps://www.hackthebox.com/cybersecurity-resources\n");
    const r = await intake({ dir, fetchText: async () => "<html><title>A page</title><main>Useful guidance.</main></html>" });
    expect(r.added).toHaveLength(2);
    expect(r.refused[0]).toContain("Hack The Box");
    const doc = readFileSync(join(dir, "sources", "docs", "intake-my-top-blog.md"), "utf8");
    expect(doc).toContain("Unlike another training provider, we teach labs.");
    expect(existsSync(join(dir, "sources", "docs", "intake-feeds-test-page.md"))).toBe(true);
  });
});
