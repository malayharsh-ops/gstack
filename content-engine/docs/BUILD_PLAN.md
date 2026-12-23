# Build plan: turnkey agentic content engine

Updated 2026-12-15 (rev 8: ready on first open, section 20. The live app opens with its personas, approved rules and knowledge library, the first scheduled research scan has run, and the screens a new user meets describe this app. One real piece through the published app is still to be run). Rev 7: research for each piece, section 19. A long piece with a thin library can wait while Claude Code finds primary sources and checks every passage against the page it opened. Built, tested and proven on live pages from three publishers, one of them a PDF, after the owner allowed 13 more primary-source sites; its effect on the score is not measured yet. Rev 6: the app's pipeline restructured and measured, section 18. Engine efficacy 83 out of 100, up from 48; one of each asset type costs 58% less at list price. Rev 5, Claude only: The Lovable app is rebuilt as a Claude app on the owner's Claude login (section 17), its data moves across with one click, and the headless engine runs on the Claude Code login with no API key. Lovable is no longer needed. Rev 4 added the cockpit loop, calibration, the full pipeline and agent roster, risks and the go-live checklist.

## 1. Outcome

Aspiring cyber defenders learn from accurate, easy-to-read EC-Council pieces that search engines and AI answer engines cite. The engine researches, writes, reviews, illustrates and packages each piece with one command or one slash command. North-star metric: pieces accepted by an editor each week.

Hard rules, enforced in code rather than left to prompts:

- No other cybersecurity training or certification provider, or their certifications, is ever named, cited or linked. No override.
- No invented authors, reviewers, quotes, statistics, lab results or URLs. In the plugin engine, unknowns stay as `[VERIFY]`, `[AUTHOR]`, `[REVIEWER]`, `[EXPERT INPUT]` and block publication. In the app (section 18) no model writes a placeholder: what is missing is left out, listed for a person, and approval stays locked until a person supplies it.
- No promises of rankings, AI answer inclusion, or AI-detector evasion.
- At most 3 infographics per blog or article.
- Nothing reads or writes Lovable. The one-time import is off by default (build switch `CE_LOVABLE_IMPORT=1`) and is not in the published app.

## 2. Architecture

| Layer | Runs where | Does what |
|---|---|---|
| Editorial cockpit | Content Engine Claude app (`app/`), on the owner's Claude login | The Lovable app's pages and pipeline: generate, review, score, visuals, library uploads, personas, keywords, calendar, chat, approvals, feedback, Learning page |
| Knowledge | `knowledge/` in the engine, synced from Lovable, refreshed twice a week | 12 docs, 22 products, 11 personas, 1,615 ranked keywords, 57 research items, 15 authority sources, 6 approved learnings, plus live feeds from 46 sources. 297 chunks today, local BM25 search, per-run pack of about 5K tokens |
| Engine | Claude Code plugin (subagents) or headless runner (Claude API) | 16 agents, rubric v3 with deterministic caps, resumable runs |
| Delivery | `runs/<id>/final/` | Article, up to 3 infographics (PNG, WebP, SVG), JSON-LD, HTML, PDF, companion repo, social pack, Lovable import bundle |
| Measurement | Editor verdicts, watcher, citation tracker, analytics connectors | Threshold calibration, search update cards twice a month, AI answer citations, traffic and conversions |

Two ways to run, one set of prompts: in Claude Code, `/thought-leadership-engine:create` runs on subagents; headless, `bun scripts/run.ts create` runs each stage through `claude -p` on the same login (or the Claude API with `CE_BACKEND=api`). Neither needs an API key. Both write the same run folder.

## 3. Pipeline

Every stage writes its output and status to `runs/<id>/manifest.json`, so a failed run resumes where it stopped and never sits in "generating".

| # | Stage | Agent or code | Output |
|---|---|---|---|
| 0 | Freshness gate | `refresh.ts` | Refreshes feeds older than 4 days (skip with `--no-refresh`) |
| 1 | Knowledge pack | `knowledge.ts` | `00-knowledge.md`: persona, products, style rules, keyword lines, newest news, papers, search and LLM changes, our own posts |
| 2 | Keywords | keyword-researcher (web search) | `01-keywords.json`: intent, questions, entities, gaps; competitor results dropped |
| 3 | Brief | strategist | `02-brief.md`: angle, outline, anchors, repo yes or no |
| 4 | Research | researcher (web search) | `03-sources.json`: dated primary sources with quotes; competitor sources dropped |
| 5 | Draft | writer (high effort) | `04-draft-p1.md` |
| 6 | Lint fix | code then writer | Deterministic fixes for measurable failures |
| 7 | Plain language | plain-language-editor | Shorter sentences, glossed jargon, same facts |
| 8 | Review | guardian, search-reviewer, auditor, red-team in parallel | `06-reviews-p<n>/*.json` scorecards |
| 9 | Decide | `score.ts` | `07-decision-p<n>.json`: total, caps, blockers, fix list |
| 10 | Revise | writer | Up to 3 passes; stops early when a pass gains under 2 points |
| 11 | Humanize | humanizer skill plus fact guard | Kept only if every protected fact survives and lint gets no worse |
| 12 | Visuals | visual-director plus renderer | Up to 3 infographics placed under the H2 they summarize |
| 13 | Repo | repo-builder | Companion repo with tests and CI when the format or brief calls for one |
| 14 | Package | code | Final lint, JSON-LD, metadata, HTML, PDF for white papers, run status |
| 15 | Distribution | distributor | Social pack and distribution plan |
| 16 | Bundle | `bundle.ts` | `final/lovable-bundle.json` for the app's review queue |
| 17 | Learn | feedback-loop | Proposed rules to `learnings/pending.jsonl` for human approval |

Final status is one of `publish_ready` (score at or above the pass mark, zero blockers), `needs_human` (only placeholders left, such as author or expert input), `needs_revision`, or `error` with the failing stage named.

## 4. Agents and models

| Agent | Job | Model and effort |
|---|---|---|
| keyword-researcher | Search intent, consensus, gaps, questions, entities | Opus 5.5, low |
| strategist | Angle and outline with a defended point of view | Opus 5.5, medium |
| researcher | Primary sources with dated quotes | Opus 5.5, medium |
| writer | Draft and revisions | Opus 5.5, high |
| plain-language-editor | Readability pass | Opus 5.5, low |
| guardian | Voice, brand, format, CTA, competitor check | Opus 5.5, medium |
| search-reviewer | SEO, AEO, GEO, AIO, visuals, metadata | Opus 5.5, medium |
| auditor | Accuracy, sourcing, information gain | Opus 5.5, medium |
| red-team | Experience, depth, technical rigour, persona fit | Opus 5.5, medium |
| humanizer | Edits out AI writing patterns, keeps facts | Opus 5.5, medium |
| visual-director | Infographic plan | Opus 5.5, low |
| repo-builder | Companion repo | Opus 5.5, medium |
| distributor | Social pack | Opus 5.5, low |
| feedback-loop | Proposes rules from review history | Opus 5.5, low |
| search-watcher | Search and AI answer-engine changes, twice a month | Opus 5.5, low |
| feed-scout | Reads sources that publish no feed | Sonnet 5.5, low |
| source-scout | Names primary-source pages for one piece, with web search only; it never opens a page | Sonnet 5.5, low |
| passage-clerk | Copies citable passages out of one fetched page, word for word; a script checks each one | Sonnet 5.5, low |

Overrides go in `config/models.json`. The shared context (brand, style guide, rubric, approved learnings) is frozen per format so the prompt cache holds across runs.

## 5. Knowledge

### What the engine indexes

