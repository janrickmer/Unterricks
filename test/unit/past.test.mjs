// Vergangene Sitzungen erscheinen grau (Nachtrag 49, Wunsch der Lehrkraft vom 29.11.2026): lessonPast (shared.js), Wochenkalender (weekcal.js) und die Listen der
// Sitzungen einer Klasse bzw. eines Grundschulkurses – weiter anklickbar, nur graue statt farbiger Darstellung.
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
const { installDom, stubs } = await import("./fake-dom.mjs");
register(stubs);
const D = installDom({ hash: "#/lk" });
const S = await import("../../public/shared.js");
const WC = await import("../../public/weekcal.js");
const CL = await import("../../public/classes.js");

const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const at = (iso, hhmm) => S.berlinTime(iso, hhmm);

test("lessonPast: mit Beginn und Dauer erst am Ende, sonst am Ende des Tages, ohne Datum nie", () => {
  // Beginn 10:00, 45 Minuten → Ende 10:45 Uhr (Berliner Zeit)
  assert.equal(S.lessonPast("2026-11-24", "10:00", 45, at("2026-11-24", "10:44")), false, "eine Minute vor dem Ende läuft sie noch");
  assert.equal(S.lessonPast("2026-11-24", "10:00", 45, at("2026-11-24", "10:45")), true, "genau am Ende ist sie vorbei");
  assert.equal(S.lessonPast("2026-11-24", "10:00", 45, at("2026-11-23", "23:59")), false, "am Vortag: noch nicht");
  assert.equal(S.lessonPast("2026-11-24", "10:00", 45, at("2026-11-25", "00:01")), true);
  // ohne Beginn oder ohne Dauer: der Tag zählt
  assert.equal(S.lessonPast("2026-11-24", null, 45, at("2026-11-24", "23:59")), false, "ohne Beginn: heute noch nicht");
  assert.equal(S.lessonPast("2026-11-24", null, 45, at("2026-11-25", "00:01")), true, "ohne Beginn: am nächsten Tag");
  assert.equal(S.lessonPast("2026-11-24", "10:00", null, at("2026-11-24", "15:00")), false, "ohne Dauer: heute noch nicht");
  assert.equal(S.lessonPast("2026-11-24", "10:00", null, at("2026-11-25", "08:00")), true);
  // ohne (gültiges) Datum nie
  for (const d of [null, undefined, "", "2026-13-01", "morgen"]) assert.equal(S.lessonPast(d, "10:00", 45, at("2030-01-01", "10:00")), false, String(d));
  // am Tag der Zeitumstellung (25.10.2026) stimmt das Ende
  assert.equal(S.lessonPast("2026-10-25", "08:00", 45, at("2026-10-25", "08:46")), true);
  assert.equal(S.lessonPast("2026-10-25", "08:00", 45, at("2026-10-25", "08:30")), false);
});

const unit = (id, subject, klass, params) => ({ id, subject, klass, title: "Einheit", params });
// Dienstag 24.11.2026 (7:45–9:15) und Donnerstag 26.11.2026 (ohne Uhrzeit, 45 Min.); Mittwoch 25.11.2026 10:00–10:45 Ev. Religion
const UNITS = [
  unit("a", "powi", "Q2-GK", { start: "2026-11-23", end: "2026-11-27", weekdays: [{ day: 2, minutes: 90, time: "07:45" }, { day: 4, minutes: 45 }] }),
  unit("b", "evrel", "8A", { start: "2026-11-23", end: "2026-11-27", weekdays: [{ day: 3, minutes: 45, time: "10:00" }] }),
];
// Umbau 3.H5: Vergangenes im Kalender sind Sitzungen (Termine ohne Sitzung erscheinen dann nicht mehr)
const lesson = (id, subject, klass, date, time, minutes) => ({ id, subject, klass, courseId: null, unitId: null, title: "Stunde", date, time, minutes });
const LESSONS = [lesson("1".repeat(16), "powi", "Q2-GK", "2026-11-24", "07:45", 90), lesson("2".repeat(16), "evrel", "8A", "2026-11-25", "10:00", 45), lesson("3".repeat(16), "powi", "Q2-GK", "2026-11-26", null, 45)];
async function mount(now) {
  const app = document.getElementById("app");
  while (app.firstChild) app.firstChild.remove();
  const card = WC.weekCard(async () => ({ units: UNITS, courses: [], lessons: LESSONS, freeDays: [], weeks: null, from: "2025-08-01" }), { today: S.berlinToday(now), now });
  app.append(card);
  await D.sleep(10);
  return card;
}
const state = (card) => $$("a.wk-ev", card).map((a) => a.getAttribute("href") + "|" + a.classList.contains("past"));

