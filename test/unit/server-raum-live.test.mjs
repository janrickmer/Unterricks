// Paket 1.H3: der unveränderte Live-Raum (worker/live.js) in der Node-Laufzeit – über env.LIVE (raeume.mjs) und über echte WebSockets (Paket „ws“).
// Gleichheit der internen Pfade mit der Raum-Attrappe der bisherigen Unit-Tests, 30 gleichzeitige Stimmen und Beiträge bei verzögerter Datenbank,
// Neustart mitten in einer offenen Umfrage, Schlafen zwischen zwei Nachrichten, „ping“ → „pong“, Folienwechsel/Timer/Freigabe bei Lehrkraft,
// Schüler:in und Beamer, Ticket-Prüfung, nächtlicher Zeitgeber und SIGTERM. Frei erfundene Inhalte.
import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { spawn } from "node:child_process";
import { connect } from "node:net";
import { mkdtempSync, mkdirSync, writeFileSync, chmodSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import WebSocket from "ws";
import { ladeWorker, starteLaufzeit } from "../../server/laufzeit/laufzeit.mjs";
import { erzeugeEinstellungen } from "../../server/laufzeit/einstellungen.mjs";
import { erzeugeRaeume } from "../../server/laufzeit/raeume.mjs";
import { erzeugeWs } from "../../server/laufzeit/ws.mjs";

const { LiveRoom } = await ladeWorker("");
const { fakeCtx, schema } = await import("./fake-d1.mjs");
const { oeffneDatenbank } = await import("../../server/laufzeit/datenbank.mjs");
const { signLink } = await import("../../worker/lib.js");
const P = await import("../../public/polls.js");
const C = await import("../../public/collects.js");

const ROOT = new URL("../../", import.meta.url).pathname;
const SECRET = "raum-test-geheimnis-1234567890";
const FILE = "0123456789abcdef", LESSON = "aaaaaaaaaaaaaaaa", FAR = 4_000_000_000_000;
const KP = P.pollKey(FILE, 2), KC = C.collectKey(FILE, 3);
const START = { t: "start", fileId: FILE, pages: 5, slide: 1, code: "K7QM4X", title: "Wahlalter", codeSlides: [{ n: 4, lines: ["Bearbeitet das Material."] }],
  pollSlides: [{ n: 2, q: "Soll das Wahlalter sinken?", options: ["Ja", "Nein", "Unentschieden"] }], collectSlides: [{ n: 3, kind: "cloud", q: "Was fällt dir ein?", max: 2 }] };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tick = () => new Promise((r) => setImmediate(r));
const bis = async (fn, ms = 5000) => { const ende = Date.now() + ms; while (Date.now() < ende) { if (await fn()) return true; await sleep(10); } return false; };
const voter = (i) => "geraet-pruefwert-" + String(i).padStart(8, "0");

const tmp = mkdtempSync(join(tmpdir(), "raumlive-"));
chmodSync(tmp, 0o755);
test.after(() => rmSync(tmp, { recursive: true, force: true }));
const UI = join(tmp, "ui");
mkdirSync(UI);
writeFileSync(join(UI, "gross.bin"), Buffer.alloc(200 * 1024, 7));
writeFileSync(join(UI, "index.html"), '<!doctype html>\n<html lang="de">\n<head>\n  <meta charset="utf-8">\n  <title>Unterricks</title>\n</head>\n<body></body>\n</html>\n');
let n = 0;
const neuesVerzeichnis = () => { const d = join(tmp, "d" + ++n); mkdirSync(d, { mode: 0o700 }); return d; };

function lessonEnv() {
  const c = fakeCtx({ SETTINGS_SECRET: SECRET });
  c.db.raw.prepare("INSERT INTO lessons(id, subject, klass, title, duration_min, lesson_date, start_time, code, student_ai, created_at, updated_at) VALUES(?, 'powi', 'Q2-GK', 'Wahlalter', 90, '2026-12-14', '08:00', 'K7QM4X', 0, 1, 1)").run(LESSON);
  return c.env;
}
/* nachgebildete echte Verbindung (wie ein ws-Socket) */
class Echt extends EventEmitter {
  constructor() { super(); this.gesendet = []; this.zu = null; }
  send(d) { if (this.zu) throw new Error("zu"); this.gesendet.push(String(d)); }
  close(code, grund) { if (this.zu) return; this.zu = { code, grund }; setImmediate(() => this.emit("close", code, Buffer.from(grund || ""))); }
  terminate() { if (!this.zu) { this.zu = { code: 1006 }; setImmediate(() => this.emit("close", 1006, Buffer.alloc(0))); } }
  ping() {}
  browser(text) { this.emit("message", Buffer.from(text), false); }
}
/* Raum-Attrappe der bisherigen Unit-Tests (polls/collects/tafelbild.test.mjs) */
function roomCtx() {
  const data = new Map(), socks = [], alarms = [];
  const put = async (k, v) => { if (k && typeof k === "object") { for (const [a, b] of Object.entries(k)) data.set(a, structuredClone(b)); } else data.set(k, structuredClone(v)); };
  return { socks, data, alarms,
    storage: { get: async (k) => (data.has(k) ? structuredClone(data.get(k)) : undefined), put, delete: async (k) => { for (const x of Array.isArray(k) ? k : [k]) data.delete(x); }, setAlarm: async (at) => { alarms.push(at); },
      list: async ({ prefix = "" } = {}) => new Map([...data].filter(([k]) => k.startsWith(prefix))) },
    acceptWebSocket(ws, tags) { socks.push({ ws, tags, gone: false }); },
    getWebSockets(tag) { return socks.filter((s) => !s.gone && (!tag || s.tags.includes(tag))).map((s) => s.ws); },
    getTags(ws) { const s = socks.find((x) => x.ws === ws); return s ? s.tags : []; },
    setWebSocketAutoResponse() {} };
}

/* ---------- interne Pfade: über env.LIVE dasselbe wie mit der Attrappe der Unit-Tests ---------- */
test("Interne Pfade (LANDKARTE 7): über env.LIVE dieselben Antworten und Nachrichten wie mit der Raum-Attrappe der Unit-Tests", async (t) => {
  const T = 1_800_000_000_000;
  t.mock.timers.enable({ apis: ["Date"], now: T });
  const wsl = erzeugeWs();
  /* ein Ablauf über alle internen Pfade; weg = {fetch(pfad, init), nachricht(echtIndex, text), verbinde(query) → Echt} */
  async function ablauf(weg) {
    const out = [];
    const f = async (pfad, init) => { const r = await weg.fetch("https://live" + pfad, init); out.push([pfad, r.status, r.status === 101 ? "101" : await r.text()]); };
    const post = (pfad, body) => f(pfad, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) });
    const lk = await weg.verbinde("role=teacher&lid=" + LESSON), sus = await weg.verbinde("role=student"), bm = await weg.verbinde("role=beamer&gen=0&exp=" + FAR);
    await f("/ws?role=beamer&gen=1&exp=" + FAR, { headers: { Upgrade: "websocket" } });   // veraltete Generation
    await f("/ws?role=student");                                                          // ohne Upgrade
    await f("/state?role=student"); await f("/state?role=teacher"); await f("/beamer-gen");
    await weg.nachricht(lk, START);
    await weg.nachricht(lk, { t: "goto", slide: 2 });
    await post("/poll-vote?lid=" + LESSON, { k: KP, choice: 0, voter: voter(1) });
    await post("/poll-vote?lid=" + LESSON, { k: KP, choice: 1, voter: voter(1) });
    await post("/poll-vote?lid=" + LESSON, { k: KP, choice: 2, voter: voter(2) });
    await f("/polls");
    await weg.nachricht(lk, { t: "timer", op: "start", min: 5 });
    await weg.nachricht(lk, { t: "goto", slide: 3 });
    await post("/collect-add?lid=" + LESSON, { k: KC, text: "Wahlen", voter: voter(1), id: "0000000a" });
    await post("/collect-add?lid=" + LESSON, { k: KC, text: "Parteien", voter: voter(2), id: "0000000b" });
    await f("/collects");
    await post("/collect-hide", { k: KC, item: "wahlen", on: true });
    await post("/plenum-rate?lid=" + LESSON, { k: "x", voter: voter(1), arg: "a", w: 1 });
    await post("/tafel?file=" + FILE, { v: 1, list: [] });
    await post("/reveal?at=" + (T - 5));
    await post("/poll-reset?k=" + encodeURIComponent(KP));
    await post("/collect-reset?k=" + encodeURIComponent(KC) + "&lid=" + LESSON);
    await post("/beamer-reset");
    await post("/reset");
    await f("/state?role=teacher");
    await f("/gibt-es-nicht");
    return { out, lk: lk.gesendet, sus: sus.gesendet, bm: bm.gesendet };
  }
  // A: Attrappe der Unit-Tests
  const envA = lessonEnv(), ctxA = roomCtx(), roomA = new LiveRoom(ctxA, envA);
  const a = await ablauf({
    fetch: (u, init) => roomA.fetch(new Request(u, init)),
    async verbinde(q) {
      const r = await roomA.fetch(new Request("https://live/ws?" + q, { headers: { Upgrade: "websocket" } }));
      const e = new Echt(); wsl.verbinden(r.webSocket, e); e.server = ctxA.socks[ctxA.socks.length - 1].ws; return e;
    },
    nachricht: (e, m) => roomA.webSocketMessage(e.server, JSON.stringify(m)),
  });
  // B: env.LIVE der Laufzeit
  t.mock.timers.setTime(T);
  const envB = lessonEnv(), ns = erzeugeRaeume({ Klasse: LiveRoom, env: envB, log: () => {} });
  envB.LIVE = ns;
  const raum = () => ns.get(ns.idFromName(LESSON));
  const b = await ablauf({
    fetch: (u, init) => raum().fetch(u, init),
    async verbinde(q) {
      const r = await raum().fetch("https://live/ws?" + q, { headers: { Upgrade: "websocket" } });
      const e = new Echt(); wsl.verbinden(r.webSocket, e); return e;
    },
    async nachricht(e, m) { e.browser(JSON.stringify(m)); await raum().fetch("https://live/beamer-gen"); },   // die Abfrage danach wartet, bis die Nachricht verarbeitet ist
  });
  // die Hilfsabfragen von B (/beamer-gen nach jeder Nachricht) zählen nicht mit
  assert.deepEqual(b.out, a.out);
  assert.deepEqual(b.lk, a.lk); assert.deepEqual(b.sus, a.sus); assert.deepEqual(b.bm, a.bm);
  assert.ok(a.out.length >= 20 && a.lk.length > 10 && a.sus.length > 5, "der Ablauf hat wirklich etwas getan: " + [a.out.length, a.lk.length, a.sus.length, a.bm.length]);
  assert.equal(JSON.parse(a.out.find((x) => x[0] === "/polls")[2]).polls[0].total, 2);
  assert.equal(JSON.parse(a.out.find((x) => x[0] === "/collects")[2]).collects[0].items.length, 2);
  ns.beenden(); wsl.beenden();
});

