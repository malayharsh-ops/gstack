# Engine signals checklist

Baseline from documented guidance up to mid 2026. The watcher updates `config/engine-notes.md`; when it and this file disagree, engine-notes wins.

| Signal | Google Search / AI Overviews / AI Mode | Gemini | ChatGPT search | Perplexity | Owner |
|---|---|---|---|---|---|
| Crawlable, indexable page | Googlebot | via Google index | OAI-SearchBot allowed in robots.txt | PerplexityBot allowed | Web team |
| Bing indexing, IndexNow | Not needed | Not needed | Helps (Bing index) | Not needed | Web team |
| 40 to 60 word answer capsule | Yes | Yes | Yes | Yes | Writer |
| Question H2s with answer-first sentences | Yes | Yes | Yes | Yes | Writer |
| Cited, self-contained fact sentences | Yes | Yes | Yes | Strong | Writer, researcher |
| References section with original sources | Trust | Trust | Yes | Strong | Researcher |
| Fresh update date | Yes | Yes | Yes | Strong | Editor |
| Credentialed author and reviewer | E-E-A-T | E-E-A-T | Helps | Helps | Editor |
| Article, Person, BreadcrumbList schema | Yes | Yes | Helps | Helps | CMS template |
| FAQPage schema mirroring visible FAQ | No rich result for most sites; machine readable | Helps | Helps | Helps | CMS template |
| ImageObject, descriptive file names, alt text | Image search | Image search | Low | Low | Visual director |
| llms.txt | No confirmed use | No confirmed use | No confirmed use | No confirmed use | Optional |

## Site-level checklist for the web team
1. robots.txt allows Googlebot, Bingbot, OAI-SearchBot and PerplexityBot on blog paths (decide separately on training crawlers such as GPTBot, Google-Extended and ClaudeBot).
2. Bing Webmaster Tools verified; IndexNow pings on publish and update.
3. Sitemap `lastmod` reflects real content updates.
4. CMS template renders the JSON-LD from `final/jsonld.json` and the visible byline, reviewer and date.
5. Infographic WebP files served at their keyword-led file names with width and height set.
