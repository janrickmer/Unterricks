// weekcal.js – Kalender ganz oben auf der Startseite der Lehrkraft (Umbau 3.H5): die Sitzungen selbst (daysSchedule in planning.js), als Wochenkalender oder
// umschaltbar als Liste (daylist.js). Breit ein Zeitraster Mo–Fr (Einträge nach Uhrzeit, Überschneidungen nebeneinander), schmal eine Liste je Tag – eine
// Struktur, umgeschaltet nur per CSS (styles.css .weekcal). Jeder Eintrag führt zur Sitzung, ein Termin ohne Sitzung („noch nicht geplant“) zur Einheit bzw.
// Klasse. Unter jedem Tag die Knöpfe für Druckaufträge und Gegenstände (daywindow.js). Unterrichtsfreie Tage (Einstellungen) stehen als schraffiertes Band oben.
import { h, clear, icon, store } from "./ui.js";
import { addDays, berlinToday, isoWeek, minutesClock, lessonPast, schoolYearOf } from "./shared.js";
import { daysSchedule, assignLanes, calendarWeek, weekRangeText, dayMonthText, weekLetter, usesWeeks, schoolOf } from "./planning.js";
import { dayButtons } from "./daywindow.js";
import { listNodes, listDays, firstEnd, titleOf, LIST_STEP, LIST_FIRST } from "./daylist.js";
import { onLeave } from "./app.js";

const MIN_SPAN = 40;   // Mindesthöhe eines Eintrags im Raster in Minuten (54 px bei --ppm 1.35px)
export const MODE_KEY = "u.kalender";
export const DAYS_PER_REQUEST = 62;
export const io = { now: () => Date.now(), timer: (fn, ms) => setTimeout(fn, ms), untimer: (t) => clearTimeout(t) };
const setVars = (el, vars) => { for (const [k, v] of Object.entries(vars)) el.style.setProperty(k, String(v)); return el; };

/* A-/B-Wochen im Kopf: nur, wenn es A-/B-Termine gibt → „A-Woche“, je Schule verschieden „Grundschule A-Woche, Gymnasium B-Woche“, sonst "" */
export function weekLettersText(data, monday) {
  const used = new Set();
  for (const c of (data && data.courses) || []) if (c.active !== false && c.times.some((t) => usesWeeks(t.weekdays))) used.add(c.school);
  for (const u of (data && data.units) || []) if (usesWeeks(u.params.weekdays) || (u.params.before || []).some((b) => usesWeeks(b.weekdays))) used.add(schoolOf(u.subject));
  const got = [["gs", "Grundschule"], ["gym", "Gymnasium"]].filter(([s]) => used.has(s)).map(([s, name]) => ({ name, letter: weekLetter(monday, data.weeks && data.weeks[s]) })).filter((x) => x.letter);
  if (!got.length) return "";
  return got.every((x) => x.letter === got[0].letter) ? got[0].letter + "-Woche" : got.map((x) => x.name + " " + x.letter + "-Woche").join(", ");
}

/* load() → Promise mit der Antwort von GET /api/teacher/schedule; loadYear(Schuljahr) → ältere Sitzungen (?year=…); counts(von, bis) → Antwort von
   GET /api/teacher/print-days (ohne sie keine Knöpfe). today bzw. now: Datum und Uhr an der Schule (für Tests fest einstellbar, sonst jedes Mal neu – ein Tab,
   der übers Wochenende offen bleibt, zeigt danach die richtige Woche) */
