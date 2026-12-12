// Einstieg der Node-Laufzeit (Paket 1.H2): HTTP ↔ Fetch – Datenstrom in beide Richtungen, content-length, HEAD, Abbruch durch den Aufrufer,
// Obergrenze der Anfrage, Fehler im Worker ohne Stapelspur, ctx.waitUntil und die Adresse des Aufrufers (CF-Connecting-IP setzt nur die Laufzeit).
import test from "node:test";
import assert from "node:assert/strict";
import { createServer, request as httpRequest } from "node:http";
import { createHash } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { register } from "node:module";
import { erzeugeEinstieg, erzeugeNacharbeiten, MAX_ANFRAGE, ipNorm, aufruferIp } from "../../server/laufzeit/einstieg.mjs";
import { clientIp } from "../../worker/lib.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const mitFrist = (p, ms, was) => Promise.race([p, new Promise((_, nein) => setTimeout(() => nein(new Error("Zeit abgelaufen: " + was)), ms))]);

/* Einstieg mit einem Test-Worker an Port (127.0.0.1) oder Unix-Socket */
async function starte(worker, { modus = "port", maxAnfrage, socket } = {}) {
  const logs = [], log = (...a) => logs.push(a.join(" "));
  const nacharbeiten = erzeugeNacharbeiten(log);
  const einstieg = erzeugeEinstieg({ worker, env: { X: 1 }, modus, nacharbeiten, log, ...(maxAnfrage ? { maxAnfrage } : {}) });
  const server = createServer((req, res) => { einstieg(req, res).catch((e) => { logs.push("Einstieg: " + e.message); res.destroy(); }); });
  await new Promise((ok) => (socket ? server.listen(socket, ok) : server.listen(0, "127.0.0.1", ok)));
  const ziel = socket ? { socketPath: socket } : { host: "127.0.0.1", port: server.address().port };
  return { server, ziel, logs, nacharbeiten, close: () => new Promise((ok) => { server.closeAllConnections(); server.close(() => ok()); }) };
}
/* einfache Anfrage → {status, headers, body (Buffer)} */
function anfrage(ziel, { method = "GET", path = "/", headers = {}, body = null } = {}) {
  return new Promise((ok, nein) => {
    const rq = httpRequest({ ...ziel, method, path, headers }, (res) => {
      const teile = [];
      res.on("data", (d) => teile.push(d));
      res.on("end", () => ok({ status: res.statusCode, headers: res.headers, body: Buffer.concat(teile) }));
      res.on("error", nein);
    });
    rq.on("error", nein);
    if (body) rq.end(body); else rq.end();
  });
}

