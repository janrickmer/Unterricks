// classes.js – „Klassen & Unterrichtseinheiten“ (Umbau 3.H2, Wunsch 2): eine Übersicht aller Klassen und Kurse beider Schulen (#/lk/klassen), das Formular „Neue Klasse / neuer Kurs“
// (#/lk/klassen/neu) und die Seite einer Klasse bzw. eines Kurses (#/lk/klassen/<Kennung>) mit ihren Einheiten und Sitzungen. Die Kennung steht für die Klasse in EINEM Schuljahr
// (docs/umbau/DATENMODELL.md 3). Was es nur in der Grundschule gibt (Fach, Klassen und Beschreibung, eigene Planungsgrundlagen), liegt in grundschule.js.
// Hier auch: die alten Adressen (#/lk/f/<Fach>/<Klasse>) leiten zum Eintrag von heute weiter.
import { h, clear, nn, pageHead, toast, errToast, busy, modal, confirmDialog, icon, stateLine } from "./ui.js";
import { render, go } from "./app.js";
import { tapi, teacherBar, teacherFoot, printPending, cardsPendingRun, subjectConfigs } from "./teacher.js";
import { SUBJECTS, CLASS_GROUPS, COURSE_GRADES, GS_SUBJECT, ANALOG_RULE, subjectName, classShort, gradeInfo, gradeKey, courseKey, classAllowed, isAnalogClass, isCourseClass, formatCode, fmtDay, addDays, berlinToday, lessonPast,
  schoolYearOf, schoolYearInfo, klassForNewUnit, courseForKlass, courseGroupLabel, gsCourseLabel, normalizeGsCourse } from "./shared.js";
import { CLASS_SIZE_MAX, normalizeCourseSettings, timesShort } from "./planning.js";
import { missingFor } from "./bases-detect.js";
import { uploadBaseFile } from "./bases.js";
import { portalPreview } from "./portalview.js";
import { timetable, courseSettingsCard, sizeText } from "./coursecard.js";
import { courseFields, gsCourseCard, gsBasesCard } from "./grundschule.js";
import * as UG from "./unitgroup.js";

export const CLASSES_HOME = "#/lk/klassen", CLASSES_TITLE = "Klassen & Unterrichtseinheiten";
const CLASS_NEW = CLASSES_HOME + "/neu", NEW_LABEL = "Neue Klasse / neuer Kurs";
export const classHref = (id) => CLASSES_HOME + "/" + id;
export const SCHOOLS = [["gym", "Gymnasium"], ["gs", "Grundschule"]];
const count = (n, one, many) => n + " " + (n === 1 ? one : many);
const dots = (xs) => nn(xs).join("\u00a0· ");   // der Punkt bleibt beim Umbruch am Ende der Zeile
const pupils = (c) => (Number.isInteger(c.classSize) ? count(c.classSize, c.school === "gs" ? "Kind" : "Schüler:in", c.school === "gs" ? "Kinder" : "Schüler:innen") : null);
/* Name einer Klasse bzw. eines Kurses: „8A“, „Kurs Jg. 8“, „Q1/Q2 GK“, in der Grundschule „Religion 2ab“ */
export const className = (c) => (c.gs ? c.gs.short : c.label);
const classesOf = (c) => (c.gs ? c.gs.classes.map((x) => c.gs.grade + x) : (c.members || []).map(classShort));
const withClasses = (c) => { const xs = classesOf(c); return xs.length ? (xs.length > 1 ? "Klassen " : "Klasse ") + xs.join(", ") : null; };
// Klasse (5A–EH) oder Kurs (gemischt, Q-Phase, Grundschule)
export const word = (c) => (c.school === "gs" || isCourseClass(c.groupKey) || c.groupKey[0] === "Q" ? "Kurs" : "Klasse");
const thisYear = () => schoolYearOf(berlinToday()).label;
const failed = (main, e, crumbs) => clear(main).append(pageHead({ title: CLASSES_TITLE, crumbs }), h("div", { class: "card" }, h("p", { class: e.status === 404 ? "muted" : "err", role: e.status === 404 ? null : "alert", text: e.message }),
  crumbs ? h("a", { class: "btn", href: CLASSES_HOME }, "Zur Übersicht") : null));

/* ---------- Sitzungen beider Schulen ----------
 * numberOf(l) → Nummer der Stunde in ihrer Einheit (rowNumber) oder null, whereOf(l) → {fach, tag, text} zeigt dazu Fach und Klasse („Zuletzt bearbeitet“) */
function sessionList(lessons, { numberOf = () => null, whereOf = null } = {}) {
  const list = h("div", { class: "list" }), now = Date.now();
  if (!lessons.length) list.append(h("p", { class: "muted", text: "Noch keine Sitzungen." }));
  for (const l of lessons) {
    // vergangene Sitzungen (Nachtrag 49): grau, aber weiter anklickbar
    const past = lessonPast(l.date, l.startTime, l.durationMin, now), n = numberOf(l), w = whereOf ? whereOf(l) : null;
    list.append(h("a", { class: "item" + (past ? " past" : ""), href: "#/lk/s/" + l.id },
      past ? h("span", { class: "sr-only", text: "Vergangen: " }) : null,
      n ? h("span", { class: "nr" }, h("span", { class: "sr-only", text: "Stunde " }), String(n), h("span", { class: "sr-only", text: ": " })) : null,
      w ? h("span", { class: "ftag", dataset: { fach: w.fach }, text: w.tag }) : null,
      h("div", { class: "main" }, h("div", { class: "name", text: l.title }),
        h("div", { class: "meta", text: [w ? w.text : null, l.date ? fmtDay(l.date) + (l.startTime ? ", " + l.startTime : "") : "ohne Termin", w ? l.topic || null : null, l.durationMin ? l.durationMin + " min" : null].filter(Boolean).join(" · ") })),
      h("div", { class: "row" }, l.subject === GS_SUBJECT ? gsBadges(l) : gymBadges(l))));
  }
  return list;
}
const gymBadges = (l) => [l.substitute === "selbstlern" ? h("span", { class: "badge ink", text: "Selbstlern-Phase" }) : l.substitute === "aktiv" ? h("span", { class: "badge ink", text: "Vertretung aktiv" }) : l.substitute === "vorschlag" ? h("span", { class: "badge", text: "Vertretungsvorschlag" }) : null,
  l.hasStop ? h("span", { class: "badge stop" }, icon("pause"), "Zwischenstopp") : null, l.hasHomework ? h("span", { class: "badge", text: "Hausaufgabe" }) : null,
  l.hasPortal ? h("span", { class: "badge ok" }, icon("check"), "Schulportal") : null, h("span", { class: "badge", text: l.studentCount + " SuS" }), h("span", { class: "badge mono", text: formatCode(l.code) })];