export function weekCard(load, { today: fixed = null, now: fixedNow = null, loadYear = null, counts = null } = {}) {
  const nowMs = () => (fixedNow != null ? fixedNow : io.now());
  let today = fixed || berlinToday(nowMs()), home = calendarWeek(today), monday = home;
  let mode = store.get(MODE_KEY) === "liste" ? "liste" : "kalender", listFrom = today, listTo = null, data = null, stopped = false, gen = 0, timer = null, dueAt = null, countGen = 0;
  const dayCounts = new Map();
  let lastSig = null, pendingFocus = null;
  const refreshToday = () => { const t = fixed || berlinToday(nowMs()); if (t === today) return false; const wasHome = monday === home; today = t; home = calendarWeek(t); if (wasHome) monday = home; listFrom = t; listTo = null; return true; };

  const title = h("h2", { id: "wk-h" });
  const range = h("p", { class: "wk-range", id: "wk-range", "aria-live": "polite" });
  const prev = h("button", { class: "btn ghost iconbtn", type: "button", "aria-label": "Vorige Woche", onclick: () => move(-7) }, icon("left"));
  const next = h("button", { class: "btn ghost iconbtn", type: "button", "aria-label": "Nächste Woche", onclick: () => move(7) }, icon("right"));
  // aria-disabled statt disabled: der Knopf behält beim Klicken den Fokus
  const back = h("button", { class: "btn ghost small", type: "button", onclick: () => { refreshToday(); const moved = monday !== home; if (moved) monday = home; paint(moved); } }, "Heute");
  const nav = h("div", { class: "wk-nav" }, prev, range, next, back);
  const toggle = h("button", { class: "btn ghost iconbtn wk-mode", type: "button", onclick: () => {
    mode = mode === "liste" ? "kalender" : "liste";
    store.set(MODE_KEY, mode);
    paint();
  } });
  const status = h("p", { class: "wk-status muted", role: "status" });
  const body = h("div", { class: "wk-body skeleton", text: "Lade den Wochenkalender …" });
  const card = h("section", { class: "card weekcal", "aria-labelledby": "wk-h" },
    h("div", { class: "section-title" }, title, h("div", { class: "wk-tools" }, nav, toggle)), status, body);

  function move(n) { refreshToday(); monday = addDays(monday, n); paint(true); }

  /* ältere Schuljahre nachholen, bis date abgedeckt ist (höchstens zehn auf einmal) */
  let yearRun = null;
  function ensureFrom(date) {
    if (!data || !data.from || date >= data.from || !loadYear) return null;
    if (!yearRun) yearRun = (async () => {
      for (let i = 0; i < 10 && data.from > date; i++) {
        const sy = schoolYearOf(addDays(data.from, -1)), r = await loadYear(sy.label);
        data.lessons = [...(Array.isArray(r.lessons) ? r.lessons : []), ...data.lessons]; data.from = r.from || sy.from;
      }
    })().finally(() => { yearRun = null; });
    return yearRun;
  }

  function header() {
    const list = mode === "liste", name = list ? "Als Wochenkalender anzeigen" : "Als Liste anzeigen";
    title.textContent = list ? "Ihre Sitzungen" : "Ihre Woche";
    nav.classList.toggle("hidden", list);
    toggle.setAttribute("aria-label", name); toggle.setAttribute("title", name);
    clear(toggle).append(icon(list ? "calendar" : "list"));
    if (list) return;
    const letters = data ? weekLettersText(data, monday) : "";
    range.textContent = weekRangeText(monday) + " · KW " + isoWeek(monday) + (letters ? " · " + letters : "");
    back.setAttribute("aria-disabled", String(monday === home));
    back.setAttribute("aria-label", monday === home ? "Heute – diese Woche wird schon gezeigt" : "Zur Woche von heute");
  }

  // swap: nach dem Blättern blendet die neue Woche kurz ein („Folie wechseln“, Nachtrag 40 – nur die Deckkraft, keine Lage, nie beim ersten Laden)
  function paint(swap = false) {
    header();
    status.textContent = "";
    if (!data) return;
    const mine = ++gen, first = mode === "liste" ? listFrom : monday;
    const wait = ensureFrom(first);
    if (wait) {
      clear(body); body.classList.add("skeleton"); body.textContent = "Lade ältere Sitzungen …";
      wait.then(() => { if (mine === gen) paint(swap); }, (e) => { if (mine === gen) showError("Die älteren Sitzungen ließen sich nicht laden: " + ((e && e.message) || e), () => paint(swap)); });
      return;
    }
    clear(body); body.classList.remove("skeleton");
    const now = nowMs();
    if (mode === "liste") body.append(...listBody(now));
    else body.append(...weekBody(data, monday, today, now));
    lastSig = signature(now);
    paintCounts();
    loadCounts();
    if (swap) { body.classList.remove("wk-swap"); void body.offsetWidth; body.classList.add("wk-swap"); }
  }

  function listBody(now) {
    if (listTo === null) listTo = firstEnd(data, today, now);
    const days = listDays(data, listFrom, listTo, now), made = listNodes({ days, freeDays: data.freeDays, from: listFrom, to: listTo, today, now });
    const more = h("button", { class: "btn ghost small dl-more", type: "button", onclick: () => extend(1) }, "Weitere anzeigen");
    const earlier = h("button", { class: "btn ghost small dl-earlier", type: "button", onclick: () => extend(-1) }, "Frühere anzeigen");
    const empty = made.nodes.length ? null : h("p", { class: "muted", text: "In diesem Zeitraum ist kein Unterricht eingetragen." });
    return [earlier, h("div", { class: "dl" }, made.nodes, empty), more];
  }
  async function extend(dir) {
    if (!data) return;
    const oldFrom = listFrom, oldTo = listTo;
    if (dir < 0) listFrom = addDays(listFrom, -LIST_STEP); else listTo = addDays(listTo, LIST_STEP);
    const wait = ensureFrom(listFrom);
    if (wait) { try { await wait; } catch (e) { listFrom = oldFrom; status.textContent = "Die älteren Sitzungen ließen sich nicht laden: " + ((e && e.message) || e); return; } }
    paint();
    // der Fokus steht am ersten neuen Tag; gibt es keinen, bleibt er auf dem (neu gezeichneten) Knopf
    const heads = [...body.querySelectorAll(".dl-h")], fresh = heads.find((x) => { const d = x.id.slice(5); return dir < 0 ? d < oldFrom : d > oldTo; });
    if (fresh) { fresh.focus(); status.textContent = ""; }
    else { const b = body.querySelector(dir < 0 ? ".dl-earlier" : ".dl-more"); if (b) b.focus(); status.textContent = "In diesen zwei Wochen ist kein Unterricht eingetragen."; }
  }

  /* Was die Ansicht gerade zeigen müsste (Einträge, „vergangen“, „Entfällt“) – nur wenn sich das ändert, wird neu gezeichnet, damit Fokus und Lage bleiben */
  function signature(now) {
    const days = mode === "liste" ? listDays(data, listFrom, listTo || addDays(today, LIST_FIRST - 1), now) : daysSchedule(data, monday, addDays(monday, 6), now).days;
    return mode + today + JSON.stringify([days.map((d) => [d.date, d.off, d.free, [...d.timed, ...d.untimed].map((e) => [e.href, e.time, e.minutes, e.label, e.title, e.kind, e.planned, lessonPast(e.date, e.time, e.minutes, now)])]), data.weeks]);
  }
  // Zeit ist vergangen oder die Daten sind neu: Einträge nachziehen (nie unter einem offenen Fenster), sonst nur die Knöpfe neu laden
  function refresh() {
    const newDay = refreshToday();
    if (!newDay && (!data || lastSig === null || document.querySelector(".modal-back") || signature(nowMs()) === lastSig)) { loadCounts(); return; }
    repaint();
  }
  // neu zeichnen, ohne den Fokus zu verlieren: Link, Knopf eines Tages, „Frühere/Weitere anzeigen“ oder Überschrift eines Tages
  const focusKey = (el) => el.getAttribute("href") || el.getAttribute("data-daybtn") || el.getAttribute("id") || ["dl-more", "dl-earlier"].find((c) => el.classList.contains(c)) || null;
  function repaint() {
    const a = document.activeElement, key = a && body.contains(a) ? focusKey(a) : null;
    paint();
    if (!key) return;
    const find = () => [...body.querySelectorAll("a, button, h3")].find((x) => focusKey(x) === key);
    const again = find();
    if (again) again.focus();
    else if (key.includes("|")) pendingFocus = find;   // der Knopf eines Tages kommt erst mit der neuen Zählung
  }
  const dataOf = (r) => ({ units: (r && r.units) || [], frames: (r && r.frames) || [], courses: (r && r.courses) || [], lessons: (r && r.lessons) || [], freeDays: (r && r.freeDays) || [], weeks: (r && r.weeks) || null, from: (r && r.from) || null });
  // zurück im Tab: die Daten neu holen (inzwischen angelegte Sitzungen); schon nachgeladene ältere Schuljahre bleiben
  async function reload() {
    if (!data) return;
    let r;
    try { r = await load(); } catch (e) { console.warn(e); refresh(); return; }
    if (stopped) return;
    const fresh = dataOf(r);
    if (fresh.from && data.from && data.from < fresh.from) { fresh.lessons = [...data.lessons.filter((l) => l.date < fresh.from), ...fresh.lessons]; fresh.from = data.from; }
    data = fresh;
    refresh();
  }

  /* ---------- Knöpfe je Tag ---------- */
  const visibleRange = () => (mode === "liste" ? [listFrom, listTo || addDays(today, LIST_FIRST - 1)] : [monday, addDays(monday, 6)]);
  function paintCounts() {
    if (!counts) return;
    let rows = 0;
    for (const box of body.querySelectorAll(".wk-knopf")) {
      const date = box.dataset.date, c = date < today ? undefined : dayCounts.get(date);   // vergangene Tage nie, auch nach einem Tageswechsel
      dayButtons(box, date, c);
      if (c && box.closest(".wk-day")) rows = Math.max(rows, (c.files > 0 ? 1 : 0) + (c.items > 0 ? 1 : 0));
    }
    const grid = body.querySelector(".wk-grid");
    if (grid) { grid.style.setProperty("--krows", String(rows)); grid.classList.toggle("has-knopf", rows > 0); }
  }
  async function loadCounts() {
    if (!counts || stopped) return;
    let [from, to] = visibleRange();
    if (from < today) from = today;
    if (to < from) return;
    const mine = ++countGen, found = [];
    let refreshAt = null, serverNow = null;
    try {
      for (let a = from; a <= to; a = addDays(a, DAYS_PER_REQUEST)) {
        const b = addDays(a, DAYS_PER_REQUEST - 1), r = await counts(a, b < to ? b : to);
        found.push(...(r.days || []));
        // der früheste Zeitpunkt zählt (in einer langen Liste liefert nur das erste Stück die Sitzungen von heute)
        if (Number.isFinite(r.refreshAt) && Number.isFinite(r.now) && (refreshAt === null || r.refreshAt < refreshAt)) { refreshAt = r.refreshAt; serverNow = r.now; }
      }
    } catch (e) { console.warn(e); return; }   // beim nächsten Zurückkehren in den Tab erneut
    if (mine !== countGen || stopped) return;
    for (const d of [...dayCounts.keys()]) if (d >= from && d <= to) dayCounts.delete(d);
    for (const d of found) dayCounts.set(d.date, d);
    paintCounts();
    if (pendingFocus) { const b = pendingFocus(); pendingFocus = null; if (b && (!document.activeElement || document.activeElement === document.body)) b.focus(); }
    // zum nächsten Ende einer Sitzung von heute und um Mitternacht (refreshAt des Servers)
    if (timer !== null) io.untimer(timer);
    timer = null; dueAt = null;
    if (refreshAt !== null) {
      const wait = Math.min(Math.max(refreshAt - serverNow, 1000), 25 * 3600e3) + 1500;
      dueAt = io.now() + wait;
      timer = io.timer(() => { timer = null; if (!card.isConnected) return; refresh(); }, wait);
    }
  }

  // zurück im Tab (z. B. am nächsten Morgen): neues Datum übernehmen und die Knöpfe neu laden; ohne Karte im Dokument meldet sich der Zuhörer ab
  const stop = () => { stopped = true; if (timer !== null) io.untimer(timer); timer = null; document.removeEventListener("visibilitychange", onVis); };
  function onVis() {
    if (!card.isConnected) { stop(); return; }
    if (document.visibilityState !== "visible") return;
    reload();   // zeichnet bei Bedarf neu und lädt die Knöpfe
  }
  document.addEventListener("visibilitychange", onVis);
  onLeave(stop);

  function showError(text, again) {
    clear(body); body.classList.remove("skeleton");
    body.append(h("p", { class: "err", role: "alert", text }));
    if (again) body.append(h("button", { class: "btn", type: "button", onclick: again }, "Erneut versuchen"));
  }
  paint();
  Promise.resolve().then(load).then((r) => {
    data = dataOf(r);
    paint();
  }, (e) => showError("Der Wochenkalender ließ sich nicht laden: " + ((e && e.message) || e)));
  return card;
}

