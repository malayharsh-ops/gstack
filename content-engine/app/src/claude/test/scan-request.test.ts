import { beforeAll, beforeEach, describe, expect, test } from "vitest";
import { installFakeRuntime } from "./fake-runtime";

// A stand-in for the app's comments capability. The object is shared, so each test changes what it answers.
const sent: { text: string }[] = [];
let state = "available";
let refuse = "";
const comments = {
  canSendToClaude: async () => state,
  anchorFor: async (_el: Element) => ({ opaque: true }),
  sendToClaude: async (t: { text: string }) => {
    if (refuse) throw Object.assign(new Error(refuse), { code: refuse });
    sent.push(t);
    return { threadId: "t1", commentId: "c1" };
  },
};
installFakeRuntime({ comments });
let s: typeof import("../scan-request");
let phrase = "";
beforeAll(async () => { s = await import("../scan-request"); phrase = (await import("../v2/piece-research")).WORKER_PHRASE; });
beforeEach(() => { sent.length = 0; state = "available"; refuse = ""; });
const button = () => document.createElement("button");

describe("the research scan button", () => {
  test("the click asks Claude Code to start, in the words the worker listens for", async () => {
    expect(await s.askForScan(button())).toEqual({ sent: true });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.text).toBe(s.SCAN_ASK);
    expect(s.SCAN_ASK).toContain(phrase);
  });

  test("with no session to wake, nothing is sent", async () => {
    state = "no_session";
    expect(await s.askForScan(button())).toEqual({ sent: false });
    expect(sent).toHaveLength(0);
  });

  test("a refusal does not break the click", async () => {
    refuse = "rate_limited";
    const asked = await s.askForScan(button());
    expect(asked.sent).toBe(false);
    expect(sent).toHaveLength(0);
  });

  test("a click with no control to pin the comment to sends nothing", async () => {
    expect(await s.askForScan(null)).toEqual({ sent: false });
    expect(sent).toHaveLength(0);
  });

  test("a requested scan is never reported as a scan of nothing", () => {
    const queued = { queued: true, scanned: 0, research: 0, archive: 0 };
    const told = s.scanMessage(queued, { sent: true });
    expect(told).toBe("Research scan requested, and Claude has been asked to start it. New briefs show here when it finishes.");
    const untold = s.scanMessage(queued, { sent: false });
    expect(untold).toContain("It runs with the next scheduled scan.");
    expect(untold).toContain(phrase);
    for (const m of [told, untold]) expect(m).not.toMatch(/Scanned 0|added 0/);
  });

  test("a scan that did run reports what it added", () => {
    expect(s.scanMessage({ scanned: 220, research: 28, archive: 0 }, { sent: false })).toBe("Scanned 220 items: added 28 research briefs and 0 EC-Council articles.");
  });
});
