// Stundenplan eingeben und Karte „Kurseinstellungen“ (Umbau 3.H2 Teil B: B8, dazu B3 und B4; docs/umbau/DATENMODELL.md 4.1 und 4.2): timetable() und
// courseSettingsCard() aus public/coursecard.js im Browser-Ersatz (fake-dom.mjs). Geprüft werden A- und B-Wochen je Termin, die Frage, welche Woche eine A-Woche
// ist (die Antwort geht in derselben Anfrage mit und gilt je Schule), der Beginn neuer und älterer Termine, zwei Termine zur selben Zeit, die Höchstzahl, der
// Fokus, Fehler des Servers, die Schülerzahl und die Namen der Felder; dazu derselbe Baustein im Formular „Neue Klasse / neuer Kurs“ (classes.js) und in den
// Rahmendaten einer Einheit (units.js), einmal alle drei gegen die echten Routen (worker/index.js). Felder werden über den Namen gesucht, den ein Vorlesegerät
// nennt. Die Uhr steht (Date.now), die Tests hängen also nicht am Tag des Laufs. Daten frei erfunden.
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
const { installDom, stubs } = await import("./fake-dom.mjs");
register(stubs);
const D = installDom({ hash: "#/lk/klassen" });
const { ApiError } = await import("../../public/ui.js");
const { berlinTime } = await import("../../public/shared.js");
const CC = await import("../../public/coursecard.js");
const CL = await import("../../public/classes.js");
const UN = await import("../../public/units.js");
const { fakeCtx } = await import("./fake-d1.mjs");
const worker = (await import("../../worker/index.js")).default;
const { sha256Hex } = await import("../../worker/lib.js");

/* ---------- Uhr, Seite, Server ---------- */
const realNow = Date.now;
let clock = 0, running = 0, unknown = [];   // running: Anfragen, die noch keine Antwort haben
const at = (day, time = "09:00") => { clock = berlinTime(day, time); };
Date.now = () => clock;
test.after(() => { Date.now = realNow; });
const $ = (s, root = document) => root.querySelector(s), $$ = (s, root = document) => [...root.querySelectorAll(s)];
function fresh() {   // leere Seite; ohne andere Angabe ist Mittwoch, der 13.01.2027 – eine gewöhnliche Schulwoche (ab Montag, 11.01.2027)
  if (globalThis.__leave) globalThis.__leave();
  $$(".modal-back").forEach((x) => x.remove());
  $("#app").replaceChildren(); $("#toasts").replaceChildren();
  globalThis.__go = []; globalThis.__domErrors = [];
  at("2027-01-13");
}
test.beforeEach(() => { fresh(); unknown = []; });
test.afterEach(() => {
  assert.deepEqual(unknown, [], "keine Anfrage, die hier nicht nachgebildet ist");
  assert.deepEqual(globalThis.__domErrors, [], "kein Fehler in einem Ereignis der Seite");
});
/* warten, bis alle Anfragen beantwortet sind und die Seite die Antworten verarbeitet hat */
async function idle() { for (let i = 0, quiet = 0; i < 1000 && quiet < 2; i++) { await D.sleep(1); quiet = running ? 0 : quiet + 1; } }
/* Rumpf und Antwort gehen als JSON hin und zurück (undefined entfällt wie auf der Leitung); calls = alle Anfragen in ihrer Reihenfolge */
const wire = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
function serve(answer) {
  const calls = [];
  globalThis.__tapi = async (method, path, o = {}) => {
    calls.push({ method, path, body: wire(o.body) });
    running++;
    try { return wire(await answer(method, path, wire(o.body))); } finally { running--; }
  };
  return calls;
}
/* Server-Attrappe: routes = [[Muster für „METHODE Pfad“, (Rumpf) → Antwort], …] */
const server = (routes) => serve((method, path, body) => {
  const hit = routes.find(([re]) => re.test(method + " " + path));
  if (hit) return hit[1](body);
  unknown.push(method + " " + path);
  throw new ApiError("nicht nachgebildet: " + method + " " + path, 404, { code: "not_found" });
});
/* welche Woche eine A-Woche ist, wie worker/classes.js (weekStmts): Die erste Antwort einer Schule gilt; ohne sie lehnt der Server Termine nur für A oder B ab */
function keepWeek(weeks, school, weekdays, answer) {
  if (!weeks[school].length && answer) weeks[school] = [answer];
  if (weeks[school].length || !weekdays.some((w) => w.week)) return;
  throw new ApiError("Für diese Schule ist noch nicht eingetragen, welche Woche eine A-Woche ist.", 400, { code: "weeks_missing" });
}

/* ---------- Felder über ihren Namen (aria-label, label oder Text des Knopfs) ---------- */
const text = (el) => el.textContent.replace(/\s+/g, " ").trim();
const nameOf = (el) => {
  const label = el.getAttribute("aria-label") || (el.id && $('label[for="' + el.id + '"]')) || el.closest("label") || (el.tagName === "BUTTON" ? el : null);
  return !label ? "" : typeof label === "string" ? label.trim() : text(label);
};
const controls = (root) => $$("input, select, textarea, button", root);
const named = (root, name) => controls(root).filter((el) => (name instanceof RegExp ? name.test(nameOf(el)) : nameOf(el) === name));
function field(root, name) {
  const found = named(root, name);
  assert.equal(found.length, 1, "genau ein Feld „" + name + "“ – es gibt: " + controls(root).map(nameOf).join(" · "));
  return found[0];
}
const options = (sel) => $$("option", sel).map(text);
const chosen = (sel) => { const o = $$("option", sel).find((x) => x.value === sel.value); return o ? text(o) : null; };
function put(el, value) {   // eintragen bzw. auswählen (Auswahlfeld: der sichtbare Text) wie im Browser: Fokus, input, change
  const o = el.tagName === "SELECT" ? $$("option", el).find((x) => text(x) === value) : null;
  assert.ok(el.tagName !== "SELECT" || o, "„" + value + "“ steht nicht zur Wahl: " + options(el).join(" · "));
  el.focus(); el.value = o ? o.value : value; D.fire(el, "input"); D.fire(el, "change");
}
const focused = () => { const el = document.activeElement; return el.tagName + " „" + (el === document.body ? "" : nameOf(el)) + "“"; };

/* ---------- Der Baustein: Termine, Kästchen, Frage nach der A-Woche ---------- */
const NAME = {
  day: (n) => "Wochentag des Termins " + n, time: (n) => "Beginn des Termins " + n + " (Uhrzeit)",
  min: (n) => "Dauer des Termins " + n + " in Minuten", week: (n) => "Woche des Termins " + n,
};
const of = (root, key, n) => field(root, NAME[key](n));
const change = (root, n, values) => { for (const [key, value] of Object.entries(values)) put(of(root, key, n), value); };
const count = (root) => named(root, /^Wochentag des Termins \d+$/).length, adder = (root) => field(root, "+ Termin pro Woche");
const add = (root, values = {}) => { adder(root).click(); change(root, count(root), values); return count(root); };   // → Nummer des neuen Termins
const box = (root) => field(root, "Es gibt A- und B-Wochen"), weekFields = (root) => named(root, /^Woche des Termins/);
/* Die Frage „Die Woche ab Montag, … ist eine“ {montag: gewählter Tag, antwort: „A-Woche“ | „B-Woche“ | null, tage, radios} – oder null, wenn sie nicht dasteht */
function question(root) {
  const radios = named(root, /^[AB]-Woche$/), tage = named(root, /^Die Woche ab Montag/)[0];
  if (!radios.length && !tage) return null;
  const on = radios.find((x) => x.checked);
  return { montag: chosen(tage), antwort: on ? nameOf(on) : null, tage, radios };
}
const asks = (root) => !!question(root), inQuestion = (root) => asks(root) && question(root).radios.includes(document.activeElement);
const answer = (root, letter, monday) => { if (monday) put(question(root).tage, monday); question(root).radios["AB".indexOf(letter)].click(); };
/* Text, wie er dasteht; Auswahlfelder mit ihrer gewählten Zeile (prose: ohne die Auswahlfelder) */
const words = (n, sel = (x) => [chosen(x)]) => (n.nodeType === 3 ? [n.data.trim()] : n.tagName === "SELECT" ? sel(n) : n.childNodes.flatMap((k) => words(k, sel))).filter(Boolean);
const reads = (root) => words(root).join(" "), prose = (root) => words(root, () => []).join(" ");
/* alles, was die Lehrkraft gerade sieht: je Termin eine Zeile, Kästchen, Frage und Schülerzahl */
const row = (root, n) => [of(root, "day", n), of(root, "time", n), of(root, "min", n), ...named(root, NAME.week(n))].map((el) => (el.tagName === "SELECT" ? chosen(el) : el.value));
const shown = (root) => Array.from({ length: count(root) }, (_, i) => row(root, i + 1).join(" | "));
function look(st) {
  const q = question(st.el);
  return { termine: shown(st.el), kaestchen: box(st.el).checked, frage: q && [q.montag, q.antwort], zahl: field(st.el, SIZE[st.school]).value };
}
const dialog = () => $(".modal"), choice = (label) => $$("footer button", dialog()).find((b) => (label ? text(b) === label : text(b) !== "Abbrechen"));
const agree = async (label) => { await D.sleep(40); choice(label).click(); await idle(); };   // Rückfrage beantworten (ohne label: zustimmen)

