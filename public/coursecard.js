// coursecard.js – Stundenplan einer Klasse bzw. eines Kurses eingeben (timetable: Formular „Neue Klasse / neuer Kurs“, Kurseinstellungen und Rahmendaten einer Einheit, beide Schulen)
// und die Karte „Kurseinstellungen“: wann der Kurs stattfindet und wie viele Schüler:innen dazugehören. Neue Unterrichtseinheiten übernehmen den Stundenplan (in der Einheit änderbar);
// Claude kennt die Schülerzahl.
import { h, clear, nn, toast, errToast, busy, icon, stateLine, fmtTime, fmtDate, confirmDialog } from "./ui.js";
import { tapi } from "./teacher.js";
import { berlinToday, mondayOf } from "./shared.js";
import { WEEKDAYS, WEEK_TEXT, CLASS_SIZE_MAX, TIMES_MAX, normalizeCourseSettings, usesWeeks, weekLetter, schoolWeeks } from "./planning.js";

/* ---------- Stundenplan eingeben (Umbau 3.H2, docs/umbau/DATENMODELL.md 4.1 und 4.2) ----------
 * Termine pro Woche mit Wochentag, Beginn und Dauer, auf Wunsch nur in A- oder B-Wochen.
 *  • Ein neuer oder geänderter Termin braucht einen Beginn. Am Gymnasium gibt es noch ältere ohne; sie lassen sich unverändert weiter speichern.
 *  • Weiß Unterricks für diese Schule noch nicht, welche Woche eine A-Woche ist, fragt der Baustein danach: Die Antwort geht mit dem Stundenplan in derselben Anfrage mit (schoolWeek) und
 *    gilt für alle Klassen der Schule. Steht sie fest, sagt er nur, was diese Woche ist.
 * o = {weekdays, school: „gym“|„gs“, weeks: Zeilen aus school_weeks dieser Schule, freeDays: unterrichtsfreie Tage, unsaved: weekdays sind noch nirgends gespeichert (Formular
 * „Neue Klasse / neuer Kurs“: jeder Termin ist neu), onChange: läuft nach jeder Eingabe}. → {el, list() → Termine, wie sie gerade dastehen,
 * read() → {weekdays, schoolWeek?} zum Speichern – oder es wirft eine Meldung für die Lehrkraft, und der Fokus liegt im Feld –, set(weekdays, weeks?) → neuer gespeicherter Stand} */
