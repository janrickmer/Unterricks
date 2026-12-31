// app.js – Einstieg: Router und Schüleransicht. Die Lehrkräfteansicht wird erst bei Bedarf geladen (teacher.js).
import { h, $, clear, store, deviceId, api, apiUrl, wsUrl, ApiError, toast, errToast, busy, confirmDialog, copyText, fmtBytes, fmtDate, fmtClock, fileIcon, downloadUrl, downloadBlob, topbar, icon, setFach, pageHead, modal, openLayer, settleIn, bandShown, logoMark, loginFoils, firstLay, privacyLink } from "./ui.js";
import { SUBJECTS, CLASS_GROUPS, subjectName, formatCode, normalizeCode, fmtDay, fmtDayLong, classShort, isAnalogClass, webUrlLabel, fmtClockBerlin, fmtDayBerlin } from "./shared.js";
import { paintPortalPreview } from "./portalview.js";
import { codeSlideDom } from "./codeslide.js";
import { timerBand } from "./timerband.js";
import { renderMarkdown } from "./markdown.js";
import { slideViewer } from "./slideviewer.js";
import { slideOverlay } from "./tafelview.js";
import { termCards } from "./termcards.js";
import { CONTENTS_TITLE } from "./phasetexts.js";
import { studentPoll, pollResults } from "./pollview.js";
import { POLL_STUDENT } from "./polls.js";
// Nachtrag 54: Wortwolke und Textbündel – Eingabe unter der Live-Präsentation, Ergebnisse ganz unten
import { studentCollect, collectResults } from "./collectview.js";
import { COLLECT_STUDENT } from "./collects.js";
import { studentWippes, studentPlenum } from "./wippeview.js";
import { WIPPE_TEXT, PLENUM_TEXT } from "./wippe.js";
import { lazy, isModuleError, pageFailed, navCheckDue, navBlockers, beforeRoute, waitPage, holdReload, beforeReload, installUpdateChecks } from "./update.js";
import { fbAgainItem } from "./fbagain.js";
import { revealWatch, latestOnly } from "./reveal.js";
// Nachtrag 44 (Teil 2): Hinweis „nicht die aktuellste Sitzung“ und Text zur Code-Eingabe
import { newerNote, wantCodeFocus, takeCodeFocus, dropCodeFocus } from "./newernote.js";
// Nachtrag 50: bisherige Sitzungen derselben Einheit (aufklappbar, ganz unten)
import { unitSessionsBox } from "./unitsessions.js";
import { CODE_WHERE_TEXT, NEWER_RECHECK_MS } from "./shared.js";

// Nie in fremden Seiten eingebettet anzeigen: Auf GitHub Pages fehlen die Schutz-Header (frame-ancestors gilt nicht als <meta>)
if (window.top !== window.self) { document.documentElement.hidden = true; throw new Error("Unterricks lässt sich nicht in andere Seiten einbetten."); }

const app = document.getElementById("app");
let disposers = [];
export const onLeave = (fn) => disposers.push(fn);
function leave() { for (const fn of disposers.splice(0)) { try { fn(); } catch {} } }
export function render(...nodes) { leave(); setFach(null); clear(app).append(...nodes); window.scrollTo(0, 0); bandShown(app); settleIn([...app.children].find((c) => c.tagName === "MAIN")); }
export const go = (hash) => { if (location.hash === hash) route(); else location.hash = hash; };

const S = { get token() { return store.get("u.stoken"); }, set token(v) { if (v) store.set("u.stoken", v); else store.del("u.stoken"); } };

/* ---------- Gerät der Schüler:innen (Nachtrag 50, Wunsch der Lehrkraft vom 29.11.2026: kein Passwort mehr) ----------
 * Wer die Seite öffnet, bekommt still ein Gerät (Token im Browser). Zugriff auf eine Sitzung gibt erst ihr Sitzungscode bzw. ihr Schüler-Link – und erst ab
 * ihrem Beginn laut Kalender. Eine Abmeldung nach 90 Minuten gibt es nicht mehr. */
const beforeExpire = new Set();
/* Seiten mit ungespeichertem Stand (Escape-Room) sichern ihn vor einem Neuladen (der Name stammt aus der Zeit mit Abmeldung) */
export function onStudentExpire(fn) { beforeExpire.add(fn); onLeave(() => beforeExpire.delete(fn)); }
// „Jetzt neu laden“ nach einem Update (update.js): im Escape-Room geht es nach dem Neuladen dort weiter
beforeReload(() => { for (const fn of [...beforeExpire]) { try { fn(); } catch {} } });
/* für ältere Teile (Escape-Room): es gibt keine Frist mehr */
export const studentAuthLeft = () => {};
/* Gerät unbekannt (401, z. B. nach dem Zurücksetzen von Unterricks): Token vergessen, zur Startseite. true = erledigt */
export function studentAuthFailed(e) {
  if (!e || e.status !== 401) return false;
  S.token = null; go("#/");
  return true;
}
// Gerät sicherstellen: ohne Token (erster Besuch) legt die Seite eines an – ohne Passwort
async function ensureDevice() {
  if (S.token) return S.token;
  const r = await api("POST", "/api/student/login", { body: { deviceId: deviceId() } });
  S.token = r.token;
  return r.token;
}
// Anfrage als Schüler:in; ist das Gerät dem Server unbekannt, legt die Seite ein neues an und fragt einmal neu
const sapi = async (method, path, o = {}) => {
  await ensureDevice();
  try { return await api(method, path, { ...o, token: S.token }); }
  catch (e) {
    if (!e || e.status !== 401) throw e;
    S.token = null; await ensureDevice();
    return api(method, path, { ...o, token: S.token });
  }
};
const footer = (beamer = false) => h("footer", { class: "footer" }, h("a", { href: "#/lehrkraft" }, "Lehrkräfte"),
  // nur auf der Startseite: ein Gerät am Beamer (z. B. Schul-iPad an Apple TV) für die Präsentation (Nachtrag 15)
  beamer ? [h("span", { class: "footsep", "aria-hidden": "true", text: "·" }), h("a", { href: "#/beamer", class: "footbeamer" }, "Dieses Gerät als Beamer verwenden")] : null,
  h("span", { class: "footsep", "aria-hidden": "true", text: "·" }), privacyLink());

/* ---------- Noch nicht gestartet (Nachtrag 50) ----------
 * Kasten mit dem Text des Servers und – wenn eingetragen – dem Beginn laut Kalender. Zum Beginn fragt die Seite selbst noch einmal (retry), ebenso nach
 * dem Aufwachen des Geräts; „Erneut prüfen“ geht jederzeit. */
export const NOT_STARTED_HEAD = "Diese Unterrichtssitzung hat noch nicht begonnen";
function pendingBox({ message, startsAt }, recheck) {
  const when = Number.isFinite(startsAt) ? h("p", { class: "pend-when" }, "Sie beginnt laut Kalender am ", h("strong", { text: fmtDayBerlin(startsAt) + " um " + fmtClockBerlin(startsAt) + " Uhr" }),
    ". Dann öffnet sich die Sitzung hier von selbst.") : h("p", { class: "pend-when", text: "Für diese Sitzung ist noch kein Termin eingetragen – sie öffnet sich, sobald deine Lehrkraft ihn einträgt und die Sitzung beginnt." });
  const again = h("button", { class: "btn", type: "button", onclick: () => recheck() }, "Erneut prüfen");
  const box = h("section", { class: "card pending-box", role: "status", "aria-labelledby": "pend-h" },
    h("h2", { id: "pend-h", text: NOT_STARTED_HEAD }), h("p", { text: message || "Die Unterrichtssitzung, zu der dieser Link gehört, wurde noch nicht gestartet. Du kannst die Sitzungsdaten deshalb noch nicht einsehen." }),
    when, h("div", { class: "row" }, again));
  // zum Beginn (spätestens alle 5 Minuten, frühestens nach 5 Sekunden) und beim Aufwachen erneut prüfen
  let t = null;
  const arm = () => { clearTimeout(t); const due = Number.isFinite(startsAt) ? Math.max(5000, startsAt - Date.now() + 1500) : 300000; t = setTimeout(() => { if (box.isConnected) recheck(); }, Math.min(due, 300000)); };
  const onVis = () => { if (!box.isConnected) { document.removeEventListener("visibilitychange", onVis); return; } if (document.visibilityState === "visible" && Number.isFinite(startsAt) && Date.now() >= startsAt) recheck(); };
  document.addEventListener("visibilitychange", onVis);
  onLeave(() => { clearTimeout(t); document.removeEventListener("visibilitychange", onVis); });
  arm();
  return box;
}

/* ---------- Sitzungscode eingeben (Startseite und „Meine Sitzungen“) ----------
 * Erst der Code; kennt das Gerät Fach und Klasse noch nicht (bzw. passen sie nicht), danach die Auswahl – gespeichert für die nächsten Codes. Ist die Sitzung
 * noch nicht gestartet, steht hier der Kasten „noch nicht begonnen“. → Element */
function codeEntry({ focus = false } = {}) {
  const wrap = h("div", { class: "stack code-entry" });
  const code = h("input", { id: "code", inputmode: "text", autocapitalize: "characters", autocomplete: "off", spellcheck: "false", placeholder: "z. B. K7Q-M4X", maxlength: "9", class: "codein", "aria-describedby": "code-h" });
  const msg = h("p", { class: "err", role: "alert" });
  const btn = h("button", { class: "btn primary big", type: "submit" }, "Sitzung öffnen", icon("arrow"));
  const extra = h("div");   // Auswahl von Fach und Klasse bzw. „noch nicht begonnen“
  let lockTimer = null;
  onLeave(() => clearInterval(lockTimer));
  const lock = (sec) => {
    clearInterval(lockTimer); btn.disabled = true;
    const end = Date.now() + sec * 1000;
    const tick = () => { const left = Math.ceil((end - Date.now()) / 1000); if (left <= 0) { clearInterval(lockTimer); btn.disabled = false; msg.textContent = ""; return; } msg.textContent = "Zu viele falsche Codes. Bitte warte noch " + left + " Sekunden."; };
    tick(); lockTimer = setInterval(tick, 500);
  };
  const showChooser = (c, note) => {
    clear(extra).append(h("div", { class: "card choose-card" }, h("h2", { id: "choose-h", text: "Wähle dein Fach und deine Klasse" }),
      h("p", { class: "small", text: note || "Das fragt die Seite nur beim ersten Mal – danach merkt sich dieses Gerät deine Auswahl." }),
      chooser({}, () => { clear(extra); join(c); })));
    const f = extra.querySelector("#choose-h"); if (f) { f.tabIndex = -1; f.focus({ preventScroll: false }); }
  };
  async function join(c) {
    msg.textContent = "";
    await busy(btn, async () => {
      try {
        const r = await sapi("POST", "/api/student/join", { body: { code: c } });
        if (r.state === "open" && r.lesson) { go("#/schueler/s/" + r.lesson.id); return; }
        clear(extra).append(pendingBox(r, () => join(c)));
      } catch (err) {
        if (err.code === "need_profile") showChooser(c);
        else if (err.code === "wrong_class") { msg.textContent = err.message; showChooser(c, "Passt deine Auswahl nicht? Wähle hier Fach und Klasse neu – danach öffnet sich die Sitzung."); }
        else if (err.status === 429 && err.data && err.data.retryAfter) lock(err.data.retryAfter);
        else msg.textContent = err.message;
      }
    }, "Prüfe …");
  }
  const form = h("form", { class: "card code-card", onsubmit: (e) => {
    e.preventDefault(); msg.textContent = ""; clear(extra);
    const c = normalizeCode(code.value);
    if (c.length !== 6) { msg.textContent = "Ein Sitzungscode hat 6 Zeichen."; code.focus(); return; }
    join(c);
  } }, h("h2", { text: "Sitzung öffnen" }), h("div", { class: "field" }, h("label", { for: "code" }, "Sitzungscode deiner Lehrkraft"), code,
    // immer (Nachtrag 44, Teil 2): wo es den Code gibt – gezeigt zu Beginn der Stunde, im Schulportal im Feld „Hausaufgabe“
    h("p", { class: "hint", id: "code-h", text: CODE_WHERE_TEXT })), msg, btn,
    h("p", { class: "hint", text: "Einmal geöffnete Sitzungen merkt sich dieses Gerät – du findest sie unter „Meine Sitzungen“." }));
  wrap.append(form, extra);
  if (focus) setTimeout(() => code.focus(), 50);
  return wrap;
}

