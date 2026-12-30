// Seite „Stundenplan ändern“, Karte „Stundenplan“ und die offenen Hinweise (Umbau 3.H4 Teil A; docs/umbau/DATENMODELL.md 4, 6 und 9): public/stundenplan.js, planpreview.js und planhints.js
// im Browser-Ersatz (fake-dom.mjs) gegen die echten Routen (worker/index.js über timetable-world.mjs). Geprüft wird, was die Lehrkraft sieht und was die Seite schickt: die drei Schritte, die
// Vorschau als einziger Weg zum Speichern, beide Knöpfe, A- und B-Wochen, „+ Klasse oder Kurs“, Meldungen mit dem Fokus im Feld und derselbe Hinweis an allen drei Stellen. Felder werden über
// den Namen gesucht, den ein Vorlesegerät nennt. Die Uhr steht; ohne andere Angabe ist Donnerstag, der 07.01.2027. Daten frei erfunden.
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
const { installDom, stubs } = await import("./fake-dom.mjs");
register(stubs);
const D = installDom({ hash: "#/lk/stundenplan" });
const W = await import("./timetable-world.mjs");
const { ctx, api, ok, make, gym, gs, unit, lesson, get, times, plan, stored, L, T, change: changeOf, save: saveNow, outside } = W;
const { ApiError } = await import("../../public/ui.js");
const SP = await import("../../public/stundenplan.js");
const PP = await import("../../public/planpreview.js");
const HT = await import("../../public/hometop.js");
const { reviseBox } = await import("../../public/grundschule.js");
const UN = await import("../../public/units.js");

/* ---------- Seite und Server ---------- */
const $ = (s, root = document) => root.querySelector(s), $$ = (s, root = document) => [...root.querySelectorAll(s)];
const text = (el) => (el ? el.textContent.replace(/\s+/g, " ").trim() : null);
// hold: {re, gate} hält die nächste passende Anfrage an, bis gate erfüllt ist; lose: der Server führt sie aus, aber die Antwort geht verloren; miss: {re, status, message}: sie scheitert, ohne dass der Server etwas tut
let c = null, calls = [], running = 0, hold = null, lose = null, miss = null;
const GONE = "Keine Verbindung zum Server.", missing = (re, status = 0, message = GONE) => { miss = { re, status, message }; };
globalThis.__tapi = async (method, path, o = {}) => {
  const body = o.body === undefined ? undefined : JSON.parse(JSON.stringify(o.body));
  calls.push({ method, path, body });
  running++;
  try {
    if (/\/(ai|mcp)\b/.test(path)) throw new Error("KI-Aufruf: " + path);
    if (hold && hold.re.test(method + " " + path)) { const g = hold.gate; hold = null; await g; }
    if (miss && miss.re.test(method + " " + path)) { const { status, message } = miss; miss = null; throw new ApiError(message, status, {}); }
    const { status, ...r } = await api(c, method, path.replace("/api/teacher", ""), body);
    if (lose && lose.test(method + " " + path)) { lose = null; throw new ApiError(GONE, 0, {}); }
    if (status !== 200) throw new ApiError(r.error, status, r);
    return JSON.parse(JSON.stringify(r));
  } finally { running--; }
};
async function idle() { for (let i = 0, quiet = 0; i < 1500 && quiet < 3; i++) { await D.sleep(1); quiet = running ? 0 : quiet + 1; } }
test.beforeEach(async () => {
  if (globalThis.__leave) globalThis.__leave();
  $$(".modal-back").forEach((x) => x.remove());
  $("#app").replaceChildren(); $("#toasts").replaceChildren(); document.body.focus && document._setFocus(null);
  globalThis.__go = []; globalThis.__domErrors = []; calls = []; hold = null; lose = null; miss = null;
  c = await ctx();
});
test.afterEach(() => { assert.deepEqual(globalThis.__domErrors, [], "kein Fehler in einem Ereignis der Seite"); assert.equal(outside(), 0, "kein Aufruf nach außen (Abnahme 11)"); });

const controls = (root) => $$("input, select, textarea, button, a", root);
const nameOf = (el) => {
  const label = el.getAttribute("aria-label") || (el.id && $('label[for="' + el.id + '"]')) || el.closest("label") || (["BUTTON", "A"].includes(el.tagName) ? el : null);
  return !label ? "" : typeof label === "string" ? label.trim() : text(label);
};
const named = (root, name) => controls(root).filter((el) => (name instanceof RegExp ? name.test(nameOf(el)) : nameOf(el) === name));
function field(root, name) {
  const found = named(root, name);
  assert.equal(found.length, 1, "genau ein Feld „" + name + "“ – es gibt: " + controls(root).map(nameOf).join(" · "));
  return found[0];
}
const options = (sel) => $$("option", sel).map(text), chosen = (sel) => text($$("option", sel).find((x) => x.value === sel.value));
function put(el, value) {   // eintragen bzw. auswählen (Auswahlfeld: der sichtbare Text) wie im Browser: Fokus, input, change
  const o = el.tagName === "SELECT" ? $$("option", el).find((x) => text(x) === value) : null;
  assert.ok(el.tagName !== "SELECT" || o, "„" + value + "“ steht nicht zur Wahl: " + options(el).join(" · "));
  el.focus(); el.value = o ? o.value : value; D.fire(el, "input"); D.fire(el, "change");
}
const click = (root, name) => { const el = field(root, name); el.focus(); el.click(); return el; };
const focused = () => { const el = document.activeElement; return el === document.body ? "" : nameOf(el) || text(el); };
const dialog = () => $$(".modal").at(-1) || null;

/* ---------- Die Seite „Stundenplan ändern“ ---------- */
const page = () => $("main"), step = (n) => $$(".tp-step", page())[n - 1], block = (k) => $("#tp-" + (k.id || k));
async function open(id) { await SP.timetablePage(id); await idle(); return page(); }
const when = (label, date) => { click(step(1), label); if (date) put(field(step(1), "Datum"), date); };
const what = (k, term, value) => put(field(block(k), term + ": Was ändert sich?"), value);
/* „wird zu“: Felder des neuen Termins; term = Text des alten bzw. „des neuen Termins 1“ */
const target = (root, of, { day, time, min, week } = {}) => {
  if (day) put(field(root, "Wochentag " + of), day);
  if (time !== undefined) put(field(root, "Beginn " + of + " (Uhrzeit)"), time);
  if (min) put(field(root, "Dauer " + of + " in Minuten"), min);
  if (week) put(field(root, "Woche " + of), week);
};
const show = async () => { click(step(3), "Vorschau anzeigen"); await idle(); };
/* Klasse herausgenommen: Fragen der Vorschau (Umbau 3.H4, B6) beantworten → so viele waren es */
const KEEP = "Ohne Termin behalten (empfohlen)", TRASH = "In den Papierkorb", asks = () => $$(".tp-ask", step(3)), answer = (label = KEEP) => asks().map((x) => click(x, label)).length;
const SHIFT = "Speichern und Sitzungen verteilen (empfohlen)", ONLY = "Nur speichern – Sitzungen bleiben";
/* Knöpfe zum Speichern: „aus“ | „an“, oder „–“, solange sie noch nicht zu sehen sind */
const buttons = (root = step(3)) => named(root, /^(Nur speichern|Speichern und|Sitzungen verschieben)/).map((b) => (b.closest(".hidden") ? "–" : b.disabled ? "aus" : "an"));
const note = (root = page()) => text($(".tp-note", root)), alerts = (root = page()) => $$('[role="alert"]', root).map(text).filter(Boolean);
/* Tabellen der Vorschau → Zeilen „Spalte | Spalte | Spalte“ */
const table = (root) => $$("tr", $("tbody", root)).map((tr) => [...tr.children].map(text).join(" | "));
const unitsOf = (root = page()) => $$(".tp-unit", root).map((u) => ({ name: text($("h3, h4", u)), rows: $("table", u) ? table(u) : [], more: $$("p, label", u).map(text) }));
const press = async (name, root = step(3)) => { click(root, name); await idle(); };
const sent = (method, path) => calls.filter((x) => x.method === method && x.path === "/api/teacher" + path);
const SAVE = /^POST .*\/timetable$/, UNSURE = " Ob schon gespeichert wurde, ist nicht sicher: Bitte wählen Sie denselben Knopf noch einmal – doppelt gespeichert wird dabei nichts.", LOST = GONE + UNSURE;
/* Was nimmt die Seite an? [Schritt 1 gesperrt, Schritt 2 gesperrt, „Vorschau anzeigen“ gesperrt, Knöpfe zum Speichern …] */
const locks = () => [step(1).inert, step(2).inert, field(step(3), "Vorschau anzeigen").disabled, ...buttons()], FREE = [false, false, false];
const cardSays = async () => { const { el } = SP.timetableCard(); await idle(); return text($(".tp-status", el)); };

const CAL = { start: "2027-01-07", end: "2027-01-29" };
const eight = (k, more = {}) => unit(c, k, { title: "Demokratie", ...CAL, dates: ["2027-01-04 08:00", "2027-01-05 08:00", "2027-01-11 08:00", "2027-01-12 08:00", "2027-01-18 08:00", "2027-01-19 08:00", "2027-01-25 08:00", "2027-01-26 08:00"], ...more });

test("A2: Drei Schritte untereinander; nichts ist vorgewählt, jede Klasse steht mit ihren Terminen von heute unter ihrer Schule, und jeder Termin „bleibt“", async () => {
  const a = await make(c, gym("8A", "Mo 08:00, Di 08:00")), b = await make(c, gs("Do 09:50 45"));
  await make(c, gym("9B", ""));
  await open();
  assert.deepEqual([text($("h1")), $$("h2", page()).map(text)], ["Stundenplan ändern", ["1. Ab wann gilt der neue Stundenplan?", "2. Was ändert sich?", "3. Vorschau"]]);
  assert.deepEqual([named(step(1), /^ab /).map((x) => [nameOf(x), x.checked]), field(step(1), "Datum").closest(".hidden") !== null], [[["ab sofort", false], ["ab einem Datum", false]], true]);
  assert.deepEqual($$("h3, h4", step(2)).map(text), ["Gymnasium", "8A (Politik und Wirtschaft)", "Grundschule", "Religion · Jahrgang 2 (Klassen 2a, 2b)"], "die 9B hat noch keine Termine");
  assert.deepEqual($$("select", block(a)).map((s) => [nameOf(s), chosen(s), options(s)]), ["Mo 08:00–08:40", "Di 08:00–08:40"].map((t) => [t + ": Was ändert sich?", "bleibt", ["bleibt", "wird zu …", "entfällt"]]));
  assert.deepEqual($$("select", block(b)).map(nameOf), ["Do 09:50–10:35: Was ändert sich?"]);
  assert.deepEqual([buttons(), calls.filter((x) => x.method !== "GET").length], [["–", "–"], 0], "gespeichert werden kann noch nichts");
});

test("Wunsch 4 auf der Seite: Ab Mi, 13.01.2027 wird aus Montag Donnerstag – die Vorschau zeigt Klasse und Stunden, gespeichert wird genau das, und die Karte sagt es", async () => {
  const k = await make(c, gym("8A", "Mo 08:00, Di 08:00")), u = eight(k);
  await open();
  when("ab einem Datum", "2027-01-13");
  what(k, "Mo 08:00–08:40", "wird zu …");
  assert.deepEqual([chosen(field(block(k), "Wochentag statt Mo 08:00–08:40")), field(block(k), "Beginn statt Mo 08:00–08:40 (Uhrzeit)").value, field(block(k), "Dauer statt Mo 08:00–08:40 in Minuten").value], ["Montag", "08:00", "40"], "mit dem alten Termin vorbelegt");
  target(block(k), "statt Mo 08:00–08:40", { day: "Donnerstag" });
  await show();
  assert.equal(note(), "2 Stunden bekommen einen neuen Termin.");
  assert.equal(text($(".tp-only", page())), "„Nur speichern“: Der neue Stundenplan gilt, die Sitzungen bleiben auf ihren alten Terminen. Verteilen können Sie sie später in der Einheit.");
  assert.deepEqual([$$(".tp-preview .tp-table", page()).length, table($$(".tp-table", page())[0])], [2, ["8A (Politik und Wirtschaft) | Mo 08:00–08:40, Di 08:00–08:40 | Di 08:00–08:40, Do 08:00–08:40"]]);
  assert.deepEqual(unitsOf(), [{ name: "8A · PoWi: „Demokratie“", more: [], rows: ["Stunde 5 „Stunde 5“ | Mo, 18.01.2027, 08:00 Uhr | Do, 14.01.2027, 08:00 Uhr", "Stunde 7 „Stunde 7“ | Mo, 25.01.2027, 08:00 Uhr | Do, 21.01.2027, 08:00 Uhr"] }]);
  assert.deepEqual([buttons(), focused()], [["an", "an"], "3. Vorschau"]);
  await press(SHIFT);
  const [pre] = sent("POST", "/timetable/preview"), [save] = sent("POST", "/timetable");
  assert.deepEqual(pre.body, { from: "2027-01-13", classes: [{ id: k.id, terms: [{ from: T("Mo 08:00"), to: T("Do 08:00") }, { from: T("Di 08:00"), to: T("Di 08:00") }] }] });
  assert.deepEqual({ ...save.body, check: undefined, key: undefined }, { ...pre.body, shift: true, check: undefined, key: undefined }); assert.ok(save.body.check);
  assert.match(save.body.key, /^[0-9a-f]{16}$/);
  assert.deepEqual([globalThis.__go, times(await get(c, k.id))], [["#/lk/einstellungen"], ["2026-08-01: Mo 08:00, Di 08:00", "2027-01-13: Di 08:00, Do 08:00"]]);
  assert.equal(plan(c, u), "01-04 08:00, 01-05 08:00, 01-11 08:00, 01-12 08:00, 01-14 08:00, 01-19 08:00, 01-21 08:00, 01-26 08:00");
  // zurück in den Einstellungen: die Karte nennt das Ergebnis einmal, die geplante Änderung und den Hinweis
  const card = SP.timetableCard().el;
  $("#app").replaceChildren(card); document._setFocus(null);
  await idle();
  assert.equal(text($(".tp-status", card)), "Gespeichert: Der neue Stundenplan gilt ab Mi, 13.01.2027. 2 Stunden haben in 1 Einheit einen neuen Termin.");
  assert.deepEqual($$(".tp-line", card).map((li) => [...li.children].map(text)), [["8A (Politik und Wirtschaft)", "Mo 08:00–08:40, Di 08:00–08:40", "ab Mi, 13.01.2027: Di 08:00–08:40, Do 08:00–08:40"]]);
  assert.deepEqual([focused(), $$(".ph-item", card).length], ["Stundenplan", 1]);
  const again = SP.timetableCard().el; await idle();
  assert.equal(text($(".tp-status", again)), "", "beim nächsten Mal nicht mehr");
});

test("A2: Ohne Vorschau kein Speichern; jede spätere Eingabe in Schritt 1 oder 2 macht sie ungültig – auch eine, während sie noch rechnet", async () => {
  const k = await make(c, gym("8A", "Mo 08:00, Di 08:00"));
  eight(k);
  await open();
  when("ab einem Datum", "2027-01-13"); what(k, "Mo 08:00–08:40", "entfällt");
  const edits = [["Datum", () => put(field(step(1), "Datum"), "2027-01-14")], ["ab sofort", () => click(step(1), "ab sofort")], ["bleibt", () => { what(k, "Mo 08:00–08:40", "wird zu …"); target(block(k), "statt Mo 08:00–08:40", { time: "09:00" }); }],
    ["Uhrzeit", () => target(block(k), "statt Mo 08:00–08:40", { time: "10:00" })], ["+ Termin", () => click(block(k), "+ Termin")], ["Kästchen", () => click(block(k), "Es gibt A- und B-Wochen")],
    ["Entfernen", () => click(block(k), "Neuen Termin 1 entfernen")], ["herausnehmen", () => click(block(k), "Klasse aus dem Stundenplan nehmen")], ["behalten", () => click(block(k), "Doch behalten")]];
  for (const [name, edit] of edits) {
    await show();
    if (name === "behalten") { assert.deepEqual([buttons(), asks().length], [["aus", "aus"], 1], "herausgenommen: erst die Antwort"); answer(); }
    assert.deepEqual([buttons(), alerts()], [["an", "an"], []], name + ": Vorschau da");
    edit();
    if (name === "+ Termin") target(block(k), "des neuen Termins 1", { time: "11:00" });
    assert.deepEqual([buttons(), unitsOf().length, note()], [["aus", "aus"], 0, "Sie haben etwas geändert. Bitte wählen Sie noch einmal „Vorschau anzeigen“."], name);
  }
  // die Antwort kommt erst nach der nächsten Eingabe: Sie zählt nicht mehr
  let free;
  hold = { re: /timetable\/preview/, gate: new Promise((r) => { free = r; }) };
  click(step(3), "Vorschau anzeigen"); await D.sleep(5);
  what(k, "Di 08:00–08:40", "entfällt"); free(); await idle();
  assert.deepEqual([buttons(), unitsOf().length], [["aus", "aus"], 0], "überholt");
  assert.equal(sent("POST", "/timetable").length, 0);
});

