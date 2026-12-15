import { describe, expect, test } from "vitest";
import { BUILT_IN, siteKey, standingSources, withBuiltIn } from "../authority";

const first = BUILT_IN[0]!;
// The same site as the first built-in source, written the way a person might type it.
const typed = `HTTP://WWW.${siteKey(first.url)}/`;

describe("the standing authority list", () => {
  test("the list shipped with the app is always there, one entry per site", () => {
    const all = standingSources([]);
    expect(all).toHaveLength(BUILT_IN.length);
    expect(new Set(all.map((a) => siteKey(a.url))).size).toBe(all.length);
  });

  test("a site is the same site with or without www, a trailing slash or capitals", () => {
    expect(siteKey(typed)).toBe(siteKey(first.url));
    expect(siteKey("https://example.org/path/")).toBe("example.org/path");
  });

  test("a team row for a built-in site takes its place and keeps what the source is used for", () => {
    const all = standingSources([{ name: "Our name for it", url: typed, category: "Cybersecurity" }]);
    expect(all).toHaveLength(BUILT_IN.length);
    const row = all.find((a) => siteKey(a.url) === siteKey(first.url))!;
    expect(row.name).toBe("Our name for it");
    expect(row.use_for).toBe(first.use_for);
  });

  test("a copy of every built-in source in the table does not double the list", () => {
    const copies = BUILT_IN.map((b) => ({ name: b.name, url: b.url, category: b.category }));
    expect(standingSources([...copies, ...copies])).toHaveLength(BUILT_IN.length);
  });

  test("a source the team added joins the list", () => {
    const all = standingSources([{ name: "A new body", url: "https://example.org/", category: "Academic" }]);
    expect(all).toHaveLength(BUILT_IN.length + 1);
    expect(all[0]!.name).toBe("A new body");
  });

  test("the Knowledge Base page lists stored rows as they are and marks the built-in ones", () => {
    const rows = [
      { id: "r1", name: "A new body", url: "https://example.org/", category: "Academic", last_refreshed: null },
      { id: "r2", name: "Our name for it", url: typed, category: first.category, last_refreshed: "2026-06-01T00:00:00Z" },
    ];
    const listed = withBuiltIn(rows);
    expect(listed).toHaveLength(BUILT_IN.length + 1);
    expect(listed.filter((s) => s.builtIn)).toHaveLength(BUILT_IN.length - 1);
    const mine = listed.find((s) => s.id === "r2")!;
    expect(mine.builtIn).toBeUndefined();
    expect(mine.use_for).toBe(first.use_for);
    expect(new Set(listed.map((s) => s.id)).size).toBe(listed.length);
    const order = listed.map((s) => `${s.category}|${s.name}`);
    expect(order).toEqual([...order].sort((a, b) => a.localeCompare(b)));
  });
});