// Grundschule: ohne Sitzungscode, Schüler:innen und Schulportal
const gsBadges = (l) => [l.cancelled ? h("span", { class: "badge stop", text: "ausgefallen" }) : null, !l.date && !l.cancelled ? h("span", { class: "badge", text: "ohne Termin" }) : null,
  l.hasStop ? h("span", { class: "badge stop" }, icon("pause"), "Zwischenstopp") : null, l.hasHomework ? h("span", { class: "badge", text: "Hausaufgabe" }) : null,
  l.hasParentLink ? h("span", { class: "badge ok", text: "Elternlink" }) : null, !l.cancelled && !l.hasSummary ? h("span", { class: "badge hw", text: "Inhalt für Eltern fehlt" }) : null];

/* ---------- Übersicht #/lk/klassen ---------- */
export async function classesPage() {
  const main = h("main", { "data-settle": "" }, h("div", { class: "skeleton", text: "Lade …" }));
  render(teacherBar("classes"), main, teacherFoot());
  printPending();
  cardsPendingRun();
  let courses, recent, year;
  try { [{ courses, schoolYear: year }, { lessons: recent }] = await Promise.all([tapi("GET", "/api/teacher/courses"), tapi("GET", "/api/teacher/lessons?recent=6")]); }
  catch (e) { failed(main, e); return; }
  const now = courses.filter((c) => c.schoolYear >= year), old = courses.filter((c) => c.schoolYear < year), byId = new Map(courses.map((c) => [c.id, c]));
  const whereOf = (l) => {
    const c = byId.get(l.courseId || l.klass);
    return l.subject === GS_SUBJECT ? { fach: "gs", tag: "Grundschule", text: c ? className(c) : "Grundschule" } : { fach: l.subject, tag: (SUBJECTS.find((s) => s.id === l.subject) || {}).short || "", text: subjectName(l.subject) + " · " + classShort(l.klass) };
  };
  clear(main).append(...nn(
    pageHead({ title: CLASSES_TITLE, sub: "Geplant wird in Unterrichtseinheiten – jede Sitzung gehört zu einer Stunde ihrer Einheit.", aside: h("a", { class: "btn", href: CLASS_NEW }, icon("plus"), NEW_LABEL) }),
    now.length ? SCHOOLS.map(([key, label]) => schoolGroup(key, label, now.filter((c) => c.school === key), year))
      : h("p", { class: "muted class-none", text: (courses.length ? "Für das Schuljahr " + year + " gibt es noch keine Klassen" : "Noch keine Klassen") + " – legen Sie mit „" + NEW_LABEL + "“ die erste an." }),
    old.length ? h("details", { class: "box class-old" }, h("summary", null, "Frühere Schuljahre"),
      [...new Set(old.map((c) => c.schoolYear))].flatMap((y) => SCHOOLS.map(([key, label]) => [y, label, old.filter((c) => c.schoolYear === y && c.school === key)])).filter(([, , list]) => list.length)
        .map(([y, label, list]) => [h("h2", { text: "Schuljahr " + y + " · " + label }), h("div", { class: "tiles" }, sortClasses(list).map((c) => classTile(c)))])) : null,
    h("p", { class: "hint" }, "Grundlage jeder Einheit sind die ", h("a", { href: "#/lk/grundlagen" }, "Planungsgrundlagen"), " (Schulcurriculum, Kerncurriculum Sekundarstufe I, KCGO, Abiturerlass) – bitte einmal je Fach hochladen."),
    recent.length ? h("section", { class: "card class-recent", "aria-labelledby": "class-recent-h" }, h("h2", { id: "class-recent-h", text: "Zuletzt bearbeitet" }), sessionList(recent, { whereOf })) : null));
}
const gradeOf = (c) => (c.gs ? String(c.gs.grade) : gradeKey(c.groupKey));
const gradeRank = (c) => (c.school === "gs" ? 100 + Number(gradeOf(c) || 0) : CLASS_GROUPS.findIndex((g) => g.key === gradeOf(c)));
/* je Schule nach Jahrgang (die Namen nennen ihn); darin nach Namen, Fach und Schuljahr */
export const sortClasses = (list) => list.slice().sort((a, b) => gradeRank(a) - gradeRank(b) || className(a).localeCompare(className(b), "de", { numeric: true }) || subjectName(a.subject).localeCompare(subjectName(b.subject), "de") || (a.schoolYear < b.schoolYear ? -1 : 1));
function schoolGroup(key, label, list, year) {
  return list.length ? h("section", { class: "class-school", dataset: { school: key }, "aria-labelledby": "class-" + key }, h("h2", { id: "class-" + key, text: label }),
    h("div", { class: "tiles" }, sortClasses(list).map((c) => classTile(c, year)))) : null;
}
/* Kachel: Name, Fach (mit den Klassen eines Kurses), Termine (jeder unteilbar), Schülerzahl und Sitzungen; year = laufendes Schuljahr (ein kommendes wird genannt) */
function classTile(c, year = null) {
  return h("a", { class: "tile", href: classHref(c.id), dataset: { school: c.school } }, h("div", { class: "t", text: className(c) }),
    h("div", { class: "s", text: dots([c.gs ? c.gs.subjectName : subjectName(c.subject), withClasses(c)]) }),
    c.weekdays.length ? h("div", { class: "s when" }, c.weekdays.flatMap((w, i) => [h("span", { class: "nowrap", text: timesShort([w]) + (i < c.weekdays.length - 1 ? "," : "") }), " "])) : null,
    h("div", { class: "s", text: dots([pupils(c), c.counts.lessons ? count(c.counts.lessons, "Sitzung", "Sitzungen") : "noch keine Sitzungen"]) }),
    year && c.schoolYear > year ? h("div", { class: "s" }, h("strong", { text: "Schuljahr " + c.schoolYear })) : null,
    c.revise ? h("div", { class: "s" }, h("span", { class: "badge stop", text: "überarbeiten" })) : null);
}

