import { execFileSync } from "node:child_process";
import { beschreibungBeimMerge, gibtEsNicht, issueLesen, kommentieren, releasesLesen, schliessen } from "./github.ts";
import { istFertigeVersion, kommentar, prNummer, type Release, releaseEnde, verweise, vorigeFertigeVersion, zuSchliessen } from "./regel.ts";

/*
 * Schließt beim Release einer fertigen Version alle Issues, die seit der vorigen veröffentlichten fertigen Version
 * mit `Umgesetzt #…` gemergt wurden, mit einem Kommentar (wiederverwendbarer Workflow issues-schliessen.yml). Zählt
 * auch, was nur in der Beschreibung des Pull Requests steht (zuSchliessen). Ein Release Candidate schließt nichts.
 * Das Board schiebt geschlossene Karten selbst nach „Erledigt“.
 *
 *   bun werkzeug/board/release.ts v0.7.0            schließt (GITHUB_TOKEN mit issues: write)
 *   bun werkzeug/board/release.ts v0.7.0 --probe    zeigt nur, was geschlossen würde (auch vor dem Tag gegen origin/main/HEAD)
 */

const [tag, schalter] = process.argv.slice(2);
const probe = schalter === "--probe";
const repo = process.env.GITHUB_REPOSITORY ?? "";
const token = process.env.GITHUB_TOKEN ?? "";

if (!tag || !istFertigeVersion(tag)) {
  console.log(`Issues schließen: ${tag ?? "ohne Tag"} ist keine fertige Version, nichts zu tun`);
  process.exit(0);
}

const grund = (fehler: unknown) => (fehler instanceof Error ? fehler.message : fehler);

/**
 * Ein Fehler bei einem Pull Request oder Issue hält die übrigen nicht auf. Der Lauf endet aber rot, damit ihn jemand
 * neu startet: Das nächste Release sieht diese Commits nicht mehr. Gibt es die Nummer nicht, änderte ein neuer Lauf nichts.
 */
function melden(was: string, fehler: unknown): void {
  if (!probe && !gibtEsNicht(fehler)) process.exitCode = 1;
  console.log(`${was} (${grund(fehler)})`);
}

// Ohne `maxBuffer` bricht execFileSync bei 1 MB ab; die Nachrichten vieler Squash-Commits sind zusammen größer
const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8", maxBuffer: Number.POSITIVE_INFINITY });
const tags = git("tag", "--list", "v*").split("\n").filter(Boolean);
// Ohne die Releases bliebe ein gescheitertes dazwischen unbemerkt, und seine Issues blieben für immer offen. Darum
// bricht der Lauf ab, bevor er etwas schließt, und lässt sich neu starten. `--probe` ändert nichts und läuft weiter.
let releases: Release[] = [];
try {
  releases = await releasesLesen(token, repo);
} catch (fehler) {
  if (!probe) throw fehler;
  console.log(`Releases nicht lesbar, verglichen wird ab dem vorigen Tag (${grund(fehler)})`);
}
const vorher = vorigeFertigeVersion(tags, tag, releases);
if (!vorher) {
  console.log(`Issues schließen: keine fertige Version vor ${tag}, nichts zu tun`);
  process.exit(0);
}

const refs = probe && !tags.includes(tag) ? git("for-each-ref", "--format=%(refname:short)", "refs/remotes/origin/main").split("\n").filter(Boolean) : [];
const ende = releaseEnde(tag, tags, probe, refs);
const commits = git("log", "--format=%B%x00", `${vorher}..${ende}`)
  .split("\0")
  .map((nachricht) => nachricht.trim());
// Beschreibung der Pull Requests: Nicht jedes `Umgesetzt` steht im Commit (zuSchliessen, dort auch, welche Fassung
// gilt). Nur ein gemergter zählt: Die Nummer am Ende des Titels kann auch ein Issue oder ein fremder Pull Request sein.
const heute = new Map<number, string>();
const beimMerge = new Map<number, string>();
for (const nachricht of commits) {
  const pr = prNummer(nachricht);
  const { refs, umgesetzt } = verweise(nachricht);
  // Nennt der Commit nur `Umgesetzt`, trägt die Beschreibung nichts mehr bei
  if (pr === null || (refs.length === 0 && umgesetzt.length > 0)) continue;
  try {
    const gelesen = await issueLesen(token, repo, pr);
    if (!gelesen.pull_request?.merged_at) continue;
    if (refs.length === 0) beimMerge.set(pr, await beschreibungBeimMerge(token, repo, pr));
    else heute.set(pr, gelesen.body ?? "");
  } catch (fehler) {
    melden(`#${pr}: Beschreibung nicht lesbar, es zählt nur der Commit`, fehler);
  }
}
const liste = zuSchliessen(commits.filter(Boolean), heute, beimMerge);
console.log(`Issues schließen: ${liste.size} umgesetzt zwischen ${vorher} und ${ende === tag ? tag : `${tag} (${ende})`}`);

for (const [issue, prs] of liste) {
  if (probe) {
    console.log(`#${issue} (aus ${prs.map((pr) => `#${pr}`).join(", ") || "ohne PR-Nummer"})`);
    continue;
  }
  try {
    const stand = await issueLesen(token, repo, issue);
    if (stand.pull_request || stand.state !== "open") {
      console.log(`#${issue}: ${stand.pull_request ? "ist ein Pull Request" : "schon geschlossen"}, bleibt`);
      continue;
    }
    await kommentieren(token, repo, issue, kommentar(repo, tag, issue, prs));
    await schliessen(token, repo, issue);
    console.log(`#${issue}: geschlossen`);
  } catch (fehler) {
    melden(`#${issue}: nicht geschlossen`, fehler);
  }
}
