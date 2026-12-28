// umgezogen.js – Stilllegung des Altsystems beim Umzug auf unterricks.de (Paket 2.H1; docs/umbau/DREHBUCH.md auf dem Branch umbau).
// Ein einziger Schalter, die Variable UMZUG_EINGEFROREN = "ja" (wrangler.jsonc, vars), wirkt mit demselben Deploy an allen Stellen:
//   – /api/* antwortet mit 503 „umgezogen“ (worker/index.js), auch auf Lesen; nur der signierte Export /api/umzug/* arbeitet weiter und
//     meldet in „stand“ eingefroren: true (worker/umzug.js) – aus der 503 folgt so auch das Merkmal im Export,
//   – /mcp und /mcp/<Schlüssel> antworten mit einem Fehler samt neuer Adresse; der Pfad wird dafür nicht gelesen, nicht wiederholt, nicht protokolliert,
//   – die Live-Räume ändern ihren Speicher und die Datenbank nicht mehr, auch nicht über Wecker und offene Verbindungen (worker/live.js),
//   – das Aufräumen läuft nicht mehr (scheduled und die gelegentliche Runde bei normalen Anfragen).
// Gelöscht wird nichts. Zurück geht es, indem die Stufe zurückgenommen wird (git revert des Merges).
import { fail } from "./lib.js";

export const NEUE_ADRESSE = "https://unterricks.de";
/** Ein Satz für beide Zeiten: während des Umzugs (unterricks.de antwortet noch nicht mit Unterricks) und danach; ohne Du oder Sie */
export const UMGEZOGEN_TEXT = "Unterricks zieht auf " + NEUE_ADRESSE + " um. Hier lässt sich nichts mehr öffnen oder speichern – bitte dort weiterarbeiten. " +
  "Am Umzugstag kann es etwa eine Stunde dauern, bis die neue Adresse erreichbar ist.";
// so weit stellt ein Live-Raum einen fälligen Wecker, solange das System eingefroren ist
export const WECKER_SPAETER_MS = 15 * 60e3;

export const eingefroren = (env) => !!env && env.UMZUG_EINGEFROREN === "ja";

/** Bleibt nach dem Einfrieren erreichbar: nur der Export (ohne gültige Signatur antwortet er wie eine unbekannte Route) */
export const istExport = (path) => path.startsWith("/api/umzug/");

export const umgezogenApi = () => fail(503, "umgezogen", UMGEZOGEN_TEXT, { adresse: NEUE_ADRESSE });

/** Antwort für /mcp und /mcp/<Schlüssel>: ein JSON-RPC-Fehler – bekommt die Anfrage absichtlich nicht herein */
export const umgezogenMcp = () => new Response(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32001, message: "Unterricks ist auf " + NEUE_ADRESSE +
  " umgezogen. Diese Connector-Adresse gilt nicht mehr – die neue steht dort unter Einstellungen → Claude-Connector." } }),
{ status: 503, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" } });

/* ---------- Stufe „umgeleitet“ ----------
 * Variable UMZUG_UMLEITUNG (wrangler.jsonc, vars): „vorlaeufig“ (302 bzw. 307 – Browser merken sie sich nicht, der Rückweg bleibt offen) oder „dauerhaft“
 * (301 bzw. 308, erst nach bestandener Abnahme 2). Umgeleitet wird alles außer /api/* (bleibt bei 503 bzw. beim Export) und /mcp… (kein Schlüssel in eine
 * Umleitung). Damit der Worker auch die Adressen der Seite selbst beantwortet, steht in wrangler.jsonc „run_worker_first“: true. GitHub Pages kann nicht
 * umleiten und bekommt statt der Oberfläche eine kleine Seite (scripts/build.mjs, Schalter: dieselbe Variable). */
const UMLEITUNG = { vorlaeufig: [302, 307], dauerhaft: [301, 308] };

/** Umleitung auf dieselbe Stelle der neuen Adresse (Pfad und Abfrage-Teil) – oder null (Schalter aus) */
export function umleitung(request, env) {
  const art = env && Object.hasOwn(UMLEITUNG, String(env.UMZUG_UMLEITUNG)) ? UMLEITUNG[env.UMZUG_UMLEITUNG] : null;
  if (!art) return null;
  const u = new URL(request.url);
  // GET und HEAD: 302/301; andere Methoden behalten Methode und Inhalt (307/308)
  return new Response(null, { status: request.method === "GET" || request.method === "HEAD" ? art[0] : art[1],
    headers: { Location: NEUE_ADRESSE + u.pathname + u.search, "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff", ...(env.UMZUG_UMLEITUNG === "dauerhaft" ? {} : { "Cache-Control": "no-store" }) } });
}
/** Adressen, die wie /mcp/<Schlüssel> aussehen (auch mit Großbuchstaben, doppeltem Schrägstrich oder %-Schreibweise), werden nie umgeleitet */
export function istMcp(path) {
  const p = path.replace(/%([2-7][0-9a-f])/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));   // nur ASCII – eine unlesbare Schreibweise dahinter stört nicht
  return /^\/+mcp(\/|$)/i.test(p);
}
