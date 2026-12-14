// Claude Code side of the app's "Run research scan": fetches the feeds the page cannot reach, ranks
// and filters them with the app's own rules (app/src/claude/research-core.ts), distills each batch with
// the Market Research prompt on the person's Claude login, and writes kb_chunks documents to a JSON file
// that the app-worker skill loads into the app database with db_write.
//   bun scripts/app-research.ts [--seen seen-ids.json] [--out file.json]
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { z } from "zod";
import { ARCHIVE_FEEDS, BATCH_SIZE, MAX_ITEMS_PER_RUN, RESEARCH_FEEDS, SUMMARY_PROMPT, mentionsCompetitor, parseFeed, rank, type FeedItem } from "../app/src/claude/research-core";
import { callJson } from "./lib/claude";
import { userAgent } from "./lib/page";

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const arg = (name: string) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };

/**
 * One feed's items. A feed that refuses, cannot be reached, times out or holds nothing gives none and is
 * named in `failed`, so the person hears which feeds were missed. The request carries a generic client name
 * (lib/page.ts), never the organisation's.
 */
export async function fetchFeed(f: { name: string; url: string }, failed: string[] = []): Promise<FeedItem[]> {
  try {
    const r = await fetch(f.url, { headers: { "User-Agent": userAgent() }, signal: AbortSignal.timeout(8000) });
    if (r.ok) {
      const items = parseFeed(await r.text(), f.name);
      if (!items.length) failed.push(`${f.name} (no items)`);
      return items;
    }
    failed.push(`${f.name} (HTTP ${r.status})`);
  } catch (e) {
    failed.push(`${f.name} (${/timeout|abort/i.test((e as Error).name) ? "timed out" : "not reached"})`);
  }
  return [];
}

const Briefs = z.object({ items: z.array(z.object({ n: z.number(), keep: z.boolean(), brief: z.string(), concepts: z.array(z.string()), certs: z.array(z.string()) })) });

export interface KbDoc { id: string; source_type: "research" | "archive"; source_id: string; title: string; url: string; content: string; tags: Record<string, string>; weight: number; hash: string; embedding: null; created_at: string }

function doc(type: KbDoc["source_type"], item: FeedItem, content: string, tags: Record<string, string>): KbDoc {
  const source_id = sha(item.link);
  const hash = sha(`${type}|${source_id}|${content}`);
  return { id: hash.slice(0, 32), source_type: type, source_id, title: item.title, url: item.link, content, tags, weight: 1, hash, embedding: null, created_at: new Date().toISOString() };
}

export async function research(seen: Set<string>) {
  const failed: string[] = [];
  const all = (await Promise.all(RESEARCH_FEEDS.map((f) => fetchFeed(f, failed)))).flat();
  const fresh = rank(all).filter((i) => !seen.has(sha(i.link))).slice(0, MAX_ITEMS_PER_RUN);
  const docs: KbDoc[] = [];
  for (let i = 0; i < fresh.length; i += BATCH_SIZE) {
    const batch = fresh.slice(i, i + BATCH_SIZE);
    const list = batch.map((b, n) => `${n + 1}. [${b.source}] ${b.title}\n${b.summary}\n${b.link}`).join("\n\n");
    const out = await callJson({ agent: "feed-scout", shared: SUMMARY_PROMPT.replace("Return ONLY JSON: [", "Return JSON {\"items\": [").replace('"certs":["C|EH","C|AIPM",...]}]', '"certs":["C|EH","C|AIPM"]}]}'), task: list, schema: Briefs, stageLabel: "app-research", usageLog: process.env["CE_USAGE_LOG"] || undefined });
    for (const p of out.items) {
      const b = batch[p.n - 1];
      if (!b || !p.keep || !p.brief || mentionsCompetitor(p.brief)) continue;
      docs.push(doc("research", b, `${p.brief}\nKey concepts: ${p.concepts.join(", ")}\nSource: ${b.source} (${b.date || "n.d."}). ${b.link}`, { source: b.source, date: b.date, certs: p.certs.join(", ") }));
    }
  }
  const archive = (await Promise.all(ARCHIVE_FEEDS.map((f) => fetchFeed(f, failed)))).flat().filter((a) => !seen.has(sha(a.link))).slice(0, 50)
    .map((a) => doc("archive", a, `${a.summary}\nPublished: ${a.date}. ${a.link}`, { source: a.source, date: a.date }));
  return { scanned: all.length, docs: [...docs, ...archive], research: docs.length, archive: archive.length, failed: failed.sort() };
}

if (import.meta.main) {
  const seenFile = arg("--seen");
  const seen = new Set<string>(seenFile && existsSync(seenFile) ? JSON.parse(readFileSync(seenFile, "utf8")) : []);
  const out = arg("--out") ?? "runs/app-research.json";
  const r = await research(seen);
  writeFileSync(out, JSON.stringify(r, null, 1));
  console.log(`Scanned ${r.scanned} feed items; ${r.research} research briefs and ${r.archive} archive items written to ${out}.${r.failed.length ? ` Feeds that failed: ${r.failed.join(", ")}.` : " Every feed answered."}`);
}
