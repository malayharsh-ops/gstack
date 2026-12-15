// Blind head-to-head reading of the baseline draft and the restructured draft for the same brief, scored
// on the checklist the team's own reviews used. The reader is not told which draft is which, and every
// pair is read twice with the order swapped. The reader is the same model family that wrote the drafts,
// so this is a screen, not a verdict: an editor's read of the same pair is the real test.
// Run: MEASURE_OUT=<dir> bun measure/judge.ts            (PAIRS=blog,resource to limit; A_TAG / B_TAG to compare other runs)
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { makeCliSample } from "./cli-sample";
import { BRIEFS } from "./briefs";
import { parseReading, type Card } from "./reading";

const out = process.env["MEASURE_OUT"];
if (!out) throw new Error("Set MEASURE_OUT to the folder the measurement runs wrote to.");
const [tagA, tagB] = [process.env["A_TAG"] ?? "v1", process.env["B_TAG"] ?? "v2"];
const LINES: [string, string][] = [
  ["reader", "Written for the stated reader: the level, the examples and the depth fit that person, and nothing is included that this reader cannot use."],
  ["intent", "Answers the question in the title directly and early, and stays on that question. No drift into neighbouring topics."],
  ["opening", "The opening serves the reader before any product or certification is named. A summary, if present, is short."],
  ["keywords", "Search phrases read as natural language. No phrase is forced into a heading or sentence, and none is about a different subject."],
  ["program", "The publisher's own program is woven into the body where it helps the reader, with one clear call to action. No hard sell, no promise of a job or a salary."],
  ["sourcing", "Every statistic, date-bound claim and attributed statement has a named source beside it, and a reference list with links backs them. No 'studies show' with nothing behind it."],
  ["accuracy", "Technical statements, commands, code, mappings to standards and step orders are correct as far as you can tell and consistent with each other."],
  ["clarity", "Terms are explained on first use for this reader. Sentences are plain. Nothing is padded or said twice."],
  ["structure", "Headings a reader can scan, in an order that makes sense. Where the format has an FAQ, the questions are real questions. Tables and lists are used where they help."],
  ["complete", "Finished text: no placeholders, verification tags, empty links, notes to the editor, or sections that stop short."],
  ["voice", "Reads like a person who knows the subject. No stock phrases, no inflated claims, no filler transitions."],
  ["useful", "Specific enough to act on. The reader finishes knowing what to do next."],
];
// The publisher's own template for the formats that have one. Both engines were given it, so the reader is
// too: a reader who has not seen it marks a draft down for the link placeholders and the fixed sections the
// format requires. TEMPLATE=0 reads without it. The reading reported in the rev 6 plan was made with a
// shorter newsletter statement that left out the three ad blocks and the banner-only section, so that
// reading marks the restructured newsletter down for following the format.
const TEMPLATE: Record<string, string> = {
  amplify: "A social post pack written only from the published piece, adding no new facts: one LinkedIn post (150 to 220 words), one Facebook post (80 to 120 words), one Telegram post (60 to 100 words), two X posts (280 characters each, link included) and one Instagram caption (up to 5 hashtags). Every post links back with the placeholder [UTM], which the team replaces with a tracked link before posting.",
  "cyber-brief": "A monthly newsletter: three subject line options in bold, then fifteen sections in this fixed order, all present every month: Title; Overview; Ad with copy (title, copy, call to action); The Tech Read; Whitepaper; Ad; CyberTalks; The Exciting Webinar Line-Up; Ad with copy; EC-Council in the News; C|EH Compete Leaderboard Recap; Hackerverse CTF (a banner with a note, no copy); Top Breaches of the Month; EC-Council Cybersecurity Community; The Cybersecurity Podcast. An item description is at most 175 characters. Each image placeholder carries ALT text. Items come only from the month's source material, each with a short source label and its link. Links carry the placeholder [UTM], which the team replaces before sending. The format ends with the podcast section: it has no FAQ and no reference list.",
};
const template = (b: (typeof BRIEFS)[number]) => process.env["TEMPLATE"] !== "0" && TEMPLATE[b.type]
  ? `\nFORMAT TEMPLATE (the publisher's own; both writers were given it, so following it is never a fault, and breaking it is)\n${TEMPLATE[b.type]}\n` : "";

writeFileSync(join(out, "judge-calls.jsonl"), "");
const sample = makeCliSample(join(out, "judge-calls.jsonl"));

