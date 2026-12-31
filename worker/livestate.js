// livestate.js – der Zustand der Live-Präsentation als reine Funktionen (ohne Durable Object, deshalb auch in Unit-Tests prüfbar).
// Folie 0 = Codefolie vor Folie 1 (nur mit gültigem Sitzungscode), codeSlides = Platzhalterfolien der PDF, codeShown = „Sitzungscode zeigen“.
// timer (Nachtrag 16) = Timer der Lehrkraft für einen Arbeitsauftrag: null | {total, endsAt, paused: false} (läuft) | {total, left, paused: true}
// – alle Zeiten in ms, endsAt nach der Uhr des Servers.
// video (Nachtrag 38) = Video einer Videofolie, das gerade an einem Beamergerät läuft: null | {n, id, start?, end?, title?, playing, pos, at, rev} (siehe videoReduce);
// vrev zählt die Befehle (bleibt auch über „stop“ monoton).
import { cleanLine, isId } from "./lib.js";
import { isValidCode, cleanCodeSlides, nextSlideOf, TIMER_MAX_MIN, TIMER_TOTAL_MAX_MIN, TIMER_ADDS } from "../public/shared.js";
import { cleanVideoSpec, clampPos } from "../public/videoslides.js";
import { cleanPollSlides, pollKey } from "../public/polls.js";
import { cleanCollectSlides, collectKey } from "../public/collects.js";
import { cleanWippeSlides, wippeKey, showSpots } from "../public/wippe.js";

// revealAt (Nachtrag 44) = zuletzt Material freigegeben (Materialfolie live gezeigt bzw. von Hand, ms) – bleibt wie v über „stop“ und „Präsentation für alle beenden“
// pollSlides (Nachtrag 46) = Umfragefolien der laufenden Präsentation [{n, q, options}] (schickt die Lehrkraft beim Start, wie codeSlides), pollShown = Folie,
// deren Ergebnis gerade am Beamer steht („Ergebnis am Beamer zeigen“; endet mit jedem Folienwechsel), pollAt = zuletzt wurde eine Umfrage beendet (ms; bleibt wie revealAt)
// collectSlides (Nachtrag 54) = Wortwolken- und Textbündelfolien der laufenden Präsentation [{n, kind, q, max}] (schickt die Lehrkraft beim Start), collectShown = Folie,
// deren Einträge gerade am Beamer stehen („Am Beamer zeigen“; endet mit jedem Folienwechsel), collectAt = zuletzt wurde eine Sammlung beendet, ihr Ergebnis geändert
// oder gelöscht (ms; bleibt wie pollAt)
// pollForAll / collectForAll (Nachtrag 68, Änderung 1) = Folie, deren Ergebnis bzw. Einträge die Lehrkraft vorzeitig für alle sichtbar geschaltet hat – am Beamer und
// auf den Geräten der Schüler:innen, live mitwachsend. Gilt nur zusammen mit pollShown bzw. collectShown derselben Folie (für alle heißt: auch am Beamer) und endet wie
// diese mit jedem Folienwechsel und „Präsentation für alle beenden“ (seit Nachtrag 73 nicht mehr mit „Sitzungscode zeigen“: das blendet nur den Code am Beamer ein)
// wippeSlides (Nachtrag 70) = Wippe- und Plenums-Folien der laufenden Präsentation [{n, kind, q, task?}] (schickt die Lehrkraft beim Start), plenumShown = Folie, deren
// Gruppenergebnis gerade sichtbar ist („Gruppenergebnis sichtbar machen“: am Beamer und auf den Geräten der Schüler:innen; endet mit jedem Folienwechsel)
// Nachtrag 73 (Wunsch der Lehrkraft vom 09.12.2026): „Sitzungscode zeigen“ (codeShown) blendet die Codefolie nur bei Lehrkraft und Beamer ein (liveView je Rolle) –
// die Schüler:innen sehen weiter die Folie, Umfrage, Wortwolke, Textbündel, Wippe und Plenum bleiben offen, gezeigte Ergebnisse bleiben stehen (am Beamer wieder
// nach „Zurück zu Folie n“, auf den Geräten der Schüler:innen die ganze Zeit). Nur das Video endet (es läuft am Beamer, dort steht jetzt der Code).
export const LIVE_IDLE = { active: false, fileId: null, pages: 0, slide: 1, startedAt: null, updatedAt: null, v: 0, code: null, title: "", codeSlides: [], codeShown: false, timer: null, video: null, vrev: 0, revealAt: 0,
  pollSlides: [], pollShown: null, pollAt: 0, collectSlides: [], collectShown: null, collectAt: 0, pollForAll: null, collectForAll: null, wippeSlides: [], plenumShown: null, wzOn: false, wippeShare: null };

