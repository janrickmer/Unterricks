// arten.mjs – die Auftragsarten des Daten-Umzugs (Paket 1.H7, ZIELBILD 9): „umzug-probe“ (Altsystem → test, entschärft), „umzug-endgueltig“
// (Altsystem → live; nur bei eingefrorenem Altsystem) und „testdaten-auffrischen“ (stimmige Kopie von live → test, entschärft). Dazu der Verfall
// der Testkopie (30 Tage nach dem Import; der Testzugang bleibt).
//
// Jeder Auftrag nennt das Datum des Vertrags zur Auftragsverarbeitung (Feld „avv“, R15) und darf ein nicht leeres Ziel nur mit „ersetzen“: true
// ersetzen. Ablauf eines Umzugs: Ziel prüfen → Schlüssel und „stand“ (erste Zeile des Berichts) → Tabellen, Dateien, Räume in den Spiegel
// (fortsetzbar; ein Lauf holt höchstens FRIST_MS lang, dann geht es beim nächsten Lauf des Zeitgebers weiter, an der Tagesgrenze nach Mitternacht
// UTC) → neues Datenverzeichnis bauen → prüfen → Bericht → nur ohne Abweichung tauschen. Die laufende Instanz bleibt bis zum Tausch unberührt.
// Der Bericht (zustand/umzug-bericht.json → Statusseite) enthält nur Zahlen, Tabellennamen, Prüfsummen und Fehlerklassen.
// Nach einem getauschten endgültigen Umzug lehnt jeder weitere ab („bereits_umgezogen“) – sonst ersetzte ein Versehen die inzwischen benutzte
// Instanz durch den eingefrorenen Altstand; seit 1.H8 auch jede Probe (Testdaten kommen dann mit „testdaten-auffrischen“ aus „live“). Ist der
// Bericht unlesbar, lehnen alle drei Arten ab („bericht_unlesbar“), und nichts ersetzt die Datei (sie könnte den Vermerk tragen). Der Spiegel
// (alle Daten des Altsystems, unentschärft, nur root) wird 28 Tage nach diesem Tausch gelöscht, spätestens wenn der Export abläuft (aufraeumen(),
// vom Zeitgeber „Ausrollen“ mit dem Verfall der Testkopie aufgerufen); scheitert das Löschen, zeigt die Statusseite es.
// Nach jedem Aufräumen prüft aufraeumen(), was noch da ist, obwohl es weg sein müsste (3.H3, E45; Kurznamen REST_ORDNER) – auch die alten Stände
// von „live“, die die Nachtsicherung hätte löschen sollen. Die Löschregeln sind dieselben Funktionen fürs Löschen und fürs Prüfen.
import { existsSync, rmSync, statSync, statfsSync, lstatSync, readdirSync, readFileSync } from "node:fs";
import { join, basename } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { SEITE_ZEILEN, SEITE_ZEILEN_GEOEFFNET, SEITE_BYTES, DATEIEN_SEITE, UMZUG_ABLAUF } from "../../worker/umzug.js";
import { ladeSchluessel } from "./protokoll.mjs";
import { erzeugeAbruf, UmzugFehler } from "./abruf.mjs";
import { oeffneSpiegel, holeTabellen, pruefeTabellen, holeListe, holeDateien, pruefeInhalte, holeRaeume, dateienGeaendert, GEOEFFNET, RESERVE } from "./spiegel.mjs";
import { baue, baueLeer, setzeTestzugang } from "./aufbau.mjs";
import { pruefeAufbau, pruefeRaeume, berichtSchluessel, offeneRunden, alteAdressen, pruefsummen, vergleiche } from "./pruefung.mjs";
import { tausche, loescheTestBeiseite, uebrigeTestBeiseite, beiseitePfad } from "./tausch.mjs";
import { eigenerOrdner, geheimnisAus } from "./daten.mjs";
import { abzugDatenbank, objektPfad } from "../sicherung/abzug.mjs";
import { schreibeAtomar, leseUmzugsbericht } from "../status/schreiben.mjs";
import { BENUTZER } from "../system/pfade.mjs";
import { ortsdatum } from "../auftraege/auftraege.mjs";

export const FRIST_MS = 30 * 60e3;            // so lange holt ein Lauf höchstens (danach geht der Zeitgeber weiter; der Auftrag „wartet“)
export const VERFALL_MS = 30 * 864e5;         // die Testkopie verfällt 30 Tage nach dem Import
export const VERFALL_WIEDERHOLEN_MS = 3600e3; // scheitert das Löschen, frühestens nach einer Stunde noch einmal
export const BERICHT = "umzug-bericht.json";  // unter P.zustand
export const SPIEGEL_NACH_MS = 28 * 864e5;    // so lange bleibt der Spiegel nach dem getauschten endgültigen Umzug (E34; spätestens bis UMZUG_ABLAUF)
export const TEST_BEISEITE_MS = 7 * 864e5;    // so lange bleibt der bisherige Stand von „test“ nach einem Tausch beiseite (Sicherung vor dem Ersetzen),
                                              // höchstens bis zum Verfallsdatum der Kopie, die er enthält

