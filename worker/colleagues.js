// colleagues.js – Freigabe-Links für Kolleg:innen (Nachtrag 51, Wunsch der Lehrkraft vom 29.11.2026): neben den ZIP-Knöpfen jeder Sitzung und jeder
// Unterrichtseinheit erstellt die Lehrkraft einen Link für genau eine Kollegin bzw. einen Kollegen (Name beim Anlegen). Wer ihn hat, sieht die Planung nur
// lesend und lädt die Dateien für die Lehrkraft herunter – immer den aktuellen Stand: spätere Änderungen und (beim Link einer Einheit) später geplante
// Sitzungen erscheinen von selbst. Nie zu sehen: Ideen, Planungsverlauf (Chat), Sitzungs- und Feibeitsblatt-Codes, Abgaben, Freischaltungen der
// Schüler:innen, Elternlinks. Jeder Link lässt sich einzeln deaktivieren (die Zeile wird gelöscht – der Link führt dann ins Leere).
// Wie der Elternlink (parents.js): gespeichert wird der SHA-256-Wert des Tokens (zum Nachschlagen) und eine mit SETTINGS_SECRET verschlüsselte Kopie
// (damit die Lehrkraft denselben Link noch einmal kopieren kann); das Token steht nur im Hash der Adresse und in POST-Rümpfen, nie in einem Pfad.
// Ungültige Links zählen je IP (Sperre wie bei den Eltern).
import { HttpError, bad, json, readJson, randomToken, randomId, sha256Hex, sealSecret, openSecret, requireSecret, isId, cleanLine, LOCKS, lockedFor, registerFail, hmac } from "./lib.js";
import { requireTeacher } from "./auth.js";
import { getLesson } from "./lessons.js";
import { getUnit } from "./units.js";
import { loadCompetences } from "./competences.js";
import { gsCourseStmt, gsCourseOut } from "./gs.js";
import { downloadUrl } from "./files.js";
import { GS_SUBJECT, PUBLIC_URL, hideCodes, removeStops, subjectName, classShort } from "../public/shared.js";
import { teacherPlanOf } from "../public/teacherplan.js";
import { rowNumber } from "../public/planning.js";
import { hasKnowledge } from "../public/knowledge.js";
import { upperListApplies } from "../public/competences.js";

export const TOKEN_RE = /^[A-Za-z0-9_-]{32}$/;
export const colleagueHash = (token) => sha256Hex("kollegium|v1|" + token);
export const colleagueUrl = (token) => PUBLIC_URL + "/#/kollegium/" + token;
export const COLLEAGUE_HEADERS = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" };
export const COLLEAGUE_LIMITS = { name: 80, perTarget: 30, lessons: 80, files: 60 };
const INVALID = "Dieser Link ist ungültig oder wurde deaktiviert. Bitte fragen Sie die Lehrkraft, die ihn Ihnen geschickt hat.";
const LOCKED = "Zu viele ungültige Links. Bitte warten Sie 10 Minuten.";
const GONE = "Was dieser Link zeigte, gibt es nicht mehr.";
const out = (data) => json({ ok: true, ...data }, 200, COLLEAGUE_HEADERS);
const scopeOk = (s) => s === "lesson" || s === "unit";

