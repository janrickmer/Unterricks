// planpreview.js – Vorschau eines neuen Stundenplans und ihre Knöpfe (Umbau 3.H4, docs/umbau/DATENMODELL.md 6): je Klasse die alten und neuen Termine, je Einheit die Tabelle „Stunde · bisher ·
// neu“, darunter alles, was dabei noch wichtig ist. Gerechnet hat der Server (worker/timetable.js); gespeichert wird nur, was die Vorschau zeigt (check). Drei Stellen nutzen denselben Ablauf
// (previewPane): die Seite „Stundenplan ändern“ (stundenplan.js) und die Fenster „Sitzungen jetzt verschieben“ (Hinweis in der Einheit) und „Ab einer Woche tauschen“ (Einstellungen).
import { h, clear, nn, modal, busy, toast, stateLine, fmtDate, rand } from "./ui.js";
import { tapi } from "./teacher.js";
import { addDays, berlinToday, fmtDay, isoWeek, schoolYearOf } from "./shared.js";
import { selbstlernText } from "./ausfall.js";
import { timesShort, undatedText, weekLetter, schoolWeeks } from "./planning.js";

export const SAVE_SHIFT = "Speichern und Sitzungen verteilen", SAVE_ONLY = "Nur speichern – Sitzungen bleiben";
const count = (n, one, many) => n + " " + (n === 1 ? one : many);
const whenText = (p) => (p && p.date ? fmtDay(p.date) + (p.time ? ", " + p.time + " Uhr" : "") : "ohne Termin");
export const fromText = (from, today = berlinToday()) => (from === today ? "ab heute, " : "ab ") + fmtDay(from);
/* Termine einer Woche, jeder unteilbar */
const terms = (weekdays) => (weekdays.length ? weekdays.flatMap((w, i) => [h("span", { class: "nowrap", text: timesShort([w], true) + (i < weekdays.length - 1 ? "," : "") }), " "]) : "keine Termine");
const cell = (label, ...kids) => h("td", { "data-label": label }, kids);
const table = (heads, rows) => h("div", { class: "table-wrap" }, h("table", { class: "fd-table tp-table" }, h("thead", null, h("tr", null, heads.map((t) => h("th", { scope: "col", text: t })))), h("tbody", null, rows)));

