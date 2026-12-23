// Column defaults from the Lovable Postgres schema (information_schema, read 2026-12-10), so inserts that
// rely on database defaults behave the same. "now()" and "uuid()" are filled at insert time.
export const TABLE_DEFAULTS: Record<string, Record<string, unknown>> = {
  agent_configs: { updated_at: "now()", agent_id: "", asset_class: "", doc_ids: [] },
  agent_learnings: { asset_class: "", status: "proposed", source_item_id: null, created_at: "now()", occurrences: 1, score_delta: 0, persona_id: null, feedback_ids: [], evaluation_count: 0, before_score: null, after_score: null, observed_delta: 0, last_evaluated_at: null },
  authority_sources: { last_refreshed: null, created_at: "now()" },
  calendar_entries: { content_type: "blog", product: "", notes: "", status: "planned", created_at: "now()" },
  chat_messages: { created_at: "now()" },
  content_items: { title: "Untitled", subtype: "", product: "", persona_id: null, keywords: [], brief: "", source_material: "", status: "draft", body: "", outputs: {}, created_at: "now()", updated_at: "now()", pass_no: 0, scorecards: {}, extra_products: [] },
  content_passes: { body: "", scorecards: {}, aggregate: 0, passed: false, created_at: "now()" },
  content_visuals: { section_index: 0, prompt: "", brief: {}, image_path: null, filename: "", alt: "", caption: "", title: "", tags: [], search_description: "", brand_issues: [], status: "planned", error: null, created_at: "now()", updated_at: "now()", review: {}, cycle: 0 },
  kb_chunks: { title: "", url: "", tags: {}, weight: 1, created_at: "now()" },
  knowledge_docs: { created_at: "now()" },
  knowledge_snippets: { source_id: null, title: "", url: "", tags: [], approved: false, fetched_at: "now()" },
  personas: { role: "", segment: "", summary: "", goals: [], pain_points: [], objections: [], products: [], tone: "", ctas: [], channels: [], created_at: "now()", reading_level: "beginner" },
  rubric_settings: { threshold: 80, max_passes: 3, updated_at: "now()" },
  // Claude app only: jobs the Claude Code worker picks up (live web research the page cannot do itself).
  research_jobs: { status: "queued", result: null, error: null, created_at: "now()", finished_at: null },
  // Claude app only: where a piece's run stands, saved at every stage so a closed tab loses one stage at most.
  run_state: { status: "running", cursor: "plan", pass: 0, note: "", error: null, steps: {}, done: [], warnings: [], calls: [], started_at: "now()", heartbeat_at: "now()", finished_at: null },
  user_feedback: { asset_class: "", agent_id: "", criterion_id: "", rating: null, verdict: "", note: "", created_at: "now()", processed_at: null },
};

/** Tables whose natural key is not `id`; upserts match on these and the key becomes the document id. */
export const ON_CONFLICT: Record<string, string> = { rubric_settings: "asset_class", run_state: "item_id" };
export const KEY_FIELD: Record<string, string> = { rubric_settings: "asset_class", run_state: "item_id" };

export const TABLES = Object.keys(TABLE_DEFAULTS);
