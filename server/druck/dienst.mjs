#!/usr/bin/env node
// dienst.mjs – Drucker-Dienst (Paket 1.H4 A; ZIELBILD 3.2): nimmt den Auftrag an, den worker/render.js (pdfRequest) an Browser Run schickt, und druckt
// ihn mit Chromium ohne Oberfläche (playwright-core) als PDF. Lauscht nur auf 127.0.0.1. Antworten, wie renderPdf sie erwartet:
//   200 + PDF-Bytes (Kopf x-browser-ms-used) · 429 + retry-after („besetzt“) · 4xx (unbrauchbarer Auftrag) · 5xx (Absturz, Zeitgrenze, Chromium startet nicht).
// Abschottung (unabhängig vom Auftrag):
//   - JavaScript ist IMMER aus (das Feld setJavaScriptEnabled des Auftrags wird ignoriert, fehlt es oder steht es auf true, ändert das nichts);
//   - Erlaubnisliste: nur data:, about:, blob: dürfen angefragt werden, alles andere (http, https, ws, wss, ftp, file, …) weist page.route ab; Namen löst Chromium nicht auf, DNS-Prefetch aus;
//   - je Auftrag ein eigener Chromium-Prozess, gesteuert über eine Leitung (--remote-debugging-pipe, kein Port), mit eigenem Wegwerf-Ordner;
//   - Chromium-Sandbox immer an (kein --no-sandbox): startet Chromium nicht mit Sandbox, antwortet der Dienst mit 503 – es wird nie ohne gedruckt.
// Je Instanz ein Drucker: Port und Wegwerf-Ordner sind Parameter (--port, --ordner); zwei Dienste nebeneinander sehen sich nicht.
// Ein Auftrag zur Zeit; höchstens einer wartet (bis wartenMs), jeder weitere bekommt sofort 429. Zeitgrenzen: Seitenaufbau 30 s, PDF 60 s (aus dem Auftrag,
// nie länger; Überschreitung = 422 wie bei Browser Run), insgesamt gesamtMs; danach endet Chromium und der Auftrag mit 504.
// Aufruf: node server/druck/dienst.mjs --port 8791 --ordner <Wegwerf-Ordner> [--chromium <Pfad>]   (npm run druck -- …)
import http from "node:http";
import { mkdirSync, mkdtempSync, rmSync, existsSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

export const BODY_MAX = 24 * 1024 * 1024;
export const GRENZEN = { aufbauMs: 30000, pdfMs: 60000, startMs: 20000, gesamtMs: 125000, wartenMs: 20000 };
const URL_ERLAUBT = /^(data|about|blob):/i;   // Erlaubnisliste: alles andere (http, https, ws, wss, ftp, file, …) wird abgewiesen
const CHROMIUM_ARGS = ["--disable-gpu", "--disable-dev-shm-usage", "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--disable-background-networking",
  "--disable-sync", "--disable-component-update", "--disable-domain-reliability", "--disable-breakpad", "--mute-audio", "--hide-scrollbars",
  "--dns-prefetch-disable", "--host-resolver-rules=MAP * ~NOTFOUND",   // Chromium löst keine Namen auf (die Netzsperre des Systems kommt zusätzlich, 1.H6)
  "--disable-features=Translate,MediaRouter,OptimizationHints,InterestFeedContentSuggestions"];

class Abbruch extends Error { constructor(status, text, kopf = {}) { super(text); this.status = status; this.kopf = kopf; } }

/** Pfad zu Chromium: Parameter → DRUCK_CHROMIUM → das von playwright-core erwartete → das vorinstallierte (Cloud-Sitzungen) */
export async function chromiumPfad(pc, vorgabe = "") {
  if (vorgabe) return vorgabe;
  if (process.env.DRUCK_CHROMIUM) return process.env.DRUCK_CHROMIUM;
  try { const p = pc.chromium.executablePath(); if (p && existsSync(p)) return p; } catch {}
  return existsSync("/opt/pw-browsers/chromium") ? "/opt/pw-browsers/chromium" : "";
}

const zahl = (v, min, max, vor) => (Number.isFinite(Number(v)) && v !== null && v !== "" ? Math.min(max, Math.max(min, Number(v))) : vor);

/* Auftrag prüfen und auf erlaubte Felder beschränken (unbekannte, auch setJavaScriptEnabled, werden ignoriert) */
export function pruefeAuftrag(body, g) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new Abbruch(400, "Der Auftrag ist kein JSON-Objekt.");
  if (typeof body.html !== "string" || !body.html.trim()) throw new Abbruch(400, "Der Auftrag enthält kein HTML.");
  if (body.rejectRequestPattern !== undefined) {
    if (!Array.isArray(body.rejectRequestPattern) || body.rejectRequestPattern.length > 50) throw new Abbruch(400, "rejectRequestPattern ist unbrauchbar.");
    for (const p of body.rejectRequestPattern) {
      if (typeof p !== "string" || p.length > 300) throw new Abbruch(400, "rejectRequestPattern ist unbrauchbar.");
      try { new RegExp(p); } catch { throw new Abbruch(400, "rejectRequestPattern enthält einen ungültigen Ausdruck."); }
    }
  }
  const gt = body.gotoOptions && typeof body.gotoOptions === "object" ? body.gotoOptions : {}, po = body.pdfOptions && typeof body.pdfOptions === "object" ? body.pdfOptions : {};
  const waitUntil = ["load", "domcontentloaded", "networkidle", "commit"].includes(gt.waitUntil) ? gt.waitUntil : "load";
  const format = ["a4", "a3", "a5", "letter", "legal"].includes(String(po.format || "a4").toLowerCase()) ? String(po.format || "a4").toLowerCase() : "a4";
  return { html: body.html, waitUntil, aufbauMs: zahl(gt.timeout, 1, g.aufbauMs, g.aufbauMs),
    pdf: { format, printBackground: po.printBackground !== false, preferCSSPageSize: po.preferCSSPageSize !== false, landscape: po.landscape === true }, pdfMs: zahl(po.timeout, 1, g.pdfMs, g.pdfMs) };
}

