---
name: keyword-intelligence
description: Live keyword and SERP research for a topic: intent, top-result consensus and gaps, People Also Ask questions, entities and secondary keywords, with optional volume data from connected SEO tools. Use before planning any search-targeted piece or when asked for keyword research or a content gap analysis.
---

# Keyword intelligence

Run the `keyword-researcher` subagent (or follow its prompt in `agents/keyword-researcher.md` yourself) with web search on.

1. Search the primary keyword plus 2 to 4 variants and the question forms (what, how, why, vs, best, cost).
2. Record only what search returned. No invented volumes, difficulty scores or rankings.
3. Volume and difficulty: use a connected source if the session has one (Google Search Console, Ahrefs, Semrush, or the Windsor.ai web analytics connector, which covers searchconsole, semrush, ahrefs and seranking). Name the source. Otherwise write "not available".
4. If the user supplies a long keyword list, cluster it first (`searchfit-seo:keyword-clustering` if available) and pick one primary per piece.
5. Output the markdown report and the json block defined in the agent. The consensus list is the most important output: it is what the writer must not merely repeat.

Pick the primary keyword by intent fit first, then by realistic chance to be the best answer on page one. Prefer specific long-tail questions where EC-Council has authority (certifications, hands-on skills, defense techniques) over broad head terms.
