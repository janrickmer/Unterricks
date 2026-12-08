// fbrevise.js – Überarbeitungen eines bestehenden Feibeitsblatts mit Claude: Checkliste und Lösungsteil (Nachtrag 67; Ablauf in public/fbrevise-lib.js) und – seit
// Nachtrag 72 – das Blatt selbst ändern (mode „edit“, public/fbedit-lib.js und worker/fbedit.js).
// Tabelle fb_revisions: Schnappschuss des Blattes (data, vom Browser der Lehrkraft aus dem Feibeitsblatt gelesen), Ergebnis von Claude (result, über den
// Connector gespeichert), status open → proposed → done; ein Wunsch aus dem Planungschat beginnt als „requested“ (data = nur Code, Titel, Wunsch und Sitzung –
// das Blatt liest erst der Browser der Lehrkraft nach ihrem Klick auf „Blatt für Claude freigeben“, routeRevisionRelease). Unterricks selbst schreibt nie ins
// Feibeitsblatt – das macht der Browser der Lehrkraft nach ihrem Bestätigen bzw. Veröffentlichen. Gelöscht nach REV.days Tagen (cleanupStatements).
import { HttpError, bad, json, readJson, randomId, isId } from "./lib.js";
import { requireTeacher } from "./auth.js";
import { REV, cleanRevisionData, cleanRevisionResult, revText, revResult, isRevId } from "../public/fbrevise-lib.js";
import { cleanEditResult } from "../public/fbedit-lib.js";
import { revEditText, saveEditFromClaude, cleanRequestData, REQUESTED_TEXT } from "./fbedit.js";
import { normalizeCode, isValidCode, formatCode, gradeInfo, fbCleanLine } from "../public/shared.js";

const parse = (s) => { try { return JSON.parse(s); } catch { return null; } };
export function revisionOut(row) {
  if (!row) return null;
  if (row.status === "requested") {   // Wunsch aus dem Planungschat, noch ohne Schnappschuss
    const request = cleanRequestData(parse(row.data));
    return request ? { id: row.id, code: row.code, status: "requested", data: null, request, result: null, createdAt: row.created_at, updatedAt: row.updated_at } : null;
  }
  const data = cleanRevisionData(parse(row.data));
  if (!data) return null;
  const raw = row.result ? parse(row.result) : null;
  const result = !raw ? null : data.mode === "edit" ? cleanEditResult(raw, data) : cleanRevisionResult(raw, data);
  return { id: row.id, code: row.code, status: row.status, data, result, createdAt: row.created_at, updatedAt: row.updated_at };
}
const notFound = () => new HttpError(404, "not_found", "Diese Überarbeitung gibt es nicht (mehr). Bitte starten Sie sie in Unterricks neu.");
export async function getRevision(db, id) {
  if (!isRevId(id)) throw notFound();
  const out = revisionOut(await db.prepare("SELECT * FROM fb_revisions WHERE id=?1").bind(id).first());
  if (!out) throw notFound();
  return out;
}
// jüngste mit dem Blatt verknüpfte Sitzung (für Claude: ihre Dateien lassen sich beim Ändern einbauen)
const linkedLessonStmt = (db, code) => db.prepare("SELECT lesson_id FROM fb_sheets WHERE code=?1 ORDER BY created_at DESC LIMIT 1").bind(code);

/* POST /api/teacher/fb-revisions {data} → neue Überarbeitung (der Schnappschuss kommt aus dem Browser der Lehrkraft; mode „edit“: Blatt ändern) */
export async function routeRevisionCreate(c) {
  await requireTeacher(c);
  const body = await readJson(c.request, REV.bytes);
  let data = cleanRevisionData(body && body.data);
  if (!data) throw bad("Das Feibeitsblatt ließ sich nicht übernehmen (Code oder Aufgaben fehlen).");
  if (data.mode === "edit") {
    if (!data.sv) throw bad("Der Stand des Feibeitsblatts fehlt – bitte laden Sie die Seite neu (Feibeitsblatt aktuell?).");
    const l = await linkedLessonStmt(c.db, data.code).first();   // die Sitzung kennt der Server selbst (nie aus dem Browser)
    delete data.lesson;
    if (l) data.lesson = l.lesson_id;
  }
  const id = randomId(8);
  await c.db.prepare("INSERT INTO fb_revisions(id, code, data, result, status, created_at, updated_at) VALUES(?1, ?2, ?3, NULL, 'open', ?4, ?4)")
    .bind(id, data.code, JSON.stringify(data), c.now).run();
  return json({ ok: true, revision: await getRevision(c.db, id) });
}
/* POST /api/teacher/fb-revisions/:id/release {data} – „Blatt für Claude freigeben“: der Browser hat das Blatt gelesen (Schnappschuss mode „edit“); Wunsch und Sitzung
   kommen aus dem gespeicherten Wunsch von Claude (nie aus dem Browser) → status open */
