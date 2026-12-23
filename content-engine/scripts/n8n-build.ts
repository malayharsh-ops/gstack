#!/usr/bin/env bun
// Writes the n8n workflows in n8n/ from one description, so the files a person imports never drift
// from what the tests check. Run `bun scripts/n8n-build.ts` after changing a workflow here.
//
// The workflows hold no key. They name two n8n credentials, which the person creates once in n8n:
//   "Content Engine service token"  (Header Auth: Authorization = Bearer <CE_SERVICE_TOKEN>)
//   "Content Engine webhook key"    (Header Auth: X-Engine-Key = <a second random string>)
// The OpenRouter key lives only in the engine service's environment.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./lib/config";

type Params = Record<string, unknown>;
interface Node { id: string; name: string; type: string; typeVersion: number; position: [number, number]; parameters: Params; credentials?: Record<string, { id: string; name: string }>; webhookId?: string; onError?: string }
type Link = [from: string, to: string, output?: number];
export interface Workflow { id: string; name: string; nodes: Node[]; connections: Record<string, { main: { node: string; type: "main"; index: number }[][] }>; settings: Params; active: boolean; pinData: Params; meta: Params }

const SERVICE = { httpHeaderAuth: { id: "ceServiceToken00", name: "Content Engine service token" } };
const WEBHOOK = { httpHeaderAuth: { id: "ceWebhookKey0000", name: "Content Engine webhook key" } };

/** A stable id from a name, so a rebuilt file differs only where the workflow changed. */
const uid = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); const x = (n: number) => (Math.imul(h, n) >>> 0).toString(16).padStart(8, "0"); return `${x(1)}-${x(3).slice(0, 4)}-4${x(5).slice(0, 3)}-a${x(7).slice(0, 3)}-${x(11)}${x(13).slice(0, 4)}`; };

function builder(wfName: string) {
  const nodes: Node[] = [];
  const add = (name: string, type: string, typeVersion: number, at: [number, number], parameters: Params, extra: Partial<Node> = {}) => { nodes.push({ id: uid(`${wfName}/${name}`), name, type: `n8n-nodes-base.${type}`, typeVersion, position: at, parameters, ...extra }); return name; };
  const b = {
    nodes,
    webhook: (name: string, at: [number, number], path: string, method = "POST") =>
      add(name, "webhook", 2, at, { httpMethod: method, path, authentication: "headerAuth", responseMode: "responseNode", options: {} }, { credentials: WEBHOOK, webhookId: uid(`${wfName}/${path}`) }),
    set: (name: string, at: [number, number], fields: Record<string, [type: "string" | "number" | "boolean", value: unknown]>, keep = false) =>
      add(name, "set", 3.4, at, { assignments: { assignments: Object.entries(fields).map(([k, [type, value]]) => ({ id: uid(`${wfName}/${name}/${k}`), name: k, type, value })) }, includeOtherFields: keep, options: {} }),
    http: (name: string, at: [number, number], method: "GET" | "POST", url: string, o: { body?: string; auth?: boolean; text?: boolean } = {}) =>
      add(name, "httpRequest", 4.2, at, {
        method, url,
        ...(o.auth === false ? {} : { authentication: "genericCredentialType", genericAuthType: "httpHeaderAuth" }),
        ...(o.body ? { sendBody: true, specifyBody: "json", jsonBody: o.body } : {}),
        options: { timeout: 60000, response: { response: { fullResponse: true, neverError: true, ...(o.text ? { responseFormat: "text" } : {}) } } },
      }, o.auth === false ? {} : { credentials: SERVICE }),
    when: (name: string, at: [number, number], left: string, kind: "true" | "notEmpty" = "true") =>
      add(name, "if", 2.2, at, {
        conditions: {
          options: { caseSensitive: true, leftValue: "", typeValidation: "loose", version: 2 }, combinator: "and",
          conditions: [{ id: uid(`${wfName}/${name}/c`), leftValue: left, rightValue: "", operator: kind === "true" ? { type: "boolean", operation: "true", singleValue: true } : { type: "string", operation: "notEmpty", singleValue: true } }],
        },
        looseTypeValidation: true, options: {},
      }),
    respond: (name: string, at: [number, number], body: string, code: string | number, text = false) =>
      add(name, "respondToWebhook", 1.1, at, text ? { respondWith: "text", responseBody: body, options: { responseCode: code } } : { respondWith: "json", responseBody: body, options: { responseCode: code } }),
    wait: (name: string, at: [number, number], seconds: string | number) => add(name, "wait", 1.1, at, { amount: seconds, unit: "seconds" }, { webhookId: uid(`${wfName}/${name}/w`) }),
    waitForPerson: (name: string, at: [number, number]) => add(name, "wait", 1.1, at, { resume: "webhook", httpMethod: "GET", responseMode: "onReceived", options: {} }, { webhookId: uid(`${wfName}/${name}/w`) }),
    stop: (name: string, at: [number, number], message: string) => add(name, "stopAndError", 1, at, { errorMessage: message }),
    raw: add,
  };
  return b;
}

