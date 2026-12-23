// What each model step is told. Prompts are assembled from the smallest set of inputs that step needs:
// the reader, the contract, the evidence it may cite and the team's learned rules. The old pipeline sent
// every step the same 20,000-character bundle; here a reviewer never receives the writer's style guide
// twice and nobody receives the full planning essay.
import { AGENTS } from "@/data/agents";
import { PRODUCTS } from "@/data/products";
import { STYLE_GUIDE } from "@/data/style-guide";
import knowledge from "@/data/knowledge.json";
import keywordData from "@/data/keywords.json";
import { typeLabel } from "@/data/content-types";
import { assetClassOf, type Rubric } from "@/data/rubrics";
import { subtypeRules } from "@/lib/format-rules";
import { selectLearnings, type Scorecard } from "@/lib/scoring";
import { READING_TARGETS, type ReadingLevel } from "@/lib/editorial";
import { from } from "../supabase-shim";
import { searchChunks, tokens } from "../kb-local";
import { contractBrief, contractInstruction, type Contract } from "./contract";
import { evidenceBrief, ledgerInstruction, type Evidence, type Source } from "./evidence";
import { profileRules, type Profile } from "./profile";
import { scorecardAsk } from "./rubric";
import { activeKeywords, planKeywords, sharesSubject } from "./keywords";

// Rows come from the app database untyped; the fields used here are the content_items and personas columns.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Item = any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Persona = any;
export interface Prompt { instructions: string; input: string; ruleIds: string[] }

const KB = knowledge as { id: string; title: string; content: string }[];
const US = "Write in US English.";
const NO_RIVALS = "Never name, cite, link or allude to another cybersecurity training or certification provider or its credentials.";
// The reference documents were written for a process in which the writer left bracketed notes for an
// editor, and the checks then blocked those notes. One rule now, stated after the references so it wins.
const NO_PLACEHOLDERS = `\n\n=== THESE RULES REPLACE ANYTHING ABOVE THAT SAYS OTHERWISE ===
- No placeholders of any kind in the piece: no [VERIFY], [EXPERT INPUT], [AUTHOR], [REVIEWER], [LINK] or other bracketed note to an editor. Where a fact, link or first-hand detail is not available, leave it out and make the point without it.
- No byline, reviewer or date line, and no meta tags: the app adds them.`;
const LIMITS = `THE WRITER'S LIMITS. Every fix you ask for must be possible inside them:
- Facts, figures and links come only from EVIDENCE, PRODUCT DATA, the brief and the source material. Do not ask for a statistic, source, price, link, quote or first-hand example that is not there.
- No placeholders: never ask for [VERIFY], [EXPERT INPUT], [LINK] or any bracketed note.
- No byline, reviewer or date line and no meta tags in the body: the app holds those.
Where the best improvement needs a person, put it under "needs_person" in the scorecard instead of lowering a score. MEASURED BY THE APP gives counts you must trust rather than estimate.`;

