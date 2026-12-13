#!/usr/bin/env node
// last.mjs – kurzer Dauerlauf gegen die Laufzeit und den Drucker-Dienst (Paket 1.H5, `npm run test:last`; nicht Teil der CI).
//
// Ablauf (alles mit erfundenen Daten, die das Skript selbst anlegt):
//   30 Schüler-Verbindungen in einem Raum · 60 Folienwechsel der Lehrkraft · drei Umfragen (alle 30 stimmen ab) ·
//   dabei fünf PDF-Drucke nacheinander (echter Drucker-Dienst).
// Gemessen: höchster Arbeitsspeicher von Laufzeit und Drucker (samt Unterprozessen, Chromium) und die längste Antwortzeit der
// Live-Verbindung (Folienwechsel bis bei allen 30 angekommen · Ping/Pong · Abstimmen).
//
// Läuft ohne Entwicklungs-Abhängigkeiten: nur Node (≥ 22) und die Pakete der Laufzeit (`ws`) – kein Playwright, kein wrangler.
//
// Aufruf:
//   node test/last/last.mjs                         startet Laufzeit und Drucker-Dienst selbst (Wegwerf-Ordner) und räumt danach auf
//   node test/last/last.mjs --adresse http://127.0.0.1:8787 [--pid-laufzeit N] [--pid-drucker N]
//   node test/last/last.mjs --socket /run/unterricks/unterricks.sock [--pid-laufzeit N] [--pid-drucker N]
//     gegen einen laufenden Server: die Prozessnummern (oder --cgroup-laufzeit/--cgroup-drucker = Verzeichnis mit memory.peak) bestimmen,
//     was für den Arbeitsspeicher gemessen wird; ohne sie meldet das Skript „nicht gemessen“.
//     Das Konto legt das Skript neu an (erste Einrichtung der Instanz; mit SETUP_CODE: --setup-code oder LAST_SETUP_CODE). Gibt es schon ein
//     Konto, melden LAST_BENUTZER und LAST_PASSWORT dieses an (Umgebungswerte, nie als Parameter – sie stünden in der Prozessliste).
//     --wegwerf-instanz ist dabei Pflicht: das Skript legt ein Konto, eine Einheit und eine Sitzung an und räumt sie NICHT wieder auf – nur gegen eine Instanz, die
//     danach weggeworfen wird (Auftrag `lasttest`, 1.H6), nie gegen den echten Server mit den Daten der Lehrkraft.
// Weitere Parameter: --schueler 30 --wechsel 60 --umfragen 3 --drucke 5 · --grenze-speicher-mib 1144 · --grenze-antwort-ms 2000 · --json (nur die Zahlen)
// Rückgabe: 0 = durchgelaufen, Grenzen eingehalten · 1 = Lauf fehlgeschlagen oder eine Grenze gerissen · 2 = falscher Aufruf.
import http from "node:http";
import net from "node:net";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, readFileSync, readdirSync, chmodSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes, pbkdf2Sync } from "node:crypto";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const jetzt = () => performance.now();

/* ---------- Parameter ---------- */
function liesArgumente(argv) {
  const o = { schueler: 30, wechsel: 60, umfragen: 3, drucke: 5, grenzeSpeicherMiB: 1144, grenzeAntwortMs: 2000, json: false };
  const wert = (i, name) => { if (i + 1 >= argv.length) throw new Error(name + " braucht einen Wert."); return argv[i + 1]; };
  const zahl = (s, name, min, max) => { const n = Number(s); if (!Number.isInteger(n) || n < min || n > max) throw new Error(name + " muss eine ganze Zahl von " + min + " bis " + max + " sein."); return n; };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === "--adresse") o.adresse = wert(i++, k);
    else if (k === "--socket") o.socket = wert(i++, k);
    else if (k === "--pid-laufzeit") o.pidLaufzeit = zahl(wert(i++, k), k, 1, 4194304);
    else if (k === "--pid-drucker") o.pidDrucker = zahl(wert(i++, k), k, 1, 4194304);
    else if (k === "--cgroup-laufzeit") o.cgroupLaufzeit = wert(i++, k);
    else if (k === "--cgroup-drucker") o.cgroupDrucker = wert(i++, k);
    else if (k === "--setup-code") o.setupCode = wert(i++, k);
    else if (k === "--schueler") o.schueler = zahl(wert(i++, k), k, 1, 250);
    else if (k === "--wechsel") o.wechsel = zahl(wert(i++, k), k, 3, 250);
    else if (k === "--umfragen") o.umfragen = zahl(wert(i++, k), k, 0, 6);
    else if (k === "--drucke") o.drucke = zahl(wert(i++, k), k, 0, 20);
    else if (k === "--grenze-speicher-mib") o.grenzeSpeicherMiB = zahl(wert(i++, k), k, 1, 1e6);
    else if (k === "--grenze-antwort-ms") o.grenzeAntwortMs = zahl(wert(i++, k), k, 1, 1e6);
    else if (k === "--json") o.json = true;
    else if (k === "--wegwerf-instanz") o.wegwerf = true;
    else throw new Error("Unbekannter Parameter: " + k);
  }
  if ((o.adresse || o.socket) && !o.wegwerf) throw new Error("Gegen einen laufenden Server nur mit --wegwerf-instanz: Das Skript legt Konto, Einheit und Sitzung an und räumt sie nicht auf.");
  if (o.adresse && o.socket) throw new Error("--adresse und --socket schließen sich aus.");
  if (o.adresse) { const u = new URL(o.adresse); if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("--adresse muss mit http:// oder https:// beginnen."); }
  if (o.wechsel < 3 * o.umfragen + 3) throw new Error("--wechsel ist zu klein für die Umfragen.");
  return o;
}

