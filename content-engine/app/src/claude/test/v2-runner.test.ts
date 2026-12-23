// The run loop, end to end, with a scripted stand-in for Claude: the order of steps, what is skipped,
// what a person is asked for, and what happens when a run is cut off, limited or opened twice.
import { beforeAll, describe, expect, test, afterEach } from "vitest";
import { installFakeRuntime } from "./fake-runtime";

type Reply = string | (() => string);
const calls: string[] = [];
const script: { fail: Record<string, { code: string; reason?: string; times: number }>; reply: Record<string, Reply>; onCall?: (step: string) => void } = { fail: {}, reply: {} };

const CONTRACT = {
  intent: "question", reader_question: "Will AI take entry-level security jobs?", h1: "Will AI Replace Cybersecurity Jobs?", primary_keyword: "will ai replace cybersecurity jobs",
  direct_answer: "No. AI takes over repetitive work such as sorting alerts and reading logs, and it raises demand for people who can direct it, check it and question it. Entry-level work is changing, not vanishing, and the skills that stay valuable are ones you can start building today.",
  sections: [
    { h2: "What Does AI Already Do in Security Work?", proves: "which tasks are automated", words: 80, elements: ["example"] },
    { h2: "Which Skills Stay in Demand", proves: "judgment stays human", words: 80, elements: ["example"] },
    { h2: "How Entry-Level Roles Are Changing", proves: "roles shift", words: 80, elements: ["example"] },
    { h2: "What to Learn Next", proves: "a starting path", words: 80, elements: ["steps"] },
  ],
  faq: ["Will AI replace SOC analysts?", "Is cybersecurity still a good career?", "Do I need to code?", "Which skills should I learn first?"],
  certification: [{ section: "How Entry-Level Roles Are Changing", angle: "C|EH covers AI-assisted reconnaissance" }],
  cta: "Explore the Certified Ethical Hacker program", entities: ["triage"], evidence_needed: ["how many alerts are automated"],
};
const para = (seed: string) => `${seed} You see it in small jobs first. A tool sorts the queue while you sleep. Then a person reads what it found and decides what matters, because the tool cannot weigh what a missed alert would cost your team. That choice is yours. It takes practice, and you can start that practice in a home lab this week with free tools and a notebook.`;
const body = (extra = "") => `# Will AI Replace Cybersecurity Jobs?

No. AI takes the repetitive work, such as sorting alerts and reading logs. It also raises the need for people who can direct it and check what it says. Entry-level jobs are changing shape. They are not going away, and you can build the skills that stay useful right now.

## What Does AI Already Do in Security Work?

${para("Triage means sorting alerts by urgency.")} CISA describes 14 observed intrusions that used automated tooling (CISA, 2026).${extra}

## Which Skills Stay in Demand

${para("Judgment stays with people.")}

## How Entry-Level Roles Are Changing

${para("New analysts now review what a tool suggests.")} The Certified Ethical Hacker (C|EH) program teaches how attackers use these tools, so you can test the defenses yourself.

## What to Learn Next

1. Learn how networks carry traffic.
2. Read logs from your own machine.
3. Practice explaining one finding in plain words.

Explore the [Certified Ethical Hacker program](https://www.eccouncil.org/train-certify/certified-ethical-hacker-ceh/) when you are ready for a structured path.

## Frequently Asked Questions

### Will AI replace SOC analysts?

No. It changes the first hour of the job, and people still make the call.

### Is cybersecurity still a good career?

Yes. Teams need people who can check automated work.

### Do I need to code?

A little helps. You can start without it.

### Which skills should I learn first?

Start with networking basics and log reading.

## References

CISA. (2026). Agentic offensive frameworks advisory. https://www.cisa.gov/news-events/alerts/2026/11/30/defending
`;
const card = (ids: string[], score: number, blockers: string[] = []) => "Findings here.\n\nReady to publish: Yes\n\n```json\n" + JSON.stringify({ score: score * 10, criteria: ids.map((id) => ({ id, score, evidence: "ok", fix: score < 8 ? `Improve ${id}` : "" })), blockers, summary: "s" }) + "\n```";
const CHECK = ["voice", "persona", "seo", "aeo", "cta", "format", "depth", "originality", "experience"];
const RED = ["accuracy", "sourcing", "technical", "depth", "persona"];

function stepOf(p: string): string {
  if (p.includes("CONTENT CONTRACT (required)")) return "strategist";
  if (p.startsWith("You are the research step")) return "researcher";
  if (p.includes("LINE EDIT (required)")) return "polish";
  if (p.includes("TASK: Revise the draft")) return "revise";
  if (p.includes("TASK: Write the")) return "writer";
  if (p.includes("You are the Red Team Reviewer")) return "redteam";
  if (p.includes("final editorial reviewer")) return "checklist";
  if (p.includes("plain-language editor")) return "plainlanguage";
  if (p.includes("You are the Distributor")) return "distributor";
  if (p.includes("You are the Repurposer")) return "repurposer";
  if (p.includes("Feedback Loop agent")) return "feedback";
  return "other";
}
const DEFAULTS: Record<string, Reply> = {
  strategist: "Angle: reassure the student, then show the path.\n\n```json\n" + JSON.stringify(CONTRACT) + "\n```",
  researcher: '```json\n{"claims":[{"text":"CISA describes 14 observed intrusions that used automated tooling.","source":"S1","supports":"What Does AI Already Do in Security Work?"}],"gaps":["how many alerts are automated"],"notes":""}\n```',
  writer: () => body(), revise: () => body(),
  checklist: card(CHECK, 9), redteam: card(RED, 9),
  plainlanguage: '```json\n{"sections":[]}\n```', distributor: "| Channel | Why |\n|---|---|\n| LinkedIn | fits |", repurposer: "LinkedIn post text.",
  feedback: 'Recurring issues: none.\n\n```json\n{"rules":[]}\n```',
};
const sample: any = async (input: any, opts: any = {}) => {
  const p = typeof input === "string" ? input : input[0].content;
  const step = stepOf(p);
  calls.push(step);
  ((globalThis as any).__sent ??= []).push({ step, text: p });
  script.onCall?.(step);
  if (opts.signal?.aborted) throw Object.assign(new Error("aborted"), { name: "AbortError" });
  const f = script.fail[step];
  if (f && f.times > 0) { f.times--; throw Object.assign(new Error(f.code), { code: f.code, reason: f.reason }); }
  const r = script.reply[step] ?? DEFAULTS[step] ?? "ok";
  return { text: typeof r === "function" ? r() : r, truncated: false, modelApplied: "test" };
};
installFakeRuntime({ sample });

