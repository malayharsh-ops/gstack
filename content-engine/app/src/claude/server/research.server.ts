// Claude app version of src/lib/research.server.ts. Same feeds, filters, ranking and summary prompt
// (now in ../research-core.ts). A page cannot fetch other websites, so "Run research scan" files a
// research job in the app database; Claude Code on the same Claude account fetches the feeds, runs
// the same distill step and writes the briefs into kb_chunks (content-engine/skills/app-worker).
import { ARCHIVE_FEEDS, BATCH_SIZE, MAX_ITEMS_PER_RUN, RESEARCH_FEEDS, SUMMARY_PROMPT } from "../research-core";
export * from "../research-core";

async function db() { return (await import("@/integrations/supabase/client.server")).supabaseAdmin; }

/** Files a research job for the Claude Code worker. Returns the same shape the Lovable job returned. */
export async function runResearch() {
  const d = await db();
  const { data: open } = await d.from("research_jobs").select("id,status,created_at").in("status", ["queued", "running"]).limit(1);
  if (!open?.length) {
    const { error } = await d.from("research_jobs").insert({ status: "queued", feeds: RESEARCH_FEEDS, archive_feeds: ARCHIVE_FEEDS, max_items: MAX_ITEMS_PER_RUN, batch_size: BATCH_SIZE, summary_prompt: SUMMARY_PROMPT });
    if (error) throw new Error(error.message);
  }
  return { scanned: 0, research: 0, archive: 0, queued: true as const, note: "Research scan queued. Claude Code fetches the feeds and adds the briefs to the knowledge library; refresh this page when it finishes." };
}