/* ---------- Karte „Kurseinstellungen“ ---------- */
const GYM = "gy1a2b3c4d", GS = "gs1a2b3c4d", SIZE = { gym: "Schülerzahl", gs: "Zahl der Kinder im Kurs" };
const WHO = {
  gym: { id: GYM, subject: "powi", groupKey: "8A", klasses: ["8A"], label: "8A", gs: null },
  gs: { id: GS, subject: "gs", groupKey: GS, klasses: [GS], label: "Religion · Jahrgang 2 (Klasse 2a)",
    gs: { id: GS, grade: 2, classes: ["a"], religion: true, subjectName: "Religion", short: "Religion 2a" } },
};
const entry = (school, extra = {}) => ({
  ...WHO[school], school, schoolYear: "2026/27", members: null, classSize: null, weekdays: [], times: [], updatedAt: null,
  counts: { units: 0, lessons: 0 }, hasContent: false, revise: false, ...extra,
});
const MO = { day: 1, minutes: 45, time: "08:00" }, DI = { day: 2, minutes: 90, time: "09:50" }, DO = { day: 4, minutes: 45, time: "11:40" };
const OLD = { day: 3, minutes: 45, time: null };   // ein älterer Termin, noch ohne Beginn
const KNOWN = [{ monday: "2027-01-11", week: "A" }];   // die laufende Woche ist eine A-Woche
const free = (from, to, scope = "both") => ({ from, to, label: "Unterrichtsfrei", scope });
/* die Karte auf der Seite → {el, school, calls, saved: Antworten an onSaved} */
function mount(course, weeks, freeDays, calls) {
  const st = { school: course.school, calls, saved: [] };
  st.el = CC.courseSettingsCard({ course: wire(course), weeks: wire(weeks), freeDays, onSaved: (r) => st.saved.push(r) });
  $("#app").append(st.el);
  return st;
}
/* … mit einem Server, der speichert, was er bekommt; st.fail = Fehler, den er stattdessen meldet. Zum Ändern stehen Termine in der Karte nur, solange die Klasse noch nie welche hatte (times leer);
   danach zeigt sie sie an (Umbau 3.H4). weekdays füllt den Baustein so, wie ihn die Rahmendaten einer Einheit zeigen */
function card({ school = "gym", weekdays = [], weeks = {}, freeDays = [], classSize = null } = {}) {
  let course = entry(school, { weekdays, classSize }), st = null;
  const all = { gym: [], gs: [], ...wire(weeks) };
  const calls = server([[new RegExp("^PATCH /api/teacher/courses/" + course.id + "$"), (b) => {
    if (st.fail) throw st.fail;
    keepWeek(all, school, b.weekdays, b.schoolWeek);
    course = { ...course, ...(b.weekdays ? { weekdays: b.weekdays, times: b.weekdays.length ? [{ from: "2026-08-01", weekdays: b.weekdays }] : [] } : {}), classSize: b.classSize === null ? null : Number(b.classSize), updatedAt: clock };
    return { ok: true, course, weeks: all, freeDays };
  }]]);
  st = mount(course, all, freeDays, calls);
  return st;
}
const status = (st) => $('[role="status"]', st.el);
/* der Baustein mit dem, was zuletzt gespeichert wurde (in der Karte selbst stehen gespeicherte Termine nur noch als Text) */
const again = (st) => { const { course, weeks } = st.saved.at(-1); return card({ school: st.school, weekdays: course.weekdays, weeks, classSize: course.classSize }); };
/* Termine als Text mit dem Weg zur Seite „Stundenplan ändern“ → [Text, Adresse], oder null, wenn sie sich hier ändern lassen */
const fixed = (st) => { const a = $$("a", st.el).find((x) => text(x) === "Stundenplan ändern"); return a ? [text($("p", a.parentNode)), a.getAttribute("href")] : null; };
/* „Kurseinstellungen speichern“ wählen → die Anfragen, die dabei hinausgingen */
async function save(st) {
  const n = st.calls.length, btn = field(st.el, "Kurseinstellungen speichern");
  btn.focus(); btn.click();
  await idle();
  assert.ok(btn.isConnected && !btn.disabled, "der Knopf ist wieder frei");
  return st.calls.slice(n);
}
async function saved(st, what = "") {   // … genau eine → ihr Rumpf
  const sent = await save(st);
  assert.equal(sent.length, 1, "eine Anfrage " + what + " – Meldung: " + text(status(st)));
  return sent[0].body;
}
/* Speichern geht nicht: Meldung in der Karte, der Fokus liegt im Feld, keine Anfrage, die Eingaben bleiben stehen */
async function refused(st, what, isField, message) {
  const before = look(st), sent = await save(st);
  assert.deepEqual(sent, [], what + ": keine Anfrage");
  assert.equal(status(st).dataset.state, "err", what + ": Meldung als Fehler"); assert.match(text(status(st)), message, what);
  assert.ok(isField(document.activeElement), what + ": Fokus im Feld – ist " + focused());
  assert.deepEqual(look(st), before, what + ": die Eingaben bleiben stehen");
  assert.equal(st.saved.length, 0, what + ": nicht als gespeichert gemeldet");
}

/* ---------- Umbau 3.H4, A7: Hatte die Klasse je Termine, zeigt die Karte sie nur noch an ---------- */
test("3.H4 A7: Steht die Klasse im Stundenplan, zeigt die Karte ihre Termine und geplante Änderungen mit dem Weg zu „Stundenplan ändern“; gespeichert wird hier nur noch die Zahl", async () => {
  for (const [school, id, times, now, later] of [
    ["gym", GYM, [{ from: "2026-08-01", weekdays: [MO, DI] }], "Mo 08:00–08:45, Di 09:50–11:20", []],
    ["gs", GS, [{ from: "2026-08-01", weekdays: [MO] }, { from: "2027-01-13", weekdays: [{ ...DO, week: "B" }] }], "Do 11:40–12:25 (nur B-Woche)", []],
    ["gym", GYM, [{ from: "2026-08-01", weekdays: [MO] }, { from: "2027-01-14", weekdays: [DI] }, { from: "2027-02-01", weekdays: [] }], "Mo 08:00–08:45", ["ab Do, 14.01.2027: Di 09:50–11:20", "ab Mo, 01.02.2027: nicht mehr im Stundenplan"]],
    ["gym", GYM, [{ from: "2026-08-01", weekdays: [] }, { from: "2027-02-01", weekdays: [MO] }], "noch keine Termine", ["ab Mo, 01.02.2027: Mo 08:00–08:45"]],
    ["gs", GS, [{ from: "2026-08-01", weekdays: [MO] }, { from: "2026-12-01", weekdays: [] }], "zurzeit nicht im Stundenplan", []],
    // vor ihrem Schuljahr: der Stand an dessen 1. August
    ["gym", GYM, [{ from: "2027-08-01", weekdays: [MO] }], "Mo 08:00–08:45", []],
    ["gym", GYM, [{ from: "2027-08-01", weekdays: [] }, { from: "2027-08-09", weekdays: [MO] }, { from: "2028-02-01", weekdays: [] }], "noch keine Termine", ["ab Mo, 09.08.2027: Mo 08:00–08:45", "ab Di, 01.02.2028: nicht mehr im Stundenplan"]],
  ]) {
    fresh();
    const calls = server([[/^PATCH /, (b) => ({ ok: true, course: { ...entry(school, { times }), classSize: Number(b.classSize), updatedAt: clock }, weeks: { gym: [], gs: [] }, freeDays: [] })]]);
    const st = mount(entry(school, { times, weekdays: times[0].weekdays, classSize: 20 }), { gym: [], gs: [] }, [], calls);
    const see = () => [fixed(st), $$(".cs-when p.small", st.el).map(text), named(st.el, /Termin|A- und B-Wochen/).length];
    assert.deepEqual(see(), [["Termine: " + now, "#/lk/stundenplan/" + id], later, 0], now);
    put(field(st.el, SIZE[school]), "21");
    assert.deepEqual(await saved(st), { classSize: "21" }, now + ": die Termine gehen nicht mit");
    assert.deepEqual(see(), [["Termine: " + now, "#/lk/stundenplan/" + id], later, 0], now + ": auch nach dem Speichern");
  }
});
test("3.H4 A7: Ein Grundschulkurs aus einem vergangenen Schuljahr zeigt seine Termine ohne „Stundenplan ändern“ – die Seite nähme frühestens heute an; ein laufender und ein kommender haben den Weg", () => {
  const GONE = "Das Schuljahr 2025/26 ist vorbei – der Stundenplan lässt sich nicht mehr ändern.";
  for (const [schoolYear, from, link, small] of [["2025/26", "2025-08-01", false, [GONE]], ["2026/27", "2026-08-01", true, []], ["2027/28", "2027-08-01", true, []]]) {
    fresh();
    const st = mount(entry("gs", { schoolYear, times: [{ from, weekdays: [MO] }], weekdays: [MO] }), { gym: [], gs: [] }, [], server([]));
    assert.deepEqual([!!fixed(st), text($(".cs-when p", st.el)), $$(".cs-when p.small", st.el).map(text), named(st.el, /Termin/).length], [link, "Termine: Mo 08:00–08:45", small, 0], schoolYear);
  }
});
test("3.H4 A7: Hatte die Klasse noch nie Termine, trägt die Karte sie ein – mit dem ersten Speichern stehen sie fest", async () => {
  for (const times of [[], [{ from: "2026-08-01", weekdays: [] }]]) {
    fresh();
    const st = card({ classSize: 20 });
    st.el.remove();
    const nu = mount(entry("gym", { times, classSize: 20 }), { gym: [], gs: [] }, [], st.calls);
    assert.equal(fixed(nu), null, "zum Ändern");
    put(field(nu.el, SIZE.gym), "22");
    assert.deepEqual(await saved(nu), { weekdays: [], classSize: "22" }, "ohne Termine gespeichert");
    assert.equal(fixed(nu), null, "immer noch zum Ändern");
    add(nu.el, { day: "Montag", time: "08:00", min: "45" });
    assert.deepEqual(await saved(nu), { weekdays: [MO], classSize: "22" });
    assert.deepEqual([fixed(nu), named(nu.el, /Termin/).length], [["Termine: Mo 08:00–08:45", "#/lk/stundenplan/" + GYM], 0]);
  }
});

