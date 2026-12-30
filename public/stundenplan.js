// stundenplan.js – Stundenplan ab einem Datum ändern (Umbau 3.H4, Wunsch 4; docs/umbau/DATENMODELL.md 4 und 6): die Karte „Stundenplan“ in den Einstellungen (timetableCard) und die Seite
// „Stundenplan ändern“ (timetablePage: #/lk/stundenplan, von der Seite einer Klasse mit ihrer Kennung #/lk/stundenplan/<Kennung>). Die Seite hat drei Schritte: ab wann, was ändert sich,
// Vorschau (planpreview.js). Gespeichert wird erst nach der Vorschau, alle Klassen zusammen; gerechnet und geprüft wird auf dem Server (worker/timetable.js).
import { h, clear, nn, busy, pageHead, stateLine } from "./ui.js";
import { render, go, guardLeave } from "./app.js";
import { tapi, teacherBar, teacherFoot, subjectConfigs } from "./teacher.js";
import { addDays, berlinToday, clockMinutes, fmtDay, isIsoDate, mondayOf, schoolYearInfo, schoolYearOf, subjectName } from "./shared.js";
import { TIMES_MAX, sameTimes, schoolOf, timesAt, timesShort, usesWeeks, weekLetter } from "./planning.js";
import { plainTerm, termFields, weekAsk, askWeeksOff, timesView, termSpans, twice, twiceText } from "./coursecard.js";
import { SCHOOLS, className, classFields, sortClasses, word } from "./classes.js";
import { hintList, HINTS_TITLE } from "./planhints.js";
import { previewPane, weekDialog, savedText, fromText } from "./planpreview.js";

const SETTINGS = "#/lk/einstellungen", TITLE = "Stundenplan ändern";
/* „8A (Politik und Wirtschaft)“, in der Grundschule „Religion · Jahrgang 4 (Klasse 4b)“ – so heißen sie auch in der Vorschau */
const fullName = (c) => (c.school === "gs" ? c.label : className(c) + " (" + subjectName(c.subject) + ")");
const empty = (times) => !times.some((t) => t.weekdays.length);

