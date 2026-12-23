# Thought-leadership engine

A Claude-native, agentic content system for EC-Council's Cybersecurity Exchange. It researches a topic, finds the keywords and questions people search, plans a piece with a defended point of view, writes it, scores it against a rubric that covers SEO, AEO, GEO and AIO (not just SEO), revises until it passes, adds up to three branded infographics, builds a companion GitHub repo readers can use from Claude Code, and packages schema, HTML, PDF and a distribution pack.

It replaces the Lovable "Cert Builder Bot" pipeline and fixes the defects found in the December 2026 audit: runs that stalled in the browser, a review gate no piece ever passed, AI search readiness worth 2 of 26 points and scored leniently, no search update tracking, and no citation measurement.

## Two ways to run it

| | Interactive (Claude Code plugin) | Headless (Claude API) |
|---|---|---|
| Start | `/thought-leadership-engine:create "Kerberoasting detection" --format blog:seo` | `bun scripts/run.ts create --topic "Kerberoasting detection" --format blog:seo --keyword "kerberoasting detection"` |
| Orchestrator | Claude, following `skills/content-pipeline` | `scripts/run.ts` |
| Workers | The plugin's 14 subagents | The same 14 prompts over the Messages API |
| Best for | Editorial runs with a human watching | Scale, schedules, CI |
| Resume | Re-run the command; it reads `manifest.json` | `bun scripts/run.ts resume runs/<id>` |

A third way, for a company deployment: n8n runs the process and OpenRouter supplies a model for each role. The workflows, the role map and the setup steps are in [`n8n/README.md`](n8n/README.md).

All of them write the same run folder: `runs/<date>-<slug>/` with every stage's output, scorecards, decisions, `usage.jsonl` (tokens and estimated cost per call) and `final/`.

## Install

```bash
cd content-engine
bun install
bun test              # 104 deterministic tests, free
```

Headless runs use your Claude Code login by default: with no `ANTHROPIC_API_KEY` set, every stage runs through `claude -p` with the same prompt, model and effort (web stages get WebSearch and WebFetch, structured stages get `--json-schema`). Set `CE_BACKEND=api` and a key to use the Claude API with prompt caching and batch discounts instead.

Playwright is needed for PNG, WebP and PDF output (`npm i -D playwright && npx playwright install chromium` if your machine does not have it). Without it, SVG infographics and HTML still work.

Plugin: add this folder as a local plugin in Claude Code (`/plugin` then add a local marketplace or directory), or copy `agents/`, `skills/` and `commands/` into `.claude/`.

## The pipeline

```
keywords (web search) -> brief (thesis, outline, information-gain plan, infographic slots, repo decision)
  -> research dossier (web search + fetch, exact quotes) -> draft
  -> [lint -> deterministic fix pass -> plain-language pass -> 4 reviewers in parallel -> score with caps -> revise] x up to 3
  -> infographics (max 3, rendered SVG/PNG/WebP, placed under their H2)
  -> companion repo (Claude skill included) -> final lint -> JSON-LD -> HTML (+ PDF for white papers)
  -> distribution pack -> proposed learnings (human approves)
```

| Agent | Job |
|---|---|
| keyword-researcher | SERP intent, consensus, gaps, questions, entities, secondaries |
| strategist | Thesis, outline with answer-first H2s, information-gain plan, infographic slots, repo decision |
| researcher | Primary-source dossier with exact quotes and recency flags |
| writer | Draft and every revision |
| plain-language-editor | Simplifies only sections over the persona's grade target |
| guardian | voice, readability, format, cta |
| search-reviewer | seo, aeo, geo, aio, visuals, plus title, meta, slug, links |
| auditor | accuracy, sourcing, information_gain against top-result consensus |
| red-team | depth, technical, experience, persona |
| visual-director | Up to 3 infographic specs with image-search metadata |
| repo-builder | Companion repo with tests, CI, CLAUDE.md and a Claude skill |
| distributor | Channel plan and social pack |
| feedback-loop | Proposes rule changes for approval |
| search-watcher | Twice-monthly change cards from Google, Bing, OpenAI, Perplexity, Anthropic, schema.org |

