import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./config";

export const STYLE_GUIDE = readFileSync(join(ROOT, "skills", "thought-leadership-writing", "references", "style-guide.md"), "utf8");
