// raeume.mjs – env.LIVE der Node-Laufzeit (Paket 1.H3, ZIELBILD 3 und 4.1): die Live-Räume (worker/live.js, class LiveRoom) im selben Prozess.
// Bildet nach, worauf sich der Raum verlässt, weil Cloudflare es zusichert (LANDKARTE 7):
//
//   env.LIVE.get(env.LIVE.idFromName(lessonId)).fetch("https://live/…")   – eine Instanz je Raum (Kennung = SHA-256 des Namens, 64 Hex)
//   Warteschlange je Raum: fetch, webSocketMessage, webSocketClose, webSocketError und alarm laufen strikt nacheinander – auch über await hinweg
//     (zwischen Lesen und Schreiben liegen Datenbank-Aufrufe). Verschiedene Räume blockieren einander nicht. Ein Fehler beendet nur sein Ereignis.
//   ctx.storage: get/put/delete (einzeln, als Objekt bzw. Liste), list({prefix, start, startAfter, end, limit, reverse}), setAlarm/getAlarm/deleteAlarm.
//     Werte als strukturierte Kopie (node:v8 serialize – wie Cloudflare, nie geteilt), sofort in SQLite (raeume.sqlite, WAL, synchronous=FULL);
//     ein put/delete mit mehreren Schlüsseln ist eine Transaktion. Schlüssel: Text bis 2 048 Bytes.
//   Wecker: setAlarm ersetzt den vorigen; gespeichert und beim Start neu gestellt; überfällig → sofort. Scheitert alarm(), neuer Versuch nach 2, 4,
//     8 … Sekunden (höchstens 6, wie Cloudflare), danach verworfen (protokolliert). Stellt alarm() einen neuen Wecker, bleibt der stehen.
//   WebSockets (ws.mjs): acceptWebSocket(server, marken), getWebSockets(marke) – ohne geschlossene, auch schon während webSocketClose –, getTags,
//     setWebSocketAutoResponse („ping“ → „pong“ beantwortet die
//     Leitung selbst, ohne den Raum zu wecken), getWebSocketAutoResponseTimestamp.
//   Schlafen: ohne laufende oder wartende Arbeit wird die Instanz nach schlafNachMs entlassen – Verbindungen, Marken, Anhänge, Wecker und die
//     automatische Antwort bleiben; beim nächsten Ereignis läuft der Konstruktor neu (schlafen() erzwingt es, für Tests).
//
// Protokolliert werden nie Namen von Räumen oder Inhalte – nur Art des Ereignisses und Fehlermeldung.
import { DatabaseSync } from "node:sqlite";
import { serialize, deserialize } from "node:v8";
import { createHash } from "node:crypto";
import { leitungVon, schliessenDurchLaufzeit, abbrechenWennWartend, WARTEND_MS } from "./ws.mjs";

export const SCHLUESSEL_MAX = 2048;
export const WECKER_VERSUCHE = 6;
export const RAUM_VERBINDUNGEN_MAX = 300;   // offene WebSockets je Raum (eine Klasse samt Beamern und Wiederverbindungen); mehr → 503
export const SCHLANGE_MAX = 1000;           // wartende Ereignisse je Raum, ab denen weitere WebSocket-Nachrichten verworfen werden
const ID_RE = /^[0-9a-f]{64}$/;
const WECKER_SPANNE = 6 * 3600e3;   // längstes einzelnes setTimeout; danach neu gerechnet (Uhr verstellt, Ruhezustand)

