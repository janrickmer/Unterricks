// Stundenplan ab einem Datum ändern (Umbau 3.H4, docs/umbau/DATENMODELL.md 6): Zuordnung der Termine von Klasse zu Einheit, Verteilen nach der Nummer, Beginn und Ende zum Rechnen, A-/B-Tausch –
// die reinen Funktionen aus public/planning.js. Routen und Hinweis: timetable-routes.test.mjs. Alle Klassen, Termine und Titel sind erfunden.
import test from "node:test";
import assert from "node:assert/strict";
import { matchTerms, pairTimes, pairsNew, pairsCrossed, followTimes, followClass, continueTimes, setWeekFrom, unitPeriod, endLimit, besideOn, sameStates, planTimesChange, longerEnd, withCalendar, setTimesFrom, timesToParams, weekLetter, WEEKDAYS,
  slotsAfterEnd, joinTimes, reviseTexts, reviseCause, reviseItems, revisePending, undatedOf } from "../../public/planning.js";

const DAY = Object.fromEntries(WEEKDAYS.map((w) => [w.n.slice(0, 2), w.d]));
/* „Mo 08:00“, „Mo 08:00 A“, „Mo 08:00 90“ (Minuten), „Mo“ (ohne Uhrzeit) → Termin */
const T = (s) => { const [d, ...r] = s.split(" "), time = r.find((x) => /:/.test(x)) || null, week = r.find((x) => x === "A" || x === "B"), min = r.find((x) => /^\d+$/.test(x)); return { day: DAY[d], minutes: Number(min || 40), time, ...(week ? { week } : {}) }; };
const L = (s) => (s ? s.split(", ").map(T) : []);
const show = (list) => list.map((w) => WEEKDAYS.find((x) => x.d === w.day).n.slice(0, 2) + (w.time ? " " + w.time : "") + (w.week ? " " + w.week : "") + (w.minutes !== 40 ? " " + w.minutes : "")).join(", ");
/* „Mo 08:00>Do 08:00“ (wird zu), „Di 08:00“ (bleibt), „Fr 08:00>“ (entfällt), „>Mi 08:00“ (neu) → Paare */
const P = (s) => s.split(", ").map((x) => { if (!x.includes(">")) return { from: T(x), to: T(x) }; const [a, b] = x.split(">"); return { from: a ? T(a) : null, to: b ? T(b) : null }; });
const follow = (unit, pairs) => show(followTimes(L(unit), P(pairs)).weekdays);

/* Zeitpunkt in Berlin (Winterzeit) */
const at = (day, time = "12:00") => Date.parse(day + "T" + time + ":00+01:00");
const short = (rows) => rows.map((r) => (r.date ? r.date.slice(8) + "." + r.date.slice(5, 7) + "." + (r.time ? " " + r.time : "") : "–")).join(" · ");
const uid = (n) => String(n).padStart(8, "0");
const row = (n, date = null, time = date ? "08:00" : null, minutes = 40) => ({ uid: uid(n), stundenfrage: "Stunde " + n, ablauf: ["Einstieg " + n], schritt: null, date, time, minutes });
const lesson = (r, more = {}) => ({ id: "l" + r.uid, title: r.stundenfrage, date: r.date, time: r.time, minutes: r.minutes, row: r.uid, cancelled: false, ...more });
const params = (start, end, before, from, after, more = {}) => { const t = timesToParams(setTimesFrom([{ from: null, weekdays: L(before) }], from, L(after))); return { start, end, exam: null, weekdays: t.weekdays, before: t.before, breaks: [], ...more }; };

/* ---------- Beispiel aus Wunsch 4 ---------- */
const EIGHT = ["2027-01-04", "2027-01-05", "2027-01-11", "2027-01-12", "2027-01-18", "2027-01-19", "2027-01-25", "2027-01-26"].map((d, i) => row(i + 1, d));
test("Wunsch 4: Mo und Di, ab Mi, 13.01.2027 Do statt Mo – die Stunden 5 bis 8 bekommen Do 14., Di 19., Do 21. und Di 26.01.", () => {
  const p = params("2027-01-04", "2027-01-27", "Mo 08:00, Di 08:00", "2027-01-13", follow("Mo 08:00, Di 08:00", "Mo 08:00>Do 08:00, Di 08:00"));
  const r = planTimesChange({ params: p, rows: EIGHT, lessons: EIGHT.map((x) => lesson(x)), from: "2027-01-13", now: at("2026-12-29") });
  assert.equal(short(r.rows), "04.01. 08:00 · 05.01. 08:00 · 11.01. 08:00 · 12.01. 08:00 · 14.01. 08:00 · 19.01. 08:00 · 21.01. 08:00 · 26.01. 08:00");
  assert.deepEqual(r.rows.map(({ date, time, minutes, ...x }) => x), EIGHT.map(({ date, time, minutes, ...x }) => x), "Nummer, Kennung und Inhalt bleiben");
  assert.deepEqual(r.moves.map((m) => [m.n, m.from.date, m.to.date, m.lessonId]), [[5, "2027-01-18", "2027-01-14", "l00000005"], [7, "2027-01-25", "2027-01-21", "l00000007"]]);
  assert.equal(r.moved, 2);
  assert.deepEqual([r.undated, r.lengthChanges, r.start], [[], [], "2027-01-13"]);
});

