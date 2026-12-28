// Paket 2.H1 – Stufe „umgeleitet“ des Altsystems: Umleitung auf https://unterricks.de samt Pfad und Abfrage-Teil (worker/umgezogen.js, worker/index.js),
// Ausnahmen /api und /mcp, Umleitungs-Seite für GitHub Pages (scripts/build.mjs). Frei erfundene Werte.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import vm from "node:vm";
import { register } from "node:module";
register("data:text/javascript," + encodeURIComponent('export async function resolve(s, c, n) { return s === "cloudflare:workers" ? { url: "data:text/javascript," + encodeURIComponent("export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }"), shortCircuit: true } : n(s, c); }'));
const worker = (await import("../../worker/index.js")).default;
const UG = await import("../../worker/umgezogen.js");
const B = await import("../../scripts/build.mjs");
const wrangler = readFileSync(new URL("../../wrangler.jsonc", import.meta.url), "utf8");

const ALT = "https://unterricks.test";
const env = (um = "vorlaeufig") => ({ UMZUG_EINGEFROREN: "ja", UMZUG_UMLEITUNG: um, ASSETS: { fetch: async () => { throw new Error("Seite ausgeliefert"); } },
  DB: new Proxy({}, { get() { throw new Error("Datenbank"); } }) });
const ruf = (e, pfad, init) => worker.fetch(new Request(ALT + pfad, { redirect: "manual", ...init }), e, { waitUntil() {} });

test("Umgeleitet: jede Adresse der Seite geht vorläufig auf dieselbe Stelle von unterricks.de – Pfad und Abfrage-Teil bleiben", async () => {
  for (const pfad of ["/", "/irgendein/pfad?x=1", "/index.html", "/v/0123456789ab/app.js", "/version.json?t=1", "/irgendein/pfad/", "/a%20b?q=%C3%A4&r=%2F", "/?x=1", "//fremd.example/x", "/@fremd.example", "/apix", "/mcpx"]) {
    const r = await ruf(env(), pfad);
    assert.equal(r.status, 302, pfad);
    assert.equal(r.headers.get("Location"), "https://unterricks.de" + pfad, pfad);
    assert.equal(new URL(r.headers.get("Location")).host, "unterricks.de", "bleibt auf unterricks.de: " + pfad);
    assert.equal(r.headers.get("Cache-Control"), "no-store");
  }
  assert.equal((await ruf(env(), "/x", { method: "HEAD" })).status, 302);
  assert.equal((await ruf(env(), "/x", { method: "POST", body: "a" })).status, 307, "andere Methoden behalten Methode und Inhalt");
});

test("Umgeleitet, dauerhaft (nach Abnahme 2): 301 bzw. 308 auf dieselben Stellen; ein unbekannter Wert leitet nicht um", async () => {
  const r = await ruf(env("dauerhaft"), "/irgendein/pfad?x=1");
  assert.equal(r.status, 301); assert.equal(r.headers.get("Location"), "https://unterricks.de/irgendein/pfad?x=1");
  assert.equal((await ruf(env("dauerhaft"), "/x", { method: "POST", body: "a" })).status, 308);
  for (const v of [undefined, "", "ja", "constructor", "toString"]) assert.equal(UG.umleitung(new Request(ALT + "/x"), { UMZUG_UMLEITUNG: v }), null);
});

