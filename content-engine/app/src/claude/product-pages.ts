// The page each program's call to action links to. Every address here was read from the website's own
// sitemap (content-engine/config/product-pages.json, written by scripts/site-pages.ts); the test holds
// this list to that file, so an address is never guessed.
const T = "https://www.eccouncil.org/train-certify/";
const A = "https://www.eccouncil.org/ai-courses/";
export const PRODUCT_PAGES: Record<string, string> = {
  Essentials: `${T}essentials/`,
  CCT: `${T}certified-cybersecurity-technician-certification/`,
  CEH: `${T}certified-ethical-hacker-ceh/`,
  "CEH-AI": `${T}certified-ethical-hacker-ceh/`,
  CPENT: `${T}certified-penetration-testing-professional-cpent/`,
  WAHS: `${T}certified-web-application-security-tester-wahs/`,
  CND: `${T}certified-network-security-course/`,
  CSA: `${T}certified-soc-analyst-csa/`,
  CTIA: `${T}certified-threat-intelligence-analyst-ctia/`,
  ECIH: `${T}ec-council-certified-incident-handler-ecih/`,
  CHFI: `${T}computer-hacking-forensic-investigator-chfi/`,
  CCSE: `${T}certified-cloud-security-engineer-course/`,
  ECDE: `${T}certified-devsecops-engineer-ecde/`,
  BCC: `${T}blockchain/`,
  CCISO: `${T}certified-chief-information-security-officer-cciso/`,
  "AI Programs": A,
  AIE: `${A}artificial-intelligence-essentials-aie/`,
  CAIPM: `${A}certified-ai-program-manager-caipm/`,
  COASP: `${A}certified-offensive-ai-security-professional-coasp/`,
  CRAGE: `${A}certified-responsible-ai-governance-ethics-crage/`,
  "EC-Council (brand)": T,
};
export const productPage = (code: string): string => PRODUCT_PAGES[code] ?? "";
const KNOWN = new Set(Object.values(PRODUCT_PAGES).map((u) => u.replace(/\/$/, "")));
/** True for a link to one of the program pages above, with or without the closing slash. */
export const isProductPage = (url: string) => KNOWN.has(url.replace(/[?#].*$/, "").replace(/\/$/, ""));
