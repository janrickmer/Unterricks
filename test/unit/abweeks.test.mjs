// Umbau 3.H2 (docs/umbau/DATENMODELL.md 3.2, 4, 5.2, 5.5): A- und B-Wochen, Stände des Stundenplans, Termine einer Klasse, laufende Nummer und Stand einer
// Einheit – die reinen Funktionen in public/planning.js und public/shared.js. Klassen, Zeiten und Titel sind erfunden.
import test from "node:test";
import assert from "node:assert/strict";
import * as P from "../../public/planning.js";
import * as S from "../../public/shared.js";

const mo = { day: 1, minutes: 40, time: "08:00" }, di = { day: 2, minutes: 40, time: "08:00" }, do_ = { day: 4, minutes: 40, time: "08:00" };
const A = (w) => ({ ...w, week: "A" }), B = (w) => ({ ...w, week: "B" });
const slot = (s) => s.date + (s.time ? " " + s.time : "") + " " + s.minutes;
// A-Woche ab Montag, 11.01.2027
const GYM = [{ monday: "2027-01-11", week: "A" }];
const cal = (weeks, freeDays = []) => ({ freeDays, weeks: { gym: weeks, gs: [] } });
const NOW = Date.parse("2027-01-13T09:00:00Z");

/* ---------- Lerngruppe (DM 3.2) ---------- */
test("Lerngruppe: Halbjahre der Q-Phase sind ein Kurs, alles andere ist seine eigene; Anzeige und zurück zu den Klassen", () => {
  assert.deepEqual(["8A", "EA", "8-K", "E-K", "gs1a2b3c4d", "Q1-GK", "Q2-GK", "Q1-LK", "Q3-GK", "Q4-LK"].map(S.groupKeyOf),
    ["8A", "EA", "8-K", "E-K", "gs1a2b3c4d", "Q12-GK", "Q12-GK", "Q12-LK", "Q34-GK", "Q34-LK"]);
  for (const k of S.ALL_CLASSES) assert.ok(S.courseGroupClasses(S.groupKeyOf(k)).includes(k), k);
  assert.deepEqual(S.courseGroupClasses("Q34-LK"), ["Q3-LK", "Q4-LK"]);
  assert.deepEqual(S.courseGroupClasses("8A"), ["8A"]);
  assert.deepEqual(["8A", "8-K", "E-K", "Q12-GK", "Q34-LK"].map(S.courseGroupLabel), ["8A", "Kurs Jg. 8", "Kurs E-Phase", "Q1/Q2 GK", "Q3/Q4 LK"]);
  // eine Lerngruppe der Q-Phase ist nie selbst eine Klasse – der erste Wert schon
  assert.equal(S.isValidClass("Q12-GK"), false);
  assert.equal(S.isValidClass(S.courseGroupClasses("Q12-GK")[0]), true);
});
test("Schuljahr und Halbjahr: Zeitraum einer Klasse, Vorauswahl des Halbjahres beim Anlegen einer Einheit", () => {
  assert.deepEqual(S.schoolYearInfo("2026/27"), { from: "2026-08-01", to: "2027-07-31", label: "2026/27" });
  assert.equal(S.schoolYearInfo("2099/00").to, "2100-07-31");
  for (const x of ["2026/28", "2026-27", "26/27", "", null, undefined, 2026]) assert.equal(S.schoolYearInfo(x), null, String(x));
  assert.deepEqual(S.klassPeriod("Q1-GK", "2026/27"), { from: "2026-08-01", to: "2027-01-31" });
  assert.deepEqual(S.klassPeriod("Q4-LK", "2026/27"), { from: "2027-02-01", to: "2027-07-31" });
  assert.deepEqual(S.klassPeriod("8A", "2026/27"), { from: "2026-08-01", to: "2027-07-31" });
  assert.equal(S.klassPeriod("8A", "2026/28"), null);
  // kommendes Schuljahr: das erste, vergangenes: das zweite, laufendes: bis 31.01. das erste, danach das zweite
  assert.deepEqual(["2026-07-31", "2026-08-01", "2027-01-31", "2027-02-01", "2027-08-01"].map((d) => S.klassForNewUnit("Q12-GK", "2026/27", d)), ["Q1-GK", "Q1-GK", "Q1-GK", "Q2-GK", "Q2-GK"]);
  assert.equal(S.klassForNewUnit("8A", "2026/27", "2027-02-01"), "8A");
});

