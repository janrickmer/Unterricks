// ausrollen.mjs – Ablauf des Ausrollens ohne SSH (Paket 1.H6, ZIELBILD 5). Läuft als root im Zeitgeber „Ausrollen“ (alle zwei Minuten),
// Code nur aus dem freigegebenen Stand von `live` (Systemebene). Fremder Code (der Stand einer Instanz – für „test“ aus `umbau`) läuft nie mit
// Systemrechten: Entpacken, `npm ci --omit=dev --ignore-scripts` und Build unter dem Bau-Benutzer (ohne Zugriff auf Geheimnisse, Daten und
// Sicherungen), der Probestart unter dem Benutzer der Instanz mit einem leeren Wegwerf-Datenverzeichnis an einem eigenen Socket (den systemd
// anlegt, 1.H6C) – beides als eigene Einheit von systemd, also nie als Kind des root-Prozesses.
//
// Schritte je Instanz (die Nummer steht bei einem Fehlschlag auf der Statusseite): 10 Archiv holen · 11 Entpacken · 12 npm ci · 13 Build ·
// 20 Probestart · 30 Sicherung vor dem Ausrollen (nur „live“) · 40 Umlegen und Neustart · 50 Nachprüfung · 60 Zurückrollen.
import { existsSync, mkdirSync, rmSync, readFileSync, writeFileSync, renameSync, readlinkSync, symlinkSync, readdirSync, statSync, lstatSync, chmodSync } from "node:fs";
import { join, basename, dirname } from "node:path";
import { request } from "node:http";
import { randomBytes } from "node:crypto";
import { BENUTZER, NAMEN, DRUCK_PORT } from "../system/pfade.mjs";
import { leseFremd, leseFremdRoh } from "../status/schreiben.mjs";

export const SYSTEM_PFADE = ["server/", "package.json", "package-lock.json"];
export const BEHALTEN = 3;

export class Schritt extends Error { constructor(nummer, klasse) { super(klasse); this.nummer = nummer; this.klasse = klasse; } }
const leseJson = (p) => { try { return JSON.parse(readFileSync(p, "utf8")); } catch { return null; } };
const HASH = /^[0-9a-f]{40}$/;

/** GET über einen Unix-Socket → {status, text}. Harte Gesamtfrist (nicht nur Leerlauf): Eine Instanz, die tröpfelnd antwortet, hält den Lauf
 * höchstens timeoutMs auf; mehr als 1 MB Antwort bricht ab (Sicherheitsprüfung zum Abschluss-PR von 1.H6). */
export function holeUeberSocket(socket, pfad, { timeoutMs = 10e3 } = {}) {
  return new Promise((ok) => {
    let fertig = false;
    const ende = (r) => { if (fertig) return; fertig = true; clearTimeout(frist); ok(r); };
    const req = request({ socketPath: socket, path: pfad, method: "GET", headers: { host: "probe.invalid", "x-forwarded-for": "192.0.2.1" }, timeout: timeoutMs }, (res) => {
      const teile = []; let n = 0;
      res.on("data", (b) => { n += b.length; if (n > 1e6) { req.destroy(); ende({ status: 0, text: "" }); } else teile.push(b); });
      res.on("end", () => ende({ status: res.statusCode, text: Buffer.concat(teile).toString("utf8") }));
      res.on("error", () => ende({ status: 0, text: "" }));
    });
    const frist = setTimeout(() => { req.destroy(); ende({ status: 0, text: "" }); }, timeoutMs);
    req.on("timeout", () => { req.destroy(); ende({ status: 0, text: "" }); });
    req.on("error", () => ende({ status: 0, text: "" }));
    req.end();
  });
}

/** Läuft unter dem Socket eine gesunde Laufzeit mit genau dieser Oberfläche? (wartet bis bisMs) */
export async function pruefeLaufzeit(socket, dist, { bisMs = 60e3, warte = (ms) => new Promise((r) => setTimeout(r, ms)), http = holeUeberSocket } = {}) {
  const ende = Date.now() + bisMs;
  const erwartet = leseFremd(join(dist, "version.json"), 65536);   // aus einem gebauten Stand: nichts verfolgen, auf nichts warten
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
  const v = leseFremd(join(stand, "server", "versionen.json"), 65536);
  return v && /^\d+\.\d+\.\d+$/.test(v.node?.version || "") ? join(P.node, v.node.version, "bin", "node") : null;
};
/**
 * Kennt der Stand den Schalter --systemd-socket (ab Paket 1.H6C)? Ein älterer Stand startet unter den Einheiten seit 1.H6C nicht („Unbekannter
 * Parameter“, Code 2): Schritt 170 lässt „live“ mit ihm weiterlaufen, bis das Ausrollen umstellt, und das Zurückrollen nimmt ihn nicht. Gelesen wie
 * jede Datei aus einem gebauten Stand (nichts verfolgen, auf nichts warten, höchstens 256 KiB).
 */
