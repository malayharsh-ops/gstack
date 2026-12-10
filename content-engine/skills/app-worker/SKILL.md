---
name: app-worker
description: Do the jobs the EC-Council Content Engine Claude app files for Claude Code, starting with live web research scans (the app page cannot reach outside websites). Use when the user says "run the app research scan", "process app jobs", "refresh research in the app", or on a schedule the user set up for it.
---

# App worker

The Content Engine runs as a Claude app (artifact) on the user's Claude login. Its database is the
artifact's `db`. A few jobs need things a page cannot do, so the page files them in the
`research_jobs` collection and Claude Code finishes them with the artifact db tools
(`db_query`, `db_get`, `db_write`). The app slug is in `app/ARTIFACT.json`.

## Research scan

1. Read the slug from `app/ARTIFACT.json`. Query `research_jobs` where `status == "queued"`, oldest first. No job means nothing to do: say so and stop.
2. Mark the job `running` with `db_write` (`update`, with the version you just read).
3. Collect the research and archive ids already stored, so nothing is summarized twice: query `kb_chunks` where `source_type` is `research`, then `archive`, and write the `source_id` values to a JSON array in the scratchpad.
4. Run `bun scripts/app-research.ts --seen <that file> --out <scratchpad>/app-research.json`. It fetches the feeds, applies the app's own ranking and competitor filter (`app/src/claude/research-core.ts`), and distills each batch with the Market Research prompt through `claude -p` on this login.
5. Write each document in `docs` to `kb_chunks/<id>` with `db_write` `set` (new documents need no version). At most 50 ops per call; wait 2 seconds between calls.
6. Mark the job `done` with `result: {scanned, research, archive}` and `finished_at`. On any failure mark it `failed` with a one-line `error`, and tell the user which step failed.

## Rules

- Read and write only the Content Engine app's database. Never touch the Lovable project.
- Never add an item from or about another cybersecurity training or certification provider (`config/competitors.json`); the script filters them, and you skip any that slip through.
- Never invent a source, date or URL. Every stored brief keeps the feed's own link.