/* ---------- Speicher: /proc (Prozess samt Unterprozessen) oder cgroup ---------- */
const KiB = 1024;
function prozessBaum(wurzel) {
  const kinder = new Map();
  let namen;
  try { namen = readdirSync("/proc"); } catch { return [wurzel]; }
  for (const n of namen) {
    if (!/^\d+$/.test(n)) continue;
    try {
      const st = readFileSync("/proc/" + n + "/stat", "utf8");
      const ppid = Number(st.slice(st.lastIndexOf(")") + 2).split(" ")[1]);
      if (!kinder.has(ppid)) kinder.set(ppid, []);
      kinder.get(ppid).push(Number(n));
    } catch { /* Prozess schon weg */ }
  }
  const alle = [], offen = [wurzel];
  while (offen.length) { const p = offen.pop(); alle.push(p); for (const k of kinder.get(p) || []) offen.push(k); }
  return alle;
}
/** Speicher eines Prozesses in Bytes: PSS (teilt sich Chromium Seiten, zählt jede nur einmal), sonst RSS */
function speicherVon(pid) {
  try {
    const r = readFileSync("/proc/" + pid + "/smaps_rollup", "utf8").match(/^Pss:\s+(\d+) kB/m);
    if (r) return Number(r[1]) * KiB;
  } catch { /* keine Rechte oder nicht vorhanden */ }
  try { const r = readFileSync("/proc/" + pid + "/status", "utf8").match(/^VmRSS:\s+(\d+) kB/m); if (r) return Number(r[1]) * KiB; } catch { /* weg */ }
  return 0;
}
function messquelle(pid, cgroup) {
  if (pid) return { art: "Prozess samt Unterprozessen", lies: () => prozessBaum(pid).reduce((s, p) => s + speicherVon(p), 0) };
  if (cgroup) return { art: "cgroup", lies: () => Number(readFileSync(join(cgroup, "memory.current"), "utf8")), spitze: () => { try { return Number(readFileSync(join(cgroup, "memory.peak"), "utf8")); } catch { return 0; } } };
  return null;
}
function startMessung(quellen) {
  const spitze = { laufzeit: 0, drucker: 0, zusammen: 0 }, anzahl = { n: 0 };
  const einmal = () => {
    const l = quellen.laufzeit ? quellen.laufzeit.lies() : 0, d = quellen.drucker ? quellen.drucker.lies() : 0;
    spitze.laufzeit = Math.max(spitze.laufzeit, l); spitze.drucker = Math.max(spitze.drucker, d); spitze.zusammen = Math.max(spitze.zusammen, l + d); anzahl.n++;
  };
  const t = setInterval(() => { try { einmal(); } catch { /* nächste Runde */ } }, 250); t.unref();
  einmal();
  return { spitze, ende() { clearInterval(t); try { einmal(); } catch { /* egal */ } for (const k of ["laufzeit", "drucker"]) if (quellen[k] && quellen[k].spitze) spitze[k] = Math.max(spitze[k], quellen[k].spitze()); if (quellen.laufzeit && quellen.laufzeit.spitze && quellen.drucker && quellen.drucker.spitze) spitze.zusammen = Math.max(spitze.zusammen, spitze.laufzeit + spitze.drucker); /* cgroup: Summe der Einzelspitzen = obere Schranke */ return spitze; }, anzahl };
}

