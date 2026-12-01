import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CaseFile, Settings } from "./types";
import { loadCases, loadSettings, markSeen, saveSettings } from "./api";
import { branch, courtType, esasKey, matchesFilter, type SortMode } from "./format";
import { CaseList } from "./components/CaseList";
import { CaseDetail } from "./components/CaseDetail";
import { SyncDialog } from "./components/SyncDialog";
import { PrintDialog } from "./components/PrintDialog";
import { SettingsDialog } from "./components/SettingsDialog";
import { Reader } from "./components/Reader";
import { Toast } from "./components/Toast";
import { Sidebar, type View } from "./components/Sidebar";
import { ClientsView } from "./components/ClientsView";
import { useClients } from "./clients/useClients";
import { open } from "@tauri-apps/plugin-dialog";

const savedView = (): View => {
  try { return localStorage.getItem("view") === "muvekkiller" ? "muvekkiller" : "dosyalar"; } catch { return "dosyalar"; }
};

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
  const [filter, setFilterState] = useState<string>(() => {
    try {
      return localStorage.getItem("filtre") ?? "";
    } catch {
      return "";
    }
  });
  const setFilter = (f: string) => {
    setFilterState(f);
    try {
      localStorage.setItem("filtre", f);
    } catch {
      /* not remembered, fine */
    }
  };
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
  const [view, setViewState] = useState<View>(savedView);
  const [clientQuery, setClientQuery] = useState("");
  const cl = useClients(settings);
  const scannedOnce = useRef(false);

  const setView = (v: View) => {
    setViewState(v);
    try { localStorage.setItem("view", v); } catch { /* private mode */ }
  };

  const scanClients = useCallback(async () => {
    const msg = await cl.runScan();
    if (msg) setToast(msg);
  }, [cl.runScan]); // eslint-disable-line react-hooks/exhaustive-deps

  // Opening Müvekkiller picks up new papers by itself (only new or changed files are read).
  useEffect(() => {
    if (view !== "muvekkiller" || !settings || !cl.store || scannedOnce.current) return;
    if (!settings.demo && !settings.clientsDir) return;
    scannedOnce.current = true;
    scanClients();
  }, [view, settings, cl.store, scanClients]);

  const pickClientsFolder = async () => {
    if (!settings) return;
    const dir = await open({ directory: true, title: "Müvekkil evraklarının bulunduğu klasör" });
    if (typeof dir !== "string") return;
    const s = { ...settings, clientsDir: dir };
    await saveSettings(s);
    scannedOnce.current = false; // the effect above starts the first scan
    setSettings(s);
  };

  const openCase = (ref: string) => {
    setQuery("");
    setView("dosyalar");
    select(ref);
  };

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
      .filter((c) => matchesFilter(c.court, filter))
      .filter((c) => !q || `${c.court} ${c.esas} ${c.parties}`.toLocaleLowerCase("tr").includes(q))
      .sort(order[sort]);
  }, [cases, query, sort, filter]);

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

  const isCases = view === "dosyalar";
  const newCount = cases.reduce((n, c) => n + c.docs.filter((d) => d.isNew).length, 0);

  return (
    <div className="app">
      <Sidebar view={view} onView={setView} onSettings={() => setOverlay({ t: "settings" })} newCount={newCount} clientCount={cl.clients.length} />
      <div className="work">
        <header className="toolbar">
          <label className="search" htmlFor="q">
            <span aria-hidden="true">⌕</span>
            {isCases ? (
              <input id="q" placeholder="Dosya, esas no veya taraf ara" value={query} onChange={(e) => setQuery(e.target.value)} />
            ) : (
              <input id="q" placeholder="Müvekkil adı, T.C. no veya telefon ara" value={clientQuery} onChange={(e) => setClientQuery(e.target.value)} />
            )}
          </label>
          {isCases && (settings.isDownloader || settings.demo) && (
            <button className="btn primary" type="button" onClick={() => setOverlay({ t: "sync" })}>↻ UYAP'tan güncelle</button>
          )}
          {isCases && !settings.isDownloader && !settings.demo && (
            <button className="btn" type="button" onClick={() => reload(settings)} title="Arşivi yeniden oku">↻ Yenile</button>
          )}
          {!isCases && (settings.demo || settings.clientsDir) && (
            <button className="btn" type="button" disabled={!!cl.scan} onClick={scanClients} title="Klasördeki yeni evrakları oku">↻ Evrakları tara</button>
          )}
        </header>
        {settings.demo && <div className="banner">Örnek verilerle çalışıyor. Gerçek dosyalarınız için Ayarlar'dan arşiv klasörünü seçin.</div>}
        {isCases ? (
          <>
            {error && <div className="banner error">Arşiv okunamadı: {error}</div>}
            <main className="panes">
              <CaseList cases={visible} all={cases} selected={selected} onSelect={select} sort={sort} onSort={setSort} filter={filter} onFilter={setFilter} />
              <CaseDetail
                key={current?.ref ?? "none"}
                c={current}
                demo={settings.demo}
                onPrint={(ref) => setOverlay({ t: "print", ref })}
                onOpen={(ref, docId) => setOverlay({ t: "reader", ref, docId })}
              />
            </main>
          </>
        ) : (
          <ClientsView
            settings={settings}
            clients={cl.clients}
            cases={cases}
            query={clientQuery}
            scan={cl.scan}
            error={cl.error}
            onPickFolder={pickClientsFolder}
            onScan={scanClients}
            onStop={cl.stop}
            onUpdate={cl.update}
            onOpenCase={openCase}
            onToast={setToast}
          />
        )}
      </div>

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
          onSave={async (s) => {
            if (s.clientsDir !== settings.clientsDir) scannedOnce.current = false;
            await saveSettings(s); setSettings(s); setOverlay(null); reload(s);
          }}
          onImport={async (s) => { await saveSettings(s); setSettings(s); setOverlay({ t: "sync", localOnly: true }); }}
        />
      )}
      {toast && <Toast text={toast} onGone={() => setToast(null)} />}
    </div>
  );
}