| Segment | Lovable app index today | Engine index now |
|---|---|---|
| Source documents | 3 of 12 (rebuilt Nov 6, before 9 were added) | 12 of 12 |
| Products | 0 (ingest never completed) | 22 |
| Personas | 0 (not an indexed type) | 11 |
| Authority sources | 0 (listed, never fetched) | 15 |
| Research | 59 | 57 (2 from a competitor site dropped; 90-day half-life ranking) |
| Keyword ranking library (1,615 terms) | In app code, not indexed | 32 chunks by product; 6 competitor keywords dropped |
| Approved learnings | Used by the app's agents | 6 rules, read by every engine agent |
| Live news, papers, search and LLM changes, own posts | 0 (research feed never scheduled) | 46 sources, refreshed twice a week |

### What the Lovable app actually holds

Checked 2026-12-10 against both Lovable projects in the workspace, their databases, storage and the full chat history.

| Asset you placed | Where it is | In the engine |
|---|---|---|
| Style Guide, Tone of Voice, brand manual, plagiarism policy, 5 process docs, ADG framework and controls, AI portfolio | App code (`src/data/knowledge.json`), 12 docs | Yes, 12 of 12 |
| Keyword ranking sheet (ECC products) | App code (`src/data/keywords.json`), 1,615 terms | Yes |
| Personas deck, 22 products | Database and app code | Yes |
| Team feedback (consolidated PDF, two reviewer docs) | Distilled into 86 agent learnings: 6 approved, 76 proposed, 4 retired | 6 approved rules synced; 76 wait for your review in the app |
| "Your added documents" in the Knowledge Base page | `knowledge_docs` table: 0 rows, 0 inserts ever recorded | Nothing to sync |
| Authority library snippets | `knowledge_snippets`: 0 rows | Nothing to sync |
| 30+ resources, top SEO platforms and posts, your top-ranking blogs | Not found in either project's code, database, storage, project or workspace knowledge, or chat uploads | Needs re-supplying through `knowledge/sources/intake/` |

The only URL given to the app's agent as a benchmark was a competitor's resources library. It is on the competitor list and is never fetched.

### Live knowledge

| Category | Sources | Window | Feeds the pack as |
|---|---|---|---|
| Our published posts | Cybersecurity Exchange feed and sitemap | Full archive | Internal link candidates; angles not to repeat |
| Cyber news | CISA advisories and KEV, UK NCSC, The Hacker News, BleepingComputer, Dark Reading, SecurityWeek, Krebs | 45 days, 30-day half-life | Latest developments, primary source required |
| Search updates | Google Search Central and status dashboard, Bing, Search Engine Land, Roundtable, Search Engine Journal, Moz, Ahrefs, Semrush, Backlinko | 180 days | Newest 4 always in the pack |
| LLM updates | OpenAI, Google AI, DeepMind, Anthropic, Perplexity, Bing search, Meta AI | 180 days | Newest 3 always in the pack |
| AI security papers | arXiv cs.CR, NIST, CISA AI, OWASP GenAI, MITRE ATLAS, ENISA, UK AISI, Stanford, MIT, CMU, Berkeley, Purdue, Georgia Tech, Tsinghua, Peking, Zhejiang, Shanghai Jiao Tong, Fudan, CAS IIE | 365 days | Papers matched to the topic |

`bun run kb:refresh` fetches the 26 sources with feeds for free; `--via-claude` covers the 20 with none through web search on Sonnet at low effort. A refresh where every source fails keeps the old date, so a blocked network shows as stale instead of fresh. The keyword and research stages still search the web live, so a piece is never limited to what the library holds. Your own resources go in `knowledge/sources/intake/` as files or a `urls.txt` (optional `segment | url` per line), then `bun run kb:intake`.

## 6. Competitor firewall

`config/competitors.json`: 33 providers with aliases and domains, 54 certification names. No sign-off override.

| Layer | What it does |
|---|---|
| Web search | Every search call blocks their domains |
| Library | `kb:refresh` and `kb:build` drop items from or about them and their keywords (today: 2 research items, 6 keywords), and strip names from internal guidance |
| Stage outputs | Keyword report and research dossier are scrubbed and their sources dropped before the strategist and writer read them |
| Prompts | Strategist, keyword researcher, researcher, writer, guardian and feed scout forbid naming, citing, linking or comparing |
| Lint | Publish blocker on any name, alias, certification or domain, including inside link targets |
| Export | The Lovable bundle is scrubbed once more before it is written |

