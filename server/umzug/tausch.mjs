// tausch.mjs – ein geprüftes Datenverzeichnis gegen das einer Instanz tauschen (Paket 1.H7). Ablauf wie beim Ernstfall (ausrollen/lauf.mjs):
// Socket und Dienst gemeinsam anhalten (sonst startete eine Anfrage über den Socket von systemd den Dienst mitten im Tausch), umbenennen, dem
// Benutzer der Instanz geben, starten, prüfen. Antwortet die Instanz danach nicht gesund, kommt das bisherige Verzeichnis zurück.
// „live“: vorher eine Sicherung (Art „vor-ausrollen“) – das bisherige Verzeichnis bleibt beiseite liegen, bis die nächste Nachtsicherung gelungen ist
// (sicherung/lauf.mjs räumt es dann weg). „test“: das bisherige Verzeichnis bleibt als Sicherung in P.daten/beiseite/ (root, 0700 – die Testinstanz
// kann es nicht mehr lesen; nur das jüngste; arten.mjs aufraeumen() löscht es nach 7 Tagen, spätestens zum Verfall der Kopie darin; behalten: false –
// Verfall – und „testdaten-loeschen“ löschen es sofort). Den Ordner sicherung/ (Schlüssel der Instanz für ihre Sicherungen) nimmt bei „live“ das neue Verzeichnis mit; bei „test“ geht
// nur der öffentliche Wiederherstellungsschlüssel (sicherung/schluessel.json, geprüft und neu geschrieben) hinüber – alles andere in dem Ordner,
// der der Testinstanz gehört (Download-Liste, Reste), verschwindet mit der alten Kopie.
import { existsSync, renameSync, rmSync, chmodSync, lstatSync, openSync, closeSync, fstatSync, readFileSync, writeFileSync, mkdirSync, readdirSync, constants } from "node:fs";
import { join, dirname } from "node:path";
import { sichere, aufbewahren } from "../sicherung/nacht.mjs";
import { fingerabdruck } from "../sicherung/format.mjs";
import { pruefeLaufzeit } from "../ausrollen/ausrollen.mjs";
import { BENUTZER } from "../system/pfade.mjs";
import { UmzugFehler } from "./abruf.mjs";
import { eigenerOrdner } from "./daten.mjs";

export const BEISEITE_RE = { live: /^live\.vor-umzug-\d+$/, test: /^test\.vor-umzug-\d+$/ };
const einheiten = (i) => ["unterricks-" + i + ".socket", "unterricks-" + i + ".service"];
const ordnerDa = (p) => { try { return lstatSync(p).isDirectory(); } catch { return false; } };

/** test: nur den öffentlichen Wiederherstellungsschlüssel übernehmen (reguläre Datei, höchstens 16 KiB, ein JSON-Objekt; ohne Verweisen zu folgen) */
export function uebernimmSchluessel(quelle, zielOrdner) {
  // der Ordner davor gehört der (angehaltenen) Instanz: nur ein echter Ordner, kein Verweis
  try { if (!lstatSync(dirname(quelle)).isDirectory()) return false; } catch { return false; }
  let fd;
  try { fd = openSync(quelle, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK); } catch { return false; }
  try {
    const st = fstatSync(fd);
    if (!st.isFile() || st.size > 16384) return false;
    const j = JSON.parse(readFileSync(fd, "utf8"));
    // nur die Felder, die die Sicherung der Instanz schreibt (sicherung/instanz.mjs), jedes in geprüfter Form
    if (!j || typeof j !== "object" || typeof j.oeffentlich !== "string" || !/^[A-Za-z0-9+/]{43}=$/.test(j.oeffentlich)) return false;
    const aus = { oeffentlich: j.oeffentlich };
    aus.fingerabdruck = fingerabdruck(j.oeffentlich);   // neu berechnet, nicht übernommen
    if (Number.isSafeInteger(j.erstellt)) aus.erstellt = j.erstellt;
    mkdirSync(zielOrdner, { recursive: true, mode: 0o700 });
    writeFileSync(join(zielOrdner, "schluessel.json"), JSON.stringify(aus), { mode: 0o600, flag: "wx" });
    return true;
  } catch { return false; } finally { closeSync(fd); }
}

/**
 * neu: geprüftes Verzeichnis (gleiches Dateisystem wie P.daten); vorher: async () => vor dem Umbenennen bei angehaltener Instanz (Testzugang lesen
 * und eintragen). → {beiseite}
 */
