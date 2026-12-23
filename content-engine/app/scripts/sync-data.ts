// Writes src/data/knowledge.json and src/data/keywords.json (the two large Lovable data files) from the
// local Lovable sync in content-engine/knowledge/sources. Both are internal EC-Council material:
// generated at build time, never committed.
import { readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { mentionsCompetitor } from "../src/claude/research-core";

const SRC = join(import.meta.dir, "..", "..", "knowledge", "sources");
const OUT = join(import.meta.dir, "..", "src", "data");
if (!existsSync(join(SRC, "docs"))) throw new Error("knowledge/sources/docs is missing. Run the knowledge-library sync first (skills/knowledge-library).");

const docs = readdirSync(join(SRC, "docs")).filter((f) => f.endsWith(".md")).sort().map((f) => {
  const raw = readFileSync(join(SRC, "docs", f), "utf8");
  const m = raw.match(/^---\n([\s\S]*?)\n---\n\n?/);
  const meta = Object.fromEntries((m?.[1] ?? "").split("\n").map((l) => { const i = l.indexOf(":"); return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^"|"$/g, "").replace(/\\"/g, '"')]; }));
  return { id: meta["id"] || f.replace(/\.md$/, ""), title: meta["title"] || f, content: raw.slice(m?.[0].length ?? 0).trimEnd() };
});
writeFileSync(join(OUT, "knowledge.json"), JSON.stringify(docs, null, 2) + "\n");
// Competitor firewall: keywords naming another training or certification provider are dropped.
const all: { keyword: string }[] = JSON.parse(readFileSync(join(SRC, "keywords.json"), "utf8"));
const kw = all.filter((k) => !mentionsCompetitor(k.keyword));
writeFileSync(join(OUT, "keywords.json"), JSON.stringify(kw, null, 2) + "\n");
console.log(`knowledge.json: ${docs.length} documents; keywords.json: ${kw.length} keywords (${all.length - kw.length} competitor keywords dropped)`);