async function drucke(pc, pfad, ordner, a, g, abgewiesen) {
  const dir = mkdtempSync(join(ordner, "auftrag-"));
  let browser = null;
  const frist = (ms, was) => new Promise((_, nein) => { const t = setTimeout(() => nein(new Abbruch(504, "Zeitgrenze überschritten (" + was + ").")), ms); t.unref(); a.aufraeumen.push(() => clearTimeout(t)); });
  try {
    try {
      browser = await pc.chromium.launch({ executablePath: pfad || undefined, chromiumSandbox: true, headless: true, args: CHROMIUM_ARGS, timeout: g.startMs,
        env: { PATH: process.env.PATH || "", HOME: dir, TMPDIR: dir, XDG_CONFIG_HOME: dir, XDG_CACHE_HOME: dir, LANG: "C.UTF-8", FONTCONFIG_PATH: process.env.FONTCONFIG_PATH || "" } });
    } catch (e) {
      const m = String((e && e.message) || e);
      throw new Abbruch(503, /sandbox/i.test(m) ? "Chromium startet nicht mit Sandbox – gedruckt wird nie ohne (Drucker-Dienst nicht einsatzbereit)." : "Chromium startet nicht: " + m.split("\n")[0].slice(0, 200));
    }
    const arbeit = (async () => {
      const ctx = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: "block", acceptDownloads: false, bypassCSP: false, offline: false });
      await ctx.route("**/*", (route) => {
        const u = route.request().url();
        // rejectRequestPattern des Auftrags wird nur der Form nach geprüft, nicht ausgeführt (die Erlaubnisliste gilt ohnehin)
        if (!URL_ERLAUBT.test(u)) { if (abgewiesen.length < 20) abgewiesen.push(u.slice(0, 200)); return route.abort("blockedbyclient"); }
        return route.continue();
      });
      const page = await ctx.newPage();
      await page.setContent(a.html, { waitUntil: a.waitUntil, timeout: a.aufbauMs });
      return Buffer.from(await page.pdf({ ...a.pdf, timeout: a.pdfMs }));
    })();
    arbeit.catch(() => {});
    return await Promise.race([arbeit, frist(g.gesamtMs, "gesamt")]);
  } catch (e) {
    if (e instanceof Abbruch) throw e;
    const m = String((e && e.message) || e);
    // Zeitgrenze beim Seitenaufbau oder bei der PDF = Ablehnung des Materials (422, wie Browser Run: „Navigation timeout“): ein neuer Versuch ändert nichts,
    // renderPdf/renderDesign merken es (render_error) und der Nachdruck hängt nicht daran fest. Gesamtgrenze und Abstürze bleiben 5xx.
    throw new Abbruch(/Timeout|timed out/i.test(m) ? 422 : 500, (/Timeout|timed out/i.test(m) ? "Zeitgrenze überschritten: " : "Druckfehler: ") + m.split("\n")[0].slice(0, 200));
  } finally {
    for (const f of a.aufraeumen) { try { f(); } catch {} }
    if (browser) { await Promise.race([browser.close().catch(() => {}), new Promise((ok) => setTimeout(ok, 5000).unref())]); }
    try { rmSync(dir, { recursive: true, force: true }); } catch {}
  }
}