## Knowledge library

Agents work from the same EC-Council material the Lovable app holds: Style Guide v1.5, Tone of Voice, brand and banner rules, the plagiarism policy, five editorial process documents, the ADG framework draft and controls overview, 22 products, 11 personas, the research scan, 15 authority sources and the 1,615-term keyword ranking library. `bun run kb:build` indexes `knowledge/sources/` into about 295 searchable chunks (local BM25, no embedding provider, no cost). Every run then gets a pack of about 5K tokens with one persona card, the matching product facts, the rules for its format, ADG passages, the latest news, papers, search and LLM platform changes, our own posts on the topic, ranked keywords for the product, and a freshness line.

The internal documents are gitignored. They are already in `knowledge/sources/` on a working copy; `bun run kb:build` rebuilds the index. Nothing is fetched from Lovable. `knowledge/manifest.json` records what is indexed, by segment.

```bash
bun run kb:search "agentic AI minimum controls" --segment framework,product
bun run kb:pack --topic "Detecting prompt injection in SOC workflows" --keyword "prompt injection detection" --persona practitioner
```

### Live knowledge

`bun run kb:refresh` (twice a week) pulls 46 sources in `config/sources.json` `feeds`: EC-Council's own posts, CISA advisories and KEV, security news, Google and Bing search changes, the main SEO publications, LLM vendor news, arXiv AI security papers, NIST, CISA, OWASP GenAI, MITRE ATLAS, ENISA, UK AISI, and US and Chinese university labs. `--via-claude` covers sources that publish no feed. Runs refresh feeds older than 4 days before building the pack, and the keyword and research stages still search the web live. Your own resources go in `knowledge/sources/intake/` (files or `urls.txt`), then `bun run kb:intake`.

### Competitor firewall

`config/competitors.json` lists 33 training and certification providers, their aliases, 54 certification names and their domains. Nothing on that list can be named, cited or linked in any output, and there is no sign-off override. It is enforced five times: web search blocks their domains, `kb:refresh` and `kb:build` drop items from or about them (and their keywords), the keyword and research stages scrub names and drop their sources before the writer sees them, every agent prompt forbids them, and lint blocks publication on any name, certification or link. `bun run competitors check draft.md` checks a file by hand.

## Humanize pass and text hygiene

