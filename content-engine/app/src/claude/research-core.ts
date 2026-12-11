// Shared research pieces: used by the app (research.server.ts) and by Claude Code (scripts/app-research.ts).
// From the Lovable research.server.ts. Same feeds, filters, ranking and summary prompt.
// Competitor firewall: training and certification providers are never used as sources.
import competitors from "../../../config/competitors.json";

export const RESEARCH_FEEDS = [
  { name: "CISA advisories", url: "https://www.cisa.gov/cybersecurity-advisories/all.xml" },
  { name: "BleepingComputer", url: "https://www.bleepingcomputer.com/feed/" },
  { name: "The Hacker News", url: "https://feeds.feedburner.com/TheHackersNews" },
  { name: "Dark Reading", url: "https://www.darkreading.com/rss.xml" },
  { name: "MIT News: cybersecurity", url: "https://news.mit.edu/topic/mitcyber-security-rss.xml" },
  { name: "Stanford HAI", url: "https://hai.stanford.edu/news/rss.xml" },
  { name: "CMU CyLab", url: "https://www.cylab.cmu.edu/news/rss.xml" },
  { name: "arXiv cs.CR (AI security)", url: "https://export.arxiv.org/api/query?search_query=cat:cs.CR+AND+(abs:%22large+language%22+OR+abs:LLM+OR+abs:%22machine+learning%22)&sortBy=submittedDate&sortOrder=descending&max_results=25" },
];
export const ARCHIVE_FEEDS = [
  { name: "EC-Council Cybersecurity Exchange", url: "https://www.eccouncil.org/cybersecurity-exchange/feed/" },
];

const UNIVERSITIES = /\b(MIT|Stanford|Carnegie Mellon|CMU|Berkeley|Harvard|Princeton|Georgia Tech|Purdue|Cornell|Columbia|Yale|Caltech|UIUC|Michigan|Washington|NYU|Johns Hopkins|Tsinghua|Peking|PKU|Shanghai Jiao Tong|SJTU|Zhejiang|Fudan|USTC|Nanjing|Wuhan|Oxford|Cambridge|ETH|Toronto|NUS)\b/i;
const SIGNAL = /\b(ai|llm|model|agent|prompt injection|jailbreak|ransomware|zero-day|0-day|cve-\d|exploit|vulnerab|breach|malware|phishing|apt|supply chain|governance|nist|iso 42001|eu ai act|threat|attack|deepfake|identity|cloud)\b/i;

export const MAX_ITEMS_PER_RUN = 30;
export const BATCH_SIZE = 10;

export interface FeedItem { title: string; link: string; summary: string; date: string; source: string }

type Org = { name: string; aliases?: string[]; domains?: string[] };
type Cfg = { organizations: Org[]; certifications?: (string | { name: string; aliases?: string[] })[]; case_sensitive?: string[]; allow?: string[] };
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const CFG = competitors as unknown as Cfg;
const EXACT = new Set(CFG.case_sensitive ?? []);
const ALLOW = new Set((CFG.allow ?? []).map((a) => a.toLowerCase()));
const TERMS = [...CFG.organizations.flatMap((o) => [o.name, ...(o.aliases ?? []), ...(o.domains ?? [])]), ...(CFG.certifications ?? []).flatMap((c) => (typeof c === "string" ? [c] : [c.name, ...(c.aliases ?? [])]))]
  .filter((n) => n.length > 2 && !ALLOW.has(n.toLowerCase()));
const re = (terms: string[], flags: string) => terms.length ? new RegExp(`(^|[^A-Za-z0-9])(${terms.map(esc).join("|")})(?![A-Za-z0-9])`, flags) : /$^/;
const CASED = re(TERMS.filter((t) => EXACT.has(t)), "");
const ANYCASE = re(TERMS.filter((t) => !EXACT.has(t)), "i");
export const mentionsCompetitor = (s: string) => CASED.test(s) || ANYCASE.test(s);

