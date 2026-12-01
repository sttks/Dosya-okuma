import { useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import type { SyncStep } from "../types";
import { syncFromUyap } from "../api";
import { Modal } from "./Modal";

const LABELS = [
  "Yargı PRO kontrol ediliyor",
  "UYAP'taki son hareketler taranıyor",
  "Yeni evraklar indiriliyor",
  "Evraklar arşiv klasörüne yerleştiriliyor",
];

const LOCAL_LABELS = [
  "Yargı PRO kontrol ediliyor",
  "UYAP'a bağlanılmıyor, yalnız indirilmiş dosyalar alınacak",
  "Yargı PRO'daki dosyalar ve evraklar okunuyor",
  "Evraklar arşiv klasörüne yerleştiriliyor",
];

export function SyncDialog({ demo, localOnly = false, onClose, onDone }: { demo: boolean; localOnly?: boolean; onClose: () => void; onDone: (msg: string) => void }) {
  const labels = localOnly ? LOCAL_LABELS : LABELS;
  const [steps, setSteps] = useState<SyncStep[]>(labels.map((label, i) => ({ label, state: i === 0 ? "now" : "wait" })));
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<{ text: string; problems: string[] } | null>(null);
  const started = useRef(false);

  const goTo = (i: number) => setSteps((ss) => ss.map((s, j) => ({ ...s, state: j < i ? "done" : j === i ? "now" : "wait" })));

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (demo) {
      let i = 0;
      const t = window.setInterval(() => {
        i += 1;
        goTo(i);
        if (i >= LABELS.length) { window.clearInterval(t); window.setTimeout(() => onDone("Örnek: 2 dosyada 3 yeni evrak indirildi"), 500); }
      }, 800);
      return;
    }
    let un: (() => void) | undefined;
    listen<number>("sync-progress", (e) => goTo(e.payload)).then((f) => (un = f));
    syncFromUyap(localOnly)
      .then((r) => {
        goTo(LABELS.length);
        const parts = [
          r.casesFound ? `${r.casesFound} dava klasörü okundu.` : "",
          r.newDocs ? `${r.casesWithNew} dosyada ${r.newDocs} evrak arşive eklendi.` : "Arşive eklenecek yeni evrak bulunamadı.",
          r.notLocal ? `Yargı PRO'nun henüz indirmediği ${r.notLocal} dosya atlandı.` : "",
          r.skippedDocs ? `${r.skippedDocs} evrak kopyalanamadı.` : "",
        ].filter(Boolean);
        // Keep the dialog open with the result, so nothing passes unnoticed.
        setSummary({ text: parts.join(" "), problems: r.problems ?? [] });
      })
      .catch((e) => {
        setError(String(e));
        setSteps((ss) => ss.map((s) => (s.state === "now" ? { ...s, state: "error" } : s)));
      })
      .finally(() => un?.());
  }, [demo, localOnly, onDone]);

  return (
    <Modal
      title={localOnly ? "Yargı PRO'dan içe aktarılıyor" : "UYAP'tan güncelleniyor"}
      onClose={summary ? () => onDone("") : onClose}
      footer={summary
        ? <button className="btn primary" type="button" onClick={() => onDone("")}>Tamam</button>
        : <button className="btn" type="button" onClick={onClose}>Kapat</button>}
    >
      <ul className="steps">
        {steps.map((s) => (
          <li key={s.label} className={s.state}><span className="s">{s.state === "done" ? "✓" : s.state === "error" ? "!" : ""}</span><span>{s.label}</span></li>
        ))}
      </ul>
      {summary && (
        <div className="summary">
          <p>{summary.text}</p>
          {summary.problems.length > 0 && <ul className="problems">{summary.problems.map((p) => <li key={p}>{p}</li>)}</ul>}
        </div>
      )}
      {error ? <p className="note error">{error}</p> : summary ? null : <p className="note">İndirme Yargı PRO üzerinden, sizin UYAP oturumunuzla yapılır. Şifre veya PIN bu uygulamaya hiç girilmez.</p>}
    </Modal>
  );
}
