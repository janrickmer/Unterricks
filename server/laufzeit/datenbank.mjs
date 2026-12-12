// datenbank.mjs – env.DB der Node-Laufzeit (Paket 1.H2): node:sqlite mit dem Verhalten von Cloudflare D1, das der Worker benutzt (LANDKARTE 2, 4, 15).
// Dieselbe Umsetzung dient den Unit-Tests (test/unit/fake-d1.mjs öffnet sie mit einer Datenbank im Arbeitsspeicher) – es gibt nur eine.
//
//   const db = oeffneDatenbank("/var/lib/unterricks/live/db.sqlite");   // oder ":memory:"
//   await db.prepare("SELECT … WHERE id=?1").bind(id).first();          // Zeile | null; first("spalte") → Wert
//   await db.prepare("INSERT …").bind(…).run();                         // {success, results, meta: {changes, last_row_id, size_after, …}}
//   await db.batch([st1, st2]);                                           // EINE Transaktion: scheitert eine Anweisung, gilt keine
//
// Wie D1: Rückgaben als einfache Objekte; true/false → 1/0; Fehler als „D1_ERROR: <Text von SQLite>: SQLITE_<Art>“ (der Worker erkennt
// „UNIQUE constraint failed“, „duplicate column name“ und – errorResponse – „D1|SQLITE“); meta.changes auch im Stapel; meta.size_after =
// Seitenzahl × Seitengröße (Speicheranzeige und Sperre, worker/files.js). Bewusst anders als D1: undefined wird als NULL gebunden (wie die
// frühere Test-Attrappe; D1 lehnte es ab) – ein Objekt als Wert wird dagegen abgelehnt (node:sqlite läse es sonst als benannte Parameter).
// node:sqlite arbeitet synchron: Ein Stapel läuft am Stück, keine andere Anfrage kommt dazwischen. Dateien laufen im WAL-Modus.
import { DatabaseSync } from "node:sqlite";

const INTERN = Symbol("anweisung");
const CACHE_MAX = 400;   // vorbereitete Anweisungen je Datenbank (gleicher SQL-Text → dieselbe Anweisung)
// Hauptcodes von SQLite (errcode & 0xff) → Name wie in D1-Meldungen
const ARTEN = { 1: "ERROR", 2: "INTERNAL", 3: "PERM", 4: "ABORT", 5: "BUSY", 6: "LOCKED", 7: "NOMEM", 8: "READONLY", 9: "INTERRUPT", 10: "IOERR", 11: "CORRUPT",
  12: "NOTFOUND", 13: "FULL", 14: "CANTOPEN", 15: "PROTOCOL", 17: "SCHEMA", 18: "TOOBIG", 19: "CONSTRAINT", 20: "MISMATCH", 21: "MISUSE", 23: "AUTH", 25: "RANGE", 26: "NOTADB" };

/* Fehler von node:sqlite in der Form von D1 (der ursprüngliche Fehler bleibt als cause) */
export function d1Fehler(e) {
  if (e && typeof e.message === "string" && /^D1_/.test(e.message)) return e;
  const msg = String(e && e.message ? e.message : e);
  const code = e && Number.isInteger(e.errcode) ? ARTEN[e.errcode & 0xff] : null;
  const err = new Error("D1_ERROR: " + msg + (code ? ": SQLITE_" + code : ""), { cause: e });
  return err;
}

/* Werte wie D1 binden: boolean → 0/1, undefined → NULL, ArrayBuffer → Bytes; Objekte (außer Bytes) lehnt D1 ab */
function wert(v) {
  if (v === undefined || v === null) return null;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (typeof v === "number" || typeof v === "string" || typeof v === "bigint") return v;
  if (v instanceof ArrayBuffer) return new Uint8Array(v);
  if (ArrayBuffer.isView(v)) return v;
  throw new Error("D1_TYPE_ERROR: Type '" + typeof v + "' not supported");   // nie den Wert: die Meldung landet im Protokoll
}
const zeile = (r) => (r ? { ...r } : null);   // node:sqlite liefert Objekte ohne Prototyp – D1 einfache Objekte

/**
 * Öffnet eine Datenbank. pfad: Datei (WAL, busy_timeout) oder ":memory:".
 * zaehler (nur Tests): {n} zählt jede ausgeführte Anweisung (eine Anweisung im Stapel einzeln); sizeAfter = Zahl setzt meta.size_after fest,
 * null lässt das Feld weg (wie eine ältere Laufzeit), undefined misst.
 */
