// What a person sees of a run on the article page: where it stands, how to stop or resume it, what the
// automatic checks found, and the few things only a person can supply (a real byline, a named expert's
// sign-off on code, sources the library does not hold).
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { CheckCircle2, CircleAlert, Loader2, PauseCircle, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { codeBlocks } from "./code";
import type { Contract } from "./contract";
import type { Evidence } from "./evidence";
import { planKeywords } from "./keywords";
import { canWaive, findingKey, type Finding } from "./gates";
import { applyByline, canResume, gatesFor, isRunningHere, isStale, prefs, readRun, restoreFinding, signedOff, signOffCode, startRun, stopRun, STAGE_LABEL, waiveFinding, waivers, type Cursor, type RunState, type StartOpts } from "./runner";

/** The restructured run loop drives the article page. */
export const ENGINE_V2 = true;

type Shown = "running" | "done" | "error" | "idle";
const parse = <T,>(s: string | undefined): T | null => { try { return s ? (JSON.parse(s) as T) : null; } catch { return null; } };

export function useEngine(itemId: string) {
  const { data: state = null, refetch } = useQuery({ queryKey: ["run-state", itemId], queryFn: () => readRun(itemId), refetchInterval: (q) => ((q.state.data as RunState | null | undefined)?.status === "running" ? 5000 : false) });
  const active = !!state && state.status === "running" && (isRunningHere(itemId) || !isStale(state));
  const steps: Record<string, Shown> = {};
  if (state && (active || state.status !== "done")) for (const [k, v] of Object.entries(state.steps ?? {})) steps[k] = v === "skipped" ? "idle" : v;
  async function start(opts: StartOpts = {}) {
    const r = await startRun(itemId, opts);
    if (!r.ok && r.reason) toast.info(r.reason);
    else if (r.state?.status === "failed" || r.state?.status === "paused") toast.error(r.state.error ?? "The run stopped.");
    else if (r.state?.status === "done") (r.state.outcome === "pass" ? toast.success : toast.warning)(r.state.note || "Run finished.");
    await refetch();
    return r;
  }
  return { state, active, steps, start, stop: () => stopRun(itemId), refetch };
}
export type Engine = ReturnType<typeof useEngine>;

const ORDER: Cursor[] = ["plan", "research", "draft", "precheck", "review", "revise", "post"];
const today = () => new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });

