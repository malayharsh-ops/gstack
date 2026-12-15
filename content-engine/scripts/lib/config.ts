import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const load = (f: string) => JSON.parse(readFileSync(join(ROOT, "config", f), "utf8"));

export interface FormatSpec {
  label: string;
  words: [number, number];
  faq: [number, number];
  question_h2s_min: number;
  citations_min: number;
  takeaways: [number, number];
  toc: boolean;
  comparison_table: boolean;
  infographics_max: number;
  repo: "none" | "optional" | "recommended" | "required";
  schema: string[];
  information_gain_min: number;
  required_sections: string[];
  notes: string;
}
export interface Criterion { id: string; label: string; weight: number; owner: string; description: string }
export interface Rubric {
  version: number;
  threshold: number;
  max_passes: number;
  plateau_gain: number;
  criteria: Criterion[];
  caps: { check: string; criterion: string; max: number }[];
  asset_weights: Record<string, Record<string, number>>;
}

export const brand = () => load("brand.json");
export const rubric = (): Rubric => load("rubric.json");
export const formats = (): Record<string, FormatSpec> => {
  const all = load("formats.json");
  delete all._precedence;
  return all;
};
export const sources = () => load("sources.json");

export function rubricFor(asset: string): Rubric {
  const r = rubric();
  const w = r.asset_weights[asset] ?? {};
  return { ...r, criteria: r.criteria.map((c) => ({ ...c, weight: w[c.id] ?? c.weight })).filter((c) => c.weight > 0) };
}

export function formatFor(asset: string): FormatSpec {
  const f = formats()[asset];
  if (!f) throw new Error(`Unknown asset format "${asset}". Known: ${Object.keys(formats()).join(", ")}`);
  return f;
}
