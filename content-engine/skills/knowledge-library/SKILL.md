---
name: knowledge-library
description: Sync, rebuild and search the EC-Council knowledge library (style and tone guides, brand rules, editorial process, plagiarism policy, ADG framework, products, personas, research, authority sources) that every content agent draws on. Use when the user adds or changes a document in the Lovable Content Engine, asks what the agents know, wants to check a fact against house material, or before a run when knowledge/index.json is missing or older than a week.
---

# Knowledge library

The library lives in `knowledge/`. Agents never read it whole. Each run builds a **knowledge pack** of about 5K tokens (`runs/<id>/00-knowledge.md`): one persona card, the matching product facts, the house rules that apply to the format, ADG framework passages, fresh research leads and the authority list.

| Segment | Source | Used by |
|---|---|---|
| style | Style Guide v1.5, Tone of Voice | writer, guardian |
| brand | Brand and Trademark Guidelines v2.3 summary, banner and infographic rules | guardian, visual-director |
| policy | Plagiarism and Source Attribution Guide | writer, auditor |
| process | Editorial checklist, author guidelines, webinar checklist, Cyber Brief, blog types | strategist, writer |
| framework | ADG framework draft, ADG controls overview | strategist, writer, auditor |
| product | Product catalog (22 programs), AI portfolio | strategist, writer, auditor |
| persona | 11 personas with goals, objections, tone, CTAs | strategist, writer, guardian |
| research | Research scan items (summaries with URLs, 90-day half-life) | researcher |
| authority | 15 primary sources (MITRE, NIST, CISA, OWASP, EU AI Act...) | researcher, auditor |
| learned | `learnings/approved.md` | all |
| keyword | Keyword ranking library (1,615 terms with US and global search volume, by product and page type), competitor terms removed | keyword-researcher, strategist, writer |
| news | Security news and CISA KEV from `kb:refresh` (30-day half-life) | researcher, strategist |
| search | Google, Bing and SEO-industry changes from `kb:refresh` (newest always in the pack) | strategist, writer, search-reviewer |
| llm | OpenAI, Google, Anthropic, Perplexity, Microsoft, Meta updates from `kb:refresh` | strategist, writer, search-reviewer |
| paper | AI security papers and white papers: arXiv, NIST, CISA, OWASP GenAI, MITRE ATLAS, ENISA, UK AISI, US and Chinese university labs | researcher |
| own | EC-Council's published posts (Cybersecurity Exchange feed and sitemap): internal links, no repeated angles | strategist, writer |

`knowledge/sources/` and `knowledge/index.json` are gitignored because they hold internal EC-Council material. `knowledge/manifest.json` (titles, sizes and hashes only) and `knowledge/authority-sources.json` are committed.

## Sync from the Lovable app

The Lovable Content Engine (project `5f2b4bf1-18c0-41d5-9722-4d00b4d428ae`) is the editorial source of truth. Read only: never write to its database or send it messages from this skill.

1. Documents: `mcp__Lovable__read_file` on `src/data/knowledge.json`. For each entry write `knowledge/sources/docs/<id>.md` with frontmatter `id`, `title`, `segment` (map: style-guide and tone-of-voice to style; brand-manual to brand; plagiarism to policy; editorial-checklist, webinar-checklist, authored-guidelines, cyber-brief and blog-process to process; adg-* to framework; ai-portfolio to product; anything new to reference, then ask the user which segment fits) and `source: lovable:src/data/knowledge.json`, then the content.
2. Products: `mcp__Lovable__read_file` on `src/data/products.ts`; write the `PRODUCTS` array to `knowledge/sources/products.json` as `{ "products": [...] }` without the `keywordSheet` field.
3. Brand visuals: `src/data/brand-visual.ts` to `knowledge/sources/brand-visual.json` (palette, style, banned, max_words, templates, banner_guide).
4. Personas: `mcp__Lovable__query_database` with `select json_agg(p) from (select name, role, segment, reading_level, summary, goals, pain_points, objections, products, tone, ctas, channels from public.personas) p` to `knowledge/sources/personas.json`.
5. Research: `select json_agg(r) from (select title, url, content, tags, created_at::date as added from public.kb_chunks where source_type='research') r` to `knowledge/sources/research.json`.
6. Authority sources: `select category, name, url from public.authority_sources`. Merge new rows into `knowledge/authority-sources.json`, keeping each `use_for` note.
7. Keywords: `mcp__Lovable__read_file` on `src/data/keywords.json` to `knowledge/sources/keywords.json` (array of `product, keyword, type, page, globalSv, usSv`).
8. Learnings: `select agent_id, asset_class, rule, observed_delta from public.agent_learnings where status='approved'`. Write `learnings/approved.md` grouped by engine agent (app ids map: writer to writer, researcher to researcher, plainlanguage to plain-language-editor, guardian and brandpmm to guardian, checklist to auditor, seo to search-reviewer, redteam to red-team, strategist and persona to strategist). Report how many rules are still `proposed` so the user can review them in the app's Learning page. `learnings/` is gitignored.
9. Run `bun scripts/knowledge.ts build` and show the segment table. Report what changed against the previous `knowledge/manifest.json` (new, removed or resized sources).

## Live feeds (twice a week)

`bun run kb:refresh` pulls every feed in `config/sources.json` `feeds` (own blog, cyber news, search updates, LLM updates, AI security papers) into `knowledge/sources/feeds/`, applies each category's window, drops anything from or about a competitor, and rebuilds the index. `--via-claude` also covers sources with no feed (university labs, NIST and CISA AI pages, Anthropic and Perplexity news) through Claude web search on Sonnet at low effort. `bun run kb:status` shows freshness by category. A run whose feeds are more than 4 days old refreshes them first; a refresh where every source fails keeps the old date, so stale feeds never look fresh.

## Your own resources (intake)

Put anything the agents should know in `knowledge/sources/intake/`: `.md`, `.txt`, `.html`, `.csv`, `.pdf` (needs `pdftotext`), and `urls.txt` with one URL per line (optional `segment | url`, for example `style | https://...`). `bun run kb:intake` turns each into a library document. Competitor URLs are refused and competitor names are removed.

## Search and packs

```bash
bun scripts/knowledge.ts search "agentic AI minimum controls" --segment framework,product --k 6
bun scripts/knowledge.ts pack --topic "..." --keyword "..." --format blog:seo --persona practitioner \
  [--persona-name "SOC Analyst Sofia"] [--product CSA,CTIA]
```

`bun scripts/run.ts create` builds the pack automatically as stage `knowledge`. Pass `--persona-name` and `--product-code` to pin them; otherwise the persona is picked by reading level and topic, and products by names in the topic, then by search.

## Rules for agents

- Never name, cite, link or use as a source another cybersecurity training or certification provider or their certifications. The library, web search, stage outputs and lint all enforce `config/competitors.json`; there is no override.
- The pack is internal guidance. Never quote it, never cite it as a source, never paste ADG draft text into public copy.
- Product and exam facts come only from the pack's product facts. Facts marked `[VERIFY]` stay out of published copy until a human confirms them.
- Research items are leads. Open the URL and cite the primary source.
