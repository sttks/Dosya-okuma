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
  if (/bölge adliye/i.test(court)) return "Bölge Adliye Mahkemeleri";
  if (/bölge idare/i.test(court)) return "Bölge İdare Mahkemeleri";
  if (/yargıtay/i.test(court)) return "Yargıtay";
  if (/danıştay/i.test(court)) return "Danıştay";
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
  if (/ceza|infaz/i.test(court)) return "Ceza";
  if (/idare|vergi|danıştay/i.test(court)) return "İdari";
  if (/icra dairesi/i.test(court)) return "İcra";
  return "Hukuk";
}

export type SortMode = "date" | "esas" | "court" | "branch";
export const SORT_LABELS: Record<SortMode, string> = {
  date: "Son evraka göre",
  esas: "Esas numarasına göre",
  court: "Mahkemeye göre",
  branch: "Hukuk / Ceza / İdari",
};
