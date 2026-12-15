---
name: content-pipeline
description: Orchestrates the full EC-Council content run inside Claude Code with subagents: keyword and SERP research, brief, cited dossier, thought-leadership draft, deterministic lint plus four parallel reviewers with hard caps, revision loop, up to 3 infographics, companion repo, JSON-LD, HTML or PDF export, distribution pack and learning. Use for "write a blog/article/white paper on X", "/create", or any request to produce search-optimized thought-leadership content end to end.
---

# Content pipeline (interactive, Claude Code)

The same pipeline runs headless on the Claude API with `bun scripts/run.ts create ...` (see README). This skill is the interactive version: you are the orchestrator, the plugin's agents are your subagents, and every artifact lands in one run folder so the run can be resumed at any stage.

All paths below are relative to the plugin root (`${CLAUDE_PLUGIN_ROOT}`, the folder holding `config/`, `agents/`, `scripts/`).

## 0. Set up the run
1. Resolve inputs: topic, format (key of `config/formats.json`), persona, primary keyword, secondary keywords, author and reviewer (name, job title, credentials, profile URLs), SME notes, product data, canonical URL.
2. Create `runs/<YYYY-MM-DD>-<topic-slug>/` and write `manifest.json` with the inputs, `"stages": {}`, `"passes": []`, `"status": "running"`. Update `stages.<name>` to `done` (with a one-line note) after every stage. If a stage fails, record `error` with the reason and stop; never leave the run without a status.
3. Read once and keep in mind for every subagent brief: `config/brand.json`, `config/formats.json[<format>]`, `config/rubric.json` (with `asset_weights` for the format), `config/engine-notes.md`, `skills/thought-leadership-writing/references/style-guide.md`, and `learnings/approved.md` if it exists.
4. Knowledge pack: if `knowledge/index.json` is missing or older than 7 days, run the `knowledge-library` skill first. Then `bun scripts/knowledge.ts pack --topic "<topic>" --keyword "<primary>" --format <format> --persona <persona> [--persona-name "<name>"] [--product <CODES>] > runs/<id>/00-knowledge.md`. Include this file in every subagent brief: it carries the persona card, product facts, house rules, ADG passages, research leads and authority sources. It is internal: agents never quote or cite it.

## 1. Keywords (subagent: keyword-researcher)
Brief it with the run inputs. Output `01-keywords.md` and the json block as `01-keywords.json`. If the session has a connected keyword-volume source (Search Console, Ahrefs, Semrush, or the Windsor.ai web analytics connector), tell the subagent to use it; otherwise volume stays "not available". If the `searchfit-seo:keyword-clustering` skill is available and the user supplied a keyword list, cluster it first.

## 2. Brief (subagent: strategist)
Give it the run inputs and `01-keywords.md`. Output `02-brief.md`. For persona questions, load `ec-council-learner-persona-builder` if available and the user has persona data. Check the brief has a real thesis, the format's information-gain minimum, question-led H2s, at most 3 infographic slots, and a repo decision. Send it back once if not.

## 3. Research (subagent: researcher)
Give it the inputs and the brief. Output `03-dossier.md` and `03-sources.json`. For white papers, also load the `deep-research` skill if available and let the researcher run its method. Any claim in the brief that ended up in `gaps` must be dropped or turned into an [EXPERT INPUT] request.

## 4. Draft (subagent: writer)
Give it the inputs, brief, keyword json, dossier, author, reviewer and SME notes. Output `04-draft-p1.md`.

## 5. Review loop (pass n = 1..max_passes from the rubric)
1. Lint: `bun scripts/lint.ts runs/<id>/04-draft-p<n>.md --format <format> --keyword "<primary>" --secondary "<a,b>" --persona <persona> --mode draft --today <YYYY-MM-DD> > runs/<id>/05-lint-p<n>.json`.
2. If lint has `fail` or `blocker` items other than placeholders, send the writer the `fix_list` in revision mode first (one cheap pass), overwrite the draft, re-lint. If `grade_level` fails, send only the flagged sections to `plain-language-editor`.
3. Launch the four reviewers in parallel, in a single message: `guardian`, `search-reviewer`, `auditor`, `red-team`. Each gets the article, the failed lint checks with caps, the brief, the keyword json, the dossier json, and only the rubric criteria it owns. Save each JSON to `06-reviews-p<n>/<reviewer>.json`.
4. Decide: `bun scripts/score.ts <format> runs/<id>/05-lint-p<n>.json runs/<id>/06-reviews-p<n>/*.json > runs/<id>/07-decision-p<n>.json`. Record `{n, total, action, blockers}` in the manifest.
5. Act on `action`: `publish_ready` or `needs_human` or `stop_*` ends the loop. `revise` sends the writer the decision's `fix_list` and blockers in revision mode, writing `04-draft-p<n+1>.md`.

