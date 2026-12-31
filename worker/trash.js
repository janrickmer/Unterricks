// trash.js – Papierkorb (Nachtrag 74, Wunsch der Lehrkraft vom 09.12.2026): Claude darf über den Konnektor Inhalte löschen – Material einer Sitzung,
// Feibeitsblatt-Entwürfe und -Verknüpfungen, ganze Sitzungen und ganze Unterrichtseinheiten (samt ihrer Sitzungen nur ausdrücklich). Gelöschtes liegt
// TRASH_DAYS Tage im Papierkorb; die Lehrkraft stellt es in Unterricks mit einem Klick wieder her (Seite „Papierkorb“) oder löscht es endgültig.
// Ihre eigenen Löschungen in Unterricks bleiben wie bisher sofort endgültig (dort fragt jeweils ein Dialog nach) – mit einer Ausnahme (Umbau 3.H4 Teil B, docs/umbau/DATENMODELL.md 7):
// Fällt eine Sitzung aus und wählt sie „In den Papierkorb“, landet sie hier samt ihrer Stunde in der Einheit (trashForCancel; actor „lehrkraft“).
//
// Ablauf beim Löschen: alle Zeilen, die zum Gelöschten gehören, werden unverändert gelesen (Schnappschuss) und als JSON in R2 unter trash/<id>.json
// abgelegt – in D1 stünde ein großer Planungsverlauf über der Grenze einer Zeile. Danach in EINEM Batch (einer Transaktion): Eintrag in trash und Löschen
// der Zeilen wie beim Löschen durch die Lehrkraft. Die Dateien in R2 (Präfix l/<Sitzung>/) bleiben liegen, bis der Eintrag endgültig gelöscht wird –
// Wiederherstellen schreibt nur die Zeilen zurück (dieselben Kennungen, also gelten auch Verweise darauf wieder). Ihre Größe zählt weiter zum belegten
// Speicher (trash.bytes in FILES_USED_SQL). Der Live-Zustand einer Sitzung (Durable Object) bleibt ebenso bis zum endgültigen Löschen.
//
// Endgültig gelöscht wird nach TRASH_DAYS Tagen beim gelegentlichen Aufräumen (es gibt keinen Cron Trigger, siehe wrangler.jsonc), beim Öffnen des
// Papierkorbs und wenn Claude etwas löscht – in Runden mit wenigen R2-/Durable-Object-Aufrufen (Free-Plan). Einträge zu einer Sitzung, die es weder gibt
// noch im Papierkorb liegt (die Lehrkraft hat sie gelöscht), sind nicht mehr wiederherstellbar und gehen sofort.
import { HttpError, bad, json, randomId, isId } from "./lib.js";
import { ORPHAN_ACCESS_SQL } from "./db.js";
import { raumLeeren } from "./reset.js";
import { requireTeacher } from "./auth.js";
import { getLesson } from "./lessons.js";
import { getUnit, reviseData, setKeep, splitCompetences } from "./units.js";
import { gsCourseMap } from "./gs.js";
import { assignCourses } from "./classes.js";
import { fileKey, slideKey, deleteNotfallFiles } from "./files.js";
import { GS_SUBJECT, normalizeCode, isValidCode, formatCode, berlinToday, isCourseClass, laterLiveCounts } from "../public/shared.js";
import { CONTENTS_SOURCE } from "../public/phasetexts.js";
import { TRASH_DAYS } from "../public/trashlib.js";
import { keptUids } from "../public/planning.js";

export { TRASH_DAYS };
export const TRASH_MS = TRASH_DAYS * 86400e3;
export const TRASH_KINDS = ["material", "fb_draft", "fb_link", "lesson", "unit"];
export const trashSnapKey = (id) => "trash/" + id + ".json";
const CHUNK = 1_400_000;   // Zeichen JSON je Anweisung beim Wiederherstellen (D1: höchstens 2 MB je Wert)
const PURGE_CALLS = 20;    // R2-/Durable-Object-Aufrufe je Aufräumrunde (Free-Plan: höchstens 50 Unteranfragen je Aufruf)

const parse = (s, d) => { try { const v = JSON.parse(s); return v == null ? d : v; } catch { return d; } };
const fileBytes = (f) => (Number(f.size) || 0) + (Number(f.cut_size) || 0) + (Number(f.clean_size) || 0) + (Number(f.tafel_size) || 0);
const sumBytes = (files, slides) => files.reduce((n, f) => n + fileBytes(f), 0) + slides.reduce((n, s) => n + (Number(s.size) || 0), 0);
const idsJson = (ids) => JSON.stringify(ids);
const IN_IDS = "(SELECT value FROM json_each(?1))";

/* Tabellen einer Sitzung – Reihenfolge beim Wiederherstellen (die Sitzung selbst und ggf. die Einheit davor) */
const LESSON_CHILDREN = ["files", "slides", "chat", "student_access", "fb_sheets", "fb_drafts", "substitutes"];
const childSelect = (db, t, ids) => t === "slides"
  ? db.prepare("SELECT * FROM slides WHERE file_id IN (SELECT id FROM files WHERE lesson_id IN " + IN_IDS + ")").bind(idsJson(ids))
  : db.prepare("SELECT * FROM " + t + " WHERE lesson_id IN " + IN_IDS + (t === "chat" ? " ORDER BY id" : "")).bind(idsJson(ids));
const lessonDeletes = (db, ids) => [
  db.prepare("DELETE FROM slides WHERE file_id IN (SELECT id FROM files WHERE lesson_id IN " + IN_IDS + ")").bind(idsJson(ids)),
  ...["files", "chat", "student_access", "fb_sheets", "fb_drafts", "substitutes", "lessons"].map((t) =>
    db.prepare("DELETE FROM " + t + " WHERE " + (t === "lessons" ? "id" : "lesson_id") + " IN " + IN_IDS).bind(idsJson(ids))),
];