/* Nachricht der Lehrkraft auf den Zustand anwenden (verändert st). true = geändert (v zählt hoch, alle bekommen den neuen Stand). */
export function liveReduce(st, m, now) {
  if (!m || typeof m !== "object") return false;
  if (m.t === "start" && typeof m.fileId === "string" && isId(m.fileId) && Number.isInteger(m.pages) && m.pages >= 1 && m.pages <= 300) {
    const code = isValidCode(m.code) ? m.code : null, min = code ? 0 : 1;   // Folie 0 (Codefolie) nur mit Code
    // resume: Läuft diese Präsentation schon, geht es an der laufenden Stelle weiter (die Seite der Lehrkraft kennt sie nicht immer)
    const same = m.resume === true && st.active && st.fileId === m.fileId && st.pages === m.pages && st.code === code;
    const slide = same ? Math.min(Math.max(min, st.slide), m.pages) : Number.isInteger(m.slide) ? Math.min(Math.max(min, m.slide), m.pages) : min;
    const codeShown = !!code && slide >= 1 && (same ? !!st.codeShown : m.codeShown === true);
    // Video (Nachtrag 38): dieselbe Präsentation auf derselben Folie behält es – auch ohne resume (so meldet sich die Seite der Lehrkraft nach jeder
    // Wiederverbindung): sonst endete das Video am Beamer bei jedem kurzen WLAN-Aussetzer der Lehrkraft
    const samePres = st.active && st.fileId === m.fileId && st.pages === m.pages && st.code === code;
    Object.assign(st, { active: true, fileId: m.fileId, pages: m.pages, slide, startedAt: same ? st.startedAt : now, code, title: cleanLine(m.title, 200),
      codeSlides: code ? cleanCodeSlides(m.codeSlides, m.pages) : [], codeShown, video: samePres && st.video && st.video.n === slide && !codeShown ? st.video : null,
      // Umfragefolien (Nachtrag 46): fehlen sie in der Nachricht (ältere, gecachte Seite der Lehrkraft), bleiben die der laufenden Präsentation
      pollSlides: m.pollSlides === undefined && samePres ? st.pollSlides || [] : cleanPollSlides(m.pollSlides, m.pages),
      pollShown: samePres && st.pollShown === slide ? st.pollShown : null,
      // Wortwolken- und Textbündelfolien (Nachtrag 54): ebenso – und „Am Beamer zeigen“ bleibt nur bei derselben Präsentation auf derselben Folie
      collectSlides: m.collectSlides === undefined && samePres ? st.collectSlides || [] : cleanCollectSlides(m.collectSlides, m.pages),
      collectShown: samePres && st.collectShown === slide ? st.collectShown : null,
      // „für alle sichtbar“ (Nachtrag 68): ebenso – nur zusammen mit dem Zeigen am Beamer
      pollForAll: samePres && st.pollForAll === slide && st.pollShown === slide ? st.pollForAll : null,
      collectForAll: samePres && st.collectForAll === slide && st.collectShown === slide ? st.collectForAll : null,
      // Wippe- und Plenums-Folien (Nachtrag 70): ebenso – das sichtbare Gruppenergebnis bleibt nur bei derselben Präsentation auf derselben Folie
      wippeSlides: m.wippeSlides === undefined && samePres ? st.wippeSlides || [] : cleanWippeSlides(m.wippeSlides, m.pages),
      plenumShown: samePres && st.plenumShown === slide ? st.plenumShown : null });
    // Folie zum Zeigen einer Wippe (Paket 4.H4 D): ein Zustand über der Folie – nach einer Wiederverbindung gilt der der Seite der Lehrkraft
    st.wzOn = (same ? !!st.wzOn : m.wz === true) && showSpots(st.wippeSlides).has(slide);
    if (!st.wzOn || !samePres) st.wippeShare = null;
  } else if (m.t === "goto" && st.active && Number.isInteger(m.slide)) {
    const before = st.slide + "|" + !!st.wzOn;
    st.slide = Math.min(Math.max(st.code ? 0 : 1, m.slide), st.pages);
    st.wzOn = m.wz === true && showSpots(st.wippeSlides).has(st.slide);
    if (before !== st.slide + "|" + st.wzOn) st.wippeShare = null;   // eine andere Folie nimmt die gezeigte Wippe vom Beamer
    st.codeShown = false; st.video = null;   // eine andere Folie: das Video endet
    if (st.pollShown !== st.slide) st.pollShown = null;   // … und das Ergebnis einer Umfrage steht nicht mehr am Beamer
    if (st.collectShown !== st.slide) st.collectShown = null;   // … ebenso die Einträge einer Wortwolke bzw. eines Textbündels (Nachtrag 54)
    if (st.pollForAll !== st.pollShown) st.pollForAll = null;   // … und „für alle sichtbar“ (Nachtrag 68) nicht mehr auf den Geräten der Schüler:innen
    if (st.collectForAll !== st.collectShown) st.collectForAll = null;
    if (st.plenumShown !== st.slide) st.plenumShown = null;   // … und das Gruppenergebnis der Plenums-Argumente (Nachtrag 70)
  } else if (m.t === "code" && st.active && st.code) {   // „Sitzungscode zeigen“ über der aktuellen Folie
    const on = m.on === true && st.slide >= 1;
    if (on === !!st.codeShown) return false;
    st.codeShown = on;
    if (on) st.video = null;   // das Video endet (am Beamer steht jetzt der Code) – Umfrage, Sammlung, Wippe, Plenum und gezeigte Ergebnisse bleiben (Nachtrag 73)
  } else if (m.t === "stop") {
    Object.assign(st, { ...LIVE_IDLE, v: st.v, vrev: st.vrev || 0, revealAt: st.revealAt || 0, pollAt: st.pollAt || 0, collectAt: st.collectAt || 0, sharesAt: st.sharesAt || 0, sharesGone: st.sharesGone || 0 });   // v, vrev und revealAt bleiben monoton (die Schüler:innen-Seite überspringt bekannte Stände); der Timer endet mit
  } else if (m.t === "timer") {
    // v und updatedAt bleiben: v ist der Stand der Folie – die Seiten gleichen den Timer vor der Prüfung von v ab, das Folienbild lädt nicht neu
    return st.active ? timerReduce(st, m, now) : false;
  } else if (m.t === "video") {
    return videoReduce(st, m, now);   // wie der Timer: v bleibt (das Folienbild ändert sich nicht)
  } else if (m.t === "poll") {
    return pollReduce(st, m);   // ebenso: v bleibt
  } else if (m.t === "collect") {
    return collectReduce(st, m);   // ebenso (Nachtrag 54): nur „Am Beamer zeigen“ und „für alle sichtbar“ – sperren, wieder öffnen und ausblenden ändern den Eintrag im Durable Object
  } else if (m.t === "plenum") {
    return plenumReduce(st, m);   // ebenso (Nachtrag 70): nur „Gruppenergebnis sichtbar machen“ – Argumente und Phase ändern den Eintrag im Durable Object
  } else return false;
  st.v = (st.v || 0) + 1; st.updatedAt = now;
  return true;
}

