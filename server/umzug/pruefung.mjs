// pruefung.mjs – Prüfung eines gebauten Datenverzeichnisses gegen seine Quelle und der Prüfbericht für die Statusseite (Paket 1.H7, ZIELBILD 9,
// Teil C). Geprüft wird jede Tabelle (Zeilen und Inhalt, ausgenommen genau die Spalten, die der Aufbau ändert) und jede Datei (Größe und MD5 über
// abzug.zaehle). Der Bericht enthält nur Zahlen, Namen von Tabellen und Prüfsummen. Die Prüfsummen sind mit einem Schlüssel des Servers gebildet
// (HMAC, liegt nur unter /var/lib/unterricks/umzug/, root) – eine Prüfsumme über eine kleine Tabelle ließe sich sonst durch Raten umkehren.
import { DatabaseSync } from "node:sqlite";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { deserialize } from "node:v8";
import { zaehle as zaehleVerzeichnis } from "../sicherung/abzug.mjs";
import { ident, tabellen, neueDatenbank } from "./daten.mjs";
import { ENTSCHAERFEN, NIE_SETTINGS, KI_LIVE } from "./aufbau.mjs";

export const ALTE_ADRESSEN = ["unterricks.janrickmer.de", "unterricks.feindt.workers.dev"];
const BLOB = (_, v) => (v instanceof Uint8Array ? "b:" + Buffer.from(v).toString("base64") : typeof v === "bigint" ? "n:" + v : v);
const zeileText = (z) => JSON.stringify(Object.values(z), BLOB);
const oeffne = (p) => { const db = new DatabaseSync(p, { readOnly: true }); db.exec("PRAGMA busy_timeout = 10000"); return db; };

/** Zeilen einer Tabelle in fester Reihenfolge (rowid) in einen Hash; ohne: ausgenommene Spalten; wo: zusätzliche Bedingung → {n, h} */
export function hashTabelle(db, t, { ohne = [], wo = "", h = createHash("sha256") } = {}) {
  const sp = db.prepare("SELECT name FROM pragma_table_info(?)").all(t).map((r) => r.name).filter((s) => !ohne.includes(s));
  let n = 0;
  for (const z of db.prepare("SELECT rowid AS _r" + (sp.length ? ", " + sp.map(ident).join(", ") : "") + " FROM " + ident(t) + (wo ? " WHERE " + wo : "") + " ORDER BY rowid").iterate()) {
    n++; h.update(zeileText(z) + "\n");
  }
  return { n, h: h.digest("hex") };
}

/** Was der Aufbau je Ziel an einer Tabelle verändern darf → {ohne: Spalten, wo: Zeilen, die verglichen werden, leer: true} */
function regel(ziel, t) {
  const liste = (xs) => "key NOT IN (" + xs.map((x) => "'" + x + "'").join(", ") + ")";
  if (t === "locks") return { leer: true };
  if (ziel === "live") {
    if (t === "settings") return { wo: liste([...NIE_SETTINGS, "ai"]) };
    if (t === "lessons") return { ohne: ["parent_sealed"] };
    if (t === "colleague_links") return { ohne: ["sealed"] };
    return {};
  }
  if (ENTSCHAERFEN.leeren.includes(t)) return { leer: true };
  if (t === "settings") return { wo: "key IN (" + ENTSCHAERFEN.settingsErlaubt.map((x) => "'" + x + "'").join(", ") + ")" };
  const ohne = ENTSCHAERFEN.spalten.filter(([x]) => x === t).map(([, s]) => s);
  if (t === "lessons") ohne.push("code");
  return { ohne };
}

/**
 * Gebautes Verzeichnis neu gegen die Datenbank der Quelle prüfen. erwarteteDateien: Zahl der Dateien, die neu haben muss.
 * → {abweichungen: [Klasse], tabellen: [{name, alt, neu}], dateien: {anzahl, bytes}}
 */