/* Ort des Gelöschten für die Anzeige (Papierkorb, list_trash) – nur Kennungen und Bezeichnungen, keine Inhalte */
function lessonPlace(l) {
  return { lessonId: l.id, lessonTitle: l.title || "", date: l.lesson_date || null, time: l.start_time || null, subject: l.subject, klass: l.klass,
    unitId: l.unit_id || null, cancelled: !!l.cancelled };
}

/* Schnappschuss nach R2 und die Anweisung für den Eintrag in trash. where = [Bedingung (SQL ab ?13), Bindungen], actor = wer gelöscht hat (claude | lehrkraft), extra = weitere Angaben im
   Schnappschuss (die Stunde der Einheit). → {id, until, stmt, drop: Schnappschuss wieder entfernen} */
async function trashEntry(c, { kind, title, lessonId = null, unitId = null, lessonIds = [], r2Keys = [], bytes = 0, place = {}, info = {}, rows, actor = "claude", extra = {}, where = null }) {
  const id = randomId(8), snap = JSON.stringify({ v: 1, kind, at: c.now, rows, ...extra });
  await c.env.FILES.put(trashSnapKey(id), snap, { httpMetadata: { contentType: "application/json" } });
  return { id, until: c.now + TRASH_MS, drop: async () => { try { await c.env.FILES.delete(trashSnapKey(id)); } catch {} },
    stmt: c.db.prepare("INSERT INTO trash(id, kind, title, lesson_id, unit_id, lesson_ids, r2_keys, bytes, place, info, actor, deleted_at) " +
      "SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12" + (where ? " WHERE EXISTS (" + where[0] + ")" : ""))
      .bind(id, kind, String(title || "").slice(0, 300), lessonId, unitId, idsJson(lessonIds), idsJson(r2Keys), bytes + snap.length, JSON.stringify(place), JSON.stringify(info), actor, c.now, ...(where ? where.slice(1) : [])) };
}
/* Schnappschuss, dann Eintrag + Löschen in einem Batch. exists = Anweisung (SQL, Bindungen), die prüft, dass das Gelöschte noch da ist –
   sonst (gleichzeitig gelöscht) entsteht kein Eintrag und der Schnappschuss wird wieder entfernt. */
async function putInTrash(c, { exists, deletes, ...what }) {
  const e = await trashEntry(c, { ...what, where: exists });
  let res;
  try { res = await c.db.batch([e.stmt, ...deletes]); }
  catch (x) { await e.drop(); throw x; }
  const changes = Number(((res[0] || {}).meta || {}).changes);
  if (changes === 0) { await e.drop(); throw new HttpError(404, "not_found", "Das ist schon gelöscht."); }
  return { id: e.id, kind: what.kind, title: what.title, until: e.until };
}

/* ---------- Löschen über den Konnektor ---------- */

/* Material einer Sitzung: gestaltete Materialien, Bildkarten, Textmaterial, Druckvorlagen, Links, hochgeladene Dateien. Nicht: die Präsentation (mit ihr
   gingen Ergebnisse von Umfragen und Wortwolken verloren, die nicht im Papierkorb landen), ihre Anmerkungs-PDF, das Notfall-Feibeitsblatt (entsteht von
   selbst neu), „Inhalte dieser Sitzung“ (ebenso) und die archivierte ursprüngliche Planung einer Selbstlern-Phase (gehört zu deren Wiederherstellen). */
export function materialProblem(f) {
  if (f.area === "presentation") return "Die Präsentation einer Sitzung löscht nur die Lehrkraft selbst in Unterricks (mit ihr gingen die Ergebnisse von Umfragen und Wortwolken verloren).";
  if (f.notes_of) return "Die Anmerkungs-PDF gehört zur Präsentation und geht nur mit ihr.";
  if (f.source === "notfall") return "Das Notfall-Feibeitsblatt legt Unterricks selbst an – es verschwindet, wenn die Verknüpfung des Feibeitsblatts gelöst wird (delete_feibeitsblatt mit code).";
  if (f.source === CONTENTS_SOURCE) return "„Inhalte dieser Sitzung“ erstellt Unterricks selbst – es entstünde sofort neu.";
  if (f.area === "archive") return "Dieses Material gehört zur archivierten ursprünglichen Planung einer Selbstlern-Phase – es kommt mit „Wiederherstellen“ der Sitzung zurück und lässt sich nicht einzeln löschen.";
  return "";
}
export async function trashMaterial(c, lessonId, fileId) {
  const l = await getLesson(c.db, lessonId);
  if (!isId(fileId)) throw new HttpError(404, "not_found", "Dieses Material gibt es nicht.");
  const [fr, sr] = await c.db.batch([
    c.db.prepare("SELECT * FROM files WHERE id=?1 AND lesson_id=?2").bind(fileId, l.id),
    c.db.prepare("SELECT * FROM slides WHERE file_id=?1").bind(fileId),
  ]);
  const f = (fr.results || [])[0];
  if (!f) throw new HttpError(404, "not_found", "Dieses Material gehört nicht (mehr) zu dieser Sitzung.");
  const why = materialProblem(f);
  if (why) throw bad(why);
  const slides = sr.results || [];
  const r2Keys = [...(f.kind === "file" ? [fileKey(l.id, f.id)] : []), ...slides.map((s) => slideKey(l.id, f.id, s.n))];
  return putInTrash(c, { kind: "material", title: f.name, lessonId: l.id, unitId: l.unit_id || null, r2Keys, bytes: sumBytes([f], slides),
    place: lessonPlace(l), info: { area: f.area, fileKind: f.kind, cards: f.cards != null }, rows: { files: [f], slides },
    exists: ["SELECT 1 FROM files WHERE id=?13", f.id],
    deletes: [c.db.prepare("DELETE FROM slides WHERE file_id=?1").bind(f.id), c.db.prepare("DELETE FROM files WHERE id=?1").bind(f.id)] });
}