/* ---------- Startseite: direkt der Sitzungscode (Nachtrag 50) ---------- */
async function studentStart() {
  const entry = codeEntry({ focus: true });
  const mine = S.token ? h("p", { class: "start-mine" }, h("a", { class: "btn ghost", href: "#/schueler" }, "Meine bisherigen Sitzungen")) : null;
  // Startseite (Nachtrag 40): Schriftzug, ein Satz und die Schritte neben der Karte; beim ersten Bild nach dem Laden legen sich die Folien auf,
  // der Folienstift schreibt das Logo, das Abdeckblatt gibt den Schriftzug frei, der Marker unterstreicht, zuletzt legt sich die Karte hin
  const hero = h("div", { class: "start-hero" },
    h("div", { class: "start-text" },
      h("h1", { class: "wordmark" }, logoMark(), h("span", { class: "reveal", text: "Unterricks" })),
      h("p", { class: "start-lead" }, "Präsentation, Material und Hausaufgabe deiner Stunde – ", h("span", { class: "hl", text: "an einem Ort" }), "."),
      h("ol", { class: "start-steps", "aria-label": "So geht es weiter" }, ["Sitzungscode eingeben", "Fach und Klasse wählen (nur beim ersten Mal)"].map((t, i) =>
        h("li", { style: "--i:" + i }, h("span", { class: "n", "aria-hidden": "true", text: String(i + 1) }), t))),
      mine),
    h("div", { class: "login stack" }, entry));
  render(h("div", { class: "login-wrap start" + (firstLay() ? " play" : "") }, ...loginFoils("a", "b", "c"), hero), footer(true));
}

/* ---------- Schüler-Link (Nachtrag 50): #/schueler/code/<CODE> öffnet die Sitzung direkt – ab ihrem Beginn laut Kalender ---------- */
async function studentLink(rawCode) {
  const main = h("main", { class: "narrow" }, h("div", { class: "skeleton", text: "Öffne die Sitzung …" }));
  render(studentBar(), main, footer());
  const c = normalizeCode(rawCode);
  const open = async () => {
    try {
      const r = await sapi("POST", "/api/student/open", { body: { code: c } });
      if (r.state === "open" && r.lesson) { location.replace("#/schueler/s/" + r.lesson.id); return; }
      clear(main).append(pageHead({ title: "Unterrichtssitzung" }), pendingBox(r, open));
    } catch (e) {
      clear(main).append(h("div", { class: "card" }, h("p", { class: "err", role: "alert", text: e.message }),
        h("p", { class: "small", text: e.code === "unknown_code" ? "Prüfe den Link – oder gib den Sitzungscode auf der Startseite ein." : "Versuche es gleich noch einmal." }),
        h("div", { class: "row" }, h("a", { class: "btn", href: "#/" }, "Zur Startseite"), e.code === "unknown_code" ? null : h("button", { class: "btn", type: "button", onclick: () => open() }, "Erneut versuchen"))));
    }
  };
  open();
}

/* ---------- Schüler: Klasse/Fach, Sitzungscode, freigeschaltete Sitzungen ---------- */
function studentBar() {
  return topbar({ home: "#/schueler" }, [h("a", { href: "#/schueler" }, "Meine Sitzungen")]);
}
// Fach und Klasse/Kurs: angeboten werden nur die Jahrgänge, in denen das Fach laut Einstellungen der Lehrkraft unterrichtet wird
function chooser(profile, onSave) {
  let subject = profile.subject, klass = profile.klass, grades = null;
  const save = h("button", { class: "btn primary big", type: "button", disabled: !(subject && klass) }, "Speichern und weiter");
  const allowed = (k) => !grades || !subject || !grades[subject] || grades[subject].includes(/^\d+/.test(k) ? String(parseInt(k, 10)) : k[0]);
  const classWrap = h("div");
  const paintClasses = () => {
    if (klass && !allowed(klass)) klass = null;
    save.disabled = !(subject && klass);
    clear(classWrap).append(...(subject ? CLASS_GROUPS.filter((g) => !grades || !grades[subject] || grades[subject].includes(g.key)).map((g) => h("div", { class: "class-group" }, h("h3", { text: g.label }),
      h("div", { class: "class-grid" + (g.key === "Q" ? " q" : "") }, g.classes.map((k) => h("button", { class: "class-btn", type: "button", "aria-pressed": String(k === klass), onclick: (e) => {
        klass = k; classWrap.querySelectorAll(".class-btn").forEach((t) => t.setAttribute("aria-pressed", "false")); e.currentTarget.setAttribute("aria-pressed", "true"); save.disabled = !(subject && klass);
      } }, classShort(k)))))) : [h("p", { class: "muted", text: "Bitte zuerst dein Fach wählen." })]));
  };
  const subjWrap = h("div", { class: "tiles", role: "group", "aria-label": "Fach" }, SUBJECTS.map((s) => h("button", { class: "tile", type: "button", dataset: { fach: s.id }, "aria-pressed": String(s.id === subject), onclick: (e) => {
    subject = s.id; setFach(subject); subjWrap.querySelectorAll(".tile").forEach((t) => t.setAttribute("aria-pressed", "false")); e.currentTarget.setAttribute("aria-pressed", "true"); paintClasses();
  } }, h("div", { class: "t", text: s.name }))));
  setFach(subject);
  paintClasses();
  api("GET", "/api/subjects").then((r) => { grades = Object.fromEntries(Object.entries(r.subjects || {}).map(([k, v]) => [k, v.grades])); paintClasses(); }).catch(() => {});
  save.addEventListener("click", () => busy(save, async () => {
    try { const r = await sapi("PUT", "/api/student/profile", { body: { klass, subject } }); onSave(r.profile); } catch (e) { errToast(e); }
  }));
  return h("div", { class: "stack" },
    h("section", { class: "choose" }, h("h3", { text: "1. Dein Fach" }), subjWrap),
    h("div", null, h("h3", { text: "2. Deine Klasse bzw. dein Kurs" }), classWrap),
    h("div", { class: "row end" }, save));
}

async function studentHome() {
  let me;
  try { me = await sapi("GET", "/api/student/me"); }
  catch (e) { render(studentBar(), h("main", { class: "narrow" }, h("p", { class: "err", text: e.message }))); return; }
  const main = h("main", { class: "narrow", "data-settle": "" });
  render(studentBar(), main, footer());
  const show = (profile, forceChoose) => {
    clear(main);
    if (forceChoose) {
      main.append(pageHead({ title: "Wähle dein Fach und deine Klasse", sub: "Damit prüft die Seite, ob ein Sitzungscode zu deinem Kurs gehört." }), chooser(profile, (p) => { me.profile = p; show(p); }));
      return;
    }
    // „Aktuellste Sitzung laden“ (Nachtrag 44, Teil 2): die Eingabe des Sitzungscodes bekommt danach den Fokus – auch mit schon freigeschalteten Sitzungen
    // (der Wunsch übersteht ein Neuladen beim Seitenwechsel und gilt bis zum nächsten Zeichnen des Formulars, siehe newernote.js)
    const focusCode = takeCodeFocus();
    const list = h("div", { class: "list" });
    const lessons = me.lessons || [];
    if (!lessons.length) list.append(h("p", { class: "muted", text: "Noch keine Sitzung geöffnet." }));
    for (const l of lessons) list.append(h("a", { class: "item", href: "#/schueler/s/" + l.id },
      h("div", { class: "main" }, h("div", { class: "name", text: l.title }), h("div", { class: "meta", text: l.subjectName + " · " + classShort(l.klass) + (l.date ? " · " + fmtDay(l.date) : "") })),
      l.hasHomework ? h("span", { class: "badge hw", text: "Hausaufgabe" }) : null, h("span", { class: "btn small" }, "Öffnen")));
    const has = profile.subject && profile.klass;
    main.append(
      pageHead({ fach: has ? profile.subject : null, title: "Hallo!", chips: has ? [{ text: subjectName(profile.subject), strong: true }, classShort(profile.klass)] : [],
        aside: h("button", { class: "btn small", type: "button", onclick: () => show(profile, true) }, has ? "Klasse/Fach ändern" : "Klasse/Fach wählen") }),
      codeEntry({ focus: !lessons.length || focusCode }), h("div", { class: "card" }, h("h2", { text: "Deine Sitzungen" }), list),
      h("p", { class: "small" }, h("a", { href: "#/schueler/daten" }, "Meine Daten auf diesem Gerät")));
  };
  show(me.profile || {});
}

/* ---------- Sitzungsraum der Schüler:innen ----------
 * io: womit die Seite arbeitet – Server, Speicher und Links. Die Vorschau der Lehrkraft (studentpreview.js, Umbau 4.H3) gibt ihr eigene mit. */
const liveIo = (lessonId) => ({ preview: null, store, sapi, authFailed: studentAuthFailed, lessonHref: (id) => "#/schueler/s/" + id,
  escapeHref: "#/schueler/escape/" + lessonId, back: ["#/schueler", "Zur Übersicht"] });