/* ---------- 30 gleichzeitige Stimmen und Beiträge bei verzögerter Datenbank ---------- */
/* LiveRoom mit langsamem Speicher und langsamer Datenbank: jeder Zugriff wartet 0–3 ms (wie ein Netz- bzw. Plattenzugriff) */
const verzoegert = (o) => new Proxy(o, { get(z, k) { const v = z[k]; return typeof v === "function" ? async (...a) => { await sleep(Math.floor(Math.random() * 4)); return v.apply(z, a); } : v; } });
class LangsamerRaum extends LiveRoom {
  constructor(ctx, env) { super({ ...ctx, storage: verzoegert(ctx.storage) }, env); }
}
function langsameDb(db) {
  return new Proxy(db, { get(z, k) {
    if (k !== "prepare") return typeof z[k] === "function" ? z[k].bind(z) : z[k];
    return (sql) => { const st = z.prepare(sql); return new Proxy(st, { get(s, m) { const v = s[m]; if (typeof v !== "function") return v; if (m === "bind") return (...a) => langsam(v.apply(s, a)); return v.bind(s); } }); };
  } });
  function langsam(st) { return new Proxy(st, { get(s, m) { const v = s[m]; if (typeof v !== "function") return v; if (["first", "run", "all"].includes(m)) return async (...a) => { await sleep(Math.floor(Math.random() * 5)); return v.apply(s, a); }; return v.bind(s); } }); }
}
async function langsamerAufbau() {
  const env = lessonEnv();
  env.DB = langsameDb(env.DB);
  const ns = erzeugeRaeume({ Klasse: LangsamerRaum, env, log: () => {} }), wsl = erzeugeWs();
  env.LIVE = ns;
  const raum = () => ns.get(ns.idFromName(LESSON));
  const r = await raum().fetch("https://live/ws?role=teacher&lid=" + LESSON, { headers: { Upgrade: "websocket" } });
  const lk = new Echt(); wsl.verbinden(r.webSocket, lk);
  const senden = async (m) => { lk.browser(JSON.stringify(m)); await raum().fetch("https://live/beamer-gen"); };
  await senden(START);
  return { env, ns, wsl, raum, senden };
}
test("30 gleichzeitige Stimmen auf eine Umfrage (/poll-vote) ergeben genau 30 – auch mit verzögertem Speicher und verzögerter Datenbank", async () => {
  const { ns, wsl, raum, senden } = await langsamerAufbau();
  await senden({ t: "goto", slide: 2 });
  const antworten = await Promise.all(Array.from({ length: 30 }, (_, i) =>
    raum().fetch("https://live/poll-vote?lid=" + LESSON, { method: "POST", body: JSON.stringify({ k: KP, choice: i % 3, voter: voter(i) }) }).then((r) => r.json())));
  assert.ok(antworten.every((a) => a.ok), JSON.stringify(antworten.find((a) => !a.ok)));
  const p = (await (await raum().fetch("https://live/polls")).json()).polls[0];
  assert.equal(p.total, 30); assert.deepEqual(p.counts, [10, 10, 10]);
  ns.beenden(); wsl.beenden();
});
test("30 gleichzeitige Beiträge zu einer Sammlung (/collect-add) – keiner geht verloren", async () => {
  const { ns, wsl, raum, senden } = await langsamerAufbau();
  await senden({ t: "goto", slide: 3 });
  const antworten = await Promise.all(Array.from({ length: 30 }, (_, i) =>
    raum().fetch("https://live/collect-add?lid=" + LESSON, { method: "POST", body: JSON.stringify({ k: KC, text: "Begriff " + i, voter: voter(i), id: (i + 1).toString(16).padStart(8, "0") }) }).then((r) => r.json())));
  assert.ok(antworten.every((a) => a.ok), JSON.stringify(antworten.find((a) => !a.ok)));
  const c = (await (await raum().fetch("https://live/collects")).json()).collects[0];
  assert.equal(c.items.length, 30);
  assert.equal(c.devices, 30);
  ns.beenden(); wsl.beenden();
});
test("Gegenprobe: ohne die Warteschlange gingen bei verzögertem Speicher Stimmen verloren (der Test oben hat also Biss)", async () => {
  const env = lessonEnv(), ctx = roomCtx(), room = new LangsamerRaum(ctx, env), wsl = erzeugeWs();
  const r = await room.fetch(new Request("https://live/ws?role=teacher&lid=" + LESSON, { headers: { Upgrade: "websocket" } }));
  wsl.verbinden(r.webSocket, new Echt());
  const lk = ctx.socks[0].ws;
  await room.webSocketMessage(lk, JSON.stringify(START));
  await room.webSocketMessage(lk, JSON.stringify({ t: "goto", slide: 2 }));
  await Promise.all(Array.from({ length: 30 }, (_, i) => room.fetch(new Request("https://live/poll-vote?lid=" + LESSON, { method: "POST", body: JSON.stringify({ k: KP, choice: 0, voter: voter(i) }) }))));
  const p = (await (await room.fetch(new Request("https://live/polls"))).json()).polls[0];
  assert.ok(p.total < 30, "ohne Warteschlange: " + p.total + " von 30");
  wsl.beenden();
});

