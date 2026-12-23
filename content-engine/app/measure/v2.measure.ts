// The restructured engine, measured: the same briefs as the baseline, driven by the app's own run loop,
// with every model request logged.
import { test } from "vitest";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { installFakeRuntime } from "../src/claude/test/fake-runtime";
import { makeCliSample, callCtx } from "./cli-sample";
import { BRIEFS } from "./briefs";
import { seed } from "./seed";

const key = process.env["ASSET"] ?? "blog";
const out = join(process.env["MEASURE_OUT"] ?? join(__dirname, "out"), key, process.env["MEASURE_TAG"] ?? "v2");
mkdirSync(out, { recursive: true });
// A fresh call log for every run: a second run into the same folder must not add to the first one's count.
writeFileSync(join(out, "calls.jsonl"), "");
installFakeRuntime({ sample: makeCliSample(join(out, "calls.jsonl")) });

test(`v2: ${key}`, async () => {
  const b = BRIEFS.find((x) => x.key === key)!;
  const { supabase } = await import("@/integrations/supabase/client");
  const ai = await import("../src/claude/ai");
  const runner = await import("../src/claude/v2/runner");
  const { autoAssignKeywords } = await import("@/lib/keywords");
  const keywords = (await import("@/data/keywords.json")).default as any[];
  ai.hooks.wrap = (label, pass, fn) => callCtx.run({ label, pass }, fn);
  const s = await seed();
  const plan = autoAssignKeywords(keywords, b.title, b.brief, [b.product]);
  const source = b.source === "month" ? s.research.slice(0, 10).map((r, i) => `${i + 1}. ${r.title} (${r.url})\n${r.content}`).join("\n\n")
    : b.source === "blog" ? readFileSync(process.env["BLOG_FIXTURE"] ?? join(__dirname, "fixtures", "published-blog.md"), "utf8") : "";
  const { data: row, error } = await supabase.from("content_items").insert({ title: b.title, content_type: b.type, subtype: b.subtype, product: b.product, persona_id: s.personas[b.persona] ?? null, brief: b.brief, source_material: source, keywords: [...(plan.primary ? [plan.primary] : []), ...plan.secondary, ...plan.questions], status: "generating" }).select("*").single();
  if (error || !row) throw new Error("insert failed");
  const id = row.id as string;
  const started = Date.now();
  const log: string[] = [];
  let r = await runner.startRun(id);
  // A paused or failed stage is resumed, as a person would do with the Resume button; at most twice.
  for (let i = 0; i < 2 && r.state && ["paused", "failed"].includes(r.state.status); i++) {
    log.push(`${r.state.status} at ${r.state.cursor}: ${r.state.error}`);
    await new Promise((x) => setTimeout(x, 30000));
    r = await runner.startRun(id, { resume: true });
  }
  const { data: item } = await supabase.from("content_items").select("*").eq("id", id).single();
  const { data: passes } = await supabase.from("content_passes").select("*").eq("item_id", id).order("pass_no");
  const gates = item?.body ? runner.gatesFor(item, (await supabase.from("personas").select("reading_level").eq("id", item.persona_id).maybeSingle()).data?.reading_level) : null;
  writeFileSync(join(out, "item.json"), JSON.stringify({ brief: b, item, passes, state: r.state, log, passed: r.state?.outcome === "pass", wallMs: Date.now() - started, gates: gates && { fix: gates.fixBlockers, human: gates.humanGates, warnings: gates.warnings.length, voice: gates.voice, risk: gates.risk } }, null, 1));
  writeFileSync(join(out, "final.md"), String(item?.body ?? ""));
  console.log(key, r.state?.status, r.state?.note, log.join(" | "));
}, 3 * 3600_000);
