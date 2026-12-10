import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient } from "@tanstack/react-query";
import { RouterProvider, createHashHistory, createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { onDataChange } from "./claude/supabase-shim";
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

createRoot(document.getElementById("app")!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
