// tausch.mjs – ein geprüftes Datenverzeichnis gegen das einer Instanz tauschen (Paket 1.H7). Ablauf wie beim Ernstfall (ausrollen/lauf.mjs):
// Socket und Dienst gemeinsam anhalten (sonst startete eine Anfrage über den Socket von systemd den Dienst mitten im Tausch), umbenennen, dem
// Benutzer der Instanz geben, starten, prüfen. Antwortet die Instanz danach nicht gesund, kommt das bisherige Verzeichnis zurück.
// „live“: vorher eine Sicherung (Art „vor-ausrollen“) – das bisherige Verzeichnis bleibt beiseite liegen, bis die nächste Nachtsicherung gelungen ist
// (sicherung/lauf.mjs räumt es dann weg). „test“: das bisherige Verzeichnis wird nach dem gelungenen Tausch gelöscht (es enthält nur eine frühere
// entschärfte Kopie). Den Ordner sicherung/ (Schlüssel der Instanz für ihre Sicherungen) nimmt das neue Verzeichnis mit.
import { existsSync, renameSync, rmSync, chmodSync, lstatSync } from "node:fs";
import { join } from "node:path";
import { sichere, aufbewahren } from "../sicherung/nacht.mjs";
import { pruefeLaufzeit } from "../ausrollen/ausrollen.mjs";
import { BENUTZER } from "../system/pfade.mjs";
import { UmzugFehler } from "./abruf.mjs";

export const BEISEITE_RE = { live: /^live\.vor-umzug-\d+$/, test: /^test\.vor-umzug-\d+$/ };
const einheiten = (i) => ["unterricks-" + i + ".socket", "unterricks-" + i + ".service"];
const ordnerDa = (p) => { try { return lstatSync(p).isDirectory(); } catch { return false; } };

/**
 * neu: geprüftes Verzeichnis (gleiches Dateisystem wie P.daten); vorher: async () => vor dem Umbenennen bei angehaltener Instanz (Testzugang lesen
 * und eintragen). → {beiseite}
 */
export async function tausche({ sys, P, instanz, neu, jetzt = Date.now, vorher = null, pruefe = pruefeLaufzeit }) {
  if (instanz !== "live" && instanz !== "test") throw new Error("Instanz");
  const daten = join(P.daten, instanz);
  if (instanz === "live" && existsSync(join(daten, "db.sqlite"))) {
    try { await sichere({ daten, ziel: P.sicherungen, art: "vor-ausrollen", jetzt: jetzt() }); aufbewahren(P.sicherungen, jetzt()); }
    catch { throw new UmzugFehler("sicherung"); }
  }
  if (sys.systemctl("stop", ...einheiten(instanz)) !== 0) { sys.systemctl("start", ...einheiten(instanz)); throw new UmzugFehler("anhalten"); }
  const beiseite = join(P.daten, instanz + ".vor-umzug-" + jetzt());
  let getauscht = false;
  // zurück: sicherung/ wieder ins bisherige Verzeichnis, das neue Verzeichnis zurück nach neu (der nächste Lauf baut es ohnehin neu), das bisherige an seinen Platz
  const zurueck = () => {
    try {
      const sNeu = getauscht ? join(daten, "sicherung") : join(neu, "sicherung");
      if (ordnerDa(beiseite) && ordnerDa(sNeu) && !existsSync(join(beiseite, "sicherung"))) renameSync(sNeu, join(beiseite, "sicherung"));
      if (getauscht && ordnerDa(daten)) renameSync(daten, neu);
      if (ordnerDa(beiseite)) renameSync(beiseite, daten);
    } catch {}
  };
  try {
    if (vorher) await vorher();
    if (ordnerDa(daten)) renameSync(daten, beiseite);
    if (ordnerDa(join(beiseite, "sicherung"))) renameSync(join(beiseite, "sicherung"), join(neu, "sicherung"));
    renameSync(neu, daten);
    getauscht = true;
    chmodSync(daten, 0o700);
    if (sys.chown(daten, BENUTZER[instanz]) !== 0) throw new UmzugFehler("besitz");
  } catch (e) {
    zurueck();
    sys.systemctl("start", ...einheiten(instanz));
    throw e instanceof UmzugFehler ? e : new UmzugFehler("tauschen");
  }
  sys.systemctl("start", ...einheiten(instanz));
  const fehler = await pruefe(join(P.sockets, instanz, instanz + ".sock"), join(P.srv, instanz, "aktuell", "dist"));
  if (fehler) {
    sys.systemctl("stop", ...einheiten(instanz));
    zurueck();
    sys.systemctl("start", ...einheiten(instanz));
    throw new UmzugFehler("gesundheit");
  }
  if (instanz === "test") rmSync(beiseite, { recursive: true, force: true });
  return { beiseite: instanz === "live" && ordnerDa(beiseite) ? beiseite : null };
}