/* ---------- Zuordnung (DM 6, je Punkt ein Test) ---------- */
test("Zuordnung: genaue Treffer zuerst, dann genügt der Tag, wenn eine Uhrzeit fehlt oder nur einer übrig ist", () => {
  const m = (a, b) => [...matchTerms(L(a), L(b))].map(([i, j]) => i + "-" + j).sort().join(" ");
  assert.equal(m("Mo 08:00, Mo 10:00", "Mo 10:00, Mo 08:00"), "0-1 1-0");
  assert.equal(m("Mo 08:00", "Mo 09:30"), "0-0", "an dem Tag ist auf beiden Seiten nur einer übrig");
  assert.equal(m("Mo 08:00, Mo 10:00", "Mo 09:30"), "", "zwei gegen einen: keine Zuordnung");
  assert.equal(m("Mo 08:00, Mo 10:00", "Mo 10:00, Mo 13:00"), "0-1 1-0", "nach dem genauen Treffer ist nur noch einer übrig");
  assert.equal(m("Mo, Mo 10:00", "Mo 08:00, Mo 10:00"), "0-0 1-1", "ohne Uhrzeit genügt der Tag");
  assert.equal(m("Mo 08:00 A, Mo 08:00 B", "Mo 08:00 B"), "1-0", "die A-/B-Angabe gehört zum genauen Treffer");
  assert.equal(m("Mo 08:00 90", "Mo 08:00 45, Mo 08:00 90"), "0-1", "bei zwei gleichen Terminen der mit derselben Länge");
  assert.equal(m("Mo 08:00", "Di 08:00"), "", "nie über Tage hinweg");
});
test("Zuordnung: Die Einheit folgt Termin für Termin – bleibt, wird zu, entfällt", () => {
  assert.equal(follow("Mo 08:00, Di 08:00", "Mo 08:00>Do 08:00, Di 08:00"), "Di 08:00, Do 08:00");
  assert.equal(follow("Mo 08:00, Di 08:00", "Mo 08:00>, Di 08:00"), "Di 08:00");
  assert.equal(follow("Di 08:00 90", "Mo 08:00>Do 08:00, Di 08:00"), "Di 08:00 90", "ein Termin, der bleibt, behält die eigene Länge der Einheit");
  assert.equal(follow("Mo 09:00", "Mo 08:00>Do 08:00, Di 08:00"), "Do 08:00", "abweichender Beginn: der einzige an diesem Tag");
});
test("Zuordnung: Neue Termine bekommt nur eine Einheit, die alle Termine der Klasse hat", () => {
  assert.equal(follow("Mo 08:00, Di 08:00", "Mo 08:00, Di 08:00, >Fr 08:00"), "Mo 08:00, Di 08:00, Fr 08:00");
  const part = followTimes(L("Di 08:00"), P("Mo 08:00, Di 08:00, >Fr 08:00"));
  assert.equal(show(part.weekdays), "Di 08:00");
  assert.equal(part.part, true, "die Vorschau nennt sie");
});
test("Zuordnung: Hat die Klasse keine Termine, bekommt sie nur eine Einheit, die selbst keine hat", () => {
  assert.equal(follow("", ">Mo 08:00, >Do 08:00"), "Mo 08:00, Do 08:00");
  assert.equal(follow("Fr 10:00", ">Mo 08:00, >Do 08:00"), "Fr 10:00");
});
test("Zuordnung: Einen eigenen Termin, den die Klasse nicht kennt, behält die Einheit", () => {
  const r = followTimes(L("Mo 08:00, Di 08:00, Fr 12:00"), P("Mo 08:00>Do 08:00, Di 08:00"));
  assert.equal(show(r.weekdays), "Di 08:00, Do 08:00, Fr 12:00");
  assert.equal(show(r.own), "Fr 12:00");
  assert.equal(r.part, false);
});
test("Zuordnung: Kein Termin steht doppelt da – ein neuer ersetzt den eigenen in den gemeinsamen Wochen", () => {
  assert.equal(follow("Mo 08:00, Di 08:00, Do 08:00 90", "Mo 08:00>Do 08:00, Di 08:00"), "Di 08:00, Do 08:00", "eigener Termin zur selben Zeit: ersetzt");
  assert.equal(follow("Mo 08:00, Di 08:00, Do 08:00 90", "Mo 08:00>Do 08:00 A, Di 08:00"), "Di 08:00, Do 08:00 A, Do 08:00 B 90", "nur in der A-Woche: In der B-Woche bleibt der eigene");
  assert.equal(follow("Di 08:00, Do 08:00 90", "Mo 08:00>Do 08:00, Di 08:00"), "Di 08:00, Do 08:00", "auch bei einer Einheit, die ihn sonst nicht bekäme");
  assert.equal(follow("Di 08:00, Do 08:00 A 90", "Mo 08:00>Do 08:00, Di 08:00"), "Di 08:00, Do 08:00 A", "… für sie gilt er dann nur in den gemeinsamen Wochen");
  assert.equal(follow("Mo 08:00, Di 08:00, Do 08:00 B", "Mo 08:00>Do 08:00 A, Di 08:00"), "Di 08:00, Do 08:00 A, Do 08:00 B", "keine gemeinsame Woche: beide bleiben");
  assert.equal(follow("Mo 08:00, Di 08:00, Do", "Mo 08:00>Do 08:00, Di 08:00"), "Di 08:00, Do 08:00", "eigener ohne Uhrzeit: der Tag genügt");
  assert.equal(follow("Mo 08:00, Di 08:00, Do 10:00", "Mo 08:00>Do 08:00, Di 08:00"), "Di 08:00, Do 08:00, Do 10:00", "andere Uhrzeit: beide");
  assert.equal(followTimes(L("Mo 08:00, Di 08:00, Do 08:00 90"), P("Mo 08:00>Do 08:00, Di 08:00")).own.length, 0, "ein ersetzter Termin ist kein eigener mehr");
});
test("Zuordnung: Ein Termin der Einheit ohne Uhrzeit, den die Klasse behält, wird von einem neuen am selben Tag nicht verdrängt", () => {
  assert.equal(follow("Mo", "Mo 08:00, >Mo 11:00"), "Mo, Mo 11:00", "er meint den Termin der Klasse um 8 Uhr");
  assert.equal(follow("Mo", "Mo, >Mo 11:00"), "Mo, Mo 11:00", "auch, wenn dort ebenfalls keine Uhrzeit steht");
  assert.equal(follow("Mo", "Mo 08:00, Di 08:00>Mo 11:00"), "Mo", "eine Einheit mit nur einem Teil der Termine bekommt den geänderten nicht dafür");
  assert.equal(follow("Mo, Di 08:00", "Mo 08:00 A, Di 08:00>Mo 08:00 B"), "Mo A, Mo 08:00 B", "zur selben Zeit wie der Termin der Klasse: ersetzt in den gemeinsamen Wochen");
});
test("Zuordnung: Die Klasse tauscht zwei Termine, die Einheit hat nur einen davon", () => {
  assert.equal(follow("Di 10:00 90", "Mo 08:00 45>Di 10:00 90, Di 10:00 90>Mo 08:00 45"), "Mo 08:00 45", "ihr Termin wandert; der andere kommt nicht dazu, obwohl er auf dieselbe Zeit fällt");
  assert.equal(follow("Mo 08:00 45, Di 10:00 90", "Mo 08:00 45>Di 10:00 90, Di 10:00 90>Mo 08:00 45"), "Mo 08:00 45, Di 10:00 90");
});
test("Vertauschte Termine: nur Paare, die sich über Kreuz ersetzen", () => {
  const x = (s) => pairsCrossed(P(s)).map((p) => show([p.from]) + ">" + show([p.to])).join(", ");
  assert.equal(x("Mo 08:00>Di 10:00, Di 10:00>Mo 08:00"), "Mo 08:00>Di 10:00, Di 10:00>Mo 08:00");
  assert.equal(x("Mo 08:00>Di 10:00, Di 10:00>Mi 09:00, Mi 09:00>Mo 08:00, Fr 08:00"), "Mo 08:00>Di 10:00, Di 10:00>Mi 09:00, Mi 09:00>Mo 08:00", "auch reihum");
  assert.equal(x("Mo 08:00>Di 10:00, Di 10:00>Mo 08:00, >Mi 09:00"), "Mo 08:00>Di 10:00, Di 10:00>Mo 08:00", "auch neben anderem");
  for (const s of ["Mo 08:00>Di 10:00, Di 10:00>Mi 09:00", "Mo 08:00>Di 10:00, Di 10:00>", "Mo 08:00, Di 10:00", "Mo 08:00>, Di 10:00, >Mo 08:00", "Mo 08:00, Mo 08:00>Di 10:00", "Mo 08:00 A>Mo 08:00 B, Mo 08:00 45>Mo 08:00 50"]) assert.equal(x(s), "", s);
  assert.equal(x("Mo 08:00 A>Mo 08:00 B, Mo 08:00 B>Mo 08:00 A"), "Mo 08:00 A>Mo 08:00 B, Mo 08:00 B>Mo 08:00 A", "A- und B-Woche sind verschiedene Termine");
});
test("Zuordnung: Ist die Klasse herausgenommen, hat die Einheit keine Termine mehr, auch keine eigenen", () => {
  assert.equal(follow("Mo 08:00, Fr 12:00", "Mo 08:00>"), "");
  const course = [{ from: "2026-08-01", weekdays: L("Mo 08:00") }];
  assert.equal(show(followClass({ times: [{ from: null, weekdays: L("Mo 08:00, Fr 12:00") }], course, from: "2027-01-13", weekdays: [] }).weekdays), "");
});
test("Ohne Angabe der Lehrkraft: abgeleitete Paare", () => {
  const d = (a, b) => pairTimes(L(a), L(b)).map((p) => (p.from ? show([p.from]) : "") + ">" + (p.to ? show([p.to]) : "")).join(" | ");
  assert.equal(d("Mo 08:00, Di 08:00", "Di 08:00, Do 08:00"), "Mo 08:00>Do 08:00 | Di 08:00>Di 08:00", "bleibt auf beiden Seiten genau einer übrig, ist es derselbe");
  assert.equal(d("Mo 08:00, Di 08:00", "Mo 09:00 90, Di 08:00 A"), "Mo 08:00>Mo 09:00 90 | Di 08:00>Di 08:00 A", "auch, wenn sich nur Beginn, Länge oder Woche unterscheiden");
  assert.equal(d("Mo 08:00, Di 08:00", "Do 08:00, Fr 08:00"), "Mo 08:00> | Di 08:00> | >Do 08:00 | >Fr 08:00", "sonst entfällt es bzw. ist neu");
  assert.equal(show(pairsNew(pairTimes(L("Mo 08:00"), L("Fr 08:00, Do 08:00")))), "Do 08:00, Fr 08:00");
});

