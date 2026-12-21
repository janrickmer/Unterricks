// auftraege.mjs – Aufträge an die Systemebene (Paket 1.H6, ZIELBILD 5). Ein Auftrag ist eine Datei server/auftraege/<nummer>-<art>.json im
// freigegebenen Stand von `live`:
//   { "nummer": 3, "art": "lasttest", "installation": "abcd-efgh-jkmn", "ablauf": "2027-01-10" }
// Arten nur aus der festen Liste ARTEN (freie Befehle gibt es nicht), jede Nummer genau einmal. Eine Art kann wenige feste Zusatzfelder haben
// (felder: Name → Prüfer; etwa „avv“ und „ersetzen“ beim Umzug, 1.H7). Eine fortsetzbare Art (fortsetzbar: true) darf mit „wartet“ enden
// (Fehler mit Zeitpunkt „weiter“, etwa an der Tagesgrenze von Cloudflare) – dann läuft dieselbe Nummer ab diesem Zeitpunkt beim nächsten Lauf
// des Zeitgebers weiter (die Datei wird dabei neu geprüft); nur sie ist die Ausnahme von „genau einmal“. Gilt die Installationskennung nicht für diesen
// Server oder ist das Ablaufdatum (deutsche Ortszeit, einschließlich) vorbei, wird der Auftrag übergangen und als „verfallen“ gemeldet (R24) –
// so führt ein neu aufgesetzter Server alte Auftragsdateien nie aus. Das Ergebnis (ohne Inhalte, nur Zahlen) steht auf der Statusseite.
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

export const DATEI_RE = /^(\d{1,6})-([a-z][a-z-]{1,40})\.json$/;
export const MAX_GROESSE = 4096;

/** Ortsdatum JJJJ-MM-TT in Europe/Berlin */
export const ortsdatum = (ms) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));

/**
 * Eine Auftragsdatei prüfen → {nummer, art, ergebnis: "ausfuehren" | "abgelehnt" | "verfallen", klasse, auftrag (der Inhalt, nur bei "ausfuehren")}
 * arten: Objekt der bekannten Arten; kennung: Installationskennung dieses Servers.
 */
export function pruefeAuftrag(dateiname, text, { arten, kennung, jetzt = Date.now() }) {
  const m = DATEI_RE.exec(dateiname);
  if (!m) return { nummer: null, art: null, ergebnis: "abgelehnt", klasse: "dateiname" };
  const nummer = Number(m[1]), art = m[2];
  if (!Number.isSafeInteger(nummer) || nummer < 1) return { nummer: null, art: null, ergebnis: "abgelehnt", klasse: "dateiname" };
  const nein = (klasse, ergebnis = "abgelehnt") => ({ nummer, art: Object.hasOwn(arten, art) ? art : null, ergebnis, klasse });
  if (!Object.hasOwn(arten, art)) return nein("unbekannte_art");
  if (typeof text !== "string" || text.length > MAX_GROESSE) return nein("zu_gross");
  let a;
  try { a = JSON.parse(text); } catch { return nein("kein_json"); }
  if (!a || typeof a !== "object" || Array.isArray(a)) return nein("kein_objekt");
  const felder = arten[art].felder || {};
  const erlaubt = new Set(["nummer", "art", "installation", "ablauf", "hinweis", ...Object.keys(felder)]);
  if (Object.keys(a).some((k) => !erlaubt.has(k))) return nein("unbekanntes_feld");
  if (a.nummer !== nummer || a.art !== art) return nein("passt_nicht_zum_namen");
  if (a.hinweis !== undefined && (typeof a.hinweis !== "string" || a.hinweis.length > 200)) return nein("hinweis");
  if (typeof a.installation !== "string" || !/^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/.test(a.installation)) return nein("installation");
  if (typeof a.ablauf !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(a.ablauf) || Number.isNaN(Date.parse(a.ablauf + "T00:00:00Z"))) return nein("ablauf");
  if (a.installation !== kennung) return nein("andere_installation", "verfallen");
  if (a.ablauf < ortsdatum(jetzt)) return nein("abgelaufen", "verfallen");
  for (const [k, pruefe] of Object.entries(felder)) { const klasse = pruefe(a[k], { jetzt }); if (klasse) return nein(klasse); }
  return { nummer, art, ergebnis: "ausfuehren", klasse: null, auftrag: a };
}

/** Alle Auftragsdateien eines Stands → [{datei, text}] (nur reguläre Dateien, kleine) */
export function leseAuftraege(ordner) {
  if (!existsSync(ordner)) return [];
  return readdirSync(ordner, { withFileTypes: true }).filter((e) => e.isFile() && e.name.endsWith(".json"))
    .map((e) => { let text = null; try { text = readFileSync(join(ordner, e.name), "utf8"); } catch {} return { datei: e.name, text }; })
    .sort((a, b) => (Number(DATEI_RE.exec(a.datei)?.[1]) || 0) - (Number(DATEI_RE.exec(b.datei)?.[1]) || 0));
}

/** Liste der noch nicht erledigten Aufträge eines Stands (für die Freigabe-Seite: „enthaltene Aufträge“) → [{nummer, art}] */
export function offeneAuftraege(ordner, erledigt, arten) {
  return leseAuftraege(ordner).map((x) => { const m = DATEI_RE.exec(x.datei); return m ? { nummer: Number(m[1]), art: Object.hasOwn(arten, m[2]) ? m[2] : null } : null; })
    .filter((x) => x && !Object.hasOwn(erledigt, String(x.nummer)));
}

