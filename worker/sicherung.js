// sicherung.js – Abschnitt „Sicherung“ der Lehrkraft (Paket 1.H6, Auftrag 10; ZIELBILD 8 und 11): Zustand, Wiederherstellungsschlüssel und Download.
// Die eigentliche Arbeit macht die Laufzeit des eigenen Servers: Sie reicht env.SICHERUNG herein (server/sicherung/instanz.mjs; der Worker importiert
// nichts aus server/). Fehlt env.SICHERUNG (Cloudflare, wrangler, gewöhnliche Tests), antworten alle Routen wie eine unbekannte Route (404).
//   env.SICHERUNG.instanz            "live" | "test" (test = Übungssicherung: eigener Schlüssel, nur auf Knopfdruck)
//   env.SICHERUNG.zustand()          → { instanz, uebung, schluessel: {vorhanden, erstellt, fingerabdruck}, letzteSicherung, letzterDownload, plattenProzent, zurueckgerollt, wiederherstellungUrl }
//   env.SICHERUNG.schluesselErzeugen() → { schluessel (privater Teil, nur dieses eine Mal), fingerabdruck }
//   env.SICHERUNG.download({ art })  → { dateiname, strom: ReadableStream }; Fehler mit .code "kein_schluessel" | "kein_download" | "laeuft"
// Der Download ist eine Navigation (mehrere Gigabyte gehen nicht über fetch und Blob): erst ein kurzlebiges, einmal gültiges Ticket über die angemeldete
// Lehrkraft (POST …/ticket), dann GET /api/sicherung/download?t=<Ticket>&art=<Art> ohne Anmeldung. Vom Ticket liegt nur sein SHA-256 im Arbeitsspeicher
// dieses Prozesses (die Laufzeit des Servers ist ein Prozess); der Strom wird nie gepuffert, sondern als Antwortkörper durchgereicht – ein abgebrochener
// Download bricht den Strom ab und zählt dann nicht als heruntergeladen (das zählt env.SICHERUNG selbst).
import { HttpError, json, readJson, randomToken, sha256Hex, contentDisposition } from "./lib.js";
import { requireTeacher, checkTeacherPassword } from "./auth.js";

export const TICKET_MS = 60e3;          // so lange gilt ein Ticket
export const TICKET_MAX = 16;           // höchstens so viele offene Tickets (die ältesten fallen weg)
export const ARTEN = ["ganz", "neues"];
const tickets = new Map();              // SHA-256 des Tickets → { art, exp }

const nichtGefunden = () => new HttpError(404, "not_found", "Nicht gefunden.");
function sicherung(env) {
  const s = env && env.SICHERUNG;
  if (!s || typeof s.zustand !== "function") throw nichtGefunden();
  return s;
}

/* Fehler von env.SICHERUNG → verständliche Antwort; unbekannte Fehler ohne ihren Text (er könnte Pfade enthalten) */
const FEHLER = {
  kein_schluessel: "Es gibt noch keinen Wiederherstellungsschlüssel. Bitte erzeugen Sie zuerst einen – erst dann lässt sich eine Sicherung herunterladen.",
  kein_download: "Es gibt noch keinen vollständigen Download. Bitte laden Sie zuerst die ganze Sicherung herunter.",
  laeuft: "Es läuft schon ein Download der Sicherung. Bitte warten Sie, bis er abgeschlossen ist.",
};
function sicherungsFehler(e) {
  const code = e && typeof e.code === "string" ? e.code : "";
  if (FEHLER[code]) return new HttpError(409, code, FEHLER[code]);
  console.error("Sicherung: Fehler", code || (e && e.name) || "unbekannt");
  return new HttpError(503, "sicherung_fehler", "Die Sicherung ist gerade nicht verfügbar. Bitte versuchen Sie es später erneut.");
}

