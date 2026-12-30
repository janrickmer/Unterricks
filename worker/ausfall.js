// ausfall.js – Ausfall einer Sitzung: gemeinsame Teile für alle Wege, auf denen die Lehrkraft einen einträgt (Umbau 3.H4 Teil B, docs/umbau/DATENMODELL.md 7). Gefragt wird immer: verschieben,
// ohne Termin behalten oder in den Papierkorb. Ohne Antwort (how) speichert keine Route etwas; sie antwortet mit 409 ask_how samt den betroffenen Sitzungen und dem, was jede Antwort bewirkt.
// Wege: eine Sitzung fällt aus (gs.js, beide Schulen), „Ferien und bekannte Ausfälle“ in den Rahmendaten einer Einheit (units.js, breakPlan) und eine Klasse, die aus dem Stundenplan
// genommen wird (timetable.js; dort ohne „verschieben“). Gerechnet wird in public/planning.js, der Papierkorb liegt in trash.js. Protokolliert wird hier nichts.
import { HttpError, bad, randomId } from "./lib.js";
import { liveNow } from "./trash.js";
import { GS_SUBJECT, berlinToday } from "../public/shared.js";
import { CANCEL_HOW, lessonBegun, rowBegun, planFreeShift, planUndated, keepLeft } from "../public/planning.js";

export const ASK_HOW = "Bitte wählen Sie, wie der Ausfall gespeichert werden soll: verschieben, ohne Termin behalten oder in den Papierkorb. Gespeichert ist noch nichts. Zeigt die Seite keine Auswahl, laden Sie sie bitte neu.";
/* Antwort der Lehrkraft aus der Anfrage: undefined = noch keine (dann fragt der Server), alles andere als eine der erlaubten wird abgelehnt */
export function howFrom(v, allowed = CANCEL_HOW) {
  if (v === undefined || v === null) return undefined;
  if (!allowed.includes(v)) throw bad("Diese Antwort zum Ausfall gibt es hier nicht.");
  return v;
}
/* Läuft in einer dieser Sitzungen gerade die Live-Präsentation? (nur Gymnasium, nur heutige, die nach der Uhr noch nicht begonnen haben) → setzt live an der Sitzung */
export async function markLive(c, subject, lessons) {
  if (subject === GS_SUBJECT) return;
  const today = berlinToday(c.now);
  await Promise.all(lessons.filter((l) => !l.cancelled && l.row && l.date === today && !lessonBegun(l, c.now)).map(async (l) => { l.live = await liveNow(c, l.id, today); }));
}

/* ---------- Selbstlern-Phasen (DATENMODELL 6) ----------
 * Selbstlern-Phasen einer Klasse, deren Termin oder deren folgende Sitzung sich ändert, mit altem und neuem Datum – auch eine schon vergangene, denn ihre Musterlösung öffnet erst mit der
 * folgenden (nextSession in lessons.js: späterer Tag oder am selben Tag späterer Beginn). Ändert sich nur die nächste mit der Lehrkraft (nextTeacherLesson: bis dahin sind die Stationen
 * Hausaufgabe und die KI-Hilfen offen), nennt der Eintrag diese (own). all = Sitzungen der Klasse [{id, unitId, title, date, time, cancelled, selbstlern}]; moved = Map Sitzung → neuer
 * Termin {date, time} oder null (kommt in den Papierkorb) */
