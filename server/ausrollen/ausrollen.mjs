// ausrollen.mjs – Ablauf des Ausrollens ohne SSH (Paket 1.H6, ZIELBILD 5). Läuft als root im Zeitgeber „Ausrollen“ (alle zwei Minuten),
// Code nur aus dem freigegebenen Stand von `live` (Systemebene). Fremder Code (der Stand einer Instanz – für „test“ aus `umbau`) läuft nie mit
// Systemrechten: Entpacken, `npm ci --omit=dev --ignore-scripts` und Build unter dem Bau-Benutzer (ohne Zugriff auf Geheimnisse, Daten und
// Sicherungen), der Probestart unter dem Benutzer der Instanz mit einem leeren Wegwerf-Datenverzeichnis an einem eigenen Socket – beides als
// eigene Einheit von systemd, also nie als Kind des root-Prozesses.
//
// Schritte je Instanz (die Nummer steht bei einem Fehlschlag auf der Statusseite): 10 Archiv holen · 11 Entpacken · 12 npm ci · 13 Build ·
// 20 Probestart · 30 Sicherung vor dem Ausrollen (nur „live“) · 40 Umlegen und Neustart · 50 Nachprüfung · 60 Zurückrollen.
import { existsSync, mkdirSync, rmSync, readFileSync, writeFileSync, renameSync, readlinkSync, symlinkSync, readdirSync, statSync, lstatSync, chmodSync } from "node:fs";
import { join, basename, dirname } from "node:path";
import { request } from "node:http";
import { randomBytes } from "node:crypto";
import { BENUTZER, NAMEN, DRUCK_PORT } from "../system/pfade.mjs";

export const SYSTEM_PFADE = ["server/", "package.json", "package-lock.json"];
export const BEHALTEN = 3;

export class Schritt extends Error { constructor(nummer, klasse) { super(klasse); this.nummer = nummer; this.klasse = klasse; } }
const leseJson = (p) => { try { return JSON.parse(readFileSync(p, "utf8")); } catch { return null; } };
const HASH = /^[0-9a-f]{40}$/;

/** GET über einen Unix-Socket → {status, text} (Zeitgrenze) */
export function holeUeberSocket(socket, pfad, { timeoutMs = 10e3 } = {}) {
  return new Promise((ok) => {
    const req = request({ socketPath: socket, path: pfad, method: "GET", headers: { host: "probe.invalid", "x-forwarded-for": "192.0.2.1" }, timeout: timeoutMs }, (res) => {
      const teile = []; let n = 0;
      res.on("data", (b) => { n += b.length; if (n < 1e6) teile.push(b); });
      res.on("end", () => ok({ status: res.statusCode, text: Buffer.concat(teile).toString("utf8") }));
      res.on("error", () => ok({ status: 0, text: "" }));
    });
    req.on("timeout", () => { req.destroy(); ok({ status: 0, text: "" }); });
    req.on("error", () => ok({ status: 0, text: "" }));
    req.end();
  });
}

/** Läuft unter dem Socket eine gesunde Laufzeit mit genau dieser Oberfläche? (wartet bis bisMs) */
export async function pruefeLaufzeit(socket, dist, { bisMs = 60e3, warte = (ms) => new Promise((r) => setTimeout(r, ms)), http = holeUeberSocket } = {}) {
  const ende = Date.now() + bisMs;
  const erwartet = leseJson(join(dist, "version.json"));
  for (;;) {
    const h = await http(socket, "/api/health");
    if (h.status === 200) {
      let j = null; try { j = JSON.parse(h.text); } catch {}
      if (!j || j.ok !== true) return "health";
      const s = await http(socket, "/");
      if (s.status !== 200 || !/<html/i.test(s.text)) return "startseite";
      const v = await http(socket, "/version.json");
      let vj = null; try { vj = JSON.parse(v.text); } catch {}
      if (v.status !== 200 || !vj || !erwartet || vj.build !== erwartet.build) return "version";
      return null;
    }
    if (Date.now() > ende) return "keine_antwort";
    await warte(1000);
  }
}

