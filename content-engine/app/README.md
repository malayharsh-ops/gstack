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
| Twice-weekly research cron | "Run research scan" files a job and, in the same click, asks Claude Code to start; Claude Code fetches the feeds and fills the library (`skills/app-worker`, `scripts/app-research.ts`). The button says whether Claude was asked or the job waits for the next scheduled scan. |
| Authority library refresh (Gemini with Google Search) | Removed: the page has no web access, so a refresh would be written from memory. The 15 sources shipped with the app show beside the rows a team adds, one entry per site (`src/claude/authority.ts`). Fresh sources come from the scan and from research for one piece. |
| Nothing: Lovable wrote facts from memory | Research for one piece. A long piece with a thin library stops before any model call and asks; "Find sources first" files a request, Claude Code finds primary sources and keeps only passages that appear word for word on the page it opened (`scripts/app-piece-research.ts`), and the run carries on when they arrive (`src/claude/v2/piece-research.ts`). |
| Lovable data | The starting data (personas, approved rules, knowledge library, research briefs) is loaded once by Claude Code from the knowledge sync (`measure/seed-export.measure.ts`, `skills/app-worker`). **Import from Lovable** is optional: it adds past pieces, passes, visuals, feedback, proposed rules, calendar and chats through your Lovable connector, read-only. Rows already here are left alone, a second import adds nothing, and sources from or about another training or certification provider are left out (`src/claude/lovable-import.ts`). |

## Where it runs

| Device | How to open it |
|---|---|
| Mac, Windows or Linux | Open the app's link in the Claude desktop app and press **Install app** at the bottom of the sidebar. It gets its own window, its red "CE" icon in the Dock or taskbar, and a badge with the number of pieces waiting in review. |
| Android or iPhone | Open the same link in the Claude mobile app (or claude.ai in the phone's browser) while signed in. The page menu sits at the top of the screen, every page fits the phone's width, and tap targets are 44px. |
| Any browser | The link on claude.ai, signed in. |

Every device uses the same database, so a piece started on the laptop is in the Library on the phone.
The optional **Import from Lovable** is best run from a computer.

## Build

The Lovable source is copied in locally (it is internal and this repository is public, so it is
git-ignored). Every change the Claude app needs is a build-time patch in `src/claude/patches.ts`; each
must match exactly once, so a changed Lovable file fails the build instead of shipping half-patched.
One of them names the source folders for Tailwind: it skips git-ignored files when it scans a folder,
so without it most of the styling would silently drop out of the build.

```bash
bun install
bun run build        # writes the two large data files from ../knowledge/sources, then builds dist-claude/
bun run test         # Lovable's own unit tests plus the Claude shims (vitest)
```

Publish `dist-claude/` as the artifact's files (index.html plus assets/).
