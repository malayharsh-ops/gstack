---
description: Run the full agentic content pipeline for a topic (research, keywords, brief, draft, scored review loop, infographics, repo, schema, export, distribution)
argument-hint: "<topic> [--format blog:seo|blog:pmm|article:thought-leadership|whitepaper|resource:guide|resource:cheat-sheet] [--keyword \"...\"] [--persona beginner|practitioner|executive] [--sme notes.md] [--author author.json]"
---
Run the content pipeline for: $ARGUMENTS

Load and follow the `content-pipeline` skill from this plugin exactly. It defines the stages, the run folder, which subagent runs each stage, the scoring gates and the stop rules. Defaults when not given: format `blog:seo`, persona `practitioner`, primary keyword = the topic in lowercase.

Before starting, ask only for what the run cannot proceed without and the user has not supplied: the author and reviewer names with credentials, and SME notes for first-hand experience. If the user says to proceed without them, continue and leave [AUTHOR], [REVIEWER] and [EXPERT INPUT] placeholders; the final status will be `needs_human`, which is the honest result.
