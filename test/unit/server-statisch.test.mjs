// Statische Auslieferung der Node-Laufzeit (Paket 1.H2): env.ASSETS aus einem echten Build (scripts/build.mjs) hinter dem echten Worker –
// SPA-Rückfall, Zwischenspeichern je Stand, _headers wie Cloudflare, ETag/Last-Modified, /api und /mcp nie als Datei, öffentliche Adresse in index.html.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, symlinkSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { register } from "node:module";
import { buildSite } from "../../scripts/build.mjs";
import { erzeugeAssets, leseKopfRegeln, wendeKopfRegelnAn, PUBLIC_URL_RE, PUBLIC_URL_META, IMMER, STANDARD_CACHE } from "../../server/laufzeit/statisch.mjs";
import * as shared from "../../public/shared.js";
import { fakeD1, fakeR2, fakeCtx } from "./fake-d1.mjs";

register(new URL("../../server/laufzeit/haken.mjs", import.meta.url));
const worker = (await import("../../worker/index.js")).default;

const tmp = mkdtempSync(join(tmpdir(), "statisch-"));
const out = join(tmp, "dist");
const built = await buildSite({ out });
// zum Prüfen von „nie eine Datei“: Dateien, die es geben könnte, aber nie ausgeliefert werden dürfen
mkdirSync(join(out, "api"), { recursive: true }); writeFileSync(join(out, "api", "geheim.txt"), "API-DATEI");
mkdirSync(join(out, "mcp"), { recursive: true }); writeFileSync(join(out, "mcp", "x.txt"), "MCP-DATEI");
writeFileSync(join(out, ".versteckt"), "VERSTECKT");
writeFileSync(join(tmp, "draussen.txt"), "DRAUSSEN");
try { symlinkSync(join(tmp, "draussen.txt"), join(out, "verweis.txt")); } catch {}
mkdirSync(join(tmp, "aussen")); writeFileSync(join(tmp, "aussen", "x.txt"), "AUSSEN");
try { symlinkSync(join(tmp, "aussen"), join(out, "verweisdir")); } catch {}
const INDEX = readFileSync(join(out, "index.html"), "utf8");
const assets = erzeugeAssets(out);
const env = { SETTINGS_SECRET: "statisch-geheimnis-1234567890", DB: fakeD1(), FILES: fakeR2(), ASSETS: assets };
const hol = (path, init = {}) => worker.fetch(new Request("http://localhost:8787" + path, init), env, fakeCtx());
const isIndex = async (r) => (await r.text()) === INDEX;

test.after(() => rmSync(tmp, { recursive: true, force: true }));

test("/ → index.html mit den Sicherheits-Kopfzeilen samt CSP wie heute (der Worker setzt sie, _headers dazu)", async () => {
  const r = await hol("/");
  assert.equal(r.status, 200);
  assert.match(r.headers.get("content-type"), /^text\/html/);
  const csp = r.headers.get("content-security-policy");
  assert.ok(csp && csp.includes("default-src 'self'") && csp.includes("frame-ancestors 'none'") && csp.includes("object-src 'none'"), "CSP: " + csp);
  assert.equal(r.headers.get("x-frame-options"), "DENY");
  assert.equal(r.headers.get("x-content-type-options"), "nosniff");
  assert.equal(r.headers.get("referrer-policy"), "no-referrer");
  assert.equal(r.headers.get("cache-control"), "no-cache", "Regel „/“ aus _headers");
  assert.ok(r.headers.get("etag") && r.headers.get("last-modified"));
  assert.ok(await isIndex(r));
});

test("SPA-Rückfall: unbekannte Pfade und /v/<alter Stand>/… → index.html mit 200; /index.html direkt", async () => {
  for (const p of ["/irgendwas", "/v/000000000000/x.js", "/lk/sitzung/abc", "/%2e%2e/package.json", "/..%2f..%2fetc%2fpasswd", "/_headers", "/.versteckt", "/verweis.txt", "/verweisdir/x.txt", "/v/" + built.id + "/"]) {
    const r = await hol(p);
    assert.equal(r.status, 200, p);
    assert.match(r.headers.get("content-type"), /^text\/html/, p);
    assert.ok(await isIndex(r), p + " liefert index.html");
  }
  const i = await hol("/index.html");
  assert.equal(i.status, 200); assert.ok(await isIndex(i));
});

