// spiegel.mjs – der Spiegel des Altsystems auf dem Server (Paket 1.H7, ZIELBILD 9): eine Kopie aller Tabellen (mit den rowids der Quelle), der
// Dateien und der Live-Räume unter /var/lib/unterricks/umzug/altsystem/ (nur root). Probe- und endgültiger Umzug teilen ihn: Was ein früherer
// Lauf schon geholt hat und sich nicht geändert hat, wird nicht noch einmal geladen (Dateien nach Schlüssel, Größe und Prüfwert; Tabellen nach
// Zählung und Prüfwert aus „stand“). Jeder Schritt ist fortsetzbar: Fortschritt steht nach jeder Seite bzw. Datei in zustand.sqlite.
// Geöffnete Werte bleiben im Spiegel so, wie sie kamen – für den Server verschlüsselt (Umschlag „u1.…“); erst der Aufbau öffnet sie.
//
//   zustand.sqlite   kv (Lauf, Stand, Zähler), tabellen (Stand und Fortschritt je Tabelle), liste (Dateiliste des Laufs), dateien (geladene
//                    Dateien: Schlüssel → Größe, Prüfwert der Quelle, MD5, Name des Inhalts), raeume (im Lauf geholte Räume)
//   db.sqlite        Tabellen im Schema von worker/db.js
//   raeume.sqlite    Live-Räume im Format der Laufzeit (raeume.mjs)
//   inhalte/<ab>/<32 Hex>, tmp/   Dateiinhalte (Namen zufällig, nie aus dem Schlüssel gebildet)
import { DatabaseSync } from "node:sqlite";
import { serialize } from "node:v8";
import { createHash, randomBytes } from "node:crypto";
import { mkdirSync, existsSync, rmSync, renameSync, statSync, lstatSync, openSync, closeSync, writeSync, fsyncSync, createReadStream, statfsSync } from "node:fs";
import { join } from "node:path";
import { aggregatSql } from "../../worker/umzug.js";
import { oeffneRaumSpeicher } from "../laufzeit/raeume.mjs";
import { UmzugFehler } from "./abruf.mjs";
import { UMSCHLAG_RE } from "./protokoll.mjs";
import { ident, NAME_RE, legeSchemaAn, neueDatenbank, spalten as spaltenVon, rowidSpalte, eigenerOrdner, raumId } from "./daten.mjs";

export const GEOEFFNET = { lessons: ["parent_sealed"], colleague_links: ["sealed"] };
export const DATEI_MAX = 5 * 1024 ** 3;       // größte Datei (R2: 5 GB je Objekt)
export const RESERVE = 2 * 1024 ** 3;         // so viel Platz bleibt auf der Platte frei
export const RAUM_MAX_BYTES = 256 * 1024 * 1024;   // größter Raum-Speicher (echte liegen bei wenigen MB)
export const RAUM_MAX_ALTER_MS = 24 * 3600e3;   // Probe-Lauf: ein unveränderter Raum wird nach so langer Zeit trotzdem neu geholt
export const DATEI_GEAENDERT_MAX = 3;         // so viele Läufe hintereinander darf eine Datei beim Laden „geändert“ sein (Probe bei laufendem Altsystem)
const INHALT_RE = /^[0-9a-f]{2}\/[0-9a-f]{32}$/;
const ID_RE = /^[0-9a-f]{16}$/;