After the review loop converges, one `humanize` stage edits the draft with the vendored [blader/humanizer](https://github.com/blader/humanizer) skill (MIT, `skills/humanizer/`), the most-starred agent skill for removing AI writing patterns. `scripts/humanize.ts` does the deterministic parts: it scans for the patterns text matching can find (lint check `ai_tells`, caps voice at 7), strips invisible Unicode (lint check `invisible_chars`, a publish blocker), and runs a fact guard that throws the rewrite away if it drops any number, citation, URL, CVE, ATT&CK ID, credential name, placeholder or code block. The goal is prose readers trust. It does not try to get past AI detectors.

```bash
bun scripts/humanize.ts scan draft.md
bun scripts/humanize.ts clean draft.md
bun scripts/humanize.ts guard before.md after.md
```

## The Claude app (replaces Lovable)

The Lovable Content Engine now runs as a Claude app on your own Claude login: same pages, same 13-agent pipeline, same scoring, learning, visuals, keywords, calendar and chat, with no Lovable, Supabase, Gemini or API keys. It lives in `app/` (see `app/README.md` and `app/ARTIFACT.json` for the link). Open it on claude.ai, press **Import from Lovable** once to bring every table across, and work there from then on. It starts private to you; share it from its page when the team is ready.

What a page cannot do, Claude Code does (`skills/app-worker`): the twice-weekly research scan for the knowledge library (`bun scripts/app-research.ts`), and research for one piece. When the library is thin for a long piece, the app asks whether to find sources first; Claude Code then finds primary sources, opens each page, and stores only passages that appear word for word on it (`bun scripts/app-piece-research.ts`). The piece carries on by itself when they arrive. The app's Lovable source is copied in locally and never committed, because this repository is public.

Every engine run still ends with `final/lovable-bundle.json` (also `bun run bundle runs/<id>`): the article, each review pass and each infographic, shaped like the app's `content_items`, `content_passes` and `content_visuals` tables. Approved rules from the Learning page are synced to `learnings/approved.md` (local only) and every agent reads them.

## How scoring works (rubric v3)

16 weighted criteria in `config/rubric.json`, each owned by one reviewer. Pass mark 82 with zero blockers, at most 3 passes, stop early when a pass gains under 2 points.

The deterministic linter (`scripts/lint.ts`, about 35 checks, no model calls) caps criteria when the text fails a measurable rule. No 40 to 60 word answer capsule caps AEO at 5. No References section caps GEO at 4. No byline or reviewer caps AIO at 5. Blockers that stop publication: guaranteed outcomes, any competitor name, certification or link, keyword stuffing, 4 or more stock AI phrases, and open `[VERIFY]`, `[AUTHOR]`, `[REVIEWER]` or `[EXPERT INPUT]` placeholders in final mode.

Search-related criteria (seo, aeo, geo, aio, visuals) now carry 10 of 34 points, up from 4 of 26.

The pass mark is checked against editors, not assumed. After reading a finished piece, the editor records `bun run verdict runs/<id> --accepted yes|no --notes "..."`. `bun run calibrate` compares verdicts with final scores, suggests a threshold once 12 verdicts exist, and lists criteria where rejected pieces scored as high as accepted ones. It never edits the rubric: a change is a version bump you make.

## Formats

`blog:seo`, `blog:pmm`, `article:thought-leadership`, `whitepaper`, `resource:guide`, `resource:cheat-sheet`, defined in `config/formats.json` (length, FAQ count, takeaways, required sections, citations, infographic limit, repo policy, schema types, information-gain minimum).

## Staying current

- `bun run kb:refresh` twice a week (cron `23 6 * * 1,4`): news, papers, search and LLM changes, our own posts. `bun run kb:status` shows freshness.
- `bun scripts/run.ts watch` (or `/thought-leadership-engine:watch`) on the 1st and 15th. Cron: `17 9 1,15 * *`.
- Approve cards with `bun scripts/run.ts approve watch/<date>.json 1,3`; they are appended to `config/engine-notes.md`, which every writer and reviewer call reads.
- `bun scripts/run.ts track --questions questions.txt` measures citations. Claude is built in; ChatGPT, Gemini and Perplexity need adapters and their own keys (see `skills/citation-tracker`).
- The watcher source URLs in `config/sources.json` were set from documentation known in mid 2026; the first run reports any that no longer resolve.

## Cost

All stages default to Claude Opus 5.5 ($4 input, $20 output per million tokens), with effort tuned per stage (high for the writer, low for extraction and visuals). The shared context is cached for an hour and the draft is cached across the four reviewers. `--batch` sends reviewers through the Message Batches API at half price. Server-side refusal fallbacks are on, because security topics can trip the cyber classifier. Every call's tokens and estimated cost land in `usage.jsonl`; change models per stage in `config/models.json`.

Measured figures for the app's engine are in `docs/BUILD_PLAN.md` (rev 6 onward). The headless runner here has no measured live run yet.

## Reused Claude skills

When available in the session, the pipeline calls: `deep-research` (white paper research), `blog-editorial-review` (EC-Council editorial SOP), `eccouncil-cro-copywriter` (compliance redlines for product and CTA copy), `ec-council-learner-persona-builder` (personas), `searchfit-seo:keyword-clustering` (keyword lists), `docx` (Word white papers) and `claude-api` (when changing the runner).
