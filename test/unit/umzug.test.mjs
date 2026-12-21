// Paket 1.H7 – Nur-Lese-Export für den Umzug (worker/umzug.js): Signatur (gültig, abgelaufen, anderer Pfad/Abfrage/Schlüssel/Methode),
// Antwort wie eine unbekannte Route ohne jeden Datenbankzugriff, Ablaufdatum, Seiten der Tabellen, Ausnahmen (KI-Schlüssel, locks,
// geöffnete Werte), Dateien, Raum-Export und „der Export ändert nichts“. Läuft auf dem Altsystem und auf umbau gleich.
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { readFileSync } from "node:fs";
import { createHash, generateKeyPairSync, sign, createPublicKey, diffieHellman, hkdfSync, createDecipheriv } from "node:crypto";
register("data:text/javascript," + encodeURIComponent('export async function resolve(s, c, n) { return s === "cloudflare:workers" ? { url: "data:text/javascript," + encodeURIComponent("export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }"), shortCircuit: true } : n(s, c); }'));

const UZ = await import("../../worker/umzug.js");
const { fakeCtx } = await import("./fake-d1.mjs");
const { LiveRoom } = await import("../../worker/live.js");
const { sealSecret, openSecret } = await import("../../worker/lib.js");
const worker = (await import("../../worker/index.js")).default;

const GEHEIM = "umzug-test-geheimnis-123";
const roh = (k) => Buffer.from(k.export({ format: "jwk" }).x, "base64url");
function paar(typ) { const { privateKey, publicKey } = generateKeyPairSync(typ); return { privateKey, oeffentlich: roh(publicKey).toString("base64") }; }
const SIG = paar("ed25519"), VER = paar("x25519"), FREMD = paar("ed25519");
const KEYS = { signatur: SIG.oeffentlich, verschluesselung: VER.oeffentlich };
const route = UZ.umzugRoute(KEYS);
const finger = (b64) => createHash("sha256").update(Buffer.from(b64, "base64")).digest("hex").slice(0, 16).match(/.{4}/g).join(" ");

/* R2 im Arbeitsspeicher mit dem, was der Export braucht: etag (MD5), httpMetadata, list mit cursor/truncated, get mit range. Zählt Aufrufe. */
function r2() {
  const m = new Map(), calls = { n: 0, schreib: 0 };
  const meta = (k) => { const o = m.get(k); return { key: k, size: o.b.length, etag: createHash("md5").update(o.b).digest("hex"), uploaded: new Date(o.at), httpMetadata: o.t ? { contentType: o.t } : {} }; };
  return { m, calls,
    put: async (k, b, o) => { calls.schreib++; m.set(k, { b: Buffer.from(b), at: 1700000000000 + m.size, t: o && o.httpMetadata && o.httpMetadata.contentType }); },
    get: async (k, o) => { calls.n++; if (!m.has(k)) return null; const all = m.get(k).b, off = (o && o.range && o.range.offset) || 0, part = all.subarray(off);
      return { ...meta(k), body: new ReadableStream({ start(c) { c.enqueue(new Uint8Array(part)); c.close(); } }) }; },
    list: async ({ limit = 1000, cursor } = {}) => { calls.n++; const keys = [...m.keys()].sort(), start = cursor ? keys.indexOf(Buffer.from(cursor, "base64url").toString()) + 1 : 0;
      const sl = keys.slice(start, start + limit), truncated = start + limit < keys.length;
      return { objects: sl.map(meta), truncated, ...(truncated ? { cursor: Buffer.from(sl[sl.length - 1]).toString("base64url") } : {}) }; },
    delete: async () => { calls.schreib++; } };
}
/* Live-Räume: echte LiveRoom mit einem Speicher, der list({startAfter, limit}) und getAlarm kann; zählt Schreibzugriffe */
function raeume(env) {
  const map = new Map(), schreib = { n: 0 };
  const speicher = () => {
    const data = new Map(); let alarm = null;
    return { data, set alarm(v) { alarm = v; },
      get: async (k) => (Array.isArray(k) ? new Map(k.filter((x) => data.has(x)).map((x) => [x, structuredClone(data.get(x))])) : data.has(k) ? structuredClone(data.get(k)) : undefined),
      put: async (k, v) => { schreib.n++; if (typeof k === "object") for (const [a, b] of Object.entries(k)) data.set(a, structuredClone(b)); else data.set(k, structuredClone(v)); },
      delete: async () => { schreib.n++; return true; },
      setAlarm: async () => { schreib.n++; },
      getAlarm: async () => alarm,
      list: async ({ prefix = "", startAfter, limit = Infinity } = {}) => {
        const keys = [...data.keys()].filter((k) => k.startsWith(prefix) && (startAfter === undefined || k > startAfter)).sort().slice(0, limit);
        return new Map(keys.map((k) => [k, structuredClone(data.get(k))]));
      } };
  };
  const ns = { schreib, speicherVon: (id) => { if (!map.has(id)) { const s = speicher(); map.set(id, { s, room: new LiveRoom({ storage: s, setWebSocketAutoResponse() {}, getWebSockets: () => [], acceptWebSocket() {}, getTags: () => [] }, env) }); } return map.get(id).s; },
    idFromName: (n) => "id:" + n, get: (id) => ({ fetch: async (u, init) => { ns.speicherVon(id); return map.get(id).room.fetch(new Request(u, init)); } }) };
  return ns;
}

