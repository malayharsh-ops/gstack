#!/usr/bin/env bun
// Packs a finished run into one JSON file shaped like the Lovable app's tables (content_items,
// content_passes, content_visuals), so the editorial app can import it into its review queue.
// The engine never writes to the Lovable database: an "Import run" button in the app reads this file.
//
//   bun scripts/bundle.ts runs/<id>           writes runs/<id>/final/lovable-bundle.json
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { scrubJson } from "./competitors";

/** Engine format -> Lovable content_type / subtype. */
export const FORMAT_MAP: Record<string, { content_type: string; subtype: string }> = {
  "blog:seo": { content_type: "blog", subtype: "seo" },
  "blog:pmm": { content_type: "blog", subtype: "pmm" },
  "article:thought-leadership": { content_type: "blog", subtype: "authored" },
  whitepaper: { content_type: "resource", subtype: "whitepaper" },
  "resource:guide": { content_type: "resource", subtype: "guide" },
  "resource:cheat-sheet": { content_type: "resource", subtype: "cheat-sheet" },
};

/** publish_ready and needs_human go to the editor's review queue; anything else stays a draft. */
export function lovableStatus(engineStatus: string): "review" | "draft" {
  return engineStatus === "publish_ready" || engineStatus === "needs_human" ? "review" : "draft";
}

export interface LovableBundle {
  schema: "ec-content-engine/lovable-bundle@1";
  engine_run_id: string;
  generated_at: string;
  content_item: Record<string, unknown>;
  content_passes: Record<string, unknown>[];
  content_visuals: Record<string, unknown>[];
  files: string[];
  notes: string[];
}

const h2s = (md: string) => [...md.matchAll(/^##\s+(.+?)\s*$/gm)].map((x) => x[1].trim().toLowerCase());

export function buildBundle(dir: string, now = new Date().toISOString()): LovableBundle {
  const p = (f: string) => join(dir, f);
  const read = (f: string) => readFileSync(p(f), "utf8");
  const json = <T = any>(f: string, fallback: T): T => (existsSync(p(f)) ? JSON.parse(read(f)) : fallback);
  const m = json<any>("manifest.json", null);
  if (!m) throw new Error(`${dir} has no manifest.json`);
  if (!existsSync(p("final/article.md"))) throw new Error(`${dir} has no final/article.md: run the pipeline through the package stage first`);

  const notes: string[] = [];
  const map = FORMAT_MAP[m.format];
  if (!map) throw new Error(`format ${m.format} has no Lovable mapping`);
  const article = read("final/article.md");
  const passes: { n: number; total: number; action: string }[] = m.passes ?? [];
  const lastPass = passes.length ? Math.max(...passes.map((x) => x.n)) : 0;
  const decision = json<any>(`07-decision-p${lastPass}.json`, null);
  const products: string[] = m.productCodes ?? [];
  if (!m.author) notes.push("No author supplied: the article carries [AUTHOR]; add one in the editor.");
  if (m.status !== "publish_ready") notes.push(`Engine status ${m.status}: an editor must clear the remaining items before publishing.`);

  const sources = json<any>("03-sources.json", { sources: [] }).sources ?? [];
  const content_item = {
    title: json<any>("final/metadata.json", {}).title ?? m.topic,
    content_type: map.content_type,
    subtype: map.subtype,
    product: products[0] ?? null,
    extra_products: products.slice(1),
    persona_name: m.personaName ?? m.persona,
    keywords: [m.keyword, ...(m.secondary ?? [])],
    brief: existsSync(p("02-brief.md")) ? read("02-brief.md") : "",
    source_material: sources.map((s: any) => `${s.org} (${s.year}). ${s.title}. ${s.url}`).join("\n"),
    status: lovableStatus(m.status),
    body: article,
    pass_no: lastPass,
    scorecards: decision ? { total: decision.total, threshold: decision.threshold, pass: decision.pass, per_criterion: decision.per_criterion } : null,
    outputs: {
      engine_run_id: m.id,
      engine_status: m.status,
      metadata: json("final/metadata.json", null),
      jsonld: json("final/jsonld.json", null),
      lint: (({ blockers, metrics }: any) => ({ blockers, metrics }))(json<any>("final/lint-final.json", { blockers: [], metrics: null })),
      distribution: existsSync(p("final/distribution.md")) ? read("final/distribution.md") : null,
      sources,
      repo: json("final/repo/repo.json", null),
    },
  };

  const content_passes = passes.map((x) => {
    const reviewDir = p(`06-reviews-p${x.n}`);
    const scorecards = existsSync(reviewDir) ? readdirSync(reviewDir).filter((f) => f.endsWith(".json")).sort().map((f) => JSON.parse(readFileSync(join(reviewDir, f), "utf8"))) : [];
    const d = json<any>(`07-decision-p${x.n}.json`, { total: x.total, pass: false });
    return { pass_no: x.n, body: existsSync(p(`04-draft-p${x.n}.md`)) ? read(`04-draft-p${x.n}.md`) : null, scorecards, aggregate: Math.round(d.total), passed: Boolean(d.pass) };
  });

  const heads = h2s(article);
  const ext = existsSync(p("final/infographics")) && readdirSync(p("final/infographics")).some((f) => f.endsWith(".webp")) ? "webp" : "svg";
  const plan = json<any>("final/infographics/plan.json", { infographics: [] }).infographics ?? [];
  const content_visuals = plan.map((s: any) => {
    const idx = heads.indexOf(String(s.section).trim().toLowerCase());
    if (idx < 0) notes.push(`Infographic ${s.filename}: section "${s.section}" not found in the final article.`);
    return {
      kind: "infographic",
      section_index: idx < 0 ? null : idx,
      prompt: s.headline,
      brief: { template: s.template, headline: s.headline, items: s.items, source: s.source ?? null },
      image_path: `infographics/${s.filename}.${ext}`,
      filename: `${s.filename}.${ext}`,
      alt: s.alt, caption: s.caption, title: s.title, tags: s.tags,
      search_description: s.alt,
      brand_issues: [],
      status: "review",
      cycle: 1,
    };
  });

  const files = ["final/article.md", "final/article.html", "final/jsonld.json", "final/metadata.json", "final/whitepaper.pdf",
    ...content_visuals.map((v: any) => `final/${v.image_path}`)].filter((f) => existsSync(p(f)));

  // Last line of defence: nothing that names a competitor leaves the engine.
  const safe = scrubJson({ content_item, content_passes, content_visuals });
  if (safe.removed) notes.push(`Competitor filter removed or replaced ${safe.removed} item(s) before export.`);
  return { schema: "ec-content-engine/lovable-bundle@1", engine_run_id: m.id, generated_at: now, ...safe.value, files, notes };
}

export function writeBundle(dir: string): LovableBundle {
  const b = buildBundle(dir);
  writeFileSync(join(dir, "final", "lovable-bundle.json"), JSON.stringify(b, null, 2));
  return b;
}

if (import.meta.main) {
  const dir = process.argv[2];
  if (!dir) { console.error("usage: bun scripts/bundle.ts runs/<id>"); process.exit(1); }
  const b = writeBundle(dir);
  console.log(`wrote ${join(dir, "final", "lovable-bundle.json")}: ${b.content_item.content_type}/${b.content_item.subtype}, ${b.content_passes.length} passes, ${b.content_visuals.length} visuals, status ${b.content_item.status}`);
  for (const n of b.notes) console.log(`note: ${n}`);
}
