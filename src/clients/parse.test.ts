import { describe, expect, it } from "vitest";
import { parseVekaletname, validTc, titleTr } from "./parse";

// Invented people; the T.C. numbers only pass the checksum, they belong to nobody.
const TC1 = "10000000146";
const TC2 = "12345678950";

describe("validTc", () => {
  it("accepts checksum-valid numbers only", () => {
    expect(validTc(TC1)).toBe(true);
    expect(validTc(TC2)).toBe(true);
    expect(validTc("12345678901")).toBe(false);
    expect(validTc("02345678950")).toBe(false);
  });
});

describe("parseVekaletname", () => {
  it("reads a labelled noter vekaletnamesi", () => {
    const t = `T.C.
BEYOĞLU 12. NOTERLİĞİ
VEKÂLETNAME
Yevmiye No: 18452        Tarih: 03.04.2025
VEKALET VEREN : AHMET YILMAZ, T.C. Kimlik No: ${TC1}
Adres: Cihangir Mah. Sıraselviler Cad. No:12 D:4 Beyoğlu/İSTANBUL
Tel: 0532 111 22 33
VEKİL : Av. Mehmet Demir, İstanbul Barosu sicil no 45678, Kuloğlu Mah. İstiklal Cad. No:5 Beyoğlu
Yukarıda adı geçen avukatı vekil tayin ettim. Ahzu kabza, sulh ve ibraya yetkili olarak...`;
    const r = parseVekaletname(t);
    expect(r.isVekaletname).toBe(true);
    expect(r.noter).toBe("Beyoğlu 12. Noterliği");
    expect(r.yevmiye).toBe("18452");
    expect(r.date).toBe("03.04.2025");
    expect(r.people).toHaveLength(1);
    expect(r.people[0]).toMatchObject({
      name: "Ahmet Yılmaz",
      kind: "kişi",
      tc: TC1,
      phone: "0532 111 22 33",
      address: "Cihangir Mah. Sıraselviler Cad. No:12 D:4 Beyoğlu/İSTANBUL",
    });
  });

  it("reads running-text style with the name after the number", () => {
    const t = `KADIKÖY 3. NOTERLİĞİ
VEKALETNAME
Caferağa Mahallesi Moda Caddesi No:7 Kadıköy İstanbul adresinde oturan, ${TC2} T.C. kimlik numaralı AYŞE NUR KAYA; İstanbul Barosu avukatlarından Av. Zeynep Ak'ı vekil tayin ettim.
Ahz-ı kabza yetkilidir. Tarih: 12/11/2024`;
    const r = parseVekaletname(t);
    expect(r.isVekaletname).toBe(true);
    expect(r.people[0]).toMatchObject({ name: "Ayşe Nur Kaya", tc: TC2 });
    expect(r.people[0].address).toContain("Moda Caddesi No:7");
    expect(r.date).toBe("12.11.2024");
  });

  it("handles two givers in one document", () => {
    const t = `VEKALETNAME
VEKİL EDENLER :
1- ALİ ŞAHİN, T.C. KİMLİK NO: ${TC1}, ADRES: Atatürk Cad. No:1 Çankaya/ANKARA
2- FATMA ŞAHİN, T.C. KİMLİK NO: ${TC2}, ADRES: Atatürk Cad. No:1 Çankaya/ANKARA
VEKİL : Av. Can Er
Ankara 7. Noterliği`;
    const r = parseVekaletname(t);
    expect(r.people.map((p) => [p.name, p.tc])).toEqual([["Ali Şahin", TC1], ["Fatma Şahin", TC2]]);
  });

  it("reads a company giver and its tax number", () => {
    const t = `VEKALETNAME
VEKALET VEREN: YILMAZ İNŞAAT TAAHHÜT SANAYİ VE TİCARET A.Ş. Vergi No: 1234567890
Adına yetkili: Hasan Yılmaz T.C. ${TC1}
VEKİL: Av. Mehmet Demir
Ahzu kabza yetkili. Şişli 5. Noterliği`;
    const r = parseVekaletname(t);
    expect(r.people[0]).toMatchObject({ kind: "şirket", vergiNo: "1234567890", name: "Yılmaz İnşaat Taahhüt Sanayi Ve Ticaret A.Ş." });
    expect(r.people[0].tc).toBeUndefined();
  });

  it("tolerates OCR noise: split digits, odd spacing, lower case", () => {
    const t = `vekaletname\nvekalet  veren :  mehmet   öztürk  t.c.kimlik no : 1000 0000 146\nadresi: Kızılay Mah. 5. Sok. No 3 Çankaya / Ankara\nvekil: av. selin kara\nahzu kabz`;
    const r = parseVekaletname(t);
    expect(r.people[0]).toMatchObject({ name: "Mehmet Öztürk", tc: TC1 });
  });

  it("ignores documents that are not a vekaletname", () => {
    const r = parseVekaletname(`T.C. NÜFUS CÜZDANI\nAdı: AHMET Soyadı: YILMAZ\nT.C. Kimlik No ${TC1}`);
    expect(r.isVekaletname).toBe(false);
    expect(r.people).toEqual([]);
  });

  it("does not take the lawyer for the client", () => {
    const t = `VEKALETNAME\nVEKİL: Av. Mehmet Demir İstanbul Barosu\nVEKALET VEREN: Elif Su Aydın TC ${TC2}\nahzu kabz`;
    const r = parseVekaletname(t);
    expect(r.people.map((p) => p.name)).toEqual(["Elif Su Aydın"]);
  });
});

describe("titleTr", () => {
  it("keeps Turkish letters and company suffixes", () => {
    expect(titleTr("İSMAİL IŞIK")).toBe("İsmail Işık");
    expect(titleTr("DEMİR YAPI LTD. ŞTİ.")).toBe("Demir Yapı Ltd. Şti.");
  });
});

describe("signature line", () => {
  it("does not count the signature block as a second giver", () => {
    const t = `VEKALETNAME\nVEKALET VEREN : AYŞE NUR KAYA, T.C. Kimlik No: ${TC2}\nVEKİL : Av. Zeynep Ak\nahzu kabza yetkili\nVEKALET VEREN\nAyşe Nur Kaya`;
    expect(parseVekaletname(t).people).toHaveLength(1);
  });
});
