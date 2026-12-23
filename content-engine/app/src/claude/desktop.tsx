// Desktop application: the Content Engine installs from the Claude desktop app as its own app, with
// its own window, icon and Dock/taskbar entry, still running on the person's Claude login.
// No extra permissions: no file, command, shortcut or notification access is requested.
import { useEffect, useState } from "react";
import { MonitorDown, AppWindow } from "lucide-react";
import { capability } from "./runtime";
import { onDataChange, supabase } from "./supabase-shim";

type InstallState = "available" | "installed" | "unavailable";

/** The app icon: EC-Council red tile with a white "CE" mark on black, drawn at 256 px. */
export function drawIcon(): string {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = "#000000";
  g.beginPath(); g.roundRect(8, 8, 240, 240, 52); g.fill();
  g.fillStyle = "#d91f26";
  g.beginPath(); g.roundRect(28, 28, 200, 200, 40); g.fill();
  g.fillStyle = "#ffffff";
  g.font = "700 104px Poppins, 'Open Sans', Arial, sans-serif";
  g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText("CE", 128, 136);
  g.fillRect(64, 196, 128, 10);
  return c.toDataURL("image/png");
}

/** Runs once at start-up. Inside the installed app: set the icon and keep the Dock badge on "in review". */
export async function initDesktop() {
  const desktop = await capability<any>("desktop", 15000);
  if (!desktop?.app?.dock) return; // a browser or the artifact panel: only the install button applies
  desktop.app.dock.setIcon(drawIcon()).catch(console.error);
  const badge = async () => {
    const { count } = await supabase.from("content_items").select("id", { count: "exact", head: true }).eq("status", "review");
    desktop.app.dock.setBadge(count ? String(count) : "").catch(() => undefined);
  };
  let t: ReturnType<typeof setTimeout> | undefined;
  onDataChange(() => { clearTimeout(t); t = setTimeout(() => void badge(), 1000); });
  void badge();
}

/** Sidebar button: "Install app" where Claude can install it, "Open app" once installed, nothing elsewhere. */
export function DesktopInstall() {
  const [state, setState] = useState<InstallState | null>(null);
  const [install, setInstall] = useState<any>(null);
  useEffect(() => {
    let live = true;
    void (async () => {
      const desktop = await capability<any>("desktop", 15000);
      if (!live || !desktop?.install || desktop.app?.dock) return; // hidden inside the installed app itself
      setInstall(desktop.install);
      setState(await desktop.install.state());
    })().catch(() => undefined);
    return () => { live = false; };
  }, []);
  if (!install || state === "unavailable" || state === null) return null;
  const open = state === "installed" && typeof install.open === "function";
  if (state === "installed" && !open) return null;
  const click = async () => {
    const r = await (open ? install.open() : install.request()).catch(() => "failed");
    if (r === "installed") setState("installed");
  };
  const Icon = open ? AppWindow : MonitorDown;
  return (
    <button onClick={click} className="flex items-center gap-1.5 rounded px-2 py-1.5 text-xs text-muted-foreground hover:bg-sidebar-accent hover:text-foreground" aria-label={open ? "Open the desktop app" : "Install as a desktop app"}>
      <Icon className="h-4 w-4" />
      {open ? "Open app" : "Install app"}
    </button>
  );
}
