// dateien.mjs – env.FILES der Node-Laufzeit (Paket 1.H2): Dateiablage mit der Schnittstelle von Cloudflare R2, die der Worker benutzt
// (LANDKARTE 2, 5; ZIELBILD 3, Zeile R2): put (Datenstrom, httpMetadata.contentType), get (auch range; Körper als Datenstrom), delete (einzeln und als
// Liste), list (prefix, limit, cursor, truncated), head.
//
// Aufbau des Verzeichnisses (je Instanz, z. B. /var/lib/unterricks/live/dateien/):
//   verzeichnis.sqlite        Index: Schlüssel → Datei, Größe, Zeitpunkt, Inhaltstyp, etag (MD5) – daraus beantwortet list() die Abfragen in der
//                             Reihenfolge von R2 (Bytes der Schlüssel)
//   objekte/<ab>/<32 Hex>     die Inhalte; Namen zufällig, nie aus dem Schlüssel gebildet – ein Schlüssel wie „../x“ oder „/etc/passwd“ kann so nie
//                             außerhalb dieses Verzeichnisses landen. Eine Datei wird nie überschrieben: ein neues put legt eine neue an.
//   tmp/                      Zwischendateien während eines put
// put schreibt in eine Zwischendatei, synchronisiert sie, benennt sie um und trägt sie erst dann im Index ein; bricht der Datenstrom ab, wird die
// Zwischendatei gelöscht – weder Datei noch Listeneintrag bleiben. Ersetzte und gelöschte Fassungen werden im selben Schritt wie das Austragen
// in der Tabelle „entsorgen“ vorgemerkt und nach dem Nachlauf (NACHLAUF_MS) gelöscht – nach einem harten Abbruch beim nächsten Öffnen, nie
// liegen gelassen. Beim Öffnen außerdem: Zwischendateien löschen; Inhalte ohne Indexeintrag (Upload brach zwischen Umbenennen und Eintragen ab,
// oder der Index ist älter als die Inhalte) nach verwaist/ verschieben, dort nach VERWAIST_MS (14 Tage) gelöscht – geprüft beim Öffnen und
// täglich. Sind es mehr als VERWAIST_START_MAX auf einmal (eher eine halbe Wiederherstellung als abgebrochene Uploads), öffnet sich die Ablage
// nicht. Der Index trägt die Markierung „angelegt“: fehlt der Index oder ist er unmarkiert und leer, während es Inhalte gibt, ebenso.
// Für eine Sicherung (Paket 1.H6): erst den Index (SQLite-Sicherung), dann die darin genannten Inhalte kopieren.
import { DatabaseSync } from "node:sqlite";
import { createHash, randomBytes } from "node:crypto";
import { mkdirSync, readdirSync, rmSync, statSync, existsSync, lstatSync, renameSync, unlinkSync } from "node:fs";
import { open, rename, unlink, mkdir } from "node:fs/promises";
import { join } from "node:path";

export const MAX_SCHLUESSEL_BYTES = 1024;   // wie R2
export const LISTE_MAX = 1000;              // wie R2: höchstens 1 000 Einträge je list()
const STUECK = 256 * 1024;                  // Lesegröße beim Ausliefern
const DATEI_RE = /^[0-9a-f]{2}\/[0-9a-f]{32}$/;
const ENDE = "\u{10FFFF}";                  // obere Schranke für „beginnt mit prefix“ (Vergleich nach UTF-8-Bytes)

const b64u = (s) => Buffer.from(s, "utf8").toString("base64url");
const unb64u = (s) => Buffer.from(String(s), "base64url").toString("utf8");

export function pruefeSchluessel(key) {
  if (typeof key !== "string" || key === "") throw new TypeError("Ungültiger Schlüssel (leer oder kein Text).");
  if (Buffer.byteLength(key, "utf8") > MAX_SCHLUESSEL_BYTES) throw new TypeError("Ungültiger Schlüssel (länger als 1 024 Bytes).");
  return key;
}

