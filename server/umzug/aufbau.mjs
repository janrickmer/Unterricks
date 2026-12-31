// aufbau.mjs – baut aus einer Quelle (Spiegel des Altsystems oder stimmiger Abzug der Instanz „live“) ein vollständiges Datenverzeichnis im Format
// der Laufzeit (db.sqlite, raeume.sqlite, dateien/) – neben der laufenden Instanz, getauscht wird erst nach der Prüfung (tausch.mjs).
//
// Für jedes Ziel: locks leer, settings „mcp“ (Konnektor-Schlüssel) und „storage_used“ (wird neu berechnet) nicht übernommen.
// Ziel „live“ (aus dem Spiegel): geöffnete Werte (Eltern- und Kollegiums-Links) aus ihrem Umschlag nehmen und mit dem SETTINGS_SECRET der Instanz
//   neu versiegeln; settings „ai“ = eigener Dienst bei OVHcloud ohne Schlüssel (E24, Modelle aus E13/E14).
// Ziel „test“ (entschärfen, E22, E28, ZIELBILD 6): siehe ENTSCHAERFEN – Zugänge gelöscht, jede Sitzung bekommt einen neuen Code, Papierkorb und
//   Podcasts samt Dateien gelöscht; die Zeile teacher bleibt leer (der Testzugang der Instanz kommt beim Tausch hinein).
// Inhalte der Dateiablage werden kopiert (Byte für Byte, MD5 gegen den Prüfwert der Quelle), nie hart verknüpft: Die Instanz bekommt eigene Dateien – sie gehören danach ihrem Benutzer, und eine
// geteilte Datei könnte über die Testinstanz den Spiegel verändern.
import { DatabaseSync } from "node:sqlite";
import { randomBytes, createHash } from "node:crypto";
import { constants, mkdirSync, rmSync, existsSync, openSync, closeSync, fstatSync, readSync, writeSync, fsyncSync } from "node:fs";
import { join } from "node:path";
import { abzugDatenbank } from "../sicherung/abzug.mjs";
import { oeffneDateien } from "../laufzeit/dateien.mjs";
import { oeffneRaumSpeicher } from "../laufzeit/raeume.mjs";
import { sealSecret, openSecret, generateCode } from "../../worker/lib.js";
import { UmzugFehler } from "./abruf.mjs";
import { oeffneUmschlag } from "./protokoll.mjs";
import { ident, eigenerOrdner, legeSchemaAn, neueDatenbank, tabellen } from "./daten.mjs";

/** KI-Einstellung für „live“ nach dem Umzug (E24, E12–E14): eigener Dienst bei OVHcloud, ohne Schlüssel (die Lehrkraft tippt ihn ein) */
export const OVH_BASIS = "https://oai.endpoints.kepler.ai.cloud.ovh.net/v1";
export const KI_LIVE = Object.freeze({
  keys: {}, custom: { base: OVH_BASIS },
  tasks: Object.fromEntries([["planning", "DeepSeek-V4.1-Flash-1017"], ["ideas", "DeepSeek-V4.1-Flash-1017"], ["material", "DeepSeek-V4.1-Flash-1017"],
    ["portal", "DeepSeek-V4.1-Flash-1017"], ["feibeitsblatt", "DeepSeek-V4.1-Flash-1017"], ["erklaeren", "gemma-4-26b-a4b"]].map(([t, m]) => [t, { provider: "custom", model: m }])),
  fallbacks: [],
});

/** Settings, die nie übernommen werden (jedes Ziel) */
export const NIE_SETTINGS = ["mcp", "storage_used"];
/**
 * Entschärfen (Ziel „test“): was gelöscht bzw. geleert wird. Aus der Paketdatei, ergänzt um die Prüfung des Schemas (Ergebnis von 1.H7,
 * LANDKARTE 18): Zugänge sind dort nur diese – alle übrigen Spalten sind Inhalte. Signierte Links (Downloads, Folien, Live-Tickets, Beamer-Schlüssel)
 * hängen am SETTINGS_SECRET der Instanz und gelten auf der Testinstanz ohnehin nicht. Jede Tabelle und Spalte des Schemas ist im Test
 * „server-umzug-schema“ als Inhalt oder Zugang eingeordnet – eine neue scheitert dort, bis jemand entschieden hat. Von settings gehen nur die
 * Schlüssel aus settingsErlaubt hinüber (heute mcp, ai, fb_link, storage_used weg; ein später dazukommender Schlüssel auch).
 */
