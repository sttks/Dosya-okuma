export type View = "dosyalar" | "muvekkiller";

const icons: Record<View | "ayarlar", JSX.Element> = {
  dosyalar: <path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4l2 2h9A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z" />,
  muvekkiller: <><circle cx="9" cy="8.5" r="3.2" /><path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5" /><circle cx="17" cy="9.5" r="2.4" /><path d="M16 14.2c2.4-.3 4.1 1.3 4.6 4.3" /></>,
  ayarlar: <><circle cx="12" cy="12" r="3" /><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8" /></>,
};

const Icon = ({ k }: { k: keyof typeof icons }) => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{icons[k]}</svg>
);

export function Sidebar({ view, onView, onSettings, newCount, clientCount }: { view: View; onView: (v: View) => void; onSettings: () => void; newCount: number; clientCount: number }) {
  const item = (v: View, label: string, badge?: string) => (
    <button type="button" className={`nav${view === v ? " sel" : ""}`} aria-current={view === v ? "page" : undefined} onClick={() => onView(v)}>
      <Icon k={v} />
      <span>{label}</span>
      {badge && <span className={`nbadge${v === "dosyalar" ? " new" : ""}`}>{badge}</span>}
    </button>
  );
  return (
    <aside className="side" aria-label="Bölümler">
      <div className="brand">Dosya Masası</div>
      {item("dosyalar", "Dosyalar", newCount ? `${newCount} yeni` : undefined)}
      {item("muvekkiller", "Müvekkiller", clientCount ? String(clientCount) : undefined)}
      <div className="grow" />
      <button type="button" className="nav" onClick={onSettings}><Icon k="ayarlar" /><span>Ayarlar</span></button>
    </aside>
  );
}