const BASE = {
  strategist: `You are the Content Strategist for EC-Council. Plan one piece for one reader. Your plan is a contract: the writer must follow it and the app checks the draft against it, so plan only what the piece should contain.
- Decide the search intent from the title and keywords. Every H2 must help answer the reader's question; cut anything that drifts from it, however interesting.
- Fit the depth to the READER RULES. A newcomer gets plain explanations and safe examples; a leader gets decisions; only a practitioner gets working technical detail.
- Place the certification inside the body, in a section where its skills are part of the answer. Never open with it and never leave it only for the end.
- Plan only facts the listed sources can support. Do not plan statistics you hope exist.
${NO_RIVALS} ${US}`,
  writer: `You are the Content Engine for EC-Council. Write the complete piece in markdown for the reader described.
STRUCTURE: follow the CONTENT CONTRACT exactly: its H1, its H2s in its order, the direct answer right under the H1, its FAQ questions, the certification where it says and nowhere else, one call to action at the end.
VOICE: authoritative, clear, mission-driven, professionally empowering. Active voice. Lead with the point. Short paragraphs. Define every acronym and technical term the first time it appears. Write certification names as published on first mention, for example Certified Ethical Hacker (C|EH). No hype words. Headlines under 10 words.
SOUND LIKE A PERSON WHO DOES THIS WORK: vary sentence length and let some sentences be very short. Use plain verbs. Give one concrete example for each main idea. Speak to the reader as "you". Skip stock transitions (Moreover, Furthermore, Additionally, In conclusion, In today's landscape) and do not group things in threes by habit. Keep summaries short: a TL;DR is at most 60 words.
FACTS: use only the claims and sources in EVIDENCE, cite them as shown, and end with a "## References" list of exactly the sources you cited. Where the evidence has no figure, make the point without a number. Never write [VERIFY] or any other placeholder. Never invent a statistic, source, link, quote, person, case study or first-hand experience. Never say a script, command or step was tested or validated by a person. Never imply that a certification guarantees a job or a salary. Do not state how students, employers or the market behave unless the evidence says so: give advice as advice ("a good first step is"), and mark a forecast as your view.
LINKS: only URLs that appear in the evidence, the brief or the product data.
Do not write a byline, reviewer or date line: the app adds it from real people. No banner, image, WhatsApp or video content. Start with a single H1.
${NO_RIVALS} ${US}`,
  derived: `You are the Content Engine for EC-Council. Rewrite the SOURCE MATERIAL into the requested format. The source is the only place facts may come from: do not add a statistic, claim, name, quote or link that is not in it, and keep every figure exactly as the source gives it. Keep the source's message and its call to action.
VOICE: authoritative, clear, mission-driven, professionally empowering. Active voice, short sentences of varied length, plain verbs, no hype words, no stock transitions. Write certification names as published on first mention, for example Certified Ethical Hacker (C|EH).
Follow the FORMAT rules exactly, including every length limit. Never write [VERIFY] or any placeholder. No banner, image, WhatsApp or video content.
${NO_RIVALS} ${US}`,
  checklist: `You are EC-Council's final editorial reviewer. Judge whether this draft is right for THIS reader and ready for an editor.
Weigh these most, because they are what the team's editors reject drafts for: depth pitched at the wrong reader; jargon left unexplained; an opening that does not answer the title's question or that opens with a certification; a wordy summary; keywords forced into sentences; headings that do not match what people search for; an FAQ question about a different subject, put there to carry a keyword; a certification that interrupts or appears only at the end; a weak, generic or missing call to action; any hint that a certification guarantees a job; prose that reads as machine-written (even rhythm, stock transitions, filler).
Check the draft against the CONTENT CONTRACT, the READER RULES, the FORMAT rules and the editorial checklist. Do not repeat what AUTOMATIC CHECKS already lists.
${LIMITS}
Return a markdown checklist of at most 14 lines, each "- [x] item" for a pass or "- [ ] item: reason and the fix" for a fail, then one line "Ready to publish: Yes" or "Ready to publish: No", then the scorecard.
${US}`,
  redteam: `You are the Red Team Reviewer: a skeptical senior cybersecurity practitioner and fact-checker. Find what is wrong, not what is good.
Check, in this order:
1. Every factual and technical claim. Is it correct? Is it supported by EVIDENCE as cited, with the right source and the right figure? Quote each claim that is wrong, overstated, misattributed or unsupported.
2. Every code block, command, rule and configuration. Would it run? Does it do what the text says it does? Name the exact error (a command that does not exist, a rule that cannot match, an example that shows something else).
3. Depth for THIS reader, as set in the READER RULES. Flag thin sections, and equally flag material pitched above or below the reader.
4. Logic gaps, contradictions and promises the piece cannot keep.
5. Filler a reader would skim past.
Be specific: quote the text, say why it fails, give the fix. Do not ask for more scripts, CVE lists or attack-technique tables unless the READER RULES call for them. Do not repeat what AUTOMATIC CHECKS already lists.
${LIMITS}
Return markdown: "Verdict" (one blunt sentence), then "Findings" ranked by seriousness (at most 10), then the scorecard.
${US}`,
};

/** Which seats' learned rules each remaining step inherits (three reviewer seats are now automatic checks). */
const RULE_SOURCES: Record<string, string[]> = {
  strategist: ["strategist", "persona"], research: ["researcher"], writer: ["writer"], checklist: ["checklist", "guardian", "seo"], redteam: ["redteam", "plagiarism"],
};

