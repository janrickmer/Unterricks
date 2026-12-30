// Kleine Schule für die Tests zum Stundenplan ab einem Datum (timetable-routes.test.mjs, timetable-hint.test.mjs): Datenbank mit angemeldeter Lehrkraft, stehende Uhr, Klassen über die
// Route, Einheiten so, wie sie in der Datenbank stehen. Keine *.test-Datei. Alles läuft über worker/index.js; Aufrufe nach außen zählt outside(). Daten erfunden.
import assert from "node:assert/strict";
import { register } from "node:module";
const NO_LIVE = 'export async function resolve(s, c, n) { return s === "cloudflare:workers" ? { url: "data:text/javascript,export class DurableObject {}", shortCircuit: true } : n(s, c); }';
register("data:text/javascript," + encodeURIComponent(NO_LIVE));
const { fakeCtx } = await import("./fake-d1.mjs");
const worker = (await import("../../worker/index.js")).default;
const { sha256Hex } = await import("../../worker/lib.js");
const { berlinTime } = await import("../../public/shared.js");
const { WEEKDAYS } = await import("../../public/planning.js");

const TOKEN = "lehrkraft-token-stundenplan";
let clock = 0, seq = 0, calls = 0;
Date.now = () => clock;
globalThis.fetch = async () => { calls++; throw new Error("Aufruf nach außen"); };
export const outside = () => calls;
export const at = (day, time = "10:00") => { clock = berlinTime(day, time); return clock; };

/* leere Datenbank mit angemeldeter Lehrkraft; ohne Angabe Donnerstag, 07.01.2027 (Schuljahr 2026/27, erstes Halbjahr). c.live = Sitzung → wann ihre Live-Präsentation zuletzt weitergeschaltet wurde (sie läuft),
   c.asked = Sitzungen, nach denen gefragt wurde */