/**
 * starte({port, ordner, chromium, grenzen}) → {server, port, beenden()}. port 0 = freier Port (Tests).
 */
export async function starteDrucker({ port, fd, ordner, chromium = "", grenzen = {}, log = console.error } = {}) {
  if (!ordner) throw new Error("Der Drucker-Dienst braucht einen Wegwerf-Ordner (--ordner).");
  const g = { ...GRENZEN, ...grenzen };
  ordner = resolve(ordner);
  mkdirSync(ordner, { recursive: true, mode: 0o700 });
  // Reste eines früheren Laufs (Absturz) wegräumen – nur eigene „auftrag-…“-Ordner
  for (const f of readdirSync(ordner)) if (/^auftrag-/.test(f)) { try { rmSync(join(ordner, f), { recursive: true, force: true }); } catch {} }
  const pc = await import("playwright-core");
  const pfad = await chromiumPfad(pc, chromium);
  let laeuft = false, wartet = null, aus = false;   // wartet: {start(), ab()} – höchstens ein Wartender
  let gesund = null;

  async function pruefeChromium() {
    if (gesund && Date.now() - gesund.t < 60e3) return gesund;
    let r;
    try {
      const dir = mkdtempSync(join(ordner, "auftrag-"));
      try {
        const b = await pc.chromium.launch({ executablePath: pfad || undefined, chromiumSandbox: true, args: CHROMIUM_ARGS, timeout: g.startMs, env: { PATH: process.env.PATH || "", HOME: dir, TMPDIR: dir } });
        r = { ok: true, version: b.version(), t: Date.now() }; await b.close();
      } finally { try { rmSync(dir, { recursive: true, force: true }); } catch {} }
    } catch (e) { r = { ok: false, fehler: /sandbox/i.test(String(e && e.message)) ? "Chromium startet nicht mit Sandbox." : "Chromium startet nicht.", t: Date.now() }; }
    return (gesund = r);
  }
  const zeitfenster = (ms) => new Promise((ok) => { const t = setTimeout(ok, ms); t.unref(); });
  /* Platz belegen: sofort, oder (als einziger Wartender) bis der laufende Auftrag endet; sonst null */
  async function platz() {
    if (aus) return null;
    if (!laeuft) { laeuft = true; return true; }
    if (wartet) return null;
    const w = {}; wartet = w;
    const ok = await new Promise((fertig) => { w.weiter = () => fertig(true); w.ab = () => fertig(false); const t = setTimeout(() => { if (wartet === w) wartet = null; fertig(false); }, g.wartenMs); t.unref(); w.t = t; });
    return ok ? true : null;
  }
  function freigeben() {
    const w = wartet;
    if (w) { wartet = null; clearTimeout(w.t); w.weiter(); } else laeuft = false;   // laeuft bleibt true: der Wartende übernimmt
  }

  const server = http.createServer(async (req, res) => {
    const senden = (status, body, kopf = {}) => { if (!res.headersSent) res.writeHead(status, { "cache-control": "no-store", "content-type": typeof body === "string" ? "text/plain; charset=utf-8" : "application/pdf", ...kopf }); res.end(body); };
    try {
      const pfadTeil = (req.url || "/").split("?")[0];
      if (req.method === "GET" && pfadTeil === "/health") {
        const s = await pruefeChromium();
        return senden(s.ok ? 200 : 503, JSON.stringify({ ok: s.ok, sandbox: s.ok, version: s.version || null, fehler: s.fehler || null }), { "content-type": "application/json" });
      }
      if (req.method !== "POST") return senden(405, "Nur POST.", { allow: "POST" });
      // Körper lesen (begrenzt)
      const teile = []; let n = 0;
      for await (const t of req) { n += t.length; if (n > BODY_MAX) { req.destroy(); return senden(413, "Der Auftrag ist zu groß."); } teile.push(t); }
      let a;
      try { a = pruefeAuftrag(JSON.parse(Buffer.concat(teile).toString("utf8")), g); }
      catch (e) { return e instanceof Abbruch ? senden(e.status, e.message) : senden(400, "Der Auftrag ist kein gültiges JSON."); }
      a.aufraeumen = [];
      const platzOk = await platz();
      if (!platzOk) return senden(429, "Der Drucker ist besetzt.", { "retry-after": "10" });
      const t0 = Date.now(), abgewiesen = [];
      try {
        const pdf = await drucke(pc, pfad, ordner, a, g, abgewiesen);
        senden(200, pdf, { "x-browser-ms-used": String(Date.now() - t0), ...(abgewiesen.length ? { "x-druck-abgewiesen": encodeURIComponent(JSON.stringify(abgewiesen)) } : {}) });
      } finally { freigeben(); }
    } catch (e) {
      if (e instanceof Abbruch) return senden(e.status, e.message, e.kopf);
      log("Drucker-Dienst:", e && e.message ? e.message : String(e));
      senden(500, "Der Drucker-Dienst ist abgestürzt.");
    }
  });
  server.requestTimeout = 60000; server.headersTimeout = 30000; server.keepAliveTimeout = 5000;
  // fd: von systemd übergebener Socket (Socket-Aktivierung; der Dienst selbst läuft dann ohne Netz, Paket 1.H6)
  await new Promise((ok, nein) => { server.once("error", nein); if (Number.isInteger(fd)) server.listen({ fd }, ok); else server.listen(port || 0, "127.0.0.1", ok); });
  return {
    server, port: server.address()?.port, chromium: pfad,
    async beenden(ms = 10e3) {
      aus = true;
      if (wartet) { const w = wartet; wartet = null; clearTimeout(w.t); w.ab(); }
      server.closeIdleConnections?.();
      await Promise.race([new Promise((ok) => server.close(ok)), zeitfenster(ms)]);
      server.closeAllConnections?.();
      for (let i = 0; i < ms / 100 && laeuft; i++) await zeitfenster(100);
    },
  };
}