/** Ändert der Schritt von → nach die Systemebene? (ohne Vorgänger: ja) */
export function aendertSystemebene(sys, P, von, nach) {
  if (!von) return true;
  const r = sys.git(P.repo, ["diff", "--name-only", von, nach]);
  if (r.code !== 0) return true;   // im Zweifel: ja
  return r.stdout.split("\n").some((f) => f && SYSTEM_PFADE.some((p) => (p.endsWith("/") ? f.startsWith(p) : f === p)));
}

/** Branches `umbau` und `live` aus dem öffentlichen Repository holen (anonym) → {umbau, live} (fehlt einer: null) */
export function holen(sys, P, url) {
  const kopf = (ref) => { const r = sys.git(P.repo, ["rev-parse", "--verify", "--quiet", ref + "^{commit}"]); return r.code === 0 && HASH.test(r.stdout.trim()) ? r.stdout.trim() : null; };
  const u = sys.git(P.repo, ["fetch", "--quiet", "--no-tags", url, "+refs/heads/umbau:refs/heads/umbau"]);
  const l = sys.git(P.repo, ["fetch", "--quiet", "--no-tags", url, "+refs/heads/live:refs/heads/live"]);
  return { umbau: kopf("refs/heads/umbau"), live: kopf("refs/heads/live"), holenOk: u.code === 0, liveDa: l.code === 0 };
}

export const nodeAus = (P, stand) => {
  const v = leseJson(join(stand, "server", "versionen.json"));
  return v && /^\d+\.\d+\.\d+$/.test(v.node?.version || "") ? join(P.node, v.node.version, "bin", "node") : null;
};
const npmCli = (node) => join(node, "..", "..", "lib", "node_modules", "npm", "bin", "npm-cli.js");

/* Eigenschaften für den Bau-Benutzer: ohne Zugriff auf Geheimnisse, Daten, Sicherungen, Sockets; niedrige Priorität (R5) */
const bauEigenschaften = (P, schreibbar, node) => [
  "ReadWritePaths=" + schreibbar.join(" "),
  "InaccessiblePaths=" + [P.etc, P.daten, P.sicherungen, P.sockets, P.zustand].join(" "),
  "Nice=19", "CPUWeight=20", "IOWeight=20", "MemoryMax=900M", "RuntimeMaxSec=1500",
  // PATH mit dem Ordner von Node: „npm run build“ startet „node …“ über die Shell
  "Environment=HOME=" + join(P.srv, ".bau") + " npm_config_cache=" + join(P.srv, ".bau", "npm") + " npm_config_update_notifier=false CI=1 PATH=" + dirname(node) + ":/usr/bin:/bin",
];

/**
 * Einen Stand gebaut bereitstellen: srv/<instanz>/staende/<stand>/ (Stand + node_modules + dist), root gehörend, für alle lesbar.
 * mitBuild: false für die Systemebene (kein dist nötig). → Verzeichnis; wirft Schritt
 */
export function baueStand({ sys, P, ordner, stand, node, mitBuild = true }) {
  if (!HASH.test(stand)) throw new Schritt(10, "stand_ungueltig");
  const ziel = join(ordner, stand);
  if (existsSync(join(ziel, ".fertig"))) return ziel;
  mkdirSync(ordner, { recursive: true, mode: 0o755 });
  const neu = join(ordner, ".neu-" + stand), tar = join(ordner, ".archiv-" + stand + ".tar");
  rmSync(neu, { recursive: true, force: true }); rmSync(tar, { force: true });
  try {
    if (sys.git(P.repo, ["archive", "--format=tar", "-o", tar, stand]).code !== 0) throw new Schritt(10, "archiv");
    chmodSync(tar, 0o644);
    mkdirSync(neu, { mode: 0o755 });
    if (sys.chown(neu, BENUTZER.bau, BENUTZER.bau, false) !== 0) throw new Schritt(11, "rechte");
    mkdirSync(join(P.srv, ".bau"), { recursive: true, mode: 0o700 });
    sys.chown(join(P.srv, ".bau"), BENUTZER.bau);
    const als = (args, nummer, klasse, cmd = node) => {
      const r = sys.alsBenutzer({ benutzer: BENUTZER.bau, befehl: cmd, args, arbeitsverzeichnis: neu, eigenschaften: bauEigenschaften(P, [neu, join(P.srv, ".bau")], node) });
      if (r.code !== 0) throw new Schritt(nummer, klasse);
    };
    als(["-xf", tar, "-C", neu, "--no-same-owner", "--no-same-permissions"], 11, "entpacken", "/usr/bin/tar");
    als([npmCli(node), "ci", "--omit=dev", "--ignore-scripts", "--no-audit", "--no-fund"], 12, "npm_ci");
    if (mitBuild) als([npmCli(node), "run", "build"], 13, "build");
    // danach gehört alles root: weder der Bau-Benutzer noch eine Instanz kann den Stand verändern
    if (sys.chown(neu, "root", "root") !== 0) throw new Schritt(13, "rechte");
    if (sys.befehl("chmod", ["-R", "u+rwX,go+rX,go-w", neu]).code !== 0) throw new Schritt(13, "rechte");
    writeFileSync(join(neu, ".fertig"), JSON.stringify({ stand, zeit: Date.now() }) + "\n", { mode: 0o644 });
    rmSync(ziel, { recursive: true, force: true });
    renameSync(neu, ziel);
    return ziel;
  } catch (e) {
    rmSync(neu, { recursive: true, force: true });
    throw e instanceof Schritt ? e : new Schritt(10, "unbekannt");
  } finally { rmSync(tar, { force: true }); }
}

