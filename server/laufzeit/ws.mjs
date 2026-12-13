// ws.mjs – WebSockets der Node-Laufzeit (Paket 1.H3, ZIELBILD 3): bildet nach, was worker/live.js von Cloudflare benutzt, und verbindet es mit dem
// Paket „ws“.
//
//   new WebSocketPair() → {0: Kunde, 1: Raum-Seite}   (wie Cloudflare: [client, server] = Object.values(pair))
//   Raum-Seite: send, close(code, grund), serializeAttachment / deserializeAttachment (Kopie, höchstens 2 048 Bytes wie Cloudflare), readyState
//   new Response(null, {status: 101, webSocket: kunde})  – Node lässt 101 sonst nicht zu (installiereGlobale ersetzt Response durch eine Unterklasse)
//   new WebSocketRequestResponsePair("ping", "pong")       – automatische Antwort, ohne den Raum zu wecken (raeume.mjs)
//
// Ablauf eines Upgrades: einstieg.mjs fragt den Worker; antwortet er mit 101 und einem Kunden dieses Moduls, schließt `ws` den Handschlag ab und
// verbinde() hängt die echte Verbindung an den Kunden. Was der Raum vorher schon gesendet hat (erste Nachricht in /ws), liegt bis dahin im Puffer.
// Die Raum-Seite meldet Nachrichten, Schließen und Fehler an den Raum, dem sie per acceptWebSocket gehört (raeume.mjs setzt dafür `raum`).
// Herzschlag: alle herzschlagMs ein Ping auf Protokollebene (Browser antworten selbst); bleibt die Antwort aus, wird die Verbindung getrennt (1006) –
// sonst zählte ein weggebrochenes Gerät (WLAN weg, ohne Schließen) für immer als verbunden.
import { serialize, deserialize } from "node:v8";
import { WebSocketServer } from "ws";

export const ANHANG_MAX = 2048;          // Bytes je Anhang (Cloudflare: 2 048)
export const NACHRICHT_MAX = 1 << 20;    // Bytes je Nachricht (Cloudflare: 1 MiB)
export const SENDEPUFFER_MAX = 4 << 20;  // Bytes, die für ein Gerät höchstens ungesendet warten (liest es nicht mehr, wird getrennt)
export const FLUT = { fensterMs: 10e3, max: 200 };   // eingehende Nachrichten je Verbindung (auch „ping“); mehr → getrennt (der Raum erfährt es als Abbruch)
export const WARTEND_MS = 30e3;          // so lange darf eine angenommene Verbindung auf den Handschlag warten, dann gilt sie als abgebrochen
const L = new WeakMap();                 // Socket (Kunde oder Raum-Seite) → gemeinsame Leitung (nicht als Eigenschaft – Object.values(pair) bleibt [Kunde, Raum-Seite])

// wie workerd auf der Server-Seite: 1000–4999 außer den reservierten 1004, 1005, 1006, 1015 (live.js schließt nach einem Fehler mit 1011)
const istCodeErlaubt = (c) => Number.isInteger(c) && c >= 1000 && c <= 4999 && c !== 1004 && c !== 1005 && c !== 1006 && c !== 1015;
const grundOk = (g) => Buffer.byteLength(g) <= 123;

class RaumSocket {
  constructor(leitung) { L.set(this, leitung); }
  get readyState() { return { wartend: 1, offen: 1, schliesst: 2, zu: 3 }[L.get(this).zustand]; }
  send(daten) {
    const l = L.get(this);
    if (l.zustand === "zu" || l.zustand === "schliesst") throw new TypeError("Die WebSocket-Verbindung ist geschlossen.");
    const d = typeof daten === "string" ? daten : daten instanceof ArrayBuffer ? Buffer.from(daten) : ArrayBuffer.isView(daten) ? Buffer.from(daten.buffer, daten.byteOffset, daten.byteLength) : String(daten);
    if (l.zustand === "wartend") { l.puffer.push(d); return; }
    if (l.echt.bufferedAmount > SENDEPUFFER_MAX) { try { l.echt.terminate(); } catch {} return; }   // das Gerät liest nicht mehr
    l.echt.send(d);
  }
  close(code, grund) {
    const c = code === undefined ? 1000 : code, g = grund === undefined ? "" : String(grund);
    if (!Number.isInteger(c) || !istCodeErlaubt(c)) throw new TypeError("Ungültiger Schließcode: " + c);
    if (!grundOk(g)) throw new TypeError("Der Schließgrund ist zu lang (höchstens 123 Bytes).");
    schliessen(L.get(this), c, g);
  }
  serializeAttachment(wert) {
    const b = serialize(wert);
    if (b.length > ANHANG_MAX) throw new RangeError("Der Anhang der WebSocket-Verbindung ist zu groß (höchstens " + ANHANG_MAX + " Bytes).");
    L.get(this).anhang = b;
  }
  deserializeAttachment() { const b = L.get(this).anhang; return b ? deserialize(b) : null; }
}
/* vom Server schließen (Raum oder Laufzeit; Raum und Laufzeit dürfen dieselben Codes – die Laufzeit nimmt 1012 „Neustart“) */
function schliessen(l, c, g) {
  if (l.zustand === "zu" || l.zustand === "schliesst") return;
  if (l.zustand === "wartend") { l.schliessen = { code: c, grund: g }; l.zustand = "schliesst"; return; }
  l.zustand = "schliesst";
  l.vomRaum = true;
  try { l.echt.close(c, g); } catch { try { l.echt.terminate(); } catch {} }
}
/* Der Kunde kommt nie zum Browser (Handschlag gescheitert, Aufrufer weg, Antwort an eine Anfrage ohne Upgrade, nach WARTEND_MS noch kein
   Handschlag): für den Raum wie ein Abbruch (1006) – nur, solange die Verbindung noch „wartend“ ist */
