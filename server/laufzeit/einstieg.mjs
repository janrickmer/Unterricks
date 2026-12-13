// einstieg.mjs – HTTP ↔ Fetch der Node-Laufzeit (Paket 1.H2, ZIELBILD 3): aus einer node:http-Anfrage wird ein Fetch-Request für worker.fetch,
// aus dessen Response die Antwort. Körper als Datenstrom in beide Richtungen (nichts wird ganz gepuffert), content-length bleibt erhalten,
// HEAD ohne Körper, ein Abbruch durch den Aufrufer bricht Request-Signal und Antwort-Datenstrom ab, Anfragen über MAX_ANFRAGE → 413,
// ein Fehler im Worker → 500 ohne Stapelspur. Protokolliert wird nie eine Adresse (sie kann signierte Links und den Konnektor-Schlüssel enthalten).
//
// CF-Connecting-IP setzt immer die Laufzeit – ein mitgeschickter Wert zählt nie:
//   Port (Tests, Entwicklung): die Adresse der Verbindung selbst – auch von 127.0.0.1 wird keiner gemeldeten Adresse geglaubt.
//   Unix-Socket (Server-Betrieb): die vom Proxy gemeldete Adresse (letzter Eintrag von X-Forwarded-For – den hängt der Proxy selbst an);
//   den Socket darf nur der Proxy öffnen (Dateirechte) – das ist die Vertrauensgrenze. Fehlt sie, wird die Anfrage abgelehnt.
import { isIP } from "node:net";
import { Readable } from "node:stream";

// knapp über der größten Datei, die der Worker annimmt (MAX_FILE = 100 MiB in worker/files.js; test/unit/server-einstieg.test.mjs vergleicht beide –
// hier als Zahl, weil worker/files.js den ganzen Worker samt „cloudflare:workers“ nachlädt)
export const MAX_ANFRAGE = 100 * 1024 * 1024 + 1024 * 1024;
const HOP = new Set(["connection", "keep-alive", "proxy-connection", "transfer-encoding", "upgrade", "te", "trailer", "http2-settings"]);
const HOST_RE = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*|\[[0-9a-f:.]+\])(?::\d{1,5})?$/i;
const FEHLER_500 = JSON.stringify({ ok: false, error: "Interner Fehler. Bitte erneut versuchen.", code: "server_error" });

/* IPv6 ausgeschrieben (acht Gruppen ohne führende Nullen, klein, ohne Zone): worker/lib.js bündelt IPv6 über die ersten vier Teile auf /64 – mit
   verkürzter Schreibweise („2001:db8::a:b:c:d“) stünden dort schon Host-Bits, und jede Adresse eines /64 bekäme einen eigenen Zähler */
function ipv6Lang(ip) {
  let s = ip.toLowerCase();
  const zone = s.indexOf("%");
  if (zone >= 0) s = s.slice(0, zone);
  const v4 = /(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s);
  if (v4) { const b = v4.slice(1).map(Number); s = s.slice(0, v4.index) + ((b[0] << 8) | b[1]).toString(16) + ":" + ((b[2] << 8) | b[3]).toString(16); }
  const i = s.indexOf("::");
  const vorn = (i < 0 ? s : s.slice(0, i)).split(":").filter((g) => g !== "");
  const hinten = i < 0 ? [] : s.slice(i + 2).split(":").filter((g) => g !== "");
  const gruppen = i < 0 ? vorn : [...vorn, ...Array(8 - vorn.length - hinten.length).fill("0"), ...hinten];
  return gruppen.length === 8 ? gruppen.map((g) => parseInt(g, 16).toString(16)).join(":") : null;
}
/* Adresse vereinheitlichen: IPv4 in IPv6 (jede Schreibweise von ::ffff:a.b.c.d, auch „::ffff:102:304“ oder ausgeschrieben) → a.b.c.d,
   IPv6 ausgeschrieben; ungültig → null. Sonst bekäme dieselbe IPv4-Adresse je Schreibweise einen eigenen Zähler. */
