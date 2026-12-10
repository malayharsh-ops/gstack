---
name: search-watcher
description: Twice-monthly watch of Google Search and AI features, Gemini, ChatGPT search, Perplexity, Bing and schema.org changes; produces confirmed and unconfirmed change cards mapped to rubric, style, lint, schema or site updates, applied only after human approval. Use on the 1st and 15th of each month or when asked what changed in search.
---

# Search watcher

## Cadence
1st and 15th of each month. Options:
- Claude Code: `/loop` or a scheduled task that runs `/thought-leadership-engine:watch`.
- Headless: cron `17 9 1,15 * * cd <plugin> && bun scripts/run.ts watch`.
- Managed: a Claude Managed Agents scheduled deployment running the same command.

## Run
1. Run the `search-watcher` subagent (or `bun scripts/run.ts watch`). It reads `config/sources.json` `watcher` sources since the last run (first run: 6 months back) and returns change cards plus unreachable sources.
2. Show the cards as a numbered table. Official sources can confirm; industry trackers only raise unconfirmed signals.
3. Wait for the human to pick cards. Then `bun scripts/run.ts approve watch/<date>.json <numbers>` appends them to `config/engine-notes.md`, which every writer and reviewer call reads.
4. If a card changes a weight, a cap, a threshold or a lint rule, edit `config/rubric.json` or `scripts/lint.ts`, bump the rubric `version`, add a changelog line, and run `bun test`.
5. If a card is site-level (robots, crawlers, IndexNow, schema template), add it to the web team checklist in `skills/search-readiness/references/engine-signals.md`.

Never apply a card automatically. Never invent a change; an empty run is a valid result. Report unreachable sources so the list stays accurate.