/* Inhalt eines put als Folge von Byte-Stücken (ReadableStream, Blob, Bytes, Text, null) */
async function* stuecke(v) {
  if (v === null || v === undefined) return;
  if (typeof v === "string") { yield new TextEncoder().encode(v); return; }
  if (v instanceof ArrayBuffer) { yield new Uint8Array(v); return; }
  if (ArrayBuffer.isView(v)) { yield new Uint8Array(v.buffer, v.byteOffset, v.byteLength); return; }
  const stream = typeof Blob !== "undefined" && v instanceof Blob ? v.stream() : v;
  if (!stream || typeof stream.getReader !== "function") throw new TypeError("put: unbekannter Inhalt (erwartet Datenstrom, Blob, Bytes oder Text).");
  const reader = stream.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      if (value === undefined) continue;
      if (typeof value === "string") yield new TextEncoder().encode(value);
      else if (ArrayBuffer.isView(value)) yield new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
      else if (value instanceof ArrayBuffer) yield new Uint8Array(value);
      else throw new TypeError("put: der Datenstrom liefert keine Bytes.");
    }
  } finally { try { reader.releaseLock(); } catch {} }
}

/* So lange bleibt eine ersetzte oder gelöschte Fassung auf der Platte: get() öffnet die Datei erst beim ersten Lesen – ein Download, der genau
   dann beginnt, bekommt so noch die ganze alte Fassung (wie bei R2) statt eines abgebrochenen Körpers. Einmal geöffnet, hält die Datei ohnehin.
   Liegen mehr als NACHLAUF_MAX_BYTES im Nachlauf (wiederholtes Ersetzen großer Dateien), werden die ältesten sofort gelöscht. */
export const NACHLAUF_MS = 60e3;
export const NACHLAUF_MAX_BYTES = 512 * 1024 * 1024;
export const VERWAIST_MS = 14 * 24 * 3600e3;
export const VERWAIST_START_MAX = 20;
const VERWAIST_RE = /^(\d{1,16})-[0-9a-f]{34}$/;   // <Zeitpunkt>-<Blob>; nur solche Dateien löscht die Frist (nie von Hand Abgelegtes)

