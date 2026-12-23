---
name: citation-tracker
description: Measures how often AI engines cite EC-Council pages for a fixed panel of target questions, who they cite instead, and which pages to refresh. Claude probe built in; ChatGPT, Gemini and Perplexity via adapters with their own API keys. Use twice monthly alongside the watcher, or when asked whether the content is being cited.
---

# Citation tracker

## Panel
Keep 50 to 60 target questions in `questions.txt`, one per line, drawn from the keyword reports' question lists. Keep the panel stable so runs compare.

## Probes
- **Claude** (built in): `bun scripts/run.ts track --questions questions.txt --domain eccouncil.org`. Uses the Messages API with web search and records every URL cited.
- **ChatGPT, Gemini, Perplexity**: each needs its vendor's API key in the environment (`OPENAI_API_KEY`, `GEMINI_API_KEY`, `PERPLEXITY_API_KEY`) and an adapter at `scripts/adapters/<engine>.ts` exporting `probe(question): Promise<{ answer: string; citations: string[] }>`. Write each adapter against that vendor's current API documentation; the runner detects the key and reports when an adapter is missing. You cannot measure another engine by asking Claude.
- **Google AI Overviews**: no official API. Use a SERP data vendor through an adapter, or a monthly manual sample of 20 questions recorded in `tracking/manual-<date>.csv`.

## Report
Citation rate per engine, change versus the previous run, questions where a competitor domain is cited instead (a refresh or new-content candidate), and the 5 EC-Council pages most worth refreshing. Feed the refresh list back into `/thought-leadership-engine:create` as audit-and-revise runs.
