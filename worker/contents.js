// contents.js – PDF „Inhalte dieser Sitzung“ (Nachtrag 65 vom 02.12.2026, Gymnasium Jg. 5 bis Q4): aus den Phasentexten (lessons.phase_texts, Claude mit
// save_phasentexte) der abgeschlossenen Phasen – am Zwischenstopp bzw. ohne Zwischenstopp nach dem Ende der Sitzung – eine schlichte HTML-Seite (public/phasetexts.js),
// gedruckt mit dem vorhandenen Server-Druck (worker/render.js über renderDesign) als Datei der Sitzung im Bereich der Schüler:innen (files.source = 'inhalte',
// „Inhalte dieser Sitzung.pdf“, immer dieselbe Kennung je Sitzung – nie zwei). Stand in lessons.contents (contentsState).
//
// Auslöser (es gibt keinen Zeitplan/Cron – siehe wrangler.jsonc): jedes Speichern des Schulportal-Eintrags (Zwischenstopp gesetzt, verschoben oder entfernt – von Hand,
// automatisch aus der Präsentation, „Mit KI neu erstellen“, Claude, Wiederherstellen einer Selbstlern-Phase, Sitzung aus Datei laden), save_phasentexte selbst und der
// erste Abruf der Sitzung durch die Lehrkraft bzw. eine Schülerin nach dem Ende der Sitzung (waitUntil). Entprellt über den Schlüssel der Seite: nur wenn sich die Menge der
// abgeschlossenen Phasen (bzw. Texte oder Kopf) ändert, entsteht eine neue PDF. Scheitert der Druck, bleibt die Gestaltung „ausstehend“: Sitzungs- und Startseite der
// Lehrkraft drucken sie nach (gemeinsame Warteschlange), und jeder Abruf nach CONTENTS_RETRY_MS versucht es erneut – nie blockiert das eine Seite.
import { sha256Hex } from "./lib.js";
import { getFile, renderDesign, deleteFileObjects } from "./files.js";
import { htmlText, RenderError } from "./render.js";
import { contentsWanted, contentsState, contentsDue, phaseTextsOf, CONTENTS_FILE, CONTENTS_SOURCE, CONTENTS_RETRY_MS } from "../public/phasetexts.js";
import { GS_SUBJECT, hasTermCards } from "../public/shared.js";

const ABSENT = ["selbstlern", "aktiv"];   // Selbstlern-Phase bzw. ältere, bestätigte Vertretung: die Lehrkraft ist nicht da – keine PDF
/* Zeile von lessons (samt sub_status) → Eingabe von contentsWanted */
export const contentsInput = (r) => ({ subject: r.subject, klass: r.klass, title: r.title, topic: r.topic, date: r.lesson_date || null, startTime: r.start_time || null,
  durationMin: r.duration_min ?? null, portal: r.portal || "", phaseTexts: phaseTextsOf(r.phase_texts), absent: ABSENT.includes(r.sub_status) });
/* muss der Stand beim Abruf neu abgeglichen werden? (ohne Phasentexte und ohne Stand nie – dann ohne jede Rechnung) */
export function contentsDueRow(r, now) {
  if (!r || r.subject === GS_SUBJECT || !hasTermCards(r.klass) || (r.phase_texts == null && r.contents == null)) return false;
  return contentsDue(contentsWanted(contentsInput(r), now), contentsState(r.contents), now);
}
/* je Sitzung immer dieselbe Kennung (16 Zeichen hex) – zwei gleichzeitige Abgleiche legen nie zwei Dateien an */
export const contentsFileId = async (lessonId) => (await sha256Hex("unterricks-inhalte|" + lessonId)).slice(0, 16);
const LESSON_SQL = "SELECT l.id, l.subject, l.klass, l.title, l.topic, l.lesson_date, l.start_time, l.duration_min, l.portal, l.phase_texts, l.contents, " +
  "(SELECT s.status FROM substitutes s WHERE s.lesson_id=l.id) AS sub_status FROM lessons l WHERE l.id=?1";
/* Stand umschreiben, nur wenn er seit dem Lesen derselbe ist (zwei Abgleiche zugleich: nur einer arbeitet) → true, wenn geschrieben */
async function swapState(db, id, old, next) {
  const r = await db.prepare("UPDATE lessons SET contents=?2 WHERE id=?1 AND contents IS ?3").bind(id, next == null ? null : JSON.stringify({ v: 1, ...next }), old).run();
  return !!(r && r.meta && r.meta.changes);
}

/* Abgleichen: Seite ablegen bzw. ersetzen, drucken, Stand schreiben – oder die Datei löschen. → {state: "skip" | "same" | "busy" | "deleted" | "printed" | "failed" | "pending", …}.
   Wirft nie (Aufrufer: waitUntil bzw. save_phasentexte). opt.waitMs = höchstens so lange auf den Drucker warten */
