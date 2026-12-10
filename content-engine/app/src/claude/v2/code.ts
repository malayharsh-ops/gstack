// Code in a draft is where the team found the worst errors (a cmdlet that does not exist, a script
// that checks an HTTP status and calls it an injection test). A page cannot run code, so the engine
// does three honest things: holds the amount of code to what the reader should get, runs the cheap
// static checks that are possible, and keeps every block behind a named person's sign-off.
import type { Profile } from "./profile";

export interface CodeBlock { id: string; lang: string; text: string; lines: number; first: string }
export interface CodeIssue { rule: "code-policy" | "code-syntax" | "code-claim" | "code-signoff"; severity: "blocker" | "warning"; kind: "fix" | "human"; message: string; excerpt: string }

const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16).padStart(8, "0"); };

export function codeBlocks(md: string): CodeBlock[] {
  return [...md.matchAll(/```([^\n`]*)\n([\s\S]*?)```/g)].map((m) => {
    const text = m[2]!.replace(/\s+$/, "");
    const lines = text.split("\n");
    return { id: hash(text), lang: m[1]!.trim().toLowerCase().split(/\s+/)[0] ?? "", text, lines: lines.length, first: (lines.find((l) => l.trim()) ?? "").trim().slice(0, 90) };
  });
}

function balanced(text: string): boolean {
  const stack: string[] = [];
  const pairs: Record<string, string> = { ")": "(", "]": "[", "}": "{" };
  let quote = "";
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quote) { if (ch === "\\") i++; else if (ch === quote) quote = ""; else if (ch === "\n" && quote !== "`") quote = ""; continue; }
    if (ch === '"' || ch === "'" || ch === "`") { quote = ch; continue; }
    if (ch === "#" && (i === 0 || /\s/.test(text[i - 1]!))) { while (i < text.length && text[i] !== "\n") i++; continue; }
    if ("([{".includes(ch)) stack.push(ch);
    else if (pairs[ch]) { if (stack.pop() !== pairs[ch]) return false; }
  }
  return stack.length === 0;
}

export function checkCode(md: string, p: Profile, signedOff: string[] = []): CodeIssue[] {
  const out: CodeIssue[] = [];
  const blocks = codeBlocks(md);
  if (blocks.length > p.code.blocks) out.push({ rule: "code-policy", severity: "blocker", kind: "fix", message: p.code.blocks === 0 ? `This reader and format take no code; the draft has ${blocks.length} code block${blocks.length > 1 ? "s" : ""}. Replace each with a plain-language explanation.` : `At most ${p.code.blocks} code block${p.code.blocks > 1 ? "s" : ""} for this reader; the draft has ${blocks.length}. Keep the most useful and explain the rest in prose.`, excerpt: blocks[p.code.blocks]?.first ?? "" });
  for (const b of blocks) {
    if (p.code.blocks && b.lines > p.code.lines) out.push({ rule: "code-policy", severity: "warning", kind: "fix", message: `Code block of ${b.lines} lines; keep each to ${p.code.lines} or fewer for this reader.`, excerpt: b.first });
    if (!b.lang && p.code.blocks) out.push({ rule: "code-syntax", severity: "warning", kind: "fix", message: "Name the language on the code fence (for example ```bash or ```powershell).", excerpt: b.first });
    if (b.lang === "json") { try { JSON.parse(b.text); } catch { out.push({ rule: "code-syntax", severity: "blocker", kind: "fix", message: "This JSON block does not parse.", excerpt: b.first }); } }
    else if (["python", "py", "javascript", "js", "powershell", "ps1", "go", "java", "c", "cpp"].includes(b.lang) && !balanced(b.text)) out.push({ rule: "code-syntax", severity: "blocker", kind: "fix", message: "Brackets or quotes do not balance in this code block.", excerpt: b.first });
    if (["yaml", "yml"].includes(b.lang) && /logsource\s*:|detection\s*:/.test(b.text) && !(/^title\s*:/m.test(b.text) && /logsource\s*:/.test(b.text) && /detection\s*:/.test(b.text) && /condition\s*:/.test(b.text))) out.push({ rule: "code-syntax", severity: "blocker", kind: "fix", message: "This detection rule is missing a required key (title, logsource, detection, condition).", excerpt: b.first });
    if (/\brm\s+-rf\s+\/(?:\s|$)|\bmkfs\b|\bdd\s+if=.*\bof=\/dev\/[sh]d/.test(b.text)) out.push({ rule: "code-claim", severity: "blocker", kind: "fix", message: "Destructive command in an example; remove it.", excerpt: b.first });
  }
  if (/\b(human[- ]validated|production[- ]ready|execution[- ]ready|tested and verified|verified script)\b/i.test(md) && blocks.length) out.push({ rule: "code-claim", severity: "blocker", kind: "fix", message: "The draft calls its code validated or tested. Nothing here has been run; remove the claim.", excerpt: md.match(/[^.\n]*\b(human[- ]validated|production[- ]ready|execution[- ]ready|tested and verified|verified script)\b[^.\n]*/i)?.[0]?.trim().slice(0, 160) ?? "" });
  const open = blocks.filter((b) => !signedOff.includes(b.id));
  if (open.length) out.push({ rule: "code-signoff", severity: "blocker", kind: "human", message: `${open.length} code block${open.length > 1 ? "s" : ""} not yet confirmed by a subject-matter expert who ran ${open.length > 1 ? "them" : "it"}.`, excerpt: open[0]!.first });
  return out;
}
