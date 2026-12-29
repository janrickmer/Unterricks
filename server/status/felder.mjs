// felder.mjs – die feste Feldliste der Statusseite (Paket 1.H6, ZIELBILD 5). Die Statusseite ist öffentlich: Ihr Inhalt entsteht nur aus
// diesen Feldern, jeder Wert wird gegen seinen Typ geprüft (Hash, Zeitpunkt, Zahl, Wert aus fester Liste …) – was nicht passt, fällt weg.
// Freie Texte, Befehlsausgaben, Adressen mit Schlüsseln, IP-Adressen und Pfade können so nie auf die Seite gelangen (R12).
import { createHash } from "node:crypto";
import { DIENSTE } from "../system/pfade.mjs";

export const REPO_URL = "https://github.com/janrickmer/Unterricks";
const HASH = /^[0-9a-f]{40}$/;
const KLASSE = /^[a-z][a-z0-9_]{0,39}$/;                 // Fehlerklasse: ein kurzes Wort, nie ein Text
const KENNUNG = /^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/;  // Installationskennung
const FINGER = /^[0-9a-f]{4}( [0-9a-f]{4}){3}$/;
const B64KEY = /^[A-Za-z0-9+/]{43}=$/;                    // 32 Bytes Base64 (öffentlicher Schlüssel)
export const ZUSTAENDE = ["läuft", "zurückgerollt", "wartet", "gescheitert", "aus"];
export const EINRICHTUNG = ["läuft", "abgeschlossen", "gescheitert"];
export const AUFTRAG_ERGEBNIS = ["erledigt", "fehler", "verfallen", "abgelehnt", "läuft", "wartet"];
export const AUFTRAG_ARTEN = ["testdaten-loeschen", "wiederherstellung-proben", "lasttest", "umzug-probe", "umzug-endgueltig", "testdaten-auffrischen", "vordertuer"];
// Messwerte von Aufträgen und Prüfberichten: nur diese Namen, nur Zahlen
export const BERICHT_ZAHLEN = ["speicherMiB", "antwortMs", "fehler", "drucke", "verbindungen", "beendet", "dauerS", "geloescht", "anfragen", "abweichungen", "dateien", "zeilen"];
// Prüfbericht des Umzugs (1.H7): erste Zeile und Ergebnis
export const UMZUG_SCHLUESSEL = ["ja", "nein", "nicht feststellbar", "entfällt"];
export const UMZUG_ERGEBNIS = ["getauscht", "abweichung", "abgebrochen", "wartet", "abgelehnt"];
export const UMZUG_ARTEN = ["umzug-probe", "umzug-endgueltig", "testdaten-auffrischen"];
// Liegen gebliebene Ordner (3.H3, E45): nur diese Kurznamen, nie Pfade, Größen oder Fehlertexte
export const REST_ORDNER = ["abzug-live", "live-neu", "test-neu", "test-alt", "vergleich-live", "live-alt"];

