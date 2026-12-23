// Builds the Lovable app as a Claude artifact app: same pages and components, with the
// server-only pieces (Supabase, TanStack Start server functions, Gemini, embeddings) swapped
// for Claude runtime shims. Lovable sources stay verbatim under src/; swaps happen here.
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import path from "node:path";
import { applyPatches, importEnabled, patchedFiles } from "./src/claude/patches";

const src = path.resolve(__dirname, "src");
const claude = path.resolve(src, "claude");

// Server modules that talk to Gemini, pgvector or the open web: replaced by Claude versions.
const SWAP: Record<string, string> = {
  [path.join(src, "lib/ai.server")]: path.join(claude, "server/ai.server.ts"),
  [path.join(src, "lib/providers.server")]: path.join(claude, "server/providers.server.ts"),
  [path.join(src, "lib/gemini.server")]: path.join(claude, "server/gemini.server.ts"),
  [path.join(src, "lib/research.server")]: path.join(claude, "server/research.server.ts"),
  [path.join(src, "lib/lovable-error-reporting")]: path.join(claude, "server/error-reporting.ts"),
};

// Route files that are not pages of this app. Server-only routes (MCP endpoint, public job API, OAuth
// metadata) have no place in a browser app. The import from the earlier app is a page only when the build
// asks for it with CE_LOVABLE_IMPORT=1; left out, nothing in the app can reach that connector.
const NOT_PAGES = ["mcp\\.ts", "api", "\\[\\.well-known\\]", "README\\.md", ...(importEnabled() ? [] : ["import\\.tsx"])];

function swapServerModules(): Plugin {
  return {
    name: "claude-swap-server-modules",
    enforce: "pre",
    resolveId(id, importer) {
      if (!importer || !id.startsWith(".")) return null;
      const abs = path.resolve(path.dirname(importer), id).replace(/\.(ts|tsx)$/, "");
      return SWAP[abs] ?? null;
    },
  };
}

// Lovable files are used verbatim; the few changes the Claude app needs are listed in
// src/claude/patches.ts and applied here, each required to match exactly once.
function lovablePatches(): Plugin {
  return {
    name: "claude-lovable-patches",
    enforce: "pre",
    transform(code, id) {
      const file = id.split("?")[0]!;
      if (!patchedFiles().some((f) => file.endsWith(f))) return null;
      return applyPatches(file, code);
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [
    lovablePatches(),
    tanstackRouter({
      target: "react",
      routesDirectory: "./src/routes",
      generatedRouteTree: "./src/routeTree.gen.ts",
      routeFileIgnorePattern: `^(${NOT_PAGES.join("|")})$`,
      // One module per route file, so the build-time patches see whole files.
      autoCodeSplitting: false,
    }),
    swapServerModules(),
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: [
      { find: "@tanstack/react-start/server", replacement: path.join(claude, "react-start-shim.ts") },
      { find: "@tanstack/react-start", replacement: path.join(claude, "react-start-shim.ts") },
      { find: /^@\/integrations\/supabase\/client(\.server)?$/, replacement: path.join(claude, "supabase-shim.ts") },
      { find: /^@\/integrations\/supabase\/auth-middleware$/, replacement: path.join(claude, "react-start-shim.ts") },
      { find: "@", replacement: src },
    ],
  },
  build: { outDir: "dist-claude", emptyOutDir: true, chunkSizeWarningLimit: 4000, sourcemap: false },
});
