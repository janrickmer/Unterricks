// Wächter (Paket 1.H6): bei simuliertem Ausfall genau ein Issue (auch über mehrere Läufe), bei Erholung geschlossen; das Protokoll enthält
// nur Namen und Statuscodes; veraltete Statusseite zählt als Ausfall.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { waechter, pruefeZiele, TITEL, TEXT } from "../../server/waechter/waechter.mjs";

const JETZT = Date.parse("2027-01-15T08:00:00Z");
function netz(zustand) {
  return async (url) => {
    if (zustand.aus) throw new Error("ECONNREFUSED 203.0.113.9:443 geheim");
    if (url.endsWith("/api/health")) return { status: zustand.health ?? 200 };
    if (url.endsWith("/status/status.json")) return { status: 200, json: async () => ({ erzeugt: zustand.erzeugt ?? JETZT - 60e3, geheim: "x", ...(zustand.dienste ? { dienste: zustand.dienste } : {}) }) };
    return { status: 404 };
  };
}
function issues() {
  const liste = []; let n = 0;
  return { liste, offene: async () => liste.filter((i) => i.state === "open"), oeffne: async (title, body) => { liste.push({ number: ++n, title, body, state: "open", user: { login: "github-actions[bot]" } }); },
    schliesse: async (nr) => { liste.find((i) => i.number === nr).state = "closed"; } };
}

test("Ausfall → genau ein Issue; Erholung → geschlossen; Protokoll nur Namen und Statuscodes", async () => {
  const z = { aus: true }, api = issues(), log = [];
  const lauf = () => waechter({ ziele: ["test.unterricks.de"], api, holen: netz(z), jetzt: JETZT, log: (x) => log.push(x) });
  assert.equal(await lauf(), "geöffnet");
  assert.equal(await lauf(), "unverändert");
  z.aus = false; z.health = 502;
  assert.equal(await lauf(), "unverändert");
  assert.equal(api.liste.filter((i) => i.state === "open").length, 1);
  assert.deepEqual([api.liste[0].title, api.liste[0].body], [TITEL, TEXT]);
  z.health = 200;
  assert.equal(await lauf(), "geschlossen");
  assert.equal(api.liste.filter((i) => i.state === "open").length, 0);
  // fremdes offenes Issue bleibt unberührt
  api.liste.push({ number: 99, title: "Etwas anderes", state: "open" });
  assert.equal(await lauf(), "unverändert"); assert.equal(api.liste.find((i) => i.number === 99).state, "open");
  // ein fremdes Issue mit demselben Titel unterdrückt die eigene Meldung nicht und wird nicht geschlossen
  api.liste.push({ number: 98, title: TITEL, state: "open", user: { login: "jemand-fremdes" } });
  z.aus = true;
  assert.equal(await lauf(), "geöffnet");
  z.aus = false;
  assert.equal(await lauf(), "geschlossen"); assert.equal(api.liste.find((i) => i.number === 98).state, "open");
  for (const zeile of log) assert.match(zeile, /^(test\.unterricks\.de \/(api\/health|status\/status\.json) (\d{3}|keine Antwort)( aktuell| veraltet)?|Issue geöffnet|Issue geschlossen|alles in Ordnung|Issue ist schon offen)$/, zeile);
  assert.ok(!log.join("\n").includes("203.0.113.9") && !log.join("\n").includes("geheim"));
});

test("veraltete Statusseite zählt als Ausfall", async () => {
  const r = await pruefeZiele({ ziele: ["test.unterricks.de"], holen: netz({ erzeugt: JETZT - 61 * 60e3 }), jetzt: JETZT });
  assert.equal(r.ok, false); assert.ok(r.zeilen.includes("test.unterricks.de /status/status.json 200 veraltet"));
  assert.equal((await pruefeZiele({ ziele: ["test.unterricks.de"], holen: netz({}), jetzt: JETZT })).ok, true);
  // ein langer Lauf des Ausrollens (Systemebene, Lasttest) ist kein Ausfall
  assert.equal((await pruefeZiele({ ziele: ["test.unterricks.de"], holen: netz({ erzeugt: JETZT - 45 * 60e3 }), jetzt: JETZT })).ok, true);
  await assert.rejects(pruefeZiele({ ziele: ["x/../y"], holen: netz({}), jetzt: JETZT }));
});

test("Dienste: inaktive Einheit oder nicht antwortende Instanz zählt als Ausfall – das Protokoll nennt keine Einheiten", async () => {
  const z = (d) => pruefeZiele({ ziele: ["test.unterricks.de"], holen: netz({ dienste: d }), jetzt: JETZT });
  const gut = await z({ zeit: JETZT, inaktiv: null, antwort: { live: true, test: true } });
  assert.equal(gut.ok, true); assert.ok(gut.zeilen.includes("test.unterricks.de Dienste in Ordnung"));
  for (const d of [{ zeit: JETZT, inaktiv: ["unterricks-live.service"], antwort: { live: true, test: true } }, { zeit: JETZT, inaktiv: null, antwort: { live: false, test: true } },
    { zeit: JETZT, inaktiv: null, antwort: { live: true, test: false } }]) {
    const r = await z(d);
    assert.equal(r.ok, false); assert.ok(r.zeilen.includes("test.unterricks.de Dienste nicht in Ordnung"));
    assert.ok(!r.zeilen.join("\n").includes("unterricks-live"));
  }
  // frische Statusseite (z. B. von der Sicherung erneuert), aber altes Feld: ein Stillstand des Ausrollens fällt trotzdem auf
  const alt1 = await z({ zeit: JETZT - 61 * 60e3, inaktiv: null, antwort: { live: true, test: true } });
  assert.equal(alt1.ok, false); assert.ok(alt1.zeilen.includes("test.unterricks.de Dienste veraltet"));
  assert.equal((await z({ inaktiv: null, antwort: { live: true, test: true } })).ok, false);
  assert.equal((await z({ zeit: JETZT - 45 * 60e3, inaktiv: null, antwort: { live: true, test: true } })).ok, true);
  // ältere Statusseite ohne das Feld: kein Urteil, keine Zeile
  const alt = await pruefeZiele({ ziele: ["test.unterricks.de"], holen: netz({}), jetzt: JETZT });
  assert.equal(alt.ok, true); assert.ok(!alt.zeilen.some((x) => x.includes("Dienste")));
});

test("Workflow: alle 30 Minuten, nur Leserechte plus Issues, keine Geheimnisse", () => {
  const t = readFileSync(new URL("../../.github/workflows/waechter.yml", import.meta.url), "utf8");
  assert.match(t, /cron: "\*\/30 \* \* \* \*"/);
  assert.match(t, /permissions:\n  contents: read\n  issues: write\n\n/);
  assert.ok(!/secrets\./.test(t));
  const k = JSON.parse(readFileSync(new URL("../../server/waechter/ziele.json", import.meta.url), "utf8"));
  assert.deepEqual(k.ziele, ["unterricks.de", "test.unterricks.de"], "seit dem Umschalten (2.H1) beide Namen");
});
