// Paket 1.H3: Bausteine der Live-Räume in der Node-Laufzeit – Warteschlange je Raum, Raum-Speicher, Wecker, Schlafen, WebSocket-Leitung (ws.mjs,
// mit nachgebildeter Verbindung), Antwort 101 und der nächtliche Zeitgeber. Mit einer kleinen Test-Raumklasse; den echten LiveRoom prüft
// server-raum-live.test.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { erzeugeRaeume, oeffneRaumSpeicher, raumSpeicher, SCHLUESSEL_MAX, WECKER_VERSUCHE, RAUM_VERBINDUNGEN_MAX } from "../../server/laufzeit/raeume.mjs";
import { installiereGlobale, erzeugeWs, WebSocketPair, WebSocketRequestResponsePair, istKunde, ANHANG_MAX, FLUT, SENDEPUFFER_MAX } from "../../server/laufzeit/ws.mjs";
import { erzeugeZeitgeber, merkenIn, laufTag, VERSUCHE, NOCHMAL_MS } from "../../server/laufzeit/zeitgeber.mjs";

installiereGlobale();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tmp = mkdtempSync(join(tmpdir(), "raum-"));
test.after(() => rmSync(tmp, { recursive: true, force: true }));
let nr = 0;
const neueDatei = () => join(tmp, "r" + ++nr + ".sqlite");
const bis = async (fn, ms = 3000) => { const ende = Date.now() + ms; while (Date.now() < ende) { if (await fn()) return true; await sleep(10); } return false; };

/* Test-Raum: zählt Konstruktoren, Ereignisse und Wecker; /plus liest, wartet (wie ein Datenbank-Aufruf) und schreibt */
class TestRaum {
  constructor(ctx, env) {
    this.ctx = ctx; this.env = env; env.gebaut++;
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }
  async fetch(req) {
    const u = new URL(req.url), p = u.pathname;
    this.env.log.push(p + (u.search || ""));
    if (p === "/plus") {
      const n = (await this.ctx.storage.get("n")) || 0;
      await sleep(Math.floor(Math.random() * 4));
      await this.ctx.storage.put("n", n + 1);
      return Response.json({ n: n + 1 });
    }
    if (p === "/n") return Response.json({ n: (await this.ctx.storage.get("n")) || 0 });
    if (p === "/lang") { await sleep(300); return Response.json({ ok: true }); }
    if (p === "/fehler") throw new Error("absichtlich");
    if (p === "/wecker") { await this.ctx.storage.setAlarm(Number(u.searchParams.get("t"))); return Response.json({ ok: true }); }
    if (p === "/ws") {
      const [client, server] = Object.values(new WebSocketPair());
      this.ctx.acceptWebSocket(server, [u.searchParams.get("rolle")]);
      server.serializeAttachment({ rolle: u.searchParams.get("rolle"), nr: Number(u.searchParams.get("nr")) });
      server.send("hallo " + u.searchParams.get("rolle"));
      return new Response(null, { status: 101, webSocket: client });
    }
    return new Response("nicht gefunden", { status: 404 });
  }
  async webSocketMessage(ws, m) {
    this.env.nachrichten.push({ m, tags: this.ctx.getTags(ws), anhang: ws.deserializeAttachment(), gebaut: this.env.gebaut });
    if (m === "wirf") throw new Error("absichtlich");
    for (const s of this.ctx.getWebSockets("lehrkraft")) s.send("von " + this.ctx.getTags(ws)[0] + ": " + m);
  }
  async webSocketClose(ws, code, grund, sauber) { this.env.zu.push({ code, grund, sauber, offen: this.ctx.getWebSockets().length }); try { ws.close(1000, grund); } catch {} }
  async alarm(info) {
    this.env.alarme.push({ at: Date.now(), info });
    if (this.env.alarmWirft && this.env.alarmWirft-- > 0) throw new Error("absichtlich");
    if (this.env.nochEinWecker) { const t = this.env.nochEinWecker; this.env.nochEinWecker = null; await this.ctx.storage.setAlarm(t); }
  }
}
const neuesEnv = () => ({ gebaut: 0, log: [], nachrichten: [], zu: [], alarme: [] });
const raeumeMit = (env, opt = {}) => erzeugeRaeume({ Klasse: TestRaum, env, log: () => {}, schlafNachMs: 60e3, ...opt });
const stub = (ns, name) => ns.get(ns.idFromName(name));
const holen = async (ns, name, pfad) => (await stub(ns, name).fetch("https://live" + pfad)).json();

