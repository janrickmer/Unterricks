// Vertrags-Tests: env.FILES der Node-Laufzeit (server/laufzeit/dateien.mjs, Paket 1.H2) und die Attrappe fakeR2 (test/unit/fake-d1.mjs) erfüllen
// dieselben Erwartungen – die Schnittstelle von R2, soweit der Worker sie benutzt. Dazu, was nur das Dateisystem betrifft: abgebrochenes put,
// Schlüssel mit „..“ oder absolutem Pfad, Aufräumen nach einem harten Abbruch.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readdirSync, writeFileSync, mkdirSync, existsSync, statSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { oeffneDateien, dateiVorhanden, VERWAIST_MS, VERWAIST_START_MAX } from "../../server/laufzeit/dateien.mjs";
import { fakeR2 } from "./fake-d1.mjs";

const tmp = () => mkdtempSync(join(tmpdir(), "unterricks-dateien-"));
const strom = (teile) => new ReadableStream({ start(c) { for (const t of teile) c.enqueue(typeof t === "string" ? new TextEncoder().encode(t) : t); c.close(); } });
const bytes = async (body) => new Uint8Array(await new Response(body).arrayBuffer());
// alle Dateien unter dir (rekursiv), relativ
const alleDateien = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => join(e.parentPath || e.path, e.name));

const ARTEN = [
  ["Dateisystem", () => { const d = tmp(); const f = oeffneDateien(d); return { f, d, weg: () => { f.close(); rmSync(d, { recursive: true, force: true }); } }; }],
  ["fakeR2", () => ({ f: fakeR2(), weg: () => {} })],
];

for (const [name, neu] of ARTEN) {
  test("Dateiablage, " + name + ": put mit Datenstrom und Inhaltstyp, get ganz und mit range (Körper als Datenstrom), delete einzeln und als Liste", async () => {
    const { f, weg } = neu();
    try {
      const meta = await f.put("l/aaaa/f/eins", strom(["%PDF-", "1.7 Hallo"]), { httpMetadata: { contentType: "application/pdf" } });
      assert.equal(meta.key, "l/aaaa/f/eins"); assert.equal(meta.size, 14);
      const o = await f.get("l/aaaa/f/eins");
      assert.ok(o.body instanceof ReadableStream, "Körper als Datenstrom");
      assert.equal(o.size, 14); assert.equal(o.httpMetadata.contentType, "application/pdf");
      assert.equal(new TextDecoder().decode(await bytes(o.body)), "%PDF-1.7 Hallo");
      // range: Ausschnitt im Körper, size bleibt die ganze Größe (wie R2)
      const head = await f.get("l/aaaa/f/eins", { range: { offset: 0, length: 5 } });
      assert.equal(await head.text(), "%PDF-"); assert.equal(head.size, 14);
      const mid = await f.get("l/aaaa/f/eins", { range: { offset: 9, length: 100 } });
      assert.equal(new TextDecoder().decode(await bytes(mid.body)), "Hallo");
      const suf = await f.get("l/aaaa/f/eins", { range: { suffix: 3 } });
      assert.equal(await suf.text(), "llo");
      // weitere Arten von Inhalten: Bytes, Text, ArrayBuffer; json()/arrayBuffer()
      await f.put("b/zwei.pdf", new Uint8Array([1, 2, 3]), { httpMetadata: { contentType: "application/pdf" } });
      await f.put("trash/x.json", JSON.stringify({ a: 1 }), { httpMetadata: { contentType: "application/json" } });
      await f.put("podcast/p1", new Uint8Array([9, 9]).buffer, { httpMetadata: { contentType: "audio/mpeg" } });
      assert.deepEqual(await (await f.get("trash/x.json")).json(), { a: 1 });
      assert.deepEqual([...new Uint8Array(await (await f.get("b/zwei.pdf")).arrayBuffer())], [1, 2, 3]);
      assert.equal((await f.get("podcast/p1")).size, 2);
      // überschreiben
      await f.put("b/zwei.pdf", strom(["neu"]), { httpMetadata: { contentType: "text/plain" } });
      const neuO = await f.get("b/zwei.pdf");
      assert.equal(await neuO.text(), "neu"); assert.equal(neuO.httpMetadata.contentType, "text/plain");
      // unbekannt → null; löschen einzeln und als Liste (ein fehlender Schlüssel stört nicht)
      assert.equal(await f.get("gibt/es/nicht"), null);
      await f.delete("b/zwei.pdf");
      assert.equal(await f.get("b/zwei.pdf"), null);
      await f.delete(["trash/x.json", "podcast/p1", "gibt/es/nicht"]);
      assert.equal(await f.get("trash/x.json"), null); assert.equal(await f.get("podcast/p1"), null);
      assert.ok(await f.get("l/aaaa/f/eins"), "Übriges bleibt");
    } finally { weg(); }
  });

  test("Dateiablage, " + name + ": list mit prefix, limit, cursor und truncated über mehr als 1 000 Einträge (Reihenfolge der Schlüssel)", async () => {
    const { f, weg } = neu();
    try {
      const keys = [];
      for (let i = 0; i < 1203; i++) keys.push("l/sitzung/p/" + String(i).padStart(5, "0") + ".img");
      for (const k of keys) await f.put(k, new Uint8Array([1]), { httpMetadata: { contentType: "image/jpeg" } });
      await f.put("l/sitzungX/f/fremd", new Uint8Array([1]));
      await f.put("l/sitzunf/vorher", new Uint8Array([1]));
      const seen = [];
      let cursor, pages = 0, last;
      do {
        last = await f.list({ prefix: "l/sitzung/", cursor, limit: 1000 });
        pages++;
        for (const o of last.objects) { seen.push(o.key); assert.equal(o.size, 1); assert.ok(o.uploaded instanceof Date && o.uploaded.getTime() > 0); }
        cursor = last.truncated ? last.cursor : undefined;
        if (pages === 1) { assert.equal(last.objects.length, 1000); assert.equal(last.truncated, true); assert.equal(typeof last.cursor, "string"); }
      } while (cursor);
      assert.equal(pages, 2); assert.equal(last.truncated, false);
      assert.deepEqual(seen, keys, "alle, in Reihenfolge, ohne fremde Präfixe");
      // ohne limit höchstens 1 000; kleines limit; leeres Präfix
      assert.equal((await f.list({ prefix: "l/sitzung/" })).objects.length, 1000);
      const small = await f.list({ prefix: "l/sitzung/", limit: 2 });
      assert.deepEqual(small.objects.map((o) => o.key), keys.slice(0, 2)); assert.equal(small.truncated, true);
      assert.deepEqual((await f.list({ prefix: "l/sitzunf/" })).objects.map((o) => o.key), ["l/sitzunf/vorher"]);
      assert.deepEqual((await f.list({ prefix: "nichts/" })).objects, []);
      // Reihenfolge nach UTF-8-Bytes (wie R2): „ä“ (C3 A4) nach „z“, „~“ (7E) nach „z“ (7A)
      await f.put("u/z", new Uint8Array([1])); await f.put("u/ä", new Uint8Array([1])); await f.put("u/~", new Uint8Array([1])); await f.put("u/A", new Uint8Array([1]));
      assert.deepEqual((await f.list({ prefix: "u/" })).objects.map((o) => o.key), ["u/A", "u/z", "u/~", "u/ä"]);
    } finally { weg(); }
  });
}