/* ---------- A- und B-Wochen je Termin (B8, DM 4.2) ---------- */
test("B8: Unter den Terminen steht das Kästchen „Es gibt A- und B-Wochen“; ohne Häkchen gibt es weder eine Auswahl je Termin noch die Frage nach der A-Woche", async () => {
  for (const school of ["gym", "gs"]) {
    fresh();
    const st = card({ school, weekdays: [MO, DO], classSize: 20 });
    assert.deepEqual([box(st.el).type, box(st.el).checked], ["checkbox", false]);
    assert.ok(field(st.el, "Termin 2 entfernen").compareDocumentPosition(box(st.el)) & 4, "das Kästchen folgt auf den letzten Termin");
    assert.deepEqual([weekFields(st.el).length, asks(st.el), $$("option", st.el).filter((o) => /-Woche/.test(text(o))).length], [0, false, 0]);
    assert.deepEqual((await saved(st)).weekdays, [MO, DO]);
  }
});

test("B8: Mit Häkchen hat jeder Termin die Auswahl „jede Woche“, „nur A-Woche“, „nur B-Woche“ – Vorgabe „jede Woche“, auch bei einem danach hinzugefügten", () => {
  for (const school of ["gym", "gs"]) {
    fresh();
    const st = card({ school, weekdays: [MO, DO], weeks: { [school]: KNOWN } });
    change(st.el, 1, { time: "07:55" });
    box(st.el).click();
    assert.equal(add(st.el), 3);
    for (const n of [1, 2, 3]) {
      const week = of(st.el, "week", n);
      assert.deepEqual([options(week), chosen(week)], [["jede Woche", "nur A-Woche", "nur B-Woche"], "jede Woche"], school + ", Termin " + n);
    }
    assert.equal(shown(st.el)[0], "Montag | 07:55 | 45 | jede Woche", "was schon eingetragen war, bleibt stehen");
  }
});

test("DM 4.2: Gespeichert wird nur die Woche am Termin – „jede Woche“ ohne Angabe und ohne eigenes Feld für „A/B ja oder nein“", async () => {
  const st = card({ weekdays: [MO, DI, DO], weeks: { gym: KNOWN } });
  box(st.el).click();
  change(st.el, 2, { week: "nur A-Woche" }); change(st.el, 3, { week: "nur B-Woche" });
  const body = await saved(st);
  assert.deepEqual(body.weekdays, [MO, { ...DI, week: "A" }, { ...DO, week: "B" }]);
  assert.deepEqual(Object.keys(body).sort(), ["classSize", "weekdays"]);
  const nu = again(st);
  change(nu.el, 2, { week: "jede Woche" });
  assert.deepEqual((await saved(nu)).weekdays, [MO, DI, { ...DO, week: "B" }], "zurück auf „jede Woche“: die Angabe entfällt");
});

test("B8: Gibt es schon Termine nur für A- oder B-Wochen, ist das Kästchen angehakt und jeder Termin zeigt seine Woche – auch nach dem Speichern", async () => {
  const st = card({ weekdays: [{ ...MO, week: "B" }, DI, { ...DO, week: "A" }], weeks: { gym: KNOWN } });
  const rows = ["Montag | 08:00 | 45 | nur B-Woche", "Dienstag | 09:50 | 90 | jede Woche", "Donnerstag | 11:40 | 45 | nur A-Woche"];
  assert.deepEqual([box(st.el).checked, shown(st.el)], [true, rows]);
  assert.deepEqual((await saved(st)).weekdays, [{ ...MO, week: "B" }, DI, { ...DO, week: "A" }], "unverändert gespeichert");
  assert.deepEqual(fixed(st), ["Termine: Mo 08:00–08:45 (nur B-Woche), Di 09:50–11:20, Do 11:40–12:25 (nur A-Woche)", "#/lk/stundenplan/" + GYM]);
  const nu = again(st);
  assert.deepEqual([box(nu.el).checked, shown(nu.el)], [true, rows]);
});

test("B8: Ausschalten fragt nicht nach, wenn alle Termine jede Woche stattfinden", async () => {
  const st = card({ weekdays: [MO, { ...DO, week: "A" }], weeks: { gym: KNOWN } });
  change(st.el, 2, { week: "jede Woche" });
  D.userClick(box(st.el));
  await idle();
  assert.ok(!dialog(), "keine Rückfrage");
  assert.deepEqual([box(st.el).checked, weekFields(st.el).length], [false, 0]);
  assert.deepEqual((await saved(st)).weekdays, [MO, DO]);
});

test("B8: Steht ein Termin nur für eine Woche, fragt das Ausschalten vorher nach; „Abbrechen“ und Esc lassen alles stehen", async () => {
  for (const [how, cancel] of [["Abbrechen", () => choice("Abbrechen").click()], ["Esc", () => D.press("Escape")]]) {
    fresh();
    const st = card({ weekdays: [MO, DO], classSize: 24 });
    box(st.el).click();
    change(st.el, 1, { time: "08:50" }); change(st.el, 2, { week: "nur B-Woche" }); put(field(st.el, "Schülerzahl"), "25");
    answer(st.el, "A", "25.01.2027");
    const before = { termine: ["Montag | 08:50 | 45 | jede Woche", "Donnerstag | 11:40 | 45 | nur B-Woche"], kaestchen: true, frage: ["25.01.2027", "A-Woche"], zahl: "25" };
    assert.deepEqual(look(st), before);
    D.userClick(box(st.el));
    await D.sleep(40);
    assert.ok(dialog(), how + ": Rückfrage");
    assert.deepEqual(look(st), before, how + ": solange die Frage offen ist, ändert sich nichts");
    cancel();
    await idle();
    assert.ok(!dialog(), how + ": geschlossen");
    assert.deepEqual(look(st), before, how + ": alles bleibt stehen");
    assert.ok(document.activeElement === box(st.el), how + ": Fokus wieder auf dem Kästchen – ist " + focused());
    const { weekdays, schoolWeek } = await saved(st, how);
    assert.deepEqual([weekdays, schoolWeek], [[{ ...MO, time: "08:50" }, { ...DO, week: "B" }], { monday: "2027-01-25", week: "A" }], how);
  }
});

test("B8: Nach der Zustimmung stehen alle Termine auf „jede Woche“ – in der Anfrage und auch, wenn das Kästchen wieder angehakt wird", async () => {
  const st = card({ weekdays: [{ ...MO, week: "A" }, DI, { ...DO, week: "B" }], weeks: { gym: KNOWN } });
  D.userClick(box(st.el));
  await agree();
  assert.ok(!dialog() && !box(st.el).checked, "ausgeschaltet");
  assert.deepEqual(shown(st.el), ["Montag | 08:00 | 45", "Dienstag | 09:50 | 90", "Donnerstag | 11:40 | 45"]);
  box(st.el).click();
  assert.deepEqual(weekFields(st.el).map(chosen), ["jede Woche", "jede Woche", "jede Woche"]);
  assert.deepEqual((await saved(st)).weekdays, [MO, DI, DO]);
});

