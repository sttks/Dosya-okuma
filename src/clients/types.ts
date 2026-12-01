import type { Person } from "./parse";

/** One file in the client folder, as Rust lists it. */
export interface ClientFile {
  rel: string;   // relative to the client folder, "/" separators
  group: string; // first sub-folder ("" when the file lies directly in the folder)
  name: string;
  kind: "pdf" | "image" | "tiff";
  size: number;
  mtime: number;
}

/** What one paper yielded. Kept so a rescan only reads new or changed files. */
export interface Analysis {
  size: number;
  mtime: number;
  isVek: boolean;
  people: Person[];
  noter?: string;
  yevmiye?: string;
  date?: string;
  lawyerTcs?: string[];
  failed?: string;
}

export type EditableField = "name" | "tc" | "vergiNo" | "phone" | "address" | "birthDate" | "fatherName" | "note";

export interface Client {
  id: string;            // "tc:…", "vn:…", "ad:…" or "kl:<folder>"
  name: string;
  kind: "kişi" | "şirket";
  tc?: string;
  vergiNo?: string;
  phone?: string;
  address?: string;
  birthDate?: string;
  fatherName?: string;
  note?: string;
  noter?: string;
  yevmiye?: string;
  vekaletDate?: string;
  folder: string;        // client sub-folder ("" when none)
  sources: string[];     // vekaletname files (relative)
  files: string[];       // all of the client's papers (relative)
  noVekalet?: boolean;   // came from a folder name only
  edited?: EditableField[];
  removed?: boolean;     // the user took it off the list; a rescan keeps it off
}

export interface ClientStore {
  version: 1;
  lastScan?: number;
  analyses: Record<string, Analysis>;
  clients: Client[];
}

export const emptyStore = (): ClientStore => ({ version: 1, analyses: {}, clients: [] });