/* ---------- Formular #/lk/klassen/neu ----------
 * Zuerst die Schule, dann der passende Zweig (gymBranch, gsBranch: je {el, body() → Felder der Anfrage – oder es wirft eine Meldung, der Fokus liegt dann im Feld –, year(label) → neues
 * Schuljahr, focusFor(Meldung)}); für beide Schuljahr, Stundenplan und Schülerzahl. Die Felder (classFields) nutzt auch „+ Klasse oder Kurs“ auf der Seite „Stundenplan ändern“
 * (stundenplan.js, Umbau 3.H4): Dort stehen mehrere neue Klassen untereinander, jede mit eigenem Anfang der Feldnamen (pre). */
const choice = (name, options, value, pick) => h("div", { class: "row gs-radios" }, options.map(([v, text]) => h("label", { class: "chk" }, h("input", { type: "radio", name, value: v, checked: v === value ? true : null, onchange: () => pick(v) }), text)));
const group = (legend, ...kids) => h("fieldset", null, h("legend", { text: legend }), kids);
const stop = (msg, field) => { if (field) field.focus(); throw new Error(msg); };
/* o = {all: Antwort von GET /api/teacher/courses, cfg: Fach-Einstellungen, year: Schuljahr, pre, extra: Feld(er) vor dem Stundenplan, status: Zeile für den Fortschritt der Planungsgrundlage (ohne:
   keine Datei), asks: siehe timetable, onSchool, onChange: nach jeder Eingabe, die kein Feld selbst meldet} → {el, times, body(), year(label), school(), name(): „8A (Politik und
   Wirtschaft)“ oder null, solange noch etwas fehlt, tt(), branch()} */
export function classFields({ all, cfg, year, pre = "kn", extra = null, status = null, asks = true, onSchool = () => {}, onChange = () => {} }) {
  let school = null, branch = null, tt = null;
  const size = h("input", { id: pre + "-size", class: "kn-size", type: "number", min: "1", max: String(CLASS_SIZE_MAX), step: "1", inputmode: "numeric" }), sizeLabel = h("label", { for: pre + "-size" });
  const fields = h("div", { class: "stack" }), times = h("div");
  const rest = h("div", { class: "stack hidden" }, fields, extra, group("Wann findet der Unterricht statt?", times), h("div", { class: "field" }, sizeLabel, size));
  const pickSchool = (key) => {
    school = key;
    branch = key === "gs" ? gsBranch(status, pre) : gymBranch(all.courses, cfg, pre);
    branch.year(year);
    // schon eingetragene Termine bleiben beim Wechsel stehen
    tt = timetable({ weekdays: tt ? tt.list() : [], unsaved: true, school: key, weeks: all.weeks[key], freeDays: all.freeDays, asks, onChange });
    clear(fields).append(branch.el); clear(times).append(tt.el);
    sizeLabel.textContent = key === "gs" ? "Zahl der Kinder im Kurs" : "Schülerzahl";
    rest.classList.remove("hidden");
    onSchool(); onChange();
  };
  const schools = choice(pre + "-school", SCHOOLS, null, pickSchool);
  return { el: [group("Schule", schools), rest], times, school: () => school, name: () => (branch ? branch.name() : null), tt: () => tt, branch: () => branch, year: (y) => { year = y; if (branch) branch.year(y); },
    body: () => {
      if (!school) stop("Bitte zuerst die Schule wählen.", schools.querySelector("input"));
      const body = { school, ...branch.body(), schoolYear: year, ...tt.read(), classSize: sizeText(size) };
      try { normalizeCourseSettings(body); } catch (x) { stop(x.message, size); }
      return body;
    } };
}
export async function newClassPage() {
  const main = h("main", { class: "narrow", "data-settle": "" }, h("div", { class: "skeleton", text: "Lade …" }));
  render(teacherBar("classes"), main, teacherFoot());
  const crumbs = [[CLASSES_HOME, CLASSES_TITLE], NEW_LABEL];
  let all, cfg;
  try { [all, cfg] = await Promise.all([tapi("GET", "/api/teacher/courses"), subjectConfigs()]); }
  catch (e) { failed(main, e, crumbs); return; }
  const next = schoolYearOf(addDays(schoolYearInfo(all.schoolYear).to, 1)).label;
  const year = h("select", { id: "kn-year", onchange: () => f.year(year.value) }, [all.schoolYear, next].map((y, i) => h("option", { value: y, selected: i === 0 ? true : null }, y)));
  const err = h("p", { class: "err", role: "alert" }), status = h("p", { class: "small", role: "status" });
  const f = classFields({ all, cfg, year: year.value, extra: h("div", { class: "field" }, h("label", { for: "kn-year" }, "Schuljahr"), year), status, onSchool: () => clear(err) });
  // eine Meldung steht direkt unter dem Feld, um das es geht (dort liegt auch der Fokus) – am Ende des Formulars wäre sie auf dem iPad nicht zu sehen
  const say = (msg) => { const a = document.activeElement, at = f.times.contains(a) ? f.times : a && form.contains(a) ? a.closest(".field, fieldset") : null; (at || f.el[1]).after(err); stateLine(err, msg, "err"); };
  const btn = h("button", { class: "btn primary", type: "submit" }, "Anlegen");
  const form = h("form", { class: "card class-form", novalidate: true, onsubmit: (e) => {
    e.preventDefault();
    busy(btn, async () => {
      clear(err);
      let body;
      try { body = f.body(); } catch (x) { say(x.message); return; }
      let r;
      try { r = await tapi("POST", "/api/teacher/courses", { body }); }
      catch (x) {
        const there = x.code === "exists" && x.data && x.data.courseId;
        if (!there) f.branch().focusFor(x.message);
        say(x.message);
        if (there) err.append(" ", h("a", { href: classHref(there), text: "Zur Klasse" }));
        return;
      }
      if (f.branch().after) await f.branch().after(r.course);
      const made = "„" + className(r.course) + "“ angelegt" + movedText(r.moved) + ".";
      // inzwischen woanders hin gewechselt (das Lesen und Hochladen einer großen PDF dauert): dort bleiben, nur melden (Abschlussprüfung F40)
      if (!form.isConnected) { toast(made + " Sie finden " + (word(r.course) === "Kurs" ? "den Kurs" : "die Klasse") + " unter „" + CLASSES_TITLE + "“.", "ok", 7000); return; }
      toast(made, "ok");
      go(classHref(r.course.id));
    }, "Lege an …");
  } }, f.el, err, status, h("div", { class: "row end" }, btn));
  clear(main).append(pageHead({ title: NEW_LABEL.replace(" /", "\u00a0/"), crumbs, sub: "Danach planen Sie auf der Seite der Klasse die erste Unterrichtseinheit." }), form);
}
const movedText = (m) => { const xs = m ? nn(m.lessons ? count(m.lessons, "Sitzung", "Sitzungen") : null, m.units ? count(m.units, "Einheit", "Einheiten") : null) : []; return xs.length ? "; " + xs.join(" und ") + " in den Kurs übernommen" : ""; };

