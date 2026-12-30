// Kalender der Startseite (Umbau 3.H5): daysSchedule (planning.js) nach den Regeln aus der Paketdatei (A2), und die Liste zeigt dasselbe wie der Kalender –
// auch nach dem Nachholen eines älteren Schuljahres. Alle Daten sind erfunden; „jetzt“ ist fest.
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
const { installDom, stubs } = await import("./fake-dom.mjs");
register(stubs);
const D = installDom({ hash: "#/lk" });
const P = await import("../../public/planning.js");
const S = await import("../../public/shared.js");
const DL = await import("../../public/daylist.js");
const WC = await import("../../public/weekcal.js");

const mem = new Map();
Object.defineProperty(globalThis, "localStorage", { configurable: true, writable: true,
  value: { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k), clear: () => mem.clear() } });
const at = (date, time) => S.berlinTime(date, time);
// Montag, 11.01.2027, 07:00 Uhr
const TODAY = "2027-01-11", NOW = at(TODAY, "07:00");
const MON = [{ day: 1, minutes: 45, time: "08:00" }], times = (weekdays, from = "2026-08-01") => [{ from, weekdays }];
const course = (id, subject, group, extra = {}) => ({ id, school: "gym", subject, schoolYear: "2026/27", group, short: group, active: true, times: times(MON), ...extra });
const lesson = (id, o = {}) => ({ id, subject: "powi", klass: "8A", courseId: "gy1", unitId: null, title: "Titel " + id, date: TODAY, time: "08:00", minutes: 45, ...o });
const unit = (o = {}) => ({ id: "u1", subject: "powi", klass: "8A", courseId: "gy1", title: "Gewaltenteilung", params: { start: "2027-01-04", end: "2027-02-26", weekdays: MON, breaks: [] }, ...o });
const data = (o = {}) => ({ units: [], courses: [course("gy1", "powi", "8A")], lessons: [], freeDays: [], weeks: null, ...o });
const run = (d, from = TODAY, to = from, now = NOW) => P.daysSchedule(d, from, to, now).days;
const all = (days) => days.flatMap((x) => [...x.timed, ...x.untimed]);
const short = (days) => all(days).map((e) => [e.date, e.time, e.planned ? "s" : e.kind === "klausur" ? "k" : "offen", e.href]);

test("jede Sitzung mit Datum ist ein Eintrag zur Sitzungsseite – ohne Einheit, ohne Klasse in den Fach-Einstellungen, an einem unterrichtsfreien Tag", () => {
  const d = data({ courses: [course("gy1", "powi", "8A"), course("gy2", "evrel", "9B", { active: false })],
    lessons: [lesson("l1"), lesson("l2", { subject: "evrel", klass: "9B", courseId: "gy2", time: "10:00" }), lesson("l3", { subject: "ethik", klass: "10C", courseId: null, time: null })],
    freeDays: [{ id: "a".repeat(16), from: TODAY, to: TODAY, label: "Brückentag", scope: "gym" }] });
  const day = run(d)[0];
  assert.deepEqual(all([day]).map((e) => e.href), ["#/lk/s/l1", "#/lk/s/l2", "#/lk/s/l3"]);
  assert.deepEqual(all([day]).map((e) => e.onFree), ["Brückentag", "Brückentag", "Brückentag"]);
  assert.ok(all([day]).every((e) => e.planned));
});

test("eine Sitzung verbraucht höchstens einen Termin ihrer Klasse an ihrem Tag, auch mit geändertem Beginn; der andere bleibt „noch nicht geplant“", () => {
  const two = [{ day: 1, minutes: 45, time: "08:00" }, { day: 1, minutes: 45, time: "10:00" }];
  const d = data({ courses: [course("gy1", "powi", "8A", { times: times(two) })], lessons: [lesson("l1", { time: "08:20" })] });
  assert.deepEqual(short(run(d)), [[TODAY, "08:20", "s", "#/lk/s/l1"], [TODAY, "10:00", "offen", "#/lk/klassen/gy1"]]);
  // zwei Sitzungen auf zwei Termine: nichts bleibt offen
  assert.deepEqual(short(run(data({ ...d, lessons: [lesson("l1", { time: "08:20" }), lesson("l2", { time: "12:00" })] }))).map((x) => x[2]), ["s", "s"]);
  // zwei Sitzungen, ein Termin: beide erscheinen, nichts ist doppelt
  assert.equal(all(run(data({ lessons: [lesson("l1"), lesson("l2", { time: "09:00" })] }))).length, 2);
});

