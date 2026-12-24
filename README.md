<div align="center">

<h1>Werkbank</h1>

**Ein Ablauf für alle Projekte, egal wer mitbaut.**

Der gemeinsame Ablauf zum Mitwirken an den Projekten der [Speicherstadt](https://speicherstadt.org): dieselben Regeln
für Pull Requests, dasselbe Board und dieselben Skills für Agenten, ob mit Claude, Codex, Gemini oder ganz ohne Agent.
Entstanden in [Haben](https://github.com/Speicherstadt/haben), wo der Ablauf zuerst lief.

[![CI](https://github.com/Speicherstadt/werkbank/actions/workflows/ci.yml/badge.svg)](https://github.com/Speicherstadt/werkbank/actions/workflows/ci.yml)
[![Projekte](https://img.shields.io/badge/Projekte-12%20angeschlossen-3a9a83)](#angeschlossen)
[![Skills](https://img.shields.io/badge/Skills-14-d0683f)](#skills)

[Warum?](#warum-die-werkbank) •
[Was drin ist](#was-drin-ist) •
[Skills](#skills) •
[Ablauf](#ablauf) •
[Projekt anschließen](#ein-projekt-anschließen) •
[FAQ](#faq) •
[Entwicklung](#entwicklung)

<sub>English: the shared contribution workflow of the Speicherstadt projects: pull request rules enforced by GitHub Actions, board automation, issue claiming with <code>/übernehmen</code>, and agent skills synced into every project.</sub>

</div>

## Warum die Werkbank?

**Regeln setzt GitHub durch, nicht der Agent.**

Wenn viele mitbauen, Menschen und Agenten, braucht es Regeln, die für alle gleich gelten. Die Werkbank legt sie an
einer Stelle fest: Workflows prüfen jeden Pull Request, das Board zeigt, wer woran arbeitet, und Skills bringen
Agenten bei, wie ein Beitrag in der Speicherstadt aussieht. Jede Änderung hier wirkt sofort in allen Projekten.

**Für wen?** Für alle, die an einem Projekt der Speicherstadt mitarbeiten: wer einen Pull Request einreicht, wer ihn
prüft und wer ein Projekt betreut.

- **Gleiche Regeln überall:** Titel, Beschreibung, Tests, Doku und neue Abhängigkeiten werden in jedem Projekt gleich geprüft
- **Werkzeug egal:** Was zählt, prüfen die Workflows; ob jemand Claude, Codex, Gemini oder nur einen Editor nutzt, ist gleich
- **Offene Formate:** `AGENTS.md` lesen die meisten Agenten, Skills sind Ordner mit `SKILL.md`; wer keinen Agenten hat, liest dieselben Dateien
- **Einmal gepflegt:** Projekte rufen die Workflows von hier auf, die Skills kopiert der Sync

## Was drin ist

| Teil | Wo | Was es tut |
| --- | --- | --- |
| ✅ PR-Regeln | `.github/workflows/pr-regeln.yml`, `werkzeug/pr-regeln/` | Titel, `Umgesetzt`/`Refs` statt `Closes`, neue Abhängigkeiten nur mit Begründung, Hinweise auf Code ohne Doku, Fix ohne Test, lange Funktionen, heikle und sicherheitsrelevante Pfade, Selbstprüfung |
| 💬 Kommentar | `.github/workflows/pr-regeln-kommentar.yml` | ein Kommentar je Pull Request mit dem Ergebnis, bei jedem Push aktualisiert, auch bei Forks |
| 📋 Board | `.github/workflows/board.yml`, `werkzeug/board/` | Karten wandern mit: zugewiesen oder PR geöffnet → „In Arbeit“, gemergt → „Im nächsten Release“ |
| 🙋 Übernehmen | `.github/workflows/uebernehmen.yml` | `/übernehmen` und `/freigeben` in Issues, Erinnerung nach 14 Tagen, Freigabe sieben Tage später |
| 🏁 Issues schließen | `.github/workflows/issues-schliessen.yml` | eine fertige Version schließt die umgesetzten Issues mit Link auf das Release |
| 🤖 Skills | `skills/`, `werkzeug/skills/` | allgemeine Skills für Agenten; der Sync bringt sie per Pull Request nach `.agents/skills/` jedes Projekts, die Skill-Prüfung läuft in „PR-Regeln“ |
| 📄 Vorlagen | `vorlagen/` | Aufrufe der Workflows, `werkbank.json`, `AGENTS.md`, `CLAUDE.md`, `DESIGN.md`, `docs/mitwirken.md` |

Was nur ein Projekt betrifft, steht in seiner `.github/werkbank.json`, in seinen eigenen Skills (mindestens `checks`),
in einer optionalen `projekt.md` im Ordner eines Werkbank-Skills (bleibt beim Sync erhalten) und in seinem
`docs/mitwirken.md`. Alle Einstellungen mit Standardwert stehen in `werkzeug/konfiguration.ts`.

## Skills

| Skill | Wofür |
| --- | --- |
| `vorhaben-klaeren` | Einen Plan oder Wunsch vor dem Bauen durchfragen, bis keine Entscheidung mehr offen ist |
| `issue-schreiben` | Ein Issue in der Gliederung des Projekts: Anlass, Stand auf `main`, Vorschlag, Akzeptanzkriterien |
| `funde-sichten` | Nebenbei Gefundenes sichten: mitnehmen, verwerfen, eigenes Issue oder Sammel-Issue für Kleinigkeiten |
| `fehler-eingrenzen` | Einen Fehler eingrenzen: erst eine Prüfung, die genau auf ihm rot wird, dann die Ursache |
| `beitrag` | Eine Änderung als Pull Request einreichen: Branch oder Fork, Commits, Titel, Beschreibung, Screenshots |
| `beitrag-pruefen` | Einen Pull Request vor dem Review prüfen: gewollt, nach den Quellen richtig, einfachste Lösung, nach den Regeln |
| `tdd-review` | Unabhängiges Review, das nur Fehler mit fehlschlagendem Test meldet und bis grüner CI behebt |
| `sicherheit-pruefen` | Sicherheitsprüfung mit Angriffstest, parallel zum Review bei Eingängen von außen, Rechten, Geheimnissen |
| `doku-pruefen` | Prüfung der Markdown-Dateien: statt `tdd-review` bei reiner Doku, parallel dazu bei Code und Markdown |
| `design-pruefen` | Oberfläche mit zwei getrennten Sichten prüfen: UX-Kritik und technische Prüfung |
| `fork-pushen` | Eigene Commits sicher auf den Fork einer anderen Person pushen |
| `prs-abarbeiten` | Offene Pull Requests als Maintainer nacheinander abarbeiten, vom einfachsten Merge an |
| `board-pflegen` | Neue Issues einordnen, offene Gespräche und Übernahme-Wünsche finden, Karten aufräumen |
| `release` | Eine neue Version veröffentlichen und prüfen, dass Artefakte, Release und geschlossene Issues stimmen |

## Ablauf

So kommt eine Änderung in ein Projekt:

1. **Aufgabe suchen:** auf dem Board des Projekts, etwa mit dem Label `einstieg`, und im Issue `/übernehmen` kommentieren.
2. **Bauen und einreichen:** mit Tests und Doku, Titel `Bereich: was sich ändert (#12)`, in der Beschreibung `Umgesetzt #12` oder `Refs #12`.
3. **Prüfen:** „PR-Regeln“ und die CI des Projekts laufen bei jedem Push, das Ergebnis steht als Kommentar im Pull Request. Welche Prüfungen durch frische Agenten dazukommen, nennt „PR-Regeln“ nach den geänderten Dateien, auch lokal vor dem Push.
4. **Mergen:** ein Mensch merged, nur per Squash. Die Karte wandert nach „Im nächsten Release“.
5. **Veröffentlichen:** Mit der nächsten Version schließen sich die umgesetzten Issues mit Link auf das Release.

Ein echtes Beispiel Schritt für Schritt: [Agentic Engineering bei Haben](https://haben.app/agentic-engineering.html).

## Ein Projekt anschließen

1. **Workflows:** `vorlagen/workflows/pr-regeln.yml`, `pr-regeln-kommentar.yml`, `board.yml` und `uebernehmen.yml`
   nach `.github/workflows/` kopieren; `release-issues.yml` als Job in den eigenen Release-Workflow.
2. **Einstellungen:** `vorlagen/werkbank.json` nach `.github/werkbank.json`, Board-Nummer und Links eintragen, dazu
   was abweicht. Unbekannte Schlüssel sind ein Fehler.
3. **Doku und Agenten:** `vorlagen/AGENTS.md`, `vorlagen/CLAUDE.md`, `vorlagen/DESIGN.md` (bei Projekten mit
   Oberfläche) und `vorlagen/mitwirken.md` (nach `docs/`) übernehmen und die Platzhalter füllen. Einen eigenen Skill
   `checks` mit den Prüfbefehlen des Projekts unter `.agents/skills/checks/` anlegen und `.claude/skills` als Verweis
   auf `../.agents/skills`.
4. **Skills:** das Projekt in `verteilung.json` eintragen; der nächste Lauf von „Skills verteilen“ öffnet dort einen
   Pull Request.
5. **Auf GitHub** (braucht Admin-Rechte):
    - Ruleset für `main`: Pull Request nötig, Check `pr-regeln / pr-regeln` und die eigene CI nötig, nur Squash-Merge.
    - Repository-Einstellung: Squash-Commit mit Titel und Beschreibung des Pull Requests.
    - Board (Project der Organisation) mit dem Feld „Status“ und den Spalten Später, Geplant, In Arbeit, Im nächsten
      Release, Erledigt; der Workflow des Boards „Item closed“ setzt „Erledigt“.
    - Labels `fehler`, `wunsch`, `frage`, `technik`, `doku`, `einstieg`.
    - Secret `PROJECT_TOKEN` (klassisches Token mit Scope `project`) im Projekt oder in der Organisation.
    - In der Werkbank: Secret `SKILLS_TOKEN` (Schreibrecht auf Inhalte und Pull Requests der Projekte).

> [!IMPORTANT]
> Ohne das Ruleset aus Schritt 5 lässt sich auch ohne grüne Prüfung mergen. Erst das Ruleset macht aus den
> PR-Regeln eine Pflicht.

### Angeschlossen

[Schreibzeug](https://github.com/Speicherstadt/schreibzeug) (Pilot), [Belegt](https://github.com/Speicherstadt/belegt),
[Kontext](https://github.com/Speicherstadt/kontext), [Fixpunkt](https://github.com/Speicherstadt/fixpunkt),
[Stellwerk](https://github.com/Speicherstadt/stellwerk), [Soll](https://github.com/Speicherstadt/soll),
[Kennwort](https://github.com/Speicherstadt/kennwort), [Steuerzentrale](https://github.com/Speicherstadt/steuerzentrale),
[Abgeholt](https://github.com/Speicherstadt/abgeholt), [Verzweigt](https://github.com/Speicherstadt/verzweigt),
[Bausteine](https://github.com/Speicherstadt/bausteine) und [Haben](https://github.com/Speicherstadt/haben).
Haben AT folgt über den Merge von Haben.

## Lokal vor dem Push

Dieselben Prüfungen wie im Pull Request, vorher auf dem eigenen Rechner:

```sh
git clone --depth 1 https://github.com/Speicherstadt/werkbank ../werkbank && (cd ../werkbank && bun install)
bun ../werkbank/werkzeug/pr-regeln/pruefen.ts --titel "Bereich: was sich ändert (#12)" --beschreibung beschreibung.md
bun ../werkbank/werkzeug/skills/pruefen.ts
```

## FAQ

<details>
<summary><b>Muss ich einen Agenten benutzen?</b></summary>

Nein. Die Regeln prüfen die Workflows, nicht der Agent. Die Skills sind Markdown-Dateien und lesen sich auch als
Anleitung für Menschen.
</details>

<details>
<summary><b>Warum <code>Umgesetzt</code> und <code>Refs</code> statt <code>Closes</code>?</b></summary>

`Closes` würde das Issue schon beim Merge schließen. Hier schließt es erst die fertige Version, mit Link auf das
Release, damit man sieht, ab wann die Änderung bei den Nutzern ankommt.
</details>

<details>
<summary><b>Was, wenn ein Projekt eine Regel anders braucht?</b></summary>

Dafür gibt es `.github/werkbank.json`: Grenzen wie `funktionMax`, heikle Pfade, Ausnahmen. Was darüber hinaus nur ein
Projekt betrifft, steht in seinen eigenen Skills, in einer optionalen `projekt.md` im Ordner eines Werkbank-Skills und
in seinem `docs/mitwirken.md`.
</details>

<details>
<summary><b>Wo ist der Unterschied zu Bausteine und Workflows?</b></summary>

Die Werkbank regelt, **wie wir zusammenarbeiten**. [Bausteine](https://github.com/Speicherstadt/bausteine) enthält
**Code**, den mehrere Apps zur Laufzeit brauchen. [Workflows](https://github.com/firsttris/workflows) regelt,
**wie gebaut und veröffentlicht wird**: Images, Releases, Screenshots, Renovate.
</details>

## Entwicklung

[![TypeScript](https://img.shields.io/badge/TypeScript-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Bun](https://img.shields.io/badge/Bun-000000?logo=bun&logoColor=white)](https://bun.sh)
[![GitHub Actions](https://img.shields.io/badge/GitHub%20Actions-2088ff?logo=githubactions&logoColor=white)](https://docs.github.com/actions)

```sh
bun install
bun run lint
bun run test
```

Jede Änderung wirkt sofort in allen Projekten, die `@main` aufrufen. Regeln für Agenten in [`AGENTS.md`](AGENTS.md).

**Noch offen:**

- `bun.lock` liegt inzwischen im Repo; `ci.yml` und `pr-regeln.yml` installieren aber noch ohne `--frozen-lockfile`.
- Projekte rufen `@main` auf. Sobald sich die Werkbank seltener ändert, Tags (`v1`) und Aufrufe mit `@v1`.

## Mitwirken

Eine Regel, die fehlt oder stört, gern als Issue. Änderungen laufen nach denselben Regeln wie überall: Pull Request,
„PR-Regeln“ grün, Review, Merge per Squash.

---

<div align="center">

Die Projekte, für die die Werkbank gebaut ist: **[speicherstadt.org](https://speicherstadt.org)**

<sub>© Tristan Teufel und Mitwirkende</sub>

</div>