/* nachgebildete echte Verbindung (wie ein ws-Socket): Nachrichten des „Browsers“ per emit, gesendete in gesendet */
class Echt extends EventEmitter {
  constructor() { super(); this.gesendet = []; this.zu = null; }
  send(d) { if (this.zu) throw new Error("zu"); this.gesendet.push(String(d)); }
  close(code, grund) { if (this.zu) return; this.zu = { code, grund }; setImmediate(() => this.emit("close", code, Buffer.from(grund || ""))); }
  terminate() { if (!this.zu) { this.zu = { code: 1006 }; setImmediate(() => this.emit("close", 1006, Buffer.alloc(0))); } }
  ping() {}
  browser(text) { this.emit("message", Buffer.from(text), false); }
  browserZu(code = 1000, grund = "") { this.zu = { code, grund }; this.emit("close", code, Buffer.from(grund)); }
}
async function verbinde(ns, wsl, name, rolle, nr = 0) {
  const r = await stub(ns, name).fetch("https://live/ws?rolle=" + rolle + "&nr=" + nr, { headers: { Upgrade: "websocket" } });
  assert.equal(r.status, 101);
  assert.ok(istKunde(r.webSocket));
  const echt = new Echt();
  wsl.verbinden(r.webSocket, echt);
  return echt;
}

/* ---------- Antwort 101 und Globale ---------- */
test("Response: Status 101 nur mit WebSocket; instanceof erkennt auch Response.json() und fetch-Antworten", async () => {
  const [client] = Object.values(new WebSocketPair());
  const r = new Response(null, { status: 101, webSocket: client });
  assert.equal(r.status, 101); assert.equal(r.ok, false); assert.equal(r.webSocket, client);
  assert.throws(() => new Response(null, { status: 101 }), RangeError);
  assert.ok(Response.json({ a: 1 }) instanceof Response);
  assert.ok(new Response("x") instanceof Response);
  assert.equal(new Response("x").webSocket, null);
  assert.equal((await new Response("x", { status: 201 }).text()), "x");
  assert.deepEqual(Object.keys(new WebSocketPair()), ["0", "1"], "Object.values(pair) = [Kunde, Raum-Seite]");
  assert.throws(() => new WebSocketRequestResponsePair("ping", 1), TypeError);
});

/* ---------- Warteschlange ---------- */
test("Warteschlange: 50 gleichzeitige Anfragen mit Lesen – Warten – Schreiben zählen genau 50; Reihenfolge wie gestellt", async () => {
  const env = neuesEnv(), ns = raeumeMit(env);
  const antworten = await Promise.all(Array.from({ length: 50 }, (_, i) => stub(ns, "raum-a").fetch("https://live/plus?i=" + i).then((r) => r.json())));
  assert.deepEqual(antworten.map((a) => a.n).sort((a, b) => a - b), Array.from({ length: 50 }, (_, i) => i + 1));
  assert.deepEqual(antworten.map((a) => a.n), Array.from({ length: 50 }, (_, i) => i + 1), "in der Reihenfolge der Aufrufe");
  assert.deepEqual(env.log, Array.from({ length: 50 }, (_, i) => "/plus?i=" + i));
  assert.equal((await holen(ns, "raum-a", "/n")).n, 50);
  assert.equal(env.gebaut, 1, "eine Instanz je Raum");
  ns.beenden();
});