export const ENTSCHAERFEN = {
  leeren: ["teacher", "teacher_tokens", "trusted_devices", "beamer_pairs", "student_devices", "student_access", "colleague_links", "trash", "podcasts", "locks", "wippe_shares"],
  spalten: [["lessons", "parent_hash"], ["lessons", "parent_sealed"], ["units", "revise"]],
  settingsErlaubt: ["subjects"],
  dateiPraefixe: ["trash/", "podcast/"],
};

const tx = (db, fn) => { db.exec("BEGIN IMMEDIATE"); try { const r = fn(); db.exec("COMMIT"); return r; } catch (e) { try { db.exec("ROLLBACK"); } catch {} throw e; } };
const parse = (s, d) => { try { const v = JSON.parse(s); return v ?? d; } catch { return d; } };
const zaehle = (db, t) => Number(db.prepare("SELECT count(*) AS n FROM " + ident(t)).get().n);

/** Dateien, die mit dem Papierkorb und den Podcasts gehen (aus der Datenbank der Quelle, bevor ihre Zeilen gelöscht werden) → {schluessel: Set, praefixe: []} */
function papierkorbDateien(db) {
  const schluessel = new Set(), praefixe = [...ENTSCHAERFEN.dateiPraefixe];
  const lessons = new Set(db.prepare("SELECT id FROM lessons").all().map((r) => r.id));
  for (const t of db.prepare("SELECT kind, lesson_id, lesson_ids, r2_keys FROM trash").all()) {
    if (t.kind === "lesson" || t.kind === "unit") {
      for (const lid of parse(t.lesson_ids, [])) if (typeof lid === "string" && /^[0-9a-f]{16}$/.test(lid) && !lessons.has(lid)) praefixe.push("l/" + lid + "/");
    } else {
      for (const k of parse(t.r2_keys, [])) if (typeof k === "string" && t.lesson_id && k.startsWith("l/" + t.lesson_id + "/")) schluessel.add(k);
    }
  }
  for (const p of db.prepare("SELECT r2_key FROM podcasts").all()) if (typeof p.r2_key === "string") schluessel.add(p.r2_key);
  return { schluessel, praefixe };
}

/** Neue, eindeutige Sitzungscodes – keiner gleich einem bisherigen (ein alter Code darf nie wieder in eine Sitzung führen) → Zahl */
function neueCodes(db) {
  const alt = new Set(db.prepare("SELECT code FROM lessons").all().map((r) => r.code));
  const ids = db.prepare("SELECT rowid AS r FROM lessons ORDER BY rowid").all().map((x) => x.r);
  const vergeben = new Set();
  tx(db, () => {
    db.exec("UPDATE lessons SET code = '~' || rowid");   // vorübergehend eindeutig (UNIQUE)
    const set = db.prepare("UPDATE lessons SET code = ? WHERE rowid = ?");
    for (const r of ids) {
      let c;
      do { c = generateCode(); } while (alt.has(c) || vergeben.has(c));
      vergeben.add(c); set.run(c, r);
    }
  });
  return ids.length;
}

/**
 * Inhalt einer Datei kopieren, ohne einem Verweis zu folgen (O_NOFOLLOW; die Quelle kann der Ordner einer Instanz sein) und ohne auf eine Pipe zu
 * warten; nur eine reguläre Datei der erwarteten Größe. → MD5 (hex) oder null (fehlt, andere Art, andere Größe)
 */
function kopiereSicher(quelle, ziel, groesse) {
  let fd;
  try { fd = openSync(quelle, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK); } catch { return null; }
  let out = null;
  try {
    const st = fstatSync(fd);
    if (!st.isFile() || st.size !== groesse) return null;
    out = openSync(ziel, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL, 0o600);
    const h = createHash("md5"), b = Buffer.allocUnsafe(1024 * 1024);
    let n = 0;
    for (;;) {
      const r = readSync(fd, b, 0, b.length, null);
      if (!r) break;
      n += r;
      if (n > groesse) throw new Error("groesse");
      h.update(b.subarray(0, r));
      let at = 0; while (at < r) at += writeSync(out, b, at, r - at);
    }
    if (n !== groesse) throw new Error("groesse");
    fsyncSync(out);
    return h.digest("hex");
  } catch {
    if (out !== null) { try { closeSync(out); } catch {} out = null; rmSync(ziel, { force: true }); }
    return null;
  } finally { closeSync(fd); if (out !== null) closeSync(out); }
}

