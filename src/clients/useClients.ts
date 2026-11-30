// Holds the client list and runs folder scans in the background of the Müvekkiller screen.
import { useCallback, useEffect, useRef, useState } from "react";
import type { Settings } from "../types";
import type { Client, ClientStore } from "./types";
import { clientPath, listClientFiles, loadClientStore, saveClientStore } from "../api";
import { analyse, buildClients, planReads } from "./scan";

export interface ScanState { done: number; total: number; current: string }

export function useClients(settings: Settings | null) {
  const [store, setStore] = useState<ClientStore | null>(null);
  const [scan, setScan] = useState<ScanState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const stopRef = useRef(false);
  const storeRef = useRef<ClientStore | null>(null);
  storeRef.current = store;

  useEffect(() => {
    if (!settings) return;
    setStore(null);
    loadClientStore(settings).then(setStore).catch((e) => { setError(String(e)); });
  }, [settings]);

  const persist = useCallback(async (next: ClientStore) => {
    setStore(next);
    if (settings) await saveClientStore(settings, next);
  }, [settings]);

  /** Reads new or changed papers, then rebuilds the list. Returns a short summary for a toast. */
  const runScan = useCallback(async (): Promise<string | null> => {
    if (!settings || scan) return null;
    stopRef.current = false;
    setError(null);
    if (settings.demo) {
      const names = ["Mehmet Kaya/vekaletname.jpg", "Yılmaz İnşaat/vekaletname.pdf", "Zeynep Şahin/vekaletname.pdf"];
      for (let i = 0; i < names.length; i++) {
        setScan({ done: i, total: names.length, current: names[i] });
        await new Promise((r) => setTimeout(r, 700));
      }
      setScan(null);
      return "Örnek: 4 müvekkil listelendi";
    }
    if (!settings.clientsDir) return null;
    const { paperText } = await import("./read"); // loads pdf.js and OCR only when needed
    let cur: ClientStore = storeRef.current ?? (await loadClientStore(settings));
    const before = new Set(cur.clients.map((c) => c.id));
    try {
      setScan({ done: 0, total: 0, current: "Klasör okunuyor" });
      const files = await listClientFiles();
      const plan = planReads(files, cur.analyses);
      let failed = 0;
      for (let i = 0; i < plan.length && !stopRef.current; i++) {
        const f = plan[i];
        setScan({ done: i, total: plan.length, current: f.name });
        let a;
        try {
          a = analyse(await paperText(clientPath(settings.clientsDir, f.rel)), f);
        } catch (e) {
          failed++;
          a = { size: f.size, mtime: f.mtime, isVek: false, people: [], failed: String(e) };
        }
        cur = { ...cur, analyses: { ...cur.analyses, [f.rel]: a } };
        // Save as we go, so a long first scan is never lost.
        if (i % 8 === 7) await persist({ ...cur, clients: buildClients(files, cur) });
      }
      // Forget analyses of files that are gone.
      const present = new Set(files.map((f) => f.rel));
      cur = { ...cur, analyses: Object.fromEntries(Object.entries(cur.analyses).filter(([k]) => present.has(k))) };
      cur = { ...cur, clients: buildClients(files, cur), lastScan: Date.now() };
      await persist(cur);
      const visible = cur.clients.filter((c) => !c.removed);
      const added = visible.filter((c) => !before.has(c.id)).length;
      const parts = [`${visible.length} müvekkil`];
      if (added && before.size) parts.push(`${added} yeni`);
      if (failed) parts.push(`${failed} evrak okunamadı`);
      return stopRef.current ? `Tarama durduruldu. ${parts.join(", ")}` : parts.join(", ");
    } catch (e) {
      setError(String(e));
      return null;
    } finally {
      setScan(null);
    }
  }, [settings, scan, persist]);

  const stop = useCallback(() => { stopRef.current = true; }, []);

  const update = useCallback(async (c: Client) => {
    const s = storeRef.current;
    if (!s) return;
    await persist({ ...s, clients: s.clients.map((x) => (x.id === c.id ? c : x)) });
  }, [persist]);

  return { store, clients: store?.clients.filter((c) => !c.removed) ?? [], scan, error, runScan, stop, update };
}
