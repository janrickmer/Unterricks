// Klassen je Schuljahr (Umbau 3.H2 Teil A, Kriterien 5–7; docs/umbau/DATENMODELL.md 3.4, 3.5, 12, 13): Nachbarsitzungen auf jedem Weg, der sie sucht (Seite der Lehrkraft,
// Schüler:innen, Konnektor, Podcast, Selbstlern-Phase), Beitritt mit dem Sitzungscode, course_id auf jedem Weg, der eine Einheit oder Sitzung anlegt oder wiederherstellt, und keine
// Kennung eines Eintrags in Antworten nach außen. Alles über den Einstieg (worker/index.js): D1 auf SQLite, echter Live-Raum, feste Uhr. Frei erfundene Inhalte.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { register } from "node:module";
import { raumSpeicher, oeffneRaumSpeicher } from "../../server/laufzeit/raeume.mjs";
register("data:text/javascript," + encodeURIComponent('export async function resolve(s, c, n) { return s === "cloudflare:workers" ? { url: "data:text/javascript," + ' +
  'encodeURIComponent("export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }"), shortCircuit: true } : n(s, c); }'));
const { fakeCtx } = await import("./fake-d1.mjs");
const worker = (await import("../../worker/index.js")).default;
const KS = await import("../../worker/classes.js"), L = await import("../../worker/lessons.js"), SUB = await import("../../worker/substitute.js"), PC = await import("../../worker/podcast.js");
const { LiveRoom } = await import("../../worker/live.js"), { sha256Hex } = await import("../../worker/lib.js"), { setSetting } = await import("../../worker/db.js");
const S = await import("../../public/shared.js");

/* ---------- Uhr, Datenbank, Aufrufe ---------- */
const TOKEN = "lehrkraft-token-nachbarn", FAR = 4e12, SHEET = "AEH4VY", DAY = "2027-02-04", NOW = DAY + "T09:00:00Z", Y27 = "2026/27";   // Do, 04.02.2027, 10 Uhr: erste Woche des zweiten Halbjahres
const realNow = Date.now;
let clock = Date.parse(NOW), seq = 0;
Date.now = () => clock;
test.after(() => { Date.now = realNow; });
const at = async (iso, fn) => { const old = clock; clock = Date.parse(iso); try { return await fn(); } finally { clock = old; } };
const hex = (n) => (++seq).toString(16).padStart(n, "0"), codeOf = (n) => "K7" + [9, 6, 3, 0].map((b) => "23456789"[(n >> b) & 7]).join("");
const put = (c, table, row) => { c.db.raw.prepare("INSERT INTO " + table + "(" + Object.keys(row) + ") VALUES(" + Object.keys(row).map(() => "?") + ")").run(...Object.values(row)); return row.id; };
const all = (c, sql, ...a) => c.db.raw.prepare(sql).all(...a).map((x) => ({ ...x })), count = (c, from, ...a) => all(c, "SELECT COUNT(*) AS n FROM " + from, ...a)[0].n;
async function base() {
  const rooms = new Map(), c = fakeCtx({ SETTINGS_SECRET: "nur-test-geheimnis-nachbarn", RENDER_GAP_MS: "0" }), seen = [];
  c.env.AI = { run: async (m, x) => { seen.push(x.messages); return { response: "Macht braucht Kontrolle." }; } };
  c.env.LIVE = { idFromName: (n) => n, get: (id) => ({ fetch: async (u, o) => { if (!rooms.has(id)) rooms.set(id, new LiveRoom(roomCtx(), c.env)); return rooms.get(id).fetch(new Request(u, o)); } }) };
  put(c, "teacher_tokens", { token_hash: await sha256Hex(TOKEN), device_hash: "d", created_at: 1, expires_at: FAR, last_used: 1 });
  await setSetting(c.db, "mcp", { hash: await sha256Hex("mcp|geheim"), createdAt: 1 });
  await ok(c, "GET", "/api/subjects");   // der erste Aufruf ordnet Klassen zu – was die Tests danach ohne Eintrag anlegen, bleibt ohne
  return Object.assign(c, { rooms, seen });
}
const ctx = { waitUntil: () => {} };
async function api(c, method, path, body, token = TOKEN) {
  const raw = body instanceof Uint8Array, headers = { "Content-Type": raw ? "application/pdf" : "application/json", ...(raw ? { "Content-Length": String(body.length) } : {}), ...(token ? { Authorization: "Bearer " + token } : {}) };
  const res = await worker.fetch(new Request("https://unterricks.test" + path, { method, headers, body: body === undefined || raw ? body : JSON.stringify(body) }), c.env, ctx), text = await res.text();
  return { status: res.status, text, data: JSON.parse(text), all: text + JSON.stringify([...res.headers]) };
}
const ok = async (...a) => { const r = await api(...a); assert.equal(r.status, 200, a[1] + " " + a[2] + ": " + r.text); return r.data; };
async function tool(c, name, args) {
  const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } });
  const r = (await (await worker.fetch(new Request("https://unterricks.test/mcp/geheim", { method: "POST", body }), c.env, ctx)).json()).result;
  return { text: r.content[0].text, isError: !!r.isError, data: r.structuredContent };
}
/* Eintrag (Lerngruppe in einem Fach und Schuljahr) → Kennung; Sitzung direkt in die Datenbank (course null = ohne course_id); Gerät mit Klasse und Fach → Token; Raum einer Live-Präsentation */
async function entry(c, subject, group, year = Y27, x = {}) { const e = { ...KS.blankEntry(subject, group, year), ...x }; await c.db.batch(KS.createStmts(c.db, [e], clock)); return e.id; }
const lesson = (c, subject, klass, course, date, x = {}) => { const id = hex(16);
  return put(c, "lessons", { id, subject, klass, course_id: course, title: "Stunde " + id, lesson_date: date, start_time: "08:00", duration_min: 45, code: codeOf(seq), created_at: seq, updated_at: 1, ...x }); };
async function device(c, klass, subject = "powi") { const t = "geraet-" + hex(8); put(c, "student_devices", { id: hex(16), token_hash: await sha256Hex(t), klass, subject, created_at: clock, last_seen: clock }); return t; }
const codeFor = (c, id) => all(c, "SELECT code FROM lessons WHERE id=?", id)[0].code, join = (c, t, id, body = {}) => api(c, "POST", "/api/student/join", { code: codeFor(c, id), ...body }, t);
function roomCtx() {
  const socks = [], of = (ws) => socks.find((x) => x.ws === ws);
  return { socks, storage: raumSpeicher(oeffneRaumSpeicher(":memory:"), "0".repeat(64)), acceptWebSocket(ws, tags) { socks.push({ ws, tags }); }, setWebSocketAutoResponse() {},
    getWebSockets: (tag) => socks.filter((s) => !tag || s.tags.includes(tag)).map((s) => s.ws), getTags: (ws) => (of(ws) ? of(ws).tags : []) };
}

/* ---------- Nachbarsitzungen (DATENMODELL 12) ----------
   Name: [Klasse, Schuljahr, Tag, Fach]. Jede Sitzung hat einen Zwischenstopp, eine Hausaufgabe und dasselbe Feibeitsblatt. NEXT = die richtigen Nachbarn; alle anderen haben keine */
const DAYS = { alt1: ["8A", "2025/26", "2026-06-18"], alt2: ["8A", "2025/26", "2026-06-25"], neu1: ["8A", Y27, "2026-08-13"], neu2: ["8A", Y27, "2026-08-20"], q1a: ["Q1-GK", Y27, "2027-01-21"],
  q1b: ["Q1-GK", Y27, "2027-01-28"], q2a: ["Q2-GK", Y27, DAY], q2b: ["Q2-GK", Y27, "2027-02-11"], gkalt: ["Q2-GK", "2025/26", "2026-06-24"], lk1: ["Q1-LK", Y27, "2027-01-29"],
  lk2: ["Q2-LK", Y27, "2027-02-05"], q3: ["Q3-GK", Y27, "2027-01-30"], q4: ["Q4-GK", Y27, "2027-02-05"], b8: ["8B", Y27, "2026-08-12"], eth: ["Q2-GK", Y27, "2027-02-02", "ethik"] };
