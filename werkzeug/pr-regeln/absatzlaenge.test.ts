import { describe, expect, it } from "vitest";
import { absaetze, absatzHinweise } from "./absatzlaenge.ts";

const satz = (n: number, wort = "Wort") => Array.from({ length: n }, () => wort).join(" ");

describe("absaetze", () => {
  it("trennt Absätze an Leerzeilen und nimmt Folgezeilen in den Absatz", () => {
    expect(absaetze("Eins\nzwei\n\nDrei")).toEqual(["Eins zwei", "Drei"]);
  });

  it("zählt jeden Listenpunkt für sich, mit seinen eingerückten Folgezeilen", () => {
    expect(absaetze("- a\n  b\n- c\n1. d")).toEqual(["- a b", "- c", "1. d"]);
  });

  it("lässt Front Matter, Code, Tabellen, Überschriften und HTML weg", () => {
    const md = ["---", "title: x", "---", "# Titel", "```sh", "echo lang", "```", "| a | b |", '<img src="x">', "Text"].join("\n");
    expect(absaetze(md)).toEqual(["Text"]);
  });

  it("nimmt den Text eines Hinweiskastens ohne Zitatzeichen", () => {
    expect(absaetze("> [!NOTE]\n> Achtung")).toEqual(["[!NOTE] Achtung"]);
  });

  it("trennt im Hinweiskasten an leeren Zitatzeilen und an Listenpunkten wie außerhalb", () => {
    expect(absaetze("> [!IMPORTANT]\n> Erster Absatz.\n>\n> - a\n> - b")).toEqual(["[!IMPORTANT] Erster Absatz.", "- a", "- b"]);
  });
});

describe("absatzHinweise", () => {
  const lang = satz(101);

  it("meldet einen neuen langen Absatz, auch auf einer neuen Seite", () => {
    expect(absatzHinweise([{ file: "docs/neu.md", before: null, after: lang }], 100)).toEqual([
      { level: "warning", message: expect.stringContaining("docs/neu.md: Absatz mit 101 Wörtern") },
    ]);
  });

  it("meldet einen geänderten langen Absatz", () => {
    expect(absatzHinweise([{ file: "docs/bank.md", before: lang, after: `${lang} mehr` }], 100)).toHaveLength(1);
  });

  it("schweigt bei einem unveränderten langen Absatz, auch wenn er verschoben ist", () => {
    expect(absatzHinweise([{ file: "docs/bank.md", before: `${lang}\n\nKurz`, after: `Neu\n\n${lang}` }], 100)).toEqual([]);
  });

  it("schweigt bei einem Absatz an der Grenze, bei ADRs und außerhalb von docs/", () => {
    expect(
      absatzHinweise(
        [
          { file: "docs/bank.md", before: null, after: satz(100) },
          { file: "docs/adr/0001-x.md", before: null, after: lang },
          { file: "README.md", before: null, after: lang },
        ],
        100,
      ),
    ).toEqual([]);
  });
});