test("Warteschlange: verschiedene Räume blockieren einander nicht; ein Fehler beendet nur sein Ereignis", async () => {
  const env = neuesEnv(), ns = raeumeMit(env);
  let langFertig = false;
  const lang = stub(ns, "raum-a").fetch("https://live/lang").then((r) => { langFertig = true; return r; });
  const kurz = await holen(ns, "raum-b", "/n");
  assert.equal(kurz.n, 0);
  assert.equal(langFertig, false, "Raum B wartet nicht auf Raum A (ohne Zeitmessung – unabhängig von der Last des Rechners)");
  await lang;
  assert.equal(env.gebaut, 2);
  await assert.rejects(stub(ns, "raum-a").fetch("https://live/fehler"), /absichtlich/);
  assert.equal((await holen(ns, "raum-a", "/plus")).n, 1, "die Schlange läuft weiter");
  ns.beenden();
});

test("Namensraum: idFromName stabil (64 Hex, Name bleibt), idFromString nur 64 Hex", () => {
  const ns = raeumeMit(neuesEnv());
  const a = ns.idFromName("0123456789abcdef"), b = ns.idFromName("0123456789abcdef");
  assert.match(String(a), /^[0-9a-f]{64}$/); assert.equal(String(a), String(b)); assert.ok(a.equals(b)); assert.equal(a.name, "0123456789abcdef");
  assert.notEqual(String(ns.idFromName("x")), String(a));
  assert.equal(String(ns.idFromString(String(a).toUpperCase())), String(a));
  assert.throws(() => ns.idFromString("abc"), TypeError);
  assert.throws(() => ns.get("abc"), TypeError);
  ns.beenden();
});

/* ---------- Speicher ---------- */
test("Speicher: Kopie statt Verweis, get/put/delete einzeln und als Liste bzw. Objekt, list mit Präfix", async () => {
  const db = oeffneRaumSpeicher(":memory:"), s = raumSpeicher(db, "a".repeat(64)), anderer = raumSpeicher(db, "b".repeat(64));
  const v = { liste: [1, 2], d: new Date(5), m: new Map([["x", 1]]) };
  await s.put("v", v);
  v.liste.push(3);
  const g = await s.get("v");
  assert.deepEqual(g.liste, [1, 2], "put kopiert"); assert.ok(g.d instanceof Date); assert.ok(g.m instanceof Map);
  g.liste.push(9);
  assert.deepEqual((await s.get("v")).liste, [1, 2], "get liefert eine Kopie");
  assert.equal(await s.get("fehlt"), undefined);
  await s.put({ "pv:a": [1], "pv:b": [2], "cv:a": {}, state: { v: 1 } });
  assert.deepEqual([...(await s.get(["pv:a", "fehlt", "state"])).entries()], [["pv:a", [1]], ["state", { v: 1 }]]);
  assert.deepEqual([...(await s.list({ prefix: "pv:" })).keys()], ["pv:a", "pv:b"]);
  assert.deepEqual([...(await s.list({ prefix: "pv:", reverse: true, limit: 1 })).keys()], ["pv:b"]);
  assert.deepEqual([...(await s.list({ start: "pv:", end: "pv:b" })).keys()], ["pv:a"]);
  assert.deepEqual([...(await s.list()).keys()], ["cv:a", "pv:a", "pv:b", "state", "v"], "geordnet nach Schlüssel");
  assert.equal((await anderer.list()).size, 0, "Räume sind getrennt");
  assert.equal(await s.delete("pv:a"), true); assert.equal(await s.delete("pv:a"), false);
  assert.equal(await s.delete(["pv:b", "cv:a", "fehlt"]), 2);
  assert.deepEqual([...(await s.list()).keys()], ["state", "v"]);
  // Präfix mit Zeichen außerhalb der Grundebene (substr zählt Codepunkte)
  await s.put({ "😀:1": 1, "😀:2": 2, "😁:1": 3 });
  assert.deepEqual([...(await s.list({ prefix: "😀:" })).keys()], ["😀:1", "😀:2"]);
  db.close();
});

