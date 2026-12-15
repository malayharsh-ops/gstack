// Starting data for a live app: runs the same seed the measurement runs use and writes every row as one
// JSON file, <SEED_OUT>/<table>/<id>.json, plus <SEED_OUT>/batches.json, the same rows grouped in loads of
// 50 for the app database (skills/app-worker, "Starting data"). No model call. The rows are internal
// material: SEED_OUT must be outside the repository.
// Run: SEED_OUT=/path/outside/the/repo npx vitest run --config vitest.measure.config.ts measure/seed-export.measure.ts
import { expect, test } from "vitest";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { installFakeRuntime } from "../src/claude/test/fake-runtime";
import { mentionsCompetitor } from "../src/claude/research-core";
import { seed, stableId } from "./seed";

const rt = installFakeRuntime({ sample: (async () => { throw new Error("the seed export makes no model calls"); }) as any });

test("seed export", async () => {
  const out = resolve(process.env["SEED_OUT"] ?? "");
  if (!process.env["SEED_OUT"]) throw new Error("Set SEED_OUT to a folder outside the repository.");
  if (!relative(resolve(__dirname, "..", "..", ".."), out).startsWith("..")) throw new Error("SEED_OUT is inside the repository. The starting data is internal material: write it elsewhere.");
  await seed();
  if (existsSync(out)) rmSync(out, { recursive: true });
  const counts: Record<string, number> = {};
  const kinds: Record<string, number> = {};
  const seen = new Set<string>();
  const writes: { op: "set"; path: string; file_path: string }[] = [];
  for (const [table, docs] of rt.store) {
    mkdirSync(join(out, table), { recursive: true });
    for (const row of docs.values()) {
      // The library builder lets the database number its chunks. A chunk's text decides its id here, so a second load lands on the same rows.
      const id = table === "kb_chunks" && !/^[0-9a-f]{32}$/.test(String(row["id"])) ? stableId("chunk", String(row["hash"])) : String(row["id"]);
      expect(seen.has(`${table}/${id}`), `${table}/${id} twice`).toBe(false);
      seen.add(`${table}/${id}`);
      const doc: Record<string, unknown> = { ...row, id };
      expect(mentionsCompetitor(`${doc["title"] ?? ""} ${doc["url"] ?? ""}`), `${table}/${id} names a competitor`).toBe(false);
      writeFileSync(join(out, table, `${id}.json`), JSON.stringify(doc));
      writes.push({ op: "set", path: `${table}/${id}`, file_path: join(out, table, `${id}.json`) });
      counts[table] = (counts[table] ?? 0) + 1;
      if (table === "kb_chunks") kinds[String(doc["source_type"])] = (kinds[String(doc["source_type"])] ?? 0) + 1;
    }
  }
  const batches: (typeof writes)[] = [];
  for (let i = 0; i < writes.length; i += 50) batches.push(writes.slice(i, i + 50));
  writeFileSync(join(out, "batches.json"), JSON.stringify(batches));
  writeFileSync(join(out, "manifest.json"), JSON.stringify({ tables: counts, kb_chunks: kinds, batches: batches.length }, null, 1));
  console.log(`Starting data written to ${out}: ${JSON.stringify(counts)}; library by kind: ${JSON.stringify(kinds)}`);
  expect(counts["personas"]).toBeGreaterThan(0);
  expect(kinds["doc"]).toBeGreaterThan(0);
  expect(kinds["product"]).toBeGreaterThan(0);
});
