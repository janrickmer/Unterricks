// Nachtrag 70 (07.12.2026): Argumentationswippe und Plenums-Argumente in der Live-Präsentation – Zustand der Präsentation (worker/livestate.js), Plenum im
// Durable Object (worker/live.js: Tabelle der Lehrkraft, anonyme Bewertungen je Gerät nur während „bewerten“, Gruppenergebnis für alle erst nach „sichtbar machen“),
// freigeschaltete Wippen in D1 (lessons.wippes), Wege der Schüler:innen (worker/student.js) und der Lehrkraft (worker/files.js), get_lesson (worker/mcp.js).
// Frei erfundene Inhalte.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
register("data:text/javascript," + encodeURIComponent('export async function resolve(s, c, n) { return s === "cloudflare:workers" ? { url: "data:text/javascript," + encodeURIComponent("export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }"), shortCircuit: true } : n(s, c); }'));

class FakeWs {
  constructor() { this.sent = []; this.closed = null; this.att = null; }
  serializeAttachment(v) { this.att = structuredClone(v); }
  deserializeAttachment() { return this.att === null ? null : structuredClone(this.att); }
  send(m) { if (this.closed) throw new Error("geschlossen"); this.sent.push(m); }
  close(code, reason) { if (!this.closed) this.closed = { code, reason }; }
  msgs() { return this.sent.filter((x) => x !== "pong").map((x) => JSON.parse(x)); }
  last() { const m = this.msgs(); return m[m.length - 1]; }
}
globalThis.WebSocketPair = class { constructor() { this[0] = new FakeWs(); this[1] = new FakeWs(); } };
globalThis.WebSocketRequestResponsePair = class { constructor(a, b) { this.a = a; this.b = b; } };
const NativeResponse = globalThis.Response;
globalThis.Response = class extends NativeResponse {
  constructor(body, init) {
    if (init && init.status === 101) { super(null, { status: 200 }); Object.defineProperty(this, "status", { value: 101 }); this.webSocket = init.webSocket; }
    else super(body, init);
  }
};
// die Uhr des Durable Objects (Date.now) lässt sich stellen
const realNow = Date.now;
let CLOCK = 1_800_000_000_000;
Date.now = () => CLOCK;
test.after(() => { Date.now = realNow; });


const W = await import("../../public/wippe.js");
const { LIVE_IDLE, liveReduce, liveWippe, livePlenum, plenumReduce } = await import("../../worker/livestate.js");
const { fakeCtx } = await import("./fake-d1.mjs");
const { LiveRoom, TEACHER_GRACE_MS, PLENUM_KEEP } = await import("../../worker/live.js");
const { routeStudentLesson, routeStudentPlenum } = await import("../../worker/student.js");
const F = await import("../../worker/files.js");
const { routeMcp } = await import("../../worker/mcp.js");
const { setSetting, COLUMNS } = await import("../../worker/db.js");
const { sha256Hex } = await import("../../worker/lib.js");
const src = (f) => readFileSync(new URL("../../" + f, import.meta.url), "utf8");

const FILE = "0123456789abcdef", FILE2 = "fedcba9876543210", LESSON = "bbbbbbbbbbbbbbbb", SECRET = "nur-test-geheimnis-wippe", TT = "lehrkraft-token-wippe";
const Q = "Sollte das Wahlalter auf 16 Jahre gesenkt werden?", TASK = "Sammle mit deinem Partner Argumente und gewichte sie.";
const SLIDES = [{ n: 2, kind: "wippe", q: Q, task: TASK }, { n: 3, kind: "plenum", q: Q }];
const K2 = W.wippeKey(FILE, 2), K3 = W.wippeKey(FILE, 3);
const start = (extra = {}) => ({ t: "start", fileId: FILE, pages: 6, slide: 1, code: "K7QM4X", title: "Wahlalter", codeSlides: [{ n: 5, lines: ["Bearbeitet das Material."] }],
  pollSlides: [{ n: 4, q: "Ja oder nein?", options: ["Ja", "Nein"] }], collectSlides: [{ n: 6, kind: "cloud", q: "Begriffe?", max: 3 }],
  wippeSlides: [...SLIDES, { n: 4, kind: "plenum", q: "Neben der Umfrage?" }, { n: 5, kind: "wippe", q: "Auf der Codefolie?" }, { n: 6, kind: "plenum", q: "Neben der Wortwolke?" }], ...extra });

/* ---------- Zustand der Präsentation ---------- */
test("Live-Zustand: Wippe bzw. Plenum der aktuellen Folie – nicht auf einer Codefolie (unter „Sitzungscode zeigen“ schon – Nachtrag 73), nie neben einer Umfrage oder Sammlung", () => {
  const st = { ...LIVE_IDLE };
  assert.deepEqual([st.wippeSlides, st.plenumShown], [[], null]);
  assert.equal(liveWippe(st), null); assert.equal(livePlenum(st), null);
  assert.ok(liveReduce(st, start(), 1000));
  assert.deepEqual(st.wippeSlides.map((x) => x.n), [2, 3, 4, 5, 6], "geprüft gespeichert");
  assert.equal(liveWippe(st), null, "Folie 1 ohne Wippe");
  liveReduce(st, { t: "goto", slide: 2 }, 1001);
  assert.deepEqual(liveWippe(st), { k: K2, n: 2, q: Q, task: TASK });
  assert.equal(livePlenum(st), null);
  liveReduce(st, { t: "code", on: true }, 1002);
  assert.deepEqual(liveWippe(st), { k: K2, n: 2, q: Q, task: TASK }, "Nachtrag 73: auch unter „Sitzungscode zeigen“");
  liveReduce(st, { t: "code", on: false }, 1003);
  liveReduce(st, { t: "goto", slide: 3 }, 1004);
  assert.deepEqual(livePlenum(st), { k: K3, n: 3, q: Q });
  assert.equal(liveWippe(st), null);
  for (const n of [4, 5, 6]) { liveReduce(st, { t: "goto", slide: n }, 1005 + n); assert.equal(liveWippe(st) || livePlenum(st), null, "Folie " + n); }
  // ohne wippeSlides (ältere, gecachte Seite der Lehrkraft) bleiben die der laufenden Präsentation – bei einer anderen Präsentation keine
  liveReduce(st, { ...start({ slide: 3 }), wippeSlides: undefined }, 1100);
  assert.deepEqual(livePlenum(st), { k: K3, n: 3, q: Q });
  liveReduce(st, { ...start({ slide: 3, fileId: FILE2 }), wippeSlides: undefined }, 1101);
  assert.equal(livePlenum(st), null);
});
test("Live-Zustand: „Gruppenergebnis sichtbar machen“ nur auf der Plenums-Folie; endet mit dem Folienwechsel, nicht mit „Sitzungscode zeigen“ (Nachtrag 73)", () => {
  const st = { ...LIVE_IDLE };
  liveReduce(st, start({ slide: 2 }), 1000);
  assert.equal(plenumReduce(st, { op: "show", on: true }), false, "auf der Wippe-Folie nicht");
  liveReduce(st, { t: "goto", slide: 3 }, 1001);
  assert.equal(plenumReduce(st, { op: "show", on: "ja" }), false, "on muss ein Wahrheitswert sein");
  assert.equal(plenumReduce(st, { op: "x", on: true }), false);
  assert.ok(liveReduce(st, { t: "plenum", op: "show", on: true }, 1002));
  assert.equal(st.plenumShown, 3);
  assert.equal(liveReduce(st, { t: "plenum", op: "show", on: true }, 1003), false, "unverändert");
  liveReduce(st, start({ slide: 3 }), 1004);
  assert.equal(st.plenumShown, 3, "derselbe Start (Wiederverbindung) behält es");
  liveReduce(st, { t: "goto", slide: 2 }, 1005);
  assert.equal(st.plenumShown, null, "andere Folie");
  liveReduce(st, { t: "goto", slide: 3 }, 1006);
  assert.equal(st.plenumShown, null, "zurückgeblättert bleibt es aus");
  liveReduce(st, { t: "plenum", op: "show", on: true }, 1007);
  liveReduce(st, { t: "code", on: true }, 1008);
  assert.equal(st.plenumShown, 3, "Nachtrag 73: „Sitzungscode zeigen“ lässt es stehen");
  assert.deepEqual(livePlenum(st), { k: K3, n: 3, q: Q }, "… und die Schüler:innen bewerten weiter");
  liveReduce(st, { t: "code", on: false }, 1009);
  assert.equal(st.plenumShown, 3);
  assert.ok(liveReduce(st, { t: "plenum", op: "show", on: false }, 1011));
  assert.equal(st.plenumShown, null);
  liveReduce(st, { t: "plenum", op: "show", on: true }, 1012);
  liveReduce(st, { t: "stop" }, 1013);
  assert.deepEqual([st.wippeSlides, st.plenumShown], [[], null], "beendet: nichts bleibt");
});

