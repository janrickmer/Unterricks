// Seite einer Unterrichtseinheit im Browser-Ersatz (Umbau 3.H2 Teil B: B5 bis B8; Abnahmekriterien 20 bis 25): Reihenfolge der Karten, Leupold-Schema mit den Sitzungen
// jedes Lernschritts (auch verdichtet für die Sitzungsseiten), Ablauf-Tabelle mit den Pfeilen, Lernschritte verschieben und entfernen, Rahmendaten, Konflikt beim Speichern.
// Erwartungen aus docs/umbau/pakete/3-H2.md und docs/umbau/DATENMODELL.md (hier „DM“). Die Server-Attrappe speichert mit den echten Prüffunktionen aus planning.js:
// „gespeichert“ meint, was danach wirklich in der Einheit steht. Die Uhr steht fest auf Mittwoch, 18.11.2026, 12:00 Uhr – vom Tag des Testlaufs hängt nichts ab.
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { readdirSync, readFileSync } from "node:fs";
const { installDom, stubs } = await import("./fake-dom.mjs");
register(stubs);
const D = installDom({ hash: "#/lk/klassen" });
const { ApiError } = await import("../../public/ui.js");
const S = await import("../../public/shared.js");
const P = await import("../../public/planning.js");
const UN = await import("../../public/units.js");
const { unitFileData } = await import("../../public/unitfile.js");

const echteUhr = Date.now, JETZT = S.berlinTime("2026-11-18", "12:00");
let uhr = JETZT;
Date.now = () => uhr;
test.after(() => { Date.now = echteUhr; });

/* ---------- Die Einheit ---------- */
const UID = "u1".repeat(8), C26 = "gy00000001", C27 = "gy00000002", GSID = "gs1a2b3c4d", clone = (x) => JSON.parse(JSON.stringify(x));
const MO = { day: 1, minutes: 45, time: "08:00" }, DI = { day: 2, minutes: 45, time: "09:00" }, MI = { day: 3, minutes: 90, time: "11:30" };
const PLAN = { lernaufgabe: "Ein Streitgespräch führen", ausgangslage: "Streit kennen alle aus dem Alltag.", planungsgrundlage: { name: "Schulcurriculum", begruendung: "" },
  titel: "", thema: "", schritte: [["Konflikte beschreiben", "Beispiele ordnen"], ["Interessen abwägen", "Rollen vergleichen"], ["Streitgespräche führen", "Regeln anwenden"]]
    .map(([titel, beschreibung]) => ({ titel, beschreibung })) };
const [KONFLIKTE, INTERESSEN, STREIT] = PLAN.schritte.map((s) => s.titel), OHNE = "Noch ohne Lernschritt", KEINE = "noch keine Sitzung";
/* Kennung der Zeile aus zwei Zeichen; Sitzungen haben a1 (vorbei), b2 (läuft gerade), c3 (kommt) und e5 (ohne Termin), keine haben d4 und f6 */
const row = (x, stundenfrage, schritt, date, time, minutes) => ({ uid: x.repeat(4), stundenfrage, ablauf: ["Einstieg"], schritt, date, time, minutes });
const ROWS = () => [row("a1", "Was ist ein Konflikt?", 0, "2026-11-09", "08:00", 45), row("b2", "Wer darf mitreden?", 1, "2026-11-18", "11:30", 90),
  row("c3", "Wie finden wir einen Kompromiss?", 1, "2026-11-23", "08:00", 45), row("d4", "Wie streiten wir fair?", 2, "2026-11-25", "11:30", 90),
  row("e5", "Was nehmen wir mit?", 2, null, null, 45), row("f6", "Was ist noch offen?", null, "2026-11-30", "08:00", 45)];
const FRAGEN = ROWS().map((r) => r.stundenfrage), lid = (x) => x.repeat(8), link = (x) => "#/lk/s/" + lid(x);
const sessionOf = (r) => ({ id: lid(r.uid.slice(0, 2)), title: r.stundenfrage, date: r.date, time: r.time, minutes: r.minutes, row: r.uid, code: "AB23CD" });
/* Einheit, wie der Server sie liefert (unitFull in worker/units.js); mit = Zeilen mit Sitzung */
function unitOf({ params, mit = ["a1", "b2", "c3", "e5"], ...extra } = {}) {
  const p = { start: "2026-11-02", end: "2026-12-11", weekdays: [MO, MI], breaks: [], exam: null, notes: "", ...params }, rows = extra.rows || ROWS();
  return { id: UID, subject: "powi", klass: "8A", courseId: C26, title: "Streiten und sich einigen", status: "geplant", source: null, createdAt: 1, updatedAt: 1, version: 4,
    plan: clone(PLAN), course: { weekdays: [MO, MI], classSize: 24, gs: null, validFrom: null }, lessons: rows.filter((r) => mit.includes(r.uid.slice(0, 2))).map(sessionOf),
    ...extra, rows, params: p, slots: P.computeSlots(p) };
}
const EMPTY = { plan: {}, rows: [], status: "entwurf" };
const GSC = { id: GSID, grade: 3, classes: ["c"], religion: false, subjectName: "Sachunterricht", description: "", schoolYear: "2026/27",
  short: "Sachunterricht 3c", label: "Sachunterricht 3c", gradeText: "Jahrgang 3" };
const SCHOOLS = { Gymnasium: {}, Grundschule: { subject: "gs", klass: GSID, courseId: GSID, course: { weekdays: [MO, MI], classSize: 22, gs: GSC, validFrom: null } } };
/* Klassen und Kurse aus GET /api/teacher/courses (worker/classes.js) */
const entry = (id, groupKey, schoolYear, more = {}) => ({ id, school: "gym", subject: "powi", groupKey, klasses: S.courseGroupClasses(groupKey), schoolYear, label: groupKey,
  members: null, classSize: 24, weekdays: [MO, MI], times: [], updatedAt: 1, gs: null, counts: { units: 1, lessons: 4 }, hasContent: true, revise: false, ...more });
const COURSES = [entry(C26, "8A", "2026/27"), entry(GSID, GSID, "2026/27", { school: "gs", subject: "gs", gs: GSC })];

/* ---------- Server-Attrappe ----------
 * st.unit = gespeicherte Einheit, st.patches = Rümpfe der PATCH-Anfragen (wie sie über die Leitung gehen), st.loads = wie oft die Seite die Einheit geholt hat,
 * st.refuse = Fehler, mit dem die nächste PATCH-Anfrage scheitert */
let unknown = [], uids = 0;
const AREAS = { lists: { sek1: { names: ["Bereich Eins", "Bereich Zwei"], source: "lehrkraft", previous: null }, ob: null }, docs: { kcSek1: false, kcgo: false } };
function serve(unit, { courses = COURSES, weeks = {}, freeDays = [] } = {}) {
  const st = { unit: clone(unit), patches: [], loads: 0, refuse: null, weeks: { gym: [], gs: [], ...weeks } }, url = "/api/teacher/units/" + UID;
  const answers = {
    ["GET " + url]: () => { st.loads++; return { unit: st.unit }; },
    ["PATCH " + url]: (body) => { st.patches.push(clone(body)); const e = st.refuse; st.refuse = null; if (e) throw e; st.unit = clone(stored(st, body)); return { unit: st.unit }; },
    ["GET " + url + "/share"]: () => ({ lessons: st.unit.lessons.map((l) => ({ ...l, planned: false, shareText: null })) }),
    "GET /api/teacher/courses": () => ({ schoolYear: "2026/27", courses, weeks: st.weeks, freeDays }),
    "GET /api/teacher/basis": () => ({ docs: [], missing: [], rules: "", gradeNote: "" }), "GET /api/teacher/free-days": () => ({ freeDays: [] }),
    "GET /api/teacher/subjects": () => ({ subjects: { powi: { rules: "" } } }),
    // Kompetenzbereiche (3.H3) – die Grundschule fragt nie danach
    "GET /api/teacher/competences/powi": () => AREAS, "GET /api/teacher/competences/evrel": () => AREAS,
  };
  globalThis.__tapi = async (method, path, o = {}) => {
    const fn = answers[method + " " + path.split("?")[0]];
    if (!fn) { unknown.push(method + " " + path); throw new ApiError("nicht nachgebildet: " + method + " " + path, 404, { code: "not_found" }); }
    return clone(fn(o.body === undefined ? {} : o.body));
  };
  return st;
}
/* speichern wie routeUnitPatch (worker/units.js): Was nur beim Lesen dazukommt, bleibt; Datum, Beginn und Dauer der Sitzungen folgen ihren Zeilen */
function stored(st, body) {
  const u = st.unit, b = clone(body), school = u.subject === "gs" ? "gs" : "gym", { before, schoolBreaks, cancelled } = u.params;
  if (b.schoolWeek) st.weeks = { ...st.weeks, [school]: [b.schoolWeek] };
  const params = b.params ? { ...P.normalizeParams(b.params), before, schoolBreaks, cancelled, abWeeks: st.weeks[school] } : u.params;
  let rows = b.rows ? P.normalizeRows(b.rows, () => (++uids).toString(16).padStart(8, "0")) : u.rows;
  if (b.assignDates) rows = P.redistribute({ params, rows, lessons: u.lessons });
  const at = new Map(rows.map((r) => [r.uid, r])), place = ({ date, time, minutes }) => ({ date, time, minutes });
  return { ...u, title: b.title ?? u.title, klass: b.klass ?? u.klass, courseId: b.courseId ?? u.courseId, params, plan: b.plan ? P.normalizePlan(b.plan) : u.plan, rows,
    version: u.version + 1, slots: P.computeSlots(params), lessons: u.lessons.map((l) => (at.has(l.row) ? { ...l, ...place(at.get(l.row)) } : l)) };
}
const conflict = () => new ApiError("Die Einheit wurde inzwischen an anderer Stelle geändert. Bitte neu laden.", 409, { code: "unit_conflict" });

/* ---------- Die Seite bedienen und lesen ---------- */
const $ = (s, root = document) => root.querySelector(s), $$ = (s, root = document) => root.querySelectorAll(s);
const waitFor = async (fn, msg) => {
  for (let i = 0; i < 300; i++) { if (fn()) return; await D.sleep(2); }
  assert.fail("gewartet auf: " + msg + " – Meldungen: " + (toasts().join(" | ") || "keine"));
};
const toasts = () => $$("#toasts .toast").map((t) => t.textContent), clearToasts = () => $$("#toasts .toast").forEach((t) => t.remove());
async function open(unit, opt) {
  if (globalThis.__leave) globalThis.__leave();
  $$(".modal-back").forEach((x) => x.remove()); clearToasts();
  globalThis.__go = []; document._navigations.length = 0; uhr = JETZT;
  const st = serve(unit, opt);
  await UN.unitPage(UID);
  await D.sleep(5);
  return st;
}
test.afterEach(() => {   // Fehler in Ereignisbehandlungen und Anfragen, die niemand nachgebildet hat, gehen sonst still unter
  const errors = [...globalThis.__domErrors.splice(0).map(String), ...unknown];
  unknown = [];
  assert.deepEqual(errors, []);
});
const has = (root, text) => $$("button", root).find((b) => b.textContent.trim() === text) || null, button = (root, text) => has(root, text) || assert.fail("Knopf fehlt: " + text);
const card = (title) => $$("main section.card").find((x) => $("h2", x) && $("h2", x).textContent === title) || assert.fail("Karte fehlt: " + title);
const schema = () => card("Leupold-Schema"), ablauf = () => card("Ablauf der Unterrichtseinheit"), frame = () => card("Rahmendaten der Einheit"),
  finish = () => card("Einheit festlegen und Sitzungen anlegen");
