// Thin wrapper around the Rust commands. When the page runs in a plain browser
// (npm run dev without Tauri) or demo mode is on, it serves sample data instead.
import { invoke } from "@tauri-apps/api/core";
import type { BridgeStatus, CaseFile, Settings, SyncResult } from "./types";
import { demoCases, demoClientStore } from "./demo";
import type { ClientFile, ClientStore } from "./clients/types";
import { emptyStore } from "./clients/types";

export const inTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

const defaultSettings: Settings = {
  archiveDir: "",
  isDownloader: false,
  yargiproPath: "",
  yargiproDir: "",
  addCoverPage: true,
  demo: !inTauri,
  clientsDir: "",
};

export async function loadSettings(): Promise<Settings> {
  if (!inTauri) return defaultSettings;
  return { ...defaultSettings, ...(await invoke<Partial<Settings>>("load_settings")) };
}

export async function saveSettings(s: Settings): Promise<void> {
  if (!inTauri) return;
  await invoke("save_settings", { settings: s });
}

export async function loadCases(s: Settings): Promise<CaseFile[]> {
  if (s.demo || !inTauri) return structuredClone(demoCases);
  return invoke<CaseFile[]>("load_archive");
}

export async function bridgeStatus(): Promise<BridgeStatus> {
  if (!inTauri) return { found: false, appOpen: false, loggedIn: false, fullAccess: false, detail: "Tarayıcı önizlemesi" };
  return invoke<BridgeStatus>("bridge_status");
}

/** Asks Yargı PRO to sweep UYAP, then copies new documents into the archive. */
export async function syncFromUyap(localOnly = false): Promise<SyncResult> {
  return invoke<SyncResult>("sync_from_uyap", { localOnly });
}

export async function markSeen(caseRef: string): Promise<void> {
  if (!inTauri) return;
  await invoke("mark_seen", { caseRef });
}

export async function markPrinted(docIds: string[]): Promise<void> {
  if (!inTauri) return;
  await invoke("mark_printed", { docIds });
}

/** Returns a document as bytes ready to show and print: PDF stays PDF, TIFF pages come back as PNGs. */
export type PreviewData =
  | { kind: "pdf"; bytes: Uint8Array }
  | { kind: "pages"; pages: Uint8Array[] }
  | { kind: "text"; text: string }
  | { kind: "unsupported"; reason: string };

export async function readForPreview(path: string): Promise<PreviewData> {
  const r = await invoke<{ kind: string; bytes?: number[]; pages?: number[][]; text?: string; reason?: string }>("read_for_preview", { path });
  if (r.kind === "text") return { kind: "text", text: r.text ?? "" };
  if (r.kind === "pdf") return { kind: "pdf", bytes: new Uint8Array(r.bytes!) };
  if (r.kind === "pages") return { kind: "pages", pages: r.pages!.map((p) => new Uint8Array(p)) };
  return { kind: "unsupported", reason: r.reason ?? "Bu evrak türü önizlenemiyor." };
}

export async function printPdf(bytes: Uint8Array): Promise<void> {
  await invoke("print_pdf", { bytes: Array.from(bytes) });
}

export async function openExternally(path: string): Promise<void> {
  await invoke("open_externally", { path });
}

export async function yargiproSchema(): Promise<string> {
  return invoke<string>("yargipro_schema");
}

// ---- Müvekkiller ----

export async function listClientFiles(): Promise<ClientFile[]> {
  return invoke<ClientFile[]>("list_client_files");
}

let demoStore: ClientStore | null = null;

export async function loadClientStore(s: Settings): Promise<ClientStore> {
  if (s.demo || !inTauri) return (demoStore ??= demoClientStore());
  const v = await invoke<ClientStore | null>("load_clients");
  return v && v.version === 1 ? { ...emptyStore(), ...v } : emptyStore();
}

export async function saveClientStore(s: Settings, store: ClientStore): Promise<void> {
  if (s.demo || !inTauri) { demoStore = store; return; }
  await invoke("save_clients", { data: store });
}

/** Full path of a paper in the client folder (Windows separators when the folder has them). */
export function clientPath(dir: string, rel: string): string {
  const sep = dir.includes("\\") ? "\\" : "/";
  return dir.replace(/[\\/]+$/, "") + sep + rel.split("/").join(sep);
}