export async function syncContents(c, lessonId, { waitMs = 25000 } = {}) {
  try { return await syncInner(c, lessonId, waitMs); }
  catch (e) { return { state: "failed", error: (e && e.message) || String(e) }; }
}
async function syncInner(c, lessonId, waitMs) {
  const db = c.db, now = Number.isFinite(c.now) ? c.now : Date.now(), fid = await contentsFileId(lessonId);
  const [lr, fr] = await db.batch([db.prepare(LESSON_SQL).bind(lessonId), db.prepare("SELECT * FROM files WHERE id=?1").bind(fid)]);
  const l = (lr.results || [])[0];
  if (!l) return { state: "skip" };
  const want = contentsWanted(contentsInput(l), now), raw = l.contents ?? null, st = contentsState(raw);
  const f0 = (fr.results || [])[0] || null, f = f0 && f0.lesson_id === lessonId && f0.area === "student" ? f0 : null;
  if (want === undefined) return { state: "skip" };
  if (want === null) {
    if (!st && !f) return { state: "same" };
    if (!(await swapState(db, lessonId, raw, null))) return { state: "busy" };
    if (f) await deleteFileObjects(c, f);
    return { state: "deleted" };
  }
  const printed = (x) => !!x && x.status === "ready" && x.pdf_at != null && (x.pdf_at || 0) >= (x.html_at || 0);
  const sameKey = !!st && st.key === want.key, current = sameKey && !!f && f.html === want.html;
  if (current && printed(f)) {   // schon gedruckt (auch von der Warteschlange der Lehrkraft) – nur den Stand nachtragen
    if (!st.ok && (await swapState(db, lessonId, raw, { ...st, ok: true, err: null, perm: false, printed: want.phases, at: st.at || f.pdf_at }))) return { state: "printed", file: fid };
    return { state: "same" };
  }
  // ein anderer Abgleich druckt gerade dieselbe Seite bzw. ist eben gescheitert (abgelehnt: erst mit einer geänderten Seite wieder)
  if (sameKey && !st.ok && st.tried && (st.perm || now - st.tried < CONTENTS_RETRY_MS)) return { state: "pending" };
  const next = { key: want.key, phases: want.phases, ok: false, tried: now, err: null, perm: false, printed: st ? st.printed : [], at: st ? st.at : null };
  if (!(await swapState(db, lessonId, raw, next))) return { state: "busy" };
  const nextRaw = JSON.stringify({ v: 1, ...next });
  if (!current) {
    // weniger Phasen als in der gedruckten Fassung (Zwischenstopp nach vorn verschoben): die bisherige PDF ausblenden, bis die neue gedruckt ist – sonst sähen die
    // Schüler:innen Inhalte offener Phasen; kommen nur Phasen dazu, bleibt sie bis dahin sichtbar
    const shrink = !!(st && st.printed.length) && st.printed.some((n) => !want.phases.includes(n));
    const at = Math.max(now, ((f && f.pdf_at) || 0) + 1, ((f && f.html_at) || 0) + 1);
    if (f) await db.prepare("UPDATE files SET html=?2, html_at=?3, text=?4, name=?5, render_error=NULL, updated_at=?3" + (shrink ? ", status='pending'" : "") + " WHERE id=?1")
      .bind(fid, want.html, at, htmlText(want.html), CONTENTS_FILE).run();
    else await db.prepare("INSERT INTO files(id, lesson_id, area, kind, name, mime, size, text, status, source, html, html_at, created_at, updated_at) " +
      "VALUES(?1, ?2, 'student', 'file', ?3, 'application/pdf', 0, ?4, 'pending', ?5, ?6, ?7, ?7, ?7) ON CONFLICT(id) DO UPDATE SET html=excluded.html, html_at=excluded.html_at, " +
      "text=excluded.text, render_error=NULL, updated_at=excluded.updated_at").bind(fid, lessonId, CONTENTS_FILE, htmlText(want.html), CONTENTS_SOURCE, want.html, at).run();
  }
  let out;
  try {
    const r = await renderDesign(c, await getFile(db, fid), { waitMs });
    out = r.current ? { state: "printed", file: fid, pages: r.pages } : { state: "pending", file: fid };
    if (r.current) await swapState(db, lessonId, nextRaw, { ...next, ok: true, printed: want.phases, at: Math.max(now, Date.now()) });
  } catch (e) {
    const perm = e instanceof RenderError && e.renderCode === "failed";
    await swapState(db, lessonId, nextRaw, { ...next, err: String((e && e.message) || e).slice(0, 400), perm });
    out = { state: "failed", file: fid, error: (e && e.message) || String(e), perm };
  }
  return out;
}
/* nach dem Speichern des Schulportal-Eintrags (savePortal liefert contentsNeeded: es gibt Phasentexte bzw. einen Stand) – im Hintergrund */
export function contentsAfterPortal(c, lessonId, saved) {
  if (!saved || !saved.contentsNeeded) return;
  contentsLater(c, lessonId);
}
export function contentsLater(c, lessonId) {
  const p = syncContents(c, lessonId).catch(() => {});
  if (c && typeof c.waitUntil === "function") c.waitUntil(p);
  return p;
}
/* Datei und Stand für die Lehrkraft (GET …/lessons/:id) bzw. Claude (get_lesson): {file (Zeile oder null), state (contentsState)} */
export async function contentsInfo(db, l) {
  const f = await db.prepare("SELECT id, area, status, pdf_at, html_at, render_error, size, pages FROM files WHERE lesson_id=?1 AND source='" + CONTENTS_SOURCE + "' AND area='student' LIMIT 1").bind(l.id).first();
  return { file: f || null, state: contentsState(l.contents) };
}
