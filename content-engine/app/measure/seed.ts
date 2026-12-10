// Measurement only: fills the in-memory app database the way a set-up app looks (personas, approved
// learned rules, knowledge library, research briefs), from the local knowledge sync. Nothing is invented.
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..", "..");
const read = (p: string) => JSON.parse(readFileSync(join(ROOT, p), "utf8"));
const AGENT_IDS: Record<string, string> = { writer: "writer", researcher: "researcher", "plain-language-editor": "plainlanguage", guardian: "guardian", auditor: "plagiarism" };

export async function seed() {
  const { supabase } = await import("@/integrations/supabase/client");
  const personas = read("knowledge/sources/personas.json") as Record<string, unknown>[];
  await supabase.from("personas").insert(personas);
  let agent = "";
  for (const line of readFileSync(join(ROOT, "learnings/approved.md"), "utf8").split("\n")) {
    const h = line.match(/^##\s+(.+)$/);
    if (h) { agent = AGENT_IDS[h[1]!.trim()] ?? ""; continue; }
    const r = line.match(/^-\s+(.+?)(?:\s+\(([^()]*)\))?$/);
    if (r && agent) await supabase.from("agent_learnings").insert({ agent_id: agent, asset_class: /SEO blog/i.test(r[2] ?? "") ? "blog:seo" : "", rule: r[1]!, status: "approved", occurrences: 2 });
  }
  const kb = await import("@/lib/kb.server");
  for (const t of ["style", "doc", "product", "rule"] as const) await kb.ingest(t);
  const research = read("knowledge/sources/research.json") as { content: string; source_id: string; tags: unknown; title: string; url: string }[];
  await supabase.from("kb_chunks").insert(research.map((r) => ({ source_type: "research", source_id: r.source_id, title: r.title, url: r.url, content: r.content, tags: r.tags ?? {}, hash: `research:${r.source_id}` })));
  (await import("@/claude/kb-local")).invalidateKb();
  const { data: p } = await supabase.from("personas").select("id,name");
  return { personas: Object.fromEntries((p ?? []).map((x: any) => [x.name, x.id])) as Record<string, string>, research };
}
