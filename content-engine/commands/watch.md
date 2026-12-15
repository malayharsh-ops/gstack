---
description: Twice-monthly search landscape watch (Google, AI Overviews, Gemini, ChatGPT, Perplexity, Bing, schema.org) producing change cards for approval
argument-hint: "[--since YYYY-MM-DD]"
---
Run the search watcher: $ARGUMENTS

Load and follow the `search-watcher` skill from this plugin. Present the change cards as a numbered table (engine, change, confirmed, affects, proposed change, source). Do not edit `config/engine-notes.md`, the rubric or the style guide until the user names which cards to approve; then apply only those, with `bun ${CLAUDE_PLUGIN_ROOT}/scripts/run.ts approve watch/<date>.json <numbers>` plus any manual rubric or lint edit the card calls for, and bump the rubric version.