const place = (l) => ({ date: l.date, time: l.time || null });
export function selbstlernChanges(all, moved) {
  const list = all.filter((l) => !l.cancelled), now = list.map((l) => (moved.has(l.id) ? { ...l, ...(moved.get(l.id) || { date: null, time: null }), gone: !moved.get(l.id) } : l));
  const when = (l) => l.date + (l.time || ""), first = (xs, l, ok) => (l.date ? xs.filter((o) => o.date && ok(o)).sort((a, b) => (when(a) < when(b) ? -1 : when(a) > when(b) ? 1 : 0))[0] || null : null);
  const next = (xs, l) => first(xs, l, (o) => o.date > l.date || (o.date === l.date && !!l.time && !!o.time && o.time > l.time)), taught = (xs, l) => first(xs, l, (o) => o.date > l.date && !o.selbstlern);
  return list.map((l, i) => ({ l, after: now[i] })).filter(({ l, after }) => l.selbstlern && !after.gone).flatMap(({ l, after }) => [[next, false], [taught, true]].map(([of, own]) => {
    const a = of(list, l), b = of(now, after);
    return { lessonId: l.id, unitId: l.unitId, title: l.title, from: place(l), to: place(after), nextFrom: a ? place(a) : null, nextTo: b ? place(b) : null, own };
  }).filter((s) => JSON.stringify([s.from, s.nextFrom]) !== JSON.stringify([s.to, s.nextTo])).slice(0, 1));
}
/* Sitzungen der Klasse einer Einheit dafür – nur, wenn darunter eine Selbstlern-Phase ist (in der Grundschule gibt es keine), sonst [] */
async function selbstlernLessons(db, u) {
  if (u.subject === GS_SUBJECT) return [];
  const { results = [] } = await db.prepare("SELECT l.id, l.unit_id, l.title, l.lesson_date, l.start_time, l.cancelled, (SELECT s.status FROM substitutes s WHERE s.lesson_id=l.id) AS sub FROM lessons l WHERE l.unit_id=?1 OR l.course_id=?2")
    .bind(u.id, u.course_id || "").all();
  const list = results.map((l) => ({ id: l.id, unitId: l.unit_id || null, title: l.title || "", date: l.lesson_date || null, time: l.start_time || null, cancelled: !!l.cancelled, selbstlern: l.sub === "selbstlern" || l.sub === "aktiv" }));
  return list.some((l) => l.selbstlern) ? list : [];
}

/* ---------- Was jede Antwort bewirkt ----------
 * plans = {shift: Plan oder null, held: Meldung, weshalb Verschieben nicht geht, undated: Plan, trash: {rows, gone: [uid], undated: [uid ohne Sitzung]}}; hits = betroffene Stunden (uid) →
 * {plan: Vorschau zum Verschieben oder null, version, lessons: [{lessonId, n, title, date, time}], answers: {shift: {…, blocked}, undated, trash}} */
const preview = (p) => ({ moves: p.moves, undated: p.undated, undatedRows: p.undatedRows, lengthChanges: p.lengthChanges });
export async function answersOf(c, u, { rows, byRow, hits, plans, keep = [], cancelled = null }) {
  const all = await selbstlernLessons(c.db, u), title = (r) => r.stundenfrage || (byRow.get(r.uid) || {}).title || "", hit = new Set(hits);
  const self = (moves, gone = []) => selbstlernChanges(all, new Map([...moves.filter((m) => m.lessonId).map((m) => [m.lessonId, m.to || { date: null, time: null }]), ...gone.map((uid) => [(byRow.get(uid) || {}).id, null])]));
  const base = cancelled ? { cancelled } : {}, { shift, held, undated, trash } = plans, plan = shift ? { ...preview(shift), undatedRows: shift.undatedRows.filter((r) => !keep.includes(r.uid)), ...base } : null;   // wer ohnehin ohne Termin bleiben soll (keep), fehlt nicht
  return { plan, version: u.version,
    lessons: rows.map((r, i) => ({ r, n: i + 1, l: byRow.get(r.uid) || null })).filter((x) => hit.has(x.r.uid)).map(({ r, n, l }) => ({ lessonId: l ? l.id : null, n, title: title(r), date: r.date || null, time: (l && l.time) || r.time || null, minutes: r.minutes ?? null })),
    answers: { shift: plan ? { ...plan, blocked: null, selbstlern: self(shift.moves) } : { blocked: held, moves: [], undated: [], undatedRows: [], lengthChanges: [], selbstlern: [] },
      undated: { ...preview(undated), selbstlern: self(undated.moves) },
      trash: { gone: rows.map((r, i) => ({ uid: r.uid, n: i + 1, title: title(r) })).filter((x) => trash.gone.includes(x.uid)).map(({ n, title: t }) => ({ n, title: t })), selbstlern: self([], trash.gone) } } };
}
/* Antwort „In den Papierkorb“: Stunden mit Sitzung verschwinden aus der Tabelle, solche ohne bleiben ohne Termin in der Einheit */
export function planTrash(rows, uids, byRow) {
  const hit = new Set(uids), gone = uids.filter((uid) => byRow.has(uid)), out = new Set(gone);
  return { rows: rows.filter((r) => !out.has(r.uid)).map((r) => (hit.has(r.uid) ? { ...r, date: null, time: null } : r)), gone, undated: uids.filter((uid) => !out.has(uid)) };
}
/* Einträge für den Hinweis „Einheit überarbeiten“, einer je ausgefallener Stunde. next = Zeilen danach; lengths stehen nur am ersten */
export function cancelItems({ c, how, hits, rows, next, byRow, lengths = [], extra = {} }) {
  const after = new Map(next.map((r) => [r.uid, r]));
  return rows.filter((r) => hits.includes(r.uid)).sort((a, b) => (a.date + (a.time || "") < b.date + (b.time || "") ? -1 : 1)).map((r, i) => {
    const l = byRow.get(r.uid), real = how === "trash" && !l ? "undated" : how;
    return { id: randomId(4), how: real, ...(how === "shift" && !(after.get(r.uid) || {}).date ? { lost: true } : {}), date: r.date, time: (l && l.time) || r.time || null, minutes: r.minutes ?? null, lessonId: l ? l.id : null, placeholderId: null,
      title: r.stundenfrage || (l && l.title) || "", at: c.now, lengths: i ? [] : lengths.map(({ uid, n, from, to }) => ({ uid, n, from, to })), ...extra };
  });
}
/* keep (Stunden, die nach einem Ausfall ohne Termin bleiben sollen) nach einer Antwort */
export const keepWith = (keep, how, uids, next) => keepLeft([...new Set([...keep, ...(how === "shift" ? [] : uids)])], next);

