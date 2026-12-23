// Lovable public API (management surface only): list workspaces and projects, publish the editorial app.
// Building the app (sending change requests, reading files or the database) goes through the Lovable MCP
// tools in Claude Code, not this API. Reference: https://api.lovable.dev/v1/docs
//
//   LOVABLE_API_KEY=lov_... bun scripts/lovable.ts workspaces
//   bun scripts/lovable.ts projects [--workspace <id>]
//   bun scripts/lovable.ts publish <projectId> [--no-wait]
//
// The key is bound to one workspace. Store it as an environment secret, never in this repo or in chat.
const BASE_URL = "https://api.lovable.dev";
const VERSION = "2026-09-11"; // pins the stable contract so upgrades are opt-in

export class LovableError extends Error {
  constructor(public status: number, public type: string, detail: string, public requestId: string) {
    super(`Lovable API ${status} ${type}: ${detail} (${requestId})`);
  }
}

function headers(): Record<string, string> {
  const key = process.env.LOVABLE_API_KEY;
  if (!key) throw new Error("LOVABLE_API_KEY is not set. Create a key under Lovable workspace settings and store it as a secret.");
  return { "Lovable-API-Key": key, "Lovable-Version": VERSION };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** One request. 429 waits Retry-After and retries (max 3); 402 (plan) and 403 (scope) never retry. */
export async function lovable<T>(path: string, init: RequestInit = {}, attempt = 0): Promise<T> {
  const res = await fetch(BASE_URL + path, { ...init, headers: { ...headers(), ...(init.headers as Record<string, string> | undefined) } });
  if (res.status === 429 && attempt < 3) {
    await sleep(Number(res.headers.get("Retry-After") ?? "5") * 1000);
    return lovable<T>(path, init, attempt + 1);
  }
  if (!res.ok) {
    const e = (await res.json().catch(() => ({}))) as { type?: string; detail?: string; title?: string; request_id?: string };
    throw new LovableError(res.status, e.type ?? "", e.detail ?? e.title ?? res.statusText, e.request_id ?? "no request id");
  }
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
}

interface Page<T> { data: T[]; pagination: { has_more: boolean; next_cursor?: string } }

/** Follows next_cursor until has_more is false. */
export async function listAll<T>(path: string): Promise<T[]> {
  const out: T[] = [];
  let cursor: string | undefined;
  do {
    const sep = path.includes("?") ? "&" : "?";
    const page = await lovable<Page<T>>(`${path}${sep}limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
    out.push(...page.data);
    cursor = page.pagination.has_more ? page.pagination.next_cursor : undefined;
  } while (cursor);
  return out;
}

export async function publish(projectId: string, wait = true): Promise<{ status: string; url?: string; id: string }> {
  const { id } = await lovable<{ id: string }>(`/v1/projects/${projectId}/publish`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
  if (!wait) return { id, status: "running" };
  for (let i = 0; i < 120; i++) { // up to 10 minutes
    await sleep(5000);
    const d = await lovable<{ status: string; url?: string }>(`/v1/projects/${projectId}/publish/${id}`);
    if (d.status !== "running") return { id, ...d };
  }
  return { id, status: "timeout" };
}

if (import.meta.main) {
  const [cmd, ...rest] = process.argv.slice(2);
  const opt = (k: string) => { const i = rest.indexOf(`--${k}`); return i >= 0 ? rest[i + 1] : undefined; };
  const run = async () => {
    if (cmd === "workspaces") console.table(await listAll<{ id: string; name: string }>("/v1/workspaces"));
    else if (cmd === "projects") {
      const ws = opt("workspace") ?? (await listAll<{ id: string }>("/v1/workspaces"))[0]?.id;
      console.table((await listAll<{ id: string; name: string }>(`/v1/projects?workspace_id=${ws}`)).map((p) => ({ id: p.id, name: p.name })));
    } else if (cmd === "publish" && rest[0]) console.log(await publish(rest[0], !rest.includes("--no-wait")));
    else console.log("usage: bun scripts/lovable.ts workspaces | projects [--workspace id] | publish <projectId> [--no-wait]");
  };
  run().catch((e) => { console.error(e.message); process.exit(1); });
}