const DATUM = /^\d{4}-\d{2}-\d{2}$/;
const echtesDatum = (v) => DATUM.test(v) && !Number.isNaN(Date.parse(v + "T00:00:00Z")) && new Date(v + "T00:00:00Z").toISOString().slice(0, 10) === v;
/** Zusatzfelder der Auftragsdatei (auftraege.mjs prüft sie): Klasse bei Fehler, sonst null */
export const FELDER = {
  avv: (v, { jetzt }) => (v === undefined ? "avv_fehlt" : typeof v === "string" && echtesDatum(v) && v >= "2020-01-01" && v <= ortsdatum(jetzt) ? null : "avv"),
  ersetzen: (v) => (v === undefined || typeof v === "boolean" ? null : "ersetzen"),
};

const abgelehnt = (klasse) => Object.assign(new UmzugFehler(klasse), { ergebnis: "abgelehnt" });
/** Merker eines vorhandenen, aber unlesbaren Berichts (leseBericht) – ein Stand mit ihm wird nie geschrieben */
const UNLESBAR = Symbol("unlesbar");
/** Datenbankdatei samt Nebendateien des WAL-Modus (neueDatenbank) – nach einem hart abgebrochenen Lauf können „-wal“ und „-shm“ liegen bleiben */
const mitWal = (name) => [name, name + "-wal", name + "-shm"];
const zahl = (v) => (Number.isSafeInteger(v) && v >= 0 ? v : null);
/** Zwischenordner am Ende eines Laufs löschen. Ein Fehler dabei (etwa der Platte) ersetzt nie den eigentlichen Ausgang des Laufs (1.H8B); was liegen
 *  bleibt, versucht aufraeumen() in jedem Durchgang erneut. */
const raeumeWeg = (ordner) => { try { rmSync(ordner, { recursive: true, force: true }); } catch {} };
/** Für die Prüfung nach dem Aufräumen: Nur ENOENT heißt „weg“ – jeder andere Fehler gilt als „noch da“ */
const nochDa = (p) => { try { lstatSync(p); return true; } catch (e) { return e?.code !== "ENOENT"; } };
/** Beim Ernstfall beiseitegelegter (leerer) und beim Umzug ersetzter Bestand von „live“ – löschen soll ihn die Nachtsicherung */
const LIVE_ALT_RE = /^live\.(?:leer|vor-umzug)-(\d+)$/;
const TEACHER_OK = (t) => t && typeof t === "object" && t.id === 1 && typeof t.username === "string" && t.username.length >= 1 && t.username.length <= 100 &&
  !/[\u0000-\u001f\u007f]/.test(t.username) && typeof t.salt === "string" && /^[A-Za-z0-9_-]{22,88}$/.test(t.salt) &&
  Number.isSafeInteger(t.iterations) && t.iterations >= 100000 && t.iterations <= 10000000 && typeof t.auth_hash === "string" && /^[0-9a-f]{64}$/.test(t.auth_hash) &&
  Number.isSafeInteger(t.created_at) && Number.isSafeInteger(t.updated_at);

