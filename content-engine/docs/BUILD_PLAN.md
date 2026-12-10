# Build plan: turnkey agentic content engine

Updated 2026-12-10 (rev 2: humanize stage and text hygiene). Supersedes the Lovable repair plan for everything except the app's own security and data fixes.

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

Run flow: knowledge pack, keywords, brief, research, draft, lint fix, plain-language pass, four reviewers in parallel, decide, revise (up to 3 passes), humanize (fact-guarded), infographics, companion repo, package, distribution, learning.

## Knowledge index: app versus engine

| Segment | Lovable app index today | Engine index now |
|---|---|---|
| Source documents | 3 of 12 (rebuilt Nov 6, before 9 were added) | 12 of 12 |
| Products | 0 (ingest never completed) | 22 |
| Personas | 0 (not an indexed type) | 11 |
| Authority sources | 0 (listed, never fetched) | 15 |
| Research | 59 | 59 (90-day half-life ranking) |
| Approved rules and feedback | 0 | Approved learnings file, when present |

## Writing quality: open-source repos reviewed

GitHub search by stars, 2026-12-10.

| Repo | Stars | License | What it does | Decision |
|---|---|---|---|---|
| blader/humanizer | 79,146 | MIT | Agent skill that edits out 26 AI writing patterns from Wikipedia's "Signs of AI writing" | Adopted: vendored as `skills/humanizer/`, run once per piece as the `humanize` stage |
| op7418/Humanizer-zh | 24,750 | MIT | Chinese translation of the same skill | Not needed (English only today) |
| AIScientists-Dev/academic-humanizer | 7,443 | unclear (not detected) | Same idea for papers and grant proposals | Watch for white papers; no license, so not vendored |
| AhmadHassan-BTed/Turnitout-Humanizer | 13,036 | unclear (not detected) | Markets itself as a plagiarism similarity evader | Excluded: conflicts with the plagiarism policy |
| guillaumemeyer/watermarks-remover | 30,157 | MIT | Strips invisible Unicode, statistical text watermarks and C2PA/EXIF provenance | Partly adopted: invisible-character clean-up only, rebuilt in `scripts/humanize.ts` |
| GargantuaX/gemini-watermark-remover | 5,849 | MIT | Removes Gemini image and video watermarks | Excluded |
| D-Ogi/WatermarkRemover-AI | 2,210 | MIT | Inpaints visible watermarks out of images and video | Excluded |

Why the split:

- The humanizer edits for readers and keeps every fact. Its own README says it does not try to get past AI detectors. That matches the north star.
- Invisible characters (zero-width, bidi, tag characters) break rendering and can carry hidden prompt-injection text. Removing them is hygiene. Lint now blocks them at publish.
- Removing statistical text watermarks, C2PA content credentials or visible image watermarks hides where content came from, and stripping someone else's watermark can infringe copyright. The engine does not need any of it: infographics are drawn in code with no watermark, and EC-Council's helpful-content strategy rests on originality and expert review, not on hiding AI use.

Proof on a live draft ("Cybersecurity Starting Skills for Future Defenders", read from the Lovable app):

| Measure | Before | After |
|---|---|---|
| AI writing patterns (scanner) | 7 (6.3 per 1,000 words) | 1 (0.9 per 1,000 words) |
| En or em dashes / curly quotes | 2 / 8 | 0 / 0 |
| Lint checks passed | 21 of 36 | 23 of 36 |
| Sentence length spread (words) | 5.7 | 8.9 |
| Protected facts kept (5 URLs, 7 citations, C\|CT, 8 placeholders, 6 H2s) | n/a | all, guard OK |

The 13 checks still failing are structural (answer capsule, takeaways, FAQ count, word count). The review loop fixes those before the humanize stage runs.

## Status

| Component | State |
|---|---|
| 15 agent prompts, 12 skills, 4 commands, plugin manifest | Built |
| Lint (34 checks), scoring with caps, rubric v2 | Built, tested |
| Infographics, JSON-LD, HTML and PDF export | Built, tested end to end |
| Knowledge library, packs, runner stage `knowledge` | Built, tested |
| Humanize stage, AI-pattern scan, invisible-character clean-up, fact guard | Built, tested (43 tests pass), proven on one live draft |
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
