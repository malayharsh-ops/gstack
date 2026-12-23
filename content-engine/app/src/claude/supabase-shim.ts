// A Supabase-shaped client over the Claude app database, so the ported Lovable code runs unchanged.
// Each table is a collection; each row is a document keyed by its id. Filters, ordering, ranges and
// counts run in the browser over the table snapshot (tables here hold hundreds of rows, not millions).
// Rows larger than the store's 256 KiB document cap have their big fields split into chunk documents.
import { need } from "./runtime";
import { TABLE_DEFAULTS, ON_CONFLICT, KEY_FIELD } from "./schema-defaults";

type Row = Record<string, any>;
type Result<T = any> = { data: T; error: { message: string; code?: string } | null; count?: number | null };

const CHUNK = 180_000; // characters per chunk document, well under the 256 KiB cap after JSON escaping
const ROW_LIMIT = 200_000;
const CHUNKS = "_chunks";

const uuid = () => (crypto as Crypto).randomUUID();
const now = () => new Date().toISOString();

// ---------- storage of one row ----------
async function db() { return need<any>("db"); }

function split(row: Row): { main: Row; parts: Record<string, string[]> } {
  if (JSON.stringify(row).length <= ROW_LIMIT) return { main: row, parts: {} };
  const main: Row = { ...row };
  const parts: Record<string, string[]> = {};
  const big = Object.keys(row).filter((k) => row[k] != null && JSON.stringify(row[k]).length > 4000)
    .sort((a, b) => JSON.stringify(row[b]).length - JSON.stringify(row[a]).length);
  for (const k of big) {
    if (JSON.stringify(main).length <= ROW_LIMIT) break;
    const s = JSON.stringify(row[k]);
    parts[k] = [];
    for (let i = 0; i < s.length; i += CHUNK) parts[k].push(s.slice(i, i + CHUNK));
    main[k] = null;
  }
  main.__chunked = Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, v.length]));
  return { main, parts };
}

const chunkId = (table: string, id: string, field: string, n: number) => `${table}.${id}.${field}.${n}`.replace(/[^A-Za-z0-9_.~:@+-]/g, "_");

async function writeRow(table: string, row: Row, previous?: Row) {
  const d = await db();
  const { main, parts } = split(row);
  for (const [field, chunks] of Object.entries(parts))
    for (let i = 0; i < chunks.length; i++) await d.collection(CHUNKS).doc(chunkId(table, row.id, field, i)).set({ table, row: row.id, field, n: i, s: chunks[i] });
  // Remove chunk documents the previous version used and this one does not.
  const old = (previous?.__chunked ?? {}) as Record<string, number>;
  for (const [field, n] of Object.entries(old)) for (let i = parts[field]?.length ?? 0; i < n; i++) await d.collection(CHUNKS).doc(chunkId(table, row.id, field, i)).delete();
  if (!Object.keys(parts).length) delete main.__chunked;
  await d.collection(table).doc(String(row.id)).set(main);
}

async function inflate(table: string, row: Row): Promise<Row> {
  const spec = row.__chunked as Record<string, number> | undefined;
  if (!spec) return row;
  const d = await db();
  const out: Row = { ...row };
  for (const [field, n] of Object.entries(spec)) {
    let s = "";
    for (let i = 0; i < n; i++) { const snap = await d.collection(CHUNKS).doc(chunkId(table, row.id, field, i)).get(); s += snap.exists ? (snap.data() as Row).s : ""; }
    try { out[field] = JSON.parse(s); } catch { out[field] = null; }
  }
  delete out.__chunked;
  return out;
}

// ---------- table cache: one live subscription per table ----------
const tables = new Map<string, { rows: Map<string, Row>; ready: Promise<void>; full: Map<string, Row> }>();
const listeners = new Set<() => void>();
export const onDataChange = (fn: () => void) => { listeners.add(fn); return () => listeners.delete(fn); };

async function table(name: string) {
  let t = tables.get(name);
  if (!t) {
    const rows = new Map<string, Row>();
    const full = new Map<string, Row>();
    const ready = (async () => {
      const d = await db();
      await new Promise<void>((resolve) => {
        let done = false;
        const timer = setTimeout(() => { if (!done) { done = true; resolve(); } }, 10000);
        d.collection(name).onSnapshot((snap: any) => {
          for (const ch of snap.docChanges()) {
            if (ch.type === "removed") { rows.delete(ch.doc.id); full.delete(ch.doc.id); }
            else { rows.set(ch.doc.id, { ...(ch.doc.data() as Row) }); full.delete(ch.doc.id); }
          }
          listeners.forEach((l) => l());
          if (!done && !snap.metadata.fromCache) { done = true; clearTimeout(timer); resolve(); }
        }, () => { if (!done) { done = true; clearTimeout(timer); resolve(); } });
      });
    })();
    t = { rows, ready, full };
    tables.set(name, t);
  }
  await t.ready;
  return t;
}

