// test/umzug/umzug.mjs – Ende-zu-Ende-Test „Umzug“ (Paket 1.H7): npm run test:umzug
//
// Startet das Altsystem lokal (Kopie von worker/ und public/ unter „wrangler dev“ mit genau den zwei Schlüssel-Konstanten durch Testschlüssel
// ersetzt), füllt es über seine Schnittstellen und die lokale Datenbank mit erfundenen Daten (Lehrkraft, Sitzungen, Eltern- und Kollegiums-Link,
// Konnektor-Schlüssel, KI-Schlüssel, Papierkorb, Podcast, Datei mit 100 MB, Tafelbild mit Foto, laufende Präsentation mit offener Umfrage und
// offener Sammlung) und zieht es mit den Auftragsarten aus server/umzug/arten.mjs in zwei echte Node-Instanzen um (server/start.mjs):
//   1. umzug-probe → „test“: entschärft (Zugänge ungültig, Testzugang bleibt), Tabellen gegen die Datenbank des Altsystems, Dateien bytegleich
//   2. Abbruch mitten im Lauf und Fortsetzen; zweiter Lauf ohne Änderung (keine Datei, höchstens ein Zehntel der Anfragen)
//   3. umzug-endgueltig: abgelehnt, solange nicht eingefroren; dann → „live“: Links neu versiegelt und gültig, altes Passwort gilt,
//      Konnektor-Schlüssel nicht, locks leer, KI-Einstellung „eigener Dienst“ ohne Schlüssel
//   4. testdaten-auffrischen (live → test) und Verfall der Testkopie (vorgestellte Uhr)
//   5. Prüfbericht: erste Zeile, offene Runden, keine Inhalte
// Läuft nicht in der CI (dort gibt es kein wrangler); vorher „npm run build“ nicht nötig. UMZUG_BEHALTEN=1 lässt den Arbeitsordner stehen.
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, cpSync, readFileSync, writeFileSync, rmSync, readdirSync, existsSync, statSync, createWriteStream } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash, randomBytes, generateKeyPairSync } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const { erzeugeUmzugArten, VERFALL_MS } = await import(join(ROOT, "server/umzug/arten.mjs"));
const { tausche } = await import(join(ROOT, "server/umzug/tausch.mjs"));
const { KI_LIVE } = await import(join(ROOT, "server/umzug/aufbau.mjs"));
const { pruefeAufbau } = await import(join(ROOT, "server/umzug/pruefung.mjs"));
const { pfade } = await import(join(ROOT, "server/system/pfade.mjs"));
const { schreibeStatus } = await import(join(ROOT, "server/status/schreiben.mjs"));
const { verboteneFunde } = await import(join(ROOT, "server/status/felder.mjs"));
const { objektPfad, abzugDatenbank } = await import(join(ROOT, "server/sicherung/abzug.mjs"));
const { sealSecret } = await import(join(ROOT, "worker/lib.js"));
const { erzeugeAbruf } = await import(join(ROOT, "server/umzug/abruf.mjs"));
const { ladeSchluessel } = await import(join(ROOT, "server/umzug/protokoll.mjs"));
const { raumId } = await import(join(ROOT, "server/umzug/daten.mjs"));
const { deserialize } = await import("node:v8");

const T = mkdtempSync(join(process.env.UMZUG_TMP || tmpdir(), "unterricks-umzug-"));
const PORT = { alt: 8797, live: 8796, test: 8795 };
const GEHEIM = { alt: "umzug-altsystem-geheimnis-erfunden", live: "umzug-live-geheimnis-erfunden-0123456", test: "umzug-test-geheimnis-erfunden-0123456" };
const SETUP_CODE_TEST = "TESTCODE-ERFUNDEN-1";
const b64u = (n) => randomBytes(n).toString("base64url");
const sha = (b) => createHash("sha256").update(b).digest("hex");
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
let fehler = 0;
const schritt = (t) => console.log("\n▶ " + t);
function pruefe(ok, text) { if (ok) console.log("  ✓ " + text); else { fehler++; console.log("  ✗ " + text); } }