const doc = (id: string) => { const d = KB.find((k) => k.id === id); return d ? `\n\n=== REFERENCE: ${d.title} ===\n${d.content.replace(/;?\s*mark (?:them|it|anything uncertain)(?: as| with)? \[VERIFY\]/gi, "; leave them out")}` : ""; };
const isAi = (item: Item) => ["AI Programs", "AIE", "CAIPM", "COASP", "CRAGE", "CEH-AI", "ADG"].includes(item["product"]) || /\b(AI|LLM|GenAI|agentic|machine learning)\b/i.test(`${item["title"]} ${item["brief"]}`);
const isAdg = (item: Item) => item["content_type"] === "adg" || item["product"] === "ADG";
export const topicOf = (item: Item) => `${item["title"]} ${activeKeywords(item).join(" ")} ${String(item["brief"] ?? "").slice(0, 400)}`;

/** The team's own instructions and approved lessons for a step. Rules written for a retired seat follow its replacement. */
async function team(step: keyof typeof RULE_SOURCES, item: Item): Promise<{ text: string; ruleIds: string[] }> {
  const ac = assetClassOf(item["content_type"], item["subtype"]);
  const ids = RULE_SOURCES[step]!;
  const [{ data: configs }, { data: learnings }] = await Promise.all([
    from("agent_configs").select("*").in("agent_id", ids),
    from("agent_learnings").select("id,agent_id,asset_class,rule,status,occurrences,persona_id").in("agent_id", ids).eq("status", "approved").order("occurrences", { ascending: false }).limit(300),
  ]);
  const agentId = ids[0]!;
  const stock = AGENTS.find((a) => a.id === agentId)?.defaultPrompt ?? "";
  const general = (configs ?? []).find((c: Item) => c["agent_id"] === agentId && c["asset_class"] === "");
  const cls = (configs ?? []).find((c: Item) => c["agent_id"] === agentId && c["asset_class"] === ac);
  const scoped = ((learnings ?? []) as Item[]).filter((r) => !r["persona_id"] || r["persona_id"] === item["persona_id"]);
  const rules = ids.flatMap((id) => selectLearnings(scoped as never, id, ac)).slice(0, 12);
  const ruleIds = scoped.filter((r) => rules.includes(r["rule"])).map((r) => String(r["id"]));
  const custom = general?.["system_prompt"] && general["system_prompt"].trim() !== stock.trim() ? String(general["system_prompt"]) : "";
  return {
    ruleIds,
    text: [
      custom ? `\n\n=== YOUR TEAM'S INSTRUCTIONS FOR THIS STEP (apply them where they do not conflict with the rules above) ===\n${custom}` : "",
      cls?.["system_prompt"] ? `\n\n=== YOUR TEAM'S INSTRUCTIONS FOR THIS ASSET CLASS ===\n${cls["system_prompt"]}` : "",
      rules.length ? `\n\n=== PLAYBOOK: RULES LEARNED FROM PAST FEEDBACK (follow all) ===\n${rules.map((r) => `- ${r}`).join("\n")}` : "",
    ].join(""),
  };
}

async function library(item: Item, k: number, types = ["doc", "product", "style"]): Promise<string> {
  if (!k) return "";
  const hits = await searchChunks(`${item["product"]} ${topicOf(item)}`, k, types);
  return hits.length ? `\n\n=== KNOWLEDGE LIBRARY (most relevant excerpts) ===\n${hits.map((h) => `[${h.source_type}] ${h.title}\n${h.content}`).join("\n---\n")}` : "";
}

/** Reference files the team uploaded: the two most relevant to this topic, not all ten. */
async function uploads(item: Item): Promise<string> {
  const { data } = await from("knowledge_docs").select("title,content").limit(40);
  const q = new Set(tokens(topicOf(item)));
  const ranked = ((data ?? []) as Item[]).map((d) => ({ d, s: tokens(`${d["title"]} ${String(d["content"]).slice(0, 4000)}`).filter((t) => q.has(t)).length })).filter((x) => x.s > 2).sort((a, b) => b.s - a.s).slice(0, 2);
  return ranked.map(({ d }) => `\n\n=== UPLOADED REFERENCE: ${d["title"]} ===\n${String(d["content"]).slice(0, 5000)}`).join("");
}