let db: typeof import("../supabase-shim");
let runner: typeof import("../v2/runner");
let persona = "";
const reset = () => { calls.length = 0; script.fail = {}; script.reply = {}; delete script.onCall; (globalThis as any).__sent = []; };

async function newItem(over: Record<string, unknown> = {}) {
  const { data } = await db.from("content_items").insert({ title: "Will AI Replace Cybersecurity Jobs?", content_type: "blog", subtype: "seo", product: "CEH", persona_id: persona, brief: "For students. About 400 words.", keywords: ["will ai replace cybersecurity jobs"], status: "generating", ...over }).select("*").single();
  return String(data.id);
}
const item = async (id: string) => (await db.from("content_items").select("*").eq("id", id).single()).data;
const passes = async (id: string) => (await db.from("content_passes").select("*").eq("item_id", id).order("pass_no")).data as any[];

afterEach(() => { runner.prefs.secondReader = "when-needed"; });

beforeAll(async () => {
  db = await import("../supabase-shim");
  runner = await import("../v2/runner");
  // The library in these tests holds one source on the subject. Except where a test is about the wait for
  // sources, pieces are written without it, as a person who chose "write without sources" would have them.
  runner.prefs.research = "skip";
  const ai = await import("../ai");
  ai.limits.backoffMs = 1;
  runner.timing.rateWaitMs = 5;
  const { data } = await db.from("personas").insert({ name: "Student Sam", role: "Student", summary: "Exploring a first security job.", reading_level: "beginner", goals: ["get a first job"], pain_points: ["fear of automation"] }).select("*").single();
  persona = String(data.id);
  await db.from("kb_chunks").insert({ source_type: "research", source_id: "r1", title: "Agentic offensive frameworks advisory", url: "https://www.cisa.gov/news-events/alerts/2026/11/30/defending", content: "The advisory describes 14 observed intrusions that used automated tooling and recommends human approval for high-impact actions. AI cybersecurity jobs analysts.", tags: { source: "CISA", date: "2026-11-30" }, hash: "r1" });
  (await import("../kb-local")).invalidateKb();
});

