// Probe-Bau (Wegwerf, nicht Teil von Unterricks): ruft baueStand aus der Kopie /opt/unterricks/erst in Wegwerf-Ordnern auf – mit genau der
// Abschottung der Einrichtung, ohne die Installation anzufassen.   a = Systemstand (tar + npm ci)   b = Instanzstand (zusätzlich Build)
// c = Chromium wie in Schritt 150 (Bibliotheken über apt, Browser unter dem Bau-Benutzer; bleibt liegen wie nach der echten Einrichtung)
import { rmSync, existsSync } from "node:fs";
import { join } from "node:path";

const ERST = "/opt/unterricks/erst";
const { baueStand, Schritt } = await import(ERST + "/server/ausrollen/ausrollen.mjs");
const { erzeugeSys } = await import(ERST + "/server/system/sys.mjs");
const { pfade, BENUTZER } = await import(ERST + "/server/system/pfade.mjs");

const P = pfade(), sys = erzeugeSys(), node = process.execPath;
const was = process.argv[2] || "ab";
const sek = (t0) => Math.round((Date.now() - t0) / 1000) + " s";
const stand = sys.befehl("git", ["-C", ERST, "rev-parse", "HEAD"]).stdout.trim();
console.log("Stand der Kopie: " + stand + " | node " + process.version);
const f = sys.befehl("git", ["--git-dir=" + P.repo, "fetch", "--quiet", "--no-tags", ERST, "+HEAD:refs/heads/erst"]);
if (f.code !== 0) { console.log("F    Holen in den Spiegel (Code " + f.code + ")"); process.exit(1); }

const sysOrdner = "/opt/unterricks/diag-system", instWurzel = join(P.srv, "diag-test");
function probe(name, ordner, mitBuild, noetig) {
  const t0 = Date.now();
  try {
    rmSync(ordner, { recursive: true, force: true });
    const dir = baueStand({ sys, P, ordner, stand, node, mitBuild });
    const fehlt = noetig.filter((p) => !existsSync(join(dir, p)));
    console.log((fehlt.length ? "F    " : "ok   ") + name + " (" + sek(t0) + ")" + (fehlt.length ? " - es fehlt: " + fehlt.join(", ") : ""));
    return fehlt.length ? null : dir;
  } catch (e) {
    console.log("F    " + name + " (" + sek(t0) + ") - Schritt " + (e instanceof Schritt ? e.nummer + " (" + e.klasse + ")" : "? " + (e && e.message)));
    return null;
  }
}

try {
  let sysDir = null;
  if (/[ac]/.test(was)) sysDir = probe("A Systemstand: Entpacken + npm ci", sysOrdner, false, ["package.json", "server/einrichten.sh", "node_modules/playwright-core/cli.js", ".fertig"]);
  if (was.includes("b")) probe("B Instanzstand: Entpacken + npm ci + Build", join(instWurzel, "staende"), true, ["dist/version.json", "server/start.mjs", ".fertig"]);
  if (was.includes("c") && sysDir) {
    // wie Schritt 150 in server/system/einrichten.mjs
    const cli = join(sysDir, "node_modules", "playwright-core", "cli.js");
    const env = { PATH: "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin", LANG: "C.UTF-8", PLAYWRIGHT_BROWSERS_PATH: P.chromium, DEBIAN_FRONTEND: "noninteractive" };
    let t0 = Date.now();
    const d = sys.befehl(node, [cli, "install-deps", "chromium"], { env, timeoutMs: 1800e3 });
    console.log((d.code === 0 ? "ok   " : "F" + String(d.code).padEnd(4)) + "C1 Bibliotheken für Chromium (apt) (" + sek(t0) + ")");
    if (d.code === 0) {
      t0 = Date.now();
      sys.chown(P.chromium, BENUTZER.bau);
      const r = sys.alsBenutzer({ benutzer: BENUTZER.bau, befehl: node, args: [cli, "install", "chromium"], arbeitsverzeichnis: P.chromium,
        eigenschaften: ["ReadWritePaths=" + P.chromium, "InaccessiblePaths=" + [P.etc, P.daten, P.sicherungen].map((pfad) => "-" + pfad).join(" "),
          "Environment=PLAYWRIGHT_BROWSERS_PATH=" + P.chromium + " HOME=" + P.chromium] });
      sys.chown(P.chromium, "root", "root");
      sys.befehl("chmod", ["-R", "u+rwX,go+rX,go-w", P.chromium]);
      console.log((r.code === 0 ? "ok   " : "F" + String(r.code).padEnd(4)) + "C2 Chromium laden unter dem Bau-Benutzer (" + sek(t0) + ")");
    }
  }
} finally {
  rmSync(sysOrdner, { recursive: true, force: true });
  rmSync(instWurzel, { recursive: true, force: true });
  console.log("fertig - Wegwerf-Ordner entfernt");
}