test("Dateiablage (Dateisystem): ein abgebrochenes put hinterlässt weder Datei noch Listeneintrag; die alte Fassung bleibt", async () => {
  const d = tmp(), f = oeffneDateien(d);
  try {
    await f.put("l/a/f/x", strom(["alt"]), { httpMetadata: { contentType: "text/plain" } });
    const vorher = alleDateien(d).filter((p) => !/verzeichnis\.sqlite/.test(p)).sort();
    let n = 0;
    const kaputt = new ReadableStream({ pull(c) { if (n++ < 3) c.enqueue(new Uint8Array(64 * 1024).fill(7)); else c.error(new Error("Verbindung abgebrochen")); } });
    await assert.rejects(f.put("l/a/f/x", kaputt, { httpMetadata: { contentType: "text/plain" } }), /Verbindung abgebrochen/);
    await assert.rejects(f.put("l/a/f/neu", new ReadableStream({ pull(c) { c.error(new Error("weg")); } })), /weg/);
    assert.equal(await (await f.get("l/a/f/x")).text(), "alt", "bisherige Fassung unverändert");
    assert.equal(await f.get("l/a/f/neu"), null);
    assert.deepEqual((await f.list({ prefix: "l/a/" })).objects.map((o) => o.key), ["l/a/f/x"]);
    assert.deepEqual(alleDateien(d).filter((p) => !/verzeichnis\.sqlite/.test(p)).sort(), vorher, "keine Zwischendatei, kein neuer Inhalt");
    assert.deepEqual(readdirSync(join(d, "tmp")), []);
  } finally { f.close(); rmSync(d, { recursive: true, force: true }); }
});