/* ---------- Server selbst starten (ohne --adresse/--socket) ---------- */
const freierPort = () => new Promise((ok, nein) => { const s = net.createServer(); s.once("error", nein); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => ok(p)); }); });
function warteAufZeile(kind, muster, ms, was) {
  return new Promise((ok, nein) => {
    let puffer = "";
    const t = setTimeout(() => nein(new Error(was + " startet nicht (Zeitgrenze).")), ms); t.unref();
    kind.stdout.on("data", (d) => { puffer += d; if (muster.test(puffer)) { clearTimeout(t); ok(); } });
    kind.stderr.on("data", (d) => { puffer += d; });
    kind.once("exit", (c) => { clearTimeout(t); nein(new Error(was + " endete mit Code " + c + ": " + puffer.slice(-300))); });
  });
}
async function starteSelbst() {
  const wurzel = mkdtempSync(join(tmpdir(), "unterricks-last-"));
  const root = typeof process.getuid === "function" && process.getuid() === 0;
  const kinder = [];
  const aufraeumen = async () => {
    for (const k of kinder) { try { k.kill("SIGTERM"); } catch { /* weg */ } }
    await sleep(500);
    for (const k of kinder) { try { k.kill("SIGKILL"); } catch { /* weg */ } }
    try { rmSync(wurzel, { recursive: true, force: true }); } catch { /* egal */ }
  };
  try {
    const druckPort = await freierPort(), port = await freierPort();
    // Drucker-Dienst: als root unter „nobody“ (Chromium startet nur mit Sandbox, nie als root)
    const druckOrdner = join(wurzel, "druck");
    if (root) chmodSync(wurzel, 0o777);
    const dd = spawn(process.execPath, [join(ROOT, "server/druck/dienst.mjs"), "--port", String(druckPort), "--ordner", druckOrdner],
      { stdio: ["ignore", "pipe", "pipe"], ...(root ? { uid: 65534, gid: 65534 } : {}),
        env: { PATH: process.env.PATH, HOME: process.env.HOME || wurzel, ...(process.env.PLAYWRIGHT_BROWSERS_PATH ? { PLAYWRIGHT_BROWSERS_PATH: process.env.PLAYWRIGHT_BROWSERS_PATH } : {}), ...(process.env.DRUCK_CHROMIUM ? { DRUCK_CHROMIUM: process.env.DRUCK_CHROMIUM } : {}) } });
    kinder.push(dd);
    await warteAufZeile(dd, /läuft/, 30000, "Drucker-Dienst");
    const daten = join(wurzel, "daten");
    const lz = spawn(process.execPath, ["server/start.mjs", "--daten", daten, "--port", String(port), "--oberflaeche", join(ROOT, "dist")],
      { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"],
        env: { PATH: process.env.PATH, SETTINGS_SECRET: randomBytes(24).toString("base64url"), RENDER_MOCK_URL: "http://127.0.0.1:" + druckPort + "/pdf", RENDER_GAP_MS: "0" } });
    kinder.push(lz);
    await warteAufZeile(lz, /Unterricks läuft/, 30000, "Laufzeit");
    return { adresse: "http://127.0.0.1:" + port, pidLaufzeit: lz.pid, pidDrucker: dd.pid, aufraeumen };
  } catch (e) { await aufraeumen(); throw e; }
}

