import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Release } from "./regel.ts";

/*
 * release.ts gegen ein echtes Git-Repository im Temp-Ordner und ein nachgebautes GitHub: offene Issues, die Pull
 * Requests mit ihren Beschreibungen und die Releases in Seiten, die nächste steht im Header `Link`.
 */

const API = "https://api.github.com";

const GEMERGT = "2026-12-10T12:00:00Z";
const VORHER = "2026-12-10T11:00:00Z";
const NACHHER = "2026-12-11T09:00:00Z";

/** Bearbeitungen wie GraphQL sie nennt: die neueste zuerst, `diff` ist der ganze Text dieser Fassung */
type Bearbeitung = { editedAt: string; diff: string | null };
type Pr = { body: string; merged_at?: string | null; bearbeitungen?: Bearbeitung[] };
type Github = { offen: number[]; prs?: Record<number, string | Pr | "nicht lesbar">; releases?: Release[][] | "nicht lesbar" };

const release = (tag_name: string, teil: Partial<Release> = {}): Release => ({ tag_name, draft: false, prerelease: false, ...teil });

const GIBT_ES_NICHT = 999;
const GELOESCHT = 998;
const GESPERRT = 997;
const alsPr = (pr: string | Pr): Pr => (typeof pr === "string" ? { body: pr } : pr);

function nachgebautesGithub({ offen, prs = {}, releases = [[]] }: Github) {
  const geschlossen: number[] = [];
  const antwort = (daten: unknown, headers: Record<string, string> = {}) =>
    new Response(JSON.stringify(daten), { status: 200, headers: { "content-type": "application/json", ...headers } });
  const fetch = async (eingabe: string | URL | Request, init: RequestInit = {}) => {
    const url = new URL(String(eingabe));
    const was = `${init.method ?? "GET"} ${url.pathname}`;
    if (was === "GET /repos/o/r/releases") {
      if (releases === "nicht lesbar") return new Response("Server Error", { status: 502 });
      const seite = Number(url.searchParams.get("page") ?? "1");
      const link = `<${API}/repos/o/r/releases?per_page=100&page=${seite + 1}>; rel="next"`;
      return antwort(releases[seite - 1] ?? [], seite < releases.length ? { link } : {});
    }
    if (was === "POST /graphql") {
      const { query, variables } = JSON.parse(String(init.body));
      const { body, merged_at = GEMERGT, bearbeitungen = [] } = alsPr(prs[variables.number]);
      // GitHub hebt die erste Fassung und die 99 neuesten auf; GraphQL gibt davon höchstens so viele, wie die Abfrage nennt
      const verlauf = bearbeitungen.length <= 100 ? bearbeitungen : [...bearbeitungen.slice(0, 99), ...bearbeitungen.slice(-1)];
      const [, seite, anzahl] = /userContentEdits\((first|last): (\d+)\)/.exec(query) ?? [];
      const nodes = seite === "last" ? verlauf.slice(-Number(anzahl)) : verlauf.slice(0, Number(anzahl));
      return antwort({ data: { repository: { pullRequest: { body, mergedAt: merged_at, userContentEdits: { nodes } } } } });
    }
    const nummer = Number(/^\/repos\/o\/r\/issues\/(\d+)(?:\/comments)?$/.exec(url.pathname)?.[1]);
    if (was === `GET /repos/o/r/issues/${nummer}`) {
      if (nummer === GIBT_ES_NICHT) return new Response("Not Found", { status: 404 });
      if (nummer === GELOESCHT) return new Response("This issue was deleted", { status: 410 });
      if (prs[nummer] === "nicht lesbar") return new Response("Server Error", { status: 502 });
      if (nummer in prs) {
        const { body, merged_at = GEMERGT } = alsPr(prs[nummer]);
        return antwort({ state: "closed", body, pull_request: { merged_at } });
      }
      return antwort({ state: offen.includes(nummer) ? "open" : "closed", body: "Umgesetzt #99" });
    }
    if (was === `POST /repos/o/r/issues/${nummer}/comments`) return nummer === GESPERRT ? new Response("Forbidden", { status: 403 }) : antwort({ id: 1 });
    if (was === `PATCH /repos/o/r/issues/${nummer}`) {
      geschlossen.push(nummer);
      return antwort({});
    }
    throw new Error(`Unerwartete Anfrage: ${was}`);
  };
  return { geschlossen, fetch };
}

