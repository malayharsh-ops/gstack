#!/usr/bin/env bun
// Builds the JSON-LD graph for a finished piece: Article or Report, author and reviewer Person
// with credentials, FAQPage from visible FAQ text only, BreadcrumbList, ImageObject per
// infographic, and SoftwareSourceCode for the companion repo.
import { brand, formatFor } from "./lib/config";
import { findSection, parse, paragraphs, words } from "./lib/markdown";
import { imageObjects, type InfographicSpec } from "./infographic";

export interface PersonInfo { name: string; jobTitle?: string; credentials?: string[]; sameAs?: string[]; url?: string }
export interface JsonLdInput {
  markdown: string;
  format: string;
  url: string;
  description: string;
  keywords: string[];
  author: PersonInfo | null;
  reviewer?: PersonInfo | null;
  datePublished: string;
  dateModified: string;
  infographics?: InfographicSpec[];
  imageBaseUrl?: string;
  repo?: { url: string; name: string; description: string; language: string } | null;
  breadcrumbs?: { name: string; url: string }[];
}

const person = (p: PersonInfo) => ({
  "@type": "Person", name: p.name, ...(p.jobTitle ? { jobTitle: p.jobTitle } : {}), ...(p.url ? { url: p.url } : {}),
  ...(p.sameAs?.length ? { sameAs: p.sameAs } : {}),
  ...(p.credentials?.length ? { hasCredential: p.credentials.map((c) => ({ "@type": "EducationalOccupationalCredential", name: c })) } : {}),
});

export function faqPairs(md: string): { q: string; a: string }[] {
  const doc = parse(md);
  const faq = findSection(doc, /^(frequently asked questions|faqs?)\b/i);
  if (!faq) return [];
  const parts = faq.body.split(/\n###\s+/).slice(faq.body.startsWith("### ") ? 0 : 1);
  return parts.map((p) => {
    const [q, ...rest] = p.replace(/^###\s+/, "").split("\n");
    return { q: q.trim(), a: paragraphs(rest.join("\n")).join(" ").replace(/\s+/g, " ").trim() };
  }).filter((x) => x.q && x.a);
}

export function buildJsonLd(i: JsonLdInput) {
  const b = brand();
  const fmt = formatFor(i.format);
  const doc = parse(i.markdown);
  const org = { "@type": "Organization", "@id": `${b.organization.url}#org`, name: b.organization.name, url: b.organization.url, logo: { "@type": "ImageObject", url: b.organization.logo } };
  const imgs = i.infographics?.length ? imageObjects(i.infographics, i.imageBaseUrl ?? `${i.url.replace(/\/$/, "")}/infographics`, b.organization.name) : [];
  const graph: Record<string, unknown>[] = [org];
  const main: Record<string, unknown> = {
    "@type": fmt.schema.includes("Report") ? "Report" : "Article",
    "@id": `${i.url}#article`, headline: (doc.h1 ?? "").slice(0, 110), description: i.description, inLanguage: b.locale,
    mainEntityOfPage: i.url, datePublished: i.datePublished, dateModified: i.dateModified, keywords: i.keywords.join(", "),
    wordCount: words(doc.prose).length, publisher: { "@id": `${b.organization.url}#org` },
    author: i.author ? person(i.author) : { "@id": `${b.organization.url}#org` },
    ...(i.reviewer ? { reviewedBy: person(i.reviewer) } : {}),
    ...(imgs.length ? { image: imgs } : {}),
  };
  if (i.repo && fmt.schema.includes("SoftwareSourceCode")) {
    const code = { "@type": "SoftwareSourceCode", "@id": `${i.repo.url}#code`, name: i.repo.name, description: i.repo.description, codeRepository: i.repo.url, programmingLanguage: i.repo.language, license: "https://opensource.org/licenses/MIT", author: { "@id": `${b.organization.url}#org` } };
    graph.push(code);
    main.hasPart = { "@id": `${i.repo.url}#code` };
  }
  graph.push(main);
  const faqs = faqPairs(i.markdown);
  if (faqs.length && fmt.schema.includes("FAQPage")) {
    graph.push({ "@type": "FAQPage", "@id": `${i.url}#faq`, mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) });
  }
  if (i.breadcrumbs?.length) {
    graph.push({ "@type": "BreadcrumbList", itemListElement: i.breadcrumbs.map((c, n) => ({ "@type": "ListItem", position: n + 1, name: c.name, item: c.url })) });
  }
  return { "@context": "https://schema.org", "@graph": graph };
}

if (import.meta.main) {
  const { readFileSync, existsSync } = await import("node:fs");
  const a = process.argv.slice(2);
  const opt = (k: string) => { const i = a.indexOf(`--${k}`); return i >= 0 ? a[i + 1] : undefined; };
  const json = (k: string) => { const p = opt(k); return p && existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : null; };
  if (!a[0]) { console.error("Usage: bun scripts/jsonld.ts article.md --format blog:seo --url URL [--meta metadata.json] [--author a.json] [--reviewer r.json] [--infographics plan.json] [--repo repo.json] [--keywords 'a,b'] [--date YYYY-MM-DD]"); process.exit(1); }
  const meta = json("meta") ?? {};
  const repo = json("repo");
  const date = opt("date") ?? new Date().toISOString().slice(0, 10);
  console.log(JSON.stringify(buildJsonLd({
    markdown: readFileSync(a[0], "utf8"), format: opt("format") ?? "blog:seo", url: opt("url") ?? "https://example.org/", description: meta.meta_description ?? "",
    keywords: (opt("keywords") ?? "").split(",").map((s) => s.trim()).filter(Boolean), author: json("author"), reviewer: json("reviewer"),
    datePublished: date, dateModified: date, infographics: json("infographics")?.infographics ?? [],
    repo: repo ? { url: `https://github.com/{{ORG}}/${repo.name}`, name: repo.name, description: repo.description, language: repo.language } : null,
  }), null, 2));
}
