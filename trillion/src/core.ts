import { sendConversation, type SendOptions } from "./provider";
import type { Turn } from "./types";

export type SendFn = (opts: SendOptions) => Promise<string>;

export function buildSystemPrompt(name: string): string {
  return [
    `You are ${name}, a warm, plain-spoken, and brief personal AI assistant.`,
    `You are for one person, and you help them with three things first:`,
    `reminders and tasks, answering questions about their notes and documents,`,
    `and drafting messages. Keep replies short and conversational — this`,
    `conversation may be read aloud, so avoid long lists and heavy formatting.`,
  ].join(" ");
}

// The conversation loop: Tier 1 of the build. Takes a turn of input, keeps
// the running history, and produces a reply. No tools, no persistence yet —
// those are later tiers wrapped around this same loop.
export class Agent {
  private readonly systemPrompt: string;
  private readonly history: Turn[] = [];

  constructor(
    name: string,
    private readonly sendFn: SendFn = sendConversation,
  ) {
    this.systemPrompt = buildSystemPrompt(name);
  }

  getHistory(): readonly Turn[] {
    return this.history;
  }

  async respond(
    userInput: string,
    onToken?: (text: string) => void,
  ): Promise<string> {
    this.history.push({ role: "user", content: userInput });

    let reply: string;
    try {
      reply = await this.sendFn({
        systemPrompt: this.systemPrompt,
        messages: this.history,
        onToken,
      });
    } catch (err) {
      // Don't leave a dangling user turn with no reply in history — a
      // failed send should leave the conversation exactly as it was.
      this.history.pop();
      throw err;
    }

    this.history.push({ role: "assistant", content: reply });
    return reply;
  }
}
