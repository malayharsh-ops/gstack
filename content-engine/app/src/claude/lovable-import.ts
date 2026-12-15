// One-click migration of everything stored in the Lovable app's database into this Claude app.
// Runs in the page on the signed-in person's own Lovable connector (read-only SELECTs), and writes
// each row into the app database with its original id, so links between items, passes, visuals,
// feedback and learnings survive. Large rows are read in slices, so nothing is truncated.
// A new app is loaded with starting data (personas, approved rules, the knowledge library) under ids of
// its own, so a row is also matched by what it says: one the app already holds is left as it is, and
// anything that pointed at the incoming copy is pointed at the one already here.
import { need } from "./runtime";
import { from } from "./supabase-shim";
import { mentionsCompetitor } from "./research-core";

export const LOVABLE_PROJECT_ID = "5f2b4bf1-18c0-41d5-9722-4d00b4d428ae";
const SLICE = 120_000; // characters per read, well under connector response limits
const BATCH_CHARS = 150_000;

/** Parents before children so references resolve as rows land. */
export const IMPORT_TABLES = [
  "personas", "authority_sources", "knowledge_docs", "knowledge_snippets", "rubric_settings", "agent_configs",
  "content_items", "content_passes", "content_visuals", "calendar_entries", "chat_messages",
  "user_feedback", "agent_learnings", "kb_chunks",
] as const;
export type ImportTable = (typeof IMPORT_TABLES)[number];
const KEY: Partial<Record<ImportTable, string>> = { rubric_settings: "asset_class" };
// Pieces that never finished generating are left behind, with their partial passes and visuals.
const UNFINISHED = `select id from content_items where status = 'generating'`;
const WHERE: Partial<Record<ImportTable, string>> = {
  content_items: `where t.status <> 'generating'`,
  content_passes: `where t.item_id not in (${UNFINISHED})`,
  content_visuals: `where t.item_id not in (${UNFINISHED})`,
};

export interface ImportProgress { table: string; done: number; total: number; message: string }
/** Per table: rows in Lovable, rows written, rows that failed, rows the app already held, and rows left out by the competitor firewall. */
export interface TableReport { source: number; imported: number; failed: number; here: number; leftOut: number }
export interface ImportReport { tables: Record<string, TableReport>; errors: string[]; visualsNeedingRender: number }

type Row = Record<string, unknown>;
const text = (v: unknown) => String(v ?? "");
const norm = (v: unknown) => text(v).trim().toLowerCase().replace(/\s+/g, " ");
const ruleKey = (r: Row) => [r["agent_id"], r["asset_class"], r["rule"]].map(norm).join("|");
/** Library kinds the app builds from the material shipped inside it. */
const BUILT_HERE = new Set(["style", "doc", "product"]);
/** Library kinds that hold one row per outside source. */
const SOURCED = new Set(["research", "archive"]);
/** Tables and library kinds that hold outside sources, where the competitor firewall applies. */
const OUTSIDE_TABLES = new Set<string>(["authority_sources", "knowledge_snippets"]);
const OUTSIDE_KINDS = new Set(["research", "archive", "snippet"]);

/** What the app holds before an import, and where incoming twins were pointed. */
export interface Held {
  ids: Record<string, Set<string>>;
  personas: Map<string, string>;
  rules: Map<string, string>;
  hashes: Set<string>;
  sources: Set<string>;
  kinds: Set<string>;
  movedPersonas: Map<string, string>;
  movedRules: Map<string, string>;
}

export async function loadHeld(): Promise<Held> {
  const read = async (table: string, cols: string) => (((await from(table).select(cols)).data ?? []) as Row[]);
  const [personas, rules, chunks] = await Promise.all([read("personas", "id,name"), read("agent_learnings", "id,agent_id,asset_class,rule"), read("kb_chunks", "id,hash,source_type,source_id")]);
  return {
    ids: { personas: new Set(personas.map((r) => text(r["id"]))), agent_learnings: new Set(rules.map((r) => text(r["id"]))), kb_chunks: new Set(chunks.map((r) => text(r["id"]))) },
    personas: new Map(personas.map((r) => [norm(r["name"]), text(r["id"])])),
    rules: new Map(rules.map((r) => [ruleKey(r), text(r["id"])])),
    hashes: new Set(chunks.map((r) => text(r["hash"])).filter(Boolean)),
    sources: new Set(chunks.filter((r) => SOURCED.has(text(r["source_type"]))).map((r) => `${text(r["source_type"])}|${text(r["source_id"])}`)),
    kinds: new Set(chunks.map((r) => text(r["source_type"]))),
    movedPersonas: new Map(), movedRules: new Map(),
  };
}

/** Points a row at the persona already here when the one it named was an incoming twin. */
function repoint(row: Row, held: Held): Row {
  const persona = held.movedPersonas.get(text(row["persona_id"]));
  const tags = row["tags"] && typeof row["tags"] === "object" ? (row["tags"] as Row) : null;
  const tagged = tags ? held.movedPersonas.get(text(tags["persona_id"])) : undefined;
  if (!persona && !tagged) return row;
  return { ...row, ...(persona ? { persona_id: persona } : {}), ...(tagged ? { tags: { ...tags, persona_id: tagged } } : {}) };
}

export type Verdict = { write: Row } | { skip: "here" | "leftOut" };
/** What happens to one incoming row: written (as it is or re-pointed), or skipped because the app already
 *  holds it, or left out because it is from or about another training or certification provider. */