export async function pruefeAufbau({ quelleDb, neu, ziel, erwarteteDateien = null, geheimnis = null }) {
  const ab = new Set(), tab = [];
  const q = oeffne(quelleDb), n = oeffne(join(neu, "db.sqlite"));
  try {
    const namen = [...new Set([...tabellen(q), ...tabellen(n)])].sort();
    const nDa = new Set(tabellen(n)), qDa = new Set(tabellen(q));
    for (const t of namen) {
      const alt = qDa.has(t) ? Number(q.prepare("SELECT count(*) AS c FROM " + ident(t)).get().c) : 0;
      const nz = nDa.has(t) ? Number(n.prepare("SELECT count(*) AS c FROM " + ident(t)).get().c) : 0;
      tab.push({ name: t, alt, neu: nz });
      if (!nDa.has(t)) { ab.add("tabelle_fehlt"); continue; }
      const r = regel(ziel, t);
      if (r.leer) { if (nz !== 0) ab.add("nicht_geleert"); continue; }
      if (!qDa.has(t)) { if (nz !== 0) ab.add("tabelle"); continue; }
      const a = hashTabelle(q, t, r), b = hashTabelle(n, t, r);
      if (a.n !== b.n || a.h !== b.h) ab.add("tabelle");
      if (!r.wo && alt !== nz) ab.add("zeilen");
    }
    // Folgezähler
    const seq = (db) => { try { return JSON.stringify(db.prepare("SELECT name, seq FROM sqlite_sequence ORDER BY name").all().map((x) => [x.name, Number(x.seq)])); } catch { return "[]"; } };
    if (seq(q) !== seq(n)) ab.add("folgezaehler");
    const settings = (db, k) => db.prepare("SELECT value FROM settings WHERE key = ?").get(k);
    if (ziel === "live") {
      for (const k of NIE_SETTINGS) if (settings(n, k)) ab.add("settings");
      const ai = settings(n, "ai");
      if (!ai || ai.value !== JSON.stringify(KI_LIVE)) ab.add("ki_einstellung");
      // die neu versiegelten Werte lassen sich mit dem Geheimnis der Instanz öffnen
      if (geheimnis) {
        const { openSecret } = await import("../../worker/lib.js");
        for (const [t, s] of [["lessons", "parent_sealed"], ["colleague_links", "sealed"]]) {
          for (const z of n.prepare("SELECT " + ident(s) + " AS v FROM " + ident(t) + " WHERE " + ident(s) + " IS NOT NULL AND " + ident(s) + " <> ''").all()) {
            try { await openSecret(geheimnis, z.v); } catch { ab.add("versiegelt"); break; }
          }
        }
      }
    } else {
      const fremd = Number(n.prepare("SELECT count(*) AS c FROM settings WHERE key NOT IN (" + ENTSCHAERFEN.settingsErlaubt.map(() => "?").join(", ") + ")").get(...ENTSCHAERFEN.settingsErlaubt).c);
      if (fremd) ab.add("nicht_entschaerft");
      for (const [t, s] of ENTSCHAERFEN.spalten) if (Number(n.prepare("SELECT count(*) AS c FROM " + ident(t) + " WHERE " + ident(s) + " IS NOT NULL").get().c)) ab.add("nicht_entschaerft");
      const alt = new Set(q.prepare("SELECT code FROM lessons").all().map((x) => x.code));
      const neuC = n.prepare("SELECT code FROM lessons").all().map((x) => x.code);
      if (neuC.some((c) => alt.has(c)) || new Set(neuC).size !== neuC.length || neuC.some((c) => !/^[A-Z0-9]{6}$/.test(c))) ab.add("sitzungscode");
      for (const p of ENTSCHAERFEN.dateiPraefixe) {
        const v = oeffne(join(neu, "dateien", "verzeichnis.sqlite"));
        try { if (Number(v.prepare("SELECT count(*) AS c FROM objekte WHERE substr(key, 1, ?) = ?").get(p.length, p).c)) ab.add("nicht_entschaerft"); } finally { v.close(); }
      }
    }
  } finally { q.close(); n.close(); }
  // jede Datei: Größe und MD5 gegen das Verzeichnis
  const z = await zaehleVerzeichnis(neu);
  if (z.fehler.length) ab.add("dateien");
  if (erwarteteDateien !== null && z.zaehlungen.objekte !== erwarteteDateien) ab.add("dateien_zahl");
  return { abweichungen: [...ab].sort(), tabellen: tab, dateien: { anzahl: z.zaehlungen.objekte, bytes: z.zaehlungen.bytes } };
}

