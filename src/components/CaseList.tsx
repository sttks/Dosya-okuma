import { Fragment } from "react";
import type { CaseFile } from "../types";
import { branch, courtType, formatDate, SORT_LABELS, type SortMode } from "../format";

interface Props {
  cases: CaseFile[];
  selected: string | null;
  onSelect: (ref: string) => void;
  sort: SortMode;
  onSort: (m: SortMode) => void;
  all: CaseFile[];
  filter: string;
  onFilter: (f: string) => void;
}

/** Filter choices with case counts, built from the cases actually in the archive. */
function filterOptions(all: CaseFile[]) {
  const count = (key: (c: CaseFile) => string) => {
    const m = new Map<string, number>();
    for (const c of all) m.set(key(c), (m.get(key(c)) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], "tr"));
  };
  return { branches: count((c) => branch(c.court)), types: count((c) => courtType(c.court)) };
}

/** Heading shown above each run of cases, or null for a flat list. */
function groupOf(c: CaseFile, sort: SortMode): string | null {
  if (sort === "court") return courtType(c.court);
  if (sort === "branch") return branch(c.court);
  if (sort === "esas") return c.esas.match(/\d{4}/)?.[0] ?? "Diğer";
  return null;
}

export function CaseList({ cases, all, selected, onSelect, sort, onSort, filter, onFilter }: Props) {
  const opts = filterOptions(all);
  return (
    <nav className="list" aria-label="Dosyalar">
      <div className="sortbar">
        <select id="filtre" aria-label="Göster" value={filter} onChange={(e) => onFilter(e.target.value)} className={filter ? "on" : ""}>
          <option value="">Tüm dosyalar ({all.length})</option>
          <optgroup label="Yargı türü">
            {opts.branches.map(([b, n]) => <option key={b} value={`b:${b}`}>{b} ({n})</option>)}
          </optgroup>
          <optgroup label="Mahkeme türü">
            {opts.types.map(([t, n]) => <option key={t} value={`t:${t}`}>{t} ({n})</option>)}
          </optgroup>
        </select>
        <label htmlFor="sirala">Sırala</label>
        <select id="sirala" value={sort} onChange={(e) => onSort(e.target.value as SortMode)}>
          {(Object.keys(SORT_LABELS) as SortMode[]).map((m) => (
            <option key={m} value={m}>{SORT_LABELS[m]}</option>
          ))}
        </select>
        <span className="count">{cases.length} dosya</span>
      </div>
      {!cases.length && (
        <p className="empty">
          Dosya bulunamadı.{filter && <> <button type="button" className="linkbtn" onClick={() => onFilter("")}>Tüm dosyaları göster</button></>}
        </p>
      )}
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