export function reconcile(table: string, incoming: Row, held: Held): Verdict {
  const id = text(incoming["id"]);
  const known = held.ids[table]?.has(id) ?? false; // the same row as an earlier import: updated in place
  if (table === "personas") {
    if (known) return { write: incoming };
    const twin = held.personas.get(norm(incoming["name"]));
    if (twin) { held.movedPersonas.set(id, twin); return { skip: "here" }; }
    held.personas.set(norm(incoming["name"]), id); held.ids["personas"]!.add(id);
    return { write: incoming };
  }
  if (OUTSIDE_TABLES.has(table) && mentionsCompetitor(["title", "name", "summary", "url"].map((k) => text(incoming[k])).join(" "))) return { skip: "leftOut" };
  if (table === "agent_learnings") {
    if (known) return { write: repoint(incoming, held) };
    const twin = held.rules.get(ruleKey(incoming));
    if (twin) { held.movedRules.set(id, twin); return { skip: "here" }; }
    held.rules.set(ruleKey(incoming), id); held.ids["agent_learnings"]!.add(id);
    return { write: repoint(incoming, held) };
  }
  if (table === "kb_chunks") {
    const kind = text(incoming["source_type"]);
    const source = `${kind}|${text(incoming["source_id"])}`;
    if (OUTSIDE_KINDS.has(kind) && mentionsCompetitor(["title", "content", "url"].map((k) => text(incoming[k])).join(" "))) return { skip: "leftOut" };
    if (!known) {
      if (BUILT_HERE.has(kind) && held.kinds.has(kind)) return { skip: "here" };
      if (kind === "rule" && held.movedRules.has(text(incoming["source_id"]))) return { skip: "here" };
      if (held.hashes.has(text(incoming["hash"])) || (SOURCED.has(kind) && held.sources.has(source))) return { skip: "here" };
      held.ids["kb_chunks"]!.add(id);
    }
    if (incoming["hash"]) held.hashes.add(text(incoming["hash"]));
    if (SOURCED.has(kind)) held.sources.add(source);
    return { write: repoint(incoming, held) };
  }
  return { write: repoint(incoming, held) };
}

async function sql<T = Record<string, unknown>>(query: string): Promise<T[]> {
  const mcp = await need<any>("mcp");
  const res = await mcp.callTool("Lovable", "query_database", { project_id: LOVABLE_PROJECT_ID, sql: query });
  let p: any = res?.payload ?? res;
  if (Array.isArray(p?.content)) p = p.content.map((c: any) => c.text ?? "").join("");
  if (typeof p === "string") { try { p = JSON.parse(p); } catch { throw new Error(`Lovable answered in an unexpected format: ${p.slice(0, 160)}`); } }
  if (p?.error) throw new Error(String(p.error));
  return (p?.rows ?? p ?? []) as T[];
}

const q = (s: string) => `'${s.replace(/'/g, "''")}'`;
const JSONROW = `(to_jsonb(t) - 'embedding')::text`;

async function readRow(table: string, key: string, id: string, length: number): Promise<Record<string, unknown>> {
  let text = "";
  for (let off = 1; off <= length; off += SLICE) {
    const [r] = await sql<{ part: string }>(`select substr(${JSONROW}, ${off}, ${SLICE}) as part from ${table} t where ${key} = ${q(id)}`);
    text += r?.part ?? "";
  }
  return JSON.parse(text);
}

/** Always walks every table in order: later tables are matched against what the earlier ones found here. */
export async function importFromLovable(onProgress: (p: ImportProgress) => void = () => {}): Promise<ImportReport> {
  const report: ImportReport = { tables: {}, errors: [], visualsNeedingRender: 0 };
  const held = await loadHeld();
  for (const table of IMPORT_TABLES) {
    const key = KEY[table] ?? "id";
    const stat: TableReport = { source: 0, imported: 0, failed: 0, here: 0, leftOut: 0 };
    report.tables[table] = stat;
    try {
      const index = await sql<{ k: string; n: number }>(`select ${key}::text as k, length(${JSONROW}) as n from ${table} t ${WHERE[table] ?? ""}`);
      stat.source = index.length;
      onProgress({ table, done: 0, total: index.length, message: `Reading ${index.length} ${table.replace(/_/g, " ")}` });
      // Small rows in batches, big rows in slices.
      const small = index.filter((r) => r.n <= SLICE);
      const big = index.filter((r) => r.n > SLICE);
      const batches: string[][] = [];
      let cur: string[] = [], size = 0;
      for (const r of small) { if (size + r.n > BATCH_CHARS && cur.length) { batches.push(cur); cur = []; size = 0; } cur.push(r.k); size += r.n; }
      if (cur.length) batches.push(cur);
      const write = async (incoming: Record<string, unknown>) => {
        const verdict = reconcile(table, incoming, held);
        if ("skip" in verdict) stat[verdict.skip]++;
        else {
          const { error } = await from(table).upsert(verdict.write as never, { onConflict: key });
          if (error) { stat.failed++; report.errors.push(`${table} ${String(incoming[key])}: ${error.message}`); } else stat.imported++;
        }
        onProgress({ table, done: stat.imported + stat.failed + stat.here + stat.leftOut, total: stat.source, message: `Imported ${stat.imported} of ${stat.source} ${table.replace(/_/g, " ")}` });
      };
      for (const ids of batches) {
        const rows = await sql<{ j: string }>(`select ${JSONROW} as j from ${table} t where ${key}::text in (${ids.map(q).join(",")})`);
        for (const r of rows) await write(JSON.parse(r.j));
      }
      for (const r of big) await write(await readRow(table, key, r.k, r.n));
      if (table === "content_visuals") report.visualsNeedingRender = stat.imported;
    } catch (e) {
      report.errors.push(`${table}: ${(e as Error).message}`);
    }
  }
  return report;
}