function finish(id: string, name: string, nodes: Node[], links: Link[], settings: Params = {}): Workflow {
  const connections: Workflow["connections"] = {};
  for (const [from, to, output = 0] of links) {
    const main = (connections[from] ??= { main: [] }).main;
    while (main.length <= output) main.push([]);
    main[output]!.push({ node: to, type: "main", index: 0 });
  }
  return { id, name, nodes, connections, settings: { executionOrder: "v1", ...settings }, active: false, pinData: {}, meta: { templateCredsSetupCompleted: false } };
}

/** The one node a person edits: where the engine service is, the spending limit, and where notices go. */
const SETTINGS = {
  service_url: ["string", "http://engine:8787"], budget_usd: ["number", 15], poll_seconds: ["number", 15], max_checks: ["number", 400], notify_url: ["string", ""],
} as const satisfies Record<string, ["string" | "number", unknown]>;
const S = (k: keyof typeof SETTINGS) => `$('Settings').first().json.${k}`;
const notice = (text: string) => `={{ JSON.stringify({ text: ${text} }) }}`;

export const ERROR_WORKFLOW_ID = "ceErrors00000004";

export function pipeline(): Workflow {
  const b = builder("pipeline");
  const run = `${S("service_url")} + '/runs/' + $('Run').first().json.id`;
  b.webhook("New piece or resume", [0, 300], "content-engine/pieces");
  b.set("Settings", [220, 300], SETTINGS, true);
  b.when("Resuming a run?", [440, 300], "={{ $json.body.id }}", "notEmpty");
  b.http("Create the run", [660, 400], "POST", `={{ ${S("service_url")} }}/runs`, { body: "={{ JSON.stringify($('New piece or resume').first().json.body) }}" });
  b.when("Created?", [880, 400], "={{ $json.statusCode === 201 }}");
  b.respond("Refuse", [1100, 520], "={{ JSON.stringify($json.body) }}", "={{ $json.statusCode }}");
  b.set("Run", [1100, 300], {
    id: ["string", "={{ $json.body.id }}"],
    // A request may ask for a lower spending limit than the Settings node allows, never a higher one.
    budget_usd: ["number", `={{ Math.min(${S("budget_usd")}, Number($('New piece or resume').first().json.body.budget_usd) || ${S("budget_usd")}) }}`],
    approve_brief: ["boolean", `={{ $('New piece or resume').first().json.body.approve_brief === true && ${S("notify_url")} !== '' }}`],
  });
  b.respond("Accepted", [1320, 300], "={{ JSON.stringify({ id: $json.id, accepted: true }) }}", 202);
  b.http("Read the run", [1540, 300], "GET", `={{ ${run} }}`);
  b.when("Read failed?", [1760, 300], "={{ $json.statusCode !== 200 }}");
  b.when("Finished?", [1980, 300], "={{ $json.body.finished === true }}");
  b.when("Over the limits?", [2200, 300], `={{ $json.body.cost_usd > $('Run').first().json.budget_usd || $runIndex >= ${S("max_checks")} }}`);
  b.when("Still working?", [2420, 300], "={{ $json.body.working === true }}");
  b.when("Stage failed?", [2640, 300], "={{ Boolean($json.body.error || $json.body.detail) }}");
  b.when("Brief needs a person?", [2860, 300], "={{ $('Run').first().json.approve_brief === true && $json.body.last_stage === 'brief' }}");
  b.http("Next stage", [3300, 300], "POST", `={{ ${run} }}/advance`);
  b.wait("Wait", [3520, 300], `={{ ${S("poll_seconds")} }}`);
  // A person reads the brief and opens one of two links; the run waits, for days if need be, without holding a worker.
  b.http("Ask for approval", [3080, 120], "POST", `={{ ${S("notify_url")} }}`, { auth: false, body: notice("'Brief ready for \"' + $json.body.topic + '\". Approve: ' + $execution.resumeUrl + '?decision=approve  Reject: ' + $execution.resumeUrl + '?decision=reject'") });
  b.waitForPerson("Wait for the decision", [3300, 120]);
  b.when("Approved?", [3520, 120], "={{ $json.query.decision === 'approve' }}");
  b.set("Rejected", [3740, 20], { outcome: ["string", "The brief was rejected. The run is kept and can be resumed."] });
  // Finished: one summary, with what each role cost and which model answered.
  b.set("Result", [2200, 80], {
    id: ["string", "={{ $json.body.id }}"], status: ["string", "={{ $json.body.status }}"], score: ["number", "={{ $json.body.score }}"], cost_usd: ["number", "={{ $json.body.cost_usd }}"],
    text: ["string", "={{ 'Piece ' + $json.body.status + ': \"' + $json.body.topic + '\". Score ' + $json.body.score + ', ' + $json.body.calls + ' model calls, $' + $json.body.cost_usd + '. ' + Object.entries($json.body.by_role).map(([r, v]) => r + ' on ' + v.model + ' $' + v.usd).join('; ') }}"],
  });
  b.when("Tell someone?", [2420, 80], `={{ ${S("notify_url")} }}`, "notEmpty");
  b.http("Send the result", [2640, 80], "POST", `={{ ${S("notify_url")} }}`, { auth: false, body: notice("$json.text") });
  // Anything that stops a run early lands here, is announced once, and fails the execution so the error workflow sees it.
  b.set("Problem", [2640, 560], {
    problem: ["string", `={{ $json.statusCode !== 200 ? 'The engine service did not answer (' + $json.statusCode + ').' : ($json.body.error || $json.body.detail) ? 'Stage failed after "' + $json.body.last_stage + '": ' + ($json.body.error || $json.body.detail) : 'Stopped at the limit: $' + $json.body.cost_usd + ' spent, limit $' + $('Run').first().json.budget_usd + '.' }}`],
    id: ["string", "={{ $('Run').first().json.id }}"],
  });
  b.when("Tell someone it stopped?", [2860, 560], `={{ ${S("notify_url")} }}`, "notEmpty");
  b.http("Send the problem", [3080, 480], "POST", `={{ ${S("notify_url")} }}`, { auth: false, body: notice("'Run ' + $json.id + ': ' + $json.problem") });
  b.stop("Stop", [3300, 560], "={{ $('Problem').first().json.problem }} Run {{ $('Problem').first().json.id }}. Send the run id to the same webhook to resume.");
  return finish("cePipeline000001", "Content Engine 1: create a piece", b.nodes, [
    ["New piece or resume", "Settings"], ["Settings", "Resuming a run?"],
    ["Resuming a run?", "Run", 0], ["Resuming a run?", "Create the run", 1],
    ["Create the run", "Created?"], ["Created?", "Run", 0], ["Created?", "Refuse", 1],
    ["Run", "Accepted"], ["Accepted", "Read the run"], ["Read the run", "Read failed?"],
    ["Read failed?", "Problem", 0], ["Read failed?", "Finished?", 1],
    ["Finished?", "Result", 0], ["Finished?", "Over the limits?", 1],
    ["Over the limits?", "Problem", 0], ["Over the limits?", "Still working?", 1],
    ["Still working?", "Wait", 0], ["Still working?", "Stage failed?", 1],
    ["Stage failed?", "Problem", 0], ["Stage failed?", "Brief needs a person?", 1],
    ["Brief needs a person?", "Ask for approval", 0], ["Brief needs a person?", "Next stage", 1],
    ["Ask for approval", "Wait for the decision"], ["Wait for the decision", "Approved?"],
    ["Approved?", "Next stage", 0], ["Approved?", "Rejected", 1],
    ["Next stage", "Wait"], ["Wait", "Read the run"],
    ["Result", "Tell someone?"], ["Tell someone?", "Send the result", 0],
    ["Problem", "Tell someone it stopped?"], ["Tell someone it stopped?", "Send the problem", 0], ["Tell someone it stopped?", "Stop", 1], ["Send the problem", "Stop"],
  ], { errorWorkflow: ERROR_WORKFLOW_ID, saveExecutionProgress: true, executionTimeout: 4 * 3600 });
}