/** Geöffnete Werte einer Spalte neu versiegeln (Ziel „live“, Quelle Spiegel) → {n, nichtLesbar} */
async function neuVersiegeln(db, tabelle, spalte, privat, geheimnis) {
  let n = 0, nichtLesbar = 0;
  const zeilen = db.prepare("SELECT rowid AS r, " + ident(spalte) + " AS v FROM " + ident(tabelle) + " WHERE " + ident(spalte) + " IS NOT NULL").all();
  const neu = [];
  for (const z of zeilen) {
    if (z.v === "") { nichtLesbar++; continue; }   // schon in der Quelle nicht lesbar (zeigt der Bericht)
    let klar;
    try { klar = oeffneUmschlag(z.v, tabelle, spalte, z.r, privat); } catch { throw new UmzugFehler("umschlag"); }
    const s = await sealSecret(geheimnis, klar);
    if ((await openSecret(geheimnis, s)) !== klar) throw new UmzugFehler("versiegeln");
    neu.push([s, z.r]); n++;
  }
  const set = db.prepare("UPDATE " + ident(tabelle) + " SET " + ident(spalte) + " = ? WHERE rowid = ?");
  tx(db, () => { for (const [s, r] of neu) set.run(s, r); });
  return { n, nichtLesbar };
}

/**
 * Datenverzeichnis bauen. quelle: {db: Pfad, raeume: Pfad|null, dateien: () => [{key, groesse, hochgeladen, typ, md5, pfad}], art: "spiegel"|"instanz"};
 * neu: Zielordner (wird neu angelegt); ziel: "live"|"test"; geheimnis: SETTINGS_SECRET der Ziel-Instanz (nur live); privat: X25519 (nur live aus dem Spiegel).
 * → Kennzahlen (nur Zahlen)
 */
