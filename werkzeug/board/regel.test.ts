import { describe, expect, it } from "vitest";
import {
  istFertigeVersion,
  kommentar,
  prNummer,
  releaseEnde,
  schliessendeStichwoerter,
  schritte,
  verweise,
  vorigeFertigeVersion,
  zielStatus,
  zuSchliessen,
} from "./regel.ts";

describe("verweise", () => {
  it("trennt Refs und Umgesetzt", () => {
    expect(verweise("Refs #12\n\nUmgesetzt #13")).toEqual({ refs: [12], umgesetzt: [13] });
  });

  it("zählt nichts aus HTML-Kommentaren, etwa aus einer Vorlage der Beschreibung", () => {
    expect(verweise("<!-- Umgesetzt #12 -->\nRefs #13")).toEqual({ refs: [13], umgesetzt: [] });
  });

  it("liest Listen mit Komma und „und“", () => {
    expect(verweise("Umgesetzt #1, #2 und #3\nRefs #4, #5")).toEqual({ refs: [4, 5], umgesetzt: [1, 2, 3] });
  });

  it("zählt ein Issue mit Refs und Umgesetzt nur als umgesetzt", () => {
    expect(verweise("Refs #7\nUmgesetzt #7")).toEqual({ refs: [], umgesetzt: [7] });
  });

  it("ignoriert Beispiele in Code", () => {
    expect(verweise("Mit `Umgesetzt #123` heißt es fertig.\n```\nRefs #9\n```\nRefs #10")).toEqual({
      refs: [10],
      umgesetzt: [],
    });
  });

  it("verlangt das Stichwort vor der Nummer", () => {
    expect(verweise("Wie in #12 besprochen, umgesetzt ist es noch nicht")).toEqual({ refs: [], umgesetzt: [] });
  });

  it("zählt ein verneintes „nicht umgesetzt #…“ nicht als umgesetzt", () => {
    expect(verweise("Noch nicht umgesetzt: #14\nNicht umgesetzt #15, #16\nUmgesetzt #17")).toEqual({ refs: [], umgesetzt: [17] });
  });

  it("zählt es auch mit ein oder zwei Wörtern zwischen „nicht“ und dem Stichwort nicht", () => {
    expect(verweise("Nicht vollständig umgesetzt #14\nnicht ganz fertig umgesetzt #15\nUmgesetzt #17")).toEqual({ refs: [], umgesetzt: [17] });
  });

  it("bleibt bei einem fernen „nicht“ im Satz davor beim Verweis", () => {
    expect(verweise("Das Board schließt nicht. Umgesetzt #18")).toEqual({ refs: [], umgesetzt: [18] });
  });

  it("nimmt einen Doppelpunkt hin und ignoriert Groß- und Kleinschreibung", () => {
    expect(verweise("umgesetzt: #5\nREFS #6")).toEqual({ refs: [6], umgesetzt: [5] });
  });
});

describe("schliessendeStichwoerter", () => {
  it.each(["Closes #1", "fixes #2", "Resolved: #3", "close Speicherstadt/haben#4", "Fixed #5"])("findet „%s“", (text) => {
    expect(schliessendeStichwoerter(text)).toHaveLength(1);
  });

  it.each(["Refs #1", "Umgesetzt #2", "Fixkosten #3", "Mit `Closes #4` schlösse GitHub das Issue", "closes the dialog"])("lässt „%s“ durch", (text) => {
    expect(schliessendeStichwoerter(text)).toEqual([]);
  });
});

describe("zielStatus", () => {
  it("rückt nach rechts", () => {
    expect(zielStatus("Geplant", "In Arbeit")).toBe("In Arbeit");
    expect(zielStatus("In Arbeit", "Im nächsten Release")).toBe("Im nächsten Release");
  });

  it("setzt eine Karte ohne Status", () => {
    expect(zielStatus(null, "Im nächsten Release")).toBe("Im nächsten Release");
  });

  it("rückt nie zurück und bleibt, wo sie ist", () => {
    expect(zielStatus("Im nächsten Release", "In Arbeit")).toBeNull();
    expect(zielStatus("Erledigt", "Im nächsten Release")).toBeNull();
    expect(zielStatus("In Arbeit", "In Arbeit")).toBeNull();
  });
});