/* ---------- Stände von Klasse und Einheit ---------- */
const C = (...list) => list.map(([from, w]) => ({ from, weekdays: L(w) }));
const F = (o) => show(followClass({ from: "2027-01-13", ...o, weekdays: L(o.weekdays), pairs: o.pairs ? P(o.pairs) : null }).weekdays);
test("Klasse kehrt zurück: verglichen wird ihr letzter Stand mit Terminen und der der Einheit aus derselben Zeit", () => {
  const course = C(["2026-08-01", "Mo 08:00, Di 08:00"], ["2026-11-02", ""]), out = (w) => C([null, w], ["2026-11-02", ""]);
  assert.equal(F({ times: out("Mo 08:00, Di 08:00"), course, weekdays: "Mo 08:00, Do 08:00" }), "Mo 08:00, Do 08:00");
  assert.equal(F({ times: out("Di 08:00"), course, weekdays: "Mo 08:00, Do 08:00" }), "Do 08:00", "nur ihr Termin wandert mit");
  assert.equal(F({ times: out("Mo 08:00, Di 08:00, Fr 12:00"), course, weekdays: "Mo 08:00, Do 08:00" }), "Mo 08:00, Do 08:00, Fr 12:00", "eigene Termine sind wieder da");
  assert.equal(F({ times: out("Di 08:00"), course, weekdays: "Mi 10:00, Do 08:00, Fr 08:00" }), "Mi 10:00, Do 08:00, Fr 08:00", "bliebe ihr keiner, bekommt sie alle");
  assert.equal(F({ times: out("Di 08:00"), course, weekdays: "Mi 10:00, Do 08:00, Fr 08:00", beside: true }), "", "… außer eine andere Einheit der Klasse läuft neben ihr");
  assert.equal(F({ times: C([null, ""]), course, weekdays: "Mo 08:00, Do 08:00" }), "", "hatte sie damals keine Termine, bekommt sie keine");
  assert.equal(F({ times: C([null, ""]), course: C(["2026-08-01", ""]), weekdays: "Mo 08:00" }), "Mo 08:00", "die Klasse hatte nie Termine und die Einheit auch nicht");
});
test("Einheit, die erst später beginnt: Gilt dort schon ein späterer Stand der Klasse, wird an diesem Tag verglichen", () => {
  const course = C(["2026-08-01", "Mo 08:00, Di 08:00"], ["2027-02-01", "Mo 08:00, Mi 08:00"]), times = C([null, "Mo 08:00, Di 08:00"], ["2027-02-01", "Mi 08:00"]);
  // bei der Klasse: Di fällt weg, Do kommt; ab Februar galt Mi statt Di – für diese Einheit nur Mi
  assert.equal(F({ times, course, start: "2027-02-08", weekdays: "Mo 08:00, Do 08:00", pairs: "Mo 08:00, Di 08:00>Do 08:00" }), "Do 08:00");
  assert.equal(F({ times, course, start: "2027-01-18", weekdays: "Mo 08:00, Do 08:00", pairs: "Mo 08:00, Di 08:00>Do 08:00" }), "Mo 08:00, Do 08:00", "beginnt sie vorher, gilt der Stand am Stichtag");
  const gone = C(["2026-08-01", "Mo 08:00, Di 08:00"], ["2027-02-01", ""]);
  assert.equal(F({ times: C([null, "Mo 08:00, Di 08:00"], ["2027-02-01", ""]), course: gone, start: "2027-02-08", weekdays: "Mo 08:00, Do 08:00", pairs: "Mo 08:00, Di 08:00>Do 08:00" }), "Mo 08:00, Do 08:00", "ein leerer späterer Stand zählt nicht");
});
test("Eine Einheit verlängern: Änderungen der Klasse aus der neuen Zeit kommen dazu, soweit sie fehlen", () => {
  const course = C(["2026-08-01", "Mo 08:00, Di 08:00"], ["2027-01-13", "Di 08:00, Do 08:00"], ["2027-03-01", "Do 08:00, Fr 08:00"]), own = C([null, "Mo 08:00, Di 08:00"]);
  const list = (t) => t.map((x) => (x.from || "Anfang") + ": " + show(x.weekdays)).join(" | ");
  assert.equal(list(continueTimes(own, course, "2027-01-10", "2027-02-20")), "Anfang: Mo 08:00, Di 08:00 | 2027-01-13: Di 08:00, Do 08:00");
  assert.equal(list(continueTimes(own, course, "2027-01-10")), "Anfang: Mo 08:00, Di 08:00 | 2027-01-13: Di 08:00, Do 08:00 | 2027-03-01: Do 08:00, Fr 08:00");
  assert.equal(list(continueTimes(own, course, "2027-01-20", "2027-02-20")), "Anfang: Mo 08:00, Di 08:00", "eine Änderung vor dem bisherigen letzten Tag ist schon berücksichtigt");
  assert.equal(list(continueTimes(own, course, null)), "Anfang: Mo 08:00, Di 08:00", "ohne Ende hatte sie schon alle Stände");
});

