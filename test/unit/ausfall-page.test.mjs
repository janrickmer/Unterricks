// Fenster „Wie soll der Ausfall gespeichert werden?“ (Umbau 3.H4 Teil B; docs/umbau/DATENMODELL.md 7): public/ausfall.js im Browser-Ersatz (fake-dom.mjs) gegen die echten Routen – bei einer
// Sitzung, in den Rahmendaten einer Einheit und als Frage in der Vorschau eines neuen Stundenplans; dazu Papierkorb und Rahmendaten. Nichts ist vorausgewählt, ohne Wahl geht nichts, und
// „Abbrechen“ speichert nichts. Daten frei erfunden.
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
const { installDom, stubs } = await import("./fake-dom.mjs");
register(stubs);
const D = installDom({ hash: "#/lk" });
const { ctx, api, ok, at, make, gym, gs, unit, rows, plan, dump, stored } = await import("./timetable-world.mjs");
const { ApiError } = await import("../../public/ui.js");
const AF = await import("../../public/ausfall.js");
const UN = await import("../../public/units.js");
const SP = await import("../../public/stundenplan.js");
const PK = await import("../../public/papierkorb.js");

const $ = (s, root = document) => root.querySelector(s), $$ = (s, root = document) => [...root.querySelectorAll(s)], text = (el) => (el ? el.textContent.replace(/\s+/g, " ").trim() : null);
let c = null, calls = [], running = 0, before = null;   // before: geschieht unmittelbar vor der nächsten speichernden Anfrage
globalThis.__tapi = async (method, path, o = {}) => {
  const body = o.body === undefined ? undefined : JSON.parse(JSON.stringify(o.body));
  calls.push({ method, path, body });
  running++;
  try {
    if (before && method !== "GET" && !(body && body.dryRun)) { const f = before; before = null; await f(); }
    const { status, ...r } = await api(c, method, path.replace("/api/teacher", ""), body);
    if (status !== 200) throw new ApiError(r.error, status, r);
    return JSON.parse(JSON.stringify(r));
  } finally { running--; }
};
async function idle() { for (let i = 0, quiet = 0; i < 1500 && quiet < 3; i++) { await D.sleep(1); quiet = running ? 0 : quiet + 1; } }
test.beforeEach(async () => {
  if (globalThis.__leave) globalThis.__leave();
  for (const b of $$(".modal .iconbtn")) b.click();
  $("#app").replaceChildren(); $("#toasts").replaceChildren(); document._setFocus(null);
  globalThis.__go = []; globalThis.__domErrors = []; calls = []; before = null;
  c = await ctx();
});
test.afterEach(() => assert.deepEqual(globalThis.__domErrors, [], "kein Fehler in einem Ereignis der Seite"));

const dialog = () => $$(".modal").at(-1) || null, button = (name, root = dialog()) => $$("button", root).find((b) => text(b) === name), toasts = () => $$("#toasts > *").map(text);
const radios = (root = dialog()) => $$('input[type="radio"]', root), choose = (value, root) => { const r = radios(root).find((x) => x.value === value); r.click(); return r; };
/* je Antwort: Beschriftung, gesperrt?, Texte darunter */
const options = () => $$(".af-opt", dialog()).map((o) => [text($("label", o)), $("input", o).disabled, [...[...o.children].filter((x) => x.tagName === "P"), ...$$("li", o)].map(text)]);
const table = () => $$("tbody tr", dialog()).map((tr) => [...tr.children].map(text).join(" | "));
const JAN = ["2027-01-11 08:00", "2027-01-12 08:00", "2027-01-18 08:00", "2027-01-19 08:00"], OLD = "01-11 08:00, 01-12 08:00, 01-18 08:00, 01-19 08:00";
async function world(klasse, o = {}) { const k = await make(c, klasse), u = unit(c, k, { start: "2027-01-11", end: "2027-01-25", dates: JAN, title: "Wahlen", ...o }); return { k, u, ids: rows(c, "SELECT id FROM lessons WHERE unit_id=? ORDER BY lesson_date", u).map((l) => l.id) }; }
const GYM = gym("8A", "Mo 08:00, Di 08:00"), GS = gs("Mo 08:00, Di 08:00");
const TEXT = { shift: "Diese und alle folgenden Stunden rücken auf die nächsten freien Termine.", undated: "Nur diese Stunde verliert ihren Termin. Inhalt und Material bleiben in der Einheit.",
  trash: "Diese Stunde mit ihrem Material kommt für 30 Tage in den Papierkorb. Die folgenden Stunden rücken eine Nummer auf und behalten ihre Termine." };
