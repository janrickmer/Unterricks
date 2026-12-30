// coursecard.js – Stundenplan einer Klasse bzw. eines Kurses eingeben (timetable: Formular „Neue Klasse / neuer Kurs“, Kurseinstellungen und Rahmendaten einer Einheit, beide Schulen; seine
// Bausteine termFields und weekAsk nutzt auch die Seite „Stundenplan ändern“, stundenplan.js) und die Karte „Kurseinstellungen“: wann der Kurs stattfindet und wie viele Schüler:innen
// dazugehören. Neue Unterrichtseinheiten übernehmen den Stundenplan (in der Einheit änderbar); Claude kennt die Schülerzahl.
import { h, clear, nn, toast, errToast, busy, icon, stateLine, fmtTime, fmtDate, confirmDialog } from "./ui.js";
import { tapi } from "./teacher.js";
import { berlinToday, fmtDay, mondayOf, schoolYearInfo } from "./shared.js";
import { WEEKDAYS, WEEK_TEXT, CLASS_SIZE_MAX, TIMES_MAX, normalizeCourseSettings, usesWeeks, weekLetter, schoolWeeks, timesShort, timesAt } from "./planning.js";

/* ---------- Stundenplan eingeben (Umbau 3.H2, docs/umbau/DATENMODELL.md 4.1 und 4.2) ----------
 * Termine pro Woche mit Wochentag, Beginn und Dauer, auf Wunsch nur in A- oder B-Wochen.
 *  • Ein neuer oder geänderter Termin braucht einen Beginn. Am Gymnasium gibt es noch ältere ohne; sie lassen sich unverändert weiter speichern.
 *  • Weiß Unterricks für diese Schule noch nicht, welche Woche eine A-Woche ist, fragt der Baustein danach: Die Antwort geht mit dem Stundenplan in derselben Anfrage mit (schoolWeek) und
 *    gilt für alle Klassen der Schule. Steht sie fest, sagt er nur, was diese Woche ist.
 * o = {weekdays, school: „gym“|„gs“, weeks: Zeilen aus school_weeks dieser Schule, freeDays: unterrichtsfreie Tage, unsaved: weekdays sind noch nirgends gespeichert (Formular
 * „Neue Klasse / neuer Kurs“: jeder Termin ist neu), asks: false = nach der A-Woche fragt die Seite selbst (slot: ihr Platz dafür), onChange: läuft nach jeder Eingabe}. → {el, slot, list() →
 * Termine, wie sie gerade dastehen, ab() → gibt es A- und B-Wochen?, read() → {weekdays, schoolWeek?} zum Speichern – oder es wirft eine Meldung für die Lehrkraft, und der Fokus liegt im
 * Feld –, set(weekdays, weeks?) → neuer gespeicherter Stand, learn(weeks) → nur die A-/B-Wochen sind neu, die Eingaben bleiben} */
export const plainTerm = (w) => ({ day: w.day, minutes: w.minutes, time: w.time || null, ...(w.week ? { week: w.week } : {}) });
const plain = plainTerm;
const sameRow = (a, b) => !!b && a.day === b.day && a.minutes === b.minutes && a.time === b.time && a.week === b.week;
const halt = (msg, field) => { if (field) field.focus(); throw new Error(msg); };   // Meldung für die Lehrkraft, der Fokus liegt im Feld
/* Zwei Termine einer Klasse zur selben Zeit gehen nur, wenn einer „nur A-Woche“ und der andere „nur B-Woche“ ist. twice(Liste, isNew) → {w: der spätere, x: der frühere} oder null; stehen beide
   schon so da, bleiben sie (isNew(Termin): neu oder geändert) */
