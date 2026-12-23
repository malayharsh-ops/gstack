import { beforeAll, describe, expect, test } from "vitest";
import { installFakeRuntime } from "./fake-runtime";

installFakeRuntime();
let s: typeof import("../supabase-shim");
beforeAll(async () => {
  s = await import("../supabase-shim");
  await s.supabase.from("kb_chunks").insert([
    { source_type: "doc", source_id: "style", title: "Style guide", content: "Use US English. Write short sentences. Avoid jargon.", hash: "h1" },
    { source_type: "product", source_id: "ceh", title: "Certified Ethical Hacker", content: "C|EH covers ethical hacking, reconnaissance and exploitation in labs.", hash: "h2" },
    { source_type: "rule", source_id: "r1", title: "Rule for writer", content: "Open with the reader's problem, not the product.", hash: "h3" },
  ]);
});

describe("local knowledge search (replaces pgvector match_kb)", () => {
  test("ranks the matching chunk first and returns Lovable's Hit shape", async () => {
    const { data } = await s.supabase.rpc("match_kb", { query_text: "ethical hacking labs", match_count: 2, types: null });
    expect(data[0].title).toBe("Certified Ethical Hacker");
    expect(data[0]).toHaveProperty("similarity");
    expect(data.length).toBeLessThanOrEqual(2);
  });
  test("respects the source type filter", async () => {
    const { data } = await s.supabase.rpc("match_kb", { query_text: "write sentences", match_count: 5, types: ["rule"] });
    expect(data.every((h: any) => h.source_type === "rule")).toBe(true);
  });
});
