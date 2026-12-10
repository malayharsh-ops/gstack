# Build plan: turnkey agentic content engine

Updated 2026-12-10. Supersedes the Lovable repair plan for everything except the app's own security and data fixes.

## Outcome

Aspiring cyber defenders learn from accurate, easy-to-read EC-Council pieces that search engines and AI answer engines cite. The engine researches, writes, reviews, illustrates and packages each piece with one command or one slash command. Its north-star metric is pieces accepted by an editor each week.

## Architecture

| Layer | Runs where | Does what |
|---|---|---|
| Editorial cockpit | Lovable Content Engine app | Library uploads, persona edits, review queue, approvals, feedback |
| Knowledge | `knowledge/` in the engine, synced from Lovable | 12 docs, 22 products, 11 personas, 59 research items, 15 authority sources, approved learnings. 265 chunks, local BM25 search, per-run pack of about 5K tokens |
| Engine | Claude Code plugin (subagents) or headless runner (Claude API) | 14 agents, rubric v2 with deterministic caps, resumable runs |
| Delivery | `runs/<id>/final/` | Article, up to 3 infographics (PNG, WebP, SVG), JSON-LD, HTML, PDF, companion repo, social pack |
| Measurement | Watcher, citation tracker, analytics connectors | Search update cards twice a month, AI answer citations, traffic and conversions |

Run flow: knowledge pack, keywords, brief, research, draft, lint fix, plain-language pass, four reviewers in parallel, decide, revise (up to 3 passes), infographics, companion repo, package, distribution, learning.

## Knowledge index: app versus engine

| Segment | Lovable app index today | Engine index now |
|---|---|---|
| Source documents | 3 of 12 (rebuilt Nov 6, before 9 were added) | 12 of 12 |
| Products | 0 (ingest never completed) | 22 |
| Personas | 0 (not an indexed type) | 11 |
| Authority sources | 0 (listed, never fetched) | 15 |
| Research | 59 | 59 (90-day half-life ranking) |
| Approved rules and feedback | 0 | Approved learnings file, when present |

## Status

| Component | State |
|---|---|
| 14 agent prompts, 11 skills, 4 commands, plugin manifest | Built |
| Lint (34 checks), scoring with caps, rubric v2 | Built, tested |
| Infographics, JSON-LD, HTML and PDF export | Built, tested end to end |
| Knowledge library, packs, runner stage `knowledge` | Built, tested (34 tests pass) |
| Headless Claude API runner | Built, fails safely; not yet run live (no credentials in the build session) |
| Lovable management API adapter (`scripts/lovable.ts`) | Built; untested because `api.lovable.dev` is blocked by this session's network |
| Citation tracker | Claude probe only; ChatGPT, Gemini and Perplexity adapters not written |
| Search watcher source URLs | Unverified until the first watcher run |

## Phases

| Phase | Work | Exit criteria | Human team | CC + engine |
|---|---|---|---|---|
| 0. Access and safety | `ant auth login` or set `ANTHROPIC_API_KEY`; store `LOVABLE_API_KEY` as a secret; allow `api.lovable.dev`; move the engine to a private repo; Lovable Phase 0 lockdown; reset the 10 stuck items | Live run possible, app locked down | 2 days | 1 hour |
| 1. Knowledge | Done: sync, index, packs. Next: confirm every `[VERIFY]` product fact; schedule a weekly sync | No `[VERIFY]` facts left in product data | 1 week | 30 min plus owner review |
| 2. Pilot | 3 live pieces: `blog:seo`, `article:thought-leadership`, `whitepaper`. Record cost, time and editor verdict per piece | Editor accepts 2 of 3; measured cost per piece | 2 weeks | 1 day |
| 3. Calibrate | Compare rubric totals with editor verdicts; tune threshold and caps (bump rubric version) | Score predicts editor acceptance on the pilot set | 1 week | 2 hours |
| 4. Cockpit link | Lovable change: "Import run" reads a run bundle into `content_items` and visuals; approvals write `learnings/approved.md` back through the sync | Pieces flow engine to cockpit to approval without copy-paste | 1 week | 1 day |
| 5. Measure | Citation adapters for ChatGPT, Gemini, Perplexity; Search Console and GA4 through the Windsor.ai connector; monthly report | Per-piece citations and clicks tracked | 2 weeks | 1 day |
| 6. Scale | Batch API for reviews, scheduled watcher every two weeks, weekly knowledge sync, calendar-driven runs | 10 pieces a week at measured cost | 2 weeks | 1 day |

## Lovable app change request (needs approval before sending, uses credits)

1. Run "Update library" once: it ingests the 9 unindexed documents with no code change.
2. Add `persona` and `authority` to `SOURCE_TYPES` in `src/lib/kb.server.ts` so the app's agents can retrieve them.
3. Keep rebuilding the other types when one type fails, and show the failed type, instead of stopping at the first error.
4. Fetch and summarise each authority source on a schedule and set `last_refreshed`.
5. Phase 0 security items from the repair plan.

## Run book

```bash
cd content-engine && bun install
ant auth login                      # or set ANTHROPIC_API_KEY
bun run kb:build                    # after a knowledge sync
bun scripts/run.ts create --topic "Detecting prompt injection in SOC workflows" --format blog:seo \
  --keyword "prompt injection detection" --persona practitioner --persona-name "SOC Analyst Sofia" --product-code CSA
bun scripts/run.ts resume runs/<id> # after any failure
bun scripts/run.ts watch            # twice a month
```

In Claude Code: `/thought-leadership-engine:create`, which runs on subagents and needs no API key.

## Decisions needed

- Private repo for the engine (internal documents are gitignored either way).
- Who confirms `[VERIFY]` product facts for AI|E, C|AIPM, C|OASP and C|RAGE.
- Approval to send the Lovable change request and the Phase 0 lockdown, and to reset the 10 stuck items.

## Not measured yet

Cost per piece, time per piece and editor acceptance rate. Phase 2 produces the first real numbers; until then this plan quotes none.
