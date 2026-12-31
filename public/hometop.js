// hometop.js – oberer Teil der Startseite der Lehrkraft (beide Schulen): Kalender bzw. Liste (Umbau 3.H5, ganz oben), darunter der Kasten für Hinweise
// (Sicherung und Platte, „Einheit überarbeiten“), die Druckaufträge (zugeklappt), die Gegenstände zum Einpacken und der Podcast. In den 90 Minuten vor dem Beginn
// der ersten Stunde eines Tages (in der die Lehrkraft selbst unterrichtet; Nachtrag 53) ordnet die Seite unter Kalender und Hinweisen um: Podcast (nur, wenn
// einer hochgeladen und abspielbar ist), Gegenstände, Druckliste. Läuft laut Termin gerade eine Sitzung (Beginn bis geplantes Ende), steht ganz oben der
// Vorschlag, genau diese Sitzung zu öffnen. Die Daten dazu kommen aus derselben Antwort wie die Druckaufträge (GET /api/teacher/print-next: todaySessions,
// firstStart); die Reihenfolge wird zu jeder Grenze (Fenster beginnt/endet, Sitzung beginnt/endet), beim Zurückkehren in den Tab und nach jedem Neuladen der
// Daten neu bestimmt. Nur DOM-APIs, kein innerHTML.
import { h, icon } from "./ui.js";
import { onLeave } from "./app.js";
import { tapi } from "./teacher.js";
import { berlinTime, fmtClockBerlin, subjectShort, classShort } from "./shared.js";
import { weekCard } from "./weekcal.js";
import { printNextCards } from "./printnext.js";
import { podcastCard } from "./podcast.js";
import { hintsCard } from "./planhints.js";

export const MORNING_MIN = 90;
export const NOW_TITLE = "Sie sind gerade im Unterricht";
export const io = { now: () => Date.now(), timer: (fn, ms) => setTimeout(fn, ms), untimer: (t) => clearTimeout(t) };

const startOf = (s) => (s && s.date && s.startTime ? berlinTime(s.date, s.startTime) : null);
const away = (s) => !!(s && (s.selbstlern || s.substitute));

/* Reine Funktion: d = Antwort von print-next ({todaySessions, firstStart}), now in ms → {morning, current: [Sitzungen], nextAt (ms|null)}
   morning: now liegt in [firstStart − 90 min, firstStart); current: Sitzungen von heute mit Beginn ≤ now < geplantem Ende, in denen die Lehrkraft da ist
   (ohne Selbstlern-Phase und aktive Vertretung); nextAt: die nächste Grenze nach now (Fenster, Beginn oder Ende einer Sitzung) */
export function homeState(d, now) {
  const ss = d && Array.isArray(d.todaySessions) ? d.todaySessions : [];
  const first = d && Number.isFinite(d.firstStart) ? d.firstStart : null;
  const from = first === null ? null : first - MORNING_MIN * 60e3;
  const morning = first !== null && now >= from && now < first;
  const current = ss.filter((s) => { const a = startOf(s); return !away(s) && a !== null && Number.isFinite(s.endsAt) && a <= now && now < s.endsAt; });
  const marks = [from, first];
  for (const s of ss) if (!away(s)) marks.push(startOf(s), Number.isFinite(s.endsAt) ? s.endsAt : null);
  const next = marks.filter((t) => Number.isFinite(t) && t > now).sort((a, b) => a - b)[0];
  return { morning, current, nextAt: next === undefined ? null : next };
}

/* Zeile einer laufenden Sitzung: Uhrzeit, Fach bzw. „Grundschule“, Klasse bzw. Kurs, Titel */
export const nowLine = (s) => {
  const gs = s.school === "gs", t = s.startTime ? s.startTime + (Number.isFinite(s.endsAt) ? "–" + fmtClockBerlin(s.endsAt) : "") + " Uhr" : "";
  return [t, gs ? "Grundschule" : subjectShort(s.subject), gs ? (s.course ? s.course.short : s.label || "") : classShort(s.klass)].filter(Boolean).join(" · ") + (s.title ? " – " + s.title : "");
};