async function allRows(name: string): Promise<Row[]> {
  const t = await table(name);
  const out: Row[] = [];
  for (const [id, r] of t.rows) {
    if (!r.__chunked) { out.push(r); continue; }
    if (!t.full.has(id)) t.full.set(id, await inflate(name, r));
    out.push(t.full.get(id)!);
  }
  return out;
}

// ---------- query builder ----------
type Filter = (r: Row) => boolean;
const cmp = (a: any, b: any) => (a === b ? 0 : a == null ? 1 : b == null ? -1 : a < b ? -1 : 1);
const likeRe = (p: string, flags = "") => new RegExp(`^${p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*").replace(/_/g, ".")}$`, flags);

function pick(r: Row, cols: string) {
  if (!cols || cols.trim() === "*") return r;
  const out: Row = {};
  for (const c of cols.split(",").map((s) => s.trim()).filter(Boolean)) {
    const [name = c, alias = c] = c.includes(":") ? [c.split(":")[1], c.split(":")[0]] : [c, c];
    out[alias.trim()] = r[name.trim()];
  }
  return out;
}

class Builder implements PromiseLike<Result> {
  private filters: Filter[] = [];
  private orders: { col: string; asc: boolean }[] = [];
  private lim?: number;
  private from_ = 0;
  private to_?: number;
  private mode: "select" | "insert" | "update" | "delete" | "upsert" = "select";
  private cols = "*";
  private returning = false;
  private one: "single" | "maybe" | null = null;
  private payload: Row | Row[] | null = null;
  private countOpt = false;
  private head = false;
  private conflict = "id";
  constructor(private name: string) {}

  select(cols = "*", opts?: { count?: string; head?: boolean }) {
    if (this.mode === "select") this.cols = cols; else { this.returning = true; this.cols = cols; }
    if (opts?.count) this.countOpt = true;
    if (opts?.head) this.head = true;
    return this;
  }
  insert(rows: Row | Row[]) { this.mode = "insert"; this.payload = rows; return this; }
  upsert(rows: Row | Row[], opts?: { onConflict?: string }) { this.mode = "upsert"; this.payload = rows; this.conflict = opts?.onConflict ?? ON_CONFLICT[this.name] ?? "id"; return this; }
  update(patch: Row) { this.mode = "update"; this.payload = patch; return this; }
  delete() { this.mode = "delete"; return this; }

  eq(c: string, v: any) { this.filters.push((r) => r[c] === v || (v != null && r[c] != null && String(r[c]) === String(v))); return this; }
  neq(c: string, v: any) { this.filters.push((r) => r[c] !== v); return this; }
  gt(c: string, v: any) { this.filters.push((r) => cmp(r[c], v) > 0); return this; }
  gte(c: string, v: any) { this.filters.push((r) => cmp(r[c], v) >= 0); return this; }
  lt(c: string, v: any) { this.filters.push((r) => cmp(r[c], v) < 0); return this; }
  lte(c: string, v: any) { this.filters.push((r) => cmp(r[c], v) <= 0); return this; }
  in(c: string, vs: any[]) { const s = new Set(vs.map(String)); this.filters.push((r) => r[c] != null && s.has(String(r[c]))); return this; }
  is(c: string, v: any) { this.filters.push((r) => (v === null ? r[c] == null : r[c] === v)); return this; }
  not(c: string, op: string, v: any) {
    if (op === "is") this.filters.push((r) => (v === null ? r[c] != null : r[c] !== v));
    else if (op === "in") { const s = new Set(String(v).replace(/^\(|\)$/g, "").split(",").map((x) => x.trim().replace(/^"|"$/g, ""))); this.filters.push((r) => !s.has(String(r[c]))); }
    else if (op === "eq") this.filters.push((r) => r[c] !== v);
    return this;
  }
  like(c: string, p: string) { const re = likeRe(p); this.filters.push((r) => re.test(String(r[c] ?? ""))); return this; }
  ilike(c: string, p: string) { const re = likeRe(p, "i"); this.filters.push((r) => re.test(String(r[c] ?? ""))); return this; }
  contains(c: string, v: any) { const want = Array.isArray(v) ? v : [v]; this.filters.push((r) => Array.isArray(r[c]) && want.every((x) => r[c].includes(x))); return this; }
  overlaps(c: string, v: any[]) { this.filters.push((r) => Array.isArray(r[c]) && v.some((x) => r[c].includes(x))); return this; }
  match(o: Row) { for (const [k, v] of Object.entries(o)) this.eq(k, v); return this; }
  order(col: string, opts?: { ascending?: boolean }) { this.orders.push({ col, asc: opts?.ascending !== false }); return this; }
  limit(n: number) { this.lim = n; return this; }
  range(a: number, b: number) { this.from_ = a; this.to_ = b; return this; }
  single() { this.one = "single"; return this; }
  maybeSingle() { this.one = "maybe"; return this; }
  abortSignal() { return this; }