/** Spiegel öffnen (anlegen). dir: Ordner des Spiegels → {z (zustand.sqlite), db (db.sqlite), dir, schliessen()} */
export function oeffneSpiegel(dir) {
  eigenerOrdner(dir);
  for (const d of ["inhalte", "tmp"]) eigenerOrdner(join(dir, d));
  const z = neueDatenbank(join(dir, "zustand.sqlite"));
  z.exec(`CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS tabellen (name TEXT PRIMARY KEY, spalten TEXT, zeilen INTEGER, bis INTEGER, bytes INTEGER, fp INTEGER, nach INTEGER NOT NULL DEFAULT 0, fertig INTEGER NOT NULL DEFAULT 0, lauf TEXT);
    CREATE TABLE IF NOT EXISTS liste (key TEXT PRIMARY KEY, groesse INTEGER NOT NULL, etag TEXT, hochgeladen INTEGER, typ TEXT);
    CREATE TABLE IF NOT EXISTS dateien (key TEXT PRIMARY KEY, groesse INTEGER NOT NULL, etag TEXT, hochgeladen INTEGER, typ TEXT, md5 TEXT NOT NULL, inhalt TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS raeume (lesson TEXT PRIMARY KEY, lauf TEXT NOT NULL, eintraege INTEGER NOT NULL, zeile TEXT, geholt INTEGER);`);
  const neu = !existsSync(join(dir, "db.sqlite"));
  const db = neueDatenbank(join(dir, "db.sqlite"));
  if (neu) legeSchemaAn(db);
  const r = oeffneRaumSpeicher(join(dir, "raeume.sqlite"));
  const kv = {
    get: (k) => { const x = z.prepare("SELECT v FROM kv WHERE k = ?").get(k); return x ? JSON.parse(x.v) : null; },
    set: (k, v) => { z.prepare("INSERT INTO kv(k, v) VALUES(?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").run(k, JSON.stringify(v)); },
  };
  return { dir, z, db, r, kv, inhaltPfad: (inhalt) => (INHALT_RE.test(String(inhalt)) ? join(dir, "inhalte", inhalt) : null),
    schliessen() { for (const x of [z, db, r]) { try { x.close(); } catch {} } } };
}

const tx = (db, fn) => { db.exec("BEGIN IMMEDIATE"); try { const r = fn(); db.exec("COMMIT"); return r; } catch (e) { try { db.exec("ROLLBACK"); } catch {} throw e; } };
const pruefeFrist = (frist, jetzt) => { if (frist && jetzt() > frist) throw new UmzugFehler("frist", { weiter: jetzt() }); };

/* ---------- Tabellen ---------- */

/** Wert aus der Antwort → Wert für SQLite. offen: Spalte mit geöffneten Werten; pflicht: NOT NULL. → [wert, nichtLesbar] */
function wertAus(v, offen, pflicht) {
  if (v === null || typeof v === "number" || typeof v === "string") {
    if (offen && v !== null) throw new UmzugFehler("wert");   // ein geöffneter Wert kommt nur als Umschlag – nie im Klartext
    if (typeof v === "number" && !Number.isFinite(v)) throw new UmzugFehler("wert");
    return [v, 0];
  }
  if (v && typeof v === "object" && !Array.isArray(v)) {
    const k = Object.keys(v).sort().join(",");
    if (k === "b64" && typeof v.b64 === "string" && !offen) return [Buffer.from(v.b64, "base64url"), 0];
    if (offen && k === "umzug" && typeof v.umzug === "string" && UMSCHLAG_RE.test(v.umzug)) return [v.umzug, 0];
    if (offen && k === "fehler,umzug" && v.umzug === null && v.fehler === "nicht_lesbar") return [pflicht ? "" : null, 1];
  }
  throw new UmzugFehler("wert");
}

