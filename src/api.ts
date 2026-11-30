// Thin wrapper around the Rust commands. When the page runs in a plain browser
// (npm run dev without Tauri) or demo mode is on, it serves sample data instead.
import { invoke } from "@tauri-apps/api/core";
import type { BridgeStatus, CaseFile, Settings, SyncResult } from "./types";
import { demoCases } from "./demo";

export const inTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

const defaultSettings: Settings = {
  archiveDir: "",
  isDownloader: false,
  yargiproPath: "",
  yargiproDir: "",
  addCoverPage: true,
  demo: !inTauri,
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