const by = (label) => $('main [aria-label="' + label + '"]') || assert.fail("fehlt: " + label);
/* Feld zu seiner Beschriftung (Schema bearbeiten, Rahmendaten) */
const field = (root, label) => { const f = $$(".field", root).find((x) => $("label", x) && $("label", x).textContent === label); return f ? $("input, textarea, select", f) : null; };
const type = (el, v) => { el.focus(); el.value = v; D.fire(el, "input"); D.fire(el, "change"); };
/* Knopf drücken und auf die Meldung warten */
const act = async (btn, text) => { clearToasts(); btn.click(); await waitFor(() => toasts().some((t) => t.includes(text)), "Meldung „" + text + "“"); await D.sleep(5); };
const saveTable = () => act(button(ablauf(), "Änderungen speichern"), "Einheit gespeichert."),
  saveFrame = () => act(button(frame(), "Speichern und Termine berechnen"), "Sitzungen verfügbar.");
const dialog = () => $$(".modal").pop() || null, answer = async (text) => { button(dialog(), text).click(); await D.sleep(5); };
const headings = () => $("main").children.map((x) => $("h2", x)).filter(Boolean).map((x) => x.textContent);
const unsaved = (root) => $(".save-state", root).textContent;
/* Sitzungen im Leupold-Schema, wie sie dastehen: [Titel des Lernschritts bzw. „Noch ohne Lernschritt“, Nummer, Termin, Stundenfrage, Adresse des Links bzw. Hinweis] */
const entries = (root) => $$(".lp-s", root).map((li) => {
  const step = li.closest(".lp-row"), nr = $(".nr", li), a = $("a", li), none = $(".lp-none", li);
  return [(step ? $(".lp-title", step) : $(".lp-cap", li.closest(".lp-rest"))).textContent, nr ? Number(nr.textContent.replace(/\D/g, "")) : null,
    $(".lp-when", li).textContent, $(".lp-q", li).textContent, a ? a.getAttribute("href") : none ? none.textContent : null];
});
/* Zeilen der Ablauf-Tabelle, wie sie dastehen: [Nummer, Datum, Dauer, Stundenfrage, Titel des Lernschritts, Adresse des Links bzw. Hinweis] */
const lines = () => $$(".unit-table tbody tr");
const table = () => lines().map((tr) => {
  const sel = $("select", tr), a = $("a", tr);
  return [Number($("strong", tr).textContent), $('input[type="date"]', tr).value || null, Number.parseInt($$("td div.muted", tr)[0].textContent, 10), $("textarea", tr).value,
    $$("option", sel).find((o) => o.value === sel.value).textContent.replace(/^\d+\. /, ""), a ? a.getAttribute("href") : KEINE];
});
/* Titel des Lernschritts, auf den jede Zeile zeigt */
const stepOf = (u) => u.rows.map((r) => (r.schritt === null ? null : (u.plan.schritte[r.schritt] || { titel: "??" }).titel));
const tableSteps = () => table().map((r) => (r[4] === "–" ? null : r[4]));
const ALTE_SCHRITTE = [KONFLIKTE, INTERESSEN, INTERESSEN, STREIT, STREIT, null];

/* ---------- Leupold-Schema (leupoldView) ---------- */
test("B6, K20: Im Leupold-Schema steht jede Stunde genau einmal – mit Nummer, Wochentag und Datum, Beginn und Stundenfrage, als Link oder mit „noch keine Sitzung“", () => {
  // dazu eine Stunde ohne Beginn, eine, deren Lernschritt es nicht gibt, und eine Sitzung ohne Stunde; ein Ausfall-Eintrag ist keine Stunde (DM 5.2)
  const rows = [...ROWS(), row("a7", "Wer hilft beim Streiten?", 0, "2026-12-02", null, 90), row("b8", "Wie geht es weiter?", 9, "2026-12-07", "08:00", 45)], u = unitOf({ rows });
  u.lessons.push({ ...sessionOf(row("c9", "Ausgefallen", null, "2026-11-11", "11:30", 90)), row: null, cancelled: true });
  u.lessons.push({ ...sessionOf(row("d0", "Nachgeholt", null, "2026-12-08", "09:00", 45)), row: null });
  assert.deepEqual(entries(UN.leupoldView(u)), [
    [KONFLIKTE, 1, "Mo, 09.11.2026, 08:00", FRAGEN[0], link("a1")], [KONFLIKTE, 7, "Mi, 02.12.2026", "Wer hilft beim Streiten?", KEINE],
    [INTERESSEN, 2, "Mi, 18.11.2026, 11:30", FRAGEN[1], link("b2")], [INTERESSEN, 3, "Mo, 23.11.2026, 08:00", FRAGEN[2], link("c3")],
    [STREIT, 4, "Mi, 25.11.2026, 11:30", FRAGEN[3], KEINE], [STREIT, 5, "ohne Termin", FRAGEN[4], link("e5")],
    [OHNE, 6, "Mo, 30.11.2026, 08:00", FRAGEN[5], KEINE], [OHNE, 8, "Mo, 07.12.2026, 08:00", "Wie geht es weiter?", KEINE],
    [OHNE, null, "Di, 08.12.2026, 09:00", "Nachgeholt", link("d0")]]);
});

test("B6: Vergangene Stunden sind gekennzeichnet, mit „Vergangen“ für Vorlesegeräte – laufende, kommende und Stunden ohne Termin nicht", () => {
  const rows = [row("a1", "gestern, ohne Beginn", 0, "2026-11-17", null, 45), row("b2", "endet genau jetzt", 0, "2026-11-18", "11:15", 45),
    row("c3", "läuft gerade", 1, "2026-11-18", "11:30", 90), row("d4", "heute, ohne Beginn", 1, "2026-11-18", null, 45),
    row("e5", "morgen", null, "2026-11-19", "08:00", 45), row("f6", "ohne Termin", null, null, null, 45)];
  const marks = $$(".lp-s", UN.leupoldView(unitOf({ rows })))
    .map((li) => [$(".lp-q", li).textContent, li.classList.contains("past"), $$(".sr-only", li).some((x) => x.textContent.includes("Vergangen"))]);
  assert.deepEqual(marks, rows.map((r, i) => [r.stundenfrage, i < 2, i < 2]));
});

test("B6: Ohne Leupold-Schema stehen alle Stunden unter „Noch ohne Lernschritt“; hat jede Stunde ihren Lernschritt, gibt es den Block nicht", () => {
  for (const plan of [{}, { schritte: [] }]) assert.deepEqual(entries(UN.leupoldView(unitOf({ plan }))).map(([block, n]) => [block, n]), [1, 2, 3, 4, 5, 6].map((n) => [OHNE, n]));
  const view = UN.leupoldView(unitOf({ rows: ROWS().slice(0, 5) }));
  assert.ok(entries(view).length === 5 && !view.textContent.includes(OHNE));
});

test("B6: Eine Klausur aus den Rahmendaten schließt die Liste ab – mit und ohne Schema; ohne Klausurtermin steht nichts davon da", () => {
  const last = (u) => { const view = UN.leupoldView(u), all = $$(".lp-s, .lp-exam", view); return [all.filter((x) => x.classList.contains("lp-exam")).length, all.at(-1).textContent]; };
  for (const plan of [PLAN, {}]) assert.deepEqual(last(unitOf({ plan, params: { exam: "2026-12-09" } })), [1, "Klausur · Mi, 09.12.2026, 11:30"]);
  assert.match(last(unitOf({ params: { exam: "2026-11-16" } }))[1], /^Vergangen.*Klausur · Mo, 16\.11\.2026/, "eine geschriebene Klausur ist vergangen");
  assert.ok(!UN.leupoldView(unitOf()).textContent.includes("Klausur"));
});

test("B6: Auf den Sitzungsseiten ist das Schema verdichtet – alle Lernschritte, Sitzungen nur zum eigenen, mit derselben Nummer, die geöffnete hervorgehoben", () => {
  // die Sitzungsseite bekommt die Sitzungen der Einheit als sessions (unitSessions in worker/units.js) und nennt die Kennung ihrer Zeile
  const { lessons, ...u } = unitOf({ params: { exam: "2026-12-09" } }), small = (own) => UN.leupoldView({ ...u, sessions: lessons }, { own });
  const current = (v) => $$('[aria-current="true"]', v).map((li) => $(".lp-q", li).textContent);
  const v = small("b2".repeat(4));
  assert.ok(v.classList.contains("compact"));
  assert.deepEqual($$(".lp-title", v).map((x) => x.textContent), [KONFLIKTE, INTERESSEN, STREIT], "alle Lernschritte");
  assert.deepEqual(entries(v).map((e) => e.slice(0, 4)), [[INTERESSEN, 2, "Mi, 18.11.2026, 11:30", FRAGEN[1]], [INTERESSEN, 3, "Mo, 23.11.2026, 08:00", FRAGEN[2]]]);
  assert.deepEqual([current(v), entries(v)[1][4]], [[FRAGEN[1]], link("c3")], "hervorgehoben ist nur die geöffnete; die andere ist ein Link");
  assert.ok(!v.textContent.includes("Klausur") && !v.textContent.includes(OHNE), "nur die Lernschritte und die Sitzungen des eigenen");
  // eigene Stunde ohne Lernschritt: die ohne Lernschritt; Stunde inzwischen aus der Einheit gestrichen (keine Zeile): nur die Lernschritte
  const loose = small("f6".repeat(4));
  assert.deepEqual([entries(loose).map(([block, n]) => [block, n]), current(loose)], [[[OHNE, 6]], [FRAGEN[5]]]);
  assert.deepEqual([entries(small(null)), $$(".lp-title", small(null)).length], [[], 3]);
});

/* ---------- Reihenfolge und Texte der Seite ---------- */
const EINHEIT = ["Leupold-Schema", "Ablauf der Unterrichtseinheit", "Einheit festlegen und Sitzungen anlegen"];
const RAHMEN = ["Rahmendaten der Einheit", "Planungsgrundlagen", "Planung mit Claude"], ENDE = ["Einheit als Datei", "Mit Kolleg:innen teilen"];

