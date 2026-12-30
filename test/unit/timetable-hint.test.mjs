// Hinweis „Neuer Stundenplan“ (Umbau 3.H4 Teil A, A5; docs/umbau/DATENMODELL.md 9): an drei Stellen derselbe Text, „Erledigt“, nie als Krankmeldung, Claudes Prompts und Werkzeuge,
// jeder Weg, der ihn schließt oder stehen lässt. Alles läuft über worker/index.js und den Konnektor; das Verteilen selbst prüft timetable-routes.test.mjs. Alle Angaben sind erfunden.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import * as P from "../../public/planning.js";
import { claudeUnitRevisionPrompt } from "../../public/gsplanning.js";
import { ctx, at, ok, api, rows, P as pairs, make, gym, gs, unit, plan, stored, save, change, mcp, outside } from "./timetable-world.mjs";

after(() => assert.equal(outside(), 0, "Kein Aufruf nach außen"));

const JAN = ["2027-01-04 08:00", "2027-01-05 08:00", "2027-01-11 08:00", "2027-01-12 08:00", "2027-01-18 08:00", "2027-01-19 08:00", "2027-01-25 08:00", "2027-01-26 08:00"], MODI = "Mo 08:00, Di 08:00", FROM = "2027-01-13";
const PRE = "01-04 08:00, 01-05 08:00, 01-11 08:00, 01-12 08:00", OLD = PRE + ", 01-18 08:00, 01-19 08:00, 01-25 08:00, 01-26 08:00", NEW = PRE + ", 01-14 08:00, 01-19 08:00, 01-21 08:00, 01-26 08:00";
const SCHOOLS = [["gym", gym("8A", MODI)], ["gs", gs(MODI)]], SICK = /krank|ausfall|ausfäll|ausgefallen/i;
/* Klasse mit einer Einheit, deren Stundenplan ab dem 13.01. „Do statt Mo“ heißt → {c, k, u}; terms = andere Änderung, shift false = „Nur speichern“ */
async function world(klasse, { terms = "Mo 08:00>Do 08:00, Di 08:00", shift = true, ...o } = {}) {
  const c = await ctx(), k = await make(c, klasse), u = unit(c, k, { start: "2027-01-04", end: "2027-01-31", dates: JAN, title: "Wahlen", ...o });
  await save(c, change(FROM, [[k, pairs(terms)]]), shift);
  return { c, k, u };
}
const full = async (c, u) => (await ok(c, "GET", "/units/" + u)).unit;
const inUnit = (x) => (x.revise && x.revise.open ? P.reviseTexts({ items: P.reviseItems(x.revise), undated: P.undatedOf(x.rows), end: P.endOf(x.params) }) : null);
const inList = async (c, u) => { const h = (await ok(c, "GET", "/schedule")).hints.find((x) => x.unitId === u); return h ? P.reviseTexts(h) : null; };
/* der Hinweis steht in der Einheit und in der Liste (Startseite, Einstellungen) mit denselben Sätzen – oder an keiner Stelle */
async function texts(c, u) { const a = inUnit(await full(c, u)), b = await inList(c, u); assert.deepEqual(a, b, "überall derselbe Hinweis"); return a; }
const uids = (c, u) => JSON.parse(rows(c, "SELECT rows FROM units WHERE id=?", u)[0].rows).map((r) => r.uid);
const done = (c, u, seen) => ok(c, "PATCH", "/units/" + u, { reviseDone: true, ...(seen ? { reviseSeen: seen } : {}) });
/* denselben Plan noch einmal speichern, wie Claude es mit save_unit_plan tut – mit der uid jeder Stunde oder ohne → Antworttext */
async function resend(c, u, uid) {
  const x = await full(c, u), stunden = x.rows.map((y) => ({ ...(uid ? { uid: y.uid } : {}), stundenfrage: y.stundenfrage, ablauf: y.ablauf, schritt: 1 })), r = await mcp(c, "save_unit_plan", { unit_id: u, base_version: x.version, plan: x.plan, stunden });
  assert.ok(!r.isError, r.text);
  return r.text;
}