describe("schritte", () => {
  const pr = (action: string, body: string, merged = false, state = "open") => ({
    art: "pull_request" as const,
    action,
    pull_request: { body, merged, state },
  });

  it("Zuweisung schiebt die Karte nach In Arbeit, ohne sie anzulegen", () => {
    expect(schritte({ art: "issues", action: "assigned", issue: { number: 5 } })).toEqual([{ issue: 5, ziel: "In Arbeit", hinzufuegen: false }]);
  });

  it("andere Ereignisse an Issues und Zuweisungen an PRs ändern nichts", () => {
    expect(schritte({ art: "issues", action: "labeled", issue: { number: 5 } })).toEqual([]);
    expect(schritte({ art: "issues", action: "assigned", issue: { number: 5, pull_request: {} } })).toEqual([]);
  });

  it("ein geöffneter PR schiebt alle seine Issues nach In Arbeit", () => {
    expect(schritte(pr("opened", "Refs #1\nUmgesetzt #2"))).toEqual([
      { issue: 2, ziel: "In Arbeit", hinzufuegen: false },
      { issue: 1, ziel: "In Arbeit", hinzufuegen: false },
    ]);
  });

  it("ein gemergter PR schiebt nur Umgesetzt weiter und legt fehlende Karten an", () => {
    expect(schritte(pr("closed", "Refs #1\nUmgesetzt #2", true, "closed"))).toEqual([{ issue: 2, ziel: "Im nächsten Release", hinzufuegen: true }]);
  });

  it("ein geschlossener, nicht gemergter PR ändert nichts", () => {
    expect(schritte(pr("closed", "Umgesetzt #2", false, "closed"))).toEqual([]);
  });

  it("eine Änderung an einem geschlossenen PR ändert nichts", () => {
    expect(schritte(pr("edited", "Umgesetzt #2", true, "closed"))).toEqual([]);
  });
});

