import { Fragment, useState } from "react";
import type { CaseFile } from "../types";
import { attachmentOf, formatDate, groupLabel, stripEk, withAttachments } from "../format";
import { DocView } from "./DocView";

interface Props {
  c: CaseFile | null;
  demo: boolean;
  onPrint: (ref: string) => void;
  onOpen: (ref: string, docId: string) => void;
}

export function CaseDetail({ c, demo, onPrint, onOpen }: Props) {
  // Sections in Yargı PRO's order (01 Kararlar, 02 Dilekçeler, ...), newest first inside each.
  // Attachments follow their main document, whatever section Yargı PRO filed them under.
  const rows = c
    ? withAttachments(c.docs, (a, b) => (a.group || "~").localeCompare(b.group || "~") || b.date.localeCompare(a.date))
    : [];
  const docs = rows.map((r) => r.doc);
  const [cur, setCur] = useState<string | null>(docs[0]?.id ?? null);
  if (!c) return <section className="detail"><p className="empty">Soldan bir dosya seçin.</p></section>;
  const doc = docs.find((d) => d.id === cur) ?? docs[0];
  // "Dava dilekçesi · Ek 1: Vekaletname" so an attachment never loses its main document.
  const curRow = rows.find((r) => r.doc.id === doc?.id);
  const parentName = doc ? docs.find((d) => d.id === attachmentOf(doc.id)?.parent)?.name : undefined;
  const title = doc ? (curRow?.ek != null ? `${parentName ? parentName + " · " : ""}Ek ${curRow.ek}: ${stripEk(doc.name)}` : doc.name) : "";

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
        {rows.map(({ doc: d, ek }, i) => (
          <Fragment key={d.id}>
          {ek === null && (i === 0 || rows.slice(0, i).reverse().find((r) => r.ek === null)?.doc.group !== d.group) && (
            <div className="dgroup">{groupLabel(d.group)}</div>
          )}
          <button
            type="button"
            role="listitem"
            className={`doc${d.isNew ? " isnew" : ""}${d.id === doc?.id ? " cur" : ""}${ek !== null ? " ek" : ""}`}
            onClick={() => setCur(d.id)}
            onDoubleClick={() => onOpen(c.ref, d.id)}
          >
            <span className="name">
              {d.isNew && <span className="dot" aria-label="yeni" />}
              {ek !== null ? <><span className="ektag">Ek {ek}</span>{stripEk(d.name)}</> : d.name}
            </span>
            <span className="ddate">{formatDate(d.date)}</span>
          </button>
          </Fragment>
        ))}
      </div>
      {doc && (
        <div className="preview">
          <div className="pvbar">
            <span className="t">Önizleme · {title}</span>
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
