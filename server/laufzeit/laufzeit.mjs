// laufzeit.mjs – baut die Node-Laufzeit zusammen (Pakete 1.H2/1.H3, ZIELBILD 3): lädt den unveränderten Worker (worker/index.js), stellt die
// Bindungen bereit (DB → datenbank.mjs, FILES → dateien.mjs, ASSETS → statisch.mjs, LIVE → raeume.mjs mit WebSockets aus ws.mjs) und lauscht an
// einem Port (nur 127.0.0.1) oder – im Server-Betrieb – an einem Unix-Socket. Die Auftragsliste (auftraege.mjs, Paket 1.H4) ruft scheduled einmal je Nacht
// und druckt ausstehende Gestaltungen nach. Drucker und KI-Bindung (env.BROWSER, env.AI) gibt es hier nicht: der Druck geht über RENDER_MOCK_URL
// (der Drucker-Dienst, server/druck/), die KI über „eigenen Dienst“.
import { createServer } from "node:http";
import { register } from "node:module";
import { mkdirSync, lstatSync, statSync, fstatSync, unlinkSync, chmodSync, openSync, writeSync, closeSync, readFileSync, linkSync, renameSync, readdirSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { connect } from "node:net";
import { join } from "node:path";
import { oeffneDatenbank } from "./datenbank.mjs";
import { oeffneDateien } from "./dateien.mjs";
import { erzeugeAssets } from "./statisch.mjs";
import { erzeugeEinstieg, erzeugeUpgrade, erzeugeNacharbeiten } from "./einstieg.mjs";
import { installiereGlobale, erzeugeWs } from "./ws.mjs";
import { erzeugeRaeume } from "./raeume.mjs";
import { erzeugeAuftraege } from "./auftraege.mjs";
import { erzeugeSicherung } from "../sicherung/instanz.mjs";

let geladen = null;
/* Worker laden: erst die öffentliche Adresse für public/shared.js setzen und „cloudflare:workers“ umlenken, dann importieren (einmal je Prozess) */
export async function ladeWorker(publicUrl = "") {
  if (geladen) {
    if (geladen.publicUrl !== publicUrl) throw new Error("Der Worker ist in diesem Prozess schon mit einer anderen öffentlichen Adresse geladen.");
    return geladen;
  }
  if (publicUrl) globalThis.UNTERRICKS_PUBLIC_URL = publicUrl;
  installiereGlobale();   // WebSocketPair, WebSocketRequestResponsePair, Response mit Status 101 (worker/live.js)
  register(new URL("./haken.mjs", import.meta.url));
  const [mod, lib, shared] = await Promise.all([import("../../worker/index.js"), import("../../worker/lib.js"), import("../../public/shared.js")]);
  // Browser und Worker sehen denselben Wert: wurde shared.js vorher schon geladen, gälte die Vorgabe – dann lieber nicht starten
  if (publicUrl && shared.PUBLIC_URL !== publicUrl) throw new Error("Die öffentliche Adresse ließ sich für den Worker nicht setzen (public/shared.js war schon geladen).");
  geladen = { worker: mod.default, LiveRoom: mod.LiveRoom, HttpError: lib.HttpError, publicUrl, PUBLIC_URL: shared.PUBLIC_URL };
  return geladen;
}

/* Sperrdatei im Datenverzeichnis: nie zwei Prozesse auf denselben Daten (der zweite würde halbe Uploads des ersten wegräumen). Inhalt: Prozessnummer
   und Startzeit des Prozesses (Feld 22 aus /proc/<pid>/stat, „-“ ohne /proc) – so gilt eine nach einem Neustart wiederverwendete Prozessnummer
   nicht als laufende Laufzeit. Angelegt wird sie vollständig beschrieben in einem Schritt (Zwischendatei + link, das scheitert, wenn es sie
   schon gibt). Eine Datei eines nicht mehr laufenden Prozesses (harter Abbruch) wird übernommen – gelöscht nur, wenn sie beim Löschen noch
   genau so aussieht wie beim Prüfen. → Funktion zum Freigeben */
export const SPERRDATEI = "laeuft.pid";
export const PODCASTS_ALLE_MS = 5 * 60e3;   // Podcasts nach dem Ende der letzten Stunde löschen (spätestens zehn Minuten danach)
const PRUEFWERTE_ALLE_MS = 3600e3;
export const NACHDRUCKEN_ALLE_MS = 3 * 60e3;   // ausstehende PDFs werden höchstens alle drei Minuten nachgedruckt
export function prozessStart(pid) {
  try {
    const stat = readFileSync("/proc/" + pid + "/stat", "utf8");
    const feld = stat.slice(stat.lastIndexOf(")") + 2).split(" ")[19];   // Feld 22 (starttime); Felder 1–2 stehen vor „) “
    return /^\d+$/.test(feld || "") ? feld : null;
  } catch { return null; }
}
const prozessLebt = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } };
function sperre(daten) {
  const p = join(daten, SPERRDATEI);
  const meins = process.pid + " " + (prozessStart(process.pid) || "-") + "\n";
  for (let versuch = 0; versuch < 3; versuch++) {
    const zw = p + "." + randomBytes(6).toString("hex");
    const fd = openSync(zw, "wx", 0o600);
    try { writeSync(fd, meins); } finally { closeSync(fd); }
    try {
      linkSync(zw, p);
      // liegen gebliebene Zwischendateien früherer Starts (Abbruch zwischen Anlegen und Löschen) wegräumen – nur ältere als eine Minute
      for (const f of readdirSync(daten)) {
        if (!/^laeuft\.pid\.[0-9a-f]{12}$/.test(f)) continue;
        try { if (Date.now() - lstatSync(join(daten, f)).mtimeMs > 60e3) unlinkSync(join(daten, f)); } catch {}
      }
      return () => { try { if (readFileSync(p, "utf8") === meins) unlinkSync(p); } catch {} };
    } catch (err) {
      if (err.code !== "EEXIST") throw err;
    } finally { try { unlinkSync(zw); } catch {} }
    let inhalt;
    try { inhalt = readFileSync(p, "utf8"); } catch (e) { if (e.code === "ENOENT") continue; throw e; }
    const [pidText, start] = inhalt.trim().split(/\s+/);
    const pid = Number(pidText);
    if (Number.isInteger(pid) && pid > 0 && prozessLebt(pid)) {
      const jetzt = prozessStart(pid);
      // dieselbe Laufzeit, wenn die Startzeit passt – oder wenn sich das nicht prüfen lässt (im Zweifel: läuft)
      if (!start || start === "-" || jetzt === null || jetzt === start) {
        throw new Error("Mit diesem Datenverzeichnis läuft schon eine Laufzeit (Prozess " + pid + "). Läuft sie nicht mehr, die Datei " + p + " löschen.");
      }
    }
    // verwaist: erst beiseiteziehen (ein Schritt), dann nachsehen, ob es wirklich die geprüfte war – hat inzwischen ein anderer Start seine
    // eigene angelegt, kommt sie zurück und dieser Start bricht ab (nie zwei Prozesse auf denselben Daten)
    const weg = p + "." + randomBytes(6).toString("hex");
    try { renameSync(p, weg); } catch (e) { if (e.code === "ENOENT") continue; throw e; }
    let gezogen = null;
    try { gezogen = readFileSync(weg, "utf8"); } catch {}
    if (gezogen !== inhalt) {
      try { linkSync(weg, p); } catch {}
      try { unlinkSync(weg); } catch {}
      throw new Error("Mit diesem Datenverzeichnis startet gerade eine andere Laufzeit. Läuft keine, die Datei " + p + " löschen.");
    }
    unlinkSync(weg);
  }
  throw new Error("Die Sperrdatei " + p + " ließ sich nicht anlegen.");
}
/* Antwortet an diesem Socket noch ein Prozess? „tot“ nur, wenn niemand lauscht (ECONNREFUSED) oder die Datei weg ist; jede andere Antwort
   (Rechte, Zeitüberschreitung nach 2 s) → „unklar“: dann nie ersetzen */