test("Speicher: put mit Objekt ist unteilbar; ungültige Schlüssel und Werte werden abgelehnt", async () => {
  const db = oeffneRaumSpeicher(":memory:"), s = raumSpeicher(db, "a".repeat(64));
  await s.put("a", 1);
  await assert.rejects(s.put({ a: 2, b: () => 1 }), /could not be cloned|DataCloneError/i);
  assert.equal(await s.get("a"), 1, "nichts geschrieben");
  assert.equal(await s.get("b"), undefined);
  await assert.rejects(s.put("x".repeat(SCHLUESSEL_MAX + 1), 1), RangeError);
  await assert.rejects(s.put("u", undefined), TypeError);
  await assert.rejects(s.get(5), TypeError);
  db.close();
});

test("Speicher: Werte überstehen einen Neustart (eigene SQLite-Datei)", async () => {
  const datei = neueDatei();
  let env = neuesEnv(), ns = raeumeMit(env, { speicher: datei });
  for (let i = 0; i < 3; i++) await holen(ns, "raum-a", "/plus");
  ns.beenden();
  env = neuesEnv(); ns = raeumeMit(env, { speicher: datei });
  assert.equal((await holen(ns, "raum-a", "/n")).n, 3);
  assert.equal(String(ns.db.prepare("SELECT name FROM raeume").get().name), "raum-a", "der Name des Raums steht dabei (für den Umzug, 1.H7)");
  ns.beenden();
});

/* ---------- Wecker ---------- */
test("Wecker: setAlarm ersetzt den vorigen; er feuert einmal und ist danach gelöscht", async () => {
  const env = neuesEnv(), ns = raeumeMit(env);
  await holen(ns, "raum-a", "/wecker?t=" + (Date.now() + 5000));
  await holen(ns, "raum-a", "/wecker?t=" + (Date.now() + 80));
  assert.equal(ns.db.prepare("SELECT COUNT(*) AS n FROM wecker").get().n, 1, "nur ein Wecker je Raum");
  assert.ok(await bis(() => env.alarme.length === 1));
  await sleep(150);
  assert.equal(env.alarme.length, 1);
  assert.deepEqual(env.alarme[0].info, { retryCount: 0, isRetry: false });
  assert.equal(ns.db.prepare("SELECT COUNT(*) AS n FROM wecker").get().n, 0);
  ns.beenden();
});

test("Wecker: beim Beenden feuert keiner mehr – er bleibt gespeichert und feuert nach dem nächsten Start", async () => {
  const datei = neueDatei(), env = neuesEnv(), ns = raeumeMit(env, { speicher: oeffneRaumSpeicher(datei) });
  await holen(ns, "raum-w", "/wecker?t=" + (Date.now() + 60));
  ns.verbindungenSchliessen();
  await sleep(150);
  assert.equal(env.alarme.length, 0, "kein alarm() während des Abschaltens");
  ns.db.close(); ns.beenden();
  const env2 = neuesEnv(), ns2 = raeumeMit(env2, { speicher: oeffneRaumSpeicher(datei) });
  ns2.starte();
  assert.ok(await bis(() => env2.alarme.length === 1), "nach dem Start feuert der überfällige Wecker");
  ns2.db.close(); ns2.beenden();
});

