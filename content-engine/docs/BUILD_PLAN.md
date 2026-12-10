# Build plan: turnkey agentic content engine

Updated 2026-12-10 (rev 3: knowledge audit, live feeds, competitor firewall). Supersedes the Lovable repair plan for everything except the app's own security and data fixes.

## Outcome

Aspiring cyber defenders learn from accurate, easy-to-read EC-Council pieces that search engines and AI answer engines cite. The engine researches, writes, reviews, illustrates and packages each piece with one command or one slash command. Its north-star metric is pieces accepted by an editor each week.

## Architecture

| Layer | Runs where | Does what |
|---|---|---|
| Editorial cockpit | Lovable Content Engine app | Library uploads, persona edits, review queue, approvals, feedback |
| Knowledge | `knowledge/` in the engine, synced from Lovable, refreshed twice a week | 12 docs, 22 products, 11 personas, 1,615 ranked keywords, 57 research items, 15 authority sources, approved learnings, plus live feeds (news, papers, search and LLM changes, our own posts). 295 chunks before the first live refresh, local BM25, per-run pack of about 5K tokens |
| Engine | Claude Code plugin (subagents) or headless runner (Claude API) | 14 agents, rubric v2 with deterministic caps, resumable runs |
| Delivery | `runs/<id>/final/` | Article, up to 3 infographics (PNG, WebP, SVG), JSON-LD, HTML, PDF, companion repo, social pack |
| Measurement | Watcher, citation tracker, analytics connectors | Search update cards twice a month, AI answer citations, traffic and conversions |

Run flow: feed refresh if older than 4 days, knowledge pack, keywords, brief, research, draft, lint fix, plain-language pass, four reviewers in parallel, decide, revise (up to 3 passes), humanize (fact-guarded), infographics, companion repo, package, distribution, learning.

## Knowledge index: app versus engine

| Segment | Lovable app index today | Engine index now |
|---|---|---|
| Source documents | 3 of 12 (rebuilt Nov 6, before 9 were added) | 12 of 12 |
| Products | 0 (ingest never completed) | 22 |
| Personas | 0 (not an indexed type) | 11 |
| Authority sources | 0 (listed, never fetched) | 15 |
| Research | 59 | 57 (2 from a competitor site dropped; 90-day half-life ranking) |
| Keyword ranking library (1,615 terms) | In app code, not indexed | 32 chunks by product; 6 competitor keywords dropped |
| Live news, papers, search and LLM changes, own posts | 0 (research feed never scheduled) | 46 sources, refreshed twice a week |
| Approved rules and feedback | 0 | Approved learnings file, when present |

## Knowledge audit: what the Lovable app actually holds

Checked 2026-12-10 against both Lovable projects in the workspace, their databases, storage and the full chat history.

| Asset you placed | Where it is | In the engine |
|---|---|---|
| Style Guide, Tone of Voice, brand manual, plagiarism policy, 5 process docs, ADG framework and controls, AI portfolio | App code (`src/data/knowledge.json`), 12 docs | Yes, 12 of 12 |
| Keyword ranking sheet (ECC products) | App code (`src/data/keywords.json`), 1,615 terms | Yes, since rev 3 |
| Personas deck, 22 products | Database and app code | Yes |
| Team feedback (consolidated PDF, two reviewer docs) | Chat uploads; distilled into 86 agent learnings and 17 feedback rows | Learnings only once approved |
| "Your added documents" in the Knowledge Base page | `knowledge_docs` table: 0 rows, 0 inserts ever recorded | Nothing to sync |
| Authority library snippets | `knowledge_snippets`: 0 rows | Nothing to sync |
| 30+ resources, top SEO platforms and posts, your top-ranking blogs | Not found in either project's code, database, storage, project or workspace knowledge, or chat uploads | Needs re-supplying through `knowledge/sources/intake/` |

The only URL you gave the app's agent as a benchmark was a competitor's resources library. It is now on the competitor list and is never fetched.

## Live knowledge

| Category | Sources | Window | Feeds the pack as |
|---|---|---|---|
| Our published posts | Cybersecurity Exchange feed and sitemap | Full archive | Internal link candidates; angles not to repeat |
| Cyber news | CISA advisories and KEV, UK NCSC, The Hacker News, BleepingComputer, Dark Reading, SecurityWeek, Krebs | 45 days, 30-day half-life | Latest developments, primary source required |
| Search updates | Google Search Central and status dashboard, Bing, Search Engine Land, Roundtable, Search Engine Journal, Moz, Ahrefs, Semrush, Backlinko | 180 days | Newest 4 always in the pack |
| LLM updates | OpenAI, Google AI, DeepMind, Anthropic, Perplexity, Bing search, Meta AI | 180 days | Newest 3 always in the pack |
| AI security papers | arXiv cs.CR, NIST, CISA AI, OWASP GenAI, MITRE ATLAS, ENISA, UK AISI, Stanford, MIT, CMU, Berkeley, Purdue, Georgia Tech, Tsinghua, Peking, Zhejiang, Shanghai Jiao Tong, Fudan, CAS IIE | 365 days | Papers matched to the topic |