const HEUTE = Date.UTC(2026, 11, 21, 10, 0, 0);
function ctx() {
  const c = fakeCtx({ SETTINGS_SECRET: GEHEIM });
  c.env.FILES = r2();
  c.env.LIVE = raeume(c.env);
  c.now = HEUTE;
  return c;
}
function signiert(pfad, { zeit = HEUTE, schluessel = SIG.privateKey, methode = "GET", signierePfad, signiereMethode, signiereHost } = {}) {
  const u = new URL("https://unterricks.test" + pfad), z = String(Math.floor(zeit / 1000));
  const su = new URL((signiereHost ? "https://" + signiereHost : "https://unterricks.test") + (signierePfad || pfad));
  const s = sign(null, Buffer.from(UZ.signaturText(signiereMethode || methode, su.host, su.pathname, su.search, z)), schluessel).toString("base64url");
  return new Request(u, { method: methode, headers: { "X-Umzug-Zeit": z, "X-Umzug-Signatur": s } });
}
async function ruf(c, req) {
  const rest = /^\/api\/umzug\/(.*)$/.exec(new URL(req.url).pathname)[1];
  return route({ request: req, env: c.env, db: c.env.DB, now: c.now, ip: "local", waitUntil() {} }, rest);
}
const ausJson = async (res) => { assert.equal(res.status, 200, await res.clone().text()); return res.json(); };
async function gleichUnbekannt(res, label) {
  const ref = await worker.fetch(new Request("https://unterricks.test/api/gibt-es-nicht"), ctx().env, { waitUntil() {} });
  assert.equal(res.status, 404, label);
  assert.deepEqual([...res.headers].sort(), [...ref.headers].sort(), label + ": Kopfzeilen");
  assert.equal(await res.text(), await ref.text(), label + ": Körper");
}
// Zugriffe auf Datenbank, Dateien und Räume zählen (für „unsigniert → kein Datenbankzugriff“)
function zaehlend(c) {
  const z = { db: 0, r2: 0, live: 0 }, db = c.env.DB;
  c.env.DB = new Proxy(db, { get: (t, p) => (typeof t[p] === "function" ? (...a) => { z.db++; return t[p](...a); } : t[p]) });
  const f = c.env.FILES; c.env.FILES = new Proxy(f, { get: (t, p) => (typeof t[p] === "function" ? (...a) => { z.r2++; return t[p](...a); } : t[p]) });
  const l = c.env.LIVE; c.env.LIVE = new Proxy(l, { get: (t, p) => (typeof t[p] === "function" ? (...a) => { z.live++; return t[p](...a); } : t[p]) });
  return z;
}
// geöffnete Werte wieder aufmachen (so macht es der neue Server)
function oeffne(u, kontext, privat = VER.privateKey) {
  const [v, eph, iv, ct] = u.split(".");
  assert.equal(v, "u1");
  const pub = createPublicKey({ key: { kty: "OKP", crv: "X25519", x: eph }, format: "jwk" });
  const key = Buffer.from(hkdfSync("sha256", diffieHellman({ privateKey: privat, publicKey: pub }), Buffer.from(eph, "base64url"), Buffer.from("unterricks-umzug/v1 umschlag"), 32));
  const b = Buffer.from(ct, "base64url"), d = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
  d.setAAD(Buffer.from(kontext)); d.setAuthTag(b.subarray(b.length - 16));
  return Buffer.concat([d.update(b.subarray(0, b.length - 16)), d.final()]).toString("utf8");
}