/* ---------- Neustart mitten in einer offenen Umfrage ---------- */
test("Neustart mitten in einer offenen Umfrage: Stand ist da, und sie endet zur vorgesehenen Zeit (Wecker neu gestellt)", async (t) => {
  const T = 1_800_000_000_000;
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: T });
  const datei = join(neuesVerzeichnis(), "raeume.sqlite");
  const env = lessonEnv(), wsl = erzeugeWs({ herzschlagMs: 3600e3 });
  let ns = erzeugeRaeume({ Klasse: LiveRoom, env, speicher: datei, log: () => {}, schlafNachMs: 3600e3 });
  env.LIVE = ns;
  const raum = () => ns.get(ns.idFromName(LESSON));
  const r = await raum().fetch("https://live/ws?role=teacher&lid=" + LESSON, { headers: { Upgrade: "websocket" } });
  const lk = new Echt(); wsl.verbinden(r.webSocket, lk);
  lk.browser(JSON.stringify({ ...START, slide: 2 }));
  await raum().fetch("https://live/beamer-gen");
  for (let i = 0; i < 3; i++) assert.ok((await (await raum().fetch("https://live/poll-vote?lid=" + LESSON, { method: "POST", body: JSON.stringify({ k: KP, choice: 0, voter: voter(i) }) })).json()).ok);
  const ende = T + 120e3;   // 2 Minuten nach der ersten Stimme (public/polls.js)
  assert.equal(Number(ns.db.prepare("SELECT zeit FROM wecker").get().zeit), ende);
  t.mock.timers.tick(60e3);
  // „Neustart“: alles im Arbeitsspeicher weg (Instanzen, Verbindungen, Zeitgeber), dieselbe Datei
  ns.beenden(); wsl.beenden();
  ns = erzeugeRaeume({ Klasse: LiveRoom, env, speicher: datei, log: () => {}, schlafNachMs: 3600e3 });
  env.LIVE = ns;
  ns.starte();
  const p = (await (await raum().fetch("https://live/polls")).json()).polls[0];
  assert.equal(p.total, 3); assert.equal(p.open, true); assert.equal(p.left, 60e3);
  assert.equal(JSON.parse(env.DB.raw.prepare("SELECT polls FROM lessons WHERE id=?").get(LESSON).polls || "null"), null, "noch kein Ergebnis in der Datenbank");
  t.mock.timers.tick(59e3);
  for (let i = 0; i < 20; i++) await tick();
  assert.equal(env.DB.raw.prepare("SELECT polls FROM lessons WHERE id=?").get(LESSON).polls, null, "eine Sekunde vor dem Ende noch offen");
  t.mock.timers.tick(1001);
  let ok = false;
  for (let i = 0; i < 200 && !ok; i++) { await tick(); ok = !!env.DB.raw.prepare("SELECT polls FROM lessons WHERE id=?").get(LESSON).polls; }
  assert.ok(ok, "der neu gestellte Wecker schließt die Umfrage zur vorgesehenen Zeit ab");
  const res = JSON.parse(env.DB.raw.prepare("SELECT polls FROM lessons WHERE id=?").get(LESSON).polls);
  assert.equal(res.list.length, 1); assert.equal(res.list[0].total, 3, "alle drei Stimmen von vor dem Neustart sind im Ergebnis");
  assert.equal(res.list[0].counts.reduce((a, b) => a + b, 0), 3);
  const q = (await (await raum().fetch("https://live/polls")).json()).polls[0];
  assert.equal(q.open, false);
  // es bleibt nur der Wecker, der die Prüfwerte 6 Stunden nach der letzten Stimme löscht (Paket 4.H7)
  assert.equal(Number(ns.db.prepare("SELECT zeit FROM wecker").get().zeit), T + 6 * 3600e3);
  ns.beenden();
});

