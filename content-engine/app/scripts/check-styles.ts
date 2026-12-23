// Fails the build when the stylesheet is missing the utility classes the pages use.
// The Lovable sources are git-ignored in this public repo, and Tailwind skips git-ignored files unless a
// source rule names them. When a rule misses a folder the app still builds and still opens, with spacing,
// widths and text sizes quietly gone. That happened once to every page under src/routes; this is the tripwire.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const walk = (dir: string): string[] => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? walk(p) : /\.tsx$/.test(f) ? [p] : []; });
const cssDir = join(root, "dist-claude", "assets");
const css = readdirSync(cssDir).filter((f) => f.endsWith(".css")).map((f) => readFileSync(join(cssDir, f), "utf8")).join("\n");
const escape = (c: string) => c.replace(/[^a-zA-Z0-9_-]/g, (ch) => `\\${ch}`);

const missing = new Map<string, string[]>();
for (const file of ["src/routes", "src/components", "src/claude"].flatMap((d) => walk(join(root, d)))) {
  const classes = new Set((readFileSync(file, "utf8").match(/className="[^"]*"/g) ?? []).flatMap((m) => m.slice(11, -1).split(/\s+/)).filter(Boolean));
  for (const c of classes) if (!css.includes(`.${escape(c)}`)) missing.set(c, [...(missing.get(c) ?? []), file.slice(root.length + 1)]);
}

// A handful of names are hooks for scripts or third-party styles, not utilities; a scan gap shows up as dozens.
const LIMIT = 8;
if (missing.size > LIMIT) {
  console.error(`The stylesheet is missing ${missing.size} classes the pages use. A source rule in the styles patch (src/claude/patches.ts) is skipping a folder:`);
  for (const [c, files] of [...missing].slice(0, 40)) console.error(`  ${c}  (${[...new Set(files)].slice(0, 2).join(", ")})`);
  process.exit(1);
}
console.log(`Styles check: ${missing.size ? `${missing.size} class name(s) without a rule (${[...missing.keys()].join(", ")}), within the allowance of ${LIMIT}` : "every class the pages use has a rule"}.`);