export function RunPanel({ itemId, item, persona, engine, onChange }: { itemId: string; item: Record<string, any>; persona: { reading_level?: unknown } | null | undefined; engine: Engine; onChange: () => void }) {
  const s = engine.state;
  const outputs = (item["outputs"] ?? {}) as Record<string, string>;
  const report = useMemo(() => (item["body"] ? gatesFor(item, persona?.reading_level) : null), [item["body"], item["outputs"], persona?.reading_level]);
  const contract = parse<Contract>(outputs["v2:contract"]);
  const evidence = parse<Evidence>(outputs["v2:evidence"]);
  const blocks = useMemo(() => (item["body"] ? codeBlocks(item["body"]) : []), [item["body"]]);
  const signed = new Set(signedOff(outputs));
  const [byline, setByline] = useState({ author: "", credential: "", reviewer: "", date: today() });
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [signer, setSigner] = useState("");
  const [aside, setAside] = useState<{ finding: Finding; reason: string; by: string } | null>(null);
  const [pause, setPause] = useState(prefs.pauseOutline);
  const [working, setWorking] = useState(false);
  if (!s && !item["body"]) return null;

  const human = (report?.humanGates ?? []).filter((g, i, a) => a.findIndex((x) => x.rule === g.rule && (g.rule !== "own-link" || x.excerpt === g.excerpt)) === i);
  const needsByline = human.some((g) => g.rule === "experience");
  const needsSources = human.some((g) => g.rule === "references");
  const ownLinks = human.filter((g) => g.rule === "own-link");
  const ctaLink = human.find((g) => g.rule === "cta-link");
  const lifts = parse<string[]>(outputs["v2:needsPerson"]) ?? [];
  const keywords = planKeywords(item);
  const setAsideLog = waivers(outputs).filter((w) => (report?.waived ?? []).some((f) => findingKey(f) === w.key));
  const unsigned = blocks.filter((b) => !signed.has(b.id));
  const resumable = canResume(s);
  const cut = !!s && isStale(s);
  const act = async (fn: () => Promise<unknown>, done: string) => { setWorking(true); try { await fn(); toast.success(done); onChange(); } catch (e) { toast.error((e as Error).message); } finally { setWorking(false); } };
  const resume = () => void engine.start({ resume: true }).then(onChange);
  const tokens = s ? { calls: s.calls?.length ?? 0, input: Math.round((s.calls ?? []).reduce((n, c) => n + c.inChars, 0) / 4), output: Math.round((s.calls ?? []).reduce((n, c) => n + c.outChars, 0) / 4) } : null;
  const at = s ? ORDER.indexOf(s.cursor) : -1;

  return (
    <section className="mt-4 space-y-3 rounded-lg border border-border bg-card p-4 text-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="font-display font-semibold">Engine run</span>
        {engine.active && <span className="flex items-center gap-1 text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" />{STAGE_LABEL[s!.cursor]}{s!.pass ? `, after pass ${s!.pass}` : ""}</span>}
        {engine.active && (isRunningHere(itemId)
          ? <Button size="sm" variant="outline" onClick={() => engine.stop()}>Stop</Button>
          : <span className="text-xs text-muted-foreground">Running in another window. After a reload it carries on by itself within about a minute.</span>)}
        {!engine.active && resumable && <span className="flex items-center gap-1 text-warning"><PauseCircle className="h-3.5 w-3.5" />{cut ? `Cut off during ${STAGE_LABEL[s!.cursor].toLowerCase()}. Nothing is lost.` : s!.status === "awaiting-outline" ? "Waiting for you: the outline is ready." : s!.status === "stopped" ? "Stopped." : "Paused."}</span>}
        {!engine.active && resumable && <Button size="sm" disabled={working} onClick={resume}>{s!.status === "awaiting-outline" ? "Approve outline and continue" : "Resume"}</Button>}
        {!engine.active && s?.status === "done" && <span className="flex items-center gap-1 text-success"><CheckCircle2 className="h-3.5 w-3.5" />Finished</span>}
        <label className="ml-auto flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground"><input type="checkbox" checked={pause} onChange={(e) => { prefs.pauseOutline = e.target.checked; setPause(e.target.checked); }} />Pause for my approval of the outline</label>
      </div>

      {s && at >= 0 && (engine.active || resumable) && (
        <div className="flex flex-wrap gap-1.5">
          {ORDER.filter((c) => c !== "revise" || s.cursor === "revise").map((c) => { const i = ORDER.indexOf(c); return <span key={c} className={cn("rounded-full border px-2 py-0.5 text-[11px]", i < at ? "border-success/40 text-success" : i === at ? "border-primary text-foreground" : "border-border text-muted-foreground")}>{STAGE_LABEL[c]}</span>; })}
        </div>
      )}
      {s?.note && <p className="font-mono text-xs text-muted-foreground">{s.note}</p>}
      {s?.error && !engine.active && <p className="flex items-start gap-1.5 text-xs text-destructive"><CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />{s.error}</p>}
      {(s?.warnings ?? []).map((w) => <p key={w} className="text-xs text-muted-foreground">Note: {w}</p>)}

      {report && (
        <details className="rounded border border-border px-3 py-2">
          <summary className="cursor-pointer text-xs">
            Automatic checks: <b className={report.fixBlockers.length ? "text-destructive" : "text-success"}>{report.fixBlockers.length} to fix</b>, {report.warnings.length} suggestions, attribution risk {report.risk.toLowerCase()}, voice variety {report.voice.score}/100
          </summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-xs">
            {report.fixBlockers.map((f, i) => (
              <li key={`b${i}`} className="text-destructive">
                {f.message}{f.excerpt ? ` ("${f.excerpt}")` : ""}
                {canWaive(f) && <button type="button" className="ml-2 text-muted-foreground underline" onClick={() => setAside({ finding: f, reason: "", by: "" })}>Not a real issue here?</button>}
              </li>
            ))}
            {report.warnings.slice(0, 12).map((f, i) => <li key={`w${i}`} className="text-muted-foreground">{f.message}</li>)}
          </ul>
          {aside && (
            <div className="mt-2 space-y-2 rounded border border-border p-2">
              <p className="text-xs">Set this check aside for this piece: <span className="text-muted-foreground">{aside.finding.message}</span></p>
              <div className="flex flex-wrap gap-2">
                <Input className="min-w-0 flex-1 basis-56" placeholder="Why it does not apply here" value={aside.reason} onChange={(e) => setAside({ ...aside, reason: e.target.value })} />
                <Input className="max-w-[11rem]" placeholder="Your name" value={aside.by} onChange={(e) => setAside({ ...aside, by: e.target.value })} />
                <Button size="sm" variant="secondary" disabled={working || !aside.by.trim() || aside.reason.trim().split(/\s+/).length < 3} onClick={() => act(async () => { await waiveFinding(itemId, aside.finding, aside.reason, aside.by); setAside(null); }, "Set aside, with your reason on record.")}>Set aside</Button>
                <Button size="sm" variant="ghost" onClick={() => setAside(null)}>Cancel</Button>
              </div>
              <p className="text-[11px] text-muted-foreground">Your name and reason stay with the piece, and you can undo it at any time. A finding that changes, such as a new word count or an edited line, is raised again. Competitor names, placeholders, sources and code checks can never be set aside.</p>
            </div>
          )}
          {setAsideLog.length > 0 && (
            <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
              {setAsideLog.map((w) => <li key={w.key}>Set aside by {w.by}: {w.reason} <span className="opacity-70">({w.message})</span> <button type="button" className="underline" onClick={() => act(() => restoreFinding(itemId, w.key), "Check restored.")}>Undo</button></li>)}
            </ul>
          )}
          <p className="mt-2 text-[11px] text-muted-foreground">Voice variety measures rhythm, stock phrases and direct address. It is a writing signal, not an AI detector, and no setting here can promise a detector score. A person's own examples and edits change that more than any rewrite.</p>
        </details>
      )}

      {(needsByline || unsigned.length > 0 || needsSources || ownLinks.length > 0 || !!ctaLink || (evidence?.gaps?.length ?? 0) > 0) && (
        <div className="space-y-3 rounded border border-warning/40 bg-warning/5 px-3 py-3">
          <div className="flex items-center gap-1.5 font-medium"><UserRound className="h-4 w-4" />Needs a person before publishing</div>
          <p className="text-xs text-muted-foreground">These never trigger another rewrite. The engine does not invent an author, a reviewer, a test result or a source.</p>

          {needsByline && (
            <div className="space-y-2">
              <div className="text-xs font-medium">Author, reviewer and date</div>
              <div className="grid gap-2 sm:grid-cols-4">
                <Input placeholder="Author name" value={byline.author} onChange={(e) => setByline({ ...byline, author: e.target.value })} />
                <Input placeholder="Credential (optional)" value={byline.credential} onChange={(e) => setByline({ ...byline, credential: e.target.value })} />
                <Input placeholder="Reviewed by" value={byline.reviewer} onChange={(e) => setByline({ ...byline, reviewer: e.target.value })} />
                <Input placeholder="Updated" value={byline.date} onChange={(e) => setByline({ ...byline, date: e.target.value })} />
              </div>
              <Button size="sm" variant="secondary" disabled={working || !byline.author.trim() || !byline.reviewer.trim()} onClick={() => act(() => applyByline(itemId, byline), "Byline added under the headline.")}>Add byline</Button>
            </div>
          )}

          {unsigned.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-medium">Code checked by an expert ({unsigned.length} of {blocks.length} block{blocks.length > 1 ? "s" : ""} waiting)</div>
              <ul className="space-y-1">
                {blocks.map((b) => (
                  <li key={b.id} className="flex items-start gap-2 text-xs">
                    <input type="checkbox" className="mt-0.5" checked={signed.has(b.id) || !!checked[b.id]} disabled={signed.has(b.id)} onChange={(e) => setChecked({ ...checked, [b.id]: e.target.checked })} />
                    <span className="min-w-0"><span className="text-muted-foreground">{b.lang || "no language"} · {b.lines} line{b.lines > 1 ? "s" : ""}</span> <code className="break-all">{b.first.slice(0, 90)}</code></span>
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap gap-2">
                <Input className="max-w-xs" placeholder="Checked by (name)" value={signer} onChange={(e) => setSigner(e.target.value)} />
                <Button size="sm" variant="secondary" disabled={working || !signer.trim() || !blocks.some((b) => checked[b.id])} onClick={() => act(() => signOffCode(itemId, [...signed, ...blocks.filter((b) => checked[b.id]).map((b) => b.id)], signer), "Sign-off recorded.")}>Record sign-off</Button>
              </div>
              <p className="text-[11px] text-muted-foreground">Tick a block only after running it. Editing a block clears its sign-off.</p>
            </div>
          )}

          {(needsSources || (evidence?.gaps?.length ?? 0) > 0) && (
            <div className="space-y-1.5">
              <div className="text-xs font-medium">{needsSources ? "No citable source in the library for this topic" : "Facts the outline wanted that no source states"}</div>
              {(evidence?.gaps ?? []).length > 0 && <ul className="list-disc pl-5 text-xs text-muted-foreground">{evidence!.gaps.map((g) => <li key={g}>{g}</li>)}</ul>}
              <p className="text-[11px] text-muted-foreground">They were left out of the draft. To add them, paste source links into the brief's source material, or queue a research scan, then run again.</p>
              <Button size="sm" variant="secondary" disabled={working} onClick={() => act(async () => { const { runResearch } = await import("../server/research.server"); await runResearch(); }, "Research scan queued. Claude Code adds the findings to the library.")}>Queue a research scan</Button>
            </div>
          )}

          {ownLinks.length > 0 && (
            <div className="space-y-1">
              <div className="text-xs font-medium">EC-Council links to confirm</div>
              <ul className="list-disc pl-5 text-xs text-muted-foreground">{ownLinks.map((g) => <li key={g.excerpt} className="break-all">{g.excerpt}</li>)}</ul>
            </div>
          )}

          {ctaLink && (
            <div className="space-y-1">
              <div className="text-xs font-medium">Link for the call to action</div>
              <p className="text-[11px] text-muted-foreground">{ctaLink.message} Use Edit on the draft, then run a review pass.</p>
            </div>
          )}
        </div>
      )}

      {lifts.length > 0 && (
        <details className="rounded border border-border px-3 py-2">
          <summary className="cursor-pointer text-xs">Where a person would lift this piece ({lifts.length}). Optional; it never blocks.</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-muted-foreground">{lifts.map((x) => <li key={x}>{x}</li>)}</ul>
          <p className="mt-2 text-[11px] text-muted-foreground">The reviewers listed these instead of asking the writer to make them up. Add what you have as a note under Passes and feedback, then use Revise with my feedback.</p>
        </details>
      )}

      {contract && (
        <details className="rounded border border-border px-3 py-2">
          <summary className="cursor-pointer text-xs">Outline the draft is held to: {contract.sections.length} sections, {contract.faq.length} FAQ questions, search intent "{contract.intent}"</summary>
          <div className="mt-2 space-y-1.5 text-xs">
            <p><b>{contract.h1}</b></p>
            <p className="text-muted-foreground">{contract.direct_answer}</p>
            <ol className="list-decimal space-y-0.5 pl-5">{contract.sections.map((x) => <li key={x.h2}>{x.h2} <span className="text-muted-foreground">: {x.proves}</span></li>)}</ol>
            <p className="text-muted-foreground">Primary keyword: {contract.primary_keyword || "none"}{keywords.primary ? "" : " (chosen from the title, because no assigned keyword matched it)"}</p>
            {contract.certification.length > 0 && <p className="text-muted-foreground">Certification woven into: {contract.certification.map((x) => x.section).join("; ")}</p>}
            {evidence && <p className="text-muted-foreground">Evidence: {evidence.sources.length} sources, {evidence.claims.length} grounded claims.</p>}
          </div>
        </details>
      )}

      {keywords.dropped.length > 0 && (
        <p className="text-[11px] text-muted-foreground">Left out {keywords.dropped.length} assigned keyword{keywords.dropped.length > 1 ? "s" : ""} that {keywords.dropped.length > 1 ? "do" : "does"} not match this title, so nothing is forced into the text: {keywords.dropped.join(", ")}. To keep one, name it in the brief.</p>
      )}

      {tokens && tokens.calls > 0 && <p className="text-[11px] text-muted-foreground">This run: {tokens.calls} model calls{tokens.input ? `, about ${tokens.input.toLocaleString("en-US")} tokens in and ${tokens.output.toLocaleString("en-US")} out (estimated from text length, on your Claude plan)` : ""}.</p>}
    </section>
  );
}