/* ---------- echte WebSockets über die Laufzeit ---------- */
async function laufzeit(d = neuesVerzeichnis(), opt = {}) {
  const e = erzeugeEinstellungen({ argv: ["--daten", d, "--port", "0", "--oberflaeche", UI], umgebung: { SETTINGS_SECRET: SECRET } });
  // Schema vorab: worker/db.js merkt sich je Prozess, dass es angelegt ist – hier laufen mehrere Laufzeiten mit eigenen Datenbanken nacheinander
  const db = oeffneDatenbank(join(d, "db.sqlite"));
  if (!db.raw.prepare("SELECT 1 FROM sqlite_master WHERE name='lessons'").get()) schema(db);
  db.close();
  const lauf = await starteLaufzeit(e, { log: () => {}, zeitgeber: false, ...opt });
  return { lauf, d, port: lauf.adresse.port };
}
async function ticket(port, role, sub, lid = LESSON) {
  const { e, s } = await signLink(SECRET, ["live", lid, role, sub], 120e3, Date.now());
  return "ws://127.0.0.1:" + port + "/api/live/" + lid + "?r=" + role + "&u=" + encodeURIComponent(sub) + "&e=" + e + "&s=" + encodeURIComponent(s);
}
function oeffne(url) {
  return new Promise((ok, nein) => {
    const w = new WebSocket(url), msgs = [];
    w.on("message", (m) => msgs.push(String(m)));
    w.zu = new Promise((z) => w.on("close", (code, grund) => z({ code, grund: String(grund) })));
    w.on("open", () => ok({ w, msgs, json: () => msgs.filter((x) => x !== "pong").map((x) => JSON.parse(x)), letzte: () => { const j = msgs.filter((x) => x !== "pong"); return j.length ? JSON.parse(j[j.length - 1]) : null; } }));
    w.on("unexpected-response", (rq, res) => { let t = ""; res.on("data", (x) => { t += x; }); res.on("end", () => nein(Object.assign(new Error("status " + res.statusCode), { status: res.statusCode, text: t }))); });
    w.on("error", nein);
  });
}