export async function ctx(day = "2027-01-07", time) {
  at(day, time);
  const c = fakeCtx();
  c.live = new Map(); c.asked = new Set();
  c.env.LIVE = { idFromName: (n) => n, get: (id) => ({ fetch: async () => { c.asked.add(id); return new Response(JSON.stringify({ active: c.live.has(id), updatedAt: c.live.get(id) ?? null })); } }) };
  await c.db.prepare("INSERT INTO teacher_tokens(token_hash, device_hash, created_at, expires_at, last_used) VALUES(?1, 'd', 1, 4e12, 4e12)").bind(await sha256Hex(TOKEN)).run();
  return c;
}
export async function api(c, method, path, body, token = TOKEN) {
  const headers = { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) }, raw = body === undefined || typeof body === "string" ? body : JSON.stringify(body);
  const res = await worker.fetch(new Request("https://unterricks.test/api/teacher" + path, { method, headers, body: raw }), c.env, { waitUntil: () => {} });
  return { status: res.status, ...(await res.json()) };
}
export const ok = async (c, method, path, body) => { const r = await api(c, method, path, body); assert.equal(r.status, 200, method + " " + path + ": " + r.error); return r; };
export const rows = (c, sql, ...a) => c.db.raw.prepare(sql).all(...a).map((x) => ({ ...x }));
const TABLES = "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name<>'teacher_tokens' ORDER BY name";
export const dump = (c) => JSON.stringify(rows(c, TABLES).map(({ name }) => [name, rows(c, "SELECT * FROM " + name)]));   // vollständiger Abzug
export async function rejects(c, status, code, list, token) {   // jede Anfrage [Methode, Pfad, Rumpf] wird so abgelehnt, mit lesbarem Satz, und in der Datenbank ändert sich nichts → letzte Antwort
  await api(c, "GET", "/courses");
  const before = dump(c);
  let r;
  for (const [method, path, body] of list) {
    const what = method + " " + path + " " + String(JSON.stringify(body)).slice(0, 300);
    r = await api(c, method, path, body, token);
    assert.deepEqual([r.status, r.code], [status, code], what + " → " + r.error);
    assert.ok(r.error.length > 10 && !/undefined|null|\[object/.test(r.error), what + ": " + r.error);
  }
  assert.ok(dump(c) === before, "Abgelehntes darf nichts ändern");
  return r;
}
export async function breaks(c, event, method, path, body) {   // scheitert der Batch an dieser Stelle, meldet der Server einen Fehler, und alles steht wie vorher
  const before = dump(c), log = console.error, what = method + " " + path + " bei " + event;
  c.db.raw.exec("CREATE TRIGGER probe BEFORE " + event + " BEGIN SELECT RAISE(ABORT, 'Probe'); END");
  console.error = () => {};
  try { assert.ok((await api(c, method, path, body)).status >= 500, what); } finally { console.error = log; c.db.raw.exec("DROP TRIGGER probe"); }
  assert.ok(dump(c) === before, what + ": nur ein Teil gespeichert");
}
export async function between(c, act, method, path, body) {   // act geschieht nach dem Lesen, unmittelbar vor dem Batch, der speichert → Antwort; danach steht alles so wie nach act
  let ready = false, after = null;
  const db = c.db, prepare = (sql) => { ready ||= sql.startsWith("SELECT json(CASE WHEN"); return db.prepare(sql); };
  const slow = { ...c, env: { ...c.env, DB: { ...db, prepare, batch: async (list) => { if (ready && !after) { await act(); after = dump(c); } return db.batch(list); } } } };
  const r = await api(slow, method, path, body);
  assert.ok(after, "es kam nichts dazwischen");
  return { ...r, same: dump(c) === after };
}

/* ---------- Kurzschreibweise ---------- */
const DAY = Object.fromEntries(WEEKDAYS.map((w) => [w.n.slice(0, 2), w.d])), nameOf = (d) => WEEKDAYS.find((x) => x.d === d).n.slice(0, 2);
/* „Mo 08:00“, „Mo 08:00 A“, „Mo 08:00 90“ (Minuten), „Mo“ (ohne Uhrzeit) → Termin; L = Liste davon */
export const T = (s) => { const [d, ...r] = s.split(" "), time = r.find((x) => /:/.test(x)) || null, week = r.find((x) => x === "A" || x === "B"), min = r.find((x) => /^\d+$/.test(x)); return { day: DAY[d], minutes: Number(min || 40), time, ...(week ? { week } : {}) }; };
export const L = (s) => (s ? s.split(", ").map(T) : []);
export const show = (list) => list.map((w) => nameOf(w.day) + (w.time ? " " + w.time : "") + (w.week ? " " + w.week : "") + (w.minutes !== 40 ? " " + w.minutes : "")).join(", ");
/* „Mo 08:00>Do 08:00“ (wird zu), „Di 08:00“ (bleibt), „Fr 08:00>“ (entfällt), „>Mi 08:00“ (neu) → Paare, wie die Seite sie schickt */
export const P = (s) => s.split(", ").map((x) => { if (!x.includes(">")) return { from: T(x), to: T(x) }; const [a, b] = x.split(">"); return { from: a ? T(a) : null, to: b ? T(b) : null }; });

/* ---------- Klassen, Einheiten, Sitzungen ---------- */
export const gym = (groupKey, w, more = {}) => ({ school: "gym", subject: "powi", groupKey, weekdays: L(w), classSize: 24, ...more });
export const gs = (w, more = {}) => ({ school: "gs", grade: 2, classes: ["a", "b"], religion: true, weekdays: L(w), classSize: 18, ...more });
export const make = async (c, body) => (await ok(c, "POST", "/courses", body)).course;
export const get = async (c, id) => (await ok(c, "GET", "/courses/" + id)).course;
export const times = (k) => k.times.map((t) => t.from + ": " + show(t.weekdays));
const hex = (n) => (++seq).toString(16).padStart(n, "0");
const insert = (c, table, o) => { c.db.raw.prepare("INSERT INTO " + table + "(" + Object.keys(o) + ") VALUES(" + Object.keys(o).map(() => "?") + ")").run(...Object.values(o)); return o.id; };
export const lesson = (c, k, o = {}) => insert(c, "lessons", { id: hex(16), subject: k.subject, klass: k.subject === "gs" ? k.id : k.groupKey, course_id: k.id, title: "Sitzung", topic: "Thema", portal: "**1) Einstieg**", code: "C" + seq, created_at: 10 + seq, updated_at: 5, ...o });
export const file = (c, lessonId) => insert(c, "files", { id: hex(16), lesson_id: lessonId, area: "student", kind: "file", name: "Blatt.pdf", mime: "application/pdf", size: 9, created_at: 5, updated_at: 5 });
/* Einheit der Klasse k, so wie sie in der Datenbank steht: je Angabe „Tag Uhrzeit“ (null = ohne Termin) eine Stunde und ihre Sitzung (lessons: false = ohne) → Kennung */
export function unit(c, k, { title = "Einheit", klass = null, start = null, end = null, exam = null, weekdays = null, before = null, dates = [], lessons = true, ...o } = {}) {
  const id = hex(16), kl = klass || (k.subject === "gs" ? k.id : k.groupKey), list = dates.map((d, i) => { const [date = null, time = null, min = 40] = d ? d.split(" ") : []; return { uid: hex(8), date, time, minutes: Number(min), stundenfrage: "Stunde " + (i + 1), ablauf: ["Ablauf " + (i + 1)], schritt: 0 }; });
  insert(c, "units", { id, subject: k.subject, klass: kl, course_id: k.id, title, status: "geplant", params: JSON.stringify({ start, end, exam, weekdays: weekdays === null ? k.weekdays : L(weekdays) }), times_before: before && JSON.stringify(before), plan: JSON.stringify({ titel: title, lernaufgabe: "Ziel", schritte: [{ titel: "A", beschreibung: "B" }] }),
    rows: JSON.stringify(list), version: 3, created_at: 5 + seq, updated_at: 5, ...o });
  if (lessons) for (const r of list) lesson(c, k, { klass: kl, unit_id: id, unit_row: r.uid, title: r.stundenfrage, lesson_date: r.date, start_time: r.time, duration_min: r.minutes });
  return id;
}
/* Termine einer Einheit, Nummer für Nummer („01-14 08:00“, „–“ ohne Termin). Ihre Sitzungen müssen dasselbe sagen */
export function plan(c, id) {
  const at = new Map(rows(c, "SELECT unit_row, lesson_date AS date, start_time AS time, duration_min AS minutes FROM lessons WHERE unit_id=? AND cancelled=0", id).map((l) => [l.unit_row, l])), text = (r) => (r.date ? r.date.slice(5) + (r.time ? " " + r.time : "") : "–");
  return JSON.parse(rows(c, "SELECT rows FROM units WHERE id=?", id)[0].rows).map((r) => {
    const l = at.get(r.uid);
    if (l) { assert.equal(text(l), text(r), "Sitzung und Zeile: " + r.stundenfrage); assert.ok(r.date || l.time === null, "ohne Termin auch ohne Beginn: " + r.stundenfrage); if (r.date) assert.equal(l.minutes, r.minutes, "Länge: " + r.stundenfrage); }
    return text(r);
  }).join(", ");
}
/* was an einer Einheit gespeichert ist: Stand, frühere Stände, Hinweis */
export function stored(c, id) {
  const [u] = rows(c, "SELECT * FROM units WHERE id=?", id), p = JSON.parse(u.params);
  return { version: u.version, source: u.source, updated: u.updated_at, start: p.start, end: p.end, now: show(p.weekdays || []), before: JSON.parse(u.times_before || "[]").map((x) => "bis " + x.until + ": " + show(x.weekdays)).join(" | "), revise: JSON.parse(u.revise || "null"), params: p };
}

/* Werkzeug des Konnektors aufrufen → {text, data: structuredContent, isError} */
export async function mcp(c, name, args) {
  await c.db.prepare("INSERT OR REPLACE INTO settings(key, value) VALUES('mcp', ?1)").bind(JSON.stringify({ hash: await sha256Hex("mcp|geheim"), createdAt: 1 })).run();
  const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } });
  const res = await worker.fetch(new Request("https://unterricks.test/mcp/geheim", { method: "POST", headers: { "Content-Type": "application/json" }, body }), c.env, { waitUntil: () => {} }), r = await res.json();
  assert.ok(r.result, name + ": " + JSON.stringify(r).slice(0, 300));
  return { text: r.result.content[0].text, data: r.result.structuredContent, isError: !!r.result.isError };
}

/* ---------- Ändern ---------- */
export const change = (from, classes, more = {}) => ({ from, classes: classes.map(([k, terms]) => ({ id: k.id, ...(terms === "out" ? { out: true } : { terms }) })), ...more });
export const preview = (c, body) => ok(c, "POST", "/timetable/preview", body);
/* Vorschau, dann Speichern mit ihrer Prüfsumme → {...Vorschau, saved: Antwort}. how = Antwort für jede herausgenommene Klasse, bei der die Vorschau fragt (Umbau 3.H4, B6) */
export const answers = (p, how) => { const list = p.classes.filter((k) => k.ask); return list.length ? { how: Object.fromEntries(list.map((k) => [k.id, how])) } : {}; };
export async function save(c, body, shift = true, how = "undated") {
  const p = await preview(c, body);
  return { ...p.preview, saved: await ok(c, "POST", "/timetable", { ...body, check: p.check, ...answers(p.preview, how), ...(body.unitId ? {} : { shift }) }) };
}
export async function swap(c, school, monday, week, shift = true, more = {}) {
  const body = { school, monday, week, ...more }, p = await preview(c, body);
  return { ...p.preview, saved: await ok(c, "PUT", "/school-weeks", { ...body, check: p.check, shift }) };
}
