// Drucker-Dienst (Paket 1.H4 A): Abschottung, Reihenfolge, Zeitgrenze, Fehlerformen – mit echtem Chromium.
// In der CI und in Cloud-Sitzungen ist Chromium vorhanden und der Test Pflicht (fehlt es dort, schlägt er fehl); sonst wird er mit Meldung ausgelassen.
// Der Dienst läuft als eigener Prozess; als root (Cloud-Sitzung) unter einem unprivilegierten Benutzer, weil Chromium nur mit Sandbox druckt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdtempSync, writeFileSync, chmodSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { pruefeAuftrag, GRENZEN } from "../../server/druck/dienst.mjs";
import { pdfRequest, renderPdf, RenderError } from "../../worker/render.js";
import { fakeCtx } from "./fake-d1.mjs";

const DIENST = fileURLToPath(new URL("../../server/druck/dienst.mjs", import.meta.url));
const PFLICHT = !!(process.env.CI || process.env.GITHUB_ACTIONS || process.env.CCR_AGENT_PROXY_ENABLED || process.env.CLAUDE_CODE_SESSION_ID);
const pc = await import("playwright-core");
let chromiumPfad = process.env.DRUCK_CHROMIUM || "";
if (!chromiumPfad) { try { const p = pc.chromium.executablePath(); if (existsSync(p)) chromiumPfad = p; } catch {} }
if (!chromiumPfad && existsSync("/opt/pw-browsers/chromium")) chromiumPfad = "/opt/pw-browsers/chromium";
const skip = !chromiumPfad && !PFLICHT ? "Chromium fehlt (nur außerhalb von CI und Cloud-Sitzungen erlaubt)" : false;
const istRoot = typeof process.getuid === "function" && process.getuid() === 0;
const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
const pdfText = async (bytes) => {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes).slice(), isEvalSupported: false, verbosity: 0 }).promise;
  let t = "";
  for (let i = 1; i <= doc.numPages; i++) t += (await (await doc.getPage(i)).getTextContent()).items.map((x) => x.str).join(" ") + "\n";
  return { pages: doc.numPages, text: t };
};

