// Voice variety signal. This is NOT an AI detector and promises nothing about detector scores: it
// measures the mechanical habits the team's reviewers called out (even rhythm, stock transitions,
// list-like paragraphs) so the reviser gets concrete things to change.
export interface VoiceReport { score: number; words: number; sentenceCv: number; shortShare: number; findings: string[] }

const STOCK = ["moreover", "furthermore", "additionally", "in conclusion", "in summary", "overall", "ultimately", "it is worth noting", "when it comes to", "plays a crucial role", "plays a vital role", "a wide range of", "not only", "in the realm of", "at its core", "that said", "in essence", "as a result", "on the other hand", "serves as a", "stands as a", "is a testament", "underscores", "leverage", "landscape", "robust", "seamless", "crucial", "pivotal", "key takeaway"];
const prose = (md: string) => md.replace(/```[\s\S]*?```/g, " ").replace(/^#{1,6}.*$/gm, " ").replace(/^\|.*$/gm, " ").replace(/^##\s+(references|sources)[\s\S]*/im, " ").replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[*_`>]/g, "");
const cv = (xs: number[]) => { if (xs.length < 2) return 0; const m = xs.reduce((a, b) => a + b, 0) / xs.length; return m ? Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length) / m : 0; };

export function voiceReport(md: string): VoiceReport {
  const text = prose(md);
  const words = (text.match(/[A-Za-z][A-Za-z'-]*/g) ?? []).length;
  const sentences = text.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter((s) => /[a-z]/i.test(s) && (s.split(/\s+/).length >= 2 || /[.!?]$/.test(s)) && !/^[-*\d]/.test(s));
  const lens = sentences.map((s) => s.split(/\s+/).length);
  const sentenceCv = +cv(lens).toFixed(2);
  const shortShare = lens.length ? +(lens.filter((n) => n <= 8).length / lens.length).toFixed(2) : 0;
  const findings: string[] = [];
  if (words < 250) return { score: 100, words, sentenceCv, shortShare, findings };
  let score = 100;
  if (sentenceCv < 0.42) { score -= 22; findings.push(`Sentence rhythm is even (variation ${sentenceCv}; lively prose runs above 0.5). Mix in short sentences of eight words or fewer and let a few run long.`); }
  if (shortShare < 0.08) { score -= 10; findings.push(`Only ${Math.round(shortShare * 100)}% of sentences are short. Add some. They carry emphasis.`); }
  const lower = text.toLowerCase();
  const stock = STOCK.map((p) => [p, lower.split(p).length - 1] as const).filter(([, n]) => n > 0);
  const per1k = (stock.reduce((n, [, c]) => n + c, 0) / words) * 1000;
  if (per1k > 6) { score -= Math.min(24, Math.round((per1k - 6) * 3)); findings.push(`Stock transitions and filler (${per1k.toFixed(1)} per 1,000 words): ${stock.sort((a, b) => b[1] - a[1]).slice(0, 6).map(([p, n]) => `"${p}" ×${n}`).join(", ")}. Cut them or say the specific thing.`); }
  const triples = (text.match(/\b[\w-]+, [\w-]+(?: [\w-]+)?,? and [\w-]+/g) ?? []).length;
  if ((triples / words) * 1000 > 7) { score -= 10; findings.push(`Lists of three appear ${triples} times; that cadence reads as machine-written. Use one item, or two, when that is all the point needs.`); }
  const paras = text.split(/\n\s*\n/).map((p) => p.trim().split(/\s+/).length).filter((n) => n >= 12);
  if (paras.length >= 6 && cv(paras) < 0.3) { score -= 10; findings.push("Paragraphs are all about the same length. Vary them: a one-line paragraph after a long one changes the pace."); }
  const dashes = (md.match(/[—–]/g) ?? []).length;
  if (dashes > Math.max(2, words / 400)) { score -= 8; findings.push(`${dashes} long dashes. Replace most with commas or periods.`); }
  const boldLead = (md.match(/^\s*(?:[-*]|\d+\.)\s+\*\*[^*]+:?\*\*:?\s/gm) ?? []).length;
  if (boldLead > 8) { score -= 8; findings.push(`${boldLead} bullets open with a bold label and a colon. Turn some into plain sentences.`); }
  const you = (lower.match(/\byou(r|'re|'ll)?\b/g) ?? []).length;
  if ((you / words) * 1000 < 3) { score -= 8; findings.push("The piece rarely addresses the reader directly. Speak to \"you\" where it gives advice."); }
  return { score: Math.max(0, score), words, sentenceCv, shortShare, findings };
}
