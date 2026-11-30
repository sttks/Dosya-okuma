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

export const kindLabel: Record<string, string> = { pdf: "PDF", udf: "UDF", tiff: "TIFF", image: "RESİM", other: "DOSYA" };
