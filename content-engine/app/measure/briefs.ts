// Measurement briefs: one per asset type, written the way the team briefs the app. The blog topic is
// the one the team reviewed by hand ("Will AI Replace Cybersecurity Jobs?", student persona).
export interface Brief { key: string; type: string; subtype: string; title: string; product: string; persona: string; brief: string; extra?: string[]; source?: "month" | "blog" }
export const BRIEFS: Brief[] = [
  { key: "blog", type: "blog", subtype: "seo", title: "Will AI Replace Cybersecurity Jobs?", product: "CEH", persona: "Student Sam",
    brief: "For students and career starters who worry that AI will take entry-level security jobs. Explain which tasks AI automates, which skills stay in demand, and what to learn next. Reassuring, evidence-led, no hype. 1,500 to 1,800 words. Weave in the C|EH skills naturally in the body, not only at the end." },
  { key: "newsletter", type: "cyber-brief", subtype: "monthly", title: "Cyber Brief: December 2026 edition", product: "EC-Council (brand)", persona: "SOC Analyst Sofia",
    brief: "Monthly Cyber Brief for December 2026. Lead with AI security and agentic AI risk. Use only the inputs supplied.", source: "month" },
  { key: "postlaunch", type: "amplify", subtype: "social-pack", title: "Will AI Replace Cybersecurity Jobs? Social post pack", product: "CEH", persona: "Student Sam",
    brief: "Social post pack for the published blog. One post per channel, each with one clear takeaway and the blog link placeholder the team fills in.", source: "blog" },
  { key: "resource", type: "resource", subtype: "guide", title: "Ransomware Incident Response Playbook: A Step-by-Step Guide and Template", product: "ECIH", persona: "SOC Analyst Sofia",
    brief: "Practitioner guide for Tier 1 and Tier 2 analysts: detection and triage, containment, eradication, recovery, and lessons learned, with a reusable playbook template and a short evidence checklist." },
  { key: "adg", type: "adg", subtype: "explainer", title: "What Is the ADG AI Governance Framework? Adopt, Defend, Govern Explained", product: "ADG", persona: "CISO Charles",
    brief: "Explainer for security leaders: what ADG is, the three pillars, the governance surfaces, the minimum controls, the autonomy tiers and how it maps to the standards leaders already report against. End with how to start." },
];