test("B5, K20: Hat die Einheit ein Schema oder Stunden, steht das Leupold-Schema oben (darüber nur „überarbeiten“), die Rahmendaten danach; Überschriften ohne Ziffern", async () => {
  const revise = { open: true, items: [{ id: "x1", kind: "free", label: "Pädagogischer Tag", date: "2026-11-16", from: "2026-11-16", to: "2026-11-16", lengths: [] }], canUndo: false };
  const inhalt = [["Schema und Stunden", {}], ["nur Stunden", { plan: {} }], ["nur Lernaufgabe", { plan: { lernaufgabe: "Ein Streitgespräch führen" }, rows: [] }],
    ["nur Lernschritte", { plan: { schritte: PLAN.schritte }, rows: [] }]];
  for (const [school, own] of Object.entries(SCHOOLS)) {
    for (const [what, x] of inhalt) {
      await open(unitOf({ ...own, ...x }));
      assert.deepEqual(headings(), [...EINHEIT, ...RAHMEN, ...ENDE], school + ", " + what);
    }
    await open(unitOf({ ...own, revise }));
    const [first, ...rest] = headings();
    assert.ok(first.includes("überarbeitet"), school + ": zuerst der Hinweis – „" + first + "“");
    assert.deepEqual(rest, [...EINHEIT, ...RAHMEN, ...ENDE], school);
  }
});

test("B5: Eine leere Einheit beginnt wie bisher mit den Rahmendaten; mit der ersten gespeicherten Stunde rückt das Leupold-Schema nach oben", async () => {
  await open(unitOf({ ...EMPTY, ...SCHOOLS.Grundschule }));
  assert.deepEqual(headings(), [...RAHMEN, ...EINHEIT, ...ENDE], "Grundschule");
  await open(unitOf(EMPTY));
  assert.deepEqual(headings(), [...RAHMEN, ...EINHEIT, ...ENDE], "Gymnasium");
  button(ablauf(), "+ Stunde").click();
  type(by("Stundenfrage 1"), FRAGEN[0]);
  await saveTable();
  assert.deepEqual(headings(), [...EINHEIT, ...RAHMEN, ...ENDE]);
});