test("Umgeleitet: /api bleibt bei 503 „umgezogen“, der Export bei seiner Antwort, /mcp nennt den Schlüssel nicht und leitet nie um", async () => {
  const S = "erfundenerKonnektorSchluessel0123456789";
  for (const art of ["vorlaeufig", "dauerhaft"]) {
    for (const [pfad, init] of [["/api/health"], ["/api/teacher/lessons", { method: "POST", body: "{}" }], ["/api"]]) {
      const r = await ruf(env(art), pfad, init);
      assert.equal(r.status, 503); assert.equal((await r.json()).code, "umgezogen"); assert.equal(r.headers.get("Location"), null);
    }
    assert.equal((await ruf(env(art), "/api/umzug/stand")).status, 404);
    for (const pfad of ["/mcp", "/mcp/", "/mcp/" + S, "/mcp/" + S + "/x?y=" + S, "/MCP/" + S, "//mcp/" + S, "/%6dcp/" + S, "/mcp%2F" + S, "/%6Dcp/" + S + "%E0%A4%A"]) for (const method of ["GET", "POST"]) {
      const r = await ruf(env(art), pfad, { method, ...(method === "POST" ? { body: "{}" } : {}) });
      const alles = JSON.stringify([...r.headers]) + (await r.text());
      assert.equal(r.status, 503, pfad); assert.equal(r.headers.get("Location"), null, pfad);
      assert.ok(!alles.includes(S), pfad); assert.ok(alles.includes("https://unterricks.de"));
    }
  }
});

test("wrangler.jsonc auf umbau: kein Schalter gesetzt (sie gelten nur im Altsystem); der Bau erkennt nur einen gültigen Wert", () => {
  assert.doesNotMatch(wrangler, /"UMZUG_(EINGEFROREN|UMLEITUNG)"/);
  assert.equal(B.umgeleitet(wrangler), false);
  for (const v of ["vorlaeufig", "dauerhaft"]) assert.equal(B.umgeleitet('  "UMZUG_UMLEITUNG": "' + v + '"'), true);
  assert.equal(B.umgeleitet('  // "UMZUG_UMLEITUNG": "vorlaeufig"'), false);
  assert.equal(B.umgeleitet('  "UMZUG_UMLEITUNG": "nein"'), false);
});

test("GitHub Pages: die Umleitungs-Seite nimmt Pfad, Abfrage und #-Teil mit, hat einen sichtbaren Link und liegt auch als 404.html; version.json bleibt", async () => {
  const out = mkdtempSync(join(tmpdir(), "u-pages-"));
  try {
    const r = await B.buildUmzugSeite({ out });
    assert.deepEqual(readdirSync(out).sort(), ["404.html", "app.js", "boot.js", "index.html", "version.json"], "nichts von der Oberfläche");
    const lies = (f) => readFileSync(join(out, f), "utf8"), html = lies("index.html");
    assert.equal(lies("404.html"), html);
    assert.deepEqual(JSON.parse(lies("version.json")), { build: r.id }); assert.match(r.id, B.BUILD_RE);
    const skript = /<script>([\s\S]*?)<\/script>/.exec(html)[1];
    assert.ok(html.includes("script-src 'sha256-" + createHash("sha256").update(skript).digest("base64") + "'"), "die Sicherheitsregel erlaubt genau dieses Skript");
    assert.equal(lies("boot.js").trim(), skript); assert.equal(lies("app.js").trim(), skript);
    assert.match(html, /<a id="neu" href="https:\/\/unterricks\.de\/">Weiter zu unterricks\.de<\/a>/);
    assert.match(html, /<noscript><p>Ohne JavaScript fehlt der Teil der Adresse hinter dem #\./);
    assert.match(html, /<meta name="referrer" content="no-referrer">/);
    // das Skript selbst ausführen – mit Link, ohne Link (boot.js in einer alten index.html)
    for (const link of [{ href: "" }, null]) for (const [pfad, abfrage, hash] of [["/", "", "#/eltern/erfundenes-Beispiel"], ["/irgendein/pfad", "?x=1", "#/lehrkraft"], ["//fremd.example", "", ""]]) {
      const ziele = [];
      vm.runInNewContext(skript, { location: { pathname: pfad, search: abfrage, hash, replace: (z) => ziele.push(z) }, document: { getElementById: (id) => (id === "neu" ? link : null) } });
      assert.deepEqual(ziele, ["https://unterricks.de" + pfad + abfrage + hash]);
      if (link) assert.equal(link.href, ziele[0]);
    }
  } finally { rmSync(out, { recursive: true, force: true }); }
});
