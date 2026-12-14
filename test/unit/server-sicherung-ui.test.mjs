// Abschnitt „Sicherung“ (Paket 1.H6, Auftrag 10): Routen des Workers (worker/sicherung.js) mit einer Attrappe von env.SICHERUNG und die Oberfläche
// (public/sicherung.js) im Schein-DOM. Ohne env.SICHERUNG gibt es die Routen nicht (404 wie eine unbekannte Route); nur die Lehrkraft; der Schlüssel erst nach
// dem richtigen Passwort; Download-Tickets einmalig, kurzlebig und an die Art gebunden; der Datenstrom wird durchgereicht, nie gepuffert; ein abgebrochener
// Download zählt nicht. Frei erfundene Daten.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
const { installDom, stubs } = await import("./fake-dom.mjs");
register(stubs);
const D = installDom({ hash: "#/lk/einstellungen" });
const { fakeCtx } = await import("./fake-d1.mjs");
const { sha256Hex, b64u } = await import("../../worker/lib.js");
const worker = (await import("../../worker/index.js")).default;
const SI = await import("../../worker/sicherung.js");
const UI = await import("../../public/sicherung.js");
const { ApiError } = await import("../../public/ui.js");

const TOKEN = "lehrkraft-token-sicherung";
const KEY = new Uint8Array(32).fill(7), AUTH = b64u(KEY), WRONG = b64u(new Uint8Array(32).fill(8));
const BLOCK = 64 * 1024;
const fehler = (code) => Object.assign(new Error("intern: /var/lib/geheim"), { code });

/* Attrappe von env.SICHERUNG (die echte baut server/sicherung/instanz.mjs): zählt, wie oft der Strom gelesen wurde, und erst ein vollständig gelesener
   Strom zählt als heruntergeladen */
function attrappe({ instanz = "live", key = false, bloecke = 200 } = {}) {
  const st = { key, letzterDownload: null, laeuft: false, gezogen: 0, abgebrochen: 0, erzeugt: 0 };
  return { st, instanz,
    async zustand() {
      return { instanz, uebung: instanz === "test", schluessel: st.key ? { vorhanden: true, erstellt: 1765700000000, fingerabdruck: "K7Q4-M2XA-91BF" } : { vorhanden: false, erstellt: null, fingerabdruck: null },
        letzteSicherung: { zeit: 1765678000000, ok: true }, letzterDownload: st.letzterDownload, plattenProzent: 42, zurueckgerollt: false,
        wiederherstellungUrl: "https://system.unterricks.de/wiederherstellung/", datenverzeichnis: "/srv/unterricks/live", privat: "NIE-HERAUSGEBEN" };
    },
    async schluesselErzeugen() { st.erzeugt++; st.key = true; return { schluessel: "PRIVAT-SCHLUESSEL-" + st.erzeugt, fingerabdruck: "K7Q4-M2XA-91BF" }; },
    async download({ art }) {
      if (!st.key) throw fehler("kein_schluessel");
      if (art === "neues" && !st.letzterDownload) throw fehler("kein_download");
      if (st.laeuft) throw fehler("laeuft");
      st.laeuft = true;
      let i = 0;
      const strom = new ReadableStream({
        pull(ctrl) {
          st.gezogen++;
          if (i < bloecke) ctrl.enqueue(new Uint8Array(BLOCK).fill(i++ % 251));
          else { ctrl.close(); st.laeuft = false; st.letzterDownload = { zeit: Date.now(), art }; }
        },
        cancel() { st.abgebrochen++; st.laeuft = false; },
      }, { highWaterMark: 0 });
      return { dateiname: "unterricks-sicherung-" + art + ".bin", strom };
    } };
}

