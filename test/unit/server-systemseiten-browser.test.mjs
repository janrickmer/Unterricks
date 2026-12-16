// Systemseiten mit einem echten Browser (Hotfix zu 1.H6). Auf dem echten Server wies die Freigabe-Seite jede Eingabe ab („Diese Anfrage kommt nicht
// von der Seite selbst“): Mit „Referrer-Policy: no-referrer“ schickt jeder Browser beim Absenden eines Formulars „Origin: null“ – auch von der Seite
// selbst. Die übrigen Tests senden mit fetch und selbst gesetztem Origin und konnten das nicht sehen. Hier füllt ein echtes Chromium die Formulare
// aus und sendet sie ab; Origin und Sec-Fetch-Site setzt der Browser. Dazu eine fremde Seite (anderer Port = anderer Ursprung unter demselben
// Rechnernamen, so wie test.unterricks.de neben system.unterricks.de liegt): Ihr Formular an die Systemseite wird abgewiesen.
// Alles gegen Wegwerf-Verzeichnisse, erfundene Daten.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync, mkdirSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createServer } from "node:http";
import { erzeugeDienst } from "../../server/freigabe/dienst.mjs";
import { hasheCode, erzeugeCode } from "../../server/freigabe/geheim.mjs";
import { pfade } from "../../server/system/pfade.mjs";

// wie im Test des Drucker-Dienstes: in der CI und in Cloud-Sitzungen ist Chromium Pflicht
const PFLICHT = !!(process.env.CI || process.env.GITHUB_ACTIONS || process.env.CCR_AGENT_PROXY_ENABLED || process.env.CLAUDE_CODE_SESSION_ID);
const pc = await import("playwright-core");
let chromiumPfad = process.env.DRUCK_CHROMIUM || "";
if (!chromiumPfad) { try { const p = pc.chromium.executablePath(); if (existsSync(p)) chromiumPfad = p; } catch {} }
if (!chromiumPfad && existsSync("/opt/pw-browsers/chromium")) chromiumPfad = "/opt/pw-browsers/chromium";
const skip = !chromiumPfad && !PFLICHT ? "Chromium fehlt (nur außerhalb von CI und Cloud-Sitzungen erlaubt)" : false;

const STAND = "a".repeat(40);
const PASSWORT = "Ein-erfundenes-Passwort";
const gesehen = [];   // was der Browser beim Absenden wirklich schickt
const verweise = [];  // Referer, mit dem der Browser von der Systemseite aus etwas abruft: { ziel, referer }
let wurzel, P, code, server, fremd, browser, basis, fremdBasis;