export const kenntSystemdSocket = (stand) => {
  const roh = leseFremdRoh(join(stand, "server", "laufzeit", "einstellungen.mjs"), 262144);
  return !!roh && roh.includes('"--systemd-socket"');
};
const npmCli = (node) => join(node, "..", "..", "lib", "node_modules", "npm", "bin", "npm-cli.js");

/*
 * Eigenschaften für den Bau-Benutzer: ohne Zugriff auf Geheimnisse, Daten, Sicherungen, Sockets; niedrige Priorität (R5). Jeder Bau bekommt ein
 * eigenes, frisches HOME samt npm-Cache (danach gelöscht) und liest keine npm-Konfiguration aus HOME (die globale gehört root): Ein Build aus `umbau` kann so
 * nichts für einen späteren Build (etwa den freigegebenen Stand von „live“) hinterlassen. /dev/shm ist je Bau leer.
 */
const bauEigenschaften = (P, schreibbar, node, heim, { ohneNetz = false, entpacken = false } = {}) => [
  "ReadWritePaths=" + schreibbar.join(" "),
  // "-" vor jedem Pfad: fehlt er (etwa P.sockets beim allerersten Einrichten, bevor ein Dienst sein Laufzeitverzeichnis unter
  // /run angelegt hat), lässt systemd die Einheit sonst gar nicht erst starten – und baueStand bricht schon vor dem Entpacken ab.
  "InaccessiblePaths=" + [P.etc, P.daten, P.sicherungen, P.sockets, P.zustand].map((pfad) => "-" + pfad).join(" "),
  "TemporaryFileSystem=/dev/shm:mode=1777",
  ...(ohneNetz ? ["PrivateNetwork=yes"] : []),
  // Nur fürs Entpacken: tar öffnet (seit seinem Schutz gegen Verweise aus dem Archiv) mit openat2(). Die Sperre RestrictSUIDSGID= von systemd kann
  // diesen Aufruf nicht prüfen und beantwortet ihn deshalb immer mit „gibt es nicht“ – tar legt dann unterhalb der obersten Ebene nichts an
  // (Ubuntu 26.04: „Cannot open: Function not implemented“, Ende mit Code 2). Die spätere Angabe hebt die aus SANDBOX (sys.mjs) für diesen einen
  // Aufruf auf. Es geht nichts verloren: Ohne -p übernimmt tar nie setuid/setgid aus einem Archiv, ein Archiv von git kennt solche Rechte nicht,
  // und am Ende nimmt chmod beide Bits im ganzen Baum weg (baueStand). Die Ausnahme gilt nur für tar und darf nie auf npm ci oder den Build
  // übergehen: npm reicht Rechte aus Paketarchiven bis zum Anlegen der Datei durch – dort hält allein die Sperre.
  ...(entpacken ? ["RestrictSUIDSGID=no"] : []),
  "Nice=19", "CPUWeight=20", "IOWeight=20", "MemoryMax=900M", "RuntimeMaxSec=1500",
  // PATH mit dem Ordner von Node: „npm run build“ startet „node …“ über die Shell
  "Environment=HOME=" + heim + " npm_config_cache=" + join(heim, "npm") + " npm_config_userconfig=/dev/null" +
    " npm_config_update_notifier=false CI=1 PATH=" + dirname(node) + ":/usr/bin:/bin",
];

/* Gerätedateien, Pipes und Sockets aus einem gebauten Baum entfernen (root liest danach Dateien daraus, etwa dist/version.json) */
const nurDateienUndVerweise = (sys, dir) => sys.befehl("find", [dir, "(", "-type", "p", "-o", "-type", "s", "-o", "-type", "b", "-o", "-type", "c", ")", "-delete"]).code === 0;

/**
 * Einen Stand gebaut bereitstellen: srv/<instanz>/staende/<stand>/ (Stand + node_modules + dist), root gehörend, für alle lesbar.
 * mitBuild: false für die Systemebene (kein dist nötig). → Verzeichnis; wirft Schritt
 */
