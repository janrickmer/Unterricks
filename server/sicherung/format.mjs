// format.mjs – Dateiformat der Sicherung (Paket 1.H6, ZIELBILD 8): Archiv („UKARCH01“) und Verschlüsselung für den Wiederherstellungsschlüssel
// („UKSICH01“). Nur node:-Module. Alles arbeitet als Datenstrom (async Iterables aus Buffern) – eine Sicherung kann Gigabytes groß sein.
//
// Wiederherstellungsschlüssel: ein X25519-Schlüsselpaar. Den privaten Teil sieht die Lehrkraft einmal als Text „UKS1-XXXX-…“ (Base32 mit
// Prüfsumme gegen Tippfehler); der Server behält nur den öffentlichen Teil.
//
// Verschlüsselte Datei: Kopf (64 Bytes) = „UKSICH01“ | öffentlicher Wegwerf-Schlüssel (32) | Salz (16) | Kennung des Empfänger-Schlüssels (8).
// Schlüssel und Nonce-Anfang aus X25519 + HKDF-SHA256; danach Blöcke [Länge u32 BE][AES-256-GCM-Chiffrat samt Etikett]. Nonce = Anfang (7) |
// Zähler (4) | 1 beim letzten Block, sonst 0 – ein abgeschnittenes, umsortiertes oder verlängertes Archiv fällt so auf. Der Kopf ist
// zusätzlich authentisiert (AAD).
//
// Archiv (Klartext): „UKARCH01“, dann Einträge [1][Namenslänge u16][Name][Größe u64][Inhalt][SHA-256 des Inhalts], Ende [0]. Namen nur aus
// einer festen Liste (NAME_RE) – kein Pfad mit „..“, kein absoluter Pfad, keine Verzeichnisse.
import { createCipheriv, createDecipheriv, createHash, createPublicKey, createPrivateKey, diffieHellman, generateKeyPairSync, hkdfSync, randomBytes } from "node:crypto";

export const ARCHIV_MAGIC = Buffer.from("UKARCH01");
export const SICH_MAGIC = Buffer.from("UKSICH01");
export const KOPF_LAENGE = 64;
export const BLOCK = 1024 * 1024;              // Klartext je verschlüsseltem Block
export const MAX_EINTRAG = 16 * 1024 ** 3;     // 16 GiB je Datei (Datenbank)
export const MAX_GESAMT = 40 * 1024 ** 3;      // 40 GiB je Archiv (Platte: 60 GB)
// erlaubte Namen im Archiv – sonst wird es abgewiesen
export const NAME_RE = /^(manifest\.json|umgebung\.json|db\.sqlite|raeume\.sqlite|dateien\/verzeichnis\.sqlite|dateien\/objekte\/([0-9a-f]{2})\/([0-9a-f]{32}))$/;

export class SicherungsFehler extends Error {
  constructor(code, text) { super(text || code); this.code = code; }
}
const fehler = (code, text) => new SicherungsFehler(code, text);

export function pruefeName(name) {
  const m = NAME_RE.exec(String(name));
  if (!m) return false;
  if (m[2] && m[3].slice(0, 2) !== m[2]) return false;   // Ordner = erste zwei Zeichen des Namens (wie in der Dateiablage)
  return true;
}