/* Raum-Speicher öffnen (eigene Datei; ":memory:" für Tests) */
export function oeffneRaumSpeicher(pfad) {
  const db = new DatabaseSync(pfad);
  try {
    db.exec("PRAGMA busy_timeout = 5000");
    if (pfad !== ":memory:" && pfad !== "") {
      const jm = db.prepare("PRAGMA journal_mode = WAL").get();
      if (!jm || String(jm.journal_mode).toLowerCase() !== "wal") throw new Error("WAL-Modus ließ sich für den Raum-Speicher nicht einschalten");
      db.exec("PRAGMA synchronous = FULL");
    }
    db.exec(`CREATE TABLE IF NOT EXISTS raeume (id TEXT PRIMARY KEY, name TEXT) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS werte (raum TEXT NOT NULL, schluessel TEXT NOT NULL, wert BLOB NOT NULL, PRIMARY KEY (raum, schluessel)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS wecker (raum TEXT PRIMARY KEY, zeit INTEGER NOT NULL, versuche INTEGER NOT NULL DEFAULT 0) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS meta (name TEXT PRIMARY KEY, wert TEXT) WITHOUT ROWID;`);
  } catch (e) { try { db.close(); } catch {} throw e; }
  return db;
}

const schluesselOk = (k) => {
  if (typeof k !== "string") throw new TypeError("Schlüssel im Raum-Speicher müssen Texte sein.");
  if (Buffer.byteLength(k) > SCHLUESSEL_MAX) throw new RangeError("Schlüssel im Raum-Speicher: höchstens " + SCHLUESSEL_MAX + " Bytes.");
  return k;
};
const wertBytes = (v) => {
  if (v === undefined) throw new TypeError("undefined lässt sich im Raum-Speicher nicht ablegen.");
  return serialize(v);
};
const zeitpunkt = (t) => {
  const ms = t instanceof Date ? t.getTime() : t;
  if (typeof ms !== "number" || !Number.isFinite(ms)) throw new TypeError("setAlarm erwartet einen Zeitpunkt (Millisekunden oder Date).");
  return Math.floor(ms);
};