test("Wecker: nach einem Neustart neu gestellt; ein überfälliger feuert sofort; ein in alarm() gestellter bleibt", async () => {
  const datei = neueDatei();
  let env = neuesEnv(), ns = raeumeMit(env, { speicher: datei });
  await holen(ns, "raum-a", "/wecker?t=" + (Date.now() + 150));
  await holen(ns, "raum-b", "/wecker?t=" + (Date.now() + 60e3));
  ns.beenden();   // „Neustart“ vor dem Wecker
  await sleep(250);
  env = neuesEnv(); env.nochEinWecker = Date.now() + 100;
  ns = raeumeMit(env, { speicher: datei });
  ns.starte();
  assert.ok(await bis(() => env.alarme.length >= 1), "der überfällige Wecker feuert sofort");
  assert.ok(await bis(() => env.alarme.length === 2), "der in alarm() gestellte feuert auch");
  const rest = ns.db.prepare("SELECT raum FROM wecker").all();
  assert.equal(rest.length, 1, "nur noch der Wecker von Raum B (in einer Minute)");
  assert.equal(rest[0].raum, String(ns.idFromName("raum-b")));
  ns.beenden();
});

test("Wecker: scheitert alarm(), neuer Versuch mit Zählung (wie Cloudflare); höchstens " + WECKER_VERSUCHE + " Wiederholungen", { timeout: 20000 }, async () => {
  const env = neuesEnv(); env.alarmWirft = 1;
  const ns = raeumeMit(env);
  await holen(ns, "raum-a", "/wecker?t=" + (Date.now() + 20));
  assert.ok(await bis(() => env.alarme.length === 2, 5000), "zweiter Versuch nach etwa 2 s");
  assert.deepEqual(env.alarme.map((a) => a.info), [{ retryCount: 0, isRetry: false }, { retryCount: 1, isRetry: true }]);
  assert.ok(env.alarme[1].at - env.alarme[0].at >= 1900);
  assert.equal(ns.db.prepare("SELECT COUNT(*) AS n FROM wecker").get().n, 0);
  ns.beenden();
});

/* ---------- WebSockets, automatische Antwort und Schlafen ---------- */
test("WebSocket-Leitung: Nachricht vor dem Handschlag gepuffert, Marken, Nachrichten nacheinander, „ping“ → „pong“ ohne den Raum", async () => {
  const env = neuesEnv(), ns = raeumeMit(env), wsl = erzeugeWs();
  const lk = await verbinde(ns, wsl, "raum-a", "lehrkraft", 1), sus = await verbinde(ns, wsl, "raum-a", "schueler", 2);
  assert.deepEqual(lk.gesendet, ["hallo lehrkraft"], "die erste Nachricht des Raums kam vor dem Handschlag und wartete");
  sus.browser("eins"); sus.browser("zwei"); sus.browser("drei");
  assert.ok(await bis(() => lk.gesendet.length === 4));
  assert.deepEqual(lk.gesendet.slice(1), ["von schueler: eins", "von schueler: zwei", "von schueler: drei"]);
  assert.deepEqual(env.nachrichten[0].tags, ["schueler"]); assert.deepEqual(env.nachrichten[0].anhang, { rolle: "schueler", nr: 2 });
  const n = env.nachrichten.length;
  sus.browser("ping");
  assert.equal(sus.gesendet.at(-1), "pong");
  await sleep(20);
  assert.equal(env.nachrichten.length, n, "webSocketMessage lief für „ping“ nicht");
  sus.browser("wirf");
  sus.browser("weiter");
  assert.ok(await bis(() => lk.gesendet.at(-1) === "von schueler: weiter"), "nach einem Fehler läuft die Schlange weiter");
  wsl.beenden(); ns.beenden();
});