export function baueStand({ sys, P, ordner, stand, node, mitBuild = true }) {
  if (!HASH.test(stand)) throw new Schritt(10, "stand_ungueltig");
  const ziel = join(ordner, stand);
  if (istFertig(ziel)) return ziel;
  mkdirSync(ordner, { recursive: true, mode: 0o755 });
  const neu = join(ordner, ".neu-" + stand), tar = join(ordner, ".archiv-" + stand + ".tar");
  rmSync(neu, { recursive: true, force: true }); rmSync(tar, { force: true });
  // HOME des Baus: im root-eigenen Ordner .bau (Reste früherer Läufe weg), je Bau ein neuer Unterordner
  const bauWurzel = join(P.srv, ".bau");
  rmSync(bauWurzel, { recursive: true, force: true });
  mkdirSync(bauWurzel, { recursive: true, mode: 0o755 });
  const heim = join(bauWurzel, randomBytes(8).toString("hex"));
  try {
    if (sys.git(P.repo, ["archive", "--format=tar", "-o", tar, stand]).code !== 0) throw new Schritt(10, "archiv");
    chmodSync(tar, 0o644);
    mkdirSync(neu, { mode: 0o755 });
    if (sys.chown(neu, BENUTZER.bau, BENUTZER.bau, false) !== 0) throw new Schritt(11, "rechte");
    mkdirSync(heim, { mode: 0o700 });
    sys.chown(heim, BENUTZER.bau);
    const als = (args, nummer, klasse, cmd = node, o = {}) => {
      const r = sys.alsBenutzer({ benutzer: BENUTZER.bau, befehl: cmd, args, arbeitsverzeichnis: neu, eigenschaften: bauEigenschaften(P, [neu, heim], node, heim, o) });
      if (r.code !== 0) throw new Schritt(nummer, klasse);
    };
    als(["-xf", tar, "-C", neu, "--no-same-owner", "--no-same-permissions"], 11, "entpacken", "/usr/bin/tar", { entpacken: true, ohneNetz: true });   // tar braucht kein Netz
    als([npmCli(node), "ci", "--omit=dev", "--ignore-scripts", "--no-audit", "--no-fund"], 12, "npm_ci");
    if (mitBuild) als([npmCli(node), "run", "build"], 13, "build", node, { ohneNetz: true });   // der Build braucht kein Netz
    // danach gehört alles root: weder der Bau-Benutzer noch eine Instanz kann den Stand verändern. „ug-s“: chown nimmt Dateien setuid, setgid
    // aber nur zusammen mit dem Ausführrecht der Gruppe, und Ordnern keins von beiden – im fertigen Stand soll es weder setuid noch setgid geben.
    if (sys.chown(neu, "root", "root") !== 0) throw new Schritt(13, "rechte");
    if (sys.befehl("chmod", ["-R", "u+rwX,go+rX,go-w,ug-s", neu]).code !== 0) throw new Schritt(13, "rechte");
    if (!nurDateienUndVerweise(sys, neu)) throw new Schritt(13, "rechte");
    // Die Marke „fertig“: root schreibt nie durch etwas, das der Bau angelegt hat – ein vorhandener Eintrag (auch ein Verweis) wird entfernt,
    // dann exklusiv neu angelegt (O_EXCL folgt keinem Verweis)
    rmSync(join(neu, ".fertig"), { recursive: true, force: true });
    writeFileSync(join(neu, ".fertig"), JSON.stringify({ stand, zeit: Date.now() }) + "\n", { mode: 0o644, flag: "wx" });
    rmSync(ziel, { recursive: true, force: true });
    renameSync(neu, ziel);
    return ziel;
  } catch (e) {
    rmSync(neu, { recursive: true, force: true });
    throw e instanceof Schritt ? e : new Schritt(10, "unbekannt");
  } finally { rmSync(tar, { force: true }); rmSync(bauWurzel, { recursive: true, force: true }); }
}

/** Ist der Stand fertig gebaut? Nur eine echte Datei „.fertig“ zählt (kein Verweis) */
export const istFertig = (dir) => { try { return lstatSync(join(dir, ".fertig")).isFile(); } catch { return false; } };

const zufallsCode = () => randomBytes(18).toString("base64url");