const plain = (w) => ({ day: w.day, minutes: w.minutes, time: w.time || null, ...(w.week ? { week: w.week } : {}) });
const sameRow = (a, b) => !!b && a.day === b.day && a.minutes === b.minutes && a.time === b.time && a.week === b.week;
let count = 0;
export function timetable({ weekdays = [], school = "gym", weeks = [], freeDays = [], unsaved = false, onChange = () => {} }) {
  const id = "tt" + (++count), gs = school === "gs", today = berlinToday(), mondays = schoolWeeks(freeDays, school, today);
  let list = [], known = weeks, ab = false, monday = mondays[0], letter = null;
  const rows = h("div", { class: "stack cs-rows" }), ask = h("div", { class: "tt-ask" });
  const box = h("input", { type: "checkbox", class: "tt-ab", onchange: async () => {
    if (!box.checked && usesWeeks(list)) {   // bleibt an, bis die Lehrkraft zugestimmt hat
      box.checked = true;
      if (!(await confirmDialog("A- und B-Wochen ausschalten?", "Alle Termine finden dann jede Woche statt.", "Ausschalten"))) return;
      box.checked = false;
    }
    ab = box.checked;
    if (!ab) list = list.map(({ week, ...w }) => w);
    paint(); onChange();
  } });
  const row = (w, i) => {
    const n = i + 1, set = (k, v) => { w[k] = v; onChange(); }, part = (...kids) => h("span", { class: "tt-part" }, kids);   // was zusammengehört, bricht nicht um
    const remove = h("button", { class: "btn small ghost iconbtn", type: "button", "aria-label": "Termin " + n + " entfernen", onclick: () => { list.splice(i, 1); paintRows(); rows.querySelector("button.cs-add").focus(); onChange(); } }, icon("x"));
    return h("div", { class: "row cs-row" },
      h("select", { class: "cs-day", "aria-label": "Wochentag des Termins " + n, onchange: (e) => set("day", Number(e.target.value)) },
        WEEKDAYS.map((d) => h("option", { value: d.d, selected: d.d === w.day ? true : null }, d.n))),
      part(h("input", { type: "time", step: "300", class: "cs-time", value: w.time || "", required: gs ? true : null, "aria-label": "Beginn des Termins " + n + " (Uhrzeit)", oninput: (e) => set("time", e.target.value || null) }),
        h("span", { class: "small", text: "Uhr," })),
      part(h("input", { type: "number", min: "20", max: "240", step: "5", class: "cs-min", value: w.minutes, "aria-label": "Dauer des Termins " + n + " in Minuten", oninput: (e) => set("minutes", Number(e.target.value)) }),
        h("span", { class: "small", text: "Minuten" }), ab ? null : remove),
      ab ? part(h("select", { class: "cs-week", "aria-label": "Woche des Termins " + n, onchange: (e) => set("week", e.target.value || undefined) },
        [["", "jede Woche"], ["A", WEEK_TEXT.A], ["B", WEEK_TEXT.B]].map(([v, t]) => h("option", { value: v, selected: v === (w.week || "") ? true : null }, t))), remove) : null);
  };
  const paintRows = () => clear(rows).append(...nn(list.length ? list.map(row) : h("p", { class: "small muted", text: "Noch kein Termin eingetragen." }),
    h("button", { class: "btn small cs-add", type: "button", disabled: list.length >= TIMES_MAX, onclick: () => {
      const last = list[list.length - 1];
      list.push({ day: last ? (last.day % 5) + 1 : 1, minutes: last ? last.minutes : 45, time: null });
      paintRows(); onChange();
      const days = rows.querySelectorAll("select.cs-day");
      days[days.length - 1].focus();
    } }, "+ Termin pro Woche")));
  const paintAsk = () => {
    clear(ask);
    if (!ab) return;
    const now = weekLetter(today, known), whose = gs ? "alle Kurse der Grundschule" : "alle Klassen und Kurse am Gymnasium";
    if (now) { ask.append(h("p", { class: "small" }, "Diese Woche (ab Montag, " + fmtDate(mondayOf(today)) + ") ist eine ", h("strong", { class: "nowrap", text: now + "-Woche" }), ". Das gilt für " + whose + ".")); return; }
    ask.append(h("fieldset", null, h("legend", { text: "Welche Woche ist eine A-Woche?" }),
      h("div", { class: "row tt-week" }, h("label", { for: id + "-mon" }, "Die Woche ab Montag,"),
        h("select", { id: id + "-mon", class: "tt-mon", onchange: (e) => { monday = e.target.value; onChange(); } }, mondays.map((m) => h("option", { value: m, selected: m === monday ? true : null }, fmtDate(m)))),
        h("span", { text: "ist eine" }),
        ["A", "B"].map((x) => h("label", { class: "chk" }, h("input", { type: "radio", name: id + "-ab", value: x, checked: letter === x ? true : null, onchange: () => { letter = x; onChange(); } }), x + "-Woche"))),
      h("p", { class: "hint", text: "Danach wechseln sich A- und B-Wochen ab, auch über Ferien hinweg. Ihre Antwort gilt für " + whose + "." })));
  };
  const paint = () => { paintRows(); paintAsk(); };
  const set = (weekdaysNow, weeksNow) => {
    list = (weekdaysNow || []).map((w) => ({ ...plain(w), was: unsaved ? null : plain(w) }));
    if (weeksNow) known = weeksNow;
    ab = usesWeeks(list); box.checked = ab;
    paint();
  };
  const read = () => {
    const stop = (msg, field) => { if (field) field.focus(); throw new Error(msg); }, field = (cls, i) => rows.querySelectorAll("." + cls)[i], fresh = (w) => !sameRow(w, w.was);
    list.forEach((w, i) => { if (!Number.isInteger(w.minutes) || w.minutes < 20 || w.minutes > 240) stop("Termin " + (i + 1) + ": Bitte eine Dauer zwischen 20 und 240 Minuten eintragen.", field("cs-min", i)); });
    // Grundschule: jeder Termin mit Beginn (dieselbe Meldung wie vom Server); Gymnasium: jeder neue oder geänderte
    if (gs) { const i = list.findIndex((w) => !w.time); try { normalizeCourseSettings({ weekdays: list }, { requireTime: true }); } catch (e) { stop(e.message, field("cs-time", i)); } }
    list.forEach((w, i) => { if (!w.time && fresh(w)) stop("Termin " + (i + 1) + ": Bitte den Beginn eintragen.", field("cs-time", i)); });
    list.forEach((w, i) => {
      if (w.time && list.some((x, k) => k < i && x.day === w.day && x.time === w.time && !(x.week && w.week && x.week !== w.week) && (fresh(x) || fresh(w)))) {
        stop("Termin " + (i + 1) + ": Am " + WEEKDAYS.find((d) => d.d === w.day).n + " um " + w.time + " Uhr gibt es schon einen Termin. Zwei zur selben Zeit gehen nur, wenn einer „nur A-Woche“ und der andere „nur B-Woche“ ist.", field("cs-time", i));
      }
    });
    const open = ab && !known.length;
    if (open && !letter && usesWeeks(list)) stop("Bitte angeben, ob die Woche ab Montag, " + fmtDate(monday) + ", eine A-Woche oder eine B-Woche ist.", ask.querySelector('input[type="radio"]'));
    return { weekdays: list.map(plain), ...(open && letter ? { schoolWeek: { monday, week: letter } } : {}) };
  };
  set(weekdays);
  return { el: h("div", { class: "stack tt" }, rows, h("label", { class: "chk" }, box, "Es gibt A- und B-Wochen"), ask), list: () => list.map(plain), read, set };
}

