// Type-checks the Claude-side code. The Lovable sources it imports are used verbatim and are typed against
// Supabase's generated types, which this app replaces, so their errors are not this repo's to fix: only
// errors in files this repo owns are reported and fail the check.
import { spawnSync } from "node:child_process";

const OWNED = /^(src\/claude\/|src\/main\.tsx|measure\/|scripts\/)/;
const run = spawnSync("npx", ["tsc", "--noEmit", "-p", "tsconfig.claude.json", "--pretty", "false"], { encoding: "utf8" });
const mine = `${run.stdout}${run.stderr}`.split("\n").filter((line) => OWNED.test(line) && line.includes("error TS"));
if (mine.length) { console.error(mine.join("\n")); console.error(`\n${mine.length} type error${mine.length > 1 ? "s" : ""} in the Claude-side code.`); process.exit(1); }
console.log("Claude-side code type-checks clean.");
