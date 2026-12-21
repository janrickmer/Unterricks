// protokoll.mjs – die Seite des neuen Servers zum Export des Altsystems (Paket 1.H7; worker/umzug.js, ZIELBILD 9). Signiert die Abfragen mit dem
// privaten Signatur-Schlüssel (Ed25519) und öffnet die Umschläge der geöffneten Werte mit dem privaten Verschlüsselungs-Schlüssel (X25519).
// Beide privaten Teile liegen nur unter /etc/unterricks/umzug/ (root, 0600; angelegt von system/einrichten.mjs); sie verlassen den Prozess nie.
// Text der Signatur und Zusatzdaten der Umschläge kommen aus worker/umzug.js selbst – eine einzige Fassung für beide Seiten.
import { createPrivateKey, createPublicKey, sign, diffieHellman, hkdfSync, createDecipheriv } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { signaturText, umschlagKontext } from "../../worker/umzug.js";
import { fingerabdruck } from "../sicherung/format.mjs";

/** Adresse des Altsystems (Worker): fest im Code – kein Auftrag kann den Import auf eine andere Gegenstelle lenken */
export const ALTSYSTEM = "https://unterricks.feindt.workers.dev";
export const PFAD = "/api/umzug/";
export const UMSCHLAG_RE = /^u1\.([A-Za-z0-9_-]{43})\.([A-Za-z0-9_-]{16})\.([A-Za-z0-9_-]{22,8192})$/;

const roh = (oeffentlich) => Buffer.from(oeffentlich.export({ format: "jwk" }).x, "base64url");

/**
 * Die zwei Schlüsselpaare des Servers laden. etc: /etc/unterricks (P.etc). → {signatur: KeyObject, verschluesselung: KeyObject,
 * finger: {signatur, verschluesselung}} – finger sind die Fingerabdrücke der öffentlichen Teile (wie auf der Statusseite)
 */
export function ladeSchluessel(etc) {
  const lies = (zweck, typ) => {
    const k = createPrivateKey(readFileSync(join(etc, "umzug", zweck + ".pem")));
    if (k.asymmetricKeyType !== typ) throw new Error("Umzugs-Schlüssel „" + zweck + "“ hat die falsche Art.");
    return k;
  };
  return ausSchluesseln(lies("signatur", "ed25519"), lies("verschluesselung", "x25519"));
}
export function ausSchluesseln(signatur, verschluesselung) {
  return { signatur, verschluesselung, finger: { signatur: fingerabdruck(roh(createPublicKey(signatur))), verschluesselung: fingerabdruck(roh(createPublicKey(verschluesselung))) } };
}

/** Kopfzeilen einer signierten Abfrage. url: URL-Objekt; zeit: ms */
export function signiere(privat, methode, url, zeit) {
  const z = String(Math.floor(zeit / 1000));
  const s = sign(null, Buffer.from(signaturText(methode, url.host, url.pathname, url.search, z)), privat).toString("base64url");
  return { "X-Umzug-Zeit": z, "X-Umzug-Signatur": s };
}

/** Umschlag „u1.…“ eines geöffneten Werts öffnen → Klartext; Fehler (falscher Schlüssel, andere Zeile/Spalte, verändert) werfen */
export function oeffneUmschlag(u, tabelle, spalte, rowid, privat) {
  const m = UMSCHLAG_RE.exec(String(u));
  if (!m) throw new Error("umschlag");
  const pub = createPublicKey({ key: { kty: "OKP", crv: "X25519", x: m[1] }, format: "jwk" });
  const key = Buffer.from(hkdfSync("sha256", diffieHellman({ privateKey: privat, publicKey: pub }), Buffer.from(m[1], "base64url"), Buffer.from("unterricks-umzug/v1 umschlag"), 32));
  const b = Buffer.from(m[3], "base64url");
  if (b.length < 17) throw new Error("umschlag");
  const d = createDecipheriv("aes-256-gcm", key, Buffer.from(m[2], "base64url"));
  d.setAAD(Buffer.from(umschlagKontext(tabelle, spalte, rowid)));
  d.setAuthTag(b.subarray(b.length - 16));
  return Buffer.concat([d.update(b.subarray(0, b.length - 16)), d.final()]).toString("utf8");
}