const KI_SCHLUESSEL = "gsk_umzugTestSchluessel0123456789";
async function testdaten(c) {
  const db = c.env.DB.raw;
  db.prepare("INSERT INTO settings (key, value) VALUES ('ai', ?)").run(JSON.stringify({ keys: { groq: await sealSecret(GEHEIM, KI_SCHLUESSEL) }, custom: { base: "" }, tasks: { planning: { provider: "groq", model: "m" } }, fallbacks: [] }));
  db.prepare("INSERT INTO settings (key, value) VALUES ('mcp', ?)").run(JSON.stringify({ hash: "a".repeat(64), createdAt: 1 }));
  db.prepare("INSERT INTO teacher (id, username, salt, iterations, auth_hash, created_at, updated_at) VALUES (1, 'lehrkraft', 's', 600000, 'h', 1, 1)").run();
  db.prepare("INSERT INTO locks (k, fails, window_start, locked_until) VALUES ('t:unknown', 2, 1, 2)").run();
  const tok = "ElternTokenErfunden0123456789abc";
  db.prepare("INSERT INTO lessons (id, subject, klass, title, code, created_at, updated_at, parent_hash, parent_sealed) VALUES ('aaaaaaaaaaaaaaaa', 'gs', '1a', 'Erfunden', 'ABC234', 1, 2, 'h', ?)").run(await sealSecret(GEHEIM, tok));
  db.prepare("INSERT INTO lessons (id, subject, klass, title, code, created_at, updated_at, parent_sealed) VALUES ('bbbbbbbbbbbbbbbb', 'gs', '1a', 'Kaputt', 'ABC235', 1, 2, 'kein.siegel')").run();
  db.prepare("INSERT INTO colleague_links (id, token_hash, sealed, scope, target, name, created_at) VALUES ('k1', 'th', ?, 'lesson', 'aaaaaaaaaaaaaaaa', 'Kollegin', 1)").run(await sealSecret(GEHEIM, "KollegiumTokenErfunden012345678"));
  const ins = db.prepare("INSERT INTO chat (lesson_id, role, content, created_at) VALUES ('aaaaaaaaaaaaaaaa', 'user', ?, ?)");
  for (let i = 0; i < 300; i++) ins.run("x".repeat(2000) + i, i);
  ins.run("Groß ".repeat(80000), 999);   // eine Zeile über SEITE_BYTES: steht allein auf ihrer Seite
  await c.env.FILES.put("l/aaaaaaaaaaaaaaaa/f/f1", Buffer.from("Hallo Datei"), { httpMetadata: { contentType: "text/plain" } });
  await c.env.FILES.put("b/x.pdf", Buffer.alloc(70000, 7), { httpMetadata: { contentType: "application/pdf" } });
  const s = c.env.LIVE.speicherVon("id:aaaaaaaaaaaaaaaa");
  s.data.set("state", { active: true, slide: 3, pages: 9 });
  s.data.set("polls", { p1: { q: "Frage?", open: true } });
  s.data.set("pv:p1", ["voterA", "voterB"]);
  for (let i = 0; i < 250; i++) s.data.set("tafel:" + String(i).padStart(4, "0"), { slides: [], photos: [{ n: i, v: 1 }] });
  s.alarm = HEUTE + 60e3;
  c.env.LIVE.schreib.n = 0;
  return { tok };
}

