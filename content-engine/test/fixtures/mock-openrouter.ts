// A stand-in for OpenRouter's chat completions, used by tests and by the local n8n check. It answers
// each role with a reply of the right shape, so a whole run can finish without a network or a key.
// The role is read from the model id ("mock/<role>"), which is how the test role map names models.
import { readFileSync } from "node:fs";

const strong = readFileSync(new URL("./strong.md", import.meta.url), "utf8");
const fenced = (o: unknown) => "```json\n" + JSON.stringify(o, null, 1) + "\n```";

const KEYWORDS = {
  primary: "kerberoasting detection", secondary: ["event id 4769", "service ticket request"], questions: ["How is Kerberoasting detected?", "Which event id shows it?"],
  entities: ["Kerberos", "service principal name"], consensus: ["Watch service ticket requests"], gaps: ["A worked detection rule"], intent: "informational",
  top_results: [{ title: "Detecting Kerberoasting", url: "https://attack.mitre.org/techniques/T1558/003/", angle: "technique reference" }], volume_source: "none",
};
const DOSSIER = {
  sources: [{ id: "S1", org: "MITRE", year: 2026, title: "Steal or Forge Kerberos Tickets: Kerberoasting", url: "https://attack.mitre.org/techniques/T1558/003/", quote: "Adversaries may abuse a valid Kerberos ticket-granting ticket.", claim: "Kerberoasting abuses service tickets.", accessed: "2026-12-10", historical: false }],
  internal_links: [], gaps: [],
};

export interface Seen { role: string; model: string; models?: string[]; web: boolean; structured: boolean; auth: string }
export const seen: Seen[] = [];
/** Set to make the next N completions fail with this status, to exercise retries. */
export const failNext = { times: 0, status: 429 };

function reply(role: string, prompt: string, structured: boolean): string {
  if (structured) {
    if (["guardian", "search-reviewer", "auditor", "red-team"].includes(role)) {
      const block = prompt.split("Score only these criteria:")[1]?.split("\n\nReturn only one JSON")[0] ?? "";
      const ids = [...block.matchAll(/^([a-z_]+):/gm)].map((m) => m[1]!);
      return JSON.stringify({ reviewer: role, criteria: ids.map((id) => ({ id, score: 9, evidence: "Checked.", fixes: [] })), blockers: [], summary: "Sound.",
        ...(role === "search-reviewer" ? { metadata: { title: "Kerberoasting Detection", meta_description: "How to detect Kerberoasting with event 4769.", slug: "kerberoasting-detection", internal_links: [] } } : {}) });
    }
    if (role === "plain-language-editor") return JSON.stringify({ sections: [] });
    if (role === "visual-director") return JSON.stringify({ infographics: [] });
    if (role === "repo-builder") return JSON.stringify({ name: "demo", description: "d", language: "python", files: [] });
    return JSON.stringify({ rules: [] });
  }
  if (role === "keyword-researcher") return `Keyword report.\n\n${fenced(KEYWORDS)}`;
  if (role === "strategist") return "# Brief\n\nAngle: a worked detection, start to finish. Companion repo: no.";
  if (role === "researcher") return `Dossier.\n\n${fenced(DOSSIER)}`;
  if (role === "writer") return strong;
  if (role === "humanizer") return prompt.split("return only the full final Markdown.\n\n")[1] ?? strong;
  if (role === "distributor") return "| Channel | Why |\n|---|---|\n| LinkedIn | Practitioners read it there |";
  return "ok";
}

export function mockOpenRouter(port = 0) {
  return Bun.serve({
    port, hostname: "127.0.0.1",
    async fetch(req) {
      const path = new URL(req.url).pathname;
      if (path.endsWith("/models")) return Response.json({ data: [{ id: "mock/writer" }, { id: "mock/strategist" }] });
      if (!path.endsWith("/chat/completions")) return new Response("not found", { status: 404 });
      if (failNext.times > 0) { failNext.times--; return Response.json({ error: { code: failNext.status, message: "try later" } }, { status: failNext.status }); }
      const body = (await req.json()) as { model: string; models?: string[]; messages: { role: string; content: string }[]; plugins?: unknown[]; response_format?: unknown };
      const role = body.model.replace(/^mock\//, "");
      const prompt = body.messages.at(-1)?.content ?? "";
      seen.push({ role, model: body.model, ...(body.models ? { models: body.models } : {}), web: Boolean(body.plugins), structured: Boolean(body.response_format), auth: req.headers.get("authorization") ?? "" });
      const text = reply(role, prompt, Boolean(body.response_format));
      return Response.json({ id: "gen-1", model: body.model, choices: [{ finish_reason: "stop", message: { role: "assistant", content: text } }], usage: { prompt_tokens: Math.ceil(prompt.length / 4), completion_tokens: Math.ceil(text.length / 4), cost: 0.0123 } });
    },
  });
}

if (import.meta.main) {
  const s = mockOpenRouter(Number(process.env["PORT"] || 8788));
  console.log(`Mock model service on port ${s.port}`);
}