test("Schlafen: der Raum wird entlassen, Verbindungen samt Marken und Anhängen bleiben; „ping“ weckt ihn nicht; danach läuft der Konstruktor neu", async () => {
  const env = neuesEnv(), ns = raeumeMit(env), wsl = erzeugeWs();
  const lk = await verbinde(ns, wsl, "raum-a", "lehrkraft", 1), sus = await verbinde(ns, wsl, "raum-a", "schueler", 2);
  await holen(ns, "raum-a", "/plus");
  assert.equal(env.gebaut, 1);
  assert.equal(ns.schlafen(), 1, "eine Instanz entlassen");
  assert.deepEqual(ns.info(), { raeume: 1, wach: 0, verbindungen: 2 });
  sus.browser("ping");
  assert.equal(sus.gesendet.at(-1), "pong", "die automatische Antwort kommt auch im Schlaf");
  assert.equal(env.gebaut, 1, "ohne den Raum zu wecken");
  sus.browser("nach dem Schlaf");
  assert.ok(await bis(() => lk.gesendet.at(-1) === "von schueler: nach dem Schlaf"));
  assert.equal(env.gebaut, 2, "Konstruktor neu");
  const m = env.nachrichten.at(-1);
  assert.deepEqual(m.tags, ["schueler"]); assert.deepEqual(m.anhang, { rolle: "schueler", nr: 2 }); assert.equal(m.gebaut, 2);
  assert.equal((await holen(ns, "raum-a", "/n")).n, 1, "der Speicher ist da");
  wsl.beenden(); ns.beenden();
});

test("Schlafen von selbst: nach schlafNachMs ohne Arbeit; laufende Arbeit hält den Raum wach", async () => {
  const env = neuesEnv(), ns = raeumeMit(env, { schlafNachMs: 50 }), wsl = erzeugeWs();
  await verbinde(ns, wsl, "raum-a", "schueler");
  const lang = stub(ns, "raum-a").fetch("https://live/lang");
  await sleep(150);
  assert.equal(ns.info().wach, 1, "während /lang läuft, bleibt die Instanz");
  await lang;
  assert.ok(await bis(() => ns.info().wach === 0, 1000));
  assert.equal(ns.info().verbindungen, 1);
  wsl.beenden(); ns.beenden();
});

test("Schließen: der Browser schließt → webSocketClose (Code, Grund) und danach nicht mehr in getWebSockets; schließt der Raum, kein webSocketClose", async () => {
  const env = neuesEnv(), ns = raeumeMit(env), wsl = erzeugeWs();
  const a = await verbinde(ns, wsl, "raum-a", "schueler"), b = await verbinde(ns, wsl, "raum-a", "schueler");
  a.browserZu(4000, "tschüss");
  assert.ok(await bis(() => env.zu.length === 1));
  assert.deepEqual(env.zu[0], { code: 4000, grund: "tschüss", sauber: true, offen: 1 }, "die geschlossene Verbindung zählt schon während webSocketClose nicht mehr (wie die Attrappen der Unit-Tests)");
  assert.equal(ns.info().verbindungen, 1);
  b.terminate();   // Abbruch ohne Schließen
  assert.ok(await bis(() => env.zu.length === 2));
  assert.equal(env.zu[1].code, 1006); assert.equal(env.zu[1].sauber, false);
  assert.equal(ns.info().verbindungen, 0);
  // der Raum schließt selbst
  const c = await verbinde(ns, wsl, "raum-a", "lehrkraft");
  ns.verbindungenSchliessen(1012, "Neustart");
  assert.deepEqual(c.zu, { code: 1012, grund: "Neustart" });
  await sleep(30);
  assert.equal(env.zu.length, 2, "kein webSocketClose für vom Server geschlossene Verbindungen");
  assert.equal(ns.info().verbindungen, 0);
  const r = await stub(ns, "raum-a").fetch("https://live/ws?rolle=x", { headers: { Upgrade: "websocket" } });
  assert.equal(r.status, 503, "beim Beenden keine neuen Verbindungen");
  wsl.beenden(); ns.beenden();
});