const NEXT = { alt1: "alt2", neu1: "neu2", q1a: "q1b", q1b: "q2a", q2a: "q2b", lk1: "lk2", q3: "q4" }, PREV = Object.fromEntries(Object.entries(NEXT).map(([a, b]) => [b, a]));
const STOP = (k) => "**1) Einstieg**\n- Karikatur\n" + S.STOP_LINE + "\n**2) Offen bei " + k + "**\n- Urteil fällen";
const OPEN = /Nicht geschafft \(nach dem Zwischenstopp\):\n<<<\n\*\*2\) Offen bei (\w+)\*\*/, openIn = (t) => (OPEN.exec(t) || [])[1] || null;   // offener Teil der vorigen Stunde in Prompts und get_lesson
async function world() {
  const c = await base(), id = {}, es = {};
  for (const [k, [klass, year, date, subject = "powi"]] of Object.entries(DAYS)) {
    const g = [subject, S.groupKeyOf(klass), year];
    id[k] = lesson(c, subject, klass, es[g] ??= await entry(c, ...g), date, { title: "Stunde " + k, portal: STOP(k), portal_version: 1, homework: "Lies den Text zu " + k + "." });
    put(c, "fb_sheets", { lesson_id: id[k], code: SHEET, title: "Blatt Macht", created_at: 1 });
  }
  return { c, id, T: (k) => "/api/teacher/lessons/" + id[k] };
}
const title = (r) => (r ? r.title.replace("Stunde ", "") : null);

test("Nachbarsitzungen: In der ersten Q2-Stunde erscheint der Zwischenstopp der letzten Q1-Stunde; die 8A zweier Schuljahre sieht sich nie, GK und LK, Q2 und Q3, 8A und 8B, Politik und Ethik auch nicht – jede Funktion in worker/lessons.js, Sitzungsseite, Speichern, Notfall-KI", async () => {
  const { c, id, T } = await world();
  for (const k of Object.keys(DAYS)) {
    const l = await L.getLesson(c.db, id[k]), d = await ok(c, "GET", T(k)), stop = d.previousStop, p = PREV[k] || null, n = NEXT[k] || null, date = n && DAYS[n][2], next = n && { date, startTime: "08:00" };
    assert.deepEqual([title(await L.previousLesson(c.db, l)), title(await L.followingLesson(c.db, l)), title(stop), title(d.nextLesson), ((await L.nextSessionStmt(c.db, l).first()) || {}).id], [p, n, p, n, n ? id[n] : undefined], k);
    assert.equal(!!stop && stop.open.includes("Offen bei " + p + "**"), !!p, k + ": offener Teil der vorigen Stunde");
    assert.deepEqual([await L.nextSession(c.db, l), await L.nextTeacherLesson(c.db, l)], [next, next], k);
    assert.deepEqual([await L.nextLessonDate(c.db, l), await L.nextTeacherLessonDate(c.db, l), d.lesson.nextDate, d.teacherNextDate], [date, date, date, date], k + ": Fälligkeit der Hausaufgabe, nächste Stunde mit der Lehrkraft");
    assert.deepEqual([(await L.sheetsAgainStmt(c.db, l).all()).results, d.sheets].map((x) => x.map((s) => !!s.again)), [[!!p], [!!p]], k + ": wieder gebraucht nur nach einer früheren Sitzung derselben Lerngruppe");
    assert.equal((await ok(c, "PATCH", T(k), { homework: "Lies weiter." })).lesson.nextDate, date, k + ": Antwort auf das Speichern");
  }
  for (const k of ["q2a", "neu1"]) { await ok(c, "POST", T(k) + "/chat", { message: "Wie steigen wir ein?" }); assert.equal(openIn(c.seen.pop()[0].content), PREV[k] || null, k + ": Prompt der Notfall-KI"); }
});

