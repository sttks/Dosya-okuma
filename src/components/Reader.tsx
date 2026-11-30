import { useEffect } from "react";
import type { CaseFile } from "../types";
import { formatDate, kindLabel } from "../format";
import { DocView } from "./DocView";

export function Reader({ c, docId, demo, onClose, onPrint }: { c: CaseFile; docId: string; demo: boolean; onClose: () => void; onPrint: () => void }) {
  const doc = c.docs.find((d) => d.id === docId)!;
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="scrim" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="reader" role="dialog" aria-label={doc.name}>
        <div className="rbar">
          <span className="t">{doc.name} <span className="muted">· {kindLabel[doc.kind]}, {formatDate(doc.date)}</span></span>
          <button className="btn" type="button" onClick={onPrint}>⎙ Dosyayı yazdır</button>
          <button className="btn" type="button" onClick={onClose}>Kapat</button>
        </div>
        <div className="rbody"><DocView c={c} doc={doc} demo={demo} /></div>
      </div>
    </div>
  );
}