/* Text eines unterrichtsfreien Eintrags am Tag: „Herbstferien – unterrichtsfrei (Gymnasium)“ (beide Schulen: „(Grundschule und Gymnasium)“) */
export const freeBandText = (f) => f.label + " – unterrichtsfrei (" + (f.scope === "both" ? "Grundschule und Gymnasium" : f.scope === "gs" ? "Grundschule" : "Gymnasium") + ")";
// Band über den Einträgen: im Raster so hoch wie das höchste der Woche (gemessen, damit die Zeitachse passt)
function fitBands(grid) {
  const bands = [...grid.querySelectorAll(".wk-fband")];
  if (!bands.length) return;
  const fit = () => {
    if (!grid.isConnected) return;
    grid.style.setProperty("--fb", "auto");
    const hmax = Math.max(0, ...bands.map((b) => b.getBoundingClientRect().height));   // mit Rand und Innenabstand
    grid.style.setProperty("--fb", Math.ceil(hmax) + "px");
  };
  (typeof requestAnimationFrame === "function" ? requestAnimationFrame : setTimeout)(fit);
  if (typeof ResizeObserver === "function") { let w = 0; const ro = new ResizeObserver((es) => { if (!grid.isConnected) { ro.disconnect(); return; } const nw = Math.round(es[0].contentRect.width); if (nw !== w) { w = nw; fit(); } }); ro.observe(grid); }
}
const knopfBox = (date) => h("div", { class: "wk-knopf", dataset: { date } });
const offText = (d) => "Entfällt: " + d.off.map((o) => o.subjectShort + " " + o.label + (o.reason ? " (" + o.reason + ")" : "")).join(", ");