/* Klasse aus dem Stundenplan genommen (DATENMODELL 7): Was soll mit ihren kommenden Sitzungen geschehen? Zwei Antworten, nichts ist vorausgewählt; answers = Map Kennung → Antwort, pick() nach jeder Wahl */
function askPart(k, answers, pick) {
  const id = "tp-how-" + k.id, one = k.ask === 1, OPTS = [["undated", "Ohne Termin behalten (empfohlen)", (one ? "Sie bleibt" : "Sie bleiben") + " mit Inhalt und Material in der Einheit. Kommt die Klasse zurück in den Stundenplan, verteilt Unterricks " + (one ? "sie" : "die Stunden") + " wieder."],
    ["trash", "In den Papierkorb", (one ? "Sie kommt" : "Sie kommen") + " mit dem Material für 30 Tage in den Papierkorb; die Stunden verschwinden aus der Einheit. Unten stehen sie bis dahin als „ohne Termin“."]];
  return h("fieldset", { class: "af-ask tp-ask", dataset: { course: k.id } }, h("legend", { text: k.label + ": Was soll mit " + (one ? "der kommenden Sitzung" : "den " + k.ask + " kommenden Sitzungen") + " geschehen?" }),
    OPTS.map(([value, label, text]) => h("div", { class: "af-opt" }, h("label", { class: "checkrow fd-radio" }, h("input", { type: "radio", name: id, value, checked: answers.get(k.id) === value ? true : null, "aria-describedby": id + "-" + value,
      onchange: () => { answers.set(k.id, value); pick(); } }), h("span", { text: label })), h("p", { id: id + "-" + value, text }))),
    h("p", { class: "small", text: "Ihre Antwort gilt bei beiden Knöpfen, auch bei „Nur speichern“." }));
}
function classPart(p, answers, pick) {
  const from = fromText(p.from, p.today);
  return [table(["Klasse oder Kurs", "bisher", from], p.classes.map((k) => h("tr", null, h("th", { scope: "row", text: k.label }),
    cell("bisher", k.fresh ? "neu angelegt" : terms(k.old)), cell(from, k.out ? h("strong", { text: "nicht mehr im Stundenplan" }) : terms(k.next))))), p.classes.filter((k) => k.ask).map((k) => askPart(k, answers, pick)),
    p.classes.flatMap((k) => [...(k.crossed && k.crossed.length ? [h("p", { class: "small", text: k.label + ": " + k.crossed.map((x) => timesShort([x.from], true) + " wird zu " + timesShort([x.to], true)).join(", ") + ". Einheiten, die nur einen Teil dieser Termine haben, wechseln mit." })] : []),
      ...k.replaced.map((s) => h("p", { class: "small", text: k.label + ": Die bisher geplante Änderung ab " + fmtDay(s.from) + " (" + (timesShort(s.weekdays, true) || "nicht mehr im Stundenplan") + ") fällt damit weg." }))])];
}
function weekPart({ school, monday, week, changed, replaced }) {
  const who = school === "gs" ? "alle Kurse der Grundschule" : "alle Klassen und Kurse am Gymnasium";
  return [h("p", { text: changed ? "Die Woche ab Montag, " + fmtDate(monday) + ", wird eine " + week + "-Woche. Danach wechseln sich A- und B-Wochen wieder ab, auch über Ferien hinweg. Das gilt für " + who + "." : "Die Woche ab Montag, " + fmtDate(monday) + ", ist schon eine " + week + "-Woche." }),
    replaced.map((x) => h("p", { class: "small", text: "Der bisher eingetragene Wechsel ab Montag, " + fmtDate(x.monday) + " (" + x.week + "-Woche), fällt damit weg." }))];
}
const unitName = (u) => u.label + " · " + u.fach + ": „" + (u.title || "Einheit ohne Titel") + "“";
const quiet = (u) => !u.moves.length && !u.undated.length && !(u.kept || []).length && !u.lengths.length && !u.own.length && !u.exam && !u.offer && !u.part && !u.draft;
const timed = (m) => !!m.to && (m.to.date !== m.from.date || m.to.time !== m.from.time);   // Tag oder Beginn neu (nicht nur die Länge)
function unitPart(u, extend, level) {
  const id = "tp-u-" + u.id, sized = (m, p) => whenText(p) + (m.to && m.from.minutes && m.to.minutes && m.from.minutes !== m.to.minutes ? " (" + p.minutes + " Minuten)" : ""), own = timesShort(u.own, true), now = timesShort(u.old, true) || "keine Termine", next = timesShort(u.next, true) || "keine Termine";
  return h("section", { class: "tp-unit", "aria-labelledby": id, dataset: { unit: u.id } }, h(level, { id, text: unitName(u) }), ...nn(
    u.part ? h("p", { class: "small", text: "Diese Einheit hat nur einen Teil der Termine ihrer Klasse: bisher " + now + (now === next ? ". Daran ändert sich nichts." : ", neu " + next + ".") }) : null,
    own ? h("p", { class: "small", text: "Eigene Termine der Einheit, die es in der Klasse nicht gibt, bleiben: " + own + "." }) : null,
    u.draft ? h("p", { class: "small", text: "Die Einheit hat noch keine Termine; sie bekommt nur den neuen Stundenplan." }) : null,
    u.moves.length ? table(["Stunde", "bisher", "neu"], u.moves.map((m) => h("tr", null, h("th", { scope: "row", text: "Stunde " + m.n + (m.title ? " „" + m.title + "“" : "") }),
      cell("bisher", sized(m, m.from)), cell("neu", m.to ? sized(m, m.to) : h("strong", { text: "ohne Termin" })))))
      : u.touched && !u.draft ? h("p", { class: "small", text: "An den Terminen der Stunden ändert sich nichts." }) : null,
    u.undated.length ? h("p", { class: "warnc", text: undatedText(u.undated) }) : null,
    u.kept && u.kept.length ? h("p", { class: "small", text: "Nach einem Ausfall " + (u.kept.length === 1 ? "bleibt" : "bleiben") + " ohne Termin: " + u.kept.map((r) => "Stunde " + r.n + " „" + (r.title || "Stunde ohne Titel") + "“").join(", ") + ". Einen Termin " + (u.kept.length === 1 ? "bekommt sie" : "bekommen sie") + " mit „Termine neu verteilen“ in der Einheit." }) : null,
    u.lengths.map((g) => h("p", { class: "warnc", text: "Achtung: Stunde " + g.n + " dauert am neuen Termin " + g.to + " statt " + g.from + " Minuten." })),
    u.exam ? h("p", { class: "warnc", text: "Der Klausurtermin am " + fmtDay(u.exam) + " liegt dann nicht mehr auf einem Unterrichtstag. Unterricks ändert ihn nicht – bitte prüfen Sie ihn in den Rahmendaten der Einheit." }) : null,
    u.offer ? h("label", { class: "chk tp-extend" }, h("input", { type: "checkbox", checked: u.extended ? true : null, onchange: (e) => extend(u.id, e.target.checked) }),
      "Ende der Einheit" + (u.end ? " (" + fmtDay(u.end) + ")" : "") + " auf " + fmtDay(u.offer.end) + " verlängern – " + (u.offer.rest ? "dann " + (u.offer.rest === 1 ? "bleibt noch 1 Stunde" : "bleiben noch " + u.offer.rest + " Stunden") + " ohne Termin" : "dann hat jede Stunde einen Termin")) : null));
}
/* Überblick über alles in einem Satz, auch für die Statuszeile */
export function previewSummary(p) {
  const sum = (of) => p.units.filter((u) => u.touched).reduce((n, u) => n + of(u).length, 0), moved = sum((u) => u.moves.filter(timed)), lost = sum((u) => u.moves.filter((m) => !m.to)), sized = sum((u) => u.lengths);
  return nn(moved ? count(moved, "Stunde bekommt", "Stunden bekommen") + " einen neuen Termin" : null, lost ? count(lost, "Stunde verliert", "Stunden verlieren") + " ihren Termin" : null,
    sized ? count(sized, "Stunde hat", "Stunden haben") + " eine andere Länge" : null).join(", ") + (moved || lost || sized ? "." : "An den Terminen der Sitzungen ändert sich nichts.");
}
/* Was „Nur speichern“ heißt, über den Knöpfen; den Satz zur herausgenommenen Klasse nur, wenn die Vorschau eine nennt */
const onlyText = (p) => "„Nur speichern“: " + (p.weeks ? "Der Tausch" : "Der neue Stundenplan") + " gilt, die Sitzungen bleiben auf ihren alten Terminen. Verteilen können Sie sie später in der Einheit." +
  (p.classes.some((k) => k.ask) ? " Bei einer Klasse, die nicht mehr im Stundenplan steht, gilt in jedem Fall Ihre Antwort oben." : "");
