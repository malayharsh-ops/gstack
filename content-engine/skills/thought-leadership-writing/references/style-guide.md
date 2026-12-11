# EC-Council editorial style guide v2 (US English, human voice)

Ported from the Content Engine style guide built from the editorial team's manual reviews, and refined with the December 2026 GEO, AEO and AIO audit findings: 0 of 17 drafts opened with a 40 to 60 word answer, 0 had a References section, and 8 had no citations at all. The rules below fix those gaps at the point of writing.

## Opening
- H1 under 65 characters with the primary keyword. A year only when the content is about that year.
- Byline block under the H1: author with credential, reviewer with credential, last-updated date (YYYY-MM-DD).
- Answer capsule: one 40 to 60 word paragraph that answers the main question directly and stands alone when quoted.
- Key takeaways: 3 to 5 bullets, each a complete, specific claim with its number and citation if it has one.
- Intro prose opens on the topic (a fact, a scene, the reader's question), never on a certification plug. Keep certification names out of the first 120 prose words of PMM blogs.

## Sections
- Each H2 opens with a self-contained answer sentence of 40 words or fewer. Then evidence, an example, and the nuance.
- Phrase several H2s as the questions people search.
- Paragraphs of 4 sentences or fewer. A heading about every 250 words. One idea per paragraph, with a transition from the paragraph before.
- Stay on the search intent. Cut sections that drift.

## Thought leadership
- State a thesis in the first 150 words that a practitioner could argue with, then defend it with evidence.
- Name an original framework or model and show it as a table or numbered list.
- Include "What most guides get wrong": the consensus point you disagree with and why.
- End with "What to do next": 3 to 5 concrete actions, the last one the CTA.
- Cover consensus points briefly; spend the words on what the top results lack.

## Voice
- Active voice, contractions where natural, concrete examples, plain words. Vary sentence length on purpose.
- Never use the banned phrases in config/brand.json, hype words, or en and em dashes.
- No rhetorical openers that restate the question, no "studies show" without a citation, no filler conclusions.
- Keywords read naturally. Anchor text sits inside a natural sentence.

## Audience and depth
- Write for one primary persona. Beginners get concepts, careers and next steps; practitioners get explained, valid artifacts; leaders get decisions and business impact.
- Code, commands, ATT&CK tables and tool syntax only for practitioners, every flag explained, every command valid. Never invent cmdlets, flags or rule behavior.
- Define every acronym and jargon term on first use.

## Facts and sources (APA 7)
- Every statistic, incident or named claim cites its original source in text as (Organization, Year).
- One claim, one correct source. Use the most recent edition of recurring reports. Label sources older than 2 years as historical.
- Every citation matches an entry in a final "## References" list with a working URL to the original.
- Never leave [VERIFY] in a final draft; drop the claim instead.

## Trust and conversion
- Never invent an author, reviewer, expert quote, lab result, customer or approval. Use [AUTHOR], [REVIEWER] or [EXPERT INPUT: what is needed]; these block publication until the team supplies them.
- One earned CTA in EC-Council phrasing. Certification names as published, e.g. Certified Ethical Hacker (C|EH).
- Never name, cite or link another cybersecurity training or certification provider, their certifications or their datasets (config/competitors.json). No exceptions. No guaranteed jobs, salaries or pass rates.

## AI search readiness (AEO, GEO, AIO)
- Self-contained passages engines can lift: answer sentences under question headings, key-facts lists with citations, comparison tables, a named framework, one-line definitions.
- Name entities precisely: NIST CSF 2.0, MITRE ATT&CK, ISO/IEC 27001:2022, credential and tool names.
- FAQ: questions from the question keywords as ### headings, answers of 2 to 4 sentences, visible on the page.
- First-hand experience only from a named SME. This and information gain are the defense against helpful-content demotion of AI-assisted or refurbished pages.
- Never promise rankings, AI answer inclusion or detector evasion. FAQ markup mirrors visible content and does not guarantee rich results.