export function oeffneDatenbank(pfad, { zaehler = null, busyMs = 5000 } = {}) {
  const raw = new DatabaseSync(pfad, { enableForeignKeyConstraints: true });
  const datei = pfad !== ":memory:" && pfad !== "";
  try {
    raw.exec("PRAGMA busy_timeout = " + Math.max(0, Math.floor(busyMs)));
    if (datei) {
      const jm = raw.prepare("PRAGMA journal_mode = WAL").get();
      if (!jm || String(jm.journal_mode).toLowerCase() !== "wal") throw new Error("WAL-Modus ließ sich nicht einschalten");
      raw.exec("PRAGMA synchronous = FULL");   // jede bestätigte Transaktion übersteht auch einen Stromausfall
    }
  } catch (e) { try { raw.close(); } catch {} throw d1Fehler(e); }

  const cache = new Map();
  const vorbereitet = (sql) => {
    let st = cache.get(sql);
    if (st) { cache.delete(sql); cache.set(sql, st); return st; }
    st = raw.prepare(sql);
    cache.set(sql, st);
    if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
    return st;
  };
  const seitenGroesse = Number(raw.prepare("PRAGMA page_size").get().page_size);
  const qSeiten = raw.prepare("PRAGMA page_count"), qAenderungen = raw.prepare("SELECT total_changes() AS n"), qZeile = raw.prepare("SELECT last_insert_rowid() AS n");
  const groesse = () => {
    if (zaehler && zaehler.sizeAfter !== undefined) return zaehler.sizeAfter;
    return Number(qSeiten.get().page_count) * seitenGroesse;
  };
  const mitGroesse = (m) => { const n = groesse(); return n === null ? m : { ...m, size_after: n }; };
  let offen = true;
  const pruefeOffen = () => { if (!offen) throw new Error("D1_ERROR: Die Datenbank ist geschlossen."); };

  /* eine Anweisung ausführen: alle Zeilen (auch RETURNING), Zahl der Änderungen, letzte Zeilennummer */
  const alle = (sql, args) => {
    pruefeOffen();
    if (zaehler) zaehler.n = (zaehler.n || 0) + 1;
    const t0 = performance.now();
    try {
      const st = vorbereitet(sql), vor = Number(qAenderungen.get().n);
      const rows = st.all(...args.map(wert));
      const changes = Number(qAenderungen.get().n) - vor;
      return { success: true, results: rows.map(zeile), meta: mitGroesse({ duration: performance.now() - t0, changes, changed_db: changes > 0, last_row_id: Number(qZeile.get().n) }) };
    } catch (e) { throw d1Fehler(e); }
  };
  const erste = (sql, args, spalte) => {
    pruefeOffen();
    if (zaehler) zaehler.n = (zaehler.n || 0) + 1;
    let r;
    try { r = zeile(vorbereitet(sql).get(...args.map(wert))); } catch (e) { throw d1Fehler(e); }
    if (spalte === undefined || spalte === null) return r;
    if (!r) return null;
    if (!Object.prototype.hasOwnProperty.call(r, spalte)) throw new Error("D1_COLUMN_NOTFOUND: Column not found (" + spalte + ")");
    return r[spalte];
  };

  const anweisung = (sql, args = []) => {
    const st = {
      bind: (...a) => anweisung(sql, a),
      first: async (spalte) => erste(sql, args, spalte),
      all: async () => alle(sql, args),
      run: async () => alle(sql, args),
      raw: async ({ columnNames = false } = {}) => {
        const r = alle(sql, args).results;
        const rows = r.map((x) => Object.values(x));
        return columnNames ? [r.length ? Object.keys(r[0]) : [], ...rows] : rows;
      },
    };
    Object.defineProperty(st, INTERN, { value: { sql, args, db: raw } });
    return st;
  };

  /* Stapel wie D1: eine Transaktion – scheitert eine Anweisung, wird alles zurückgenommen und der Fehler geworfen */
  const batch = async (liste) => {
    if (!Array.isArray(liste)) throw new TypeError("D1_ERROR: batch erwartet eine Liste von Anweisungen");
    const plan = liste.map((s) => (s && s[INTERN] && s[INTERN].db === raw ? s[INTERN] : null));
    if (plan.some((p) => !p)) throw new TypeError("D1_ERROR: batch erwartet Anweisungen dieser Datenbank (prepare)");
    if (!plan.length) return [];
    pruefeOffen();
    try { raw.exec("BEGIN IMMEDIATE"); } catch (e) { throw d1Fehler(e); }
    try {
      const out = plan.map((p) => alle(p.sql, p.args));
      raw.exec("COMMIT");
      return out;
    } catch (e) {
      try { raw.exec("ROLLBACK"); } catch {}
      throw d1Fehler(e);
    }
  };

  return {
    raw,
    counter: zaehler,
    prepare: (sql) => anweisung(String(sql)),
    batch,
    /* nur für die Laufzeit: Datenbank schließen (WAL wird dabei zurückgeschrieben) */
    close: () => { if (!offen) return; offen = false; cache.clear(); try { raw.close(); } catch {} },
  };
}