/* ---------- Welche Woche ist eine A-Woche? (B8, DM 4.2: je Schule) ---------- */
test("B8: „Die Woche ab Montag, … ist eine A-Woche / B-Woche“ erscheint mit dem Häkchen, aber nur, solange für diese Schule noch keine Woche bekannt ist", () => {
  for (const [school, weeks, open] of [
    ["gym", {}, true], ["gs", {}, true], ["gym", { gs: KNOWN }, true], ["gs", { gym: KNOWN }, true], ["gym", { gym: KNOWN }, false], ["gs", { gs: KNOWN }, false],
  ]) {
    fresh();
    const st = card({ school, weekdays: [MO], weeks }), what = school + ", bekannt: " + (Object.keys(weeks)[0] || "nichts");
    assert.ok(!asks(st.el), what + ": ohne Häkchen keine Frage");
    box(st.el).click();
    assert.equal(asks(st.el), open, what);
    if (open) assert.match(reads(st.el), /Die Woche ab Montag, \d\d\.\d\d\.\d{4} ist eine A-Woche B-Woche/, what);
    if (open) assert.equal(question(st.el).antwort, null, what + ": die Lehrkraft antwortet selbst, nichts ist vorausgewählt");
    box(st.el).click();
    assert.ok(!asks(st.el), what + ": ohne Häkchen wieder keine Frage");
  }
});

test("B8: Vorgeschlagen ist die nächste Woche mit Unterricht an dieser Schule – in Ferien, am Wochenende, zum Wechsel von Schuljahr und Halbjahr", async () => {
  const xmas = [free("2026-12-23", "2027-01-09")], summer = [free("2027-07-05", "2027-08-13")];
  for (const [today, freeDays, gym, gs] of [
    ["2027-01-16", [], "2027-01-18", "2027-01-18"],                                          // Samstag
    ["2027-01-17", [free("2027-01-18", "2027-01-22", "gs")], "2027-01-18", "2027-01-25"],    // Sonntag; die Woche danach ist nur an der Grundschule frei
    ["2027-01-17", [free("2027-01-18", "2027-01-22", "gym")], "2027-01-25", "2027-01-18"],   // … nur am Gymnasium
    ["2027-01-17", [free("2027-01-18", "2027-01-21")], "2027-01-18", "2027-01-18"],          // frei nur bis Donnerstag: am Freitag ist Unterricht
    ["2026-12-29", xmas, "2027-01-11", "2027-01-11"],                                        // mitten in den Ferien, über den Jahreswechsel
    ["2027-01-31", [], "2027-02-01", "2027-02-01"],                                          // Sonntag, letzter Tag des ersten Halbjahres
    ["2027-02-01", [free("2027-02-01", "2027-02-05")], "2027-02-08", "2027-02-08"],          // Montag, erster Tag des zweiten Halbjahres, eine freie Woche
    ["2027-07-31", summer, "2027-08-16", "2027-08-16"],                                      // letzter Tag des Schuljahres
    ["2027-08-01", summer, "2027-08-16", "2027-08-16"],                                      // erster Tag des nächsten
  ]) for (const [school, monday] of [["gym", gym], ["gs", gs]]) {
    fresh(); at(today);
    const st = card({ school, weekdays: [{ ...MO, week: "A" }], freeDays }), what = school + " am " + today;
    assert.equal(question(st.el).montag, monday.split("-").reverse().join("."), what);
    answer(st.el, "B");
    assert.deepEqual((await saved(st, what)).schoolWeek, { monday, week: "B" }, what + ": gespeichert wird die vorgeschlagene Woche");
  }
});

test("B8/DM 4.2: Die Antwort geht mit dem Stundenplan in derselben Anfrage mit; danach fragt die Karte nicht noch einmal", async () => {
  at("2026-12-29");   // Ferien: die nächste Woche mit Unterricht beginnt am 11.01.2027
  const st = card({ weekdays: [MO, DO], freeDays: [free("2026-12-23", "2027-01-09")], classSize: 24 });
  const plan = [MO, { ...DO, week: "A" }], week = { monday: "2027-01-11", week: "B" };
  box(st.el).click();
  change(st.el, 2, { week: "nur A-Woche" }); answer(st.el, "B");
  const sent = await save(st);
  assert.deepEqual(sent.map((c) => c.method + " " + c.path), ["PATCH /api/teacher/courses/" + GYM], "eine einzige Anfrage");
  assert.deepEqual([sent[0].body.weekdays, sent[0].body.schoolWeek], [plan, week]);
  assert.deepEqual(st.saved.map((r) => [r.course.weekdays, r.weeks.gym]), [[plan, [week]]], "die Seite erfährt den neuen Stand");
  // 11.01. B-Woche, 04.01. A-Woche, also ist die laufende Woche ab dem 28.12. eine B-Woche
  assert.ok(!asks(st.el), "keine Frage mehr");
  const nu = again(st);
  assert.ok(!asks(nu.el), "auch beim nächsten Mal nicht"); assert.match(prose(nu.el), /Diese Woche.*ist eine B-Woche/);
  change(nu.el, 1, { min: "90" });
  assert.ok(!("schoolWeek" in (await saved(nu))), "die nächste Anfrage enthält keine Antwort mehr");
});

test("B8/DM 4.2: Nach dem Speichern gilt in der Karte die Antwort für die eigene Schule, nicht die der anderen", async () => {
  for (const [school, other] of [["gym", "gs"], ["gs", "gym"]]) {
    fresh();
    const st = card({ school, weekdays: [{ ...MO, week: "A" }], weeks: { [other]: KNOWN } });   // an der anderen Schule ist diese Woche eine A-Woche
    answer(st.el, "B"); await saved(st, school);
    assert.ok(!asks(st.el), school + ": keine Frage mehr");
    const nu = again(st);
    assert.ok(!asks(nu.el), school + ": auch beim nächsten Mal nicht"); assert.match(prose(nu.el), /Diese Woche.*ist eine B-Woche/, school);
  }
});
test("B8/DM 4.2: Ist das Kästchen beim Speichern wieder aus, geht keine Antwort mit – sie gälte sonst für die ganze Schule", async () => {
  for (const school of ["gym", "gs"]) {
    fresh();
    const st = card({ school, weekdays: [MO] });
    box(st.el).click(); answer(st.el, "A"); box(st.el).click();
    assert.ok(!("schoolWeek" in (await saved(st, school))), school);
  }
});
test("B8: Kästchen aus und wieder an – gespeichert wird die Antwort, die dasteht", async () => {
  const st = card({ weekdays: [MO] });
  box(st.el).click(); answer(st.el, "B", "25.01.2027"); box(st.el).click(); box(st.el).click();
  const q = question(st.el), { schoolWeek: w } = await saved(st);
  assert.deepEqual(w ? [w.monday.split("-").reverse().join("."), w.week + "-Woche"] : null, q.antwort ? [q.montag, q.antwort] : null);
});
test("Jede Eingabe in den Kurseinstellungen meldet sich (onChange) – sonst ginge sie bei „Klassen ändern“ still verloren", () => {
  let n = 0;
  const el = CC.courseSettingsCard({ course: wire(entry("gym", { weekdays: [MO, DI] })), weeks: { gym: [], gs: [] }, freeDays: [], onSaved() {}, onChange: () => { n++; } });
  $("#app").append(el);
  const steps = {
    Wochentag: () => change(el, 1, { day: "Freitag" }), Beginn: () => change(el, 1, { time: "10:15" }), Dauer: () => change(el, 1, { min: "90" }), "Kästchen": () => box(el).click(),
    Woche: () => change(el, 1, { week: "nur A-Woche" }), Montag: () => put(question(el).tage, "25.01.2027"), Antwort: () => question(el).radios[1].click(),
    "Hinzufügen": () => adder(el).click(), Entfernen: () => field(el, "Termin 1 entfernen").click(), "Schülerzahl": () => put(field(el, SIZE.gym), "25"),
  };
  for (const [what, step] of Object.entries(steps)) { const before = n; step(); assert.ok(n > before, what); }
});

test("B8: Statt der vorgeschlagenen lässt sich eine spätere Woche nennen; die Antwort zählt auch, wenn (noch) jeder Termin jede Woche stattfindet", async () => {
  const st = card({ school: "gs", weekdays: [MO] });
  box(st.el).click();
  answer(st.el, "B", "25.01.2027"); answer(st.el, "A");   // umentschieden
  assert.deepEqual([question(st.el).montag, question(st.el).antwort], ["25.01.2027", "A-Woche"]);
  const { weekdays, schoolWeek } = await saved(st);
  assert.deepEqual([weekdays, schoolWeek], [[MO], { monday: "2027-01-25", week: "A" }]);
});