/* ---------- Schlüssel und Kopie des Altsystems ---------- */
const roh = (k) => Buffer.from(k.export({ format: "jwk" }).x, "base64url").toString("base64");
const SIG = generateKeyPairSync("ed25519"), VER = generateKeyPairSync("x25519");
function kopiereAltsystem() {
  const alt = join(T, "alt");
  mkdirSync(join(alt, "dist"), { recursive: true });
  cpSync(join(ROOT, "worker"), join(alt, "worker"), { recursive: true });
  cpSync(join(ROOT, "public"), join(alt, "public"), { recursive: true });
  writeFileSync(join(alt, "dist", "index.html"), "<!DOCTYPE html><title>Altsystem (Test)</title>");
  // genau die zwei Konstanten ersetzen – sonst nichts
  const p = join(alt, "worker", "umzug.js");
  let s = readFileSync(p, "utf8"), n = 0;
  s = s.replace(/^(const SIGNATUR_SCHLUESSEL = )"[A-Za-z0-9+/]{43}=";/m, (_, a) => { n++; return a + JSON.stringify(roh(SIG.publicKey)) + ";"; });
  s = s.replace(/^(const VERSCHLUESSELUNG_SCHLUESSEL = )"[A-Za-z0-9+/]{43}=";/m, (_, a) => { n++; return a + JSON.stringify(roh(VER.publicKey)) + ";"; });
  if (n !== 2) throw new Error("Die zwei Schlüssel-Konstanten wurden in worker/umzug.js nicht gefunden (" + n + ").");
  writeFileSync(p, s);
  // ohne die Bindungen, die nur mit Anmeldung bei Cloudflare gehen (KI, Browser); Dateien der Oberfläche: Platzhalter
  const w = readFileSync(join(ROOT, "wrangler.jsonc"), "utf8").replace(/^\s*"\$schema".*\n/m, "").replace(/^\s*"ai":.*\n/m, "").replace(/^\s*"browser":.*\n/m, "");
  writeFileSync(join(alt, "wrangler.jsonc"), w);
  return alt;
}
const ALT = kopiereAltsystem(), PERSIST = join(T, "alt-daten");
const WRANGLER = join(ROOT, "node_modules", ".bin", "wrangler");
const wenv = { ...process.env, WRANGLER_SEND_METRICS: "false", NO_PROXY: "127.0.0.1,localhost", no_proxy: "127.0.0.1,localhost" };
let wrangler = null;
// eingefroren antwortet das Altsystem auf /api/health mit 503 „umgezogen“ (worker/umgezogen.js, 2.H1) – auch das heißt: es läuft
const bereit = (r, v) => (v.UMZUG_EINGEFROREN === "ja" ? r.status === 503 : r.ok);
async function starteAltsystem(vars = {}) {
  const v = { SETTINGS_SECRET: GEHEIM.alt, DEV_IGNORE_START_GATE: "1", ...vars };
  wrangler = spawn(WRANGLER, ["dev", "--local", "--port", String(PORT.alt), "--persist-to", PERSIST, ...Object.entries(v).flatMap(([k, x]) => ["--var", k + ":" + x])],
    { cwd: ALT, env: wenv, stdio: ["ignore", "pipe", "pipe"], detached: true });
  const log = createWriteStream(join(T, "wrangler.log"), { flags: "a" });
  wrangler.stdout.pipe(log); wrangler.stderr.pipe(log);
  for (let i = 0; i < 90; i++) { await warte(1000); try { if (bereit(await fetch("http://127.0.0.1:" + PORT.alt + "/api/health"), v)) return; } catch {} }
  throw new Error("wrangler dev antwortet nicht");
}
async function stoppe(proc) {
  if (!proc || proc.exitCode !== null) return;
  try { process.kill(-proc.pid, "SIGTERM"); } catch {}
  for (let i = 0; i < 50 && proc.exitCode === null; i++) await warte(100);
  try { process.kill(-proc.pid, "SIGKILL"); } catch {}
}
// wrangler-Befehle asynchron (ein blockierter Test ließe die offenen Verbindungen zum Altsystem veralten)
function wr(args, was) {
  return new Promise((ok, nein) => {
    const p = spawn(WRANGLER, args, { cwd: ALT, env: wenv, stdio: ["ignore", "pipe", "pipe"] });
    let err = ""; p.stdout.on("data", () => {}); p.stderr.on("data", (d) => { err = (err + d).slice(-800); });
    p.on("close", (code) => (code === 0 ? ok() : nein(new Error(was + ": " + err))));
  });
}
const d1 = (sqlDatei) => wr(["d1", "execute", "unterricks-db", "--local", "--persist-to", PERSIST, "--file", sqlDatei], "d1 execute");
const r2put = (key, datei, typ) => wr(["r2", "object", "put", "unterricks-files/" + key, "--local", "--persist-to", PERSIST, "--file", datei, ...(typ ? ["--content-type", typ] : [])], "r2 put");

/* ---------- HTTP ---------- */
async function api(port, methode, pfad, { body, token } = {}, nochmal = true) {
  let res;
  try { res = await fetch("http://127.0.0.1:" + port + pfad, { method: methode, headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }); }
  catch (e) { if (nochmal && e?.cause?.code === "UND_ERR_SOCKET") return api(port, methode, pfad, { body, token }, false); throw e; }   // veraltete Verbindung
  let d = null; try { d = await res.json(); } catch {}
  return { status: res.status, d };
}