function argumente(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === "--port") o.port = Number(argv[++i]);
    else if (k === "--ordner") o.ordner = argv[++i];
    else if (k === "--chromium") o.chromium = argv[++i];
    else if (k === "--systemd-socket") o.fd = 3;   // LISTEN_FDS=1: der erste übergebene Socket
    else if (k === "--gesamt-ms") o.grenzen = { ...(o.grenzen || {}), gesamtMs: Number(argv[++i]) };   // nur für Tests
    else throw new Error("Unbekannte Angabe: " + k);
  }
  return o;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.umask(0o077);
  let d;
  // Playwright legt Profil und Zwischendateien unter os.tmpdir() an: in den Wegwerf-Ordner (nach dem Lesen der Angaben)
  try {
    const o = argumente(process.argv.slice(2));
    if (o.fd === 3 && (process.env.LISTEN_FDS !== "1" || Number(process.env.LISTEN_PID) !== process.pid)) throw new Error("--systemd-socket ohne übergebenen Socket (LISTEN_FDS)");
    if ((o.fd !== 3 && (!Number.isInteger(o.port) || o.port < 1 || o.port > 65535)) || !o.ordner) throw new Error("Aufruf: node server/druck/dienst.mjs (--port <Port> | --systemd-socket) --ordner <Wegwerf-Ordner> [--chromium <Pfad>]");
    mkdirSync(o.ordner, { recursive: true, mode: 0o700 }); process.env.TMPDIR = resolve(o.ordner);
    d = await starteDrucker(o);
  } catch (e) { console.error("Drucker-Dienst startet nicht: " + (e && e.message ? e.message : String(e))); process.exit(2); }
  console.log(d.port ? "Drucker-Dienst läuft: http://127.0.0.1:" + d.port : "Drucker-Dienst läuft (Socket von systemd).");
  let ende = false;
  const beenden = async (s) => { if (ende) return; ende = true; console.log("Drucker-Dienst beendet sich (" + s + ") …"); await d.beenden(10e3); process.exit(0); };
  process.on("SIGTERM", () => beenden("SIGTERM")); process.on("SIGINT", () => beenden("SIGINT"));
}