test("B8: Ohne Antwort gibt es eine Meldung mit dem Fokus in der Frage und keine Anfrage; mit der Antwort geht es weiter", async () => {
  for (const [school, other] of [["gym", "gs"], ["gs", "gym"]]) {
    fresh();
    const st = card({ school, weekdays: [MO, DO], weeks: { [other]: KNOWN } });
    box(st.el).click(); change(st.el, 2, { week: "nur A-Woche" });
    await refused(st, school, () => inQuestion(st.el), /A-Woche.*B-Woche/);
    answer(st.el, "A");
    const { weekdays, schoolWeek } = await saved(st, school);
    assert.deepEqual([weekdays[1].week, schoolWeek.week], ["A", "A"], school);
  }
});

test("B8/DM 4.2: Steht die Woche fest, nennt die Karte nur, ob diese Woche eine A- oder B-Woche ist; sie fragt nicht und schickt keine Antwort mit", async () => {
  for (const [today, weeks, letter, other, monday] of [
    ["2027-01-13", { "2027-01-11": "A" }, "A", "B", "11.01.2027"], ["2027-01-13", { "2027-01-04": "A" }, "B", "A", "11.01.2027"],
    ["2027-01-17", { "2027-01-11": "B" }, "B", "A", "11.01.2027"],                        // Sonntag: noch dieselbe Woche
    ["2027-01-05", { "2026-12-21": "A" }, "A", "B", "04.01.2027"],                        // über KW 53 und den Jahreswechsel: 21.12. A, 28.12. B, 04.01. A
    ["2026-12-29", { "2027-01-11": "A" }, "A", "B", "28.12.2026"],                        // vor der ersten Zeile zählt es rückwärts: 04.01. B, 28.12. A
    ["2027-02-01", { "2026-08-31": "B", "2027-01-25": "B" }, "A", "B", "01.02.2027"],     // ab dem 25.01. getauscht: 25.01. B, 01.02. A
  ]) for (const school of ["gym", "gs"]) {
    fresh(); at(today);
    const known = Object.entries(weeks).map(([monday, week]) => ({ monday, week })), what = school + " am " + today;
    const st = card({ school, weekdays: [{ ...MO, week: "A" }], weeks: { [school]: known } });
    assert.ok(!asks(st.el), what + ": keine Frage");
    assert.match(prose(st.el), new RegExp("Diese Woche.*ist eine " + letter + "-Woche(?!n)"), what);
    assert.doesNotMatch(prose(st.el), new RegExp(other + "-Woche(?!n)"), what);
    assert.match(prose(st.el), new RegExp("Diese Woche.*" + monday + ".*" + letter + "-Woche"), what + ": der Montag dieser Woche");
    assert.deepEqual([/Gymnasium/, /Grundschule/].map((re) => re.test(prose(st.el))), [school === "gym", school === "gs"], what + ": gilt für diese Schule");
    assert.ok(!("schoolWeek" in (await saved(st, what))), what + ": keine Antwort in der Anfrage");
  }
});

/* ---------- Beginn (B8, DM 4.1) ---------- */
test("DM 4.1: Ein neuer Termin braucht an beiden Schulen einen Beginn – auch, wenn er sonst einem älteren ohne Beginn gleicht", async () => {
  for (const [school, before] of [["gym", [MO, OLD]], ["gs", [MO]]]) {
    fresh();
    const st = card({ school, weekdays: before }), n = add(st.el, { day: "Mittwoch", min: "45" });
    assert.equal(of(st.el, "time", n).value, "", school + ": der Beginn ist leer, nicht vom vorigen Termin übernommen");
    await refused(st, school, (el) => el === of(st.el, "time", n), /Beginn|Uhrzeit/);
    change(st.el, n, { time: "12:30" });
    assert.deepEqual((await saved(st, school)).weekdays, [...before, { day: 3, minutes: 45, time: "12:30" }], school);
  }
});

test("DM 4.1 (Gymnasium): Ältere Termine ohne Beginn lassen sich unverändert weiter speichern – auch, wenn daneben etwas dazukommt oder wegfällt", async () => {
  const friday = { day: 5, minutes: 90, time: null, week: "B" };
  let st = card({ weekdays: [MO, OLD, friday], weeks: { gym: KNOWN }, classSize: 24 });
  assert.deepEqual((await saved(st)).weekdays, [MO, OLD, friday], "nichts geändert");
  st = again(st);
  put(field(st.el, "Schülerzahl"), "25");
  assert.deepEqual((await saved(st)).weekdays, [MO, OLD, friday], "nur die Schülerzahl geändert");
  st = again(st);
  field(st.el, "Termin 1 entfernen").click();
  add(st.el, { day: "Dienstag", time: "09:50", min: "90" });
  assert.deepEqual((await saved(st)).weekdays, [OLD, friday, DI], "ein Termin weg, ein anderer mit Beginn dazu");
  st = again(st);
  change(st.el, 1, { day: "Donnerstag", min: "90", week: "nur A-Woche" }); change(st.el, 1, { day: "Mittwoch", min: "45", week: "jede Woche" });
  change(st.el, 1, { time: "10:00" }); change(st.el, 1, { time: "" });
  assert.deepEqual((await saved(st)).weekdays, [OLD, friday, DI], "umgestellt und wieder zurück");
});

test("B8 (Gymnasium): Wer einen älteren Termin ohne Beginn ändert, trägt den Beginn ein; auch ein vorhandener Beginn lässt sich nicht löschen", async () => {
  for (const [weekday, values] of [[OLD, { day: "Donnerstag" }], [OLD, { min: "90" }], [OLD, { week: "nur A-Woche" }], [DI, { time: "" }]]) {
    fresh();
    const st = card({ weekdays: [MO, weekday], weeks: { gym: KNOWN } }), what = JSON.stringify(values);
    box(st.el).click(); change(st.el, 2, values);
    await refused(st, what, (el) => el === of(st.el, "time", 2), /Beginn|Uhrzeit/);
    change(st.el, 2, { time: "10:45" });
    assert.equal((await saved(st, what)).weekdays[1].time, "10:45", what);
  }
});

test("DM 4.1 (Grundschule): Jeder Termin braucht einen Beginn – auch ein schon gespeicherter, an dem niemand etwas geändert hat", async () => {
  const st = card({ school: "gs", weekdays: [MO, OLD, DO], classSize: 20 });
  put(field(st.el, SIZE.gs), "21");
  await refused(st, "Termin 2 ohne Beginn", (el) => el === of(st.el, "time", 2), /Beginn|Uhrzeit/);
  change(st.el, 2, { time: "10:45" });
  assert.deepEqual((await saved(st)).weekdays, [MO, { ...OLD, time: "10:45" }, DO]);
});

/* ---------- Zwei Termine zur selben Zeit, Dauer, Höchstzahl (B8, DM 4.1) ---------- */
const inRow = (st, ...ns) => (el) => ns.some((n) => ["day", "time", "week"].some((key) => named(st.el, NAME[key](n)).includes(el)));

test("B8: Zwei Termine am selben Tag zur selben Zeit gehen nur, wenn einer in der A-Woche und der andere in der B-Woche liegt", async () => {
  const E = "jede Woche", A = "nur A-Woche", B = "nur B-Woche", letter = { [E]: null, [A]: "A", [B]: "B" };
  for (const [first, second, ok] of [[E, E, false], [A, E, false], [E, B, false], [A, A, false], [B, B, false], [A, B, true], [B, A, true]]) {
    fresh();
    const st = card({ weekdays: [MO, DI], weeks: { gym: KNOWN } }), what = first + " und " + second;
    box(st.el).click(); change(st.el, 2, { week: first }); add(st.el, { day: "Dienstag", time: "09:50", week: second });
    if (ok) assert.deepEqual((await saved(st, what)).weekdays.map((w) => w.week || null), [null, letter[first], letter[second]], what);
    else await refused(st, what, inRow(st, 2, 3), /gibt es schon einen Termin/);
  }
  let st = card({ weekdays: [{ ...DI, week: "A" }, { ...DI, week: "B" }], weeks: { gym: KNOWN } });
  add(st.el, { day: "Dienstag", time: "11:40" }); add(st.el, { day: "Mittwoch", time: "09:50" });
  assert.equal((await saved(st)).weekdays.length, 4, "andere Zeit oder anderer Tag: erlaubt");
  st = again(st);
  change(st.el, 3, { time: "09:50", week: "nur A-Woche" });
  await refused(st, "ein dritter zur selben Zeit fällt immer mit einem der beiden zusammen", inRow(st, 1, 2, 3), /gibt es schon einen Termin/);
  fresh();
  const first = card({ weekdays: [MO, DI] });
  change(first.el, 1, { day: "Dienstag", time: "09:50" });
  await refused(first, "geändert ist der erste, der zweite steht unverändert da", inRow(first, 1, 2), /gibt es schon einen Termin/);
});

