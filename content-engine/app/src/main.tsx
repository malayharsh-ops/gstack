// Some Claude views refuse localStorage; Lovable's theme switch reads it, so give it a working stand-in.
try { window.localStorage.getItem("probe"); } catch {
  const mem = new Map<string, string>();
  Object.defineProperty(window, "localStorage", { configurable: true, value: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, String(v)), removeItem: (k: string) => void mem.delete(k), clear: () => mem.clear(), key: (i: number) => [...mem.keys()][i] ?? null, get length() { return mem.size; } } });
}
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient } from "@tanstack/react-query";
import { RouterProvider, createHashHistory, createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { onDataChange } from "./claude/supabase-shim";
import { initDesktop } from "./claude/desktop";
import { loadPrefs, resumeInterrupted, resumeResearched, timing } from "./claude/v2/runner";
import "./styles.css";

// Same router options as src/router.tsx, with hash history: an artifact is one page, so routes live after the #.
const queryClient = new QueryClient();
const router = createRouter({
  routeTree,
  history: createHashHistory(),
  context: { queryClient },
  scrollRestoration: true,
  defaultPreloadStaleTime: 0,
});

declare module "@tanstack/react-router" {
  interface Register { router: typeof router }
}

// Lovable pages read through react-query; when the app database changes (another tab, a teammate,
// the Claude Code worker), refresh what is on screen. Debounced so bursts cause one refetch.
let pending: ReturnType<typeof setTimeout> | undefined;
onDataChange(() => { clearTimeout(pending); pending = setTimeout(() => void queryClient.invalidateQueries(), 400); });

void initDesktop();

// A run belongs to the piece, not to a page. One that was cut off by a closed tab or a reload carries on
// when the app opens: checked now, and once more after the point where a run that was live a moment ago
// counts as cut off.
const pickUp = () => void resumeInterrupted().catch(() => undefined);
pickUp();
setTimeout(pickUp, timing.staleMs + 10_000);

// A run that stopped to wait for sources carries on when the Claude Code worker has stored them, whichever
// page is open. The check reads this window's copy of the database, so it costs nothing.
void loadPrefs().catch(() => undefined);
const carryOn = () => void resumeResearched().catch(() => undefined);
carryOn();
setInterval(carryOn, 15_000);

createRoot(document.getElementById("app")!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
