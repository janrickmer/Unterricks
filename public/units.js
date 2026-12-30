// units.js – Seite einer Unterrichtseinheit: Leupold-Schema mit den Sitzungen jedes Lernschritts, Ablauf-Tabelle, Sitzungen anlegen, Rahmendaten → Termine, Planungsgrundlagen, Planung mit
// Claude. Eine leere Einheit beginnt mit den Rahmendaten (Umbau 3.H2). Außerdem: Darstellung des Leupold-Schemas (auch in der Sitzungsansicht, dort kompakt).
import { lazy } from "./update.js";
import { h, clear, toast, errToast, busy, confirmDialog, fmtTime, nn, icon, pageHead, modal, stateLine, downloadBlob, fmtBytes } from "./ui.js";
import { render, go, onLeave } from "./app.js";
import { tapi, teacherBar, teacherFoot } from "./teacher.js";
import { subjectName, gradeInfo, classShort, classPath, fmtDay, isAnalogClass, GS_SUBJECT, courseGroupLabel, courseGroupClasses, groupKeyOf, klassPeriod, lessonPast, berlinToday } from "./shared.js";
import { computeSlots, lessonSlots, claudeUnitPrompt, normalizeParams, freeRangeText, endOf, timesIn, timesShort, usesWeeks, sameTimes, rowNumber, swapRows, dropRow, canSwap, keepBegun, lessonBegun, outOfOrder, freeDateError, remapSteps, dropEmptySteps, stepGroups, STEPS_MAX, kompetenzFolge, COMPETENCE_LIMITS, cancelDoneAll } from "./planning.js";
import { ausfallDialog } from "./ausfall.js";
import { applicableList, withoutUnlisted, droppedNote } from "./competences.js";
import { claudeHandoff } from "./claude.js";
import { claudeGsUnitPrompt } from "./gsplanning.js";
import { baseLink } from "./bases.js";
import { reviseBox, OLD_STATE } from "./grundschule.js";
import { shareCard } from "./sharecard.js";
import { timetable, weekAsk } from "./coursecard.js";

// was eine gesicherte Sitzung der Grundschule mitbringt (Nachtrag 55; Texte im Dialog „Einheit aus Datei laden?“ und in „Einheit festlegen und Sitzungen anlegen“)
const GS_CONTENT = "Verlaufsplan, Inhalt und Hinweis für die Eltern, Hausaufgabe, Zusammenfassung, PDFs, Bildkarten samt Erzähltexten, Druckliste";

/* ---------- Leupold-Schema (links Ausgangslage, Mitte Lernschritte mit ihren Sitzungen, rechts Lernaufgabe) ----------
 * unit = Einheit mit plan, rows und ihren Sitzungen (lessons, auf der Sitzungsseite sessions). Jede Stunde steht genau einmal da: in ihrem Lernschritt, sonst unter „Noch ohne Lernschritt“
 * (auch, wenn es noch kein Schema gibt). opt: own = Kennung der Zeile, zu der die geöffnete Sitzung gehört – dann kompakt: alle Lernschritte, Sitzungen nur im eigenen, die geöffnete
 * hervorgehoben; onOpen(Ereignis) = Klick auf eine Sitzung (die Einheit fragt bei ungespeicherten Änderungen nach). */
/* Feld mit Beschriftung: Beide gehören auch für Vorlesegeräte zusammen, und ein Tippen auf den Text setzt den Fokus */
let fieldNo = 0;
const labelled = (text, el, ...more) => { if (!el.id) el.id = "uf" + (++fieldNo); return h("div", { class: "field" }, h("label", { for: el.id }, text), el, more); };
const questionText = (row, lesson) => (row && row.stundenfrage) || (lesson && lesson.title) || "Stundenfrage noch offen";
/* Kompetenz einer Stunde (Umbau 3.H3): Name, dahinter der Satz */
const competenceParts = (k) => [h("span", { class: "sr-only", text: "Kompetenz: " }), h("strong", { text: k.bereich }), k.text ? " – " + k.text : null];
const sameName = (a, b) => String(a).toLocaleLowerCase("de") === String(b).toLocaleLowerCase("de");
export function leupoldView(unit, { own, onOpen = null, now = Date.now() } = {}) {
  const plan = unit.plan || {}, steps = plan.schritte || [], rows = unit.rows || [], compact = own !== undefined, groups = stepGroups(steps, rows, unit.lessons || unit.sessions);
  const mine = compact ? rows.find((r) => r.uid && r.uid === own) || null : null, ownStep = mine && steps[mine.schritt] ? mine.schritt : null;
  const entry = ({ n, row, lesson }) => {
    const x = row || lesson, time = x.time || null, past = lessonPast(x.date, time, (row && row.minutes) || (lesson && lesson.minutes), now), here = !!mine && row === mine;
    const inner = nn(past ? h("span", { class: "sr-only", text: "Vergangen: " }) : null, n ? h("span", { class: "nr" }, h("span", { class: "sr-only", text: "Stunde " }), String(n)) : null,
      h("span", { class: "lp-when", text: x.date ? fmtDay(x.date) + (time ? ", " + time : "") : "ohne Termin" }),
      h("span", { class: "lp-q", "data-n": n, text: questionText(row, lesson) }),
      here ? h("span", { class: "lp-none", text: "diese Sitzung" }) : lesson ? null : h("span", { class: "lp-none", text: "noch keine Sitzung" }),
      // die verdichtete Ansicht der Sitzungsseite nennt die Kompetenz in der Karte „Unterrichtseinheit“
      !compact && row && row.kompetenz ? h("span", { class: "lp-komp", "data-n": n }, nn(...competenceParts(row.kompetenz))) : null);
    return h("li", { class: "lp-s" + (past ? " past" : "") + (here ? " here" : ""), "aria-current": here ? "true" : null }, lesson && !here ? h("a", { href: "#/lk/s/" + lesson.id, onclick: onOpen }, inner) : h("div", null, inner));
  };
  const list = (stunden, label) => h("ul", { class: "lp-sessions", "aria-label": label }, stunden.map(entry));
  const exam = compact ? null : (unit.params || {}).exam || null, rest = groups.find((g) => g.schritt === null && (!compact || (mine && ownStep === null)));
  // Klausur laut Rahmendaten: letzte Zeile der Liste, mit dem Beginn ihres Termins
  const examSlot = exam ? (unit.slots || []).find((x) => x.kind === "klausur" && x.date === exam) : null, examTime = examSlot ? examSlot.time || null : null, examPast = !!exam && lessonPast(exam, examTime, examSlot ? examSlot.minutes : null, now);
  const examLine = exam ? h("p", { class: "lp-exam" + (examPast ? " past" : "") }, examPast ? h("span", { class: "sr-only", text: "Vergangen: " }) : null, h("strong", { text: "Klausur" }), " · " + fmtDay(exam) + (examTime ? ", " + examTime : "")) : null;
  const loose = rest ? h("div", { class: "lp-rest" }, h("p", { class: "lp-cap", text: "Noch ohne Lernschritt" }), list(rest.stunden, "Sitzungen ohne Lernschritt")) : null;
  if (!plan.lernaufgabe && !steps.length) {
    return h("div", { class: "leupold" + (compact ? " compact" : "") }, h("p", { class: "muted small", text: "Noch kein Leupold-Schema – es entsteht bei der Planung mit Claude oder von Hand" + (compact ? " in der Einheit." : " (Bearbeiten).") }), loose, examLine);
  }
  return h("div", { class: "leupold" + (compact ? " compact" : ""), role: "group", "aria-label": "Leupold-Schema" },
    plan.thema ? h("p", { class: "lp-head" }, h("strong", { text: "Thema: " }), plan.thema) : null,
    h("div", { class: "lp-grid" },
      h("div", { class: "lp-side lp-start" }, h("div", { class: "lp-cap", text: "Ausgangslage" }), h("div", { text: plan.ausgangslage || "–" })),
      h("div", { class: "lp-steps" }, steps.map((s, i) => h("div", { class: "lp-row" + (i === ownStep ? " current" : "") },
        h("div", { class: "lp-desc", text: s.beschreibung || "" }), h("div", { class: "lp-title", text: s.titel || "" }),
        groups[i].stunden.length && (!compact || i === ownStep) ? list(groups[i].stunden, "Sitzungen zum Lernschritt " + (i + 1)) : null)), loose, examLine),
      h("div", { class: "lp-side lp-goal" }, h("div", { class: "lp-cap", text: "Lernaufgabe" }), h("div", { text: plan.lernaufgabe || "–" }))),
    plan.planungsgrundlage && plan.planungsgrundlage.name ? h("p", { class: "small", style: { marginTop: ".5rem" } }, h("strong", { text: "Planungsgrundlage: " }), plan.planungsgrundlage.name,
      plan.planungsgrundlage.begruendung ? " – " + plan.planungsgrundlage.begruendung : "") : null);
}

