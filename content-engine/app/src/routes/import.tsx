// Claude app only: brings what only the Lovable app's database holds into this app. Optional: a new app
// already opens with its personas, approved rules and knowledge library.
import { createFileRoute } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { PageHeader, Page } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { IMPORT_TABLES, importFromLovable, type ImportProgress, type ImportReport } from "@/claude/lovable-import";

export const Route = createFileRoute("/import")({
  head: () => ({ meta: [{ title: "Import from Lovable | EC-Council Content Engine" }] }),
  component: ImportPage,
});

function ImportPage() {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<Record<string, ImportProgress>>({});
  const [report, setReport] = useState<ImportReport | null>(null);

  async function run() {
    setBusy(true); setReport(null); setProgress({});
    try {
      const r = await importFromLovable((p) => setProgress((s) => ({ ...s, [p.table]: p })));
      setReport(r);
      await qc.invalidateQueries();
      const total = Object.values(r.tables).reduce((n, t) => n + t.imported, 0);
      const here = Object.values(r.tables).reduce((n, t) => n + t.here, 0);
      const kept = here ? ` ${here} were already here and stay as they are.` : "";
      r.errors.length ? toast.warning(`Imported ${total} rows with ${r.errors.length} problems. See the list below.`) : toast.success(`Imported ${total} rows from Lovable.${kept}`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally { setBusy(false); }
  }

  return (
    <>
      <PageHeader
        eyebrow="Migration"
        title="Import from Lovable"
        description="Optional. This app already opens with your personas, approved rules and knowledge library. The import adds what only the Lovable app holds: past pieces with their review passes, scorecards and visuals, feedback notes, proposed rules, calendar entries, chat messages and agent settings. It only reads from Lovable. Rows already here stay as they are, and nothing is duplicated."
        actions={<Button onClick={run} disabled={busy}>{busy ? "Importing..." : "Import everything"}</Button>}
      />
      <Page>
        <p className="mb-6 text-sm text-muted-foreground">Needs your Lovable connector on claude.ai. Claude asks once for permission to use it from this app.</p>
        <div className="grid gap-3 md:grid-cols-2">
          {IMPORT_TABLES.map((t) => {
            const p = progress[t];
            const r = report?.tables[t];
            const pct = p && p.total ? Math.round((p.done / p.total) * 100) : r ? 100 : 0;
            return (
              <div key={t} className="rounded-lg border border-border bg-card p-4">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium capitalize">{t.replace(/_/g, " ")}</span>
                  <span className="text-muted-foreground">{r ? `${r.imported} of ${r.source}${r.here ? `, ${r.here} already here` : ""}${r.leftOut ? `, ${r.leftOut} left out` : ""}${r.failed ? `, ${r.failed} failed` : ""}` : p ? `${p.done} of ${p.total}` : "waiting"}</span>
                </div>
                <Progress value={pct} className="mt-3 h-1.5" />
              </div>
            );
          })}
        </div>
        {report && report.visualsNeedingRender > 0 && (
          <p className="mt-6 text-sm text-muted-foreground">{report.visualsNeedingRender} visuals came across with their briefs, prompts, alt text and captions. Their image files stayed in Lovable storage, which this app cannot reach, so open each piece and press regenerate to draw them again with Claude.</p>
        )}
        {report && Object.values(report.tables).some((t) => t.leftOut > 0) && (
          <p className="mt-6 text-sm text-muted-foreground">Rows marked left out are sources from or about another training or certification provider. The engine never cites them, so they are not brought across.</p>
        )}
        {report?.errors.length ? (
          <div className="mt-6 rounded-lg border border-destructive/40 p-4 text-sm">
            <div className="font-medium">Problems</div>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">{report.errors.slice(0, 50).map((e) => <li key={e}>{e}</li>)}</ul>
          </div>
        ) : null}
      </Page>
    </>
  );
}