const open = async (id, more = {}) => { const got = []; AF.cancelLesson({ id, title: "Stunde ausfallen lassen?", done: (how, r) => got.push([how, r.lost]), ...more }); await idle(); return got; };

test("Drei Antworten mit ihren Folgen, nichts vorausgewählt; „Speichern“ geht erst nach einer Wahl, „Abbrechen“ und Schließen speichern nichts", async () => {
  const { u, ids } = await world(GYM), state = dump(c);
  await open(ids[1], { lead: (v) => [document.createTextNode("Ausfall am " + v.lessons[0].date)] });
  assert.deepEqual([text($("h2", dialog())), text($("legend", dialog())), $("fieldset", dialog()).contains(radios()[0])], ["Stunde ausfallen lassen?", "Wie soll der Ausfall gespeichert werden?", true]);
  const o = options();
  assert.deepEqual(o.map((x) => [x[0], x[1], x[2][0]]), [["Verschieben (empfohlen)", false, TEXT.shift], ["Ohne Termin behalten", false, TEXT.undated], ["In den Papierkorb", false, TEXT.trash]]);
  assert.deepEqual(table(), ["Stunde 2: „Stunde 2“ | Di, 12.01. 08:00 | Mo, 18.01. 08:00", "Stunde 3: „Stunde 3“ | Mo, 18.01. 08:00 | Di, 19.01. 08:00", "Stunde 4: „Stunde 4“ | Di, 19.01. 08:00 | Mo, 25.01. 08:00"]);
  assert.deepEqual([radios().map((r) => r.checked), button("Speichern").disabled, text($(".af", dialog())).includes("Ausfall am 2027-01-12")], [[false, false, false], true, true]);
  // jedes Feld nennt seine Folge (Vorlesegerät)
  assert.deepEqual(radios().map((r) => text(document.getElementById(r.getAttribute("aria-describedby")))), [TEXT.shift, TEXT.undated, TEXT.trash]);
  choose("trash");
  assert.equal(button("Speichern").disabled, false);
  button("Abbrechen").click(); await idle();
  assert.equal(dialog(), null);
  await open(ids[1]); $(".modal .iconbtn").click(); await idle();
  assert.deepEqual([dump(c) === state, plan(c, u), calls.every((x) => x.body && x.body.dryRun)], [true, OLD, true]);
});
test("Jede Antwort speichert, was sie sagt, und meldet genau das; reichen die Termine nicht, fehlt „(empfohlen)“, und die Stunden ohne Termin stehen dabei", async () => {
  const done = { shift: "Die Stunden sind verschoben.", undated: "Die Stunde bleibt ohne Termin in der Einheit.", trash: "Die Stunde liegt mit ihrem Material im Papierkorb." };
  for (const klasse of [GYM, GS]) for (const how of ["shift", "undated", "trash"]) {
    c = await ctx(); $("#toasts").replaceChildren();
    const { u, ids } = await world(klasse), got = await open(ids[1]);
    choose(how); button("Speichern").click(); await idle();
    assert.deepEqual([got, toasts(), dialog(), calls.at(-1).body.how], [[[how, false]], [done[how]], null, how]);
    assert.equal(plan(c, u), { shift: "01-11 08:00, 01-18 08:00, 01-19 08:00, 01-25 08:00", undated: "01-11 08:00, –, 01-18 08:00, 01-19 08:00", trash: "01-11 08:00, 01-18 08:00, 01-19 08:00" }[how]);
  }
  c = await ctx(); $("#toasts").replaceChildren();
  const { ids } = await world(GS, { end: "2027-01-19" });
  await open(ids[3]);
  assert.deepEqual(options()[0], ["Verschieben", false, [TEXT.shift, "„Stunde 4“ hat danach keinen Termin – sie bleibt ohne Datum in der Einheit, bis Sie (oder Claude) die Einheit überarbeiten."]]);
  choose("shift"); button("Speichern").click(); await idle();
  assert.deepEqual(toasts(), ["Kein Termin war mehr frei: Die Stunde bleibt ohne Termin in der Einheit."]);
});
test("Hat eine folgende Stunde schon begonnen, ist nur „Verschieben“ aus, mit dem Grund; Selbstlern-Phasen und Ergebnisse der Schüler:innen stehen dabei", async () => {
  const { ids } = await world(GYM);
  c.db.raw.prepare("INSERT INTO substitutes(lesson_id, status, proposal, created_at, updated_at) VALUES(?, 'selbstlern', '{}', 1, 1)").run(ids[2]);
  c.db.raw.prepare("UPDATE lessons SET polls=? WHERE id=?").run('{"v":1,"list":[{"k":"a"}]}', ids[0]);
  at("2027-01-12", "08:20");
  await open(ids[0]);
  const [shift, , trash] = options(), WHY = "Die Stunde „Stunde 2“ am Di, 12.01.2027 hat schon begonnen – verschieben lässt sich nur, solange die folgenden Stunden noch ausstehen.";
  assert.deepEqual([shift, table(), text(document.getElementById(radios()[0].getAttribute("aria-describedby").split(" ")[1]))], [["Verschieben", true, [TEXT.shift, WHY]], [], WHY]);
  assert.ok(trash[2].some((t) => t.startsWith("Auch die Ergebnisse der Schüler:innen")));
  button("Abbrechen").click();
  at("2027-01-07");
  await open(ids[3]);
  assert.ok(options()[2][2].includes("„Stunde 3“: bleibt am Mo, 18.01.2027, 08:00 Uhr; folgende Sitzung bisher Di, 19.01.2027, 08:00 Uhr, neu keine."), JSON.stringify(options()[2]));
});
test("Hat sich inzwischen etwas geändert, wird nichts gespeichert: Das Fenster rechnet neu und fragt noch einmal; geht gar nichts mehr, steht der Grund da", async () => {
  const { u, ids } = await world(GYM), got = await open(ids[1]);
  before = () => ok(c, "PATCH", "/units/" + u, { title: "Demokratie", baseVersion: stored(c, u).version });
  choose("undated"); button("Speichern").click(); await idle();
  assert.deepEqual([got, plan(c, u), text($('[role="alert"]', dialog())), radios().map((r) => r.checked), button("Speichern").disabled], [[], OLD, "Die Einheit wurde inzwischen geändert – die Vorschau wird neu geladen.", [false, false, false], true]);
  choose("undated"); button("Speichern").click(); await idle();
  assert.deepEqual([got, plan(c, u)], [[["undated", false]], "01-11 08:00, –, 01-18 08:00, 01-19 08:00"]);
  await open(ids[1]);
  assert.deepEqual([text($('[role="alert"]', dialog())), radios().length, button("Speichern").disabled], ["Diese Sitzung hat keinen Termin.", 0, true]);
});