// Typen → Prüfer (Wert oder undefined)
const T = {
  zeit: (v) => (Number.isSafeInteger(v) && v > 1.6e12 && v < 4.1e12 ? v : undefined),
  hash: (v) => (typeof v === "string" && HASH.test(v) ? v : undefined),
  zahl: (v) => (typeof v === "number" && Number.isFinite(v) && Math.abs(v) < 1e15 ? Math.round(v * 10) / 10 : undefined),
  prozent: (v) => (typeof v === "number" && v >= 0 && v <= 100 ? Math.round(v) : undefined),
  bool: (v) => (typeof v === "boolean" ? v : undefined),
  klasse: (v) => (typeof v === "string" && KLASSE.test(v) ? v : undefined),
  kennung: (v) => (typeof v === "string" && KENNUNG.test(v) ? v : undefined),
  finger: (v) => (typeof v === "string" && FINGER.test(v) ? v : undefined),
  schluessel: (v) => (typeof v === "string" && B64KEY.test(v) ? v : undefined),
  sha256: (v) => (typeof v === "string" && /^[0-9a-f]{64}$/.test(v) ? v : undefined),
  name: (v) => (["unterricks.de", "www.unterricks.de", "test.unterricks.de", "system.unterricks.de"].includes(v) ? v : undefined),
  nummer: (v) => (Number.isSafeInteger(v) && v > 0 && v < 1e6 ? v : undefined),
  liste: (werte) => (v) => (werte.includes(v) ? v : undefined),
  tabelle: (v) => (typeof v === "string" && /^[a-z][a-z0-9_]{0,40}$/.test(v) ? v : undefined),   // Name einer Tabelle des Schemas (kein Inhalt)
};
const fehlschritt = { nummer: T.nummer, klasse: T.klasse };
const instanz = { stand: T.hash, zeit: T.zeit, zustand: T.liste(ZUSTAENDE), fehlschritt };
const bericht = Object.fromEntries(BERICHT_ZAHLEN.map((k) => [k, T.zahl]));
const auftrag = { nummer: T.nummer, art: T.liste(AUFTRAG_ARTEN), ergebnis: T.liste(AUFTRAG_ERGEBNIS), zeit: T.zeit, klasse: T.klasse, bericht, naechster: T.zeit };
// Prüfbericht des Umzugs: nur Zählungen, Größen, Prüfsummen (HMAC mit einem Schlüssel des Servers), Dauer, Fehlerklassen – nie Inhalte
const umzugBericht = {
  art: T.liste(UMZUG_ARTEN), ziel: T.liste(["live", "test"]), nummer: T.nummer, zeit: T.zeit, schluessel: T.liste(UMZUG_SCHLUESSEL), eingefroren: T.bool,
  offen: { umfragen: T.zahl, sammlungen: T.zahl, plenum: T.zahl },
  tabellen: [[{ name: T.tabelle, alt: T.zahl, neu: T.zahl, pruefsumme: T.sha256 }], 80],
  dateien: { anzahl: T.zahl, bytes: T.zahl, pruefsumme: T.sha256 },
  raeume: { mitInhalt: T.zahl, uebersprungen: T.zahl }, alteAdressen: T.zahl, dauerS: T.zahl, anfragen: T.zahl, erwartet: T.zahl, nichtLesbar: T.zahl,
  geaendert: { zeilen: T.zahl, dateien: T.zahl },
  abweichungen: [T.klasse], fehler: T.klasse, ergebnis: T.liste(UMZUG_ERGEBNIS), weiter: T.zeit,
};

// die Feldliste – nur was hier steht, erscheint auf der Statusseite
export const FELDER = {
  erzeugt: T.zeit,
  installation: { kennung: T.kennung, eingerichtet: T.zeit, stand: T.hash, einrichtung: T.liste(EINRICHTUNG), fehlschritt },
  server: { gestartet: T.zeit },
  reste: { zeit: T.zeit, geprueft: T.bool, ordner: [T.liste(REST_ORDNER)] },   // eine leere Liste entfällt – „keine“ folgt aus „geprueft“
  dienste: { zeit: T.zeit, inaktiv: [T.liste(DIENSTE)], antwort: { live: T.bool, test: T.bool } },
  freigabe: {
    passwort: T.liste(["festgelegt", "fehlt"]), fehlversuche: T.zahl, freigegeben: T.hash,
    wartend: { stand: T.hash, systemebene: T.bool, auftraege: [{ nummer: T.nummer, art: T.liste(AUFTRAG_ARTEN) }] },
    verworfen: { stand: T.hash, klasse: T.klasse },
  },
  system: { stand: T.hash, zeit: T.zeit, fehlschritt },
  vordertuer: { offen: T.bool, zeit: T.zeit },   // zeigt unterricks.de auf „live“? (2.H1)
  instanzen: { live: instanz, test: instanz },
  sicherung: {
    letzte: { zeit: T.zeit, ok: T.bool, klasse: T.klasse },
    letzterDownload: T.zeit,
    probe: { zeit: T.zeit, ok: T.bool, klasse: T.klasse, zaehlungen: { objekte: T.zahl, bytes: T.zahl, tabellen: T.zahl, zeilen: T.zahl }, pruefsumme: T.sha256 },
  },
  platte: { prozent: T.prozent },
  zertifikate: [{ name: T.name, ablauf: T.zeit }],
  auftraege: { letzter: auftrag, liste: [auftrag] },
  umzug: {
    schluessel: [{ zweck: T.liste(["signatur", "verschluesselung"]), oeffentlich: T.schluessel, fingerabdruck: T.finger }],
    unlesbar: T.bool,   // Prüfbericht vorhanden, aber nicht lesbar (1.H8B)
    bericht: umzugBericht,
    test: { importiert: T.zeit, verfall: T.zeit, geloescht: T.zeit, versuch: T.zeit, klasse: T.klasse },
    endgueltig: { getauscht: T.zeit, begonnen: T.zeit, nummer: T.nummer },
    spiegel: { loeschen: T.zeit, geloescht: T.zeit, versuch: T.zeit, klasse: T.klasse },
    testBeiseite: { loeschen: T.zeit },
  },
};