test("Umzug: im Code stehen genau zwei Schlüssel-Konstanten – die der Statusseite des neuen Servers", async () => {
  const src = readFileSync(new URL("../../worker/umzug.js", import.meta.url), "utf8");
  const k = [...src.matchAll(/^const (\w+) = "([A-Za-z0-9+/]{43}=)";/gm)];
  assert.equal(k.length, 2);
  assert.deepEqual(k.map((m) => m[1]), ["SIGNATUR_SCHLUESSEL", "VERSCHLUESSELUNG_SCHLUESSEL"]);
  assert.equal([...src.matchAll(/[A-Za-z0-9+/]{43}=/g)].length, 2, "kein weiterer Schlüssel im Text");
  assert.equal(await UZ.fingerabdruck(k[0][2]), "c86f e423 d4e5 359f");
  assert.equal(await UZ.fingerabdruck(k[1][2]), "c3f9 51ae 5503 2389");
  assert.notEqual(k[0][2], k[1][2]);
});

test("Umzug: ohne gültige Signatur dieselbe Antwort wie eine unbekannte Route – und kein Zugriff auf Datenbank, Dateien, Räume", async () => {
  const c = ctx(); await testdaten(c);
  const z = zaehlend(c);
  const env = c.env;
  for (const [label, req] of [
    ["ohne Kopfzeilen", new Request("https://unterricks.test/api/umzug/stand")],
    ["Tabelle ohne Signatur", new Request("https://unterricks.test/api/umzug/tabelle/lessons")],
    ["POST", new Request("https://unterricks.test/api/umzug/stand", { method: "POST" })],
    ["HEAD", new Request("https://unterricks.test/api/umzug/stand", { method: "HEAD" })],
    ["DELETE", new Request("https://unterricks.test/api/umzug/raum/aaaaaaaaaaaaaaaa", { method: "DELETE" })],
    ["PROPFIND", new Request("https://unterricks.test/api/umzug/datei?schluessel=b/x.pdf", { method: "PROPFIND" })],
    ["fremde Signatur", signiert("/api/umzug/stand", { schluessel: FREMD.privateKey })],
    ["Unsinn in den Kopfzeilen", new Request("https://unterricks.test/api/umzug/stand", { headers: { "X-Umzug-Zeit": "abc", "X-Umzug-Signatur": "x".repeat(86) } })],
  ]) {
    const res = await worker.fetch(req, env, { waitUntil() {} });
    if (label === "HEAD") { assert.equal(res.status, 404); continue; }
    await gleichUnbekannt(res, label);
  }
  assert.deepEqual(z, { db: 0, r2: 0, live: 0 });
});

test("Umzug: Signatur gilt nur für diese Methode, diesen Host, diesen Pfad, diese Abfrage, diesen Schlüssel und wenige Minuten", async () => {
  const c = ctx(); await testdaten(c);
  assert.equal((await ausJson(await ruf(c, signiert("/api/umzug/stand")))).ok, true);
  const z = zaehlend(c);
  const faelle = [
    ["abgelaufen (6 min alt)", signiert("/api/umzug/stand", { zeit: HEUTE - 6 * 60e3 })],
    ["aus der Zukunft (6 min)", signiert("/api/umzug/stand", { zeit: HEUTE + 6 * 60e3 })],
    ["anderer Host (weitergereichte Abfrage)", signiert("/api/umzug/stand", { signiereHost: "unterricks.example" })],
    ["anderer Port", signiert("/api/umzug/stand", { signiereHost: "unterricks.test:8443" })],
    ["anderer Pfad", signiert("/api/umzug/tabelle/teacher", { signierePfad: "/api/umzug/stand" })],
    ["veränderte Abfrage", signiert("/api/umzug/tabelle/chat?nach=5", { signierePfad: "/api/umzug/tabelle/chat?nach=0" })],
    ["angehängte Abfrage", signiert("/api/umzug/stand?x=1", { signierePfad: "/api/umzug/stand" })],
    ["anderer Schlüssel", signiert("/api/umzug/stand", { schluessel: FREMD.privateKey })],
    ["andere Methode", signiert("/api/umzug/stand", { methode: "POST", signiereMethode: "GET" })],
    ["POST, signiert als POST", signiert("/api/umzug/stand", { methode: "POST" })],
  ];
  for (const [label, req] of faelle) await gleichUnbekannt(await ruf(c, req), label);
  assert.deepEqual(z, { db: 0, r2: 0, live: 0 }, "keine Prüfung erreicht die Daten");
  // knapp innerhalb der Frist gilt sie
  assert.equal((await ruf(c, signiert("/api/umzug/stand", { zeit: HEUTE - 4 * 60e3 }))).status, 200);
});