// Who published a page, from its address. Shared by the app's evidence pack and the research worker, so a
// source is named the same way wherever it is cited.
const PUBLISHERS: Record<string, string> = { "arxiv.org": "arXiv", "cisa.gov": "CISA", "nist.gov": "NIST", "mitre.org": "MITRE", "bleepingcomputer.com": "BleepingComputer", "thehackernews.com": "The Hacker News", "feedburner.com": "The Hacker News", "darkreading.com": "Dark Reading", "eccouncil.org": "EC-Council", "mit.edu": "MIT News", "stanford.edu": "Stanford HAI", "cmu.edu": "Carnegie Mellon CyLab", "owasp.org": "OWASP", "iso.org": "ISO", "europa.eu": "European Union", "bls.gov": "U.S. Bureau of Labor Statistics", "enisa.europa.eu": "ENISA", "first.org": "FIRST", "ncsc.gov.uk": "UK NCSC", "oecd.ai": "OECD", "ic3.gov": "FBI IC3", "ftc.gov": "FTC", "sec.gov": "SEC" };
export const hostOf = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, "").toLowerCase(); } catch { return ""; } };
/** The publisher a known host stands for, or "" when the host is not one the engine has a name for. */
export function knownPublisher(url: string): string {
  const host = hostOf(url);
  // The longest matching entry wins, so enisa.europa.eu is ENISA and not the European Union.
  const hit = Object.keys(PUBLISHERS).filter((k) => host === k || host.endsWith(`.${k}`)).sort((a, b) => b.length - a.length)[0];
  return hit ? PUBLISHERS[hit]! : "";
}
export function publisherOf(url: string, hint = ""): string {
  if (hint) return hint;
  const known = knownPublisher(url);
  if (known) return known;
  const host = hostOf(url);
  const base = host.split(".").slice(-2, -1)[0] ?? host;
  return base ? base.charAt(0).toUpperCase() + base.slice(1) : "Source";
}
export const normUrl = (u: string) => u.trim().replace(/[).,;:!?\]>"']+$/, "").replace(/#.*$/, "").replace(/\/+$/, "").replace(/^http:/, "https:").replace(/^https:\/\/www\./, "https://").toLowerCase();

const strip = (s: string) => s.replace(/<!\[CDATA\[|\]\]>/g, "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#8217;|&rsquo;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
const tag = (block: string, name: string) => { const m = block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, "i")); return m ? strip(m[1]!) : ""; };

export function parseFeed(xml: string, source: string): FeedItem[] {
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>|<entry[\s>][\s\S]*?<\/entry>/gi) ?? [];
  return blocks.map((b) => {
    const href = b.match(/<link[^>]*href="([^"]+)"/i)?.[1];
    return {
      title: tag(b, "title"),
      link: (href ?? tag(b, "link") ?? tag(b, "id")).trim(),
      summary: (tag(b, "description") || tag(b, "summary") || tag(b, "content")).slice(0, 1200),
      date: tag(b, "pubDate") || tag(b, "published") || tag(b, "updated"),
      source,
    };
  }).filter((i) => i.title && i.link);
}

export function rank(items: FeedItem[], maxAgeDays = 10, now = Date.now()): FeedItem[] {
  return items
    .filter((i) => { const t = Date.parse(i.date); return Number.isNaN(t) || now - t < maxAgeDays * 864e5; })
    .filter((i) => SIGNAL.test(`${i.title} ${i.summary}`))
    .filter((i) => !mentionsCompetitor(`${i.title} ${i.summary} ${i.link}`))
    .map((i) => ({ i, s: (UNIVERSITIES.test(`${i.title} ${i.summary} ${i.link}`) || /arxiv/i.test(i.source) ? 2 : 0) + (/\bai|llm|agent/i.test(i.title) ? 1 : 0) }))
    .sort((a, b) => b.s - a.s)
    .map((x) => x.i);
}

export const SUMMARY_PROMPT = `You are the Market Research agent for EC-Council's content team. For each numbered item write a dense, factual brief in US English, using only what the item says (no invented numbers).
Return ONLY JSON: [{"n":1,"keep":true,"brief":"3 sentences: what happened or was found, who is affected, why defenders care","concepts":["..."],"certs":["C|EH","C|AIPM",...]}]
Set keep=false for marketing, job posts, items unrelated to cybersecurity or AI security, and anything from or about another cybersecurity training or certification provider. certs must come from: C|CT, C|EH, C|EH AI, C|PENT, C|SA, C|TIA, C|HFI, C|CISO, C|ND, C|ASE, AI|E, C|AIPM, C|OASP, C|RAGE.`;

