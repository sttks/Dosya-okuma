import { describe, expect, it } from "vitest";
import { attachmentOf, courtType, branch, matchesFilter, withAttachments } from "./format";

describe("ekler", () => {
  it("ana evrakın altına sıralanır", () => {
    const docs = [
      { id: "D/ek:5:2", date: "2026-01-02" },
      { id: "D/ana:9", date: "2026-03-01" },
      { id: "D/ek:5:1", date: "2026-01-02" },
      { id: "D/ana:5", date: "2026-01-01" },
      { id: "D/ek:77:1", date: "2026-02-01" },
    ];
    const rows = withAttachments(docs, (a, b) => a.date.localeCompare(b.date));
    expect(rows.map((r) => [r.doc.id, r.ek])).toEqual([
      ["D/ana:5", null], ["D/ek:5:1", 1], ["D/ek:5:2", 2], ["D/ek:77:1", 1], ["D/ana:9", null],
    ]);
    expect(attachmentOf("D/ana:5")).toBeNull();
  });
});

describe("mahkeme türü ve filtre", () => {
  it("adlardan çıkarılır", () => {
    expect(courtType("İnegöl 1. İş Mahkemesi")).toBe("İş Mahkemeleri");
    expect(courtType("Bursa Bölge Adliye Mahkemesi 3. Hukuk Dairesi")).toBe("Bölge Adliye Mahkemeleri");
    expect(branch("İzmir 23. Asliye Ceza Mahkemesi")).toBe("Ceza");
    expect(branch("Bursa 2. İdare Mahkemesi")).toBe("İdari");
    expect(matchesFilter("İnegöl 1. İş Mahkemesi", "t:İş Mahkemeleri")).toBe(true);
    expect(matchesFilter("İnegöl 1. İş Mahkemesi", "b:Ceza")).toBe(false);
  });
});
