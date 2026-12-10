# Upstream

`SKILL.md` and `LICENSE` are vendored unchanged from [blader/humanizer](https://github.com/blader/humanizer)
(MIT, Copyright (c) 2025 Siqi Chen), skill version 4.0.0, commit `a32f24407364c74c812b43c15926d638bee1e072` (2026-11-19).

How this engine uses it:

- `agents/humanizer.md` wraps it for the pipeline's `humanize` stage, which runs once after the review loop converges and before infographics.
- `scripts/humanize.ts` adds deterministic checks for the patterns that can be matched as text, an invisible-character clean-up, and a fact guard that rejects any rewrite that drops a number, citation, URL, CVE, ATT&CK ID or credential name.
- Like upstream, the goal is prose that reads well to people. It is not a way to get past AI detectors, and the engine never claims it is.

To update: copy the new `SKILL.md` over this one, update the commit above, run `bun test`.
