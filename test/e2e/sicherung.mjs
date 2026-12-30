// E2E-Schritt „sicherung“ (Paket 1.H6, Auftrag 10; Abnahmekriterien 8, 10, 14): Abschnitt „Sicherung“ in den Einstellungen gegen eine EIGENE Laufzeit
// (Port SICHERUNG_PORT, Wegwerf-Datenverzeichnis, UNTERRICKS_INSTANZ=live und UNTERRICKS_STATUS als Test-Schalter – damit reicht die Laufzeit env.SICHERUNG
// auch ohne Server-Betrieb herein). Ablauf: Zugang einrichten, erfundene Einheit mit Sitzung und Dateien, Wiederherstellungsschlüssel erzeugen (Passwort erneut,
// einmalige Anzeige), ein abgebrochener Download zählt nicht, „Sicherung herunterladen“, Neues anlegen, „Nur Neues seit dem letzten Download“; Laufzeit
// beenden, die Kette aus beiden Dateien mit server/sicherung/wiederherstellen.mjs in ein leeres Verzeichnis zurückspielen (Zählungen und Prüfsumme gleich der
// Quelle; ein falscher Schlüssel öffnet nichts) und eine dritte Laufzeit auf dem wiederhergestellten Verzeichnis: Anmeldung, Einheiten und Datei sind da.
// Die Bibliothek wird erst im Schritt geladen (dynamischer Import) – fehlt sie, scheitert nur dieser Schritt.
import { spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, statSync, rmSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createHash, randomBytes } from "node:crypto";
import { WORKER_WERTE } from "../../server/laufzeit/einstellungen.mjs";

export const SICHERUNG_PORT = 8797;    // Laufzeit mit den Daten (Quelle)
export const WIEDER_PORT = 8798;       // Laufzeit auf dem wiederhergestellten Verzeichnis
const SECRET = "e2e-sicherung-1234567890";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha = (b) => createHash("sha256").update(b).digest("hex");

function laufzeit(ROOT, port, daten, extra = {}) {
  const base = "http://localhost:" + port;
  // aus der Umgebung des Aufrufers nichts, was der Worker sähe (wie in run.mjs und update.mjs)
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !WORKER_WERTE.includes(k) && !k.startsWith("UNTERRICKS_")));
  Object.assign(env, { SETTINGS_SECRET: SECRET, ...extra });
  let log = "", p = null;
  return {
    base, get log() { return log; },
    async start() {
      for (let i = 0; i < 20; i++) { try { await fetch(base + "/api/health"); await sleep(500); } catch { break; } }   // Port frei?
      p = spawn(process.execPath, ["server/start.mjs", "--daten", daten, "--port", String(port), "--oberflaeche", join(ROOT, "dist")], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"], detached: true });
      p.stdout.on("data", (d) => (log += d)); p.stderr.on("data", (d) => (log += d));
      for (let i = 0; i < 60; i++) { try { if ((await fetch(base + "/api/health")).ok) return; } catch {} await sleep(500); }
      throw new Error("Laufzeit auf Port " + port + " startet nicht: " + log.slice(-500));
    },
    async stop() {
      if (!p) return;
      const q = p; p = null;
      const done = new Promise((r) => (q.exitCode !== null ? r() : q.once("exit", r)));
      try { process.kill(-q.pid, "SIGTERM"); } catch {}
      await Promise.race([done, sleep(15000)]);
      try { process.kill(-q.pid, "SIGKILL"); } catch {}
    },
  };
}
const api = (base, token) => (method, path, body) => fetch(base + path, { method, headers: { ...(token ? { Authorization: "Bearer " + token } : {}), ...(body ? { "Content-Type": "application/json" } : {}) },
  body: body ? JSON.stringify(body) : undefined }).then(async (r) => ({ status: r.status, data: await r.json().catch(() => null) }));
const berlinDay = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });

/* erfundene Einheit mit einer Sitzung (Zeile aus dem Ablauf) und einer Datei → { unit, lesson, file } */
async function einheitMitDatei(T, base, token, { klass, title, frage, name, bytes, type }) {
  const d0 = berlinDay(), wd = new Date(d0 + "T12:00:00Z").getUTCDay();
  const unit = (await T("POST", "/api/teacher/units", { subject: "powi", klass, title, params: { start: d0, end: d0, weekdays: [{ day: wd, minutes: 45, time: "10:00" }] } })).data.unit;
  await T("PATCH", "/api/teacher/units/" + unit.id, { plan: { titel: title, lernaufgabe: "Plakat" }, rows: [{ stundenfrage: frage, ablauf: ["Einstieg", "Erarbeitung"], date: d0, time: "10:00", minutes: 45 }] });
  const lesson = (await T("POST", "/api/teacher/units/" + unit.id + "/sessions")).data.unit.lessons[0];
  const file = (await (await fetch(base + "/api/teacher/lessons/" + lesson.id + "/files?area=student&name=" + encodeURIComponent(name),
    { method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": type }, body: bytes })).json()).file;
  return { unit, lesson, file };
}

export async function sicherungE2E({ browser, ROOT, ok, watch, OUT, SHOT, T_PW }) {
  const tmp = mkdtempSync(join(process.env.E2E_TMP || tmpdir(), "unterricks-sicherung-"));
  const daten = join(tmp, "daten"), ziel = join(tmp, "ziel"), falsch = join(tmp, "falsch"), dl = join(tmp, "downloads");
  for (const d of [ziel, falsch, dl]) mkdirSync(d);
  const A = laufzeit(ROOT, SICHERUNG_PORT, daten, { UNTERRICKS_INSTANZ: "live", UNTERRICKS_STATUS: join(tmp, "status.json") });
  const C = laufzeit(ROOT, WIEDER_PORT, ziel);
  let ctx = null, ctx2 = null;
  try {
    await A.start();
    const W = A.base;
    ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
    await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: W });
    const p = await ctx.newPage(); watch(p, "Sicherung");

    /* ---- Zugang wie im Schritt „zugang“ ---- */
    await p.goto(W + "/#/lehrkraft");
    await p.locator("#tu").waitFor({ timeout: 30000 });
    await p.fill("#tu", "Probe"); await p.fill("#tp", T_PW); await p.fill("#tp2", T_PW);
    await p.getByRole("button", { name: "Zugang einrichten" }).click();
    await p.waitForFunction(() => location.hash === "#/lk" && !!document.querySelector("main .weekcal"), null, { timeout: 60000 });
    const token = await p.evaluate(() => localStorage.getItem("u.ttoken"));
    const T = api(W, token);
    ok((await T("GET", "/api/teacher/sicherung")).status === 200 && (await api(W, null)("GET", "/api/teacher/sicherung")).status === 401,
      "Laufzeit mit Test-Schalter: GET /api/teacher/sicherung liefert der Lehrkraft 200, ohne Anmeldung 401");

    /* ---- erfundene Daten: eine Einheit mit Sitzung, eine kleine Textdatei und eine große, nicht komprimierbare Datei (24 MiB: ein Download braucht Zeit) ---- */
    const klein = Buffer.from("Arbeitsblatt zur Probe – Größe, Übung, „Anführung“.\n".repeat(40));
    const gross = randomBytes(24 * 1024 * 1024);
    const e1 = await einheitMitDatei(T, W, token, { klass: "8A", title: "Sicherungsprobe Wahlen", frage: "Wer darf wählen?", name: "Probe Arbeitsblatt.txt", bytes: klein, type: "text/plain" });
    const gr = (await (await fetch(W + "/api/teacher/lessons/" + e1.lesson.id + "/files?area=teacher&name=" + encodeURIComponent("Probe Video.mp4"),
      { method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "video/mp4" }, body: gross })).json()).file;
    ok(!!(e1.unit && e1.lesson && e1.file && gr), "erfundene Einheit „Sicherungsprobe Wahlen“ mit Sitzung, Textdatei und großer Datei angelegt");

    /* ---- Einstellungen → Sicherung ---- */
    await p.goto(W + "/#/lk/einstellungen");
    const card = p.locator("#sicherungcard");
    await card.locator("#sich-key").waitFor({ timeout: 20000 });
    ok(await card.locator("h2").textContent() === "Sicherung" && await card.locator("#sich-uebung").count() === 0
      && await card.locator("#sich-dl").isDisabled() && await card.locator("#sich-neu").isDisabled()
      && /Erst mit einem Wiederherstellungsschlüssel/.test(await card.locator("#sich-dl-hint").textContent())
      && await card.locator("#sich-geladen").textContent() === "Zuletzt heruntergeladen: noch nie",
      "Abschnitt „Sicherung“ sichtbar; ohne Schlüssel sind beide Download-Knöpfe gesperrt, mit Erklärung; „Zuletzt heruntergeladen: noch nie“");
    const link = card.locator("#sich-link");
    if (await link.count()) ok(await link.getAttribute("target") === "_blank" && /noopener/.test(await link.getAttribute("rel")) && /^https?:\/\//.test(await link.getAttribute("href")),
      "Link „Seite zur Wiederherstellung“ öffnet in einem neuen Tab (noopener)");
    const heights = await card.locator(".sich-actions .btn").evaluateAll((bs) => bs.map((b) => b.getBoundingClientRect().height));
    ok(heights.length === 3 && heights.every((x) => x >= 44), "die drei Knöpfe sind mindestens 44 px hoch (" + heights.map(Math.round).join(", ") + ")");

    // Schlüssel erzeugen: zuerst ein falsches Passwort (Meldung im Dialog), dann das richtige – per Tastatur
    await card.locator("#sich-key").focus();
    await p.keyboard.press("Enter");
    const dlg = p.locator(".modal", { hasText: "Unterricks-Passwort" });
    await dlg.waitFor();
    ok(await p.waitForFunction(() => document.activeElement && document.activeElement.id === "sich-pw", null, { timeout: 5000 }).then(() => true, () => false),
      "Dialog „Wiederherstellungsschlüssel erzeugen“: Fokus im Passwortfeld");
    await p.fill("#sich-pw", "falsches-Passwort-123");
    await dlg.getByRole("button", { name: "Schlüssel erzeugen" }).click();
    await dlg.locator("p.err[role=alert]").filter({ hasText: /Passwort ist falsch/ }).waitFor({ timeout: 20000 });
    ok(true, "falsches Passwort: Meldung im Dialog, kein Schlüssel");
    ok((await T("GET", "/api/teacher/sicherung")).data.schluessel.vorhanden === false, "… und der Server hat keinen Schlüssel erzeugt");
    await p.fill("#sich-pw", T_PW);
    await p.keyboard.press("Enter");
    const show = p.locator(".modal", { hasText: "Ihr Wiederherstellungsschlüssel" });
    await show.locator("#sich-schluessel").waitFor({ timeout: 30000 });
    const schluessel = (await show.locator("#sich-schluessel").inputValue()).trim();
    ok(await p.waitForFunction(() => document.activeElement && document.activeElement.id === "sich-schluessel", null, { timeout: 5000 }).then(() => true, () => false),
      "erster Fokus auf dem Schlüssel (schreibgeschützt), nicht auf der Bestätigung");
    ok(schluessel.length >= 16 && await show.locator("#sich-aufbewahren").textContent() === "Bewahren Sie ihn außerhalb des Servers auf (Passwort-Manager oder Ausdruck). Unterricks zeigt ihn nie wieder.",
      "Schlüssel einmalig angezeigt, mit dem Hinweis zum Aufbewahren");
    await show.getByRole("button", { name: "Kopieren" }).click();
    ok(await p.evaluate(() => navigator.clipboard.readText()) === schluessel, "„Kopieren“ legt genau den Schlüssel in die Zwischenablage");
    await p.screenshot({ ...SHOT, path: join(OUT, "sicherung-schluessel.png") });
    await show.getByRole("button", { name: "Ich habe den Schlüssel sicher aufbewahrt" }).click();
    await show.waitFor({ state: "detached" });
    await p.waitForFunction(() => { const b = document.getElementById("sich-dl"); return b && !b.disabled; }, null, { timeout: 20000 });
    const z1 = (await T("GET", "/api/teacher/sicherung")).data;
    ok(z1.schluessel.vorhanden && !!z1.schluessel.fingerabdruck && (await card.locator("#sich-fp").textContent()).includes(z1.schluessel.fingerabdruck)
      && await card.locator("#sich-neu").isDisabled() && !JSON.stringify(z1).includes(schluessel),
      "danach: Fingerabdruck angezeigt, „Sicherung herunterladen“ frei, „Nur Neues …“ gesperrt; der Zustand enthält den Schlüssel nicht");
    const html = await p.content();
    ok(!html.includes(schluessel), "nach dem Schließen steht der Schlüssel nirgends mehr in der Seite");

    // Startseite: Erinnerung, solange noch nie heruntergeladen wurde (nur „live“ mit Schlüssel)
    await p.goto(W + "/#/lk");
    const erinnerung = p.locator('#sich-hinweise [data-hinweis="download"]');
    await erinnerung.waitFor({ timeout: 20000 });
    ok(/Sie haben noch keine Sicherung heruntergeladen/.test(await erinnerung.textContent()) && await erinnerung.locator("a").getAttribute("href") === "#/lk/einstellungen"
      && await p.evaluate(() => { const b = document.getElementById("sich-hinweise"); return !!b && !!b.closest(".hometop .hinweise") && b.closest(".hinweise").previousElementSibling.matches(".weekcal"); }),
      "Startseite: Hinweis zur Sicherung im Kasten für Hinweise unter dem Kalender, mit Verweis auf Einstellungen → Sicherung");

    /* ---- ein abgebrochener Download zählt nicht (Abnahme 10): Ticket über die Lehrkraft, ein Stück lesen, Verbindung abbrechen ---- */
    {
      const t = (await T("POST", "/api/teacher/sicherung/ticket", { art: "ganz" })).data;
      const ac = new AbortController();
      const res = await fetch(W + t.url, { signal: ac.signal });
      const rd = res.body.getReader();
      let n = 0;
      while (n < 256 * 1024) { const { done, value } = await rd.read(); if (done) break; n += value.byteLength; }
      ac.abort();
      await rd.cancel().catch(() => {});
      await sleep(1500);
      const z = (await T("GET", "/api/teacher/sicherung")).data;
      ok(res.status === 200 && n >= 256 * 1024 && z.letzterDownload === null, "abgebrochener Download (nach " + Math.round(n / 1024) + " KiB): „zuletzt heruntergeladen“ bleibt leer");
      ok((await fetch(W + t.url)).status === 403, "das Ticket gilt danach nicht noch einmal");
      await p.goto(W + "/#/lk/einstellungen");
      await card.locator("#sich-geladen").waitFor({ timeout: 20000 });
      ok(await card.locator("#sich-geladen").textContent() === "Zuletzt heruntergeladen: noch nie", "… auch in den Einstellungen: „noch nie“");
    }

    /* ---- „Sicherung herunterladen“ (ganz) ---- */
    // Playwright fängt den Download ab; scheitert er (z. B. 409 „läuft“, solange die Laufzeit den abgebrochenen Download noch abräumt), bis zu zweimal neu
    const herunterladen = async (sel, datei) => {
      const pfad = join(dl, datei);
      for (let i = 0; ; i++) {
        await p.waitForFunction((id) => { const b = document.querySelector(id); return b && !b.disabled && !b.hasAttribute("aria-busy"); }, sel, { timeout: 20000 });
        const [download] = await Promise.all([p.waitForEvent("download", { timeout: 60000 }), card.locator(sel).click()]);
        const fehler = await download.failure();
        if (fehler === null) { await download.saveAs(pfad); return { pfad, name: download.suggestedFilename(), fehler }; }
        if (i >= 2) return { pfad, name: download.suggestedFilename(), fehler };
        await sleep(3000);
      }
    };
    const ganz = await herunterladen("#sich-dl", "ganz.bin");
    ok(ganz.fehler === null && statSync(ganz.pfad).size > gross.length && !readFileSync(ganz.pfad).includes(gross.subarray(0, 4096)) && !readFileSync(ganz.pfad).includes(klein.subarray(0, 64)),
      "„Sicherung herunterladen“: Datei „" + ganz.name + "“ (" + Math.round(statSync(ganz.pfad).size / 1048576) + " MiB) – verschlüsselt (die Inhalte stehen nicht im Klartext darin)");
    await p.waitForFunction(() => /\(ganze Sicherung\)$/.test((document.getElementById("sich-geladen") || {}).textContent || ""), null, { timeout: 60000 });
    ok(!(await card.locator("#sich-neu").isDisabled()), "danach „Zuletzt heruntergeladen: … (ganze Sicherung)“ ohne Neuladen; „Nur Neues seit dem letzten Download“ frei");

    /* ---- Neues anlegen, dann „Nur Neues seit dem letzten Download“ ---- */
    const neuBytes = Buffer.from("Nachtrag zur Probe – Übung 2.\n".repeat(30));
    const e2 = await einheitMitDatei(T, W, token, { klass: "8B", title: "Sicherungsprobe Nachtrag", frage: "Was ist neu?", name: "Probe Nachtrag.txt", bytes: neuBytes, type: "text/plain" });
    ok(!!e2.file, "danach eine zweite erfundene Einheit mit Datei angelegt");
    const neues = await herunterladen("#sich-neu", "neues.bin");
    ok(neues.fehler === null && statSync(neues.pfad).size > 0 && statSync(neues.pfad).size < gross.length / 4,
      "„Nur Neues seit dem letzten Download“: Datei „" + neues.name + "“ (" + Math.round(statSync(neues.pfad).size / 1024) + " KiB) – ohne die große, unveränderte Datei");
    await p.waitForFunction(() => /\(nur Neues\)$/.test((document.getElementById("sich-geladen") || {}).textContent || ""), null, { timeout: 60000 });
    ok(true, "„Zuletzt heruntergeladen: … (nur Neues)“");
    await p.goto(W + "/#/lk");
    await p.locator("main .weekcal").waitFor(); await sleep(1500);
    ok(await p.locator('#sich-hinweise [data-hinweis="download"]').count() === 0, "Startseite: nach dem Download keine Erinnerung mehr");

    /* ---- Gestaltung: dunkel, iPad, Kennzeichnung „Testserver“ (nur mit <meta name="unterricks-instanz" content="test">) ---- */
    await p.goto(W + "/#/lk/einstellungen"); await card.locator("#sich-key").waitFor();
    ok(await p.evaluate(() => getComputedStyle(document.body, "::before").content) === "none", "Instanz „live“: kein Band „Testserver“");
    const band = () => p.evaluate(() => { const s = getComputedStyle(document.body, "::before"); return { content: s.content, bg: s.backgroundColor, color: s.color }; });
    await p.evaluate(() => { const m = document.createElement("meta"); m.name = "unterricks-instanz"; m.content = "test"; document.head.append(m); });
    const hell = await band();
    await p.emulateMedia({ colorScheme: "dark" });
    const dunkel = await band();
    await card.scrollIntoViewIfNeeded();
    await p.screenshot({ ...SHOT, path: join(OUT, "sicherung-dunkel.png") });
    await p.setViewportSize({ width: 820, height: 1180 });   // iPad hochkant
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "iPad (820 px): nichts breiter als der Bildschirm");
    await p.screenshot({ ...SHOT, path: join(OUT, "sicherung-ipad.png") });
    await p.emulateMedia({ colorScheme: "light" });
    ok(hell.content === '"Testserver"' && hell.bg === "rgb(19, 33, 59)" && hell.color === "rgb(255, 255, 255)" && dunkel.bg === "rgb(232, 237, 246)" && dunkel.color === "rgb(19, 33, 59)",
      "mit <meta name=\"unterricks-instanz\" content=\"test\">: Band „Testserver“ oben, hell Weiß auf Tinte, dunkel Tinte auf Hell");
    await ctx.close(); ctx = null;

    /* ---- Laufzeit beenden, wiederherstellen, vergleichen ---- */
    await A.stop();
    const { stelleKetteWieder, zaehle } = await import("../../server/sicherung/wiederherstellen.mjs");
    const quelle = await zaehle(daten);
    const wieder = await stelleKetteWieder({ dateien: [ganz.pfad, neues.pfad], schluessel, ziel });
    ok(JSON.stringify(wieder.zaehlungen) === JSON.stringify(quelle.zaehlungen) && wieder.pruefsumme === quelle.pruefsumme,
      "Kette aus ganzer Sicherung und „nur Neues“ wiederhergestellt: Zählungen und Prüfsumme gleich der Quelle (" + JSON.stringify(quelle.zaehlungen) + ")");
    const nachher = await zaehle(ziel);
    ok(JSON.stringify(nachher.zaehlungen) === JSON.stringify(quelle.zaehlungen) && nachher.pruefsumme === quelle.pruefsumme, "das wiederhergestellte Verzeichnis zählt sich selbst genauso");
    const anders = schluessel.slice(0, -2) + (schluessel.slice(-2) === "AA" ? "BB" : "AA");
    let abgewiesen = false;
    try { await stelleKetteWieder({ dateien: [ganz.pfad, neues.pfad], schluessel: anders, ziel: falsch }); } catch { abgewiesen = true; }
    ok(abgewiesen && readdirSync(falsch).length === 0, "ein falscher Schlüssel öffnet die Sicherung nicht und hinterlässt nichts");

    /* ---- dritte Laufzeit auf dem wiederhergestellten Verzeichnis: Anmeldung, Einheiten, Datei ---- */
    await C.start();
    ctx2 = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const q = await ctx2.newPage(); watch(q, "Wiederhergestellt");
    await q.goto(C.base + "/#/lehrkraft");
    await q.locator("#tu").waitFor({ timeout: 30000 });
    ok(await q.locator("#tp2").count() === 0, "wiederhergestellte Instanz: Anmeldung statt Ersteinrichtung");
    await q.fill("#tu", "Probe"); await q.fill("#tp", T_PW);
    await q.getByRole("button", { name: "Anmelden" }).click();
    await q.waitForFunction(() => location.hash === "#/lk" && !!document.querySelector("main .weekcal"), null, { timeout: 60000 });
    const T2 = api(C.base, await q.evaluate(() => localStorage.getItem("u.ttoken")));
    const units = [];   // die Liste gibt es je Fach und Klasse
    for (const k of ["8A", "8B"]) units.push(...(((await T2("GET", "/api/teacher/units?subject=powi&klass=" + k)).data || {}).units || []));
    ok(["Sicherungsprobe Wahlen", "Sicherungsprobe Nachtrag"].every((t) => units.some((u) => u.title === t)), "Anmeldung mit dem alten Passwort; beide erfundenen Einheiten sind da");
    const bytesOf = async (f) => { const l = await T2("POST", "/api/teacher/files/" + f.id + "/link", {}); return Buffer.from(await (await fetch(C.base + l.data.url)).arrayBuffer()); };
    ok(sha(await bytesOf(e1.file)) === sha(klein) && sha(await bytesOf(gr)) === sha(gross) && sha(await bytesOf(e2.file)) === sha(neuBytes),
      "die Dateien (aus der ganzen Sicherung und aus „nur Neues“) sind unverändert wiederhergestellt");
  } finally {
    if (ctx) await ctx.close().catch(() => {});
    if (ctx2) await ctx2.close().catch(() => {});
    await A.stop(); await C.stop();
    rmSync(tmp, { recursive: true, force: true });
  }
}