test("WebSockets von Ende zu Ende: Lehrkraft, Schüler:in und Beamer; Folienwechsel, Timer und Freigabe kommen bei allen an; „ping“ → „pong“ ohne den Raum", async () => {
  const { lauf, port } = await laufzeit();
  try {
    const lk = await oeffne(await ticket(port, "teacher", "t"));
    const sus = await oeffne(await ticket(port, "student", "dev00001"));
    const bm = await oeffne(await ticket(port, "beamer", "0." + FAR));
    assert.ok(await bis(() => lk.msgs.length && sus.msgs.length && bm.msgs.length));
    assert.ok(await bis(() => lk.letzte().students === 1 && lk.letzte().beamers === 1), "die Lehrkraft zählt Schüler:in und Beamer");
    lk.w.send(JSON.stringify(START));
    assert.ok(await bis(() => sus.letzte().active && bm.letzte().active));
    lk.w.send(JSON.stringify({ t: "goto", slide: 2 }));
    assert.ok(await bis(() => sus.letzte().slide === 2 && bm.letzte().slide === 2 && lk.letzte().slide === 2), "Folienwechsel bei allen");
    assert.match(sus.letzte().url, /^\/api\/slide\/0123456789abcdef\/2\?/);
    assert.equal(sus.letzte().fileId, undefined, "Schüler:innen bekommen keine Kennung der Datei");
    assert.ok(bm.letzte().next, "der Beamer bekommt die nächste Folie zum Vorladen");
    lk.w.send(JSON.stringify({ t: "timer", op: "start", min: 5 }));
    assert.ok(await bis(() => [lk, sus, bm].every((x) => x.letzte().timer && x.letzte().timer.total === 300e3)), "Timer bei allen");
    // Freigabe (Nachtrag 44, routeLessonReveal → /reveal)
    const at = Date.now();
    await (await lauf.env.LIVE.get(lauf.env.LIVE.idFromName(LESSON)).fetch("https://live/reveal?at=" + at, { method: "POST" })).text();
    assert.ok(await bis(() => [lk, sus, bm].every((x) => x.letzte().revealAt === at)), "Freigabe bei allen");
    // „ping“ → „pong“, ohne dass der Raum geweckt wird
    lauf.raeume.schlafen();
    assert.equal(lauf.raeume.info().wach, 0);
    sus.w.send("ping");
    assert.ok(await bis(() => sus.msgs.at(-1) === "pong"));
    assert.equal(lauf.raeume.info().wach, 0, "webSocketMessage lief für „ping“ nicht");
    // Schüler:innen steuern nichts
    sus.w.send(JSON.stringify({ t: "goto", slide: 1 }));
    await sleep(50);
    assert.equal(lk.letzte().slide, 2);
    // die Schülerin geht: die Lehrkraft erfährt es
    sus.w.close(1000);
    assert.ok(await bis(() => lk.letzte().students === 0));
    for (const x of [lk, bm]) x.w.close();
  } finally { await lauf.beenden(3000); }
});