/* ---------- Kriterium 8: der Text ---------- */
test("Der Hinweis nennt Datum, Zahl der Stunden mit neuem Termin, Stunden ohne Termin und geänderte Längen – in der Einheit und in der Liste gleich, für beide Schulen", async () => {
  for (const [, klasse] of SCHOOLS) {
    const a = await world(klasse);
    assert.deepEqual(await texts(a.c, a.u), ["Neuer Stundenplan ab Mi, 13.01.2027: 2 Stunden haben einen neuen Termin.", "Bitte überarbeiten Sie die Einheit."]);
    const b = await world(klasse, { terms: "Mo 08:00>, Di 08:00>Di 08:00 90" });
    assert.deepEqual(await texts(b.c, b.u), ["Neuer Stundenplan ab Mi, 13.01.2027: 2 Stunden haben einen neuen Termin.", "2 Stunden sind ohne Termin: Stunde 7 „Stunde 7“, Stunde 8 „Stunde 8“.",
      "Achtung: Stunde 5 dauert am neuen Termin 90 statt 40 Minuten.", "Achtung: Stunde 6 dauert am neuen Termin 90 statt 40 Minuten.", "Bitte überarbeiten Sie die Einheit."]);
    const d = await world(klasse, { terms: "Mo 08:00>Mo 08:00 60, Di 08:00", dates: JAN.slice(0, 5) });
    assert.deepEqual(await texts(d.c, d.u), ["Neuer Stundenplan ab Mi, 13.01.2027.", "Achtung: Stunde 5 dauert am neuen Termin 60 statt 40 Minuten.", "Bitte überarbeiten Sie die Einheit."], "nur die Länge ist neu");
    const e = await world(klasse, { shift: false });
    assert.deepEqual([await texts(e.c, e.u), plan(e.c, e.u)], [["Neuer Stundenplan ab Mi, 13.01.2027: Die Sitzungen sind noch nicht auf die neuen Termine verteilt.", "Bitte überarbeiten Sie die Einheit."], OLD]);
    const f = await world(klasse, { terms: "Mo 08:00>, Di 08:00>" });
    assert.deepEqual(await texts(f.c, f.u), ["Neuer Stundenplan ab Mi, 13.01.2027.", "4 Stunden sind ohne Termin: Stunde 5 „Stunde 5“, Stunde 6 „Stunde 6“, Stunde 7 „Stunde 7“, Stunde 8 „Stunde 8“.", "Bitte überarbeiten Sie die Einheit."], "Klasse herausgenommen");
  }
});
test("Die Liste nennt alles, was Startseite und Einstellungen brauchen; ein eigener Termin ohne Bezug zur Änderung erzeugt keinen Hinweis", async () => {
  const { c, k, u } = await world(gym("8A", MODI)), other = unit(c, k, { start: "2027-02-01", end: "2027-02-28", weekdays: "Fr 10:00", dates: ["2027-02-05 10:00"] });
  const [h] = (await ok(c, "GET", "/schedule")).hints;
  assert.deepEqual([h.unitId, h.title, h.school, h.label, h.fach, h.end, h.undated, h.items.map((x) => [x.kind, x.date, x.moved, x.pending, x.lengths])], [u, "Wahlen", "gym", "8A", "PoWi", "2027-01-31", [], [["plan", FROM, 2, false, []]]]);
  assert.equal(await texts(c, other), null);
});

/* ---------- Kriterium 8: „Erledigt“ ---------- */
test("„Erledigt – Hinweis entfernen“ nimmt ihn überall weg, auch wenn die Sitzungen noch nicht verteilt sind; Erledigtes kommt mit einem späteren Hinweis nicht zurück", async () => {
  for (const [, klasse] of SCHOOLS) for (const shift of [true, false]) {
    const { c, k, u } = await world(klasse, { shift }), seen = P.reviseItems((await full(c, u)).revise).map((x) => x.id);
    await done(c, u, seen);
    assert.equal(await texts(c, u), null);
    assert.equal(plan(c, u), shift ? NEW : OLD, "die Termine bleiben, wie sie sind");
    // eine spätere Änderung: Nur sie steht im neuen Hinweis
    await save(c, change("2027-01-20", [[k, pairs("Di 08:00, Do 08:00>Fr 08:00")]]));
    assert.deepEqual((await texts(c, u)).slice(0, 1), ["Neuer Stundenplan ab Mi, 20.01.2027: 1 Stunde hat einen neuen Termin."]);
  }
});
test("„Erledigt“ gilt nur für das, was die Seite gezeigt hat: Kam inzwischen etwas dazu, bleibt der Hinweis stehen", async () => {
  const { c, k, u } = await world(gym("8A", MODI)), seen = P.reviseItems((await full(c, u)).revise).map((x) => x.id);
  await save(c, change("2027-01-20", [[k, pairs("Di 08:00, Do 08:00>Fr 08:00")]]));
  const r = await api(c, "PATCH", "/units/" + u, { reviseDone: true, reviseSeen: seen });
  assert.ok((await texts(c, u))[0].includes("Mi, 20.01.2027") || (await texts(c, u))[1].includes("Mi, 20.01.2027"), JSON.stringify(r));
});

