// Caddy (Paket 1.H6): erzeugte Konfiguration – Wege je Name, Systemseiten nur auf system.unterricks.de, Statusseite, robots.txt, und das
// Fehlerprotokoll nach einer Anfrage an /mcp/<Beispiel> bei gestoppter Instanz (enthält weder Adresse noch Schlüssel noch IP).
// Läuft mit dem echten Caddy aus server/versionen.json: Pfad in CADDY (die CI lädt ihn und prüft die Prüfsumme). Fehlt er außerhalb der CI,
// werden nur die Textprüfungen gemacht – in der CI ist ein fehlender Caddy ein Fehler.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawn, spawnSync } from "node:child_process";
import { createServer, request } from "node:http";
import { createServer as netServer } from "node:net";
import { caddyfile, aktiveNamen, PROTOKOLL_OHNE } from "../../server/system/caddy.mjs";
import { pfade, NAMEN } from "../../server/system/pfade.mjs";
import { verboteneFunde } from "../../server/status/felder.mjs";

const CADDY = process.env.CADDY || "";
let wurzel, P, caddy, systemDienst, log = "", port;

const freierPort = () => new Promise((ok) => { const s = netServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => ok(p)); }); });
const hole = (host, pfad, { method = "GET" } = {}) => new Promise((ok, nein) => {
  const r = request({ host: "127.0.0.1", port, path: pfad, method, headers: { host } }, (res) => { const t = []; res.on("data", (b) => t.push(b)); res.on("end", () => ok({ status: res.statusCode, kopf: res.headers, text: Buffer.concat(t).toString("utf8") })); });
  r.on("error", nein); r.end();
});