test("Abnahme 7, 8: „Nur speichern“ lässt die Sitzungen liegen; der Hinweis steht mit demselben Satz in der Einheit, auf der Startseite und in der Karte, und „Sitzungen jetzt verschieben“ holt es nach", async () => {
  const k = await make(c, gym("8A", "Mo 08:00, Di 08:00")), u = eight(k), before = plan(c, u);
  await open();
  when("ab einem Datum", "2027-01-13"); what(k, "Mo 08:00–08:40", "wird zu …"); target(block(k), "statt Mo 08:00–08:40", { day: "Donnerstag" });
  await show(); await press(ONLY);
  assert.deepEqual([sent("POST", "/timetable")[0].body.shift, plan(c, u)], [false, before], "nur gespeichert");
  /* dieselben Sätze an allen drei Stellen: [Einheit, Startseite, Karte] */
  const places = async () => {
    const card = SP.timetableCard().el, home = HT.homeTop(), { unit: x } = await ok(c, "GET", "/units/" + u), box = x.revise && x.revise.open ? reviseBox(x, { onChange: (y) => { changed = y; } }) : null;
    $("#app").replaceChildren(card, home.el, ...(box ? [box] : [])); await idle();
    const lines = (root) => $$(".ph-item p", root).slice(1).map(text);
    return { box, card, home: home.el, texts: [box ? $$("p", box).map(text).filter(Boolean) : null, $(".planhints", home.el) ? lines($(".planhints", home.el)) : null, $$(".ph-item", card).length ? lines(card) : null] };
  };
  let changed = undefined;
  const PENDING = ["Neuer Stundenplan ab Mi, 13.01.2027: Die Sitzungen sind noch nicht auf die neuen Termine verteilt.", "Bitte überarbeiten Sie die Einheit."];
  let p = await places();
  assert.deepEqual(p.texts, [PENDING, PENDING, PENDING]);
  assert.match(text($(".tp-status", p.card)), /^Gespeichert: Der neue Stundenplan gilt ab Mi, 13\.01\.2027\. Die Sitzungen einer Einheit sind noch nicht auf die neuen Termine verteilt\.$/);
  assert.deepEqual([text($("h2", $(".planhints", p.home))), $$("h3", p.card).map(text)[0], $$(".ph-item a", p.card).map((a) => [nameOf(a), a.getAttribute("href")])], ["1 Einheit muss überarbeitet werden", "1 Einheit muss überarbeitet werden", [["Zur Einheit „Demokratie“", "#/lk/u/" + u]]]);
  assert.deepEqual([text($("h2", p.box)), $$("button", p.box).map((b) => [text(b), b.classList.contains("primary")])], ["Die Einheit muss wegen des neuen Stundenplans überarbeitet werden",
    [["Sitzungen jetzt verschieben", true], ["Einheit mit Claude überarbeiten", false], ["Erledigt – Hinweis entfernen", false]]]);
  // das Fenster für Claude: Solange nichts verschoben ist, verspricht es nicht, dass der Hinweis danach verschwindet
  const claude = async (box) => { await press("Einheit mit Claude überarbeiten", box); const s = text($$("ol li", dialog()).at(-1)); $$("button", dialog()).filter((b) => text(b) === "Schließen").at(-1).click(); await idle(); return s; };
  assert.equal(await claude(p.box), "Der Hinweis bleibt, bis die Sitzungen verschoben sind und die Einheit überarbeitet ist.");
  // „Sitzungen jetzt verschieben“: neue Vorschau nur dieser Einheit, ein Knopf zum Speichern
  await press("Sitzungen jetzt verschieben", p.box);
  assert.deepEqual([text($("h2", dialog())), unitsOf(dialog()).map((x) => x.rows.length), buttons(dialog().parentNode)], ["Sitzungen jetzt verschieben", [2], ["an"]]);
  assert.equal(plan(c, u), before, "die Vorschau schreibt nichts");
  await press("Sitzungen verschieben", dialog());
  assert.equal(text($$("#toasts > *").at(-1)), "Gespeichert: 2 Stunden haben einen neuen Termin.");
  assert.deepEqual([dialog(), changed && changed.rows[4].date, plan(c, u)], [null, "2027-01-14", "01-04 08:00, 01-05 08:00, 01-11 08:00, 01-12 08:00, 01-14 08:00, 01-19 08:00, 01-21 08:00, 01-26 08:00"]);
  const DONE = ["Neuer Stundenplan ab Mi, 13.01.2027: 2 Stunden haben einen neuen Termin.", "Bitte überarbeiten Sie die Einheit."];
  p = await places();
  assert.deepEqual([p.texts, $$("button", p.box).map((b) => [text(b), b.classList.contains("primary")])], [[DONE, DONE, DONE], [["Einheit mit Claude überarbeiten", true], ["Erledigt – Hinweis entfernen", false]]]);
  assert.match(await claude(p.box), /^Wenn Claude die Einheit gespeichert hat, .* der Hinweis verschwindet dann\.$/);
  await press("Erledigt – Hinweis entfernen", p.box);
  assert.deepEqual((await places()).texts, [null, null, null], "überall weg");
});

test("Abnahme 4, 5: Hat sich zwischen Vorschau und Speichern etwas geändert, ist nichts gespeichert; die neue Vorschau steht da, und mit ihr geht es", async () => {
  const k = await make(c, gym("8A", "Mo 08:00, Di 08:00")), u = eight(k);
  await open();
  when("ab einem Datum", "2027-01-13"); what(k, "Mo 08:00–08:40", "wird zu …"); target(block(k), "statt Mo 08:00–08:40", { day: "Donnerstag" });
  await show();
  await ok(c, "POST", "/free-days", { label: "Pädagogischer Tag", from: "2027-01-14", scope: "both" });
  const before = W.dump(c);
  await press(SHIFT);
  assert.ok(W.dump(c) === before, "nichts gespeichert");
  assert.equal(note(), "Inzwischen hat sich etwas geändert. Gespeichert wurde nichts – bitte prüfen Sie die neue Vorschau. 4 Stunden bekommen einen neuen Termin.");
  assert.deepEqual([globalThis.__go, buttons(), unitsOf()[0].rows[0]], [[], ["an", "an"], "Stunde 5 „Stunde 5“ | Mo, 18.01.2027, 08:00 Uhr | Di, 19.01.2027, 08:00 Uhr"]);
  await press(SHIFT);
  assert.deepEqual([globalThis.__go.length, plan(c, u).split(", ").slice(4)], [1, ["01-19 08:00", "01-21 08:00", "01-26 08:00", "01-28 08:00"]]);
});
test("Hat eine andere Seite den Stundenplan der Klasse inzwischen geändert, liest die Seite ihn neu; ihre Eingaben bleiben, soweit es den Termin noch gibt", async () => {
  const k = await make(c, gym("8A", "Mo 08:00, Di 08:00"));
  await open();
  when("ab einem Datum", "2027-01-13"); what(k, "Mo 08:00–08:40", "wird zu …"); target(block(k), "statt Mo 08:00–08:40", { day: "Donnerstag" });
  await saveNow(c, changeOf("2027-01-08", [[k, W.P("Mo 08:00, Di 08:00>Fr 10:00")]]));
  await show();
  assert.match(note(), /^Inzwischen hat sich etwas geändert\. Gespeichert wurde nichts/);
  assert.deepEqual($$("select.tp-what", block(k)).map((s) => [nameOf(s), chosen(s)]), [["Mo 08:00–08:40: Was ändert sich?", "wird zu …"], ["Fr 10:00–10:40: Was ändert sich?", "bleibt"]]);
  await press(SHIFT);
  assert.deepEqual(times(await get(c, k.id)).slice(1), ["2027-01-08: Mo 08:00, Fr 10:00", "2027-01-13: Do 08:00, Fr 10:00"]);
});

test("Fehlt etwas, steht die Meldung beim Feld und der Fokus im Feld; geschickt wird nichts", async () => {
  const k = await make(c, gym("8A", "Mo 08:00, Di 08:00"));
  const stop = async (message, focus) => { const n = calls.length; await show(); assert.deepEqual([alerts(), focused(), calls.length - n], [[message], focus, 0]); };
  await open();
  await stop("Bitte wählen, ab wann der neue Stundenplan gilt.", "ab sofort");
  click(step(1), "ab einem Datum");
  await stop("Bitte das Datum eintragen, ab dem der neue Stundenplan gilt.", "Datum");
  put(field(step(1), "Datum"), "2027-01-06");
  await stop("Bitte heute oder einen späteren Tag wählen. Was vorher war, bleibt, wie es ist.", "Datum");
  put(field(step(1), "Datum"), "2028-08-01");
  await stop("Bitte einen Tag bis zum Ende des nächsten Schuljahres (Mo, 31.07.2028) wählen.", "Datum");
  click(step(1), "ab sofort");
  await stop("Mit Ihren Eingaben ändert sich am Stundenplan nichts.", "Mo 08:00–08:40: Was ändert sich?");
  what(k, "Mo 08:00–08:40", "wird zu …"); target(block(k), "statt Mo 08:00–08:40", { time: "" });
  await stop("8A (Politik und Wirtschaft): Bitte den Beginn des neuen Termins eintragen.", "Beginn statt Mo 08:00–08:40 (Uhrzeit)");
  target(block(k), "statt Mo 08:00–08:40", { time: "08:00", min: "10" });
  await stop("8A (Politik und Wirtschaft): Bitte eine Dauer zwischen 20 und 240 Minuten eintragen.", "Dauer statt Mo 08:00–08:40 in Minuten");
  target(block(k), "statt Mo 08:00–08:40", { min: "40" }); click(block(k), "+ Termin");
  assert.equal(focused(), "Wochentag des neuen Termins 1", "der neue Termin hat den Fokus");
  await stop("8A (Politik und Wirtschaft): Bitte den Beginn des neuen Termins eintragen.", "Beginn des neuen Termins 1 (Uhrzeit)");
  assert.ok($(".tp-add", block(k)).nextElementSibling.matches(".err"), "direkt unter dem Termin");
});
test("„wird zu …“ mit demselben Termin gilt als „bleibt“, auch bei einem älteren Termin ohne Beginn; ein geänderter ohne Beginn braucht einen", async () => {
  const k = await make(c, gym("8A", "Mo 08:00"));
  await ok(c, "PATCH", "/courses/" + k.id, { classSize: 20 });
  c.db.raw.prepare("UPDATE course_times SET weekdays=? WHERE course_id=?").run(JSON.stringify(L("Mo, Di 08:00")), k.id);
  await open();
  when("ab sofort");
  what(k, "Mo (40 Minuten, ohne Uhrzeit)", "wird zu …"); what(k, "Di 08:00–08:40", "entfällt");
  await show();
  assert.deepEqual([alerts(), sent("POST", "/timetable/preview")[0].body.classes[0].terms], [[], [{ from: T("Mo"), to: T("Mo") }, { from: T("Di 08:00"), to: null }]]);
  target(block(k), "statt Mo (40 Minuten, ohne Uhrzeit)", { day: "Mittwoch" });
  await show();
  assert.deepEqual(alerts(), ["8A (Politik und Wirtschaft): Bitte den Beginn des neuen Termins eintragen."]);
});

test("A- und B-Wochen: Die Frage steht je Schule einmal, bei der ersten Klasse mit Häkchen; ohne Antwort geht es nicht weiter, mit ihr gilt sie für die Schule", async () => {
  const a = await make(c, gym("8A", "Mo 08:00")), b = await make(c, gym("9B", "Di 08:00")), g = await make(c, gs("Do 09:50 45"));
  await open();
  when("ab einem Datum", "2027-01-18");
  const asks = () => $$(".tt-ask fieldset", page()).map((x) => x.closest(".tp-class").id);
  click(block(b), "Es gibt A- und B-Wochen");
  assert.deepEqual(asks(), ["tp-" + b.id]);
  click(block(a), "Es gibt A- und B-Wochen");
  assert.deepEqual(asks(), ["tp-" + a.id], "eine Frage für das ganze Gymnasium");
  click(block(g), "Es gibt A- und B-Wochen");
  assert.deepEqual(asks(), ["tp-" + a.id, "tp-" + g.id], "die Grundschule fragt für sich");
  what(a, "Mo 08:00–08:40", "wird zu …"); target(block(a), "statt Mo 08:00–08:40", { week: "nur A-Woche" });
  await show();
  assert.deepEqual([alerts(), focused(), sent("POST", "/timetable/preview").length], [["Bitte angeben, ob die Woche ab Montag, 04.01.2027, eine A-Woche oder eine B-Woche ist."], "A-Woche", 0]);
  click(block(a), "B-Woche");
  await show(); await press(SHIFT);
  assert.deepEqual([sent("POST", "/timetable")[0].body.schoolWeek, sent("POST", "/timetable")[0].body.classes.map((x) => x.id)], [{ gym: { monday: "2027-01-04", week: "B" } }, [a.id]], "nur fürs Gymnasium, nur die geänderte Klasse");
  assert.deepEqual((await ok(c, "GET", "/courses")).weeks, { gym: [{ monday: "2027-01-04", week: "B" }], gs: [] });
  // steht es fest, sagt die Seite nur noch, was diese Woche ist
  await open();
  when("ab einem Datum", "2027-01-18");
  assert.deepEqual([asks(), text($(".tt-ask", block(a)))], [[], "Diese Woche (ab Montag, 04.01.2027) ist eine B-Woche. Das gilt für alle Klassen und Kurse am Gymnasium."]);
});
test("A- und B-Wochen einer Klasse ausschalten fragt nach; dann finden alle ihre Termine jede Woche statt", async () => {
  const k = await make(c, gym("8A", "Mo 08:00 A, Di 08:00", { schoolWeek: { monday: "2027-01-04", week: "A" } }));
  await open();
  when("ab sofort");
  const box = field(block(k), "Es gibt A- und B-Wochen");
  assert.ok(box.checked);
  D.userClick(box); await idle();
  assert.equal(text($("h2", dialog())), "A- und B-Wochen ausschalten?");
  await D.sleep(40); click(dialog(), "Abbrechen"); await idle();
  assert.deepEqual([box.checked, $$("select.tp-what", block(k)).map(chosen)], [true, ["bleibt", "bleibt"]]);
  D.userClick(box); await idle(); await D.sleep(40); click(dialog(), "Ausschalten"); await idle();
  assert.deepEqual([field(block(k), "Es gibt A- und B-Wochen").checked, $$("select.tp-what", block(k)).map(chosen), named(block(k), /^Woche /).length], [false, ["wird zu …", "bleibt"], 0]);
  await show();
  assert.deepEqual(sent("POST", "/timetable/preview")[0].body.classes[0].terms, [{ from: T("Mo 08:00 A"), to: T("Mo 08:00") }, { from: T("Di 08:00"), to: T("Di 08:00") }]);
});

test("Abnahme 10: Eine Klasse herausnehmen – mit dem Knopf oder wenn alle Termine entfallen; die Seite sagt vorher, was geschieht, und die Vorschau zeigt es", async () => {
  const k = await make(c, gym("8A", "Mo 08:00, Di 08:00")), u = eight(k), b = await make(c, gym("9B", "Fr 08:00"));
  await open();
  when("ab einem Datum", "2027-01-18");
  click(block(k), "Klasse aus dem Stundenplan nehmen");
  assert.match(text(block(k)), /8A \(Politik und Wirtschaft\) steht dann nicht mehr im Stundenplan\. Was mit den kommenden Sitzungen geschehen soll, fragt die Vorschau\./);
  assert.equal(focused(), "Doch behalten");
  click(block(k), "Doch behalten");
  assert.equal(focused(), "8A (Politik und Wirtschaft)");
  for (const t of ["Mo 08:00–08:40", "Di 08:00–08:40"]) what(k, t, "entfällt");
  assert.match(text($('p[role="status"]', block(k))), /^Alle Termine entfallen: 8A \(Politik und Wirtschaft\) steht dann nicht mehr im Stundenplan\./);
  click(block(b), "Klasse aus dem Stundenplan nehmen");
  await show();
  assert.deepEqual([sent("POST", "/timetable/preview")[0].body.classes.map((x) => x.out || x.terms.map((t) => t.to)), table($$(".tp-table", page())[0])],
    [[[null, null], true], ["8A (Politik und Wirtschaft) | Mo 08:00–08:40, Di 08:00–08:40 | nicht mehr im Stundenplan", "9B (Politik und Wirtschaft) | Fr 08:00–08:40 | nicht mehr im Stundenplan"]]);
  assert.equal(note(), "4 Stunden verlieren ihren Termin.");
  assert.equal(text($(".tp-only", page())), "„Nur speichern“: Der neue Stundenplan gilt, die Sitzungen bleiben auf ihren alten Terminen. Verteilen können Sie sie später in der Einheit. Bei einer Klasse, die nicht mehr im Stundenplan steht, gilt in jedem Fall Ihre Antwort oben.");
  // gefragt wird nur bei der 8A (die 9B hat keine Sitzungen), nichts ist vorausgewählt; solange die Antwort fehlt, sind beide Knöpfe aus
  assert.deepEqual([asks().map((x) => [text($("legend", x)), $$("input", x).map((i) => [nameOf(i), i.checked])]), buttons(), text($(".tp-need", page()))],
    [[["8A (Politik und Wirtschaft): Was soll mit den 4 kommenden Sitzungen geschehen?", [[KEEP, false], [TRASH, false]]]], ["aus", "aus"], "Speichern geht erst, wenn Sie oben gewählt haben, was mit den kommenden Sitzungen geschehen soll: 8A (Politik und Wirtschaft)."]);
  answer();
  assert.deepEqual([buttons(), text($(".tp-need", page()))], [["an", "an"], ""]);
  await press(ONLY);
  assert.deepEqual([times(await get(c, k.id)), plan(c, u).split(", ").slice(4)], [["2026-08-01: Mo 08:00, Di 08:00", "2027-01-18: "], ["–", "–", "–", "–"]]);
  const card = SP.timetableCard().el; await idle();
  assert.deepEqual($$(".tp-line", card).map(text), ["8A (Politik und Wirtschaft)Mo 08:00–08:40, Di 08:00–08:40ab Mo, 18.01.2027: nicht mehr im Stundenplan", "9B (Politik und Wirtschaft)Fr 08:00–08:40ab Mo, 18.01.2027: nicht mehr im Stundenplan"]);
  assert.equal(text($(".tp-status", card)), "Gespeichert: Der neue Stundenplan gilt ab Mo, 18.01.2027. 4 Stunden haben keinen Termin mehr.");
});