/* ---------- Verteilen: was fest bleibt ---------- */
const plan = (o) => planTimesChange({ from: "2027-01-13", now: at("2026-12-29"), lessons: o.rows.map((r) => lesson(r)), ...o });
const MODI = (more = {}, end = "2027-01-27", after = "Di 08:00, Do 08:00", from = "2027-01-13") => params("2027-01-04", end, "Mo 08:00, Di 08:00", from, after, more);
test("ab sofort mitten am Schultag: Hat heute schon eine Sitzung begonnen, bleiben alle von heute, und es geht morgen los", () => {
  const rows = [row(1, "2027-01-11"), row(2, "2027-01-12"), row(3, "2027-01-12", "12:00"), row(4, "2027-01-18"), row(5, "2027-01-19")];
  const p = params("2027-01-04", "2027-01-27", "Mo 08:00, Di 08:00, Di 12:00", "2027-01-12", "Di 08:00, Do 08:00");
  const noon = plan({ params: p, rows, from: "2027-01-12", now: at("2027-01-12", "08:10") });
  assert.equal(short(noon.rows), "11.01. 08:00 · 12.01. 08:00 · 12.01. 12:00 · 14.01. 08:00 · 19.01. 08:00");
  assert.equal(noon.start, "2027-01-13");
  // vor Unterrichtsbeginn ist noch nichts fest: Der Termin um 12:00 gibt es nicht mehr, 08:00 steht noch bevor
  const early = plan({ params: p, rows, from: "2027-01-12", now: at("2027-01-12", "06:30") });
  assert.equal(short(early.rows), "11.01. 08:00 · 12.01. 08:00 · 14.01. 08:00 · 19.01. 08:00 · 21.01. 08:00");
  assert.equal(early.start, "2027-01-12");
});
test("ab sofort: Eine Sitzung von heute ohne Uhrzeit gilt als begonnen; ein Termin ohne Uhrzeit ist erst ab morgen frei", () => {
  const rows = [row(1, "2027-01-12", null), row(2, "2027-01-18", null)], p = params("2027-01-04", "2027-01-27", "Mo, Di", "2027-01-12", "Di, Do");
  assert.equal(short(plan({ params: p, rows, from: "2027-01-12", now: at("2027-01-12", "06:30") }).rows), "12.01. · 14.01.");
  assert.equal(short(plan({ params: p, rows: [row(1), row(2)], lessons: [], from: "2027-01-12", now: at("2027-01-12", "06:30") }).rows), "14.01. · 19.01.");
});
test("Eine laufende Live-Präsentation hält ihre Sitzung fest – auch vor dem Beginn und an einem späteren Tag; ihr Termin bleibt belegt", () => {
  const rows = [row(1, "2027-01-12"), row(2, "2027-01-18"), row(3, "2027-01-19"), row(4, "2027-01-25")], live = (n) => rows.map((r) => lesson(r, { live: r.uid === uid(n) }));
  assert.equal(short(plan({ params: MODI({}, "2027-01-27", "Di 08:00, Do 08:00", "2027-01-12"), rows, lessons: live(1), from: "2027-01-12", now: at("2027-01-12", "07:55") }).rows), "12.01. 08:00 · 14.01. 08:00 · 19.01. 08:00 · 21.01. 08:00");
  assert.equal(short(plan({ params: MODI(), rows, lessons: live(3) }).rows), "12.01. 08:00 · 14.01. 08:00 · 19.01. 08:00 · 21.01. 08:00", "Stunde 3 behält den 19., Stunde 4 bekommt den nächsten freien");
});
test("Klausurtag, unterrichtsfreie Tage und Ferien der Einheit werden nie belegt", () => {
  const rows = [18, 19, 25, 26].map((d, i) => row(i + 1, "2027-01-" + d));
  assert.equal(short(plan({ params: MODI({ exam: "2027-01-19" }), rows }).rows), "14.01. 08:00 · 21.01. 08:00 · 26.01. 08:00 · –");
  const cal = { freeDays: [{ from: "2027-01-14", to: "2027-01-14", label: "Pädagogischer Tag", scope: "gym" }], weeks: { gym: [], gs: [] } };
  assert.equal(short(plan({ params: withCalendar(MODI(), cal, "powi"), rows }).rows), "19.01. 08:00 · 21.01. 08:00 · 26.01. 08:00 · –");
  assert.equal(short(plan({ params: MODI({ breaks: [{ from: "2027-01-19", to: "2027-01-20", label: "Fahrt" }] }), rows }).rows), "14.01. 08:00 · 21.01. 08:00 · 26.01. 08:00 · –");
});
test("A-/B-Termine: Der neue Termin gilt nur in seiner Woche", () => {
  const cal = { freeDays: [], weeks: { gym: [{ monday: "2027-01-11", week: "A" }], gs: [] } }, rows = [18, 19, 25, 26].map((d, i) => row(i + 1, "2027-01-" + d));
  assert.equal(short(plan({ params: withCalendar(MODI({}, "2027-02-05", "Di 08:00, Do 08:00 A"), cal, "powi"), rows }).rows), "14.01. 08:00 · 19.01. 08:00 · 26.01. 08:00 · 28.01. 08:00");
});
test("Geänderte Länge und geänderter Beginn: gemeldet; nur ein neuer Tag oder Beginn zählt als neuer Termin", () => {
  const rows = [row(1, "2027-01-18"), row(2, "2027-01-19"), row(3, "2027-01-25")];
  const r = plan({ params: MODI({}, "2027-01-27", "Mo 08:00 80, Di 10:00"), rows });
  assert.equal(short(r.rows), "18.01. 08:00 · 19.01. 10:00 · 25.01. 08:00");
  assert.deepEqual(r.rows.map((x) => x.minutes), [80, 40, 80]);
  assert.deepEqual(r.lengthChanges.map((x) => [x.n, x.from, x.to]), [[1, 40, 80], [3, 40, 80]]);
  assert.equal(r.moves.length, 3);
  assert.equal(r.moved, 1);
});
test("Frühere freie Termine werden genutzt; Stunden ohne Termin rücken der Reihe nach mit; reichen die Termine nicht, bleiben die letzten ohne", () => {
  const rows = [row(1, "2027-01-25"), row(2), row(3, "2027-01-26"), row(4), row(5)];
  const r = plan({ params: MODI(), rows, lessons: [] });
  assert.equal(short(r.rows), "14.01. 08:00 · 19.01. 08:00 · 21.01. 08:00 · 26.01. 08:00 · –");
  assert.deepEqual(r.undatedRows, [{ uid: uid(5), n: 5, title: "Stunde 5" }]);
  assert.deepEqual(r.moves.map((m) => m.n), [1, 2, 3, 4], "Stunde 5 hatte vorher auch keinen: keine Änderung");
  const none = plan({ params: MODI({}, "2027-01-27", ""), rows });
  assert.equal(short(none.rows), "– · – · – · – · –", "herausgenommen: Die kommenden Stunden verlieren nur ihren Termin");
  assert.deepEqual([none.moved, none.moves.length, none.rows[0].time, none.rows[0].minutes], [0, 2, null, 40]);
});
test("Eine vergangene Zeile ohne Sitzung bleibt stehen, ebenso jede vor dem Stichtag", () => {
  const rows = [row(1, "2027-01-05"), row(2, "2027-01-12"), row(3, "2027-01-18")];
  assert.equal(short(plan({ params: MODI(), rows, lessons: [], now: at("2027-01-12", "09:00") }).rows), "05.01. 08:00 · 12.01. 08:00 · 14.01. 08:00");
});
test("Ist der Beginn einer festen Sitzung von Hand geändert, belegt sie trotzdem ihren Termin", () => {
  const rows = [row(1, "2027-01-14", "07:50"), row(2, "2027-01-18")];
  assert.equal(short(plan({ params: MODI(), rows, lessons: [lesson(rows[0], { live: true }), lesson(rows[1])] }).rows), "14.01. 07:50 · 19.01. 08:00");
});
test("Zeilen aus keep bleiben ohne Termin und halten keinen Platz frei", () => {
  const rows = [row(1, "2027-01-18"), row(2), row(3, "2027-01-19")];
  assert.equal(short(plan({ params: MODI(), rows, keep: [uid(2)] }).rows), "14.01. 08:00 · – · 19.01. 08:00");
});
test("Termine ohne Uhrzeit: Es gilt der Beginn, der an diesem Tag schon stand (DM 5.1)", () => {
  const rows = [row(1, "2027-01-18", "09:40"), row(2, "2027-01-19", "11:10")], p = params("2027-01-04", "2027-01-27", "Mo, Di", "2027-01-13", "Di, Do");
  assert.equal(short(plan({ params: p, rows }).rows), "14.01. · 19.01. 11:10");
});
test("Ohne Ende wird nie verteilt: Die Funktion wirft, statt still alle Termine zu nehmen", () => {
  assert.throws(() => plan({ params: MODI({}, null), rows: [row(1, "2027-01-18")] }), /braucht ein Ende/);
});

