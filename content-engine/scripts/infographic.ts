#!/usr/bin/env bun
// Renders up to N branded infographic specs into SVG + PNG + WebP with image-search metadata,
// and places each one directly under the H2 it summarizes (a 3-second visual summary).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { brand, formatFor } from "./lib/config";
import { words } from "./lib/markdown";

export const InfographicSpec = z.object({
  section: z.string().describe("Exact H2 heading text the infographic summarizes; it is placed directly under that heading"),
  template: z.enum(["stat", "flow", "comparison", "framework", "takeaways"]),
  headline: z.string().describe("8 words or fewer, the section's point, not its topic"),
  items: z.array(z.object({ label: z.string(), value: z.string().optional(), detail: z.string().optional() })).min(1).max(5),
  source: z.string().optional().describe("Short source line for any number shown, e.g. 'Source: IBM (2025)'"),
  filename: z.string().describe("lowercase-hyphenated, starts with the primary keyword, no extension"),
  alt: z.string().describe("What it shows and why it matters, 125 characters or fewer, no 'image of'"),
  caption: z.string(),
  title: z.string(),
  tags: z.array(z.string()).max(8),
});
export type InfographicSpec = z.infer<typeof InfographicSpec>;
export const InfographicPlan = z.object({ infographics: z.array(InfographicSpec) });

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function wrap(text: string, size: number, maxWidth: number, maxLines = 3): string[] {
  const perLine = Math.max(6, Math.floor(maxWidth / (size * 0.5)));
  const out: string[] = [];
  let cur = "";
  for (const w of text.split(/\s+/)) {
    if ((cur + " " + w).trim().length > perLine && cur) { out.push(cur); cur = w; } else cur = (cur + " " + w).trim();
  }
  if (cur) out.push(cur);
  if (out.length > maxLines) { out.length = maxLines; out[maxLines - 1] = out[maxLines - 1].replace(/\s*\S*$/, "") + "…"; }
  return out;
}
const textBlock = (lines: string[], x: number, y: number, size: number, fill: string, weight = 400, anchor = "start") =>
  `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}">${lines
    .map((l, i) => `<tspan x="${x}" dy="${i === 0 ? 0 : Math.round(size * 1.18)}">${esc(l)}</tspan>`).join("")}</text>`;

export function onImageWords(s: InfographicSpec): number {
  return words([s.headline, ...s.items.flatMap((i) => [i.label, i.value ?? "", i.detail ?? ""])].join(" ")).length;
}

export function validate(specs: InfographicSpec[], max: number, keyword?: string): string[] {
  const errs: string[] = [];
  if (specs.length > max) errs.push(`${specs.length} infographics planned; the format allows ${max}.`);
  const seen = new Set<string>();
  for (const s of specs) {
    const tag = `[${s.filename}]`;
    if (words(s.headline).length > 8) errs.push(`${tag} headline over 8 words.`);
    if (onImageWords(s) > 30) errs.push(`${tag} ${onImageWords(s)} words on the image; keep 30 or fewer so it reads in 3 seconds.`);
    if (s.alt.length > 125 || /^(image|picture|graphic) of/i.test(s.alt)) errs.push(`${tag} alt text must be 125 characters or fewer and not start with "image of".`);
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(s.filename)) errs.push(`${tag} filename must be lowercase-hyphenated with no extension.`);
    if (keyword && !keyword.toLowerCase().split(/\s+/).filter((t) => t.length > 2).some((t) => s.filename.includes(t))) errs.push(`${tag} filename should start with the primary keyword.`);
    if (seen.has(s.section)) errs.push(`${tag} two infographics for the same section; one per section.`);
    seen.add(s.section);
    if (s.template === "stat" && s.items.some((i) => i.value && /\d/.test(i.value)) && !s.source) errs.push(`${tag} a number on the image needs a source line.`);
  }
  return errs;
}