test("Konfiguration: nur aktive Namen, Systemseiten nur im eigenen Block, Verwaltung aus, kein Zugriffsprotokoll", () => {
  const P0 = pfade();
  const alle = caddyfile({ namen: new Set(Object.values(NAMEN)), P: P0 });
  assert.match(alle, /^\s*admin off$/m);
  assert.ok(!/^\s*log\s*$/m.test(alle) && !/\blog \{/.test(alle.replace(/log default \{/, "")), "kein Zugriffsprotokoll");
  for (const f of ["request", "uri", "remote_ip", "client_ip", "error"]) assert.ok(PROTOKOLL_OHNE.includes(f));
  // /freigabe nur im Block von system.unterricks.de an einen Dienst weitergereicht
  const bloecke = alle.split(/\n(?=\S)/);
  const sys = bloecke.find((b) => b.startsWith(NAMEN.system + " "));
  assert.match(sys, /reverse_proxy unix\/\/run\/unterricks\/system\/system\.sock/);
  assert.match(sys, /frame-ancestors 'none'/);
  // wie im Dienst: „same-origin“ – mit „no-referrer“ käme jedes Formular der Systemseiten mit „Origin: null“ an und würde abgewiesen
  assert.match(sys, /^\t\tReferrer-Policy same-origin$/m);
  assert.ok(!/no-referrer/.test(sys), "Systemseiten ohne no-referrer");
  for (const b of bloecke.filter((b) => b !== sys)) assert.ok(!/system\.sock/.test(b), "Systemseiten nur auf system.unterricks.de");
  // HTTPS-Pflicht: ein Jahr, in beiden Köpfen (gemeinsamer Teil und Systemseiten); ohne includeSubDomains und ohne Vorab-Liste
  assert.equal(alle.split('Strict-Transport-Security "max-age=31536000"').length - 1, 2);
  assert.equal(alle.split("Strict-Transport-Security").length - 1, 2);
  assert.ok(!/includeSubDomains|preload/i.test(alle));
  const nurTest = caddyfile({ namen: new Set([NAMEN.test]), P: P0 });
  assert.ok(!nurTest.includes("\n" + NAMEN.live + " {") && !nurTest.includes(NAMEN.system + " {"));
  assert.ok(!alle.includes("live.sock"), "unterricks.de leitet vorläufig nur um, solange die Vordertür zu ist");
});

test("aktive Namen: nur Namen, deren A-Eintrag auf eine eigene Adresse zeigt", async () => {
  const dns = { [NAMEN.test]: ["192.0.2.10"], [NAMEN.live]: ["198.51.100.1"], [NAMEN.system]: ["192.0.2.10"] };
  const n = await aktiveNamen({ adressen: new Set(["192.0.2.10"]), aufloesen: async (x) => { if (!dns[x]) throw new Error("NXDOMAIN"); return dns[x]; } });
  assert.deepEqual([...n].sort(), [NAMEN.system, NAMEN.test].sort());
});

before(async () => {
  if (!CADDY) return;
  wurzel = mkdtempSync(join(tmpdir(), "uk-caddy-"));
  P = pfade(wurzel);
  mkdirSync(P.status, { recursive: true }); mkdirSync(P.caddyDaten, { recursive: true });
  writeFileSync(join(P.status, "index.html"), "<p>Status (erfunden)</p>");
  writeFileSync(join(P.status, "status.json"), "{}");
  for (const d of ["system", "test"]) mkdirSync(join(P.sockets, d), { recursive: true });
  systemDienst = createServer((req, res) => { res.writeHead(200, { "content-type": "text/plain", "referrer-policy": "same-origin" }); res.end("Systemseite " + req.url); });   // Kopf wie der echte Dienst
  await new Promise((r) => systemDienst.listen(join(P.sockets, "system", "system.sock"), r));
  port = await freierPort();
  const datei = join(wurzel, "Caddyfile");
  writeFileSync(datei, caddyfile({ namen: new Set(Object.values(NAMEN)), P, ports: { http: port, https: await freierPort() }, ohneTls: true }));
  const v = spawnSync(CADDY, ["validate", "--config", datei, "--adapter", "caddyfile"], { encoding: "utf8" });
  assert.equal(v.status, 0, "Caddyfile gültig");
  caddy = spawn(CADDY, ["run", "--config", datei, "--adapter", "caddyfile"], { env: { HOME: wurzel, XDG_DATA_HOME: wurzel, XDG_CONFIG_HOME: wurzel, PATH: process.env.PATH } });
  caddy.stderr.on("data", (b) => { log += b; });
  for (let i = 0; i < 100; i++) { try { await hole(NAMEN.test, "/robots.txt"); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
});
after(() => { caddy?.kill(); systemDienst?.close(); if (wurzel) rmSync(wurzel, { recursive: true, force: true }); });

test("mit echtem Caddy: Wege je Name", { skip: !CADDY && !process.env.CI ? "CADDY nicht gesetzt (nur außerhalb der CI)" : false }, async () => {
  assert.ok(CADDY && existsSync(CADDY), "In der CI muss CADDY auf den geprüften Caddy zeigen.");
  let r = await hole(NAMEN.test, "/robots.txt");
  assert.equal(r.status, 200); assert.match(r.text, /Disallow: \//); assert.equal(r.kopf["x-robots-tag"], "noindex, nofollow");
  assert.equal(r.kopf["strict-transport-security"], "max-age=31536000");
  assert.equal(r.kopf.server, undefined);
  r = await hole(NAMEN.test, "/status/"); assert.equal(r.status, 200); assert.match(r.text, /Status \(erfunden\)/);
  r = await hole(NAMEN.test, "/status"); assert.equal(r.status, 302);
  r = await hole(NAMEN.live, "/status/status.json"); assert.equal(r.status, 200);
  r = await hole(NAMEN.live, "/irgendwas?x=1"); assert.equal(r.status, 302); assert.equal(r.kopf.location, "https://unterricks.janrickmer.de/");
  r = await hole(NAMEN.www, "/a/b"); assert.equal(r.status, 301); assert.equal(r.kopf.location, "https://unterricks.de/a/b");
  for (const host of [NAMEN.test, NAMEN.live]) for (const p of ["/freigabe/", "/freigabe", "/wiederherstellung/", "/wiederherstellung/probe"]) {
    r = await hole(host, p); assert.equal(r.status, 404, host + p);
  }
  r = await hole(NAMEN.system, "/freigabe/"); assert.equal(r.status, 200); assert.equal(r.text, "Systemseite /freigabe/");
  assert.match(r.kopf["content-security-policy"], /frame-ancestors 'none'/);
  // was beim Browser ankommt (Caddy und der Dienst setzen den Kopf beide): nichts außer „same-origin“
  assert.deepEqual([...new Set(String(r.kopf["referrer-policy"]).split(",").map((x) => x.trim()))], ["same-origin"]);
  r = await hole(NAMEN.system, "/wiederherstellung/"); assert.equal(r.status, 200);
  for (const p of ["/status/", "/", "/api/health", "/mcp/x"]) { r = await hole(NAMEN.system, p); assert.equal(r.status, 404, "system" + p); }
});

test("mit echtem Caddy: Fehlerprotokoll nach /mcp/<Beispiel> bei gestoppter Instanz ohne Adresse, Schlüssel, IP", { skip: !CADDY && !process.env.CI ? "CADDY nicht gesetzt (nur außerhalb der CI)" : false }, async () => {
  assert.ok(CADDY);
  const geheim = "BeispielSchluessel0123456789abcdef";
  const vorher = log.length;
  const r = await hole(NAMEN.test, "/mcp/" + geheim + "?k=" + geheim);
  assert.equal(r.status, 502, "Instanz gestoppt");
  await new Promise((ok) => setTimeout(ok, 300));
  const neu = log.slice(vorher);
  assert.ok(!caddy.exitCode, "Caddy läuft noch");
  assert.ok(!neu.includes(geheim), "Schlüssel im Protokoll");
  assert.ok(!neu.includes("/mcp/"), "Adresse im Protokoll");
  assert.ok(!/\b127\.0\.0\.1\b/.test(neu), "IP im Protokoll");
  assert.deepEqual(verboteneFunde(neu), []);
});

test("mit echtem Caddy: offene Vordertür – unterricks.de liefert die Instanz „live“, Systemseiten bleiben 404, Status und www wie vorher", { skip: !CADDY && !process.env.CI ? "CADDY nicht gesetzt (nur außerhalb der CI)" : false }, async () => {
  assert.ok(CADDY);
  const w = mkdtempSync(join(tmpdir(), "uk-caddy-tuer-")), Q = pfade(w), zuerst = port;
  mkdirSync(Q.status, { recursive: true }); mkdirSync(Q.caddyDaten, { recursive: true }); mkdirSync(join(Q.sockets, "live"), { recursive: true });
  writeFileSync(join(Q.status, "status.json"), "{}");
  const live = createServer((req, res) => { res.writeHead(200, { "content-type": "text/plain" }); res.end("live " + req.method + " " + req.url + " " + req.headers.host); });
  await new Promise((r) => live.listen(join(Q.sockets, "live", "live.sock"), r));
  port = await freierPort();
  const datei = join(w, "Caddyfile");
  writeFileSync(datei, caddyfile({ namen: new Set(Object.values(NAMEN)), P: Q, vordertuer: true, ports: { http: port, https: await freierPort() }, ohneTls: true }));
  const c2 = spawn(CADDY, ["run", "--config", datei, "--adapter", "caddyfile"], { env: { HOME: w, XDG_DATA_HOME: w, XDG_CONFIG_HOME: w, PATH: process.env.PATH }, stdio: "ignore" });
  try {
    for (let i = 0; i < 100; i++) { try { await hole(NAMEN.test, "/robots.txt"); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
    for (const [p, method] of [["/", "GET"], ["/api/health", "GET"], ["/irgendein/pfad?x=1", "GET"], ["/api/teacher/status", "POST"]]) {
      const r = await hole(NAMEN.live, p, { method });
      assert.equal(r.status, 200); assert.equal(r.text, "live " + method + " " + p + " " + NAMEN.live);
      assert.equal(r.kopf["strict-transport-security"], "max-age=31536000"); assert.equal(r.kopf["x-robots-tag"], undefined);
    }
    assert.equal((await hole(NAMEN.live, "/status/status.json")).text, "{}");
    for (const p of ["/freigabe/", "/freigabe", "/freigabe/bestaetigen", "/wiederherstellung/", "/wiederherstellung/probe"]) assert.equal((await hole(NAMEN.live, p)).status, 404, p);
    const r = await hole(NAMEN.www, "/a/b?c=1"); assert.equal(r.status, 301); assert.equal(r.kopf.location, "https://unterricks.de/a/b?c=1");
    assert.equal((await hole(NAMEN.system, "/")).status, 404, "system.unterricks.de zeigt nie die Instanz");
  } finally { port = zuerst; c2.kill(); live.close(); rmSync(w, { recursive: true, force: true }); }
});
