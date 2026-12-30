// gssession.js – Sitzungsseite der Grundschule (Lehrkraft; Wunsch der Lehrkraft vom 12.11.2026): ganz oben der Verlaufsplan (fest angezeigt,
// „Bearbeiten“, die PDF-Dateien gelb markiert an der Stelle, an der sie benutzt werden, Zwischenstopp per Dialog und Kontextmenü), darunter
// Einordnung in die Einheit, „Stunde mit Claude planen“, der Materialkasten (für die Kinder / nur für Sie) mit dem Hinweis, was Eltern sehen,
// die Druckliste, „Inhalt der Unterrichtsstunde“ und „Hausaufgabe“, ganz unten die Elternansicht (Sitzungslink, Ausprobieren, Hinweis der
// Lehrkraft). Keine Live-Präsentation, kein Schulportal-Eintrag, kein Sitzungscode, keine Feibeitsblätter, kein Planungschat.
// Ganz unten im Raster „Sitzung als Datei“ (Nachtrag 55): herunterladen und eine gesicherte Grundschul-Sitzung in diese Sitzung laden (sessionio.js).
import { h, clear, nn, toast, errToast, modal, confirmDialog, copyText, fmtTime, icon, pageHead, stateLine, busy, downloadBlob } from "./ui.js";
import { render, go, onLeave } from "./app.js";
import { tapi, teacherBar, teacherFoot } from "./teacher.js";
import { fmtDay, classPath, insertStop, removeStops, hasStop, isStopLine, parsePlanMarkup, parentMaterial, parentOpensAt, pdfRef, lessonTimes, fmtClockBerlin, TEACHER_SUMMARY_TITLE, CARD_PRINT, printCourse, GS_SUBJECT } from "./shared.js";
import { unitContext, rowNumber } from "./planning.js";
import { claudeGsLessonPrompt, gsChatName, CONC_TITLE, CONC_PRINT } from "./gsplanning.js";
import { claudeHandoff } from "./claude.js";
import { leupoldView } from "./units.js";
import { paintPlanPreview, planRunsNodes, contextMenu, prevStopCard, stopNextHint, prevStopShown, prevStopAfterSave, keepFocusOn, removeKeepingView } from "./portalview.js";
import { renderMarkdown } from "./markdown.js";
import { materialBox } from "./materialbox.js";
import { cardsCard } from "./cards.js";
import { reviseBox } from "./grundschule.js";
import { summaryCard } from "./tsummary.js";
import { bringCard } from "./bringcard.js";
import { freeDateMessage } from "./freedays.js";
import { lazy } from "./update.js";
import { inClassToggle, forgetInClass } from "./inclassbar.js";
import { lessonDocsCard } from "./lessondocs.js";
import { trashNote } from "./trashnote.js";   // Nachtrag 74: was Claude aus dieser Sitzung gelöscht hat

