// Baseline: the pipeline exactly as the article page drives it today (same step order, same parallel
// calls, same loop), with every model request measured.
import { test } from "vitest";
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { installFakeRuntime } from "../src/claude/test/fake-runtime";
import { makeCliSample, callCtx } from "./cli-sample";
import { BRIEFS } from "./briefs";
import { seed } from "./seed";

const key = process.env["ASSET"] ?? "blog";
const out = join(process.env["MEASURE_OUT"] ?? join(__dirname, "out"), key, "v1");
mkdirSync(out, { recursive: true });
// A fresh call log for every run: a second run into the same folder must not add to the first one's count.
writeFileSync(join(out, "calls.jsonl"), "");
installFakeRuntime({ sample: makeCliSample(join(out, "calls.jsonl")) });

test(`v1 baseline: ${key}`, async () => {
  const b = BRIEFS.find((x) => x.key === key)!;
  const { supabase } = await import("@/integrations/supabase/client");
  const { runAgentStep, finalizePass } = await import("@/lib/pipeline.functions");
  const { PLAN_STEPS, POST_STEPS, REVIEWERS } = await import("@/data/agents");
  const { autoAssignKeywords } = await import("@/lib/keywords");
  const keywords = (await import("@/data/keywords.json")).default as any[];
  const s = await seed();
  const plan = autoAssignKeywords(keywords, b.title, b.brief, [b.product]);
  const source = b.source === "month" ? s.research.slice(0, 10).map((r, i) => `${i + 1}. ${r.title} (${r.url})\n${r.content}`).join("\n\n")
    : b.source === "blog" ? readFileSync(process.env["BLOG_FIXTURE"] ?? join(__dirname, "fixtures", "published-blog.md"), "utf8") : "";
  const { data: row, error } = await supabase.from("content_items").insert({ title: b.title, content_type: b.type, subtype: b.subtype, product: b.product, persona_id: s.personas[b.persona] ?? null, brief: b.brief, source_material: source, keywords: [...(plan.primary ? [plan.primary] : []), ...plan.secondary, ...plan.questions], extra_products: b.extra ?? [], status: "generating" }).select("id").single();
  if (error || !row) throw new Error("insert failed");
  const id = row.id as string;
  const log: string[] = [];
  let pass = 1;
  const step = (name: string) => callCtx.run({ label: name, pass }, async () => {
    const r = await runAgentStep({ data: { itemId: id, step: name } });
    if (!r.ok) { log.push(`${name}: ${(r as any).error}`); return false; }
    return true;
  });
  const started = Date.now();
  const reviewLoop = async (): Promise<boolean> => {
    for (;;) {
      if (!(await Promise.all(REVIEWERS.map((r) => step(r)))).every(Boolean)) return false;
      const res = await finalizePass({ data: { itemId: id } });
      log.push(`pass ${res.passNo}: ${res.total}/100, decision ${res.decision}`);
      if (res.decision === "pass") return true;
      if (res.decision === "stop") { await step("feedback"); return false; }
      pass = res.passNo + 1;
      if (!(await step("revise"))) return false;
      if (!(await step("plainlanguage"))) return false;
    }
  };
  const [first, ...rest] = PLAN_STEPS;
  let passed = false;
  if (await step(first!) && (await Promise.all(rest.map((x) => step(x)))).every(Boolean) && await step("writer") && await step("plainlanguage")) {
    passed = await reviewLoop();
    if (passed) for (const x of POST_STEPS.filter((x) => x !== "repurposer" || ["blog", "resource"].includes(b.type))) if (!(await step(x))) break;
  }
  const { data: item } = await supabase.from("content_items").select("*").eq("id", id).single();
  const { data: passes } = await supabase.from("content_passes").select("*").eq("item_id", id).order("pass_no");
  writeFileSync(join(out, "item.json"), JSON.stringify({ brief: b, item, passes, log, passed, wallMs: Date.now() - started }, null, 1));
  writeFileSync(join(out, "final.md"), String(item?.body ?? ""));
  if (existsSync(join(out, "calls.jsonl"))) console.log(readFileSync(join(out, "calls.jsonl"), "utf8").split("\n").filter(Boolean).length, "calls;", log.join(" | "));
}, 3 * 3600_000);
