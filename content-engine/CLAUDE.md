# Thought-leadership engine: operating rules for Claude

This folder is a Claude Code plugin and a headless Claude API app with one set of prompts.

- Prompts live only in `agents/*.md`. The headless runner (`scripts/run.ts`) reads the same files, so edit prompts there and nowhere else.
- Config is data: `config/brand.json`, `config/rubric.json` (versioned), `config/formats.json`, `config/sources.json`, `config/engine-notes.md`. Bump the rubric `version` and add a changelog line for any weight, cap or threshold change.
- Deterministic checks live in `scripts/lint.ts`; scoring in `scripts/score.ts`. Run `bun test` after changing either.
- Run folders (`runs/<id>/`) hold every stage's output and `manifest.json`. Resume with `bun scripts/run.ts resume runs/<id>`; never hand-edit a manifest to mark a stage done.
- Never invent authors, reviewers, quotes, lab results, statistics or URLs. Never name, cite or link another cybersecurity training or certification provider or their certifications (config/competitors.json); there is no sign-off override. Never promise rankings, AI answer inclusion or AI-detector evasion.
- Companion repos are defensive and educational only, with synthetic data and no secrets.
- At most 3 infographics per blog or article.
- When changing Claude API code, load the `claude-api` skill first; default model `claude-opus-5-5`, tuned per stage with effort in `scripts/lib/claude.ts` or `config/models.json`.
- Knowledge lives in `knowledge/`. `knowledge/sources/` is internal EC-Council material and stays gitignored: never commit it, never paste it into public copy. Rebuild with `bun run kb:build` after a sync.
- The Lovable app is read only from this plugin. Database writes and Lovable agent messages need the user's explicit approval each time.
- The Claude app lives in `app/`. Its run loop is `app/src/claude/v2/` (plan, evidence, automatic checks, two reviewers, saved run state). The Lovable sources it builds on are git-ignored and are changed only through `app/src/claude/patches.ts` (each patch must match exactly once) or a module swap. After any change there run `bun run typecheck`, `bun run test` and `bun run build` in `app/`.
- A new copy of the app gets its starting data from `app/measure/seed-export.measure.ts`, loaded as `skills/app-worker` describes. The export is made from internal material: write it outside the repo (`SEED_OUT`) and never commit it.
- `app/measure/` measures the app's engine (tokens, list-price cost, blind reading, the score out of 100). Its runs spend the signed-in Claude plan and its outputs are drafts made from internal material: write them outside the repo (`MEASURE_OUT`) and commit numbers only.
