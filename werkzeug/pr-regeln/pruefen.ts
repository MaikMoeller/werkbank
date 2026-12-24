import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { readList } from "@firsttris/checks/checks/config.ts";
import { konfigurationLaden } from "../konfiguration.ts";
import { countLines } from "@firsttris/checks/checks/file-size.ts";
import { abhaengigkeitHinweise, heiklePaketwechsel, neueAbhaengigkeiten } from "./abhaengigkeiten.ts";
import { absatzHinweise } from "./absatzlaenge.ts";
import { checksFunctions, functionLengthHints } from "./funktionslaenge.ts";
import {
  checkBody,
  checkTitle,
  checkTitleIssues,
  countWords,
  docPageHints,
  grownOldFiles,
  growthHints,
  heikelHint,
  hints,
  isBot,
  type Report,
  reviewHint,
  sicherheitHint,
} from "./regel.ts";

/*
 * Prüft einen Pull Request nach regel.ts, mit der Konfiguration des Projekts (.github/werkbank.json). Läuft im
 * wiederverwendbaren Workflow pr-regeln.yml im Repository des Projekts mit dem Ereignis aus
 * GITHUB_EVENT_PATH und der ganzen Historie (fetch-depth: 0), damit Basis und Kopf des Pull Requests da sind.
 * Verglichen wird mit der Merge-Base, nicht mit dem Stand der Basis: Liegt der Branch hinter main, zählen sonst
 * Commits und Zeilen von main mit.
 *
 * Ohne GITHUB_EVENT_PATH prüft es den Branch vor dem Push (Skill `beitrag`, Schritt 4): HEAD gegen --basis
 * (Standard origin/main, ohne fetch, damit es schnell bleibt), Titel und Beschreibung aus den Argumenten.
 * Ohne --titel bleiben Titel und Beschreibung ungeprüft. Die nötigen Prüfungen stehen
 * lokal am Ende, getrennt von dem, was vor dem Push zu beheben ist.
 */

type PullRequest = {
  number: number;
  title: string | null;
  draft?: boolean;
  author_association?: string;
  body: string | null;
  user: { login: string; type?: string };
  base: { sha: string };
  head: { sha: string };
};

const k = konfigurationLaden();
const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });

function lokalerPullRequest(): PullRequest {
  const { values } = parseArgs({
    options: { titel: { type: "string" }, beschreibung: { type: "string" }, basis: { type: "string", default: "origin/main" } },
  });
  return {
    number: 0,
    title: values.titel ?? null,
    draft: true,
    body: values.beschreibung ? readFileSync(values.beschreibung, "utf8") : null,
    user: { login: "lokal" },
    base: { sha: git("rev-parse", values.basis).trim() },
    head: { sha: git("rev-parse", "HEAD").trim() },
  };
}

const lokal = !process.env.GITHUB_EVENT_PATH;
const pr: PullRequest = lokal
  ? lokalerPullRequest()
  : (JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH ?? "", "utf8")) as { pull_request: PullRequest }).pull_request;

const mergeBase = git("merge-base", pr.base.sha, pr.head.sha).trim();
const range = `${mergeBase}..${pr.head.sha}`;

const subjects = git("log", "--format=%s", range).split("\n").filter(Boolean);
const files = git("diff", "--name-only", range).split("\n").filter(Boolean);

// Zeilen der geänderten alten Dateien vorher und nachher, für den Hinweis auf gewachsene große Dateien (checks file-size)
// Nennt das Projekt die Liste, muss es sie geben: Sonst kennte die Prüfung still keine Datei als alt
const oldFiles = k.grosseDateien ? readList(k.grosseDateien, true) : [];
const linesAt = (sha: string) =>
  Object.fromEntries(
    files
      .filter((file) => oldFiles.includes(file))
      .flatMap((file) => {
        try {
          return [[file, countLines(git("show", `${sha}:${file}`))]];
        } catch {
          return []; // in diesem Stand gibt es die Datei nicht
        }
      }),
  );
const grown = grownOldFiles(linesAt(mergeBase), linesAt(pr.head.sha), oldFiles);