/* Gymnasium: Fach, Jahrgang (laut Fach-Einstellungen), dann die Klasse, die Klassen des gemischten Kurses bzw. Halbjahre und Kursart der Q-Phase */
function gymBranch(courses, cfg, pre) {
  let subject = null, grade = null, klass = null, half = null, level = null, year = null, own = false;
  const members = new Set(), grades = h("div"), classes = h("div");
  const known = () => CLASS_GROUPS.filter((g) => cfg[subject].grades.includes(g.key)), mixed = () => cfg[subject].courseMode && COURSE_GRADES.includes(grade);
  const subjects = choice(pre + "-subject", SUBJECTS.map((s) => [s.id, s.name]), null, (v) => { subject = v; own = false; if (!known().some((g) => g.key === grade)) grade = null; paintGrades(); paintClasses(); });
  const paintGrades = () => clear(grades).append(group("Jahrgang", choice(pre + "-grade", known().map((g) => [g.key, g.key === "E" ? "E-Phase" : g.key === "Q" ? "Q-Phase" : "Jahrgang " + g.key]), grade, (v) => { grade = v; klass = null; own = false; paintClasses(); }),
    h("p", { class: "small" }, h("a", { href: "#/lk/grundlagen/" + subject, text: "Jahrgang fehlt? In den Fach-Einstellungen ergänzen" }))));
  // gemischter Kurs: vorausgewählt sind die Klassen des Vorjahres, bis die Lehrkraft selbst wählt
  const preset = () => {
    if (own || !grade || !mixed()) return;
    const before = courses.find((c) => c.subject === subject && c.groupKey === courseKey(grade) && c.schoolYear === schoolYearOf(addDays(schoolYearInfo(year).from, -1)).label);
    members.clear(); for (const k of (before && before.members) || []) members.add(k);
  };
  const paintClasses = () => {
    clear(classes);
    if (!grade) return;
    preset();
    if (grade === "Q") {
      classes.append(group("Kurs", choice(pre + "-half", [["Q12", "Q1/Q2"], ["Q34", "Q3/Q4"]], half, (v) => { half = v; })), group("Kursart", choice(pre + "-level", [["GK", "Grundkurs"], ["LK", "Leistungskurs"]], level, (v) => { level = v; })));
      return;
    }
    const list = CLASS_GROUPS.find((g) => g.key === grade).classes;
    if (!mixed()) { classes.append(group("Klasse", choice(pre + "-class", list.map((k) => [k, classShort(k)]), klass, (v) => { klass = v; }))); return; }
    classes.append(h("fieldset", { "aria-describedby": pre + "-mixed-h" }, h("legend", { text: "Klassen im Kurs" }), h("div", { class: "row gs-radios" }, list.map((k) => h("label", { class: "chk" },
      h("input", { type: "checkbox", value: k, checked: members.has(k) ? true : null, onchange: (e) => { own = true; if (e.target.checked) members.add(k); else members.delete(k); } }), classShort(k)))),
      h("p", { class: "hint", id: pre + "-mixed-h", text: "In " + subjectName(subject) + " gibt es je Jahrgang einen Kurs mit Schüler:innen aus mehreren Klassen; sie wählen weiter ihre eigene Klasse. Einheiten und Sitzungen des gewählten Schuljahres, die bisher in einer dieser Klassen liegen, ziehen in den Kurs um." })));
  };
  const first = (el) => el.querySelector("input:checked") || el.querySelector("input");
  return { el: h("div", { class: "stack" }, group("Fach", subjects), grades, classes),
    year: (y) => { year = y; if (grade && mixed() && !own) paintClasses(); },
    name: () => {
      const key = !subject || !grade ? null : grade === "Q" ? (half && level ? half + "-" + level : null) : mixed() ? (members.size ? courseKey(grade) : null) : klass;
      return key ? courseGroupLabel(key) + " (" + subjectName(subject) + ")" : null;
    },
    focusFor: (msg) => { const t = /Fach-Einstellungen/.test(msg) ? grades : /Klasse/.test(msg) ? classes : null; if (t && first(t)) first(t).focus(); },
    body: () => {
      if (!subject) stop("Bitte ein Fach wählen.", first(subjects));
      if (!grade) stop("Bitte einen Jahrgang wählen.", first(grades));
      if (grade === "Q") {
        if (!half) stop("Bitte „Q1/Q2“ oder „Q3/Q4“ wählen.", first(classes));
        if (!level) stop("Bitte „Grundkurs“ oder „Leistungskurs“ wählen.", classes.querySelector('input[name="' + pre + '-level"]'));
        return { subject, groupKey: half + "-" + level };
      }
      if (!mixed()) return klass ? { subject, groupKey: klass } : stop("Bitte eine Klasse wählen.", first(classes));
      return members.size ? { subject, groupKey: courseKey(grade), members: [...members] } : stop("Bitte mindestens eine Klasse wählen.", first(classes));
    } };
}
/* Grundschule: Jahrgang, Klassen, Fach und Beschreibung (courseFields); bei einem anderen Fach als Religion auf Wunsch gleich eine Planungsgrundlage. status = Zeile für den Fortschritt (ohne:
   die Planungsgrundlage kommt später auf der Seite des Kurses dazu) */