/** What an editor's own tool calls: where a piece stands, its text, and the verdict that teaches the pass mark. */
export function desk(): Workflow {
  const b = builder("desk");
  const settings = { service_url: SETTINGS.service_url };
  // Each entry has its own Settings node, so a request only ever touches its own branch.
  const run = (from: string, id: string) => `$('${from}').first().json.service_url + '/runs/' + encodeURIComponent(${id} ?? '')`;
  b.webhook("Status", [0, 100], "content-engine/status", "GET");
  b.set("Settings for status", [220, 100], settings, true);
  b.http("Read the run", [440, 100], "GET", `={{ ${run("Settings for status", "$json.query.id")} }}`);
  b.respond("Answer status", [660, 100], "={{ JSON.stringify($json.body) }}", "={{ $json.statusCode }}");
  b.webhook("Article", [0, 300], "content-engine/article", "GET");
  b.set("Settings for article", [220, 300], settings, true);
  b.http("Read the article", [440, 300], "GET", `={{ ${run("Settings for article", "$json.query.id")} + '/file?path=' + encodeURIComponent($json.query.path ?? 'final/article.md') }}`, { text: true });
  b.respond("Answer article", [660, 300], "={{ $json.data ?? $json.body }}", "={{ $json.statusCode }}", true);
  b.webhook("Verdict", [0, 500], "content-engine/verdict");
  b.set("Settings for verdict", [220, 500], settings, true);
  b.http("Record the verdict", [440, 500], "POST", `={{ ${run("Settings for verdict", "$json.body.id")} + '/verdict' }}`, { body: "={{ JSON.stringify({ accepted: $json.body.accepted, editor: $json.body.editor, notes: $json.body.notes }) }}" });
  b.respond("Answer verdict", [660, 500], "={{ JSON.stringify($json.body) }}", "={{ $json.statusCode }}");
  return finish("ceDesk0000000002", "Content Engine 2: editor desk", b.nodes, [
    ["Status", "Settings for status"], ["Settings for status", "Read the run"], ["Read the run", "Answer status"],
    ["Article", "Settings for article"], ["Settings for article", "Read the article"], ["Read the article", "Answer article"],
    ["Verdict", "Settings for verdict"], ["Settings for verdict", "Record the verdict"], ["Record the verdict", "Answer verdict"],
  ], { errorWorkflow: ERROR_WORKFLOW_ID });
}