/* ---------- Karte „Stundenplan“ (Einstellungen) ---------- */
let savedNote = null;   // Ergebnis der Seite „Stundenplan ändern“: Die Karte zeigt es, sobald sie wieder da ist
/* → {el, load(): neu lesen – z. B. nach einer Änderung an den unterrichtsfreien Tagen, die auf derselben Seite stehen} */
export function timetableCard() {
  const today = berlinToday(), head = h("h2", { id: "tp-h", tabindex: "-1", text: "Stundenplan" }), status = h("p", { class: "small tp-status", role: "status" }), box = h("div", null, h("p", { class: "small muted", text: "Lade …" }));
  const card = h("section", { class: "card tp-card", id: "stundenplan", "aria-labelledby": "tp-h" }, h("div", { class: "section-title" }, head, h("a", { class: "btn primary", href: "#/lk/stundenplan" }, TITLE)),
    h("p", { class: "small", text: "Wann Ihre Klassen und Kurse stattfinden. Ändert sich der Stundenplan, wählen Sie das Datum; Unterricks verteilt die geplanten Stunden auf die neuen Termine." }), status, box);
  const line = (c, year) => {
    const v = timesView(c.times, today);
    return h("li", { class: "tp-line", dataset: { course: c.id } }, h("strong", { text: fullName(c) }), c.schoolYear > year ? h("span", { class: "small tp-year", text: "Schuljahr " + c.schoolYear }) : null, h("span", null, termSpans(v.now)), v.later.map((text) => h("span", { class: "small tp-later" }, termSpans(text))));
  };
  const school = (all, units, [key, label]) => {
    const mine = sortClasses(all.courses.filter((c) => c.school === key && c.schoolYear >= all.schoolYear)), plan = mine.filter((c) => !empty(c.times)), none = mine.filter((c) => empty(c.times) && c.schoolYear === all.schoolYear);
    if (!plan.length && !none.length) return null;
    const live = (times) => [timesAt(times, today), ...times.filter((t) => t.from > today)].some((t) => t && usesWeeks(t.weekdays)), letter = weekLetter(today, all.weeks[key]);
    const weeks = letter && (plan.some((c) => live(c.times)) || units.some((u) => schoolOf(u.subject) === key && [u.params, ...(u.params.before || [])].some((s) => usesWeeks(s.weekdays))));
    return h("section", { class: "tp-school", "aria-labelledby": "tp-" + key }, h("h3", { id: "tp-" + key, text: label }), ...nn(
      weeks ? h("div", { class: "row between tp-weekline" }, h("p", null, "Diese Woche ist eine ", h("strong", { class: "nowrap", text: letter + "-Woche" }), "."),
        h("button", { class: "btn small", type: "button", onclick: () => weekDialog({ school: key, weeks: all.weeks[key], freeDays: all.freeDays }, (text) => { stateLine(status, text, "ok"); load(); }) }, "Ab einer Woche tauschen")) : null,
      plan.length ? h("ul", { class: "tp-lines" }, plan.map((c) => line(c, all.schoolYear))) : null,
      none.length ? h("p", { class: "small muted", text: "Noch ohne Termine: " + none.map(fullName).join(", ") }) : null));
  };
  async function load() {
    let all, plan;
    try { [all, plan] = await Promise.all([tapi("GET", "/api/teacher/courses"), tapi("GET", "/api/teacher/schedule")]); }
    catch (e) { clear(box).append(h("p", { class: "err", role: "alert", text: "Der Stundenplan ließ sich nicht laden: " + e.message })); return; }
    const hints = plan.hints || [], schools = nn(SCHOOLS.map((s) => school(all, plan.units || [], s)));
    clear(box).append(...nn(hints.length ? h("div", { class: "tp-hints" }, h("h3", { text: HINTS_TITLE(hints.length) }), hintList(hints)) : null,
      schools.length ? schools : h("p", { class: "small muted", text: "Noch keine Klassen – mit „" + TITLE + "“ tragen Sie die ersten ein." })));
  }
  const note = savedNote;
  savedNote = null;
  if (note) stateLine(status, note, "ok");
  load().then(() => {   // nach dem Speichern: diese Karte im Blick (nur, wenn der Fokus noch nirgends ist)
    const a = document.activeElement;
    if (note && card.isConnected && (!a || a === document.body)) { card.scrollIntoView({ block: "start" }); head.focus({ preventScroll: true }); }
  });
  return { el: card, load };
}

