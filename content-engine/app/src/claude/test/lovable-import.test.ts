import { beforeAll, beforeEach, describe, expect, test } from "vitest";
import competitors from "../../../../config/competitors.json";
import { installFakeRuntime } from "./fake-runtime";

// A name the firewall blocks, read from the list itself so no provider is written here.
const BLOCKED = (competitors as unknown as { organizations: { name: string }[] }).organizations[0]!.name;

// A stand-in for the other app's database, answering the three kinds of read the import makes.
type Row = Record<string, unknown>;
let lovable: Record<string, Row[]> = {};
const reads: string[] = [];
const mcp = {
  callTool: async (_server: string, _tool: string, args: { sql: string }) => {
    const sql = args.sql;
    reads.push(sql);
    const table = /from (\w+) t/.exec(sql)![1]!;
    const key = table === "rubric_settings" ? "asset_class" : "id";
    const rows = lovable[table] ?? [];
    if (sql.includes(" as k,")) return { rows: rows.map((r) => ({ k: String(r[key]), n: JSON.stringify(r).length })) };
    if (sql.includes(" as j ")) {
      const ids = [...sql.slice(sql.indexOf(" in (")).matchAll(/'((?:[^']|'')*)'/g)].map((m) => m[1]!.replace(/''/g, "'"));
      return { rows: rows.filter((r) => ids.includes(String(r[key]))).map((r) => ({ j: JSON.stringify(r) })) };
    }
    throw new Error(`unexpected read: ${sql.slice(0, 80)}`);
  },
};

const rt = installFakeRuntime({ mcp });
let imp: typeof import("../lovable-import");
beforeAll(async () => { imp = await import("../lovable-import"); });

// What a new app holds: one persona, one approved rule with its library chunk, built-in documents, one research brief.
const HERE: Record<string, Row[]> = {
  personas: [{ id: "here-p1", name: "SOC analyst" }],
  agent_learnings: [{ id: "here-r1", agent_id: "writer", asset_class: "blog:seo", rule: "Lead with the reader's problem.", status: "approved" }],
  kb_chunks: [
    { id: "here-c1", source_type: "doc", source_id: "style", hash: "h-doc", title: "Guide", content: "Built-in guide." },
    { id: "here-c2", source_type: "rule", source_id: "here-r1", hash: "h-rule", title: "Rule for writer", content: "Lead with the reader's problem." },
    { id: "here-c3", source_type: "research", source_id: "brief-1", hash: "h-brief-1", title: "Brief one", url: "https://example.org/one", content: "A brief." },
  ],
};
const THERE: Record<string, Row[]> = {
  personas: [
    { id: "lov-p1", name: "  SOC  Analyst " },
    { id: "lov-p2", name: "CISO" },
  ],
  authority_sources: [
    { id: "lov-a1", name: "A standards body", url: "https://example.org/", category: "Cybersecurity" },
    { id: "lov-a2", name: `${BLOCKED} reading room`, url: "https://example.com/", category: "Cybersecurity" },
  ],
  knowledge_docs: [{ id: "lov-d1", title: "Product sheet", content: "Facts." }],
  knowledge_snippets: [
    { id: "lov-s1", source_id: "lov-a1", title: "An update", summary: "What changed.", url: "https://example.org/update", approved: true },
    { id: "lov-s2", source_id: "lov-a2", title: "A course page", summary: `${BLOCKED} now offers a course.`, url: "https://example.com/course", approved: true },
  ],
  rubric_settings: [{ asset_class: "blog:seo", weights: { depth: 2 } }],
  content_items: [
    { id: "lov-i1", title: "A past piece", persona_id: "lov-p1", status: "approved", body: "Text." },
    { id: "lov-i2", title: "Another past piece", persona_id: "lov-p2", status: "approved", body: "Text." },
  ],
  content_passes: [{ id: "lov-pass1", item_id: "lov-i1", pass_no: 1 }],
  content_visuals: [{ id: "lov-v1", item_id: "lov-i1", kind: "banner" }],
  user_feedback: [{ id: "lov-f1", item_id: "lov-i1", note: "Shorter intro." }],
  agent_learnings: [
    { id: "lov-r1", agent_id: "writer", asset_class: "blog:seo", rule: "lead with the  reader's problem.", status: "approved" },
    { id: "lov-r2", agent_id: "writer", asset_class: "", rule: "Name the control before the tool.", status: "proposed", persona_id: "lov-p1" },
  ],
  kb_chunks: [
    { id: "lov-c1", source_type: "doc", source_id: "old-doc", hash: "x-doc", title: "Old copy of a guide", content: "Built-in guide, cut differently." },
    { id: "lov-c2", source_type: "rule", source_id: "lov-r1", hash: "x-rule-1", title: "Rule for writer", content: "lead with the reader's problem." },
    { id: "lov-c3", source_type: "rule", source_id: "lov-r2", hash: "x-rule-2", title: "Rule for writer", content: "Name the control before the tool." },
    { id: "lov-c4", source_type: "research", source_id: "other-id", hash: "h-brief-1", title: "Brief one", url: "https://example.org/one", content: "A brief." },
    { id: "lov-c5", source_type: "research", source_id: "brief-1", hash: "x-brief-1", title: "Brief one, older text", url: "https://example.org/one", content: "An older brief." },
    { id: "lov-c6", source_type: "research", source_id: "brief-2", hash: "x-brief-2", title: "Brief two", url: "https://example.org/two", content: "A second brief." },
    { id: "lov-c7", source_type: "research", source_id: "brief-3", hash: "x-brief-3", title: "A provider's report", url: "https://example.com/report", content: `${BLOCKED} published a report.` },
    { id: "lov-c8", source_type: "content", source_id: "lov-i1", hash: "x-content", title: "A past piece", content: "Text.", tags: { persona_id: "lov-p1", example: true } },
  ],
};