describe("a planned piece, start to finish", () => {
  test("plans, grounds, drafts, checks, reviews once and builds the distribution pack", async () => {
    reset();
    runner.prefs.secondReader = "always";
    const id = await newItem();
    const r = await runner.startRun(id);
    expect(r.state?.error ?? null).toBeNull();
    expect(r.state?.status).toBe("done");
    expect(r.state?.outcome).toBe("pass");
    // One call each. Three of the five old reviewer seats made no model call at all.
    expect([...calls].sort()).toEqual(["checklist", "distributor", "redteam", "repurposer", "researcher", "strategist", "writer"].sort());
    const it = await item(id);
    expect(it.outputs["guardian"]).toContain("automatic check");
    expect(it.outputs["plagiarism"]).toMatch(/^Risk: (Low|Medium)/);
    expect(it.outputs["checklist"]).toContain("Ready to publish: Yes");
    expect(it.outputs["researcher"]).toContain("No live web access was used");
    expect(JSON.parse(it.outputs["v2:evidence"]).claims).toHaveLength(1);
    const ps = await passes(id);
    expect(ps).toHaveLength(1);
    expect(ps[0].passed).toBe(true);
    expect(ps[0].aggregate).toBe(90);
  });

  test("a missing byline never costs a model pass; a person adds it and the reviewed pass stays valid", async () => {
    reset();
    const id = await newItem();
    const r = await runner.startRun(id);
    expect(r.state?.outcome).toBe("pass");
    expect(r.state?.note).toContain("need a person");
    let it = await item(id);
    expect(runner.gatesFor(it, "beginner").humanGates.some((g) => g.rule === "experience")).toBe(true);
    await expect(runner.applyByline(id, { author: "", reviewer: "x", date: "2026" })).rejects.toThrow();
    await runner.applyByline(id, { author: "Dana Reyes", credential: "C|EH", reviewer: "Lee Okafor", date: "December 10, 2026" });
    it = await item(id);
    expect(it.body).toContain("**By Dana Reyes, C|EH** | Reviewed by Lee Okafor | Updated: December 10, 2026");
    expect(runner.gatesFor(it, "beginner").humanGates.some((g) => g.rule === "experience")).toBe(false);
    expect((await passes(id)).at(-1).body).toBe(it.body);
  });

  test("a later review pass pays the two reviewers only, and the run meter counts real model calls", async () => {
    reset();
    runner.prefs.secondReader = "always";
    const id = await newItem();
    const first = await runner.startRun(id);
    expect(first.state?.outcome).toBe("pass");
    // Seven model calls were made; steps that needed no model call are not counted.
    expect(first.state?.calls.map((c) => c.label).sort()).toEqual([...calls].sort());
    expect(first.state?.calls.every((c) => c.inChars > 0)).toBe(true);
    reset();
    const again = await runner.startRun(id, { mode: "review" });
    expect(again.state?.outcome).toBe("pass");
    expect([...calls].sort()).toEqual(["checklist", "redteam"]);
    expect(again.state?.steps["feedback"]).toBe("skipped");
    expect((await item(id)).outputs["distributor"]).toContain("LinkedIn");
  });

  test("faults the checks can see are repaired before any reviewer is paid", async () => {
    reset();
    let drafts = 0;
    script.reply["writer"] = () => { drafts++; return body(" Analysts who use AI close cases 98 days faster and save USD 2.22 million."); };
    const id = await newItem();
    const r = await runner.startRun(id);
    expect(r.state?.outcome).toBe("pass");
    expect(calls.filter((c) => c === "revise")).toHaveLength(1);
    expect(calls.indexOf("revise")).toBeLessThan(calls.indexOf("checklist"));
    expect(calls.filter((c) => c === "checklist")).toHaveLength(1);
    expect((await item(id)).body).not.toContain("98 days");
    expect(drafts).toBe(1);
  });

  test("a low score is revised once, rescored, and the lesson step runs", async () => {
    reset();
    let n = 0;
    script.reply["checklist"] = () => card(CHECK, n++ === 0 ? 6 : 9);
    const id = await newItem();
    const r = await runner.startRun(id);
    expect(r.state?.outcome).toBe("pass");
    expect(r.state?.pass).toBe(2);
    expect(calls.filter((c) => c === "revise")).toHaveLength(1);
    expect(calls).toContain("feedback");
    expect((await passes(id)).map((p) => p.passed)).toEqual([false, true]);
  });

  test("a repair that cannot clear a fault is paid for once, not on every pass", async () => {
    reset();
    // The writer keeps an unsourced figure however often it is asked, and the reviewers stay below the mark.
    const stubborn = () => body(" Analysts who use AI close cases 98 days faster and save USD 2.22 million.");
    script.reply["writer"] = stubborn;
    script.reply["revise"] = stubborn;
    script.reply["checklist"] = card(CHECK, 6);
    script.reply["redteam"] = card(RED, 6);
    const id = await newItem();
    const r = await runner.startRun(id);
    expect(r.state?.outcome).toBe("stop");
    const sent = ((globalThis as any).__sent as { step: string; text: string }[]).filter((x) => x.step === "revise");
    const repairs = sent.filter((x) => !x.text.includes("Editorial Checklist"));
    expect(repairs).toHaveLength(1);
    expect(r.state?.fix_stuck).toContain("ungrounded-figure");
    // The fault is still on the reviser's list and still blocks approval.
    expect(sent.at(-1)!.text).toContain("MUST FIX (evidence)");
    expect(runner.publishIssues(await item(id), "beginner").some((l) => l.severity === "blocker" && /98 days|2\.22 million/.test(l.message + l.excerpt))).toBe(true);
  });

  test("off-topic assigned keywords never reach the planner or the writer", async () => {
    reset();
    const id = await newItem({ keywords: ["will ai replace cybersecurity jobs", "What Is IoT", "digital forensics salary"] });
    await runner.startRun(id);
    const sent = (globalThis as any).__sent as { step: string; text: string }[];
    const plan = sent.find((x) => x.step === "strategist")!.text;
    expect(plan).toContain("PRIMARY KEYWORD: will ai replace cybersecurity jobs");
    expect(plan).not.toContain("What Is IoT");
    expect(plan).not.toContain("digital forensics salary");
    expect(sent.find((x) => x.step === "writer")!.text).not.toContain("digital forensics salary");
    const review = sent.find((x) => x.step === "checklist")!.text;
    expect(review).toContain("THE WRITER'S REFERENCES");
    expect(review).toContain("do not raise a blocker for it");
  });

  test("a person can set a wrong style flag aside with a reason, and nothing else", async () => {
    reset();
    // The draft opens with the certification, which the opening rule flags; the repair does not change it.
    const opens = () => body().replace("No. AI takes the repetitive work", "The Certified Ethical Hacker (C|EH) program covers this. AI takes the repetitive work");
    script.reply["writer"] = opens;
    script.reply["revise"] = opens;
    const id = await newItem();
    await runner.startRun(id);
    const before = runner.gatesFor(await item(id), "beginner");
    const flag = before.fixBlockers.find((f) => f.rule === "topical-opening")!;
    expect(flag).toBeTruthy();
    await expect(runner.waiveFinding(id, flag, "ok", "Dana")).rejects.toThrow(/reason/);
    await expect(runner.waiveFinding(id, flag, "The reader asked about this program by name", "")).rejects.toThrow(/name/);
    await runner.waiveFinding(id, flag, "The reader asked about this program by name", "Dana");
    const after = runner.gatesFor(await item(id), "beginner");
    expect(after.fixBlockers.some((f) => f.rule === "topical-opening")).toBe(false);
    expect(runner.publishIssues(await item(id), "beginner").some((l) => l.rule === "topical-opening")).toBe(false);
    expect(runner.waivers((await item(id)).outputs)[0]).toMatchObject({ rule: "topical-opening", by: "Dana", reason: "The reader asked about this program by name" });
    // A human gate is not a style judgement: it cannot be set aside.
    const byline = after.humanGates.find((f) => f.rule === "experience")!;
    await expect(runner.waiveFinding(id, byline, "We never add bylines to these", "Dana")).rejects.toThrow(/cannot be set aside/);
    await runner.restoreFinding(id, runner.waivers((await item(id)).outputs)[0]!.key);
    expect(runner.gatesFor(await item(id), "beginner").fixBlockers.some((f) => f.rule === "topical-opening")).toBe(true);
  });

  test("a draft close to the mark gets located edits, not a rewrite", async () => {
    reset();
    // Pass 1 lands a little under the mark with nothing blocking; pass 2 clears it.
    let seen = 0;
    script.reply["checklist"] = () => (seen++ === 0 ? card(CHECK, 7) : card(CHECK, 9));
    script.reply["polish"] = '```json\n{"edits":[{"find":"Judgment stays with people.","replace":"Judgment stays with you."},{"find":"a sentence that is not in the draft","replace":"x"}]}\n```';
    const id = await newItem();
    const r = await runner.startRun(id);
    expect(r.state?.outcome).toBe("pass");
    expect(calls.filter((c) => c === "polish")).toHaveLength(1);
    expect(calls).not.toContain("revise");
    const ps = await passes(id);
    expect(ps).toHaveLength(2);
    expect(ps[0].aggregate).toBeGreaterThanOrEqual(75);
    expect(ps[0].aggregate).toBeLessThan(80);
    // Only the located sentence changed. Everything else is the text the reviewers already read.
    expect(ps[1].body).toBe(String(ps[0].body).replace("Judgment stays with people.", "Judgment stays with you."));
    const sent = ((globalThis as any).__sent as { step: string; text: string }[]).find((x) => x.step === "polish")!.text;
    expect(sent).toContain("Improve voice");
    expect(sent).not.toContain("CONTENT CONTRACT (binding)");
  });

  test("edits that cannot be located fall back to a normal revision", async () => {
    reset();
    let seen = 0;
    script.reply["checklist"] = () => (seen++ === 0 ? card(CHECK, 7) : card(CHECK, 9));
    script.reply["polish"] = '```json\n{"edits":[{"find":"words the draft never used anywhere","replace":"x"}]}\n```';
    const id = await newItem();
    const r = await runner.startRun(id);
    expect(r.state?.outcome).toBe("pass");
    expect(calls.indexOf("revise")).toBeGreaterThan(calls.indexOf("polish"));
    expect(calls.filter((c) => c === "polish")).toHaveLength(1);
  });

  test("a mark held down only by what a person must supply does not fail the piece", async () => {
    reset();
    // Every line is publishable except one the reviewer itself says only a person can lift.
    const withPersonOnly = (ids: string[]) => "Findings.\n\n```json\n" + JSON.stringify({ score: 78, criteria: ids.map((cid) => cid === "experience" ? { id: cid, score: 6, evidence: "Illustrations are labeled hypotheticals", fix: "Keep them labeled; a real case needs a person." } : { id: cid, score: 8, evidence: "ok", fix: "" }), blockers: [], needs_person: [], summary: "ok" }) + "\n```";
    script.reply["checklist"] = withPersonOnly(CHECK);
    script.reply["redteam"] = card(RED, 8);
    const id = await newItem();
    const r = await runner.startRun(id);
    expect(r.state?.outcome).toBe("pass");
    expect(calls).not.toContain("revise");
    expect(calls).not.toContain("polish");
    const stored = (await item(id)).scorecards.checklist.criteria.find((x: any) => x.id === "experience");
    expect(stored.score).toBe(8);
    expect(stored.evidence).toContain("Marked 6 by the reviewer");
    expect(JSON.parse((await item(id)).outputs["v2:needsPerson"])).toEqual(expect.arrayContaining([expect.stringContaining("a real case needs a person")]));
  });

  test("a reviewer asking for a byline cannot block the piece", async () => {
    reset();
    script.reply["redteam"] = card(RED, 9, ["Add a real author byline and reviewed by line."]);
    const id = await newItem();
    expect((await runner.startRun(id)).state?.outcome).toBe("pass");
  });

  test("a reviewer asking for placeholders or meta tags cannot block it; what needs a person is kept beside the piece", async () => {
    reset();
    script.reply["checklist"] = "Findings.\n\nReady to publish: Yes\n\n```json\n" + JSON.stringify({ score: 90, criteria: CHECK.map((id) => ({ id, score: 9, evidence: "ok", fix: "" })), blockers: ["Add an [EXPERT INPUT] note on cost.", "Add a meta title and description."], needs_person: ["A first-hand example of an alert the tool got wrong.", "The program page link."], summary: "s" }) + "\n```";
    const id = await newItem();
    const r = await runner.startRun(id);
    expect(r.state?.outcome).toBe("pass");
    expect(calls.filter((c) => c === "revise")).toHaveLength(0);
    const it = await item(id);
    expect(JSON.parse(it.outputs["v2:needsPerson"])).toEqual(["A first-hand example of an alert the tool got wrong.", "The program page link."]);
    expect(it.outputs["seo"]).toContain("**Meta description:**");
    expect(it.body).not.toMatch(/\[(VERIFY|EXPERT INPUT|LINK)/);
  });

  test("the reviewers are told the writer's limits, the measured counts and, on a second pass, to hold their standard", async () => {
    reset();
    let n = 0;
    script.reply["checklist"] = () => card(CHECK, n++ === 0 ? 6 : 9);
    const id = await newItem();
    const r = await runner.startRun(id);
    expect(r.state?.pass).toBe(2);
    const sent = (globalThis as any).__sent as { step: string; text: string }[];
    const first = sent.find((x) => x.step === "checklist")!.text;
    const second = sent.filter((x) => x.step === "checklist").at(-1)!.text;
    expect(first).toContain("THE WRITER'S LIMITS");
    expect(first).toContain("MEASURED BY THE APP");
    expect(first).toContain("THESE RULES REPLACE ANYTHING ABOVE");
    expect(first).not.toContain("YOUR SCORECARD FROM THE LAST PASS");
    expect(second).toContain("Hold the same standard as last time");
    const writer = sent.find((x) => x.step === "writer")!.text;
    expect(writer).not.toMatch(/Use \[AUTHOR\]|leave an "\[EXPERT INPUT/);
    expect(writer).toContain("No placeholders of any kind");
  });

  test("a third pass is allowed while the score keeps rising, and a stall stops the loop", async () => {
    reset();
    let n = 0;
    script.reply["checklist"] = () => card(CHECK, [5, 7, 9][Math.min(n++, 2)]!);
    const id = await newItem();
    const r = await runner.startRun(id);
    expect(r.state?.outcome).toBe("pass");
    expect(r.state?.pass).toBe(3);
    reset();
    script.reply["checklist"] = () => card(CHECK, 6);
    const id2 = await newItem();
    const stalled = await runner.startRun(id2);
    expect(stalled.state?.outcome).toBe("stop");
    expect(stalled.state?.pass).toBe(2);
  });
});

describe("runs that are cut off", () => {
  test("a usage limit pauses the run; resuming does not repeat finished stages", async () => {
    reset();
    script.fail["writer"] = { code: "rate_limited", reason: "usage_limit", times: 1 };
    const id = await newItem();
    const first = await runner.startRun(id);
    expect(first.state?.status).toBe("paused");
    expect(first.state?.cursor).toBe("draft");
    expect(first.state?.error).toContain("usage limit");
    expect(runner.canResume(await runner.readRun(id))).toBe(true);
    const before = calls.length;
    const second = await runner.startRun(id, { resume: true });
    expect(second.state?.status).toBe("done");
    const after = calls.slice(before);
    expect(after).not.toContain("strategist");
    expect(after).not.toContain("researcher");
    expect(after.filter((c) => c === "writer")).toHaveLength(1);
  });

  test("a brief rate limit is waited out once; a second one pauses", async () => {
    reset();
    runner.prefs.secondReader = "always";
    script.fail["redteam"] = { code: "rate_limited", times: 1 };
    const id = await newItem();
    expect((await runner.startRun(id)).state?.status).toBe("done");
    reset();
    script.fail["redteam"] = { code: "rate_limited", times: 2 };
    const id2 = await newItem();
    const r = await runner.startRun(id2);
    expect(r.state?.status).toBe("paused");
    // The reviewer that had already answered is not asked again on resume.
    const before = calls.length;
    expect((await runner.startRun(id2, { resume: true })).state?.status).toBe("done");
    expect(calls.slice(before).filter((c) => c === "checklist")).toHaveLength(0);
  });

  test("a temporary upstream fault is retried, not surfaced", async () => {
    reset();
    script.fail["strategist"] = { code: "upstream_error", times: 2 };
    const id = await newItem();
    expect((await runner.startRun(id)).state?.status).toBe("done");
    expect(calls.filter((c) => c === "strategist")).toHaveLength(3);
  });

  test("Stop halts at the current stage and Resume carries on", async () => {
    reset();
    const id = await newItem();
    script.onCall = (s) => { if (s === "writer") runner.stopRun(id); };
    const r = await runner.startRun(id);
    expect(r.state?.status).toBe("stopped");
    expect(r.state?.cursor).toBe("draft");
    reset();
    expect((await runner.startRun(id, { resume: true })).state?.status).toBe("done");
    expect(calls).not.toContain("strategist");
  });

  test("a piece running in another window cannot be started twice; a dead one is picked up", async () => {
    reset();
    const id = await newItem();
    await db.from("run_state").upsert({ item_id: id, owner: "another-window", status: "running", mode: "full", cursor: "draft", heartbeat_at: new Date().toISOString(), started_at: new Date().toISOString(), fix_tried: false, refresh_plan: false, pause_outline: false, outline_approved: false, waited: false, learned: false, outcome: "" });
    const refused = await runner.startRun(id);
    expect(refused.ok).toBe(false);
    expect(refused.reason).toContain("already running");
    expect(calls).toHaveLength(0);
    await db.from("run_state").update({ heartbeat_at: new Date(Date.now() - 10 * 60_000).toISOString() }).eq("item_id", id);
    expect(runner.isStale((await runner.readRun(id))!)).toBe(true);
    expect(await runner.resumeInterrupted()).toContain(id);
    for (let i = 0; i < 200 && (await runner.readRun(id))?.status !== "done"; i++) await new Promise((r) => setTimeout(r, 25));
    expect((await runner.readRun(id))?.status).toBe("done");
    expect(calls).toContain("writer");
  });

  test("the outline can wait for a person", async () => {
    reset();
    runner.prefs.pauseOutline = true;
    const id = await newItem();
    const r = await runner.startRun(id);
    runner.prefs.pauseOutline = false;
    expect(r.state?.status).toBe("awaiting-outline");
    expect(calls).toEqual(["strategist"]);
    expect((await runner.startRun(id, { resume: true })).state?.status).toBe("done");
    expect(calls.filter((c) => c === "strategist")).toHaveLength(1);
  });
});

describe("pieces rewritten from supplied text", () => {
  // Short sentences, so the reading-level step has nothing to rewrite.
  const w = (n: number) => Array.from({ length: n }, (_, i) => (i % 8 === 7 ? "word." : "word")).join(" ");
  const pack = (linkedin = 180) => [
    `## LinkedIn\n\nAI changes the first hour of a security job. People still make the call. ${w(linkedin - 17)}\n\nRead the full piece: [UTM]`,
    "## X\n\n**Post 1**\n\nAI sorts alerts. You decide what matters. [UTM]\n\n**Post 2**\n\nLabs build skills you can show. [UTM]",
    `## Facebook\n\n${w(100)}\n\nRead more: [UTM]`,
    "## Instagram\n\nA short caption. Link in bio: [UTM]\n\n#cybersecurity #students",
    `## Telegram\n\n${w(80)}\n\nFull guide: [UTM]`,
  ].join("\n\n");
  const SOCIAL = ["voice", "persona", "cta", "format", "depth", "originality", "accuracy", "sourcing", "experience"];
  const sent = (step: string) => ((globalThis as any).__sent as { step: string; text: string }[]).filter((x) => x.step === step);

  test("a social pack skips planning and research and has one reviewer", async () => {
    reset();
    script.reply["writer"] = pack();
    script.reply["checklist"] = card(SOCIAL, 9);
    const id = await newItem({ content_type: "amplify", subtype: "social-pack", source_material: body(), brief: "" });
    const r = await runner.startRun(id);
    expect(r.state?.error ?? null).toBeNull();
    expect(r.state?.status).toBe("done");
    expect([...new Set(calls)].sort()).toEqual(["checklist", "writer"]);
    expect((await passes(id))[0].passed).toBe(true);
    // The reviewer is given the counts, and is not asked to judge the pack as an article.
    expect(sent("checklist")[0]!.text).toMatch(/LinkedIn: 18\d words \(the format allows 150 to 220\)/);
    expect(sent("checklist")[0]!.text).not.toContain("Add an FAQ section");
    expect(runner.gatesFor(await item(id), "beginner").humanGates).toEqual([]);
  });

  test("a post over its counted limit is cut before the reviewer is paid", async () => {
    reset();
    script.reply["writer"] = pack(300);
    script.reply["revise"] = pack();
    script.reply["checklist"] = card(SOCIAL, 9);
    const id = await newItem({ content_type: "amplify", subtype: "social-pack", source_material: body(), brief: "" });
    const r = await runner.startRun(id);
    expect(r.state?.status).toBe("done");
    expect(calls).toEqual(["writer", "revise", "checklist"]);
    expect(sent("revise")[0]!.text).toMatch(/The LinkedIn post is 30\d words; the format allows 150 to 220\. Cut at least 8\d words\./);
    expect((await passes(id))[0].passed).toBe(true);
  });

  test("the line editor is told the counted limits, so a fix that adds words cannot break one", async () => {
    reset();
    script.reply["writer"] = pack();
    const near = "Findings.\n\nReady to publish: No\n\n```json\n" + JSON.stringify({ score: 78, criteria: SOCIAL.map((id, i) => ({ id, score: i < 2 ? 7 : 8, evidence: "ok", fix: i < 2 ? `Improve ${id}` : "" })), blockers: [], summary: "s" }) + "\n```";
    let reviews = 0;
    script.reply["checklist"] = () => (reviews++ ? card(SOCIAL, 9) : near);
    script.reply["polish"] = '```json\n{"edits":[{"find":"People still make the call.","replace":"People still make the final call."}]}\n```';
    const id = await newItem({ content_type: "amplify", subtype: "social-pack", source_material: body(), brief: "" });
    const r = await runner.startRun(id);
    expect(r.state?.status).toBe("done");
    expect(calls).toEqual(["writer", "checklist", "polish", "checklist", "feedback"]);
    expect(sent("polish")[0]!.text).toContain("LIMITS COUNTED BY THE APP");
    expect(sent("polish")[0]!.text).toMatch(/LinkedIn: 18\d words \(the format allows 150 to 220\)/);
    expect((await item(id)).body).toContain("People still make the final call.");
    expect((await passes(id)).map((p) => p.passed)).toEqual([false, true]);
  });
});

describe("sources for a piece", () => {
  test("a library item about something else is left out, and a link the person pasted always stays", async () => {
    reset();
    await db.from("kb_chunks").insert({ source_type: "research", source_id: "r2", title: "Cybersecurity jobs board revokes leaked licence keys", url: "https://example.org/licence-keys", content: "A jobs board for cybersecurity vendors revoked leaked licence keys after a breach.", tags: { source: "Example", date: "2026-11-02" }, hash: "r2" });
    const kb = await import("../kb-local");
    kb.invalidateKb();
    // The search finds it, because it shares the field's words with the title. Being found is not being on the subject.
    expect((await kb.searchChunks("CEH Will AI Replace Cybersecurity Jobs?", 40, ["research"])).some((h) => /licence/.test(h.title))).toBe(true);
    const id = await newItem({ brief: "For students. About 400 words. Labour figures: https://www.example.gov/workforce-report" });
    const sources = await runner.gatherSources(await item(id));
    expect(sources.some((s) => /licence/.test(s.title))).toBe(false);
    expect(sources.some((s) => /Agentic offensive frameworks/.test(s.title))).toBe(true);
    expect(sources.some((s) => s.kind === "supplied" && /workforce-report/.test(s.url))).toBe(true);
    expect(calls).toEqual([]);
  });
});

describe("research for one piece", () => {
  const sent = (step: string) => ((globalThis as any).__sent as { step: string; text: string }[]).filter((x) => x.step === step);
  const asking = async <T,>(fn: () => Promise<T>) => { runner.prefs.research = "ask"; try { return await fn(); } finally { runner.prefs.research = "skip"; } };
  const until = async (id: string, status: string) => { for (let i = 0; i < 240 && (await runner.readRun(id))?.status !== status; i++) await new Promise((r) => setTimeout(r, 25)); return (await runner.readRun(id))?.status; };
  /** What the Claude Code worker does when it finishes a request: the passages first, then the job. */
  async function workerFinishes(jobId: string, itemId: string, docs: { title: string; url: string; content: string; source: string; date?: string }[]) {
    for (const [i, d] of docs.entries()) await db.from("kb_chunks").insert({ source_type: "research", source_id: `p-${jobId}-${i}`, title: d.title, url: d.url, content: d.content, tags: { source: d.source, date: d.date ?? "", piece: itemId, job: jobId, kind: "primary" }, hash: `p-${jobId}-${i}` });
    await db.from("research_jobs").update({ status: "done", finished_at: new Date().toISOString(), result: { candidates: 5, fetched: 4, kept: docs.length, passages: docs.length * 2, blocked_hosts: ["www.example.gov"], skipped: [{ url: "https://www.example.gov/x", reason: "blocked" }] } }).eq("id", jobId);
  }

  test("a cited piece with a thin library stops before any model call and asks the person", async () => {
    reset();
    const id = await newItem();
    const r = await asking(() => runner.startRun(id));
    expect(r.state?.status).toBe("awaiting-research");
    expect(r.state?.cursor).toBe("plan");
    expect(r.state?.note).toMatch(/holds one source on this subject/);
    expect(calls).toEqual([]);
    expect(runner.canResume(r.state!)).toBe(true);
    // Nothing was filed for the worker: the person has not asked for it.
    expect(await (await import("../v2/piece-research")).pieceJobs(id)).toEqual([]);
  });

  test("choosing to write without sources carries on, and the thin sourcing is still named for the person", async () => {
    reset();
    const id = await newItem();
    await asking(() => runner.startRun(id));
    const r = await runner.startRun(id, { resume: true, skipResearch: true });
    expect(r.state?.status).toBe("done");
    expect(calls[0]).toBe("strategist");
    expect(runner.gatesFor(await item(id), "beginner").humanGates.find((g) => g.rule === "thin-sourcing")?.message).toContain("Find sources for this piece");
    // The choice belongs to this piece's run; it is not asked again on resume.
    expect((await runner.readRun(id))?.skip_research).toBe(true);
  });

  test("with the preference off, or with enough sources, nothing stops", async () => {
    reset();
    const off = await newItem();
    expect((await runner.startRun(off)).state?.status).toBe("done");
    reset();
    const linked = await newItem({ brief: "For students. About 400 words. Labour figures: https://www.example.gov/workforce-report" });
    expect((await asking(() => runner.startRun(linked))).state?.status).toBe("done");
  });

  test("a request is filed once, the run waits, and it carries on by itself when the checked passages arrive", async () => {
    reset();
    const pr = await import("../v2/piece-research");
    const id = await newItem({ title: "What Is a Ransomware Tabletop Exercise?", keywords: ["ransomware tabletop exercise"], brief: "For students. About 400 words." });
    expect((await asking(() => runner.startRun(id))).state?.note).toMatch(/holds no source on this subject/);
    const job = await pr.requestPieceResearch(await item(id), { reader: "Student Sam, Student, reading level beginner" });
    expect(job).toMatchObject({ kind: "piece", status: "queued", item_id: id, title: "What Is a Ransomware Tabletop Exercise?", content_type: "blog", max_sources: 6 });
    expect(job.keywords).toContain("ransomware tabletop exercise");
    expect((await pr.requestPieceResearch(await item(id))).id).toBe(job.id);
    expect(await pr.pieceJobs(id)).toHaveLength(1);
    // Still waiting: resuming without the sources changes nothing and costs nothing.
    const waiting = await asking(() => runner.startRun(id, { resume: true }));
    expect(waiting.state?.status).toBe("awaiting-research");
    expect(waiting.state?.note).toMatch(/^Sources requested/);
    expect(await runner.resumeResearched()).toEqual([]);
    expect(calls).toEqual([]);

    await workerFinishes(job.id, id, [
      { title: "Tabletop Exercise Packages", url: "https://www.cisa.gov/resources-tools/services/cisa-tabletop-exercise-packages", content: "CISA Tabletop Exercise Packages are a comprehensive set of resources designed to assist stakeholders in conducting their own exercises.\nEach package includes template exercise objectives, scenarios, and discussion questions.", source: "CISA", date: "2025" },
      { title: "Incident Response Recommendations and Considerations", url: "https://csrc.nist.gov/pubs/sp/800/61/r3/final", content: "Organizations should conduct exercises involving simulated incidents at least once a year.", source: "NIST" },
    ]);
    script.reply["strategist"] = "Angle.\n\n```json\n" + JSON.stringify({ ...CONTRACT, h1: "What Is a Ransomware Tabletop Exercise?", primary_keyword: "ransomware tabletop exercise" }) + "\n```";
    script.reply["researcher"] = '```json\n{"claims":[{"text":"NIST says organizations should conduct exercises involving simulated incidents at least once a year.","source":"S2","supports":"x"}],"gaps":[],"notes":""}\n```';
    expect(await runner.resumeResearched()).toEqual([id]);
    expect(["done", "failed"]).toContain(await until(id, "done"));
    const outputs = (await item(id)).outputs as Record<string, string>;
    const evidence = JSON.parse(outputs["v2:evidence"]!);
    expect(evidence.sources.slice(0, 2).map((s: any) => [s.id, s.kind, s.publisher, s.year])).toEqual([["S1", "primary", "CISA", "2025"], ["S2", "primary", "NIST", ""]]);
    expect(evidence.claims).toHaveLength(1);
    // The planner sees what each researched source states, not only its title.
    expect(sent("strategist")[0]!.text).toContain("S1 [primary] CISA (2025): Tabletop Exercise Packages. It states: CISA Tabletop Exercise Packages are a comprehensive set");
    expect(sent("strategist")[0]!.text).not.toContain("The library holds little on this subject");
    expect(outputs["researcher"]).toContain("2 researched for this piece");
    expect((await runner.readRun(id))?.status).toBe("done");
    expect(pr.describeResult((await pr.latestPieceJob(id))!)).toBe("Found 2 sources with 4 passages checked word for word against the page. 1 site could not be read because the network where the worker ran does not allow it: www.example.gov.");
    // Written from the sources it holds, so nothing new is offered; a later request that adds one is.
    expect(pr.unusedSources(await pr.pieceChunks(id), evidence)).toEqual([]);
    await db.from("kb_chunks").insert({ source_type: "research", source_id: "late", title: "Later source", url: "https://www.cisa.gov/later", content: "A later passage.", tags: { source: "CISA", piece: id, job: "later" }, hash: "late" });
    expect(pr.unusedSources(await pr.pieceChunks(id), evidence).map((c) => c.title)).toEqual(["Later source"]);
  });

  test("a request that failed, or that a worker took and never finished, leaves the choice with the person", async () => {
    reset();
    const pr = await import("../v2/piece-research");
    const id = await newItem({ title: "How Do Honeypots Detect Attackers?", keywords: ["honeypot"] });
    await asking(() => runner.startRun(id));
    const job = await pr.requestPieceResearch(await item(id));
    await db.from("research_jobs").update({ status: "failed", error: "The search step returned nothing.", finished_at: new Date().toISOString() }).eq("id", job.id);
    const r = await asking(() => runner.startRun(id, { resume: true }));
    expect(r.state?.status).toBe("awaiting-research");
    expect(r.state?.note).toBe("The research request did not finish: The search step returned nothing. Ask again, or write the piece without statistics.");
    expect(await runner.resumeResearched()).toEqual([]);
    // Asking again files a new request; the failed one stays on record.
    const again = await pr.requestPieceResearch(await item(id));
    expect(again.id).not.toBe(job.id);
    await db.from("research_jobs").update({ status: "running", started_at: new Date(Date.now() - 2 * 3600_000).toISOString() }).eq("id", again.id);
    expect(pr.jobState(await pr.latestPieceJob(id))).toBe("failed");
    expect(pr.isOpen(await pr.latestPieceJob(id))).toBe(false);
    await db.from("research_jobs").update({ started_at: new Date().toISOString() }).eq("id", again.id);
    expect(pr.jobState(await pr.latestPieceJob(id))).toBe("running");
    expect(calls).toEqual([]);
  });

  test("a finished request that found nothing does not ask twice", async () => {
    reset();
    const pr = await import("../v2/piece-research");
    const id = await newItem({ title: "How Do Canary Tokens Work?", keywords: ["canary tokens"] });
    await asking(() => runner.startRun(id));
    const job = await pr.requestPieceResearch(await item(id));
    await db.from("research_jobs").update({ status: "done", finished_at: new Date().toISOString(), result: { candidates: 3, fetched: 0, kept: 0, passages: 0, blocked_hosts: [], skipped: [] } }).eq("id", job.id);
    expect(pr.describeResult((await pr.latestPieceJob(id))!)).toMatch(/^Looked at 3 candidate pages and kept none/);
    const r = await asking(() => runner.startRun(id, { resume: true }));
    expect(r.state?.status).toBe("done");
    expect(calls[0]).toBe("strategist");
  });

  test("passages researched for one piece are that piece's sources, and a competitor's page never is", async () => {
    reset();
    const a = await newItem({ title: "What Is Zero Trust Segmentation?", keywords: ["zero trust segmentation"] });
    const b = await newItem({ title: "What Is Zero Trust Segmentation?", keywords: ["zero trust segmentation"] });
    await db.from("kb_chunks").insert([
      { source_type: "research", source_id: "za", title: "Microsegmentation guidance", url: "https://www.cisa.gov/zt/microsegmentation", content: "Microsegmentation limits lateral movement by an intruder.", tags: { source: "CISA", date: "2025", piece: a, job: "j" }, hash: "za" },
      { source_type: "research", source_id: "zc", title: "CompTIA Security+ study notes on segmentation", url: "https://www.example.com/notes", content: "Notes.", tags: { source: "Example", piece: a, job: "j" }, hash: "zc" },
    ]);
    (await import("../kb-local")).invalidateKb();
    const forA = await runner.gatherSources(await item(a));
    expect(forA.filter((s) => s.kind === "primary").map((s) => s.title)).toEqual(["Microsegmentation guidance"]);
    expect(forA.some((s) => /CompTIA/.test(s.title))).toBe(false);
    // The other piece on the same subject can still find it in the library, as an ordinary research item.
    const forB = await runner.gatherSources(await item(b));
    expect(forB.some((s) => s.kind === "primary")).toBe(false);
    expect(runner.thin(forA)).toBe(true);
  });

  test("a pack rewritten from supplied text, a review pass and a revision never wait for sources", async () => {
    reset();
    const derived = await newItem({ content_type: "amplify", subtype: "social-pack", source_material: body(), brief: "" });
    script.reply["writer"] = "## LinkedIn\n\nShort post. [UTM]";
    const r = await asking(() => runner.startRun(derived));
    expect(r.state?.status).not.toBe("awaiting-research");
    reset();
    const id = await newItem();
    await runner.startRun(id);
    reset();
    expect((await asking(() => runner.startRun(id, { mode: "review" }))).state?.status).toBe("done");
    expect(calls).not.toContain("strategist");
  });

  test("the run preferences survive a reload", async () => {
    runner.prefs.pauseOutline = true; runner.prefs.research = "skip";
    await runner.savePrefs();
    runner.prefs.pauseOutline = false; runner.prefs.research = "ask";
    expect(await runner.loadPrefs()).toEqual({ pauseOutline: true, research: "skip", secondReader: "when-needed" });
    runner.prefs.pauseOutline = false;
    await runner.savePrefs();
  });
});

describe("one strong draft, one review", () => {
  test("a clean first reading is not read a second time", async () => {
    reset();
    const id = await newItem();
    const r = await runner.startRun(id);
    expect(r.state?.outcome).toBe("pass");
    expect(calls).not.toContain("redteam");
    expect(r.state?.steps["redteam"]).toBe("skipped");
    expect((await item(id)).outputs["redteam"]).toContain("Not needed on this pass");
    expect((await passes(id))[0].scorecards["redteam"]).toBeUndefined();
  });
  test("a blocker from the first reviewer brings in the second", async () => {
    reset();
    let n = 0;
    script.reply["checklist"] = () => (n++ === 0 ? card(CHECK, 9, ["The opening claims every analyst role is safe, which the piece does not support."]) : card(CHECK, 9));
    script.reply["polish"] = '```json\n{"edits":[{"find":"Judgment stays with people.","replace":"Judgment stays with you."}]}\n```';
    const id = await newItem();
    const r = await runner.startRun(id);
    expect(calls.filter((c) => c === "redteam")).toHaveLength(1);
    expect(calls.indexOf("redteam")).toBeGreaterThan(calls.indexOf("checklist"));
    // The fix after review is a located edit, not a rewrite.
    expect(calls).toContain("polish");
    expect(calls).not.toContain("revise");
    expect(r.state?.outcome).toBe("pass");
  });
  test("a fault that sits in a sentence is edited in place before review, with the program page allowed as a link", async () => {
    reset();
    const linked = "Explore the [Certified Ethical Hacker program](https://www.eccouncil.org/train-certify/certified-ethical-hacker-ceh/) when you are ready for a structured path.";
    const bare = "Explore the Certified Ethical Hacker program when you are ready for a structured path.";
    script.reply["writer"] = () => body().replace(linked, bare);
    script.reply["polish"] = "```json\n" + JSON.stringify({ edits: [{ find: bare, replace: linked }] }) + "\n```";
    const id = await newItem();
    const r = await runner.startRun(id);
    expect(r.state?.outcome).toBe("pass");
    expect(calls.filter((c) => c === "polish")).toHaveLength(1);
    expect(calls).not.toContain("revise");
    expect((await item(id)).body).toContain(linked);
    const sent = ((globalThis as any).__sent as { step: string; text: string }[]);
    expect(sent.find((x) => x.step === "writer")!.text).toContain("CALL TO ACTION LINK");
    expect(sent.find((x) => x.step === "strategist")!.text).toContain("BENCHMARK STANDARD");
  });
});
