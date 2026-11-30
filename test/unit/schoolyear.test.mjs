// „Bisheriges Schuljahr sichern und löschen“ (Nachtrag 55, worker/schoolyear.js): Zuordnung zu Schuljahren (rein), Übersicht der Schuljahre, Übersicht
// für die Sicherung eines Schuljahres und Löschen – mit D1 auf SQLite und R2 als Map. Zwei Schuljahre (2025/26 und 2026/27), Sitzungen ohne Einheit und
// ohne Termin, eine Einheit über die Schuljahresgrenze, die Grundschule, Freigabe-Links und Podcasts; gelöscht wird nur, was zum Schuljahr gehört.
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
register("data:text/javascript," + encodeURIComponent('export async function resolve(s, c, n) { return s === "cloudflare:workers" ? { url: "data:text/javascript,export class DurableObject {}", shortCircuit: true } : n(s, c); }'));
const { fakeCtx } = await import("./fake-d1.mjs");
const SY = await import("../../worker/schoolyear.js");
const R = await import("../../worker/reset.js");
const { sha256Hex, b64u } = await import("../../worker/lib.js");

const TOKEN = "lehrkraft-token-schuljahr";
const KEY = new Uint8Array(32).fill(5), AUTH = b64u(KEY), WRONG = b64u(new Uint8Array(32).fill(6));
const NOW = Date.UTC(2026, 10, 29, 10, 0);   // Sonntag, 29.11.2026 (Wunsch der Lehrkraft)
let seq = 0;
const hex = (n) => (++seq).toString(16).padStart(n, "0");