/**
 * Probestart: leeres Wegwerf-Datenverzeichnis, eigener Socket, Benutzer der Instanz → null oder Klasse. Den Socket legt systemd an (transiente
 * Socket-Einheit, Paket 1.H6C) – in einem Ordner, der root gehört: Der geprüfte Stand (für „test“ Code aus `umbau`) kann dort keinen Verweis
 * legen, über den root bei der Prüfung an einer anderen Instanz landete. Seine Umgebungsdatei kann er lesen, aber nicht ändern.
 */
export async function probestart({ sys, P, instanz, dir, node, pruefe = pruefeLaufzeit }) {
  const einheit = "unterricks-probe-" + instanz, benutzer = BENUTZER[instanz];
  const pd = join(P.daten, "probe-" + instanz), rd = join(P.sockets, "probe-" + instanz), umgebung = join(P.daten, "probe-" + instanz + ".env");
  // angehalten heißt: beide Einheiten stehen (auch nicht geladen) – erst dann wird gelöscht, was der Probe gehörte (Sicherheitsprüfung zu 1.H6C:
  // ein Prozess, der das Anhalten überlebte, könnte während des Löschens ein Unterverzeichnis gegen einen Verweis tauschen)
  const anhalten = () => {
    sys.systemctl("stop", einheit + ".socket", einheit + ".service");
    sys.befehl("systemctl", ["reset-failed", einheit + ".socket", einheit + ".service"]);
    return [einheit + ".socket", einheit + ".service"].every((e) => {
      const r = sys.befehl("systemctl", ["show", "--property=ActiveState", "--value", e]);
      return r.code === 0 && ["inactive", "failed"].includes(String(r.stdout).trim());
    });
  };
  // rm aus coreutils folgt keinem Verweis, auch keinem, der während des Löschens entsteht; --one-file-system: nie in eine andere Einhängung
  const wegraeumen = () => { rmSync(umgebung, { force: true }); return sys.befehl("rm", ["-rf", "--one-file-system", "--", pd, rd]).code === 0; };
  if (!anhalten()) return "anhalten";
  if (!wegraeumen()) return "aufraeumen";
  for (const d of [pd, rd]) mkdirSync(d, { mode: 0o700 });
  // die Umgebung schreibt root exklusiv in seinen eigenen Ordner; lesen darf sie nur die Gruppe der Instanz
  writeFileSync(umgebung, "SETTINGS_SECRET=" + zufallsCode() + "\nSETUP_CODE=" + zufallsCode() + "\nPUBLIC_URL=https://" + NAMEN[instanz] + "\n", { mode: 0o640, flag: "wx" });
  sys.chown(umgebung, "root", benutzer, false);
  sys.chown(pd, benutzer);   // nur das Datenverzeichnis gehört der Probe; rd bleibt root (0700)
  const socket = join(rd, "s.sock");
  try {
    const code = sys.starteEinheit({ benutzer, einheit, befehl: node, args: [join(dir, "server", "start.mjs"), "--serverbetrieb", "--daten", pd, "--systemd-socket", "--umgebung", umgebung, "--oberflaeche", join(dir, "dist")],
      socket: ["ListenStream=" + socket, "SocketUser=root", "SocketGroup=root", "SocketMode=0600", "RemoveOnStop=yes"],
      eigenschaften: ["ReadWritePaths=" + pd,
        // "-" vor jedem Pfad: fehlt er, startet die Einheit sonst gar nicht erst (siehe bauEigenschaften in diesem Modul). /run/unterricks ganz:
        // den Socket hat die Probe als Deskriptor
        "InaccessiblePaths=" + [join(P.daten, instanz), P.etc, P.sicherungen, P.sockets].map((pfad) => "-" + pfad).join(" "), "MemoryMax=400M", "Nice=10", "RuntimeMaxSec=300"] });
    if (code !== 0) return "start";
    return await pruefe(socket, join(dir, "dist"));
  } finally {
    if (anhalten()) wegraeumen();   // sonst bleiben die Reste für den nächsten Lauf liegen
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
  // Nachprüfung gescheitert → zurück auf den vorigen Stand – nur auf einen, der unter den heutigen Einheiten startet (ab 1.H6C)
  if (vorher && istFertig(join(ordner, vorher)) && kenntSystemdSocket(join(ordner, vorher))) {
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
      if (!VERMERK_RE.test(f)) continue;
      const v = leseFremd(p, 512);   // der Ordner gehört uk-system: keinem Verweis folgen, keine Pipe öffnen
      if (!v || typeof v !== "object") continue;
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