function gsBranch(status, pre) {
  const f = courseFields(null, pre === "kn" ? "gsn" : pre + "-gs"), name = () => { try { return gsCourseLabel(normalizeGsCourse(f.read())); } catch { return null; } };
  const read = () => { const raw = f.read(); try { normalizeGsCourse(raw); } catch (x) { f.focusFor(x.message); throw x; } return raw; };
  if (!status) return { el: f.el, year: () => {}, name, focusFor: f.focusFor, body: read };
  const kind = h("select", { id: "gsn-kind" }, h("option", { value: "gs-curriculum" }, "Curriculum (Jahrgänge 1–4)"), h("option", { value: "sonstiges" }, "Andere Planungsgrundlage"));
  const file = h("input", { id: "gsn-file", type: "file", accept: "application/pdf,.pdf" });
  const basis = h("div", { class: "stack hidden gsn-basis" },
    h("div", { class: "field" }, h("label", { for: "gsn-kind" }, "Planungsgrundlage (optional)"), kind),
    h("div", { class: "field" }, h("label", { for: "gsn-file" }, "PDF-Datei (optional)"), file,
      h("p", { class: "hint", text: "Ihr Browser liest den Text Seite für Seite aus; die KI arbeitet nur mit diesem Text. Die Original-PDF speichert Unterricks dazu (nur für Sie sichtbar)." })));
  f.onSubject((other) => basis.classList.toggle("hidden", !other));
  const pdf = () => (f.other() ? file.files[0] || null : null);
  return { el: h("div", { class: "stack" }, f.el, basis), year: () => {}, name, focusFor: f.focusFor,
    body: () => {
      const raw = read();
      if (pdf() && !/\.pdf$/i.test(pdf().name) && pdf().type !== "application/pdf") stop("Bitte eine PDF-Datei wählen.", file);
      return raw;
    },
    after: async (course) => {
      if (!pdf()) return;
      const later = (why, how) => toast("Der Kurs ist angelegt; " + why + ". Sie können sie auf der Kursseite " + how + ".", "err", 9000), reason = (x) => " (" + String(x).replace(/\.$/, "") + ")";
      try {
        const r = await uploadBaseFile({ subject: course.id, kind: kind.value, title: pdf().name.replace(/\.pdf$/i, "").replace(/[_]+/g, " ").slice(0, 200), file: pdf(), onStatus: (t) => { status.textContent = t; } });
        if (r.pdfError) later("die Original-PDF der Planungsgrundlage ließ sich nicht speichern" + reason(r.pdfError), "ergänzen");
      } catch (x) { later("die Planungsgrundlage ließ sich nicht speichern" + reason(x.message || x), "hinzufügen"); }
    } };
}