test("B5: Kein Text der Seite verweist noch auf eine der früheren Ziffern vor den Überschriften", async () => {
  const found = [];
  for (const [school, own] of Object.entries(SCHOOLS)) for (const [what, x] of [["mit Sitzungen", {}], ["Stunden ohne Sitzungen", { mit: [] }], ["leere Einheit", EMPTY]]) {
    await open(unitOf({ ...own, ...x }));
    for (const m of $("main").textContent.matchAll(/[^(.]*\(?Punkt \d[^.]*\./g)) found.push(school + ", " + what + ": " + m[0].trim());
  }
  assert.deepEqual(found, []);
});

test("B5: Der Dialog „Einheit mit Claude planen“ schickt nicht mehr nach unten – Schema und Tabelle stehen nach der Planung oben", async () => {
  for (const [school, own] of Object.entries(SCHOOLS)) {
    await open(unitOf({ ...EMPTY, ...own }));
    button(card("Planung mit Claude"), "Einheit mit Claude planen").click();
    await waitFor(dialog, "Dialog");
    const satz = /Leupold-Schema und Tabelle[^.]*\./.exec(dialog().textContent)[0];
    assert.ok(satz.includes("oben") && !satz.includes("unten"), school + ": " + satz);
  }
});

test("B7: „chronologisch nummeriert“ steht nirgends mehr unter public/ – die Einheit als Datei nennt an beiden Schulen die Reihenfolge der Einheit", async () => {
  const dir = new URL("../../public/", import.meta.url);
  assert.deepEqual(readdirSync(dir).filter((f) => /\.(js|html)$/.test(f) && /chronologisch(en|e|er)?\s+nummeriert/i.test(readFileSync(new URL(f, dir), "utf8"))), []);
  for (const [school, own] of Object.entries(SCHOOLS)) {
    await open(unitOf(own));
    assert.ok(card("Einheit als Datei").textContent.includes("in der Reihenfolge der Einheit nummeriert"), school);
  }
});

/* ---------- Schema: speichern, Sitzung öffnen, Lernschritte ---------- */
const edit = () => button(schema(), "Bearbeiten").click();

test("B6: Das Leupold-Schema lässt sich direkt an seiner Karte speichern – mit baseVersion, ohne die Termine anzufassen", async () => {
  const st = await open(unitOf());
  edit();
  type(field(schema(), "Zentrale Lernaufgabe (Ziel der Einheit)"), "Eine Klassenregel aushandeln");
  assert.match(unsaved(schema()), /Ungespeichert/);
  assert.ok(button(schema(), "Leupold-Schema speichern").rendered);
  await act(button(schema(), "Leupold-Schema speichern"), "Einheit gespeichert.");
  assert.deepEqual(st.patches, [{ plan: { ...PLAN, lernaufgabe: "Eine Klassenregel aushandeln" }, rows: ROWS(), baseVersion: 4, assignDates: false }]);
  assert.ok(schema().textContent.includes("Eine Klassenregel aushandeln") && unsaved(schema()) === "" && !globalThis.__go.length);
});

test("B6: Ein Klick auf eine Sitzung – im Schema und in der Tabelle – öffnet sie; bei ungespeicherten Änderungen fragt die Seite vorher nach", async () => {
  const inSchema = () => $('.lp-s a[href="' + link("c3") + '"]'), inTable = () => $('.unit-table a[href="' + link("c3") + '"]');
  const st = await open(unitOf());
  inSchema().click(); inTable().click();
  assert.deepEqual([document._navigations.splice(0), dialog()], [[link("c3"), link("c3")], null], "ohne Änderungen sofort");
  type(by("Stundenfrage 4"), "Wie streiten wir richtig?");
  for (const a of [inSchema, inTable]) {
    a().click();
    assert.ok(dialog() && !document._navigations.length && !globalThis.__go.length, "die Seite fragt und bleibt");
    await answer("Abbrechen");
    assert.deepEqual([by("Stundenfrage 4").value, !!unsaved(ablauf()), dialog(), globalThis.__go], ["Wie streiten wir richtig?", true, null, []], "Abbrechen: alles steht noch da");
  }
  inTable().click();
  await answer("Ohne Speichern öffnen");
  assert.deepEqual([globalThis.__go.splice(0), st.patches], [[link("c3")], []]);
  inSchema().click();
  await answer("Speichern und öffnen");
  await waitFor(() => globalThis.__go.length, "Sitzung geöffnet");
  assert.deepEqual([globalThis.__go, st.unit.rows[3].stundenfrage], [[link("c3")], "Wie streiten wir richtig?"]);
});

test("B6: Scheitert das Speichern bei „Speichern und öffnen“, bleibt die Seite mit den Eingaben stehen", async () => {
  for (const [what, error] of [["Fehler", new ApiError("Der Server ist nicht erreichbar.", 503)], ["Konflikt", conflict()]]) {
    const st = await open(unitOf());
    type(by("Stundenfrage 4"), "Wie streiten wir richtig?");
    st.refuse = error;
    $('.lp-s a[href="' + link("c3") + '"]').click();
    await answer("Speichern und öffnen");
    if (what === "Konflikt") { await waitFor(() => $$(".modal").length > 1, "Rückfrage zum Konflikt"); await answer("Abbrechen"); }
    else assert.deepEqual(toasts(), ["Der Server ist nicht erreichbar."]);
    await D.sleep(5);
    assert.deepEqual([by("Stundenfrage 4").value, !!unsaved(ablauf()), globalThis.__go, st.loads], ["Wie streiten wir richtig?", true, [], 1], what);
  }
});

test("B6: Auch ungespeicherte Rahmendaten gehen nicht still verloren – ein Klick auf eine Sitzung fragt nach, „Speichern und öffnen“ speichert sie", async () => {
  const inTable = () => $('.unit-table a[href="' + link("c3") + '"]');
  for (const [what, change] of [["Hinweise", () => type(field(frame(), "Hinweise"), "Raum 12")], ["Ausfall", () => button(frame(), "+ Ferien/Ausfall").click()],
    ["Termin entfernen", () => by("Termin 2 entfernen").click()], ["Dauer", () => type($("input.cs-min", frame()), "90")]]) {
    const st = await open(unitOf());
    change();
    inTable().click();
    assert.ok(dialog() && !document._navigations.length && !globalThis.__go.length, what + ": die Seite fragt und bleibt");
    await answer("Abbrechen");
    assert.deepEqual([st.patches, globalThis.__go], [[], []], what);
    inTable().click();
    await answer("Ohne Speichern öffnen");
    assert.deepEqual([globalThis.__go.splice(0), st.patches], [[link("c3")], []], what);
  }
  // Rahmendaten und Tabelle: beides wird gespeichert, in dieser Einheit nacheinander mit der jeweils neuen Version
  const st = await open(unitOf());
  type(field(frame(), "Hinweise"), "Raum 12"); type(by("Stundenfrage 4"), "Wie streiten wir richtig?");
  inTable().click();
  await answer("Speichern und öffnen");
  await waitFor(() => globalThis.__go.length, "Sitzung geöffnet");
  assert.deepEqual([globalThis.__go, st.patches.map((b) => [Object.keys(b).sort().join(), b.baseVersion]), st.unit.params.notes, st.unit.rows[3].stundenfrage],
    [[link("c3")], [["assignDates,baseVersion,plan,rows", 4], ["baseVersion,params,title", 5]], "Raum 12", "Wie streiten wir richtig?"]);
  // scheitern die Rahmendaten (hier: ein neuer Termin ohne Beginn), bleibt die Seite stehen
  const zwei = await open(unitOf());
  button(frame(), "+ Termin pro Woche").click();
  inTable().click();
  await answer("Speichern und öffnen");
  await D.sleep(5);
  assert.deepEqual([globalThis.__go, zwei.patches, $$("input.cs-time", frame()).length, toasts().length], [[], [], 3, 1]);
});

test("Ungespeicherte Rahmendaten bleiben stehen, wenn Schema und Tabelle gespeichert werden, und lassen sich danach mit der neuen Version speichern", async () => {
  const st = await open(unitOf());
  type(by("Thema der Einheit"), "Fair streiten"); type(field(frame(), "Hinweise"), "Raum 12");
  type(by("Stundenfrage 4"), "Wie streiten wir richtig?");
  await saveTable();
  assert.deepEqual([by("Thema der Einheit").value, field(frame(), "Hinweise").value, st.unit.title, unsaved(ablauf())], ["Fair streiten", "Raum 12", "Streiten und sich einigen", ""]);
  await saveFrame();
  assert.deepEqual([st.patches[1].baseVersion, st.unit.title, st.unit.params.notes, st.unit.rows[3].stundenfrage], [5, "Fair streiten", "Raum 12", "Wie streiten wir richtig?"]);
  // gespeichert ist gespeichert: Danach fragt die Seite nicht mehr
  $('.unit-table a[href="' + link("c3") + '"]').click();
  assert.deepEqual([document._navigations.splice(0), dialog()], [[link("c3")], null]);
});

test("Zurück aus dem Tab mit Claude: Schema und Tabelle kommen neu, ungespeicherte Rahmendaten bleiben; sind die gespeicherten inzwischen andere oder ist die Tabelle geändert, bleibt alles stehen", async () => {
  const back = async () => { D.fire(document, "visibilitychange"); await D.sleep(10); };
  const byClaude = (st, extra = {}) => { st.unit = { ...st.unit, version: st.unit.version + 1, source: "claude", title: "Neu von Claude", rows: st.unit.rows.map((r) => ({ ...r, stundenfrage: "Neu: " + r.stundenfrage })), ...extra }; };
  const stand = () => [by("Thema der Einheit").value, field(frame(), "Hinweise").value, by("Stundenfrage 1").value];
  let st = await open(unitOf());
  type(field(frame(), "Hinweise"), "Raum 12");
  byClaude(st); await back();
  assert.deepEqual([stand(), toasts()], [["Neu von Claude", "Raum 12", "Neu: Was ist ein Konflikt?"], ["Die Einheit wurde aktualisiert (von Claude)."]]);
  await saveFrame();
  assert.deepEqual([st.patches.map((b) => b.baseVersion), st.unit.title, st.unit.params.notes], [[5], "Neu von Claude", "Raum 12"]);
  // ein eigener Titel bleibt
  st = await open(unitOf());
  type(by("Thema der Einheit"), "Fair streiten");
  byClaude(st); await back();
  assert.deepEqual(stand(), ["Fair streiten", "", "Neu: Was ist ein Konflikt?"]);
  // an anderer Stelle geänderte Rahmendaten überschreibt nichts still: Die Seite bleibt, das Speichern trifft auf die ältere Version und fragt nach
  st = await open(unitOf());
  type(field(frame(), "Hinweise"), "Raum 12");
  byClaude(st, { params: { ...st.unit.params, end: "2026-12-18" } }); await back();
  assert.deepEqual([stand(), toasts()], [["Streiten und sich einigen", "Raum 12", "Was ist ein Konflikt?"], []]);
  // … ebenso bei einer geänderten Tabelle
  st = await open(unitOf());
  type(by("Stundenfrage 1"), "Meine Eingabe");
  byClaude(st); await back();
  assert.deepEqual([stand(), toasts()], [["Streiten und sich einigen", "", "Meine Eingabe"], []]);
});

test("K23: Einen Lernschritt verschieben – jede Stunde zeigt danach auf denselben Schritt wie vorher, in der Tabelle, im Schema und gespeichert", async () => {
  const st = await open(unitOf());
  edit(); by("Lernschritt 3 nach oben").click();
  assert.deepEqual(tableSteps(), ALTE_SCHRITTE, "in der Tabelle, noch vor dem Speichern");
  button(schema(), "Ansicht").click();
  assert.deepEqual(entries(schema()).map(([step, n]) => [step, n]), [[KONFLIKTE, 1], [STREIT, 4], [STREIT, 5], [INTERESSEN, 2], [INTERESSEN, 3], [OHNE, 6]]);
  await saveTable();
  assert.deepEqual([st.unit.plan.schritte.map((s) => s.titel), stepOf(st.unit)], [[KONFLIKTE, STREIT, INTERESSEN], ALTE_SCHRITTE]);
  assert.deepEqual(tableSteps(), ALTE_SCHRITTE, "nach dem Speichern");
});

test("K23: Einen Lernschritt entfernen – seine Stunden stehen danach ohne Lernschritt da, alle anderen behalten ihren, auch wenn danach noch einer wandert", async () => {
  const st = await open(unitOf()), soll = [null, INTERESSEN, INTERESSEN, STREIT, STREIT, null];
  edit(); by("Lernschritt 1 entfernen").click();
  assert.deepEqual(tableSteps(), soll);
  by("Lernschritt 2 nach oben").click();
  assert.deepEqual(tableSteps(), soll);
  await act(button(schema(), "Leupold-Schema speichern"), "Einheit gespeichert.");
  assert.deepEqual([st.unit.plan.schritte.map((s) => s.titel), stepOf(st.unit)], [[STREIT, INTERESSEN], soll]);
  assert.deepEqual(entries(schema()).map(([step, n]) => [step, n]), [[STREIT, 4], [STREIT, 5], [INTERESSEN, 2], [INTERESSEN, 3], [OHNE, 1], [OHNE, 6]]);
});

test("K23: Leere Lernschritte speichert der Server nicht – ein leer eingefügter oder ganz geleerter verschiebt beim Speichern keine Stunde auf einen fremden Schritt", async () => {
  let st = await open(unitOf());
  edit(); button(schema(), "+ Lernschritt").click();
  for (const n of [4, 3, 2]) by("Lernschritt " + n + " nach oben").click();   // der leere steht jetzt ganz oben
  await saveTable();
  assert.deepEqual([st.unit.plan.schritte.map((s) => s.titel), stepOf(st.unit)], [[KONFLIKTE, INTERESSEN, STREIT], ALTE_SCHRITTE], "leer eingefügt");
  st = await open(unitOf());
  edit();
  const box = $$(".task-edit", schema())[1];
  type(field(box, "Titel"), " "); type(field(box, "Tätigkeitsbeschreibung (mit Operatoren)"), "");
  await saveTable();
  assert.deepEqual([st.unit.plan.schritte.map((s) => s.titel), stepOf(st.unit)], [[KONFLIKTE, STREIT], [KONFLIKTE, null, null, STREIT, STREIT, null]], "ganz geleert");
});

/* ---------- Ablauf-Tabelle ---------- */
test("K22, DM 5.4: Mit den Pfeilen wandert nur der Inhalt einer Stunde samt ihrer Sitzung – Datum, Beginn und Dauer bleiben am Platz, die Nummern zählen durch", async () => {
  const st = await open(unitOf());
  assert.deepEqual(table()[2], [3, "2026-11-23", 45, FRAGEN[2], INTERESSEN, link("c3")]);
  by("Stunde 4 nach oben").click();    // d4 (Mi, 90 Minuten, ohne Sitzung) tauscht mit c3 (Mo, 45 Minuten)
  by("Stunde 5 nach unten").click();   // e5 (ohne Termin) tauscht mit f6: „ohne Termin“ bleibt am Platz 5
  assert.deepEqual(table().slice(2), [[3, "2026-11-23", 45, FRAGEN[3], STREIT, KEINE], [4, "2026-11-25", 90, FRAGEN[2], INTERESSEN, link("c3")],
    [5, null, 45, FRAGEN[5], "–", KEINE], [6, "2026-11-30", 45, FRAGEN[4], STREIT, link("e5")]]);
  const soll = [[KONFLIKTE, 1, "Mo, 09.11.2026, 08:00", FRAGEN[0], link("a1")], [INTERESSEN, 2, "Mi, 18.11.2026, 11:30", FRAGEN[1], link("b2")],
    [INTERESSEN, 4, "Mi, 25.11.2026, 11:30", FRAGEN[2], link("c3")], [STREIT, 3, "Mo, 23.11.2026, 08:00", FRAGEN[3], KEINE],
    [STREIT, 6, "Mo, 30.11.2026, 08:00", FRAGEN[4], link("e5")], [OHNE, 5, "ohne Termin", FRAGEN[5], KEINE]];
  assert.deepEqual(entries(schema()), soll, "das Schema zieht sofort mit");
  await saveTable();
  const [a, b, c, d, e, f] = ROWS(), at = (r, p) => ({ ...r, date: p.date, time: p.time, minutes: p.minutes });
  assert.deepEqual(st.patches, [{ plan: PLAN, rows: [a, b, at(d, c), at(c, d), at(f, e), at(e, f)], baseVersion: 4, assignDates: false }]);
  assert.deepEqual(entries(schema()), soll, "nach dem Speichern");
});

test("K22, DM 5.4: Stunden, deren Sitzung begonnen hat, lassen sich nicht verschieben, auch nicht vom Nachbarn aus; ohne Beginn gilt sie ab 0 Uhr ihres Tages als begonnen", async () => {
  // Stunde 2 steht zwischen einer gehaltenen und einer kommenden; „jetzt“ ist Mittwoch, 18.11.2026, 12:00 Uhr
  const free = () => $$(".unit-table button").filter((x) => !x.disabled).map((x) => x.getAttribute("aria-label")).filter((x) => / nach (oben|unten)$/.test(x)).map((x) => x.slice(7));
  const rest = ["3 nach unten", "4 nach oben", "4 nach unten", "5 nach oben", "5 nach unten", "6 nach oben"];
  for (const [what, date, time, begun] of [["vorbei", "2026-11-17", "08:00", true], ["läuft gerade", "2026-11-18", "11:30", true], ["beginnt genau jetzt", "2026-11-18", "12:00", true],
    ["heute, ohne Beginn", "2026-11-18", null, true], ["beginnt in einer Minute", "2026-11-18", "12:01", false], ["morgen, ohne Beginn", "2026-11-19", null, false]]) {
    await open(unitOf({ rows: ROWS().map((r, i) => (i === 1 ? { ...r, date, time } : r)), mit: ["a1", "b2", "c3", "d4", "e5", "f6"] }));
    assert.deepEqual(free(), begun ? rest : ["2 nach unten", "3 nach oben", ...rest], what);
  }
});

test("K22: Beginnt eine Sitzung, während die Seite offen ist, lässt sie sich auch mit dem noch freien Pfeil nicht mehr verschieben", async () => {
  await open(unitOf());
  const vorher = table();
  uhr = S.berlinTime("2026-11-23", "08:05");   // Stunde 3 läuft seit fünf Minuten
  by("Stunde 3 nach unten").click();
  assert.deepEqual(table(), vorher);
  assert.deepEqual(toasts(), ["Eine der beiden Stunden hat schon begonnen."]);
});

test("K22, DM 5.4: Beginnt eine schon verschobene Sitzung, bevor gespeichert ist, bleibt sie an ihrem Termin – sie wird nicht nachträglich verlegt; alle anderen Eingaben gelten", async () => {
  const st = await open(unitOf());
  by("Stunde 3 nach unten").click(); by("Stunde 4 nach unten").click();   // c3 (Mo, 23.11., 08:00) steht jetzt auf Platz 5, „ohne Termin“
  assert.deepEqual(table().slice(2, 5).map((r) => [r[1], r[3]]), [["2026-11-23", FRAGEN[3]], ["2026-11-25", FRAGEN[4]], [null, FRAGEN[2]]]);
  type(by("Stundenfrage 6"), "Was bleibt offen?");
  uhr = S.berlinTime("2026-11-23", "08:05");
  await saveTable();
  const soll = ROWS();
  soll[5].stundenfrage = "Was bleibt offen?";
  assert.deepEqual([st.unit.rows, table().map((r) => [r[0], r[1], r[3]])], [soll, soll.map((r, i) => [i + 1, r.date, r.stundenfrage])]);
});

test("DM 5.4: Eine neue, leere Stunde nach vorn geschoben und wieder gelöscht: Alle Stunden haben ihre Termine wieder, keine Sitzung verliert ihren", async () => {
  const mit = ["a1", "b2", "c3", "d4", "e5", "f6"], voll = () => ROWS().map((r, i) => (i === 4 ? { ...r, date: "2026-11-26", time: "08:00" } : r));
  for (const ziel of [6, 5, 3]) {
    const st = await open(unitOf({ rows: voll(), mit }));
    button(ablauf(), "+ Stunde").click();
    for (let n = 7; n > ziel; n--) by("Stunde " + n + " nach oben").click();
    assert.deepEqual([table()[ziel - 1][1], table()[6][1]], [voll()[ziel - 1].date, null], "die letzte Stunde ist jetzt ohne Termin");
    if (ziel === 5) type(by("Stundenfrage 1"), "Worüber streiten wir heute?");
    by("Stunde " + ziel + " löschen").click();
    await saveTable();
    assert.deepEqual(st.unit.rows, voll().map((r, i) => (ziel === 5 && i === 0 ? { ...r, stundenfrage: "Worüber streiten wir heute?" } : r)), "Platz " + ziel);
    assert.deepEqual(st.unit.lessons.map((l) => l.date), voll().map((r) => r.date));
  }
  // eine Stunde mit eigenem Termin löschen: Ihr Termin fällt weg, auch nach dem Verschieben; die anderen bleiben
  const st = await open(unitOf({ rows: voll(), mit: mit.slice(0, 4) }));
  by("Stunde 6 nach oben").click(); by("Stunde 5 löschen").click();
  await saveTable();
  assert.deepEqual(st.unit.rows.map((r) => [r.stundenfrage, r.date]), [0, 1, 2, 3, 4].map((i) => [FRAGEN[i], i === 4 ? "2026-11-30" : voll()[i].date]));
});

test("DM 5.4: Eine leere Stunde mit Termin oder mit Sitzung speichert die Seite nicht still weg, sondern fragt nach; ohne beides fällt sie wie bisher weg", async () => {
  const leer = (n, ende) => "Stunde " + n + " ist noch leer. Bitte eine Stundenfrage eintragen" + ende, fokus = () => document.activeElement.getAttribute("aria-label");
  let st = await open(unitOf());
  button(ablauf(), "+ Stunde").click(); by("Stunde 7 nach oben").click();   // übernimmt den Termin der letzten Stunde
  for (const knopf of ["Änderungen speichern", "Termine neu verteilen"]) {
    await act(button(ablauf(), knopf), leer(6, " oder die Stunde löschen."));
    assert.deepEqual([st.patches, fokus(), !!unsaved(ablauf())], [[], "Stundenfrage 6", true], knopf);
  }
  type(by("Stundenfrage 6"), "Was nehmen wir mit?");
  await saveTable();
  assert.deepEqual(st.unit.rows.slice(5).map((r) => [r.stundenfrage, r.date]), [["Was nehmen wir mit?", "2026-11-30"], [FRAGEN[5], null]]);
  st = await open(unitOf());
  type(by("Stundenfrage 1"), " "); type(by("Ablauf 1"), "");   // hat eine Sitzung
  await act(button(ablauf(), "Änderungen speichern"), leer(1, "."));
  assert.deepEqual([st.patches, fokus()], [[], "Stundenfrage 1"]);
  st = await open(unitOf());
  button(ablauf(), "+ Stunde").click();
  await saveTable();
  assert.deepEqual([st.unit.rows, table().length], [ROWS(), 6]);
});

test("Tippen und Verlassen eines Feldes baut Schema und Tabelle nicht neu auf: Ein Klick, der das Feld verlässt, geht nicht verloren; Stundenfrage und Lernschritt stehen trotzdem sofort da", async () => {
  await open(unitOf());
  const a = $$("a", schema())[0]; a.dataset.probe = "1";
  type(by("Stundenfrage 4"), "Wer darf mitreden?");
  assert.deepEqual([entries(schema()).find((e) => e[1] === 4)[3], $$("a", schema())[0].dataset.probe], ["Wer darf mitreden?", "1"]);
  type(by("Stundenfrage 4"), "");
  assert.equal(entries(schema()).find((e) => e[1] === 4)[3], "Stundenfrage noch offen");
  edit(); const sel = by("Lernschritt 2"); sel.dataset.probe = "1";
  type(field($$(".task-edit", schema())[1], "Titel"), "Neuer Titel");
  assert.deepEqual([$$("option", by("Lernschritt 2"))[2].textContent, by("Lernschritt 2").dataset.probe], ["2. Neuer Titel", "1"]);
});

test("Datum geleert und wieder eingetragen: Der Beginn ist wieder da; ein unterrichtsfreier Tag wird sofort abgelehnt", async () => {
  const st = await open(unitOf(), { freeDays: [{ id: "f1", from: "2026-12-03", to: "2026-12-04", label: "Projekttage", scope: "gym" }] });
  type(by("Datum Stunde 4"), ""); type(by("Datum Stunde 4"), "2026-11-25");
  clearToasts(); type(by("Datum Stunde 6"), "2026-12-03");
  assert.ok(toasts().some((t) => t.startsWith("Stunde 6: ") && t.includes("Projekttage")), toasts().join());
  assert.equal(by("Datum Stunde 6").value, ROWS()[5].date);
  await saveTable();
  assert.deepEqual(st.unit.rows, ROWS());
});

test("B7: Laufen die Termine nicht der Reihe nach, steht ein Hinweis über der Tabelle – sofort nach der Eingabe; Stunden ohne Termin stören nicht", async () => {
  const st = await open(unitOf()), hint = () => $$(".notice", ablauf()).find((x) => /nicht der Reihe nach/.test(x.textContent)) || null;
  assert.equal(hint(), null, "aufsteigend, dazwischen eine Stunde ohne Termin");
  type(by("Datum Stunde 3"), "2026-12-02");   // jetzt nach Stunde 4 und 6
  await waitFor(hint, "Hinweis");
  assert.ok(hint().compareDocumentPosition($(".unit-table")) & 4, "über der Tabelle");
  assert.match(hint().textContent, /Stunde 4 /, "nennt die erste Stunde, die zu früh liegt");
  type(by("Datum Stunde 3"), "2026-11-23");
  await waitFor(() => !hint(), "wieder der Reihe nach");
  type(by("Datum Stunde 3"), "2026-12-02");
  await waitFor(hint, "Hinweis");
  await act(button(ablauf(), "Termine neu verteilen"), "Einheit gespeichert.");
  assert.deepEqual([st.patches.map((b) => [b.assignDates, b.baseVersion]), hint()], [[[true, 4]], null], "„Termine neu verteilen“ schickt den Auftrag dazu und die Version mit");
});

test("B7, DM 5.1 und 5.3: „ohne Termin“ steht an beiden Schulen ohne Bedingung; ein geleertes Datum nimmt den Beginn mit, Nummer und Inhalt bleiben", async () => {
  const marked = () => lines().map((tr) => $$("*", tr).some((x) => x.textContent === "ohne Termin" && x.rendered));
  for (const [school, own] of Object.entries(SCHOOLS)) {
    const st = await open(unitOf(own));
    assert.deepEqual(marked(), [false, false, false, false, true, false], school);
    type(by("Datum Stunde 4"), "");
    await waitFor(() => marked()[3], school + ": „ohne Termin“ nach dem Leeren");
    assert.deepEqual(entries(schema()).find((e) => e[1] === 4), [STREIT, 4, "ohne Termin", FRAGEN[3], KEINE]);
    await saveTable();
    assert.deepEqual(st.unit.rows[3], { ...ROWS()[3], date: null, time: null }, school);
  }
});

test("K21, DM 5.2: Die Nummer ist der Platz in der Einheit – gleich in Tabelle und Schema, unabhängig vom Datum, ohne Lücken nach Streichen und Einfügen", async () => {
  const days = ["2026-11-30", "2026-11-25", "2026-11-23", "2026-12-09", null, "2026-11-24"], st = await open(unitOf({ rows: ROWS().map((r, i) => ({ ...r, date: days[i] })) }));
  const inTable = () => table().map((r) => [r[0], r[3]]), inSchema = () => entries(schema()).map((e) => [e[1], e[3]]).sort((a, b) => a[0] - b[0]);
  const soll = (list) => list.map((q, i) => [i + 1, q]);
  assert.deepEqual([inTable(), inSchema()], [soll(FRAGEN), soll(FRAGEN)]);
  by("Stunde 4 löschen").click();
  button(ablauf(), "+ Stunde").click();
  type(by("Stundenfrage 6"), "Was üben wir noch?");
  const danach = soll([...FRAGEN.filter((_, i) => i !== 3), "Was üben wir noch?"]);
  assert.deepEqual([inTable(), inSchema()], [danach, danach], "vor dem Speichern");
  await saveTable();
  assert.deepEqual([inTable(), inSchema(), st.unit.rows.map((r) => r.stundenfrage)], [danach, danach, danach.map((x) => x[1])], "nach dem Speichern");
});

test("„ohne Beginn“ steht nur bei einer gespeicherten Stunde mit Datum ohne Beginn, und nur, wenn andere Stunden der Einheit einen haben", async () => {
  const startless = () => lines().map((tr) => /ohne Beginn/.test(tr.textContent)), [a, b, c, d, e, f] = ROWS();
  await open(unitOf({ rows: [a, b, { ...c, time: null }, d, e, f] }));
  assert.deepEqual(startless(), [false, false, true, false, false, false]);
  type(by("Datum Stunde 5"), "2026-11-26");   // noch nicht gespeichert: Beim Speichern sucht der Server den freien Termin des Tages
  await waitFor(() => entries(schema()).some((x) => x[2].startsWith("Do, 26.11.2026")), "neues Datum");
  assert.deepEqual(startless(), [false, false, true, false, false, false]);
  await open(unitOf({ rows: ROWS().map((r) => ({ ...r, time: null })) }));
  assert.deepEqual(startless(), Array(6).fill(false), "ältere Einheit ganz ohne Uhrzeiten");
});

test("Fehlt nur noch Stunden ohne Termin die Sitzung, sagt die Karte „Einheit festlegen …“, was zu tun ist; mit eingetragenem Datum lassen sich die Sitzungen anlegen", async () => {
  await open(unitOf({ mit: ["a1", "b2", "c3", "d4", "f6"] }));
  const go = () => $$("button", finish()).find((b) => b.textContent === "Einheit festlegen und Sitzungen anlegen");
  const text = "1 Stunde(n) haben noch keinen Termin – dafür entsteht noch keine Sitzung. Bitte in der Tabelle ein Datum eintragen und speichern oder „Termine neu verteilen“.";
  assert.ok(finish().textContent.includes(text), finish().textContent);
  assert.ok(go().disabled);
  type(by("Datum Stunde 5"), "2026-12-02");
  await waitFor(() => unsaved(ablauf()), "geändert");
  await saveTable();
  assert.ok(!finish().textContent.includes("noch keinen Termin") && !go().disabled);
});

/* ---------- Konflikt beim Speichern ---------- */
test("B8: Antwort 409 unit_conflict – Tabelle und Rahmendaten melden den Konflikt gleich: „Abbrechen“ lässt die Eingaben stehen, „Neu laden“ holt den neuen Stand", async () => {
  const teile = [["Tabelle", ablauf, "Änderungen speichern", "Stundenfrage 4", (u) => u.rows[3].stundenfrage],
    ["Rahmendaten", frame, "Speichern und Termine berechnen", "Thema der Einheit", (u) => u.title]];
  for (const [what, box, save, label, value] of teile) {
    const st = await open(unitOf()), press = async () => { st.refuse = conflict(); button(box(), save).click(); await waitFor(dialog, what + ": Rückfrage"); };
    type(by(label), "Meine Eingabe");
    // inzwischen an anderer Stelle gespeichert
    st.unit = { ...st.unit, version: 9, title: "Neu von Claude", rows: st.unit.rows.map((r) => ({ ...r, stundenfrage: "Neu von Claude" })) };
    await press();
    assert.match(dialog().textContent, /inzwischen an anderer Stelle geändert/, what);
    await answer("Abbrechen");
    assert.deepEqual([by(label).value, st.patches.map((b) => b.baseVersion), st.loads, value(st.unit)], ["Meine Eingabe", [4], 1, "Neu von Claude"],
      what + ": nichts verloren, nichts überschrieben");
    await press();
    await answer("Neu laden");
    await waitFor(() => by(label).value === "Neu von Claude", what + ": neu geladen");
    type(by(label), "Noch einmal");
    await act(button(box(), save), what === "Tabelle" ? "Einheit gespeichert." : "Sitzungen verfügbar.");
    assert.deepEqual([st.patches.at(-1).baseVersion, value(st.unit)], [9, "Noch einmal"], what);
  }
});

test("„Einheit aus Datei laden“ schickt nach der Rückfrage Titel, Schema und Stunden ohne ihre alten Termine, mit assignDates und baseVersion; ein Konflikt ändert nichts", async () => {
  const datei = new File([JSON.stringify(unitFileData({ ...unitOf(), title: "Aus der Sicherung" }))], "Einheit.json", { type: "application/json" });
  const st = await open(unitOf(EMPTY)), laden = async () => {
    const wahl = $('main input[type="file"]');
    Object.defineProperty(wahl, "files", { value: [datei], configurable: true });
    D.fire(wahl, "change");
    await waitFor(dialog, "Rückfrage");
  };
  await laden();
  await answer("Abbrechen");
  assert.deepEqual([st.patches, st.unit.rows], [[], []], "ohne Zustimmung nichts");
  await laden();
  st.refuse = conflict();
  await act(button(dialog(), "Übernehmen"), "inzwischen an anderer Stelle geändert");
  assert.deepEqual([st.unit.rows, lines().length, headings()[0]], [[], 0, RAHMEN[0]], "Konflikt: Die Einheit bleibt, wie sie ist");
  await laden();
  await act(button(dialog(), "Übernehmen"), "übernommen");
  const { rows, ...body } = st.patches[1];
  assert.deepEqual(body, { title: "Aus der Sicherung", plan: PLAN, assignDates: true, baseVersion: 4 });
  assert.deepEqual(rows.map((r) => [r.stundenfrage, r.ablauf, r.schritt, r.uid ?? null, r.date ?? null, r.time ?? null, r.minutes ?? null]),
    ROWS().map((r) => [r.stundenfrage, r.ablauf, r.schritt, null, null, null, null]));
  assert.deepEqual([table().map((r) => r[1]), tableSteps(), headings()[0]],
    [["2026-11-02", "2026-11-04", "2026-11-09", "2026-11-11", "2026-11-16", "2026-11-18"], ALTE_SCHRITTE, EINHEIT[0]], "Termine laut Rahmendaten, das Schema steht jetzt oben");
});

/* ---------- Rahmendaten ---------- */
test("B8, DM 2: Die Rahmendaten schicken nur, was hineingehört, und baseVersion – nie Plan, Stunden, frühere Stände, freie Tage, A-/B-Wochen oder Ausfälle", async () => {
  const abWeeks = [{ monday: "2026-11-16", week: "A" }], schoolBreaks = [{ from: "2026-11-16", to: "2026-11-16", label: "Pädagogischer Tag" }];
  const breaks = [{ from: "2026-12-07", to: "2026-12-08", label: "Exkursion" }];
  for (const [school, own] of Object.entries(SCHOOLS)) {
    const gs = school === "Grundschule", cancelled = gs ? { cancelled: [{ date: "2026-11-11", time: "11:30" }] } : {};
    const params = { breaks, exam: gs ? null : "2026-12-09", notes: "Raum 12", before: [{ until: "2026-11-15", weekdays: [DI] }], schoolBreaks, abWeeks, ...cancelled };
    const st = await open(unitOf({ ...own, params }), { weeks: { gym: abWeeks, gs: abWeeks } });
    type(by("Thema der Einheit"), "Fair streiten"); type(by("Ende"), "2026-12-18");
    await saveFrame();
    const soll = { weekdays: [MO, MI], breaks, start: "2026-11-02", end: "2026-12-18", exam: gs ? null : "2026-12-09", notes: "Raum 12" };
    assert.deepEqual(st.patches, [{ title: "Fair streiten", params: soll, baseVersion: 4 }], school);
  }
});

test("Rahmendaten speichern, während Schema und Tabelle ungespeicherte Änderungen haben: Sie bleiben stehen und lassen sich danach mit der neuen Version speichern", async () => {
  const st = await open(unitOf());
  type(by("Stundenfrage 4"), "Wie streiten wir richtig?");
  edit(); by("Lernschritt 1 entfernen").click();
  type(by("Thema der Einheit"), "Fair streiten");
  await saveFrame();
  assert.deepEqual([Object.keys(st.patches[0]).sort(), st.unit.title, st.unit.rows], [["baseVersion", "params", "title"], "Fair streiten", ROWS()]);
  assert.deepEqual([by("Stundenfrage 4").value, tableSteps()[0], !!unsaved(ablauf()), !!unsaved(schema())], ["Wie streiten wir richtig?", null, true, true]);
  await saveTable();
  assert.deepEqual([st.patches[1].baseVersion, st.unit.rows[3].stundenfrage, st.unit.plan.schritte.length, st.unit.title], [5, "Wie streiten wir richtig?", 2, "Fair streiten"]);
});

test("K25: Schuljahr und Halbjahr stehen nur zur Wahl, wenn es mehr als eine Möglichkeit gibt; gesendet wird nur ein Wechsel (courseId bzw. klass)", async () => {
  const q26 = entry("gy00000011", "Q12-GK", "2026/27"), q27 = entry("gy00000012", "Q12-GK", "2027/28"), a27 = entry(C27, "8A", "2027/28");
  // stehen nie zur Wahl: andere Lerngruppen, ein anderes Fach, die andere Schule
  const others = [entry("gy00000021", "8B", "2027/28"), entry("gy00000022", "8A", "2027/28", { subject: "evrel" }), entry("gy00000023", "Q12-LK", "2027/28"),
    entry("gs9z8y7x6w", "gs9z8y7x6w", "2027/28", { school: "gs", subject: "gs", gs: GSC })];
  const options = (sel) => (sel ? [...$$("option", sel).map((o) => o.textContent.slice(0, /^Q/.test(o.textContent) ? 2 : 7)),
    "gewählt: " + $$("option", sel).findIndex((o) => o.value === sel.value)] : null);
  const cases = [
    ["8A, ein Schuljahr", {}, [], null, null],
    ["8A, zwei Schuljahre", {}, [a27], ["2026/27", "2027/28", "gewählt: 0"], null],
    ["Q1, ein Schuljahr", { klass: "Q1-GK", courseId: q26.id }, [q26], null, ["Q1", "Q2", "gewählt: 0"]],
    ["Q2, zwei Schuljahre", { klass: "Q2-GK", courseId: q27.id }, [q27, q26], ["2026/27", "2027/28", "gewählt: 1"], ["Q1", "Q2", "gewählt: 1"]],
    ["Grundschule", SCHOOLS.Grundschule, [], null, null],
  ];
  for (const [what, own, more, years, halves] of cases) {
    await open(unitOf(own), { courses: [...COURSES, ...others, ...more] });
    assert.deepEqual([options(field(frame(), "Schuljahr")), options(field(frame(), "Halbjahr"))], [years, halves], what);
  }
  /* was außer Titel, Rahmendaten und baseVersion hinausgeht */
  const home = async (own, courses, change) => {
    const st = await open(unitOf(own), { courses });
    change();
    await saveFrame();
    const { title, params, baseVersion, ...rest } = st.patches[0];
    return rest;
  };
  const year = (id) => type(field(frame(), "Schuljahr"), id), half = (k) => type(field(frame(), "Halbjahr"), k), Q1 = { klass: "Q1-GK", courseId: q26.id };
  assert.deepEqual(await home({}, [...COURSES, a27], () => {}), {}, "ohne Wechsel nichts");
  assert.deepEqual(await home({}, [...COURSES, a27], () => year(C27)), { courseId: C27 });
  assert.deepEqual(await home(Q1, [q26, q27], () => year(q27.id)), { courseId: q27.id }, "nur das Schuljahr");
  assert.deepEqual(await home(Q1, [q26, q27], () => half("Q2-GK")), { klass: "Q2-GK" });
  assert.deepEqual(await home(Q1, [q26, q27], () => { year(q27.id); half("Q2-GK"); }), { courseId: q27.id, klass: "Q2-GK" });
});

test("B5, DM 3.4: Liegt der Beginn außerhalb des Schuljahres der Klasse oder des Halbjahres, sagen es die Rahmendaten sofort – verhindert wird es nicht", async () => {
  const q = entry("gy00000011", "Q12-GK", "2026/27"), warned = (start) => { if (start) type(by("Beginn"), start); return /Beginn liegt nicht/.test(frame().textContent); };
  let st = await open(unitOf(), { courses: [...COURSES, entry(C27, "8A", "2027/28")] });
  assert.deepEqual([warned(), ...["2026-07-31", "2026-08-01", "2027-07-31", "2027-08-01"].map(warned)], [false, true, false, false, true], "Schuljahr 1. August bis 31. Juli");
  type(field(frame(), "Schuljahr"), C27);
  assert.equal(warned(), false, "der Hinweis folgt dem gewählten Schuljahr");
  st = await open(unitOf({ klass: "Q1-GK", courseId: q.id }), { courses: [q] });
  assert.deepEqual([warned(), warned("2027-01-31"), warned("2027-02-01")], [false, false, true], "Q1 bis 31. Januar");
  type(field(frame(), "Halbjahr"), "Q2-GK");
  assert.deepEqual([warned(), warned("2027-01-31")], [false, true], "Q2 ab 1. Februar");
  await saveFrame();
  assert.deepEqual([st.unit.klass, st.unit.params.start], ["Q2-GK", "2027-01-31"], "gespeichert wird trotzdem");
  await open(unitOf(SCHOOLS.Grundschule));
  assert.deepEqual([warned(), warned("2026-07-31"), warned("2026-08-01")], [false, true, false], "auch in der Grundschule");
});

test("B8: Ein leerer Stundenplan bleibt leer – er wird beim Speichern nicht still zu „Montag, 45 Minuten“", async () => {
  for (const [school, own] of Object.entries(SCHOOLS)) {
    const st = await open(unitOf({ ...own, ...EMPTY, params: { weekdays: [] } }));
    assert.equal($$("select.cs-day", frame()).length, 0, school + ": kein Termin eingetragen");
    await saveFrame();
    assert.deepEqual(st.patches[0].params.weekdays, [], school);
  }
});

test("B8: Ein neuer oder geänderter Termin braucht einen Beginn, sonst wird nichts gesendet; ein älterer ohne Beginn lässt sich weiter speichern", async () => {
  const alt = { day: 1, minutes: 45, time: null }, unit = () => unitOf({ params: { weekdays: [alt, MI] } }), start = (i) => $$('input[type="time"]', frame())[i];
  let st = await open(unit());
  await saveFrame();
  assert.deepEqual(st.patches[0].params.weekdays, [alt, MI], "älterer Termin ohne Beginn, unverändert");
  for (const [what, i, change] of [["geändert", 0, () => type($$("select.cs-day", frame())[0], "4")], ["neu", 2, () => button(frame(), "+ Termin pro Woche").click()]]) {
    st = await open(unit());
    change();
    await act(button(frame(), "Speichern und Termine berechnen"), "Beginn eintragen");
    assert.deepEqual([st.patches, document.activeElement === start(i)], [[], true], what + ": Meldung, der Cursor steht im Feld");
    type(start(i), "10:00");
    await saveFrame();
    assert.equal(st.patches[0].params.weekdays[i].time, "10:00", what);
  }
});

test("K24, B8: Nach der A-Woche fragen die Rahmendaten nur, solange sie für diese Schule unbekannt ist – die Antwort geht in derselben Anfrage mit und genügt einmal", async () => {
  const A = [{ monday: "2026-11-16", week: "A" }], asks = () => $$('input[type="radio"]', frame()).length > 0;
  const onlyA = () => { $('input[type="checkbox"]', frame()).click(); type($$("select.cs-week", frame())[1], "A"); };
  // die Angabe der anderen Schule zählt nicht
  const st = await open(unitOf(), { weeks: { gs: A } });
  assert.equal(asks(), false, "ohne A- und B-Wochen keine Frage");
  onlyA();
  assert.ok(asks() && /Die Woche ab Montag,/.test(frame().textContent));
  await act(button(frame(), "Speichern und Termine berechnen"), "A-Woche oder eine B-Woche");
  assert.equal(st.patches.length, 0, "ohne Antwort wird nichts gesendet");
  const monday = $("select.tt-mon", frame());
  type(monday, $$("option", monday)[1].value);
  $$('input[type="radio"]', frame()).find((x) => x.value === "B").click();
  await saveFrame();
  assert.deepEqual([st.patches[0].params.weekdays, st.patches[0].schoolWeek], [[MO, { ...MI, week: "A" }], { monday: "2026-11-23", week: "B" }]);
  assert.ok(!asks() && /Diese Woche[^.]*A-Woche/.test(frame().textContent.replace("16.11.2026", "")), "danach steht nur noch da, was diese Woche ist");
  await saveFrame();
  assert.ok(!("schoolWeek" in st.patches[1]));
  // schon bekannt: keine Frage
  const known = await open(unitOf(), { weeks: { gym: A } });
  onlyA();
  assert.equal(asks(), false);
  await saveFrame();
  assert.deepEqual([known.patches[0].params.weekdays[1].week, "schoolWeek" in known.patches[0]], ["A", false]);
});

test("„Stundenplan aus den Kurseinstellungen übernehmen“ gibt es nur bei einem Unterschied; nur danach geht timesFrom mit (der Tag, ab dem er in der Klasse gilt)", async () => {
  const TEXT = "Stundenplan aus den Kurseinstellungen übernehmen", of = (weekdays, validFrom = null) => unitOf({ course: { weekdays, classSize: 24, gs: null, validFrom } });
  for (const [what, weekdays] of [["gleich", [MO, MI]], ["gleich in anderer Reihenfolge", [MI, MO]], ["in der Klasse keiner eingetragen", []]]) {
    await open(of(weekdays));
    assert.equal(has(frame(), TEXT), null, what);
  }
  let st = await open(of([DI], "2026-11-30"));
  assert.ok(has(frame(), TEXT));
  await saveFrame();
  assert.deepEqual([st.patches[0].params.weekdays, "timesFrom" in st.patches[0]], [[MO, MI], false], "nicht übernommen");
  for (const validFrom of ["2026-11-30", null]) {   // null: in der Klasse von Anfang an
    st = await open(of([DI], validFrom));
    button(frame(), TEXT).click();
    await saveFrame();
    assert.deepEqual([st.patches[0].params.weekdays, st.patches[0].timesFrom], [[DI], validFrom]);
  }
});

test("3.H4: Bringt „Stundenplan aus den Kurseinstellungen übernehmen“ die ersten Termine in A- oder B-Wochen mit, steht auch bei mehreren Stundenplänen sofort da, was diese Woche ist – oder die Frage danach", async () => {
  const A = [{ monday: "2026-11-16", week: "A" }], DIA = { ...DI, week: "A" }, said = () => $$(".tt-ask", frame()).map((x) => x.textContent).join("");
  for (const weeks of [{ gym: A }, {}]) {
    const st = await open(unitOf({ params: { before: [{ until: "2026-11-29", weekdays: [MO] }], weekdays: [MI] }, course: { weekdays: [DIA], classSize: 24, gs: null, validFrom: "2026-11-30" } }), { weeks });
    assert.deepEqual([$$(".unit-state", frame()).length, said()], [2, ""]);
    button(frame(), "Stundenplan aus den Kurseinstellungen übernehmen").click();
    const radios = $$('input[type="radio"]', frame());
    assert.deepEqual([radios.length, /^Diese Woche .* ist eine A-Woche/.test(said())], weeks.gym ? [0, true] : [2, false]);
    if (radios.length) radios.find((x) => x.value === "B").click();
    await saveFrame();
    assert.deepEqual([st.patches[0].params.weekdays, st.patches[0].timesFrom, st.patches[0].schoolWeek], [[DIA], "2026-11-30", weeks.gym ? undefined : { monday: "2026-11-16", week: "B" }]);
  }
});

/* Stände im Zeitraum der Einheit, wie sie untereinander stehen → [[Überschrift, [Beginn je Zeile zum Ändern] oder null], …] */
const states = () => $$(".unit-state", frame()).map((x) => [$("p", x).textContent.replace(/\s+/g, " ").trim(), $$(".cs-rows", x).length ? $$("input.cs-time", x).map((i) => i.value) : null]);
test("DM 4.3, 3.H4 A7: In den Rahmendaten hat jeder Stand des Stundenplans aus dem Zeitraum der Einheit seine eigenen Zeilen, andere nicht; was vorbei ist, bleibt", async () => {
  const alt = { until: "2026-10-31", weekdays: [DI] }, erst = { until: "2026-11-29", weekdays: [MO] };
  let st = await open(unitOf({ params: { before: [alt, erst], weekdays: [MI] } }));
  const text = () => $("fieldset", frame()).textContent;
  assert.deepEqual(states(), [["bis So, 29.11.:", ["08:00"]], ["ab Mo, 30.11.:", ["11:30"]]]);
  assert.doesNotMatch(text(), /31\.10\.|01\.11\.|09:00/, "der Stand vor dem Zeitraum");
  await saveFrame();
  assert.deepEqual([st.patches[0].params.weekdays, st.patches[0].times], [[MI], [{ until: "2026-11-29", weekdays: [MO] }]], "der frühere geht mit seinem letzten Tag mit");
  st = await open(unitOf({ params: { before: [alt] } }));
  assert.deepEqual(states(), [], "nur ein Stand im Zeitraum: keine Überschriften");
  assert.doesNotMatch(text(), /31\.10\.|01\.11\.|09:00/);
  await saveFrame();
  assert.ok(!("times" in st.patches[0]));
  // drei Stände; der erste endete gestern und steht nur noch als Text da
  st = await open(unitOf({ params: { before: [{ until: "2026-11-17", weekdays: [DI] }, erst], weekdays: [MI] } }));
  assert.deepEqual(states(), [["bis Di, 17.11.: Di 09:00–09:45", null], ["Mi, 18.11. bis So, 29.11.:", ["08:00"]], ["ab Mo, 30.11.:", ["11:30"]]]);
  type($$("input.cs-time", frame())[0], "10:00");
  await saveFrame();
  assert.deepEqual([st.patches[0].times, st.patches[0].params.weekdays], [[{ until: "2026-11-29", weekdays: [{ ...MO, time: "10:00" }] }], [MI]], "jeder Stand für sich");
  // ohne Beginn zählt der Zeitraum ab heute, ohne Ende ist er offen
  await open(unitOf({ params: { start: null, end: null, before: [{ until: "2026-11-17", weekdays: [DI] }, { until: "2027-01-12", weekdays: [MO] }], weekdays: [MI] } }));
  assert.deepEqual(states(), [["bis Di, 12.01.:", ["08:00"]], ["ab Mi, 13.01.:", ["11:30"]]], "der Stand bis gestern fehlt");
  // die letzte Stunde (30.11.) liegt nach dem Ende der Einheit, und der jüngste Plan beginnt erst dort: Er steht mit seinem Tag da, nicht als der, der bis zum Ende gilt. Ein Ende vor dem Beginn ist keines
  for (const end of ["2026-11-27", "2026-10-02"]) {
    await open(unitOf({ params: { end, before: [erst], weekdays: [MI] } }));
    assert.deepEqual(states(), [["bis So, 29.11.:", ["08:00"]], ["ab Mo, 30.11.:", ["11:30"]]], end);
  }
});
/* ---------- Was beim Prüfen der Tests noch unbemerkt geblieben wäre ---------- */
test("K20, DM 5.2: Löschen lässt sich in der Tabelle nur eine Stunde ohne Sitzung", async () => {
  await open(unitOf());
  assert.deepEqual(lines().map((tr, i) => !!$('[aria-label="Stunde ' + (i + 1) + ' löschen"]', tr)), [false, false, false, true, false, true]);
});
test("B6: In der Tabelle einen anderen Lernschritt oder „–“ gewählt: im Schema sofort, danach gespeichert", async () => {
  const st = await open(unitOf());
  type(by("Lernschritt 1"), "2"); type(by("Lernschritt 4"), "");
  assert.deepEqual(entries(schema()).filter((e) => [1, 4].includes(e[1])).map((e) => [e[1], e[0]]), [[1, STREIT], [4, OHNE]]);
  await saveTable();
  assert.deepEqual(stepOf(st.unit), [STREIT, INTERESSEN, INTERESSEN, null, STREIT, null]);
});
test("B6: Jede Änderung zählt als ungespeichert – ein Klick auf eine Sitzung fragt danach nach, auch der auf „Ausgefallen: …“", async () => {
  const wege = { Pfeil: () => by("Stunde 4 nach oben").click(), "Löschen": () => by("Stunde 4 löschen").click(), "Einfügen": () => button(ablauf(), "+ Stunde").click(),
    Lernschritt: () => type(by("Lernschritt 1"), "2"), Ablauf: () => type(by("Ablauf 1"), "- Neu"), "Schritt entfernt": () => { edit(); by("Lernschritt 1 entfernen").click(); button(schema(), "Ansicht").click(); } };
  for (const [was, tun] of Object.entries(wege)) {
    await open(unitOf()); tun();
    $('.lp-s a[href="' + link("b2") + '"]').click();
    assert.ok(dialog(), was + ": Rückfrage");
    await answer("Abbrechen");
  }
  for (const [was, u, tun] of [["Stundenplan übernommen", { course: { weekdays: [DI], classSize: 24, gs: null, validFrom: null } }, () => button(frame(), "Stundenplan aus den Kurseinstellungen übernehmen").click()],
    ["Ausfall entfernt", { params: { breaks: [{ from: "2026-12-07", to: "2026-12-08", label: "Exkursion" }] } }, () => $('[aria-label="Entfernen"]', frame()).click()]]) {
    await open(unitOf(u)); tun();
    $('.unit-table a[href="' + link("c3") + '"]').click();
    assert.ok(dialog(), was);
    await answer("Abbrechen");
  }
  const u = unitOf(SCHOOLS.Grundschule);
  u.lessons.push({ ...sessionOf(row("c9", "Ausgefallen", null, "2026-11-11", "11:30", 90)), row: null, cancelled: true });
  await open(u);
  type(by("Stundenfrage 4"), "Meine Eingabe");
  $(".unit-cancelled a").click();
  assert.ok(dialog() && !document._navigations.length && !globalThis.__go.length, "Ausgefallen");
  await answer("Abbrechen");
});
test("B6: „Leupold-Schema speichern“ steht da, solange etwas ungespeichert ist – auch in der Ansicht", async () => {
  const st = await open(unitOf()), da = () => button(schema(), "Leupold-Schema speichern").rendered;
  assert.equal(da(), false, "nichts geändert");
  edit(); by("Lernschritt 3 nach oben").click(); button(schema(), "Ansicht").click();
  assert.equal(da(), true, "geändert, wieder in der Ansicht");
  await act(button(schema(), "Leupold-Schema speichern"), "Einheit gespeichert.");
  assert.deepEqual([st.patches.length, da()], [1, false]);
});
test("B7: Laufen die Termine schon beim Öffnen nicht der Reihe nach, steht der Hinweis gleich da; „Termine neu verteilen“ nennt er nur, wenn noch eine Stunde aussteht", async () => {
  const u = unitOf({ rows: ROWS().map((r, i) => (i === 2 ? { ...r, date: "2026-12-02" } : r)) }), hint = () => $(".unit-order", ablauf())?.textContent ?? "";
  await open(u);
  assert.match(hint(), /nicht der Reihe nach: Stunde 4 .*Termine neu verteilen/);
  await open(unitOf({ rows: [ROWS()[1], ROWS()[0]] }));
  assert.match(hint(), /Stunde 2 liegt früher/); assert.doesNotMatch(hint(), /neu verteilen/, "beide haben schon begonnen");
});
test("B5, DM 3.4: Der Hinweis zum Beginn steht schon beim Öffnen da; ein Ende vor dem Beginn nennt er sofort", async () => {
  await open(unitOf({ params: { start: "2026-07-20" } }));
  assert.match(frame().textContent, /Beginn liegt nicht im Schuljahr 2026\/27/);
  const ende = $('[aria-label="Ende"]', frame());
  type(ende, "2026-07-01");
  assert.match(frame().textContent, /Das Ende der Einheit liegt vor ihrem Beginn und zählt deshalb nicht\./);
  type(ende, "2026-12-11");
  assert.doesNotMatch(frame().textContent, /vor ihrem Beginn/);
  // was daran hängt: Fehlt das Ende, soll es eingetragen werden; steht ein falsches da, sind die Angaben zu prüfen
  for (const [end, terms, free] of [[null, "Noch keine Termine – bitte Stundenplan, Beginn und Ende eintragen.", "Sie gelten, sobald Beginn und Ende eingetragen sind."], ["2026-07-01", "Noch keine Termine – bitte Beginn und Ende prüfen.", "Sie gelten, sobald Beginn und Ende zusammenpassen."]]) {
    await open(unitOf({ params: { start: "2026-11-02", end } }));
    assert.ok([terms, free].every((x) => frame().textContent.includes(x)), String(end));
  }
});
test("K22: Kommt eine verschobene Stunde beim Speichern an ihren Platz zurück, sagt es eine Meldung", async () => {
  await open(unitOf());
  by("Stunde 3 nach unten").click();
  uhr = S.berlinTime("2026-11-23", "08:05");
  await saveTable();
  assert.ok(toasts().includes("Stunde 3 hat inzwischen begonnen und behält ihren Termin."), toasts().join(" | "));
});
test("B7: Nach einem Pfeil bleibt der Fokus bei der Stunde", async () => {
  await open(unitOf());
  by("Stunde 5 nach oben").click();
  assert.equal(document.activeElement.getAttribute("aria-label"), "Stunde 4 nach oben");
});
test("K24, B8: Die Grundschule fragt nach ihrer eigenen A-Woche; die Angabe des Gymnasiums zählt dort nicht", async () => {
  const A = [{ monday: "2026-11-16", week: "A" }];
  for (const [weeks, frage] of [[{ gym: A }, true], [{ gs: A }, false]]) {
    await open(unitOf(SCHOOLS.Grundschule), { weeks });
    $('input[type="checkbox"]', frame()).click();
    assert.equal($$('input[type="radio"]', frame()).length > 0, frage);
  }
});
test("Jede sichtbare Beschriftung in den Rahmendaten und im Leupold-Schema gehört zu genau einem Feld", async () => {
  await open(unitOf());
  edit();
  for (const [wo, el] of [["Rahmendaten", frame()], ["Schema", schema()]]) for (const l of $$(".field label", el)) {
    if ($("input", l)) continue;   // umschließt ihr Feld
    const id = l.getAttribute("for"), group = l.closest('[role="group"]');
    assert.ok(id ? $$("#" + id).length === 1 && l.parentNode.contains($("#" + id)) : group && group.getAttribute("aria-labelledby") === l.id, wo + ": „" + l.textContent + "“");
  }
});
test("Schließen oder neu laden mit ungespeicherten Änderungen: Der Browser fragt nach – bei der Tabelle und bei den Rahmendaten, sonst und nach dem Speichern nicht", async () => {
  const asks = () => { const e = new D.Event("beforeunload", { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; };
  await open(unitOf());
  assert.equal(asks(), false, "nichts geändert");
  type(by("Stundenfrage 4"), "Neu"); assert.equal(asks(), true, "Tabelle");
  await saveTable(); assert.equal(asks(), false, "gespeichert");
  type(by("Beginn"), "2026-11-03"); assert.equal(asks(), true, "Rahmendaten");
  globalThis.__leave(); assert.equal(asks(), false, "Seite verlassen");
});
test("DM 5.4: Die Seite nennt beim Speichern jede Stunde, die durch Tauschen oder Löschen auf einem Platz ohne Beginn steht (platz) – ein von Hand gesetztes Datum nicht", async () => {
  const rows = (...xs) => ROWS().slice(2, 2 + xs.length).map((r, i) => ({ ...r, date: xs[i][0], time: xs[i][1] })), T = "2026-11-23", V = "2026-11-30";
  const sent = async (list, act) => { const st = await open(unitOf({ rows: rows(...list), mit: ["c3"] })); act(); await saveTable(); return st.patches[0].rows.map((r) => [r.uid ? r.uid.slice(0, 2) : "neu", r.date, r.time, r.platz === true]); };
  const down = () => by("Stunde 1 nach unten").click();
  assert.deepEqual(await sent([[T, "08:00"], [V, null]], down), [["d4", T, "08:00", false], ["c3", V, null, true]], "zwei Tage");
  assert.deepEqual(await sent([[T, "08:00"], [T, null]], down), [["d4", T, "08:00", false], ["c3", T, null, true]], "derselbe Tag");
  assert.deepEqual(await sent([[T, "08:00"], [V, null]], () => { down(); by("Stunde 1 löschen").click(); }), [["c3", V, null, true]], "danach gelöscht");
  assert.deepEqual(await sent([[T, "08:00"], [V, null]], () => { down(); by("Stunde 2 nach oben").click(); }), [["c3", T, "08:00", false], ["d4", V, null, false]], "zurückgetauscht");
  assert.deepEqual(await sent([[T, "08:00"], [V, null]], () => { down(); type(by("Datum Stunde 2"), "2026-12-07"); }), [["d4", T, "08:00", false], ["c3", "2026-12-07", null, false]], "danach von Hand umdatiert");
  assert.deepEqual(await sent([[T, "08:00"], [V, null]], () => { button(ablauf(), "+ Stunde").click(); type(by("Stundenfrage 3"), "Neu"); by("Stunde 3 nach oben").click(); }),
    [["c3", T, "08:00", false], ["neu", V, null, true], ["d4", null, null, false]], "eine neue Stunde");
});
