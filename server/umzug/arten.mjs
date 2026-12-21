// arten.mjs – die Auftragsarten des Daten-Umzugs (Paket 1.H7, ZIELBILD 9): „umzug-probe“ (Altsystem → test, entschärft), „umzug-endgueltig“
// (Altsystem → live; nur bei eingefrorenem Altsystem) und „testdaten-auffrischen“ (stimmige Kopie von live → test, entschärft). Dazu der Verfall
// der Testkopie (30 Tage nach dem Import; der Testzugang bleibt).
//
// Jeder Auftrag nennt das Datum des Vertrags zur Auftragsverarbeitung (Feld „avv“, R15) und darf ein nicht leeres Ziel nur mit „ersetzen“: true
// ersetzen. Ablauf eines Umzugs: Ziel prüfen → Schlüssel und „stand“ (erste Zeile des Berichts) → Tabellen, Dateien, Räume in den Spiegel
// (fortsetzbar; ein Lauf holt höchstens FRIST_MS lang, dann geht es beim nächsten Lauf des Zeitgebers weiter, an der Tagesgrenze nach Mitternacht
// UTC) → neues Datenverzeichnis bauen → prüfen → Bericht → nur ohne Abweichung tauschen. Die laufende Instanz bleibt bis zum Tausch unberührt.
// Der Bericht (zustand/umzug-bericht.json → Statusseite) enthält nur Zahlen, Tabellennamen, Prüfsummen und Fehlerklassen.
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { SEITE_ZEILEN, SEITE_ZEILEN_GEOEFFNET, SEITE_BYTES, DATEIEN_SEITE } from "../../worker/umzug.js";
import { ladeSchluessel } from "./protokoll.mjs";
import { erzeugeAbruf, UmzugFehler } from "./abruf.mjs";
import { oeffneSpiegel, holeTabellen, pruefeTabellen, holeListe, holeDateien, pruefeInhalte, holeRaeume, GEOEFFNET } from "./spiegel.mjs";
import { baue, baueLeer, setzeTestzugang } from "./aufbau.mjs";
import { pruefeAufbau, pruefeRaeume, berichtSchluessel, offeneRunden, alteAdressen, pruefsummen, vergleiche } from "./pruefung.mjs";
import { tausche } from "./tausch.mjs";
import { eigenerOrdner, leseJson, geheimnisAus } from "./daten.mjs";
import { abzugDatenbank, objektPfad } from "../sicherung/abzug.mjs";
import { schreibeAtomar } from "../status/schreiben.mjs";
import { BENUTZER } from "../system/pfade.mjs";
import { ortsdatum } from "../auftraege/auftraege.mjs";

export const FRIST_MS = 40 * 60e3;            // so lange holt ein Lauf höchstens (danach geht der Zeitgeber weiter; der Auftrag „wartet“)
export const VERFALL_MS = 30 * 864e5;         // die Testkopie verfällt 30 Tage nach dem Import
export const VERFALL_WIEDERHOLEN_MS = 3600e3; // scheitert das Löschen, frühestens nach einer Stunde noch einmal
export const BERICHT = "umzug-bericht.json";  // unter P.zustand

const DATUM = /^\d{4}-\d{2}-\d{2}$/;
const echtesDatum = (v) => DATUM.test(v) && !Number.isNaN(Date.parse(v + "T00:00:00Z")) && new Date(v + "T00:00:00Z").toISOString().slice(0, 10) === v;
/** Zusatzfelder der Auftragsdatei (auftraege.mjs prüft sie): Klasse bei Fehler, sonst null */
export const FELDER = {
  avv: (v, { jetzt }) => (v === undefined ? "avv_fehlt" : typeof v === "string" && echtesDatum(v) && v >= "2020-01-01" && v <= ortsdatum(jetzt) ? null : "avv"),
  ersetzen: (v) => (v === undefined || typeof v === "boolean" ? null : "ersetzen"),
};

