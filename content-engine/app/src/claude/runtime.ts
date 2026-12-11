// Access to the Claude app runtime (window.claude.use). Every capability may be missing in a given view,
// so each getter resolves null and callers degrade instead of throwing at import time.
type Use = <T = unknown>(name: string) => Promise<T | null>;
declare global {
  interface Window { claude?: { use: Use } }
}

const memo = new Map<string, Promise<unknown>>();

/** Resolves a capability namespace, or null when this view cannot run it. Waits up to `ms` for the runtime. */
export function capability<T = any>(name: string, ms = 20000): Promise<T | null> {
  if (!memo.has(name)) {
    memo.set(name, (async () => {
      const start = Date.now();
      while (!window.claude?.use) {
        if (Date.now() - start > ms) return null;
        await new Promise((r) => setTimeout(r, 100));
      }
      try { return await window.claude.use(name); } catch { return null; }
    })());
  }
  return memo.get(name) as Promise<T | null>;
}

export class NotAvailable extends Error {
  constructor(what: string) { super(`${what} is not available in this view. Open the app from claude.ai while signed in.`); }
}

export async function need<T = any>(name: string): Promise<T> {
  const c = await capability<T>(name);
  if (!c) throw new NotAvailable(name === "sample" ? "Claude" : name);
  return c;
}
