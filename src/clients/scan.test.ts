import { describe, expect, it } from "vitest";
import { buildClients, editClient, matchesParties, planReads } from "./scan";
import { emptyStore, type ClientFile } from "./types";

const f = (rel: string, kind: ClientFile["kind"] = "pdf"): ClientFile => {
  const parts = rel.split("/");
  return { rel, group: parts.length > 1 ? parts[0] : "", name: parts[parts.length - 1], kind, size: 10, mtime: 1 };
};

describe("planReads", () => {
  it("reads named vekaletnames, otherwise a few papers per client folder", () => {
    const files = [f("Ali Can/vekaletname.pdf"), f("Ali Can/kimlik.jpg", "image"), f("Ece Su/scan1.jpg", "image"), f("Ece Su/scan2.pdf"), f("gevşek.pdf")];
    expect(planReads(files, {}).map((x) => x.rel)).toEqual(["Ali Can/vekaletname.pdf", "Ece Su/scan2.pdf", "Ece Su/scan1.jpg", "gevşek.pdf"]);
  });
  it("skips papers already read", () => {
    const files = [f("Ali Can/vekaletname.pdf")];
    expect(planReads(files, { "Ali Can/vekaletname.pdf": { size: 10, mtime: 1, isVek: true, people: [] } })).toEqual([]);
  });
});

describe("buildClients", () => {
  const files = [f("Ali Can/vekaletname.pdf"), f("Ali Can/dilekçe.pdf"), f("Ece Su/foto.jpg", "image"), f("vek-merve.pdf"), f("fatura.pdf")];
  const store = emptyStore();
  store.analyses = {
    "Ali Can/vekaletname.pdf": { size: 10, mtime: 1, isVek: true, people: [{ name: "Ali Can", kind: "kişi", tc: "10000000146" }], noter: "Ankara 7. Noterliği" },
    "vek-merve.pdf": { size: 10, mtime: 1, isVek: true, people: [{ name: "Merve Ak", kind: "kişi" }] },
    "fatura.pdf": { size: 10, mtime: 1, isVek: false, people: [] },
  };

  it("makes one client per person, falling back to the folder name", () => {
    const list = buildClients(files, store);
    expect(list.map((c) => [c.name, c.files.length, !!c.noVekalet])).toEqual([["Ali Can", 2, false], ["Ece Su", 1, true], ["Merve Ak", 1, false]]);
    expect(list[0]).toMatchObject({ id: "tc:10000000146", noter: "Ankara 7. Noterliği", sources: ["Ali Can/vekaletname.pdf"] });
  });

  it("keeps the user's corrections and removals across rescans", () => {
    const first = buildClients(files, store);
    const fixed = editClient(first[0], { phone: "0532 000 00 00" });
    const gone = { ...first[2], removed: true };
    const again = buildClients(files, { ...store, clients: [fixed, first[1], gone] });
    expect(again[0].phone).toBe("0532 000 00 00");
    expect(again[2].removed).toBe(true);
  });

  it("keeps corrections when a folder-only client later gets its vekaletname", () => {
    const first = buildClients(files, store);
    const ece = editClient(first[1], { phone: "0555 111 11 11" });
    const s2 = { ...store, clients: [ece], analyses: { ...store.analyses, "Ece Su/foto.jpg": { size: 10, mtime: 1, isVek: true, people: [{ name: "Ece Su", kind: "kişi" as const, tc: "12345678950" }] } } };
    const again = buildClients(files, s2);
    expect(again.find((c) => c.name === "Ece Su")).toMatchObject({ tc: "12345678950", phone: "0555 111 11 11" });
  });
});

describe("matchesParties", () => {
  it("needs every word of the name", () => {
    const c = { id: "x", name: "Mehmet Kaya", kind: "kişi" as const, folder: "", sources: [], files: [] };
    expect(matchesParties(c, "MEHMET KAYA – Anadolu Lojistik A.Ş.")).toBe(true);
    expect(matchesParties(c, "Kaya – Anadolu Lojistik A.Ş.")).toBe(false);
    expect(matchesParties({ ...c, name: "Yılmaz İnşaat A.Ş.", kind: "şirket" }, "Yılmaz İnşaat A.Ş. – Demir Yapı Ltd.")).toBe(true);
  });
});

describe("lawyer numbers", () => {
  it("drops a person whose number is a lawyer's in other papers", () => {
    const files = [f("a.pdf"), f("b.pdf"), f("c.pdf")];
    const store = emptyStore();
    store.analyses = {
      "a.pdf": { size: 10, mtime: 1, isVek: true, people: [{ name: "Ali Can", kind: "kişi", tc: "10000000146" }], lawyerTcs: ["20000000046"] },
      "b.pdf": { size: 10, mtime: 1, isVek: true, people: [{ name: "Ece Su", kind: "kişi", tc: "12345678950" }], lawyerTcs: ["20000000046"] },
      "c.pdf": { size: 10, mtime: 1, isVek: true, people: [{ name: "Doğum Tarihi Olan", kind: "kişi", tc: "20000000046" }] },
    };
    expect(buildClients(files, store).map((c) => c.name)).toEqual(["Ali Can", "Ece Su"]);
  });
});
