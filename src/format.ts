export function formatDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-");
  return y && m && d ? `${d}.${m}.${y}` : iso;
}

export const kindLabel: Record<string, string> = { pdf: "PDF", udf: "UDF", tiff: "TIFF", image: "RESİM", other: "DOSYA" };