test("Anhang: Kopie, höchstens " + ANHANG_MAX + " Bytes; Schließcodes wie workerd (1000–4999 außer 1004/1005/1006/1015)", () => {
  const [, server] = Object.values(new WebSocketPair());
  assert.equal(server.deserializeAttachment(), null);
  const a = { lid: "0123456789abcdef" };
  server.serializeAttachment(a); a.lid = "x";
  assert.deepEqual(server.deserializeAttachment(), { lid: "0123456789abcdef" });
  assert.throws(() => server.serializeAttachment("x".repeat(ANHANG_MAX)), RangeError);
  assert.throws(() => server.close(1005), TypeError);
  for (const c of [999, 1004, 1006, 1015, 5000, 1.5]) assert.throws(() => server.close(c), TypeError);
  server.close(4001, "abgelaufen");
  assert.throws(() => server.send("x"), TypeError);
  const [, s2] = Object.values(new WebSocketPair());
  s2.close(1011, "Fehler");   // so schließt live.js nach webSocketError
});

test("Grenzen: Nachrichtenflut und ein Gerät, das nicht mehr liest, werden getrennt; höchstens " + RAUM_VERBINDUNGEN_MAX + " Verbindungen je Raum", async () => {
  const env = neuesEnv(), ns = raeumeMit(env), wsl = erzeugeWs();
  const lk = await verbinde(ns, wsl, "raum-g", "lehrkraft", 1), sus = await verbinde(ns, wsl, "raum-g", "schueler", 2);
  for (let i = 0; i <= FLUT.max; i++) sus.browser("ping");
  assert.equal(sus.zu && sus.zu.code, 1006, "mehr als " + FLUT.max + " Nachrichten in " + FLUT.fensterMs / 1000 + " s → getrennt");
  assert.ok(await bis(() => env.zu.some((z) => z.code === 1006)), "der Raum erfährt es als Abbruch");
  lk.bufferedAmount = SENDEPUFFER_MAX + 1;
  sus.zu = null;   // (nur damit verbinde unten nichts merkt)
  const s3 = await verbinde(ns, wsl, "raum-g", "schueler", 3);
  s3.browser("an alle");
  assert.ok(await bis(() => lk.zu && lk.zu.code === 1006), "die Lehrkraft-Seite liest nicht mehr → getrennt statt endlos puffern");
  // Obergrenze je Raum (Verbindungen ohne Handschlag zählen mit)
  const ns2 = raeumeMit(neuesEnv());
  for (let i = 0; i < RAUM_VERBINDUNGEN_MAX; i++) assert.equal((await stub(ns2, "voll").fetch("https://live/ws?rolle=x", { headers: { Upgrade: "websocket" } })).status, 101);
  assert.equal((await stub(ns2, "voll").fetch("https://live/ws?rolle=x", { headers: { Upgrade: "websocket" } })).status, 503);
  assert.equal((await stub(ns2, "anderer").fetch("https://live/ws?rolle=x", { headers: { Upgrade: "websocket" } })).status, 101, "andere Räume nicht betroffen");
  wsl.beenden(); ns.beenden(); ns2.beenden();
});

