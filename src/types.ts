// Shared shapes between the Rust side and the screens.
// The archive index (index.json in the archive folder) uses exactly these shapes,
// so both computers read the same data whether or not Yargı PRO runs on them.

export type FileKind = "pdf" | "udf" | "tiff" | "image" | "other";

export interface CaseDoc {
  id: string;            // stable id: Yargı PRO document id when known, else a hash of the path
  name: string;          // "Bilirkişi raporu"
  date: string;          // ISO date, "2026-11-25"
  kind: FileKind;
  path: string;          // absolute path inside the archive folder
  isNew: boolean;        // arrived since the user last opened this case
  printed: boolean;      // already sent to the printer once (for "sadece yeniler")
  group?: string;        // Yargı PRO section folder, "02-Dilekceler"
}

export interface CaseFile {
  ref: string;           // Yargı PRO caseRef
  court: string;         // "İstanbul 14. Asliye Hukuk Mahkemesi"
  esas: string;          // "2025/412 E."
  parties: string;
  lastActivity: string;  // ISO date of the newest document
  docs: CaseDoc[];
}

export interface Settings {
  archiveDir: string;        // usually inside OneDrive
  isDownloader: boolean;     // true only on the one computer that runs Yargı PRO downloads
  yargiproPath: string;      // empty = find automatically
  yargiproDir: string;       // Yargı PRO's download folder; when set, documents are read from it directly
  addCoverPage: boolean;
  demo: boolean;             // show sample cases, touch nothing on disk
  clientsDir: string;        // folder on this computer with client papers (vekaletnameler etc.)
}

export interface SyncStep {
  label: string;
  state: "wait" | "now" | "done" | "error";
}

export interface SyncResult {
  newDocs: number;
  casesWithNew: number;
  notLocal: number;
  casesFound: number;
  skippedDocs: number;
  problems: string[];
}

export interface BridgeStatus {
  found: boolean;
  appOpen: boolean;
  loggedIn: boolean;
  fullAccess: boolean;
  detail: string;
}