/* ---------- Durable Object ---------- */
function roomCtx() {
  const data = new Map(), socks = [], alarms = [];
  const put = async (k, v) => { if (k && typeof k === "object") { for (const [a, b] of Object.entries(k)) data.set(a, structuredClone(b)); } else data.set(k, structuredClone(v)); };
  return { socks, data, alarms,
    storage: { get: async (k) => (data.has(k) ? structuredClone(data.get(k)) : undefined), put, delete: async (k) => { for (const x of Array.isArray(k) ? k : [k]) data.delete(x); }, setAlarm: async (at) => { alarms.push(at); } },
    acceptWebSocket(ws, tags) { socks.push({ ws, tags, gone: false }); },
    getWebSockets(tag) { return socks.filter((s) => !s.gone && (!tag || s.tags.includes(tag))).map((s) => s.ws); },
    getTags(ws) { const s = socks.find((x) => x.ws === ws); return s ? s.tags : []; },
    setWebSocketAutoResponse() {} };
}
const UP = { headers: { Upgrade: "websocket" } };
async function join(room, role, extra = "") {
  const res = await room.fetch(new Request("https://live/ws?role=" + role + extra, UP));
  assert.equal(res.status, 101);
  return room.ctx.socks[room.ctx.socks.length - 1].ws;
}
const BEAMER = "&gen=0&exp=4000000000000";
const send = (room, ws, m) => room.webSocketMessage(ws, JSON.stringify(m));
const rateAt = async (room, k, arg, w, voter) => (await room.fetch(new Request("https://live/plenum-rate?lid=" + LESSON, { method: "POST", body: JSON.stringify({ k, arg, w, voter }) }))).json();
const V1 = "pruefwert-geraet-eins-xxxxxxxx", V2 = "pruefwert-geraet-zwei-xxxxxxxx", V3 = "pruefwert-geraet-drei-xxxxxxxx";
const DEV = "dev00001", TOKEN = "schueler-token-wippe";
async function setup({ now = CLOCK, klass = "Q2-GK" } = {}) {
  const c = fakeCtx({ SETTINGS_SECRET: SECRET }), db = c.db.raw;
  db.prepare("INSERT INTO teacher_tokens(token_hash, device_hash, created_at, expires_at, last_used) VALUES(?, 'd', ?, ?, ?)").run(await sha256Hex(TT), now, now + 3600e3, now);
  db.prepare("INSERT INTO lessons(id, subject, klass, title, duration_min, lesson_date, start_time, code, student_ai, created_at, updated_at) VALUES(?, 'powi', ?, 'Wahlalter', 90, '2026-12-07', '08:00', 'K7QM4X', 0, 1, 1)").run(LESSON, klass);
  for (const [id, tok] of [[DEV, TOKEN], ["dev00002", TOKEN + "-2"]]) {
    db.prepare("INSERT INTO student_devices(id, token_hash, klass, subject, created_at, last_seen, auth_until) VALUES(?, ?, ?, 'powi', ?, ?, ?)").run(id, await sha256Hex(tok), klass, now, now, now + 3600e3);
    db.prepare("INSERT INTO student_access(device_id, lesson_id, joined_at) VALUES(?, ?, ?)").run(id, LESSON, now - 60e3);
  }
  db.prepare("INSERT INTO files(id, lesson_id, area, kind, name, mime, size, pages, status, created_at, updated_at) VALUES(?, ?, 'presentation', 'file', 'Wahlalter.pdf', 'application/pdf', 1000, 6, 'ready', 1, 1)").run(FILE, LESSON);
  const rooms = new Map();
  c.env.LIVE = { idFromName: (n) => n, get: (id) => {
    if (!rooms.has(id)) rooms.set(id, new LiveRoom(roomCtx(), c.env));
    const room = rooms.get(id);
    return { fetch: (u, init) => room.fetch(typeof u === "string" ? new Request(u, init) : u) };
  } };
  c.env.FILES = { delete: async () => {}, put: async () => {} };
  const ctx = { ...c, now, ip: "1.2.3.4", waitUntil: () => {} };
  ctx.room = () => c.env.LIVE.get(LESSON) && rooms.get(LESSON);
  return ctx;
}
const wippesRow = (c) => c.db.raw.prepare("SELECT wippes FROM lessons WHERE id=?").get(LESSON).wippes;
const sreq = (c, path, body, token = TOKEN) => ({ ...c, request: new Request("https://x" + path, { method: body === undefined ? "GET" : "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }) });
const treq = (c, path, method, body) => ({ ...c, request: new Request("https://x" + path, { method, headers: { Authorization: "Bearer " + TT, "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }) });
const tryRoute = async (fn) => { try { const r = await fn(); return { status: r.status, data: await r.json() }; } catch (e) { if (!e.status) throw e; return { status: e.status, code: e.code, error: e.message }; } };
const srate = (c, k, arg, w, token = TOKEN) => tryRoute(() => routeStudentPlenum(sreq(c, "/api/student/lessons/" + LESSON + "/plenum", { k, arg, w }, token), LESSON));
const sdata = async (c) => (await routeStudentLesson(sreq(c, "/api/student/lessons/" + LESSON), LESSON)).json();
const argsOf = (m) => m.plenum.args.map((a) => [a.side, a.t]);

test("Durable Object: eine gezeigte Wippe schaltet bei allen das Fenster frei (nur Folie, Frage, Aufgabe) und steht in D1 – so bekommt es auch ein später dazukommendes Gerät", async () => {
  CLOCK = 1_800_100_000_000;
  const c = await setup(), room = c.room();
  const t = await join(room, "teacher", "&lid=" + LESSON), s = await join(room, "student"), b = await join(room, "beamer", BEAMER);
  await send(room, t, start());
  assert.equal(s.last().wippe, undefined);
  assert.equal(wippesRow(c), null, "Folie 1: noch nichts freigeschaltet");
  await send(room, t, { t: "goto", slide: 2 });
  for (const ws of [t, s, b]) assert.deepEqual(ws.last().wippe, { k: K2, n: 2, q: Q, task: TASK });
  assert.deepEqual(W.unlockedData(wippesRow(c)), [{ k: K2, n: 2, q: Q, task: TASK, at: CLOCK }]);
  let d = await sdata(c);
  assert.deepEqual(d.wippes, [{ n: 2, q: Q, task: TASK, at: CLOCK }], "für die Schüler:innen ohne Kennung der Datei");
  assert.ok(!JSON.stringify(d.wippes).includes(FILE));
  // weitergeblättert: das Fenster bleibt (D1), die Nachricht trägt keine Wippe mehr; zurück: kein zweiter Eintrag, der Zeitpunkt bleibt
  const at = CLOCK;
  CLOCK += 60e3;
  await send(room, t, { t: "goto", slide: 3 });
  assert.equal(s.last().wippe, undefined);
  await send(room, t, { t: "goto", slide: 2 });
  assert.deepEqual(W.unlockedData(wippesRow(c)).map((x) => x.at), [at]);
  // ohne Kennung der Sitzung (Verbindung ohne lid) wird nichts vermerkt
  const c2 = await setup(), room2 = c2.room(), t2 = await join(room2, "teacher");
  await send(room2, t2, start({ slide: 2 }));
  assert.equal(wippesRow(c2), null);
  assert.deepEqual(t2.last().wippe, { k: K2, n: 2, q: Q, task: TASK }, "das Fenster gibt es trotzdem live");
  // Jg. 5/6 bekommt keine Wippe: die Seite der Lehrkraft schickt dort keine wippeSlides (presenter.js) – der Server verlässt sich darauf nicht allein
  d = await sdata(c);
  assert.equal(d.wippes.length, 1);
});

test("Durable Object: Plenums-Argumente – die Lehrkraft trägt ein, alle lesen live mit; Fehler nur an die Lehrkraft; Bewerten erst nach „Eintragen abschließen“", async () => {
  CLOCK = 1_800_100_100_000;
  const c = await setup(), room = c.room();
  const t = await join(room, "teacher", "&lid=" + LESSON), s = await join(room, "student"), b = await join(room, "beamer", BEAMER);
  await send(room, t, start({ slide: 3 }));
  assert.deepEqual(s.last().plenum, { k: K3, n: 3, q: Q, phase: "collect", args: [], shown: false });
  assert.deepEqual(t.last().plenum, { k: K3, n: 3, q: Q, phase: "collect", args: [], shown: false, res: [], voters: 0 });
  await send(room, t, { t: "plenum", op: "add", side: "pro", text: "Jugendliche sind politisch interessiert." });
  await send(room, t, { t: "plenum", op: "add", side: "contra", text: "  Viele   kennen sich noch wenig aus.  " });
  await send(room, t, { t: "plenum", op: "add", side: "pro", text: "Mehr Beteiligung junger Menschen." });
  for (const ws of [t, s, b]) assert.deepEqual(argsOf(ws.last()), [["pro", "Jugendliche sind politisch interessiert."], ["contra", "Viele kennen sich noch wenig aus."], ["pro", "Mehr Beteiligung junger Menschen."]]);
  const ids = s.last().plenum.args.map((a) => a.id);
  assert.ok(ids.every((x) => W.ARG_ID_RE.test(x)) && new Set(ids).size === 3, "Kennungen vom Server");
  assert.equal(s.last().plenum.res, undefined, "Schüler:innen ohne Summen");
  // Fehler: nur an die Lehrkraft, nichts geändert
  const ns = s.sent.length;
  await send(room, t, { t: "plenum", op: "add", side: "pro", text: "x".repeat(201) });
  assert.deepEqual(t.last(), { t: "plenumerr", code: "too_long", op: "add" });
  await send(room, t, { t: "plenum", op: "add", side: "pro", text: "   " });
  assert.deepEqual(t.last(), { t: "plenumerr", code: "empty", op: "add" });
  await send(room, t, { t: "plenum", op: "add", side: "mitte", text: "Wohin?" });
  assert.deepEqual(t.last(), { t: "plenumerr", code: "bad", op: "add" });
  await send(room, t, { t: "plenum", op: "edit", id: "00000000", text: "Weg?" });
  assert.deepEqual(t.last(), { t: "plenumerr", code: "gone", op: "edit" });
  await send(room, t, { t: "plenum", op: "edit", id: "<script>", text: "Weg?" });   // ungültige Kennung: still verworfen
  assert.equal(s.sent.length, ns, "die Schüler:innen bekommen nichts");
  // Schüler:innen können die Tabelle nicht ändern
  await send(room, s, { t: "plenum", op: "add", side: "pro", text: "Von einem iPad" });
  assert.equal(room.ctx.data.get("plenums")[K3].args.length, 3);
  // nur auf der Plenums-Folie
  await send(room, t, { t: "goto", slide: 2 });
  await send(room, t, { t: "plenum", op: "add", side: "pro", text: "Auf der Wippe-Folie" });
  await send(room, t, { t: "goto", slide: 3 });
  assert.equal(t.last().plenum.args.length, 3, "auf einer anderen Folie wird nichts eingetragen; zurück: die Tabelle ist noch da");
  // Bewerten erst in der Phase „rate“
  assert.deepEqual(await rateAt(room, K3, ids[0], 2, V1), { ok: false, code: "closed" });
  await send(room, t, { t: "plenum", op: "phase", phase: "rate" });
  assert.equal(s.last().plenum.phase, "rate");
  assert.deepEqual(await rateAt(room, K3, ids[0], 2, V1), { ok: true });
  assert.deepEqual(await rateAt(room, K3, ids[0], -2, V1), { ok: false, code: "weight" }, "ein Pro-Argument nur mit +1 bis +3");
  assert.deepEqual(await rateAt(room, K3, ids[1], 3, V1), { ok: false, code: "weight" }, "ein Contra-Argument nur mit −1 bis −3");
  assert.deepEqual(await rateAt(room, K3, "abcdef00", 1, V1), { ok: false, code: "gone" });
  assert.deepEqual(await rateAt(room, K2, ids[0], 1, V1), { ok: false, code: "not_open" }, "nur das Plenum der aktuellen Folie");
  assert.deepEqual(await rateAt(room, K3, ids[0], 1, "kurz"), { ok: false, code: "not_open" }, "ohne gültigen Prüfwert");
  // während der Bewertung ändern: Text bleibt die Bewertung, die Seite wechseln löscht sie; Entfernen ebenso
  await send(room, t, { t: "plenum", op: "add", side: "contra", text: "Kommt noch dazu." });
  assert.equal(t.last().plenum.args.length, 4, "auch beim Bewerten lässt sich ergänzen");
});

test("Durable Object: Bewertungen anonym je Gerät und Argument (änderbar, 0 = zurück); Summen nur die Lehrkraft – alle erst nach „Gruppenergebnis sichtbar machen“, dann live", async () => {
  CLOCK = 1_800_100_200_000;
  const c = await setup(), room = c.room();
  const t = await join(room, "teacher", "&lid=" + LESSON), s = await join(room, "student"), b = await join(room, "beamer", BEAMER);
  await send(room, t, start({ slide: 3 }));
  for (const [side, x] of [["pro", "Pro eins"], ["contra", "Contra eins"], ["pro", "Pro zwei"]]) await send(room, t, { t: "plenum", op: "add", side, text: x });
  const [p1, c1, p2] = t.last().plenum.args.map((a) => a.id);
  // „sichtbar machen“ vor dem Bewerten: wirkungslos
  await send(room, t, { t: "plenum", op: "show", on: true });
  assert.equal(t.last().plenum.shown, false);
  await send(room, t, { t: "plenum", op: "phase", phase: "rate" });
  const ns = s.sent.length, nb = b.sent.length;
  await rateAt(room, K3, p1, 3, V2); await rateAt(room, K3, c1, -1, V2);
  await rateAt(room, K3, p1, 1, V1); await rateAt(room, K3, c1, -3, V1);
  await rateAt(room, K3, p1, 2, V3);
  assert.equal(s.sent.length, ns, "Schüler:innen bekommen beim Bewerten nichts");
  assert.equal(b.sent.length, nb, "der Beamer auch nicht, solange das Ergebnis nicht sichtbar ist");
  assert.deepEqual(t.last().plenum.res, [{ id: p1, s: 6, c: 3 }, { id: c1, s: -4, c: 2 }, { id: p2, s: 0, c: 0 }]);
  assert.equal(t.last().plenum.voters, 3);
  // ändern und zurücknehmen
  await rateAt(room, K3, p1, 3, V1);
  assert.deepEqual(t.last().plenum.res[0], { id: p1, s: 8, c: 3 });
  assert.deepEqual(await rateAt(room, K3, p1, 0, V3), { ok: true });
  assert.deepEqual(t.last().plenum.res[0], { id: p1, s: 6, c: 2 });
  assert.equal(t.last().plenum.voters, 2, "ein Gerät ohne Bewertung zählt nicht mit");
  // anonym: nur Prüfwerte, nach ihnen geordnet (nie in der Reihenfolge des Eingangs)
  const pr = room.ctx.data.get("pr:" + K3);
  assert.deepEqual(Object.keys(pr), [V2, V1].sort());
  assert.deepEqual(pr[V1], { [p1]: 3, [c1]: -3 });
  // sichtbar machen: Beamer und Schüler:innen bekommen Summen (nie, wer wie bewertet hat) – jede weitere Bewertung sofort
  await send(room, t, { t: "plenum", op: "show", on: true });
  for (const ws of [t, s, b]) assert.equal(ws.last().plenum.shown, true);
  assert.deepEqual(s.last().plenum.res, [{ id: p1, s: 6, c: 2 }, { id: c1, s: -4, c: 2 }, { id: p2, s: 0, c: 0 }]);
  assert.ok(!JSON.stringify(s.sent).includes(V1) && !JSON.stringify(b.sent).includes(V1), "keine Prüfwerte in den Nachrichten");
  // „Sitzungscode zeigen“ (Nachtrag 73): am Beamer nur die Codefolie – die Schüler:innen bewerten weiter und sehen das Gruppenergebnis die ganze Zeit
  await send(room, t, { t: "code", on: true });
  assert.deepEqual([b.last().view, b.last().plenum], ["code", undefined], "am Beamer nichts über der Codefolie");
  assert.deepEqual([t.last().view, t.last().plenum.shown], ["code", true]);
  await rateAt(room, K3, p2, 2, V3);
  assert.deepEqual(s.last().plenum.res[2], { id: p2, s: 2, c: 1 }, "live bei den Schüler:innen");
  assert.equal(b.last().plenum, undefined, "… am Beamer erst nach „Zurück zu Folie n“");
  await send(room, t, { t: "code", on: false });
  assert.deepEqual(b.last().plenum.res[2], { id: p2, s: 2, c: 1 }, "… dann wieder mit dem Gruppenergebnis");
  // ein Argument auf die andere Seite: seine Bewertungen gelten nicht mehr; Entfernen ebenso
  await send(room, t, { t: "plenum", op: "edit", id: p1, text: "Pro eins (jetzt Contra)", side: "contra" });
  assert.deepEqual(s.last().plenum.res[0], { id: p1, s: 0, c: 0 });
  assert.ok(Object.values(room.ctx.data.get("pr:" + K3)).every((v) => !(p1 in v)));
  await send(room, t, { t: "plenum", op: "del", id: c1 });
  assert.deepEqual(s.last().plenum.args.map((a) => a.id), [p1, p2]);
  assert.ok(Object.values(room.ctx.data.get("pr:" + K3)).every((v) => !(c1 in v)));
  // zurück zum Eintragen: das Gruppenergebnis wird ausgeblendet; Bewerten geht nicht mehr
  await send(room, t, { t: "plenum", op: "phase", phase: "collect" });
  assert.equal(s.last().plenum.shown, false); assert.equal(s.last().plenum.res, undefined);
  assert.deepEqual(await rateAt(room, K3, p2, 1, V1), { ok: false, code: "closed" });
  // „Tabelle leeren“: Argumente und Bewertungen weg
  await send(room, t, { t: "plenum", op: "clear" });
  assert.deepEqual(s.last().plenum.args, []);
  assert.deepEqual(room.ctx.data.get("pr:" + K3), {});
});

test("Durable Object: bewerten nur während der Live-Präsentation (Lehrkraft verbunden oder erst seit 90 s weg); Präsentation ersetzt bzw. Sitzung gelöscht: Plenen weg", async () => {
  CLOCK = 1_800_100_300_000;
  const c = await setup(), room = c.room();
  const t = await join(room, "teacher", "&lid=" + LESSON);
  await send(room, t, start({ slide: 3 }));
  await send(room, t, { t: "plenum", op: "add", side: "pro", text: "Pro" });
  await send(room, t, { t: "plenum", op: "phase", phase: "rate" });
  const id = t.last().plenum.args[0].id;
  room.ctx.socks.find((x) => x.ws === t).gone = true;
  await room.webSocketClose(t, 1000, "");
  const gone = CLOCK;
  CLOCK += 60e3;
  assert.deepEqual(await rateAt(room, K3, id, 1, V1), { ok: true }, "kurzer Verbindungsabbruch");
  CLOCK = gone + TEACHER_GRACE_MS + 1;
  assert.deepEqual(await rateAt(room, K3, id, 2, V2), { ok: false, code: "not_open" });
  const t2 = await join(room, "teacher", "&lid=" + LESSON);
  assert.deepEqual(await rateAt(room, K3, id, 2, V2), { ok: true }, "wieder verbunden");
  // eine andere Präsentation: ihre Plenen bleiben; die der ersetzten verschwinden samt den Bewertungen
  await send(room, t2, start({ slide: 3, fileId: FILE2 }));
  await send(room, t2, { t: "plenum", op: "add", side: "contra", text: "Andere Präsentation" });
  const K3b = W.wippeKey(FILE2, 3);
  assert.deepEqual(Object.keys(room.ctx.data.get("plenums")).sort(), [K3, K3b].sort());
  // Umbau 3.H4: „Gibt es Ergebnisse?“ vor einem Ausfall – nur Zahlen, keine Argumente
  assert.deepEqual((await (await room.fetch(new Request("https://live/plenums"))).json()).plenums.sort((a, b) => b.voters - a.voters), [{ k: K3, args: 1, voters: 2 }, { k: K3b, args: 1, voters: 0 }]);
  await room.fetch(new Request("https://live/reset?pollsFile=" + FILE, { method: "POST" }));
  assert.deepEqual(Object.keys(room.ctx.data.get("plenums")), [K3b]);
  assert.equal(room.ctx.data.get("pr:" + K3), undefined);
  await room.fetch(new Request("https://live/reset?beamers=1", { method: "POST" }));
  assert.deepEqual(room.ctx.data.get("plenums"), {});
});

test("Durable Object: höchstens PLENUM_KEEP Plenen (über alle Präsentationen) – die ältesten fallen samt Bewertungen weg, nie das aktuelle", async () => {
  CLOCK = 1_800_100_400_000;
  const c = await setup(), room = c.room();
  const t = await join(room, "teacher", "&lid=" + LESSON);
  const plenums = (k) => Array.from({ length: k }, (_, i) => ({ n: i + 1, kind: "plenum", q: "Frage " + (i + 1) + "?" }));
  const run = async (fileId, k) => {
    await send(room, t, start({ fileId, pages: k, slide: 1, code: "", codeSlides: [], pollSlides: [], collectSlides: [], wippeSlides: plenums(k) }));
    for (let n = 1; n <= k; n++) {
      CLOCK += 1000;
      await send(room, t, { t: "goto", slide: n });
      await send(room, t, { t: "plenum", op: "add", side: "pro", text: "Argument " + n });
    }
  };
  await run(FILE, W.WIPPE_LIMITS.slides);
  assert.equal(Object.keys(room.ctx.data.get("plenums")).length, W.WIPPE_LIMITS.slides);
  await run(FILE2, PLENUM_KEEP - W.WIPPE_LIMITS.slides + 2);
  const keys = Object.keys(room.ctx.data.get("plenums"));
  assert.equal(keys.length, PLENUM_KEEP);
  assert.ok(!keys.includes(W.wippeKey(FILE, 1)) && !keys.includes(W.wippeKey(FILE, 2)) && keys.includes(W.wippeKey(FILE, 3)), "die beiden ältesten fallen weg");
  assert.ok(keys.includes(W.wippeKey(FILE2, PLENUM_KEEP - W.WIPPE_LIMITS.slides + 2)), "das aktuelle bleibt");
  assert.equal(room.ctx.data.get("pr:" + W.wippeKey(FILE, 1)), undefined);
});

/* ---------- Wege der Schüler:innen und der Lehrkraft ---------- */
test("Schüler:in: Bewertung über den Server – der Prüfwert ist ein HMAC (nie die Gerätekennung), je Plenum ein anderer; Fehler mit verständlichen Texten", async () => {
  CLOCK = 1_800_100_500_000;
  const c = await setup(), room = c.room();
  const t = await join(room, "teacher", "&lid=" + LESSON);
  assert.deepEqual(await srate(c, K3, "00000000", 1), { status: 409, code: "plenum_not_open", error: W.PLENUM_ERRORS.not_open }, "ohne laufende Präsentation");
  await send(room, t, start({ slide: 3 }));
  await send(room, t, { t: "plenum", op: "add", side: "pro", text: "Pro" });
  await send(room, t, { t: "plenum", op: "add", side: "contra", text: "Contra" });
  const [p, k] = t.last().plenum.args.map((a) => a.id);
  assert.deepEqual(await srate(c, K3, p, 2), { status: 409, code: "plenum_closed", error: W.PLENUM_ERRORS.closed }, "noch nicht bewerten");
  await send(room, t, { t: "plenum", op: "phase", phase: "rate" });
  assert.deepEqual(await srate(c, K3, p, 2), { status: 200, data: { ok: true } });
  assert.deepEqual(await srate(c, K3, k, -3), { status: 200, data: { ok: true } });
  assert.deepEqual(await srate(c, K3, p, 3, TOKEN + "-2"), { status: 200, data: { ok: true } });
  assert.deepEqual(await srate(c, K3, k, 2), { status: 409, code: "plenum_weight", error: W.PLENUM_ERRORS.weight });
  assert.deepEqual(await srate(c, K3, "abcdef12", 2), { status: 409, code: "plenum_gone", error: W.PLENUM_ERRORS.gone });
  assert.equal((await srate(c, K3, p, 4)).status, 400, "nur −3 … +3");
  assert.equal((await srate(c, K3, p, 1.5)).status, 400);
  assert.equal((await srate(c, "kaputt", p, 1)).status, 400);
  assert.equal((await srate(c, K3, "<b>", 1)).status, 400);
  assert.equal((await srate(c, K3, p, 1, "unbekannt")).status, 401, "nur angemeldete Geräte mit Zugang zur Sitzung");
  const pr = room.ctx.data.get("pr:" + K3);
  assert.equal(Object.keys(pr).length, 2);
  assert.ok(Object.keys(pr).every((x) => x.length >= 40 && !x.includes("dev0000")), "nur Prüfwerte");
  assert.deepEqual(t.last().plenum.res, [{ id: p, s: 5, c: 2 }, { id: k, s: -3, c: 1 }]);
  // das Durable Object antwortet nicht bzw. mit einem unbekannten Fehler
  const live = c.env.LIVE;
  c.env.LIVE = { idFromName: (n) => n, get: () => ({ fetch: async () => { throw new Error("nicht erreichbar"); } }) };
  assert.deepEqual(await srate(c, K3, p, 1), { status: 503, code: "plenum_failed", error: "Deine Bewertung konnte gerade nicht gesendet werden. Bitte versuch es gleich noch einmal." });
  c.env.LIVE = { idFromName: (n) => n, get: () => ({ fetch: async () => Response.json({ ok: false, code: "__proto__" }) }) };
  assert.deepEqual(await srate(c, K3, p, 1), { status: 409, code: "plenum_not_open", error: W.PLENUM_ERRORS.not_open });
  c.env.LIVE = live;
  // ein anderes Plenum derselben Sitzung: ein anderer Prüfwert desselben Geräts (die Bewertungen zweier Plenen lassen sich nicht verknüpfen)
  await send(room, t, start({ slide: 3, fileId: FILE2 }));
  await send(room, t, { t: "plenum", op: "add", side: "pro", text: "Pro" });
  await send(room, t, { t: "plenum", op: "phase", phase: "rate" });
  assert.equal((await srate(c, W.wippeKey(FILE2, 3), t.last().plenum.args[0].id, 1)).status, 200);
  const other = Object.keys(room.ctx.data.get("pr:" + W.wippeKey(FILE2, 3)));
  assert.equal(other.length, 1);
  assert.ok(!Object.keys(pr).includes(other[0]));
});

test("Lehrkraft: Wippe- und Plenums-Folien speichern (aus der PDF nachsichtig, von Hand streng), in fileOut und …/slides; Präsentation löschen entfernt Freischaltungen und Plenen", async () => {
  CLOCK = 1_800_100_600_000;
  const c = await setup(), db = c.db.raw;
  for (let n = 1; n <= 6; n++) db.prepare("INSERT INTO slides(file_id, n, w, h, size) VALUES(?, ?, 1920, 1080, 10)").run(FILE, n);
  db.prepare("UPDATE files SET status='processing' WHERE id=?").run(FILE);
  const ready = (body) => tryRoute(() => F.routePresentationReady(treq(c, "/api/teacher/files/" + FILE + "/ready", "POST", body), FILE));
  const put = (body) => tryRoute(() => F.routeWippesPut(treq(c, "/api/teacher/files/" + FILE + "/wippes", "PUT", body), FILE));
  let r = await ready({ pages: 6, wippes: [...SLIDES, { n: 4, kind: "plenum", q: "" }, { n: 9, kind: "wippe", q: "Zu weit?" }] });
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.file.wippes, { pdf: SLIDES, hand: null }, "Ungültiges aus der PDF entfällt");
  assert.equal(JSON.parse(db.prepare("SELECT wippe_slides FROM files WHERE id=?").get(FILE).wippe_slides).v, 1);
  // ohne Angabe (ältere, gecachte Seite) bleibt die Spalte
  db.prepare("UPDATE files SET status='processing' WHERE id=?").run(FILE);
  r = await ready({ pages: 6 });
  assert.deepEqual(r.data.file.wippes, { pdf: SLIDES, hand: null });
  const HAND = [{ n: 4, kind: "wippe", q: "Von Hand?", task: "" }, { n: 5, kind: "plenum", q: "Von Hand?" }];
  db.prepare("UPDATE files SET status='processing' WHERE id=?").run(FILE);
  r = await ready({ pages: 6, wippes: SLIDES, wippesHand: HAND });
  assert.deepEqual(r.data.file.wippes, { pdf: SLIDES, hand: HAND }, "aus einer Sitzungsdatei: die Liste der Lehrkraft");
  db.prepare("UPDATE files SET status='processing' WHERE id=?").run(FILE);
  r = await ready({ pages: 6, wippes: SLIDES, wippesHand: [{ n: 4, kind: "wippe", q: "x".repeat(241) }] });
  assert.equal(r.status, 400, "von der Lehrkraft streng"); assert.match(r.error, /Ungültige Wippe- bzw. Plenums-Folien/);
  r = await ready({ pages: 6, wippes: SLIDES, wippesHand: null });
  assert.deepEqual(r.data.file.wippes, { pdf: SLIDES, hand: null });
  r = await put({ hand: HAND });
  assert.deepEqual(r.data.file.wippes, { pdf: SLIDES, hand: HAND });
  for (const bad of [[{ n: 4, kind: "umfrage", q: "Frage?" }], [{ n: 7, kind: "plenum", q: "Frage?" }], [{ n: 4, kind: "plenum", q: "A?" }, { n: 4, kind: "plenum", q: "B?" }],
    [{ n: 4, kind: "wippe", q: "Frage?", task: "x".repeat(401) }], "keine Liste"])
    assert.equal((await put({ hand: bad })).status, 400, JSON.stringify(bad).slice(0, 60));
  assert.equal((await put({})).status, 400, "ohne hand");
  r = await put({ hand: [] });
  assert.deepEqual(r.data.file.wippes, { pdf: SLIDES, hand: [] }, "bewusst keine");
  r = await put({ hand: null });
  assert.deepEqual(r.data.file.wippes, { pdf: SLIDES, hand: null }, "wieder die aus der PDF");
  const sl = await (await F.routeTeacherSlides(treq(c, "/api/teacher/files/" + FILE + "/slides", "GET"), FILE)).json();
  assert.deepEqual(sl.wippes, { pdf: SLIDES, hand: null });
  // Präsentation löschen: die Freischaltungen dieser Präsentation (D1) und ihre Plenen (Durable Object) verschwinden – andere bleiben
  const room = c.room(), t = await join(room, "teacher", "&lid=" + LESSON);
  await send(room, t, start({ slide: 2 }));
  await send(room, t, { t: "goto", slide: 3 });
  await send(room, t, { t: "plenum", op: "add", side: "pro", text: "Pro" });
  db.prepare("UPDATE lessons SET wippes=? WHERE id=?").run(W.unlockedPut(wippesRow(c), { k: W.wippeKey(FILE2, 2), n: 2, q: "Andere Frage?", task: "" }, CLOCK + 1), LESSON);
  assert.equal(W.unlockedData(wippesRow(c)).length, 2);
  assert.ok(room.ctx.data.get("plenums")[K3]);
  r = await tryRoute(() => F.routeFileDelete(treq(c, "/api/teacher/files/" + FILE, "DELETE"), FILE));
  assert.equal(r.status, 200);
  assert.deepEqual(W.unlockedData(wippesRow(c)).map((x) => x.k), [W.wippeKey(FILE2, 2)]);
  assert.equal(room.ctx.data.get("plenums")[K3], undefined);
});

async function mcp(c, method, params) {
  const req = new Request("https://unterricks.test/mcp/geheim", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  return (await (await routeMcp({ ...c, request: req, ip: "1.2.3.4", waitUntil: () => {} }, "geheim")).json()).result;
}
const tool = async (c, name, args) => { const r = await mcp(c, "tools/call", { name, arguments: args }); return { text: r.content[0].text, isError: !!r.isError }; };
test("get_lesson: Abschnitt „Wippe- und Plenums-Folien der Präsentation“ – ohne Folien mit Umfrage oder Sammlung, mit Warnung ohne folgende Plenums-Folie; nie in Jg. 5/6", async () => {
  CLOCK = 1_800_100_700_000;
  const c = await setup();
  await setSetting(c.db, "mcp", { hash: await sha256Hex("mcp|geheim"), createdAt: 1 });
  let g = await tool(c, "get_lesson", { lesson_id: LESSON });
  assert.ok(!g.isError, g.text);
  assert.ok(!g.text.includes("Wippe- und Plenums-Folien"), "ohne Wippe-Folien kein Abschnitt");
  c.db.raw.prepare("UPDATE files SET wippe_slides=?, poll_slides=?, collect_slides=? WHERE id=?").run(
    JSON.stringify({ v: 1, pdf: [...SLIDES, { n: 4, kind: "plenum", q: "Neben der Umfrage?" }, { n: 5, kind: "wippe", q: "Ohne Plenum?" }, { n: 6, kind: "plenum", q: "Neben der Wortwolke?" }], hand: null }),
    JSON.stringify({ v: 1, pdf: [{ n: 4, q: "Ja oder nein?", options: ["Ja", "Nein"] }], hand: null }),
    JSON.stringify({ v: 1, pdf: [{ n: 6, kind: "cloud", q: "Begriffe?", max: 3 }], hand: null }), FILE);
  g = await tool(c, "get_lesson", { lesson_id: LESSON });
  const sec = g.text.slice(g.text.indexOf("## Wippe- und Plenums-Folien der Präsentation"));
  assert.ok(sec.startsWith("## Wippe- und Plenums-Folien der Präsentation\nAuf einer Wippe-Folie erstellen die Schüler:innen"));
  assert.ok(sec.includes("- Folie 2: Argumentationswippe – „" + Q + "“ (Aufgabe: „" + TASK + "“)\n- Folie 3: Plenums-Argumente – „" + Q + "“\n- Folie 5: Argumentationswippe – „Ohne Plenum?“\n"));
  assert.ok(!sec.includes("Neben der Umfrage?") && !sec.includes("Neben der Wortwolke?"), "eine Folie mit Umfrage bzw. Sammlung gilt als diese");
  assert.ok(sec.includes("Achtung: Auf die Wippe-Folie 5 folgt keine Folie „Plenums-Argumente“ – sie gehört direkt dahinter."));
  assert.ok(sec.includes("z. B. " + W.WIPPE_MARK.wippe + ": " + Q + " | " + TASK + " (Aufbau wie im Präsentations-Prompt)."));
  assert.ok(g.text.indexOf("## Wortwolken- und Textbündelfolien der Präsentation") < g.text.indexOf("## Wippe- und Plenums-Folien der Präsentation"));
  // die Liste der Lehrkraft gilt vor der aus der PDF
  c.db.raw.prepare("UPDATE files SET wippe_slides=? WHERE id=?").run(JSON.stringify({ v: 1, pdf: SLIDES, hand: [] }), FILE);
  g = await tool(c, "get_lesson", { lesson_id: LESSON });
  assert.ok(!g.text.includes("Wippe- und Plenums-Folien"), "von Hand: bewusst keine");
  // Jg. 5/6 (ohne iPads): kein Abschnitt
  c.db.raw.prepare("UPDATE files SET wippe_slides=? WHERE id=?").run(JSON.stringify({ v: 1, pdf: SLIDES, hand: null }), FILE);
  c.db.raw.prepare("UPDATE lessons SET klass='6B' WHERE id=?").run(LESSON);
  g = await tool(c, "get_lesson", { lesson_id: LESSON });
  assert.ok(!g.isError, g.text);
  assert.ok(!g.text.includes("Wippe- und Plenums-Folien"));
});

test("Quelltext und Schema: Routen registriert, Spalten angelegt; die Argumente der Schüler:innen gehen nie an den Server; Plenumsergebnis nie in D1", () => {
  assert.ok(COLUMNS.some((x) => x[0] === "files" && x[1] === "wippe_slides") && COLUMNS.some((x) => x[0] === "lessons" && x[1] === "wippes"));
  const idx = src("worker/index.js");
  assert.ok(idx.includes('["PUT", "/api/teacher/files/" + ID + "/wippes", F.routeWippesPut]') && idx.includes('["POST", "/api/student/lessons/" + ID + "/plenum", S.routeStudentPlenum]'));
  // Argumente einer Wippe bleiben auf dem Gerät – außer beim ausdrücklichen Freigeben (Paket 4.H4); das Plenum wird nie nach D1 geschrieben
  assert.ok(!/wippe-arg|\/wippe\b(?!-(share|unshare))/.test(idx));
  const live = src("worker/live.js");
  assert.ok(!/UPDATE lessons SET[^"]*plenum/i.test(live) && !/plenums=/.test(src("worker/lessons.js")));
});

/* ---------- Prompts ---------- */
const SH = await import("../../public/shared.js");
const PL = await import("../../public/planning.js");
test("Präsentations-Prompt: Abschnitt „Argumentationswippe und Plenums-Argumente“ nach den Sammelfolien, vor „Zeitlos gestalten“; nicht in Jg. 5/6", () => {
  const ctx = { subject: "powi", klass: "8A", lesson: { title: "Wahlalter", topic: "Wahlalter", durationMin: 90 }, materials: [], sheets: [], drafts: [] };
  const sec = W.wippePromptSection();
  assert.match(sec, /^## Argumentationswippe und Plenums-Argumente\n/);
  assert.ok(sec.includes(W.WIPPE_MARK.wippe + ": ") && sec.includes(W.WIPPE_MARK.plenum + ": "), "beide unsichtbaren Zeilen");
  const p = SH.claudePresentationPrompt({ ...ctx, collectSection: "## Wortwolken- und Textbündelfolien\nx", wippeSection: sec }, "**5) Diskussionsrunde**\n- Argumente zur Beurteilungsfrage ~~" + Q + "~~ auf der Argumentationswippe in der Live-Präsentation festhalten", []);
  assert.ok(p.includes(sec + "\n\n## Zeitlos gestalten"));
  assert.ok(p.indexOf("## Wortwolken- und Textbündelfolien") < p.indexOf("## Argumentationswippe und Plenums-Argumente"));
  assert.ok(!SH.claudePresentationPrompt(ctx, "**1) Einstieg**", []).includes("Argumentationswippe und Plenums-Argumente"), "ohne Abschnitt (ältere Aufrufe) unverändert");
  assert.equal(W.wippePromptSection({ analog: true }), "", "Jg. 5/6 arbeitet ohne iPads");
  assert.ok(src("public/session.js").includes("wippeSection: wippePromptSection({ analog: isAnalogClass(c.klass) })"));
  assert.ok(!sec.includes("argumentationswippe.de"));
});
test("Planung: Vorgabe zur Argumentationswippe unter „Feste Vorgaben“ (nicht in Jg. 5/6); Chat der Plattform ebenso (nicht in Jg. 5/6, nicht in der Grundschule); Vorlage ohne externe Seite", () => {
  const base = { lessonId: "0123456789abcdef", subject: "powi", klass: "8A", unit: null, row: null, unitText: "", previousStop: null, messages: [], sheets: [], materials: [],
    lesson: { title: "Wahlalter", topic: "Wahlalter", durationMin: 90, date: "2026-12-07", ideas: "", homework: "" } };
  const rule = W.wippePlanningRule();
  const p = PL.claudeLessonPrompt(base);
  assert.equal(p.split(rule).length - 1, 1);
  assert.ok(p.indexOf("## Feste Vorgaben") < p.indexOf(rule) && p.indexOf(rule) < p.indexOf("- Erfinde keine Quellen"));
  assert.ok(!PL.claudeLessonPrompt({ ...base, klass: "6B" }).includes(rule));
  assert.equal(W.wippePlanningRule({ analog: true }), null);
  const chat = SH.planningSystemPrompt({ ...base, portal: "" });
  assert.equal(chat.split(SH.WIPPE_CHAT_RULE).length - 1, 1);
  assert.ok(chat.indexOf(SH.COLLECT_CHAT_RULE) < chat.indexOf(SH.WIPPE_CHAT_RULE) && chat.indexOf(SH.WIPPE_CHAT_RULE) < chat.indexOf("- Erfinde keine Quellen"));
  assert.ok(!SH.planningSystemPrompt({ ...base, klass: "6B" }).includes(SH.WIPPE_CHAT_RULE), "Jg. 5/6");
  assert.ok(!SH.planningSystemPrompt({ ...base, subject: SH.GS_SUBJECT, klass: "gs0123abcd" }).includes(SH.WIPPE_CHAT_RULE), "Grundschule");
  // Vorlage des Schulportal-Eintrags (Wunsch der Lehrkraft): die Argumentationswippe in der Live-Präsentation statt argumentationswippe.de
  assert.ok(SH.PORTAL_EXAMPLE.includes("- Erst in Partnerarbeit Argumente zur Diskussionsfrage finden: ~~Ist das Bundesverfassungsgericht zu mächtig?~~ und auf der Argumentationswippe in der Live-Präsentation festhalten"));
  assert.ok(!SH.PORTAL_EXAMPLE.includes("argumentationswippe.de"));
  for (const f of ["public/shared.js", "public/planning.js", "public/wippe.js", "worker/mcp.js"]) assert.ok(!src(f).includes("argumentationswippe.de"), f);
});

test("Durable Object: Befehle mit Folie, Kennung und Nummer – gelten für ihre Folie, laufen nie zweimal, werden je Seite quittiert (Paket 4.H4 A)", async () => {
  CLOCK = 1_800_150_000_000;
  const c = await setup(), room = c.room();
  const t = await join(room, "teacher", "&lid=" + LESSON), s = await join(room, "student"), b = await join(room, "beamer", BEAMER);
  const PAGE = "aaaaaaaa", ID = "12345678";
  await send(room, t, { ...start({ slide: 3 }), page: PAGE });
  assert.equal(t.last().plmAck, undefined);
  await send(room, t, { t: "goto", slide: 2 });
  const add = { t: "plenum", op: "add", k: K3, side: "pro", text: "Verspätet, aber für Folie 3", id: ID, page: PAGE, no: 1 };
  await send(room, t, add);
  assert.equal(t.last().plmAck, 1);
  assert.deepEqual(room.ctx.data.get("plenums")[K3].args.map((a) => a.id), [ID], "Kennung der Seite übernommen");
  await send(room, t, { t: "plenum", op: "del", k: K3, id: ID, page: PAGE, no: 2 });
  await send(room, t, add);   // nach dem Wiederverbinden noch einmal
  assert.deepEqual(room.ctx.data.get("plenums")[K3].args, [], "nie zweimal");
  assert.equal(t.last().plmAck, 2);
  // abgelehnt, ohne Wirkung, falsche Folie, „sichtbar“ für eine andere Folie: alles quittiert
  let no = 2;
  for (const m of [{ op: "add", k: K3, side: "pro", text: " " }, { op: "clear", k: K3 }, { op: "add", k: K2, side: "pro", text: "keine Plenums-Folie" }, { op: "show", k: K3, on: true }]) {
    await send(room, t, { t: "plenum", ...m, page: PAGE, no: ++no });
    assert.equal(t.last().plmAck, no, m.op);
  }
  assert.ok(!room.ctx.data.get("state").plenumShown);
  assert.ok(![s, b].some((ws) => ws.msgs().some((m) => "plmAck" in m)), "Beamer und Schüler:innen ohne Quittung");
  for (let i = 0; i < 10; i++) await send(room, t, { t: "plenum", op: "clear", k: K3, page: "bbbbbbb" + i, no: 1 });
  assert.equal(room.ctx.data.get("plmacks").length, 8, "nur die letzten Seiten");
});

/* ---------- Freigegebene Wippen (Paket 4.H4 B–D) ---------- */
const WS = await import("../../worker/wippeshare.js");
const { cleanupStatements } = await import("../../worker/db.js");
const sharePost = (c, fn, body, token = TOKEN) => tryRoute(() => fn(sreq(c, "/api/student/lessons/" + LESSON + "/x", body, token), LESSON));
const items = [{ t: "Spricht dafür", w: 3 }, { t: "Spricht dagegen", w: -1 }];

test("Freigaben: prüfen, Nummer, nur eigene zurücknehmen, am Beamer ohne Kürzel, weg nach 14 Tagen und mit der Sitzung (Paket 4.H4)", async () => {
  CLOCK = Date.parse("2026-12-07T08:10:00+01:00");
  const c = await setup(), room = c.room();
  const count = () => c.db.raw.prepare("SELECT COUNT(*) n FROM wippe_shares").get().n;
  assert.equal((await sharePost(c, WS.routeStudentShare, { q: Q, code: "AB", items })).code, "share_closed", "noch nicht freigeschaltet");
  const t = await join(room, "teacher", "&lid=" + LESSON), s = await join(room, "student"), b = await join(room, "beamer", BEAMER);
  await send(room, t, start({ slide: 2 }));
  for (const bad of [{ code: "zu lang!" }, { code: "" }, { items: [] }, { items: [{ t: "x", w: 9 }] }, { items: Array(121).fill(items[0]) }])
    assert.equal((await sharePost(c, WS.routeStudentShare, { q: Q, code: "AB", items, ...bad })).status, 400);
  const a = (await sharePost(c, WS.routeStudentShare, { q: Q, code: "AB", items })).data.share;
  const d = (await sharePost(c, WS.routeStudentShare, { q: Q, code: "c.d", items }, TOKEN + "-2")).data.share;
  assert.deepEqual([a.num, d.num], [1, 2]);
  assert.ok(!JSON.stringify(c.db.raw.prepare("SELECT * FROM wippe_shares").all()).includes(DEV), "nie die Kennung des Geräts");
  const list = async (now = c.now) => (await (await WS.routeTeacherShares({ ...treq(c, "/x", "GET"), now }, LESSON)).json()).shares;
  const [first] = await list();
  // Zeigen: ein Zustand über der Folie davor – Schüler:innen sehen davon nichts, Beamer nie das Kürzel
  await send(room, t, { t: "goto", slide: 2, wz: true });
  assert.deepEqual(b.last().wz, { q: Q });
  await send(room, t, { t: "wippeshow", id: first.id });
  assert.deepEqual(b.last().wz, { q: Q, id: first.id, num: 1, items });
  assert.ok(!JSON.stringify(b.msgs()).includes("\"AB\""), "kein Kürzel am Beamer");
  assert.ok(!s.msgs().some((m) => m.wz || JSON.stringify(m).includes("Spricht")), "Schüler:innen ohne Folie und Wippe");
  // geändert: gleiche Nummer, aber neu zu wählen
  const again = (await sharePost(c, WS.routeStudentShare, { q: Q, code: "AB", items: [items[0]] })).data.share;
  assert.equal(again.num, 1);
  assert.deepEqual(b.last().wz, { q: Q });
  // nur die eigene zurücknehmen
  await sharePost(c, WS.routeStudentUnshare, { q: Q });
  assert.deepEqual((await list()).map((x) => x.num), [2]);
  await send(room, t, { t: "goto", slide: 3 });
  assert.equal(b.last().wz, undefined);
  // die Präsentation wird ersetzt bzw. die Sitzung fällt aus oder wird gelöscht
  c.db.raw.prepare("UPDATE lessons SET cancelled=1 WHERE id=?").run(LESSON);
  assert.equal(count(), 0);
  c.db.raw.prepare("UPDATE lessons SET cancelled=0 WHERE id=?").run(LESSON);
  await sharePost(c, WS.routeStudentShare, { q: Q, code: "AB", items });
  CLOCK = Date.parse("2026-12-22T08:00:00+01:00");
  c.db.raw.prepare("UPDATE teacher_tokens SET expires_at=?, last_used=?").run(CLOCK + 3600e3, CLOCK);
  assert.deepEqual(await list(CLOCK), [], "15 Tage danach nicht mehr lesbar");
  await c.db.batch(cleanupStatements(c.db, CLOCK));
  assert.equal(count(), 0, "und nachts gelöscht");
});

test("Freigaben gehen mit der gelöschten Sitzung (Paket 4.H4)", async () => {
  CLOCK = Date.parse("2026-12-07T08:10:00+01:00");
  const c = await setup(), room = c.room(), t = await join(room, "teacher", "&lid=" + LESSON);
  await send(room, t, start({ slide: 2 }));
  await sharePost(c, WS.routeStudentShare, { q: Q, code: "AB", items });
  c.db.raw.prepare("DELETE FROM lessons WHERE id=?").run(LESSON);
  assert.equal(c.db.raw.prepare("SELECT COUNT(*) n FROM wippe_shares").get().n, 0);
});
