import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ERROR_WORKFLOW_ID, FILES, render } from "../scripts/n8n-build";

const dir = join(import.meta.dir, "..", "n8n", "workflows");
const all = Object.entries(FILES).map(([file, make]) => ({ file, wf: make(), text: readFileSync(join(dir, file), "utf8") }));

describe("the n8n workflows", () => {
  test("the files a person imports are what the description builds", () => {
    for (const w of all) expect(w.text).toBe(render(w.wf));
  });
  test("every link joins two nodes that exist, and names and ids are not repeated", () => {
    for (const { wf } of all) {
      const names = wf.nodes.map((n) => n.name);
      expect(new Set(names).size).toBe(names.length);
      expect(new Set(wf.nodes.map((n) => n.id)).size).toBe(names.length);
      for (const [from, c] of Object.entries(wf.connections)) {
        expect(names).toContain(from);
        for (const out of c.main) for (const l of out) expect(names).toContain(l.node);
      }
    }
  });
  test("every expression names only nodes of its own workflow", () => {
    for (const { wf } of all) {
      const names = new Set(wf.nodes.map((n) => n.name));
      for (const m of JSON.stringify(wf.nodes).matchAll(/\$\('([^']+)'\)/g)) expect(names.has(m[1]!)).toBe(true);
    }
  });
  test("no file holds a key: calls to the service and every webhook use a named n8n credential", () => {
    for (const { wf, text } of all) {
      expect(text).not.toMatch(/Bearer\s+[A-Za-z0-9]|sk-or-|sk-ant-|api[_-]?key"\s*:/i);
      for (const n of wf.nodes) {
        if (n.type.endsWith(".webhook")) expect(n.credentials?.["httpHeaderAuth"]?.name).toBe("Content Engine webhook key");
        if (n.type.endsWith(".httpRequest") && String(n.parameters["url"]).includes("service_url")) expect(n.credentials?.["httpHeaderAuth"]?.name).toBe("Content Engine service token");
        if (n.type.endsWith(".httpRequest") && String(n.parameters["url"]).includes("notify_url")) expect(n.credentials).toBeUndefined();
      }
    }
  });
  test("the three working workflows report their failures to the fourth", () => {
    for (const { wf } of all) expect(wf.settings["errorWorkflow"]).toBe(wf.id === ERROR_WORKFLOW_ID ? undefined : ERROR_WORKFLOW_ID);
  });
  test("the pipeline checks the spending limit before every next stage, and ends early runs as failures", () => {
    const wf = all[0]!.wf;
    const to = (from: string, out: number) => wf.connections[from]!.main[out]!.map((l) => l.node);
    expect(to("Over the limits?", 0)).toEqual(["Problem"]);
    expect(to("Stage failed?", 0)).toEqual(["Problem"]);
    expect(to("Wait", 0)).toEqual(["Read the run"]);
    expect(to("Send the problem", 0)).toEqual(["Stop"]);
    // The only ways to the next stage pass the limit check first.
    const into = Object.entries(wf.connections).filter(([, c]) => c.main.some((o) => o.some((l) => l.node === "Next stage"))).map(([n]) => n);
    expect(into.sort()).toEqual(["Approved?", "Brief needs a person?"]);
  });
});