/** Eine Tabelle seitenweise holen (ab nach) und in den Spiegel schreiben. → Zahl der Anfragen */
async function holeTabelle({ abruf, sp, name, nach, frist, jetzt }) {
  const info = sp.db.prepare("SELECT name, \"notnull\" AS nn FROM pragma_table_info(?)").all(name);
  const zielNamen = new Set(info.map((s) => s.name)), pflicht = new Set(info.filter((s) => s.nn).map((s) => s.name));
  const alias = rowidSpalte(sp.db, name), offen = GEOEFFNET[name] || [];
  let anfragen = 0, spalten = null, stmt = null;
  for (;;) {
    pruefeFrist(frist, jetzt);
    const d = await abruf.json("tabelle/" + name, nach ? { nach } : null); anfragen++;
    if (d.tabelle !== name || !Array.isArray(d.spalten) || !Array.isArray(d.zeilen) || !(d.weiter === null || Number.isSafeInteger(d.weiter))) throw new UmzugFehler("antwort");
    if (!spalten) {
      spalten = d.spalten;
      if (!spalten.length || spalten.some((s) => typeof s !== "string" || !zielNamen.has(s))) throw new UmzugFehler("schema_abweichung");
      const gemerkt = sp.z.prepare("SELECT spalten FROM tabellen WHERE name = ?").get(name);
      if (gemerkt && gemerkt.spalten && gemerkt.spalten !== JSON.stringify(spalten) && nach) throw new UmzugFehler("schema_abweichung");
      sp.z.prepare("UPDATE tabellen SET spalten = ? WHERE name = ?").run(JSON.stringify(spalten), name);
      const cols = (alias ? [] : ["rowid"]).concat(spalten.map(ident));
      stmt = sp.db.prepare("INSERT OR REPLACE INTO " + ident(name) + " (" + cols.join(", ") + ") VALUES (" + cols.map(() => "?").join(", ") + ")");
    } else if (JSON.stringify(d.spalten) !== JSON.stringify(spalten)) throw new UmzugFehler("schema_abweichung");
    let nichtLesbar = 0, letzte = nach;
    const zeilen = d.zeilen.map((z) => {
      if (!Array.isArray(z) || z.length !== spalten.length + 1 || !Number.isSafeInteger(z[0]) || z[0] <= letzte) throw new UmzugFehler("antwort");
      letzte = z[0];
      const werte = spalten.map((s, i) => { const [w, n] = wertAus(z[i + 1], offen.includes(s), pflicht.has(s)); nichtLesbar += n; return w; });
      if (alias && werte[spalten.indexOf(alias)] !== z[0]) throw new UmzugFehler("antwort");
      return alias ? werte : [z[0], ...werte];
    });
    const weiter = d.weiter;
    if (weiter !== null && weiter < letzte) throw new UmzugFehler("antwort");
    tx(sp.db, () => { for (const w of zeilen) stmt.run(...w); });
    // Fortschritt erst nach dem Schreiben (bricht es dazwischen ab, wird die Seite noch einmal geholt – INSERT OR REPLACE)
    if (nichtLesbar) sp.kv.set("nichtLesbar:" + name, (sp.kv.get("nichtLesbar:" + name) || 0) + nichtLesbar);
    sp.z.prepare("UPDATE tabellen SET nach = ?, fertig = ? WHERE name = ?").run(weiter ?? letzte, weiter === null ? 1 : 0, name);
    if (weiter === null) return anfragen;
    nach = weiter;
  }
}

/** Zählung einer Tabelle im Spiegel – dieselbe SQL-Abfrage wie „stand“ im Altsystem */
export function zaehleTabelle(db, name, spalten) {
  const r = db.prepare(aggregatSql(name, spalten)).get();
  return { zeilen: Number(r.n) || 0, bis: r.bis == null ? 0 : Number(r.bis), bytes: r.bytes == null ? null : Math.round(Number(r.bytes)), fp: r.fp == null ? (r.bytes == null ? null : 0) : Number(r.fp) };
}
const gleich = (a, b) => a && b && a.zeilen === b.zeilen && a.bis === b.bis && a.bytes === b.bytes && a.fp === b.fp;

/**
 * Alle Tabellen des Stands in den Spiegel holen. voll: jede Tabelle in diesem Lauf mindestens einmal neu (endgültiger Umzug); sonst nur geänderte
 * (und settings immer). → {anfragen, geholt}
 */