describe("release.ts", () => {
  let ordner: string;
  const argv = process.argv;

  beforeEach(() => {
    ordner = mkdtempSync(join(tmpdir(), "board-release-"));
    vi.stubEnv("GIT_DIR", join(ordner, ".git"));
    vi.stubEnv("GIT_WORK_TREE", ordner);
    vi.stubEnv("GITHUB_TOKEN", "github-token");
    vi.stubEnv("GITHUB_REPOSITORY", "o/r");
    for (const wer of ["AUTHOR", "COMMITTER"]) {
      vi.stubEnv(`GIT_${wer}_NAME`, "Test");
      vi.stubEnv(`GIT_${wer}_EMAIL`, "test@example.org");
    }
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(process, "exit").mockImplementation((code) => {
      throw new Error(`process.exit(${code})`);
    });
    process.exitCode = 0;
    git(["init", "--quiet"]);
  });

  afterEach(() => {
    process.argv = argv;
    process.exitCode = 0;
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    rmSync(ordner, { recursive: true, force: true });
  });

  const git = (args: string[], input = "") => execFileSync("git", args, { encoding: "utf8", env: process.env, input });

  /** Leere Commits in dieser Reihenfolge; ein Eintrag, der wie eine Version aussieht, setzt einen Tag auf den letzten */
  function verlauf(...eintraege: string[]) {
    for (const eintrag of eintraege) {
      if (/^v\d/.test(eintrag)) git(["-c", "tag.gpgSign=false", "tag", eintrag]);
      else git(["-c", "commit.gpgSign=false", "commit", "--quiet", "--allow-empty", "-F", "-"], eintrag);
    }
  }

  async function lauf(github: Github, ...args: string[]) {
    const { geschlossen, fetch } = nachgebautesGithub(github);
    vi.stubGlobal("fetch", fetch);
    process.argv = ["bun", "release.ts", ...args];
    vi.resetModules();
    const ende = import("./release.ts");
    return { geschlossen, ende };
  }

  const ausgabe = () => vi.mocked(console.log).mock.calls.flat().join("\n");

  // wie schreibzeug v0.1.33 bis v0.1.35: die ersten beiden sind gescheitert, es gibt nur ihre Tags
  const MIT_GESCHEITERTEN = [
    "Export: PDF (#10)\n\nUmgesetzt #1",
    "v0.1.32",
    "Export: Lesezeichen (#11)\n\nUmgesetzt #2",
    "v0.1.33",
    "Export: Seitenzahlen (#12)\n\nUmgesetzt #3",
    "v0.1.34",
    "Release: Job version repariert (#13)\n\nUmgesetzt #4",
    "v0.1.35",
  ];

  it("schließt auch die Issues aus gescheiterten Releases seit dem letzten veröffentlichten", async () => {
    verlauf(...MIT_GESCHEITERTEN);
    // Das letzte veröffentlichte steht erst auf der zweiten Seite
    const releases = [[release("v0.1.35"), release("v0.1.34", { draft: true })], [release("v0.1.32")]];
    const { geschlossen, ende } = await lauf({ offen: [1, 2, 3, 4], releases }, "v0.1.35");
    await ende;
    expect(geschlossen.toSorted()).toEqual([2, 3, 4]);
  });

  it("liest auch einen Verlauf mit mehr als 1 MB Nachrichten", async () => {
    // wie haben nach v0.19.1; ohne eigene Grenze bricht execFileSync bei 1 MB ab
    verlauf("Start", "v0.19.1", "Belege: Suche (#20)\n\nUmgesetzt #5", `Kontakte: Anrede (#21)\n\n${"Zeile\n".repeat(200_000)}\nUmgesetzt #6`, "v0.20.0");
    const { geschlossen, ende } = await lauf({ offen: [5, 6] }, "v0.20.0");
    await ende;
    expect(geschlossen.toSorted()).toEqual([5, 6]);
  });

  it("vergleicht ohne veröffentlichtes Release weiter ab dem vorigen Tag", async () => {
    verlauf(...MIT_GESCHEITERTEN);
    const { geschlossen, ende } = await lauf({ offen: [1, 2, 3, 4] }, "v0.1.35");
    await ende;
    expect(geschlossen).toEqual([4]);
  });

  it("bricht ab und schließt nichts, wenn sich die Releases nicht lesen lassen", async () => {
    verlauf(...MIT_GESCHEITERTEN);
    const { geschlossen, ende } = await lauf({ offen: [1, 2, 3, 4], releases: "nicht lesbar" }, "v0.1.35");
    await expect(ende).rejects.toThrow("/repos/o/r/releases");
    expect(geschlossen).toEqual([]);
  });

  it("zeigt mit --probe auch dann etwas, ab dem vorigen Tag und mit Hinweis", async () => {
    verlauf(...MIT_GESCHEITERTEN);
    const { geschlossen, ende } = await lauf({ offen: [1, 2, 3, 4], releases: "nicht lesbar" }, "v0.1.35", "--probe");
    await ende;
    expect(ausgabe()).toContain("Releases nicht lesbar");
    expect(ausgabe()).toContain("1 umgesetzt zwischen v0.1.34 und v0.1.35");
    expect(geschlossen).toEqual([]);
  });

  it("liest die Beschreibung des Pull Requests, wenn der Squash-Commit kein Issue nennt", async () => {
    // wie abgeholt#137: der Commit nennt #128 nur im Titel, die Beschreibung sagt „Umgesetzt #128“
    verlauf("Start", "v0.2.0", "Repo: Playwright-Mitschnitte ignorieren (#128) (#137)\n\nDer Ordner wird nicht mehr committet.", "v0.3.0");
    const { geschlossen, ende } = await lauf({ offen: [128], prs: { 137: "Der Ordner steht in der .gitignore.\n\nUmgesetzt #128" } }, "v0.3.0");
    await ende;
    expect(geschlossen).toEqual([128]);
  });

  it("nimmt ohne Verweis im Commit die Beschreibung vom Merge, nicht was danach dazukam", async () => {
    // Beschreiben darf auch, wer kein Schreibrecht hat, und nach dem Merge prüft es niemand mehr
    verlauf("Start", "v0.2.0", "Doku: Tippfehler (#300)\n\nZwei Tippfehler.", "Repo: Ordner ignorieren (#301)\n\nEin Ordner.", "v0.3.0");
    const spaeter = {
      body: "Zwei Tippfehler.\n\nUmgesetzt #1, #2",
      bearbeitungen: [
        { editedAt: NACHHER, diff: "Zwei Tippfehler.\n\nUmgesetzt #1, #2" },
        { editedAt: VORHER, diff: "Zwei Tippfehler." },
      ],
    };
    const vorher = {
      body: "Ein Ordner.",
      bearbeitungen: [
        { editedAt: NACHHER, diff: "Ein Ordner." },
        { editedAt: GEMERGT, diff: "Ein Ordner.\n\nUmgesetzt #3" },
        { editedAt: VORHER, diff: "Ein Ordner.\n\nUmgesetzt #4" },
      ],
    };
    const { geschlossen, ende } = await lauf({ offen: [1, 2, 3, 4], prs: { 300: spaeter, 301: vorher } }, "v0.3.0");
    await ende;
    expect(geschlossen).toEqual([3]);
  });

  it("nimmt keine ältere Fassung, wenn die vom Merge aus dem Verlauf verdrängt oder gelöscht ist, und wird rot", async () => {
    // Eröffnet mit „Umgesetzt #1“, vor dem Merge entfernt. Danach verdrängen 99 Bearbeitungen die Fassung vom Merge
    verlauf("Start", "v0.2.0", "Doku: Tippfehler (#300)\n\nEin Fehler.", "Doku: Komma (#301)\n\nEin Komma.", "Export: PDF (#138)\n\nUmgesetzt #6", "v0.3.0");
    const eroeffnet = { editedAt: "2026-12-10T10:00:00Z", diff: "Umgesetzt #1" };
    const danach = Array.from({ length: 99 }, () => ({ editedAt: NACHHER, diff: "Umgesetzt #2" }));
    const prs = {
      138: "Umgesetzt #6",
      300: { body: "Umgesetzt #2", bearbeitungen: [...danach, { editedAt: VORHER, diff: "Ein Fehler." }, eroeffnet] },
      301: { body: "Umgesetzt #2", bearbeitungen: [{ editedAt: NACHHER, diff: "Umgesetzt #2" }, { editedAt: VORHER, diff: null }, eroeffnet] },
    };
    const { geschlossen, ende } = await lauf({ offen: [1, 2, 6], prs }, "v0.3.0");
    await ende;
    expect(geschlossen).toEqual([6]);
    expect(process.exitCode).toBe(1);
    expect(ausgabe()).toContain("#300: Beschreibung nicht lesbar");
    expect(ausgabe()).toContain("#301: Beschreibung nicht lesbar");
  });

  it("findet die Fassung vom Merge auch hinter vielen späteren Bearbeitungen", async () => {
    verlauf("Start", "v0.2.0", "Repo: Ordner ignorieren (#301)\n\nEin Ordner.", "v0.3.0");
    const danach = Array.from({ length: 98 }, () => ({ editedAt: NACHHER, diff: "Ein Ordner." }));
    const davor = [
      { editedAt: VORHER, diff: "Umgesetzt #7" },
      { editedAt: "2026-12-10T10:00:00Z", diff: "Umgesetzt #8" },
    ];
    const { geschlossen, ende } = await lauf({ offen: [7, 8], prs: { 301: { body: "Ein Ordner.", bearbeitungen: [...danach, ...davor] } } }, "v0.3.0");
    await ende;
    expect(geschlossen).toEqual([7]);
  });

  it("wählt die Fassung je Commit, auch wenn zwei Commits dieselbe Nummer tragen", async () => {
    verlauf(
      "Start",
      "v0.2.0",
      "Doku: Anleitung (#300)\n\nRefs #5",
      "Doku: Nachtrag (#300)\n\nZwei Tippfehler.",
      "Belege: Mails (#302)\n\nErster Teil.",
      "Belege: Mails, Nachtrag (#302)\n\nRefs #6",
      "v0.3.0",
    );
    const pr = (heute: string, beimMerge: string) => ({
      body: heute,
      bearbeitungen: [
        { editedAt: NACHHER, diff: heute },
        { editedAt: VORHER, diff: beimMerge },
      ],
    });
    const prs = { 300: pr("Refs #5\n\nUmgesetzt #1", "Refs #5"), 302: pr("Umgesetzt #6", "Refs #6") };
    const { geschlossen, ende } = await lauf({ offen: [1, 5, 6], prs }, "v0.3.0");
    await ende;
    expect(geschlossen).toEqual([6]);
  });

  it("schließt die übrigen Issues, wenn eines nicht existiert, und wird nur rot, wenn ein neuer Lauf helfen kann", async () => {
    // git log nennt den neuesten Commit zuerst: Das fehlende Issue kommt vor #6 an die Reihe
    verlauf("Start", "v0.2.0", "Export: PDF (#199)\n\nUmgesetzt #6", "Repo: Ordner (#200)\n\nEin Ordner.", "v0.3.0");
    const prs = { 199: "Umgesetzt #6", 200: `Umgesetzt #${GIBT_ES_NICHT}, #${GELOESCHT}` };
    const erster = await lauf({ offen: [6], prs }, "v0.3.0");
    await erster.ende;
    expect(erster.geschlossen).toEqual([6]);
    expect(process.exitCode).toBe(0);
    const zweiter = await lauf({ offen: [6, GESPERRT], prs: { ...prs, 200: `Umgesetzt #${GESPERRT}` } }, "v0.3.0");
    await zweiter.ende;
    expect(zweiter.geschlossen).toEqual([6]);
    expect(process.exitCode).toBe(1);
  });

  it("schließt nur, was der Commit mit Umgesetzt nennt, auch wenn die Beschreibung beim Merge mehr nannte", async () => {
    verlauf("Start", "v0.2.0", "Export: PDF (#138)\n\nUmgesetzt #6", "v0.3.0");
    const { geschlossen, ende } = await lauf({ offen: [6, 7], prs: { 138: "Umgesetzt #6, #7" } }, "v0.3.0");
    await ende;
    expect(geschlossen).toEqual([6]);
  });

  it("lässt schon geschlossene Issues in Ruhe, etwa bei einem neuen Lauf nach einem roten", async () => {
    verlauf("Start", "v0.2.0", "Export: PDF (#138)\n\nUmgesetzt #6", "Export: CSV (#139)\n\nUmgesetzt #7", "v0.3.0");
    const { geschlossen, ende } = await lauf({ offen: [7], prs: { 138: "Umgesetzt #6", 139: "Umgesetzt #7" } }, "v0.3.0");
    await ende;
    expect(geschlossen).toEqual([7]);
  });

  it("zählt ein nach dem Merge aus Refs gemachtes Umgesetzt weiter", async () => {
    verlauf("Start", "v0.2.0", "Belege: Mails (#302)\n\nRefs #5", "v0.3.0");
    const pr = {
      body: "Umgesetzt #5",
      bearbeitungen: [
        { editedAt: NACHHER, diff: "Umgesetzt #5" },
        { editedAt: VORHER, diff: "Refs #5" },
      ],
    };
    const { geschlossen, ende } = await lauf({ offen: [5], prs: { 302: pr } }, "v0.3.0");
    await ende;
    expect(geschlossen).toEqual([5]);
  });

  it("nimmt keine Beschreibung von einem Pull Request, der nie gemergt wurde", async () => {
    verlauf("Start", "v0.2.0", "Export: neu gebaut statt (#50)", "Export: Rest von (#51)\n\nRefs #2", "v0.3.0");
    const prs = { 50: { body: "Umgesetzt #1", merged_at: null }, 51: { body: "Umgesetzt #2", merged_at: null } };
    const { geschlossen, ende } = await lauf({ offen: [1, 2], prs }, "v0.3.0");
    await ende;
    expect(geschlossen).toEqual([]);
  });

  it("wird rot, wenn eine Beschreibung nicht lesbar ist, und schließt die übrigen Issues", async () => {
    verlauf("Start", "v0.2.0", "Repo: Ordner (#128) (#137)", "Export: PDF (#138)\n\nUmgesetzt #6", "v0.3.0");
    const github: Github = { offen: [6, 128], prs: { 137: "nicht lesbar", 138: "Umgesetzt #6" } };
    const { geschlossen, ende } = await lauf(github, "v0.3.0");
    await ende;
    expect(geschlossen).toEqual([6]);
    expect(process.exitCode).toBe(1);
    expect(ausgabe()).toContain("#137: Beschreibung nicht lesbar");
  });

  it("liest die Beschreibung auch, wenn der Commit neben Umgesetzt ein Refs nennt", async () => {
    verlauf("Start", "v0.2.0", "Belege: Mails (#302)\n\nUmgesetzt #6\nRefs #5", "v0.3.0");
    const { geschlossen, ende } = await lauf({ offen: [5, 6, 7], prs: { 302: "Umgesetzt #5, #6, #7" } }, "v0.3.0");
    await ende;
    expect(geschlossen.toSorted()).toEqual([5, 6]);
  });

  it("bleibt grün, wenn eine Beschreibung nicht lesbar ist, die nichts beitragen kann", async () => {
    // Der Commit nennt `Umgesetzt` und kein `Refs`: Aus der Beschreibung zählt dann nichts
    verlauf("Start", "v0.2.0", "Export: PDF (#138)\n\nUmgesetzt #6", "v0.3.0");
    const { geschlossen, ende } = await lauf({ offen: [6], prs: { 138: "nicht lesbar" } }, "v0.3.0");
    await ende;
    expect(geschlossen).toEqual([6]);
    expect(process.exitCode).toBe(0);
  });

  it("bleibt grün, wenn es die Nummer im Repository nicht gibt oder nur die Probe läuft", async () => {
    // Nummer aus einem anderen Repository, etwa nach dem Übernehmen seiner Commits: Ein neuer Lauf änderte nichts
    verlauf("Start", "v0.2.0", `Export: PDF (#${GIBT_ES_NICHT})`, `Export: CSV (#${GELOESCHT})`, "v0.3.0");
    await (await lauf({ offen: [] }, "v0.3.0")).ende;
    expect(process.exitCode).toBe(0);
    verlauf("Repo: Ordner (#137)", "v0.4.0");
    await (await lauf({ offen: [], prs: { 137: "nicht lesbar" } }, "v0.4.0", "--probe")).ende;
    expect(process.exitCode).toBe(0);
  });

  it("nimmt keine Beschreibung von einem Issue, dessen Nummer am Ende des Titels steht", async () => {
    // direkt auf main, ohne Pull Request: #50 ist ein Issue, in seinem Text steht „Umgesetzt #99“
    verlauf("Start", "v0.2.0", "CI: Runner festgelegt (#50)", "v0.3.0");
    const { geschlossen, ende } = await lauf({ offen: [50, 99] }, "v0.3.0");
    await ende;
    expect(geschlossen).toEqual([]);
  });
});
