// Vertrags-Tests: env.DB der Node-Laufzeit (server/laufzeit/datenbank.mjs, Paket 1.H2) verhält sich wie D1, soweit der Worker es braucht –
// und test/unit/fake-d1.mjs ist dieselbe Umsetzung (Arbeitsspeicher).
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { oeffneDatenbank } from "../../server/laufzeit/datenbank.mjs";
import { fakeD1 } from "./fake-d1.mjs";
import { ensureSchema, SCHEMA } from "../../worker/db.js";

const tmp = () => mkdtempSync(join(tmpdir(), "unterricks-db-"));
const MODUL = new URL("../../server/laufzeit/datenbank.mjs", import.meta.url).href;

for (const [name, neu] of [["Datei (WAL)", () => { const d = tmp(); return { db: oeffneDatenbank(join(d, "db.sqlite")), weg: () => rmSync(d, { recursive: true, force: true }) }; }],
  ["fake-d1 (Arbeitsspeicher)", () => ({ db: fakeD1(), weg: () => {} })]]) {
  test("Datenbank-Adapter, " + name + ": Stapel ist eine Transaktion, meta.changes, first, RETURNING, ON CONFLICT, json_each, Fehlertexte", async () => {
    const { db, weg } = neu();
    try {
      await db.prepare("CREATE TABLE t (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, n INTEGER NOT NULL DEFAULT 0, art TEXT)").run();
      await db.prepare("CREATE INDEX t_offen ON t(name) WHERE art = 'offen'").run();   // partieller Index (wie worker/db.js)
      // Stapel: die dritte Anweisung scheitert → keine Zeile der ersten beiden
      await assert.rejects(db.batch([
        db.prepare("INSERT INTO t(id, name) VALUES(?1, ?2)").bind(1, "a"),
        db.prepare("INSERT INTO t(id, name) VALUES(?1, ?2)").bind(2, "b"),
        db.prepare("INSERT INTO t(id, name) VALUES(?1, ?2)").bind(3, "a"),
      ]), (e) => /UNIQUE|constraint/i.test(e.message) && /^D1_ERROR: /.test(e.message) && /SQLITE_CONSTRAINT/.test(e.message));
      assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM t").first("n")), 0, "nichts geschrieben");
      // meta.changes auch im Stapel; SELECT im Stapel liefert Zeilen
      const r = await db.batch([
        db.prepare("INSERT INTO t(id, name, art) VALUES(1, 'a', 'offen'), (2, 'b', 'zu'), (3, 'c', 'offen')"),
        db.prepare("UPDATE t SET n = n + 1 WHERE art = ?1").bind("offen"),
        db.prepare("SELECT name FROM t WHERE art = 'offen' ORDER BY name"),
      ]);
      assert.equal(r.length, 3);
      assert.deepEqual(r.map((x) => x.meta.changes), [3, 2, 0]);
      assert.deepEqual(r[2].results, [{ name: "a" }, { name: "c" }]);
      assert.ok(r.every((x) => x.success === true && Array.isArray(x.results)));
      assert.equal(Object.getPrototypeOf(r[2].results[0]), Object.prototype, "einfache Objekte wie D1");
      // first: ohne Zeile null, mit Spalte der Wert, unbekannte Spalte wie D1 ein Fehler
      assert.equal(await db.prepare("SELECT * FROM t WHERE id = 99").first(), null);
      assert.equal(await db.prepare("SELECT * FROM t WHERE id = 99").first("name"), null);
      assert.equal(await db.prepare("SELECT name FROM t WHERE id = ?1").bind(2).first("name"), "b");
      await assert.rejects(db.prepare("SELECT name FROM t WHERE id = 2").first("gibtsnicht"), /D1_COLUMN_NOTFOUND/);
      // RETURNING (run und all), ON CONFLICT … DO UPDATE / DO NOTHING, INSERT OR IGNORE
      const ret = await db.prepare("INSERT INTO t(id, name) VALUES(4, 'd') RETURNING id, name").run();
      assert.deepEqual(ret.results, [{ id: 4, name: "d" }]); assert.equal(ret.meta.changes, 1); assert.equal(ret.meta.last_row_id, 4);
      const up = await db.prepare("INSERT INTO t(id, name) VALUES(4, 'd') ON CONFLICT(name) DO UPDATE SET n = n + 10 RETURNING n").all();
      assert.deepEqual(up.results, [{ n: 10 }]);
      assert.equal((await db.prepare("INSERT INTO t(id, name) VALUES(5, 'd') ON CONFLICT DO NOTHING").run()).meta.changes, 0);
      assert.equal((await db.prepare("INSERT OR IGNORE INTO t(id, name) VALUES(5, 'a')").run()).meta.changes, 0);
      // json_each/json_extract/json_valid/json_object
      const js = await db.prepare("SELECT name FROM t WHERE id IN (SELECT value FROM json_each(?1)) ORDER BY id").bind(JSON.stringify([1, 3])).all();
      assert.deepEqual(js.results.map((x) => x.name), ["a", "c"]);
      assert.equal(await db.prepare("SELECT json_extract(json_object('a', ?1), '$.a') AS v").bind(7).first("v"), 7);
      assert.equal(await db.prepare("SELECT json_valid(?1) AS v").bind("{x").first("v"), 0);
      // PRAGMA table_info über all() (ensureSchema liest damit die vorhandenen Spalten)
      const info = await db.prepare("PRAGMA table_info(t)").all();
      assert.deepEqual(info.results.map((x) => x.name), ["id", "name", "n", "art"]);
      assert.ok((await db.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name = 't_offen'").first()), "partieller Index angelegt");
      // doppelter Schlüssel außerhalb eines Stapels
      await assert.rejects(db.prepare("INSERT INTO t(id, name) VALUES(9, 'a')").run(), /UNIQUE constraint failed/);
      await assert.rejects(db.prepare("ALTER TABLE t ADD COLUMN art TEXT").run(), /duplicate column name/i);
      // Werte wie D1: true/false → 1/0, undefined → NULL; ein Objekt lehnt der Adapter ab (node:sqlite läse es sonst als benannte Parameter)
      await db.prepare("INSERT INTO t(id, name, n, art) VALUES(?1, ?2, ?3, ?4)").bind(10, "j", true, undefined).run();
      assert.deepEqual(await db.prepare("SELECT n, art FROM t WHERE id = 10").first(), { n: 1, art: null });
      await assert.rejects(db.prepare("SELECT ?1 AS v").bind({ a: 1 }).first(), /D1_TYPE_ERROR/);
      // Fehler aus SQLite tragen „D1“ bzw. „SQLITE“ – errorResponse im Worker meldet sie als db_unavailable
      await assert.rejects(db.prepare("SELECT * FROM gibtsnicht").all(), (e) => /^D1_ERROR: no such table/.test(e.message) && /D1|SQLITE/.test(e.message));
      // ein leerer Stapel, fremde Anweisungen
      assert.deepEqual(await db.batch([]), []);
      await assert.rejects(db.batch([{ all: async () => ({}) }]), /batch erwartet Anweisungen dieser Datenbank/);
    } finally { weg(); }
  });

  test("Datenbank-Adapter, " + name + ": meta.size_after wächst mit den Daten; das Schema des Workers lässt sich anlegen", async () => {
    const { db, weg } = neu();
    try {
      await db.prepare("CREATE TABLE g (id INTEGER PRIMARY KEY, x TEXT)").run();
      const a = (await db.prepare("SELECT COUNT(*) AS n FROM g").all()).meta.size_after;
      assert.ok(Number.isInteger(a) && a > 0, "size_after vorhanden");
      const big = "x".repeat(4000);
      await db.batch(Array.from({ length: 200 }, (_, i) => db.prepare("INSERT INTO g(id, x) VALUES(?1, ?2)").bind(i, big)));
      const b = (await db.prepare("SELECT 1").all()).meta.size_after;
      assert.ok(b > a + 200 * 4000 * 0.9, "size_after wächst mit den Daten (" + a + " → " + b + ")");
      const run = await db.prepare("DELETE FROM g WHERE id < 10").run();
      assert.equal(run.meta.changes, 10); assert.ok(run.meta.size_after > 0);
      // die Tabellen des Workers (ensureSchema samt nachträglicher Spalten und Indizes: eigener Test unten)
      for (const q of SCHEMA) await db.prepare(q).run();
      assert.ok((await db.prepare("PRAGMA table_info(lessons)").all()).results.length > 5);
    } finally { weg(); }
  });
}

test("Datenbank-Adapter: ensureSchema des Workers läuft gegen eine Datei (Stapel mit CREATE, ALTER als Transaktion)", async () => {
  const d = tmp(), db = oeffneDatenbank(join(d, "db.sqlite"));
  try {
    await ensureSchema(db);
    const t = (await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all()).results.map((x) => x.name);
    for (const n of ["settings", "teacher", "lessons", "files", "locks", "trash"]) assert.ok(t.includes(n), n);
  } finally { db.close(); rmSync(d, { recursive: true, force: true }); }
});

test("Datenbank-Adapter: WAL-Modus; ein harter Abbruch des Prozesses (SIGKILL) mitten in einer Transaktion schadet der Datei nicht", () => {
  const d = tmp(), file = join(d, "db.sqlite");
  try {
    const db = oeffneDatenbank(file);
    assert.equal(db.raw.prepare("PRAGMA journal_mode").get().journal_mode, "wal");
    db.close();
    // Kindprozess: 300 Zeilen in bestätigten Stapeln, dann ein großer offener Stapel – mitten darin tötet er sich selbst
    const code = `
      const { oeffneDatenbank } = await import(${JSON.stringify(MODUL)});
      const db = oeffneDatenbank(${JSON.stringify(file)});
      await db.prepare("CREATE TABLE IF NOT EXISTS k (id INTEGER PRIMARY KEY, x TEXT)").run();
      for (let i = 0; i < 3; i++) await db.batch(Array.from({ length: 100 }, (_, j) => db.prepare("INSERT INTO k(id, x) VALUES(?1, ?2)").bind(i * 100 + j, "fest")));
      db.raw.exec("BEGIN IMMEDIATE");
      for (let j = 0; j < 5000; j++) db.raw.prepare("INSERT INTO k(id, x) VALUES(?, ?)").run(1000 + j, "offen".repeat(50));
      process.kill(process.pid, "SIGKILL");`;
    const r = spawnSync(process.execPath, ["--input-type=module", "-e", code], { encoding: "utf8" });
    assert.equal(r.signal, "SIGKILL", "Kindprozess hart beendet: " + r.stderr);
    assert.ok(existsSync(file + "-wal"), "WAL-Datei vorhanden");
    const raw = new DatabaseSync(file);
    assert.equal(raw.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
    assert.equal(raw.prepare("SELECT COUNT(*) AS n FROM k").get().n, 300, "bestätigte Daten da, die offene Transaktion nicht");
    raw.close();
    const again = oeffneDatenbank(file);
    assert.equal(again.raw.prepare("SELECT COUNT(*) AS n FROM k WHERE x = 'fest'").get().n, 300);
    again.close();
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("fake-d1 benutzt den Adapter der Laufzeit (eine Umsetzung) und zählt Anweisungen; sizeAfter lässt sich festsetzen", async () => {
  const src = (await import("node:fs")).readFileSync(new URL("./fake-d1.mjs", import.meta.url), "utf8");
  assert.match(src, /from "\.\.\/\.\.\/server\/laufzeit\/datenbank\.mjs"/);
  assert.ok(!/new DatabaseSync/.test(src), "keine eigene D1-Nachbildung mehr");
  for (const f of ["render.test.mjs"]) assert.ok(!/new DatabaseSync\(":memory:"\)/.test((await import("node:fs")).readFileSync(new URL("./" + f, import.meta.url), "utf8")), f);
  const db = fakeD1();
  await db.prepare("CREATE TABLE z (a)").run();
  db.counter.n = 0;
  await db.batch([db.prepare("INSERT INTO z VALUES(1)"), db.prepare("INSERT INTO z VALUES(2)")]);
  assert.equal(db.counter.n, 2, "eine Anweisung im Stapel zählt einzeln");
  db.counter.sizeAfter = 123;
  assert.equal((await db.prepare("SELECT 1").all()).meta.size_after, 123);
  db.counter.sizeAfter = null;
  assert.ok(!("size_after" in (await db.prepare("SELECT 1").all()).meta));
});
