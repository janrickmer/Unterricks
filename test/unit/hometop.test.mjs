// Nachtrag 53 (Wunsch der Lehrkraft vom 29.11.2026): Startseiten-Kopf (public/hometop.js) – Druckaufträge zugeklappt, in den 90 Minuten vor der ersten Stunde
// des Tages Podcast (nur abspielbar), Gegenstände, Druckliste, dann Kalender; eine laufende Sitzung ganz oben. Server über globalThis.__tapi, Uhr über io.
// Frei erfundene Inhalte.
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
const { installDom, stubs } = await import("./fake-dom.mjs");
register(stubs);
const D = installDom({ hash: "#/lk" });
const S = await import("../../public/shared.js");
const HT = await import("../../public/hometop.js");
const PN = await import("../../public/printnext.js");
const PC = await import("../../public/podcast.js");
const PJ = await import("../../worker/printjobs.js");

const $ = (s, root = document) => root.querySelector(s);
const at = (iso, hhmm) => S.berlinTime(iso, hhmm);
const DAY = "2026-11-30";   // Montag
const id = (n) => String(n).repeat(16);
const sess = (o) => ({ id: id(1), subject: "powi", klass: "8B", title: "Gewaltenteilung", date: DAY, startTime: "08:00", durationMin: 45, school: "gym", label: "PoWi 8b", files: [], ...o });
const withEnd = (s) => ({ ...s, endsAt: S.berlinTime(s.date, s.startTime) + s.durationMin * 60e3 });

test("homeState: Fenster 90 Minuten vor der ersten Stunde, laufende Sitzung, nächste Grenze; Selbstlern-Phase und Vertretung zählen nicht", () => {
  const a = withEnd(sess({ id: id(1), startTime: "08:00" })), b = withEnd(sess({ id: id(2), startTime: "09:50", klass: "10C", title: "Wahlen" }));
  const d = { todaySessions: [a, b], firstStart: at(DAY, "08:00") };
  let st = HT.homeState(d, at(DAY, "06:29"));
  assert.deepEqual([st.morning, st.current.length, st.nextAt], [false, 0, at(DAY, "06:30")], "vor dem Fenster");
  st = HT.homeState(d, at(DAY, "06:30"));
  assert.deepEqual([st.morning, st.current.length, st.nextAt], [true, 0, at(DAY, "08:00")], "genau 90 Minuten vorher");
  st = HT.homeState(d, at(DAY, "07:59"));
  assert.equal(st.morning, true);
  st = HT.homeState(d, at(DAY, "08:00"));
  assert.deepEqual([st.morning, st.current.map((s) => s.id), st.nextAt], [false, [id(1)], at(DAY, "08:45")], "Beginn: Sitzung läuft, Fenster vorbei");
  st = HT.homeState(d, at(DAY, "08:45"));
  assert.deepEqual([st.current.length, st.nextAt], [0, at(DAY, "09:50")], "genau am Ende vorbei");
  st = HT.homeState({ ...d, todaySessions: [b] }, at(DAY, "10:00"));
  assert.deepEqual(st.current.map((s) => s.id), [id(2)]);
  assert.equal(HT.homeState({ ...d, todaySessions: [b] }, at(DAY, "09:00")).morning, false, "die erste Stunde (schon vorbei) bestimmt das Fenster, nicht die nächste");
  // Lehrkraft nicht da
  for (const flag of [{ selbstlern: true }, { substitute: true }]) assert.equal(HT.homeState({ todaySessions: [{ ...a, ...flag }], firstStart: null }, at(DAY, "08:10")).current.length, 0, JSON.stringify(flag));
  // ohne Uhrzeit bzw. ohne Ende keine laufende Sitzung; ohne Daten nichts
  assert.equal(HT.homeState({ todaySessions: [{ ...a, startTime: null }], firstStart: null }, at(DAY, "08:10")).current.length, 0);
  assert.equal(HT.homeState({ todaySessions: [{ ...a, endsAt: null }], firstStart: null }, at(DAY, "08:10")).current.length, 0);
  assert.deepEqual(HT.homeState(null, at(DAY, "08:10")), { morning: false, current: [], nextAt: null });
  // Zeile: Uhrzeit, Fach, Klasse, Titel; Grundschule mit Kurs
  assert.equal(HT.nowLine(a), "08:00–08:45 Uhr · PoWi · 8B – Gewaltenteilung");
  assert.equal(HT.nowLine(withEnd(sess({ subject: "gs", klass: "gs12345678", school: "gs", course: { short: "Reli 2ab" }, title: "Josef" }))), "08:00–08:45 Uhr · Grundschule · Reli 2ab – Josef");
});