export function twice(list, isNew) {
  for (const [i, w] of list.entries()) { const x = w.time && list.slice(0, i).find((y) => y.day === w.day && y.time === w.time && !(y.week && w.week && y.week !== w.week) && (isNew(y) || isNew(w))); if (x) return { w, x }; }
  return null;
}
export const twiceText = (w) => "Am " + WEEKDAYS.find((d) => d.d === w.day).n + " um " + w.time + " Uhr gibt es schon einen Termin. Zwei zur selben Zeit gehen nur, wenn einer „nur A-Woche“ und der andere „nur B-Woche“ ist.";
let count = 0;
/* Felder eines Termins (Wochentag, Beginn, Dauer, bei ab die Woche); set(Feld, Wert) nach jeder Eingabe, name = „des Termins 2“ (für die Beschriftungen), remove = Knopf am Ende */
export function termFields(w, { name, ab, gs, set, remove = null }) {
  const part = (...kids) => h("span", { class: "tt-part" }, kids);   // was zusammengehört, bricht nicht um
  return nn(h("select", { class: "cs-day", "aria-label": "Wochentag " + name, onchange: (e) => set("day", Number(e.target.value)) },
    WEEKDAYS.map((d) => h("option", { value: d.d, selected: d.d === w.day ? true : null }, d.n))),
  part(h("input", { type: "time", step: "300", class: "cs-time", value: w.time || "", required: gs ? true : null, "aria-label": "Beginn " + name + " (Uhrzeit)", oninput: (e) => set("time", e.target.value || null) }),
    h("span", { class: "small", text: "Uhr," })),
  part(h("input", { type: "number", min: "20", max: "240", step: "5", class: "cs-min", value: w.minutes, "aria-label": "Dauer " + name + " in Minuten", oninput: (e) => set("minutes", Number(e.target.value)) }),
    h("span", { class: "small", text: "Minuten" }), ab ? null : remove),
  ab ? part(h("select", { class: "cs-week", "aria-label": "Woche " + name, onchange: (e) => set("week", e.target.value || undefined) },
    [["", "jede Woche"], ["A", WEEK_TEXT.A], ["B", WEEK_TEXT.B]].map(([v, t]) => h("option", { value: v, selected: v === (w.week || "") ? true : null }, t))), remove) : null);
}
/* „Welche Woche ist eine A-Woche?“ für eine Schule: show(ab) zeigt die Frage – oder, wenn es feststeht, was diese Woche ist; answer(nötig) → {monday, week}, null (steht fest oder ist noch nicht
   gefragt) oder eine Meldung; learn(Zeilen aus school_weeks) */
