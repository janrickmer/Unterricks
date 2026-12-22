// Systemseiten und Öffner (Paket 1.H6, E29): Freigabe-Passwort festlegen (nur mit Systemcode), Freigabe bestätigen (Vermerk fester Form),
// falsches Passwort, Bremse, fremder Ursprung, Schlüssel prüfen, Probe einer hochgeladenen Kette (nichts bleibt zurück), Ernstfall nur mit
// Sicherung von „live“. Alles gegen Wegwerf-Verzeichnisse, erfundene Daten.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createServer, request } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { erzeugeDienst } from "../../server/freigabe/dienst.mjs";
import { erzeugeOeffner } from "../../server/freigabe/oeffner.mjs";
import { hashe, hasheCode, erzeugeCode, erzeugeBremse, pruefe } from "../../server/freigabe/geheim.mjs";
import { dazu, anzahlStunde } from "../../server/freigabe/fehlversuche.mjs";
import { schreibeStatus } from "../../server/status/schreiben.mjs";
import { freigabeSeite, wiederherstellungSeite, PW_HINWEIS } from "../../server/freigabe/seiten.mjs";
import { erzeugeSicherung } from "../../server/sicherung/instanz.mjs";
import { oeffneDateien } from "../../server/laufzeit/dateien.mjs";
import { entschluessele, verschluessele, leseArchiv, schreibeArchiv, leseSchluessel } from "../../server/sicherung/format.mjs";
import { Readable } from "node:stream";
import { pfade } from "../../server/system/pfade.mjs";

const U = "https://system.unterricks.de";
const STAND = "a".repeat(40);
let wurzel, P, code, server, oeffnerServer, basis, zeit = 1_800_000_000_000;
const SCHNELL = { N: 2 ** 14, r: 8, p: 1, laenge: 32 };   // schneller Hash im Test (geprüft werden N 2^14 … 2^17)

async function sicherungVon(instanz) {
  const d = mkdtempSync(join(tmpdir(), "uk-fg-daten-"));
  const db = new DatabaseSync(join(d, "db.sqlite"));
  db.exec("CREATE TABLE teacher(id INTEGER PRIMARY KEY, name TEXT); INSERT INTO teacher(name) VALUES ('Erfundene Lehrkraft'); CREATE TABLE einheiten(id INTEGER PRIMARY KEY, titel TEXT); INSERT INTO einheiten(titel) VALUES ('Erfunden')");
  db.close();
  const files = oeffneDateien(join(d, "dateien"), { log() {} });
  await files.put("erfunden/a.txt", Buffer.from("Erfundener Inhalt"), {});
  const s = erzeugeSicherung({ instanz, daten: d, geheimnis: "g".repeat(40), statusDatei: join(d, "fehlt.json") });
  const k = await s.schluesselErzeugen();
  const r = await s.download({ art: "ganz" });
  const t = []; for await (const b of r.strom) t.push(Buffer.from(b));
  return { d, schluessel: k.schluessel, datei: Buffer.concat(t), oeffentlich: JSON.parse(readFileSync(join(d, "sicherung", "schluessel.json"), "utf8")).oeffentlich };
}

/* Eine gültig verschlüsselte Sicherung mit verändertem Inhalt bauen: aendern(eintraege: Map name → Buffer, werkzeug) */
async function umgebaut(sicherung, aendern) {
  const s = leseSchluessel(sicherung.schluessel);
  const eintraege = new Map();
  await leseArchiv(entschluessele(Readable.from([sicherung.datei]), s), async ({ name, inhalt }) => { const t = []; for await (const b of inhalt) t.push(Buffer.from(b)); eintraege.set(name, Buffer.concat(t)); });
  const sql = (name, befehl) => {
    const d = mkdtempSync(join(tmpdir(), "uk-fg-db-")), f = join(d, "x.sqlite");
    try { writeFileSync(f, eintraege.get(name)); const db = new DatabaseSync(f); db.exec(befehl); db.close(); eintraege.set(name, readFileSync(f)); } finally { rmSync(d, { recursive: true, force: true }); }
  };
  await aendern(eintraege, { sql });
  const liste = [...eintraege].map(([name, b]) => ({ name, groesse: b.length, quelle: async function* () { yield b; } }));
  const t = []; for await (const b of verschluessele(schreibeArchiv(liste), s.oeffentlich)) t.push(Buffer.from(b));
  return Buffer.concat(t);
}