/* ---------- Lehrkraft: Liste, Anlegen, Deaktivieren ---------- */
async function targetOf(c, scope, id) {
  if (!scopeOk(scope)) throw bad("Unbekannte Art der Freigabe.");
  return scope === "lesson" ? getLesson(c.db, id) : getUnit(c.db, id);
}
async function linkOut(c, r) {
  let url = null;
  try { const t = await openSecret(requireSecret(c.env), r.sealed); if (TOKEN_RE.test(t) && (await colleagueHash(t)) === r.token_hash) url = colleagueUrl(t); } catch {}
  return { id: r.id, name: r.name, createdAt: r.created_at, lastUsed: r.last_used ?? null, url };
}
export async function routeColleagueLinks(c) {
  await requireTeacher(c);
  const u = new URL(c.request.url), scope = u.searchParams.get("scope"), id = u.searchParams.get("id");
  await targetOf(c, scope, id);
  const r = await c.db.prepare("SELECT * FROM colleague_links WHERE scope=?1 AND target=?2 ORDER BY created_at").bind(scope, id).all();
  return json({ ok: true, links: await Promise.all((r.results || []).map((x) => linkOut(c, x))) });
}
export async function routeColleagueLinkCreate(c) {
  await requireTeacher(c);
  const body = await readJson(c.request, 2000);
  const scope = body.scope, id = body.id;
  await targetOf(c, scope, id);
  const name = cleanLine(typeof body.name === "string" ? body.name : "", COLLEAGUE_LIMITS.name + 1).trim();
  if (!name) throw bad("Bitte geben Sie den Namen der Kollegin bzw. des Kollegen an.");
  if (name.length > COLLEAGUE_LIMITS.name) throw bad("Der Name ist zu lang (höchstens " + COLLEAGUE_LIMITS.name + " Zeichen).");
  const secret = requireSecret(c.env), token = randomToken(24), lid = randomId(8);
  // bedingt: höchstens perTarget Links je Sitzung bzw. Einheit (zwei Klicks gleichzeitig ergeben nie mehr)
  const r = await c.db.prepare("INSERT INTO colleague_links(id, token_hash, sealed, scope, target, name, created_at) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7 " +
    "WHERE (SELECT COUNT(*) FROM colleague_links WHERE scope=?4 AND target=?5) < ?8")
    .bind(lid, await colleagueHash(token), await sealSecret(secret, token), scope, id, name, c.now, COLLEAGUE_LIMITS.perTarget).run();
  if (!r.meta || !r.meta.changes) throw new HttpError(409, "too_many_links", "Für " + (scope === "unit" ? "diese Unterrichtseinheit" : "diese Sitzung") + " gibt es schon " + COLLEAGUE_LIMITS.perTarget + " Links. Bitte deaktivieren Sie zuerst einen.");
  return json({ ok: true, link: { id: lid, name, createdAt: c.now, lastUsed: null, url: colleagueUrl(token) } });
}
export async function routeColleagueLinkDelete(c, lid) {
  await requireTeacher(c);
  if (!isId(lid)) throw new HttpError(404, "not_found", "Diesen Link gibt es nicht (mehr).");
  const r = await c.db.prepare("DELETE FROM colleague_links WHERE id=?1").bind(lid).run();
  if (!r.meta || !r.meta.changes) throw new HttpError(404, "not_found", "Diesen Link gibt es nicht (mehr).");
  return json({ ok: true });
}