/* Vorschau (preview aus der Antwort des Servers) als Inhalt; extend(unitId, an) = „Ende verlängern“ an- oder abgewählt; answers und pick wie in askPart */
export function previewBody(p, extend, answers = new Map(), pick = () => {}) {
  const loud = p.units.filter((u) => !quiet(u)), still = p.units.filter((u) => quiet(u) && u.touched);
  return nn(p.weeks ? weekPart(p.weeks) : null, p.classes.length ? classPart(p, answers, pick) : null,
    loud.length ? [p.kind === "unit" ? null : h("h3", { text: "Einheiten" }), loud.map((u) => unitPart(u, extend, p.kind === "unit" ? "h3" : "h4"))] : null,
    still.length ? h("p", { class: "small", text: "An den Stunden dieser " + (still.length === 1 ? "Einheit" : "Einheiten") + " ändert sich nichts: " + still.map(unitName).join("; ") + "." }) : null,
    p.selbstlern.length ? [h("h3", { text: "Selbstlern-Phasen" }), h("p", { class: "small", text: "Bitte prüfen: An diesen Terminen und an der jeweils folgenden Sitzung hängen Stationen, Musterlösung und die Zeit der KI-Hilfen." }),
      h("ul", { class: "tp-list" }, p.selbstlern.map((s) => h("li", { text: selbstlernText(s, p.today) })))] : null,
    p.loose.length ? [h("h3", { text: "Sitzungen ohne Einheit" }), h("p", { class: "small", text: "Sie bleiben, wo sie sind. Bitte verschieben Sie sie bei Bedarf selbst." }),
      h("ul", { class: "tp-list" }, p.loose.map((l) => h("li", { text: l.label + ": „" + (l.title || "Sitzung ohne Titel") + "“, " + whenText(l) })))] : null);
}