async function studentRoom(lessonId) {
  dropCodeFocus();   // zurück in eine Sitzung, bevor das Formular für den Code gezeichnet war: der Wunsch „Fokus dorthin“ gilt nicht mehr (Nachtrag 44)
  return sessionRoom(lessonId, liveIo(lessonId));
}
async function sessionRoom(lessonId, io, bar = null) {
  const { preview, store, sapi } = io;
  const main = h("main", { class: "narrow" }, h("div", { class: "skeleton", text: "Lade die Sitzung …" }));
  render(...(preview ? [bar.el, main] : [studentBar(), main, footer()]));
  const backLink = () => h("a", { class: "btn", href: io.back[0] }, io.back[1]);
  let d;
  try { d = await sapi("GET", "/api/student/lessons/" + lessonId); }
  catch (e) {
    if (io.authFailed(e)) return;
    // Nachtrag 50: noch nicht begonnen (laut Kalender) – Kasten mit dem Beginn, die Seite öffnet sich dann von selbst
    if (e.code === "not_started") { clear(main).append(pageHead({ crumbs: [["#/schueler", "Meine Sitzungen"], "Unterrichtssitzung"], title: "Unterrichtssitzung" }), pendingBox({ message: e.message, startsAt: e.data.startsAt }, () => route())); return; }
    clear(main).append(h("div", { class: "card" }, h("p", { class: "err", text: e.message }), backLink()));
    return;
  }
  if (preview) bar.set(d.preview.from);
  // Selbstlern-Phase mit iPads (Nachtrag 29 Teil B): eigene Ansicht (selbstlernview.js) – Erklärung, Ablaufplan mit den Stationen, Hausaufgabe,
  // weiteres Material und ganz unten die KI-Begriffshilfe; ohne Live-Fenster und ohne die Präsentation der ursprünglichen Planung.
  // Jahrgang 5/6 (analog, auf Papier) behält die bisherige Ansicht.
  const selbst = !!(d.selbstlern && !d.selbstlern.analog && Array.isArray(d.selbstlern.stationen));
  // Fallbeispiele (Umbau 4.H5): auch in Jahrgang 5/6 fragt die Seite danach (casePicker)
  const withCases = !!(d.selbstlern && Array.isArray(d.selbstlern.stationen) && d.selbstlern.stationen.some((x) => x.fallbeispiel));
  let SV = null, picker = null;
  if (selbst || withCases) {
    try { SV = await lazy(import("./selbstlernview.js")); }
    catch (e) {
      if (isModuleError(e)) { pageFailed(e, render); return; }
      clear(main).append(h("div", { class: "card" }, h("p", { class: "err", text: "Die Selbstlern-Phase konnte nicht geladen werden: " + e.message }), backLink()));
      return;
    }
  }
  const offset = (d.now || Date.now()) - Date.now();
  clear(main);
  main.append(pageHead({ fach: d.lesson.subject, crumbs: preview ? [] : [["#/schueler", "Meine Sitzungen"], d.lesson.title], title: d.lesson.title,
    chips: [{ text: d.lesson.subjectName, strong: true }, classShort(d.lesson.klass), d.lesson.date ? fmtDay(d.lesson.date) : null] }));
  // 0) Nachtrag 44 (Teil 2): ist eine spätere Sitzung des Kurses schon dran (laut Plan oder schon live), ganz oben – vor allem anderen, auch in einer
  // Selbstlern-Phase oder Vertretung – der rote Hinweis mit „Aktuellste Sitzung laden“ (zur Eingabe des Sitzungscodes; die Sitzung wird dabei wie bei
  // jedem Seitenwechsel verlassen: Live-Verbindung und Zeitgeber enden). Ohne spätere Sitzung bleibt der Platz leer.
  const newerBox = newerNote({ onGo: () => wantCodeFocus() });
  newerBox.set(d.newer);
  if (!preview) main.append(newerBox.el);   // Vorschau: sein Knopf führte in die echte Schüleransicht
  const fileRow = (f) => materialRow(f, d, sapi);
  const sheetRow = (s) => sheetItem(s, d.feibeitsblattUrl);

  // 0) Vertretung: Hinweis auf die Abwesenheit der Lehrkraft und chronologische Anleitung ganz oben
  if (d.substitute && !selbst) {
    const sub = d.substitute;
    const step = (x) => h("li", null,
      h("div", { class: "row between" }, h("strong", { text: x.titel }), h("span", { class: "row" }, x.minuten ? h("span", { class: "badge", text: "ca. " + x.minuten + " Minuten" }) : null, x.abgabe ? h("span", { class: "badge ink", text: "Abgabe" }) : null)),
      renderMarkdown(x.anleitung || ""));
    const steps = sub.schritte || [], tail = h("ol", { class: "sub-steps" });
    const paintTail = () => { clear(tail).append(...picker.tail().map(step)); tail.hidden = !tail.firstChild; };
    if (withCases) picker = SV.casePicker({ lessonId, stations: steps, frage: d.selbstlern.fallbeispielFrage, keep: store, onPick: () => { paintTail(); paintMats(matsData); } });
    const head = picker ? picker.head : steps;
    if (picker) { tail.setAttribute("start", String(head.length + 1)); paintTail(); }
    main.append(h("section", { class: "card substitute student", "aria-label": "Vertretungsstunde" },
      h("h2", { text: d.lesson.date ? "Am " + fmtDayLong(d.lesson.date) + ", ohne deine Lehrkraft" : "Ohne deine Lehrkraft" }), h("div", { class: "notice" }, sub.hinweis),
      h("h3", { text: "So gehst du vor – Schritt für Schritt" }),
      head.length ? h("ol", { class: "sub-steps" }, head.map(step)) : null, picker ? picker.el : null, picker ? tail : null,
      sub.abgabe ? h("p", null, h("strong", { text: "Was du abgibst: " }), sub.abgabe) : null,
      sub.escape ? h("div", { class: "escbox" }, h("h3", { text: "Escape-Room: " + sub.escape.name }), sub.escape.untertitel ? h("p", { class: "small", text: sub.escape.untertitel }) : null,
        h("a", { class: "btn primary big", href: io.escapeHref }, "Escape-Room starten"),
        h("p", { class: "hint", text: "Sechs Stationen: erst die Bibliothek lesen (Notizen machen!), dann das Rätsel lösen. Am Ende führt dich ein Tunnel ins Feibeitsblatt, wo du abgibst. Neu laden kostet deinen Fortschritt – speichere zwischendurch deinen Zwischenstand." })) : null,
      h("p", { class: "hint", text: d.selbstlern && d.selbstlern.analog ? "Den Laufzettel und die Arbeitsblätter der Stationen bekommst du ausgedruckt."
        : "Das Material zu den Schritten findest du unten unter „Material“." + (d.sheets.length ? " Die Abgabe machst du im Feibeitsblatt (Knopf „Code kopieren und Feibeitsblatt öffnen“)." : "") })));
  }

  const presRow = h("div", { class: "presrow" });
  // Nachtrag 65: PDF „Inhalte dieser Sitzung“ – direkt unter der Präsentation, sobald Unterricks sie gedruckt hat (am Zwischenstopp bzw. nach dem Ende der Sitzung;
  // der Server liefert sie vorher nicht). Eigene kleine Karte, nicht in der Liste des Materials; beim Neuladen der Daten bleibt sie stehen, solange es dieselbe Datei ist
  const contentsRow = h("div", { class: "contentsrow" });
  let contentsKey = "null";
  const paintContents = (c) => {
    const key = JSON.stringify(c || null);
    if (key === contentsKey) return;
    contentsKey = key;
    const had = contentsRow.contains(document.activeElement);
    clear(contentsRow);
    if (!c) return;
    contentsRow.append(h("section", { class: "card contentsbox", "aria-labelledby": "contents-sh" }, h("h2", { id: "contents-sh", text: CONTENTS_TITLE }),
      h("p", { class: "hint", text: CONTENTS_STUDENT_HINT }),
      h("div", { class: "list" }, fileRow({ id: c.id, kind: "file", name: c.name, mime: "application/pdf", size: c.size, createdAt: c.createdAt }))));
    if (had) { const b = contentsRow.querySelector("button"); if (b) b.focus({ preventScroll: true }); }   // neu gedruckt, während der Fokus darin war
  };
  paintContents(d.contents);
  // Hausaufgabe aus dieser Sitzung bis zur nächsten Sitzung – der Server liefert sie erst ab 15 Minuten vor dem Ende der Sitzung
  // (in einer Selbstlern-Phase von Anfang an: alle Stationen bis zur nächsten Stunde mit der Lehrkraft)
  const hwBox = h("div");
  let hwKey = null;
  const paintHomework = (hw) => {
    // unverändert (z. B. Neuladen beim Aufwachen, Nachtrag 44 Teil 2): stehen lassen – sonst ginge ein Fokus auf einem Link darin verloren
    const key = JSON.stringify(hw || null);
    if (key === hwKey) return;
    hwKey = key;
    clear(hwBox);
    if (hw) hwBox.append(h("section", { class: "card homework", style: { marginBottom: "1rem" }, "aria-label": "Hausaufgabe" },
      h("h2", { text: "Deine Hausaufgabe" }),
      h("p", { class: "due", text: d.selbstlern ? (hw.dueDate ? "Bis zur nächsten Stunde mit deiner Lehrkraft am " + fmtDay(hw.dueDate) + ":" : "Bis zur nächsten Stunde mit deiner Lehrkraft:")
        : hw.dueDate ? "Bis zur nächsten Sitzung am " + fmtDay(hw.dueDate) + ":" : "Bis zur nächsten Sitzung:" }),
      paintPortalPreview(h("div", { class: "hwtext" }), hw.text)));
  };
  paintHomework(d.homework);
  // Fachbegriffe dieser Sitzung (Nachtrag 44/47; Gymnasium ab Jg. 5): Karteikarten ganz unten – der Server liefert sie erst ab 2 Minuten vor dem Ende
  const termsView = termCards();
  termsView.update(d.terms);
  // Anonyme Umfrage (Nachtrag 46): abstimmen direkt unter der Live-Präsentation – nur solange die Lehrkraft die Umfragefolie zeigt (der Stand kommt über die
  // Live-Verbindung); das Ergebnis steht ab etwa 2 Minuten nach der ersten Antwort ganz unten unter „Abstimmungsergebnis“ (aus den Daten der Sitzung)
  let pollBadgeSync = () => {};   // Hinweis im Live-Fenster (startLive)
  const pollVote = studentPoll({ vote: (k, choice) => sapi("POST", "/api/student/lessons/" + lessonId + "/poll", { body: { k, choice } }), onVoted: () => pollBadgeSync() });
  const pollRes = pollResults();
  // Wortwolke und Textbündel (Nachtrag 54): Begriffe bzw. kurze Texte schicken direkt unter der Live-Präsentation (nach dem Umfragefeld) – nur solange die Lehrkraft
  // die Folie dazu zeigt; die Einträge selbst sehen die Schüler:innen live nie (sie stehen am Beamer). Nach dem Ende stehen die sichtbaren Einträge ganz unten
  // unter „Wortwolke“ bzw. „Textbündel“ (aus den Daten der Sitzung, nach dem Abstimmungsergebnis)
  let collectBadgeSync = () => {};   // Hinweis im Live-Fenster (startLive)
  const collectIn = studentCollect({ send: (k, text) => sapi("POST", "/api/student/lessons/" + lessonId + "/collect", { body: { k, text } }), onChange: () => collectBadgeSync() });
  const collectRes = collectResults();
  // Argumentationswippe und Plenums-Argumente (Nachtrag 70): je freigeschalteter Wippe ein aufklappbares Fenster unter der Live-Präsentation (die Argumente nur auf
  // diesem Gerät); die Plenums-Argumente der Lehrkraft nur, solange ihre Folie gezeigt wird – mitlesen, bewerten, Gruppenergebnis (nichts davon bleibt in der Sitzung)
  let wippeBadgeSync = () => {};   // Hinweis im Live-Fenster (startLive)
  const wippes = studentWippes({ lessonId, store, onChange: () => wippeBadgeSync(),
    share: (body) => sapi("POST", "/api/student/lessons/" + lessonId + "/wippe-share", { body }),
    unshare: (body) => sapi("POST", "/api/student/lessons/" + lessonId + "/wippe-unshare", { body }) });
  const plenumIn = studentPlenum({ rate: (k, arg, w) => sapi("POST", "/api/student/lessons/" + lessonId + "/plenum", { body: { k, arg, w } }), onChange: () => wippeBadgeSync() });
  wippes.sync(d.wippes); wippes.shares(d.wippeShares);
  // Nachtrag 50: „Bisherige Unterrichtssitzungen zu diesem Thema auf Unterricks“ – ganz unten, aufklappbar
  const unitBox = unitSessionsBox(io.lessonHref);
  unitBox.update(d.unit);
  pollRes.update(d.polls);
  collectRes.update(d.collects);
  // KI-Begriffshilfe unter der Live-Präsentation: nur während der Stunde, nur nach Einwilligung; Fragen und Antworten nur im Arbeitsspeicher.
  // Selbstlern-Phase: ganz unten, ab dem Beginn der Sitzung bis zur nächsten Stunde mit der Lehrkraft; dieselbe Einwilligung gilt für den Erklär-Chatbot
  // Selbstlern-Phase: eigene Einwilligung (ihr Text nennt beide Chatbots) – eine Einwilligung aus der normalen Sitzung (nur Begriffshilfe) gilt dort nicht
  const kiBox = h("div"), KI_KEY = "u.kihelp." + (selbst ? "sl." : "") + lessonId;
  let aiHelp = d.aiHelp, kiChat = [], kiCard = null, slv = null, matsData = d;   // matsData: zuletzt gezeigte Daten (Nachtrag 75: Feibeitsblatt freigeschaltet → neu zeichnen)
  const kiOpen = () => { const n = Date.now() + offset; return !!aiHelp && n >= aiHelp.start && n <= aiHelp.end; };
  const kiConsent = { ok: () => store.get(KI_KEY) === "1", ask: (opener, after) => askKiConsent(opener, after),
    revoke: () => { store.del(KI_KEY); kiChat = []; paintKi(); if (slv) slv.repaint(); } };
  function paintKi() {
    if (!kiOpen()) { clear(kiBox); kiCard = null; return; }
    if (kiCard && kiCard.dataset.consent === String(store.get(KI_KEY) === "1")) return;   // schon passend gezeichnet (Eingabe bleibt erhalten)
    const consented = store.get(KI_KEY) === "1";
    kiCard = h("section", { class: "card kihelp", "aria-labelledby": "ki-h", dataset: { consent: String(consented) } }, h("h2", { id: "ki-h", text: "KI-Begriffshilfe" }));
    if (!consented) {
      kiCard.append(h("p", { class: "small", text: selbst ? "Ein Fachbegriff ist dir unklar oder du hast eine Verständnisfrage zum Thema? Die KI erklärt es dir kurz und einfach – nur, wenn du das möchtest."
        : "Ein Fachbegriff ist dir unklar? Die KI erklärt ihn dir kurz und einfach – nur, wenn du das möchtest." }),
        h("button", { class: selbst ? "btn" : "btn small", type: "button", onclick: (e) => askKiConsent(e.currentTarget) }, "KI-Begriffshilfe nutzen"));
    } else {
      const log = h("div", { class: "kilog", role: "log", "aria-live": "polite", "aria-label": "Fragen und Antworten" });
      const inp = h("input", { id: "ki-q", maxlength: "300", autocomplete: "off", enterkeyhint: "send", placeholder: "z. B. Was bedeutet „Gewaltenteilung“?" });
      const btn = h("button", { class: selbst ? "btn primary" : "btn primary small", type: "submit" }, "Fragen");
      const paintLog = () => clear(log).append(...kiChat.map((x) => h("div", { class: "kiq" }, h("p", { class: "q" }, h("span", { class: "sr-only", text: "Deine Frage: " }), x.q),
        x.a ? h("p", { class: "a" }, h("span", { class: "sr-only", text: "Antwort: " }), x.a) : x.err ? h("p", { class: "a err", text: x.err }) : h("p", { class: "a muted", text: "Die KI denkt nach …" }))));
      paintLog();
      const form = h("form", { class: "row", onsubmit: async (e) => {
        e.preventDefault();
        const q = inp.value.trim(); if (q.length < 2 || btn.disabled) return;
        // Selbstlern-Phase: frühere Antworten nur mit ihrer Unterschrift des Servers (sonst zählen sie dort nicht)
        const history = selbst ? kiChat.filter((x) => x.a && x.sig).slice(-3).map((x) => ({ q: x.q, a: x.a, sig: x.sig })) : kiChat.filter((x) => x.a).slice(-3).map((x) => ({ q: x.q, a: x.a }));
        const item = { q }; kiChat.push(item); inp.value = ""; paintLog();
        btn.disabled = true;
        try {
          const r = await sapi("POST", "/api/student/lessons/" + lessonId + "/ask", { body: { question: q, history, consent: true } });
          item.a = r.answer;
          if (selbst) { if (typeof r.q === "string" && r.q) item.q = r.q; item.sig = r.sig || null; }
        } catch (err) { item.err = err.message; }
        btn.disabled = false; paintLog();
        // Selbstlern-Phase: nur zurück ins Feld, wenn die Person den Fokus nicht inzwischen woandershin gesetzt hat
        if (!selbst) inp.focus(); else { const a = document.activeElement; if (!a || a === document.body || a === btn || a === inp || !a.isConnected) inp.focus(); }
      } }, h("label", { class: "sr-only", for: "ki-q" }, "Deine Frage an die KI-Begriffshilfe"), h("div", { class: "grow" }, inp), btn);
      kiCard.append(log, form, ...(selbst && aiHelp.untilNext ? [h("p", { class: "hint", text: "Die KI-Begriffshilfe gibt es bis zum Beginn der nächsten Stunde mit deiner Lehrkraft (" + fmtDayBerlin(aiHelp.end) + ", " + fmtClockBerlin(aiHelp.end) + " Uhr)." })] : []),
        h("p", { class: "hint" }, "KI-Antworten können falsch sein – frag im Zweifel deine Lehrkraft. Gib keine persönlichen Daten ein. ",
        h("button", { class: "linkbtn", type: "button", onclick: () => kiConsent.revoke() }, "Einwilligung zurücknehmen")));
    }
    clear(kiBox).append(kiCard);
  }
  // opener: Knopf, der den Dialog geöffnet hat; after() → Feld, das danach den Fokus bekommt (Erklär-Chatbot) – sonst das Feld der Begriffshilfe
  function askKiConsent(opener, after) {
    const box = h("input", { type: "checkbox", id: "ki-ok" });
    const providers = (aiHelp && aiHelp.providers && aiHelp.providers.length ? aiHelp.providers : d.explain && d.explain.providers && d.explain.providers.length ? d.explain.providers : null);
    const who = providers ? "einen KI-Dienst: " + providers.join(", ") : "einen KI-Dienst";
    // Selbstlern-Phase: eine Einwilligung für beide Chatbots – der Text nennt nur, was es in dieser Sitzung gibt (Begriffshilfe abgeschaltet: nur der Erklär-Chatbot)
    const bot = selbst && !!d.explain, help = !bot || !!aiHelp, both = bot && help;
    const them = both ? "die KI-Chatbots" : bot ? "den Erklär-Chatbot" : "die KI-Begriffshilfe";
    modal({ title: selbst ? (both ? "KI-Chatbots nutzen?" : bot ? "Erklär-Chatbot nutzen?" : "KI-Begriffshilfe nutzen?") : "KI-Begriffshilfe nutzen?", body: (el) => el.append(
      selbst ? h("p", { text: both ? "In dieser Selbstlern-Phase gibt es zwei KI-Chatbots: den Erklär-Chatbot an einer Station – du erklärst ihm, was du erarbeitet hast, und er fragt kritisch nach – " +
          "und ganz unten die KI-Begriffshilfe, die dir Fachbegriffe und Verständnisfragen kurz und einfach erklärt. Diese Einwilligung gilt für beide."
          : bot ? "In dieser Selbstlern-Phase gibt es an einer Station den Erklär-Chatbot: Du erklärst ihm, was du erarbeitet hast, und er fragt kritisch nach."
          : "Die KI-Begriffshilfe beantwortet dir in dieser Selbstlern-Phase kurz und einfach Fragen zu Fachbegriffen und zum Thema der Sitzung." })
        : h("p", { text: "Die KI-Begriffshilfe beantwortet dir während der Stunde kurz und einfach Fragen zu Fachbegriffen und zum Unterrichtsthema." }),
      h("ul", { class: "kiconsent" },
        selbst ? h("li", { text: "Was du eintippst, geht an " + who + ". Dazu bekommt er nur das Thema der Sitzung" + (bot ? " und beim Erklär-Chatbot den Auftrag der Station" : "") +
            ". Dein Name wird nicht übertragen – aber alles, was du eintippst. Gib deshalb keine persönlichen Daten ein (z. B. Namen, Adresse, Gesundheit)." })
          : h("li", { text: "Deine Fragen gehen an " + who + ". Dein Name wird nicht übertragen – aber alles, was du eintippst. Gib deshalb keine persönlichen Daten ein (z. B. Namen, Adresse, Gesundheit)." }),
        h("li", { text: selbst ? "Unterricks speichert deine Nachrichten und die Antworten nicht; sie verschwinden, wenn du die Seite neu lädst oder verlässt. Was der KI-Dienst damit macht, regeln seine eigenen Bedingungen."
          : "Unterricks speichert deine Fragen und die Antworten nicht; sie verschwinden, wenn du die Seite neu lädst oder verlässt. Was der KI-Dienst damit macht, regeln seine eigenen Bedingungen." }),
        h("li", { text: selbst ? (both ? "Diese KI-Chatbots sind" : bot ? "Dieser KI-Chatbot ist" : "Diese KI-Begriffshilfe ist") + " datenschutzrechtlich nicht für die Schule vorgesehen. Du nutzt " + (both ? "sie" : bot ? "ihn" : "sie") + " freiwillig und nur, wenn du das ausdrücklich möchtest – ohne " + (bot && !both ? "ihn" : "sie") + " entsteht dir kein Nachteil" +
            (bot ? ": Die Station mit dem Erklär-Chatbot schaffst du auch, indem du deine Erklärung in dein Heft schreibst." : ".")
          : "Diese KI-Begriffshilfe ist datenschutzrechtlich nicht für die Schule vorgesehen. Du nutzt sie freiwillig und nur, wenn du das ausdrücklich möchtest – ohne sie entsteht dir kein Nachteil." }),
        h("li", { text: "KI-Antworten können falsch sein. Sie ersetzen nicht deine Lehrkraft." })),
      h("p", { class: "small" }, h("a", { href: "#/datenschutz", target: "_blank", rel: "noopener", text: "Datenschutzhinweis" })),
      h("label", { class: "checkrow" }, box, h("span", { text: selbst ? "Ich habe das gelesen und möchte " + them + " freiwillig nutzen." : "Ich habe das gelesen und möchte die KI-Begriffshilfe freiwillig nutzen." }))),
      actions: [{ label: "Abbrechen" }, { label: "Einwilligen und starten", class: "primary", onClick: () => {
        if (!box.checked) { toast("Bitte setze zuerst den Haken, wenn du " + (selbst ? them : "die KI-Begriffshilfe") + " nutzen möchtest.", "err"); return false; }
        store.set(KI_KEY, "1"); paintKi(); if (slv) slv.repaint();
        if (!selbst) setTimeout(() => { const i = document.getElementById("ki-q"); if (i) i.focus(); }, 60);
        // verzögert (der Dialog gibt den Fokus erst zurück): nur, wenn er nicht schon woanders steht
        // (er landet nach dem Schließen auf dem Ersatz des Knopfs in derselben Karte – dann ins Eingabefeld, sonst nie umlenken)
        else setTimeout(() => {
          const i = after ? after() : document.getElementById("ki-q"), a = document.activeElement, zone = i && i.closest(".slv-station, .kihelp");
          if (i && i.isConnected && (!a || a === document.body || a === opener || !a.isConnected || (zone && zone.contains(a)))) i.focus();
        }, 60);
      } }] });
  }
  paintKi();
  // Material erscheint mit seiner Materialfolie (Nachtrag 44): Das Durable Object schickt nach einer gezeigten Materialfolie bzw. einer Freigabe von Hand den
  // Stand mit revealAt (nur ein Zeitpunkt). Ist er neuer als der Stand der Daten, lädt die Seite die Daten neu – ohne Neuladen der Seite (revealWatch in
  // public/reveal.js: zufällig bis zu 2 s später; scheitert das Neuladen, weitere Versuche)
  let gone = false;
  const rw = revealWatch({ seen: d.revealAt, reload: () => refresh() });
  // ebenso das Abstimmungsergebnis (Nachtrag 46): Das Durable Object meldet pollAt, sobald eine Umfrage beendet (bzw. ihr Ergebnis gelöscht) wurde. Der Stand
  // der Daten ist der Zeitpunkt ihrer Antwort (now des Servers, mit etwas Abstand für ungleich gehende Uhren): Das Ergebnis steht schon in D1, bevor pollAt
  // vorrückt – Daten, die danach geladen wurden, enthalten es (Befund der Gegenprüfung: sonst lüde die Seite nach jeder Umfrage mehrfach vergeblich neu)
  const POLL_SKEW_MS = 1500;
  const pw = revealWatch({ seen: (d.now || 0) - POLL_SKEW_MS, reload: () => refresh() });
  onLeave(() => { gone = true; rw.stop(); pw.stop(); });
  if (selbst) {
    // Ablaufplan der Selbstlern-Phase; die Hausaufgabe gleich darunter (von Anfang an sichtbar)
    main.classList.add("slv-room");
    slv = SV.selbstlernView({ lessonId, d, sapi, store, escapeHref: io.escapeHref, now: () => Date.now() + offset, onLeave, consent: kiConsent, fileRow, sheetRow, onUnlock: () => paintMats(matsData) });
    main.append(...slv.sections, hwBox);
  } else if (d.selbstlern) main.append(presRow, kiBox, hwBox);   // Selbstlern-Phase in Jg. 5/6 (auf Papier): kein Live-Fenster – die Lehrkraft ist nicht da
  else if (preview) {
    // Vorschau: kein Live-Fenster und keine Verbindung (sie zählte sonst als Schüler:in) – die Wippen an ihrer Stelle
    if (d.preview.live) main.append(h("p", { class: "notice preview-live", text: io.liveText }));
    main.append(wippes.el, presRow, kiBox, hwBox);
  } else startLive();
  if (presRow.parentNode) presRow.after(contentsRow);   // Nachtrag 65: „Inhalte dieser Sitzung“ direkt unter der Präsentation

  // 1) Live-Fenster ganz oben (nicht in einer Selbstlern-Phase: die Lehrkraft ist nicht da)
  function startLive() {
    const img = h("img", { alt: "Aktuelle Folie der Lehrkraft", draggable: "false" });
    const ph = h("div", { class: "placeholder" }, h("div", { class: "big", text: "Noch keine Live-Präsentation" }), h("div", { text: "Sobald deine Lehrkraft die Präsentation startet, erscheint sie hier automatisch." }));
    const status = h("div", { class: "status" });
    const fsBtn = h("button", { class: "btn small fs", type: "button", "aria-label": "Live-Fenster vergrößern" }, icon("expand"), "Groß");
    const live = h("section", { class: "live idle", "aria-label": "Live-Präsentation" }, ph, status, fsBtn);
    // Timer der Lehrkraft (Nachtrag 16): oben über der Folie, die Folie darunter eingepasst
    const tband = timerBand({ host: live, onStale: () => poll() });   // nach einem Ruhezustand den Stand neu holen
    live.append(tband.el, tband.say);
    live.addEventListener("contextmenu", (e) => e.preventDefault());
    // Vollbild bzw. Ebene über der Seite (ohne Vollbild-Schnittstelle): Tab bleibt im Live-Fenster, Esc beendet die Ebene (Vollbild: der Browser)
    let liveLayer = null;
    const syncLiveLayer = () => {
      const on = (document.fullscreenElement || document.webkitFullscreenElement) === live || live.classList.contains("max");
      if (on && !liveLayer) liveLayer = openLayer(live, { opener: fsBtn, onEscape: () => { if (live.classList.contains("max")) setMax(false); } });
      else if (!on && liveLayer) { liveLayer.release(false); liveLayer = null; }
    };
    const setMax = (on) => { live.classList.toggle("max", on); syncLiveLayer(); };
    fsBtn.addEventListener("click", () => {
      const fs = live.requestFullscreen || live.webkitRequestFullscreen;
      if (document.fullscreenElement || document.webkitFullscreenElement) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      else if (fs) Promise.resolve(fs.call(live)).catch(() => setMax(!live.classList.contains("max")));
      else setMax(!live.classList.contains("max"));
    });
    document.addEventListener("fullscreenchange", syncLiveLayer);
    document.addEventListener("webkitfullscreenchange", syncLiveLayer);
    onLeave(holdReload(() => !live.classList.contains("idle")));   // nach einem Update nie mitten in der Live-Präsentation neu laden (update.js)
    onLeave(() => {
      document.removeEventListener("fullscreenchange", syncLiveLayer); document.removeEventListener("webkitfullscreenchange", syncLiveLayer);
      live.classList.remove("max"); if (liveLayer) { liveLayer.release(false); liveLayer = null; }
    });
    main.append(live, pollVote.el, presRow, kiBox, hwBox);
    pollVote.el.after(collectIn.el);   // Wortwolke bzw. Textbündel (Nachtrag 54): direkt nach dem Umfragefeld
    collectIn.el.after(plenumIn.el, wippes.el);   // Plenums-Argumente und die Argumentationswippen (Nachtrag 70): danach, vor der Präsentation zum Nachlesen
    // Foto vom Tafelbild (Nachtrag 64): liegt in der freien Fläche der Sicherungsfolie über dem Folienbild – nur über dem Bild der Folie, zu der es gehört (erst wenn ein
    // neues Folienbild geladen ist, gilt sein Foto); ein neues Foto ändert v nicht (die Nachricht kommt trotzdem, siehe showState). Ohne QR-Code (der ist nur für die Lehrkraft)
    const tov = slideOverlay();
    live.prepend(tov.el);   // vor Statuszeile und „Groß“ (die liegen darüber); das Folienbild kommt davor
    img.addEventListener("load", () => tov.aspect(img.naturalWidth, img.naturalHeight));
    let imgSlide = null, wantPhoto = null;
    const paintTafel = () => tov.set({ photo: wantPhoto && wantPhoto.n === imgSlide && img.isConnected && !codeEl ? wantPhoto : null });
    let lastV = -1, seq = 0, codeEl = null;
    const dropCode = () => { if (codeEl) { codeEl.remove(); codeEl = null; } };
    function showState(st) {
      if (!st || typeof st !== "object") return;
      tband.set(st.active ? st.timer : null);   // vor der Prüfung von v: der Timer ändert v nicht, jede Nachricht gleicht die Restzeit neu ab
      rw.want(st.revealAt);   // ebenso: Material freigegeben (Nachtrag 44) – neuer Stand → die Daten bald neu laden
      // Umfrage (Nachtrag 46): ändert v ebenfalls nicht (offen → beendet); eine eben beendete Umfrage → das Ergebnis bald laden
      pollVote.set(st.active ? st.poll : null); pw.want(st.pollAt);
      pollBadgeSync();
      // Wortwolke bzw. Textbündel (Nachtrag 54): ebenso – eine eben beendete (bzw. nach dem Ende geänderte oder gelöschte) Sammlung → die Ergebnisse bald laden
      // (derselbe Mechanismus wie beim Abstimmungsergebnis: ein Neuladen holt beides)
      collectIn.set(st.active ? st.collect : null); pw.want(st.collectAt);
      collectBadgeSync();
      // Argumentationswippe und Plenums-Argumente (Nachtrag 70): ändern v ebenfalls nicht; eine neue Wippe erscheint als Fenster (es bleibt, auch auf den folgenden Folien)
      wippes.live(st.active ? st.wippe : null); pw.want(st.sharesAt);
      plenumIn.set(st.active ? st.plenum : null);
      wippeBadgeSync();
      // Foto vom Tafelbild (Nachtrag 64): ändert v ebenfalls nicht (hochgeladen bzw. entfernt, während die Folie zu sehen ist)
      wantPhoto = st.active && st.view !== "code" && st.photo && st.photo.n === st.slide ? st.photo : null;
      paintTafel();
      if (st.v !== undefined && st.v === lastV && st.active) return;
      lastV = st.v;
      const my = ++seq;   // ein spät geladenes Folienbild überschreibt nie einen neueren Stand
      clear(status);
      // Codefolie (Sitzungscode + QR-Code): beim Start vor Folie 1 und an Platzhalterfolien („Sitzungscode zeigen“ der Lehrkraft seit Nachtrag 73 nur am Beamer)
      const isCode = !!(st.active && st.view === "code" && st.code);
      live.classList.toggle("idle", !(st.active && (st.url || isCode)));
      // ohne Präsentation gibt es im Live-Fenster keinen Knopf mehr: die Ebene über der Seite nicht stehen lassen
      if (live.classList.contains("idle") && live.classList.contains("max")) setMax(false);
      const onair = () => h("span", { class: "badge onair" }, h("span", { class: "dot" }), "LIVE");
      if (isCode) {
        status.append(onair(), h("span", { class: "badge", text: st.slide >= 1 && !st.codeShown ? "Folie " + st.slide + " / " + st.pages : "Sitzungscode" }));
        const el = codeSlideDom({ code: st.code, title: st.title, lines: Array.isArray(st.lines) ? st.lines : [] });
        img.remove(); ph.remove(); imgSlide = null;
        if (codeEl) codeEl.replaceWith(el); else live.prepend(el);
        codeEl = el;
      } else if (st.active && st.url) {
        status.append(onair(), h("span", { class: "badge", text: "Folie " + st.slide + " / " + st.pages }));
        const pre = new Image();
        const k = st.slide;
        pre.onload = () => { if (my !== seq) return; img.src = pre.src; imgSlide = k; dropCode(); if (!img.isConnected) { ph.remove(); live.prepend(img); } paintTafel(); };
        pre.src = apiUrl(st.url);
      } else {
        img.remove(); dropCode(); imgSlide = null; if (!ph.isConnected) live.prepend(ph);
      }
      paintTafel();
      pollBadgeSync(); collectBadgeSync(); wippeBadgeSync();   // die Statuszeile wurde neu aufgebaut
    }
    // Umfrage offen und von diesem Gerät noch nicht abgestimmt: Hinweis in der Statuszeile – im vergrößerten Live-Fenster ist das Feld darunter nicht zu sehen
    const pollBadge = h("span", { class: "badge pollbadge", text: POLL_STUDENT.badge });
    pollBadgeSync = () => { if (pollVote.open && !live.classList.contains("idle")) { if (pollBadge.parentNode !== status) status.append(pollBadge); } else pollBadge.remove(); };
    // Wortwolke bzw. Textbündel offen und von diesem Gerät noch nicht alles geschickt (Nachtrag 54): ebenso ein Hinweis in der Statuszeile
    const collectBadge = h("span", { class: "badge collectbadge" });
    collectBadgeSync = () => {
      const kind = collectIn.kind;
      if (collectIn.open && kind && !live.classList.contains("idle")) {
        if (collectBadge.textContent !== COLLECT_STUDENT[kind].badge) collectBadge.textContent = COLLECT_STUDENT[kind].badge;
        if (collectBadge.parentNode !== status) status.append(collectBadge);
      } else collectBadge.remove();
    };
    // Argumentationswippe bzw. Plenums-Argumente auf der gezeigten Folie (Nachtrag 70): ebenso ein Hinweis in der Statuszeile
    const wippeBadge = h("span", { class: "badge wippebadge" });
    wippeBadgeSync = () => {
      const t = live.classList.contains("idle") ? "" : plenumIn.open ? (plenumIn.phase === "rate" ? PLENUM_TEXT.badgeRate : PLENUM_TEXT.badge) : wippes.showing ? WIPPE_TEXT.badge : "";
      if (t) { if (wippeBadge.textContent !== t) wippeBadge.textContent = t; if (wippeBadge.parentNode !== status) status.append(wippeBadge); }
      else wippeBadge.remove();
    };
    // WebSocket mit Wiederverbindung; ersatzweise alle 2 s abfragen
    let ws = null, closed = false, fails = 0, pollT = null, pingT = null, reT = null, got = 0;
    // brachte der WebSocket während der Abfrage eine Nachricht, ist ihre Antwort überholt (sonst höbe sie z. B. eine eben gesetzte Pause des Timers wieder auf)
    const poll = async () => { const n = got; try { const r = await sapi("GET", "/api/student/lessons/" + lessonId + "/live"); if (n === got) showState(r.live); } catch {} };
    async function connect() {
      if (closed) return;
      try {
        const t = await sapi("POST", "/api/student/lessons/" + lessonId + "/live-ticket");
        ws = new WebSocket(wsUrl(t.url));
        ws.onopen = () => { fails = 0; clearInterval(pollT); pollT = null; clearInterval(pingT); pingT = setInterval(() => { try { ws.send("ping"); } catch {} }, 25000); };
        ws.onmessage = (ev) => { if (ev.data === "pong") return; got++; try { showState(JSON.parse(ev.data)); } catch {} };
        ws.onclose = () => { clearInterval(pingT); if (closed) return; fails++; if (fails >= 2 && !pollT) { poll(); pollT = setInterval(poll, 2000); } reT = setTimeout(connect, Math.min(15000, 1000 * 2 ** Math.min(fails, 4))); };
      } catch { fails++; if (!pollT) { poll(); pollT = setInterval(poll, 2000); } reT = setTimeout(connect, 5000); }
    }
    connect();
    const onVis = () => { if (document.visibilityState === "visible") { poll(); if (!ws || ws.readyState > 1) { clearTimeout(reT); connect(); } } };
    document.addEventListener("visibilitychange", onVis);
    onLeave(() => { closed = true; tband.stop(); clearInterval(pollT); clearInterval(pingT); clearTimeout(reT); document.removeEventListener("visibilitychange", onVis); try { ws && ws.close(); } catch {} });
  }

  // Präsentation nach der Sitzung: erst 5 Minuten nach dem Ende; ist die letzte gezeigte Folie markiert, nur bis dorthin. Statt eines Knopfs
  // ein Folienfenster (Nachtrag 19) mit „Diese Präsentation herunterladen“ darunter; beim Neuladen der Daten bleibt es stehen, solange es
  // dieselbe Präsentation ist (gewählte Folie, Fokus und Vollbild bleiben; eine geänderte Markierung übernimmt es selbst)
  let pres = d.presentation, viewer = null, viewerKey = "", viewerPres = "";
  const dropViewer = () => { if (viewer) { viewer.destroy(); viewer = null; viewerKey = ""; viewerPres = ""; } };
  onLeave(dropViewer);
  const renderPres = () => {
    const unlocked = !!pres && pres.unlockAt !== null && Date.now() + offset >= pres.unlockAt;
    const ident = unlocked ? [pres.name, pres.pages].join("|") : "", key = unlocked ? ident + "|" + (pres.upTo || 0) : "";
    if (viewer && viewer.el.isConnected && key === viewerKey) return;
    if (viewer && viewer.el.isConnected && unlocked && ident === viewerPres) { viewer.update({ total: pres.upTo || pres.pages, cut: !!pres.upTo }); viewerKey = key; return; }
    const hadFocus = !!viewer && viewer.el.contains(document.activeElement);
    dropViewer(); clear(presRow);
    if (!pres) return;
    if (unlocked) {
      // die Folien-Links laufen nach echter Zeit ab, auch wenn die Vorschau eine gedachte zeigt
      viewer = slideViewer({ total: pres.upTo || pres.pages, cut: !!pres.upTo, now: () => Date.now() + (preview ? 0 : offset), onStale: () => refresh(),
        fetchSlides: async (from, to) => {
          const r = await sapi("POST", "/api/student/lessons/" + lessonId + "/presentation-slides", { body: { from, to } });
          return { ...r, slides: (r.slides || []).map((x) => ({ ...x, url: apiUrl(x.url) })) };
        },
        download: async () => {
          const r = await sapi("POST", "/api/student/lessons/" + lessonId + "/presentation-link", { body: { inline: false } });
          // Fotos vom Tafelbild (Nachtrag 64): in die PDF einsetzen (im Browser) – geht das nicht, wie bisher die PDF ohne sie
          if (Array.isArray(r.tafel) && r.tafel.length) {
            try { const { pdfUrlWithTafel } = await lazy(import("./tafelpdf.js")); downloadBlob(await pdfUrlWithTafel(r.url, r.tafel), r.name || "Präsentation.pdf"); return; }
            catch (e) { if (e && e.moduleLoad === true) throw e; }
          }
          downloadUrl(r.url, "");
        } });
      viewerKey = key; viewerPres = ident;
      presRow.append(viewer.el);
      // andere Präsentation, während der Fokus im alten Fenster war: nicht auf der Seite verlieren
      if (hadFocus && (!document.activeElement || document.activeElement === document.body)) viewer.focus();
    } else if (pres.unlockAt === null) {
      presRow.append(h("span", { class: "muted small", text: "Die Präsentation kannst du nach dem Unterricht selbst öffnen." }));
    } else {
      const day = fmtDayBerlin(pres.unlockAt) === fmtDayBerlin(Date.now() + offset) ? "" : fmtDayBerlin(pres.unlockAt) + ", ";
      presRow.append(h("span", { class: "muted small", text: "Die Präsentation kannst du ab " + day + fmtClockBerlin(pres.unlockAt) + " Uhr selbst öffnen (5 Minuten nach dem Unterricht)." }));
    }
  };
  // Hausaufgabe erscheint bzw. Präsentation wird frei: zu diesen Zeitpunkten neu laden (auch nach dem Aufwachen des iPads)
  const pending = (d.changesAt || []).slice();
  // Reihenfolge der Antworten (Befund der Gegenprüfung): Die Antwort einer früher gestellten Anfrage, die nach einer späteren ankommt, wird nicht mehr
  // angewendet (latestOnly) – sonst verschwände eben erschienenes Material wieder
  const order = latestOnly();
  let loadedAt = Date.now();   // letzter Stand vom Server (für die Prüfung beim Aufwachen, Nachtrag 44 Teil 2)
  // Nachtrag 44 (Teil 2, Gegenprüfung): beginnt eine spätere Sitzung des Kurses heute in höchstens 30 Minuten (newerSoon), fragt die sichtbare Seite jede
  // Minute, ob sie schon live gezeigt wird – startet die Lehrkraft früher, erscheint der Hinweis auch bei offener Seite (sonst erst zum geplanten Beginn)
  let soon = d.newerSoon === true;   // gone (oben): Sitzung verlassen – eine Antwort, die erst danach kommt, plant nichts mehr ein
  const refresh = async () => {
    const my = order.start(), pollWant = pw.state.want;   // der Stand der Umfragen, den diese Anfrage holen soll
    try {
      const r = await sapi("GET", "/api/student/lessons/" + lessonId);
      if (gone || !order.take(my)) return;
      // Selbstlern-Phase inzwischen eingerichtet bzw. wiederhergestellt: die Seite neu aufbauen
      const kind = (x) => (x.selbstlern ? (x.selbstlern.analog ? "a" : "d") : "n");
      if (kind(r) !== kind(d)) { if (location.hash === "#/schueler/s/" + lessonId) route(); return; }
      loadedAt = Date.now(); newerBox.set(r.newer); soon = r.newerSoon === true;   // Nachtrag 44 (Teil 2)
      termsView.update(r.terms);   // Fachbegriffe (Nachtrag 44): erscheinen 2 Minuten vor dem Ende – dieselben bleiben stehen
      unitBox.update(r.unit);   // Nachtrag 50: eine weitere Sitzung der Einheit hat begonnen
      pollRes.update(r.polls); pw.seen(Math.max(pollWant, (r.now || 0) - POLL_SKEW_MS));   // Abstimmungsergebnis (Nachtrag 46): der beim Absenden gewünschte Stand ist jetzt da
      collectRes.update(r.collects);   // Wortwolke und Textbündel (Nachtrag 54): derselbe Stand (collectAt rückt wie pollAt vor)
      wippes.shares(r.wippeShares); wippes.sync(r.wippes);   // Argumentationswippen (Nachtrag 70), die inzwischen freigeschaltet wurden (z. B. während die Seite im Hintergrund lag)
      pres = r.presentation; renderPres(); paintContents(r.contents); paintHomework(r.homework); aiHelp = r.aiHelp; paintKi(); if (slv) slv.update(r); pending.splice(0, pending.length, ...(r.changesAt || [])); plan();
      // Material (Nachtrag 44): neu Freigegebenes erscheint ohne Neuladen der Seite (unveränderte Zeilen bleiben stehen – samt Fokus und aufgeklapptem Text)
      rw.seen(r.revealAt);
      paintMats(r);
    } catch {
      // gescheitert (z. B. kurz kein Netz), während die spätere Sitzung bald beginnt: in einer Minute noch einmal (sonst wie bisher erst beim Aufwachen)
      if (soon && !gone) { clearTimeout(chT); chT = setTimeout(refresh, NEWER_RECHECK_MS); }
    }
    finally { rw.after(); pw.after(); }   // fehlt noch ein freigegebener Stand bzw. ein Abstimmungsergebnis: später noch einmal
  };
  let chT = null;
  const plan = () => {
    clearTimeout(chT);
    const poll = soon && document.visibilityState === "visible" ? loadedAt + offset + NEWER_RECHECK_MS : Infinity;   // nur bei sichtbarer Seite
    const next = Math.min(...pending, poll);
    if (Number.isFinite(next)) chT = setTimeout(refresh, Math.max(1000, Math.min(next - (Date.now() + offset) + 1500, 6 * 3600e3)));
  };
  plan();
  // wieder sichtbar: fällige Zeitpunkte, freigegebenes Material, dessen Neuladen bisher nicht geklappt hat (Nachtrag 44, Teil 1), und höchstens einmal je
  // Minute ein neuer Blick, ob eine spätere Sitzung inzwischen live gezeigt wird (Nachtrag 44, Teil 2)
  const onVisCh = () => {
    if (document.visibilityState !== "visible") return;
    if (rw.visible() || pw.visible() || pending.some((t) => Date.now() + offset >= t) || Date.now() - loadedAt >= NEWER_RECHECK_MS) refresh(); else if (soon) plan();
  };
  if (!preview) document.addEventListener("visibilitychange", onVisCh);
  onLeave(() => { gone = true; clearTimeout(chT); document.removeEventListener("visibilitychange", onVisCh); });
  renderPres();

  // 2) Materialien und Feibeitsblätter – beim Neuladen der Daten neu gezeichnet (Nachtrag 44: Material mit eigener Materialfolie kommt erst mit seiner Folie;
  // die Seite zeigt nur, was der Server liefert). Zeilen, die gleich bleiben, bleiben stehen (Fokus, aufgeklappter Text); neu Erschienenes wird markiert
  // („neu“) und in einer höflichen Live-Region angesagt – der Fokus bleibt, wo er ist.
  const matList = h("div", { class: "list" }), matLive = h("p", { class: "sr-only", role: "status", "aria-live": "polite", id: "mat-live" });
  const goodHint = h("p", { class: "hint", text: "Tipp fürs iPad: Nach dem Herunterladen über „Teilen“ → „GoodNotes“ öffnen und dort bearbeiten." });
  const matCard = h("section", { class: "card", "aria-labelledby": "mat-h" }, h("h2", { id: "mat-h", text: selbst ? "Weiteres Material" : "Material" }), matList, matLive);
  // 3) Notfall-Feibeitsblätter (das analoge Arbeitsblatt zu jedem Feibeitsblatt): eigenes Kästchen weiter unten, nur für technische Probleme.
  // Zugeklappt (Wunsch der Lehrkraft vom 13.11.2026): beim Laden immer zu, nichts gemerkt – erst aufgeklappt erscheinen der rote Hinweis
  // und die PDF-Dateien, damit die Schüler:innen zuerst das Material öffnen und nicht versehentlich ein Notfall-Feibeitsblatt (beim Neuladen der Daten bleibt es, wie es ist)
  const nfList = h("div", { class: "list" });
  const nfCard = h("section", { class: "card notfallbox", "aria-labelledby": "nf-h" },
    h("details", { class: "nfdetails" },
      h("summary", null, h("h2", { id: "nf-h", text: NOTFALL_TITLE })),
      h("div", { class: "nfbody" },
        h("p", { class: "alarm", role: "note" }, icon("alert"), h("span", null, h("strong", { text: "Achtung! " }), NOTFALL_NOTE)),
        nfList)));
  // Musterlösung einer Selbstlern-Phase (Nachtrag 63): erst ab dem Beginn der nächsten Sitzung (bzw. sobald die Lehrkraft sie freigibt) – eigene Karte unter dem Material,
  // deutlich als „Musterlösung“ bezeichnet; vorher steht dort nur, wann sie erscheint (der Server liefert vorher weder Titel noch Datei)
  const solList = h("div", { class: "list" }), solIntro = h("p", { class: "hint", text: "Vergleiche deine Ergebnisse aus der Selbstlern-Phase mit der Musterlösung." }), solWait = h("p", { class: "muted sol-wait" });
  const solCard = h("section", { class: "card solution", "aria-labelledby": "sol-h" }, h("h2", { id: "sol-h", text: "Musterlösung" }), solIntro, solList, solWait);
  const matAnchor = document.createComment("material");   // hier stehen die Karten (ein Kommentar zählt nicht als Teil der Seite)
  main.append(matAnchor);
  let rowOf = new Map(), shownKeys = null, freshRows = [];
  // eine Liste neu ordnen: vorhandene Zeilen wiederverwenden; unverändert → nichts anfassen; der Fokus bleibt in einer Zeile, die bleibt
  const fill = (list, entries, fresh) => {
    const next = new Map(), kids = [];
    for (const e of entries) {
      let row = rowOf.get(e.k);
      if (!row) {
        row = e.make();
        if (shownKeys && !shownKeys.has(e.k) && fresh) { row.classList.add("fresh"); const m = row.querySelector(".main"); if (m) m.append(h("span", { class: "badge neu", text: "neu" })); fresh.push({ name: e.name, row }); }
      }
      next.set(e.k, row); kids.push(row);
      const extra = row._after ? row._after() : null;   // aufgeklappter Text eines Textmaterials gehört hinter seine Zeile
      if (extra) kids.push(extra);
    }
    // nur einfügen bzw. entfernen, was sich geändert hat – bleibende Zeilen werden nicht bewegt (sonst verlören sie den Fokus)
    const a = document.activeElement, keep = a && list.contains(a) ? a : null;
    let ref = list.firstChild;
    for (const k of kids) { if (k === ref) { ref = ref.nextSibling; continue; } list.insertBefore(k, ref); }
    while (ref) { const n = ref.nextSibling; ref.remove(); ref = n; }
    if (keep && keep.isConnected && document.activeElement !== keep) keep.focus({ preventScroll: true });
    return next;
  };
  function paintMats(data) {
    const sl = data.selbstlern;
    matsData = data;
    // Selbstlern-Phase: Material und Feibeitsblätter der Stationen stehen dort – hier nur das übrige („Weiteres Material“, nur wenn es welches gibt);
    // auch nicht die Leitpräsentation und Feibeitsblätter, bevor ihre Folie erreicht ist (samt ihrem Notfall-Feibeitsblatt)
    const later = selbst && slv && slv.hidden ? slv.hidden() : new Set();
    // Jahrgang 5/6 mit Fallbeispielen: nichts von Stationen, die gerade nicht zu sehen sind (die Schritte tragen keine Dateien – die Stationen schon)
    if (picker && sl) for (const x of SV.offWay(sl.stationen, sl.stationen.filter((y) => !y.fallbeispiel || y.fallbeispiel === picker.pick()))) later.add(x);
    const inStation = new Set(selbst && sl && Array.isArray(sl.stationen) ? sl.stationen.flatMap((x) => [x.fileId, x.code]).filter(Boolean) : []);
    for (const x of later) inStation.add(x);
    const files = data.files || [], sheetsShown = (data.sheets || []).filter((s) => !inStation.has(s.code));
    const notfallFiles = files.filter((f) => f.notfall && !(f.fbCode && later.has(f.fbCode))), matFiles = files.filter((f) => !f.notfall && !inStation.has(f.id));
    const fresh = [], keyOf = (p, x) => p + JSON.stringify(x);
    const rows = fill(matList, [...sheetsShown.map((s) => ({ k: keyOf("s", s), name: s.title, make: () => sheetRow(s) })), ...matFiles.map((f) => ({ k: keyOf("f", f), name: f.name, make: () => fileRow(f) }))], fresh);
    const nfRows = fill(nfList, notfallFiles.map((f) => ({ k: keyOf("n", f), name: f.name, make: () => fileRow(f) })), null);
    // Musterlösung (Nachtrag 63): freigegebene Dateien wie Material (neu erschienen: „neu“ und Ansage), sonst der Hinweis mit dem Beginn der nächsten Sitzung
    const sol = data.solution || null, solFiles = sol && Array.isArray(sol.files) ? sol.files : [];
    const solRows = fill(solList, solFiles.map((f) => ({ k: keyOf("m", f), name: f.name, make: () => fileRow(f) })), fresh);
    solIntro.hidden = !solFiles.length;
    const nx = sol && sol.pending && sol.next && sol.next.date ? " (" + fmtDay(sol.next.date) + (sol.next.startTime ? ", " + sol.next.startTime + " Uhr" : "") + ")" : "";
    solWait.textContent = !sol || !sol.pending ? "" : (solFiles.length ? "Ein weiterer Teil der Musterlösung erscheint" : "Die Musterlösung erscheint") + " hier zu Beginn der nächsten Sitzung" + nx + ".";
    solWait.hidden = !solWait.textContent;
    rowOf = new Map([...rows, ...nfRows, ...solRows]);
    shownKeys = new Set(rowOf.keys());
    const empty = matCard.querySelector(".mat-empty");
    if (!sheetsShown.length && !matFiles.length && !sl) { if (!empty) matList.after(h("p", { class: "muted mat-empty", text: "Deine Lehrkraft hat für diese Sitzung noch kein Material freigegeben." })); }
    else if (empty) empty.remove();
    const goodNotes = (selbst ? files.filter((f) => !f.notfall) : matFiles).some((f) => f.kind !== "link");
    if (goodNotes && !goodHint.isConnected) matLive.before(goodHint); else if (!goodNotes) goodHint.remove();
    // die Karten an ihrem Platz (hinter dem Kommentar): Material (Selbstlern-Phase nur mit weiterem Material), die Musterlösung (Nachtrag 63), dann die Notfall-Feibeitsblätter
    const want = [!sl || sheetsShown.length || matFiles.length ? matCard : null, sol ? solCard : null, notfallFiles.length ? nfCard : null].filter(Boolean);
    for (const el of [matCard, solCard, nfCard]) if (!want.includes(el) && el.isConnected) el.remove();
    let at = matAnchor;
    for (const el of want) { if (at.nextSibling !== el) at.after(el); at = el; }
    if (fresh.length) {
      // „neu“ ist nur das zuletzt Erschienene: frühere Markierungen verschwinden, sobald wieder etwas dazukommt (Befund der Gegenprüfung)
      for (const row of freshRows) if (!fresh.some((x) => x.row === row)) { row.classList.remove("fresh"); const b = row.querySelector(".badge.neu"); if (b) b.remove(); }
      freshRows = fresh.map((x) => x.row);
      matLive.textContent = "Neues Material: " + fresh.map((x) => "„" + x.name + "“").join(", ") + ".";
    }
  }
  paintMats(d);
  // Fachbegriffe dieser Sitzung (Nachtrag 44, Teil 3): ganz unten – in der Selbstlern-Phase über der KI-Begriffshilfe, die dort ganz unten bleibt
  main.append(termsView.el);
  // Abstimmungsergebnis (Nachtrag 46): ganz unten – nach den Fachbegriffen
  main.append(pollRes.el);
  // Wortwolke und Textbündel (Nachtrag 54): nach dem Abstimmungsergebnis, vor den bisherigen Sitzungen der Einheit
  main.append(collectRes.el);
  // Selbstlern-Phase: die KI-Begriffshilfe ganz unten (Wortlaut der Lehrkraft)
  if (selbst) main.append(kiBox);
  // Nachtrag 50: ganz unten die bisherigen Sitzungen der Einheit (aufklappbar)
  main.append(unitBox.el);
}
/* Zeile einer Datei im Material (auch für die Stationen der Selbstlern-Phase): Link öffnen, Text lesen bzw. als PDF, Datei herunterladen */
function materialRow(f, d, sapi) {
  const acts = h("div", { class: "acts" });
  const meta = f.kind === "link" ? "Link · " + webUrlLabel(f.url) : f.kind === "text" ? "Text · als PDF herunterladen" : fmtBytes(f.size);
  const row = h("div", { class: "item" }, fileIcon(f.name, f.mime, f.kind), h("div", { class: "main" }, h("div", { class: "name", text: f.name }), h("div", { class: "meta", text: meta })), acts);
  if (f.kind === "link") {
    if (f.url) acts.append(h("a", { class: "btn primary small", href: f.url, target: "_blank", rel: "noopener noreferrer" }, "Öffnen", h("span", { class: "sr-only", text: " (öffnet in neuem Tab)" })));
  } else if (f.kind === "text") {
    let shown = null;
    row._after = () => shown;   // aufgeklappter Text bleibt beim Neuzeichnen der Liste hinter seiner Zeile (Nachtrag 44)
    acts.append(h("button", { class: "btn small", type: "button", onclick: () => { if (shown) { shown.remove(); shown = null; } else { shown = h("div", { class: "card", style: { marginTop: ".4rem" } }, renderMarkdown(f.text)); row.after(shown); } } }, "Lesen"),
      h("button", { class: "btn primary small", type: "button", onclick: (e) => busy(e.currentTarget, async () => {
        try { const { markdownToPdf, pdfName } = await lazy(import("./pdfmaker.js")); downloadBlob(await markdownToPdf(f.name, f.text, { subtitle: d.lesson.subjectName + " · " + d.lesson.klass }), pdfName(f.name)); }
        catch (err) { errToast(err); }
      }, "Erzeuge PDF …") }, "Als PDF herunterladen"));
  } else {
    acts.append(h("button", { class: "btn primary small", type: "button", onclick: (e) => busy(e.currentTarget, async () => {
      try { const r = await sapi("POST", "/api/student/files/" + f.id + "/link"); downloadUrl(r.url, f.name); } catch (err) { errToast(err); }
    }, "Lade …") }, "Herunterladen"));
  }
  return row;
}
/* Zeile eines Feibeitsblatts: Code kopieren und Feibeitsblatt öffnen (auch für die Stationen der Selbstlern-Phase). Aus einer früheren Sitzung des Kurses
   wieder gebraucht (again, Nachtrag 45): zwei gleichwertige Wege (Nachtrag 59) – „Ich habe einen Zwischenstand“ (PDF wählen, „Im Feibeitsblatt
   weiterarbeiten“) und „Ich habe noch keinen Zwischenstand“ (groß der Code, „Code kopieren und Feibeitsblatt öffnen“) */
