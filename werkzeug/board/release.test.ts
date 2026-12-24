import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Release } from "./regel.ts";

/*
 * release.ts gegen ein echtes Git-Repository im Temp-Ordner und ein nachgebautes GitHub: offene Issues, die heutigen
 * Beschreibungen der Pull Requests und die Releases in Seiten, die nächste steht im Header `Link`.
 */

const API = "https://api.github.com";

type Github = { offen: number[]; prs?: Record<number, string>; releases?: Release[][] | "nicht lesbar" };

const release = (tag_name: string, teil: Partial<Release> = {}): Release => ({ tag_name, draft: false, prerelease: false, ...teil });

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
    const nummer = Number(/^\/repos\/o\/r\/issues\/(\d+)(?:\/comments)?$/.exec(url.pathname)?.[1]);
    if (was === `GET /repos/o/r/issues/${nummer}`) {
      if (nummer in prs) return antwort({ state: "closed", body: prs[nummer], pull_request: {} });
      return antwort({ state: offen.includes(nummer) ? "open" : "closed", body: "Umgesetzt #99" });
    }
    if (was === `POST /repos/o/r/issues/${nummer}/comments`) return antwort({ id: 1 });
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
    git(["init", "--quiet"]);
  });

  afterEach(() => {
    process.argv = argv;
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

  it("nimmt keine Beschreibung von einem Issue, dessen Nummer am Ende des Titels steht", async () => {
    // direkt auf main, ohne Pull Request: #50 ist ein Issue, in seinem Text steht „Umgesetzt #99“
    verlauf("Start", "v0.2.0", "CI: Runner festgelegt (#50)", "v0.3.0");
    const { geschlossen, ende } = await lauf({ offen: [50, 99] }, "v0.3.0");
    await ende;
    expect(geschlossen).toEqual([]);
  });
});
