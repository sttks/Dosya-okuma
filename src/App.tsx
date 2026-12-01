import { useCallback, useEffect, useMemo, useState } from "react";
import type { CaseFile, Settings } from "./types";
import { loadCases, loadSettings, markSeen, saveSettings } from "./api";
import { branch, courtType, esasKey, type SortMode } from "./format";
import { CaseList } from "./components/CaseList";
import { CaseDetail } from "./components/CaseDetail";
import { SyncDialog } from "./components/SyncDialog";
import { PrintDialog } from "./components/PrintDialog";
import { SettingsDialog } from "./components/SettingsDialog";
import { Reader } from "./components/Reader";
import { Toast } from "./components/Toast";

type Overlay = null | { t: "sync"; localOnly?: boolean } | { t: "print"; ref: string } | { t: "settings" } | { t: "reader"; ref: string; docId: string };

export default function App() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [cases, setCases] = useState<CaseFile[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSortState] = useState<SortMode>(() => {
    try {
      return (localStorage.getItem("sirala") as SortMode) || "court";
    } catch {
      return "court";
    }
  });
  const setSort = (m: SortMode) => {
    setSortState(m);
    try {
      localStorage.setItem("sirala", m);
    } catch {
      /* not remembered, fine */
    }
  };
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async (s: Settings) => {
    try {
      setError(null);
      const list = await loadCases(s);
      setCases(list);
      setSelected((cur) => cur ?? list[0]?.ref ?? null);
    } catch (e) {
      setError(String(e));
    }
  }, []);

  useEffect(() => {
    loadSettings().then((s) => {
      setSettings(s);
      // First run: no archive folder yet, so open settings straight away.
      if (!s.demo && !s.archiveDir) setOverlay({ t: "settings" });
      reload(s);
    });
  }, [reload]);

  const visible = useMemo(() => {
    const q = query.toLocaleLowerCase("tr");
    const tr = (x: string, y: string) => x.localeCompare(y, "tr", { numeric: true });
    const byEsas = (a: CaseFile, b: CaseFile) => {
      const [ay, an] = esasKey(a.esas);
      const [by, bn] = esasKey(b.esas);
      return by - ay || bn - an;
    };
    const order: Record<SortMode, (a: CaseFile, b: CaseFile) => number> = {
      date: (a, b) => b.lastActivity.localeCompare(a.lastActivity) || byEsas(a, b),
      esas: byEsas,
      court: (a, b) => tr(courtType(a.court), courtType(b.court)) || tr(a.court, b.court) || byEsas(a, b),
      branch: (a, b) => tr(branch(a.court), branch(b.court)) || tr(courtType(a.court), courtType(b.court)) || tr(a.court, b.court) || byEsas(a, b),
    };
    return cases
      .filter((c) => !q || `${c.court} ${c.esas} ${c.parties}`.toLocaleLowerCase("tr").includes(q))
      .sort(order[sort]);
  }, [cases, query, sort]);

  const current = cases.find((c) => c.ref === selected) ?? null;

  const select = (ref: string) => {
    setSelected(ref);
    // Clear the "yeni" marks a moment after opening, so the user still sees which ones were new.
    window.setTimeout(() => {
      setCases((cs) => cs.map((c) => (c.ref === ref ? { ...c, docs: c.docs.map((d) => ({ ...d, isNew: false })) } : c)));
      markSeen(ref).catch(() => {});
    }, 1500);
  };

  if (!settings) return null;

  return (
    <div className="app">
      <header className="toolbar">
        <label className="search" htmlFor="q">
          <span aria-hidden="true">⌕</span>
          <input id="q" placeholder="Dosya, esas no veya taraf ara" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        {(settings.isDownloader || settings.demo) && (
          <button className="btn primary" type="button" onClick={() => setOverlay({ t: "sync" })}>↻ UYAP'tan güncelle</button>
        )}
        {!settings.isDownloader && !settings.demo && (
          <button className="btn" type="button" onClick={() => reload(settings)} title="Arşivi yeniden oku">↻ Yenile</button>
        )}
        <button className="btn icon" type="button" aria-label="Ayarlar" onClick={() => setOverlay({ t: "settings" })}>⚙</button>
      </header>
      {settings.demo && <div className="banner">Örnek verilerle çalışıyor. Gerçek dosyalarınız için Ayarlar'dan arşiv klasörünü seçin.</div>}
      {error && <div className="banner error">Arşiv okunamadı: {error}</div>}
      <main className="panes">
        <CaseList cases={visible} selected={selected} onSelect={select} sort={sort} onSort={setSort} />
        <CaseDetail
          key={current?.ref ?? "none"}
          c={current}
          demo={settings.demo}
          onPrint={(ref) => setOverlay({ t: "print", ref })}
          onOpen={(ref, docId) => setOverlay({ t: "reader", ref, docId })}
        />
      </main>

      {overlay?.t === "sync" && (
        <SyncDialog
          demo={settings.demo}
          localOnly={overlay.localOnly}
          onClose={() => setOverlay(null)}
          onDone={(msg) => { setOverlay(null); if (msg) setToast(msg); reload(settings); }}
        />
      )}
      {overlay?.t === "print" && current && (
        <PrintDialog
          c={cases.find((c) => c.ref === overlay.ref)!}
          settings={settings}
          onClose={() => setOverlay(null)}
          onDone={(msg) => { setOverlay(null); setToast(msg); reload(settings); }}
        />
      )}
      {overlay?.t === "reader" && (
        <Reader
          c={cases.find((c) => c.ref === overlay.ref)!}
          docId={overlay.docId}
          demo={settings.demo}
          onClose={() => setOverlay(null)}
          onPrint={() => setOverlay({ t: "print", ref: overlay.ref })}
        />
      )}
      {overlay?.t === "settings" && (
        <SettingsDialog
          settings={settings}
          onClose={() => setOverlay(null)}
          onSave={async (s) => { await saveSettings(s); setSettings(s); setOverlay(null); reload(s); }}
          onImport={async (s) => { await saveSettings(s); setSettings(s); setOverlay({ t: "sync", localOnly: true }); }}
        />
      )}
      {toast && <Toast text={toast} onGone={() => setToast(null)} />}
    </div>
  );
}