before(async () => {
  if (skip) return;
  wurzel = mkdtempSync(join(tmpdir(), "uk-sysbrowser-"));
  P = pfade(wurzel);
  mkdirSync(P.systemDienst, { recursive: true });
  mkdirSync(join(P.sockets, "oeffner"), { recursive: true });
  code = erzeugeCode();
  writeFileSync(join(P.systemDienst, "systemcode.json"), JSON.stringify(hasheCode(code)));
  writeFileSync(join(P.systemDienst, "wartend.json"), JSON.stringify({ stand: STAND, systemebene: false, auftraege: [], freigegeben: "b".repeat(40) }));
  let dienst = null;
  server = createServer((req, res) => {
    if (req.method === "POST") gesehen.push({ pfad: req.url, origin: req.headers.origin, site: req.headers["sec-fetch-site"] });
    if (req.url === "/freigabe/stil.css") verweise.push({ ziel: "eigen", referer: req.headers.referer });
    dienst(req, res);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  basis = "http://127.0.0.1:" + server.address().port;
  dienst = erzeugeDienst({ P, oeffnerSocket: join(P.sockets, "oeffner", "oeffner.sock"), ursprung: basis, log() {} });
  // fremde Seite: kennt in diesem Test sogar den Systemcode; mit „?ohne=1“ trägt sie „no-referrer“, der Browser schickt dann „Origin: null“
  fremd = createServer((req, res) => {
    if (req.url === "/ziel") { verweise.push({ ziel: "fremd", referer: req.headers.referer }); res.writeHead(200, { "content-type": "text/plain" }); return res.end("fremdes Ziel"); }
    const kopf = { "content-type": "text/html; charset=utf-8" };
    if (new URL(req.url, "http://x").searchParams.get("ohne") === "1") kopf["referrer-policy"] = "no-referrer";
    res.writeHead(200, kopf);
    res.end("<!doctype html><title>fremd</title><form method=\"post\" action=\"" + basis + "/freigabe/passwort\"><input name=\"systemcode\" value=\"" + code + "\">" +
      "<input name=\"passwort\" value=\"" + PASSWORT + "\"><input name=\"passwort2\" value=\"" + PASSWORT + "\"><button type=\"submit\">los</button></form>");
  });
  await new Promise((r) => fremd.listen(0, "127.0.0.1", r));
  fremdBasis = "http://127.0.0.1:" + fremd.address().port;
  browser = await pc.chromium.launch(chromiumPfad ? { executablePath: chromiumPfad } : {});
});
after(async () => { await browser?.close(); server?.close(); fremd?.close(); if (wurzel) rmSync(wurzel, { recursive: true, force: true }); });

test("echter Browser: das Formular einer fremden Seite wird abgewiesen – mit genanntem Ursprung und mit „Origin: null“", { skip, timeout: 120000 }, async () => {
  const seite = await browser.newPage();
  try {
    for (const [zusatz, origin] of [["", fremdBasis], ["?ohne=1", "null"]]) {
      const vorher = gesehen.length;
      await seite.goto(fremdBasis + "/" + zusatz);
      const [antwort] = await Promise.all([seite.waitForNavigation(), seite.locator("button[type=submit]").click()]);
      assert.equal(antwort.status(), 403, "fremde Seite" + zusatz);
      assert.match(await seite.locator("body").innerText(), /nicht von der Seite selbst/);
      assert.deepEqual(gesehen.slice(vorher).map((g) => [g.pfad, g.origin]), [["/freigabe/passwort", origin]]);
      assert.notEqual(gesehen.at(-1).site, "same-origin");
    }
    assert.ok(!existsSync(join(P.systemEigen, "passwort.json")), "die fremde Seite hat nichts festgelegt – trotz richtigem Systemcode");
  } finally { await seite.close(); }
});

test("echter Browser: die Systemseite nennt sich nur sich selbst – eine fremde Seite erfährt beim Wechsel dorthin nichts", { skip, timeout: 120000 }, async () => {
  const seite = await browser.newPage();
  try {
    const vorher = verweise.length;
    await seite.goto(basis + "/freigabe/");   // lädt ihr Stilblatt von sich selbst
    await Promise.all([seite.waitForNavigation(), seite.evaluate((ziel) => { location.href = ziel; }, fremdBasis + "/ziel")]);
    assert.equal(await seite.locator("body").innerText(), "fremdes Ziel");
    // „same-origin“: an sich selbst mit Referer, nach außen ohne – auch nicht nur mit dem Ursprung (das wäre die Voreinstellung der Browser)
    assert.deepEqual(verweise.slice(vorher), [{ ziel: "eigen", referer: basis + "/freigabe/" }, { ziel: "fremd", referer: undefined }]);
  } finally { await seite.close(); }
});

test("echter Browser: Freigabe-Passwort festlegen und den wartenden Stand bestätigen – die Formulare der eigenen Seite kommen an", { skip, timeout: 120000 }, async () => {
  const seite = await browser.newPage();
  try {
    const vorher = gesehen.length;
    await seite.goto(basis + "/freigabe/");
    const festlegen = seite.locator("form[action=\"/freigabe/passwort\"]");
    await festlegen.locator("input[name=systemcode]").fill(code);
    await festlegen.locator("input[name=passwort]").fill(PASSWORT);
    await festlegen.locator("input[name=passwort2]").fill(PASSWORT);
    let [antwort] = await Promise.all([seite.waitForNavigation(), festlegen.locator("button[type=submit]").click()]);
    assert.equal(antwort.status(), 200, await seite.locator("body").innerText());
    assert.match(await seite.locator("body").innerText(), /Das Freigabe-Passwort ist festgelegt\./);
    assert.ok(existsSync(join(P.systemEigen, "passwort.json")));
    // die Antwort zeigt jetzt den wartenden Stand: mit dem neuen Passwort bestätigen
    const bestaetigen = seite.locator("form[action=\"/freigabe/bestaetigen\"]");
    await bestaetigen.locator("input[type=password]").fill(PASSWORT);
    [antwort] = await Promise.all([seite.waitForNavigation(), bestaetigen.locator("button[type=submit]").click()]);
    assert.equal(antwort.status(), 200, await seite.locator("body").innerText());
    assert.match(await seite.locator("body").innerText(), /ist freigegeben/);
    assert.equal(readdirSync(P.vermerke).length, 1, "genau ein Vermerk");
    // der Browser hat den eigenen Ursprung genannt, nicht „null“
    assert.deepEqual(gesehen.slice(vorher), [{ pfad: "/freigabe/passwort", origin: basis, site: "same-origin" }, { pfad: "/freigabe/bestaetigen", origin: basis, site: "same-origin" }]);
  } finally { await seite.close(); }
});

test("echter Browser: auch die Wiederherstellungs-Seite kommt an – „Schlüssel prüfen“ scheitert am Schlüssel, nicht am Ursprung", { skip, timeout: 120000 }, async () => {
  assert.ok(existsSync(join(P.systemEigen, "passwort.json")), "der Test davor hat das Freigabe-Passwort festgelegt");
  const seite = await browser.newPage();
  try {
    const vorher = gesehen.length;
    await seite.goto(basis + "/wiederherstellung/");
    const pruefen = seite.locator("form[action=\"/wiederherstellung/pruefen\"]");
    await pruefen.locator("input[name=passwort]").fill(PASSWORT);
    await pruefen.locator("[name=schluessel]").fill("UKS1-kein-echter-Schluessel");
    const [antwort] = await Promise.all([seite.waitForNavigation(), pruefen.locator("button[type=submit]").click()]);
    const text = await seite.locator("body").innerText();
    // das richtige Passwort, ein unbrauchbarer Schlüssel: Die Anfrage ist durch die Ursprungsprüfung und die Anmeldung gekommen (kein Fehlversuch)
    assert.equal(antwort.status(), 400, text);
    assert.match(text, /Der Wiederherstellungsschlüssel ist ungültig/);
    assert.ok(!/nicht von der Seite selbst/.test(text));
    assert.deepEqual(gesehen.slice(vorher), [{ pfad: "/wiederherstellung/pruefen", origin: basis, site: "same-origin" }]);
  } finally { await seite.close(); }
});