/* ---------- Rahmendaten einer Einheit ---------- */
const frame = () => $(".unit-params"), press = async (name, root) => { button(name, root).click(); await idle(); };
async function addBreak(from, to) {
  await press("+ Ferien/Ausfall", frame());
  const inputs = $$('.unit-params [aria-label="von"], .unit-params [aria-label="bis"]').slice(-2);
  [from, to].forEach((v, i) => { inputs[i].value = v; D.fire(inputs[i], "input"); });
}
test("Rahmendaten: Trifft ein neuer Ausfall kommende Sitzungen, fragt das Fenster einmal für alle zusammen; „Abbrechen“ lässt die Eingaben stehen und speichert nichts", async () => {
  for (const how of ["shift", "undated", "trash"]) {
    c = await ctx(); $("#toasts").replaceChildren();
    const { u } = await world(GYM), state = dump(c);
    await UN.unitPage(u); await idle();
    await addBreak("2027-01-18", "2027-01-19");
    await press("Speichern und Termine berechnen", frame());
    assert.deepEqual([text($("h2", dialog())), $$(".af > ul li", dialog()).map(text), radios().map((r) => r.checked)], ["2 Sitzungen fallen aus", ["Stunde 3 „Stunde 3“, Mo, 18.01.2027, 08:00 Uhr", "Stunde 4 „Stunde 4“, Di, 19.01.2027, 08:00 Uhr"], [false, false, false]]);
    assert.equal(options()[1][2][0], "Nur diese Stunden verlieren ihren Termin. Inhalt und Material bleiben in der Einheit.");
    await press("Abbrechen");
    assert.deepEqual([dump(c) === state, $$('.unit-params [aria-label="von"]').map((x) => x.value)], [true, ["2027-01-18"]]);
    await press("Speichern und Termine berechnen", frame());
    choose(how); await press("Speichern");
    assert.equal(plan(c, u), { shift: "01-11 08:00, 01-12 08:00, 01-25 08:00, –", undated: "01-11 08:00, 01-12 08:00, –, –", trash: "01-11 08:00, 01-12 08:00" }[how]);
    assert.ok(toasts().includes({ shift: "Die Stunden sind verschoben. Kein Termin war mehr frei: Die Stunde bleibt ohne Termin in der Einheit.", undated: "Die Stunden bleiben ohne Termin in der Einheit.", trash: "Die Stunden liegen mit ihrem Material im Papierkorb." }[how]), toasts().join(" | "));
    // die Seite zeigt den neuen Stand; beim Verschieben blieb eine der beiden ohne Termin, und genau das steht da
    assert.ok(text($(".revisebox")).includes(how === "shift" ? "Ausgefallen: Mo, 18.01.2027. Unterricks hat diese und alle folgenden Stunden um je einen Termin verschoben.Ausgefallen: Di, 19.01.2027. Für diese Stunde war kein Termin mehr frei;" : "Ausgefallen: Mo, 18.01.2027 und Di, 19.01.2027."), text($(".revisebox")));
  }
});
test("Rahmendaten: Ist auch die Tabelle ungespeichert, sagt eine Meldung, was zuerst kommt; hat sich die Einheit geändert, fragt die Seite nach dem Neuladen", async () => {
  const { u } = await world(GYM), state = dump(c);
  await UN.unitPage(u); await idle();
  const q = $('[aria-label="Stundenfrage 1"]'); q.value = "Was ist eine Wahl?"; D.fire(q, "input");
  await addBreak("2027-01-18", "2027-01-19"); await press("Speichern und Termine berechnen", frame());
  assert.deepEqual([dialog(), toasts().length, /Bitte speichern Sie dort zuerst Ihre Änderungen/.test(toasts()[0]), dump(c) === state], [null, 1, true, true]);
  await press("Änderungen speichern", $("main")); await press("Speichern und Termine berechnen", frame());
  before = () => ok(c, "PATCH", "/units/" + u, { title: "Demokratie", baseVersion: stored(c, u).version });
  choose("trash"); await press("Speichern");
  assert.deepEqual([plan(c, u), /Einheit wurde geändert/.test(text(dialog()))], [OLD, true]);
});