/* ---------- A- und B-Wochen (DM 4.2) ---------- */
test("weekLetter: wechselt jede Kalenderwoche – auch über den Jahreswechsel (KW 53 auf KW 1), über Ferien, vor der ersten Zeile und nach einer zweiten", () => {
  const w = [{ monday: "2026-12-21", week: "A" }];
  assert.equal(S.isoWeek("2026-12-28"), 53);
  assert.equal(S.isoWeek("2027-01-04"), 1, "auf KW 53 folgt KW 1 – zwei ungerade hintereinander");
  assert.deepEqual(["2026-12-21", "2026-12-28", "2027-01-04", "2027-01-11"].map((d) => P.weekLetter(d, w)), ["A", "B", "A", "B"]);
  // jeder Tag der Woche, auch Samstag und Sonntag
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map((i) => P.weekLetter(S.addDays("2026-12-28", i), w)), Array(7).fill("B"));
  // vor der ersten Zeile zählt es rückwärts
  assert.deepEqual(["2026-12-14", "2026-12-07", "2026-11-30", "2026-12-20"].map((d) => P.weekLetter(d, w)), ["B", "A", "B", "B"]);
  // nach den Ferien anders: eine zweite Zeile gilt ab ihrem Montag, davor bleibt alles
  const two = [{ monday: "2027-01-11", week: "A" }, { monday: "2026-12-21", week: "A" }];   // Reihenfolge egal
  assert.deepEqual(["2026-12-28", "2027-01-04", "2027-01-10", "2027-01-11", "2027-01-18"].map((d) => P.weekLetter(d, two)), ["B", "A", "A", "A", "B"]);
  // über eine Zeitumstellung (28.03.2027) hinweg
  assert.deepEqual(["2027-03-22", "2027-03-29", "2027-04-05"].map((d) => P.weekLetter(d, GYM)), ["A", "B", "A"]);
  assert.equal(P.weekLetter("2027-01-11", []), null);
  assert.equal(P.weekLetter("kein Datum", w), null);
  assert.equal(P.weekLetter("2027-01-11", [{ monday: "2027-01-11", week: "C" }, { monday: "x", week: "A" }]), null, "ungültige Zeilen zählen nicht");
});
test("Termine mit A-/B-Woche: normalizeParams und normalizeCourseSettings lassen A und B durch und werfen anderes weg", () => {
  const raw = [A(mo), B(di), { ...do_, week: "C" }, { ...mo, week: "a" }, { ...di, week: null }, { ...do_, week: ["A"] }];
  const want = [A(mo), B(di), do_, mo, di, do_];
  assert.deepEqual(P.normalizeParams({ weekdays: raw }).weekdays, want);
  assert.deepEqual(P.normalizeCourseSettings({ weekdays: raw }).weekdays, want);
  // ohne week bleibt der Termin Zeichen für Zeichen gleich
  assert.equal(JSON.stringify(P.normalizeParams({ weekdays: [{ minutes: 45, day: 1, time: "08:00" }] }).weekdays), '[{"day":1,"minutes":45,"time":"08:00"}]');
});
test("computeSlots mit A- und B-Terminen: nur in ihrer Woche; zwei Termine am selben Tag zur selben Zeit, einer A und einer B", () => {
  const p = { start: "2027-01-11", end: "2027-01-31", weekdays: [mo, A(di), B(do_)], breaks: [] };
  const w = P.withCalendar(p, cal(GYM), "powi");
  assert.deepEqual(w.abWeeks, GYM);
  assert.deepEqual(P.computeSlots(w).map((s) => s.date), ["2027-01-11", "2027-01-12", "2027-01-18", "2027-01-21", "2027-01-25", "2027-01-26"]);
  const both = P.withCalendar({ ...p, weekdays: [A({ ...mo, minutes: 40 }), B({ ...mo, minutes: 80 })] }, cal(GYM), "powi");
  assert.deepEqual(P.computeSlots(both).map(slot), ["2027-01-11 08:00 40", "2027-01-18 08:00 80", "2027-01-25 08:00 40"]);
  // Klausur und Ausfall wie bisher
  assert.deepEqual(P.computeSlots({ ...w, exam: "2027-01-12", breaks: [{ from: "2027-01-21", to: "2027-01-21", label: "x" }] }).map((s) => s.date + " " + s.kind).slice(1, 4),
    ["2027-01-12 klausur", "2027-01-18 stunde", "2027-01-25 stunde"]);
});
test("fehlt die Angabe der Schule, werfen computeSlots und weekdaysOn – auch wenn nur ein früherer Stand A-/B-Termine hat; ohne A-/B-Termine kommt abWeeks nie dazu", () => {
  const p = { start: "2027-01-11", end: "2027-01-31", weekdays: [mo, A(di)], breaks: [] };
  const err = (e) => e.code === "weeks_missing" && /A-Woche/.test(e.message);
  assert.throws(() => P.computeSlots(p), err);
  assert.throws(() => P.computeSlots(P.withCalendar(p, cal([]), "powi")), err);
  assert.throws(() => P.computeSlots(P.withCalendar(p, { freeDays: [], weeks: { gym: [], gs: GYM } }, "powi")), err, "die Angabe der anderen Schule zählt nicht");
  assert.throws(() => P.weekdaysOn(p, "2027-01-12"), err);
  assert.throws(() => P.computeSlots({ ...p, weekdays: [mo], before: [{ until: "2027-01-12", weekdays: [B(di)] }] }), err);
  assert.throws(() => P.weekSchedule([{ id: "u1", subject: "powi", klass: "8A", title: "x", params: p }], "2027-01-11", { freeDays: [] }), err, "vergessene Aufrufstelle fällt auf");
  const plain = { start: "2027-01-11", end: "2027-01-31", weekdays: [mo], breaks: [] };
  assert.equal(P.withCalendar(plain, cal(GYM), "powi"), plain, "dasselbe Objekt, wenn nichts dazukommt");
  // ohne Zeitraum rechnet nichts – dann auch kein Fehler
  assert.deepEqual(P.computeSlots({ weekdays: [A(mo)] }), []);
});

