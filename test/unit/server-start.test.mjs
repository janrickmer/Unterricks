// Start der Node-Laufzeit (Paket 1.H2): Einstellungen, Betriebsarten (Port nur an 127.0.0.1 bzw. Server-Betrieb nur am Unix-Socket mit
// Pflicht-SETUP_CODE), sauberes Beenden, öffentliche Adresse in Worker und Browser, 90 MB hoch- und herunterladen ohne viel Arbeitsspeicher.
// Die Prozesse laufen als Kindprozesse – im Server-Betrieb als root nie: läuft der Test als root (Cloud-Sitzung), startet das Kind als nobody.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, chmodSync, chownSync, statSync, rmSync, existsSync, readFileSync, readdirSync, utimesSync, renameSync } from "node:fs";
import { createServer as netServer } from "node:net";
import { tmpdir, networkInterfaces } from "node:os";
import { join } from "node:path";
import { request as httpRequest } from "node:http";
import { createHash, randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { erzeugeEinstellungen, leseUmgebungsdatei, EinstellungsFehler, WORKER_WERTE, SETUP_CODE_MIN } from "../../server/laufzeit/einstellungen.mjs";
import { signLink } from "../../worker/lib.js";
import { prozessStart, systemdSocket } from "../../server/laufzeit/laufzeit.mjs";

const ROOT = new URL("../../", import.meta.url).pathname;
const START = join(ROOT, "server", "start.mjs");
const GEHEIM = "start-test-geheimnis-1234567890";
const ALS_ROOT = typeof process.getuid === "function" && process.getuid() === 0;
const NOBODY = 65534;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tmp = mkdtempSync(join(tmpdir(), "start-"));
chmodSync(tmp, 0o755);
test.after(() => rmSync(tmp, { recursive: true, force: true }));

/* kleine gebaute Oberfläche */
const UI = join(tmp, "ui");
mkdirSync(UI, { recursive: true });
writeFileSync(join(UI, "index.html"), '<!doctype html>\n<html lang="de">\n<head>\n  <meta charset="utf-8">\n  <title>Unterricks</title>\n</head>\n<body></body>\n</html>\n');
chmodSync(UI, 0o755);
let n = 0;
const neuesVerzeichnis = (owner = null) => { const d = join(tmp, "d" + ++n); mkdirSync(d, { mode: 0o700 }); if (owner !== null) chownSync(d, owner, owner); return d; };

/* Kindprozess mit start.mjs → {kind, ausgabe(), fertig (Promise mit Exit-Code), wartenAuf(re)} */
function starte(args, env = {}, { alsNobody = false } = {}) {
  const kind = spawn(process.execPath, [START, ...args], {
    cwd: ROOT, env: { PATH: process.env.PATH, ...env }, stdio: ["ignore", "pipe", "pipe"],
    ...(alsNobody ? { uid: NOBODY, gid: NOBODY } : {}),
  });
  let out = "";
  kind.stdout.on("data", (d) => (out += d)); kind.stderr.on("data", (d) => (out += d));
  const fertig = new Promise((ok) => kind.on("exit", (code, sig) => ok(code === null ? sig : code)));
  const wartenAuf = async (re, ms = 15000) => {
    const ende = Date.now() + ms;
    while (Date.now() < ende) { const m = re.exec(out); if (m) return m; if (kind.exitCode !== null) break; await sleep(25); }
    throw new Error("nicht gefunden: " + re + "\nAusgabe:\n" + out);
  };
  return { kind, ausgabe: () => out, fertig, wartenAuf };
}
function anfrage(ziel, { method = "GET", path = "/", headers = {}, body = null } = {}) {
  return new Promise((ok, nein) => {
    const rq = httpRequest({ ...ziel, method, path, headers: body ? { "content-type": "application/json", ...headers } : headers }, (res) => {
      const t = []; res.on("data", (d) => t.push(d)); res.on("end", () => ok({ status: res.statusCode, headers: res.headers, text: Buffer.concat(t).toString() }));
    });
    rq.on("error", nein);
    rq.end(body ? JSON.stringify(body) : undefined);
  });
}
const b64u = (n) => randomBytes(n).toString("base64url");
const einrichtung = (extra = {}) => ({ username: "lehrkraft", salt: b64u(16), authKey: b64u(32), iterations: 600000, deviceId: b64u(24), ...extra });

/* ---------- Einstellungen (reine Funktionen) ---------- */
test("Einstellungen: SETTINGS_SECRET Pflicht, Port-Vorgabe, Umgebungsdatei gewinnt, unbekannte Einträge nur als Hinweis, Meldungen ohne Werte", () => {
  const datei = (text, mode = 0o600) => () => ({ text, mode });
  const e = (argv, umgebung = {}, o = {}) => erzeugeEinstellungen({ argv, umgebung, leseDatei: o.leseDatei, uid: o.uid ?? 1000 });
  assert.throws(() => e(["--daten", "/x"]), (err) => err instanceof EinstellungsFehler && /SETTINGS_SECRET/.test(err.message));
  assert.throws(() => e(["--daten", "/x"], { SETTINGS_SECRET: "kurz" }), /SETTINGS_SECRET/);
  assert.throws(() => e([], { SETTINGS_SECRET: GEHEIM }), /Datenverzeichnis/);
  const a = e(["--daten", "/x"], { SETTINGS_SECRET: GEHEIM, NICHT_WEITERGEBEN: "1", PATH: "/bin" });
  assert.equal(a.port, 8787); assert.equal(a.serverbetrieb, false); assert.equal(a.socket, null);
  assert.deepEqual(Object.keys(a.workerEnv), ["SETTINGS_SECRET"], "nur bekannte Werte gehen an den Worker");
  assert.equal(e(["--daten=/x", "--port=0"], { SETTINGS_SECRET: GEHEIM }).port, 0);
  assert.equal(e([], { SETTINGS_SECRET: GEHEIM, UNTERRICKS_DATEN: "/y", UNTERRICKS_PORT: "9000" }).port, 9000);
  assert.throws(() => e(["--daten", "/x", "--port", "70000"], { SETTINGS_SECRET: GEHEIM }), /Port/);
  assert.throws(() => e(["--daten", "/x", "--gibtsnicht"], { SETTINGS_SECRET: GEHEIM }), /Unbekannter Parameter/);
  // nur der Name eines unbekannten Parameters, nie sein Wert (ein versehentlich übergebenes Geheimnis landete sonst im Protokoll)
  for (const a of ["--setupcode=GEHEIM-WERT-1", "GEHEIM-WERT-1"]) {
    try { e(["--daten", "/x", a], { SETTINGS_SECRET: GEHEIM }); assert.fail(); } catch (err) { assert.match(err.message, /Unbekannter Parameter/); assert.ok(!err.message.includes("GEHEIM-WERT"), err.message); }
  }
  assert.throws(() => e(["--daten", "/x", "--socket", "/tmp/s"], { SETTINGS_SECRET: GEHEIM }), /nur im Server-Betrieb/);
  const b = e(["--daten", "/x", "--umgebung", "/env"], { SETTINGS_SECRET: "aus-der-umgebung-1234567890", SETUP_CODE: "alt" },
    { leseDatei: datei("# Kommentar\nSETTINGS_SECRET=\"aus-der-datei-1234567890\"\nSETUP_CODE=\nFREMD=1\nPUBLIC_URL=https://Unterricks.de/\n") });
  assert.equal(b.workerEnv.SETTINGS_SECRET, "aus-der-datei-1234567890");
  assert.ok(!("SETUP_CODE" in b.workerEnv), "ein leerer Eintrag zählt als nicht gesetzt");
  assert.equal(b.workerEnv.PUBLIC_URL, "https://unterricks.de", "klein, ohne Schrägstrich am Ende");
  assert.deepEqual(b.warnungen, ["Unbekannter Eintrag in der Umgebungsdatei wird nicht weitergegeben: FREMD"]);
  // Einstellungen der Laufzeit in der Umgebungsdatei wirkten nicht (z. B. der Schalter für den Server-Betrieb) – deshalb ein Fehler, keine Warnung
  for (const zeile of ["UNTERRICKS_SERVERBETRIEB=1", "UNTERRICKS_SOCKET=/run/u.sock", "unterricks_serverbetrieb=1"]) {
    assert.throws(() => e(["--daten", "/x", "--umgebung", "/env"], { SETTINGS_SECRET: GEHEIM }, { leseDatei: datei(zeile + "\n") }),
      new RegExp("enthält " + zeile.split("=")[0] + " .*Befehlszeile oder die Umgebung des Prozesses"));
  }
  assert.throws(() => e(["--daten", "/x"], { SETTINGS_SECRET: GEHEIM, PUBLIC_URL: "http://unterricks.de" }), /PUBLIC_URL/);
  assert.throws(() => e(["--daten", "/x"], { SETTINGS_SECRET: GEHEIM, PUBLIC_URL: "https://unterricks.de/pfad" }), /PUBLIC_URL/);
  // Meldungen nennen nie einen Wert
  try { leseUmgebungsdatei("A=1\nGEHEIMER-WERT-OHNE-NAME\n"); assert.fail(); } catch (err) { assert.match(err.message, /Zeile 2/); assert.ok(!err.message.includes("GEHEIMER")); }
  try { e(["--daten", "/x"], { SETTINGS_SECRET: "kurz-geheim" }); } catch (err) { assert.ok(!err.message.includes("kurz-geheim")); }
  assert.ok(WORKER_WERTE.includes("PUBLIC_URL") && WORKER_WERTE.includes("SETUP_CODE"));
});

test("Einstellungen im Server-Betrieb: nur Unix-Socket, kein Port, SETUP_CODE Pflicht, keine DEV-Schalter, Umgebungsdatei nicht für andere lesbar, nicht als root", () => {
  const code = "x".repeat(SETUP_CODE_MIN);
  const e = (argv, umgebung, o = {}) => erzeugeEinstellungen({ argv: ["--serverbetrieb", "--daten", "/x", ...argv], umgebung: { SETTINGS_SECRET: GEHEIM, ...umgebung }, leseDatei: o.leseDatei, uid: o.uid ?? 1000 });
  const ok = e(["--socket", "/run/u.sock"], { SETUP_CODE: code });
  assert.equal(ok.serverbetrieb, true); assert.equal(ok.port, null); assert.equal(ok.socket, "/run/u.sock");
  assert.equal(erzeugeEinstellungen({ argv: ["--daten", "/x"], umgebung: { SETTINGS_SECRET: GEHEIM, SETUP_CODE: code, UNTERRICKS_SERVERBETRIEB: "1", UNTERRICKS_SOCKET: "/s" }, uid: 1000 }).serverbetrieb, true);
  assert.throws(() => e(["--socket", "/s", "--port", "8787"], { SETUP_CODE: code }), /nur an einem Unix-Socket/);
  assert.throws(() => e([], { SETUP_CODE: code, UNTERRICKS_PORT: "8787" }), /Port ist nicht erlaubt/);
  // der Schalter muss eindeutig sein – ein Tippfehler fällt nie still in den Entwicklungsmodus
  for (const v of ["yes", "on", "wahr", "2"]) assert.throws(() => erzeugeEinstellungen({ argv: ["--daten", "/x"], umgebung: { SETTINGS_SECRET: GEHEIM, UNTERRICKS_SERVERBETRIEB: v }, uid: 1000 }), /UNTERRICKS_SERVERBETRIEB/, v);
  for (const v of ["0", "nein", "false", ""]) assert.equal(erzeugeEinstellungen({ argv: ["--daten", "/x"], umgebung: { SETTINGS_SECRET: GEHEIM, UNTERRICKS_SERVERBETRIEB: v }, uid: 1000 }).serverbetrieb, false, v);
  assert.throws(() => e([], { SETUP_CODE: code }), /Unix-Socket/);
  assert.throws(() => e(["--socket", "/s"], {}), /SETUP_CODE Pflicht/);
  assert.throws(() => e(["--socket", "/s"], { SETUP_CODE: "zu-kurz" }), /SETUP_CODE Pflicht/);
  assert.throws(() => e(["--socket", "/s"], { SETUP_CODE: code, DEV_IGNORE_START_GATE: "1" }), /Entwicklungs-Schalter/);
  assert.throws(() => e(["--socket", "/s"], { SETUP_CODE: code }, { uid: 0 }), /root/);
  const datei = (mode) => ({ leseDatei: () => ({ text: "SETUP_CODE=" + code + "\n", mode }) });
  assert.throws(() => e(["--socket", "/s", "--umgebung", "/env"], {}, datei(0o644)), /für andere Benutzer/);
  assert.equal(e(["--socket", "/s", "--umgebung", "/env"], {}, datei(0o640)).workerEnv.SETUP_CODE, code);
});

/* ---------- Start und Ende als Prozess ---------- */
test("start.mjs startet ohne gültige Einstellungen nicht (Code 2) – ohne SETTINGS_SECRET, im Server-Betrieb mit Port oder ohne SETUP_CODE", async () => {
  const d = neuesVerzeichnis();
  for (const [args, env, re] of [
    [["--daten", d, "--port", "0", "--oberflaeche", UI], {}, /SETTINGS_SECRET/],
    [["--daten", d, "--port", "0", "--oberflaeche", UI], { SETTINGS_SECRET: "nur-kurz" }, /SETTINGS_SECRET/],
    [["--serverbetrieb", "--daten", d, "--port", "8799", "--socket", join(d, "s")], { SETTINGS_SECRET: GEHEIM, SETUP_CODE: "einrichtungscode-123" }, /Port ist nicht erlaubt/],
    [["--serverbetrieb", "--daten", d, "--socket", join(d, "s")], { SETTINGS_SECRET: GEHEIM }, /SETUP_CODE Pflicht/],
  ]) {
    const p = starte(args, env);
    assert.equal(await p.fertig, 2, p.ausgabe());
    assert.match(p.ausgabe(), re);
    assert.ok(!p.ausgabe().includes(GEHEIM) && !p.ausgabe().includes("nur-kurz"), "nie ein Geheimnis in der Ausgabe");
  }
  assert.ok(!existsSync(join(d, "db.sqlite")), "nichts angelegt");
});

test("Ohne Server-Betrieb: Port nur an 127.0.0.1, Einrichtung ohne Code wie bisher, Oberfläche und /api/health; SIGTERM beendet sauber", async () => {
  const d = neuesVerzeichnis();
  const p = starte(["--daten", d, "--port", "0", "--oberflaeche", UI], { SETTINGS_SECRET: GEHEIM });
  try {
    const [, port] = await p.wartenAuf(/läuft \(ohne Server-Betrieb\): http:\/\/127\.0\.0\.1:(\d+)/);
    const ziel = { host: "127.0.0.1", port: Number(port) };
    const h = await anfrage(ziel, { path: "/api/health" });
    assert.equal(h.status, 200); assert.equal(JSON.parse(h.text).ok, true);
    const ui = await anfrage(ziel, { path: "/" });
    assert.equal(ui.status, 200); assert.match(ui.text, /<title>Unterricks<\/title>/);
    assert.ok(ui.headers["content-security-policy"], "Sicherheits-Kopfzeilen vom Worker");
    assert.ok(!ui.text.includes("unterricks-public-url"), "ohne Einstellung bleibt index.html unverändert");
    const s = await anfrage(ziel, { method: "POST", path: "/api/teacher/setup", body: einrichtung() });
    assert.equal(s.status, 200, s.text);
    assert.ok(JSON.parse(s.text).token);
    // was die Laufzeit anlegt, ist nur für ihren Benutzer (umask 077)
    for (const f of ["db.sqlite", "laeuft.pid", "dateien/verzeichnis.sqlite"]) assert.equal(statSync(join(d, f)).mode & 0o777, 0o600, f);
    // ein zweiter Prozess auf demselben Datenverzeichnis startet nicht (er räumte sonst halbe Uploads des ersten weg)
    const zweit = starte(["--daten", d, "--port", "0", "--oberflaeche", UI], { SETTINGS_SECRET: GEHEIM });
    assert.equal(await zweit.fertig, 1, zweit.ausgabe());
    assert.match(zweit.ausgabe(), /läuft schon eine Laufzeit \(Prozess \d+\)/);
    assert.equal((await anfrage(ziel, { path: "/api/health" })).status, 200, "der erste läuft weiter");
    // von einer anderen Adresse des Rechners nicht erreichbar
    const fremd = Object.values(networkInterfaces()).flat().find((i) => i && !i.internal && i.family === "IPv4");
    if (fremd) await assert.rejects(anfrage({ host: fremd.address, port: Number(port) }, { path: "/api/health" }), /ECONNREFUSED|EHOSTUNREACH|ETIMEDOUT/);
    await assert.rejects(anfrage({ host: "::1", port: Number(port) }, { path: "/api/health" }), /ECONNREFUSED|EADDRNOTAVAIL|ENETUNREACH|EAFNOSUPPORT/);
    p.kind.kill("SIGTERM");
    assert.equal(await p.fertig, 0);
    assert.match(p.ausgabe(), /beendet sich \(SIGTERM\)/);
    assert.ok(!existsSync(join(d, "laeuft.pid")), "die Sperrdatei ist beim Beenden weg");
    // die Datenbank ist danach ganz in Ordnung und enthält die Lehrkraft
    const db = new DatabaseSync(join(d, "db.sqlite"));
    try { assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check, "ok"); assert.equal(db.prepare("SELECT COUNT(*) AS n FROM teacher").get().n, 1); }
    finally { db.close(); }
  } finally { if (p.kind.exitCode === null) p.kind.kill("SIGKILL"); }
});

