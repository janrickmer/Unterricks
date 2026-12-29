// Paket 1.H7 – Import auf dem Server (server/umzug/): Export des Altsystems (worker/umzug.js mit Testschlüsseln, fakeD1, R2 und echten
// LiveRoom-Instanzen im Arbeitsspeicher) → Spiegel → Aufbau → Prüfung → Tausch in Wegwerf-Ordnern. Geprüft: Entschärfen (Ziel „test“),
// neu versiegeln und KI-Einstellung (Ziel „live“), Abbruch und Fortsetzen (Netz, Tagesgrenze), zweiter Lauf sparsam, Prüfbericht ohne Inhalte,
// Regeln (avv, ersetzen, eingefroren, Schlüssel), „wartet“ in der Auftragsverwaltung, Verfall der Testkopie (Testzugang bleibt).
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { register, createRequire, syncBuiltinESMExports } from "node:module";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, readdirSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { deserialize } from "node:v8";
import { createHash, generateKeyPairSync } from "node:crypto";
import { fileURLToPath } from "node:url";
register("data:text/javascript," + encodeURIComponent('export async function resolve(s, c, n) { return s === "cloudflare:workers" ? { url: "data:text/javascript," + encodeURIComponent("export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }"), shortCircuit: true } : n(s, c); }'));

const UZ = await import("../../worker/umzug.js");
const { fakeCtx } = await import("./fake-d1.mjs");
const { LiveRoom } = await import("../../worker/live.js");
const { sealSecret, openSecret } = await import("../../worker/lib.js");
const { erzeugeUmzugArten, FELDER, erwarteteAnfragen, VERFALL_MS, BERICHT, SPIEGEL_NACH_MS, TEST_BEISEITE_MS } = await import("../../server/umzug/arten.mjs");
const { oeffneSpiegel, dateienGeaendert, DATEI_GEAENDERT_MAX } = await import("../../server/umzug/spiegel.mjs");
const { pruefeAufbau } = await import("../../server/umzug/pruefung.mjs");
const { tausche, uebernimmSchluessel } = await import("../../server/umzug/tausch.mjs");
const { KI_LIVE, baueLeer } = await import("../../server/umzug/aufbau.mjs");
const { legeSchemaAn } = await import("../../server/umzug/daten.mjs");
const { fuehreAus, pruefeAuftrag } = await import("../../server/auftraege/auftraege.mjs");
const { pfade } = await import("../../server/system/pfade.mjs");
const { schreibeStatus } = await import("../../server/status/schreiben.mjs");
const { verboteneFunde, erzeugeStatus } = await import("../../server/status/felder.mjs");
const { objektPfad } = await import("../../server/sicherung/abzug.mjs");
const WEGWERF = [];
after(() => { for (const d of WEGWERF) rmSync(d, { recursive: true, force: true }); });

const REPO = fileURLToPath(new URL("../..", import.meta.url));
const GEHEIM_ALT = "altsystem-geheimnis-erfunden-1", GEHEIM_LIVE = "live-geheimnis-erfunden-0123456789";
const roh = (k) => Buffer.from(k.export({ format: "jwk" }).x, "base64url");
const paar = (typ) => { const { privateKey, publicKey } = generateKeyPairSync(typ); return { privateKey, oeffentlich: roh(publicKey).toString("base64") }; };
const SIG = paar("ed25519"), VER = paar("x25519"), VER_FREMD = paar("x25519");
const HEUTE = Date.UTC(2026, 11, 21, 10, 0, 0);

/* ---------- Altsystem im Arbeitsspeicher ---------- */
function r2() {
  const m = new Map(), calls = { schreib: 0 };
  const meta = (k) => { const o = m.get(k); return { key: k, size: o.b.length, etag: createHash("md5").update(o.b).digest("hex"), uploaded: new Date(o.at), httpMetadata: o.t ? { contentType: o.t } : {} }; };
  return { m, calls,
    put: async (k, b, o) => { calls.schreib++; m.set(k, { b: Buffer.from(b), at: 1700000000000 + m.size * 1000, t: o && o.httpMetadata && o.httpMetadata.contentType }); },
    get: async (k, o) => { if (!m.has(k)) return null; const off = (o && o.range && o.range.offset) || 0, part = m.get(k).b.subarray(off);
      return { ...meta(k), body: new ReadableStream({ start(c) { c.enqueue(new Uint8Array(part)); c.close(); } }) }; },
    head: async (k) => (m.has(k) ? meta(k) : null),
    list: async ({ limit = 1000, cursor } = {}) => { const keys = [...m.keys()].sort(), start = cursor ? keys.indexOf(Buffer.from(cursor, "base64url").toString()) + 1 : 0;
      const sl = keys.slice(start, start + limit), truncated = start + limit < keys.length;
      return { objects: sl.map(meta), truncated, ...(truncated ? { cursor: Buffer.from(sl[sl.length - 1]).toString("base64url") } : {}) }; },
    delete: async () => { calls.schreib++; } };
}
function raeume(env) {
  const map = new Map(), schreib = { n: 0 };
  const speicher = () => {
    const data = new Map(); let alarm = null;
    return { data, set alarm(v) { alarm = v; },
      get: async (k) => (Array.isArray(k) ? new Map(k.filter((x) => data.has(x)).map((x) => [x, structuredClone(data.get(x))])) : data.has(k) ? structuredClone(data.get(k)) : undefined),
      put: async (k, v) => { schreib.n++; if (typeof k === "object") for (const [a, b] of Object.entries(k)) data.set(a, structuredClone(b)); else data.set(k, structuredClone(v)); },
      delete: async () => { schreib.n++; return true; }, setAlarm: async () => { schreib.n++; }, getAlarm: async () => alarm,
      list: async ({ prefix = "", startAfter, limit = Infinity } = {}) => new Map([...data.keys()].filter((k) => k.startsWith(prefix) && (startAfter === undefined || k > startAfter)).sort().slice(0, limit).map((k) => [k, structuredClone(data.get(k))])) };
  };
  const ns = { schreib, speicherVon: (id) => { if (!map.has(id)) { const s = speicher(); map.set(id, { s, room: new LiveRoom({ storage: s, setWebSocketAutoResponse() {}, getWebSockets: () => [], acceptWebSocket() {}, getTags: () => [] }, env) }); } return map.get(id).s; },
    idFromName: (n) => "id:" + n, get: (id) => ({ fetch: async (u, init) => { ns.speicherVon(id); return map.get(id).room.fetch(new Request(u, init)); } }) };
  return ns;
}

const KI_SCHLUESSEL = "gsk_umzugImportTestSchluessel0123456789";
const ELTERN = "ElternTokenErfundenImport0123456789", KOLLEGIUM = "KollegiumTokenErfundenImport0123456";
const L1 = "aaaaaaaaaaaaaaaa", L2 = "cccccccccccccccc", WEG = "dddddddddddddddd";
const SALZ = "SalzErfunden0123456789abcd", HASH_ALT = "a".repeat(64);
const GROSS = Buffer.alloc(300 * 1024, 0x5a);

async function altsystem({ dateien = 40, chat = 1200 } = {}) {
  const c = fakeCtx({ SETTINGS_SECRET: GEHEIM_ALT });
  c.env.FILES = r2(); c.env.LIVE = raeume(c.env);
  const db = c.env.DB.raw;
  db.prepare("INSERT INTO settings (key, value) VALUES ('ai', ?)").run(JSON.stringify({ keys: { groq: await sealSecret(GEHEIM_ALT, KI_SCHLUESSEL) }, custom: { base: "" }, tasks: { planning: { provider: "groq", model: "m" } }, fallbacks: [] }));
  db.prepare("INSERT INTO settings (key, value) VALUES ('mcp', ?)").run(JSON.stringify({ hash: "b".repeat(64), createdAt: 1 }));
  db.prepare("INSERT INTO settings (key, value) VALUES ('fb_link', ?)").run(JSON.stringify({ url: "https://feibeitsblatt.example", sealed: "umschlag" }));
  db.prepare("INSERT INTO settings (key, value) VALUES ('storage_used', '12345')").run();
  db.prepare("INSERT INTO settings (key, value) VALUES ('subjects', '[\"Ethik\"]')").run();
  db.prepare("INSERT INTO teacher (id, username, salt, iterations, auth_hash, created_at, updated_at) VALUES (1, 'lehrkraft-erfunden', ?, 600000, ?, 1, 1)").run(SALZ, HASH_ALT);
  db.prepare("INSERT INTO teacher_tokens (token_hash, device_hash, created_at, expires_at, last_used) VALUES ('tt', 'dh', 1, 9999999999999, 1)").run();
  db.prepare("INSERT INTO trusted_devices (device_hash, label, created_at, last_login) VALUES ('dh', 'iPad', 1, 1)").run();
  db.prepare("INSERT INTO beamer_pairs (code, key_hash, created_at) VALUES ('BEAM12', 'kh', 1)").run();
  db.prepare("INSERT INTO student_devices (id, token_hash, klass, subject, created_at, last_seen) VALUES ('dev1', 'sth', '5a', 'eth', 1, 1)").run();
  db.prepare("INSERT INTO student_access (device_id, lesson_id, joined_at) VALUES ('dev1', ?, 1)").run(L1);
  db.prepare("INSERT INTO locks (k, fails, window_start, locked_until) VALUES ('t:unknown', 2, 1, 2)").run();
  db.prepare("INSERT INTO lessons (id, subject, klass, title, code, created_at, updated_at, parent_hash, parent_sealed) VALUES (?, 'eth', '5a', 'Erfundene Stunde', 'ABC234', 1, 2, 'ph', ?)").run(L1, await sealSecret(GEHEIM_ALT, ELTERN));
  db.prepare("INSERT INTO lessons (id, subject, klass, title, code, created_at, updated_at) VALUES (?, 'eth', '5a', 'Zweite erfundene Stunde https://unterricks.feindt.workers.dev/x', 'XYZ789', 1, 2)").run(L2);
  db.prepare("INSERT INTO colleague_links (id, token_hash, sealed, scope, target, name, created_at) VALUES ('k1', 'kth', ?, 'lesson', ?, 'Kollegin Erfunden', 1)").run(await sealSecret(GEHEIM_ALT, KOLLEGIUM), L1);
  db.prepare("INSERT INTO units (id, subject, klass, title, created_at, updated_at, revise) VALUES ('u1', 'eth', '5a', 'Einheit', 1, 1, '{\"x\":1}')").run();
  db.prepare("INSERT INTO trash (id, kind, title, lesson_ids, deleted_at) VALUES ('t1', 'lesson', 'Gelöscht', ?, 1)").run(JSON.stringify([WEG]));
  db.prepare("INSERT INTO trash (id, kind, title, lesson_id, r2_keys, deleted_at) VALUES ('t2', 'material', 'Material weg', ?, ?, 1)").run(L1, JSON.stringify(["l/" + L1 + "/m/weg"]));
  db.prepare("INSERT INTO podcasts (id, day, r2_key, mime, size, created_at, delete_after) VALUES ('p1', '2026-12-01', 'podcast/p1', 'audio/mpeg', 5, 1, 9999999999999)").run();
  // eine Präsentation mit zwei Folienbildern und einem Foto vom Tafelbild (Zeilen in files und slides wie nach dem Hochladen; Speicherform der
  // Tafel-Felder wie public/tafellib.js) – die Dateien liegen unter den Schlüsseln des Altsystems (worker/files.js: fileKey, slideKey, tafelKey)
  db.prepare("INSERT INTO files (id, lesson_id, area, kind, name, mime, size, pages, status, source, created_at, updated_at, tafel_slides, tafel_photos, tafel_size) VALUES ('f1', ?, 'presentation', 'file', 'Erfundene Folien.txt', 'text/plain', 21, 2, 'ready', 'upload', 1, 1, ?, ?, ?)")
    .run(L1, JSON.stringify({ v: 1, list: [{ n: 1, box: { x: 1, y: 1, w: 50, h: 50 } }] }), JSON.stringify({ v: 1, list: [{ n: 1, v: 1, w: 800, h: 600, size: GROSS.length, at: 1 }] }), GROSS.length);
  for (const n of [1, 2]) db.prepare("INSERT INTO slides (file_id, n, size, w, h) VALUES ('f1', ?, 6, 1600, 900)").run(n);
  const ins = db.prepare("INSERT INTO chat (lesson_id, role, content, created_at) VALUES (?, 'user', ?, ?)");
  for (let i = 0; i < chat; i++) ins.run(L1, "Erfundener Planungstext " + i, i);
  const F = c.env.FILES;
  await F.put("l/" + L1 + "/f/f1", Buffer.from("Hallo erfundene Datei"), { httpMetadata: { contentType: "text/plain" } });
  await F.put("l/" + L1 + "/t/f1/1-1.jpg", GROSS, { httpMetadata: { contentType: "image/jpeg" } });
  for (const n of [1, 2]) await F.put("l/" + L1 + "/p/f1/" + n + ".img", Buffer.from("Folie" + n), { httpMetadata: { contentType: "image/jpeg" } });
  await F.put("l/" + L1 + "/m/weg", Buffer.from("im Papierkorb"));
  await F.put("l/" + WEG + "/f/alt", Buffer.from("Sitzung im Papierkorb"));
  await F.put("trash/t1.json", Buffer.from("{}"));
  await F.put("podcast/p1", Buffer.from("mp3!!"), { httpMetadata: { contentType: "audio/mpeg" } });
  for (let i = 0; i < dateien; i++) await F.put("l/" + L2 + "/f/n" + String(i).padStart(3, "0"), Buffer.from("Datei " + i));
  const s = c.env.LIVE.speicherVon("id:" + L1);
  s.data.set("state", { active: true, slide: 3, pages: 9 });
  s.data.set("polls", { p1: { q: "Erfundene Frage?", saved: false, votes: [1, 2] }, p2: { q: "fertig", saved: true } });
  s.data.set("collects", { c1: { saved: false, items: ["Erfundener Beitrag"] } });
  s.data.set("plenums", { r1: { runde: 1 } });
  s.data.set("pv:abc", "hmac");
  s.alarm = HEUTE + 3600e3;
  return c;
}
const dump = (c) => { const db = c.env.DB.raw; return JSON.stringify(db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all().map((t) => [t.name, db.prepare('SELECT * FROM "' + t.name + '"').all()])); };