const zufallsCode = () => randomBytes(18).toString("base64url");

/** Probestart: leeres Wegwerf-Datenverzeichnis, eigener Socket, Benutzer der Instanz → null oder Klasse */
export async function probestart({ sys, P, instanz, dir, node, pruefe = pruefeLaufzeit }) {
  const einheit = "unterricks-probe-" + instanz, benutzer = BENUTZER[instanz];
  const pd = join(P.daten, "probe-" + instanz), rd = join(P.sockets, "probe-" + instanz);
  sys.systemctl("stop", einheit); sys.befehl("systemctl", ["reset-failed", einheit]);
  for (const d of [pd, rd]) { rmSync(d, { recursive: true, force: true }); mkdirSync(d, { mode: 0o700 }); sys.chown(d, benutzer); }
  const umgebung = join(rd, "umgebung");
  writeFileSync(umgebung, "SETTINGS_SECRET=" + zufallsCode() + "\nSETUP_CODE=" + zufallsCode() + "\nPUBLIC_URL=https://" + NAMEN[instanz] + "\n", { mode: 0o600 });
  sys.chown(umgebung, benutzer, benutzer, false);
  const socket = join(rd, "s.sock");
  try {
    const code = sys.starteEinheit({ benutzer, einheit, befehl: node, args: [join(dir, "server", "start.mjs"), "--serverbetrieb", "--daten", pd, "--socket", socket, "--umgebung", umgebung, "--oberflaeche", join(dir, "dist")],
      eigenschaften: ["ReadWritePaths=" + pd + " " + rd, "InaccessiblePaths=" + [join(P.daten, instanz), P.etc, P.sicherungen].join(" "), "MemoryMax=400M", "Nice=10", "RuntimeMaxSec=300"] });
    if (code !== 0) return "start";
    return await pruefe(socket, join(dir, "dist"));
  } finally {
    sys.systemctl("stop", einheit);
    rmSync(pd, { recursive: true, force: true }); rmSync(rd, { recursive: true, force: true });
  }
}

/** Verweis aktuell → stand (in einem Schritt) → voriger Stand oder null */
export function umlegen(P, instanz, stand) {
  const ordner = join(P.srv, instanz), link = join(ordner, "aktuell");
  let vorher = null;
  try { vorher = basename(readlinkSync(link)); } catch {}
  const tmp = join(ordner, ".aktuell-" + randomBytes(4).toString("hex"));
  symlinkSync(join("staende", stand), tmp);
  renameSync(tmp, link);
  return HASH.test(vorher || "") ? vorher : null;
}

/** Ältere Stände löschen (die letzten BEHALTEN bleiben, der aktuelle immer) */
export function aufraeumen(P, instanz, aktuell) {
  const ordner = join(P.srv, instanz, "staende");
  if (!existsSync(ordner)) return;
  const liste = readdirSync(ordner).filter((n) => HASH.test(n)).map((n) => ({ n, t: statSync(join(ordner, n)).mtimeMs })).sort((a, b) => b.t - a.t);
  liste.filter((x, i) => i >= BEHALTEN && x.n !== aktuell).forEach((x) => rmSync(join(ordner, x.n), { recursive: true, force: true }));
}