function weekBody(data, monday, today, now) {
  const w = daysSchedule(data, monday, addDays(monday, 6), now), week = w.days.slice(0, 5), weekend = w.days.slice(5);
  const all = week.flatMap((d) => [...d.timed, ...d.untimed]), anyFree = week.some((d) => d.free.length);
  const out = [];
  const extra = weekend.filter((d) => d.timed.length || d.untimed.length);
  if (!all.length && !week.some((d) => d.off.length) && !anyFree && !extra.length)
    return [h("p", { class: "muted wk-empty", text: "In dieser Woche ist kein Unterricht eingetragen. Den Stundenplan Ihrer Klassen und Kurse finden Sie in den Einstellungen unter „Stundenplan“; Unterrichtseinheiten übernehmen ihn und erscheinen hier, sobald sie Beginn und Ende haben." })];
  const timed = week.flatMap((d) => d.timed), urows = Math.max(0, ...week.map((d) => d.untimed.length));
  const from = timed.length ? Math.floor(Math.min(...timed.map((e) => e.start)) / 60) * 60 : 0;
  const to = timed.length ? Math.min(24 * 60, Math.ceil(Math.max(...timed.map((e) => Math.max(e.end, e.start + MIN_SPAN))) / 60) * 60) : 0;
  const grid = setVars(h("div", { class: "wk-grid" + (timed.length ? "" : " no-time") + (anyFree ? " has-free" : "") }), { "--span": to - from, "--urows": urows, "--ugap": urows ? ".45rem" : "0px", "--krows": 0 });
  if (timed.length) {   // Zeitachse – nur im breiten Raster sichtbar
    const axis = h("div", { class: "wk-axis", "aria-hidden": "true" }, urows ? h("span", { class: "wk-ax-u", text: "ohne Uhrzeit" }) : null);
    const marks = h("div", { class: "wk-ax-m" });
    for (let m = from; m <= to; m += 60) marks.append(setVars(h("span", { text: minutesClock(m) }), { "--m": m - from }));
    axis.append(marks); grid.append(axis);
  }
  const ol = h("ol", { class: "wk-days" });
  for (const d of week) {
    const isToday = d.date === today, hid = "wk-d" + d.day, allFree = !!(d.freeFor.gs && d.freeFor.gym);
    const li = h("li", { class: "wk-day" + (isToday ? " today" : "") + (allFree ? " free-all" : d.free.length ? " free-part" : ""), "aria-labelledby": hid, "aria-current": isToday ? "date" : null },
      h("h3", { class: "wk-dh", id: hid }, h("span", { class: "sr-only", text: d.name + ", " + dayMonthText(d.date) + (isToday ? " – heute" : "") }),
        h("span", { "aria-hidden": "true", title: isToday ? "heute" : null }, h("span", { class: "wk-wd", text: d.name.slice(0, 2) }), " ", h("time", { datetime: d.date, text: d.date.slice(8, 10) + "." + d.date.slice(5, 7) + "." }))),
      knopfBox(d.date));
    // unterrichtsfrei (Einstellungen): Band mit Text – an Tagen ohne Eintrag leer (nur im Raster, damit die Zeitachse passt)
    if (anyFree) li.append(d.free.length ? h("div", { class: "wk-fband" }, d.free.map((f) => h("p", { class: "wk-free", dataset: { scope: f.scope }, text: freeBandText(f) })))
      : h("div", { class: "wk-fband empty", "aria-hidden": "true" }));
    if (urows) li.append(h("ul", { class: "wk-untimed", "aria-label": "ohne Uhrzeit" }, d.untimed.map((e) => h("li", null, entry(e, d, now)))));
    if (timed.length) {
      const track = h("ul", { class: "wk-track", "aria-label": "mit Uhrzeit" });
      for (let m = from + 60; m < to; m += 60) track.append(setVars(h("li", { class: "wk-hl", "aria-hidden": "true" }), { "--m": m - from }));
      assignLanes(d.timed, MIN_SPAN);
      for (const e of d.timed) track.append(setVars(h("li", { class: "wk-slot" }, entry(e, d, now)), { "--m": e.start - from, "--dur": Math.max(e.end - e.start, MIN_SPAN), "--lane": e.lane, "--lanes": e.lanes }));
      li.append(track);
    }
    if (d.off.length) li.append(h("p", { class: "wk-off", text: offText(d) }));
    if (!d.timed.length && !d.untimed.length && !d.off.length && !d.free.length) li.append(h("p", { class: "wk-none", text: "kein Unterricht" }));
    ol.append(li);
  }
  grid.append(ol);
  if (anyFree) fitBands(grid);
  out.push(grid);
  // Sitzungen am Wochenende unter dem Raster, je Tag eine Zeile mit Links (und den Knöpfen des Tages)
  for (const d of extra) {
    const list = [...d.timed, ...d.untimed];
    out.push(h("div", { class: "wk-weekend" }, h("p", { class: "wk-wkline" }, "Außerdem am " + d.name.slice(0, 2) + ", " + d.date.slice(8, 10) + "." + d.date.slice(5, 7) + ".: ",
      list.map((e, i) => [i ? ", " : null, h("a", { href: e.href, text: (e.time ? e.time + " " : "") + e.subjectShort + " " + e.label + " – " + titleOf(e) })])), knopfBox(d.date)));
  }
  if (week.some((d) => d.untimed.length))
    out.push(h("p", { class: "hint wk-hint", text: "„ohne Uhrzeit“: Im Stundenplan dieser Einheiten fehlt die Uhrzeit – tragen Sie sie in der Unterrichtseinheit ein, dann erscheint der Unterricht im Zeitraster." }));
  return out;
}