/** Weekly: refresh the live feeds and check that every model in the role map still exists. */
export function upkeep(): Workflow {
  const b = builder("upkeep");
  b.raw("Every Monday", "scheduleTrigger", 1.2, [0, 300], { rule: { interval: [{ field: "weeks", weeksInterval: 1, triggerAtDay: [1], triggerAtHour: 5, triggerAtMinute: 20 }] } });
  b.raw("Run now", "manualTrigger", 1, [0, 480], {});
  b.set("Settings", [220, 300], { service_url: SETTINGS.service_url, notify_url: SETTINGS.notify_url }, true);
  b.http("Refresh the feeds", [440, 300], "POST", `={{ ${S("service_url")} }}/feeds/refresh`);
  b.http("Check the role map", [660, 300], "GET", `={{ ${S("service_url")} }}/models/check`);
  b.when("A model is missing?", [880, 300], `={{ $json.body.ok !== true && ${S("notify_url")} !== '' }}`);
  b.http("Send the warning", [1100, 300], "POST", `={{ ${S("notify_url")} }}`, { auth: false, body: notice("'Content Engine role map: ' + ($json.body.unknown ? $json.body.unknown.map((u) => u.id + ' (' + u.roles.join(', ') + ')').join('; ') + ' not on the live model list.' : 'the model list could not be checked: ' + ($json.body.error ?? $json.statusCode))") });
  return finish("ceUpkeep00000003", "Content Engine 3: weekly upkeep", b.nodes, [
    ["Every Monday", "Settings"], ["Run now", "Settings"], ["Settings", "Refresh the feeds"], ["Refresh the feeds", "Check the role map"], ["Check the role map", "A model is missing?"], ["A model is missing?", "Send the warning", 0],
  ], { errorWorkflow: ERROR_WORKFLOW_ID });
}

/** Any failed execution of the other three is announced here. */
export function errors(): Workflow {
  const b = builder("errors");
  b.raw("A workflow failed", "errorTrigger", 1, [0, 300], {});
  b.set("Settings", [220, 300], { notify_url: SETTINGS.notify_url }, true);
  b.when("Tell someone?", [440, 300], `={{ ${S("notify_url")} }}`, "notEmpty");
  b.http("Send the failure", [660, 300], "POST", `={{ ${S("notify_url")} }}`, { auth: false, body: notice("'Content Engine workflow \"' + $json.workflow.name + '\" failed at \"' + ($json.execution.lastNodeExecuted ?? '') + '\": ' + ($json.execution.error?.message ?? 'no message') + ' ' + ($json.execution.url ?? '')") });
  return finish(ERROR_WORKFLOW_ID, "Content Engine 4: failures", b.nodes, [["A workflow failed", "Settings"], ["Settings", "Tell someone?"], ["Tell someone?", "Send the failure", 0]]);
}

export const FILES: Record<string, () => Workflow> = { "1-create-a-piece.json": pipeline, "2-editor-desk.json": desk, "3-weekly-upkeep.json": upkeep, "4-failures.json": errors };
export const render = (w: Workflow) => JSON.stringify(w, null, 2) + "\n";

if (import.meta.main) {
  const dir = join(ROOT, "n8n", "workflows");
  mkdirSync(dir, { recursive: true });
  for (const [file, make] of Object.entries(FILES)) { writeFileSync(join(dir, file), render(make())); console.log(`wrote n8n/workflows/${file}`); }
}