function sheetItem(s, url) {
  if (s.again) return fbAgainItem(s, url, { leave: onLeave });
  return h("div", { class: "item" }, h("div", { class: "ficon fb", "aria-hidden": "true", text: "FB" }),
    h("div", { class: "main" }, h("div", { class: "name", text: s.title }), h("div", { class: "meta" }, "Feibeitsblatt · Code ", h("span", { class: "mono", style: { fontWeight: 800, fontSize: "1.05rem", letterSpacing: ".08em" }, text: formatCode(s.code) }))),
    h("div", { class: "acts" }, h("button", { class: "btn primary small", type: "button", onclick: async () => {
      const ok = await copyText(formatCode(s.code));
      window.open(url, "_blank", "noopener");
      toast(ok ? "Code " + formatCode(s.code) + " kopiert – füge ihn im Feibeitsblatt ein." : "Bitte den Code " + formatCode(s.code) + " im Feibeitsblatt eintippen.", "ok", 6000);
    } }, "Code kopieren und Feibeitsblatt öffnen")));
}
export const NOTFALL_TITLE = "Notfall-Feibeitsblätter (nur bei technischen Problemen)";
// Nachtrag 65: Satz unter „Inhalte dieser Sitzung“ in der Schüleransicht
export const CONTENTS_STUDENT_HINT = "Hier steht zusammengefasst, was du in dieser Sitzung an Fachwissen gelernt hast – zum Nachlesen und Wiederholen.";
// Wortlaut der Lehrkraft (Komma vor „soll“ entfernt)
export const NOTFALL_NOTE = "Eigentlich sollst du mit den digitalen Feibeitsblättern arbeiten, die du in dieser Sitzung aufrufen kannst. Die hier verfügbaren PDF-Dateien sind nur für diejenigen Schülerinnen und Schüler gedacht, " +
  "die technische Probleme beim Aufrufen von Feibeitsblättern haben. Nur in diesen Ausnahmefällen soll mit einem Notfall-Feibeitsblatt gearbeitet werden.";

