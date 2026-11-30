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

// Shaped like real Turkish notary vekaletnames (stamp text in the margin, lawyers with T.C. numbers,
// the notary's approval text at the end). All names and numbers are invented.
describe("notary layout", () => {
  const CL = "20000000046", CL2 = "20000791920", AV1 = "20001583852", AV2 = "20002375784";
  const person = `T.C.
BURSA 24.                                   VEKALETNAME
NOTERLİĞİ                                                        Tarih: 18/02/2020
              VEKİL EDEN        :AYŞE DEMİR ${CL}
              VEKİL              Fatih Mah. Lale Sk. No: 5 / 4 Osmangazi/ BURSA
                                 :BURSA Barosu'na kayıtlı,
     BURSA 24. NOTERi            Av. MEHMET KAYA ${AV1}
        HASAN                    Av. ELİF KAYA ${AV2}
          YILDIRIM               Adres : Konak Mah. İzmir Yolu Cad. No:93 Nilüfer/ BURSA
                 Leh ve aleyhimde açılmış veya açılacak bilumum dava ve takiplerden dolayı beni temsile, ahzu kabza, sulh ve ibraya
münferiden mezun ve yetkili olmak üzere BURSA Barosu'na kayıtlı ${AV1} T.C. kimlik numaralı Av. MEHMET KAYA,
${AV2} T.C. kimlik numaralı Av. ELİF KAYA tarafımdan vekil tayin edildi.
Bu Onaylama işlem altındaki imzanın gösterdiği kimlik kartına göre, doğum tarihi 9/7/1962 olan, okuryazar
olduğunu bildiren ${CL} T.C. kimlik numaralı AYŞE DEMİR isimli kişiye ait olduğunu noterlikte huzurumda`;

  it("takes the giver from the notary's approval text and never the lawyers", () => {
    const r = parseVekaletname(person);
    expect(r.people).toHaveLength(1);
    expect(r.people[0]).toMatchObject({ name: "Ayşe Demir", tc: CL, kind: "kişi", birthDate: "09.07.1962" });
    expect(r.noter).toBe("Bursa 24. Noterliği");
    expect(r.date).toBe("18.02.2020");
    expect(r.lawyerTcs).toEqual(expect.arrayContaining([AV1, AV2]));
  });

  it("works when OCR dropped the Turkish letters", () => {
    const ascii = person.replace(/[ÇĞİÖŞÜ]/g, (c) => ({ Ç: "C", Ğ: "G", İ: "I", Ö: "O", Ş: "S", Ü: "U" })[c]!).replace(/[çğıöşü]/g, (c) => ({ ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u" })[c]!);
    const r = parseVekaletname(ascii);
    expect(r.people.map((p) => [p.name, p.tc])).toEqual([["Ayse Demir", CL]]);
  });

  it("finds the company and its tax number, not its signer", () => {
    const t = `VEKALETNAME  Tarih: 10/05/2021
VEKİL EDEN :YILDIZ GIDA PAZARLAMA SANAYİ VE TİCARET LİMİTED ŞİRKETİ 1234567890
            YETKİLİSİ : HAKAN YILDIZ ${CL}
VEKİL      :BURSA Barosu'na kayıtlı, Av. MEHMET KAYA ${AV1}
Münferiden temsile yetkili bulunduğum YILDIZ GIDA PAZARLAMA SANAYİ VE TİCARET LİMİTED ŞİRKETİ'nin leh ve aleyhine...
Bu Onaylama işlem altındaki imzanın 1234567890 vergi numaralı YILDIZ GIDA PAZARLAMA SANAYİ VE
TİCARET LİMİTED ŞİRKETİ adına YETKİLİSİ olarak hareket eden ${CL} T.C. kimlik numaralı HAKAN YILDIZ isimli kişiye ait`;
    const r = parseVekaletname(t);
    expect(r.people).toEqual([expect.objectContaining({ kind: "şirket", vergiNo: "1234567890", name: "Yıldız Gıda Pazarlama Sanayi Ve Ticaret Limited Şirketi" })]);
  });

  it("keeps the signer too when they also act for themselves", () => {
    const t = `VEKALETNAME
VEKİL EDENLER : HAKAN YILDIZ ${CL}
Gerek şahsım adına gerekse temsile yetkili bulunduğum YILDIZ YAPI ANONİM ŞİRKETİ unvanlı şirketin; ahzu kabza
VEKİL : Av. MEHMET KAYA ${AV1} BURSA Barosu
imzaların kendi adına asaleten, 1234567890 vergi numaralı YILDIZ YAPI ANONİM ŞİRKETİ adına YETKİLİSİ olarak
hareket eden ${CL} T.C. kimlik numaralı HAKAN YILDIZ isimli kişiye ait`;
    const r = parseVekaletname(t);
    expect(r.people.map((p) => [p.kind, p.name])).toEqual([["şirket", "Yıldız Yapı Anonim Şirketi"], ["kişi", "Hakan Yıldız"]]);
  });

  it("reads several signers in one approval sentence", () => {
    const t = `VEKALETNAME\nVEKİL EDENLER : ...\nVEKİL : Av. MEHMET KAYA ${AV1} BURSA Barosu\nahzu kabza\n${CL} T.C. kimlik numaralı AYŞE DEMİR ve ${CL2} T.C. kimlik numaralı ALİ DEMİR isimli kişilere ait olduğunu`;
    expect(parseVekaletname(t).people.map((p) => p.name)).toEqual(["Ayşe Demir", "Ali Demir"]);
  });
  it("ignores margin names in another column and words after the name", () => {
    const t = `VEKALETNAME\n            VEKİL EDENLER   : AYŞE DEMİR ${CL}\n  ZEYNEP ARSLAN                     ALİ DEMİR ${CL2}\nVEKİL : Av. MEHMET KAYA ${AV1} BURSA Barosu\nahzu kabza`;
    expect(parseVekaletname(t).people.map((p) => p.name)).toEqual(["Ayşe Demir", "Ali Demir"]);
  });
});