export function renderSvg(s: InfographicSpec, orgName = "EC-Council"): string {
  const v = brand().visual;
  const W = v.width, H = v.height, L = 80, R = W - 80;
  const head = wrap(s.headline, 54, R - L, 2);
  const top = 92;
  const bodyTop = top + head.length * 64 + 40;
  let body = "";
  const items = s.items;
  if (s.template === "stat") {
    const n = Math.min(items.length, 3);
    const colW = (R - L) / n;
    items.slice(0, n).forEach((it, i) => {
      const x = L + i * colW;
      body += textBlock([it.value ?? ""], x, bodyTop + 150, n === 1 ? 190 : 130, v.accent, 800);
      body += textBlock(wrap(it.label, 34, colW - 40, 3), x, bodyTop + 220, 34, v.text, 600);
    });
  } else if (s.template === "flow") {
    const n = items.length;
    const gap = 28;
    const bw = (R - L - gap * (n - 1)) / n;
    items.forEach((it, i) => {
      const x = L + i * (bw + gap);
      body += `<rect x="${x}" y="${bodyTop}" width="${bw}" height="250" rx="10" fill="${v.panel}"/>`;
      body += `<rect x="${x}" y="${bodyTop}" width="${bw}" height="8" rx="4" fill="${v.accent}"/>`;
      body += textBlock([String(i + 1).padStart(2, "0")], x + 24, bodyTop + 70, 40, v.accent, 800);
      body += textBlock(wrap(it.label, 32, bw - 48, 3), x + 24, bodyTop + 130, 32, v.text, 700);
      if (it.detail) body += textBlock(wrap(it.detail, 22, bw - 48, 2), x + 24, bodyTop + 215, 22, v.muted);
      if (i < n - 1) body += `<path d="M${x + bw + 6} ${bodyTop + 125} l${gap - 12} 0" stroke="${v.accent}" stroke-width="4" marker-end="url(#a)"/>`;
    });
  } else if (s.template === "comparison") {
    const half = (R - L - 30) / 2;
    items.slice(0, 2).forEach((it, i) => {
      const x = L + i * (half + 30);
      body += `<rect x="${x}" y="${bodyTop}" width="${half}" height="300" rx="10" fill="${v.panel}"/>`;
      body += textBlock([it.label], x + 32, bodyTop + 64, 38, i === 0 ? v.muted : v.accent, 800);
      const pts = (it.detail ?? it.value ?? "").split(/\s*;\s*/).filter(Boolean).slice(0, 3);
      pts.forEach((p, j) => body += textBlock(wrap(p, 30, half - 64, 1), x + 32, bodyTop + 130 + j * 56, 30, v.text, 500));
    });
  } else if (s.template === "framework") {
    const cw = (R - L - 30) / 2, ch = 138;
    items.slice(0, 4).forEach((it, i) => {
      const x = L + (i % 2) * (cw + 30), y = bodyTop + Math.floor(i / 2) * (ch + 24);
      body += `<rect x="${x}" y="${y}" width="${cw}" height="${ch}" rx="10" fill="${v.panel}"/>`;
      body += `<rect x="${x}" y="${y}" width="8" height="${ch}" rx="4" fill="${v.accent}"/>`;
      body += textBlock(wrap(it.label, 34, cw - 64, 1), x + 36, y + 58, 34, v.text, 800);
      if (it.detail) body += textBlock(wrap(it.detail, 24, cw - 64, 2), x + 36, y + 100, 24, v.muted);
    });
  } else {
    items.slice(0, 4).forEach((it, i) => {
      const y = bodyTop + 20 + i * 92;
      body += `<circle cx="${L + 26}" cy="${y - 12}" r="26" fill="${v.accent}"/>`;
      body += textBlock([String(i + 1)], L + 26, y - 1, 30, v.text, 800, "middle");
      body += textBlock(wrap(it.label, 34, R - L - 90, 1), L + 76, y, 34, v.text, 600);
    });
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="t d" font-family="${esc(v.font_stack)}">
<title id="t">${esc(s.title)}</title>
<desc id="d">${esc(s.alt)}</desc>
<defs><marker id="a" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L10 5L0 10z" fill="${v.accent}"/></marker></defs>
<rect width="${W}" height="${H}" fill="${v.background}"/>
<rect width="14" height="${H}" fill="${v.accent}"/>
${textBlock(head, L, top + 40, 54, v.text, 800)}
${body}
${textBlock([orgName], L, H - 40, 22, v.muted, 600)}
${s.source ? textBlock([s.source], R, H - 40, 20, v.muted, 400, "end") : ""}
</svg>`;
}

export async function rasterize(svgs: { file: string; svg: string }[], outDir: string): Promise<void> {
  const { chromium } = await import("playwright");
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    for (const { file, svg } of svgs) {
      const data = await page.evaluate(async (src: string) => {
        const img = new Image();
        img.src = "data:image/svg+xml;base64," + btoa(unescape(encodeURIComponent(src)));
        await img.decode();
        const c = document.createElement("canvas");
        c.width = img.naturalWidth; c.height = img.naturalHeight;
        c.getContext("2d")!.drawImage(img, 0, 0);
        return { png: c.toDataURL("image/png"), webp: c.toDataURL("image/webp", 0.9) };
      }, svg);
      writeFileSync(join(outDir, `${file}.png`), Buffer.from(data.png.split(",")[1], "base64"));
      if (data.webp.startsWith("data:image/webp")) writeFileSync(join(outDir, `${file}.webp`), Buffer.from(data.webp.split(",")[1], "base64"));
    }
  } finally { await browser.close(); }
}

export function snippet(s: InfographicSpec, relDir = "infographics", ext = "webp"): string {
  return `![${s.alt}](${relDir}/${s.filename}.${ext} "${s.title.replace(/"/g, "'")}")\n*${s.caption}*`;
}