test("„+ Klasse oder Kurs“: eine vorhandene Klasse ohne Termine aufnehmen, eine neue mit den Feldern des Formulars anlegen – gespeichert wird beides erst mit dem Stundenplan", async () => {
  const a = await make(c, gym("8A", "Mo 08:00")), b = await make(c, gym("9B", ""));
  await open();
  when("ab einem Datum", "2027-02-01");
  click(step(2), "+ Klasse oder Kurs");
  assert.deepEqual([focused(), options(document.activeElement)], ["Vorhanden, noch ohne Termine", ["9B (Politik und Wirtschaft)"]]);
  click(step(2), "Aufnehmen");
  assert.deepEqual([focused(), !!block(b)], ["Wochentag des neuen Termins 1", true]);
  await show();
  assert.deepEqual(alerts(), ["9B (Politik und Wirtschaft): Bitte den Beginn des neuen Termins eintragen."]);
  target(block(b), "des neuen Termins 1", { day: "Dienstag", time: "09:50", min: "90" });
  // jetzt gibt es keine ohne Termine mehr: „+ Klasse oder Kurs“ öffnet gleich das Formular
  click(step(2), "+ Klasse oder Kurs");
  const fresh = $(".tp-fresh", page());
  assert.deepEqual([text($("summary", fresh)), focused()], ["Neu: Klasse oder Kurs", "Gymnasium"]);
  for (const x of ["Gymnasium", "Politik und Wirtschaft", "Jahrgang 10", "10C"]) click(fresh, x);
  assert.equal(text($("summary", fresh)), "Neu: 10C (Politik und Wirtschaft)");
  await show();
  assert.deepEqual([alerts(), focused()], [["10C (Politik und Wirtschaft): Bitte mindestens einen Termin eintragen."], "+ Termin pro Woche"]);
  click(fresh, "+ Termin pro Woche"); put(field(fresh, "Beginn des Termins 1 (Uhrzeit)"), "11:40"); put(field(fresh, "Schülerzahl"), "26");
  await show();
  const next = [{ school: "gym", subject: "powi", groupKey: "10C", schoolYear: "2026/27", weekdays: [{ day: 1, minutes: 45, time: "11:40" }], classSize: "26" }];
  assert.deepEqual([alerts(), sent("POST", "/timetable/preview").at(-1).body], [[], { from: "2027-02-01", classes: [{ id: b.id, terms: [{ from: null, to: T("Di 09:50 90") }] }], fresh: next }]);
  assert.deepEqual(table($$(".tp-table", page())[0]), ["9B (Politik und Wirtschaft) | keine Termine | Di 09:50–11:20", "10C (Politik und Wirtschaft) | neu angelegt | Mo 11:40–12:25"]);
  assert.equal((await ok(c, "GET", "/courses")).courses.length, 2, "die Vorschau legt nichts an");
  await press(SHIFT);
  const all = (await ok(c, "GET", "/courses")).courses;
  assert.deepEqual(all.map((k) => [k.groupKey, times(k)]).sort(), [["10C", ["2026-08-01: ", "2027-02-01: Mo 11:40 45"]], ["8A", ["2026-08-01: Mo 08:00"]], ["9B", ["2026-08-01: ", "2027-02-01: Di 09:50 90"]]]);
  assert.equal(times(await get(c, a.id)).length, 1);
});
test("„+ Klasse oder Kurs“ wieder entfernen: Aufgenommenes und Neues verschwindet, geschickt wird davon nichts; die Grundschule braucht Fach und Klassen", async () => {
  const a = await make(c, gym("8A", "Mo 08:00")), b = await make(c, gym("9B", ""));
  await open();
  when("ab sofort"); what(a, "Mo 08:00–08:40", "entfällt");
  click(step(2), "+ Klasse oder Kurs"); click(step(2), "Abbrechen");
  assert.deepEqual([focused(), $("#tp-pick")], ["+ Klasse oder Kurs", null]);
  click(step(2), "+ Klasse oder Kurs"); click(step(2), "Aufnehmen"); click(block(b), "Doch nicht aufnehmen");
  assert.deepEqual([block(b), focused()], [null, "+ Klasse oder Kurs"]);
  click(step(2), "+ Klasse oder Kurs"); click(step(2), "Neue Klasse oder neuen Kurs anlegen");
  const fresh = $(".tp-fresh", page());
  click(fresh, "Grundschule");
  fresh.open = false;
  await show();
  assert.deepEqual([alerts().length, fresh.open, fresh.contains(document.activeElement)], [1, true, true], "aufgeklappt, die Meldung steht im Formular");
  for (const x of ["Jahrgang 2", "2a"]) click(fresh, x);
  assert.equal(text($("summary", fresh)), "Neu: Religion · Jahrgang 2 (Klasse 2a)");
  click(fresh, "Doch nicht anlegen");
  assert.deepEqual([$(".tp-fresh", page()), focused()], [null, "+ Klasse oder Kurs"]);
  await show();
  assert.deepEqual([alerts(), Object.keys(sent("POST", "/timetable/preview").at(-1).body)], [[], ["from", "classes"]]);
});

test("Zwei Termine zur selben Zeit sind nur ein Hinweis; A- und B-Woche derselben Schule stören sich nicht, zwei Schulen vergleicht die Seite nach der Woche", async () => {
  const a = await make(c, gym("8A", "Mo 08:00")), b = await make(c, gym("9B", "Di 08:00", { schoolWeek: { monday: "2027-01-04", week: "A" } })), g = await make(c, gs("Do 08:00 45", { schoolWeek: { monday: "2027-01-04", week: "B" } }));
  await open();
  when("ab sofort");
  const over = () => text($(".tp-over", page()));
  assert.equal(over(), "");
  what(b, "Di 08:00–08:40", "wird zu …"); target(block(b), "statt Di 08:00–08:40", { day: "Montag", time: "08:30" });
  assert.equal(over(), "Zur selben Zeit liegen: 8A (Politik und Wirtschaft) Mo 08:00–08:40 und 9B (Politik und Wirtschaft) Mo 08:30–09:10. Speichern können Sie trotzdem.");
  await show();
  assert.deepEqual([alerts(), buttons()], [[], ["an", "an"]], "keine Sperre");
  target(block(b), "statt Di 08:00–08:40", { time: "08:40" });
  assert.equal(over(), "", "direkt danach ist kein Überschneiden");
  // A-Woche am Gymnasium und B-Woche der Grundschule sind dieselbe Woche (dort zählt sie anders)
  for (const k of [a, g]) click(block(k), "Es gibt A- und B-Wochen");
  what(a, "Mo 08:00–08:40", "wird zu …"); target(block(a), "statt Mo 08:00–08:40", { day: "Donnerstag", week: "nur A-Woche" });
  what(g, "Do 08:00–08:45", "wird zu …"); target(block(g), "statt Do 08:00–08:45", { week: "nur A-Woche" });
  assert.equal(over(), "");
  target(block(g), "statt Do 08:00–08:45", { week: "nur B-Woche" });
  assert.equal(over(), "Zur selben Zeit liegen: 8A (Politik und Wirtschaft) Do 08:00–08:40 (nur A-Woche) und Religion · Jahrgang 2 (Klassen 2a, 2b) Do 08:00–08:45 (nur B-Woche). Speichern können Sie trotzdem.");
});

const TWICE = (who, day, time) => who + ": Am " + day + " um " + time + " Uhr gibt es schon einen Termin. Zwei zur selben Zeit gehen nur, wenn einer „nur A-Woche“ und der andere „nur B-Woche“ ist.";
test("Derselbe Beginn zweimal in EINER Klasse geht nicht (wie im Formular der Klasse): Meldung mit dem Fokus im neuen Termin; „nur A-Woche“ und „nur B-Woche“ gehen, ein anderer Beginn ist nur ein Hinweis, und was schon doppelt dasteht, bleibt", async () => {
  const k = await make(c, gym("8A", "Mo 08:00, Di 08:00", { schoolWeek: { monday: "2027-01-04", week: "A" } })), old = await make(c, gym("9B", "Fr 08:00, Fr 08:00 45, Do 10:00")), who = "8A (Politik und Wirtschaft)", over = () => text($(".tp-over", page())), OLD = "Zur selben Zeit liegen: 9B (Politik und Wirtschaft) Fr 08:00–08:40 und 9B (Politik und Wirtschaft) Fr 08:00–08:45. Speichern können Sie trotzdem.";
  await open();
  assert.equal(over(), OLD, "zwei gleiche aus früherer Zeit nennt die Seite");
  when("ab sofort");
  click(block(k), "+ Termin"); target(block(k), "des neuen Termins 1", { day: "Montag", time: "08:00" });
  assert.equal(over(), OLD, "zum neuen kein „Speichern können Sie trotzdem“");
  await show();
  assert.deepEqual([alerts(), focused(), sent("POST", "/timetable/preview").length], [[TWICE(who, "Montag", "08:00")], "Beginn des neuen Termins 1 (Uhrzeit)", 0]);
  target(block(k), "des neuen Termins 1", { time: "08:20" });
  assert.match(over(), /^Zur selben Zeit liegen: 8A \(Politik und Wirtschaft\) Mo 08:00–08:40 und 8A \(Politik und Wirtschaft\) Mo 08:20–09:00; 9B .*\. Speichern können Sie trotzdem\.$/);
  await show();
  assert.deepEqual([alerts(), buttons()], [[], ["an", "an"]]);
  // „wird zu …“ auf einen Termin, der bleibt: Fokus im geänderten, auch wenn er in der Liste der frühere ist
  click(block(k), "Neuen Termin 1 entfernen"); what(k, "Mo 08:00–08:40", "wird zu …"); target(block(k), "statt Mo 08:00–08:40", { day: "Dienstag" });
  await show();
  assert.deepEqual([alerts(), focused()], [[TWICE(who, "Dienstag", "08:00")], "Beginn statt Mo 08:00–08:40 (Uhrzeit)"]);
  click(block(k), "Es gibt A- und B-Wochen");
  target(block(k), "statt Mo 08:00–08:40", { week: "nur A-Woche" });
  await show();
  assert.deepEqual(alerts(), [TWICE(who, "Dienstag", "08:00")], "„nur A-Woche“ und „jede Woche“ treffen sich");
  what(k, "Di 08:00–08:40", "wird zu …"); target(block(k), "statt Di 08:00–08:40", { week: "nur B-Woche" });
  await show();
  assert.deepEqual([alerts(), buttons()], [[], ["an", "an"]]);
  // zwei gleiche aus früherer Zeit: Die Klasse lässt sich trotzdem ändern
  what(old, "Do 10:00–10:40", "entfällt");
  await show();
  assert.deepEqual([alerts(), table($$(".tp-table", page())[0])[1]], [[], "9B (Politik und Wirtschaft) | Fr 08:00–08:40, Fr 08:00–08:45, Do 10:00–10:40 | Fr 08:00–08:40, Fr 08:00–08:45"]);
});

const NOT_SURE = "Ob Ihre Änderungen am Stundenplan gespeichert sind, ist nicht sicher. Nach dem Verlassen zeigt die Karte „Stundenplan“ in den Einstellungen, was gilt.", UNSAVED = "Ihre Änderungen am Stundenplan sind noch nicht gespeichert und gehen dann verloren.";
test("Geht beim Speichern nur die Antwort verloren, bleibt nur derselbe Knopf: Er fragt mit derselben Kennung nach, doppelt gespeichert wird nichts, und die Seite meldet, was beim ersten Mal herauskam", async () => {
  const a = await make(c, gym("8A", "Mo 08:00, Di 08:00")), b = await make(c, gym("9B", "")), d = await make(c, gym("9C", "Fr 08:00")), u = eight(a);
  await open();
  when("ab einem Datum", "2027-01-13");
  // eine Kette (Mo → Di, Di → Mi): Danach gibt es „Di 08:00“ immer noch, aber es ist der frühere Montag
  what(a, "Mo 08:00–08:40", "wird zu …"); target(block(a), "statt Mo 08:00–08:40", { day: "Dienstag" });
  what(a, "Di 08:00–08:40", "wird zu …"); target(block(a), "statt Di 08:00–08:40", { day: "Mittwoch", time: "09:00" });
  click(block(a), "+ Termin"); target(block(a), "des neuen Termins 1", { day: "Donnerstag", time: "10:00" });
  click(step(2), "+ Klasse oder Kurs"); click(step(2), "Aufnehmen"); target(block(b), "des neuen Termins 1", { day: "Montag", time: "12:00" });
  click(block(d), "Klasse aus dem Stundenplan nehmen");
  click(step(2), "+ Klasse oder Kurs");
  const fresh = $(".tp-fresh", page());
  for (const x of ["Gymnasium", "Politik und Wirtschaft", "Jahrgang 10", "10C", "+ Termin pro Woche"]) click(fresh, x);
  put(field(fresh, "Beginn des Termins 1 (Uhrzeit)"), "11:40"); put(field(fresh, "Schülerzahl"), "26");
  await show();
  assert.deepEqual([locks(), globalThis.__guard.text()], [[...FREE, "an", "an"], UNSAVED]);
  lose = SAVE;
  await press(SHIFT);
  assert.deepEqual([alerts(), locks(), globalThis.__guard.text(), globalThis.__go], [[LOST], [true, true, true, "aus", "an"], NOT_SURE, []]);
  assert.deepEqual([1, 2, 3].map((n) => step(n).classList.contains("tp-held")), [true, true, false], "gesperrt sieht auch so aus");
  const state = async () => [(await ok(c, "GET", "/courses")).courses.map((k) => [k.groupKey, times(k).at(-1)]).sort(), plan(c, u).split(", ").slice(4), stored(c, u).version];
  assert.deepEqual(await state(), [[["10C", "2027-01-13: Mo 11:40 45"], ["8A", "2027-01-13: Di 08:00, Mi 09:00, Do 10:00"], ["9B", "2027-01-13: Mo 12:00 45"], ["9C", "2027-01-13: "]], ["01-13 09:00", "01-14 10:00", "01-19 08:00", "01-20 09:00"], 4]);
  const before = W.dump(c);
  await press(SHIFT);
  const [first, second, ...more] = sent("POST", "/timetable").map((x) => x.body);
  assert.deepEqual([second, more, W.dump(c) === before], [first, [], true], "dieselbe Anfrage, und gespeichert ist es genau einmal");
  assert.deepEqual([globalThis.__go, globalThis.__guard.dirty(), await cardSays()], [["#/lk/einstellungen"], false, "Gespeichert: Der neue Stundenplan gilt ab Mi, 13.01.2027. 4 Stunden haben in 1 Einheit einen neuen Termin."]);
});
test("Ein klares Nein beim nächsten Versuch gibt die Eingaben wieder frei. Abgewiesen wegen Anmeldung oder zu vieler Anfragen sagt über den ersten Versuch nichts – ohne einen solchen ist es ein klares Nein", async () => {
  const { u } = await swapping(), again = async (status, message) => { missing(SAVE, status, message); await press(SHIFT); }, keys = () => new Set(sent("POST", "/timetable").map((x) => x.body.key)).size;
  await again(429, "Zu viele Anfragen.");
  assert.deepEqual([alerts(), locks(), globalThis.__guard.text()], [["Zu viele Anfragen."], [...FREE, "an", "an"], UNSAVED]);
  await again(0);
  assert.equal(keys(), 2, "nach einem klaren Nein eine neue Kennung");
  for (const [status, message] of [[500, "Interner Fehler."], [429, "Zu viele Anfragen."], [403, "Nicht erlaubt."], [401, "Bitte neu anmelden."], [0, GONE]]) {
    await again(status, message);
    assert.deepEqual([alerts(), locks(), globalThis.__guard.text()], [[message + UNSURE], [true, true, true, "aus", "an"], NOT_SURE], String(status));
  }
  assert.equal(keys(), 2, "solange es nicht sicher ist, bleibt es dieselbe");
  await ok(c, "POST", "/free-days", { label: "Pädagogischer Tag", from: "2027-01-19", scope: "gym" });
  await press(SHIFT);
  assert.deepEqual([alerts(), note().startsWith(PRE), locks(), globalThis.__guard.text(), step(1).classList.contains("tp-held")], [[], true, [...FREE, "an", "an"], UNSAVED, false]);
  await press(SHIFT);
  assert.deepEqual([keys(), globalThis.__go.length, plan(c, u)], [3, 1, "01-11 08:00, 01-26 10:00, –"]);
});
const PRE = "Inzwischen hat sich etwas geändert. Gespeichert wurde nichts – bitte prüfen Sie die neue Vorschau. ";
test("Ändert ein anderes Gerät inzwischen nur eine später geplante Änderung, steht die neue Vorschau da, und gespeichert wird erst mit ihr", async () => {
  const k = await make(c, gym("8A", "Mo 08:00, Di 08:00"));
  await saveNow(c, changeOf("2027-02-01", [[k, W.P("Mo 08:00>Do 08:00, Di 08:00")]]));
  await open();
  when("ab sofort"); what(k, "Mo 08:00–08:40", "wird zu …");   // dieselben Werte: Das Geplante fällt weg
  await show();
  assert.deepEqual([alerts(), buttons()], [[], ["an", "an"]]);
  W.at("2027-01-07", "10:01");
  await saveNow(c, changeOf("2027-02-08", [[k, W.P("Do 08:00>Fr 08:00, Di 08:00")]]));
  const before = W.dump(c);
  await press(SHIFT);
  assert.ok(W.dump(c) === before, "nichts gespeichert");
  assert.deepEqual([alerts(), note(), buttons(), globalThis.__go], [[], PRE + "An den Terminen der Sitzungen ändert sich nichts.", ["an", "an"], []]);
  assert.deepEqual(text($(".tp-preview", page())).match(/Die bisher geplante Änderung ab \S+ [\d.]+/g), ["Die bisher geplante Änderung ab Mo, 01.02.2027", "Die bisher geplante Änderung ab Mo, 08.02.2027"]);
  await press(SHIFT);
  assert.deepEqual([globalThis.__go.length, times(await get(c, k.id))], [1, ["2026-08-01: Mo 08:00, Di 08:00"]]);
});
/* 8A tauscht Mo 08:00 und Di 10:00; die Einheit u hat nur den Montag */
async function swapping() {
  const k = await make(c, gym("8A", "Mo 08:00, Di 10:00")), u = unit(c, k, { start: "2027-01-11", end: "2027-01-31", weekdays: "Mo 08:00", dates: ["2027-01-11 08:00", "2027-01-18 08:00", "2027-01-25 08:00"] });
  await open();
  when("ab einem Datum", "2027-01-13");
  what(k, "Mo 08:00–08:40", "wird zu …"); target(block(k), "statt Mo 08:00–08:40", { day: "Dienstag", time: "10:00" });
  what(k, "Di 10:00–10:40", "wird zu …"); target(block(k), "statt Di 10:00–10:40", { day: "Montag", time: "08:00" });
  await show();
  return { k, u };
}
const SWAPPED = "01-11 08:00, 01-19 10:00, 01-26 10:00", CROSSED = "8A (Politik und Wirtschaft): Mo 08:00–08:40 wird zu Di 10:00–10:40, Di 10:00–10:40 wird zu Mo 08:00–08:40. Einheiten, die nur einen Teil dieser Termine haben, wechseln mit.";
test("Zwei Termine einer Klasse tauschen: In der Tabelle steht beide Male dasselbe, darunter sagt es ein Satz; eine Einheit mit nur einem der Termine wechselt. Kommt etwas dazwischen, steht er in der neuen Vorschau noch da", async () => {
  const { u } = await swapping(), said = () => $$(".tp-preview > p", page()).map(text);
  assert.deepEqual([alerts(), table($$(".tp-table", page())[0]), said()], [[], ["8A (Politik und Wirtschaft) | Mo 08:00–08:40, Di 10:00–10:40 | Mo 08:00–08:40, Di 10:00–10:40"], [CROSSED]]);
  assert.equal(unitsOf()[0].rows.length, 2);
  await ok(c, "POST", "/free-days", { label: "Pädagogischer Tag", from: "2027-01-19", scope: "gym" });
  await press(SHIFT);
  assert.deepEqual([alerts(), said(), buttons(), note().startsWith(PRE)], [[], [CROSSED], ["an", "an"], true]);
  await press(SHIFT);
  assert.deepEqual([globalThis.__go.length, plan(c, u)], [1, "01-11 08:00, 01-26 10:00, –"]);
});
test("Geht beim Tauschen die Antwort verloren, wird beim nächsten Versuch nicht zurückgetauscht – mit beiden Knöpfen; kam die Anfrage gar nicht an, wird jetzt getauscht", async () => {
  for (const [name, arrived] of [[SHIFT, true], [ONLY, true], [SHIFT, false]]) {
    c = await ctx(); globalThis.__go = [];
    const { u } = await swapping(), what = name + (arrived ? "" : ", nicht angekommen");
    W.at("2027-01-07", "10:01");
    if (arrived) lose = SAVE; else missing(SAVE);
    await press(name);
    assert.deepEqual([alerts(), buttons(), plan(c, u) === SWAPPED, stored(c, u).now], [[LOST], name === SHIFT ? ["aus", "an"] : ["an", "aus"], arrived && name === SHIFT, arrived ? "Di 10:00" : "Mo 08:00"], what);
    const before = W.dump(c);
    await press(name);
    assert.deepEqual([globalThis.__go, globalThis.__guard.dirty(), W.dump(c) === before, plan(c, u) === SWAPPED, stored(c, u).now], [["#/lk/einstellungen"], false, arrived, name === SHIFT, "Di 10:00"], what);
    assert.equal(await cardSays(), "Gespeichert: Der neue Stundenplan gilt ab Mi, 13.01.2027. " + (name === SHIFT ? "2 Stunden haben in 1 Einheit einen neuen Termin." : "Die Sitzungen einer Einheit sind noch nicht auf die neuen Termine verteilt."), what);
  }
});
test("„+ Klasse oder Kurs“: Gibt es die neue Klasse inzwischen schon (auf einem anderen Gerät angelegt), steht sie danach in der Liste; das Formular bleibt, bis die Lehrkraft es entfernt", async () => {
  await make(c, gym("8A", "Mo 08:00"));
  await open();
  when("ab sofort");
  click(step(2), "+ Klasse oder Kurs");
  const fresh = $(".tp-fresh", page());
  for (const x of ["Gymnasium", "Politik und Wirtschaft", "Jahrgang 10", "10C", "+ Termin pro Woche"]) click(fresh, x);
  put(field(fresh, "Beginn des Termins 1 (Uhrzeit)"), "11:40");
  const there = await make(c, gym("10C", "Fr 08:00"));
  await show();
  assert.deepEqual(alerts(), ["10C (Politik und Wirtschaft) gibt es im Schuljahr 2026/27 schon. Bitte wählen Sie die Klasse aus der Liste."]);
  assert.deepEqual([$$("select.tp-what", block(there)).map(nameOf), $$(".tp-fresh", page()).length, buttons()], [["Fr 08:00–08:40: Was ändert sich?"], 1, ["–", "–"]]);
  click(fresh, "Doch nicht anlegen"); what(there, "Fr 08:00–08:40", "entfällt");
  await show();
  assert.deepEqual([alerts(), buttons()], [[], ["an", "an"]]);
});

