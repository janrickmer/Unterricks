// fbdraw.test.mjs – Zeichnung im Feibeitsblatt (Wunsch der Lehrkraft vom 29.11.2026): Die Antwortart „foto“ nimmt im Feibeitsblatt genau ein Bild –
// ein Foto bzw. einen Screenshot oder eine Zeichnung, die die Schüler:innen direkt im Feibeitsblatt auf einer weißen Fläche anfertigen. Unterricks
// legt die Aufgabe unverändert als {type:"photo"} an; die planende KI und die Werkzeugbeschreibung kennen beide Wege.
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
register("data:text/javascript," + encodeURIComponent('export async function resolve(s, c, n) { return s === "cloudflare:workers" ? { url: "data:text/javascript,export class DurableObject {}", shortCircuit: true } : n(s, c); }'));
const S = await import("../../public/shared.js");
const { claudeSelbstlernPrompt } = await import("../../public/selbstlern.js");
const { fakeCtx } = await import("./fake-d1.mjs");
const { routeMcp } = await import("../../worker/mcp.js");
const { sha256Hex } = await import("../../worker/lib.js");
const { setSetting } = await import("../../worker/db.js");
const { FbClient } = await import("../../public/fbclient.js");

test("Zeichnung: der Satz für die Planung nennt Foto bzw. Screenshot und die Zeichnung direkt im Feibeitsblatt – genau ein Bild, nie an die KI", () => {
  for (const t of [S.FB_IMAGE_PLAN, S.FB_IMAGE_HINT]) {
    assert.match(t, /„foto“/);
    assert.match(t, /genau ein Bild/);
    assert.match(t, /Screenshot/);
    assert.match(t, /Zeichnung/);
    assert.match(t, /Schaubild/);
    assert.match(t, /direkt im Feibeitsblatt/);
    assert.match(t, /nie an eine KI/);
    assert.doesNotMatch(t, /Auftrag an die KI|ki_auftrag/, "Nachtrag 67");
    assert.match(t, /höchstens 3/);
  }
  assert.match(S.FB_IMAGE_PLAN, /Finger oder einem Stift, am Laptop mit der Maus/);
  assert.ok(!S.FEIBEITSBLATT_INFO.includes("Zeichnung"), "FEIBEITSBLATT_INFO bleibt unverändert (steht in vielen Prompts)");
});

test("Zeichnung: Selbstlern-Prompt und propose_feibeitsblatt (antwort) nennen beide Wege", async () => {
  assert.ok(claudeSelbstlernPrompt({ lessonId: "a".repeat(16), subject: "powi", klass: "8B", lesson: { title: "x" } }).includes(S.FB_IMAGE_HINT));
  const c = fakeCtx({ SETTINGS_SECRET: "nur-test-geheimnis-1234" });
  await setSetting(c.db, "mcp", { hash: await sha256Hex("mcp|geheim"), createdAt: 1 });
  const req = new Request("https://unterricks.test/mcp/geheim", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) });
  const tools = (await (await routeMcp({ ...c, request: req, ip: "1.2.3.4", waitUntil: () => {} }, "geheim")).json()).result.tools;
  const pf = tools.find((x) => x.name === "propose_feibeitsblatt"), task = pf.inputSchema.properties.aufgaben.items.properties;
  assert.ok(task.antwort.description.includes(S.FB_IMAGE_HINT));
  assert.deepEqual(task.antwort.oneOf[0], { type: "string", enum: ["text", "foto"] }, "die Antwortart bleibt „foto“");
});

test("Zeichnung: ein Entwurf mit „foto“ wird unverändert eine Foto-Aufgabe {type:\"photo\"} ohne Auftrag an die KI – das Feibeitsblatt bietet dort Foto und Zeichnung an", async () => {
  const d = S.normalizeFbDraft({ titel: "Wasserkreislauf", aufgaben: [{ text: "Zeichne ein Schaubild zum Wasserkreislauf.", antwort: "foto", ki_auftrag: "wird verworfen" },
    { text: "Erkläre es.", ki_auftrag: "Achte auf Verdunstung." }] }, { fromAi: true });
  assert.deepEqual(d.tasks[0].answer, { type: "photo" });
  assert.equal(d.tasks[0].solution, "");
  const real = globalThis.fetch; let sent = null;
  globalThis.fetch = async (url, init) => { sent = JSON.parse(init.body); return new Response(JSON.stringify({ ok: true, code: "ABC234" }), { status: 200 }); };
  const c = new FbClient("https://fb.example"); c.authKey = "k"; c.priv = {};
  try {
    await c.createSheet({ title: d.title, tasks: d.tasks });
  } finally { globalThis.fetch = real; }
  assert.deepEqual(sent.tasks[0].answer, { type: "photo" });
  assert.equal(sent.tasks[0].solution, "");
});