test("Rahmendaten: Beginnt währenddessen eine folgende Stunde, sagt das Fenster diesen Grund und sperrt nur „Verschieben“; die Meldung nach dem Papierkorb nennt auch Stunden ohne Sitzung", async () => {
  const { u, ids } = await world(GYM, { dates: ["2027-01-11 08:00", "2027-01-18 08:00", "2027-01-12 08:00", "2027-01-19 08:00"] });
  c.db.raw.prepare("DELETE FROM lessons WHERE id=?").run(ids[3]);
  await UN.unitPage(u); await idle();
  await addBreak("2027-01-18", "2027-01-19"); await press("Speichern und Termine berechnen", frame());
  before = () => at("2027-01-12", "08:20");
  choose("shift"); await press("Speichern");
  const WHY = "Die Stunde „Stunde 3“ am Di, 12.01.2027 hat schon begonnen – verschieben lässt sich nur, solange die folgenden Stunden noch ausstehen.";
  assert.deepEqual([text($('[role="alert"]', dialog())), options().map((o) => o[1]), options()[0][2].at(-1), button("Speichern").disabled, text($("h2", dialog()))], [WHY, [true, false, false], WHY, true, "2 Sitzungen fallen aus"]);
  choose("trash"); await press("Speichern");
  assert.ok(toasts().includes("Die Stunde bleibt ohne Termin in der Einheit. Die Stunde liegt mit ihrem Material im Papierkorb."), toasts().join(" | "));
});
test("Rahmendaten: Hat die getroffene Stunde vor dem Speichern begonnen, bleibt sie stehen, und die Meldung sagt das", async () => {
  const { u } = await world(GYM); at("2027-01-18", "07:59");
  await UN.unitPage(u); await idle();
  await addBreak("2027-01-18", "2027-01-18"); await press("Speichern und Termine berechnen", frame());
  before = () => at("2027-01-18", "08:01");
  choose("undated"); await press("Speichern");
  assert.deepEqual([plan(c, u), toasts().at(-1)], [OLD, "Die Rahmendaten sind gespeichert. Die Stunden behalten ihre Termine: Sie haben inzwischen begonnen."]);
});
test("Das Fenster sagt an, wenn es neu gerechnet hat, in einer Zeile, die von Anfang an dasteht; wird es während des Speicherns geschlossen und das Speichern scheitert, kommt eine Meldung", async () => {
  const { u, ids } = await world(GYM); await open(ids[1]);
  const line = $('[role="status"]', dialog()), first = text(line);
  before = () => ok(c, "PATCH", "/units/" + u, { title: "Demokratie", baseVersion: stored(c, u).version });
  choose("undated"); button("Speichern").click(); await idle();
  assert.deepEqual([$('[role="status"]', dialog()) === line, first.startsWith("Die Vorschau ist da."), text(line).startsWith("Die Vorschau ist neu berechnet.")], [true, true, true]);
  before = async () => { $(".modal .iconbtn").click(); await ok(c, "PATCH", "/units/" + u, { title: "Wahlrecht", baseVersion: stored(c, u).version }); };
  choose("undated"); button("Speichern").click(); await idle();
  assert.deepEqual([dialog(), plan(c, u), toasts()], [null, OLD, ["Der Ausfall ist nicht gespeichert: Die Einheit wurde inzwischen geändert. Bitte wählen Sie den Ausfall noch einmal."]]);
});

