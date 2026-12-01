// Sample cases for demo mode. Names and numbers are invented.
import type { CaseFile } from "./types";

const GROUP_OF: [RegExp, string][] = [
  [/rapor|zapt|karar/i, "01-Kararlar-Tutanaklar"],
  [/dilekçe|talebi/i, "02-Dilekceler"],
  [/tebliğ/i, "03-Tebligatlar"],
];
const d = (id: string, name: string, date: string, kind: "pdf" | "udf" | "tiff", isNew = false) =>
  ({ id, name, date, kind, path: "", isNew, printed: false, group: GROUP_OF.find(([r]) => r.test(name))?.[1] ?? "08-Ekler-Diger" });

export const demoCases: CaseFile[] = [
  { ref: "demo-1", court: "İstanbul 14. Asliye Hukuk Mahkemesi", esas: "2025/412 E.", parties: "Davacı: Yılmaz İnşaat A.Ş. · Davalı: Demir Yapı Ltd.", lastActivity: "2026-11-25",
    docs: [d("1a", "Bilirkişi raporu", "2026-11-25", "udf", true), d("1b", "Tensip zaptı", "2026-10-02", "udf"), d("1c", "Tapu kaydı", "2026-09-18", "tiff"), d("1d", "Dava dilekçesi", "2026-09-12", "pdf")] },
  { ref: "demo-2", court: "Ankara 3. İş Mahkemesi", esas: "2026/88 E.", parties: "Kaya – Anadolu Lojistik A.Ş.", lastActivity: "2026-11-21",
    docs: [d("2a", "Duruşma zaptı", "2026-11-21", "udf"), d("2b", "Cevap dilekçesi", "2026-11-04", "udf"), d("2c", "SGK hizmet dökümü", "2026-10-30", "pdf")] },
  { ref: "demo-3", court: "İzmir 2. Aile Mahkemesi", esas: "2026/1290 E.", parties: "A.Ş. – M.Ş. (velayet)", lastActivity: "2026-11-14",
    docs: [d("3a", "Sosyal inceleme raporu", "2026-11-14", "udf", true), d("3b", "Ara karar", "2026-11-01", "udf")] },
  { ref: "demo-4", court: "İstanbul Anadolu 9. İcra Dairesi", esas: "2026/5531 E.", parties: "Çelik Tekstil – Öz Ticaret", lastActivity: "2026-11-10",
    docs: [d("4a", "Ödeme emri tebliğ mazbatası", "2026-11-10", "udf"), d("4b", "Takip talebi", "2026-10-22", "pdf")] },
];
