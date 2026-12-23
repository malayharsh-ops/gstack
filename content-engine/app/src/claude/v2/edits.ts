// A draft that is nearly there is not rewritten. A rewrite to fix three phrases changes three hundred
// others: a fault that was fixed comes back in a new sentence and the score stands still. Instead the
// remaining fixes are applied as located edits, so text nobody asked to change cannot change, and the
// pass costs a fraction of a rewrite.
export interface Edit { find: string; replace: string }
export interface Applied { body: string; applied: number; missed: string[] }

const LINK = /https?:\/\/[^\s)\]]+/g;
const CITATION = /\([^()]+,\s*(?:(?:19|20)\d{2}[a-z]?|n\.d\.)\)/g;
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Matches the text as the model copied it: any run of white space, and straight or curly quotes. */
const pattern = (find: string) => new RegExp(esc(find.trim()).replace(/\s+/g, "\\s+").replace(/['‘’]/g, "['‘’]").replace(/["“”]/g, "[\"“”]"), "g");

export function parseEdits(reply: string): Edit[] {
  const block = [...reply.matchAll(/```json\s*([\s\S]*?)```/g)].at(-1)?.[1] ?? reply.match(/\{[\s\S]*\}/)?.[0];
  try {
    const raw = JSON.parse(block ?? "{}") as { edits?: unknown };
    return (Array.isArray(raw.edits) ? raw.edits : []).map((e) => e as Record<string, unknown>)
      .filter((e) => typeof e["find"] === "string" && typeof e["replace"] === "string" && String(e["find"]).trim().length >= 8)
      .map((e) => ({ find: String(e["find"]), replace: String(e["replace"]) })).slice(0, 30);
  } catch { return []; }
}

/** Applies each edit that can be located exactly once. An edit is refused when it would touch a heading
 *  the outline fixes or a code block, drop a citation or link it passes over, or bring in a link the
 *  caller has not allowed (a source in the evidence list, the program's own page). */
export function applyEdits(body: string, edits: Edit[], allowLink: (url: string) => boolean = () => false): Applied {
  let out = body;
  let applied = 0;
  const missed: string[] = [];
  for (const e of edits) {
    const keeps = [...(e.find.match(LINK) ?? []), ...(e.find.match(CITATION) ?? [])].every((x) => e.replace.includes(x));
    const newLink = (e.replace.match(LINK) ?? []).some((u) => !e.find.includes(u) && !allowLink(u.replace(/[.,;:]+$/, "")));
    const structural = /```/.test(e.find + e.replace) || /^#{1,2}\s/m.test(e.find) || /^#{1,2}\s/m.test(e.replace);
    const re = pattern(e.find);
    if (!keeps || newLink || structural || (out.match(re)?.length ?? 0) !== 1) { missed.push(e.find.trim().slice(0, 80)); continue; }
    out = out.replace(re, () => e.replace);
    applied++;
  }
  return { body: out.replace(/\n{3,}/g, "\n\n"), applied, missed };
}
