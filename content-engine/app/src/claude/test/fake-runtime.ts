// In-memory stand-in for the Claude app runtime (db, assets), for unit tests of the shims.
type Doc = Record<string, any>;
export function installFakeRuntime(extra: Record<string, unknown> = {}) {
  const store = new Map<string, Map<string, Doc>>();
  const subs = new Map<string, Set<(snap: any) => void>>();
  const col = (name: string) => { if (!store.has(name)) store.set(name, new Map()); return store.get(name)!; };
  const emit = (name: string, changes: { type: string; id: string; data?: Doc }[]) =>
    subs.get(name)?.forEach((cb) => cb({ metadata: { fromCache: false }, docChanges: () => changes.map((c) => ({ type: c.type, doc: { id: c.id, data: () => structuredClone(c.data) } })) }));
  const db = {
    collection: (name: string) => ({
      doc: (id: string) => ({
        set: async (data: Doc) => { const existed = col(name).has(id); col(name).set(id, structuredClone(data)); emit(name, [{ type: existed ? "modified" : "added", id, data }]); },
        get: async () => ({ exists: col(name).has(id), data: () => structuredClone(col(name).get(id)) }),
        delete: async () => { if (col(name).delete(id)) emit(name, [{ type: "removed", id }]); },
      }),
      onSnapshot: (cb: (snap: any) => void) => {
        if (!subs.has(name)) subs.set(name, new Set());
        subs.get(name)!.add(cb);
        queueMicrotask(() => cb({ metadata: { fromCache: false }, docChanges: () => [...col(name)].map(([id, data]) => ({ type: "added", doc: { id, data: () => structuredClone(data) } })) }));
        return () => subs.get(name)!.delete(cb);
      },
    }),
  };
  let n = 0;
  const assets = { upload: async (_b: Blob) => { n++; return { id: `asset${n}`, url: `/_blob/asset${n}` }; } };
  const caps: Record<string, unknown> = { db, assets, ...extra };
  (window as any).claude = { use: async (name: string) => caps[name] ?? null };
  return { store, col };
}
