// Reads the text of a vekaletname (power of attorney) and pulls out who gave it.
// Works on clean PDF text and on OCR output, so every rule is forgiving about
// spacing, case, Turkish letters lost by OCR (Ş→S, İ→I) and the â/a spelling.
// Nothing here touches the disk or the network.
//
// Turkish notary vekaletnames share a shape, and the most reliable part is the
// notary's own approval text at the end:
//   "... 12345678901 T.C. kimlik numaralı AHMET YILMAZ isimli kişiye ait olduğunu ..."
//   "... 1234567890 vergi numaralı YILMAZ İNŞAAT LİMİTED ŞİRKETİ adına YETKİLİSİ olarak ..."
// The lawyers appear too ("29... T.C. kimlik numaralı Av. ..."), and must never become clients.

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
  /** T.C. numbers that belong to the lawyers named in the paper. */
  lawyerTcs?: string[];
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

const ASCII: Record<string, string> = { Ç: "C", Ğ: "G", İ: "I", Ö: "O", Ş: "S", Ü: "U", Â: "A", Î: "I", Û: "U" };
/** Upper case without Turkish letters, same length: OCR often loses them, so all matching happens here. */
export function asciiUp(s: string): string {
  let out = "";
  for (const ch of upTr(s)) out += ch.length === 1 ? ASCII[ch] ?? ch : ch;
  return out;
}

