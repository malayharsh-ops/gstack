// Research for one piece. The page cannot browse, so a long piece whose evidence is thin files a request
// in the app database. The Claude Code worker (content-engine/skills/app-worker) finds primary sources for
// that title, fetches each page, keeps only passages that appear word for word in what it fetched, and
// writes them to the library tagged with the piece. Nothing in this file calls a model.
import { from } from "../supabase-shim";
import { normUrl } from "../research-core";
import { planKeywords } from "./keywords";
import type { Contract } from "./contract";
import type { Evidence } from "./evidence";

export type JobStatus = "queued" | "running" | "done" | "failed";
export interface PieceResult { candidates?: number; fetched?: number; kept?: number; passages?: number; blocked_hosts?: string[]; skipped?: { url: string; reason: string }[]; needs?: string[] }
export interface PieceJob {
  id: string; kind: "piece"; status: JobStatus; item_id: string; title: string; content_type: string; subtype: string; product: string;
  reader: string; keywords: string[]; brief: string; needs: string[]; have: string[]; max_sources: number;
  result: PieceResult | null; error: string | null; created_at: string; started_at?: string | null; finished_at: string | null;
}
export interface Chunk { id: string; source_type: string; source_id: string; title: string; url: string; content: string; tags: unknown; weight: number; created_at: string }

/** The formats that are planned and cited. The rest are rewritten from text the person supplies. */
export const RESEARCHED_TYPES = ["blog", "resource", "adg"];
/** Fewer on-subject sources than this and a piece is written without statistics. */
export const ENOUGH_SOURCES = 2;
/** Timings are data so tests can shorten them. A worker that took a job and never reported back is given up on. */
export const researchTiming = { runningStaleMs: 45 * 60_000, arriveGraceMs: 20_000 };

const parse = <T,>(s: string | undefined, fallback: T): T => { try { return s ? (JSON.parse(s) as T) : fallback; } catch { return fallback; } };
/** One value from a row's tags, whether they were stored as an object or as text. */
export const tagOf = (tags: unknown, key: string) => typeof tags === "string" ? tags.match(new RegExp(`['"]${key}['"]:\\s*['"]([^'"]+)['"]`))?.[1] ?? "" : String((tags as Record<string, unknown> | null)?.[key] ?? "");

export type JobState = "none" | JobStatus;
/** Where a request stands, as the page shows it. */
export function jobState(j: PieceJob | null | undefined, at = Date.now()): JobState {
  if (!j) return "none";
  if (j.status === "running" && at - Date.parse(j.started_at || j.created_at) > researchTiming.runningStaleMs) return "failed";
  return j.status;
}
export const isOpen = (j: PieceJob | null | undefined, at = Date.now()) => ["queued", "running"].includes(jobState(j, at));

/** Every research request filed for a piece, newest first. */
export async function pieceJobs(itemId: string): Promise<PieceJob[]> {
  const { data } = await from("research_jobs").select("*").eq("kind", "piece").eq("item_id", itemId).order("created_at", { ascending: false });
  return (data ?? []) as PieceJob[];
}
export const latestPieceJob = async (itemId: string): Promise<PieceJob | null> => (await pieceJobs(itemId))[0] ?? null;

/** The passages the worker stored for this piece, oldest first. */
export async function pieceChunks(itemId: string): Promise<Chunk[]> {
  const { data } = await from("kb_chunks").select("*").eq("source_type", "research");
  return ((data ?? []) as Chunk[]).filter((c) => c.url && tagOf(c.tags, "piece") === itemId).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
}

/** Sources researched for the piece that the plan it was written from did not hold. */
export function unusedSources(chunks: Chunk[], evidence: Evidence | null): Chunk[] {
  const held = new Set((evidence?.sources ?? []).map((s) => normUrl(s.url)));
  const seen = new Set<string>();
  return chunks.filter((c) => { const k = normUrl(c.url); if (held.has(k) || seen.has(k)) return false; seen.add(k); return true; });
}

type Row = Record<string, unknown>;
/** Files the request for the worker. A piece has one open request at a time; asking again returns it. */
export async function requestPieceResearch(item: Row, opts: { reader?: string; needs?: string[]; have?: string[] } = {}): Promise<PieceJob> {
  const itemId = String(item["id"]);
  const open = (await pieceJobs(itemId)).find((j) => isOpen(j));
  if (open) return open;
  const outputs = (item["outputs"] ?? {}) as Record<string, string>;
  const contract = parse<Contract | null>(outputs["v2:contract"], null);
  const evidence = parse<Evidence | null>(outputs["v2:evidence"], null);
  const kw = planKeywords(item);
  // What the outline wanted and no source stated comes first: it is the most exact description of what to look for.
  const needs = [...new Set([...(opts.needs ?? []), ...(evidence?.gaps ?? []), ...(contract?.evidence_needed ?? [])].map((n) => n.trim()).filter(Boolean))].slice(0, 8);
  const have = [...new Set([...(opts.have ?? []), ...(evidence?.sources ?? []).filter((s) => s.kind !== "authority").map((s) => s.url)])].slice(0, 20);
  const { data, error } = await from("research_jobs").insert({
    kind: "piece", status: "queued", item_id: itemId, title: String(item["title"] ?? ""), content_type: String(item["content_type"] ?? ""), subtype: String(item["subtype"] ?? ""),
    product: String(item["product"] ?? ""), reader: opts.reader ?? "", keywords: [kw.primary, ...kw.secondary, ...kw.questions].filter(Boolean).slice(0, 12),
    brief: String(item["brief"] ?? "").slice(0, 600), needs, have, max_sources: 6, started_at: null,
  }).select("*").single();
  if (error || !data) throw new Error(error?.message ?? "The research request could not be saved.");
  return data as PieceJob;
}

/** True once the passages a finished request reported are in this window's copy of the library. */
export async function arrived(job: PieceJob, at = Date.now()): Promise<boolean> {
  const kept = job.result?.kept ?? 0;
  if (!kept) return true;
  const { data } = await from("kb_chunks").select("id,tags").eq("source_type", "research");
  const here = ((data ?? []) as Chunk[]).filter((c) => tagOf(c.tags, "job") === job.id).length;
  return here >= kept || at - Date.parse(job.finished_at || job.created_at) > researchTiming.arriveGraceMs;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** What a finished request found, in one or two sentences for the person. */
export function describeResult(j: PieceJob): string {
  const r = j.result ?? {};
  const kept = r.kept ?? 0;
  const blocked = (r.blocked_hosts ?? []).slice(0, 6);
  const other = (r.skipped ?? []).filter((s) => s.reason !== "blocked").length;
  return [
    kept ? `Found ${plural(kept, "source")} with ${plural(r.passages ?? 0, "passage")} checked word for word against the page.` : `Looked at ${plural(r.candidates ?? 0, "candidate page")} and kept none: no passage could be checked word for word against a page it could read.`,
    blocked.length ? `${plural(blocked.length, "site")} could not be read because the network where the worker ran does not allow ${blocked.length === 1 ? "it" : "them"}: ${blocked.join(", ")}.` : "",
    other ? `${plural(other, "page")} ${other === 1 ? "was" : "were"} set aside (not found, empty, or nothing on this subject).` : "",
  ].filter(Boolean).join(" ");
}

/** The sentence that starts the worker, for the person to say in Claude Code. */
export const WORKER_PHRASE = "process app jobs";
