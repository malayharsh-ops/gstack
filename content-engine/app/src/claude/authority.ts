// The standing authority list: bodies and frameworks a piece may name for what they are and cover, never
// for figures. The list shipped with the app is always on. Rows a team adds on the Knowledge Base page, or
// brings across with the import, join it. There is one entry per web address, whichever side it came from.
import authority from "../../../knowledge/authority-sources.json";

export interface Authority { name: string; url: string; category: string; use_for?: string | undefined }
export const BUILT_IN: Authority[] = (authority as { sources: Authority[] }).sources;

/** One site is one address, written with or without www, a trailing slash or capital letters. */
export const siteKey = (url: string) => String(url ?? "").trim().toLowerCase().replace(/^https?:\/\/(www\.)?/, "").replace(/[/?#]+$/, "");

/** What a run may name: a team's row wins and keeps the built-in note on what the source is used for. */
export function standingSources(rows: Authority[]): Authority[] {
  const out = new Map<string, Authority>();
  for (const r of rows) { const k = siteKey(r.url); if (k && !out.has(k)) out.set(k, r); }
  for (const b of BUILT_IN) { const k = siteKey(b.url); const row = out.get(k); out.set(k, row ? { ...row, use_for: row.use_for ?? b.use_for } : b); }
  return [...out.values()];
}

type Listed<T> = T & { use_for?: string | undefined; builtIn?: boolean };
/** The same list for the Knowledge Base page: the team's rows as stored, then every built-in source no row covers. */
export function withBuiltIn<T extends { id: string; name: string; url: string; category: string }>(rows: T[]): Listed<T>[] {
  const built = new Map(BUILT_IN.map((b) => [siteKey(b.url), b]));
  const seen = new Set<string>();
  const out: Listed<T>[] = [];
  for (const r of rows) { const k = siteKey(r.url); if (seen.has(k)) continue; seen.add(k); out.push({ ...r, use_for: built.get(k)?.use_for }); }
  for (const [k, b] of built) if (!seen.has(k)) out.push({ ...b, id: `built-in:${k}`, last_refreshed: null, created_at: "", builtIn: true } as unknown as Listed<T>);
  return out.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
}