test("Umzug: nach dem Ablaufdatum antwortet jede Umzugs-Route wie eine unbekannte (vorgestellte Uhr)", async () => {
  const c = ctx(); await testdaten(c);
  c.now = UZ.UMZUG_ABLAUF - 1;
  assert.equal((await ruf(c, signiert("/api/umzug/stand", { zeit: c.now }))).status, 200, "am 28.02.2027 noch");
  for (const t of [UZ.UMZUG_ABLAUF, UZ.UMZUG_ABLAUF + 86400e3 * 400]) {
    c.now = t;
    const z = zaehlend(c);
    for (const p of ["/api/umzug/stand", "/api/umzug/tabelle/lessons", "/api/umzug/dateien", "/api/umzug/datei?schluessel=b%2Fx.pdf", "/api/umzug/raum/aaaaaaaaaaaaaaaa"])
      await gleichUnbekannt(await ruf(c, signiert(p, { zeit: t })), "abgelaufen " + p);
    assert.deepEqual(z, { db: 0, r2: 0, live: 0 });
  }
  assert.equal(new Date(UZ.UMZUG_ABLAUF).toISOString(), "2027-02-28T23:00:00.000Z");
});

test("Umzug: stand – Zählungen, Fingerabdrücke der eingebauten Schlüssel, Dateien, eingefroren; ohne locks", async () => {
  const c = ctx(); await testdaten(c);
  const s = await ausJson(await ruf(c, signiert("/api/umzug/stand")));
  assert.deepEqual(s.schluessel, { signatur: finger(SIG.oeffentlich), verschluesselung: finger(VER.oeffentlich) });
  assert.equal(s.eingefroren, false);
  assert.equal(s.tabellen.chat.zeilen, 301);
  assert.equal(s.tabellen.lessons.zeilen, 2);
  assert.equal(s.tabellen.locks, undefined, "locks wird nicht geliefert – auch nicht gezählt");
  assert.ok(s.tabellen.chat.bytes > 600000 && Number.isFinite(s.tabellen.chat.fp));
  assert.equal(s.sequenzen.chat, 301);
  assert.deepEqual(s.dateien, { anzahl: 2, bytes: 70011, vollstaendig: true });
  c.env.UMZUG_EINGEFROREN = "ja";
  assert.equal((await ausJson(await ruf(c, signiert("/api/umzug/stand")))).eingefroren, true);
  // der Prüfwert bemerkt eine Änderung gleicher Länge (Zeitstempel), ein Lesen ändert ihn nicht
  const fp = (await ausJson(await ruf(c, signiert("/api/umzug/stand")))).tabellen.lessons.fp;
  assert.equal((await ausJson(await ruf(c, signiert("/api/umzug/stand")))).tabellen.lessons.fp, fp);
  c.env.DB.raw.prepare("UPDATE lessons SET updated_at = 3 WHERE id = 'aaaaaaaaaaaaaaaa'").run();
  assert.notEqual((await ausJson(await ruf(c, signiert("/api/umzug/stand")))).tabellen.lessons.fp, fp);
  c.env.DB.raw.prepare("UPDATE lessons SET title = 'Erfundem' WHERE id = 'aaaaaaaaaaaaaaaa'").run();
  assert.notEqual((await ausJson(await ruf(c, signiert("/api/umzug/stand")))).tabellen.lessons.fp, fp);
});