export function ipNorm(s) {
  const ip = String(s || "").trim();
  const art = isIP(ip);
  if (art === 4) return ip;
  if (art !== 6) return null;
  const lang = ipv6Lang(ip);
  const m = lang && /^0:0:0:0:0:ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(lang);
  if (!m) return lang;
  const a = parseInt(m[1], 16), b = parseInt(m[2], 16);
  return [a >> 8, a & 255, b >> 8, b & 255].join(".");
}
/* Adresse des Aufrufers: am Port die der Verbindung; am Socket der letzte Eintrag von X-Forwarded-For (vom Proxy angehängt) */
export function aufruferIp(req, modus) {
  if (modus !== "socket") return ipNorm(req.socket && req.socket.remoteAddress);
  const xff = req.headers["x-forwarded-for"];
  const liste = (Array.isArray(xff) ? xff.join(",") : String(xff || "")).split(",").map((s) => s.trim()).filter(Boolean);
  return liste.length ? ipNorm(liste[liste.length - 1]) : null;
}

/* Nacharbeiten (ctx.waitUntil): Fehler werden protokolliert, nicht verschluckt; beim Beenden wartet die Laufzeit kurz auf sie */
export function erzeugeNacharbeiten(log = console.error) {
  const offen = new Set();
  return {
    waitUntil(p) {
      const q = Promise.resolve(p).catch((e) => log("Nacharbeit gescheitert:", e && e.message ? e.message : String(e))).finally(() => offen.delete(q));
      offen.add(q);
    },
    get anzahl() { return offen.size; },
    async abwarten(ms) {
      if (!offen.size) return true;
      let t;
      const fertig = await Promise.race([Promise.allSettled([...offen]).then(() => true), new Promise((r) => { t = setTimeout(() => r(false), ms); })]);
      clearTimeout(t);
      return fertig;
    },
  };
}

const antworte = (res, status, text, typ = "text/plain; charset=utf-8") => {
  if (res.headersSent) { res.destroy(); return; }
  res.writeHead(status, { "content-type": typ, "content-length": Buffer.byteLength(text), "cache-control": "no-store", "x-content-type-options": "nosniff" });
  res.end(text);
};

/* Gemeinsam für Anfragen und Upgrades: Adresse des Aufrufers, Ziel-Adresse und Kopfzeilen → {url, headers} | {fehler: Text}.
   Verbindungs-Kopfzeilen und alles mit „cf-“ fallen weg (ein mitgeschicktes CF-Connecting-IP zählt nie), dann die eigene Adresse; bei einem
   WebSocket-Upgrade bleibt „Upgrade: websocket“ (der Worker und der Raum prüfen ihn – wie bei Cloudflare). */
function anfrageKopf(req, modus, upgrade = false) {
  const ip = aufruferIp(req, modus);
  if (!ip) return { fehler: "Ungültige Anfrage: Der Proxy meldet keine Adresse des Aufrufers." };
  const url = String(req.url || "");
  if (!url.startsWith("/")) return { fehler: "Ungültige Anfrage." };
  const hostRoh = String(req.headers.host || "");
  const port = /:(\d{1,5})$/.exec(hostRoh);
  const host = HOST_RE.test(hostRoh) && !(port && Number(port[1]) > 65535) ? hostRoh.toLowerCase() : "localhost";
  const fp = String(req.headers["x-forwarded-proto"] || "").toLowerCase();
  const proto = modus === "socket" ? (fp === "http" ? "http" : "https") : "http";
  const headers = new Headers();
  const raw = req.rawHeaders || [];
  for (let i = 0; i + 1 < raw.length; i += 2) {
    const n = raw[i].toLowerCase();
    if ((HOP.has(n) && !(upgrade && n === "upgrade")) || n.startsWith("cf-") || n.startsWith(":")) continue;
    try { headers.append(n, raw[i + 1]); } catch {}
  }
  headers.set("cf-connecting-ip", ip);
  return { url: proto + "://" + host + url, headers };
}

/**
 * Erzeugt den Request-Handler für node:http. worker: {fetch(request, env, ctx)}; modus: "port" | "socket";
 * nacharbeiten: aus erzeugeNacharbeiten(); maxAnfrage: Obergrenze des Körpers in Bytes.
 */