test("Datenstrom in beide Richtungen: der Worker liest den Körper, während der Aufrufer noch sendet; die Antwort kommt Stück für Stück; content-length bleibt", async () => {
  let ersterTeil, ersterTeilDa = new Promise((r) => (ersterTeil = r));
  let zweiteHaelfte, zweiteHaelfteFrei = new Promise((r) => (zweiteHaelfte = r));
  const seen = {};
  const worker = {
    async fetch(request) {
      seen.length = request.headers.get("content-length");
      seen.method = request.method;
      const h = createHash("sha256"); let n = 0, teile = 0;
      const r = request.body.getReader();
      for (;;) {
        const { done, value } = await r.read();
        if (done) break;
        if (!teile) ersterTeil();
        teile++; n += value.byteLength; h.update(value);
      }
      seen.n = n; seen.teile = teile; seen.hash = h.digest("hex");
      // Antwort als Datenstrom: der zweite Teil kommt erst, wenn der Aufrufer den ersten hat
      const enc = new TextEncoder();
      const stream = new ReadableStream({
        async start(c) { c.enqueue(enc.encode("erster;")); await zweiteHaelfteFrei; c.enqueue(enc.encode("zweiter")); c.close(); },
      });
      return new Response(stream, { headers: { "content-type": "text/plain", "content-length": "14", "x-anzahl": String(n) } });
    },
  };
  const s = await starte(worker);
  try {
    const block = Buffer.alloc(64 * 1024, 7), bloecke = 40, gesamt = block.length * bloecke;
    const want = createHash("sha256"); for (let i = 0; i < bloecke; i++) want.update(block);
    const res = await new Promise((ok, nein) => {
      const rq = httpRequest({ ...s.ziel, method: "PUT", path: "/upload", headers: { "content-length": String(gesamt), "content-type": "application/octet-stream" } }, ok);
      rq.on("error", nein);
      rq.write(block);
      // ohne Datenstrom käme der Worker erst nach dem ganzen Körper an die Reihe – hier wartet der Aufrufer, bis der erste Teil angekommen ist
      mitFrist(ersterTeilDa, 5000, "erster Teil im Worker").then(() => { for (let i = 1; i < bloecke; i++) rq.write(block); rq.end(); }, nein);
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.headers["content-length"], "14", "content-length der Antwort bleibt erhalten");
    const teile = [];
    const ende = new Promise((ok) => res.on("end", ok));
    await mitFrist(new Promise((ok) => res.once("data", (d) => { teile.push(d); ok(); })), 5000, "erster Teil der Antwort");
    assert.equal(Buffer.concat(teile).toString(), "erster;", "der erste Teil kommt vor dem zweiten an");
    res.on("data", (d) => teile.push(d));
    zweiteHaelfte();
    await ende;
    assert.equal(Buffer.concat(teile).toString(), "erster;zweiter");
    assert.equal(seen.length, String(gesamt), "content-length der Anfrage bleibt erhalten");
    assert.equal(seen.method, "PUT");
    assert.equal(seen.n, gesamt);
    assert.equal(seen.hash, want.digest("hex"));
    assert.ok(seen.teile > 1, "in Teilen gelesen");
  } finally { await s.close(); }
});

test("HEAD: Kopfzeilen samt content-length, kein Körper; GET mit Körper; 204 und 304 ohne Körper; mehrere Set-Cookie bleiben", async () => {
  const worker = {
    async fetch(request) {
      const p = new URL(request.url).pathname;
      if (p === "/leer") return new Response(null, { status: 204 });
      if (p === "/alt") return new Response(null, { status: 304, headers: { etag: '"x"' } });
      const h = new Headers({ "content-type": "text/plain; charset=utf-8", "content-length": "5" });
      h.append("set-cookie", "a=1"); h.append("set-cookie", "b=2");
      return new Response(request.method === "HEAD" ? null : "hallo", { headers: h });
    },
  };
  const s = await starte(worker);
  try {
    const head = await anfrage(s.ziel, { method: "HEAD", path: "/x" });
    assert.equal(head.status, 200);
    assert.equal(head.headers["content-length"], "5");
    assert.equal(head.body.length, 0);
    const get = await anfrage(s.ziel, { path: "/x" });
    assert.equal(get.body.toString(), "hallo");
    assert.deepEqual(get.headers["set-cookie"], ["a=1", "b=2"]);
    const leer = await anfrage(s.ziel, { path: "/leer" });
    assert.equal(leer.status, 204); assert.equal(leer.body.length, 0);
    const alt = await anfrage(s.ziel, { path: "/alt" });
    assert.equal(alt.status, 304); assert.equal(alt.body.length, 0);
  } finally { await s.close(); }
});

test("Abbruch durch den Aufrufer: das Signal der Anfrage bricht ab und der Datenstrom der Antwort wird beendet", async () => {
  let abgebrochen, signalAb = new Promise((r) => (abgebrochen = r));
  let beendet, streamAb = new Promise((r) => (beendet = r));
  let gelesen = 0;
  const worker = {
    async fetch(request) {
      if (new URL(request.url).pathname === "/wartet") {
        request.signal.addEventListener("abort", () => abgebrochen("signal"));
        await new Promise((r) => request.signal.addEventListener("abort", r));
        return new Response("zu spät");
      }
      const block = new Uint8Array(64 * 1024);
      return new Response(new ReadableStream({ pull(c) { gelesen++; c.enqueue(block); }, cancel() { beendet("cancel"); } }), { headers: { "content-type": "application/octet-stream" } });
    },
  };
  const s = await starte(worker);
  try {
    // 1) endloser Datenstrom: nach dem ersten Teil trennt der Aufrufer
    await new Promise((ok, nein) => {
      const rq = httpRequest({ ...s.ziel, path: "/endlos" }, (res) => { res.once("data", () => { rq.destroy(); ok(); }); });
      rq.on("error", () => {}); rq.end(); setTimeout(() => nein(new Error("keine Daten")), 5000);
    });
    assert.equal(await mitFrist(streamAb, 5000, "Datenstrom beendet"), "cancel");
    const n = gelesen; await sleep(200);
    assert.ok(gelesen - n <= 2, "nach dem Abbruch liest die Laufzeit nicht weiter");
    // 2) der Worker wartet noch: der Aufrufer trennt vor der Antwort
    const rq = httpRequest({ ...s.ziel, path: "/wartet" }); rq.on("error", () => {}); rq.end();
    await sleep(100); rq.destroy();
    assert.equal(await mitFrist(signalAb, 5000, "Signal"), "signal");
  } finally { await s.close(); }
});

test("Obergrenze: über MAX_ANFRAGE → 413 (mit content-length vor dem Worker, ohne beim Lesen); MAX_ANFRAGE liegt knapp über MAX_FILE des Workers", async () => {
  let aufgerufen = 0;
  const worker = { async fetch(request) { aufgerufen++; await request.arrayBuffer(); return new Response("gelesen"); } };
  const s = await starte(worker, { maxAnfrage: 1000 });
  try {
    const gross = await anfrage(s.ziel, { method: "POST", path: "/x", headers: { "content-length": "2000" }, body: Buffer.alloc(2000) });
    assert.equal(gross.status, 413);
    assert.equal(JSON.parse(gross.body).code, "too_large");
    assert.equal(aufgerufen, 0, "mit content-length erreicht die Anfrage den Worker nicht");
    const ok = await anfrage(s.ziel, { method: "POST", path: "/x", body: Buffer.alloc(900) });
    assert.equal(ok.status, 200);
    // ohne content-length (chunked): gezählt beim Lesen
    const chunked = await new Promise((fertig, nein) => {
      const rq = httpRequest({ ...s.ziel, method: "POST", path: "/x", headers: { "transfer-encoding": "chunked" } }, (res) => {
        const t = []; res.on("data", (d) => t.push(d)); res.on("end", () => fertig({ status: res.statusCode, body: Buffer.concat(t) }));
      });
      rq.on("error", (e) => (e.code === "ECONNRESET" || e.code === "EPIPE" ? fertig({ status: "getrennt" }) : nein(e)));
      for (let i = 0; i < 4; i++) rq.write(Buffer.alloc(500));
      rq.end();
    });
    assert.ok(chunked.status === 413 || chunked.status === "getrennt", "zu großer Körper ohne content-length → 413 bzw. getrennt, nie 200: " + chunked.status);
    const ungueltig = await anfrage(s.ziel, { method: "POST", path: "/x", headers: { "content-length": "abc" } }).catch(() => ({ status: 400 }));
    assert.equal(ungueltig.status, 400);
  } finally { await s.close(); }
  register(new URL("../../server/laufzeit/haken.mjs", import.meta.url));
  const { MAX_FILE } = await import("../../worker/files.js");
  assert.ok(MAX_ANFRAGE > MAX_FILE && MAX_ANFRAGE - MAX_FILE <= 2 * 1024 * 1024, "knapp über MAX_FILE (" + MAX_FILE + ")");
});

test("Fehler im Worker → 500 ohne Stapelspur; protokolliert wird nie die Adresse (Konnektor-Schlüssel, signierte Links)", async () => {
  const worker = { async fetch() { const e = new Error("kaputt in der Tiefe"); throw e; } };
  const s = await starte(worker);
  try {
    const r = await anfrage(s.ziel, { path: "/mcp/GEHEIMER-SCHLUESSEL-123?s=SIGNATUR" });
    assert.equal(r.status, 500);
    const j = JSON.parse(r.body);
    assert.deepEqual(j, { ok: false, error: "Interner Fehler. Bitte erneut versuchen.", code: "server_error" });
    assert.ok(!/\bat\s|\.mjs|\.js:|kaputt/.test(r.body.toString()), "keine Stapelspur, keine Fehlermeldung des Workers in der Antwort");
    assert.ok(s.logs.some((l) => l.includes("kaputt")), "die Meldung landet im Protokoll");
    assert.ok(!s.logs.join("\n").includes("GEHEIMER") && !s.logs.join("\n").includes("SIGNATUR"), "die Adresse nie");
    // keine Response → ebenso 500
    const s2 = await starte({ async fetch() { return "kein Response"; } });
    try { assert.equal((await anfrage(s2.ziel)).status, 500); } finally { await s2.close(); }
  } finally { await s.close(); }
});

test("ctx.waitUntil: Nacharbeiten laufen nach der Antwort weiter, Fehler werden protokolliert, abwarten wartet höchstens die Frist", async () => {
  let fertig = false;
  const worker = {
    async fetch(request, env, ctx) {
      assert.equal(env.X, 1, "env kommt an");
      ctx.waitUntil(sleep(150).then(() => { fertig = true; }));
      ctx.waitUntil(Promise.reject(new Error("Nacharbeit kaputt")));
      return new Response("sofort");
    },
  };
  const s = await starte(worker);
  try {
    const t0 = Date.now();
    assert.equal((await anfrage(s.ziel)).body.toString(), "sofort");
    assert.ok(Date.now() - t0 < 140, "die Antwort wartet nicht auf die Nacharbeit");
    assert.equal(fertig, false);
    assert.equal(await s.nacharbeiten.abwarten(3000), true);
    assert.equal(fertig, true);
    assert.equal(s.nacharbeiten.anzahl, 0);
    assert.ok(s.logs.some((l) => l.includes("Nacharbeit kaputt")));
    s.nacharbeiten.waitUntil(sleep(5000));
    assert.equal(await s.nacharbeiten.abwarten(50), false, "nach der Frist geht es weiter");
  } finally { await s.close(); }
});

test("Adresse am Port: immer die der Verbindung – gefälschtes CF-Connecting-IP und Proxy-Kopfzeilen von 127.0.0.1 zählen nicht", async () => {
  const seen = [];
  const worker = { async fetch(request) { seen.push({ ip: clientIp(request), cf: [...request.headers.keys()].filter((k) => k.startsWith("cf-")), url: request.url }); return new Response("ok"); } };
  const s = await starte(worker);
  try {
    await anfrage(s.ziel, { path: "/api/health", headers: { "CF-Connecting-IP": "203.0.113.9", "X-Forwarded-For": "198.51.100.1, 203.0.113.9", "X-Real-IP": "203.0.113.9", "CF-Ray": "abc", host: "unterricks.example:8787" } });
    assert.equal(seen[0].ip, "127.0.0.1", "die echte Adresse der Verbindung");
    assert.deepEqual(seen[0].cf, ["cf-connecting-ip"], "andere cf-Kopfzeilen fallen weg");
    assert.equal(seen[0].url, "http://unterricks.example:8787/api/health");
    await anfrage(s.ziel, { path: "/", headers: { host: "<böse>" } });
    assert.equal(seen[1].ip, "127.0.0.1");
    assert.equal(new URL(seen[1].url).host, "localhost", "ein ungültiger Host wird nicht übernommen");
  } finally { await s.close(); }
  assert.equal(ipNorm("::ffff:127.0.0.1"), "127.0.0.1");
  // jede Schreibweise einer IPv4-Adresse in IPv6 ergibt dieselbe IPv4-Adresse (sonst je Schreibweise ein eigener Zähler)
  for (const a of ["::FFFF:1.2.3.4", "::ffff:102:304", "0:0:0:0:0:ffff:0102:0304", "0000:0000:0000:0000:0000:ffff:1.2.3.4"]) assert.equal(ipNorm(a), "1.2.3.4", a);
  assert.equal(ipNorm("::ffff:0:1.2.3.4"), "0:0:0:0:ffff:0:102:304", "eine andere Adresse (IPv4-übersetzt) bleibt IPv6");
  assert.equal(ipNorm("2001:DB8::1"), "2001:db8:0:0:0:0:0:1", "IPv6 ausgeschrieben");
  assert.equal(ipNorm("fe80::1%eth0"), "fe80:0:0:0:0:0:0:1");
  assert.equal(ipNorm("64:ff9b::192.0.2.1"), "64:ff9b:0:0:0:0:c000:201");
  // worker/lib.js bündelt IPv6 über die ersten vier Teile auf /64 – mit verkürzter Schreibweise stünden dort Host-Bits (eigener Zähler je Adresse)
  const bucket = (ip) => clientIp(new Request("http://x/", { headers: { "cf-connecting-ip": ipNorm(ip) } }));
  assert.equal(bucket("2a01:db8::a:b:c:d"), bucket("2a01:db8::e:f:1:2"));
  assert.equal(bucket("2a01:db8::a:b:c:d"), "2a01:db8:0:0::/64");
  assert.equal(bucket("2001:db8::1"), bucket("2001:db8::2"));
  assert.notEqual(bucket("2001:db8:0:1::1"), bucket("2001:db8:0:2::1"));
  assert.equal(ipNorm("keine"), null);
  assert.equal(aufruferIp({ socket: { remoteAddress: "::ffff:10.1.2.3" }, headers: { "x-forwarded-for": "9.9.9.9" } }, "port"), "10.1.2.3");
});

test("Adresse am Unix-Socket: die vom Proxy angehängte (letzter Eintrag von X-Forwarded-For); ohne sie keine Anfrage", async () => {
  const dir = mkdtempSync(join(tmpdir(), "einstieg-socket-")), socket = join(dir, "u.sock");
  const seen = [];
  const worker = { async fetch(request) { seen.push({ ip: clientIp(request), raw: request.headers.get("cf-connecting-ip"), url: request.url }); return new Response("ok"); } };
  const s = await starte(worker, { modus: "socket", socket });
  try {
    let r = await anfrage(s.ziel, { path: "/x", headers: { host: "unterricks.de", "X-Forwarded-For": "203.0.113.50, 198.51.100.7", "CF-Connecting-IP": "9.9.9.9" } });
    assert.equal(r.status, 200);
    assert.equal(seen[0].ip, "198.51.100.7", "nur der Eintrag des Proxys zählt, nicht ein vom Aufrufer mitgeschickter davor");
    assert.equal(seen[0].url, "https://unterricks.de/x", "hinter dem Proxy: https");
    r = await anfrage(s.ziel, { path: "/x", headers: { "X-Forwarded-For": "2001:0db8:1:2:3:4:5:6", "x-forwarded-proto": "http" } });
    assert.equal(seen[1].raw, "2001:db8:1:2:3:4:5:6");
    assert.equal(seen[1].ip, "2001:db8:1:2::/64", "IPv6 wie bisher auf /64 gekürzt");
    assert.ok(seen[1].url.startsWith("http://"));
    const n = seen.length;
    r = await anfrage(s.ziel, { path: "/x", headers: { "CF-Connecting-IP": "9.9.9.9" } });
    assert.equal(r.status, 400, "ohne Adresse vom Proxy keine Anfrage");
    r = await anfrage(s.ziel, { path: "/x", headers: { "X-Forwarded-For": "kein-ip" } });
    assert.equal(r.status, 400);
    assert.equal(seen.length, n, "der Worker sieht abgelehnte Anfragen nie");
  } finally { await s.close(); rmSync(dir, { recursive: true, force: true }); }
});

test("Liest der Worker den Anfragekörper nicht (z. B. 401 bei einem Upload), wird der Rest verworfen – die Verbindung hängt nicht; angefangen und liegen gelassen → getrennt", async () => {
  const worker = {
    async fetch(request) {
      const p = new URL(request.url).pathname;
      if (p === "/halb") { const r = request.body.getReader(); await r.read(); return new Response("halb gelesen"); }
      return new Response(JSON.stringify({ ok: false, code: "unauthorized" }), { status: 401, headers: { "content-type": "application/json" } });
    },
  };
  const s = await starte(worker);
  // rohe TCP-Verbindung: der HTTP-Client von Node hört nach einer vollständigen Antwort selbst auf zu senden und taugte hier nicht als Aufrufer
  const { connect } = await import("node:net");
  const verbindung = () => {
    const c = connect(s.ziel.port, "127.0.0.1");
    const st = { text: "", zu: false, c };
    c.on("data", (d) => { st.text += d; }); c.on("error", () => {}); c.on("close", () => { st.zu = true; });
    return st;
  };
  const sende = (st, path, mb, methode = "POST") => new Promise((ok) => {
    const gesamt = mb * 1024 * 1024, block = Buffer.alloc(256 * 1024, 1);
    st.c.write(methode + " " + path + " HTTP/1.1\r\nHost: localhost\r\nContent-Length: " + gesamt + "\r\n\r\n");
    let n = 0;
    const weiter = () => { while (n < gesamt) { n += block.length; if (!st.c.write(block)) { st.c.once("drain", weiter); return; } } ok(true); };
    st.c.once("close", () => ok(n >= gesamt));
    weiter();
  });
  const warte = async (pruef, ms = 5000) => { const ende = Date.now() + ms; while (Date.now() < ende) { if (pruef()) return true; await sleep(20); } return false; };
  try {
    const a = verbindung();
    assert.equal(await mitFrist(sende(a, "/upload", 6), 8000, "6 MB nach früher Antwort ganz gesendet"), true, "der Rest wird gelesen und verworfen");
    assert.ok(await warte(() => a.text.split("HTTP/1.1 401").length === 2));
    // dieselbe Verbindung bleibt nutzbar
    assert.equal(await mitFrist(sende(a, "/upload", 2), 8000, "zweite Anfrage"), true);
    assert.ok(await warte(() => a.text.split("HTTP/1.1 401").length === 3), "zweite Antwort auf derselben Verbindung");
    assert.equal(a.zu, false);
    a.c.destroy();
    // angefangen und liegen gelassen: Antwort kommt ganz, danach wird getrennt
    const b = verbindung();
    await mitFrist(sende(b, "/halb", 6), 8000, "angefangener Körper");
    assert.ok(await warte(() => b.zu), "nach der Antwort getrennt");
    assert.match(b.text, /^HTTP\/1\.1 200 OK[\s\S]*halb gelesen\r\n0\r\n\r\n$/, "die ganze Antwort, dann getrennt");
    // eine Anfrage, aus der sich kein Request bauen lässt (TRACE mit Körper): 400, der Körper wird verworfen, die Verbindung bleibt nutzbar
    const t = verbindung();
    assert.equal(await mitFrist(sende(t, "/x", 6, "TRACE"), 8000, "TRACE mit Körper ganz gesendet"), true);
    assert.ok(await warte(() => t.text.split("HTTP/1.1 400").length === 2), "400");
    assert.equal(await mitFrist(sende(t, "/upload", 1), 8000, "danach auf derselben Verbindung"), true);
    assert.ok(await warte(() => t.text.includes("HTTP/1.1 401")), "die nächste Anfrage wird beantwortet");
    t.c.destroy();
  } finally { await s.close(); }
});

test("Worker unverändert: kein Import aus server/ im Worker", () => {
  const dir = new URL("../../worker/", import.meta.url);
  for (const f of readdirSync(dir).filter((n) => n.endsWith(".js"))) {
    const src = readFileSync(new URL(f, dir), "utf8");
    assert.ok(!/\bfrom\s*["'][^"']*\bserver\/|import\s*\(\s*["'][^"']*\bserver\//.test(src), "worker/" + f + " importiert nichts aus server/");
  }
});