test("Schlafen zwischen zwei Nachrichten: danach stimmen Rollen-Marken und Anhänge (Beamer-Ablauf, Sitzung der Lehrkraft)", async () => {
  const { lauf, port } = await laufzeit();
  try {
    const lk = await oeffne(await ticket(port, "teacher", "t"));
    const sus = await oeffne(await ticket(port, "student", "dev00001"));
    const bald = Date.now() + 1500, bmKurz = await oeffne(await ticket(port, "beamer", "0." + bald)), bm = await oeffne(await ticket(port, "beamer", "0." + FAR));
    lk.w.send(JSON.stringify(START));
    assert.ok(await bis(() => sus.letzte().active));
    assert.equal(lauf.raeume.schlafen(), 1, "der Raum wurde entlassen");
    await sleep(Math.max(0, bald - Date.now() + 50));
    lk.w.send(JSON.stringify({ t: "goto", slide: 4 }));   // eine Codefolie: der Raum vermerkt sie mit der Sitzung aus dem Anhang der Lehrkraft (D1)
    assert.ok(await bis(() => sus.letzte().slide === 4 && bm.letzte().slide === 4));
    assert.equal(sus.letzte().fileId, undefined, "die Schülerin bekommt weiter die Schüler:innen-Sicht (Marke)");
    assert.equal(typeof lk.letzte().students, "number", "die Lehrkraft weiter die ihre");
    assert.deepEqual(await bmKurz.w.zu, { code: 4001, grund: "abgelaufen" }, "der Ablauf aus dem Anhang des Beamers gilt nach dem Aufwachen");
    assert.ok(await bis(() => lk.letzte().beamers === 1));
    for (const x of [lk, sus, bm]) x.w.close();
  } finally { await lauf.beenden(3000); }
});