/* Schülerzahl aus dem Feld → Text oder null (leer). Steht dort etwas, das keine Zahl ist („2e“), meldet der Browser das Feld als leer: „?“ lehnt normalizeCourseSettings mit seiner Meldung ab */
export const sizeText = (el) => (el.validity && el.validity.badInput ? "?" : el.value.trim() || null);

/* Karte „Kurseinstellungen“ der Klassenseite: course = Eintrag aus GET /api/teacher/courses/<id>, weeks = {gym, gs}, freeDays ebenso von dort; onSaved(Antwort) */
export function courseSettingsCard({ course, weeks, freeDays, onSaved, onChange = () => {} }) {
  const gs = course.school === "gs", tt = timetable({ weekdays: course.weekdays, school: course.school, weeks: weeks[course.school], freeDays, onChange });
  const size = h("input", { id: "cs-size", type: "number", min: "1", max: String(CLASS_SIZE_MAX), step: "1", inputmode: "numeric", value: Number.isInteger(course.classSize) ? String(course.classSize) : "", oninput: onChange });
  const state = h("p", { class: "small muted", role: "status" });
  if (course.updatedAt) stateLine(state, "Zuletzt gespeichert: " + fmtTime(course.updatedAt));
  const save = h("button", { class: "btn primary", type: "button" }, "Kurseinstellungen speichern");
  save.addEventListener("click", () => busy(save, async () => {
    let times;
    // Ungültiges nicht still weglassen (der Server verwirft solche Termine), sondern sagen, welcher Termin es ist
    try { times = tt.read(); } catch (e) { stateLine(state, e.message, "err"); return; }
    try {
      const r = await tapi("PATCH", "/api/teacher/courses/" + course.id, { body: { ...times, classSize: sizeText(size) } });
      tt.set(r.course.weekdays, r.weeks[course.school]);
      size.value = Number.isInteger(r.course.classSize) ? String(r.course.classSize) : "";
      stateLine(state, "Gespeichert: " + fmtTime(r.course.updatedAt), "ok");
      toast("Kurseinstellungen gespeichert.", "ok");
      if (onSaved) onSaved(r);
    } catch (e) { stateLine(state, e.message, "err"); errToast(e); }
  }, "Speichere …"));
  return h("section", { class: "card cs-card", "aria-labelledby": "cs-h" },
    h("h2", { id: "cs-h", text: "Kurseinstellungen" }),
    h("p", { class: "small", text: "Wann der Kurs stattfindet und wie viele Schüler:innen dazugehören. Neue Unterrichtseinheiten übernehmen den Stundenplan (in der Einheit änderbar); Claude kennt die Schülerzahl, z. B. für die Zahl der Ausdrucke." }),
    h("fieldset", { class: "cs-when" }, h("legend", { text: "Wann findet der Kurs statt?" }), tt.el),
    h("div", { class: "field" }, h("label", { for: "cs-size", text: gs ? "Zahl der Kinder im Kurs" : "Schülerzahl" }), size),
    h("div", { class: "row between" }, state, save));
}
