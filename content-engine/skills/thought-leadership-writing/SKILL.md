---
name: thought-leadership-writing
description: EC-Council thought-leadership and SEO writing method: defended thesis, answer-first structure engines extract, cite-everything sourcing, first-hand experience from named SMEs, information gain over the top results, readable human voice. Use whenever drafting or revising a blog, article, white paper or guide, inside or outside the pipeline.
---

# Thought-leadership writing

Read `references/style-guide.md` first; it is the rulebook. This page explains why the rules exist, so you can apply them with judgment.

## What gets a page cited, not just ranked
Engines quote passages, not pages. A passage gets quoted when it answers a question on its own, carries a named source, and names entities precisely. So every H2 opens with its answer, every number carries (Organization, Year), and the framework is a table an engine can lift whole.

## What keeps a page from being demoted
Search systems do not penalize AI assistance; they demote pages that add nothing. The 17 drafts audited in December 2026 mostly restated what already ranks and carried open [EXPERT INPUT] placeholders. Three habits fix that:
1. **Information gain.** Before writing, list the consensus points from the keyword report. Cover them in a sentence each. Spend the words on what nobody else has: the named framework, the SME's lab output, the comparison, the companion repo.
2. **Real experience.** Only a named practitioner's notes count. When there are none, write a precise request, e.g. `[EXPERT INPUT: Event 4769 output from your lab after running the SPN query, with the encryption type field visible]`. A specific request gets answered; "add expert insight here" does not.
3. **A point of view.** A thesis someone could disagree with, defended with evidence, and a "What most guides get wrong" section.

## Human voice, measurably
The linter flags what reads as machine-written: stock phrases, uniform sentence length (spread under 5 words), repeated sentence openings, en and em dashes, paragraphs over 4 sentences. Write short sentences next to long ones. Use the reader's words. Cut every sentence that restates the heading.

## Summaries and takeaways
- Answer capsule (40 to 60 words) under the byline: the whole piece in one quotable paragraph.
- Key takeaways (3 to 5 bullets): claims, not teasers.
- Every section's first sentence is its summary.
- Up to 3 infographics, each the 3-second version of one section (see `infographic-studio`).
- "What to do next": actions, then the one CTA.

## Self-check before handing off
Run `bun ${CLAUDE_PLUGIN_ROOT}/scripts/lint.ts <draft> --format <format> --keyword "<kw>"` and fix every `fail` before review. Lint caps the reviewers' scores, so a lint failure cannot be argued away.