before(async () => {
  wurzel = mkdtempSync(join(tmpdir(), "uk-fg-"));
  P = pfade(wurzel);
  mkdirSync(P.systemDienst, { recursive: true });
  mkdirSync(join(P.sockets, "oeffner"), { recursive: true });
  code = erzeugeCode();
  writeFileSync(join(P.systemDienst, "systemcode.json"), JSON.stringify(hasheCode(code)));
  writeFileSync(join(P.systemDienst, "wartend.json"), JSON.stringify({ stand: STAND, systemebene: false, auftraege: [{ art: "lasttest", nummer: 3 }], freigegeben: "b".repeat(40) }));
  const sock = join(P.sockets, "oeffner", "oeffner.sock");
  oeffnerServer = createServer(erzeugeOeffner({ ordner: P.oeffner, maxGesamt: 8 * 1024 ** 2, log() {} }));   // 8 MiB: groß genug für die Testsicherungen
  await new Promise((r) => oeffnerServer.listen(sock, r));
  server = createServer(erzeugeDienst({ P, oeffnerSocket: sock, jetzt: () => zeit, log() {}, bremse: erzeugeBremse({ jetzt: () => zeit }) }));
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  basis = "http://127.0.0.1:" + server.address().port;
});
after(() => { server?.close(); oeffnerServer?.close(); rmSync(wurzel, { recursive: true, force: true }); });

const formular = (pfad, felder, { ip = "198.51.100.7", origin = U } = {}) =>
  fetch(basis + pfad, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", "x-forwarded-for": "10.0.0.1, " + ip, ...(origin ? { origin } : {}) }, body: new URLSearchParams(felder).toString() })
    .then(async (r) => ({ status: r.status, text: await r.text() }));
const hochladen = (pfad, felder, dateien, { ip = "198.51.100.8" } = {}) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(felder)) f.append(k, v);
  for (const [i, d] of dateien.entries()) f.append("datei", new Blob([d]), "sicherung-" + i + ".uksich");
  return fetch(basis + pfad, { method: "POST", headers: { origin: U, "x-forwarded-for": ip }, body: f }).then(async (r) => ({ status: r.status, text: await r.text() }));
};
const vermerke = () => (existsSync(P.vermerke) ? readdirSync(P.vermerke) : []);

test("Seiten: eindeutige Kennungen, Wartender Stand mit Kennung, ohne Passwort nur „festlegen“", async () => {
  for (const html of [freigabeSeite({ passwortGesetzt: true, wartend: { stand: STAND, auftraege: [] }, obergrenze: true }), wiederherstellungSeite({ passwortGesetzt: true, obergrenze: true, bericht: { instanz: "live", glieder: 1, tabellen: 2, zeilen: 3, objekte: 1, pruefsumme: "f".repeat(64) } })]) {
    const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(new Set(ids).size, ids.length, "Kennungen doppelt");
    for (const f of html.matchAll(/<label for="([^"]+)"/g)) assert.ok(ids.includes(f[1]), "Beschriftung ohne Feld: " + f[1]);
    assert.ok(!/<script/i.test(html));
  }
  const r = await fetch(basis + "/freigabe/");
  const t = await r.text();
  assert.equal(r.status, 200);
  assert.match(r.headers.get("content-security-policy"), /frame-ancestors 'none'/);
  // nicht „no-referrer“: damit schickt jeder Browser beim Absenden eines Formulars „Origin: null“, und die Seite wiese jede Eingabe ab
  // (so geschehen auf dem echten Server; server-systemseiten-browser.test.mjs sendet die Formulare mit einem echten Browser ab)
  assert.equal(r.headers.get("referrer-policy"), "same-origin");
  assert.equal((await fetch(basis + "/wiederherstellung/")).headers.get("referrer-policy"), "same-origin");
  assert.match(t, /Freigabe-Passwort festlegen/);
  assert.ok(!t.includes("Diesen Stand freigeben"), "ohne Passwort keine Freigabe");
  assert.equal((await fetch(basis + "/sonstwas")).status, 404);
  assert.equal((await fetch(basis + "/freigabe/stil.css")).headers.get("content-type"), "text/css; charset=utf-8");
});

