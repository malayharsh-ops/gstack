# Trillion — voice-first AI assistant, spec

This file is the single source of truth for what Trillion is and why. Any future
session (human or agent) working on this project should read this first.

## Identity and intent

- **Name:** Trillion
- **For:** just the one user (malay.harsha@eccouncil.org) for now. No multi-user
  state has been designed in; single in-process history and a single memory
  store are fine until that changes.
- **First three capabilities** (in priority order, become the first tools and
  the first test cases):
  1. Reminders & tasks
  2. Answer questions about my notes/docs
  3. Draft messages/emails
  (Calendar & scheduling was also selected and can slot in as a fourth tool
  once the first three are proven out — kept out of the initial cut so Tier 2
  has a small, focused surface to validate the tool-registry pattern against.)
- **Personality/tone:** warm, plain-spoken, brief (spec default — not asked
  explicitly, low-impact and easy to retune later in the system prompt).

## Stack and model

- **Language/runtime:** TypeScript on Bun. This repo (gstack) already
  standardizes on Bun for every sub-project (`browse/`, `design/`,
  `make-pdf/`) with a shared root `package.json` and no nested
  `node_modules` — Trillion follows the same convention rather than
  introducing a second toolchain. Bun's built-in `.env` loading and test
  runner (`bun:test`) are used directly; no extra dependency for either.
- **Model provider:** Claude, via `@anthropic-ai/sdk` (already a root
  dependency, pinned `^0.78.0`). The provider call is isolated behind one
  seam (`src/provider.ts`) so the model or provider can change without
  touching the conversation loop. Default model id is `claude-sonnet-5`,
  overridable via `TRILLION_MODEL`.
- **Hosting:** laptop-first. The heartbeat (Tier 5) will be built as a loop
  that doesn't know which machine it's on, so moving it to an always-on host
  later is a relocation, not a rewrite.

## Voice and boundaries

- **Interaction mode:** the user's priority is push-to-talk voice as soon as
  possible. Per the spec's hard rule, Tier 1 is still built and verified in
  plain text first — voice is a layer added in Tier 3 on top of the same
  brain, never a fork of it. Given the stated priority, Tier 3 (push-to-talk)
  should follow immediately once Tiers 1-2 are verified, rather than lingering
  in text-only mode.
- **Never without asking (hard confirmation gate, built in Tier 6):** anything
  that sends a message, spends money, deletes data, or changes a setting
  (spec default — not narrowed further by the user; revisit if a specific
  action needs a stricter or looser rule).
- **Proactive behavior:** yes, eventually (Tier 5), quiet by default — it
  earns interruptions, it doesn't assume them.

## Current status

- Tier 0: done (this file).
- Tier 1: in progress — text conversation loop, no tools, no persistence.
- Tiers 2-6: not started.

## Project layout

```
trillion/
├── AGENT.md        # this file
├── src/
│   ├── types.ts     # shared Turn/Message types
│   ├── provider.ts  # thin seam over the Claude SDK
│   ├── core.ts       # the Agent: system prompt + conversation history + turn loop
│   └── index.ts       # CLI entry point (text REPL for now)
└── test/
    └── core.test.ts   # Agent behavior tests (history threading, streaming, error handling)
```

Run it with `bun run trillion/src/index.ts` (or `bun run dev:trillion` from the
repo root). Needs `ANTHROPIC_API_KEY` in the repo root `.env` (see
`.env.example` — already gitignored).