/* Wert nach Schema bereinigen; leere Objekte entfallen. Listen: [Schema] (höchstens 20 Einträge) oder [[Schema], höchstens] */
function bereinige(schema, wert) {
  if (typeof schema === "function") return schema(wert);
  if (Array.isArray(schema)) {
    if (!Array.isArray(wert)) return undefined;
    const [s, max] = Array.isArray(schema[0]) ? [schema[0][0], schema[1]] : [schema[0], 20];
    const out = wert.slice(0, max).map((x) => bereinige(s, x)).filter((x) => x !== undefined);
    return out.length ? out : undefined;
  }
  if (!wert || typeof wert !== "object" || Array.isArray(wert)) return undefined;
  const out = {};
  for (const [k, s] of Object.entries(schema)) { const v = bereinige(s, wert[k]); if (v !== undefined) out[k] = v; }
  return Object.keys(out).length ? out : undefined;
}

/** Rohwerte → Inhalt der Statusseite (nur Felder der Liste, nur gültige Werte) */
export function erzeugeStatus(roh) { return bereinige(FELDER, roh) || {}; }

/** Zählungen eines Prüfberichts auf veröffentlichbare Summen eindampfen (keine Tabellennamen, keine Werte einzelner Dateien) */
export function summen(zaehlungen) {
  if (!zaehlungen) return undefined;
  let tabellen = 0, zeilen = 0;
  for (const [k, v] of Object.entries(zaehlungen)) if (k !== "objekte" && k !== "bytes") { tabellen++; zeilen += Number(v) || 0; }
  return { objekte: Number(zaehlungen.objekte) || 0, bytes: Number(zaehlungen.bytes) || 0, tabellen, zeilen };
}