test("übrige Termine: nur solange der Beginn bevorsteht; nie die einer nicht mehr unterrichteten Klasse", () => {
  const offen = (d, now) => all(run(d, TODAY, TODAY, now)).length;
  assert.equal(offen(data(), at(TODAY, "07:59")), 1);
  assert.equal(offen(data(), at(TODAY, "08:00")), 0, "mit dem Beginn vorbei");
  assert.equal(offen(data(), at("2027-01-12", "07:00")), 0, "gestern: nichts");
  assert.equal(offen(data({ courses: [course("gy1", "powi", "8A", { active: false })] }), NOW), 0, "laut Fach-Einstellungen nicht mehr unterrichtet");
  assert.equal(offen(data({ courses: [course("gy1", "powi", "8A", { times: times([{ day: 1, minutes: 45 }]) })] }), at(TODAY, "23:00")), 1, "ohne Uhrzeit: bis zum Tagesende");
});

test("nach dem 31. Juli zeigt keine Klasse des alten Schuljahres „noch nicht geplant“", () => {
  const d = data({ courses: [course("gy1", "powi", "8A", { times: times(MON, "2026-08-01") })], units: [unit({ params: { start: "2027-06-01", end: "2027-09-30", weekdays: MON, breaks: [] } })] });
  const days = run(d, "2027-07-26", "2027-09-06", at("2027-07-01", "07:00"));
  assert.deepEqual([...new Set(all(days).map((e) => e.date))], ["2027-07-26"], "nur der letzte Montag im Schuljahr 2026/27");
});

test("Termin einer Einheit und der Klasse erscheint einmal mit Beginn und Länge der Einheit; Klick zur Einheit, ohne Einheit zur Klasse", () => {
  const d = data({ units: [unit({ params: { start: "2027-01-04", end: "2027-02-26", weekdays: [{ day: 1, minutes: 90, time: "08:00" }], breaks: [] } })] });
  const day = run(d)[0];
  assert.deepEqual([all([day]).length, day.timed[0].minutes, day.timed[0].href], [1, 90, "#/lk/u/u1"]);
  assert.equal(run(data())[0].timed[0].href, "#/lk/klassen/gy1");
  // zwei Einheiten derselben Klasse zur selben Zeit: einmal
  assert.equal(all(run(data({ units: [unit(), unit({ id: "u2" })] }))).length, 1);
});

test("Klausurtag: als „Klausur“ zur Einheit, auch ohne Termin an diesem Wochentag; eine Sitzung dafür ersetzt ihn", () => {
  const exam = (date) => unit({ params: { start: "2027-01-04", end: "2027-02-26", exam: date, weekdays: MON, breaks: [] } });
  let e = all(run(data({ units: [exam(TODAY)] })));
  assert.deepEqual([e.length, e[0].kind, e[0].href, e[0].title], [1, "klausur", "#/lk/u/u1", "Gewaltenteilung"]);
  e = all(run(data({ units: [exam("2027-01-13")] }), "2027-01-13"));
  assert.deepEqual([e.length, e[0].kind, e[0].time, e[0].href], [1, "klausur", null, "#/lk/u/u1"], "Mittwoch ohne Stundenplan-Termin");
  e = all(run(data({ units: [exam(TODAY)], lessons: [lesson("l1")] })));
  assert.deepEqual([e.length, e[0].href], [1, "#/lk/s/l1"], "die Sitzung verbraucht den Termin");
});