test("Zwischenspeichern: /version.json nie, /v/<Stand>/… dauerhaft, sonst neu prüfen; Inhalt und Typ stimmen", async () => {
  const v = await hol("/version.json");
  assert.equal(v.status, 200);
  assert.equal(v.headers.get("cache-control"), "no-store");
  assert.equal(JSON.parse(await v.text()).build, built.id);
  const mods = readdirSync(join(out, "v", built.id)).filter((f) => f.endsWith(".js"));
  assert.ok(mods.length > 10);
  const m = await hol("/v/" + built.id + "/" + mods[0]);
  assert.equal(m.status, 200);
  assert.equal(m.headers.get("cache-control"), IMMER);
  assert.match(m.headers.get("content-type"), /^text\/javascript/);
  assert.equal(await m.text(), readFileSync(join(out, "v", built.id, mods[0]), "utf8"));
  assert.match(m.headers.get("content-security-policy") || "", /default-src 'self'/, "Regel /* aus _headers gilt auch für Skripte");
  const boot = await hol("/boot.js");
  assert.equal(boot.headers.get("cache-control"), "no-cache");
  const font = readdirSync(join(out, "fonts"))[0];
  const f = await hol("/fonts/" + font);
  assert.equal(f.status, 200);
  assert.equal(f.headers.get("cache-control"), STANDARD_CACHE);
  assert.equal(Buffer.from(await f.arrayBuffer()).length, readFileSync(join(out, "fonts", font)).length);
});

test("ETag, Last-Modified, 304 und HEAD", async () => {
  const a = await hol("/boot.js");
  const etag = a.headers.get("etag"), lm = a.headers.get("last-modified");
  assert.match(etag, /^"[a-f0-9]{32}"$/);
  await a.text();
  const b = await hol("/boot.js", { headers: { "if-none-match": etag } });
  assert.equal(b.status, 304); assert.equal(await b.text(), "");
  const c = await hol("/boot.js", { headers: { "if-modified-since": lm } });
  assert.equal(c.status, 304);
  const d = await hol("/boot.js", { headers: { "if-none-match": '"anders"' } });
  assert.equal(d.status, 200); await d.text();
  const h = await hol("/boot.js", { method: "HEAD" });
  assert.equal(h.status, 200);
  assert.equal(h.headers.get("content-length"), String(readFileSync(join(out, "boot.js")).length));
  assert.equal(await h.text(), "");
});

test("/api/… und /mcp… erreichen nie eine Datei – weder über den Worker noch direkt über env.ASSETS", async () => {
  for (const p of ["/api/geheim.txt", "/api/nichts", "/mcp/x.txt"]) {
    const r = await hol(p);
    const t = await r.text();
    assert.ok(!t.includes("API-DATEI") && !t.includes("MCP-DATEI"), p);
    assert.ok(!t.includes("<!doctype html") || r.status >= 400, p + " nie index.html mit 200");
  }
  for (const p of ["/api", "/api/geheim.txt", "/mcp", "/mcp/x.txt"]) {
    const r = await assets.fetch(new Request("http://localhost" + p));
    assert.equal(r.status, 404, p);
    const t = await r.text();
    assert.ok(!t.includes("API-DATEI") && !t.includes("MCP-DATEI"), p);
  }
  const post = await assets.fetch(new Request("http://localhost/boot.js", { method: "POST", body: "x" }));
  assert.equal(post.status, 405);
});