/* ---------- Öffentlich: Link prüfen (Sperre je IP vor dem Nachschlagen, nur Fehlversuche zählen) ---------- */
async function resolve(c, body) {
  const key = "kl:ip:" + (await hmac(requireSecret(c.env), "klip|" + c.ip));
  const ms = await lockedFor(c.db, key, c.now);
  if (ms) throw new HttpError(429, "locked", LOCKED, { retryAfter: Math.ceil(ms / 1000) });
  const token = typeof body.token === "string" ? body.token : "";
  const link = TOKEN_RE.test(token) ? await c.db.prepare("SELECT * FROM colleague_links WHERE token_hash=?1").bind(await colleagueHash(token)).first() : null;
  if (!link) {
    const f = await registerFail(c.db, key, LOCKS.parentIp, c.now);
    if (f.locked) throw new HttpError(429, "locked", LOCKED, { retryAfter: Math.ceil(LOCKS.parentIp.lockMs / 1000) });
    throw new HttpError(404, "invalid_link", INVALID);
  }
  // zuletzt benutzt (für die Liste der Lehrkraft; höchstens einmal je Stunde geschrieben)
  if (!link.last_used || c.now - link.last_used > 3600e3) c.waitUntil(c.db.prepare("UPDATE colleague_links SET last_used=?2 WHERE id=?1").bind(link.id, c.now).run().catch(() => {}));
  return link;
}
const LESSON_COLS = "id, subject, klass, title, topic, lesson_date, start_time, duration_min, portal, homework, teacher_summary, teacher_knowledge, teacher_plan, unit_id, unit_row, cancelled, created_at";
// Dateien für die Lehrkraft: alles außer Archiv und Notiz-Anhängen; Dateien nur, wenn ihre PDF bzw. Datei fertig ist
const FILE_COLS = "id, lesson_id, name, area, kind, mime, size, pages, status, cards, html, html_at, pdf_at, created_at";
const FILES_SQL = "SELECT " + FILE_COLS + " FROM files WHERE lesson_id IN (SELECT value FROM json_each(?1)) AND area <> 'archive' AND notes_of IS NULL ORDER BY created_at LIMIT 2000";
const fileReady = (f) => f.kind !== "file" || (f.status === "ready" && (f.html == null || (!!f.pdf_at && (f.html_at || 0) <= f.pdf_at)));
export const colleagueFileOut = (f) => ({ id: f.id, name: f.name, area: f.area, kind: f.kind, size: f.size ?? null, pages: f.pages ?? null, cards: f.cards != null, ready: fileReady(f) });
// was die Kollegin bzw. der Kollege von einer Sitzung sieht – nie Ideen, Chat, Codes, Abgaben
export function colleagueLessonOut(l, files, sheets) {
  return { id: l.id, title: l.title || "", topic: l.topic || "", subject: l.subject, klass: l.subject === GS_SUBJECT ? null : l.klass, date: l.lesson_date || null,
    startTime: l.start_time || null, durationMin: l.duration_min ?? null, cancelled: !!l.cancelled,
    portal: hideCodes(removeStops(String(l.portal || ""))).replace(/^\n+|\n+$/g, ""), homework: hideCodes(String(l.homework || "")).trim(),
    summary: String(l.teacher_summary || "").trim(),
    // Fachwissen für die Lehrkraft (Nachtrag 68, Änderung 3; Gymnasium) – wie die Zusammenfassung: eine Lehrkraft liest die Planung mit; nur, wenn es eines gibt
    ...(hasKnowledge(l.klass) && String(l.teacher_knowledge || "").trim() ? { knowledge: String(l.teacher_knowledge).trim() } : {}),
    teacherPlan: teacherPlanOf(l.teacher_plan), sheets: sheets.map((s) => s.title || "Feibeitsblatt"),
    files: files.slice(0, COLLEAGUE_LIMITS.files).map(colleagueFileOut) };
}
const byDate = (a, b) => String(a.lesson_date || "9999").localeCompare(String(b.lesson_date || "9999")) || String(a.start_time || "").localeCompare(String(b.start_time || "")) || a.created_at - b.created_at;
async function lessonsOf(c, link) {
  if (link.scope === "lesson") {
    const l = await c.db.prepare("SELECT " + LESSON_COLS + " FROM lessons WHERE id=?1").bind(link.target).first();
    if (!l) throw new HttpError(404, "gone", GONE);
    return { unit: null, lessons: [l] };
  }
  const [ur, lr] = await c.db.batch([c.db.prepare("SELECT * FROM units WHERE id=?1").bind(link.target),
    c.db.prepare("SELECT " + LESSON_COLS + " FROM lessons WHERE unit_id=?1 AND cancelled=0 LIMIT ?2").bind(link.target, COLLEAGUE_LIMITS.lessons)]);
  const unit = (ur.results || [])[0];
  if (!unit) throw new HttpError(404, "gone", GONE);
  return { unit, lessons: (lr.results || []).sort(byDate) };
}
const parseJ = (s, d) => { try { const v = JSON.parse(s); return v == null ? d : v; } catch { return d; } };
// Leupold-Schema der Einheit, so weit es eine Kollegin bzw. ein Kollege zum Nachvollziehen braucht (Planungsgrundlage, Ziel, Ausgangslage, Lernschritte, Stunden)
export function colleagueUnitOut(u, upperList = false) {
  const p = parseJ(u.plan, {}), rows = parseJ(u.rows, []);
  // Kompetenz je Stunde (3.H3, Jahrgänge 5–13): steht neben den Zeilen (Spalte competences)
  const comps = u.subject === GS_SUBJECT ? {} : parseJ(u.competences, {}) || {};
  const s = (v, n) => String(v == null ? "" : v).slice(0, n);
  return { ...(upperList ? { upperList: true } : {}), title: s(u.title || p.titel, 200), thema: s(p.thema, 500), lernaufgabe: s(p.lernaufgabe, 2000), ausgangslage: s(p.ausgangslage, 2000),
    basis: p.planungsgrundlage && p.planungsgrundlage.name ? s(p.planungsgrundlage.name, 200) : "",
    schritte: (Array.isArray(p.schritte) ? p.schritte : []).slice(0, 30).map((x) => ({ titel: s(x && x.titel, 200), beschreibung: s(x && x.beschreibung, 1000) })),
    stunden: (Array.isArray(rows) ? rows : []).slice(0, 80).map((r) => {
      const k = r && r.uid ? comps[r.uid] : null;
      return { n: rowNumber(rows, r), frage: s(r && r.stundenfrage, 300), date: r && typeof r.date === "string" ? r.date : null, minutes: r && Number.isInteger(r.minutes) ? r.minutes : null,
        ...(k && k.bereich ? { kompetenz: s(k.bereich, 80) + (k.text ? " – " + s(k.text, 240) : "") } : {}) };
    }) };
}
/* Sitzungen einer geteilten Einheit in ihrer Reihenfolge, mit laufender Nummer (docs/umbau/DATENMODELL.md 5.2); ohne Zeile in der Einheit folgen sie nach Datum, ohne Nummer */
function inOrder(unit, lessons) {
  const rows = parseJ(unit.rows, []), all = lessons.map((l) => ({ l, n: rowNumber(rows, l.unit_row) }));
  return [...all.filter((x) => x.n).sort((a, b) => a.n - b.n), ...all.filter((x) => !x.n)];
}
export async function routeColleagueView(c) {
  const body = await readJson(c.request, 2000);
  const link = await resolve(c, body);
  const { unit, lessons } = await lessonsOf(c, link);
  const ids = JSON.stringify(lessons.map((l) => l.id));
  const first = unit || lessons[0];
  const gs = first.subject === GS_SUBJECT;
  const [fr, sr, gr] = await c.db.batch([c.db.prepare(FILES_SQL).bind(ids), c.db.prepare("SELECT lesson_id, title FROM fb_sheets WHERE lesson_id IN (SELECT value FROM json_each(?1)) ORDER BY created_at").bind(ids),
    ...(gs ? [gsCourseStmt(c.db, first.klass)] : [])]);
  const files = fr.results || [], sheets = sr.results || [];
  const course = gs && gr && (gr.results || [])[0] ? gsCourseOut(gr.results[0]) : null;
  return out({ scope: link.scope, name: link.name, school: gs ? "gs" : "gym", subject: first.subject, subjectName: gs ? (course ? course.subjectName : "Grundschule") : subjectName(first.subject),
    group: gs ? (course ? course.label : "Grundschule") : classShort(first.klass),
    unit: unit ? colleagueUnitOut(unit, !gs && upperListApplies((await loadCompetences(c.db, unit.subject)).lists, unit.klass)) : null,
    lessons: (unit ? inOrder(unit, lessons) : lessons.map((l) => ({ l, n: null }))).map(({ l, n }) => ({ ...(n ? { n } : {}), ...colleagueLessonOut(l, files.filter((f) => f.lesson_id === l.id), sheets.filter((s) => s.lesson_id === l.id)) })) });
}
/* Datei holen: Dateien als signierter Link (10 Minuten), Textmaterial als Text (der Browser macht daraus eine PDF), Links als Adresse – nur Dateien der
   Sitzungen dieses Links (dieselbe Auswahl wie die Ansicht) */
export async function routeColleagueFile(c) {
  const body = await readJson(c.request, 2000);
  const link = await resolve(c, body);
  if (!isId(body.fileId)) throw new HttpError(404, "not_found", "Diese Datei ist hier nicht (mehr) zu sehen.");
  const f = await c.db.prepare("SELECT f.*, l.unit_id AS l_unit, l.cancelled AS l_cancelled FROM files f JOIN lessons l ON l.id = f.lesson_id WHERE f.id=?1 AND f.area <> 'archive' AND f.notes_of IS NULL").bind(body.fileId).first();
  const inScope = !!f && (link.scope === "lesson" ? f.lesson_id === link.target : f.l_unit === link.target && !f.l_cancelled);
  if (!inScope || !fileReady(f)) throw new HttpError(404, "not_found", "Diese Datei ist hier nicht (mehr) zu sehen.");
  if (f.kind === "text") return out({ kind: "text", name: f.name, text: String(f.text || "") });
  if (f.kind === "link") return out({ kind: "link", name: f.name, url: String(f.text || "") });
  return out({ kind: "file", name: f.name, url: await downloadUrl(requireSecret(c.env), f, false, 10 * 60e3, c.now) });
}
