#!/usr/bin/env bun
// Headless orchestrator. Every stage writes its output and status to runs/<id>/manifest.json,
// so a run can be resumed after any failure and never sits in an unknown state.
//
//   bun scripts/run.ts create --topic "Kerberoasting detection" --format blog:seo --keyword "kerberoasting detection" \
//        --persona practitioner [--persona-name "SOC Analyst Sofia"] [--product-code CSA,CTIA] [--secondary "a,b"] \
//        [--sme sme.md] [--product product.md] [--author author.json] \
//        [--reviewer reviewer.json] [--url https://...] [--batch] [--today YYYY-MM-DD]
//   bun scripts/run.ts resume runs/<id>
//   Add --step to create or resume to run one stage and stop (exit code 3 while stages remain): an outside
//   scheduler such as the n8n workflows in n8n/ then drives the run stage by stage. --id names the run folder.
//   bun scripts/run.ts audit draft.md --format blog:seo --keyword "..."
//   bun scripts/run.ts watch [--since YYYY-MM-DD]
//   bun scripts/run.ts approve watch/<file>.json 1,3
//   bun scripts/run.ts track --questions questions.txt [--domain eccouncil.org]
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { ROOT, brand, formatFor, rubricFor } from "./lib/config";
import { RefusalError, batchJson, callJson, callText, jsonFromText } from "./lib/claude";
import { lint, type LintResult } from "./lint";
import { decide, type Scorecard } from "./score";
import { InfographicPlan, place, renderAll } from "./infographic";
import { buildPack, loadIndex } from "./knowledge";
import { factGuard, hygiene, scanTells } from "./humanize";
import { scrubCompetitors, scrubJson } from "./competitors";
import { refresh, readFreshness } from "./refresh";
import { buildJsonLd } from "./jsonld";
import { toHtml, toPdf } from "./export";
import { STYLE_GUIDE } from "./lib/style-guide";
import { writeBundle } from "./bundle";

// ---------- schemas ----------
const KeywordReport = z.object({
  primary: z.string(), secondary: z.array(z.string()), questions: z.array(z.string()), entities: z.array(z.string()),
  consensus: z.array(z.string()), gaps: z.array(z.string()), intent: z.string(),
  top_results: z.array(z.object({ title: z.string(), url: z.string(), angle: z.string() })), volume_source: z.string(),
});
const Dossier = z.object({
  sources: z.array(z.object({ id: z.string(), org: z.string(), year: z.number(), title: z.string(), url: z.string(), quote: z.string(), claim: z.string(), accessed: z.string(), historical: z.boolean() })),
  internal_links: z.array(z.object({ url: z.string(), anchor_hint: z.string() })), gaps: z.array(z.string()),
});
const ScorecardSchema = z.object({
  reviewer: z.string(),
  criteria: z.array(z.object({ id: z.string(), score: z.number(), evidence: z.string(), fixes: z.array(z.string()) })),
  blockers: z.array(z.string()), summary: z.string(),
  metadata: z.object({ title: z.string(), meta_description: z.string(), slug: z.string(), internal_links: z.array(z.object({ anchor: z.string(), url: z.string(), sentence: z.string() })) }).optional(),
  gain_elements: z.array(z.string()).optional(),
});
const RepoSchema = z.object({ name: z.string(), description: z.string(), language: z.string(), files: z.array(z.object({ path: z.string(), content: z.string() })) });
const RulesSchema = z.object({ rules: z.array(z.object({ agent: z.string(), change: z.string(), evidence: z.string(), test: z.string() })) });
const WatchSchema = z.object({
  run_date: z.string(), since: z.string(), unreachable: z.array(z.string()),
  cards: z.array(z.object({ engine: z.string(), kind: z.string(), summary: z.string(), source_url: z.string(), published: z.string(), confirmed: z.boolean(), affects: z.array(z.string()), proposed_change: z.string(), confidence: z.number() })),
});
const PlainEdits = z.object({ sections: z.array(z.object({ heading: z.string(), text: z.string() })) });
const Person = z.object({ name: z.string(), jobTitle: z.string().optional(), credentials: z.array(z.string()).optional(), sameAs: z.array(z.string()).optional(), url: z.string().optional() });