/**
 * Raum-Speicher des gebauten Verzeichnisses gegen die Quelle: jeder Raum im neuen Verzeichnis muss Eintrag für Eintrag (Schlüssel und Wert) und
 * mit seinem Wecker gleich dem der Quelle sein; für „live“ müssen zudem alle Räume der Quelle da sein. → [Klasse]
 */
export function pruefeRaeume({ quelle, neu, ziel }) {
  const lies = (p) => {
    const m = new Map();
    if (!p || !existsSync(p)) return m;
    const db = oeffne(p);
    try {
      for (const r of db.prepare("SELECT id, name FROM raeume ORDER BY id").all()) m.set(r.id, { name: r.name, h: createHash("sha256") });
      for (const z of db.prepare("SELECT raum, schluessel, wert FROM werte ORDER BY raum, schluessel").iterate()) {
        if (!m.has(z.raum)) m.set(z.raum, { name: null, h: createHash("sha256") });
        m.get(z.raum).h.update(z.schluessel + "\u0000" + Buffer.from(z.wert).toString("base64") + "\n");
      }
      for (const z of db.prepare("SELECT raum, zeit FROM wecker ORDER BY raum").all()) {
        if (!m.has(z.raum)) m.set(z.raum, { name: null, h: createHash("sha256") });
        m.get(z.raum).h.update("wecker\u0000" + z.zeit + "\n");
      }
    } finally { db.close(); }
    return new Map([...m].map(([id, x]) => [id, x.name + "|" + x.h.digest("hex")]));
  };
  const a = lies(quelle), b = lies(join(neu, "raeume.sqlite")), ab = new Set();
  for (const [id, h] of b) if (a.get(id) !== h) ab.add("raeume");
  if (ziel === "live") for (const id of a.keys()) if (!b.has(id)) ab.add("raeume");
  return [...ab];
}

/* ---------- Bericht ---------- */

/** Schlüssel der Prüfsummen (32 Byte, root, 0600; einmal angelegt) */
export function berichtSchluessel(dir) {
  const p = join(dir, "berichtschluessel");
  if (!existsSync(p)) writeFileSync(p, randomBytes(32), { mode: 0o600, flag: "wx" });
  const k = readFileSync(p);
  if (k.length !== 32) throw new Error("Berichtschlüssel");
  return k;
}

/** Offene Umfragen, Sammlungen und Plenumsrunden im Raum-Speicher (noch nicht gesichert bzw. noch vorhanden) und Räume mit Inhalt */
export function offeneRunden(raeumePfad) {
  const out = { umfragen: 0, sammlungen: 0, plenum: 0, raeumeMitInhalt: 0 };
  if (!existsSync(raeumePfad)) return out;
  const r = oeffne(raeumePfad);
  try {
    out.raeumeMitInhalt = Number(r.prepare("SELECT count(DISTINCT raum) AS n FROM werte").get().n);
    for (const z of r.prepare("SELECT schluessel, wert FROM werte WHERE schluessel IN ('polls', 'collects', 'plenums')").iterate()) {
      let v; try { v = deserialize(z.wert); } catch { continue; }
      const eintraege = v && typeof v === "object" ? Object.values(v).filter((x) => x && typeof x === "object") : [];
      if (z.schluessel === "polls") out.umfragen += eintraege.filter((x) => x.saved !== true).length;
      else if (z.schluessel === "collects") out.sammlungen += eintraege.filter((x) => x.saved !== true).length;
      else out.plenum += eintraege.length;
    }
  } finally { r.close(); }
  return out;
}

/** Vorkommen der alten Adressen in gespeicherten Texten (alle Textspalten aller Tabellen; nur gezählt) */
export function alteAdressen(dbPfad) {
  const db = oeffne(dbPfad);
  let n = 0;
  try {
    for (const t of tabellen(db)) {
      for (const s of db.prepare("SELECT name FROM pragma_table_info(?)").all(t).map((r) => r.name)) {
        for (const a of ALTE_ADRESSEN) {
          const r = db.prepare("SELECT total((length(" + ident(s) + ") - length(replace(" + ident(s) + ", ?1, ''))) / length(?1)) AS n FROM " + ident(t) +
            " WHERE typeof(" + ident(s) + ") = 'text' AND instr(" + ident(s) + ", ?1) > 0").get(a);
          n += Math.round(Number(r.n) || 0);
        }
      }
    }
  } finally { db.close(); }
  return n;
}

