// Claude app version of src/lib/gemini.server.ts. Same exports so visuals and providers code runs
// unchanged: text goes to Claude; images are drawn by Claude as on-brand SVG and rasterised to PNG
// in the page; visual review shows Claude the rendered PNG.
import { claude } from "../ai";
import { need } from "../runtime";

export const GEMINI_FLASH_MODELS = ["claude"];
export const GEMINI_PRO_MODELS = ["claude"];
export const GEMINI_TEXT_MODELS = GEMINI_FLASH_MODELS;
export const GEMINI_IMAGE_MODELS = ["claude-svg"];

export type Tier = "pro" | "flash";
export interface TextOpts { tier?: Tier; search?: boolean }

/** No key is needed: Claude runs on the signed-in account. Non-empty so "key missing" guards pass. */
export function geminiKey() { return "claude"; }

export class GeminiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function geminiText(system: string, prompt: string, opts: TextOpts = {}): Promise<string> {
  const { text } = await claude(system, prompt, { tier: opts.tier === "pro" ? "complex" : "default", search: opts.search });
  return text;
}

const b64ToBlob = (b64: string, type = "image/png") => new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type });

/** Claude looks at a rendered image and answers a text prompt about it. */
export async function geminiVision(imageB64: string, prompt: string): Promise<string> {
  const sample = await need<any>("sample");
  const limits = typeof sample.limits === "function" ? await sample.limits() : { images: false };
  if (!limits?.images) throw new GeminiError(501, "Visual review needs image access for Claude in this app. Text checks still ran.");
  const res = await sample(prompt, { modelTier: "default", images: [b64ToBlob(imageB64)], cache: false });
  if (!res.text?.trim()) throw new GeminiError(500, "Claude returned no review");
  return res.text;
}

const SVG_RULES = `You are the EC-Council infographic designer. Draw ONE finished 16:9 graphic as a single self-contained SVG.
Hard rules:
- Root element: <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" width="1600" height="900">. No <script>, no <foreignObject>, no external href, no <image>, no web fonts.
- Font stack: font-family="Poppins, Open Sans, Arial, sans-serif". Minimum text size 22px. Every word spelled exactly as given; no lorem ipsum, no invented numbers, no logos of other companies, no other training or certification company names.
- EC-Council palette: background #0B1220 or #FFFFFF, primary red #C8102E, ink #111827, slate #475569, light rule #E5E7EB. Flat shapes, generous whitespace, clear hierarchy, at most 7 labelled elements.
- Keep all text inside the canvas with 60px margins; wrap long labels with <tspan> lines.
Return only the SVG markup.`;

function extractSvg(text: string): string {
  const m = text.match(/<svg[\s\S]*<\/svg>/i);
  if (!m) throw new GeminiError(500, "Claude returned no SVG");
  return m[0].replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, "").replace(/\son\w+="[^"]*"/gi, "");
}

async function rasterise(svg: string, w = 1600, h = 900): Promise<string> {
  const url = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))}`;
  const img = new Image();
  img.decoding = "async";
  await new Promise<void>((ok, bad) => { img.onload = () => ok(); img.onerror = () => bad(new GeminiError(500, "The SVG did not render")); img.src = url; });
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#FFFFFF"; ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  return canvas.toDataURL("image/png").split(",")[1]!;
}

/** Last SVG source per generated image, so the library can offer the editable vector too. */
export const svgSource = new Map<string, string>();

/** Returns a base64 PNG, as Gemini's image models did. */
export async function geminiImage(prompt: string): Promise<string> {
  const { text } = await claude(SVG_RULES, prompt, { tier: "complex" });
  const svg = extractSvg(text);
  const png = await rasterise(svg);
  svgSource.set(png.slice(0, 64), svg);
  return png;
}