test("Abnahme 6: Ein späteres Datum zeigt den Stand dieses Tages; eine schon geplante spätere Änderung nennt die Seite, die Vorschau sagt, dass sie wegfällt; Eingaben überstehen den Wechsel", async () => {
  const k = await make(c, gym("8A", "Mo 08:00, Di 08:00"));
  await saveNow(c, changeOf("2027-02-01", [[k, W.P("Mo 08:00>Do 08:00, Di 08:00")]]));
  await open();
  assert.match(text(block(k)), /Schon geplant ist: ab Mo, 01\.02\.2027: Di 08:00–08:40, Do 08:00–08:40\. Ändern Sie hier etwas, fällt das weg\./);
  what(k, "Di 08:00–08:40", "wird zu …"); target(block(k), "statt Di 08:00–08:40", { time: "10:00" });
  when("ab einem Datum", "2027-02-08");
  assert.deepEqual($$("select.tp-what", block(k)).map((s) => [nameOf(s), chosen(s)]), [["Di 08:00–08:40: Was ändert sich?", "wird zu …"], ["Do 08:00–08:40: Was ändert sich?", "bleibt"]]);
  assert.doesNotMatch(text(block(k)), /Schon geplant/);
  put(field(step(1), "Datum"), "2027-01-20");
  assert.deepEqual($$("select.tp-what", block(k)).map(chosen), ["bleibt", "wird zu …"]);
  await show();
  assert.match(text($(".tp-preview", page())), /8A \(Politik und Wirtschaft\): Die bisher geplante Änderung ab Mo, 01\.02\.2027 \(Di 08:00–08:40, Do 08:00–08:40\) fällt damit weg\./);
});
test("Klassen des Schuljahres, in dem der Tag liegt: ab August stehen die des nächsten da; von der Seite einer solchen Klasse aus ist ihr erster Tag vorgewählt", async () => {
  const a = await make(c, gym("8A", "Mo 08:00")), n = await make(c, gym("9A", "Di 08:00", { schoolYear: "2027/28" })), bare = await make(c, gym("7C", "", { subject: "ethik" }));
  await open();
  when("ab einem Datum", "2027-08-02");
  assert.deepEqual([$$(".tp-class", page()).map((x) => x.id), text($("p", step(2)))], [["tp-" + n.id], "Klassen und Kurse im Schuljahr 2027/28 mit ihren Terminen am Mo, 02.08.2027. Jeder Termin bleibt, wenn Sie nichts anderes wählen."]);
  await open(n.id);
  assert.deepEqual([field(step(1), "ab einem Datum").checked, field(step(1), "Datum").value, focused(), globalThis.__guard.dirty()], [true, "2027-08-01", "9A (Politik und Wirtschaft)", false]);
  await open(a.id);
  assert.deepEqual([named(step(1), /^ab /).map((x) => x.checked), focused()], [[false, false], "8A (Politik und Wirtschaft)"]);
  await open(bare.id);
  assert.deepEqual([!!block(bare), focused(), globalThis.__guard.dirty()], [true, "7C (Ethik)", false], "eine Klasse ohne Termine ist schon aufgenommen");
});

test("Eine aufgenommene Klasse beginnt mit einem leeren Termin: Hat sie am neu gewählten Tag schon Termine, ist er weg – die Vorschau verlangt nichts dazu, und beim Verlassen fragt die Seite nicht; Eingetragenes bleibt", async () => {
  const k = await make(c, gym("9B", "")), added = () => $$(".tp-add", block(k)).length, dirty = () => globalThis.__guard.dirty();
  await saveNow(c, changeOf("2027-02-01", [[k, W.P(">Mo 08:00")]]));
  await open(k.id);
  when("ab einem Datum", "2027-01-18");
  assert.deepEqual([added(), dirty()], [1, false]);
  put(field(step(1), "Datum"), "2027-02-08");
  assert.deepEqual([added(), $$("select.tp-what", block(k)).map(nameOf), dirty()], [0, ["Mo 08:00–08:40: Was ändert sich?"], false]);
  await show();
  assert.deepEqual(alerts(), ["Mit Ihren Eingaben ändert sich am Stundenplan nichts."]);
  put(field(step(1), "Datum"), "2027-01-18");
  assert.equal(added(), 1, "vorher hat sie noch keine");
  target(block(k), "des neuen Termins 1", { day: "Mittwoch" });
  put(field(step(1), "Datum"), "2027-02-08");
  assert.deepEqual([added(), dirty()], [1, true], "der eingetragene Tag geht nicht verloren");
});

test("Verlassen: Die Seite meldet ungespeicherte Eingaben, nicht das Datum allein; nach dem Speichern keine mehr", async () => {
  const k = await make(c, gym("8A", "Mo 08:00")), dirty = () => globalThis.__guard.dirty();
  await open();
  assert.equal(dirty(), false);
  when("ab einem Datum", "2027-01-13");
  assert.equal(dirty(), false, "nur das Datum");
  what(k, "Mo 08:00–08:40", "entfällt"); assert.equal(dirty(), true);
  what(k, "Mo 08:00–08:40", "bleibt"); assert.equal(dirty(), false, "zurückgenommen");
  click(step(2), "+ Klasse oder Kurs"); assert.equal(dirty(), false, "ein leeres Formular");
  click($(".tp-fresh", page()), "Gymnasium"); assert.equal(dirty(), true);
  click($(".tp-fresh", page()), "Doch nicht anlegen"); assert.equal(dirty(), false);
  what(k, "Mo 08:00–08:40", "wird zu …"); target(block(k), "statt Mo 08:00–08:40", { day: "Freitag" });
  await show(); await press("Abbrechen");
  assert.deepEqual([globalThis.__go, dirty()], [["#/lk/einstellungen"], true], "„Abbrechen“ geht zurück, die Rückfrage stellt die Seite (app.js)");
  put(field(step(1), "Datum"), "2027-08-02");
  assert.deepEqual([block(k), dirty()], [null, true], "auch, wenn ein Datum im nächsten Schuljahr die Klasse gerade nicht zeigt");
  put(field(step(1), "Datum"), "2027-01-13"); await show();
  await press(SHIFT);
  assert.equal(dirty(), false);
});

const TODAY = "Gespeichert: Der neue Stundenplan gilt ab heute, Do, 07.01.2027. An den Terminen der Sitzungen hat sich nichts geändert.";
/* Zwei Klassen, zwei Tage: Zur 8A ist etwas ab 08.02. eingetragen (dort gilt dann schon Do statt Mo), gewählt ist danach „ab sofort“ */
const LATER = "8A (Politik und Wirtschaft)", NOT_YET = " Noch nicht gespeichert sind Ihre Eingaben zu " + LATER + ".";
async function apart() {
  const a = await make(c, gym("8A", "Mo 08:00, Di 08:00")), b = await make(c, gym("9B", "Mi 08:00"));
  await saveNow(c, changeOf("2027-02-01", [[a, W.P("Mo 08:00>Do 08:00, Di 08:00")]]));
  await open();
  when("ab einem Datum", "2027-02-08"); what(a, "Do 08:00–08:40", "wird zu …"); target(block(a), "statt Do 08:00–08:40", { time: "10:00" });
  click(step(1), "ab sofort");
  return { a, b };
}
const picks = (k) => $$("select.tp-what", block(k)).map((s) => nameOf(s).replace(": Was ändert sich?", " ") + chosen(s));
test("Eingaben, die zum gewählten Tag nicht passen, nennt die Seite. Nach dem Speichern der übrigen bleibt sie offen, sagt es noch einmal, und mit dem passenden Datum lassen sie sich speichern", async () => {
  const { a, b } = await apart(), off = () => text($(".tp-off", page())), dirty = () => globalThis.__guard.dirty();
  assert.equal(off(), "Nicht dabei sind Ihre Eingaben zu " + LATER + ": Heute gibt es die geänderten Termine nicht. Die Eingaben bleiben stehen; speichern können Sie sie mit einem passenden Datum.");
  await show();
  assert.deepEqual(alerts(), ["Mit Ihren Eingaben ändert sich am Stundenplan nichts."], "allein mit ihnen gibt es nichts zu speichern");
  what(b, "Mi 08:00–08:40", "wird zu …"); target(block(b), "statt Mi 08:00–08:40", { day: "Freitag" });
  await show();
  assert.deepEqual(table($$(".tp-table", page())[0]), ["9B (Politik und Wirtschaft) | Mi 08:00–08:40 | Fr 08:00–08:40"]);
  await press(SHIFT);
  const done = TODAY + NOT_YET;
  assert.deepEqual([globalThis.__go, note(), focused(), buttons(), dirty(), picks(b), !!off()], [[], done, done, ["–", "–"], true, ["Fr 08:00–08:40 bleibt"], true]);
  assert.deepEqual([step(1).inert, step(2).inert, field(step(3), "Vorschau anzeigen").classList.contains("primary")], [false, false, true]);
  await show();
  assert.deepEqual(alerts(), ["Mit Ihren Eingaben ändert sich am Stundenplan nichts."], "Gespeichertes geht nicht noch einmal mit");
  when("ab einem Datum", "2027-02-08");
  assert.deepEqual([off(), picks(a)], ["", ["Di 08:00–08:40 bleibt", "Do 08:00–08:40 wird zu …"]]);
  await show(); await press(SHIFT);
  assert.deepEqual([globalThis.__go, dirty(), times(await get(c, a.id)).slice(1), times(await get(c, b.id)).slice(1)], [["#/lk/einstellungen"], false, ["2027-02-01: Di 08:00, Do 08:00", "2027-02-08: Di 08:00, Do 10:00"], ["2027-01-07: Fr 08:00"]]);
});
test("Bleibt die Seite nach dem Speichern offen, sind herausgenommene, aufgenommene und neue Klassen keine Eingaben mehr", async () => {
  const d = await make(c, gym("9C", "")), { a, b } = await apart();
  click(block(b), "Klasse aus dem Stundenplan nehmen");
  click(step(2), "+ Klasse oder Kurs"); click(step(2), "Aufnehmen"); target(block(d), "des neuen Termins 1", { day: "Montag", time: "12:00" });
  click(step(2), "+ Klasse oder Kurs");
  for (const x of ["Gymnasium", "Politik und Wirtschaft", "Jahrgang 10", "10C", "+ Termin pro Woche"]) click($(".tp-fresh", page()), x);
  put(field($(".tp-fresh", page()), "Beginn des Termins 1 (Uhrzeit)"), "11:40");
  await show(); await press(SHIFT);
  assert.deepEqual([alerts(), globalThis.__go, note().endsWith(NOT_YET), $$(".tp-fresh", page()).length, block(b), picks(d), $$(".tp-add", page()).length], [[], [], true, 0, null, ["Mo 12:00–12:45 bleibt"], 0]);
  assert.deepEqual($$(".tp-class h4", page()).map(text), [LATER, "9C (Politik und Wirtschaft)", "10C (Politik und Wirtschaft)"]);
  when("ab einem Datum", "2027-02-08"); what(a, "Do 08:00–08:40", "bleibt");
  assert.equal(globalThis.__guard.dirty(), false, "zurückgenommen ist nichts mehr offen");
});
test("Fallen durch das Speichern auch die Termine weg, zu denen noch etwas eingetragen war, ist nichts mehr offen: Die Seite schließt wie sonst, und beim Verlassen fragt sie nicht", async () => {
  const { a } = await apart();
  what(a, "Mo 08:00–08:40", "wird zu …"); target(block(a), "statt Mo 08:00–08:40", { day: "Mittwoch", time: "12:00" });
  await show();
  assert.ok($$("p", page()).map(text).includes(LATER + ": Die bisher geplante Änderung ab Mo, 01.02.2027 (Di 08:00–08:40, Do 08:00–08:40) fällt damit weg."));
  await press(SHIFT);
  assert.deepEqual([globalThis.__go, globalThis.__guard.dirty(), times(await get(c, a.id)).slice(1)], [["#/lk/einstellungen"], false, ["2027-01-07: Di 08:00, Mi 12:00"]]);
});
test("Geht die Antwort verloren und sind zu einem anderen Tag noch Eingaben da, nennt sie die Rückfrage beim Verlassen; nach dem nächsten Versuch bleibt die Seite offen wie sonst", async () => {
  const { b } = await apart();
  what(b, "Mi 08:00–08:40", "wird zu …"); target(block(b), "statt Mi 08:00–08:40", { day: "Freitag" });
  await show();
  lose = SAVE;
  await press(SHIFT);
  assert.equal(globalThis.__guard.text(), NOT_SURE + " Nicht dabei sind Ihre Eingaben zu " + LATER + "; sie gehen in jedem Fall verloren.");
  await press(SHIFT);
  assert.deepEqual([alerts(), note(), globalThis.__guard.dirty(), globalThis.__guard.text(), picks(b), locks()], [[], TODAY + NOT_YET, true, UNSAVED, ["Fr 08:00–08:40 bleibt"], [...FREE, "–", "–"]]);
});
test("Lässt sich die Seite nach dem Speichern nicht neu laden, sagt sie, dass oben noch die Termine von vorher stehen; „Vorschau anzeigen“ liest sie zuerst neu", async () => {
  const { a, b } = await apart();
  what(b, "Mi 08:00–08:40", "wird zu …"); target(block(b), "statt Mi 08:00–08:40", { day: "Freitag" });
  await show();
  missing(/^GET .*\/courses$/);
  await press(SHIFT);
  assert.deepEqual([note(), picks(b), locks()], [TODAY + NOT_YET + " Oben stehen noch die Termine von vorher, denn sie ließen sich nicht neu laden. „Vorschau anzeigen“ versucht es noch einmal.", ["Mi 08:00–08:40 bleibt"], [...FREE, "–", "–"]]);
  when("ab einem Datum", "2027-02-08");
  missing(/^GET .*\/courses$/);
  await show();
  assert.deepEqual([alerts(), picks(b)], [[GONE], ["Mi 08:00–08:40 bleibt"]]);
  await show();
  assert.deepEqual([alerts(), picks(b), table($$(".tp-table", page())[0])], [[], ["Fr 08:00–08:40 bleibt"], [LATER + " | Di 08:00–08:40, Do 08:00–08:40 | Di 08:00–08:40, Do 10:00–10:40"]]);
  const reads = sent("GET", "/courses").length;
  await show(); await press(SHIFT);
  assert.deepEqual([sent("GET", "/courses").length, globalThis.__go.length, times(await get(c, a.id)).at(-1), times(await get(c, b.id)).at(-1)], [reads, 1, "2027-02-08: Di 08:00, Do 10:00", "2027-01-07: Fr 08:00"], "danach liest sie nicht noch einmal");
});
test("Schreibt die Lehrkraft weiter, während „Vorschau anzeigen“ die Seite erst neu liest, prüft die Seite ihre Eingaben noch nicht: Der Fokus bleibt in ihrem Feld", async () => {
  const { b } = await apart(), MINUTES = "Dauer des neuen Termins 1 in Minuten";
  what(b, "Mi 08:00–08:40", "wird zu …"); target(block(b), "statt Mi 08:00–08:40", { day: "Freitag" });
  await show();
  missing(/^GET .*\/courses$/);
  await press(SHIFT);
  when("ab einem Datum", "2027-02-08"); click(block(b), "+ Termin");   // noch ohne Beginn: Danach fragte die Prüfung
  const goOn = pause(/^GET .*\/courses$/), asked = sent("POST", "/timetable/preview").length;
  click(step(3), "Vorschau anzeigen"); await D.sleep(20);
  put(field(block(b), MINUTES), "45");
  await goOn();
  assert.deepEqual([focused(), alerts(), sent("POST", "/timetable/preview").length - asked, picks(b)], [MINUTES, [], 0, ["Fr 08:00–08:40 bleibt"]], "neu gelesen ist sie");
  await show();
  assert.deepEqual([focused(), alerts()], ["Beginn des neuen Termins 1 (Uhrzeit)", ["9B (Politik und Wirtschaft): Bitte den Beginn des neuen Termins eintragen."]], "erst der nächste Klick prüft");
});
test("Bleibt die Seite nach dem Speichern offen, gilt ein angekreuztes „Ende verlängern“ für die nächste Vorschau nicht mehr; solange gespeichert wird und danach offen ist, wie es ausging, lässt es sich nicht ändern", async () => {
  const a = await make(c, gym("8A", "Mo 08:00, Di 08:00")), b = await make(c, gym("9B", "Mo 08:00, Di 08:00")), u = eight(b, { end: "2027-01-26" }), box = () => field($(".tp-unit", page()), /^Ende der Einheit/);
  await saveNow(c, changeOf("2027-02-01", [[a, W.P("Mo 08:00>Do 08:00, Di 08:00")]]));
  await open();
  when("ab einem Datum", "2027-02-08"); what(a, "Do 08:00–08:40", "entfällt");
  put(field(step(1), "Datum"), "2027-01-18"); what(b, "Mo 08:00–08:40", "entfällt");
  await show();
  click(page(), nameOf(box())); await idle();
  assert.deepEqual([box().checked, box().disabled, sent("POST", "/timetable/preview").at(-1).body.extend], [true, false, [u]]);
  lose = SAVE;
  const go = pause(SAVE);
  click(step(3), SHIFT); await D.sleep(5);
  assert.equal(box().disabled, true);
  await go();
  assert.deepEqual([alerts(), box().disabled], [[LOST], true]);
  await press(SHIFT);
  assert.deepEqual([stored(c, u).end, note().endsWith(NOT_YET), sent("POST", "/timetable").map((x) => x.body.extend)], ["2027-02-09", true, [[u], [u]]]);
  put(field(step(1), "Datum"), "2027-02-08"); await show();
  assert.deepEqual([alerts(), buttons(), sent("POST", "/timetable/preview").at(-1).body.extend], [[], ["an", "an"], undefined]);
});