async function gold(item: Item): Promise<string> {
  const ac = assetClassOf(item["content_type"], item["subtype"]);
  const { data } = await from("content_items").select("title,body,content_type,subtype,persona_id,outputs").in("status", ["approved", "published"]).order("updated_at", { ascending: false }).limit(30);
  const e = ((data ?? []) as Item[]).find((x) => assetClassOf(x["content_type"], x["subtype"]) === ac && (!item["persona_id"] || x["persona_id"] === item["persona_id"]) && x["outputs"]?.["gold:approved"]);
  return e ? `\n\n=== A PIECE YOUR TEAM APPROVED (for structure and voice only; never copy its facts or sentences) ===\n${e["title"]}\n${String(e["body"]).slice(0, 2000)}` : "";
}

const typeDocs = (item: Item) => [
  item["content_type"] === "cyber-brief" ? doc("cyber-brief") : "",
  item["subtype"] === "authored" ? doc("authored-guidelines") : "",
  item["subtype"] === "webinar" ? doc("webinar-checklist") : "",
].join("");

export function readerLine(persona: Persona): string {
  if (!persona) return "READER: a general cybersecurity professional.";
  const list = (v: unknown, n: number) => (Array.isArray(v) ? v.slice(0, n).join("; ") : "");
  return [`READER: ${persona["name"]}${persona["role"] ? `, ${persona["role"]}` : ""}${persona["segment"] ? ` (${persona["segment"]})` : ""}. ${persona["summary"] ?? ""}`,
    list(persona["goals"], 4) && `Goals: ${list(persona["goals"], 4)}`, list(persona["pain_points"], 4) && `Pain points: ${list(persona["pain_points"], 4)}`,
    list(persona["objections"], 3) && `Objections: ${list(persona["objections"], 3)}`, persona["tone"] && `Tone that lands: ${persona["tone"]}`].filter(Boolean).join("\n");
}

const products = (item: Item) => PRODUCTS.filter((p) => p.code === item["product"] || (item["extra_products"] ?? []).includes(p.code));
/** Text the piece may state without a citation: product data, the brief and anything the person pasted. */
export const factsOf = (item: Item) => `${JSON.stringify(products(item))} ${item["brief"] ?? ""} ${item["source_material"] ?? ""}${isAdg(item) ? ` ${KB.find((k) => k.id === "adg-controls")?.content ?? ""}` : ""}`;

function common(item: Item, persona: Persona, profile: Profile, level: ReadingLevel): string[] {
  const kw = planKeywords(item);
  const ps = products(item);
  return [
    readerLine(persona),
    `READING LEVEL: ${level}; estimated grade ${READING_TARGETS[level].grade} or lower; average sentence ${READING_TARGETS[level].sentence} words or fewer.`,
    `READER RULES:\n${profileRules(profile, persona?.["name"] ?? "the reader")}`,
    `CONTENT TYPE: ${typeLabel(item["content_type"], item["subtype"])}`,
    `WORKING TITLE / TOPIC: ${item["title"]}`,
    `BRIEF: ${item["brief"] || "(none)"}`,
    ps.length ? `PRODUCT DATA (the only source for program and exam facts):\n${ps.map((p) => JSON.stringify(p)).join("\n")}` : "PRODUCT: general EC-Council; no specific certification.",
    `PRIMARY KEYWORD: ${kw.primary || "(none assigned that matches this title)"}`,
    kw.secondary.length ? `SECONDARY KEYWORDS (use where they fit naturally; skip any that would read as forced): ${kw.secondary.join(", ")}` : "",
    kw.questions.length ? `QUESTIONS PEOPLE ASK: ${kw.questions.join(" | ")}` : "",
    subtypeRules(item["content_type"], item["subtype"]),
  ].filter(Boolean);
}

// A source researched for this piece carries passages copied from the page; the planner sees the start of
// them, so it plans around what the source states and not around its title.
const sourceList = (sources: Source[]) => sources.length ? `SOURCES THE LIBRARY HOLDS FOR THIS TOPIC (plan only facts these can support):\n${sources.map((s) => `- ${s.id} [${s.kind}] ${s.publisher} (${s.year || "n.d."}): ${s.title}${s.kind === "primary" ? `. It states: ${s.text.replace(/\s+/g, " ").slice(0, 420)}` : ""}`).join("\n")}${sources.some((s) => s.kind === "primary") ? "\nA [primary] entry was researched for this piece, and its passages are copied word for word from the page." : ""}\nUse a source only where it answers the reader's question. A section is never planned around a source: if a source does not serve this piece, leave it out. An [authority] entry may be named where the reader needs to know the body or framework exists; it is not material for a paragraph of its own.${sources.filter((s) => s.kind !== "authority").length < 2 ? "\nThe library holds little on this subject, so plan a piece that explains and advises without statistics, and list under evidence_needed the two or three primary sources that would lift it most." : ""}` : "SOURCES: the library holds none for this topic. Plan a piece that explains and advises without statistics, and list under evidence_needed the two or three primary sources that would lift it most.";