class RaumId {
  #hex; #name;
  constructor(hex, name) { this.#hex = hex; this.#name = name; }
  toString() { return this.#hex; }
  equals(o) { return !!o && String(o) === this.#hex; }
  get name() { return this.#name; }
}

/**
 * Speicher eines Raums (ctx.storage). db: aus oeffneRaumSpeicher; id: 64 Hex; wecker: {setzen(ms), loeschen()} der Raumverwaltung.
 * Alles arbeitet synchron auf SQLite und gibt Promises zurück wie Cloudflare.
 */
export function raumSpeicher(db, id, { name = null, wecker = null } = {}) {
  const q = {
    get: db.prepare("SELECT wert FROM werte WHERE raum=? AND schluessel=?"),
    put: db.prepare("INSERT INTO werte(raum, schluessel, wert) VALUES(?, ?, ?) ON CONFLICT(raum, schluessel) DO UPDATE SET wert=excluded.wert"),
    del: db.prepare("DELETE FROM werte WHERE raum=? AND schluessel=?"),
    raum: db.prepare("INSERT OR IGNORE INTO raeume(id, name) VALUES(?, ?)"),
    alarm: db.prepare("SELECT zeit FROM wecker WHERE raum=?"),
  };
  let bekannt = false;
  const merken = () => { if (!bekannt) { q.raum.run(id, name); bekannt = true; } };
  const tx = (fn) => {
    db.exec("BEGIN IMMEDIATE");
    try { const r = fn(); db.exec("COMMIT"); return r; } catch (e) { try { db.exec("ROLLBACK"); } catch {} throw e; }
  };
  const lies = (k) => { const r = q.get.get(id, k); return r ? deserialize(r.wert) : undefined; };
  const speicher = {
    async get(k) {
      if (Array.isArray(k)) {
        const out = new Map();
        for (const x of k) { schluesselOk(x); const v = lies(x); if (v !== undefined) out.set(x, v); }
        return out;
      }
      return lies(schluesselOk(k));
    },
    async put(k, v) {
      if (k !== null && typeof k === "object" && !Array.isArray(k)) {
        const eintraege = Object.entries(k).map(([a, b]) => [schluesselOk(a), wertBytes(b)]);   // erst alles prüfen und kopieren, dann schreiben
        if (!eintraege.length) return;
        tx(() => { merken(); for (const [a, b] of eintraege) q.put.run(id, a, b); });
        return;
      }
      const b = wertBytes(v);
      schluesselOk(k);
      merken();
      q.put.run(id, k, b);
    },
    async delete(k) {
      if (Array.isArray(k)) {
        k.forEach(schluesselOk);
        return tx(() => k.reduce((n, x) => n + Number(q.del.run(id, x).changes), 0));
      }
      return Number(q.del.run(id, schluesselOk(k)).changes) > 0;
    },
    async list({ prefix, start, startAfter, end, limit, reverse = false } = {}) {
      const wo = ["raum = ?"], arg = [id];
      if (prefix !== undefined) { wo.push("substr(schluessel, 1, ?) = ?"); arg.push(Array.from(String(prefix)).length, String(prefix)); }   // substr zählt Zeichen (Codepunkte)
      if (start !== undefined) { wo.push("schluessel >= ?"); arg.push(String(start)); }
      if (startAfter !== undefined) { wo.push("schluessel > ?"); arg.push(String(startAfter)); }
      if (end !== undefined) { wo.push("schluessel < ?"); arg.push(String(end)); }
      let sql = "SELECT schluessel, wert FROM werte WHERE " + wo.join(" AND ") + " ORDER BY schluessel " + (reverse ? "DESC" : "ASC");
      if (limit !== undefined) {
        if (!Number.isInteger(limit) || limit < 1) throw new RangeError("list: limit muss eine positive ganze Zahl sein.");
        sql += " LIMIT ?"; arg.push(limit);
      }
      return new Map(db.prepare(sql).all(...arg).map((r) => [r.schluessel, deserialize(r.wert)]));
    },
    async deleteAll() { tx(() => { db.prepare("DELETE FROM werte WHERE raum=?").run(id); }); if (wecker) wecker.loeschen(); },
    async getAlarm() { const r = q.alarm.get(id); return r ? Number(r.zeit) : null; },
    async setAlarm(t) { const ms = zeitpunkt(t); merken(); if (wecker) wecker.setzen(ms); else db.prepare("INSERT INTO wecker(raum, zeit) VALUES(?, ?) ON CONFLICT(raum) DO UPDATE SET zeit=excluded.zeit, versuche=0").run(id, ms); },
    async deleteAlarm() { if (wecker) wecker.loeschen(); else db.prepare("DELETE FROM wecker WHERE raum=?").run(id); },
    async sync() {},
    async transaction(fn) { return fn(speicher); },   // Ereignisse eines Raums laufen ohnehin nacheinander
  };
  return speicher;
}

/**
 * Namensraum env.LIVE. Klasse: die Raum-Klasse (LiveRoom); env: das env des Workers (wird beim Bauen eines Raums gelesen – env.LIVE darf
 * danach gesetzt werden); speicher: Pfad oder offene Datenbank; nacharbeiten: {waitUntil} für ctx.waitUntil.
 * → {idFromName, idFromString, get, starte(), schlafen(), verbindungenSchliessen(code, grund), abwarten(ms), beenden(), info()}
 */
export function erzeugeRaeume({ Klasse, env, speicher = ":memory:", log = console.error, schlafNachMs = 10e3, nacharbeiten = null, jetzt = () => Date.now() }) {
  const db = typeof speicher === "string" ? oeffneRaumSpeicher(speicher) : speicher;
  const eigeneDb = typeof speicher === "string";
  const raeume = new Map();   // Kennung → Raum (nur solange Instanz, Verbindungen oder Wecker da sind)
  const w = {
    setzen: db.prepare("INSERT INTO wecker(raum, zeit) VALUES(?, ?) ON CONFLICT(raum) DO UPDATE SET zeit=excluded.zeit, versuche=0"),
    lesen: db.prepare("SELECT zeit, versuche FROM wecker WHERE raum=?"),
    loeschen: db.prepare("DELETE FROM wecker WHERE raum=?"),
    loeschenWenn: db.prepare("DELETE FROM wecker WHERE raum=? AND zeit=?"),
    nochmal: db.prepare("UPDATE wecker SET zeit=?, versuche=? WHERE raum=? AND zeit=?"),
    alle: db.prepare("SELECT raum, zeit FROM wecker"),
  };
  let zu = false, keineVerbindungen = false, weckerAus = false;   // weckerAus: beim Beenden feuern keine neuen Wecker mehr (sie bleiben gespeichert)
  const fehlerText = (e) => String(e && e.message ? e.message : e).slice(0, 300);   // gekappt: eine Meldung soll nie lange Inhalte ins Protokoll tragen

  function raumFuer(hex, name = null) {
    let r = raeume.get(hex);
    if (r) { if (name !== null && r.name === null) r.name = name; return r; }
    r = { id: hex, name, instanz: null, schlange: Promise.resolve(), wartend: 0, sockets: [], auto: null, vorlauf: null, weckerT: null, schlafT: null, speicher: null };
    r.speicher = raumSpeicher(db, hex, { name, wecker: { setzen: (ms) => weckerSetzen(r, ms), loeschen: () => weckerLoeschen(r) } });
    raeume.set(hex, r);
    return r;
  }
  const vergessen = (r) => {
    if (r.instanz || r.wartend || r.sockets.length || r.weckerT) return;
    raeume.delete(r.id);
  };

  function ctxFuer(r) {
    const idObj = new RaumId(r.id, r.name);
    return {
      id: idObj,
      storage: r.speicher,
      acceptWebSocket(server, marken = []) {
        const l = leitungVon(server);
        if (!l) throw new TypeError("acceptWebSocket erwartet die Raum-Seite eines WebSocketPair.");
        if (l.raum) throw new TypeError("Diese WebSocket-Verbindung gehört schon zu einem Raum.");
        if (l.zustand === "zu") throw new TypeError("Diese WebSocket-Verbindung ist schon geschlossen.");
        if (!Array.isArray(marken) || marken.length > 10 || marken.some((m) => typeof m !== "string" || m.length > 256)) throw new TypeError("Ungültige Marken (höchstens 10 Texte).");
        l.marken = [...marken];
        l.raum = {
          nachricht: (s, d) => {
            if (r.wartend >= SCHLANGE_MAX) { log("Live-Raum: Warteschlange voll – WebSocket-Nachricht verworfen."); return; }
            ereignis(r, "webSocketMessage", (inst) => inst.webSocketMessage && inst.webSocketMessage(s, d)).catch(() => {});
          },
          fehler: (s, err) => ereignis(r, "webSocketError", (inst) => inst.webSocketError && inst.webSocketError(s, err)).catch(() => {}),
          zu: (s, code, grund, sauber, melden) => {
            const weg = () => { const i = r.sockets.indexOf(s); if (i >= 0) r.sockets.splice(i, 1); vergessen(r); };
            if (!melden) { weg(); return; }
            ereignis(r, "webSocketClose", (inst) => inst.webSocketClose && inst.webSocketClose(s, code, grund, sauber)).catch(() => {}).finally(weg);
          },
          autoAntwort: () => r.auto,
        };
        r.sockets.push(server);
        // kommt der Handschlag nie (der Raum oder der Worker scheiterte nach dem Annehmen), zählt die Verbindung nicht ewig mit
        setTimeout(() => abbrechenWennWartend(server), WARTEND_MS).unref();
      },
      getWebSockets(marke) {
        return r.sockets.filter((s) => { const l = leitungVon(s); return l.zustand !== "zu" && (marke === undefined || marke === null || l.marken.includes(marke)); });
      },
      getTags(ws) { const l = leitungVon(ws); if (!l || !l.raum) throw new TypeError("getTags: Diese Verbindung gehört zu keinem Raum."); return [...l.marken]; },
      setWebSocketAutoResponse(paar) { r.auto = paar || null; },
      getWebSocketAutoResponse() { return r.auto; },
      getWebSocketAutoResponseTimestamp(ws) { const l = leitungVon(ws); return l ? l.autoZeit : null; },
      waitUntil(p) {
        if (nacharbeiten) nacharbeiten.waitUntil(p);
        else Promise.resolve(p).catch((e) => log("Nacharbeit eines Live-Raums gescheitert:", fehlerText(e)));
      },
      blockConcurrencyWhile(fn) {
        const p = Promise.resolve().then(fn);
        r.vorlauf = p.then(() => {}, () => {});
        return p;
      },
      abort() {},
    };
  }
  /* Ereignis eines Raums: hinten an seine Warteschlange; die Instanz entsteht bei Bedarf (Konstruktor wie nach dem Aufwachen) */
  function ereignis(r, art, fn) {
    if (zu) return Promise.reject(new Error("Die Live-Räume sind beendet."));
    r.wartend++;
    if (r.schlafT) { clearTimeout(r.schlafT); r.schlafT = null; }
    const lauf = r.schlange.then(async () => {
      if (!r.instanz) { r.instanz = new Klasse(ctxFuer(r), env); }
      if (r.vorlauf) await r.vorlauf;
      return fn(r.instanz);
    });
    r.schlange = lauf.then(() => {}, (e) => { if (art !== "fetch") log("Live-Raum: " + art + " gescheitert:", fehlerText(e)); }).finally(() => {
      r.wartend--;
      schlafPlanen(r);
    });
    return lauf;
  }
  function schlafPlanen(r) {
    if (r.wartend || zu) return;
    if (r.schlafT) clearTimeout(r.schlafT);
    r.schlafT = setTimeout(() => { r.schlafT = null; einschlafen(r); }, schlafNachMs);
    r.schlafT.unref();
  }
  function einschlafen(r) {
    if (r.wartend) return false;
    if (r.schlafT) { clearTimeout(r.schlafT); r.schlafT = null; }
    const war = !!r.instanz;
    r.instanz = null; r.vorlauf = null;
    vergessen(r);
    return war;
  }

  // Wecker
  function weckerSetzen(r, ms) { w.setzen.run(r.id, ms); weckerPlanen(r); }
  function weckerLoeschen(r) { w.loeschen.run(r.id); if (r.weckerT) { clearTimeout(r.weckerT); r.weckerT = null; } vergessen(r); }
  function weckerPlanen(r) {
    if (r.weckerT) { clearTimeout(r.weckerT); r.weckerT = null; }
    if (zu || weckerAus) return;
    const z = w.lesen.get(r.id);
    if (!z) { vergessen(r); return; }
    const warte = Math.max(0, Math.min(WECKER_SPANNE, Number(z.zeit) - jetzt()));
    r.weckerT = setTimeout(() => { r.weckerT = null; weckerFaellig(r); }, warte);
    r.weckerT.unref();
  }
  function weckerFaellig(r) {
    if (zu || weckerAus) return;
    const z = w.lesen.get(r.id);
    if (!z) { vergessen(r); return; }
    const zeit = Number(z.zeit), versuche = Number(z.versuche);
    if (zeit > jetzt()) { weckerPlanen(r); return; }
    ereignis(r, "alarm", async (inst) => {
      const nun = w.lesen.get(r.id);
      if (!nun || Number(nun.zeit) !== zeit) return;   // inzwischen neu gestellt oder gelöscht
      if (typeof inst.alarm === "function") await inst.alarm({ retryCount: versuche, isRetry: versuche > 0 });
      w.loeschenWenn.run(r.id, zeit);   // hat alarm() einen neuen Wecker gestellt, bleibt der
    }).then(() => weckerPlanen(r), (e) => {
      if (zu) return;
      if (versuche + 1 > WECKER_VERSUCHE) {
        log("Live-Raum: Wecker nach " + WECKER_VERSUCHE + " Wiederholungen verworfen:", fehlerText(e));
        w.loeschenWenn.run(r.id, zeit);
      } else w.nochmal.run(jetzt() + 2000 * 2 ** versuche, versuche + 1, r.id, zeit);
      weckerPlanen(r);
    });
  }

  const ns = {
    idFromName(name) {
      const n = String(name);
      return new RaumId(createHash("sha256").update("unterricks-live|" + n).digest("hex"), n);
    },
    idFromString(hex) {
      const s = String(hex).toLowerCase();
      if (!ID_RE.test(s)) throw new TypeError("Ungültige Kennung eines Live-Raums.");
      return new RaumId(s, null);
    },
    get(id) {
      const hex = String(id);
      if (!ID_RE.test(hex)) throw new TypeError("Ungültige Kennung eines Live-Raums.");
      const name = id instanceof RaumId ? id.name : null;
      return {
        id,
        name,
        fetch: async (eingabe, init) => {
          const request = eingabe instanceof Request && init === undefined ? eingabe : new Request(eingabe, init);
          const upgrade = (request.headers.get("upgrade") || "").toLowerCase() === "websocket";
          if (upgrade && keineVerbindungen) return new Response("Der Server startet neu.", { status: 503 });
          const r = raumFuer(hex, name);
          if (upgrade && r.sockets.length >= RAUM_VERBINDUNGEN_MAX) { vergessen(r); return new Response("Zu viele Verbindungen zu diesem Raum.", { status: 503 }); }
          return ereignis(r, "fetch", (inst) => inst.fetch(request));
        },
      };
    },
    /* Räume mit gespeicherten Schlüsseln eines dieser Vorsätze (Paket 4.H7: Prüfwerte) → Kennungen */
    mitVorsatz(vorsaetze) {
      const q = db.prepare("SELECT DISTINCT raum FROM werte WHERE substr(schluessel, 1, ?) = ?");
      return [...new Set(vorsaetze.flatMap((v) => q.all(v.length, v).map((z) => z.raum)))];
    },
    /* beim Start: gespeicherte Wecker neu stellen (überfällige feuern sofort) */
    starte() { for (const z of w.alle.all()) weckerPlanen(raumFuer(z.raum)); },
    /* alle Instanzen ohne laufende Arbeit sofort entlassen (Tests; sonst nach schlafNachMs) → Zahl der entlassenen */
    schlafen() { let n = 0; for (const r of [...raeume.values()]) if (einschlafen(r)) n++; return n; },
    /* Beenden, Schritt 1: keine neuen Verbindungen; offene mit code schließen (der Browser verbindet sich neu) */
    verbindungenSchliessen(code = 1012, grund = "Neustart") {
      keineVerbindungen = true;
      // keine neuen Wecker mehr: ein alarm() soll nicht starten, während die Laufzeit abschaltet (der Wecker bleibt gespeichert und feuert nach dem Start)
      weckerAus = true;
      for (const r of raeume.values()) if (r.weckerT) { clearTimeout(r.weckerT); r.weckerT = null; }
      for (const r of raeume.values()) for (const s of [...r.sockets]) {
        const l = leitungVon(s);
        if (l && l.zustand !== "zu") schliessenDurchLaufzeit(s, code, grund);
      }
    },
    /* Beenden, Schritt 2: laufende Raum-Arbeit höchstens ms abwarten → true = alles fertig */
    async abwarten(ms) {
      const offen = [...raeume.values()].filter((r) => r.wartend).map((r) => r.schlange);
      if (!offen.length) return true;
      let t;
      const fertig = await Promise.race([Promise.allSettled(offen).then(() => true), new Promise((ok) => { t = setTimeout(() => ok(false), ms); })]);
      clearTimeout(t);
      return fertig;
    },
    /* Beenden, Schritt 3: Zeitgeber weg, Speicher schließen */
    beenden() {
      zu = true;
      for (const r of raeume.values()) {
        if (r.weckerT) clearTimeout(r.weckerT);
        if (r.schlafT) clearTimeout(r.schlafT);
      }
      raeume.clear();
      if (eigeneDb) { try { db.close(); } catch {} }
    },
    info() {
      const rs = [...raeume.values()];
      return { raeume: rs.length, wach: rs.filter((r) => r.instanz).length, verbindungen: rs.reduce((n, r) => n + r.sockets.length, 0) };
    },
    get db() { return db; },
  };
  return ns;
}