const elsewhere = () => $("#app").replaceChildren(document.createElement("main")), toastText = () => text($$("#toasts > *").at(-1));
/* hält die nächste passende Anfrage an → Funktion, die sie weiterlaufen lässt */
const pause = (re) => { let free; hold = { re, gate: new Promise((r) => { free = r; }) }; return async () => { free(); await idle(); }; };
const RUNNING = "Das Speichern läuft noch. Gelingt es nicht, gehen Ihre Änderungen am Stundenplan verloren.";
test("Steht die Rückfrage „Seite verlassen?“ noch offen, wenn feststeht, wie das Speichern ausging, schließt die Seite sie – bevor sie weitergeht, neu rechnet oder den Fehler zeigt; auch nach dem Neulesen, wenn noch etwas offen ist", async () => {
  const cases = { gespeichert: [() => {}, [0], 1], "etwas kam dazwischen": [async (b) => { W.at("2027-01-07", "10:01"); await saveNow(c, changeOf("2027-03-01", [[b, W.P("Mi 08:00>Do 12:00")]])); }, [0], 0], "Antwort verloren": [() => { lose = SAVE; }, [0], 0], "zu einem anderen Tag ist noch etwas offen": [() => {}, [0, 0], 0] };
  for (const [name, [act, closed, gone]] of Object.entries(cases)) {
    c = await ctx(); globalThis.__go = [];
    const two = closed.length > 1, b = two ? (await apart()).b : await make(c, gym("9B", "Mi 08:00"));
    if (!two) { await open(); when("ab sofort"); }
    what(b, "Mi 08:00–08:40", "wird zu …"); target(block(b), "statt Mi 08:00–08:40", { day: "Freitag" });
    await show();
    const g = globalThis.__guard, free = pause(SAVE);
    click(step(3), SHIFT); await D.sleep(5);
    assert.deepEqual([g.settled, g.text()], [undefined, RUNNING + (two ? " Nicht dabei sind Ihre Eingaben zu " + LATER + "; sie gehen in jedem Fall verloren." : "")], name);
    await act(b); await free();
    assert.deepEqual([g.settled, globalThis.__go.length], [closed, gone], name);
  }
});
test("Solange gespeichert wird, nimmt die Seite keine Eingaben an, und beim Verlassen sagt die Rückfrage, dass es noch läuft. Geht die Lehrkraft trotzdem, bleibt sie, wo sie ist; wie es ausging, sagt eine Meldung", async () => {
  const cases = { gespeichert: [() => {}, TODAY],
    "etwas kam dazwischen": [async (k) => { W.at("2027-01-07", "10:01"); await saveNow(c, changeOf("2027-02-01", [[k, W.P("Mo 08:00>Fr 08:00")]])); }, "Stundenplan: Gespeichert wurde nichts. Inzwischen hat sich etwas geändert."],
    "Antwort verloren": [() => { lose = SAVE; }, "Stundenplan: Ob gespeichert wurde, ist nicht sicher. " + GONE + " Was gilt, zeigt die Karte „Stundenplan“ in den Einstellungen."] };
  for (const [name, [act, message]] of Object.entries(cases)) {
    c = await ctx();
    const k = await make(c, gym("8A", "Mo 08:00"));
    await open();
    when("ab sofort"); what(k, "Mo 08:00–08:40", "wird zu …"); target(block(k), "statt Mo 08:00–08:40", { day: "Freitag" });
    await show();
    const ask = globalThis.__guard.text, free = pause(SAVE);
    assert.equal(ask(), UNSAVED);
    click(step(3), SHIFT); await D.sleep(5);
    assert.deepEqual([locks(), step(3).inert, step(1).classList.contains("tp-held"), ask()], [[true, true, true, "aus"], false, false, RUNNING], name);   // der gewählte Knopf heißt solange „Speichere …“
    await act(k);
    const previews = sent("POST", "/timetable/preview").length;
    elsewhere(); await free();
    assert.deepEqual([toastText(), globalThis.__go, sent("POST", "/timetable/preview").length - previews], [message, [], 0], name);
  }
});
test("Auch während die Seite nach dem Speichern neu liest, weil noch etwas offen ist, holt sie niemanden zurück: Eine Meldung sagt, was gespeichert ist", async () => {
  const { a, b } = await apart();
  what(b, "Mi 08:00–08:40", "wird zu …"); target(block(b), "statt Mi 08:00–08:40", { day: "Freitag" });
  what(a, "Mo 08:00–08:40", "wird zu …"); target(block(a), "statt Mo 08:00–08:40", { day: "Mittwoch", time: "12:00" });
  await show();
  const goOn = pause(/^GET .*\/courses$/);
  click(step(3), SHIFT); await D.sleep(20);
  const reading = TODAY + " Lade die Termine neu …";
  assert.deepEqual([sent("POST", "/timetable").length, note(), focused(), buttons(), globalThis.__guard.text()],
    [1, reading, reading, ["–", "–"], "Der neue Stundenplan ist gespeichert. Nicht dabei sind Ihre Eingaben zu " + LATER + "; sie gehen dann verloren."], "gespeichert ist es schon, und die Seite sagt es sofort");
  elsewhere();
  await goOn();
  assert.deepEqual([globalThis.__go, toastText()], [[], TODAY]);
});
/* Was holt die Seite ins Bild, und wo liegt danach der Fokus? act() löst das Speichern auf; der Link „Einstellungen“ hat den Fokus, wie nach „Seite verlassen?“ */
async function lands(act) {
  const proto = document.body.constructor.prototype, was = proto.scrollIntoView, seen = [], free = pause(SAVE);
  click(step(3), SHIFT); await D.sleep(5);
  field(page(), "Einstellungen").focus();
  await act();
  proto.scrollIntoView = function () { seen.push(this.classList.contains("err") ? "Meldung" : this === $(".tp-note", page()) ? "Statuszeile" : text(this)); };
  try { await free(); } finally { proto.scrollIntoView = was; }
  return { seen, focus: focused(), alerts: alerts() };
}
test("Kommt das Ergebnis, während der Fokus wieder auf dem Link liegt, für den „Seite verlassen?“ offen stand, holt die Seite Meldung und Knopf ins Bild und den Fokus dorthin; bei „Abbrechen“ bleibt er", async () => {
  const k = await make(c, gym("8A", "Mo 08:00")), u = unit(c, k, { ...CAL, dates: ["2027-01-11 08:00", "2027-01-18 08:00"] });
  await open(); when("ab sofort"); what(k, "Mo 08:00–08:40", "wird zu …"); target(block(k), "statt Mo 08:00–08:40", { day: "Freitag" });
  await show();
  assert.deepEqual(await lands(() => missing(SAVE, 502, "Fehler 502")), { seen: ["Meldung", SHIFT], focus: SHIFT, alerts: ["Fehler 502." + UNSURE] }, "nicht sicher; der Satz ohne Punkt bekommt einen");
  assert.deepEqual(await lands(() => missing(SAVE, 400, "So geht es nicht.")), { seen: ["Meldung", SHIFT], focus: SHIFT, alerts: ["So geht es nicht."] }, "ein klares Nein");
  const r = await lands(() => ok(c, "POST", "/free-days", { label: "Pädagogischer Tag", from: "2027-01-15", scope: "gym" }));
  assert.deepEqual([r.seen, r.focus.startsWith(PRE), r.alerts], [["Statuszeile"], true, []], "etwas kam dazwischen: die neue Vorschau");
  // liegt er bei den Knöpfen, bleibt er dort
  const free = pause(SAVE);
  missing(SAVE, 429, "Zu viele Anfragen.");
  click(step(3), SHIFT); await D.sleep(5); field(step(3), "Abbrechen").focus(); await free();
  assert.deepEqual([focused(), alerts(), plan(c, u)], ["Abbrechen", ["Zu viele Anfragen."], "01-11 08:00, 01-18 08:00"]);
});
test("Kommt beim Speichern etwas dazwischen und geht auch keine neue Vorschau, sagt die Meldung beides: Gespeichert wurde nichts, und warum. Sie steht bei „Vorschau anzeigen“, und der Knopf holt sie nach; ebenso, wenn „Ende verlängern“ scheitert", async () => {
  const k = await make(c, gym("8A", "Mo 08:00, Di 08:00")), u = eight(k, { end: "2027-01-26" }), where = () => $(".err", step(3)).previousElementSibling, box = () => field($(".tp-unit", page()), /^Ende der Einheit/);
  await open(); when("ab einem Datum", "2027-01-18"); what(k, "Mo 08:00–08:40", "entfällt");
  await show();
  await ok(c, "POST", "/free-days", { label: "Pädagogischer Tag", from: "2027-01-19", scope: "gym" });
  const { version } = stored(c, u);
  missing(/\/courses$/);
  await press(SHIFT);
  const showing = field(step(3), "Vorschau anzeigen");
  assert.deepEqual([alerts(), note(), locks(), focused(), where().contains(showing), showing.classList.contains("primary")],
    [["Inzwischen hat sich etwas geändert. Gespeichert wurde nichts. " + GONE], "", [...FREE, "aus", "aus"], "Vorschau anzeigen", true, true]);
  await show();
  assert.deepEqual([alerts(), buttons(), stored(c, u).version, note().startsWith(PRE)], [[], ["an", "an"], version, true], "gespeichert ist noch nichts, und die neue Vorschau sagt es");
  missing(/\/timetable\/preview$/);
  click(page(), nameOf(box())); await idle();
  assert.deepEqual([alerts(), focused(), where().contains(showing), buttons()], [[GONE], "Vorschau anzeigen", true, ["aus", "aus"]]);
  await show();
  assert.deepEqual([alerts(), box().checked, buttons()], [[], true, ["an", "an"]], "das Häkchen gilt weiter");
});
test("Kommt beim Speichern etwas dazwischen und schreibt die Lehrkraft schon weiter, während die Seite neu liest, bleibt der Fokus in ihrem Feld, und nichts springt. Dass nichts gespeichert wurde, sagt die Statuszeile trotzdem – auch noch bei der nächsten Vorschau", async () => {
  const STALE = "Sie haben etwas geändert. Bitte wählen Sie noch einmal „Vorschau anzeigen“.", proto = document.body.constructor.prototype, was = proto.scrollIntoView, warned = () => $(".tp-note", page()).classList.contains("warnc");
  const cases = { "das Datum": [() => put(field(step(1), "Datum"), "2027-01-20"), "Datum"], "ein Termin; Schritt 2 ist danach neu gezeichnet": [(k) => what(k, "Di 08:00–08:40", "entfällt"), "Di 08:00–08:40: Was ändert sich?"],
    "A- und B-Wochen": [(k) => click(block(k), "Es gibt A- und B-Wochen"), "Es gibt A- und B-Wochen"],
    "ein neuer Termin, noch ohne Beginn": [(k) => click(block(k), "+ Termin"), "Wochentag des neuen Termins 1", (k) => put(field(block(k), "Beginn des neuen Termins 1 (Uhrzeit)"), "10:00")],
    "in der Frage nach der A-Woche: der Montag": [(k) => put(field(block(k), "Die Woche ab Montag,"), "11.01.2027"), "Die Woche ab Montag,", null, (k) => click(block(k), "Es gibt A- und B-Wochen")],
    "in der Frage nach der A-Woche: der Buchstabe": [(k) => click(block(k), "B-Woche"), "B-Woche", null, (k) => click(block(k), "Es gibt A- und B-Wochen")],
    "in dieser Frage im Formular einer neuen Klasse": [() => click($(".tp-fresh", page()), "B-Woche"), "B-Woche", null, () => {
      click(step(2), "+ Klasse oder Kurs");
      for (const x of ["Gymnasium", "Politik und Wirtschaft", "Jahrgang 10", "10C", "+ Termin pro Woche", "Es gibt A- und B-Wochen"]) click($(".tp-fresh", page()), x);
      put(field($(".tp-fresh", page()), "Beginn des Termins 1 (Uhrzeit)"), "11:40");
    }],
    "„Doch behalten“; der Fokus liegt dann auf dem Namen der Klasse": [(k) => click(block(k), "Doch behalten"), "8A (Politik und Wirtschaft)", null, (k) => click(block(k), "Klasse aus dem Stundenplan nehmen")] };
  for (const [name, [write, where, complete, first]] of Object.entries(cases)) {
    c = await ctx();
    const k = await make(c, gym("8A", "Mo 08:00, Di 08:00")), u = eight(k);
    await open(); when("ab einem Datum", "2027-01-13"); what(k, "Mo 08:00–08:40", "entfällt");
    if (first) first(k);
    await show(); answer();
    await ok(c, "PATCH", "/units/" + u, { title: "Demokratie heute", baseVersion: stored(c, u).version });
    const { version } = stored(c, u), goOn = pause(/^GET .*\/courses$/), asked = sent("POST", "/timetable/preview").length;
    let jumps = 0;
    click(step(3), SHIFT); await D.sleep(20);
    write(k);
    assert.equal(focused(), where, name);
    proto.scrollIntoView = () => { jumps++; };
    try { await goOn(); } finally { proto.scrollIntoView = was; }
    assert.deepEqual([focused(), jumps, note(), warned(), alerts(), locks(), sent("POST", "/timetable/preview").length - asked, stored(c, u).version],
      [where, 0, "Inzwischen hat sich etwas geändert. Gespeichert wurde nichts. " + STALE, true, [], [...FREE, "aus", "aus"], 0, version], name);
    if (complete) complete(k);
    missing(/\/timetable\/preview$/); await show();
    assert.deepEqual([note(), warned(), alerts(), buttons()], ["Inzwischen hat sich etwas geändert. Gespeichert wurde nichts.", true, [GONE], ["aus", "aus"]], name + ": Die nächste Vorschau scheitert");
    await show();
    answer();
    assert.deepEqual([note().startsWith(PRE), warned(), alerts(), buttons()], [true, true, [], ["an", "an"]], name + ": die nächste Vorschau");
    put(field(step(1), "Datum"), "2027-01-21");
    assert.deepEqual([note(), warned()], [STALE, false], name);
    await show(); answer();
    assert.deepEqual([note().startsWith("Inzwischen"), warned(), buttons()], [false, false, ["an", "an"]], name + ": danach nicht mehr");
  }
});
test("Schließt die Lehrkraft die Seite oder das Fenster, während nach „Inzwischen hat sich etwas geändert“ noch neu gerechnet wird, sagt eine Meldung, dass nichts gespeichert wurde; im Fenster gilt eine andere Woche sofort", async () => {
  const NOTHING = "Stundenplan: Gespeichert wurde nichts. Inzwischen hat sich etwas geändert.", PREVIEW = /\/timetable\/preview$/, off = (from) => ok(c, "POST", "/free-days", { label: "Pädagogischer Tag", from, scope: "gym" });
  const k = await make(c, gym("8A", "Mo 08:00 A, Di 08:00", { schoolWeek: { monday: "2027-01-04", week: "A" } })), u = eight(k);
  /* Speichern (etwas kam dazwischen), dann act(), während die neue Vorschau noch rechnet → letzte Meldung; gespeichert ist nichts */
  const meanwhile = async (root, button, act) => {
    $("#toasts").replaceChildren();
    const before = W.dump(c), goOn = pause(PREVIEW);
    click(root, button); await D.sleep(20); act(); await goOn();
    assert.ok(W.dump(c) === before, "nichts gespeichert");
    return toastText();
  };
  await open(); when("ab einem Datum", "2027-01-13"); what(k, "Di 08:00–08:40", "wird zu …"); target(block(k), "statt Di 08:00–08:40", { day: "Freitag" });
  await show(); await off("2027-01-15");
  assert.deepEqual([await meanwhile(step(3), SHIFT, elsewhere), globalThis.__go], [NOTHING, []], "die Seite");
  const card = SP.timetableCard().el;
  $("#app").replaceChildren(card); await idle();
  await press("Ab einer Woche tauschen", card); await off("2027-01-19");
  const root = dialog().parentNode;
  assert.equal(await meanwhile(root, SHIFT, () => put(field(root, "Tauschen ab der Woche ab Montag,"), "11.01.2027 (KW 2, bisher B-Woche)")), null, "andere Woche gewählt: Das Fenster ist noch offen");
  assert.deepEqual([focused(), note(root).startsWith(PRE), alerts(root), buttons(root)], ["Tauschen ab der Woche ab Montag,", true, [], ["an", "an"]]);
  await off("2027-01-25");
  assert.equal(await meanwhile(root, SHIFT, () => { missing(PREVIEW); put(field(root, "Tauschen ab der Woche ab Montag,"), "18.01.2027 (KW 3, bisher A-Woche)"); }), null, "andere Woche gewählt, und deren Vorschau scheitert");
  assert.deepEqual([note(root), alerts(root), buttons(root)], ["Inzwischen hat sich etwas geändert. Gespeichert wurde nichts.", [GONE], ["aus", "aus"]]);
  put(field(root, "Tauschen ab der Woche ab Montag,"), "11.01.2027 (KW 2, bisher B-Woche)"); await idle();
  assert.deepEqual([note(root).startsWith(PRE), alerts(root), buttons(root)], [true, [], ["an", "an"]]);
  await off("2027-01-26");
  assert.deepEqual([await meanwhile(root, SHIFT, () => click(root, "Schließen")), dialog()], [NOTHING, null], "Fenster „A- und B-Wochen tauschen“");
  await saveNow(c, changeOf("2027-01-13", [[k, W.P("Mo 08:00 A, Di 08:00>Do 08:00")]]), false);
  const main = document.createElement("main"), seen = [], unitNow = async () => (await ok(c, "GET", "/units/" + u)).unit, box = reviseBox(await unitNow(), { onChange: (x) => { seen.push(x.version); } });
  main.append(box); $("#app").replaceChildren(main);
  await press("Sitzungen jetzt verschieben", box);
  await ok(c, "PATCH", "/units/" + u, { title: "Demokratie heute", baseVersion: (await unitNow()).version });
  const win = dialog();
  assert.deepEqual([await meanwhile(win, "Sitzungen verschieben", () => click(win, "Schließen")), dialog(), seen], [NOTHING, null, []], "Fenster „Sitzungen jetzt verschieben“");
});
test("Geht die Lehrkraft während eines langsamen Speicherns in die Einstellungen, liest die Karte dort neu, sobald das Ergebnis da ist: Sonst zeigte sie den Plan von vorher", async () => {
  const k = await make(c, gym("8A", "Mo 08:00")), line = (card) => $$(".tp-line", card).map((x) => text(x).replace("8A (Politik und Wirtschaft)", ""));
  for (const [name, act, from, day, to] of [["Antwort verloren", () => { lose = SAVE; }, "Mo 08:00–08:40", "Freitag", "Fr 08:00–08:40"], ["gespeichert", () => {}, "Fr 08:00–08:40", "Mittwoch", "Mi 08:00–08:40"]]) {
    await open(); when("ab sofort"); what(k, from, "wird zu …"); target(block(k), "statt " + from, { day });
    await show();
    const free = pause(SAVE);
    act();
    click(step(3), SHIFT); await D.sleep(5);
    elsewhere();
    const card = SP.timetableCard().el;
    $("#app").replaceChildren(card);
    for (let i = 0; i < 100 && !$(".tp-line", card); i++) await D.sleep(1);
    const before = line(card);
    await free();
    assert.deepEqual([before, line(card)], [[from], [to]], name);
  }
});
test("Beantwortet inzwischen ein anderes Gerät, welche Woche eine A-Woche ist, weicht die Frage auf der Seite dieser Antwort – bei einer vorhandenen Klasse wie im Formular einer neuen", async () => {
  for (const fresh of [false, true]) {
    c = await ctx();
    const a = await make(c, gym("8A", "Mo 08:00")), b = await make(c, gym("9B", "Di 08:00"));
    await open();
    when("ab sofort");
    if (fresh) {
      click(step(2), "+ Klasse oder Kurs");
      const f = $(".tp-fresh", page());
      for (const x of ["Gymnasium", "Politik und Wirtschaft", "Jahrgang 10", "10C", "+ Termin pro Woche", "Es gibt A- und B-Wochen"]) click(f, x);
      put(field(f, "Beginn des Termins 1 (Uhrzeit)"), "11:40"); put(field(f, "Woche des Termins 1"), "nur A-Woche");
    } else { click(block(a), "Es gibt A- und B-Wochen"); what(a, "Mo 08:00–08:40", "wird zu …"); target(block(a), "statt Mo 08:00–08:40", { week: "nur A-Woche" }); }
    click(step(2), "A-Woche");
    await show();
    assert.deepEqual(alerts(), []);
    await saveNow(c, changeOf(null, [[b, W.P("Di 08:00>Di 08:00 B")]], { schoolWeek: { gym: { monday: "2027-01-04", week: "B" } } }));
    await press(SHIFT);
    assert.deepEqual([note().startsWith(PRE), named(step(2), "A-Woche").length, $$(".tt-ask", page()).map(text)], [true, 0, ["Diese Woche (ab Montag, 04.01.2027) ist eine B-Woche. Das gilt für alle Klassen und Kurse am Gymnasium."]], fresh ? "neue Klasse" : "vorhandene Klasse");
  }
});

