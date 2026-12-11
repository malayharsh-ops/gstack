// One click instead of a trip to Claude Code. The article page can post a comment on this app and send it
// to Claude, which wakes the Claude Code session that published the app; that session runs the worker.
// The platform asks the person's consent the first time and shows every comment in its own panel. Where
// this view cannot do it (no session to wake, not an editor, capability not granted), the page shows the
// sentence to say in Claude Code instead. Nothing here runs on load: both calls start from a click.
import { capability } from "../runtime";
import { from } from "../supabase-shim";

interface SendResult { threadId: string; commentId: string }
interface Comments {
  canSendToClaude?: () => Promise<string>;
  anchorFor?: (el: Element) => Promise<unknown>;
  sendToClaude?: (target: { anchor: unknown; text: string } | { threadId: string; text: string }) => Promise<SendResult>;
}
const THREAD_ID = "claude_thread";
const codeOf = (e: unknown) => String((e as { code?: string } | null)?.code ?? "");
const REASONS: Record<string, string> = {
  consent_required: "This page is not allowed to comment as you yet, so nothing was sent.",
  forbidden: "This view cannot send a comment to Claude.",
  claude_unavailable: "No Claude session could take the request just now, so nothing was sent.",
  rate_limited: "Too many requests just now, so nothing was sent.",
};

/** True when a click here can reach a Claude session. A cheap check, made again each time the control is shown. */
export async function canAskClaude(): Promise<boolean> {
  const c = await capability<Comments>("comments", 8000);
  if (!c?.sendToClaude || !c.canSendToClaude) return false;
  try { return (await c.canSendToClaude()) === "available"; } catch { return false; }
}

/** Sends one request to Claude as a comment on this app. Call only from the person's click. */
export async function askClaude(el: Element, text: string): Promise<{ sent: boolean; reason?: string }> {
  const c = await capability<Comments>("comments", 8000);
  if (!c?.sendToClaude || !c.anchorFor) return { sent: false, reason: "This view cannot send a comment to Claude." };
  const message = text.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, " ").slice(0, 1500);
  const { data } = await from("app_prefs").select("*").eq("id", THREAD_ID).maybeSingle();
  const known = typeof data?.thread_id === "string" ? (data.thread_id as string) : "";
  try {
    // Requests share one thread, so the app does not grow a thread for every piece.
    let sent: SendResult | null = null;
    if (known) {
      try { sent = await c.sendToClaude({ threadId: known, text: message }); } catch (e) {
        const code = codeOf(e);
        // A thread that is gone gets a new one now. A thread that may be full gets a new one at the next click:
        // a refused write is no proof that nothing was posted, so it is not sent twice from one click.
        if (code === "upstream_error") await from("app_prefs").upsert({ id: THREAD_ID, thread_id: "" });
        if (code !== "not_found" && code !== "invalid") throw e;
      }
    }
    if (!sent) sent = await c.sendToClaude({ anchor: await c.anchorFor(el), text: message });
    if (sent.threadId && sent.threadId !== known) await from("app_prefs").upsert({ id: THREAD_ID, thread_id: sent.threadId });
    return { sent: true };
  } catch (e) {
    return { sent: false, reason: REASONS[codeOf(e)] ?? "The request could not be sent to Claude." };
  }
}