const socketPruefen = (pfad) => new Promise((ok) => {
  const c = connect(pfad);
  const t = setTimeout(() => { c.destroy(); ok({ lebt: true, grund: "keine Antwort binnen 2 s" }); }, 2000);
  c.once("connect", () => { clearTimeout(t); c.destroy(); ok({ lebt: true }); });
  c.once("error", (err) => {
    clearTimeout(t);
    ok(err.code === "ECONNREFUSED" || err.code === "ENOENT" ? { lebt: false } : { lebt: true, grund: err.code || "unbekannter Fehler" });
  });
});

/**
 * Socket von systemd übernehmen (--systemd-socket; Paket 1.H6C, E31): nur genau ein übergebener Deskriptor (LISTEN_FDS=1) für genau diesen Prozess
 * (LISTEN_PID), und Deskriptor 3 muss ein Socket sein. Entfernt LISTEN_* aus der Umgebung, damit kein Kindprozess sie erbt. → 3; wirft sonst.
 * Ob es ein Unix-Socket ist, zeigt sich erst beim Lauschen (starteLaufzeit).
 */
export function systemdSocket({ umgebung = process.env, pid = process.pid, fstat = fstatSync } = {}) {
  if (umgebung.LISTEN_FDS !== "1" || umgebung.LISTEN_PID !== String(pid)) {
    throw new Error("--systemd-socket, aber systemd hat diesem Prozess keinen Socket übergeben (LISTEN_FDS/LISTEN_PID) – Start verweigert.");
  }
  let st = null;
  try { st = fstat(3); } catch {}
  if (!st || !st.isSocket()) throw new Error("--systemd-socket, aber Deskriptor 3 ist kein Socket – Start verweigert.");
  for (const k of ["LISTEN_FDS", "LISTEN_PID", "LISTEN_FDNAMES"]) delete umgebung[k];
  return 3;
}