const rohUpgrade = (port, pfad, host = "127.0.0.1") => new Promise((ok) => {
  const s = connect(port, "127.0.0.1", () => s.write("GET " + pfad + " HTTP/1.1\r\nHost: " + host + "\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n"));
  let t = ""; s.on("data", (x) => { t += x.toString("latin1"); }); s.on("close", () => ok(t));
});

test("Upgrade: falsches Ticket → 403, ohne „Upgrade“ → 426; ein WebSocket ohne Upgrade-Anfrage wird abgebrochen", async () => {
  const meldungen = [];
  const { lauf, port } = await laufzeit(undefined, { log: (...a) => meldungen.push(a.join(" ")) });
  try {
    await assert.rejects(oeffne("ws://127.0.0.1:" + port + "/api/live/" + LESSON + "?r=teacher&u=t&e=1&s=x"), (e) => e.status === 403 && /bad_ticket/.test(e.text));
    const r = await fetch((await ticket(port, "teacher", "t")).replace("ws://", "http://"));
    assert.equal(r.status, 426);
    await assert.rejects(oeffne("ws://127.0.0.1:" + port + "/"), (e) => e.status === 200, "kein WebSocket-Pfad: die Antwort des Workers (hier die Seite)");
    // eine große Datei auf eine Upgrade-Anfrage: Status ja, Körper nein (höchstens 64 KiB werden gepuffert)
    const roh = await new Promise((ok) => {
      const s = connect(port, "127.0.0.1", () => s.write("GET /gross.bin HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n"));
      let t = ""; s.on("data", (x) => { t += x.toString("latin1"); }); s.on("close", () => ok(t));
    });
    assert.match(roh, /^HTTP\/1\.1 426 /, "über 64 KiB wird nichts ausgeliefert"); assert.ok(roh.length < 2000);
    // ein Host mit unmöglichem Port: keine Ausnahme, und nichts von der Adresse (samt Ticket) im Protokoll
    const roh2 = await rohUpgrade(port, "/api/live/" + LESSON + "?r=teacher&u=t&e=1&s=GEHEIMESTICKET", "127.0.0.1:99999");
    assert.match(roh2, /^HTTP\/1\.1 (400|403) /);
    assert.ok(!meldungen.some((m) => m.includes("GEHEIMESTICKET")), "das Ticket steht nie im Protokoll");
    assert.equal(lauf.raeume.info().verbindungen, 0);
  } finally { await lauf.beenden(3000); }
});