/* ---------- Server in Wegwerf-Ordnern ---------- */
const pem = (k) => k.export({ format: "pem", type: "pkcs8" });
function server({ ver = VER } = {}) {
  const wurzel = mkdtempSync(join(tmpdir(), "uk-umzug-"));
  WEGWERF.push(wurzel);
  const P = pfade(wurzel);
  for (const d of [join(P.etc, "umzug"), P.zustand, P.daten, P.sicherungen, P.status]) mkdirSync(d, { recursive: true, mode: 0o700 });
  writeFileSync(join(P.etc, "umzug", "signatur.pem"), pem(SIG.privateKey), { mode: 0o600 });
  writeFileSync(join(P.etc, "umzug", "verschluesselung.pem"), pem(ver.privateKey), { mode: 0o600 });
  writeFileSync(join(P.etc, "live.env"), "SETTINGS_SECRET=" + GEHEIM_LIVE + "\nSETUP_CODE=x\n", { mode: 0o600 });
  return P;
}
function sysAttrappe() {
  const sys = { aufrufe: [],
    systemctl: (...a) => { sys.aufrufe.push(a.join(" ")); return 0; },
    chown: () => 0,
    befehl: () => ({ code: 0, stdout: "", stderr: "" }),
    alsBenutzer: ({ benutzer, args, eigenschaften = [] }) => { sys.aufrufe.push("als " + benutzer); sys.sperren = eigenschaften.find((x) => x.startsWith("InaccessiblePaths=")); const r = spawnSync(process.execPath, ["--no-warnings", ...args], { encoding: "utf8" }); return { code: r.status, stdout: r.stdout, stderr: r.stderr }; } };
  return sys;
}
/* Instanz mit Schema und (optional) Lehrkraft-Zeile und Inhalt anlegen */
function instanz(P, name, { teacher = null, inhalt = false, voll = false } = {}) {
  const d = join(P.daten, name);
  if (voll) baueLeer(d);   // ganzes Datenverzeichnis der Laufzeit (Räume, Dateiablage) – so sichert es die Sicherung vor dem Tausch
  mkdirSync(d, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(join(d, "db.sqlite"));
  legeSchemaAn(db);
  if (teacher) db.prepare("INSERT INTO teacher (id, username, salt, iterations, auth_hash, created_at, updated_at) VALUES (1, ?, ?, 600000, ?, 5, 6)").run(teacher, SALZ, "c".repeat(64));
  if (inhalt) db.prepare("INSERT INTO lessons (id, subject, klass, title, code, created_at, updated_at) VALUES ('eeeeeeeeeeeeeeee', 'eth', '5a', 'Testinhalt', 'QQQ111', 1, 1)").run();
  db.close();
  mkdirSync(join(d, "sicherung"), { mode: 0o700 });
  writeFileSync(join(d, "sicherung", "schluessel.json"), JSON.stringify({ oeffentlich: Buffer.alloc(32, 3).toString("base64"), fingerabdruck: "erfunden", erstellt: 1 }));   // wie sicherung/instanz.mjs
}
const lies = (p, sql, ...a) => { const db = new DatabaseSync(p, { readOnly: true }); try { return db.prepare(sql).all(...a); } finally { db.close(); } };

function aufbau({ c, P, sys = sysAttrappe(), uhr = { t: HEUTE }, gesund = true, netz = {}, antworten = null, fristMs, platzFrei = () => 1e15 } = {}) {
  const route = UZ.umzugRoute({ signatur: SIG.oeffentlich, verschluesselung: VER.oeffentlich });
  const zaehl = { n: 0, dateien: 0 };
  const fetch = async (url, init) => {
    zaehl.n++;
    if (netz.wegAb !== undefined && zaehl.n > netz.wegAb) throw new TypeError("Netz weg");
    if (netz.status429Ab !== undefined && zaehl.n > netz.status429Ab) return new Response("{}", { status: 429 });
    if (netz.status503Bis !== undefined && zaehl.n <= netz.status503Bis) return new Response("{}", { status: 503 });
    const req = new Request(url, init), m = /^\/api\/umzug\/(.*)$/.exec(new URL(req.url).pathname);
    if (m[1] === "datei") zaehl.dateien++;
    if (netz.vorAnfrage) netz.vorAnfrage(m[1], new URL(req.url).searchParams);
    if (netz.vorRaum && m[1].startsWith("raum/")) { const f = netz.vorRaum; netz.vorRaum = null; f(); }
    const res = await route({ request: req, env: c.env, db: c.env.DB, now: uhr.t, ip: "x", waitUntil() {} }, m[1]);
    if (antworten && res.headers.get("content-type")?.includes("json")) antworten.push(await res.clone().text());
    return res;
  };
  const u = erzeugeUmzugArten({ sys, P, node: process.execPath, codeDir: REPO, fetch, jetzt: () => uhr.t, warte: async () => {}, platzFrei, ...(fristMs ? { fristMs } : {}),
    tausch: (o) => tausche({ ...o, pruefe: async () => (gesund ? null : "kaputt") }) });
  return { ...u, sys, zaehl, uhr };
}
const AUFTRAG = { avv: "2026-12-01" };
/* Fehler der Platte nachstellen: fs[name](pfad, …) scheitert mit EIO, solange wenn(pfad) zutrifft → {pfade (der gescheiterten Aufrufe), weg()} */
const fsModul = createRequire(import.meta.url)("node:fs");
function plattenfehler(name, wenn) {
  const echt = fsModul[name], f = { pfade: [], weg() { fsModul[name] = echt; syncBuiltinESMExports(); } };
  fsModul[name] = function (p, ...rest) {
    if (wenn(String(p))) { f.pfade.push(String(p)); throw Object.assign(new Error("EIO: i/o error (erfunden)"), { code: "EIO" }); }
    return echt.call(fsModul, p, ...rest);
  };
  syncBuiltinESMExports();
  return f;
}

test("umzug-probe: Altsystem → test, entschärft; vorhandener Testzugang bleibt; Altsystem unverändert; Bericht ohne Inhalte", async () => {
  const c = await altsystem(), P = server();
  instanz(P, "test", { teacher: "testkonto" });
  const vorher = dump(c), antworten = [];
  const u = aufbau({ c, P, antworten });
  const b = await u.arten["umzug-probe"].lauf({ nummer: 1, auftrag: AUFTRAG });
  assert.ok(b.anfragen > 0 && b.zeilen > 0);
  // 1.H8: der höchste Arbeitsspeicher des Prozesses (MiB) steht im Kurzbericht – eine Zahl aus BERICHT_ZAHLEN
  assert.ok(Number.isSafeInteger(b.speicherMiB) && b.speicherMiB > 0, "speicherMiB: " + b.speicherMiB);
  assert.equal(erzeugeStatus({ auftraege: { letzter: { nummer: 2, art: "umzug-probe", ergebnis: "erledigt", zeit: Date.now(), bericht: b } } }).auftraege.letzter.bericht.speicherMiB, b.speicherMiB);
  const db = join(P.daten, "test", "db.sqlite");
  // Testzugang der Instanz statt der Lehrkraft der Testdaten
  assert.deepEqual(lies(db, "SELECT username FROM teacher").map((x) => x.username), ["testkonto"]);
  for (const t of ["teacher_tokens", "trusted_devices", "beamer_pairs", "student_devices", "student_access", "colleague_links", "trash", "podcasts", "locks"]) assert.equal(lies(db, "SELECT count(*) AS n FROM " + t)[0].n, 0, t);
  assert.equal(lies(db, "SELECT count(*) AS n FROM lessons WHERE parent_hash IS NOT NULL OR parent_sealed IS NOT NULL")[0].n, 0);
  assert.equal(lies(db, "SELECT count(*) AS n FROM units WHERE revise IS NOT NULL")[0].n, 0);
  assert.deepEqual(lies(db, "SELECT key FROM settings ORDER BY key").map((x) => x.key), ["subjects"]);
  const codes = lies(db, "SELECT code FROM lessons").map((x) => x.code);
  assert.equal(codes.length, 2);
  assert.ok(codes.every((x) => /^[A-Z0-9]{6}$/.test(x) && x !== "ABC234" && x !== "XYZ789"), "neue Sitzungscodes");
  assert.equal(lies(db, "SELECT count(*) AS n FROM chat")[0].n, 1200);
  // Präsentation: Zeilen in files und slides (samt Tafel-Feldern) unverändert, ihre Folienbilder und das Tafelfoto bytegleich (unten)
  for (const t of ["files", "slides"]) assert.deepEqual(lies(db, "SELECT * FROM " + t + " ORDER BY rowid"), c.env.DB.raw.prepare("SELECT * FROM " + t + " ORDER BY rowid").all(), t);
  assert.equal(lies(db, "SELECT count(*) AS n FROM slides")[0].n, 2);
  // Dateien: Papierkorb und Podcasts samt Dateien weg, alles andere bytegleich
  const v = join(P.daten, "test", "dateien", "verzeichnis.sqlite");
  const keys = lies(v, "SELECT key, datei FROM objekte ORDER BY key");
  for (const k of keys) assert.ok(!k.key.startsWith("trash/") && !k.key.startsWith("podcast/") && !k.key.startsWith("l/" + WEG + "/") && k.key !== "l/" + L1 + "/m/weg", k.key);
  assert.equal(keys.length, 4 + 40);
  for (const k of keys) assert.deepEqual(readFileSync(objektPfad(join(P.daten, "test"), k.datei)), c.env.FILES.m.get(k.key).b, k.key);
  // Raum-Speicher gleich (Testkopie behält ihn)
  const werte = lies(join(P.daten, "test", "raeume.sqlite"), "SELECT schluessel, wert FROM werte ORDER BY schluessel");
  const quelle = c.env.LIVE.speicherVon("id:" + L1).data;
  assert.deepEqual(werte.map((w) => w.schluessel), [...quelle.keys()].sort());
  for (const w of werte) assert.deepEqual(deserialize(w.wert), quelle.get(w.schluessel));
  // der Ordner sicherung/ der Instanz kam mit; „live“ blieb unberührt
  assert.ok(existsSync(join(P.daten, "test", "sicherung", "schluessel.json")));
  assert.ok(!existsSync(join(P.daten, "live")));
  assert.ok(u.sys.aufrufe.every((a) => !/unterricks-live/.test(a)), "probe fasst live nie an");
  for (const p of [P.umzug, join(P.daten, "beiseite"), join(P.daten, "live"), P.etc]) assert.ok(u.sys.sperren.split(/[= ]/).includes("-" + p), "zielstand ohne " + p);
  // Altsystem: nichts geändert, keine KI-Schlüssel in den Antworten
  assert.equal(dump(c), vorher);
  assert.equal(c.env.FILES.calls.schreib, 8 + 40, "keine Schreibzugriffe auf R2 durch den Export");
  const alles = antworten.join("\n"), siegel = JSON.parse(lies(join(P.umzug, "altsystem", "db.sqlite"), "SELECT value FROM settings WHERE key='ai'")[0].value);
  assert.ok(!alles.includes(KI_SCHLUESSEL) && !alles.includes("gsk_") && !JSON.stringify(siegel).includes("groq\":\"v"), "kein KI-Schlüssel");
  // Bericht: Schlüssel-Zeile, offene Runden, nur Zahlen
  const rb = JSON.parse(readFileSync(join(P.zustand, "umzug-bericht.json"), "utf8"));
  assert.equal(rb.bericht.schluessel, "ja");
  assert.equal(rb.bericht.ergebnis, "getauscht");
  assert.deepEqual(rb.bericht.offen, { umfragen: 1, sammlungen: 1, plenum: 1 });
  assert.equal(rb.bericht.alteAdressen, 1);
  assert.equal(rb.bericht.dateien.anzahl, 44);
  assert.equal(rb.test.verfall, HEUTE + VERFALL_MS);
  const status = schreibeStatus(P, { jetzt: HEUTE, platte: 10, gestartet: HEUTE });
  const html = readFileSync(join(P.status, "index.html"), "utf8"), json = readFileSync(join(P.status, "status.json"), "utf8");
  assert.ok(status.umzug.bericht.tabellen.length > 10);
  assert.ok(html.indexOf("Schlüssel im Altsystem gehören zu diesem Server") > 0 && html.indexOf("Schlüssel im Altsystem gehören zu diesem Server") < html.indexOf("Noch offen im Altsystem"));
  for (const t of [html, json, JSON.stringify(rb)]) {
    assert.deepEqual(verboteneFunde(t), []);
    for (const geheim of ["Erfundene Stunde", "Erfundene Frage", "Erfundener", "lehrkraft-erfunden", "Hallo erfundene", ELTERN, KOLLEGIUM, KI_SCHLUESSEL, "Kollegin", "ABC234", SALZ])
      assert.ok(!t.includes(geheim), "Inhalt im Bericht: " + geheim);
  }
});

test("umzug-endgueltig: nur eingefroren; live neu versiegelt, KI-Einstellung, ohne Konnektor-Schlüssel, locks leer; Sicherung vorher", async () => {
  const c = await altsystem(), P = server();
  let u = aufbau({ c, P });
  await assert.rejects(u.arten["umzug-endgueltig"].lauf({ nummer: 3, auftrag: AUFTRAG }), (e) => e.klasse === "nicht_eingefroren" && e.ergebnis === "abgelehnt");
  assert.ok(!existsSync(join(P.daten, "live")));
  c.env.UMZUG_EINGEFROREN = "ja";
  u = aufbau({ c, P });
  await u.arten["umzug-endgueltig"].lauf({ nummer: 4, auftrag: AUFTRAG });
  const db = join(P.daten, "live", "db.sqlite");
  const l = lies(db, "SELECT parent_hash, parent_sealed, code FROM lessons WHERE id = ?", L1)[0];
  assert.equal(l.parent_hash, "ph"); assert.equal(l.code, "ABC234");
  assert.equal(await openSecret(GEHEIM_LIVE, l.parent_sealed), ELTERN, "Eltern-Link mit dem Geheimnis von live versiegelt");
  assert.equal(await openSecret(GEHEIM_LIVE, lies(db, "SELECT sealed FROM colleague_links")[0].sealed), KOLLEGIUM);
  assert.deepEqual({ ...lies(db, "SELECT username, salt, auth_hash FROM teacher")[0] }, { username: "lehrkraft-erfunden", salt: SALZ, auth_hash: HASH_ALT });
  assert.equal(lies(db, "SELECT count(*) AS n FROM settings WHERE key IN ('mcp', 'storage_used')")[0].n, 0);
  assert.equal(lies(db, "SELECT count(*) AS n FROM locks")[0].n, 0);
  assert.deepEqual(JSON.parse(lies(db, "SELECT value FROM settings WHERE key = 'ai'")[0].value), KI_LIVE);
  assert.ok(!readFileSync(db).includes(KI_SCHLUESSEL));
  assert.equal(lies(db, "SELECT count(*) AS n FROM settings WHERE key = 'fb_link'")[0].n, 1, "live behält fb_link (Verbindung richtet die Lehrkraft neu ein)");
  // ein zweiter endgültiger Umzug wird abgelehnt – auch mit „ersetzen“ und ohne eine Anfrage ans Altsystem (sonst ersetzte ein Versehen die
  // inzwischen benutzte Instanz durch den eingefrorenen Altstand)
  u = aufbau({ c, P });
  await assert.rejects(u.arten["umzug-endgueltig"].lauf({ nummer: 5, auftrag: { ...AUFTRAG, ersetzen: true } }), (e) => e.klasse === "bereits_umgezogen" && e.ergebnis === "abgelehnt");
  assert.equal(u.zaehl.n, 0);
  assert.equal(JSON.parse(readFileSync(join(P.zustand, BERICHT), "utf8")).endgueltig.nummer, 4);
  // ein volles live (ohne früheren Umzug): nur mit „ersetzen“, dann mit Sicherung vorher und beiseitegelegtem Bestand
  const P2 = server();
  instanz(P2, "live", { teacher: "lehrkraft", inhalt: true, voll: true });
  u = aufbau({ c, P: P2 });
  await assert.rejects(u.arten["umzug-endgueltig"].lauf({ nummer: 5, auftrag: AUFTRAG }), (e) => e.klasse === "ziel_nicht_leer" && e.ergebnis === "abgelehnt");
  await u.arten["umzug-endgueltig"].lauf({ nummer: 6, auftrag: { ...AUFTRAG, ersetzen: true } });
  assert.ok(readdirSync(P2.sicherungen).some((n) => n.startsWith("vor-ausrollen-")), "Sicherung vor dem Tausch");
  assert.ok(readdirSync(P2.daten).some((n) => /^live\.vor-umzug-\d+$/.test(n)), "bisheriger Bestand liegt beiseite");
  // Sicherheitsprüfung (Nachprüfung, S2): ein geordnet gescheiterter Tausch (ungesund, alter Stand zurück) hinterlässt keinen Vermerk – ein
  // neuer Versuch geht; ein mitten im Tausch abgebrochener Lauf (Vermerk „begonnen“) oder ein unlesbarer Bericht → jeder weitere abgelehnt
  const P3 = server();
  u = aufbau({ c, P: P3, gesund: false });
  await assert.rejects(u.arten["umzug-endgueltig"].lauf({ nummer: 7, auftrag: AUFTRAG }), (e) => e.klasse === "gesundheit");
  const roh = JSON.parse(readFileSync(join(P3.zustand, BERICHT), "utf8"));
  assert.equal(roh.endgueltig, undefined, "Vermerk zurückgenommen");
  writeFileSync(join(P3.zustand, BERICHT), JSON.stringify({ ...roh, endgueltig: { begonnen: HEUTE, nummer: 7 } }));
  u = aufbau({ c, P: P3 });
  await assert.rejects(u.arten["umzug-endgueltig"].lauf({ nummer: 8, auftrag: { ...AUFTRAG, ersetzen: true } }), (e) => e.klasse === "bereits_umgezogen");
  // ebenso eine Probe (zweite Prüfrunde von PR #40); der Vermerk bleibt
  await assert.rejects(u.arten["umzug-probe"].lauf({ nummer: 14, auftrag: { ...AUFTRAG, ersetzen: true } }), (e) => e.klasse === "bereits_umgezogen" && e.ergebnis === "abgelehnt");
  assert.deepEqual(JSON.parse(readFileSync(join(P3.zustand, BERICHT), "utf8")).endgueltig, { begonnen: HEUTE, nummer: 7 });
  schreibeStatus(P3, { jetzt: HEUTE, platte: 10, gestartet: HEUTE });
  assert.match(readFileSync(join(P3.status, "index.html"), "utf8"), /begonnen am [^<]*, nicht abgeschlossen/);
  writeFileSync(join(P3.zustand, BERICHT), "{kaputt");
  await assert.rejects(u.arten["umzug-endgueltig"].lauf({ nummer: 9, auftrag: { ...AUFTRAG, ersetzen: true } }), (e) => e.klasse === "bericht_unlesbar" && e.ergebnis === "abgelehnt");
  // 1.H8 (Befund von sicherheit): Die Sperre hält auch beim nächsten Auftrag – der abgelehnte schreibt keinen neuen, lesbaren Bericht ohne den
  // Vermerk; ebenso lehnen eine Probe und das Auffrischen der Testdaten ab, und das Aufräumen lässt die Datei, wie sie ist
  await assert.rejects(u.arten["umzug-endgueltig"].lauf({ nummer: 10, auftrag: { ...AUFTRAG, ersetzen: true } }), (e) => e.klasse === "bericht_unlesbar" && e.ergebnis === "abgelehnt");
  await assert.rejects(u.arten["umzug-probe"].lauf({ nummer: 11, auftrag: { ...AUFTRAG, ersetzen: true } }), (e) => e.klasse === "bericht_unlesbar" && e.ergebnis === "abgelehnt");
  await assert.rejects(u.arten["testdaten-auffrischen"].lauf({ nummer: 12, auftrag: { ...AUFTRAG, ersetzen: true } }), (e) => e.klasse === "bericht_unlesbar" && e.ergebnis === "abgelehnt");
  await u.aufraeumen();
  assert.equal(readFileSync(join(P3.zustand, BERICHT), "utf8"), "{kaputt", "der unlesbare Bericht bleibt, wie er ist");
  writeFileSync(join(P3.zustand, BERICHT), "[]");
  await assert.rejects(u.arten["umzug-endgueltig"].lauf({ nummer: 13, auftrag: { ...AUFTRAG, ersetzen: true } }), (e) => e.klasse === "bericht_unlesbar", "auch gültiges JSON, das kein Bericht ist");
  await assert.rejects(u.arten["umzug-probe"].lauf({ nummer: 15, auftrag: { ...AUFTRAG, ersetzen: true } }), (e) => e.klasse === "bericht_unlesbar" && e.ergebnis === "abgelehnt");
  await assert.rejects(u.arten["testdaten-auffrischen"].lauf({ nummer: 16, auftrag: { ...AUFTRAG, ersetzen: true } }), (e) => e.klasse === "bericht_unlesbar" && e.ergebnis === "abgelehnt");
  assert.equal(readFileSync(join(P3.zustand, BERICHT), "utf8"), "[]");
  assert.equal(u.zaehl.n, 0, "keine Anfrage ans Altsystem");
});

// 1.H8 (aus der Prüfung von N3 in 1.H7, Punkte d und c): nach dem endgültigen Umzug lehnt auch eine Probe ab; der Spiegel bleibt bis 28 Tage nach
// dem Tausch (E34, vorher 14), scheitert sein Löschen, zeigt die Statusseite es, und der nächste Durchgang versucht es neu
test("nach dem endgültigen Umzug: keine Probe mehr; Spiegel nach 28 Tagen gelöscht – ein gescheitertes Löschen steht auf der Statusseite", async () => {
  const c = await altsystem({ dateien: 2, chat: 3 }), P = server(), uhr = { t: HEUTE };
  c.env.UMZUG_EINGEFROREN = "ja";
  let u = aufbau({ c, P, uhr });
  await u.arten["umzug-endgueltig"].lauf({ nummer: 1, auftrag: AUFTRAG });
  // eine Probe danach: abgelehnt, ohne Anfrage ans Altsystem, „test“ bleibt unberührt
  u = aufbau({ c, P, uhr });
  await assert.rejects(u.arten["umzug-probe"].lauf({ nummer: 2, auftrag: { ...AUFTRAG, ersetzen: true } }), (e) => e.klasse === "bereits_umgezogen" && e.ergebnis === "abgelehnt");
  assert.equal(u.zaehl.n, 0, "keine Anfrage ans Altsystem");
  assert.equal(existsSync(join(P.daten, "test")), false);
  const zustand = () => JSON.parse(readFileSync(join(P.zustand, BERICHT), "utf8"));
  assert.equal(zustand().endgueltig.nummer, 1);
  // Spiegel: bis zur Frist da
  const spiegel = join(P.umzug, "altsystem"), vgl = join(P.umzug, "vergleich-altsystem.sqlite");
  assert.ok(existsSync(spiegel));
  assert.equal(SPIEGEL_NACH_MS, 28 * 864e5);
  assert.equal(zustand().spiegel.loeschen, HEUTE + SPIEGEL_NACH_MS);
  uhr.t = HEUTE + 14 * 864e5;
  assert.equal((await u.aufraeumen()).spiegel, null);
  assert.ok(existsSync(spiegel), "nach 14 Tagen noch da");
  uhr.t = HEUTE + SPIEGEL_NACH_MS - 1;
  assert.equal((await u.aufraeumen()).spiegel, null);
  assert.ok(existsSync(spiegel));
  // Löschen scheitert (ein Verzeichnis statt der Vergleichsdatei: rmSync ohne „recursive“ scheitert auch als root)
  rmSync(vgl, { force: true }); mkdirSync(vgl);
  uhr.t = HEUTE + SPIEGEL_NACH_MS;
  assert.equal((await u.aufraeumen()).spiegel, "loeschen");
  assert.deepEqual(zustand().spiegel, { loeschen: HEUTE + SPIEGEL_NACH_MS, versuch: uhr.t, klasse: "loeschen" });
  schreibeStatus(P, { jetzt: uhr.t, platte: 10, gestartet: HEUTE });
  assert.match(readFileSync(join(P.status, "index.html"), "utf8"),
    /Spiegel des Altsystems \(nur für root\)<\/th><td>wird gelöscht am [^<]* · <strong>Löschen gescheitert am [^<]* \(loeschen\)<\/strong> – neuer Versuch im nächsten Durchgang/);
  // nächster Durchgang: gelöscht (samt Nebendateien des WAL-Modus), die Statusseite nennt nur noch das Datum
  rmSync(vgl, { recursive: true }); for (const n of ["", "-wal", "-shm"]) writeFileSync(vgl + n, "");
  uhr.t += 120e3;
  assert.equal((await u.aufraeumen()).spiegel, "geloescht");
  assert.equal([spiegel, vgl, vgl + "-wal", vgl + "-shm"].some((x) => existsSync(x)), false);
  const geloeschtAm = uhr.t;
  assert.deepEqual(zustand().spiegel, { geloescht: geloeschtAm });
  schreibeStatus(P, { jetzt: uhr.t, platte: 10, gestartet: HEUTE });
  const html = readFileSync(join(P.status, "index.html"), "utf8");
  assert.match(html, /Spiegel des Altsystems \(nur für root\)<\/th><td>gelöscht am /);
  assert.doesNotMatch(html, /Löschen gescheitert/);
  // eine Probe nach dem Löschen (Befund von pruefer und sicherheit): abgelehnt, ohne den Spiegel leer neu anzulegen – das Datum des Löschens bleibt
  uhr.t += 3 * 864e5;
  u = aufbau({ c, P, uhr });
  await assert.rejects(u.arten["umzug-probe"].lauf({ nummer: 3, auftrag: { ...AUFTRAG, ersetzen: true } }), (e) => e.klasse === "bereits_umgezogen" && e.ergebnis === "abgelehnt");
  assert.equal(u.zaehl.n, 0);
  assert.equal(existsSync(spiegel), false, "kein neuer, leerer Spiegel");
  assert.equal((await u.aufraeumen()).spiegel, null);
  assert.deepEqual(zustand().spiegel, { geloescht: geloeschtAm });
  assert.equal(zustand().endgueltig.nummer, 1);
  // ein liegen gebliebenes „-wal“ allein (hart abgebrochener Lauf) gilt als Rest des Spiegels und geht ebenso
  writeFileSync(vgl + "-wal", "");
  assert.equal((await u.aufraeumen()).spiegel, "geloescht");
  assert.equal(existsSync(vgl + "-wal"), false);
});

// E34: 28 Tage, aber nie über den Ablauf des Exports hinaus (Ende 28.02.2027) – bei einem späten Umzug gewinnt der Ablauf
test("später endgültiger Umzug: Der Spiegel geht mit dem Ablauf des Exports, nicht erst nach 28 Tagen", async () => {
  assert.equal(new Intl.DateTimeFormat("de-DE", { dateStyle: "short", timeStyle: "medium", timeZone: "Europe/Berlin" }).format(new Date(UZ.UMZUG_ABLAUF - 1)), "28.02.27, 23:59:59");
  const c = await altsystem({ dateien: 2, chat: 3 }), P = server(), uhr = { t: UZ.UMZUG_ABLAUF - 27 * 864e5 }, spiegel = join(P.umzug, "altsystem");
  c.env.UMZUG_EINGEFROREN = "ja";
  const u = aufbau({ c, P, uhr }), eintrag = () => JSON.parse(readFileSync(join(P.zustand, BERICHT), "utf8")).spiegel;
  await u.arten["umzug-endgueltig"].lauf({ nummer: 1, auftrag: AUFTRAG });
  assert.deepEqual(eintrag(), { loeschen: UZ.UMZUG_ABLAUF });
  uhr.t = UZ.UMZUG_ABLAUF - 1;
  assert.equal((await u.aufraeumen()).spiegel, null);
  assert.ok(existsSync(spiegel));
  uhr.t = UZ.UMZUG_ABLAUF;
  assert.equal((await u.aufraeumen()).spiegel, "geloescht");
  assert.equal(existsSync(spiegel), false); assert.deepEqual(eintrag(), { geloescht: UZ.UMZUG_ABLAUF });
});

// Zweite Prüfrunde von PR #40: Bei unlesbarem Bericht hält das Aufräumen die Fristen trotzdem ein und lässt die Datei, wie sie ist – der beiseite
// gelegte Stand von „test“ geht nach 7 Tagen, die Vergleichsdaten von „live“ sofort (samt Nebendateien), der Spiegel zur festen Frist, nie früher
test("unlesbarer Bericht: Aufräumen hält die Fristen ein (beiseite gelegter Stand, Vergleichsdaten, Spiegel) und lässt die Datei, wie sie ist", async () => {
  for (const kaputt of ["{kaputt", "[]"]) {
    const P = server(), uhr = { t: HEUTE }, pfad = join(P.zustand, BERICHT);
    writeFileSync(pfad, kaputt);
    const spiegel = join(P.umzug, "altsystem"), vglAlt = join(P.umzug, "vergleich-altsystem.sqlite"), vglLive = join(P.umzug, "vergleich-live.sqlite");
    mkdirSync(spiegel, { recursive: true }); writeFileSync(join(spiegel, "db.sqlite"), "erfunden");
    for (const n of ["", "-wal", "-shm"]) { writeFileSync(vglAlt + n, ""); writeFileSync(vglLive + n, ""); }
    const beiseite = join(P.daten, "beiseite", "test.vor-umzug-" + HEUTE);
    mkdirSync(beiseite, { recursive: true }); writeFileSync(join(beiseite, "db.sqlite"), "erfunden");
    const u = aufbau({ c: null, P, uhr });
    // dieselbe Regel für die Aufträge und die Statusseite (1.H8B)
    await assert.rejects(u.arten["umzug-probe"].lauf({ nummer: 1, auftrag: AUFTRAG }), (e) => e.klasse === "bericht_unlesbar");
    assert.equal(schreibeStatus(P, { jetzt: uhr.t, platte: 10, gestartet: HEUTE }).umzug.unlesbar, true);
    assert.match(readFileSync(join(P.status, "index.html"), "utf8"), /<strong>Prüfbericht nicht lesbar\.<\/strong>/);
    assert.deepEqual(await u.aufraeumen(), { verfall: null, spiegel: null, reste: { ordner: [] } }, kaputt);
    assert.equal(["", "-wal", "-shm"].some((n) => existsSync(vglLive + n)), false, "Vergleichsdaten von „live“ sofort weg");
    assert.ok(existsSync(beiseite) && existsSync(spiegel) && existsSync(vglAlt));
    uhr.t = HEUTE + TEST_BEISEITE_MS;
    await u.aufraeumen();
    assert.equal(existsSync(beiseite), false, "beiseite gelegter Stand nach 7 Tagen weg");
    assert.ok(existsSync(spiegel), "Spiegel erst zur festen Frist");
    uhr.t = UZ.UMZUG_ABLAUF - 1;
    await u.aufraeumen();
    assert.ok(existsSync(spiegel));
    uhr.t = UZ.UMZUG_ABLAUF;
    await u.aufraeumen();
    assert.equal([spiegel, ...["", "-wal", "-shm"].map((n) => vglAlt + n)].some((x) => existsSync(x)), false, "Spiegel zur festen Frist weg");
    assert.equal(readFileSync(pfad, "utf8"), kaputt, "der unlesbare Bericht bleibt, wie er ist");
  }
});

// Zweite Prüfrunde von PR #40: Ein einmaliger Lesefehler (EIO) gleich nach dem Vermerk „getauscht“ darf den Bericht nicht durch einen ohne Vermerk
// ersetzen – sonst liefe ein zweiter endgültiger Umzug durch und ersetzte die benutzte Instanz durch den eingefrorenen Altstand
test("einmaliger Lesefehler des Berichts: der Vermerk über den Tausch bleibt, ein zweiter endgültiger Umzug wird abgelehnt", async () => {
  const c = await altsystem({ dateien: 2, chat: 3 }), P = server(), uhr = { t: HEUTE }, pfad = join(P.zustand, BERICHT);
  c.env.UMZUG_EINGEFROREN = "ja";
  const fs = createRequire(import.meta.url)("node:fs"), echt = fs.readFileSync;
  let fehlschlaege = 0;
  fs.readFileSync = function (p, ...rest) {
    if (p === pfad && fehlschlaege === 0 && /"endgueltig":\{"getauscht"/.test(echt.call(fs, p, "utf8"))) {
      fehlschlaege++;
      throw Object.assign(new Error("EIO: i/o error, read (erfunden)"), { code: "EIO" });
    }
    return echt.call(fs, p, ...rest);
  };
  syncBuiltinESMExports();
  try {
    await aufbau({ c, P, uhr }).arten["umzug-endgueltig"].lauf({ nummer: 1, auftrag: AUFTRAG });
  } finally { fs.readFileSync = echt; syncBuiltinESMExports(); }
  assert.equal(fehlschlaege, 1, "der Lesefehler ist eingetreten");
  const x = JSON.parse(readFileSync(pfad, "utf8"));
  assert.equal(x.endgueltig.nummer, 1); assert.equal(x.endgueltig.getauscht, HEUTE);
  assert.equal(x.spiegel.loeschen, HEUTE + SPIEGEL_NACH_MS, "Frist des Spiegels ab dem Tausch");
  const u = aufbau({ c, P, uhr });
  await assert.rejects(u.arten["umzug-endgueltig"].lauf({ nummer: 2, auftrag: { ...AUFTRAG, ersetzen: true } }), (e) => e.klasse === "bereits_umgezogen" && e.ergebnis === "abgelehnt");
  assert.equal(u.zaehl.n, 0, "keine Anfrage ans Altsystem");
});

// Dritte Prüfrunde von PR #40: Ein einmaliger Lesefehler unmittelbar vor dem Tausch (vormerken) lässt den Lauf ablehnen, ohne zu tauschen – sonst
// gälte der vorige Eintrag als „keiner“, und ein danach geordnet gescheiterter Tausch nähme der zurückgekehrten Testkopie ihr Verfallsdatum
test("einmaliger Lesefehler vor dem Tausch: der Lauf lehnt ab, ohne zu tauschen – das Verfallsdatum der Testkopie bleibt", async () => {
  const c = await altsystem({ dateien: 2, chat: 3 }), P = server(), uhr = { t: HEUTE }, pfad = join(P.zustand, BERICHT);
  instanz(P, "test", { teacher: "testkonto" });
  await aufbau({ c, P, uhr }).arten["umzug-probe"].lauf({ nummer: 1, auftrag: AUFTRAG });
  const verfall = JSON.parse(readFileSync(pfad, "utf8")).test.verfall;
  assert.equal(verfall, HEUTE + VERFALL_MS);
  const fs = createRequire(import.meta.url)("node:fs"), echt = fs.readFileSync;
  let fehlschlaege = 0;
  fs.readFileSync = function (p, ...rest) {
    // nur das Lesen, das vormerken selbst aufruft
    if (p === pfad && fehlschlaege === 0 && /\n\s+at leseBericht [^\n]*\n\s+at vormerken \(/.test(new Error().stack)) {
      fehlschlaege++;
      throw Object.assign(new Error("EIO: i/o error, read (erfunden)"), { code: "EIO" });
    }
    return echt.call(fs, p, ...rest);
  };
  syncBuiltinESMExports();
  try {
    // „gesund: false“: Ein Tausch würde geordnet scheitern („gesundheit“) – dazu darf es gar nicht kommen
    await assert.rejects(aufbau({ c, P, uhr, gesund: false }).arten["umzug-probe"].lauf({ nummer: 2, auftrag: { ...AUFTRAG, ersetzen: true } }),
      (e) => e.klasse === "bericht_unlesbar" && e.ergebnis === "abgelehnt");
  } finally { fs.readFileSync = echt; syncBuiltinESMExports(); }
  assert.equal(fehlschlaege, 1, "der Lesefehler ist eingetreten");
  const x = JSON.parse(readFileSync(pfad, "utf8"));
  assert.equal(x.test.verfall, verfall, "das Verfallsdatum der Testkopie bleibt");
  assert.equal(x.bericht.ergebnis, "abgelehnt");
  assert.equal(x.bericht.nummer, 2);
});

test("Abbruch und Fortsetzen: Netz weg, Tagesgrenze, Frist – die laufende Instanz bleibt bis zum Tausch unberührt", async () => {
  const c = await altsystem(), P = server();
  instanz(P, "test", { teacher: "testkonto" });
  const vorher = readFileSync(join(P.daten, "test", "db.sqlite"));
  const uhr = { t: HEUTE };
  let u = aufbau({ c, P, uhr, netz: { wegAb: 35 } });   // bricht beim Laden der Dateien ab
  const e1 = await u.arten["umzug-probe"].lauf({ nummer: 7, auftrag: AUFTRAG }).catch((e) => e);
  assert.equal(e1.klasse, "netz"); assert.ok(e1.weiter > HEUTE); assert.equal(e1.bericht.anfragen > 0, true);
  assert.deepEqual(readFileSync(join(P.daten, "test", "db.sqlite")), vorher, "test unberührt");
  assert.equal(JSON.parse(readFileSync(join(P.zustand, "umzug-bericht.json"), "utf8")).bericht.ergebnis, "wartet");
  u = aufbau({ c, P, uhr, netz: { status429Ab: 3 } });
  const e2 = await u.arten["umzug-probe"].lauf({ nummer: 7, auftrag: AUFTRAG }).catch((e) => e);
  assert.equal(e2.klasse, "tagesgrenze"); assert.equal(e2.weiter, Date.UTC(2026, 11, 22, 0, 5));
  const tickend = { z: HEUTE + 10, get t() { return (this.z += 1000); } };   // jede Abfrage der Uhr eine Sekunde später
  u = aufbau({ c, P, uhr: tickend, fristMs: 2500 });
  const e3 = await u.arten["umzug-probe"].lauf({ nummer: 7, auftrag: AUFTRAG }).catch((e) => e);
  assert.equal(e3.klasse, "frist");
  uhr.t = Date.UTC(2026, 11, 22, 1);
  u = aufbau({ c, P, uhr });
  await u.arten["umzug-probe"].lauf({ nummer: 7, auftrag: AUFTRAG });
  assert.ok(u.zaehl.dateien < 44, "schon geladene Dateien nicht noch einmal");
  assert.equal(lies(join(P.daten, "test", "db.sqlite"), "SELECT count(*) AS n FROM chat")[0].n, 1200);
});

test("zweiter Lauf ohne Änderungen: keine Datei neu, höchstens ein Zehntel der Anfragen; Änderungen erscheinen im Vergleich", async () => {
  const c = await altsystem(), P = server();
  let u = aufbau({ c, P });
  await u.arten["umzug-probe"].lauf({ nummer: 1, auftrag: AUFTRAG });
  const erste = u.zaehl.n;
  u = aufbau({ c, P });
  await u.arten["umzug-probe"].lauf({ nummer: 2, auftrag: { ...AUFTRAG, ersetzen: true } });
  assert.equal(u.zaehl.dateien, 0, "keine Datei neu geladen");
  assert.ok(u.zaehl.n * 10 <= erste, "Anfragen: " + u.zaehl.n + " von " + erste);
  let rb = JSON.parse(readFileSync(join(P.zustand, "umzug-bericht.json"), "utf8")).bericht;
  assert.deepEqual(rb.geaendert, { zeilen: 0, dateien: 0 });
  assert.ok(rb.erwartet >= erste - 5, "Schätzung aus stand: " + rb.erwartet + " / " + erste);
  // eine Zeile weg, eine Datei geändert → Vergleich zeigt es
  c.env.DB.raw.prepare("DELETE FROM chat WHERE rowid = 5").run();
  await c.env.FILES.put("l/" + L1 + "/f/f1", Buffer.from("geändert"));
  u = aufbau({ c, P });
  await u.arten["umzug-probe"].lauf({ nummer: 3, auftrag: { ...AUFTRAG, ersetzen: true } });
  rb = JSON.parse(readFileSync(join(P.zustand, "umzug-bericht.json"), "utf8")).bericht;
  assert.equal(u.zaehl.dateien, 1);
  assert.deepEqual(rb.geaendert, { zeilen: 1, dateien: 1 });
  // eine andere Sitzung geändert → lessons wird neu geholt, der Eltern-Link von L1 kommt in einem neuen Umschlag: zählt nicht als Änderung
  c.env.DB.raw.prepare("UPDATE lessons SET title = 'Neu erfunden', updated_at = 3 WHERE id = ?").run(L2);
  const umschlag = lies(join(P.umzug, "altsystem", "db.sqlite"), "SELECT parent_sealed FROM lessons WHERE id = ?", L1)[0].parent_sealed;
  u = aufbau({ c, P });
  await u.arten["umzug-probe"].lauf({ nummer: 4, auftrag: { ...AUFTRAG, ersetzen: true } });
  rb = JSON.parse(readFileSync(join(P.zustand, "umzug-bericht.json"), "utf8")).bericht;
  assert.notEqual(lies(join(P.umzug, "altsystem", "db.sqlite"), "SELECT parent_sealed FROM lessons WHERE id = ?", L1)[0].parent_sealed, umschlag, "neuer Umschlag");
  assert.deepEqual(rb.geaendert, { zeilen: 1, dateien: 0 });
});

test("Prüfung: eine abweichende Zeile im Spiegel verhindert den Tausch; ungesunde Instanz → alter Stand zurück", async () => {
  const c = await altsystem(), P = server();
  instanz(P, "test", { teacher: "testkonto" });
  const vorher = readFileSync(join(P.daten, "test", "db.sqlite"));
  let u = aufbau({ c, P, gesund: false });
  await assert.rejects(u.arten["umzug-probe"].lauf({ nummer: 1, auftrag: AUFTRAG }), (e) => e.klasse === "gesundheit");
  assert.deepEqual(readFileSync(join(P.daten, "test", "db.sqlite")), vorher, "zurückgerollt");
  assert.equal(JSON.parse(readFileSync(join(P.zustand, BERICHT), "utf8")).test, undefined, "kein Verfallsdatum für eine Kopie, die es nicht gibt");
  assert.ok(existsSync(join(P.daten, "test", "sicherung", "schluessel.json")));
  // Spiegel manipulieren: eine Zeile entfernen und als „fertig“ markiert lassen → stand passt nicht → wird neu geholt; Inhalt eines Spiegel-Inhalts
  // verändern → Prüfung der Inhalte schlägt an, nichts wird getauscht
  const sp = join(P.umzug, "altsystem");
  const z = new DatabaseSync(join(sp, "zustand.sqlite"));
  const inhalt = z.prepare("SELECT inhalt FROM dateien LIMIT 1").get().inhalt;
  z.close();
  writeFileSync(join(sp, "inhalte", inhalt), "manipuliert!!");
  u = aufbau({ c, P });
  await assert.rejects(u.arten["umzug-probe"].lauf({ nummer: 2, auftrag: AUFTRAG }), (e) => e.klasse === "pruefung");
  const rb = JSON.parse(readFileSync(join(P.zustand, "umzug-bericht.json"), "utf8")).bericht;
  assert.equal(rb.ergebnis, "abweichung");
  assert.ok(rb.abweichungen.includes("dateien") || rb.abweichungen.includes("dateien_fehlen"), rb.abweichungen.join());
  assert.deepEqual(readFileSync(join(P.daten, "test", "db.sqlite")), vorher, "nicht getauscht");
});

test("Regeln: nicht leeres Ziel ohne „ersetzen“, falsche und nicht feststellbare Schlüssel – nichts wird importiert", async () => {
  const c = await altsystem();
  let P = server();
  instanz(P, "test", { teacher: "testkonto", inhalt: true });
  let u = aufbau({ c, P });
  await assert.rejects(u.arten["umzug-probe"].lauf({ nummer: 1, auftrag: AUFTRAG }), (e) => e.ergebnis === "abgelehnt" && e.klasse === "ziel_nicht_leer");
  assert.equal(u.zaehl.n, 0, "keine Anfrage ans Altsystem");
  // falscher Verschlüsselungs-Schlüssel auf dem Server → stand passt nicht → „nein“
  P = server({ ver: VER_FREMD });
  u = aufbau({ c, P });
  await assert.rejects(u.arten["umzug-probe"].lauf({ nummer: 2, auftrag: AUFTRAG }), (e) => e.klasse === "schluessel_falsch");
  assert.equal(JSON.parse(readFileSync(join(P.zustand, "umzug-bericht.json"), "utf8")).bericht.schluessel, "nein");
  assert.equal(u.zaehl.n, 1);
  assert.ok(!existsSync(join(P.daten, "test")));
  // Signatur-Schlüssel passt nicht (Altsystem antwortet wie eine unbekannte Route) → „nicht feststellbar“
  P = server();
  writeFileSync(join(P.etc, "umzug", "signatur.pem"), pem(generateKeyPairSync("ed25519").privateKey));
  u = aufbau({ c, P });
  await assert.rejects(u.arten["umzug-probe"].lauf({ nummer: 3, auftrag: AUFTRAG }), (e) => e.klasse === "nicht_feststellbar");
  const rb = JSON.parse(readFileSync(join(P.zustand, "umzug-bericht.json"), "utf8")).bericht;
  assert.equal(rb.schluessel, "nicht feststellbar");
  schreibeStatus(P, { jetzt: HEUTE, platte: 10, gestartet: HEUTE });
  assert.match(readFileSync(join(P.status, "index.html"), "utf8"), /Schlüssel im Altsystem gehören zu diesem Server<\/th><td><strong>nicht feststellbar<\/strong>/);
});

test("testdaten-auffrischen: stimmige Kopie von live → entschärft auf test; live unverändert; Bericht nennt offene Runden", async () => {
  const c = await altsystem(), P = server();
  c.env.UMZUG_EINGEFROREN = "ja";
  let u = aufbau({ c, P });
  await u.arten["umzug-endgueltig"].lauf({ nummer: 1, auftrag: AUFTRAG });
  instanz(P, "test", { teacher: "testkonto" });
  // live in Gebrauch: Anmeldungen, Geräte, Beamer, Schülerzugänge, Eltern-Link, Kollegium – nichts davon darf auf „test“ landen
  const ldb = new DatabaseSync(join(P.daten, "live", "db.sqlite"));
  ldb.exec("INSERT INTO teacher_tokens (token_hash, device_hash, created_at, expires_at, last_used) VALUES ('tt2', 'dh2', 1, 9999999999999, 1)");
  ldb.exec("INSERT INTO trusted_devices (device_hash, label, created_at, last_login) VALUES ('dh2', 'iPad', 1, 1)");
  ldb.exec("INSERT INTO beamer_pairs (code, key_hash, created_at) VALUES ('BEAM34', 'kh2', 1)");
  ldb.exec("INSERT INTO student_devices (id, token_hash, klass, subject, created_at, last_seen) VALUES ('dev2', 'sth2', '5a', 'eth', 1, 1)");
  ldb.prepare("INSERT INTO student_access (device_id, lesson_id, joined_at) VALUES ('dev2', ?, 1)").run(L2);
  ldb.prepare("UPDATE lessons SET parent_hash = 'ph2' WHERE id = ?").run(L2);
  ldb.close();
  const liveVorher = readFileSync(join(P.daten, "live", "db.sqlite"));
  u = aufbau({ c, P });
  await u.arten["testdaten-auffrischen"].lauf({ nummer: 2, auftrag: AUFTRAG });
  assert.deepEqual(readFileSync(join(P.daten, "live", "db.sqlite")), liveVorher, "live unverändert");
  const db = join(P.daten, "test", "db.sqlite");
  assert.deepEqual(lies(db, "SELECT username FROM teacher").map((x) => x.username), ["testkonto"]);
  assert.equal(lies(db, "SELECT count(*) AS n FROM colleague_links")[0].n, 0);
  assert.equal(lies(db, "SELECT count(*) AS n FROM lessons WHERE parent_sealed IS NOT NULL OR parent_hash IS NOT NULL")[0].n, 0);
  for (const t of ["teacher_tokens", "trusted_devices", "beamer_pairs", "student_devices", "student_access", "trash", "podcasts", "locks"]) assert.equal(lies(db, "SELECT count(*) AS n FROM " + t)[0].n, 0, t);
  assert.ok(lies(join(P.daten, "live", "db.sqlite"), "SELECT count(*) AS n FROM student_access")[0].n > 0, "live hat sie noch");
  assert.equal(lies(db, "SELECT count(*) AS n FROM units WHERE revise IS NOT NULL")[0].n, 0);
  assert.deepEqual(lies(db, "SELECT key FROM settings ORDER BY key").map((x) => x.key), ["subjects"]);
  assert.ok(lies(db, "SELECT code FROM lessons").every((x) => x.code !== "ABC234" && x.code !== "XYZ789"));
  const keys = lies(join(P.daten, "test", "dateien", "verzeichnis.sqlite"), "SELECT key FROM objekte").map((x) => x.key);
  assert.ok(keys.length === 44 && !keys.some((k) => k.startsWith("podcast/") || k.startsWith("trash/")));
  const rb = JSON.parse(readFileSync(join(P.zustand, "umzug-bericht.json"), "utf8"));
  assert.equal(rb.bericht.schluessel, "entfällt");
  assert.deepEqual(rb.bericht.offen, { umfragen: 1, sammlungen: 1, plenum: 1 });
  assert.equal(rb.test.verfall, HEUTE + VERFALL_MS);
  // die Vergleichsdaten (Dateischlüssel von „live“) gehen mit der Testkopie
  const vgl = join(P.umzug, "vergleich-live.sqlite");
  await u.aufraeumen(); assert.ok(existsSync(vgl));
  for (const n of ["-wal", "-shm"]) writeFileSync(vgl + n, "");   // Nebendateien eines hart abgebrochenen Laufs gehen mit
  u.uhr.t = HEUTE + VERFALL_MS;
  await u.aufraeumen();
  assert.equal([vgl, vgl + "-wal", vgl + "-shm"].some((x) => existsSync(x)), false);
  assert.equal(JSON.parse(readFileSync(join(P.zustand, "umzug-bericht.json"), "utf8")).test.geloescht, HEUTE + VERFALL_MS);
});

test("Verfall der Testkopie: nach 30 Tagen (vorgestellte Uhr) leer, der Testzugang bleibt", async () => {
  const c = await altsystem(), P = server();
  instanz(P, "test", { teacher: "testkonto" });
  const uhr = { t: HEUTE };
  let u = aufbau({ c, P, uhr });
  await u.arten["umzug-probe"].lauf({ nummer: 1, auftrag: AUFTRAG });
  uhr.t = HEUTE + VERFALL_MS - 1;
  assert.equal(await u.verfall(), null);
  uhr.t = HEUTE + VERFALL_MS;
  assert.equal(await u.verfall(), "geloescht");
  const db = join(P.daten, "test", "db.sqlite");
  assert.deepEqual(lies(db, "SELECT username FROM teacher").map((x) => x.username), ["testkonto"]);
  assert.equal(lies(db, "SELECT count(*) AS n FROM lessons")[0].n, 0);
  assert.equal(lies(join(P.daten, "test", "dateien", "verzeichnis.sqlite"), "SELECT count(*) AS n FROM objekte")[0].n, 0);
  assert.equal(lies(join(P.daten, "test", "raeume.sqlite"), "SELECT count(*) AS n FROM werte")[0].n, 0);
  assert.ok(existsSync(join(P.daten, "test", "sicherung", "schluessel.json")));
  const rb = JSON.parse(readFileSync(join(P.zustand, "umzug-bericht.json"), "utf8"));
  assert.equal(rb.test.geloescht, HEUTE + VERFALL_MS);
  assert.equal(await u.verfall(), null, "nur einmal");
  // ohne Testzugang bleibt die Instanz ohne Lehrkraft (Zugang dann nur mit dem Einrichtungscode)
  const P2 = server();
  u = aufbau({ c, P: P2, uhr: { t: HEUTE } });
  await u.arten["umzug-probe"].lauf({ nummer: 1, auftrag: AUFTRAG });
  assert.equal(lies(join(P2.daten, "test", "db.sqlite"), "SELECT count(*) AS n FROM teacher")[0].n, 0);
});

test("Auftragsdatei: avv Pflicht (gültiges Datum, nicht in der Zukunft), ersetzen nur boolesch; wartet → setzt fort; Absturz → wartet", async () => {
  const arten = { "umzug-probe": { felder: FELDER, fortsetzbar: true, lauf: async () => ({}) } };
  const datei = (o) => JSON.stringify({ nummer: 1, art: "umzug-probe", installation: "abcd-efgh-jkmn", ablauf: "2027-01-31", ...o });
  const p = (o) => pruefeAuftrag("1-umzug-probe.json", datei(o), { arten, kennung: "abcd-efgh-jkmn", jetzt: HEUTE });
  assert.equal(p({}).klasse, "avv_fehlt");
  assert.equal(p({ avv: "2026-13-01" }).klasse, "avv");
  assert.equal(p({ avv: "2026-12-22" }).klasse, "avv", "in der Zukunft");
  assert.equal(p({ avv: 20261201 }).klasse, "avv");
  assert.equal(p({ avv: "2026-12-01", ersetzen: "ja" }).klasse, "ersetzen");
  assert.equal(p({ avv: "2026-12-01", sonst: 1 }).klasse, "unbekanntes_feld");
  assert.deepEqual(p({ avv: "2026-12-01", ersetzen: true }).auftrag.ersetzen, true);
  // fortsetzen
  const ordner = mkdtempSync(join(tmpdir(), "uk-auftrag-"));
  WEGWERF.push(ordner);
  writeFileSync(join(ordner, "1-umzug-probe.json"), datei({ avv: "2026-12-01" }));
  let n = 0, uhr = HEUTE;
  arten["umzug-probe"].lauf = async ({ auftrag }) => { n++; assert.equal(auftrag.avv, "2026-12-01"); if (n === 1) throw Object.assign(new Error("x"), { klasse: "tagesgrenze", weiter: HEUTE + 3600e3, bericht: { anfragen: 5 } }); return { anfragen: 9 }; };
  const zustand = { erledigt: {} }, speichern = () => {};
  await fuehreAus({ ordner, zustand, speichern, arten, kennung: "abcd-efgh-jkmn", jetzt: () => uhr });
  assert.equal(zustand.erledigt["1"].ergebnis, "wartet");
  assert.equal(zustand.erledigt["1"].naechster, HEUTE + 3600e3);
  await fuehreAus({ ordner, zustand, speichern, arten, kennung: "abcd-efgh-jkmn", jetzt: () => uhr });
  assert.equal(n, 1, "vor dem Zeitpunkt nicht");
  uhr = HEUTE + 3600e3;
  await fuehreAus({ ordner, zustand, speichern, arten, kennung: "abcd-efgh-jkmn", jetzt: () => uhr });
  assert.equal(zustand.erledigt["1"].ergebnis, "erledigt"); assert.equal(n, 2);
  await fuehreAus({ ordner, zustand, speichern, arten, kennung: "abcd-efgh-jkmn", jetzt: () => uhr });
  assert.equal(n, 2, "danach nie wieder");
  // Absturz mitten im Lauf: fortsetzbar → wartet (höchstens dreimal), sonst fehler
  const z2 = { erledigt: { "1": { art: "umzug-probe", ergebnis: "läuft", zeit: 1 } } };
  arten["umzug-probe"].lauf = async () => { throw Object.assign(new Error("x"), { klasse: "fehler" }); };
  const leerOrdner = mkdtempSync(join(tmpdir(), "uk-leer-")); WEGWERF.push(leerOrdner);
  await fuehreAus({ ordner: leerOrdner, zustand: z2, speichern, arten, kennung: "abcd-efgh-jkmn", jetzt: () => uhr });
  assert.equal(z2.erledigt["1"].ergebnis, "verfallen", "Datei nicht mehr im freigegebenen Stand → nicht fortgesetzt");
  const z3 = { erledigt: { "1": { art: "umzug-probe", ergebnis: "läuft", zeit: 1, abbrueche: 3 } } };
  await fuehreAus({ ordner, zustand: z3, speichern, arten, kennung: "abcd-efgh-jkmn", jetzt: () => uhr });
  assert.equal(z3.erledigt["1"].ergebnis, "fehler"); assert.equal(z3.erledigt["1"].klasse, "abgebrochen");
  // abgelehnt bleibt abgelehnt
  const z4 = { erledigt: {} };
  arten["umzug-probe"].lauf = async () => { throw Object.assign(new Error("x"), { klasse: "ziel_nicht_leer", ergebnis: "abgelehnt" }); };
  await fuehreAus({ ordner, zustand: z4, speichern, arten, kennung: "abcd-efgh-jkmn", jetzt: () => uhr });
  assert.equal(z4.erledigt["1"].ergebnis, "abgelehnt");
  rmSync(ordner, { recursive: true, force: true });
});

// Gegenlesen (pruefer) zu 1.H7: Netz oder Cloudflare schon beim ersten „stand“ weg → „wartet“ (Kriterium 7), nicht endgültig gescheitert
test("Netz weg oder 5xx schon beim ersten „stand“: der Auftrag wartet und setzt danach fort", async () => {
  const c = await altsystem({ dateien: 3, chat: 20 }), P = server();
  const uhr = { t: HEUTE };
  for (const netz of [{ wegAb: 0 }, { status503Bis: 99 }]) {
    const u = aufbau({ c, P, uhr, netz });
    const e = await u.arten["umzug-probe"].lauf({ nummer: 1, auftrag: AUFTRAG }).catch((x) => x);
    assert.equal(e.klasse, netz.wegAb === 0 ? "netz" : "altsystem"); assert.ok(e.weiter > uhr.t, "weiter gesetzt");
    const rb = JSON.parse(readFileSync(join(P.zustand, "umzug-bericht.json"), "utf8")).bericht;
    assert.equal(rb.ergebnis, "wartet"); assert.equal(rb.schluessel, "nicht feststellbar");
  }
  const u = aufbau({ c, P, uhr, netz: { status503Bis: 2 } });   // zwei Fehlversuche, dann antwortet das Altsystem
  await u.arten["umzug-probe"].lauf({ nummer: 1, auftrag: AUFTRAG });
  assert.equal(JSON.parse(readFileSync(join(P.zustand, "umzug-bericht.json"), "utf8")).bericht.ergebnis, "getauscht");
});

// Gegenlesen: eine Sitzung, die zwischen dem Abruf der Tabellen und dem ihres Raums gelöscht wird, bricht die Probe nicht ab – der Bericht
// zeigt die Änderung, die Statusseite sagt „mit Abweichungen“
test("Probe: Sitzung währenddessen gelöscht → Raum fällt weg, „raeume_geaendert“, Statusseite „mit Abweichungen“", async () => {
  const c = await altsystem({ dateien: 3, chat: 20 }), P = server();
  const u = aufbau({ c, P, netz: { vorRaum: () => c.env.DB.raw.prepare("DELETE FROM lessons WHERE id = ?").run(L2) } });
  await u.arten["umzug-probe"].lauf({ nummer: 1, auftrag: AUFTRAG });
  const rb = JSON.parse(readFileSync(join(P.zustand, "umzug-bericht.json"), "utf8")).bericht;
  assert.equal(rb.ergebnis, "getauscht"); assert.deepEqual(rb.abweichungen, ["raeume_geaendert"]);
  schreibeStatus(P, { jetzt: HEUTE, platte: 10, gestartet: HEUTE });
  const html = readFileSync(join(P.status, "index.html"), "utf8");
  assert.match(html, /<strong>mit Abweichungen<\/strong>/); assert.doesNotMatch(html, /ohne Abweichung/);
});

// Gegenlesen: Der Spiegel heilt sich – eine dort fehlende Zeile (Tabelle als „fertig“ vermerkt, Stand des Altsystems unverändert) wird
// neu geholt; eine im Aufbau fehlende Zeile meldet die Prüfung (Kriterium 9)
test("Prüfung: Zeile fehlt im Spiegel → Tabelle neu geholt; Zeile fehlt im Aufbau → Abweichung", async () => {
  const c = await altsystem({ dateien: 3, chat: 300 }), P = server();
  let u = aufbau({ c, P });
  await u.arten["umzug-probe"].lauf({ nummer: 1, auftrag: AUFTRAG });
  const sp = join(P.umzug, "altsystem");
  const db = new DatabaseSync(join(sp, "db.sqlite")); db.prepare("DELETE FROM chat WHERE rowid = 7").run(); db.close();
  u = aufbau({ c, P });
  await u.arten["umzug-probe"].lauf({ nummer: 2, auftrag: { ...AUFTRAG, ersetzen: true } });
  const rb = JSON.parse(readFileSync(join(P.zustand, "umzug-bericht.json"), "utf8")).bericht;
  assert.equal(rb.ergebnis, "getauscht"); assert.deepEqual(rb.abweichungen, []);
  assert.equal(lies(join(sp, "db.sqlite"), "SELECT count(*) AS n FROM chat")[0].n, 300, "Spiegel wieder vollständig");
  assert.equal(lies(join(P.daten, "test", "db.sqlite"), "SELECT count(*) AS n FROM chat")[0].n, 300);
  // Aufbau ohne eine Zeile gegen den Spiegel prüfen
  const neu = join(P.daten, "probe-kopie");
  spawnSync("cp", ["-a", join(P.daten, "test"), neu]);
  const vorher = await pruefeAufbau({ quelleDb: join(sp, "db.sqlite"), neu, ziel: "test" });
  assert.deepEqual(vorher.abweichungen, []);
  const n = new DatabaseSync(join(neu, "db.sqlite")); n.prepare("DELETE FROM chat WHERE rowid = 11").run(); n.close();
  const nachher = await pruefeAufbau({ quelleDb: join(sp, "db.sqlite"), neu, ziel: "test" });
  assert.ok(nachher.abweichungen.includes("tabelle") && nachher.abweichungen.includes("zeilen"), nachher.abweichungen.join());
});

// Gegenlesen: vor dem Bauen reicht der Platz für die zweite Kopie (plus Reserve) – sonst Abbruch, bevor die Platte voll ist
test("Platz: reicht er zum Bauen nicht, bricht der Lauf ab – nichts getauscht, kein halber Aufbau", async () => {
  const c = await altsystem({ dateien: 3, chat: 20 }), P = server();
  instanz(P, "test", { teacher: "testkonto" });
  const vorher = readFileSync(join(P.daten, "test", "db.sqlite"));
  const u = aufbau({ c, P, platzFrei: (p) => (p === P.daten ? 2 * 1024 ** 3 + 1000 : 1e15) });
  const e = await u.arten["umzug-probe"].lauf({ nummer: 1, auftrag: { ...AUFTRAG, ersetzen: true } }).catch((x) => x);
  assert.equal(e.klasse, "platte");
  assert.deepEqual(readFileSync(join(P.daten, "test", "db.sqlite")), vorher);
  assert.equal(existsSync(join(P.daten, "test.umzug-neu")), false);
});

// Gegenlesen: eine vollständig geladene, noch nicht umbenannte Zwischendatei wird ohne Anfrage übernommen, wenn der MD5 der Liste passt
test("Fortsetzen: vollständige Zwischendatei ohne Anfrage übernommen (MD5 passt), sonst neu geladen", async () => {
  const c = await altsystem({ dateien: 3, chat: 20 }), P = server();
  let u = aufbau({ c, P });
  await u.arten["umzug-probe"].lauf({ nummer: 1, auftrag: AUFTRAG });
  const sp = join(P.umzug, "altsystem"), key = "l/" + L1 + "/f/f1", tmp = join(sp, "tmp", createHash("sha256").update(key).digest("hex").slice(0, 40));
  for (const [inhalt, laden] of [["Hallo erfundene Datei", 0], ["Hallo erfundene DATEI", 1]]) {
    const z = new DatabaseSync(join(sp, "zustand.sqlite")); z.prepare("DELETE FROM dateien WHERE key = ?").run(key); z.close();
    writeFileSync(tmp, inhalt);
    u = aufbau({ c, P });
    await u.arten["umzug-probe"].lauf({ nummer: 2 + laden, auftrag: { ...AUFTRAG, ersetzen: true } });
    assert.equal(u.zaehl.dateien, laden, inhalt);
    assert.equal(lies(join(sp, "zustand.sqlite"), "SELECT md5 FROM dateien WHERE key = ?", key)[0].md5, createHash("md5").update("Hallo erfundene Datei").digest("hex"));
    assert.equal(existsSync(tmp), false);
  }
});

// Gegenlesen (Muss): „stand“ zählt höchstens STAND_LISTEN Seiten der R2-Liste; hat das Altsystem mehr Dateien, vergleicht der Import genauso
// viele vom Anfang seiner vollständigen Liste (dieselbe Reihenfolge: Schlüssel in Byte-Reihenfolge)
test("Dateien: Vergleich mit einem unvollständig gezählten „stand“ (mehr als STAND_LISTEN Seiten)", () => {
  const d = mkdtempSync(join(tmpdir(), "uk-spiegel-")); WEGWERF.push(d);
  const sp = oeffneSpiegel(join(d, "s"));
  try {
    const ins = sp.z.prepare("INSERT INTO liste(key, groesse) VALUES(?, ?)");
    for (const [k, g] of [["l/Ä", 4], ["l/z", 1], ["l/a", 2], ["l/B", 3]]) ins.run(k, g);   // Byte-Reihenfolge: l/B, l/a, l/z, l/Ä
    assert.equal(dateienGeaendert(sp, { dateien: { anzahl: 2, bytes: 5, vollstaendig: false } }), false, "l/B + l/a");
    assert.equal(dateienGeaendert(sp, { dateien: { anzahl: 3, bytes: 6, vollstaendig: false } }), false, "… + l/z");
    assert.equal(dateienGeaendert(sp, { dateien: { anzahl: 3, bytes: 9, vollstaendig: false } }), true);
    assert.equal(dateienGeaendert(sp, { dateien: { anzahl: 5, bytes: 10, vollstaendig: false } }), true, "Liste kürzer als gezählt");
    assert.equal(dateienGeaendert(sp, { dateien: { anzahl: 4, bytes: 10, vollstaendig: true } }), false);
    assert.equal(dateienGeaendert(sp, { dateien: { anzahl: 3, bytes: 6, vollstaendig: true } }), true, "vollständig gezählt: alle vergleichen");
  } finally { sp.schliessen(); }
});

// Nachprüfung sicherheit (N2, N3): vom Sicherungsordner der Testinstanz nur ein echter Ordner und nur die Felder der Sicherung; Reste hart
// abgebrochener Läufe räumt der Zeitgeber weg
test("Schlüssel der Testinstanz: kein Verweis als Ordner, nur geprüfte Felder; aufraeumen entfernt Reste abgebrochener Läufe", async () => {
  const d = mkdtempSync(join(tmpdir(), "uk-schluessel-")); WEGWERF.push(d);
  const oeff = Buffer.alloc(32, 7).toString("base64");
  mkdirSync(join(d, "a", "sicherung"), { recursive: true });
  writeFileSync(join(d, "a", "sicherung", "schluessel.json"), JSON.stringify({ oeffentlich: oeff, fingerabdruck: "falsch", erstellt: 5, privat: "geheim" }));
  assert.equal(uebernimmSchluessel(join(d, "a", "sicherung", "schluessel.json"), join(d, "z1")), true);
  const j = JSON.parse(readFileSync(join(d, "z1", "schluessel.json"), "utf8"));
  assert.deepEqual(Object.keys(j).sort(), ["erstellt", "fingerabdruck", "oeffentlich"]);
  assert.equal(j.oeffentlich, oeff); assert.match(j.fingerabdruck, /^[0-9a-f]{4}( [0-9a-f]{4}){3}$/); assert.notEqual(j.fingerabdruck, "falsch");
  mkdirSync(join(d, "b"));
  spawnSync("ln", ["-s", join(d, "a", "sicherung"), join(d, "b", "sicherung")]);
  assert.equal(uebernimmSchluessel(join(d, "b", "sicherung", "schluessel.json"), join(d, "z2")), false, "Ordner als Verweis");
  writeFileSync(join(d, "a", "sicherung", "schluessel.json"), JSON.stringify({ oeffentlich: "kein Schlüssel" }));
  assert.equal(uebernimmSchluessel(join(d, "a", "sicherung", "schluessel.json"), join(d, "z3")), false);
  const P = server();
  const u = aufbau({ c: await altsystem({ dateien: 1, chat: 1 }), P });
  for (const x of [join(P.umzug, "abzug-live"), join(P.daten, "test.umzug-neu"), join(P.daten, "live.umzug-neu")]) { mkdirSync(x, { recursive: true }); writeFileSync(join(x, "db.sqlite"), "x"); }
  await u.aufraeumen();
  for (const x of [join(P.umzug, "abzug-live"), join(P.daten, "test.umzug-neu"), join(P.daten, "live.umzug-neu")]) assert.equal(existsSync(x), false, x);
});

// Gegenlesen (pruefer S2, Nachprüfung sicherheit): „test“ wird nicht ohne Sicherung ersetzt – der bisherige Stand liegt in einem Ordner nur für
// root (die Testinstanz liest ihn nicht mehr), höchstens 7 Tage und nie über das Verfallsdatum der Kopie darin; der Verfall löscht ihn sofort mit
test("Testkopie: der bisherige Stand bleibt beiseite (nur root) – höchstens 7 Tage, nie über sein Verfallsdatum; der Verfall löscht ihn sofort", async () => {
  const c = await altsystem({ dateien: 2, chat: 10 }), P = server();
  instanz(P, "test", { teacher: "testkonto", inhalt: true });
  const uhr = { t: HEUTE }, ERSETZEN = { ...AUFTRAG, ersetzen: true }, ablage = join(P.daten, "beiseite");
  const u = aufbau({ c, P, uhr });
  const beiseite = () => (existsSync(ablage) ? readdirSync(ablage).filter((n) => /^test\.vor-umzug-\d+$/.test(n)) : []);
  const zustand = () => JSON.parse(readFileSync(join(P.zustand, "umzug-bericht.json"), "utf8"));
  const statusHtml = () => { schreibeStatus(P, { jetzt: uhr.t, platte: 10, gestartet: HEUTE }); return readFileSync(join(P.status, "index.html"), "utf8"); };
  await u.arten["umzug-probe"].lauf({ nummer: 1, auftrag: ERSETZEN });
  assert.deepEqual(beiseite(), ["test.vor-umzug-" + HEUTE]);
  assert.equal(statSync(ablage).mode & 0o777, 0o700, "Ordner nur für seinen Besitzer (auf dem Server root)");
  assert.deepEqual(readdirSync(P.daten).filter((n) => n.startsWith("test.")), [], "nichts neben den Instanzen");
  assert.deepEqual(lies(join(ablage, beiseite()[0], "db.sqlite"), "SELECT title FROM lessons").map((x) => x.title), ["Testinhalt"], "bisheriger Stand unverändert");
  assert.deepEqual(zustand().testBeiseite, { ordner: "test.vor-umzug-" + HEUTE, loeschen: HEUTE + TEST_BEISEITE_MS });
  assert.match(statusHtml(), /Bisheriger Stand von „test“ \(beiseite, nur für root\)<\/th><td>wird spätestens am [^<]+ gelöscht/);
  uhr.t = HEUTE + TEST_BEISEITE_MS - 1; await u.aufraeumen(); assert.equal(beiseite().length, 1);
  uhr.t = HEUTE + TEST_BEISEITE_MS; await u.aufraeumen(); assert.deepEqual(beiseite(), []);
  assert.equal(zustand().testBeiseite, undefined, "Eintrag mit dem Ordner weg");
  assert.ok(!statusHtml().includes("Bisheriger Stand"));
  // zweite Probe einen Tag vor dem Verfall der ersten Kopie: die liegt jetzt beiseite – gelöscht zu ihrem Verfallsdatum, nicht 7 Tage später
  const t2 = HEUTE + VERFALL_MS - 864e5;
  uhr.t = t2;
  await u.arten["umzug-probe"].lauf({ nummer: 2, auftrag: ERSETZEN });
  assert.deepEqual(beiseite(), ["test.vor-umzug-" + t2]);
  assert.equal(zustand().testBeiseite.loeschen, HEUTE + VERFALL_MS);
  assert.equal(lies(join(ablage, beiseite()[0], "db.sqlite"), "SELECT count(*) AS n FROM chat")[0].n, 10, "die erste importierte Kopie");
  uhr.t = HEUTE + VERFALL_MS - 1; await u.aufraeumen(); assert.equal(beiseite().length, 1);
  uhr.t = HEUTE + VERFALL_MS; await u.aufraeumen(); assert.deepEqual(beiseite(), []);
  // dritte Probe: nur ein Stand beiseite; der Verfall der Kopie löscht ihn mit
  const t3 = t2 + 3600e3;
  uhr.t = t3;
  await u.arten["umzug-probe"].lauf({ nummer: 3, auftrag: ERSETZEN });
  assert.deepEqual(beiseite(), ["test.vor-umzug-" + t3]);
  uhr.t = t3 + VERFALL_MS;
  assert.equal(await u.verfall(), "geloescht");
  assert.deepEqual(beiseite(), []);
  assert.equal(zustand().testBeiseite, undefined);
  // vierte Probe; die Kopie ist verfallen, ihr Löschen aber gerade gescheitert (neuer Versuch erst in einer Stunde) – der beiseite gelegte, ältere
  // Stand geht trotzdem
  const t4 = uhr.t + 60e3;
  uhr.t = t4;
  await u.arten["umzug-probe"].lauf({ nummer: 4, auftrag: ERSETZEN });
  assert.equal(beiseite().length, 1);
  const x = zustand(); x.test = { ...x.test, verfall: t4 + 1000, versuch: t4 + 1000, klasse: "anhalten" }; writeFileSync(join(P.zustand, "umzug-bericht.json"), JSON.stringify(x));
  uhr.t = t4 + 2000;
  const r = await u.aufraeumen();
  assert.equal(r.verfall, null, "Verfall wartet auf seinen neuen Versuch");
  assert.deepEqual(beiseite(), []);
});

// 1.H8B: Am Ende jedes Laufs löscht ein finally die Zwischenordner. Ein Fehler dabei ersetzte den Ausgang des Laufs – ein gelungener stand unter
// „Aufträge“ als „fehler (fehler)“, ein gescheiterter ohne seinen eigentlichen Grund.
test("Aufräumen am Ende eines Laufs scheitert: Der Ausgang bleibt, jeder Ordner wird versucht, der nächste Durchgang holt es nach", async () => {
  const P = server(), uhr = { t: HEUTE }, abzug = join(P.umzug, "abzug-live"), neu = join(P.daten, "test.umzug-neu");
  const zustand = () => { try { return JSON.parse(readFileSync(join(P.zustand, BERICHT), "utf8")); } catch { return {}; } };
  instanz(P, "live", { teacher: "erfunden", inhalt: true, voll: true });
  instanz(P, "test", { teacher: "testkonto" });
  // Aufträge wie auf dem Server ausführen; ihr Bericht wird vor dem Aufräumen geschrieben – erst ab da scheitert das Löschen
  const ordner = join(P.wurzel || P.zustand, "auftraege-erfunden"), az = { erledigt: {} };
  mkdirSync(ordner, { recursive: true });
  const fuehre = async (nummer, art, u) => {
    writeFileSync(join(ordner, nummer + "-" + art + ".json"), JSON.stringify({ nummer, art, installation: "abcd-efgh-2345", ablauf: "2027-02-01", ersetzen: true, ...AUFTRAG }));
    await fuehreAus({ ordner, zustand: az, speichern() {}, arten: u.arten, kennung: "abcd-efgh-2345", jetzt: () => uhr.t });
    return az.erledigt[nummer];
  };
  const amEnde = (nummer, ...ordner) => plattenfehler("rmSync", (p) => ordner.includes(p) && zustand().bericht?.nummer === nummer);

  // testdaten-auffrischen gelingt: „erledigt“, obwohl sich keiner der beiden Ordner löschen lässt
  let f = amEnde(1, abzug, neu);
  try {
    const e = await fuehre(1, "testdaten-auffrischen", aufbau({ c: null, P, uhr }));
    assert.equal(e.ergebnis, "erledigt", e.klasse);
  } finally { f.weg(); }
  assert.deepEqual(f.pfade, [abzug, neu], "beide versucht");
  assert.equal(zustand().bericht.ergebnis, "getauscht"); assert.equal(zustand().test.verfall, HEUTE + VERFALL_MS);
  assert.ok(existsSync(abzug));
  await aufbau({ c: null, P, uhr }).aufraeumen();
  assert.equal(existsSync(abzug), false, "der nächste Durchgang löscht den unentschärften Abzug");

  // testdaten-auffrischen scheitert (Instanz danach nicht gesund → alter Stand zurück): der eigentliche Grund bleibt; der andere Ordner geht trotzdem
  f = amEnde(2, abzug);
  try {
    const e = await fuehre(2, "testdaten-auffrischen", aufbau({ c: null, P, uhr, gesund: false }));
    assert.deepEqual([e.ergebnis, e.klasse], ["fehler", "gesundheit"]);
  } finally { f.weg(); }
  assert.deepEqual(f.pfade, [abzug]); assert.equal(existsSync(neu), false, "der zweite Ordner geht trotz des Fehlers beim ersten");

  // umzug-probe scheitert ebenso: der eigentliche Grund, nicht der Fehler beim Aufräumen
  f = amEnde(3, neu);
  try {
    const e = await fuehre(3, "umzug-probe", aufbau({ c: await altsystem({ dateien: 1, chat: 1 }), P, uhr, gesund: false }));
    assert.deepEqual([e.ergebnis, e.klasse], ["fehler", "gesundheit"]);
  } finally { f.weg(); }
  assert.deepEqual(f.pfade, [neu]); assert.ok(existsSync(neu));
  await aufbau({ c: null, P, uhr }).aufraeumen();
  assert.equal(existsSync(neu), false);
});

// 1.H8B: Nach dem gelungenen Tausch löscht tausche ältere beiseite gelegte Stände. Ein Fehler dabei galt als gescheiterter Tausch: Bericht
// „abgebrochen – nichts übernommen“, das Verfallsdatum der alten Kopie galt für die neue – und gab es keins, bekam die neue gar keines.
test("Älterer beiseite gelegter Stand lässt sich nicht löschen: Der Tausch gilt, die neue Kopie hat ihr eigenes Verfallsdatum; nachgeholt im nächsten Durchgang", async () => {
  const c = await altsystem({ dateien: 2, chat: 3 }), P = server(), uhr = { t: HEUTE }, ERSETZEN = { ...AUFTRAG, ersetzen: true }, ablage = join(P.daten, "beiseite");
  instanz(P, "test", { teacher: "testkonto", inhalt: true });
  const u = aufbau({ c, P, uhr });
  const zustand = (Q = P) => JSON.parse(readFileSync(join(Q.zustand, BERICHT), "utf8")), beiseite = () => readdirSync(ablage).sort();
  const name = (t) => "test.vor-umzug-" + t, seite = () => { schreibeStatus(P, { jetzt: uhr.t, platte: 10, gestartet: HEUTE }); return readFileSync(join(P.status, "index.html"), "utf8"); };
  await u.arten["umzug-probe"].lauf({ nummer: 1, auftrag: ERSETZEN });
  assert.deepEqual(beiseite(), [name(HEUTE)]);
  const t2 = uhr.t = HEUTE + 864e5;
  let f = plattenfehler("rmSync", (p) => p === join(ablage, name(HEUTE)));
  try {
    const b = await u.arten["umzug-probe"].lauf({ nummer: 2, auftrag: ERSETZEN });
    assert.ok(b.zeilen > 0); assert.equal(f.pfade.length, 1);
    assert.equal(zustand().bericht.ergebnis, "getauscht"); assert.equal(zustand().bericht.fehler, undefined);
    assert.deepEqual(zustand().test, { importiert: t2, verfall: t2 + VERFALL_MS });
    assert.deepEqual(zustand().testBeiseite, { ordner: name(t2), loeschen: t2 + TEST_BEISEITE_MS });
    assert.match(seite(), /ohne Abweichung – Daten übernommen/);
    // der nächste Durchgang versucht es wieder, solange nötig; der jüngste Stand bleibt bis zu seiner Frist – und geht dann auch neben dem hängenden
    await u.aufraeumen();
    assert.equal(f.pfade.length, 2); assert.deepEqual(beiseite(), [name(HEUTE), name(t2)]);
    uhr.t = t2 + TEST_BEISEITE_MS; await u.aufraeumen();
    assert.deepEqual(beiseite(), [name(HEUTE)]); assert.equal(zustand().testBeiseite, undefined, "Eintrag mit dem Ordner weg");
  } finally { f.weg(); }
  await u.aufraeumen();
  assert.deepEqual(beiseite(), []);
  // ohne Fehler der Platte: Ein liegen gebliebener älterer Stand geht gleich im nächsten Durchgang, nicht erst nach sieben Tagen
  const t3 = uhr.t + 1000; uhr.t = t3;
  await u.arten["umzug-probe"].lauf({ nummer: 3, auftrag: ERSETZEN });
  mkdirSync(join(ablage, name(t3 - 500)));
  uhr.t = t3 + 120e3; await u.aufraeumen();
  assert.deepEqual(beiseite(), [name(t3)]);

  // schon das Auflisten scheitert, und eine Kopie mit Verfallsdatum gab es noch nicht: Die neue bekommt trotzdem eins – bei beiden Arten
  for (const art of ["umzug-probe", "testdaten-auffrischen"]) {
    const Q = server(), v = aufbau({ c, P: Q, uhr: { t: HEUTE } });
    instanz(Q, "live", { teacher: "erfunden", inhalt: true, voll: true }); instanz(Q, "test", { teacher: "testkonto", inhalt: true });
    f = plattenfehler("readdirSync", (p) => p === join(Q.daten, "beiseite"));
    try { await v.arten[art].lauf({ nummer: 1, auftrag: ERSETZEN }); } finally { f.weg(); }
    assert.equal(f.pfade.length, 1, art); assert.equal(zustand(Q).bericht.ergebnis, "getauscht", art);
    assert.deepEqual(zustand(Q).test, { importiert: HEUTE, verfall: HEUTE + VERFALL_MS }, art);
  }
});

test("Verfall: Lässt sich ein beiseite gelegter Stand nicht löschen, bleibt das als Fehlschlag sichtbar – die verfallene Kopie selbst geht trotzdem", async () => {
  const c = await altsystem({ dateien: 2, chat: 3 }), P = server(), uhr = { t: HEUTE }, ablage = join(P.daten, "beiseite");
  instanz(P, "test", { teacher: "testkonto", inhalt: true });
  const u = aufbau({ c, P, uhr }), name = (t) => "test.vor-umzug-" + t;
  const zustand = () => JSON.parse(readFileSync(join(P.zustand, BERICHT), "utf8"));
  const seite = () => { schreibeStatus(P, { jetzt: uhr.t, platte: 10, gestartet: HEUTE }); return readFileSync(join(P.status, "index.html"), "utf8"); };
  await u.arten["umzug-probe"].lauf({ nummer: 1, auftrag: { ...AUFTRAG, ersetzen: true } });
  const t2 = uhr.t = HEUTE + VERFALL_MS;
  // der ältere Stand hängt: Fehlschlag – „test“ ist trotzdem leer, und die eben abgelöste Kopie liegt nirgends mehr
  let f = plattenfehler("rmSync", (p) => p === join(ablage, name(HEUTE)));
  try { assert.equal((await u.aufraeumen()).verfall, "fehler"); } finally { f.weg(); }
  assert.deepEqual(readdirSync(ablage), [name(HEUTE)]);
  assert.equal(lies(join(P.daten, "test", "db.sqlite"), "SELECT count(*) AS n FROM lessons")[0].n, 0);
  assert.deepEqual(zustand().test, { importiert: HEUTE, verfall: t2, versuch: t2, klasse: "fehler" });
  assert.match(seite(), /Entschärfte Kopie auf „test“<\/th><td>[^\n]*<strong>Löschen gescheitert am [^<]* \(fehler\)<\/strong> – neuer Versuch nach einer Stunde/);
  // die eben abgelöste Kopie hängt: ebenso ein Fehlschlag
  const t3 = uhr.t = t2 + 3600e3;
  f = plattenfehler("rmSync", (p) => p === join(ablage, name(t3)));
  try { assert.equal((await u.aufraeumen()).verfall, "fehler"); } finally { f.weg(); }
  assert.deepEqual(readdirSync(ablage), [name(t3)]); assert.equal(zustand().test.versuch, t3);
  // neuer Versuch: alles weg, der Fehlschlag verschwindet von der Statusseite
  uhr.t = t3 + 3600e3;
  assert.equal((await u.aufraeumen()).verfall, "geloescht");
  assert.deepEqual(readdirSync(ablage), []); assert.deepEqual(zustand().test, { importiert: HEUTE, geloescht: uhr.t });
  assert.doesNotMatch(seite(), /Löschen gescheitert/);
});

// Gegenlesen (pruefer S1): Probe bei laufendem Altsystem – eine Datei, die zwischen Liste und Laden überschrieben wird, lässt den Lauf warten
// (Liste neu); passiert das DATEI_GEAENDERT_MAX Läufe hintereinander, bricht er ab
test("Probe: Datei beim Laden überschrieben → wartet, Liste neu, dann übernommen; immer wieder geändert → Abbruch", async () => {
  const c = await altsystem({ dateien: 3, chat: 10 }), P = server();
  const K = "l/" + L2 + "/f/n001";
  let n = 0;
  const aendern = () => c.env.FILES.put(K, Buffer.from("Neu erfunden " + "x".repeat(++n)));
  const lauf = async (nummer, netz) => { const u = aufbau({ c, P, netz }); return u.arten["umzug-probe"].lauf({ nummer, auftrag: { ...AUFTRAG, ersetzen: true } }).catch((e) => e); };
  let einmal = true;
  const e1 = await lauf(1, { vorAnfrage: (art, q) => { if (art === "datei" && q.get("schluessel") === K && einmal) { einmal = false; aendern(); } } });
  assert.ok(["datei_geaendert", "datei_pruefwert"].includes(e1.klasse), e1.klasse); assert.ok(e1.weiter > HEUTE);
  assert.equal(JSON.parse(readFileSync(join(P.zustand, "umzug-bericht.json"), "utf8")).bericht.ergebnis, "wartet");
  assert.equal(existsSync(join(P.daten, "test")), false, "nichts getauscht");
  const r2 = await lauf(1, {});
  assert.ok(!(r2 instanceof Error), String(r2 && r2.klasse));
  assert.equal(JSON.parse(readFileSync(join(P.zustand, "umzug-bericht.json"), "utf8")).bericht.ergebnis, "getauscht");
  const v = join(P.daten, "test", "dateien", "verzeichnis.sqlite"), d = lies(v, "SELECT datei FROM objekte WHERE key = ?", K)[0].datei;
  assert.deepEqual(readFileSync(objektPfad(join(P.daten, "test"), d)), c.env.FILES.m.get(K).b, "die neue Fassung");
  const stand = readFileSync(join(P.daten, "test", "db.sqlite"));
  // jedes Mal geändert (vor der Liste und vor dem Laden)
  const immer = { vorAnfrage: (art, q) => { if (art === "dateien" || (art === "datei" && q.get("schluessel") === K)) aendern(); } };
  for (let i = 1; i <= DATEI_GEAENDERT_MAX; i++) {
    const e = await lauf(2, immer);
    assert.ok(e.weiter > HEUTE, "Lauf " + i + " wartet");
  }
  const eN = await lauf(2, immer);
  assert.ok(["datei_geaendert", "datei_pruefwert"].includes(eN.klasse), eN.klasse); assert.ok(!eN.weiter, "endgültig");
  assert.equal(JSON.parse(readFileSync(join(P.zustand, "umzug-bericht.json"), "utf8")).bericht.ergebnis, "abgebrochen");
  assert.deepEqual(readFileSync(join(P.daten, "test", "db.sqlite")), stand, "test unberührt");
});

// Gegenlesen (pruefer H2): ein beschädigter Inhalt im Spiegel verhindert den Tausch nur einmal – der Eintrag fällt weg, der nächste Lauf lädt neu
test("Spiegel: beschädigter Inhalt → kein Tausch („dateien“); der nächste Lauf lädt ihn neu und tauscht", async () => {
  const c = await altsystem({ dateien: 3, chat: 10 }), P = server();
  const K = "l/" + L1 + "/f/f1", ERSETZEN = { ...AUFTRAG, ersetzen: true };
  let u = aufbau({ c, P });
  await u.arten["umzug-probe"].lauf({ nummer: 1, auftrag: AUFTRAG });
  const sp = oeffneSpiegel(join(P.umzug, "altsystem"));
  try { writeFileSync(sp.inhaltPfad(sp.z.prepare("SELECT inhalt FROM dateien WHERE key = ?").get(K).inhalt), "Hallo erfundene DATEI"); } finally { sp.schliessen(); }
  u = aufbau({ c, P });
  const e = await u.arten["umzug-probe"].lauf({ nummer: 2, auftrag: ERSETZEN }).catch((x) => x);
  assert.equal(e.klasse, "pruefung");
  const rb = JSON.parse(readFileSync(join(P.zustand, "umzug-bericht.json"), "utf8")).bericht;
  assert.equal(rb.ergebnis, "abweichung"); assert.ok(rb.abweichungen.includes("dateien"), rb.abweichungen.join());
  assert.equal(lies(join(P.umzug, "altsystem", "zustand.sqlite"), "SELECT count(*) AS n FROM dateien WHERE key = ?", K)[0].n, 0, "Eintrag entfernt");
  u = aufbau({ c, P });
  await u.arten["umzug-probe"].lauf({ nummer: 3, auftrag: ERSETZEN });
  assert.equal(JSON.parse(readFileSync(join(P.zustand, "umzug-bericht.json"), "utf8")).bericht.ergebnis, "getauscht"); assert.equal(u.zaehl.dateien, 1);
  const d = lies(join(P.daten, "test", "dateien", "verzeichnis.sqlite"), "SELECT datei FROM objekte WHERE key = ?", K)[0].datei;
  assert.deepEqual(readFileSync(objektPfad(join(P.daten, "test"), d)), Buffer.from("Hallo erfundene Datei"));
});

test("erwartete Anfragen aus stand", () => {
  const n = erwarteteAnfragen({ tabellen: { chat: { zeilen: 1001, bytes: 10 }, lessons: { zeilen: 30, bytes: 10 * 1024 * 1024 }, leer: { zeilen: 0 } }, dateien: { anzahl: 2500 } });
  assert.equal(n, 1 + 3 + Math.ceil(10 * 1024 * 1024 / UZ.SEITE_BYTES) + 3 + 2500 + 30);
});

// 3.H3 (E45): Was beim Aufräumen liegen bleibt, nennt die Rückgabe mit festen Kurznamen; dieselben Regeln wie beim Löschen
const reste = async (u) => (await u.aufraeumen()).reste.ordner;
const legeOrdner = (p) => { mkdirSync(p, { recursive: true }); writeFileSync(join(p, "db.sqlite"), "erfunden"); };
const sicherungVermerk = (P, letzte) => writeFileSync(join(P.zustand, "sicherung.json"), JSON.stringify({ letzte }));

test("Liegen gebliebene Ordner: jeder Rest steht im Ergebnis, solange er sich nicht löschen lässt, danach nicht mehr", async () => {
  for (const [name, pfadVon] of [["abzug-live", (P) => join(P.umzug, "abzug-live")], ["live-neu", (P) => join(P.daten, "live.umzug-neu")], ["test-neu", (P) => join(P.daten, "test.umzug-neu")],
    ["test-alt", (P) => join(P.daten, "beiseite", "test.vor-umzug-" + (HEUTE - TEST_BEISEITE_MS))]]) {
    const P = server(), u = aufbau({ c: null, P }), ziel = pfadVon(P);
    assert.deepEqual(await reste(u), [], "leer: " + name);
    legeOrdner(ziel);
    const f = plattenfehler("rmSync", (p) => p === ziel);
    try {
      assert.deepEqual(await reste(u), [name]);
      assert.deepEqual(await reste(u), [name], "auch im nächsten Durchgang");
    } finally { f.weg(); }
    assert.deepEqual(await reste(u), [], "nach dem Löschen nicht mehr: " + name);
    assert.equal(existsSync(ziel), false);
  }
});

test("Liegen gebliebene Ordner: Vergleichsdaten von „live“ nur, wenn die Löschregel zutrifft – samt Nebendateien", async () => {
  const P = server(), uhr = { t: HEUTE }, u = aufbau({ c: null, P, uhr }), vgl = join(P.umzug, "vergleich-live.sqlite");
  mkdirSync(P.umzug, { recursive: true });
  // die Testkopie besteht noch: die Vergleichsdaten dürfen bleiben – kein Rest
  writeFileSync(join(P.zustand, BERICHT), JSON.stringify({ test: { importiert: HEUTE, verfall: HEUTE + VERFALL_MS } }));
  writeFileSync(vgl, "erfunden");
  assert.deepEqual(await reste(u), []);
  assert.ok(existsSync(vgl));
  // die Kopie ist gelöscht: jetzt müssen sie weg – hier hält sie ein Ordner unter dem Namen der Nebendatei fest (rmSync ohne „recursive“)
  writeFileSync(join(P.zustand, BERICHT), JSON.stringify({ test: { importiert: HEUTE, geloescht: HEUTE } }));
  mkdirSync(vgl + "-wal");
  assert.deepEqual(await reste(u), ["vergleich-live"]);
  rmSync(vgl + "-wal", { recursive: true });
  assert.deepEqual(await reste(u), []);
  assert.equal(existsSync(vgl), false);
});

test("Liegen gebliebene Ordner: alter Bestand von „live“ nur, wenn eine später gelungene Sicherung ihn hätte löschen sollen", async () => {
  const P = server(), u = aufbau({ c: null, P });
  for (const art of ["live.leer-", "live.vor-umzug-"]) {
    const alt = join(P.daten, art + (HEUTE - 1000));
    legeOrdner(alt);
    assert.deepEqual(await reste(u), [], "noch nie gesichert");
    sicherungVermerk(P, { zeit: HEUTE - 2000, ok: true });
    assert.deepEqual(await reste(u), [], "Sicherung älter als der Ordner");
    sicherungVermerk(P, { zeit: HEUTE, ok: false, klasse: "platte" });
    assert.deepEqual(await reste(u), [], "letzte Sicherung gescheitert");
    sicherungVermerk(P, { zeit: HEUTE, ok: true });
    assert.deepEqual(await reste(u), ["live-alt"], art);
    assert.ok(existsSync(alt), "aufraeumen löscht ihn nicht selbst");
    rmSync(alt, { recursive: true });
    assert.deepEqual(await reste(u), []);
    rmSync(join(P.zustand, "sicherung.json"));
  }
});

test("Liegen gebliebene Ordner: Scheitert die Prüfung selbst, ist reste null – das Aufräumen läuft trotzdem, der Bericht bleibt unverändert", async () => {
  const P = server(), u = aufbau({ c: null, P }), neu = join(P.daten, "test.umzug-neu"), pfad = join(P.zustand, BERICHT);
  writeFileSync(pfad, JSON.stringify({ test: { importiert: HEUTE, verfall: HEUTE + VERFALL_MS } }));
  const vorher = readFileSync(pfad, "utf8");
  for (const [fn, wenn] of [["readdirSync", (p) => p === join(P.daten, "beiseite")], ["readFileSync", (p) => p === join(P.zustand, "sicherung.json")]]) {
    legeOrdner(neu);
    const f = plattenfehler(fn, wenn);
    try { assert.deepEqual(await u.aufraeumen(), { verfall: null, spiegel: null, reste: null }, fn); } finally { f.weg(); }
    assert.ok(f.pfade.length > 0, fn);
    assert.equal(existsSync(neu), false, "gelöscht wird trotzdem");
  }
  await u.aufraeumen();
  assert.equal(readFileSync(pfad, "utf8"), vorher, "die Prüfung schreibt den Bericht des Umzugs nicht");
});