/* Was eine Rolle sieht: {slide (für das Folienbild, null = keins), code (Codefolie {code, title, lines, codeShown} oder null)}.
   Folie 0 hat kein Folienbild; an Platzhalterfolien bleibt es als Rückfall für ältere, gecachte Seiten. „Sitzungscode zeigen“ (codeShown) gilt nur für Lehrkraft
   und Beamer (Nachtrag 73): role "student" sieht weiter die Folie darunter. Ohne role wie Lehrkraft und Beamer. */
export function liveView(st, role = "") {
  const peek = !!st.codeShown && role !== "student";
  const slide = st.active && st.fileId && st.slide >= 1 ? st.slide : null;
  const cs = st.active && isValidCode(st.code) ? (st.slide === 0 || peek ? { lines: [] } : (st.codeSlides || []).find((x) => x.n === st.slide)) : null;
  return { slide, code: cs ? { code: st.code, title: st.title || "", lines: cs.lines || [], codeShown: peek } : null };
}
/* die aktuelle Folie ist selbst eine Codefolie (Folie 0 bzw. Platzhalterfolie) – „Sitzungscode zeigen“ zählt hier nicht (Nachtrag 73) */
const onCodeSlide = (st) => !!liveView(st, "student").code;

/* Beamergerät (Nachtrag 15): die nächste Folie als Folienbild zum Vorladen – wie die Vorschau der Lehrkraft (nextSlideOf). null, wenn keine
   Folie mehr kommt oder die nächste eine Codefolie ist (kein Bild); bei „Sitzungscode zeigen“ die Folie darunter. */