/* ---------- Beginn und Ende zum Rechnen (DM 6 Nr. 3) ---------- */
const YEAR = { from: "2026-08-01", to: "2027-07-31" }, Q1 = { from: "2026-08-01", to: "2027-01-31" }, Q2 = { from: "2027-02-01", to: "2027-07-31" };
const U = (start, end, ...dates) => ({ params: { start, end }, rows: dates.map((d, i) => row(i + 1, d)) });
const per = (u, others = [], from = "2027-01-13", period = YEAR, half = false) => { const r = unitPeriod(u, others, from, period, half); return r.start + " – " + r.end; };
test("Beginn und Ende stehen fest: sie zählen; eine Stunde hinter dem Ende verschiebt es – außer davor beginnt eine andere Einheit", () => {
  assert.equal(per(U("2027-01-04", "2027-02-05")), "2027-01-04 – 2027-02-05");
  assert.equal(per(U("2027-01-04", "2027-02-05", "2027-01-05", "2027-02-12")), "2027-01-04 – 2027-02-12");
  assert.equal(per(U("2027-01-04", "2027-02-05", "2027-02-12"), [U("2027-02-08", null)]), "2027-01-04 – 2027-02-05");
  assert.equal(per(U("2027-01-04", "2027-02-05", "2027-02-12"), [U("2027-02-12", null)]), "2027-01-04 – 2027-02-05", "auch, wenn sie an diesem Tag beginnt");
  assert.equal(per(U("2027-01-04", "2027-02-05", "2027-02-12"), [U("2027-02-15", null)]), "2027-01-04 – 2027-02-12");
});
test("Ohne Beginn zählt die erste Stunde mit Datum, sonst der Stichtag – in der Q-Phase frühestens der erste Tag des Halbjahres", () => {
  assert.equal(per(U(null, "2027-03-05", "2027-01-19", "2027-01-12")), "2027-01-12 – 2027-03-05");
  assert.equal(per(U(null, "2027-03-05")), "2027-01-13 – 2027-03-05");
  assert.equal(per(U(null, "2027-03-05"), [], "2027-01-13", Q2, true), "2027-02-01 – 2027-03-05");
  assert.equal(per(U(null, null), [], "2027-03-03", Q2, true), "2027-03-03 – 2027-07-31");
});
test("Ohne Ende zählt der frühere von Schuljahresende (Q-Phase: Halbjahresende) und dem Tag vor der nächsten Einheit", () => {
  assert.equal(per(U("2027-01-04", null)), "2027-01-04 – 2027-07-31");
  assert.equal(per(U("2027-01-04", null), [], "2027-01-13", Q1, true), "2027-01-04 – 2027-01-31");
  assert.equal(per(U("2027-01-04", null, "2027-01-26"), [U("2027-02-08", "2027-03-01"), U("2026-11-02", "2027-01-31")]), "2027-01-04 – 2027-02-07", "eine Einheit davor zählt nicht");
  assert.equal(per(U("2027-01-04", null, "2027-01-26"), [U("2027-01-18", "2027-03-01")]), "2027-01-04 – 2027-07-31", "eine zweite daneben, die vor ihrer letzten Stunde begann, auch nicht");
  assert.equal(per(U("2027-01-04", null), [{ params: { start: null, end: null }, rows: [row(1, "2027-02-08"), row(2)] }, { params: {}, rows: [row(1)] }]), "2027-01-04 – 2027-02-07", "ohne Beginn zählt für die andere ihre erste Stunde mit Datum, ohne eine gar nichts");
  assert.equal(per(U("2027-03-01", "2027-02-01")), "2027-03-01 – 2027-07-31", "ein Ende vor dem Beginn ist keines");
});
test("Beendete Einheit ohne Ende mit einer vergessenen Zeile: Sie nimmt der nächsten Einheit keine Termine weg", () => {
  const old = U("2026-11-02", null, "2026-11-03", "2026-11-10"), next = U("2027-01-04", "2027-02-26");
  old.rows.push(row(9));
  const { start, end } = unitPeriod(old, [next], "2027-01-13", YEAR);
  assert.equal(start + " – " + end, "2026-11-02 – 2027-01-03");
  assert.equal(short(plan({ params: { ...MODI(), start, end }, rows: old.rows, lessons: [] }).rows), "03.11. 08:00 · 10.11. 08:00 · –");
});

