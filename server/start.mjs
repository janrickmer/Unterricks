#!/usr/bin/env node
// start.mjs – startet Unterricks als Node-Prozess (Paket 1.H2; ZIELBILD 3): node server/start.mjs --daten <Verzeichnis> [--port 8787] [--oberflaeche dist]
// [--umgebung <Datei>] bzw. im Server-Betrieb --serverbetrieb --socket <Pfad> oder --systemd-socket (Einzelheiten: server/laufzeit/einstellungen.mjs,
// LANDKARTE 16).
// Ohne gültige Einstellungen (z. B. SETTINGS_SECRET fehlt) endet der Prozess mit Code 2 und einer Meldung – nie mit dem Wert eines Geheimnisses.
// SIGTERM/SIGINT: keine neuen Anfragen und Verbindungen, offene WebSockets mit 1012 schließen (der Browser verbindet sich neu), laufende Anfragen,
// Raum-Arbeit, Zeitgeber und Nacharbeiten kurz abwarten, Datenbanken schließen, Code 0 (Paket 1.H3).
import { readFileSync, statSync } from "node:fs";
import { erzeugeEinstellungen, EinstellungsFehler } from "./laufzeit/einstellungen.mjs";
import { starteLaufzeit } from "./laufzeit/laufzeit.mjs";

// alles, was die Laufzeit anlegt (Datenbank, Dateien, Sperrdatei), nur für den eigenen Benutzer; den Socket stellt sie danach auf 0660
process.umask(0o077);
const leseDatei = (p) => ({ text: readFileSync(p, "utf8"), mode: statSync(p).mode });
let e;
try {
  e = erzeugeEinstellungen({ argv: process.argv.slice(2), umgebung: process.env, leseDatei, uid: typeof process.getuid === "function" ? process.getuid() : null });
} catch (err) {
  console.error("Unterricks startet nicht: " + (err instanceof EinstellungsFehler ? err.message : "Einstellungen nicht lesbar."));
  process.exit(2);
}
for (const w of e.warnungen) console.error("Hinweis: " + w);

let lauf;
try { lauf = await starteLaufzeit(e); }
catch (err) { console.error("Unterricks startet nicht: " + (err && err.message ? err.message : String(err))); process.exit(1); }

// Die Handler stehen vor der Meldung „läuft“: Ein SIGTERM, das gleich nach der Meldung kommt (Tests, systemd), träfe sonst einen Prozess ohne
// Handler – er endete hart durch das Signal, ohne sauberes Beenden.
let ende = false;
const beenden = async (signal) => {
  if (ende) return;
  ende = true;
  console.log("Unterricks beendet sich (" + signal + ") …");
  try { await lauf.beenden(10e3); } catch (err) { console.error("Beim Beenden: " + (err && err.message ? err.message : String(err))); process.exit(1); }
  process.exit(0);
};
process.on("SIGTERM", () => beenden("SIGTERM"));
process.on("SIGINT", () => beenden("SIGINT"));

const wo = lauf.adresse.socket ? "Unix-Socket " + lauf.adresse.socket : lauf.adresse.systemd ? "Socket von systemd" : "http://127.0.0.1:" + lauf.adresse.port;
console.log("Unterricks läuft (" + (e.serverbetrieb ? "Server-Betrieb" : "ohne Server-Betrieb") + "): " + wo);