export function liveNext(st) {
  if (!st || !st.active || !st.fileId || !Number.isInteger(st.slide) || !Number.isInteger(st.pages)) return null;
  const withCode = isValidCode(st.code);
  const x = nextSlideOf({ cur: st.slide, n: st.pages, peek: withCode && !!st.codeShown, holders: (st.codeSlides || []).map((c) => c.n), withCode });
  return x.end || x.code || !Number.isInteger(x.k) || x.k < 1 || x.k > st.pages ? null : x.k;
}

/* ---------- Timer (Nachtrag 16 der Lehrkraft vom 13.11.2026) ----------
   op "start" {min 1–120} startet neu (auch über einen laufenden), "pause"/"resume", "add" {min 1|5} verlängert (insgesamt höchstens 180 Minuten;
   nach Ablauf beginnt er mit dieser Zeit neu – „+1 Min“ heißt dann: noch eine Minute), "stop" schließt ihn. Folienwechsel, Codefolie und
   „Sitzungscode zeigen“ lassen ihn stehen, „Präsentation für alle beenden“ (stop) löscht ihn. Ungültig → false (keine Änderung). */
const MIN_MS = 60e3;
export const timerOf = (st) => {
  const t = st && st.timer;
  if (!t || typeof t !== "object" || !Number.isFinite(t.total) || t.total <= 0) return null;
  if (t.paused === true) return Number.isFinite(t.left) && t.left > 0 ? t : null;
  return Number.isFinite(t.endsAt) ? t : null;
};
export function timerReduce(st, m, now) {
  const cur = timerOf(st), left = cur ? (cur.paused ? cur.left : cur.endsAt - now) : 0;
  const min = m.min;
  if (m.op === "start") {
    if (!Number.isInteger(min) || min < 1 || min > TIMER_MAX_MIN) return false;
    st.timer = { total: min * MIN_MS, endsAt: now + min * MIN_MS, paused: false };
  } else if (m.op === "pause") {
    if (!cur || cur.paused || left <= 0) return false;
    st.timer = { total: cur.total, left, paused: true };
  } else if (m.op === "resume") {
    if (!cur || !cur.paused) return false;
    st.timer = { total: cur.total, endsAt: now + cur.left, paused: false };
  } else if (m.op === "add") {
    if (!cur || !TIMER_ADDS.includes(min)) return false;
    if (left <= 0) { st.timer = { total: min * MIN_MS, endsAt: now + min * MIN_MS, paused: false }; return true; }   // abgelaufen: neu
    const total = Math.min(TIMER_TOTAL_MAX_MIN * MIN_MS, cur.total + min * MIN_MS), d = total - cur.total;
    if (d <= 0) return false;
    st.timer = cur.paused ? { total, left: cur.left + d, paused: true } : { total, endsAt: cur.endsAt + d, paused: false };
  } else if (m.op === "stop") {
    if (!st.timer) return false;
    st.timer = null;
  } else return false;
  return true;
}
/* Was alle über den Timer bekommen: {left (ms zum Zeitpunkt now, ≥ 0), total, paused} oder null. Berechnet beim Senden mit der Uhr des Servers –
   die Seiten zählen ab dem Empfang selbst weiter (falsch gehende Uhren der Geräte zählen so nicht). */
