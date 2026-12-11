---
description: Score an existing draft or published article for SEO, AEO, GEO, AIO, readability, brand and information gain, with a ranked fix list
argument-hint: "<path-to-markdown> [--format blog:seo] [--keyword \"...\"] [--persona practitioner]"
---
Audit this piece: $ARGUMENTS

1. Run the deterministic linter from the plugin root: `bun ${CLAUDE_PLUGIN_ROOT}/scripts/lint.ts <file> --format <format> --keyword "<keyword>" --mode final` and save the JSON next to the file as `<name>.lint.json`.
2. Run the four reviewers in parallel as subagents (`guardian`, `search-reviewer`, `auditor`, `red-team`). Give each the article, the lint JSON (failed checks and caps), the asset format from `config/formats.json`, and only the rubric criteria it owns from `config/rubric.json`. Each returns its JSON scorecard; save them as `<name>.<reviewer>.json`.
3. Aggregate: `bun ${CLAUDE_PLUGIN_ROOT}/scripts/score.ts <format> <name>.lint.json <name>.guardian.json <name>.search-reviewer.json <name>.auditor.json <name>.red-team.json`.
4. Report: total versus threshold, the blockers, the per-criterion table (raw, cap, capped), and the top 10 fixes ordered by points lost. Say plainly where the LLM score was capped by a failed deterministic check.