// Inhalt einer Datei in einem Stand; null, wenn es sie dort nicht gibt
const contentAt = (sha: string, file: string) => {
  try {
    return git("show", `${sha}:${file}`);
  } catch {
    return null;
  }
};
// Wörter der geänderten Seiten unter docs/ vorher und nachher, für den Hinweis auf zu lange Seiten
// Eine umbenannte Datei zählt vorher unter ihrem alten Namen, sonst gälte sie als neu
const renamedFrom: Record<string, string> = Object.fromEntries(
  git("diff", "--name-status", "-M", range)
    .split("\n")
    .map((line) => line.split("\t"))
    .filter(([status]) => status?.startsWith("R"))
    .map(([, from, to]) => [to, from]),
);
const changedContent = (file: string) => ({
  file,
  before: contentAt(mergeBase, renamedFrom[file] ?? file),
  after: contentAt(pr.head.sha, file),
});
const docChanges = files
  .filter((file) => /^docs\/[^/]+\.md$/.test(file))
  .flatMap((file) => {
    const change = changedContent(file);
    return change.after === null ? [] : [{ ...change, after: change.after }];
  });
const docPages = docChanges.map(({ file, before, after }) => ({ file, before: countWords(before ?? ""), after: countWords(after) }));

// Code vorher und nachher, für den Hinweis auf neue oder gewachsene lange Funktionen
const functionChanges = files
  .filter((file) => checksFunctions(file, k))
  .flatMap((file) => {
    const after = contentAt(pr.head.sha, file);
    return after === null ? [] : [{ file, before: contentAt(mergeBase, renamedFrom[file] ?? file), after }];
  });

// package.json vorher und nachher, für die Meldung neuer Abhängigkeiten
const manifests = files.filter((file) => /(^|\/)package\.json$/.test(file)).map(changedContent);
const neuePakete = neueAbhaengigkeiten(manifests);

// Nötige Prüfungen: lokal getrennt von dem, was vor dem Push zu beheben ist, im Workflow bei den Hinweisen
const pruefungen: Report[] = [
  ...reviewHint(lokal ? { ...pr, draft: false } : pr, files),
  ...sicherheitHint(
    pr,
    files,
    neuePakete.map(({ name }) => name),
    k,
  ),
];
const reports: Report[] = [
  ...(isBot(pr.user) || pr.title === null ? [] : [...checkTitle(pr.title), ...checkTitleIssues(pr.title, pr.body), ...checkBody(pr.body)]),
  ...hints(files, subjects, k),
  ...growthHints(grown, k),
  ...docPageHints(docPages, k),
  ...absatzHinweise(docChanges, k.absatzWorte),
  ...functionLengthHints(functionChanges, k),
  ...(lokal ? [] : pruefungen),
  ...heikelHint(
    files,
    k,
    manifests.flatMap((stand) => heiklePaketwechsel(stand, k)),
  ),
  ...abhaengigkeitHinweise(neuePakete, pr.body, isBot(pr.user) || pr.title === null, k),
];

if (lokal) {
  for (const { level, message } of reports) console.log(`${level === "error" ? "Fehler" : "Hinweis"}: ${message}`);
  for (const { message } of pruefungen) console.log(message);
  if (pr.title === null) console.log("Ohne --titel: Titel und Beschreibung nicht geprüft.");
} else {
  // Annotationen von GitHub Actions: erscheinen an der Prüfung und in der Zusammenfassung des Laufs
  for (const { level, message } of reports) console.log(`::${level} title=PR-Regeln::${message}`);
}
if (reports.length === 0) console.log("PR-Regeln: alles in Ordnung");

// Für den Kommentar im Pull Request (kommentar.ts): pr-regeln.yml lädt die Datei als Artefakt hoch
const ausgabe = process.env.PR_REGELN_ERGEBNIS;
if (ausgabe && !lokal) {
  mkdirSync(ausgabe, { recursive: true });
  writeFileSync(`${ausgabe}/ergebnis.json`, JSON.stringify({ pr: pr.number, headSha: pr.head.sha, reports: reports.slice(0, 50) }));
}
if (reports.some(({ level }) => level === "error")) process.exit(1);
