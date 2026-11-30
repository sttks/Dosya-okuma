// Reads the text of a vekaletname (power of attorney) and pulls out who gave it.
// Works on clean PDF text and on OCR output, so every rule is forgiving about
// spacing, case and the â/a spelling. Nothing here touches the disk or the network.

export interface Person {
  name: string;
  kind: "kişi" | "şirket";
  tc?: string;
  vergiNo?: string;
  address?: string;
  phone?: string;
  birthDate?: string;
  fatherName?: string;
}

export interface Vekaletname {
  isVekaletname: boolean;
  people: Person[];
  noter?: string;
  yevmiye?: string;
  date?: string; // dd.mm.yyyy
}

// ---- text helpers -----------------------------------------------------------

/** Upper-cases with Turkish rules and folds â/î/û, keeping every index in place. */
export function upTr(s: string): string {
  let out = "";
  for (const ch of s) {
    let u = ch.toLocaleUpperCase("tr");
    if (u.length !== ch.length) u = ch;
    out += u === "Â" ? "A" : u === "Î" ? "İ" : u === "Û" ? "U" : u;
  }
  return out;
}

export function titleTr(s: string): string {
  return s
    .toLocaleLowerCase("tr")
    .replace(/(^|[\s\-'(])(\p{L})/gu, (_, a: string, b: string) => a + b.toLocaleUpperCase("tr"))
    .replace(/\bA\.ş\.?/g, "A.Ş.")
    .replace(/\bLtd\.?\s*Şti\.?/gi, "Ltd. Şti.")
    .replace(/\bŞti\.?/g, "Şti.")
    .replace(/\s+/g, " ")
    .trim();
}

/** Same letters, case and accents ignored, single spaces. For comparing names. */
export function nameKey(s: string): string {
  return upTr(s).replace(/[^\p{L}\d ]+/gu, " ").replace(/\s+/g, " ").trim();
}

export function validTc(tc: string): boolean {
  if (!/^[1-9]\d{10}$/.test(tc)) return false;
  const d = tc.split("").map(Number);
  const odd = d[0] + d[2] + d[4] + d[6] + d[8];
  const even = d[1] + d[3] + d[5] + d[7];
  if ((((odd * 7 - even) % 10) + 10) % 10 !== d[9]) return false;
  return d.slice(0, 10).reduce((a, b) => a + b, 0) % 10 === d[10];
}

interface Hit { value: string; start: number; end: number }

/** Every valid T.C. number, also when OCR split the digits with spaces. */
function findTcs(u: string): Hit[] {
  const hits: Hit[] = [];
  const re = /(?<![\d])(\d[\d ]{9,15}\d)(?![\d])/g;
  for (const m of u.matchAll(re)) {
    const raw = m[1];
    // Try the whole run, then each 11-digit window (handles "TC 12345678901 1990" style runs).
    const digits = raw.replace(/ /g, "");
    if (digits.length === 11 && validTc(digits)) {
      hits.push({ value: digits, start: m.index!, end: m.index! + raw.length });
      continue;
    }
    for (const part of raw.split(" ")) {
      if (part.length === 11 && validTc(part)) {
        const at = m.index! + raw.indexOf(part);
        hits.push({ value: part, start: at, end: at + 11 });
      }
    }
  }
  return hits;
}

const L = "A-ZÇĞİÖŞÜ";
const VEREN = new RegExp(
  `(VEKALET\\s*VEREN(?:LER)?|VEKALETİ\\s*VEREN(?:LER)?|VEKİL\\s*EDEN(?:LER)?|MÜVEKKİL(?:LER)?|VEKALET\\s*EDEN(?:LER)?|TEMSİL\\s*OLUNAN|AZLEDEN)\\s*(?:\\([^)]{0,40}\\))?\\s*[:;]`,
  "g",
);
const VEKIL = /(?<![A-ZÇĞİÖŞÜ])(VEKİL(?:LER)?(?:İ|LERİ)?|VEKALET\s*ALAN|VEKİL\s*OLAN|AVUKAT(?:LAR)?(?:I|LARI)?)\s*(?:\([^)]{0,40}\))?\s*[:;]/g;
const STOP_AFTER = /(T\s*\.?\s*C\s*\.?\s*(KİMLİK|NO|NUMARA)|\bTC\b|KİMLİK|VERGİ|MERSİS|ADRES|TEL\b|TELEFON|GSM|DOĞUM|BABA|ANNE|NÜFUS|\d|\(|,|;|\n)/;
const NOT_NAME = new Set(
  "VE İLE OLARAK BEN BİZ SAYIN BAY BAYAN T C TC NO NOLU NUMARALI KİMLİK ADRES ADRESİNDE OTURAN MUKİM İKAMET EDEN VEKALET VEKALETNAME VEREN VEKİL NOTER NOTERLİĞİ TARİH YEVMİYE ADI SOYADI SOYAD AD İŞBU AŞAĞIDA İMZASI BULUNAN HAKKINDA DAVA AV AVUKAT BAROSU SİCİL"
    .split(" "),
);

function cleanName(raw: string): string {
  let t = raw.replace(/[|_"“”'`]/g, " ").replace(/[^\p{L}.&\- ]+/gu, " ").replace(/\s+/g, " ").trim();
  const words = t.split(" ").filter(Boolean);
  while (words.length && NOT_NAME.has(upTr(words[0]).replace(/\.$/, ""))) words.shift();
  while (words.length && NOT_NAME.has(upTr(words[words.length - 1]).replace(/\.$/, ""))) words.pop();
  t = words.join(" ");
  return t;
}

const COMPANY = /(ANONİM\s*ŞİRKETİ|LİMİTED\s*ŞİRKETİ|A\s*\.\s*Ş\s*\.?|LTD\s*\.?\s*ŞTİ\s*\.?|KOLLEKTİF\s*ŞİRKETİ|KOOPERATİFİ|DERNEĞİ|VAKFI|HOLDİNG)/;

function looksLikeName(n: string): boolean {
  const words = n.split(" ").filter((w) => w.replace(/\./g, "").length >= 2);
  return words.length >= 2 && words.length <= 8 && n.length <= 90;
}

function between(u: string, re: RegExp, from: number, to: number): RegExpExecArray | null {
  const r = new RegExp(re.source, re.flags.replace("g", ""));
  const m = r.exec(u.slice(from, to));
  if (m) m.index += from;
  return m;
}

function grab(u: string, orig: string, re: RegExp, from: number, to: number, group = 1): string | undefined {
  const m = between(u, re, from, to);
  if (!m) return undefined;
  const start = m.index + m[0].length - m[group].length;
  return orig.slice(start, start + m[group].length).trim();
}

function formatPhone(d: string): string {
  return `0${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6, 8)} ${d.slice(8, 10)}`;
}

function normDate(s: string): string {
  const [d, m, y] = s.split(/[./-]/);
  return `${d.padStart(2, "0")}.${m.padStart(2, "0")}.${y}`;
}

// ---- per-person fields ------------------------------------------------------

function personFields(u: string, orig: string, from: number, to: number, p: Person) {
  const addr =
    grab(u, orig, new RegExp(`(?:İKAMETGAH\\s*)?ADRES(?:İ)?\\s*[:;]\\s*([^\\n]{8,200}?)(?=\\s*(?:\\n|T\\s*\\.?\\s*C\\s*\\.?\\s*K|TEL|GSM|VEKİL|DOĞUM|BABA|$))`), from, to) ??
    (() => {
      const m = between(u, /\s(ADRESİNDE|ADRESİNDE\s*(?:OTURAN|MUKİM|İKAMET\s*EDEN))/, from, to);
      if (!m) return undefined;
      const back = u.slice(Math.max(from, m.index - 180), m.index);
      const cut = Math.max(back.lastIndexOf(": "), back.lastIndexOf("NUMARALI"), back.lastIndexOf("NOLU"), back.lastIndexOf(";"), back.lastIndexOf("\n"));
      const s = m.index - back.length + (cut >= 0 ? cut + (back.startsWith("NUMARALI", cut) ? 8 : back.startsWith("NOLU", cut) ? 4 : 1) : 0);
      const a = orig.slice(s, m.index).replace(/^[\s,]+|[\s,]+$/g, "");
      return a.length >= 8 ? a : undefined;
    })();
  if (addr) p.address = addr.replace(/\s+/g, " ").replace(/[\s,;.]+$/, "");
  const ph = between(u, /(?:\+?90[\s-]?)?\(?0?\s?(5\d{2})\)?[\s-]?(\d{3})[\s-]?(\d{2})[\s-]?(\d{2})(?!\d)/, from, to);
  if (ph) p.phone = formatPhone(ph[1] + ph[2] + ph[3] + ph[4]);
  const bd = between(u, /(?:DOĞUM\s*TARİHİ|D\s*\.\s*T\s*\.?|DOĞUMLU)\s*[:;]?\s*(\d{1,2}[./-]\d{1,2}[./-]\d{4})/, from, to);
  if (bd) p.birthDate = normDate(bd[1]);
  const fa = grab(u, orig, new RegExp(`BABA\\s*ADI\\s*[:;]?\\s*([${L}]{2,20})`), from, to);
  if (fa) p.fatherName = titleTr(fa);
  const vn = between(u, /VERGİ\s*(?:KİMLİK\s*)?(?:NO|NUMARASI)\s*[:;]?\s*(\d{10})(?!\d)/, from, to);
  if (vn) p.vergiNo = vn[1];
}

/** Finds the person's name inside one stretch of the "vekalet veren" text. */
function nameIn(u: string, orig: string, from: number, to: number, tc?: Hit): { name: string; company: boolean } | undefined {
  // "ADI SOYADI : AHMET YILMAZ" or "ADI : AHMET  SOYADI : YILMAZ"
  const full = grab(u, orig, new RegExp(`ADI\\s*(?:VE\\s*)?SOYADI\\s*[:;]\\s*([${L}a-zçğıöşü .]{4,60}?)(?=\\s*(?:\\n|T\\s*\\.?\\s*C|,|BABA|DOĞUM|ADRES|$))`), from, to);
  if (full && looksLikeName(cleanName(full))) return { name: cleanName(full), company: false };
  const ad = grab(u, orig, new RegExp(`(?<!SOY)ADI\\s*[:;]\\s*([${L}a-zçğıöşü ]{2,40}?)(?=\\s*(?:\\n|SOYADI|,|$))`), from, to);
  const soyad = grab(u, orig, new RegExp(`SOYADI\\s*[:;]\\s*([${L}a-zçğıöşü]{2,30})`), from, to);
  if (ad && soyad) return { name: cleanName(`${ad} ${soyad}`), company: false };

  // A company: everything up to and including its legal form.
  const seg = u.slice(from, to);
  const cm = COMPANY.exec(seg);
  if (cm && cm.index < 220) {
    const head = seg.slice(0, cm.index + cm[0].length);
    const startAt = Math.max(head.lastIndexOf("\n", cm.index - 1), head.lastIndexOf(":", cm.index - 1), head.lastIndexOf(";", cm.index - 1)) + 1;
    const n = cleanName(orig.slice(from + startAt, from + cm.index + cm[0].length));
    if (n.length >= 4) return { name: n, company: true };
  }

  // Labelled block: the name is the first thing after the label.
  const first = seg.replace(/^[\s:;.\-–1-9)]*/, "");
  const off = seg.length - first.length;
  const stop = STOP_AFTER.exec(first);
  const cand = cleanName(orig.slice(from + off, from + off + (stop ? stop.index : Math.min(first.length, 60))));
  if (looksLikeName(cand)) return { name: cand, company: false };

  // Running text: "... 12345678901 T.C. kimlik numaralı AHMET YILMAZ ..." The name is the
  // longest run of upper-case words next to the T.C. number, in the original letters.
  if (tc) {
    const win0 = Math.max(from, tc.start - 160);
    const win1 = Math.min(to, tc.end + 160);
    const text = orig.slice(win0, win1);
    let best = "";
    for (const m of text.matchAll(new RegExp(`(?:[${L}]{2,}(?:\\.|\\s)+){1,5}[${L}]{2,}`, "g"))) {
      const n = cleanName(m[0]);
      if (looksLikeName(n) && n.length > best.length) best = n;
    }
    if (best) return { name: best, company: false };
  }
  return undefined;
}

// ---- the document -----------------------------------------------------------

export function parseVekaletname(text: string): Vekaletname {
  const orig = text.replace(/\r/g, "").replace(/[ \t ]+/g, " ");
  const u = upTr(orig);
  const out: Vekaletname = { isVekaletname: false, people: [] };

  const signals = [/VEKALETNAME/, /VEKALET\s*VEREN/, /VEKİL\s*TAYİN/, /VEKİL\s*EDEN/, /AHZU\s*KABZ/, /AHZ-?I?\s*KABZ/, /VEKALETİ?\s*VERİYORUM|VEKALETİMİ/, /NOTERLİĞİ/, /AVUKATLIK\s*KANUNU/];
  const score = signals.reduce((n, r) => n + (r.test(u) ? 1 : 0), 0);
  out.isVekaletname = /VEKALETNAME|VEKALET\s*VEREN|VEKİL\s*TAYİN|VEKİL\s*EDEN/.test(u) && score >= 2;
  if (!out.isVekaletname) return out;

  const noter = grab(u, orig, new RegExp(`((?:[${L}]+\\s){0,2}[${L}]+\\s*\\d{1,3}\\s*\\.?\\s*NOTERLİĞİ)`), 0, u.length);
  if (noter) out.noter = titleTr(noter.replace(/\s*(\d+)\s*\.?\s*/, " $1. ").replace(/\s+/g, " "));
  const yev = between(u, /YEVMİYE\s*(?:NO|NUMARASI|NUMARA|SAYI)?\s*[.:;]?\s*(\d{2,7})(?!\d)/, 0, u.length);
  if (yev) out.yevmiye = yev[1];
  const dated = between(u, /(?:TARİH(?:İ)?|DÜZENLEME\s*TARİHİ)\s*[:;]?\s*(\d{1,2}[./-]\d{1,2}[./-](?:19|20)\d{2})/, 0, u.length);
  if (dated) out.date = normDate(dated[1]);

  // The giver's block: from a "vekalet veren" label to the lawyer's label.
  const verenLabels = [...u.matchAll(VEREN)];
  const vekilLabels = [...u.matchAll(VEKIL)];
  const tcs = findTcs(u);
  let blocks: [number, number][] = [];
  for (const v of verenLabels) {
    const s = v.index! + v[0].length;
    const nextVekil = vekilLabels.find((k) => k.index! > s);
    const e = Math.min(nextVekil?.index ?? u.length, s + 1400);
    blocks.push([s, e]);
  }
  // No labels (running-text style): everything before the lawyer, or the whole page.
  if (!blocks.length) {
    const firstVekil = vekilLabels[0]?.index ?? -1;
    const avIdx = u.search(/\bAV\s*\.|BAROSU/);
    const end = firstVekil > 200 ? firstVekil : avIdx > 200 ? avIdx : u.length;
    blocks = [[0, end]];
    // Lawyers rarely have a T.C. number in a vekaletname, so a valid one is our best anchor.
  }
  const vekilRanges: [number, number][] = vekilLabels.map((k) => {
    const nextVeren = verenLabels.find((v) => v.index! > k.index!);
    return [k.index!, Math.min(nextVeren?.index ?? u.length, k.index! + 600)];
  });
  const inVekil = (i: number) => vekilRanges.some(([a, b]) => i >= a && i < b);

  const seen = new Set<string>();
  for (const [bs, be] of blocks) {
    const blockTcs = tcs.filter((t) => t.start >= bs && t.end <= be && !inVekil(t.start));
    // Split into one stretch per person: numbered lines, or one stretch per T.C. number.
    let parts: [number, number, Hit | undefined][] = [];
    const enumerated = [...u.slice(bs, be).matchAll(/(?:^|\n)\s*\d\s*[-.)]\s+/g)].map((m) => bs + m.index!);
    if (enumerated.length >= 2) {
      enumerated.forEach((s, i) => {
        const e = enumerated[i + 1] ?? be;
        parts.push([s, e, blockTcs.find((t) => t.start >= s && t.end <= e)]);
      });
    } else if (blockTcs.length >= 2) {
      // Name usually comes before its number; each stretch runs from the previous number's end.
      blockTcs.forEach((t, i) => {
        const s = i === 0 ? bs : blockTcs[i - 1].end;
        const e = i === blockTcs.length - 1 ? be : blockTcs[i + 1].start;
        parts.push([s, Math.min(be, Math.max(t.end + 1, e)), t]);
      });
    } else {
      parts = [[bs, be, blockTcs[0]]];
    }

    for (const [s, e, tc] of parts) {
      const found = nameIn(u, orig, s, e, tc);
      if (!found && !tc) continue;
      const p: Person = { name: found ? titleTr(found.name) : "", kind: found?.company ? "şirket" : "kişi" };
      if (tc && !found?.company) p.tc = tc.value;
      personFields(u, orig, s, e, p);
      const key = p.tc ?? p.vergiNo ?? nameKey(p.name);
      if (!key || seen.has(key)) continue;
      // The signature line repeats "VEKALET VEREN: <name>": same name, no number, already have it.
      const same = out.people.find((q) => p.name && nameKey(q.name) === nameKey(p.name));
      if (same) { same.tc ??= p.tc; continue; }
      seen.add(key);
      out.people.push(p);
    }
  }
  return out;
}