export function weekAsk({ school, weeks = [], freeDays = [], onChange = () => {} }) {
  const id = "wk" + (++count), gs = school === "gs", today = berlinToday(), mondays = schoolWeeks(freeDays, school, today), el = h("div", { class: "tt-ask" });
  let known = weeks, monday = mondays[0], letter = null;
  const show = (ab) => {
    clear(el);
    if (!ab) return;
    const now = weekLetter(today, known), whose = gs ? "alle Kurse der Grundschule" : "alle Klassen und Kurse am Gymnasium";
    if (now) { el.append(h("p", { class: "small" }, "Diese Woche (ab Montag, " + fmtDate(mondayOf(today)) + ") ist eine ", h("strong", { class: "nowrap", text: now + "-Woche" }), ". Das gilt für " + whose + ".")); return; }
    el.append(h("fieldset", null, h("legend", { text: "Welche Woche ist eine A-Woche?" }),
      h("div", { class: "row tt-week" }, h("label", { for: id + "-mon" }, "Die Woche ab Montag,"),
        h("select", { id: id + "-mon", class: "tt-mon", onchange: (e) => { monday = e.target.value; onChange(); } }, mondays.map((m) => h("option", { value: m, selected: m === monday ? true : null }, fmtDate(m)))),
        h("span", { text: "ist eine" }),
        ["A", "B"].map((x) => h("label", { class: "chk" }, h("input", { type: "radio", name: id + "-ab", value: x, checked: letter === x ? true : null, onchange: () => { letter = x; onChange(); } }), x + "-Woche"))),
      h("p", { class: "hint", text: "Danach wechseln sich A- und B-Wochen ab, auch über Ferien hinweg. Ihre Antwort gilt für " + whose + "." })));
  };
  const answer = (need) => {
    if (known.length) return null;
    if (!letter && need) halt("Bitte angeben, ob die Woche ab Montag, " + fmtDate(monday) + ", eine A-Woche oder eine B-Woche ist.", el.querySelector('input[type="radio"]'));
    return letter ? { monday, week: letter } : null;
  };
  return { el, show, answer, learn: (w) => { known = w; if (el.firstChild) show(true); } };   // steht die Frage gerade da, weicht sie der Antwort
}
/* „A- und B-Wochen ausschalten?“ – solange Termine nur in A- oder B-Wochen stattfinden, fragt das Kästchen nach */
export const askWeeksOff = () => confirmDialog("A- und B-Wochen ausschalten?", "Alle Termine finden dann jede Woche statt.", "Ausschalten");
export function timetable({ weekdays = [], school = "gym", weeks = [], freeDays = [], unsaved = false, asks = true, onChange = () => {} }) {
  const gs = school === "gs", ask = asks ? weekAsk({ school, weeks, freeDays, onChange }) : null;
  let list = [], ab = false;
  const rows = h("div", { class: "stack cs-rows" }), slot = ask ? ask.el : h("div", { class: "tt-slot" });
  const box = h("input", { type: "checkbox", class: "tt-ab", onchange: async () => {
    if (!box.checked && usesWeeks(list)) {   // bleibt an, bis die Lehrkraft zugestimmt hat
      box.checked = true;
      if (!(await askWeeksOff())) return;
      box.checked = false;
    }
    ab = box.checked;
    if (!ab) list = list.map(({ week, ...w }) => w);
    paint(); onChange();
  } });
  const row = (w, i) => {
    const n = i + 1, remove = h("button", { class: "btn small ghost iconbtn", type: "button", "aria-label": "Termin " + n + " entfernen", onclick: () => { list.splice(i, 1); paintRows(); rows.querySelector("button.cs-add").focus(); onChange(); } }, icon("x"));
    return h("div", { class: "row cs-row" }, termFields(w, { name: "des Termins " + n, ab, gs, remove, set: (k, v) => { w[k] = v; onChange(); } }));
  };
  const paintRows = () => clear(rows).append(...nn(list.length ? list.map(row) : h("p", { class: "small muted", text: "Noch kein Termin eingetragen." }),
    h("button", { class: "btn small cs-add", type: "button", disabled: list.length >= TIMES_MAX, onclick: () => {
      const last = list[list.length - 1];
      list.push({ day: last ? (last.day % 5) + 1 : 1, minutes: last ? last.minutes : 45, time: null });
      paintRows(); onChange();
      const days = rows.querySelectorAll("select.cs-day");
      days[days.length - 1].focus();
    } }, "+ Termin pro Woche")));
  const paint = () => { paintRows(); if (ask) ask.show(ab); };
  const set = (weekdaysNow, weeksNow) => {
    list = (weekdaysNow || []).map((w) => ({ ...plain(w), was: unsaved ? null : plain(w) }));
    if (weeksNow && ask) ask.learn(weeksNow);
    ab = usesWeeks(list); box.checked = ab;
    paint();
  };
  const read = () => {
    const stop = halt, field = (cls, i) => rows.querySelectorAll("." + cls)[i], fresh = (w) => !sameRow(w, w.was);
    list.forEach((w, i) => { if (!Number.isInteger(w.minutes) || w.minutes < 20 || w.minutes > 240) stop("Termin " + (i + 1) + ": Bitte eine Dauer zwischen 20 und 240 Minuten eintragen.", field("cs-min", i)); });
    // Grundschule: jeder Termin mit Beginn (dieselbe Meldung wie vom Server); Gymnasium: jeder neue oder geänderte
    if (gs) { const i = list.findIndex((w) => !w.time); try { normalizeCourseSettings({ weekdays: list }, { requireTime: true }); } catch (e) { stop(e.message, field("cs-time", i)); } }
    list.forEach((w, i) => { if (!w.time && fresh(w)) stop("Termin " + (i + 1) + ": Bitte den Beginn eintragen.", field("cs-time", i)); });
    const two = twice(list, fresh), at = two ? list.indexOf(two.w) : -1;
    if (two) stop("Termin " + (at + 1) + ": " + twiceText(two.w), field("cs-time", at));
    const answer = ab && ask ? ask.answer(usesWeeks(list)) : null;
    return { weekdays: list.map(plain), ...(answer ? { schoolWeek: answer } : {}) };
  };
  set(weekdays);
  return { el: h("div", { class: "stack tt" }, rows, h("label", { class: "chk" }, box, "Es gibt A- und B-Wochen"), slot), slot, list: () => list.map(plain), ab: () => ab, read, set, learn: (w) => { if (ask) ask.learn(w); } };
}

/* Schülerzahl aus dem Feld → Text oder null (leer). Steht dort etwas, das keine Zahl ist („2e“), meldet der Browser das Feld als leer: „?“ lehnt normalizeCourseSettings mit seiner Meldung ab */
export const sizeText = (el) => (el.validity && el.validity.badInput ? "?" : el.value.trim() || null);

/* Stundenplan einer Klasse nur zur Ansicht: was heute gilt und – darunter – was schon geplant ist („ab Mo, 01.02.2027: …“). Vor ihrem Schuljahr zählt statt heute dessen 1. August: Dort beginnt
   ihre erste Zeile (DATENMODELL 4.1). times = [{from, weekdays}] */