/* ---------- Zeitgeber ---------- */
test("Zeitgeber: einmal je Nacht ab 02:30 Ortszeit; ein Fehler wird protokolliert, später erneut versucht, der Prozess läuft weiter", async () => {
  // deutsche Ortszeit, gleich in welcher Zeitzone der Testprozess läuft: im Dezember UTC+1, im Juli UTC+2
  const lokal = (t, h, m) => Date.UTC(2026, 11, t, h - 1, m);
  assert.equal(laufTag(lokal(14, 2, 29)), null); assert.equal(laufTag(lokal(14, 2, 30)), "2026-12-14"); assert.equal(laufTag(lokal(14, 4, 59)), "2026-12-14");
  assert.equal(laufTag(lokal(14, 5, 0)), null); assert.equal(laufTag(lokal(14, 14, 0)), null);
  assert.equal(laufTag(Date.UTC(2026, 11, 14, 2, 30)), "2026-12-14", "02:30 UTC = 03:30 Ortszeit");
  assert.equal(laufTag(Date.UTC(2026, 11, 14, 4, 30)), null, "04:30 UTC = 05:30 Ortszeit – nicht mehr im Fenster");
  assert.equal(laufTag(Date.UTC(2026, 6, 14, 0, 45)), "2026-07-14", "Sommerzeit: 00:45 UTC = 02:45 Ortszeit");
  assert.equal(laufTag(Date.UTC(2026, 6, 14, 4, 40)), null, "Sommerzeit: 04:40 UTC = 06:40 Ortszeit – kurz vor dem Unterricht nie");
  assert.equal(laufTag(Date.UTC(2026, 6, 14, 0, 45), "UTC"), null, "eine andere Zone verschiebt das Fenster");
  const db = oeffneRaumSpeicher(":memory:");
  let uhr = lokal(14, 1, 0), wirft = 0;
  const laeufe = [], meldungen = [];
  const worker = { async scheduled(controller, env) { laeufe.push({ t: controller.scheduledTime, env }); if (wirft-- > 0) throw new Error("D1 nicht erreichbar"); } };
  const env = { DB: "db" };
  const zg = erzeugeZeitgeber({ worker, env, merken: merkenIn(db), log: (...a) => meldungen.push(a.join(" ")), jetzt: () => uhr, starten: false });
  assert.equal(await zg.pruefe(), "nichts");
  uhr = lokal(14, 2, 31);
  assert.equal(await zg.pruefe(), "lief");
  assert.equal(laeufe.length, 1); assert.equal(laeufe[0].env, env); assert.equal(laeufe[0].t, uhr);
  uhr = lokal(14, 3, 40);
  assert.equal(await zg.pruefe(), "nichts", "nur einmal je Nacht");
  // nächste Nacht: zweimal scheitert es, der dritte Versuch gelingt
  wirft = 2;
  uhr = lokal(15, 2, 45);
  assert.equal(await zg.pruefe(), "fehler");
  assert.match(meldungen[0], /scheduled\) gescheitert \(Versuch 1 von 3\): D1 nicht erreichbar/);
  uhr += NOCHMAL_MS - 60e3;
  assert.equal(await zg.pruefe(), "nichts", "frühestens nach 30 Minuten erneut");
  uhr += 60e3;
  assert.equal(await zg.pruefe(), "fehler");
  uhr += NOCHMAL_MS;
  assert.equal(await zg.pruefe(), "lief");
  assert.equal(laeufe.length, 4);
  // ein neuer Prozess (Neustart im Fenster) wiederholt den Lauf nicht
  const zg2 = erzeugeZeitgeber({ worker, env, merken: merkenIn(db), log: () => {}, jetzt: () => uhr + 60e3, starten: false });
  assert.equal(await zg2.pruefe(), "nichts");
  // drei Fehlschläge: für diese Nacht Schluss
  wirft = 5; uhr = lokal(16, 2, 30);
  for (let i = 0; i < VERSUCHE; i++) { assert.equal(await zg.pruefe(), "fehler"); uhr += NOCHMAL_MS; }
  assert.equal(await zg.pruefe(), "nichts");
  assert.equal(await zg.beenden(), true);
  db.close();
});

test("Zeitgeber: ein Fehler beim Merken (Speicher zu) bricht den Takt nicht ab", async () => {
  const meldungen = [];
  const zg = erzeugeZeitgeber({ worker: { scheduled: async () => {} }, env: {}, merken: { lesen() { throw new Error("Speicher zu"); }, schreiben() {} },
    log: (...a) => meldungen.push(a.join(" ")), jetzt: () => Date.UTC(2026, 11, 14, 2, 0), taktMs: 10 });
  assert.ok(await bis(() => meldungen.length >= 2, 1000), "der Takt läuft weiter und meldet");
  assert.match(meldungen[0], /Zeitgeber: Speicher zu/);
  await zg.beenden();
});