describe("Release", () => {
  it("schließt nur bei einer fertigen Version", () => {
    expect(istFertigeVersion("v0.7.0")).toBe(true);
    expect(istFertigeVersion("v0.7.0-rc.1")).toBe(false);
  });

  it("findet die vorige fertige Version und überspringt Release Candidates", () => {
    const tags = ["v0.6.5", "v0.6.6", "v0.7.0-rc.1", "v0.7.0-rc.2", "v0.7.0", "v0.10.0"];
    expect(vorigeFertigeVersion(tags, "v0.7.0")).toBe("v0.6.6");
    expect(vorigeFertigeVersion(tags, "v0.10.0")).toBe("v0.7.0");
    expect(vorigeFertigeVersion(["v0.7.0"], "v0.7.0")).toBeNull();
  });

  it("zählt ab der letzten veröffentlichten Version: Tag ohne Release, Entwurf und Prerelease zählen nicht", () => {
    const tags = ["v0.1.31", "v0.1.32", "v0.1.33", "v0.1.34", "v0.1.35-rc.1", "v0.1.35", "v0.1.36"];
    const releases = [
      { tag_name: "v0.1.36", draft: false, prerelease: false },
      { tag_name: "v0.1.35-rc.1", draft: false, prerelease: false },
      { tag_name: "v0.1.34", draft: true, prerelease: false },
      { tag_name: "v0.1.33", draft: false, prerelease: true },
      { tag_name: "v0.1.31", draft: false, prerelease: false },
      { tag_name: "v0.1.32", draft: false, prerelease: false },
    ];
    expect(vorigeFertigeVersion(tags, "v0.1.35", releases)).toBe("v0.1.32");
  });

  it("zählt ab dem vorigen Tag, wenn davor nichts veröffentlicht ist", () => {
    const releases = [{ tag_name: "v0.7.0", draft: false, prerelease: false }];
    expect(vorigeFertigeVersion(["v0.6.5", "v0.6.6", "v0.7.0"], "v0.7.0", releases)).toBe("v0.6.6");
    expect(vorigeFertigeVersion(["v0.6.5", "v0.6.6", "v0.7.0"], "v0.7.0", [])).toBe("v0.6.6");
  });

  it("überspringt ein Release, dessen Tag es nicht mehr gibt", () => {
    const releases = ["v0.6.4", "v0.6.6"].map((tag_name) => ({ tag_name, draft: false, prerelease: false }));
    expect(vorigeFertigeVersion(["v0.6.4", "v0.6.5", "v0.7.0"], "v0.7.0", releases)).toBe("v0.6.4");
  });

  it("fällt bei --probe ohne vorhandenen Tag auf origin/main oder HEAD zurück", () => {
    expect(releaseEnde("v0.7.0", ["v0.6.6", "v0.7.0"], true, ["origin/main"])).toBe("v0.7.0");
    expect(releaseEnde("v0.7.0", ["v0.6.6"], true, ["origin/main"])).toBe("origin/main");
    expect(releaseEnde("v0.7.0", ["v0.6.6"], true, [])).toBe("HEAD");
    expect(releaseEnde("v0.7.0", ["v0.6.6"], false, ["origin/main"])).toBe("v0.7.0");
  });

  it("sammelt umgesetzte Issues mit ihren Pull Requests aus den Squash-Commits", () => {
    const commits = [
      "Steuern: Dezember-Vorauszahlung dem Vorjahr zuordnen (#630)\n\nUmgesetzt #583",
      "Belege: Teil 1 (#631)\n\nRefs #113",
      "Belege: Rest (#640)\n\nUmgesetzt #583, #587",
      "Release v0.7.0",
    ];
    expect(zuSchliessen(commits)).toEqual(
      new Map([
        [583, [630, 640]],
        [587, [640]],
      ]),
    );
  });

  it("zählt ein nach dem Merge gesetztes Umgesetzt aus der heutigen Beschreibung", () => {
    // wie #1419: der Commit von #1441 sagt Refs, die Beschreibung wurde danach auf Umgesetzt geändert
    const commits = ["Belege: Mails nach dem Abruf verschieben oder löschen (#1419) (#1441)\n\nRefs #1419", "Belege: Teil (#1450)\n\nRefs #113"];
    const beschreibungen = new Map([
      [1441, "Umgesetzt #1419"],
      [1450, "Refs #113"],
    ]);
    expect(zuSchliessen(commits, beschreibungen)).toEqual(new Map([[1419, [1441]]]));
    expect(zuSchliessen(commits)).toEqual(new Map());
  });

  it("schließt kein Issue, das erst nach dem Merge in die Beschreibung kam", () => {
    const commits = ["Bank: Teil 1 (#1500)\n\nRefs #1417"];
    const beschreibungen = new Map([[1500, "Umgesetzt #1417, #999"]]);
    expect(zuSchliessen(commits, beschreibungen)).toEqual(new Map([[1417, [1500]]]));
  });

  it("nimmt Umgesetzt aus der Beschreibung, wenn der Commit gar kein Issue nennt", () => {
    // wie abgeholt#137: Squash-Commit ohne die Beschreibung, #128 steht nur im Titel
    const commits = ["Repo: Playwright-Mitschnitte ignorieren (#128) (#137)\n\nDer Ordner wird nicht mehr committet."];
    const beimMerge = new Map([[137, "Umgesetzt #128\n\nRefs #131"]]);
    expect(zuSchliessen(commits, new Map(), beimMerge)).toEqual(new Map([[128, [137]]]));
    // Was erst danach in die Beschreibung kam, zählt nicht
    expect(zuSchliessen(commits, new Map([[137, "Umgesetzt #128, #1"]]), beimMerge)).toEqual(new Map([[128, [137]]]));
    expect(zuSchliessen(commits, new Map([[137, "Umgesetzt #1"]]))).toEqual(new Map());
  });

  it("schließt kein später ergänztes Issue, wenn der Commit schon eines mit Umgesetzt nennt", () => {
    const commits = ["Bank: Umsätze (#1501)\n\nUmgesetzt #1418"];
    const beschreibung = new Map([[1501, "Umgesetzt #1418, #999"]]);
    expect(zuSchliessen(commits, beschreibung, beschreibung)).toEqual(new Map([[1418, [1501]]]));
  });

  it("liest die Nummer des Pull Requests aus der ersten Zeile", () => {
    expect(prNummer("Belege: Mails (#1419) (#1441)\n\nRefs #1419")).toBe(1441);
    expect(prNummer("Release v0.7.0")).toBeNull();
  });

  it("schreibt den Kommentar mit Version, Pull Requests und Weg zum neuen Issue", () => {
    const text = kommentar("Speicherstadt/haben", "v0.7.0", 583, [630]);
    expect(text).toContain("[v0.7.0](https://github.com/Speicherstadt/haben/releases/tag/v0.7.0)");
    expect(text).toContain("umgesetzt in #630");
    expect(text).toContain("neues Issue");
    expect(text).toContain("(#583)");
  });
});
