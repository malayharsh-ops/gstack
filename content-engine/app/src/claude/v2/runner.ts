// The run loop of the restructured engine. It lives outside any page, so moving around the app does not
// stop a run, and every stage boundary is saved, so a closed tab or a usage limit costs one stage, not
// the piece. Order: plan (a contract the app validates) -> evidence -> draft -> automatic checks (and
// one repair) -> two model reviewers -> revise -> distribution. People are asked only for what a model
// must not make up: a real byline, an expert's sign-off on code, and sources the library does not hold.
// When the library is thin for a piece, the run stops before any model call and asks whether to have
// Claude Code find primary sources first (piece-research.ts); it carries on by itself when they arrive.
import { assetClassOf } from "@/data/rubrics";
import { aggregate, decide, parseScorecard, type Scorecard } from "@/lib/scoring";
import { readingLevel, type ReadingLevel } from "@/lib/editorial";
import type { LintIssue } from "@/lib/brand-lint";
import { observeRule } from "@/lib/learning";
import { from, supabase } from "../supabase-shim";
import { AiError, claude, hooks, lastAiError, type Effort, type Tier } from "../ai";
import { searchChunks } from "../kb-local";
import { standingSources, type Authority } from "../authority";
import { deriveProfile, type Profile } from "./profile";
import { contractBrief, parseContract, repairContract, validateContract, briefOf, type Contract, type Issue } from "./contract";
import { buildPack, evidenceReport, onSubject, parseLedger, publisherOf, subjectOf, suppliedSources, yearIn, type Evidence, type Source } from "./evidence";
import { isProductPage } from "../product-pages";
import { canWaive, ctaPage, deterministicCards, findingKey, fixList, listingReport, measured, productNames, runGates, type Finding, type GateInput, type GateReport } from "./gates";
import { holdToContract, rubricFor } from "./rubric";
import { applyEdits, parseEdits } from "./edits";
import { checkFormat } from "./format";
import { planKeywords, stems } from "./keywords";
import { draftPrompt, factsOf, ledgerPrompt, planPrompt, polishPrompt, readerLine, reviewPrompt, revisePrompt, topicOf, type Item, type Persona, type Prompt } from "./prompts";
import { ENOUGH_SOURCES, RESEARCHED_TYPES, arrived, jobState, latestPieceJob, pieceChunks, tagOf, type PieceJob } from "./piece-research";

export type Cursor = "plan" | "research" | "draft" | "precheck" | "review" | "revise" | "post" | "learn" | "done";
export type RunStatus = "running" | "paused" | "failed" | "done" | "stopped" | "awaiting-outline" | "awaiting-research";
export type Mode = "full" | "review" | "revise";
export type StepMark = "running" | "done" | "error" | "skipped";
export interface CallRecord { label: string; pass: number; tier: Tier; effort: Effort; inChars: number; outChars: number; ms: number }
export interface RunState {
  item_id: string; owner: string; status: RunStatus; mode: Mode; cursor: Cursor; pass: number; note: string; error: string | null;
  started_at: string; heartbeat_at: string; finished_at: string | null;
  steps: Record<string, StepMark>; done: string[]; warnings: string[]; calls: CallRecord[];
  fix_tried: boolean; refresh_plan: boolean; pause_outline: boolean; outline_approved: boolean; waited: boolean; learned: boolean; revised?: boolean;
  /** The person chose to write this piece without waiting for researched sources. */
  skip_research?: boolean; fix_rules?: string[]; fix_stuck?: string[]; polish?: boolean; outcome: "" | "pass" | "stop";
}
export const STAGE_LABEL: Record<Cursor, string> = { plan: "Planning", research: "Gathering evidence", draft: "Drafting", precheck: "Automatic checks", review: "Review", revise: "Revising", post: "Distribution pack", learn: "Learning", done: "Done" };
/** Timings are data so tests can shorten them. */
export const timing = { heartbeatMs: 20_000, staleMs: 80_000, rateWaitMs: 60_000, resumeWindowMs: 24 * 3600_000 };
/** "ask": a long piece with a thin library stops and asks whether to find sources first. "skip": it is written without them. */
/** secondReader "when-needed": the Red Team reads a long piece only when the first reviewer found a blocker or
 *  scored it under the pass mark. "always": both reviewers read every pass. */
export const prefs: { pauseOutline: boolean; research: "ask" | "skip"; secondReader: "when-needed" | "always" } = { pauseOutline: false, research: "ask", secondReader: "when-needed" };
const PREFS_ID = "run";
/** The two run preferences are kept in the app database, so they survive a reload. */
export async function loadPrefs() {
  const { data } = await from("app_prefs").select("*").eq("id", PREFS_ID).maybeSingle();
  if (data) { prefs.pauseOutline = !!data.pause_outline; prefs.research = data.research === "skip" ? "skip" : "ask"; prefs.secondReader = data.second_reader === "always" ? "always" : "when-needed"; }
  return prefs;
}
export async function savePrefs() { await from("app_prefs").upsert({ id: PREFS_ID, pause_outline: prefs.pauseOutline, research: prefs.research, second_reader: prefs.secondReader }); }

const OWNER = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const controllers = new Map<string, AbortController>();
const now = () => new Date().toISOString();
const EMPTY: Evidence = { sources: [], claims: [], gaps: [], notes: "" };
const parse = <T,>(s: string | undefined, fallback: T): T => { try { return s ? (JSON.parse(s) as T) : fallback; } catch { return fallback; } };

export const isRunningHere = (itemId: string) => controllers.has(itemId);
/** A run marked running whose owner stopped reporting was cut off (closed tab, lost connection). */
export const isStale = (r: RunState, at = Date.now()) => r.status === "running" && !controllers.has(r.item_id) && at - Date.parse(r.heartbeat_at) > timing.staleMs;
export const canResume = (r: RunState | null) => !!r && !controllers.has(r.item_id) && (isStale(r) || ["paused", "failed", "stopped", "awaiting-outline", "awaiting-research"].includes(r.status));

export async function readRun(itemId: string): Promise<RunState | null> {
  const { data } = await from("run_state").select("*").eq("item_id", itemId).maybeSingle();
  return (data as RunState | null) ?? null;
}

interface Live { state: RunState; signal: AbortSignal; save: () => Promise<void> }
interface Ctx { item: Item; persona: Persona; level: ReadingLevel; profile: Profile; contract: Contract | null; evidence: Evidence; outputs: Record<string, string>; ac: string; passNo: number }