test("Dateiablage (Dateisystem): Schlüssel mit „..“, absolutem Pfad oder Steuerzeichen landen nie außerhalb des Verzeichnisses", async () => {
  const oben = tmp(), d = join(oben, "dateien"), f = oeffneDateien(d, { nachlaufMs: 0 });
  try {
    const boese = ["../ausbruch", "../../etc/passwd", "/etc/passwd", "/tmp/x", "a/../../b", "..", ".", "C:\\Windows\\x", "x\u0000y", "l/../../../../../../tmp/z"];
    for (const k of boese) {
      await f.put(k, strom(["inhalt " + k]), { httpMetadata: { contentType: "text/plain" } });
      assert.equal(await (await f.get(k)).text(), "inhalt " + k, "unter seinem Schlüssel wieder lesbar: " + JSON.stringify(k));
    }
    // jede Datei liegt im Verzeichnis der Ablage, keine außerhalb
    assert.deepEqual(readdirSync(oben), ["dateien"]);
    for (const p of alleDateien(d)) assert.ok(resolve(p).startsWith(resolve(d) + "/"), p);
    assert.ok(!existsSync(join(oben, "ausbruch")) && !existsSync("/tmp/z"));
    // Namen der Inhalte entstehen nie aus dem Schlüssel
    for (const p of alleDateien(join(d, "objekte"))) assert.match(p.slice(d.length), /^\/objekte\/[0-9a-f]{2}\/[0-9a-f]{32}$/);
    await f.delete(boese);
    assert.equal((await f.list()).objects.length, 0);
    assert.deepEqual(alleDateien(join(d, "objekte")), []);
    // zu lange oder leere Schlüssel lehnt die Ablage ab (R2: höchstens 1 024 Bytes)
    await assert.rejects(f.put("", "x"), TypeError);
    await assert.rejects(f.put("ä".repeat(513), "x"), TypeError);
  } finally { f.close(); rmSync(oben, { recursive: true, force: true }); }
});

