import { useEffect, useState, type ReactNode } from "react";
import type { CaseDoc, CaseFile } from "../types";
import { openExternally, readForPreview } from "../api";
import { formatDate, plainText } from "../format";

type State =
  | { s: "loading" }
  | { s: "pdf"; url: string }
  | { s: "pages"; urls: string[] }
  | { s: "text"; text: string }
  | { s: "unsupported"; reason: string }
  | { s: "error"; msg: string };

/** Shows one document. PDFs use the built-in viewer of Windows' WebView2; TIFF pages show as images. */
export function DocView({ c, doc, demo, demoPaper }: { c?: CaseFile; doc: CaseDoc; demo: boolean; demoPaper?: ReactNode }) {
  const [st, setSt] = useState<State>({ s: "loading" });

  useEffect(() => {
    if (demo) return;
    let alive = true;
    const urls: string[] = [];
    setSt({ s: "loading" });
    readForPreview(doc.path)
      .then((r) => {
        if (!alive) return;
        if (r.kind === "pdf") {
          const u = URL.createObjectURL(new Blob([r.bytes], { type: "application/pdf" }));
          urls.push(u);
          setSt({ s: "pdf", url: u });
        } else if (r.kind === "pages") {
          const us = r.pages.map((p) => URL.createObjectURL(new Blob([p], { type: "image/png" })));
          urls.push(...us);
          setSt({ s: "pages", urls: us });
        } else if (r.kind === "text") setSt({ s: "text", text: r.text });
        else setSt({ s: "unsupported", reason: r.reason });
      })
      .catch((e) => alive && setSt({ s: "error", msg: String(e) }));
    return () => { alive = false; urls.forEach(URL.revokeObjectURL); };
  }, [doc.path, demo]);

  if (demo && demoPaper) return <div className="paper">{demoPaper}</div>;
  if (demo && c) {
    return (
      <div className="paper">
        <h4>T.C.<br />{c.court.toLocaleUpperCase("tr")}</h4>
        <p><b>ESAS NO:</b> {c.esas.replace(" E.", "")}</p>
        <p><b>TARAFLAR:</b> {c.parties}</p>
        <p><b>KONU:</b> {doc.name} ({formatDate(doc.date)})</p>
        <p>Bu örnek bir evrak görünümüdür. Gerçek arşivde UYAP'tan inen PDF ve TIFF evraklar burada açılır.</p>
      </div>
    );
  }
  if (demo) return null;
  if (st.s === "loading") return <p className="empty">Açılıyor…</p>;
  if (st.s === "pdf") return <iframe className="pdfframe" src={st.url} title={doc.name} />;
  if (st.s === "text") return <div className="paper text">{plainText(st.text)}</div>;
  if (st.s === "pages") return <div className="pages">{st.urls.map((u, i) => <img key={u} src={u} alt={`${doc.name}, sayfa ${i + 1}`} />)}</div>;
  if (st.s === "unsupported")
    return (
      <div className="unsupported">
        <p>{st.reason}</p>
        <button className="btn" type="button" onClick={() => openExternally(doc.path)}>Varsayılan programda aç</button>
      </div>
    );
  return <p className="empty">Evrak açılamadı: {st.msg}</p>;
}
