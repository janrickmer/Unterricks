// Was die neuen Seiten vom Server brauchen (Umbau 3.H2 Teil B), über die echten Routen: „Zuletzt bearbeitet“, die Sitzungen einer Einheit in ihrer Reihenfolge,
// unterrichtsfreie Tage. Daten erfunden
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
const NO_LIVE = 'export async function resolve(s, c, n) { return s === "cloudflare:workers" ? { url: "data:text/javascript,export class DurableObject {}", shortCircuit: true } : n(s, c); }';
register("data:text/javascript," + encodeURIComponent(NO_LIVE));
const { fakeCtx } = await import("./fake-d1.mjs");
const worker = (await import("../../worker/index.js")).default;
const { sha256Hex } = await import("../../worker/lib.js");
const { berlinTime } = await import("../../public/shared.js");
const TOKEN = "lehrkraft-token-123", realNow = Date.now;
let clock = berlinTime("2026-11-10", "10:00");
Date.now = () => clock; after(() => { Date.now = realNow; });
async function ctx() {
  const c = fakeCtx(); c.env.SETTINGS_SECRET = "nur-fuer-den-test-0123456789abcdef";
  await c.db.prepare("INSERT INTO teacher_tokens(token_hash, device_hash, created_at, expires_at, last_used) VALUES(?1, 'd', 1, 4e12, 4e12)").bind(await sha256Hex(TOKEN)).run();
  return c;
}
async function api(c, method, path, body, pub = false) {
  const res = await worker.fetch(new Request("https://unterricks.test" + (pub ? "" : "/api/teacher") + path, { method, headers: { "Content-Type": "application/json", ...(pub ? {} : { Authorization: "Bearer " + TOKEN }) }, body: body && JSON.stringify(body) }), c.env, { waitUntil: () => {} });
  const d = await res.json(); assert.equal(res.status, 200, method + " " + path + ": " + d.error); return d;
}
const row = (q, date = null, extra = {}) => ({ stundenfrage: q, ablauf: [], schritt: null, date, minutes: 45, time: date ? "08:00" : null, ...extra });
async function unitWith(c, where, title, rows) {
  const u = (await api(c, "POST", "/units", { ...where, title })).unit;
  const v = (await api(c, "PATCH", "/units/" + u.id, { plan: { lernaufgabe: "Schaubild", schritte: [] }, rows, baseVersion: u.version })).unit;
  clock += 1000;
  return (await api(c, "POST", "/units/" + v.id + "/sessions", {})).unit;
}

test("B2: „Zuletzt bearbeitet“ (recent): beide Schulen, zuletzt geändert zuerst, höchstens 50", async () => {
  const c = await ctx();
  const gs = (await api(c, "POST", "/courses", { school: "gs", grade: 3, classes: ["c"], religion: false, subjectName: "Sachunterricht", schoolYear: "2026/27", weekdays: [], classSize: null })).course;
  const gy = await unitWith(c, { subject: "powi", klass: "8A" }, "Gym", [row("G1", "2026-11-16"), row("G2", "2026-11-17")]);
  const gr = await unitWith(c, { subject: "gs", klass: gs.id }, "Grund", [row("K1", "2026-11-18")]);
  const l = (u, i) => u.lessons.find((x) => x.row === u.rows[i].uid).id;
  clock += 5000; await api(c, "PATCH", "/lessons/" + l(gy, 0), { ideas: "zuletzt geändert" });
  const r = (await api(c, "GET", "/lessons?recent=6")).lessons;
  assert.deepEqual([r[0].id, r[1].id, r.length, r.some((x) => x.subject === "gs"), r.some((x) => x.subject === "powi")], [l(gy, 0), l(gr, 0), 3, true, true]);
  for (let i = 0; i < 52; i++) await api(c, "POST", "/lessons", { subject: "powi", klass: "8A", title: "L" + i, date: "2026-11-20", durationMin: 45 }).catch(() => c.db.raw.prepare("INSERT INTO lessons(id, subject, klass, title, code, created_at, updated_at) VALUES(?, 'powi', '8A', ?, ?, 1, 1)").run(String(i).padStart(16, "a"), "L" + i, "C" + String(i).padStart(5, "0")));
  assert.equal((await api(c, "GET", "/lessons?recent=500")).lessons.length, 50, "Obergrenze");
});

test("K21, DM 5.2: Sitzungsseite und Ansicht für Kolleg:innen: Sitzungen der Einheit in Zeilenfolge mit Nummer (Zeilenfolge ≠ Datumsfolge)", async () => {
  const c = await ctx();
  const u = await unitWith(c, { subject: "powi", klass: "8A" }, "Reihenfolge", [row("Erste", "2026-11-19"), row("Zweite", "2026-11-16"), row("Dritte", "2026-11-18")]);
  const byRow = u.rows.map((r) => u.lessons.find((l) => l.row === r.uid).id);
  const one = (await api(c, "GET", "/lessons/" + byRow[1])).lesson, unit = one.unit || (await api(c, "GET", "/lessons/" + byRow[1])).unit;
  assert.deepEqual((unit.sessions || []).map((s) => s.id).sort(), byRow.slice().sort(), "unit.sessions nennt alle Sitzungen der Einheit");
  const link = (await api(c, "POST", "/colleague-links", { scope: "unit", id: u.id, name: "Frau Beispiel" })).link;
  const token = (link.url.match(/kollegium\/([A-Za-z0-9_-]{32})/) || [])[1];
  const d = await api(c, "POST", "/api/kollegium/ansicht", { token }, true);
  assert.deepEqual(d.lessons.map((l) => [l.n, l.id]), byRow.map((id, i) => [i + 1, id]));
});

test("B8: GET /courses nennt die unterrichtsfreien Tage", async () => {
  const c = await ctx();
  await api(c, "GET", "/courses");
  c.db.raw.prepare("INSERT INTO free_days(id, date_from, date_to, label, scope, created_at, updated_at) VALUES(?, '2026-12-21', '2027-01-08', 'Weihnachtsferien', 'both', 1, 1)").run("a".repeat(16));
  assert.deepEqual((await api(c, "GET", "/courses")).freeDays.map((f) => f.label), ["Weihnachtsferien"]);
});