export function liveTimer(st, now) {
  const t = st && st.active ? timerOf(st) : null;
  if (!t) return null;
  const left = t.paused ? t.left : t.endsAt - now;
  return { left: Math.max(0, Math.min(t.total, Math.round(left))), total: Math.round(t.total), paused: t.paused === true };
}

/* ---------- Videofolien (Nachtrag 38 der Lehrkraft vom 17.11.2026) ----------
   Die Präsentation der Lehrkraft entscheidet, wo ein Video spielt; nur wenn es an einem Beamergerät läuft, geht es über den Server. m = {t:"video", op, n, …}:
   "set" {video: {id, start?, end?, title?}, playing, pos (Sekunden im Video), rev} = der ganze gewünschte Stand (abspielen, pausieren, springen; rev zählt die
   Präsentation – jeder Befehl wird am Beamer genau einmal ausgeführt; fehlt er, zählt der Server weiter), "close" (zurück zur Folie). Nur auf der aktuellen
   Folie (n = slide, keine Codefolie); ein Folienwechsel, die Codefolie und „stop“ beenden das Video. Ungültig → false. */
const posAt = (cur, now) => (cur.playing ? cur.pos + Math.max(0, now - cur.at) / 1000 : cur.pos);
export function videoReduce(st, m, now) {
  const cur = st.video && typeof st.video === "object" && Number.isInteger(st.video.n) ? st.video : null;
  if (m.op === "close") { if (!cur) return false; st.video = null; return true; }
  if (m.op !== "set" || !st.active || !Number.isInteger(m.n) || m.n < 1 || m.n !== st.slide || liveView(st).code) return false;
  const v = cleanVideoSpec(m.video);
  if (!v || typeof m.playing !== "boolean") return false;
  const rev = Number.isInteger(m.rev) && m.rev > 0 && m.rev < 1e9 ? m.rev : (st.vrev || 0) + 1;
  st.vrev = Math.max(st.vrev || 0, rev);
  st.video = { n: m.n, ...v, playing: m.playing, pos: clampPos(v, Number.isFinite(m.pos) ? m.pos : v.start || 0), at: now, rev };
  return true;
}
/* Was Lehrkraft und Beamer über das Video bekommen (Schüler:innen nie): Stelle zum Zeitpunkt now nach der Uhr des Servers – die Geräte rechnen ab dem Empfang weiter */
export function liveVideo(st, now) {
  const v = st && st.active && st.video && typeof st.video === "object" ? st.video : null;
  if (!v || v.n !== st.slide) return null;
  const spec = cleanVideoSpec(v);
  if (!spec) return null;
  return { n: v.n, ...spec, playing: v.playing === true, pos: Math.round(clampPos(spec, posAt(v, now)) * 10) / 10, rev: Number.isInteger(v.rev) ? v.rev : 0 };
}

