// Hauptmodul-Prüfung (Hotfix zu 1.H6): Dienste und Zeitgeber starten auf dem Server über den Verweis „aktuell“ (…/aktuell/server/…). Node löst
// ihn für import.meta.url auf, process.argv[1] behält ihn – der frühere Vergleich der beiden Zeichenketten ließ jeden so gestarteten Dienst
// sofort und ohne Fehler enden. Geprüft wird die Hilfsfunktion über einen echten Verweis – und dass keine Einstiegsdatei des Servers den alten
// Vergleich benutzt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, symlinkSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { pathToFileURL, fileURLToPath } from "node:url";
import { istHauptmodul } from "../../server/system/hauptmodul.mjs";

const SERVER = fileURLToPath(new URL("../../server/", import.meta.url));
const HILFE = pathToFileURL(join(SERVER, "system", "hauptmodul.mjs")).href;

test("istHauptmodul: gestartet über den echten Pfad und über einen Verweis → ja; nur eingebunden → nein", () => {
  const w = mkdtempSync(join(tmpdir(), "uk-haupt-"));
  try {
    mkdirSync(join(w, "staende", "abc", "server"), { recursive: true });
    writeFileSync(join(w, "staende", "abc", "server", "dienst.mjs"),
      "import { istHauptmodul } from " + JSON.stringify(HILFE) + ";\nconsole.log(istHauptmodul(import.meta.url) ? \"haupt\" : \"eingebunden\");\n");
    writeFileSync(join(w, "staende", "abc", "server", "anderer.mjs"), "import \"./dienst.mjs\";\n");
    symlinkSync(join("staende", "abc"), join(w, "aktuell"));
    const lauf = (angabe, cwd) => {
      const r = spawnSync(process.execPath, [angabe], { encoding: "utf8", cwd });
      assert.equal(r.status, 0, r.stderr);
      return r.stdout.trim();
    };
    assert.equal(lauf(join(w, "staende", "abc", "server", "dienst.mjs")), "haupt", "über den echten Pfad");
    assert.equal(lauf(join(w, "aktuell", "server", "dienst.mjs")), "haupt", "über den Verweis „aktuell“ (so starten die Einheiten von systemd)");
    assert.equal(lauf(join(w, "aktuell", "server", "anderer.mjs")), "eingebunden", "nur eingebunden");
    assert.equal(lauf(join("server", "dienst.mjs"), join(w, "aktuell")), "haupt", "relative Angabe, Arbeitsverzeichnis hinter dem Verweis");
  } finally { rmSync(w, { recursive: true, force: true }); }
});

test("istHauptmodul: ohne Startdatei oder mit einer, die es nicht gibt → nein (kein Fehler)", () => {
  assert.equal(istHauptmodul(import.meta.url, ""), false);
  assert.equal(istHauptmodul(import.meta.url, null), false);
  assert.equal(istHauptmodul(import.meta.url, join(tmpdir(), "gibt-es-nicht-" + process.pid + ".mjs")), false);
  assert.equal(istHauptmodul(import.meta.url, fileURLToPath(import.meta.url)), true);
});

test("keine Einstiegsdatei des Servers vergleicht import.meta.url mit dem unaufgelösten process.argv[1]", () => {
  const dateien = [];
  const sammle = (dir) => {
    for (const n of readdirSync(dir)) {
      const p = join(dir, n);
      if (statSync(p).isDirectory()) sammle(p); else if (n.endsWith(".mjs")) dateien.push(p);
    }
  };
  sammle(SERVER);
  // Der Wächter läuft nur in GitHub Actions: eigener Ordner ohne den Rest des Servers, kein Verweis im Pfad.
  const alt = dateien.filter((p) => !relative(SERVER, p).startsWith("waechter") && /import\.meta\.url\s*===\s*pathToFileURL\(\s*process\.argv\[1\]\s*\)/.test(readFileSync(p, "utf8")));
  assert.deepEqual(alt.map((p) => relative(SERVER, p)), []);
  // alles, was systemd über „aktuell“ startet (server/system/einheiten.mjs), und die Einrichtung selbst
  for (const rel of ["ausrollen/lauf.mjs", "sicherung/lauf.mjs", "freigabe/dienst.mjs", "freigabe/oeffner.mjs", "druck/dienst.mjs", "system/konsole.mjs", "system/einrichten.mjs"]) {
    assert.match(readFileSync(join(SERVER, rel), "utf8"), /\nif \(istHauptmodul\(import\.meta\.url\)\) \{/, rel);
  }
});