const abgelehnt = (klasse) => Object.assign(new UmzugFehler(klasse), { ergebnis: "abgelehnt" });
const zahl = (v) => (Number.isSafeInteger(v) && v >= 0 ? v : null);
const TEACHER_OK = (t) => t && typeof t === "object" && t.id === 1 && typeof t.username === "string" && t.username.length >= 1 && t.username.length <= 100 &&
  !/[\u0000-\u001f\u007f]/.test(t.username) && typeof t.salt === "string" && /^[A-Za-z0-9_-]{22,88}$/.test(t.salt) &&
  Number.isSafeInteger(t.iterations) && t.iterations >= 100000 && t.iterations <= 10000000 && typeof t.auth_hash === "string" && /^[0-9a-f]{64}$/.test(t.auth_hash) &&
  Number.isSafeInteger(t.created_at) && Number.isSafeInteger(t.updated_at);

export function erzeugeUmzugArten({ sys, P, node, codeDir = join(P.system, "aktuell"), fetch = globalThis.fetch, jetzt = Date.now, warte, basis, fristMs = FRIST_MS, tausch = tausche, platzFrei }) {
  const berichtPfad = join(P.zustand, BERICHT);
  const leseBericht = () => leseJson(berichtPfad) || {};
  const schreibeBericht = (b) => { const x = leseBericht(); x.bericht = b; schreibeAtomar(berichtPfad, JSON.stringify(x) + "\n", 0o600); };

  /**
   * Inhalt und Lehrkraft-Zugang einer Instanz – gelesen als deren Benutzer in einer Sandbox ohne Netz (zielstand.mjs), nie von root selbst: Die
   * Datenbank der Testinstanz kommt aus noch nicht abgenommenem Code. → {teacher, zeilen, objekte} (streng geprüft)
   */
  function zielstand(instanz) {
    const daten = join(P.daten, instanz), andere = instanz === "live" ? "test" : "live";
    if (!existsSync(daten)) return { teacher: null, zeilen: 0, objekte: 0 };
    const r = sys.alsBenutzer({ benutzer: BENUTZER[instanz], befehl: node, args: [join(codeDir, "server", "umzug", "zielstand.mjs"), daten], timeoutMs: 300e3,
      eigenschaften: ["ReadWritePaths=" + daten, "PrivateNetwork=yes", "MemoryMax=400M", "RuntimeMaxSec=290",
        "InaccessiblePaths=" + [P.etc, P.sicherungen, P.zustand, P.sockets, P.umzug, join(P.daten, andere)].map((x) => "-" + x).join(" ")] });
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
    const s = pruefsummen(neu, berichtSchluessel(P.umzug));
    return {
      offen: (({ umfragen, sammlungen, plenum }) => ({ umfragen, sammlungen, plenum }))(offeneRunden(quelleRaeume)),
      tabellen: pr.tabellen.map((t) => ({ name: t.name, alt: t.alt, neu: t.neu, pruefsumme: s.tabellen[t.name] })),
      dateien: { anzahl: pr.dateien.anzahl, bytes: pr.dateien.bytes, pruefsumme: s.dateien },
      raeume: { mitInhalt: offeneRunden(join(neu, "raeume.sqlite")).raeumeMitInhalt },
      alteAdressen: alteAdressen(join(neu, "db.sqlite")),
      geaendert: vergleiche({ vergleichPfad: join(P.umzug, vergleich), quelleDb, dateien: dateienQuelle }) || undefined,
    };
  }

  /** Umzug aus dem Altsystem (Ziel test oder live) */
  async function umzug({ art, nummer, auftrag }) {
    const ziel = art === "umzug-endgueltig" ? "live" : "test", beginn = jetzt();
    eigenerOrdner(P.umzug);
    const sp = oeffneSpiegel(join(P.umzug, "altsystem"));
    const lauf = "nr-" + nummer;
    if (sp.kv.get("lauf") !== lauf) for (const [k, v] of [["lauf", lauf], ["laufBeginn", beginn], ["anfragen", 0], ["aktivMs", 0], ["fehlteBeimLaden", 0]]) sp.kv.set(k, v);
    const zaehler = sp.kv.get("zaehler") || {};
    const bericht = { art, ziel, nummer, zeit: beginn, schluessel: "nicht feststellbar" };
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
      try { schluessel = ladeSchluessel(P.etc); } catch { throw new UmzugFehler("schluessel_fehlen"); }
      const abruf = erzeugeAbruf({ schluessel, zaehler, fetch, jetzt, ...(warte ? { warte } : {}), ...(basis ? { basis } : {}) });
      const holeStand = async () => {
        const s = await abruf.json("stand");
        if (s.format !== 1 || !s.tabellen || typeof s.tabellen !== "object" || !s.dateien || zahl(s.dateien.anzahl) === null || zahl(s.dateien.bytes) === null) throw new UmzugFehler("antwort");
        for (const t of Object.values(s.tabellen)) if (!t || zahl(t.zeilen) === null || zahl(t.bis) === null) throw new UmzugFehler("antwort");
        return s;
      };
      let stand;
      try { stand = await holeStand(); }
      catch (e) { if (e.weiter && e.klasse === "tagesgrenze") throw e; throw new UmzugFehler(e.klasse === "nicht_feststellbar" ? "nicht_feststellbar" : e.klasse || "antwort"); }
      if (!stand.schluessel || stand.schluessel.signatur !== schluessel.finger.signatur || stand.schluessel.verschluesselung !== schluessel.finger.verschluesselung) {
        bericht.schluessel = "nein";
        throw new UmzugFehler("schluessel_falsch");
      }
      bericht.schluessel = "ja";
      bericht.eingefroren = stand.eingefroren === true;
      if (ziel === "live" && stand.eingefroren !== true) throw abgelehnt("nicht_eingefroren");
      bericht.erwartet = erwarteteAnfragen(stand);
      const frist = beginn + fristMs, uhr = jetzt;
      // 3. Tabellen (geänderte; endgültig: jede in diesem Lauf einmal neu). Ändert sich währenddessen etwas (Probe bei laufendem Altsystem),
      // einmal mit neuem Stand nachholen; was dann noch abweicht, zeigt der Bericht.
      await holeTabellen({ abruf, sp, stand, voll: ziel === "live", frist, jetzt: uhr });
      let abTab = pruefeTabellen(sp, stand);
      if (abTab.length) { stand = await holeStand(); await holeTabellen({ abruf, sp, stand, voll: ziel === "live", frist, jetzt: uhr }); abTab = pruefeTabellen(sp, stand); }
      // 4. Dateien: Liste, dann nur Neues und Geändertes laden
      await holeListe({ abruf, sp, frist, jetzt: uhr });
      await holeDateien({ abruf, sp, frist, jetzt: uhr, ...(platzFrei ? { platzFrei } : {}) });
      // 5. Räume
      const rm = await holeRaeume({ abruf, sp, frist, jetzt: uhr, alle: ziel === "live" });
      sp.kv.set("raeumeUebersprungen", rm.uebersprungen);
      zwischenstand();

      // 6. Bauen
      const fehlerInhalte = await pruefeInhalte(sp);
      const dateienQuelle = sp.z.prepare("SELECT key, groesse, hochgeladen, typ, md5, inhalt FROM dateien ORDER BY key").all();
      const liste = sp.z.prepare("SELECT count(*) AS n, total(groesse) AS b FROM liste").get();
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
      if (Number(liste.n) !== stand.dateien.anzahl || Math.round(Number(liste.b)) !== stand.dateien.bytes || sp.kv.get("fehlteBeimLaden")) geaendert.add("dateien_geaendert");
      if (ziel === "live") for (const x of geaendert) ab.add(x);
      const nichtLesbar = Object.keys(GEOEFFNET).reduce((s, t) => s + (Number(sp.kv.get("nichtLesbar:" + t)) || 0), 0);
      Object.assign(bericht, await berichtTeile({ neu, quelleDb: join(sp.dir, "db.sqlite"), quelleRaeume: join(sp.dir, "raeume.sqlite"), dateienQuelle, vergleich: "vergleich-altsystem.sqlite", pr }),
        { nichtLesbar, abweichungen: [...ab, ...(ziel === "test" ? geaendert : [])].sort() });
      bericht.raeume.uebersprungen = Number(sp.kv.get("raeumeUebersprungen")) || 0;
      if (ab.size) { bericht.ergebnis = "abweichung"; throw new UmzugFehler("pruefung"); }
      // 8. Tauschen (live: vorher eine Sicherung; test: Testzugang hinüber)
      await tausch({ sys, P, instanz: ziel, neu, jetzt, vorher: vorTausch(ziel, neu, auftrag.ersetzen === true) });
      bericht.ergebnis = "getauscht";
      if (ziel === "test") merkeTestkopie();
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
      rmSync(neu, { recursive: true, force: true });
    }
  }

  /** testdaten-auffrischen: stimmiger Abzug von live → entschärfen → test */
  async function auffrischen({ nummer, auftrag }) {
    const live = join(P.daten, "live"), beginn = jetzt();
    const bericht = { art: "testdaten-auffrischen", ziel: "test", nummer, zeit: beginn, schluessel: "entfällt" };
    const abzug = join(P.umzug, "abzug-live"), neu = join(P.daten, "test.umzug-neu");
    try {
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
      const k = await baue({ quelle: { db: join(abzug, "db.sqlite"), raeume: join(abzug, "raeume.sqlite"), art: "instanz",
        dateien: () => dateienQuelle.map((x) => ({ key: x.key, groesse: Number(x.groesse), hochgeladen: x.hochgeladen, typ: x.typ, md5: x.md5, pfad: objektPfad(live, x.datei) })) },
      neu, ziel: "test", jetzt });
      const pr = await pruefeAufbau({ quelleDb: join(abzug, "db.sqlite"), neu, ziel: "test", erwarteteDateien: dateienQuelle.length - k.dateienEntfernt });
      const ab = new Set([...pr.abweichungen, ...pruefeRaeume({ quelle: join(abzug, "raeume.sqlite"), neu, ziel: "test" })]);
      if (k.dateienFehlend) ab.add("dateien_fehlen");
      Object.assign(bericht, await berichtTeile({ neu, quelleDb: join(abzug, "db.sqlite"), quelleRaeume: join(abzug, "raeume.sqlite"), dateienQuelle, vergleich: "vergleich-live.sqlite", pr }),
        { abweichungen: [...ab].sort() });
      if (ab.size) { bericht.ergebnis = "abweichung"; throw new UmzugFehler("pruefung"); }
      await tausch({ sys, P, instanz: "test", neu, jetzt, vorher: vorTausch("test", neu, auftrag.ersetzen === true) });
      bericht.ergebnis = "getauscht";
      merkeTestkopie();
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
      rmSync(abzug, { recursive: true, force: true });
      rmSync(neu, { recursive: true, force: true });
    }
  }

  function merkeTestkopie() {
    const x = leseBericht(); const t = jetzt();
    x.test = { importiert: t, verfall: t + VERFALL_MS };
    schreibeAtomar(berichtPfad, JSON.stringify(x) + "\n", 0o600);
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
      await tausch({ sys, P, instanz: "test", neu, jetzt, vorher: vorTausch("test", neu, true) });
      x.test = { importiert: t.importiert, geloescht: jetzt() };
      schreibeAtomar(berichtPfad, JSON.stringify(x) + "\n", 0o600);
      return "geloescht";
    } catch (e) {
      x.test = { ...t, versuch: jetzt(), klasse: e && e.klasse ? e.klasse : "fehler" };
      schreibeAtomar(berichtPfad, JSON.stringify(x) + "\n", 0o600);
      return x.test.klasse;
    } finally { rmSync(neu, { recursive: true, force: true }); }
  }

  const art = (lauf) => ({ felder: FELDER, fortsetzbar: true, lauf });
  return {
    arten: {
      "umzug-probe": art((k) => umzug({ ...k, art: "umzug-probe" })),
      "umzug-endgueltig": art((k) => umzug({ ...k, art: "umzug-endgueltig" })),
      "testdaten-auffrischen": { felder: FELDER, fortsetzbar: false, lauf: auffrischen },
    },
    verfall,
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
  return o;
}
