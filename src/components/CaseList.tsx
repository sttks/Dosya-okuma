import { Fragment } from "react";
import type { CaseFile } from "../types";
import { branch, courtType, formatDate, SORT_LABELS, type SortMode } from "../format";

interface Props {
  cases: CaseFile[];
  selected: string | null;
  onSelect: (ref: string) => void;
  sort: SortMode;
  onSort: (m: SortMode) => void;
}

/** Heading shown above each run of cases, or null for a flat list. */
function groupOf(c: CaseFile, sort: SortMode): string | null {
  if (sort === "court") return courtType(c.court);
  if (sort === "branch") return branch(c.court);
  if (sort === "esas") return c.esas.match(/\d{4}/)?.[0] ?? "Diğer";
  return null;
}

export function CaseList({ cases, selected, onSelect, sort, onSort }: Props) {
  return (
    <nav className="list" aria-label="Dosyalar">
      <div className="sortbar">
        <label htmlFor="sirala">Sırala</label>
        <select id="sirala" value={sort} onChange={(e) => onSort(e.target.value as SortMode)}>
          {(Object.keys(SORT_LABELS) as SortMode[]).map((m) => (
            <option key={m} value={m}>{SORT_LABELS[m]}</option>
          ))}
        </select>
        <span className="count">{cases.length} dosya</span>
      </div>
      {!cases.length && <p className="empty">Dosya bulunamadı.</p>}
      {cases.map((c, i) => {
        const n = c.docs.filter((d) => d.isNew).length;
        const group = groupOf(c, sort);
        const showGroup = group !== null && (i === 0 || groupOf(cases[i - 1], sort) !== group);
        return (
          <Fragment key={c.ref}>
            {showGroup && <div className="lgroup">{group}</div>}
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