test("Server: firstStart = Beginn der ersten Stunde von heute mit Lehrkraft (auch schon vorbei), ohne Vertretung und Selbstlern-Phase", () => {
  const row = (o) => ({ lesson_date: DAY, start_time: "09:50", sub: null, ...o });
  assert.equal(PJ.firstStartOf([row({}), row({ start_time: "08:00" }), row({ start_time: "07:45", sub: "aktiv" }), row({ start_time: "07:00", sub: "selbstlern" }), row({ start_time: "06:00", lesson_date: "2026-12-01" }), row({ start_time: null })], DAY), at(DAY, "08:00"));
  assert.equal(PJ.firstStartOf([row({ start_time: null })], DAY), null);
  assert.equal(PJ.firstStartOf([], DAY), null);
});

/* ---------- Seite ---------- */
const POD = { id: "c".repeat(16), day: DAY, mime: "audio/wav", size: 8044, createdAt: 1, deleteAfter: at("2026-12-02", "23:00"), url: "/api/podcast/" + "c".repeat(16) + "?e=1&s=x", urlExpires: at(DAY, "23:00") };
function fakeAudio() {
  const ls = {}, a = { paused: true, currentTime: 0, duration: NaN, preload: "", _src: "", addEventListener: (t, f) => (ls[t] = ls[t] || []).push(f), removeEventListener: () => {},
    get src() { return a._src; }, set src(v) { a._src = v; }, getAttribute: (k) => (k === "src" ? a._src || null : null), removeAttribute: () => { a._src = ""; }, load: () => {},
    play: () => Promise.resolve(), pause: () => {} };
  return a;
}
let timers;
async function page({ now, sessions = [], firstStart = null, podcasts = [], bring = false }) {
  if (globalThis.__leave) globalThis.__leave();
  timers = [];
  const today = sessions.map((s) => withEnd(s)).filter((s) => s.endsAt > now);
  if (bring && today[0]) today[0].bring = [{ item: "Bibel", note: "Zum Vorlesen im Einstieg." }];
  globalThis.__tapi = async (method, path) => {
    if (path === "/api/teacher/schedule") return { ok: true, units: [], courses: [], lessons: [], freeDays: [], weeks: null };
    if (path === "/api/teacher/print-next") return { ok: true, today: DAY, candidate: "2026-12-01", date: "2026-12-01", sessions: [], now, refreshAt: at("2026-12-01", "00:00"), todaySessions: today, firstStart };
    if (path === "/api/teacher/podcast") return { ok: true, today: DAY, podcasts };
    throw new Error("nicht nachgebildet: " + method + " " + path);
  };
  Object.assign(HT.io, { now: () => now, timer: (fn, ms) => { timers.push(ms); return timers.length; }, untimer: () => {} });
  Object.assign(PN.io, { now: () => now, timer: () => 0, untimer: () => {} });
  Object.assign(PC.io, { now: () => now, audio: fakeAudio });
  const app = document.getElementById("app");
  while (app.firstChild) app.firstChild.remove();
  const top = HT.homeTop();
  app.append(top.el);
  await D.sleep(20);
  return top;
}
const order = (top) => [...top.el.children].map((x) => (x === top.prints ? "prints" : x === top.pack ? "pack" : x === top.week ? "week" : x === top.podcast ? "podcast" : x.id || x.className));

