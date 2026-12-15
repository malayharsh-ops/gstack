// "Run research scan" on the Knowledge Base page. A page cannot fetch other sites, so the click files a scan
// request (server/research.server.ts) and, where this view can, asks Claude Code to start it in the same
// click. The person is then told what happened: nothing has been scanned yet, so no count is shown.
import { askClaude, canAskClaude } from "./v2/ask-claude";
import { WORKER_PHRASE } from "./v2/piece-research";

export const SCAN_ASK = `Research scan requested from the Content Engine app. Please ${WORKER_PHRASE}: run the research scan.`;
export interface Asked { sent: boolean; reason?: string | undefined }

/** Asks Claude Code to start the scan. Call only from the person's click, with the control they clicked. */
export async function askForScan(el: Element | null | undefined): Promise<Asked> {
  try {
    if (!el || !(await canAskClaude())) return { sent: false };
    return await askClaude(el, SCAN_ASK);
  } catch {
    return { sent: false };
  }
}

/** The sentence shown after the click. */
export function scanMessage(r: { queued?: boolean; scanned?: number; research?: number; archive?: number }, asked: Asked): string {
  if (!r.queued) return `Scanned ${r.scanned ?? 0} items: added ${r.research ?? 0} research briefs and ${r.archive ?? 0} EC-Council articles.`;
  return asked.sent
    ? "Research scan requested, and Claude has been asked to start it. New briefs show here when it finishes."
    : `Research scan requested. It runs with the next scheduled scan. To start it now, say this in Claude Code: ${WORKER_PHRASE}`;
}
