// Things a Claude app page cannot do the browser way: confirm() is ignored and <a download> is
// refused in the sandboxed frame. These helpers do the same jobs inside the page.
import { capability } from "./runtime";

/** Saves a file through Claude's downloads capability; falls back to opening it in a new tab. */
export async function saveFile(blob: Blob, filename: string): Promise<void> {
  const downloads = await capability<any>("downloads", 5000);
  if (downloads) { await downloads.save({ filename, data: blob }); return; }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.target = "_blank"; a.rel = "noreferrer"; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Downloads a stored asset (an /_blob/ url from the app's own storage). */
export async function saveUrl(url: string, filename: string): Promise<void> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not read the file (${res.status}).`);
  await saveFile(await res.blob(), filename);
}

/** In-page replacement for window.confirm: resolves true on Confirm, false on Cancel or Escape. */
export function confirmAsync(message: string, okLabel = "Delete"): Promise<boolean> {
  return new Promise((resolve) => {
    const wrap = document.createElement("div");
    wrap.setAttribute("role", "alertdialog");
    wrap.setAttribute("aria-modal", "true");
    wrap.className = "fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4";
    const box = document.createElement("div");
    box.className = "w-full max-w-sm rounded-lg border border-border bg-card p-5 text-card-foreground shadow-xl";
    const p = document.createElement("p");
    p.className = "text-sm";
    p.textContent = message;
    const row = document.createElement("div");
    row.className = "mt-5 flex justify-end gap-2";
    const cancel = document.createElement("button");
    cancel.className = "h-10 rounded-md border border-border px-4 text-sm";
    cancel.textContent = "Cancel";
    const ok = document.createElement("button");
    ok.className = "h-10 rounded-md bg-destructive px-4 text-sm font-medium text-destructive-foreground";
    ok.textContent = okLabel;
    row.append(cancel, ok); box.append(p, row); wrap.append(box);
    const done = (v: boolean) => { document.removeEventListener("keydown", onKey); wrap.remove(); resolve(v); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") done(false); };
    cancel.onclick = () => done(false);
    ok.onclick = () => done(true);
    wrap.onclick = (e) => { if (e.target === wrap) done(false); };
    document.addEventListener("keydown", onKey);
    document.body.append(wrap);
    ok.focus();
  });
}