/* ---------- HTTP / WebSocket ---------- */
function bauVerbindung(o) {
  let ziel;
  if (o.socket) ziel = { socketPath: o.socket, host: "localhost" };
  else { const u = new URL(o.adresse); ziel = { host: u.hostname, port: Number(u.port) || (u.protocol === "https:" ? 443 : 80) }; if (u.protocol === "https:") throw new Error("https wird nicht unterstützt: bitte die Adresse des Laufzeit-Ports oder den Socket angeben."); }
  const agent = new http.Agent({ keepAlive: true, maxSockets: 64 });
  // am Socket setzt der Proxy „X-Forwarded-For“; ohne Proxy gibt das Skript je Teilnehmer eine eigene erfundene Adresse an
  const adresse = (nr) => "10.77." + Math.floor(nr / 250) + "." + (nr % 250 + 1);
  async function anfrage(methode, pfad, { token, body, nr = 0 } = {}) {
    const daten = body === undefined ? null : Buffer.from(JSON.stringify(body));
    const kopf = { accept: "application/json" };
    if (daten) { kopf["content-type"] = "application/json"; kopf["content-length"] = daten.length; }
    if (token) kopf.authorization = "Bearer " + token;
    if (o.socket) kopf["x-forwarded-for"] = adresse(nr);
    const t0 = jetzt();
    return await new Promise((ok, nein) => {
      const req = http.request({ ...ziel, method: methode, path: pfad, headers: kopf, agent }, (res) => {
        const teile = [];
        res.on("data", (c) => teile.push(c));
        res.on("end", () => {
          const roh = Buffer.concat(teile);
          let json = null; if ((res.headers["content-type"] || "").includes("json")) { try { json = JSON.parse(roh.toString("utf8")); } catch { /* kein JSON */ } }
          ok({ status: res.statusCode, json, roh, ms: jetzt() - t0, kopf: res.headers });
        });
      });
      req.setTimeout(60000, () => req.destroy(new Error("Zeitgrenze (60 s) bei " + methode + " " + pfad.split("?")[0])));
      req.on("error", nein);
      if (daten) req.write(daten);
      req.end();
    });
  }
  const wsAdresse = (pfad) => (o.socket ? "ws+unix://" + o.socket + ":" + pfad : "ws://" + ziel.host + ":" + ziel.port + pfad);
  const wsKopf = (nr) => (o.socket ? { "x-forwarded-for": adresse(nr) } : {});
  return { anfrage, wsAdresse, wsKopf, schliessen: () => agent.destroy() };
}

/* ---------- Der Lauf ---------- */
const sprich = (m) => process.stderr.write(m + "\n");
const max = (a) => (a.length ? Math.max(...a) : 0);
const rund = (x) => Math.round(x);
const mib = (b) => Math.round((b / 1048576) * 10) / 10;