async function starteDienst(extra = []) {
  const ordner = mkdtempSync(join(tmpdir(), "druck-test-"));
  if (istRoot) chmodSync(ordner, 0o777);
  const kind = spawn(process.execPath, [DIENST, "--port", String(await freierPort()), "--ordner", join(ordner, "druck"), ...(chromiumPfad ? ["--chromium", chromiumPfad] : []), ...extra],
    { stdio: ["ignore", "pipe", "pipe"], ...(istRoot ? { uid: 65534, gid: 65534 } : {}), env: { PATH: process.env.PATH, HOME: process.env.HOME || ordner, ...(process.env.PLAYWRIGHT_BROWSERS_PATH ? { PLAYWRIGHT_BROWSERS_PATH: process.env.PLAYWRIGHT_BROWSERS_PATH } : {}) } });   // HOME: Playwright sucht den Browser unter ~/.cache/ms-playwright (Chromium bekommt sein eigenes HOME vom Dienst)
  // der Port steht in der Ausgabe
  let aus = "", fehler = "";
  kind.stderr.on("data", (d) => { fehler += d; });
  const port = await new Promise((ok, nein) => {
    kind.stdout.on("data", (d) => { aus += d; const m = /127\.0\.0\.1:(\d+)/.exec(aus); if (m) ok(Number(m[1])); });
    kind.once("exit", (c) => nein(new Error("Dienst endete mit " + c + ": " + fehler)));
    setTimeout(() => nein(new Error("Dienst startet nicht: " + fehler)), 15000).unref();
  });
  return { port, url: "http://127.0.0.1:" + port + "/", kind, ordner, async stop() { kind.kill("SIGTERM"); await new Promise((ok) => { kind.once("exit", ok); setTimeout(ok, 5000).unref(); }); rmSync(ordner, { recursive: true, force: true }); } };
}
function freierPort() { return new Promise((ok) => { const s = createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => ok(p)); }); }); }
const post = (d, body) => fetch(d.url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

test("Drucker-Dienst: Auftrag prüfen – unbrauchbar → 400, setJavaScriptEnabled wird ignoriert", () => {
  assert.throws(() => pruefeAuftrag(null, GRENZEN), (e) => e.status === 400);
  assert.throws(() => pruefeAuftrag({ html: "  " }, GRENZEN), (e) => e.status === 400);
  assert.throws(() => pruefeAuftrag({ html: "x", rejectRequestPattern: ["("] }, GRENZEN), (e) => e.status === 400);
  const a = pruefeAuftrag({ ...pdfRequest("<p>x</p>"), setJavaScriptEnabled: true }, GRENZEN);
  assert.ok(!("setJavaScriptEnabled" in a) && a.aufbauMs === 30000 && a.pdfMs === 60000 && a.pdf.format === "a4");
  assert.equal(pruefeAuftrag({ html: "x", gotoOptions: { timeout: 999999 } }, GRENZEN).aufbauMs, 30000, "nie länger als die Grenze");
});

test("Drucker-Dienst: druckt ohne JavaScript und ohne Netz (Gesundheit, Köder-Datei, Lausch-Server)", { skip, timeout: 120000 }, async () => {
  const lausch = createServer((s) => { verbindungen++; s.destroy(); });
  let verbindungen = 0;
  await new Promise((ok) => lausch.listen(0, "127.0.0.1", ok));
  const kdir = mkdtempSync(join(tmpdir(), "koeder-")), lport = lausch.address().port, koeder = join(kdir, "geheim.txt");
  chmodSync(kdir, 0o755); writeFileSync(koeder, "KOEDER-INHALT"); chmodSync(koeder, 0o644);   // für den Dienst lesbar: nur die Sperre hält ihn ab
  const d = await starteDienst();
  try {
    const h = await (await fetch(d.url + "health")).json();
    assert.equal(h.ok, true); assert.equal(h.sandbox, true);
    const html = '<!doctype html><html><head><meta charset="utf-8"><link rel="preconnect" href="http://127.0.0.1:' + lport + '"><link rel="dns-prefetch" href="http://127.0.0.1:' + lport + '"><link rel="prefetch" href="http://127.0.0.1:' + lport + '/p"><link rel="stylesheet" href="http://127.0.0.1:' + lport + '/a.css"><style>@import url(http://127.0.0.1:' + lport + '/b.css);' +
      'p{background:url(http://127.0.0.1:' + lport + '/c.png)}</style></head><body><p id="t">ALT</p><img src="file://' + koeder + '"><img src="https://example.org/x.png">' +
      '<script>document.getElementById("t").textContent="NEU";fetch("http://127.0.0.1:' + lport + '/js")</script></body></html>';
    for (const feld of [{}, { setJavaScriptEnabled: true }, { setJavaScriptEnabled: false }]) {
      const body = { ...pdfRequest(html), ...feld };
      if (!("setJavaScriptEnabled" in feld)) delete body.setJavaScriptEnabled;
      const r = await post(d, body);
      assert.equal(r.status, 200, await r.clone().text().catch(() => ""));
      assert.ok(Number(r.headers.get("x-browser-ms-used")) > 0);
      const bytes = Buffer.from(await r.arrayBuffer());
      assert.equal(bytes.subarray(0, 5).toString(), "%PDF-");
      const { text } = await pdfText(bytes);
      assert.ok(!text.includes("KOEDER-INHALT"), "Köder-Datei bleibt ungelesen");
      assert.ok(text.includes("ALT") && !text.includes("NEU"), "JavaScript bleibt aus: " + JSON.stringify(feld));
      const weg = JSON.parse(decodeURIComponent(r.headers.get("x-druck-abgewiesen") || "[]"));
      // file:// aus einer Seite ohne Herkunft sperrt Chromium schon selbst; was bis zu uns kommt, wird abgewiesen
      assert.ok(weg.some((u) => u.startsWith("https://example.org/")) && weg.some((u) => u.includes("/a.css")), "abgewiesen: " + weg.join(" "));
    }
    // Einzelfälle, die Chromium unterschiedlich behandelt (ein blockierter Rahmen oder eine blockierte Weiterleitung darf den Druck scheitern lassen – nie eine Verbindung öffnen
    // oder die Köder-Datei lesen)
    for (const teil of ['<iframe src="file://' + koeder + '"></iframe>', '<object data="file://' + koeder + '"></object>', '<embed src="file://' + koeder + '">', '<iframe src="http://127.0.0.1:' + lport + '/frame"></iframe>',
      '<link rel="stylesheet" href="file://' + koeder + '">', '<meta http-equiv="refresh" content="0;url=http://127.0.0.1:' + lport + '/r">']) {
      const r = await post(d, { html: "<!doctype html><html><head><meta charset=utf-8></head><body><p>EINZELFALL</p>" + teil + "</body></html>" });
      if (r.status === 200) assert.ok(!(await pdfText(Buffer.from(await r.arrayBuffer()))).text.includes("KOEDER-INHALT"), teil);
      else assert.ok(r.status < 600); await r.arrayBuffer().catch(() => {});
    }
    // auch ein Auftrag OHNE rejectRequestPattern ist abgeschottet
    const r2 = await post(d, { html, gotoOptions: { waitUntil: "load" }, pdfOptions: {} });
    assert.equal(r2.status, 200);
    await new Promise((ok) => setTimeout(ok, 300));
    assert.equal(verbindungen, 0, "keine einzige Verbindung nach außen");
  } finally { await d.stop(); lausch.close(); rmSync(join(koeder, ".."), { recursive: true, force: true }); }
});

test("Drucker-Dienst: ein Auftrag zur Zeit, ein Wartender, der dritte bekommt 429 mit retry-after; renderPdf macht daraus render_busy", { skip, timeout: 120000 }, async () => {
  const d = await starteDienst();
  try {
    const rs = await Promise.all([1, 2, 3].map(() => post(d, pdfRequest("<p>x</p>"))));
    const st = rs.map((r) => r.status).sort();
    assert.deepEqual(st, [200, 200, 429]);
    const busy = rs.find((r) => r.status === 429);
    assert.ok(Number(busy.headers.get("retry-after")) > 0);
    // renderPdf: 429 des Druckers → render_busy
    const c = { db: fakeCtx().db, env: { RENDER_MOCK_URL: d.url, RENDER_GAP_MS: "0" } };
    const lauf = [1, 2, 3].map(() => renderPdf(c, "<p>y</p>", { waitMs: 200 }).then((x) => x.pages, (e) => e));
    const erg = await Promise.all(lauf);
    assert.ok(erg.some((x) => x === 1), "mindestens einer druckt");
    assert.ok(erg.every((x) => x === 1 || (x instanceof RenderError && x.code === "render_busy")));
    // belegt: ein Auftrag läuft, einer wartet – der nächste Auftrag über renderPdf bekommt 429 und daraus render_busy
    const lang = pdfRequest("<p>x</p>");
    const besetzt = [post(d, lang), post(d, lang)];
    await new Promise((ok) => setTimeout(ok, 150));
    await assert.rejects(renderPdf(c, "<p>z</p>", { waitMs: 100 }), (e) => e instanceof RenderError && e.code === "render_busy" && e.status === 429);
    await Promise.all(besetzt);
  } finally { await d.stop(); }
});

test("Drucker-Dienst: Zeitgrenze beim Seitenaufbau → 422 (Ablehnung wie bei Browser Run), der nächste Auftrag gelingt (neuer Chromium); unbrauchbarer Auftrag → 400", { skip, timeout: 120000 }, async () => {
  const d = await starteDienst();
  try {
    const knapp = pdfRequest("<p>x</p>"); knapp.gotoOptions = { waitUntil: "load", timeout: 1 };
    const r = await post(d, knapp);
    assert.equal(r.status, 422, await r.text());
    const ok = await post(d, pdfRequest("<p>danach</p>"));
    assert.equal(ok.status, 200);
    assert.equal((await pdfText(Buffer.from(await ok.arrayBuffer()))).text.includes("danach"), true);
    assert.equal((await post(d, { nichts: 1 })).status, 400);
    assert.equal((await fetch(d.url, { method: "POST", body: "kein json" })).status, 400);
    assert.equal((await fetch(d.url)).status, 405);
  } finally { await d.stop(); }
});

test("Drucker-Dienst: Gesamtgrenze überschritten → 504; nach jedem Auftrag bleibt kein Wegwerf-Ordner zurück; zwei Instanzen sehen sich nicht", { skip, timeout: 120000 }, async () => {
  const a = await starteDienst(["--gesamt-ms", "1"]), b = await starteDienst();
  try {
    assert.equal((await post(a, pdfRequest("<p>x</p>"))).status, 504);
    assert.equal((await post(b, pdfRequest("<p>x</p>"))).status, 200);
    assert.notEqual(a.port, b.port);
    const { readdirSync } = await import("node:fs");
    await new Promise((ok) => setTimeout(ok, 500));
    assert.deepEqual(readdirSync(join(a.ordner, "druck")), [], "Ordner A leer");
    assert.deepEqual(readdirSync(join(b.ordner, "druck")), [], "Ordner B leer");
  } finally { await a.stop(); await b.stop(); }
});

test("Drucker-Dienst: ohne Sandbox wird nie gedruckt – klarer Fehler 503 (als root unmöglich)", { skip: skip || (istRoot ? false : "nur als root prüfbar"), timeout: 60000 }, async () => {
  // direkt in diesem Prozess (root): Chromium verweigert die Sandbox
  const { starteDrucker } = await import("../../server/druck/dienst.mjs");
  const ordner = mkdtempSync(join(tmpdir(), "druck-root-"));
  const d = await starteDrucker({ port: 0, ordner, chromium: chromiumPfad });
  try {
    const r = await fetch("http://127.0.0.1:" + d.port + "/", { method: "POST", body: JSON.stringify(pdfRequest("<p>x</p>")) });
    assert.equal(r.status, 503); assert.match(await r.text(), /Sandbox/);
    const h = await fetch("http://127.0.0.1:" + d.port + "/health");
    assert.equal(h.status, 503); assert.equal((await h.json()).sandbox, false);
  } finally { await d.beenden(2000); rmSync(ordner, { recursive: true, force: true }); }
});