test("Passwort festlegen nur mit Systemcode; fremder Ursprung wird abgewiesen", async () => {
  assert.equal((await formular("/freigabe/passwort", { systemcode: code, passwort: "Ein-erfundenes-Passwort", passwort2: "Ein-erfundenes-Passwort" }, { origin: "https://boese.example" })).status, 403);
  const ohne = await fetch(basis + "/freigabe/passwort", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "systemcode=x" });
  assert.equal(ohne.status, 403, "weder Origin noch Sec-Fetch-Site");
  // „Origin: null“ (abgeschotteter Rahmen, fremde Seite mit „no-referrer“) gilt als fremd – auch mit richtigem Systemcode
  const leer = await formular("/freigabe/passwort", { systemcode: code, passwort: "Ein-erfundenes-Passwort", passwort2: "Ein-erfundenes-Passwort" }, { origin: "null" });
  assert.equal(leer.status, 403); assert.match(leer.text, /nicht von der Seite selbst/);
  assert.ok(!existsSync(join(P.systemEigen, "passwort.json")), "abgewiesene Anfragen legen nichts fest");
  let r = await formular("/freigabe/passwort", { systemcode: "AAAA-BBBB-CCCC-DDDD-EEEE-FFFF", passwort: "Ein-erfundenes-Passwort", passwort2: "Ein-erfundenes-Passwort" });
  assert.equal(r.status, 403); assert.match(r.text, /Systemcode stimmt nicht/);
  r = await formular("/freigabe/passwort", { systemcode: code, passwort: "zu kurz", passwort2: "zu kurz" });
  assert.equal(r.status, 400);
  r = await formular("/freigabe/passwort", { systemcode: code.toLowerCase(), passwort: "Ein-erfundenes-Passwort", passwort2: "Ein-erfundenes-Passwort" });
  assert.equal(r.status, 200); assert.match(r.text, /ist festgelegt/);
  const e = JSON.parse(readFileSync(join(P.systemEigen, "passwort.json"), "utf8"));
  assert.ok(!JSON.stringify(e).includes("erfundenes"), "nur der Hash");
  assert.deepEqual(JSON.parse(readFileSync(join(P.systemEigen, "fehlversuche.json"), "utf8")), { minuten: [[Math.floor(zeit / 60e3), 1]] }, "nur Minute und Anzahl");
});

