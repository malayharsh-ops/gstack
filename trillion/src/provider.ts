import Anthropic from "@anthropic-ai/sdk";
import type { Turn } from "./types";

// The only place in Trillion that touches the Claude SDK directly. Swapping
// models or providers later means changing this file, not the agent loop.

const DEFAULT_MODEL = process.env.TRILLION_MODEL || "claude-sonnet-5";

export interface SendOptions {
  systemPrompt: string;
  messages: Turn[];
  model?: string;
  onToken?: (text: string) => void;
}

let client: Anthropic | undefined;

function getClient(): Anthropic {
  if (client) return client;
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    throw new Error(
      "ANTHROPIC_API_KEY is not set. Copy .env.example to .env at the repo root and add your key.",
    );
  }
  client = new Anthropic({ apiKey });
  return client;
}

// Send a full conversation, get the full reply back. Streams tokens through
// onToken as they arrive so callers (CLI now, voice later) can start
// displaying/speaking before the reply is finished.
export async function sendConversation(opts: SendOptions): Promise<string> {
  const anthropic = getClient();
  const stream = anthropic.messages.stream({
    model: opts.model || DEFAULT_MODEL,
    max_tokens: 1024,
    system: opts.systemPrompt,
    messages: opts.messages.map((turn) => ({
      role: turn.role,
      content: turn.content,
    })),
  });

  let full = "";
  stream.on("text", (text) => {
    full += text;
    opts.onToken?.(text);
  });

  await stream.finalMessage();
  return full;
}
