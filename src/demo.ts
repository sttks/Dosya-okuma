// Sample cases for demo mode. Names and numbers are invented.
import type { CaseFile } from "./types";
import type { ClientStore } from "./clients/types";

const GROUP_OF: [RegExp, string][] = [
  [/rapor|zapt|karar/i, "01-Kararlar-Tutanaklar"],
  [/dilekçe|talebi/i, "02-Dilekceler"],
  [/tebliğ/i, "03-Tebligatlar"],
];
const d = (id: string, name: string, date: string, kind: "pdf" | "udf" | "tiff", isNew = false) =>
  ({ id, name, date, kind, path: "", isNew, printed: false, group: GROUP_OF.find(([r]) => r.test(name))?.[1] ?? "08-Ekler-Diger" });

export const demoCases: CaseFile[] = [
  { ref: "demo-1", court: "İstanbul 14. Asliye Hukuk Mahkemesi", esas: "2025/412 E.", parties: "Davacı: Yılmaz İnşaat A.Ş. · Davalı: Demir Yapı Ltd.", lastActivity: "2026-11-25",
    docs: [d("1a", "Bilirkişi raporu", "2026-11-25", "udf", true), d("1b", "Tensip zaptı", "2026-10-02", "udf"), d("1c", "Tapu kaydı", "2026-09-18", "tiff"), d("d1/ana:7", "Dava dilekçesi", "2026-09-12", "pdf"), d("d1/ek:7:1", "Ek: Vekaletname", "2026-09-12", "pdf"), d("d1/ek:7:2", "Ek: Fatura", "2026-09-12", "pdf")] },
  { ref: "demo-2", court: "Ankara 3. İş Mahkemesi", esas: "2026/88 E.", parties: "Mehmet Kaya – Anadolu Lojistik A.Ş.", lastActivity: "2026-11-21",
    docs: [d("2a", "Duruşma zaptı", "2026-11-21", "udf"), d("2b", "Cevap dilekçesi", "2026-11-04", "udf"), d("2c", "SGK hizmet dökümü", "2026-10-30", "pdf")] },
  { ref: "demo-3", court: "İzmir 2. Aile Mahkemesi", esas: "2026/1290 E.", parties: "A.Ş. – M.Ş. (velayet)", lastActivity: "2026-11-14",
    docs: [d("3a", "Sosyal inceleme raporu", "2026-11-14", "udf", true), d("3b", "Ara karar", "2026-11-01", "udf")] },
  { ref: "demo-4", court: "İstanbul Anadolu 9. İcra Dairesi", esas: "2026/5531 E.", parties: "Çelik Tekstil – Öz Ticaret", lastActivity: "2026-11-10",
    docs: [d("4a", "Ödeme emri tebliğ mazbatası", "2026-11-10", "udf"), d("4b", "Takip talebi", "2026-10-22", "pdf")] },
];

// Sample clients. The T.C. numbers only pass the checksum; they belong to nobody.
export const demoClientStore = (): ClientStore => ({
  version: 1,
  lastScan: Date.now(),
  analyses: {},
  clients: [
    { id: "vn:1234567890", name: "Yılmaz İnşaat A.Ş.", kind: "şirket", vergiNo: "1234567890", address: "Maslak Mah. Büyükdere Cad. No:255 Sarıyer/İstanbul",
      noter: "Şişli 5. Noterliği", yevmiye: "22841", vekaletDate: "14.08.2025", folder: "Yılmaz İnşaat", sources: ["Yılmaz İnşaat/vekaletname.pdf"],
      files: ["Yılmaz İnşaat/vekaletname.pdf", "Yılmaz İnşaat/imza sirküleri.pdf", "Yılmaz İnşaat/sözleşme.pdf"] },
    { id: "tc:10000000146", name: "Mehmet Kaya", kind: "kişi", tc: "10000000146", phone: "0532 111 22 33", address: "Kızılay Mah. Atatürk Bulvarı No:40 D:6 Çankaya/Ankara",
      birthDate: "12.05.1984", noter: "Ankara 7. Noterliği", yevmiye: "18452", vekaletDate: "03.04.2026", folder: "Mehmet Kaya",
      sources: ["Mehmet Kaya/vekaletname.jpg"], files: ["Mehmet Kaya/vekaletname.jpg", "Mehmet Kaya/kimlik.jpg", "Mehmet Kaya/bordro.pdf"] },
    { id: "kl:Selin Aras", name: "Selin Aras", kind: "kişi", folder: "Selin Aras", sources: [], files: ["Selin Aras/tarama001.pdf"], noVekalet: true },
    { id: "tc:12345678950", name: "Zeynep Şahin", kind: "kişi", tc: "12345678950", address: "Alsancak Mah. Kıbrıs Şehitleri Cad. No:18 Konak/İzmir",
      noter: "İzmir 21. Noterliği", yevmiye: "7310", vekaletDate: "22.09.2026", folder: "Zeynep Şahin", sources: ["Zeynep Şahin/vekaletname.pdf"],
      files: ["Zeynep Şahin/vekaletname.pdf"] },
  ],
});