test("Eine Sperrdatei eines nicht mehr laufenden Prozesses (harter Abbruch) wird übernommen – auch, wenn die Prozessnummer inzwischen ein anderer Prozess hat", async () => {
  const tot = spawn(process.execPath, ["-e", ""]);
  await new Promise((ok) => tot.on("exit", ok));
  const eigeneStart = prozessStart(process.pid);
  const faelle = [String(tot.pid) + "\n", String(tot.pid) + " 123\n"];
  // Prozessnummer lebt (dieser Testprozess), aber mit anderer Startzeit: wiederverwendete Nummer nach einem Neustart
  if (eigeneStart) faelle.push(process.pid + " " + (Number(eigeneStart) + 1) + "\n");
  for (const inhalt of faelle) {
    const d = neuesVerzeichnis();
    writeFileSync(join(d, "laeuft.pid"), inhalt);
    // Zwischendateien eines früheren Starts: alte werden weggeräumt, eine frische (ein Start, der gerade anlegt) bleibt
    writeFileSync(join(d, "laeuft.pid.aaaaaaaaaaaa"), "alt"); utimesSync(join(d, "laeuft.pid.aaaaaaaaaaaa"), new Date(0), new Date(0));
    writeFileSync(join(d, "laeuft.pid.bbbbbbbbbbbb"), "frisch");
    const p = starte(["--daten", d, "--port", "0", "--oberflaeche", UI], { SETTINGS_SECRET: GEHEIM });
    try {
      await p.wartenAuf(/läuft \(ohne Server-Betrieb\)/);
      assert.match(readFileSync(join(d, "laeuft.pid"), "utf8"), new RegExp("^" + p.kind.pid + " (\\d+|-)\n$"), "Prozessnummer und Startzeit");
      assert.deepEqual(readdirSync(d).filter((f) => f.startsWith("laeuft.pid.")), ["laeuft.pid.bbbbbbbbbbbb"], "keine eigene, keine alte Zwischendatei");
      p.kind.kill("SIGTERM");
      assert.equal(await p.fertig, 0, p.ausgabe());
    } finally { if (p.kind.exitCode === null) p.kind.kill("SIGKILL"); }
  }
  // dieselbe Prozessnummer mit passender Startzeit: läuft noch – nicht übernehmen
  if (eigeneStart) {
    const d = neuesVerzeichnis();
    writeFileSync(join(d, "laeuft.pid"), process.pid + " " + eigeneStart + "\n");
    const p = starte(["--daten", d, "--port", "0", "--oberflaeche", UI], { SETTINGS_SECRET: GEHEIM });
    assert.equal(await p.fertig, 1, p.ausgabe());
    assert.match(p.ausgabe(), /läuft schon eine Laufzeit/);
    assert.equal(readFileSync(join(d, "laeuft.pid"), "utf8"), process.pid + " " + eigeneStart + "\n", "unverändert");
  }
});