/* ---------- Ende verlängern ---------- */
test("Ende verlängern: so weit wie nötig, höchstens bis zur Grenze", () => {
  const p = MODI(), o = { from: "2027-01-13", now: at("2026-12-29") };
  assert.equal(longerEnd(p, 1, "2027-07-31", o), "2027-01-28");
  assert.equal(longerEnd(p, 3, "2027-07-31", o), "2027-02-04");
  assert.equal(longerEnd(p, 3, "2027-02-02", o), "2027-02-02", "reicht es nicht für alle, bis zum letzten möglichen Termin");
  assert.equal(longerEnd(p, 1, "2027-01-27", o), null, "davor beginnt schon die nächste Einheit");
  assert.equal(longerEnd(p, 0, "2027-07-31", o), null);
});

/* ---------- A-/B-Woche tauschen (DM 4.2) ---------- */
test("A-/B-Woche tauschen: vor, auf und nach dem Montag der ersten Zeile; zweimal dasselbe ändert nichts", () => {
  const rows = [{ monday: "2026-08-31", week: "A" }], letters = (w, ...days) => days.map((d) => weekLetter(d, w)).join("");
  assert.equal(letters(rows, "2027-01-04", "2027-01-11", "2027-01-18"), "ABA");
  const after = setWeekFrom(rows, "2027-01-11", "A");
  assert.equal(letters(after, "2027-01-04", "2027-01-11", "2027-01-18"), "AAB");
  const on = setWeekFrom(rows, "2026-08-31", "B");
  assert.deepEqual(on, [{ monday: "2026-08-24", week: "B" }, { monday: "2026-08-31", week: "B" }]);
  assert.equal(letters(on, "2026-08-24", "2026-08-31", "2026-09-07"), "BBA", "die Woche davor bleibt, wie sie war");
  const early = setWeekFrom(rows, "2026-08-17", "B");
  assert.equal(letters(rows, "2026-08-10", "2026-08-17", "2026-08-24"), "BAB");
  assert.equal(letters(early, "2026-08-10", "2026-08-17", "2026-08-24", "2026-08-31"), "BBAB");
  for (const [m, w] of [["2027-01-11", "A"], ["2026-08-31", "B"], ["2026-08-17", "B"]]) { const once = setWeekFrom(rows, m, w); assert.deepEqual(setWeekFrom(once, m, w), once); }
  assert.deepEqual(setWeekFrom([...rows, { monday: "2027-02-01", week: "B" }], "2027-01-13", "A"), [rows[0], { monday: "2027-01-11", week: "A" }], "ein späterer Tausch fällt weg; der Tag zählt als seine Woche");
  assert.deepEqual(setWeekFrom([], "2027-01-11", "A"), [{ monday: "2027-01-11", week: "A" }]);
});

