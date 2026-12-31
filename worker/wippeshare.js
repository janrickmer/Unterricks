// wippeshare.js – freigegebene Argumentationswippen (Paket 4.H4 B/C, Wunsch 12, E57): Schüler:innen geben ihre Wippe mit einem Kürzel für die Lehrkraft frei.
// Gespeichert wird nie die Kennung des Geräts, nur ein Prüfwert aus Sitzung und Gerät. 14 Tage nach der Sitzung ist alles weg; mit der Sitzung bzw. wenn sie
// ausfällt, sofort (Trigger in db.js), mit ihrer Präsentation über stopLive (files.js). Nicht im Papierkorb, nicht in der Testkopie, nicht bei Claude.
import { HttpError, json, readJson, isId, requireSecret, hmac, randomId, hitLimit, fmtWait } from "./lib.js";
import { requireTeacher } from "./auth.js";
import { getLesson } from "./lessons.js";
import { requireAccess } from "./student.js";
import { requireStudent } from "./auth.js";
import { stub } from "./live.js";
import { shareSince, SHARE_VALID } from "./db.js";
import { unlockedData, questionKey, cleanShareCode, cleanShareItems, wippeKey, SHARE_MAX } from "../public/wippe.js";

export const SHARE_BODY_MAX = 200_000;
const RATE = { max: 30, windowMs: 10 * 60e3 };

const voterOf = (c, lessonId, studentId) => hmac(requireSecret(c.env), "wippe-freigabe|" + lessonId + "|" + studentId);
const rowOut = (r) => ({ id: r.id, q: r.q, n: Number(String(r.k).split(":")[1]) || 0, num: r.num, code: r.code, items: JSON.parse(r.items), at: r.at });
// removed: die Lehrkraft hat gelöscht – dann erfahren es auch die Geräte (sonst nur Lehrkraft und Beamer)
async function changed(c, lessonId, removed = false) { try { await stub(c.env, lessonId).fetch("https://live/shares" + (removed ? "?removed=1" : ""), { method: "POST" }); } catch {} }

/* die eigenen Freigaben eines Geräts (für die Sitzungsseite der Schüler:innen) */
export async function ownShares(c, lessonId, studentId) {
  const r = await c.db.prepare("SELECT id, q, k, num, code, items, at FROM wippe_shares WHERE lesson_id=?1 AND voter=?2 AND " + SHARE_VALID.replace("?", "?3"))
    .bind(lessonId, await voterOf(c, lessonId, studentId), shareSince(c.now)).all();
  return (r.results || []).map(rowOut).map(({ q, num, code, items }) => ({ q, num, code, items }));
}

export async function routeStudentShare(c, lessonId) {
  const { student, lesson } = await requireAccess(c, lessonId);
  const body = await readJson(c.request, SHARE_BODY_MAX);
  const code = cleanShareCode(body.code);
  if (!code) throw new HttpError(400, "share_code", "Dein Kürzel: ein bis sechs Buchstaben, Ziffern oder Punkte.");
  const items = cleanShareItems(body.items);
  if (!items) throw new HttpError(400, "share_items", "Diese Wippe lässt sich nicht freigeben.");
  const key = typeof body.q === "string" ? questionKey(body.q) : "";
  const w = key && unlockedData(lesson.wippes).filter((x) => questionKey(x.q) === key).at(-1);
  if (!w) throw new HttpError(409, "share_closed", "Diese Wippe ist in dieser Stunde nicht freigeschaltet.");
  const since = shareSince(c.now);
  if (lesson.lesson_date && lesson.lesson_date < since) throw new HttpError(409, "share_old", "Die Stunde ist länger als 14 Tage her.");
  if (await c.db.prepare("SELECT 1 AS x FROM lessons WHERE id=?1 AND cancelled=1").bind(lessonId).first()) throw new HttpError(409, "share_closed", "Diese Stunde fällt aus.");
  const voter = await voterOf(c, lessonId, student.id);
  await hitLimit(c.db, "wf:" + voter, RATE, c.now, (ms) => "Zu viele Freigaben. Bitte warte " + fmtWait(ms) + ".");
  // Nummer in derselben Anweisung: höchste vorhandene plus eins; eine geänderte Fassung behält sie, bekommt aber eine neue Kennung (am Beamer neu zu wählen)
  const r = await c.db.prepare(
    "INSERT INTO wippe_shares(id, lesson_id, qk, q, k, num, code, items, at, voter) " +
    "SELECT ?1, ?2, ?3, ?4, ?5, COALESCE((SELECT MAX(num) FROM wippe_shares WHERE lesson_id=?2 AND qk=?3), 0) + 1, ?6, ?7, ?8, ?9 " +
    "WHERE (SELECT COUNT(*) FROM wippe_shares WHERE lesson_id=?2 AND qk=?3 AND voter<>?9) < ?10 " +
    "ON CONFLICT(lesson_id, qk, voter) DO UPDATE SET id=excluded.id, q=excluded.q, k=excluded.k, code=excluded.code, items=excluded.items, at=excluded.at RETURNING num")
    .bind(randomId(8), lessonId, key, w.q, w.k, code, JSON.stringify(items), c.now, voter, SHARE_MAX).first();
  if (!r) throw new HttpError(409, "share_full", "Zu dieser Frage sind schon sehr viele Wippen freigegeben.");
  await changed(c, lessonId);
  return json({ ok: true, share: { q: w.q, num: r.num, code, items } });
}
export async function routeStudentUnshare(c, lessonId) {
  const { student } = await requireAccess(c, lessonId);
  const body = await readJson(c.request, 2000);
  const key = typeof body.q === "string" ? questionKey(body.q) : "";
  const voter = await voterOf(c, lessonId, student.id);
  await hitLimit(c.db, "wz:" + voter, RATE, c.now, (ms) => "Bitte warte " + fmtWait(ms) + ".");
  // nur melden, wenn wirklich etwas gelöscht wurde
  if (await c.db.prepare("DELETE FROM wippe_shares WHERE lesson_id=?1 AND qk=?2 AND voter=?3 RETURNING id").bind(lessonId, key, voter).first()) await changed(c, lessonId);
  return json({ ok: true });
}

