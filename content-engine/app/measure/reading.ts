// Reads one blind reading back out of the reader's answer. Kept apart from the script that pays for the
// readings so it can be checked without making one.
export type Card = Record<string, number | null>;
export type Reading = { A: Card; B: Card; worst_A: string[]; worst_B: string[]; verify_A?: string[]; verify_B?: string[]; better: string; why: string };
// The scores are what the comparison needs, and they are plain numbers, so they are read on their own. The
// notes around them quote the drafts, and one stray quotation mark there must not cost a whole reading.
export function parseReading(text: string): Reading {
  const card = (name: "A" | "B"): Card => {
    const m = text.match(new RegExp(`"${name}"\\s*:\\s*(\\{[^{}]*\\})`));
    if (!m) throw new Error(`No scores for draft ${name} in the reading`);
    return JSON.parse(m[1]!) as Card;
  };
  let notes: Partial<Reading> = {};
  try { notes = JSON.parse(text.match(/\{[\s\S]*\}/)?.[0] ?? "{}") as Partial<Reading>; }
  catch (e) { if (!(e instanceof SyntaxError)) throw e; }
  const better = (text.match(/"better"\s*:\s*"(A|B|tie)"/i)?.[1] ?? "tie").toLowerCase();
  return { A: card("A"), B: card("B"), worst_A: notes.worst_A ?? [], worst_B: notes.worst_B ?? [], verify_A: notes.verify_A ?? [], verify_B: notes.verify_B ?? [], better: better === "tie" ? "tie" : better.toUpperCase(), why: notes.why ?? "" };
}
