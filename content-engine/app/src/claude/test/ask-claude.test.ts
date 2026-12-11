import { beforeAll, beforeEach, describe, expect, test } from "vitest";
import { installFakeRuntime } from "./fake-runtime";

// A stand-in for the app's comments capability: every call is recorded and each test decides what it answers.
type Target = { anchor?: unknown; threadId?: string; text: string };
const calls: Target[] = [];
const anchored: Element[] = [];
let state = "available";
let reply: (t: Target) => { threadId: string; commentId: string } = () => ({ threadId: "t1", commentId: "c1" });
const fail = (code: string) => Object.assign(new Error(code), { code });
const full = {
  canSendToClaude: async () => state,
  anchorFor: async (el: Element) => { anchored.push(el); return { opaque: true }; },
  sendToClaude: async (t: Target) => { calls.push(t); return reply(t); },
};
const comments: Partial<typeof full> = { ...full };

const rt = installFakeRuntime({ comments });
let a: typeof import("../v2/ask-claude");
beforeAll(async () => { a = await import("../v2/ask-claude"); });
beforeEach(async () => {
  calls.length = 0; anchored.length = 0; state = "available";
  reply = () => ({ threadId: "t1", commentId: "c1" });
  Object.assign(comments, full);
  // Removed through the database, not from the map behind it, so the app's own copy of the table hears of it.
  const db = await (window as any).claude.use("db");
  await db.collection("app_prefs").doc("claude_thread").delete();
});
const stored = () => rt.col("app_prefs").get("claude_thread")?.thread_id;
const panel = () => document.createElement("section");

describe("asking Claude from the article page", () => {
  test("the control is offered only while a click can reach a Claude session", async () => {
    expect(await a.canAskClaude()).toBe(true);
    for (const s of ["writers_only", "no_session", "off"]) { state = s; expect(await a.canAskClaude()).toBe(false); }
    comments.canSendToClaude = async () => { throw fail("unavailable"); };
    expect(await a.canAskClaude()).toBe(false);
    delete comments.sendToClaude;
    expect(await a.canAskClaude()).toBe(false);
  });

  test("the first request starts a thread on the panel and the thread is remembered", async () => {
    const el = panel();
    expect(await a.askClaude(el, "Process app jobs")).toEqual({ sent: true });
    expect(anchored).toEqual([el]);
    expect(calls).toEqual([{ anchor: { opaque: true }, text: "Process app jobs" }]);
    expect(stored()).toBe("t1");
  });

  test("later requests go to the same thread, with no new anchor", async () => {
    await a.askClaude(panel(), "first");
    await a.askClaude(panel(), "second");
    expect(calls[1]).toEqual({ threadId: "t1", text: "second" });
    expect(anchored).toHaveLength(1);
    expect(stored()).toBe("t1");
  });

  test("a thread that is gone is replaced in the same click", async () => {
    await a.askClaude(panel(), "first");
    reply = (t) => { if (t.threadId) throw fail("not_found"); return { threadId: "t2", commentId: "c2" }; };
    expect(await a.askClaude(panel(), "second")).toEqual({ sent: true });
    expect(calls.map((c) => c.threadId ?? "new")).toEqual(["new", "t1", "new"]);
    expect(stored()).toBe("t2");
  });

  test("a thread that may be full is not written to twice from one click; the next click starts a new one", async () => {
    await a.askClaude(panel(), "first");
    reply = (t) => { if (t.threadId) throw fail("upstream_error"); return { threadId: "t3", commentId: "c3" }; };
    const r = await a.askClaude(panel(), "second");
    expect(r.sent).toBe(false);
    expect(r.reason).toBe("The request could not be sent to Claude.");
    expect(calls).toHaveLength(2);
    expect(stored()).toBe("");
    expect(await a.askClaude(panel(), "third")).toEqual({ sent: true });
    expect(calls[2]).toEqual({ anchor: { opaque: true }, text: "third" });
    expect(stored()).toBe("t3");
  });

  test("a refusal is reported in plain words and nothing is stored", async () => {
    const said: Record<string, string> = {
      consent_required: "This page is not allowed to comment as you yet, so nothing was sent.",
      claude_unavailable: "No Claude session could take the request just now, so nothing was sent.",
      rate_limited: "Too many requests just now, so nothing was sent.",
      forbidden: "This view cannot send a comment to Claude.",
    };
    for (const [code, reason] of Object.entries(said)) {
      reply = () => { throw fail(code); };
      expect(await a.askClaude(panel(), "x")).toEqual({ sent: false, reason });
    }
    expect(stored()).toBeUndefined();
  });

  test("the text is sent without control characters and never longer than the limit", async () => {
    await a.askClaude(panel(), `one\u0000two\u0007three\nfour\tfive${"x".repeat(3000)}`);
    const sent = calls[0]?.text ?? "";
    expect(sent.startsWith("one two three\nfour\tfive")).toBe(true);
    expect(sent).toHaveLength(1500);
  });

  test("a view without the capability sends nothing", async () => {
    delete comments.anchorFor;
    expect(await a.askClaude(panel(), "x")).toEqual({ sent: false, reason: "This view cannot send a comment to Claude." });
    expect(calls).toHaveLength(0);
  });
});