test("„Abmelden“ mit ungespeicherten Eingaben: Erst kommt die Rückfrage; bleibt die Lehrkraft, bleibt sie auch angemeldet", async () => {
  const { T: login, teacherBar } = await import("../../public/teacher.js?abmelden");   // die echte Menüleiste – ohne den Zusatz käme die Attrappe
  let asked = 0;
  login.token = "erfunden";
  globalThis.__mayLeave = async () => { asked++; return false; };
  try {
    const bar = teacherBar("settings");
    document.body.append(bar);
    click(bar, "Abmelden"); await idle();
    assert.deepEqual([asked, login.token, globalThis.__go], [1, "erfunden", []]);
    bar.remove();
  } finally { globalThis.__mayLeave = null; login.token = null; }
});

test("A4: Reichen die Termine nicht, steht in der Vorschau „Ende verlängern“ zum Ankreuzen; damit rechnet sie neu, der Fokus bleibt, und gespeichert wird beides zusammen", async () => {
  const k = await make(c, gym("8A", "Mo 08:00, Di 08:00")), u = eight(k, { end: "2027-01-26" });
  await open();
  when("ab einem Datum", "2027-01-18"); what(k, "Mo 08:00–08:40", "entfällt");
  await show();
  const box = () => field($(".tp-unit", page()), /^Ende der Einheit/);
  assert.deepEqual([nameOf(box()), box().checked], ["Ende der Einheit (Di, 26.01.2027) auf Di, 09.02.2027 verlängern – dann hat jede Stunde einen Termin", false]);
  assert.equal(unitsOf()[0].more[0], "2 Stunden sind ohne Termin: Stunde 7 „Stunde 7“, Stunde 8 „Stunde 8“.");
  click(page(), nameOf(box())); await idle();
  assert.deepEqual([box().checked, focused(), sent("POST", "/timetable/preview").at(-1).body.extend, buttons()], [true, nameOf(box()), [u], ["an", "an"]]);
  assert.deepEqual(unitsOf()[0].rows.at(-1), "Stunde 8 „Stunde 8“ | Di, 26.01.2027, 08:00 Uhr | Di, 09.02.2027, 08:00 Uhr");
  await press(SHIFT);
  assert.deepEqual([sent("POST", "/timetable")[0].body.extend, stored(c, u).end, plan(c, u).split(", ").slice(4)], [[u], "2027-02-09", ["01-19 08:00", "01-26 08:00", "02-02 08:00", "02-09 08:00"]]);
});

test("Nach dem Speichern sagt ein Satz, was sich getan hat: neue und verlorene Termine, andere Längen, noch nicht Verteiltes", () => {
  const u = (x) => ({ moved: 0, lost: 0, sized: 0, pending: false, ...x }), say = (shift, ...units) => PP.savedText({ units: units.map(u) }, shift);
  assert.equal(say(true), "An den Terminen der Sitzungen hat sich nichts geändert.");
  assert.equal(say(true, {}, { moved: 1 }), "1 Stunde hat in 1 Einheit einen neuen Termin.");
  assert.equal(say(true, { moved: 2, lost: 1 }, { moved: 1, sized: 3 }), "3 Stunden haben in 2 Einheiten einen neuen Termin. 1 Stunde hat keinen Termin mehr. 3 Stunden haben eine andere Länge.");
  assert.equal(say(false, { pending: true }, { pending: true }, { lost: 2 }), "Die Sitzungen von 2 Einheiten sind noch nicht auf die neuen Termine verteilt. 2 Stunden haben keinen Termin mehr.");
});

