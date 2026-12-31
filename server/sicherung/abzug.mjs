// abzug.mjs – stimmige Abzüge der Datenbanken und Zählungen eines Datenverzeichnisses (Paket 1.H6, ZIELBILD 8). Gemeinsam für die nächtliche
// Sicherung (Systemebene), den Download in der Instanz und die Wiederherstellung.
//
// Abzug: „VACUUM INTO“ über eine eigene, nur lesende Verbindung – das Ergebnis ist ein in sich stimmiger Stand, auch wenn die Instanz
// währenddessen schreibt (WAL). Danach werden im Abzug die Tabellen geleert, die nie in eine Sicherung gehören (die Sperrliste `locks` mit
// Fehlversuchen samt IP-Kennungen, im Datei-Verzeichnis die Nachlauf-Liste `entsorgen`), und der Abzug wird neu verdichtet, damit von den
// gelöschten Zeilen nichts in freien Seiten stehen bleibt.
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, lstatSync, createReadStream, unlinkSync, constants } from "node:fs";
import { join } from "node:path";

// Datenbanken eines Datenverzeichnisses: Name im Archiv → relativer Pfad; dazu, was im Abzug geleert wird und was die Zählung übergeht
/** Name einer Datei der Ablage (wie dateien.mjs ihn vergibt): zwei Hex-Zeichen, Schrägstrich, 32 Hex-Zeichen – nie ein Pfad nach außen */
export const DATEI_NAME = /^[0-9a-f]{2}\/[0-9a-f]{32}$/;

/**
 * Datei der Ablage unter daten/dateien/objekte/ sicher erreichen: Name geprüft, kein Teil des Pfades ein Verweis (der Ordner gehört der Instanz,
 * gelesen wird als root). → Pfad oder null
 */
export function objektPfad(daten, datei) {
  if (!DATEI_NAME.test(String(datei))) return null;
  const teile = [join(daten, "dateien"), join(daten, "dateien", "objekte"), join(daten, "dateien", "objekte", datei.slice(0, 2))];
  try { for (const t of teile) if (!lstatSync(t).isDirectory()) return null; } catch { return null; }
  return join(daten, "dateien", "objekte", datei);
}
/** Lesestrom ohne Verweis am Ende (O_NOFOLLOW) und ohne auf eine Pipe zu warten */
export const leseStromSicher = (p) => createReadStream(p, { flags: constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK });

export const DATENBANKEN = [
  { name: "db.sqlite", ohne: ["locks", "wippe_shares"] },   // freigegebene Wippen: höchstens 14 Tage (E57), also nie in einer Sicherung
  { name: "raeume.sqlite", ohne: [], fluechtig: ["auftraege"] },          // Auftragsliste der Laufzeit ändert sich laufend (Zeitpunkte, Versuche)
  { name: "dateien/verzeichnis.sqlite", ohne: ["entsorgen"] },
];

