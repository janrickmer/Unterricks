// Nachtrag 57: Seite einer Lerngruppe – welche Einheit ist aktuell (aufgeklappt), Zeitraum einer Einheit, Karten und Link-Knopf mit Auswahl der Einheit.
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
const { installDom, stubs } = await import("./fake-dom.mjs");
register(stubs);
const D = installDom({ hash: "#/lk" });
const UG = await import("../../public/unitgroup.js");

const U = (id, params = {}, createdAt = 0, title = "Einheit " + id) => ({ id, title, params, createdAt, status: "geplant", rows: [] });
const L = (unitId, date) => ({ unitId, date, id: unitId + date });

test("Zeitraum: erste bis letzte Sitzung, sonst Rahmendaten; ohne Termin null", () => {
  assert.deepEqual(UG.unitRange(U("a"), [L("a", "2026-11-20"), L("a", "2026-11-05"), L("b", "2026-10-01")]), { from: "2026-11-05", to: "2026-11-20" });
  assert.deepEqual(UG.unitRange(U("a", { start: "2026-09-01", end: "2026-10-15" }), []), { from: "2026-09-01", to: "2026-10-15" });
  assert.deepEqual(UG.unitRange(U("a", { start: "2026-09-01" }), []), { from: "2026-09-01", to: "2026-09-01" });
  assert.deepEqual(UG.unitRange(U("a"), [{ unitId: "a", date: null }]), { from: null, to: null });
});

test("aktuelle Einheit: heute im Zeitraum, sonst die nächste, sonst die erste ohne Termin, alle vorbei → null", () => {
  const units = [U("old"), U("now"), U("next"), U("later")];
  const ls = [L("old", "2026-09-01"), L("old", "2026-10-01"), L("now", "2026-11-01"), L("now", "2026-12-10"), L("next", "2027-01-10"), L("later", "2027-03-01")];
  assert.equal(UG.currentUnitId(units, ls, "2026-11-29"), "now");
  assert.equal(UG.currentUnitId(units, ls, "2026-12-10"), "now", "letzter Tag zählt noch");
  // Ferien zwischen zwei Einheiten: die als Nächstes beginnende
  assert.equal(UG.currentUnitId(units, ls, "2026-12-20"), "next");
  assert.equal(UG.currentUnitId(units, ls, "2027-02-01"), "later");
  // alles vorbei: keine aktuelle Einheit
  assert.equal(UG.currentUnitId(units, ls, "2027-06-01"), null);
  // überschneiden sich zwei: die zuletzt begonnene
  assert.equal(UG.currentUnitId([U("x"), U("y")], [L("x", "2026-11-01"), L("x", "2026-12-20"), L("y", "2026-11-20"), L("y", "2026-12-01")], "2026-11-25"), "y");
  // nichts mehr datiert, aber eine Einheit in Planung (ohne Termin): sie kommt als Nächstes
  assert.equal(UG.currentUnitId([U("p1", {}, 5), U("p0", {}, 2), U("done")], [L("done", "2026-01-01")], "2026-11-29"), "p0");
  // eine datierte nächste geht vor einer ohne Termin
  assert.equal(UG.currentUnitId([U("p0"), U("n", { start: "2027-01-01" })], [], "2026-11-29"), "n");
  assert.equal(UG.currentUnitId([], [], "2026-11-29"), null);
});

test("Karte: eine Einheit fest (Titel als Link), mehrere aufklappbar – aktuelle offen mit Kennzeichen, „Einheit öffnen“ darunter", () => {
  const u = U("0123456789abcdef");
  const one = UG.unitCard({ u, meta: "m", body: [] });
  assert.equal(one.tagName, "SECTION");
  assert.ok(one.className.includes("unit-card"));
  assert.equal(one.querySelector("h2 a").getAttribute("href"), "#/lk/u/0123456789abcdef");
  const open = UG.unitCard({ u, collapsible: true, open: true, current: true, meta: "m", body: [] });
  assert.equal(open.tagName, "DETAILS");
  assert.ok(open.className.includes("card") && open.className.includes("fold") && open.className.includes("unit-card"));
  assert.equal(open.open, true);
  assert.ok(open.querySelector("summary").textContent.includes("aktuell"));
  assert.equal(open.querySelector("summary a"), null, "kein Link im summary");
  assert.equal(open.querySelector("a.btn").getAttribute("href"), "#/lk/u/0123456789abcdef");
  const closed = UG.unitCard({ u, collapsible: true, open: false, meta: "m", body: [] });
  assert.equal(closed.open, false);
  assert.ok(!closed.querySelector("summary").textContent.includes("aktuell"));
});

test("Link-Knopf der Lerngruppe: ohne Einheiten keiner, sonst „Per Link mit Kolleg:in teilen“ – der Dialog fragt, welche Einheit, und lädt deren Links", async () => {
  assert.equal(UG.groupLinkButton({ units: [], lessons: [], currentId: null }), null);
  const b = UG.groupLinkButton({ units: [U("0123456789abcdef", {}, 0, "Wahlen"), U("fedcba9876543210", {}, 0, "Parteien")], lessons: [L("fedcba9876543210", "2026-11-20")], currentId: "fedcba9876543210" });
  assert.equal(b.textContent.trim(), "Per Link mit Kolleg:in teilen");
  const calls = [];
  globalThis.__tapi = async (method, path, o) => { calls.push([method, path, o && o.body]); return method === "GET" ? { links: [] } : { link: { id: "1111222233334444", name: o.body.name, url: "https://unterricks.janrickmer.de/#/kollegium/x", createdAt: 1 } }; };
  document.body.append(b);
  D.userClick(b);
  await D.sleep(60);
  const radios = [...document.querySelectorAll('input[name="kl-unit"]')];
  assert.equal(radios.length, 2);
  assert.equal(radios.find((r) => r.checked).value, "fedcba9876543210", "vorausgewählt: die aktuelle Einheit");
  assert.ok(document.querySelector(".kl-pick legend").textContent.includes("Welche Unterrichtseinheit"));
  assert.ok([...document.querySelectorAll(".kl-pick label")].some((l) => l.textContent === "Parteien (Fr, 20.11.2026) – aktuell"));
  assert.deepEqual(calls[0].slice(0, 2), ["GET", "/api/teacher/colleague-links?scope=unit&id=fedcba9876543210"]);
  // andere Einheit gewählt: deren Links, ein neuer Link gilt für sie
  const other = radios.find((r) => r.value === "0123456789abcdef");
  D.userClick(other);
  await D.sleep(60);
  assert.deepEqual(calls[calls.length - 1].slice(0, 2), ["GET", "/api/teacher/colleague-links?scope=unit&id=0123456789abcdef"]);
  document.querySelector("#kl-name").value = "Frau Beispiel";
  D.userClick(document.querySelector("#kl-create"));
  await D.sleep(100);
  const post = calls.find((c) => c[0] === "POST");
  assert.deepEqual(post[2], { scope: "unit", id: "0123456789abcdef", name: "Frau Beispiel" });
});