export const MAX_ABBRUECHE = 3;   // so oft darf ein fortsetzbarer Auftrag durch einen Absturz des Laufs unterbrochen werden, dann gilt er als gescheitert

/**
 * Neue Aufträge des freigegebenen Stands ausführen. zustand: {erledigt: {nummer: {art, ergebnis, zeit, klasse, bericht, naechster}}} (wird verändert);
 * speichern(zustand) nach jedem Schritt – ein Auftrag läuft so auch nach einem Absturz nie zweimal (er steht vorher als „läuft“ drin und gilt
 * danach als „fehler“; ein fortsetzbarer wartet bis zu MAX_ABBRUECHE Mal und setzt fort). arten: {art: {lauf: async (kontext) → bericht,
 * felder?, fortsetzbar?}}. → Liste der bearbeiteten Nummern
 */
export async function fuehreAus({ ordner, zustand, speichern, arten, kennung, kontext = {}, jetzt = () => Date.now(), log = () => {} }) {
  zustand.erledigt ||= {};
  const fortsetzbar = (art) => !!(art && Object.hasOwn(arten, art) && arten[art].fortsetzbar);
  const KLASSE = /^[a-z][a-z0-9_]{0,39}$/;
  // ein beim Absturz laufender Auftrag gilt als gescheitert – nie ein zweiter Versuch; ein fortsetzbarer setzt fort (höchstens MAX_ABBRUECHE Mal)
  for (const [n, x] of Object.entries(zustand.erledigt)) {
    if (x.ergebnis !== "läuft") continue;
    const ab = (x.abbrueche || 0) + 1;
    zustand.erledigt[n] = fortsetzbar(x.art) && ab <= MAX_ABBRUECHE ? { ...x, ergebnis: "wartet", klasse: "abgebrochen", abbrueche: ab, naechster: jetzt() }
      : { ...x, ergebnis: "fehler", klasse: "abgebrochen", naechster: undefined };
    speichern(zustand);
  }
  const bearbeitet = [], gesehen = new Set();
  for (const { datei, text } of leseAuftraege(ordner)) {
    const p = pruefeAuftrag(datei, text, { arten, kennung, jetzt: jetzt() });
    const schluessel = p.nummer === null ? null : String(p.nummer);
    if (schluessel === null) { log("Auftrag mit ungültigem Dateinamen übergangen"); continue; }
    const vorher = Object.hasOwn(zustand.erledigt, schluessel) ? zustand.erledigt[schluessel] : null;
    if (vorher) {
      // jede Nummer genau einmal – auch eine zweite Datei mit derselben Nummer nicht; Ausnahme: ein wartender fortsetzbarer Auftrag derselben Art
      if (gesehen.has(schluessel) || vorher.ergebnis !== "wartet" || vorher.art !== p.art || !fortsetzbar(p.art)) continue;
      gesehen.add(schluessel);
      if (Number.isSafeInteger(vorher.naechster) && vorher.naechster > jetzt()) continue;
    }
    gesehen.add(schluessel);
    bearbeitet.push(p.nummer);
    if (p.ergebnis !== "ausfuehren") {
      zustand.erledigt[schluessel] = { art: p.art, ergebnis: p.ergebnis, klasse: p.klasse, zeit: jetzt() };
      speichern(zustand);
      continue;
    }
    const abbrueche = vorher?.abbrueche || undefined;
    zustand.erledigt[schluessel] = { art: p.art, ergebnis: "läuft", zeit: jetzt(), abbrueche, beginn: vorher?.beginn || jetzt() };
    speichern(zustand);
    try {
      const bericht = await arten[p.art].lauf({ ...kontext, nummer: p.nummer, auftrag: p.auftrag });
      zustand.erledigt[schluessel] = { art: p.art, ergebnis: "erledigt", zeit: jetzt(), bericht: bericht || undefined };
    } catch (e) {
      const klasse = e && KLASSE.test(e.klasse || "") ? e.klasse : "fehler", bericht = e && e.bericht ? e.bericht : undefined;
      if (e && Number.isSafeInteger(e.weiter) && fortsetzbar(p.art)) {
        zustand.erledigt[schluessel] = { art: p.art, ergebnis: "wartet", zeit: jetzt(), klasse, bericht, naechster: e.weiter, abbrueche, beginn: zustand.erledigt[schluessel].beginn };
      } else {
        zustand.erledigt[schluessel] = { art: p.art, ergebnis: e && e.ergebnis === "abgelehnt" ? "abgelehnt" : "fehler", zeit: jetzt(), klasse, bericht };
      }
    }
    speichern(zustand);
  }
  // ein wartender Auftrag, dessen Datei nicht mehr im freigegebenen Stand steht, wird nicht fortgesetzt
  for (const [n, x] of Object.entries(zustand.erledigt)) {
    if (x.ergebnis === "wartet" && !gesehen.has(n)) { zustand.erledigt[n] = { art: x.art, ergebnis: "verfallen", klasse: "zurueckgezogen", zeit: jetzt(), bericht: x.bericht }; speichern(zustand); }
  }
  return bearbeitet;
}
