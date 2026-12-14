// geheim.mjs – langsame Hashes (scrypt) für Freigabe-Passwort und Systemcode, Codes erzeugen, Bremse für Fehlversuche (Paket 1.H6, E29).
import { scrypt, randomBytes, timingSafeEqual, randomInt, createHash } from "node:crypto";

export const SCRYPT = { N: 2 ** 15, r: 8, p: 1, laenge: 32 };
export const PASSWORT_MIN = 12;
export const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";   // 32 Zeichen ohne I, O, 0, 1

/** Code wie „ABCD-EFGH-…“ (6 Gruppen à 4 = 24 Zeichen aus 32 → 120 Bit) */
export function erzeugeCode(gruppen = 6) {
  let s = "";
  for (let i = 0; i < gruppen * 4; i++) s += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return s.match(/.{4}/g).join("-");
}
/** Eingegebenen Code vereinheitlichen (Groß-/Kleinschreibung, Leerzeichen und Bindestriche egal) */
export const normalisiereCode = (t) => String(t || "").toUpperCase().replace(/[\s-]/g, "");

const scryptP = (text, salz, o) => new Promise((ok, nein) => scrypt(Buffer.from(String(text).normalize("NFC")), salz, o.laenge, { N: o.N, r: o.r, p: o.p, maxmem: 256 * 1024 * 1024 }, (e, k) => (e ? nein(e) : ok(k))));

export async function hashe(text, o = SCRYPT) {
  const salz = randomBytes(16);
  const k = await scryptP(text, salz, o);
  return { v: 1, N: o.N, r: o.r, p: o.p, salz: salz.toString("base64"), hash: k.toString("base64") };
}
/** Fehler „ausgelastet“: zu viele scrypt-Rechnungen gleichzeitig oder in der Warteschlange (wird nicht als Fehlversuch gezählt) */
export class Ausgelastet extends Error { constructor() { super("ausgelastet"); this.code = "ausgelastet"; } }
/* höchstens zwei scrypt-Rechnungen gleichzeitig (je 32 MB), höchstens sechs wartend – sonst Ausgelastet (gegen Lahmlegen ohne Anmeldung) */
const GLEICHZEITIG = 2, WARTEND = 6;
let aktiv = 0; const schlange = [];
async function begrenzt(fn) {
  if (aktiv >= GLEICHZEITIG) {
    if (schlange.length >= WARTEND) throw new Ausgelastet();
    await new Promise((weiter) => schlange.push(weiter));
  } else aktiv++;
  try { return await fn(); } finally { const n = schlange.shift(); if (n) n(); else aktiv--; }
}

/**
 * Schneller Hash für zufällige Codes (120 Bit): SHA-256 mit Salz reicht, ein Durchprobieren ist aussichtslos – und eine Prüfung kostet
 * keine Rechenzeit, die ein Fremder ohne Anmeldung binden könnte.
 */
export function hasheCode(code) {
  const salz = randomBytes(16);
  return { v: 2, salz: salz.toString("base64"), hash: createHash("sha256").update(salz).update(normalisiereCode(code)).digest("base64") };
}
export async function pruefe(text, eintrag) {
  if (!eintrag || typeof eintrag.salz !== "string" || typeof eintrag.hash !== "string") return false;
  const soll = Buffer.from(eintrag.hash, "base64");
  if (eintrag.v === 2) {
    const ist = createHash("sha256").update(Buffer.from(eintrag.salz, "base64")).update(normalisiereCode(text)).digest();
    return soll.length === ist.length && timingSafeEqual(soll, ist);
  }
  if (eintrag.v !== 1) return false;
  const o = { N: eintrag.N, r: eintrag.r, p: eintrag.p, laenge: 32 };
  if (![2 ** 14, 2 ** 15, 2 ** 16, 2 ** 17].includes(o.N) || o.r !== 8 || o.p !== 1) return false;
  const ist = await begrenzt(() => scryptP(text, Buffer.from(eintrag.salz, "base64"), o));
  return soll.length === ist.length && timingSafeEqual(soll, ist);
}

/**
 * Bremse: je IP höchstens proIp Fehlversuche je ipFenster, dazu eine Obergrenze für alle zusammen (gesamt je gesamtFenster).
 * gesperrt(ip) → "ip" | "gesamt" | null; fehlversuch(ip); anzahlStunde() für die Statusseite.
 */
export function erzeugeBremse({ proIp = 5, ipFensterMs = 15 * 60e3, gesamt = 30, gesamtFensterMs = 3600e3, jetzt = () => Date.now() } = {}) {
  const proAdresse = new Map(); let alle = [];
  const aufraeumen = () => {
    const t = jetzt();
    alle = alle.filter((x) => t - x < gesamtFensterMs);
    for (const [ip, l] of proAdresse) { const r = l.filter((x) => t - x < ipFensterMs); if (r.length) proAdresse.set(ip, r); else proAdresse.delete(ip); }
    if (proAdresse.size > 10000) proAdresse.clear();   // Speicher begrenzen (die Obergrenze für alle greift trotzdem)
  };
  return {
    gesperrt(ip) {
      aufraeumen();
      if (alle.length >= gesamt) return "gesamt";
      if ((proAdresse.get(ip) || []).length >= proIp) return "ip";
      return null;
    },
    obergrenzeErreicht() { aufraeumen(); return alle.length >= gesamt; },
    fehlversuch(ip) { aufraeumen(); const t = jetzt(); alle.push(t); proAdresse.set(ip, [...(proAdresse.get(ip) || []), t]); },
    anzahlStunde() { aufraeumen(); return alle.length; },
  };
}