export function erzeugeUmzugArten({ sys, P, node, codeDir = join(P.system, "aktuell"), fetch = globalThis.fetch, jetzt = Date.now, warte, basis, fristMs = FRIST_MS, tausch = tausche, platzFrei }) {
  const berichtPfad = join(P.zustand, BERICHT);
  // Ein vorhandener, unlesbarer Bericht wird nie ersetzt (1.H8, Befund von sicherheit): Er kann den Vermerk über den endgültigen Umzug tragen –
  // ein neuer Bericht ohne ihn höbe die Sperre gegen einen zweiten Tausch auf. Klären lässt sich das nur mit Systemrechten (Drehbuch O8). Was als
  // unlesbar gilt, sagt leseUmzugsbericht (dieselbe Regel wie auf der Statusseite); hier ergibt es den Merker UNLESBAR, und mit ihm schreibt
  // schreibeZustand nie (zweite Prüfrunde von PR #40: sonst ersetzte ein einmaliger Lesefehler den Bericht durch einen ohne Vermerk). Wer nur
  // aufräumt, liest ihn wie einen leeren Bericht: Der Spiegel geht dann zur festen Frist, nie früher.
  const leseBericht = () => leseUmzugsbericht(berichtPfad).wert || { [UNLESBAR]: true };
  const berichtUnlesbar = () => !!leseBericht()[UNLESBAR];
  // auf der Platte, bevor es weitergeht: Der Vermerk über den Tausch muss auch einen Stromausfall überstehen
  const schreibeZustand = (x) => { if (x[UNLESBAR] || berichtUnlesbar()) throw abgelehnt("bericht_unlesbar"); schreibeAtomar(berichtPfad, JSON.stringify(x) + "\n", 0o600, { sync: true }); };
  const schreibeBericht = (b) => { const x = leseBericht(); x.bericht = b; schreibeZustand(x); };
  const spiegelFrist = (x) => Math.min(UMZUG_ABLAUF, x.endgueltig && Number.isSafeInteger(x.endgueltig.getauscht) ? x.endgueltig.getauscht + SPIEGEL_NACH_MS : Infinity);
  const merkeSpiegel = () => { const x = leseBericht(); if (existsSync(join(P.umzug, "altsystem"))) { x.spiegel = { loeschen: spiegelFrist(x) }; schreibeZustand(x); } };
  const platz = platzFrei || ((p) => { const f = statfsSync(p); return f.bavail * f.bsize; });
  const groesse = (p) => { try { return statSync(p).size; } catch { return 0; } };
  /* Vor dem Bauen: Platz für die zweite Kopie aller Dateien und der Datenbanken plus Reserve – sonst bricht der Lauf ab, bevor die Platte
     voll ist (eine volle Platte träfe auch die laufende Instanz „live“) */
  const pruefePlatz = (dateien, dbs) => {
    const brauche = dateien.reduce((s, x) => s + (Number(x.groesse) || 0), 0) + dbs.reduce((s, p) => s + groesse(p), 0);
    if (platz(P.daten) < brauche + RESERVE) throw new UmzugFehler("platte");
  };

  /**
   * Inhalt und Lehrkraft-Zugang einer Instanz – gelesen als deren Benutzer in einer Sandbox ohne Netz (zielstand.mjs), nie von root selbst: Die
   * Datenbank der Testinstanz kommt aus noch nicht abgenommenem Code. → {teacher, zeilen, objekte} (streng geprüft)
   */
  function zielstand(instanz) {
    const daten = join(P.daten, instanz), andere = instanz === "live" ? "test" : "live";
    if (!existsSync(daten)) return { teacher: null, zeilen: 0, objekte: 0 };
    const r = sys.alsBenutzer({ benutzer: BENUTZER[instanz], befehl: node, args: [join(codeDir, "server", "umzug", "zielstand.mjs"), daten], timeoutMs: 300e3,
      eigenschaften: ["ReadWritePaths=" + daten, "PrivateNetwork=yes", "MemoryMax=400M", "RuntimeMaxSec=290",
        "InaccessiblePaths=" + [P.etc, P.sicherungen, P.zustand, P.sockets, P.umzug, join(P.daten, "beiseite"), join(P.daten, andere)].map((x) => "-" + x).join(" ")] });
    if (r.code !== 0) throw new UmzugFehler("zielstand");
    let d = null;
    try { d = JSON.parse(String(r.stdout).trim().split("\n").pop()); } catch {}
    if (!d || zahl(d.zeilen) === null || zahl(d.objekte) === null || (d.teacher !== null && !TEACHER_OK(d.teacher))) throw new UmzugFehler("zielstand");
    return { teacher: d.teacher, zeilen: d.zeilen, objekte: d.objekte };
  }
  const leer = (instanz, z) => z.zeilen === 0 && z.objekte === 0 && (instanz === "test" || !z.teacher);
  /** Vor dem Tausch (Instanz angehalten): Ziel noch einmal prüfen; für „test“ den Testzugang ins neue Verzeichnis */
  const vorTausch = (instanz, neu, ersetzen) => async () => {
    const z = zielstand(instanz);
    if (!ersetzen && !leer(instanz, z)) throw abgelehnt("ziel_nicht_leer");
    if (instanz === "test") setzeTestzugang(neu, z.teacher);
  };

  /** Bericht-Teile aus einem gebauten Verzeichnis */
  async function berichtTeile({ neu, quelleDb, quelleRaeume, dateienQuelle, vergleich, pr }) {
    const bs = berichtSchluessel(P.umzug), s = pruefsummen(neu, bs);
    return {
      offen: (({ umfragen, sammlungen, plenum }) => ({ umfragen, sammlungen, plenum }))(offeneRunden(quelleRaeume)),
      tabellen: pr.tabellen.map((t) => ({ name: t.name, alt: t.alt, neu: t.neu, pruefsumme: s.tabellen[t.name] })),
      dateien: { anzahl: pr.dateien.anzahl, bytes: pr.dateien.bytes, pruefsumme: s.dateien },
      raeume: { mitInhalt: offeneRunden(join(neu, "raeume.sqlite")).raeumeMitInhalt },
      alteAdressen: alteAdressen(join(neu, "db.sqlite")),
      geaendert: vergleiche({ vergleichPfad: join(P.umzug, vergleich), quelleDb, dateien: dateienQuelle, schluessel: bs, ohne: vergleich === "vergleich-altsystem.sqlite" ? GEOEFFNET : {} }) || undefined,
    };
  }

  /** Umzug aus dem Altsystem (Ziel test oder live) */
  async function umzug({ art, nummer, auftrag }) {
    const ziel = art === "umzug-endgueltig" ? "live" : "test", beginn = jetzt();
    const bericht = { art, ziel, nummer, zeit: beginn };   // „schluessel“ erst, wenn danach gefragt wird (abgelehnt vorher: „–“)
    // 0. Endgültig nur einmal – auch ein begonnener, nicht abgeschlossener Tausch zählt; ein unlesbarer Bericht ebenso (dann ist unklar, ob).
    // Danach auch keine Probe mehr (1.H8, aus der Prüfung von N3 in 1.H7): Sie holte nur den eingefrorenen Altstand, und liegt der Tausch über
    // 28 Tage zurück, löschte Schritt 3a den Spiegel zwischen zwei Fortsetzungen – jede holte wieder alles. Geprüft vor dem Öffnen des Spiegels:
    // Eine Ablehnung legt keinen schon gelöschten Spiegel neu an und lässt seinen Vermerk, wie er ist; einen unlesbaren Bericht ersetzt sie nicht.
    const b0 = leseBericht(), sperre = b0[UNLESBAR] ? "bericht_unlesbar" : b0.endgueltig ? "bereits_umgezogen" : null;
    if (sperre) {
      const f = abgelehnt(sperre);
      Object.assign(bericht, { fehler: sperre, ergebnis: "abgelehnt", anfragen: 0, dauerS: 0, zeit: jetzt() });
      f.bericht = kurz(bericht);
      try { schreibeBericht(bericht); } catch {}   // bei unlesbarem Bericht bleibt die Datei, wie sie ist
      throw f;
    }
    eigenerOrdner(P.umzug);
    const sp = oeffneSpiegel(join(P.umzug, "altsystem"));
    const lauf = "nr-" + nummer;
    if (sp.kv.get("lauf") !== lauf) for (const [k, v] of [["lauf", lauf], ["laufBeginn", beginn], ["anfragen", 0], ["aktivMs", 0], ["fehlteBeimLaden", 0], ["raeumeFehlten", 0], ["dateiGeaendertFolge", 0]]) sp.kv.set(k, v);
    const zaehler = sp.kv.get("zaehler") || {};
    let gezaehlt = zaehler.gesamt || 0, seit = beginn;
    // Anfragen (auch über Unterbrechungen hinweg) und aktive Dauer des Laufs fortschreiben – jeder Aufruf zählt nur, was seit dem letzten dazukam
    const zwischenstand = () => {
      const t = jetzt(), g = zaehler.gesamt || 0;
      sp.kv.set("zaehler", zaehler);
      sp.kv.set("anfragen", (sp.kv.get("anfragen") || 0) + (g - gezaehlt));
      sp.kv.set("aktivMs", (sp.kv.get("aktivMs") || 0) + (t - seit));
      gezaehlt = g; seit = t;
      bericht.anfragen = sp.kv.get("anfragen"); bericht.dauerS = Math.round(sp.kv.get("aktivMs") / 1000);
    };
    const neu = join(P.daten, ziel + ".umzug-neu");
    try {
      // 1. Ziel: ein nicht leeres nur mit „ersetzen“
      if (!auftrag.ersetzen && !leer(ziel, zielstand(ziel))) throw abgelehnt("ziel_nicht_leer");
      // 2. Schlüssel und Stand – erste Zeile des Berichts
      let schluessel;
      bericht.schluessel = "nicht feststellbar";
      try { schluessel = ladeSchluessel(P.etc); } catch { throw new UmzugFehler("schluessel_fehlen"); }
      const abruf = erzeugeAbruf({ schluessel, zaehler, speichern: (z) => sp.kv.set("zaehler", z), fetch, jetzt, ...(warte ? { warte } : {}), ...(basis ? { basis } : {}) });
      const holeStand = async () => {
        const s = await abruf.json("stand");
        if (s.format !== 1 || !s.tabellen || typeof s.tabellen !== "object" || !s.dateien || zahl(s.dateien.anzahl) === null || zahl(s.dateien.bytes) === null) throw new UmzugFehler("antwort");
        for (const t of Object.values(s.tabellen)) if (!t || zahl(t.zeilen) === null || zahl(t.bis) === null) throw new UmzugFehler("antwort");
        return s;
      };
      let stand;
      try { stand = await holeStand(); }
      catch (e) { if (e instanceof UmzugFehler && e.weiter) throw e; throw new UmzugFehler(e.klasse === "nicht_feststellbar" ? "nicht_feststellbar" : e.klasse || "antwort"); }   // Netz, 5xx, Tagesgrenze: „wartet“
      if (!stand.schluessel || stand.schluessel.signatur !== schluessel.finger.signatur || stand.schluessel.verschluesselung !== schluessel.finger.verschluesselung) {
        bericht.schluessel = "nein";
        throw new UmzugFehler("schluessel_falsch");
      }
      bericht.schluessel = "ja";
      bericht.eingefroren = stand.eingefroren === true;
      if (ziel === "live" && stand.eingefroren !== true) throw abgelehnt("nicht_eingefroren");
      bericht.erwartet = erwarteteAnfragen(stand);
      const frist = beginn + fristMs, uhr = jetzt;
      // 3. Tabellen (geänderte; endgültig: jede in diesem Lauf einmal neu). Weicht eine ab (Probe bei laufendem Altsystem oder ein beschädigter
      // Spiegel), wird sie mit neuem Stand einmal von vorn geholt; was dann noch abweicht, zeigt der Bericht.
      await holeTabellen({ abruf, sp, stand, voll: ziel === "live", frist, jetzt: uhr });
      let abTab = pruefeTabellen(sp, stand);
      if (abTab.length) {
        for (const t of abTab) sp.z.prepare("DELETE FROM tabellen WHERE name = ?").run(t);
        stand = await holeStand(); await holeTabellen({ abruf, sp, stand, voll: ziel === "live", frist, jetzt: uhr }); abTab = pruefeTabellen(sp, stand);
      }
      // 4. Dateien: Liste, dann nur Neues und Geändertes laden
      await holeListe({ abruf, sp, frist, jetzt: uhr });
      if (stand.dateien.vollstaendig === false) bericht.erwartet = erwarteteAnfragen({ ...stand, dateien: { anzahl: Number(sp.z.prepare("SELECT count(*) AS n FROM liste").get().n) } });
      await holeDateien({ abruf, sp, frist, jetzt: uhr, ...(platzFrei ? { platzFrei } : {}) });
      // 5. Räume
      const rm = await holeRaeume({ abruf, sp, frist, jetzt: uhr, alle: ziel === "live" });
      sp.kv.set("raeumeUebersprungen", rm.uebersprungen);
      zwischenstand();

      // 6. Bauen
      const fehlerInhalte = await pruefeInhalte(sp);
      const dateienQuelle = sp.z.prepare("SELECT key, groesse, hochgeladen, typ, md5, inhalt FROM dateien ORDER BY key").all();
      pruefePlatz(dateienQuelle, [join(sp.dir, "db.sqlite"), join(sp.dir, "raeume.sqlite")]);
      const geheimnis = ziel === "live" ? geheimnisAus(join(P.etc, "live.env")) : null;
      const k = await baue({ quelle: { db: join(sp.dir, "db.sqlite"), raeume: join(sp.dir, "raeume.sqlite"), art: "spiegel",
        dateien: () => dateienQuelle.map((x) => ({ ...x, pfad: sp.inhaltPfad(x.inhalt) })) }, neu, ziel, geheimnis, privat: schluessel.verschluesselung, jetzt });
      // 7. Prüfen
      const pr = await pruefeAufbau({ quelleDb: join(sp.dir, "db.sqlite"), neu, ziel, erwarteteDateien: dateienQuelle.length - k.dateienEntfernt, geheimnis });
      const ab = new Set([...pr.abweichungen, ...pruefeRaeume({ quelle: join(sp.dir, "raeume.sqlite"), neu, ziel })]);
      if (fehlerInhalte) ab.add("dateien");
      if (k.dateienFehlend) ab.add("dateien_fehlen");
      // gleichzeitige Änderungen im Altsystem: bei der Probe nur gemeldet, beim endgültigen Umzug (eingefroren) ein Grund, nicht zu tauschen
      const geaendert = new Set();
      if (abTab.length) geaendert.add("tabellen_geaendert");
      if (dateienGeaendert(sp, stand) || sp.kv.get("fehlteBeimLaden")) geaendert.add("dateien_geaendert");
      if (sp.kv.get("raeumeFehlten")) geaendert.add("raeume_geaendert");
      if (ziel === "live") for (const x of geaendert) ab.add(x);
      const nichtLesbar = Object.keys(GEOEFFNET).reduce((s, t) => s + (Number(sp.kv.get("nichtLesbar:" + t)) || 0), 0);
      Object.assign(bericht, await berichtTeile({ neu, quelleDb: join(sp.dir, "db.sqlite"), quelleRaeume: join(sp.dir, "raeume.sqlite"), dateienQuelle, vergleich: "vergleich-altsystem.sqlite", pr }),
        { nichtLesbar, abweichungen: [...ab, ...(ziel === "test" ? geaendert : [])].sort() });
      bericht.raeume.uebersprungen = Number(sp.kv.get("raeumeUebersprungen")) || 0;
      if (ab.size) { bericht.ergebnis = "abweichung"; throw new UmzugFehler("pruefung"); }
      // 8. Tauschen (live: vorher eine Sicherung und der Vermerk „begonnen“ – bricht der Lauf mitten im Tausch ab, lehnt jeder weitere
      // endgültige Umzug ab; test: Testzugang hinüber, Verfallsdatum vorher vormerken). Scheitert der Tausch geordnet (alter Stand zurück),
      // gilt wieder der vorige Vermerk.
      const vorher = vormerken(ziel, nummer);
      let t;
      try { t = await tausch({ sys, P, instanz: ziel, neu, jetzt, vorher: vorTausch(ziel, neu, auftrag.ersetzen === true) }); }
      catch (e) { zuruecknehmen(vorher); throw e; }
      bericht.ergebnis = "getauscht";
      if (ziel === "test") merkeTestkopie(t, vorher.alt);
      else { const x = leseBericht(); x.endgueltig = { getauscht: jetzt(), nummer }; schreibeZustand(x); }
      return kurz(bericht);
    } catch (e) {
      const f = e instanceof UmzugFehler ? e : Object.assign(new UmzugFehler("fehler"), { ursache: e });
      bericht.fehler = f.klasse;
      bericht.ergebnis ||= f.ergebnis === "abgelehnt" ? "abgelehnt" : f.weiter ? "wartet" : "abgebrochen";
      if (f.weiter) bericht.weiter = f.weiter;
      try { zwischenstand(); } catch {}
      f.bericht = kurz(bericht);
      throw f;
    } finally {
      try { zwischenstand(); } catch {}
      bericht.zeit = jetzt();
      try { schreibeBericht(bericht); } catch {}
      sp.schliessen();
      try { merkeSpiegel(); } catch {}
      raeumeWeg(neu);
    }
  }

  /** testdaten-auffrischen: stimmiger Abzug von live → entschärfen → test */
  async function auffrischen({ nummer, auftrag }) {
    const live = join(P.daten, "live"), beginn = jetzt();
    const bericht = { art: "testdaten-auffrischen", ziel: "test", nummer, zeit: beginn, schluessel: "entfällt" };
    const abzug = join(P.umzug, "abzug-live"), neu = join(P.daten, "test.umzug-neu");
    try {
      // ohne lesbaren Bericht ließe sich das Verfallsdatum der neuen Kopie nicht vermerken (1.H8)
      if (berichtUnlesbar()) throw abgelehnt("bericht_unlesbar");
      if (!existsSync(join(live, "db.sqlite"))) throw new UmzugFehler("keine_daten");
      if (!auftrag.ersetzen && !leer("test", zielstand("test"))) throw abgelehnt("ziel_nicht_leer");
      eigenerOrdner(P.umzug);
      rmSync(abzug, { recursive: true, force: true });
      eigenerOrdner(abzug);
      // stimmige Abzüge (nur lesend; live läuft weiter): Datenbank ohne locks, Räume ohne Auftragsliste, Verzeichnis ohne Nachlauf-Liste
      abzugDatenbank(join(live, "db.sqlite"), join(abzug, "db.sqlite"), { ohne: ["locks"] });
      if (existsSync(join(live, "raeume.sqlite"))) abzugDatenbank(join(live, "raeume.sqlite"), join(abzug, "raeume.sqlite"), { ohne: ["auftraege"] });
      let dateienQuelle = [];
      if (existsSync(join(live, "dateien", "verzeichnis.sqlite"))) {
        abzugDatenbank(join(live, "dateien", "verzeichnis.sqlite"), join(abzug, "verzeichnis.sqlite"), { ohne: ["entsorgen"] });
        const v = new DatabaseSync(join(abzug, "verzeichnis.sqlite"), { readOnly: true });
        try { dateienQuelle = v.prepare("SELECT key, datei, groesse, hochgeladen, typ, etag AS md5 FROM objekte ORDER BY key").all(); } finally { v.close(); }
      }
      pruefePlatz(dateienQuelle, [join(abzug, "db.sqlite"), join(abzug, "raeume.sqlite")]);
      const k = await baue({ quelle: { db: join(abzug, "db.sqlite"), raeume: join(abzug, "raeume.sqlite"), art: "instanz",
        dateien: () => dateienQuelle.map((x) => ({ key: x.key, groesse: Number(x.groesse), hochgeladen: x.hochgeladen, typ: x.typ, md5: x.md5, pfad: objektPfad(live, x.datei) })) },
      neu, ziel: "test", jetzt });
      const pr = await pruefeAufbau({ quelleDb: join(abzug, "db.sqlite"), neu, ziel: "test", erwarteteDateien: dateienQuelle.length - k.dateienEntfernt });
      const ab = new Set([...pr.abweichungen, ...pruefeRaeume({ quelle: join(abzug, "raeume.sqlite"), neu, ziel: "test" })]);
      if (k.dateienFehlend) ab.add("dateien_fehlen");
      Object.assign(bericht, await berichtTeile({ neu, quelleDb: join(abzug, "db.sqlite"), quelleRaeume: join(abzug, "raeume.sqlite"), dateienQuelle, vergleich: "vergleich-live.sqlite", pr }),
        { abweichungen: [...ab].sort() });
      if (ab.size) { bericht.ergebnis = "abweichung"; throw new UmzugFehler("pruefung"); }
      const vorher = vormerken("test");
      let t;
      try { t = await tausch({ sys, P, instanz: "test", neu, jetzt, vorher: vorTausch("test", neu, auftrag.ersetzen === true) }); }
      catch (e) { zuruecknehmen(vorher); throw e; }
      bericht.ergebnis = "getauscht";
      merkeTestkopie(t, vorher.alt);
      return kurz(bericht);
    } catch (e) {
      const f = e instanceof UmzugFehler ? e : Object.assign(new UmzugFehler("fehler"), { ursache: e });
      bericht.fehler = f.klasse;
      bericht.ergebnis ||= f.ergebnis === "abgelehnt" ? "abgelehnt" : "abgebrochen";
      f.bericht = kurz(bericht);
      throw f;
    } finally {
      bericht.dauerS = Math.round((jetzt() - beginn) / 1000); bericht.anfragen = 0; bericht.zeit = jetzt();
      try { schreibeBericht(bericht); } catch {}
      raeumeWeg(abzug);
      raeumeWeg(neu);
    }
  }

  /** nach dem Tausch: Verfallsdatum der neuen Kopie; der beiseite gelegte bisherige Stand wird nach TEST_BEISEITE_MS gelöscht, spätestens
   *  zum Verfallsdatum der Kopie, die er enthält (so bleibt keine importierte Kopie länger als 30 Tage) */
  function merkeTestkopie(getauscht, alt) {
    const x = leseBericht(); const t = jetzt();
    x.test = { importiert: t, verfall: t + VERFALL_MS };
    const ordner = getauscht && getauscht.beiseite ? basename(getauscht.beiseite) : null;
    if (ordner) x.testBeiseite = { ordner, loeschen: Math.min(t + TEST_BEISEITE_MS, alt && Number.isSafeInteger(alt.verfall) ? alt.verfall : Infinity) };
    else delete x.testBeiseite;
    schreibeZustand(x);
  }
  /** vor dem Tausch: eine Kopie auf „test“ hat immer ein Verfallsdatum, auch wenn der Lauf zwischen Tausch und merkeTestkopie abbricht (ein
   * früheres Datum bleibt – es gilt dann für die neue Kopie, die so eher gelöscht wird, nie später) */
  function vormerkenTestkopie() {
    const x = leseBericht(), t = x.test || {};
    if (Number.isSafeInteger(t.verfall)) return;
    x.test = { ...(Number.isSafeInteger(t.importiert) ? { importiert: t.importiert } : {}), verfall: jetzt() + VERFALL_MS };
    schreibeZustand(x);
  }
  /** unmittelbar vor dem Tausch vermerken (test: Verfallsdatum; live: endgültiger Umzug „begonnen“) → der vorige Eintrag, für zuruecknehmen. Ist
   *  der Bericht hier unlesbar (auch nur einmal), lehnt der Lauf vor dem Tausch ab – sonst gälte der vorige Eintrag als „keiner“, und nach einem
   *  geordnet gescheiterten Tausch verlöre die zurückgekehrte Testkopie ihr Verfallsdatum (dritte Prüfrunde von PR #40) */
  function vormerken(ziel, nummer) {
    const x0 = leseBericht();
    if (x0[UNLESBAR]) throw abgelehnt("bericht_unlesbar");
    const feld = ziel === "live" ? "endgueltig" : "test", alt = x0[feld];
    if (ziel === "test") vormerkenTestkopie();
    else { const x = leseBericht(); x.endgueltig = { begonnen: jetzt(), nummer }; schreibeZustand(x); }
    return { feld, alt };
  }
  /** nach einem geordnet gescheiterten Tausch (alter Stand zurück) den vorigen Eintrag wiederherstellen */
  function zuruecknehmen({ feld, alt }) {
    try { const x = leseBericht(); if (alt === undefined) delete x[feld]; else x[feld] = alt; schreibeZustand(x); } catch {}
  }

  /**
   * Verfall der Testkopie (vom Zeitgeber „Ausrollen“ nach den Aufträgen aufgerufen): Ist das Verfallsdatum vorbei, bekommt „test“ ein leeres
   * Datenverzeichnis – mit dem bisherigen Testzugang. → "geloescht" | null (nichts zu tun) | Fehlerklasse
   */
  async function verfall() {
    const x = leseBericht(), t = x.test;
    if (!t || !Number.isSafeInteger(t.verfall) || t.verfall > jetzt()) return null;
    if (Number.isSafeInteger(t.versuch) && jetzt() - t.versuch < VERFALL_WIEDERHOLEN_MS) return null;
    const neu = join(P.daten, "test.umzug-neu");
    try {
      baueLeer(neu);
      await tausch({ sys, P, instanz: "test", neu, jetzt, vorher: vorTausch("test", neu, true), behalten: false, pruefe: async () => null });
      x.test = { importiert: t.importiert, geloescht: jetzt() };
      delete x.testBeiseite;   // der Tausch hat jeden beiseite gelegten Stand gelöscht
      schreibeZustand(x);
      return "geloescht";
    } catch (e) {
      x.test = { ...t, versuch: jetzt(), klasse: e && e.klasse ? e.klasse : "fehler" };   // erscheint auf der Statusseite
      schreibeZustand(x);
      return x.test.klasse;
    } finally { rmSync(neu, { recursive: true, force: true }); }
  }

  /**
   * Spiegel des Altsystems löschen, sobald seine Frist um ist (28 Tage nach dem endgültigen Umzug, spätestens UMZUG_ABLAUF) → "geloescht" | null |
   * "loeschen" (gescheitert: wie beim Verfall der Testkopie steht der Fehlschlag auf der Statusseite – sonst stünde dort nur der geplante Zeitpunkt;
   * neuer Versuch im nächsten Durchgang)
   */
  function spiegelAufraeumen() {
    const x = leseBericht(), vergleich = mitWal("vergleich-altsystem.sqlite");
    const da = existsSync(join(P.umzug, "altsystem")) || vergleich.some((n) => existsSync(join(P.umzug, n)));
    if (!da || jetzt() < spiegelFrist(x)) return null;
    try {
      rmSync(join(P.umzug, "altsystem"), { recursive: true, force: true });
      for (const n of vergleich) rmSync(join(P.umzug, n), { force: true });
    } catch {
      x.spiegel = { loeschen: spiegelFrist(x), versuch: jetzt(), klasse: "loeschen" };
      schreibeZustand(x);
      return "loeschen";
    }
    x.spiegel = { geloescht: jetzt() };
    schreibeZustand(x);
    return "geloescht";
  }
  /* Zwischenordner eines Laufs; jeder muss nach ihm weg sein: [Kurzname für die Statusseite, Pfad] */
  const zwischenordner = () => [["abzug-live", join(P.umzug, "abzug-live")], ["live-neu", join(P.daten, "live.umzug-neu")], ["test-neu", join(P.daten, "test.umzug-neu")]];
  /* Löschregel für beiseite gelegte Stände von „test“ (fürs Löschen und für die Prüfung danach): nach 7 Tagen, zu seiner Frist (Verfall der Kopie
     darin) oder sobald die jetzige Kopie verfallen ist – die ist jünger als jede beiseite gelegte, auch wenn ihr eigener Verfall (Tausch) scheitert.
     Ein älterer als der vermerkte jüngste geht sofort: Den hat tausche nach dem Tausch nicht löschen können (1.H8B), und seine Frist steht nicht
     mehr im Bericht. */
  const testBeiseiteFaellig = (x) => {
    const b = x.testBeiseite, t = x.test;
    const kopieVerfallen = !!t && Number.isSafeInteger(t.verfall) && t.verfall <= jetzt();
    const juengster = b ? Number(String(b.ordner).split("-").pop()) : NaN;   // Zeitpunkt im Namen, wie bei zeit
    return (n, zeit) => kopieVerfallen || jetzt() - zeit >= TEST_BEISEITE_MS || zeit < juengster || (!!b && b.ordner === n && !(b.loeschen > jetzt()));
  };
  /* Vergleichsdaten von testdaten-auffrischen (Dateischlüssel von „live“, nur root) gehen mit der Testkopie – bei unlesbarem Bericht ebenso
     (sie dienen nur dem Vergleich beim nächsten Auffrischen) */
  const vergleichLiveFaellig = (x) => { const t = x.test; return !t || !!t.geloescht || !(t.verfall > jetzt()); };
  /* Zeitpunkt der letzten Nachtsicherung, wenn sie gelungen ist; sonst null. Eine fehlende Datei heißt „noch keine“, jeder andere Fehler wirft */
  const letzteGelungeneSicherung = () => {
    let s;
    try { s = JSON.parse(readFileSync(join(P.zustand, "sicherung.json"), "utf8")); } catch (e) { if (e?.code === "ENOENT") return null; throw e; }
    return s?.letzte?.ok === true && Number.isSafeInteger(s.letzte.zeit) ? s.letzte.zeit : null;
  };

  /**
   * Was ist noch da, obwohl es weg sein müsste (3.H3, E45)? Nur lesend → {ordner: [Kurznamen]}. Wirft, wenn sich das nicht feststellen lässt.
   * „live-alt“: ein alter Bestand von „live“, den die letzte gelungene Sicherung danach hätte löschen sollen.
   */
  function pruefeReste() {
    const x = leseBericht(), ordner = zwischenordner().filter(([, p]) => nochDa(p)).map(([name]) => name);
    const faellig = testBeiseiteFaellig(x);
    if (uebrigeTestBeiseite(P, faellig).some((n) => nochDa(join(beiseitePfad(P), n)))) ordner.push("test-alt");
    if (vergleichLiveFaellig(x) && mitWal("vergleich-live.sqlite").some((n) => nochDa(join(P.umzug, n)))) ordner.push("vergleich-live");
    const gesichert = letzteGelungeneSicherung();
    if (gesichert !== null) {
      let namen = [];
      try { namen = readdirSync(P.daten); } catch (e) { if (e?.code !== "ENOENT") throw e; }
      if (namen.some((n) => { const m = LIVE_ALT_RE.exec(n); return !!m && Number(m[1]) < gesichert && nochDa(join(P.daten, n)); })) ordner.push("live-alt");
    }
    return { ordner };
  }

  /** vom Zeitgeber „Ausrollen“ nach den Aufträgen (kein Umzug läuft dann): Reste hart abgebrochener Läufe weg (der unentschärfte Abzug von
   *  „live“, halb gebaute Verzeichnisse), Verfall der Testkopie, dann Frist des Spiegels; zuletzt prüfen, was liegen geblieben ist
   *  → {verfall, spiegel, reste}; reste ist null, wenn die Prüfung selbst scheitert */
  async function aufraeumen() {
    let v = null, s = null, reste = null;
    for (const [, d] of zwischenordner()) raeumeWeg(d);
    // beiseite gelegter Stand von „test“ (Löschregel: testBeiseiteFaellig)
    try {
      const x = leseBericht(), b = x.testBeiseite;
      try { loescheTestBeiseite(P, testBeiseiteFaellig(x)); } catch {}
      if (b && !(typeof b.ordner === "string" && existsSync(join(beiseitePfad(P), b.ordner)))) { delete x.testBeiseite; schreibeZustand(x); }   // Statusseite
    } catch {}
    try { v = await verfall(); } catch {}
    try { if (vergleichLiveFaellig(leseBericht())) for (const n of mitWal("vergleich-live.sqlite")) rmSync(join(P.umzug, n), { force: true }); } catch {}
    try { s = spiegelAufraeumen(); } catch {}
    try { reste = pruefeReste(); } catch {}
    return { verfall: v, spiegel: s, reste };
  }

  const art = (lauf) => ({ felder: FELDER, fortsetzbar: true, lauf });
  return {
    arten: {
      "umzug-probe": art((k) => umzug({ ...k, art: "umzug-probe" })),
      "umzug-endgueltig": art((k) => umzug({ ...k, art: "umzug-endgueltig" })),
      "testdaten-auffrischen": { felder: FELDER, fortsetzbar: false, lauf: auffrischen },
    },
    verfall,
    spiegelAufraeumen,
    aufraeumen,
    zielstand,
  };
}