export function erzeugeEinstieg({ worker, env, modus = "port", nacharbeiten, maxAnfrage = MAX_ANFRAGE, log = console.error, laufend = null, ws = null }) {
  const ctx = { waitUntil: (p) => nacharbeiten.waitUntil(p), passThroughOnException() {}, props: {} };
  return async function einstieg(req, res) {
    if (laufend) laufend.add(res);
    res.on("close", () => { if (laufend) laufend.delete(res); });
    const kopf = anfrageKopf(req, modus);
    if (kopf.fehler) { req.resume(); return antworte(res, 400, kopf.fehler); }
    const headers = kopf.headers;
    const method = String(req.method || "GET").toUpperCase();
    const ohneKoerper = method === "GET" || method === "HEAD";

    const laenge = req.headers["content-length"] !== undefined ? Number(req.headers["content-length"]) : null;
    if (laenge !== null && (!Number.isSafeInteger(laenge) || laenge < 0)) { req.resume(); return antworte(res, 400, "Ungültige Anfrage."); }
    if (laenge !== null && laenge > maxAnfrage) { res.setHeader("connection", "close"); req.resume(); return antworte(res, 413, JSON.stringify({ ok: false, error: "Die Anfrage ist zu groß.", code: "too_large" }), "application/json; charset=utf-8"); }

    const ac = new AbortController();
    let zuGross = false, fertig = false, leser = null, gelesen = false;
    res.on("close", () => { if (!fertig) { ac.abort(new Error("Der Aufrufer hat die Verbindung beendet.")); if (leser) leser.cancel().catch(() => {}); } });

    let body = null;
    const mitKoerper = !ohneKoerper && ((laenge !== null && laenge > 0) || (laenge === null && req.headers["transfer-encoding"] !== undefined));
    if (mitKoerper) {
      // Datenstrom mit Zähler: wer mehr schickt als erlaubt (ohne content-length), bekommt 413
      let n = 0;
      const quelle = Readable.toWeb(req);
      body = quelle.pipeThrough(new TransformStream({
        transform(chunk, c) {
          n += chunk.byteLength;
          if (n > maxAnfrage) { zuGross = true; c.error(new Error("Die Anfrage ist zu groß.")); req.destroy(); return; }
          c.enqueue(chunk);
        },
        flush() { gelesen = true; },
      }));
    } else req.resume();
    // Hat der Worker den Körper nicht (ganz) gelesen (z. B. 401 bei einem Upload ohne Anmeldung), hielte der Rückstau die Verbindung fest:
    // wie Node selbst den Rest lesen und verwerfen (zählt weiter gegen die Obergrenze); angefangen und liegen gelassen → nach der Antwort trennen
    const restVerwerfen = () => {
      if (!body || gelesen || zuGross) return;
      if (!body.locked) { body.pipeTo(new WritableStream()).catch(() => {}); return; }
      if (res.writableFinished) req.destroy(); else res.once("finish", () => req.destroy());
    };

    let request;
    try {
      request = new Request(kopf.url, { method, headers, body, duplex: body ? "half" : undefined, signal: ac.signal, redirect: "manual" });
    } catch { antworte(res, 400, "Ungültige Anfrage."); restVerwerfen(); return; }

    let antwort;
    try {
      antwort = await worker.fetch(request, env, ctx);
      if (!(antwort instanceof Response)) throw new Error("Der Worker hat keine Response geliefert.");
    } catch (e) {
      if (zuGross) return antworte(res, 413, JSON.stringify({ ok: false, error: "Die Anfrage ist zu groß.", code: "too_large" }), "application/json; charset=utf-8");
      if (ac.signal.aborted) { res.destroy(); return; }
      log("Fehler im Worker:", e && e.message ? e.message : String(e));
      antworte(res, 500, FEHLER_500, "application/json; charset=utf-8"); restVerwerfen(); return;
    }
    if (zuGross && !res.headersSent) { antwort.body && antwort.body.cancel().catch(() => {}); return antworte(res, 413, JSON.stringify({ ok: false, error: "Die Anfrage ist zu groß.", code: "too_large" }), "application/json; charset=utf-8"); }
    if (antwort.status === 101 || antwort.webSocket) {   // ein WebSocket ohne Upgrade-Anfrage (kommt über den Upgrade-Weg, erzeugeUpgrade): der Raum erfährt es als Abbruch
      if (ws && antwort.webSocket) ws.abbrechen(antwort.webSocket);
      antworte(res, 426, JSON.stringify({ ok: false, error: "WebSocket erwartet.", code: "upgrade_required" }), "application/json; charset=utf-8");
      restVerwerfen(); return;
    }
    if (res.destroyed) { antwort.body && antwort.body.cancel().catch(() => {}); return; }

    // Antwort schreiben
    const out = {};
    for (const [n, v] of antwort.headers) { if (n === "set-cookie" || HOP.has(n)) continue; out[n] = v; }
    const cookies = antwort.headers.getSetCookie ? antwort.headers.getSetCookie() : [];
    if (cookies.length) out["set-cookie"] = cookies;
    const leer = method === "HEAD" || antwort.status === 204 || antwort.status === 304 || (antwort.status >= 100 && antwort.status < 200);
    try { res.writeHead(antwort.status, antwort.statusText || undefined, out); }
    catch (e) {
      log("Antwort ungültig:", e && e.message ? e.message : String(e));
      if (antwort.body) antwort.body.cancel().catch(() => {});
      antworte(res, 500, FEHLER_500, "application/json; charset=utf-8"); restVerwerfen(); return;
    }
    if (leer || !antwort.body) {
      if (antwort.body) antwort.body.cancel().catch(() => {});
      fertig = true; res.end(); restVerwerfen(); return;
    }
    leser = antwort.body.getReader();
    try {
      for (;;) {
        const { done, value } = await leser.read();
        if (done) break;
        if (res.destroyed) { await leser.cancel().catch(() => {}); return; }
        if (!res.write(value)) await new Promise((r) => { const w = () => { res.off("drain", w); res.off("close", w); r(); }; res.on("drain", w); res.on("close", w); });
      }
      fertig = true;
      res.end();
      restVerwerfen();
    } catch (e) {
      // der Datenstrom ist mittendrin abgebrochen: Status und Kopf sind schon gesendet – Verbindung beenden, damit der Aufrufer es merkt
      if (!res.destroyed) log("Antwort abgebrochen:", e && e.message ? e.message : String(e));
      res.destroy();
    }
  };
}