/* ---------- Seite einer Klasse bzw. eines Kurses #/lk/klassen/<Kennung> ---------- */
export async function classPage(id) {
  const main = h("main", { "data-settle": "" }, h("div", { class: "skeleton", text: "Lade …" })), gs = id.startsWith("gs");
  render(teacherBar("classes"), main, teacherFoot());
  let course, calendar, units, lessons, cfg = null, bases, basis = null;
  const load = async () => {
    [{ course, ...calendar }, units, lessons, cfg] = await Promise.all([tapi("GET", "/api/teacher/courses/" + id), tapi("GET", "/api/teacher/units?course=" + id).then((r) => r.units),
      tapi("GET", "/api/teacher/lessons?course=" + id).then((r) => r.lessons), gs ? null : subjectConfigs()]);
    [bases, basis] = await Promise.all([tapi("GET", "/api/teacher/bases?subject=" + (gs ? id : course.subject)).then((r) => r.bases), gs ? tapi("GET", "/api/teacher/basis?subject=gs&klass=" + id).catch(() => null) : null]);
  };
  try { await load(); } catch (e) { failed(main, e, [[CLASSES_HOME, CLASSES_TITLE], "Klasse"]); return; }
  const word_ = word(course), name = () => (gs ? null : subjectName(course.subject)), over = () => !gs && course.schoolYear < thisYear();
  // neu aufbauen – in der Grundschule nur die Karten, die sich geändert haben (part „course“: Kopf, „Fach, Klassen und Beschreibung“ und – hängt am Fach und am Jahrgang – „Planungsgrundlagen“;
  // part „bases“: nur „Planungsgrundlagen“): ungespeicherte Eingaben in den übrigen Karten (Kurseinstellungen, Thema der neuen Einheit) bleiben stehen (Abschlussprüfung F30). focus = Selektor
  // für das Element, das danach den Fokus bekommt – nur, wenn er mit dem alten Aufbau verloren ging (also nicht, wenn Nutzer:in oder Test ihn inzwischen woanders hingesetzt haben)
  let headEl = null, courseEl = null, basesEl = null;
  // Kurseinstellungen und Thema der neuen Einheit: Steht dort etwas Ungespeichertes, bleibt die Karte auch, wenn die ganze Seite neu entsteht („Klassen ändern“); sonst zeigt sie den neuen Stand
  const cards = {}, typed = new Set(), keep = (name, make) => (typed.has(name) ? cards[name] : (cards[name] = make(() => typed.add(name))));
  const swap = (old, nu) => { if (old && old.isConnected) old.replaceWith(nu); return nu; }, basesKey = () => (course.gs ? course.gs.religion + "|" + course.gs.grade : "");
  const reload = async (focus = null, part = null) => {
    try {
      await load();
      if (!main.isConnected) return;
      if (part) {
        if (part === "course") { headEl = swap(headEl, head()); courseEl = swap(courseEl, courseCard()); }
        if (part === "bases" || basesEl._key !== basesKey()) basesEl = swap(basesEl, basesCard());
      } else paint();
      const a = document.activeElement;
      if (focus && (!a || a === document.body || !a.isConnected)) { const t = main.querySelector(focus); if (t) t.focus(); }
    } catch (e) { errToast(e); }
  };
  // zwei Zeilen: Jahrgang (in der Grundschule nennt ihn schon die Überschrift), Schülerzahl und Schuljahr, darunter die Termine
  const sub = () => h("p", { class: "pagesub" }, [dots([gs ? null : [isCourseClass(course.groupKey) ? withClasses(course) || "Noch keine Klassen eingetragen" : null, gradeText(course)], pupils(course), "Schuljahr " + course.schoolYear]),
    timesShort(course.weekdays, true)].filter(Boolean).map((text) => h("span", { text })));
  function head() {
    return pageHead({ fach: course.subject, crumbs: [[CLASSES_HOME, CLASSES_TITLE], className(course)], title: gs ? course.label : name() + " · " + course.label, sub: sub(),
      aside: h("button", { class: "btn", type: "button", onclick: () => {
        const form = main.querySelector("form.unit-new"), reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        form.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
        form.querySelector("input:not([type=radio])").focus({ preventScroll: true });
      } }, icon("plus"), "Neue Unterrichtseinheit") });
  }
  const courseCard = () => gsCourseCard({ course, empty: !course.hasContent, reload }), basesCard = () => Object.assign(gsBasesCard({ course, bases, basis, reload }), { _key: basesKey() });
  const settingsCard = (onChange) => (over() ? pastSettings(course) : courseSettingsCard({ course, weeks: calendar.weeks, freeDays: calendar.freeDays, onChange, onSaved: (r) => {
    course = r.course; calendar.weeks = r.weeks; typed.delete("settings");
    const old = main.querySelector(".pagehead .pagesub"); if (old) old.replaceWith(sub());
  } }));
  const changeMembers = () => membersDialog(course, () => reload(".class-members button"));
  function paint() {
    const stopNote = gs ? null : h("div");
    clear(main).append(...nn(headEl = head(), gs ? null : gymNotices(course, cfg, bases, over() ? null : changeMembers),
      h("div", { class: "session-grid" }, unitsBox(course, units, lessons), h("div", { class: "side gs-side" }, stopNote, keep("settings", settingsCard),
        gs ? (course.gs ? [courseEl = courseCard(), basesEl = basesCard()] : null) : isCourseClass(course.groupKey) ? membersCard(course, over() ? null : changeMembers) : null,
        keep("unit", (onChange) => newUnitCard(course, onChange)), gs ? null : deleteCard(course)))));
    if (stopNote) lastStop(lessons, stopNote);
  }
  function deleteCard(c) {
    const what = "„" + c.label + "“ in " + subjectName(c.subject) + " (Schuljahr " + c.schoolYear + ")";
    return h("section", { class: "card class-delete", "aria-labelledby": "class-del-h" }, h("h2", { id: "class-del-h", text: word_ + " löschen" }), c.hasContent
      ? h("p", { class: "hint", text: "Löschen lässt sich " + (word_ === "Kurs" ? "der Kurs" : "die Klasse") + " erst, wenn es dazu keine Unterrichtseinheiten und Sitzungen mehr gibt." })
      : [h("p", { class: "small", text: "Es gibt noch keine Unterrichtseinheiten und Sitzungen dazu." }), h("button", { class: "btn ghost danger", type: "button", onclick: async () => {
          if (!(await confirmDialog(word_ + " löschen?", what + " mit Stundenplan und Schülerzahl löschen?", word_ + " löschen", true))) return;
          try { await tapi("DELETE", "/api/teacher/courses/" + id); toast(word_ + " gelöscht.", "ok"); go(CLASSES_HOME); } catch (e) { errToast(e); reload(); }
        } }, icon("trash"), word_ + " löschen")]);
  }
  paint();
}
/* „Jahrgangsstufe 8 (Sekundarstufe I)“, „Jahrgangsstufe 12 (Q1 und Q2) · Grundkurs“ */
function gradeText(c) {
  const [first, second] = c.klasses, g = gradeInfo(first);
  return second ? "Jahrgangsstufe " + g.stufe + " (" + first.slice(0, 2) + " und " + second.slice(0, 2) + ") · " + (g.level === "LK" ? "Leistungskurs" : "Grundkurs") : g.text.split(",")[0];
}