/* Feibeitsblatt-Entwurf (Vorschlag von Claude, noch nicht oder schon im Feibeitsblatt angelegt – das Blatt selbst bleibt dort) */
export async function trashDraft(c, lessonId, draftId) {
  const l = await getLesson(c.db, lessonId);
  const d = isId(draftId) ? await c.db.prepare("SELECT * FROM fb_drafts WHERE id=?1 AND lesson_id=?2").bind(draftId, l.id).first() : null;
  if (!d) throw new HttpError(404, "not_found", "Diesen Feibeitsblatt-Entwurf gibt es in dieser Sitzung nicht (mehr).");
  const title = (parse(d.data, {}) || {}).titel || (parse(d.data, {}) || {}).title || "Feibeitsblatt-Entwurf";
  return putInTrash(c, { kind: "fb_draft", title, lessonId: l.id, unitId: l.unit_id || null, place: lessonPlace(l), info: { status: d.status, code: d.sheet_code || null },
    rows: { fb_drafts: [d] }, exists: ["SELECT 1 FROM fb_drafts WHERE id=?13", d.id], deletes: [c.db.prepare("DELETE FROM fb_drafts WHERE id=?1").bind(d.id)] });
}

/* Verknüpfung eines Feibeitsblatts mit der Sitzung lösen – das Blatt und die Abgaben bleiben im Feibeitsblatt; sein Notfall-Feibeitsblatt wird wie beim
   Lösen durch die Lehrkraft gelöscht (es entsteht nach dem Wiederherstellen neu, sobald die Lehrkraft die Sitzung öffnet) */
export async function trashSheetLink(c, lessonId, codeRaw) {
  const l = await getLesson(c.db, lessonId), code = normalizeCode(codeRaw);
  if (!isValidCode(code)) throw bad("Das ist kein gültiger Feibeitsblatt-Code (6 Zeichen, z. B. AEH-4VY) – nimm ihn aus get_lesson.");
  const s = await c.db.prepare("SELECT * FROM fb_sheets WHERE lesson_id=?1 AND code=?2").bind(l.id, code).first();
  if (!s) throw new HttpError(404, "not_found", "Das Feibeitsblatt " + formatCode(code) + " ist nicht mit dieser Sitzung verknüpft.");
  if (s.kind === "escape") throw bad("Das Feibeitsblatt " + formatCode(code) + " ist das Finale des Escape-Rooms der Selbstlern-Phase – ohne es lässt sich der Raum nicht abschließen. Die Verknüpfung löst nur die Lehrkraft selbst.");
  const r = await putInTrash(c, { kind: "fb_link", title: s.title || formatCode(code), lessonId: l.id, unitId: l.unit_id || null, place: lessonPlace(l), info: { code },
    rows: { fb_sheets: [s] }, exists: ["SELECT 1 FROM fb_sheets WHERE lesson_id=?13 AND code=?14", l.id, code],
    deletes: [c.db.prepare("DELETE FROM fb_sheets WHERE lesson_id=?1 AND code=?2").bind(l.id, code)] });
  try { await deleteNotfallFiles(c, l.id, code); } catch {}
  return r;
}

/* Läuft in der Sitzung gerade die Live-Präsentation? (Durable Object; ein Fehler gilt als „nein“) day = nur, wenn sie an diesem Tag gestartet oder weitergeschaltet wurde (laterLiveCounts):
   „Schließen“ beendet sie nicht, eine Probe an einem früheren Tag liefe sonst bis heute */
export async function liveNow(c, lessonId, day = null) {
  try { const r = await c.env.LIVE.get(c.env.LIVE.idFromName(lessonId)).fetch("https://live/state?role=teacher"), s = r.ok ? await r.json() : null; return day ? laterLiveCounts(s, day) : !!(s && s.active); }
  catch { return false; }
}

/* Schnappschuss aller Zeilen einer Menge von Sitzungen */
async function lessonsSnapshot(c, ids) {
  const res = await c.db.batch([c.db.prepare("SELECT * FROM lessons WHERE id IN " + IN_IDS).bind(idsJson(ids)), ...LESSON_CHILDREN.map((t) => childSelect(c.db, t, ids))]);
  const rows = { lessons: res[0].results || [] };
  LESSON_CHILDREN.forEach((t, i) => { rows[t] = res[i + 1].results || []; });
  return rows;
}
const lessonInfo = (rows) => ({ materials: rows.files.filter((f) => !materialProblem(f)).length, presentation: rows.files.some((f) => f.area === "presentation" && !f.notes_of),
  chat: rows.chat.length, sheets: rows.fb_sheets.filter((s) => s.kind !== "escape").length, drafts: rows.fb_drafts.length });

/* Ganze Sitzung (Gymnasium oder Grundschule, auch ein Ausfall-Eintrag) – nicht, während ihre Präsentation live läuft */
export async function trashLesson(c, lessonId) {
  const l = await getLesson(c.db, lessonId);
  if (await liveNow(c, l.id)) throw new HttpError(409, "live", "In dieser Sitzung läuft gerade die Live-Präsentation – sie lässt sich erst löschen, wenn die Lehrkraft die Präsentation beendet hat.");
  const rows = await lessonsSnapshot(c, [l.id]);
  return putInTrash(c, { kind: "lesson", title: l.title || "Sitzung", lessonId: l.id, unitId: l.unit_id || null, lessonIds: [l.id], bytes: sumBytes(rows.files, rows.slides),
    place: lessonPlace(l), info: lessonInfo(rows), rows, exists: ["SELECT 1 FROM lessons WHERE id=?13", l.id], deletes: lessonDeletes(c.db, [l.id]) });
}