/* ---------- Kriterium 8: nie als Krankmeldung ---------- */
test("Prompts, get_unit und get_lesson beider Schulen nennen den neuen Stundenplan und nie eine Krankmeldung; Claude ändert keine Termine und plant nicht neu", async () => {
  for (const [school, klasse] of SCHOOLS) {
    const { c, u } = await world(klasse, { terms: "Mo 08:00>, Di 08:00" }), x = await full(c, u), prompt = (school === "gs" ? claudeUnitRevisionPrompt : P.claudeGymRevisionPrompt)({ unit: x, now: Date.now() });
    const happened = prompt.slice(prompt.indexOf("## Was passiert ist"), prompt.indexOf("## Die Einheit jetzt")), steps = prompt.slice(prompt.indexOf("## Vorgehen"));
    assert.equal(happened.split("\n")[1], "Neuer Stundenplan ab Mi, 13.01.2027: 2 Stunden haben einen neuen Termin. Unterricks hat die Stunden der Einheit " + u + " („Wahlen“) schon nach ihrer Nummer auf die neuen Termine verteilt; ohne Termin: Stunde 7 „Stunde 7“, Stunde 8 „Stunde 8“ (Ende der Einheit am So, 31.01.2027).");
    assert.ok(steps.includes("2. " + P.planCheckText(false, school === "gs")) && steps.includes(P.REVISED_ASK) && /^3\. Warte auf meine Entscheidung\./m.test(steps) && !steps.includes("zwei oder drei Möglichkeiten"), steps);
    assert.doesNotMatch(prompt, SICK, school);
    const g = (await mcp(c, "get_unit", { unit_id: u })).text;
    assert.ok(g.includes("## Neuer Stundenplan\n- Neuer Stundenplan ab Mi, 13.01.2027: 2 Stunden haben einen neuen Termin.\nUnterricks hat die Stunden schon nach ihrer Nummer auf die neuen Termine verteilt. " + P.planCheckText(true, school === "gs")), g);
    assert.deepEqual([prompt, g].map((t) => /Klausur\)/.test(t)), [school !== "gs", school !== "gs"], "in der Grundschule gibt es keine Klausur");
    assert.ok(/Muss überarbeitet werden: ja .*ueberarbeitet: true/.test(g) && /Stunden ohne Termin: Stunde 7 „Stunde 7“( \[uid \w+\])?; Stunde 8 „Stunde 8“/.test(g), g);
    assert.doesNotMatch(g, SICK, school);
    for (const [date, extra] of [["2027-01-19", null], [null, "nach dem neuen Stundenplan ist für sie bis zum Ende der Einheit keiner frei"]]) {
      const l = rows(c, "SELECT id FROM lessons WHERE unit_id=? AND lesson_date IS ? ORDER BY title", u, date)[0], t = (await mcp(c, "get_lesson", { lesson_id: l.id })).text;
      assert.ok(t.includes("Neuer Stundenplan ab Mi, 13.01.2027: 2 Stunden haben einen neuen Termin. Die Einheit muss deshalb überarbeitet werden") && (!extra || school === "gs" || t.includes(extra)), t.slice(0, 1500));
      assert.doesNotMatch(t, SICK, school);
    }
    // erledigt: Es steht noch da, was geschehen ist, aber keine Aufgabe mehr
    await done(c, u);
    const h = (await mcp(c, "get_unit", { unit_id: u })).text;
    assert.ok(h.includes("- Neuer Stundenplan ab Mi, 13.01.2027") && h.includes("Muss überarbeitet werden: nein") && !h.includes("Die Termine stehen fest"), h);
  }
});
test("Nach „Nur speichern“ bitten Prompt, get_unit und get_lesson zuerst um „Sitzungen jetzt verschieben“; vorher speichert Claude nichts", async () => {
  for (const [school, klasse] of SCHOOLS) {
    const { c, u } = await world(klasse, { shift: false }), x = await full(c, u), prompt = (school === "gs" ? claudeUnitRevisionPrompt : P.claudeGymRevisionPrompt)({ unit: x, now: Date.now() });
    assert.ok(prompt.includes("Neuer Stundenplan ab Mi, 13.01.2027: Die Sitzungen sind noch nicht auf die neuen Termine verteilt. Die Stunden der Einheit " + u + " („Wahlen“) liegen noch auf den alten Terminen."), prompt);
    assert.ok(prompt.includes("## Vorgehen\n1. " + P.planDueText(false)) && /^2\. Rufe mit dem Connector/m.test(prompt) && prompt.includes("zuerst in der Einheit „Sitzungen jetzt verschieben“ zu wählen, und speichere vorher nichts"));
    assert.ok(!prompt.includes("schon nach ihrer Nummer"));
    const raw = rows(c, "SELECT revise FROM units WHERE id=?", u)[0].revise;
    for (const [name, args] of [["get_unit", { unit_id: u }], ["get_lesson", { lesson_id: rows(c, "SELECT id FROM lessons WHERE unit_id=? ORDER BY lesson_date DESC", u)[0].id }]]) {
      const t = (await mcp(c, name, args)).text;
      assert.ok(t.includes("Die Sitzungen sind noch nicht auf die neuen Termine verteilt.") && t.includes(P.planDueText(true)) && !t.includes("Die Termine stehen fest"), name + ": " + t.slice(0, 1200));
      // solange nichts verschoben ist, verspricht get_unit nicht, dass ueberarbeitet: true den Hinweis schließt
      assert.doesNotMatch(t, /dann verschwindet der Hinweis|ueberarbeitet/, name);
      if (name === "get_unit") assert.match(t, /^Muss überarbeitet werden: ja \((roter )?Hinweis in der Einheit\) – zuerst wählt die Lehrkraft in der Einheit „Sitzungen jetzt verschieben“ \(siehe „Neuer Stundenplan“\); speichere vorher nichts und rufe get_unit danach noch einmal auf\.$/m);
      // „Erledigt“, obwohl nicht verschoben wurde: kein Wort mehr davon
      await done(c, u);
      assert.doesNotMatch((await mcp(c, name, args)).text, /Neuer Stundenplan|noch auf den alten Terminen/, name);
      c.db.raw.prepare("UPDATE units SET revise=? WHERE id=?").run(raw, u);
    }
  }
});