/* ---------- Grenzen und Nachbarn einer Einheit ---------- */
test("endLimit: höchstens bis vor die nächste Einheit der Klasse, sonst bis zum Ende des Schuljahres bzw. Halbjahres", () => {
  const year = { from: "2026-08-01", to: "2027-07-31" }, half = { from: "2026-08-01", to: "2027-01-31" }, u = { params: { start: "2027-01-04", end: "2027-01-15" }, rows: [] }, o = (start, end = null, rows = []) => ({ params: { start, end }, rows });
  assert.equal(endLimit(u, [], "2027-01-13", year), "2027-07-31");
  assert.equal(endLimit(u, [], "2027-01-13", half, true), "2027-01-31");
  assert.equal(endLimit(u, [o("2027-03-01"), o("2027-02-08"), o("2026-11-01")], "2027-01-13", year), "2027-02-07", "die nächste nach ihrem Beginn, frühere zählen nicht");
  assert.equal(endLimit(u, [o(null, null, [row(1, "2027-02-02")]), o(null)], "2027-01-13", year), "2027-02-01", "ohne Beginn zählt ihre erste Stunde; ohne beides gar nicht");
  assert.equal(endLimit(u, [o("2027-02-08")], "2027-01-13", half, true), "2027-01-31", "das Halbjahr endet früher");
});
test("besideOn: läuft an diesem Tag eine andere Einheit der Klasse? Eine ohne Beginn und ohne Stunde mit Datum zählt nicht", () => {
  const periodOf = () => ({ period: { from: "2026-08-01", to: "2027-07-31" }, half: false }), on = (list, day, self = {}) => besideOn(self, list, periodOf)(day), o = (start, end = null, rows = []) => ({ params: { start, end }, rows });
  const list = [o("2027-01-04", "2027-01-15"), o("2027-02-01")];
  assert.deepEqual(["2027-01-03", "2027-01-04", "2027-01-15", "2027-01-16", "2027-02-01", "2027-07-31"].map((d) => on(list, d)), [false, true, true, false, true, true]);
  assert.equal(on([o(null)], "2027-01-10"), false);
  assert.equal(on([o(null, null, [row(1, "2027-01-08")])], "2027-01-10"), true);
  assert.equal(on([], "2027-01-10"), false);
  // eine Vorgängerin ohne Ende läuft nur bis vor den Beginn der Einheit, um die es geht – außer, sie hat danach noch Stunden
  const self = o("2027-01-04", "2027-01-31");
  assert.equal(on([o("2026-09-01", null, [row(1, "2026-09-08")])], "2027-01-13", self), false);
  assert.equal(on([o("2026-09-01", null, [row(1, "2026-09-08"), row(2, "2027-01-20")])], "2027-01-13", self), true);
});
test("sameStates und joinTimes: dieselben Stände; Änderungen der Klasse nach dem Ende hängen sich an", () => {
  const a = [{ from: null, weekdays: L("Mo 08:00, Di 08:00") }], b = [{ from: null, weekdays: L("Di 08:00, Mo 08:00") }];
  assert.deepEqual([sameStates(a, b), sameStates(a, [...a, { from: "2027-01-13", weekdays: [] }]), sameStates(a, [{ from: "2027-01-13", weekdays: a[0].weekdays }]), sameStates(a, [{ from: null, weekdays: L("Mo 08:00") }])], [true, false, false, false]);
  assert.deepEqual(joinTimes(a, null), a);
  assert.deepEqual(joinTimes(a, [{ from: "2027-02-01", weekdays: L("Do 08:00") }]).map((x) => x.from + ": " + show(x.weekdays)), ["null: Mo 08:00, Di 08:00", "2027-02-01: Do 08:00"]);
  const p = { ...params("2027-01-04", "2027-01-26", "Mo 08:00, Di 08:00", "2027-01-04", "Mo 08:00, Di 08:00"), before: [] };
  assert.deepEqual([slotsAfterEnd(p, 3, at("2027-01-05")), slotsAfterEnd(p, 3, at("2027-01-05"), [{ from: "2027-02-02", weekdays: L("Do 08:00") }])].map((l) => l.map((s) => s.date.slice(5))), [["02-01", "02-02", "02-08"], ["02-01", "02-04", "02-11"]]);
});

