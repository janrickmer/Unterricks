// Paket 4.H7 C: Geräte (12 Monate), „Meine Daten auf diesem Gerät“, IP-Prüfwerte mit Geheimnis, gescheitertes Leeren eines Live-Raums
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
register("data:text/javascript," + encodeURIComponent('export async function resolve(s, c, n) { return s === "cloudflare:workers" ? { url: "data:text/javascript," + ' +
  'encodeURIComponent("export class DurableObject {}"), shortCircuit: true } : n(s, c); }'));
const { fakeCtx } = await import("./fake-d1.mjs");
const worker = (await import("../../worker/index.js")).default;
const { sha256Hex, hmac } = await import("../../worker/lib.js"), { cleanupStatements, DEVICE_KEEP_MS } = await import("../../worker/db.js");
const R = await import("../../worker/reset.js");
const { forgetLocal } = await import("../../public/meinedaten.js");

const SECRET = "nur-test-geheimnis-meine-daten";
const put = (c, table, row) => c.db.raw.prepare("INSERT INTO " + table + "(" + Object.keys(row) + ") VALUES(" + Object.keys(row).map(() => "?") + ")").run(...Object.values(row));
const col = (c, sql) => c.db.raw.prepare(sql).all().map((x) => Object.values(x)[0]);
async function world() {
  const calls = [];
  const c = fakeCtx({ SETTINGS_SECRET: SECRET, LIVE: { idFromName: (n) => n, get: (id) => ({ fetch: async (u) => { calls.push(id + " " + u); return new Response("{}", { status: c.ok ? 200 : 500 }); } }) } });
  c.ok = true; c.calls = calls; c.now = Date.now();
  put(c, "lessons", { id: "1111111111111111", subject: "powi", klass: "8A", title: "Stunde", code: "K7AAAA", lesson_date: new Date(c.now).toISOString().slice(0, 10), created_at: 1, updated_at: 1 });
  for (const [id, seen] of [["ich", c.now], ["andere", c.now], ["alt", c.now - DEVICE_KEEP_MS - 1]]) {
    put(c, "student_devices", { id, token_hash: await sha256Hex("t-" + id), klass: "8A", subject: "powi", created_at: 1, last_seen: seen });
    put(c, "student_access", { device_id: id, lesson_id: "1111111111111111", joined_at: 1 });
    put(c, "wippe_shares", { id: "s-" + id, lesson_id: "1111111111111111", qk: "q", q: "Frage?", k: "k:2", num: id.length + seen % 7 + id.charCodeAt(2), code: id.slice(0, 3), items: "[]", at: c.now,
      voter: await hmac(SECRET, "wippe-freigabe|1111111111111111|" + id) });
  }
  return c;
}
const call = async (c, method, path, token) => {
  const res = await worker.fetch(new Request("https://unterricks.test" + path, { method, headers: token ? { Authorization: "Bearer " + token } : {} }), c.env, { waitUntil() {} });
  return { status: res.status, data: await res.json() };
};

test("Meine Daten: nur das eigene Gerät; Löschen nimmt Freigabe, Zugänge und Gerät, andere bleiben; unbekannt → 401 und kein neues Gerät", async () => {
  const c = await world();
  const d = (await call(c, "GET", "/api/student/me/data", "t-ich")).data;
  assert.equal(d.lessons.length, 1);
  assert.deepEqual(d.shares.map((x) => x.code), ["ich"]);
  assert.equal((await call(c, "DELETE", "/api/student/me", "t-ich")).status, 200);
  assert.deepEqual(col(c, "SELECT id FROM student_devices ORDER BY id"), ["alt", "andere"]);
  assert.deepEqual(col(c, "SELECT device_id FROM student_access ORDER BY 1"), ["alt", "andere"]);
  assert.deepEqual(col(c, "SELECT id FROM wippe_shares ORDER BY id"), ["s-alt", "s-andere"]);
  assert.ok(c.calls.some((x) => x.includes("/shares?removed=1")), "vom Beamer genommen");
  assert.equal((await call(c, "GET", "/api/student/me/data", "t-ich")).status, 401);
  assert.equal(col(c, "SELECT COUNT(*) FROM student_devices")[0], 2);
});

test("Nachts: Geräte, die 12 Monate nicht da waren, samt Zugängen weg; jüngere bleiben", async () => {
  const c = await world();
  await c.db.batch(cleanupStatements(c.db, c.now));
  assert.deepEqual(col(c, "SELECT id FROM student_devices ORDER BY id"), ["andere", "ich"]);
  assert.deepEqual(col(c, "SELECT device_id FROM student_access ORDER BY 1"), ["andere", "ich"]);
});

test("Live-Raum leeren: erst r.ok gilt; sonst Warteschlange, die der Browser nicht endlos abfragt und die später nachholt", async () => {
  const c = await world();
  c.ok = false;
  assert.equal(await R.raumLeeren(c, "2222222222222222"), false);
  assert.equal(await R.pendingCount(c.db, c.now), 0);
  assert.equal(await R.pendingCount(c.db, c.now + R.RESET_RETRY_MS), 1);
  assert.equal(await R.cleanupRound({ ...c, now: c.now + R.RESET_RETRY_MS }), 0, "scheitert wieder: der Browser fragt nicht weiter");
  assert.equal(col(c, "SELECT COUNT(*) FROM reset_queue")[0], 1, "bleibt für später");
  c.ok = true;
  assert.equal(await R.cleanupRound({ ...c, now: c.now + 3 * R.RESET_RETRY_MS }), 0);
  assert.equal(col(c, "SELECT COUNT(*) FROM reset_queue")[0], 0);
});

test("Im Browser gehen die Einträge der Schüler:innen, die der Lehrkraft bleiben", () => {
  const fake = (keys) => { const m = new Map(keys.map((k) => [k, "x"])); return { get length() { return m.size; }, key: (i) => [...m.keys()][i], getItem: (k) => m.get(k) ?? null, removeItem: (k) => m.delete(k), m }; };
  const s = fake(["u.stoken", "u.dev", "u.ttoken", "u.sl.f.abc", "u.poll.a:1.5", "u.wippe.x", "u.kalender"]);
  forgetLocal(s);
  assert.deepEqual([...s.m.keys()].sort(), ["u.dev", "u.kalender", "u.ttoken"]);
  const t = fake(["u.stoken", "u.dev"]);
  forgetLocal(t);
  assert.equal(t.m.size, 0);
});