export async function routeRevisionRelease(c, id) {
  await requireTeacher(c);
  if (!isId(id)) throw notFound();
  const body = await readJson(c.request, REV.bytes);
  const row = await c.db.prepare("SELECT * FROM fb_revisions WHERE id=?1").bind(id).first();
  if (!row) throw notFound();
  if (row.status !== "requested") return json({ ok: true, revision: await getRevision(c.db, id), already: true });
  const req = cleanRequestData(parse(row.data)), data = cleanRevisionData(body && body.data);
  if (!req || !data || data.mode !== "edit" || data.code !== req.code || !data.sv) throw bad("Das Feibeitsblatt ließ sich nicht übernehmen – bitte laden Sie die Seite neu und versuchen Sie es erneut.");
  data.wish = req.wish;
  delete data.lesson; if (req.lesson) data.lesson = req.lesson;
  const r = await c.db.prepare("UPDATE fb_revisions SET data=?2, status='open', updated_at=?3 WHERE id=?1 AND status='requested'").bind(id, JSON.stringify(data), c.now).run();
  if (!(r.meta && r.meta.changes)) throw notFound();
  return json({ ok: true, revision: await getRevision(c.db, id) });
}
/* GET /api/teacher/fb-revisions/:id */
export async function routeRevisionGet(c, id) {
  await requireTeacher(c);
  return json({ ok: true, revision: await getRevision(c.db, id) });
}
/* GET /api/teacher/fb-revisions/code/:code[?mode=check|edit] → {revision (die jüngste noch nicht übertragene, sonst null – mit mode nur Überarbeitungen dieser Art; ein
   Wunsch aus dem Planungschat (requested) zählt zu „edit“), klass (Lerngruppe einer verknüpften Sitzung oder null), grade (ihre Jahrgangsstufe), title (Titel aus der
   Sitzung)} – in einem Batch */
const MODE_SQL = { "": "", check: " AND status<>'requested' AND COALESCE(json_extract(data,'$.mode'),'check')<>'edit'", edit: " AND (status='requested' OR json_extract(data,'$.mode')='edit')" };
export async function routeRevisionForCode(c, raw) {
  await requireTeacher(c);
  const code = normalizeCode(decodeURIComponent(String(raw || "")));
  if (!isValidCode(code)) throw bad("Das ist kein gültiger Feibeitsblatt-Code (6 Zeichen, z. B. AEH-4VY).");
  const mode = new URL(c.request.url).searchParams.get("mode") || "";
  const [rev, ls] = await c.db.batch([
    c.db.prepare("SELECT * FROM fb_revisions WHERE code=?1 AND status<>'done'" + (MODE_SQL[mode] || "") + " ORDER BY created_at DESC LIMIT 1").bind(code),
    c.db.prepare("SELECT l.klass, f.title FROM fb_sheets f JOIN lessons l ON l.id=f.lesson_id WHERE f.code=?1 ORDER BY f.created_at DESC LIMIT 1").bind(code),
  ]);
  const row = (rev.results || [])[0] || null, l = (ls.results || [])[0] || null;
  const g = l ? gradeInfo(l.klass).stufe : null;
  return json({ ok: true, revision: revisionOut(row), klass: l ? l.klass : null, grade: Number.isInteger(g) ? g : null, title: l ? l.title : null });
}
/* POST /api/teacher/fb-revisions/:id/done [{title}] – nach dem Übertragen bzw. Veröffentlichen im Feibeitsblatt; title (Nachtrag 72: der Titel der veröffentlichten neuen
   Fassung, wie ihn das Feibeitsblatt bestätigt hat) gilt danach auch in allen Sitzungen, mit denen das Blatt verknüpft ist (Liste, Notfall-Feibeitsblatt) */
export async function routeRevisionDone(c, id) {
  await requireTeacher(c);
  if (!isId(id)) throw notFound();
  let body = null;
  try { body = await readJson(c.request, 4096); } catch {}   // ohne Rumpf wie bisher
  const title = body && typeof body.title === "string" ? fbCleanLine(body.title).slice(0, 200).trim() : "";
  const stmts = [c.db.prepare("UPDATE fb_revisions SET status='done', updated_at=?2 WHERE id=?1 RETURNING id").bind(id, c.now)];
  if (title) stmts.push(c.db.prepare("UPDATE fb_sheets SET title=?2 WHERE code=(SELECT code FROM fb_revisions WHERE id=?1) AND title<>?2").bind(id, title));
  const [r] = await c.db.batch(stmts);
  if (!((r && r.results) || []).length) throw notFound();
  return json({ ok: true });
}
/* GET /api/teacher/lessons/:id/fb-revisions → {revisions: [{id, code, status, mode, wish, title, updatedAt}]} – je mit der Sitzung verknüpftem Blatt die jüngste noch offene
   Änderung mit Claude (Nachtrag 72: Wunsch aus dem Planungschat, freigegeben oder Vorschlag gespeichert); für die Sitzungsseite („Blatt für Claude freigeben“) */