const outdated = (e) => !!e && (e.code === "unit_conflict" || e.code === "exists");   // exists: eine neue Klasse gibt es inzwischen schon
/* Kein klares Nein des Servers (Verbindung weg, Antwort abgerissen): Vielleicht hat er trotzdem gespeichert. again: Ein früherer Versuch ist noch offen, und über den sagt eine Abmeldung nichts */
const unsure = (e, again) => !(e && e.status >= 400 && e.status < 500) || (again && [401, 403, 429].includes(e.status));
const said = (e) => { const s = String((e && e.message) || e).trim(); return /[.!?]$/.test(s) ? s : s + "."; };   // „Fehler 502“ kommt ohne Punkt, dahinter geht es weiter
const newKey = () => [...rand(8)].map((b) => b.toString(16).padStart(2, "0")).join("");
/* Kommt das Ergebnis erst, wenn die Lehrkraft schon woanders ist, liest dort die Karte „Stundenplan“ neu (stundenplan.js): Sonst zeigte sie den Plan von vorher */
let reader = () => {};
export const readAfterSave = (fn) => { reader = fn; };
/* Ablauf der Vorschau, überall derselbe: anzeigen, Ende verlängern (neu rechnen), speichern. Hat sich inzwischen etwas geändert (409), wird nichts gespeichert und neu gerechnet. Bleibt die
   Antwort aus, geht nur noch derselbe Knopf: Mit derselben Kennung (key) speichert der Server höchstens einmal und sagt beim zweiten Versuch, was beim ersten herauskam.
   load(extend, past) → Antwort der Vorschau {preview, check}; past() = inzwischen überholt, die Antwort zählt nicht mehr · save({check, shift, extend, key, how?}) → Antwort des Speicherns (how = Antworten zu herausgenommenen Klassen) ·
   saved(Antwort, shift): danach · refresh(Fehler): vor dem neuen Rechnen (z. B. die Klassen neu lesen) · blame(Text): Meldung, wenn die Vorschau weg ist und keine neue geht – ohne Angabe steht sie bei den Knöpfen · hold(Zustand): Eingaben sperren – „saving“
   (es wird gespeichert), „open“ (die Antwort blieb aus), null = frei · cancel: „Abbrechen“ · single: Beschriftung, wenn es nur einen Knopf zum Speichern gibt.
   → {box: Inhalt, foot: Knöpfe, show(): anzeigen, wirft bei einem Fehler, stale(Text): ungültig – beide Knöpfe zum Speichern sind aus, ready()} */