/* ---------- Den Hinweis schließen: ein Test je Weg ---------- */
test("update_unit_row mit ueberarbeitet: true schließt den Hinweis – allein oder mit Stunden, nur zusammen mit base_version; ohne die Angabe bleibt er", async () => {
  for (const [school, klasse] of SCHOOLS) {
    const { c, u } = await world(klasse), v = stored(c, u).version, row = school === "gs" ? { uid: uids(c, u)[5], stundenfrage: "Neue Frage?" } : { nr: 6, stundenfrage: "Neue Frage?" };
    for (const [args, reason] of [[{ unit_id: u, ueberarbeitet: true }, /base_version/], [{ ueberarbeitet: true, base_version: v }, /unit_id/], [{ unit_id: u, ueberarbeitet: true, base_version: v - 1 }, /inzwischen geändert/], [{ unit_id: u, ueberarbeitet: true, base_version: v, stundenfrage: "x" }, /weder/]]) {
      const r = await mcp(c, "update_unit_row", args);
      assert.ok(r.isError && reason.test(r.text), JSON.stringify(args) + ": " + r.text);
    }
    assert.equal(stored(c, u).version, v);
    let r = await mcp(c, "update_unit_row", { unit_id: u, base_version: v, stunden: [row] });
    assert.ok(!r.isError && !/Hinweis/.test(r.text) && (await texts(c, u)), "ohne die Angabe: " + r.text);
    r = await mcp(c, "update_unit_row", { unit_id: u, base_version: v + 1, stunden: [{ ...row, stundenfrage: "Noch eine Frage?" }], ueberarbeitet: true });
    assert.ok(!r.isError && r.text.includes("Der Hinweis zum Überarbeiten in der Einheit ist entfernt."), r.text);
    assert.deepEqual([await texts(c, u), plan(c, u), (await full(c, u)).rows[5].stundenfrage, r.data.hinweis_entfernt], [null, NEW, "Noch eine Frage?", true]);
    const b = await world(klasse), w = stored(b.c, b.u).version;
    r = await mcp(b.c, "update_unit_row", { unit_id: b.u, base_version: w, ueberarbeitet: true });
    assert.deepEqual([r.isError, r.text, await texts(b.c, b.u), plan(b.c, b.u)], [false, "Der Hinweis zum Überarbeiten in der Einheit ist entfernt (Version " + (w + 1) + ").", null, NEW]);
    // ein zweites Mal: nichts zu entfernen, nichts gespeichert
    r = await mcp(b.c, "update_unit_row", { unit_id: b.u, base_version: w + 1, ueberarbeitet: true });
    assert.deepEqual([r.isError, r.text, stored(b.c, b.u).version], [false, "In der Einheit steht kein Hinweis zum Überarbeiten.", w + 1]);
  }
});
test("Solange die Sitzungen nicht verteilt sind, bleibt der Hinweis: update_unit_row und (am Gymnasium) save_unit_plan sagen es; danach „Sitzungen jetzt verschieben“", async () => {
  for (const [school, klasse] of SCHOOLS) {
    const { c, u } = await world(klasse, { shift: false }), v = stored(c, u).version;
    let r = await mcp(c, "update_unit_row", { unit_id: u, base_version: v, ueberarbeitet: true });
    assert.ok(!r.isError && r.text.includes("Der Hinweis in der Einheit bleibt") && r.text.includes("„Sitzungen jetzt verschieben“"), r.text);
    assert.deepEqual([(await texts(c, u))[0].endsWith("noch nicht auf die neuen Termine verteilt."), plan(c, u), r.data.hinweis_entfernt], [true, OLD, false]);
    if (school === "gym") {
      const x = await full(c, u);
      r = await mcp(c, "save_unit_plan", { unit_id: u, base_version: x.version, plan: x.plan, stunden: x.rows.map((y) => ({ stundenfrage: y.stundenfrage, ablauf: y.ablauf, schritt: 1 })) });
      assert.ok(!r.isError && r.text.includes("Der Hinweis in der Einheit bleibt"), r.text);
      assert.deepEqual([!!(await texts(c, u)), plan(c, u)], [true, OLD]);
    }
    await save(c, { unitId: u, baseVersion: stored(c, u).version });
    assert.deepEqual([await texts(c, u), plan(c, u)], [["Neuer Stundenplan ab Mi, 13.01.2027: 2 Stunden haben einen neuen Termin.", "Bitte überarbeiten Sie die Einheit."], NEW]);
  }
});
test("save_unit_plan schließt den Hinweis; in der Grundschule verteilt es ausstehende Stunden selbst, mit und (solange es keine Sitzungen gibt) ohne uid", async () => {
  const a = await world(gym("8A", MODI));
  assert.ok((await resend(a.c, a.u, false)).includes("Der Hinweis zum Überarbeiten in der Einheit ist entfernt."));
  assert.deepEqual([await texts(a.c, a.u), plan(a.c, a.u)], [null, NEW]);
  for (const [shift, lessons, uid] of [[true, true, true], [false, true, true], [false, false, true], [false, false, false], [true, false, false]]) {
    const b = await world(gs(MODI), { shift, lessons }), text = await resend(b.c, b.u, uid);
    assert.deepEqual([await texts(b.c, b.u), plan(b.c, b.u)], [null, NEW], JSON.stringify([shift, lessons, uid]) + ": " + text);
  }
});
test("Fehlt der Einheit Beginn oder Ende oder liegt das Ende vor dem Beginn, verlieren ihre Stunden beim Neuverteilen keinen Termin: save_unit_plan in der Grundschule, „Termine neu verteilen“ in beiden Schulen", async () => {
  const again = async (c, u) => { const x = await full(c, u); await ok(c, "PATCH", "/units/" + u, { rows: x.rows, assignDates: true, baseVersion: x.version }); }, NONE = { start: null, end: null }, WRONG = "2026-01-31";
  for (const gap of [{ end: null }, { start: null }, NONE, { end: WRONG }]) {
    for (const [shift, lessons, uid] of [[true, true, true], [false, true, true], [false, false, true], [false, false, false]]) {
      const { c, u } = await world(gs(MODI), { shift, lessons, ...gap }), was = stored(c, u), text = await resend(c, u, uid), now = stored(c, u);
      assert.deepEqual([await texts(c, u), plan(c, u), now.start, now.end], [null, NEW, was.start, was.end], JSON.stringify([gap, shift, lessons, uid]) + ": " + text);
    }
    for (const [, klasse] of SCHOOLS) {
      const { c, u } = await world(klasse, { shift: false, ...gap });
      await again(c, u);
      assert.deepEqual([(await texts(c, u))[0], plan(c, u)], ["Neuer Stundenplan ab Mi, 13.01.2027: 2 Stunden haben einen neuen Termin.", NEW], JSON.stringify(gap));
    }
  }
  // bis vor die nächste Einheit der Klasse; ein Entwurf bekommt auch so keine Termine
  for (const [way, end] of [again, (c, u) => resend(c, u, true)].flatMap((w) => [[w, null], [w, WRONG]])) {
    const { c, k, u } = await world(gs(MODI), { shift: false, end, dates: [...JAN, null] }), draft = unit(c, k, { ...(end ? { start: "2027-01-04", end } : NONE), dates: [null, null], lessons: false, status: "entwurf" });
    unit(c, k, { start: "2027-01-27", end: "2027-02-28", title: "Danach" });
    await way(c, u); await way(c, draft);
    assert.deepEqual([plan(c, u), plan(c, draft)], [NEW + ", –", "–, –"], String(end));
  }
});
test("extend_unit lässt den Hinweis stehen; eine Stunde ohne Termin bekommt nach dem neuen Stundenplan ihren", async () => {
  for (const [, klasse] of SCHOOLS) {
    const { c, u } = await world(klasse, { terms: "Mo 08:00>, Di 08:00", end: "2027-01-26" }), before = PRE + ", 01-19 08:00, 01-26 08:00";
    assert.equal(plan(c, u), before + ", –, –");
    const r = await mcp(c, "extend_unit", { unit_id: u, base_version: stored(c, u).version, termine: 1 });
    assert.ok(!r.isError, r.text);
    assert.deepEqual([plan(c, u), stored(c, u).end, await texts(c, u)], [before + ", 02-02 08:00, –", "2027-02-02", ["Neuer Stundenplan ab Mi, 13.01.2027: 2 Stunden haben einen neuen Termin.", "1 Stunde ist ohne Termin: Stunde 8 „Stunde 8“.", "Bitte überarbeiten Sie die Einheit."]]);
  }
});
test("Ausfall, unterrichtsfreie Tage und neuer Stundenplan nebeneinander: jeder mit seinem Satz; „Erledigt“ und ueberarbeitet schließen alle", async () => {
  at("2027-01-07");
  const { c, k, u } = await world(gs(MODI)), l = rows(c, "SELECT id FROM lessons WHERE unit_id=? AND lesson_date='2027-01-11'", u)[0], dry = await ok(c, "POST", "/lessons/" + l.id + "/cancel", { dryRun: true });
  await ok(c, "POST", "/lessons/" + l.id + "/cancel", { version: dry.version });
  const t = await texts(c, u);
  assert.ok(t.some((x) => x.startsWith("Ausgefallen: Mo, 11.01.2027.")) && t.some((x) => x.startsWith("Neuer Stundenplan ab Mi, 13.01.2027")) && t.filter((x) => x === "Bitte überarbeiten Sie die Einheit.").length === 1, JSON.stringify(t));
  const p = claudeUnitRevisionPrompt({ unit: await full(c, u), now: Date.now() });
  assert.ok(p.includes("Wegen Ausfällen (Lehrkraft krank: Mo, 11.01.2027") && p.includes("Neuer Stundenplan ab Mi, 13.01.2027") && p.includes("(Ausfälle, Stunden ohne Termin"), p.slice(0, 2500));
  const r = await mcp(c, "update_unit_row", { unit_id: u, base_version: stored(c, u).version, ueberarbeitet: true });
  assert.ok(!r.isError && (await texts(c, u)) === null, r.text);
  assert.equal(stored(c, u).revise.items.length, 2, "die Einträge bleiben für die Seite des Ausfalls gespeichert");
  // kommt später etwas dazu, sind sie erledigt: Der neue Hinweis nennt sie nicht, ausgeliefert werden sie weiter
  await save(c, change("2027-01-20", [[k, pairs("Di 08:00, Do 08:00>Fr 08:00")]]));
  assert.deepEqual([(await texts(c, u))[0].slice(0, 36), (await texts(c, u)).some((x) => /Ausgefallen|13\.01/.test(x)), (await full(c, u)).revise.items.map((x) => !!x.done)], ["Neuer Stundenplan ab Mi, 20.01.2027:", false, [true, true, false]]);
});
