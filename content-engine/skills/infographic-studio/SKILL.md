---
name: infographic-studio
description: Plans and renders up to 3 branded infographics per blog or article, each a 3-second visual summary placed under the H2 it summarizes, exported as SVG, PNG and WebP with image-search metadata and ImageObject schema. Use for "add visuals", "make an infographic", or the visuals stage of the pipeline.
---

# Infographic studio

## Placement rule
At most 3 per blog or article (format `infographics_max`), one per section, placed on the line after the H2 it summarizes. Choose the sections where a reader most needs the picture: a process (flow), a key number (stat), a choice (comparison), the original framework (framework), or the action list (takeaways).

## The 3-second test
- Headline 8 words or fewer, stating the section's point.
- 30 words or fewer on the whole image; labels 1 to 4 words.
- Text at 28px or larger on a 1200 by 675 canvas, so it survives a phone screen.
- Every number matches the article and shows its source line.

## Make them
1. Plan with the `visual-director` subagent (or follow `agents/visual-director.md`): JSON `{"infographics":[...]}`.
2. Render and place: `bun ${CLAUDE_PLUGIN_ROOT}/scripts/infographic.ts plan.json --out <dir>/infographics --format <format> --keyword "<kw>" --article <article.md>`.
3. Open each PNG and look at it. If you cannot get the point in 3 seconds, shorten the spec and re-render.
4. The script validates count, word limits, alt text, file names and sources, writes `metadata.json`, and `scripts/jsonld.ts` turns the plan into ImageObject schema.

## Brand look (fixed by the renderer)
Charcoal `#111214` background, a red `#d91f26` bar on the left edge, white type, red as the only accent, EC-Council wordmark text bottom left. Never purple, gradients, glow, hooded hackers, skulls, padlocks, matrix code, fake logos or real faces. Change colors only in `config/brand.json`.

## Image search metadata
File name lowercase-hyphenated and keyword-led; alt text says what it shows and why it matters in 125 characters or fewer; a caption that adds context; 4 to 8 tags. Serve the WebP, keep the PNG as fallback, keep the SVG as the editable source.