async function load(itemId: string): Promise<Ctx> {
  const { data: item, error } = await from("content_items").select("*").eq("id", itemId).single();
  if (error || !item) throw new Error("This piece no longer exists.");
  const { data: persona } = item.persona_id ? await from("personas").select("*").eq("id", item.persona_id).maybeSingle() : { data: null };
  const level = readingLevel(persona?.reading_level);
  const outputs = (item.outputs ?? {}) as Record<string, string>;
  const profile = deriveProfile({ type: item.content_type, subtype: item.subtype, level, brief: item.brief ?? "", title: item.title ?? "", primaryKeyword: planKeywords(item).primary, product: item.product ?? "" });
  return { item, persona: persona ?? null, level, profile, contract: parse<Contract | null>(outputs["v2:contract"], null), evidence: parse<Evidence>(outputs["v2:evidence"], EMPTY), outputs, ac: assetClassOf(item.content_type, item.subtype), passNo: (item.pass_no ?? 0) + 1 };
}

async function merge(itemId: string, outputs: Record<string, string>, scorecards: Record<string, unknown> = {}) {
  const { error } = await supabase.rpc("merge_item_outputs", { _id: itemId, _outputs: outputs, _scorecards: scorecards });
  if (error) throw new Error(error.message);
}

export const signedOff = (outputs: Record<string, string>) => parse<{ ids: string[] }>(outputs["v2:signoff"], { ids: [] }).ids ?? [];
export interface Waiver { key: string; rule: string; message: string; reason: string; by: string; at: string }
export const waivers = (outputs: Record<string, string>) => parse<Waiver[]>(outputs["v2:waivers"], []) ?? [];

/** The automatic checks for a piece as it stands, from what is stored with it. */
export function gateInput(item: Item, level: unknown): GateInput {
  const outputs = (item["outputs"] ?? {}) as Record<string, string>;
  const lv = readingLevel(level);
  const kw = planKeywords(item);
  const contract = parse<Contract | null>(outputs["v2:contract"], null);
  // Only keywords that match the title are checked for. With none assigned, the outline's own choice stands in.
  const keywords = [kw.primary || contract?.primary_keyword || "", ...kw.secondary, ...kw.questions].filter(Boolean);
  const profile = deriveProfile({ type: item["content_type"], subtype: item["subtype"], level: lv, brief: item["brief"] ?? "", title: item["title"] ?? "", primaryKeyword: kw.primary, product: item["product"] ?? "" });
  return { body: item["body"] ?? "", contentType: item["content_type"], subtype: item["subtype"] ?? "", keywords, title: item["title"] ?? "", product: item["product"] ?? "", extraProducts: item["extra_products"] ?? [], readingLevel: lv, profile, contract, evidence: parse<Evidence>(outputs["v2:evidence"], EMPTY), facts: factsOf(item), source: String(item["source_material"] ?? ""), signedOff: signedOff(outputs), waived: waivers(outputs).map((w) => w.key) };
}
export const gatesFor = (item: Item, level: unknown): GateReport => runGates(gateInput(item, level));
const gates = (c: Ctx) => gatesFor(c.item, c.level);

/** The same checks in the shape the article page and the approval step read. A blocker of either kind
 *  (something to fix, or something only a person can supply) holds publication. */
export function publishIssues(item: Item, level: unknown): LintIssue[] {
  return gatesFor(item, level).findings.map((f) => ({ rule: f.rule as LintIssue["rule"], severity: f.severity, line: 0, excerpt: f.excerpt ?? "", message: f.kind === "human" ? `Needs a person: ${f.message}` : f.message }));
}

/** How much of a stored passage set a source carries. Passages researched for the piece are all kept. */
const PRIMARY_TEXT = 3200, LIBRARY_TEXT = 1200;

/** Everything the piece may cite: links in the brief, passages the worker researched for this piece,
 *  research briefs and library snippets that are about this piece's subject, and the standing authority
 *  list (for what a framework or body is, never for figures). The page has no web access. A library with
 *  nothing on the subject yields an empty list; the piece is then planned without statistics and the
 *  person is told which sources would lift it. */
export async function gatherSources(item: Item): Promise<Source[]> {
  const topic = `${item["product"] ?? ""} ${topicOf(item)}`;
  const title = String(item["title"] ?? "");
  // Passages researched for this piece were chosen for it, so they skip the on-subject filter, like pasted links.
  const researched = await pieceChunks(String(item["id"] ?? ""));
  const found = (await searchChunks(topic, 40, ["research", "snippet", "archive"])).filter((h) => h.url);
  const floor = (found[0]?.similarity ?? 0) * 0.35;
  const hits = onSubject(title, found.map((h) => ({ ...h, text: h.content.slice(0, LIBRARY_TEXT) }))).filter((h) => h.similarity >= floor).slice(0, 10);
  const publisher = (h: { url: string; tags: unknown }) => publisherOf(h.url, tagOf(h.tags, "source").replace(/\s*\(.*\)\s*$/, ""));
  const year = (h: { tags: unknown; created_at?: string }, fallback = true) => yearIn(tagOf(h.tags, "date")) || (fallback ? yearIn(h.created_at || "") : "");
  const { data: rows } = await from("authority_sources").select("name,url,category").limit(200);
  // One entry per site, so a source the team also added cannot take two of the three places below.
  const standing = standingSources((rows ?? []) as Authority[]);
  const subject = new Set(subjectOf(title));
  const need = Math.min(2, subject.size);
  const relevant = !subject.size ? [] : standing.map((a) => ({ a, s: stems(`${a.name} ${a.use_for ?? ""}`).filter((t) => subject.has(t)).length })).filter((x) => x.s >= need).sort((x, y) => y.s - x.s).slice(0, 3);
  return buildPack([
    ...suppliedSources(`${item["brief"] ?? ""}\n${item["source_material"] ?? ""}`),
    // The year a page was fetched is not the year it was published: a researched source without a stated year is cited as n.d.
    ...researched.map((h) => ({ kind: "primary" as const, title: h.title, publisher: publisher(h), url: h.url, year: year(h, false), text: h.content.slice(0, PRIMARY_TEXT) })),
    ...hits.map((h) => ({ kind: h.source_type as Source["kind"], title: h.title, publisher: publisher(h), url: h.url, year: year(h), text: h.text })),
    ...relevant.map(({ a }) => ({ kind: "authority" as const, title: a.name, publisher: publisherOf(a.url), url: a.url, year: "", text: `${a.name}. ${a.use_for ?? a.category}` })),
  ], 14);
}