async function ctx() {
  const live = [];
  const c = fakeCtx({ LIVE: { idFromName: (id) => id, get: (id) => ({ fetch: async () => { live.push(id); return new Response("{}"); } }) } });
  c.now = NOW; c.live = live;
  await c.db.prepare("INSERT INTO teacher_tokens(token_hash, device_hash, created_at, expires_at, last_used) VALUES(?1, 'd', ?2, ?3, ?2)").bind(await sha256Hex(TOKEN), NOW, Math.max(NOW, Date.now()) + 30 * 86400e3).run();   // auch für den Worker (echte Uhr)
  await c.db.prepare("INSERT INTO teacher(id, username, salt, iterations, auth_hash, created_at, updated_at) VALUES(1, 'lk', 's', 1, ?1, 1, 1)").bind(await sha256Hex(KEY)).run();
  return c;
}
async function call(c, fn, method, path, body, ...args) {
  const req = new Request("https://unterricks.test" + path, { method, headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  try { const res = await fn({ ...c, request: req, ip: "1.2.3.4", waitUntil: () => {} }, ...args); return { status: res.status, data: await res.json() }; }
  catch (e) { if (!e.status) throw e; return { status: e.status, data: { ok: false, error: e.message, code: e.code } }; }   // wie errorResponse im Worker
}
const years = (c) => call(c, SY.routeSchoolYears, "GET", "/api/teacher/schoolyears");
const index = (c, key) => call(c, SY.routeSchoolYearIndex, "GET", "/api/teacher/schoolyears/" + key + "/index", undefined, key);
const del = (c, key, body) => call(c, SY.routeSchoolYearDelete, "POST", "/api/teacher/schoolyears/" + key + "/delete", body, key);
const cleanup = async (c) => { let p = 1, n = 0; while (p && n++ < 50) p = (await call(c, R.routeResetCleanup, "POST", "/api/teacher/reset/cleanup", {})).data.pending; return p; };

/* ---------- Testdaten (frei erfunden) ---------- */
async function unit(c, { subject = "powi", klass = "8A", start = null, params = null } = {}) {
  const id = hex(16);
  await c.db.prepare("INSERT INTO units(id, subject, klass, title, params, created_at, updated_at) VALUES(?1, ?2, ?3, 'Einheit', ?4, ?5, ?5)")
    .bind(id, subject, klass, params ?? JSON.stringify(start ? { start, weekdays: [] } : { weekdays: [] }), ++seq).run();
  return id;
}
async function lesson(c, { subject = "powi", klass = "8A", date = null, unit = null, cancelled = 0 } = {}) {
  const id = hex(16);
  await c.db.prepare("INSERT INTO lessons(id, subject, klass, title, lesson_date, duration_min, code, unit_id, cancelled, created_at, updated_at) VALUES(?1, ?2, ?3, 'Stunde', ?4, 45, ?5, ?6, ?7, ?8, ?8)")
    .bind(id, subject, klass, date, "C" + hex(5), unit, cancelled, ++seq).run();
  return id;
}
// alles, was an einer Sitzung hängt: Datei (mit Folie und R2-Objekten), Planungsverlauf, Freischaltung, Feibeitsblatt, Entwurf, Vertretung
async function attach(c, lid) {
  const fid = hex(16);
  await c.db.batch([
    c.db.prepare("INSERT INTO files(id, lesson_id, area, kind, name, size, created_at, updated_at) VALUES(?1, ?2, 'presentation', 'file', 'P.pdf', 4, 1, 1)").bind(fid, lid),
    c.db.prepare("INSERT INTO slides(file_id, n, size) VALUES(?1, 1, 3)").bind(fid),
    c.db.prepare("INSERT INTO chat(lesson_id, role, content, created_at) VALUES(?1, 'user', 'Hallo', 1)").bind(lid),
    c.db.prepare("INSERT INTO student_access(device_id, lesson_id, joined_at) VALUES(?1, ?2, 1)").bind("geraet-" + hex(16), lid),
    c.db.prepare("INSERT INTO fb_sheets(lesson_id, code, title, created_at) VALUES(?1, ?2, 'Blatt', 1)").bind(lid, "AB" + hex(4)),
    c.db.prepare("INSERT INTO fb_drafts(id, lesson_id, data, source, created_at, updated_at) VALUES(?1, ?2, '{}', 'chat', 1, 1)").bind(hex(16), lid),
    c.db.prepare("INSERT INTO substitutes(lesson_id, status, proposal, created_at, updated_at) VALUES(?1, 'vorschlag', '{}', 1, 1)").bind(lid),
  ]);
  await c.env.FILES.put("l/" + lid + "/f/" + fid, new Uint8Array([1, 2, 3, 4]));
  await c.env.FILES.put("l/" + lid + "/p/" + fid + "/1.img", new Uint8Array([5, 6, 7]));
  return fid;
}
const link = (c, scope, target) => c.db.prepare("INSERT INTO colleague_links(id, token_hash, sealed, scope, target, name, created_at) VALUES(?1, ?2, 'x', ?3, ?4, 'Frau K.', 1)")
  .bind(hex(16), hex(64), scope, target).run();
async function podcast(c, day) {
  const id = hex(16);
  await c.db.prepare("INSERT INTO podcasts(id, day, r2_key, mime, size, created_at, delete_after) VALUES(?1, ?2, ?3, 'audio/mp4', 3, 1, ?4)").bind(id, day, "podcast/" + id, NOW + 86400e3 * 400).run();
  await c.env.FILES.put("podcast/" + id, new Uint8Array([1, 2, 3]));
  return id;
}

/* Zwei Schuljahre: A = 2025/26 (01.08.2025–31.07.2026), B = 2026/27 */
async function setup() {
  const c = await ctx();
  const A = { units: [], lessons: [] }, B = { units: [], lessons: [] }, keep = { units: [], lessons: [] };
  const u = async (set, o) => { const id = await unit(c, o); set.units.push(id); return id; };
  const l = async (set, o) => { const id = await lesson(c, o); set.lessons.push(id); return id; };
  // A: Einheit mit zwei Sitzungen samt allem, was daran hängt
  const uA = await u(A, { start: "2025-09-01" });
  const lA1 = await l(A, { unit: uA, date: "2025-09-10" }), lA2 = await l(A, { unit: uA, date: "2025-09-17" });
  await attach(c, lA1); await attach(c, lA2);
  // A: Einheit über die Schuljahresgrenze – erste Sitzung im Juni 2026, die letzte im September 2026 (B): alle gehen mit der Einheit
  const uX = await u(A, { subject: "evrel", klass: "8-K", start: "2026-06-01" });
  const lX1 = await l(A, { subject: "evrel", klass: "8-K", unit: uX, date: "2026-06-20" });
  const lX2 = await l(A, { subject: "evrel", klass: "8-K", unit: uX, date: "2026-07-10" });
  const lX3 = await l(A, { subject: "evrel", klass: "8-K", unit: uX, date: "2026-09-02" });
  await attach(c, lX3);
  // A: erste Sitzung zählt vor den Rahmendaten (start im nächsten Schuljahr, erste Sitzung am 20.07.2026)
  const uF = await u(A, { subject: "ethik", klass: "9C", start: "2026-08-15" });
  await l(A, { subject: "ethik", klass: "9C", unit: uF, date: "2026-07-20" });
  // A: Einheit ohne Sitzungen – Rahmendaten
  await u(A, { subject: "ethik", klass: "7C", start: "2025-10-01" });
  // A: Grundschule (Kurs bleibt) mit Ausfall-Eintrag
  const gsId = "gs1a2b3c4d";
  await c.db.prepare("INSERT INTO gs_courses(id, grade, classes, religion, subject_name, description, school_year, created_at, updated_at) VALUES(?1, 2, '[\"a\",\"b\"]', 1, 'Religion', '', '2025/26', 1, 1)").bind(gsId).run();
  await c.db.prepare("INSERT INTO course_settings(subject, klass, weekdays, class_size, updated_at) VALUES('gs', ?1, '[]', 22, 1), ('powi', '8A', '[]', 28, 1)").bind(gsId).run();
  const uG = await u(A, { subject: "gs", klass: gsId, start: "2025-11-01" });
  await l(A, { subject: "gs", klass: gsId, unit: uG, date: "2025-11-04", cancelled: 1 });
  const lG = await l(A, { subject: "gs", klass: gsId, unit: uG, date: "2025-11-06" });
  await attach(c, lG);
  // A: Sitzungen ohne Einheit (Termin entscheidet; 31.07. gehört noch zu A) und eine, deren Einheit es nicht mehr gibt
  const lLoose = await l(A, { date: "2026-03-03" });
  await attach(c, lLoose);
  await l(A, { date: "2026-07-31" });
  await l(A, { date: "2025-12-01", unit: "ffffffffffffffff" });
  // B: Einheit mit Sitzung, Einheit nur mit Rahmendaten, Sitzung ohne Einheit am 01.08.
  const uB = await u(B, { klass: "9B", start: "2026-09-01" });
  const lB = await l(B, { klass: "9B", unit: uB, date: "2026-09-15" });
  await attach(c, lB);
  await u(B, { start: "2026-10-01" });
  const lB2 = await l(B, { date: "2026-08-01" });
  // ohne Termin (zu keinem Schuljahr) und ein späteres Schuljahr (noch nicht begonnen)
  await u(keep, {});
  await u(keep, { params: "kein JSON" });
  const uN = await u(keep, {});
  const lN = await l(keep, { unit: uN });
  await attach(c, lN);
  await l(keep, {});
  const uFut = await u(keep, { start: "2027-09-01" });
  // Freigabe-Links und Podcasts: zu A (gehen) und zu B (bleiben); 02.09.2026 ist ein Tag in B, an dem eine Sitzung der Einheit aus A liegt
  await link(c, "unit", uA); await link(c, "lesson", lA1); await link(c, "lesson", lX3);
  await link(c, "unit", uB); await link(c, "lesson", lB2); await link(c, "unit", uN);
  const pA = await podcast(c, "2025-09-10"), pX = await podcast(c, "2026-09-02"), pB = await podcast(c, "2026-09-15");
  // was nie betroffen ist: Planungsgrundlagen, freie Tage, Einstellungen
  await c.db.batch([
    c.db.prepare("INSERT INTO bases(id, subject, kind, title, created_at, updated_at) VALUES('aaaaaaaaaaaaaaaa', 'powi', 'kcgo', 'KCGO', 1, 1)"),
    c.db.prepare("INSERT INTO free_days(id, date_from, date_to, label, scope, created_at, updated_at) VALUES('bbbbbbbbbbbbbbbb', '2025-10-13', '2025-10-24', 'Herbstferien', 'both', 1, 1)"),
    c.db.prepare("INSERT INTO settings(key, value) VALUES('ai', '{\"x\":1}')"),
  ]);
  return { c, A, B, keep, gsId, uA, uB, uN, uX, uFut, lA1, lX3, lB, lB2, lN, lLoose, pA, pX, pB };
}
const ids = async (c, table, col = "id") => ((await c.db.prepare("SELECT " + col + " AS id FROM " + table + " ORDER BY 1").all()).results || []).map((x) => x.id);
const sorted = (a) => [...a].sort();
// Inhalt aller Tabellen, die außerhalb des Schuljahres nie betroffen sein dürfen
async function snapshot(c, keepLessons, keepUnits) {
  const q = async (sql, ...b) => (await c.db.prepare(sql).bind(...b).all()).results;
  const L = JSON.stringify(keepLessons), U = JSON.stringify(keepUnits), IN = "(SELECT value FROM json_each(?1))";
  return {
    lessons: await q("SELECT * FROM lessons WHERE id IN " + IN + " ORDER BY id", L), units: await q("SELECT * FROM units WHERE id IN " + IN + " ORDER BY id", U),
    files: await q("SELECT * FROM files WHERE lesson_id IN " + IN + " ORDER BY id", L), slides: await q("SELECT * FROM slides WHERE file_id IN (SELECT id FROM files WHERE lesson_id IN " + IN + ") ORDER BY file_id", L),
    chat: await q("SELECT * FROM chat WHERE lesson_id IN " + IN + " ORDER BY id", L), access: await q("SELECT * FROM student_access WHERE lesson_id IN " + IN + " ORDER BY device_id", L),
    sheets: await q("SELECT * FROM fb_sheets WHERE lesson_id IN " + IN + " ORDER BY code", L), drafts: await q("SELECT * FROM fb_drafts WHERE lesson_id IN " + IN + " ORDER BY id", L),
    subs: await q("SELECT * FROM substitutes WHERE lesson_id IN " + IN + " ORDER BY lesson_id", L),
    fixed: await Promise.all(["gs_courses", "course_settings", "bases", "free_days", "settings", "teacher"].map((t) => q("SELECT * FROM " + t + " ORDER BY 1"))),
    r2: [...c.env.FILES.m.keys()].filter((k) => keepLessons.some((id) => k.startsWith("l/" + id + "/"))).sort(),
  };
}

/* ---------- reine Funktionen ---------- */
test("Schuljahr aus der Adresse: „2026-27“ (auch „2026/27“, kodiert); falsche Folgejahre und Unsinn → null", () => {
  assert.deepEqual(SY.yearOfKey("2026-27"), { label: "2026/27", key: "2026-27", from: "2026-08-01", to: "2027-07-31" });
  assert.deepEqual(SY.yearOfKey("2026/27"), SY.yearOfKey("2026-27"));
  assert.deepEqual(SY.yearOfKey("2026%2F27"), SY.yearOfKey("2026-27"));
  assert.deepEqual(SY.yearOfKey("2099-00"), { label: "2099/00", key: "2099-00", from: "2099-08-01", to: "2100-07-31" }, "Jahrhundertwechsel");
  for (const s of ["2026-28", "2026-2027", "26-27", "2026_27", "", null, "1999-00", "2026-27 "]) assert.equal(SY.yearOfKey(s), null, String(s));
});

test("Zuordnung: erste Sitzung mit Termin vor den Rahmendaten, Sitzungen gehen mit der Einheit, sonst Termin; Grenze 31.07./01.08.; ohne Termin null", () => {
  const units = [{ id: "a", start: "2025-09-01" }, { id: "b", start: "2026-08-15" }, { id: "c", start: "2025-10-01" }, { id: "d", start: null }, { id: "e", start: "2026-02-30" }, { id: "f", start: 20260901 }];
  const lessons = [{ id: "1", unit_id: "a", lesson_date: "2025-09-10" }, { id: "2", unit_id: "a", lesson_date: "2026-09-02" }, { id: "3", unit_id: "b", lesson_date: "2026-07-31" },
    { id: "4", unit_id: "b", lesson_date: "2026-08-20" }, { id: "5", unit_id: null, lesson_date: "2026-08-01" }, { id: "6", unit_id: "weg", lesson_date: "2025-12-01" },
    { id: "7", unit_id: null, lesson_date: null }, { id: "8", unit_id: "d", lesson_date: null }, { id: "9", unit_id: "d", lesson_date: "kaputt" }];
  const r = SY.assignYears(units, lessons);
  assert.deepEqual(Object.fromEntries(r.units), { a: 2025, b: 2025, c: 2025, d: null, e: null, f: null });
  assert.deepEqual(Object.fromEntries(r.lessons), { 1: 2025, 2: 2025, 3: 2025, 4: 2025, 5: 2026, 6: 2025, 7: null, 8: null, 9: null });
});

/* ---------- Routen ---------- */
test("Übersicht der Schuljahre: Zahlen je Schuljahr (auch Grundschule und Ausfall-Einträge), ohne Termin, vorausgewählt 2026/27 – nicht das spätere", async () => {
  const s = await setup();
  const r = await years(s.c);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual(r.data.years, [
    { label: "2025/26", key: "2025-26", from: "2025-08-01", to: "2026-07-31", units: s.A.units.length, lessons: s.A.lessons.length, later: 1 },
    { label: "2026/27", key: "2026-27", from: "2026-08-01", to: "2027-07-31", units: s.B.units.length, lessons: s.B.lessons.length, later: 0 },
    { label: "2027/28", key: "2027-28", from: "2027-08-01", to: "2028-07-31", units: 1, lessons: 0, later: 0 },
  ]);
  assert.deepEqual([s.A.units.length, s.A.lessons.length, s.B.units.length, s.B.lessons.length], [5, 11, 2, 2]);
  assert.deepEqual(r.data.undated, { units: 3, lessons: 2 });
  assert.deepEqual([r.data.today, r.data.current, r.data.suggested], ["2026-11-29", "2026-27", "2026-27"]);
  // nur Schuljahre, die schon begonnen haben, werden vorausgewählt
  s.c.now = Date.UTC(2025, 7, 15, 10);
  assert.deepEqual([(await years(s.c)).data.current, (await years(s.c)).data.suggested], ["2025-26", "2025-26"]);
  s.c.now = Date.UTC(2025, 6, 1, 10);
  assert.equal((await years(s.c)).data.suggested, null, "noch kein Schuljahr mit Einträgen begonnen");
  // nur angemeldet
  for (const fn of [SY.routeSchoolYears, SY.routeSchoolYearIndex, SY.routeSchoolYearDelete])
    await assert.rejects(fn({ ...s.c, request: new Request("https://unterricks.test/x", { method: "POST" }), waitUntil: () => {} }, "2025-26"), (e) => e.status === 401);
});

test("Übersicht für die Sicherung: nur dieses Schuljahr (Einheit über die Grenze samt Sitzung im Folgejahr), Form wie /backup, Stand ändert sich nur durch dieses Schuljahr", async () => {
  const s = await setup();
  const r = await index(s.c, "2025-26");
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual(r.data.year, { label: "2025/26", key: "2025-26", from: "2025-08-01", to: "2026-07-31" });
  assert.deepEqual(sorted(r.data.units.map((u) => u.id)), sorted(s.A.units));
  assert.deepEqual(sorted(r.data.lessons.map((l) => l.id)), sorted(s.A.lessons));
  assert.ok(r.data.lessons.some((l) => l.id === s.lX3 && l.date === "2026-09-02" && l.unitId === s.uX), "Sitzung der Einheit im nächsten Schuljahr ist dabei");
  assert.deepEqual(r.data.totals, { units: 5, lessons: 11 });
  assert.deepEqual(r.data.gsCourses, [{ id: s.gsId, short: "Religion 2ab", label: "Religion · Jahrgang 2 (Klassen 2a, 2b)" }]);
  assert.deepEqual(r.data.freeDays.map((f) => f.label), ["Herbstferien"]);
  // Form je Eintrag wie in der großen Sicherung (gleiche Bausteine)
  const full = (await call(s.c, R.routeBackupIndex, "GET", "/api/teacher/backup")).data;
  for (const u of r.data.units) assert.deepEqual(u, full.units.find((x) => x.id === u.id));
  for (const l of r.data.lessons) assert.deepEqual(l, full.lessons.find((x) => x.id === l.id));
  assert.deepEqual(Object.keys(r.data.lessons[0]), ["id", "subject", "klass", "title", "date", "time", "durationMin", "unitId", "unitRow", "code", "createdAt"]);
  // Reihenfolge wie /backup
  assert.deepEqual(r.data.lessons.map((l) => l.id), full.lessons.filter((l) => s.A.lessons.includes(l.id)).map((l) => l.id));
  assert.deepEqual(r.data.units.map((u) => u.id), full.units.filter((u) => s.A.units.includes(u.id)).map((u) => u.id));
  // B: ohne die Sitzung vom 02.09.2026 (gehört zur Einheit aus A)
  const b = (await index(s.c, "2026-27")).data;
  assert.deepEqual(sorted(b.lessons.map((l) => l.id)), sorted(s.B.lessons));
  assert.notEqual(b.mark, r.data.mark);
  // Stand: gleich bei gleicher Lage, Änderungen anderswo ändern ihn nicht
  const m = r.data.mark;
  assert.equal((await index(s.c, "2025-26")).data.mark, m);
  await s.c.db.prepare("UPDATE lessons SET updated_at=999999, portal_updated_at=999999 WHERE id=?1").bind(s.lB).run();
  await s.c.db.prepare("INSERT INTO chat(lesson_id, role, content, created_at) VALUES(?1, 'user', 'B', 2)").bind(s.lB).run();
  await lesson(s.c, { date: "2026-10-10" });
  assert.equal((await index(s.c, "2025-26")).data.mark, m, "Änderungen in 2026/27 zählen nicht");
  // … Änderungen in diesem Schuljahr schon (Planungsverlauf, Datei, Einheit, neue Sitzung, hinausverschobene Sitzung)
  const changes = [
    () => s.c.db.prepare("INSERT INTO chat(lesson_id, role, content, created_at) VALUES(?1, 'user', 'A', 3)").bind(s.lLoose).run(),
    () => s.c.db.prepare("INSERT INTO files(id, lesson_id, area, kind, name, created_at, updated_at) VALUES(?1, ?2, 'student', 'text', 'T', 5, 5)").bind(hex(16), s.lA1).run(),
    () => s.c.db.prepare("UPDATE units SET updated_at=777777 WHERE id=?1").bind(s.uA).run(),
    () => lesson(s.c, { date: "2026-02-02" }),
    () => s.c.db.prepare("UPDATE lessons SET lesson_date='2026-08-03' WHERE id=?1").bind(s.lLoose).run(),
  ];
  let last = m;
  for (const [i, ch] of changes.entries()) {
    await ch();
    const now = (await index(s.c, "2025-26")).data.mark;
    assert.notEqual(now, last, "Änderung " + (i + 1)); last = now;
  }
  // ungültiges Schuljahr
  assert.equal((await index(s.c, "2025-27")).status, 404);
});

test("Löschen: falsches Passwort, ohne Stand, geänderter Stand (409) – nichts gelöscht; dann nur dieses Schuljahr samt Anhängen, Links und Podcasts", async () => {
  const s = await setup(), c = s.c;
  const keepLessons = [...s.B.lessons, ...s.keep.lessons], keepUnits = [...s.B.units, ...s.keep.units];
  const before = await snapshot(c, keepLessons, keepUnits);
  const all = { units: await ids(c, "units"), lessons: await ids(c, "lessons"), files: await ids(c, "files"), r2: [...c.env.FILES.m.keys()].sort() };
  const unchanged = async () => {
    assert.deepEqual(await ids(c, "units"), all.units); assert.deepEqual(await ids(c, "lessons"), all.lessons); assert.deepEqual(await ids(c, "files"), all.files);
    assert.deepEqual([...c.env.FILES.m.keys()].sort(), all.r2); assert.equal((await c.db.prepare("SELECT COUNT(*) AS n FROM reset_queue").first()).n, 0);
  };
  const { mark } = (await index(c, "2025-26")).data;
  // falsches Passwort: 403 mit Zahl der Versuche
  let r = await del(c, "2025-26", { authKey: WRONG, mark });
  assert.equal(r.status, 403); assert.equal(r.data.code, "wrong_credentials"); assert.match(r.data.error, /^Das Passwort ist falsch\. Noch 1 Versuch,/);
  await unchanged();
  // ohne Stand der Sicherung
  r = await del(c, "2025-26", { authKey: AUTH });
  assert.equal(r.status, 400); assert.equal(r.data.error, "Bitte zuerst die Sicherung dieses Schuljahres erstellen – erst danach lässt es sich löschen.");
  // Stand eines anderen Schuljahres bzw. nach einer Änderung (z. B. über Claude)
  const markB = (await index(c, "2026-27")).data.mark;
  r = await del(c, "2025-26", { authKey: AUTH, mark: markB });
  assert.equal(r.status, 409); assert.equal(r.data.code, "changed");
  await c.db.prepare("UPDATE lessons SET updated_at=?2 WHERE id=?1").bind(s.lA1, NOW).run();
  r = await del(c, "2025-26", { authKey: AUTH, mark });
  assert.equal(r.status, 409);
  assert.equal(r.data.error, "Seit der Sicherung hat sich an den Einheiten oder Sitzungen des Schuljahres 2025/26 etwas geändert (z. B. über Claude oder ein anderes Gerät). Es wurde nichts gelöscht – bitte die Sicherung neu erstellen.");
  await unchanged();
  // neue Sicherung → löschen
  const idx = (await index(c, "2025-26")).data;
  r = await del(c, "2025-26", { authKey: AUTH, mark: idx.mark });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual(r.data.deleted, { units: 5, lessons: 11 });
  assert.equal(r.data.year.key, "2025-26");
  assert.equal(await cleanup(c), 0, "Aufräumrunden bis nichts mehr offen ist");
  // weg: Einheiten und Sitzungen des Schuljahres samt allem, was an ihnen hängt
  assert.deepEqual(await ids(c, "units"), sorted(keepUnits));
  assert.deepEqual(await ids(c, "lessons"), sorted(keepLessons));
  const A = JSON.stringify(s.A.lessons);
  for (const t of ["files", "chat", "student_access", "fb_sheets", "fb_drafts", "substitutes"])
    assert.equal((await c.db.prepare("SELECT COUNT(*) AS n FROM " + t + " WHERE lesson_id IN (SELECT value FROM json_each(?1))").bind(A).first()).n, 0, t);
  assert.equal((await c.db.prepare("SELECT COUNT(*) AS n FROM slides WHERE file_id NOT IN (SELECT id FROM files)").first()).n, 0, "keine verwaisten Folien");
  assert.ok(![...c.env.FILES.m.keys()].some((k) => s.A.lessons.some((id) => k.startsWith("l/" + id + "/"))), "Dateien in R2 gelöscht");
  assert.deepEqual(sorted(c.live), sorted(s.A.lessons), "Live-Zustand genau dieser Sitzungen zurückgesetzt");
  // Freigabe-Links: nur die zu Einheiten und Sitzungen aus 2025/26 sind weg
  assert.deepEqual(sorted((await c.db.prepare("SELECT target FROM colleague_links").all()).results.map((x) => x.target)), sorted([s.uB, s.lB2, s.uN]));
  // Podcasts: der Tag einer gelöschten Sitzung (auch der 02.09.2026 in 2026/27) geht samt Audiodatei, der Tag nur mit Sitzungen aus 2026/27 bleibt
  assert.deepEqual(await ids(c, "podcasts"), [s.pB]);
  assert.ok(!c.env.FILES.m.has("podcast/" + s.pA) && !c.env.FILES.m.has("podcast/" + s.pX) && c.env.FILES.m.has("podcast/" + s.pB));
  // nichts außerhalb des Schuljahres ist betroffen: Sitzungen, Einheiten, Anhänge, R2, Kurse, Kurseinstellungen, Planungsgrundlagen, freie Tage, Einstellungen
  assert.deepEqual(await snapshot(c, keepLessons, keepUnits), before);
  // die Übersicht kennt 2025/26 nicht mehr; ein zweites Löschen findet nichts
  const y = (await years(c)).data;
  assert.deepEqual(y.years.map((x) => x.key), ["2026-27", "2027-28"]);
  const again = (await index(c, "2025-26")).data;
  assert.deepEqual([again.units, again.lessons, again.totals], [[], [], { units: 0, lessons: 0 }]);
  r = await del(c, "2025-26", { authKey: AUTH, mark: again.mark });
  assert.deepEqual([r.status, r.data.deleted, r.data.pending], [200, { units: 0, lessons: 0 }, 0]);
  assert.deepEqual(await snapshot(c, keepLessons, keepUnits), before);
});

test("Löschen von 2026/27 (vorausgewählt): Einheit aus 2025/26 mit Sitzung im September bleibt ganz, Grundschulkurs und Kurseinstellungen bleiben", async () => {
  const s = await setup(), c = s.c;
  const { mark } = (await index(c, "2026-27")).data;
  const r = await del(c, "2026-27", { authKey: AUTH, mark });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual(r.data.deleted, { units: 2, lessons: 2 });
  await cleanup(c);
  assert.deepEqual(await ids(c, "units"), sorted([...s.A.units, ...s.keep.units]));
  assert.deepEqual(await ids(c, "lessons"), sorted([...s.A.lessons, ...s.keep.lessons]));
  assert.ok((await ids(c, "lessons")).includes(s.lX3), "Sitzung vom 02.09.2026 gehört zur Einheit aus 2025/26");
  assert.equal((await c.db.prepare("SELECT COUNT(*) AS n FROM files WHERE lesson_id=?1").bind(s.lX3).first()).n, 1);
  assert.deepEqual(await ids(c, "podcasts"), sorted([s.pA, s.pX]), "der 02.09.2026 hat noch eine Sitzung");
  assert.deepEqual(sorted((await c.db.prepare("SELECT target FROM colleague_links").all()).results.map((x) => x.target)), sorted([s.uA, s.lA1, s.lX3, s.uN]));
  assert.equal((await c.db.prepare("SELECT COUNT(*) AS n FROM gs_courses").first()).n, 1);
  assert.equal((await c.db.prepare("SELECT COUNT(*) AS n FROM course_settings").first()).n, 2);
});

test("Podcasts: ein Tag, an dem nach dem Löschen noch eine Sitzung eines anderen Schuljahres liegt, behält seinen Podcast (ein Ausfall-Eintrag zählt nicht)", async () => {
  const s = await setup(), c = s.c;
  // die Einheit aus 2025/26 läuft nach den Sommerferien weiter: am 02.09. und am 03.09.2026 je eine ihrer Sitzungen …
  const lX4 = await lesson(c, { subject: "evrel", klass: "8-K", unit: s.uX, date: "2026-09-03" });
  // … am 03.09.2026 auch eine Sitzung aus 2026/27 (andere Klasse), am 02.09.2026 nur ein Ausfall-Eintrag der Grundschule (kommt im Podcast nicht vor)
  const lOther = await lesson(c, { klass: "7A", date: "2026-09-03" }), lOff = await lesson(c, { subject: "gs", klass: s.gsId, date: "2026-09-02", cancelled: 1 });
  const p3 = await podcast(c, "2026-09-03");
  const { mark } = (await index(c, "2025-26")).data;
  const r = await del(c, "2025-26", { authKey: AUTH, mark });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  await cleanup(c);
  const left = await ids(c, "lessons");
  assert.ok(!left.includes(lX4) && left.includes(lOther) && left.includes(lOff), "die Sitzungen aus 2026/27 bleiben");
  assert.deepEqual(await ids(c, "podcasts"), sorted([s.pB, p3]), "der 03.09.2026 hat noch eine Sitzung – sein Podcast bleibt; der 02.09.2026 nur einen Ausfall-Eintrag");
  assert.ok(c.env.FILES.m.has("podcast/" + p3) && !c.env.FILES.m.has("podcast/" + s.pX), "Audiodateien entsprechend");
});

test("Grundschule: ein Schuljahr nur mit Grundschule wird ganz gelöscht (samt Ausfall-Eintrag), der Kurs bleibt", async () => {
  const c = await ctx();
  const gsId = "gs9f8e7d6c";
  await c.db.prepare("INSERT INTO gs_courses(id, grade, classes, religion, subject_name, description, school_year, created_at, updated_at) VALUES(?1, 3, '[\"a\"]', 0, 'Sachunterricht', '', '2024/25', 1, 1)").bind(gsId).run();
  const u = await unit(c, { subject: "gs", klass: gsId, start: "2024-09-01" });
  const ls = [await lesson(c, { subject: "gs", klass: gsId, unit: u, date: "2024-09-03", cancelled: 1 }), await lesson(c, { subject: "gs", klass: gsId, unit: u, date: "2024-09-05" }),
    await lesson(c, { subject: "gs", klass: gsId, date: "2025-03-03" })];
  for (const l of ls) await attach(c, l);
  const other = await lesson(c, { date: "2025-09-01" });
  const y = (await years(c)).data.years;
  assert.deepEqual(y.map((x) => [x.key, x.units, x.lessons, x.later]), [["2024-25", 1, 3, 0], ["2025-26", 0, 1, 0]]);
  const idx = (await index(c, "2024-25")).data;
  assert.deepEqual(idx.gsCourses.map((k) => k.short), ["Sachunterricht 3a"]);
  const r = await del(c, "2024-25", { authKey: AUTH, mark: idx.mark });
  assert.deepEqual(r.data.deleted, { units: 1, lessons: 3 });
  await cleanup(c);
  assert.deepEqual(await ids(c, "lessons"), [other]);
  assert.deepEqual(await ids(c, "units"), []);
  assert.equal((await c.db.prepare("SELECT COUNT(*) AS n FROM gs_courses").first()).n, 1);
  assert.equal(c.env.FILES.m.size, 0);
});

test("Grenzen des Free-Plans: Löschen eines großen Schuljahres bleibt unter 50 D1-Anweisungen; die Warteschlange arbeitet den Rest ab", async () => {
  const c = await ctx();
  const u = await unit(c, { start: "2025-09-01" }), ls = [];
  for (let i = 0; i < 40; i++) ls.push(await lesson(c, { unit: u, date: "2025-09-" + String(1 + (i % 28)).padStart(2, "0") }));
  for (const l of ls.slice(0, 20)) await attach(c, l);
  for (let i = 0; i < 20; i++) await lesson(c, { date: "2025-10-" + String(1 + (i % 28)).padStart(2, "0") });
  const { mark } = (await index(c, "2025-26")).data;
  const n0 = c.db.counter.n;
  const r = await del(c, "2025-26", { authKey: AUTH, mark });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual(r.data.deleted, { units: 1, lessons: 60 });
  assert.ok(r.data.pending > 0, "erste Runde schafft nicht alles");
  assert.ok(c.db.counter.n - n0 <= 50, "D1-Anweisungen: " + (c.db.counter.n - n0));
  assert.equal(await cleanup(c), 0);
  assert.equal(c.env.FILES.m.size, 0);
  assert.equal((await c.db.prepare("SELECT (SELECT COUNT(*) FROM chat) + (SELECT COUNT(*) FROM student_access) + (SELECT COUNT(*) FROM reset_queue) AS n").first()).n, 0);
});

test("Routen im Worker: Adresse mit „2025-26“ bzw. „2025%2F26“, falsche Methode 405; das Zurücksetzen bleibt unverändert", async () => {
  const s = await setup();
  const worker = (await import("../../worker/index.js")).default;
  const env = { ...s.c.env, DB: s.c.db };
  const get = async (path, init = {}) => { const res = await worker.fetch(new Request("https://unterricks.test" + path, { headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" }, ...init }), env, { waitUntil: () => {} }); return { status: res.status, data: await res.json() }; };
  let r = await get("/api/teacher/schoolyears");
  assert.equal(r.status, 200); assert.equal(r.data.years.length, 3);
  for (const k of ["2025-26", "2025%2F26", "2025/26"]) {
    r = await get("/api/teacher/schoolyears/" + k + "/index");
    assert.equal(r.status, 200, k); assert.equal(r.data.totals.lessons, 11, k);
  }
  assert.equal((await get("/api/teacher/schoolyears/2025-26/delete")).status, 405);
  assert.equal((await get("/api/teacher/schoolyears/2025-27/index")).status, 404);
  r = await get("/api/teacher/schoolyears/2026-27/delete", { method: "POST", body: JSON.stringify({ authKey: AUTH, mark: (await get("/api/teacher/schoolyears/2026-27/index")).data.mark }) });
  assert.equal(r.status, 200, JSON.stringify(r.data)); assert.deepEqual(r.data.deleted, { units: 2, lessons: 2 });
  // Zurücksetzen löscht weiterhin alles (gleiche Bausteine)
  r = await get("/api/teacher/reset", { method: "POST", body: JSON.stringify({ authKey: AUTH }) });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal((await s.c.db.prepare("SELECT (SELECT COUNT(*) FROM units) + (SELECT COUNT(*) FROM lessons) + (SELECT COUNT(*) FROM podcasts) + (SELECT COUNT(*) FROM colleague_links) AS n").first()).n, 0);
});