test("ausgefallen, Ferien, unterrichtsfrei: kein Termin; „Entfällt“ bleibt", () => {
  const cancelled = run(data({ units: [unit({ params: { start: "2027-01-04", end: "2027-02-26", weekdays: MON, breaks: [], cancelled: [{ date: TODAY, time: "08:00" }] } })] }))[0];
  assert.deepEqual([all([cancelled]).length, cancelled.off.length], [0, 1]);
  const ferien = run(data({ units: [unit({ params: { start: "2027-01-04", end: "2027-02-26", weekdays: MON, breaks: [{ from: TODAY, to: TODAY, label: "Exkursion" }] } })] }))[0];
  assert.deepEqual([all([ferien]).length, ferien.off[0].reason], [0, "Exkursion"]);
  const free = run(data({ freeDays: [{ id: "a".repeat(16), from: TODAY, to: TODAY, label: "Brückentag", scope: "gym" }] }))[0];
  assert.deepEqual([all([free]).length, free.off.length, free.freeFor.gym], [0, 0, "Brückentag"]);
});

test("zusammengefasst wird nach der Kennung der Klasse: die 8A des Vorjahres und die neue 8A bleiben getrennt", () => {
  const d = data({ courses: [course("gy0", "powi", "8A", { schoolYear: "2025/26" }), course("gy1", "powi", "8A")],
    lessons: [lesson("l1", { courseId: "gy0", time: "08:00" })] });
  assert.deepEqual(short(run(d)).map((x) => x[2]), ["s", "offen"], "die Sitzung der alten 8A verbraucht den Termin der neuen nicht");
});

test("Einheit ohne Ende (frames): ein ausgefallener Termin und ihre Ferien kommen nicht als „noch nicht geplant“ zurück; der Klausurtag steht da", () => {
  const frame = (params) => ({ id: "f1", subject: "powi", klass: "8A", courseId: "gy1", title: "Offene Einheit", params: { start: "2027-01-04", end: null, breaks: [], ...params } });
  let day = run(data({ frames: [frame({ cancelled: [{ date: TODAY, time: "08:00" }] })] }))[0];
  assert.deepEqual([all([day]).length, day.off.length, day.off[0].reason], [0, 1, "Unterricht ausgefallen"]);
  day = run(data({ frames: [frame({ breaks: [{ from: TODAY, to: TODAY, label: "Exkursion" }] })] }))[0];
  assert.deepEqual([all([day]).length, day.off[0].reason], [0, "Exkursion"]);
  const e = all(run(data({ frames: [frame({ exam: TODAY })] })));
  assert.deepEqual([e.length, e[0].kind, e[0].href, e[0].title], [1, "klausur", "#/lk/u/f1", "Offene Einheit"]);
});

test("Klausurtag bei zwei Einheiten zur selben Zeit führt zu der Einheit mit der Klausur", () => {
  const a = unit({ id: "a", title: "Mit Klausur", params: { start: "2027-01-04", end: "2027-02-26", exam: TODAY, weekdays: MON, breaks: [] } }), b = unit({ id: "b", title: "Parallel" });
  const e = all(run(data({ units: [b, a] })));
  assert.deepEqual([e.length, e[0].kind, e[0].href, e[0].title], [1, "klausur", "#/lk/u/a", "Mit Klausur"]);
});

test("A-/B-Wochen: der Termin steht nur in seiner Woche, der Kopf nennt die richtige", () => {
  const ab = [{ day: 1, minutes: 45, time: "08:00", week: "A" }];
  const d = data({ courses: [course("gy1", "powi", "8A", { times: times(ab) })], weeks: { gym: [{ monday: "2027-01-11", week: "A" }], gs: [] } });
  assert.deepEqual([0, 7, 14].map((n) => all(run(d, S.addDays(TODAY, n))).length), [1, 0, 1]);
  assert.deepEqual([WC.weekLettersText(d, TODAY), WC.weekLettersText(d, "2027-01-18")], ["A-Woche", "B-Woche"]);
});