/* ---------- Ausfall: Sitzungen in den Papierkorb (Umbau 3.H4 Teil B, DATENMODELL 7) ----------
 * list = [{lessonId, unitId, uid, index (Platz in der Einheit), order: Kennungen aller Stunden davor und danach, row, kompetenz}], je Sitzung ein Eintrag der Lehrkraft. Der Schnappschuss
 * trägt dazu ihre Stunde (row) samt Platz und Kompetenz. noLink: Der Elternlink wandert im selben Batch zum Ausfall-Eintrag (gs.js) – im Schnappschuss steht er deshalb nicht, sonst scheiterte
 * das Wiederherstellen am eindeutigen Index oder belebte einen widerrufenen Link. Die Anweisungen gehören in EINEN Batch mit dem Speichern der Einheit: zuerst unitGuard und guard (bricht ihn ab, wenn an den
 * Sitzungen inzwischen etwas anders ist als im Schnappschuss), stmts vor der Einheit. Kommt der Batch nicht zustande, räumt drop die Schnappschüsse weg; holds sagt danach, ob es an ihnen lag */
// Umfragen, Sammlungen, freigeschaltete Wippen, „Inhalte dieser Sitzung“, Entwürfe, Feibeitsblätter, Selbstlern-Phase, Freischaltungen und Elternlink ändern l.updated_at nicht
const PRINT = "l.id||'|'||l.updated_at||'|'||COALESCE(l.polls,'')||'|'||COALESCE(l.collects,'')||'|'||COALESCE(l.wippes,'')||'|'||COALESCE(l.contents,'')||'|'||" +
  "(SELECT COUNT(*)||'|'||COALESCE(MAX(d.updated_at),0) FROM fb_drafts d WHERE d.lesson_id=l.id)||'|'||(SELECT COUNT(*)||'|'||COALESCE(MAX(s.created_at),0) FROM fb_sheets s WHERE s.lesson_id=l.id)||'|'||" +
  "(SELECT COUNT(*) FROM student_access a WHERE a.lesson_id=l.id)||'|'||COALESCE((SELECT b.status||'|'||b.updated_at FROM substitutes b WHERE b.lesson_id=l.id),'')||'|'||(SELECT COUNT(*)||'|'||COALESCE(MAX(f.updated_at),0) FROM files f WHERE f.lesson_id=l.id)||'|'||(SELECT COUNT(*)||'|'||COALESCE(MAX(m.id),0) FROM chat m WHERE m.lesson_id=l.id)";
const printsSql = (link) => "(SELECT json_group_array(p) FROM (SELECT " + PRINT + (link ? "||'|'||COALESCE(l.parent_hash,'')" : "") + " AS p FROM lessons l WHERE l.id IN " + IN_IDS + " AND l.cancelled=0 ORDER BY l.id))";
/* Bricht den Batch ab, wenn die Einheit nicht mehr die gelesene Version hat: Das Löschen hängt damit an ihr, nicht nur das Speichern der Einheit */
export const unitGuard = (db, id, version) => db.prepare("SELECT json(CASE WHEN EXISTS(SELECT 1 FROM units WHERE id=?1 AND version=?2) THEN '1' ELSE '-' END) AS ok").bind(id, version);
export async function trashForCancel(c, list, { noLink = false } = {}) {
  const PRINTS = printsSql(!noLink), ids = list.map((x) => x.lessonId), prints = ((await c.db.prepare("SELECT " + PRINTS + " AS p").bind(idsJson(ids)).first()) || {}).p, all = await lessonsSnapshot(c, ids), entries = [];
  const drop = () => Promise.all(entries.map((e) => e.drop())), guard = (alias) => c.db.prepare("SELECT " + (alias ? PRINTS + " IS ?2 AS ok" : "json(CASE WHEN " + PRINTS + " IS ?2 THEN '1' ELSE '-' END) AS ok")).bind(idsJson(ids), prints);
  if (all.lessons.length !== ids.length) throw new HttpError(409, "unit_conflict", "Eine dieser Sitzungen gibt es nicht mehr – bitte neu laden.");
  // am Gymnasium nicht, während eine Präsentation läuft – auch nicht die einer späteren Sitzung, die heute geöffnet wurde
  const today = berlinToday(c.now), live = await Promise.all(all.lessons.map((l) => (l.subject === GS_SUBJECT ? false : liveNow(c, l.id, today)))), on = all.lessons.find((l, i) => live[i]);
  if (on) throw new HttpError(409, "live", "In der Sitzung „" + (on.title || "ohne Titel") + "“ läuft gerade die Live-Präsentation. Bitte beenden Sie sie zuerst.");
  try {
    for (const x of list) {
      const l = all.lessons.find((y) => y.id === x.lessonId), files = all.files.filter((f) => f.lesson_id === l.id), fids = new Set(files.map((f) => f.id));
      const rows = { lessons: [noLink ? { ...l, parent_hash: null, parent_sealed: null } : l], files, slides: all.slides.filter((s) => fids.has(s.file_id)) };
      for (const t of LESSON_CHILDREN) if (!rows[t]) rows[t] = all[t].filter((y) => y.lesson_id === l.id);
      entries.push(await trashEntry(c, { kind: "lesson", title: l.title || "Sitzung", lessonId: l.id, unitId: x.unitId, lessonIds: [l.id], bytes: sumBytes(files, rows.slides), place: lessonPlace(l), info: { ...lessonInfo(rows), ausfall: true },
        rows, actor: "lehrkraft", extra: { stunde: { unitId: x.unitId, index: x.index, order: x.order, row: x.row, kompetenz: x.kompetenz || null, ...(x.item ? { item: x.item } : {}) } } }));
    }
  } catch (e) { await drop(); throw e; }
  return { guard: guard(false), stmts: [...entries.map((e) => e.stmt), ...lessonDeletes(c.db, ids)], drop, holds: async () => !!((await guard(true).first()) || {}).ok, entries: entries.map(({ id, until }, i) => ({ id, until, lessonId: ids[i] })) };
}

/* Ganze Unterrichtseinheit – mit Sitzungen (außer Ausfall-Einträgen der Grundschule, die immer mitgehen wie beim Löschen durch die Lehrkraft) nur mit
   withLessons; nicht, während eine ihrer heutigen Sitzungen live läuft */