/* Karte „Sie sind gerade im Unterricht“ mit je einem Knopf „Diese Sitzung öffnen“ (bei zwei gleichzeitigen Sitzungen beide) */
function nowCard(list) {
  return h("section", { class: "card nowlesson", id: "nowlesson", "aria-labelledby": "nowlesson-h" },
    h("div", { class: "nl-head" }, h("span", { class: "nl-ico", "aria-hidden": "true" }, icon("play")), h("h2", { id: "nowlesson-h", text: NOW_TITLE })),
    h("ul", { class: "nl-list" }, list.map((s) => h("li", { class: "nl-item", dataset: { lesson: s.id } },
      h("p", { class: "nl-line", id: "nl-" + s.id, text: nowLine(s) }),
      h("a", { class: "btn primary nl-open", href: "#/lk/s/" + s.id, "aria-describedby": "nl-" + s.id }, icon("arrow"), "Diese Sitzung öffnen")))));
}

/* → {el}: Container mit Kalender (bzw. Liste), Kasten für Hinweise, Druckaufträgen, Gegenständen und Podcast; ordnet sich selbst. Nach dem Aufbau der Seite anlegen
   (meldet sich mit onLeave ab). anchor = davor gehören die Hinweise zur Sicherung (teacher.js), layout() danach aufrufen. */
export function homeTop() {
  const el = h("div", { class: "hometop" });
  let data = null, playable = false, timer = null, stopped = false, nowEl = null, nowKey = "";
  // Kasten für Hinweise (Umbau 3.H5): Sicherung und Platte (teacher.js, sicherungHinweise vor dem Anker) und „Einheit überarbeiten“ (3.H4); ohne Inhalt verborgen
  const hints = hintsCard(), anchor = h("span", { class: "hidden", "aria-hidden": "true" }), box = h("div", { class: "hinweise hidden", id: "hinweise" }, anchor);
  const week = weekCard(async () => { const d = await tapi("GET", "/api/teacher/schedule"); hints.show(d && d.hints); layout(); return d; },
    { loadYear: (year) => tapi("GET", "/api/teacher/schedule?year=" + encodeURIComponent(year)), counts: (from, to) => tapi("GET", "/api/teacher/print-days?from=" + from + "&to=" + to) });
  const { card: prints, pack } = printNextCards(undefined, { onData: (d) => { data = d; layout(); } });
  const podcast = podcastCard(undefined, { onMode: (m) => { playable = m === "players"; layout(); } });
  function layout() {
    if (stopped) return;
    const st = homeState(data, io.now());
    const key = JSON.stringify(st.current.map((s) => [s.id, nowLine(s)]));
    if (key !== nowKey) { nowKey = key; const old = nowEl; nowEl = st.current.length ? nowCard(st.current) : null; if (old && nowEl) old.replaceWith(nowEl); else if (old) old.remove(); }
    if (hints.any()) { if (hints.el.parentNode !== box) box.append(hints.el); } else if (hints.el.parentNode === box) hints.el.remove();
    box.classList.toggle("hidden", !hints.any() && !box.querySelector(".sich-hinweise, .impr-hinweis"));
    // Nachtrag 53 gilt nur noch unter Kalender und Hinweisen (Umbau 3.H5): Podcast, Gegenstände, Druckaufträge
    const order = [nowEl, week, box, ...(st.morning ? [playable ? podcast : null, pack, prints, playable ? null : podcast] : [prints, pack, podcast])].filter(Boolean);
    el.classList.toggle("morning", st.morning);
    // nur verschieben, was nicht schon an seinem Platz steht – ein verschobenes Element verlöre sonst den Fokus (er kommt zurück, falls doch)
    const had = el.contains(document.activeElement) ? document.activeElement : null;
    order.forEach((x, i) => { if (el.children[i] !== x) el.insertBefore(x, el.children[i] || null); });
    if (had && had.isConnected && document.activeElement !== had) had.focus({ preventScroll: true });
    if (timer !== null) { io.untimer(timer); timer = null; }
    if (st.nextAt !== null) timer = io.timer(() => { timer = null; layout(); }, Math.min(Math.max(st.nextAt - io.now() + 500, 1000), 2 ** 31 - 1));
  }
  // nach Ruhezustand oder Tab-Wechsel: der Zeitgeber zählt die Schlafzeit nicht immer mit
  const onVis = () => { if (document.visibilityState === "visible" && el.isConnected) layout(); };
  document.addEventListener("visibilitychange", onVis);
  window.addEventListener("focus", onVis);
  onLeave(() => { stopped = true; if (timer !== null) io.untimer(timer); document.removeEventListener("visibilitychange", onVis); window.removeEventListener("focus", onVis); });
  layout();
  return { el, prints, pack, week, podcast, anchor, layout };
}