export async function holeTabellen({ abruf, sp, stand, voll, frist, jetzt }) {
  const lauf = sp.kv.get("lauf");
  const namen = Object.keys(stand.tabellen || {}).sort();
  const vorhanden = new Set(sp.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name));
  for (const n of namen) if (!NAME_RE.test(n) || !vorhanden.has(n) || n === "locks") throw new UmzugFehler("schema_abweichung");
  let anfragen = 0, geholt = 0;
  for (const name of namen) {
    const s = stand.tabellen[name];
    const g = sp.z.prepare("SELECT * FROM tabellen WHERE name = ?").get(name);
    const unveraendert = g && g.fertig && gleich(g, s) && name !== "settings";
    if (unveraendert && (!voll || g.lauf === lauf)) continue;
    // Fortsetzen nur innerhalb desselben Stands der Tabelle (sonst von vorn)
    const fortsetzen = g && !g.fertig && gleich(g, s) && g.nach > 0;
    if (!fortsetzen) {
      tx(sp.db, () => sp.db.exec("DELETE FROM " + ident(name)));
      sp.kv.set("nichtLesbar:" + name, 0);
      sp.z.prepare("INSERT INTO tabellen(name, zeilen, bis, bytes, fp, nach, fertig) VALUES(?, ?, ?, ?, ?, 0, 0) ON CONFLICT(name) DO UPDATE SET zeilen = excluded.zeilen, bis = excluded.bis, bytes = excluded.bytes, fp = excluded.fp, nach = 0, fertig = 0")
        .run(name, s.zeilen, s.bis, s.bytes, s.fp);
    }
    geholt++;
    if (s.zeilen === 0) { sp.z.prepare("UPDATE tabellen SET fertig = 1, lauf = ?, spalten = coalesce(spalten, ?) WHERE name = ?").run(lauf, JSON.stringify(spaltenVon(sp.db, name).map((x) => x.name)), name); continue; }
    const g2 = sp.z.prepare("SELECT nach FROM tabellen WHERE name = ?").get(name);
    anfragen += await holeTabelle({ abruf, sp, name, nach: g2.nach || 0, frist, jetzt });
    sp.z.prepare("UPDATE tabellen SET lauf = ? WHERE name = ?").run(lauf, name);
  }
  // Tabellen, die die Quelle nicht (mehr) hat, sind im Spiegel leer
  for (const t of vorhanden) if (!t.startsWith("sqlite_") && !Object.hasOwn(stand.tabellen, t)) { tx(sp.db, () => sp.db.exec("DELETE FROM " + ident(t))); sp.z.prepare("DELETE FROM tabellen WHERE name = ?").run(t); }
  // Folgezähler der Tabellen mit AUTOINCREMENT (eine Kennung wird nie zweimal vergeben)
  for (const [t, seq] of Object.entries(stand.sequenzen || {})) {
    if (!vorhanden.has(t) || !Number.isSafeInteger(seq)) continue;
    const da = sp.db.prepare("SELECT seq FROM sqlite_sequence WHERE name = ?").get(t);
    if (!da) sp.db.prepare("INSERT INTO sqlite_sequence(name, seq) VALUES(?, ?)").run(t, seq);
    else if (Number(da.seq) < seq) sp.db.prepare("UPDATE sqlite_sequence SET seq = ? WHERE name = ?").run(seq, t);
  }
  return { anfragen, geholt };
}

/** Spiegel gegen den Stand prüfen → Namen der Tabellen, deren Zählung oder Prüfwert abweicht */
export function pruefeTabellen(sp, stand) {
  const ab = [];
  for (const [name, s] of Object.entries(stand.tabellen || {})) {
    const g = sp.z.prepare("SELECT spalten FROM tabellen WHERE name = ?").get(name);
    const spalten = g && g.spalten ? JSON.parse(g.spalten) : null;
    const z = zaehleTabelle(sp.db, name, s.bytes == null ? null : spalten);
    if (!(z.zeilen === s.zeilen && z.bis === s.bis && (s.bytes == null || (z.bytes === s.bytes && z.fp === s.fp)))) ab.push(name);
  }
  return ab;
}

/* ---------- Dateien ---------- */

const keyOk = (k) => typeof k === "string" && k.length > 0 && Buffer.byteLength(k) <= 1024 && !/[\u0000-\u001f]/.test(k);

/** Dateiliste des Altsystems vollständig in „liste“ holen (fortsetzbar über den gespeicherten Cursor) → Zahl der Anfragen */
export async function holeListe({ abruf, sp, frist, jetzt }) {
  let anfragen = 0;
  let cursor = sp.kv.get("listeCursor");
  if (sp.kv.get("listeFertig") === sp.kv.get("lauf")) return 0;
  if (sp.kv.get("listeLauf") !== sp.kv.get("lauf")) { sp.z.exec("DELETE FROM liste"); cursor = null; sp.kv.set("listeLauf", sp.kv.get("lauf")); }
  const ins = sp.z.prepare("INSERT OR REPLACE INTO liste(key, groesse, etag, hochgeladen, typ) VALUES(?, ?, ?, ?, ?)");
  for (;;) {
    pruefeFrist(frist, jetzt);
    const d = await abruf.json("dateien", cursor ? { nach: cursor } : null); anfragen++;
    if (!Array.isArray(d.dateien) || !(d.weiter === null || (typeof d.weiter === "string" && d.weiter.length <= 4096))) throw new UmzugFehler("antwort");
    tx(sp.z, () => {
      for (const x of d.dateien) {
        if (!Array.isArray(x) || x.length !== 5 || !keyOk(x[0]) || !Number.isSafeInteger(x[1]) || x[1] < 0 || x[1] > DATEI_MAX) throw new UmzugFehler("antwort");
        ins.run(x[0], x[1], typeof x[2] === "string" ? x[2].slice(0, 80) : null, Number.isSafeInteger(x[3]) ? x[3] : null, typeof x[4] === "string" ? x[4].slice(0, 200) : null);
      }
      sp.kv.set("listeCursor", d.weiter);
    });
    if (d.weiter === null) { sp.kv.set("listeFertig", sp.kv.get("lauf")); return anfragen; }
    cursor = d.weiter;
  }
}

