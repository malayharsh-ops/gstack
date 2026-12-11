---
name: research-dossier
description: Builds a primary-source evidence dossier with exact supporting quotes, recency flags and internal link candidates, so every claim in a draft can be verified. Use before drafting, for white papers, or when asked to fact-check or source a piece.
---

# Research dossier

Run the `researcher` subagent with web search and fetch, or follow `agents/researcher.md` yourself. For white papers and broad topics, load the `deep-research` skill if available and use its method for breadth, then apply the rules below for precision.

Rules that make the dossier trustworthy:
- Original source over secondary coverage. The agency report, the standard, the vendor's own research, the paper.
- Most recent edition of recurring reports; label anything older than 2 years as historical.
- Open the page and copy the exact supporting sentence. A source you could not open is not a source.
- Prefer `config/sources.json` authority domains. Never use a competitor's site, dataset or survey (config/competitors.json); web search blocks their domains.
- Product and exam facts only from supplied product data.
- Every unsourced claim from the brief goes to `gaps`, never into the draft.

Output `03-dossier.md` and `03-sources.json` (schema in the agent file). The auditor checks the draft against this file, so a claim without a dossier entry is a blocker.