const isPdf = (f) => !!f && f.kind === "file" && f.mime === "application/pdf" && f.area !== "archive" && f.area !== "presentation";
const NOT_YET = "„Diese Unterrichtssitzung hat noch nicht stattgefunden.“";
// „Dienstag, 10.11.2026, 08:45 Uhr“ (Schulzeit Europe/Berlin)
const longWhen = (ms) => new Date(ms).toLocaleDateString("de-DE", { weekday: "long", day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Berlin" }) + ", " + fmtClockBerlin(ms) + " Uhr";
const SOURCE = { claude: "von Claude", lehrkraft: "von Ihnen", ki: "von der KI" };

/* Textfeld mit automatischem Speichern (PATCH key) – nie überschreiben, solange es bearbeitet wird */
function autoSave(id, L, el, key, lessonKey, stateEl, onSaved) {
  let t = null;
  const save = async () => {
    clearTimeout(t); t = null;
    try { const r = await tapi("PATCH", "/api/teacher/lessons/" + id, { body: { [key]: el.value } }); L()[lessonKey] = r.lesson[lessonKey]; if (lessonKey === "homework") L().nextDate = r.lesson.nextDate; stateLine(stateEl, "Gespeichert", "ok"); if (onSaved) onSaved(); }
    catch (e) { stateLine(stateEl, e.message, "err"); }
  };
  el.addEventListener("input", () => { stateLine(stateEl, "…"); clearTimeout(t); t = setTimeout(save, 900); });
  el.addEventListener("blur", () => { if (el.value !== (L()[lessonKey] || "")) save(); });
  // flush: ein wartendes Speichern sofort – abwartbar (Sitzung aus Datei laden: sonst überschriebe es danach die geladenen Texte)
  return { dirty: () => !!t || el.value !== (L()[lessonKey] || ""), flush: () => (t ? save() : Promise.resolve()) };
}
/* Karte „Elternansicht“ (Sitzung und Ausfall-Eintrag): Sitzungslink kopieren, Elternansicht ausprobieren, Hinweis der Lehrkraft, Link erneuern.
   Der Link wird beim Aufbau schon geholt, damit das Kopieren im Klick selbst geschieht (Safari erlaubt die Zwischenablage nur dort) – und beim
   Zurückkehren in den Tab neu: In einem anderen Fenster kann er inzwischen erneuert oder (Krankmeldung) dem Ausfall-Eintrag übergeben worden sein. */
function parentsCardDom(id, L, { status, noteState, noteTA }) {
  let linkToken = null, tokenRun = 0, tokenP = null;
  const linkUrl = (t) => location.origin + location.pathname + "#/eltern/" + t;
  const fetchToken = () => {
    const run = ++tokenRun;
    const p = tapi("GET", "/api/teacher/lessons/" + id + "/parent-link").then((r) => { if (run === tokenRun) linkToken = r.token || null; }).catch(() => {})
      .finally(() => { if (tokenP === p) tokenP = null; });
    tokenP = p;
  };
  fetchToken();
  const onBack = () => { if (document.visibilityState === "visible") fetchToken(); };
  document.addEventListener("visibilitychange", onBack); window.addEventListener("focus", onBack);
  onLeave(() => { document.removeEventListener("visibilitychange", onBack); window.removeEventListener("focus", onBack); });
  function linkModal(url) {
    modal({ title: "Sitzungslink für Eltern", body: (el) => {
      const inp = h("input", { id: "gs-link-input", readonly: true, value: url, "aria-describedby": "gs-link-h", onfocus: (e) => e.target.select() });
      el.append(h("div", { class: "field" }, h("label", { for: "gs-link-input" }, "Sitzungslink für Eltern"), inp),
        h("p", { class: "hint", id: "gs-link-h", text: "Die Zwischenablage ließ sich nicht verwenden. Der Link ist markiert – kopieren Sie ihn mit Strg+C (Mac: ⌘+C) bzw. lange drücken und „Kopieren“." }));
      setTimeout(() => { if (!el.contains(document.activeElement)) inp.focus(); inp.select(); }, 40);
    }, actions: [{ label: "Schließen", class: "primary" }] });
  }
  async function copyLink() {
    try {
      if (tokenP) await tokenP;   // wird gerade neu geholt (zurück im Tab): nie den alten Link kopieren
      if (!linkToken) { const r = await tapi("POST", "/api/teacher/lessons/" + id + "/parent-link", { body: {} }); tokenRun++; linkToken = r.token; L().hasParentLink = true; }
      const url = linkUrl(linkToken);
      if (await copyText(url)) toast("Sitzungslink für Eltern kopiert.", "ok"); else linkModal(url);
    } catch (e) { errToast(e); }
  }
  const copyBtn = h("button", { class: "btn primary", type: "button", id: "gs-copy", onclick: copyLink }, icon("link"), "Sitzungslink für Eltern kopieren");
  const renewBtn = h("button", { class: "btn small danger", type: "button", id: "gs-renew", onclick: async () => {
    if (!(await confirmDialog("Link erneuern", "Neuen Link erzeugen? Der bisherige Link funktioniert danach nicht mehr.", "Neuen Link erzeugen", true))) return;
    try {
      const r = await tapi("POST", "/api/teacher/lessons/" + id + "/parent-link", { body: { renew: true } });
      tokenRun++; linkToken = r.token; L().hasParentLink = true;
      toast("Neuer Sitzungslink erzeugt – der bisherige funktioniert nicht mehr. Kopieren Sie ihn mit „Sitzungslink für Eltern kopieren“.", "ok", 8000);
    } catch (e) { errToast(e); }
  } }, "Neuen Link erzeugen");
  return h("section", { class: "card gs-parents", id: "gs-parents", "aria-labelledby": "gs-parents-h" }, h("h2", { id: "gs-parents-h", text: "Elternansicht" }),
    ...status,
    h("div", { class: "row" }, copyBtn,
      h("a", { class: "btn", id: "gs-try", href: "#/lk/eltern/" + id, target: "_blank", rel: "noopener" }, "Elternansicht ausprobieren", h("span", { class: "sr-only", text: " (öffnet in neuem Tab)" }))),
    h("p", { class: "hint", text: "Wer den Link hat, sieht diese Sitzung und alle vorherigen Sitzungen dieses Kurses im Schuljahr." }),
    h("div", { class: "field" }, h("div", { class: "row between" }, h("label", { for: "gs-note" }, "Hinweis der Lehrkraft (optional)"), noteState), noteTA,
      h("p", { class: "hint", id: "gs-note-h", text: "Erscheint für die Eltern ganz oben in einem roten Feld. Bitte keine Namen von Kindern." })),
    h("details", { class: "gs-renew" }, h("summary", { text: "Link erneuern" }),
      h("p", { class: "small", text: "Ist der Link in falsche Hände geraten? Nach dem Erneuern funktioniert der bisherige Link nicht mehr – die Eltern brauchen dann den neuen." }), renewBtn));
}
const longDay = (iso) => new Date(iso + "T12:00:00Z").toLocaleDateString("de-DE", { weekday: "long", day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });
const shortWhen = (x) => (x && x.date ? fmtDay(x.date).slice(0, 10) + (x.time ? " " + x.time : "") : "ohne Termin");

export async function gsSessionPage(id, d) {
  const main = h("main");
  render(teacherBar("classes"), main, teacherFoot());
  // courseCards/cardPrints (Nachtrag 31b): Bildkarten des Kurses aus anderen Sitzungen und die Druckangaben dieser Sitzung für die, auf die der Verlaufsplan verweist
  const st = { lesson: d.lesson, files: d.files, refFiles: d.refFiles || [], courseCards: d.courseCards || [], cardPrints: d.cardPrints || {}, unit: d.unit, messages: d.messages || [], sheets: [], drafts: [] };
  let box = null;   // Material und Druckliste (weiter unten angelegt – paintPlan läuft womöglich schon vorher)
  const L = () => st.lesson;
  const course = (d.course && d.course.gs) || null, classSize = d.course ? d.course.classSize : null;
  const coursePage = classPath(L());
  const row = () => (st.unit && L().unitRow ? (st.unit.rows || []).find((r) => r.uid === L().unitRow) || null : null);
  // PDF zu einem Verweis: Datei dieser Sitzung, Bildkarten einer anderen Sitzung des Kurses (st.courseCards, Nachtrag 31b – stehen auch auf der Druckliste,
  // also auch gleich nach dem Tippen eines Verweises mit Namen statt „PDF nicht gefunden“, Prüfung; ihr Stand folgt dem Drucken) bzw. verwiesene PDFs (refFiles)
  const fileOf = (fid) => { const f = st.files.find((x) => x.id === fid) || st.courseCards.find((x) => x.id === fid) || st.refFiles.find((x) => x.id === fid); return isPdf(f) ? f : null; };
  const ctx = () => ({ lessonId: id, subject: L().subject, klass: L().klass, course, classSize,
    lesson: { title: L().title, topic: L().topic, durationMin: L().durationMin, date: L().date, startTime: L().startTime, ideas: L().ideas, homework: L().homework },
    materials: st.files.filter((f) => f.area !== "archive" && f.area !== "presentation").map((f) => ({ id: f.id, name: f.name, area: f.area, kind: f.kind, mime: f.mime, text: f.kind === "link" ? f.url || "" : "" })),
    unit: st.unit, row: row(), unitText: st.unit ? unitContext(st.unit, L().unitRow) : "", previousStop: d.previousStop });

  if (L().cancelled) return gsPlaceholderPage(id, d, main, course, coursePage);
  const reload = () => go("#/lk/s/" + id);
  // „Ich bin jetzt im Unterricht“ (Nachtrag 35): die kompakte Ansicht (inclass.js) folgt dem Verlaufsplan („plan“) und dem Material („files“)
  const icOn = { plan: new Set(), files: new Set() };
  const icEmit = (k) => { for (const f of icOn[k]) { try { f(); } catch (e) { console.warn("Ansicht für den Unterricht:", e && e.message); } } };

  /* ======================= Kopf ======================= */
  const heading = h("h1", { text: L().title });
  const subline = h("div", { class: "chips" });
  let tsum = null;   // Zusammenfassung für die Lehrkraft (Nachtrag 21) – entsteht, sobald der Verlaufsplan da ist (ihr Hinweis vergleicht mit ihm)
  const paintSubline = () => {
    if (tsum) tsum.paintHead();   // Kopfzeile folgt Datum und Beginn
    const n = st.unit ? rowNumber(st.unit.rows, L().unitRow) : null;
    clear(subline).append(...nn(n ? h("span", { class: "chip strong", text: "Stunde " + n + " von " + st.unit.rows.length }) : null,
      course ? h("span", { class: "chip", text: course.subjectName }) : null, course ? h("span", { class: "chip", text: course.grade + course.classes.join(""), title: course.gradeText }) : null,
      h("span", { class: "chip", text: L().date ? fmtDay(L().date) + (L().startTime ? ", " + L().startTime : "") : "ohne Termin" }), L().durationMin ? h("span", { class: "chip", text: L().durationMin + " Minuten" }) : null,
      // liegt auf einem unterrichtsfreien Tag der Grundschule (Einstellungen, Nachtrag 24)
      L().freeDay ? h("span", { class: "chip freechip", text: "Liegt auf einem unterrichtsfreien Tag (" + L().freeDay.label + ")" }) : null));
  };
  paintSubline();
  main.append(pageHead({ fach: "gs", title: heading, sub: subline,
    crumbs: [["#/lk/klassen", "Klassen & Unterrichtseinheiten"], [coursePage, course ? course.short : "Kurs"], ...(st.unit ? [["#/lk/u/" + st.unit.id, st.unit.title || "Einheit"]] : []), L().title] }));

  /* ======================= Verlaufsplan (ganz oben) ======================= */
  const plan = { version: L().portalVersion, dirty: false, timer: null, chain: Promise.resolve(), editing: false };
  const ta = h("textarea", { id: "gsplan-text", class: "portal-text", spellcheck: "true", value: L().portal || "" });
  const pv = h("div", { class: "portal-preview gsplan-view", "aria-label": "Verlaufsplan" });
  const empty = h("p", { class: "muted gsplan-empty", text: "Noch kein Verlaufsplan – Claude schreibt ihn beim Planen („Stunde mit Claude planen“), oder Sie tragen ihn mit „Bearbeiten“ ein." });
  const planState = h("span", { class: "save-state", role: "status" });
  const planBody = h("div", { class: "stack" });
  const editBtn = h("button", { class: "btn", type: "button", "aria-expanded": "false", "aria-controls": "gsplan-body" }, icon("edit"), h("span", { text: "Bearbeiten" }));
  const stopBtn = h("button", { class: "btn", type: "button" }, icon("pause"), "Zwischenstopp eintragen …");
  const unstopBtn = h("button", { class: "btn ghost hidden", type: "button" }, "Zwischenstopp entfernen");
  const refBtn = h("button", { class: "btn hidden", type: "button" }, icon("plus"), "PDF-Verweis einfügen …");
  const planInfo = () => (plan.version && L().portalUpdatedAt ? "Version " + plan.version + " · zuletzt " + (SOURCE[L().portalSource] || "gespeichert") + ", " + fmtTime(L().portalUpdatedAt) : "");
  const onPending = () => toast("Diese PDF wird gerade gedruckt – bitte gleich noch einmal.");
  function paintPlan() {
    paintPlanPreview(pv, ta.value, { fileOf, onPending });
    empty.classList.toggle("hidden", !!ta.value.trim() || plan.editing);
    pv.classList.toggle("hidden", !ta.value.trim() && !plan.editing);
    unstopBtn.classList.toggle("hidden", !hasStop(ta.value));
    paintStopNext(); paintParents(); paintSummaryHint();
    if (tsum) tsum.paintNote();
    // ein Verweis auf Bildkarten einer anderen Sitzung kam dazu oder fiel weg (Nachtrag 31b): die Druckliste folgt sofort (nur dann – nicht bei jedem Tastendruck;
    // Änderungen einer einzelnen Zeile trägt die Druckliste selbst nach, ohne Neuaufbau)
    if (box) box.syncRefs();
    icEmit("plan");
  }
  // von außen (eine PDF ist gedruckt, Bildkarten fertig, eine Datei gelöscht oder umbenannt): neu zeichnen, ohne den Fokus eines Verweises
  // in der Vorschau zu verlieren – „(wird gedruckt …)“ verschwindet, sobald die PDF da ist
  function repaintPlan() {
    const a = document.activeElement, links = () => [...pv.querySelectorAll("a")];
    const k = a && a !== pv && pv.contains(a) ? links().indexOf(a) : -1, fid = k >= 0 ? a.dataset.file : null;
    const nth = fid ? links().filter((x) => x.dataset.file === fid).indexOf(a) : -1;
    paintPlan();
    const now = document.activeElement;
    if (k < 0 || (now && now !== document.body && now.isConnected)) return;
    const n = (fid ? links().filter((x) => x.dataset.file === fid)[nth] : null) || links()[k];
    if (n) n.focus({ preventScroll: true });
  }
  function schedulePlan() { plan.dirty = true; if (planState.textContent !== "Ungespeicherte Änderungen …") stateLine(planState, "Ungespeicherte Änderungen …"); clearTimeout(plan.timer); plan.timer = setTimeout(() => flushPlan(), 1200); }
  function setPlanText(t) { ta.value = t; paintPlan(); schedulePlan(); }
  function flushPlan(force) {
    clearTimeout(plan.timer);
    plan.chain = plan.chain.then(async () => {
      if (!plan.dirty && !force) return true;
      const text = ta.value; plan.dirty = false; stateLine(planState, "Speichert …");
      try {
        const r = await tapi("PUT", "/api/teacher/lessons/" + id + "/portal", { body: force ? { text, force: true } : { text, baseVersion: plan.version } });
        plan.version = r.portal.version; Object.assign(L(), { portal: r.portal.text, portalVersion: r.portal.version, portalUpdatedAt: r.portal.updatedAt, portalSource: r.portal.source });
        stateLine(planState, "Gespeichert · " + planInfo(), "ok");
        planSaved(r.portal.updatedAt);
        if (ta.value !== text) schedulePlan();
        return true;
      } catch (e) {
        if (e.status === 409 && e.data && e.data.current) { await planConflict(e.data.current, text); return false; }
        plan.dirty = true; stateLine(planState, "Nicht gespeichert: " + e.message, "err"); return false;
      }
    });
    return plan.chain;
  }
  function planConflict(cur, mine) {
    return new Promise((resolve) => {
      let chosen = false;
      // solange der Dialog offen ist und wenn er ohne Wahl geschlossen wird (Esc, ×, daneben geklickt): Ihre Fassung gilt als ungespeichert – beim
      // Zurückkehren in den Tab (onVis) nie still durch die gespeicherte ersetzen, beim Verlassen der Seite nachfragen
      plan.dirty = true;
      const onClose = () => { if (!chosen) { plan.dirty = true; stateLine(planState, "Nicht gespeichert – Konflikt offen", "err"); } resolve(); };
      modal({ title: "Der Verlaufsplan wurde inzwischen an anderer Stelle geändert", wide: true, onClose,
        body: (el) => el.append(h("p", { text: "Der Verlaufsplan wurde " + (cur.source === "claude" ? "von Claude über den Connector" : "in einem anderen Fenster") + " geändert (Version " + cur.version + "). Welche Fassung soll gelten?" }),
          h("div", { class: "portal-wrap" }, h("div", null, h("h3", { text: "Ihre Fassung" }), h("pre", { class: "portal-preview mono", style: { whiteSpace: "pre-wrap" }, text: mine })),
            h("div", null, h("h3", { text: "Gespeicherte Fassung" }), h("pre", { class: "portal-preview mono", style: { whiteSpace: "pre-wrap" }, text: cur.text })))),
        actions: [
          { label: "Gespeicherte Fassung übernehmen", onClick: () => { chosen = true; ta.value = cur.text; plan.version = cur.version; plan.dirty = false; Object.assign(L(), { portal: cur.text, portalVersion: cur.version, portalUpdatedAt: cur.updatedAt, portalSource: cur.source }); paintPlan(); stateLine(planState, planInfo()); } },
          // plan.version = die gesehene gespeicherte Fassung: ein Speichern, das schon wartet (z. B. beim Verlassen der Seite), fragt nicht noch einmal
          { label: "Meine Fassung speichern", class: "primary", onClick: () => { chosen = true; plan.version = cur.version; plan.dirty = true; flushPlan(true); } },
        ] });
    });
  }
  // Zwischenstopp: im Dialog (Tastatur, iPad), per Rechtsklick auf eine Zeile der Vorschau oder – am iPad – durch Antippen einer Zeile
  // nach dem Eintragen: Hinweis, dass Claude beim Planen der nächsten Sitzung nach dem offenen Teil fragt (Anforderung 13) – bis der Zwischenstopp wieder weg ist
  const stopNext = h("p", { class: "hint stopnext hidden", id: "gs-stop-next" });
  let stopJustSet = false;
  const paintStopNext = () => { if (!hasStop(ta.value)) stopJustSet = false; stopNext.classList.toggle("hidden", !stopJustSet); };
  // note = Vermerk der Stopp-Zeile (Nachtrag 61: „Unterricht hier beenden“ mitten im Vorlesen – „weiter bei Bildkarte 4“)
  const stopAt = (line, note) => {
    stopJustSet = true; clear(stopNext).append(...stopNextHint(d.nextLesson));
    setPlanText(insertStop(ta.value, line, note).text); flushPlan(); toast("Zwischenstopp eingetragen – Eltern sehen nur das Material bis dorthin.", "ok");
  };
  const dropStop = () => { setPlanText(removeStops(ta.value)); flushPlan(); toast("Zwischenstopp entfernt.", "ok"); };
  const linePlain = (ln) => ln.runs.map((r) => (r.file !== undefined ? (fileOf(r.file) || { name: "PDF" }).name : r.text)).join("").trim();
  function stopDialog() {
    const lines = parsePlanMarkup(ta.value), opts = [];
    lines.forEach((ln, i) => { if (ln.type === "p" || ln.type === "li") opts.push({ i, label: (ln.type === "li" ? "• " : "") + (linePlain(ln) || "(Verweis)") }); });
    if (!opts.length) { toast("Der Verlaufsplan ist noch leer – erst danach lässt sich ein Zwischenstopp eintragen.", "err"); return; }
    const stopIdx = lines.findIndex((ln) => ln.type === "stop");
    const pre = Math.max(0, stopIdx >= 0 ? opts.findIndex((o) => o.i > stopIdx) : 0);
    let close = null;
    const apply = () => {
      const sel = list.querySelector("input:checked");
      if (!sel) return false;
      stopAt(Number(sel.value));
      return true;
    };
    const list = h("fieldset", { class: "stoplist" }, h("legend", { text: "Vor welcher Zeile soll der Zwischenstopp stehen?" }),
      opts.map((o, k) => h("label", { class: "checkrow" }, h("input", { type: "radio", name: "gs-stop", value: String(o.i), checked: k === pre ? true : null }), h("span", { text: o.label }))));
    list.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); if (apply() && close) close(); } });
    const m = modal({ title: "Wo haben Sie aufgehört?", wide: true, body: (el) => el.append(
      h("p", { class: "small", text: "Der Zwischenstopp steht vor der ersten Zeile, die nicht mehr geschafft wurde. Eltern sehen nur das Material bis dorthin." }), list),
      actions: [{ label: "Abbrechen" }, { label: "Zwischenstopp eintragen", class: "primary", onClick: () => (apply() ? undefined : false) }] });
    close = m.close;
    const cur = list.querySelector("input:checked"); if (cur) cur.focus();
  }
  function stopMenu(line, x, y) {
    const onStop = isStopLine(ta.value.replace(/\r\n?/g, "\n").split("\n")[line] || "");
    contextMenu(x, y, onStop ? [{ label: "Zwischenstopp entfernen", danger: true, onClick: dropStop }]
      : [{ label: [icon("pause"), "Zwischenstopp einfügen"], onClick: () => stopAt(line) }, ...(hasStop(ta.value) ? [{ label: "Zwischenstopp entfernen", danger: true, onClick: dropStop }] : [])]);
  }
  stopBtn.addEventListener("click", stopDialog);
  // der Knopf verschwindet mit dem letzten Zwischenstopp – der Fokus fiele sonst auf body
  unstopBtn.addEventListener("click", () => {
    dropStop();
    const a = document.activeElement;
    if (unstopBtn.classList.contains("hidden") && (!a || a === document.body || a === unstopBtn)) stopBtn.focus();
  });
  pv.addEventListener("contextmenu", (e) => { const el = e.target.closest("[data-line]"); if (!el || e.shiftKey) return; e.preventDefault(); stopMenu(Number(el.dataset.line), e.clientX, e.clientY); });
  pv.addEventListener("click", (e) => {
    if (!window.matchMedia("(pointer: coarse)").matches || e.target.closest("a, button")) return;
    const el = e.target.closest("[data-line]"); if (el) stopMenu(Number(el.dataset.line), e.clientX, e.clientY);
  });
  ta.addEventListener("input", () => { paintPlan(); schedulePlan(); });
  ta.addEventListener("blur", () => flushPlan());
  ta.addEventListener("contextmenu", (e) => {
    if (e.shiftKey) return;
    e.preventDefault();
    let off = ta.selectionStart || 0;
    try { const cp = document.caretPositionFromPoint && document.caretPositionFromPoint(e.clientX, e.clientY); if (cp && cp.offsetNode === ta) off = cp.offset; } catch {}
    stopMenu(ta.value.slice(0, off).split("\n").length - 1, e.clientX, e.clientY);
  });
  // „PDF-Verweis einfügen …“: PDFs dieser und der vorigen Sitzung an der Schreibmarke
  refBtn.addEventListener("click", () => {
    const own = st.files.filter(isPdf), prev = st.refFiles.filter((f) => f.previous && isPdf(f));
    if (!own.length && !prev.length) { toast("Diese und die vorige Sitzung haben noch keine PDF-Dateien.", "err"); return; }
    const where = { student: "für die Kinder", teacher: "nur für Sie", print: "zum Ausdrucken" };
    const [s0, e0] = [ta.selectionStart, ta.selectionEnd];
    const r = refBtn.getBoundingClientRect();
    contextMenu(r.left, r.bottom + 4, [...own.map((f) => ({ f, label: f.name + " (" + (where[f.area] || "") + ")" })), ...prev.map((f) => ({ f, label: f.name + " (vorige Sitzung)" }))].map(({ f, label }) => ({ label, onClick: () => {
      ta.focus(); ta.setRangeText(pdfRef(f.id), s0, e0, "end"); paintPlan(); schedulePlan();
    } })));
  });
  function setEditing(on) {
    plan.editing = on;
    editBtn.setAttribute("aria-expanded", on ? "true" : "false");
    editBtn.lastChild.textContent = on ? "Fertig" : "Bearbeiten";
    refBtn.classList.toggle("hidden", !on);
    clear(planBody).append(on
      ? h("div", { class: "portal-wrap" }, h("div", null, h("label", { for: "gsplan-text" }, "Verlaufsplan (wird automatisch gespeichert)"), ta),
        h("div", null, h("div", { class: "lp-cap", text: "Vorschau" }), pv))
      : h("div", null, empty, pv));
    paintPlan();
    if (!on) flushPlan();
  }
  editBtn.addEventListener("click", () => { setEditing(!plan.editing); if (plan.editing) ta.focus(); });
  const planCard = h("section", { class: "card gsplan", id: "gsplan", "aria-labelledby": "gsplan-h" },
    h("div", { class: "section-title" }, h("h2", { id: "gsplan-h", text: "Verlaufsplan" }), planState),
    h("div", { id: "gsplan-body" }, planBody),
    h("div", { class: "row gsplan-acts" }, editBtn, stopBtn, unstopBtn, refBtn),
    stopNext,
    h("p", { class: "hint", text: "Gelb markiert: die PDF-Dateien an der Stelle, an der sie benutzt werden – ein Klick öffnet die PDF in einem neuen Tab. Was nach dem Zwischenstopp steht, gilt als nicht geschafft: Eltern sehen nur das Material bis dorthin." }),
    h("details", { class: "box small" }, h("summary", null, "So schreiben Sie den Verlaufsplan"), h("ul", null,
      h("li", { text: "**Text** = fett (z. B. die Phasen: **1) Ankommen im Sitzkreis (5 Min.)**); ~~Text~~ = kursiv, __Text__ = unterstrichen." }),
      h("li", { text: "Zeilen, die mit „- “ beginnen, werden Stichpunkte." }),
      h("li", { text: "[[pdf:…]] ist ein Verweis auf eine PDF-Datei – in der Ansicht steht dort ihr Name (einfügen mit „PDF-Verweis einfügen …“ beim Bearbeiten)." }),
      h("li", { text: "Zwischenstopp: „Zwischenstopp eintragen …“, Rechtsklick auf eine Zeile oder – am iPad – eine Zeile antippen." }))));
  stateLine(planState, planInfo());

  /* ======================= Stundenentwurf, Einheit, Claude ======================= */
  const draftCard = h("div");
  const paintDraft = () => {
    const ms = st.messages.filter((m) => m.role === "assistant" && m.mode === "claude"), m = ms[ms.length - 1];
    clear(draftCard).append(...nn(m ? h("details", { class: "card", id: "gs-entwurf" }, h("summary", null, h("strong", { text: "Ausgearbeiteter Stundenentwurf von Claude" }), h("span", { class: "small muted", text: " · " + fmtTime(m.createdAt) })),
      h("div", { class: "msgbody" }, renderMarkdown(m.content))) : null));
  };
  paintDraft();
  const unitCard = h("section", { class: "card unitbox", id: "gs-unit" });
  function paintUnit() {
    const open = !!unitCard.querySelector("details.unit-schema[open]");   // ein geöffnetes Schema bleibt offen
    clear(unitCard).append(h("div", { class: "section-title" }, h("h2", { text: "Einordnung in die Einheit" }), st.unit ? h("a", { class: "btn small", href: "#/lk/u/" + st.unit.id }, "Einheit öffnen") : null));
    if (!st.unit) { unitCard.append(h("p", { class: "small muted", text: "Diese Sitzung gehört zu keiner Unterrichtseinheit." })); return; }
    const u = st.unit, r = row(), n = rowNumber(u.rows, r), step = r && r.schritt != null ? (u.plan.schritte || [])[r.schritt] : null;
    unitCard.append(...nn(
      r ? h("p", { class: "small" }, h("strong", { text: "Stunde " + n + " von " + u.rows.length }), step ? " · Lernschritt " + (r.schritt + 1) + ": " + step.titel : "") : h("p", { class: "small warnc", text: "Die Zeile dieser Sitzung steht nicht mehr in der Einheit." }),
      r ? h("div", { class: "unit-row" }, h("div", null, h("div", { class: "lp-cap", text: "Stundenfrage" }), h("div", { text: r.stundenfrage || "(noch offen)" })),
        h("div", null, h("div", { class: "lp-cap", text: "Grober Ablauf (Inspiration)" }), r.ablauf.length ? h("ul", null, r.ablauf.map((a) => h("li", { text: a }))) : h("div", { class: "muted", text: "–" }))) : null,
      u.plan && u.plan.lernaufgabe ? h("p", { class: "small", style: { marginTop: ".5rem" } }, h("strong", { text: "Zentrale Lernaufgabe: " }), u.plan.lernaufgabe) : null,
      h("details", { class: "box unit-schema", open: open ? true : null }, h("summary", null, "Leupold-Schema der Einheit"), leupoldView(u, { own: r ? r.uid : null }))));
  }
  paintUnit();
  const planWithClaude = () => {
    flushPlan();
    claudeHandoff({ title: "Stunde mit Claude planen",
      intro: "Claude plant mit Ihnen die Stunde, gestaltet Arbeitsblätter, Bildkarten und die " + CONC_TITLE + " (" + CONC_PRINT.copies + "× auf Ihrer Druckliste) und speichert Verlaufsplan, Inhalt für die Eltern und Hausaufgabe direkt hier – " +
        "dazu jedes Mal die „" + TEACHER_SUMMARY_TITLE + "“ (ganz oben auf dieser Seite, nur für Sie).",
      after: "Wenn Claude gespeichert hat, kommen Sie hierher zurück: Die Seite übernimmt Verlaufsplan, Inhalt für die Eltern, Hausaufgabe, Materialien und die Zusammenfassung beim Zurückkehren automatisch.",
      chatName: () => gsChatName(ctx()), prompt: () => claudeGsLessonPrompt(ctx()) });
  };
  const claudeCard = h("section", { class: "card claudeplan", id: "gs-claude" },
    h("div", { class: "section-title" }, h("h2", { text: "Stunde mit Claude planen" }), h("span", { class: "badge ok", text: "Hauptweg" })),
    h("p", { class: "small", text: "Claude plant mit Ihnen die Stunde, gestaltet Arbeitsblätter, Bildkarten und die " + CONC_TITLE + " (" + CONC_PRINT.copies + "× auf Ihrer Druckliste, für Kinder, die beim Zuhören ausmalen) und speichert Verlaufsplan, Inhalt für die Eltern und Hausaufgabe direkt hier." }),
    h("button", { class: "btn primary big", type: "button", onclick: planWithClaude }, "Stunde mit Claude planen"));

  /* ======================= Bildkarten (cards.js) ======================= */
  // „In den Verlaufsplan einfügen“: als eigener Stichpunkt ans Ende, im Bearbeiten-Modus (dort lässt er sich an die richtige Stelle schieben)
  const insertCardRef = (fid) => {
    if (!plan.editing) setEditing(true);
    const v = ta.value.replace(/\s+$/, "");
    ta.value = (v ? v + "\n" : "") + "- " + pdfRef(fid);
    paintPlan(); schedulePlan();
    planCard.scrollIntoView({ block: "start", behavior: window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    ta.focus({ preventScroll: true }); ta.setSelectionRange(ta.value.length, ta.value.length);
    toast("Verweis auf die Bildkarten am Ende des Verlaufsplans eingefügt – schieben Sie ihn an die Stelle, an der Sie erzählen.", "ok", 6000);
  };
  // Druckliste (Nachtrag 31): der Schalter „Auf der Druckliste“ der Karte und die Zeile der Druckliste zeigen denselben Stand
  const cardsBox = cardsCard({ lessonId: id, st, insertRef: insertCardRef, onChange: () => repaintPlan(), onPrintChange: () => box.paintPrint() });

  /* ======================= Material und Druckliste (materialbox.js) ======================= */
  const badgeEls = new Map();   // Datei-ID → Abzeichen „Eltern sehen sie“ …
  let parentsQueued = false;
  // wie der Server (worker/parents.js): Verweise nur auf PDFs früherer Sitzungen des Kurses zählen für Eltern
  // (am selben Tag: frühere Startzeit, wenn beide eine haben, sonst früher angelegt)
  const refBefore = (f) => { const l = L();
    if (!f.date || !l.date || f.date !== l.date) return !!(f.date && l.date && f.date < l.date);
    return f.lessonStart && l.startTime && f.lessonStart !== l.startTime ? f.lessonStart < l.startTime : f.lessonCreatedAt == null || f.lessonCreatedAt < l.createdAt; };
  const parentsNow = () => parentMaterial(ta.value, [...st.files.map((f) => ({ ...f, lessonId: id })), ...st.refFiles.filter(refBefore)], id);
  const BADGE = { "nach dem Zwischenstopp": "nach dem Zwischenstopp – Eltern sehen sie nicht",
    "nicht im Verlaufsplan genannt (wegen des Zwischenstopps)": "nicht im Verlaufsplan genannt – Eltern sehen sie nicht (wegen des Zwischenstopps)",
    "PDF wird noch erstellt": "PDF wird noch erstellt – Eltern sehen sie danach", "keine PDF-Datei": "keine PDF-Datei – Eltern sehen sie nicht" };
  const fillBadge = (el, fid, pm) => {
    const seen = pm.files.includes(fid) || pm.cards.includes(fid), why = (pm.hidden.find((x) => x.id === fid) || {}).reason;
    el.className = "badge gs-parents-badge " + (seen ? "ok" : "stop");
    el.textContent = seen ? "Eltern sehen sie" : BADGE[why] || "Eltern sehen sie nicht";
  };
  const fileBadge = (f) => {
    if (f.area !== "student") return null;
    const el = h("span");
    badgeEls.set(f.id, el); fillBadge(el, f.id, parentsNow());
    if (!parentsQueued) { parentsQueued = true; queueMicrotask(() => { parentsQueued = false; paintParents(); }); }
    return h("div", { class: "gs-badge" }, el);
  };
  // ZIP-Datei der Druckliste (Prüfung von Nachtrag 31): vorher den Dateistand vom Server holen – Bildkarten, die Claude angelegt oder neu gestaltet hat, während
  // diese Seite offen war (z. B. neben dem Chat, ohne Wechsel des Tabs), kämen sonst nicht bzw. mit den alten Karten in die ZIP-Datei
  const beforeZip = async () => { syncFiles(await tapi("GET", "/api/teacher/lessons/" + id)); };
  box = materialBox({ lessonId: id, st, L, gs: true, refPlan: () => ta.value, fileBadge, printCopies: () => classSize, exclude: (f) => f.cards != null, onChange: () => repaintPlan(), onPrintChange: (f) => cardsBox.syncPrint(f.id), beforeZip, onPaint: () => icEmit("files"),
    subtitle: course ? course.label : "Grundschule", groupLabel: "Grundschule - " + (course ? course.short : "Kurs"), course: printCourse(GS_SUBJECT, L().klass, course),
    labels: { student: "Material für die Kinder (Eltern sehen die PDF-Dateien nach der Stunde)", teacher: "Nur für Sie", toStudent: "Für die Kinder", toTeacher: "Nur für Sie",
      nowStudent: "Jetzt im Material für die Kinder.", nowTeacher: "Jetzt nur noch für Sie.", teacherHint: "Sehen weder Kinder noch Eltern",
      hint: "Arbeitsblätter gestaltet Claude über den Connector selbst; Unterricks druckt sie als PDF (A4) und legt sie hier ab. Textmaterial und Links erscheinen nicht in der Elternansicht – nur PDF-Dateien. " +
        "Mit „Auch ausdrucken“ steht ein Arbeitsblatt zusätzlich auf der Druckliste.",
      printHint: "Neue Bildkarten (Karte „Bildkarten“ weiter oben) stehen hier von selbst – " + CARD_PRINT.copies + "×, einseitig, farbig. „Nicht ausdrucken“ nimmt sie nur von der Liste: Die Bildkarten, ihre Erzähltexte und die Elternansicht bleiben." } });

  /* ======================= Inhalt und Hausaufgabe (für die Eltern) ======================= */
  const autoField = (el, key, lessonKey, stateEl) => autoSave(id, L, el, key, lessonKey, stateEl, () => { if (lessonKey === "parentSummary") paintSummaryHint(); });
  const sumTA = h("textarea", { id: "gs-summary", rows: "4", maxlength: "800", value: L().parentSummary || "", "aria-describedby": "gs-summary-h gs-summary-stop" });
  const hwTA = h("textarea", { id: "gs-homework", rows: "3", maxlength: "10000", value: L().homework || "", "aria-describedby": "gs-homework-h" });
  const sumState = h("span", { class: "save-state" }), hwState = h("span", { class: "save-state" });
  const sumStop = h("p", { class: "small warnc hidden", id: "gs-summary-stop", text: "Die Stunde endet mit einem Zwischenstopp – passt der Inhalt noch?" });
  function paintSummaryHint() { sumStop.classList.toggle("hidden", !hasStop(ta.value)); }
  const sumF = autoField(sumTA, "parentSummary", "parentSummary", sumState), hwF = autoField(hwTA, "homework", "homework", hwState);
  // das Feld „Hausaufgabe“ leiht sich die Ansicht für den Unterricht (Nachtrag 35) – dasselbe Element, dasselbe Speichern
  const hwField = h("div", { class: "field", id: "gs-homework-field" }, h("div", { class: "row between" }, h("label", { for: "gs-homework" }, "Hausaufgabe (optional)"), hwState), hwTA,
    h("p", { class: "hint", id: "gs-homework-h", text: "Erscheint bei den Eltern nur, wenn hier etwas steht." }));
  const contentCard = h("section", { class: "card", id: "gs-content" }, h("h2", { text: "Inhalt und Hausaufgabe (für die Eltern)" }),
    h("div", { class: "field" }, h("div", { class: "row between" }, h("label", { for: "gs-summary" }, "Inhalt der Unterrichtsstunde"), sumState), sumTA,
      h("p", { class: "hint", id: "gs-summary-h", text: "2–3 Sätze: worum es ging und was die Kinder lernen sollten. Claude formuliert ihn beim Planen; Sie können ihn hier ändern. Für Eltern sichtbar – bitte keine Namen von Kindern." }), sumStop),
    hwField);

  /* ======================= Elternansicht (ganz unten) ======================= */
  const parentsWhen = h("p", { class: "small", role: "status" });
  const parentsSee = h("p", { class: "small" });
  function paintParents() {
    const l = L(), times = lessonTimes({ date: l.date, startTime: l.startTime, durationMin: l.durationMin });
    // Live-Region nur bei einer echten Änderung neu füllen (paintParents läuft bei jeder Eingabe im Verlaufsplan)
    const when = !l.date ? "Diese Sitzung hat noch keinen Termin – Eltern sehen sie erst, wenn ein Datum eingetragen ist."
      : times ? "Eltern sehen diese Sitzung ab " + longWhen(parentOpensAt({ date: l.date, startTime: l.startTime, durationMin: l.durationMin })) + " – vorher steht dort " + NOT_YET
        : "Eltern sehen diese Sitzung ab dem Folgetag (Beginn oder Dauer fehlen) – vorher steht dort " + NOT_YET;
    if (parentsWhen.textContent !== when) parentsWhen.textContent = when;
    const pm = parentsNow(), names = [...pm.cards, ...pm.files].map((fid) => "„" + ((fileOf(fid) || {}).name || "PDF") + "“");
    const see = "Eltern sehen von dieser Sitzung: " + (names.join(", ") || "noch kein Material");
    if (parentsSee.textContent !== see) parentsSee.textContent = see;
    for (const [fid, el] of badgeEls) { if (el.isConnected) fillBadge(el, fid, pm); else badgeEls.delete(fid); }
  }
  const noteTA = h("textarea", { id: "gs-note", rows: "3", maxlength: "2000", value: L().parentNote || "", "aria-describedby": "gs-note-h" });
  const noteState = h("span", { class: "save-state" });
  const noteF = autoField(noteTA, "parentNote", "parentNote", noteState);
  const parentsCard = parentsCardDom(id, L, { status: [parentsWhen, parentsSee], noteState, noteTA });

  /* ======================= Roter Kasten (Ausfälle) und Krankmeldung ======================= */
  // roter Kasten direkt vor dem Verlaufsplan – nur, wenn es ihn gibt (sonst bleibt der Verlaufsplan die erste Karte)
  let reviseEl = null;
  const paintRevise = () => {
    const next = st.unit ? reviseBox(st.unit, { unitLink: true, unsaved: () => unsaved().join(" und "), onChange: reload }) : null;
    if (reviseEl) reviseEl.remove();
    reviseEl = next;
    if (next && planCard.parentNode) planCard.before(next);
  };
  const sickWhy = !L().unitId || !st.unit ? "Diese Sitzung gehört zu keiner Einheit – bitte das Datum von Hand ändern." : !L().date ? "Diese Sitzung hat keinen Termin." : "";
  const sickBtn = h("button", { class: "btn danger sickbtn", type: "button", id: "gs-sick-btn", disabled: sickWhy ? true : null, "aria-describedby": sickWhy ? "gs-sick-why" : null,
    onclick: () => cancelDialog(id, reload) }, icon("alert"), "Krankmeldung: Diese Stunde fällt aus");
  const sickCard = h("section", { class: "card gs-sick", id: "gs-sick", "aria-labelledby": "gs-sick-h" }, h("h2", { id: "gs-sick-h", text: "Krankheit" }),
    h("p", { class: "small", text: "In der Grundschule entsteht kein Vertretungsmaterial: Fällt diese Stunde aus, rücken sie und alle folgenden Stunden der Einheit um einen Termin nach hinten. Eltern sehen für den ausgefallenen Termin, dass der Unterricht leider nicht stattfinden konnte." }),
    sickBtn, sickWhy ? h("p", { class: "hint", id: "gs-sick-why", text: sickWhy }) : null);

  /* ======================= Sitzungsdaten (Seitenleiste) ======================= */
  const fTitle = h("input", { id: "gs-m-title", value: L().title, maxlength: "200" }), fTopic = h("input", { id: "gs-m-topic", value: L().topic, maxlength: "500" });
  const fDate = h("input", { id: "gs-m-date", type: "date", value: L().date || "", "aria-label": "Datum der Sitzung" }), fDur = h("input", { id: "gs-m-dur", type: "number", min: "5", max: "600", step: "5", value: L().durationMin || "" });
  const fStart = h("input", { id: "gs-m-start", type: "time", step: "300", value: L().startTime || "", "aria-label": "Beginn der Sitzung (Uhrzeit)" });
  const fIdeas = h("textarea", { id: "gs-m-ideas", rows: "4", value: L().ideas, placeholder: "Ideen, Wünsche, Materialhinweise …" });
  const metaState = h("span", { class: "save-state" });
  const syncRow = (patch) => { if (row()) { Object.assign(row(), patch); paintUnit(); } };
  let metaT = null;
  const saveMeta = async () => {
    clearTimeout(metaT); metaT = null;
    try {
      const r = await tapi("PATCH", "/api/teacher/lessons/" + id, { body: { title: fTitle.value, topic: fTopic.value, durationMin: fDur.value ? Number(fDur.value) : null, ideas: fIdeas.value } });
      Object.assign(st.lesson, { title: r.lesson.title, topic: r.lesson.topic, durationMin: r.lesson.durationMin, ideas: r.lesson.ideas });
      syncRow({ minutes: r.lesson.durationMin || undefined });
      heading.textContent = r.lesson.title; paintSubline(); paintParents(); stateLine(metaState, "Gespeichert", "ok");
    } catch (e) { stateLine(metaState, e.message, "err"); }
  };
  for (const el of [fTitle, fTopic, fDur, fIdeas]) { el.addEventListener("input", () => { stateLine(metaState, "…"); clearTimeout(metaT); metaT = setTimeout(saveMeta, 900); }); el.addEventListener("change", saveMeta); }
  fStart.addEventListener("change", async () => {
    const nv = fStart.value || null, ov = L().startTime || null;
    if (nv === ov) return;
    try { const r = await tapi("PATCH", "/api/teacher/lessons/" + id, { body: { startTime: nv } }); L().startTime = r.lesson.startTime; syncRow({ time: L().startTime }); paintSubline(); paintParents(); stateLine(metaState, "Gespeichert", "ok"); }
    catch (e) { fStart.value = ov || ""; errToast(e); }
  });
  fDate.addEventListener("change", async () => {
    const nd = fDate.value, od = L().date;
    if (!nd) { fDate.value = od || ""; toast("Bitte ein Datum wählen.", "err"); return; }
    if (nd === od) return;
    // nie an einem unterrichtsfreien Tag der Grundschule (Einstellungen) – der Server prüft noch einmal
    const free = await freeDateMessage(nd, "gs");
    if (free) { fDate.value = od || ""; toast(free, "err", 9000); return; }
    try {
      const r = await tapi("PATCH", "/api/teacher/lessons/" + id, { body: { date: nd } });
      // ohne Beginn (oder Dauer) kommt der des Termins mit, den der Stundenplan der Einheit an diesem Tag hat
      Object.assign(L(), { date: r.lesson.date, nextDate: r.lesson.nextDate, freeDay: null, startTime: r.lesson.startTime, durationMin: r.lesson.durationMin });
      if (!fStart.value) fStart.value = L().startTime || "";
      if (!fDur.value) fDur.value = L().durationMin || "";
      syncRow({ date: nd, time: L().startTime, ...(L().durationMin ? { minutes: L().durationMin } : {}) }); paintSubline(); paintParents(); stateLine(metaState, "Gespeichert", "ok");
      toast("Datum geändert" + (st.unit ? " – auch in der Unterrichtseinheit." : "."), "ok");
    } catch (e) { fDate.value = od || ""; errToast(e); }
  });
  const metaCard = h("section", { class: "card", id: "gs-meta" }, h("div", { class: "section-title" }, h("h2", { text: "Sitzungsdaten" }), metaState),
    h("div", { class: "field" }, h("label", { for: "gs-m-title" }, "Titel"), fTitle), h("div", { class: "field" }, h("label", { for: "gs-m-topic" }, "Thema"), fTopic),
    h("div", { class: "meta-grid" }, h("div", { class: "field" }, h("label", { for: "gs-m-date" }, "Datum"), fDate), h("div", { class: "field" }, h("label", { for: "gs-m-start" }, "Beginn (Uhrzeit)"), fStart),
      h("div", { class: "field" }, h("label", { for: "gs-m-dur" }, "Dauer (Minuten)"), fDur)),
    h("div", { class: "field" }, h("label", { for: "gs-m-ideas" }, "Ideen und Wünsche"), fIdeas),
    h("button", { class: "btn small danger", type: "button", onclick: async () => {
      if (!(await confirmDialog("Sitzung löschen", "Die Sitzung mit Verlaufsplan, Inhalt für die Eltern und allen Dateien endgültig löschen?", "Endgültig löschen", true))) return;
      try { await tapi("DELETE", "/api/teacher/lessons/" + id); plan.dirty = false; toast("Sitzung gelöscht.", "ok"); go(coursePage); } catch (e) { errToast(e); }
    } }, "Sitzung löschen"));

  /* ======================= Offener Teil der vorigen Sitzung (Zwischenstopp; unter dem Verlaufsplan) ======================= */
  // erledigt (mit Claude entschieden, danach den Verlaufsplan dieser Sitzung gespeichert – Nachtrag 26): keine Karte mehr
  let prevEl = null, prevHidden = false;
  const prevCardOf = () => {
    const ps = d.previousStop;
    if (!prevStopShown(ps) || prevHidden) return null;
    const nameOf = (fid) => (fileOf(fid) || {}).name || null;
    return prevStopCard(ps, { gs: true, id: "gs-prevstop", nameOf, unit: !!st.unit, onHide: () => { prevHidden = true; prevEl = null; }, focusAfter: () => planCard.querySelector("#gsplan-h"),
      preview: paintPlanPreview(h("div", { class: "portal-preview gsplan-view", "aria-label": "Verlaufsplan der vorigen Sitzung" }), ps.portal, { fileOf, onPending }) });
  };
  const paintPrev = () => {
    // nie unter dem Fokus neu aufbauen – fällt die Karte ganz weg (erledigt), geht der Fokus wie bei „Ausblenden“ auf die Überschrift „Verlaufsplan“
    if (prevEl && prevStopShown(d.previousStop) && prevEl.contains(document.activeElement)) return;
    const next = prevCardOf();
    if (prevEl) { const had = prevEl.contains(document.activeElement); if (next) prevEl.remove(); else removeKeepingView(prevEl); if (had) keepFocusOn(planCard.querySelector("#gsplan-h")); }
    prevEl = next;
    if (next && planCard.parentNode) planCard.after(next);
  };
  // der Verlaufsplan dieser Sitzung ist auf der Seite gespeichert: nach einer Entscheidung ist der Hinweis erledigt (Nachtrag 26)
  function planSaved(at) { const ps = prevStopAfterSave(d.previousStop, at); if (ps) { d.previousStop = ps; paintPrev(); } }
  prevEl = prevCardOf();

  /* ======================= Zusammenfassung der Sitzung für die Lehrkraft (Nachtrag 21): ganz oben, vor dem Verlaufsplan ======================= */
  tsum = summaryCard({ id, L, course, planText: () => ta.value });
  // Gegenstände zum Mitbringen (Nachtrag 28): kompakte Karte unter den Sitzungsdaten
  const bring = bringCard({ id, L, course });
  // was sich nicht von selbst speichert und gerade offen ist („an …“, Dativ)
  const unsaved = () => [tsum && tsum.dirty() ? "der Zusammenfassung für die Lehrkraft" : "", bring.dirty() ? "den Gegenständen zum Mitbringen" : ""].filter(Boolean);
  /* ======================= Sitzung als Datei (Nachtrag 55): herunterladen und eine gesicherte Grundschul-Sitzung hierher laden ======================= */
  const ioCard = gsIoCard({ id, st, L, ta, hwTA, sumTA, noteTA, flushAll: async () => { await flushPlan(); if (metaT) await saveMeta(); await Promise.all([sumF.flush(), hwF.flush(), noteF.flush()]); } });
  const grid = h("div", { class: "session-grid gs-session" },
    h("div", { class: "stack gs-stack" }, planCard, prevEl, draftCard, unitCard, claudeCard, cardsBox.el, trashNote(d.trash), box.filesCard, box.printCard, contentCard, parentsCard, ioCard),
    h("aside", { class: "side" }, metaCard, bring.el, sickCard));
  /* ======================= „Ich bin jetzt im Unterricht“ (Nachtrag 35): ganz oben, vor der Zusammenfassung ======================= */
  // kompakt: Verlaufsplan (mit Zwischenstopp, PDF-Verweise anklickbar), Material samt Druckdateien und Bildkarten, Hausaufgabe – ohne Präsentation und Pfeil
  const icApi = { kind: "gs", id, st, selbstlern: () => false, on: (k, fn) => { icOn[k].add(fn); return () => icOn[k].delete(fn); },
    planText: () => ta.value, paintPlan: (b) => paintPlanPreview(b, ta.value, { fileOf, onPending }), planState,
    // Kurzplan für die Lehrkraft (Nachtrag 42) und die Läufe des Plans mit gelben PDF-Verweisen (automatisch gekürzt: Aufforderungen samt Verweisen)
    teacherPlan: () => L().teacherPlan || null, planRuns: (runs) => planRunsNodes(runs, { fileOf, onPending }),
    // „Unterricht starten“ (Nachtrag 61): Ablauf Schritt für Schritt von Claude (lesson.gsSteps | null), PDFs der Verweise, Zwischenstopp vor einer Zeile
    gsSteps: () => L().gsSteps || null, fileOf, insertStop: (line, note) => stopAt(line, note),
    stopMenu, stopDialog, dropStop, stopNext: () => stopNext, openActs: box.openActs, refCards: () => box.refEntries(), packs: () => box.packs(), packActs: box.packActs, badge: fileBadge, homework: hwField, homeworkWrap: true };
  /* ======================= Alle Unterlagen dieser Sitzung (Nachtrag 41): ganz unten – ZIP-Ordner zum Lesen, Ausdrucken und Mitnehmen ======================= */
  const docsCard = lessonDocsCard({ gs: true, st, box, course, before: async () => { await flushPlan(); hwF.flush(); return { portal: ta.value, homework: hwTA.value || "" }; },
    dirty: unsaved });
  const inClass = inClassToggle({ id, gs: true, full: () => [tsum.el, grid, docsCard], mount: async () => (await lazy(import("./inclass.js"))).inClassView(icApi) });
  main.append(...inClass.els, tsum.el, grid, docsCard);
  setEditing(false);
  inClass.restore();
  paintRevise();

  // Dateien (Material, Druckliste, Bildkarten) aus einer Antwort von GET /api/teacher/lessons/:id übernehmen – nur, was sich geändert hat → geändert?
  function syncFiles(r) {
    const refKey = (fs) => fs.map((f) => f.id + ":" + f.status + ":" + f.name).join("|");
    // wiederverwendete Bildkarten (Nachtrag 31b): Bildkarten des Kurses und Druckangaben dieser Sitzung – ein anderes Fenster kann sie geändert haben
    const before = box.refKey();
    st.courseCards = r.courseCards || []; st.cardPrints = r.cardPrints || {};
    const refChanged = box.refKey() !== before;
    const filesChanged = box.filesKey(r.files) !== box.filesKey(st.files) || refKey(r.refFiles || []) !== refKey(st.refFiles), cardsChanged = cardsBox.keyOf(r.files) !== cardsBox.keyOf(st.files);
    if (refChanged && !filesChanged) box.syncRefs();
    if (filesChanged || cardsChanged) {
      const old = st.files;
      st.files = r.files; st.refFiles = r.refFiles || [];
      if (filesChanged) { box.paintFiles(); box.paintPrint(); }
      repaintPlan();
      if (cardsChanged) cardsBox.refresh(old);
    } else if (refChanged) repaintPlan();   // Namen und Stand wiederverwendeter Bildkarten im Verlaufsplan (fileOf liest st.courseCards)
    return filesChanged;
  }
  // Änderungen von außen (Claude über den Connector, anderes Fenster) beim Zurückkehren übernehmen – nie in ein Feld, das gerade bearbeitet wird
  const onVis = async () => {
    if (document.visibilityState !== "visible") return;
    let r;
    try { r = await tapi("GET", "/api/teacher/lessons/" + id); } catch { return; }
    const busyField = (el) => document.activeElement === el;
    const filesChanged = syncFiles(r);
    if ((r.messages || []).length !== st.messages.length) { st.messages = r.messages; paintDraft(); }
    if (r.unit && (!st.unit || r.unit.version !== st.unit.version)) { st.unit = r.unit; paintUnit(); paintSubline(); if (!reviseEl || !reviseEl.contains(document.activeElement)) paintRevise(); }
    // Zwischenstopp der vorigen Sitzung: inzwischen gesetzt, verschoben oder (mit Claude) entschieden – auch der Prompt nimmt dann den neuen Stand
    if (JSON.stringify(r.previousStop || null) !== JSON.stringify(d.previousStop || null) || filesChanged) { d.previousStop = r.previousStop; paintPrev(); }
    d.nextLesson = r.nextLesson;
    tsum.update(r.lesson);   // Zusammenfassung (z. B. von Claude mit update_lesson) – nie in eine laufende Bearbeitung
    bring.update(r.lesson);  // Gegenstände zum Mitbringen (Nachtrag 28) – nie in ein offenes Formular
    // Kurzplan für die Lehrkraft (Nachtrag 42, z. B. von Claude mit update_lesson): die kompakte Ansicht zeichnet ihren Verlaufsplan neu
    if (JSON.stringify(r.lesson.teacherPlan || null) !== JSON.stringify(L().teacherPlan || null)) { L().teacherPlan = r.lesson.teacherPlan || null; icEmit("plan"); }
    // Ablauf Schritt für Schritt (Nachtrag 61, von Claude mit save_unterrichtsablauf): „Unterricht starten“ zählt die Schritte neu, ein offener Ablauf folgt
    if (JSON.stringify(r.lesson.gsSteps || null) !== JSON.stringify(L().gsSteps || null)) { L().gsSteps = r.lesson.gsSteps || null; icEmit("plan"); }
    if (r.lesson.portalVersion !== plan.version && !plan.dirty && !busyField(ta)) {
      plan.version = r.lesson.portalVersion; ta.value = r.lesson.portal || "";
      Object.assign(L(), { portal: r.lesson.portal, portalVersion: r.lesson.portalVersion, portalUpdatedAt: r.lesson.portalUpdatedAt, portalSource: r.lesson.portalSource });
      repaintPlan(); stateLine(planState, "Aktualisiert · " + planInfo());
    }
    for (const [el, k, f, s] of [[sumTA, "parentSummary", sumF, sumState], [hwTA, "homework", hwF, hwState], [noteTA, "parentNote", noteF, noteState]]) {
      const nv = r.lesson[k] || "";
      if (nv !== (L()[k] || "") && !busyField(el) && !f.dirty()) { L()[k] = nv; el.value = nv; stateLine(s, "Aktualisiert"); }
    }
    if (!metaT && ![fTitle, fTopic, fDur, fIdeas, fDate, fStart].some(busyField)) {
      let changed = false;
      for (const [el, k] of [[fTitle, "title"], [fTopic, "topic"], [fDur, "durationMin"], [fIdeas, "ideas"]]) {
        const cur = String(L()[k] ?? ""), nv = String(r.lesson[k] ?? "");
        if (nv !== cur && el.value === cur) { L()[k] = r.lesson[k]; el.value = nv; changed = true; }
      }
      if ((r.lesson.date || null) !== (L().date || null)) { L().date = r.lesson.date; fDate.value = r.lesson.date || ""; changed = true; }
      if (JSON.stringify(r.lesson.freeDay || null) !== JSON.stringify(L().freeDay || null)) { L().freeDay = r.lesson.freeDay || null; changed = true; }
      if ((r.lesson.startTime || null) !== (L().startTime || null)) { L().startTime = r.lesson.startTime; fStart.value = r.lesson.startTime || ""; changed = true; }
      if (changed) { heading.textContent = L().title; paintSubline(); paintParents(); stateLine(metaState, "Aktualisiert"); }
    }
  };
  document.addEventListener("visibilitychange", onVis);
  const beforeUnload = (e) => { if (plan.dirty) { flushPlan(); e.preventDefault(); e.returnValue = ""; } };
  window.addEventListener("beforeunload", beforeUnload);
  onLeave(() => {
    document.removeEventListener("visibilitychange", onVis); window.removeEventListener("beforeunload", beforeUnload);
    if (plan.dirty) flushPlan();
    sumF.flush(); hwF.flush(); noteF.flush(); if (metaT) saveMeta();
    document.querySelectorAll(".ctxmenu").forEach((m) => m.remove());
  });
}

/* ---------- Sitzung als Datei (Nachtrag 55, Wunsch der Lehrkraft vom 29.11.2026) ----------
 * Herunterladen: dieselbe Sitzungsdatei wie in der Sicherung (Verlaufsplan mit PDF-Verweisen, Inhalt und Hinweis für die Eltern, Hausaufgabe, Zusammenfassung,
 * Kurzplan, Gegenstände, PDFs, Bildkarten samt Erzähltexten und Druckangaben, Druckliste) – mit dem Stand der Felder dieser Seite.
 * Laden: nur eine Sitzung der Grundschule (eine des Gymnasiums lehnt planSessionImport mit einer klaren Meldung ab); Datum, Beginn und Dauer bleiben, die
 * PDF-Verweise zeigen danach auf die neuen Dateien, der Zwischenstopp kommt nicht mit. Danach baut sich die Seite neu auf und nennt, was angepasst wurde. */
function gsIoCard({ id, st, L, ta, hwTA, sumTA, noteTA, flushAll }) {
  const ioState = h("span", { class: "save-state", role: "status" });
  let loading = false;
  const exportBtn = h("button", { class: "btn", type: "button", id: "gs-io-dl", onclick: (e) => busy(e.currentTarget, async () => {
    try {
      const IO = await lazy(import("./sessionio.js"));
      // der Stand dieser Seite (auch noch nicht gespeicherte Eingaben) – wie „Sitzung als Datei“ am Gymnasium
      const detail = { ...st, lesson: { ...L(), parentSummary: sumTA.value, parentNote: noteTA.value } };
      const r = await IO.buildSessionZip(detail, { onStep: (m) => stateLine(ioState, m), homework: hwTA.value || "", portal: ta.value });
      downloadBlob(new Blob([r.bytes], { type: "application/zip" }), r.name);
      stateLine(ioState, "Heruntergeladen: " + r.name, "ok");
      if (r.notes.length) toast(r.notes.join(" "), "", 9000);
    } catch (err) { stateLine(ioState, ""); errToast(err); }
  }, "Stelle die Datei zusammen …") }, icon("download"), "Sitzung als Datei herunterladen");
  const importInput = h("input", { type: "file", class: "hidden", accept: ".zip,application/zip", "aria-label": "Unterrickssitzung (ZIP-Datei) auswählen" });
  // während des Ladens gesperrt per aria-disabled (der Knopf behält den Fokus)
  const importBtn = h("button", { class: "btn", type: "button", id: "gs-io-load", "aria-describedby": "gs-io-hint", onclick: () => { if (!loading) importInput.click(); } }, icon("up"), "Sitzung aus Datei laden");
  importInput.addEventListener("change", async () => {
    const file = importInput.files[0]; importInput.value = ""; if (!file || loading) return;
    loading = true; importBtn.setAttribute("aria-disabled", "true");
    try {
      const r = await gsImportSession(id, L, file, (m) => stateLine(ioState, m), flushAll);
      if (!r) { stateLine(ioState, ""); return; }
      await (await lazy(import("./session.js"))).sessionPage(id);   // die Seite neu aufbauen (Dateien, Verlaufsplan, Felder)
      const list = (title, xs) => (xs.length ? [h("h3", { text: title }), h("ul", { class: "small" }, xs.slice(0, 20).map((x) => h("li", { text: x })))] : []);
      modal({ title: "Sitzung übernommen", wide: true, body: (el) => el.append(
        h("p", { class: "small", text: "Die Inhalte stehen jetzt in dieser Sitzung." + (r.cards ? " Die Bilder der Bildkarten erstellt Unterricks gleich neu." : "") }),
        ...list("Angepasste Datumsangaben", r.replaced.map(([a, b]) => a + " → " + b)), ...list("Bitte prüfen: weitere Datumsangaben", r.unknown),
        ...list("Hinweise", r.notes), ...list("Nicht übernommen", r.missing)),
        actions: [{ label: "Fertig", class: "primary" }] });
    } catch (err) { stateLine(ioState, ""); errToast(err); }
    finally { loading = false; importBtn.removeAttribute("aria-disabled"); }
  });
  return h("section", { class: "card sessionio", id: "gs-io", "aria-labelledby": "gs-io-h" }, h("div", { class: "section-title" }, h("h2", { id: "gs-io-h", text: "Sitzung als Datei" }), ioState),
    h("p", { class: "small", text: "Eine Datei mit allem, was Unterricks für diese Sitzung braucht: Verlaufsplan, Inhalt und Hinweis für die Eltern, Hausaufgabe, Zusammenfassung und Kurzplan für Sie, Gegenstände zum Mitbringen, PDFs, Bildkarten samt Erzähltexten und Druckliste. So lässt sich eine schon gehaltene Stunde in einem anderen Kurs erneut durchführen oder leicht abändern." }),
    h("div", { class: "row" }, exportBtn, importBtn, importInput),
    h("p", { class: "hint", id: "gs-io-hint", text: "Laden lassen sich nur Sitzungen der Grundschule. Datum, Beginn und Dauer bleiben die dieser Sitzung; Datumsangaben in den Texten passt Unterricks an, die PDF-Verweise im Verlaufsplan zeigen danach auf die neuen Dateien. Der Zwischenstopp einer gehaltenen Stunde kommt nicht mit." }));
}
/* Datei lesen, im Dialog bestätigen lassen, übernehmen → Bericht oder null (abgebrochen) */
async function gsImportSession(id, L, file, onStep, flushAll) {
  const IO = await lazy(import("./sessionio.js"));
  const { data, byPath } = await IO.readSessionZip(new Uint8Array(await file.arrayBuffer()));
  const src = data.source, plan = IO.planSessionImport(data, L());   // lehnt eine Sitzung des Gymnasiums und einen Ausfall-Eintrag mit einer klaren Meldung ab
  const n = (xs, one, many) => (xs.length ? xs.length + " " + (xs.length === 1 ? one : many) : "");
  const pdfs = plan.bins.filter((f) => !f.cards && f.area !== "print"), prints = [...plan.prints, ...plan.bins.filter((f) => f.area === "print")], cards = plan.bins.filter((f) => f.cards);
  const adds = [n([...plan.texts, ...plan.links, ...pdfs], "Material", "Materialien"), n(cards, "Satz Bildkarten", "Sätze Bildkarten"), n(prints, "Druckvorlage", "Druckvorlagen")].filter(Boolean);
  const cur = { date: L().date ? fmtDay(L().date) : "ohne Datum", time: L().startTime ? L().startTime + " Uhr" : "ohne Beginn", dur: L().durationMin ? L().durationMin + " Minuten" : "ohne Dauer" };
  const warn = [src.durationMin && L().durationMin && src.durationMin !== L().durationMin ? "Die Datei wurde für " + src.durationMin + " Minuten geplant, diese Sitzung dauert " + L().durationMin + " Minuten." : null].filter(Boolean);
  const ok = await new Promise((resolve) => {
    let done = false;
    modal({ title: "Sitzung aus Datei laden?", wide: true, onClose: () => { if (!done) resolve(false); }, body: (el) => el.append(
      h("p", null, "Aus „", h("strong", { text: file.name }), "“: " + (src.title || "Sitzung") + (src.sessionNo ? " – Stunde " + src.sessionNo : "") + (src.unitTitle ? " der Einheit „" + src.unitTitle + "“" : "") +
        (src.date ? " (" + fmtDay(src.date) + ")" : "") + "."),
      h("ul", { class: "small" },
        h("li", { text: "Titel, Thema, Ideen und Wünsche, Verlaufsplan, Inhalt und Hinweis für die Eltern, Hausaufgabe, Zusammenfassung und Kurzplan für Sie und der Stundenentwurf von Claude ersetzen den bisherigen Stand dieser Sitzung." }),
        h("li", { text: adds.length ? "Dazu kommen: " + adds.join(", ") + "." : "Die Datei enthält keine Materialien." }),
        h("li", { text: "Datum, Beginn und Dauer bleiben die dieser Sitzung (" + cur.date + ", " + cur.time + ", " + cur.dur + ")." +
          (plan.pairs.length ? " Datumsangaben in den Texten werden angepasst: " + plan.pairs.map(([a, b]) => fmtDay(a) + " → " + fmtDay(b)).join(", ") + "." : "") }),
        plan.lesson.bring.length ? h("li", { text: "Gegenstände zum Mitbringen (" + plan.lesson.bring.map((x) => x.item).join(", ") + ") ersetzen die Liste dieser Sitzung." }) : null,
        h("li", { text: "Die PDF-Verweise im Verlaufsplan zeigen danach auf die neuen Dateien." + (plan.stopDropped ? " Der Zwischenstopp der gehaltenen Stunde kommt nicht mit." : "") })),
      ...warn.map((w) => h("div", { class: "notice warn", text: w }))),
      actions: [{ label: "Abbrechen", onClick: () => { done = true; resolve(false); } }, { label: "Übernehmen", class: "primary", onClick: () => { done = true; resolve(true); } }] });
  });
  if (!ok) return null;
  await flushAll();   // wartende Eingaben dieser Seite zuerst – sonst überschrieben sie danach die geladenen Texte
  const { missing } = await IO.applySessionImport(id, plan, data, byPath, { onStep, target: L() });
  return { replaced: plan.replaced, unknown: plan.unknown, missing, notes: data.notes, cards: cards.length };
}

/* ---------- Krankmeldung: Vorschau, dann ausführen (POST /api/teacher/lessons/<id>/cancel) ---------- */
let cancelOpen = false;   // nie zwei Dialoge übereinander (Enter auf dem Knopf, bevor der Dialog den Fokus hat): der untere bliebe mit alter Version stehen
function cancelDialog(id, done) {
  if (cancelOpen) return;
  cancelOpen = true;
  const body = h("div", { class: "stack" });
  const err = h("p", { class: "err", role: "alert" });
  let version = null, ready = false, running = false;
  const paint = (plan) => {
    const c = plan.cancelled, moves = plan.moves || [], und = plan.undatedRows || [];
    clear(body).append(...nn(
      h("p", { text: "Am " + longDay(c.date) + ", fällt der Unterricht aus. Diese und alle folgenden Stunden der Einheit rücken um einen Termin nach hinten:" }),
      moves.length ? h("table", { class: "cancel-table" }, h("thead", null, h("tr", null, ["Stunde", "bisher", "neu"].map((t) => h("th", { scope: "col", text: t })))),
        h("tbody", null, moves.map((m) => h("tr", null, h("td", { text: "Stunde " + m.n + ": „" + (m.title || "") + "“" }), h("td", { text: shortWhen(m.from) }), h("td", { class: m.to ? null : "none", text: shortWhen(m.to) }))))) : null,
      und.length ? h("p", { text: und.map((x) => "„" + x.title + "“").join(" und ") + (und.length === 1 ? " hat danach keinen Termin – sie bleibt ohne Datum in der Einheit, bis Sie (oder Claude) die Einheit überarbeiten."
        : " haben danach keinen Termin – sie bleiben ohne Datum in der Einheit, bis Sie (oder Claude) die Einheit überarbeiten.") }) : null,
      ...(plan.lengthChanges || []).map((g) => h("p", { class: "warnc", text: "Achtung: Stunde " + g.n + " dauert am neuen Termin " + g.to + " statt " + g.from + " Minuten." })),
      h("p", { text: "Eltern sehen für diesen Termin: „Der Unterricht konnte leider nicht stattfinden.“" }), err));
  };
  const preview = async () => {
    ready = false;
    try { const r = await tapi("POST", "/api/teacher/lessons/" + id + "/cancel", { body: { dryRun: true } }); version = r.version; paint(r.plan); ready = true; }
    catch (e) { clear(body).append(err); err.textContent = e.message; }
  };
  modal({ title: "Stunde ausfallen lassen?", wide: true, body: (el) => el.append(body), onClose: () => { cancelOpen = false; }, actions: [
    { label: "Abbrechen" },
    { label: "Ausfallen lassen und verschieben", class: "danger", onClick: async () => {
      if (!ready || running) return false;
      running = true; err.textContent = "";
      try {
        await tapi("POST", "/api/teacher/lessons/" + id + "/cancel", { body: { version } });
        toast("Die Stunden sind verschoben.", "ok");
        done();
        return true;
      } catch (e) {
        running = false;
        if (e.status === 409 && e.data && e.data.code === "unit_conflict") { await preview(); err.textContent = "Die Einheit wurde inzwischen geändert – die Vorschau wird neu geladen."; return false; }
        err.textContent = e.message; return false;
      }
    } }] });
  body.append(h("p", { class: "muted", text: "Lade die Vorschau …" }));
  preview();
}

/* ---------- Ausfall-Eintrag (Krankmeldung): schlanke Seite – was passiert ist, roter Kasten, Elternansicht, löschen ---------- */
async function gsPlaceholderPage(id, d, main, course, coursePage) {
  const L = () => d.lesson, l = d.lesson, unit = d.unit;
  forgetInClass(id);   // ausgefallen: keine Ansicht für den Unterricht (Nachtrag 35)
  const item = unit && unit.revise ? unit.revise.items.find((x) => x.placeholderId === id) : null;
  main.classList.add("gs-placeholder");
  const heading = h("h1", { text: "Ausgefallen: " + (l.date ? longDay(l.date) : "ohne Termin") });
  main.append(pageHead({ fach: "gs", title: heading, sub: h("div", { class: "chips" }, ...nn(course ? h("span", { class: "chip", text: course.short }) : null, l.startTime ? h("span", { class: "chip", text: l.startTime + " Uhr" }) : null,
      l.durationMin ? h("span", { class: "chip", text: l.durationMin + " Minuten" }) : null)),
    crumbs: [["#/lk/klassen", "Klassen & Unterrichtseinheiten"], [coursePage, course ? course.short : "Kurs"], ...(unit ? [["#/lk/u/" + unit.id, unit.title || "Einheit"]] : []), "Ausgefallen"] }));
  const lead = h("p", { class: "lead", text: "An diesem Termin konnte der Unterricht nicht stattfinden." });
  const info = h("section", { class: "card", id: "gs-cancelled" }, h("h2", { text: "Unterricht ausgefallen" }), lead);
  if (item && item.lessonId && unit) {
    tapi("GET", "/api/teacher/units/" + unit.id).then((r) => {
      const m = (r.unit.lessons || []).find((x) => x.id === item.lessonId);
      if (!m) return;
      lead.append(" Die geplante Sitzung „" + (item.title || m.title) + "“ " + (m.date ? "findet jetzt am " + fmtDay(m.date) + (m.time ? " um " + m.time + " Uhr" : "") + " statt." : "hat noch keinen neuen Termin."), " ",
        h("a", { href: "#/lk/s/" + m.id }, "Zur verschobenen Sitzung"));
    }).catch(() => {});
  }
  const opens = parentOpensAt({ date: l.date, startTime: l.startTime, durationMin: l.durationMin });
  const when = h("p", { class: "small", role: "status", text: opens ? "Eltern sehen für diesen Termin ab " + longWhen(opens) + ": „Der Unterricht konnte an diesem Termin leider nicht stattfinden.“" : "Eltern sehen für diesen Termin, dass der Unterricht nicht stattfinden konnte." });
  const noteTA = h("textarea", { id: "gs-note", rows: "3", maxlength: "2000", value: l.parentNote || "", "aria-describedby": "gs-note-h" });
  const noteState = h("span", { class: "save-state" });
  const noteF = autoSave(id, L, noteTA, "parentNote", "parentNote", noteState);
  const parents = parentsCardDom(id, L, { status: [when], noteState, noteTA });
  const del = h("section", { class: "card" }, h("h2", { text: "Ausfall-Eintrag" }),
    h("p", { class: "small", text: "Der Ausfall-Eintrag hält den ausgefallenen Termin für die Eltern fest. Die Termine der Einheit bleiben, auch wenn Sie ihn löschen." }),
    h("button", { class: "btn small danger", type: "button", onclick: async () => {
      if (!(await confirmDialog("Ausfall-Eintrag löschen", "Ausfall-Eintrag löschen? Der Elternlink dieses Termins funktioniert danach nicht mehr; die Termine der Einheit bleiben, wie sie sind.", "Löschen", true))) return;
      try { await tapi("DELETE", "/api/teacher/lessons/" + id); toast("Ausfall-Eintrag gelöscht.", "ok"); go(unit ? "#/lk/u/" + unit.id : coursePage); } catch (e) { errToast(e); }
    } }, icon("trash"), "Ausfall-Eintrag löschen"));
  // „Erledigt“: diese Seite neu laden. „Krankmeldung rückgängig machen“ löscht diesen Ausfall-Eintrag – dann zur Sitzung, die wieder an diesem
  // Termin liegt (sonst zur Einheit), statt eine Seite zu laden, die es nicht mehr gibt
  const afterRevise = (u) => {
    const ls = u && Array.isArray(u.lessons) ? u.lessons : null;
    if (!ls || ls.some((x) => x.id === id)) { go("#/lk/s/" + id); return; }
    go(item && item.lessonId && ls.some((x) => x.id === item.lessonId) ? "#/lk/s/" + item.lessonId : "#/lk/u/" + unit.id);
  };
  main.append(h("div", { class: "stack gs-stack" }, ...nn(unit ? reviseBox(unit, { unitLink: true, onChange: afterRevise }) : null, info, parents, del)));
  onLeave(() => noteF.flush());
}