export async function trashUnit(c, unitId, { withLessons = false } = {}) {
  const u = await getUnit(c.db, unitId);
  const ls = (await c.db.prepare("SELECT id, title, lesson_date, cancelled FROM lessons WHERE unit_id=?1 ORDER BY lesson_date, start_time").bind(u.id).all()).results || [];
  const real = ls.filter((l) => !l.cancelled);
  if (real.length && !withLessons)
    throw new HttpError(409, "has_lessons", "Zu dieser Einheit gibt es " + (real.length === 1 ? "eine Sitzung" : real.length + " Sitzungen") + ". Sie gehen nur mit, wenn die Lehrkraft das ausdrücklich möchte – dann mit mit_sitzungen: true (alles landet zusammen im Papierkorb).");
  const today = berlinToday(c.now);
  for (const l of real.filter((x) => x.lesson_date === today).slice(0, 6))
    if (await liveNow(c, l.id)) throw new HttpError(409, "live", "In der Sitzung „" + l.title + "“ läuft gerade die Live-Präsentation – die Einheit lässt sich erst löschen, wenn die Lehrkraft sie beendet hat.");
  const ids = ls.map((l) => l.id);
  const lrows = ids.length ? await lessonsSnapshot(c, ids) : Object.fromEntries([["lessons", []], ...LESSON_CHILDREN.map((t) => [t, []])]);
  const unitRow = await c.db.prepare("SELECT * FROM units WHERE id=?1").bind(u.id).first();
  const rows = { units: [unitRow], ...lrows };
  const place = { unitId: u.id, unitTitle: u.title || "", subject: u.subject, klass: u.klass, lessons: real.slice(0, 40).map((l) => ({ title: l.title || "", date: l.lesson_date || null })) };
  return putInTrash(c, { kind: "unit", title: u.title || "Unterrichtseinheit", unitId: u.id, lessonIds: ids, bytes: sumBytes(lrows.files, lrows.slides), place,
    info: { lessons: real.length, cancelled: ls.length - real.length }, rows, exists: ["SELECT 1 FROM units WHERE id=?13", u.id],
    deletes: [...(ids.length ? lessonDeletes(c.db, ids) : []), c.db.prepare("DELETE FROM units WHERE id=?1").bind(u.id)] });
}

/* ---------- Wiederherstellen ---------- */

/* Zeilen einer Tabelle zurückschreiben: je Anweisung höchstens CHUNK Zeichen JSON, Spalten aus den gesicherten Zeilen (das Schema wächst nur, siehe db.js).
   orIgnore für Zeilen, die nebenbei schon wieder da sein können (Freischaltungen der Schüler:innen) */
function insertStmts(db, table, rows, orIgnore = false) {
  if (!rows || !rows.length) return [];
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))].filter((k) => /^[a-z_][a-z0-9_]*$/.test(k));
  const sql = "INSERT " + (orIgnore ? "OR IGNORE " : "") + "INTO " + table + " (" + cols.join(", ") + ") SELECT " +
    cols.map((k) => "json_extract(value, '$.\"" + k + "\"')").join(", ") + " FROM json_each(?1)";
  const out = [];
  let part = [], size = 2;
  for (const r of rows) {
    const s = JSON.stringify(r).length + 1;
    if (part.length && size + s > CHUNK) { out.push(db.prepare(sql).bind(JSON.stringify(part))); part = []; size = 2; }
    part.push(r); size += s;
  }
  if (part.length) out.push(db.prepare(sql).bind(JSON.stringify(part)));
  return out;
}
async function trashHolding(db, lessonId) {
  return db.prepare("SELECT t.id, t.kind, t.title FROM trash t, json_each(t.lesson_ids) j WHERE t.kind IN ('lesson','unit') AND j.value=?1 LIMIT 1").bind(lessonId).first();
}
/* Sitzung, zu der ein Material/Entwurf/eine Verknüpfung zurückkommt: muss es geben */
async function needLesson(c, lessonId) {
  const l = await c.db.prepare("SELECT id, title FROM lessons WHERE id=?1").bind(lessonId).first();
  if (l) return l;
  const held = await trashHolding(c.db, lessonId);
  if (held) throw new HttpError(409, "parent_in_trash", (held.kind === "unit" ? "Die Sitzung gehört zur Einheit „" + held.title + "“, die ebenfalls im Papierkorb liegt – bitte zuerst die Einheit wiederherstellen."
    : "Die Sitzung „" + held.title + "“ liegt ebenfalls im Papierkorb – bitte zuerst die Sitzung wiederherstellen."));
  throw new HttpError(410, "gone", "Die Sitzung dazu gibt es nicht mehr – der Eintrag lässt sich nicht wiederherstellen.");
}
/* Sitzung(en) wieder in ihre Einheit: die Zeile muss es noch geben und frei sein; Klasse und Eintrag (klass, course_id) kommen von der Einheit, Datum, Beginn und Dauer von der Zeile
   (sie ist maßgeblich, auch „ohne Termin“; docs/umbau/DATENMODELL.md 3.4, 5.1, 13). Fehlt
   die Einheit ganz, kommt eine Sitzung des Gymnasiums ohne Einheit zurück (wie ältere Sitzungen einer Klasse); in der Grundschule gehört jede Sitzung zu einer Einheit.
   stunde = ihre Stunde aus dem Schnappschuss (Ausfall, trashForCancel): Sie kommt ohne Termin an ihren alten Platz zurück und bleibt ohne, bis die Lehrkraft etwas anderes will (keep,
   DATENMODELL 7) → Anweisungen dafür, die erste bricht den Batch ab, wenn die Einheit inzwischen geändert ist */
