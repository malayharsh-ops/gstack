# Build plan: turnkey agentic content engine

Updated 2026-12-10 (rev 5: Claude only). The Lovable app is rebuilt as a Claude app on the owner's Claude login (section 17), its data moves across with one click, and the headless engine runs on the Claude Code login with no API key. Lovable is no longer needed. Rev 4 added the cockpit loop, calibration, the full pipeline and agent roster, risks and the go-live checklist.

## 1. Outcome

Aspiring cyber defenders learn from accurate, easy-to-read EC-Council pieces that search engines and AI answer engines cite. The engine researches, writes, reviews, illustrates and packages each piece with one command or one slash command. North-star metric: pieces accepted by an editor each week.

Hard rules, enforced in code rather than left to prompts:

- No other cybersecurity training or certification provider, or their certifications, is ever named, cited or linked. No override.
- No invented authors, reviewers, quotes, statistics, lab results or URLs. Unknowns stay as `[VERIFY]`, `[AUTHOR]`, `[REVIEWER]`, `[EXPERT INPUT]` and block publication.
- No promises of rankings, AI answer inclusion, or AI-detector evasion.
- At most 3 infographics per blog or article.
- Lovable is read only, and only by the one-time import. Nothing is written to it.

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
| 16 agent prompts, 12 skills, 4 commands, plugin manifest | Built |
| Lint (36 checks), scoring with caps, rubric v3 | Built, tested |
| Infographics, JSON-LD, HTML and PDF export | Built, tested end to end |
| Knowledge library, packs, keyword library, approved learnings | Built, tested |
| Humanize stage, AI-pattern scan, invisible-character clean-up, fact guard | Built, tested, proven on one live draft |
| Live feeds, intake, freshness gate | Built, tested with fixtures; no live pull yet because this session's network blocks the feed hosts |
| Competitor firewall (6 layers) | Built, tested |
| Lovable import bundle | Built, tested with a synthetic run |
| Editor verdicts and calibration | Built, tested; 0 verdicts so far |
| Headless Claude API runner | Built, fails safely; not yet run live (no credentials in the build session) |
| Lovable management API adapter | Built; untested because `api.lovable.dev` is blocked by this session's network |
| Citation tracker | Claude probe only; ChatGPT, Gemini and Perplexity adapters not written |
| Search watcher source URLs | Unverified until the first watcher run |

71 tests pass; TypeScript compiles clean.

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

- Re-supply the 30+ resources, SEO platform list and your top-ranking blog URLs (files or a URL list).
- Allow the 26 feed hosts in this environment, or run `kb:refresh` on your machine.
- Schedule the Mon and Thu refresh.
- Review the 76 proposed learnings in the app's Learning page.
- Review `config/competitors.json`: add or remove providers.
- Private repo for the engine (internal documents are gitignored either way).
- Who confirms `[VERIFY]` product facts for AI|E, C|AIPM, C|OASP and C|RAGE.
- Approval to send the Lovable change request (items 1 to 8) and the Phase 0 lockdown, and to reset the 10 stuck items.

## 16. Not measured yet

Cost per piece, time per piece and editor acceptance rate. Phase 2 produces the first real numbers; until then this plan quotes none.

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
| All Lovable data | One-click import through the Lovable connector, read only, every row with its original id, big rows read in slices | Built; you press the button once |
| A browser tab on lovable.app | Installs as a desktop app (own window, Dock or taskbar icon, review-count badge) from the Claude desktop app on Mac, Windows or Linux; opens on Android and iPhone in the Claude mobile app with a phone layout | Built; phone sizes checked on Android and iPhone screen sizes with no sideways scrolling on any page |
| Visual image files in Lovable storage | Briefs, prompts, alt text and captions import; images are redrawn with one click each | The storage files cannot be reached from the app |

**Changes from the Lovable code.** Each is a build-time patch that must match exactly once (`app/src/claude/patches.ts`): no embeddings, downloads and delete confirmations that work inside Claude, and the competitor firewall (Lovable prompts and copy benchmarked against a competitor's resource library and suggested citing a competitor's study; both removed; 6 competitor keywords dropped from the keyword library; one competitor feed dropped from research).

**Team rollout.** Share the app from its page on claude.ai. Everyone with access works on the same database; Contributors and up can write. Each person's Claude use counts against their own plan.

**Limits.** The page cannot browse the web: research briefs come from the queue that Claude Code fills, and the researcher step marks claims it cannot attribute as UNVERIFIED. Token counts in the app are estimates; cost sits on each person's Claude plan, not in the app.
