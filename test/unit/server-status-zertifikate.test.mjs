// Statusseite, Zertifikate (Hotfix zu 1.H6): Das Caddyfile legt den Speicher mit „storage file_system <caddyDaten>“ fest – die Zertifikate liegen
// unter <caddyDaten>/certificates/<Aussteller>/<Name>/<Name>.crt. Die Statusseite suchte im Unterordner „caddy“ und zeigte auf dem Server für
// jeden Namen „noch keines“, obwohl Caddy Zertifikate hatte. Geprüft wird die Suche am Ort, den das Caddyfile wirklich festlegt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { X509Certificate } from "node:crypto";
import { zertifikate } from "../../server/status/schreiben.mjs";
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