test("_headers wie Cloudflare: Muster mit * und :name, Werte mehrerer Regeln mit „, “, „! Name“ entfernt", () => {
  const regeln = leseKopfRegeln("# Kommentar\n/*\n  X-A: 1\n  X-Weg: alt\n/v/:stand/*\n  X-A: 2\n  ! X-Weg\nhttps://andere.example/*\n  X-B: nie\n/genau\n  Cache-Control: no-store\n");
  const h = (p) => Object.fromEntries(wendeKopfRegelnAn(regeln, p, new Headers({ "x-weg": "vom Server" })));
  assert.deepEqual(h("/irgendwo"), { "x-a": "1", "x-weg": "alt" });
  assert.deepEqual(h("/v/abc/x.js"), { "x-a": "1, 2" }, "zusammengeführt; „!“ entfernt auch den vorhandenen Wert");
  assert.deepEqual(h("/genau"), { "x-a": "1", "x-weg": "alt", "cache-control": "no-store" });
  assert.deepEqual(h("/genau/mehr"), { "x-a": "1", "x-weg": "alt" }, "ohne * nur genau dieser Pfad");
});

test("Öffentliche Adresse: index.html bekommt genau ein <meta name=unterricks-public-url> hinter charset; dieselbe Prüfregel wie public/shared.js", async () => {
  const mit = erzeugeAssets(out, { publicUrl: "https://unterricks.de" });
  const html = await (await mit.fetch(new Request("http://localhost/"))).text();
  assert.equal(html.split('name="unterricks-public-url"').length, 2);
  assert.ok(html.includes('<meta charset="utf-8">\n  <meta name="unterricks-public-url" content="https://unterricks.de">'));
  assert.equal(html.replace('\n  <meta name="unterricks-public-url" content="https://unterricks.de">', ""), INDEX, "sonst unverändert");
  const spa = await (await mit.fetch(new Request("http://localhost/lk/x"))).text();
  assert.equal(spa, html, "auch im SPA-Rückfall");
  assert.ok(!(await (await assets.fetch(new Request("http://localhost/"))).text()).includes(PUBLIC_URL_META), "ohne Einstellung unverändert");
  assert.throws(() => erzeugeAssets(out, { publicUrl: 'https://x.de"><script>' }), /PUBLIC_URL/);
  assert.throws(() => erzeugeAssets(join(tmp, "gibtsnicht")), /index\.html/);
  // dieselbe Regel und derselbe Name wie im Browser
  assert.equal(PUBLIC_URL_RE.source, shared.PUBLIC_URL_RE.source);
  assert.equal(PUBLIC_URL_META, shared.PUBLIC_URL_META);
  for (const u of ["https://unterricks.de", "https://a.unterricks.de:8443", "https://localhost"]) assert.ok(PUBLIC_URL_RE.test(u), u);
  for (const u of ["http://unterricks.de", "https://unterricks.de/", "https://unterricks.de/pfad", "https://Unterricks.de", "javascript:alert(1)", "https://x.de\"", "https://-x.de"]) assert.ok(!PUBLIC_URL_RE.test(u), u);
});

test("public/shared.js: configuredPublicUrl liest den Wert des Workers bzw. das <meta> des Browsers, Ungültiges zählt nicht", () => {
  const { configuredPublicUrl, PUBLIC_URL_DEFAULT } = shared;
  const meta = (v) => ({ querySelector: (sel) => (sel === 'meta[name="unterricks-public-url"]' && v !== null ? { getAttribute: (n) => (n === "content" ? v : null) } : null) });
  assert.equal(PUBLIC_URL_DEFAULT, "https://unterricks.janrickmer.de");
  assert.equal(shared.PUBLIC_URL, PUBLIC_URL_DEFAULT, "ohne Einstellung wie heute");
  assert.equal(configuredPublicUrl({}), PUBLIC_URL_DEFAULT);
  assert.equal(configuredPublicUrl({ UNTERRICKS_PUBLIC_URL: "https://unterricks.de" }), "https://unterricks.de");
  assert.equal(configuredPublicUrl({ document: meta("https://test.unterricks.de") }), "https://test.unterricks.de");
  assert.equal(configuredPublicUrl({ UNTERRICKS_PUBLIC_URL: "https://a.de", document: meta("https://b.de") }), "https://a.de");
  assert.equal(configuredPublicUrl({ document: meta("javascript:alert(1)") }), PUBLIC_URL_DEFAULT);
  assert.equal(configuredPublicUrl({ document: meta(null) }), PUBLIC_URL_DEFAULT);
  assert.equal(configuredPublicUrl({ get document() { throw new Error("x"); } }), PUBLIC_URL_DEFAULT);
});
