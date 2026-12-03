// fbrevise.js – Überarbeitungen von Checkliste und Lösungsteil eines bestehenden Feibeitsblatts mit Claude (Nachtrag 67; Ablauf in public/fbrevise-lib.js).
// Tabelle fb_revisions: Schnappschuss des Blattes (data, vom Browser der Lehrkraft aus dem Feibeitsblatt gelesen), Ergebnis von Claude (result, über den
// Connector gespeichert), status open → proposed → done. Unterricks selbst schreibt nie ins Feibeitsblatt – das macht der Browser der Lehrkraft nach ihrem
// Bestätigen. Gelöscht nach REV.days Tagen (cleanupStatements).
import { HttpError, bad, json, readJson, randomId, isId } from "./lib.js";
import { requireTeacher } from "./auth.js";
import { REV, cleanRevisionData, cleanRevisionResult, revText, revResult, isRevId } from "../public/fbrevise-lib.js";
import { normalizeCode, isValidCode, formatCode, gradeInfo } from "../public/shared.js";

const parse = (s) => { try { return JSON.parse(s); } catch { return null; } };
export function revisionOut(row) {
  if (!row) return null;
  const data = cleanRevisionData(parse(row.data));
  if (!data) return null;
  const result = row.result ? cleanRevisionResult(parse(row.result), data) : null;
  return { id: row.id, code: row.code, status: row.status, data, result, createdAt: row.created_at, updatedAt: row.updated_at };
}
const notFound = () => new HttpError(404, "not_found", "Diese Überarbeitung gibt es nicht (mehr). Bitte starten Sie sie in Unterricks neu.");
export async function getRevision(db, id) {
  if (!isRevId(id)) throw notFound();
  const out = revisionOut(await db.prepare("SELECT * FROM fb_revisions WHERE id=?1").bind(id).first());
  if (!out) throw notFound();
  return out;
}

/* POST /api/teacher/fb-revisions {data} → neue Überarbeitung (der Schnappschuss kommt aus dem Browser der Lehrkraft) */
export async function routeRevisionCreate(c) {
  await requireTeacher(c);
  const body = await readJson(c.request, REV.bytes);
  const data = cleanRevisionData(body && body.data);
  if (!data) throw bad("Das Feibeitsblatt ließ sich nicht übernehmen (Code oder Aufgaben fehlen).");
  const id = randomId(8);
  await c.db.prepare("INSERT INTO fb_revisions(id, code, data, result, status, created_at, updated_at) VALUES(?1, ?2, ?3, NULL, 'open', ?4, ?4)")
    .bind(id, data.code, JSON.stringify(data), c.now).run();
  return json({ ok: true, revision: await getRevision(c.db, id) });
}
/* GET /api/teacher/fb-revisions/:id */
export async function routeRevisionGet(c, id) {
  await requireTeacher(c);
  return json({ ok: true, revision: await getRevision(c.db, id) });
}
/* GET /api/teacher/fb-revisions/code/:code → {revision (die jüngste noch nicht übertragene, sonst null), klass (Lerngruppe einer verknüpften Sitzung oder null),
   grade (ihre Jahrgangsstufe), title (Titel aus der Sitzung)} – in einem Batch */
export async function routeRevisionForCode(c, raw) {
  await requireTeacher(c);
  const code = normalizeCode(decodeURIComponent(String(raw || "")));
  if (!isValidCode(code)) throw bad("Das ist kein gültiger Feibeitsblatt-Code (6 Zeichen, z. B. AEH-4VY).");
  const [rev, ls] = await c.db.batch([
    c.db.prepare("SELECT * FROM fb_revisions WHERE code=?1 AND status<>'done' ORDER BY created_at DESC LIMIT 1").bind(code),
    c.db.prepare("SELECT l.klass, f.title FROM fb_sheets f JOIN lessons l ON l.id=f.lesson_id WHERE f.code=?1 ORDER BY f.created_at DESC LIMIT 1").bind(code),
  ]);
  const row = (rev.results || [])[0] || null, l = (ls.results || [])[0] || null;
  const g = l ? gradeInfo(l.klass).stufe : null;
  return json({ ok: true, revision: revisionOut(row), klass: l ? l.klass : null, grade: Number.isInteger(g) ? g : null, title: l ? l.title : null });
}
/* POST /api/teacher/fb-revisions/:id/done – nach dem Übertragen ins Feibeitsblatt */
export async function routeRevisionDone(c, id) {
  await requireTeacher(c);
  if (!isId(id)) throw notFound();
  const r = await c.db.prepare("UPDATE fb_revisions SET status='done', updated_at=?2 WHERE id=?1").bind(id, c.now).run();
  if (!(r.meta && r.meta.changes)) throw notFound();
  return json({ ok: true });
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
  if (r.status === "done") return { error: "Diese Überarbeitung ist schon ins Feibeitsblatt übertragen. Für eine neue: in Unterricks beim Feibeitsblatt „Mit Claude schreiben“ wählen und den neuen Prompt verwenden." };
  return { text: revText(r.id, r.data, r.status), structured: { revision_id: r.id, code: formatCode(r.code), title: r.data.title, status: r.status, tasks: r.data.tasks.length } };
}
// save_feibeitsblatt_revision → {text, structured} oder {error}
export async function saveRevisionFromClaude(db, id, args, now) {
  let r;
  try { r = await getRevision(db, id); } catch (e) { return { error: e.message }; }
  if (r.status === "done") return { error: "Diese Überarbeitung ist schon ins Feibeitsblatt übertragen – speichern geht nicht mehr. Bitte die Lehrkraft, in Unterricks eine neue zu starten." };
  const v = revResult(args, r.data);
  if (v.error) return { error: v.error };
  const result = { ...v.result, at: now };
  await db.prepare("UPDATE fb_revisions SET result=?2, status='proposed', updated_at=?3 WHERE id=?1 AND status<>'done'").bind(id, JSON.stringify(result), now).run();
  const ck = result.tasks.filter((t) => t.points.length).length, ms = result.tasks.filter((t) => t.text).length;
  return { text: "Gespeichert: Checkliste zu " + ck + (ck === 1 ? " Aufgabe" : " Aufgaben") + ", Musterlösung zu " + ms + (ms === 1 ? " Aufgabe" : " Aufgaben") +
    (result.sachlage ? ", Informationen zur Sachlage" : "") + (result.terms.length ? ", " + result.terms.length + (result.terms.length === 1 ? " Fachbegriff" : " Fachbegriffe") : "") +
    ". Die Lehrkraft prüft alles in Unterricks („Checkliste und Musterlösungen mit Claude“) und bestätigt es – erst dann gilt es im Feibeitsblatt." +
    v.notes.map((x) => " " + x).join(""), structured: { revision_id: id, status: "proposed" } };
}
