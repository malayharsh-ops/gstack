// Library search without embeddings: BM25 over kb_chunks in the app database. Replaces the pgvector
// `match_kb` RPC. Exact terms (certification codes, CVE ids, control numbers) rank well under BM25,
// which suits this library better than embeddings did.
import { from } from "./supabase-shim";

type Chunk = { id: string; source_type: string; source_id: string; title: string; url: string; content: string; tags: unknown; weight: number; created_at: string };

const STOP = new Set("a an and are as at be by for from has have how in is it its of on or that the this to was what when where which who why will with your you".split(" "));
export const tokens = (s: string) => s.toLowerCase().replace(/[^a-z0-9|+#.-]+/g, " ").split(" ").map((t) => t.replace(/^[.-]+|[.-]+$/g, "")).filter((t) => t.length > 1 && !STOP.has(t));

let cache: { at: number; docs: { c: Chunk; tf: Map<string, number>; len: number }[]; df: Map<string, number>; avg: number } | null = null;

async function index() {
  if (cache && Date.now() - cache.at < 60_000) return cache;
  const { data } = await from("kb_chunks").select("*");
  const docs = ((data ?? []) as Chunk[]).map((c) => {
    const t = tokens(`${c.title} ${c.title} ${c.content}`);
    const tf = new Map<string, number>();
    for (const w of t) tf.set(w, (tf.get(w) ?? 0) + 1);
    return { c, tf, len: t.length };
  });
  const df = new Map<string, number>();
  for (const d of docs) for (const w of d.tf.keys()) df.set(w, (df.get(w) ?? 0) + 1);
  cache = { at: Date.now(), docs, df, avg: docs.reduce((a, d) => a + d.len, 0) / Math.max(1, docs.length) };
  return cache;
}
export const invalidateKb = () => { cache = null; };

export async function searchChunks(query: string, k = 10, types?: string[]) {
  const { docs, df, avg } = await index();
  const q = [...new Set(tokens(query))];
  const N = docs.length || 1;
  const scored = docs
    .filter((d) => !types?.length || types.includes(d.c.source_type))
    .map((d) => {
      let s = 0;
      for (const w of q) {
        const f = d.tf.get(w);
        if (!f) continue;
        const idf = Math.log(1 + (N - (df.get(w) ?? 0) + 0.5) / ((df.get(w) ?? 0) + 0.5));
        s += idf * ((f * 2.2) / (f + 1.2 * (0.25 + 0.75 * (d.len / avg))));
      }
      return { d, s: s * (d.c.weight || 1) };
    })
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, k);
  return scored.map(({ d, s }) => ({ ...d.c, similarity: s }));
}