/* ---------- Liste gleich Kalender ---------- */
const LESSONS = (() => {
  const out = [];
  for (let i = 0; i < 8; i++) out.push(lesson("n" + i, { date: S.addDays("2027-01-11", i * 7), time: "08:00" }), lesson("alt" + i, { date: S.addDays("2026-06-01", i * 7), courseId: "gy0", time: "08:00" }));
  out.push(lesson("we", { date: "2027-01-16", time: null }));
  return out;
})();
const SCHOOL = data({ courses: [course("gy1", "powi", "8A")], units: [], lessons: [], freeDays: [{ id: "a".repeat(16), from: "2027-02-01", to: "2027-02-05", label: "Ferien", scope: "both" }] });
const answer = () => ({ ...SCHOOL, lessons: LESSONS.filter((l) => l.date >= "2026-08-01"), from: "2026-08-01" });
const hrefsOf = (days) => all(days).map((e) => e.date + " " + e.href).sort();

test("Liste und Raster zeigen über acht Wochen dieselben Einträge (daysSchedule in Stücken gleich wochenweise)", () => {
  const d = { ...SCHOOL, lessons: LESSONS }, to = S.addDays(TODAY, 8 * 7 - 1);
  const list = hrefsOf(DL.listDays(d, TODAY, to, NOW)), weeks = [];
  for (let m = TODAY; m <= to; m = S.addDays(m, 7)) weeks.push(...hrefsOf(run(d, m, S.addDays(m, 6))));
  assert.deepEqual(list, weeks.sort());
  assert.ok(list.length >= 9 && list.some((x) => x.includes("/lk/s/we")), "das Wochenende gehört dazu");
});

const $$ = (s, root) => [...root.querySelectorAll(s)];
async function mount(opt) {
  const app = document.getElementById("app");
  while (app.firstChild) app.firstChild.remove();
  const card = WC.weekCard(async () => answer(), { today: TODAY, now: NOW, ...opt });
  app.append(card);
  await D.sleep(10);
  return card;
}
const rows = (card) => $$("a.dl-ev", card).map((a) => a.getAttribute("href"));

test("Liste: erst sieben Tage, „Frühere anzeigen“ holt ein älteres Schuljahr nach – dort dieselben Sitzungen wie im Kalender; die Wahl bleibt gemerkt", async () => {
  localStorage.clear();
  const loaded = [];
  const loadYear = async (year) => { loaded.push(year); return { year, from: "2025-08-01", lessons: LESSONS.filter((l) => l.date < "2026-08-01") }; };
  let card = await mount({ loadYear });
  assert.equal($$(".wk-mode", card)[0].getAttribute("aria-label"), "Als Liste anzeigen");
  $$(".wk-mode", card)[0].click();
  assert.equal(localStorage.getItem(WC.MODE_KEY) !== null, true);
  assert.deepEqual(rows(card).filter((h) => h.startsWith("#/lk/s/")), ["#/lk/s/n0", "#/lk/s/we"]);
  // bis vor den 01.06.2026 zurück: 17 Schritte zu je zwei Wochen
  for (let i = 0; i < 17; i++) { $$(".dl-earlier", card)[0].click(); await D.sleep(2); }
  assert.deepEqual(loaded, ["2025/26"], "genau einmal nachgeladen");
  const got = new Set(rows(card).filter((h) => h.startsWith("#/lk/s/alt")));
  assert.equal(got.size, 8, "alle Sitzungen des Vorjahres");
  const want = new Set(hrefsOf(run({ ...SCHOOL, lessons: LESSONS }, "2026-06-01", "2026-07-26")).map((x) => x.split(" ")[1]).filter((h) => h.startsWith("#/lk/s/")));
  assert.deepEqual([...got].sort(), [...want].sort(), "dieselben wie im Kalender");
  // gemerkt: beim nächsten Öffnen wieder die Liste
  card = await mount({ loadYear });
  assert.ok(rows(card).length, "Liste beim nächsten Öffnen");
  assert.equal($$("h2", card)[0].textContent, "Ihre Sitzungen");
  localStorage.clear();
});

