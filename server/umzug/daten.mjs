// daten.mjs – kleine Helfer des Imports (Paket 1.H7): Schema der Laufzeit anlegen, Tabellen und Spalten nachsehen, Ordner sicher anlegen.
import { DatabaseSync } from "node:sqlite";
import { mkdirSync, lstatSync, chmodSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { SCHEMA, COLUMNS, INDEXES } from "../../worker/db.js";

export const ident = (n) => '"' + String(n).replace(/"/g, '""') + '"';
export const NAME_RE = /^[a-z][a-z0-9_]{0,40}$/;

/** Das Schema von worker/db.js in einer leeren Datenbank anlegen (dieselben Anweisungen wie ensureSchema – das hält eine Fassung je Prozess fest) */
export function legeSchemaAn(db) {
  for (const s of SCHEMA) db.exec(s);
  for (const t of [...new Set(COLUMNS.map((c) => c[0]))]) {
    const da = new Set(db.prepare("SELECT name FROM pragma_table_info(?)").all(t).map((r) => r.name));
    for (const [tab, col, def] of COLUMNS) if (tab === t && !da.has(col)) db.exec("ALTER TABLE " + ident(t) + " ADD COLUMN " + col + " " + def);
  }
  for (const s of INDEXES) db.exec(s);
}

/** Neue Datenbank-Datei im WAL-Modus (wie die Laufzeit) */
export function neueDatenbank(pfad) {
  const db = new DatabaseSync(pfad);
  db.exec("PRAGMA busy_timeout = 10000");
  db.prepare("PRAGMA journal_mode = WAL").get();
  return db;
}

export const tabellen = (db) => db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map((r) => r.name);
export const spalten = (db, t) => db.prepare("SELECT name, type, pk FROM pragma_table_info(?)").all(t);

/** Ist eine Spalte Stellvertreter der rowid (INTEGER PRIMARY KEY)? → ihr Name oder null */
export function rowidSpalte(db, t) {
  const pk = spalten(db, t).filter((s) => s.pk > 0);
  return pk.length === 1 && String(pk[0].type).toUpperCase() === "INTEGER" ? pk[0].name : null;
}

/** Ordner (nur root) anlegen bzw. prüfen: echter Ordner, kein Verweis, Rechte 0700 */
export function eigenerOrdner(pfad) {
  mkdirSync(pfad, { recursive: true, mode: 0o700 });
  const st = lstatSync(pfad);
  if (!st.isDirectory()) throw new Error("Kein Ordner: " + pfad);
  if ((st.mode & 0o777) !== 0o700) chmodSync(pfad, 0o700);
  return pfad;
}

export const leseJson = (p) => { try { return JSON.parse(readFileSync(p, "utf8")); } catch { return null; } };
export const sha256 = (x) => createHash("sha256").update(x).digest("hex");

/** SETTINGS_SECRET aus der Umgebungsdatei einer Instanz (/etc/unterricks/<instanz>.env, nur root liest sie ganz) */
export function geheimnisAus(envPfad) {
  const zeile = readFileSync(envPfad, "utf8").split("\n").find((z) => z.startsWith("SETTINGS_SECRET="));
  const s = zeile ? zeile.slice("SETTINGS_SECRET=".length).trim() : "";
  if (!/^[\x21-\x7e]{16,512}$/.test(s)) throw new Error("SETTINGS_SECRET fehlt");
  return s;
}

/** Raum-Kennung wie die Laufzeit (raeume.mjs, idFromName) */
export const raumId = (lessonId) => createHash("sha256").update("unterricks-live|" + String(lessonId)).digest("hex");
