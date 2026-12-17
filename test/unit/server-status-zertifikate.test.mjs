// Statusseite, Zertifikate (Hotfix zu 1.H6): Das Caddyfile legt den Speicher mit „storage file_system <caddyDaten>“ fest – die Zertifikate liegen
// unter <caddyDaten>/certificates/<Aussteller>/<Name>/<Name>.crt. Die Statusseite suchte im Unterordner „caddy“ und zeigte auf dem Server für
// jeden Namen „noch keines“, obwohl Caddy Zertifikate hatte. Geprüft wird die Suche am Ort, den das Caddyfile wirklich festlegt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, symlinkSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { X509Certificate } from "node:crypto";
import { zertifikate, leseFremd, leseFremdRoh, ZERTIFIKAT_MAX, EINTRAEGE_MAX, AUSSTELLER_MAX } from "../../server/status/schreiben.mjs";
import { caddyfile } from "../../server/system/caddy.mjs";
import { pfade } from "../../server/system/pfade.mjs";

// selbst ausgestelltes Wegwerf-Zertifikat für den erfundenen Namen „erfunden.invalid“ (nur der öffentliche Teil), gültig bis 2126
const PEM = `-----BEGIN CERTIFICATE-----
MIIBjTCCATOgAwIBAgIUUTxMaF65648DgG+dYwmSIX7N5pMwCgYIKoZIzj0EAwIw
GzEZMBcGA1UEAwwQZXJmdW5kZW4uaW52YWxpZDAgFw0yNjEyMTYxMDA3NTRaGA8y
MTI2MTEyMjEwMDc1NFowGzEZMBcGA1UEAwwQZXJmdW5kZW4uaW52YWxpZDBZMBMG
ByqGSM49AgEGCCqGSM49AwEHA0IABN9YQIYpezRgl3gT3QYISvF5c3KUZ1u1nwMV
UGmCmXUBqTgwfO+j4GhCcHvuMxh3nSBE1F7exarN0J6xzxNs0XmjUzBRMB0GA1Ud
DgQWBBRrzttGTcof3aks3xxN6hl/YHgsgTAfBgNVHSMEGDAWgBRrzttGTcof3aks
3xxN6hl/YHgsgTAPBgNVHRMBAf8EBTADAQH/MAoGCCqGSM49BAMCA0gAMEUCIHir
F7i2Er/7Vo6Xz+u/iqoGT00oyx6GO9lNdDk6AY+DAiEAxIONJXvLNesuxoPPdJLd
dAGIwS2y0TFnlSFizT/Ja0c=
-----END CERTIFICATE-----
`;
const ABLAUF = Date.parse(new X509Certificate(PEM).validTo);

test("Zertifikate: gesucht wird dort, wo das Caddyfile den Speicher festlegt (<caddyDaten>/certificates/<Aussteller>/<Name>/<Name>.crt)", () => {
  const w = mkdtempSync(join(tmpdir(), "uk-zert-"));
  try {
    const P = pfade(w);
    // der Ort im Caddyfile und der Ort der Suche gehören zusammen
    assert.ok(caddyfile({ namen: new Set(["test.unterricks.de"]), P }).includes("\tstorage file_system " + P.caddyDaten + "\n"));
    const lege = (...teile) => { const p = join(P.caddyDaten, ...teile); mkdirSync(join(p, ".."), { recursive: true }); writeFileSync(p, PEM); };
    lege("certificates", "acme-v02.api.letsencrypt.org-directory", "test.unterricks.de", "test.unterricks.de.crt");
    // daneben legt Caddy einen Ordner „caddy“ für anderes an – ein Zertifikat dort zählt nicht
    lege("caddy", "certificates", "acme-v02.api.letsencrypt.org-directory", "unterricks.de", "unterricks.de.crt");
    assert.ok(Number.isFinite(ABLAUF) && ABLAUF > Date.parse("2100-01-01"));
    assert.deepEqual(zertifikate(P.caddyDaten, ["test.unterricks.de", "unterricks.de", "system.unterricks.de"]), [
      { name: "test.unterricks.de", ablauf: ABLAUF }, { name: "unterricks.de", ablauf: null }, { name: "system.unterricks.de", ablauf: null },
    ]);
  } finally { rmSync(w, { recursive: true, force: true }); }
});

test("Zertifikate: ohne Speicher von Caddy oder mit einer unlesbaren Datei → „noch keines“ (kein Fehler)", () => {
  const w = mkdtempSync(join(tmpdir(), "uk-zert-"));
  try {
    assert.deepEqual(zertifikate(join(w, "fehlt"), ["test.unterricks.de"]), [{ name: "test.unterricks.de", ablauf: null }]);
    const ordner = join(w, "certificates", "acme-v02.api.letsencrypt.org-directory", "test.unterricks.de");
    mkdirSync(ordner, { recursive: true });
    writeFileSync(join(ordner, "test.unterricks.de.crt"), "kein Zertifikat\n");
    assert.deepEqual(zertifikate(w, ["test.unterricks.de"]), [{ name: "test.unterricks.de", ablauf: null }]);
  } finally { rmSync(w, { recursive: true, force: true }); }
});

