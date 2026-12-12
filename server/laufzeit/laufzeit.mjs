// laufzeit.mjs – baut die Node-Laufzeit zusammen (Paket 1.H2, ZIELBILD 3): lädt den unveränderten Worker (worker/index.js), stellt die Bindungen
// bereit (DB → datenbank.mjs, FILES → dateien.mjs, ASSETS → statisch.mjs) und lauscht an einem Port (nur 127.0.0.1) oder – im Server-Betrieb –
// an einem Unix-Socket. Noch nicht hier (Pakete 1.H3/1.H4): Live-Räume (env.LIVE beantwortet jede Anfrage mit einem klaren Fehler), Zeitgeber
// (scheduled), Drucker und KI-Bindung (env.BROWSER und env.AI fehlen; der Druck geht über RENDER_MOCK_URL, wenn gesetzt).
import { createServer } from "node:http";
import { register } from "node:module";
import { mkdirSync, lstatSync, statSync, unlinkSync, chmodSync, openSync, writeSync, closeSync, readFileSync, linkSync, renameSync, readdirSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { connect } from "node:net";
import { join } from "node:path";
import { oeffneDatenbank } from "./datenbank.mjs";
import { oeffneDateien } from "./dateien.mjs";
import { erzeugeAssets } from "./statisch.mjs";
import { erzeugeEinstieg, erzeugeNacharbeiten } from "./einstieg.mjs";

let geladen = null;
/* Worker laden: erst die öffentliche Adresse für public/shared.js setzen und „cloudflare:workers“ umlenken, dann importieren (einmal je Prozess) */
export async function ladeWorker(publicUrl = "") {
  if (geladen) {
    if (geladen.publicUrl !== publicUrl) throw new Error("Der Worker ist in diesem Prozess schon mit einer anderen öffentlichen Adresse geladen.");
    return geladen;
  }
  if (publicUrl) globalThis.UNTERRICKS_PUBLIC_URL = publicUrl;
  register(new URL("./haken.mjs", import.meta.url));
  const [mod, lib, shared] = await Promise.all([import("../../worker/index.js"), import("../../worker/lib.js"), import("../../public/shared.js")]);
  // Browser und Worker sehen denselben Wert: wurde shared.js vorher schon geladen, gälte die Vorgabe – dann lieber nicht starten
  if (publicUrl && shared.PUBLIC_URL !== publicUrl) throw new Error("Die öffentliche Adresse ließ sich für den Worker nicht setzen (public/shared.js war schon geladen).");
  geladen = { worker: mod.default, HttpError: lib.HttpError, publicUrl, PUBLIC_URL: shared.PUBLIC_URL };
  return geladen;
}

/* env.LIVE bis Paket 1.H3: jede Anfrage an einen Live-Raum endet mit 503 und einer klaren Meldung (Stellen mit try/catch laufen weiter wie ohne Raum) */
export function liveNochNicht(HttpError) {
  const fehlt = () => { throw new HttpError(503, "live_unavailable", "Die Live-Funktionen (Präsentation, Beamer, Umfragen) sind auf diesem Server noch nicht verfügbar."); };
  return {
    idFromName: (name) => ({ name: String(name), toString: () => String(name) }),
    idFromString: (s) => ({ name: String(s), toString: () => String(s) }),
    get: () => ({ fetch: async () => fehlt() }),
  };
}

/* Sperrdatei im Datenverzeichnis: nie zwei Prozesse auf denselben Daten (der zweite würde halbe Uploads des ersten wegräumen). Inhalt: Prozessnummer
   und Startzeit des Prozesses (Feld 22 aus /proc/<pid>/stat, „-“ ohne /proc) – so gilt eine nach einem Neustart wiederverwendete Prozessnummer
   nicht als laufende Laufzeit. Angelegt wird sie vollständig beschrieben in einem Schritt (Zwischendatei + link, das scheitert, wenn es sie
   schon gibt). Eine Datei eines nicht mehr laufenden Prozesses (harter Abbruch) wird übernommen – gelöscht nur, wenn sie beim Löschen noch
   genau so aussieht wie beim Prüfen. → Funktion zum Freigeben */
export const SPERRDATEI = "laeuft.pid";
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
 * Startet die Laufzeit mit Einstellungen aus einstellungen.mjs. → {server, adresse, env, beenden(ms)}.
 * adresse: {port} bzw. {socket}. beenden: keine neuen Anfragen, laufende und Nacharbeiten kurz abwarten, Datenbank und Ablage schließen.
 */
export async function starteLaufzeit(e, { log = console.error } = {}) {
  if (e.serverbetrieb) process.umask(0o077);   // auch ohne start.mjs: alles Angelegte nur für den Benutzer der Instanz
  mkdirSync(e.daten, { recursive: true, mode: 0o700 });
  // im Server-Betrieb: das Datenverzeichnis ist nur für die Instanz (Datenbank mit Abgaben und Prüfwerten, ZIELBILD 4.1)
  if (e.serverbetrieb && statSync(e.daten).mode & 0o077) throw new Error("Das Datenverzeichnis " + e.daten + " ist für Gruppe oder andere zugänglich – im Server-Betrieb nicht erlaubt (chmod 700).");
  const publicUrl = e.workerEnv.PUBLIC_URL || "";
  const assets = erzeugeAssets(e.oberflaeche, { publicUrl });   // prüft index.html, bevor irgendetwas geöffnet wird
  const { worker, HttpError } = await ladeWorker(publicUrl);
  const frei = sperre(e.daten);
  let db, files;
  try { db = oeffneDatenbank(join(e.daten, "db.sqlite")); files = oeffneDateien(join(e.daten, "dateien"), { log }); }
  catch (err) { if (db) db.close(); frei(); throw err; }
  const env = { ...e.workerEnv, DB: db, FILES: files, ASSETS: assets, LIVE: liveNochNicht(HttpError) };
  const nacharbeiten = erzeugeNacharbeiten(log), laufend = new Set();
  const einstieg = erzeugeEinstieg({ worker, env, modus: e.socket ? "socket" : "port", nacharbeiten, log, laufend });
  const server = createServer({ requestTimeout: 30 * 60e3, headersTimeout: 60e3, keepAliveTimeout: 5e3 }, (req, res) => {
    einstieg(req, res).catch((err) => { log("Fehler im Einstieg:", err && err.message ? err.message : String(err)); try { res.destroy(); } catch {} });
  });
  server.on("clientError", (err, sock) => { try { sock.end("HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n"); } catch {} });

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
    } else {
      await new Promise((ok, nein) => { server.once("error", nein); server.listen(e.port, "127.0.0.1", () => { server.off("error", nein); ok(); }); });
      adresse = { port: server.address().port, host: server.address().address };
    }
  } catch (err) { db.close(); files.close(); frei(); throw err; }

  let beendet = null;
  const beenden = (ms = 10e3) => beendet || (beendet = (async () => {
    const ende = Date.now() + ms;
    await new Promise((ok) => { server.close(() => ok()); server.closeIdleConnections(); setTimeout(ok, ms).unref(); });
    while (laufend.size && Date.now() < ende) await new Promise((r) => setTimeout(r, 50));
    server.closeAllConnections();
    await nacharbeiten.abwarten(Math.max(500, Math.min(5e3, ende - Date.now())));
    db.close(); files.close();
    if (e.socket) { try { unlinkSync(e.socket); } catch {} }
    frei();
  })());
  return { server, adresse, env, nacharbeiten, beenden };
}