async function env(S) {
  const c = fakeCtx(S ? { SICHERUNG: S } : {});
  const now = Date.now();
  await c.db.prepare("INSERT INTO teacher_tokens(token_hash, device_hash, created_at, expires_at, last_used) VALUES(?1, 'd', ?2, ?3, ?2)").bind(await sha256Hex(TOKEN), now, now + 30 * 86400e3).run();
  await c.db.prepare("INSERT INTO teacher(id, username, salt, iterations, auth_hash, created_at, updated_at) VALUES(1, 'lk', 's', 1, ?1, 1, 1)").bind(await sha256Hex(KEY)).run();
  return c.env;
}
const req = (e, method, path, { body, token = TOKEN } = {}) => worker.fetch(new Request("https://unterricks.test" + path, { method,
  headers: { ...(token ? { Authorization: "Bearer " + token } : {}), ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
  body: body === undefined ? undefined : JSON.stringify(body) }), e, { waitUntil: () => {} });
const jsonOf = async (r) => ({ status: r.status, data: await r.json() });
const ticket = async (e, art) => jsonOf(await req(e, "POST", "/api/teacher/sicherung/ticket", { body: { art } }));
const holen = (e, url) => req(e, "GET", url, { token: null });   // Navigation: ohne Anmeldung
async function lies(res) { let n = 0; const r = res.body.getReader(); for (;;) { const { done, value } = await r.read(); if (done) return n; n += value.byteLength; } }

test("ohne env.SICHERUNG antworten alle Routen wie eine unbekannte Route (404) – Cloudflare, wrangler, gewöhnliche Tests", async () => {
  const e = await env(null);
  const unbekannt = await jsonOf(await req(e, "GET", "/api/teacher/gibt-es-nicht"));
  for (const [m, p, body] of [["GET", "/api/teacher/sicherung"], ["POST", "/api/teacher/sicherung/schluessel", { authKey: AUTH }], ["POST", "/api/teacher/sicherung/ticket", { art: "ganz" }],
    ["GET", "/api/sicherung/download?t=" + "a".repeat(43) + "&art=ganz"]]) {
    const r = await jsonOf(await req(e, m, p, { body }));
    assert.deepEqual(r, unbekannt, m + " " + p);
    assert.equal(r.status, 404);
  }
});

test("nur die Lehrkraft: ohne Anmeldung 401; der Zustand trägt nur die Felder der festen Liste", async () => {
  const S = attrappe(), e = await env(S);
  for (const [m, p, body] of [["GET", "/api/teacher/sicherung"], ["POST", "/api/teacher/sicherung/schluessel", { authKey: AUTH }], ["POST", "/api/teacher/sicherung/ticket", { art: "ganz" }]]) {
    assert.equal((await req(e, m, p, { body, token: null })).status, 401, m + " " + p);
    assert.equal((await req(e, m, p, { body, token: "falsches-token" })).status, 401, m + " " + p + " (falsches Token)");
  }
  assert.equal(S.st.erzeugt, 0);
  const r = await jsonOf(await req(e, "GET", "/api/teacher/sicherung"));
  assert.equal(r.status, 200);
  assert.deepEqual(Object.keys(r.data).sort(), ["instanz", "letzteSicherung", "letzterDownload", "ok", "plattenProzent", "schluessel", "uebung", "wiederherstellungUrl", "zurueckgerollt"]);
  assert.equal(JSON.stringify(r.data).includes("NIE-HERAUSGEBEN") || JSON.stringify(r.data).includes("/srv/"), false);
  assert.deepEqual(r.data.schluessel, { vorhanden: false, erstellt: null, fingerabdruck: null });
  // unsaubere Werte der Laufzeit werden nicht durchgereicht
  assert.deepEqual(SI.zustandAus({ instanz: "x", wiederherstellungUrl: "javascript:alert(1)", plattenProzent: "90", letzteSicherung: { zeit: "gestern", ok: true } }),
    { instanz: "live", uebung: false, schluessel: { vorhanden: false, erstellt: null, fingerabdruck: null }, letzteSicherung: null, letzterDownload: null, plattenProzent: null, zurueckgerollt: false, wiederherstellungUrl: "" });
  assert.equal(SI.zustandAus({}, "test").instanz, "test");
  assert.equal(SI.zustandAus({}, "test").uebung, true);
});

test("Wiederherstellungsschlüssel nur nach dem richtigen Passwort; Antwort nie zwischengespeichert; Fehler der Laufzeit ohne ihren Text", async () => {
  const S = attrappe(), e = await env(S);
  let r = await jsonOf(await req(e, "POST", "/api/teacher/sicherung/schluessel", { body: { authKey: WRONG } }));
  assert.equal(r.status, 403); assert.equal(r.data.code, "wrong_credentials"); assert.equal(S.st.erzeugt, 0);
  r = await jsonOf(await req(e, "POST", "/api/teacher/sicherung/schluessel", { body: {} }));
  assert.equal(r.status, 429, "zweiter Fehlversuch sperrt das Gerät wie bei der Anmeldung"); assert.equal(S.st.erzeugt, 0);
  const e2 = await env(S);   // neues Gerät (frische Datenbank)
  const res = await req(e2, "POST", "/api/teacher/sicherung/schluessel", { body: { authKey: AUTH } });
  assert.equal(res.status, 200); assert.equal(res.headers.get("cache-control"), "no-store");
  r = await res.json();
  assert.deepEqual([r.schluessel, r.fingerabdruck, S.st.erzeugt], ["PRIVAT-SCHLUESSEL-1", "K7Q4-M2XA-91BF", 1]);
  assert.equal((await jsonOf(await req(e2, "GET", "/api/teacher/sicherung"))).data.schluessel.vorhanden, true);
  // ein unbekannter Fehler der Laufzeit: 503 ohne ihren Text (Pfade)
  const kaputt = { instanz: "live", zustand: async () => { throw new Error("EACCES /srv/unterricks/live/db.sqlite"); } };
  const e3 = await env(kaputt);
  r = await jsonOf(await req(e3, "GET", "/api/teacher/sicherung"));
  assert.equal(r.status, 503); assert.equal(r.data.code, "sicherung_fehler"); assert.equal(JSON.stringify(r.data).includes("/srv/"), false);
});

test("Ticket: ohne Schlüssel 409, „nur Neues“ erst nach einem Download 409; einmal gültig, nur 60 Sekunden, nur für seine Art", async () => {
  SI._ticketsLeeren();
  const S = attrappe({ bloecke: 3 }), e = await env(S);
  let r = await ticket(e, "ganz");
  assert.deepEqual([r.status, r.data.code], [409, "kein_schluessel"]); assert.match(r.data.error, /Wiederherstellungsschlüssel/);
  assert.equal((await ticket(e, "alles")).status, 400);
  S.st.key = true;
  r = await ticket(e, "neues");
  assert.deepEqual([r.status, r.data.code], [409, "kein_download"]);
  r = await ticket(e, "ganz");
  assert.equal(r.status, 200); assert.match(r.data.url, /^\/api\/sicherung\/download\?t=[A-Za-z0-9_-]{43}&art=ganz$/);
  assert.ok(r.data.gueltigBis > Date.now() && r.data.gueltigBis <= Date.now() + SI.TICKET_MS);
  // falsche Art: abgelehnt – und das Ticket ist danach verbraucht
  const t = new URL(r.data.url, "https://x").searchParams.get("t");
  let d = await jsonOf(await holen(e, "/api/sicherung/download?t=" + t + "&art=neues"));
  assert.deepEqual([d.status, d.data.code], [403, "bad_ticket"]);
  d = await jsonOf(await holen(e, r.data.url));
  assert.equal(d.status, 403, "nach einem Fehlgriff ist das Ticket verbraucht");
  // einmal gültig
  r = await ticket(e, "ganz");
  let res = await holen(e, r.data.url);
  assert.equal(res.status, 200); assert.equal(await lies(res), 3 * BLOCK);
  assert.equal((await holen(e, r.data.url)).status, 403, "ein zweites Mal gilt dasselbe Ticket nicht");
  // abgelaufen
  r = await ticket(e, "neues");
  assert.equal(r.status, 200, "nach dem vollständigen Download gibt es „nur Neues“");
  const real = Date.now;
  Date.now = () => real() + SI.TICKET_MS + 1000;
  try { d = await jsonOf(await holen(e, r.data.url)); } finally { Date.now = real; }
  assert.equal(d.status, 403, "nach 60 Sekunden abgelaufen");
  // erfundene und kaputte Tickets
  for (const q of ["", "?art=ganz", "?t=" + "A".repeat(43) + "&art=ganz", "?t=../../etc&art=ganz"]) assert.equal((await holen(e, "/api/sicherung/download" + q)).status, 403, q);
  // es bleiben nie mehr als TICKET_MAX offene Tickets
  const urls = [];
  for (let i = 0; i < SI.TICKET_MAX + 3; i++) urls.push((await ticket(e, "ganz")).data.url);
  assert.equal((await holen(e, urls[0])).status, 403, "das älteste Ticket ist verdrängt");
  res = await holen(e, urls.at(-1));
  assert.equal(res.status, 200); await res.body.cancel();
});

test("Download: der Strom geht ungepuffert hinaus; ein abgebrochener Download zählt nicht; zwei gleichzeitig → 409", async () => {
  SI._ticketsLeeren();
  const S = attrappe({ key: true, bloecke: 400 }), e = await env(S);   // 400 × 64 KiB = 25 MiB
  let res = await holen(e, (await ticket(e, "ganz")).data.url);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "application/octet-stream");
  assert.match(res.headers.get("content-disposition"), /^attachment; filename="unterricks-sicherung-ganz\.bin"/);
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.equal(res.headers.get("content-length"), null, "keine Länge – der Strom wird nicht vorab gelesen");
  assert.ok(res.body instanceof ReadableStream);
  assert.ok(S.st.gezogen <= 1, "der Worker hat den Strom nicht vorab gelesen (" + S.st.gezogen + " Blöcke)");
  // derweil ein zweiter Download → 409 „läuft“
  const zweit = await jsonOf(await holen(e, (await ticket(e, "ganz")).data.url));
  assert.deepEqual([zweit.status, zweit.data.code], [409, "laeuft"]);
  // nur ein Stück lesen, dann abbrechen (wie ein abgebrochener Download im Browser)
  const rd = res.body.getReader();
  await rd.read(); await rd.read();
  assert.ok(S.st.gezogen <= 4, "gelesen wird nur, was der Empfänger abholt (" + S.st.gezogen + ")");
  await rd.cancel();
  assert.equal(S.st.abgebrochen, 1);
  assert.equal((await jsonOf(await req(e, "GET", "/api/teacher/sicherung"))).data.letzterDownload, null, "ein abgebrochener Download ändert „zuletzt heruntergeladen“ nicht");
  // vollständig: zählt
  res = await holen(e, (await ticket(e, "ganz")).data.url);
  assert.equal(await lies(res), 400 * BLOCK);
  const z = (await jsonOf(await req(e, "GET", "/api/teacher/sicherung"))).data;
  assert.equal(z.letzterDownload.art, "ganz"); assert.ok(z.letzterDownload.zeit > 0);
  // ein unpassender Dateiname der Laufzeit wird ersetzt
  const S2 = { ...attrappe({ key: true, bloecke: 1 }), async download() { return { dateiname: "../\"böse\r\n.bin", strom: new ReadableStream({ start(c) { c.close(); } }) }; } };
  const e2 = await env(S2);
  res = await holen(e2, (await ticket(e2, "ganz")).data.url);
  assert.match(res.headers.get("content-disposition"), /^attachment; filename="unterricks-sicherung\.bin"/);
});