Never override the scorer. If the score is capped, the fix is in the text, not in the score.

## 5b. Humanize (subagent: humanizer), once, after the loop ends
1. `bun scripts/humanize.ts clean runs/<id>/<last draft>.md -o runs/<id>/08-before.md`, then `bun scripts/humanize.ts scan runs/<id>/08-before.md`.
2. If the scan reports any strong pattern or more than 4 weak ones per 1,000 words, give the `humanizer` subagent `skills/humanizer/SKILL.md`, the knowledge pack and the draft; it returns the full edited Markdown (embedded mode). Save it as `08-humanize-candidate.md`.
3. `bun scripts/humanize.ts guard runs/<id>/08-before.md runs/<id>/08-humanize-candidate.md`. Keep the candidate only if the guard passes and lint gets no worse; otherwise keep the reviewed draft. Save the result as `08-humanized.md` and use it for every later step.

## 6. Infographics (subagent: visual-director, at most 3)
Give it the final draft and the brief's slots. Save its JSON as `final/infographics/plan.json`, copy the draft to `final/article.md`, then run `bun scripts/infographic.ts runs/<id>/final/infographics/plan.json --out runs/<id>/final/infographics --format <format> --keyword "<primary>" --article runs/<id>/final/article.md`. Open each PNG and check it reads in 3 seconds on a phone; if one does not, fix the spec and re-render. Fix any validation error the script reports.

## 7. Companion repo (subagent: repo-builder), when the format or brief calls for one
Have it write files under `final/repo/<repo-name>/`, run its tests, and write `final/repo/repo.json` with name, description, language and file list. Scan for secrets before finishing. The repo ships a Claude skill at `.claude/skills/<slug>/SKILL.md`, so readers can use it from Claude Code.

## 8. Package
1. Final lint with `--mode final`, saved to `final/lint-final.json`.
2. Metadata from the last search-reviewer scorecard to `final/metadata.json`.
3. Schema: `bun scripts/jsonld.ts runs/<id>/final/article.md --format <format> --url <url> --meta runs/<id>/final/metadata.json --author <author.json> --reviewer <reviewer.json> --infographics runs/<id>/final/infographics/plan.json --repo runs/<id>/final/repo/repo.json --keywords "<primary,secondaries>" > runs/<id>/final/jsonld.json`.
4. Export: `bun scripts/export.ts runs/<id>/final/article.md --jsonld runs/<id>/final/jsonld.json` (add `--pdf` for white papers). For a Word white paper, use the `docx` skill on `final/article.md` if available.
5. Final editorial read: if the `blog-editorial-review` skill is available, run its checklist on `final/article.md`; for any product or CTA copy, apply the `eccouncil-cro-copywriter` redlines.
6. Status: `publish_ready` when final lint has no blockers and the last decision passed; `needs_human` when the only blockers are placeholders or sign-offs; otherwise `needs_revision`.

## 9. Distribution and learning
- `distributor` subagent writes `final/distribution.md`, using the infographics as native assets.
- `feedback-loop` subagent reads all decisions and appends proposed rules to `learnings/pending.jsonl`. Show them to the user; move approved ones into `learnings/approved.md`.

## Report to the user
A short table: final score versus threshold per pass, blockers left, what a human must supply, file paths for the article, infographics, repo, schema and export, and the estimated cost if the run used the API.

## Hard rules
- Never invent an author, reviewer, quote, lab result, statistic or URL. Placeholders are the honest output when inputs are missing.
- Never name, cite or link another cybersecurity training or certification provider or their certifications (config/competitors.json); there is no sign-off override. Never promise rankings, AI answer inclusion or detector evasion.
- Defensive framing for offensive security topics: explain the attack enough to detect and prevent it.
- At most 3 infographics per blog or article.