async function lauf(o, V, messung) {
  const { WebSocket } = await import("ws");
  const A = V.anfrage;
  const fehler = [];
  const muss = (bed, text) => { if (!bed) throw new Error(text); };
  const berlinHeute = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(new Date());

  /* Lehrkraft: einrichten oder anmelden */
  const st = (await A("POST", "/api/teacher/status", { body: {} })).json || {};
  muss(typeof st.setup === "boolean", "Der Server antwortet nicht wie Unterricks (/api/teacher/status).");
  const deviceId = randomBytes(24).toString("base64url");
  const authKeyAus = (passwort, salt) => pbkdf2Sync(Buffer.from(passwort, "utf8"), Buffer.from(salt, "base64url"), 600000, 64, "sha256").subarray(0, 32).toString("base64url");
  let tToken;
  if (!st.setup) {
    const benutzer = "last" + randomBytes(4).toString("hex"), passwort = randomBytes(18).toString("base64url"), salt = randomBytes(16).toString("base64url");
    const code = o.setupCode || process.env.LAST_SETUP_CODE;
    muss(!st.setupCodeRequired || code, "Der Server verlangt einen Einrichtungscode: --setup-code oder LAST_SETUP_CODE angeben.");
    const r = await A("POST", "/api/teacher/setup", { body: { username: benutzer, salt, iterations: 600000, authKey: authKeyAus(passwort, salt), deviceId, ...(code ? { setupCode: code } : {}) } });
    muss(r.status === 200 && r.json && r.json.token, "Einrichtung abgelehnt (Status " + r.status + ").");
    tToken = r.json.token;
  } else {
    const benutzer = process.env.LAST_BENUTZER, passwort = process.env.LAST_PASSWORT;
    muss(benutzer && passwort, "Auf dem Server gibt es schon ein Konto: LAST_BENUTZER und LAST_PASSWORT (Umgebungswerte) angeben.");
    const s = await A("POST", "/api/teacher/salt", { body: { username: benutzer } });
    muss(s.status === 200 && s.json && s.json.salt, "Anmeldung: Benutzername unbekannt.");
    const r = await A("POST", "/api/teacher/login", { body: { username: benutzer, authKey: authKeyAus(passwort, s.json.salt), deviceId } });
    muss(r.status === 200 && r.json && r.json.token, "Anmeldung abgelehnt (Status " + r.status + ").");
    tToken = r.json.token;
  }
  const T = (m, p, body) => A(m, p, { token: tToken, body });

  /* Einheit, Zeile (heute 00:00 – die Sitzung ist damit schon geöffnet), Sitzung */
  const u = await T("POST", "/api/teacher/units", { subject: "powi", klass: "8C", title: "Dauerlauf (erfundene Daten)", params: { start: berlinHeute, end: berlinHeute, weekdays: [] } });
  muss(u.status === 200 && u.json && u.json.unit, "Einheit nicht angelegt (Status " + u.status + (u.json && u.json.error ? ", " + u.json.error : "") + ").");
  const unitId = u.json.unit.id;
  const p = await T("PATCH", "/api/teacher/units/" + unitId, { plan: { titel: "Dauerlauf", lernaufgabe: "Messung" }, rows: [{ stundenfrage: "Wie schnell bleibt der Raum?", ablauf: ["Folien", "Umfragen"], date: berlinHeute, time: "00:00", minutes: 45 }] });
  muss(p.status === 200, "Zeile nicht gespeichert (Status " + p.status + (p.json && p.json.error ? ", " + p.json.error : "") + ").");
  const s = await T("POST", "/api/teacher/units/" + unitId + "/sessions");
  const lesson = s.json && s.json.unit && (s.json.unit.lessons || []).find((l) => l.date === berlinHeute);
  muss(s.status === 200 && lesson, "Sitzung nicht angelegt (Status " + s.status + (s.json && s.json.error ? ", " + s.json.error : "") + ").");
  const lessonId = lesson.id, code = lesson.code;

  /* Schüler:innen: Gerät, Beitritt, Ticket, WebSocket */
  const N = o.schueler;
  const schueler = [];
  const stimmZeiten = [], pingZeiten = [], wechselZeiten = [], druckZeiten = [], httpZeiten = [];
  for (let i = 0; i < N; i++) {
    const dev = randomBytes(24).toString("base64url");
    const l = await A("POST", "/api/student/login", { body: { deviceId: dev }, nr: i + 1 });
    muss(l.status === 200 && l.json && l.json.token, "Schüler:in " + (i + 1) + ": Anmeldung abgelehnt (Status " + l.status + ").");
    const j = await A("POST", "/api/student/join", { token: l.json.token, body: { code, klass: "8C", subject: "powi" }, nr: i + 1 });
    muss(j.status === 200 && j.json && j.json.ok, "Schüler:in " + (i + 1) + ": Beitritt abgelehnt (Status " + j.status + (j.json && j.json.error ? ", " + j.json.error : "") + ").");
    schueler.push({ nr: i + 1, token: l.json.token, ws: null, slide: 0, poll: null, offen: false, pingT0: 0 });
  }
  const ticketUrl = async (rolle, token, nr) => {
    const r = await A("POST", rolle === "teacher" ? "/api/teacher/lessons/" + lessonId + "/live-ticket" : "/api/student/lessons/" + lessonId + "/live-ticket", { token, nr });
    muss(r.status === 200 && r.json && r.json.url, "Live-Ticket abgelehnt (" + rolle + ", Status " + r.status + ").");
    return r.json.url;
  };
  const verbinde = (url, nr) => new Promise((ok, nein) => {
    const ws = new WebSocket(V.wsAdresse(url), { headers: V.wsKopf(nr), handshakeTimeout: 20000 });
    ws.once("open", () => ok(ws)); ws.once("error", nein);
    ws.once("unexpected-response", (_q, res) => nein(new Error("WebSocket abgelehnt (Status " + res.statusCode + ").")));
  });

  // Lehrkraft zuerst (Umfragen nehmen nur Stimmen an, solange sie verbunden ist)
  const tws = await verbinde(await ticketUrl("teacher", tToken, 0), 0);
  let teacherPong = null;
  tws.on("message", (d) => { const t = String(d); if (t === "pong") { if (teacherPong) teacherPong(); } });
  const sende = (obj) => tws.send(JSON.stringify(obj));
  const fileId = randomBytes(8).toString("hex");
  const seiten = o.wechsel + 5;
  // Umfragefolien gleichmäßig verteilt (Folie 3, danach im Abstand)
  const abstand = Math.floor((o.wechsel - 3) / Math.max(1, o.umfragen));
  const umfrageFolien = Array.from({ length: o.umfragen }, (_, i) => 3 + i * abstand + 1).map((n) => ({ n, q: "Frage " + n + ": Was ist hier richtig?", options: ["Ja", "Nein", "Vielleicht"] }));

  let wartend = null;   // { slide, ankunft: Set, t0, ok }
  const pruefeAnkunft = () => { if (wartend && schueler.every((x) => x.slide >= wartend.slide)) { const w = wartend; wartend = null; w.ok(jetzt() - w.t0); } };
  const offeneStimmen = new Set();
  for (const x of schueler) {
    const url = await ticketUrl("student", x.token, x.nr);
    x.ws = await verbinde(url, x.nr);
    x.ws.on("message", (d) => {
      const t = String(d);
      if (t === "pong") { pingZeiten.push(jetzt() - x.pingT0); return; }
      let m; try { m = JSON.parse(t); } catch { return; }
      if (m && m.t === "state") {
        if (typeof m.slide === "number") x.slide = m.slide;
        x.poll = m.poll || null;
        pruefeAnkunft();
      }
    });
    x.ws.on("error", (e) => fehler.push("Schüler:in " + x.nr + ": " + e.message));
    x.ws.on("close", (c) => { if (!x.beendet && c !== 1000) fehler.push("Schüler:in " + x.nr + ": Verbindung geschlossen (" + c + ")"); });
  }
  await sleep(300);
  // Lehrkraft startet die Präsentation
  const erst = new Promise((ok) => { wartend = { slide: 1, t0: jetzt(), ok }; });
  sende({ t: "start", fileId, pages: seiten, slide: 1, resume: false, pollSlides: umfrageFolien });
  await Promise.race([erst, sleep(10000).then(() => { throw new Error("Nach dem Start kam der Stand nicht bei allen " + N + " Schüler:innen an."); })]);

  /* Ping/Pong: jede Sekunde von einer Schülerin, reihum */
  let pingNr = 0;
  const pingTimer = setInterval(() => { const x = schueler[pingNr++ % N]; if (x.ws.readyState === 1) { x.pingT0 = jetzt(); x.ws.send("ping"); } }, 1000); pingTimer.unref();

  /* Drucke: fünf nacheinander, nebenläufig zu den Folienwechseln */
  const druckHtml = (nr) => {
    const zeilen = Array.from({ length: 60 }, (_, i) => "<tr><td>" + (i + 1) + "</td><td>Aufgabe " + (i + 1) + " zu Blatt " + nr + ": Erkläre den Begriff „Gewaltenteilung“ in eigenen Worten.</td><td>________________</td></tr>").join("");
    return '<!doctype html><html lang="de"><head><meta charset="utf-8"><title>Blatt ' + nr + '</title><style>@page{size:A4;margin:16mm}body{font-family:sans-serif;font-size:11pt}' +
      "table{width:100%;border-collapse:collapse}td{border-bottom:.5pt solid #888;padding:2mm}h1{font-size:18pt}svg{width:60mm;height:30mm}</style></head><body><h1>Dauerlauf – Blatt " + nr + "</h1>" +
      '<svg viewBox="0 0 120 60"><rect x="2" y="2" width="116" height="56" fill="#eef" stroke="#336"/><circle cx="60" cy="30" r="20" fill="#9bd"/></svg><table>' + zeilen + "</table></body></html>";
  };
  const druckeAlle = async () => {
    for (let i = 1; i <= o.drucke; i++) {
      const t0 = jetzt();
      const d = await T("POST", "/api/teacher/lessons/" + lessonId + "/designs", { area: "print", title: "Dauerlauf Blatt " + i, html: druckHtml(i) });
      muss(d.status === 200 && d.json && d.json.file, "Druck " + i + ": Gestaltung nicht abgelegt (Status " + d.status + (d.json && d.json.error ? ", " + d.json.error : "") + ").");
      const fid = d.json.file.id;
      let r;
      for (let versuch = 0; versuch < 8; versuch++) {   // „besetzt“ (429) und kurze Pausen des Druckers: mit der genannten Wartezeit erneut
        r = await T("POST", "/api/teacher/files/" + fid + "/render", { force: true });
        if (r.status !== 429 && r.status !== 503) break;
        await sleep(Math.min(15000, Math.max(500, Number((r.json && r.json.retryAfter) || r.kopf["retry-after"] || 2) * 1000)));
      }
      muss(r.status === 200 && r.json && r.json.ok, "Druck " + i + ": abgelehnt (Status " + r.status + (r.json && r.json.error ? ", " + r.json.error : "") + ").");
      const l = await T("POST", "/api/teacher/files/" + fid + "/link", { inline: true });
      muss(l.status === 200 && l.json && l.json.url, "Druck " + i + ": kein Download-Link (Status " + l.status + ").");
      const pdf = await A("GET", l.json.url);
      muss(pdf.status === 200 && pdf.roh.length > 1000 && pdf.roh.subarray(0, 5).toString() === "%PDF-", "Druck " + i + ": kein gültiges PDF (Status " + pdf.status + ", " + pdf.roh.length + " Bytes).");
      druckZeiten.push(jetzt() - t0);
    }
  };
  const druckLauf = o.drucke ? druckeAlle() : Promise.resolve();
  let druckFehler = null; druckLauf.catch((e) => { druckFehler = e; });

  /* Folienwechsel: 2 … wechsel+1, bei Umfragefolien stimmen alle 30 ab */
  for (let n = 2; n <= o.wechsel + 1; n++) {
    const angekommen = new Promise((ok) => { wartend = { slide: n, t0: jetzt(), ok }; });
    sende({ t: "goto", slide: n });
    const ms = await Promise.race([angekommen, sleep(15000).then(() => { throw new Error("Folie " + n + " kam nicht bei allen " + N + " Schüler:innen an (15 s)."); })]);
    wechselZeiten.push(ms);
    const umfrage = umfrageFolien.find((f) => f.n === n);
    if (umfrage) {
      await sleep(100);   // der Stand mit der offenen Umfrage ist beim Wechsel schon dabei; kurz Luft für die letzten
      const k = fileId + ":" + n;
      const ergebnisse = await Promise.all(schueler.map(async (x, i) => {
        const r = await A("POST", "/api/student/lessons/" + lessonId + "/poll", { token: x.token, body: { k, choice: i % 3 }, nr: x.nr });
        stimmZeiten.push(r.ms);
        return r;
      }));
      const schlecht = ergebnisse.filter((r) => r.status !== 200);
      if (schlecht.length) fehler.push("Umfrage auf Folie " + n + ": " + schlecht.length + " von " + N + " Stimmen abgelehnt (z. B. Status " + schlecht[0].status + (schlecht[0].json && schlecht[0].json.error ? ", " + schlecht[0].json.error : "") + ").");
      const stand = await T("GET", "/api/teacher/lessons/" + lessonId + "/polls");
      httpZeiten.push(stand.ms);
    }
    await sleep(250);
    if (druckFehler) throw druckFehler;
  }
  await druckLauf;
  clearInterval(pingTimer);

  // Ping der Lehrkraft (Raum ohne Last-Spitze): zehn Mal
  for (let i = 0; i < 10; i++) { const t0 = jetzt(); await new Promise((ok) => { teacherPong = ok; tws.send("ping"); setTimeout(ok, 5000).unref(); }); pingZeiten.push(jetzt() - t0); await sleep(100); }

  /* Abschluss: Raum beenden, Verbindungen schließen */
  for (const x of schueler) { x.beendet = true; try { x.ws.close(1000); } catch { /* egal */ } }
  try { sende({ t: "stop" }); } catch { /* egal */ }
  await T("POST", "/api/teacher/lessons/" + lessonId + "/live/stop").catch(() => {});
  try { tws.close(1000); } catch { /* egal */ }
  await sleep(300);
  return { fehler, wechselZeiten, stimmZeiten, pingZeiten, druckZeiten, httpZeiten, schueler: N, umfragen: umfrageFolien.length };
}