test("Routentabelle: die vier Routen stehen in worker/index.js; der Worker importiert nichts aus server/", () => {
  const idx = readFileSync(new URL("../../worker/index.js", import.meta.url), "utf8"), mod = readFileSync(new URL("../../worker/sicherung.js", import.meta.url), "utf8");
  for (const r of ['["GET", "/api/teacher/sicherung", SI.routeSicherungZustand]', '["POST", "/api/teacher/sicherung/schluessel", SI.routeSicherungSchluessel]',
    '["POST", "/api/teacher/sicherung/ticket", SI.routeSicherungTicket]', '["GET", "/api/sicherung/download", SI.routeSicherungDownload, { noDb: true }]']) assert.ok(idx.includes(r), r);
  assert.doesNotMatch(mod, /from\s+["'][^"']*server\//);
});

/* ---------- Oberfläche ---------- */
const DAY = 86400e3, NOW = Date.UTC(2026, 11, 14, 9, 0);
const zustand = (o = {}) => ({ ok: true, instanz: "live", uebung: false, schluessel: { vorhanden: true, erstellt: NOW - 30 * DAY, fingerabdruck: "K7Q4-M2XA-91BF" },
  letzteSicherung: { zeit: NOW - 7 * 3600e3, ok: true }, letzterDownload: { zeit: NOW - 2 * DAY, art: "ganz" }, plattenProzent: 40, zurueckgerollt: false,
  wiederherstellungUrl: "https://system.unterricks.de/wiederherstellung/", ...o });
const ids = (z) => UI.sicherungsHinweise(z, NOW).map((x) => x.id);

test("Hinweis-Regeln (rein): gescheiterte Sicherung, Download älter als sieben Tage bzw. noch nie (nur „live“ mit Schlüssel), Platte ab 80 %, zurückgerollt", () => {
  assert.deepEqual(ids(null), []);
  assert.deepEqual(ids(zustand()), []);
  assert.deepEqual(ids(zustand({ letzteSicherung: { zeit: NOW - 3600e3, ok: false } })), ["gescheitert"]);
  assert.deepEqual(ids(zustand({ letzteSicherung: null })), [], "noch keine Sicherung ist kein Fehler");
  assert.deepEqual(ids(zustand({ letzterDownload: { zeit: NOW - 7 * DAY, art: "neues" } })), [], "genau sieben Tage: noch keine Erinnerung");
  assert.deepEqual(ids(zustand({ letzterDownload: { zeit: NOW - 7 * DAY - 60e3, art: "neues" } })), ["download"]);
  assert.deepEqual(ids(zustand({ letzterDownload: null })), ["download"], "noch nie heruntergeladen, aber ein Schlüssel existiert");
  assert.deepEqual(ids(zustand({ letzterDownload: null, schluessel: { vorhanden: false, erstellt: null, fingerabdruck: null } })), [], "ohne Schlüssel keine Download-Erinnerung");
  assert.deepEqual(ids(zustand({ letzterDownload: null, instanz: "test", uebung: true })), [], "Übungssicherung: keine Erinnerung");
  assert.deepEqual(ids(zustand({ plattenProzent: 79.9 })), []);
  assert.deepEqual(ids(zustand({ plattenProzent: 80 })), ["platte"]);
  assert.deepEqual(ids(zustand({ zurueckgerollt: true })), ["zurueck"]);
  const alle = UI.sicherungsHinweise(zustand({ letzteSicherung: { zeit: NOW, ok: false }, letzterDownload: null, plattenProzent: 93, zurueckgerollt: true }), NOW);
  assert.deepEqual(alle.map((x) => [x.id, x.art, x.link.href]), [["gescheitert", "err", "/status/"], ["download", "warn", "#/lk/einstellungen"], ["platte", "warn", "/status/"], ["zurueck", "warn", "/status/"]]);
  assert.match(alle[2].text, /zu 93 % belegt/);
  for (const x of alle) { assert.match(x.text, /Sie|Ihr/); assert.doesNotMatch(x.text, /\bdu\b|\bdein/i); }
});

const flush = () => D.sleep(5);
function server(handler) { const calls = []; globalThis.__tapi = async (m, p, o) => { calls.push(m + " " + p); return handler(m, p, o); }; return calls; }
const nf = () => { throw new ApiError("Nicht gefunden.", 404, { code: "not_found" }); };
const $ = (s, root = document) => root.querySelector(s);
const page = (...nodes) => { const app = document.getElementById("app"); while (app.firstChild) app.firstChild.remove(); app.append(...nodes); };

test("ohne Route (404): Abschnitt unsichtbar, kein Hinweis, danach keine weitere Anfrage – auch keine Fehlermeldung", async () => {
  UI._vergessen();
  const calls = server(nf);
  const sec = UI.sicherungSection(), anker = document.createElement("div");
  page(sec, anker);
  await flush();
  assert.equal(sec.hidden, true); assert.equal(sec.childNodes.length, 0);
  assert.equal(await UI.sicherungHinweise(anker), null);
  assert.equal($("#sich-hinweise"), null);
  assert.deepEqual(calls, ["GET /api/teacher/sicherung"], "nach dem 404 fragt die Seite nicht noch einmal");
  assert.equal($("#toasts").childNodes.length, 0);
  UI._vergessen();
});

test("Abschnitt „Sicherung“: Zustand, Knöpfe gesperrt mit Erklärung, Fingerabdruck, Link zur Wiederherstellung (neuer Tab, noopener)", async () => {
  UI._vergessen();
  let z = zustand({ schluessel: { vorhanden: false, erstellt: null, fingerabdruck: null }, letzterDownload: null, letzteSicherung: null });
  server((m, p) => { if (m === "GET" && p === "/api/teacher/sicherung") return z; throw new Error("unerwartet " + m + " " + p); });
  let sec = UI.sicherungSection(); page(sec); await flush();
  assert.equal(sec.hidden, false);
  assert.equal($("h2", sec).textContent, "Sicherung");
  assert.equal($("#sich-uebung", sec), null, "auf „live“ kein Hinweis auf die Übungssicherung");
  assert.equal($("#sich-letzte", sec).textContent, "Letzte Sicherung: noch keine");
  assert.equal($("#sich-geladen", sec).textContent, "Zuletzt heruntergeladen: noch nie");
  assert.equal($("#sich-key", sec).textContent, "Wiederherstellungsschlüssel erzeugen");
  assert.equal($("#sich-dl", sec).textContent, "Sicherung herunterladen");
  assert.equal($("#sich-neu", sec).textContent, "Nur Neues seit dem letzten Download");
  assert.deepEqual([$("#sich-dl", sec).disabled, $("#sich-neu", sec).disabled], [true, true]);
  assert.equal($("#sich-dl", sec).getAttribute("aria-describedby"), "sich-dl-hint");
  assert.match($("#sich-dl-hint", sec).textContent, /Erst mit einem Wiederherstellungsschlüssel/);
  const a = $("#sich-link", sec);
  assert.deepEqual([a.textContent, a.getAttribute("href"), a.getAttribute("target"), a.getAttribute("rel")],
    ["Seite zur Wiederherstellung", "https://system.unterricks.de/wiederherstellung/", "_blank", "noopener noreferrer"]);
  // Schlüssel da, noch kein Download: nur „Nur Neues …“ gesperrt
  UI._vergessen();
  z = zustand({ letzterDownload: null });
  sec = UI.sicherungSection(); page(sec); await flush();
  assert.deepEqual([$("#sich-dl", sec).disabled, $("#sich-neu", sec).disabled], [false, true]);
  assert.match($("#sich-dl-hint", sec).textContent, /erst nach dem ersten vollständigen Download/);
  assert.match($("#sich-fp", sec).textContent, /^Fingerabdruck des Schlüssels: K7Q4-M2XA-91BF/);
  // alles da; gescheiterte letzte Sicherung deutlich
  UI._vergessen();
  z = zustand({ letzteSicherung: { zeit: NOW, ok: false } });
  sec = UI.sicherungSection(); page(sec); await flush();
  assert.deepEqual([$("#sich-dl", sec).disabled, $("#sich-neu", sec).disabled], [false, false]);
  assert.equal($("#sich-dl-hint", sec), null);
  assert.ok($("#sich-letzte", sec).classList.contains("err")); assert.match($("#sich-letzte", sec).textContent, /gescheitert/);
  assert.match($("#sich-geladen", sec).textContent, /^Zuletzt heruntergeladen: .+ \(ganze Sicherung\)$/);
  // Testserver: Überschrift bleibt „Sicherung“, darunter die Übungssicherung
  UI._vergessen();
  z = zustand({ instanz: "test", uebung: true, wiederherstellungUrl: "" });
  sec = UI.sicherungSection(); page(sec); await flush();
  assert.equal($("h2", sec).textContent, "Sicherung");
  assert.equal($("#sich-uebung", sec).textContent, "Übungssicherung auf dem Testserver: eigener Schlüssel, nur auf Knopfdruck, keine nächtliche Sicherung.");
  assert.equal($("#sich-link", sec), null, "ohne Adresse kein Link");
  UI._vergessen();
});

test("Wiederherstellungsschlüssel: Warnung bei vorhandenem Schlüssel, Passwort-Dialog, einmalige Anzeige mit „Kopieren“ und Bestätigung", async () => {
  UI._vergessen();
  const sent = [];
  server((m, p, o) => {
    if (m === "GET" && p === "/api/teacher/sicherung") return zustand();
    if (m === "GET" && p === "/api/teacher/me") return { username: "lk" };
    if (m === "POST" && p === "/api/teacher/sicherung/schluessel") { sent.push(o.body); return { ok: true, schluessel: "PRIVAT-SCHLUESSEL-9", fingerabdruck: "AAAA-BBBB" }; }
    throw new Error("unerwartet " + m + " " + p);
  });
  // die Ableitung des Passworts fragt den Server nach Salz und Iterationen (öffentliche Route, über fetch)
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (u, init) => (String(u).endsWith("/api/teacher/salt") ? new Response(JSON.stringify({ ok: true, salt: "c2FsenNhbHpzYWx6", iterations: 1000 }), { headers: { "content-type": "application/json" } }) : realFetch(u, init));
  try {
    const sec = UI.sicherungSection(); page(sec); await flush();
    $("#sich-key", sec).click(); await flush();
    const dlg = $(".modal");
    assert.ok(dlg); assert.equal($("header h2", dlg).textContent, "Wiederherstellungsschlüssel erzeugen");
    assert.match($("#sich-ersetzt", dlg).textContent, /Ältere Sicherungen lassen sich nur mit dem alten Schlüssel öffnen/);
    $("#sich-pw", dlg).value = "Lehrkraft-Passwort-2026";
    [...dlg.querySelectorAll("footer .btn")].find((b) => b.textContent === "Schlüssel erzeugen").click();
    for (let i = 0; i < 50 && !$("#sich-schluessel"); i++) await D.sleep(20);
    assert.equal(sent.length, 1); assert.match(sent[0].authKey, /^[A-Za-z0-9_-]{43}$/);
    const show = $(".modal");
    assert.equal($("header h2", show).textContent, "Ihr Wiederherstellungsschlüssel");
    assert.equal($("#sich-schluessel", show).value, "PRIVAT-SCHLUESSEL-9");
    assert.equal($("#sich-schluessel", show).hasAttribute("readonly"), true);
    await D.sleep(60);
    assert.equal(document.activeElement && document.activeElement.id, "sich-schluessel", "erster Fokus auf dem Schlüssel, nicht auf der Bestätigung");
    assert.equal($("#sich-aufbewahren", show).textContent, "Bewahren Sie ihn außerhalb des Servers auf (Passwort-Manager oder Ausdruck). Unterricks zeigt ihn nie wieder.");
    $("#sich-copy", show).click(); await flush();
    assert.equal(D.clip.text, "PRIVAT-SCHLUESSEL-9");
    const ok = [...show.querySelectorAll("footer .btn")].find((b) => b.textContent === "Ich habe den Schlüssel sicher aufbewahrt");
    assert.ok(ok && ok.classList.contains("primary"));
    ok.click(); await flush();
    assert.equal($("#sich-schluessel"), null, "nach der Bestätigung ist der Schlüssel aus der Seite verschwunden");
  } finally { globalThis.fetch = realFetch; for (const m of document.querySelectorAll(".modal-back")) m.remove(); UI._vergessen(); }
});

test("Hinweise auf der Startseite: nur mit Route und nur, wenn es etwas zu melden gibt – direkt vor dem Startseiten-Kopf", async () => {
  UI._vergessen();
  let z = zustand();
  server(() => z);
  UI.io.now = () => NOW;
  try {
    let anker = document.createElement("div"); page(document.createElement("header"), anker);
    assert.equal(await UI.sicherungHinweise(anker), null, "nichts zu melden");
    assert.equal($("#sich-hinweise"), null);
    z = zustand({ letzteSicherung: { zeit: NOW, ok: false }, plattenProzent: 85 });
    anker = document.createElement("div"); page(document.createElement("header"), anker);
    const box = await UI.sicherungHinweise(anker);
    assert.ok(box && box.nextElementSibling === anker);
    const n = [...box.querySelectorAll(".notice")];
    assert.deepEqual(n.map((x) => [x.dataset.hinweis, x.className]), [["gescheitert", "notice err"], ["platte", "notice warn"]]);
    assert.deepEqual(n.map((x) => $("a", x).getAttribute("href")), ["/status/", "/status/"]);
  } finally { UI.io.now = () => Date.now(); UI._vergessen(); }
});

test("Kennzeichnung „Testserver“: nur mit <meta name=\"unterricks-instanz\" content=\"test\">, eigene Farben hell und dunkel, nicht am Beamer", () => {
  const css = readFileSync(new URL("../../public/styles.css", import.meta.url), "utf8");
  const sel = ':root:has(meta[name="unterricks-instanz"][content="test" i]) body::before';
  assert.ok(css.includes(sel + " {"));
  const rule = css.slice(css.indexOf(sel + " {"), css.indexOf("}", css.indexOf(sel + " {")));
  assert.match(rule, /content: "Testserver"/); assert.match(rule, /background: var\(--ink\)/); assert.match(rule, /color: #fff/);
  assert.ok(css.includes(':root:not([data-theme="light"]):has(meta[name="unterricks-instanz"][content="test" i]) body::before { background: #e8edf6; color: #13213b; }'));
  assert.ok(css.includes(':has(main.beamer) body::before { display: none; }'));
  // Kontrast der beiden Paare (WCAG: ≥ 4,5 : 1)
  const lum = (hex) => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  assert.ok(ratio("#ffffff", "#13213b") >= 4.5 && ratio("#13213b", "#e8edf6") >= 4.5);
});