test("B8: Sind A- und B-Wochen ausgeschaltet, passen zwei Termine zur selben Zeit nicht mehr nebeneinander", async () => {
  const st = card({ weekdays: [{ ...DI, week: "A" }, { ...DI, week: "B" }], weeks: { gym: KNOWN } });
  D.userClick(box(st.el));
  await agree();
  await refused(st, "beide jede Woche", inRow(st, 1, 2), /gibt es schon einen Termin/);
});

test("DM 4.1: Ein Termin dauert 20 bis 240 Minuten – sonst eine Meldung mit dem Fokus in der Dauer, statt ihn still wegzulassen oder zu ändern", async () => {
  for (const min of ["19", "241", "", "0", "67.5"]) {
    fresh();
    const st = card({ weekdays: [MO, DI] });
    change(st.el, 2, { min });
    await refused(st, "„" + min + "“ Minuten", (el) => el === of(st.el, "min", 2), /20.*240/);
  }
  fresh();
  const st = card({ weekdays: [MO, DI] });
  change(st.el, 1, { min: "20" }); change(st.el, 2, { min: "240" });
  assert.deepEqual((await saved(st)).weekdays.map((w) => w.minutes), [20, 240], "die Grenzen selbst gelten noch");
});

test("DM 4.1: Höchstens zehn Termine – beim zehnten ist „+ Termin pro Woche“ aus und nach dem Entfernen wieder an", async () => {
  const nine = [1, 2, 3, 4, 5, 1, 2, 3, 4].map((day, i) => ({ day, minutes: 45, time: i < 5 ? "08:00" : "10:45" }));
  const st = card({ weekdays: nine });
  assert.equal(adder(st.el).disabled, false, "neun: noch einer geht");
  assert.equal(add(st.el, { day: "Freitag", time: "10:45" }), 10);
  assert.equal(adder(st.el).disabled, true, "zehn: Schluss");
  adder(st.el).click();
  assert.equal(count(st.el), 10);
  assert.equal((await saved(st)).weekdays.length, 10, "alle zehn werden gespeichert");
  const nu = again(st);
  assert.equal(adder(nu.el).disabled, true, "auch nach dem Speichern");
  field(nu.el, "Termin 4 entfernen").click();
  assert.deepEqual([adder(nu.el).disabled, add(nu.el)], [false, 10]);
});

/* ---------- Fokus, Fehler des Servers, Schülerzahl, Namen ---------- */
test("Hinzufügen setzt den Fokus in den neuen Termin; Entfernen nimmt genau diesen Termin weg und lässt den Fokus im Stundenplan", async () => {
  const st = card({ weekdays: [MO, DI] });
  const inPlan = () => /Termin|A- und B-Wochen/.test(nameOf(document.activeElement)) && st.el.contains(document.activeElement);
  const remove = (n) => { field(st.el, "Termin " + n + " entfernen").focus(); D.press("Enter"); assert.ok(inPlan(), "Fokus nach dem Entfernen – ist " + focused()); };
  adder(st.el).focus(); D.press("Enter");
  assert.ok(document.activeElement === of(st.el, "day", 3), "Fokus im ersten Feld des neuen Termins – ist " + focused());
  change(st.el, 3, { day: "Donnerstag", time: "11:40", min: "60" }); change(st.el, 1, { time: "08:05" });
  remove(2);
  assert.deepEqual(shown(st.el), ["Montag | 08:05 | 45", "Donnerstag | 11:40 | 60"], "der zweite ist weg, die anderen behalten auch ihre ungespeicherten Angaben");
  remove(2); remove(1);
  assert.deepEqual([count(st.el), (await saved(st)).weekdays], [0, []], "auch ein leerer Stundenplan lässt sich speichern");
});

test("Meldet der Server einen Fehler, bleiben alle Eingaben stehen – der zweite Versuch schickt dasselbe noch einmal", async () => {
  const st = card({ weekdays: [MO, OLD], classSize: 24 }), bodies = [];
  box(st.el).click();
  change(st.el, 1, { day: "Freitag", time: "07:45", min: "90", week: "nur B-Woche" }); add(st.el, { day: "Dienstag", time: "12:30", min: "60" });
  put(field(st.el, "Schülerzahl"), "26"); answer(st.el, "A", "18.01.2027");
  const before = look(st);
  for (const fail of [new ApiError("Keine Verbindung zum Server.", 0), new ApiError("Ein Termin pro Woche ist ungültig.", 400, { code: "bad_request" })]) {
    st.fail = fail;
    bodies.push(await saved(st));
    assert.deepEqual(look(st), before, fail.message);
    assert.deepEqual([status(st).dataset.state, text(status(st)), st.saved.length], ["err", fail.message, 0], "die Karte nennt den Grund und gilt nicht als gespeichert");
  }
  st.fail = null;
  bodies.push(await saved(st));
  const { classSize, ...plan } = bodies[0];
  assert.deepEqual(plan.weekdays, [{ day: 5, minutes: 90, time: "07:45", week: "B" }, OLD, { day: 2, minutes: 60, time: "12:30" }]);
  assert.deepEqual(plan.schoolWeek, { monday: "2027-01-18", week: "A" });
  assert.deepEqual([bodies[1], bodies[2], Number(classSize)], [bodies[0], bodies[0], 26]);
  assert.deepEqual([status(st).dataset.state, st.saved.length], ["ok", 1], "jetzt gespeichert");
});

test("Schülerzahl: ein leeres Feld wird als null gespeichert, sonst die Zahl; danach zeigt die Karte, was der Server gespeichert hat", async () => {
  for (const [school, before, typed, want] of [["gym", 24, null, 24], ["gym", 24, "", null], ["gym", null, null, null], ["gs", 22, "", null], ["gs", null, "19", 19]]) {
    fresh();
    const st = card({ school, weekdays: [MO], classSize: before }), what = school + ": " + before + " → „" + typed + "“";
    const size = () => field(st.el, SIZE[school]), value = (n) => (n === null ? "" : String(n));
    assert.equal(size().value, value(before), what);
    if (typed !== null) put(size(), typed);
    const body = await saved(st, what);
    assert.ok("classSize" in body, what + ": immer dabei – eine fehlende Angabe ließe die alte Zahl stehen");
    assert.equal(body.classSize === null ? null : Number(body.classSize), want, what);
    assert.equal(size().value, value(want), what + ": nach dem Speichern");
  }
});

test("Vorlesegeräte: Jedes Feld und jeder Knopf hat einen eigenen Namen, jede Gruppe eine Beschriftung – mit und ohne A-/B-Wochen, auch nach dem Entfernen", async () => {
  for (const school of ["gym", "gs"]) for (const weeks of [{}, { [school]: KNOWN }]) {
    fresh();
    const st = card({ school, weekdays: [MO, DI, DO], weeks });
    const check = (what) => {
      const names = controls(st.el).map(nameOf), twice = names.filter((x, i) => names.indexOf(x) !== i);
      assert.deepEqual(controls(st.el).filter((el) => !nameOf(el)).map((el) => el.tagName + "." + el.className), [], what + ": Felder ohne Namen");
      assert.deepEqual(twice, [], what + ": Namen, die es doppelt gibt");
      for (const g of $$("fieldset", st.el)) assert.ok(g.firstElementChild.tagName === "LEGEND" && text(g.firstElementChild), what + ": Gruppe mit Beschriftung");
      for (const l of $$("label[for]", st.el)) assert.equal($$("#" + l.getAttribute("for")).length, 1, what + ": „" + text(l) + "“ gehört zu genau einem Feld");
      assert.deepEqual(named(st.el, /^Wochentag des Termins/).map((el) => Number(nameOf(el).match(/\d+/)[0])), shown(st.el).map((_, i) => i + 1), what + ": durchgezählt");
    };
    check("ohne Häkchen"); box(st.el).click(); check("mit Häkchen");
    field(st.el, "Termin 2 entfernen").click(); check("nach dem Entfernen");
    assert.equal(text($("#" + st.el.getAttribute("aria-labelledby"))), "Kurseinstellungen", "die Karte heißt nach ihrer Überschrift");
  }
});

/* ---------- Derselbe Baustein im Formular „Neue Klasse / neuer Kurs“ (B3) ---------- */
const pick = (root, ...names) => { for (const name of names) field(root, name).click(); };
const KLASSE = ["Gymnasium", "Politik und Wirtschaft", "Jahrgang 8", "8A"], KURS_2A = ["Grundschule", "Jahrgang 2", "2a", "Religion (evangelisch)"];
/* das Formular → {el, alert() = Meldung, submit() → die Anfragen, die beim Absenden hinausgingen} */
async function openForm(calls) {
  await CL.newClassPage();
  await idle();
  const el = $("form");
  return { el, alert: () => text($('[role="alert"]', el)), submit: async () => { const n = calls.length; D.fire(el, "submit"); await idle(); return calls.slice(n); } };
}
function newClass(weeks, freeDays = []) {   // weeks = bekannte A-Wochen je Schule
  const all = { gym: [], gs: [], ...wire(weeks) }, cfg = { grades: ["8"], gradeNotes: {}, rules: "", complete: true, courseMode: false, courses: {} };
  return openForm(server([
    [/^GET \/api\/teacher\/courses$/, () => ({ ok: true, courses: [], schoolYear: "2026/27", weeks: all, freeDays })],
    [/^GET \/api\/teacher\/subjects$/, () => ({ subjects: { powi: cfg, evrel: cfg, ethik: cfg } })],
    [/^POST \/api\/teacher\/courses$/, (b) => {
      keepWeek(all, b.school, b.weekdays, b.schoolWeek);
      return { ok: true, course: entry(b.school, { weekdays: b.weekdays }), weeks: all, freeDays };
    }],
  ]));
}