/* „Meine Daten auf diesem Gerät“ (Paket 4.H7, E54): nur das eigene Gerät. Ein unbekanntes Gerät bekommt 401 – die Seite legt dafür keins an */
const ownLessons = async (c, s) => (await c.db.prepare("SELECT l.id, l.title, l.lesson_date FROM student_access a JOIN lessons l ON l.id = a.lesson_id WHERE a.device_id=?1 " +
  "ORDER BY COALESCE(l.lesson_date, '') DESC, a.joined_at DESC").bind(s.id).all()).results || [];
export async function routeStudentData(c) {
  const s = await requireStudent(c);
  const lessons = await ownLessons(c, s), shares = [];
  for (const l of lessons) for (const x of await ownShares(c, l.id, s.id)) shares.push({ title: l.title, q: x.q, code: x.code });
  return json({ ok: true, profile: { klass: s.klass, subject: s.subject }, lastSeen: s.last_seen, lessons: lessons.map((l) => ({ title: l.title, date: l.lesson_date || "" })), shares });
}
// Reihenfolge: erst die Freigaben (ihren Prüfwert findet nur, wer die Zugänge noch hat), dann die Zugänge, dann das Gerät
export async function routeStudentForget(c) {
  const s = await requireStudent(c);
  const access = (await c.db.prepare("SELECT lesson_id FROM student_access WHERE device_id=?1").bind(s.id).all()).results || [];
  for (const { lesson_id: id } of access) {
    const gone = await c.db.prepare("DELETE FROM wippe_shares WHERE lesson_id=?1 AND voter=?2 RETURNING id").bind(id, await voterOf(c, id, s.id)).first();
    if (gone) await changed(c, id, true);   // eine gerade gezeigte verschwindet vom Beamer
  }
  await c.db.batch([c.db.prepare("DELETE FROM student_access WHERE device_id=?1").bind(s.id), c.db.prepare("DELETE FROM student_devices WHERE id=?1").bind(s.id)]);
  return json({ ok: true });
}

export async function routeTeacherShares(c, lessonId) {
  await requireTeacher(c);
  await getLesson(c.db, lessonId);
  const r = await c.db.prepare("SELECT id, q, k, num, code, items, at FROM wippe_shares WHERE lesson_id=?1 AND " + SHARE_VALID.replace("?", "?2") + " ORDER BY qk, num")
    .bind(lessonId, shareSince(c.now)).all();
  return json({ ok: true, shares: (r.results || []).map(rowOut) });
}
export async function routeTeacherShareDelete(c, lessonId) {
  await requireTeacher(c);
  await getLesson(c.db, lessonId);
  const body = await readJson(c.request, 2000);
  if (!isId(body.id)) throw new HttpError(404, "not_found", "Diese Wippe gibt es nicht mehr.");
  await c.db.prepare("DELETE FROM wippe_shares WHERE id=?1 AND lesson_id=?2").bind(body.id, lessonId).run();
  await changed(c, lessonId, true);
  return json({ ok: true });
}