export function timesView(times, today = berlinToday()) {
  const day = times.length && times[0].from > today ? times[0].from : today, now = times.length ? timesAt(times, day).weekdays : [], later = times.filter((t) => t.from > day), had = times.some((t) => t.from <= day && t.weekdays.length);
  return { now: timesShort(now, true) || (had ? "zurzeit nicht im Stundenplan" : "noch keine Termine"), later: later.map((t) => "ab " + fmtDay(t.from) + ": " + (timesShort(t.weekdays, true) || "nicht mehr im Stundenplan")) };
}
/* Text mit Terminen („ab Mo, 01.02.2027: Do 08:00–08:40, …“), jeder Termin unteilbar */
export const termSpans = (text) => text.split(/(\S+ \d\d:\d\d–\d\d:\d\d)/).filter(Boolean).map((t) => (/^\S+ \d\d:\d\d–/.test(t) ? h("span", { class: "nowrap", text: t }) : t));
/* Hatte die Klasse je Termine? Dann ändert sie nur noch die Seite „Stundenplan ändern“ – ab einem Datum, mit Vorschau für ihre Einheiten (DATENMODELL 4.1) */
export const hadTimes = (course) => (course.times || []).some((t) => t.weekdays.length > 0);
/* Karte „Kurseinstellungen“ der Klassenseite: course = Eintrag aus GET /api/teacher/courses/<id>, weeks = {gym, gs}, freeDays ebenso von dort; onSaved(Antwort) */
export function courseSettingsCard({ course, weeks, freeDays, onSaved, onChange = () => {} }) {
  const gs = course.school === "gs", when = h("div", { class: "cs-when" }), over = schoolYearInfo(course.schoolYear).to < berlinToday();
  let tt = null;
  const paint = (c) => {
    if (!hadTimes(c)) { tt = timetable({ weekdays: c.weekdays, school: course.school, weeks: weeks[course.school], freeDays, onChange }); clear(when).append(h("fieldset", null, h("legend", { text: "Wann findet der Kurs statt?" }), tt.el)); return; }
    tt = null;
    const v = timesView(c.times);
    clear(when).append(h("p", null, h("strong", { text: "Termine: " }), termSpans(v.now)), ...v.later.map((text) => h("p", { class: "small" }, termSpans(text))),
      // „Stundenplan ändern“ nimmt frühestens heute an: Ein Grundschulkurs aus einem vergangenen Schuljahr käme dort nicht vor (am Gymnasium zeigt die Klassenseite dann pastSettings)
      over ? h("p", { class: "small", text: "Das Schuljahr " + course.schoolYear + " ist vorbei – der Stundenplan lässt sich nicht mehr ändern." }) : h("a", { class: "btn small", href: "#/lk/stundenplan/" + course.id }, "Stundenplan ändern"));
  };
  paint(course);
  const size = h("input", { id: "cs-size", type: "number", min: "1", max: String(CLASS_SIZE_MAX), step: "1", inputmode: "numeric", value: Number.isInteger(course.classSize) ? String(course.classSize) : "", oninput: onChange });
  const state = h("p", { class: "small muted", role: "status" });
  if (course.updatedAt) stateLine(state, "Zuletzt gespeichert: " + fmtTime(course.updatedAt));
  const save = h("button", { class: "btn primary", type: "button" }, "Kurseinstellungen speichern");
  save.addEventListener("click", () => busy(save, async () => {
    let times = {};
    // Ungültiges nicht still weglassen (der Server verwirft solche Termine), sondern sagen, welcher Termin es ist
    if (tt) try { times = tt.read(); } catch (e) { stateLine(state, e.message, "err"); return; }
    try {
      const r = await tapi("PATCH", "/api/teacher/courses/" + course.id, { body: { ...times, classSize: sizeText(size) } });
      weeks = r.weeks; paint(r.course);   // eingetragene Termine ändert ab jetzt nur noch die Seite „Stundenplan ändern“
      size.value = Number.isInteger(r.course.classSize) ? String(r.course.classSize) : "";
      stateLine(state, "Gespeichert: " + fmtTime(r.course.updatedAt), "ok");
      toast("Kurseinstellungen gespeichert.", "ok");
      if (onSaved) onSaved(r);
    } catch (e) { stateLine(state, e.message, "err"); errToast(e); }
  }, "Speichere …"));
  return h("section", { class: "card cs-card", "aria-labelledby": "cs-h" },
    h("h2", { id: "cs-h", text: "Kurseinstellungen" }),
    h("p", { class: "small", text: "Wann der Kurs stattfindet und wie viele Schüler:innen dazugehören. Neue Unterrichtseinheiten übernehmen den Stundenplan (in der Einheit änderbar); Claude kennt die Schülerzahl, z. B. für die Zahl der Ausdrucke." }),
    when,
    h("div", { class: "field" }, h("label", { for: "cs-size", text: gs ? "Zahl der Kinder im Kurs" : "Schülerzahl" }), size),
    h("div", { class: "row between" }, state, save));
}