export async function baue({ quelle, neu, ziel, geheimnis = null, privat = null, jetzt = Date.now }) {
  if (ziel !== "live" && ziel !== "test") throw new Error("Ziel");
  rmSync(neu, { recursive: true, force: true });
  eigenerOrdner(neu);
  const k = { neueCodes: 0, versiegelt: 0, nichtLesbar: 0, dateien: 0, bytes: 0, dateienEntfernt: 0, dateienFehlend: 0 };
  // 1. Datenbank: stimmiger Abzug ohne locks, dann umformen
  abzugDatenbank(quelle.db, join(neu, "db.sqlite"), { ohne: ["locks"] });
  const db = new DatabaseSync(join(neu, "db.sqlite"));
  let weg = { schluessel: new Set(), praefixe: [] };
  try {
    db.exec("PRAGMA busy_timeout = 10000");
    const da = new Set(tabellen(db));
    db.prepare("DELETE FROM settings WHERE key IN (" + NIE_SETTINGS.map(() => "?").join(", ") + ")").run(...NIE_SETTINGS);
    if (ziel === "live") {
      if (quelle.art === "spiegel") {
        if (!privat || !geheimnis) throw new Error("Schlüssel fehlen");
        for (const [t, s] of [["lessons", "parent_sealed"], ["colleague_links", "sealed"]]) {
          const r = await neuVersiegeln(db, t, s, privat, geheimnis);
          k.versiegelt += r.n; k.nichtLesbar += r.nichtLesbar;
        }
      }
      db.prepare("INSERT INTO settings(key, value) VALUES('ai', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(JSON.stringify(KI_LIVE));
    } else {
      weg = papierkorbDateien(db);
      tx(db, () => {
        for (const t of ENTSCHAERFEN.leeren) if (da.has(t)) db.exec("DELETE FROM " + ident(t));
        for (const [t, s] of ENTSCHAERFEN.spalten) db.exec("UPDATE " + ident(t) + " SET " + ident(s) + " = NULL WHERE " + ident(s) + " IS NOT NULL");
        db.prepare("DELETE FROM settings WHERE key NOT IN (" + ENTSCHAERFEN.settingsErlaubt.map(() => "?").join(", ") + ")").run(...ENTSCHAERFEN.settingsErlaubt);
      });
      k.neueCodes = neueCodes(db);
    }
    db.exec("VACUUM");   // nichts Gelöschtes bleibt in freien Seiten stehen
  } finally { db.close(); }

  // 2. Live-Räume
  const rp = join(neu, "raeume.sqlite");
  if (quelle.raeume && existsSync(quelle.raeume)) abzugDatenbank(quelle.raeume, rp, { ohne: ["auftraege"] });
  const r = oeffneRaumSpeicher(rp);
  try {
    if (ziel === "test") {
      // Räume von Sitzungen, die es in der Kopie nicht gibt (Papierkorb), gehen mit
      const lessons = new Set();
      const d2 = new DatabaseSync(join(neu, "db.sqlite"), { readOnly: true });
      try { for (const x of d2.prepare("SELECT id FROM lessons").all()) lessons.add(x.id); } finally { d2.close(); }
      const fremd = r.prepare("SELECT id, name FROM raeume").all().filter((x) => !lessons.has(x.name)).map((x) => x.id);
      const alle = new Set(r.prepare("SELECT raum FROM werte UNION SELECT raum FROM wecker").all().map((x) => x.raum));
      for (const x of r.prepare("SELECT id FROM raeume").all()) alle.delete(x.id);
      tx(r, () => { for (const id of [...fremd, ...alle]) for (const t of ["werte", "wecker", "raeume"]) r.prepare("DELETE FROM " + t + " WHERE " + (t === "raeume" ? "id" : "raum") + " = ?").run(id); });
      try { r.exec("DELETE FROM auftraege"); } catch {}
    }
    r.exec("VACUUM");
  } finally { r.close(); }

  // 3. Dateiablage: leer anlegen (Schema der Laufzeit), dann Einträge und Kopien der Inhalte
  oeffneDateien(join(neu, "dateien"), { aufraeumen: false }).close();
  const v = new DatabaseSync(join(neu, "dateien", "verzeichnis.sqlite"));
  try {
    v.exec("PRAGMA busy_timeout = 10000");
    const ins = v.prepare("INSERT INTO objekte(key, datei, groesse, hochgeladen, typ, etag) VALUES(?, ?, ?, ?, ?, ?)");
    const entfernen = (key) => weg.schluessel.has(key) || weg.praefixe.some((p) => key.startsWith(p));
    let stapel = [];
    const schreiben = () => { if (stapel.length) tx(v, () => { for (const x of stapel) ins.run(...x); }); stapel = []; };
    for (const f of quelle.dateien()) {
      if (ziel === "test" && entfernen(f.key)) { k.dateienEntfernt++; continue; }
      const name = randomBytes(16).toString("hex"), datei = name.slice(0, 2) + "/" + name;
      mkdirSync(join(neu, "dateien", "objekte", name.slice(0, 2)), { recursive: true, mode: 0o700 });
      const zielDatei = join(neu, "dateien", "objekte", datei);
      const md5 = f.pfad ? kopiereSicher(f.pfad, zielDatei, f.groesse) : null;
      // fehlt die Quelle, hat sie eine andere Größe oder einen anderen Prüfwert (eine Instanz ersetzte die Datei gerade): nicht übernehmen – die
      // Prüfung meldet dann eine Abweichung, und es wird nicht getauscht. Ohne MD5 kein Vergleich, also auch keine Übernahme: Sonst könnte eine
      // Instanz, die ihr Verzeichnis selbst schreibt, root über einen Verweis eine fremde Datei gleicher Größe kopieren lassen.
      if (!md5 || !/^[0-9a-f]{32}$/.test(String(f.md5)) || md5 !== f.md5) { rmSync(zielDatei, { force: true }); k.dateienFehlend++; continue; }
      stapel.push([f.key, datei, f.groesse, Number.isSafeInteger(f.hochgeladen) ? f.hochgeladen : jetzt(), f.typ || null, md5]);
      k.dateien++; k.bytes += f.groesse;
      if (stapel.length >= 500) schreiben();
    }
    schreiben();
  } finally { v.close(); }
  return k;
}

/** Leeres Datenverzeichnis (nur Schema) – für den Verfall der Testkopie */
export function baueLeer(neu) {
  rmSync(neu, { recursive: true, force: true });
  eigenerOrdner(neu);
  const db = neueDatenbank(join(neu, "db.sqlite"));
  try { legeSchemaAn(db); } finally { db.close(); }
  oeffneRaumSpeicher(join(neu, "raeume.sqlite")).close();
  oeffneDateien(join(neu, "dateien"), { aufraeumen: false }).close();
}

/** Testzugang in die neue Datenbank (Zeile teacher, id = 1) */
export function setzeTestzugang(neu, t) {
  const db = new DatabaseSync(join(neu, "db.sqlite"));
  try {
    db.exec("DELETE FROM teacher");
    if (t) db.prepare("INSERT INTO teacher(id, username, salt, iterations, auth_hash, created_at, updated_at) VALUES(1, ?, ?, ?, ?, ?, ?)")
      .run(t.username, t.salt, t.iterations, t.auth_hash, t.created_at, t.updated_at);
  } finally { db.close(); }
}

export { zaehle as zaehleZeilen };