// ---------- run state ----------
interface Manifest {
  id: string; dir: string; created: string; today: string;
  topic: string; format: string; persona: "beginner" | "practitioner" | "executive"; keyword: string; secondary: string[];
  url: string; batch: boolean; sme?: string; product?: string; personaName?: string; productCodes?: string[]; author?: z.infer<typeof Person>; reviewer?: z.infer<typeof Person>;
  stages: Record<string, { status: "done" | "error"; at: string; note?: string }>;
  passes: { n: number; total: number; action: string; blockers: number }[];
  signoffs: { competitor_mentions?: boolean };
  status: "running" | "publish_ready" | "needs_human" | "needs_revision" | "error";
  error?: string;
  /** The stage that finished most recently, and whether every stage has run. Read by the service in scripts/serve.ts. */
  last_stage?: string; finished?: boolean;
  /** The verdict the package stage reached, kept so a run resumed after it does not read as still running. */
  outcome?: Manifest["status"];
}
const save = (m: Manifest) => writeFileSync(join(m.dir, "manifest.json"), JSON.stringify(m, null, 2));
const rd = (m: Manifest, f: string) => readFileSync(join(m.dir, f), "utf8");
const wr = (m: Manifest, f: string, s: string) => { mkdirSync(join(m.dir, f, ".."), { recursive: true }); writeFileSync(join(m.dir, f), s); };
const has = (m: Manifest, f: string) => existsSync(join(m.dir, f));
const log = (s: string) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${s}`);

/** Thrown after one stage in --step mode: the run is healthy and has more stages to do. */
class StepDone extends Error { constructor(public stage: string) { super(`stopped after ${stage}`); } }
const STEP = process.argv.includes("--step");

async function stage(m: Manifest, name: string, fn: () => Promise<string | void>) {
  if (m.stages[name]?.status === "done") { log(`skip ${name} (done)`); return; }
  log(`start ${name}`);
  try {
    const note = await fn();
    m.stages[name] = { status: "done", at: new Date().toISOString(), ...(note ? { note } : {}) };
    m.last_stage = name;
    save(m);
    log(`done  ${name}${note ? `: ${note}` : ""}`);
    if (STEP) throw new StepDone(name);
  } catch (e) {
    if (e instanceof StepDone) throw e;
    const msg = e instanceof RefusalError ? `${e.message} Rephrase the topic toward defense and detection, or run this stage on a different model in config/models.json.` : (e as Error).message;
    m.stages[name] = { status: "error", at: new Date().toISOString(), note: msg };
    m.status = "error"; m.error = `${name}: ${msg}`;
    save(m);
    throw e;
  }
}

function sharedContext(m: Manifest): string {
  const fmt = formatFor(m.format);
  const r = rubricFor(m.format);
  const b = brand();
  const notes = existsSync(join(ROOT, "config", "engine-notes.md")) ? readFileSync(join(ROOT, "config", "engine-notes.md"), "utf8") : "";
  const learned = existsSync(join(ROOT, "learnings", "approved.md")) ? readFileSync(join(ROOT, "learnings", "approved.md"), "utf8") : "";
  // Frozen per format: no dates, ids or run data here, so the 1h cache holds across runs.
  return [
    `# ${b.organization.name} content engine: shared context`,
    `## Brand\n${JSON.stringify({ voice_pillars: b.voice_pillars, cta_phrases: b.cta_phrases, certification_format_examples: b.certification_format_examples, banned_phrases: b.banned_phrases, competitor_policy: b.competitor_policy, style: b.style }, null, 1)}`,
    `## Style guide\n${STYLE_GUIDE}`,
    `## Asset format: ${m.format}\n${JSON.stringify(fmt, null, 1)}`,
    `## Rubric v${r.version} (threshold ${r.threshold})\n${r.criteria.map((c) => `- ${c.id} (weight ${c.weight}, owner ${c.owner}): ${c.description}`).join("\n")}`,
    `## Engine notes\n${notes}`,
    learned ? `## Approved learnings\n${learned}` : "",
  ].join("\n\n");
}

const runInputs = (m: Manifest) => [
  `## Run inputs\nTopic: ${m.topic}\nFormat: ${m.format}\nPersona: ${m.persona}\nPrimary keyword: ${m.keyword}\nSecondary: ${m.secondary.join(", ") || "choose from keyword report"}\nToday: ${m.today}`,
  m.author ? `## Author\n${JSON.stringify(m.author)}` : "## Author\nNot supplied: use [AUTHOR].",
  m.reviewer ? `## Reviewer\n${JSON.stringify(m.reviewer)}` : "## Reviewer\nNot supplied: use [REVIEWER].",
  m.sme ? `## SME notes (the only allowed source of first-hand experience)\n${m.sme}` : "## SME notes\nNone supplied. Request specifics with [EXPERT INPUT: ...].",
  m.product ? `## Product data (the only allowed source of product and exam facts)\n${m.product}` : "",
  has(m, "00-knowledge.md") ? rd(m, "00-knowledge.md") : "",
].filter(Boolean).join("\n\n");

