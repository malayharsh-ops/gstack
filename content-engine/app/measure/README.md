# Measuring the engine

These scripts answer three questions with numbers instead of estimates:

1. How many tokens does each asset type take, call by call?
2. What would those calls cost on an API key? (The app never pays this: it runs on each person's Claude plan.)
3. Does the restructured engine (v2) produce a better piece than the pipeline it replaced (v1), for less?

Nothing here ships in the app. The runs use the app's real pipeline code, with the build-time patches and module swaps applied, an in-memory database seeded from the local knowledge sync, and the Claude Code CLI standing in for the app's `sample` call so that each request's token usage is recorded.

## What you need

- The Lovable source copied into `app/` and the knowledge sync in `content-engine/knowledge/sources/` (both are git-ignored).
- The `claude` CLI signed in. Every run spends that login's usage allowance: a full set of five asset types on both engines is roughly 150 model calls.

## Run

```bash
export MEASURE_OUT=/path/outside/the/repo          # drafts are made from internal material: keep them out of git

# One asset on the restructured engine, and on the old pipeline
ASSET=blog npx vitest run --config vitest.measure.config.ts measure/v2.measure.ts
ASSET=blog npx vitest run --config vitest.measure.config.ts measure/v1.measure.ts

# ASSET is one of: blog, newsletter, postlaunch, resource, adg   (briefs in measure/briefs.ts)
# postlaunch needs a published blog to work from:
BLOG_FIXTURE=$MEASURE_OUT/blog/v2/final.md ASSET=postlaunch npx vitest run --config vitest.measure.config.ts measure/v2.measure.ts

bun measure/summarize.ts        # calls, tokens, list-price cost, minutes, words, outcome per run; writes summary.json
bun measure/judge.ts            # blind head-to-head read of v1 against v2 for each asset; writes judge-v1-v2.json
bun measure/efficacy.ts         # the score out of 100 for each engine, line by line; writes efficacy.json

# What the library offers each brief once items about another subject are left out, with no model call
npx vitest run --config vitest.measure.config.ts measure/sources.measure.ts --reporter=verbose

# Re-read finished runs through the app's own checks, with no model call
INSPECT=blog/v2,resource/v2 npx vitest run --config vitest.measure.config.ts measure/inspect.measure.ts --reporter=verbose
```

`MEASURE_TAG=name` writes a run to `<asset>/name/` instead of `<asset>/v2/`, so two versions of the engine can be compared with `A_TAG=... B_TAG=... bun measure/judge.ts`.

`inspect` also writes `faults.json`: the checks the original app shipped with, run on every final draft, so both engines are held to the same yardstick. `efficacy.ts` reads it.

The blind reader is given the publisher's format template for the two formats that have one (the social pack and the newsletter), because both engines were given it. `TEMPLATE=0 bun measure/judge.ts` reads without it and writes `judge-v1-v2-no-template.json`.

## Starting data for a live app

`seed.ts` fills the in-memory database for the runs above. `seed-export.measure.ts` writes the same rows to disk, one JSON file per row with a fixed id, so Claude Code can load them into a new app's database (`skills/app-worker/SKILL.md`, "Starting data"). It makes no model call, and a second export lands on the same rows.

```bash
SEED_OUT=/path/outside/the/repo npx vitest run --config vitest.measure.config.ts measure/seed-export.measure.ts
```

## The score out of 100

`efficacy.ts` adds seven lines. The weights were fixed before the results were read, and `feedback-audit.json` holds the one hand-audited line.

| Line | Points | Source |
|---|---|---|
| A. Finishes the run | 15 | Share of runs that reached a scored review. Measured. |
| B. Clears the pass mark on its own | 20 | Pass share, and the final score against the pass mark. Measured, but the engine's own reviewers give the marks. |
| C. Blind reading on the team's checklist | 15 | A model editor reads both drafts without knowing which engine wrote which, twice, order swapped. |
| D. Team review points held | 20 | 35 points from the team's reviews, each marked 0 to 1 for how firmly the engine holds a draft to it. Audited by hand. |
| E. Facts and sources | 10 | Half: final drafts with no sourcing fault under the original app's checks. Half: the blind reader's sourcing and accuracy lines. |
| F. Spend that is first-time work | 10 | 1 minus the share of spend that went on repairs, revisions, repeat reviews and crashed runs. Measured. |
| G. Faults left for a person | 10 | Blockers, placeholders, invented bylines, outcome promises and open fixes left in the final draft. Measured. |

Line B is the engine marking its own work, so the script also prints the score with B removed and the rest rescaled to 100. Line F rewards a low share of rework, not a low bill: read the cost per asset beside it.

## How the numbers are counted

| Number | Rule |
|---|---|
| Input tokens | What the CLI reports (fresh, cache-write and cache-read input added together), minus the CLI's own fixed scaffold, measured with a one-word prompt at about 1,120 tokens per request. What is left is the prompt the app sends. |
| Output tokens | The API's `output_tokens`. This already includes thinking tokens; the thinking column is a part of it, not an addition. |
| Model per call | The app asks for a tier, not a model. The measurement maps quick to Haiku 5.5, default to Sonnet 5.5 and complex to Opus 5.5. The hosted app may map tiers differently. |
| Cost | `input x input price + output x output price` at the list prices in `summarize.ts` (read from the public pricing page on 2026-12-10). The CLI's own `total_cost_usd` is not used: the CLI bills its input as one-hour cache writes at twice the input price, which an API integration would not do. |
| Batch cost | The same tokens at the Batch API's 50% discount. Batch suits scheduled work, not a person waiting on a draft. |
| Minutes | Wall time of the run, including a 30 second wait before any resume. Up to three calls run at once (`MEASURE_CONCURRENCY`). |
| Passed | The last review pass reached the pass mark with no blocking item. It does not mean publish-ready: a person still adds the byline, the call-to-action link and any code sign-off. |

## What the numbers cannot tell you

- **One run per cell.** Each asset type was run once per engine version. Model output varies from run to run, so treat a difference of a few points, or 10 to 15% in tokens, as noise.
- **The reviewers and the blind reader are Claude.** They catch a lot, and they cannot check a fact against the web. An editor's verdict on the same drafts is the real test, and the app records those verdicts for calibration.
- **Prompt caching is not modelled.** The stable part of each prompt (style guide, product data) could be cached on an API integration, which would cut input cost further. The figures here are the uncached upper bound.
- **Research is out of scope.** The page cannot browse. Evidence comes from the knowledge library and links pasted into the brief, so these runs do not include the cost of a live research scan.