test("Umzug: Spaltennamen aus dem Schema-Text stimmen für jede Tabelle mit PRAGMA table_info überein", () => {
  const c = ctx(), db = c.env.DB.raw;
  for (const { name, sql } of db.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table'").all()) {
    if (name.startsWith("sqlite_")) continue;
    assert.deepEqual(UZ.spaltenAusSql(sql), db.prepare("PRAGMA table_info(\"" + name + "\")").all().map((r) => r.name), name);
  }
  assert.deepEqual(UZ.spaltenAusSql('CREATE TABLE t (a TEXT DEFAULT \'x,y\', "b c" INT CHECK(b > 0), [d] TEXT, PRIMARY KEY (a, d))'), ["a", "b c", "d"]);
});

async function alleSeiten(c, name) {
  const seiten = [];
  let nach = 0;
  for (;;) {
    const p = await ausJson(await ruf(c, signiert("/api/umzug/tabelle/" + name + (nach ? "?nach=" + nach : ""))));
    seiten.push(p);
    if (p.weiter === null) return seiten;
    assert.ok(p.weiter > nach); nach = p.weiter;
  }
}

test("Umzug: Tabellen seitenweise nach rowid – jede Zeile genau einmal, Seiten begrenzt, große Zeile allein", async () => {
  const c = ctx(); await testdaten(c);
  const seiten = await alleSeiten(c, "chat");
  const zeilen = seiten.flatMap((p) => p.zeilen);
  assert.equal(zeilen.length, 301);
  assert.deepEqual(zeilen.map((z) => z[0]), Array.from({ length: 301 }, (_, i) => i + 1));
  const sp = seiten[0].spalten, ci = sp.indexOf("content") + 1;
  assert.equal(zeilen[5][ci], "x".repeat(2000) + 5);
  for (const p of seiten) {
    const b = p.zeilen.reduce((s, z) => s + Buffer.byteLength(String(z[ci])), 0);
    assert.ok(p.zeilen.length === 1 || b <= UZ.SEITE_BYTES, "Seite zu groß: " + b);
  }
  assert.ok(seiten.length >= 4);
  assert.equal(seiten.at(-1).zeilen.length, 1, "die große Zeile steht allein");
  // leere Tabelle, unbekannte Tabelle, locks
  assert.deepEqual((await ausJson(await ruf(c, signiert("/api/umzug/tabelle/free_days")))).zeilen, []);
  await gleichUnbekannt(await ruf(c, signiert("/api/umzug/tabelle/gibtsnicht")), "unbekannte Tabelle");
  await gleichUnbekannt(await ruf(c, signiert("/api/umzug/tabelle/locks")), "locks");
  await gleichUnbekannt(await ruf(c, signiert("/api/umzug/tabelle/sqlite_master")), "sqlite_master");
});

test("Umzug: Ausnahmen – KI-Schlüssel nie geliefert; Eltern- und Kollegiums-Link geöffnet und für den neuen Server verschlüsselt", async () => {
  const c = ctx(); const { tok } = await testdaten(c);
  const settings = (await alleSeiten(c, "settings")).flatMap((p) => p.zeilen);
  const ai = JSON.parse(settings.find((z) => z[1] === "ai")[2]);
  assert.equal(ai.keys, undefined);
  assert.deepEqual(ai, { tasks: { planning: { provider: "groq", model: "m" } }, fallbacks: [] }, "nur Dienst und Modell bleiben");
  // nur ausdrücklich Erlaubtes: keine Adresse eines eigenen Dienstes, keine später dazukommenden Felder, kein Nicht-Text
  assert.equal(UZ.ohneSchluessel(JSON.stringify({ keys: { groq: "x" }, custom: { base: "https://k:geheim@ki.example", key: "y" }, neu: { key: "z" },
    tasks: { planning: { provider: "custom", model: "m", key: "w" }, "x y": { provider: "a", model: "b" } }, fallbacks: [{ provider: "groq", model: "n", token: "v" }, "frei"] })),
  JSON.stringify({ tasks: { planning: { provider: "custom", model: "m" } }, fallbacks: [{ provider: "groq", model: "n" }] }));
  for (const v of [new Uint8Array([123, 125]), null, 5, "[1]", "kaputt", "\"text\""]) assert.equal(UZ.ohneSchluessel(v), "{}", String(v));
  assert.equal(JSON.parse(settings.find((z) => z[1] === "mcp")[2]).hash, "a".repeat(64), "Hashes unverändert");
  const les = (await alleSeiten(c, "lessons"))[0];
  const ps = les.spalten.indexOf("parent_sealed") + 1, ph = les.spalten.indexOf("parent_hash") + 1;
  const [a, b] = les.zeilen;
  assert.equal(a[ph], "h");
  assert.equal(oeffne(a[ps].umzug, UZ.umschlagKontext("lessons", "parent_sealed", a[0])), tok);
  assert.throws(() => oeffne(a[ps].umzug, UZ.umschlagKontext("lessons", "parent_sealed", 99)), "an Zeile und Spalte gebunden");
  assert.throws(() => oeffne(a[ps].umzug, UZ.umschlagKontext("lessons", "parent_sealed", a[0]), paar("x25519").privateKey), "nur der neue Server kann öffnen");
  assert.deepEqual(b[ps], { umzug: null, fehler: "nicht_lesbar" });
  const kl = (await alleSeiten(c, "colleague_links"))[0];
  assert.equal(oeffne(kl.zeilen[0][kl.spalten.indexOf("sealed") + 1].umzug, UZ.umschlagKontext("colleague_links", "sealed", kl.zeilen[0][0])), "KollegiumTokenErfunden012345678");
});

