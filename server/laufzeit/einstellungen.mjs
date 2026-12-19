// einstellungen.mjs – Einstellungen der Node-Laufzeit (Paket 1.H2) aus Befehlszeile, Umgebung und Umgebungsdatei; reine Funktionen (kein Start).
//
// Laufzeit (Befehlszeile oder Umgebungswert; die Befehlszeile gewinnt):
//   --daten <Verzeichnis>        UNTERRICKS_DATEN         Pflicht: db.sqlite und dateien/ der Instanz
//   --oberflaeche <Verzeichnis>  UNTERRICKS_OBERFLAECHE   gebaute Oberfläche (Vorgabe: dist/ im Repository)
//   --port <Zahl>                UNTERRICKS_PORT          nur ohne Server-Betrieb; lauscht nur an 127.0.0.1 (Vorgabe 8787)
//   --socket <Pfad>              UNTERRICKS_SOCKET        nur im Server-Betrieb: Unix-Socket, den die Laufzeit selbst anlegt und allein der Proxy öffnen darf
//   --systemd-socket             (nur Befehlszeile)       nur im Server-Betrieb, statt --socket: den Unix-Socket legt systemd an und übergibt ihn als Deskriptor 3
//                                                         (LISTEN_FDS=1, LISTEN_PID; Paket 1.H6C, E31) – so auf dem Server; einer von beiden ist Pflicht
//   --umgebung <Datei>           UNTERRICKS_UMGEBUNG      Umgebungsdatei (Zeilen NAME=Wert, # Kommentar) mit den Werten für den Worker
//   --serverbetrieb              UNTERRICKS_SERVERBETRIEB=1   ausdrücklicher Schalter für den Betrieb auf dem Server (ZIELBILD 4.1)
//   --instanz live|test          UNTERRICKS_INSTANZ       welche Instanz (Paket 1.H6): schaltet env.SICHERUNG ein (Sicherung herunterladen, Hinweise);
//                                                         „test“ = Übungssicherung und Kennzeichnung „Testserver“. Ohne Server-Betrieb = Test-Schalter (E2E).
//   --status <Datei>             UNTERRICKS_STATUS        status.json der Systemebene (Vorgabe /var/lib/unterricks/status/status.json)
// Werte für den Worker (aus der Umgebung, die Umgebungsdatei gewinnt): nur die Namen in WORKER_WERTE.
// Server-Betrieb: nur Unix-Socket, kein Port; SETUP_CODE Pflicht (mindestens 12 Zeichen); keine DEV_-Schalter; die Umgebungsdatei darf für andere
// nicht lesbar sein; nicht als root. Ohne Schalter (Tests, Entwicklung): Port nur an 127.0.0.1, SETUP_CODE freiwillig wie bisher.
// SETTINGS_SECRET (mindestens 16 Zeichen) ist immer Pflicht. Meldungen nennen nie den Wert eines Geheimnisses.
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { PUBLIC_URL_RE } from "./statisch.mjs";

export const WORKER_WERTE = ["SETTINGS_SECRET", "SETUP_CODE", "PUBLIC_URL", "FEIBEITSBLATT_API", "FEIBEITSBLATT_URL", "PAGES_ORIGINS", "RENDER_MOCK_URL",
  "RENDER_GAP_MS", "STORAGE_LIMIT_BYTES", "DB_LIMIT_BYTES", "DEV_ALLOW_HTTP_AI", "DEV_IGNORE_START_GATE"];
export const SETUP_CODE_MIN = 12;
export const STANDARD_PORT = 8787;
const REPO = fileURLToPath(new URL("../../", import.meta.url));

export class EinstellungsFehler extends Error {}
const fehler = (m) => new EinstellungsFehler(m);

