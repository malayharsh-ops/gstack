# EC-Council Content Engine: Claude app

The Lovable Content Engine, rebuilt to run inside Claude on your own Claude login. Same pages, same
13-agent pipeline, same scoring, learning loop, visuals planner, keyword library, calendar and chat,
with no Lovable, Supabase, Gemini or API keys behind it.

Live app (private to its owner until shared): see `ARTIFACT.json`.

## How it works

| Lovable piece | In the Claude app |
|---|---|
| Supabase Postgres (14 tables) | The artifact database. `src/claude/supabase-shim.ts` keeps Lovable's `supabase.from(...)` code working: filters, ordering, counts, upserts, RPCs. Rows over 256 KiB are split into chunk documents. |
| TanStack Start server functions | Run in the page (`src/claude/react-start-shim.ts`). |
| Lovable AI, Gemini, OpenAI, Anthropic keys | Claude, through the signed-in person's account (`src/claude/ai.ts`). Drafting and planning use the strongest tier, reviews the standard one. |
| Gemini image generation | Claude draws each infographic as on-brand SVG, rendered to PNG in the page; Claude reviews the rendered image. |
| pgvector embeddings | Keyword ranking (BM25) over the same knowledge chunks (`src/claude/kb-local.ts`). |
| Supabase storage | Artifact file storage. |
| Twice-weekly research cron | "Run research scan" files a job; Claude Code fetches the feeds and fills the library (`skills/app-worker`, `scripts/app-research.ts`). |
| Lovable data | One click on **Import from Lovable** copies every table through your Lovable connector, read-only. |

## Build

The Lovable source is copied in locally (it is internal and this repository is public, so it is
git-ignored). Every change the Claude app needs is a build-time patch in `src/claude/patches.ts`; each
must match exactly once, so a changed Lovable file fails the build instead of shipping half-patched.

```bash
bun install
bun run build        # writes the two large data files from ../knowledge/sources, then builds dist-claude/
bun run test         # Lovable's own unit tests plus the Claude shims (vitest)
```

Publish `dist-claude/` as the artifact's files (index.html plus assets/).