/* ---------- Karte „Stundenplan“ in den Einstellungen ---------- */
test("A1, A6: Die Karte zeigt je Schule die Termine von heute; gibt es A- und B-Wochen, sagt sie, was diese Woche ist, und „Ab einer Woche tauschen“ geht über Vorschau und beide Knöpfe", async () => {
  let card = SP.timetableCard().el; await idle();
  assert.match(text(card), /Noch keine Klassen – mit „Stundenplan ändern“ tragen Sie die ersten ein\./);
  assert.deepEqual($$("a", card).map((a) => [text(a), a.getAttribute("href")]), [["Stundenplan ändern", "#/lk/stundenplan"]]);
  const k = await make(c, gym("8A", "Mo 08:00 A, Di 08:00", { schoolWeek: { monday: "2027-01-04", week: "A" } })), u = unit(c, k, { ...CAL, dates: ["2027-01-12 08:00", "2027-01-18 08:00", "2027-01-19 08:00"] });
  await make(c, gym("9B", "")); await make(c, gs("Do 09:50 45")); await make(c, gym("9A", "Fr 08:00", { schoolYear: "2027/28" })); await make(c, gym("9C", "", { schoolYear: "2027/28" }));
  card = SP.timetableCard().el; $("#app").replaceChildren(card); await idle();
  assert.deepEqual($$(".tp-school", card).map((s) => [text($("h3", s)), $$(".tp-line", s).map(text), named(s, "Ab einer Woche tauschen").length, $$("p", s).map(text)]), [
    ["Gymnasium", ["8A (Politik und Wirtschaft)Mo 08:00–08:40 (nur A-Woche), Di 08:00–08:40", "9A (Politik und Wirtschaft)Schuljahr 2027/28Fr 08:00–08:40"], 1, ["Diese Woche ist eine A-Woche.", "Noch ohne Termine: 9B (Politik und Wirtschaft)"]],
    ["Grundschule", ["Religion · Jahrgang 2 (Klassen 2a, 2b)Do 09:50–10:35"], 0, []],
  ]);
  const first = pause(/\/timetable\/preview$/);
  click(card, "Ab einer Woche tauschen"); await D.sleep(5);
  const root = dialog().parentNode, week = field(root, "Tauschen ab der Woche ab Montag,");
  assert.deepEqual([note(root), text($(".tp-only", root))], ["Rechne die Vorschau …", ""], "vor der Vorschau sagt der Satz über den Knöpfen noch nichts");
  await first();
  assert.deepEqual([options(week).slice(0, 2), options(week).at(-1)], [["04.01.2027 (KW 1, bisher A-Woche)", "11.01.2027 (KW 2, bisher B-Woche)"], "31.07.2028 (KW 31, bisher A-Woche)"]);
  put(week, "11.01.2027 (KW 2, bisher B-Woche)"); await idle();
  assert.match(text($(".tp-preview", root)), /^Die Woche ab Montag, 11\.01\.2027, wird eine A-Woche\. Danach wechseln sich A- und B-Wochen wieder ab, auch über Ferien hinweg\. Das gilt für alle Klassen und Kurse am Gymnasium\./);
  assert.deepEqual([unitsOf(root).map((x) => x.rows.length), buttons(root)], [[2], ["an", "an"]]);
  assert.equal(text($(".tp-only", root)), "„Nur speichern“: Der Tausch gilt, die Sitzungen bleiben auf ihren alten Terminen. Verteilen können Sie sie später in der Einheit.");
  await press(SHIFT, root);
  assert.deepEqual([dialog(), sent("PUT", "/school-weeks").map((x) => [x.body.school, x.body.monday, x.body.week, x.body.shift])], [null, [["gym", "2027-01-11", "A", true]]]);
  assert.equal(text($(".tp-status", card)), "Gespeichert: A- und B-Wochen sind ab Montag, 11.01.2027, getauscht. 2 Stunden haben in 1 Einheit einen neuen Termin.");
  assert.deepEqual([plan(c, u), text($(".tp-weekline p", card)), $$(".ph-item", card).length], ["01-11 08:00, 01-12 08:00, 01-19 08:00", "Diese Woche ist eine A-Woche.", 1], "die Karte hat neu geladen");
});
test("A1: Beginnt der Plan einer Klasse des nächsten Schuljahres erst nach dem 1. August, steht das so in der Karte – nicht „nicht mehr im Stundenplan“", async () => {
  const n = await make(c, gym("9A", "Fr 08:00", { schoolYear: "2027/28" })), bare = await make(c, gym("9C", "", { schoolYear: "2027/28" }));
  await saveNow(c, changeOf("2027-08-09", [[bare, W.P(">Mo 08:00")]], { fresh: [gym("10B", "Di 08:00")] }));
  await saveNow(c, changeOf("2028-02-01", [[n, "out"]]));
  const card = SP.timetableCard().el; await idle();
  assert.deepEqual($$(".tp-line", card).map(text), ["9A (Politik und Wirtschaft)Schuljahr 2027/28Fr 08:00–08:40ab Di, 01.02.2028: nicht mehr im Stundenplan",
    "9C (Politik und Wirtschaft)Schuljahr 2027/28noch keine Termineab Mo, 09.08.2027: Mo 08:00–08:40", "10B (Politik und Wirtschaft)Schuljahr 2027/28noch keine Termineab Mo, 09.08.2027: Di 08:00–08:40"]);
});
test("A1, A5: Speichert die Lehrkraft unterrichtsfreie Tage auf derselben Seite, zeigt die Karte „Stundenplan“ den neuen Hinweis sofort; nach dem Löschen liest sie ebenso neu", async () => {
  const { freeDaysCard } = await import("../../public/freedays.js"), k = await make(c, gym("8A", "Mo 08:00, Di 08:00")), u = eight(k);
  const plans = SP.timetableCard(), free = freeDaysCard(() => plans.load()), read = () => calls.filter((x) => x.path === "/api/teacher/schedule").length;
  $("#app").replaceChildren(free, plans.el); await idle();
  assert.deepEqual([$$(".ph-item", plans.el).length, read()], [0, 1]);
  put(field(free, "Bezeichnung"), "Pädagogischer Tag"); put(field(free, "Von"), "2027-01-18"); click(free, "Gymnasium");
  click(free, "Eintragen"); await idle();
  click(dialog().parentNode, "Speichern und verschieben (empfohlen)"); await idle();
  assert.deepEqual([$$(".ph-item", plans.el).map((x) => [x.dataset.unit, text($(".ph-who", x))]), read()], [[[u, "8A · PoWi: „Demokratie“"]], 2]);
  click(free, "„Pädagogischer Tag“ löschen"); await idle();
  click(dialog().parentNode, "Löschen"); await idle();
  assert.equal(read(), 3);
});
test("Liest die Karte zweimal kurz hintereinander, zählt die jüngste Antwort, auch wenn die ältere später kommt", async () => {
  const k = await make(c, gym("8A", "Mo 08:00")), tapi = globalThis.__tapi;
  let free = null;
  globalThis.__tapi = async (method, path, o) => { const r = await tapi(method, path, o); if (path.endsWith("/courses") && !free) await new Promise((x) => { free = x; }); return r; };
  try {
    const plans = SP.timetableCard();
    $("#app").replaceChildren(plans.el); await idle();
    assert.equal(text($(".tp-lines", plans.el)), null, "die erste Antwort steht noch aus");
    await saveNow(c, changeOf(null, [[k, W.P("Mo 08:00>Fr 08:00")]]));
    plans.load(); await idle();
    const now = ["8A (Politik und Wirtschaft)Fr 08:00–08:40"];
    assert.deepEqual($$(".tp-line", plans.el).map(text), now);
    free(); await idle();
    assert.deepEqual($$(".tp-line", plans.el).map(text), now);
  } finally { globalThis.__tapi = tapi; }
});
test("Fenster geschlossen und weitergegangen, während noch gespeichert wird: Eine Meldung sagt das Ergebnis, und keine Seite holt die Lehrkraft zurück", async () => {
  const k = await make(c, gym("8A", "Mo 08:00 A, Di 08:00", { schoolWeek: { monday: "2027-01-04", week: "A" } })), card = SP.timetableCard().el;
  $("#app").replaceChildren(card); await idle();
  await press("Ab einer Woche tauschen", card);
  let free = pause(/^PUT .*\/school-weeks$/);
  click(dialog().parentNode, SHIFT); await D.sleep(5);
  click(dialog().parentNode, "Schließen"); elsewhere(); await free();
  assert.deepEqual([dialog(), toastText()], [null, "Gespeichert: A- und B-Wochen sind ab Montag, 04.01.2027, getauscht. An den Terminen der Sitzungen hat sich nichts geändert."]);
  // ebenso „Sitzungen jetzt verschieben“ in der Einheit
  const u = eight(k, { weekdays: "Di 08:00" });
  await saveNow(c, changeOf("2027-01-13", [[k, W.P("Mo 08:00 A, Di 08:00>Do 08:00")]]), false);
  const main = document.createElement("main"), seen = [], box = reviseBox((await ok(c, "GET", "/units/" + u)).unit, { onChange: (x) => { seen.push(x.version); } });
  main.append(box); $("#app").replaceChildren(main);
  await press("Sitzungen jetzt verschieben", box);
  free = pause(/^POST .*\/timetable$/);
  click(dialog(), "Sitzungen verschieben"); await D.sleep(5);
  click(dialog(), "Schließen"); elsewhere(); await free();
  assert.deepEqual([seen, dialog(), toastText(), stored(c, u).revise.items.some((x) => x.pending)], [[], null, "Gespeichert: 3 Stunden haben einen neuen Termin. 1 Stunde hat keinen Termin mehr.", false]);
});
const OLD = "Diese Seite zeigt noch den alten Stand der Einheit. Speichern lässt sie sich erst nach dem Neuladen, und dabei gehen Ihre Änderungen verloren. Bitte kopieren Sie vorher, was Sie behalten möchten.";
test("Fenster geschlossen und in der Einheit weitergearbeitet, während noch verschoben wird: Offene Rahmendaten bleiben stehen, auch der Fokus, und lassen sich danach speichern. Ginge etwas verloren, bleibt die Seite, wie sie ist, und eine Meldung sagt, was zu tun ist; ohne Eingaben lädt sie neu", async () => {
  const FRAME = ["Thema der Einheit", "Demokratie heute"], cases = { Rahmendaten: { type: FRAME, then: "übernommen" }, "Rahmendaten, Antwort verloren": { type: FRAME, unlucky: true, then: "übernommen" }, "Rahmendaten, der Fokus liegt gerade nirgends": { type: FRAME, press: "+ Ferien/Ausfall", then: "übernommen" },
    "Rahmendaten, die Karte ist nicht zu sehen": { type: FRAME, press: "+ Ferien/Ausfall", far: true, then: "übernommen" }, "Rahmendaten, und das Ende ändert sich mit": { type: FRAME, longer: true, then: "Meldung" },
    Tabelle: { type: ["Stundenfrage 1", "Wer bestimmt?"], then: "Meldung" }, "nichts getippt": { then: "neu" }, "Antwort verloren, nichts getippt": { unlucky: true, then: "neu" } };
  for (const [name, { type, press: tap, far, unlucky, longer, then }] of Object.entries(cases)) {
    c = await ctx(); $("#toasts").replaceChildren();
    const k = await make(c, gym("8A", "Mo 08:00, Di 08:00")), u = eight(k, longer ? { end: "2027-01-26" } : {}), still = () => $$("#toasts > *").map(text).includes(OLD);
    await saveNow(c, changeOf("2027-01-13", [[k, W.P(longer ? "Mo 08:00>, Di 08:00" : "Mo 08:00>Do 08:00, Di 08:00")]]), false);
    await UN.unitPage(u); await idle();
    const main = page(), theme = field(main, FRAME[0]), loads = () => sent("GET", "/units/" + u).length;
    await press("Sitzungen jetzt verschieben", main);
    if (longer) { click(dialog(), /^Ende der Einheit/); await idle(); }
    const free = pause(SAVE), before = loads();
    if (unlucky) lose = SAVE;
    click(dialog(), "Sitzungen verschieben"); await D.sleep(5);
    click(dialog(), "Schließen");
    if (type) put(field(main, type[0]), type[1]);
    if (tap) { click(main, tap); assert.equal(focused(), "", "der Knopf hat sich neu gezeichnet"); }
    // Feld und Karte standen 300 px unter dem oberen Rand, nach dem Neuzeichnen 1 200: Die Seite rückt nach, wenn eines davon zu sehen war (far: 5 000 px)
    const h1 = $("h1", main), rolled = [], card = theme.closest(".card"), at = () => ({ top: $("h1", main) !== h1 ? 1200 : far ? 5000 : 300, bottom: 9000 });
    theme.getBoundingClientRect = at; card.getBoundingClientRect = at; window.scrollBy = (x, y) => { rolled.push([x, y]); };
    try { await free(); } finally { delete window.scrollBy; delete theme.getBoundingClientRect; delete card.getBoundingClientRect; }
    assert.deepEqual(rolled, then === "übernommen" && !far ? [[0, 900]] : [], name + ": die Seite bleibt, wo sie war");
    assert.equal(stored(c, u).revise.items.some((x) => x.pending), false, name + ": verschoben ist es");
    assert.deepEqual([theme.isConnected, still(), loads() - before, named(page(), "Sitzungen jetzt verschieben").length], { übernommen: [true, false, 1, 0], Meldung: [true, true, 1, 1], neu: [false, false, 2, 0] }[then], name);
    if (type) assert.deepEqual([page() === main, field(main, type[0]).value, focused()], [true, type[1], tap ? "" : type[0]], name + ": das Getippte steht noch da, und der Fokus ist darin – oder, wo er war");
    if (then !== "übernommen") continue;
    const dates = plan(c, u);
    await press("Speichern und Termine berechnen", main);
    assert.deepEqual([dialog(), (await ok(c, "GET", "/units/" + u)).unit.title, plan(c, u)], [null, FRAME[1], dates], name + ": gespeichert, ohne Rückfrage");
  }
  // auf der Seite einer Sitzung lässt sich das Getippte auch danach noch speichern: Dort sagt die Meldung das
  c = await ctx(); $("#toasts").replaceChildren();
  const k = await make(c, gs("Mo 08:00, Di 08:00")), u = eight(k), main = document.createElement("main"), seen = [];
  await saveNow(c, changeOf("2027-01-13", [[k, W.P("Mo 08:00>Do 08:00, Di 08:00")]]), false);
  let typed = "";
  const box = reviseBox((await ok(c, "GET", "/units/" + u)).unit, { unsaved: () => typed, onChange: (x) => { seen.push(x.version); } });
  main.append(box); $("#app").replaceChildren(main);
  await press("Sitzungen jetzt verschieben", box);
  const free = pause(SAVE);
  click(dialog(), "Sitzungen verschieben"); await D.sleep(5);
  click(dialog(), "Schließen"); typed = "der Zusammenfassung für die Lehrkraft"; await free();
  assert.deepEqual([seen, toastText()], [[], "Hier stehen noch die Termine von vorher. Bitte speichern Sie Ihre Änderungen an der Zusammenfassung für die Lehrkraft und laden Sie die Seite dann neu."]);
});
test("Ändert „Sitzungen jetzt verschieben“ an den Zeilen der Einheit nichts, ginge durch das Übernehmen nichts verloren: Eingaben bleiben samt Fokus und Schreibmarke, und der Hinweis ist weiter", async () => {
  for (const [name, value, look, count] of [["Thema der Einheit", "Demokratie heute"], ["Stundenfrage 1", "Wer bestimmt?"], ["Stundenfrage 1", "Wer bestimmt?", "Beginn des Termins 1 (Uhrzeit)", 2], ["Stundenfrage 1", "Wer bestimmt?", "Ende", 1]]) {
    c = await ctx(); $("#toasts").replaceChildren();
    const k = await make(c, gym("8A", "Mo 08:00, Di 08:00")), u = eight(k), frame = name === "Thema der Einheit", rolled = [], carets = [];
    await saveNow(c, changeOf("2027-01-13", [[k, W.P("Mo 08:00>Do 08:00, Di 08:00")]]), false);
    // die Lehrkraft hat beide Stunden schon von Hand auf den Donnerstag gelegt
    const x = (await ok(c, "GET", "/units/" + u)).unit, days = { "2027-01-18": "2027-01-14", "2027-01-25": "2027-01-21" };
    await ok(c, "PATCH", "/units/" + u, { rows: x.rows.map((r) => ({ ...r, date: days[r.date] || r.date })).sort((a, b) => a.date.localeCompare(b.date)), baseVersion: x.version });
    await UN.unitPage(u); await idle();
    const main = page(), el = field(main, name), type = Object.getPrototypeOf(el), real = type.setSelectionRange;
    await press("Sitzungen jetzt verschieben", main);
    const free = pause(SAVE);
    click(dialog(), "Sitzungen verschieben"); await D.sleep(5);
    click(dialog(), "Schließen"); put(el, value);
    // danach ein Feld der Rahmendaten: Die Karte ist ohne Eingaben und neu gezeichnet. Hat jeder der beiden Stundenpläne ein solches, landet der Fokus nicht im falschen von beiden
    if (look) { const found = named(main, look); assert.equal(found.length, count); found[count - 1].focus(); }
    // die Rahmendaten bleiben dasselbe Element, die Tabelle ist neu gezeichnet (ihr neues Feld steht hier am oberen Rand)
    el.getBoundingClientRect = () => ({ top: 300, bottom: 400 }); Object.assign(el, { selectionStart: 4, selectionEnd: 6 });
    window.scrollBy = (...x) => { rolled.push(x); }; type.setSelectionRange = function (...x) { carets.push([nameOf(this), ...x]); };
    try { await free(); } finally { delete window.scrollBy; type.setSelectionRange = real; }
    assert.deepEqual([page() === main, el.isConnected, field(main, name).value, focused(), named(main, "Sitzungen jetzt verschieben").length, $$("#toasts > *").map(text).filter((t) => t === OLD)], [true, frame, value, count === 2 ? "" : look || name, 0, []], name + " " + look);
    assert.deepEqual([rolled, carets], frame || count === 2 ? [[], []] : look ? [[], [[look, 10, 10]]] : [[[0, -300]], [[name, 4, 6]]], name + " " + look);
  }
});
test("„Erledigt“, während etwas ungespeichert ist: Es bleibt stehen, und der Hinweis ist weg. Hat ein anderes Gerät inzwischen genau das geändert, sagt es eine Meldung, und das Speichern fragt nach, statt es zu überschreiben", async () => {
  const FRAME = { type: ["Thema der Einheit", "Demokratie heute"], save: "Speichern und Termine berechnen", mine: (u) => u.title }, TABLE = { type: ["Stundenfrage 1", "Wer bestimmt?"], save: "Änderungen speichern", mine: (u) => u.rows[0].stundenfrage };
  const notes = (x) => ({ params: { ...x.params, notes: "iPads reservieren" } }), goal = (x) => ({ plan: { ...x.plan, lernaufgabe: "Eine Rede halten" } }), off = async () => { await ok(c, "POST", "/free-days", { label: "Pädagogischer Tag", from: "2027-01-20", scope: "gym" }); }, weeks = async () => { await W.swap(c, "gym", "2027-02-01", "B"); }, theirs = (u) => [u.params.notes || "", (u.plan || {}).lernaufgabe || ""];
  const cases = { "Rahmendaten offen, sonst nichts": [FRAME], "Tabelle offen, sonst nichts": [TABLE], "Rahmendaten offen, das Schema ist neu": [FRAME, goal], "Tabelle offen, die Rahmendaten sind neu": [TABLE, notes],
    // niemand hat die Rahmendaten geändert: Der freie Tag steht dort nur zur Ansicht und trifft keine Stunde, der Tausch der A- und B-Wochen gilt erst nach der Einheit; ein hier getippter Titel gilt (wie seit 3.H2)
    "Rahmendaten offen, nebenbei ein unterrichtsfreier Tag": [FRAME, off], "Tabelle offen, nebenbei ein unterrichtsfreier Tag": [TABLE, off], "Rahmendaten offen, nebenbei A- und B-Wochen getauscht": [FRAME, weeks],
    "Rahmendaten offen mit eigenem Titel, woanders ein anderer": [FRAME, () => ({ title: "Wählen gehen" })],
    "Rahmendaten offen und woanders geändert": [FRAME, notes, true], "Tabelle offen und das Schema woanders geändert": [TABLE, goal, true],
    "Tabelle offen und woanders geändert": [TABLE, (x) => ({ rows: x.rows.map((r, i) => ({ ...r, stundenfrage: i ? r.stundenfrage : "Wer wählt?" })) }), true] };
  for (const [name, [{ type, save, mine }, other, asks]] of Object.entries(cases)) {
    c = await ctx(); $("#toasts").replaceChildren();
    const w = other === weeks ? " A" : "", k = await make(c, gym("8A", "Mo 08:00" + w + ", Di 08:00", w ? { schoolWeek: { monday: "2027-01-04", week: "A" } } : {})), u = eight(k), now = async () => (await ok(c, "GET", "/units/" + u)).unit;
    await saveNow(c, changeOf("2027-01-13", [[k, W.P("Mo 08:00" + w + ">Do 08:00" + w + ", Di 08:00")]]));
    await UN.unitPage(u); await idle();
    const main = page(), was = JSON.stringify((await now()).params.abWeeks);
    put(field(main, type[0]), type[1]);
    if (other) { const x = await now(), body = await other(x); if (body) await ok(c, "PATCH", "/units/" + u, { ...body, baseVersion: x.version }); }
    const set = theirs(await now()), before = mine(await now());
    assert.equal(JSON.stringify((await now()).params.abWeeks) !== was, other === weeks, name + ": A- und B-Wochen");
    await press("Erledigt – Hinweis entfernen", main);
    assert.deepEqual([page() === main, field(main, type[0]).value, $$(".revisebox", main).length, (await now()).revise.open, $$("#toasts > *").map(text)], [true, type[1], 0, false, ["Hinweis entfernt.", ...(asks ? [OLD] : [])]], name);
    assert.equal(text($(".fd-unit", main)).includes("Pädagogischer Tag: Mi, 20.01.2027"), other === off, name + ": steht in den Rahmendaten");
    // zurück auf der Seite (z. B. aus der Claude-App): Auch das nimmt die Eingaben nicht mit und den fremden Stand nicht still an
    D.fire(document, "visibilitychange"); await idle();
    await press(save, main);
    const x = await now();
    assert.deepEqual([!!dialog() && text(dialog()).includes("Einheit wurde geändert"), mine(x), theirs(x)], asks ? [true, before, set] : [false, type[1], set], name + (asks ? ": fragt nach" : ": gespeichert"));
    if (dialog()) click(dialog(), "Abbrechen");
  }
});
const sickDay = async (u, day) => {
  const id = W.rows(c, "SELECT id FROM lessons WHERE unit_id=? AND lesson_date=? AND cancelled=0", u, day)[0].id, dry = await ok(c, "POST", "/lessons/" + id + "/cancel", { dryRun: true });
  await ok(c, "POST", "/lessons/" + id + "/cancel", { version: dry.version, how: "shift" });
};
test("„Krankmeldung rückgängig machen“, während in der Einheit etwas ungespeichert ist: Es bleibt stehen. Offene Rahmendaten zeigen den neuen Stand und lassen sich speichern; ist die Tabelle offen, sagt schon die Frage, was sich danach nicht mehr speichern lässt – auch Rahmendaten, die zugleich offen sind. Ohne Eingaben lädt die Seite neu", async () => {
  const ASK = "Krankmeldung rückgängig machen? Die Termine werden wie vorher; der Ausfall-Eintrag wird gelöscht.", LOSS = (what) => (what ? " Ihre ungespeicherten Änderungen an " + what + " lassen sich danach nicht mehr speichern." : ""), UNDONE = "Krankmeldung rückgängig gemacht – die Termine sind wie vorher.";
  const FRAME = ["Thema der Einheit", "Wasser ist Leben", "Speichern und Termine berechnen"], TABLE = ["Stundenfrage 1", "Woher kommt das Wasser?", "Änderungen speichern"];
  for (const [name, typed, lost] of [["Rahmendaten", [FRAME]], ["Tabelle", [TABLE], "Schema und Tabelle"], ["Tabelle und Rahmendaten", [TABLE, FRAME], "Rahmendaten, Schema und Tabelle"], ["nichts getippt", []]]) {
    c = await ctx(); $("#toasts").replaceChildren();
    const k = await make(c, gs("Mo 08:00, Di 08:00")), u = eight(k), before = plan(c, u);
    await sickDay(u, "2027-01-11");
    assert.notEqual(plan(c, u), before);
    await UN.unitPage(u); await idle();
    const main = page(), dates = () => named(page(), /^Datum/).map((x) => x.value).join(" "), late = dates();
    const card = () => { const t = text($(".unit-params", page())); return [/(\d) Sitzungen verfügbar/.exec(t)[1], t.includes("Ausgefallen: Mo, 11.01.2027, 08:00") && !t.includes("verschoben")]; };
    assert.deepEqual(card(), ["5", true]);
    for (const [el, value] of typed) put(field(main, el), value);
    await press("Krankmeldung rückgängig machen", main);
    assert.equal(text($("p", dialog())), ASK + LOSS(lost), name);
    await press("Rückgängig machen", dialog());
    assert.deepEqual([page() === main, dates() === late, $$(".revisebox", page()).length, $$("#toasts > *").map(text), plan(c, u), card()], [typed.length > 0, !!lost, 0, lost ? [UNDONE, OLD] : [UNDONE], before, lost ? ["5", true] : ["6", false]], name);
    for (const [el, value, save] of typed) {
      assert.equal(field(main, el).value, value, name);
      await press(save, main);
      const x = (await ok(c, "GET", "/units/" + u)).unit;
      assert.deepEqual([!!dialog() && text(dialog()).includes("Einheit wurde geändert"), x.title, x.rows[0].stundenfrage, plan(c, u)], lost ? [true, "Demokratie", "Stunde 1", before] : [false, value, "Stunde 1", before], name + ": " + save);
      if (dialog()) click(dialog(), "Abbrechen");
    }
  }
});
test("Zwei Krankmeldungen, die zweite wird bei offener Tabelle zurückgenommen: Der Kasten bleibt wegen der ersten und nennt den Stand auf dem Server, nicht den alten der Seite", async () => {
  const k = await make(c, gs("Mo 08:00, Di 08:00")), u = eight(k), SHIFTED = " alle folgenden Stunden um je einen Termin verschoben.", END = " (Ende der Einheit: Fr, 29.01.2027).";
  await sickDay(u, "2027-01-11"); await sickDay(u, "2027-01-12");
  await UN.unitPage(u); await idle();
  const main = page(), box = () => $$("p", $(".revisebox", main)).map(text), typed = "Woher kommt das Wasser?";
  assert.deepEqual(box(), ["Ausgefallen: Mo, 11.01.2027 und Di, 12.01.2027. Unterricks hat jeweils die ausgefallene und" + SHIFTED, "Ohne Termin: „Stunde 7“, „Stunde 8“" + END]);
  put(field(main, "Stundenfrage 1"), typed);
  await press("Krankmeldung rückgängig machen", main); await press("Rückgängig machen", dialog());
  assert.deepEqual([page() === main, field(main, "Stundenfrage 1").value, box()], [true, typed, ["Ausgefallen: Mo, 11.01.2027. Unterricks hat diese und" + SHIFTED, "Ohne Termin: „Stunde 8“" + END]]);
});
/* Zwischenspeicher dieses Geräts (IndexedDB), so weit „Einheit aus Datei laden“ ihn braucht: data = Kennung der Einheit → {unitId, rows} */
const deviceStore = (data) => {
  const db = { close() {}, transaction: () => { let q = null; const t = { objectStore: () => ({ get: (k) => (q = { result: data.get(k) }), put: (x) => { data.set(x.unitId, x); }, delete: (k) => { data.delete(k); } }) }; setTimeout(() => { if (q) q.onsuccess(); t.oncomplete(); }, 0); return t; } };
  return { open: () => { const r = { result: db }; setTimeout(() => r.onsuccess(), 0); return r; } };
};
test("Sitzungen anlegen und gesicherte Inhalte übernehmen, während Rahmendaten oder Tabelle offen sind: Sie bleiben stehen. Hat ein anderes Gerät sie inzwischen geändert, sagt es eine Meldung, und das Speichern fragt nach, statt die andere Änderung zu überschreiben", async (t) => {
  const device = new Map(); globalThis.indexedDB = deviceStore(device); t.after(() => { globalThis.indexedDB = undefined; });
  const FRAME = { type: ["Thema der Einheit", "Demokratie heute"], save: "Speichern und Termine berechnen", mine: (x) => x.title, theirs: (x) => ({ params: { ...x.params, notes: "iPads reservieren" } }) };
  const TABLE = { type: ["Stundenfrage 1", "Wer bestimmt?"], save: "Änderungen speichern", mine: (x) => x.rows[0].stundenfrage, theirs: (x) => ({ rows: x.rows.map((r) => ({ ...r, stundenfrage: "Wer wählt?" })) }) };
  // (vor dem Anlegen speichert die Seite eine offene Tabelle selbst)
  for (const [fill, { type, save, mine, theirs }, other] of [[false, FRAME, false], [false, FRAME, true], [true, FRAME, false], [true, FRAME, true], [true, TABLE, false], [true, TABLE, true]]) {
    c = await ctx(); $("#toasts").replaceChildren();
    const k = await make(c, gym("8A", "Mo 08:00, Di 08:00")), u = unit(c, k, { title: "Demokratie", ...CAL, dates: ["2027-01-11 08:00", "2027-01-12 08:00"], lessons: fill, status: fill ? "geplant" : "entwurf" }), now = async () => (await ok(c, "GET", "/units/" + u)).unit;
    if (fill) device.set(u, { unitId: u, rows: { [(await now()).rows[0].uid]: { arrayBuffer: async () => { throw new Error("Die Datei ist beschädigt."); } } } });
    await UN.unitPage(u); await idle(); await D.sleep(20);
    const main = page(), el = field(main, type[0]), name = [fill, type[0], other].join(" ");
    put(el, type[1]);
    if (other) { const x = await now(); await ok(c, "PATCH", "/units/" + u, { ...theirs(x), baseVersion: x.version }); }
    const before = await now();
    await press(fill ? "Gesicherte Inhalte in 1 Sitzung übernehmen" : "Einheit festlegen und Sitzungen anlegen", main);
    if (fill) { await D.sleep(20); assert.ok(text(dialog()).includes("Die Datei ist beschädigt."), "der Bericht nennt, was nicht ging"); click(dialog(), "Fertig"); }
    assert.deepEqual([page() === main, el.isConnected, field(main, type[0]).value, named(main, "Sitzung öffnen").length, text($(".badge", main)), $$("#toasts > *").map(text)],
      [true, type === FRAME.type, type[1], 2, "festgelegt · Sitzungen angelegt", [...(fill ? [] : ["2 Sitzung(en) angelegt."]), ...(other ? [OLD] : [])]], name);
    await press(save, main);
    const x = await now();
    assert.deepEqual([!!dialog() && text(dialog()).includes("Einheit wurde geändert"), mine(x), x.params.notes || ""], [other, other ? mine(before) : type[1], before.params.notes || ""], name);
    if (dialog()) click(dialog(), "Abbrechen");
  }
});
test("Ändert ein anderes Gerät den Stundenplan der Klasse, während die Rahmendaten offen sind, kommen „aus den Kurseinstellungen“ Termine und Datum aus demselben Stand: dem, auf dem die Seite beim Klick ist", async () => {
  for (const back of [false, true]) {   // true: Die Seite war inzwischen im Hintergrund und hat den neuen Stand geholt
    c = await ctx(); calls = [];
    const k = await make(c, gym("8A", "Mo 08:00, Di 08:00")), u = eight(k, { weekdays: "Di 08:00" });
    await UN.unitPage(u); await idle();
    const main = page();
    put(field(main, "Thema der Einheit"), "Demokratie heute");
    await saveNow(c, changeOf("2027-01-13", [[k, W.P("Mo 08:00>Do 08:00, Di 08:00")]]), false);
    if (back) { const x = (await ok(c, "GET", "/units/" + u)).unit; await ok(c, "PATCH", "/units/" + u, { plan: { ...x.plan, lernaufgabe: "Eine Rede halten" }, baseVersion: x.version }); D.fire(document, "visibilitychange"); await idle(); }
    await press("Stundenplan aus den Kurseinstellungen übernehmen", main);
    await press("Speichern und Termine berechnen", main);
    const { params, timesFrom } = sent("PATCH", "/units/" + u)[0].body;
    assert.deepEqual([params.weekdays, timesFrom, dialog(), (await ok(c, "GET", "/units/" + u)).unit.title], [[T(back ? "Di 08:00" : "Mo 08:00"), T(back ? "Do 08:00" : "Di 08:00")], back ? "2027-01-13" : null, null, "Demokratie heute"], String(back));
  }
});
test("Tauscht ein anderes Gerät A- und B-Wochen, während die Rahmendaten offen sind, nennt auch der Satz dort die neue Woche – bei einem Stundenplan wie bei mehreren", async () => {
  const says = (week) => "Diese Woche (ab Montag, 04.01.2027) ist eine " + week + "-Woche. Das gilt für alle Klassen und Kurse am Gymnasium.";
  for (const many of [false, true]) {
    c = await ctx();
    const k = await make(c, gym("8A", "Mo 08:00 A, Di 08:00", { schoolWeek: { monday: "2027-01-04", week: "A" } })), u = eight(k);
    if (many) await saveNow(c, changeOf("2027-01-13", [[k, W.P("Mo 08:00 A>Do 08:00 A, Di 08:00")]]));
    await UN.unitPage(u); await idle();
    const main = page(), said = () => $$(".unit-params .tt-ask", main).map(text).filter(Boolean);
    assert.deepEqual([said(), $$(".unit-state", main).length], [[says("A")], many ? 2 : 0]);
    put(field(main, "Thema der Einheit"), "Demokratie heute");
    await W.swap(c, "gym", "2027-01-04", "B");
    D.fire(document, "visibilitychange"); await idle();
    assert.deepEqual([page() === main, field(main, "Thema der Einheit").value, said()], [true, "Demokratie heute", [says("B")]], String(many));
    await press("Speichern und Termine berechnen", main);
    assert.deepEqual([dialog(), (await ok(c, "GET", "/units/" + u)).unit.title, said()], [null, "Demokratie heute", [says("B")]], "auch die danach neu gezeichnete Karte");
    if (many) continue;
    // ohne Termine in A- oder B-Wochen nennt der Server sie nicht mehr mit; schaltet die Lehrkraft sie wieder ein, gilt weiter die neue Angabe
    await press("Es gibt A- und B-Wochen", main); await press("Ausschalten", dialog()); await press("Speichern und Termine berechnen", main);
    assert.deepEqual([said(), (await ok(c, "GET", "/units/" + u)).unit.params.abWeeks], [[], undefined]);
    await press("Es gibt A- und B-Wochen", main);
    assert.deepEqual(said(), [says("B")]);
  }
});
test("Geht im Fenster die Antwort verloren, geht dort nur noch derselbe Knopf, und er meldet das Ergebnis des ersten Versuchs. Schließt die Lehrkraft das Fenster vorher, liest die Seite dahinter, was gilt", async () => {
  const world = async () => { c = await ctx(); const k = await make(c, gym("8A", "Mo 08:00 A, Di 08:00", { schoolWeek: { monday: "2027-01-04", week: "A" } })); return { k, u: eight(k, { weekdays: "Di 08:00" }) }; };
  const WEEKS = "Gespeichert: A- und B-Wochen sind ab Montag, 04.01.2027, getauscht. An den Terminen der Sitzungen hat sich nichts geändert.", PUT = /^PUT .*\/school-weeks$/;
  for (const how of ["noch einmal", "geschlossen", "vorher geschlossen"]) {
    await world();
    const card = SP.timetableCard().el, state = () => [dialog(), text($(".tp-status", card)), text($(".tp-weekline p", card))];
    $("#app").replaceChildren(card); $("#toasts").replaceChildren(); await idle();
    await press("Ab einer Woche tauschen", card);
    const root = dialog().parentNode, week = field(root, "Tauschen ab der Woche ab Montag,");
    lose = PUT;
    if (how === "vorher geschlossen") {
      const go = pause(PUT);
      click(root, SHIFT); await D.sleep(5); assert.equal(week.disabled, true); click(root, "Schließen"); await go();
      assert.equal(toastText(), "Stundenplan: Ob gespeichert wurde, ist nicht sicher. " + GONE + " Was gilt, zeigt die Karte „Stundenplan“ in den Einstellungen.");
    } else {
      await press(SHIFT, root);
      assert.deepEqual([alerts(root), buttons(root), week.disabled], [[LOST], ["aus", "an"], true]);
      const before = W.dump(c);
      await press(how === "geschlossen" ? "Abbrechen" : SHIFT, root);
      assert.ok(W.dump(c) === before, how);
    }
    assert.deepEqual(state(), [null, how === "noch einmal" ? WEEKS : "", "Diese Woche ist eine B-Woche."], how);
  }
  for (const how of ["noch einmal", "geschlossen"]) {
    const { k, u } = await world();
    await saveNow(c, changeOf("2027-01-13", [[k, W.P("Mo 08:00 A, Di 08:00>Do 08:00")]]), false);
    const main = document.createElement("main"), seen = [], box = reviseBox((await ok(c, "GET", "/units/" + u)).unit, { onChange: (x) => { seen.push(x.version); } });
    main.append(box); $("#app").replaceChildren(main); $("#toasts").replaceChildren();
    await press("Sitzungen jetzt verschieben", box);
    lose = SAVE;
    await press("Sitzungen verschieben", dialog());
    assert.deepEqual([alerts(dialog()), buttons(dialog()), seen], [[LOST], ["an"], []]);
    const before = W.dump(c);
    await press(how === "geschlossen" ? "Abbrechen" : "Sitzungen verschieben", dialog());
    assert.deepEqual([dialog(), seen, toastText(), W.dump(c) === before], [null, [stored(c, u).version], how === "geschlossen" ? null : "Gespeichert: 3 Stunden haben einen neuen Termin. 1 Stunde hat keinen Termin mehr.", true], how);
  }
});
test("A1: Lässt sich der Stundenplan nicht laden, sagt es die Karte; die Seite nennt einen Fehler statt leerer Schritte", async () => {
  const tapi = globalThis.__tapi;
  globalThis.__tapi = async () => { throw new ApiError("Der Server antwortet nicht.", 503, {}); };
  try {
    const card = SP.timetableCard().el; await idle();
    assert.deepEqual(alerts(card), ["Der Stundenplan ließ sich nicht laden: Der Server antwortet nicht."]);
    await open();
    assert.deepEqual([alerts(), $$(".tp-step", page()).length], [["Der Server antwortet nicht."], 0]);
  } finally { globalThis.__tapi = tapi; }
});