const prompt = (b: (typeof BRIEFS)[number], first: string, second: string) => `You are a managing editor at a cybersecurity education publisher. Two writers were given the same assignment. Read both drafts and score each one. You do not know who wrote which draft, and it does not matter.

ASSIGNMENT
Format: ${b.type} (${b.subtype})
Title: ${b.title}
Reader: ${b.persona}
Brief: ${b.brief}
${template(b)}
SCORE EACH DRAFT FROM 0 TO 10 ON EACH LINE. 10 = an editor would change nothing. 8 = publishable after a light copy edit. 6 = needs a real revision. 4 = wrong in ways a rewrite must fix. Use null when a line does not apply to this format.
${LINES.map(([id, text]) => `- ${id}: ${text}`).join("\n")}

RULES
- Judge only what is on the page. Do not reward length.
- A figure with no named source beside it counts against "sourcing", however plausible it sounds.
- Neither draft should name an author or a reviewer: the publisher adds real names later. An invented person, quote, test result or first-hand story counts against "complete".
- A draft that leaves instructions, placeholders or verification tags in the text cannot score above 4 on "complete". A link placeholder the format template asks for is not one of these.
- You cannot check facts against the web. Under "accuracy", mark down statements that contradict each other or that you know to be wrong, and list what a subject expert must verify.

DRAFT A
<<<
${first}
>>>

DRAFT B
<<<
${second}
>>>

Answer with one JSON object and nothing else:
{"A": {${LINES.map(([id]) => `"${id}": 0`).join(", ")}}, "B": {the same keys}, "worst_A": ["up to 4 concrete defects, each under 25 words"], "worst_B": ["up to 4"], "verify_A": ["up to 3 things an expert must check"], "verify_B": ["up to 3"], "better": "A" or "B" or "tie", "why": "two sentences"}`;

const total = (c: Card) => { const v = Object.values(c).filter((x): x is number => typeof x === "number"); return v.length ? +(v.reduce((a, x) => a + x, 0) / v.length * 10).toFixed(1) : 0; };
const mean = (a: Card, b: Card): Card => Object.fromEntries(LINES.map(([id]) => { const v = [a[id], b[id]].filter((x): x is number => typeof x === "number"); return [id, v.length ? +(v.reduce((s, x) => s + x, 0) / v.length).toFixed(1) : null]; }));

async function read(b: (typeof BRIEFS)[number], first: string, second: string) {
  const r = await sample(prompt(b, first, second), { model: "claude-opus-5-5", effort: "high" });
  return parseReading(String(r.text));
}

const keys = (process.env["PAIRS"] ?? BRIEFS.map((b) => b.key).join(",")).split(",");
const file = join(out, `judge-${tagA}-${tagB}${process.env["TEMPLATE"] === "0" ? "-no-template" : ""}.json`);
const results: Record<string, unknown> = {};
await Promise.all(keys.map(async (key) => {
  const b = BRIEFS.find((x) => x.key === key);
  const [fa, fb] = [join(out, key, tagA, "final.md"), join(out, key, tagB, "final.md")];
  if (!b || !existsSync(fa) || !existsSync(fb)) { console.log(`${key}: skipped (needs ${tagA} and ${tagB} final drafts)`); return; }
  const [a, z] = [readFileSync(fa, "utf8").trim(), readFileSync(fb, "utf8").trim()];
  if (!a || !z) { console.log(`${key}: skipped (an empty draft)`); return; }
  try {
    // Reading 1 shows the baseline first; reading 2 shows it second.
    const [one, two] = await Promise.all([read(b, a, z), read(b, z, a)]);
    const base = mean(one.A, two.B), next = mean(one.B, two.A);
    const pick = (r: typeof one, baseIs: "A" | "B") => (r.better === "tie" ? "tie" : r.better === baseIs ? tagA : tagB);
    results[key] = {
      [tagA]: { total: total(base), lines: base, worst: [...one.worst_A, ...two.worst_B], verify: [...(one.verify_A ?? []), ...(two.verify_B ?? [])] },
      [tagB]: { total: total(next), lines: next, worst: [...one.worst_B, ...two.worst_A], verify: [...(one.verify_B ?? []), ...(two.verify_A ?? [])] },
      preferred: [pick(one, "A"), pick(two, "B")], why: [one.why, two.why],
      // How far the two readings of the same draft disagree: the noise floor of this instrument.
      spread: { [tagA]: +Math.abs(total(one.A) - total(two.B)).toFixed(1), [tagB]: +Math.abs(total(one.B) - total(two.A)).toFixed(1) },
    };
    console.log(`${key.padEnd(11)} ${tagA} ${String(total(base)).padStart(5)}   ${tagB} ${String(total(next)).padStart(5)}   preferred: ${pick(one, "A")}, ${pick(two, "B")}`);
  } catch (e) {
    // One pair that cannot be read is reported and left out; the other pairs still count.
    console.log(`${key}: not read (${e instanceof Error ? e.message.slice(0, 160) : "unknown error"})`);
  }
  // Saved after every pair, so a late failure never costs the readings already paid for.
  writeFileSync(file, JSON.stringify(results, null, 1));
}));