/* ---------- Stände des Stundenplans (DM 4.3, 4.4) ---------- */
const BEFORE = [{ until: "2027-01-12", weekdays: [mo, di] }];
test("weekdaysOn: der erste frühere Stand, dessen „until“ nicht vor dem Tag liegt, sonst der jüngste; dann nur die Termine dieser A- oder B-Woche", () => {
  const p = { weekdays: [di, do_], before: [{ until: "2027-01-12", weekdays: [mo, di] }, { until: "2026-10-31", weekdays: [] }] };   // Reihenfolge egal
  assert.deepEqual(P.weekdaysOn(p, "2026-10-31"), []);
  assert.deepEqual(P.weekdaysOn(p, "2026-11-01"), [mo, di]);
  assert.deepEqual(P.weekdaysOn(p, "2027-01-12"), [mo, di]);
  assert.deepEqual(P.weekdaysOn(p, "2027-01-13"), [di, do_]);
  const ab = { weekdays: [A(di), B(do_), mo], before: [{ until: "2027-01-12", weekdays: [A(mo), B(mo)] }], abWeeks: GYM };
  assert.deepEqual(P.weekdaysOn(ab, "2027-01-11"), [A(mo)]);
  assert.deepEqual(P.weekdaysOn(ab, "2027-01-14"), [A(di), mo]);
  assert.deepEqual(P.weekdaysOn(ab, "2027-01-21"), [B(do_), mo]);
});
test("computeSlots mit früheren Ständen: das Beispiel aus Wunsch 4 – Montag und Dienstag, ab Mittwoch, 13.01.2027, Dienstag und Donnerstag", () => {
  const p = { start: "2027-01-04", end: "2027-01-29", weekdays: [di, do_], before: BEFORE, breaks: [] };
  assert.deepEqual(P.computeSlots(p).map((s) => s.date), ["2027-01-04", "2027-01-05", "2027-01-11", "2027-01-12", "2027-01-14", "2027-01-19", "2027-01-21", "2027-01-26", "2027-01-28"]);
  // ein leerer neuer Stand löscht die Vergangenheit nicht
  const gone = { ...p, weekdays: [] };
  assert.equal(P.hasTimes(gone), true);
  assert.deepEqual(P.computeSlots(gone).map((s) => s.date), ["2027-01-04", "2027-01-05", "2027-01-11", "2027-01-12"]);
  // … und ein Stand von früher zählt nicht, wenn die Einheit erst danach beginnt
  assert.equal(P.hasTimes({ ...gone, start: "2027-01-13" }), false);
  assert.deepEqual(P.computeSlots({ ...gone, start: "2027-01-13" }), []);
  assert.equal(P.hasTimes({ weekdays: [], breaks: [] }), false);
  assert.equal(P.hasTimes({ weekdays: [mo] }), true);
});
test("setTimesFrom: schneidet Späteres ab, hängt an, fasst gleiche Nachbarn zusammen; leerer neuer Stand und A-/B-Termine", () => {
  const t = P.timesOf({ weekdays: [di, do_], before: BEFORE });
  assert.deepEqual(t, [{ from: null, weekdays: [mo, di] }, { from: "2027-01-13", weekdays: [di, do_] }]);
  // ab demselben Tag: ersetzt den Stand dort
  assert.deepEqual(P.setTimesFrom(t, "2027-01-13", [mo]), [{ from: null, weekdays: [mo, di] }, { from: "2027-01-13", weekdays: [mo] }]);
  // ab einem früheren Tag: alles Spätere entfällt
  assert.deepEqual(P.setTimesFrom(t, "2026-11-02", [do_]), [{ from: null, weekdays: [mo, di] }, { from: "2026-11-02", weekdays: [do_] }]);
  // danach: ein dritter Stand, auch ein leerer
  assert.deepEqual(P.setTimesFrom(t, "2027-02-01", []), [...t, { from: "2027-02-01", weekdays: [] }]);
  // wie der Stand davor (andere Reihenfolge): kein neuer Stand
  assert.deepEqual(P.setTimesFrom(t, "2027-02-01", [do_, di]), t);
  assert.deepEqual(P.setTimesFrom(t, "2027-01-13", [di, mo]), [{ from: null, weekdays: [mo, di] }]);
  // A- und B-Termine sind verschieden
  assert.deepEqual(P.setTimesFrom([{ from: null, weekdays: [A(mo)] }], "2027-02-01", [B(mo)]), [{ from: null, weekdays: [A(mo)] }, { from: "2027-02-01", weekdays: [B(mo)] }]);
  // ohne Tag: von Anfang an; ohne bisherige Stände: ab diesem Tag
  assert.deepEqual(P.setTimesFrom(t, null, [mo]), [{ from: null, weekdays: [mo] }]);
  assert.deepEqual(P.setTimesFrom([{ from: "2026-08-01", weekdays: [] }], "2026-08-01", [mo]), [{ from: "2026-08-01", weekdays: [mo] }]);
  assert.deepEqual(P.setTimesFrom([], "2026-08-01", [mo]), [{ from: "2026-08-01", weekdays: [mo] }]);
});
test("Stände hin und zurück: Einheit (before mit „until“) und Klasse (Zeilen mit „gültig ab“); höchstens zehn frühere, der älteste fällt weg", () => {
  const p = { weekdays: [di, do_], before: BEFORE };
  assert.deepEqual(P.timesToParams(P.timesOf(p)), p);
  assert.deepEqual(P.timesToParams([{ from: "2026-08-01", weekdays: [mo] }]), { weekdays: [mo], before: [] });
  assert.deepEqual(P.timesToParams([]), { weekdays: [], before: [] });
  const rows = [{ from: "2026-08-01", weekdays: [] }, { from: "2026-09-14", weekdays: [mo] }, { from: "2027-02-01", weekdays: [do_] }];
  assert.deepEqual(P.timesToParams(rows), { weekdays: [do_], before: [{ until: "2026-09-13", weekdays: [] }, { until: "2027-01-31", weekdays: [mo] }] });
  // Stände nach dem Ende hat eine Einheit nie; der erste bleibt immer
  assert.deepEqual(P.timesUntil(rows, "2027-01-31").map((x) => x.from), ["2026-08-01", "2026-09-14"]);
  assert.deepEqual(P.timesUntil(rows, "2026-07-01").map((x) => x.from), ["2026-08-01"]);
  assert.equal(P.timesUntil(rows, null), rows);
  assert.deepEqual([null, "2026-07-01", "2026-09-13", "2026-09-14", "2027-06-01"].map((d) => P.timesAt(rows, d).from), ["2027-02-01", "2026-08-01", "2026-08-01", "2026-09-14", "2027-02-01"]);
  assert.equal(P.timesAt([], "2027-01-01"), null);
  let t = [{ from: null, weekdays: [mo] }];
  for (let i = 0; i < 12; i++) t = P.setTimesFrom(t, S.addDays("2026-08-03", 7 * i), [i % 2 ? mo : di]);
  const many = P.timesToParams(t);
  assert.equal(many.before.length, 10);
  assert.equal(many.before[9].until, "2026-10-18");
  assert.equal(P.normalizeParams({ before: [...many.before, { until: "2027-06-01", weekdays: [] }] }).before.length, 10, "auch beim Lesen nie mehr");
});
test("before, schoolBreaks und abWeeks stehen nie im Gespeicherten: storeParams nimmt alle drei weg, sonst bleibt das Objekt", () => {
  const p = { start: "2027-01-04", end: "2027-01-29", weekdays: [A(di)], breaks: [] };
  const full = P.withCalendar({ ...p, before: BEFORE }, cal(GYM, [{ id: "aaaaaaaaaaaaaaaa", from: "2027-01-18", to: "2027-01-19", label: "Pädagogischer Tag", scope: "gym" }]), "powi");
  assert.deepEqual(Object.keys(full).sort(), ["abWeeks", "before", "breaks", "end", "schoolBreaks", "start", "weekdays"]);
  assert.deepEqual(P.storeParams(full), p);
  assert.equal(P.storeParams(p), p);
  // veraltete Angaben ersetzt withCalendar, frühere Stände bleiben
  assert.deepEqual(P.withCalendar({ ...p, weekdays: [di], before: BEFORE, abWeeks: GYM, schoolBreaks: [{ from: "2027-01-05", to: "2027-01-05", label: "alt" }] }, cal([]), "powi"), { ...p, weekdays: [di], before: BEFORE });
});
test("Wochenkalender, nächster Arbeitstag und Termine nach dem Ende rechnen mit früheren Ständen und A-/B-Wochen", () => {
  const u = (params, id = "u1") => ({ id, subject: "powi", klass: "8A", title: "Wahlen", params: { start: "2027-01-04", end: "2027-01-29", breaks: [], ...params } });
  const week = (units, monday, opt = {}) => P.weekSchedule(units, monday, { freeDays: [], weeks: { gym: GYM, gs: [] }, ...opt }).days.map((d) => d.timed.map((e) => e.time).join("+") || (d.off.length ? "(" + d.off[0].reason + ")" : "")).join("|");
  const moved = u({ weekdays: [di, do_], before: BEFORE });
  assert.equal(week([moved], "2027-01-04"), "08:00|08:00|||");
  assert.equal(week([moved], "2027-01-11"), "08:00|08:00||08:00|", "am Stichtag in derselben Woche: Mo und Di nach altem, Do nach neuem Stand");
  assert.equal(week([moved], "2027-01-18"), "|08:00||08:00|");
  assert.equal(week([u({ weekdays: [], before: BEFORE })], "2027-01-04"), "08:00|08:00|||", "leerer neuer Stand: die Vergangenheit bleibt");
  assert.equal(week([u({ weekdays: [], before: BEFORE })], "2027-01-18"), "||||");
  // Ausfall laut Einheit: nur an Tagen, an denen der geltende Stand Unterricht hat
  assert.equal(week([u({ weekdays: [di, do_], before: BEFORE, breaks: [{ from: "2027-01-18", to: "2027-01-19", label: "Exkursion" }] })], "2027-01-18"), "|(Exkursion)||08:00|");
  const ab = u({ weekdays: [A(di), B(do_)] });
  assert.equal(week([ab], "2027-01-11"), "|08:00|||");
  assert.equal(week([ab], "2027-01-18"), "|||08:00|");
  assert.equal(week([u({ weekdays: [A(di)], breaks: [{ from: "2027-01-12", to: "2027-01-19", label: "Exkursion" }] })], "2027-01-18"), "||||", "in der B-Woche entfällt nichts");
  assert.equal(week([u({ weekdays: [A(di)], breaks: [{ from: "2027-01-12", to: "2027-01-19", label: "Exkursion" }] })], "2027-01-11"), "|(Exkursion)|||");
  // Druckaufträge: der nächste Tag mit Unterricht
  const withW = (x) => ({ ...x, params: P.withCalendar(x.params, cal(GYM), x.subject) });
  assert.equal(P.printTargetDay("2027-01-13", [withW(moved)]), "2027-01-14");
  assert.equal(P.printTargetDay("2027-01-13", [withW(ab)]), "2027-01-21");
  assert.equal(P.printTargetDay("2027-01-13", [withW(u({ weekdays: [], before: BEFORE }))]), null);
  assert.equal(P.printTargetDay("2027-01-11", [withW(u({ weekdays: [], before: BEFORE }))]), "2027-01-11");
  // extend_unit und „neues Ende“: der Stand nach dem Ende
  assert.deepEqual(P.slotsAfterEnd(withW(moved).params, 2, NOW).map((s) => s.date), ["2027-02-02", "2027-02-04"]);
  assert.deepEqual(P.slotsAfterEnd(withW(ab).params, 3, NOW).map((s) => s.date), ["2027-02-04", "2027-02-09", "2027-02-18"]);
  assert.deepEqual(P.slotsAfterEnd(withW(u({ weekdays: [], before: BEFORE })).params, 2, NOW), []);
});
test("paramsText: „nur A-Woche“/„nur B-Woche“ und jeder Stand aus dem Zeitraum mit Gültigkeit – ohne beides derselbe Text wie vorher", () => {
  const p = { start: "2027-01-04", end: "2027-01-29", exam: null, weekdays: [{ day: 2, minutes: 40, time: "08:00" }, { day: 4, minutes: 45 }], breaks: [] };
  const line = (x, opt) => P.paramsText(x, { now: NOW, ...opt }).split("\n")[0];
  assert.equal(line(p), "Stundenplan: Dienstag ab 08:00 Uhr (40 Minuten), Donnerstag (45 Minuten)");
  assert.equal(line({ ...p, weekdays: [A(di), B(do_)] }), "Stundenplan: Dienstag ab 08:00 Uhr (40 Minuten, nur A-Woche), Donnerstag ab 08:00 Uhr (40 Minuten, nur B-Woche)", "ohne Angabe der Schule: nur Text, kein Fehler");
  assert.equal(line({ ...p, weekdays: [do_], before: [{ until: "2027-01-12", weekdays: [mo] }] }), "Stundenplan: bis 12.01.: Montag ab 08:00 Uhr (40 Minuten) · ab 13.01.: Donnerstag ab 08:00 Uhr (40 Minuten)");
  assert.equal(line({ ...p, weekdays: [], before: [{ until: "2027-01-12", weekdays: [mo] }, { until: "2027-01-20", weekdays: [do_] }] }),
    "Stundenplan: bis 12.01.: Montag ab 08:00 Uhr (40 Minuten) · ab 13.01.: Donnerstag ab 08:00 Uhr (40 Minuten) · ab 21.01.: kein Unterricht");
  // Stände außerhalb des Zeitraums der Einheit nennt der Text nicht
  assert.equal(line({ ...p, before: [{ until: "2027-01-03", weekdays: [mo] }] }), line(p));
  assert.equal(line({ ...p, end: "2027-01-12", before: [{ until: "2027-01-12", weekdays: [mo] }] }), "Stundenplan: Montag ab 08:00 Uhr (40 Minuten)");
  // ohne Beginn beginnt der Zeitraum heute (13.01.), ohne Ende ist er offen
  assert.equal(line({ ...p, start: null, before: [{ until: "2027-01-12", weekdays: [mo] }] }), line(p));
  assert.equal(line({ ...p, end: null, weekdays: [do_], before: [{ until: "2027-01-31", weekdays: [mo] }] }), "Stundenplan: bis 31.01.: Montag ab 08:00 Uhr (40 Minuten) · ab 01.02.: Donnerstag ab 08:00 Uhr (40 Minuten)");
  assert.ok(!/Stundenplan/.test(P.paramsText({ ...p, weekdays: [] }, { now: NOW })));
});
test("courseSlots: Termine einer Klasse nach ihren Zeilen, mit freien Tagen und A-/B-Wochen – nie außerhalb ihres Schuljahres", () => {
  const k = { subject: "powi", schoolYear: "2026/27", times: [{ from: "2027-01-13", weekdays: [A(di), do_] }, { from: "2026-08-01", weekdays: [mo] }] };   // Reihenfolge egal
  const free = [{ id: "aaaaaaaaaaaaaaaa", from: "2027-01-14", to: "2027-01-14", label: "Pädagogischer Tag", scope: "gym" }, { id: "bbbbbbbbbbbbbbbb", from: "2027-01-21", to: "2027-01-21", label: "Schulfest", scope: "gs" }];
  assert.deepEqual(P.courseSlots(k, "2027-01-04", "2027-01-28", cal(GYM, free)).map((s) => s.date), ["2027-01-04", "2027-01-11", "2027-01-21", "2027-01-26", "2027-01-28"]);
  assert.deepEqual(P.courseSlots(k, "2026-07-01", "2026-08-10", cal(GYM)).map((s) => s.date), ["2026-08-03", "2026-08-10"]);
  assert.deepEqual(P.courseSlots(k, "2027-07-26", "2027-08-31", cal(GYM)).map((s) => s.date), ["2027-07-27", "2027-07-29"], "A-Woche ab 26.07., nach dem 31.07. nichts mehr");
  assert.deepEqual(P.courseSlots({ ...k, times: [{ from: "2026-09-14", weekdays: [mo] }] }, "2026-09-01", "2026-09-30", cal(GYM)).map((s) => s.date), ["2026-09-14", "2026-09-21", "2026-09-28"], "vor der ersten Zeile keine");
  // mehr als zehn frühere Stände stören hier nicht
  const many = Array.from({ length: 15 }, (_, i) => ({ from: S.addDays("2026-08-03", 7 * i), weekdays: [i % 2 ? di : mo] }));
  assert.equal(P.courseSlots({ ...k, times: many }, "2026-08-01", "2026-11-15", cal(GYM)).length, 15);
  assert.throws(() => P.courseSlots(k, "2027-01-04", "2027-01-28", cal([])), (e) => e.code === "weeks_missing");
  for (const bad of [null, {}, { ...k, schoolYear: "2026" }, { ...k, times: [] }]) assert.deepEqual(P.courseSlots(bad, "2027-01-04", "2027-01-28", cal(GYM)), []);
});

