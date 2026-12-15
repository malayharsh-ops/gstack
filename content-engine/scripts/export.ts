#!/usr/bin/env bun
// Exports a finished markdown piece to CMS-ready HTML (with JSON-LD) and, for white papers,
// a print-ready PDF. Uses the same brand tokens as the infographics.
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { marked } from "marked";
import { brand } from "./lib/config";

export function toHtml(md: string, opts: { title: string; description: string; jsonld?: unknown; print?: boolean }): string {
  const v = brand().visual;
  const body = marked.parse(md.replace(/^#\s.*\n/, (h) => h), { async: false }) as string;
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${opts.title.replace(/</g, "&lt;")}</title>
<meta name="description" content="${opts.description.replace(/"/g, "&quot;")}">
${opts.jsonld ? `<script type="application/ld+json">${JSON.stringify(opts.jsonld)}</script>` : ""}
<style>
body{font:17px/1.65 ${v.font_stack};color:#16181b;max-width:760px;margin:0 auto;padding:40px 20px}
h1{font-size:2.2em;line-height:1.15;border-left:8px solid ${v.accent};padding-left:16px}
h2{margin-top:2em;line-height:1.25}h3{margin-top:1.4em}
img{max-width:100%;height:auto;border-radius:6px}
table{border-collapse:collapse;width:100%;font-size:.92em}th,td{border-bottom:1px solid #ddd;padding:8px;text-align:left;vertical-align:top}
blockquote{border-left:4px solid ${v.accent};margin:1em 0;padding:.2em 1em;background:#f5f5f6}
code{background:#f1f2f4;padding:1px 5px;border-radius:4px}pre{background:#111214;color:#eee;padding:16px;border-radius:8px;overflow:auto}pre code{background:none}
${opts.print ? `@page{size:A4;margin:22mm 18mm}body{max-width:none;padding:0}h2{break-before:auto;break-after:avoid}img,table,pre{break-inside:avoid}` : ""}
</style></head><body>
${body}
</body></html>`;
}

export async function toPdf(html: string, baseDir: string, out: string): Promise<void> {
  const { chromium } = await import("playwright");
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const tmp = join(baseDir, ".export.html");
    writeFileSync(tmp, html);
    await page.goto(`file://${resolve(tmp)}`, { waitUntil: "load" });
    await page.pdf({ path: out, format: "A4", printBackground: true, displayHeaderFooter: true, headerTemplate: "<span></span>", footerTemplate: `<div style="font-size:9px;width:100%;text-align:center;color:#888">${brand().organization.name} · <span class="pageNumber"></span>/<span class="totalPages"></span></div>`, margin: { top: "20mm", bottom: "20mm", left: "16mm", right: "16mm" } });
    rmSync(tmp, { force: true });
  } finally { await browser.close(); }
}

if (import.meta.main) {
  const [file, ...rest] = process.argv.slice(2);
  if (!file) { console.error("Usage: bun scripts/export.ts article.md [--pdf] [--title t] [--description d] [--jsonld jsonld.json]"); process.exit(1); }
  const opt = (k: string) => { const i = rest.indexOf(`--${k}`); return i >= 0 ? rest[i + 1] : undefined; };
  const md = readFileSync(file, "utf8");
  const title = opt("title") ?? (/^#\s+(.+)$/m.exec(md)?.[1] ?? "Untitled");
  const jsonld = opt("jsonld") ? JSON.parse(readFileSync(opt("jsonld")!, "utf8")) : undefined;
  const html = toHtml(md, { title, description: opt("description") ?? "", jsonld, print: rest.includes("--pdf") });
  const base = file.replace(/\.md$/, "");
  writeFileSync(`${base}.html`, html);
  if (rest.includes("--pdf")) await toPdf(html, dirname(file), `${base}.pdf`);
  console.log(`Wrote ${base}.html${rest.includes("--pdf") ? ` and ${base}.pdf` : ""}`);
}