// Im Raster: short = zu niedrig für drei Zeilen (Beginn und Klasse teilen sich eine Zeile), lane = Spur geteilt mit einer Überschneidung (die Zeitzeile
// entfällt, die Lage am Raster zeigt die Zeit; Fach und Klasse dürfen umbrechen). Uhrzeit, Klausur und Titel stehen immer im Linktext (sr-only) und im Tooltip.
function entry(e, d, now = Date.now()) {
  // vergangene Termine (Nachtrag 49, Wunsch der Lehrkraft vom 29.11.2026): grauer statt farbiger Block – weiter anklickbar
  const past = lessonPast(e.date, e.time, e.minutes, now);
  const exam = e.kind === "klausur", open = !e.planned && !exam, short = !e.time || e.minutes < 56, lane = (e.lanes || 1) > 1, free = e.onFree ? "liegt auf einem unterrichtsfreien Tag (" + e.onFree + ")" : "";
  const when = e.time ? e.time + "–" + e.endTime : "ohne Uhrzeit, " + e.minutes + " Minuten";
  // Grundschule (Kennzeichnung „Grundschule“ vor allem anderen, auch im Tooltip und für Screenreader)
  const gs = e.gs ? "Grundschule, " : "", name = titleOf(e);
  return h("a", { class: "wk-ev" + (past ? " past" : "") + (open ? " open" : "") + (exam ? " exam" : "") + (short ? " short" : "") + (lane ? " lane" : "") + (free ? " onfree" : ""), href: e.href,
    dataset: { schule: e.gs ? "gs" : "gym" },
    title: gs + (e.time ? e.time + "–" + e.endTime + " " : "") + (e.gs ? "" : e.subjectShort + " ") + e.label + (exam ? " – Klausur" : "") + " – " + name + (free ? " – " + free : "") },
    h("span", { class: "sr-only", text: gs + d.name + ", " + dayMonthText(d.date) + ", " + when + (exam ? ", Klausur" : "") + (free ? ", Sitzung " + free : "") + (past ? ", vergangen" : "") + ": " }),
    h("span", { class: "wk-time", "aria-hidden": "true" }, exam ? h("span", { class: "wk-exam", text: "Klausur" }) : null, exam ? " · " : null,
      e.time ? [h("span", { class: "wk-t1", text: e.time }), h("span", { class: "wk-t2", text: "–" + e.endTime })] : "ohne Uhrzeit · " + e.minutes + " Min."),
    h("span", { class: "wk-who" }, h("span", { class: "ftag", dataset: { schule: e.gs ? "gs" : "gym" }, text: e.subjectShort }), h("strong", { text: e.label }), exam ? h("span", { class: "wk-exam wk-exam-l", "aria-hidden": "true", text: "Klausur" }) : null),
    h("span", { class: "wk-t", text: name }),
    free ? h("span", { class: "wk-onfree", "aria-hidden": "true", text: "unterrichtsfrei" }) : null);
}