const swapped = (list, i, j) => { const out = list.slice(); [out[i], out[j]] = [out[j], out[i]]; return out; };
export async function unitPage(id) {
  const main = h("main", { "data-settle": "" }, h("div", { class: "skeleton", text: "Lade die Unterrichtseinheit …" }));
  render(teacherBar("classes"), main, teacherFoot());
  let u, all = null;   // all = Klassen beider Schulen mit ihren Schuljahren und dem Kalender (für die Rahmendaten; ohne sie fehlen dort nur „Schuljahr“ und „Halbjahr“)
  try { [{ unit: u }, all] = await Promise.all([tapi("GET", "/api/teacher/units/" + id), tapi("GET", "/api/teacher/courses").catch(() => null)]); }
  catch (e) { clear(main).append(h("div", { class: "card" }, h("p", { class: "err", text: e.message }), h("a", { class: "btn", href: "#/lk/klassen" }, "Zur Übersicht"))); return; }
  // Grundschule: Kurs statt Klasse, ohne Klausur, eigener Prompt
  const gs = u.subject === GS_SUBJECT, gsc = gs && u.course && u.course.gs ? u.course.gs : null;
  // Kompetenzbereiche des Fachs (Umbau 3.H3, Jahrgänge 5–13); ohne Antwort bleibt der Hinweis „keine hinterlegt“ aus, gespeicherte Kompetenzen stehen trotzdem da
  const loadAreas = () => tapi("GET", "/api/teacher/competences/" + u.subject);
  let areas = gs ? null : await loadAreas().catch(() => null);
  const areaNames = () => (areas ? applicableList(areas.lists, u.klass) : []);
  let rows, plan, dirty = false, framed = false;   // ungespeichert: dirty = Schema und Tabelle, framed = Rahmendaten
  const moved = new Set();   // Stunden, die seit dem letzten Speichern den Platz getauscht haben
  // places[k] = Stunde, die den Platz k (Datum, Beginn, Dauer) mitgebracht hat; eine neue heißt bis zum Speichern nach ihrer Nummer (neu)
  let places = [], added = 0;
  const keyOf = (r) => r.uid || r.neu;
  // Steht Stunde k auf dem Platz einer anderen, und hat der ein Datum, aber keinen Beginn? Dann bleibt er so (docs/umbau/DATENMODELL.md 5.4), statt dass der Server einen ergänzt
  const openPlace = (k) => { const r = rows[k], p = keyOf(r) !== places[k] && u.rows.find((x) => x.uid === places[k]); return !!p && !!r.date && !r.time && !p.time && p.date === r.date; };
  // Stand der Bearbeitung (Schema und Tabelle werden zusammen gespeichert): steht an beiden Karten; am Schema erscheint dann auch sein Knopf zum Speichern
  const saveState = h("span", { class: "save-state" }), schemaState = h("span", { class: "save-state" }), schemaSave = h("div", { class: "row end" });
  let editing = false, paintTable = () => {}, paintSchema = () => {}, stepText = () => {};   // stepText(k, Titel): Lernschritt k in den Auswahlfeldern der Tabelle
  const showDirty = () => { for (const x of [saveState, schemaState]) x.textContent = dirty ? "Ungespeicherte Änderungen" : ""; schemaSave.classList.toggle("hidden", !(dirty || editing)); };
  // gespeicherten Stand übernehmen
  const copy = () => { rows = u.rows.map((r) => ({ ...r })); plan = JSON.parse(JSON.stringify(u.plan || {})); moved.clear(); places = rows.map(keyOf); };
  const take = (nu) => { u = nu; copy(); dirty = false; showDirty(); };
  copy();
  // gesicherte Sitzungen aus „Einheit aus Datei laden“, bis die Sitzungen angelegt sind (backup.js, IndexedDB dieses Geräts)
  let pend = null, filling = false;
  const pendFor = (uid) => !!(pend && pend.rows && pend.rows[uid]);
  const pendOpen = () => (pend ? u.lessons.filter((l) => pendFor(l.row)) : []);
  // Grundschule (Nachtrag 55): „Einheit als Datei“ gibt es dort jetzt auch – mit gesicherten Sitzungen, die auf ihre Übernahme warten
  lazy(import("./backup.js")).then((B) => B.loadPending(id)).then((p) => { if (p && Object.keys(p.rows || {}).length) { pend = p; paint(); } }).catch(() => {});
  const unitInput = h("input", { type: "file", class: "hidden", accept: ".zip,.json,application/zip,application/json", "aria-label": "Gesicherte Unterrichtseinheit (ZIP- oder JSON-Datei) auswählen" });
  unitInput.addEventListener("change", () => { const f = unitInput.files[0]; unitInput.value = ""; if (f) importUnit(f); });
  const markDirty = () => { dirty = true; showDirty(); };
  // Sitzung öffnen: Bei ungespeicherten Änderungen fragt die Seite nach (ein neuer Tab geht ohne Frage – hier bleibt dann alles stehen)
  const unsaved = () => dirty || framed, saveAll = async () => { if (dirty) await save(false); if (!dirty && framed) await saveFrame(); };
  const openSession = (e) => {
    if (!unsaved() || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    const href = e.currentTarget.getAttribute("href");
    modal({ title: "Ungespeicherte Änderungen", body: h("p", { text: "An dieser Einheit gibt es Änderungen, die noch nicht gespeichert sind. Öffnen Sie die Sitzung ohne zu speichern, gehen sie verloren." }),
      actions: [{ label: "Abbrechen" }, { label: "Ohne Speichern öffnen", onClick: () => go(href) }, { label: "Speichern und öffnen", class: "primary", onClick: (e) => busy(e.currentTarget, async () => { await saveAll(); if (!unsaved()) go(href); }) }] });
  };
  // Mit Kolleg:innen teilen (Nachtrag 39) – ganz unten; dasselbe Element über paint() hinweg (ungespeicherte Absätze bleiben, auch über
  // einen Neuaufbau der Seite mit unitPage(id): share.keep() legt sie vorher ab)
  const share = shareCard({ getUnit: () => u, gs, isDirty: () => dirty, saveUnit: () => save(false) });

  // Eine Einheit mit Schema oder Stunden beginnt mit dem Leupold-Schema; eine leere mit den Rahmendaten und der Planung (Umbau 3.H2, B5)
  const filled = () => !!(u.rows.length || (u.plan && ((u.plan.lernaufgabe || "").trim() || (u.plan.schritte || []).length)));
  let first = null, frameEl = null, titleEl = null, saveFrame = async () => {}, frameInfo = () => {};
  const sameRows = (nu) => !!nu && JSON.stringify(nu.rows) === JSON.stringify(u.rows), sheetOf = (r) => JSON.stringify([r.rows, r.plan]);
  // Was die Karte „Rahmendaten“ speichert – ohne das, was dort nur zur Ansicht steht (Ausfälle, unterrichtsfreie Tage, A-/B-Wochen), und ohne den Titel: Ein hier getippter gilt (keptFrame)
  const VIEW_ONLY = new Set(["cancelled", "schoolBreaks", "abWeeks"]);
  const frameOf = (r) => JSON.stringify([normalizeParams(r.params), r.courseId, r.klass], (k, v) => (VIEW_ONLY.has(k) ? undefined : v));
  // ungespeicherte Rahmendaten bleiben stehen; ein neuer Titel (Datei, Claude) kommt ins Feld, wenn dort nichts Eigenes steht, und was nur zur Ansicht dasteht, ist neu
  const keptFrame = () => { if (titleEl.value === titleEl._saved) titleEl.value = u.title || ""; titleEl._saved = u.title || ""; frameInfo(); return frameEl; };
  /* Neuer Stand vom Server, während hier vielleicht noch etwas ungespeichert ist: Das bleibt stehen. Hat sich dort genau das geändert (Rahmendaten; Schema und Tabelle), bleibt der Stand samt Version
     der alte, und das Speichern fragt nach, statt die andere Änderung zu überschreiben. Neu sind dann nur die Sitzungen und der Hinweis; server = der neue Stand, von dem der Hinweiskasten spricht */
  const follow = (nu) => {
    const same = (!framed || frameOf(nu) === frameOf(u)) && (!dirty || sheetOf(nu) === sheetOf(u));
    if (!same) u = { ...u, revise: nu.revise, lessons: nu.lessons, status: nu.status, server: nu }; else if (dirty) u = nu; else take(nu);
    paint();
    if (!same) toast(OLD_STATE, "", 12000);
  };
  const paint = () => {
    const content = filled(), turned = first !== null && first !== content;
    // Bleibt Ungespeichertes stehen und schreibt die Lehrkraft gerade darin oder sieht sie die offenen Rahmendaten, bleibt es beim Neuzeichnen auch auf dem Bildschirm, wo es ist. Die Rahmendaten sind
    // danach dasselbe Element; sonst ist das Feld ein neues mit demselben Namen (gibt es ihn mehrfach, etwa in den Rahmendaten je Stundenplan, steht der Fokus lieber nirgends als im falschen)
    const a = document.activeElement, kept = framed ? frameEl : null, name = dirty && main.contains(a) ? a.getAttribute("aria-label") : null, writing = name || (kept && kept.contains(a)) ? a : null;
    const caret = writing && typeof a.selectionStart === "number" ? [a.selectionStart, a.selectionEnd] : null, box = kept && kept.getBoundingClientRect();
    const seen = writing || (box && box.top < window.innerHeight && box.bottom > 0 ? kept : null), y0 = seen && seen.getBoundingClientRect().top;
    first = content; editing = false;
    clear(main);
    const badge = h("span", { class: "badge " + (u.status === "geplant" ? "ok" : ""), text: u.status === "geplant" ? "festgelegt · Sitzungen angelegt" : "Entwurf" });
    const crumbs = [["#/lk/klassen", "Klassen & Unterrichtseinheiten"], [classPath(u), gs ? (gsc ? gsc.short : "Kurs") : courseGroupLabel(groupKeyOf(u.klass))], u.title || "Neue Einheit"];
    const plan1 = () => [schemaCard(), tableCard(), finishCard()], frame = () => [frameEl = framed && frameEl ? keptFrame() : paramsCard(), basisCard(), claudeCard()];
    main.append(...nn(gs
      ? pageHead({ fach: "gs", crumbs, title: u.title || "Neue Unterrichtseinheit", aside: badge, sub: gsc ? gsc.label + " · " + gsc.gradeText : "Grundschule" })
      : pageHead({ fach: u.subject, crumbs, title: u.title || "Neue Unterrichtseinheit", aside: badge,
        sub: subjectName(u.subject) + " · " + classShort(u.klass) + " · " + gradeInfo(u.klass).text }),
      // „Erledigt“ ändert die Zeilen nicht; nach „rückgängig“ und „Sitzungen jetzt verschieben“ neu laden. Ist etwas ungespeichert, bleibt es stehen (follow); nach dem Verschieben nur, wenn
      // sich der neue Stand damit verträgt (free, unten) – sonst sagt der Kasten, was zu tun ist
      reviseBox(u.server || u, { unsaved: (nu) => unsaved() && !(nu && (sameRows(nu) || free(nu))),
        undoNote: () => (dirty ? " Ihre ungespeicherten Änderungen an " + (framed ? "Rahmendaten, " : "") + "Schema und Tabelle lassen sich danach nicht mehr speichern." : ""),
        onChange: (nu) => { if (unsaved() || sameRows(nu)) follow(nu); else { share.keep(); unitPage(id); } } }),
      content ? [plan1(), frame()] : [frame(), plan1()], ioCard(), share.el));
    showDirty();
    share.refresh();
    if (turned) window.scrollTo(0, 0);   // das Schema steht jetzt oben
    else if (seen) {
      const same = seen.isConnected ? [seen] : [...main.querySelectorAll("[aria-label]")].filter((x) => x.getAttribute("aria-label") === name), el = same[0];
      if (same.length !== 1) return;
      if (writing) el.focus({ preventScroll: true });
      if (el !== seen && caret && el.setSelectionRange) el.setSelectionRange(...caret);
      const dy = el.getBoundingClientRect().top - y0;
      if (dy && typeof window.scrollBy === "function") window.scrollBy(0, dy);
    }
  };
  /* Die Einheit hat inzwischen einen neueren Stand (z. B. von Claude): neu laden oder hier weiterarbeiten */
  const conflict = async () => {
    if (await confirmDialog("Einheit wurde geändert", "Die Einheit wurde inzwischen an anderer Stelle geändert (z. B. von Claude). Neu laden? Ihre ungespeicherten Änderungen an der Einheit gehen dann verloren" + (share.dirty() ? " (ungespeicherte Absätze unter „Mit Kolleg:innen teilen“ bleiben)." : "."), "Neu laden")) { share.keep(); unitPage(id); }
  };

  /* Rahmendaten */
  function paramsCard() {
    const p = normalizeParams(u.params), group = groupKeyOf(u.klass);
    const title = titleEl = h("input", { value: u.title || "", maxlength: "200", placeholder: "z. B. Herausforderungen des sozialen Wandels", "aria-label": "Thema der Einheit" });
    title._saved = u.title || "";
    const touch = () => { framed = true; };   // Eingaben melden sich über das Ereignis an der Karte, Knöpfe selbst
    const brBox = h("div", { class: "stack" }), brs = p.breaks.map((b) => ({ ...b }));
    // gelten im Zeitraum der Einheit mehrere Stundenpläne, hat jeder seine eigenen Zeilen; vergangene bleiben, wie sie waren (docs/umbau/DATENMODELL.md 4.3). Liegt noch eine Stunde nach ihrem
    // Ende, zählt der Zeitraum bis dorthin: Der jüngste Plan kann erst danach beginnen. Die Frage nach der A-Woche steht dann einmal: beim ersten, in dem es A- und B-Wochen gibt
    const today = berlinToday(), lastDate = (u.rows || []).map((r) => r.date).filter(Boolean).sort().pop() || "", until = endOf(p) && lastDate > p.end ? lastDate : endOf(p), period = timesIn(p, p.start || today, until), many = period.length > 1, cal = { school: gs ? "gs" : "gym", weeks: all ? all.weeks[gs ? "gs" : "gym"] : p.abWeeks || [], freeDays: all ? all.freeDays : [] };
    const ask = many ? weekAsk({ ...cal, onChange: touch }) : null, edit = (weekdays) => timetable({ weekdays, ...cal, asks: !many, onChange: () => { touch(); placeAsk(); } });
    const tt = edit(p.weekdays), older = many ? period.slice(0, -1).map((x) => ({ ...x, tt: x.until >= today ? edit(x.weekdays) : null })) : [], tables = () => [...older.map((x) => x.tt).filter(Boolean), tt];
    function placeAsk() {
      const at = ask && tables().find((x) => x.ab());
      if (!ask || (at && ask.el.parentNode === at.slot)) return;
      ask.show(!!at); if (at) at.slot.append(ask.el); else ask.el.remove();
    }
    placeAsk();
    const short = (day) => fmtDay(day).slice(0, 10), stateBox = (x, i, table) => { const sid = "up-times-" + i; return h("div", { class: "unit-state", role: "group", "aria-labelledby": sid }, h("p", { class: "small", id: sid }, h("strong", { text: (x.until ? (i ? short(x.from) + " " : "") + "bis " + short(x.until) : "ab " + short(x.from)) + ":" }), table ? null : " " + (timesShort(x.weekdays, true) || "keine Termine")), table ? table.el : null); };
    const paintBr = () => clear(brBox).append(...brs.map((b, i) => h("div", { class: "row" },
      h("input", { type: "date", value: b.from || "", style: { maxWidth: "11rem" }, "aria-label": "von", oninput: (e) => { b.from = e.target.value; } }), "–",
      h("input", { type: "date", value: b.to || "", style: { maxWidth: "11rem" }, "aria-label": "bis", oninput: (e) => { b.to = e.target.value; } }),
      h("input", { value: b.label || "", placeholder: "z. B. Weihnachtsferien", style: { maxWidth: "16rem" }, oninput: (e) => { b.label = e.target.value; } }),
      h("button", { class: "btn small ghost", type: "button", "aria-label": "Entfernen", onclick: () => { brs.splice(i, 1); touch(); paintBr(); } }, icon("x")))),
      h("button", { class: "btn small", type: "button", onclick: () => { brs.push({ from: "", to: "", label: "" }); touch(); paintBr(); } }, "+ Ferien/Ausfall"));
    paintBr();
    // Stundenplan aus den Kurseinstellungen: der am Ende der Einheit gültige (nur, wenn er dort eingetragen ist und sich von dem der Einheit unterscheidet). Übernommen gilt er ab dem Tag,
    // ab dem er in der Klasse gilt (validFrom, null = von Anfang an) – frühere Termine der Einheit bleiben
    let timesFrom;
    const has = (k) => !!k && Array.isArray(k.weekdays) && k.weekdays.length > 0, course = has(u.course) ? u.course : null;
    const wdState = h("p", { class: "small", role: "status" });
    const takeWd = course && !sameTimes(p.weekdays, course.weekdays) ? h("button", { class: "btn small", type: "button", onclick: () => {
      const now = has(u.course) ? u.course : course;   // die Karte kann mit ungespeicherten Eingaben stehen geblieben sein, während die Seite schon einen neueren Stand hat
      timesFrom = now.validFrom ?? null;
      tt.set(now.weekdays); placeAsk(); takeWd.remove(); touch();
      wdState.textContent = "Übernommen – zum Speichern „Speichern und Termine berechnen“ wählen.";
      const sel = tt.el.querySelector("select"); if (sel) sel.focus();
    } }, "Stundenplan aus den Kurseinstellungen übernehmen") : null;
    const start = h("input", { type: "date", value: p.start || "", "aria-label": "Beginn" }), end = h("input", { type: "date", value: p.end || "", "aria-label": "Ende" });
    const exam = h("input", { type: "date", value: p.exam || "", "aria-label": "Klausurtermin" }), notes = h("textarea", { rows: "2", value: p.notes || "", placeholder: "Weitere Hinweise (optional)" });
    // Schuljahr und Halbjahr: nur zur Wahl, wenn es mehr als eine Möglichkeit gibt; ein Wechsel nimmt die Sitzungen mit (docs/umbau/DATENMODELL.md 3.4)
    const mine = all ? all.courses.find((c) => c.id === u.courseId) || null : null, years = mine && !gs ? all.courses.filter((c) => c.subject === u.subject && c.groupKey === group).sort((a, b) => (a.schoolYear < b.schoolYear ? -1 : 1)) : [];
    const halves = gs ? [] : courseGroupClasses(group), note = h("p", { class: "small warnc", role: "status" });
    const year = years.length > 1 ? h("select", { id: "up-year", onchange: () => check() }, years.map((c) => h("option", { value: c.id, selected: c.id === u.courseId ? true : null }, c.schoolYear))) : null;
    const half = halves.length > 1 ? h("select", { id: "up-half", onchange: () => check() }, halves.map((k, i) => h("option", { value: k, selected: k === u.klass ? true : null }, k.slice(0, 2) + (i ? " (ab 1. Februar)" : " (bis 31. Januar)")))) : null;
    const check = () => {
      const c = year ? years.find((x) => x.id === year.value) : mine, klass = half ? half.value : u.klass, span = c && klassPeriod(gs ? c.groupKey : klass, c.schoolYear), d = start.value;
      note.textContent = (d && end.value && end.value < d ? "Das Ende der Einheit liegt vor ihrem Beginn und zählt deshalb nicht. " : "") + (!span || !d || (d >= span.from && d <= span.to) ? "" : "Der Beginn liegt nicht im " + (half ? "Halbjahr " + klass.slice(0, 2) + " des Schuljahres " : "Schuljahr ") + c.schoolYear +
        " (" + fmtDay(span.from).slice(4) + " bis " + fmtDay(span.to).slice(4) + "). Bitte prüfen Sie die Angaben; speichern lässt sich die Einheit trotzdem.");
    };
    start.addEventListener("input", check); end.addEventListener("input", check);
    check();
    // nur zur Ansicht und immer laut gespeichertem Stand – auch, wenn die Karte mit ungespeicherten Eingaben stehen bleibt (keptFrame)
    const sick = h("div"), freeDays = h("div"), slotInfo = h("div", { class: "small" });
    frameInfo = () => {
      const q = normalizeParams(u.params), slots = computeSlots(u.params), ls = lessonSlots(slots);
      if (q.abWeeks) { if (all) all.weeks[cal.school] = q.abWeeks; for (const x of [ask, ...tables()]) if (x) x.learn(q.abWeeks); }
      clear(sick).append(...(q.cancelled || []).map((x) => h("p", { class: "small warnc", text: "Ausgefallen: " + fmtDay(x.date) + (x.time ? ", " + x.time : "") })));
      clear(freeDays).append(schoolFreeBox(q));
      clear(slotInfo).append(...nn(ls.length ? [h("strong", { text: ls.length + " Sitzungen verfügbar" }), " · " + ls.map((s) => fmtDay(s.date).slice(0, 9) + " (" + s.minutes + ")").join(", "),
        slots.some((s) => s.kind === "klausur") ? h("div", { class: "warnc", text: "Klausur: " + slots.filter((s) => s.kind === "klausur").map((s) => fmtDay(s.date)).join(", ") }) : null] : h("span", { class: "muted", text: "Noch keine Termine – bitte " + (q.start && q.end && !endOf(q) ? "Beginn und Ende prüfen." : "Stundenplan, Beginn und Ende eintragen.") })));
    };
    frameInfo();
    saveFrame = async () => {
      let weekdays, before, answer;
      try {   // der Fokus liegt sonst schon im Feld
        before = older.filter((x) => x.tt).map((x) => ({ until: x.until, weekdays: x.tt.read().weekdays }));
        ({ weekdays, ...answer } = tt.read());
        const week = ask && tables().some((x) => x.ab()) ? ask.answer([weekdays, ...before.map((x) => x.weekdays)].some(usesWeeks)) : null;
        if (week) answer = { schoolWeek: week };
      } catch (err) { errToast(err); return; }
      const params = { weekdays, breaks: brs.filter((b) => b.from), start: start.value || null, end: end.value || null, exam: gs ? null : exam.value || null, notes: notes.value };
      const home = { ...(year && year.value !== u.courseId ? { courseId: year.value } : {}), ...(half && half.value !== u.klass ? { klass: half.value } : {}) };
      const send = async (more = {}) => (await tapi("PATCH", "/api/teacher/units/" + id, { body: { title: title.value, params, ...(before.length ? { times: before } : {}), ...(timesFrom !== undefined ? { timesFrom } : {}), ...answer, ...home, baseVersion: u.version, ...more } })).unit;
      const saved = (nu) => {
        // es gilt, was der Server behalten hat: Ein anderes Gerät kann die Frage nach der A-Woche inzwischen beantwortet haben
        if (answer.schoolWeek && all) all.weeks[gs ? "gs" : "gym"] = nu.params.abWeeks || [answer.schoolWeek];
        framed = false;
        if (dirty) u = nu; else take(nu);   // ungespeicherte Änderungen an Schema und Tabelle bleiben stehen
        toast(lessonSlots(computeSlots(u.params)).length + " Sitzungen verfügbar.", "ok"); paint();
      };
      try { saved(await send()); }
      catch (err) {
        if (err.data && err.data.code === "ask_how") {
          // Ein neuer oder geänderter Ausfall trifft kommende Sitzungen: fragen, was mit ihnen geschehen soll (Umbau 3.H4 Teil B, B5). Bis dahin ist nichts gespeichert. Die Antwort ändert auch die
          // Tabelle – was dort noch ungespeichert ist, ließe sich danach nicht mehr speichern
          if (dirty) { toast("Durch diesen Ausfall ändern sich auch Stunden in der Tabelle. Bitte speichern Sie dort zuerst Ihre Änderungen („Änderungen speichern“), dann die Rahmendaten.", "err", 9000); return; }
          askBreak(err.data, send, saved);
        } else if (err.status === 409) await conflict(); else errToast(err);
      }
    };
    return h("section", { class: "card unit-params", oninput: touch, onchange: touch }, h("h2", { text: "Rahmendaten der Einheit" }),
      labelled("Thema / Arbeitstitel", title),
      year || half ? h("div", { class: "meta-grid unit-home" }, year ? h("div", { class: "field" }, h("label", { for: "up-year" }, "Schuljahr"), year) : null, half ? h("div", { class: "field" }, h("label", { for: "up-half" }, "Halbjahr"), half) : null,
        h("p", { class: "hint", text: "Ein Wechsel verschiebt die Einheit mit ihren Sitzungen; Termine und Inhalte bleiben." })) : null,
      h("div", { class: "meta-grid" },
        h("fieldset", { class: "field unit-when" }, h("legend", { text: "Sitzungen pro Woche (Wochentag, Beginn und Länge)" }), many ? [...older.map((x, i) => stateBox(x, i, x.tt)), stateBox(period[period.length - 1], older.length, tt)] : tt.el, takeWd, wdState),
        h("div", { class: "field", role: "group", "aria-labelledby": "up-breaks" }, h("label", { id: "up-breaks" }, "Ferien und bekannte Ausfälle im Zeitraum"), brBox, sick, freeDays),
        labelled("Beginn der Einheit", start, note),
        labelled("Abgeschlossen sein bis", end),
        gs ? null : labelled("Klausurtermin (falls vorhanden)", exam),
        labelled("Hinweise", notes)),
      h("div", { class: "row between" }, slotInfo,
        h("button", { class: "btn primary", type: "button", onclick: (e) => busy(e.currentTarget, () => saveFrame()) }, "Speichern und Termine berechnen")));
  }

  /* „Ferien und bekannte Ausfälle“: das Fenster einmal für alle getroffenen Sitzungen zusammen. send(mehr) speichert die Rahmendaten, saved(Einheit) danach */
  function askBreak(view, send, saved) {
    const n = view.lessons.length;
    ausfallDialog({ title: n === 1 ? "Eine Sitzung fällt aus" : n + " Sitzungen fallen aus", first: view, stale: () => conflict(),
      lead: () => [h("p", { text: "Durch Ihren Eintrag unter „Ferien und bekannte Ausfälle“ fällt " + (n === 1 ? "diese Stunde" : "der Unterricht in diesen Stunden") + " aus:" }),
        h("ul", { class: "tp-list" }, view.lessons.map((l) => h("li", { text: "Stunde " + l.n + " „" + (l.title || "Stunde ohne Titel") + "“, " + fmtDay(l.date) + (l.time ? ", " + l.time + " Uhr" : "") })))],
      save: (how, v) => send({ how, baseVersion: v.version }),
      // die Meldung sagt, was wirklich geschah: Beim Verschieben kann ein Termin fehlen, und Stunden ohne Sitzung kommen nicht in den Papierkorb
      done: (how, nu) => { const old = new Set(((u.revise || {}).items || []).map((x) => x.id)); if (main.isConnected) saved(nu); const said = cancelDoneAll(((nu.revise || {}).items || []).filter((x) => !old.has(x.id)));
        toast(said || "Die Rahmendaten sind gespeichert. Die Stunden behalten ihre Termine: Sie haben inzwischen begonnen.", "ok", 7000); } });
  }

  // Unterrichtsfreie Tage der Schule (Einstellungen, Nachtrag 24) im Zeitraum – nur zur Ansicht; „Ferien und bekannte Ausfälle“ bleibt für Ausfälle nur dieser Klasse
  function schoolFreeBox(p) {
    const end = endOf(p), list = p.start && end ? (p.schoolBreaks || []).filter((b) => b.to >= p.start && b.from <= end) : [];
    const who = gs ? "der Grundschule" : "des Gymnasiums";
    return h("div", { class: "fd-unit", role: "group", "aria-labelledby": "fd-unit-h" },
      h("p", { class: "small fd-unit-h", id: "fd-unit-h" }, h("strong", { text: "Unterrichtsfreie Tage " + who }), " (aus den Einstellungen, gelten für alle Einheiten " + who + "):"),
      list.length ? h("ul", { class: "small fd-unit-list" }, list.map((b) => h("li", { text: b.label + ": " + freeRangeText(b) })))
        : h("p", { class: "small muted", text: p.start && end ? "Keine im Zeitraum der Einheit." : "Sie gelten, sobald Beginn und Ende " + (p.start && p.end ? "zusammenpassen." : "eingetragen sind.") }),
      h("p", { class: "small", text: "An diesen Tagen gibt es keine Termine; „Sitzungen verfügbar“ zählt sie schon nicht mit." }),
      h("p", { class: "small" }, h("a", { href: "#/lk/einstellungen", text: "In den Einstellungen bearbeiten" })));
  }

  /* Planungsgrundlagen */
  function basisCard() {
    const box = h("div", { class: "small muted", text: "Lade …" });
    // Grundschule: Religionskurse nutzen das Curriculum bei Ev. Religion, andere Fächer die Planungsgrundlagen auf der Kursseite
    const manage = gs ? (gsc && !gsc.religion ? classPath(u) : "#/lk/grundlagen/evrel") : "#/lk/grundlagen/" + u.subject;
    tapi("GET", "/api/teacher/basis?subject=" + u.subject + "&klass=" + u.klass).then((b) => {
      clear(box).classList.remove("muted");
      box.append(...nn(b.docs.length ? h("ul", null, b.docs.map((d) => h("li", null, baseLink(d)))) : h("p", { class: "warnc", text: gs ? "Für diesen Kurs ist noch keine Planungsgrundlage hinterlegt." : "Für diese Klasse ist noch keine Planungsgrundlage hinterlegt." }),
        b.missing.length ? h("div", { class: "notice warn" }, "Es fehlen noch: " + b.missing.join("; ") + ". ", h("a", { href: manage }, "Jetzt hochladen")) : null,
        b.gradeNote ? h("p", null, h("strong", { text: "Hinweis: " }), b.gradeNote) : null,
        gs ? h("p", { class: "warnc", text: "Grundschule: keine Tablets – die KI plant nur analoges, ausdruckbares Material." })
          : isAnalogClass(u.klass) ? h("p", { class: "warnc", text: "Jahrgang 5/6: keine iPads – die KI plant nur analoge, ausdruckbare Materialien." }) : null));
    }).catch((e) => { box.textContent = e.message; });
    return h("section", { class: "card" }, h("div", { class: "section-title" }, h("h2", { text: "Planungsgrundlagen" }), h("a", { class: "btn small", href: manage }, "Verwalten")), box);
  }

  /* Mit Claude planen */
  function claudeCard() {
    const ls = lessonSlots(computeSlots(u.params));
    const btn = h("button", { class: "btn primary big", type: "button", disabled: ls.length ? null : true }, "Einheit mit Claude planen");
    btn.addEventListener("click", async () => {
      let b = { docs: [], missing: [], rules: "", gradeNote: "" };
      try { b = await tapi("GET", "/api/teacher/basis?subject=" + u.subject + "&klass=" + u.klass); } catch {}
      if (gs) {
        claudeHandoff({ title: "Unterrichtseinheit mit Claude planen",
          intro: "Claude klärt mit Ihnen Thema und Schwerpunkt, schlägt drei zentrale Lernaufgaben vor und erstellt danach Leupold-Schema und Ablauftabelle für " + ls.length + " Sitzungen.",
          after: "Wenn Claude den Plan mit „save_unit_plan“ gespeichert hat, kommen Sie hierher zurück: Leupold-Schema und Tabelle stehen dann oben auf dieser Seite und lassen sich bearbeiten.",
          prompt: () => claudeGsUnitPrompt({ unitId: u.id, course: gsc, title: u.title, params: u.params, slots: computeSlots(u.params), bases: b.docs.map((d) => d.title), missing: b.missing,
            classSize: u.course ? u.course.classSize : null, hasSessions: (u.lessons || []).some((l) => !l.cancelled) }) });
        return;
      }
      const cfg = (await tapi("GET", "/api/teacher/subjects")).subjects[u.subject];
      claudeHandoff({ title: "Unterrichtseinheit mit Claude planen",
        intro: "Claude fragt Sie zuerst" + (u.subject === "powi" ? " nach der Planungsgrundlage (mit priorisiertem und sekundärem Vorschlag), " : " ") + "dann nach der zentralen Lernaufgabe (drei Vorschläge) und erstellt danach Leupold-Schema und Ablauftabelle für " + ls.length + " Sitzungen.",
        after: "Wenn Claude den Plan mit „save_unit_plan“ gespeichert hat, kommen Sie hierher zurück: Leupold-Schema und Tabelle stehen dann oben auf dieser Seite und lassen sich bearbeiten.",
        prompt: () => claudeUnitPrompt({ unitId: u.id, subject: u.subject, klass: u.klass, title: u.title, params: u.params, slots: computeSlots(u.params),
          rules: cfg.rules, gradeNote: b.gradeNote, bases: b.docs.map((d) => d.title), missing: b.missing, classSize: u.course ? u.course.classSize : null }) });
    });
    return h("section", { class: "card claudeplan" }, h("div", { class: "section-title" }, h("h2", { text: "Planung mit Claude" }), h("span", { class: "badge", text: "Hauptweg" })),
      h("p", { class: "small", text: "Die Planung der Einheit übernimmt Claude mit Ihrem Pro-Abo in claude.ai. Claude liest die Planungsgrundlagen über den Connector, stimmt Planungsgrundlage und Lernaufgabe mit Ihnen ab und speichert Leupold-Schema und Ablauf direkt hier." }),
      ls.length ? null : h("p", { class: "warnc small", text: "Bitte zuerst die Rahmendaten eintragen und Termine berechnen." }), btn,
      // auch in der Grundschule (Nachtrag 55) – dort nur Einheiten der Grundschule
      u.lessons.length ? null : h("p", { class: "small" }, "Schon einmal geplant? ", h("button", { class: "btn small", type: "button", onclick: () => unitInput.click() }, icon("up"), "Gesicherte Einheit laden"),
        " – Leupold-Schema, Ablauf und Sitzungen aus einer Datei übernehmen (siehe „Einheit als Datei“ unten)."),
      u.source === "claude" ? h("p", { class: "ok small", text: "Zuletzt von Claude gespeichert: " + fmtTime(u.updatedAt) }) : null);
  }

  /* Leupold-Schema (Ansicht + Bearbeitung). Gespeichert wird es zusammen mit der Tabelle – direkt hier oder dort */
  function schemaCard() {
    const view = h("div"), edit = h("div", { class: "hidden stack" });
    paintSchema = () => { if (!editing) clear(view).append(leupoldView({ ...u, plan, rows }, { onOpen: openSession })); };
    // Schritte verschieben, entfernen, einfügen: order[k] = bisherige Stelle des Schritts, der jetzt an Stelle k steht. Die Stunden behalten ihren Schritt; die eines entfernten stehen ohne da
    const steps = (order, focus) => {
      rows = remapSteps(rows, order);
      plan.schritte = order.map((k) => (k === null ? { titel: "", beschreibung: "" } : plan.schritte[k]));
      markDirty(); paintEdit(); paintTable();
      const el = edit.querySelector(focus); if (el) el.focus();
    };
    const paintEdit = () => {
      clear(edit);
      const pg = plan.planungsgrundlage || (plan.planungsgrundlage = { name: "", begruendung: "" });
      const ta = (v, on, rows = 3) => h("textarea", { rows: String(rows), value: v || "", oninput: (e) => { on(e.target.value); markDirty(); } });
      edit.append(labelled("Planungsgrundlage", h("input", { value: pg.name || "", oninput: (e) => { pg.name = e.target.value; markDirty(); } })), labelled("Begründung", ta(pg.begruendung, (v) => { pg.begruendung = v; })),
        labelled("Zentrale Lernaufgabe (Ziel der Einheit)", ta(plan.lernaufgabe, (v) => { plan.lernaufgabe = v; }, 4)), labelled("Ausgangslage der Lerngruppe", ta(plan.ausgangslage, (v) => { plan.ausgangslage = v; }, 4)),
        h("h3", { text: "Lernschritte" }));
      const list = plan.schritte || (plan.schritte = []), at = list.map((_, i) => i);
      list.forEach((s, i) => edit.append(h("div", { class: "task-edit" },
        h("div", { class: "row between" }, h("strong", { text: "Lernschritt " + (i + 1) }), h("div", { class: "row" },
          h("button", { class: "btn small ghost iconbtn", type: "button", "aria-label": "Lernschritt " + (i + 1) + " nach oben", disabled: i === 0 ? true : null, "data-up": i,
            onclick: () => steps(swapped(at, i - 1, i), i > 1 ? '[data-up="' + (i - 1) + '"]' : '[data-titel="0"]') }, icon("up")),
          h("button", { class: "btn small ghost danger", type: "button", "aria-label": "Lernschritt " + (i + 1) + " entfernen", "data-del": i, onclick: () => steps(at.filter((k) => k !== i), "button.lp-add") }, "Entfernen"))),
        labelled("Titel", h("input", { value: s.titel || "", "data-titel": i, oninput: (e) => { s.titel = e.target.value; markDirty(); stepText(i, s.titel); } })), labelled("Tätigkeitsbeschreibung (mit Operatoren)", ta(s.beschreibung, (v) => { s.beschreibung = v; }, 2)))));
      edit.append(h("button", { class: "btn small lp-add", type: "button", disabled: list.length >= STEPS_MAX, onclick: () => steps([...at, null], '[data-titel="' + list.length + '"]') }, "+ Lernschritt"));
    };
    const toggle = h("button", { class: "btn small", type: "button", onclick: () => {
      editing = !editing;
      edit.classList.toggle("hidden", !editing); view.classList.toggle("hidden", editing);
      if (editing) paintEdit(); else paintSchema();
      toggle.textContent = editing ? "Ansicht" : "Bearbeiten";
      showDirty();
    } }, "Bearbeiten");
    clear(schemaSave).append(h("button", { class: "btn primary", type: "button", onclick: (e) => busy(e.currentTarget, () => save(false)) }, "Leupold-Schema speichern"));
    paintSchema();
    return h("section", { class: "card unit-schema" }, h("div", { class: "section-title" }, h("h2", { text: "Leupold-Schema" }), schemaState, toggle), view, edit, schemaSave);
  }

  /* Ablauf der Unterrichtseinheit */
  function tableCard() {
    const lessonByRow = new Map(u.lessons.map((l) => [l.row, l]));
    // gespeichert mit Datum, aber ohne Beginn (kein freier Termin an diesem Tag), obwohl die Einheit sonst Uhrzeiten hat: sagen – ohne Beginn öffnet sich die Sitzung für die Klasse nie
    const timed = u.rows.some((r) => r.date && r.time), startless = (r) => timed && !!r.date && !r.time && u.rows.some((x) => x.uid === r.uid && x.date === r.date && !x.time);
    const sbs = normalizeParams(u.params).schoolBreaks || [];
    const freeOn = (d) => (d ? sbs.find((b) => d >= b.from && d <= b.to) || null : null);
    const tbody = h("tbody", { role: "rowgroup" }), order = h("div", { role: "status" });
    // laufen die Termine nicht der Reihe nach, sagt es ein Hinweis über der Tabelle (docs/umbau/DATENMODELL.md 5.4)
    let late = 0;   // Ein Statusbereich liest jede Änderung vor: nur neu schreiben, wenn sich die Stunde ändert
    const paintOrder = () => { const n = outOfOrder(rows); if (n === late) return; late = n; clear(order).append(...nn(n ? h("p", { class: "notice warn unit-order", text: "Die Termine laufen nicht der Reihe nach: Stunde " + n + " liegt früher als eine Stunde vor ihr." +
      (rows.some((r) => !lessonBegun(lessonByRow.get(r.uid))) ? " Mit „Termine neu verteilen“ bekommen die Stunden, die noch nicht begonnen haben, ihre Termine wieder der Reihe nach." : "") }) : null)); };
    /* Über der Tabelle (Umbau 3.H3): offene Stunden, die Reihenfolge in Politik und Wirtschaft und eine fehlende Liste – nur bei einer Änderung neu schreiben (Statusbereich) */
    const komp = h("div", { class: "unit-komp", role: "status" }); let kompSeen = "";
    const paintKomp = () => {
      if (gs) return;
      const open = rows.filter((r) => !r.kompetenz).length, names = areaNames(), warns = u.subject === "powi" ? kompetenzFolge(rows, names) : [], none = !!areas && !names.length;
      const now = JSON.stringify([open, warns, none]);
      if (now === kompSeen) return;
      kompSeen = now;
      clear(komp).append(...nn(
        open ? h("p", { class: "small muted unit-komp-open", text: open === 1 ? "1 Stunde hat noch keine Kompetenz." : open + " Stunden haben noch keine Kompetenz." }) : null,
        warns.map((w) => h("p", { class: "notice warn", text: w })),
        none ? h("p", { class: "notice" }, "Für " + subjectName(u.subject) + " sind noch keine Kompetenzbereiche hinterlegt. ", h("a", { href: "#/lk/grundlagen/" + u.subject, text: "Zu den Planungsgrundlagen" })) : null));
    };
    const schemaCompetence = (n, k) => document.querySelectorAll('.unit-schema .lp-komp[data-n="' + n + '"]').forEach((el) => { clear(el).append(...nn(...competenceParts(k))); });
    /* Zelle „Kompetenz“: Auswahl aus den geltenden Bereichen (ein nicht mehr gelisteter bleibt wählbar) und der freiwillige Satz. Ohne Bereich gibt es keinen Satz */
    const competenceCell = (r, n) => {
      const names = areaNames(), current = r.kompetenz ? r.kompetenz.bereich : "", listed = current ? names.find((x) => sameName(x, current)) : "";
      let sentence = r.kompetenz ? r.kompetenz.text : "";
      const id = "ut-kt" + (++fieldNo);
      const text = h("textarea", { id, rows: "2", maxlength: String(COMPETENCE_LIMITS.text), value: sentence, disabled: current ? null : true, "aria-label": "Was können die Schüler:innen danach? (freiwillig), Stunde " + n,
        oninput: (e) => { sentence = e.target.value; r.kompetenz = { bereich: r.kompetenz.bereich, text: sentence }; markDirty(); schemaCompetence(n, r.kompetenz); } });
      // null leert die gespeicherte; ohne Angabe bliebe sie stehen
      const choose = h("select", { class: "ut-komp-sel", "aria-label": "Kompetenz Stunde " + n, onchange: (e) => { const v = e.target.value; r.kompetenz = v ? { bereich: v, text: sentence } : null; text.disabled = !v; changed(); } },
        h("option", { value: "" }, "– noch offen –"),
        names.map((x) => h("option", { value: x, selected: x === listed ? true : null }, x)),
        current && !listed ? h("option", { value: current, selected: true }, current + " (nicht in der Liste)") : null);
      return h("td", { "data-label": "Kompetenz", role: "cell" }, choose, h("label", { class: "ut-kl", for: id }, "Was können die Schüler:innen danach? (freiwillig)"), text);
    };
    const changed = () => { markDirty(); paintOrder(); paintKomp(); paintSchema(); };
    /* Tippen ändert nur die eine Stelle: Baute sich die Seite beim Verlassen eines Feldes neu auf, ginge der Klick verloren, der es verlassen hat (z. B. auf eine Sitzung im Schema) */
    const optionText = (s, k) => (k + 1) + ". " + (s.titel || "").slice(0, 40);
    stepText = (k, titel) => tbody.querySelectorAll("select.ut-step").forEach((el) => { const o = el.querySelectorAll("option")[k + 1]; if (o) o.textContent = optionText({ titel }, k); });
    const schemaText = (n, text) => document.querySelectorAll('.unit-schema .lp-q[data-n="' + n + '"]').forEach((el) => { el.textContent = text; });
    // Stunde löschen: Hat eine neue Stunde beim Verschieben den Termin einer anderen übernommen, rücken die anderen auf ihre Termine zurück (weg fällt der Platz, den sie mitgebracht hat)
    const remove = (i) => {
      const b = places.indexOf(keyOf(rows[i])), p = b >= 0 && rows[i].date && !rows[b].date ? b : i;
      for (const r of rows.slice(Math.min(i, p), Math.max(i, p) + 1)) if (r.uid) moved.add(r.uid);
      rows = dropRow(rows, i, p); places.splice(p, 1);
      paintTable(); changed(); add.focus();
    };
    // Platz tauschen: Datum, Beginn und Dauer bleiben am Platz, nur der Inhalt wandert; der Fokus geht mit der Stunde
    const BEGUN = "Eine der beiden Stunden hat schon begonnen.";
    const move = (i, j) => {
      // hat eine der beiden begonnen, während die Seite offen war, bleibt alles stehen
      if (!canSwap(rows, i, j, u.lessons)) { paintTable(); tbody.querySelectorAll('input[type="date"]')[i].focus(); return toast(BEGUN, "err"); }
      for (const k of [i, j]) moved.add(rows[k].uid);
      rows = swapRows(rows, i, j);
      paintTable(); changed();
      const up = tbody.querySelectorAll("button.ut-up")[j], down = tbody.querySelectorAll("button.ut-down")[j], el = [j < i ? up : down, j < i ? down : up].find((b) => b && !b.disabled);
      if (el) el.focus();
    };
    const arrow = (i, j, dir, text) => h("button", { class: "btn small ghost iconbtn ut-" + dir, type: "button", "aria-label": "Stunde " + (i + 1) + " nach " + text, disabled: canSwap(rows, i, j, u.lessons) ? null : true,
      title: rows[j] && !canSwap(rows, i, j, u.lessons) ? BEGUN : null, onclick: () => move(i, j) }, icon(dir));
    paintTable = () => {
      const steps = plan.schritte || [];
      clear(tbody);
      rows.forEach((r, i) => {
        const l = lessonByRow.get(r.uid), n = rowNumber(rows, r), none = h("div");
        let start = null;   // Beginn, solange das Datum geleert ist
        const paintNone = () => clear(none).append(...nn(r.date ? null : h("span", { class: "badge", text: "ohne Termin" })));
        paintNone();
        tbody.append(h("tr", { role: "row" },
          h("td", { class: "small", "data-label": "Stunde", role: "cell" }, h("strong", { text: String(n) }), h("br"), h("input", { type: "date", value: r.date || "", "aria-label": "Datum Stunde " + n, style: { maxWidth: "10.5rem", fontSize: ".85rem" }, onchange: (e) => {
              const el = e.target, v = el.value || null, before = r.date;
              // ein neues Datum nie an einem unterrichtsfreien Tag der Schule (Nachtrag 24) – sofort sagen, der Server prüft noch einmal
              const msg = v && v !== before && all ? freeDateError(v, all.freeDays, u.subject) : null;
              if (msg) { el.value = before || ""; toast("Stunde " + n + ": " + msg, "err", 9000); return; }
              // ohne Datum gibt es auch keinen Beginn; mit einem neuen Datum gilt der bisherige wieder, wie beim direkten Ändern
              if (!v) { start = r.time || start; r.time = null; } else if (!r.time) r.time = start;
              r.date = v;
              paintNone(); changed();
            } }),
            none,
            startless(r) ? h("div", { class: "small warnc ut-start", text: "ohne Beginn" + (l ? " – bitte in der Sitzung eintragen" : "") }) : null,
            freeOn(r.date) ? h("div", { class: "small fd-row" }, "Liegt auf einem unterrichtsfreien Tag (" + freeOn(r.date).label + ")") : null,
            h("div", { class: "muted", text: r.minutes ? r.minutes + " min" : "" })),
          h("td", { "data-label": "Stundenfrage", role: "cell" }, h("textarea", { rows: "3", value: r.stundenfrage, "aria-label": "Stundenfrage " + n, oninput: (e) => { r.stundenfrage = e.target.value; markDirty(); schemaText(n, questionText(r, l)); } })),
          h("td", { "data-label": "Grober Stundenablauf", role: "cell" }, h("textarea", { rows: "4", value: r.ablauf.map((a) => "- " + a).join("\n"), "aria-label": "Ablauf " + n, oninput: (e) => { r.ablauf = e.target.value.split("\n").map((x) => x.replace(/^\s*[-•*]\s*/, "").trim()).filter(Boolean); markDirty(); } })),
          h("td", { "data-label": "Lernschritt", role: "cell" }, h("select", { class: "ut-step", "aria-label": "Lernschritt " + n, onchange: (e) => { r.schritt = e.target.value === "" ? null : Number(e.target.value); changed(); } },
            h("option", { value: "" }, "–"), steps.map((s, k) => h("option", { value: k, selected: r.schritt === k ? true : null }, optionText(s, k))))),
          gs ? null : competenceCell(r, n),
          h("td", { class: "small", "data-label": "Sitzung", role: "cell" }, l ? h("a", { class: "btn small", href: "#/lk/s/" + l.id, onclick: openSession }, "Sitzung öffnen") : h("span", { class: "muted", text: "noch keine Sitzung" }),
            pendFor(r.uid) ? h("div", null, h("span", { class: "badge", title: "Den Inhalt bekommt die Sitzung beim Anlegen (aus der geladenen Datei)", text: l ? "Inhalt aus Datei steht aus" : "Inhalt aus Datei" })) : null,
            h("div", { class: "row", style: { marginTop: ".3rem" } }, arrow(i, i - 1, "up", "oben"), arrow(i, i + 1, "down", "unten"),
              l ? null : h("button", { class: "btn small ghost iconbtn", type: "button", "aria-label": "Stunde " + n + " löschen", onclick: () => remove(i) }, icon("x"))))));
      });
    };
    const add = h("button", { class: "btn small", type: "button", onclick: () => {
      const r = { uid: "", neu: "neu" + ++added, stundenfrage: "", ablauf: [], schritt: null, date: null, minutes: null };
      rows.push(r); places.push(keyOf(r)); paintTable(); changed();
    } }, "+ Stunde");
    paintTable(); paintOrder(); paintKomp();
    const columns = ["Stunde", "Stundenfrage", "Grober Stundenablauf", "Lernschritt", ...(gs ? [] : ["Kompetenz"]), "Sitzung"];
    return h("section", { class: "card" }, h("div", { class: "section-title" }, h("h2", { text: "Ablauf der Unterrichtseinheit" }), saveState), order, gs ? null : komp,
      h("div", { class: "table-wrap" + (gs ? "" : " komp") }, h("table", { class: "unit-table" + (gs ? "" : " komp"), role: "table" }, h("thead", { role: "rowgroup" }, h("tr", { role: "row" }, columns.map((t) => h("th", { text: t, role: "columnheader" })))), tbody)),
      h("div", { class: "row between", style: { marginTop: ".6rem" } },
        h("div", { class: "row" }, add,
          h("button", { class: "btn small", type: "button", title: "Termine der Rahmendaten der Reihe nach neu zuordnen", onclick: (e) => busy(e.currentTarget, () => save(true)) }, "Termine neu verteilen")),
        h("button", { class: "btn primary", type: "button", onclick: (e) => busy(e.currentTarget, () => save(false)) }, "Änderungen speichern")),
      gs ? cancelledList() : null,
      h("p", { class: "hint", text: "Spalte 1: Stundenfrage, Spalte 2: grober Ablauf in Stichpunkten (eine Zeile = ein Stichpunkt). Mit den Pfeilen tauschen zwei Stunden ihren Platz; die Termine bleiben dabei stehen. Was schon begonnen hat, lässt sich nicht verschieben. Die Einheit bleibt das ganze Schuljahr über änderbar; Abweichungen aus der Stundenplanung landen hier." }));
  }
  // Grundschule: ausgefallene Termine (Ausfall-Einträge) unter der Tabelle
  function cancelledList() {
    const ph = u.lessons.filter((l) => l.cancelled).sort((a, b) => ((a.date || "") < (b.date || "") ? -1 : 1));
    if (!ph.length) return null;
    return h("ul", { class: "small unit-cancelled", "aria-label": "Ausgefallene Termine" }, ph.map((l) => h("li", null,
      h("a", { href: "#/lk/s/" + l.id, onclick: openSession, text: "Ausgefallen: " + (l.date ? fmtDay(l.date) : "ohne Termin") }))));
  }
  async function save(redistribute) {
    /* Eine leere Stunde speichert der Server nicht. Ohne Termin und ohne Sitzung darf sie wegfallen; sonst nähme sie einen Termin mit, der zu einer anderen Stunde gehören kann, oder ihre
       Sitzung stünde ohne Stunde da: erst nachfragen */
    const blank = rows.findIndex((r) => !String(r.stundenfrage || "").trim() && !r.ablauf.length && (r.date || (r.uid && u.lessons.some((l) => l.row === r.uid))));
    if (blank >= 0) {
      const has = !!rows[blank].uid && u.lessons.some((l) => l.row === rows[blank].uid);
      toast("Stunde " + (blank + 1) + " ist noch leer. Bitte eine Stundenfrage eintragen" + (has ? "." : " oder die Stunde löschen."), "err", 9000);
      const el = main.querySelector('[aria-label="Stundenfrage ' + (blank + 1) + '"]'); if (el) el.focus();
      return;
    }
    // hat eine verschobene Stunde begonnen, bevor gespeichert ist, bleibt ihre Sitzung, wo sie war
    const k = keepBegun(rows, u.rows, moved, u.lessons);
    if (k.back.length) { rows = k.rows; paintTable(); paintSchema(); }
    // leere Lernschritte speichert der Server nicht – die Stunden ziehen dabei mit (dropEmptySteps)
    const d = dropEmptySteps(plan.schritte, rows);
    try {
      take((await tapi("PATCH", "/api/teacher/units/" + id, { body: { plan: { ...plan, schritte: d.schritte }, rows: d.rows.map(({ neu, ...x }, i) => ({ ...x, uid: x.uid || undefined, ...(openPlace(i) ? { platz: true } : {}) })), baseVersion: u.version, assignDates: !!redistribute } })).unit);
      toast("Einheit gespeichert.", "ok"); paint();
    } catch (e) { if (e.status === 409) await conflict(); else errToast(e); }
    if (k.back.length) toast(k.back.map((n) => "Stunde " + n).join(" und ") + (k.back.length > 1 ? " haben inzwischen begonnen und behalten" : " hat inzwischen begonnen und behält") + " ihren Termin.", "", 9000);
  }

  /* Festlegen und Sitzungen anlegen */
  function finishCard() {
    // Stunden ohne Termin (z. B. nach einer Krankmeldung) bekommen noch keine Sitzung
    const missing = rows.filter((r) => !u.lessons.some((l) => l.row === r.uid)), open = missing.filter((r) => r.date).length, undated = missing.length - open, waiting = pendOpen().length;
    const fromFile = missing.filter((r) => r.date && pendFor(r.uid)).length;
    return h("section", { class: "card" }, h("h2", { text: "Einheit festlegen und Sitzungen anlegen" }),
      h("p", { class: "small", text: open ? "Legt für " + open + " Stunde(n) eine Sitzung mit Datum und Dauer an. Erst danach beginnt die Planung der einzelnen Stunden; die Stundenfrage wird zum Titel der Sitzung." +
        (fromFile ? " " + fromFile + " davon bekommen gleich ihren Inhalt aus der geladenen Datei (" + (gs ? GS_CONTENT : "Materialien, Präsentation, Planungsverlauf, Hausaufgabe") + " – Datumsangaben angepasst)." : "")
        : undated ? undated + " Stunde(n) haben noch keinen Termin – dafür entsteht noch keine Sitzung. Bitte in der Tabelle ein Datum eintragen und speichern oder „Termine neu verteilen“."
        : rows.length ? "Zu allen Stunden gibt es eine Sitzung." : "Die Einheit hat noch keine Stunden." }),
      h("div", { class: "row" },
        h("button", { class: "btn primary", type: "button", disabled: open && !filling ? null : true, onclick: (e) => busy(e.currentTarget, async () => {
          if (dirty) { await save(false); if (dirty) return; }   // nicht gespeichert (Meldung steht da): erst das klären
          let r;
          try {
            r = await tapi("POST", "/api/teacher/units/" + id + "/sessions"); toast(r.created + " Sitzung(en) angelegt.", "ok");
            if (r.skipped) toast(r.skipped + " Stunde(n) ohne Termin – dafür entsteht noch keine Sitzung.", "", 8000);
            follow(r.unit);
          }
          catch (err) { errToast(err); return; }
          if (pendOpen().length) await fillSessions();
        }) }, "Einheit festlegen und Sitzungen anlegen"),
        waiting && !open ? h("button", { class: "btn", type: "button", disabled: filling ? true : null, onclick: () => fillSessions() }, "Gesicherte Inhalte in " + waiting + " Sitzung" + (waiting === 1 ? "" : "en") + " übernehmen") : null,
        // Ausfall-Einträge (Grundschule) hindern das Löschen nicht – sie gehen mit der Einheit (wie auf dem Server, Abschlussprüfung F16)
        u.lessons.some((l) => !l.cancelled) ? null : h("button", { class: "btn danger", type: "button", onclick: async () => {
          const gone = u.lessons.length;
          // wie beim Löschen eines einzelnen Ausfall-Eintrags: sein Elternlink gilt danach nicht mehr
          if (!(await confirmDialog("Einheit löschen", "Diese Einheit mit Plan und Tabelle löschen?" + (gone === 1
            ? " Der Ausfall-Eintrag dieser Einheit wird ebenfalls gelöscht; der Elternlink des ausgefallenen Termins funktioniert danach nicht mehr."
            : gone ? " Die " + gone + " Ausfall-Einträge dieser Einheit werden ebenfalls gelöscht; die Elternlinks der ausgefallenen Termine funktionieren danach nicht mehr." : ""), "Löschen", true))) return;
          try { await tapi("DELETE", "/api/teacher/units/" + id); go(classPath(u)); } catch (e) { errToast(e); }
        } }, "Einheit löschen")));
  }

  /* Einheit als Datei: herunterladen (Einheit + Sitzungen) und in eine Einheit ohne Sitzungen laden – auch in der Grundschule (Nachtrag 55; nur Einheiten der Grundschule) */
  function ioCard() {
    const state = h("span", { class: "save-state", role: "status" }), locked = u.lessons.length > 0;
    const dl = h("button", { class: "btn", type: "button", onclick: (e) => busy(e.currentTarget, () => exportUnit(state), "Stelle die Datei zusammen …") }, icon("download"), "Einheit als Datei herunterladen");
    const ld = h("button", { class: "btn", type: "button", disabled: locked || filling ? true : null, "aria-describedby": "uio-hint", onclick: () => unitInput.click() }, icon("up"), "Einheit aus Datei laden");
    return h("section", { class: "card sessionio unitio", id: "unitio" }, h("div", { class: "section-title" }, h("h2", { text: "Einheit als Datei" }), state),
      h("p", { class: "small", text: gs
        ? "Eine Datei mit der ganzen Einheit: Leupold-Schema und Ablauf und – je Sitzung ein Ordner, in der Reihenfolge der Einheit nummeriert – die Sitzungsdateien mit Verlaufsplan, Inhalt und Hinweis für die Eltern, Hausaufgabe, Zusammenfassung und Kurzplan für die Lehrkraft, Gegenständen zum Mitbringen, PDFs, Bildkarten samt Erzähltexten und Druckliste. So lässt sich eine Einheit in einem anderen Kurs oder im nächsten Schuljahr wiederverwenden und leicht abändern."
        : "Eine Datei mit der ganzen Einheit: Leupold-Schema und Ablauf und – je Sitzung ein Ordner, in der Reihenfolge der Einheit nummeriert – die Sitzungsdateien mit Planung, Schulportal-Eintrag, Hausaufgabe, Zusammenfassung für die Lehrkraft, Gegenständen zum Mitbringen, Planungsverlauf, Materialien, Präsentation, Druckliste und Feibeitsblättern (als Entwürfe). So lässt sich eine Einheit in einer anderen Lerngruppe oder im nächsten Schuljahr wiederverwenden und leicht abändern." }),
      h("div", { class: "row" }, dl, ld, unitInput),
      h("p", { class: "hint", id: "uio-hint", text: locked
        ? "Laden geht nur in eine Einheit, zu der es noch keine Sitzungen gibt – legen Sie dafür " + (gs ? "auf der Seite des Kurses eine neue Einheit an („Neue Unterrichtseinheit planen“)." : "auf der Seite der Klasse eine neue Einheit an („Neue Unterrichtseinheit planen“).")
        : "Beim Laden bleiben die Rahmendaten dieser Einheit, die Termine verteilt Unterricks neu. Die gesicherten Sitzungen warten auf diesem Gerät, bis Sie „Einheit festlegen und Sitzungen anlegen“ wählen – dann bekommt jede Sitzung ihren Inhalt, mit angepassten Datumsangaben. Geladen werden kann auch nur die Einheitsdatei (.json) aus einer Sicherung." +
          (gs ? " Laden lassen sich hier nur Einheiten der Grundschule; der Zwischenstopp einer gehaltenen Stunde kommt nicht mit." : "") }));
  }
  async function exportUnit(state) {
    if (unsaved()) {
      if (!(await confirmDialog("Ungespeicherte Änderungen", "Die Datei enthält den gespeicherten Stand der Einheit. Ihre Änderungen jetzt zuerst speichern?", "Speichern"))) return;
      await saveAll();
      if (unsaved()) return;
    }
    try {
      const B = await lazy(import("./backup.js")), full = (await tapi("GET", "/api/teacher/units/" + id)).unit;
      const r = await B.buildUnitZip(full, { onStep: (m) => stateLine(state, m) });
      downloadBlob(r.blob, r.name, 10 * 60e3);
      stateLine(state, "Heruntergeladen: " + r.name + " (" + fmtBytes(r.blob.size) + ", " + r.sessions + " Sitzung" + (r.sessions === 1 ? "" : "en") + ")", "ok");
      if (r.notes.length) toast(r.notes.slice(0, 6).join(" "), "", 9000);
    } catch (e) { stateLine(state, ""); errToast(e); }
  }
  async function importUnit(file) {
    if (u.lessons.length) { toast("Zu dieser Einheit gibt es schon Sitzungen – bitte eine neue Einheit anlegen und die Datei dort laden.", "err"); return; }
    let B, r;
    // eine Einheit der anderen Schulform lehnt readUnitFile mit einer klaren Meldung ab (Nachtrag 55)
    try { B = await lazy(import("./backup.js")); r = await B.readUnitFile(file, { subject: u.subject }); } catch (e) { errToast(e); return; }
    const x = r.unit, n = x.rows.length, withS = r.sessions.filter(Boolean).length, ls = lessonSlots(computeSlots(u.params));
    const had = rows.length || (plan.lernaufgabe || "").trim() || (plan.schritte || []).length;
    // Lerngruppe der Datei und dieser Einheit: Klasse am Gymnasium, Kurzname des Kurses in der Grundschule
    const srcGroup = gs ? x.source.course || "" : x.source.klass ? classShort(x.source.klass) : "", ownGroup = gs ? (gsc ? gsc.short : "Kurs") : classShort(u.klass);
    const warn = [!gs && x.source.subject && x.source.subject !== u.subject ? "Die Einheit stammt aus " + subjectName(x.source.subject) + ", diese Einheit gehört zu " + subjectName(u.subject) + "." : null,
      r.missing ? r.missing + " Sitzungsdatei" + (r.missing === 1 ? " fehlt" : "en fehlen") + " in der ZIP-Datei – diese Sitzungen bleiben leer." : null,
      !ls.length ? "Für diese Einheit gibt es noch keine Termine: Tragen Sie danach die Rahmendaten ein und wählen Sie „Termine neu verteilen“." : ls.length < n ? "Es gibt nur " + ls.length + " Termine für " + n + " Stunden – die übrigen Stunden bekommen noch kein Datum." : null].filter(Boolean);
    const ok = await new Promise((resolve) => {
      let done = false;
      modal({ title: "Einheit aus Datei laden?", wide: true, onClose: () => { if (!done) resolve(false); }, body: (el) => el.append(
        h("p", null, "Aus „", h("strong", { text: file.name }), "“: Einheit „" + (x.title || "ohne Titel") + "“" + (srcGroup ? " (" + srcGroup + ")" : "") + " mit " + n + " Stunde" + (n === 1 ? "" : "n") + "."),
        h("ul", { class: "small" },
          h("li", { text: "Titel, Leupold-Schema und Ablauf ersetzen den bisherigen Stand dieser Einheit" + (had ? " – Ihr bisheriger Plan geht dabei verloren." : ".") }),
          h("li", { text: "Die Rahmendaten dieser Einheit bleiben (" + ownGroup + "); Unterricks verteilt die Termine neu" + (ls.length ? " (" + ls.length + " Termine verfügbar)." : ".") }),
          h("li", { text: withS ? withS + " gesicherte Sitzung" + (withS === 1 ? "" : "en") + ": Ihren Inhalt (" + (gs ? GS_CONTENT : "Planung, Materialien, Präsentation, Planungsverlauf, Hausaufgabe, Feibeitsblatt-Entwürfe") + ") bekommen die Sitzungen beim „Einheit festlegen und Sitzungen anlegen“, Datumsangaben angepasst." +
              (gs ? " Der Zwischenstopp einer gehaltenen Stunde kommt nicht mit; die PDF-Verweise im Verlaufsplan zeigen danach auf die neuen Dateien." : "") + " Bis dahin liegen die Inhalte nur auf diesem Gerät."
            : r.fromZip ? "Die Datei enthält keine Sitzungen – nur die Planung der Einheit." : "Nur die Einheitsdatei: die Sitzungen lassen sich später einzeln mit „Sitzung aus Datei laden“ übernehmen." })),
        ...warn.map((w) => h("div", { class: "notice warn", text: w }))),
        actions: [{ label: "Abbrechen", onClick: () => { done = true; resolve(false); } }, { label: "Übernehmen", class: "primary", onClick: () => { done = true; resolve(true); } }] });
    });
    if (!ok) return;
    let dropped = 0;   // Kompetenzen, deren Name nicht in der geltenden Liste steht (Umbau 3.H3)
    try {
      let fileRows = x.rows;
      if (!gs && x.rows.some((row) => row.kompetenz)) {
        if (!areas) areas = await loadAreas();
        const names = areaNames();
        ({ rows: fileRows, dropped } = withoutUnlisted(x.rows, names));
      }
      const res = await tapi("PATCH", "/api/teacher/units/" + id, { body: { title: x.title || u.title, plan: x.plan, rows: fileRows, assignDates: true, baseVersion: u.version } });
      take(res.unit);
      titleEl.value = u.title || "";   // die Datei bringt ihren Titel mit; andere ungespeicherte Rahmendaten bleiben stehen
    } catch (e) {
      if (e.status === 409) toast("Die Einheit wurde inzwischen an anderer Stelle geändert. Bitte die Seite neu laden und die Datei erneut wählen.", "err");
      else errToast(e);
      return;
    }
    let note = "";
    if (withS) {
      const rec = { unitId: id, file: file.name, at: Date.now(), rows: {} };
      if (u.rows.length === n) r.sessions.forEach((b, i) => { if (b) rec.rows[u.rows[i].uid] = new Blob([b], { type: "application/zip" }); });
      if (Object.keys(rec.rows).length) {
        try { await B.savePending(rec); } catch { note = " Die Sitzungsinhalte ließen sich auf diesem Gerät nicht zwischenspeichern – bitte die Seite nicht neu laden, bevor die Sitzungen angelegt sind."; }
        pend = rec;
      }
    }
    paint();
    const lost = droppedNote(dropped);
    toast("Einheit „" + (u.title || "ohne Titel") + "“ übernommen." + (pend ? " Die gesicherten Sitzungen bekommen ihren Inhalt beim Anlegen der Sitzungen." : "") + lost + note, note ? "err" : "ok", note || lost ? 12000 : 6000);
  }
  /* Gesicherte Inhalte in die angelegten Sitzungen übernehmen (Fortschritt im Dialog; Seite bitte offen lassen) */
  async function fillSessions() {
    if (filling || !pend) return;
    const todo = pendOpen();
    if (!todo.length) return;
    filling = true; paint();
    const status = h("p", { role: "status", text: "Bereite vor …" }), bar = h("i");
    const dlg = modal({ title: "Inhalte werden übernommen", body: (el) => el.append(status, h("div", { class: "progress" }, bar), h("p", { class: "hint", text: "Bitte lassen Sie diese Seite geöffnet – Präsentationen werden dabei neu in Folien umgewandelt." })) });
    const guard = (e) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", guard);
    let report = null;
    try {
      const B = await lazy(import("./backup.js"));
      let k = 0;
      report = await B.applyPending(id, todo.map((l) => ({ id: l.id, row: l.row, date: l.date || null, title: l.title })), pend, { onStep: (m) => { status.textContent = m; const n = Number((/^Sitzung (\d+) von/.exec(m) || [])[1]); if (n && n !== k) { k = n; bar.style.width = Math.round(((n - 1) / todo.length) * 100) + "%"; } } });
      pend = await B.loadPending(id);
    } catch (e) { errToast(e); }
    finally { window.removeEventListener("beforeunload", guard); filling = false; dlg.close(); }
    const nu = await tapi("GET", "/api/teacher/units/" + id).then((r) => r.unit, () => null);
    if (nu) follow(nu); else paint();
    if (!report) return;
    const list = (title, xs) => (xs.length ? [h("h3", { text: title }), h("ul", { class: "small" }, xs.slice(0, 30).map((x) => h("li", { text: x })))] : []);
    modal({ title: "Sitzungen gefüllt", wide: true, body: (el) => el.append(
      h("p", { class: "small", text: report.done + " von " + todo.length + " Sitzungen haben ihren gesicherten Inhalt bekommen." + (report.drafts ? " " + report.drafts + " Feibeitsblatt-Entwürfe – mit „Feibeitsblatt jetzt anlegen“ bekommt jedes Blatt in seiner Sitzung einen neuen Code für diese Lerngruppe." : "") +
        // Grundschule (Nachtrag 55): Kartenbilder und noch nicht gedruckte Gestaltungen entstehen erst danach; der Zwischenstopp bleibt in der alten Stunde
        (report.gs ? " Die Bilder der Bildkarten erstellt Unterricks beim nächsten Öffnen der Sitzungen bzw. der Startseite; gestaltetes Material ohne gedruckte PDF druckt es dabei nach." +
          (report.stops ? " Den Zwischenstopp der gehaltenen Stunde" + (report.stops === 1 ? "" : "n") + " hat Unterricks nicht übernommen." : "") : "") }),
      ...list("Nicht übernommen", report.failed), ...list("Angepasste Datumsangaben", report.replaced), ...list("Bitte prüfen: weitere Datumsangaben", report.unknown),
      ...list("Dateien, die fehlen", report.missing), ...list("Hinweise", report.notes)),
      actions: [{ label: "Fertig", class: "primary" }] });
  }

  paint();
  // Ergebnisse von Claude (Connector) beim Zurückkehren übernehmen, wenn an Schema und Tabelle nichts ungespeichert ist. Ungespeicherte Rahmendaten bleiben dabei stehen – sind die
  // gespeicherten inzwischen andere, kommt nichts Neues (dann fragt das Speichern nach)
  const free = (r) => !dirty && (!framed || frameOf(r) === frameOf(u));
  const onVis = async () => {
    if (document.visibilityState === "visible") share.refresh();   // von Claude gespeicherte Absätze (ändern die Einheit nicht)
    if (document.visibilityState !== "visible" || dirty) return;
    try { const r = (await tapi("GET", "/api/teacher/units/" + id)).unit; if (r.version !== u.version && free(r)) { take(r); paint(); toast("Die Einheit wurde aktualisiert" + (u.source === "claude" ? " (von Claude)." : "."), "ok"); } } catch {}
  };
  document.addEventListener("visibilitychange", onVis);
  // Schließen oder neu laden mit ungespeicherten Änderungen: Der Browser fragt nach, und ein Update wartet damit (update.js)
  const beforeUnload = (e) => { if (unsaved()) { e.preventDefault(); e.returnValue = ""; } };
  window.addEventListener("beforeunload", beforeUnload);
  onLeave(() => { document.removeEventListener("visibilitychange", onVis); window.removeEventListener("beforeunload", beforeUnload); });
}