/* ---------- Was die Vorschau außerdem nennt (DM 6) ---------- */
test("DM 6: Die Vorschau nennt fehlende und eigene Termine, Stunden ohne Termin, andere Längen, Klausurtermin, Entwürfe, Selbstlern-Phasen und Sitzungen ohne Einheit mit klaren Sätzen", () => {
  const at = (date, time = "08:00", minutes = 45) => ({ date, time, minutes }), base = { courseId: "gy00000001", school: "gym", label: "8A", fach: "PoWi", version: 3, old: L("Mo 08:00"), next: L("Do 08:00"), own: [], part: false, touched: true, draft: false, moves: [], undated: [], lengths: [], exam: null, end: "2027-01-29", offer: null, extended: false };
  const p = { kind: "plan", from: "2027-01-07", today: "2027-01-07", weeks: null, classes: [], units: [
    { ...base, id: "u1", title: "Wahlen", part: true, own: L("Fr 08:00"), exam: "2027-01-25", undated: [{ n: 3, title: "Bundestag" }], lengths: [{ n: 2, title: "Parteien", from: 45, to: 90 }], offer: { end: "2027-02-05", rest: 2 },
      moves: [{ n: 2, title: "Parteien", from: at("2027-01-11"), to: at("2027-01-14", "09:50", 90) }, { n: 3, title: "Bundestag", from: at("2027-01-18"), to: null }] },
    { ...base, id: "u2", title: "", draft: true }, { ...base, id: "u3", title: "Medien" }, { ...base, id: "u4", title: "Teil", part: true, next: L("Mo 08:00"), touched: false }],
    selbstlern: [{ lessonId: "x", unitId: "u1", title: "Allein lernen", from: at("2027-01-11"), to: at("2027-01-14"), nextFrom: at("2027-01-12"), nextTo: null }, { lessonId: "y", unitId: "u1", title: "Rückblick", from: at("2027-01-19"), to: at("2027-01-19"), nextFrom: at("2027-01-25"), nextTo: at("2027-01-21") }],
    loose: [{ lessonId: "z", label: "8A", title: "Vertretung", date: "2027-01-13", time: null }] };
  const box = document.createElement("div");
  box.append(...PP.previewBody(p, () => {}));
  const [a, b, d] = unitsOf(box);
  assert.deepEqual([a.name, a.rows], ["8A · PoWi: „Wahlen“", ["Stunde 2 „Parteien“ | Mo, 11.01.2027, 08:00 Uhr (45 Minuten) | Do, 14.01.2027, 09:50 Uhr (90 Minuten)", "Stunde 3 „Bundestag“ | Mo, 18.01.2027, 08:00 Uhr | ohne Termin"]]);
  assert.deepEqual(a.more, ["Diese Einheit hat nur einen Teil der Termine ihrer Klasse: bisher Mo 08:00–08:40, neu Do 08:00–08:40.", "Eigene Termine der Einheit, die es in der Klasse nicht gibt, bleiben: Fr 08:00–08:40.", "1 Stunde ist ohne Termin: Stunde 3 „Bundestag“.",
    "Achtung: Stunde 2 dauert am neuen Termin 90 statt 45 Minuten.", "Der Klausurtermin am Mo, 25.01.2027 liegt dann nicht mehr auf einem Unterrichtstag. Unterricks ändert ihn nicht – bitte prüfen Sie ihn in den Rahmendaten der Einheit.",
    "Ende der Einheit (Fr, 29.01.2027) auf Fr, 05.02.2027 verlängern – dann bleiben noch 2 Stunden ohne Termin"]);
  assert.deepEqual([b.name, b.more, d.name, d.more], ["8A · PoWi: „Einheit ohne Titel“", ["Die Einheit hat noch keine Termine; sie bekommt nur den neuen Stundenplan."], "8A · PoWi: „Teil“", ["Diese Einheit hat nur einen Teil der Termine ihrer Klasse: bisher Mo 08:00–08:40. Daran ändert sich nichts."]]);
  const all = $$("p, li", box).map(text);
  assert.ok(all.includes("An den Stunden dieser Einheit ändert sich nichts: 8A · PoWi: „Medien“."));
  assert.deepEqual($$("li", box).map(text), ["„Allein lernen“: bisher Mo, 11.01.2027, 08:00 Uhr, neu Do, 14.01.2027, 08:00 Uhr; folgende Sitzung bisher Di, 12.01.2027, 08:00 Uhr, neu keine.",
    "„Rückblick“: bleibt am Di, 19.01.2027, 08:00 Uhr; folgende Sitzung bisher Mo, 25.01.2027, 08:00 Uhr, neu Do, 21.01.2027, 08:00 Uhr.", "8A: „Vertretung“, Mi, 13.01.2027"]);
  assert.equal(PP.previewSummary(p), "1 Stunde bekommt einen neuen Termin, 1 Stunde verliert ihren Termin, 1 Stunde hat eine andere Länge.");
  assert.deepEqual([PP.fromText("2027-01-07", "2027-01-07"), PP.fromText("2027-01-08", "2027-01-07")], ["ab heute, Do, 07.01.2027", "ab Fr, 08.01.2027"]);
});