`bun run kb:refresh` fetches the 26 sources with feeds for free; `--via-claude` covers the 20 with none through web search on Sonnet at low effort. Runs refresh first when feeds are older than 4 days. The keyword and research stages still search the web live, so a piece is never limited to what the library holds.

## Competitor firewall

`config/competitors.json`: 33 providers with aliases and domains, 54 certification names. No sign-off override.

| Layer | What it does |
|---|---|
| Web search | Every search call blocks their domains |
| Library | `kb:refresh` and `kb:build` drop items from or about them and their keywords (today: 2 research items, 6 keywords), and strip names from internal guidance |
| Stage outputs | Keyword report and research dossier are scrubbed and their sources dropped before the strategist and writer read them |
| Prompts | Strategist, keyword researcher, researcher, writer, guardian and feed scout forbid naming, citing, linking or comparing |
| Lint | Publish blocker on any name, alias, certification or domain, including inside link targets |

Ambiguous terms are handled: bare CISA (the agency) and C|SA (EC-Council's Certified SOC Analyst) are allowed; "CISA certification" is blocked.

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
| Humanize stage, AI-pattern scan, invisible-character clean-up, fact guard | Built, tested, proven on one live draft |
| Live feeds, intake, freshness gate | Built, tested with fixtures (60 tests pass); no live pull yet because this session's network blocks the feed hosts |
| Competitor firewall (search, library, stage outputs, prompts, lint) | Built, tested |
| Headless Claude API runner | Built, fails safely; not yet run live (no credentials in the build session) |
| Lovable management API adapter (`scripts/lovable.ts`) | Built; untested because `api.lovable.dev` is blocked by this session's network |
| Citation tracker | Claude probe only; ChatGPT, Gemini and Perplexity adapters not written |
| Search watcher source URLs | Unverified until the first watcher run |

## Phases

| Phase | Work | Exit criteria | Human team | CC + engine |
|---|---|---|---|---|
| 0. Access and safety | `ant auth login` or set `ANTHROPIC_API_KEY`; store `LOVABLE_API_KEY` as a secret; allow `api.lovable.dev`; move the engine to a private repo; Lovable Phase 0 lockdown; reset the 10 stuck items | Live run possible, app locked down | 2 days | 1 hour |
| 1. Knowledge | Done: sync, index, packs, keyword library, live feeds, competitor firewall. Next: re-supply the 30+ resources and top blog URLs through intake; first `kb:refresh --via-claude`; schedule it twice a week; confirm every `[VERIFY]` product fact | Live feeds under 4 days old; your resources indexed; no `[VERIFY]` facts left | 1 week | 1 hour plus owner review |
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
5. Remove the SANS Internet Storm Center feed from `src/lib/research.server.ts` and the competitor benchmark from the plan; add the competitor list to the Guardian check.
6. Phase 0 security items from the repair plan.

## Run book

```bash
cd content-engine && bun install
ant auth login                      # or set ANTHROPIC_API_KEY
bun run kb:build                    # after a knowledge sync
bun run kb:intake                   # after adding files or urls.txt to knowledge/sources/intake/
bun run kb:refresh -- --via-claude  # twice a week (Mon and Thu)
bun scripts/run.ts create --topic "Detecting prompt injection in SOC workflows" --format blog:seo \
  --keyword "prompt injection detection" --persona practitioner --persona-name "SOC Analyst Sofia" --product-code CSA
bun scripts/run.ts resume runs/<id> # after any failure
bun scripts/run.ts watch            # twice a month
```

In Claude Code: `/thought-leadership-engine:create`, which runs on subagents and needs no API key.

## Decisions needed

- Re-supply the 30+ resources, SEO platform list and your top-ranking blog URLs (files or a URL list).
- Review `config/competitors.json`: add or remove providers.
- Private repo for the engine (internal documents are gitignored either way).
- Who confirms `[VERIFY]` product facts for AI|E, C|AIPM, C|OASP and C|RAGE.
- Approval to send the Lovable change request and the Phase 0 lockdown, and to reset the 10 stuck items.

## Not measured yet

Cost per piece, time per piece and editor acceptance rate. Phase 2 produces the first real numbers; until then this plan quotes none.
