import { useMemo, useState } from "react";
import type { CaseDoc, CaseFile, Settings } from "../types";
import type { Client, EditableField } from "../clients/types";
import type { ScanState } from "../clients/useClients";
import { editClient, matchesParties } from "../clients/scan";
import { clientPath, openExternally } from "../api";
const kindLabel: Record<string, string> = { pdf: "PDF", tiff: "TIFF", image: "RESİM" };
import { DocView } from "./DocView";

interface Props {
  settings: Settings;
  clients: Client[];
  cases: CaseFile[];
  query: string;
  scan: ScanState | null;
  error: string | null;
  onPickFolder: () => void;
  onScan: () => void;
  onStop: () => void;
  onUpdate: (c: Client) => Promise<void>;
  onOpenCase: (ref: string) => void;
  onToast: (msg: string) => void;
}

export function ClientsView(p: Props) {
  const [selected, setSelected] = useState<string | null>(null);
  const visible = useMemo(() => {
    const q = p.query.toLocaleLowerCase("tr").trim();
    return p.clients.filter((c) => !q || `${c.name} ${c.tc ?? ""} ${c.vergiNo ?? ""} ${c.phone ?? ""}`.toLocaleLowerCase("tr").includes(q));
  }, [p.clients, p.query]);
  const current = visible.find((c) => c.id === selected) ?? visible[0] ?? null;

  if (!p.settings.demo && !p.settings.clientsDir) {
    return (
      <main className="onboard">
        <div className="card">
          <h2>Müvekkil evraklarınız nerede?</h2>
          <p>Vekaletnamelerin ve diğer müvekkil evraklarının (PDF, JPG, TIFF) durduğu klasörü seçin. Uygulama vekaletnameleri okuyup ad, T.C. kimlik no, adres ve telefon bilgileriyle müvekkil listesini kendisi oluşturur.</p>
          <p className="note">Taranmış evraklar da okunur. Okuma tamamen bu bilgisayarda yapılır, evraklarınız hiçbir yere gönderilmez.</p>
          <button className="btn primary big" type="button" onClick={p.onPickFolder}>Klasör seç</button>
        </div>
      </main>
    );
  }

  return (
    <>
      {p.scan && (
        <div className="scanbar" role="status">
          <span className="spin" aria-hidden="true" />
          <span className="t">
            {p.scan.total ? <>Evraklar okunuyor: <b>{p.scan.done + 1} / {p.scan.total}</b> · {p.scan.current}</> : p.scan.current}
          </span>
          {p.scan.total > 0 && <progress max={p.scan.total} value={p.scan.done} />}
          <button className="btn small" type="button" onClick={p.onStop}>Durdur</button>
        </div>
      )}
      {p.error && <div className="banner error">Müvekkil klasörü okunamadı: {p.error}</div>}
      <main className="panes">
        <nav className="list" aria-label="Müvekkiller">
          {!visible.length && (
            <div className="empty">
              <p>{p.scan ? "Okunuyor…" : p.query ? "Eşleşen müvekkil yok." : "Henüz müvekkil bulunamadı."}</p>
              {!p.scan && !p.query && <button className="btn" type="button" onClick={p.onScan}>Evrakları tara</button>}
            </div>
          )}
          {visible.map((c) => (
            <button key={c.id} type="button" className={`row${c.id === current?.id ? " sel" : ""}`} onClick={() => setSelected(c.id)}>
              <span className="court">{c.name}</span>
              {c.noVekalet ? <span className="pill warn">vekaletname yok</span> : <span className="date">{c.files.length} evrak</span>}
              <span className="esas">{c.tc ? `T.C. ${c.tc}` : c.vergiNo ? `Vergi no ${c.vergiNo}` : c.noVekalet ? `${c.files.length} evrak` : "T.C. no okunamadı"}</span>
            </button>
          ))}
        </nav>
        {current ? (
          <ClientDetail key={current.id} {...p} c={current} />
        ) : (
          <section className="detail"><p className="empty">{p.scan ? "" : "Soldan bir müvekkil seçin."}</p></section>
        )}
      </main>
    </>
  );
}

