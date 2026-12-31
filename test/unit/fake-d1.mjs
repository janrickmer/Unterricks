// D1 und R2 für Unit-Tests des Workers. D1 ist der Adapter der Node-Laufzeit (server/laufzeit/datenbank.mjs, Paket 1.H2) mit einer Datenbank im
// Arbeitsspeicher – dieselbe Umsetzung wie auf dem Server (Stapel als Transaktion, meta.changes, meta.size_after, Fehlertexte wie D1).
// Keine *.test-Datei: wird von den Tests importiert. counter.n zählt die Anweisungen (eine Anweisung in einem batch zählt einzeln);
// counter.sizeAfter = Zahl setzt meta.size_after fest (z. B. eine fast volle Datenbank), null lässt es weg (ältere Laufzeit ohne das Feld).
import { SCHEMA, COLUMNS, INDEXES } from "../../worker/db.js";
import { oeffneDatenbank } from "../../server/laufzeit/datenbank.mjs";

export function fakeD1() {
  return oeffneDatenbank(":memory:", { zaehler: { n: 0 } });
}

/* R2 im Arbeitsspeicher (m: Schlüssel → Bytes, at: Zeitpunkt des Hochladens, ct: Inhaltstyp). Erfüllt denselben Vertrag wie der Datei-Adapter der
   Node-Laufzeit (server/laufzeit/dateien.mjs) – test/unit/server-dateien.test.mjs prüft beide gegen dieselben Erwartungen: Körper als Datenstrom,
   size = ganze Größe auch mit range, list mit prefix/limit/cursor/truncated in der Reihenfolge der UTF-8-Bytes. */
export function fakeR2() {
  const m = new Map(), at = new Map(), ct = new Map();
  const bytesOf = async (v) => (v instanceof Uint8Array ? v : v == null ? new Uint8Array(0) : new Uint8Array(await new Response(v).arrayBuffer()));
  const meta = (k) => { const b = m.get(k), t = ct.get(k); return { key: k, size: b.length, uploaded: new Date(at.get(k) || 0), httpMetadata: t ? { contentType: t } : {}, customMetadata: {} }; };
  const stream = (b) => new ReadableStream({ start(c) { if (b.length) c.enqueue(b.slice()); c.close(); } });
  const byteOrder = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b));
  return { m, at, ct,
    put: async (k, v, o) => {
      const b = await bytesOf(v);
      m.set(k, b); at.set(k, Date.now());
      const t = o && o.httpMetadata && o.httpMetadata.contentType;
      if (t) ct.set(k, t); else ct.delete(k);
      return meta(k);
    },
    get: async (k, o) => {
      if (!m.has(k)) return null;
      const all = m.get(k), r = o && o.range;
      let part = all, range;
      if (r) {
        if (r.suffix !== undefined) { part = all.slice(Math.max(0, all.length - r.suffix)); range = { suffix: r.suffix }; }
        else { const off = r.offset || 0; if (off > all.length) throw new RangeError("Ungültiger Bereich."); part = all.slice(off, off + (r.length ?? all.length)); range = { offset: off, length: part.length }; }
      }
      let used = false;
      const read = async () => { if (used) throw new TypeError("Der Körper wurde schon gelesen."); used = true; return part.slice(); };
      return { ...meta(k), body: stream(part), range, get bodyUsed() { return used; },
        text: async () => new TextDecoder().decode(await read()), arrayBuffer: async () => (await read()).buffer, bytes: read, json: async () => JSON.parse(new TextDecoder().decode(await read())) };
    },
    head: async (k) => (m.has(k) ? meta(k) : null),
    delete: async (k) => { for (const x of Array.isArray(k) ? k : [k]) { m.delete(x); at.delete(x); ct.delete(x); } },
    list: async ({ prefix = "", limit = 1000, cursor } = {}) => {
      const after = cursor ? Buffer.from(String(cursor), "base64url").toString("utf8") : null;
      const keys = [...m.keys()].filter((k) => k.startsWith(prefix) && (after === null || byteOrder(k, after) > 0)).sort(byteOrder);
      const n = Math.min(1000, Math.max(1, limit)), objects = keys.slice(0, n).map(meta), truncated = keys.length > n;
      return { objects, truncated, delimitedPrefixes: [], ...(truncated ? { cursor: Buffer.from(objects[objects.length - 1].key, "utf8").toString("base64url") } : {}) };
    } };
}

// frisches Schema direkt anlegen (ensureSchema merkt sich das Anlegen je Isolate)
export function schema(db) {
  for (const q of SCHEMA) db.raw.exec(q);
  for (const [t, col, def] of COLUMNS) db.raw.exec("ALTER TABLE " + t + " ADD COLUMN " + col + " " + def);
  for (const q of INDEXES) db.raw.exec(q);
}

// Kontext wie im Worker (c.db, c.env, c.now)
export function fakeCtx(extraEnv = {}) {
  const db = fakeD1();
  schema(db);
  return { db, now: Date.now(), env: { DB: db, FILES: fakeR2(), SETTINGS_SECRET: "nur-test-geheimnis-fake", ...extraEnv } };
}
