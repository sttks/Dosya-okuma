import { useState } from "react";
import type { CaseFile, Settings } from "../types";
import { markPrinted, printPdf } from "../api";
import { buildPrintPdf } from "../print";
import { formatDate, withAttachments } from "../format";
import { Modal } from "./Modal";

export function PrintDialog({ c, settings, onClose, onDone }: { c: CaseFile; settings: Settings; onClose: () => void; onDone: (msg: string) => void }) {
  const unprinted = c.docs.filter((d) => !d.printed);
  const [onlyNew, setOnlyNew] = useState(false);
  const [cover, setCover] = useState(settings.addCoverPage);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Chronological, each attachment right after its main document (as in a physical file).
  const docs = withAttachments(onlyNew ? unprinted : c.docs, (a, b) => a.date.localeCompare(b.date)).map((r) => r.doc);

  const go = async () => {
    if (settings.demo) { onDone("Örnek: yazıcıya gönderildi (gerçek baskı yapılmadı)"); return; }
    setBusy(true); setError(null);
    try {
      const { pdf, skipped } = await buildPrintPdf(c, docs, cover);
      await printPdf(pdf);
      await markPrinted(docs.filter((d) => !skipped.includes(d.name)).map((d) => d.id));
      onDone(skipped.length ? `Yazıcıya gönderildi. Basılamayan: ${skipped.join(", ")}` : `${docs.length} evrak yazıcıya gönderildi`);
    } catch (e) {
      setError(String(e));
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Dosyayı yazdır"
      onClose={onClose}
      footer={<>
        <button className="btn" type="button" onClick={onClose}>Vazgeç</button>
        <button className="btn primary" type="button" disabled={busy || !docs.length} onClick={go}>{busy ? "Hazırlanıyor…" : "Yazdır"}</button>
      </>}
    >
      <p className="note">{c.court} · {c.esas}</p>
      <div className="opts">
        <label htmlFor="p-all"><input type="radio" id="p-all" name="which" checked={!onlyNew} onChange={() => setOnlyNew(false)} /> Tüm evraklar ({c.docs.length})</label>
        <label htmlFor="p-new"><input type="radio" id="p-new" name="which" checked={onlyNew} onChange={() => setOnlyNew(true)} /> Sadece daha önce basılmamış olanlar ({unprinted.length})</label>
        <label htmlFor="p-cover"><input type="checkbox" id="p-cover" checked={cover} onChange={(e) => setCover(e.target.checked)} /> Başına kapak sayfası ve evrak listesi ekle</label>
      </div>
      <ol className="printlist">
        {docs.map((d) => <li key={d.id}><span className="ddate">{formatDate(d.date)}</span> {d.name}</li>)}
      </ol>
      <p className="note">Varsayılan yazıcıya, tarih sırasıyla tek belge olarak gider.</p>
      {error && <p className="note error">{error}</p>}
    </Modal>
  );
}