/* ---------- Umfragefolien (Nachtrag 46 der Lehrkraft vom 24.11.2026) ----------
   Die Umfrage der aktuellen Folie: nur bei laufender Präsentation, auf einer echten Folie (keine Codefolie; unter „Sitzungscode zeigen“ läuft sie weiter – Nachtrag 73).
   → {k (Kennung: Datei und Folie), n, q, options} oder null. Gezählt wird im Durable Object (worker/live.js), nicht in diesem Zustand. */
export function livePoll(st) {
  if (!st || !st.active || !st.fileId || !(st.slide >= 1) || onCodeSlide(st)) return null;
  const p = (Array.isArray(st.pollSlides) ? st.pollSlides : []).find((x) => x && x.n === st.slide);
  return p ? { k: pollKey(st.fileId, p.n), n: p.n, q: p.q, options: p.options } : null;
}
/* {t:"poll", op:"show", on} der Lehrkraft: Ergebnis der Umfrage der aktuellen Folie am Beamer zeigen bzw. wieder ausblenden (das Durable Object nimmt „zeigen“ erst
   nach dem Ende der Abstimmung an). {t:"poll", op:"all", on} (Nachtrag 68, Änderung 1): das Ergebnis schon vorher für alle sichtbar – am Beamer und auf den Geräten
   der Schüler:innen, die Abstimmung läuft weiter; „aus“ verbirgt es wieder überall (vor dem Ende gibt es kein Ergebnis nur am Beamer). Ausblenden am Beamer nimmt
   auch „für alle“ zurück. Ungültig bzw. unverändert → false. */
export function pollReduce(st, m) {
  if ((m.op !== "show" && m.op !== "all") || typeof m.on !== "boolean") return false;
  const cur = livePoll(st), want = m.on && cur ? cur.n : null;
  if (m.on && !cur) return false;
  const shown = st.pollShown ?? null, all = st.pollForAll ?? null;
  const next = m.op === "all" ? { shown: want, all: want } : { shown: want, all: want === null ? null : all };
  if (next.shown === shown && next.all === all) return false;
  st.pollShown = next.shown; st.pollForAll = next.all;
  return true;
}

/* ---------- Wortwolke und Textbündel (Nachtrag 54 der Lehrkraft vom 29.11.2026) ----------
   Die Sammelfolie der aktuellen Folie für Beginn und Ende der Sammlung – auch unter „Sitzungscode zeigen“ (das beendet nichts). Nie auf einer
   Platzhalterfolie (Codefolie) und nie, wenn dieselbe Folie eine Umfrage trägt (eine Folie ist entweder Umfrage- oder Sammelfolie: die Umfrage gilt).
   → {k (Kennung: Datei und Folie), n, kind, q, max} oder null. Gesammelt wird im Durable Object (worker/live.js), nicht in diesem Zustand. */
export function collectSlideOf(st) {
  if (!st || !st.active || !st.fileId || !(st.slide >= 1)) return null;
  const c = (Array.isArray(st.collectSlides) ? st.collectSlides : []).find((x) => x && x.n === st.slide);
  if (!c) return null;
  if (isValidCode(st.code) && (Array.isArray(st.codeSlides) ? st.codeSlides : []).some((x) => x && x.n === st.slide)) return null;
  if ((Array.isArray(st.pollSlides) ? st.pollSlides : []).some((p) => p && p.n === st.slide)) return null;
  return { k: collectKey(st.fileId, c.n), n: c.n, kind: c.kind, q: c.q, max: c.max };
}
/* Die Sammlung, die gerade live gezeigt wird (wie livePoll: laufende Präsentation, echte Folie, keine Codefolie – auch unter „Sitzungscode zeigen“) – nur dann
   nimmt das Durable Object Einträge an, und nur dann bekommen alle collect. → wie collectSlideOf oder null */
