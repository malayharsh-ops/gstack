// Fills an app database the way a set-up app looks (personas, approved learned rules, knowledge library,
// research briefs), from the local knowledge sync. Nothing is invented. The measurement runs use it in
// memory; seed-export.measure.ts writes the same rows out as the starting data of a live app.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { mentionsCompetitor } from "../src/claude/research-core";

const ROOT = join(__dirname, "..", "..");
const read = (p: string) => JSON.parse(readFileSync(join(ROOT, p), "utf8"));
const AGENT_IDS: Record<string, string> = { writer: "writer", researcher: "researcher", "plain-language-editor": "plainlanguage", guardian: "guardian", auditor: "plagiarism" };
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

/** The same row gets the same id on every run, so loading the starting data twice changes nothing. Shaped as a UUID. */
export function stableId(kind: string, key: string): string {
  const h = sha(`${kind}|${key}`);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${((parseInt(h[16]!, 16) & 3) | 8).toString(16)}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

type Research = { added?: string; content: string; source_id: string; tags: unknown; title: string; url: string };

/** A synced research brief as the research scan stores one (scripts/app-research.ts), dated when it was first added. */
export function researchRow(r: Research) {
  const hash = sha(`research|${r.source_id}|${r.content}`);
  return { id: hash.slice(0, 32), source_type: "research", source_id: r.source_id, title: r.title, url: r.url, content: r.content, tags: r.tags ?? {}, weight: 1, hash, embedding: null, created_at: /^\d{4}-\d{2}-\d{2}$/.test(r.added ?? "") ? `${r.added}T00:00:00.000Z` : new Date().toISOString() };
}

export async function seed() {
  const { supabase } = await import("@/integrations/supabase/client");
  const personas = read("knowledge/sources/personas.json") as Record<string, unknown>[];
  await supabase.from("personas").insert(personas.map((p) => ({ id: stableId("persona", String(p["name"])), ...p })));
  let agent = "";
  for (const line of readFileSync(join(ROOT, "learnings/approved.md"), "utf8").split("\n")) {
    const h = line.match(/^##\s+(.+)$/);
    if (h) { agent = AGENT_IDS[h[1]!.trim()] ?? ""; continue; }
    const r = line.match(/^-\s+(.+?)(?:\s+\(([^()]*)\))?$/);
    if (!r || !agent) continue;
    const asset_class = /SEO blog/i.test(r[2] ?? "") ? "blog:seo" : "";
    await supabase.from("agent_learnings").insert({ id: stableId("rule", `${agent}|${asset_class}|${r[1]}`), agent_id: agent, asset_class, rule: r[1]!, status: "approved", occurrences: 2 });
  }
  const kb = await import("@/lib/kb.server");
  for (const t of ["style", "doc", "product", "rule"] as const) await kb.ingest(t);
  // Competitor firewall: a brief from or about another training or certification provider is never stored.
  const research = (read("knowledge/sources/research.json") as Research[]).filter((r) => !mentionsCompetitor(`${r.title} ${r.content} ${r.url}`));
  await supabase.from("kb_chunks").insert(research.map(researchRow));
  (await import("@/claude/kb-local")).invalidateKb();
  const { data: p } = await supabase.from("personas").select("id,name");
  return { personas: Object.fromEntries((p ?? []).map((x: any) => [x.name, x.id])) as Record<string, string>, research };
}