/** Inserts each snippet on the line after its H2 heading; unmatched specs are reported, not guessed. */
export function place(article: string, specs: InfographicSpec[], relDir = "infographics", ext = "webp"): { md: string; unplaced: string[] } {
  const lines = article.split("\n");
  const unplaced: string[] = [];
  for (const s of specs) {
    const norm = (h: string) => h.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    const idx = lines.findIndex((l) => /^##\s/.test(l) && norm(l.replace(/^##\s+/, "")) === norm(s.section));
    if (idx < 0) { unplaced.push(s.section); continue; }
    if (lines[idx + 2]?.includes(`${s.filename}.`)) continue;
    lines.splice(idx + 1, 0, "", snippet(s, relDir, ext));
  }
  return { md: lines.join("\n"), unplaced };
}

export function imageObjects(specs: InfographicSpec[], baseUrl: string, org: string) {
  const v = brand().visual;
  return specs.map((s) => ({
    "@type": "ImageObject", contentUrl: `${baseUrl.replace(/\/$/, "")}/${s.filename}.webp`, name: s.title, caption: s.caption,
    description: s.alt, width: v.width, height: v.height, encodingFormat: "image/webp", keywords: s.tags.join(", "),
    creditText: org, copyrightNotice: `© ${org}`, creator: { "@type": "Organization", name: org },
  }));
}

export async function renderAll(specs: InfographicSpec[], outDir: string, opts: { format: string; keyword?: string; raster?: boolean }) {
  const max = formatFor(opts.format).infographics_max;
  const errors = validate(specs, max, opts.keyword);
  const keep = specs.slice(0, max);
  mkdirSync(outDir, { recursive: true });
  const org = brand().organization.name;
  const svgs = keep.map((s) => ({ file: s.filename, svg: renderSvg(s, org) }));
  for (const { file, svg } of svgs) writeFileSync(join(outDir, `${file}.svg`), svg);
  let rasterError: string | null = null;
  if (opts.raster !== false) {
    try { await rasterize(svgs, outDir); } catch (e) { rasterError = `PNG/WebP export skipped: ${(e as Error).message}. SVGs were written; install Playwright to rasterize.`; }
  }
  writeFileSync(join(outDir, "metadata.json"), JSON.stringify({ errors, rasterError, infographics: keep.map((s) => ({ ...s, on_image_words: onImageWords(s), files: ["svg", "png", "webp"].map((e) => `${s.filename}.${e}`) })) }, null, 2));
  return { errors, rasterError, rendered: keep };
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const opt = (k: string) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : undefined; };
  const specFile = args[0];
  if (!specFile) { console.error("Usage: bun scripts/infographic.ts specs.json --out dir [--format blog:seo] [--keyword x] [--article article.md]"); process.exit(1); }
  const plan = InfographicPlan.parse(JSON.parse(readFileSync(specFile, "utf8")));
  const out = opt("out") ?? "infographics";
  const res = await renderAll(plan.infographics, out, { format: opt("format") ?? "blog:seo", keyword: opt("keyword") });
  const art = opt("article");
  if (art) {
    const placed = place(readFileSync(art, "utf8"), res.rendered);
    writeFileSync(art, placed.md);
    if (placed.unplaced.length) res.errors.push(`No matching H2 for: ${placed.unplaced.join("; ")}`);
  }
  console.log(JSON.stringify({ errors: res.errors, rasterError: res.rasterError, rendered: res.rendered.map((r) => r.filename) }, null, 2));
}