Ambiguous terms are handled: bare CISA (the agency) and C|SA (EC-Council's Certified SOC Analyst) are allowed; "CISA certification" is blocked. Short names that are also common words (SANS, INE, PMI) match only in their exact case.

## 7. Writing quality

### Open-source repos reviewed (GitHub, by stars, 2026-12-10)

| Repo | Stars | License | Decision |
|---|---|---|---|
| blader/humanizer | 79,146 | MIT | Adopted as `skills/humanizer/`, run once per piece as the `humanize` stage |
| op7418/Humanizer-zh | 24,750 | MIT | Not needed (English only today) |
| AIScientists-Dev/academic-humanizer | 7,443 | not detected | Watch for white papers; no license, so not vendored |
| AhmadHassan-BTed/Turnitout-Humanizer | 13,036 | not detected | Excluded: markets itself as a plagiarism similarity evader |
| guillaumemeyer/watermarks-remover | 30,157 | MIT | Partly adopted: invisible-character clean-up only, rebuilt in `scripts/humanize.ts` |
| GargantuaX/gemini-watermark-remover | 5,849 | MIT | Excluded |
| D-Ogi/WatermarkRemover-AI | 2,210 | MIT | Excluded |

The humanizer edits for readers and keeps every fact; its own README says it does not try to get past AI detectors. Invisible characters break rendering and can carry hidden prompt-injection text, so removing them is hygiene and lint blocks them at publish. Removing statistical watermarks, C2PA credentials or visible image watermarks hides provenance and can infringe copyright; the engine needs none of it because infographics are drawn in code.

Proof on a live draft read from the Lovable app:

| Measure | Before | After |
|---|---|---|
| AI writing patterns (scanner) | 7 (6.3 per 1,000 words) | 1 (0.9 per 1,000 words) |
| En or em dashes / curly quotes | 2 / 8 | 0 / 0 |
| Lint checks passed | 21 of 36 | 23 of 36 |
| Sentence length spread (words) | 5.7 | 8.9 |
| Protected facts kept | n/a | all, guard OK |

### Scoring

16 weighted criteria (34 points) in `config/rubric.json`, each owned by one reviewer. Pass mark 82 with zero blockers, at most 3 passes. The deterministic linter (36 checks, no model calls) caps criteria when the text fails a measurable rule: no 40 to 60 word answer capsule caps AEO, no References section caps GEO, no byline or reviewer caps AIO. Publish blockers: guaranteed outcomes, any competitor, keyword stuffing, 4 or more stock AI phrases, invisible characters, and open placeholders in final mode.

### Formats

| Format | Words | Infographics | Companion repo |
|---|---|---|---|
| `blog:seo` | 1,500 to 2,200 | up to 3 | optional |
| `blog:pmm` | 1,200 to 1,800 | up to 3 | none |
| `article:thought-leadership` | 1,800 to 2,800 | up to 3 | recommended |
| `whitepaper` | 3,500 to 6,000 | up to 3 | recommended |
| `resource:guide` | 2,000 to 3,500 | up to 3 | required |
| `resource:cheat-sheet` | 900 to 2,000 | 1 | recommended |

## 8. Cockpit loop: Lovable in, Lovable out

**Superseded in rev 5.** The cockpit is now the Content Engine app on Claude (section 17), with its own pipeline and data. This section records the link that was planned for the Lovable app. Nothing is sent to Lovable.

| Direction | What moves | How |
|---|---|---|
| App to engine | Docs, products, personas, research, authority sources, keywords | `knowledge-library` skill through Lovable MCP reads, then `bun run kb:build` |
| App to engine | Approved learnings (Learning page) | Sync step 8 writes `learnings/approved.md`; every agent reads it |
| Engine to app | Finished run | `final/lovable-bundle.json` shaped like `content_items`, `content_passes`, `content_visuals`; the app's "Import run" button (change request item 7) loads it into the review queue |
| Engine to app | Proposed rules | `learnings/pending.jsonl`; review alongside the app's 76 proposed rules |
| Editor to engine | Accept or reject | `bun run verdict runs/<id> --accepted yes` (or `no`), later written by the app's approve button |

Format mapping in the bundle: `blog:seo` to blog/seo, `blog:pmm` to blog/pmm, `article:thought-leadership` to blog/authored, `whitepaper` to resource/whitepaper, `resource:guide` to resource/guide, `resource:cheat-sheet` to resource/cheat-sheet. `publish_ready` and `needs_human` runs land as `review`; others as `draft`.

## 9. Calibration

The pass mark of 82 is a starting guess until editors say otherwise. `bun run calibrate` reads every run with a verdict, sweeps thresholds 60 to 95, and picks the one with the best balanced accuracy (ties go to fewer false passes). It recommends nothing until 12 verdicts exist and lists rubric blind spots: criteria where rejected pieces scored as high as accepted ones. It never edits the rubric; adopting a new threshold is a version bump with a changelog line.

## 10. Status

| Component | State |
|---|---|
| 18 agent prompts, 13 skills, 4 commands, plugin manifest | Built |
| Lint (36 checks), scoring with caps, rubric v3 | Built, tested |
| Infographics, JSON-LD, HTML and PDF export | Built, tested end to end |
| Knowledge library, packs, keyword library, approved learnings | Built, tested |
| Humanize stage, AI-pattern scan, invisible-character clean-up, fact guard | Built, tested, proven on one live draft |
| Live feeds, intake, freshness gate | Built, tested with fixtures; no live pull yet because this session's network blocks the feed hosts |
| Competitor firewall (6 layers) | Built, tested |
| Research for one piece (app request, worker, passage check) | Built, tested, proven on live pages from three publishers, one of them a PDF (section 19) |
| Lovable import bundle | Built, tested with a synthetic run |
| Editor verdicts and calibration | Built, tested; 0 verdicts so far |
| Headless Claude API runner | Built, fails safely; not yet run live (no credentials in the build session) |
| Lovable management API adapter | Built; untested because `api.lovable.dev` is blocked by this session's network |
| Citation tracker | Claude probe only; ChatGPT, Gemini and Perplexity adapters not written |
| Search watcher source URLs | Unverified until the first watcher run |

104 engine tests and 252 app tests pass; TypeScript compiles clean.

## 11. Phases

| Phase | Work | Exit criteria | Human team | CC + engine |
|---|---|---|---|---|
| 0. Access and safety | `ant auth login` or set `ANTHROPIC_API_KEY`; store `LOVABLE_API_KEY` as a secret; allow `api.lovable.dev` and the 26 feed hosts, or run the engine on your machine; move the engine to a private repo; Lovable Phase 0 lockdown; reset the 10 stuck items | Live run possible, app locked down | 2 days | 1 hour |
| 1. Knowledge | Done: sync, index, packs, keyword library, approved learnings, live feeds, firewall. Next: re-supply the 30+ resources and top blog URLs through intake; first `kb:refresh --via-claude`; schedule it Mon and Thu; review the 76 proposed learnings; confirm every `[VERIFY]` product fact | Feeds under 4 days old; your resources indexed; no `[VERIFY]` facts left | 1 week | 1 hour plus owner review |
| 2. Pilot | 3 live pieces: `blog:seo`, `article:thought-leadership`, `whitepaper`. Record cost, time and an editor verdict per piece | Editor accepts 2 of 3; measured cost per piece | 2 weeks | 1 day |
| 3. Calibrate | Built. Collect 12 verdicts, run `bun run calibrate`, adjust threshold and caps with a rubric version bump | Score predicts editor acceptance | 1 week | 2 hours |
| 4. Cockpit link | Engine side built (bundle, learnings sync, verdict file). App side: "Import run" and verdict buttons (change request items 7 and 8) | Pieces flow engine to cockpit to approval without copy-paste | 1 week | 1 day |
| 5. Measure | Citation adapters for ChatGPT, Gemini, Perplexity; Search Console and GA4 through the Windsor.ai connector; monthly report | Per-piece citations and clicks tracked | 2 weeks | 1 day |
| 6. Scale | Batch API for reviews, watcher every two weeks, weekly knowledge sync, calendar-driven runs | 10 pieces a week at measured cost | 2 weeks | 1 day |

## 12. Lovable app change request (needs approval before sending, uses credits)

**Withdrawn in rev 5.** Never sent, and no longer needed: the app runs on Claude (section 17). Kept for the record.

1. Run "Update library" once: it ingests the 9 unindexed documents with no code change.
2. Add `persona` and `authority` to `SOURCE_TYPES` in `src/lib/kb.server.ts` so the app's agents can retrieve them.
3. Keep rebuilding the other types when one type fails, and show the failed type, instead of stopping at the first error.
4. Fetch and summarise each authority source on a schedule and set `last_refreshed`.
5. Remove the SANS Internet Storm Center feed from `src/lib/research.server.ts` and the competitor benchmark from the plan; add the competitor list to the Guardian check.
6. Phase 0 security items from the repair plan.
7. "Import run": upload a `lovable-bundle.json` and its files; insert one `content_items` row (status `review` or `draft`), its `content_passes`, its `content_visuals`, and the images into storage. Reject a bundle whose `schema` is not `ec-content-engine/lovable-bundle@1`.
8. Accept and reject buttons on imported items that record the editor's verdict, so the engine's calibration reads real decisions.

## 13. Risks

| Risk | Effect | Mitigation |
|---|---|---|
| Feed hosts blocked by network policy | Packs go stale | Freshness gate marks STALE; `--via-claude` fallback; run on your machine or allow the hosts |
| A competitor slips through an unlisted alias | Brand and policy breach | Six layers; lint blocks at publish; add aliases to `config/competitors.json` and re-run tests |
| Pass mark does not match editors | Wasted revisions or weak pieces shipped | Calibration from verdicts after 12 pieces |
| Product facts out of date | Wrong exam or course details | `[VERIFY]` placeholders block publication until an owner confirms |
| Internal documents leak | Confidential material public | `knowledge/sources/` and `learnings/` gitignored; private repo recommended |
| Cost drift | Budget overrun | `usage.jsonl` per call; per-stage effort; prompt caching; Batch API in Phase 6 |

## 14. Run book

```bash
cd content-engine && bun install
ant auth login                      # or set ANTHROPIC_API_KEY
bun run kb:build                    # after a knowledge sync
bun run kb:intake                   # after adding files or urls.txt to knowledge/sources/intake/
bun run kb:refresh -- --via-claude  # twice a week (Mon and Thu, cron 23 6 * * 1,4)
bun run kb:status                   # freshness per category
bun scripts/run.ts create --topic "Detecting prompt injection in SOC workflows" --format blog:seo \
  --keyword "prompt injection detection" --persona practitioner --persona-name "SOC Analyst Sofia" --product-code CSA
bun scripts/run.ts resume runs/<id> # after any failure
bun run bundle runs/<id>            # rebuild the Lovable import file
bun run verdict runs/<id> --accepted yes --notes "ready"
bun run calibrate                   # after 12 verdicts
bun run competitors check draft.md  # check any file by hand
bun scripts/run.ts watch            # 1st and 15th of the month
```

In Claude Code: `/thought-leadership-engine:create`, which runs on subagents and needs no API key.

## 15. Decisions needed

This is the rev 4 list. Since then the twice-weekly research scan was scheduled, the network environment was approved and the Lovable change request was withdrawn. What is open today is in section 18.7.

- Re-supply the 30+ resources, SEO platform list and your top-ranking blog URLs (files or a URL list).
- Allow the 26 feed hosts in this environment, or run `kb:refresh` on your machine.
- Schedule the Mon and Thu refresh.
- Review the 76 proposed learnings in the app's Learning page.
- Review `config/competitors.json`: add or remove providers.
- Private repo for the engine (internal documents are gitignored either way).
- Who confirms `[VERIFY]` product facts for AI|E, C|AIPM, C|OASP and C|RAGE.
- Withdrawn in rev 5: the Lovable change request and the reset of the 10 stuck items. Still the owner's to decide while the Lovable app stays online: its Phase 0 security items.

## 16. Not measured yet

Editor acceptance rate: 0 editor verdicts so far, so the pass mark is uncalibrated. Cost per piece and time per piece are now measured for the app's pipeline (section 18.3 and 18.4). The plugin engine (sections 3 to 9) is still unmeasured.

## 17. Claude app: the Lovable app, rebuilt on Claude

**Goal.** Stop using Lovable. The same application, knowledge, capability and feedback run inside Claude, on the owner's login first and the team's later.

| Lovable | Claude app | Status |
|---|---|---|
| 13 pages: dashboard, generate, content, amplify, library, calendar, products, personas, keywords, knowledge, agents, learning, brand, guide | Same pages and components, copied verbatim, plus an Import page | Built; every page loads with no errors in a browser test |
| Pipeline: strategist, persona, researcher, writer, plain language, 6 reviewers, feedback, distributor, repurposer, revise, finalize, analytics, extras | Same code (`pipeline.functions.ts`), every model call on Claude: planning and drafting on the strongest tier, reviews on the standard tier, long answers continued automatically | Built |
| Supabase Postgres, 14 tables, 2 RPCs | Artifact database through a Supabase-shaped shim; `merge_item_outputs` serialized per item; rows over 256 KiB split into chunks | Built, 8 shim tests |
| pgvector knowledge search | BM25 ranking over the same chunks | Built |
| Gemini images and image review | Claude draws on-brand SVG infographics, rendered to PNG; Claude reviews the rendered image | Built |
| Research cron (feeds) | Job queue in the app; Claude Code fetches feeds and writes briefs (`skills/app-worker`) | Built; runs when you ask Claude Code or on a schedule you approve |
| Nothing: facts came from the model's memory | Research for one piece: the run waits, Claude Code finds primary sources and stores only passages that match the page word for word (section 19) | Built; proven on live pages; needs a Claude Code session to do the fetching |
| All Lovable data | One-click import through the Lovable connector, read only, every row with its original id, big rows read in slices | Built, off by default since 15 Dec 2026: the published app has no import page and no Lovable connector |
| A browser tab on lovable.app | Installs as a desktop app (own window, Dock or taskbar icon, review-count badge) from the Claude desktop app on Mac, Windows or Linux; opens on Android and iPhone in the Claude mobile app with a phone layout | Built; phone sizes checked on Android and iPhone screen sizes with no sideways scrolling on any page |
| Visual image files in Lovable storage | Briefs, prompts, alt text and captions import; images are redrawn with one click each | The storage files cannot be reached from the app |

**Changes from the Lovable code.** Each is a build-time patch that must match exactly once (`app/src/claude/patches.ts`): no embeddings, downloads and delete confirmations that work inside Claude, and the competitor firewall (Lovable prompts and copy benchmarked against a competitor's resource library and suggested citing a competitor's study; both removed; 6 competitor keywords dropped from the keyword library; one competitor feed dropped from research).

**Team rollout.** Share the app from its page on claude.ai. Everyone with access works on the same database; Contributors and up can write. Each person's Claude use counts against their own plan.

**Limits.** The page cannot browse the web: research briefs and the sources for one piece come from requests that Claude Code fills (section 19), and a draft may cite only what the library holds. Token counts in the app are estimates; cost sits on each person's Claude plan, not in the app.

## 18. Rev 6: the app's pipeline, restructured and measured

**Goal.** Study the team's reviews, this plan and the app as built; find why drafts came back the same way each time; restructure the pipeline; measure the result. Everything in this section is the Claude app in `app/`. The headless plugin engine (sections 3 to 9) is unchanged.

### 18.1 What the study found

The team's four written reviews hold 35 distinct points (`app/measure/feedback-audit.json`, paraphrased, no names). Read against the app's code and a measured baseline run of five asset types, they trace back to seven structural causes, not to wording in a prompt.

| # | Cause in the pipeline as ported | What the team saw | Measured on the baseline |
|---|---|---|---|
| 1 | The outline was free text. No code could hold a draft to it. | Topic and search-intent drift, forced keywords, the certification named only at the end | 0 of 5 pieces reached the pass mark |
| 2 | The writer wrote facts from memory and tagged what it was unsure of `[VERIFY]`. | Unverified statistics, a wrong publisher on a figure, a made-up byline | 43 placeholders and 1 invented byline left in 5 final drafts |
| 3 | Six reviewer seats were model calls, on every pass, and were asked to estimate what code can count. | Slow runs, reviews that disagree about length | 18 calls a piece, whatever the format |
| 4 | Work only a person can do (byline, code sign-off, a page link) was scored as a draft fault. | Pieces that never pass however often they are revised | Final scores of 59 to 64 after two full passes |
| 5 | One pipeline for every format. | A social pack planned, researched and reviewed like a long article | 18 calls and 470K tokens for one social post pack |
| 6 | A run lived in the browser tab. | Stuck "generating" pieces | 1 of 5 runs crashed after 5 calls, with nothing to resume |
| 7 | Every step reasoned at the same level, and the level each step asked for was dropped. | Cost | See 18.4 |

### 18.2 The restructuring plan, and what was built

One sentence: **plan first, evidence second, checks before reviewers, people's work kept apart, and a run that can be stopped and resumed.** The new code is in `app/src/claude/v2/` and replaces the run loop through build-time patches; the pages, data and prompts the team knows are otherwise the same.

| Step | What changed | Where |
|---|---|---|
| Reader profile | The reader, format and brief fix the word range, how technical the piece may be, how much code it may carry and how many FAQ questions it has, before anything is written. | `profile.ts` |
| Keywords | Assigned keywords that are about another subject are set aside and shown to the person. The field's own question ("what is cybersecurity") is kept only for a piece about the field. | `keywords.ts` |
| Plan | The Strategist returns a contract: reader question, H1, direct answer, sections with what each must prove, FAQ, where the certification goes, call to action, meta title and description. Code validates it, and a faulty plan is repaired before any drafting. A headline that already holds the keyword's words is not rewritten to quote the phrase. | `contract.ts` |
| Evidence | Sources come from three places only: links the person pasted, library items on the piece's subject, and the standing authority list. A library item that shares only the field's common words is left out. The research step builds a list of claims, each tied to a source that states it. Rev 7 adds a fourth place: passages researched for the piece (section 19). | `evidence.ts` |
| Draft | The writer gets the contract, the evidence list and the reader rules. It may not cite from memory and never writes a placeholder or a byline. | `prompts.ts` |
| Automatic checks | Brand, competitor, search, editorial, contract, evidence, code and counted format limits run in code. A figure no source states, a link outside the evidence, a CVE number nobody named, a figure credited to the wrong publisher, a missing planned section, a post over its counted limit: each is a blocker found without a model call, and repaired in one call before any reviewer is paid. | `gates.ts`, `format.ts`, `code.ts` |
| Review | Two model reviewers (the editorial checklist and a red team) replace six seats. The brand, search and attribution seats are filled by the automatic checks. Reviewers are handed what the app counted, so they judge the writing. | `rubric.ts`, `runner.ts` |
| People's work | Byline, reviewer and date, expert sign-off on code, the program page link and thin sourcing are listed for a person. They never cost a model pass, and approval stays locked until a person supplies them. | `gates.ts`, `RunPanel.tsx` |
| Revision | At most three passes. A pass that gains fewer than 2 points stops the loop. A draft within 5 points with no blocker gets located line edits, not a rewrite. | `runner.ts`, `edits.ts` |
| Short formats | A social pack or a newsletter is written from its source and read by one reviewer: no planning, no research, counted limits. | `runner.ts`, `format.ts` |
| Run state | Every stage is saved. Stop and Resume work, a usage limit pauses the run, a brief rate limit is waited out once, and a run cut off by a closed tab carries on when the app opens. | `runner.ts`, `schema-defaults.ts` |
| Reasoning level | Each step asks for a tier and an effort level, and both now reach the model: planning and line edits at low effort, drafting and review at medium. | `ai.ts`, `runner.ts` |

### 18.3 Before and after, measured

Five briefs, one per asset type, were run through the pipeline as ported ("before") and through the restructured one ("after"), with every model call logged (`app/measure/`, method in its README). Same briefs, same knowledge library, same models. "Passed" means the last review reached the pass mark of 80 with no blocking item open. It does not mean publish-ready.

| Asset type | Calls, before / after | Tokens, before / after | List-price cost, before / after | Minutes, before / after | Before: outcome | After: outcome |
|---|---|---|---|---|---|---|
| Blog (SEO, student reader) | 18 / 15 | 454K / 207K | $2.82 / $1.39 | 12 / 6.9 | not passed, 56 to 64 | passed, 69 to 79 to 81 |
| Resource-hub guide (practitioner) | 5 / 10 | 125K / 182K | $1.10 / $1.27 | 6.5 / 6.4 | crashed, no review | passed, 74 to 81 |
| ADG framework explainer (leader) | 18 / 14 | 492K / 250K | $2.85 / $1.52 | 11.6 / 5.8 | not passed, 58 to 59 | passed, 68 to 78 to 83 |
| Cyber Brief newsletter | 18 / 10 | 604K / 169K | $3.76 / $1.22 | 16.1 / 7.1 | not passed, 56 to 59 | passed, 58 to 75 to 80 |
| Post-launch social pack | 18 / 2 | 470K / 28K | $2.61 / $0.17 | 10.8 / 1 | not passed, 55 to 63 | passed, 81 |
| **One of each** | 77 / 51 | 2,145K / 835K | $13.14 / $5.57 | 57.0 / 27.2 | 0 of 5 passed | 5 of 5 passed |

One of each asset type now takes 58% less list-price spend, 61% fewer tokens and 52% less time, and all five clear the engine's own pass mark where none did.

### 18.4 Tokens per asset type, and what they would cost on an API key

The app runs on each person's Claude plan and bills nothing per token. This table answers the hypothetical: the same tokens on an external API key at list price (read from the public pricing page on 2026-12-10: Opus 5.5 $4 in and $20 out per million tokens, Sonnet 5.5 $2 and $10, Fable 5.2 $8 and $40; batch is half price). "Tiers as run" is the mix the engine asks for: its strongest tier for planning, drafting, revision, line edits and the red team, its standard tier for the checklist reviewer, the claim list, the plain-language edit and the distribution steps. The measurement maps those tiers to Opus 5.5 and Sonnet 5.5; the hosted app may map them differently.

| Asset type | Model calls | Input tokens | Output tokens | Minutes | Cost, tiers as run | All Sonnet 5.5 | All Opus 5.5 | All Fable 5.2 | Tiers, batch price |
|---|---|---|---|---|---|---|---|---|---|
| Blog (SEO, student reader) | 15 | 147K | 61K | 6.9 | $1.39 | $0.90 | $1.80 | $3.60 | $0.70 |
| Resource-hub guide (practitioner) | 10 | 128K | 54K | 6.4 | $1.27 | $0.79 | $1.59 | $3.17 | $0.64 |
| ADG framework explainer (leader) | 14 | 197K | 53K | 5.8 | $1.52 | $0.93 | $1.85 | $3.70 | $0.76 |
| Cyber Brief newsletter | 10 | 115K | 54K | 7.1 | $1.22 | $0.77 | $1.53 | $3.07 | $0.61 |
| Post-launch social pack | 2 | 20K | 8K | 1 | $0.17 | $0.12 | $0.23 | $0.46 | $0.09 |
| **One of each** | 51 | 607K | 229K | 27.2 | $5.57 | $3.51 | $7.00 | $14.00 | $2.80 |

- Output tokens include reasoning, which is 53% of output. Input is 32% of the cost.
- By step, across the five pieces: revision 23%, drafting 20%, red team 20%, checklist review 15%, planning 5%, line edits 4%, distribution pack 4%, everything else 9%.
- Opus 5.5 made 24 of the 51 calls and 74% of the cost.
- The table is one run per asset on the final build. Earlier builds of the new engine, run on the same briefs during this work, put the blog at $1.32 to $1.97 (six runs), the guide at $1.27 to $2.21 (six), the ADG explainer at $1.52 to $2.82 (four), the newsletter at $1.22 to $1.53 (three) and the social pack at $0.17 to $0.43 (two). Budget on the upper figure.
- Not included: research for a piece (measured on its own in section 19.4: about $0.16 for three sources), images, and prompt caching, which would lower input cost on an API integration.

### 18.5 Engine efficacy: 83 out of 100, up from 48

The score has seven lines. The weights were fixed before the results were read, and `app/measure/efficacy.ts` recomputes it from the measurement files.

| Line | How it is known | Max | Before | After |
|---|---|---|---|---|
| A. Finishes the run | measured | 15 | 12 | 15 |
| B. Clears the pass mark on its own | measured | 20 | 4.9 | 20 |
| C. Blind reading on the team's checklist | judged by a model | 15 | 9.4 | 10.7 |
| D. Team review points held | audited by hand | 20 | 10.9 | 16 |
| E. Facts and sources | measured and judged | 10 | 3.9 | 6.7 |
| F. Spend that is first-time work | measured | 10 | 5.1 | 5 |
| G. Faults left for a person | measured | 10 | 1.6 | 9.2 |
| **Engine efficacy** |  | 100 | **48** | **83** |
| Same score without line B (the engine marking its own work), rescaled |  | 100 | 54 | 78 |

How to read it:

- **Line B is the engine marking its own work.** Its reviewers gave every final draft 80 to 83. Taken out, the score is 78 against 54. Quote 78 to a sceptic.
- **Line C is the independent check, and it is the modest one.** A blind reader put the new drafts at 71 out of 100 and the old ones at 63 (18.6).
- **Line E is the weak line.** Four of the five new drafts have no sourcing fault under the original app's checks (the fifth, the blog, has no reference list because the library held nothing to cite). But the blind reader scores the new sourcing 3.5 out of 10: the engine cites only what it holds, and the library holds little (blocker 1).
- **Line F did not move.** Half of the spend is still repairs, revisions and repeat reviews. The bill halved because every step got cheaper, not because rework went away.
- **Line D is a hand audit.** Each of the 35 review points is marked by how firmly code holds a draft to it. Two marks were lowered after the blind reading did not support them.

### 18.6 The blind reading

A model editor read each pair of final drafts without knowing which engine wrote which, scored both on twelve lines taken from the team's reviews, and did it twice with the order swapped. It ran twice in this work: once on an earlier build, and once on the final build after four faults it had exposed were fixed.

| Asset type | Earlier build, before / after | Final build, before / after | Preferred in the two readings | Spread between the two readings, before / after |
|---|---|---|---|---|
| Blog (SEO, student reader) | 65.4 / 66.7 | 62.9 / 74.6 | after, after | 0.8 / 0.8 |
| Resource-hub guide (practitioner) | 75 / 68.8 | 75.4 / 73.3 | before, before | 0.8 / 3.3 |
| ADG framework explainer (leader) | 57.1 / 72.9 | 55.4 / 69.6 | after, after | 7.5 / 0.8 |
| Cyber Brief newsletter | 64.2 / 58.8 | 55.8 / 65 | after, after | 3.3 / 3.4 |
| Post-launch social pack | 67.5 / 70.8 | 64.6 / 74.2 | after, after | 0.8 / 1.7 |
| **Mean** | 65.8 / 67.6 | 62.8 / 71.3 |  |  |

| Checklist line (0 to 10) | Before | After |
|---|---|---|
| reader | 6.8 | 8.0 |
| intent | 5.8 | 8.3 |
| opening | 6.6 | 8.0 |
| keywords | 4.6 | 7.4 |
| program | 6.6 | 6.5 |
| sourcing | 8.1 | 3.5 |
| accuracy | 7.5 | 7.1 |
| clarity | 7.0 | 7.7 |
| structure | 5.5 | 7.4 |
| complete | 2.2 | 6.8 |
| voice | 7.0 | 7.4 |
| useful | 7.7 | 7.5 |

What the first reading exposed, all four now fixed and pinned by tests: library items about another subject written in as filler, the field's own question forced into an FAQ, a headline rearranged to quote a keyword, and thin sourcing that nobody was told about. After the fixes the reader prefers the new draft in four of five pairs, in both orders.

What the final reading still finds in the new drafts, not fixed in this pass:

- No sources at all in the blog, and program facts stated with no reference entry. The engine now tells the person; it does not fix it (blocker 1).
- The resource guide still reads better in the old engine's version, 75 to 73: it leads on sourcing (9 against 3) and on how the program is woven in (8 against 6), and trails on finished text (3 against 7). The old draft's citations were written from memory and are unverified; the reader cannot tell.
- A citation suffix left without its pair (a "b" with no "a") when only one of two sources from the same publisher is cited.
- One subsection whose text does not match its heading, and one FAQ answer that contradicts a definition earlier in the same piece.
- Newsletter sections with no input filled with a standing line, and advisories filed under breaches.
- A point answered twice, in the body and again in the FAQ.

Two cautions on the instrument. The newsletter and social pack drafts did not change between the two readings; their scores moved because the second reading was given the team's format template, and by reading noise: the two readings of one draft differed by up to 7.5 points. The template statement left out the three ad blocks and the banner-only section the team's format requires, so the final reading marks the new newsletter down for following the format.

### 18.7 Blockers, called out

Work went ahead with each of these open. None is hidden by the score.

| # | Blocker | Effect today | What clears it |
|---|---|---|---|
| 1 | **The library holds almost nothing on the subject of a given piece.** It collects recent news and papers twice a week. For the three long pieces measured it offered 0, 0 and 1 item on the subject. | Pieces are honest and thin: they explain and advise, cite nothing they cannot source, and tell the person so. A blind reader marks them down on sourcing. | **Built in rev 7 (section 19).** The app asks, Claude Code finds primary sources for the title, and only passages checked against the page are stored. The gain on the blind reading is not measured yet. |
| 2 | **The app page cannot browse, and this build session could not reach four primary-source hosts** (they did not resolve from here). | A test with sources supplied could not be run, so the gain from good sources is not measured. Rev 7: the worker now does the browsing for the app, and a live run kept sources from three publishers (section 19.4). | The owner allowed 13 more primary-source hosts on 2026-12-11 (section 19.6). What is left is to measure again with researched sources. |
| 3 | **The engine's own pass mark is not calibrated.** Its reviewers gave 80 to 83 to drafts a blind reader scored lower. | "Passed" means "cleared the engine's checks", not "an editor would publish". | 12 or more editor verdicts recorded in the app, then the calibration script sets the mark. 0 verdicts so far. |
| 4 | **People's inputs the engine will not invent.** Author, reviewer and date; expert sign-off on each code block; the program page link (the product data holds no page addresses). | Approval stays locked until a person supplies them. Every measured long piece ends with 2 to 4 such items. | Add page addresses to the product data; name the authors and reviewers. |
| 5 | **No server.** A run is driven by the open app. | A run cut off by a closed tab carries on when the app opens again, not in the background. | A scheduled Claude Code worker for runs, if the team wants unattended batches. |
| 6 | **Material not yet supplied.** The newer framework document and one reviewer's consolidated document. | One review point (of 35) is unaddressed; the ADG explainer lists what a person must confirm. | The files, from the team. |
| 7 | **Newsletter sections with no input.** The format fixes fifteen sections. The month's research covers the news sections only. | The webinar, podcast, leaderboard, community and ad sections carry a standing line, which a reader sees as filler. | The month's own items pasted into the source box. |
| 8 | **Keyword suggestions on the Generate page still offer broad head terms.** | The engine sets off-subject ones aside at run time, and shows them. | Change the suggestion rule in the copied page (a build-time patch). |
| 9 | **Half of the spend is still rework** (repairs, revisions, repeat reviews). | Cost per piece is roughly half the baseline, not a quarter. | Better first drafts need better evidence (blocker 1); the rest is the price of two reviewers per pass. |
| 10 | **Still with the owner.** The private repository and its GitHub App install, and company sign-off before any sale outside EC-Council. | The app runs on its starting data; no import is needed. | One click each. |

### 18.8 What the numbers cannot say

- One run per asset type on each engine. Earlier builds of the new engine, run on the same blog brief, cost $1.32 to $1.97 and ended at 80 or 81 in five of six runs; treat a few points, or 20% in cost, as noise.
- The blind reader is the same model family that wrote the drafts, prefers whichever draft it reads first often enough to matter (hence two readings, order swapped), and cannot check a citation against the web. A from-memory citation that looks complete reads as better sourced than an honest "no source held". An editor's verdict on the same pairs is the real test.
- The baseline resource guide is a draft from a run that crashed before any review. It is scored as written.
- No AI-detector was run and no detector result is promised.
- Costs are list prices for the tokens measured, with no prompt caching. The app itself bills nothing: it runs on each person's Claude plan.

### 18.9 Next, in order

1. Research for each piece through the Claude Code worker: built in rev 7 (section 19). What is left of it, in section 19.7: run one real piece from the app, and re-measure lines C and E.
2. Twelve editor verdicts in the app, then calibrate the pass mark (section 9).
3. Page addresses in the product data, so the call to action carries its link.
4. The remaining faults from the final reading: the citation suffix, the heading and text check, the repeated answer.
5. A background worker for unattended batches, if the team wants them.

## 19. Rev 7: research for each piece

**Goal.** Clear blocker 1 of section 18.7. A long piece should start from primary sources on its own subject, without anyone pasting links, and without a model ever quoting from memory. Everything here is in the Claude app (`app/`) and its Claude Code worker (`skills/app-worker`).

### 19.1 What a person sees

1. They brief a blog, a resource guide or an ADG explainer and start the run, as before.
2. If the library holds fewer than two sources on the subject (the standing authority list does not count), the run stops before any model call and asks: **Find sources first** or **Write without sources**.
3. "Find sources first" saves a request. Where the app can reach the Claude Code session that published it, the same click also asks that session to start; the app asks for consent to comment the first time. Where it cannot, the panel shows the sentence to say in Claude Code: `process app jobs`.
4. Claude Code finds primary sources for that title, checks every passage against the page, and writes them to the library. The run carries on by itself within about 15 seconds of the sources arriving, whichever page of the app is open.
5. The piece is planned and written around what the sources state. The evidence report says how many sources were researched for the piece and lists each one.
6. A finished piece with thin sourcing offers "Find sources for this piece", then "Run again with the new sources".

A second checkbox on the panel, "Ask me about sources when the library is thin", turns the question off. Both run preferences are now saved in the app database, so they survive a reload.

### 19.2 How it is built

| Part | What it does | Where |
|---|---|---|
| Request | A `research_jobs` document of kind `piece`: the title, the keywords, what the outline wants a source for, and the addresses already held. One open request per piece. The research scan keeps its own kind, `scan`. | `app/src/claude/v2/piece-research.ts` |
| Wait | A new run status, `awaiting-research`, set at the top of the plan stage for the three cited formats. No model has been called at that point, so waiting costs nothing. A check every 15 seconds carries the run on once the request is done and its passages are in this window's copy of the library. A request left running for 45 minutes counts as not finished, and the person is asked again. | `runner.ts`, `main.tsx` |
| One-click start | The app's comments capability sends one comment to Claude from the person's click, which wakes the session that published the app. Requests share one thread. Nothing runs on page load. | `ask-claude.ts`, `RunPanel.tsx` |
| Search | A nested Claude call with web search only names up to ten candidate pages. It never opens a page and nothing it says is cited. It is told never to put anything that identifies the publisher into a query, and the request's brief and product are not sent to it. | `agents/source-scout.md` |
| Fetch | The script opens each page itself: HTML and PDF become plain text, with the page's own title, site name and date. It reads at most 12 MB and the first 60 pages of a PDF, gives a page 20 seconds, and sends a generic client name. A site the network refuses is recorded for the person and never worked around. A page the search names as `example.org` is opened at `www.example.org` when that is the name the network lists (or the other way round), and the unlisted name is never tried. | `scripts/lib/page.ts`, `scripts/app-piece-research.ts` |
| Extract | A model with no tools is given the page text and copies out at most five passages a piece could cite. | `agents/passage-clerk.md` |
| Verify | A passage is kept only as the page's own words: an exact copy, or, when the copy has a small slip, the page's own text between the passage's first and last five words. A passage of the wrong length, one that addresses a model, or one that names another training provider is dropped. | `scripts/app-piece-research.ts` |
| Store | One library document per source, tagged with the piece and the request. The publisher comes from the known-host table or from what the page calls itself. The year comes from the page's own date, never from the day it was fetched. | `scripts/app-piece-research.ts`, `skills/app-worker` |
| Use | Passages tagged with the piece enter the evidence pack first, as kind `primary`, up to 3,200 characters a source. The planner sees the start of each. | `runner.ts`, `evidence.ts`, `prompts.ts` |

### 19.3 What is guaranteed, and what is not

Four links, each checked in code. None is a model's judgement.

| Link | How it is checked | Where |
|---|---|---|
| The page the worker opened contains the passage | Word-for-word match against the fetched text | `verify` in `scripts/app-piece-research.ts` |
| The passage contains every figure in a claim | A claim whose figure is not in its source text is dropped | `parseLedger` in `v2/evidence.ts` |
| The claims contain every figure in the draft | A figure no source states is a blocker | `checkEvidence` in `v2/evidence.ts` |
| The draft links only to addresses in the evidence pack | A link outside the pack is a blocker | `checkEvidence` in `v2/evidence.ts` |

So a number in a piece can be traced back to a sentence on a page the worker opened. What the chain does not establish: that the page is right, that it is the best source on the point, or that a passage supports the sentence written around it. The reviewers and a person still judge those. A page can also change after it was read; the library keeps the passage as it stood.

### 19.4 Proven and measured

| Check | Result |
|---|---|
| App tests | 226 pass, up from 209. New: the stop before any model call, the request document, both choices, the automatic carry-on, a failed and a stale request, sources staying with their own piece, the year rule, and the one-click path. |
| Engine tests | 101 pass, up from 74. New: reading HTML and PDF text, typography, dates, matching and repairing a passage, the instruction and competitor filters, publisher and date rules, the listed-name rule, and a whole request with stand-in pages. |
| Browser test on the built app | Five scenarios, desktop and phone. The run stops with 0 model calls, the question and both buttons show, the request is filed, the run carries on by itself when a stand-in worker stores two sources, and the piece finishes with both sources in its evidence. All 13 pages load with no errors. |
| Live run, 2026-12-11 | One real title on a government vulnerability catalog, limited to three sources. Three pages opened, three kept, 13 passages, 24.8 seconds. |
| Live run through the app's database | A request document written to the live app database, taken, researched (three sources, 14 passages, 26.9 seconds), stored, marked done and read back, then removed again. The database was empty before and is empty after. |
| Live run across several sites, 2026-12-11 | Run after the owner allowed 13 more hosts. One real title on incident response planning, limited to four sources. Seven pages were looked at: five were read and four kept, from three publishers: the UK cyber security centre (two pages), the US cyber security agency and the EU cyber security agency. 16 passages, 41 seconds. One of the four is a PDF guide, fetched, read and checked like a web page. |
| New sites, read without a model | The front page of each of the 13 newly allowed hosts was opened with the worker's own reader. Ten read cleanly. `atlas.mitre.org` needs a script to render and came back empty. `www.iso.org` and `www.bls.gov` answer an automated reader with a refusal of their own (HTTP 403 from the site, not from the network). Two real PDFs, of 78,000 and 103,000 characters, were each read in about a second. |
| Cost, at list price | $0.16 for the first live run: $0.05 for the search and $0.03 to $0.05 for each page read. $0.08 for the second, because two of the three page texts were still in the prompt cache. $0.24 for the run across several sites: $0.11 for the search and $0.02 to $0.04 for each of five pages read. |

A request for six sources, the app's default, has not been run; the largest live request asked for four. From the unit costs above six would be roughly $0.30 to $0.60: an estimate, not a measurement. On the owner's Claude plan this is usage, not a bill; the figures are what the same tokens would cost on an API key.

The live run also found a fault outside this feature. The Claude Code CLI in this session (2.1.345) refused the JSON schema of a structured stage, because the schema named its own draft. Every structured stage of the headless engine passes its schema the same way, so each would have been refused on the signed-in plan. It is fixed and pinned by a test.

The run across several sites found a fault in the worker itself. The search named two pages on `cisa.gov` and `enisa.europa.eu`, while the network lists `www.cisa.gov` and `www.enisa.europa.eu`, so both came back as refused and two of seven pages were lost. The worker now opens such a page under the listed name of the same site. Checked afterwards without a model call: the first lost page then read in full (a 103,000-character PDF), and the second does not exist at that address, which is now what the person is told.

The same run showed a limit that is not a fault. One page was read and gave nothing to cite: a standards body's landing page that carries only an abstract. Its full text is linked through `doi.org`, which is not among the allowed hosts.

### 19.5 Not proven yet

- **The gain in quality.** The efficacy score in section 18.5 is still 83. The measurement was not run again with researched sources, so the expected gain on lines C and E is an expectation.
- **The first real click.** The parts were proven separately: the app against a stand-in database in a browser, the worker against live pages and the live database, the one-click path in unit tests. A person has not yet taken one piece through the published app from the question to the finished draft. The consent prompt for the comment and the wake-up of the Claude Code session are first met there.
- **The default of six sources.** The largest live request asked for four.

### 19.6 Blockers, called out

| # | Blocker | Effect today | What clears it |
|---|---|---|---|
| 1 | **The network decides which sites can be read.** Mostly cleared: on 2026-12-11 the owner allowed 13 more primary-source hosts (`www.nist.gov`, `nist.gov`, `csrc.nist.gov`, `attack.mitre.org`, `atlas.mitre.org`, `genai.owasp.org`, `www.enisa.europa.eu`, `www.first.org`, `www.ncsc.gov.uk`, `www.iso.org`, `oecd.ai`, `artificialintelligenceact.eu`, `www.bls.gov`), which makes 22 with the nine already there. | Ten of the 13 read cleanly; the other three are blocker 3. Some publishers keep their full documents on a second host that is still refused: the standards landing page in 19.4 is one. The worker names every refused host at the end of each request. | Nothing now. After a few real requests, the refused hosts they report are the evidence for allowing more. The limit belongs to this environment, not to the worker. |
| 2 | **The fetching needs a Claude Code session.** The app cannot browse. | A request waits until a session takes it: by the one-click comment while the publishing session is open, or when the person says `process app jobs`. Nothing times a waiting request out, and "Write without waiting" is always there. | The twice-weekly scheduled scan could also clear waiting requests. Its stored instructions were not changed; that is the owner's call. |
| 3 | **Sites that need a script to render, or that turn automated readers away.** Among the allowed hosts: `atlas.mitre.org` (script), `www.iso.org` and `www.bls.gov` (refusal). | They come back empty or refused, and are listed for the person. The worker does not disguise itself or look for a copy elsewhere. | A person pastes the link and the passage into the brief, which the engine already supports. |
| 4 | **The search runs on the signed-in plan.** | Each request spends plan usage: one search call and one small call per page. | Nothing to clear. The figures are in 19.4. |

### 19.7 Next, in order

1. One real piece through the published app, from the question to the finished draft.
2. Re-run the measurement for the three cited formats with researched sources, then the blind reading. This is what moves the 83, and line E in particular.
3. After a few real requests, read the refused hosts they report and decide whether to allow more (blocker 1).
4. Items 2 to 5 of section 18.9, unchanged.

## 20. Rev 8: ready on first open (2026-12-15)

The app was complete but opened empty, and three screens still described the stack it replaced. This section is what changed so that a person can open the link and start.

### 20.1 Starting data in the live app

| Loaded | Count | Where it comes from |
|---|---|---|
| Personas | 11 | The knowledge sync |
| Approved learned rules | 6 | `learnings/approved.md` |
| Library: style and banner guides | 8 | Shipped with the app |
| Library: reference documents | 162 | Shipped with the app |
| Library: products and certifications | 25 | Shipped with the app |
| Library: rule passages | 6 | The approved rules |
| Library: research briefs | 85 | 57 from the knowledge sync, 28 from the first scheduled scan |

With the record of the scan that makes 304 documents, against a limit of 25,000. Every row has a fixed id, so loading the same export again changes nothing: a second export was compared row by row with what is live and matched. `app/measure/seed-export.measure.ts` writes the export and `skills/app-worker` says how to load it. The export is made from internal material and stays out of the repository.

### 20.2 The first scheduled research scan

It ran on 2026-12-14: 220 items read from the feeds, 28 briefs stored, three of nine feeds failed. Two are university feeds whose addresses no longer serve a feed: one answers not found and one serves a web page. The third is the organization's own article feed, whose site turns an automated reader away, so the article archive is still empty. None was worked around, and no replacement address was guessed.

### 20.3 What was fixed before hand-over

| Was | Now |
|---|---|
| "Run research scan" answered "Scanned 0 items" at once, because the scan is done later by Claude Code. | The click files the request, asks Claude Code to start in the same click where a session can be woken, and says which of the two happened. |
| The import from the earlier app would have added a second copy of each persona, approved rule and library passage the starting data already holds. | Rows are matched by what they say as well as by id. A row already here is left alone, whatever pointed at the incoming copy points at the one here, and a second import adds nothing. Sources from or about another training or certification provider are left out. |
| The authority library showed an empty list and a Refresh button. The page has no web access, so a refresh would have stored summaries written from a model's memory. | The button is gone. The list shows the 15 sources shipped with the app beside any a team adds, one entry per site, and a run can no longer count the same site twice. |
| The user guide named the old provider keys. | It describes this app: runs on the signed-in Claude plan, the pause for sources, resuming a stopped run, and the one-time permission prompt. |
| Search results showed a keyword score as a percentage, such as 732%. | Each result reads strong, fair or weak match against the best one. |

### 20.4 Proven

| Check | Result |
|---|---|
| App tests | 252 pass (248 before the import switch, 226 before rev 8). New: the scan button (6), the import into an app that already has its starting data (7), the authority list (6), and the patches for three more screens. |
| Engine tests | 104 pass, up from 101. New: a feed that answers, a feed that fails being named with its reason, and the client name the feed reader sends. |
| The rebuilt app in the real viewer, with the live rows loaded into a stand-in database | No errors. The library counts read 8, 162, 25, 6 and 85. The scan click filed one queued request and showed the new message. Search returned results. The authority list showed 15 built-in sources and one button, Add source. A chat message brought up the one-time permission prompt, and after Allow the reply came back through the runtime. That reply was canned: no model ran in the check. |
| Published files | The ten live files match the local build byte for byte, and the live database still holds 304 documents. |

### 20.5 Not proven yet

- **One real piece through the published app.** Still the first item of section 19.7. It needs the owner's signed-in click and plan usage.
- **The import against the real earlier database.** It is tested against a stand-in only, and it is now switched off: the published app cannot reach the earlier app at all.
- **The wake-up from the scan button.** Unit tests and the viewer check cover both answers. A live session being woken by that button has not been seen yet.
- **The two university feeds and the article archive** (20.2). Each needs a working address from the owner, or removal.
- **A second person.** Only the owner has opened the app. Sharing is the owner's step (20.7).

### 20.6 The first session, step by step

1. Open the app's link while signed in to Claude. It is private to its owner until the owner shares it.
2. The first AI action asks once to use Claude on the signed-in plan. Choose **Allow use of Claude**. There is no key to add.
3. Brief a piece on the Generate page, press **Run all agents** on its page, and keep the app open while it runs.
4. If a long piece stops for sources, choose **Find sources first**. Where no Claude Code session can be woken, say `process app jobs` in Claude Code. The run can always go on without them: "Write without sources" before a request is filed, "Write without waiting" after.
5. Nothing has to be imported. The import page is off by default; a build made with `CE_LOVABLE_IMPORT=1` brings it back.

### 20.7 Sharing with a team

The app is one page with one database. Sharing it is the owner's step, from the page's own menu on claude.ai: nothing in this repository can change who sees it.

| Question | Answer |
|---|---|
| Whose Claude plan does a run use? | The plan of the person who pressed the button. The permission prompt says so the first time. |
| Who can save? | The database keeps its default rules: a signed-in person the app is shared with can read, a person who can contribute can write, and a viewer or commenter cannot. |
| Do people see each other's work? | Yes. Pieces, personas, rules and the library are one shared set. |
| Who finds sources and runs the scan? | A Claude Code session with this plugin (`skills/app-worker`). Today that is the owner's session and the twice-weekly scheduled scan. A teammate's request for sources is filed in the shared database and waits for it; the app offers "Write without waiting" meanwhile. |
| Does anyone need the Lovable connector? | No. The published app does not declare it or call it. |

### 20.8 Next, in order

1. One real piece through the published app, with "Find sources first", from the question to the finished draft.
2. A working address for each of the three failing feeds, or their removal.
3. Nothing from the earlier app is needed. The import stays in the code behind a build switch.
4. Share with the first teammate once a piece reads well.
5. Measure again with researched sources. This is what moves the 83.