const FIELDS: { k: EditableField; label: string; mono?: boolean; wide?: boolean }[] = [
  { k: "name", label: "Ad soyad / unvan", wide: true },
  { k: "tc", label: "T.C. kimlik no", mono: true },
  { k: "vergiNo", label: "Vergi no", mono: true },
  { k: "phone", label: "Telefon", mono: true },
  { k: "birthDate", label: "Doğum tarihi" },
  { k: "fatherName", label: "Baba adı" },
  { k: "address", label: "Adres", wide: true },
  { k: "note", label: "Not", wide: true },
];

function ClientDetail({ c, settings, cases, onUpdate, onOpenCase, onToast }: Props & { c: Client }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Partial<Record<EditableField, string>>>({});
  const docs: CaseDoc[] = useMemo(
    () =>
      [...c.files]
        .sort((a, b) => Number(c.sources.includes(b)) - Number(c.sources.includes(a)) || a.localeCompare(b, "tr"))
        .map((rel) => {
          const file = rel.split("/").pop()!;
          const ext = file.split(".").pop()!.toLowerCase();
          const kind = ext === "pdf" ? "pdf" : ext === "tif" || ext === "tiff" ? "tiff" : "image";
          return { id: rel, name: file.replace(/\.[^.]+$/, ""), date: "", kind, path: settings.demo ? "" : clientPath(settings.clientsDir, rel), isNew: false, printed: false };
        }),
    [c, settings],
  );
  const [cur, setCur] = useState(docs[0]?.id);
  const doc = docs.find((d) => d.id === cur) ?? docs[0];
  const related = useMemo(() => cases.filter((k) => matchesParties(c, k.parties)), [c, cases]);

  const start = () => {
    setDraft(Object.fromEntries(FIELDS.map((f) => [f.k, c[f.k] ?? ""])));
    setEditing(true);
  };
  const save = async () => {
    if (!(draft.name ?? "").trim()) return;
    await onUpdate({ ...editClient(c, draft), noVekalet: c.noVekalet });
    setEditing(false);
    onToast("Müvekkil bilgileri kaydedildi");
  };
  const remove = async () => {
    await onUpdate({ ...c, removed: true });
    onToast(`${c.name} listeden çıkarıldı. Evrakları silinmedi.`);
  };
  const copy = async (v: string, what: string) => {
    try { await navigator.clipboard.writeText(v); onToast(`${what} kopyalandı`); } catch { /* clipboard blocked */ }
  };
  const vek = [c.noter, c.vekaletDate, c.yevmiye && `Yevmiye ${c.yevmiye}`].filter(Boolean).join(" · ");
  const folderPath = c.folder && !settings.demo ? clientPath(settings.clientsDir, c.folder) : null;

  return (
    <section className="detail cdetail">
      <div className="dhead">
        <div>
          <h2>{c.name}</h2>
          <div className="meta">{c.kind === "şirket" ? "Şirket" : "Kişi"} · {c.files.length} evrak{c.folder ? ` · “${c.folder}” klasörü` : ""}</div>
        </div>
        {!editing && (
          <div className="hbtns">
            {folderPath && <button className="btn" type="button" onClick={() => openExternally(folderPath)}>Klasörü aç</button>}
            <button className="btn" type="button" onClick={start}>✎ Düzelt</button>
          </div>
        )}
      </div>

      {c.noVekalet && !editing && (
        <p className="hint">Bu klasörde vekaletname okunamadı, ad klasörden alındı. Bilgileri “Düzelt” ile girebilirsiniz.</p>
      )}

      {editing ? (
        <div className="editgrid">
          {FIELDS.map((f) => (
            <label key={f.k} className={`field${f.wide ? " wide" : ""}`}>
              <span>{f.label}</span>
              <input value={draft[f.k] ?? ""} className={f.mono ? "mono" : undefined} onChange={(e) => setDraft({ ...draft, [f.k]: e.target.value })} />
            </label>
          ))}
          <div className="efoot wide">
            <button className="btn danger" type="button" onClick={remove}>Listeden çıkar</button>
            <span className="grow" />
            <button className="btn" type="button" onClick={() => setEditing(false)}>Vazgeç</button>
            <button className="btn primary" type="button" onClick={save} disabled={!(draft.name ?? "").trim()}>Kaydet</button>
          </div>
        </div>
      ) : (
        <dl className="facts">
          {FIELDS.filter((f) => f.k !== "name" && c[f.k]).map((f) => (
            <div key={f.k} className={f.wide ? "wide" : undefined}>
              <dt>{f.label}</dt>
              <dd className={f.mono ? "mono" : undefined}>
                {c[f.k]}
                {(f.k === "tc" || f.k === "vergiNo" || f.k === "phone") && (
                  <button className="copy" type="button" title="Kopyala" aria-label={`${f.label} kopyala`} onClick={() => copy(c[f.k]!, f.label)}>⧉</button>
                )}
              </dd>
            </div>
          ))}
          {vek && <div className="wide"><dt>Vekaletname</dt><dd>{vek}</dd></div>}
          {related.length > 0 && (
            <div className="wide">
              <dt>Dosyaları</dt>
              <dd className="chips">
                {related.map((k) => (
                  <button key={k.ref} type="button" className="chip" onClick={() => onOpenCase(k.ref)}>
                    {k.court} <span className="mono">{k.esas}</span>
                  </button>
                ))}
              </dd>
            </div>
          )}
        </dl>
      )}

      {!editing && docs.length > 0 && (
        <>
          <div className="docs" role="list">
            {docs.map((d) => (
              <button key={d.id} type="button" role="listitem" className={`doc${d.id === doc?.id ? " cur" : ""}`} onClick={() => setCur(d.id)} onDoubleClick={() => d.path && openExternally(d.path)}>
                <span className="ftype">{kindLabel[d.kind]}</span>
                <span className="name">{d.id.includes("/") ? d.id.split("/").slice(1).join(" › ").replace(/\.[^.]+$/, "") : d.name}</span>
                {c.sources.includes(d.id) ? <span className="tag">vekaletname</span> : <span />}
              </button>
            ))}
          </div>
          {doc && (
            <div className="preview">
              <div className="pvbar">
                <span className="t">Önizleme · {doc.name}</span>
                {doc.path && <button className="btn small" type="button" onClick={() => openExternally(doc.path)}>Programda aç</button>}
              </div>
              <div className="pvbody">
                <DocView doc={doc} demo={settings.demo} demoPaper={<DemoPaper c={c} isVek={c.sources.includes(doc.id)} name={doc.name} />} />
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function DemoPaper({ c, isVek, name }: { c: Client; isVek: boolean; name: string }) {
  if (!isVek) return <p>Örnek evrak: {name}. Gerçek klasörde müvekkilin PDF, JPG ve TIFF evrakları burada açılır.</p>;
  return (
    <>
      <h4>T.C.<br />{(c.noter ?? "").toLocaleUpperCase("tr")}<br />VEKÂLETNAME</h4>
      <p><b>Yevmiye No:</b> {c.yevmiye} &nbsp; <b>Tarih:</b> {c.vekaletDate}</p>
      <p><b>VEKALET VEREN:</b> {c.name.toLocaleUpperCase("tr")}{c.tc && `, T.C. Kimlik No: ${c.tc}`}{c.vergiNo && `, Vergi No: ${c.vergiNo}`}</p>
      <p><b>Adres:</b> {c.address}</p>
      <p><b>VEKİL:</b> Av. …, … Barosu</p>
      <p>Yukarıda adı geçen avukatı, ahzu kabza, sulh ve ibraya yetkili olarak vekil tayin ettim. (Örnek evrak)</p>
    </>
  );
}
