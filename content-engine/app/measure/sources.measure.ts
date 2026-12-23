// What the library offers each measured brief once items about something else are left out. No model call.
// Run: npx vitest run --config vitest.measure.config.ts measure/sources.measure.ts --reporter=verbose
import { test } from "vitest";
import { installFakeRuntime } from "../src/claude/test/fake-runtime";
import { BRIEFS } from "./briefs";
import { seed } from "./seed";

installFakeRuntime({ sample: (async () => { throw new Error("the source probe makes no model calls"); }) as any });

test("sources", async () => {
  const runner = await import("../src/claude/v2/runner");
  const { autoAssignKeywords } = await import("@/lib/keywords");
  const keywords = (await import("@/data/keywords.json")).default as any[];
  await seed();
  for (const b of BRIEFS.filter((x) => !x.source)) {
    const plan = autoAssignKeywords(keywords, b.title, b.brief, [b.product]);
    const sources = await runner.gatherSources({ title: b.title, content_type: b.type, subtype: b.subtype, product: b.product, brief: b.brief, source_material: "", keywords: [...(plan.primary ? [plan.primary] : []), ...plan.secondary, ...plan.questions] } as any);
    console.log(`\n${b.key}: ${sources.length} sources, ${sources.filter((s) => s.kind !== "authority").length} on the subject from the library`);
    for (const s of sources) console.log(`  ${s.id} [${s.kind}] ${s.publisher} (${s.year || "n.d."}): ${s.title.slice(0, 90)}`);
  }
});