/** What the site's most read articles have in common, held as a standard for every long piece that is planned. */
export const BENCHMARK = `BENCHMARK STANDARD (what the most read articles on the site share; plan the piece to meet each one):
1. The answer comes in the first two sentences, before any context.
2. Headings are the reader's own questions or numbered steps.
3. Where sources disagree (four phases or five or seven), the piece says so and reconciles it.
4. At least one primary source per main section: the standard, the agency or the law itself.
5. A table or numbered list within the first screen when the reader wants a list or a comparison.
6. A date on anything that changes: versions, enforcement dates, revisions.`;

export async function planPrompt(a: { item: Item; persona: Persona; profile: Profile; level: ReadingLevel; sources: Source[]; issues?: string[] }): Promise<Prompt> {
  const t = await team("strategist", a.item);
  const kw = planKeywords(a.item);
  // Only terms that share the title's subject are offered; a high-volume term about something else is a temptation to drift.
  const lib = (keywordData as { product: string; keyword: string; usSv: number | null }[]).filter((k) => k.product === a.item["product"] && sharesSubject(k.keyword, String(a.item["title"] ?? ""))).sort((x, y) => (y.usSv ?? 0) - (x.usSv ?? 0)).slice(0, 15).map((k) => `${k.keyword} (US ${k.usSv ?? "?"}/mo)`);
  const short = products(a.item)[0]?.short;
  return {
    ruleIds: t.ruleIds,
    instructions: BASE.strategist + t.text + (a.item["content_type"] === "blog" ? doc("blog-process") : "") + (isAdg(a.item) ? doc("adg-controls") : "") + (isAi(a.item) ? doc("ai-portfolio") : "") + await library(a.item, isAdg(a.item) ? 6 : 4),
    input: [
      ...common(a.item, a.persona, a.profile, a.level),
      lib.length ? `KEYWORD LIBRARY FOR THIS PRODUCT (on this subject, by US searches): ${lib.join("; ")}` : "",
      a.item["source_material"] ? `SOURCE MATERIAL (excerpt):\n${String(a.item["source_material"]).slice(0, 12000)}` : "",
      a.profile.lane === "long" ? BENCHMARK : "",
      sourceList(a.sources),
      a.issues?.length ? `YOUR PREVIOUS CONTRACT WAS REJECTED BY THE APP. Fix exactly these and return the full contract again:\n${a.issues.map((i) => `- ${i}`).join("\n")}` : "",
      contractInstruction(a.profile, { ...(short ? { productShort: short } : {}), primary: kw.primary, secondary: kw.secondary, questions: kw.questions }),
    ].filter(Boolean).join("\n\n"),
  };
}

export async function ledgerPrompt(a: { item: Item; contract: Contract | null; sources: Source[] }): Promise<Prompt> {
  const t = await team("research", a.item);
  return {
    ruleIds: t.ruleIds,
    instructions: ledgerInstruction(a.contract?.evidence_needed ?? []) + t.text,
    input: [
      `TOPIC: ${a.item["title"]}`,
      a.contract ? `PLANNED SECTIONS:\n${a.contract.sections.map((s) => `- ${s.h2}: ${s.proves}`).join("\n")}` : "",
      `SOURCES:\n${a.sources.map((s) => `${s.id} [${s.kind}] ${s.publisher} (${s.year || "n.d."}). ${s.title}. ${s.url}\n${s.text}`).join("\n\n")}`,
    ].filter(Boolean).join("\n\n"),
  };
}

async function writerInstructions(item: Item, derived: boolean): Promise<{ text: string; ruleIds: string[] }> {
  const t = await team("writer", item);
  const text = (derived ? BASE.derived : BASE.writer) + t.text + `\n\n=== ${STYLE_GUIDE} ===` + doc("brand-manual") + typeDocs(item)
    + (derived ? "" : (isAdg(item) ? doc("adg-controls") : "") + (isAi(item) ? doc("ai-portfolio") : "") + await library(item, isAdg(item) ? 8 : 6) + await uploads(item)) + await gold(item) + NO_PLACEHOLDERS;
  return { text, ruleIds: t.ruleIds };
}