function lintOpts(m: Manifest, mode: "draft" | "final") {
  return { format: m.format, keyword: m.keyword, secondary: m.secondary, persona: m.persona, mode, today: m.today };
}

const FRESH_DAYS = 4; // twice-weekly refresh cadence

// ---------- pipeline ----------
async function pipeline(m: Manifest) {
  const shared = sharedContext(m);
  const usageLog = join(m.dir, "usage.jsonl");
  const fmt = formatFor(m.format);
  const r = rubricFor(m.format);
  m.status = "running"; save(m);

  // Knowledge pack: persona card, product facts, house rules, ADG material, research leads, authority list.
  await stage(m, "knowledge", async () => {
    // Freshness gate: live feeds older than FRESH_DAYS are refreshed before the pack is built (direct fetch only;
    // anything unreachable is left to the keyword and research stages, which search the web live).
    const f = readFreshness();
    const age = f.refreshed ? (Date.parse(m.today) - Date.parse(f.refreshed)) / 864e5 : Infinity;
    if (age > FRESH_DAYS && !args.includes("--no-refresh") && process.env["CE_NO_REFRESH"] !== "1") {
      try { const r = await refresh({ today: m.today }); log(`feeds refreshed: ${r.summary}`); }
      catch (e) { log(`feed refresh failed, continuing with ${f.refreshed ?? "no"} feeds: ${(e as Error).message}`); }
    }
    if (!loadIndex()) log("knowledge index missing: building from knowledge/sources (run the knowledge-library skill to sync from Lovable)");
    const p = buildPack({ topic: m.topic, keyword: m.keyword, format: m.format, persona: m.persona, personaName: m.personaName, products: m.productCodes, today: m.today });
    wr(m, "00-knowledge.md", p.markdown);
    wr(m, "00-knowledge.json", JSON.stringify({ persona: p.persona, products: p.products, hits: p.hits, chars: p.markdown.length }, null, 2));
    return `persona ${p.persona ?? "none"}, products ${p.products.join(",") || "none"}, ${p.hits} passages`;
  });

  await stage(m, "keywords", async () => {
    const text = await callText({ agent: "keyword-researcher", shared, task: `${runInputs(m)}\n\nResearch the primary keyword and its questions now.`, webSearch: { max_uses: 8 }, usageLog });
    // Competitor firewall: later stages read only the scrubbed report.
    const md = scrubCompetitors(text);
    wr(m, "01-keywords.md", md.text);
    const { value: k, removed } = scrubJson(await jsonFromText(text, KeywordReport, shared, usageLog));
    wr(m, "01-keywords.json", JSON.stringify(k, null, 2));
    if (!m.secondary.length) { m.secondary = k.secondary.slice(0, 5); save(m); }
    return `${k.questions.length} questions, ${k.gaps.length} gaps${md.removed + removed ? `, ${md.removed + removed} competitor mentions removed` : ""}`;
  });

  await stage(m, "brief", async () => {
    const text = await callText({ agent: "strategist", shared, docs: [runInputs(m), `## Keyword report\n${rd(m, "01-keywords.md")}`], task: "Write the brief.", usageLog });
    wr(m, "02-brief.md", text);
  });

  await stage(m, "research", async () => {
    const text = await callText({
      agent: "researcher", shared, docs: [runInputs(m), `## Brief\n${rd(m, "02-brief.md")}`],
      task: `Build the dossier for this brief. Today is ${m.today}.`, webSearch: { max_uses: 15 }, usageLog,
    });
    const md = scrubCompetitors(text);
    wr(m, "03-dossier.md", md.text);
    const { value: d, removed } = scrubJson(await jsonFromText(text, Dossier, shared, usageLog));
    wr(m, "03-sources.json", JSON.stringify(d, null, 2));
    return `${d.sources.length} sources, ${d.gaps.length} gaps${md.removed + removed ? `, ${md.removed + removed} competitor mentions removed` : ""}`;
  });

  const planDocs = () => [runInputs(m), `## Brief\n${rd(m, "02-brief.md")}`, `## Keyword report\n${rd(m, "01-keywords.json")}`, `## Dossier\n${rd(m, "03-dossier.md")}`];

  await stage(m, "draft-p1", async () => {
    const text = await callText({ agent: "writer", shared, docs: planDocs(), task: "Write the complete piece now.", usageLog });
    wr(m, "04-draft-p1.md", text.trim() + "\n");
  });

  // Review loop
  const history: number[] = m.passes.map((p) => p.total);
  for (let pass = m.passes.length + 1; pass <= r.max_passes; pass++) {
    const draftFile = `04-draft-p${pass}.md`;
    if (!has(m, draftFile)) break;

    await stage(m, `lintfix-p${pass}`, async () => {
      // One deterministic fix pass before paying for reviewers.
      const l = lint(rd(m, draftFile), lintOpts(m, "draft"));
      const hard = l.checks.filter((c) => !c.pass && c.severity !== "warn" && c.id !== "placeholders");
      if (!hard.length) return "lint clean";
      const fixed = await callText({ agent: "writer", shared, docs: planDocs(), task: `Revision mode. Apply these deterministic fixes exactly, change nothing else, return the full piece.\n\n## Current draft\n${rd(m, draftFile)}\n\n## Fix list\n${l.fix_list.join("\n")}`, usageLog, stageLabel: `writer-lintfix-p${pass}` });
      wr(m, draftFile, fixed.trim() + "\n");
      return `${hard.length} lint fixes applied`;
    });

    await stage(m, `plain-p${pass}`, async () => {
      const l = lint(rd(m, draftFile), lintOpts(m, "draft"));
      if (l.checks.find((c) => c.id === "grade_level")?.pass !== false) return "readability on target";
      const edits = await callJson({ agent: "plain-language-editor", shared, docs: [rd(m, draftFile)], task: `Persona: ${m.persona}. Target grade ${brand().style.target_grade[m.persona]}. Simplify the body sections with the longest sentences and most jargon.`, schema: PlainEdits, usageLog });
      let md = rd(m, draftFile);
      for (const e of edits.sections) {
        const re = new RegExp(`(^##\\s+${e.heading.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\n)([\\s\\S]*?)(?=^##\\s|(?![\\s\\S]))`, "m");
        md = md.replace(re, (_x, h) => `${h}\n${e.text.trim()}\n\n`);
      }
      wr(m, draftFile, md);
      return `${edits.sections.length} sections simplified`;
    });

    await stage(m, `review-p${pass}`, async () => {
      const draft = rd(m, draftFile);
      const l = lint(draft, lintOpts(m, "draft"));
      wr(m, `05-lint-p${pass}.json`, JSON.stringify(l, null, 2));
      const docs = [runInputs(m), `## Article under review\n${draft}`, `## Lint result (deterministic, caps already applied)\n${JSON.stringify({ checks: l.checks.filter((c) => !c.pass), caps: l.caps, metrics: l.metrics })}`, `## Dossier\n${rd(m, "03-sources.json")}`, `## Keyword report\n${rd(m, "01-keywords.json")}`, `## Brief\n${rd(m, "02-brief.md")}`];
      const reviewers = ["guardian", "search-reviewer", "auditor", "red-team"];
      const owned = (rv: string) => r.criteria.filter((c) => c.owner === rv).map((c) => `${c.id}: ${c.description}`).join("\n");
      const calls = reviewers.map((rv) => ({ id: rv, agent: rv, shared, docs, task: `Score only these criteria:\n${owned(rv)}`, schema: ScorecardSchema, usageLog, stageLabel: `${rv}-p${pass}` }));
      const results: Record<string, unknown> = {};
      if (m.batch) {
        const out = await batchJson(calls);
        for (const c of calls) results[c.id] = out[c.id] instanceof Error ? await callJson(c) : out[c.id];
      } else {
        const out = await Promise.all(calls.map((c) => callJson(c)));
        calls.forEach((c, i) => (results[c.id] = out[i]));
      }
      for (const [k, v] of Object.entries(results)) wr(m, `06-reviews-p${pass}/${k}.json`, JSON.stringify({ ...(v as object), reviewer: k }, null, 2));
    });

    const cards = ["guardian", "search-reviewer", "auditor", "red-team"].map((k) => ({ ...JSON.parse(rd(m, `06-reviews-p${pass}/${k}.json`)), reviewer: k }) as Scorecard);
    const l = JSON.parse(rd(m, `05-lint-p${pass}.json`)) as LintResult;
    const d = decide(m.format, cards, l, pass, history);
    wr(m, `07-decision-p${pass}.json`, JSON.stringify(d, null, 2));
    if (!m.passes.find((p) => p.n === pass)) { m.passes.push({ n: pass, total: d.total, action: d.action, blockers: d.blockers.length }); save(m); }
    history.push(d.total);
    log(`pass ${pass}: ${d.total}/100 (threshold ${d.threshold}), ${d.blockers.length} blockers -> ${d.action}`);
    if (d.action !== "revise") break;

    await stage(m, `draft-p${pass + 1}`, async () => {
      const revised = await callText({ agent: "writer", shared, docs: planDocs(), task: `Revision mode. Apply the fix list, highest points first. Keep passing sections word for word. Return the full piece.\n\n## Current draft\n${rd(m, draftFile)}\n\n## Fix list\n${d.fix_list.join("\n")}\n\n## Blockers\n${d.blockers.join("\n") || "none"}`, usageLog, stageLabel: `writer-p${pass + 1}` });
      wr(m, `04-draft-p${pass + 1}.md`, revised.trim() + "\n");
    });
  }

  const lastPass = Math.max(...m.passes.map((p) => p.n));
  const lastDraft = `04-draft-p${has(m, `04-draft-p${lastPass + 1}.md`) && m.passes.at(-1)?.action === "revise" ? lastPass + 1 : lastPass}.md`;

  // Humanize: one voice-editing pass on the converged draft (skills/humanizer). The rewrite is kept only
  // if every protected fact survives and lint gets no worse; otherwise the reviewed draft ships unchanged.
  await stage(m, "humanize", async () => {
    const before = hygiene(rd(m, lastDraft)).clean;
    const tellsBefore = scanTells(before);
    let out = before;
    let note = "no strong patterns, skipped rewrite";
    if (tellsBefore.strong > 0 || tellsBefore.weakPer1000 > 4) {
      const skill = readFileSync(join(ROOT, "skills", "humanizer", "SKILL.md"), "utf8").replace(/^---[\s\S]*?---\s*/, "");
      const draft = await callText({ agent: "humanizer", shared, docs: [`## Humanizer skill\n${skill}`, has(m, "00-knowledge.md") ? rd(m, "00-knowledge.md") : ""].filter(Boolean),
        task: `Embedded mode. Patterns found by the scanner: ${JSON.stringify(tellsBefore.bySection)}. Edit this article and return only the full final Markdown.\n\n${before}`, usageLog });
      const after = hygiene(draft.trim() + "\n").clean;
      const guard = factGuard(before, after);
      const lb = lint(before, lintOpts(m, "draft"));
      const la = lint(after, lintOpts(m, "draft"));
      const worse = la.blockers.length > lb.blockers.length || la.checks.filter((c) => !c.pass).length > lb.checks.filter((c) => !c.pass).length + 1;
      wr(m, "08-humanize-candidate.md", after);
      wr(m, "08-humanize-report.json", JSON.stringify({ before: tellsBefore.bySection, after: scanTells(after).bySection, guard, lint_failed_before: lb.checks.filter((c) => !c.pass).map((c) => c.id), lint_failed_after: la.checks.filter((c) => !c.pass).map((c) => c.id) }, null, 2));
      if (guard.ok && !worse) { out = after; note = `patterns ${tellsBefore.strong}+${tellsBefore.weak} -> ${scanTells(after).strong}+${scanTells(after).weak}`; }
      else note = `rewrite rejected (${guard.ok ? "lint got worse" : `dropped ${guard.missing.slice(0, 3).join(", ")}`}); kept reviewed draft`;
    }
    wr(m, "08-humanized.md", out);
    return note;
  });

  await stage(m, "visuals", async () => {
    const article = rd(m, "08-humanized.md");
    const plan = await callJson({ agent: "visual-director", shared, docs: [`## Brief\n${rd(m, "02-brief.md")}`, `## Final article\n${article}`], task: `Plan at most ${fmt.infographics_max} infographics. Primary keyword: ${m.keyword}.`, schema: InfographicPlan, usageLog });
    const res = await renderAll(plan.infographics, join(m.dir, "final", "infographics"), { format: m.format, keyword: m.keyword });
    const placed = place(article, res.rendered, "infographics", res.rasterError ? "svg" : "webp");
    wr(m, "final/article.md", placed.md);
    wr(m, "final/infographics/plan.json", JSON.stringify(plan, null, 2));
    return `${res.rendered.length} rendered${res.errors.length ? `; issues: ${res.errors.join(" ")}` : ""}${placed.unplaced.length ? `; unplaced: ${placed.unplaced.join(", ")}` : ""}`;
  });

  await stage(m, "repo", async () => {
    if (fmt.repo === "none" || process.argv.includes("--no-repo")) return "no repo for this format";
    const brief = rd(m, "02-brief.md");
    if (fmt.repo !== "required" && !/companion repo[\s\S]{0,40}\byes\b/i.test(brief)) return "brief chose no repo";
    const repo = await callJson({ agent: "repo-builder", shared, docs: [`## Brief\n${brief}`, `## Final article\n${rd(m, "final/article.md")}`], task: "Build the companion repository.", schema: RepoSchema, usageLog });
    const base = join("final", "repo", repo.name);
    for (const f of repo.files) {
      if (f.path.includes("..") || f.path.startsWith("/")) continue;
      if (/(sk-ant-|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY|ghp_[A-Za-z0-9]{20,})/.test(f.content)) throw new Error(`repo file ${f.path} contains a secret-shaped string`);
      wr(m, join(base, f.path), f.content.replaceAll("{{ARTICLE_URL}}", m.url));
    }
    wr(m, "final/repo/repo.json", JSON.stringify({ name: repo.name, description: repo.description, language: repo.language, files: repo.files.map((f) => f.path) }, null, 2));
    return `${repo.name}: ${repo.files.length} files`;
  });

  await stage(m, "package", async () => {
    const article = rd(m, "final/article.md");
    const finalLint = lint(article, lintOpts(m, "final"));
    wr(m, "final/lint-final.json", JSON.stringify(finalLint, null, 2));
    const search = JSON.parse(rd(m, `06-reviews-p${lastPass}/search-reviewer.json`));
    const meta = search.metadata ?? { title: m.topic, meta_description: "", slug: m.keyword.replace(/\s+/g, "-"), internal_links: [] };
    const plan = has(m, "final/infographics/plan.json") ? InfographicPlan.parse(JSON.parse(rd(m, "final/infographics/plan.json"))).infographics.slice(0, fmt.infographics_max) : [];
    const repoMeta = has(m, "final/repo/repo.json") ? JSON.parse(rd(m, "final/repo/repo.json")) : null;
    const jsonld = buildJsonLd({
      markdown: article, format: m.format, url: m.url, description: meta.meta_description, keywords: [m.keyword, ...m.secondary],
      author: m.author ?? null, reviewer: m.reviewer ?? null, datePublished: m.today, dateModified: m.today, infographics: plan,
      repo: repoMeta ? { url: `https://github.com/{{ORG}}/${repoMeta.name}`, name: repoMeta.name, description: repoMeta.description, language: repoMeta.language } : null,
      breadcrumbs: [{ name: "Cybersecurity Exchange", url: brand().organization.blog_url }, { name: meta.title, url: m.url }],
    });
    wr(m, "final/jsonld.json", JSON.stringify(jsonld, null, 2));
    wr(m, "final/metadata.json", JSON.stringify(meta, null, 2));
    const html = toHtml(article, { title: meta.title, description: meta.meta_description, jsonld });
    wr(m, "final/article.html", html);
    if (m.format === "whitepaper") await toPdf(toHtml(article, { title: meta.title, description: meta.meta_description, print: true }), join(m.dir, "final"), join(m.dir, "final", "whitepaper.pdf"));
    const lastDecision = JSON.parse(rd(m, `07-decision-p${lastPass}.json`));
    const humanOnly = finalLint.blockers.every((b) => b.id === "placeholders");
    m.status = finalLint.blockers.length === 0 && lastDecision.pass ? "publish_ready" : (lastDecision.total >= r.threshold || lastDecision.action === "needs_human") && humanOnly ? "needs_human" : "needs_revision";
    m.outcome = m.status;
    save(m);
    return `final lint ${finalLint.metrics.passed}/${finalLint.metrics.total} checks, ${finalLint.blockers.length} blockers`;
  });

  await stage(m, "distribution", async () => {
    const text = await callText({ agent: "distributor", shared, docs: [rd(m, "final/article.md"), has(m, "final/infographics/plan.json") ? rd(m, "final/infographics/plan.json") : ""], task: "Write the distribution plan and social pack.", usageLog });
    wr(m, "final/distribution.md", text);
  });

  // Lovable import file: the editorial app reads this; the engine never writes to its database.
  await stage(m, "bundle", async () => {
    const b = writeBundle(m.dir);
    return `final/lovable-bundle.json: ${b.content_passes.length} passes, ${b.content_visuals.length} visuals${b.notes.length ? `, ${b.notes.length} notes` : ""}`;
  });

  await stage(m, "learn", async () => {
    const reviews = m.passes.map((p) => `## Pass ${p.n}: ${p.total} (${p.action})\n${rd(m, `07-decision-p${p.n}.json`)}`).join("\n\n");
    const rules = await callJson({ agent: "feedback-loop", shared, docs: [reviews], task: "Propose rules.", schema: RulesSchema, usageLog });
    mkdirSync(join(ROOT, "learnings"), { recursive: true });
    for (const rule of rules.rules) appendFileSync(join(ROOT, "learnings", "pending.jsonl"), JSON.stringify({ ...rule, run: m.id, at: m.today }) + "\n");
    return `${rules.rules.length} rules proposed for approval`;
  });

  const usage = existsSync(usageLog) ? readFileSync(usageLog, "utf8").trim().split("\n").map((l) => JSON.parse(l)) : [];
  const cost = usage.reduce((a, u) => a + u.est_usd, 0);
  if (m.outcome) m.status = m.outcome;
  m.finished = true; save(m);
  log(`status: ${m.status}. Estimated Claude cost $${cost.toFixed(2)} across ${usage.length} calls. Output: ${join(m.dir, "final")}`);
}