test("SIGTERM gleich nach der Meldung „läuft“ beendet sauber – die Handler stehen schon vor der Meldung", async () => {
  // Hält den Prozess direkt nach der Meldung an, wie ein ausgelasteter Rechner, der ihn genau dort unterbricht. Standen die Handler erst danach,
  // traf ein SIGTERM in dieser Lücke einen Prozess ohne Handler: Er endete hart durch das Signal (so in der CI am 17.12.2026 gesehen).
  const bremse = join(tmp, "bremse-nach-meldung.cjs");
  writeFileSync(bremse, "const log = console.log;\nconsole.log = (...a) => { log(...a); if (/l\\u00e4uft \\(/.test(String(a[0]))) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 800); };\n");
  const d = neuesVerzeichnis();
  const p = starte(["--daten", d, "--port", "0", "--oberflaeche", UI], { SETTINGS_SECRET: GEHEIM, NODE_OPTIONS: "--require=" + bremse });
  try {
    await p.wartenAuf(/läuft \(ohne Server-Betrieb\)/);
    p.kind.kill("SIGTERM");
    assert.equal(await p.fertig, 0, p.ausgabe());
    assert.match(p.ausgabe(), /beendet sich \(SIGTERM\)/);
    assert.ok(!existsSync(join(d, "laeuft.pid")), "die Sperrdatei ist beim Beenden weg");
  } finally { if (p.kind.exitCode === null) p.kind.kill("SIGKILL"); }
});

