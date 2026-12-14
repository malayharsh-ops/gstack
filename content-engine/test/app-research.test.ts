import { afterEach, describe, expect, test } from "bun:test";
import { fetchFeed } from "../scripts/app-research";

const RSS = `<?xml version="1.0"?><rss><channel>
<item><title>Agency issues an advisory on a file transfer flaw</title><link>https://www.example.gov/advisory-1</link><description>An advisory for administrators.</description><pubDate>Mon, 14 Dec 2026 10:00:00 GMT</pubDate></item>
</channel></rss>`;
const feed = { name: "Example Agency", url: "https://www.example.gov/feed.xml" };
const realFetch = globalThis.fetch;
const realAgent = process.env["CE_USER_AGENT"];
const answer = (reply: (url: string, init?: RequestInit) => Response | Promise<Response>) => { globalThis.fetch = (async (url: unknown, init?: RequestInit) => reply(String(url), init)) as typeof fetch; };

afterEach(() => {
  globalThis.fetch = realFetch;
  if (realAgent === undefined) delete process.env["CE_USER_AGENT"]; else process.env["CE_USER_AGENT"] = realAgent;
});

describe("reading one feed for the research scan", () => {
  test("a feed that answers gives its items and is not named as failed", async () => {
    answer(() => new Response(RSS, { status: 200 }));
    const failed: string[] = [];
    const items = await fetchFeed(feed, failed);
    expect(items).toEqual([{ title: "Agency issues an advisory on a file transfer flaw", link: "https://www.example.gov/advisory-1", summary: "An advisory for administrators.", date: "Mon, 14 Dec 2026 10:00:00 GMT", source: "Example Agency" }]);
    expect(failed).toEqual([]);
  });

  test("a feed that refuses, cannot be reached, times out or holds nothing is named with the reason", async () => {
    const failed: string[] = [];
    answer(() => new Response("no", { status: 503 }));
    expect(await fetchFeed(feed, failed)).toEqual([]);
    answer(() => { throw new TypeError("fetch failed"); });
    expect(await fetchFeed({ ...feed, name: "Unreachable" }, failed)).toEqual([]);
    answer(() => { throw new DOMException("The operation timed out.", "TimeoutError"); });
    expect(await fetchFeed({ ...feed, name: "Slow" }, failed)).toEqual([]);
    answer(() => new Response("<rss><channel></channel></rss>", { status: 200 }));
    expect(await fetchFeed({ ...feed, name: "Empty" }, failed)).toEqual([]);
    expect(failed).toEqual(["Example Agency (HTTP 503)", "Unreachable (not reached)", "Slow (timed out)", "Empty (no items)"]);
  });

  test("the request names the program, never the organisation that runs it", async () => {
    const sent: string[] = [];
    answer((_url, init) => { sent.push(new Headers(init?.headers).get("user-agent") ?? ""); return new Response(RSS, { status: 200 }); });
    delete process.env["CE_USER_AGENT"];
    await fetchFeed(feed);
    process.env["CE_USER_AGENT"] = "example-newsroom/2.0";
    await fetchFeed(feed);
    expect(sent).toEqual(["content-research-worker/1.0", "example-newsroom/2.0"]);
    expect(sent[0]!.toLowerCase()).not.toMatch(/ec-?council|content-engine/);
  });
});
