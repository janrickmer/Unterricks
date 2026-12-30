// ausfall.js – Fenster „Wie soll der Ausfall gespeichert werden?“ (Umbau 3.H4 Teil B, docs/umbau/DATENMODELL.md 7): dasselbe überall, wo die Lehrkraft einen Ausfall einträgt – „Diese Stunde
// fällt aus“ in der Grundschule (gssession.js), „Diese Sitzung fällt aus …“ am Gymnasium (session.js) und „Ferien und bekannte Ausfälle“ in den Rahmendaten einer Einheit (units.js). Drei
// Antworten mit ihren Folgen, nichts ist vorausgewählt; ohne Wahl lässt sich nichts speichern. Gerechnet hat der Server (answersOf in worker/ausfall.js). Titel nur per textContent.
import { h, clear, nn, modal, busy, toast } from "./ui.js";
import { tapi } from "./teacher.js";
import { fmtDay, berlinToday } from "./shared.js";
import { cancelDone } from "./planning.js";

const whenText = (p) => (p && p.date ? fmtDay(p.date) + (p.time ? ", " + p.time + " Uhr" : "") : "ohne Termin");
const shortWhen = (x) => (x && x.date ? fmtDay(x.date).slice(0, 10) + (x.time ? " " + x.time : "") : "ohne Termin");
/* Selbstlern-Phase, deren Termin oder deren folgende Sitzung sich ändert, mit altem und neuem Datum – auch in der Vorschau eines neuen Stundenplans (planpreview.js) */
export const selbstlernText = (s, today = berlinToday()) => "„" + (s.title || "Selbstlern-Phase") + "“: " + (whenText(s.from) === whenText(s.to) ? (s.from.date < today ? "war am " : "bleibt am ") + whenText(s.to) : "bisher " + whenText(s.from) + ", neu " + whenText(s.to)) +
  (JSON.stringify(s.nextFrom) === JSON.stringify(s.nextTo) ? "" : "; " + (s.own ? "nächste Sitzung mit Ihnen" : "folgende Sitzung") + " bisher " + (s.nextFrom ? whenText(s.nextFrom) : "keine") + ", neu " + (s.nextTo ? whenText(s.nextTo) : "keine")) + ".";

/* Antworten mit ihrer Folge; many = mehrere Sitzungen fallen zugleich aus (Rahmendaten) */
export const HOW = {
  shift: { label: "Verschieben", text: () => "Diese und alle folgenden Stunden rücken auf die nächsten freien Termine." },
  undated: { label: "Ohne Termin behalten", text: (many) => (many ? "Nur diese Stunden verlieren ihren Termin." : "Nur diese Stunde verliert ihren Termin.") + " Inhalt und Material bleiben in der Einheit." },
  trash: { label: "In den Papierkorb", text: (many) => (many ? "Diese Stunden mit ihrem Material kommen" : "Diese Stunde mit ihrem Material kommt") + " für 30 Tage in den Papierkorb. Die folgenden Stunden rücken eine Nummer auf und behalten ihre Termine." },
};
const table = (moves) => h("div", { class: "table-wrap" }, h("table", { class: "cancel-table" }, h("thead", null, h("tr", null, ["Stunde", "bisher", "neu"].map((t) => h("th", { scope: "col", text: t })))),
  h("tbody", null, moves.map((m) => h("tr", null, h("td", { text: "Stunde " + m.n + ": „" + (m.title || "") + "“" }), h("td", { text: shortWhen(m.from) }), h("td", { class: m.to ? null : "none", text: shortWhen(m.to) }))))));