/* ---------- Router ---------- */
// Ließ sich ein Programmteil nicht laden (z. B. nach einem Update von Unterricks), zeigt die Seite einen ruhigen Hinweis mit „Neu laden“ (update.js);
// andere Fehler wie bisher mit der Meldung
const failed = (what) => (e) => (isModuleError(e) ? pageFailed(e, render) : render(h("main", null, h("p", { class: "err", text: what + " konnte nicht geladen werden: " + e.message }))));
const ROUTES = [
  [/^#?\/?$/, () => studentStart()],
  [/^#\/schueler$/, () => studentHome()],
  [/^#\/datenschutz$/, () => lazy(import("./datenschutz.js")).then((p) => p.privacyPage({ render, footer, onLeave })).catch(failed("Die Seite „Datenschutz und Impressum“"))],
  [/^#\/schueler\/daten$/, () => lazy(import("./meinedaten.js")).then((p) => p.myDataPage({ render, studentBar, footer })).catch(failed("Die Seite „Meine Daten“"))],
  [/^#\/schueler\/s\/([a-f0-9]{16})$/, (m) => studentRoom(m[1])],
  // Schüler-Link (Nachtrag 50): Sitzungscode im Hash – Groß-/Kleinschreibung und Bindestrich egal
  [/^#\/schueler\/code\/([A-Za-z0-9-]{6,9})$/, (m) => studentLink(m[1])],
  [/^#\/schueler\/escape\/([a-f0-9]{16})$/, (m) => lazy(import("./escape.js")).then((x) => x.escapePage(m[1])).catch(failed("Der Escape-Room"))],
  // Elternansicht (Grundschule): geheimer Link der Lehrkraft, ohne Anmeldung; lädt keine Module der Lehrkraft
  // Freigabe-Link für Kolleg:innen (Nachtrag 51): nur lesen, ohne Anmeldung
  [/^#\/kollegium\/([A-Za-z0-9_-]{32})$/, (m) => lazy(import("./colleague.js")).then((p) => p.colleaguePage(m[1])).catch(failed("Die geteilte Planung"))],
  [/^#\/eltern\/([A-Za-z0-9_-]{32})(?:\/(s|pdf)\/([a-f0-9]{16})(?:\/([a-f0-9]{16}))?)?$/, (m) => lazy(import("./parents.js")).then((p) => p.parentsPage(m[1], m[2] || null, m[3] || null, m[4] || null)).catch(failed("Die Elternansicht"))],
  [/^#\/eltern(?:\/.*)?$/, () => lazy(import("./parents.js")).then((p) => p.parentsPage("", null, null, null)).catch((e) => (isModuleError(e) ? pageFailed(e, render) : go("#/")))],   // beschädigter Link: Meldung des Servers
  [/^#\/beamer$/, () => lazy(import("./beamer.js")).then((b) => b.beamerPage()).catch(failed("Das Beamerfenster"))],
  // „Schüleransicht ausprobieren“ (Umbau 4.H3) – vor der übrigen Lehrkräfteansicht
  [/^#\/lk\/schueler\/([a-f0-9]{16})(?:\/(danach|naechste))?$/, (m) => lazy(import("./studentpreview.js")).then((p) => {
    if (!store.get("u.ttoken")) return go("#/lehrkraft");
    const stand = m[2] || "beginn";
    return sessionRoom(m[1], p.previewIo(m[1], stand), p.previewBar(m[1], stand));
  }).catch(failed("Die Vorschau"))],
  [/^#\/(lehrkraft|lk)(\/.*)?$/, () => lazy(import("./teacher.js")).then((t) => t.route(location.hash)).catch(failed("Die Lehrkräfteansicht"))],
];
// Nach einem Update von Unterricks (S24): Beim Seitenwechsel fragt update.js höchstens alle 15 Sekunden nach dem aktuellen Stand. Dafür verlässt die
// Seite die bisherige sofort (sie speichert dabei wie bei jedem Seitenwechsel); gibt es einen neuen Stand und ist der Moment sicher, lädt sie an der
// neuen Adresse neu, statt Programmteile des alten Stands nachzuladen – sonst geht es wie bisher weiter.
let routeSeq = 0, routed = false;
/* Seite mit ungespeicherten Eingaben (Umbau 3.H4, „Stundenplan ändern“): Will die Lehrkraft weg, fragt sie nach – beim Wechsel in Unterricks mit einem Fenster (die Adresse bleibt so lange
   die der Seite), beim Neuladen und Schließen der Browser. dirty() → true, solange etwas ungespeichert ist; text = die Rückfrage (auch als Funktion). Gilt, bis eine andere Seite erscheint.
   → Funktion, die eine offene Rückfrage wie „Abbrechen“ schließt: Was sie sagt („Das Speichern läuft noch“), stimmt nicht mehr, sobald das Ergebnis da ist */
let guard = null;
export function guardLeave(dirty, text) {
  const g = { dirty, text, at: location.hash, asking: false, close: null }, unload = (e) => { if (dirty()) { e.preventDefault(); e.returnValue = ""; } };
  guard = g;
  window.addEventListener("beforeunload", unload);
  onLeave(() => { if (guard === g) guard = null; window.removeEventListener("beforeunload", unload); });
  return () => { if (g.close) g.close(); };
}
/* Darf die Lehrkraft die Seite verlassen? Fragt nur, wenn etwas ungespeichert ist; nach „Verlassen“ gilt es als aufgegeben. Auch vor dem Abmelden (teacher.js) */
export async function mayLeave() {
  const g = guard;
  if (!g || !g.dirty()) return true;
  if (g.asking) return false;
  g.asking = true;
  const leave = await confirmDialog("Seite verlassen?", typeof g.text === "function" ? g.text() : g.text, "Verlassen", true, (close) => { g.close = close; });
  g.asking = false; g.close = null;
  if (leave && guard === g) guard = null;
  return leave;
}
export async function hashChanged() {
  const g = guard, want = location.hash;
  if (!g || !g.dirty()) return route();
  if (want === g.at) return;
  history.replaceState(history.state, "", g.at);
  if (await mayLeave()) location.hash = want;
}
export function route() {
  const seq = ++routeSeq;
  if (routed && navCheckDue()) {
    const pre = navBlockers();   // offener Dialog, laufende Präsentation …: noch auf der bisherigen Seite feststellen
    render(waitPage());
    beforeRoute(pre).then((reloading) => { if (!reloading && seq === routeSeq) dispatch(); }, () => { if (seq === routeSeq) dispatch(); });
    return;
  }
  routed = true;
  dispatch();
}
function dispatch() {
  const hash = location.hash || "#/";
  for (const [re, fn] of ROUTES) { const m = re.exec(hash); if (m) return fn(m); }
  go("#/");
}
window.addEventListener("hashchange", hashChanged);
installUpdateChecks();
try { store.del("u.sauth"); store.del("u.sback"); } catch {}   // Reste der früheren Abmeldung nach 90 Minuten (Nachtrag 50)
// beim Abmelden gesicherte Escape-Room-Stände (mit Namen) nicht länger als einen Tag auf dem Gerät lassen
try { for (const k of Object.keys(localStorage)) if (k.startsWith("u.esc.")) { let at = 0; try { at = Number(JSON.parse(localStorage.getItem(k)).at); } catch {} if (!(Date.now() - at < 24 * 3600e3)) localStorage.removeItem(k); } } catch {}
// abgehakte Stationen einer Selbstlern-Phase (nur Kennungen der Stationen, nichts Persönliches) nach 60 Tagen entfernen
try { for (const k of Object.keys(localStorage)) if (k.startsWith("u.sl.")) { let at = 0; try { at = Number(JSON.parse(localStorage.getItem(k)).at); } catch {} if (!(Date.now() - at < 60 * 864e5)) localStorage.removeItem(k); } } catch {}
route();
export { ApiError, $ };
