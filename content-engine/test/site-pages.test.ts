import { describe, expect, test } from "bun:test";
import { kindOf, parseSitemap } from "../scripts/site-pages";

const S = "https://www.eccouncil.org/";
const html = `<a href="${S}train-certify/menu-item/">Menu</a><h1>Sitemap</h1>
<a href="${S}train-certify/">Train &amp; Certify</a>
<a href="${S}train-certify/certified-soc-analyst-csa/">Certified SOC Analyst CSA</a>
<a href="${S}train-certify/certified-soc-analyst-csa/">duplicate</a>
<a href="${S}train-certify/certified-soc-analyst-csa-north-america/">CSA &#8211; North America</a>
<a href="${S}train-certify/pen-testing/">Pen Testing</a>
<a href="${S}ai-courses/crage-paid-marketing/">Paid</a>
<a href="${S}legal/privacy/">Privacy</a>
<a href="https://example.com/train-certify/x/">Elsewhere</a>`;

describe("site pages", () => {
  const pages = parseSitemap(html);
  test("keeps only product sections found after the Sitemap heading, once each", () => {
    expect(pages.map((p) => p.url)).toEqual([
      S + "train-certify/", S + "train-certify/certified-soc-analyst-csa/",
      S + "train-certify/certified-soc-analyst-csa-north-america/", S + "train-certify/pen-testing/", S + "ai-courses/crage-paid-marketing/",
    ]);
  });
  test("names each kind of page", () => {
    expect(pages.map((p) => p.kind)).toEqual(["hub", "program", "regional", "hub", "campaign"]);
    expect(kindOf("train-certify", "ceh-assessment")).toBe("assessment");
    expect(kindOf("train-certify", "cnd-single-live-course")).toBe("single-course");
  });
  test("decodes titles", () => {
    expect(pages[0].title).toBe("Train & Certify");
    expect(pages[2].title).toBe("CSA - North America");
  });
});