async function fill(tables: Record<string, Row[]>) {
  const db = await (window as any).claude.use("db");
  for (const [table, rows] of Object.entries(tables)) for (const r of rows) await db.collection(table).doc(String(r["id"])).set(structuredClone(r));
}
// Emptied through the database, not from the maps behind it, so the app's own copy of each table hears of it.
async function wipe() {
  const db = await (window as any).claude.use("db");
  for (const [table, m] of [...rt.store]) for (const id of [...m.keys()]) await db.collection(table).doc(id).delete();
}
/** Everything stored, without the time a row was last touched. */
const stored = () => JSON.stringify([...rt.store].map(([t, m]) => [t, [...m].map(([id, row]) => [id, { ...row, updated_at: "" }])]));
const ids = (table: string) => [...rt.col(table).keys()].sort();
const sizes = () => Object.fromEntries([...rt.store].map(([t, m]) => [t, m.size]));

beforeEach(async () => {
  await wipe();
  reads.length = 0;
  lovable = structuredClone(THERE);
  await fill(HERE);
});

describe("importing from the earlier app into an app that already has its starting data", () => {
  test("rows the app already holds stay as they are, and nothing is written twice", async () => {
    const r = await imp.importFromLovable();
    expect(r.errors).toEqual([]);
    // The persona with the same name is not added again; the new one is.
    expect(ids("personas")).toEqual(["here-p1", "lov-p2"]);
    expect(r.tables["personas"]).toEqual({ source: 2, imported: 1, failed: 0, here: 1, leftOut: 0 });
    // The rule the app already holds is not added again; the proposed one is.
    expect(ids("agent_learnings")).toEqual(["here-r1", "lov-r2"]);
    expect(r.tables["agent_learnings"]).toEqual({ source: 2, imported: 1, failed: 0, here: 1, leftOut: 0 });
    // Library: no second copy of a built-in document, of the rule held here, or of a brief held here by text or by source.
    expect(ids("kb_chunks")).toEqual(["here-c1", "here-c2", "here-c3", "lov-c3", "lov-c6", "lov-c8"]);
    expect(r.tables["kb_chunks"]).toEqual({ source: 8, imported: 3, failed: 0, here: 4, leftOut: 1 });
    expect(rt.col("kb_chunks").get("here-c3")!["content"]).toBe("A brief.");
  });

  test("what pointed at a persona that was already here now points at the one here", async () => {
    await imp.importFromLovable();
    expect(rt.col("content_items").get("lov-i1")!["persona_id"]).toBe("here-p1");
    expect(rt.col("content_items").get("lov-i2")!["persona_id"]).toBe("lov-p2");
    expect(rt.col("agent_learnings").get("lov-r2")!["persona_id"]).toBe("here-p1");
    expect(rt.col("kb_chunks").get("lov-c8")!["tags"]).toEqual({ persona_id: "here-p1", example: true });
  });

  test("sources from or about another training or certification provider are left out", async () => {
    const r = await imp.importFromLovable();
    expect(ids("authority_sources")).toEqual(["lov-a1"]);
    expect(ids("knowledge_snippets")).toEqual(["lov-s1"]);
    expect(r.tables["authority_sources"]!.leftOut).toBe(1);
    expect(r.tables["knowledge_snippets"]!.leftOut).toBe(1);
    expect(rt.col("kb_chunks").has("lov-c7")).toBe(false);
    expect(stored()).not.toContain(BLOCKED);
  });

  test("everything else comes across with its own id", async () => {
    const r = await imp.importFromLovable();
    for (const [table, id] of [["knowledge_docs", "lov-d1"], ["content_passes", "lov-pass1"], ["content_visuals", "lov-v1"], ["user_feedback", "lov-f1"], ["rubric_settings", "blog:seo"]] as const) {
      expect(rt.col(table).has(id), table).toBe(true);
    }
    expect(r.visualsNeedingRender).toBe(1);
    for (const t of imp.IMPORT_TABLES) expect(r.tables[t]!.failed, t).toBe(0);
  });

  test("a second import adds nothing", async () => {
    await imp.importFromLovable();
    const before = sizes();
    const snapshot = stored();
    const again = await imp.importFromLovable();
    expect(sizes()).toEqual(before);
    expect(stored()).toBe(snapshot);
    expect(again.errors).toEqual([]);
    expect(again.tables["personas"]).toEqual({ source: 2, imported: 1, failed: 0, here: 1, leftOut: 0 });
    expect(again.tables["kb_chunks"]).toEqual({ source: 8, imported: 3, failed: 0, here: 4, leftOut: 1 });
  });

  test("it only reads from the other app", async () => {
    await imp.importFromLovable();
    expect(reads.length).toBeGreaterThan(0);
    for (const sql of reads) expect(sql.trimStart().toLowerCase().startsWith("select")).toBe(true);
  });

  test("an app with no starting data takes every row that passes the firewall", async () => {
    await wipe();
    const r = await imp.importFromLovable();
    expect(ids("personas")).toEqual(["lov-p1", "lov-p2"]);
    expect(ids("agent_learnings")).toEqual(["lov-r1", "lov-r2"]);
    expect(ids("kb_chunks")).toEqual(["lov-c1", "lov-c2", "lov-c3", "lov-c4", "lov-c5", "lov-c6", "lov-c8"]);
    expect(r.tables["kb_chunks"]!.leftOut).toBe(1);
    expect(rt.col("content_items").get("lov-i1")!["persona_id"]).toBe("lov-p1");
  });
});
