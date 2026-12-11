---
name: whitepaper-export
description: Turns a finished white paper or long-form article into print-ready PDF and CMS-ready HTML with embedded JSON-LD, and optionally Word via the docx skill. Use at the end of a white paper run or when asked to export, format or package a long-form piece.
---

# White paper export

1. Confirm the piece passed final lint (`--mode final`) and has its infographics placed.
2. HTML with schema: `bun ${CLAUDE_PLUGIN_ROOT}/scripts/export.ts final/article.md --jsonld final/jsonld.json`.
3. PDF (A4, page numbers, brand red rule on the H1, tables and images kept whole): add `--pdf`.
4. Word: if the `docx` skill is available and the user wants an editable file, load it and convert `final/article.md`, keeping headings, tables, images and the References list.
5. Gated asset: if the PDF is gated, keep an ungated HTML summary page (capsule, key takeaways, one infographic, table of contents) so engines can still cite it.

White paper structure is enforced by `config/formats.json` `whitepaper`: Executive summary, Key takeaways, Methodology, Findings with sourced data tables, Recommendations, References.