test("Umzug: Dateien – Liste in Seiten, unveränderter Datenstrom, Fortsetzen ab Byte, fehlende Datei", async () => {
  const c = ctx(); await testdaten(c);
  for (let i = 0; i < 1001; i++) await c.env.FILES.put("l/cccccccccccccccc/p/f/" + String(i).padStart(4, "0") + ".img", Buffer.from([i % 256]), { httpMetadata: { contentType: "image/jpeg" } });
  const a = await ausJson(await ruf(c, signiert("/api/umzug/dateien")));
  assert.equal(a.dateien.length, 1000);
  const b = await ausJson(await ruf(c, signiert("/api/umzug/dateien?nach=" + encodeURIComponent(a.weiter))));
  assert.equal(b.weiter, null);
  const alle = [...a.dateien, ...b.dateien];
  assert.equal(alle.length, 1003);
  const pdf = alle.find((d) => d[0] === "b/x.pdf");
  assert.deepEqual(pdf.slice(1, 3), [70000, createHash("md5").update(Buffer.alloc(70000, 7)).digest("hex")]);
  assert.equal(pdf[4], "application/pdf");
  const res = await ruf(c, signiert("/api/umzug/datei?schluessel=" + encodeURIComponent("b/x.pdf")));
  assert.equal(res.headers.get("X-Umzug-Groesse"), "70000");
  assert.equal(decodeURIComponent(res.headers.get("X-Umzug-Typ")), "application/pdf");
  assert.deepEqual(Buffer.from(await res.arrayBuffer()), Buffer.alloc(70000, 7));
  const teil = await ruf(c, signiert("/api/umzug/datei?schluessel=" + encodeURIComponent("l/aaaaaaaaaaaaaaaa/f/f1") + "&ab=6"));
  assert.equal(await teil.text(), "Datei");
  const weg = await ruf(c, signiert("/api/umzug/datei?schluessel=fehlt"));
  assert.equal(weg.status, 404); assert.equal((await weg.json()).code, "datei_fehlt");
});

