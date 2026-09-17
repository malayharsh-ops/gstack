import { describe, expect, test } from "bun:test";
import { Agent } from "../src/core";
import type { SendOptions } from "../src/provider";

describe("Agent", () => {
  test("remembers earlier turns by including them in the next request", async () => {
    const seenMessages: string[][] = [];
    const fakeSend = async (opts: SendOptions) => {
      seenMessages.push(opts.messages.map((m) => m.content));
      return `reply-${seenMessages.length}`;
    };
    const agent = new Agent("Trillion", fakeSend);

    const first = await agent.respond("hello");
    expect(first).toBe("reply-1");

    const second = await agent.respond("what did I just say?");
    expect(second).toBe("reply-2");

    expect(seenMessages[1]).toEqual([
      "hello",
      "reply-1",
      "what did I just say?",
    ]);
  });

  test("streams tokens via onToken while returning the full reply", async () => {
    const streamingSend = async (opts: SendOptions) => {
      for (const chunk of ["Hel", "lo"]) opts.onToken?.(chunk);
      return "Hello";
    };
    const agent = new Agent("Trillion", streamingSend);

    const tokens: string[] = [];
    const reply = await agent.respond("hi", (t) => tokens.push(t));

    expect(tokens.join("")).toBe("Hello");
    expect(reply).toBe("Hello");
  });

  test("a failed send does not leave a dangling turn in history", async () => {
    const failingSend = async () => {
      throw new Error("network down");
    };
    const agent = new Agent("Trillion", failingSend);

    await expect(agent.respond("hi")).rejects.toThrow("network down");
    expect(agent.getHistory()).toEqual([]);

    // A working send after a failure should still work normally.
    const workingAgent = new Agent("Trillion", async () => "ok");
    await expect(workingAgent.respond("hi")).resolves.toBe("ok");
  });
});