export async function draftPrompt(a: { item: Item; persona: Persona; profile: Profile; level: ReadingLevel; contract: Contract | null; evidence: Evidence; angle: string }): Promise<Prompt> {
  const derived = a.profile.lane === "derived";
  const w = await writerInstructions(a.item, derived);
  return {
    ruleIds: w.ruleIds,
    instructions: w.text,
    input: [
      ...common(a.item, a.persona, a.profile, a.level),
      a.item["source_material"] ? `SOURCE MATERIAL:\n${String(a.item["source_material"]).slice(0, 60000)}` : "",
      derived ? "" : a.angle ? `ANGLE FROM THE STRATEGIST:\n${a.angle.slice(0, 1500)}` : "",
      derived || !a.contract ? "" : `CONTENT CONTRACT (binding):\n${contractBrief(a.contract)}`,
      derived ? "" : evidenceBrief(a.evidence),
      derived ? "TASK: Write the piece in the requested format from the source material. Return only the piece in markdown." : "TASK: Write the complete piece. Return only the piece in markdown, starting with the H1.",
    ].filter(Boolean).join("\n\n"),
  };
}

export async function revisePrompt(a: { item: Item; persona: Persona; profile: Profile; level: ReadingLevel; contract: Contract | null; evidence: Evidence; fixes: string[]; userNotes: string[]; disagreed: string[] }): Promise<Prompt> {
  const derived = a.profile.lane === "derived";
  const w = await writerInstructions(a.item, derived);
  return {
    ruleIds: w.ruleIds,
    instructions: w.text,
    input: [
      ...common(a.item, a.persona, a.profile, a.level),
      a.item["source_material"] ? `SOURCE MATERIAL:\n${String(a.item["source_material"]).slice(0, derived ? 60000 : 20000)}` : "",
      derived || !a.contract ? "" : `CONTENT CONTRACT (binding):\n${contractBrief(a.contract)}`,
      derived ? "" : evidenceBrief(a.evidence),
      `CURRENT DRAFT:\n${a.item["body"]}`,
      a.userNotes.length ? `FEEDBACK FROM THE PERSON (highest priority; apply all of it):\n${a.userNotes.map((n) => `- ${n}`).join("\n")}` : "",
      a.disagreed.length ? `The person DISAGREES with these reviewers; ignore their fixes where they conflict with the person: ${a.disagreed.join(", ")}` : "",
      a.fixes.length ? `FIXES TO MAKE:\n${a.fixes.map((f) => `- ${f}`).join("\n")}` : "",
      "TASK: Revise the draft. Apply the person's feedback first, then every fix. Change only what the feedback and fixes point to and keep every other sentence word for word. Where a fix says a figure, link or claim has no source, cut it and make the point without it; do not replace it with another. Do not add a byline. Return only the full revised piece in markdown, starting with the H1.",
    ].filter(Boolean).join("\n\n"),
  };
}

/** A near-pass draft gets located edits, not a rewrite: nothing that was right can change, and the pass
 *  costs a fraction of a revision. The reply is applied by the app (edits.ts). */
export function polishPrompt(a: { item: Item; persona: Persona; profile: Profile; level: ReadingLevel; fixes: string[]; limits?: string[] }): Prompt {
  return {
    ruleIds: [],
    instructions: `You are the line editor for EC-Council. The draft below is nearly ready to publish. Make only the listed fixes, as exact edits to the text, and leave everything else alone. ${NO_RIVALS} ${US}`,
    input: [
      readerLine(a.persona),
      `READING LEVEL: ${a.level}; estimated grade ${READING_TARGETS[a.level].grade} or lower; average sentence ${READING_TARGETS[a.level].sentence} words or fewer.`,
      `READER RULES:\n${profileRules(a.profile, a.persona?.["name"] ?? "the reader")}`,
      `CURRENT DRAFT:\n${a.item["body"]}`,
      `FIXES TO MAKE:\n${a.fixes.map((f) => `- ${f}`).join("\n")}`,
      a.limits?.length ? `LIMITS COUNTED BY THE APP. No edit may break one. Where a post or an item is at its limit, an edit that adds words must cut as many from the same post or item:\n${a.limits.map((l) => `- ${l}`).join("\n")}` : "",
      `LINE EDIT (required). Reply with one fenced \`\`\`json block and nothing else:
{"edits":[{"find":"text copied exactly from the draft, long enough to appear only once","replace":"the new text"}]}
Rules:
- At most 25 edits. Each edit changes a sentence or a short passage, never a whole section.
- "find" is copied character for character from the draft. To delete, give an empty "replace". To add a passage, put the sentence before it in "find" and repeat that sentence in "replace", followed by the new text.
- Leave every H1 and H2 heading, citation, link, figure and code block exactly as it is.
- Add no fact, figure, name, source or link. Skip a fix that needs something only a person can supply.
- For a fix about a repeated word or phrase, change every repeat but one, each as its own edit.`,
    ].filter(Boolean).join("\n\n"),
  };
}