async function fitLessonIntoUnit(c, les, notes, stunde = null, source = "lehrkraft") {
  if (les.subject === GS_SUBJECT && !(await c.db.prepare("SELECT 1 AS x FROM gs_courses WHERE id=?1").bind(les.klass).first()))
    throw new HttpError(410, "gone", "Den Grundschulkurs dieser Sitzung gibt es nicht mehr – sie lässt sich nicht wiederherstellen.");
  if (!les.unit_id) return [];
  const u = await c.db.prepare("SELECT id, subject, title, rows, plan, competences, revise, version, klass, course_id FROM units WHERE id=?1").bind(les.unit_id).first();
  if (!u) {
    const held = await c.db.prepare("SELECT id, title FROM trash WHERE kind='unit' AND unit_id=?1 LIMIT 1").bind(les.unit_id).first();
    if (held) throw new HttpError(409, "parent_in_trash", "Die Sitzung gehört zur Einheit „" + held.title + "“, die ebenfalls im Papierkorb liegt – bitte zuerst die Einheit wiederherstellen.");
    if (les.subject === GS_SUBJECT) throw new HttpError(410, "gone", "Die Einheit dieser Sitzung gibt es nicht mehr – in der Grundschule gehört jede Sitzung zu einer Einheit.");
    les.unit_id = null; les.unit_row = null;
    notes.push("Die Einheit dieser Sitzung gibt es nicht mehr – die Sitzung steht jetzt ohne Einheit in ihrer Klasse.");
    if (stunde) { les.lesson_date = null; les.start_time = null; }   // ihr Termin ist ausgefallen
    return [];
  }
  les.klass = u.klass;
  les.course_id = les.subject === GS_SUBJECT ? u.klass : u.course_id ?? null;
  if (!les.unit_row) return [];
  const rows = parse(u.rows, []), back = stunde && stunde.row && stunde.row.uid === les.unit_row && !rows.some((r) => r && r.uid === les.unit_row) ? rowBack(u, rows, stunde, les.id) : null, i = rows.findIndex((r) => r && r.uid === les.unit_row);
  if (i < 0) throw new HttpError(409, "row_gone", "Die Stunde dieser Sitzung steht nicht mehr in der Einheit „" + u.title + "“ – die Sitzung lässt sich nicht wiederherstellen.");
  const other = await c.db.prepare("SELECT title FROM lessons WHERE unit_id=?1 AND unit_row=?2").bind(u.id, les.unit_row).first();
  if (other) throw new HttpError(409, "row_taken", "Zur Stunde " + (i + 1) + " der Einheit „" + u.title + "“ gibt es inzwischen die Sitzung „" + other.title + "“. Soll die alte zurück, löschen Sie zuerst die neue.");
  const r = rows[i];
  if ((r.date || null) !== (les.lesson_date || null)) {
    const dmy = (day) => day.split("-").reverse().join(".");
    notes.push(r.date ? "Datum wie in der Einheit: " + dmy(r.date) + "." : "Die Stunde steht in der Einheit ohne Termin – die Sitzung hat deshalb kein Datum (vorher " + dmy(les.lesson_date) + ").");
    les.lesson_date = r.date || null;
  }
  if (!les.lesson_date) les.start_time = null;
  else if (r.time) les.start_time = r.time;
  if (r.minutes) les.duration_min = r.minutes;
  return !back ? [] : [unitGuard(c.db, u.id, u.version),
    c.db.prepare("UPDATE units SET rows=?3, competences=?4, revise=?5, version=version+1, updated_at=?6, source=?7 WHERE id=?1 AND version=?2").bind(u.id, u.version, JSON.stringify(rows), back.competences, back.revise, c.now, source)];
}
/* Die Stunde wieder in rows einsetzen (ohne Termin): hinter die nächste noch vorhandene Stunde, die damals davor stand, höchstens ans Ende → {competences, revise} (Spalten der Einheit) */
function rowBack(u, rows, { row, index, order, kompetenz, item }, lessonId) {
  const at = new Map(rows.map((r, i) => [r && r.uid, i])), list = Array.isArray(order) ? order : [], k = list.indexOf(row.uid);
  const before = k > 0 ? list.slice(0, k).reverse().find((uid) => at.has(uid)) : null, after = k >= 0 && !before ? list.slice(k + 1).find((uid) => at.has(uid)) : null;
  const steps = (parse(u.plan, {}).schritte || []).length;   // den Lernschritt von damals kann es inzwischen nicht mehr geben
  rows.splice(before ? at.get(before) + 1 : after ? at.get(after) : Math.min(Math.max(0, Number(index) || 0), rows.length), 0, { ...row, date: null, time: null, schritt: Number.isInteger(row.schritt) && row.schritt < steps ? row.schritt : null });
  const { competences } = splitCompetences(u, rows.map((r) => (r.uid === row.uid && kompetenz ? { ...r, kompetenz } : r))), was = reviseData(u.revise);
  // Hinweis und Prompt sollen nicht weiter „im Papierkorb“ sagen: Ihr Ausfall zählt jetzt als „ohne Termin behalten“; ein neuer Stundenplan nennt eine Stunde weniger
  const rev = was && { ...was, items: was.items.map((x) => { if (x.how === "trash" && x.lessonId === lessonId) return { ...x, how: "undated" };
    if (!item || x.id !== item || !x.trashed) return x; const { trashed, ...y } = x; return trashed > 1 ? { ...y, trashed: trashed - 1 } : y; }) };
  return { competences, revise: JSON.stringify({ ...setKeep(rev, [...keptUids(rev), row.uid]), undo: null, undated: rows.filter((r) => !r.date).map((r) => r.uid) }) };
}