test("Server-Betrieb: nur am Unix-Socket (Rechte 0660), Adresse vom Proxy, Lehrkraft-Zugang einer leeren Instanz nur mit dem Einrichtungscode", async () => {
  const owner = ALS_ROOT ? NOBODY : null;
  const d = neuesVerzeichnis(owner), socket = join(d, "unterricks.sock"), envDatei = join(d, "umgebung");
  const CODE = "einrichtung-" + b64u(9);
  writeFileSync(envDatei, "SETTINGS_SECRET=" + GEHEIM + "\nSETUP_CODE=" + CODE + "\nPUBLIC_URL=https://test.unterricks.de\n", { mode: 0o600 });
  if (owner !== null) chownSync(envDatei, owner, owner);
  const p = starte(["--serverbetrieb", "--daten", d, "--socket", socket, "--umgebung", envDatei, "--oberflaeche", UI], {}, { alsNobody: ALS_ROOT });
  try {
    await p.wartenAuf(/läuft \(Server-Betrieb\): Unix-Socket /);
    assert.ok(!/http:\/\//.test(p.ausgabe()), "kein Port");
    assert.equal(statSync(socket).mode & 0o777, 0o660);
    const ziel = { socketPath: socket }, proxy = { "x-forwarded-for": "203.0.113.20", host: "test.unterricks.de" };
    assert.equal((await anfrage(ziel, { path: "/api/health" })).status, 400, "ohne Adresse vom Proxy keine Anfrage");
    assert.equal((await anfrage(ziel, { path: "/api/health", headers: proxy })).status, 200);
    let r = await anfrage(ziel, { method: "POST", path: "/api/teacher/setup", headers: proxy, body: einrichtung() });
    assert.equal(r.status, 403, r.text); assert.equal(JSON.parse(r.text).code, "wrong_setup_code");
    r = await anfrage(ziel, { method: "POST", path: "/api/teacher/setup", headers: proxy, body: einrichtung({ setupCode: CODE + "x" }) });
    assert.equal(r.status, 403);
    r = await anfrage(ziel, { method: "POST", path: "/api/teacher/setup", headers: proxy, body: einrichtung({ setupCode: CODE }) });
    assert.equal(r.status, 200, r.text);
    r = await anfrage(ziel, { method: "POST", path: "/api/teacher/setup", headers: proxy, body: einrichtung({ setupCode: CODE }) });
    assert.equal(r.status, 409, "danach nie wieder");
    // ein zweiter Prozess (anderes Datenverzeichnis) übernimmt den Socket eines laufenden nie
    const d2 = neuesVerzeichnis(owner);
    const zweit = starte(["--serverbetrieb", "--daten", d2, "--socket", socket, "--umgebung", envDatei, "--oberflaeche", UI], {}, { alsNobody: ALS_ROOT });
    assert.equal(await zweit.fertig, 1, zweit.ausgabe());
    assert.match(zweit.ausgabe(), /antwortet schon ein anderer Prozess/);
    assert.equal((await anfrage(ziel, { path: "/api/health", headers: proxy })).status, 200, "der erste antwortet weiter");
    // ein Datenverzeichnis, das Gruppe oder andere lesen dürfen, ist im Server-Betrieb nicht erlaubt
    const d3 = neuesVerzeichnis(owner); chmodSync(d3, 0o755);
    const offen = starte(["--serverbetrieb", "--daten", d3, "--socket", join(d3, "s.sock"), "--umgebung", envDatei, "--oberflaeche", UI], {}, { alsNobody: ALS_ROOT });
    assert.equal(await offen.fertig, 1, offen.ausgabe());
    assert.match(offen.ausgabe(), /für Gruppe oder andere zugänglich/);
    assert.ok(!existsSync(join(d3, "db.sqlite")), "nichts angelegt");
    const ui = await anfrage(ziel, { path: "/", headers: proxy });
    assert.ok(ui.text.includes('<meta name="unterricks-public-url" content="https://test.unterricks.de">'), "öffentliche Adresse für den Browser");
    p.kind.kill("SIGTERM");
    assert.equal(await p.fertig, 0, p.ausgabe());
    assert.ok(!existsSync(socket), "der Socket ist beim Beenden weg");
    assert.ok(!p.ausgabe().includes(CODE) && !p.ausgabe().includes(GEHEIM));
  } finally { if (p.kind.exitCode === null) p.kind.kill("SIGKILL"); }
});

/* ---------- Socket von systemd (Paket 1.H6C, E31) ---------- */
test("Einstellungen: --systemd-socket nur im Server-Betrieb, nicht zusammen mit --socket oder --port", () => {
  const code = "x".repeat(SETUP_CODE_MIN);
  const e = (argv, umgebung = {}) => erzeugeEinstellungen({ argv: ["--daten", "/x", ...argv], umgebung: { SETTINGS_SECRET: GEHEIM, SETUP_CODE: code, ...umgebung }, uid: 1000 });
  const ok = e(["--serverbetrieb", "--systemd-socket"]);
  assert.equal(ok.systemdSocket, true); assert.equal(ok.socket, null); assert.equal(ok.port, null);
  assert.equal(e(["--serverbetrieb", "--socket", "/s"]).systemdSocket, false, "--socket arbeitet unverändert");
  assert.throws(() => e(["--serverbetrieb", "--systemd-socket", "--socket", "/s"]), /nicht beides/);
  assert.throws(() => e(["--serverbetrieb", "--systemd-socket"], { UNTERRICKS_SOCKET: "/s" }), /nicht beides/);
  assert.throws(() => e(["--serverbetrieb", "--systemd-socket", "--port", "8787"]), /nur an einem Unix-Socket/);
  assert.throws(() => e(["--systemd-socket"]), /nur im Server-Betrieb/);
  assert.throws(() => e(["--serverbetrieb"]), /--systemd-socket/);
  assert.throws(() => e(["--serverbetrieb", "--systemd-socket=1"]), /Unbekannter Parameter/);
});

test("systemdSocket: nur LISTEN_FDS=1 für genau diesen Prozess und ein Socket an Deskriptor 3; LISTEN_* danach aus der Umgebung", () => {
  const sock = { isSocket: () => true }, datei = { isSocket: () => false };
  const u = { LISTEN_FDS: "1", LISTEN_PID: "4242", LISTEN_FDNAMES: "unterricks-test.socket", PATH: "/bin" };
  assert.equal(systemdSocket({ umgebung: u, pid: 4242, fstat: (fd) => (fd === 3 ? sock : datei) }), 3);
  assert.deepEqual(u, { PATH: "/bin" }, "kein Kindprozess erbt LISTEN_*");
  for (const [umgebung, pid, fstat, re] of [
    [{ LISTEN_FDS: "1", LISTEN_PID: "4242" }, 4243, () => sock, /keinen Socket übergeben/],
    [{ LISTEN_PID: "4242" }, 4242, () => sock, /keinen Socket übergeben/],
    [{ LISTEN_FDS: "2", LISTEN_PID: "4242" }, 4242, () => sock, /keinen Socket übergeben/],
    [{ LISTEN_FDS: "1", LISTEN_PID: "4242" }, 4242, () => datei, /kein Socket/],
    [{ LISTEN_FDS: "1", LISTEN_PID: "4242" }, 4242, () => { throw new Error("EBADF"); }, /kein Socket/],
  ]) {
    const vorher = { ...umgebung };
    assert.throws(() => systemdSocket({ umgebung, pid, fstat }), re);
    assert.deepEqual(umgebung, vorher, "abgelehnt: Umgebung unverändert");
  }
});

/* Wie systemd: Socket anlegen, dem Kind als Deskriptor 3 geben (LISTEN_FDS=1, LISTEN_PID = Prozessnummer des Kindes – „exec“ behält sie), die
   eigene Kopie schließen. art: "unix" | "tcp"; mitPid: false → LISTEN_PID eines anderen Prozesses */
async function starteMitSystemdSocket(args, { art = "unix", pfad = null, mitPid = true, alsNobody = false } = {}) {
  const srv = netServer();
  const vorlaeufig = art === "unix" ? pfad + ".neu" : null;
  await new Promise((ok) => (art === "unix" ? srv.listen(vorlaeufig, ok) : srv.listen(0, "127.0.0.1", ok)));
  if (art === "unix") chmodSync(vorlaeufig, 0o660);
  const kind = spawn("sh", ["-c", (mitPid ? "LISTEN_PID=$$ " : "LISTEN_PID=1 ") + 'exec "$0" "$@"', process.execPath, START, ...args], {
    cwd: ROOT, env: { PATH: process.env.PATH, LISTEN_FDS: "1", LISTEN_FDNAMES: "unterricks-test.socket" }, stdio: ["ignore", "pipe", "pipe", srv._handle.fd],
    ...(alsNobody ? { uid: NOBODY, gid: NOBODY } : {}),
  });
  // eigene Kopie schließen, ohne dass die Datei verschwindet (libuv löscht beim Schließen den Pfad, unter dem es lauschte)
  if (art === "unix") renameSync(vorlaeufig, pfad);
  await new Promise((ok) => srv.close(() => ok()));
  let out = "";
  kind.stdout.on("data", (d) => (out += d)); kind.stderr.on("data", (d) => (out += d));
  const fertig = new Promise((ok) => kind.on("exit", (code, sig) => ok(code === null ? sig : code)));
  const wartenAuf = async (re, ms = 15000) => {
    const ende = Date.now() + ms;
    while (Date.now() < ende) { const m = re.exec(out); if (m) return m; if (kind.exitCode !== null) break; await sleep(25); }
    throw new Error("nicht gefunden: " + re + "\nAusgabe:\n" + out);
  };
  return { kind, ausgabe: () => out, fertig, wartenAuf };
}

test("Server-Betrieb am Socket von systemd: lauscht am übergebenen Socket, Adresse vom Proxy wie am Unix-Socket, lässt ihn beim Beenden liegen", async () => {
  const owner = ALS_ROOT ? NOBODY : null;
  const d = neuesVerzeichnis(owner), envDatei = join(d, "umgebung");
  const ordner = neuesVerzeichnis(), socket = join(ordner, "test.sock");   // gehört dem Aufrufer (wie root bei systemd), nicht der Instanz
  chmodSync(ordner, 0o755);
  writeFileSync(envDatei, "SETTINGS_SECRET=" + GEHEIM + "\nSETUP_CODE=einrichtung-" + b64u(9) + "\n", { mode: 0o600 });
  if (owner !== null) chownSync(envDatei, owner, owner);
  const p = await starteMitSystemdSocket(["--serverbetrieb", "--daten", d, "--systemd-socket", "--umgebung", envDatei, "--oberflaeche", UI], { pfad: socket, alsNobody: ALS_ROOT });
  try {
    await p.wartenAuf(/läuft \(Server-Betrieb\): Socket von systemd/);
    const ziel = { socketPath: socket }, proxy = { "x-forwarded-for": "203.0.113.21", host: "test.unterricks.de" };
    assert.equal((await anfrage(ziel, { path: "/api/health" })).status, 400, "ohne Adresse vom Proxy keine Anfrage (Modus wie am Unix-Socket)");
    const h = await anfrage(ziel, { path: "/api/health", headers: proxy });
    assert.equal(h.status, 200); assert.equal(JSON.parse(h.text).ok, true);
    const vorher = statSync(socket);
    p.kind.kill("SIGTERM");
    assert.equal(await p.fertig, 0, p.ausgabe());
    const nachher = statSync(socket);
    assert.ok(nachher.isSocket(), "der Socket von systemd bleibt liegen");
    assert.equal(nachher.ino, vorher.ino); assert.equal(nachher.mode, vorher.mode); assert.equal(nachher.uid, vorher.uid);
    assert.deepEqual(readdirSync(ordner), ["test.sock"], "im Socket-Ordner nichts angelegt");
    assert.ok(!p.ausgabe().includes(GEHEIM));
  } finally { if (p.kind.exitCode === null) p.kind.kill("SIGKILL"); }
});

test("Server-Betrieb am Socket von systemd: ohne übergebenen Socket, mit fremder LISTEN_PID oder an einem TCP-Socket kein Start", async () => {
  const owner = ALS_ROOT ? NOBODY : null;
  const d = neuesVerzeichnis(owner), envDatei = join(d, "umgebung");
  writeFileSync(envDatei, "SETTINGS_SECRET=" + GEHEIM + "\nSETUP_CODE=einrichtung-" + b64u(9) + "\n", { mode: 0o600 });
  if (owner !== null) chownSync(envDatei, owner, owner);
  const args = ["--serverbetrieb", "--daten", d, "--systemd-socket", "--umgebung", envDatei, "--oberflaeche", UI];
  const ohne = starte(args, {}, { alsNobody: ALS_ROOT });
  assert.equal(await ohne.fertig, 1, ohne.ausgabe()); assert.match(ohne.ausgabe(), /keinen Socket übergeben/);
  assert.ok(!existsSync(join(d, "db.sqlite")), "ohne Socket nichts geöffnet");
  const ordner = neuesVerzeichnis(); chmodSync(ordner, 0o755);
  const fremd = await starteMitSystemdSocket(args, { pfad: join(ordner, "a.sock"), mitPid: false, alsNobody: ALS_ROOT });
  assert.equal(await fremd.fertig, 1, fremd.ausgabe()); assert.match(fremd.ausgabe(), /keinen Socket übergeben/);
  const tcp = await starteMitSystemdSocket(args, { art: "tcp", alsNobody: ALS_ROOT });
  assert.equal(await tcp.fertig, 1, tcp.ausgabe()); assert.match(tcp.ausgabe(), /kein Unix-Socket/);
  assert.ok(!/läuft/.test(tcp.ausgabe()));
});

/* ---------- Öffentliche Adresse in Worker und Browser ---------- */
function knoten(code) {
  return new Promise((ok) => {
    const k = spawn(process.execPath, ["--input-type=module", "-e", code], { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"] });
    let out = ""; k.stdout.on("data", (d) => (out += d)); k.stderr.on("data", (d) => (out += d));
    k.on("exit", (c) => ok({ code: c, out }));
  });
}
const u = (p) => JSON.stringify(new URL(p, new URL("../../", import.meta.url)).href);

test("Öffentliche Adresse im Worker: Schüler-Link, Hinweis im Schulportal und Kollegiums-Link zeigen die eingestellte Adresse; ohne Einstellung die Vorgabe", async () => {
  const mit = await knoten(`
    import { ladeWorker } from ${u("server/laufzeit/laufzeit.mjs")};
    await ladeWorker("https://unterricks.de");
    const s = await import(${u("public/shared.js")});
    const k = await import(${u("worker/colleagues.js")});
    console.log(JSON.stringify({ pub: s.PUBLIC_URL, link: s.sessionLink("k7qm4x"), portal: s.portalUnterricksBlock("K7QM4X"), kollegium: k.colleagueUrl("t".repeat(32)) }));`);
  assert.equal(mit.code, 0, mit.out);
  const j = JSON.parse(mit.out.trim().split("\n").pop());
  assert.equal(j.pub, "https://unterricks.de");
  assert.equal(j.link, "https://unterricks.de/#/schueler/code/K7QM4X");
  assert.ok(j.portal.includes("https://unterricks.de/#/schueler/code/K7QM4X") && j.portal.includes(" auf unterricks.de eingeben."));
  assert.equal(j.kollegium, "https://unterricks.de/#/kollegium/" + "t".repeat(32));
  const ohne = await knoten(`
    import { ladeWorker } from ${u("server/laufzeit/laufzeit.mjs")};
    await ladeWorker("");
    const k = await import(${u("worker/colleagues.js")});
    console.log(k.colleagueUrl("x"));`);
  assert.equal(ohne.out.trim().split("\n").pop(), "https://unterricks.janrickmer.de/#/kollegium/x");
  const zuSpaet = await knoten(`
    await import(${u("public/shared.js")});
    const { ladeWorker } = await import(${u("server/laufzeit/laufzeit.mjs")});
    try { await ladeWorker("https://unterricks.de"); console.log("geladen"); } catch (e) { console.log("abgelehnt: " + e.message); }`);
  assert.match(zuSpaet.out, /abgelehnt: Die öffentliche Adresse ließ sich für den Worker nicht setzen/, "nie zwei verschiedene Adressen in einem Prozess");
});

test("Öffentliche Adresse im Browser (<meta> aus index.html): Code-Folie mit QR-Code, Schüler-Link und Tafel-Link", async () => {
  const r = await knoten(`
    import { installDom } from ${u("test/unit/fake-dom.mjs")};
    installDom();
    const m = document.createElement("meta"); m.setAttribute("name", "unterricks-public-url"); m.setAttribute("content", "https://unterricks.de"); document.head.append(m);
    const s = await import(${u("public/shared.js")});
    const cs = await import(${u("public/codeslide.js")});
    const t = await import(${u("public/tafellib.js")});
    const { qrPath } = await import(${u("public/qr.js")});
    const el = cs.codeSlideDom({ code: "K7QM4X", title: "Test" });
    console.log(JSON.stringify({ pub: s.PUBLIC_URL, how: el.querySelector(".cs-how").textContent, qr: el.querySelector("svg.qr path").getAttribute("d") === qrPath("https://unterricks.de/#/schueler/code/K7QM4X").d,
      tafel: t.tafelUrl("0123456789abcdef", 2) }));`);
  assert.equal(r.code, 0, r.out);
  const j = JSON.parse(r.out.trim().split("\n").pop());
  assert.equal(j.pub, "https://unterricks.de");
  assert.equal(j.how, "Falls der Link nicht funktioniert: auf unterricks.de den Sitzungscode K7Q-M4X eingeben.");
  assert.equal(j.qr, true, "der QR-Code der Code-Folie führt zur eingestellten Adresse");
  assert.equal(j.tafel, "https://unterricks.de/#/lk/tafel/0123456789abcdef/2");
});

/* ---------- 90 MB hoch- und herunterladen: Datenstrom, kein Puffern der ganzen Datei ---------- */
test("90 MB hochladen und wieder herunterladen: der Prozess belegt dabei höchstens rund 150 MB zusätzlich", { timeout: 240000 }, async (t) => {
  const d = neuesVerzeichnis();
  const kind = spawn(process.execPath, ["--input-type=module", "-e", `
    import { erzeugeEinstellungen } from ${u("server/laufzeit/einstellungen.mjs")};
    import { starteLaufzeit } from ${u("server/laufzeit/laufzeit.mjs")};
    const e = erzeugeEinstellungen({ argv: ["--daten", ${JSON.stringify(d)}, "--port", "0", "--oberflaeche", ${JSON.stringify(UI)}], umgebung: { SETTINGS_SECRET: ${JSON.stringify(GEHEIM)} } });
    const lauf = await starteLaufzeit(e, { log: () => {} });
    process.on("message", async (m) => {
      if (m === "speicher") { if (global.gc) global.gc(); process.send({ rss: process.memoryUsage().rss, maxRss: process.resourceUsage().maxRSS * 1024 }); }
      if (m === "ende") { await lauf.beenden(); process.exit(0); }
    });
    process.send({ port: lauf.adresse.port });`], { cwd: ROOT, stdio: ["ignore", "inherit", "inherit", "ipc"] });
  const nachricht = () => new Promise((ok) => kind.once("message", ok));
  try {
    const { port } = await nachricht();
    const ziel = { host: "127.0.0.1", port };
    const token = JSON.parse((await anfrage(ziel, { method: "POST", path: "/api/teacher/setup", body: einrichtung() })).text).token;
    const id = "0123456789abcdef";
    const db = new DatabaseSync(join(d, "db.sqlite"));
    try { db.exec("PRAGMA busy_timeout = 5000"); db.prepare("INSERT INTO lessons(id, subject, klass, title, lesson_date, code, created_at, updated_at) VALUES(?, 'powi', '8B', 'Speichertest', '2026-12-14', 'S1H2AB', 1, 1)").run(id); }
    finally { db.close(); }
    const hoch = (bytes) => new Promise((ok, nein) => {
      const block = Buffer.alloc(1024 * 1024); for (let i = 0; i < block.length; i++) block[i] = (i * 31 + 7) & 0xff;
      const h = createHash("sha256");
      const rq = httpRequest({ ...ziel, method: "POST", path: "/api/teacher/lessons/" + id + "/files?area=teacher&name=gross.bin",
        headers: { authorization: "Bearer " + token, "content-type": "application/octet-stream", "content-length": String(bytes) } }, (res) => {
        const t = []; res.on("data", (x) => t.push(x)); res.on("end", () => ok({ status: res.statusCode, json: JSON.parse(Buffer.concat(t).toString() || "null"), hash: h.digest("hex") }));
      });
      rq.on("error", nein);
      let rest = bytes;
      const weiter = () => {
        while (rest > 0) {
          const teil = rest >= block.length ? block : block.subarray(0, rest);
          rest -= teil.length; h.update(teil);
          if (!rq.write(teil)) { rq.once("drain", weiter); return; }
        }
        rq.end();
      };
      weiter();
    });
    const runter = (fileId) => signLink(GEHEIM, ["dl", fileId, "a"], 60000).then(({ e, s }) => new Promise((ok, nein) => {
      httpRequest({ ...ziel, path: "/api/dl/" + fileId + "?d=a&e=" + e + "&s=" + encodeURIComponent(s) }, (res) => {
        const h = createHash("sha256"); let n = 0;
        res.on("data", (x) => { n += x.length; h.update(x); }); res.on("end", () => ok({ status: res.statusCode, n, hash: h.digest("hex"), len: res.headers["content-length"] }));
      }).on("error", nein).end();
    }));
    // aufwärmen (Module, JIT, Datenbank), dann messen
    const klein = await hoch(2 * 1024 * 1024);
    assert.equal(klein.status, 200, JSON.stringify(klein.json));
    assert.equal((await runter(klein.json.file.id)).hash, klein.hash);
    kind.send("speicher"); const vorher = await nachricht();
    const GROSS = 90 * 1024 * 1024;
    const up = await hoch(GROSS);
    assert.equal(up.status, 200, JSON.stringify(up.json));
    assert.equal(up.json.file.size, GROSS);
    const down = await runter(up.json.file.id);
    assert.equal(down.status, 200);
    assert.equal(down.len, String(GROSS), "content-length beim Herunterladen");
    assert.equal(down.n, GROSS);
    assert.equal(down.hash, up.hash, "Byte für Byte dieselbe Datei");
    kind.send("speicher"); const nachher = await nachricht();
    const mehr = nachher.maxRss - vorher.rss;
    t.diagnostic("Arbeitsspeicher: vorher " + Math.round(vorher.rss / 1048576) + " MB, Höchststand danach " + Math.round(nachher.maxRss / 1048576) + " MB, zusätzlich " + Math.round(mehr / 1048576) + " MB");
    assert.ok(mehr < 150 * 1024 * 1024, "zusätzlich belegt: " + Math.round(mehr / 1024 / 1024) + " MB (vorher " + Math.round(vorher.rss / 1048576) + " MB)");
    kind.send("ende");
    assert.equal(await new Promise((ok) => kind.on("exit", ok)), 0);
  } finally { if (kind.exitCode === null) kind.kill("SIGKILL"); }
});