export function previewPane({ load, save, saved, refresh = async () => {}, blame = null, hold = () => {}, cancel, single = null }) {
  const body = h("div", { class: "tp-preview" }), note = h("p", { class: "tp-note", role: "status", tabindex: "-1" }), err = h("p", { class: "err", role: "alert" }), only = single ? null : h("p", { class: "small tp-only" }), need = single ? null : h("p", { class: "small tp-need", role: "status" }), extend = new Set(), answers = new Map();
  let state = null, seq = 0, loading = 0, key = null, open = null, missed = false;   // open: der Knopf, auf den keine Antwort kam; missed: Beim Speichern kam etwas dazwischen – das sagt die Statuszeile, bis eine neue Vorschau da ist
  const quitBtn = h("button", { class: "btn", type: "button", onclick: () => cancel() }, "Abbrechen"), keepBtn = single ? null : h("button", { class: "btn", type: "button", disabled: true, onclick: () => store(keepBtn, false) }, SAVE_ONLY);
  const shiftBtn = h("button", { class: "btn primary", type: "button", disabled: true, onclick: () => store(shiftBtn, true) }, single || SAVE_SHIFT + " (empfohlen)");
  // herausgenommene Klassen, zu deren Sitzungen noch keine Antwort da ist: Solange lässt sich nichts speichern
  const asked = () => (state ? state.preview.classes.filter((k) => k.ask) : []), unanswered = () => asked().filter((k) => !answers.has(k.id));
  const lock = () => {
    const wait = unanswered(), text = wait.length ? "Speichern geht erst, wenn Sie oben gewählt haben, was mit den kommenden Sitzungen geschehen soll: " + wait.map((k) => k.label).join(", ") + "." : "";
    if (need && need.textContent !== text) need.textContent = text;
    for (const b of [keepBtn, shiftBtn]) if (b && !b.hasAttribute("aria-busy")) b.disabled = !state || wait.length > 0 || (!!open && open !== b);
  };
  const holdAll = (x) => { for (const i of body.querySelectorAll("input")) i.disabled = !!x; hold(x); };
  const changed = "Inzwischen hat sich etwas geändert. Gespeichert wurde nichts", tell = (text, warn) => { note.classList.toggle("warnc", !!text && warn); note.textContent = text; };
  /* force: nach einem 409 beim Speichern zuerst neu lesen. → false: inzwischen überholt (eine neue Eingabe) */
  async function show(force = null) {
    const my = ++seq, past = () => my !== seq;
    state = null; lock(); clear(err);
    if (force) { missed = true; answers.clear(); }   // es hat sich etwas geändert: auch neu fragen
    let r, late = !!force;
    loading++;
    try {
      if (force) await refresh(force);
      if (past()) return false;   // die Prüfung der Eingaben (load) nähme sonst den Fokus mit
      try { r = await load([...extend], past); }
      catch (e) {
        if (late || past() || !outdated(e)) throw e;
        late = true; await refresh(e);
        if (past()) return false;
        r = await load([...extend], past);
      }
    } catch (e) { if (past()) return false; clear(body); tell(missed && !force ? changed + "." : "", missed); throw e; } finally { loading--; }   // force: Dann sagt es die Meldung (store)
    if (past()) return false;
    state = r;
    late ||= missed; missed = false;
    clear(body).append(...previewBody(r.preview, (id, on) => { if (on) extend.add(id); else extend.delete(id); again(); }, answers, lock));
    tell((late ? changed + " – bitte prüfen Sie die neue Vorschau. " : "") + previewSummary(r.preview), late);
    if (only) only.textContent = onlyText(r.preview);
    lock();
    return true;
  }
  const fail = (e) => { stateLine(err, (e && e.message) || String(e), "err"); lock(); };
  const gone = () => !note.isConnected;   // während noch gespeichert wurde, hat die Lehrkraft das Fenster geschlossen oder die Seite verlassen
  async function again() {
    const id = (document.activeElement && document.activeElement.closest(".tp-unit") || { dataset: {} }).dataset.unit;
    note.textContent = "Rechne neu …";
    try { await show(); } catch (e) { (blame || fail)((e && e.message) || String(e)); return; }
    // das Kästchen ist neu gezeichnet: Fokus zurück, wenn er sonst auf body fiele
    const a = document.activeElement, t = id && (!a || a === document.body) ? body.querySelector('.tp-unit[data-unit="' + id + '"] input') : null;
    if (t) t.focus();
  }
  async function store(btn, shift) {
    if (!state || unanswered().length) return;
    clear(err);
    const { check } = state, how = asked().length ? { how: Object.fromEntries(asked().map((k) => [k.id, answers.get(k.id)])) } : {}, other = btn === keepBtn ? shiftBtn : keepBtn, again = !!open;
    if (other) other.disabled = true;
    key ||= newKey();
    holdAll("saving");
    let done = null, bad = null, stuck = false, typing = false;   // Etwas kam dazwischen, und … stuck: auch eine neue Vorschau ging nicht; typing: Die Lehrkraft hat schon weitergeschrieben, bevor sie da war
    await busy(btn, async () => {
      try { done = await save({ check, shift, extend: [...extend], key, ...how }); state = null; extend.clear(); answers.clear(); } catch (e) { bad = e; }
      open = bad && unsure(bad, again) ? btn : null;
      if (!open) key = null;
      holdAll(open ? "open" : null);
      if (outdated(bad) && !gone()) { try { typing = !(await show(bad)); if (!typing && !gone()) bad = null; } catch (x) { bad = x; stuck = true; } }
    }, "Speichere …");
    lock();
    if (gone()) reader();
    if (done) { saved(done, shift); return; }
    if (bad && gone()) {
      toast("Stundenplan: " + (open ? "Ob gespeichert wurde, ist nicht sicher. " + said(bad) + " Was gilt, zeigt die Karte „Stundenplan“ in den Einstellungen." : "Gespeichert wurde nichts. " + (stuck || outdated(bad) ? "Inzwischen hat sich etwas geändert." : said(bad))), "err", 9000);
      return;
    }
    if (typing) return;   // der Fokus bleibt in ihrem Feld, und die Statuszeile sagt, dass nichts gespeichert wurde (missed)
    const text = stuck ? changed + ". " + said(bad) : open ? said(bad) + " Ob schon gespeichert wurde, ist nicht sicher: Bitte wählen Sie denselben Knopf noch einmal – doppelt gespeichert wird dabei nichts." : bad;
    if (stuck && blame) { blame(text); return; }
    /* Meldung und Knopf ins Bild und den Fokus dorthin: Er liegt nirgends mehr (der Knopf war gesperrt) oder wieder auf dem Link, für den „Seite verlassen?“ offen stand. Bei den Knöpfen
       und im Fenster bleibt er, wo er ist */
    const a = document.activeElement, stay = !!a && a !== btn && !!a.closest(".tp-acts, .modal"), at = !bad ? note : btn.disabled ? quitBtn : btn;
    if (bad) { fail(text); err.scrollIntoView({ block: "nearest" }); }
    at.scrollIntoView({ block: bad ? "nearest" : "center" });
    if (!stay) at.focus({ preventScroll: true });
  }
  return { box: h("div", null, note, body), show, ready: () => !!state,
    stale: (text) => { if (!state && !body.firstChild && !loading) return; seq++; state = null; answers.clear(); clear(body); clear(err); tell((missed ? changed + ". " : "") + text, missed); lock(); },
    fail, foot: [err, need, only, h("div", { class: "row end tp-acts" }, quitBtn, keepBtn, shiftBtn)] };
}
/* Fenster mit Vorschau: head = Eingaben darüber; die Knöpfe bleiben unten stehen. look(): Das Fenster ist zu, und ob gespeichert wurde, ist nicht sicher – die Seite dahinter liest neu */
function previewDialog({ title, head, look, hold = () => {}, ...pane }) {
  let dlg = null, phase = null, shut = false;
  const p = previewPane({ ...pane, hold: (x) => { phase = x; hold(x); if (shut && x === "open") look(); }, cancel: () => dlg.close(), saved: (r, shift) => { dlg.close(); pane.saved(r, shift); } });
  dlg = modal({ title, wide: true, body: h("div", null, ...nn(head), p.box), onClose: () => { shut = true; if (phase === "open") look(); } });
  dlg.el.after(h("footer", { class: "tp-foot" }, ...nn(p.foot)));
  const run = () => { const note = p.box.querySelector(".tp-note"); note.textContent = "Rechne die Vorschau …"; return p.show().catch((e) => { p.fail(e); }); };
  run();
  return { ...p, run, close: dlg.close };
}