/** Ablage für den bisherigen Stand von „test“: eigener Ordner (0700) des aufrufenden Benutzers (root) neben den Instanzen, gleiches Dateisystem */
export const beiseitePfad = (P) => join(P.daten, "beiseite");
const TEST_BEISEITE_RE = /^test\.vor-umzug-(\d+)$/;
function beiseiteOrdner(P) {
  const d = eigenerOrdner(beiseitePfad(P));
  if (typeof process.getuid === "function" && lstatSync(d).uid !== process.getuid()) throw new UmzugFehler("beiseite");
  return d;
}
/** beiseite gelegte Stände von „test“ löschen, für die loeschen(name, zeit) zutrifft → Zahl der gelöschten. Jeder wird versucht, auch wenn sich ein
 *  anderer nicht löschen lässt (sonst hielte ein liegen gebliebener die Frist der übrigen auf, 1.H8B); danach kommt der erste Fehler */
export function loescheTestBeiseite(P, loeschen = () => true) {
  const d = beiseitePfad(P);
  let n = 0, fehler = null;
  if (!existsSync(d)) return 0;
  for (const name of readdirSync(d)) {
    const m = TEST_BEISEITE_RE.exec(name);
    if (m && loeschen(name, Number(m[1]))) { try { rmSync(join(d, name), { recursive: true, force: true }); n++; } catch (e) { fehler ||= e; } }
  }
  if (fehler) throw fehler;
  return n;
}

/** beiseite gelegte Stände von „test“, die es noch gibt, obwohl trifft(name, zeit) zutrifft – nur lesend, für die Prüfung nach dem Aufräumen (3.H3)
 *  → Namen. Nur ENOENT heißt „weg“; lässt sich der Ordner sonst nicht auflisten, wirft die Funktion */
export function uebrigeTestBeiseite(P, trifft) {
  const d = beiseitePfad(P);
  let namen;
  try { namen = readdirSync(d); } catch (e) { if (e && e.code === "ENOENT") return []; throw e; }
  return namen.filter((name) => { const m = TEST_BEISEITE_RE.exec(name); return !!m && !!trifft(name, Number(m[1])); });
}

export async function tausche({ sys, P, instanz, neu, jetzt = Date.now, vorher = null, pruefe = pruefeLaufzeit, behalten = true }) {
  if (instanz !== "live" && instanz !== "test") throw new Error("Instanz");
  const daten = join(P.daten, instanz);
  if (instanz === "live" && existsSync(join(daten, "db.sqlite"))) {
    try { await sichere({ daten, ziel: P.sicherungen, art: "vor-ausrollen", jetzt: jetzt() }); aufbewahren(P.sicherungen, jetzt()); }
    catch { throw new UmzugFehler("sicherung"); }
  }
  const ablage = instanz === "test" ? beiseiteOrdner(P) : P.daten;
  if (sys.systemctl("stop", ...einheiten(instanz)) !== 0) { sys.systemctl("start", ...einheiten(instanz)); throw new UmzugFehler("anhalten"); }
  let t0 = jetzt();
  while (existsSync(join(ablage, instanz + ".vor-umzug-" + t0))) t0++;   // ein Stand von früher (gleiche Millisekunde) bleibt unberührt
  const beiseite = join(ablage, instanz + ".vor-umzug-" + t0);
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
    if (instanz === "live") { if (ordnerDa(join(beiseite, "sicherung"))) renameSync(join(beiseite, "sicherung"), join(neu, "sicherung")); }
    else uebernimmSchluessel(join(beiseite, "sicherung", "schluessel.json"), join(neu, "sicherung"));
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
  // „test“: der bisherige Stand bleibt als Sicherung beiseite (nur der jüngste; aufraeumen löscht ihn nach TEST_BEISEITE_MS) – root öffnet ihn
  // nie (Code aus umbau), er wird nur gelöscht. Ab hier ist getauscht: Scheitert das Löschen älterer Stände (oder schon das Auflisten), wirft
  // tausche deshalb nicht – der Aufrufer hielte es für einen gescheiterten Tausch und setzte das Verfallsdatum zurück, obwohl die neue Kopie schon
  // liegt (1.H8B); aufraeumen holt das Löschen im nächsten Durchgang nach. Beim Verfall (behalten: false) ist das Löschen der Zweck: Auch der eben
  // abgelöste Stand geht sofort, und ein Fehler bleibt ein Fehlschlag, den die Statusseite zeigt – erst nachdem beides versucht ist.
  if (instanz === "test") {
    let fehler = null;
    try { loescheTestBeiseite(P, (name) => join(ablage, name) !== beiseite); } catch (e) { fehler = e; }
    if (!behalten) { rmSync(beiseite, { recursive: true, force: true }); if (fehler) throw fehler; }
  }
  return { beiseite: ordnerDa(beiseite) ? beiseite : null };
}