/* ---------- Nummer (DM 5.2) und Stand einer Einheit (DM 5.5) ---------- */
test("rowNumber: der Platz in den Zeilen plus eins – unabhängig vom Datum; ohne Zeile keine", () => {
  const rows = [{ uid: "a", date: "2027-02-01" }, { uid: "b", date: null }, { uid: "c", date: "2027-01-04" }];
  assert.deepEqual(["a", "b", "c", "x", null, undefined, ""].map((u) => P.rowNumber(rows, u)), [1, 2, 3, null, null, null, null]);
  assert.equal(P.rowNumber(null, "a"), null);
  assert.equal(P.rowNumber([null, { uid: "a" }], "a"), 2);
});
test("unitState: geplant, aktuell, abgeschlossen – nach Sitzungen, Zeilen ohne Termin oder Sitzung, Ausfall-Einträgen und dem Schuljahr der Klasse", () => {
  const now = Date.parse("2027-01-13T09:00:00Z");   // Mi, 10:00 Uhr in Berlin
  const row = (uid, date) => ({ uid, date }), les = (row, date, x = {}) => ({ row, date, time: "08:00", minutes: 45, cancelled: false, ...x });
  const u = (x) => ({ schoolYear: "2026/27", params: {}, rows: [], ...x });
  assert.equal(P.unitState(u({}), [], now), "geplant", "noch ganz leer");
  assert.equal(P.unitState(u({ params: { start: "2027-01-14" } }), [], now), "geplant");
  assert.equal(P.unitState(u({ params: { start: "2027-01-13" } }), [], now), "aktuell");
  const past = [les("a", "2027-01-11"), les("b", "2027-01-12")], rows = [row("a", "2027-01-11"), row("b", "2027-01-12")];
  assert.equal(P.unitState(u({ rows }), past, now), "abgeschlossen");
  assert.equal(P.unitState(u({ rows }), [past[0], les("b", "2027-01-13")], now), "abgeschlossen", "heute 8:45 Uhr vorbei");
  assert.equal(P.unitState(u({ rows }), [past[0], les("b", "2027-01-13", { time: "12:00" })], now), "aktuell");
  assert.equal(P.unitState(u({ rows }), [past[0], les("b", "2027-01-13", { time: null })], now), "aktuell", "ohne Uhrzeit erst am nächsten Tag vorbei");
  assert.equal(P.unitState(u({ rows: [...rows, row("c", null)] }), [...past, les("c", null)], now), "aktuell", "eine Stunde ohne Termin");
  assert.equal(P.unitState(u({ rows: [...rows, row("c", "2027-01-08")] }), past, now), "aktuell", "eine Zeile ohne Sitzung");
  assert.equal(P.unitState(u({ rows }), [...past, les(null, "2027-01-20", { cancelled: true })], now), "abgeschlossen", "Ausfall-Einträge zählen nicht");
  assert.equal(P.unitState(u({ rows: [row("a", "2027-01-20")], params: { start: "2027-02-01" } }), [les("a", "2027-01-20")], now), "geplant");
  // das Schuljahr ihrer Klasse ist vorbei: abgeschlossen, auch mit offenen Stunden; ein kommendes ändert nichts
  assert.equal(P.unitState(u({ schoolYear: "2025/26", rows: [row("a", null)] }), [], now), "abgeschlossen");
  assert.equal(P.unitState(u({ schoolYear: "2027/28" }), [], now), "geplant");
  assert.equal(P.unitState(u({ schoolYear: null, rows }), past, now), "abgeschlossen");
  // Sitzungen aus der Liste (GET /api/teacher/lessons) heißen anders
  assert.equal(P.unitState(u({ rows }), past.map((l) => ({ unitRow: l.row, date: l.date, startTime: l.time, durationMin: l.minutes })), now), "abgeschlossen");
});