/* ---------- Klasse aus dem Stundenplan genommen, Papierkorb ---------- */
test("Stundenplan: Nimmt die Lehrkraft eine Klasse heraus und wählt „In den Papierkorb“, liegen ihre Sitzungen dort als „von Ihnen“; von dort kommen sie ohne Termin zurück", async () => {
  const { k, u } = await world(GYM);
  await SP.timetablePage(); await idle();
  $$("input").find((x) => x.value === "now").click(); $$("#tp-" + k.id + " button").find((b) => text(b) === "Klasse aus dem Stundenplan nehmen").click();
  await press("Vorschau anzeigen", $("main"));
  const save = () => button("Nur speichern – Sitzungen bleiben", $("main"));
  assert.deepEqual([radios($(".tp-ask")).map((r) => [r.value, r.checked]), save().disabled], [[["undated", false], ["trash", false]], true]);
  choose("trash", $(".tp-ask")); assert.equal(save().disabled, false);
  save().click(); await idle();
  assert.deepEqual([plan(c, u), calls.find((x) => x.path.endsWith("/timetable")).body.how], ["", { [k.id]: "trash" }]);
  await PK.trashPage(); await idle();
  const items = $$(".trashitem").map(text);
  assert.deepEqual([items.length, items.every((t) => t.includes(" von Ihnen (Ausfall) · wiederherstellbar bis ")), text($("#trash-intro")).includes("Sitzungen, die Sie bei einem Ausfall in den Papierkorb gelegt haben")], [4, true, true]);
  $$('.trashitem [data-act="restore"]')[0].click(); await idle();
  assert.deepEqual([plan(c, u), $$(".trashitem").length], ["–", 3]);
});
