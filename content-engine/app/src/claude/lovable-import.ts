// One-click migration of everything stored in the Lovable app's database into this Claude app.
// Runs in the page on the signed-in person's own Lovable connector (read-only SELECTs), and writes
// each row into the app database with its original id, so links between items, passes, visuals,
// feedback and learnings survive. Large rows are read in slices, so nothing is truncated.
import { need } from "./runtime";
import { from } from "./supabase-shim";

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
export interface ImportReport { tables: Record<string, { source: number; imported: number; failed: number }>; errors: string[]; visualsNeedingRender: number }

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

export async function importFromLovable(onProgress: (p: ImportProgress) => void = () => {}, only?: ImportTable[]): Promise<ImportReport> {
  const report: ImportReport = { tables: {}, errors: [], visualsNeedingRender: 0 };
  for (const table of only ?? IMPORT_TABLES) {
    const key = KEY[table] ?? "id";
    const stat = { source: 0, imported: 0, failed: 0 };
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
      const write = async (row: Record<string, unknown>) => {
        const { error } = await from(table).upsert(row as never, { onConflict: key });
        if (error) { stat.failed++; report.errors.push(`${table} ${String(row[key])}: ${error.message}`); } else stat.imported++;
        onProgress({ table, done: stat.imported + stat.failed, total: stat.source, message: `Imported ${stat.imported} of ${stat.source} ${table.replace(/_/g, " ")}` });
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