test("Umzug: Raum-Export – ganzer Speicher seitenweise samt Wecker, ohne zu schreiben; nur für vorhandene Sitzungen", async () => {
  const c = ctx(); await testdaten(c);
  const eintraege = [];
  let nach = null, erste = null;
  for (;;) {
    const p = await ausJson(await ruf(c, signiert("/api/umzug/raum/aaaaaaaaaaaaaaaa" + (nach ? "?nach=" + encodeURIComponent(nach) : ""))));
    erste = erste || p; eintraege.push(...p.eintraege);
    if (!p.weiter) break; nach = p.weiter;
  }
  assert.equal(erste.wecker, HEUTE + 60e3);
  assert.equal(eintraege.length, 253);
  assert.deepEqual(Object.fromEntries(eintraege).polls, { p1: { q: "Frage?", open: true } });
  assert.deepEqual(Object.fromEntries(eintraege)["pv:p1"], ["voterA", "voterB"]);
  assert.equal(new Set(eintraege.map((e) => e[0])).size, 253);
  assert.equal(c.env.LIVE.schreib.n, 0, "der Raum schreibt nichts");
  const fremd = await ruf(c, signiert("/api/umzug/raum/dddddddddddddddd"));
  assert.equal(fremd.status, 404); assert.equal((await fremd.json()).code, "raum_fehlt");
  // ein leerer Raum einer vorhandenen Sitzung
  assert.deepEqual(await ausJson(await ruf(c, signiert("/api/umzug/raum/bbbbbbbbbbbbbbbb"))), { ok: true, eintraege: [], weiter: null, wecker: null });
});

test("Umzug: ein vollständiger Export ändert nichts – keine Zeile, keine Datei, kein Raum-Speicher; KI-Schlüssel in keiner Antwort", async () => {
  const c = ctx(); await testdaten(c);
  const db = c.env.DB.raw;
  const tabellen = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all().map((r) => r.name);
  const abbild = () => JSON.stringify(tabellen.map((t) => db.prepare("SELECT rowid AS _r, * FROM \"" + t + "\" ORDER BY rowid").all()));
  const vorher = abbild(), aenderungen = db.prepare("SELECT total_changes() AS n").get().n;
  const r2vorher = JSON.stringify([...c.env.FILES.m].map(([k, v]) => [k, v.b.toString("base64"), v.at, v.t]));
  const raumVorher = JSON.stringify([...c.env.LIVE.speicherVon("id:aaaaaaaaaaaaaaaa").data]);
  const ai = JSON.parse(db.prepare("SELECT value FROM settings WHERE key = 'ai'").get().value).keys.groq;
  const texte = [];
  const hol = async (p) => { const res = await ruf(c, signiert(p)); const t = Buffer.from(await res.arrayBuffer()).toString("latin1"); texte.push(t); return t; };
  const st = JSON.parse(await hol("/api/umzug/stand"));
  for (const t of Object.keys(st.tabellen)) { let nach = 0; for (;;) { const p = JSON.parse(await hol("/api/umzug/tabelle/" + t + (nach ? "?nach=" + nach : ""))); if (p.weiter === null) break; nach = p.weiter; } }
  const liste = JSON.parse(await hol("/api/umzug/dateien"));
  for (const [k] of liste.dateien) await hol("/api/umzug/datei?schluessel=" + encodeURIComponent(k));
  for (const id of ["aaaaaaaaaaaaaaaa", "bbbbbbbbbbbbbbbb"]) { let nach = null; for (;;) { const p = JSON.parse(await hol("/api/umzug/raum/" + id + (nach ? "?nach=" + encodeURIComponent(nach) : ""))); if (!p.weiter) break; nach = p.weiter; } }
  assert.equal(abbild(), vorher);
  assert.equal(db.prepare("SELECT total_changes() AS n").get().n, aenderungen, "keine Schreibanweisung");
  assert.equal(JSON.stringify([...c.env.FILES.m].map(([k, v]) => [k, v.b.toString("base64"), v.at, v.t])), r2vorher);
  assert.equal(c.env.FILES.calls.schreib, 2, "nur die zwei Uploads der Testdaten");
  assert.equal(JSON.stringify([...c.env.LIVE.speicherVon("id:aaaaaaaaaaaaaaaa").data]), raumVorher);
  assert.equal(c.env.LIVE.schreib.n, 0);
  const alles = texte.join("\n");
  assert.ok(!alles.includes(KI_SCHLUESSEL), "Klartext des KI-Schlüssels");
  assert.ok(!alles.includes(ai) && !alles.includes(ai.split(".")[1]), "versiegelte Form des KI-Schlüssels");
  assert.ok(!alles.includes("t:unknown"), "nichts aus locks");
  assert.equal(await openSecret(GEHEIM, ai), KI_SCHLUESSEL, "Probe: der Schlüssel war wirklich da");
});