// ---------- commands ----------
const args = process.argv.slice(2);
const opt = (k: string) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : undefined; };
const readMaybe = (p?: string) => (p && existsSync(p) ? readFileSync(p, "utf8") : undefined);
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

async function main() {
  const cmd = args[0];
  if (cmd === "create") {
    const topic = opt("topic");
    const format = opt("format") ?? "blog:seo";
    if (!topic) throw new Error("--topic is required");
    formatFor(format);
    const today = opt("today") ?? new Date().toISOString().slice(0, 10);
    const id = opt("id") ? slug(opt("id")!) : `${today}-${slug(topic)}`;
    const dir = join(process.env["CE_RUNS_DIR"] || join(ROOT, "runs"), id);
    mkdirSync(dir, { recursive: true });
    const m: Manifest = {
      id, dir, created: new Date().toISOString(), today, topic, format,
      persona: (opt("persona") as Manifest["persona"]) ?? "practitioner", keyword: opt("keyword") ?? topic.toLowerCase(),
      secondary: opt("secondary")?.split(",").map((s) => s.trim()).filter(Boolean) ?? [],
      url: opt("url") ?? `${brand().organization.blog_url}${slug(opt("keyword") ?? topic)}/`, batch: args.includes("--batch"),
      sme: readMaybe(opt("sme")), product: readMaybe(opt("product")),
      personaName: opt("persona-name"), productCodes: opt("product-code")?.split(",").map((s) => s.trim()).filter(Boolean),
      author: opt("author") ? Person.parse(JSON.parse(readFileSync(opt("author")!, "utf8"))) : undefined,
      reviewer: opt("reviewer") ? Person.parse(JSON.parse(readFileSync(opt("reviewer")!, "utf8"))) : undefined,
      stages: {}, passes: [], signoffs: {}, status: "running",
    };
    save(m);
    log(`run ${id}`);
    await pipeline(m);
  } else if (cmd === "resume") {
    const dir = args[1];
    const m = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8")) as Manifest;
    for (const [k, v] of Object.entries(m.stages)) if (v.status === "error") delete m.stages[k];
    m.error = undefined;
    await pipeline(m);
  } else if (cmd === "audit") {
    const file = args[1];
    const format = opt("format") ?? "blog:seo";
    const today = opt("today") ?? new Date().toISOString().slice(0, 10);
    const draft = readFileSync(file, "utf8");
    const l = lint(draft, { format, keyword: opt("keyword"), persona: (opt("persona") as Manifest["persona"]) ?? "practitioner", mode: "final", today });
    const m = { format, persona: "practitioner", keyword: opt("keyword") ?? "", secondary: [], today, topic: "audit" } as unknown as Manifest;
    const shared = sharedContext(m);
    const r = rubricFor(format);
    const docs = [`## Article under review\n${draft}`, `## Lint result\n${JSON.stringify({ checks: l.checks.filter((c) => !c.pass), caps: l.caps, metrics: l.metrics })}`];
    const cards = await Promise.all(["guardian", "search-reviewer", "auditor", "red-team"].map(async (rv) => ({
      ...(await callJson({ agent: rv, shared, docs, task: `No dossier is available: judge sourcing from the References section and flag claims you cannot verify. Score only:\n${r.criteria.filter((c) => c.owner === rv).map((c) => `${c.id}: ${c.description}`).join("\n")}`, schema: ScorecardSchema })), reviewer: rv,
    }) as Scorecard));
    const d = decide(format, cards, l, 1);
    const out = file.replace(/\.md$/, "") + ".audit.json";
    writeFileSync(out, JSON.stringify({ lint: l, scorecards: cards, decision: d }, null, 2));
    console.log(`${d.total}/100, ${d.blockers.length} blockers, action ${d.action}. Details: ${out}`);
  } else if (cmd === "watch") {
    const today = opt("today") ?? new Date().toISOString().slice(0, 10);
    const dir = join(ROOT, "watch");
    mkdirSync(dir, { recursive: true });
    const prev = readdirSync(dir).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().at(-1);
    const since = opt("since") ?? (prev ? prev.slice(0, 10) : new Date(Date.parse(today) - 183 * 86400000).toISOString().slice(0, 10));
    const sources = JSON.parse(readFileSync(join(ROOT, "config", "sources.json"), "utf8")).watcher;
    const shared = `# Search landscape watcher\n${readFileSync(join(ROOT, "config", "engine-notes.md"), "utf8")}`;
    const text = await callText({ agent: "search-watcher", shared, docs: [`## Sources\n${JSON.stringify(sources, null, 1)}`], task: `Today is ${today}. Report changes published since ${since}.`, webSearch: { max_uses: 25 }, usageLog: join(dir, "usage.jsonl") });
    const res = await jsonFromText(text, WatchSchema, shared, join(dir, "usage.jsonl"));
    writeFileSync(join(dir, `${today}.json`), JSON.stringify(res, null, 2));
    writeFileSync(join(dir, `${today}.md`), text);
    console.log(`${res.cards.length} change cards since ${since} (${res.cards.filter((c) => c.confirmed).length} confirmed). Review ${join(dir, `${today}.json`)} then: bun scripts/run.ts approve watch/${today}.json <card numbers>`);
  } else if (cmd === "approve") {
    const file = args[1];
    const picks = (args[2] ?? "").split(",").map((n) => Number(n.trim())).filter((n) => n > 0);
    const w = WatchSchema.parse(JSON.parse(readFileSync(join(ROOT, file), "utf8")));
    const notes = join(ROOT, "config", "engine-notes.md");
    const rubricPath = join(ROOT, "config", "rubric.json");
    const rub = JSON.parse(readFileSync(rubricPath, "utf8"));
    const chosen = picks.map((n) => w.cards[n - 1]).filter(Boolean);
    if (!chosen.length) throw new Error("No valid card numbers given.");
    appendFileSync(notes, `\n## Approved ${w.run_date}\n${chosen.map((c) => `- [${c.engine}${c.confirmed ? "" : ", unconfirmed"}] ${c.summary} Action: ${c.proposed_change} Source: ${c.source_url} (${c.published})`).join("\n")}\n`);
    rub.changelog.push({ version: rub.version, date: w.run_date, change: `Engine notes updated from watcher cards ${picks.join(", ")}. Rubric weights or lint thresholds named in those cards need a manual edit and a version bump.` });
    writeFileSync(rubricPath, JSON.stringify(rub, null, 2) + "\n");
    console.log(`Appended ${chosen.length} cards to config/engine-notes.md. Every new run now reads them.`);
  } else if (cmd === "track") {
    const qs = readFileSync(opt("questions") ?? "questions.txt", "utf8").split("\n").map((s) => s.trim()).filter(Boolean);
    const domain = opt("domain") ?? "eccouncil.org";
    const today = opt("today") ?? new Date().toISOString().slice(0, 10);
    const dir = join(ROOT, "tracking");
    mkdirSync(dir, { recursive: true });
    const rows: { question: string; engine: string; cited: boolean; cited_urls: string[]; competitors: string[] }[] = [];
    for (const q of qs) {
      const text = await callText({ agent: "researcher", shared: "# Citation probe\nAnswer as a search assistant would, citing the pages you used.", task: `Answer this question for a reader, citing sources with full URLs in a final 'Sources:' list.\n\nQuestion: ${q}`, webSearch: { max_uses: 3 }, usageLog: join(dir, "usage.jsonl"), stageLabel: "probe-claude" });
      const urls = [...new Set(text.match(/https?:\/\/[^\s)\]>"]+/g) ?? [])];
      rows.push({ question: q, engine: "claude", cited: urls.some((u) => u.includes(domain)), cited_urls: urls, competitors: urls.filter((u) => !u.includes(domain)).map((u) => new URL(u).hostname) });
    }
    for (const e of ["chatgpt", "gemini", "perplexity"]) {
      const key = { chatgpt: "OPENAI_API_KEY", gemini: "GEMINI_API_KEY", perplexity: "PERPLEXITY_API_KEY" }[e]!;
      if (process.env[key]) console.log(`${e}: key found, but no adapter ships yet. Add one in scripts/adapters/${e}.ts returning { answer, citations[] } (see skills/citation-tracker/SKILL.md).`);
    }
    writeFileSync(join(dir, `${today}.json`), JSON.stringify({ date: today, domain, rows }, null, 2));
    const rate = rows.filter((r) => r.cited).length / Math.max(1, rows.length);
    console.log(`Claude probe: ${domain} cited on ${(rate * 100).toFixed(0)}% of ${rows.length} questions. Saved tracking/${today}.json`);
  } else {
    console.log(readFileSync(join(ROOT, "scripts", "run.ts"), "utf8").split("\n").slice(1, 13).join("\n"));
  }
}

main().catch((e) => {
  if (e instanceof StepDone) process.exit(3);
  console.error(`ERROR: ${(e as Error).message}`); process.exit(1);
});