function abbrechenLeitung(l) {
  if (!l || l.zustand === "zu" || l.echt) return;
  const melden = l.zustand === "wartend";   // „schliesst“: der Raum hatte schon selbst geschlossen
  l.zustand = "zu"; l.puffer = [];
  if (l.raum) l.raum.zu(l.server, 1006, "", false, melden);
}
export function abbrechenWennWartend(server) { if (server instanceof RaumSocket) abbrechenLeitung(L.get(server)); }
/* für die Laufzeit beim Beenden (raeume.mjs): Code 1012, damit der Browser sich neu verbindet */
export function schliessenDurchLaufzeit(server, code = 1012, grund = "Neustart") { const l = server instanceof RaumSocket ? L.get(server) : null; if (l) schliessen(l, code, grund); }
class KundenSocket {
  constructor(leitung) { L.set(this, leitung); }
}

export class WebSocketPair {
  constructor() {
    const leitung = { zustand: "wartend", puffer: [], echt: null, anhang: null, raum: null, schliessen: null, vomRaum: false, server: null, autoZeit: null, lebt: true };
    const kunde = new KundenSocket(leitung), server = new RaumSocket(leitung);
    leitung.server = server;
    this[0] = kunde;
    this[1] = server;
  }
}
export class WebSocketRequestResponsePair {
  #request; #response;
  constructor(request, response) {
    if (typeof request !== "string" || typeof response !== "string") throw new TypeError("Anfrage und Antwort müssen Texte sein.");
    this.#request = request; this.#response = response;
  }
  get request() { return this.#request; }
  get response() { return this.#response; }
}

export const istKunde = (x) => x instanceof KundenSocket;
export const istRaumSocket = (x) => x instanceof RaumSocket;
/* für raeume.mjs: Leitung der Raum-Seite (Zustand, Marken, Raum) */
export const leitungVon = (server) => (server instanceof RaumSocket ? L.get(server) : null);

/* Response mit Status 101 und webSocket (wie Cloudflare). Alles andere verhält sich wie die eingebaute Response; instanceof erkennt auch Antworten
   aus Response.json() und fetch() (die Klassen von Node). Einmal je Prozess, vor dem Laden des Workers. */
export function installiereGlobale(g = globalThis) {
  g.WebSocketPair = WebSocketPair;
  g.WebSocketRequestResponsePair = WebSocketRequestResponsePair;
  if (g.Response && g.Response.unterricks101) return;
  const Nativ = g.Response;
  class Response extends Nativ {
    constructor(body, init) {
      const ws = init && init.webSocket != null ? init.webSocket : null;
      if (init && init.status === 101) {
        if (!istKunde(ws)) throw new RangeError("Eine Antwort mit Status 101 braucht einen WebSocket (webSocket).");
        super(null, { headers: init.headers, status: 200 });
        Object.defineProperty(this, "status", { value: 101 });
        Object.defineProperty(this, "ok", { value: false });
        Object.defineProperty(this, "statusText", { value: "Switching Protocols" });
      } else super(body, init);
      Object.defineProperty(this, "webSocket", { value: ws });
    }
    static [Symbol.hasInstance](x) { return x instanceof Nativ; }
    static get unterricks101() { return true; }
  }
  g.Response = Response;
}

/**
 * Leitungen zur echten Verbindung. leitung.raum (gesetzt von raeume.mjs beim acceptWebSocket): {nachricht(server, daten), zu(server, code, grund,
 * sauber, melden), fehler(server, err), autoAntwort() → WebSocketRequestResponsePair | null}; ohne Raum wird nichts weitergereicht. zu() kommt
 * genau einmal je angenommener Verbindung; melden = der Raum bekommt webSocketClose (der Browser hat beendet oder die Verbindung brach ab).
 */
export function erzeugeWs({ herzschlagMs = 30e3, log = console.error } = {}) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: NACHRICHT_MAX, perMessageDeflate: false, clientTracking: false });
  const offen = new Set();
  const takt = setInterval(() => {
    for (const echt of offen) {
      if (!echt._unterricksLebt) { try { echt.terminate(); } catch {} continue; }
      echt._unterricksLebt = false;
      try { echt.ping(); } catch {}
    }
  }, herzschlagMs);
  takt.unref();

  /* Handschlag abschließen und die echte Verbindung an den Kunden hängen. → Promise<boolean> (false: Verbindung kam nicht zustande – der Raum
     erfährt es als Schließen mit 1006) */
  function annehmen(req, socket, kopf, kunde) {
    const l = L.get(kunde);
    return new Promise((ok) => {
      let fertig = false;
      const nichts = () => { if (fertig) return; fertig = true; abbrechen(kunde); ok(false); };
      socket.once("close", nichts);
      try {
        wss.handleUpgrade(req, socket, kopf, (echt) => {
          socket.off("close", nichts);
          if (fertig) { try { echt.terminate(); } catch {} return; }
          fertig = true;
          verbinde(l, echt);
          ok(true);
        });
      } catch (e) { log("WebSocket-Handschlag gescheitert:", e && e.message ? e.message : String(e)); nichts(); }
    });
  }
  function verbinde(l, echt) {
    l.echt = echt;
    echt._unterricksLeitung = l;
    echt._unterricksLebt = true;
    offen.add(echt);
    echt.on("pong", () => { echt._unterricksLebt = true; });
    let fenster = 0, zahl = 0;
    echt.on("message", (daten, binaer) => {
      echt._unterricksLebt = true;
      const nun = Date.now();
      if (nun - fenster > FLUT.fensterMs) { fenster = nun; zahl = 0; }
      if (++zahl > FLUT.max) { try { echt.terminate(); } catch {} return; }   // Nachrichtenflut: trennen
      const raum = l.raum;
      if (!binaer) {
        const text = daten.toString("utf8");
        const auto = raum && raum.autoAntwort();
        if (auto && text === auto.request) { try { echt.send(auto.response); l.autoZeit = new Date(); } catch {} return; }
        if (raum && l.zustand === "offen") raum.nachricht(l.server, text);
        return;
      }
      if (raum && l.zustand === "offen") { const b = Buffer.isBuffer(daten) ? daten : Buffer.concat(daten); raum.nachricht(l.server, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); }
    });
    echt.on("error", (err) => { const raum = l.raum; if (raum && l.zustand === "offen") raum.fehler(l.server, err); });
    echt.on("close", (code, grund) => {
      offen.delete(echt);
      const warOffen = l.zustand === "offen", vomRaum = l.vomRaum;
      l.zustand = "zu"; l.puffer = [];
      // melden: nur wenn der Browser (bzw. der Abbruch) die Verbindung beendet hat – schließt der Raum oder die Laufzeit, kein webSocketClose
      if (l.raum) l.raum.zu(l.server, code, grund ? grund.toString("utf8") : "", code !== 1006, warOffen && !vomRaum);
    });
    if (l.schliessen) {   // der Raum hat schon vor dem Handschlag geschlossen
      l.vomRaum = true;
      try { echt.close(l.schliessen.code, l.schliessen.grund); } catch { try { echt.terminate(); } catch {} }
      return;
    }
    l.zustand = "offen";
    for (const d of l.puffer.splice(0)) { try { echt.send(d); } catch {} }
  }
  const abbrechen = (kunde) => abbrechenLeitung(L.get(kunde));
  function beenden() {
    clearInterval(takt);
    for (const echt of [...offen]) { try { echt.terminate(); } catch {} }
  }
  /* nur für Tests: eine nachgebildete Verbindung (EventEmitter mit send, close, terminate, ping) an den Kunden hängen */
  const verbinden = (kunde, echt) => verbinde(L.get(kunde), echt);
  return { annehmen, abbrechen, beenden, verbinden, get anzahl() { return offen.size; } };
}