test("B3: Das Formular fragt „Wann findet der Unterricht statt?“ mit demselben Baustein; Termine und Antwort gehen mit der neuen Klasse in einer Anfrage hinaus", async () => {
  for (const [school, other, fields, id] of [["gym", "gs", KLASSE, GYM], ["gs", "gym", KURS_2A, GS]]) {
    fresh();
    const f = await newClass({ [other]: KNOWN }, [free("2027-01-11", "2027-01-22", school)]);   // diese und die nächste Woche frei, nur an dieser Schule
    pick(f.el, ...fields);
    const when = $$("fieldset", f.el).find((x) => text(x.firstElementChild) === "Wann findet der Unterricht statt?");
    assert.ok(when && adder(when) && box(when), school + ": Termine und Kästchen stehen in dieser Gruppe");
    add(when, { day: "Dienstag", time: "09:50", min: "90" }); box(when).click();
    add(when, { day: "Donnerstag", time: "11:40", min: "45", week: "nur A-Woche" });
    assert.deepEqual(await f.submit(), [], school + ": ohne Antwort auf die Frage nach der A-Woche keine Anfrage");
    assert.ok(inQuestion(when), school + ": Fokus in der Frage – ist " + focused()); assert.match(f.alert(), /A-Woche/, school);
    assert.equal(question(when).montag, "25.01.2027", school + ": vorgeschlagen ist die nächste Woche mit Unterricht an dieser Schule");
    answer(when, "B");
    const sent = await f.submit();
    assert.deepEqual(sent.map((c) => c.method + " " + c.path), ["POST /api/teacher/courses"], school);
    const { weekdays, schoolWeek, classSize } = sent[0].body;
    assert.deepEqual([sent[0].body.school, weekdays, schoolWeek, classSize], [school, [DI, { ...DO, week: "A" }], { monday: "2027-01-25", week: "B" }, null]);
    assert.deepEqual(globalThis.__go, ["#/lk/klassen/" + id], school + ": danach zur Klasse");
  }
});

test("B3/DM 4.1: Im Formular ist jeder Termin neu – ohne Beginn geht es nicht weiter, auch nach einem Wechsel der Schule; gefragt wird nach der A-Woche der gewählten", async () => {
  const f = await newClass({ gs: KNOWN }), on = () => { if (!box(f.el).checked) box(f.el).click(); };
  pick(f.el, ...KLASSE);
  add(f.el, { day: "Dienstag", time: "", min: "45" });
  pick(f.el, "Grundschule"); on();
  assert.ok(!asks(f.el), "Grundschule: schon bekannt"); assert.match(prose(f.el), /Diese Woche.*ist eine A-Woche/);
  pick(f.el, ...KLASSE); on();
  assert.ok(asks(f.el), "Gymnasium: noch nicht bekannt");
  assert.equal(count(f.el), 1, "der Termin bleibt beim Wechsel der Schule stehen");
  assert.deepEqual(await f.submit(), [], "ohne Beginn keine Anfrage");
  assert.ok(document.activeElement === of(f.el, "time", 1), "Fokus im Beginn – ist " + focused()); assert.match(f.alert(), /Beginn|Uhrzeit/);
});

/* ---------- Derselbe Baustein in den Rahmendaten einer Einheit (B8) ---------- */
const UID = "u1u1u1u1u1u1u1u1", FRAME = "Rahmendaten der Einheit";
/* die Seite einer Einheit → {frame() = Karte der Rahmendaten, press(Karte, Knopf) und save() → die Anfragen, die etwas ändern} */
async function openUnit(id, calls) {
  await UN.unitPage(id);
  await idle();
  const section = (title) => $$("main section").find((s) => $("h2", s) && text($("h2", s)) === title);
  const press = async (title, name) => { const n = calls.length; field(section(title), name).click(); await idle(); return calls.slice(n).filter((c) => c.method !== "GET"); };
  return { frame: () => section(FRAME), press, save: () => press(FRAME, "Speichern und Termine berechnen") };
}
async function unitPage(weekdays, school = "gym") {   // st.fail = Fehler beim Speichern, st.loads = wie oft die Einheit geladen wurde
  const st = { fail: null, loads: 0 }, all = { gym: [], gs: [] }, course = entry(school);
  let unit = { id: UID, subject: course.subject, klass: course.groupKey, courseId: course.id, title: "Zusammen leben", status: "entwurf", version: 4, source: null,
    params: { start: "2027-01-18", end: "2027-03-19", exam: null, weekdays, breaks: [], notes: "" }, plan: {}, rows: [], course: null, slots: [], lessons: [],
    createdAt: 1, updatedAt: 1 };
  const calls = server([
    [/^GET \/api\/teacher\/units\/\w+$/, () => { st.loads++; return { unit }; }],
    [/^GET \/api\/teacher\/units\/\w+\/share$/, () => ({ lessons: [] })],
    [/^GET \/api\/teacher\/courses$/, () => ({ ok: true, courses: [course], schoolYear: "2026/27", weeks: all, freeDays: [] })],
    [/^GET \/api\/teacher\/basis\?/, () => ({ missing: [], docs: [] })],
    [/^GET \/api\/teacher\/competences\/\w+$/, () => ({ lists: { sek1: null, ob: null }, docs: { kcSek1: false, kcgo: false } })],
    [/^PATCH \/api\/teacher\/units\/\w+$/, (b) => {
      if (st.fail) throw st.fail;
      keepWeek(all, school, b.params.weekdays, b.schoolWeek);
      const abWeeks = b.params.weekdays.some((w) => w.week) ? { abWeeks: all[school] } : {};
      unit = { ...unit, version: unit.version + 1, params: { ...unit.params, ...b.params, ...abWeeks } };
      return { unit };
    }],
  ]);
  return Object.assign(st, await openUnit(UID, calls));
}

test("B8: In den Rahmendaten bleibt ein leerer Stundenplan leer – kein „Montag, 45 Minuten“; das Formular schickt baseVersion", async () => {
  const st = await unitPage([]);
  assert.equal(count(st.frame()), 0, "kein Termin, den niemand eingetragen hat");
  const sent = await st.save();
  assert.deepEqual(sent.map((c) => [c.body.params.weekdays, c.body.baseVersion]), [[[], 4]]);
  assert.equal(count(st.frame()), 0, "auch nach dem Speichern");
  assert.deepEqual((await st.save()).map((c) => c.body.baseVersion), [5], "danach mit der neuen Version");
});

test("B8: Hat sich die Einheit inzwischen geändert, melden die Rahmendaten den Konflikt wie die Tabelle; „Abbrechen“ lässt die Eingaben stehen", async () => {
  const st = await unitPage([MO]);
  add(st.frame(), { day: "Dienstag", time: "09:50", min: "60" });
  st.fail = new ApiError("Die Einheit wurde inzwischen geändert.", 409, { code: "unit_conflict" });
  const asked = async (title, name) => {   // → Überschrift und Text der Rückfrage
    assert.equal((await st.press(title, name)).length, 1, title);
    await D.sleep(40);
    assert.ok(dialog(), title + ": Rückfrage");
    return [text($("h2", dialog())), text($(".body", dialog()))];
  };
  const mine = await asked(FRAME, "Speichern und Termine berechnen");
  await agree("Abbrechen");
  assert.deepEqual([st.loads, shown(st.frame())], [1, ["Montag | 08:00 | 45", "Dienstag | 09:50 | 60"]], "nicht neu geladen, nichts verloren");
  assert.deepEqual(await asked("Ablauf der Unterrichtseinheit", "Änderungen speichern"), mine, "dieselbe Meldung wie an der Tabelle");
  await agree();
  assert.deepEqual([st.loads, shown(st.frame())], [2, ["Montag | 08:00 | 45"]], "neu geladen: der gespeicherte Stand");
});