  then<A = Result, B = never>(ok?: ((v: Result) => A | PromiseLike<A>) | null, err?: ((e: any) => B | PromiseLike<B>) | null): PromiseLike<A | B> {
    return this.run().then(ok, err);
  }

  private matches(r: Row) { return this.filters.every((f) => f(r)); }

  private async run(): Promise<Result> {
    try {
      if (this.mode === "select") return this.shape(await this.selectRows());
      if (this.mode === "insert" || this.mode === "upsert") return this.shape(await this.write());
      if (this.mode === "update") return this.shape(await this.patch());
      return this.shape(await this.remove());
    } catch (e) {
      return { data: null, error: { message: (e as Error)?.message ?? String(e), code: (e as any)?.code } };
    }
  }

  private async selectRows() {
    let rows = (await allRows(this.name)).filter((r) => this.matches(r));
    for (const o of [...this.orders].reverse()) rows = [...rows].sort((a, b) => (o.asc ? 1 : -1) * cmp(a[o.col], b[o.col]));
    if (!this.orders.length) rows = [...rows].sort((a, b) => cmp(a.created_at, b.created_at));
    const total = rows.length;
    if (this.to_ !== undefined) rows = rows.slice(this.from_, this.to_ + 1);
    if (this.lim !== undefined) rows = rows.slice(0, this.lim);
    return { rows, total };
  }

  private async write() {
    const input = (Array.isArray(this.payload) ? this.payload : [this.payload]) as Row[];
    const t = await table(this.name);
    const existing = this.mode === "upsert" ? await allRows(this.name) : [];
    const keys = this.conflict.split(",").map((s) => s.trim());
    const out: Row[] = [];
    for (const raw of input) {
      const prior = this.mode === "upsert" ? existing.find((r) => keys.every((k) => raw[k] !== undefined && String(r[k]) === String(raw[k]))) : undefined;
      const row: Row = prior ? { ...prior, ...raw, id: prior.id } : { ...defaults(this.name), ...raw };
      const natural = KEY_FIELD[this.name];
      if (!row.id) row.id = natural && row[natural] != null ? String(row[natural]) : uuid();
      if ("updated_at" in row && prior) row.updated_at = raw.updated_at ?? now();
      await writeRow(this.name, row, prior ? t.rows.get(String(prior.id)) : undefined);
      t.rows.set(String(row.id), row); t.full.set(String(row.id), row);
      out.push(row);
    }
    listeners.forEach((l) => l());
    return { rows: out, total: out.length };
  }

  private async patch() {
    const t = await table(this.name);
    const hits = (await allRows(this.name)).filter((r) => this.matches(r));
    const out: Row[] = [];
    for (const r of hits) {
      const row = { ...r, ...(this.payload as Row) };
      await writeRow(this.name, row, t.rows.get(String(r.id)));
      t.rows.set(String(row.id), row); t.full.set(String(row.id), row);
      out.push(row);
    }
    listeners.forEach((l) => l());
    return { rows: out, total: out.length };
  }

  private async remove() {
    const d = await db();
    const t = await table(this.name);
    const hits = (await allRows(this.name)).filter((r) => this.matches(r));
    for (const r of hits) {
      await d.collection(this.name).doc(String(r.id)).delete();
      const spec = (t.rows.get(String(r.id))?.__chunked ?? {}) as Record<string, number>;
      for (const [f, n] of Object.entries(spec)) for (let i = 0; i < n; i++) await d.collection(CHUNKS).doc(chunkId(this.name, r.id, f, i)).delete();
      t.rows.delete(String(r.id)); t.full.delete(String(r.id));
    }
    listeners.forEach((l) => l());
    return { rows: hits, total: hits.length };
  }