const ident = (n) => '"' + String(n).replace(/"/g, '""') + '"';
const tabellen = (db) => db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map((r) => r.name);

/** Stimmiger Abzug einer SQLite-Datei nach ziel (darf nicht existieren); ohne: Tabellen, die im Abzug geleert werden */
export function abzugDatenbank(quelle, ziel, { ohne = [] } = {}) {
  if (existsSync(ziel)) throw new Error("Ziel des Abzugs gibt es schon.");
  const q = new DatabaseSync(quelle, { readOnly: true });
  try {
    q.exec("PRAGMA busy_timeout = 10000");
    q.prepare("VACUUM INTO ?").run(ziel);
  } finally { q.close(); }
  if (!ohne.length) return;
  const z = new DatabaseSync(ziel);
  try {
    const da = new Set(tabellen(z));
    let geaendert = false;
    for (const t of ohne) if (da.has(t)) { z.exec("DELETE FROM " + ident(t)); geaendert = true; }
    if (geaendert) z.exec("VACUUM");
  } finally { z.close(); }
}

/** Unversehrtheit einer SQLite-Datei (nur lesend): true/false */
export function datenbankHeil(pfad) {
  let db;
  try {
    db = new DatabaseSync(pfad, { readOnly: true });
    const r = db.prepare("PRAGMA integrity_check").all();
    return r.length === 1 && Object.values(r[0])[0] === "ok";
  } catch { return false; } finally { try { db?.close(); } catch {} }
}

/* Zeilen einer Tabelle in fester Reihenfolge in den Hash */
function hashTabelle(db, t, h) {
  const spalten = db.prepare("SELECT name FROM pragma_table_info(?)").all(t).map((r) => r.name);
  const ordnung = spalten.map((_, i) => String(i + 1)).join(", ") || "1";
  let n = 0;
  for (const z of db.prepare("SELECT * FROM " + ident(t) + " ORDER BY " + ordnung).iterate()) {
    n++;
    h.update(JSON.stringify(Object.values(z), (_, v) => (v instanceof Uint8Array ? "b:" + Buffer.from(v).toString("base64") : typeof v === "bigint" ? "n:" + v : v)) + "\n");
  }
  return n;
}

const md5Datei = (p) => new Promise((ok, nein) => {
  const h = createHash("md5");
  leseStromSicher(p).on("data", (b) => h.update(b)).on("error", nein).on("end", () => ok(h.digest("hex")));
});

/**
 * Zählungen und eine Gesamt-Prüfsumme eines Datenverzeichnisses (inhaltlich, nicht byteweise: ein Abzug und das Original ergeben dasselbe).
 * Prüft dabei jede Datei der Ablage gegen Größe und MD5 aus dem Verzeichnis. → {zaehlungen, pruefsumme, fehler: [Text]}
 * Die Zählungen enthalten nur Zahlen je Tabelle – keine Inhalte.
 */
export async function zaehle(daten, { dateienPruefen = true } = {}) {
  const zaehlungen = {}, fehler = [], h = createHash("sha256");
  for (const d of DATENBANKEN) {
    const p = join(daten, d.name);
    if (!existsSync(p)) { if (d.name === "db.sqlite") fehler.push("db.sqlite fehlt"); continue; }
    const db = new DatabaseSync(p, { readOnly: true });
    try {
      db.exec("PRAGMA busy_timeout = 10000");
      db.exec("BEGIN");   // ein Lesestand für alle Tabellen
      for (const t of tabellen(db)) {
        if (d.ohne.includes(t) || (d.fluechtig || []).includes(t)) continue;
        h.update("## " + d.name + "/" + t + "\n");
        zaehlungen[d.name.replace(/\.sqlite$/, "").replace("dateien/", "") + "." + t] = hashTabelle(db, t, h);
      }
      db.exec("COMMIT");
    } finally { db.close(); }
  }
  // Dateien der Ablage gegen das Verzeichnis prüfen
  const vp = join(daten, "dateien", "verzeichnis.sqlite");
  let objekte = 0, bytes = 0;
  if (existsSync(vp)) {
    const db = new DatabaseSync(vp, { readOnly: true });
    let zeilen;
    try { zeilen = db.prepare("SELECT datei, groesse, etag FROM objekte ORDER BY datei").all(); } finally { db.close(); }
    for (const z of zeilen) {
      objekte++; bytes += Number(z.groesse);
      const p = objektPfad(daten, z.datei);
      if (!p) { fehler.push("Dateiname ungültig"); continue; }
      let st = null;
      try { st = lstatSync(p); } catch {}
      if (!st || !st.isFile()) { fehler.push("Datei fehlt"); continue; }
      if (st.size !== Number(z.groesse)) { fehler.push("Dateigröße weicht ab"); continue; }
      if (dateienPruefen && (await md5Datei(p)) !== z.etag) fehler.push("Dateiinhalt weicht ab");
    }
  }
  zaehlungen.objekte = objekte; zaehlungen.bytes = bytes;
  return { zaehlungen, pruefsumme: h.digest("hex"), fehler };
}

/** Dateien der Ablage, auf die das Verzeichnis nicht (mehr) zeigt, löschen (nach einer Kette aus „ganz“ und „nur Neues“) → Zahl */
export function entferneUnbenutzte(daten) {
  const vp = join(daten, "dateien", "verzeichnis.sqlite"), od = join(daten, "dateien", "objekte");
  if (!existsSync(vp) || !existsSync(od)) return 0;
  const db = new DatabaseSync(vp, { readOnly: true });
  let bekannt;
  try { bekannt = new Set(db.prepare("SELECT datei FROM objekte").all().map((r) => r.datei)); } finally { db.close(); }
  let n = 0;
  for (const ab of readdirSync(od)) for (const f of readdirSync(join(od, ab))) {
    if (!bekannt.has(ab + "/" + f)) { unlinkSync(join(od, ab, f)); n++; }
  }
  return n;
}