const clean = (text: string) => {
  let t = text.trim().replace(/^```(?:markdown|md)?\s*\n([\s\S]*?)\n```\s*$/i, "$1").trim();
  const h1 = t.search(/^#\s+\S/m);
  if (h1 > 0 && h1 < 600) t = t.slice(h1);
  return t;
};
const wordCount = (md: string) => (md.match(/[A-Za-z0-9][A-Za-z0-9'|-]*/g) ?? []).length;

async function digest(s: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const mark = (run: Live, step: string, m: StepMark) => { run.state.steps = { ...run.state.steps, [step]: m }; };
const go = (run: Live, cursor: Cursor) => { run.state.cursor = cursor; run.state.done = []; };
const stop = (run: Live) => { if (run.signal.aborted) throw new AiError("aborted", "Stopped."); };

/** One labelled model call, with its usage recorded on the piece. */
async function ask(run: Live, label: string, p: Prompt, tier: Tier, effort: Effort, passNo: number): Promise<string> {
  stop(run);
  const started = Date.now();
  const { text, usage } = await hooks.wrap(label, passNo, () => claude(p.instructions, p.input, { tier, effort, signal: run.signal }));
  if (!text.trim()) throw new AiError("upstream", "Claude returned an empty reply for this step. Resume to retry it.");
  const seat = label === "revise" || label === "fix" || label === "polish" ? "writer" : label;
  run.state.calls = [...run.state.calls, { label, pass: passNo, tier, effort, inChars: usage.inputChars, outChars: usage.outputChars, ms: Date.now() - started }];
  await merge(run.state.item_id, { [`provider:${seat}`]: "claude", [`usage:${label === "fix" || label === "polish" ? "revise" : label}`]: JSON.stringify({ provider: "claude", model: usage.model, tokensIn: Math.ceil(usage.inputChars / 4), tokensOut: Math.ceil(usage.outputChars / 4), costUsd: 0, durationMs: Date.now() - started, ruleIds: p.ruleIds, passNo }) });
  return text;
}

/** A step kept from the original pipeline (plain-language pass, distribution, repurposing, learning). */
async function legacy(run: Live, step: string, passNo: number, required = false): Promise<boolean> {
  stop(run);
  mark(run, step, "running");
  await run.save();
  const { runAgentStep } = await import("@/lib/pipeline.functions");
  lastAiError.value = null;
  const started = Date.now();
  const usageOf = async () => String(((await from("content_items").select("outputs").eq("id", run.state.item_id).single()).data?.outputs ?? {})[`usage:${step}`] ?? "");
  const before = await usageOf();
  const r = await hooks.wrap(step, passNo, () => runAgentStep({ data: { itemId: run.state.item_id, step } }) as Promise<{ ok: boolean; error?: string }>);
  if (r.ok) {
    mark(run, step, "done");
    // These steps decide for themselves whether a model call is needed; the meter counts only the ones that made one.
    const after = await usageOf();
    const u = parse<{ tokensIn?: number; tokensOut?: number }>(after, {});
    if (after && after !== before) run.state.calls = [...run.state.calls, { label: step, pass: passNo, tier: "default", effort: "low", inChars: (u.tokensIn ?? 0) * 4, outChars: (u.tokensOut ?? 0) * 4, ms: Date.now() - started }];
    return true;
  }
  const e = lastAiError.value as AiError | null;
  if (e && ["aborted", "usage_limit", "rate_limited", "not_granted"].includes(e.code)) throw e;
  mark(run, step, "error");
  if (required) throw new Error(r.error ?? `${step} failed.`);
  run.state.warnings = [...run.state.warnings, `${step}: ${r.error ?? "failed"} (skipped; the run continued)`];
  return false;
}

async function setBody(c: Ctx, body: string) {
  const h1 = c.profile.lane === "long" ? body.match(/^#\s+(.+)$/m)?.[1]?.trim() : undefined;
  const { error } = await from("content_items").update({ body, status: "draft", scorecards: {}, ...(h1 ? { title: h1 } : {}), updated_at: now() }).eq("id", c.item.id);
  if (error) throw new Error(error.message);
}

const readerNote = (c: Ctx) => `${readerLine(c.persona)}\n\n**How this piece is pitched** (set by the app from the reader, the format and the brief; enforced by the automatic checks)\n\n- Lane: ${c.profile.lane === "long" ? "planned, evidenced and reviewed" : "rewritten from your source text"}\n- Depth: ${c.profile.depth}\n- Search intent: ${c.profile.intent}\n- Code: ${c.profile.code.blocks ? `up to ${c.profile.code.blocks} blocks of ${c.profile.code.lines} lines` : "none"}\n- Length: ${c.profile.words ? `${c.profile.words[0] || "up to"}${c.profile.words[0] ? " to " : " "}${c.profile.words[1]} words` : "set by the format"}\n\n_Automatic step, no model call._`;

/** True when a piece would be written without statistics: fewer on-subject sources than a cited piece needs. */
export const thin = (sources: Source[]) => sources.filter((s) => s.kind !== "authority").length < ENOUGH_SOURCES;
export const researchable = (item: Item, profile: Profile) => profile.lane === "long" && RESEARCHED_TYPES.includes(String(item["content_type"]));
function waitNote(at: ReturnType<typeof jobState>, sources: Source[], job: PieceJob | null): string {
  const held = sources.filter((s) => s.kind !== "authority").length;
  if (at === "queued") return "Sources requested. Claude Code finds and checks primary sources for this piece, and the run carries on by itself when they arrive.";
  if (at === "running") return "Claude Code is finding and checking primary sources for this piece. The run carries on by itself when they arrive.";
  if (at === "done") return "The sources are arriving. The run carries on in a moment.";
  if (at === "failed") return `The research request did not finish${job?.error ? `: ${job.error.replace(/[.\s]+$/, "")}` : ""}. Ask again, or write the piece without statistics.`;
  return `The library holds ${held ? "one source" : "no source"} on this subject. Have Claude Code find primary sources first, or write the piece without statistics.`;
}

// ---------------------------------------------------------------- stages

async function plan(run: Live): Promise<void | "halt"> {
  const c = await load(run.state.item_id);
  if (c.profile.lane === "derived") {
    mark(run, "strategist", "skipped"); mark(run, "researcher", "skipped"); mark(run, "persona", "done");
    await merge(c.item.id, { persona: readerNote(c), "v2:profile": JSON.stringify(c.profile) });
    return go(run, "draft");
  }
  let sources = await gatherSources(c.item);
  // A cited format with a thin library stops here, before any model call. A finished research request
  // settles it whatever it found, and so does the person's choice to write without sources.
  if (researchable(c.item, c.profile) && thin(sources) && !run.state.skip_research) {
    const job = await latestPieceJob(String(c.item.id));
    const at = jobState(job);
    if (at !== "done" || !(await arrived(job!))) {
      run.state.status = "awaiting-research";
      run.state.note = waitNote(at, sources, job);
      return "halt";
    }
    // The worker has finished: read the library once more, in case its passages landed a moment ago.
    sources = await gatherSources(c.item);
  }
  mark(run, "strategist", "running");
  await run.save();
  const key = await digest(JSON.stringify([c.item.title, c.item.brief, c.item.product, c.item.extra_products, c.item.keywords, c.item.source_material, c.persona, c.profile, sources.map((s) => s.url)]));
  const out: Record<string, string> = { persona: readerNote(c), "v2:profile": JSON.stringify(c.profile) };
  if (run.state.refresh_plan || !c.contract || c.outputs["v2:planKey"] !== key) {
    const names = productNames(c.item.product ?? "", c.item.extra_products ?? []);
    const check = (k: Contract | null): Issue[] => k ? validateContract(k, c.profile, { primaryKeyword: planKeywords(c.item).primary, productNames: names }) : [{ rule: "shape", severity: "blocker", message: "No content contract JSON block was returned." }];
    const base = { item: c.item, persona: c.persona, profile: c.profile, level: c.level, sources };
    let text = await ask(run, "strategist", await planPrompt(base), "complex", "low", c.passNo);
    let contract = parseContract(text);
    contract = contract ? repairContract(contract, c.profile) : null;
    let issues = check(contract);
    if (issues.some((i) => i.severity === "blocker")) {
      // One retry, told exactly what the app rejected. Never a loop.
      const second = await ask(run, "strategist", await planPrompt({ ...base, issues: issues.filter((i) => i.severity === "blocker").map((i) => i.message) }), "complex", "low", c.passNo);
      const again = parseContract(second);
      if (again) { contract = repairContract(again, c.profile); text = second; issues = check(contract); }
    }
    if (!contract) throw new Error("The Strategist did not return a usable outline. Resume to try again.");
    out["strategist"] = `${briefOf(text)}\n\n## Content contract\n\n_The writer is bound to this and the app checks the draft against it._\n\n${contractBrief(contract)}${issues.length ? `\n\n## Planning notes from the app\n\n${issues.map((i) => `- ${i.severity === "blocker" ? "Not resolved" : "Note"}: ${i.message}`).join("\n")}` : ""}\n\nENTITIES: ${contract.entities.join(", ")}`;
    out["v2:contract"] = JSON.stringify(contract);
    out["v2:planKey"] = key;
    out["v2:evidence"] = JSON.stringify({ ...EMPTY, sources });
    out["v2:evidenceKey"] = "";
  }
  await merge(c.item.id, out);
  mark(run, "strategist", "done"); mark(run, "persona", "done");
  go(run, "research");
  if (run.state.pause_outline && !run.state.outline_approved) {
    run.state.status = "awaiting-outline";
    run.state.note = "The outline is ready under Strategy and research. Approve it to continue, or change the brief and run again.";
    return "halt";
  }
}

async function research(run: Live) {
  const c = await load(run.state.item_id);
  if (!run.state.refresh_plan && c.outputs["v2:evidenceKey"] && c.outputs["v2:evidenceKey"] === c.outputs["v2:planKey"]) { mark(run, "researcher", "done"); return go(run, "draft"); }
  mark(run, "researcher", "running");
  await run.save();
  let evidence: Evidence = { sources: c.evidence.sources, claims: [], gaps: c.contract?.evidence_needed ?? [], notes: "" };
  let dropped: string[] = [];
  // A model reads the sources only when there is something citable; an empty library costs nothing.
  if (c.evidence.sources.some((s) => s.kind !== "authority")) {
    const l = parseLedger(await ask(run, "researcher", await ledgerPrompt({ item: c.item, contract: c.contract, sources: c.evidence.sources }), "default", "low", c.passNo), c.evidence.sources);
    evidence = { sources: c.evidence.sources, claims: l.claims, gaps: l.gaps, notes: l.notes };
    dropped = l.dropped;
  }
  await merge(c.item.id, { researcher: evidenceReport(evidence, dropped), "v2:evidence": JSON.stringify(evidence), "v2:evidenceKey": c.outputs["v2:planKey"] ?? "" });
  mark(run, "researcher", "done");
  go(run, "draft");
}

async function draft(run: Live) {
  const c = await load(run.state.item_id);
  if (!run.state.done.includes("writer")) {
    mark(run, "writer", "running");
    await run.save();
    const body = clean(await ask(run, "writer", await draftPrompt({ item: c.item, persona: c.persona, profile: c.profile, level: c.level, contract: c.contract, evidence: c.evidence, angle: `${(c.outputs["strategist"] ?? "").split("## Content contract")[0] ?? ""}${ctaPage(c.item.product ?? "") && c.profile.product ? `\n\nCALL TO ACTION LINK: link the program name in the closing call to action to ${ctaPage(c.item.product ?? "")} (a markdown link, used once). Use no other eccouncil.org address.` : ""}` }), "complex", "medium", c.passNo));
    if (wordCount(body) < 30) throw new Error("The draft came back empty. Resume to retry it.");
    await setBody(c, body);
    await merge(c.item.id, { writer: `Draft written: ${wordCount(body).toLocaleString("en-US")} words.` });
    mark(run, "writer", "done");
    run.state.done = [...run.state.done, "writer"];
    await run.save();
  }
  await legacy(run, "plainlanguage", c.passNo);
  run.state.fix_tried = false;
  go(run, "precheck");
}

async function saveChecks(c: Ctx, report: GateReport) {
  const cards = deterministicCards(report, listingReport(gateInput(c.item, c.level)));
  await merge(c.item.id, { guardian: cards["guardian"]!.report, seo: cards["seo"]!.report, plagiarism: cards["plagiarism"]!.report, "provider:guardian": "automatic", "provider:seo": "automatic", "provider:plagiarism": "automatic" });
}

// Faults a located edit cannot fix: they need a section added, removed, reordered or rewritten whole.
const STRUCTURAL = new Set(["section-missing", "section-order", "length", "shape", "topic-drift", "faq", "faq-repeat", "filler", "references", "format", "answer-first", "tldr"]);
const editable = (fs: Finding[]) => fs.length > 0 && !fs.some((f) => f.gate === "contract" || STRUCTURAL.has(f.rule));
const mayLink = (c: Ctx) => (url: string) => isProductPage(url) || c.evidence.sources.some((s) => s.url.replace(/\/$/, "") === url.replace(/\/$/, ""));
/** Fixes as located edits. Returns the edited text, or "" when no edit could be placed. */
async function editInPlace(run: Live, c: Ctx, fixes: string[]): Promise<string> {
  const result = applyEdits(String(c.item.body), parseEdits(await ask(run, "polish", polishPrompt({ item: c.item, persona: c.persona, profile: c.profile, level: c.level, fixes, limits: checkFormat(String(c.item.body ?? ""), c.item.content_type, c.item.subtype ?? "").counts }), "complex", "low", c.passNo)), mayLink(c));
  if (!result.applied) return "";
  run.state.note = `Edited ${result.applied} passage${result.applied > 1 ? "s" : ""} in place${result.missed.length ? `; ${result.missed.length} could not be located` : ""}.`;
  return result.body;
}

async function precheck(run: Live) {
  const c = await load(run.state.item_id);
  for (const s of ["guardian", "seo", "plagiarism"]) mark(run, s, "running");
  const report = gates(c);
  // A repair that did not clear a fault is not paid for again on the next pass: the fault stays listed for the
  // reviser and for the person, but the same call is never repeated in the hope of a different answer.
  const failing = report.fixBlockers.map((f) => f.rule);
  if (run.state.fix_tried && run.state.fix_rules?.length) {
    run.state.fix_stuck = [...new Set([...(run.state.fix_stuck ?? []), ...run.state.fix_rules.filter((r) => failing.includes(r))])];
    run.state.fix_rules = [];
  }
  const repairable = report.fixBlockers.filter((f) => !(run.state.fix_stuck ?? []).includes(f.rule));
  if (repairable.length && !run.state.fix_tried) {
    // The checks found faults a writer can fix. Repair them once before any reviewer is paid to find them again.
    run.state.fix_tried = true;
    run.state.fix_rules = [...new Set(repairable.map((f) => f.rule))];
    run.state.note = `Automatic checks found ${repairable.length} thing${repairable.length > 1 ? "s" : ""} to fix. Repairing before review.`;
    mark(run, "writer", "running");
    await run.save();
    // Faults that sit in a sentence are edited where they are; only a fault in the piece's structure costs a rewrite.
    const edited = editable(repairable) ? await editInPlace(run, c, fixList(report, 6)) : "";
    if (edited) await setBody(c, edited);
    else {
      const body = clean(await ask(run, "fix", await revisePrompt({ item: c.item, persona: c.persona, profile: c.profile, level: c.level, contract: c.contract, evidence: c.evidence, fixes: fixList(report, 6), userNotes: [], disagreed: [] }), "complex", "low", c.passNo));
      if (wordCount(body) >= 30) await setBody(c, body);
    }
    mark(run, "writer", "done");
    return;
  }
  await saveChecks(c, report);
  for (const s of ["guardian", "seo", "plagiarism"]) mark(run, s, "done");
  go(run, "review");
}

/** How far under the pass mark a draft with nothing blocking may be and still get edits instead of a rewrite. */
const POLISH_GAP = 5;
const HUMAN = /byline|reviewed by|last.updated|author(?:'s)? name|sign.?off|real author|expert review|meta (?:title|description|tags?)|schema|placeholder|\[(?:VERIFY|EXPERT INPUT|LINK)/i;
/** The reviewer's list of improvements only a person can supply, read from its scorecard block. */
function needsPerson(reply: string): string[] {
  const block = [...reply.matchAll(/```json\s*([\s\S]*?)```/g)].at(-1)?.[1];
  try { const raw = JSON.parse(block ?? "{}") as { needs_person?: unknown }; return Array.isArray(raw.needs_person) ? raw.needs_person.map(String).map((x) => x.trim()).filter(Boolean).slice(0, 6) : []; } catch { return []; }
}
const REVIEWER_NAME: Record<string, string> = { checklist: "Editorial Checklist", redteam: "Red Team" };

async function review(run: Live) {
  const c = await load(run.state.item_id);
  const { data: settings } = await from("rubric_settings").select("*").eq("asset_class", c.ac).maybeSingle();
  const rubric = rubricFor(c.ac, settings, c.profile);
  const report = gates(c);
  const long = c.profile.lane === "long";
  const escalate = long && prefs.secondReader === "when-needed";
  let seats = (long && !escalate ? ["checklist", "redteam"] : ["checklist"]) as ("checklist" | "redteam")[];
  if (!long) mark(run, "redteam", "skipped");
  const { data: prev } = c.item.pass_no > 0 ? await from("content_passes").select("scorecards").eq("item_id", c.item.id).eq("pass_no", c.item.pass_no).maybeSingle() : { data: null };
  const automatic = fixList(report, 8);
  const counted = measured(gateInput(c.item, c.level), report);
  const wanted: Record<string, string[]> = {};
  const read = (which: ("checklist" | "redteam")[]) => Promise.all(which.filter((s) => !run.state.done.includes(s)).map(async (seat) => {
    mark(run, seat, "running");
    const prompt = await reviewPrompt(seat, { item: c.item, persona: c.persona, profile: c.profile, level: c.level, contract: c.contract, evidence: c.evidence, rubric, automatic, measured: counted, previous: (prev?.scorecards as Record<string, Scorecard | null> | undefined)?.[seat] ?? null, single: !long || escalate });
    let reply = await ask(run, seat, prompt, seat === "redteam" ? "complex" : "default", "medium", c.passNo);
    let parsed = parseScorecard(reply);
    // A reply without the scorecard is asked for once more; after that the pass is scored without this seat.
    if (!parsed.card) { reply = await ask(run, seat, { ...prompt, input: `${prompt.input}\n\nYour last reply had no scorecard JSON block. Reply again and end with the fenced json scorecard.` }, seat === "redteam" ? "complex" : "default", "low", c.passNo); parsed = parseScorecard(reply); }
    // A mark under 8 with no fix the writer can make is held at 8, and the note goes to the person's list.
    const held = parsed.card ? holdToContract(parsed.card) : null;
    wanted[seat] = [...needsPerson(reply), ...(held?.forPerson ?? [])];
    await merge(c.item.id, { [seat]: parsed.report }, { [seat]: held?.card ?? parsed.card });
    mark(run, seat, parsed.card ? "done" : "error");
    run.state.done = [...run.state.done, seat];
  }));
  await read(seats);
  if (escalate) {
    // The second reader is paid for only when the first found something: a blocker, a mark under the pass
    // mark, or no scorecard at all. A clean first reading goes straight on.
    const first = (((await load(run.state.item_id)).item.scorecards ?? {}) as Record<string, Scorecard | null>)["checklist"] ?? null;
    const need = !first || first.blockers.some((b) => !HUMAN.test(b)) || aggregate({ checklist: first }, rubric).total < rubric.threshold || report.fixBlockers.length > 0;
    if (need) { seats = ["checklist", "redteam"]; await read(["redteam"]); }
    else { mark(run, "redteam", "skipped"); await merge(c.item.id, { redteam: "_Not needed on this pass: the first reviewer found nothing blocking and scored the draft at or above the pass mark. Set the second reader to always in the run settings to have every pass read twice._" }); }
  }
  await run.save();
  // What only a person can add is kept beside the piece. It never enters the score or the fix list.
  const asks = [...new Set(Object.values(wanted).flat())].slice(0, 8);
  if (Object.keys(wanted).length) await merge(c.item.id, { "v2:needsPerson": JSON.stringify(asks) });
  const fresh = await load(run.state.item_id);
  const stored = (fresh.item.scorecards ?? {}) as Record<string, Scorecard | null>;
  const model: Record<string, Scorecard | null> = {};
  for (const s of seats) { const card = stored[s]; model[s] = card ? { ...card, blockers: card.blockers.filter((b) => !HUMAN.test(b)) } : null; }
  if (!Object.values(model).some(Boolean)) throw new Error("No reviewer returned a scorecard. Resume to run the review again.");
  const auto = deterministicCards(report, listingReport(gateInput(c.item, c.level)));
  const cards: Record<string, Scorecard | null> = { ...model, guardian: auto["guardian"]!.card, seo: auto["seo"]!.card, plagiarism: auto["plagiarism"]!.card };
  const agg = aggregate(model, rubric);
  const blockers = report.fixBlockers.length + Object.values(model).reduce((n, card) => n + (card?.blockers.length ?? 0), 0);
  const { data: prior } = await from("content_passes").select("aggregate").eq("item_id", c.item.id).order("pass_no");
  const decision = decide(agg.total, blockers, fresh.passNo, rubric.threshold, rubric.maxPasses, ((prior ?? []) as { aggregate: number }[]).map((p) => p.aggregate));
  const ins = await from("content_passes").insert({ item_id: c.item.id, pass_no: fresh.passNo, body: fresh.item.body, scorecards: cards, aggregate: agg.total, passed: decision === "pass" });
  if (ins.error) throw new Error(ins.error.message);
  const upd = await from("content_items").update({ pass_no: fresh.passNo, status: "review", scorecards: cards, updated_at: now() }).eq("id", c.item.id);
  if (upd.error) throw new Error(upd.error.message);
  await saveChecks(fresh, report);
  // Learned rules are credited or debited by the score change of the pass they were used in.
  const last = ((prior ?? []) as { aggregate: number }[]).at(-1)?.aggregate;
  if (typeof last === "number") {
    const ids = new Set<string>();
    for (const [k, v] of Object.entries(fresh.outputs)) if (k.startsWith("usage:")) { const u = parse<{ ruleIds?: string[]; passNo?: number }>(v, {}); if (u.passNo === fresh.passNo) for (const id of u.ruleIds ?? []) ids.add(id); }
    if (ids.size) {
      const { data: rules } = await from("agent_learnings").select("id,evaluation_count,observed_delta").in("id", [...ids]).limit(100);
      for (const r of (rules ?? []) as { id: string; evaluation_count: number; observed_delta: number }[]) await from("agent_learnings").update({ ...observeRule(r.evaluation_count, Number(r.observed_delta), last, agg.total), last_evaluated_at: now() }).eq("id", r.id);
    }
  }
  run.state.pass = fresh.passNo;
  run.state.note = `Pass ${fresh.passNo}: ${agg.total}/100 (pass mark ${rubric.threshold})${blockers ? `, ${blockers} blocking` : ""}.`;
  if (decision === "pass") { run.state.outcome = "pass"; run.state.note += " Cleared the pass mark."; return go(run, "post"); }
  if (decision === "stop") {
    run.state.outcome = "stop";
    run.state.note += agg.total >= rubric.threshold ? " Stopped with blocking items still open: read the review notes, add your feedback and revise." : " Stopped below the pass mark: add your feedback and revise.";
    return go(run, "learn");
  }
  // Close to the mark with nothing blocking: the next pass edits the passages at fault instead of rewriting the piece.
  run.state.polish = blockers === 0 && rubric.threshold - agg.total <= POLISH_GAP;
  go(run, "revise");
}

async function revise(run: Live) {
  let c = await load(run.state.item_id);
  if (run.state.mode === "revise" && !run.state.learned) {
    // The person's notes become lessons first, so they already apply to this revision.
    await legacy(run, "feedback", c.passNo);
    try { const { refreshItemLearning } = await import("@/lib/pipeline.functions"); await refreshItemLearning({ data: { itemId: c.item.id } }); } catch { /* indexing is best effort */ }
    run.state.learned = true;
    await run.save();
    c = await load(run.state.item_id);
  }
  const report = gates(c);
  const cards = (c.item.scorecards ?? {}) as Record<string, Scorecard | null>;
  const fromReviewers = Object.keys(REVIEWER_NAME).flatMap((k) => { const card = cards[k]; return [...(card?.blockers ?? []).filter((b) => !HUMAN.test(b)).map((b) => `MUST FIX (${REVIEWER_NAME[k]}): ${b}`), ...(card?.criteria ?? []).filter((x) => x.score < 8 && x.fix).map((x) => `${REVIEWER_NAME[k]}, ${x.id} ${x.score}/10: ${x.fix}`)]; });
  const { data: fb } = await from("user_feedback").select("*").eq("item_id", c.item.id).eq("pass_no", c.item.pass_no);
  const notes = ((fb ?? []) as Item[]).map((f) => [f["criterion_id"] && `[${f["criterion_id"]}]`, f["agent_id"] && `(about ${f["agent_id"]})`, f["rating"] ? `rating ${f["rating"]}/5` : "", f["verdict"] && `${f["verdict"]}s with reviewer`, f["note"]].filter(Boolean).join(" ")).filter(Boolean);
  const disagreed = [...new Set(((fb ?? []) as Item[]).filter((f) => f["verdict"] === "disagree" && f["agent_id"]).map((f) => String(f["agent_id"])))];
  mark(run, "writer", "running");
  await run.save();
  const fixes = [...fixList(report, 8), ...fromReviewers];
  let edited = "";
  // After the first draft a fix is a located edit, so text nobody asked to change cannot change. A rewrite is
  // kept for a fault in the piece's structure and for a person's own notes, which can ask for anything.
  // Edits that could not be located are not guessed at: with none applied, the piece gets a normal revision.
  const structural = report.fixBlockers.some((f) => f.gate === "contract" || STRUCTURAL.has(f.rule));
  if (run.state.mode !== "revise" && !notes.length && fixes.length && (run.state.polish || !structural)) edited = await editInPlace(run, c, fixes);
  run.state.polish = false;
  if (edited) await setBody(c, edited);
  else {
    const body = clean(await ask(run, "revise", await revisePrompt({ item: c.item, persona: c.persona, profile: c.profile, level: c.level, contract: c.contract, evidence: c.evidence, fixes, userNotes: notes, disagreed }), "complex", "medium", c.passNo));
    if (wordCount(body) < 30) throw new Error("The revision came back empty. Resume to retry it.");
    await setBody(c, body);
  }
  mark(run, "writer", "done");
  // The reading-level pass follows a rewrite. Located edits leave the rest of the text as it was reviewed.
  if (!edited) await legacy(run, "plainlanguage", c.passNo);
  run.state.fix_tried = false;
  run.state.revised = true;
  go(run, "precheck");
}

async function post(run: Live) {
  const c = await load(run.state.item_id);
  if (c.profile.lane === "long") {
    for (const s of ["distributor", ...(["blog", "resource"].includes(c.item.content_type) ? ["repurposer"] : [])]) {
      if (run.state.done.includes(s)) continue;
      // A review pass or a revision keeps the distribution pack it already has; "Re-run all agents" rebuilds it.
      if (run.state.mode !== "full" && c.outputs[s]) { mark(run, s, "done"); continue; }
      await legacy(run, s, c.item.pass_no);
      run.state.done = [...run.state.done, s];
      await run.save();
    }
  }
  go(run, "learn");
}

async function learn(run: Live) {
  const c = await load(run.state.item_id);
  const { data: pending } = await from("user_feedback").select("id").eq("item_id", c.item.id).is("processed_at", null).limit(1);
  // Lessons are drawn only when there is something to learn from: this run revised, stopped short, or a person left notes.
  if (!run.state.learned && (run.state.revised || run.state.outcome === "stop" || (pending ?? []).length)) { await legacy(run, "feedback", c.item.pass_no); run.state.learned = true; }
  else if (!run.state.learned) mark(run, "feedback", "skipped");
  go(run, "done");
}

const STAGES: Record<Exclude<Cursor, "done">, (run: Live) => Promise<void | "halt">> = { plan, research, draft, precheck, review, revise, post, learn };

async function drive(run: Live) {
  const s = run.state;
  for (;;) {
    try {
      while (s.cursor !== "done") {
        stop(run);
        await run.save();
        if ((await STAGES[s.cursor](run)) === "halt") { await run.save(); return; }
      }
      const end = await load(s.item_id);
      const open = end.item.body ? gates(end).humanGates.filter((g, i, a) => a.findIndex((x) => x.rule === g.rule) === i).length : 0;
      s.status = "done";
      s.finished_at = now();
      s.note = `${s.note}${open ? ` ${open} item${open > 1 ? "s" : ""} need${open > 1 ? "" : "s"} a person before publishing.` : ""}`.trim();
      await run.save();
      return;
    } catch (e) {
      const err = e instanceof AiError ? e : null;
      for (const [k, v] of Object.entries(s.steps)) if (v === "running") s.steps[k] = err?.code === "aborted" ? "skipped" : "error";
      if (err?.code === "rate_limited" && !s.waited) {
        // One wait, then one more try. A second refusal pauses the run for the person; it never loops.
        s.waited = true;
        s.note = "Claude is busy. Waiting a minute, then carrying on.";
        await run.save();
        try { await new Promise<void>((resolve, reject) => { const t = setTimeout(resolve, timing.rateWaitMs); run.signal.addEventListener("abort", () => { clearTimeout(t); reject(new AiError("aborted", "Stopped.")); }, { once: true }); }); continue; }
        catch { s.status = "stopped"; s.note = `Stopped during ${STAGE_LABEL[s.cursor].toLowerCase()}. Resume picks up from this stage.`; s.error = null; await run.save(); return; }
      }
      if (err?.code === "aborted") { s.status = "stopped"; s.note = `Stopped during ${STAGE_LABEL[s.cursor].toLowerCase()}. Resume picks up from this stage.`; s.error = null; }
      else if (err && ["usage_limit", "rate_limited", "not_granted"].includes(err.code)) { s.status = "paused"; s.error = err.message; }
      else { s.status = "failed"; s.error = (e as Error)?.message ?? "Something went wrong."; }
      await run.save();
      return;
    }
  }
}

export interface StartOpts { mode?: Mode; refreshPlan?: boolean; resume?: boolean; approveOutline?: boolean; /** Write this piece without waiting for researched sources. */ skipResearch?: boolean }

/** Starts or resumes the run for a piece. Resolves when the run ends, pauses or stops. */
export async function startRun(itemId: string, opts: StartOpts = {}): Promise<{ ok: boolean; reason?: string; state?: RunState }> {
  if (controllers.has(itemId)) return { ok: false, reason: "This piece is already running." };
  const controller = new AbortController();
  controllers.set(itemId, controller);
  let beat: ReturnType<typeof setInterval> | undefined;
  try {
    const prior = await readRun(itemId);
    if (prior && prior.status === "running" && prior.owner !== OWNER && Date.now() - Date.parse(prior.heartbeat_at) <= timing.staleMs) return { ok: false, reason: "This piece is already running. If you just reloaded the page, it carries on by itself within about a minute." };
    const resume = !!opts.resume && !!prior && prior.cursor !== "done";
    const mode: Mode = resume ? prior!.mode : opts.mode ?? "full";
    const state: RunState = resume
      ? { ...prior!, owner: OWNER, status: "running", error: null, heartbeat_at: now(), waited: false, outline_approved: prior!.outline_approved || !!opts.approveOutline || prior!.status === "awaiting-outline", skip_research: !!prior!.skip_research || !!opts.skipResearch }
      : { item_id: itemId, owner: OWNER, status: "running", mode, cursor: mode === "full" ? "plan" : mode === "review" ? "precheck" : "revise", pass: 0, note: "", error: null, started_at: now(), heartbeat_at: now(), finished_at: null, steps: {}, done: [], warnings: [], calls: [], fix_tried: mode !== "full", refresh_plan: !!opts.refreshPlan, pause_outline: prefs.pauseOutline, outline_approved: false, waited: false, learned: false, skip_research: prefs.research === "skip" || !!opts.skipResearch, outcome: "" };
    const save = async () => { state.heartbeat_at = now(); const { error } = await from("run_state").upsert({ ...state }); if (error) throw new Error(error.message); };
    await save();
    // Two windows can pick up the same interrupted run at the same moment. The later writer keeps it.
    if (resume) { await new Promise((r) => setTimeout(r, 150 + Math.random() * 350)); if ((await readRun(itemId))?.owner !== OWNER) return { ok: false, reason: "Another window picked this run up." }; }
    // The heartbeat writes the whole in-memory state, so it can never put an older stage back.
    beat = setInterval(() => { void (async () => { const cur = await readRun(itemId); if (cur && cur.owner !== OWNER) return controller.abort(); if (state.status === "running") await save(); })().catch(() => undefined); }, timing.heartbeatMs);
    await drive({ state, signal: controller.signal, save });
    return { ok: true, state };
  } finally {
    if (beat) clearInterval(beat);
    controllers.delete(itemId);
  }
}

export function stopRun(itemId: string) { controllers.get(itemId)?.abort(); }

/** On opening the app: carry on with runs that were cut off (at most two, started within a day). */
export async function resumeInterrupted(): Promise<string[]> {
  const { data } = await from("run_state").select("*").eq("status", "running");
  const cut = ((data ?? []) as RunState[]).filter((r) => isStale(r) && Date.now() - Date.parse(r.started_at) < timing.resumeWindowMs).sort((a, b) => b.started_at.localeCompare(a.started_at)).slice(0, 2);
  for (const r of cut) void startRun(r.item_id, { resume: true }).catch(() => undefined);
  return cut.map((r) => r.item_id);
}

/** Runs that stopped to wait for sources carry on once the worker has finished and its passages are in
 *  this window's copy of the library. A request that failed is left for the person to decide. */
export async function resumeResearched(): Promise<string[]> {
  const { data } = await from("run_state").select("*").eq("status", "awaiting-research");
  const started: string[] = [];
  for (const r of ((data ?? []) as RunState[]).filter((x) => !controllers.has(x.item_id)).slice(0, 4)) {
    const job = await latestPieceJob(r.item_id);
    if (jobState(job) !== "done" || !(await arrived(job!))) continue;
    started.push(r.item_id);
    void startRun(r.item_id, { resume: true }).catch(() => undefined);
  }
  return started;
}

/** The one line the app adds from real people. It is never generated. */
export function bylineLine(b: { author: string; credential?: string; reviewer: string; date: string }) {
  return `**By ${b.author.trim()}${b.credential?.trim() ? `, ${b.credential.trim()}` : ""}** | Reviewed by ${b.reviewer.trim()} | Updated: ${b.date.trim()}`;
}
const BYLINE = /^\*\*By [^\n]*\| Reviewed by [^\n]*\| Updated: [^\n]*$/m;

export async function applyByline(itemId: string, b: { author: string; credential?: string; reviewer: string; date: string }) {
  if (!b.author.trim() || !b.reviewer.trim() || !/\d{4}/.test(b.date)) throw new Error("Enter the author, the reviewer and a date with the year.");
  const { data: item } = await from("content_items").select("*").eq("id", itemId).single();
  if (!item?.body) throw new Error("There is no draft yet.");
  const line = bylineLine(b);
  const old = String(item.body);
  const body = BYLINE.test(old) ? old.replace(BYLINE, line) : /^#\s+.+$/m.test(old) ? old.replace(/^(#\s+.+)$/m, `$1\n\n${line}`) : `${line}\n\n${old}`;
  await from("content_items").update({ body, updated_at: now() }).eq("id", itemId);
  // The words did not change, only who stands behind them: the reviewed pass stays valid.
  const { data: latest } = await from("content_passes").select("*").eq("item_id", itemId).order("pass_no", { ascending: false }).limit(1).maybeSingle();
  if (latest && latest.body === old) await from("content_passes").update({ body }).eq("id", latest.id);
  await merge(itemId, { "v2:byline": JSON.stringify({ ...b, at: now() }) });
}

export async function signOffCode(itemId: string, ids: string[], by: string) {
  if (!by.trim()) throw new Error("Enter the name of the person who checked the code.");
  await merge(itemId, { "v2:signoff": JSON.stringify({ ids, by: by.trim(), at: now() }) });
}

/** A named person sets one automatic finding aside for this piece. It stays on record with the reason;
 *  a finding whose wording or flagged line changes is a new finding and is raised again. */
export async function waiveFinding(itemId: string, f: Finding, reason: string, by: string) {
  if (!canWaive(f)) throw new Error("This check cannot be set aside. Fix the text instead.");
  if (!by.trim() || reason.trim().split(/\s+/).length < 3) throw new Error("Enter your name and a reason of at least a few words.");
  const { data: item } = await from("content_items").select("outputs").eq("id", itemId).single();
  const key = findingKey(f);
  const kept = waivers((item?.outputs ?? {}) as Record<string, string>).filter((w) => w.key !== key);
  await merge(itemId, { "v2:waivers": JSON.stringify([...kept, { key, rule: f.rule, message: f.message, reason: reason.trim(), by: by.trim(), at: now() }]) });
}
export async function restoreFinding(itemId: string, key: string) {
  const { data: item } = await from("content_items").select("outputs").eq("id", itemId).single();
  await merge(itemId, { "v2:waivers": JSON.stringify(waivers((item?.outputs ?? {}) as Record<string, string>).filter((w) => w.key !== key)) });
}