/* ---------- Schlüssel ---------- */
const B32 = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";   // ohne I, O, 0, 1 (Verwechslungen beim Abschreiben)
function base32(buf) {
  let bits = 0, wert = 0, out = "";
  for (const b of buf) { wert = (wert << 8) | b; bits += 8; while (bits >= 5) { out += B32[(wert >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += B32[(wert << (5 - bits)) & 31];
  return out;
}
function unbase32(text, laenge) {
  let bits = 0, wert = 0; const out = [];
  for (const ch of text) {
    const i = B32.indexOf(ch);
    if (i < 0) return null;
    wert = ((wert << 5) | i) & 0xffff; bits += 5;
    if (bits >= 8) { out.push((wert >>> (bits - 8)) & 255); bits -= 8; }
  }
  return out.length >= laenge ? Buffer.from(out.slice(0, laenge)) : null;
}
const rohOeffentlich = (pub) => Buffer.from(pub.export({ format: "jwk" }).x, "base64url");
const oeffentlichAusRoh = (roh) => createPublicKey({ key: { kty: "OKP", crv: "X25519", x: Buffer.from(roh).toString("base64url") }, format: "jwk" });
function privatAusRoh(roh) {
  const pub = createPublicKey(createPrivateKey({ key: { kty: "OKP", crv: "X25519", d: Buffer.from(roh).toString("base64url"), x: Buffer.alloc(32).toString("base64url") }, format: "jwk" }));
  // x im JWK ist nur Pflichtfeld – den echten öffentlichen Teil berechnet Node aus d
  const x = pub.export({ format: "jwk" }).x;
  return createPrivateKey({ key: { kty: "OKP", crv: "X25519", d: Buffer.from(roh).toString("base64url"), x }, format: "jwk" });
}

/** Neues Schlüsselpaar → {schluessel (Text für die Lehrkraft), oeffentlich (32 Bytes, Base64), fingerabdruck} */
export function erzeugeSchluessel() {
  const { publicKey, privateKey } = generateKeyPairSync("x25519");
  const d = Buffer.from(privateKey.export({ format: "jwk" }).d, "base64url");
  const pruef = createHash("sha256").update(d).digest().subarray(0, 2);
  const text = base32(Buffer.concat([d, pruef]));
  const gruppen = text.match(/.{1,4}/g).join("-");
  const roh = rohOeffentlich(publicKey);
  d.fill(0);
  return { schluessel: "UKS1-" + gruppen, oeffentlich: roh.toString("base64"), fingerabdruck: fingerabdruck(roh) };
}

/** Text des Schlüssels → {privat (KeyObject), oeffentlich (32 Bytes)}; wirft „schluessel_ungueltig“ bei Tippfehlern */
export function leseSchluessel(text) {
  const t = String(text || "").toUpperCase().replace(/[\s-]/g, "");
  if (!t.startsWith("UKS1")) throw fehler("schluessel_ungueltig", "Das ist kein Wiederherstellungsschlüssel von Unterricks (er beginnt mit „UKS1-“).");
  const roh = unbase32(t.slice(4), 34);
  if (!roh || t.length - 4 !== 55) throw fehler("schluessel_ungueltig", "Der Schlüssel ist unvollständig oder enthält ungültige Zeichen.");
  const d = roh.subarray(0, 32), pruef = roh.subarray(32);
  if (!createHash("sha256").update(d).digest().subarray(0, 2).equals(pruef)) throw fehler("schluessel_ungueltig", "Der Schlüssel enthält einen Tippfehler (Prüfsumme passt nicht).");
  const privat = privatAusRoh(d);
  d.fill(0);
  return { privat, oeffentlich: rohOeffentlich(createPublicKey(privat)) };
}

/** Fingerabdruck eines öffentlichen Schlüssels (Buffer oder Base64) – 16 Hexzeichen in Vierergruppen */
export function fingerabdruck(oeffentlich) {
  const roh = Buffer.isBuffer(oeffentlich) ? oeffentlich : Buffer.from(String(oeffentlich), "base64");
  return createHash("sha256").update(roh).digest("hex").slice(0, 16).match(/.{4}/g).join(" ");
}
const kennung = (roh) => createHash("sha256").update(Buffer.concat([Buffer.from("unterricks-kennung"), roh])).digest().subarray(0, 8);

function ableiten(geteilt, salz, ephem, empf) {
  const info = Buffer.concat([Buffer.from("unterricks-sicherung v1"), ephem, empf]);
  const okm = Buffer.from(hkdfSync("sha256", geteilt, salz, info, 39));
  return { schluessel: okm.subarray(0, 32), anfang: okm.subarray(32, 39) };
}
const nonce = (anfang, zaehler, letzter) => { const n = Buffer.alloc(12); anfang.copy(n, 0); n.writeUInt32BE(zaehler, 7); n[11] = letzter ? 1 : 0; return n; };

/* Bytes aus einem async Iterable in Blöcke fester Größe (der letzte kürzer) */
async function* bloecke(quelle, groesse) {
  let puffer = [], laenge = 0;
  for await (const roh of quelle) {
    let teil = Buffer.isBuffer(roh) ? roh : Buffer.from(roh);
    while (teil.length) {
      const n = Math.min(teil.length, groesse - laenge);
      puffer.push(teil.subarray(0, n)); laenge += n; teil = teil.subarray(n);
      if (laenge === groesse) { yield Buffer.concat(puffer, laenge); puffer = []; laenge = 0; }
    }
  }
  yield Buffer.concat(puffer, laenge);   // letzter Block (auch leer)
}

/** Klartext (async Iterable) → verschlüsselte Bytes (async Iterable) für den öffentlichen Schlüssel (Base64 oder Buffer) */
export async function* verschluessele(klartext, oeffentlich) {
  const empf = Buffer.isBuffer(oeffentlich) ? oeffentlich : Buffer.from(String(oeffentlich), "base64");
  if (empf.length !== 32) throw fehler("schluessel_ungueltig", "Der hinterlegte öffentliche Schlüssel ist ungültig.");
  const e = generateKeyPairSync("x25519");
  const ephem = rohOeffentlich(e.publicKey), salz = randomBytes(16);
  const geteilt = diffieHellman({ privateKey: e.privateKey, publicKey: oeffentlichAusRoh(empf) });
  const { schluessel, anfang } = ableiten(geteilt, salz, ephem, empf);
  geteilt.fill(0);
  const kopf = Buffer.concat([SICH_MAGIC, ephem, salz, kennung(empf)]);
  yield kopf;
  let zaehler = 0, vorher = null;
  // ein Block Vorlauf: erst beim nächsten wissen wir, ob dieser der letzte ist
  for await (const b of bloecke(klartext, BLOCK)) {
    if (vorher) yield chiffriere(vorher, false);
    vorher = b;
  }
  yield chiffriere(vorher || Buffer.alloc(0), true);
  schluessel.fill(0);
  function chiffriere(daten, letzter) {
    if (zaehler >= 0xffffffff) throw fehler("zu_gross");
    const c = createCipheriv("aes-256-gcm", schluessel, nonce(anfang, zaehler++, letzter));
    c.setAAD(kopf);
    const ct = Buffer.concat([c.update(daten), c.final(), c.getAuthTag()]);
    const l = Buffer.alloc(4); l.writeUInt32BE(ct.length);
    return Buffer.concat([l, ct]);
  }
}

/* Leser über einem async Iterable: genau n Bytes holen (oder null am Ende) */
export class Leser {
  constructor(quelle) { this.it = quelle[Symbol.asyncIterator](); this.rest = Buffer.alloc(0); this.ende = false; this.gelesen = 0; }
  async fuellen(n) {
    const teile = [this.rest]; let l = this.rest.length;
    while (l < n && !this.ende) {
      const { value, done } = await this.it.next();
      if (done) { this.ende = true; break; }
      const b = Buffer.isBuffer(value) ? value : Buffer.from(value);
      teile.push(b); l += b.length;
    }
    this.rest = teile.length === 1 ? teile[0] : Buffer.concat(teile, l);
  }
  /** genau n Bytes; am sauberen Ende (0 Bytes) null; sonst „unvollstaendig“ */
  async lies(n, code = "unvollstaendig") {
    if (this.rest.length < n) await this.fuellen(n);
    if (this.rest.length === 0 && n > 0) return null;
    if (this.rest.length < n) throw fehler(code, "Die Datei endet mitten in einem Abschnitt – sie ist unvollständig.");
    const out = this.rest.subarray(0, n); this.rest = this.rest.subarray(n); this.gelesen += n;
    return out;
  }
  /** n Bytes als Strom in Stücken */
  async *strom(n) {
    let offen = n;
    while (offen > 0) {
      if (!this.rest.length) await this.fuellen(1);
      if (!this.rest.length) throw fehler("unvollstaendig", "Die Datei endet mitten in einem Eintrag – sie ist unvollständig.");
      const k = Math.min(offen, this.rest.length, BLOCK);
      const out = this.rest.subarray(0, k); this.rest = this.rest.subarray(k); this.gelesen += k; offen -= k;
      yield out;
    }
  }
  async amEnde() { if (this.rest.length) return false; await this.fuellen(1); return this.rest.length === 0; }
  async schliessen() { try { await this.it.return?.(); } catch {} }
}

/** Nur den Kopf lesen: passt der Schlüssel (öffentlicher Teil, Buffer)? → true/false; wirft bei fremdem Format */
export function kopfPasst(kopf, oeffentlich) {
  if (!kopf || kopf.length < KOPF_LAENGE || !kopf.subarray(0, 8).equals(SICH_MAGIC)) throw fehler("kein_format", "Das ist keine verschlüsselte Sicherung von Unterricks.");
  return kopf.subarray(56, 64).equals(kennung(oeffentlich));
}

/** verschlüsselte Bytes (async Iterable) + Schlüsseltext oder {privat, oeffentlich} → Klartext (async Iterable). Fehler: kein_format,
    falscher_schluessel, beschaedigt, unvollstaendig */
export async function* entschluessele(quelle, schluessel) {
  const s = typeof schluessel === "string" ? leseSchluessel(schluessel) : schluessel;
  const l = new Leser(quelle);
  try {
    const kopf = await l.lies(KOPF_LAENGE, "kein_format");
    if (!kopf) throw fehler("kein_format", "Die Datei ist leer.");
    if (!kopfPasst(kopf, s.oeffentlich)) throw fehler("falscher_schluessel", "Diese Sicherung wurde für einen anderen Wiederherstellungsschlüssel verschlüsselt.");
    const ephem = kopf.subarray(8, 40), salz = kopf.subarray(40, 56);
    const geteilt = diffieHellman({ privateKey: s.privat, publicKey: oeffentlichAusRoh(ephem) });
    const { schluessel: k, anfang } = ableiten(geteilt, salz, ephem, s.oeffentlich);
    geteilt.fill(0);
    let zaehler = 0;
    for (;;) {
      const lb = await l.lies(4);
      if (!lb) throw fehler("unvollstaendig", "Die Sicherung endet vor ihrem letzten Abschnitt – sie ist unvollständig (abgebrochener Download?).");
      const len = lb.readUInt32BE(0);
      if (len < 16 || len > BLOCK + 16) throw fehler("beschaedigt", "Die Sicherung ist beschädigt (ungültige Blocklänge).");
      const ct = await l.lies(len);
      // erst als „nicht letzter“ versuchen, dann als „letzter“ – das Etikett entscheidet
      let klar = null, letzter = false;
      for (const flag of [false, true]) {
        try {
          const d = createDecipheriv("aes-256-gcm", k, nonce(anfang, zaehler, flag));
          d.setAAD(kopf); d.setAuthTag(ct.subarray(len - 16));
          klar = Buffer.concat([d.update(ct.subarray(0, len - 16)), d.final()]); letzter = flag; break;
        } catch {}
      }
      if (!klar) throw fehler("beschaedigt", "Die Sicherung ist beschädigt oder verändert (Prüfung eines Abschnitts fehlgeschlagen).");
      zaehler++;
      if (klar.length) yield klar;
      if (letzter) {
        if (!(await l.amEnde())) throw fehler("beschaedigt", "Nach dem Ende der Sicherung folgen weitere Daten – die Datei ist verändert.");
        k.fill(0);
        return;
      }
    }
  } finally { await l.schliessen(); }
}

/* ---------- Archiv ---------- */
const u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(n)); return b; };

/** Einträge [{name, groesse, quelle: () => async Iterable}] → Archiv-Bytes. Weicht die gelesene Länge ab (Datei hat sich geändert) → Fehler. */
export async function* schreibeArchiv(eintraege) {
  yield ARCHIV_MAGIC;
  for await (const e of eintraege) {
    if (!pruefeName(e.name)) throw fehler("name_ungueltig", "Interner Fehler: unzulässiger Name im Archiv.");
    const name = Buffer.from(e.name);
    const kopf = Buffer.alloc(3); kopf[0] = 1; kopf.writeUInt16BE(name.length, 1);
    yield Buffer.concat([kopf, name, u64(e.groesse)]);
    const h = createHash("sha256"); let n = 0;
    for await (const roh of e.quelle()) {
      const b = Buffer.isBuffer(roh) ? roh : Buffer.from(roh);
      n += b.length;
      if (n > e.groesse) throw fehler("geaendert", "Eine Datei hat sich während der Sicherung geändert.");
      h.update(b); yield b;
    }
    if (n !== e.groesse) throw fehler("geaendert", "Eine Datei hat sich während der Sicherung geändert.");
    const sha = h.digest();
    if (e.aufFertig) e.aufFertig(sha.toString("hex"));
    yield sha;
  }
  yield Buffer.from([0]);
}

/**
 * Archiv-Bytes lesen. Für jeden Eintrag: await aufEintrag({name, groesse, inhalt: async Iterable}) – der Inhalt MUSS ganz gelesen werden
 * (aufEintrag darf in eine Datei schreiben). Danach wird die Prüfsumme verglichen; bei Abweichung „beschaedigt“ (der Aufrufer muss dann alles
 * verwerfen, was er geschrieben hat). Prüft Namen, Größen und Gesamtgröße. → [{name, groesse, sha256}]
 */
export async function leseArchiv(quelle, aufEintrag, { maxEintrag = MAX_EINTRAG, maxGesamt = MAX_GESAMT, maxEintraege = 2_000_000 } = {}) {
  const l = new Leser(quelle), liste = [], namen = new Set();
  let gesamt = 0;
  try {
    const m = await l.lies(8, "kein_format");
    if (!m || !m.equals(ARCHIV_MAGIC)) throw fehler("kein_format", "Der Inhalt ist kein Archiv von Unterricks.");
    for (;;) {
      const t = await l.lies(1);
      if (!t) throw fehler("unvollstaendig", "Das Archiv endet ohne Abschluss – es ist unvollständig.");
      if (t[0] === 0) break;
      if (t[0] !== 1) throw fehler("beschaedigt", "Das Archiv ist beschädigt (unbekannter Eintrag).");
      const nl = (await l.lies(2)).readUInt16BE(0);
      if (nl < 1 || nl > 200) throw fehler("name_ungueltig", "Ein Name im Archiv ist unzulässig.");
      const name = (await l.lies(nl)).toString("utf8");
      if (!pruefeName(name)) throw fehler("name_ungueltig", "Das Archiv enthält einen unzulässigen Pfad.");
      if (namen.has(name)) throw fehler("name_ungueltig", "Das Archiv enthält einen Namen doppelt.");
      namen.add(name);
      if (liste.length >= maxEintraege) throw fehler("zu_gross", "Das Archiv enthält zu viele Einträge.");
      const groesse = Number((await l.lies(8)).readBigUInt64BE(0));
      if (!Number.isSafeInteger(groesse) || groesse > maxEintrag) throw fehler("zu_gross", "Eine Datei im Archiv ist größer als erlaubt.");
      gesamt += groesse;
      if (gesamt > maxGesamt) throw fehler("zu_gross", "Das Archiv ist größer als erlaubt.");
      const h = createHash("sha256");
      let gelesen = 0;
      async function* inhalt() { for await (const b of l.strom(groesse)) { h.update(b); gelesen += b.length; yield b; } }
      await aufEintrag({ name, groesse, inhalt: inhalt() });
      if (gelesen !== groesse) for await (const b of l.strom(groesse - gelesen)) h.update(b);   // nicht gelesenen Rest prüfen
      const sha = await l.lies(32);
      if (!sha || !sha.equals(h.digest())) throw fehler("beschaedigt", "Eine Datei im Archiv ist beschädigt (Prüfsumme passt nicht).");
      liste.push({ name, groesse, sha256: sha.toString("hex") });
    }
    if (!(await l.amEnde())) throw fehler("beschaedigt", "Nach dem Ende des Archivs folgen weitere Daten.");
    return liste;
  } finally { await l.schliessen(); }
}

/** Gesamt-Prüfsumme über eine Liste {name, sha256} – nur sie wird veröffentlicht (keine Prüfwerte einzelner Dateien, ZIELBILD 5) */
export function gesamtPruefsumme(liste) {
  const h = createHash("sha256");
  for (const e of [...liste].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) h.update(e.name + "\0" + e.sha256 + "\n");
  return h.digest("hex");
}
