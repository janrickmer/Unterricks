// vordertuer.mjs – wohin unterricks.de zeigt (Paket 2.H1): vor dem Umschalten vorläufig auf die alte Adresse, danach auf die Instanz „live“.
// Der Auftrag „vordertuer“ (server/auftraege/arten.mjs) merkt die Richtung in zustand/vordertuer.json; jeder, der das Caddyfile erzeugt – der
// Zeitgeber „Ausrollen“ in jedem Durchgang und die Einrichtung bei jeder neuen Systemebene –, liest sie hier. Sonst stünde unterricks.de nach
// dem nächsten Durchgang wieder auf der alten Adresse.
import { existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { NAMEN } from "./pfade.mjs";
import { leseUmzugsbericht, schreibeAtomar } from "../status/schreiben.mjs";
import { caddyfile, aktiveNamen, namenAus, MERKZEILE } from "./caddy.mjs";

export const RICHTUNGEN = ["hin", "zurueck"];
export const DATEI = "vordertuer.json";   // unter P.zustand

/** Gespeicherte Richtung → {richtung, zeit, nummer} | null (nie geschaltet) | undefined (Datei da, aber nicht lesbar) */
export function leseVordertuer(P) {
  let v;
  try { v = JSON.parse(readFileSync(join(P.zustand, DATEI), "utf8")); } catch (e) { return e && e.code === "ENOENT" ? null : undefined; }
  return v && typeof v === "object" && RICHTUNGEN.includes(v.richtung) ? v : undefined;
}

/** Zeigt unterricks.de auf die Instanz „live“? Ist die Datei nicht lesbar, bleibt es, wie es das vorhandene Caddyfile sagt – nie umschalten aus Versehen. */
export function vordertuerOffen(P) {
  const v = leseVordertuer(P);
  if (v !== undefined) return !!v && v.richtung === "hin";
  try { return readFileSync(P.caddyfile, "utf8").includes(MERKZEILE); } catch { return false; }
}

/**
 * Hat die Instanz „live“ die Daten des endgültigen Umzugs? Nur dann darf „hin“ schalten – sonst zeigte unterricks.de eine leere Instanz. Getauscht wird nur
 * ohne Abweichung; ein Tausch gilt als belegt, wenn eines davon zutrifft (Drehbuch, Schritt 6 – auch ohne lesbaren Vermerk):
 *   – ein Auftrag „umzug-endgueltig“ steht auf „erledigt“ (auch bei unlesbarem Prüfbericht),
 *   – der Prüfbericht trägt den Vermerk „getauscht am …“,
 *   – der Prüfbericht des endgültigen Umzugs endet mit „getauscht“, nur der Vermerk fehlt („begonnen am …“).
 * Dazu der Ernstfall: Auf einem neu aufgesetzten Server gibt es keinen Umzug mehr; dort belegt die eingespielte Sicherung, dass „live“ Daten hat.
 */
export function umzugBelegt(P) {
  const leseJson = (name) => { try { return JSON.parse(readFileSync(join(P.zustand, name), "utf8")); } catch { return null; } };
  const az = leseJson("auftraege.json"), aus = leseJson("ausrollen.json");
  if (aus && aus.ernstfall && aus.ernstfall.ergebnis === "erledigt") return true;
  if (Object.values((az && az.erledigt) || {}).some((x) => x && x.art === "umzug-endgueltig" && x.ergebnis === "erledigt")) return true;
  const b = leseUmzugsbericht(join(P.zustand, "umzug-bericht.json")).wert || {};
  if (b.endgueltig && Number.isSafeInteger(b.endgueltig.getauscht)) return true;
  return !!b.bericht && b.bericht.art === "umzug-endgueltig" && b.bericht.ergebnis === "getauscht";
}

/** Caddyfile neu erzeugen; nur bei einer Änderung schreiben und Caddy neu starten (die Verwaltungsschnittstelle ist aus) → geändert? */
export async function caddyAktualisieren({ sys, P, namen = aktiveNamen }) {
  const alt = existsSync(P.caddyfile) ? readFileSync(P.caddyfile, "utf8") : null;
  const text = caddyfile({ namen: await namen({ bisher: namenAus(alt) }), P, vordertuer: vordertuerOffen(P) });
  if (alt === text) return false;
  schreibeAtomar(P.caddyfile, text, 0o644);
  sys.systemctl("restart", "unterricks-caddy.service");
  return true;
}

/**
 * Umschalten: Richtung merken, Caddyfile erzeugen und Caddy neu starten. Namen mit Block behalten ihn dabei in jedem Fall: Ob einer wegfällt, entscheidet erst
 * der nächste Durchgang, nicht der Augenblick des Umschaltens. Läuft Caddy danach nicht oder fehlt unterricks.de im Caddyfile, kommt beides zurück.
 * → true | "caddy" | "name" (gescheitert, voriger Zustand wiederhergestellt)
 */
export async function schalteVordertuer({ P, sys, richtung, nummer, jetzt = Date.now, namen = aktiveNamen }) {
  const datei = join(P.zustand, DATEI), lies = (p) => (existsSync(p) ? readFileSync(p, "utf8") : null);
  const altZustand = lies(datei), altCaddy = lies(P.caddyfile);
  const laeuft = () => sys.systemctl("is-active", "--quiet", "unterricks-caddy.service") === 0;
  schreibeAtomar(datei, JSON.stringify({ richtung, zeit: jetzt(), nummer }) + "\n", 0o600, { sync: true });
  let klasse = "caddy";
  try {
    await caddyAktualisieren({ sys, P, namen: async (o) => new Set([...o.bisher, ...await namen(o)]) });
    if (!namenAus(lies(P.caddyfile)).has(NAMEN.live)) klasse = "name";
    else if (laeuft()) return true;
  } catch {}
  // Jeder Schritt für sich: Scheitert einer (etwa eine volle Platte), laufen die anderen trotzdem
  const versuche = (fn) => { try { fn(); } catch {} };
  versuche(() => (altZustand === null ? rmSync(datei, { force: true }) : schreibeAtomar(datei, altZustand, 0o600, { sync: true })));
  versuche(() => { if (altCaddy !== null) schreibeAtomar(P.caddyfile, altCaddy, 0o644); });
  versuche(() => sys.systemctl("restart", "unterricks-caddy.service"));
  return klasse;
}