const names = (list) => list.map((x) => "„" + (x.title || "Stunde ohne Titel") + "“").join(list.length === 2 ? " und " : ", ");
/* was unter einer Antwort steht: Tabelle, Stunden ohne Termin, andere Längen, Selbstlern-Phasen */
function details(how, view) {
  const a = view.answers[how], out = [], many = view.lessons.length > 1;
  if (how === "shift") {
    if (a.blocked) return [h("p", { class: "warnc", id: "af-why", text: a.blocked })];
    const und = a.undatedRows || [];
    if (a.moves.length) out.push(table(a.moves));
    if (und.length) out.push(h("p", { text: names(und) + (und.length === 1 ? " hat danach keinen Termin – sie bleibt ohne Datum in der Einheit, bis Sie (oder Claude) die Einheit überarbeiten."
      : " haben danach keinen Termin – sie bleiben ohne Datum in der Einheit, bis Sie (oder Claude) die Einheit überarbeiten.") }));
    out.push(...(a.lengthChanges || []).map((g) => h("p", { class: "warnc", text: "Achtung: Stunde " + g.n + " dauert am neuen Termin " + g.to + " statt " + g.from + " Minuten." })));
  }
  if (how === "trash") {
    const open = view.lessons.filter((l) => !l.lessonId);
    if (open.length) out.push(h("p", { text: names(open) + (open.length === 1 ? " hat noch keine Sitzung und bleibt" : " haben noch keine Sitzung und bleiben") + " ohne Termin in der Einheit." }));
    if (view.results) out.push(h("p", { class: "warnc", text: "Auch die Ergebnisse der Schüler:innen (Umfragen, Sammlungen, Argumentationswippen) kommen in den Papierkorb. Stellen Sie die Sitzung wieder her, sind sie wieder da." }));
    out.push(h("p", { class: "small", text: "Wiederherstellen können Sie " + (many ? "sie" : "die Sitzung") + " in den Einstellungen unter „Papierkorb“; sie " + (many ? "kommen" : "kommt") + " dann ohne Termin an " + (many ? "ihre alten Plätze" : "ihren alten Platz") + " zurück." }));
  }
  const self = a.selbstlern || [];
  if (self.length) out.push(h("p", { class: "small", text: "Bitte prüfen: An den Terminen von Selbstlern-Phasen und an der jeweils folgenden Sitzung hängen Stationen, Musterlösung und die Zeit der KI-Hilfen." }),
    h("ul", { class: "tp-list" }, self.map((s) => h("li", { text: selbstlernText(s) }))));
  return out;
}

let shown = false;   // nie zwei Fenster übereinander (Enter auf dem Knopf, bevor das Fenster den Fokus hat): das untere bliebe mit alter Version stehen
/* Fenster öffnen. title = Überschrift; lead(view), foot(view) = Sätze davor und danach; load() → Angaben des Servers {version, lessons, answers, results?}, oder first = schon da (Rahmendaten);
   save(how, view) → Antwort; done(how, Antwort) danach; stale(Fehler): Es hat sich etwas geändert, und neu laden kann das Fenster nicht selbst (ohne load) */