test("B8: Auch in den Rahmendaten geht die Antwort in derselben Anfrage mit; ältere Termine ohne Beginn bleiben nur am Gymnasium speicherbar, geänderte nicht", async () => {
  let st = await unitPage([OLD, DO]);
  box(st.frame()).click(); change(st.frame(), 2, { week: "nur B-Woche" });
  assert.deepEqual(await st.save(), [], "ohne Antwort keine Anfrage");
  assert.ok(inQuestion(st.frame()), "Fokus in der Frage – ist " + focused()); assert.match($$("#toasts .toast").map(text).join(" · "), /A-Woche/, "Meldung");
  answer(st.frame(), "A", "18.01.2027");
  const sent = await st.save();
  assert.deepEqual(sent.map((c) => [c.body.params.weekdays, c.body.schoolWeek]), [[[OLD, { ...DO, week: "B" }], { monday: "2027-01-18", week: "A" }]]);
  assert.ok(box(st.frame()).checked && !asks(st.frame()), "gespeichert: die Frage kommt nicht noch einmal");
  assert.match(prose(st.frame()), /Diese Woche.*ist eine B-Woche/);   // die Woche ab dem 18.01. ist eine A-Woche
  change(st.frame(), 1, { day: "Freitag" });
  const noTime = async (n, what) => {
    assert.deepEqual(await st.save(), [], what + ": keine Anfrage");
    assert.ok(document.activeElement === of(st.frame(), "time", n), what + ": Fokus im Beginn – ist " + focused());
  };
  await noTime(1, "geändert ohne Beginn");
  fresh();
  st = await unitPage([DO, OLD], "gs");
  await noTime(2, "Grundschule, unverändert ohne Beginn");
  change(st.frame(), 2, { time: "10:45" });
  assert.deepEqual((await st.save()).map((c) => c.body.params.weekdays), [[DO, { ...OLD, time: "10:45" }]]);
});

test("B8: Meldet der Server beim Speichern der Rahmendaten einen anderen Fehler, bleiben die Eingaben stehen", async () => {
  const st = await unitPage([MO]);
  add(st.frame(), { day: "Dienstag", time: "09:50", min: "60" });
  st.fail = new ApiError("Keine Verbindung zum Server.", 0);
  assert.equal((await st.save()).length, 1);
  assert.deepEqual([st.loads, shown(st.frame())], [1, ["Montag | 08:00 | 45", "Dienstag | 09:50 | 60"]]);
  assert.match($$("#toasts .toast").map(text).join(" · "), /Keine Verbindung/);
});

/* ---------- Alle drei Stellen gegen die echten Routen ---------- */
/* leere Datenbank im Speicher, angemeldete Lehrkraft → {api, calls, no: Ablehnungen des Servers} */
async function realServer() {
  const c = fakeCtx(), token = "lehrkraft-token-stundenplan", no = [], headers = { "Content-Type": "application/json", Authorization: "Bearer " + token };
  await c.db.prepare("INSERT INTO teacher_tokens(token_hash, device_hash, created_at, expires_at, last_used) VALUES(?1, 'd', 1, 4e12, 4e12)").bind(await sha256Hex(token)).run();
  const calls = serve(async (method, path, body) => {
    const req = new Request("https://unterricks.test" + path, { method, headers, body: body && JSON.stringify(body) });
    const res = await worker.fetch(req, c.env, { waitUntil: () => {} }), r = await res.json();
    if (res.ok) return r;
    no.push(method + " " + path + ": " + res.status + " " + r.error);
    throw new ApiError(r.error, res.status, r);
  });
  return { calls, no, api: globalThis.__tapi };
}

test("Abnahme 24 an den echten Routen: Die Frage nach der A-Woche kommt je Schule einmal, ob im Formular, in den Kurseinstellungen oder in den Rahmendaten", async () => {
  const { api, calls, no } = await realServer(), list = () => api("GET", "/api/teacher/courses");
  // die 8A über die bisherige Route und ein zweiter Kurs der Grundschule, beide noch ohne Termine: Nur dann trägt die Karte „Kurseinstellungen“ welche ein (Umbau 3.H4)
  await api("PUT", "/api/teacher/course-settings", { body: { subject: "powi", klass: "8A", weekdays: [], classSize: 24 } });
  const { course: bare } = await api("POST", "/api/teacher/courses", { body: { school: "gs", grade: 3, classes: ["b"], religion: true, schoolYear: "2026/27", weekdays: [], classSize: 20 } });
  // Formular: Die 8B ist die erste Klasse des Gymnasiums mit A- und B-Wochen; der Kurs der Grundschule kommt ohne dazu
  let f = await openForm(calls);
  pick(f.el, "Gymnasium", "Politik und Wirtschaft", "Jahrgang 8", "8B");
  add(f.el, { day: "Dienstag", time: "09:50", min: "90" }); box(f.el).click(); change(f.el, 1, { week: "nur A-Woche" });
  assert.ok(asks(f.el), "Formular: fürs Gymnasium noch nicht bekannt"); answer(f.el, "A", "18.01.2027");
  assert.equal((await f.submit()).length, 1);
  f = await openForm(calls);
  pick(f.el, ...KURS_2A); add(f.el, { day: "Montag", time: "08:00", min: "45" });
  assert.equal((await f.submit()).length, 1);
  assert.deepEqual([no, globalThis.__go.length], [[], 2], "beide angelegt");
  // Kurseinstellungen der 8A: keine Frage mehr
  let all = await list();
  const gym8A = all.courses.find((c) => c.groupKey === "8A"), gs = all.courses.find((c) => c.school === "gs" && c.id !== bare.id);
  let st = mount(gym8A, all.weeks, all.freeDays, calls);
  box(st.el).click();
  assert.ok(!asks(st.el), "Kurseinstellungen der 8A: beantwortet"); assert.match(prose(st.el), /Diese Woche.*ist eine B-Woche/);
  add(st.el, { day: "Donnerstag", time: "11:40", min: "45", week: "nur B-Woche" }); put(field(st.el, SIZE.gym), "");
  await saved(st);
  assert.deepEqual([no, st.saved.map((r) => [r.course.weekdays, r.course.classSize])], [[], [[[{ ...DO, week: "B" }], null]]], "gespeichert");
  assert.deepEqual(fixed(st), ["Termine: Do 11:40–12:25 (nur B-Woche)", "#/lk/stundenplan/" + gym8A.id], "danach ändert sie nur noch „Stundenplan ändern“");
  // Rahmendaten: Die Einheit der Grundschule fragt für ihre Schule
  const { unit } = await api("POST", "/api/teacher/units", { body: { subject: "gs", klass: gs.id, title: "Wasser" } }), u = await openUnit(unit.id, calls);
  box(u.frame()).click(); change(u.frame(), 1, { week: "nur B-Woche" });
  assert.ok(asks(u.frame()), "Rahmendaten: für die Grundschule noch nicht bekannt"); answer(u.frame(), "B", "18.01.2027");
  assert.equal((await u.save()).length, 1);
  assert.deepEqual([no, shown(u.frame()), asks(u.frame())], [[], ["Montag | 08:00 | 45 | nur B-Woche"], false], "gespeichert");
  all = await list();
  assert.deepEqual(all.weeks, { gym: [{ monday: "2027-01-18", week: "A" }], gs: [{ monday: "2027-01-18", week: "B" }] }, "eine Antwort je Schule");
  assert.deepEqual(fixed(mount(gs, all.weeks, all.freeDays, calls)), ["Termine: Mo 08:00–08:45", "#/lk/stundenplan/" + gs.id], "der Kurs mit Terminen");
  st = mount(all.courses.find((c) => c.id === bare.id), all.weeks, all.freeDays, calls);
  box(st.el).click();
  assert.ok(!asks(st.el), "Kurseinstellungen der Grundschule: beantwortet"); assert.match(prose(st.el), /Diese Woche.*ist eine A-Woche/);
});
test("B8/DM 4.2: Hat inzwischen ein anderes Gerät geantwortet, gilt in den Rahmendaten die Woche, die der Server behalten hat", async () => {
  for (const school of ["gym", "gs"]) {
    fresh();
    const { api, calls } = await realServer(), who = school === "gym" ? { subject: "powi", groupKey: "8A" } : { grade: 2, classes: ["a"], religion: true };
    const c = (await api("POST", "/api/teacher/courses", { body: { school, ...who, schoolYear: "2026/27", weekdays: [MO], classSize: 24 } })).course;
    const { unit } = await api("POST", "/api/teacher/units", { body: { subject: c.subject, klass: c.groupKey, title: "Wahlen" } }), u = await openUnit(unit.id, calls);
    box(u.frame()).click(); change(u.frame(), 1, { week: "nur B-Woche" }); answer(u.frame(), "B", "18.01.2027");
    const other = school === "gym" ? { subject: "powi", groupKey: "8B" } : { grade: 3, classes: ["a"], religion: true };
    await api("POST", "/api/teacher/courses", { body: { school, ...other, schoolYear: "2026/27", weekdays: [{ ...MO, week: "A" }], classSize: 24, schoolWeek: { monday: "2027-01-18", week: "A" } } });
    await u.save();
    assert.match(prose(u.frame()), /Diese Woche.*ist eine B-Woche/, school);
  }
});