/* Einheiten mit ihren Sitzungen: zuerst „Aktuell und geplant“ nach Beginn (die aktuelle offen), dann „Abgeschlossen“ (die jüngste zuerst, zugeklappt, grau) – DATENMODELL 5.5 */
function unitsBox(course, units, lessons) {
  const box = h("div", { class: "stack gs-units" }), today = berlinToday();
  if (!units.length) box.append(h("p", { class: "muted", text: "Noch keine Unterrichtseinheit. Legen Sie mit „Neue Unterrichtseinheit“ die erste an." }));
  const { active, done } = UG.unitsByState(units, lessons, course.schoolYear), current = UG.openUnitId(active, lessons, today);
  // „Per Link mit Kolleg:in teilen“ fragt, welche Einheit geteilt wird (Nachtrag 57)
  if (units.length) box.append(h("div", { class: "row unitgroup-acts" }, UG.groupLinkButton({ units: [...active, ...done].map((x) => x.u), lessons, currentId: current, running: active.some((x) => x.state === "aktuell" && x.u.id === current) })));
  const many = units.length > 1;
  const card = ({ u, state }) => {
    const ls = UG.unitSessions(u, lessons), nums = new Map(ls.map((x) => [x.lesson.id, x.n])), range = UG.rangeText(UG.unitRange({ id: u.id }, lessons)), closed = state === "abgeschlossen";
    return UG.unitCard({ u, level: 3, collapsible: many || closed, open: !closed && u.id === current, current: state === "aktuell", done: closed,
      badges: nn(closed ? h("span", { class: "badge", text: "abgeschlossen" }) : h("span", { class: "badge " + (u.status === "geplant" ? "ok" : ""), text: u.status === "geplant" ? "festgelegt" : "in Planung" }),
        // nach dem Verschieben (unterrichtsfreie Tage, Ausfall): Hinweis zum Überarbeiten in der Einheit
        u.revise && u.revise.open ? h("span", { class: "badge stop", text: "überarbeiten" }) : null),
      meta: nn(u.plan && u.plan.lernaufgabe ? "Lernaufgabe: " + u.plan.lernaufgabe.slice(0, 160) + (u.plan.lernaufgabe.length > 160 ? " …" : "") : "Lernaufgabe noch offen", u.rows.length ? u.rows.length + " Stunden geplant" : null, range || null).join(" · "),
      body: [ls.length ? sessionList(ls.map((x) => x.lesson), { numberOf: (l) => nums.get(l.id) })
        : h("p", { class: "small" }, u.status === "geplant" ? "Noch keine Sitzungen." : "Sitzungen entstehen, sobald die Einheit festgelegt ist. ", many || closed ? null : h("a", { href: "#/lk/u/" + u.id }, "Einheit öffnen"))] });
  };
  const part = (key, title, list) => (list.length ? h("section", { class: "stack gs-units unit-part", "aria-labelledby": "units-" + key }, h("h2", { id: "units-" + key, text: title }), list.map(card)) : null);
  box.append(...nn(part("active", "Aktuell und geplant", active), part("done", "Abgeschlossen", done)));
  const loose = lessons.filter((l) => !l.unitId || !units.some((u) => u.id === l.unitId)).sort(UG.byDate);
  if (loose.length) box.append(h("section", { class: "card" }, h("h2", { text: "Sitzungen ohne Einheit" }), sessionList(loose)));
  return box;
}

/* Hinweise am Gymnasium: Jahrgang nicht (mehr) in den Fach-Einstellungen, gemischter Kurs ohne Klassen, Hinweis zum Jahrgang (Fach-Einstellungen), Jahrgänge 5 und 6, fehlende Planungsgrundlagen (Q-Phase: für beide Halbjahre) */
function gymNotices(course, cfgs, bases, changeMembers) {
  const cfg = cfgs[course.subject], gk = gradeKey(course.groupKey), name = subjectName(course.subject), href = "#/lk/grundlagen/" + course.subject, note = (cls, ...kids) => h("div", { class: "notice class-note" + cls }, kids);
  const missing = [...new Set(course.klasses.flatMap((k) => missingFor(bases, course.subject, name, k)))];
  return [course.schoolYear >= thisYear() && !classAllowed(cfg, course.klasses[0]) ? note(" warn", name + " wird in " + course.label + " laut Fach-Einstellungen nicht unterrichtet. Neue Einheiten lassen sich erst wieder anlegen, wenn der Jahrgang dort eingetragen ist. ",
      h("a", { href }, "Fach-Einstellungen öffnen")) : null,
    isCourseClass(course.groupKey) && !(course.members || []).length ? note(" warn", "Für diesen Kurs sind noch keine Klassen eingetragen – Schüler:innen können seine Sitzungen erst öffnen, wenn ihre Klasse dazugehört. ",
      changeMembers ? h("button", { class: "btn small", type: "button", onclick: changeMembers }, "Klassen wählen") : null) : null,
    (cfg.gradeNotes || {})[gk] ? note("", h("strong", { text: "Hinweis: " }), cfg.gradeNotes[gk]) : null,
    isAnalogClass(course.klasses[0]) ? note("", h("strong", { text: "Jahrgang " + gk + ": " }), ANALOG_RULE) : null,
    missing.length ? note(" warn", "Für die Planung fehlt noch: " + missing.join("; ") + ". ", h("a", { href }, "Planungsgrundlagen hochladen"))
      : course.subject !== "powi" && !cfg.complete ? note("", "Bitte prüfen Sie, ob alle Vorgaben für " + name + " hochgeladen sind, und bestätigen Sie die Vollständigkeit. ", h("a", { href }, "Planungsgrundlagen")) : null];
}
/* Beginnt die Planung der nächsten Stunde: Hinweis, wenn die letzte Sitzung mit einem Zwischenstopp endete – maßgeblich ist die zuletzt gehaltene (Datum bis heute); sind alle in der Zukunft, die neueste */
async function lastStop(lessons, box) {
  const list = lessons.filter((l) => l.date).sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt : a.date < b.date ? 1 : -1)), last = list.find((l) => l.date <= berlinToday()) || list[0];
  if (!last || !last.hasStop) return;
  try {
    const d = await tapi("GET", "/api/teacher/lessons/" + last.id);
    box.append(h("section", { class: "card prevstop", role: "note" }, h("h2", { text: "Die letzte Stunde wurde nicht vollständig beendet" }),
      h("p", { class: "small" }, "„", h("strong", { text: last.title }), "“ (" + fmtDay(last.date) + ") endet mit einem Zwischenstopp:"),
      portalPreview(d.lesson.portal), h("a", { class: "btn small", href: "#/lk/s/" + last.id, style: { marginTop: ".6rem" } }, "Sitzung öffnen")));
  } catch {}
}
/* Kurseinstellungen eines vergangenen Schuljahres (Gymnasium): nur zur Ansicht – der Stundenplan eines vergangenen Schuljahres ändert sich nicht mehr (DATENMODELL 4.1) */
function pastSettings(c) {
  return h("section", { class: "card cs-card", "aria-labelledby": "cs-h" }, h("h2", { id: "cs-h", text: "Kurseinstellungen" }),
    h("p", { class: "small", text: "Das Schuljahr " + c.schoolYear + " ist vorbei – Stundenplan und Schülerzahl lassen sich nicht mehr ändern." }),
    h("p", null, h("strong", { text: "Termine: " }), timesShort(c.weekdays, true) || "keine eingetragen"), h("p", null, h("strong", { text: "Schülerzahl: " }), Number.isInteger(c.classSize) ? String(c.classSize) : "nicht eingetragen"));
}