/* ---------- Hinweis „Einheit überarbeiten“ (DATENMODELL 9): eine Funktion für alle Stellen ---------- */
test("reviseTexts: drei Arten, jede mit ihrem Satz; für Ausfälle und unterrichtsfreie Tage genau die bisherigen", () => {
  const sick = { id: "a", date: "2027-01-11", time: "08:00" }, free = { id: "b", kind: "free", label: "Studientag", from: "2027-01-12", to: "2027-01-13" }, plan = (o = {}) => ({ id: "c", kind: "plan", date: "2027-01-13", moved: 2, lengths: [], ...o });
  assert.deepEqual(reviseTexts({ items: [sick], undated: [{ n: 4, title: "Vier" }], end: "2027-01-31" }), ["Ausgefallen: Mo, 11.01.2027. Unterricks hat diese und alle folgenden Stunden um je einen Termin verschoben.", "Ohne Termin: „Vier“ (Ende der Einheit: So, 31.01.2027)."]);
  assert.deepEqual(reviseTexts({ items: [sick, { ...sick, date: "2027-01-18" }] })[0], "Ausgefallen: Mo, 11.01.2027 und Mo, 18.01.2027. Unterricks hat jeweils die ausgefallene und alle folgenden Stunden um je einen Termin verschoben.");
  assert.deepEqual(reviseTexts({ items: [free] }), ["Unterrichtsfrei: Studientag (Di, 12.01.2027 – Mi, 13.01.2027). Unterricks hat die betroffenen und alle folgenden Stunden auf die nächsten freien Termine verschoben."]);
  assert.deepEqual(reviseTexts({ items: [plan()] }), ["Neuer Stundenplan ab Mi, 13.01.2027: 2 Stunden haben einen neuen Termin.", "Bitte überarbeiten Sie die Einheit."]);
  assert.deepEqual(reviseTexts({ items: [plan({ moved: 1, lengths: [{ n: 5, from: 45, to: 90 }] })], undated: [{ n: 9, title: "" }] }), ["Neuer Stundenplan ab Mi, 13.01.2027: 1 Stunde hat einen neuen Termin.", "1 Stunde ist ohne Termin: Stunde 9 „Stunde ohne Titel“.",
    "Achtung: Stunde 5 dauert am neuen Termin 90 statt 45 Minuten.", "Bitte überarbeiten Sie die Einheit."]);
  assert.equal(reviseTexts({ items: [plan({ moved: 0, pending: true })] })[0], "Neuer Stundenplan ab Mi, 13.01.2027: Die Sitzungen sind noch nicht auf die neuen Termine verteilt.");
  assert.equal(reviseTexts({ items: [plan({ moved: 0 })] })[0], "Neuer Stundenplan ab Mi, 13.01.2027.");
  assert.deepEqual([[sick], [free], [plan()], [plan(), sick, free]].map(reviseCause), ["der Ausfälle", "unterrichtsfreier Tage", "des neuen Stundenplans", "der Ausfälle, unterrichtsfreier Tage und des neuen Stundenplans"]);
  // Erledigtes zählt nirgends mit
  const rv = { open: true, items: [{ ...sick, done: true }, { ...plan({ pending: true }), done: true }, free] };
  assert.deepEqual([reviseItems(rv).map((x) => x.id), reviseItems(rv, "ausfall"), revisePending(rv), revisePending({ items: [plan({ pending: true })] }), reviseItems(null), undatedOf([{ stundenfrage: "A", date: "2027-01-01" }, { stundenfrage: "B", date: null }])], [["b"], [], false, true, [], [{ n: 2, title: "B" }]]);
});