/* ---------- Seite „Stundenplan ändern“ ---------- */
const WHAT = [["keep", "bleibt"], ["to", "wird zu …"], ["drop", "entfällt"]];
const keyOf = (w) => JSON.stringify(plainTerm(w));
const termText = (w) => timesShort([w], true) + (w.time ? "" : " (" + w.minutes + " Minuten, ohne Uhrzeit)");
const STALE = "Sie haben etwas geändert. Bitte wählen Sie noch einmal „Vorschau anzeigen“.";
const FIRST = { day: 1, minutes: 45, time: null };
export async function timetablePage(id = null) {
  const main = h("main", { class: "narrow", "data-settle": "" }, h("div", { class: "skeleton", text: "Lade …" })), crumbs = [[SETTINGS, "Einstellungen"], TITLE];
  render(teacherBar("settings"), main, teacherFoot());
  let all, cfg;
  const read = async () => { all = await tapi("GET", "/api/teacher/courses"); };
  try { [, cfg] = await Promise.all([read(), subjectConfigs()]); }
  catch (e) { clear(main).append(pageHead({ title: TITLE, crumbs }), h("div", { class: "card" }, h("p", { class: "err", role: "alert", text: e.message }))); return; }
  if (!main.isConnected) return;

  /* Stand der Eingaben: mode „now“ | „date“ (null = noch nicht gewählt), je Klasse, was mit ihren Terminen geschieht (terms: Termin → {what, to}), neue Termine (added) und ob sie herausgenommen
     ist (out); picked = aufgenommene Klassen, die an diesem Tag noch keine Termine haben; fresh = neue Klassen */
  const today = berlinToday(), last = schoolYearOf(addDays(schoolYearOf(today).to, 1)).to, st = { mode: null, date: "", marks: new Map(), picked: new Set(), fresh: [], saved: false };
  const target = id ? all.courses.find((c) => c.id === id && c.schoolYear >= all.schoolYear) : null;
  if (target && target.schoolYear > all.schoolYear) { st.mode = "date"; st.date = schoolYearInfo(target.schoolYear).from; }   // Klasse eines kommenden Schuljahres: ab dessen erstem Tag
  const dayOf = () => (st.mode === "date" && isIsoDate(st.date) && st.date >= today && st.date <= last ? st.date : today), yearOf = () => schoolYearOf(dayOf()).label;
  const termsOf = (c) => (timesAt(c.times, dayOf()) || { weekdays: [] }).weekdays;
  const mark = (c) => { if (!st.marks.has(c.id)) st.marks.set(c.id, { out: false, ab: null, terms: new Map(), added: [], first: null }); return st.marks.get(c.id); };
  const pick = (c, w) => { const m = mark(c), k = keyOf(w); if (!m.terms.has(k)) m.terms.set(k, { what: "keep", to: null }); return m.terms.get(k); };
  const nextOf = (c) => (mark(c).out ? [] : [...termsOf(c).flatMap((w) => { const p = pick(c, w); return p.what === "keep" ? [w] : p.what === "to" ? [p.to] : []; }), ...mark(c).added]);
  const isChanged = (c) => mark(c).out || mark(c).added.length > 0 || termsOf(c).some((w) => pick(c, w).what !== "keep");
  const weeksOn = (c) => mark(c).ab ?? (usesWeeks(termsOf(c)) || usesWeeks(mark(c).added));
  const ofYear = () => all.courses.filter((c) => c.schoolYear === yearOf()), shown = () => sortClasses(ofYear().filter((c) => termsOf(c).length || st.picked.has(c.id))), spare = () => sortClasses(ofYear().filter((c) => !termsOf(c).length && !st.picked.has(c.id)));
  if (target && !termsOf(target).length) st.picked.add(target.id);
  // eine aufgenommene Klasse beginnt mit einem leeren Termin (first); er ist noch keine Eingabe
  const blank = (m, w) => w === m.first && keyOf(w) === keyOf(FIRST);
  // ungespeichert ist, was die Lehrkraft eingetragen hat – auch bei Klassen eines anderen Schuljahres, die gerade nicht zu sehen sind
  const typed = (m) => m.out || m.added.some((w) => !blank(m, w)) || [...m.terms.values()].some((p) => p.what !== "keep"), dirty = () => !st.saved && (st.fresh.some((f) => f.form.school()) || [...st.marks.values()].some(typed));

  const err = h("p", { class: "err", role: "alert" }), halt = (msg, field) => { if (field) field.focus(); throw new Error(msg); };
  // eine Meldung steht direkt unter dem Feld, um das es geht (dort liegt auch der Fokus)
  const say = (msg) => {
    const a = document.activeElement, at = a && (step1.contains(a) || step2.contains(a)) ? a.closest(".cs-rows, .tp-term, .fd-radios, .field, fieldset, .tp-class") : null;
    (at || go1).after(err); stateLine(err, msg, "err");
  };
  const asks = Object.fromEntries(SCHOOLS.map(([key]) => [key, weekAsk({ school: key, weeks: all.weeks[key], freeDays: all.freeDays })])), blocks = new Map();
  /* nach jeder Eingabe in den Schritten 1 und 2: Eine schon gezeigte Vorschau gilt nicht mehr */
  const touched = () => { clear(err); pane.stale(STALE); showBtn.classList.add("primary"); for (const b of blocks.values()) b.note(); paintOver(); };

  /* Schritt 1 */
  const when = (value, text) => h("label", { class: "checkrow fd-radio" }, h("input", { type: "radio", name: "tp-when", value, checked: st.mode === value ? true : null, onchange: () => { st.mode = value; dayChanged(); } }), h("span", { text }));
  const date = h("input", { id: "tp-from", type: "date", min: today, max: last, value: st.date, oninput: () => { st.date = date.value; dayChanged(); } }), dateField = h("div", { class: "field tp-date" }, h("label", { for: "tp-from" }, "Datum"), date);
  const whens = h("div", { class: "fd-radios" }, when("now", "ab sofort"), when("date", "ab einem Datum"));
  const step1 = h("section", { class: "card tp-step", "aria-labelledby": "tp-h1", oninput: () => touched(), onchange: () => touched() }, h("h2", { id: "tp-h1", text: "1. Ab wann gilt der neue Stundenplan?" }),
    h("div", { role: "radiogroup", "aria-labelledby": "tp-h1" }, whens), dateField);

  /* Schritt 2 */
  const intro = h("p", { class: "small" }), groups = h("div", { class: "tp-groups" }), freshBox = h("div"), over = h("p", { class: "notice warn tp-over", role: "status" }), addBox = h("div", { oninput: (e) => e.stopPropagation(), onchange: (e) => e.stopPropagation() });
  const addBtn = h("button", { class: "btn", type: "button", onclick: () => (spare().length ? openAdd() : addFresh()) }, "+ Klasse oder Kurs");
  const step2 = h("section", { class: "card tp-step", "aria-labelledby": "tp-h2", oninput: () => touched(), onchange: () => touched() }, h("h2", { id: "tp-h2", text: "2. Was ändert sich?" }), intro, groups, freshBox, addBox, h("div", { class: "row tp-addrow" }, addBtn), over);
  let key = null;
  function paintClasses(force = false) {
    const list = shown(), now = JSON.stringify([yearOf(), list.map((c) => [c.id, c.times])]) + dayOf();
    if (!force && now === key) return;
    key = now;
    intro.textContent = "Klassen und Kurse im Schuljahr " + yearOf() + " mit ihren Terminen " + (dayOf() === today ? "von heute" : "am " + fmtDay(dayOf())) + ". Jeder Termin bleibt, wenn Sie nichts anderes wählen.";
    clear(groups); blocks.clear();
    for (const [school, label] of SCHOOLS) {
      const mine = list.filter((c) => c.school === school);
      if (mine.length) groups.append(h("h3", { text: label }), ...mine.map(classBlock));
    }
    if (!list.length) groups.append(h("p", { class: "muted", text: "Im Schuljahr " + yearOf() + " hat noch keine Klasse Termine. Mit „+ Klasse oder Kurs“ nehmen Sie welche auf." }));
    for (const f of st.fresh) f.form.year(yearOf());
    closeAdd(); placeAsks(); paintOver();
  }
  function classBlock(c) {
    const m = mark(c), name = fullName(c), gs = c.school === "gs", hid = "tp-c-" + c.id, was = termsOf(c);
    if (was.length) m.added = m.added.filter((w) => !blank(m, w));   // an diesem Tag hat sie schon Termine
    else if (!m.added.length) m.added.push(m.first = { ...FIRST });
    const rows = h("div", { class: "tp-terms tt" }), slot = h("div", { class: "tp-slot" }), note = h("p", { class: "small", role: "status" });
    const el = h("section", { class: "tp-class", id: "tp-" + c.id, "aria-labelledby": hid }), head = h("h4", { id: hid, tabindex: "-1", text: name });
    const gone = " steht dann nicht mehr im Stundenplan. Einheiten, Sitzungen und Material bleiben; die kommenden Sitzungen verlieren nur ihren Termin.";
    m.rows = new Map();   // neuer Termin → seine Zeile (für die Prüfung)
    const oldRow = (w) => {
      const p = pick(c, w), text = termText(w), to = h("div", { class: "row tp-to" }), row = h("div", { class: "tp-term" });
      const paintTo = () => {
        row.dataset.what = p.what; clear(to);
        if (p.what === "to") { to.append(...termFields(p.to, { name: "statt " + text, ab: weeksOn(c), gs, set: (k, v) => { p.to[k] = v; } })); m.rows.set(p.to, to); }
      };
      const sel = h("select", { class: "tp-what", "aria-label": text + ": Was ändert sich?", onchange: () => { p.what = sel.value; if (p.what === "to" && !p.to) p.to = plainTerm(w); paintTo(); more.disabled = nextOf(c).length >= TIMES_MAX; } },
        WHAT.map(([v, t]) => h("option", { value: v, selected: v === p.what ? true : null }, t)));
      row.append(h("span", { class: "tp-old", text }), sel, to);
      paintTo();
      return row;
    };
    const newRow = (w, i) => {
      const remove = h("button", { class: "btn small ghost", type: "button", "aria-label": "Neuen Termin " + (i + 1) + " entfernen", onclick: () => { m.added.splice(i, 1); paintRows(); touched(); more.focus(); } }, "Entfernen");
      const row = h("div", { class: "tp-term tp-add" }, h("span", { class: "tp-old", text: "neuer Termin" }), h("div", { class: "row tp-to" }, termFields(w, { name: "des neuen Termins " + (i + 1), ab: weeksOn(c), gs, remove, set: (k, v) => { w[k] = v; } })));
      m.rows.set(w, row);
      return row;
    };
    const paintRows = () => { m.rows.clear(); clear(rows).append(...was.map(oldRow), ...m.added.map(newRow)); more.disabled = nextOf(c).length >= TIMES_MAX; };
    const add = () => {
      const x = nextOf(c).slice(-1)[0] || was[was.length - 1];
      m.added.push({ day: x ? (x.day % 5) + 1 : 1, minutes: x ? x.minutes : 45, time: null });
      paintRows();
      rows.lastElementChild.querySelector("select").focus();
    };
    const more = h("button", { class: "btn small", type: "button", onclick: () => { add(); touched(); } }, "+ Termin");
    const ab = h("input", { type: "checkbox", class: "tp-ab", checked: weeksOn(c) ? true : null, onchange: async () => {
      if (!ab.checked && usesWeeks(nextOf(c))) {   // bleibt an, bis die Lehrkraft zugestimmt hat
        ab.checked = true;
        if (!(await askWeeksOff())) return;
        ab.checked = false;
        for (const w of was) { const p = pick(c, w); if (p.what === "keep" && w.week) { p.what = "to"; p.to = plainTerm(w); } if (p.to) delete p.to.week; }
        for (const w of m.added) delete w.week;
      }
      m.ab = ab.checked; paintRows(); placeAsks(); touched();
    } });
    const out = was.length ? h("button", { class: "btn small ghost", type: "button", onclick: () => { m.out = true; paint(); placeAsks(); touched(); el.querySelector("button").focus(); } }, word(c) + " aus dem Stundenplan nehmen")
      : h("button", { class: "btn small ghost", type: "button", onclick: () => { st.picked.delete(c.id); st.marks.delete(c.id); paintClasses(); touched(); addBtn.focus(); } }, "Doch nicht aufnehmen");
    const later = c.times.filter((t) => t.from > dayOf()).map((t) => "ab " + fmtDay(t.from) + ": " + (timesShort(t.weekdays, true) || "nicht mehr im Stundenplan"));
    const paint = () => {
      clear(el).append(head);
      if (m.out) { el.append(h("p", { class: "small", text: name + gone }), h("button", { class: "btn small", type: "button", onclick: () => { m.out = false; paint(); placeAsks(); touched(); head.focus(); } }, "Doch behalten")); return; }
      paintRows();
      el.append(...nn(rows, later.length ? h("p", { class: "small muted", text: "Schon geplant ist: " + later.join("; ") + ". Ändern Sie hier etwas, fällt das weg." }) : null,
        h("div", { class: "row tp-acts2 tt" }, more, h("label", { class: "chk" }, ab, "Es gibt A- und B-Wochen"), out), slot, note));
    };
    paint();
    const block = { c, slot, first: () => (was.length ? el.querySelector("select") : more), note: () => { const text = !m.out && was.length && !nextOf(c).length ? "Alle Termine entfallen: " + name + gone : ""; if (note.textContent !== text) note.textContent = text; } };
    blocks.set(c.id, block); block.note();
    return el;
  }
  /* „+ Klasse oder Kurs“: eine vorhandene Klasse ohne Termine aufnehmen oder eine neue anlegen (Felder wie im Formular „Neue Klasse / neuer Kurs“); gespeichert wird sie erst mit dem Stundenplan */
  const closeAdd = () => { clear(addBox); addBtn.classList.remove("hidden"); };
  function openAdd() {
    const sel = h("select", { id: "tp-pick" }, spare().map((c) => h("option", { value: c.id }, fullName(c))));
    clear(addBox).append(h("fieldset", { class: "tp-addbox" }, h("legend", { text: "Klasse oder Kurs aufnehmen" }),
      h("div", { class: "field" }, h("label", { for: "tp-pick" }, "Vorhanden, noch ohne Termine"), h("div", { class: "row" }, sel, h("button", { class: "btn", type: "button", onclick: () => {
        const cid = sel.value;
        st.picked.add(cid); paintClasses(); touched();
        const b = document.getElementById("tp-" + cid);
        if (b) { b.scrollIntoView({ block: "nearest" }); b.querySelector(".tp-add select").focus(); }
      } }, "Aufnehmen"))),
      h("div", { class: "row" }, h("button", { class: "btn", type: "button", onclick: addFresh }, "Neue Klasse oder neuen Kurs anlegen"), h("button", { class: "btn ghost", type: "button", onclick: () => { closeAdd(); addBtn.focus(); } }, "Abbrechen"))));
    addBtn.classList.add("hidden");
    sel.focus();
  }
  let made = 0;
  function addFresh() {
    closeAdd();
    for (const f of st.fresh) if (f.form.name()) f.el.open = false;   // was schon einen Namen hat, klappt zu
    const title = h("span"), form = classFields({ all, cfg, year: yearOf(), pre: "tn" + (++made), asks: false, onSchool: () => placeAsks(), onChange: () => { placeAsks(); touched(); } }), f = { form };
    f.name = () => { title.textContent = "Neu: " + (form.name() || "Klasse oder Kurs"); };
    f.el = h("details", { class: "tp-class tp-fresh", open: true, oninput: () => f.name(), onchange: () => f.name() }, h("summary", null, title), h("div", { class: "class-form" }, form.el,
      h("button", { class: "btn small ghost", type: "button", onclick: () => { st.fresh = st.fresh.filter((x) => x !== f); f.el.remove(); placeAsks(); touched(); addBtn.focus(); } }, "Doch nicht anlegen")));
    f.name();
    st.fresh.push(f); freshBox.append(f.el); touched();
    f.el.querySelector("input").focus();
  }
  /* Die Frage nach der A-Woche steht je Schule einmal: bei der ersten Klasse, bei der „Es gibt A- und B-Wochen“ angekreuzt ist */
  function placeAsks() {
    for (const [school] of SCHOOLS) {
      const old = [...blocks.values()].find((b) => b.c.school === school && !mark(b.c).out && weeksOn(b.c)), nu = old ? null : st.fresh.find((f) => f.form.school() === school && f.form.tt().ab()), slot = old ? old.slot : nu ? nu.form.tt().slot : null, { el, show } = asks[school];
      if (slot && el.parentNode === slot) continue;
      if (slot) { show(true); slot.append(el); } else { show(false); el.remove(); }
    }
  }
  /* Zwei Termine zur selben Zeit: nur ein Hinweis – außer, sie beginnen in derselben Klasse zugleich; das meldet erst die Vorschau (twice). A- und B-Wochen zählt jede Schule für sich */
  function paintOver() {
    const list = [...shown().flatMap((c) => nextOf(c).map((w) => ({ w, of: c, school: c.school, name: fullName(c) }))), ...st.fresh.filter((f) => f.form.school()).flatMap((f) => f.form.tt().list().map((w) => ({ w, of: f, school: f.form.school(), name: f.form.name() || "Neue Klasse" })))]
      .filter((x) => x.w.time && x.w.minutes > 0).map((x) => ({ ...x, a: clockMinutes(x.w.time), z: clockMinutes(x.w.time) + x.w.minutes }));
    const monday = mondayOf(dayOf()), inA = (x) => (x.w.week === "A") === (weekLetter(monday, all.weeks[x.school]) === "A"), meet = (x, y) => !x.w.week || !y.w.week || (x.school === y.school ? x.w.week === y.w.week : inA(x) === inA(y));
    const pairs = list.flatMap((x, i) => list.slice(i + 1).filter((y) => x.w.day === y.w.day && x.a < y.z && y.a < x.z && meet(x, y) && !(x.of === y.of && x.a === y.a)).map((y) => [x, y].map((t) => t.name + " " + timesShort([t.w], true)).join(" und ")));
    const text = pairs.length ? "Zur selben Zeit liegen: " + pairs.join("; ") + ". Speichern können Sie trotzdem." : "";
    if (over.textContent !== text) over.textContent = text;
    over.classList.toggle("hidden", !text);
  }
  function dayChanged() { dateField.classList.toggle("hidden", st.mode !== "date"); paintClasses(); }

  /* Schritt 3 */
  const checkTerm = (c, w) => {
    const row = mark(c).rows.get(w), of = (cls) => row && row.querySelector(cls);
    if (!Number.isInteger(w.minutes) || w.minutes < 20 || w.minutes > 240) halt(fullName(c) + ": Bitte eine Dauer zwischen 20 und 240 Minuten eintragen.", of(".cs-min"));
    if (!w.time) halt(fullName(c) + ": Bitte den Beginn des neuen Termins eintragen.", of(".cs-time"));
  };
  /* die Eingaben als Anfrage – oder eine Meldung, der Fokus liegt dann im Feld */
  const build = () => {
    if (!st.mode) halt("Bitte wählen, ab wann der neue Stundenplan gilt.", whens.querySelector("input"));
    if (st.mode === "date") {
      if (!isIsoDate(st.date)) halt("Bitte das Datum eintragen, ab dem der neue Stundenplan gilt.", date);
      if (st.date < today) halt("Bitte heute oder einen späteren Tag wählen. Was vorher war, bleibt, wie es ist.", date);
      if (st.date > last) halt("Bitte einen Tag bis zum Ende des nächsten Schuljahres (" + fmtDay(last) + ") wählen.", date);
    }
    const list = shown(), classes = [], used = { gym: [], gs: [] };
    for (const c of list) {
      const m = mark(c);
      if (st.picked.has(c.id) && !termsOf(c).length && !m.added.length) halt(fullName(c) + ": Bitte einen Termin eintragen oder „Doch nicht aufnehmen“ wählen.", blocks.get(c.id).first());
      if (!isChanged(c)) continue;
      if (m.out) { classes.push({ id: c.id, out: true }); continue; }
      const old = termsOf(c), next = nextOf(c), news = [...old.filter((w) => pick(c, w).what === "to" && keyOf(pick(c, w).to) !== keyOf(w)).map((w) => pick(c, w).to), ...m.added];
      for (const w of news) checkTerm(c, w);
      const two = twice(next, (w) => news.includes(w));
      if (two) halt(fullName(c) + ": " + twiceText(two.w), m.rows.get(news.includes(two.w) ? two.w : two.x).querySelector(".cs-time"));
      classes.push({ id: c.id, terms: [...old.map((w) => { const p = pick(c, w); return { from: plainTerm(w), to: p.what === "drop" ? null : plainTerm(p.what === "to" ? p.to : w) }; }), ...m.added.map((w) => ({ from: null, to: plainTerm(w) }))] }); used[c.school].push(next);
    }
    const fresh = st.fresh.map((f) => {
      const shut = !f.el.open;
      f.el.open = true;   // ein zugeklapptes Feld bekäme den Fokus nicht
      const b = f.sent = f.form.body();
      if (!b.weekdays.length) halt((f.form.name() || "Neue Klasse") + ": Bitte mindestens einen Termin eintragen.", f.form.times.querySelector("button.cs-add"));
      if (shut) f.el.open = false;
      used[b.school].push(b.weekdays);
      return b;
    });
    if (!classes.length && !fresh.length) halt("Am Stundenplan ist noch nichts geändert.", list.length ? blocks.get(list[0].id).first() : addBtn);
    const answers = Object.fromEntries(SCHOOLS.map(([k]) => [k, used[k].some(usesWeeks) ? asks[k].answer(true) : null]).filter(([, a]) => a));
    return { from: st.mode === "now" ? null : st.date, ...(classes.length ? { classes } : {}), ...(fresh.length ? { fresh } : {}), ...(Object.keys(answers).length ? { schoolWeek: answers } : {}) };
  };
  /* Neu lesen, weil sich inzwischen etwas geändert hat (409). Klassen, die schon so im Stundenplan stehen wie hier eingetragen – etwa, weil nur die Antwort verloren ging –, sind erledigt */
  async function reread() {
    const want = ofYear().filter(isChanged).map((c) => [c.id, nextOf(c)]);
    await read();
    for (const [k] of SCHOOLS) asks[k].learn(all.weeks[k]);
    const now = ofYear(), done = want.filter(([cid, next]) => now.some((c) => c.id === cid && sameTimes(termsOf(c), next)));
    for (const [cid] of done) st.marks.delete(cid);
    const made = st.fresh.filter(({ form, sent: b }) => b && now.some((c) => fullName(c) === form.name() && sameTimes(termsOf(c), form.tt().list()) && (c.classSize || null) === (Number(b.classSize) || null) && (!c.gs || c.gs.description === (b.description || ""))));
    for (const f of made) f.el.remove();
    st.fresh = st.fresh.filter((f) => !made.includes(f));
    paintClasses(true);
    if (done.length === want.length && !st.fresh.length) throw new Error("Ihre Änderungen stehen schon im Stundenplan. Zu speichern gibt es nichts mehr.");
  }
  let sent = null;   // genau das, was die Vorschau zeigt, wird gespeichert
  const pane = previewPane({ cancel: () => go(SETTINGS),
    load: (extend) => { sent = { ...build(), ...(extend.length ? { extend } : {}) }; return tapi("POST", "/api/teacher/timetable/preview", { body: sent }); },
    save: ({ check, shift }) => tapi("POST", "/api/teacher/timetable", { body: { ...sent, check, shift } }),
    refresh: reread,
    saved: (r, shift) => { st.saved = true; savedNote = "Gespeichert: Der neue Stundenplan gilt " + fromText(r.from) + ". " + savedText(r, shift); go(SETTINGS); } });
  const h3 = h("h2", { id: "tp-h3", tabindex: "-1", text: "3. Vorschau" }), foot = h("div", { class: "hidden" }, pane.foot);
  const showBtn = h("button", { class: "btn primary", type: "button", onclick: async () => {
    clear(err);
    let bad = null, ok = false;
    await busy(showBtn, async () => { try { ok = await pane.show(); } catch (e) { bad = e; } }, "Rechne …");
    if (bad) { say(bad.message); const a = document.activeElement; if (!a || a === document.body) showBtn.focus(); return; }
    if (!ok) return;
    showBtn.classList.remove("primary"); foot.classList.remove("hidden");
    h3.scrollIntoView({ block: "start" }); h3.focus({ preventScroll: true });
  } }, "Vorschau anzeigen"), go1 = h("div", { class: "row" }, showBtn);
  const step3 = h("section", { class: "card tp-step", "aria-labelledby": "tp-h3" }, h3, h("p", { class: "small", text: "Hier sehen Sie zuerst, was sich für Klassen, Einheiten und Sitzungen ändert. Gespeichert wird erst danach." }), go1, pane.box, foot);

  clear(main).append(pageHead({ title: TITLE, crumbs, sub: "Für alle Klassen und Kurse zusammen, ab dem Tag, den Sie wählen." }), step1, step2, step3);
  dayChanged();
  guardLeave(dirty, "Ihre Änderungen am Stundenplan sind noch nicht gespeichert und gehen dann verloren.");
  const at = target && document.getElementById("tp-" + target.id);
  if (at) { at.scrollIntoView({ block: "start" }); at.querySelector("h4").focus({ preventScroll: true }); }
}