export function ausfallDialog({ title, lead = () => [], foot = () => [], load = null, first = null, save, done, stale = () => {} }) {
  if (shown) return;
  shown = true;
  const body = h("div", { class: "stack af" }), err = h("p", { class: "err", role: "alert" }), status = h("p", { class: "sr-only", role: "status" });
  let view = null, how = null, running = false, saveBtn = null, closed = false, runs = 0;
  const lock = () => { if (saveBtn && !saveBtn.hasAttribute("aria-busy")) saveBtn.disabled = !how || !view; };
  const option = (key) => {
    const many = view.lessons.length > 1, a = view.answers[key], off = key === "shift" && !!a.blocked, best = key === "shift" && !off && !(a.undatedRows || []).length;
    return h("div", { class: "af-opt", dataset: { how: key } }, h("label", { class: "checkrow fd-radio" }, h("input", { type: "radio", name: "af-how", value: key, disabled: off ? true : null, "aria-describedby": "af-t-" + key + (off ? " af-why" : ""), onchange: () => { how = key; clear(err); lock(); } }),
      h("span", { text: HOW[key].label + (best ? " (empfohlen)" : "") })), h("p", { id: "af-t-" + key, text: HOW[key].text(many) }), ...details(key, view));
  };
  const paint = () => {
    how = null;
    clear(body).append(...nn(lead(view), h("fieldset", { class: "af-ask" }, h("legend", { text: "Wie soll der Ausfall gespeichert werden?" }), Object.keys(HOW).map(option)), foot(view)), err);
    // die Zeile steht von Anfang an im Fenster, damit ein Vorlesegerät die Änderung ansagt; beim zweiten Mal mit anderem Text
    status.textContent = (runs++ ? "Die Vorschau ist neu berechnet. " : "Die Vorschau ist da. ") + "Bitte wählen Sie eine der drei Antworten. Gespeichert wird erst danach.";
    lock();
  };
  const fetchView = async () => {
    view = null; how = null; lock();
    try { view = await load(); paint(); } catch (e) { clear(body).append(err); status.textContent = ""; err.textContent = e.message; }
  };
  const store = async (e) => {
    if (!how || !view || running) return false;
    running = true; clear(err);
    const answer = how;
    let r = null, bad = null;
    for (const i of body.querySelectorAll("input")) i.dataset.off = i.disabled ? "1" : "";
    for (const i of body.querySelectorAll("input")) i.disabled = true;
    await busy(e.currentTarget, async () => { try { r = await save(answer, view); } catch (x) { bad = x; } }, "Speichere …");
    running = false;
    if (!bad) { done(answer, r); return true; }
    if (closed) { toast("Der Ausfall ist nicht gespeichert: " + (bad.data && bad.data.code === "unit_conflict" ? "Die Einheit wurde inzwischen geändert. Bitte wählen Sie den Ausfall noch einmal." : bad.message), "err", 9000); return true; }   // während des Speicherns geschlossen: Die Meldung im Fenster sähe niemand mehr
    for (const i of body.querySelectorAll("input")) i.disabled = i.dataset.off === "1";
    // Es hat sich etwas geändert (Version der Einheit; eine folgende Stunde hat begonnen): neu rechnen, neu fragen
    if (bad.status === 409 && ["unit_conflict", "already_held"].includes(bad.data && bad.data.code)) {
      if (!load && bad.data.code === "already_held") { view.answers.shift = { ...view.answers.shift, blocked: bad.message, moves: [], undatedRows: [], lengthChanges: [], selbstlern: [] }; paint(); err.textContent = bad.message; return false; }
      if (!load) { stale(bad); return true; }
      await fetchView();
      if (view) err.textContent = bad.message;
    } else err.textContent = bad.message;
    lock();
    return false;
  };
  const dlg = modal({ title, wide: true, body: (el) => el.append(body, status), onClose: () => { shown = false; closed = true; }, actions: [{ label: "Abbrechen" }, { label: "Speichern", class: "primary", onClick: store }] });
  saveBtn = dlg.el.parentNode.querySelector("footer .btn.primary");
  lock();
  if (first) { view = first; paint(); } else { body.append(h("p", { class: "muted", text: "Lade die Vorschau …" })); fetchView(); }
}

/* Vor dem Fenster ließ sich etwas auf der Seite nicht speichern: Danach baute sie sich neu auf, und es wäre weg */
export const NOT_SAVED = (list) => "Noch nicht gespeichert: " + list.join(", ") + ". Bitte sehen Sie dort nach der Meldung und wählen Sie den Ausfall danach noch einmal.";
/* Eine Sitzung fällt aus (beide Schulen): Vorschau und Speichern über dieselbe Route. unitId = ihre Einheit; done(how, Antwort) danach */
export function cancelLesson({ id, title, lead, foot, done }) {
  const url = "/api/teacher/lessons/" + id + "/cancel";
  ausfallDialog({ title, lead, foot, load: () => tapi("POST", url, { body: { dryRun: true } }), save: (how, view) => tapi("POST", url, { body: { version: view.version, how } }),
    done: (how, r) => { toast(cancelDone({ how, lost: r.lost }), "ok"); done(how, r); } });
}