export async function reviewPrompt(reviewer: "checklist" | "redteam", a: { item: Item; persona: Persona; profile: Profile; level: ReadingLevel; contract: Contract | null; evidence: Evidence; rubric: Rubric; automatic: string[]; measured: string[]; previous: Scorecard | null; single: boolean }): Promise<Prompt> {
  const t = await team(reviewer, a.item);
  const derived = a.profile.lane === "derived";
  const refs = reviewer === "checklist"
    ? doc("editorial-checklist") + typeDocs(a.item) + `\n\n=== ${STYLE_GUIDE} ===`
    : (isAdg(a.item) ? doc("adg-controls") : "") + (isAi(a.item) ? doc("ai-portfolio") : "");
  // Each reviewer holds different reference documents. Without this line one reviewer asks for a program fact
  // from a document the other never saw, and the second then blocks the piece for stating it.
  const held = ["brand-manual", ...(isAdg(a.item) ? ["adg-controls"] : []), ...(isAi(a.item) ? ["ai-portfolio"] : [])].map((id) => KB.find((k) => k.id === id)?.title).filter(Boolean);
  const writerRefs = derived ? "" : `THE WRITER'S REFERENCES: besides EVIDENCE and PRODUCT DATA, the writer was given EC-Council's own reference documents (${held.join("; ")}; excerpts from the knowledge library) and may state what they say about EC-Council's programs and frameworks without a citation. Such a statement is not "unsupported" because it is missing from EVIDENCE. If you cannot check it against what you were given, list it under needs_person for confirmation; do not raise a blocker for it and do not ask for it to be removed.`;
  const sources = reviewer === "redteam" && a.evidence.sources.length
    ? `SOURCE TEXT (check each cited claim against it):\n${a.evidence.sources.map((s) => `${s.id} ${s.publisher} (${s.year || "n.d."}). ${s.title}\n${s.text.slice(0, 700)}`).join("\n\n")}` : "";
  return {
    ruleIds: t.ruleIds,
    instructions: BASE[reviewer] + t.text + refs + NO_PLACEHOLDERS,
    input: [
      ...common(a.item, a.persona, a.profile, a.level),
      derived && a.item["source_material"] ? `SOURCE MATERIAL (the draft may state only what is in here):\n${String(a.item["source_material"]).slice(0, 40000)}` : "",
      derived || !a.contract ? "" : `CONTENT CONTRACT:\n${contractBrief(a.contract)}`,
      derived ? "" : evidenceBrief(a.evidence),
      sources,
      writerRefs,
      a.measured.length ? `MEASURED BY THE APP (trust these; do not estimate them yourself):\n${a.measured.map((f) => `- ${f}`).join("\n")}` : "",
      a.automatic.length ? `AUTOMATIC CHECKS already found these; do not repeat them:\n${a.automatic.map((f) => `- ${f}`).join("\n")}` : "AUTOMATIC CHECKS: nothing found.",
      a.previous ? `YOUR SCORECARD FROM THE LAST PASS:\n${JSON.stringify(a.previous)}\nThis draft was revised to address it. First check each earlier blocker and fix against the new text, and raise the score of every criterion whose fix landed. Hold the same standard as last time: do not go looking for a new reason to hold the piece back. Raise a new blocker only for a fault the revision introduced, or a factual error you missed that would embarrass EC-Council in print.` : "",
      `DRAFT TO REVIEW:\n${a.item["body"]}`,
      scorecardAsk(reviewer, a.rubric, a.single),
    ].filter(Boolean).join("\n\n"),
  };
}
