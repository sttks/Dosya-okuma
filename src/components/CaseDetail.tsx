import { Fragment, useState } from "react";
import type { CaseFile } from "../types";
import { formatDate, groupLabel } from "../format";
import { DocView } from "./DocView";

interface Props {
  c: CaseFile | null;
  demo: boolean;
  onPrint: (ref: string) => void;
  onOpen: (ref: string, docId: string) => void;
}

export function CaseDetail({ c, demo, onPrint, onOpen }: Props) {
  // Sections in Yargı PRO's order (01 Kararlar, 02 Dilekçeler, ...), newest first inside each.
  const docs = c
    ? [...c.docs].sort((a, b) => (a.group || "~").localeCompare(b.group || "~") || b.date.localeCompare(a.date))
    : [];
  const [cur, setCur] = useState<string | null>(docs[0]?.id ?? null);
  if (!c) return <section className="detail"><p className="empty">Soldan bir dosya seçin.</p></section>;
  const doc = docs.find((d) => d.id === cur) ?? docs[0];

  return (
    <section className="detail">
      <div className="dhead">
        <div>
          <h2>{c.court}</h2>
          <div className="meta"><span className="mono">{c.esas}</span> · {c.parties}</div>
        </div>
        <button className="btn" type="button" onClick={() => onPrint(c.ref)}>⎙ Dosyayı yazdır</button>
      </div>
      <div className="docs" role="list">
        {docs.map((d, i) => (
          <Fragment key={d.id}>
          {(i === 0 || docs[i - 1].group !== d.group) && <div className="dgroup">{groupLabel(d.group)}</div>}
          <button
            type="button"
            role="listitem"
            className={`doc${d.isNew ? " isnew" : ""}${d.id === doc?.id ? " cur" : ""}`}
            onClick={() => setCur(d.id)}
            onDoubleClick={() => onOpen(c.ref, d.id)}
          >
            <span className="name">{d.isNew && <span className="dot" aria-label="yeni" />}{d.name}</span>
            <span className="ddate">{formatDate(d.date)}</span>
          </button>
          </Fragment>
        ))}
      </div>
      {doc && (
        <div className="preview">
          <div className="pvbar">
            <span className="t">Önizleme · {doc.name}</span>
            <button className="btn small" type="button" onClick={() => onOpen(c.ref, doc.id)}>⤢ Büyüt</button>
          </div>
          <div className="pvbody">
            <DocView c={c} doc={doc} demo={demo} />
          </div>
        </div>
      )}
    </section>
  );
}