/**
 * Handler für das Ereignis „upgrade“ von node:http (WebSockets, Paket 1.H3): dieselbe Aufbereitung wie eine Anfrage, dann worker.fetch. Antwortet der
 * Worker mit 101 und einem WebSocket aus ws.mjs, schließt ws.annehmen den Handschlag ab; jede andere Antwort (z. B. 403 bei einem ungültigen Ticket)
 * geht als gewöhnliche HTTP-Antwort zurück, danach wird die Verbindung beendet. Ein Fehler im Worker → 500 ohne Stapelspur.
 */
export const VERBINDUNGEN_MAX = 2000;   // offene WebSockets der ganzen Laufzeit; mehr → 503 (vor dem Worker)
export function erzeugeUpgrade({ worker, env, modus = "port", nacharbeiten, ws, log = console.error, offen = null, verbindungenMax = VERBINDUNGEN_MAX }) {
  const ctx = { waitUntil: (p) => nacharbeiten.waitUntil(p), passThroughOnException() {}, props: {} };
  const roh = (socket, status, text, typ = "text/plain; charset=utf-8", kopf = {}) => {
    if (socket.destroyed) return;
    const b = Buffer.isBuffer(text) ? text : Buffer.from(text);
    const zeilen = ["HTTP/1.1 " + status + " " + (STATUS_TEXT[status] || "Fehler"), "content-type: " + typ, "content-length: " + b.length, "cache-control: no-store",
      "x-content-type-options: nosniff", "connection: close"];
    for (const [n, v] of Object.entries(kopf)) if (!/^(content-type|content-length|connection|transfer-encoding|cache-control|x-content-type-options)$/.test(n)) zeilen.push(n + ": " + String(v).replace(/[\r\n]/g, ""));
    socket.end(zeilen.join("\r\n") + "\r\n\r\n" + b.toString("latin1"), "latin1");
  };
  return async function upgrade(req, socket, kopfBytes) {
    if (offen) { offen.add(socket); socket.once("close", () => offen.delete(socket)); }
    socket.on("error", () => {});
    const kopf = anfrageKopf(req, modus, true);
    if (kopf.fehler) return roh(socket, 400, kopf.fehler);
    if (String(req.method || "").toUpperCase() !== "GET") return roh(socket, 400, "Ungültige Anfrage.");
    if (ws.anzahl >= verbindungenMax) return roh(socket, 503, JSON.stringify({ ok: false, error: "Der Server ist gerade ausgelastet. Bitte gleich erneut versuchen.", code: "busy" }), "application/json; charset=utf-8");
    const ac = new AbortController();
    socket.once("close", () => ac.abort(new Error("Der Aufrufer hat die Verbindung beendet.")));
    // eigener Schritt ohne Protokoll: die Meldung einer ungültigen Adresse enthielte die ganze Adresse samt Ticket
    let anfrage;
    try { anfrage = new Request(kopf.url, { method: "GET", headers: kopf.headers, signal: ac.signal, redirect: "manual" }); }
    catch { return roh(socket, 400, "Ungültige Anfrage."); }
    let antwort;
    try {
      antwort = await worker.fetch(anfrage, env, ctx);
      if (!(antwort instanceof Response)) throw new Error("Der Worker hat keine Response geliefert.");
    } catch (e) {
      if (ac.signal.aborted) { socket.destroy(); return; }
      log("Fehler im Worker:", e && e.message ? e.message : String(e));
      return roh(socket, 500, FEHLER_500, "application/json; charset=utf-8");
    }
    if (antwort.status === 101 && antwort.webSocket) {
      if (socket.destroyed) { ws.abbrechen(antwort.webSocket); return; }
      await ws.annehmen(req, socket, kopfBytes, antwort.webSocket);
      return;
    }
    if (antwort.webSocket) ws.abbrechen(antwort.webSocket);
    // eine gewöhnliche Antwort auf eine Upgrade-Anfrage (Fehlermeldung, sonst eine Seite): höchstens UPGRADE_KOERPER_MAX Bytes – bei mehr 426
    // (eine Upgrade-Anfrage auf eine große Datei soll den Speicher nicht füllen); die Bytes bleiben unverändert
    const teile = [];
    let laenge = 0, zuViel = false;
    if (antwort.body) {
      const leser = antwort.body.getReader();
      try {
        for (;;) {
          const { done, value } = await leser.read();
          if (done) break;
          laenge += value.byteLength;
          if (laenge > UPGRADE_KOERPER_MAX) { zuViel = true; await leser.cancel().catch(() => {}); break; }
          teile.push(Buffer.from(value.buffer, value.byteOffset, value.byteLength));
        }
      } catch { zuViel = true; }
    }
    const k = {};
    for (const [n, v] of antwort.headers) if (n !== "set-cookie" && !HOP.has(n)) k[n] = v;
    if (zuViel) return roh(socket, 426, JSON.stringify({ ok: false, error: "WebSocket erwartet.", code: "upgrade_required" }), "application/json; charset=utf-8");
    const status = antwort.status >= 200 && antwort.status <= 599 ? antwort.status : 500;
    roh(socket, status, Buffer.concat(teile), antwort.headers.get("content-type") || "text/plain; charset=utf-8", k);
  };
}
const UPGRADE_KOERPER_MAX = 64 * 1024;
const STATUS_TEXT = { 200: "OK", 400: "Bad Request", 401: "Unauthorized", 403: "Forbidden", 404: "Not Found", 405: "Method Not Allowed", 410: "Gone", 426: "Upgrade Required",
  429: "Too Many Requests", 500: "Internal Server Error", 501: "Not Implemented", 503: "Service Unavailable" };