/* Zustand nur mit den Feldern der festen Liste weitergeben (nichts, was env.SICHERUNG sonst noch mitbringt) */
const zahl = (x) => (typeof x === "number" && Number.isFinite(x) ? x : null);
export function zustandAus(z, instanz) {
  z = z && typeof z === "object" ? z : {};
  const k = z.schluessel && typeof z.schluessel === "object" ? z.schluessel : {};
  const ls = z.letzteSicherung, ld = z.letzterDownload;
  const url = typeof z.wiederherstellungUrl === "string" && /^https?:\/\/[^\s"'<>]+$/.test(z.wiederherstellungUrl) && z.wiederherstellungUrl.length <= 300 ? z.wiederherstellungUrl : "";
  const inst = (z.instanz || instanz) === "test" ? "test" : "live";
  return {
    instanz: inst,
    uebung: z.uebung === undefined ? inst === "test" : !!z.uebung,
    schluessel: { vorhanden: !!k.vorhanden, erstellt: zahl(k.erstellt), fingerabdruck: typeof k.fingerabdruck === "string" ? k.fingerabdruck.slice(0, 200) : null },
    letzteSicherung: ls && zahl(ls.zeit) !== null ? { zeit: ls.zeit, ok: ls.ok === true } : null,
    letzterDownload: ld && zahl(ld.zeit) !== null ? { zeit: ld.zeit, art: ld.art === "neues" ? "neues" : "ganz" } : null,
    plattenProzent: zahl(z.plattenProzent),
    zurueckgerollt: z.zurueckgerollt === true,
    wiederherstellungUrl: url,
  };
}
async function holeZustand(s) {
  try { return zustandAus(await s.zustand(), s.instanz); } catch (e) { throw sicherungsFehler(e); }
}

/* GET /api/teacher/sicherung */
export async function routeSicherungZustand(c) {
  const s = sicherung(c.env);
  await requireTeacher(c);
  return json({ ok: true, ...(await holeZustand(s)) });
}

/* POST /api/teacher/sicherung/schluessel {authKey}: erst das Passwort erneut (dieselben Sperren wie bei der Anmeldung), dann einen neuen Schlüssel.
   Der private Teil steht nur in dieser einen Antwort (no-store) und wird nirgends protokolliert. */
export async function routeSicherungSchluessel(c) {
  const s = sicherung(c.env);
  await requireTeacher(c);
  const body = await readJson(c.request, 2000);
  await checkTeacherPassword(c, body && body.authKey);
  let r;
  try { r = await s.schluesselErzeugen(); } catch (e) { throw sicherungsFehler(e); }
  if (!r || typeof r.schluessel !== "string" || !r.schluessel) throw sicherungsFehler(null);
  return json({ ok: true, schluessel: r.schluessel, fingerabdruck: typeof r.fingerabdruck === "string" ? r.fingerabdruck : null }, 200, { "Cache-Control": "no-store", Pragma: "no-cache" });
}

/* POST /api/teacher/sicherung/ticket {art} → { url, gueltigBis }: Ticket für genau einen Download dieser Art, 60 Sekunden gültig */
export async function routeSicherungTicket(c) {
  const s = sicherung(c.env);
  await requireTeacher(c);
  const body = await readJson(c.request, 2000);
  const art = body && body.art;
  if (!ARTEN.includes(art)) throw new HttpError(400, "bad_request", "Unbekannte Art der Sicherung.");
  // vorab prüfen, was sich prüfen lässt – sonst landete die Lehrkraft nach der Navigation auf einer Fehlermeldung
  const z = await holeZustand(s);
  if (!z.schluessel.vorhanden) throw sicherungsFehler({ code: "kein_schluessel" });
  if (art === "neues" && !z.letzterDownload) throw sicherungsFehler({ code: "kein_download" });
  const t = randomToken(32), exp = c.now + TICKET_MS;
  aufraeumen(c.now);
  tickets.set(await sha256Hex(t), { art, exp });
  while (tickets.size > TICKET_MAX) tickets.delete(tickets.keys().next().value);
  return json({ ok: true, url: "/api/sicherung/download?t=" + encodeURIComponent(t) + "&art=" + art, gueltigBis: exp });
}
function aufraeumen(now) { for (const [k, v] of tickets) if (v.exp < now) tickets.delete(k); }

/* Ticket einlösen: nur einmal (auch bei falscher Art verbraucht), nur bis zum Ablauf, nur für die Art, für die es ausgestellt wurde */
async function loeseEin(t, art, now) {
  if (typeof t !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(t)) return false;
  const h = await sha256Hex(t), v = tickets.get(h);   // nachgeschlagen wird über den Hash – der Vergleich verrät so nichts über das Ticket selbst
  if (!v) return false;
  tickets.delete(h);
  return v.exp >= now && v.art === art;
}

/* GET /api/sicherung/download?t=…&art=… – ohne Anmeldung (Navigation), nur mit gültigem Ticket. Der Strom geht ungepuffert als Antwortkörper hinaus. */
export async function routeSicherungDownload(c) {
  const s = sicherung(c.env);
  const u = new URL(c.request.url), art = u.searchParams.get("art") || "";
  if (!(await loeseEin(u.searchParams.get("t"), art, c.now)))
    throw new HttpError(403, "bad_ticket", "Dieser Download-Link ist abgelaufen oder wurde schon benutzt. Bitte starten Sie den Download in den Einstellungen unter „Sicherung“ erneut.");
  let d;
  try { d = await s.download({ art }); } catch (e) { throw sicherungsFehler(e); }
  if (!d || !d.strom || typeof d.strom.getReader !== "function") throw sicherungsFehler(null);
  const name = typeof d.dateiname === "string" && /^[A-Za-z0-9._-]{1,120}$/.test(d.dateiname) ? d.dateiname : "unterricks-sicherung.bin";
  return new Response(d.strom, { status: 200, headers: {
    "Content-Type": "application/octet-stream", "Content-Disposition": contentDisposition(name), "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex, nofollow",
  } });
}

/* nur für Tests: offene Tickets vergessen */
export const _ticketsLeeren = () => tickets.clear();