/* ---------- erfundene Daten ---------- */
const LEHRKRAFT = { username: "lehrkraft-erfunden", salt: b64u(16), authKey: b64u(32), deviceId: b64u(32) };
const L = { gs: "1111111111111111", poll: "2222222222222222", sammel: "3333333333333333", weg: "4444444444444444" };
const FOLIEN = "5555555555555555", FOLIEN2 = "6666666666666666", GROSS = "abababababababab";
const GROSS_BYTES = 100 * 1024 * 1024;   // Kriterium 13: eine 100-MB-Datei (Obergrenze einer Anfrage im Altsystem)
const MATERIAL = Array.from({ length: 12 }, (_, i) => "e" + String(i).padStart(15, "0"));
const FOLIENBILDER = 4;
const KI = "gsk_umzugE2ETestSchluesselErfunden0123";
const STUDENT_TOKEN = b64u(24);
const DATEIEN = {}, BILDER = {};
/* Folien und Foto vom Tafelbild der Präsentation über die Schnittstelle einer Instanz (signierte Links) – bytegleich mit dem Altsystem? */
async function folienGleich(port, token) {
  const r = await api(port, "GET", "/api/teacher/files/" + FOLIEN + "/slides", { token });
  if (r.status !== 200 || r.d?.pages !== FOLIENBILDER || r.d.urls?.length !== FOLIENBILDER) return "Folienliste: " + r.status + " " + JSON.stringify(r.d).slice(0, 200);
  for (let n = 1; n <= FOLIENBILDER; n++) {
    const b = Buffer.from(await (await fetch("http://127.0.0.1:" + port + r.d.urls[n - 1])).arrayBuffer());
    if (!b.equals(BILDER["folie" + n])) return "Folie " + n + " nicht bytegleich";
  }
  const foto = (r.d.tafel?.photos || [])[0];
  if (!foto || !foto.url) return "kein Foto vom Tafelbild: " + JSON.stringify(r.d.tafel).slice(0, 200);
  const b = Buffer.from(await (await fetch("http://127.0.0.1:" + port + foto.url)).arrayBuffer());
  return b.equals(BILDER.foto) ? null : "Foto vom Tafelbild nicht bytegleich";
}
async function fuelleAltsystem() {
  const s = await api(PORT.alt, "POST", "/api/teacher/setup", { body: { ...LEHRKRAFT, iterations: 600000 } });
  if (s.status !== 200) throw new Error("Einrichtung der Lehrkraft im Altsystem: " + s.status + " " + JSON.stringify(s.d));
  const tok = s.d.token;
  const zeit = Date.now();
  const sql = [
    `INSERT INTO gs_courses (id, grade, classes, school_year, created_at, updated_at) VALUES ('gs0a1b2c3d', 2, '["a"]', '2026/27', ${zeit}, ${zeit})`,
    `INSERT INTO lessons (id, subject, klass, title, code, created_at, updated_at, lesson_date) VALUES ('${L.gs}', 'gs', 'gs0a1b2c3d', 'Erfundene Religionsstunde', 'GSA234', ${zeit}, ${zeit}, '2026-12-01')`,
    `INSERT INTO lessons (id, subject, klass, title, code, created_at, updated_at) VALUES ('${L.poll}', 'powi', '8a', 'Erfundene Umfragestunde https://unterricks.janrickmer.de/#/x', 'ABC234', ${zeit}, ${zeit})`,
    `INSERT INTO lessons (id, subject, klass, title, code, created_at, updated_at) VALUES ('${L.sammel}', 'powi', '8a', 'Erfundene Sammelstunde', 'XYZ789', ${zeit}, ${zeit})`,
    `INSERT INTO units (id, subject, klass, title, created_at, updated_at, revise) VALUES ('7777777777777777', 'powi', '8a', 'Erfundene Einheit', ${zeit}, ${zeit}, '{"krank":1}')`,
    `INSERT INTO trash (id, kind, title, lesson_ids, deleted_at) VALUES ('8888888888888888', 'lesson', 'Erfundene gelöschte Stunde', '["${L.weg}"]', ${zeit})`,
    `INSERT INTO podcasts (id, day, r2_key, mime, size, created_at, delete_after) VALUES ('9999999999999999', '2026-12-01', 'podcast/9999999999999999', 'audio/mpeg', 7, ${zeit}, ${zeit + 864e5 * 30})`,
    `INSERT INTO settings (key, value) VALUES ('ai', '${JSON.stringify({ keys: { groq: await sealSecret(GEHEIM.alt, KI) }, custom: { base: "" }, tasks: { planning: { provider: "groq", model: "m" } }, fallbacks: [] })}') ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    `INSERT INTO settings (key, value) VALUES ('fb_link', '{"url":"https://feibeitsblatt.example","sealed":"erfunden"}') ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    `INSERT INTO locks (k, fails, window_start, locked_until) VALUES ('t:unknown', 1, ${zeit}, 0)`,
    `INSERT INTO student_devices (id, token_hash, klass, subject, created_at, last_seen) VALUES ('dev-erfunden-1', '${sha(STUDENT_TOKEN)}', '8a', 'powi', ${zeit}, ${zeit})`,
    `INSERT INTO student_access (device_id, lesson_id, joined_at) VALUES ('dev-erfunden-1', '${L.poll}', ${zeit})`,
  ];
  // eine echte Präsentation mit Folienbildern und Foto vom Tafelbild (Zeilen in files und slides wie nach dem Hochladen), Material, eine Datei mit 100 MB
  const datei = (id, lesson, area, name, mime, size, extra = {}) => {
    const sp = ["id", "lesson_id", "area", "kind", "name", "mime", "size", "status", "source", "created_at", "updated_at", ...Object.keys(extra)];
    const q = (v) => (typeof v === "number" ? String(v) : "'" + String(v).replace(/'/g, "''") + "'");
    sql.push("INSERT INTO files (" + sp.join(", ") + ") VALUES (" + [id, lesson, area, "file", name, mime, size, "ready", "upload", zeit, zeit, ...Object.values(extra)].map(q).join(", ") + ")");
  };
  BILDER.pdf = Buffer.concat([Buffer.from("%PDF-1.4 erfundene Folien\n"), randomBytes(50_000)]);
  for (let n = 1; n <= FOLIENBILDER; n++) BILDER["folie" + n] = randomBytes(30_000 + n);
  BILDER.foto = randomBytes(120_000);
  datei(FOLIEN, L.poll, "presentation", "Erfundene Folien.pdf", "application/pdf", BILDER.pdf.length, { pages: FOLIENBILDER,
    tafel_slides: JSON.stringify({ v: 1, list: [{ n: 1, box: { x: 10, y: 10, w: 80, h: 60 } }] }), tafel_photos: JSON.stringify({ v: 1, list: [{ n: 1, v: 1, w: 800, h: 600, size: BILDER.foto.length, at: zeit }] }),
    tafel_size: BILDER.foto.length });   // Speicherform wie public/tafellib.js (tafelSlidesStore, tafelPhotosStore)
  for (let n = 1; n <= FOLIENBILDER; n++) sql.push(`INSERT INTO slides (file_id, n, size, w, h) VALUES ('${FOLIEN}', ${n}, ${BILDER["folie" + n].length}, 1600, 900)`);
  datei(GROSS, L.poll, "student", "Erfundene große Datei.bin", "application/octet-stream", GROSS_BYTES);
  MATERIAL.forEach((id, i) => datei(id, L.sammel, "student", "Erfundenes Material " + i + ".txt", "text/plain", Buffer.byteLength("Erfundenes Material " + i)));
  // viele Zeilen: mehrere Seiten je Tabelle (und eine sinnvolle Zahl Anfragen für den Vergleich zweier Läufe)
  for (let i = 0; i < 300; i++) sql.push("INSERT INTO chat (lesson_id, role, content, created_at) VALUES " + Array.from({ length: 100 }, (_, j) => `('${L.poll}', 'user', 'Erfundener Planungstext ${i * 100 + j}', ${zeit + i * 100 + j})`).join(", "));
  writeFileSync(join(T, "seed.sql"), sql.join(";\n") + ";\n");
  await d1(join(T, "seed.sql"));
  // Dateien (eine mit 100 MB)
  const dateien = [
    // Schlüssel wie im Altsystem (worker/files.js: fileKey, slideKey, tafelKey)
    ["l/" + L.poll + "/f/" + FOLIEN, BILDER.pdf, "application/pdf"],
    ...Array.from({ length: FOLIENBILDER }, (_, i) => ["l/" + L.poll + "/p/" + FOLIEN + "/" + (i + 1) + ".img", BILDER["folie" + (i + 1)], "image/jpeg"]),
    ["l/" + L.poll + "/t/" + FOLIEN + "/1-1.jpg", BILDER.foto, "image/jpeg"],
    ["l/" + L.poll + "/f/" + GROSS, randomBytes(GROSS_BYTES), "application/octet-stream"],
    ["l/" + L.weg + "/f/alt.txt", Buffer.from("Sitzung im Papierkorb"), "text/plain"],
    ["trash/8888888888888888.json", Buffer.from("{\"erfunden\":true}"), "application/json"],
    ["podcast/9999999999999999", Buffer.from("mp3mp3!"), "audio/mpeg"],
  ];
  MATERIAL.forEach((id, i) => dateien.push(["l/" + L.sammel + "/f/" + id, Buffer.from("Erfundenes Material " + i), "text/plain"]));
  mkdirSync(join(T, "dateien"), { recursive: true });
  for (const [i, [k, b, t]] of dateien.entries()) { const p = join(T, "dateien", "d" + i); writeFileSync(p, b); await r2put(k, p, t); DATEIEN[k] = b; }
  // Eltern-Link, Kollegiums-Link, Konnektor-Schlüssel – über die Schnittstelle
  const pl = await api(PORT.alt, "POST", "/api/teacher/lessons/" + L.gs + "/parent-link", { token: tok, body: { renew: true } });
  const kl = await api(PORT.alt, "POST", "/api/teacher/colleague-links", { token: tok, body: { scope: "lesson", id: L.poll, name: "Kollegin Erfunden" } });
  const mcp = await api(PORT.alt, "POST", "/api/teacher/mcp", { token: tok, body: {} });
  if (pl.status !== 200 || kl.status !== 200 || mcp.status !== 200) throw new Error("Links im Altsystem: " + [pl.status, kl.status, mcp.status].join(" ") + " " + JSON.stringify([pl.d, kl.d, mcp.d]));
  return { tok, eltern: pl.d.token, kollegium: kl.d.link.url.split("/").pop(), mcp: mcp.d.token };
}
/* laufende Präsentationen: offene Umfrage (eine Stimme) und offene Sammlung; Tafelbild mit Foto im Raum */
async function liveRaeume(tok) {
  const socks = [];
  const verbinde = async (lid) => {
    const t = await api(PORT.alt, "POST", "/api/teacher/lessons/" + lid + "/live-ticket", { token: tok, body: {} });
    if (t.status !== 200) throw new Error("live-ticket: " + t.status);
    const ws = new WebSocket("ws://127.0.0.1:" + PORT.alt + t.d.url);
    await new Promise((ok, nein) => { ws.onopen = ok; ws.onerror = () => nein(new Error("WebSocket")); });
    socks.push(ws);
    return ws;
  };
  const w1 = await verbinde(L.poll);
  w1.send(JSON.stringify({ t: "start", fileId: FOLIEN, pages: 4, slide: 2, title: "Erfundene Folien",
    pollSlides: [{ n: 2, q: "Erfundene Umfrage?", options: ["Ja", "Nein"] }],
    tafel: { slides: [{ n: 1, box: { x: 10, y: 10, w: 80, h: 60 } }], photos: [{ n: 1, v: 1, w: 800, h: 600, size: 120000, at: Date.now() }] } }));
  await warte(500);
  const v = await api(PORT.alt, "POST", "/api/student/lessons/" + L.poll + "/poll", { token: STUDENT_TOKEN, body: { k: FOLIEN + ":2", choice: 0 } });
  if (v.status !== 200) throw new Error("Stimme: " + v.status + " " + JSON.stringify(v.d));
  const w2 = await verbinde(L.sammel);
  w2.send(JSON.stringify({ t: "start", fileId: FOLIEN2, pages: 3, slide: 1, title: "Erfundene Sammlung", collectSlides: [{ n: 1, kind: "cloud", q: "Erfundene Sammelfrage?" }] }));
  await warte(500);
  return socks;
}

/* ---------- Server (Systemebene) in Wegwerf-Ordnern, Instanzen als Node-Prozesse ---------- */
const P = pfade(join(T, "server"));
for (const d of [join(P.etc, "umzug"), P.zustand, P.daten, P.sicherungen, P.status]) mkdirSync(d, { recursive: true, mode: 0o700 });
writeFileSync(join(P.etc, "umzug", "signatur.pem"), SIG.privateKey.export({ format: "pem", type: "pkcs8" }), { mode: 0o600 });
writeFileSync(join(P.etc, "umzug", "verschluesselung.pem"), VER.privateKey.export({ format: "pem", type: "pkcs8" }), { mode: 0o600 });
writeFileSync(join(P.etc, "live.env"), "SETTINGS_SECRET=" + GEHEIM.live + "\n", { mode: 0o600 });
const DIST = join(ALT, "dist");
const instanzen = {};
function starteInstanz(i) {
  mkdirSync(join(P.daten, i), { recursive: true, mode: 0o700 });
  const env = { PATH: process.env.PATH, SETTINGS_SECRET: GEHEIM[i], DEV_IGNORE_START_GATE: "1", ...(i === "test" ? { SETUP_CODE: SETUP_CODE_TEST } : {}) };
  const p = spawn(process.execPath, [join(ROOT, "server/start.mjs"), "--daten", join(P.daten, i), "--port", String(PORT[i]), "--oberflaeche", DIST], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"], detached: true });
  p.stdout.on("data", () => {}); p.stderr.on("data", () => {});
  instanzen[i] = p;
}
const gesund = async (i) => { for (let n = 0; n < 60; n++) { try { if ((await fetch("http://127.0.0.1:" + PORT[i] + "/api/health")).ok) return true; } catch {} await warte(250); } return false; };
const sys = {
  aufrufe: [],
  systemctl(befehl, ...einheiten) {
    sys.aufrufe.push(befehl + " " + einheiten.join(" "));
    const i = /unterricks-(live|test)\./.exec(einheiten[0] || "")?.[1];
    if (!i) return 0;
    if (befehl === "stop") { const p = instanzen[i]; if (p && p.exitCode === null) { try { process.kill(-p.pid, "SIGTERM"); } catch {} spawnSync("sleep", ["1"]); } delete instanzen[i]; }
    if (befehl === "start" && !instanzen[i]) starteInstanz(i);
    return 0;
  },
  chown: () => 0,
  befehl: () => ({ code: 0, stdout: "", stderr: "" }),
  alsBenutzer: ({ args }) => { const r = spawnSync(process.execPath, ["--no-warnings", ...args], { encoding: "utf8" }); return { code: r.status, stdout: r.stdout, stderr: r.stderr }; },
};
// Anfragen ans Altsystem zählen; „Netz weg“ ab einer Zahl
const netz = { n: 0, dateien: 0, wegAb: Infinity };
// Messung für Kriterium 13 unter workerd (wrangler dev): je Anfrage die Rechenzeit aller Threads der workerd-Prozesse (/proc/…/schedstat, ns) vom
// Absenden bis zum Kopf der Antwort – eine Obergrenze der Rechenzeit des Exports, denn sie enthält die nachgebildeten D1, R2 und Durable Objects
// (in Cloudflare nicht Rechenzeit des Workers); dazu die Zeit bis zum Kopf (mit Warten auf diese Nachbildungen). Der Inhalt einer Datei fließt
// danach ohne Rechenzeit des Workers aus R2. Die Anfragen des Imports laufen nacheinander.
const MESSUNG = [];
function workerdCpuNs() {
  if (!wrangler || process.platform !== "linux") return null;
  const eltern = new Map();
  for (const d of readdirSync("/proc")) {
    if (!/^\d+$/.test(d)) continue;
    try { const m = /^\d+ \((.*)\) \S (\d+)/.exec(readFileSync("/proc/" + d + "/stat", "utf8")); if (m) eltern.set(Number(d), { comm: m[1], ppid: Number(m[2]) }); } catch {}
  }
  const nachfahre = (pid) => { for (let p = pid, i = 0; p > 1 && i < 50; i++) { if (p === wrangler.pid) return true; p = eltern.get(p)?.ppid; } return false; };
  let ns = 0, gefunden = false;
  for (const [pid, x] of eltern) {
    if (!/workerd/.test(x.comm) || !nachfahre(pid)) continue;
    gefunden = true;
    try { for (const t of readdirSync("/proc/" + pid + "/task")) ns += Number(readFileSync("/proc/" + pid + "/task/" + t + "/schedstat", "utf8").split(" ")[0]); } catch {}
  }
  return gefunden ? ns : null;
}
const messArt = (url) => {
  const p = url.pathname.replace(/^\/api\/umzug\//, "");
  if (p === "datei") return url.searchParams.get("schluessel") === "l/" + L.poll + "/f/" + GROSS ? "datei 100 MB (bis zum Kopf)" : "datei (bis zum Kopf)";
  if (p.startsWith("tabelle/")) return ["lessons", "colleague_links"].includes(p.slice(8)) ? "tabelle mit geöffneten Werten" : p === "tabelle/chat" ? "tabelle chat (größte)" : "tabelle";
  return p.startsWith("raum/") ? "raum" : p;
};
const zaehlFetch = async (u, init) => {
  netz.n++; if (netz.n > netz.wegAb) throw new TypeError("Netz weg (Test)");
  const url = new URL(String(u)); if (url.pathname === "/api/umzug/datei") netz.dateien++;
  const c0 = workerdCpuNs(), t0 = performance.now(), res = await fetch(u, init), ms = performance.now() - t0, c1 = workerdCpuNs();
  MESSUNG.push({ art: messArt(url), ms, cpu: c0 !== null && c1 !== null ? (c1 - c0) / 1e6 : null });
  return res;
};
function zeigeMessung() {
  const arten = [...new Set(MESSUNG.map((m) => m.art))].sort();
  console.log("\n▶ Messung (Kriterium 13; workerd lokal, ms: Rechenzeit von workerd samt nachgebildeter D1/R2 | Zeit bis zum Kopf)");
  const kurz = (z) => { z = z.sort((x, y) => x - y); const q = (f) => z[Math.min(z.length - 1, Math.floor(f * z.length))]; return "Median " + q(0.5).toFixed(1) + " · 95 % " + q(0.95).toFixed(1) + " · höchstens " + z[z.length - 1].toFixed(1); };
  for (const a of arten) {
    const m = MESSUNG.filter((x) => x.art === a), cpu = m.map((x) => x.cpu).filter((x) => x !== null);
    console.log("  " + a + " (" + m.length + "): " + (cpu.length ? kurz(cpu) : "Rechenzeit nicht messbar") + " | " + kurz(m.map((x) => x.ms)));
  }
}
const uhr = { t: null };
const jetzt = () => uhr.t ?? Date.now();
const umzug = () => erzeugeUmzugArten({ sys, P, node: process.execPath, codeDir: ROOT, fetch: zaehlFetch, jetzt, warte: (ms) => warte(Math.min(ms, 200)), basis: "http://127.0.0.1:" + PORT.alt, platzFrei: () => 1e15,
  tausch: (o) => tausche({ ...o, pruefe: async (socket, dist) => ((await gesund(o.instanz)) ? null : "keine_antwort") }) });
const bericht = () => JSON.parse(readFileSync(join(P.zustand, "umzug-bericht.json"), "utf8"));

/* Datenbank des Altsystems (lokales D1) als stimmiger Abzug ohne die internen Tabellen von Cloudflare */
function altDatenbank(name) {
  const ordner = join(PERSIST, "v3", "d1", "miniflare-D1DatabaseObject");
  const datei = readdirSync(ordner).filter((f) => f.endsWith(".sqlite")).map((f) => join(ordner, f)).sort((a, b) => statSync(b).size - statSync(a).size)[0];
  const ziel = join(T, name);
  rmSync(ziel, { force: true });
  abzugDatenbank(datei, ziel);
  const db = new DatabaseSync(ziel);
  for (const t of db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND (name LIKE '\\_cf%' ESCAPE '\\' OR name LIKE 'd1\\_%' ESCAPE '\\')").all()) db.exec('DROP TABLE "' + t.name + '"');
  db.close();
  return ziel;
}
/* Prüfkopie einer entschärften Instanz ohne den eingetragenen Testzugang (der Import prüft vor dem Eintragen) */
function pruefkopie(daten) {
  const k = join(T, "pruefkopie");
  rmSync(k, { recursive: true, force: true }); mkdirSync(k, { recursive: true });
  abzugDatenbank(join(daten, "db.sqlite"), join(k, "db.sqlite"));
  cpSync(join(daten, "dateien"), join(k, "dateien"), { recursive: true });
  const db = new DatabaseSync(join(k, "db.sqlite")); db.exec("DELETE FROM teacher"); db.close();
  return k;
}
const lies = (p, sql, ...a) => { const db = new DatabaseSync(p, { readOnly: true }); try { return db.prepare(sql).all(...a); } finally { db.close(); } };
const inhalteDerTestdaten = () => ["Erfundene", "Erfundener", "Kollegin Erfunden", "lehrkraft-erfunden", KI, "GSA234", "ABC234", LEHRKRAFT.salt];

async function main() {
  schritt("Altsystem starten und mit erfundenen Daten füllen");
  await starteAltsystem();
  const alt = await fuelleAltsystem();
  pruefe((await api(PORT.alt, "POST", "/api/eltern/sitzung", { body: { token: alt.eltern } })).status === 200, "Eltern-Link öffnet im Altsystem");
  pruefe((await api(PORT.alt, "POST", "/api/kollegium/ansicht", { body: { token: alt.kollegium } })).status === 200, "Kollegiums-Link öffnet im Altsystem");

  schritt("Testinstanz mit eigenem Testzugang");
  starteInstanz("test"); starteInstanz("live");
  pruefe((await gesund("test")) && (await gesund("live")), "Instanzen „test“ und „live“ antworten");
  for (const i of ["test", "live"]) { mkdirSync(join(P.daten, i, "sicherung"), { recursive: true, mode: 0o700 }); writeFileSync(join(P.daten, i, "sicherung", "schluessel.json"), JSON.stringify({ oeffentlich: Buffer.alloc(32, 3).toString("base64"), erstellt: 1 })); }
  const TESTKONTO = { username: "testkonto", salt: b64u(16), authKey: b64u(32), deviceId: b64u(32) };
  pruefe((await api(PORT.test, "POST", "/api/teacher/setup", { body: { ...TESTKONTO, iterations: 600000 } })).status >= 400, "ohne Testzugang: Anlegen nur mit dem Einrichtungscode der Testinstanz");
  pruefe((await api(PORT.test, "POST", "/api/teacher/setup", { body: { ...TESTKONTO, iterations: 600000, setupCode: SETUP_CODE_TEST } })).status === 200, "Testzugang auf „test“ angelegt");

  schritt("Präsentationen im Altsystem: offene Umfrage, offene Sammlung, Tafelbild");
  const socks = await liveRaeume(alt.tok);

  schritt("umzug-probe (Altsystem → test, entschärft)");
  let u = umzug();
  netz.n = 0; netz.dateien = 0;
  const b1 = await u.arten["umzug-probe"].lauf({ nummer: 1, auftrag: { avv: "2026-12-01" } }).catch((e) => { console.log("  Fehler:", e.klasse, e.ursache?.stack || ""); throw e; });
  const ersteAnfragen = netz.n;
  console.log("  Anfragen: " + ersteAnfragen + " (" + netz.dateien + " Dateien) – Bericht " + JSON.stringify(b1));
  let rb = bericht().bericht;
  pruefe(rb.schluessel === "ja" && rb.ergebnis === "getauscht", "Prüfbericht: Schlüssel gehören zum Server, ohne Abweichung getauscht");
  pruefe(rb.offen.umfragen === 1 && rb.offen.sammlungen === 1, "Prüfbericht nennt offene Umfrage und Sammlung (" + JSON.stringify(rb.offen) + ")");
  pruefe(rb.raeume.mitInhalt >= 2, "Live-Räume mit Inhalt: " + rb.raeume.mitInhalt);
  pruefe(rb.alteAdressen === 1, "alte Adressen gezählt: " + rb.alteAdressen);
  // Tabellen gegen die Datenbank des Altsystems (unabhängig vom Spiegel)
  const quelle1 = altDatenbank("alt-1.sqlite");
  const pr = await pruefeAufbau({ quelleDb: quelle1, neu: pruefkopie(join(P.daten, "test")), ziel: "test" });
  pruefe(pr.abweichungen.length === 0, "jede Tabelle zeilengleich mit dem Altsystem (bis auf die Entschärfung): " + (pr.abweichungen.join(", ") || "keine Abweichung"));
  // Dateien bytegleich, Papierkorb und Podcast weg
  const tdat = join(P.daten, "test");
  const obj = lies(join(tdat, "dateien", "verzeichnis.sqlite"), "SELECT key, datei FROM objekte");
  const erwartet = Object.keys(DATEIEN).filter((k) => !k.startsWith("trash/") && !k.startsWith("podcast/") && !k.startsWith("l/" + L.weg + "/"));
  pruefe(obj.length === erwartet.length && obj.every((o) => DATEIEN[o.key] && readFileSync(objektPfad(tdat, o.datei)).equals(DATEIEN[o.key])), "Dateien bytegleich (" + obj.length + ", eine mit 100 MB), Papierkorb und Podcast samt Dateien entfernt");
  const werte = lies(join(tdat, "raeume.sqlite"), "SELECT r.name, w.schluessel FROM werte w JOIN raeume r ON r.id = w.raum ORDER BY r.name, w.schluessel");
  pruefe(werte.some((w) => w.name === L.poll && w.schluessel === "polls") && werte.some((w) => w.name === L.poll && w.schluessel.startsWith("tafel:")) && werte.some((w) => w.name === L.sammel && w.schluessel === "collects"),
    "Raum-Speicher übernommen (Umfrage, Tafelbild, Sammlung)");
  // Zugänge ungültig, Testzugang gilt
  pruefe((await api(PORT.test, "POST", "/api/teacher/login", { body: LEHRKRAFT })).status >= 400, "Anmeldung mit dem Passwort der Testdaten scheitert");
  const tk = await api(PORT.test, "POST", "/api/teacher/login", { body: TESTKONTO });
  pruefe(tk.status === 200, "vorher angelegter Testzugang gilt weiter");
  const fgTest = await folienGleich(PORT.test, tk.d?.token);
  pruefe(fgTest === null, "Sitzung mit Folien: Folienbilder und Foto vom Tafelbild über die Schnittstelle bytegleich" + (fgTest ? " – " + fgTest : ""));
  pruefe((await api(PORT.test, "GET", "/api/teacher/lessons", { token: alt.tok })).status === 401, "alte Lehrkraft-Sitzung abgewiesen");
  pruefe((await api(PORT.test, "POST", "/api/eltern/sitzung", { body: { token: alt.eltern } })).status >= 400, "Eltern-Link abgewiesen");
  pruefe((await api(PORT.test, "POST", "/api/kollegium/ansicht", { body: { token: alt.kollegium } })).status >= 400, "Kollegiums-Link abgewiesen");
  pruefe((await api(PORT.test, "GET", "/api/student/lessons/" + L.poll, { token: STUDENT_TOKEN })).status === 401, "Schüler-Gerät abgewiesen");
  pruefe((await fetch("http://127.0.0.1:" + PORT.test + "/mcp/" + alt.mcp, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/list\"}" })).status >= 400, "Konnektor-Schlüssel abgewiesen");
  const neuGeraet = await api(PORT.test, "POST", "/api/student/login", { body: { deviceId: b64u(32) } });
  pruefe((await api(PORT.test, "POST", "/api/student/join", { token: neuGeraet.d?.token, body: { code: "ABC234" } })).status === 404, "alter Sitzungscode abgewiesen");
  pruefe(lies(join(tdat, "db.sqlite"), "SELECT count(*) AS n FROM settings WHERE key IN ('fb_link', 'ai', 'mcp')")[0].n === 0, "fb_link, KI- und Konnektor-Einstellung weg");
  const liveSitzungen = () => { const p = join(P.daten, "live", "db.sqlite"); return !existsSync(p) || !lies(p, "SELECT 1 FROM sqlite_master WHERE name = 'lessons'").length ? 0 : lies(p, "SELECT count(*) AS n FROM lessons")[0].n; };
  pruefe(liveSitzungen() === 0 && !sys.aufrufe.some((a) => a.includes("unterricks-live.")), "umzug-probe schreibt nicht in „live“");

  schritt("Abbruch mitten im Lauf (Netz weg) und Fortsetzen");
  // Änderung im Altsystem, damit der Lauf etwas zu tun hat: eine neue Datei
  writeFileSync(join(T, "dateien", "neu"), "Erfundene neue Datei"); await r2put("l/" + L.sammel + "/f/neu.txt", join(T, "dateien", "neu"), "text/plain"); DATEIEN["l/" + L.sammel + "/f/neu.txt"] = Buffer.from("Erfundene neue Datei");
  u = umzug(); netz.n = 0; netz.wegAb = 2;
  const ab = await u.arten["umzug-probe"].lauf({ nummer: 2, auftrag: { avv: "2026-12-01", ersetzen: true } }).catch((e) => e);
  pruefe(ab.klasse === "netz" && Number.isSafeInteger(ab.weiter), "Abbruch meldet „weiter“ (" + ab.klasse + ")");
  pruefe((await api(PORT.test, "POST", "/api/teacher/login", { body: TESTKONTO })).status === 200, "laufende Testinstanz unberührt");
  netz.wegAb = Infinity; netz.n = 0; netz.dateien = 0;
  await u.arten["umzug-probe"].lauf({ nummer: 2, auftrag: { avv: "2026-12-01", ersetzen: true } });
  pruefe(netz.dateien === 1, "Fortsetzen lädt nur die neue Datei (" + netz.dateien + ")");

  schritt("zweiter Lauf ohne Änderungen");
  u = umzug(); netz.n = 0; netz.dateien = 0;
  await u.arten["umzug-probe"].lauf({ nummer: 3, auftrag: { avv: "2026-12-01", ersetzen: true } });
  pruefe(netz.dateien === 0 && netz.n * 10 <= ersteAnfragen, "keine Datei neu, " + netz.n + " von " + ersteAnfragen + " Anfragen");
  rb = bericht().bericht;
  pruefe(rb.geaendert && rb.geaendert.dateien === 0, "Vergleich zweier Läufe: " + JSON.stringify(rb.geaendert));

  for (const s of socks) { try { s.close(); } catch {} }

  schritt("umzug-endgueltig: erst eingefroren");
  u = umzug();
  const nein = await u.arten["umzug-endgueltig"].lauf({ nummer: 4, auftrag: { avv: "2026-12-01" } }).catch((e) => e);
  pruefe(nein.klasse === "nicht_eingefroren" && nein.ergebnis === "abgelehnt", "verweigert, solange das Altsystem nicht eingefroren ist");
  await stoppe(wrangler); await starteAltsystem({ UMZUG_EINGEFROREN: "ja" });
  u = umzug();
  await u.arten["umzug-endgueltig"].lauf({ nummer: 5, auftrag: { avv: "2026-12-01" } }).catch((e) => { console.log("  Fehler:", e.klasse, JSON.stringify(e.bericht), e.ursache?.stack || ""); throw e; });
  const ldb = join(P.daten, "live", "db.sqlite");
  pruefe(lies(ldb, "SELECT count(*) AS n FROM locks")[0].n === 0, "locks leer (im Altsystem: " + lies(altDatenbank("alt-locks.sqlite"), "SELECT count(*) AS n FROM locks")[0].n + " Einträge)");
  const quelle2 = altDatenbank("alt-2.sqlite");
  const pr2 = await pruefeAufbau({ quelleDb: quelle2, neu: join(P.daten, "live"), ziel: "live", geheimnis: GEHEIM.live });
  pruefe(pr2.abweichungen.length === 0, "live: jede Tabelle zeilengleich, Links mit dem neuen Geheimnis versiegelt: " + (pr2.abweichungen.join(", ") || "keine Abweichung"));
  const lobj = lies(join(P.daten, "live", "dateien", "verzeichnis.sqlite"), "SELECT key, datei FROM objekte");
  pruefe(lobj.length === Object.keys(DATEIEN).length && lobj.every((o) => DATEIEN[o.key] && readFileSync(objektPfad(join(P.daten, "live"), o.datei)).equals(DATEIEN[o.key])), "live: alle Dateien bytegleich, auch Papierkorb und Podcast (" + lobj.length + ")");
  const lk = await api(PORT.live, "POST", "/api/teacher/login", { body: LEHRKRAFT });
  pruefe(lk.status === 200, "Anmeldung mit dem alten Passwort gelingt");
  const fgLive = await folienGleich(PORT.live, lk.d?.token);
  pruefe(fgLive === null, "live: Folienbilder und Foto vom Tafelbild über die Schnittstelle bytegleich" + (fgLive ? " – " + fgLive : ""));
  // jeder Raum-Speicher gleich: Werte und Wecker im Altsystem (über den Export gelesen) gegen den Raum-Speicher von „live“
  const abrufPruef = erzeugeAbruf({ schluessel: ladeSchluessel(P.etc), zaehler: {}, basis: "http://127.0.0.1:" + PORT.alt });
  const rdb = join(P.daten, "live", "raeume.sqlite"), raumAbw = [];
  let mitWerten = 0;
  for (const lid of Object.values(L).filter((x) => x !== L.weg)) {
    const alt = []; let nach = null, wecker;
    for (;;) { const d = await abrufPruef.json("raum/" + lid, nach ? { nach } : null); if (wecker === undefined) wecker = d.wecker ?? null; alt.push(...d.eintraege); if (!d.weiter) break; nach = d.weiter; }
    const soll = JSON.stringify(alt.map(([k, v]) => [k, JSON.parse(JSON.stringify(v))]).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
    const ist = JSON.stringify(lies(rdb, "SELECT schluessel, wert FROM werte WHERE raum = ? ORDER BY schluessel", raumId(lid)).map((r) => [r.schluessel, JSON.parse(JSON.stringify(deserialize(r.wert)))]));
    const w = lies(rdb, "SELECT zeit FROM wecker WHERE raum = ?", raumId(lid))[0];
    if (soll !== ist || (w ? Number(w.zeit) : null) !== wecker) raumAbw.push(lid);
    if (alt.length) mitWerten++;
  }
  pruefe(raumAbw.length === 0 && mitWerten >= 2, "jeder Raum-Speicher gleich: Werte und Wecker (" + mitWerten + " Räume mit Inhalt)" + (raumAbw.length ? " – abweichend: " + raumAbw.join(", ") : ""));
  const el = await api(PORT.live, "GET", "/api/teacher/lessons/" + L.gs + "/parent-link", { token: lk.d?.token });
  pruefe(el.status === 200 && el.d?.token === alt.eltern, "Lehrkraft-Ansicht zeigt den Eltern-Link wieder (neu versiegelt)");
  const kls = await api(PORT.live, "GET", "/api/teacher/colleague-links?scope=lesson&id=" + L.poll, { token: lk.d?.token });
  pruefe(kls.status === 200 && JSON.stringify(kls.d).includes(alt.kollegium), "Lehrkraft-Ansicht zeigt den Kollegiums-Link wieder");
  const ev = await api(PORT.live, "POST", "/api/eltern/sitzung", { body: { token: alt.eltern } });
  pruefe(ev.status === 200 && JSON.stringify(ev.d).includes("Erfundene Religionsstunde"), "Eltern-Link öffnet die richtige Seite");
  const kv = await api(PORT.live, "POST", "/api/kollegium/ansicht", { body: { token: alt.kollegium } });
  pruefe(kv.status === 200 && JSON.stringify(kv.d).includes("Erfundene Umfragestunde"), "Kollegiums-Link öffnet die richtige Seite");
  pruefe((await fetch("http://127.0.0.1:" + PORT.live + "/mcp/" + alt.mcp, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/list\"}" })).status >= 400, "Konnektor-Schlüssel der Testdaten gilt nicht mehr");
  pruefe(lies(ldb, "SELECT value FROM settings WHERE key = 'ai'")[0]?.value === JSON.stringify(KI_LIVE) && !readFileSync(ldb).includes(KI), "KI-Einstellung: eigener Dienst ohne Schlüssel, alter Schlüssel nirgends");

  schritt("testdaten-auffrischen (live → test) und Verfall");
  u = umzug();
  await u.arten["testdaten-auffrischen"].lauf({ nummer: 6, auftrag: { avv: "2026-12-01", ersetzen: true } });
  pruefe((await api(PORT.test, "POST", "/api/teacher/login", { body: TESTKONTO })).status === 200 && (await api(PORT.test, "POST", "/api/teacher/login", { body: LEHRKRAFT })).status >= 400, "Testzugang gilt, Lehrkraft-Passwort nicht");
  const lt = await api(PORT.live, "POST", "/api/teacher/login", { body: LEHRKRAFT });
  pruefe(lt.status === 200, "live unverändert");
  // dieselben Prüfungen wie nach der Probe (Kriterium 12 → 5): Zugänge von „live“ gelten auf „test“ nicht
  pruefe((await api(PORT.test, "GET", "/api/teacher/lessons", { token: lt.d?.token })).status === 401, "Sitzung der Lehrkraft von live auf test abgewiesen");
  pruefe((await api(PORT.test, "POST", "/api/eltern/sitzung", { body: { token: alt.eltern } })).status >= 400 && (await api(PORT.live, "POST", "/api/eltern/sitzung", { body: { token: alt.eltern } })).status === 200,
    "Eltern-Link: auf live gültig, auf test abgewiesen");
  pruefe((await api(PORT.test, "POST", "/api/kollegium/ansicht", { body: { token: alt.kollegium } })).status >= 400, "Kollegiums-Link auf test abgewiesen");
  pruefe((await api(PORT.test, "GET", "/api/student/lessons/" + L.poll, { token: STUDENT_TOKEN })).status === 401, "Schüler-Gerät auf test abgewiesen");
  const ng = await api(PORT.test, "POST", "/api/student/login", { body: { deviceId: b64u(32) } });
  const liveCode = lies(ldb, "SELECT code FROM lessons WHERE id = ?", L.poll)[0].code;
  pruefe((await api(PORT.test, "POST", "/api/student/join", { token: ng.d?.token, body: { code: liveCode } })).status === 404, "Sitzungscode von live auf test abgewiesen");
  pruefe(lies(join(P.daten, "test", "db.sqlite"), "SELECT count(*) AS n FROM settings WHERE key <> 'subjects'")[0].n === 0, "von settings nur subjects");
  rb = bericht();
  pruefe(rb.bericht.schluessel === "entfällt" && rb.bericht.ergebnis === "getauscht", "Prüfbericht der Auffrischung");
  uhr.t = rb.test.verfall;
  u = umzug();
  pruefe((await u.verfall()) === "geloescht", "Verfall nach 30 Tagen (vorgestellte Uhr)");
  pruefe((await api(PORT.test, "POST", "/api/teacher/login", { body: TESTKONTO })).status === 200, "Testzugang überlebt den Verfall");
  pruefe(lies(join(P.daten, "test", "db.sqlite"), "SELECT count(*) AS n FROM lessons")[0].n === 0, "Kopie gelöscht");
  uhr.t = null;

  schritt("Prüfbericht auf der Statusseite");
  schreibeStatus(P, { platte: 10, gestartet: Date.now() });
  const html = readFileSync(join(P.status, "index.html"), "utf8"), json = readFileSync(join(P.status, "status.json"), "utf8"), roh2 = readFileSync(join(P.zustand, "umzug-bericht.json"), "utf8");
  pruefe(html.includes("Umzug – Prüfbericht") && html.indexOf("Schlüssel im Altsystem gehören zu diesem Server") < html.indexOf("Noch offen im Altsystem"), "erste Zeile: Schlüssel");
  const funde = [html, json, roh2].flatMap((t) => [...verboteneFunde(t), ...inhalteDerTestdaten().filter((x) => t.includes(x))]);
  pruefe(funde.length === 0, "keine Inhalte, Schlüssel oder Pfade im Bericht" + (funde.length ? ": " + funde.join(", ") : ""));
}

let code = 0;
try { await main(); zeigeMessung(); } catch (e) { console.error("\nAbbruch: " + (e && e.stack || e)); code = 2; }
finally {
  await stoppe(wrangler);
  for (const p of Object.values(instanzen)) await stoppe(p);
  if (process.env.UMZUG_BEHALTEN !== "1") rmSync(T, { recursive: true, force: true }); else console.log("Arbeitsordner: " + T);
}
console.log(fehler || code ? "\n✗ test:umzug – " + fehler + " Prüfung(en) gescheitert" : "\n✓ test:umzug – alles bestanden");
process.exit(fehler ? 1 : code);