/* „Sitzungen jetzt verschieben“ (Hinweis nach „Nur speichern“): nur diese Einheit nach ihrem gespeicherten Stundenplan. unit = {id, version}; done() danach */
export function shiftDialog(unit, done) {
  let version = unit.version;
  const ask = (extend) => ({ unitId: unit.id, baseVersion: version, ...(extend.length ? { extend } : {}) });
  return previewDialog({ title: "Sitzungen jetzt verschieben", single: "Sitzungen verschieben",
    head: h("p", { class: "small", text: "Unterricks verteilt die noch nicht gehaltenen Stunden der Reihe nach auf die Termine des neuen Stundenplans. Gespeichert wird erst mit „Sitzungen verschieben“." }),
    load: (extend) => tapi("POST", "/api/teacher/timetable/preview", { body: ask(extend) }), save: ({ check, extend, key }) => tapi("POST", "/api/teacher/timetable", { body: { ...ask(extend), check, key } }),
    refresh: async (e) => { version = e.data && e.data.version ? e.data.version : (await tapi("GET", "/api/teacher/units/" + unit.id)).unit.version; }, look: done,
    saved: (r) => { toast("Gespeichert: " + savedText(r, true, true), "ok"); done(); } });
}
/* „Ab einer Woche tauschen“ (Karte „Stundenplan“): die gewählte Woche bekommt den anderen Buchstaben. weeks = Zeilen aus school_weeks dieser Schule; done(Text) danach – ohne Text, wenn
   nicht sicher ist, ob gespeichert wurde */