test("Laufzeit neu gestartet: der Stand der Präsentation ist da; die nächtliche Auftragsliste ruft scheduled (vorgestellte Uhr)", async () => {
  const d = neuesVerzeichnis();
  let { lauf, port } = await laufzeit(d);
  const lk = await oeffne(await ticket(port, "teacher", "t"));
  lk.w.send(JSON.stringify({ ...START, slide: 3 }));
  assert.ok(await bis(() => lk.letzte().active && lk.letzte().slide === 3));
  await lauf.beenden(3000);
  assert.equal((await lk.w.zu).code, 1012, "beim Beenden: Code 1012 (der Browser verbindet sich neu)");
  const nachts = Date.UTC(2026, 11, 14, 1, 45);   // 02:45 deutscher Ortszeit
  ({ lauf, port } = await laufzeit(d, { jetzt: () => nachts }));
  try {
    const st = await (await lauf.env.LIVE.get(lauf.env.LIVE.idFromName(LESSON)).fetch("https://live/state?role=teacher")).json();
    assert.equal(st.active, true); assert.equal(st.slide, 3); assert.equal(st.fileId, FILE);
    assert.deepEqual(await lauf.auftraege.pruefe(), { art: "pruefwerte", ergebnis: "fertig" }, "kurz nach dem Start (Paket 4.H7)");
    assert.deepEqual(await lauf.auftraege.pruefe(), { art: "aufraeumen", ergebnis: "fertig" }, "scheduled lief mit der echten Datenbank");
    assert.deepEqual(await lauf.auftraege.pruefe(), { art: "nachdrucken", ergebnis: "fertig" });
    assert.deepEqual(await lauf.auftraege.pruefe(), { art: "podcasts", ergebnis: "fertig" });
    assert.equal(await lauf.auftraege.pruefe(), null);
  } finally { await lauf.beenden(3000); }
});

test("SIGTERM: der Prozess schließt offene WebSockets mit 1012 und endet mit Code 0", { timeout: 30000 }, async () => {
  const d = neuesVerzeichnis();
  const kind = spawn(process.execPath, [join(ROOT, "server", "start.mjs"), "--daten", d, "--port", "0", "--oberflaeche", UI],
    { cwd: ROOT, env: { ...process.env, SETTINGS_SECRET: SECRET }, stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  kind.stdout.on("data", (x) => { out += x; }); kind.stderr.on("data", (x) => { out += x; });
  const fertig = new Promise((ok) => kind.on("exit", (code) => ok(code)));
  assert.ok(await bis(() => /127\.0\.0\.1:(\d+)/.test(out), 15000), out);
  const port = Number(/127\.0\.0\.1:(\d+)/.exec(out)[1]);
  const lk = await oeffne(await ticket(port, "teacher", "t"));
  lk.w.send(JSON.stringify(START));
  assert.ok(await bis(() => lk.letzte() && lk.letzte().active));
  kind.kill("SIGTERM");
  assert.deepEqual(await lk.w.zu, { code: 1012, grund: "Neustart" });
  assert.equal(await fertig, 0, out);
});