test("Knöpfe: nach einem Tageswechsel keine am vergangenen Tag; in einer langen Liste zählt das früheste Sitzungsende", async () => {
  localStorage.clear();
  const real = { ...WC.io }, timers = [];
  let now = NOW;
  Object.assign(WC.io, { now: () => now, timer: (fn, ms) => timers.push({ fn, ms }), untimer: () => {} });
  try {
    const counts = async (from) => ({ now, refreshAt: from <= S.berlinToday(now) ? now + 3600e3 : now + 17 * 3600e3, days: from <= TODAY ? [{ date: TODAY, files: 2, items: 0 }] : [] });
    const card = await mount({ today: null, now: null, counts });
    const knopf = () => $$(".wk-knopf", card).filter((b) => b.dataset.date === TODAY).flatMap((b) => $$("button", b)).length;
    assert.equal(knopf(), 1);
    now = at("2027-01-12", "07:00");
    timers.pop().fn(); await D.sleep(5);
    assert.equal(knopf(), 0, "gestern: kein Knopf");
    // Liste über mehr als 62 Tage: der Zeitgeber richtet sich nach dem ersten Stück
    now = NOW;
    const list = await mount({ today: null, now: null, counts });
    $$(".wk-mode", list)[0].click(); await D.sleep(5);
    for (let i = 0; i < 5; i++) { $$(".dl-more", list)[0].click(); await D.sleep(5); }
    assert.ok(timers.at(-1).ms < 2 * 3600e3, "Wartezeit " + timers.at(-1).ms);
  } finally { Object.assign(WC.io, real); localStorage.clear(); }
});

test("zurück im Tab: eine inzwischen angelegte Sitzung erscheint, das nachgeladene Schuljahr bleibt, der Fokus auch", async () => {
  localStorage.clear();
  let extra = [], years = 0;
  const load = async () => ({ ...SCHOOL, lessons: [...LESSONS.filter((l) => l.date >= "2026-08-01"), ...extra], from: "2026-08-01" });
  const loadYear = async (year) => { years++; return { year, from: "2025-08-01", lessons: LESSONS.filter((l) => l.date < "2026-08-01") }; };
  const app = document.getElementById("app");
  while (app.firstChild) app.firstChild.remove();
  const card = WC.weekCard(load, { today: TODAY, now: NOW, loadYear });
  app.append(card); await D.sleep(10);
  $$(".wk-mode", card)[0].click();
  for (let i = 0; i < 17; i++) { $$(".dl-earlier", card)[0].click(); await D.sleep(2); }
  const old = rows(card).filter((h) => h.startsWith("#/lk/s/alt")).length;
  assert.ok(old > 0);
  $$(".dl-more", card)[0].focus();
  extra = [lesson("neu", { date: "2027-01-12" })];
  document.dispatchEvent(new D.Event("visibilitychange")); await D.sleep(10);
  assert.ok(rows(card).includes("#/lk/s/neu"), "neue Sitzung");
  assert.equal(rows(card).filter((h) => h.startsWith("#/lk/s/alt")).length, old, "Vorjahr bleibt");
  assert.equal(years, 1);
  assert.ok(document.activeElement && document.activeElement.classList.contains("dl-more"), "Fokus bleibt");
  localStorage.clear();
});

test("ohne localStorage (privates Fenster) kein Fehler", async () => {
  const real = globalThis.localStorage;
  const broken = { getItem() { throw new Error("nein"); }, setItem() { throw new Error("nein"); }, removeItem() { throw new Error("nein"); } };
  Object.defineProperty(globalThis, "localStorage", { value: broken, configurable: true, writable: true });
  try {
    const card = await mount({});
    $$(".wk-mode", card)[0].click();
    assert.ok(rows(card).length);
  } finally { Object.defineProperty(globalThis, "localStorage", { value: real, configurable: true, writable: true }); }
});
