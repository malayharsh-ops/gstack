---
name: search-readiness
description: Scores a draft for Google (including AI Overviews and AI Mode), ChatGPT search, Gemini and Perplexity: deterministic SEO, AEO, GEO and AIO checks with hard caps, plus judgment from the search reviewer. Use to audit any article, decide if it is ready to publish, or explain why it is not being cited.
---

# Search readiness (SEO, AEO, GEO, AIO)

## Two layers
1. **Deterministic** (`scripts/lint.ts`, free): answer capsule, question H2s, section answer sentences, key takeaways, FAQ, citations matched to References, uncited statistics, comparison table, byline, reviewer, freshness, stale title year, keyword placement and density, readability, banned phrases, en and em dashes, competitor names, guaranteed outcomes, placeholders, infographic count and metadata.
2. **Judgment** (`search-reviewer` subagent): are passages truly self-contained, are entities precise, does the page answer the intent better than what ranks, is image metadata useful.

Failed deterministic checks cap the matching criterion (`config/rubric.json` `caps`). Example: no 40 to 60 word capsule caps AEO at 5 of 10 whatever the reviewer thinks. This exists because, in the December 2026 audit, the old reviewer gave 8 of 10 for AI search readiness to drafts with 218-word intros and zero citations.

## Criteria (rubric v2)
- **seo**: intent, keyword placement, title and meta, slug, internal links, no stuffing.
- **aeo** answer extraction: capsule, question H2s, answer-first sections, takeaways, visible FAQ.
- **geo** citability: cited, quotable fact sentences, References, precise entities, liftable tables and frameworks.
- **aio** trust and freshness: credentialed byline and reviewer, recent update date, Article and Person schema.
- **visuals**: at most 3 infographics with image-search metadata.

Engine facts the reviewer applies live in `config/engine-notes.md` and change only through the watcher's approval flow. See `references/engine-signals.md` for the per-engine checklist and the site-level items owned by the web team.

## Run it
`/thought-leadership-engine:audit <file> --format <format> --keyword "<kw>"`, or headless `bun scripts/run.ts audit <file> --format <format> --keyword "<kw>"`.
