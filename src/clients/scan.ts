// Turns the client folder into a client list.
//
// Folder layouts we expect: one sub-folder per client ("Ahmet Yılmaz/vekaletname.pdf"),
// or papers lying loose in one folder. Inside a client's sub-folder every paper belongs
// to that client; the vekaletname tells us who they are. Loose papers become clients
// only when they are a vekaletname.
import type { Analysis, Client, ClientFile, ClientStore, EditableField } from "./types";
import { nameKey, parseVekaletname, titleTr, type Person } from "./parse";

export const looksLikeVekalet = (name: string) => /vek[aâ]let|vekil|vkl/i.test(name);

/** Which papers to read, in order. Cached ones whose size and date did not change are skipped. */
export function planReads(files: ClientFile[], analyses: Record<string, Analysis>): ClientFile[] {
  const fresh = (f: ClientFile) => {
    const a = analyses[f.rel];
    return !a || a.size !== f.size || a.mtime !== f.mtime;
  };
  const groups = new Map<string, ClientFile[]>();
  for (const f of files) groups.set(f.group, [...(groups.get(f.group) ?? []), f]);
  const plan: ClientFile[] = [];
  for (const [g, fs] of groups) {
    if (g === "") {
      plan.push(...fs.filter(fresh));
      continue;
    }
    const named = fs.filter((f) => looksLikeVekalet(f.name));
    if (named.length) {
      plan.push(...named.filter(fresh));
      continue;
    }
    // No file is called "vekaletname": read a few, PDFs first, until one turns out to be it.
    const known = fs.some((f) => analyses[f.rel]?.isVek && !fresh(f));
    if (known) continue;
    const order = [...fs].sort((a, b) => Number(b.kind === "pdf") - Number(a.kind === "pdf") || a.rel.localeCompare(b.rel));
    plan.push(...order.slice(0, 6).filter(fresh));
  }
  return plan;
}

export function analyse(text: string, f: ClientFile): Analysis {
  const v = parseVekaletname(text);
  return { size: f.size, mtime: f.mtime, isVek: v.isVekaletname && v.people.length > 0, people: v.people, noter: v.noter, yevmiye: v.yevmiye, date: v.date, lawyerTcs: v.lawyerTcs };
}

const keyOf = (p: Person) => (p.tc ? `tc:${p.tc}` : p.vergiNo ? `vn:${p.vergiNo}` : `ad:${nameKey(p.name)}`);

const FIELDS: EditableField[] = ["name", "tc", "vergiNo", "phone", "address", "birthDate", "fatherName", "note"];

/** Builds the list from the analyses and keeps the user's own corrections from the previous list. */
export function buildClients(files: ClientFile[], store: ClientStore): Client[] {
  const byGroup = new Map<string, ClientFile[]>();
  for (const f of files) byGroup.set(f.group, [...(byGroup.get(f.group) ?? []), f]);

  // The lawyers' own numbers turn up in nearly every vekaletname. A number seen as a lawyer's
  // in two or more papers is never a client, even where one paper's layout hides the "Av.".
  const lawyerCount = new Map<string, number>();
  for (const a of Object.values(store.analyses)) for (const t of a.lawyerTcs ?? []) lawyerCount.set(t, (lawyerCount.get(t) ?? 0) + 1);
  const isLawyer = (p: Person) => !!p.tc && (lawyerCount.get(p.tc) ?? 0) >= 2;

  const found = new Map<string, Client>();
  const add = (c: Client) => {
    const cur = found.get(c.id);
    if (!cur) { found.set(c.id, c); return; }
    // Same person in two places: keep the fuller record and both sets of papers.
    for (const k of ["tc", "vergiNo", "phone", "address", "birthDate", "fatherName", "noter", "yevmiye", "vekaletDate"] as const) cur[k] ??= c[k];
    if (!cur.folder) cur.folder = c.folder;
    cur.sources = [...new Set([...cur.sources, ...c.sources])];
    cur.files = [...new Set([...cur.files, ...c.files])];
  };

  for (const [group, fs] of byGroup) {
    const vek = fs
      .map((f) => ({ f, a: store.analyses[f.rel] }))
      .filter((x) => x.a?.isVek && x.a.size === x.f.size && x.a.mtime === x.f.mtime)
      // Newest vekaletname first, so its details win.
      .sort((x, y) => y.f.mtime - x.f.mtime);
    const people = new Map<string, { p: Person; a: Analysis; rel: string }>();
    for (const { f, a } of vek) for (const p of a.people) if ((p.name || p.tc) && !isLawyer(p)) {
      const k = keyOf(p);
      if (!people.has(k)) people.set(k, { p, a, rel: f.rel });
    }
    if (group === "") {
      for (const [k, { p, a, rel }] of people) add(toClient(k, p, a, "", [rel], [rel]));
      continue;
    }
    const all = fs.map((f) => f.rel);
    if (!people.size) {
      add({ id: `kl:${group}`, name: titleTr(group.replace(/[_\-.]+/g, " ")), kind: "kişi", folder: group, sources: [], files: all, noVekalet: true });
      continue;
    }
    for (const [k, { p, a }] of people) {
      add(toClient(k, p, a, group, vek.filter((x) => x.a.people.some((q) => keyOf(q) === k)).map((x) => x.f.rel), all));
    }
  }

  // Carry over corrections and removals from the previous list.
  const prev = new Map(store.clients.map((c) => [c.id, c]));
  const result: Client[] = [];
  const used = new Set<string>();
  for (const c of found.values()) {
    const old = prev.get(c.id) ?? store.clients.find((o) => o.id === `kl:${c.folder}` && c.folder && !used.has(o.id));
    if (old) {
      used.add(old.id);
      if (old.removed) c.removed = true;
      for (const f of old.edited ?? []) (c as unknown as Record<string, unknown>)[f] = old[f];
      c.edited = old.edited;
    }
    result.push(c);
  }
  // Removed entries whose papers are gone are forgotten; removed ones still on disk stay hidden.
  return result.sort((a, b) => a.name.localeCompare(b.name, "tr"));
}

function toClient(id: string, p: Person, a: Analysis, folder: string, sources: string[], files: string[]): Client {
  return {
    id, name: p.name || "(adı okunamadı)", kind: p.kind, tc: p.tc, vergiNo: p.vergiNo, phone: p.phone, address: p.address,
    birthDate: p.birthDate, fatherName: p.fatherName, noter: a.noter, yevmiye: a.yevmiye, vekaletDate: a.date, folder, sources, files,
  };
}

/** Applies a manual correction and remembers which fields the user owns now. */
export function editClient(c: Client, changes: Partial<Record<EditableField, string>>): Client {
  const next: Client = { ...c };
  const edited = new Set(c.edited ?? []);
  for (const f of FIELDS) {
    if (!(f in changes)) continue;
    const v = (changes[f] ?? "").trim();
    if ((c[f] ?? "") === v) continue;
    (next as unknown as Record<string, unknown>)[f] = v || undefined;
    edited.add(f);
  }
  next.edited = [...edited];
  return next;
}

/** Cases whose party names contain every word of the client's name. */
export function matchesParties(c: Client, parties: string): boolean {
  const legal = /^(A|Ş|AŞ|LTD|ŞTİ|SAN|TİC|VE|ANONİM|LİMİTED|ŞİRKETİ)$/;
  const words = nameKey(c.name).split(" ").filter((w) => w.length >= 2 && !legal.test(w));
  if (words.length < 2 && c.kind === "kişi") return false;
  if (!words.length) return false;
  const hay = ` ${nameKey(parties)} `;
  return words.every((w) => hay.includes(` ${w} `));
}