export function weekDialog({ school, weeks, freeDays }, done) {
  const today = berlinToday(), last = schoolYearOf(addDays(schoolYearOf(today).to, 1)).to, mondays = schoolWeeks(freeDays, school, today, 106).filter((m) => m <= last);
  let known = weeks, monday = mondays[0], dlg = null;
  const sel = h("select", { id: "tp-week", onchange: () => { monday = sel.value; dlg.run(); } });
  const paint = () => clear(sel).append(...mondays.map((m) => h("option", { value: m, selected: m === monday ? true : null }, fmtDate(m) + " (KW " + isoWeek(m) + ", bisher " + weekLetter(m, known) + "-Woche)")));
  paint();
  const ask = (extend) => ({ school, monday, week: weekLetter(monday, known) === "A" ? "B" : "A", ...(extend.length ? { extend } : {}) });
  dlg = previewDialog({ title: "A- und B-Wochen tauschen",
    head: h("div", { class: "field" }, h("label", { for: "tp-week" }, "Tauschen ab der Woche ab Montag,"), sel),
    load: (extend) => tapi("POST", "/api/teacher/timetable/preview", { body: ask(extend) }), save: ({ check, shift, extend, key }) => tapi("PUT", "/api/teacher/school-weeks", { body: { ...ask(extend), check, shift, key } }),
    refresh: async () => { known = (await tapi("GET", "/api/teacher/courses")).weeks[school]; paint(); }, hold: (x) => { sel.disabled = !!x; }, look: () => done(null),
    saved: (r, shift) => done("Gespeichert: A- und B-Wochen sind ab Montag, " + fmtDate(monday) + ", getauscht. " + savedText(r, shift)) });
  return dlg;
}
/* Ergebnis nach dem Speichern in einem Satz (units aus der Antwort); single: Es ging nur um eine Einheit */
export function savedText({ units }, shift, single = false) {
  const sum = (k) => units.reduce((n, u) => n + (u[k] || 0), 0), moved = sum("moved"), lost = sum("lost"), trashed = sum("trashed"), sized = sum("sized"), hit = units.filter((u) => u.moved).length, open = units.filter((u) => u.pending).length;
  return nn(!shift && open ? "Die Sitzungen " + (open === 1 ? "einer Einheit" : "von " + open + " Einheiten") + " sind noch nicht auf die neuen Termine verteilt." : null,
    moved ? count(moved, "Stunde hat", "Stunden haben") + (single ? "" : " in " + count(hit, "Einheit", "Einheiten")) + " einen neuen Termin." : null, lost ? count(lost, "Stunde hat", "Stunden haben") + " keinen Termin mehr." : null,
    trashed ? count(trashed, "Stunde liegt", "Stunden liegen") + " im Papierkorb." : null,
    sized ? count(sized, "Stunde hat", "Stunden haben") + " eine andere Länge." : null).join(" ") || "An den Terminen der Sitzungen hat sich nichts geändert.";
}
