// Paket 4.H7 B, D, E: Datenschutzhinweis und Impressum – Fristen im Text wie im Code, Angaben nur angemeldet änderbar, nie in der Testkopie, KI-Dienst beim Namen
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
register("data:text/javascript," + encodeURIComponent('export async function resolve(s, c, n) { return s === "cloudflare:workers" ? { url: "data:text/javascript," + ' +
  'encodeURIComponent("export class DurableObject {}"), shortCircuit: true } : n(s, c); }'));
const { fakeCtx } = await import("./fake-d1.mjs");
const worker = (await import("../../worker/index.js")).default;
const { datenschutzText, MISSING } = await import("../../public/datenschutz.js");
const { DEVICE_KEEP_MS, shareSince } = await import("../../worker/db.js"), { PRUEFWERT_MS } = await import("../../worker/live.js");
const { TRASH_DAYS } = await import("../../public/trashlib.js"), { VERFALL_MS } = await import("../../server/umzug/arten.mjs");
const { customWho } = await import("../../worker/ai.js"), { sha256Hex } = await import("../../worker/lib.js");
const { ENTSCHAERFEN } = await import("../../server/umzug/aufbau.mjs");

const DAY = 86400e3, IMPR = { name: "Erika Beispiel", street: "Musterweg 1", city: "12345 Musterstadt", email: "erika@example.org" };
const flat = (impr) => JSON.stringify(datenschutzText(impr));

test("Jede Frist im Text steht so im Code", () => {
  const t = flat(IMPR);
  assert.ok(t.includes("sonst " + Math.round(DEVICE_KEEP_MS / (365 * DAY / 12)) + " Monate nach der letzten Nutzung"));
  assert.ok(t.includes(PRUEFWERT_MS / 3600e3 + " Stunden nach der letzten Eingabe"));
  const tage = (Date.parse("2027-01-20") - Date.parse(shareSince(Date.parse("2027-01-20")))) / DAY;
  assert.ok(t.includes("sonst " + tage + " Tage nach der Sitzung"));
  assert.ok(t.includes('"' + TRASH_DAYS + " Tage, danach"));
  assert.ok(t.includes("Sie wird " + VERFALL_MS / DAY + " Tage nach dem letzten Auffrischen gelöscht"));
  const nacht = readFileSync(new URL("../../server/sicherung/nacht.mjs", import.meta.url), "utf8");
  assert.ok(t.includes("14 tägliche und 8 wöchentliche") && nacht.includes("wochen.size < 8") && /die 14 jüngsten/.test(nacht));
});

test("Ohne Angaben kein leerer Platzhalter; mit Angaben stehen sie im Impressum, in „Kurz gesagt“ und bei „Wer ist verantwortlich?“", () => {
  const leer = flat(null);
  assert.equal(leer.split(MISSING).length - 1, 3);
  assert.ok(!/undefined|\{Name\}|Verantwortlich ist \./.test(leer));
  assert.ok(flat(IMPR).includes("Verantwortlich ist Erika Beispiel.") && !flat(IMPR).includes(MISSING));
});

test("Impressum: öffentlich nur die vier Felder, ändern nur angemeldet, alle Pflicht, nicht in der Testkopie", async () => {
  const c = fakeCtx({ SETTINGS_SECRET: "nur-test-geheimnis-impressum" });
  const call = async (method, path, body, token) => {
    const res = await worker.fetch(new Request("https://unterricks.test" + path, { method, headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
      body: body ? JSON.stringify(body) : undefined }), c.env, { waitUntil() {} });
    return { status: res.status, data: await res.json() };
  };
  assert.deepEqual((await call("GET", "/api/impressum")).data.impressum, null);
  assert.equal((await call("PUT", "/api/teacher/impressum", IMPR)).status, 401);
  c.db.raw.prepare("INSERT INTO teacher_tokens(token_hash, device_hash, created_at, expires_at, last_used) VALUES(?, 'd', 1, 4e12, 1)").run(await sha256Hex("lk"));
  assert.equal((await call("PUT", "/api/teacher/impressum", { ...IMPR, city: " " }, "lk")).status, 400);
  assert.equal((await call("PUT", "/api/teacher/impressum", { ...IMPR, email: "kein" }, "lk")).status, 400);
  assert.equal((await call("PUT", "/api/teacher/impressum", { ...IMPR, fremd: "x" }, "lk")).status, 200);
  assert.deepEqual((await call("GET", "/api/impressum")).data.impressum, IMPR);
  assert.ok(!ENTSCHAERFEN.settingsErlaubt.includes("impressum"));
});

test("Der eigene KI-Dienst beim Namen: OVHcloud an seiner Adresse, sonst mit Servernamen", () => {
  assert.equal(customWho("https://oai.endpoints.kepler.ai.cloud.ovh.net/v1"), "OVHcloud (Frankreich, EU)");
  assert.match(customWho("https://ki.example.org/v1"), /^ein weiterer KI-Dienst, .* \(ki\.example\.org\)$/);
  assert.doesNotMatch(customWho("https://ovh.net.example.org/v1"), /OVHcloud/);
  assert.doesNotMatch(readFileSync(new URL("../../public/app.js", import.meta.url), "utf8"), /kostenlosen KI-Dienst/);
});
