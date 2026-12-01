import type { CaseFile } from "../types";
import { Fragment } from "react";
import { courtType, formatDate } from "../format";

export function CaseList({ cases, selected, onSelect }: { cases: CaseFile[]; selected: string | null; onSelect: (ref: string) => void }) {
  if (!cases.length) return <div className="list"><p className="empty">Dosya bulunamadı.</p></div>;
  return (
    <nav className="list" aria-label="Dosyalar">
      {cases.map((c, i) => {
        const n = c.docs.filter((d) => d.isNew).length;
        const group = courtType(c.court);
        return (
          <Fragment key={c.ref}>
          {(i === 0 || courtType(cases[i - 1].court) !== group) && <div className="lgroup">{group}</div>}
          <button type="button" className={`row${c.ref === selected ? " sel" : ""}`} onClick={() => onSelect(c.ref)}>
            <span className="court">{c.court}</span>
            {n ? <span className="pill">{n} yeni</span> : <span className="date">{formatDate(c.lastActivity)}</span>}
            <span className="esas">{c.esas}</span>
            <span className="parties">{c.parties}</span>
          </button>
          </Fragment>
        );
      })}
    </nav>
  );
}