/* source = wer wiederherstellt: „lehrkraft“ (Papierkorb-Seite) oder „claude“ (restore_from_trash) */
export async function restoreTrash(c, id, source = "lehrkraft") {
  const t = isId(id) ? await c.db.prepare("SELECT * FROM trash WHERE id=?1").bind(id).first() : null;
  if (!t) throw new HttpError(404, "not_found", "Dieser Eintrag ist nicht (mehr) im Papierkorb.");
  const obj = await c.env.FILES.get(trashSnapKey(t.id));
  const snap = obj ? parse(await obj.text(), null) : null;
  if (!snap || !snap.rows) throw new HttpError(410, "gone", "Die gesicherten Daten dieses Eintrags fehlen – er lässt sich nicht wiederherstellen.");
  const rows = snap.rows, notes = [];
  const stmts = [c.db.prepare("DELETE FROM trash WHERE id=?1").bind(t.id)];
  let target = null;
  if (t.kind === "material" || t.kind === "fb_draft" || t.kind === "fb_link") {
    const l = await needLesson(c, t.lesson_id);
    target = { lessonId: l.id };
    if (t.kind === "fb_link") {
      const s = rows.fb_sheets[0];
      if (await c.db.prepare("SELECT 1 AS x FROM fb_sheets WHERE lesson_id=?1 AND code=?2").bind(s.lesson_id, s.code).first()) {
        notes.push("Das Feibeitsblatt war inzwischen schon wieder mit der Sitzung verknüpft.");
      } else stmts.push(...insertStmts(c.db, "fb_sheets", rows.fb_sheets));
    } else if (t.kind === "material") stmts.push(...insertStmts(c.db, "files", rows.files), ...insertStmts(c.db, "slides", rows.slides, true));
    else stmts.push(...insertStmts(c.db, "fb_drafts", rows.fb_drafts));
  } else if (t.kind === "lesson") {
    const les = { ...rows.lessons[0] };
    const back = await fitLessonIntoUnit(c, les, notes, snap.stunde || null, source);
    target = { lessonId: les.id };
    // Klasse und Eintrag noch einmal in derselben Transaktion: Die Einheit kann inzwischen in das andere Halbjahr gewechselt sein
    stmts.push(...back, ...insertStmts(c.db, "lessons", [les]), c.db.prepare("UPDATE lessons SET klass=u.klass, course_id=u.course_id FROM units u WHERE lessons.id=?1 AND u.id=lessons.unit_id").bind(les.id), ...restoreChildren(c.db, rows));
  } else if (t.kind === "unit") {
    const u = rows.units[0];
    if (u.subject === GS_SUBJECT && !(await c.db.prepare("SELECT 1 AS x FROM gs_courses WHERE id=?1").bind(u.klass).first()))
      throw new HttpError(410, "gone", "Den Grundschulkurs dieser Einheit gibt es nicht mehr – sie lässt sich nicht wiederherstellen.");
    target = { unitId: u.id, subject: u.subject, klass: u.klass };
    stmts.push(...insertStmts(c.db, "units", rows.units), ...insertStmts(c.db, "lessons", rows.lessons), ...restoreChildren(c.db, rows));
  } else throw bad("Unbekannte Art im Papierkorb.");
  if (stmts.length > 45) throw new HttpError(413, "too_large", "Dieser Eintrag ist zu groß, um ihn auf einmal wiederherzustellen.");
  const table = { lesson: "lessons", unit: "units" }[t.kind], had = table ? new Set(((await c.db.prepare("SELECT id FROM courses").all()).results || []).map((x) => x.id)) : null;
  try { await c.db.batch(stmts); }
  catch (e) {
    if (/malformed JSON/i.test(String(e && e.message))) throw new HttpError(409, "unit_conflict", "Die Einheit wurde gerade an anderer Stelle geändert. Bitte noch einmal „Wiederherstellen“ wählen.");
    if (/UNIQUE|constraint/i.test(String(e && e.message))) throw new HttpError(409, "conflict", "Das lässt sich gerade nicht wiederherstellen – es ist schon (wieder) da. Bitte die Seite neu laden.");
    throw e;
  }
  // die Klasse von damals kann inzwischen fehlen (gelöscht oder in einen Kurs gezogen): neu zuordnen – entsteht sie dabei neu, fehlt ihr, was die Einheit nicht weiß
  if (table && (await assignCourses(c.db, c.now))) {
    const x = await c.db.prepare("SELECT course_id, klass FROM " + table + " WHERE id=?1").bind(target.unitId || target.lessonId).first();
    // ein gemischter Kurs kommt ohne seine Klassen zurück: Bis sie wieder eingetragen sind, kommt niemand mit dem Sitzungscode hinein (lessonMembers)
    if (x && x.course_id && !had.has(x.course_id)) notes.push(isCourseClass(x.klass) ? "Den Kurs dazu gab es nicht mehr, er ist neu angelegt – bitte dort Klassen, Stundenplan und Schülerzahl prüfen."
      : "Die Klasse dazu gab es nicht mehr, sie ist neu angelegt – bitte dort Stundenplan und Schülerzahl prüfen.");
  }
  try { await c.env.FILES.delete(trashSnapKey(t.id)); } catch {}
  return { entry: trashOut(t, c.now), target, notes };
}
const restoreChildren = (db, rows) => [...insertStmts(db, "files", rows.files), ...insertStmts(db, "slides", rows.slides, true), ...insertStmts(db, "chat", rows.chat, true),
  ...insertStmts(db, "student_access", rows.student_access, true), ...insertStmts(db, "fb_sheets", rows.fb_sheets, true), ...insertStmts(db, "fb_drafts", rows.fb_drafts),
  ...insertStmts(db, "substitutes", rows.substitutes),
  db.prepare(ORPHAN_ACCESS_SQL)];   // Zugänge inzwischen gelöschter Geräte kommen nicht zurück (Paket 4.H7)

/* ---------- Endgültig löschen ---------- */

/* Dateien und Live-Zustand eines Eintrags löschen (höchstens budget Aufrufe). → {calls, done} – nicht fertig: Rest beim nächsten Mal (erneutes Auflisten
   ist unschädlich) */
