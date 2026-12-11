import { beforeAll, describe, expect, test } from "vitest";
import { installFakeRuntime } from "./fake-runtime";

const rt = installFakeRuntime();
let s: typeof import("../supabase-shim");
beforeAll(async () => { s = await import("../supabase-shim"); });

describe("Supabase shim over the Claude app database", () => {
  test("insert fills Lovable defaults and select filters, orders and returns single rows", async () => {
    const { data, error } = await s.supabase.from("content_items").insert([{ title: "B", status: "draft" }, { title: "A", status: "approved" }]).select();
    expect(error).toBeNull();
    expect(data).toHaveLength(2);
    expect(data![0].id).toMatch(/[0-9a-f-]{36}/);
    expect(data![0].keywords).toEqual([]);
    const one = await s.supabase.from("content_items").select("id,title").eq("status", "approved").single();
    expect(one.data).toEqual({ id: data![1].id, title: "A" });
    const sorted = await s.supabase.from("content_items").select("title").order("title", { ascending: true });
    expect(sorted.data!.map((r: any) => r.title)).toEqual(["A", "B"]);
    const none = await s.supabase.from("content_items").select("*").eq("status", "nope").single();
    expect(none.error?.code).toBe("PGRST116");
  });

  test("rubric_settings upserts on asset_class, keeping one row per class", async () => {
    await s.supabase.from("rubric_settings").upsert({ asset_class: "blog:seo", threshold: 85 }, { onConflict: "asset_class" });
    await s.supabase.from("rubric_settings").upsert({ asset_class: "blog:seo", threshold: 88 }, { onConflict: "asset_class" });
    const { data } = await s.supabase.from("rubric_settings").select("*");
    expect(data).toHaveLength(1);
    expect(data![0].threshold).toBe(88);
    expect(rt.col("rubric_settings").has("blog:seo")).toBe(true);
  });

  test("rows over the document cap are split into chunks and read back whole", async () => {
    const big = "x".repeat(600_000);
    const { data } = await s.supabase.from("content_items").insert({ title: "Big", outputs: { draft: big } }).select().single();
    const stored = rt.col("content_items").get(data!.id)!;
    expect(stored.outputs).toBeNull();
    expect(stored.__chunked.outputs).toBeGreaterThan(2);
    for (const d of rt.col("_chunks").values()) expect(JSON.stringify(d).length).toBeLessThan(256 * 1024);
    const back = await s.supabase.from("content_items").select("outputs").eq("id", data!.id).single();
    expect(back.data!.outputs.draft.length).toBe(600_000);
  });

  test("merge_item_outputs merges without dropping earlier keys, even when calls overlap", async () => {
    const { data } = await s.supabase.from("content_items").insert({ title: "M", outputs: { a: 1 } }).select().single();
    await Promise.all([
      s.supabase.rpc("merge_item_outputs", { _id: data!.id, _outputs: { b: 2 }, _scorecards: {} }),
      s.supabase.rpc("merge_item_outputs", { _id: data!.id, _outputs: { c: 3 }, _scorecards: { guardian: 90 } }),
    ]);
    const back = await s.supabase.from("content_items").select("outputs,scorecards").eq("id", data!.id).single();
    expect(back.data!.outputs).toEqual({ a: 1, b: 2, c: 3 });
    expect(back.data!.scorecards).toEqual({ guardian: 90 });
  });

  test("update and delete act only on matching rows; count works", async () => {
    await s.supabase.from("personas").insert([{ name: "P1", segment: "x" }, { name: "P2", segment: "y" }]);
    await s.supabase.from("personas").update({ tone: "plain" }).eq("segment", "x");
    const { count } = await s.supabase.from("personas").select("*", { count: "exact", head: true }).eq("tone", "plain");
    expect(count).toBe(1);
    await s.supabase.from("personas").delete().eq("name", "P2");
    expect((await s.supabase.from("personas").select("name")).data!.map((r: any) => r.name)).toEqual(["P1"]);
  });

  test("storage uploads become app assets with signed urls", async () => {
    const st = s.supabase.storage.from("visuals");
    const up = await st.upload("item/v1.png", new Uint8Array([1, 2, 3]), { contentType: "image/png" });
    expect(up.error).toBeNull();
    const { data } = await st.createSignedUrls(["item/v1.png"], 60);
    expect(data![0]!.signedUrl).toMatch(/^\/_blob\//);
  });
});