/**
 * Eine Instanz auf stand bringen. → neuer Zustand der Instanz {stand, zeit, zustand, fehlschritt?, gescheitert?}
 * vorSicherung: async () → wirft bei Fehlschlag (nur „live“).
 */
export async function rolleAus({ sys, P, instanz, stand, node, alt = {}, vorSicherung = null, jetzt = Date.now, pruefe = pruefeLaufzeit, probe = probestart }) {
  const ordner = join(P.srv, instanz, "staende");
  let dir;
  try {
    dir = baueStand({ sys, P, ordner, stand, node });
    const p = await probe({ sys, P, instanz, dir, node, pruefe });
    if (p) throw new Schritt(20, p);
    if (vorSicherung) { try { await vorSicherung(); } catch { throw new Schritt(30, "sicherung"); } }
  } catch (e) {
    const s = e instanceof Schritt ? e : new Schritt(10, "unbekannt");
    // der alte Stand läuft weiter; derselbe Stand wird nicht alle zwei Minuten neu versucht
    return { ...alt, zustand: alt.stand ? alt.zustand || "läuft" : "gescheitert", fehlschritt: { nummer: s.nummer, klasse: s.klasse }, gescheitert: stand };
  }
  const vorher = umlegen(P, instanz, stand);
  sys.systemctl("restart", "unterricks-" + instanz);
  const fehler = await pruefe(join(P.sockets, instanz, instanz + ".sock"), join(dir, "dist"));
  if (!fehler) {
    aufraeumen(P, instanz, stand);
    return { stand, zeit: jetzt(), zustand: "läuft" };
  }
  // Nachprüfung gescheitert → zurück auf den vorigen Stand
  if (vorher && existsSync(join(ordner, vorher, ".fertig"))) {
    umlegen(P, instanz, vorher);
    sys.systemctl("restart", "unterricks-" + instanz);
    const zurueck = await pruefe(join(P.sockets, instanz, instanz + ".sock"), join(ordner, vorher, "dist"));
    return { stand: vorher, zeit: jetzt(), zustand: zurueck ? "gescheitert" : "zurückgerollt", fehlschritt: { nummer: zurueck ? 60 : 50, klasse: zurueck ? "zurueckrollen" : fehler }, gescheitert: stand };
  }
  return { stand, zeit: jetzt(), zustand: "gescheitert", fehlschritt: { nummer: 50, klasse: fehler }, gescheitert: stand };
}

/* ---------- Freigabe-Vermerke (vom Dienst der Systemseiten) ---------- */
export const VERMERK_RE = /^[0-9]{13}-[0-9a-f]{12}\.json$/;

/** Vermerke lesen, prüfen, löschen → {freigabe: stand|null, ernstfall: {id}|null} */
export function leseVermerke(ordner, { live, wartend }) {
  const out = { freigabe: null, ernstfall: null };
  if (!existsSync(ordner)) return out;
  for (const f of readdirSync(ordner)) {
    const p = join(ordner, f);
    try {
      const st = lstatSync(p);   // der Ordner gehört uk-system: keinem Verweis folgen, keine Pipe öffnen
      if (!VERMERK_RE.test(f) || !st.isFile() || st.size > 512) continue;
      const v = JSON.parse(readFileSync(p, "utf8"));
      const schluessel = Object.keys(v).sort().join(",");
      if (v.art === "freigabe" && schluessel === "art,stand,zeit" && HASH.test(v.stand)) {
        // gilt nur für genau den Stand, der jetzt an `live` liegt und als wartend angezeigt wurde
        if (v.stand === live && wartend && v.stand === wartend) out.freigabe = v.stand;
      } else if (v.art === "ernstfall" && schluessel === "art,id,zeit" && /^[0-9a-f]{24}$/.test(v.id)) {
        out.ernstfall = { id: v.id };
      }
    } catch {} finally { rmSync(p, { force: true }); }
  }
  return out;
}

export { DRUCK_PORT };