test("Startseite: Druckaufträge zugeklappt (Aufklappen mit Zahl der Dateien), sonst Reihenfolge wie bisher", async () => {
  const top = await page({ now: at(DAY, "10:00"), sessions: [sess({ startTime: "13:00", files: [{ id: id(7), name: "AB.pdf", kind: "file", area: "print", size: 100, print: { copies: 2, duplex: false, color: false } }] })], firstStart: at(DAY, "13:00") });
  assert.deepEqual(order(top), ["week", "hinweise", "prints", "pack", "podcast"], JSON.stringify(order(top)));
  const toggle = $("#pn-toggle", top.prints);
  assert.equal(toggle.getAttribute("aria-expanded"), "false");
  assert.ok($("#pn-fold", top.prints).classList.contains("hidden"));
  assert.equal($(".pn-tl", toggle).textContent, "Aufklappen (1 Datei)");
  assert.ok($(".pn-all", top.prints).classList.contains("hidden"), "„Alle Dateien herunterladen“ erst aufgeklappt");
  D.userClick(toggle);
  assert.equal(toggle.getAttribute("aria-expanded"), "true");
  assert.ok(!$("#pn-fold", top.prints).classList.contains("hidden") && top.prints.classList.contains("pn-open"));
  assert.equal($(".pn-tl", toggle).textContent, "Zuklappen");
  assert.equal(PN.pnToggleText(false, 0), "Aufklappen");
  assert.equal(PN.pnToggleText(false, 5), "Aufklappen (5 Dateien)");
});

test("Startseite: 90 Minuten vor der ersten Stunde Podcast (nur abspielbar), Gegenstände, Druckliste, dann Kalender; danach wieder wie bisher", async () => {
  // mit abspielbarem Podcast und Gegenständen
  let top = await page({ now: at(DAY, "07:00"), sessions: [sess({})], firstStart: at(DAY, "08:00"), podcasts: [POD], bring: true });
  assert.deepEqual(order(top), ["week", "hinweise", "podcast", "pack", "prints"]);
  assert.ok(top.el.classList.contains("morning"));
  assert.ok(!top.pack.classList.contains("hidden"), "Gegenstände sichtbar");
  assert.equal($("#pn-toggle", top.prints).getAttribute("aria-expanded"), "false", "Druckliste zugeklappt");
  assert.ok(timers.some((ms) => ms === 60 * 60e3 + 500), "Zeitgeber bis zum Beginn der ersten Stunde");
  // ohne Podcast: der Knopf „Podcast … entwickeln“ bleibt an seinem Platz unter dem Kalender
  top = await page({ now: at(DAY, "07:00"), sessions: [sess({})], firstStart: at(DAY, "08:00"), podcasts: [] });
  assert.deepEqual(order(top), ["week", "hinweise", "pack", "prints", "podcast"]);
  // vor dem Fenster und nach Beginn der ersten Stunde: wie bisher
  top = await page({ now: at(DAY, "06:00"), sessions: [sess({})], firstStart: at(DAY, "08:00"), podcasts: [POD] });
  assert.deepEqual(order(top), ["week", "hinweise", "prints", "pack", "podcast"]);
  assert.ok(!top.el.classList.contains("morning"));
});

test("Startseite: läuft laut Termin gerade eine Sitzung, steht ganz oben „Sie sind gerade im Unterricht“ mit „Diese Sitzung öffnen“", async () => {
  const top = await page({ now: at(DAY, "08:20"), sessions: [sess({}), sess({ id: id(2), startTime: "09:50", klass: "10C", title: "Wahlen" })], firstStart: at(DAY, "08:00") });
  assert.deepEqual(order(top), ["nowlesson", "week", "hinweise", "prints", "pack", "podcast"]);
  const card = $("#nowlesson", top.el);
  assert.equal($("h2", card).textContent, HT.NOW_TITLE);
  const items = [...card.querySelectorAll(".nl-item")];
  assert.equal(items.length, 1, "nur die laufende Sitzung");
  assert.equal($(".nl-line", items[0]).textContent, "08:00–08:45 Uhr · PoWi · 8B – Gewaltenteilung");
  const a = $("a.nl-open", items[0]);
  assert.equal(a.getAttribute("href"), "#/lk/s/" + id(1));
  assert.equal(a.textContent, "Diese Sitzung öffnen");
  assert.ok(timers.some((ms) => ms === 25 * 60e3 + 500), "Zeitgeber bis zum Ende der Sitzung");
  // Selbstlern-Phase: kein Vorschlag
  const t2 = await page({ now: at(DAY, "08:20"), sessions: [sess({ selbstlern: true })], firstStart: null });
  assert.equal($("#nowlesson", t2.el), null);
});