/** Prüfsummen je Tabelle (HMAC) und über alle Dateien eines Verzeichnisses → {tabellen: {name: hex}, dateien: hex} */
export function pruefsummen(daten, schluessel) {
  const tab = {};
  const db = oeffne(join(daten, "db.sqlite"));
  try { for (const t of tabellen(db)) tab[t] = hashTabelle(db, t, { h: createHmac("sha256", schluessel) }).h; } finally { db.close(); }
  const h = createHmac("sha256", schluessel);
  const v = oeffne(join(daten, "dateien", "verzeichnis.sqlite"));
  try { for (const z of v.prepare("SELECT key, groesse, etag FROM objekte ORDER BY key").iterate()) h.update(z.key + "\u0000" + z.groesse + "\u0000" + z.etag + "\n"); } finally { v.close(); }
  return { tabellen: tab, dateien: h.digest("hex") };
}

/**
 * Vergleich mit dem letzten Lauf derselben Art: je Zeile (Tabelle, rowid) ein kurzer HMAC der Quelle (schluessel: berichtSchluessel – aus dem
 * Hash allein ließe sich ein kurzer Wert erraten), je Datei Schlüssel und MD5 – gespeichert (nur root) unter vergleichPfad.
 * → {zeilen, dateien} (geändert, hinzugekommen oder weggefallen) oder null beim ersten Lauf
 */
export function vergleiche({ vergleichPfad, quelleDb, dateien, schluessel, ohne = {} }) {
  const erster = !existsSync(vergleichPfad);
  const v = neueDatenbank(vergleichPfad);
  const q = oeffne(quelleDb);
  try {
    v.exec("CREATE TABLE IF NOT EXISTS zeilen (t TEXT NOT NULL, r INTEGER NOT NULL, h TEXT NOT NULL, neu INTEGER NOT NULL DEFAULT 1, PRIMARY KEY (t, r)) WITHOUT ROWID;" +
      "CREATE TABLE IF NOT EXISTS dateien (k TEXT PRIMARY KEY, h TEXT NOT NULL, neu INTEGER NOT NULL DEFAULT 1) WITHOUT ROWID;");
    let zeilen = 0, nDateien = 0;
    v.exec("BEGIN IMMEDIATE");
    try {
      v.exec("UPDATE zeilen SET neu = 0; UPDATE dateien SET neu = 0");
      const lies = v.prepare("SELECT h FROM zeilen WHERE t = ? AND r = ?"), setz = v.prepare("INSERT INTO zeilen(t, r, h, neu) VALUES(?, ?, ?, 1) ON CONFLICT(t, r) DO UPDATE SET h = excluded.h, neu = 1");
      for (const t of tabellen(q)) {
        for (const z of q.prepare("SELECT rowid AS _r, * FROM " + ident(t)).iterate()) {
          const zz = Object.hasOwn(ohne, t) ? Object.fromEntries(Object.entries(z).filter(([k]) => !ohne[t].includes(k))) : z;   // ohne: Umschläge (bei jedem Abruf neu)
          const h = createHmac("sha256", schluessel).update(zeileText(zz)).digest("hex").slice(0, 16);
          const alt = lies.get(t, z._r);
          if (!alt || alt.h !== h) zeilen++;
          setz.run(t, z._r, h);
        }
      }
      zeilen += Number(v.prepare("SELECT count(*) AS n FROM zeilen WHERE neu = 0").get().n);
      v.exec("DELETE FROM zeilen WHERE neu = 0");
      const liesD = v.prepare("SELECT h FROM dateien WHERE k = ?"), setzD = v.prepare("INSERT INTO dateien(k, h, neu) VALUES(?, ?, 1) ON CONFLICT(k) DO UPDATE SET h = excluded.h, neu = 1");
      for (const f of dateien) { const alt = liesD.get(f.key); if (!alt || alt.h !== String(f.md5)) nDateien++; setzD.run(f.key, String(f.md5)); }
      nDateien += Number(v.prepare("SELECT count(*) AS n FROM dateien WHERE neu = 0").get().n);
      v.exec("DELETE FROM dateien WHERE neu = 0");
      v.exec("COMMIT");
    } catch (e) { try { v.exec("ROLLBACK"); } catch {} throw e; }
    return erster ? null : { zeilen, dateien: nDateien };
  } finally { q.close(); v.close(); }
}