/** Geschätzte Zahl der Anfragen eines vollständigen Laufs (aus „stand“) */
export function erwarteteAnfragen(stand) {
  let n = 1;
  for (const [name, t] of Object.entries(stand.tabellen || {})) {
    if (!t.zeilen) continue;
    const proSeite = GEOEFFNET[name] ? SEITE_ZEILEN_GEOEFFNET : SEITE_ZEILEN;
    n += Math.max(Math.ceil(t.zeilen / proSeite), Math.ceil((Number(t.bytes) || 0) / SEITE_BYTES), 1);
  }
  const d = stand.dateien || {};
  n += Math.max(1, Math.ceil((d.anzahl || 0) / DATEIEN_SEITE)) + (d.anzahl || 0);
  n += Number(stand.tabellen?.lessons?.zeilen) || 0;   // je Sitzung ihr Raum (mindestens eine Anfrage)
  return n;
}

/** Kurzbericht für die Liste der Aufträge (nur Zahlen der festen Liste BERICHT_ZAHLEN) */
function kurz(b) {
  const o = {};
  if (Number.isFinite(b.anfragen)) o.anfragen = b.anfragen;
  if (Number.isFinite(b.dauerS)) o.dauerS = b.dauerS;
  if (Array.isArray(b.abweichungen)) o.abweichungen = b.abweichungen.length;
  if (b.dateien) o.dateien = b.dateien.anzahl;
  if (Array.isArray(b.tabellen)) o.zeilen = b.tabellen.reduce((s, t) => s + (Number(t.neu) || 0), 0);
  // Höchster Arbeitsspeicher des Ausroll-Prozesses bis hierher – der Import läuft in ihm (ZIELBILD 4.2, R5: 1.H8 misst beim Probe-Umzug).
  // ru_maxrss in KiB; Kindprozesse (git, systemctl) zählen nicht mit. Eine Messung darf den Auftrag nie scheitern lassen.
  try { const k = process.resourceUsage().maxRSS; if (Number.isFinite(k) && k > 0) o.speicherMiB = Math.round(k / 1024); } catch {}
  return o;
}
