# Engine notes (approved search landscape facts)

This file is injected into every writer and reviewer call. The twice-monthly watcher proposes
change cards; a human approves them with `bun scripts/run.ts approve <watch-file> <card numbers>`,
which appends them here with a date and source. Keep entries short and actionable.

## Baseline (documented guidance as of mid 2026; re-verify on the first watcher run)
- Google AI Overviews and AI Mode use Google's own index and ranking; there are no extra technical requirements beyond helpful, crawlable pages. Google-Extended does not control inclusion in Search features. Source: Google Search Central, "AI features and your website".
- Gemini grounds answers on Google Search.
- ChatGPT search fetches pages with OAI-SearchBot (GPTBot is for training). It has relied in part on Bing's index, so Bing indexing and IndexNow matter.
- Perplexity retrieves live with PerplexityBot and favors fresh, clearly sourced, well-structured pages.
- Google limits FAQ rich results to authoritative government and health sites and no longer shows HowTo rich results. FAQPage markup still helps machines read the page and must mirror visible text.
- Search engines do not penalize AI assistance as such; they demote unhelpful, unoriginal, scaled content. Information gain and first-hand experience are the defense.
- llms.txt is a proposal; no major engine has confirmed using it.