  private shape({ rows, total }: { rows: Row[]; total: number }): Result {
    const count = this.countOpt ? total : null;
    if (this.mode !== "select" && !this.returning) return { data: null, error: null, count };
    if (this.head) return { data: null, error: null, count };
    const data = rows.map((r) => pick(r, this.cols));
    if (this.one === "single") return data.length === 1 ? { data: data[0], error: null, count } : { data: null, error: { message: data.length ? "More than one row returned" : "No rows returned", code: "PGRST116" }, count };
    if (this.one === "maybe") return { data: data[0] ?? null, error: null, count };
    return { data, error: null, count };
  }
}

function defaults(name: string): Row {
  const d = TABLE_DEFAULTS[name] ?? {};
  const out: Row = {};
  for (const [k, v] of Object.entries(d)) out[k] = v === "now()" ? now() : v === "uuid()" ? uuid() : structuredClone(v);
  return out;
}

// ---------- RPCs the Lovable code calls ----------
type Rpc = (args: Row) => Promise<Result>;
const rpcs: Record<string, Rpc> = {
  // Atomic jsonb merge in Postgres; here a read-merge-write on one document (writes to one row are serialized below).
  merge_item_outputs: async ({ _id, _outputs, _scorecards }) => {
    return serial(`content_items/${_id}`, async () => {
      const { data: item, error } = await from("content_items").select("*").eq("id", _id).single();
      if (error || !item) return { data: null, error: error ?? { message: "Content item not found" } };
      const res = await from("content_items").update({ outputs: { ...(item.outputs ?? {}), ..._outputs }, scorecards: { ...(item.scorecards ?? {}), ..._scorecards }, updated_at: now() }).eq("id", _id);
      return { data: null, error: res.error };
    });
  },
  match_kb: async ({ query_text, match_count, types }) => {
    const { searchChunks } = await import("./kb-local");
    return { data: await searchChunks(String(query_text ?? ""), Number(match_count ?? 10), types as string[] | undefined), error: null };
  },
};
export const registerRpc = (name: string, fn: Rpc) => { rpcs[name] = fn; };

const locks = new Map<string, Promise<unknown>>();
function serial<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = locks.get(key) ?? Promise.resolve();
  const next = prev.then(fn, fn);
  locks.set(key, next.catch(() => undefined));
  return next;
}

// ---------- storage (images) on Claude app assets ----------
const storage = {
  from: (_bucket: string) => ({
    async upload(path: string, bytes: Blob | ArrayBuffer | Uint8Array, opts?: { contentType?: string }) {
      try {
        const assets = await need<any>("assets");
        const blob = bytes instanceof Blob ? bytes : new Blob([bytes as BlobPart], { type: opts?.contentType ?? "image/png" });
        const a = await assets.upload(blob);
        await from("storage_objects").upsert({ id: path.replace(/[^A-Za-z0-9_.~:@+-]/g, "_"), path, asset_id: a.id, url: a.url, created_at: now() });
        return { data: { path }, error: null };
      } catch (e) { return { data: null, error: { message: (e as Error).message } }; }
    },
    async remove(paths: string[]) {
      const assets = await need<any>("assets").catch(() => null);
      for (const p of paths) {
        const { data } = await from("storage_objects").select("*").eq("path", p).maybeSingle();
        if (data?.asset_id && assets) await assets.delete(data.asset_id).catch(() => undefined);
        if (data) await from("storage_objects").delete().eq("id", data.id);
      }
      return { data: null, error: null };
    },
    async createSignedUrls(paths: string[], _ttl: number) {
      const { data } = await from("storage_objects").select("*").in("path", paths);
      return { data: paths.map((p) => { const o = (data ?? []).find((x: Row) => x.path === p); return { path: p, signedUrl: o ? `/_blob/${o.asset_id}` : null, error: o ? null : "not found" }; }), error: null };
    },
    async createSignedUrl(path: string, ttl: number) {
      const { data } = await this.createSignedUrls([path], ttl);
      return { data: data[0]?.signedUrl ? { signedUrl: data[0].signedUrl } : null, error: data[0]?.signedUrl ? null : { message: "not found" } };
    },
    getPublicUrl(path: string) { return { data: { publicUrl: path } }; },
  }),
};

export function from(name: string) { return new Builder(name); }

export const supabase = {
  from,
  rpc: async (name: string, args: Row = {}) => (rpcs[name] ? rpcs[name](args) : { data: null, error: { message: `Unknown function ${name}` } }),
  storage,
  auth: {
    getSession: async () => ({ data: { session: null }, error: null }),
    getUser: async () => ({ data: { user: null }, error: null }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
  },
  channel: () => ({ on() { return this; }, subscribe() { return this; } }),
  removeChannel: () => undefined,
};
export const supabaseAdmin = supabase;
export default supabase;
