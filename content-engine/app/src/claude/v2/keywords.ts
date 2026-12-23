// Which assigned keywords this piece is actually about.
// The keyword sheet assigns terms by product, so a framework explainer can be handed "security
// certification" as its primary keyword. The planner then bends the headline around it and the writer
// forces it into sentences, which is the "forced keywords" and "search intent drift" editors reject.
// A keyword earns its place by sharing the title's subject. The rest are set aside and shown to the
// person; naming a keyword in the brief keeps it.
import { isQuestion } from "@/lib/keywords";

const STOP = new Set("a an and are as at be best by can do does explained for from guide how i in is it its my of on or should the to top vs versus what when where which who why will with you your step complete ultimate introduction".split(" "));
export const stems = (s: string) => [...new Set(s.toLowerCase().replace(/cyber[\s-]security/g, "cybersecurity").replace(/[^a-z0-9|+#]+/g, " ").split(" ")
  .filter((w) => w.length > 1 && !STOP.has(w)).map((w) => w.replace(/(?<=[a-z]{3})ies$/, "y").replace(/(?<=[a-z]{3})s$/, "")))];

// The field's own name is in almost every title and every keyword, so sharing it says nothing about the
// subject: "what is DoS in cyber security" is not a question for a piece on AI and cybersecurity jobs.
const GENERIC = new Set(["cybersecurity", "security", "cyber", "infosec", "information"]);
export const specific = (s: string[]) => s.filter((w) => !GENERIC.has(w));

/** The part of a title that names its subject: what comes before a colon, a question mark or a dash.
 *  A subtitle ("A Step-by-Step Guide and Template") describes the format. */
export const mainClause = (title: string) => title.split(/[:?!]|\s[-\u2013\u2014]\s/)[0] ?? "";
// Words that say who a piece is for or how deep it goes. They do not give a title a subject of its own.
const LEVEL = new Set(["beginner", "basic", "fundamental", "essential", "101", "overview", "student", "newcomer"]);

export interface KeywordPlan { primary: string; secondary: string[]; questions: string[]; dropped: string[] }

export function planKeywords(item: { title?: unknown; brief?: unknown; keywords?: unknown }): KeywordPlan {
  const all = (Array.isArray(item.keywords) ? item.keywords : []).map(String).filter((k) => k.trim());
  const heading = String(item.title ?? "");
  const title = new Set(stems(heading));
  const brief = String(item.brief ?? "").toLowerCase();
  // What the title is about beyond the field's own name: "ai", "replace", "job"; nothing for "What Is Cybersecurity?".
  const ownSubject = specific(stems(mainClause(heading))).filter((w) => !LEVEL.has(w));
  const context = new Set([...title, ...stems(brief.slice(0, 1000))]);
  // Nothing to compare against: keep the assignment as it is.
  if (!title.size) return split(all, []);
  const onTopic = (k: string) => {
    if (brief.includes(k.toLowerCase())) return true;
    const s = stems(k), own = specific(s);
    // A bare head term fits a title that uses it. It cannot carry a keyword about something else. As a
    // question ("what is cybersecurity") it asks about the whole field, so it belongs only to a piece that
    // is itself about the field, or that asks it in so many words: under "Will AI Replace Cybersecurity
    // Jobs?" it becomes an off-subject FAQ.
    if (!own.length) return s.length > 0 && s.every((w) => title.has(w)) && !(isQuestion(k) && ownSubject.length > 0 && !heading.toLowerCase().includes(k.toLowerCase()));
    const inContext = own.filter((w) => context.has(w)).length;
    // Its subject is in the title, or the title names the field and the brief covers the rest ("learn cybersecurity").
    return own.some((w) => title.has(w)) ? inContext * 2 >= own.length : inContext === own.length && s.some((w) => title.has(w));
  };
  return split(all.filter(onTopic), all.filter((k) => !onTopic(k)));
}

/** True when a heading already holds every content word of a keyword, in any order. "Will AI Replace
 *  Cybersecurity Jobs?" carries "cybersecurity and ai"; it must not be rewritten to quote the phrase. */
export const carries = (heading: string, keyword: string) => { const h = new Set(stems(heading)), k = stems(keyword); return k.length > 0 && k.every((w) => h.has(w)); };

/** True when a keyword and a title have a content word in common. */
export const sharesSubject = (keyword: string, title: string) => {
  const t = new Set(stems(title)), s = stems(keyword), own = specific(s);
  return !t.size || (own.length ? own.some((w) => t.has(w)) : s.every((w) => t.has(w)));
};

function split(kept: string[], dropped: string[]): KeywordPlan {
  const plain = kept.filter((k) => !isQuestion(k));
  // A bare head term ("cybersecurity") is in the text anyway and is not what one piece is found for,
  // so the primary is the first keyword with a subject of its own. With none, the planner builds it from the title.
  const primary = plain.find((k) => specific(stems(k)).length > 0) ?? "";
  return { primary, secondary: plain.filter((k) => k !== primary), questions: kept.filter(isQuestion), dropped };
}

/** The keywords the engine works with, primary first. */
export const activeKeywords = (item: { title?: unknown; brief?: unknown; keywords?: unknown }): string[] => {
  const k = planKeywords(item);
  return [k.primary, ...k.secondary, ...k.questions].filter(Boolean);
};