test("Konnektor: get_lesson, update_lesson (zwischenstopp), link_feibeitsblatt, save_selbstlern und add_material_pdf suchen Nachbarn mit derselben Bedingung", async () => {
  const { c, id, T } = await world(), dump = async (k) => (await tool(c, "get_lesson", { lesson_id: id[k] })).text, both = async (name, args) => [await tool(c, name, { lesson_id: id.q2a, ...args }), await tool(c, name, { lesson_id: id.neu1, ...args })];
  const others = (t, k) => Object.keys(DAYS).filter((x) => x !== k && new RegExp("\\b" + x + "\\b").test(t)), t = await dump("q2a");
  assert.deepEqual([others(await dump("neu1"), "neu1"), others(t, "q2a"), openIn(t)], [[], ["q1a", "q1b"], "q1b"], "nichts aus der 8A des Vorjahres, aus dem Q-Kurs nur Q1");
  assert.match(t, /Feibeitsblätter früherer Sitzungen dieses Kurses[^#]*aus „Stunde q1b“ vom[^#]*aus „Stunde q1a“ vom/);
  assert.deepEqual((await both("update_lesson", { zwischenstopp: "uebernehmen" })).map((r) => r.isError && r.text), [false, "Die vorige Sitzung hat keinen Zwischenstopp."]);
  assert.deepEqual((await both("link_feibeitsblatt", { code: SHEET })).map((r) => r.data.again), [true, false]);
  // Selbstlern-Phase in der letzten Q1-Stunde bzw. in der letzten Stunde der alten 8A: Hausaufgabe, Musterlösung und der Hinweis in der Stunde danach
  const html = "<!doctype html><html><head></head><body><h1>Musterlösung</h1><p>Macht wird geteilt.</p></body></html>", due = {};
  for (const k of ["q1b", "alt2"]) {
    const m = await tool(c, "add_material_pdf", { lesson_id: id[k], bereich: "schueler", titel: "Musterlösung " + k, html, selbstlern: true, musterloesung: true });
    const r = await tool(c, "save_selbstlern", { lesson_id: id[k], schulportal: "**1) Selbstlern-Phase**\n- Stationen", stationen: [{ titel: "Lesen", typ: "aufgabe", anleitung: "Lies den Text." }] });
    due[k] = [m.isError || r.isError, m.text.includes("04.02.2027"), r.data.hausaufgabe_bis];
  }
  assert.deepEqual(due, { q1b: [false, true, DAY], alt2: [false, false, null] });
  assert.match(await dump("q2a"), /## Vorher ohne Lehrkraft: Selbstlern-Phase\n[^#]*„Stunde q1b“/);
  assert.match(await dump("q1b"), /Musterlösung: „Musterlösung q1b\.pdf“[^\n]*04\.02\.2027/);
  const lines = async (k) => /Stunde (\w+)/.exec((await SUB.selbstlernBeforeLines(c.db, await L.getLesson(c.db, id[k]), null)).join("\n"))?.[1];
  assert.deepEqual([await lines("q2a"), await lines("neu1"), await lines("q1a"), (await dump("neu1")).includes("Vorher ohne Lehrkraft")], ["q1b", undefined, undefined, false]);
  assert.equal((await ok(c, "GET", T("q1a"))).teacherNextDate, DAY, "die nächste Stunde MIT der Lehrkraft überspringt die Selbstlern-Phase, auch über den Halbjahreswechsel");
});

test("Podcast: der offene Teil der letzten Q1-Stunde steht in der ersten Q2-Stunde, die neue 8A bekommt nichts aus dem Vorjahr", async () => {
  const { c, id } = await world(), carry = async (k) => (await ok(c, "GET", "/api/teacher/podcast/plan?day=" + DAYS[k][2])).sessions.find((s) => s.id === id[k]).carry, x = await carry("q2a");
  assert.deepEqual([x.state, x.date, x.text.includes("Offen bei q1b"), await at("2026-08-13T05:00:00Z", () => carry("neu1"))], ["open", "2027-01-28", true, undefined]);
  for (const [k, [, , date]] of Object.entries(DAYS)) {
    const r = (await c.db.prepare(PC.PODCAST_SESSIONS_SQL).bind(date, date).all()).results.find((x) => x.id === id[k]);
    assert.equal(r.prev && JSON.parse(r.prev).id, PREV[k] ? id[PREV[k]] : null, k);
  }
});

test("Die zuletzt verwendete Druckanzahl sucht nach course_id, ohne sie nach klass: aus Q1 gilt sie in Q2, aus der 8A des Vorjahres nicht in der neuen", async () => {
  const { c, id, T } = await world(), print = async (k, q = "") => { const f = (await ok(c, "POST", T(k) + "/print?name=Blatt.pdf" + q, new TextEncoder().encode("%PDF-1.4"))).file.id; return all(c, "SELECT print_copies AS n FROM files WHERE id=?", f)[0].n; };
  await print("alt2", "&copies=31"); await print("q1b", "&copies=19"); id.ohne = lesson(c, "powi", "8A", null, "2026-09-03");
  assert.deepEqual([await print("q2a"), await print("lk2"), await print("ohne"), await print("neu1")], [19, 1, 31, 1]);
});

const file = (c, lesson_id, x) => put(c, "files", { id: hex(16), lesson_id, area: "student", kind: "file", name: "Text.pdf", mime: "application/pdf", size: 9, status: "ready", created_at: 1, updated_at: 1, ...x });
/* Selbstlern-Phase mit einem Erklär-Chatbot und einem Escape-Room (wie save_selbstlern sie ablegt) */
const selbst = (c, id) => put(c, "substitutes", { lesson_id: id, status: "selbstlern", created_at: 1, updated_at: 1, proposal: JSON.stringify({ kind: "selbstlern", v: 1,
  stationen: [{ id: "a1b2c3d4", titel: "Erklären", typ: "erklaer_chatbot", anleitung: "Erkläre dem Chatbot die Gewaltenteilung.", bot: { erklaeren: "Gewaltenteilung", kernpunkte: ["drei Gewalten"] } }],
  escape_room: { name: "Turm", titel: "Der Turm", untertitel: "Macht", stationen: [] } }) });

test("Schüler:innen: Fälligkeit der Hausaufgabe, „nicht die aktuellste Sitzung“, wieder gebrauchtes Blatt, Musterlösung und Chatbots der Selbstlern-Phase folgen derselben Bedingung", async () => {
  const { c, id } = await world(), gk = await device(c, "Q1-GK"), a8 = await device(c, "8A"), sol = Object.fromEntries(["q1b", "alt2"].map((k) => [k, file(c, id[k], { release_after: "next" })]));
  const view = async (t, k) => { assert.equal((await join(c, t, id[k])).data.state, "open", k); return ok(c, "GET", "/api/student/lessons/" + id[k], undefined, t); };
  // [Hausaufgabe bis, nicht die aktuellste, Musterlösungen, frei ab, Link zur Datei, letztes Neuladen der Seite]
  const short = async (t, k) => { const v = await view(t, k), [w] = v.changesAt.slice().sort((a, b) => b - a);
    return [v.homework && v.homework.dueDate, v.newer, v.solution.files.length, v.solution.next && v.solution.next.date, (await api(c, "POST", "/api/student/files/" + sol[k] + "/link", {}, t)).status, w ? S.berlinToday(w) : null]; };
  // in der letzten Viertelstunde (08:35 Uhr) – und nach dem Beginn der ersten Q2-Stunde bzw. der neuen 8A
  assert.deepEqual(await at("2027-01-28T07:35:00Z", () => short(gk, "q1b")), [DAY, false, 0, DAY, 404, DAY], "letzte Q1-Stunde: fällig zur ersten Q2-Stunde");
  assert.deepEqual(await at("2026-06-25T06:35:00Z", () => short(a8, "alt2")), [null, false, 0, null, 404, "2026-06-25"], "letzte Stunde der alten 8A: keine nächste, auch wenn die neue schon geplant ist");
  assert.deepEqual([await short(gk, "q1b"), await short(a8, "alt2")], [[DAY, true, 1, null, 200, null], [null, false, 0, null, 404, null]]);
  assert.deepEqual([(await view(gk, "q2a")).sheets[0].again, (await view(a8, "neu1")).sheets[0].again, (await view(a8, "neu2")).sheets[0].again], [true, undefined, true]);
  // Selbstlern-Phase: Begriffshilfe und Erklär-Chatbot bis zur nächsten Stunde mit der Lehrkraft (Do, 04.02., 8 Uhr); in der alten 8A bleibt die Hausaufgabe ohne Termin
  for (const k of ["q1b", "alt2"]) selbst(c, id[k]);
  const v = await at("2027-01-28T09:00:00Z", () => view(gk, "q1b")), w = await at("2026-06-25T08:00:00Z", () => view(a8, "alt2")), end = Date.parse("2027-02-04T07:00:00Z");
  assert.deepEqual([v.homework.dueDate, v.explain.end, v.aiHelp.end, v.explain.untilNext, w.homework.dueDate, w.explain.untilNext], [DAY, end, end, true, null, false]);
  const ask = (iso, t, k) => at(iso, async () => (await api(c, "POST", "/api/student/lessons/" + id[k] + "/ask", { consent: true, question: "Was ist Macht?" }, t)).status);
  assert.deepEqual([await ask("2027-02-03T20:00:00Z", gk, "q1b"), await ask("2027-02-04T07:30:00Z", gk, "q1b"), await ask("2026-08-12T10:00:00Z", a8, "alt2")], [200, 403, 403]);
});

test("Eine Sitzung ohne course_id findet ihre Nachbarn (gleiches Fach, gleiches klass) und wird von ihnen gefunden (Lerngruppe) – auch über die Routen und den Konnektor", async () => {
  const c = await base(), a8 = await entry(c, "powi", "8A"), gk = await entry(c, "powi", "Q12-GK"), id = {}, none = [null, null];
  for (const [k, klass, course, date, subject = "powi"] of [["a1", "8A", a8, "2026-11-05"], ["a2", "8A", null, "2026-11-12"], ["a3", "8A", a8, "2026-11-19"], ["q0", "Q1-GK", null, "2027-01-21"], ["q1", "Q1-GK", null, "2027-01-28"],
    ["q2", "Q2-GK", gk, DAY], ["b8", "8B", null, "2026-11-11"], ["eth", "8A", null, "2026-11-13", "ethik"], ["lk", "Q1-LK", null, "2027-02-01"], ["q3", "Q3-GK", null, "2027-02-02"]])
    id[k] = lesson(c, subject, klass, course, date, { title: k, portal: STOP(k), homework: "Lies." });
  const want = { a1: [null, "a2"], a2: ["a1", "a3"], a3: ["a2", null], q0: [null, "q1"], q1: ["q0", null], q2: ["q1", null], b8: none, eth: none, lk: none, q3: none };
  for (const [k, [prev, next]] of Object.entries(want)) {
    const l = await L.getLesson(c.db, id[k]), d = await ok(c, "GET", "/api/teacher/lessons/" + id[k]), t = (await tool(c, "get_lesson", { lesson_id: id[k] })).text;
    assert.deepEqual([title(await L.previousLesson(c.db, l)), title(await L.followingLesson(c.db, l)), title(d.previousStop), title(d.nextLesson), openIn(t)], [prev, next, prev, next, prev], k);
  }
  const s = await device(c, "8A"), view = async (k) => { await join(c, s, id[k]); const v = await ok(c, "GET", "/api/student/lessons/" + id[k], undefined, s); return [v.homework && v.homework.dueDate, v.newer]; };
  assert.deepEqual(await at("2026-11-12T07:35:00Z", async () => [await view("a1"), await view("a2")]), [["2026-11-12", true], ["2026-11-19", false]]);
  assert.deepEqual([await view("a2"), await view("a3")], [["2026-11-19", true], [null, false]]);
});

test("Fehlt course_id in der Abfrage (undefined), wirft jede Funktion, die Nachbarn sucht; null ist erlaubt", async () => {
  const { c, id } = await world(), { course_id: own, ...l } = await L.getLesson(c.db, id.q2a), names = ["previousLesson", "followingLesson", "nextSessionStmt", "nextSession", "nextLessonDate", "nextTeacherLesson", "nextTeacherLessonDate", "sheetsAgainStmt"];
  assert.match(own, /^gy[0-9a-f]{8}$/);
  for (const [name, f] of [...names.map((n) => [n, L[n]]), ["selbstlernBeforeLines", (db, x) => SUB.selbstlernBeforeLines(db, x, null)]]) {
    await assert.rejects(async () => f(c.db, l), /course_id/, name);
    await assert.doesNotReject(async () => f(c.db, { ...l, course_id: null }), name);
  }
});

test("Die Bedingung steht als einzelne Zweige da, damit SQLite für jeden einen Index nimmt: Keine Abfrage nach Nachbarn liest alle Sitzungen", async () => {
  const { c, id, T } = await world(), sqls = new Set([PC.PODCAST_SESSIONS_SQL]), s = await device(c, "Q2-GK"), m = { ...c, env: { ...c.env, DB: { ...c.db, prepare: (q) => { sqls.add(q); return c.db.prepare(q); } } } };
  await ok(m, "GET", T("q2a")); await tool(m, "get_lesson", { lesson_id: id.q2a }); await join(m, s, id.q2a); await ok(m, "GET", "/api/student/lessons/" + id.q2a, undefined, s);
  const near = [...sqls].filter((q) => /course_id IS NULL AND /.test(q) && /lesson_date ?[<>]/.test(q));
  assert.ok(near.length >= 8, "vorige, nächste, Fälligkeit, mit Lehrkraft, spätere, wieder gebraucht, frühere Blätter, Selbstlern-Phase davor, Podcast: " + near.length);
  for (const q of near) {
    const plan = all(c, "EXPLAIN QUERY PLAN " + q, ...Array(Math.max(...[...q.matchAll(/\?(\d+)/g)].map((x) => +x[1]))).fill("x")).map((x) => x.detail);
    assert.ok(!plan.some((x) => /^SCAN (x|p|l|lessons)\b/.test(x)), q.slice(0, 160) + "\n" + plan.join("\n"));
  }
});

/* Quelltext des Workers ohne Kommentare {Datei: Text} und seine SQL-Texte (zusammengesetzte Zeichenketten verbunden) [[Datei, Text]] */
const SRC = Object.fromEntries(readdirSync(new URL("../../worker/", import.meta.url)).filter((f) => f.endsWith(".js")).map((f) => [f, readFileSync(new URL("../../worker/" + f, import.meta.url), "utf8")
  .replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1")]));
const SQL = Object.entries(SRC).flatMap(([f, x]) => (x.replace(/"\s*\+\s*([^"]*?)\s*\+\s*"/g, "§$1§").replace(/"\s*\+\s*"/g, "").match(/"(?:[^"\\\n]|\\.)*"/g) || []).map((q) => [f, q]));

test("Quelltext: In worker/ gibt es keine eigene Nachbar-Bedingung mehr (Fach und Klasse neben einem Vergleich des Datums) – außer in der Grundschule, dort ist klass der Eintrag; jedes INSERT nennt course_id", () => {
  const own = SQL.filter(([, q]) => /lesson_date\s*(?:[<>=]|BETWEEN|IN\b)/.test(q) && /subject\s*=/.test(q) && /klass\s*(?:=|IN\b)/.test(q)), gs = own.filter(([, q]) => /subject='(?:gs|§GS_SUBJECT§)'/.test(q));
  assert.deepEqual(own.filter((x) => !gs.includes(x)).map(([f, q]) => f + ": " + q.slice(0, 200)), []);
  // parents.js: Dateien früherer Sitzungen, nächste und frühere Sitzung, Liste des Links · podcast.js: Dateien für Verweise · printjobs.js: wieder gebrauchte Bildkarten
  assert.deepEqual(gs.map(([f]) => f), ["parents.js", "parents.js", "parents.js", "podcast.js", "printjobs.js"]);
  assert.deepEqual(Object.keys(SRC).filter((f) => f !== "classes.js" && SRC[f].includes("neighbourSql(")), ["lessons.js", "mcp.js", "podcast.js", "substitute.js"]);
  assert.deepEqual(SQL.flatMap(([f, q]) => [...q.matchAll(/INSERT (?:OR \w+ )?INTO (?:lessons|units)\b\s*\(([^)]*)\)/g)].map((m) => [f, /\bcourse_id\b/.test(m[1])])), ["gs.js", "lessons.js", "lessons.js", "units.js", "units.js"].map((f) => [f, true]));
});

/* ---------- Beitritt mit dem Sitzungscode (DATENMODELL 3.5) ---------- */
test("Beitritt mit dem Code: gleiches Fach und gleiches klass, gleiche Lerngruppe oder eine Klasse aus dem Eintrag der Sitzung; ohne Eintrag oder Klassen darin gelten die Fach-Einstellungen", async () => {
  const c = await base(), id = {}, add = async (k, subject, klass, date, year, members) => { id[k] = lesson(c, subject, klass, year && await entry(c, subject, S.groupKeyOf(klass), year, members ? { members } : {}), date); };
  // der Kurs Jg. 8 hatte im Vorjahr die 8A und die 8C; der von heute hat die 8A und die 8B (so steht es auch in den Fach-Einstellungen); 2024/25 nennt keine Klassen
  await add("a8", "powi", "8A", DAY, Y27); await add("q2", "powi", "Q2-GK", DAY, Y27); await add("lk", "powi", "Q2-LK", DAY, Y27); await add("q3", "powi", "Q3-GK", DAY, Y27); await add("a8alt", "powi", "8A", "2026-06-25", null);
  await add("k26", "evrel", "8-K", "2026-06-24", "2025/26", ["8A", "8C"]); await add("k27", "evrel", "8-K", DAY, Y27, ["8A", "8B"]); await add("k25", "evrel", "8-K", "2025-06-25", "2024/25"); await add("ek", "evrel", "E-K", DAY, Y27, ["EA", "EB"]);
  await add("ohne", "evrel", "8-K", DAY, null); await add("leer", "evrel", "9-K", DAY, null); id.weg = lesson(c, "evrel", "8-K", "gy00000000", DAY); id.q1 = lesson(c, "powi", "Q1-GK", home(c, "lessons", id.q2)[1], "2027-01-28");
  assert.deepEqual(JSON.parse(all(c, "SELECT value FROM settings WHERE key='subjects'")[0].value).evrel.courses["8"], ["8A", "8B"], "Fach-Einstellungen = Eintrag von heute");
  const yes = "8A powi a8, 8A powi a8alt, Q2-GK powi q2, Q1-GK powi q2, Q2-GK powi q1, Q1-LK powi lk, Q4-GK powi q3, 8A evrel k26, 8C evrel k26, 8B evrel k27, 8-K evrel k27, 8B evrel k25, 8B evrel ohne, 8B evrel weg, EB evrel ek, 9-K evrel leer";
  const no = "8B powi a8, 8A ethik a8, 8A evrel a8, Q2-GK powi lk, Q1-LK powi q2, Q3-GK powi q2, Q2-GK powi q3, Q1-GK ethik q2, Q1-GK powi a8, 8B evrel k26, 8C evrel k27, 8C evrel k25, 8C evrel ohne, 8C evrel weg, 7A evrel k27, 8B powi k27, 8B ethik k27, EC evrel ek, 9A evrel leer";
  for (const [list, want] of [[yes, [200, "open", 200]], [no, [403, "wrong_class", 403]]]) for (const row of list.split(", ")) {
    const [klass, subject, k] = row.split(" "), t = await device(c, klass, subject), r = await join(c, t, id[k]);
    assert.deepEqual([r.status, r.data.state || r.data.code, (await api(c, "GET", "/api/student/lessons/" + id[k], undefined, t)).status], want, row);
  }
  // Klasse und Fach erst nach dem Code gewählt (Rumpf der Anfrage): dieselbe Regel
  const t = await device(c, null, null), pick = async (body) => { const r = await join(c, t, id.q2, body); return r.data.code || r.data.state; };
  assert.deepEqual([await pick({}), await pick({ klass: "Q3-GK", subject: "powi" }), await pick({ klass: "Q1-GK", subject: "powi" })], ["need_profile", "wrong_class", "open"]);
  // Hinweis der Lehrkraft zum Code: die Klassen aus dem Eintrag der Sitzung, nur bei einem gemischten Kurs
  const members = async (k) => (await ok(c, "GET", "/api/teacher/lessons/" + id[k])).courseMembers;
  assert.deepEqual([await members("k26"), await members("k27"), await members("k25"), await members("ohne"), await members("a8")], [["8A", "8C"], ["8A", "8B"], ["8A", "8B"], ["8A", "8B"], undefined]);
});

test("Die Regel für andere Sitzungen derselben Einheit bleibt: gleiche Einheit, gleiches Fach und gleiches klass, schon begonnen – eine andere Einheit desselben Kurses öffnet sie nicht", async () => {
  const c = await base(), gk = await entry(c, "powi", "Q12-GK"), [u1, u2] = ["Q1-GK", "Q2-GK"].map((klass) => put(c, "units", { id: hex(16), subject: "powi", klass, course_id: gk, title: "Macht", created_at: 1, updated_at: 1 }));
  const [a, b, later, other, odd] = [[u1, "Q1-GK", "2027-01-21"], [u1, "Q1-GK", "2027-01-28"], [u1, "Q1-GK", "2027-02-11"], [u2, "Q2-GK", DAY], [u1, "Q2-GK", "2027-02-03"]].map(([unit_id, klass, date]) => lesson(c, "powi", klass, gk, date, { unit_id, unit_row: hex(8) }));
  const t = await device(c, "Q1-GK"), open = async (id) => { const r = await api(c, "GET", "/api/student/lessons/" + id, undefined, t); return r.data.code || r.data.unit.map((x) => x.id); };
  assert.equal((await join(c, t, a)).status, 200);
  assert.deepEqual([await open(b), await open(later), await open(other), await open(odd)], [[a, b], "not_started", "no_access", "no_access"]);
});

/* ---------- Eintrag schreiben (Kriterium 5; DATENMODELL 3.4, 13) ----------
   wrong: Einheiten und Sitzungen, deren Eintrag fehlt oder nicht zu Fach und Lerngruppe passt, und Sitzungen mit anderem klass bzw. anderer course_id als ihre Einheit (leer = alles stimmt) */
const wrong = (c) => [...["units", "lessons"].flatMap((t) => all(c, "SELECT x.id, x.klass, x.course_id, c.group_key AS g FROM " + t + " x LEFT JOIN courses c ON c.id=x.course_id AND c.subject=x.subject").filter((x) => x.g !== S.groupKeyOf(x.klass))),
  ...all(c, "SELECT l.id, l.klass, l.course_id, u.klass AS uk, u.course_id AS uc FROM lessons l JOIN units u ON u.id=l.unit_id WHERE l.klass<>u.klass OR l.course_id IS NOT u.course_id")];
const home = (c, table, id) => Object.values(all(c, "SELECT x.klass, x.course_id, c.school_year AS y FROM " + table + " x LEFT JOIN courses c ON c.id=x.course_id WHERE x.id=?", id)[0]);   // [klass, course_id, Schuljahr]
const PARAMS = { start: "2027-01-28", end: "2027-03-18", weekdays: [{ day: 4, minutes: 45, time: "08:00" }] }, UIDS = ["a0a0a0a1", "a0a0a0a2", "a0a0a0a3"], THU = ["2027-01-28", DAY, "2027-02-11"];
const MIX = { school: "gym", subject: "evrel", groupKey: "8-K", members: ["8A", "8B"], weekdays: PARAMS.weekdays };   // POST /api/teacher/courses: zieht die 8A und die 8B in den Kurs Jg. 8
const newUnit = async (c, body) => (await ok(c, "POST", "/api/teacher/units", { title: "Macht", params: PARAMS, ...body })).unit, patch = (c, u, body) => ok(c, "PATCH", "/api/teacher/units/" + u.id, body);
/* geplante Einheit mit drei Stunden (Zeilen mit Datum, noch ohne Sitzungen); eine Sitzung, alle übrigen, eine Stunde mehr über extend_unit; Version der Einheit */
const planned = async (c, body, dates = THU) => (await patch(c, await newUnit(c, body), { plan: { lernaufgabe: "Urteil schreiben" }, rows: UIDS.map((uid, i) => ({ uid, stundenfrage: "Frage " + (i + 1) + "?", ablauf: ["Einstieg"], date: dates[i], time: "08:00", minutes: 45 })) })).unit;
const single = async (c, u, i = 0, x = {}) => (await ok(c, "POST", "/api/teacher/lessons", { unitId: u.id, unitRow: UIDS[i], ...x })).lesson.id, bulk = (c, u) => ok(c, "POST", "/api/teacher/units/" + u.id + "/sessions", {});
const version = (c, u) => all(c, "SELECT version FROM units WHERE id=?", u.id)[0].version;
const extend = (c, u) => tool(c, "extend_unit", { unit_id: u.id, base_version: version(c, u), termine: 1, stunden: [{ stundenfrage: "Fazit?", ablauf: ["Rückblick"] }] });

/* gleichzeitiger Weg: unmittelbar vor dem ersten Batch, der eine Sitzung oder Einheit anlegt, läuft einmal fn (gelesen ist dann schon alles) */
function meanwhile(c, fn) {
  const sql = new WeakMap(), mark = (st, q) => { const bind = st.bind; sql.set(st, q); st.bind = (...a) => mark(bind.apply(st, a), q); return st; };
  let open = true;
  const db = { ...c.db, prepare: (q) => mark(c.db.prepare(q), q), batch: async (list) => { if (open && list.some((s) => /INSERT INTO (lessons|units)\b/.test(sql.get(s)))) { open = false; await fn(); } return c.db.batch(list); } };
  return { ...c, db, env: { ...c.env, DB: db }, ran: () => !open };
}

test("Einheit anlegen, mit Fach und Klasse oder mit courseId: course_id und klass stehen da; mit Fach und Klasse nie ein vergangener Eintrag, fehlt einer, entsteht der des laufenden Schuljahres – auch bei zwei gleichzeitigen Wegen nur einer", async () => {
  const c = await base(), made = async (body, on = c) => { const u = await newUnit(on, body), h = home(c, "units", u.id); assert.deepEqual([u.klass, u.courseId], h.slice(0, 2)); return h; }, by = (klass, subject = "powi") => ({ subject, klass });
  const [a26, a27, b26, c28, old, gk, next] = await Promise.all([["8A", "2025/26"], ["8A", Y27], ["8B", "2025/26"], ["8C", "2027/28"], ["Q12-GK", "2025/26"], ["Q12-GK", Y27], ["Q12-GK", "2027/28"]].map(([g, y]) => entry(c, "powi", g, y))), b = await made(by("8B"));
  assert.deepEqual([await made(by("8A")), await made(by("8C")), b[1] !== b26, b[2]], [["8A", a27, Y27], ["8C", c28, "2027/28"], true, Y27], "laufendes, sonst kommendes Schuljahr; nur ein vergangener: ein neuer im laufenden");
  for (const [x, y, subject] of [["8D", "8D", "powi"], ["Q1-LK", "Q2-LK", "powi"], ["8-K", "8-K", "evrel"]]) {
    let first = null;
    const second = await made(by(x, subject), meanwhile(c, async () => { first = await made(by(y, subject)); }));
    assert.deepEqual([first, second], [[y, first[1], Y27], [x, first[1], Y27]], "gleichzeitig: " + x + " und " + y);
  }
  assert.deepEqual(all(c, "SELECT group_key AS g, (SELECT COUNT(*) FROM course_times t WHERE t.course_id=courses.id) AS n FROM courses WHERE school_year=? ORDER BY g", Y27).map((x) => x.g + " " + x.n), ["8-K 1", "8A 1", "8B 1", "8D 1", "Q12-GK 1", "Q12-LK 1"]);
  // Schuljahres- und Halbjahreswechsel um Mitternacht in Berlin
  const y1 = await at("2027-07-31T21:59:00Z", () => made(by("8E"))), y2 = await at("2027-07-31T22:01:00Z", () => made(by("8E"))), h1 = await at("2027-01-31T22:59:00Z", () => made({ courseId: gk })), h2 = await at("2027-01-31T23:01:00Z", () => made({ courseId: gk }));
  assert.deepEqual([y1[2], y2[2], h1, h2], [Y27, "2027/28", ["Q1-GK", gk, Y27], ["Q2-GK", gk, Y27]]);
  assert.deepEqual([await made({ courseId: gk, klass: "Q1-GK" }), await made({ courseId: next }), await made({ courseId: old }), await made({ courseId: a26 })], [["Q1-GK", gk, Y27], ["Q1-GK", next, "2027/28"], ["Q2-GK", old, "2025/26"], ["8A", a26, "2025/26"]]);
  const n = count(c, "units"), no = []; for (const body of [{ courseId: gk, klass: "Q1-LK" }, { courseId: a26, subject: "ethik" }, { courseId: "gy00000000" }, { courseId: null }]) no.push((await api(c, "POST", "/api/teacher/units", { params: PARAMS, ...body })).status);
  assert.deepEqual([no, count(c, "units") - n, wrong(c)], [[400, 400, 404, 404], 0, []]);
});

test("Sitzung einzeln, Sitzungen gesammelt und extend_unit: klass und course_id der Einheit, auch wenn der Termin in einem anderen Halbjahr oder Schuljahr liegt", async () => {
  for (const [group, klass, year] of [["Q12-GK", "Q1-GK", Y27], ["8A", "8A", "2025/26"], ["Q34-LK", "Q4-LK", "2027/28"]]) {
    const c = await base(), id = await entry(c, "powi", group, year), u = await planned(c, { courseId: id, klass });
    assert.deepEqual([home(c, "lessons", await single(c, u)), (await bulk(c, u)).created], [[klass, id, year], 2]);
    const r = await extend(c, u);
    assert.deepEqual([r.isError || r.data.rows[0].created, all(c, "SELECT klass, course_id, COUNT(*) AS n FROM lessons GROUP BY klass, course_id"), wrong(c)], [true, [{ klass, course_id: id, n: 4 }], []], r.text);
  }
});

test("Eine Sitzung ohne Einheit bekommt den Eintrag des Schuljahres, in dem ihr Datum liegt; fehlt er, entsteht er", async () => {
  const c = await base(), a27 = await entry(c, "powi", "8A"), made = async (klass, date) => home(c, "lessons", (await L.createLesson(c.db, { subject: "powi", klass, title: "Lose", date }, clock)).id), old = await made("8A", "2026-07-31");
  assert.deepEqual([await made("8A", "2026-08-01"), old[2], await made("8A", "2025-08-01")], [["8A", a27, Y27], "2025/26", old]);
  const q = [await made("Q1-GK", "2027-01-28"), await made("Q2-GK", DAY), await made("Q2-GK", "2027-08-02")];
  assert.deepEqual([q.map((x) => x[2]), q[0][1] === q[1][1], q[0][1] === q[2][1], wrong(c)], [[Y27, Y27, "2027/28"], true, false, []]);
});

/* Papierkorb über den Konnektor: hinein (Sitzung bzw. Einheit samt Sitzungen) → Kennung des Eintrags, und zurück; put1 = zurück über die Seite der Lehrkraft (ein zweites Mal gibt es ihn nicht mehr) */
async function bin(c, id, unit = false) { const r = await tool(c, unit ? "delete_unit" : "delete_lesson", unit ? { unit_id: id, mit_sitzungen: true } : { lesson_id: id }); assert.ok(!r.isError, r.text); return r.data.eintrag_id; }
const put1 = (c, t) => api(c, "POST", "/api/teacher/trash/" + t + "/restore", {});
async function restore(c, t) { const n = count(c, "lessons"), r = await tool(c, "restore_from_trash", { eintrag_id: t }); assert.deepEqual([r.isError, count(c, "lessons") > n, (await put1(c, t)).status], [false, true, 404], r.text); }

test("Papierkorb, Sitzung: Sie übernimmt klass und course_id von ihrer Einheit, auch wenn die Einheit inzwischen das Halbjahr oder das Schuljahr gewechselt hat; ohne Einheit und Klasse entsteht der Eintrag neu", async () => {
  const c = await base(), gk = await entry(c, "powi", "Q12-GK"), next = await entry(c, "powi", "Q12-GK", "2027/28"), u = await planned(c, { courseId: gk, klass: "Q1-GK" });
  await bulk(c, u);
  const [a, b, d] = all(c, "SELECT id FROM lessons ORDER BY lesson_date").map((x) => x.id);
  for (const [id, body, want, why] of [[a, null, ["Q1-GK", gk, Y27], "ohne Änderung dazwischen"], [a, { klass: "Q2-GK" }, ["Q2-GK", gk, Y27], "Halbjahr gewechselt"], [b, { courseId: next, klass: "Q1-GK" }, ["Q1-GK", next, "2027/28"], "Schuljahr gewechselt"]]) {
    const t = await bin(c, id), seen = [], batch = async (list) => { const r = await c.db.batch(list); seen.push(...wrong(c)); return r; };   // stimmt nach jedem Batch, nicht erst nach dem Zuordnen
    if (body) await patch(c, u, { baseVersion: version(c, u), ...body });
    await restore({ ...c, env: { ...c.env, DB: { ...c.db, batch } } }, t);
    assert.deepEqual([home(c, "lessons", id), wrong(c), seen], [want, [], []], why);
  }
  // Einheit und Klasse sind weg: lose zurück, der Eintrag zum Datum der Sitzung entsteht neu
  const t = await bin(c, d); await ok(c, "DELETE", "/api/teacher/trash/" + await bin(c, u.id, true));
  for (const e of [gk, next]) await ok(c, "DELETE", "/api/teacher/courses/" + e);
  await restore(c, t);
  const h = home(c, "lessons", d);
  assert.deepEqual([h[0], h[2], [gk, next].includes(h[1]), count(c, "courses"), wrong(c)], ["Q1-GK", Y27, false, 1, []]);
});

test("Papierkorb, Einheit: Klasse inzwischen gelöscht, neu angelegt oder in einen gemischten Kurs gezogen, Schnappschuss von vor dem Umbau – danach gehören Einheit und Sitzungen zu genau einem Eintrag", async () => {
  const c = await base(), del = (e) => ok(c, "DELETE", "/api/teacher/courses/" + e), is = (u) => home(c, "units", u.id), full = async (...a) => { const u = await planned(c, ...a); await bulk(c, u); return u; };
  const back = async (u, between) => { const t = await bin(c, u.id, true); await between(t); await restore(c, t); assert.deepEqual(wrong(c), []); return [...is(u), count(c, "courses")]; };
  const a = await entry(c, "powi", "8A", "2025/26"), u = await full({ courseId: a }, ["2026-05-07", "2026-05-14", "2026-05-21"]), [k1, b, ...y1] = await back(u, () => del(a));
  assert.deepEqual([k1, b !== a, y1], ["8A", true, ["2025/26", 1]], "gelöscht: Der Eintrag des Schuljahres der ersten Sitzung entsteht neu");
  let e = null;
  assert.deepEqual(await back(u, async () => { await del(b); e = await entry(c, "powi", "8A", "2025/26"); }), ["8A", e, "2025/26", 1], "neu angelegt: der vorhandene Eintrag");
  assert.deepEqual(await back(u, async (t) => {
    const key = "trash/" + t + ".json", snap = JSON.parse(await (await c.env.FILES.get(key)).text());
    for (const x of [...snap.rows.units, ...snap.rows.lessons]) { assert.equal(x.course_id, e); delete x.course_id; delete x.competences; }
    await c.env.FILES.put(key, JSON.stringify(snap));
  }), ["8A", e, "2025/26", 1], "Schnappschuss ohne die neuen Spalten (gelöscht vor dem Umbau)");
  // die Klasse gehört inzwischen zum gemischten Kurs Jg. 8: Die Einheit bleibt bei ihrer Klasse, deren Eintrag entsteht wieder
  const r8 = await full({ subject: "evrel", klass: "8A" }), was = is(r8)[1], [k2, now, ...y2] = await back(r8, async () => {
    await ok(c, "POST", "/api/teacher/courses", MIX);
    assert.deepEqual(all(c, "SELECT group_key AS g FROM courses WHERE subject='evrel'"), [{ g: "8-K" }]);
  });
  assert.deepEqual([k2, now !== was, y2], ["8A", true, [Y27, 3]], "zusammengelegt");
});

test("Papierkorb: Entsteht die Klasse beim Wiederherstellen neu, sagt es ein Hinweis (Stundenplan und Schülerzahl prüfen) – sonst nicht, auch nicht, wenn die Lehrkraft sie inzwischen selbst neu angelegt hat", async () => {
  const c = await base(), NEW = /Klasse dazu gab es nicht mehr, sie ist neu angelegt.*Stundenplan und Schülerzahl/, ids = () => all(c, "SELECT id FROM courses").map((x) => x.id);
  let e = await entry(c, "powi", "8A"); const u = await planned(c, { courseId: e }, ["2027-02-16", "2027-02-23"]); await bulk(c, u);
  const back = async (between = () => {}) => { const t = await bin(c, u.id, true); await between(); const r = await put1(c, t); assert.equal(r.status, 200, r.text); return r.data.notes.some((n) => NEW.test(n)); };
  const drop = async () => { for (const id of ids()) await ok(c, "DELETE", "/api/teacher/courses/" + id); };
  assert.deepEqual([await back(), ids()], [false, [e]], "Klasse noch da");
  assert.deepEqual([await back(drop), ids().length, ids()[0] !== e], [true, 1, true], "Klasse gelöscht");
  assert.deepEqual([await back(async () => { await drop(); e = await entry(c, "powi", "8A"); }), ids()], [false, [e]], "von Hand neu angelegt");
  // eine einzelne Sitzung, deren Einheit und Klasse es nicht mehr gibt; Claude bekommt denselben Hinweis
  const t = await bin(c, all(c, "SELECT id FROM lessons ORDER BY lesson_date")[0].id); await ok(c, "DELETE", "/api/teacher/trash/" + await bin(c, u.id, true)); await drop();
  assert.match((await tool(c, "restore_from_trash", { eintrag_id: t })).text, NEW);
});

test("Papierkorb: Ein gemischter Kurs, der beim Wiederherstellen neu entsteht, hat keine Klassen mehr – der Hinweis nennt sie; ist die Stunde einer Sitzung inzwischen ohne Termin, nennt er das alte Datum", async () => {
  const c = await base(), k = (await ok(c, "POST", "/api/teacher/courses", MIX)).course.id, u = await planned(c, { courseId: k }), notes = async (t) => { const r = await put1(c, t); assert.equal(r.status, 200, r.text); return r.data.notes.join(" "); };
  await bulk(c, u); const one = all(c, "SELECT id FROM lessons ORDER BY lesson_date")[1].id, t1 = await bin(c, one), rows = JSON.parse(all(c, "SELECT rows FROM units WHERE id=?", u.id)[0].rows);
  await patch(c, u, { baseVersion: version(c, u), rows: rows.map((r, i) => (i === 1 ? { ...r, date: null, time: null } : r)) });
  assert.match(await notes(t1), /ohne Termin – die Sitzung hat deshalb kein Datum \(vorher 04\.02\.2027\)/); assert.deepEqual(all(c, "SELECT lesson_date AS d, start_time AS t FROM lessons WHERE id=?", one), [{ d: null, t: null }]);
  const t = await bin(c, u.id, true); await ok(c, "DELETE", "/api/teacher/courses/" + k);
  assert.match(await notes(t), /Den Kurs dazu gab es nicht mehr, er ist neu angelegt.*Klassen, Stundenplan und Schülerzahl/);
  assert.deepEqual(all(c, "SELECT group_key AS g, members AS m FROM courses WHERE subject='evrel'"), [{ g: "8-K", m: null }]);
});

test("Grundschule: Einheit, Sitzungen, Ausfall-Eintrag der Krankmeldung und Papierkorb tragen course_id = klass = Kennung des Kurses; Nachbarn wie bisher; fehlt der Kurs, bleibt die Meldung", async () => {
  const c = await base(), gs = (await ok(c, "POST", "/api/teacher/gs/courses", { grade: 2, classes: ["a", "b"], religion: true, weekdays: PARAMS.weekdays, classSize: 22 })).course.id, dates = ["2027-02-11", "2027-02-18", "2027-02-25"];
  const v = await newUnit(c, { courseId: gs }), u = await planned(c, { subject: "gs", klass: gs }, dates), one = await single(c, u), X = "/api/teacher/lessons/" + one;
  await bulk(c, u);
  const near = async (id) => { const d = await ok(c, "GET", "/api/teacher/lessons/" + id), t = (await tool(c, "get_lesson", { lesson_id: id })); return [d.lesson.nextDate, d.nextLesson && d.nextLesson.date, t.isError]; };
  assert.deepEqual([/^gs[0-9a-f]{8}$/.test(gs), home(c, "units", v.id), await near(one)], [true, [gs, gs, Y27], [dates[1], dates[1], false]]);
  const P = (await ok(c, "POST", X + "/cancel", { version: (await ok(c, "POST", X + "/cancel", { dryRun: true })).version, how: "shift" })).placeholderId;
  assert.deepEqual(all(c, "SELECT klass, course_id, cancelled, unit_id FROM lessons WHERE id=?", P), [{ klass: gs, course_id: gs, cancelled: 1, unit_id: u.id }]);
  const same = () => assert.deepEqual([all(c, "SELECT klass, course_id FROM lessons UNION SELECT klass, course_id FROM units"), wrong(c)], [[{ klass: gs, course_id: gs }], []]);
  for (const [id, unit] of [[one, false], [P, false], [u.id, true]]) { same(); await restore(c, await bin(c, id, unit)); same(); }
  const t = await bin(c, u.id, true); await bin(c, v.id, true); await ok(c, "DELETE", "/api/teacher/gs/courses/" + gs);
  const r = await put1(c, t);
  assert.deepEqual([r.status, r.data.code, count(c, "courses")], [410, "gone", 0]);
});

test("„Einheit aus Datei laden“ hat keinen eigenen Weg: Laden, Anlegen und Ändern einer Sitzung übernehmen klass und course_id nie aus der Anfrage, auch wenn sie in der Datei stehen", async () => {
  const c = await base(), gk = await entry(c, "powi", "Q12-GK"), other = await entry(c, "powi", "8A", "2025/26"), u = await planned(c, { courseId: gk, klass: "Q2-GK" }), x = { klass: "8A", course_id: other, courseId: other, subject: "ethik" };
  const id = await single(c, u, 0, x), T = "/api/teacher/lessons/" + id, is = () => [...Object.values(all(c, "SELECT title, subject FROM lessons WHERE id=?", id)[0]), ...home(c, "lessons", id).slice(0, 2)];
  await ok(c, "POST", T + "/import", { from: "gym", ...x, lesson: { title: "Geladen", topic: "Macht", ideas: "", homework: "Lies.", portal: "**1) Einstieg**", ...x }, chat: [], texts: [], links: [], prints: [], drafts: [] });
  assert.deepEqual([is(), wrong(c)], [["Geladen", "powi", "Q2-GK", gk], []]);
  await ok(c, "PATCH", T, { title: "Neu", course_id: other, courseId: other });
  assert.deepEqual([is(), wrong(c)], [["Neu", "powi", "Q2-GK", gk], []]);
});

/* während eine Sitzung entsteht, wechselt ihre Einheit in das zweite Halbjahr von courseId */
const switchTo = (c, u, courseId) => meanwhile(c, () => patch(c, u, { baseVersion: version(c, u), klass: "Q2-GK", courseId }));

test("Gleichzeitig: Wechselt die Einheit Halbjahr und Schuljahr, während Sitzungen entstehen, tragen sie trotzdem klass und course_id der Einheit – in derselben Anweisung geschrieben; extend_unit meldet den Konflikt", async () => {
  const c = await base(), gk = await entry(c, "powi", "Q12-GK"), next = await entry(c, "powi", "Q12-GK", "2027/28");
  for (const [run, n] of [[single, 1], [bulk, 3], [async (m, u) => { const r = await extend(m, u); assert.ok(r.isError, r.text); }, 3]]) {
    const u = await planned(c, { courseId: gk, klass: "Q1-GK" });
    if (![single, bulk].includes(run)) await bulk(c, u);
    const m = switchTo(c, u, next); await run(m, u);
    assert.deepEqual([m.ran(), all(c, "SELECT klass, course_id, COUNT(*) AS n FROM lessons WHERE unit_id=? GROUP BY klass, course_id", u.id), wrong(c)], [true, [{ klass: "Q2-GK", course_id: next, n }], []]);
  }
});

test("Gleichzeitig, Papierkorb: Wechselt die Einheit das Halbjahr, während eine ihrer Sitzungen zurückkommt, trägt die Sitzung danach klass und course_id der Einheit", async () => {
  const c = await base(), gk = await entry(c, "powi", "Q12-GK"), u = await planned(c, { courseId: gk, klass: "Q1-GK" }), id = await single(c, u), t = await bin(c, id), m = switchTo(c, u, gk);
  assert.equal((await put1(m, t)).status, 200);
  assert.deepEqual([m.ran(), home(c, "units", u.id), home(c, "lessons", id)], [true, ["Q2-GK", gk, Y27], ["Q2-GK", gk, Y27]]);
});

test("Gleichzeitig: Wird die noch leere Klasse gelöscht oder in einen gemischten Kurs gezogen, während in ihr eine Einheit entsteht, entsteht die Einheit trotzdem mit course_id (oder es gibt eine Meldung)", async () => {
  const bad = [];
  for (const [by, gone] of [["Fach und Klasse", "gelöscht"], ["courseId", "gelöscht"], ["Fach und Klasse", "zusammengelegt"]]) {
    const c = await base(), e = await entry(c, "evrel", "8A"), m = meanwhile(c, () => (gone === "gelöscht" ? ok(c, "DELETE", "/api/teacher/courses/" + e) : ok(c, "POST", "/api/teacher/courses", MIX)));
    const r = await api(m, "POST", "/api/teacher/units", { title: "Macht", params: PARAMS, ...(by === "courseId" ? { courseId: e } : { subject: "evrel", klass: "8A" }) }), n = count(c, "units"), was = by + ", " + gone;
    // entweder steht die Einheit mit ihrem Eintrag da, oder es kommt eine Meldung und nichts ist angelegt
    if (r.status === 200) assert.deepEqual([n, home(c, "units", r.data.unit.id)[0], !!r.data.unit.courseId], [1, "8A", true], was);
    else assert.deepEqual([n, [404, 409].includes(r.status), r.data.error.length > 10], [0, true, true], was + ": " + r.text);
    assert.ok(m.ran()); bad.push(...wrong(c).map((x) => was + ": " + x.klass + " " + x.course_id));
  }
  assert.deepEqual(bad, []);
});

/* ---------- Nach außen geht course_id nie (Kriterium 7) ---------- */
class FakeWs { constructor() { this.sent = []; this.att = null; } serializeAttachment(v) { this.att = structuredClone(v); } deserializeAttachment() { return structuredClone(this.att); } send(m) { this.sent.push(m); } close() {} }
globalThis.WebSocketPair = class { constructor() { this[0] = new FakeWs(); this[1] = new FakeWs(); } };
globalThis.WebSocketRequestResponsePair = class {};
const NativeResponse = globalThis.Response;   // Node kennt keinen Status 101
globalThis.Response = class extends NativeResponse { constructor(body, init) { const ws = !!init && init.status === 101; super(ws ? null : body, ws ? {} : init); if (ws) Object.defineProperty(this, "status", { value: 101 }); } };

test("course_id steht in keiner Antwort an Schüler:innen, Eltern oder Kolleg:innen: alle öffentlichen Routen, Beamer und Live-Verbindung mit echten Daten", async () => {
  const c = await base(), gk = await entry(c, "powi", "Q12-GK", Y27, { size: 24 }), u = await planned(c, { courseId: gk, klass: "Q2-GK" }), hit = new Set(), out = [], L1 = "/api/student/lessons/";
  const pub = async (method, path, body, token = null) => { const r = await api(c, method, path, body, token); out.push([method + " " + path, r.all]); if (r.status === 200) hit.add(method + " " + path.replace(/[0-9a-f]{16}/, "<id>")); return r; };
  const yes = async (...a) => { const r = await pub(...a); assert.equal(r.status, 200, a[0] + " " + a[1] + ": " + r.text); return r.data; }, post = (path, body = {}, token) => yes("POST", path, body, token);
  // Q-Kurs heute: beendete Sitzung mit Material und Präsentation, Selbstlern-Phase, laufende Sitzung mit Live-Präsentation; dazu die letzte Q1-Stunde und eine spätere Sitzung
  const mine = (date, start_time, duration_min) => lesson(c, "powi", "Q2-GK", gk, date, { start_time, duration_min, unit_id: u.id, unit_row: hex(8), portal: STOP("x"), homework: "Lies den Text." });
  const old = lesson(c, "powi", "Q1-GK", gk, "2027-01-28"), done = mine(DAY, "08:00", 45), self = mine(DAY, "09:00", 60), live = mine(DAY, "09:45", 45), later = mine("2027-02-11", "08:00", 45), pdf = file(c, done);
  for (const id of [old, done, live]) put(c, "fb_sheets", { lesson_id: id, code: SHEET, title: "Blatt Macht", created_at: 1 });
  const [folien, F] = [done, live].map((l) => file(c, l, { area: "presentation", name: "Folien.pdf", pages: 5 })), k = (n) => F + ":" + n;
  for (let n = 1; n <= 5; n++) put(c, "slides", { file_id: folien, n, size: 9, w: 1600, h: 900 });
  file(c, done, { kind: "text", name: "Merksatz", mime: "text/plain", text: "Macht braucht Kontrolle." }); file(c, done, { kind: "link", name: "Seite", mime: "text/uri-list", text: "https://example.org/" }); file(c, self, { release_after: "next" }); selbst(c, self);
  // Schüler:in des Kurses (noch als Q1 angemeldet)
  const s = (await post("/api/student/login", { deviceId: "geraet-nachbarn-0000000001" })).token;
  await yes("GET", "/api/subjects"); await yes("PUT", "/api/student/profile", { klass: "Q1-GK", subject: "powi" }, s);
  for (const id of [done, self, live, later]) await post("/api/student/join", { code: codeFor(c, id) }, s);
  await post("/api/student/open", { code: codeFor(c, done) }, s);
  const me = await yes("GET", "/api/student/me", undefined, s), v = await yes("GET", L1 + done, undefined, s), w = await yes("GET", L1 + self, undefined, s);
  assert.deepEqual([me.lessons.length, v.sheets[0].again, v.homework.dueDate, v.presentation.unlocked, v.unit.length, v.files.length, w.explain.untilNext, w.solution.files.length], [3, true, "2027-02-11", true, 3, 3, true, 1]);
  await post("/api/student/files/" + pdf + "/link", {}, s); await post(L1 + done + "/presentation-link", {}, s); await yes("GET", L1 + self + "/escape", undefined, s);
  assert.equal((await post(L1 + done + "/presentation-slides", { from: 1, to: 5 }, s)).slides.length, 5);
  for (const id of [live, self]) await post(L1 + id + "/ask", { consent: true, question: "Was ist Macht?" }, s);
  await post(L1 + self + "/explain", { consent: true, station: "a1b2c3d4", message: "Es gibt drei Gewalten." }, s);
  // Live-Präsentation: Lehrkraft, Schüler:in und Beamer sind verbunden
  const T = "/api/teacher/lessons/" + live, room = () => c.rooms.get(live), socket = async (url) => {
    const r = await worker.fetch(new Request("https://unterricks.test" + url, { headers: { Upgrade: "websocket" } }), c.env, ctx);
    assert.equal(r.status, 101); hit.add("GET /api/live/<id>"); return room().ctx.socks.at(-1).ws; };
  const teacher = await socket((await ok(c, "POST", T + "/live-ticket", {})).url), pair = await post("/api/beamer/pair"), say = async (...list) => { for (const m of list) await room().webSocketMessage(teacher, JSON.stringify(m)); };
  await socket((await post(L1 + live + "/live-ticket", {}, s)).url); await ok(c, "POST", T + "/beamer", { code: pair.code });
  const { lessonId, key } = await post("/api/beamer/pair/poll", { code: pair.code, pairKey: pair.pairKey });
  await socket((await post("/api/beamer/live-ticket", { lessonId, key })).url);
  await say({ t: "start", fileId: F, pages: 5, slide: 1, code: codeFor(c, live), title: "Macht", codeSlides: [{ n: 4, lines: ["Blatt Macht"] }], pollSlides: [{ n: 2, q: "Zu viel Macht?", options: ["Ja", "Nein"] }],
    collectSlides: [{ n: 3, kind: "cloud", q: "Was ist Macht?", max: 2 }], wippeSlides: [{ n: 5, kind: "plenum", q: "Zu mächtig?" }] }, { t: "goto", slide: 2 });
  await post(L1 + live + "/poll", { k: k(2), choice: 0 }, s); await say({ t: "goto", slide: 3 }); await post(L1 + live + "/collect", { k: k(3), text: "Kontrolle" }, s);
  await say({ t: "goto", slide: 5 }, { t: "plenum", op: "add", side: "pro", text: "Es entscheidet am Ende." }, { t: "plenum", op: "phase", phase: "rate" });
  c.db.raw.prepare("UPDATE lessons SET wippes=? WHERE id=?").run(JSON.stringify({ v: 1, list: [{ k: k(1), n: 1, q: "Zu mächtig?", at: 1 }] }), live);
  await post(L1 + live + "/wippe-share", { q: "Zu mächtig?", code: "AB", items: [{ t: "Ja.", w: 2 }] }, s);
  assert.equal((await yes("GET", L1 + live, undefined, s)).wippeShares.length, 1);
  await post(L1 + live + "/wippe-unshare", { q: "Zu mächtig?" }, s);
  await post(L1 + live + "/plenum", { k: k(5), arg: teacher.sent.map((m) => JSON.parse(m).plenum).filter((p) => p && p.args && p.args.length).pop().args[0].id, w: 2 }, s);
  assert.deepEqual([(await yes("GET", L1 + live + "/live", undefined, s)).live.slide, (await post("/api/beamer/live", { lessonId, key })).live.slide], [5, 5]);
  await ok(c, "POST", T + "/live/stop", {}); await at("2027-02-04T09:03:00Z", () => room().alarm());   // die Umfrage endet zwei Minuten nach der ersten Antwort
  const after = await yes("GET", L1 + live, undefined, s), sent = room().ctx.socks.filter((x) => x.ws !== teacher).flatMap((x) => x.ws.sent.map((m) => [x.tags[0], m]));
  assert.deepEqual([after.polls.length, after.collects.length, [...new Set(sent.map(([r]) => r))].sort()], [1, 1, ["beamer", "student"]]);
  // Kolleg:innen: Links zur Einheit und zu Sitzungen beider Schulen; Eltern: Sitzung der Grundschule
  const gs = (await ok(c, "POST", "/api/teacher/gs/courses", { grade: 2, classes: ["a"], religion: true, weekdays: PARAMS.weekdays, classSize: 22 })).course.id, [g1, g2] = ["2027-01-27", "2027-02-03"].map((d) => lesson(c, "gs", gs, gs, d, { parent_summary: "Wir haben gesungen." })), gf = file(c, g2);
  for (const [scope, id, fileId] of [["unit", u.id, pdf], ["lesson", done, pdf], ["lesson", g2, gf]]) {
    const token = (await ok(c, "POST", "/api/teacher/colleague-links", { scope, id, name: "Kollegium" })).link.url.split("/").pop();
    assert.ok((await post("/api/kollegium/ansicht", { token })).lessons.length); await post("/api/kollegium/datei", { token, fileId });
  }
  const { token } = await ok(c, "POST", "/api/teacher/lessons/" + g2 + "/parent-link", {});
  await post("/api/eltern/sitzung", { token }); await post("/api/eltern/sitzung", { token, lessonId: g1 }); await post("/api/eltern/datei", { token, fileId: gf });
  assert.ok((await post("/api/eltern/verlauf", { token })).lessons.length);
  // auch Absagen nennen keinen Eintrag
  const no = await device(c, "8A");
  for (const r of [await pub("POST", "/api/student/join", { code: codeFor(c, done) }, no), await pub("GET", L1 + done, undefined, no), await pub("GET", L1 + later, undefined, s)]) assert.equal(r.status, 403);
  await yes("GET", "/api/student/me/data", undefined, s); await yes("DELETE", "/api/student/me", undefined, s);   // „Meine Daten“ (4.H7)
  // jede öffentliche Route war dabei (Liste aus der Routentabelle), und keine Antwort und keine Nachricht nennt einen Eintrag
  const routes = [...SRC["index.js"].matchAll(/\["([A-Z]+)", "(\/api\/(?:student|eltern|kollegium|beamer|live|subjects)\b.*?)"?, [A-Z]+\.route/g)].map((m) => m[1] + " " + m[2].replace(/" \+ ID( \+ ")?/g, "<id>"));
  assert.deepEqual([...hit].sort(), routes.sort());
  const ids = all(c, "SELECT id FROM courses").map((x) => x.id), names = (t) => /course_?id/i.test(t) || ids.some((x) => t.includes(x));
  assert.deepEqual([ids.sort(), c.seen.length, [...out, ...sent, ["Anfragen an den KI-Dienst", JSON.stringify(c.seen)]].filter(([, t]) => names(t))], [[gs, gk].sort(), 3, []]);
  assert.ok(names((await api(c, "GET", T)).text), "Gegenprobe: Die Lehrkraft bekommt den Eintrag, die Suche findet ihn");
});