async function dropObjects(c, t, budget) {
  let calls = 0;
  if (t.kind === "lesson" || t.kind === "unit") {
    for (const lid of parse(t.lesson_ids, []).filter(isId)) {
      // die Sitzung ist wieder da (nur denkbar, wenn sie gleichzeitig neu angelegt wurde – Kennungen sind zufällig): ihre Dateien nicht anfassen
      if (await c.db.prepare("SELECT 1 AS x FROM lessons WHERE id=?1").bind(lid).first()) continue;
      let cursor;
      for (;;) {
        if (calls + 3 > budget) return { calls, done: false };
        const list = await c.env.FILES.list({ prefix: "l/" + lid + "/", cursor, limit: 1000 }); calls++;
        if (list.objects.length) { await c.env.FILES.delete(list.objects.map((o) => o.key)); calls++; }
        if (list.truncated) { cursor = list.cursor; continue; }
        break;
      }
      await raumLeeren(c, lid);
      calls++;
    }
  } else if (t.kind === "material") {
    const keys = parse(t.r2_keys, []).filter((k) => typeof k === "string" && k.startsWith("l/" + t.lesson_id + "/"));
    for (let i = 0; i < keys.length; i += 1000) { if (calls + 2 > budget) return { calls, done: false }; await c.env.FILES.delete(keys.slice(i, i + 1000)); calls++; }
  }
  if (calls + 1 > budget) return { calls, done: false };
  await c.env.FILES.delete(trashSnapKey(t.id)); calls++;
  return { calls, done: true };
}
/* Einträge endgültig löschen: abgelaufene, nicht mehr wiederherstellbare (Sitzung gibt es weder noch im Papierkorb) und – mit ids bzw. all – genau diese
   bzw. alle. → Zahl der Einträge, die noch auf das Löschen ihrer Dateien warten (0 = fertig) */
export async function purgeTrash(c, { ids = null, all = false, budget = PURGE_CALLS } = {}) {
  const orphan = "(kind IN ('material','fb_draft','fb_link') AND lesson_id NOT IN (SELECT id FROM lessons) AND NOT EXISTS (SELECT 1 FROM trash t2, json_each(t2.lesson_ids) j " +
    "WHERE t2.kind IN ('lesson','unit') AND j.value=trash.lesson_id))";
  // je Fall genau die Bindungen, die die Anweisung braucht (D1 lehnt überzählige ab)
  const [sel, binds] = all ? ["1", []] : ids ? ["id IN (SELECT value FROM json_each(?1))", [JSON.stringify(ids)]] : ["deleted_at < ?1 OR " + orphan, [c.now - TRASH_MS]];
  const res = await c.db.prepare("SELECT * FROM trash WHERE " + sel + " ORDER BY deleted_at LIMIT 25").bind(...binds).all();
  const list = res.results || [];
  let calls = 0, left = 0;
  const gone = [];
  for (const t of list) {
    const r = calls < budget ? await dropObjects(c, t, budget - calls) : { calls: 0, done: false };
    calls += r.calls;
    if (r.done) gone.push(t.id); else left++;
  }
  if (gone.length) await c.db.prepare("DELETE FROM trash WHERE id IN (SELECT value FROM json_each(?1))").bind(JSON.stringify(gone)).run();
  return left;
}
/* Die Lehrkraft hat eine Sitzung selbst gelöscht (ihre Dateien in R2 sind schon weg): Einträge zu ihr sind nicht mehr wiederherstellbar */
export async function forgetLessonTrash(c, lessonId) {
  const r = await c.db.prepare("DELETE FROM trash WHERE kind IN ('material','fb_draft','fb_link') AND lesson_id=?1 RETURNING id").bind(lessonId).all();
  const keys = (r.results || []).map((x) => trashSnapKey(x.id));
  if (keys.length) await c.env.FILES.delete(keys);
}

/* ---------- Ausgabe ---------- */
export function trashOut(t, now = Date.now()) {
  return { id: t.id, kind: t.kind, title: t.title, lessonId: t.lesson_id || null, unitId: t.unit_id || null, place: parse(t.place, {}), info: parse(t.info, {}),
    bytes: Number(t.bytes) || 0, by: t.actor || "claude", deletedAt: t.deleted_at, until: t.deleted_at + TRASH_MS, expired: t.deleted_at + TRASH_MS <= now };
}
export async function trashList(db, now = Date.now(), { lessonId = null } = {}) {
  const r = lessonId
    ? await db.prepare("SELECT * FROM trash WHERE lesson_id=?1 AND kind IN ('material','fb_draft','fb_link') ORDER BY deleted_at DESC LIMIT 50").bind(lessonId).all()
    : await db.prepare("SELECT * FROM trash ORDER BY deleted_at DESC LIMIT 300").all();
  return (r.results || []).map((t) => trashOut(t, now));
}

/* ---------- Routen der Lehrkraft ---------- */
export async function routeTrashList(c) {
  await requireTeacher(c);
  try { await purgeTrash(c); } catch {}   // Abgelaufenes geht beim Öffnen des Papierkorbs
  const items = await trashList(c.db, c.now);
  // Grundschule: Kurzbezeichnung der Kurse (die Einträge kennen nur die Kennung)
  const courses = {};
  if (items.some((t) => t.place && t.place.subject === GS_SUBJECT)) for (const [k, v] of await gsCourseMap(c.db)) courses[k] = v.short;
  return json({ ok: true, days: TRASH_DAYS, items, courses }, 200, { "Cache-Control": "no-store" });
}
export async function routeTrashRestore(c, id) {
  await requireTeacher(c);
  const r = await restoreTrash(c, id);
  return json({ ok: true, ...r });
}
export async function routeTrashDelete(c, id) {
  await requireTeacher(c);
  const t = isId(id) ? await c.db.prepare("SELECT id FROM trash WHERE id=?1").bind(id).first() : null;
  if (!t) throw new HttpError(404, "not_found", "Dieser Eintrag ist nicht (mehr) im Papierkorb.");
  const left = await purgeTrash(c, { ids: [t.id] });
  return json({ ok: true, pending: left });
}
/* Papierkorb leeren: alles endgültig löschen – in Runden; der Browser ruft erneut auf, solange pending > 0 */
export async function routeTrashEmpty(c) {
  await requireTeacher(c);
  const left = await purgeTrash(c, { all: true, budget: 30 });
  return json({ ok: true, pending: left });
}
