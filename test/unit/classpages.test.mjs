// Seiten „Klassen & Unterrichtseinheiten“ (public/classes.js) im Browser-Ersatz (fake-dom.mjs): Übersicht beider Schulen, Formular „Neue Klasse / neuer Kurs“,
// Seite einer Klasse bzw. eines Kurses, neue und alte Adressen (samt der Weiche in teacher.js). Geprüft gegen den Auftrag docs/umbau/pakete/3-H2.md (B2, B3, B4,
// B9; Kriterien 17, 18, 19, 25, 26, 27) und docs/umbau/DATENMODELL.md (3.2, 3.3, 3.5, 3.6, 4.1, 5.2, 5.5, 12). Der Server ist eine Attrappe im Speicher (serve):
// Felder und Reihenfolge wie in worker/classes.js, units.js und lessons.js; was nicht nachgebildet ist, wirft einen Fehler. Die Uhr steht (Date.now) – kein Test
// hängt am heutigen Tag. Was es nur in der Grundschule gibt, prüft gspages.test.mjs, das Eingeben des Stundenplans timetable.test.mjs. Alle Daten sind erfunden.
import test, { after, afterEach, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { readFileSync, readdirSync } from "node:fs";
const { installDom, stubs } = await import("./fake-dom.mjs");
register(stubs);
// Attrappe für teacher.js, die mitzählt: Die Übersicht startet die Hintergrundaufträge (B2)
const JOBS = "export const printPending = () => { globalThis.__jobs.push('printPending'); }, cardsPendingRun = () => { globalThis.__jobs.push('cardsPendingRun'); };";
register("data:text/javascript," + encodeURIComponent("export async function resolve(s, c, n) { const r = await n(s, c); if (!s.endsWith('/teacher.js')) return r; " +
  "return { url: 'data:text/javascript,' + encodeURIComponent('export * from ' + JSON.stringify(r.url) + ';' + " + JSON.stringify(JOBS) + "), shortCircuit: true }; }"));
const D = installDom({ hash: "#/lk/klassen" });
const S = await import("../../public/shared.js");
const { ApiError } = await import("../../public/ui.js");
const { KC_SEK1 } = await import("../../public/bases-detect.js");
const CL = await import("../../public/classes.js");
const { route, T } = await import("../../public/teacher.js?weiche");   // die echte Weiche der Adressen (DM 12) – ohne den Zusatz käme die Attrappe
const css = readFileSync(new URL("../../public/styles.css", import.meta.url), "utf8");

const realNow = Date.now, replaced = [], scrolled = [];
let clock = 0, seq = 0;
Date.now = () => clock;
after(() => { Date.now = realNow; });
const at = (day, time = "10:00") => { clock = S.berlinTime(day, time); };   // Uhr stellen, Berliner Zeit
location.replace = (url) => { replaced.push(url); };
Element.prototype.scrollIntoView = function () { scrolled.push(this); };
// fake-dom.mjs kennt :not(…) nicht; die Klassenseite sucht damit das erste Textfeld eines Formulars
const plainQuery = Element.prototype.querySelector;
Element.prototype.querySelector = function (sel) {
  const m = /^(\w+):not\((.+)\)$/.exec(sel);
  return m ? this.querySelectorAll(m[1]).find((el) => !el.matches(m[2])) || null : plainQuery.call(this, sel);
};
beforeEach(() => {
  at("2026-11-11");   // Mittwoch im ersten Halbjahr des Schuljahres 2026/27
  if (globalThis.__leave) globalThis.__leave();
  for (const el of $$(".modal-back, #toasts .toast")) el.remove();
  globalThis.__go = []; globalThis.__jobs = []; globalThis.__domErrors = [];
  replaced.length = 0; scrolled.length = 0;
});
afterEach(() => assert.deepEqual(globalThis.__domErrors.map(String), [], "Fehler beim Bedienen der Seite"));

/* ---------- Seite lesen und bedienen ---------- */
const $ = (s, root = document) => root.querySelector(s), $$ = (s, root = document) => [...root.querySelectorAll(s)];
const txt = (x) => (typeof x === "string" ? x : x ? x.textContent : "").replace(/\s+/g, " ").trim();   // geschützte Leerzeichen zählen wie einfache
const says = (x, parts) => { for (const p of parts) assert.ok(txt(x).includes(p), "„" + p + "“ fehlt in: " + txt(x)); };
const main = () => $("main"), href = (el) => (el ? el.getAttribute("href") : null);
const button = (root, label) => $$("button", root).find((b) => txt(b) === label) || null;
const heading = (text, root = main()) => $$("h2", root).find((x) => txt(x) === text) || null, part = (text) => heading(text).parentNode;
const link = (to, root = main()) => $$("a", root).find((a) => href(a) === to) || null;
const comesFirst = (a, b) => !!(a.compareDocumentPosition(b) & 4);
const isOpen = (el) => el.localName !== "details" || !!el.open || el.hasAttribute("open");
const type = (el, v) => { el.focus(); el.value = v; D.fire(el, "input"); D.fire(el, "change"); };
const settle = () => D.sleep(5), submit = async (form) => { D.fire(form, "submit"); await settle(); };
// Auswahl nach ihrer sichtbaren Beschriftung („Q2“ findet auch „Q2 (ab 1. Februar)“)
const choice = (form, label) => $$("label", form).find((l) => l.rendered && $("input", l) && (txt(l) === label || txt(l).startsWith(label + " (")));
const pick = (form, ...labels) => { for (const l of labels) { assert.ok(choice(form, l), "keine Auswahl „" + l + "“"); $("input", choice(form, l)).click(); } };
const legends = (form) => $$("fieldset", form).filter((f) => f.rendered).map((f) => txt($("legend", f)));
const group = (form, legend) => $$("fieldset", form).find((f) => f.rendered && txt($("legend", f)) === legend) || null;
const options = (form, legend) => $$("label", group(form, legend)).map(txt);
const chosen = (form, legend) => $$("label", group(form, legend)).filter((l) => $("input", l).checked).map(txt);

/* ---------- Daten, wie der Server sie liefert ---------- */
const nextId = (school) => school + (++seq).toString(16).padStart(8, "0"), id16 = (key) => key.repeat(16 / key.length);
const entry = (o) => ({ schoolYear: "2026/27", members: null, classSize: null, weekdays: [], times: [], updatedAt: 1, gs: null, ...o });
/* Klasse oder Kurs am Gymnasium: gym("8A"), gym("8-K", {subject: "ethik", members}), gym("Q12-GK") */
const gym = (groupKey, o = {}) => entry({ id: nextId("gy"), school: "gym", subject: "powi", groupKey, klasses: S.courseGroupClasses(groupKey),
  label: S.courseGroupLabel(groupKey), ...o });
/* Kurs der Grundschule: gs(2, "ab") */
const gs = (grade, letters, { subjectName = "", ...o } = {}) => {
  const id = nextId("gs"), year = o.schoolYear || "2026/27", religion = !subjectName;
  const k = { id, grade, classes: [...letters], religion, subjectName: subjectName || "Religion", description: "", schoolYear: year }, label = S.gsCourseLabel(k);
  return entry({ id, school: "gs", subject: "gs", groupKey: id, klasses: [id], label, gs: { ...k, label, short: S.gsCourseShort(k), gradeText: S.gsGradeText(k) }, ...o });
};
const lesson = (key, c, date, o = {}) => ({ id: id16(key), subject: c.subject, klass: c.klasses[0], title: "Sitzung " + key, topic: "", date, durationMin: 45, code: "ABC234",
  unitId: null, unitRow: null, courseId: c.id, substitute: null, createdAt: ++seq, updatedAt: seq, hasPortal: false, hasStop: false, hasHomework: false, studentCount: 0,
  startTime: date ? "08:00" : null, ...(c.gs ? { cancelled: false, hasParentLink: false, hasSummary: false } : {}), ...o });
/* Einheit mit einer Stunde je Datum (null = ohne Termin) → {unit, lessons, id, sid(n) = Kennung der Sitzung zu Stunde n}; none = Nummern der Stunden ohne Sitzung */
const plan = (key, c, days, { none = [], start = null, end = null, klass = c.klasses[0], ...o } = {}) => {
  const id = id16(key), rows = days.map((date, i) => ({ uid: key + "r" + (i + 1), stundenfrage: "Frage " + (i + 1), date, time: date ? "08:00" : null, minutes: 45, ablauf: [],
    schritt: null }));
  const all = rows.map((r, i) => lesson(key + (i + 1), c, r.date, { klass, unitId: id, unitRow: r.uid })), lessons = all.filter((l, i) => !none.includes(i + 1));
  const params = { start, end, exam: null, weekdays: [], breaks: [], notes: "" };
  const unit = { id, subject: c.subject, klass, courseId: c.id, title: "Einheit " + key, status: "geplant", params, plan: {}, rows, version: 1, source: null,
    createdAt: ++seq, updatedAt: seq, lessonCount: lessons.length, slotCount: 0, ...o };
  return { unit, lessons, id, sid: (n) => id16(key + n) };
};
const together = (...plans) => ({ units: plans.map((p) => p.unit), lessons: plans.flatMap((p) => p.lessons) });

/* Server im Speicher → Liste der Anfragen; routes = weitere [Muster, Antwort], sie gehen vor. Klassen: neuestes Schuljahr zuerst, dann Fach und Lerngruppe; Einheiten: zuletzt
   angelegte zuerst; Sitzungen: späteste zuerst, mit recent die zuletzt geänderten */
const CALENDAR = { ok: true, weeks: { gym: [], gs: [] }, freeDays: [] };
const NOT_FOUND = "Diese Klasse bzw. diesen Kurs gibt es nicht (mehr).";
const PORTAL = "**1) Einstieg**\n- Karikatur beschreiben\n⏸ Zwischenstopp\n**2) Gruppenarbeit**\n- Plakat gestalten";
function serve({ courses = [], units = [], lessons = [], subjects = {}, bases = [] } = {}, routes = []) {
  const calls = [], of = (list, id) => list.filter((x) => x.courseId === id);
  const desc = (f) => (a, b) => (f(a) === f(b) ? b.createdAt - a.createdAt : f(a) < f(b) ? 1 : -1), asc = (f) => (a, b) => (f(a) === f(b) ? 0 : f(a) < f(b) ? -1 : 1);
  const config = (s) => ({ grades: ["8", "9", "10", "E", "Q"], gradeNotes: {}, rules: "", complete: true, courseMode: s !== "powi", courses: {}, ...subjects[s] });
  const out = (c) => {
    const us = of(units, c.id), ls = of(lessons, c.id), counts = { units: us.length, lessons: ls.filter((l) => !l.cancelled).length };
    return { ...c, counts, hasContent: us.length + ls.length > 0, revise: us.filter((u) => u.revise && u.revise.open).length };
  };
  const one = (id) => { const c = courses.find((x) => x.id === id); if (!c) throw new ApiError(NOT_FOUND, 404, { code: "not_found" }); return c; };
  const sorted = () => courses.map(out).sort(asc((c) => c.subject + " " + c.groupKey)).sort((a, b) => asc((c) => c.schoolYear)(b, a));
  const known = [...routes,
    [/^GET \/api\/teacher\/courses$/, () => ({ ...CALENDAR, schoolYear: S.schoolYearOf(S.berlinToday()).label, courses: sorted() })],
    [/^GET \/api\/teacher\/courses\/(\w+)$/, (m) => ({ ...CALENDAR, course: out(one(m[1])) })],
    [/^GET \/api\/teacher\/units\?course=(\w+)$/, (m) => ({ ok: true, units: of(units, one(m[1]).id).sort(desc((u) => u.createdAt)) })],
    [/^GET \/api\/teacher\/lessons\?course=(\w+)$/, (m) => ({ ok: true, lessons: of(lessons, one(m[1]).id).sort(desc((l) => l.date || "")) })],
    [/^GET \/api\/teacher\/lessons\?recent=(\d+)$/, (m) => ({ ok: true, lessons: lessons.slice().sort(desc((l) => l.updatedAt)).slice(0, Number(m[1])) })],
    [/^GET \/api\/teacher\/lessons\/(\w{16})$/, (m) => ({ ok: true, lesson: { ...lessons.find((l) => l.id === m[1]), portal: PORTAL } })],
    [/^GET \/api\/teacher\/subjects$/, () => ({ ok: true, subjects: { powi: config("powi"), evrel: config("evrel"), ethik: config("ethik") } })],
    [/^GET \/api\/teacher\/bases\?subject=\w+$/, () => ({ ok: true, bases })], [/^GET \/api\/teacher\/basis\?subject=gs&klass=\w+$/, () => ({ ok: true, missing: [], docs: [] })]];
  globalThis.__tapi = async (method, path, o = {}) => {
    calls.push({ method, path, body: o.body === undefined ? undefined : JSON.parse(JSON.stringify(o.body)) });
    for (const [re, fn] of known) { const m = re.exec(method + " " + path); if (m) return fn(m, o.body || {}); }
    throw new ApiError("nicht nachgebildet: " + method + " " + path, 404, { code: "not_found" });
  };
  return calls;
}
const sent = (calls) => calls.filter((c) => c.method !== "GET");
const openOverview = async (data, routes) => { const calls = serve(data, routes); await CL.classesPage(); await settle(); return calls; };
const openForm = async (data, routes) => { const calls = serve(data, routes); await CL.newClassPage(); await settle(); return { form: $("main form"), calls }; };
const openClass = async (c, data = {}, routes = []) => { const calls = serve({ courses: [c], ...data }, routes); await CL.classPage(c.id); await settle(); return calls; };
const TUESDAY = { day: 2, minutes: 45, time: "08:00" };

/* ========== Übersicht (B2) ========== */
const HOME = "#/lk/klassen", tile = (c) => link(HOME + "/" + c.id), past = () => $$("main details").find((d) => txt($("summary", d)) === "Frühere Schuljahre") || null;
const names = (root, all) => $$("a", root).map((a) => all.find((c) => href(a) === HOME + "/" + c.id)).filter(Boolean).map((c) => (c.gs ? c.gs.short : c.groupKey));

test("B2: Übersicht mit dem Knopf „Neue Klasse / neuer Kurs“ und den Gruppen „Gymnasium“ (blau) und „Grundschule“ (grün), je Gruppe nach Jahrgang", async () => {
  const all = [...["10B", "Q34-LK", "EA", "8A", "Q12-GK", "6C"].map((k) => gym(k)), gym("9-K", { subject: "evrel", members: ["9A", "9C"] }),
    gs(4, "a"), gs(2, "ab"), gs(3, "c", { subjectName: "Sachunterricht" })];
  await openOverview({ courses: all });
  assert.equal(txt($("main h1")), "Klassen & Unterrichtseinheiten");
  assert.equal(txt(link(HOME + "/neu")), "Neue Klasse / neuer Kurs");
  assert.deepEqual(names(part("Gymnasium"), all), ["6C", "8A", "9-K", "10B", "EA", "Q12-GK", "Q34-LK"]);
  assert.deepEqual(names(part("Grundschule"), all), ["Religion 2ab", "Sachunterricht 3c", "Religion 4a"]);
  const colour = (box) => {
    const sel = '.class-school[data-school="' + box.dataset.school + '"]';
    assert.ok(css.includes(sel), "styles.css ohne " + sel);
    return /--tc:\s*var\((--\w+)\)/.exec(css.slice(css.indexOf(sel)))[1];
  };
  assert.deepEqual([colour(part("Gymnasium")), colour(part("Grundschule"))], ["--blau", "--gruen"]);
});

test("B2: Eine Gruppe ohne Klasse entfällt (frühere Schuljahre zählen nicht); gibt es gar keine Klasse, steht dort der Satz mit „Neue Klasse / neuer Kurs“", async () => {
  const groups = () => ["Gymnasium", "Grundschule", "Zuletzt bearbeitet"].filter((t) => heading(t));
  await openOverview({ courses: [gym("8A")] });
  assert.deepEqual(groups(), ["Gymnasium"]);
  await openOverview({ courses: [gs(2, "a"), gym("8A", { schoolYear: "2025/26" })] });
  assert.deepEqual(groups(), ["Grundschule"]);
  await openOverview({});
  assert.deepEqual([groups(), !!past()], [[], false]);
  says(main(), ["Noch keine Klassen – legen Sie mit „Neue Klasse / neuer Kurs“ die erste an."]);
});

test("B2: Eine Kachel nennt Name, Fach, Termine, Schülerzahl und Zahl der Sitzungen; „überarbeiten“ steht nur dort, wo eine Einheit es verlangt", async () => {
  const k = gym("8A", { classSize: 27, weekdays: [TUESDAY, { day: 4, minutes: 90, time: "09:50", week: "A" }] });
  const e = gym("9-K", { subject: "ethik", members: ["9A", "9C"], classSize: 19 }), g = gs(2, "ab", { classSize: 22, weekdays: [{ day: 3, minutes: 45, time: "10:45" }] });
  const revise = (open) => ({ revise: { open, items: [], canUndo: false } });
  await openOverview({ courses: [k, e, g], ...together(plan("a", k, ["2026-11-03", "2026-11-10", "2026-11-17"], revise(1)), plan("b", e, ["2026-11-12"], revise(0))) });
  says(tile(k), ["8A", "Politik und Wirtschaft", "Di 08:00", "Do 09:50", "A-Woche", "27 Schüler:innen", "3 Sitzungen", "überarbeiten"]);
  says(tile(e), ["Kurs Jg. 9", "Ethik", "19 Schüler:innen", "1 Sitzung"]);
  says(tile(g), ["Religion 2ab", "Mi 10:45", "22 Kinder", "keine Sitzungen"]);
  assert.deepEqual([e, g].map((c) => /überarbeiten|1 Sitzungen/.test(txt(tile(c)))), [false, false]);
});

test("B2: Klassen eines kommenden Schuljahres stehen in ihrer Gruppe dabei und nennen es", async () => {
  const all = [gym("10B"), gym("9A", { schoolYear: "2027/28" }), gym("8A"), gs(3, "a", { schoolYear: "2027/28" })];
  await openOverview({ courses: all });
  assert.deepEqual([names(part("Gymnasium"), all), names(part("Grundschule"), all)], [["8A", "9A", "10B"], ["Religion 3a"]]);
  assert.deepEqual(all.map((c) => txt(tile(c)).includes("Schuljahr 2027/28")), [false, true, false, true]);
});

test("B2/Kriterium 17: „Frühere Schuljahre“ ist zugeklappt, nennt je Gruppe Schuljahr und Schule und steht vor „Zuletzt bearbeitet“; ihre Klassen stehen nur dort", async () => {
  const all = [gym("8A"), gym("7C", { schoolYear: "2025/26" }), gs(1, "b", { schoolYear: "2025/26" }), gym("6C", { schoolYear: "2024/25" })];
  await openOverview({ courses: all, lessons: [lesson("a1", all[0], "2026-11-10")] });
  assert.ok(past() && !isOpen(past()), "zugeklappt");
  assert.deepEqual(names(past(), all).sort(), ["6C", "7C", "Religion 1b"]);
  const groups = $$("h2", past()).map((x) => [txt(x), names(x.parentNode.children[x.parentNode.children.indexOf(x) + 1], all)]);
  assert.deepEqual(groups, [["Schuljahr 2025/26 · Gymnasium", ["7C"]], ["Schuljahr 2025/26 · Grundschule", ["Religion 1b"]], ["Schuljahr 2024/25 · Gymnasium", ["6C"]]]);
  assert.deepEqual([names(part("Gymnasium"), all), !!heading("Grundschule")], [["8A"], false]);
  assert.ok(comesFirst(past(), heading("Zuletzt bearbeitet")) && !heading("Zuletzt bearbeitet", past()));
});

test("B2: „Zuletzt bearbeitet“ zeigt die sechs zuletzt geänderten Sitzungen beider Schulen, die neueste zuerst, mit Klasse bzw. Kurs", async () => {
  const k = gym("Q12-GK"), g = gs(2, "ab"), old = gym("8A", { schoolYear: "2025/26" });
  // je Sitzung Klasse, Datum und Zeitpunkt der letzten Änderung – beides läuft verschieden
  const list = [[k, "2026-11-20", 50], [g, "2026-11-04", 80], [old, "2026-06-10", 70], [k, "2026-09-01", 90], [g, null, 60], [k, "2026-11-10", 10], [g, "2026-11-18", 20],
    [k, "2026-10-01", 40]];
  await openOverview({ courses: [k, g, old], lessons: list.map(([c, date, updatedAt], i) => lesson("a" + (i + 1), c, date, { updatedAt })) });
  const items = $$("a", part("Zuletzt bearbeitet"));
  assert.deepEqual(items.map(href), ["a4", "a2", "a3", "a5", "a1", "a8"].map((x) => "#/lk/s/" + id16(x)));
  assert.deepEqual(items.map((a) => ["Q1 GK", "Religion 2ab", "8A"].find((n) => txt(a).includes(n))), ["Q1 GK", "Religion 2ab", "8A", "Religion 2ab", "Q1 GK", "Q1 GK"]);
});

test("Kriterium 17/DM 3.6: Eine Klasse mit Einheiten fehlt nicht und lässt sich öffnen, auch wenn ihr Jahrgang nicht mehr in den Fach-Einstellungen steht", async () => {
  const c = gym("7C"), A = plan("a", c, ["2026-11-10", "2026-11-17"]), data = { courses: [c], ...together(A), subjects: { powi: { grades: ["8", "9"] } } };
  await openOverview(data);
  says(tile(c), ["7C", "2 Sitzungen"]);
  await openClass(c, data);
  says($("main h1"), ["7C"]);
  assert.ok(link("#/lk/u/" + A.id) && link("#/lk/s/" + A.sid(1)), "Einheit und Sitzungen sind zu sehen");
});

test("B2: Die Übersicht startet die Hintergrundaufträge der bisherigen Seiten (printPending, cardsPendingRun)", async () => {
  await openOverview({ courses: [gym("8A")] });
  assert.deepEqual(globalThis.__jobs.sort(), ["cardsPendingRun", "printPending"]);
});

/* ========== Formular (B3) ========== */
const alertOf = (root) => $('[role="alert"]', root), sizeField = (form) => $("#kn-size", form), yearField = (form) => $("#kn-year", form);
const EMPTY = { counts: { units: 0, lessons: 0 }, hasContent: false, revise: 0 };
const created = (answer) => [/^POST \/api\/teacher\/courses$/, (m, b) => ({ ...CALENDAR, course: { ...answer(b), ...EMPTY } })];

test("B3: Das Formular fragt zuerst nach der Schule, dann kommt der passende Zweig; Schuljahr, Termine und Schülerzahl gibt es für beide", async () => {
  const { form } = await openForm();
  assert.equal(txt($("main h1")), "Neue Klasse / neuer Kurs");
  assert.ok(link(HOME, $("main .crumbs")), "Brotkrume zur Übersicht");
  assert.deepEqual([legends(form), options(form, "Schule"), chosen(form, "Schule")], [["Schule"], ["Gymnasium", "Grundschule"], []]);
  const shared = () => [yearField(form).rendered, sizeField(form).rendered, legends(form).includes("Wann findet der Unterricht statt?")];
  assert.deepEqual(shared(), [false, false, false], "vor der Wahl der Schule ist sonst nichts zu sehen");
  pick(form, "Gymnasium");
  assert.deepEqual([shared(), options(form, "Fach")], [[true, true, true], ["Politik und Wirtschaft", "Evangelische Religion", "Ethik"]]);
  pick(form, "Grundschule");
  assert.deepEqual([shared(), options(form, "Jahrgang")], [[true, true, true], ["Jahrgang 1", "Jahrgang 2", "Jahrgang 3", "Jahrgang 4"]]);
  assert.ok(!choice(form, "Politik und Wirtschaft"), "der Zweig des Gymnasiums ist weg");
});

test("B3: Schuljahr – das laufende (vorausgewählt) oder das nächste, auch am 31. Juli und am 1. August", async () => {
  const y26 = ["2026/27", "2027/28"], y27 = ["2027/28", "2028/29"];
  for (const [day, time, want] of [["2026-11-11", "10:00", y26], ["2027-07-31", "23:55", y26], ["2027-08-01", "00:05", y27]]) {
    at(day, time);
    const { form } = await openForm();
    assert.deepEqual([$$("option", yearField(form)).map((o) => o.value), yearField(form).value], [want, want[0]], day);
  }
});

test("B3: Am Gymnasium stehen nur die Jahrgänge laut Fach-Einstellungen zur Wahl, dazu der Link dorthin", async () => {
  const { form } = await openForm({ subjects: { powi: { grades: ["8", "10", "Q"] }, ethik: { grades: ["5", "E"] } } });
  pick(form, "Gymnasium");
  for (const [name, id, want] of [["Politik und Wirtschaft", "powi", ["Jahrgang 8", "Jahrgang 10", "Q-Phase"]], ["Ethik", "ethik", ["Jahrgang 5", "E-Phase"]]]) {
    pick(form, name);
    assert.deepEqual(options(form, "Jahrgang"), want);
    assert.equal(txt(link("#/lk/grundlagen/" + id, form)), "Jahrgang fehlt? In den Fach-Einstellungen ergänzen");
  }
  pick(form, "Politik und Wirtschaft", "Jahrgang 8", "Ethik");   // Jahrgang 8 hat Ethik hier nicht: neu wählen
  assert.ok(!group(form, "Klassen im Kurs"));
  await submit(form);
  assert.match(txt(alertOf(form)), /Jahrgang/);
});

test("B3/Kriterium 18: Klasse anlegen – die Anfrage nennt Schule, Fach, Lerngruppe, Schuljahr, Termine und Schülerzahl; danach geht es zur Klassenseite", async () => {
  const made = gym("8B", { schoolYear: "2027/28" }), { form, calls } = await openForm({}, [created(() => made)]);
  pick(form, "Gymnasium", "Politik und Wirtschaft", "Jahrgang 8", "8B");
  type(yearField(form), "2027/28");
  button(form, "+ Termin pro Woche").click();
  type($("select.cs-day", form), "2"); type($("input.cs-time", form), "08:00"); type($("input.cs-min", form), "90");
  type(sizeField(form), "27");
  assert.equal(button(form, "Anlegen").type, "submit");
  await submit(form);
  assert.deepEqual(sent(calls).map((c) => c.method + " " + c.path), ["POST /api/teacher/courses"]);
  const { classSize, ...body } = sent(calls)[0].body;
  assert.deepEqual(body, { school: "gym", subject: "powi", groupKey: "8B", schoolYear: "2027/28", weekdays: [{ day: 2, minutes: 90, time: "08:00" }] });
  assert.equal(Number(classSize), 27);
  assert.deepEqual([txt(alertOf(form)), globalThis.__go], ["", [HOME + "/" + made.id]]);
});

test("B3/DM 3.5: Gemischter Kurs – vorausgewählt sind die Klassen des Vorjahres im selben Fach; die Anfrage nennt die gewählten Klassen", async () => {
  const course = (key, subject, schoolYear, members) => gym(key, { subject, schoolYear, members }), made = course("8-K", "evrel", "2026/27", ["8A", "8D"]);
  const courses = [course("8-K", "evrel", "2025/26", ["8A", "8C"]), course("8-K", "evrel", "2024/25", ["8H"]), course("8-K", "ethik", "2025/26", ["8B"]),
    course("9-K", "evrel", "2026/27", ["9B", "9D"])];
  const { form, calls } = await openForm({ courses }, [created(() => made)]), now = () => chosen(form, "Klassen im Kurs");
  pick(form, "Gymnasium", "Evangelische Religion", "Jahrgang 8");
  assert.deepEqual([options(form, "Klassen im Kurs"), now()], [["8A", "8B", "8C", "8D", "8E", "8F", "8G", "8H"], ["8A", "8C"]]);
  pick(form, "Jahrgang 9");
  assert.deepEqual(now(), [], "2025/26 gab es in Jahrgang 9 keinen Kurs");
  type(yearField(form), "2027/28");
  assert.deepEqual(now(), ["9B", "9D"], "für 2027/28 ist 2026/27 das Vorjahr");
  type(yearField(form), "2026/27");
  pick(form, "Jahrgang 8", "8C", "8D");   // 8C ab-, 8D anwählen
  assert.deepEqual(now(), ["8A", "8D"]);
  type(yearField(form), "2027/28"); type(yearField(form), "2026/27");
  assert.deepEqual(now(), ["8A", "8D"], "die eigene Auswahl übersteht den Wechsel des Schuljahres");
  await submit(form);
  const { members, ...body } = sent(calls)[0].body;
  assert.deepEqual([members.sort(), body], [["8A", "8D"], { school: "gym", subject: "evrel", groupKey: "8-K", schoolYear: "2026/27", weekdays: [], classSize: null }]);
  assert.deepEqual(globalThis.__go, [HOME + "/" + made.id]);
  // anderes Fach oder anderer Jahrgang: Vorausgewählt sind wieder die Klassen des Vorjahres dort, auch nach eigener Auswahl
  const { form: neu } = await openForm({ courses });
  pick(neu, "Gymnasium", "Evangelische Religion", "Jahrgang 8", "8E", "Ethik");
  assert.deepEqual(chosen(neu, "Klassen im Kurs"), ["8B"]);
  pick(neu, "8E", "Evangelische Religion");
  assert.deepEqual(chosen(neu, "Klassen im Kurs"), ["8A", "8C"]);
});

test("B3/DM 3.2: Kurs der Q-Phase – „Q1/Q2“ bzw. „Q3/Q4“ mit „Grundkurs“ oder „Leistungskurs“ ergibt die vier Lerngruppen", async () => {
  const want = [["Q1/Q2", "Grundkurs", "Q12-GK"], ["Q1/Q2", "Leistungskurs", "Q12-LK"], ["Q3/Q4", "Grundkurs", "Q34-GK"], ["Q3/Q4", "Leistungskurs", "Q34-LK"]];
  for (const [half, level, groupKey] of want) {
    const { form, calls } = await openForm({}, [created((b) => gym(b.groupKey))]);
    pick(form, "Gymnasium", "Politik und Wirtschaft", "Q-Phase", half, level);
    await submit(form);
    assert.deepEqual(sent(calls).map((c) => [c.body.groupKey, c.body.members]), [[groupKey, undefined]], half + " " + level);
    assert.equal(globalThis.__go.splice(0).length, 1);
  }
});

test("B3: Fehlt eine Angabe, nennt eine Meldung sie, der Fokus liegt in ihrem Feld, und nichts wird gesendet", async () => {
  const { form, calls } = await openForm();
  const missing = async (word, legend) => {
    await submit(form);
    assert.match(txt(alertOf(form)), word);
    assert.ok(group(form, legend).contains(document.activeElement), "Fokus bei „" + legend + "“, ist aber in „" + txt(document.activeElement.closest("fieldset")) + "“");
  };
  await missing(/Schule/, "Schule");
  pick(form, "Gymnasium"); await missing(/Fach/, "Fach");
  pick(form, "Politik und Wirtschaft"); await missing(/Jahrgang/, "Jahrgang");
  pick(form, "Jahrgang 8"); await missing(/Klasse/, "Klasse");
  pick(form, "Q-Phase"); await missing(/Q1\/Q2.*Q3\/Q4/, "Kurs");
  pick(form, "Q3/Q4"); await missing(/Grundkurs.*Leistungskurs/, "Kursart");
  pick(form, "Ethik", "Jahrgang 9"); await missing(/mindestens eine Klasse/, "Klassen im Kurs");
  pick(form, "Grundschule"); await missing(/Jahrgang/, "Jahrgang");
  pick(form, "Jahrgang 2"); await missing(/Klasse/, "Klassen im Kurs (höchstens drei)");
  assert.deepEqual(sent(calls), []);
});

test("B3/DM 4.1: Ein neuer Termin ohne Beginn und eine Schülerzahl außerhalb von 1 bis 60 werden gemeldet – Fokus im Feld, nichts gesendet", async () => {
  const { form, calls } = await openForm({}, [created(() => gym("8A"))]);
  pick(form, "Gymnasium", "Politik und Wirtschaft", "Jahrgang 8", "8A");
  button(form, "+ Termin pro Woche").click();
  await submit(form);
  assert.match(txt(alertOf(form)), /Termin 1.*Beginn/);
  assert.ok(document.activeElement === $("input.cs-time", form), "Fokus im Beginn");
  type($("input.cs-time", form), "08:00");
  for (const n of ["0", "61"]) {
    type(sizeField(form), n);
    button(form, "Anlegen").focus();
    await submit(form);
    assert.match(txt(alertOf(form)), /Schülerzahl.*1.*60/);
    assert.ok(document.activeElement === sizeField(form), n + ": Fokus in der Schülerzahl");
  }
  assert.deepEqual(sent(calls), []);
  type(sizeField(form), "60");
  await submit(form);
  assert.equal(sent(calls).length, 1, "60 geht");
});

test("B3/DM 3.6/Kriterium 18: Gibt es den Eintrag schon, steht die Meldung mit dem Link „Zur Klasse“ da; bei anderen Fehlern nur die Meldung", async () => {
  const there = gym("8A"), exists = "8A in Politik und Wirtschaft gibt es im Schuljahr 2026/27 schon.";
  let error = new ApiError(exists, 409, { code: "exists", courseId: there.id });
  const { form } = await openForm({ courses: [there] }, [[/^POST \/api\/teacher\/courses$/, () => { throw error; }]]);
  pick(form, "Gymnasium", "Politik und Wirtschaft", "Jahrgang 8", "8A");
  await submit(form);
  assert.equal(txt(alertOf(form)), exists + " Zur Klasse");
  assert.deepEqual($$("a", alertOf(form)).map((a) => [txt(a), href(a)]), [["Zur Klasse", HOME + "/" + there.id]]);
  error = new ApiError("Der Server antwortet gerade nicht.", 503, {});
  await submit(form);
  assert.deepEqual([txt(alertOf(form)), $$("a", alertOf(form)).length, globalThis.__go], ["Der Server antwortet gerade nicht.", 0, []]);
});

/* ========== Seite einer Klasse bzw. eines Kurses (B4) ========== */
const unitForm = () => $$("main form").find((f) => heading("Neue Unterrichtseinheit planen", f)), sendLabel = (form) => txt($$("button", form).find((b) => b.type === "submit"));
const unitMade = [/^POST \/api\/teacher\/units$/, () => ({ ok: true, unit: { id: id16("f") } })];
// Karte einer Einheit (plan) und je Überschrift die Kürzel ihrer Einheiten in der Reihenfolge der Seite, ohne Überschrift null
const card = (p) => link("#/lk/u/" + p.id).closest(".unit-card");
const units = (title) => (heading(title) ? $$(".unit-card", part(title)).map((el) => $$("a", el).map(href).find((x) => x.startsWith("#/lk/u/")).slice(-1)) : null);
const session = (id) => link("#/lk/s/" + id), number = (id) => { const n = $(".nr", session(id)); return n ? Number(/\d+/.exec(txt(n))[0]) : null; };

test("B4/B9: Kopf der Klassenseite – Name und Fach, darunter Jahrgang, Schülerzahl, Termine und Schuljahr; die Brotkrumen führen zur Übersicht", async () => {
  const o = { classSize: 21, weekdays: [TUESDAY] };
  for (const [c, head, sub] of [
    [gym("8A", o), ["Politik und Wirtschaft", "8A"], ["Jahrgangsstufe 8", "21 Schüler:innen"]],
    [gym("8-K", { ...o, subject: "ethik", members: ["8A", "8C"] }), ["Ethik", "Kurs Jg. 8"], ["8A, 8C", "Jahrgangsstufe 8", "21 Schüler:innen"]],
    [gym("Q34-LK", o), ["Politik und Wirtschaft", "Q3/Q4 LK"], ["Jahrgangsstufe 13", "Leistungskurs", "21 Schüler:innen"]],
    [gs(2, "ab", o), ["Religion", "Jahrgang 2", "2a, 2b"], ["21 Kinder"]]]) {
    await openClass(c);
    says($("main h1"), head);
    says($("main .pagesub"), [...sub, "Di 08:00", "Schuljahr 2026/27"]);
    assert.equal(txt(link(HOME, $("main .crumbs"))), "Klassen & Unterrichtseinheiten");
  }
});

test("B4: „Neue Unterrichtseinheit“ führt zum Formular „Neue Unterrichtseinheit planen“; „Einheit anlegen“ legt sie für diese Klasse an und öffnet sie", async () => {
  for (const c of [gym("8A"), gs(2, "ab"), gym("Q12-GK")]) {
    const calls = await openClass(c, {}, [unitMade]), form = unitForm(), q = c.groupKey === "Q12-GK";
    button(main(), "Neue Unterrichtseinheit").click();
    assert.ok(scrolled.includes(form), "das Formular rückt ins Bild");
    const field = document.activeElement;
    assert.ok(form.contains(field) && field.tagName === "INPUT" && field.type !== "radio", "Fokus im Feld für das Thema");
    assert.deepEqual([legends(form), sendLabel(form) === "Einheit anlegen"], [q ? ["Halbjahr"] : [], !q], "nach dem Halbjahr fragt nur der Q-Kurs");
    type(field, "Mitbestimmung in der Schule");
    await submit(form);
    assert.deepEqual(sent(calls).map((x) => [x.path, x.body.courseId, x.body.title]), [["/api/teacher/units", c.id, "Mitbestimmung in der Schule"]]);
    assert.deepEqual(globalThis.__go.splice(0), ["#/lk/u/" + id16("f")]);
  }
});

test("Kriterium 25/DM 3.2: Vorausgewählt ist bis 31. Januar das erste, dann das zweite Halbjahr, im kommenden Schuljahr das erste, im vergangenen das zweite", async () => {
  for (const [day, time, groupKey, schoolYear, want] of [
    ["2026-08-01", "00:05", "Q12-GK", "2026/27", "Q1"], ["2027-01-31", "23:55", "Q12-GK", "2026/27", "Q1"], ["2027-02-01", "00:05", "Q12-GK", "2026/27", "Q2"],
    ["2027-07-31", "23:55", "Q12-GK", "2026/27", "Q2"], ["2027-03-10", "10:00", "Q12-GK", "2027/28", "Q1"], ["2026-11-11", "10:00", "Q12-GK", "2025/26", "Q2"],
    ["2027-01-31", "23:55", "Q34-LK", "2026/27", "Q3"], ["2027-02-01", "00:05", "Q34-LK", "2026/27", "Q4"]]) {
    at(day, time);
    await openClass(gym(groupKey, { schoolYear }));
    const form = unitForm();
    const state = [chosen(form, "Halbjahr").map((t) => t.slice(0, 2)), sendLabel(form)];
    assert.deepEqual(state, [[want], "Einheit anlegen (" + want + ")"], [day, time, groupKey, schoolYear].join(" "));
  }
  // die Lehrkraft kann das andere wählen: Knopf und Anfrage folgen
  at("2026-11-11");
  const calls = await openClass(gym("Q12-GK"), {}, [unitMade]), form = unitForm();
  pick(form, "Q2");
  assert.equal(sendLabel(form), "Einheit anlegen (Q2)");
  await submit(form);
  assert.equal(sent(calls)[0].body.klass, "Q2-GK");
});

test("B4/DM 5.5: Zuerst „Aktuell und geplant“ nach Beginn, die aktuelle aufgeklappt; dann „Abgeschlossen“, die jüngste zuerst, zugeklappt und mit dem Abzeichen", async () => {
  // C ist aktuell, obwohl nur noch eine Stunde ohne Termin aussteht. Der Server liefert die zuletzt angelegte Einheit zuerst: So angelegt, stimmt die Reihenfolge nur, wenn die Seite sortiert.
  // Der Hinweis an F ist erledigt
  const c = gym("8A"), F = plan("d", c, [], { start: "2026-12-01", end: "2026-12-18", status: "entwurf", revise: { open: false, items: [], canUndo: false } });
  const C = plan("c", c, ["2026-10-27", "2026-11-03", "2026-11-10", null], { start: "2026-10-26", end: "2026-11-13" });
  const E = plan("e", c, ["2027-01-12", "2027-01-19"], { start: "2027-01-11", end: "2027-02-26", revise: { open: 1, items: [], canUndo: false } });
  const B = plan("b", c, ["2026-09-15", "2026-10-06"], { start: "2026-09-14", end: "2026-10-09" });
  const A = plan("a", c, ["2026-08-18", "2026-08-25"], { start: "2026-08-17", end: "2026-09-04" });
  await openClass(c, together(E, A, F, C, B));
  assert.deepEqual([units("Aktuell und geplant"), units("Abgeschlossen")], [["c", "d", "e"], ["b", "a"]]);
  assert.ok(comesFirst(heading("Aktuell und geplant"), heading("Abgeschlossen")));
  // die Abzeichen stehen im Kopf der Karte, sind also auch zugeklappt zu lesen
  const each = (fn) => [C, F, E, B, A].map((p) => fn(card(p))), badge = (word) => each((el) => $$("summary .badge", el).some((b) => txt(b) === word));
  assert.deepEqual(each(isOpen), [true, false, false, false, false], "offen ist nur die aktuelle");
  assert.deepEqual(badge("abgeschlossen"), [false, false, false, true, true]);
  assert.deepEqual(badge("überarbeiten"), [false, false, true, false, false]);
});

test("B4 (Nachtrag 57): Ab zwei Einheiten lässt sich jede aufklappen, auch wenn nur eine davon läuft – offen und „aktuell“ ist die laufende; eine einzige bleibt eine feste Karte", async () => {
  const c = gym("8A"), A = plan("a", c, ["2026-11-10", "2026-11-17"]), B = plan("b", c, ["2026-09-15", "2026-10-06"]), kind = (p) => [card(p).tagName, isOpen(card(p)), /aktuell/.test(txt(card(p)))];
  await openClass(c, together(A, B));
  assert.deepEqual([kind(A), kind(B)], [["DETAILS", true, true], ["DETAILS", false, false]]);
  await openClass(c, together(A));
  assert.equal(card(A).tagName, "SECTION");
  assert.ok(session(A.sid(1)) && session(A.sid(2)), "mit ihren Sitzungen");
  await openClass(c, together(B));
  assert.deepEqual(kind(B), ["DETAILS", false, false], "eine einzige abgeschlossene ist zugeklappt");
});

test("B4/Kriterium 19: In einer aktuellen Einheit sind nur vergangene Sitzungen grau – die von heute erst nach ihrem Ende, eine ohne Termin nie", async () => {
  const c = gym("8A"), A = plan("a", c, ["2026-11-10", "2026-11-11", "2026-11-17", null]);   // je 8:00 bis 8:45 Uhr
  for (const [time, want] of [["08:44", [true, false, false, false]], ["08:45", [true, true, false, false]]]) {
    at("2026-11-11", time);
    await openClass(c, together(A));
    assert.deepEqual([1, 2, 3, 4].map((n) => session(A.sid(n)).classList.contains("past")), want, time + " Uhr");
    assert.ok(!card(A).classList.contains("done"), "die Einheit selbst nicht");
  }
});

test("B4/Kriterium 19: Abgeschlossene Einheiten und vergangene Sitzungen stehen in --muted; das Grau hält hell und dunkel mindestens 4,5 : 1 (AA)", async () => {
  const c = gym("8A"), A = plan("a", c, ["2026-10-27", "2026-11-03"]);
  await openClass(c, together(A));
  assert.ok(card(A).classList.contains("done") && session(A.sid(1)).classList.contains("past"));
  for (const sel of ["\\.unit-card\\.done", "\\.item\\.past \\.name"]) assert.match(css, new RegExp(sel + "\\s*(,[^{}]*)?\\{[^{}]*(?<![-\\w])color:\\s*var\\(--muted\\)"), sel);
  const tokens = (re) => Object.fromEntries([...re.exec(css)[1].matchAll(/(--[\w-]+):\s*(#[0-9a-f]{6})\b/gi)].map((m) => [m[1], m[2]]));
  const light = tokens(/:root\s*\{([\s\S]*?)\n\}/);
  const dark = { ...light, ...tokens(/@media \(prefers-color-scheme: dark\)\s*\{\s*:root:not\(\[data-theme="light"\]\)\s*\{([\s\S]*?)\}/) };
  // relative Leuchtdichte und Kontrast nach WCAG 2
  const linear = (v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), channel = (hex, i) => linear(parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16) / 255);
  const lum = (hex) => 0.2126 * channel(hex, 0) + 0.7152 * channel(hex, 1) + 0.0722 * channel(hex, 2);
  for (const [mode, t] of [["hell", light], ["dunkel", dark]]) {
    for (const bg of ["--surface", "--surface-2", "--paper"]) {
      const [x, y] = [lum(t["--muted"]), lum(t[bg])].sort((p, q) => q - p), ratio = (x + 0.05) / (y + 0.05);
      assert.ok(ratio >= 4.5, mode + ": --muted auf " + bg + " = " + ratio.toFixed(2) + " : 1");
    }
  }
});

test("B4/DM 5.2: Jede Sitzung zeigt die Nummer ihrer Stunde – der Platz in der Einheit zählt, nicht das Datum; ein Ausfall-Eintrag hat keine", async () => {
  const c = gym("8A"), A = plan("a", c, ["2026-11-24", "2026-11-17", null, "2026-12-01", "2026-12-08"], { none: [4] });   // 1 und 2 vertauscht, 3 ohne Termin, 4 noch ohne Sitzung
  await openClass(c, together(A));
  assert.deepEqual([1, 2, 3, 5].map((n) => number(A.sid(n))), [1, 2, 3, 5]);
  assert.deepEqual($$(".item", card(A)).map(href), [1, 2, 3, 5].map((n) => "#/lk/s/" + A.sid(n)), "in der Reihenfolge der Einheit");
  const g = gs(2, "ab"), B = plan("b", g, ["2026-11-18", "2026-11-25"]), off = lesson("c1", g, "2026-11-11", { unitId: B.id, cancelled: true });
  await openClass(g, { units: [B.unit], lessons: [...B.lessons, off] });
  assert.deepEqual([off.id, B.sid(1), B.sid(2)].map(number), [null, 1, 2]);
});

test("B4: „Sitzungen ohne Einheit“ stehen an beiden Schulen in einem eigenen Kasten; ohne solche Sitzungen fehlt er", async () => {
  for (const c of [gym("8A"), gs(2, "ab")]) {
    const A = plan("a", c, ["2026-11-10"]), alone = lesson("b1", c, "2026-10-06");
    await openClass(c, { units: [A.unit], lessons: [...A.lessons, alone] });
    assert.deepEqual($$("a", part("Sitzungen ohne Einheit")).map(href), ["#/lk/s/" + alone.id]);
    await openClass(c, together(A));
    assert.ok(!heading("Sitzungen ohne Einheit"));
  }
});

test("B4/DM 12: Der Hinweis auf den Zwischenstopp gilt der zuletzt gehaltenen Sitzung – im Q-Kurs auch über den Halbjahreswechsel", async () => {
  const c = gym("Q12-GK"), A = plan("a", c, ["2027-01-26", "2027-01-28"], { klass: "Q1-GK" }), B = plan("b", c, ["2027-02-04", "2027-02-09"], { klass: "Q2-GK" });
  const open = (stopped) => openClass(c, { units: [A.unit, B.unit], lessons: [...A.lessons, ...B.lessons].map((l) => ({ ...l, hasStop: l.id === stopped })) });
  at("2027-02-02");   // die erste Stunde in Q2 steht bevor
  await open(A.sid(2));
  assert.ok($("main .prevstop"), "Hinweis fehlt");
  says($("main .prevstop"), ["Sitzung a2", "Zwischenstopp", "Gruppenarbeit"]);
  assert.ok(link("#/lk/s/" + A.sid(2), $("main .prevstop")), "Link zur Sitzung");
  await open(A.sid(1));
  assert.ok(!$("main .prevstop"), "danach gab es schon eine Stunde ohne Zwischenstopp");
  at("2027-02-04");   // 10:00 Uhr: Die Stunde von heute (8:00 bis 8:45) ist gehalten
  await open(B.sid(1));
  says($("main .prevstop"), ["Sitzung b1"]);
});

test("B4: Hinweise am Gymnasium – zum Jahrgang (Fach-Einstellungen), zu Jg. 5 und 6 und zu fehlenden Planungsgrundlagen, im Q-Kurs je Halbjahr", async () => {
  const notes = () => $$("main .notice").map(txt).join(" | "), doc = (kind, scope = []) => ({ id: id16("d"), kind, title: kind, pages: 10, scope, sections: {} });
  const sek1 = [doc("schulcurriculum", ["6", "8"]), doc(KC_SEK1)], subjects = { powi: { grades: ["6", "8", "Q"], gradeNotes: { 6: "Nur im ersten Halbjahr zweistündig." } } };
  await openClass(gym("6B"), { bases: sek1, subjects });
  says(notes(), ["Nur im ersten Halbjahr zweistündig.", S.ANALOG_RULE]);
  assert.doesNotMatch(notes(), /fehlt/);
  await openClass(gym("8A"), { bases: sek1, subjects });
  assert.equal(notes(), "", "Jahrgang 8: kein Hinweis zum Jahrgang, nichts fehlt");
  await openClass(gym("8A"), { subjects });
  says(notes(), ["fehlt", "Schulcurriculum", "Kerncurriculum"]);
  assert.ok(link("#/lk/grundlagen/powi"), "Link zum Hochladen");
  await openClass(gym("Q12-GK"), { bases: [doc("kcgo"), doc("abiturerlass", ["Q1-GK"])], subjects });
  assert.match(notes(), /Abiturerlass[^;.|]*Q2 GK/);
  assert.doesNotMatch(notes(), /Q1 GK|KCGO/);
  const ethik = (complete, members) => openClass(gym("8-K", { subject: "ethik", members }), { bases: sek1, subjects: { ethik: { complete } } });
  await ethik(false, ["8A"]);
  says(notes(), ["ob alle Vorgaben für Ethik hochgeladen sind"]);
  await ethik(true, ["8A"]);
  assert.equal(notes(), "");
  await ethik(true, []);
  says(notes(), ["noch keine Klassen eingetragen"]);
  button(main(), "Klassen wählen").click();
  assert.equal($$(".modal .class-btn").length, 8);
});
test("B4: Steht der Jahrgang nicht (mehr) in den Fach-Einstellungen, sagt es die Seite mit dem Link dorthin – im vergangenen Schuljahr nicht", async () => {
  const subjects = { powi: { grades: ["8"] } }, note = () => $$("main .notice").map(txt).find((t) => t.includes("laut Fach-Einstellungen nicht unterrichtet"));
  await openClass(gym("7C"), { subjects });
  says(note(), ["Politik und Wirtschaft wird in 7C laut Fach-Einstellungen nicht unterrichtet.", "Fach-Einstellungen öffnen"]);
  await openClass(gym("8A"), { subjects });
  assert.equal(note(), undefined);
  await openClass(gym("7C", { schoolYear: "2025/26" }), { subjects });
  assert.equal(note(), undefined, "vergangenes Schuljahr");
});
test("B3: Eine Meldung im Formular steht direkt unter dem Feld, um das es geht – auf dem iPad wäre sie am Ende des Formulars nicht zu sehen", async () => {
  const { form } = await openForm(), under = () => { const a = alertOf(form); return a.previousElementSibling || a.parentNode; };
  await submit(form);
  says(under(), ["Gymnasium", "Grundschule"]);
  pick(form, "Gymnasium", "Politik und Wirtschaft", "Jahrgang 8", "8A");
  type(sizeField(form), "61");
  await submit(form);
  assert.ok(under().contains(sizeField(form)) && document.activeElement === sizeField(form), "Schülerzahl");
  // Was keine Zahl ist („2e“), meldet der Browser als leeres Feld: Es wird nicht still als „keine Angabe“ gespeichert
  type(sizeField(form), ""); sizeField(form).validity = { badInput: true };
  await submit(form);
  assert.match(txt(alertOf(form)), /Schülerzahl.*1.*60/);
});
test("DM 12: Gibt es die Kennung nicht (mehr), steht dort die Meldung mit dem Weg zur Übersicht", async () => {
  for (const id of ["gyffffffff", "gsffffffff"]) {
    serve();
    await CL.classPage(id);
    says(main(), [NOT_FOUND, "Zur Übersicht"]);
    assert.deepEqual($$("main a").map(href), [HOME, HOME]);
  }
});

test("B4/DM 3.5: „Klassen ändern“ im gemischten Kurs – mindestens eine Klasse; der Text sagt, dass nur dieses Schuljahr umzieht", async () => {
  const courses = [gym("8-K", { subject: "ethik", members: ["8A", "8C"] })], id = courses[0].id;
  const save = (m, b) => { courses[0] = { ...courses[0], members: b.members }; return { ...CALENDAR, course: courses[0], moved: { units: 1, lessons: 3 } }; };
  const calls = await openClass(courses[0], { courses }, [[/^PATCH \/api\/teacher\/courses\/\w+$/, save]]);
  button(main(), "Klassen ändern").click();
  const dialog = $(".modal"), press = async (...labels) => { for (const l of labels) button(dialog, l).click(); await settle(); };
  assert.deepEqual($$('[aria-pressed="true"]', dialog).map(txt), ["8A", "8C"]);
  assert.match(txt(dialog), /2026\/27.*andere Schuljahre bleiben/);
  await press("8A", "8C", "Speichern");
  assert.match(txt(alertOf(dialog)), /mindestens eine Klasse/);
  assert.deepEqual([sent(calls), dialog.isConnected], [[], true]);
  await press("8B", "8D", "Speichern");
  assert.deepEqual(sent(calls), [{ method: "PATCH", path: "/api/teacher/courses/" + id, body: { members: ["8B", "8D"] } }]);
  assert.equal(dialog.isConnected, false, "der Dialog ist zu");
  says($("main .pagesub"), ["8B, 8D"]);
  await openClass(gym("8A"));
  assert.ok(!button(main(), "Klassen ändern"), "nur im gemischten Kurs");
});

test("B4: „Klassen ändern“ lässt ungespeicherte Eingaben in den Kurseinstellungen und im Thema der neuen Einheit stehen; unberührte Karten zeigen den neuen Stand", async () => {
  const members = [/^PATCH \/api\/teacher\/courses\/\w+$/], TAKEN = { classSize: 21, weekdays: [{ ...TUESDAY, day: 4, time: "11:35" }] };
  const change = async (typed) => {
    const courses = [gym("8-K", { subject: "ethik", members: ["8A"], classSize: null, weekdays: [] })];
    // Der Server übernimmt beim Zusammenlegen Stundenplan und Schülerzahl der Klasse, wenn der Kurs nichts hat (DM 3.5)
    const save = (m, b) => { courses[0] = { ...courses[0], members: b.members, ...TAKEN }; return { ...CALENDAR, course: courses[0], moved: { units: 0, lessons: 0 } }; };
    await openClass(courses[0], { courses }, [[...members, save]]);
    if (typed) typed();
    button(main(), "Klassen ändern").click();
    const dialog = $(".modal");
    for (const l of ["8B", "Speichern"]) button(dialog, l).click();
    await settle();
    says($("main .pagesub"), ["8A, 8B", "Do 11:35", "21 "]);
    const settings = part("Kurseinstellungen"), title = $$("input", unitForm()).find((i) => i.type !== "radio");
    return [$("#cs-size", settings).value, $$("input.cs-time", settings).map((x) => x.value), title.value];
  };
  assert.deepEqual(await change(), ["21", ["11:35"], ""], "nichts eingegeben: übernommener Stundenplan");
  assert.deepEqual(await change(() => type($("#cs-size", part("Kurseinstellungen")), "24")), ["24", [], ""], "Schülerzahl");
  assert.deepEqual(await change(() => button(part("Kurseinstellungen"), "+ Termin pro Woche").click()), ["", [""], ""], "neuer Termin, noch ohne Beginn");
  assert.deepEqual(await change(() => type($$("input", unitForm()).find((i) => i.type !== "radio"), "Fairness")), ["21", ["11:35"], "Fairness"], "Thema der neuen Einheit");
});

test("B4: Kurseinstellungen – geänderte Termine und Schülerzahl gehen in einer Anfrage an die Klasse; der Kopf zeigt sie danach", async () => {
  for (const c of [gym("8A", { classSize: 27, weekdays: [TUESDAY] }), gs(2, "ab", { classSize: 22, weekdays: [TUESDAY] })]) {
    const save = (m, b) => ({ ...CALENDAR, course: { ...c, classSize: Number(b.classSize), weekdays: b.weekdays } });
    const calls = await openClass(c, {}, [[/^PATCH \/api\/teacher\/courses\/\w+$/, save]]), settings = part("Kurseinstellungen");
    type($("#cs-size", settings), "19");
    type($("input.cs-time", settings), "09:50");
    button(settings, "Kurseinstellungen speichern").click();
    await settle();
    const patches = sent(calls).map((x) => [x.method + " " + x.path, x.body.weekdays, Number(x.body.classSize)]);
    assert.deepEqual(patches, [["PATCH /api/teacher/courses/" + c.id, [{ ...TUESDAY, time: "09:50" }], 19]]);
    says($("main .pagesub"), ["19 ", "Di 09:50"]);
    // steht die A-Woche der Schule schon fest, fragt die Seite nicht noch einmal danach
    const weeks = { gym: [], gs: [], [c.school]: [{ monday: "2026-11-09", week: "A" }] };
    await openClass(c, {}, [[/^GET \/api\/teacher\/courses\/\w+$/, () => ({ ...CALENDAR, weeks, course: { ...c, ...EMPTY } })]]);
    $("input.tt-ab", part("Kurseinstellungen")).click();
    says(part("Kurseinstellungen"), ["Diese Woche (ab Montag, 09.11.2026) ist eine A-Woche"]);
  }
});

test("DM 5.5/4.1: Ab dem 1. August ist das Schuljahr der Klasse vorbei – alle ihre Einheiten sind abgeschlossen, am Gymnasium bleibt der Stundenplan, wie er ist", async () => {
  const c = gym("8A", { weekdays: [TUESDAY] }), A = plan("a", c, ["2027-07-06", null], { none: [2], start: "2027-06-28", end: "2027-07-16" });
  const state = () => [units("Aktuell und geplant"), units("Abgeschlossen"), !!button(main(), "Kurseinstellungen speichern")];
  at("2027-07-31", "23:55");
  await openClass(c, together(A));
  assert.deepEqual(state(), [["a"], null, true]);
  at("2027-08-01", "00:05");
  await openClass(c, together(A));
  assert.deepEqual([...state(), isOpen(card(A))], [null, ["a"], false, false]);
  says(part("Kurseinstellungen"), ["Di 08:00", "2026/27"]);
});

test("B4: „Per Link mit Kolleg:in teilen“ fragt, welche Einheit der Klasse geteilt wird; vorausgewählt ist die aktuelle. Ohne Einheit fehlt der Knopf", async () => {
  const c = gym("8A"), A = plan("a", c, ["2026-09-15", "2026-10-06"]), C = plan("c", c, ["2026-11-10", "2026-11-17"]), E = plan("e", c, ["2027-01-12"]);
  const share = "Per Link mit Kolleg:in teilen", links = [/^GET \/api\/teacher\/colleague-links\?scope=unit&id=\w+$/, () => ({ ok: true, links: [] })];
  const calls = await openClass(c, together(C, E, A), [links]);
  button(main(), share).click();
  await settle();
  const radios = $$('.modal input[type="radio"]');
  assert.deepEqual([radios.map((r) => r.value).sort(), radios.filter((r) => r.checked).map((r) => r.value)], [[A.id, C.id, E.id], [C.id]]);
  assert.ok(calls.some((x) => x.path.endsWith("&id=" + C.id)), "zeigt die Links der aktuellen Einheit");
  button($(".modal"), "Fertig").click();
  await openClass(c);
  assert.ok(!button(main(), share));
});

test("Kriterium 27/E47: „Klasse löschen“ bzw. „Kurs löschen“ gibt es nur ohne Einheiten und Sitzungen, sonst den Satz, warum nicht; danach geht es zur Übersicht", async () => {
  const why = /Löschen lässt sich [^.]*erst, wenn [^.]*keine Unterrichtseinheiten und Sitzungen mehr/;
  const mixed = gym("8-K", { subject: "ethik", members: ["8A"] });
  for (const [c, label] of [[gym("8A"), "Klasse löschen"], [mixed, "Kurs löschen"], [gym("Q12-GK"), "Kurs löschen"], [gs(2, "ab"), "Kurs löschen"]]) {
    for (const data of [{ units: [plan("a", c, []).unit] }, { lessons: [lesson("b1", c, "2026-11-03")] }]) {
      await openClass(c, data);
      assert.deepEqual($$("main button").map(txt).filter((t) => /löschen/i.test(t)), [], c.label + ": kein Knopf");
      assert.match(txt(main()), why, c.label);
    }
    const calls = await openClass(c, {}, [[/^DELETE \/api\/teacher\/courses\/\w+$/, () => ({ ok: true })]]);
    const answer = async (b) => { button(main(), label).click(); await settle(); button($(".modal"), b).click(); await settle(); };
    assert.doesNotMatch(txt(main()), why, c.label);
    await answer("Abbrechen");
    assert.deepEqual([sent(calls), globalThis.__go], [[], []], "abgebrochen: nichts passiert");
    await answer(label);
    assert.deepEqual([sent(calls).map((x) => x.method + " " + x.path), globalThis.__go.splice(0)], [["DELETE /api/teacher/courses/" + c.id], [HOME]]);
  }
});

/* ========== Adressen (B9, DM 12) ========== */
// für die echte Weiche: angemeldet, und ins Netz geht nichts
const visit = (hash) => { location.hash = hash; return route(hash); };   // wie im Browser: Die Adresse steht schon da
Object.assign(T, { config: { feibeitsblattApi: "https://feibeitsblatt.invalid" }, token: "angemeldet" });
globalThis.fetch = async () => { throw new Error("kein Netz im Test"); };

test("DM 12: #/lk/klassen ist die Übersicht, #/lk/klassen/neu das Formular, #/lk/klassen/<Kennung> die Seite der Klasse bzw. des Kurses – für beide Schulen gleich", async () => {
  const k = gym("8A"), g = gs(2, "ab");
  serve({ courses: [k, g] });
  for (const [path, title] of [["", "Klassen & Unterrichtseinheiten"], ["/neu", "Neue Klasse / neuer Kurs"], ["/" + k.id, "8A"], ["/" + g.id, "2a, 2b"]]) {
    await visit(HOME + path);
    says($("main h1"), [title]);
  }
  assert.deepEqual([replaced, globalThis.__go], [[], []]);
});

test("B9/Kriterium 26/DM 12, 3.3: Alte Adressen – Fach und Klasse → Eintrag von heute, sonst die Übersicht; ersetzt statt angehängt, damit „Zurück“ weiterführt", async () => {
  const of = (key, schoolYear, o = {}) => gym(key, { schoolYear, ...o }), now = "2026/27", relig = gs(2, "ab");
  const acht = of("8A", now), ethik = of("8A", now, { subject: "ethik" }), kurs = of("8-K", now, { subject: "evrel", members: ["8A", "8C"] });
  const neun = of("9B", "2027/28"), zehn = of("10C", "2025/26"), gk = of("Q12-GK", now), lk = of("Q12-LK", now);
  serve({ courses: [of("8A", "2025/26"), acht, of("8A", "2027/28"), ethik, kurs, of("9B", "2025/26"), of("9B", "2028/29"), neun, of("10C", "2024/25"), zehn, gk, lk, relig] });
  for (const [path, want, why] of [
    ["gymnasium", null, "Seite einer Schule"], ["grundschule", null, "Seite einer Schule"], ["f/powi", null, "Fach allein"], ["grundschule/k/" + relig.id, relig, "Grundschulkurs"],
    ["f/powi/8A", acht, "laufendes Schuljahr"], ["f/powi/9B", neun, "sonst der nächste kommende"], ["f/powi/10C", zehn, "sonst der jüngste vergangene"],
    ["f/powi/7D", null, "kein Eintrag"], ["f/ethik/8A", ethik, "das Fach zählt"], ["f/evrel/8-K", kurs, "gemischter Kurs"],
    ["f/powi/Q1-GK", gk, "Q1 gehört zu Q1/Q2"], ["f/powi/Q2-GK", gk, "Q2 auch"], ["f/powi/Q2-LK", lk, "die Kursart zählt"]]) {
    await visit("#/lk/" + path);
    assert.deepEqual(replaced.splice(0), [HOME + (want ? "/" + want.id : "")], path + ": " + why);
  }
  assert.deepEqual(globalThis.__go, [], "kein zusätzlicher Schritt im Verlauf");
});

test("B9: Unter public/ führt kein Link mehr auf eine alte Adresse, und kein Text verweist noch auf „Fächer“ oder die Menüpunkte „Gymnasium“ und „Grundschule“", () => {
  const dir = new URL("../../public/", import.meta.url), found = [];
  for (const file of readdirSync(dir).filter((f) => /\.(js|html)$/.test(f))) {
    const code = readFileSync(new URL(file, dir), "utf8").replace(/(?<=^|\s)(\/\*[\s\S]*?\*\/|\/\/.*$)/gm, "");   // ohne Kommentare
    for (const m of code.matchAll(/#\/lk\/(f\/|gymnasium|grundschule)|(Menü|Menüpunkt|Bereich|unter|über|auf) „(Fächer|Gymnasium|Grundschule)“/g)) found.push(file + ": " + m[0]);
  }
  // übrig ist nur classPath in shared.js: Was noch keine Kennung einer Klasse trägt, nutzt die alte Adresse, und die leitet weiter
  assert.deepEqual(found, ["shared.js: #/lk/f/"]);
});
