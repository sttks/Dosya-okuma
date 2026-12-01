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