/* Klassen eines gemischten Kurses (Ev. Religion, Ethik): Karte und Dialog „Klassen ändern“; change = null: nur zur Ansicht (vergangenes Schuljahr) */
const membersCard = (c, change) => h("section", { class: "card class-members", "aria-labelledby": "class-mem-h" }, h("h2", { id: "class-mem-h", text: "Klassen im Kurs" }),
  h("p", { class: "course-members", text: withClasses(c) || "Noch keine Klassen eingetragen" }), change ? h("button", { class: "btn small", type: "button", onclick: change }, icon("edit"), "Klassen ändern") : null);
function membersDialog(c, after) {
  const sel = new Set(c.members || []), grade = gradeKey(c.groupKey), err = h("p", { class: "err", role: "alert" });
  const grid = h("div", { class: "class-grid", role: "group", "aria-label": "Klassen im " + c.label }, CLASS_GROUPS.find((g) => g.key === grade).classes.map((k) => h("button", { class: "class-btn", type: "button", "aria-pressed": String(sel.has(k)),
    onclick: (e) => { if (sel.has(k)) sel.delete(k); else sel.add(k); e.currentTarget.setAttribute("aria-pressed", String(sel.has(k))); err.textContent = ""; } }, classShort(k))));
  modal({ title: subjectName(c.subject) + ": " + c.label, body: h("div", null,
      h("p", { text: "Welche Klassen sind in Ihrem Kurs vertreten? Schüler:innen wählen weiter ihre eigene Klasse – die Plattform ordnet sie diesem Kurs zu." }), grid, err,
      h("p", { class: "hint", text: "Sitzungen und Einheiten des Schuljahres " + c.schoolYear + ", die bisher in einer der gewählten Klassen liegen, ziehen in den Kurs um; andere Schuljahre bleiben, wie sie sind. Schüler:innen einer später entfernten Klasse behalten die Sitzungen, die sie schon geöffnet haben." })),
    actions: [{ label: "Abbrechen" }, { label: "Speichern", class: "primary", onClick: async () => {
      if (!sel.size) { err.textContent = "Bitte mindestens eine Klasse wählen."; return false; }
      try { const r = await tapi("PATCH", "/api/teacher/courses/" + c.id, { body: { members: [...sel] } }); toast("Klassen des Kurses gespeichert" + movedText(r.moved) + ".", "ok", 6000); after(); }
      catch (e) { err.textContent = e.message; return false; }
    } }] });
}

/* „Neue Unterrichtseinheit planen“; in der Q-Phase mit der Frage nach dem Halbjahr (Vorauswahl: DATENMODELL 3.2) */
function newUnitCard(c, onChange) {
  const gs = c.school === "gs", idp = gs ? "gs-ut" : "ut", title = h("input", { id: idp, maxlength: "200", oninput: onChange, placeholder: gs ? "z. B. Josef und seine Brüder" : "z. B. Wirtschaftspolitik in der Sozialen Marktwirtschaft" });
  let klass = c.klasses.length > 1 ? klassForNewUnit(c.groupKey, c.schoolYear, berlinToday()) : null;
  const btn = h("button", { class: "btn primary", type: "submit" }), label = () => { btn.textContent = "Einheit anlegen" + (klass ? " (" + klass.slice(0, 2) + ")" : ""); };
  label();
  return h("form", { class: "card class-form unit-new", onsubmit: (e) => {
    e.preventDefault();
    busy(btn, async () => {
      try { const r = await tapi("POST", "/api/teacher/units", { body: { courseId: c.id, ...(klass ? { klass } : {}), title: title.value } }); go("#/lk/u/" + r.unit.id); }
      catch (x) { errToast(x); }
    }, "Lege an …");
  } }, h("h2", { text: "Neue Unterrichtseinheit planen" }),
    h("p", { class: "small", text: gs ? "Zuerst wird die Einheit geplant (Rahmendaten, dann mit Claude Lernaufgabe, Leupold-Schema und Ablauf); aus der festgelegten Einheit entstehen die Sitzungen mit Datum. Den Stundenplan übernimmt die Einheit aus den Kurseinstellungen."
      : "Zuerst wird die Einheit geplant: Rahmendaten (Sitzungen pro Woche, Länge, Klausur, Ende), dann mit Claude Planungsgrundlage, zentrale Lernaufgabe, Leupold-Schema und Ablauf. Aus der festgelegten Einheit entstehen die Sitzungen mit Datum – erst dann beginnt die Planung der einzelnen Stunden." }),
    klass ? group("Halbjahr", choice("ut-half", c.klasses.map((k, i) => [k, k.slice(0, 2) + (i ? " (ab 1. Februar)" : " (bis 31. Januar)")]), klass, (v) => { klass = v; label(); onChange(); })) : null,
    h("div", { class: "field" }, h("label", { for: idp }, gs ? "Thema der neuen Einheit" : "Thema / Arbeitstitel (optional, später änderbar)"), title), btn);
}

/* ---------- Alte Adressen (DATENMODELL 12) ----------
 * #/lk/f/<Fach>/<Klasse> → Eintrag von heute, ohne einen solchen die Übersicht. location.replace: „Zurück“ im Browser führt nicht wieder auf die alte Adresse */
export async function oldClassPage(subject, klass) {
  const main = h("main", { "data-settle": "" }, h("div", { class: "skeleton", text: "Lade …" }));
  render(teacherBar("classes"), main, teacherFoot());
  try {
    const { courses, schoolYear } = await tapi("GET", "/api/teacher/courses"), c = courseForKlass(courses, subject, klass, schoolYear);
    if (main.isConnected) location.replace(c ? classHref(c.id) : CLASSES_HOME);
  } catch (e) { failed(main, e, [[CLASSES_HOME, CLASSES_TITLE], "Klasse"]); }
}