/* ---------- HTML ---------- */
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const zeit = (ms) => (ms ? new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Berlin" }).format(new Date(ms)) + " Uhr" : "–");
const kurz = (h) => (h ? h.slice(0, 12) : "–");
const zeile = (k, v) => "<tr><th scope=\"row\">" + esc(k) + "</th><td>" + v + "</td></tr>";
const fs = (f) => (f ? "Schritt " + esc(f.nummer ?? "?") + " (" + esc(f.klasse || "unbekannt") + ")" : "–");
const zahl = (n) => String(Math.round(Number(n) || 0));   // ohne Tausenderpunkte (sähen sonst wie Adressen aus)

/* Zeile „Liegen gebliebene Ordner“ (3.H3) – in der Tabelle „Server“, damit sie auch bei unlesbarem Prüfbericht des Umzugs erscheint */
function resteText(r) {
  if (!r || r.geprueft === undefined) return "–";
  if (!r.geprueft) return "<strong>nicht geprüft</strong>";
  const o = r.ordner || [];
  if (!o.length) return "keine (geprüft " + zeit(r.zeit) + ")";
  return "<strong>" + o.length + (o.length === 1 ? " ließ" : " ließen") + " sich nicht löschen:</strong> " + o.map(esc).join(", ") + " – wird weiter versucht";
}

/** Status → vollständige HTML-Seite (ohne Skripte, ohne fremde Quellen) */
export function statusHtml(s) {
  const i = s.installation || {}, f = s.freigabe || {}, sy = s.system || {}, si = s.sicherung || {};
  const teile = [];
  teile.push("<h2>Server</h2><table>" + zeile("Installationskennung", esc(i.kennung || "–")) + zeile("Eingerichtet", zeit(i.eingerichtet)) +
    zeile("Eingerichtet mit Stand", "<code>" + esc(kurz(i.stand)) + "</code>") + zeile("Einrichtung", esc(i.einrichtung || "–")) +
    zeile("Zuletzt gestartet", zeit(s.server?.gestartet)) +
    zeile("Dienste", s.dienste ? (s.dienste.inaktiv ? "<strong>nicht aktiv:</strong> " + s.dienste.inaktiv.map(esc).join(", ") : "alle " + DIENSTE.length + " aktiv") +
      " (geprüft " + zeit(s.dienste.zeit) + ")" : "–") +
    (i.fehlschritt ? zeile("Einrichtung gescheitert an", fs(i.fehlschritt)) : "") +
    zeile("Belegung der Platte", s.platte ? esc(s.platte.prozent) + " %" + (s.platte.prozent >= 80 ? " – <strong>Achtung: über 80 %</strong>" : "") : "–") +
    zeile("Liegen gebliebene Ordner", resteText(s.reste)) + "</table>");
  teile.push("<h2>Freigabe</h2><table>" + zeile("Freigabe-Passwort", f.passwort === "festgelegt" ? "festgelegt" : "<strong>noch nicht festgelegt</strong> – bis dahin wird nichts Neues übernommen") +
    zeile("Fehlversuche (letzte Stunde)", esc(f.fehlversuche ?? 0)) + zeile("Zuletzt freigegeben", "<code>" + esc(kurz(f.freigegeben)) + "</code>") +
    zeile("Wartet auf Freigabe", f.wartend ? "<code>" + esc(kurz(f.wartend.stand)) + "</code> · Systemebene: " + (f.wartend.systemebene ? "ja" : "nein") +
      (f.wartend.auftraege ? " · Aufträge: " + f.wartend.auftraege.map((a) => esc(a.art) + " Nr. " + esc(a.nummer)).join(", ") : "") : "nichts") +
    (f.verworfen ? zeile("Nicht freigebbar", "<code>" + esc(kurz(f.verworfen.stand)) + "</code> – " +
      (f.verworfen.klasse === "kein_nachfahre" ? "baut nicht auf dem freigegebenen Stand auf" : esc(f.verworfen.klasse || "unbekannt"))) : "") +
    zeile("Systemebene", "<code>" + esc(kurz(sy.stand)) + "</code>, seit " + zeit(sy.zeit) + (sy.fehlschritt ? " · gescheitert an " + fs(sy.fehlschritt) : "")) +
    zeile("Vordertür (unterricks.de)", !s.vordertuer ? "<strong>kein Eintrag für unterricks.de</strong>" : s.vordertuer.offen ? "zeigt die Instanz „live“" + (s.vordertuer.zeit ? ", seit " + zeit(s.vordertuer.zeit) : "") :
      "leitet vorläufig auf die alte Adresse um" + (s.vordertuer.zeit ? ", seit " + zeit(s.vordertuer.zeit) : "")) + "</table>");
  const antwortet = (n) => { const a = s.dienste?.antwort?.[n]; return a === true ? "ja" : a === false ? "<strong>nein</strong>" : "–"; };
  const inst = (n, x) => "<h2>Instanz „" + n + "“</h2><table>" + (x ? zeile("Zustand", esc(x.zustand || "–")) + zeile("Antwortet gerade", antwortet(n)) + zeile("Stand", "<code>" + esc(kurz(x.stand)) + "</code>") +
    zeile("Seit", zeit(x.zeit)) + (x.fehlschritt ? zeile("Zuletzt gescheitert an", fs(x.fehlschritt)) : "") : zeile("Zustand", "noch nicht ausgerollt")) + "</table>";
  teile.push(inst("live", s.instanzen?.live), inst("test", s.instanzen?.test));
  const pr = si.probe;
  teile.push("<h2>Sicherung</h2><table>" + zeile("Letzte Sicherung", si.letzte ? zeit(si.letzte.zeit) + (si.letzte.ok ? " – gelungen" : " – <strong>gescheitert</strong> (" + esc(si.letzte.klasse || "unbekannt") + ")") : "noch keine") +
    zeile("Zuletzt heruntergeladen", zeit(si.letzterDownload)) +
    zeile("Letzte Probe-Wiederherstellung", pr ? zeit(pr.zeit) + (pr.ok ? " – bestanden" : " – <strong>gescheitert</strong> (" + esc(pr.klasse || "unbekannt") + ")") +
      (pr.zaehlungen ? " · " + zahl(pr.zaehlungen.tabellen || 0) + " Tabellen, " + zahl(pr.zaehlungen.zeilen || 0) + " Zeilen, " + zahl(pr.zaehlungen.objekte || 0) + " Dateien" : "") +
      (pr.pruefsumme ? " · Prüfsumme <code>" + esc(pr.pruefsumme.slice(0, 16)) + "…</code>" : "") : "noch keine") + "</table>");
  teile.push("<h2>Zertifikate</h2><table>" + (s.zertifikate || []).map((z) => zeile(z.name, z.ablauf ? "gültig bis " + zeit(z.ablauf) : "noch keines")).join("") + "</table>");
  const a = s.auftraege?.liste || [];
  teile.push("<h2>Aufträge</h2>" + (a.length ? "<table><tr><th scope=\"col\">Nr.</th><th scope=\"col\">Art</th><th scope=\"col\">Ergebnis</th><th scope=\"col\">Zeitpunkt</th><th scope=\"col\">Messwerte</th></tr>" +
    a.map((x) => "<tr><td>" + esc(x.nummer) + "</td><td>" + esc(x.art || "unbekannt") + "</td><td>" + esc(x.ergebnis || "–") + (x.klasse ? " (" + esc(x.klasse) + ")" : "") + "</td><td>" + zeit(x.zeit) +
      "</td><td>" + (x.bericht ? Object.entries(x.bericht).map(([k, v]) => esc(k) + ": " + esc(v)).join(", ") : "–") + "</td></tr>").join("") + "</table>" : "<p>Noch keine Aufträge.</p>"));
  teile.push(umzugHtml(s.umzug));
  teile.push("<h2>Umzugs-Schlüssel (öffentlich)</h2>" + ((s.umzug?.schluessel || []).length ? "<table>" + s.umzug.schluessel.map((k) => zeile(k.zweck === "signatur" ? "Signatur" : "Verschlüsselung",
    "Fingerabdruck <code>" + esc(k.fingerabdruck) + "</code><br><code class=\"lang\">" + esc(k.oeffentlich) + "</code>")).join("") + "</table>" : "<p>–</p>"));
  return "<!DOCTYPE html>\n<html lang=\"de\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">" +
    "<meta name=\"robots\" content=\"noindex\"><title>Unterricks – Status des Servers</title><style>" + STIL + "</style></head><body><main>" +
    "<h1>Status des Servers</h1><p>Stand dieser Seite: " + zeit(s.erzeugt) + ". Die Seite erneuert sich etwa alle zwei Minuten; maschinenlesbar unter <a href=\"status.json\">status.json</a>.</p>" +
    teile.join("\n") + "</main></body></html>\n";
}

/** Abschnitt „Umzug – Prüfbericht“: zuerst die Zeile zu den Schlüsseln, dann offene Runden, dann die Zählungen (1.H7, Teil C) */
function umzugHtml(u) {
  // „Noch kein Umzug gelaufen.“ stimmt nur ohne Datei; ist sie da, aber nicht lesbar, lehnt der Server jeden Umzug ab – das soll hier stehen
  if (u?.unlesbar) return "<h2>Umzug – Prüfbericht</h2><p><strong>Prüfbericht nicht lesbar.</strong> Die Datei ist vorhanden, lässt sich aber nicht lesen. Ob ein Umzug gelaufen ist und " +
    "welche Löschfristen gelten, zeigt diese Seite deshalb nicht. Bis das geklärt ist, lehnt der Server jeden Umzug und das Auffrischen der Testdaten ab (bericht_unlesbar).</p>";
  const b = u?.bericht, t = u?.test, e = u?.endgueltig, sp = u?.spiegel, tb = u?.testBeiseite;
  if (!b && !t && !e && !sp && !tb) return "<h2>Umzug – Prüfbericht</h2><p>Noch kein Umzug gelaufen.</p>";
  const teile = [];
  if (b) {
    const artName = { "umzug-probe": "Probe-Umzug (Ziel „test“, entschärft)", "umzug-endgueltig": "Endgültiger Umzug (Ziel „live“)", "testdaten-auffrischen": "Testdaten auffrischen („live“ → „test“, entschärft)" }[b.art] || "–";
    const ergebnis = { getauscht: (b.abweichungen || []).length ? "<strong>mit Abweichungen</strong> (Änderungen im laufenden Altsystem) – Daten übernommen" : "ohne Abweichung – Daten übernommen", abweichung: "<strong>Abweichung – nichts übernommen</strong>", abgebrochen: "<strong>abgebrochen – nichts übernommen</strong>",
      wartet: "wartet – setzt " + (b.weiter ? "ab " + zeit(b.weiter) : "beim nächsten Lauf") + " fort", abgelehnt: "<strong>abgelehnt – nichts übernommen</strong>" }[b.ergebnis] || "–";
    const o = b.offen || {}, d = b.dateien || {}, g = b.geaendert;
    teile.push("<table>" + zeile("Schlüssel im Altsystem gehören zu diesem Server", b.schluessel ? (b.schluessel === "ja" ? "ja" : "<strong>" + esc(b.schluessel) + "</strong>") : "–") +
      zeile("Noch offen im Altsystem", zahl(o.umfragen) + " Umfragen, " + zahl(o.sammlungen) + " Sammlungen, " + zahl(o.plenum) + " Plenumsrunden") +
      zeile("Lauf", artName + " · Auftrag Nr. " + esc(b.nummer ?? "–") + " · " + zeit(b.zeit)) + zeile("Ergebnis", ergebnis + (b.fehler ? " (" + esc(b.fehler) + ")" : "")) +
      (b.abweichungen ? zeile("Abweichungen", b.abweichungen.map(esc).join(", ")) : "") +
      (b.eingefroren !== undefined ? zeile("Altsystem eingefroren", b.eingefroren ? "ja" : "nein") : "") +
      zeile("Dateien", zahl(d.anzahl) + " Dateien, " + zahl(d.bytes) + " Bytes" + (d.pruefsumme ? " · Prüfsumme <code>" + esc(d.pruefsumme.slice(0, 16)) + "…</code>" : "")) +
      zeile("Live-Räume mit Inhalt", zahl(b.raeume?.mitInhalt) + (b.raeume?.uebersprungen ? " (" + zahl(b.raeume.uebersprungen) + " unveränderte Räume aus einem früheren Probe-Lauf übernommen)" : "")) + zeile("Vorkommen der alten Adressen", zahl(b.alteAdressen)) +
      (b.nichtLesbar ? zeile("Nicht lesbare versiegelte Werte", zahl(b.nichtLesbar)) : "") +
      zeile("Dauer und Anfragen", zahl(b.dauerS) + " s · " + zahl(b.anfragen) + " Anfragen" + (b.erwartet ? " (erwartet für einen vollständigen Lauf: " + zahl(b.erwartet) + ")" : "")) +
      zeile("Seit dem letzten Lauf geändert", g ? zahl(g.zeilen) + " Zeilen, " + zahl(g.dateien) + " Dateien" : "– (erster Lauf)") + "</table>");
    if (b.tabellen) teile.push("<table><tr><th scope=\"col\">Tabelle</th><th scope=\"col\">Zeilen alt</th><th scope=\"col\">Zeilen neu</th><th scope=\"col\">Prüfsumme</th></tr>" +
      b.tabellen.map((x) => "<tr><td>" + esc(x.name) + "</td><td>" + zahl(x.alt) + "</td><td>" + zahl(x.neu) + "</td><td>" + (x.pruefsumme ? "<code>" + esc(x.pruefsumme.slice(0, 16)) + "…</code>" : "–") + "</td></tr>").join("") + "</table>");
  }
  const rest = [];
  if (t) rest.push(zeile("Entschärfte Kopie auf „test“", (t.geloescht ? "gelöscht am " + zeit(t.geloescht) + " (verfallen oder „Testdaten löschen“)" : t.verfall ? (t.importiert ? "importiert " + zeit(t.importiert) + ", " : "") +
    "wird gelöscht am " + zeit(t.verfall) : "–") + (t.versuch ? " · <strong>Löschen gescheitert am " + zeit(t.versuch) + (t.klasse ? " (" + esc(t.klasse) + ")" : "") + "</strong> – neuer Versuch nach einer Stunde" : "")));
  if (tb && tb.loeschen) rest.push(zeile("Bisheriger Stand von „test“ (beiseite, nur für root)", "wird spätestens am " + zeit(tb.loeschen) + " gelöscht"));
  if (e) rest.push(zeile("Endgültiger Umzug", (e.getauscht ? "getauscht am " + zeit(e.getauscht) : "<strong>begonnen am " + zeit(e.begonnen) + ", nicht abgeschlossen</strong> (Lauf mitten im Tausch abgebrochen)") +
    (e.nummer ? " (Auftrag Nr. " + esc(e.nummer) + ")" : "") + " – ein weiterer wird abgelehnt"));
  if (sp) rest.push(zeile("Spiegel des Altsystems (nur für root)", (sp.geloescht ? "gelöscht am " + zeit(sp.geloescht) : sp.loeschen ? "wird gelöscht am " + zeit(sp.loeschen) : "–") +
    (sp.versuch && !sp.geloescht ? " · <strong>Löschen gescheitert am " + zeit(sp.versuch) + (sp.klasse ? " (" + esc(sp.klasse) + ")" : "") + "</strong> – neuer Versuch im nächsten Durchgang" : "")));
  if (rest.length) teile.push("<table>" + rest.join("") + "</table>");
  return "<h2>Umzug – Prüfbericht</h2>" + teile.join("");
}

const STIL = ":root{color-scheme:light dark;--t:#1d1d1f;--h:#fff;--r:#c8c8cc;--a:#0b57d0}@media (prefers-color-scheme:dark){:root{--t:#f2f2f4;--h:#17181a;--r:#44464c;--a:#8ab4f8}}" +
  "body{margin:0;background:var(--h);color:var(--t);font:16px/1.5 system-ui,sans-serif}main{max-width:52rem;margin:0 auto;padding:1rem}" +
  "table{border-collapse:collapse;width:100%;margin:.5rem 0 1.5rem}th,td{text-align:left;vertical-align:top;padding:.4rem .5rem;border-bottom:1px solid var(--r)}" +
  "th{width:16rem;font-weight:600}a{color:var(--a)}a:focus-visible{outline:3px solid var(--a);outline-offset:2px}code{font-size:.95em}.lang{word-break:break-all}";

/** Prüft eine Ausgabe auf Dinge, die nie auf die Statusseite gehören (für Tests und als letzte Sperre vor dem Schreiben) → Liste von Funden */
export function verboteneFunde(text) {
  const t = String(text), funde = [];
  if (/\/mcp\/[A-Za-z0-9_-]{6,}/.test(t)) funde.push("Adresse mit Konnektor-Schlüssel");
  if (/[?&](t|sig|token|key|ticket)=/i.test(t)) funde.push("Adresse mit Schlüssel");
  if (/\b(?:\d{1,3}\.){3}\d{1,3}\b/.test(t)) funde.push("IPv4-Adresse");
  if (/\b[0-9a-f]{1,4}(:[0-9a-f]{0,4}){3,7}\b/i.test(t.replace(/\d{1,2}:\d{2}/g, ""))) funde.push("IPv6-Adresse");
  if (/\/(etc|var|srv|opt|home|root|run|tmp)\//.test(t)) funde.push("Pfad");
  if (/SETTINGS_SECRET|SETUP_CODE|UKS1-|BEGIN (PRIVATE|OPENSSH)/.test(t)) funde.push("Geheimnis");
  return funde;
}
export const pruefsummeText = (t) => createHash("sha256").update(t).digest("hex");