export async function routeLessonRevisions(c, lessonId) {
  await requireTeacher(c);
  if (!isId(lessonId)) throw notFound();
  const r = await c.db.prepare("SELECT r.id, r.code, r.status, r.data, r.updated_at, s.title AS sheet_title FROM fb_revisions r JOIN fb_sheets s ON s.code=r.code AND s.lesson_id=?1 " +
    "WHERE r.status<>'done' AND (r.status='requested' OR json_extract(r.data,'$.mode')='edit') ORDER BY r.created_at DESC LIMIT 60").bind(lessonId).all();
  const seen = new Set(), out = [];
  for (const row of r.results || []) {
    if (seen.has(row.code)) continue;
    seen.add(row.code);
    const d = parse(row.data) || {};
    out.push({ id: row.id, code: row.code, status: row.status, mode: "edit", wish: typeof d.wish === "string" ? d.wish.slice(0, REV.wish) : "", title: row.sheet_title || "", updatedAt: row.updated_at });
  }
  return json({ ok: true, revisions: out });
}
/* DELETE /api/teacher/fb-revisions/:id – „Verwerfen“ */
export async function routeRevisionDelete(c, id) {
  await requireTeacher(c);
  if (!isId(id)) throw notFound();
  await c.db.prepare("DELETE FROM fb_revisions WHERE id=?1").bind(id).run();
  return json({ ok: true });
}

/* ---------- Connector (mcp.js) ---------- */
// get_feibeitsblatt_revision → {text, structured} oder {error}
export async function revisionForClaude(db, id) {
  let r;
  try { r = await getRevision(db, id); } catch (e) { return { error: e.message }; }
  if (r.status === "done") return { error: "Diese Überarbeitung ist schon ins Feibeitsblatt übertragen. Für eine neue: in Unterricks beim Feibeitsblatt „Mit Claude“ wählen und den neuen Prompt verwenden." };
  if (r.status === "requested") return { error: REQUESTED_TEXT(r) };
  const edit = r.data.mode === "edit";
  return { text: edit ? revEditText(r.id, r.data, r.status) : revText(r.id, r.data, r.status),
    structured: { revision_id: r.id, code: formatCode(r.code), title: r.data.title, status: r.status, tasks: r.data.tasks.length, mode: edit ? "edit" : "check" } };
}
// save_feibeitsblatt_revision → {text, structured} oder {error}
export async function saveRevisionFromClaude(db, id, args, now) {
  let r;
  try { r = await getRevision(db, id); } catch (e) { return { error: e.message }; }
  if (r.status === "done") return { error: "Diese Überarbeitung ist schon ins Feibeitsblatt übertragen – speichern geht nicht mehr. Bitte die Lehrkraft, in Unterricks eine neue zu starten." };
  if (r.status === "requested") return { error: REQUESTED_TEXT(r) };
  if (r.data.mode === "edit") return { error: "Bei dieser Überarbeitung änderst du das Blatt selbst – speichere die neue Fassung mit save_feibeitsblatt_edit (Checkliste und Musterlösung stehen dort an den Aufgaben)." };
  const v = revResult(args, r.data);
  if (v.error) return { error: v.error };
  const result = { ...v.result, at: now };
  await db.prepare("UPDATE fb_revisions SET result=?2, status='proposed', updated_at=?3 WHERE id=?1 AND status IN ('open','proposed')").bind(id, JSON.stringify(result), now).run();
  const ck = result.tasks.filter((t) => t.points.length).length, ms = result.tasks.filter((t) => t.text).length;
  return { text: "Gespeichert: Checkliste zu " + ck + (ck === 1 ? " Aufgabe" : " Aufgaben") + ", Musterlösung zu " + ms + (ms === 1 ? " Aufgabe" : " Aufgaben") +
    (result.sachlage ? ", Informationen zur Sachlage" : "") + (result.terms.length ? ", " + result.terms.length + (result.terms.length === 1 ? " Fachbegriff" : " Fachbegriffe") : "") +
    ". Die Lehrkraft prüft alles in Unterricks („Checkliste und Musterlösungen mit Claude“) und bestätigt es – erst dann gilt es im Feibeitsblatt." +
    v.notes.map((x) => " " + x).join(""), structured: { revision_id: id, status: "proposed" } };
}
// save_feibeitsblatt_edit → {text, structured} oder {error}
export async function saveEditRevision(db, id, args, now) {
  let r;
  try { r = await getRevision(db, id); } catch (e) { return { error: e.message }; }
  if (r.status === "done") return { error: "Diese Überarbeitung ist schon veröffentlicht – speichern geht nicht mehr. Bitte die Lehrkraft, in Unterricks eine neue zu starten." };
  return saveEditFromClaude(db, r, args, now);
}
