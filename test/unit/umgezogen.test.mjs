// Paket 2.H1 – Stufe „eingefroren“ des Altsystems (worker/umgezogen.js): jede Route antwortet 503 „umgezogen“, ohne Datenbank, Dateien oder Live-Raum
// zu berühren; der Export bleibt; /mcp nennt die neue Adresse, nie den Schlüssel; Live-Räume und Aufräumen schreiben nicht mehr – auch nicht über einen
// Wecker, der erst nach dem Einfrieren fällig wird. Frei erfundene Werte.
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
const echteUhr = Date.now;
let UHR = 1_800_000_000_000;
Date.now = () => UHR;
test.after(() => { Date.now = echteUhr; });

const UG = await import("../../worker/umgezogen.js");
const P = await import("../../public/polls.js");
const { LiveRoom } = await import("../../worker/live.js");
const { fakeCtx } = await import("./fake-d1.mjs");
const worker = (await import("../../worker/index.js")).default;
const quelle = (f) => readFileSync(new URL("../../" + f, import.meta.url), "utf8");

const HOST = "https://unterricks.test", PAGES = "https://unterricks.janrickmer.de", EIN = { UMZUG_EINGEFROREN: "ja", PAGES_ORIGINS: PAGES };

/* Alle Routen aus dem Quelltext (exportiert werden darf die Liste nicht: Der Einstieg eines Workers exportiert nur Handler und Klassen) */
function routen() {
  const s = quelle("worker/index.js"), a = s.indexOf("const ROUTES = ["), e = s.indexOf("].map((", a);
  const block = s.slice(a, e), out = [];
  for (const m of block.matchAll(/^\s*\["([A-Z*]+)",\s*((?:"[^"]*"|\s*\+\s*|ID|GSID|KLID|YEAR)+),/gm)) {
    const muster = m[2].match(/"[^"]*"|GSID|KLID|ID|YEAR/g).map((x) => ({ ID: "([a-f0-9]{16})", GSID: "(gs[a-f0-9]{8})", KLID: "(g[sy][a-f0-9]{8})", YEAR: "(\\d{4}-\\d{2})" }[x] ?? JSON.parse(x))).join("");
    // ein Beispielpfad, den das Muster der Route wirklich trifft
    const pfad = muster.replace(/\(([^()]*)\)/g, (_, g) => ["0123456789abcdef", "gs01234567", "2026-27", "01234567", "1", "8a", "stand", g.split("|")[0]].find((x) => new RegExp("^(?:" + g + ")$").test(x)));
    assert.ok(new RegExp("^" + muster + "$").test(pfad), "Beispielpfad passt: " + muster);
    out.push({ methode: m[1], pfad });
  }
  assert.equal(out.length, (block.match(/^\s*\["/gm) || []).length, "jede Zeile der Liste ist gelesen");
  return out;
}
/* Umgebung, in der jeder Zugriff auf Datenbank, Dateien, Räume, KI, Drucker oder die Seite auffällt */
function verboten(extra = {}) {
  const zugriffe = [], zu = (n) => new Proxy({}, { get: (_, p) => (...a) => { zugriffe.push(n + "." + String(p)); throw new Error("Zugriff auf " + n); } });
  return { zugriffe, env: { DB: zu("DB"), FILES: zu("FILES"), LIVE: zu("LIVE"), AI: zu("AI"), BROWSER: zu("BROWSER"), ASSETS: zu("ASSETS"), SETTINGS_SECRET: "nur-test", ...EIN, ...extra } };
}
const ruf = (env, pfad, init = {}) => worker.fetch(new Request(HOST + pfad, init), env, { waitUntil() { throw new Error("waitUntil"); } });

test("Schalter: nur der genaue Wert „ja“; auf umbau setzt wrangler.jsonc ihn nicht (nur im Altsystem)", () => {
  assert.equal(UG.eingefroren({ UMZUG_EINGEFROREN: "ja" }), true);
  for (const v of [undefined, "", "nein", "JA", true, 1]) assert.equal(UG.eingefroren({ UMZUG_EINGEFROREN: v }), false);
  assert.equal(UG.eingefroren(undefined), false);
  assert.doesNotMatch(quelle("wrangler.jsonc"), /"UMZUG_EINGEFROREN"/);
});

test("Eingefroren: jede Route der Liste antwortet 503 „umgezogen“, ohne irgendetwas zu berühren – mit jeder Methode, auch Lesen", async () => {
  const alle = routen().filter((r) => !r.pfad.startsWith("/api/umzug/"));
  assert.ok(alle.length > 150, "Liste gelesen (" + alle.length + ")");
  assert.ok(alle.filter((r) => r.methode !== "GET").length > 100);
  const { env, zugriffe } = verboten();
  for (const { methode, pfad } of [...alle, { methode: "POST", pfad: "/api" }, { methode: "POST", pfad: "/api/umzug" }, { methode: "POST", pfad: "/api/gibt-es-nicht" }, { methode: "DELETE", pfad: "/api/teacher/lessons/" }]) {
    const res = await ruf(env, pfad, { method: methode, ...(methode === "GET" || methode === "HEAD" ? {} : { body: "{}" }) });
    assert.equal(res.status, 503, methode + " " + pfad);
    if (methode === "HEAD") continue;
    assert.deepEqual(await res.json(), { ok: false, error: UG.UMGEZOGEN_TEXT, code: "umgezogen", adresse: "https://unterricks.de" }, methode + " " + pfad);
  }
  assert.deepEqual(zugriffe, []);
  assert.ok(UG.UMGEZOGEN_TEXT.includes("https://unterricks.de"));
});

test("Eingefroren: eine offene Seite auf GitHub Pages kann die Meldung lesen (CORS); eine fremde Herkunft nicht", async () => {
  const { env } = verboten();
  const vor = await ruf(env, "/api/teacher/lessons", { method: "OPTIONS", headers: { Origin: PAGES } });
  assert.equal(vor.status, 204);
  assert.equal((await ruf(env, "/api/teacher/lessons", { method: "POST", headers: { Origin: PAGES } })).headers.get("Access-Control-Allow-Origin"), PAGES);
  const fremd = await ruf(env, "/api/teacher/lessons", { method: "POST", headers: { Origin: "https://fremd.example" } });
  assert.equal(fremd.headers.get("Access-Control-Allow-Origin"), null);
  assert.equal(fremd.headers.get("Cache-Control"), "no-store");
});

test("Eingefroren: /mcp und /mcp/<Schlüssel> nennen die neue Adresse, nie den Schlüssel – auch nicht im Protokoll", async () => {
  const { env, zugriffe } = verboten(), schluessel = "erfundenerKonnektorSchluessel0123456789", protokoll = [];
  const alt = { log: console.log, error: console.error, warn: console.warn };
  for (const k of Object.keys(alt)) console[k] = (...a) => protokoll.push(a.join(" "));
  try {
    for (const pfad of ["/mcp", "/mcp/", "/mcp/" + schluessel, "/mcp/" + schluessel + "/", "/mcp/" + schluessel + "%E0%A4%A"]) for (const method of ["POST", "GET", "DELETE"]) {
      const res = await ruf(env, pfad, { method, headers: { Authorization: "Bearer " + schluessel }, ...(method === "POST" ? { body: JSON.stringify({ jsonrpc: "2.0", id: schluessel, method: "initialize" }) } : {}) });
      const text = await res.text();
      assert.equal(res.status, 503, method + " " + pfad);
      assert.ok(text.includes("https://unterricks.de"));
      assert.equal(JSON.parse(text).error.code, -32001);
      assert.ok(!(text + JSON.stringify([...res.headers])).includes(schluessel), "nennt den Schlüssel nicht");
    }
  } finally { Object.assign(console, alt); }
  assert.deepEqual(protokoll, []);
  assert.deepEqual(zugriffe, []);
});

test("Eingefroren: Der Export läuft weiter über denselben Weg (unsigniert: 404 wie eine unbekannte Route), die Seite selbst wird ausgeliefert", async () => {
  const { env, zugriffe } = verboten();
  const res = await ruf(env, "/api/umzug/stand");
  assert.equal(res.status, 404); assert.equal((await res.json()).code, "not_found");
  assert.deepEqual(zugriffe, []);
  const seite = await ruf({ ...env, ASSETS: { fetch: async () => new Response("<!doctype html>", { headers: { "content-type": "text/html" } }) } }, "/");
  assert.equal(seite.status, 200);
});

test("Eingefroren: das Aufräumen (scheduled) ändert nichts; ohne den Schalter läuft es wie bisher", async () => {
  const { env, zugriffe } = verboten();
  await worker.scheduled({}, env);
  assert.deepEqual(zugriffe, []);
  const { env: frei, zugriffe: z2 } = verboten({ UMZUG_EINGEFROREN: undefined });
  await assert.rejects(worker.scheduled({}, frei));
  assert.ok(z2.length > 0);
});

/* ---------- Live-Raum ---------- */
const FILE = "0123456789abcdef", LESSON = "aaaaaaaaaaaaaaaa", K = P.pollKey(FILE, 2);
function raumCtx() {
  const data = new Map(), socks = [], alarms = [], schreib = { n: 0 };
  return { socks, data, alarms, schreib,
    storage: { get: async (k) => (data.has(k) ? structuredClone(data.get(k)) : undefined),
      put: async (k, v) => { schreib.n++; if (k && typeof k === "object") for (const [a, b] of Object.entries(k)) data.set(a, structuredClone(b)); else data.set(k, structuredClone(v)); },
      delete: async (k) => { schreib.n++; for (const x of Array.isArray(k) ? k : [k]) data.delete(x); }, setAlarm: async (at) => { alarms.push(at); }, getAlarm: async () => alarms.at(-1) ?? null,
      list: async ({ startAfter, limit = Infinity } = {}) => new Map([...data.keys()].filter((k) => startAfter === undefined || k > startAfter).sort().slice(0, limit).map((k) => [k, structuredClone(data.get(k))])) },
    acceptWebSocket(ws, tags) { socks.push({ ws, tags }); },
    getWebSockets(tag) { return socks.filter((s) => !tag || s.tags.includes(tag)).map((s) => s.ws); },
    getTags(ws) { return socks.find((x) => x.ws === ws)?.tags || []; },
    setWebSocketAutoResponse() {} };
}
/* Raum mit laufender Umfrage: Lehrkraft verbunden, eine Stimme abgegeben, Wecker gestellt */
async function raumMitUmfrage() {
  UHR = 1_800_000_000_000;
  const c = fakeCtx({ SETTINGS_SECRET: "nur-test-geheimnis" }), db = c.env.DB.raw;
  db.prepare("INSERT INTO lessons(id, subject, klass, title, duration_min, lesson_date, start_time, code, student_ai, created_at, updated_at) VALUES(?, 'powi', 'Q2-GK', 'Erfunden', 90, '2026-12-28', '08:00', 'K7QM4X', 0, 1, 1)").run(LESSON);
  const raum = new LiveRoom(raumCtx(), c.env);
  assert.equal((await raum.fetch(new Request("https://live/ws?role=teacher&lid=" + LESSON, { headers: { Upgrade: "websocket" } }))).status, 101);
  const t = raum.ctx.socks[0].ws;
  await raum.webSocketMessage(t, JSON.stringify({ t: "start", fileId: FILE, name: "Erfunden.pdf", pages: 3, slide: 1, codeSlides: [], pollSlides: [{ n: 2, q: "Frage?", options: ["Ja", "Nein"] }] }));
  await raum.webSocketMessage(t, JSON.stringify({ t: "goto", slide: 2 }));
  const stimme = () => raum.fetch(new Request("https://live/poll-vote?lid=" + LESSON, { method: "POST", body: JSON.stringify({ k: K, choice: 0, voter: "pruefwert-geraet-eins-xxxxxxxx" }) }));
  assert.deepEqual(await (await stimme()).json(), { ok: true });
  assert.equal(raum.ctx.alarms.at(-1), UHR + P.POLL_RESULT_MS);
  const bild = () => ({ speicher: structuredClone([...raum.ctx.data]), schreib: raum.ctx.schreib.n, sitzung: { ...db.prepare("SELECT * FROM lessons WHERE id=?").get(LESSON) }, aenderungen: Number(db.prepare("SELECT total_changes() AS n").get().n) });
  return { c, raum, t, stimme, bild };
}

test("Eingefroren: Eine Umfrage, deren Ende erst nach dem Einfrieren fällig wird, ändert nichts – der Wecker wird nur weitergestellt; nach einem Rückweg schließt sie ab", async () => {
  const { c, raum, bild } = await raumMitUmfrage(), vorher = bild();
  c.env.UMZUG_EINGEFROREN = "ja";
  UHR += P.POLL_RESULT_MS + 1000;
  for (let i = 0; i < 3; i++) { await raum.alarm(); UHR += UG.WECKER_SPAETER_MS; }
  assert.deepEqual(bild(), vorher, "Speicher des Raums und Datenbank unverändert");
  assert.equal(raum.ctx.alarms.at(-1), UHR, "der Wecker bleibt gestellt");
  const seite = await (await raum.fetch(new Request("https://live/umzug-speicher"))).json();
  assert.equal(seite.wecker, UHR, "der Export nennt ihn: Der neue Server schließt die Umfrage damit selbst ab");
  assert.deepEqual(bild(), vorher);
  // Rückweg: Stufe zurückgenommen – der nächste Wecker speichert das Ergebnis
  delete c.env.UMZUG_EINGEFROREN;
  await raum.alarm();
  assert.equal(raum.ctx.data.get("polls")[K].saved, true);
  assert.ok(JSON.parse(bild().sitzung.polls || "null"), "Ergebnis steht in der Sitzung");
});

test("Eingefroren: offene Verbindungen und Anfragen an den Raum ändern nichts; nur der Export liest", async () => {
  const { c, raum, t, stimme, bild } = await raumMitUmfrage(), vorher = bild(), wecker = raum.ctx.alarms.length;
  c.env.UMZUG_EINGEFROREN = "ja";
  await raum.webSocketMessage(t, "ping");
  assert.equal(t.closed, null);
  await raum.webSocketMessage(t, JSON.stringify({ t: "goto", slide: 3 }));
  assert.deepEqual(t.closed, { code: 1001, reason: "umgezogen" });
  await raum.webSocketMessage(t, JSON.stringify({ t: "stop" }));
  assert.equal((await stimme()).status, 503);
  for (const [pfad, method] of [["/ws?role=teacher", "GET"], ["/state?role=teacher", "GET"], ["/reset", "POST"], ["/beamer-reset", "POST"], ["/reveal?at=1900000000000", "POST"], ["/tafel?file=" + FILE, "POST"]])
    assert.equal((await raum.fetch(new Request("https://live" + pfad, { method, headers: { Upgrade: "websocket" } }))).status, 503, pfad);
  await raum.webSocketClose(t, 1001, "");
  await raum.webSocketError(t);
  assert.deepEqual(bild(), vorher);
  assert.equal(raum.ctx.alarms.length, wecker);
  assert.equal((await raum.fetch(new Request("https://live/umzug-speicher"))).status, 200);
});