/**
 * Startet die Laufzeit mit Einstellungen aus einstellungen.mjs. → {server, adresse, env, raeume, zeitgeber, beenden(ms)}.
 * adresse: {port}, {socket} bzw. {systemd: true} (Socket von systemd). beenden: keine neuen Anfragen und Verbindungen; offene WebSockets mit 1012 schließen (der Browser verbindet sich
 * neu), laufende Anfragen, Raum-Arbeit, den Zeitgeber und Nacharbeiten kurz abwarten, dann Datenbanken und Ablage schließen.
 * optionen (Tests): schlafNachMs (Räume entlassen), herzschlagMs (WebSocket-Ping), zeitgeber: false (kein Takt), jetzt (Uhr von Wecker und Zeitgeber).
 */
export async function starteLaufzeit(e, { log = console.error, schlafNachMs = 10e3, herzschlagMs = 30e3, zeitgeber: mitZeitgeber = true, jetzt = () => Date.now() } = {}) {
  if (e.serverbetrieb) process.umask(0o077);   // auch ohne start.mjs: alles Angelegte nur für den Benutzer der Instanz
  const fdSystemd = e.systemdSocket ? systemdSocket() : null;   // früh: ohne übergebenen Socket wird gar nichts geöffnet
  mkdirSync(e.daten, { recursive: true, mode: 0o700 });
  // im Server-Betrieb: das Datenverzeichnis ist nur für die Instanz (Datenbank mit Abgaben und Prüfwerten, ZIELBILD 4.1)
  if (e.serverbetrieb && statSync(e.daten).mode & 0o077) throw new Error("Das Datenverzeichnis " + e.daten + " ist für Gruppe oder andere zugänglich – im Server-Betrieb nicht erlaubt (chmod 700).");
  const publicUrl = e.workerEnv.PUBLIC_URL || "";
  const assets = erzeugeAssets(e.oberflaeche, { publicUrl, instanz: e.instanz || "" });   // prüft index.html, bevor irgendetwas geöffnet wird
  const { worker, LiveRoom } = await ladeWorker(publicUrl);
  const frei = sperre(e.daten);
  const nacharbeiten = erzeugeNacharbeiten(log), laufend = new Set(), upgrades = new Set();
  let db, files, raeume;
  try {
    db = oeffneDatenbank(join(e.daten, "db.sqlite"));
    files = oeffneDateien(join(e.daten, "dateien"), { log });
  } catch (err) { if (db) db.close(); frei(); throw err; }
  const env = { ...e.workerEnv, DB: db, FILES: files, ASSETS: assets };
  // Sicherung herunterladen (Paket 1.H6): nur mit bekannter Instanz – auf dem Server oder mit dem Test-Schalter (E2E)
  if (e.instanz) env.SICHERUNG = erzeugeSicherung({ instanz: e.instanz, daten: e.daten, geheimnis: e.workerEnv.SETTINGS_SECRET, statusDatei: e.statusDatei, jetzt, log });
  try { raeume = erzeugeRaeume({ Klasse: LiveRoom, env, speicher: join(e.daten, "raeume.sqlite"), log, schlafNachMs, nacharbeiten, jetzt }); }
  catch (err) { db.close(); files.close(); frei(); throw err; }
  env.LIVE = raeume;
  const ws = erzeugeWs({ herzschlagMs, log });
  // am Unix-Socket (eigener oder von systemd) steht davor immer der Proxy: Adresse des Aufrufers aus X-Forwarded-For (LANDKARTE 16)
  const modus = e.socket || e.systemdSocket ? "socket" : "port";
  const einstieg = erzeugeEinstieg({ worker, env, modus, nacharbeiten, log, laufend, ws });
  const upgrade = erzeugeUpgrade({ worker, env, modus, nacharbeiten, ws, log, offen: upgrades });
  const server = createServer({ requestTimeout: 30 * 60e3, headersTimeout: 60e3, keepAliveTimeout: 5e3 }, (req, res) => {
    einstieg(req, res).catch((err) => { log("Fehler im Einstieg:", err && err.message ? err.message : String(err)); try { res.destroy(); } catch {} });
  });
  server.on("upgrade", (req, socket, kopf) => {
    upgrade(req, socket, kopf).catch((err) => { log("Fehler beim Upgrade:", err && err.message ? err.message : String(err)); try { socket.destroy(); } catch {} });
  });
  server.on("clientError", (err, sock) => { try { sock.end("HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n"); } catch {} });
  const schliessen = () => { ws.beenden(); raeume.beenden(); db.close(); files.close(); };

  let adresse;
  try {
    if (e.socket) {
      // ein liegen gebliebener Socket eines früheren Laufs wird ersetzt – eine andere Datei an dieser Stelle nie
      let st = null;
      try { st = lstatSync(e.socket); } catch (err) { if (err.code !== "ENOENT") throw err; }
      if (st) {
        if (!st.isSocket()) throw new Error("An " + e.socket + " liegt schon eine Datei, die kein Socket ist.");
        const sock = await socketPruefen(e.socket);
        if (sock.lebt) {
          throw new Error(sock.grund ? "Der Socket " + e.socket + " ließ sich nicht sicher prüfen (" + sock.grund + ") – Start verweigert."
            : "Am Socket " + e.socket + " antwortet schon ein anderer Prozess – Start verweigert.");
        }
        try { unlinkSync(e.socket); } catch (err) { if (err.code !== "ENOENT") throw err; }
      }
      await new Promise((ok, nein) => { server.once("error", nein); server.listen(e.socket, () => { server.off("error", nein); ok(); }); });
      chmodSync(e.socket, 0o660);   // nur Eigentümer und Gruppe (der Proxy) dürfen ihn öffnen – die Gruppe setzt die Einrichtung (Paket 1.H6)
      adresse = { socket: e.socket };
    } else if (e.systemdSocket) {
      // den Socket legt systemd an (Ordner und Datei gehören root, Paket 1.H6C): hier wird an ihm nichts angelegt, geändert oder gelöscht
      await new Promise((ok, nein) => { server.once("error", nein); server.listen({ fd: fdSystemd }, () => { server.off("error", nein); ok(); }); });
      // nur ein Unix-Socket (Adresse null bzw. Pfad): An einem TCP-Socket glaubte die Laufzeit im Modus „socket“ jedem X-Forwarded-For
      const a = server.address();
      if (a !== null && typeof a === "object") {
        await new Promise((ok) => server.close(() => ok()));
        throw new Error("--systemd-socket, aber der übergebene Socket ist kein Unix-Socket – Start verweigert.");
      }
      adresse = { systemd: true };
    } else {
      await new Promise((ok, nein) => { server.once("error", nein); server.listen(e.port, "127.0.0.1", () => { server.off("error", nein); ok(); }); });
      adresse = { port: server.address().port, host: server.address().address };
    }
  } catch (err) { schliessen(); frei(); throw err; }

  // erst jetzt: gespeicherte Wecker neu stellen (überfällige feuern sofort) und den nächtlichen Zeitgeber starten
  raeume.starte();
  const ctx = { waitUntil: (p) => nacharbeiten.waitUntil(p), passThroughOnException() {}, props: {} };
  const auftraege = erzeugeAuftraege({ db: raeume.db, log, jetzt, starten: mitZeitgeber, arten: {
    aufraeumen: { wann: "nachts", taeglich: true, lauf: () => worker.scheduled({ scheduledTime: jetzt(), cron: "nachts", noRetry() {} }, env, ctx) },
    nachdrucken: { wann: "sofort", alleMs: NACHDRUCKEN_ALLE_MS, lauf: () => worker.nachdrucken(env) },
    podcasts: { wann: "sofort", alleMs: PODCASTS_ALLE_MS, lauf: () => worker.podcasts(env, jetzt()) },
    pruefwerte: { wann: "sofort", alleMs: PRUEFWERTE_ALLE_MS, lauf: () => worker.pruefwerte(env) },
  } });
  auftraege.einmal("pruefwerte");   // auch kurz nach jedem Start (Paket 4.H7): die stündliche Taktung allein wartete bis zu einer Stunde

  let beendet = null;
  const beenden = (ms = 10e3) => beendet || (beendet = (async () => {
    const ende = Date.now() + ms;
    const rest = () => Math.max(500, ende - Date.now());
    raeume.verbindungenSchliessen(1012, "Neustart");   // Code 1012: der Browser verbindet sich neu (nicht 4001 = Beamer getrennt)
    // wer den Schließ-Rahmen nicht beantwortet, wird nach kurzer Zeit getrennt (sonst wartete server.close das ganze Zeitbudget)
    const trennenBis = Date.now() + Math.min(1500, ms / 4);
    while (ws.anzahl && Date.now() < trennenBis) await new Promise((r) => setTimeout(r, 25));
    ws.beenden();
    await new Promise((ok) => { server.close(() => ok()); server.closeIdleConnections(); setTimeout(ok, ms).unref(); });
    while (laufend.size && Date.now() < ende) await new Promise((r) => setTimeout(r, 50));
    server.closeAllConnections();
    await Promise.all([raeume.abwarten(Math.min(5e3, rest())), auftraege.beenden(Math.min(5e3, rest()))]);
    await nacharbeiten.abwarten(Math.max(500, Math.min(5e3, ende - Date.now())));
    for (const s of upgrades) { try { s.destroy(); } catch {} }
    schliessen();
    if (e.socket) { try { unlinkSync(e.socket); } catch {} }
    frei();
  })());
  return { server, adresse, env, raeume, auftraege, nacharbeiten, beenden };
}