/** `loc` "en" is for text whose Turkish letters OCR lost: there "I" is more often a lost "İ" (DEMIR → Demir). */
export function titleTr(s: string, loc: "tr" | "en" = "tr"): string {
  return s
    .toLocaleLowerCase(loc)
    .replace(/(^|[\s\-'(])(\p{L})/gu, (_, a: string, b: string) => a + b.toLocaleUpperCase("tr"))
    .replace(/\bA\.ş\.?/g, "A.Ş.")
    .replace(/\bLtd\.?\s*Şti\.?/gi, "Ltd. Şti.")
    .replace(/\bŞti\.?/g, "Şti.")
    .replace(/\s+/g, " ")
    .trim();
}

/** Same letters, case, accents and Turkish letters ignored, single spaces. For comparing names. */
export function nameKey(s: string): string {
  return asciiUp(s).replace(/[^\p{L}\d ]+/gu, " ").replace(/\s+/g, " ").trim();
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
  for (const m of u.matchAll(/(?<!\d)(\d[\d ]{9,15}\d)(?!\d)/g)) {
    const raw = m[1];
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

const NOT_NAME = new Set(
  "VE ILE OLARAK BEN BIZ SAYIN BAY BAYAN T C TC NO NOLU NUMARALI KIMLIK ADRES ADRESINDE OTURAN MUKIM IKAMET EDEN EDENLER VEKALET VEKALETNAME VEREN VEKIL VEKILLER NOTER NOTERI NOTERLIGI TARIH YEVMIYE ADI SOYADI SOYAD AD ISBU ASAGIDA IMZASI BULUNAN HAKKINDA DAVA AV AVUKAT BAROSU BARO SICIL ISIMLI KISIYE TURKIYE CUMHURIYETI YETKILISI MAH CAD SK SOK NO OLDUGUNU BILDIREN OKURYAZAR DOGUM TARIHI OLAN YERI KISILERE"
    .split(" "),
);

function cleanName(raw: string, company = false): string {
  const t = raw.replace(/[|_"“”'`’]/g, " ").replace(/[^\p{L}.&\- ]+/gu, " ").replace(/\s+/g, " ").trim();
  const words = t.split(" ").map((w) => w.replace(/^[-.&]+|[-&]+$/g, "")).filter(Boolean);
  const bad = (w: string) => NOT_NAME.has(asciiUp(w).replace(/[.\-]+$/, "")) || (!company && w.replace(/\./g, "").length < 2);
  if (!company) {
    // Text that follows a name in running sentences: "AYŞE KAYA adına", "baba adı", "Odunluk Mah."
    const cut = words.findIndex((w) => /^(KENDI|ADINA|BABA|NOTERLIKTE|HUZURUMDA|OLDUGU|ANLASILAN|MAH|MAHALLESI|CAD|CADDESI|SOK|SOKAK)$/.test(asciiUp(w).replace(/\.+$/, "")));
    if (cut >= 0) words.splice(cut);
  }
  while (words.length && bad(words[0])) words.shift();
  while (words.length && bad(words[words.length - 1])) words.pop();
  return words.join(" ");
}

const COMPANY = /(ANONIM\s*SIRKETI?|LIMITED\s*SIRKETI?|\bA\s*\.\s*S\s*\.|\bLTD\s*\.?\s*STI\b\.?|KOLLEKTIF\s*SIRKETI|KOMANDIT\s*SIRKETI|KOOPERATIFI|DERNEGI|VAKFI)/;

function looksLikeName(n: string): boolean {
  const all = n.split(" ");
  const words = all.filter((w) => w.replace(/\./g, "").length >= 2);
  // OCR debris like "Ab Dur Rah Ma N" is mostly tiny fragments.
  if (all.filter((w) => w.replace(/\./g, "").length <= 2).length > 1) return false;
  return words.length >= 2 && words.length <= 6 && n.length <= 70;
}

function between(u: string, re: RegExp, from: number, to: number): RegExpExecArray | null {
  const r = new RegExp(re.source, re.flags.replace("g", ""));
  const m = r.exec(u.slice(from, to));
  if (m) m.index += from;
  return m;
}

/** Group `group` of the match, cut from the original text (keeps Turkish letters and case). */
function slice(orig: string, m: RegExpExecArray, group: number): string {
  const start = m.index + m[0].indexOf(m[group]);
  return orig.slice(start, start + m[group].length);
}

function grab(u: string, orig: string, re: RegExp, from: number, to: number, group = 1): string | undefined {
  const m = between(u, re, from, to);
  return m ? slice(orig, m, group).trim() : undefined;
}

function formatPhone(d: string): string {
  return `0${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6, 8)} ${d.slice(8, 10)}`;
}

function normDate(s: string): string {
  const [d, m, y] = s.split(/[./-]/);
  return `${d.padStart(2, "0")}.${m.padStart(2, "0")}.${y}`;
}

const companyName = (s: string) => tt(cleanName(s.replace(/^.*(?:bulunan|[üu]nvanl[ıi])\s+/is, ""), true).replace(/\s*\.\s*/g, ". ").replace(/\.\s+(?=[A-Za-zÇĞİÖŞÜçğıöşü]\.)/g, "."));

// ---- lawyers ---------------------------------------------------------------

/** A T.C. number belongs to a lawyer when "Av." or the bar sits right next to it. */
function isLawyerTc(f: string, u: string, t: Hit): boolean {
  const before = f.slice(Math.max(0, t.start - 70), t.start);
  const lineBefore = u.slice(Math.max(0, t.start - 45), t.start).split("\n").pop()!;
  const after = f.slice(t.end, t.end + 45);
  if (/^\W*T\W*C\W*KIMLIK\W*NUMARAL\w*\W*A[VY]\b/.test(after)) return true;
  if (/\bA[VY]\s*[.,]\s*(?:[A-Z]{2,}\s+){1,4}$/.test(before) || /\bAV\s+(?:[A-Z]{2,}\s+){1,4}$/.test(before)) return true;
  if (/BARO/.test(lineBefore)) return true;
  return false;
}

// ---- per-person fields ------------------------------------------------------

function personFields(u: string, orig: string, from: number, to: number, p: Person) {
  const addr =
    grab(u, orig, /(?:IKAMETGAH\s*)?ADRES(?:I)?\s*[:;]\s*([^\n]{8,200}?)(?=\s*(?:\n|T\s*\.?\s*C\s*\.?\s*K|TEL|GSM|VEKIL|DOGUM|BABA|$))/, from, to) ??
    (() => {
      const m = between(u, /\s(ADRESINDE)/, from, to);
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
  const bd = between(u, /(?:DOGUM\s*TARIHI|D\s*\.\s*T\s*\.?|DOGUMLU)\s*[:;]?\s*(\d{1,2}[./-]\d{1,2}[./-](?:19|20)\d{2})/, from, to);
  if (bd) p.birthDate = normDate(bd[1]);
  const fa = grab(u, orig, /BABA\s*ADI\s*[:;]?\s*([A-Z]{2,20})\b/, from, to);
  if (fa) p.fatherName = tt(fa);
  const vn = between(u, /VERGI\s*(?:KIMLIK\s*)?(?:NO|NUMARASI)\s*[:;]?\s*(\d{10})(?!\d)/, from, to);
  if (vn) p.vergiNo = vn[1];
}

/** Finds the person's name inside one stretch of the "vekalet veren" text. */
function nameIn(u: string, orig: string, from: number, to: number, tc?: Hit): { name: string; company: boolean } | undefined {
  const full = grab(u, orig, /ADI\s*(?:VE\s*)?SOYADI\s*[:;]\s*([A-Z .]{4,60}?)(?=\s*(?:\n|T\s*\.?\s*C|,|BABA|DOGUM|ADRES|$))/, from, to);
  if (full && looksLikeName(cleanName(full))) return { name: cleanName(full), company: false };
  const ad = grab(u, orig, /(?<!SOY)ADI\s*[:;]\s*([A-Z ]{2,40}?)(?=\s*(?:\n|SOYADI|,|$))/, from, to);
  const soyad = grab(u, orig, /SOYADI\s*[:;]\s*([A-Z]{2,30})/, from, to);
  if (ad && soyad) return { name: cleanName(`${ad} ${soyad}`), company: false };

  const seg = u.slice(from, to);
  const cm = COMPANY.exec(seg);
  if (cm && cm.index < 220) {
    const head = seg.slice(0, cm.index + cm[0].length);
    const startAt = Math.max(head.lastIndexOf("\n", cm.index - 1), head.lastIndexOf(":", cm.index - 1), head.lastIndexOf(";", cm.index - 1)) + 1;
    const n = cleanName(orig.slice(from + startAt, from + cm.index + cm[0].length));
    if (n.length >= 4) return { name: n, company: true };
  }

  // Name and number on one line: "VEKİL EDEN : AHMET YILMAZ 12345678901"
  if (tc) {
    const lineStart = Math.max(from, u.lastIndexOf("\n", tc.start - 1) + 1);
    const portion = u.slice(lineStart, tc.start);
    if (!/ADRESINDE|OTURAN|MUKIM|IKAMET|NUMARAL/.test(portion)) {
      // Wide gaps separate page columns (noter staff names sit in the left margin).
      const col = orig.slice(lineStart, tc.start).replace(/^.*[:;]/, "").trimEnd().split(/ {2,}/).pop() ?? "";
      const words = cleanName(col).split(" ");
      const last = words.slice(-5).join(" ");
      if (looksLikeName(last)) return { name: last, company: false };
    }
  }

  // Labelled block: the name is the first thing after the label.
  const first = seg.replace(/^[\s:;.\-–—_1-9)]*/, "");
  const off = seg.length - first.length;
  const stop = /(T\s*\.?\s*C\s*\.?\s*(KIMLIK|NO|NUMARA)|\bTC\b|KIMLIK|VERGI|MERSIS|ADRES|TEL\b|TELEFON|GSM|DOGUM|BABA|ANNE|NUFUS|\d|\(|,|;|\n)/.exec(first);
  const cand = cleanName(orig.slice(from + off, from + off + (stop ? stop.index : Math.min(first.length, 60))));
  if (looksLikeName(cand)) return { name: cand, company: false };

  // Running text: the longest run of upper-case words next to the number, in the original letters.
  if (tc) {
    const text = orig.slice(Math.max(from, tc.start - 160), Math.min(to, tc.end + 160));
    let best = "";
    for (const m of text.matchAll(/(?:[A-ZÇĞİÖŞÜ]{2,}(?:\.|\s)+){1,5}[A-ZÇĞİÖŞÜ]{2,}/g)) {
      const n = cleanName(m[0]);
      if (looksLikeName(n) && n.length > best.length) best = n;
    }
    if (best) return { name: best, company: false };
  }
  return undefined;
}

// ---- the document -----------------------------------------------------------

let docLoc: "tr" | "en" = "tr";
const tt = (s: string) => titleTr(s, docLoc);

export function parseVekaletname(text: string): Vekaletname {
  // Wide gaps (page columns) become two spaces, other runs one: column breaks stay visible.
  const orig = text.replace(/\r/g, "").replace(/[ \t\u00a0]+/g, (m) => (m.length >= 3 ? "  " : " "));
  docLoc = /[ÇĞİÖŞÜçğıöşü]/.test(orig) ? "tr" : "en";
  const u = asciiUp(orig);
  const f = u.replace(/\n/g, " "); // same length, for sentences that wrap
  const out: Vekaletname = { isVekaletname: false, people: [] };

  const signals = [/VEKALETNAME/, /VEKALET\s*VEREN/, /VEKIL\s*TAYIN/, /VEKIL\s*EDEN/, /AHZU?\s*-?\s*I?\s*KABZ/, /VEKALETI?\s*VERIYORUM|VEKALETIMI/, /NOTERLIGI|NOTERI\b/, /AVUKATLIK\s*KANUNU/, /BAROSU/, /LEH\s*VE\s*ALEYH/];
  const score = signals.reduce((n, r) => n + (r.test(f) ? 1 : 0), 0);
  out.isVekaletname = (/VEKALETNAME|VEKALET\s*VEREN|VEKIL\s*TAYIN|VEKIL\s*EDEN|VEKILLER/.test(f) && score >= 2) || score >= 4;
  if (!out.isVekaletname) return out;

  // The vekaletname's own date sits in the header: "Tarih: 08/09/2021". Birth and ID expiry dates are not it.
  const dated = between(f, /(?<!DOGUM\s|GECERLILIK\s)(?:TARIH|DUZENLEME\s*TARIHI)\s*[:;]\s*(\d{1,2}[./-]\d{1,2}[./-](?:19|20)\d{2})/, 0, f.length);
  if (dated) out.date = normDate(dated[1]);
  const noter = between(f, /\b([A-Z]{3,})\s+(\d{1,3})\s*\.?\s*NOTER(?:LIGI|I)\b/, 0, f.length);
  if (noter) out.noter = `${tt(slice(orig, noter, 1))} ${noter[2]}. Noterliği`;
  const yev = between(f, /YEV(?:MIYE)?\s*\.?\s*(?:NO|NUMARASI|NUMARA|SAYI)?\s*[.:;]?\s*(\d{3,7})(?!\d)/, 0, f.length);
  if (yev) out.yevmiye = yev[1];

  const tcs = findTcs(u);
  const lawyer = new Set(tcs.filter((t) => isLawyerTc(f, u, t)).map((t) => t.value));
  out.lawyerTcs = [...lawyer];
  const seen = new Set<string>();
  const push = (p: Person) => {
    if (p.tc && lawyer.has(p.tc)) return;
    const key = p.tc ?? p.vergiNo ?? nameKey(p.name);
    if (!key || seen.has(key)) return;
    const same = out.people.find((q) => p.name && q.kind === p.kind && nameKey(q.name) === nameKey(p.name));
    if (same) { same.tc ??= p.tc; same.vergiNo ??= p.vergiNo; return; }
    seen.add(key);
    out.people.push(p);
  };

  // 1) The notary's approval text: the most reliable source.
  const companies: Person[] = [];
  for (const m of f.matchAll(/(\d{10})\s*VERGI\s*NUMARAL\S*\s+(.{4,240}?(?:ANONIM\s*SIRKETI|LIMITED\s*SIRKETI|\bLTD\s*\.?\s*STI\b\.?|\bA\s*\.\s*S\s*\.|KOOPERATIFI))/g)) {
    const name = companyName(slice(orig, m as RegExpExecArray, 2));
    if (name.length >= 4) companies.push({ name, kind: "şirket", vergiNo: m[1] });
  }
  const signers: Person[] = [];
  for (const m of f.matchAll(/(\d{11})\s*T\s*\.?\s*C\s*\.?\s*KIMLIK\s*NUMARAL\S*\s+(?!A[VY]\b)((?:[A-Z]{2,}\s*){1,5}?)(?:ISIMLI|ADLI|,|\bVE\b)/g)) {
    if (!validTc(m[1]) || lawyer.has(m[1])) continue;
    const name = cleanName(slice(orig, m as RegExpExecArray, 2));
    if (looksLikeName(name)) signers.push({ name: tt(name), kind: "kişi", tc: m[1] });
  }
  // Header "VEKİL EDEN : X LİMİTED ŞİRKETİ 1234567890" (companies without the approval text).
  for (const m of u.matchAll(/VEKIL\s*EDEN(?:LER)?[^\S\n]*\W{0,6}([^\n]{4,200}?(?:ANONIM\s*SIRKETI|LIMITED\s*SIRKETI|\bLTD\s*\.?\s*STI\b\.?|\bA\s*\.\s*S\s*\.))\W{0,4}(\d{10})?(?!\d)/g)) {
    const name = companyName(slice(orig, m as RegExpExecArray, 1));
    if (name.length >= 4 && !/VEKIL|BARO/.test(asciiUp(name))) companies.push({ name, kind: "şirket", vergiNo: m[2] });
  }
  if (companies.length || signers.length) {
    // A company's authorised signer is a client in their own right only when they also act for themselves.
    const forSelf = /KENDI\s*ADINA\s*ASALETEN|SAHSIM\s*ADINA|SAHSIMIZ\s*ADINA/.test(f);
    for (const c of companies) push(c);
    if (!companies.length || forSelf) {
      for (const s of signers) {
        personFields(u, orig, 0, u.length, s);
        delete s.vergiNo;
        push(s);
      }
    }
    // Fill the header address for a single giver.
    const hdr = between(u, /VEKIL\s*EDEN(?:LER)?|VEKALET\s*VEREN(?:LER)?/, 0, u.length);
    if (hdr && out.people.length === 1 && !out.people[0].address) {
      const lineEnd = u.indexOf("\n", hdr.index);
      const next = lineEnd >= 0 ? orig.slice(lineEnd + 1, u.indexOf("\n", lineEnd + 1) >>> 0).trim() : "";
      if (/\b(MAH|CAD|SK|SOK|NO)\b/.test(asciiUp(next)) && next.length < 160) out.people[0].address = next.replace(/\s+/g, " ");
    }
    if (out.people.length) return out;
  }

  // 2) Labelled blocks: from a "vekalet veren" label to the lawyer's label.
  const VEREN = /(VEKALET\s*VEREN(?:LER)?|VEKALETI\s*VEREN(?:LER)?|VEKIL\s*EDEN(?:LER)?|MUVEKKIL(?:LER)?|VEKALET\s*EDEN(?:LER)?|TEMSIL\s*OLUNAN|AZLEDEN)\s*(?:\([^)]{0,40}\))?[\s—–\-_.]*[:;]?/g;
  const VEKIL = /(?<![A-Z])(VEKIL(?:LER)?(?:I|LERI)?|VEKALET\s*ALAN|VEKIL\s*OLAN|AVUKAT(?:LAR)?(?:I|LARI)?)(?!\s*EDEN)\s*(?:\([^)]{0,40}\))?\s*[:;\n]/g;
  const verenLabels = [...u.matchAll(VEREN)];
  const vekilLabels = [...u.matchAll(VEKIL)].filter((k) => !verenLabels.some((v) => v.index === k.index));
  let blocks: [number, number][] = [];
  for (const v of verenLabels) {
    const s = v.index! + v[0].length;
    const nextVekil = vekilLabels.find((k) => k.index! > s);
    blocks.push([s, Math.min(nextVekil?.index ?? u.length, s + 1400)]);
  }
  if (!blocks.length) {
    const firstVekil = vekilLabels[0]?.index ?? -1;
    const avIdx = u.search(/\bAV\s*\.|BAROSU/);
    blocks = [[0, firstVekil > 200 ? firstVekil : avIdx > 200 ? avIdx : u.length]];
  }
  const vekilRanges: [number, number][] = vekilLabels.map((k) => {
    const nextVeren = verenLabels.find((v) => v.index! > k.index!);
    return [k.index!, Math.min(nextVeren?.index ?? u.length, k.index! + 600)];
  });
  const inVekil = (i: number) => vekilRanges.some(([a, b]) => i >= a && i < b);

  for (const [bs, be] of blocks) {
    const blockTcs = tcs.filter((t) => t.start >= bs && t.end <= be && !inVekil(t.start) && !lawyer.has(t.value));
    let parts: [number, number, Hit | undefined][] = [];
    const enumerated = [...u.slice(bs, be).matchAll(/(?:^|\n)\s*\d\s*[-.)]\s+/g)].map((m) => bs + m.index!);
    if (enumerated.length >= 2) {
      enumerated.forEach((s, i) => {
        const e = enumerated[i + 1] ?? be;
        parts.push([s, e, blockTcs.find((t) => t.start >= s && t.end <= e)]);
      });
    } else if (blockTcs.length >= 2) {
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
      const p: Person = { name: found ? (found.company ? companyName(found.name) : tt(found.name)) : "", kind: found?.company ? "şirket" : "kişi" };
      if (tc && !found?.company) p.tc = tc.value;
      personFields(u, orig, s, e, p);
      push(p);
    }
  }
  // A name with no number next to one with a number is nearly always the same giver, misread.
  if (out.people.some((p) => p.tc)) out.people = out.people.filter((p) => p.tc || p.vergiNo || p.kind === "şirket");
  return out;
}