test("Wochenkalender: vergangene Termine grau (Klasse past), kommende farbig, alle anklickbar – auch ohne Uhrzeit erst nach Tagesende", async () => {
  // Mittwoch 25.11.2026, 10:30 Uhr: Dienstag vorbei, Mittwoch 10:00–10:45 läuft noch, Donnerstag kommt
  let card = await mount(at("2026-11-25", "10:30"));
  assert.deepEqual(state(card).sort(), ["#/lk/s/1111111111111111|true", "#/lk/s/2222222222222222|false", "#/lk/s/3333333333333333|false"], "Dienstag grau, Mittwoch (läuft) und Donnerstag nicht");
  // 11:00 Uhr: Mittwoch ist vorbei
  card = await mount(at("2026-11-25", "11:00"));
  assert.equal(state(card).filter((x) => x.endsWith("|true")).length, 2, "Dienstag und Mittwoch grau");
  // Freitag: alles vorbei, auch der Donnerstag ohne Uhrzeit
  card = await mount(at("2026-11-27", "09:00"));
  assert.equal(state(card).length, 3);
  assert.ok(state(card).every((x) => x.endsWith("|true")), "alle grau");
  // Montagmorgen: noch nichts vorbei
  card = await mount(at("2026-11-23", "06:00"));
  assert.ok(state(card).every((x) => x.endsWith("|false")), "Montagmorgen: nichts grau");
  // Screenreader erfahren es, der Eintrag bleibt ein Link
  card = await mount(at("2026-11-27", "09:00"));
  const a = $$("a.wk-ev", card)[0];
  assert.ok(a.getAttribute("href").startsWith("#/lk/s/") && /vergangen/.test(a.textContent), a.textContent);
});

test("Sitzungen einer Klasse bzw. eines Kurses: vergangene Sitzungen grau, kommende nicht, alle Links (Gymnasium und Grundschule)", async () => {
  const now = Date.now();
  const iso = (d) => S.berlinToday(now + d * 864e5);
  const ls = [
    { id: "1".repeat(16), title: "Gestern", date: iso(-2), startTime: "08:00", durationMin: 45 },
    { id: "2".repeat(16), title: "Übermorgen", date: iso(2), startTime: "08:00", durationMin: 45 },
    { id: "3".repeat(16), title: "Ohne Termin", date: null, startTime: null, durationMin: 45 },
  ];
  const gs = { id: "gs1a2b3c4d", grade: 2, classes: ["a"], religion: true, subjectName: "Religion", description: "", short: "Religion 2a", label: "Religion · Jahrgang 2 (Klasse 2a)" };
  for (const [id, course, where] of [["gy1a2b3c4d", { school: "gym", subject: "powi", groupKey: "8A", klasses: ["8A"], label: "8A", gs: null }, { subject: "powi", klass: "8A", code: "1234567", studentCount: 0 }],
    ["gs1a2b3c4d", { school: "gs", subject: "gs", groupKey: "gs1a2b3c4d", klasses: ["gs1a2b3c4d"], label: gs.label, gs }, { subject: "gs", klass: "gs1a2b3c4d" }]]) {
    globalThis.__tapi = async (method, path) => {
      if (path === "/api/teacher/courses/" + id) return { course: { id, members: null, classSize: 20, weekdays: [], times: [], schoolYear: S.schoolYearOf(S.berlinToday(now)).label, counts: { units: 0, lessons: 3 }, hasContent: true, ...course }, weeks: { gym: [], gs: [] }, freeDays: [] };
      if (path.startsWith("/api/teacher/units?")) return { units: [] };
      if (path.startsWith("/api/teacher/lessons?")) return { lessons: ls.map((l) => ({ ...l, ...where })) };
      if (path.startsWith("/api/teacher/bases?")) return { bases: [] };
      if (path.startsWith("/api/teacher/basis?")) return { missing: [], docs: [] };
      if (path === "/api/teacher/subjects") return { subjects: { powi: { grades: ["8"], gradeNotes: {}, rules: "", complete: true } } };
      throw new Error("nicht nachgebildet: " + method + " " + path);
    };
    await CL.classPage(id);
    await D.sleep(5);
    const items = $$("main .item");
    assert.deepEqual(items.map((a) => a.getAttribute("href") + "|" + a.classList.contains("past")), ["#/lk/s/" + "1".repeat(16) + "|true", "#/lk/s/" + "2".repeat(16) + "|false", "#/lk/s/" + "3".repeat(16) + "|false"], id);
    assert.match(items[0].textContent, /^Vergangen: /);
  }
});