/* ---------- „Ferien und bekannte Ausfälle“ in den Rahmendaten einer Einheit (B5) ----------
 * was/now = Einträge vorher und nachher, params = neue Rahmendaten zum Rechnen (spreadParams), rows und lessons = Stunden und Sitzungen der Einheit, keep wie oben. Betroffen sind kommende Stunden, deren Tag
 * durch einen neuen oder geänderten Eintrag neu ausfällt. Was heute schon begonnen hat, bleibt stehen. Gefragt wird, sobald eine davon eine Sitzung hat → null (nichts zu fragen) oder {hits, plans, byRow} */
/* Stunden dafür: Weicht das Datum einer Sitzung von dem ihrer Zeile ab (Bestand von vor 3.H2), zählt das der Sitzung – wie beim Verschieben (planFreeShift). Die Zeile übernimmt es, damit das Spiegeln
   die Sitzung nicht auf den alten Tag zurücklegt */
export const datesOfLessons = (rows, lessons) => { const by = new Map(lessons.filter((l) => l.row && !l.cancelled && l.date).map((l) => [l.row, l])); return rows.map((r) => { const l = by.get(r.uid); return l && l.date !== r.date ? { ...r, date: l.date, time: l.time || null } : r; }); };
const covers = (list, d) => list.some((b) => d >= b.from && d <= b.to);
export async function breakHits(c, u, { was, now, rows, lessons }) {
  const today = berlinToday(c.now), hit = (d) => d >= today && covers(now, d) && !covers(was, d), byRow = new Map(lessons.filter((l) => l.row && !l.cancelled).map((l) => [l.row, l]));
  const of = (r) => (byRow.has(r.uid) ? byRow.get(r.uid).date : r.date) || null, isHit = (r) => !!of(r) && hit(of(r));
  if (!rows.some((r) => isHit(r) && byRow.has(r.uid))) return null;
  await markLive(c, u.subject, lessons);
  const hits = rows.filter((r) => isHit(r) && !rowBegun(r, byRow, c.now)).map((r) => r.uid);
  return hits.some((uid) => byRow.has(uid)) ? { hit, hits, byRow } : null;
}
export function breakPlans(c, { hit, hits, byRow }, { params, rows, lessons, keep }) {
  let shift = null, held = null;
  try { shift = planFreeShift({ params, rows, lessons, hit, now: c.now, begin: true, keep }); }
  catch (e) { if (e && e.code === "already_held") held = e.message; else throw e; }
  return { shift, held, undated: planUndated(rows, hits, byRow), trash: planTrash(rows, hits, byRow) };
}
export const askHow = (view) => new HttpError(409, "ask_how", ASK_HOW, view);