/** Öffnet die Dateiablage im Verzeichnis dir (wird angelegt). nachlaufMs: siehe NACHLAUF_MS (0 = sofort löschen); jetzt: Uhr (Tests). */
export function oeffneDateien(dir, { aufraeumen = true, nachlaufMs = NACHLAUF_MS, nachlaufMaxBytes = NACHLAUF_MAX_BYTES, jetzt: uhr = Date.now, log = console.error } = {}) {
  const objDir = join(dir, "objekte"), tmpDir = join(dir, "tmp");
  for (const d of [dir, objDir, tmpDir]) mkdirSync(d, { recursive: true, mode: 0o700 });
  // Inhalte ohne Index: nicht öffnen (der neue, leere Index ließe sie alle als verwaist erscheinen)
  const inhalte = () => readdirSync(objDir).filter((ab) => /^[0-9a-f]{2}$/.test(ab) && lstatSync(join(objDir, ab)).isDirectory())
    .flatMap((ab) => readdirSync(join(objDir, ab)).map((f) => ab + "/" + f));
  const ohneIndex = (art) => new Error("Die Dateiablage " + dir + " enthält Inhalte, aber " + art + " Verzeichnis (verzeichnis.sqlite) – bitte die " +
    "Sicherung vollständig wiederherstellen. Start verweigert, damit nichts verloren geht.");
  if (!existsSync(join(dir, "verzeichnis.sqlite")) && inhalte().length) throw ohneIndex("kein");
  const db = new DatabaseSync(join(dir, "verzeichnis.sqlite"));
  db.exec("PRAGMA busy_timeout = 5000");
  db.prepare("PRAGMA journal_mode = WAL").get();
  db.exec("PRAGMA synchronous = FULL");
  db.exec("CREATE TABLE IF NOT EXISTS objekte (key TEXT PRIMARY KEY, datei TEXT NOT NULL, groesse INTEGER NOT NULL, hochgeladen INTEGER NOT NULL, typ TEXT, etag TEXT NOT NULL)");
  db.exec("CREATE TABLE IF NOT EXISTS entsorgen (datei TEXT PRIMARY KEY, groesse INTEGER NOT NULL, seit INTEGER NOT NULL)");
  db.exec("CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)");
  // Markierung „angelegt“: ein unmarkierter, leerer Index bei vorhandenen Inhalten ist eine halbe Wiederherstellung – nicht öffnen
  if (!db.prepare("SELECT v FROM meta WHERE k='angelegt'").get()) {
    if (!db.prepare("SELECT COUNT(*) AS n FROM objekte").get().n && inhalte().length) { db.close(); throw ohneIndex("ein leeres"); }
    db.prepare("INSERT INTO meta(k, v) VALUES('angelegt', ?)").run(String(uhr()));
  }
  const q = {
    eins: db.prepare("SELECT key, datei, groesse, hochgeladen, typ, etag FROM objekte WHERE key=?"),
    setzen: db.prepare("INSERT INTO objekte(key, datei, groesse, hochgeladen, typ, etag) VALUES(?, ?, ?, ?, ?, ?) " +
      "ON CONFLICT(key) DO UPDATE SET datei=excluded.datei, groesse=excluded.groesse, hochgeladen=excluded.hochgeladen, typ=excluded.typ, etag=excluded.etag"),
    weg: db.prepare("DELETE FROM objekte WHERE key=?"),
    liste: db.prepare("SELECT key, groesse, hochgeladen, typ, etag FROM objekte WHERE key >= ? AND key < ? AND key > ? ORDER BY key LIMIT ?"),
    vormerken: db.prepare("INSERT OR REPLACE INTO entsorgen(datei, groesse, seit) VALUES(?, ?, ?)"),
    entsorgt: db.prepare("DELETE FROM entsorgen WHERE datei=?"),
  };
  const pfad = (datei) => (DATEI_RE.test(String(datei)) ? join(objDir, datei) : null);
  let offen = true;
  const pruefeOffen = () => { if (!offen) throw new Error("Die Dateiablage ist geschlossen."); };
  // vorgemerkte alte Fassungen nach dem Nachlauf löschen (beim Schließen sofort); die Vormerkung im Index geht mit
  const spaeter = new Map();   // Pfad → {t, groesse, datei}, in der Reihenfolge des Vormerkens
  let imNachlauf = 0;
  // gelöscht (oder schon weg)? Nur dann geht die Vormerkung – sonst versucht es der nächste Start noch einmal
  const loesche = (p) => { try { unlinkSync(p); return true; } catch (e) { return e.code === "ENOENT"; } };
  const endgueltig = (p) => {
    const x = spaeter.get(p);
    if (x) { clearTimeout(x.t); spaeter.delete(p); imNachlauf -= x.groesse; }
    if (loesche(p) && x && offen) { try { q.entsorgt.run(x.datei); } catch {} }
  };
  const entsorgen = async (datei, groesse) => {
    const p = pfad(datei);
    if (!p) { q.entsorgt.run(datei); return; }
    if (!(nachlaufMs > 0)) { let ok = true; try { await unlink(p); } catch (e) { ok = e.code === "ENOENT"; } if (ok) q.entsorgt.run(datei); return; }
    const t = setTimeout(() => endgueltig(p), nachlaufMs);
    if (t.unref) t.unref();
    spaeter.set(p, { t, groesse: Number(groesse) || 0, datei });
    imNachlauf += Number(groesse) || 0;
    for (const alt of spaeter.keys()) { if (imNachlauf <= nachlaufMaxBytes || alt === p) break; endgueltig(alt); }
  };

  if (aufraeumen) {
    // 1) Vorgemerktes eines beendeten Prozesses jetzt löschen (es läuft kein Download mehr), 2) Zwischendateien löschen,
    // 3) Inhalte ohne Eintrag nach verwaist/ (mit Zeitpunkt im Namen), 4) verwaist/ nach VERWAIST_MS leeren
    const bekannt = new Set(db.prepare("SELECT datei FROM objekte").all().map((r) => r.datei));
    for (const r of db.prepare("SELECT datei FROM entsorgen").all()) {
      const p = pfad(r.datei);
      if (!p || bekannt.has(r.datei) || loesche(p)) q.entsorgt.run(r.datei);   // nie eine Datei, die (noch) im Index steht
    }
    for (const f of readdirSync(tmpDir)) rmSync(join(tmpDir, f), { force: true, recursive: true });
    const verwaist = inhalte().filter((d) => !bekannt.has(d));
    if (verwaist.length > VERWAIST_START_MAX) {
      db.close();
      throw new Error("Die Dateiablage " + dir + " enthält " + verwaist.length + " Inhalte ohne Eintrag im Verzeichnis (verzeichnis.sqlite) – " +
        "eher eine unvollständige Wiederherstellung als abgebrochene Uploads. Start verweigert, damit nichts verloren geht: die Sicherung " +
        "vollständig wiederherstellen (Verzeichnis und Inhalte aus demselben Stand).");
    }
    if (verwaist.length) {
      const ziel = join(dir, "verwaist"), jetzt = uhr();
      mkdirSync(ziel, { recursive: true, mode: 0o700 });
      for (const d of verwaist) renameSync(join(objDir, d), join(ziel, jetzt + "-" + d.replace("/", "")));
      log("Dateiablage: " + verwaist.length + " Inhalt(e) ohne Eintrag nach verwaist/ verschoben (nach 14 Tagen gelöscht).");
    }
  }
  // verwaist/ nach der Frist leeren – beim Öffnen und täglich (ein Dienst läuft oft wochenlang ohne Neustart)
  const fristPruefen = () => {
    const ziel = join(dir, "verwaist"), jetzt = uhr();
    let namen = [];
    try { namen = readdirSync(ziel); } catch { return; }
    for (const f of namen) {
      const m = VERWAIST_RE.exec(f);
      if (m && jetzt - Number(m[1]) > VERWAIST_MS) { try { unlinkSync(join(ziel, f)); } catch {} }
    }
  };
  if (aufraeumen) fristPruefen();
  const taeglich = setInterval(fristPruefen, 24 * 3600e3);
  if (taeglich.unref) taeglich.unref();

  const objekt = (r) => ({
    key: r.key, version: r.datei.replace("/", ""), size: Number(r.groesse), etag: r.etag, httpEtag: '"' + r.etag + '"',
    uploaded: new Date(Number(r.hochgeladen)), httpMetadata: r.typ ? { contentType: r.typ } : {}, customMetadata: {}, checksums: { md5: r.etag }, storageClass: "Standard",
    writeHttpMetadata: (h) => { if (r.typ) h.set("content-type", r.typ); },
  });

  /* Listeneintrag wie R2 (ohne Körper und ohne Fassung) */
  const eintrag = (r) => ({ key: r.key, size: Number(r.groesse), etag: r.etag, httpEtag: '"' + r.etag + '"', uploaded: new Date(Number(r.hochgeladen)),
    httpMetadata: r.typ ? { contentType: r.typ } : {}, customMetadata: {}, checksums: { md5: r.etag }, storageClass: "Standard" });

  async function put(key, wert, opts = {}) {
    pruefeOffen();
    pruefeSchluessel(key);
    const typ = opts && opts.httpMetadata && typeof opts.httpMetadata.contentType === "string" ? opts.httpMetadata.contentType : null;
    const name = randomBytes(16).toString("hex"), datei = name.slice(0, 2) + "/" + name, tmp = join(tmpDir, name);
    const md5 = createHash("md5");
    let groesse = 0, fh = null;
    try {
      fh = await open(tmp, "wx", 0o600);
      for await (const b of stuecke(wert)) {
        if (!b.byteLength) continue;
        md5.update(b); groesse += b.byteLength;
        let at = 0;
        while (at < b.byteLength) { const { bytesWritten } = await fh.write(b, at, b.byteLength - at); at += bytesWritten; }
      }
      await fh.sync();
      await fh.close(); fh = null;
      await mkdir(join(objDir, name.slice(0, 2)), { recursive: true, mode: 0o700 });
      await rename(tmp, join(objDir, datei));
      try { const d = await open(join(objDir, name.slice(0, 2)), "r"); try { await d.sync(); } finally { await d.close(); } } catch {}
    } catch (e) {
      if (fh) { try { await fh.close(); } catch {} }
      try { await unlink(tmp); } catch {}
      throw e;
    }
    // eintragen (synchron – kein anderes put dazwischen), danach die bisherige Fassung entfernen
    if (!offen) { try { await unlink(join(objDir, datei)); } catch {} throw new Error("Die Dateiablage ist geschlossen."); }
    const etag = md5.digest("hex"), jetzt = uhr();
    let alt;
    db.exec("BEGIN IMMEDIATE");
    try {
      alt = q.eins.get(key);
      q.setzen.run(key, datei, groesse, jetzt, typ, etag);
      if (alt && alt.datei !== datei) q.vormerken.run(alt.datei, alt.groesse, jetzt);
      db.exec("COMMIT");
    } catch (e) { try { db.exec("ROLLBACK"); } catch {} try { await unlink(join(objDir, datei)); } catch {} throw e; }
    if (alt && alt.datei !== datei) await entsorgen(alt.datei, alt.groesse);
    return objekt({ key, datei, groesse, hochgeladen: jetzt, typ, etag });
  }

  /* Körper als Datenstrom: die Datei wird erst beim ersten Lesen geöffnet (ein nie gelesener Körper hält keine Datei offen) */
  function koerper(datei, start, laenge) {
    let fh = null, pos = start, rest = laenge;
    const schliessen = async () => { const f = fh; fh = null; if (f) { try { await f.close(); } catch {} } };
    return new ReadableStream({
      async pull(ctrl) {
        try {
          if (rest <= 0) { await schliessen(); ctrl.close(); return; }
          if (!fh) fh = await open(datei, "r");
          const n = Math.min(STUECK, rest), buf = new Uint8Array(n);
          const { bytesRead } = await fh.read(buf, 0, n, pos);
          if (!bytesRead) { await schliessen(); ctrl.error(new Error("Datei kürzer als erwartet.")); return; }
          pos += bytesRead; rest -= bytesRead;
          ctrl.enqueue(bytesRead === n ? buf : buf.subarray(0, bytesRead));
          if (rest <= 0) { await schliessen(); ctrl.close(); }
        } catch (e) { await schliessen(); ctrl.error(e); }
      },
      cancel: schliessen,
    }, { highWaterMark: 0 });
  }

  async function get(key, opts = {}) {
    pruefeOffen();
    pruefeSchluessel(key);
    const r = q.eins.get(key);
    const p = r && pfad(r.datei);
    if (!r || !p || !existsSync(p)) return null;
    const size = Number(r.groesse);
    let start = 0, laenge = size, range;
    const rg = opts && opts.range;
    if (rg) {
      if (rg.suffix !== undefined) { const s = Number(rg.suffix); if (!Number.isInteger(s) || s < 0) throw new RangeError("Ungültiger Bereich."); laenge = Math.min(s, size); start = size - laenge; range = { suffix: s }; }
      else {
        const off = rg.offset === undefined ? 0 : Number(rg.offset);
        if (!Number.isInteger(off) || off < 0 || off > size) throw new RangeError("Ungültiger Bereich.");
        const len = rg.length === undefined ? size - off : Number(rg.length);
        if (!Number.isInteger(len) || len < 0) throw new RangeError("Ungültiger Bereich.");
        start = off; laenge = Math.min(len, size - off); range = { offset: off, length: laenge };
      }
    }
    const o = objekt(r);
    const body = koerper(p, start, laenge);
    let benutzt = false;
    const lies = async () => { if (benutzt) throw new TypeError("Der Körper wurde schon gelesen."); benutzt = true; return new Uint8Array(await new Response(body).arrayBuffer()); };
    return Object.assign(o, {
      body, range,
      get bodyUsed() { return benutzt; },
      arrayBuffer: async () => (await lies()).buffer,
      bytes: lies,
      text: async () => new TextDecoder().decode(await lies()),
      json: async () => JSON.parse(new TextDecoder().decode(await lies())),
      blob: async () => new Blob([await lies()], r.typ ? { type: r.typ } : {}),
    });
  }

  async function head(key) {
    pruefeOffen();
    pruefeSchluessel(key);
    const r = q.eins.get(key);
    return r && pfad(r.datei) ? objekt(r) : null;
  }

  async function del(keys) {
    pruefeOffen();
    const liste = Array.isArray(keys) ? keys : [keys];
    if (liste.length > LISTE_MAX) throw new TypeError("delete: höchstens 1 000 Schlüssel je Aufruf.");
    liste.forEach(pruefeSchluessel);
    const weg = [];
    db.exec("BEGIN IMMEDIATE");
    try {
      const jetzt = uhr();
      for (const k of liste) { const r = q.eins.get(k); if (r) { q.weg.run(k); q.vormerken.run(r.datei, r.groesse, jetzt); weg.push(r); } }
      db.exec("COMMIT");
    } catch (e) { try { db.exec("ROLLBACK"); } catch {} throw e; }
    for (const r of weg) await entsorgen(r.datei, r.groesse);
  }

  async function list(opts = {}) {
    pruefeOffen();
    const o = opts || {};
    if (o.delimiter) throw new TypeError("list: delimiter wird nicht unterstützt.");
    const prefix = o.prefix === undefined || o.prefix === null ? "" : String(o.prefix);
    const limit = o.limit === undefined ? LISTE_MAX : Math.min(LISTE_MAX, Math.max(1, Math.floor(Number(o.limit)) || LISTE_MAX));
    let nach = "";
    if (o.cursor) { nach = unb64u(o.cursor); if (!nach) throw new TypeError("list: ungültiger cursor."); }
    if (o.startAfter && String(o.startAfter) > nach) nach = String(o.startAfter);
    const rows = q.liste.all(prefix, prefix + ENDE, nach, limit + 1).filter((r) => r.key.startsWith(prefix));
    const truncated = rows.length > limit, objects = rows.slice(0, limit).map(eintrag);
    const out = { objects, truncated, delimitedPrefixes: [] };
    if (truncated) out.cursor = b64u(objects[objects.length - 1].key);
    return out;
  }

  const close = () => {
    if (!offen) return;
    offen = false;
    clearInterval(taeglich);
    for (const p of [...spaeter.keys()]) { const x = spaeter.get(p); clearTimeout(x.t); if (loesche(p)) { try { q.entsorgt.run(x.datei); } catch {} } spaeter.delete(p); }
    imNachlauf = 0;
    try { db.close(); } catch {}
  };
  return { put, get, head, delete: del, list, close };
}

/* Nur für Tests (E2E mit E2E_LAUFZEIT=node): Gibt es zum Schlüssel einen nicht leeren Inhalt? Liest synchron, ohne die laufende Instanz zu stören. */
export function dateiVorhanden(dir, key) {
  const idx = join(dir, "verzeichnis.sqlite");
  if (!existsSync(idx)) return false;
  const db = new DatabaseSync(idx, { readOnly: true });
  try {
    db.exec("PRAGMA busy_timeout = 5000");
    const r = db.prepare("SELECT datei FROM objekte WHERE key=?").get(String(key));
    if (!r || !DATEI_RE.test(String(r.datei))) return false;
    const p = join(dir, "objekte", r.datei);
    return existsSync(p) && statSync(p).size > 0;
  } finally { db.close(); }
}