/* ---------- Hauptprogramm ---------- */
async function main() {
  let o;
  try { o = liesArgumente(process.argv.slice(2)); } catch (e) { console.error("Aufruf: " + e.message + "\nSiehe Kopf von test/last/last.mjs."); process.exit(2); }
  let selbst = null;
  if (!o.adresse && !o.socket) {
    if (!existsSync(join(ROOT, "dist", "index.html"))) { console.error("Es gibt kein dist/ – zuerst „npm run build“."); process.exit(2); }
    sprich("Starte Laufzeit und Drucker-Dienst (Wegwerf-Ordner) …");
    selbst = await starteSelbst();
    o.adresse = selbst.adresse; o.pidLaufzeit = selbst.pidLaufzeit; o.pidDrucker = selbst.pidDrucker;
  }
  const V = bauVerbindung(o);
  const quellen = { laufzeit: messquelle(o.pidLaufzeit, o.cgroupLaufzeit), drucker: messquelle(o.pidDrucker, o.cgroupDrucker) };
  const gemessen = !!(quellen.laufzeit || quellen.drucker);   // auch nur einer von beiden (der andere steht dann als „–“)
  const messung = startMessung(quellen);
  const t0 = jetzt();
  let erg = null, abbruch = null;
  try { erg = await lauf(o, V, messung); } catch (e) { abbruch = e; }
  const sp = messung.ende();
  V.schliessen();
  if (selbst) await selbst.aufraeumen();

  const antwort = erg ? { wechsel: max(erg.wechselZeiten), ping: max(erg.pingZeiten), stimme: max(erg.stimmZeiten) } : { wechsel: 0, ping: 0, stimme: 0 };
  const zahlen = {
    ok: !abbruch && !(erg && erg.fehler.length),
    dauerSekunden: Math.round((jetzt() - t0) / 100) / 10,
    schueler: erg ? erg.schueler : 0, folienwechsel: erg ? erg.wechselZeiten.length : 0, umfragen: erg ? erg.umfragen : 0, stimmen: erg ? erg.stimmZeiten.length : 0, drucke: erg ? erg.druckZeiten.length : 0,
    laengsteAntwortMs: { folienwechselBisAlleHaben: rund(antwort.wechsel), pingPong: rund(antwort.ping), abstimmen: rund(antwort.stimme) },
    druckDauerMs: erg ? erg.druckZeiten.map(rund) : [],
    speicherSpitzeMiB: gemessen ? { laufzeit: quellen.laufzeit ? mib(sp.laufzeit) : null, drucker: quellen.drucker ? mib(sp.drucker) : null, zusammenZurGleichenZeit: mib(sp.zusammen) } : "nicht gemessen",
    speicherArt: gemessen ? { laufzeit: quellen.laufzeit ? quellen.laufzeit.art : null, drucker: quellen.drucker ? quellen.drucker.art : null } : null,
  };
  const grenzen = [];
  if (gemessen && mib(sp.zusammen) >= o.grenzeSpeicherMiB) grenzen.push("Arbeitsspeicher " + mib(sp.zusammen) + " MiB > " + o.grenzeSpeicherMiB + " MiB");
  const langsam = Math.max(antwort.wechsel, antwort.ping, antwort.stimme);
  if (langsam > o.grenzeAntwortMs) grenzen.push("längste Antwort " + rund(langsam) + " ms > " + o.grenzeAntwortMs + " ms");
  zahlen.grenzenGerissen = grenzen;
  if (o.json) console.log(JSON.stringify(zahlen));
  else {
    console.log("Dauerlauf: " + zahlen.schueler + " Schüler-Verbindungen, " + zahlen.folienwechsel + " Folienwechsel, " + zahlen.umfragen + " Umfragen (" + zahlen.stimmen + " Stimmen), " + zahlen.drucke + " Drucke – " + zahlen.dauerSekunden + " s");
    console.log("Längste Antwort der Live-Verbindung: Folienwechsel bis alle haben es " + rund(antwort.wechsel) + " ms · Ping/Pong " + rund(antwort.ping) + " ms · Abstimmen " + rund(antwort.stimme) + " ms (Grenze " + o.grenzeAntwortMs + " ms)");
    console.log("Druck je Blatt (ms): " + (zahlen.druckDauerMs.join(", ") || "–"));
    const teil = (q, w) => (q ? mib(w) + " MiB" : "nicht gemessen");
    console.log(gemessen ? "Höchster Arbeitsspeicher: Laufzeit " + teil(quellen.laufzeit, sp.laufzeit) + " · Drucker samt Chromium " + teil(quellen.drucker, sp.drucker) + " · zur selben Zeit höchstens " + mib(sp.zusammen) + " MiB (Grenze " + o.grenzeSpeicherMiB + " MiB; " + (quellen.laufzeit || quellen.drucker).art + ")"
      : "Arbeitsspeicher: nicht gemessen (--pid-laufzeit/--pid-drucker oder --cgroup-… angeben)");
  }
  if (abbruch) { console.error("Dauerlauf fehlgeschlagen: " + abbruch.message); process.exit(1); }
  if (erg.fehler.length) { console.error("Fehler während des Laufs:\n- " + [...new Set(erg.fehler)].slice(0, 10).join("\n- ")); process.exit(1); }
  if (grenzen.length) { console.error("Grenze gerissen: " + grenzen.join("; ")); process.exit(1); }
  process.exit(0);
}
main().catch((e) => { console.error("Dauerlauf: " + (e && e.message ? e.message : String(e))); process.exit(1); });
