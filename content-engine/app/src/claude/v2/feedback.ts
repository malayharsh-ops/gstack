// What an editor tells the engine, kept as small as it can be: one tap for the verdict on a piece, one tap
// to tag a passage they selected, and nothing at all for the edits they make, which the app reads by
// comparing the text they saved with the text that was reviewed. Every one of these is stored as editor
// feedback, so the learning step turns it into a proposed rule and the next revision of the piece uses it.
import { from } from "../supabase-shim";

export type Verdict = "publish" | "minor" | "major" | "reject";
export const VERDICTS: { id: Verdict; label: string; hint: string }[] = [
  { id: "publish", label: "Publish as is", hint: "Nothing to change" },
  { id: "minor", label: "Minor edits", hint: "A few sentences" },
  { id: "major", label: "Major edits", hint: "Sections need rework" },
  { id: "reject", label: "Reject", hint: "Start again" },
];
export const REASONS = ["Wrong fact", "Weak source", "Too technical", "Too basic", "Off voice", "Off topic", "Reads as machine-written", "Weak call to action"];
export const TAGS = ["Wrong fact", "Weak source", "Too technical", "Off voice", "Unclear", "Cut this"];
/** The score an editor's verdict stands for, used only to compare the reviewers with editors. */
const WORTH: Record<Verdict, number> = { publish: 95, minor: 85, major: 70, reject: 50 };
export const NEEDED = 12;

export interface FeedbackRow { id?: string; item_id: string; pass_no: number; asset_class?: string; criterion_id?: string; agent_id?: string; note?: string; editor_verdict?: Verdict; engine_score?: number; editor?: string; created_at?: string }

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const tidy = (s: string, n: number) => { const t = s.replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n - 3).trimEnd()}...` : t; };

export function verdictRow(a: { itemId: string; passNo: number; assetClass: string; verdict: Verdict; reasons: string[]; score: number | null; editor: string }): FeedbackRow {
  const label = VERDICTS.find((v) => v.id === a.verdict)!.label;
  return { item_id: a.itemId, pass_no: a.passNo, asset_class: a.assetClass, criterion_id: "editor-verdict", editor_verdict: a.verdict, ...(a.score === null ? {} : { engine_score: a.score }), editor: a.editor.trim() || "Editor",
    note: `Editor verdict: ${label}.${a.reasons.length ? ` Reasons: ${a.reasons.join(", ")}.` : ""}${a.score === null ? "" : ` The reviewers had scored this pass ${a.score}/100.`}` };
}

/** A tag on a selected passage. Refused when nothing usable is selected, so a tap never files an empty note. */
export function tagRow(a: { itemId: string; passNo: number; assetClass: string; tag: string; selection: string; editor: string }): FeedbackRow | null {
  const text = a.selection.replace(/\s+/g, " ").trim();
  if (text.split(" ").length < 2 || text.length < 8) return null;
  return { item_id: a.itemId, pass_no: a.passNo, asset_class: a.assetClass, criterion_id: `tag:${slug(a.tag)}`, agent_id: "writer", editor: a.editor.trim() || "Editor", note: `Editor tagged this passage "${a.tag}": "${tidy(text, 400)}"` };
}

const sentences = (md: string) => md.replace(/```[\s\S]*?```/g, " ").split(/\n+/).filter((l) => !/^\s*(?:#|\||\*\*By )/.test(l)).flatMap((l) => l.split(/(?<=[.!?])\s+(?=[A-Z"'[(])/)).map((x) => x.replace(/^[-*\d.\s]+/, "").trim()).filter((x) => x.split(/\s+/).length >= 4);
const words = (s: string) => new Set(s.toLowerCase().match(/[a-z0-9']{3,}/g) ?? []);
const overlap = (a: Set<string>, b: Set<string>) => { let n = 0; for (const w of a) if (b.has(w)) n++; return n / Math.max(1, Math.min(a.size, b.size)); };

export interface EditPair { before: string; after: string }
/** The sentences a person changed or cut between the reviewed text and the text they saved. */
export function editDiff(before: string, after: string, max = 5): EditPair[] {
  const b = sentences(before), a = sentences(after);
  const kept = new Set(a), had = new Set(b);
  const added = a.filter((x) => !had.has(x));
  const pairs: EditPair[] = [];
  for (const old of b.filter((x) => !kept.has(x))) {
    const ow = words(old);
    let best = -1, score = 0.4;
    added.forEach((x, i) => { const sc = overlap(ow, words(x)); if (sc > score) { score = sc; best = i; } });
    pairs.push({ before: old, after: best >= 0 ? added.splice(best, 1)[0]! : "" });
    if (pairs.length >= max) break;
  }
  return pairs;
}
export function editRows(a: { itemId: string; passNo: number; assetClass: string; before: string; after: string; editor: string }): FeedbackRow[] {
  return editDiff(a.before, a.after).map((p) => ({ item_id: a.itemId, pass_no: a.passNo, asset_class: a.assetClass, criterion_id: "editor-edit", agent_id: "writer", editor: a.editor.trim() || "Editor",
    note: p.after ? `Editor rewrote a sentence. Before: "${tidy(p.before, 260)}" After: "${tidy(p.after, 260)}"` : `Editor cut this sentence: "${tidy(p.before, 260)}"` }));
}

export interface Calibration { count: number; gap: number | null; line: string }
/** How far the reviewers' scores sit from editors' verdicts, over every verdict that carries a score. */
export function calibration(rows: FeedbackRow[]): Calibration {
  const scored = rows.filter((r) => r.criterion_id === "editor-verdict" && r.editor_verdict && typeof r.engine_score === "number");
  const count = rows.filter((r) => r.criterion_id === "editor-verdict").length;
  if (!scored.length) return { count, gap: null, line: `${count} of ${NEEDED} editor verdicts recorded. The pass mark is tied to editors once ${NEEDED} are in.` };
  const gap = Math.round(scored.reduce((n, r) => n + (r.engine_score! - WORTH[r.editor_verdict!]), 0) / scored.length);
  const side = gap > 2 ? `${gap} points above` : gap < -2 ? `${-gap} points below` : "in line with";
  return { count, gap, line: `${count} of ${NEEDED} editor verdicts recorded. So far the reviewers score ${side} editors.${count >= NEEDED && Math.abs(gap) > 2 ? ` Consider moving the pass mark ${gap > 0 ? "up" : "down"} by ${Math.abs(gap)} under Agents.` : ""}` };
}

export async function saveRows(rows: FeedbackRow[]) {
  if (!rows.length) return;
  const { error } = await from("user_feedback").insert(rows);
  if (error) throw new Error(error.message);
}
export async function verdictRows(): Promise<FeedbackRow[]> {
  const { data } = await from("user_feedback").select("*").eq("criterion_id", "editor-verdict").limit(500);
  return (data ?? []) as FeedbackRow[];
}
