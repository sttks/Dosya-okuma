import { useEffect, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { invoke } from "@tauri-apps/api/core";
import type { BridgeStatus, Settings } from "../types";
import { bridgeStatus, inTauri, yargiproSchema } from "../api";
import { Modal } from "./Modal";

export function SettingsDialog({ settings, onClose, onSave, onImport }: { settings: Settings; onClose: () => void; onSave: (s: Settings) => void; onImport: (s: Settings) => void }) {
  const [s, setS] = useState<Settings>(settings);
  const [status, setStatus] = useState<BridgeStatus | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    if (!s.archiveDir && inTauri) invoke<string>("suggest_archive_dir").then((d) => d && setS((x) => ({ ...x, archiveDir: d })));
    bridgeStatus().then(setStatus).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const [importHint, setImportHint] = useState<string | null>(null);
  const importNow = () => {
    if (!s.archiveDir.trim()) { setImportHint("Önce yukarıdan arşiv klasörünü seçin."); return; }
    if (!s.yargiproDir.trim()) { setImportHint("Önce Yargı PRO klasörünü seçin."); return; }
    // Importing real files means leaving demo mode.
    onImport({ ...s, demo: false });
  };

  const pickYp = async () => {
    const dir = await open({ directory: true, defaultPath: s.yargiproDir || undefined });
    if (typeof dir === "string") setS({ ...s, yargiproDir: dir });
  };

  const pick = async () => {
    const dir = await open({ directory: true, defaultPath: s.archiveDir || undefined });
    if (typeof dir === "string") setS({ ...s, archiveDir: dir });
  };

  const pickClients = async () => {
    const dir = await open({ directory: true, defaultPath: s.clientsDir || undefined });
    if (typeof dir === "string") setS({ ...s, clientsDir: dir });
  };

  const copySchema = async () => {
    try {
      await navigator.clipboard.writeText(await yargiproSchema());
      setNote("Yargı PRO komut şeması panoya kopyalandı.");
    } catch (e) { setNote(String(e)); }
  };

  return (
    <Modal
      title="Ayarlar"
      onClose={onClose}
      footer={<>
        <button className="btn" type="button" onClick={onClose}>Vazgeç</button>
        <button className="btn primary" type="button" disabled={!s.demo && !s.archiveDir} onClick={() => onSave(s)}>Kaydet</button>
      </>}
    >
      <div className="field">
        <label htmlFor="arch">Arşiv klasörü</label>
        <div className="inline">
          <input id="arch" value={s.archiveDir} onChange={(e) => setS({ ...s, archiveDir: e.target.value })} placeholder="C:\Users\...\OneDrive\Dosya Masası" />
          <button className="btn" type="button" onClick={pick} disabled={!inTauri}>Seç</button>
        </div>
        <p className="note">OneDrive içinde bir klasör seçin. İki bilgisayar da aynı klasörü kullanır.</p>
      </div>
      <div className="field">
        <label htmlFor="cdir">Müvekkil evrakları klasörü</label>
        <div className="inline">
          <input id="cdir" value={s.clientsDir} onChange={(e) => setS({ ...s, clientsDir: e.target.value })} placeholder="Vekaletnamelerin bulunduğu klasör" />
          <button className="btn" type="button" onClick={pickClients} disabled={!inTauri}>Seç</button>
        </div>
        <p className="note">Müvekkiller bölümü bu klasördeki vekaletnameleri okur. Okuma bu bilgisayarda yapılır.</p>
      </div>
      <div className="opts">
        <label htmlFor="dl"><input type="checkbox" id="dl" checked={s.isDownloader} onChange={(e) => setS({ ...s, isDownloader: e.target.checked })} /> UYAP'tan indirmeyi bu bilgisayar yapsın (Yargı PRO bu bilgisayarda kurulu)</label>
        <label htmlFor="cv"><input type="checkbox" id="cv" checked={s.addCoverPage} onChange={(e) => setS({ ...s, addCoverPage: e.target.checked })} /> Yazdırırken kapak sayfasını varsayılan olarak ekle</label>
        <label htmlFor="dm"><input type="checkbox" id="dm" checked={s.demo} onChange={(e) => setS({ ...s, demo: e.target.checked })} /> Örnek verilerle çalış (deneme için)</label>
      </div>
      <div className="field">
        <label htmlFor="ypdir">Yargı PRO'nun dosyaları indirdiği klasör</label>
        <div className="inline">
          <input id="ypdir" value={s.yargiproDir} onChange={(e) => setS({ ...s, yargiproDir: e.target.value })} placeholder="D:\...\YargiPRO" />
          <button className="btn" type="button" onClick={pickYp} disabled={!inTauri}>Seç</button>
        </div>
        <button className="btn primary" type="button" disabled={!inTauri} onClick={importNow}>Bu klasördeki dosyaları içe aktar</button>
        {importHint && <p className="note error">{importHint}</p>}
        <p className="note">UYAP'a bağlanmaz, yeni bir şey indirmez; Yargı PRO'nun açık olması da gerekmez. Klasördeki dava klasörlerini okuyup evrakları arşive kopyalar.</p>
      </div>
      {s.isDownloader && (
        <div className="field">
          <label>Yargı PRO durumu</label>
          <p className={`status ${status?.appOpen && status.loggedIn && status.fullAccess ? "ok" : "warn"}`}>{status ? status.detail : "Kontrol ediliyor…"}</p>
          <details>
            <summary>Gelişmiş</summary>
            <div className="field">
              <label htmlFor="yp">yargipro komutunun yolu (boş bırakılırsa kendisi bulur)</label>
              <input id="yp" value={s.yargiproPath} onChange={(e) => setS({ ...s, yargiproPath: e.target.value })} />
              <button className="btn small" type="button" onClick={copySchema} disabled={!inTauri}>Komut şemasını kopyala</button>
              {note && <p className="note">{note}</p>}
            </div>
          </details>
        </div>
      )}
    </Modal>
  );
}