test("Dateiablage (Dateisystem): beim Öffnen werden Zwischendateien gelöscht und Inhalte ohne Indexeintrag (harter Abbruch) nach verwaist/ verschoben – dort nach 14 Tagen gelöscht; dateiVorhanden für die E2E-Tests", async () => {
  const d = tmp(), T = 1_800_000_000_000;
  try {
    let f = oeffneDateien(d, { jetzt: () => T });
    await f.put("l/a/f/bleibt", strom(["x"]));
    f.close();
    writeFileSync(join(d, "tmp", "abcdef"), "halb geschrieben");
    mkdirSync(join(d, "objekte", "ff"), { recursive: true });
    writeFileSync(join(d, "objekte", "ff", "f".repeat(32)), "ohne Eintrag");
    const meldungen = [];
    f = oeffneDateien(d, { jetzt: () => T, log: (m) => meldungen.push(m) });
    assert.deepEqual(meldungen, ["Dateiablage: 1 Inhalt(e) ohne Eintrag nach verwaist/ verschoben (nach 14 Tagen gelöscht)."], "laut, ohne Schlüssel");
    assert.deepEqual(readdirSync(join(d, "tmp")), []);
    assert.ok(!existsSync(join(d, "objekte", "ff", "f".repeat(32))));
    assert.equal(readFileSync(join(d, "verwaist", T + "-ff" + "f".repeat(32)), "utf8"), "ohne Eintrag", "beiseitegelegt, mit Zeitpunkt im Namen");
    f.close();
    writeFileSync(join(d, "verwaist", "notiz.txt"), "von Hand abgelegt");
    // kurz vor der Frist bleibt es, danach ist es weg – von Hand Abgelegtes nie
    f = oeffneDateien(d, { jetzt: () => T + VERWAIST_MS - 1000 }); f.close();
    assert.equal(readdirSync(join(d, "verwaist")).length, 2);
    f = oeffneDateien(d, { jetzt: () => T + VERWAIST_MS + 1000 });
    assert.deepEqual(readdirSync(join(d, "verwaist")), ["notiz.txt"], "nach 14 Tagen gelöscht");
    assert.equal(await (await f.get("l/a/f/bleibt")).text(), "x");
    assert.equal(dateiVorhanden(d, "l/a/f/bleibt"), true);
    assert.equal(dateiVorhanden(d, "l/a/f/fehlt"), false);
    await f.put("l/a/f/leer", new Uint8Array(0));
    assert.equal(dateiVorhanden(d, "l/a/f/leer"), false, "wie wrangler r2 object get: leer zählt nicht");
    assert.equal(statSync(join(d, "verzeichnis.sqlite")).isFile(), true);
    f.close();
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("Dateiablage (Dateisystem): Inhalte ohne bzw. mit leerem Verzeichnis (halbe Wiederherstellung) – die Ablage öffnet sich nicht, nichts wird angefasst", async () => {
  const d = tmp();
  try {
    let f = oeffneDateien(d);
    await f.put("l/a/f/eins", strom(["1"])); await f.put("l/a/f/zwei", strom(["2"]));
    f.close();
    const inhalte = () => readdirSync(join(d, "objekte")).flatMap((ab) => readdirSync(join(d, "objekte", ab)));
    const vorher = inhalte();
    assert.equal(vorher.length, 2);
    for (const n of ["verzeichnis.sqlite", "verzeichnis.sqlite-wal", "verzeichnis.sqlite-shm"]) rmSync(join(d, n), { force: true });
    assert.throws(() => oeffneDateien(d), /kein Verzeichnis.*Start verweigert/);
    assert.deepEqual(inhalte(), vorher);
    assert.ok(!existsSync(join(d, "verzeichnis.sqlite")), "auch kein neuer, leerer Index");
    // leerer Index (z. B. eine leere Datei aus einer halben Sicherung) – ohne die Markierung „angelegt“
    new DatabaseSync(join(d, "verzeichnis.sqlite")).close();
    assert.throws(() => oeffneDateien(d), /ein leeres Verzeichnis/);
    assert.throws(() => oeffneDateien(d), /ein leeres Verzeichnis/, "auch beim zweiten Versuch");
    assert.deepEqual(inhalte(), vorher);
    assert.ok(!existsSync(join(d, "verwaist")));
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("Dateiablage (Dateisystem): viele Inhalte ohne Eintrag (eher eine unvollständige Wiederherstellung) – die Ablage öffnet sich nicht, nichts wird verschoben", async () => {
  for (const mitEintrag of [false, true]) {
    const d = tmp();
    try {
      let f = oeffneDateien(d);
      if (mitEintrag) await f.put("l/a/f/alt", strom(["aus der Sicherung"]));   // älterer Index, neuere Inhalte
      f.close();
      mkdirSync(join(d, "objekte", "cd"), { recursive: true });
      // der zufällige Name des Inhalts aus der Sicherung beginnt manchmal selbst mit „cd“ (etwa jeder 256. Lauf) – nur die eigenen Dateien zählen
      const da = readdirSync(join(d, "objekte", "cd")).length;
      for (let i = 0; i <= VERWAIST_START_MAX; i++) writeFileSync(join(d, "objekte", "cd", i.toString(16).padStart(32, "0")), "Upload " + i);
      assert.throws(() => oeffneDateien(d), new RegExp("enthält " + (VERWAIST_START_MAX + 1) + " Inhalte ohne Eintrag.*Start verweigert"));
      assert.equal(readdirSync(join(d, "objekte", "cd")).length, da + VERWAIST_START_MAX + 1);
      assert.ok(!existsSync(join(d, "verwaist")));
      // höchstens VERWAIST_START_MAX (abgebrochene Uploads): öffnet sich
      rmSync(join(d, "objekte", "cd", "0".repeat(32)));
      f = oeffneDateien(d, { log: () => {} });
      assert.equal(readdirSync(join(d, "verwaist")).length, VERWAIST_START_MAX);
      f.close();
    } finally { rmSync(d, { recursive: true, force: true }); }
  }
});

test("Dateiablage (Dateisystem): ein angelegter, leerer Index (harter Abbruch beim ersten Hochladen) öffnet sich – der Inhalt ohne Eintrag kommt nach verwaist/", async () => {
  const d = tmp();
  try {
    let f = oeffneDateien(d);
    f.close();
    mkdirSync(join(d, "objekte", "ab"), { recursive: true });
    writeFileSync(join(d, "objekte", "ab", "a".repeat(32)), "nie eingetragen");
    f = oeffneDateien(d, { jetzt: () => 5, log: () => {} });
    assert.equal(readFileSync(join(d, "verwaist", "5-ab" + "a".repeat(32)), "utf8"), "nie eingetragen");
    f.close();
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("Dateiablage (Dateisystem): ersetzte und gelöschte Fassungen sind im Index vorgemerkt – nach einem harten Abbruch im Nachlauf löscht das nächste Öffnen sie (nicht nach verwaist/)", async () => {
  const d = tmp();
  try {
    const f = oeffneDateien(d);                    // Nachlauf 60 s
    await f.put("l/a/f/x", strom(["alt"]));
    await f.put("l/a/f/x", strom(["neu"]));
    await f.put("l/a/f/weg", strom(["geloescht"]));
    await f.delete("l/a/f/weg");
    assert.equal(alleDateien(join(d, "objekte")).length, 3);
    const idx = new DatabaseSync(join(d, "verzeichnis.sqlite"), { readOnly: true });
    assert.equal(idx.prepare("SELECT COUNT(*) AS n FROM entsorgen").get().n, 2, "beide im selben Schritt wie das Austragen vorgemerkt");
    idx.close();
    // „Absturz“: die Instanz wird nicht geschlossen, eine neue öffnet dasselbe Verzeichnis
    const g = oeffneDateien(d);
    assert.equal(alleDateien(join(d, "objekte")).length, 1);
    assert.ok(!existsSync(join(d, "verwaist")), "nichts beiseitegelegt");
    assert.equal(await (await g.get("l/a/f/x")).text(), "neu");
    f.close(); g.close();
    assert.equal(alleDateien(join(d, "objekte")).length, 1);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("Dateiablage (Dateisystem): liegt mehr als die Obergrenze im Nachlauf, werden die ältesten Fassungen sofort gelöscht", async () => {
  const d = tmp();
  try {
    const f = oeffneDateien(d, { nachlaufMaxBytes: 10 });
    for (const v of ["12345678", "abcdefgh", "ABCDEFGH", "zuletzt"]) await f.put("l/a/f/x", strom([v]));
    // im Nachlauf: höchstens 10 Bytes – also nur die zuletzt ersetzte Fassung (8 Bytes) neben der aktuellen
    assert.equal(alleDateien(join(d, "objekte")).length, 2);
    const idx = new DatabaseSync(join(d, "verzeichnis.sqlite"), { readOnly: true });
    assert.equal(idx.prepare("SELECT COUNT(*) AS n FROM entsorgen").get().n, 1);
    idx.close();
    assert.equal(await (await f.get("l/a/f/x")).text(), "zuletzt");
    f.close();
    assert.equal(alleDateien(join(d, "objekte")).length, 1);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("Dateiablage (Dateisystem): ein Download, der beim Ersetzen oder Löschen gerade beginnt, bekommt die ganze alte Fassung; alte Fassungen verschwinden nach dem Nachlauf bzw. beim Schließen", async () => {
  const d = tmp();
  try {
    let f = oeffneDateien(d);
    const gross = "a".repeat(600 * 1024);
    await f.put("l/a/f/x", strom([gross]));
    const alt = await f.get("l/a/f/x");           // Kopf schon da, Körper noch nicht gelesen
    await f.put("l/a/f/x", strom(["neu"]));       // ersetzt
    assert.equal(await alt.text(), gross, "die alte Fassung ganz");
    assert.equal(await (await f.get("l/a/f/x")).text(), "neu");
    const vorLoeschen = await f.get("l/a/f/x");
    await f.delete("l/a/f/x");
    assert.equal(await f.get("l/a/f/x"), null);
    assert.equal(await vorLoeschen.text(), "neu", "auch nach dem Löschen noch ganz");
    assert.equal(alleDateien(join(d, "objekte")).length, 2, "beide Fassungen liegen noch im Nachlauf");
    f.close();
    assert.deepEqual(alleDateien(join(d, "objekte")), [], "beim Schließen sofort gelöscht");
    f = oeffneDateien(d, { nachlaufMs: 30 });
    await f.put("l/a/f/y", strom(["1"])); await f.put("l/a/f/y", strom(["2"]));
    assert.equal(alleDateien(join(d, "objekte")).length, 2);
    await new Promise((r) => setTimeout(r, 120));
    assert.equal(alleDateien(join(d, "objekte")).length, 1, "nach dem Nachlauf ist die alte Fassung weg");
    f.close();
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("Dateiablage (Dateisystem): ein nie gelesener Körper hält keine Datei offen; ein abgebrochener Körper schließt sie", async () => {
  const d = tmp(), f = oeffneDateien(d);
  try {
    await f.put("k", new Uint8Array(3 * 256 * 1024 + 5).fill(1));
    const fds = () => readdirSync("/proc/self/fd").length;
    const vorher = fds();
    for (let i = 0; i < 50; i++) await f.get("k");   // nur nachsehen, Körper nie gelesen
    assert.ok(fds() <= vorher + 1, "keine offenen Dateien");
    const o = await f.get("k"), r = o.body.getReader();
    assert.equal((await r.read()).value.length, 256 * 1024);
    await r.cancel();
    assert.ok(fds() <= vorher + 1, "nach dem Abbruch geschlossen");
  } finally { f.close(); rmSync(d, { recursive: true, force: true }); }
});
