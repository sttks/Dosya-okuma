export function formatDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-");
  return y && m && d ? `${d}.${m}.${y}` : iso;
}

/** Yargı PRO's text copies are Markdown; show them as plain, readable text. */
export function plainText(md: string): string {
  return md
    .replace(/^---[\s\S]*?\n---\n/, "")          // front matter
    .replace(/^#{1,6}\s*/gm, "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/(^|\s)\*(\S.*?)\*/g, "$1$2")
    .replace(/^\|?\s*-{3,}.*$/gm, "")
    .replace(/^\|(.*)\|\s*$/gm, (_, row: string) => row.split("|").map((c) => c.trim()).join("    "))
    .replace(/^>\s?/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}


const GROUPS: Record<string, string> = {
  "kararlar-tutanaklar": "Kararlar ve tutanaklar",
  "dilekceler": "Dilekçeler",
  "tebligatlar": "Tebligatlar",
  "muzekkereler-yazismalar": "Müzekkereler ve yazışmalar",
  "bilirkisi-raporlari": "Bilirkişi raporları",
  "vekalet-idari": "Vekalet ve idari evrak",
  "ekler-diger": "Ekler ve diğer",
  "durusma-zabitlari": "Duruşma zabıtları",
};

/** "02-Dilekceler" → "Dilekçeler"; unknown sections get a readable form of their folder name. */
export function groupLabel(g: string | undefined): string {
  if (!g) return "Diğer evrak";
  const key = g.replace(/^\d+[-_ ]*/, "").toLocaleLowerCase("tr");
  return GROUPS[key] ?? key.replace(/[-_]+/g, " ").replace(/^./, (c) => c.toLocaleUpperCase("tr"));
}

/** "İnegöl 1. İş Mahkemesi" → "İş Mahkemeleri"; "Bursa Bölge Adliye Mahkemesi 3. Hukuk Dairesi" → "Bölge Adliye Mahkemeleri". */
export function courtType(court: string): string {
  const s = court.toLocaleLowerCase("tr");
  if (s.includes("bölge adliye")) return "Bölge Adliye Mahkemeleri";
  if (s.includes("bölge idare")) return "Bölge İdare Mahkemeleri";
  if (s.includes("yargıtay")) return "Yargıtay";
  if (s.includes("danıştay")) return "Danıştay";
  const m = court.match(/\d+\.\s*(.+)$/);
  let t = (m ? m[1] : court.split(" ").slice(1).join(" ") || court).trim();
  t = t.replace(/Mahkemesi$/, "Mahkemeleri").replace(/Dairesi$/, "Daireleri");
  return t;
}

/** "2026/1760 E." → [2026, 1760] for sorting. */
export function esasKey(esas: string): [number, number] {
  const m = esas.match(/(\d{4})\s*\/\s*(\d+)/);
  return m ? [Number(m[1]), Number(m[2])] : [0, 0];
}

/** Hukuk / Ceza / İdari, guessed from the court's name. */
export function branch(court: string): string {
  const s = court.toLocaleLowerCase("tr"); // "İdare" → "idare"; a plain /i regex misses the dotted İ
  if (/ceza|infaz/.test(s)) return "Ceza";
  if (/idare|vergi|danıştay/.test(s)) return "İdari";
  if (/icra dairesi/.test(s)) return "İcra";
  return "Hukuk";
}

export type SortMode = "date" | "esas" | "court" | "branch";
export const SORT_LABELS: Record<SortMode, string> = {
  date: "Son evraka göre",
  esas: "Esas numarasına göre",
  court: "Mahkemeye göre",
  branch: "Hukuk / Ceza / İdari",
};

/** For an attachment ("<dosya>/ek:<evrakId>:<n>") its parent's id and number; null for main documents. */
export function attachmentOf(id: string): { parent: string; n: number } | null {
  const m = id.match(/^(.*)\/ek:([^:]+):(\d+)$/);
  return m ? { parent: `${m[1]}/ana:${m[2]}`, n: Number(m[3]) } : null;
}

/**
 * Orders documents with `cmp`, then moves every attachment directly under its main document
 * (Ek 1, Ek 2, ...). Attachments whose main document is missing stay where `cmp` put them.
 */
export function withAttachments<T extends { id: string }>(docs: T[], cmp: (a: T, b: T) => number): { doc: T; ek: number | null }[] {
  const ids = new Set(docs.map((d) => d.id));
  const kids = new Map<string, { doc: T; n: number }[]>();
  const top: T[] = [];
  for (const d of docs) {
    const a = attachmentOf(d.id);
    if (a && ids.has(a.parent)) {
      if (!kids.has(a.parent)) kids.set(a.parent, []);
      kids.get(a.parent)!.push({ doc: d, n: a.n });
    } else top.push(d);
  }
  const out: { doc: T; ek: number | null }[] = [];
  for (const d of [...top].sort(cmp)) {
    out.push({ doc: d, ek: attachmentOf(d.id)?.n ?? null });
    for (const k of (kids.get(d.id) ?? []).sort((x, y) => x.n - y.n)) out.push({ doc: k.doc, ek: k.n });
  }
  return out;
}

/** "Ek: Dilekçe" → "Dilekçe" (the "Ek" marker is shown separately). */
export function stripEk(name: string): string {
  return name.replace(/^Ek:\s*/i, "");
}

export type CaseFilter = string; // "" = all, "b:Hukuk" = branch, "t:İş Mahkemeleri" = court type
export function matchesFilter(court: string, f: CaseFilter): boolean {
  if (!f) return true;
  if (f.startsWith("b:")) return branch(court) === f.slice(2);
  if (f.startsWith("t:")) return courtType(court) === f.slice(2);
  return true;
}
