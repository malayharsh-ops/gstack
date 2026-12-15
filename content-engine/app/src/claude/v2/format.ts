// Formats whose limits the team's format rules state in numbers (a post's length, a hashtag count, a fixed
// running order) are counted here. The writer is told the number and the reviewer does not estimate it.
// A format with no countable limit returns nothing, and its rules stay with the writer and the reviewer.
export interface FormatIssue { rule: "format"; severity: "blocker" | "warning"; message: string }
export interface FormatReport { counts: string[]; issues: FormatIssue[] }

const NONE: FormatReport = { counts: [], issues: [] };
/** An X post counts any link as 23 characters, so the link placeholder does too. */
const LINK = "x".repeat(23);
const words = (t: string) => (t.replace(/\[UTM\]/gi, " ").replace(/https?:\/\/\S+/g, " ").match(/[A-Za-z0-9][A-Za-z0-9'’|-]*/g) ?? []).length;
const sectionsOf = (md: string) => md.split(/^(?=##\s)/m).map((block) => { const m = block.match(/^##\s+(.+)\n?/); return { heading: m?.[1]?.trim() ?? "", text: m ? block.slice(m[0].length) : block }; });
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

const CHANNELS: { name: string; match: RegExp; range: [number, number] }[] = [
  { name: "LinkedIn", match: /linkedin/i, range: [150, 220] },
  { name: "Facebook", match: /facebook/i, range: [80, 120] },
  { name: "Telegram", match: /telegram/i, range: [60, 100] },
];

function socialPack(md: string): FormatReport {
  const sections = sectionsOf(md).filter((s) => s.heading);
  const counts: string[] = [];
  const issues: FormatIssue[] = [];
  const add = (severity: FormatIssue["severity"], message: string) => issues.push({ rule: "format", severity, message });
  for (const c of CHANNELS) {
    const s = sections.find((x) => c.match.test(x.heading));
    if (!s) { add("blocker", `The pack has no ${c.name} post under its own "## ${c.name}" heading.`); continue; }
    const n = words(s.text);
    const [lo, hi] = c.range;
    counts.push(`${c.name}: ${n} words (the format allows ${lo} to ${hi})`);
    if (n > hi) add(n > hi * 1.1 ? "blocker" : "warning", `The ${c.name} post is ${n} words; the format allows ${lo} to ${hi}. Cut at least ${n - hi} words.`);
    else if (n < lo) add(n < lo * 0.8 ? "blocker" : "warning", `The ${c.name} post is ${n} words; the format asks for ${lo} to ${hi}.`);
    if (!/\[UTM\]/i.test(s.text)) add("warning", `The ${c.name} post has no [UTM] link placeholder.`);
  }
  const x = sections.find((s) => /^x\b|twitter/i.test(s.heading));
  if (!x) add("blocker", 'The pack has no X posts under their own "## X" heading.');
  else {
    const label = /^\s*(?:\*\*)?\s*(?:post|tweet)\s*\d+\s*:?\s*(?:\*\*)?\s*:?[ \t]*/gim;
    const labelled = x.text.split(label).map((p) => p.trim()).filter(Boolean);
    const posts = (labelled.length > 1 ? labelled : x.text.split(/\n\s*\n/).map((p) => p.trim()).filter((p) => p && !/^---+$/.test(p)));
    posts.forEach((p, i) => {
      const n = p.replace(/\[UTM\]/gi, LINK).length;
      counts.push(`X post ${i + 1}: ${n} characters with its link (limit 280)`);
      if (n > 280) add("blocker", `X post ${i + 1} is ${n} characters with its link; the limit is 280. Cut at least ${n - 280}.`);
    });
    if (posts.length !== 2) add("warning", `The pack has ${plural(posts.length, "X post")}; the format asks for 2.`);
  }
  const ig = sections.find((s) => /instagram/i.test(s.heading));
  if (!ig) add("blocker", 'The pack has no Instagram caption under its own "## Instagram" heading.');
  else {
    const tags = (ig.text.match(/(?:^|\s)#[A-Za-z]\w*/g) ?? []).length;
    counts.push(`Instagram: ${plural(tags, "hashtag")} (up to 5)`);
    if (tags > 5) add("blocker", `The Instagram caption has ${tags} hashtags; the format allows up to 5.`);
  }
  return { counts, issues };
}

const BRIEF_ORDER: [string, RegExp][] = [
  ["Overview", /overview/i], ["The Tech Read", /tech read/i], ["Whitepaper", /white\s?paper/i], ["CyberTalks", /cyber\s?talks/i],
  ["The Exciting Webinar Line-Up", /webinar/i], ["EC-Council in the News", /in the news/i], ["C|EH Compete Leaderboard Recap", /compete|leaderboard/i],
  ["Hackerverse CTF", /hackerverse/i], ["Top Breaches of the Month", /breach/i], ["EC-Council Cybersecurity Community", /community/i],
  ["The Cybersecurity Podcast: Learn from the Leaders", /podcast/i],
];
const ITEM_LIMIT = 175;
/** What a reader sees as an item's description: not its link line, its button label or its image note. */
const descriptionOf = (text: string) => text.split("\n").map((l) => l.trim())
  .filter((l) => l && !/^---+$/.test(l) && !/^\[[^\]]+\]\([^)]*\)(?:\s*\[UTM\])?$/i.test(l) && !/^\*\*[^*]+\*\*(?:\s*\[UTM\])?$/i.test(l) && !/^\*[^*].*\*$/.test(l) && !/^(?:image\s+)?alt(?:\s+text)?\s*:/i.test(l))
  .join(" ").replace(/\*\*/g, "");

function cyberBrief(md: string): FormatReport {
  const all = sectionsOf(md);
  const lead = all[0] && !all[0].heading ? all[0].text : "";
  const sections = all.filter((s) => s.heading);
  const counts: string[] = [];
  const issues: FormatIssue[] = [];
  const add = (severity: FormatIssue["severity"], message: string) => issues.push({ rule: "format", severity, message });
  const subjects = lead.split("\n").filter((l) => /^\s*(?:[-*]|\d+[.)])?\s*\*\*[^*].*\*\*\s*$/.test(l) && !/subject lines?[^*]*\*\*\s*:?\s*$/i.test(l)).length;
  counts.push(`Subject line options in bold, before the Overview: ${subjects} (the format asks for 3)`);
  if (subjects < 3) add("blocker", `The newsletter has ${plural(subjects, "subject line option")} in bold before the Overview; the format asks for 3.`);
  const stray = lead.split(/\n\s*\n/).map((p) => p.trim()).find((p) => p && !/^#\s/.test(p) && !/^---+$/.test(p) && !/\*\*/.test(p) && !/^\*[^*]/.test(p) && words(p) > 25);
  if (stray) add("blocker", `A ${words(stray)}-word paragraph sits before the Overview. Only the subject lines and the title go there: fold it into the Overview or delete it.`);
  let cursor = -1;
  for (const [name, match] of BRIEF_ORDER) {
    const at = sections.findIndex((s) => match.test(s.heading));
    if (at < 0) add("blocker", `Section missing: "${name}".`);
    else { if (at < cursor) add("warning", `"${name}" is out of the fixed running order.`); cursor = Math.max(cursor, at); }
  }
  const last = sections.findIndex((s) => /podcast/i.test(s.heading));
  const extra = last >= 0 ? sections.slice(last + 1).map((s) => `"${s.heading}"`) : [];
  if (extra.length) add("blocker", `The newsletter ends with the podcast section. Remove ${extra.join(", ")}: an FAQ or any other added section is not part of this format.`);
  const items = [...md.matchAll(/^###\s+(.+)\n([\s\S]*?)(?=^#{2,3}\s|(?![\s\S]))/gm)].map((m) => ({ title: m[1]!.trim(), n: descriptionOf(m[2] ?? "").length }));
  const over = items.filter((i) => i.n > ITEM_LIMIT);
  if (items.length) counts.push(`Item descriptions (limit ${ITEM_LIMIT} characters with spaces; link lines and button labels are not counted): ${over.length ? over.map((i) => `"${i.title}" is ${i.n}`).join("; ") : `all ${items.length} are within it`}`);
  for (const i of over) add(i.n > ITEM_LIMIT * 1.15 ? "blocker" : "warning", `The description under "${i.title}" is ${i.n} characters; the format allows ${ITEM_LIMIT} with spaces. Cut ${i.n - ITEM_LIMIT} or more, keeping the fact and its source label.`);
  return { counts, issues };
}

export function checkFormat(md: string, contentType: string, subtype: string): FormatReport {
  if (!md.trim()) return NONE;
  if (contentType === "amplify" && subtype === "social-pack") return socialPack(md);
  if (contentType === "cyber-brief") return cyberBrief(md);
  return NONE;
}
