// The editor's side of the article page: a verdict in one tap, a tag on a selected passage in one tap,
// and edits read without any form. See feedback.ts for what each becomes.
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { assetClassOf } from "@/data/rubrics";
import { from } from "../supabase-shim";
import { REASONS, TAGS, VERDICTS, calibration, editRows, saveRows, tagRow, verdictRow, verdictRows, type Verdict } from "./feedback";

export function EditorVerdict({ itemId, item, busy }: { itemId: string; item: Record<string, any>; busy: boolean }) {
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [reasons, setReasons] = useState<string[]>([]);
  const [editor, setEditor] = useState("Editor");
  const [saving, setSaving] = useState(false);
  const picked = useRef("");
  const ac = assetClassOf(item["content_type"], item["subtype"]);
  const passNo = Number(item["pass_no"] ?? 0);
  const { data: pass = null } = useQuery({ queryKey: ["latest-pass", itemId, passNo], enabled: passNo > 0, queryFn: async () => (await from("content_passes").select("*").eq("item_id", itemId).eq("pass_no", passNo).maybeSingle()).data as { body: string; aggregate: number } | null });
  const { data: all = [], refetch } = useQuery({ queryKey: ["editor-verdicts"], queryFn: verdictRows });
  const mine = all.filter((r) => r.item_id === itemId && r.pass_no === passNo).at(-1);

  // The selection is remembered as it is made, because tapping a tag clears it in some browsers.
  useEffect(() => {
    const on = () => { const t = String(window.getSelection?.() ?? "").trim(); if (t) picked.current = t; };
    document.addEventListener("selectionchange", on);
    return () => document.removeEventListener("selectionchange", on);
  }, []);

  // Edits made by a person after review are read here, once for each saved text, with no form to fill in.
  const body = String(item["body"] ?? "");
  const seen = useRef("");
  useEffect(() => {
    if (busy || !pass?.body || !body || body === pass.body || seen.current === body) return;
    const t = setTimeout(() => {
      seen.current = body;
      void (async () => {
        const { data } = await from("user_feedback").select("note").eq("item_id", itemId).eq("pass_no", passNo).eq("criterion_id", "editor-edit").limit(200);
        const known = new Set(((data ?? []) as { note: string }[]).map((r) => r.note));
        const rows = editRows({ itemId, passNo, assetClass: ac, before: pass.body, after: body, editor }).filter((r) => !known.has(r.note!));
        if (rows.length) { await saveRows(rows); toast.message(`Learned from ${rows.length} edit${rows.length > 1 ? "s" : ""} you made.`); }
      })().catch(() => undefined);
    }, 1500);
    return () => clearTimeout(t);
  }, [body, pass?.body, busy]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!passNo || !body) return null;
  async function send(v: Verdict, why: string[]) {
    setSaving(true);
    try { await saveRows([verdictRow({ itemId, passNo, assetClass: ac, verdict: v, reasons: why, score: pass ? Math.round(pass.aggregate) : null, editor })]); setVerdict(null); setReasons([]); await refetch(); toast.success(v === "publish" ? "Verdict recorded." : "Verdict recorded. Revise with my feedback applies it."); }
    catch (e) { toast.error((e as Error).message); }
    finally { setSaving(false); }
  }
  async function tag(t: string) {
    const row = tagRow({ itemId, passNo, assetClass: ac, tag: t, selection: picked.current, editor });
    if (!row) return void toast.info("Select the passage in the draft first, then tap a tag.");
    try { await saveRows([row]); picked.current = ""; window.getSelection?.()?.removeAllRanges(); toast.success(`Tagged "${t}". It goes into the next revision and the lessons.`); }
    catch (e) { toast.error((e as Error).message); }
  }
  const chip = "rounded-full border border-border px-2.5 py-1 text-xs hover:bg-muted";

  return (
    <div data-editor-verdict className="space-y-2 rounded-md border border-border bg-background p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">Your verdict on pass {passNo}</span>
        {mine && <span className="text-xs text-muted-foreground">Recorded: {VERDICTS.find((v) => v.id === mine.editor_verdict)?.label}. Tap again to change it.</span>}
        <input aria-label="Editor name" value={editor} onChange={(e) => setEditor(e.target.value)} className="ml-auto w-32 rounded border border-border bg-transparent px-2 py-1 text-xs" />
      </div>
      <div className="flex flex-wrap gap-2">
        {VERDICTS.map((v) => (
          <Button key={v.id} size="sm" variant={verdict === v.id ? "default" : "outline"} disabled={saving || busy} title={v.hint} onClick={() => (v.id === "publish" ? void send(v.id, []) : setVerdict(verdict === v.id ? null : v.id))}>{v.label}</Button>
        ))}
      </div>
      {verdict && (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">Why? Tap any that apply, then save. Skipping is fine.</p>
          <div className="flex flex-wrap gap-1.5">
            {REASONS.map((r) => <button key={r} type="button" className={cn(chip, reasons.includes(r) && "border-primary bg-primary/10")} onClick={() => setReasons(reasons.includes(r) ? reasons.filter((x) => x !== r) : [...reasons, r])}>{r}</button>)}
          </div>
          <Button size="sm" disabled={saving} onClick={() => void send(verdict, reasons)}>Save verdict</Button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-1.5 border-t border-border pt-2">
        <span className="text-xs text-muted-foreground">Select a passage in the draft, then tag it:</span>
        {TAGS.map((t) => <button key={t} type="button" className={chip} onMouseDown={(e) => e.preventDefault()} onClick={() => void tag(t)}>{t}</button>)}
      </div>
      <p className="text-[11px] text-muted-foreground">{calibration(all).line} Edits you save to the draft are read by the app; there is nothing to fill in.</p>
    </div>
  );
}