/**
 * Weicht die vollständige Dateiliste vom Stand ab (Zahl oder Bytes)? Hat „stand“ nicht alle Dateien gezählt (vollstaendig: false – er liest nur
 * die ersten Seiten der R2-Liste), werden genauso viele Einträge vom Anfang der Liste verglichen: R2 listet nach Schlüssel in Byte-Reihenfolge,
 * dieselbe Reihenfolge wie ORDER BY key (BINARY) in SQLite. Was dahinter liegt, prüft dann nur der Abgleich jeder Datei mit der Liste.
 */
export function dateienGeaendert(sp, stand) {
  const d = stand.dateien || {};
  const r = d.vollstaendig === false
    ? sp.z.prepare("SELECT count(*) AS n, total(groesse) AS b FROM (SELECT groesse FROM liste ORDER BY key LIMIT ?)").get(d.anzahl)
    : sp.z.prepare("SELECT count(*) AS n, total(groesse) AS b FROM liste").get();
  return Number(r.n) !== d.anzahl || Math.round(Number(r.b)) !== d.bytes;
}

const md5Teil = (p) => new Promise((ok, nein) => { const h = createHash("md5"); createReadStream(p).on("data", (b) => h.update(b)).on("error", nein).on("end", () => ok(h)); });
const etagMd5 = (e) => (typeof e === "string" && /^"?[0-9a-f]{32}"?$/.test(e) ? e.replace(/"/g, "") : null);

/** Eine Datei laden (fortsetzbar: eine angefangene Zwischendatei wird ab ihrem Ende weitergeladen) → {md5, inhalt, anfragen} oder null (fehlt) */
async function ladeDatei({ abruf, sp, x, jetzt }) {
  const tmp = join(sp.dir, "tmp", createHash("sha256").update(x.key).digest("hex").slice(0, 40));
  let ab = 0, h = createHash("md5");
  try { const st = lstatSync(tmp); if (st.isFile() && st.size <= x.groesse) { ab = st.size; h = await md5Teil(tmp); } else rmSync(tmp, { force: true }); } catch {}
  // schon vollständig geladen (Abbruch vor dem Umbenennen): ohne Anfrage abschließen – aber nur, wenn der Prüfwert der Liste (MD5) es bestätigt;
  // sonst von vorn (ein Abruf ab dem Ende der Datei bliebe ohne Inhalt)
  if (ab > 0 && ab === x.groesse) {
    const md5 = h.digest("hex");
    if (etagMd5(x.etag) === md5) return ablegen(sp, tmp, md5);
    rmSync(tmp, { force: true }); ab = 0; h = createHash("md5");
  }
  const res = await abruf.strom("datei", { schluessel: x.key, ab: ab || undefined });
  if (!res) { rmSync(tmp, { force: true }); return null; }
  if (Number(res.headers.get("x-umzug-groesse")) !== x.groesse || Number(res.headers.get("x-umzug-ab")) !== ab) { try { await res.body?.cancel(); } catch {} rmSync(tmp, { force: true }); throw new UmzugFehler("datei_geaendert"); }
  const fd = openSync(tmp, ab ? "a" : "w", 0o600);
  let n = ab;
  try {
    for await (const b of res.body) {
      n += b.byteLength;
      if (n > x.groesse) throw new UmzugFehler("datei_groesse");
      h.update(b);
      let at = 0; while (at < b.byteLength) at += writeSync(fd, b, at, b.byteLength - at);
    }
    fsyncSync(fd);
  } catch (e) { closeSync(fd); if (e instanceof UmzugFehler) { rmSync(tmp, { force: true }); throw e; } throw new UmzugFehler("netz", { weiter: jetzt() + 60e3 }); }
  closeSync(fd);
  if (n !== x.groesse) { rmSync(tmp, { force: true }); throw new UmzugFehler("datei_groesse"); }
  const md5 = h.digest("hex"), soll = etagMd5(x.etag);
  if (soll && soll !== md5) { rmSync(tmp, { force: true }); throw new UmzugFehler("datei_pruefwert"); }
  return ablegen(sp, tmp, md5);
}

/* geladene Zwischendatei unter neuem Zufallsnamen zu den Inhalten → {md5, inhalt} */
function ablegen(sp, tmp, md5) {
  const name = randomBytes(16).toString("hex"), inhalt = name.slice(0, 2) + "/" + name;
  mkdirSync(join(sp.dir, "inhalte", name.slice(0, 2)), { recursive: true, mode: 0o700 });
  renameSync(tmp, join(sp.dir, "inhalte", inhalt));
  return { md5, inhalt };
}

/** Dateien abgleichen: nur laden, was neu ist oder sich geändert hat; Weggefallenes entfernen → {anfragen, geladen, bytes, entfernt} */
export async function holeDateien({ abruf, sp, frist, jetzt, platzFrei = (p) => { const f = statfsSync(p); return f.bavail * f.bsize; } }) {
  let anfragen = 0, geladen = 0, bytes = 0, entfernt = 0;
  // weggefallen: im Spiegel, nicht mehr in der Liste
  for (const r of sp.z.prepare("SELECT d.key, d.inhalt FROM dateien d LEFT JOIN liste l ON l.key = d.key WHERE l.key IS NULL").all()) {
    const p = sp.inhaltPfad(r.inhalt); if (p) rmSync(p, { force: true });
    sp.z.prepare("DELETE FROM dateien WHERE key = ?").run(r.key); entfernt++;
  }
  const offen = () => sp.z.prepare("SELECT l.* FROM liste l LEFT JOIN dateien d ON d.key = l.key WHERE d.key IS NULL OR d.groesse <> l.groesse OR coalesce(d.etag, '') <> coalesce(l.etag, '') OR coalesce(d.hochgeladen, -1) <> coalesce(l.hochgeladen, -1) ORDER BY l.key").all();
  const zuLaden = offen();
  const brauche = zuLaden.reduce((s, x) => s + x.groesse, 0);
  if (platzFrei(sp.dir) < brauche + RESERVE) throw new UmzugFehler("platte");
  for (const x of zuLaden) {
    pruefeFrist(frist, jetzt);
    let r = null, versuch = 0;
    for (;;) {
      try { r = await ladeDatei({ abruf, sp, x, jetzt }); anfragen++; break; }
      catch (e) {
        anfragen++;
        if (e instanceof UmzugFehler && e.weiter) throw e;
        if (++versuch < 2) continue;
        // im laufenden Altsystem überschrieben (Material neu gedruckt, Foto neu hochgeladen): Liste neu holen und fortsetzen – höchstens
        // DATEI_GEAENDERT_MAX Läufe hintereinander, dann endgültig (eingefroren ändert sich nichts; dann ist etwas kaputt)
        if (e instanceof UmzugFehler && (e.klasse === "datei_geaendert" || e.klasse === "datei_pruefwert")) {
          const folge = (Number(sp.kv.get("dateiGeaendertFolge")) || 0) + 1;
          sp.kv.set("dateiGeaendertFolge", folge);
          if (folge <= DATEI_GEAENDERT_MAX) { sp.kv.set("listeFertig", null); sp.kv.set("listeLauf", null); throw new UmzugFehler(e.klasse, { weiter: jetzt() + 60e3 }); }
        }
        throw e;
      }
    }
    const alt = sp.z.prepare("SELECT inhalt FROM dateien WHERE key = ?").get(x.key);
    if (!r) {   // zwischen Liste und Laden gelöscht – fällt weg (zeigt der Bericht als Abweichung)
      sp.z.prepare("DELETE FROM liste WHERE key = ?").run(x.key);
      if (alt) { const p = sp.inhaltPfad(alt.inhalt); if (p) rmSync(p, { force: true }); sp.z.prepare("DELETE FROM dateien WHERE key = ?").run(x.key); }
      sp.kv.set("fehlteBeimLaden", (sp.kv.get("fehlteBeimLaden") || 0) + 1);
      continue;
    }
    sp.z.prepare("INSERT OR REPLACE INTO dateien(key, groesse, etag, hochgeladen, typ, md5, inhalt) VALUES(?, ?, ?, ?, ?, ?, ?)").run(x.key, x.groesse, x.etag, x.hochgeladen, x.typ, r.md5, r.inhalt);
    if (alt && alt.inhalt !== r.inhalt) { const p = sp.inhaltPfad(alt.inhalt); if (p) rmSync(p, { force: true }); }
    geladen++; bytes += x.groesse;
  }
  sp.kv.set("dateiGeaendertFolge", 0);
  return { anfragen, geladen, bytes, entfernt };
}

/** Inhalte des Spiegels gegen ihre Einträge prüfen (Größe und MD5). Ein beschädigter Inhalt fällt aus dem Spiegel (der nächste Lauf lädt ihn
 *  neu); dieser Lauf zählt ihn als Fehler. → Zahl der Fehler */
export async function pruefeInhalte(sp) {
  let fehler = 0;
  for (const r of sp.z.prepare("SELECT key, groesse, md5, inhalt FROM dateien").all()) {
    const p = sp.inhaltPfad(r.inhalt);
    let st = null; try { st = p && lstatSync(p); } catch {}
    let kaputt = !st || !st.isFile() || st.size !== r.groesse;
    if (!kaputt) { try { kaputt = (await md5Teil(p)).digest("hex") !== r.md5; } catch { kaputt = true; } }   // nicht lesbar zählt als beschädigt
    if (!kaputt) continue;
    fehler++;
    if (p) { try { rmSync(p, { recursive: true, force: true }); } catch {} }
    sp.z.prepare("DELETE FROM dateien WHERE key = ?").run(r.key);
  }
  return fehler;
}

/* ---------- Live-Räume ---------- */

/**
 * Räume der Sitzungen in den Spiegel holen (je Raum mindestens eine Anfrage). alle: jeden Raum in diesem Lauf einmal (endgültiger Umzug); sonst
 * (Probe) nur Räume neuer oder geänderter Sitzungen und solche, die vor über maxAlterMs zuletzt geholt wurden – ein Raum ändert sich auch, ohne
 * dass seine Zeile in lessons es zeigt; die Probe nimmt dafür einen bis zu einen Tag alten Stand in Kauf. Im Lauf schon geholte übersprungen
 * (Fortsetzen). Antwortet das Altsystem „raum_fehlt“ (Sitzung inzwischen gelöscht), fällt der Raum weg und zählt in kv „raeumeFehlten“.
 * → {anfragen, mitInhalt, uebersprungen, fehlten}
 */
export async function holeRaeume({ abruf, sp, frist, jetzt, alle = false, maxAlterMs = RAUM_MAX_ALTER_MS }) {
  const lauf = sp.kv.get("lauf");
  let anfragen = 0, uebersprungen = 0, fehlten = 0;
  // Fingerabdruck jeder Zeile von lessons (ohne den Umschlag parent_sealed – der ist bei jedem Abruf neu verschlüsselt)
  const ohne = new Set(GEOEFFNET.lessons || []);
  const lessons = [];
  for (const z of sp.db.prepare("SELECT * FROM lessons ORDER BY id").iterate()) {
    const h = createHash("sha256");
    for (const [k, v] of Object.entries(z)) if (!ohne.has(k)) h.update(k + "\u0000" + (v instanceof Uint8Array ? "b:" + Buffer.from(v).toString("base64") : JSON.stringify(v)) + "\n");
    lessons.push([z.id, h.digest("hex").slice(0, 32)]);
  }
  const bekannt = new Set(lessons.map(([id]) => id));
  const put = sp.r.prepare("INSERT INTO werte(raum, schluessel, wert) VALUES(?, ?, ?)");
  for (const [id, zeile] of lessons) {
    if (!ID_RE.test(String(id))) continue;
    const g = sp.z.prepare("SELECT lauf, zeile, geholt FROM raeume WHERE lesson = ?").get(id);
    if (g && g.lauf === lauf) continue;
    if (!alle && g && g.zeile === zeile && Number.isSafeInteger(g.geholt) && jetzt() - g.geholt < maxAlterMs) { uebersprungen++; continue; }
    pruefeFrist(frist, jetzt);
    const eintraege = [];
    let nach = null, wecker = null, erste = true, bytes = 0, fehlt = false;
    for (;;) {
      let d;
      try { d = await abruf.json("raum/" + id, nach ? { nach } : null); anfragen++; }
      catch (e) { if (!(e instanceof UmzugFehler) || e.klasse !== "antwort_raum_fehlt") throw e; anfragen++; fehlt = true; break; }
      if (!Array.isArray(d.eintraege) || !(d.weiter === null || typeof d.weiter === "string")) throw new UmzugFehler("antwort");
      if (erste) { wecker = Number.isSafeInteger(d.wecker) ? d.wecker : null; erste = false; }
      for (const e of d.eintraege) {
        if (!Array.isArray(e) || e.length !== 2 || typeof e[0] !== "string" || Buffer.byteLength(e[0]) > 2048 || e[1] === undefined) throw new UmzugFehler("antwort");
        bytes += Buffer.byteLength(e[0]) + Buffer.byteLength(JSON.stringify(e[1]) || "");
        if (bytes > RAUM_MAX_BYTES) throw new UmzugFehler("zu_gross");   // ein Raum liegt im Arbeitsspeicher, bevor er geschrieben wird
        eintraege.push(e);
      }
      if (!d.weiter) break;
      if (nach !== null && d.weiter <= nach) throw new UmzugFehler("antwort");
      nach = d.weiter;
    }
    const rid = raumId(id);
    if (fehlt) {   // Sitzung zwischen dem Abruf der Tabellen und dem des Raums gelöscht: Raum fällt weg, der Bericht zeigt es als Änderung
      tx(sp.r, () => { for (const t of ["werte", "wecker"]) sp.r.prepare("DELETE FROM " + t + " WHERE raum = ?").run(rid); sp.r.prepare("DELETE FROM raeume WHERE id = ?").run(rid); });
      sp.z.prepare("DELETE FROM raeume WHERE lesson = ?").run(id);
      sp.kv.set("raeumeFehlten", (sp.kv.get("raeumeFehlten") || 0) + 1);
      fehlten++;
      continue;
    }
    tx(sp.r, () => {
      sp.r.prepare("DELETE FROM werte WHERE raum = ?").run(rid);
      sp.r.prepare("DELETE FROM wecker WHERE raum = ?").run(rid);
      sp.r.prepare("DELETE FROM raeume WHERE id = ?").run(rid);
      if (eintraege.length || wecker !== null) sp.r.prepare("INSERT INTO raeume(id, name) VALUES(?, ?)").run(rid, id);
      for (const [k, v] of eintraege) put.run(rid, k, serialize(v));
      if (wecker !== null) sp.r.prepare("INSERT INTO wecker(raum, zeit, versuche) VALUES(?, ?, 0)").run(rid, wecker);
    });
    sp.z.prepare("INSERT OR REPLACE INTO raeume(lesson, lauf, eintraege, zeile, geholt) VALUES(?, ?, ?, ?, ?)").run(id, lauf, eintraege.length, zeile, jetzt());
  }
  // Räume von Sitzungen, die es nicht mehr gibt
  for (const r of sp.r.prepare("SELECT id, name FROM raeume").all()) {
    if (!bekannt.has(r.name)) tx(sp.r, () => { for (const t of ["werte", "wecker"]) sp.r.prepare("DELETE FROM " + t + " WHERE raum = ?").run(r.id); sp.r.prepare("DELETE FROM raeume WHERE id = ?").run(r.id); });
  }
  for (const r of sp.z.prepare("SELECT lesson FROM raeume").all()) if (!bekannt.has(r.lesson)) sp.z.prepare("DELETE FROM raeume WHERE lesson = ?").run(r.lesson);
  const mitInhalt = Number(sp.r.prepare("SELECT count(DISTINCT raum) AS n FROM werte").get().n);
  return { anfragen, mitInhalt, uebersprungen, fehlten };
}