export function liveCollect(st) {
  const c = collectSlideOf(st);
  if (!c || onCodeSlide(st)) return null;
  const p = livePoll(st);
  return p && p.n === c.n ? null : c;
}
/* {t:"collect", op:"show", on} der Lehrkraft: die Einträge der Sammlung der aktuellen Folie am Beamer zeigen bzw. wieder verstecken – jederzeit (auch während
   gesammelt wird: die Wolke wächst live). {t:"collect", op:"all", on} (Nachtrag 68, Änderung 1): die Einträge für alle sichtbar – am Beamer und auf den Geräten der
   Schüler:innen; „aus“ nimmt sie nur von den Geräten der Schüler:innen (am Beamer bleiben sie, bis die Lehrkraft sie dort ausblendet). Am Beamer ausblenden nimmt auch
   „für alle“ zurück (für alle heißt: auch am Beamer). Ungültig bzw. unverändert → false. */
export function collectReduce(st, m) {
  if ((m.op !== "show" && m.op !== "all") || typeof m.on !== "boolean") return false;
  const cur = liveCollect(st), want = m.on && cur ? cur.n : null;
  if (m.on && !cur) return false;
  const shown = st.collectShown ?? null, all = st.collectForAll ?? null;
  const next = m.op === "all" ? { shown: m.on ? want : shown, all: want } : { shown: want, all: want === null ? null : all };
  if (next.shown === shown && next.all === all) return false;
  st.collectShown = next.shown; st.collectForAll = next.all;
  return true;
}

/* ---------- Argumentationswippe und Plenums-Argumente (Nachtrag 70 der Lehrkraft vom 07.12.2026) ----------
   Die Wippe- bzw. Plenums-Folie, die gerade live gezeigt wird – wie liveCollect: laufende Präsentation, echte Folie, keine Codefolie (auch unter „Sitzungscode zeigen“),
   und nie auf einer Folie, die eine Umfrage oder eine Sammlung trägt (eine Folie ist nur eines: Umfrage und Sammlung gelten). → {k, n, kind, q, task?} oder null */
function liveWippeSlide(st) {
  if (!st || !st.active || !st.fileId || !(st.slide >= 1) || onCodeSlide(st)) return null;
  const w = (Array.isArray(st.wippeSlides) ? st.wippeSlides : []).find((x) => x && x.n === st.slide);
  if (!w || livePoll(st) || collectSlideOf(st)) return null;
  return { k: wippeKey(st.fileId, w.n), ...w };
}
/* die Wippe der aktuellen Folie (schaltet bei allen das Fenster frei) → {k, n, q, task} oder null */
export function liveWippe(st) { const w = liveWippeSlide(st); return w && w.kind === "wippe" ? { k: w.k, n: w.n, q: w.q, task: w.task || "" } : null; }
/* das Plenum der aktuellen Folie → {k, n, q} oder null. Gesammelt und bewertet wird im Durable Object (worker/live.js), nicht in diesem Zustand */
export function livePlenum(st) { const w = liveWippeSlide(st); return w && w.kind === "plenum" ? { k: w.k, n: w.n, q: w.q } : null; }
/* {t:"plenum", op:"show", on} der Lehrkraft: das Gruppenergebnis des Plenums der aktuellen Folie sichtbar machen bzw. wieder ausblenden (das Durable Object nimmt „sichtbar“
   erst an, wenn bewertet wird). Ungültig bzw. unverändert → false */
export function plenumReduce(st, m) {
  if (m.op !== "show" || typeof m.on !== "boolean") return false;
  const cur = livePlenum(st), want = m.on && cur ? cur.n : null;
  if (m.on && !cur) return false;
  if ((st.plenumShown ?? null) === want) return false;
  st.plenumShown = want;
  return true;
}