// 1.H8B: Die Datei enthielt die fertige Zahl vom letzten Fehlversuch – die Statusseite zeigte sie danach für immer als „letzte Stunde“
test("Fehlversuche der letzten Stunde: zählen auf der Statusseite von selbst herunter und überstehen einen Neustart des Dienstes", async () => {
  const w = mkdtempSync(join(tmpdir(), "uk-fv-")), Q = pfade(w), T0 = 1_800_000_000_000 + 20e3;   // 20 Sekunden nach einer vollen Minute
  let t = T0;
  // Formulare an einen frisch gestarteten Dienst (seine Bremse beginnt jedes Mal von vorn)
  const sende = async (pfad, felder) => {
    const s = createServer(erzeugeDienst({ P: Q, jetzt: () => t, log() {} }));
    await new Promise((r) => s.listen(0, "127.0.0.1", r));
    try {
      for (const f of felder) {
        const r = await fetch("http://127.0.0.1:" + s.address().port + pfad, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", "x-forwarded-for": "192.0.2.7", origin: U }, body: new URLSearchParams(f).toString() });
        assert.equal(r.status, 403); await r.arrayBuffer();
      }
    } finally { s.closeAllConnections(); s.close(); }
  };
  const anzeige = () => {
    const zahl = schreibeStatus(Q, { jetzt: t, platte: 10, gestartet: T0 }).freigabe.fehlversuche;
    assert.ok(readFileSync(join(Q.status, "index.html"), "utf8").includes("Fehlversuche (letzte Stunde)</th><td>" + zahl + "</td>"));
    return zahl;
  };
  try {
    mkdirSync(Q.systemEigen, { recursive: true }); mkdirSync(Q.systemDienst, { recursive: true });
    writeFileSync(join(Q.systemEigen, "passwort.json"), JSON.stringify(await hashe("Ein-erfundenes-Passwort", SCHNELL)));
    writeFileSync(join(Q.systemDienst, "systemcode.json"), JSON.stringify(hasheCode(erzeugeCode())));
    writeFileSync(join(Q.systemDienst, "wartend.json"), JSON.stringify({ stand: STAND }));
    assert.equal(anzeige(), 0);
    await sende("/freigabe/bestaetigen", [{ stand: STAND, passwort: "falsch-1" }, { stand: STAND, passwort: "falsch-2" }]);
    await sende("/freigabe/passwort", [{ systemcode: "AAAA-BBBB-CCCC-DDDD-EEEE-FFFF", passwort: "x", passwort2: "x" }]);
    assert.equal(anzeige(), 3, "Passwort und Systemcode zusammen");
    t = T0 + 20 * 60e3;
    await sende("/freigabe/bestaetigen", [{ stand: STAND, passwort: "falsch-3" }]);
    assert.equal(anzeige(), 4);
    // ohne weiteren Fehlversuch: eine Stunde lang jeder, danach (höchstens eine Minute später) keiner mehr
    t = T0 + 3600e3 - 1; assert.equal(anzeige(), 4);
    t = T0 + 3600e3 + 60e3; assert.equal(anzeige(), 1);
    t = T0 + 80 * 60e3 - 1; assert.equal(anzeige(), 1);
    t = T0 + 81 * 60e3; assert.equal(anzeige(), 0);
  } finally { rmSync(w, { recursive: true, force: true }); }
});

test("Fehlversuche: je Minute eine Anzahl, die Datei bleibt klein; Ungültiges und die frühere Form ohne Zeitpunkt zählen nicht", () => {
  const M = 30_000_000, T = M * 60e3 + 59_999;   // letzte Millisekunde einer Minute
  assert.deepEqual(dazu(null, T), { minuten: [[M, 1]] });
  assert.deepEqual(dazu({ minuten: [[M - 60, 2], [M - 61, 5], [M, 3]] }, T), { minuten: [[M - 60, 2], [M, 4]] }, "Abgelaufenes fällt weg");
  // jede Minute einer Stunde zählt, auch die, aus der nur noch der letzte Moment in die Stunde fällt
  assert.equal(anzahlStunde({ minuten: [[M - 60, 1]] }, T), 1); assert.equal(anzahlStunde({ minuten: [[M - 60, 1]] }, T + 1), 0);
  // zwei Stunden lang jede Sekunde ein Fehlversuch: nie mehr als 61 Einträge, die Statusseite liest höchstens 4096 Bytes
  let e = null, laengste = 0;
  for (let s = 0; s <= 7200; s++) { e = dazu(e, M * 60e3 + s * 1000); laengste = Math.max(laengste, e.minuten.length); }
  assert.equal(laengste, 61); assert.equal(anzahlStunde(e, M * 60e3 + 7200e3), 3601);
  assert.ok(JSON.stringify({ minuten: e.minuten.map(([m]) => [m, 1e6]) }).length < 4096);
  for (const x of [null, undefined, 7, "x", [], {}, { stunde: 7 }, { minuten: 7 }, { minuten: { 0: [M, 1] } },
    { minuten: [7, null, "a", [], [M], [M, 0], [M, -3], [M, 1.5], [M, "2"], [String(M), 2], [M, 1, 1], [M + 1, 4], [M - 61, 5], [NaN, 1], { 0: M, 1: 1, length: 2 }] }]) {
    assert.equal(anzahlStunde(x, T), 0, JSON.stringify(x)); assert.deepEqual(dazu(x, T), { minuten: [[M, 1]] }, JSON.stringify(x));
  }
  assert.equal(anzahlStunde({ minuten: [[M, Number.MAX_SAFE_INTEGER], [M - 1, Number.MAX_SAFE_INTEGER]] }, T), 1e6, "begrenzt – sonst verwürfe die Statusseite die Zahl");
  assert.deepEqual(dazu({ minuten: [[M, Number.MAX_SAFE_INTEGER]] }, T), { minuten: [[M, 1e6]] });
});

test("Freigabe: falsches Passwort → kein Vermerk; richtiges → Vermerk fester Form; anderer Stand → abgelehnt", async () => {
  let r = await formular("/freigabe/bestaetigen", { stand: STAND, passwort: "falsch-falsch-falsch" });
  assert.equal(r.status, 403); assert.equal(vermerke().length, 0);
  r = await formular("/freigabe/bestaetigen", { stand: "c".repeat(40), passwort: "Ein-erfundenes-Passwort" });
  assert.equal(r.status, 409); assert.equal(vermerke().length, 0);
  r = await formular("/freigabe/bestaetigen", { stand: STAND, passwort: "Ein-erfundenes-Passwort" });
  assert.equal(r.status, 200); assert.match(r.text, /aaaaaaaaaaaa ist freigegeben/);
  const v = vermerke();
  assert.equal(v.length, 1); assert.match(v[0], /^[0-9]{13}-[0-9a-f]{12}\.json$/);
  assert.deepEqual(JSON.parse(readFileSync(join(P.vermerke, v[0]), "utf8")), { art: "freigabe", stand: STAND, zeit });
  rmSync(join(P.vermerke, v[0]));
});

test("Bremse: nach fünf Fehlversuchen derselben Adresse nur noch mit Systemcode – mit Passwort und Systemcode geht es immer", async () => {
  const ip = "203.0.113.50";
  for (let i = 0; i < 5; i++) assert.equal((await formular("/freigabe/bestaetigen", { stand: STAND, passwort: "falsch-" + i }, { ip })).status, 403);
  let r = await formular("/freigabe/bestaetigen", { stand: STAND, passwort: "Ein-erfundenes-Passwort" }, { ip });
  assert.equal(r.status, 403); assert.match(r.text, /Systemcode/); assert.equal(vermerke().length, 0);
  assert.match(r.text, /id="fb-systemcode"/, "Feld für den Systemcode erscheint");
  r = await formular("/freigabe/bestaetigen", { stand: STAND, passwort: "Ein-erfundenes-Passwort", systemcode: code }, { ip });
  assert.equal(r.status, 200); assert.equal(vermerke().length, 1);
  rmSync(join(P.vermerke, vermerke()[0]));
  // andere Adresse ist nicht betroffen
  assert.equal((await formular("/freigabe/bestaetigen", { stand: STAND, passwort: "Ein-erfundenes-Passwort" }, { ip: "203.0.113.51" })).status, 200);
  rmSync(join(P.vermerke, vermerke()[0]));
  zeit += 16 * 60e3;   // nach 15 Minuten wieder frei
  assert.equal((await formular("/freigabe/bestaetigen", { stand: STAND, passwort: "Ein-erfundenes-Passwort" }, { ip })).status, 200);
  rmSync(join(P.vermerke, vermerke()[0]));
  zeit += 61 * 60e3;
});

test("Bremse: Obergrenze für alle (30 Fehlversuche je Stunde von verschiedenen Adressen) – dann gibt nur Passwort plus Systemcode frei", async () => {
  for (let i = 0; i < 30; i++) assert.equal((await formular("/freigabe/bestaetigen", { stand: STAND, passwort: "falsch-" + i }, { ip: "198.18.0." + (i + 1) })).status, 403);
  let r = await formular("/freigabe/bestaetigen", { stand: STAND, passwort: "Ein-erfundenes-Passwort" }, { ip: "198.18.1.1" });
  assert.equal(r.status, 403); assert.match(r.text, /in der letzten Stunde zu viele Fehlversuche/); assert.equal(vermerke().length, 0);
  r = await formular("/freigabe/bestaetigen", { stand: STAND, passwort: "Ein-erfundenes-Passwort", systemcode: "AAAA-BBBB-CCCC-DDDD-EEEE-FFFF" }, { ip: "198.18.1.1" });
  assert.equal(r.status, 403); assert.equal(vermerke().length, 0, "falscher Systemcode hilft nicht");
  r = await formular("/freigabe/bestaetigen", { stand: STAND, passwort: "Ein-erfundenes-Passwort", systemcode: code }, { ip: "198.18.1.1" });
  assert.equal(r.status, 200, r.text); assert.equal(vermerke().length, 1);
  rmSync(join(P.vermerke, vermerke()[0]));
  zeit += 61 * 60e3;
  assert.equal((await formular("/freigabe/bestaetigen", { stand: STAND, passwort: "Ein-erfundenes-Passwort" }, { ip: "198.18.1.2" })).status, 200, "nach einer Stunde wieder frei");
  rmSync(join(P.vermerke, vermerke()[0]));
});

test("Bremse: falsche Systemcodes füllen die Obergrenze für das Passwort nicht; je Adresse höchstens fünf", async () => {
  for (let i = 0; i < 35; i++) await formular("/freigabe/passwort", { systemcode: "AAAA-BBBB-CCCC-DDDD-EEEE-" + String(i).padStart(4, "Z"), passwort: "x", passwort2: "x" }, { ip: "198.18.2." + (i + 1) });
  assert.equal((await formular("/freigabe/bestaetigen", { stand: STAND, passwort: "Ein-erfundenes-Passwort" }, { ip: "198.18.3.1" })).status, 200, "Passwort allein reicht weiter");
  rmSync(join(P.vermerke, vermerke()[0]));
  const ip = "198.18.4.1";
  for (let i = 0; i < 5; i++) await formular("/freigabe/passwort", { systemcode: "AAAA-BBBB-CCCC-DDDD-EEEE-FFF" + "ABCDE"[i], passwort: "x", passwort2: "x" }, { ip });
  const r = await formular("/freigabe/passwort", { systemcode: code, passwort: "Ein-anderes-erfundenes-Passwort", passwort2: "Ein-anderes-erfundenes-Passwort" }, { ip });
  assert.equal(r.status, 403); assert.match(r.text, /Zu viele falsche Systemcodes/);
  zeit += 61 * 60e3;
});

test("Wiederherstellung: Schlüssel prüfen, Probe einer Kette (nichts bleibt zurück), falscher Schlüssel, Ernstfall nur mit Sicherung von „live“", async () => {
  const live = await sicherungVon("live"), testS = await sicherungVon("test");
  try {
    writeFileSync(join(P.systemDienst, "schluessel.json"), JSON.stringify({ live: { oeffentlich: live.oeffentlich }, test: { oeffentlich: testS.oeffentlich } }));
    let r = await formular("/wiederherstellung/pruefen", { passwort: "Ein-erfundenes-Passwort", schluessel: live.schluessel });
    assert.match(r.text, /passt zu den Sicherungen von unterricks\.de/);
    r = await formular("/wiederherstellung/pruefen", { passwort: "Ein-erfundenes-Passwort", schluessel: testS.schluessel });
    assert.match(r.text, /nur zu den Übungssicherungen/);
    r = await formular("/wiederherstellung/pruefen", { passwort: "falsch-falsch-falsch", schluessel: live.schluessel });
    assert.equal(r.status, 403);

    r = await hochladen("/wiederherstellung/probe", { passwort: "Ein-erfundenes-Passwort", schluessel: live.schluessel }, [live.datei]);
    assert.equal(r.status, 200, r.text); assert.match(r.text, /Probe bestanden/); assert.match(r.text, /<dt>Instanz<\/dt><dd>live<\/dd>/);
    assert.deepEqual(readdirSync(join(P.oeffner, "arbeit")), [], "Wegwerf-Bereich leer");
    assert.deepEqual(readdirSync(join(P.systemEigen, "hochgeladen")), [], "Hochgeladenes gelöscht");

    r = await hochladen("/wiederherstellung/probe", { passwort: "Ein-erfundenes-Passwort", schluessel: testS.schluessel }, [live.datei]);
    assert.equal(r.status, 422); assert.match(r.text, /anderen Wiederherstellungsschlüssel/);
    r = await hochladen("/wiederherstellung/probe", { passwort: "falsch-falsch-falsch", schluessel: live.schluessel }, [live.datei]);
    assert.equal(r.status, 403);
    const kaputt = Buffer.from(live.datei); kaputt[kaputt.length - 40] ^= 1;
    r = await hochladen("/wiederherstellung/probe", { passwort: "Ein-erfundenes-Passwort", schluessel: live.schluessel }, [kaputt]);
    assert.equal(r.status, 422); assert.match(r.text, /beschädigt/);
    assert.deepEqual(readdirSync(join(P.oeffner, "arbeit")), []);

    r = await hochladen("/wiederherstellung/ernstfall", { systemcode: code, schluessel: testS.schluessel }, [testS.datei]);
    assert.equal(r.status, 422); assert.match(r.text, /vom Testserver/);
    assert.equal(vermerke().length, 0);
    r = await hochladen("/wiederherstellung/ernstfall", { systemcode: "AAAA-BBBB-CCCC-DDDD-EEEE-FFFF", schluessel: live.schluessel }, [live.datei]);
    assert.equal(r.status, 403); assert.equal(vermerke().length, 0);
    r = await hochladen("/wiederherstellung/ernstfall", { systemcode: code, schluessel: live.schluessel }, [live.datei]);
    assert.equal(r.status, 200, r.text);
    const v = vermerke(); assert.equal(v.length, 1);
    const inhalt = JSON.parse(readFileSync(join(P.vermerke, v[0]), "utf8"));
    assert.deepEqual(Object.keys(inhalt).sort(), ["art", "id", "zeit"]); assert.equal(inhalt.art, "ernstfall");
    const bereit = join(P.oeffner, "ernstfall", inhalt.id);
    assert.ok(existsSync(join(bereit, "db.sqlite")) && existsSync(join(bereit, "umgebung.json")));
    assert.deepEqual(readdirSync(join(P.systemEigen, "hochgeladen")), []);
  } finally { rmSync(live.d, { recursive: true, force: true }); rmSync(testS.d, { recursive: true, force: true }); }
});

test("Probe mit präparierten, gültig verschlüsselten Sicherungen: Pfad nach außen, beschädigte Datenbank, übergroßer Eintrag – nichts außerhalb des Wegwerf-Bereichs", async () => {
  const live = await sicherungVon("live");
  const aussen = join(wurzel, "aussen-" + Date.now());
  try {
    const probe = async (datei) => hochladen("/wiederherstellung/probe", { passwort: "Ein-erfundenes-Passwort", schluessel: live.schluessel }, [datei]);
    // 1. das Verzeichnis der Ablage zeigt aus dem Wegwerf-Bereich hinaus
    let r = await probe(await umgebaut(live, (e, { sql }) => sql("dateien/verzeichnis.sqlite", "UPDATE objekte SET datei = '../../../../" + aussen.slice(1) + "'")));
    assert.equal(r.status, 422, r.text); assert.match(r.text, /Prüfung nicht bestanden/);
    // 2. Datenbank beschädigt (kein SQLite mehr)
    r = await probe(await umgebaut(live, (e) => { const b = Buffer.from(e.get("db.sqlite")); b.fill(0x41, 0, 100); e.set("db.sqlite", b); }));
    assert.equal(r.status, 422, r.text); assert.match(r.text, /Prüfung nicht bestanden/);
    // 3. ein Eintrag über der Grenze des Öffners
    r = await probe(await umgebaut(live, (e) => e.set("dateien/objekte/ab/ab0123456789abcdef0123456789abcd", Buffer.alloc(9 * 1024 ** 2, 1))));
    assert.equal(r.status, 422, r.text); assert.match(r.text, /zu groß/);
    assert.ok(!existsSync(aussen), "nichts außerhalb angelegt");
    assert.deepEqual(readdirSync(join(P.oeffner, "arbeit")), [], "Wegwerf-Bereich leer");
    assert.deepEqual(readdirSync(join(P.oeffner, "ernstfall")).filter((x) => !existsSync(join(P.oeffner, "ernstfall", x, "db.sqlite"))), []);
    assert.deepEqual(readdirSync(join(P.systemEigen, "hochgeladen")), []);
    // die unveränderte Sicherung geht weiterhin durch (der Umbau selbst verfälscht nichts)
    r = await probe(await umgebaut(live, () => {}));
    assert.equal(r.status, 200, r.text);
  } finally { rmSync(live.d, { recursive: true, force: true }); }
});

test("Wiederherstellung: ein halb gesendetes Formular ohne Anmeldung sperrt Probe und Ernstfall nicht", async () => {
  const live = await sicherungVon("live");
  const grenze = "----erfunden" + Date.now();
  const haengend = request(basis + "/wiederherstellung/probe", { method: "POST", headers: { origin: U, "x-forwarded-for": "198.18.5.1", "content-type": "multipart/form-data; boundary=" + grenze } });
  haengend.on("error", () => {});
  try {
    haengend.write("--" + grenze + "\r\ncontent-disposition: form-data; name=\"passwort\"\r\n\r\nhalb");   // und dann nichts mehr
    await new Promise((r) => setTimeout(r, 200));
    const r = await hochladen("/wiederherstellung/probe", { passwort: "Ein-erfundenes-Passwort", schluessel: live.schluessel }, [live.datei]);
    assert.equal(r.status, 200, r.text); assert.match(r.text, /Probe bestanden/);
  } finally { haengend.destroy(); rmSync(live.d, { recursive: true, force: true }); }
});

// Umzug (1.H7, Sicherheitsprüfung): vor der Freigabe sieht die Lehrkraft, ob ein Auftrag vorhandene Daten ersetzt und welches AVV-Datum er nennt
test("Freigabe-Seite: Aufträge zeigen „ersetzt vorhandene Daten“ und das Datum des Vertrags zur Auftragsverarbeitung", () => {
  const html = freigabeSeite({ passwortGesetzt: true, wartend: { stand: "a".repeat(40), systemebene: false, freigegeben: "b".repeat(40),
    auftraege: [{ art: "umzug-endgueltig", nummer: 4, avv: "2026-12-01", ersetzen: true }, { art: "umzug-probe", nummer: 5, avv: "2026-12-01" }, { art: null, nummer: 6 }] } });
  assert.match(html, /<li>umzug-endgueltig, Nummer 4 – <strong>ersetzt vorhandene Daten<\/strong> – Vertrag zur Auftragsverarbeitung vom 01\.12\.2026<\/li>/);
  assert.match(html, /<li>umzug-probe, Nummer 5 – Vertrag zur Auftragsverarbeitung vom 01\.12\.2026<\/li>/);
  assert.match(html, /<li>unbekannte Art, Nummer 6<\/li>/);
});

// Hinweis aus der Sicherheitsprüfung von #25 (automatisches Ausfüllen): an jedem Feld, das das Freigabe-Passwort verlangt oder festlegt, ein
// sichtbarer Hinweis, per aria-describedby verbunden; das Feld behält seine Angabe nach WCAG 1.3.5 (current-password bzw. new-password).
test("Seiten: jedes Feld für das Freigabe-Passwort trägt den Hinweis gegen automatisches Ausfüllen", () => {
  const seiten = [
    freigabeSeite({ passwortGesetzt: false }),
    freigabeSeite({ passwortGesetzt: true, wartend: { stand: "a".repeat(40), systemebene: true, auftraege: [], freigegeben: "b".repeat(40) } }),
    freigabeSeite({ passwortGesetzt: true, wartend: null, freigegeben: "b".repeat(40) }),
    wiederherstellungSeite({}),
  ];
  const text = PW_HINWEIS;   // ohne Zeichen, die esc() ersetzt
  let felder = 0;
  for (const html of seiten) {
    for (const m of html.matchAll(/<input type="password" id="([a-z]+-passwort2?)" name="(passwort2?)" autocomplete="(current-password|new-password)" required( aria-describedby="([a-z-]+)")?>/g)) {
      felder++;
      if (m[2] === "passwort2") continue;   // die Wiederholung steht direkt darunter
      assert.equal(m[5], m[1] + "-h", "Feld " + m[1] + " mit Hinweis verbunden");
      assert.ok(html.includes("<p class=\"klein\" id=\"" + m[1] + "-h\">" + text + "</p>"), "Hinweis bei " + m[1]);
    }
    assert.equal((html.match(/type="password"/g) || []).length, [...html.matchAll(/<input type="password" id="[a-z]+-passwort2?"/g)].length, "kein Passwortfeld ohne Prüfung");
  }
  assert.ok(felder >= 8);
  assert.ok(!/autocomplete="off"[^>]*type="password"|type="password"[^>]*autocomplete="off"/.test(seiten.join("")), "Passwortfelder behalten ihre Angabe");
});

test("Freigabe-Seite: ein Stand an live, der nicht auf dem freigegebenen aufbaut, wird nicht angeboten – die Seite nennt den Grund", () => {
  const html = freigabeSeite({ passwortGesetzt: true, wartend: null, freigegeben: "b".repeat(40), verworfen: "c".repeat(40) });
  assert.match(html, /Kein wartender Stand/);
  assert.match(html, /cccccccccccc<\/span> an <code>live<\/code> baut nicht auf dem freigegebenen Stand auf/);
  assert.doesNotMatch(html, /Diesen Stand freigeben/);
  assert.doesNotMatch(freigabeSeite({ passwortGesetzt: true, wartend: null, freigegeben: "b".repeat(40) }), /baut nicht auf/);
});