/* Umgebungsdatei lesen: NAME=Wert je Zeile, # Kommentar, Wert optional in "…" oder '…' (ohne Ersetzungen). Wirft mit Zeilennummer, nie mit Wert. */
export function leseUmgebungsdatei(text) {
  const out = {};
  String(text).split(/\r?\n/).forEach((roh, i) => {
    const z = roh.trim();
    if (!z || z.startsWith("#")) return;
    const m = /^([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/.exec(z);
    if (!m) throw fehler("Umgebungsdatei, Zeile " + (i + 1) + ": erwartet NAME=Wert.");
    let v = m[2].trim();
    if (v.length >= 2 && ((v[0] === '"' && v.at(-1) === '"') || (v[0] === "'" && v.at(-1) === "'"))) v = v.slice(1, -1);
    out[m[1]] = v;
  });
  return out;
}

/* Befehlszeile → {name: wert}; Schalter ohne Wert: --serverbetrieb, --systemd-socket */
export function leseBefehlszeile(argv) {
  const out = {};
  const mitWert = new Set(["daten", "oberflaeche", "port", "socket", "umgebung", "instanz", "status"]);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--serverbetrieb") { out.serverbetrieb = true; continue; }
    if (a === "--systemd-socket") { out.systemdSocket = true; continue; }
    const m = /^--([a-z]+)(?:=(.*))?$/.exec(a);
    // nur den Namen nennen, nie einen Wert (ein versehentlich übergebenes Geheimnis landete sonst im Protokoll)
    if (!m || !mitWert.has(m[1])) throw fehler("Unbekannter Parameter: " + (/^--[A-Za-z][\w-]{0,30}/.exec(a) || ["(ein Wert ohne Parameternamen)"])[0] + " (erlaubt: --daten, --oberflaeche, --port, --socket, --systemd-socket, --umgebung, --instanz, --status, --serverbetrieb)");
    const v = m[2] !== undefined ? m[2] : argv[++i];
    if (v === undefined || v === "") throw fehler("Parameter --" + m[1] + " braucht einen Wert.");
    out[m[1]] = v;
  }
  return out;
}

/**
 * Alles zusammen → {daten, oberflaeche, port, socket, systemdSocket, serverbetrieb, umgebungsdatei, workerEnv, warnungen}.
 * leseDatei(pfad) → {text, mode, uid?} (für Tests austauschbar); uid: eigene Benutzerkennung (process.getuid()).
 */
export function erzeugeEinstellungen({ argv = [], umgebung = {}, leseDatei, uid = null } = {}) {
  const cli = leseBefehlszeile(argv);
  const wert = (k, envName) => (cli[k] !== undefined ? cli[k] : umgebung[envName] !== undefined && umgebung[envName] !== "" ? umgebung[envName] : undefined);
  // der Schalter muss eindeutig sein: ein Tippfehler fiele sonst still in den Entwicklungsmodus (Port, SETUP_CODE freiwillig)
  const sbRoh = String(umgebung.UNTERRICKS_SERVERBETRIEB || "").trim();
  if (sbRoh && !/^(1|ja|true|0|nein|false)$/i.test(sbRoh)) throw fehler("UNTERRICKS_SERVERBETRIEB muss 1, ja, true (an) bzw. 0, nein, false (aus) sein.");
  const sb = cli.serverbetrieb === true || /^(1|ja|true)$/i.test(sbRoh);
  const daten = wert("daten", "UNTERRICKS_DATEN");
  if (!daten) throw fehler("Das Datenverzeichnis fehlt (--daten oder UNTERRICKS_DATEN).");
  const oberflaeche = resolve(wert("oberflaeche", "UNTERRICKS_OBERFLAECHE") || resolve(REPO, "dist"));
  const portRoh = wert("port", "UNTERRICKS_PORT"), socket = wert("socket", "UNTERRICKS_SOCKET"), systemdSocket = cli.systemdSocket === true;
  const datei = wert("umgebung", "UNTERRICKS_UMGEBUNG");
  const warnungen = [];
  const instanz = wert("instanz", "UNTERRICKS_INSTANZ") || null;
  if (instanz !== null && instanz !== "live" && instanz !== "test") throw fehler("UNTERRICKS_INSTANZ muss „live“ oder „test“ sein.");
  const statusDatei = resolve(wert("status", "UNTERRICKS_STATUS") || "/var/lib/unterricks/status/status.json");

  // Werte für den Worker: erst die Umgebung (nur bekannte Namen), dann die Umgebungsdatei
  const workerEnv = {};
  for (const n of WORKER_WERTE) if (typeof umgebung[n] === "string" && umgebung[n] !== "") workerEnv[n] = umgebung[n];
  if (datei) {
    let d;
    try { d = leseDatei(resolve(datei)); } catch (e) { throw fehler("Die Umgebungsdatei lässt sich nicht lesen (" + (e && e.code ? e.code : "Fehler") + ")."); }
    if (sb && d.mode !== undefined && (d.mode & 0o007)) throw fehler("Die Umgebungsdatei ist für andere Benutzer lesbar oder schreibbar – im Server-Betrieb nicht erlaubt (chmod 600 oder 640).");
    const werte = leseUmgebungsdatei(d.text);
    for (const [k, v] of Object.entries(werte)) {
      if (WORKER_WERTE.includes(k)) workerEnv[k] = v;
      // Einstellungen der Laufzeit (z. B. UNTERRICKS_SERVERBETRIEB) wirken nur aus Befehlszeile und Umgebung – hier stünden sie wirkungslos
      else if (/^UNTERRICKS_/i.test(k)) throw fehler("Die Umgebungsdatei enthält " + k + " – Einstellungen der Laufzeit gehören in die Befehlszeile oder die Umgebung des Prozesses (z. B. die Unit-Datei), nicht in diese Datei.");
      else warnungen.push("Unbekannter Eintrag in der Umgebungsdatei wird nicht weitergegeben: " + k);
    }
  }
  for (const k of Object.keys(workerEnv)) if (workerEnv[k] === "") delete workerEnv[k];

  if (!workerEnv.SETTINGS_SECRET || workerEnv.SETTINGS_SECRET.length < 16) throw fehler("SETTINGS_SECRET fehlt oder ist kürzer als 16 Zeichen – ohne startet die Laufzeit nicht.");
  if (workerEnv.PUBLIC_URL !== undefined) {
    const u = workerEnv.PUBLIC_URL.trim().toLowerCase().replace(/\/+$/, "");
    if (!PUBLIC_URL_RE.test(u)) throw fehler("PUBLIC_URL muss eine https-Adresse ohne Pfad sein, z. B. https://unterricks.de.");
    workerEnv.PUBLIC_URL = u;
  }

  let port = null;
  if (sb) {
    if (portRoh !== undefined) throw fehler("Im Server-Betrieb lauscht die Laufzeit nur an einem Unix-Socket – ein Port ist nicht erlaubt.");
    if (socket && systemdSocket) throw fehler("Entweder --systemd-socket (den Socket legt systemd an) oder --socket <Pfad> – nicht beides.");
    if (!socket && !systemdSocket) throw fehler("Im Server-Betrieb fehlt der Unix-Socket (--systemd-socket, --socket oder UNTERRICKS_SOCKET).");
    if (!workerEnv.SETUP_CODE || workerEnv.SETUP_CODE.length < SETUP_CODE_MIN) throw fehler("Im Server-Betrieb ist SETUP_CODE Pflicht (mindestens " + SETUP_CODE_MIN + " Zeichen) – sonst könnte auf einer leeren Instanz jede:r den Lehrkraft-Zugang anlegen.");
    const dev = Object.keys(workerEnv).filter((k) => k.startsWith("DEV_"));
    if (dev.length) throw fehler("Im Server-Betrieb sind Entwicklungs-Schalter nicht erlaubt: " + dev.join(", "));
    if (uid === 0) throw fehler("Im Server-Betrieb läuft die Laufzeit nie als root – bitte unter dem Benutzer der Instanz starten.");
  } else {
    if (socket || systemdSocket) throw fehler("Ein Unix-Socket gibt es nur im Server-Betrieb (--serverbetrieb).");
    port = portRoh === undefined ? STANDARD_PORT : Number(portRoh);
    if (!Number.isInteger(port) || port < 0 || port > 65535) throw fehler("Ungültiger Port.");
  }
  return { daten: resolve(daten), oberflaeche, port, socket: socket ? resolve(socket) : null, systemdSocket, serverbetrieb: sb, umgebungsdatei: datei ? resolve(datei) : null, workerEnv, warnungen,
    instanz, statusDatei };
}