// Soll aus der Sicherheitsprüfung von #24: der Ordner gehört uk-caddy, gelesen wird als root. Ein übernommener Caddy darf Ausrollen und Statusseite
// weder anhalten (Pipe) noch mit einer riesigen Datei ausbremsen, und über Verweise nichts außerhalb seines Ordners lesen lassen.
test("Zertifikate: Pipe, Verweis, übergroße Datei und „certificates“ als Datei → „noch keines“, ohne zu warten oder abzubrechen", () => {
  const w = mkdtempSync(join(tmpdir(), "uk-zert-"));
  try {
    const name = "test.unterricks.de", aus = "acme-v02.api.letsencrypt.org-directory";
    const ordner = join(w, "certificates", aus, name);
    mkdirSync(ordner, { recursive: true });
    // Pipe statt Datei: ohne O_NONBLOCK bliebe das Lesen hier für immer stehen
    const mk = spawnSync("mkfifo", [join(ordner, name + ".crt")]);
    if (mk.status === 0) assert.deepEqual(zertifikate(w, [name]), [{ name, ablauf: null }]);
    rmSync(join(ordner, name + ".crt"), { force: true });
    // Verweis auf ein gültiges Zertifikat außerhalb: wird nicht verfolgt
    const draussen = join(w, "draussen.crt"); writeFileSync(draussen, PEM);
    symlinkSync(draussen, join(ordner, name + ".crt"));
    assert.deepEqual(zertifikate(w, [name]), [{ name, ablauf: null }]);
    rmSync(join(ordner, name + ".crt"));
    // Ordner des Namens als Verweis: wird nicht verfolgt
    rmSync(ordner, { recursive: true }); mkdirSync(join(w, "anderswo"));
    writeFileSync(join(w, "anderswo", name + ".crt"), PEM);
    symlinkSync(join(w, "anderswo"), ordner);
    assert.deepEqual(zertifikate(w, [name]), [{ name, ablauf: null }]);
    rmSync(ordner);
    // übergroße Datei (über ZERTIFIKAT_MAX): nicht gelesen
    mkdirSync(ordner);
    writeFileSync(join(ordner, name + ".crt"), PEM + "x".repeat(ZERTIFIKAT_MAX));
    assert.deepEqual(zertifikate(w, [name]), [{ name, ablauf: null }]);
    // gültige Datei: gefunden
    writeFileSync(join(ordner, name + ".crt"), PEM);
    assert.deepEqual(zertifikate(w, [name]), [{ name, ablauf: ABLAUF }]);
    // „certificates“ als Datei bzw. als Verweis auf einen Ordner mit Zertifikaten: „noch keines“
    rmSync(join(w, "certificates"), { recursive: true });
    writeFileSync(join(w, "certificates"), "keine Liste");
    assert.deepEqual(zertifikate(w, [name]), [{ name, ablauf: null }]);
    rmSync(join(w, "certificates"));
    mkdirSync(join(w, "echt", aus, name), { recursive: true }); writeFileSync(join(w, "echt", aus, name, name + ".crt"), PEM);
    symlinkSync(join(w, "echt"), join(w, "certificates"));
    assert.deepEqual(zertifikate(w, [name]), [{ name, ablauf: null }]);
  } finally { rmSync(w, { recursive: true, force: true }); }
});

test("leseFremd: der Puffer folgt der Größe der Datei, nicht der Obergrenze; Datei über der Grenze → null", () => {
  const w = mkdtempSync(join(tmpdir(), "uk-fremd-"));
  try {
    writeFileSync(join(w, "a.json"), JSON.stringify({ zeit: 1 }));
    // 512 MiB als Grenze: würde der Puffer in Größe der Grenze angelegt, kostete jeder Aufruf so viel Speicher
    const vorher = process.memoryUsage().arrayBuffers;
    for (let i = 0; i < 20; i++) assert.deepEqual(leseFremd(join(w, "a.json"), 512 * 1024 ** 2), { zeit: 1 });
    assert.ok(process.memoryUsage().arrayBuffers - vorher < 64 * 1024 ** 2, "kein Puffer in Größe der Obergrenze");
    assert.equal(leseFremd(join(w, "a.json"), 5), null);
    assert.equal(leseFremdRoh(join(w, "fehlt"), 10), null);
  } finally { rmSync(w, { recursive: true, force: true }); }
});

test("zertifikate: sehr viele Einträge im Ordner der Zertifikate – gelesen wird nur bis zur Obergrenze, kein Abbruch", () => {
  const w = mkdtempSync(join(tmpdir(), "uk-zert-viele-"));
  try {
    assert.ok(EINTRAEGE_MAX >= AUSSTELLER_MAX);
    mkdirSync(join(w, "certificates"), { recursive: true });
    for (let i = 0; i < EINTRAEGE_MAX * 3; i++) writeFileSync(join(w, "certificates", "datei-" + i), "");
    for (let i = 0; i < 5; i++) mkdirSync(join(w, "certificates", "aussteller-" + i));
    const t0 = Date.now();
    assert.deepEqual(zertifikate(w, ["test.unterricks.de"]), [{ name: "test.unterricks.de", ablauf: null }]);
    assert.ok(Date.now() - t0 < 2000);
  } finally { rmSync(w, { recursive: true, force: true }); }
});
