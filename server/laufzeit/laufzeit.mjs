// laufzeit.mjs – baut die Node-Laufzeit zusammen (Paket 1.H2, ZIELBILD 3): lädt den unveränderten Worker (worker/index.js), stellt die Bindungen
// bereit (DB → datenbank.mjs, FILES → dateien.mjs, ASSETS → statisch.mjs) und lauscht an einem Port (nur 127.0.0.1) oder – im Server-Betrieb –
// an einem Unix-Socket. Noch nicht hier (Pakete 1.H3/1.H4): Live-Räume (env.LIVE beantwortet jede Anfrage mit einem klaren Fehler), Zeitgeber
// (scheduled), Drucker und KI-Bindung (env.BROWSER und env.AI fehlen; der Druck geht über RENDER_MOCK_URL, wenn gesetzt).
import { createServer } from "node:http";
import { register } from "node:module";
import { mkdirSync, lstatSync, unlinkSync, chmodSync } from "node:fs";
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

/**
 * Startet die Laufzeit mit Einstellungen aus einstellungen.mjs. → {server, adresse, env, beenden(ms)}.
 * adresse: {port} bzw. {socket}. beenden: keine neuen Anfragen, laufende und Nacharbeiten kurz abwarten, Datenbank und Ablage schließen.
 */
export async function starteLaufzeit(e, { log = console.error } = {}) {
  mkdirSync(e.daten, { recursive: true, mode: 0o700 });
  const publicUrl = e.workerEnv.PUBLIC_URL || "";
  const assets = erzeugeAssets(e.oberflaeche, { publicUrl });   // prüft index.html, bevor irgendetwas geöffnet wird
  const { worker, HttpError } = await ladeWorker(publicUrl);
  const db = oeffneDatenbank(join(e.daten, "db.sqlite"));
  let files;
  try { files = oeffneDateien(join(e.daten, "dateien")); } catch (err) { db.close(); throw err; }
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
      try { const st = lstatSync(e.socket); if (!st.isSocket()) throw new Error("An " + e.socket + " liegt schon eine Datei, die kein Socket ist."); unlinkSync(e.socket); }
      catch (err) { if (err.code !== "ENOENT") throw err; }
      await new Promise((ok, nein) => { server.once("error", nein); server.listen(e.socket, () => { server.off("error", nein); ok(); }); });
      chmodSync(e.socket, 0o660);   // nur Eigentümer und Gruppe (der Proxy) dürfen ihn öffnen – die Gruppe setzt die Einrichtung (Paket 1.H6)
      adresse = { socket: e.socket };
    } else {
      await new Promise((ok, nein) => { server.once("error", nein); server.listen(e.port, "127.0.0.1", () => { server.off("error", nein); ok(); }); });
      adresse = { port: server.address().port, host: server.address().address };
    }
  } catch (err) { db.close(); files.close(); throw err; }

  let beendet = null;
  const beenden = (ms = 10e3) => beendet || (beendet = (async () => {
    const ende = Date.now() + ms;
    await new Promise((ok) => { server.close(() => ok()); server.closeIdleConnections(); setTimeout(ok, ms).unref(); });
    while (laufend.size && Date.now() < ende) await new Promise((r) => setTimeout(r, 50));
    server.closeAllConnections();
    await nacharbeiten.abwarten(Math.max(500, Math.min(5e3, ende - Date.now())));
    db.close(); files.close();
    if (e.socket) { try { unlinkSync(e.socket); } catch {} }
  })());
  return { server, adresse, env, nacharbeiten, beenden };
}
