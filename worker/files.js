// files.js – Dateiablage in R2: Material für Schüler:innen, Material nur für die Lehrkraft, Präsentation (PDF + Folienbilder).
// Downloads und Folienbilder laufen über kurzlebige signierte Links (funktionieren auch beim direkten Öffnen auf dem iPad).
import { parseRange, HttpError, bad, json, readJson, randomId, cleanLine, cleanText, isId, requireSecret, signLink, checkLink, contentDisposition, INLINE_SAFE } from "./lib.js";
import { courseClassSize } from "./courses.js";
import { requireTeacher } from "./auth.js";
import { ensureSchema } from "./db.js";
import { getLesson, fileOut, codeSlidesOf, slidePhasesOf, videoSlidesFileOf, pollSlidesFileOf, collectSlidesFileOf, wippeSlidesFileOf, tafelFileOf, updateCollectResults, updateWippeUnlocks, LIMITS, onPrintList, cardVersion, notesData, PRINT_COURSE_COL, printNameOf, keepEndReleases } from "./lessons.js";
import { normalizeCode, isValidCode, cleanWebUrl, slidesUpTo, cleanCopies, isAnalogClass, cleanCodeSlides, GS_SUBJECT, cleanSlideNotes, annotatedName, CARD_PRINT, printTitleOf, cleanSlidePhases, PHASE_MAX } from "../public/shared.js";
import { cleanDesignHtml, renderPdf, htmlText, keepImages, shortImages, HTML_MAX, RenderError, renderUsage, printerConfigured, hasBrowser } from "./render.js";
import { cleanVideoSlides, videoSlidesStore, VIDEO_LIMITS } from "../public/videoslides.js";
import { CONTENTS_SOURCE, CONTENTS_OWN } from "../public/phasetexts.js";
import { cleanPollSlides, pollSlidesStore, pollResultsDrop, POLL_LIMITS } from "../public/polls.js";
import { cleanCollectSlides, collectSlidesStore, collectResultsDrop, COLLECT_LIMITS } from "../public/collects.js";
import { cleanWippeSlides, wippeSlidesStore, unlockedDrop, WIPPE_LIMITS } from "../public/wippe.js";
import { cleanTafelSlides, tafelSlidesStore, tafelPhotosData, tafelPhotosStore, tafelAt, TAFEL_LIMITS, jpegSize } from "../public/tafellib.js";
import { portalPhases } from "../public/shared.js";

export const MAX_FILE = 100 * 1024 * 1024;         // Grenze einer Anfrage im Cloudflare-Free-Plan
export const MAX_SLIDE = 4 * 1024 * 1024;
export const MAX_SLIDES = 300;
export const MAX_CARDS = 40;                       // Bildkarten (Grundschule): höchstens 40 Karten je PDF
const AREAS = new Set(["student", "teacher"]);
const EXT_MIME = {
  pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", heic: "image/heic", svg: "image/svg+xml",
  doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ppt: "application/vnd.ms-powerpoint", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  odt: "application/vnd.oasis.opendocument.text", odp: "application/vnd.oasis.opendocument.presentation", ods: "application/vnd.oasis.opendocument.spreadsheet",
  txt: "text/plain", md: "text/markdown", csv: "text/csv", rtf: "application/rtf", zip: "application/zip", mp3: "audio/mpeg", m4a: "audio/mp4", mp4: "video/mp4", mov: "video/quicktime",
  key: "application/vnd.apple.keynote", pages: "application/vnd.apple.pages", numbers: "application/vnd.apple.numbers", goodnotes: "application/octet-stream", epub: "application/epub+zip",
};
export function mimeFor(name, given) {
  const g = String(given || "").split(";")[0].trim().toLowerCase();
  if (/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/.test(g) && g !== "application/octet-stream") return g;
  const ext = (/\.([a-z0-9]+)$/i.exec(name || "") || [])[1];
  return (ext && EXT_MIME[ext.toLowerCase()]) || "application/octet-stream";
}
export const fileKey = (lessonId, fileId) => "l/" + lessonId + "/f/" + fileId;
export const cutKey = (lessonId, fileId) => fileKey(lessonId, fileId) + "-bis";   // Präsentation gekürzt bis zur letzten gezeigten Folie
export const cleanKey = (lessonId, fileId) => fileKey(lessonId, fileId) + "-ohne-notizen";   // Präsentation ohne Anhänge/Notizen (für Schüler:innen, Nachtrag 20)
export const slideKey = (lessonId, fileId, n) => "l/" + lessonId + "/p/" + fileId + "/" + n + ".img";
// Foto vom Tafelbild (Nachtrag 64): je Sicherungsfolie höchstens eins; v = Stand (ein neues Foto bekommt einen neuen Schlüssel – alte Links liefern dann nichts mehr)
export const tafelKey = (lessonId, fileId, n, v) => "l/" + lessonId + "/t/" + fileId + "/" + n + "-" + v + ".jpg";

export const storageLimit = (env) => Number(env.STORAGE_LIMIT_BYTES) || 9 * 1024 ** 3;   // unter den 10 GB des kostenlosen R2-Kontingents bleiben
// Belegte Bytes aller Dateien in R2 (Material, Präsentationen samt gekürzter und bereinigter Fassung, Folien- und Kartenbilder, PDFs der
// Planungsgrundlagen, Podcasts, Papierkorb) – dieselbe Summe für die Grenze beim Hochladen und für die Anzeige in der Fußzeile der Lehrkraft (Nachtrag 30)
const FILES_USED_SQL = "(SELECT COALESCE(SUM(size),0) + COALESCE(SUM(cut_size),0) + COALESCE(SUM(clean_size),0) + COALESCE(SUM(tafel_size),0) FROM files) + (SELECT COALESCE(SUM(size),0) FROM slides) + (SELECT COALESCE(SUM(pdf_size),0) FROM bases) + (SELECT COALESCE(SUM(size),0) FROM podcasts)" +
  " + (SELECT COALESCE(SUM(bytes),0) FROM trash)";   // Papierkorb (Nachtrag 74): seine Dateien liegen bis zum endgültigen Löschen in R2
export async function checkStorage(c, add) {
  const r = await c.db.prepare("SELECT " + FILES_USED_SQL + " AS used").first();
  const used = Number((r || {}).used) || 0, lim = storageLimit(c.env);
  if (used + add > lim) throw new HttpError(507, "storage_full", "Der Speicher ist voll (" + Math.round(used / 1024 ** 2) + " MB von " + Math.round(lim / 1024 ** 2) +
    " MB belegt). Bitte alte Dateien oder Sitzungen löschen – so bleibt die Ablage im kostenlosen Kontingent.");
}
/* ---------- Belegter Speicher für die Fußzeile der Lehrkraft (Nachtrag 30) ----------
 * Dateien: dieselbe Summe wie checkStorage gegen storageLimit (9 GB, STORAGE_LIMIT_BYTES). Datenbank: Größe der D1-Datenbank in Byte, die D1 in den
 * Metadaten jeder Abfrage mitliefert (meta.size_after – PRAGMA page_count verweigert D1), gegen 500 MB des kostenlosen Plans (DB_LIMIT_BYTES; vorsichtig als
 * 500 000 000 Byte gerechnet). Die Summe der Dateien liest jede Zeile von files, slides, bases und podcasts – sie gilt deshalb für alle Geräte bis zu
 * USAGE_CACHE_MS (eine Zeile in settings); ?fresh=1 (die Lehrkraft klappt die Einzelheiten auf) rechnet neu, sobald der Stand älter als USAGE_FRESH_MS
 * ist. Die Größe der Datenbank ist immer aktuell (sie kommt mit der Abfrage des gemerkten Stands). Höchstens zwei Anweisungen zusätzlich zur Anmeldung. */
export const DB_LIMIT_BYTES = 500 * 1000 ** 2;
export const USAGE_CACHE_MS = 5 * 60e3, USAGE_FRESH_MS = 10e3;
const STORAGE_KEY = "storage_used";
const dbLimit = (env) => Number(env.DB_LIMIT_BYTES) || DB_LIMIT_BYTES;
const sizeAfter = (res) => { const n = Number(res && res.meta && res.meta.size_after); return Number.isFinite(n) && n > 0 ? n : null; };
export async function storageUsage(c, fresh = false) {
  let res = await c.db.prepare("SELECT value FROM settings WHERE key=?1").bind(STORAGE_KEY).all();
  let db = sizeAfter(res), cached = null;
  try { const v = JSON.parse(((res.results || [])[0] || {}).value); if (v && Number.isFinite(v.at) && Number.isFinite(v.used) && v.used >= 0) cached = v; } catch {}
  const age = cached ? c.now - cached.at : Infinity;
  if (!(age >= 0 && age < (fresh ? USAGE_FRESH_MS : USAGE_CACHE_MS))) {
    res = await c.db.prepare("INSERT INTO settings(key, value) VALUES(?1, json_object('at', ?2, 'used', " + FILES_USED_SQL + ")) " +
      "ON CONFLICT(key) DO UPDATE SET value=excluded.value RETURNING value").bind(STORAGE_KEY, c.now).all();
    const v = JSON.parse(res.results[0].value);
    cached = { at: Number(v.at), used: Number(v.used) || 0 };
    db = sizeAfter(res) ?? db;
  }
  return { files: { used: cached.used, limit: storageLimit(c.env) }, db: { used: db, limit: dbLimit(c.env) }, at: cached.at, ...(hasBrowser(c.env) ? {} : { cloudflare: false }) };
}
export async function routeStorage(c) {
  await requireTeacher(c);
  const fresh = new URL(c.request.url).searchParams.get("fresh") === "1";
  return json({ ok: true, ...(await storageUsage(c, fresh)) }, 200, { "Cache-Control": "no-store" });
}
export function uploadLength(c, max) {
  const len = Number(c.request.headers.get("content-length"));
  if (!Number.isFinite(len) || len <= 0) throw new HttpError(411, "length_required", "Die Dateigröße fehlt in der Anfrage.");
  if (len > max) throw new HttpError(413, "too_large", "Die Datei ist zu groß (höchstens " + Math.round(max / 1024 ** 2) + " MB).");
  return len;
}
/* eine Datei samt Kurs ihrer Sitzung (print_course, Nachtrag 32: für den Namen auf der Druckliste – in derselben Anweisung) */
export const fileRowStmt = (db, fileId) => db.prepare("SELECT *, " + PRINT_COURSE_COL + " FROM files WHERE id=?1").bind(fileId);
export async function getFile(db, fileId) {
  if (!isId(fileId)) throw new HttpError(404, "not_found", "Datei nicht gefunden.");
  const f = await fileRowStmt(db, fileId).first();
  if (!f) throw new HttpError(404, "not_found", "Datei nicht gefunden.");
  return f;
}
export async function deleteFileObjects(c, f) {
  const keys = [];
  if (f.kind === "file") keys.push(fileKey(f.lesson_id, f.id));
  if (f.area === "presentation" || f.cards != null) {   // Folienbilder bzw. Kartenbilder (Bildkarten der Grundschule)
    if (f.area === "presentation") {
      keys.push(cutKey(f.lesson_id, f.id), cleanKey(f.lesson_id, f.id));
      // Fotos vom Tafelbild (Nachtrag 64) gehören zur Präsentation und gehen mit ihr
      for (const ph of tafelPhotosData(f.tafel_photos, f.pages || 300)) keys.push(tafelKey(f.lesson_id, f.id, ph.n, ph.v));
      // die Anmerkungs-PDF (nur Lehrkraft) gehört zur Präsentation und geht mit ihr
      const an = await c.db.prepare("SELECT * FROM files WHERE lesson_id=?1 AND notes_of=?2").bind(f.lesson_id, f.id).all();
      for (const x of an.results || []) await deleteFileObjects(c, x);
    }
    const s = await c.db.prepare("SELECT n FROM slides WHERE file_id=?1").bind(f.id).all();
    for (const x of s.results || []) keys.push(slideKey(f.lesson_id, f.id, x.n));
  }
  for (let i = 0; i < keys.length; i += 1000) await c.env.FILES.delete(keys.slice(i, i + 1000));
  await c.db.batch([
    c.db.prepare("DELETE FROM slides WHERE file_id=?1").bind(f.id),
    c.db.prepare("DELETE FROM files WHERE id=?1").bind(f.id),
  ]);
}

/* Sitzung, zu der Material kommt – nie ein Ausfall-Eintrag (Krankmeldung in der Grundschule) */
export async function materialLesson(db, lessonId) {
  const l = await getLesson(db, lessonId);
  if (l.cancelled) throw bad("Für einen Ausfall-Eintrag gibt es kein Material.");
  return l;
}
/* ---------- Hochladen (Lehrkraft) ---------- */
export async function routeFileUpload(c, lessonId) {
  await requireTeacher(c);
  await materialLesson(c.db, lessonId);
  const u = new URL(c.request.url);
  const area = u.searchParams.get("area");
  if (!AREAS.has(area)) throw bad("Bitte den Bereich wählen (für Schüler:innen oder nur für die Lehrkraft).");
  const name = cleanLine(u.searchParams.get("name"), 200) || "Datei";
  const len = uploadLength(c, MAX_FILE);
  await checkStorage(c, len);
  const id = randomId(8), mime = mimeFor(name, c.request.headers.get("content-type"));
  await c.env.FILES.put(fileKey(lessonId, id), c.request.body, { httpMetadata: { contentType: mime } });
  await c.db.prepare("INSERT INTO files(id, lesson_id, area, kind, name, mime, size, status, source, created_at, updated_at) VALUES(?1, ?2, ?3, 'file', ?4, ?5, ?6, 'ready', ?7, ?8, ?8)")
    .bind(id, lessonId, area, name, mime, len, cleanLine(u.searchParams.get("source"), 40) || "upload", c.now).run();
  return json({ ok: true, file: fileOut(await getFile(c.db, id)) });
}
/* ---------- Notfall-Feibeitsblatt (das analoge Arbeitsblatt eines verknüpften Feibeitsblatts) ----------
 * Der Browser der Lehrkraft erzeugt die PDF mit dem Code des Feibeitsblatts (public/fbanalog.js) und lädt sie hier hoch: Material für
 * Schüler:innen, zugeordnet über fb_code; eine neue PDF ersetzt die bisherige desselben Blattes (eine archivierte bleibt im Archiv). */
export const MAX_NOTFALL = 40 * 1024 * 1024;
export async function deleteNotfallFiles(c, lessonId, code, exceptId = "") {
  // mit exceptId (neue PDF): nur ältere löschen – laden zwei Browser gleichzeitig hoch (Sitzungsseite und Nachholen im Hintergrund),
  // bleibt so immer die zuletzt angelegte stehen (rowid wächst mit jedem Eintrag); sonst löschte jede Anfrage die der anderen
  const r = exceptId
    ? await c.db.prepare("SELECT * FROM files WHERE lesson_id=?1 AND fb_code=?2 AND id<>?3 AND area<>'archive' AND rowid < (SELECT rowid FROM files WHERE id=?3)").bind(lessonId, code, exceptId).all()
    : await c.db.prepare("SELECT * FROM files WHERE lesson_id=?1 AND fb_code=?2 AND area<>'archive'").bind(lessonId, code).all();
  for (const f of r.results || []) await deleteFileObjects(c, f);
  return (r.results || []).length;
}
/* Alle verknüpften Feibeitsblätter mit dem Stand ihres Notfall-Feibeitsblatts – zum Nachholen für bestehende Sitzungen (der Browser der
 * Lehrkraft erzeugt die fehlenden bzw. veralteten PDFs). Ohne Finale eines Escape-Rooms und ohne die analogen Jahrgänge 5 und 6. */
export async function routeNotfallList(c) {
  await requireTeacher(c);
  const r = await c.db.prepare("SELECT s.lesson_id, s.code, s.title, l.title AS lesson_title, l.subject, l.klass, l.lesson_date, " +
    "(SELECT f.id FROM files f WHERE f.lesson_id=s.lesson_id AND f.fb_code=s.code AND f.area<>'archive' ORDER BY f.rowid DESC LIMIT 1) AS file_id, " +
    "(SELECT f.fb_sig FROM files f WHERE f.lesson_id=s.lesson_id AND f.fb_code=s.code AND f.area<>'archive' ORDER BY f.rowid DESC LIMIT 1) AS file_sig " +
    "FROM fb_sheets s JOIN lessons l ON l.id = s.lesson_id WHERE s.kind<>'escape' AND l.subject<>'gs' ORDER BY COALESCE(l.lesson_date, '') DESC, s.created_at DESC LIMIT 3000").all();
  const items = (r.results || []).filter((x) => !isAnalogClass(x.klass)).map((x) => ({ lessonId: x.lesson_id, code: x.code, title: x.title, lessonTitle: x.lesson_title,
    subject: x.subject, klass: x.klass, date: x.lesson_date || null, fileId: x.file_id || null, sig: x.file_sig || null }));
  return json({ ok: true, items });
}
export async function routeNotfallUpload(c, lessonId, codeRaw) {
  await requireTeacher(c);
  await getLesson(c.db, lessonId);
  let raw = codeRaw; try { raw = decodeURIComponent(codeRaw); } catch {}
  const code = normalizeCode(raw);
  const sh = isValidCode(code) ? await c.db.prepare("SELECT code, title, kind FROM fb_sheets WHERE lesson_id=?1 AND code=?2").bind(lessonId, code).first() : null;
  if (!sh) throw new HttpError(404, "not_found", "Dieses Feibeitsblatt ist mit der Sitzung nicht verknüpft.");
  if (sh.kind === "escape") throw bad("Zum Finale eines Escape-Rooms gibt es kein Notfall-Feibeitsblatt.");
  if (String(c.request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase() !== "application/pdf") throw bad("Das Notfall-Feibeitsblatt muss eine PDF-Datei sein.");
  const len = uploadLength(c, MAX_NOTFALL);
  await checkStorage(c, len);
  const sig = cleanLine(new URL(c.request.url).searchParams.get("sig"), 60);
  const id = randomId(8), name = cleanLine("Notfall-Feibeitsblatt – " + (sh.title || "Feibeitsblatt"), 190) + ".pdf";
  // hat die Lehrkraft das bisherige „nur für Lehrkräfte“ gestellt, bleibt auch das erneuerte dort (sonst für Schüler:innen)
  const prev = await c.db.prepare("SELECT area FROM files WHERE lesson_id=?1 AND fb_code=?2 AND area<>'archive' ORDER BY rowid DESC LIMIT 1").bind(lessonId, code).first();
  const area = prev && prev.area === "teacher" ? "teacher" : "student";
  await c.env.FILES.put(fileKey(lessonId, id), c.request.body, { httpMetadata: { contentType: "application/pdf" } });
  await c.db.prepare("INSERT INTO files(id, lesson_id, area, kind, name, mime, size, status, source, fb_code, fb_sig, created_at, updated_at) " +
    "VALUES(?1, ?2, ?8, 'file', ?3, 'application/pdf', ?4, 'ready', 'notfall', ?5, ?6, ?7, ?7)").bind(id, lessonId, name, len, code, sig, c.now, area).run();
  // während des Hochladens entfernt? Dann gehört die PDF nicht mehr zur Sitzung (sonst stünde sie verwaist im Kästchen der Schüler:innen).
  // Das Entfernen löscht erst die Verknüpfung, dann die PDFs – so sieht entweder diese Prüfung die fehlende Verknüpfung oder das Entfernen die neue PDF.
  if (!(await c.db.prepare("SELECT 1 AS x FROM fb_sheets WHERE lesson_id=?1 AND code=?2").bind(lessonId, code).first())) {
    await c.env.FILES.delete(fileKey(lessonId, id));
    await c.db.prepare("DELETE FROM files WHERE id=?1").bind(id).run();
    throw new HttpError(404, "not_found", "Dieses Feibeitsblatt ist mit der Sitzung nicht mehr verknüpft.");
  }
  const replaced = await deleteNotfallFiles(c, lessonId, code, id);
  // kam gleichzeitig eine neuere PDF desselben Blattes an (zweites Gerät), hat sie diese ersetzt: dann gilt die neuere
  const own = await fileRowStmt(c.db, id).first();
  if (own) return json({ ok: true, file: fileOut(own), replaced });
  const newest = await c.db.prepare("SELECT * FROM files WHERE lesson_id=?1 AND fb_code=?2 AND area<>'archive' ORDER BY rowid DESC LIMIT 1").bind(lessonId, code).first();
  if (!newest) throw new HttpError(404, "not_found", "Dieses Feibeitsblatt ist mit der Sitzung nicht mehr verknüpft.");
  return json({ ok: true, file: fileOut(newest), replaced, superseded: true });
}
export async function insertTextMaterial(db, lessonId, area, title, text, source, now) {
  if (!AREAS.has(area)) throw bad("Bitte den Bereich wählen (für Schüler:innen oder nur für die Lehrkraft).");
  const t = cleanText(text, LIMITS.textMaterial).trim();
  if (!t) throw bad("Das Material ist leer.");
  const id = randomId(8), name = cleanLine(title, 200) || "Material";
  await db.prepare("INSERT INTO files(id, lesson_id, area, kind, name, mime, size, text, status, source, created_at, updated_at) VALUES(?1, ?2, ?3, 'text', ?4, 'text/markdown', ?5, ?6, 'ready', ?7, ?8, ?8)")
    .bind(id, lessonId, area, name, new TextEncoder().encode(t).length, t, source, now).run();
  return getFile(db, id);
}
/* ---------- Druckliste „Von der Lehrkraft auszudrucken“ (area = 'print'): nur PDF in A4 (der Browser rechnet andere Formate vorher um) ----------
 * Name beim Herunterladen „28x - sw - beidseitig - PoWi8 - Name.pdf“ (printNameOf, Kurs der Sitzung – Nachtrag 32); ohne Angabe gilt die Schülerzahl laut Kurseinstellungen, sonst die zuletzt verwendete
 * Anzahl dieser Klasse (ihr Eintrag im Schuljahr der Sitzung; hat die Sitzung keinen, ihre Klasse) – sonst 1 –, beidseitig, schwarz-weiß. */
async function lastCopies(db, lessonId) {
  const r = await db.prepare("SELECT f.print_copies AS n FROM files f JOIN lessons l ON l.id = f.lesson_id WHERE f.area='print' AND f.print_copies IS NOT NULL " +
    "AND CASE WHEN (SELECT course_id FROM lessons WHERE id=?1) IS NULL THEN l.klass = (SELECT klass FROM lessons WHERE id=?1) ELSE l.course_id = (SELECT course_id FROM lessons WHERE id=?1) END ORDER BY f.created_at DESC LIMIT 1").bind(lessonId).first();
  return (r && r.n) || 1;
}
// Standard: Schülerzahl laut Kurseinstellungen, sonst die zuletzt verwendete Anzahl dieser Klasse
const defaultCopies = async (db, lessonId) => (await courseClassSize(db, lessonId)) || (await lastCopies(db, lessonId));
const boolParam = (v, dflt) => (v === "1" || v === "true" ? 1 : v === "0" || v === "false" ? 0 : dflt);
export async function routePrintUpload(c, lessonId) {
  await requireTeacher(c);
  await materialLesson(c.db, lessonId);
  // eine wieder hochgeladene Druckdatei („23x - sw - einseitig - Reli4 - Titel.pdf“) behält nur ihren Titel – den Druck-Namen baut Unterricks selbst (printTitleOf)
  const u = new URL(c.request.url), name = printTitleOf(cleanLine(u.searchParams.get("name"), 200)) || "Druckvorlage.pdf";
  if (mimeFor(name, c.request.headers.get("content-type")) !== "application/pdf") throw bad("Zum Ausdrucken sind nur PDF-Dateien erlaubt.");
  const len = uploadLength(c, MAX_FILE);
  await checkStorage(c, len);
  const id = randomId(8), key = fileKey(lessonId, id);
  await c.env.FILES.put(key, c.request.body, { httpMetadata: { contentType: "application/pdf" } });
  // wirklich eine PDF? (die ersten Bytes) – sonst gleich wieder weg
  const head = await c.env.FILES.get(key, { range: { offset: 0, length: 5 } });
  if (!head || (await head.text()) !== "%PDF-") { await c.env.FILES.delete(key); throw bad("Diese Datei ist keine PDF-Datei. Zum Ausdrucken sind nur PDF-Dateien erlaubt."); }
  const copies = cleanCopies(u.searchParams.get("copies")) || (await defaultCopies(c.db, lessonId));
  await c.db.prepare("INSERT INTO files(id, lesson_id, area, kind, name, mime, size, status, source, print_copies, print_duplex, print_color, created_at, updated_at) " +
    "VALUES(?1, ?2, 'print', 'file', ?3, 'application/pdf', ?4, 'ready', ?5, ?6, ?7, ?8, ?9, ?9)")
    .bind(id, lessonId, name, len, cleanLine(u.searchParams.get("source"), 40) || "upload", copies, boolParam(u.searchParams.get("duplex"), 1), boolParam(u.searchParams.get("color"), 0), c.now).run();
  return json({ ok: true, file: fileOut(await getFile(c.db, id)) });
}
/* Druckvorlage als Text (Markdown; z. B. von Claude über den Connector) – der Browser erzeugt daraus die A4-PDF */
export async function insertPrintText(db, lessonId, title, text, p, source, now) {
  const t = cleanText(text, LIMITS.textMaterial).trim();
  if (!t) throw bad("Die Druckvorlage ist leer.");
  const id = randomId(8), name = cleanLine(title, 200) || "Druckvorlage";
  const copies = cleanCopies(p.copies) || (await defaultCopies(db, lessonId));
  await db.prepare("INSERT INTO files(id, lesson_id, area, kind, name, mime, size, text, status, source, print_copies, print_duplex, print_color, created_at, updated_at) " +
    "VALUES(?1, ?2, 'print', 'text', ?3, 'text/markdown', ?4, ?5, 'ready', ?6, ?7, ?8, ?9, ?10, ?10)")
    .bind(id, lessonId, name, new TextEncoder().encode(t).length, t, source, copies, p.duplex === false ? 0 : 1, p.color === true ? 1 : 0, now).run();
  return getFile(db, id);
}

/* ---------- Von Claude gestaltetes Material (HTML → PDF, render.js; Wunsch der Lehrkraft vom 11.11.2026) ----------
 * Eine normale PDF-Datei (kind 'file', PDF in R2) mit Claudes Gestaltung in html: status 'pending', bis sie zum ersten Mal gedruckt ist
 * (Schüler:innen sehen sie erst dann); html_at/pdf_at zeigen, ob die PDF zur aktuellen Gestaltung passt (eine geänderte Gestaltung
 * druckt Unterricks neu, bis dahin bleibt die bisherige PDF sichtbar). text = Klartext für die KI-Hilfe im Planungschat. */
export const DESIGN_AREAS = new Set(["student", "teacher", "print"]);
const pdfFileName = (t) => (cleanLine(t, 190).replace(/\.pdf$/i, "").trim() || "Material") + ".pdf";
export const designOutdated = (f) => !!f.html && (!f.pdf_at || (f.html_at || 0) > f.pdf_at);
export function designHtml(raw) {
  const html = cleanDesignHtml(raw);
  if (new TextEncoder().encode(html).length > HTML_MAX) throw bad("Das Material ist zu groß (höchstens 1,5 MB HTML). Bitte Grafiken als SVG statt als eingebettete Fotos anlegen oder das Material aufteilen.");
  // Platzhalter aus get_material gelten nur beim Überarbeiten desselben Materials (file_id) – sonst stünde ein kaputtes Bild in der PDF
  if (html.includes("data:unterricks-bild,")) throw bad("Die Gestaltung enthält Bild-Platzhalter („data:unterricks-bild,n“) aus get_material. Die gelten nur beim Überarbeiten desselben Materials mit seiner file_id – sonst die Bilder bitte wieder vollständig einbetten.");
  return html;
}
/* neu anlegen (fileId fehlt) oder die Gestaltung eines vorhandenen Materials dieser Sitzung ersetzen */
/* gsPrint: Grundschule – ein Arbeitsblatt der Kinder (area student) mit Anzahl steht zusätzlich auf der Druckliste */
/* cards: Bildkarten der Grundschule ({v, texts, share, rev}, nur über cards.js saveCardSet) – zwischen Bildkarten und anderem Material wird nie gewechselt;
   cardPrint: neue Bildkarten mit den Druckangaben aus print auf die Druckliste (Nachtrag 31). Beim Ersetzen einer Gestaltung (fileId) bleiben die Druckangaben
   von Bildkarten, wie die Lehrkraft sie eingestellt hat (auch „nicht auf der Liste“) – der Zweig für Druckangaben gilt nur für area print bzw. GS student. */
// release: Musterlösung einer Selbstlern-Phase (Nachtrag 63, SOLUTION_RELEASE) – nur beim Anlegen; beim Überarbeiten bleibt die Kennzeichnung, wie sie ist
export async function saveDesign(c, lessonId, { area, title, html, print = {}, source = "claude", fileId = null, gsPrint = false, cards = null, cardPrint = false, release = null }) {
  if (fileId) {
    const f = await getFile(c.db, fileId);
    if (f.lesson_id !== lessonId || f.html == null) throw bad("file_id gehört zu keinem gestalteten Material dieser Sitzung (siehe get_lesson).");
    if ((f.cards != null) !== !!cards) throw bad(f.cards != null ? "Diese file_id gehört zu Bildkarten – ändere sie mit add_picture_cards." : "Diese file_id gehört zu keinen Bildkarten – ein Material lässt sich nicht in Bildkarten umwandeln (bitte neu anlegen).");
    if (f.area === "archive") throw bad("Dieses Material gehört zur archivierten ursprünglichen Planung (Selbstlern-Phase bzw. Vertretung) und lässt sich erst nach „Wiederherstellen“ in der Sitzung wieder ändern.");
    if (area && area !== f.area && (area === "print" || f.area === "print")) throw bad("Ein Material lässt sich nicht zwischen Druckliste und Material der Sitzung verschieben – bitte neu anlegen.");
    const h = designHtml(keepImages(html, f.html)), at = Math.max(c.now, (f.pdf_at || 0) + 1, (f.html_at || 0) + 1);
    const sets = ["html=?2", "html_at=?3", "text=?4", "render_error=NULL", "updated_at=?5"], args = [fileId, h, at, htmlText(h), c.now];
    if (title) { args.push(pdfFileName(title)); sets.push("name=?" + args.length); }
    if (cards) { args.push(JSON.stringify(cards)); sets.push("cards=?" + args.length); area = ""; }
    if (area && area !== f.area) {
      args.push(area); sets.push("area=?" + args.length);
      // für Schüler:innen erst mit der neuen PDF (die bisherige war nur für die Lehrkraft gedacht)
      if (area === "student") sets.push("status='pending'");
    }
    if (f.area === "print" || (gsPrint && (area || f.area) === "student" && (cleanCopies(print.copies) || f.print_copies != null))) {
      const n = cleanCopies(print.copies); if (n) { args.push(n); sets.push("print_copies=?" + args.length); }
      if (typeof print.duplex === "boolean") { args.push(print.duplex ? 1 : 0); sets.push("print_duplex=?" + args.length); }
      if (typeof print.color === "boolean") { args.push(print.color ? 1 : 0); sets.push("print_color=?" + args.length); }
    }
    await c.db.prepare("UPDATE files SET " + sets.join(", ") + " WHERE id=?1").bind(...args).run();
    return getFile(c.db, fileId);
  }
  if (!DESIGN_AREAS.has(area)) throw bad("Bitte den Bereich wählen: für Schüler:innen, nur für die Lehrkraft oder zum Ausdrucken.");
  const h = designHtml(html), id = randomId(8);
  const copies = area === "print" ? cleanCopies(print.copies) || (await defaultCopies(c.db, lessonId)) : gsPrint && area === "student" ? cleanCopies(print.copies)
    : cards && cardPrint ? cleanCopies(print.copies) || 1 : null;   // Bildkarten: nie die Schülerzahl, immer die übergebene Anzahl (1)
  const printed = area === "print" || !!copies;
  // die Kennzeichnung als Musterlösung in derselben Anweisung – nie einen Augenblick ohne sie in der Sitzung
  await c.db.prepare("INSERT INTO files(id, lesson_id, area, kind, name, mime, size, text, status, source, html, html_at, print_copies, print_duplex, print_color, cards, release_after, created_at, updated_at) " +
    "VALUES(?1, ?2, ?3, 'file', ?4, 'application/pdf', 0, ?5, 'pending', ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?8, ?8)")
    .bind(id, lessonId, area, pdfFileName(title), htmlText(h), source, h, c.now, copies, printed ? (print.duplex === false ? 0 : 1) : null, printed ? (print.color === true ? 1 : 0) : null, cards ? JSON.stringify(cards) : null,
      release || null).run();
  return getFile(c.db, id);
}
/* Gestaltung drucken (PDF in R2) – Ergebnis die aktuelle Zeile; Fehler des Druckers bleiben in render_error stehen und werden geworfen */
export async function renderDesign(c, fileOrId, { waitMs = 25000 } = {}) {
  const f = typeof fileOrId === "string" ? await getFile(c.db, fileOrId) : fileOrId;
  if (f.html == null) throw bad("Diese Datei ist kein gestaltetes Material.");
  const at = f.html_at || 0;
  let out;
  try { out = await renderPdf(c, f.html, { waitMs }); }
  catch (e) {
    // gemerkt werden nur Ablehnungen des Druckers, bei denen ein neuer Versuch mit derselben Gestaltung nichts ändert – alles andere
    // (ausgelastet, Tageskontingent, nicht eingerichtet, Fehler unterwegs) druckt die Sitzungsseite später selbst nach
    if (e instanceof RenderError && e.renderCode === "failed") {
      try { await c.db.prepare("UPDATE files SET render_error=?2 WHERE id=?1 AND COALESCE(html_at,0)=?3").bind(f.id, e.message, at).run(); } catch {}
    }
    throw e instanceof HttpError ? e : new RenderError("busy", "Der PDF-Druck ist gerade fehlgeschlagen – Unterricks versucht es erneut.", 20);
  }
  await checkStorage(c, Math.max(0, out.bytes.length - (f.size || 0)));
  // inzwischen neu gestaltet oder schon von einem anderen Auftrag gedruckt? Dann diese (ältere) PDF nicht über die neuere legen
  const now = await c.db.prepare("SELECT html_at, pdf_at FROM files WHERE id=?1").bind(f.id).first();
  if (!now) throw new HttpError(404, "not_found", "Das Material wurde inzwischen gelöscht.");
  if ((now.html_at || 0) !== at || (now.pdf_at || 0) >= at) {
    const cur = await fileRowStmt(c.db, f.id).first();
    return { file: cur, pages: cur.pages || out.pages, bytes: cur.size || out.bytes.length, current: (now.html_at || 0) === at };
  }
  const key = fileKey(f.lesson_id, f.id);
  await c.env.FILES.put(key, out.bytes, { httpMetadata: { contentType: "application/pdf" } });
  const done = await c.db.prepare("UPDATE files SET status='ready', size=?2, pages=?3, pdf_at=?4, render_error=NULL, updated_at=?5 WHERE id=?1 AND COALESCE(html_at,0)=?4")
    .bind(f.id, out.bytes.length, out.pages || null, at, Date.now()).run();
  const cur = await fileRowStmt(c.db, f.id).first();
  if (!cur) { await c.env.FILES.delete(key); throw new HttpError(404, "not_found", "Das Material wurde inzwischen gelöscht."); }
  return { file: cur, pages: out.pages, bytes: out.bytes.length, current: !!(done.meta && done.meta.changes) };
}
/* Lehrkraft: (erneut) drucken – Sitzungsseite und Druckliste rufen das für ausstehende Materialien selbst auf */
export async function routeFileRender(c, fileId) {
  await requireTeacher(c);
  const f = await getFile(c.db, fileId);
  if (f.html == null) throw bad("Diese Datei ist kein gestaltetes Material.");
  const body = await readJson(c.request, 2000).catch(() => ({}));
  if (!designOutdated(f) && f.status === "ready" && !(body && body.force)) return json({ ok: true, file: fileOut(f), rendered: false });
  const r = await renderDesign(c, f, { waitMs: 25000 });
  return json({ ok: true, file: fileOut(r.file), rendered: true });
}

/* Lehrkraft: gestaltetes Material ohne PDF anlegen (Laden einer gesicherten Sitzung, deren PDF noch nicht gedruckt war) – druckt die Sitzungsseite */
export async function routeDesignCreate(c, lessonId) {
  await requireTeacher(c);
  await materialLesson(c.db, lessonId);
  const body = await readJson(c.request, 3_200_000);
  const f = await saveDesign(c, lessonId, { area: body.area, title: body.title, html: body.html, print: body.print && typeof body.print === "object" ? body.print : {}, source: cleanLine(body.source, 40) || "uebernommen" });
  return json({ ok: true, file: fileOut(f) });
}
/* Verbrauch des Druckers heute und Materialien, die noch (neu) gedruckt werden müssen – die Startseite der Lehrkraft druckt sie nach,
   auch wenn ihre Sitzung gerade niemand geöffnet hat (z. B. Vertretungsmaterial nach dem Bestätigen, Material von Claude bei vollem Drucker) */
const PENDING_SQL = "SELECT id, lesson_id, name, area, status, html_at, pdf_at FROM files WHERE html IS NOT NULL AND area<>'archive' AND render_error IS NULL " +
  "AND (pdf_at IS NULL OR COALESCE(html_at,0) > pdf_at) ORDER BY updated_at LIMIT ?1";
/* Ausstehende Gestaltungen ohne offene Lehrkraft-Seite nachdrucken (Auftrag „nachdrucken“ der Laufzeit, Paket 1.H4 C): dieselbe Auswahl wie routeRenderUsage,
   nacheinander, höchstens max je Lauf; bricht beim ersten „besetzt/nicht eingerichtet“ ab (der nächste Lauf versucht es erneut). → {printed, pending} */
export async function printPendingDesigns(env, { max = 5, now = Date.now() } = {}) {
  if (!printerConfigured(env)) return { printed: 0, pending: 0, skipped: true };
  await ensureSchema(env.DB);
  const c = { db: env.DB, env, now };
  const rows = (await c.db.prepare(PENDING_SQL).bind(40).all()).results || [];
  let printed = 0, lastErr = null;
  for (const f of rows.slice(0, max)) {
    try { await renderDesign({ ...c, now: Date.now() }, f.id, { waitMs: 25000 }); printed++; }
    catch (e) { lastErr = e; if (!(e instanceof RenderError) || e.renderCode !== "failed") break; }   // „abgelehnt“ steht in render_error – weiter mit dem Nächsten
  }
  if (lastErr && !printed) throw lastErr;
  return { printed, pending: Math.max(0, rows.length - printed) };
}
export async function routeRenderUsage(c) {
  await requireTeacher(c);
  const r = await c.db.prepare(PENDING_SQL).bind(40).all();
  const pending = (r.results || []).map((f) => ({ id: f.id, lessonId: f.lesson_id, name: f.name, area: f.area, status: f.status, design: { outdated: true, error: null, htmlAt: f.html_at || null, pdfAt: f.pdf_at || null } }));
  return json({ ok: true, usage: await renderUsage(c.db, c.now, hasBrowser(c.env)), configured: printerConfigured(c.env), pending });
}
/* Claudes Gestaltung lesen (Sicherung der Sitzung; mit short=1 eingebettete Bilder als Platzhalter) */
export async function routeFileHtml(c, fileId) {
  await requireTeacher(c);
  const f = await getFile(c.db, fileId);
  if (f.html == null) throw new HttpError(404, "not_found", "Diese Datei ist kein gestaltetes Material.");
  const short = new URL(c.request.url).searchParams.get("short") === "1";
  return json({ ok: true, html: short ? shortImages(f.html) : f.html, htmlAt: f.html_at || null, pdfAt: f.pdf_at || null });
}

/* ---------- Links zu Internetseiten als Material (kind = 'link': Titel in name, Adresse in text) ---------- */
export async function insertLink(db, lessonId, area, title, url, source, now) {
  if (!AREAS.has(area)) throw bad("Bitte den Bereich wählen (für Schüler:innen oder nur für die Lehrkraft).");
  const href = cleanWebUrl(url);
  if (!href) throw bad("Bitte eine gültige Internetadresse eingeben (beginnend mit https://).");
  const id = randomId(8), name = cleanLine(title, 200) || new URL(href).hostname;
  await db.prepare("INSERT INTO files(id, lesson_id, area, kind, name, mime, size, text, status, source, created_at, updated_at) VALUES(?1, ?2, ?3, 'link', ?4, 'text/uri-list', 0, ?5, 'ready', ?6, ?7, ?7)")
    .bind(id, lessonId, area, name, href, source, now).run();
  return getFile(db, id);
}
export async function routeLinkCreate(c, lessonId) {
  await requireTeacher(c);
  await materialLesson(c.db, lessonId);
  const body = await readJson(c.request, 10000);
  return json({ ok: true, file: fileOut(await insertLink(c.db, lessonId, body.area, body.title, body.url, cleanLine(body.source, 40) || "lehrkraft", c.now)) });
}
export async function routeTextCreate(c, lessonId) {
  await requireTeacher(c);
  await materialLesson(c.db, lessonId);
  const body = await readJson(c.request, 600000);
  const f = await insertTextMaterial(c.db, lessonId, body.area, body.title, body.text, cleanLine(body.source, 40) || "chat", c.now);
  return json({ ok: true, file: fileOut(f) });
}
export async function routeFilePatch(c, fileId) {
  await requireTeacher(c);
  const f = await getFile(c.db, fileId);
  const body = await readJson(c.request, 3_200_000);
  const sets = [], args = [];
  // Anmerkungs-PDF (Nachtrag 20): bleibt „nur für die Lehrkraft“ – nie für Schüler:innen, keine Gestaltung
  if (f.notes_of && (body.area !== undefined || body.html !== undefined)) throw bad("Die Präsentation mit Anmerkungen ist nur für die Lehrkraft – sie lässt sich nicht verschieben oder umgestalten.");
  // „Inhalte dieser Sitzung“ (Nachtrag 65): entsteht aus den Phasentexten – nie von Hand umbenennen, verschieben oder umgestalten
  if (f.source === CONTENTS_SOURCE) throw bad(CONTENTS_OWN);
  if (body.area !== undefined) {
    if (f.area === "presentation" || f.area === "print" || f.cards != null || !AREAS.has(body.area)) throw bad("Ungültiger Bereich.");
    args.push(body.area); sets.push("area=?" + (args.length + 1));
  }
  if (body.name !== undefined) { const n = cleanLine(body.name, 200); if (!n) throw bad("Der Name darf nicht leer sein."); args.push(n); sets.push("name=?" + (args.length + 1)); }
  if (body.copies !== undefined || body.duplex !== undefined || body.color !== undefined) {
    // Grundschule: PDFs der Kinder stehen mit einer Anzahl zusätzlich auf der Druckliste (copies: null nimmt sie wieder herunter)
    const gsStudent = f.area === "student" && f.kind === "file" && f.mime === "application/pdf" && (await c.db.prepare("SELECT subject FROM lessons WHERE id=?1").bind(f.lesson_id).first() || {}).subject === GS_SUBJECT;
    // Bildkarten (nur Grundschule, Nachtrag 31): ebenso – herunternehmen löscht nichts und ändert die Elternansicht nicht; wieder aufnehmen ohne Angaben = 1x, einseitig, farbig
    const cardSet = f.cards != null && f.area === "teacher" && f.kind === "file";
    if (f.area !== "print" && !gsStudent && !cardSet) throw bad("Anzahl, beidseitig und Farbe gibt es nur bei Dateien zum Ausdrucken.");
    if ((gsStudent || cardSet) && body.copies === null) sets.push("print_copies=NULL", "print_duplex=NULL", "print_color=NULL");
    else {
      if (body.copies !== undefined) { const n = cleanCopies(body.copies); if (!n) throw bad("Bitte eine Anzahl zwischen 1 und 500 angeben."); args.push(n); sets.push("print_copies=?" + (args.length + 1)); }
      if ((gsStudent || cardSet) && body.copies === undefined && f.print_copies == null) throw bad("Bitte zuerst die Anzahl der Ausdrucke angeben.");
      if (body.duplex !== undefined) { args.push(body.duplex ? 1 : 0); sets.push("print_duplex=?" + (args.length + 1)); }
      else if (cardSet && f.print_copies == null) sets.push("print_duplex=" + (CARD_PRINT.duplex ? 1 : 0));
      if (body.color !== undefined) { args.push(body.color ? 1 : 0); sets.push("print_color=?" + (args.length + 1)); }
      else if (cardSet && f.print_copies == null) sets.push("print_color=" + (CARD_PRINT.color ? 1 : 0));
    }
  }
  if (body.url !== undefined) {
    if (f.kind !== "link") throw bad("Nur bei Links lässt sich die Adresse ändern.");
    const href = cleanWebUrl(body.url); if (!href) throw bad("Bitte eine gültige Internetadresse eingeben (beginnend mit https://).");
    args.push(href); sets.push("text=?" + (args.length + 1));
  }
  if (body.text !== undefined) {
    if (f.kind !== "text") throw bad("Nur Text-Material lässt sich bearbeiten.");
    const t = cleanText(body.text, LIMITS.textMaterial).trim(); if (!t) throw bad("Das Material ist leer.");
    args.push(t); sets.push("text=?" + (args.length + 1)); args.push(new TextEncoder().encode(t).length); sets.push("size=?" + (args.length + 1));
  }
  // Claudes Gestaltung anhängen bzw. ersetzen (z. B. beim Laden einer gesicherten Sitzung: rendered = die hochgeladene PDF ist schon ihr Druck)
  if (body.html !== undefined) {
    if (f.kind !== "file" || f.mime !== "application/pdf" || f.area === "presentation" || f.area === "archive" || (f.cards != null && f.html == null)) throw bad("Eine Gestaltung gibt es nur bei PDF-Material der Sitzung.");
    const hh = designHtml(keepImages(body.html, f.html)), at = Math.max(c.now, (f.pdf_at || 0) + 1, (f.html_at || 0) + 1);
    args.push(hh); sets.push("html=?" + (args.length + 1)); args.push(htmlText(hh)); sets.push("text=?" + (args.length + 1));
    args.push(at); sets.push("html_at=?" + (args.length + 1)); sets.push("render_error=NULL");
    if (body.rendered === true && f.status === "ready") { args.push(at); sets.push("pdf_at=?" + (args.length + 1)); }
  }
  if (!sets.length) return json({ ok: true, file: fileOut(f) });
  args.push(c.now); sets.push("updated_at=?" + (args.length + 1));
  await c.db.prepare("UPDATE files SET " + sets.join(", ") + " WHERE id=?1").bind(fileId, ...args).run();
  return json({ ok: true, file: fileOut(await getFile(c.db, fileId)) });
}
/* „Jetzt freigeben“ (Nachtrag 63): die Musterlösung einer Selbstlern-Phase sofort für die Schüler:innen freigeben – statt erst zum Beginn der nächsten Sitzung
   (z. B. wenn es noch keine folgende Sitzung gibt). Einmal freigegeben bleibt sie es; erneut aufgerufen ändert sich nichts. */
export async function routeFileRelease(c, fileId) {
  await requireTeacher(c);
  const f = await getFile(c.db, fileId);
  if (!f.release_after) throw bad("Diese Datei ist keine Musterlösung einer Selbstlern-Phase – sie braucht keine Freigabe.");
  if (f.released_at == null) await c.db.prepare("UPDATE files SET released_at=?2, updated_at=?2 WHERE id=?1 AND released_at IS NULL").bind(fileId, c.now).run();
  return json({ ok: true, file: fileOut(await getFile(c.db, fileId)) });
}
export async function routeFileDelete(c, fileId) {
  await requireTeacher(c);
  const f = await getFile(c.db, fileId);
  if (f.source === CONTENTS_SOURCE) throw bad(CONTENTS_OWN);   // Nachtrag 65: entstünde beim nächsten Abgleich ohnehin neu
  await deleteFileObjects(c, f);
  if (f.area === "presentation") await stopLive(c, f.lesson_id, f.id);
  return json({ ok: true });
}
/* Ergebnisse der Umfragen einer Präsentation entfernen (sie wurde gelöscht bzw. ersetzt, stopLive) – das Durable Object räumt über /reset?pollsFile */
async function dropFilePollResults(db, lessonId, fileId) {
  const row = await db.prepare("SELECT polls FROM lessons WHERE id=?1").bind(lessonId).first();
  if (!row || !row.polls) return;
  const next = pollResultsDrop(row.polls, { fileId });
  if (next !== row.polls) await db.prepare("UPDATE lessons SET polls=?2 WHERE id=?1").bind(lessonId, next).run();
}
/* … ebenso die Ergebnisse der Wortwolken und Textbündel (Nachtrag 54, lessons.collects) – das Durable Object räumt seine Einträge über dieselbe Nachricht. Bedingt
   geschrieben (updateCollectResults): schließt das Objekt gleichzeitig eine Sammlung einer anderen Präsentation ab, bliebe ihr Ergebnis sonst nicht stehen */
async function dropFileCollectResults(db, lessonId, fileId) {
  await updateCollectResults(db, lessonId, (raw) => collectResultsDrop(raw, { fileId }));
}
// fileId = die gelöschte bzw. ersetzte Präsentation: ihre Umfragen (Zählung im Durable Object, Ergebnisse in lessons.polls) verschwinden mit ihr (Nachtrag 46),
// ebenso ihre Wortwolken und Textbündel (Nachtrag 54) und ihre freigeschalteten Argumentationswippen samt Plenums-Argumenten (Nachtrag 70 – die Wippen auf den Geräten
// der Schüler:innen bleiben dort)
async function stopLive(c, lessonId, fileId = null) {
  // erst die Ergebnisse aus D1, dann das Durable Object: seine Nachricht lässt die Seiten der Schüler:innen ihre Daten neu laden
  if (fileId) {
    try { await dropFilePollResults(c.db, lessonId, fileId); } catch {}
    try { await dropFileCollectResults(c.db, lessonId, fileId); } catch {}
    try { await updateWippeUnlocks(c.db, lessonId, (raw) => unlockedDrop(raw, fileId)); } catch {}
    try { await c.db.prepare("DELETE FROM wippe_shares WHERE lesson_id=?1 AND k LIKE ?2").bind(lessonId, fileId + ":%").run(); } catch {}
  }
  try { await c.env.LIVE.get(c.env.LIVE.idFromName(lessonId)).fetch("https://live/reset" + (fileId ? "?pollsFile=" + fileId : ""), { method: "POST" }); } catch {}
}

/* ---------- Präsentation (nur PDF; die Folienbilder rendert der Browser der Lehrkraft mit PDF.js) ---------- */
export async function routePresentationUpload(c, lessonId) {
  await requireTeacher(c);
  await materialLesson(c.db, lessonId);
  const u = new URL(c.request.url);
  const name = cleanLine(u.searchParams.get("name"), 200) || "Präsentation.pdf";
  const mime = mimeFor(name, c.request.headers.get("content-type"));
  if (mime !== "application/pdf") throw bad("Bitte die Präsentation als PDF-Datei hochladen (in PowerPoint: Datei → Speichern unter → PDF).");
  const len = uploadLength(c, MAX_FILE);
  await checkStorage(c, len);
  const old = await c.db.prepare("SELECT * FROM files WHERE lesson_id=?1 AND area='presentation'").bind(lessonId).all();
  for (const f of old.results || []) await deleteFileObjects(c, f);
  if ((old.results || []).length) {
    await stopLive(c, lessonId, old.results[0].id);
    for (const f of old.results.slice(1)) { try { await dropFilePollResults(c.db, lessonId, f.id); } catch {} try { await dropFileCollectResults(c.db, lessonId, f.id); } catch {} }
  }
  const id = randomId(8);
  await c.env.FILES.put(fileKey(lessonId, id), c.request.body, { httpMetadata: { contentType: "application/pdf" } });
  await c.db.prepare("INSERT INTO files(id, lesson_id, area, kind, name, mime, size, status, source, created_at, updated_at) VALUES(?1, ?2, 'presentation', 'file', ?3, 'application/pdf', ?4, 'processing', 'upload', ?5, ?5)")
    .bind(id, lessonId, name, len, c.now).run();
  return json({ ok: true, file: fileOut(await getFile(c.db, id)) });
}
export async function routeSlideUpload(c, fileId, nRaw) {
  await requireTeacher(c);
  // nur die nötigen Spalten (gestaltete Bildkarten tragen bis 1,6 MB HTML – je Kartenbild gelesen kostete das CPU)
  if (!isId(fileId)) throw new HttpError(404, "not_found", "Datei nicht gefunden.");
  const f = await c.db.prepare("SELECT id, lesson_id, area, cards, pdf_at, created_at FROM files WHERE id=?1").bind(fileId).first();
  if (!f) throw new HttpError(404, "not_found", "Datei nicht gefunden.");
  const n = Number(nRaw), cards = f.cards != null;   // auch Kartenbilder der Bildkarten (Grundschule)
  if (f.area !== "presentation" && !cards) throw bad("Keine Präsentation.");
  if (cards && (!Number.isInteger(n) || n < 1 || n > MAX_CARDS)) throw bad("Ungültige Kartennummer (höchstens " + MAX_CARDS + " Bildkarten).");
  // Bilder einer älteren Fassung der Bildkarten (anderer Tab, inzwischen neu gestaltet) überschreiben nie die der neueren
  const v = new URL(c.request.url).searchParams.get("v");
  if (cards && v != null && Number(v) !== cardVersion(f)) throw new HttpError(409, "stale", "Die Bildkarten wurden inzwischen neu gestaltet – die Bilder werden neu erstellt.");
  if (!Number.isInteger(n) || n < 1 || n > MAX_SLIDES) throw bad("Ungültige Foliennummer (höchstens " + MAX_SLIDES + " Folien).");
  const len = uploadLength(c, MAX_SLIDE);
  const type = String(c.request.headers.get("content-type") || "").toLowerCase();
  if (!/^image\/(jpeg|webp|png)$/.test(type)) throw bad("Folienbilder müssen JPEG, WebP oder PNG sein.");
  await checkStorage(c, len);
  const u = new URL(c.request.url);
  await c.env.FILES.put(slideKey(f.lesson_id, f.id, n), c.request.body, { httpMetadata: { contentType: type } });
  await c.db.prepare("INSERT INTO slides(file_id, n, size, w, h) VALUES(?1, ?2, ?3, ?4, ?5) ON CONFLICT(file_id, n) DO UPDATE SET size=excluded.size, w=excluded.w, h=excluded.h")
    .bind(f.id, n, len, Number(u.searchParams.get("w")) || null, Number(u.searchParams.get("h")) || null).run();
  return json({ ok: true });
}
export async function routePresentationReady(c, fileId) {
  await requireTeacher(c);
  const f = await getFile(c.db, fileId);
  const body = await readJson(c.request, 1_500_000);   // samt Platzhalterfolien (≤ 60 × 3 Zeilen × 160 Zeichen) und Notizen (≤ 200 000 Zeichen)
  const pages = Number(body.pages);
  if (f.area !== "presentation" || !Number.isInteger(pages) || pages < 1 || pages > MAX_SLIDES) throw bad("Ungültige Folienzahl.");
  const r = await c.db.prepare("SELECT COUNT(*) AS n FROM slides WHERE file_id=?1 AND n BETWEEN 1 AND ?2").bind(f.id, pages).first();
  if (((r || {}).n || 0) !== pages) throw bad("Es fehlen noch Folienbilder (" + ((r || {}).n || 0) + " von " + pages + "). Bitte erneut hochladen.");
  const cs = cleanCodeSlides(body.codeSlides, pages);   // Platzhalterfolien für die Codefolie (erkannt im Browser)
  // Notizen der Lehrkraft (Nachtrag 20): aus dem Anhang der PDF bzw. der Sitzungsdatei, geprüft wie jede Änderung; clean = die PDF trägt Anhänge
  // bzw. Notiz-Anmerkungen – Schüler:innen bekommen dann nur die bereinigte Fassung (fehlt sie, clean_size 0: vorerst gar keine PDF); einmal gesetzt,
  // bleibt das bestehen (ein erneutes …/ready ohne clean hebt es nie auf)
  const notes = body.notes === undefined ? null : cleanSlideNotes(body.notes, pages);
  const prev = notesData(f);
  const notesJson = notes === null ? f.notes ?? null : notes.length || prev.rev ? JSON.stringify({ v: 1, rev: prev.rev + 1, slides: notes }) : null;
  // Phasen der Folien (Nachtrag 34): phases = aus der PDF gelesen, phasesHand = von der Lehrkraft zugeordnet (aus einer Sitzungsdatei bzw. Sicherung);
  // je Folie eine Ganzzahl 1–99 oder null, genau so viele wie Folien. Fehlen beide (ältere offene Seite), bleibt die Spalte, wie sie ist
  const phasesJson = body.phases === undefined && body.phasesHand === undefined ? f.slide_phases ?? null
    : phasesStore({ pdf: checkPhases(body.phases, pages), hand: checkPhases(body.phasesHand, pages), auto: null });
  // Videofolien (Nachtrag 38): videos = aus der PDF erkannt, videosHand = von der Lehrkraft festgelegt (Sitzungsdatei bzw. Sicherung); fehlen beide, bleibt die Spalte
  const videosJson = body.videos === undefined && body.videosHand === undefined ? f.video_slides ?? null
    : videoSlidesStore({ pdf: checkVideos(body.videos, pages), hand: body.videosHand === undefined || body.videosHand === null ? null : checkVideos(body.videosHand, pages, true) });
  // Umfragefolien (Nachtrag 46): polls = aus der PDF erkannt, pollsHand = von der Lehrkraft festgelegt (Sitzungsdatei bzw. Sicherung); fehlen beide, bleibt die Spalte
  const pollsJson = body.polls === undefined && body.pollsHand === undefined ? f.poll_slides ?? null
    : pollSlidesStore({ pdf: checkPolls(body.polls, pages), hand: body.pollsHand === undefined || body.pollsHand === null ? null : checkPolls(body.pollsHand, pages, true) });
  // Wortwolken- und Textbündelfolien (Nachtrag 54): ebenso – collects = aus der PDF erkannt, collectsHand = von der Lehrkraft festgelegt; fehlen beide, bleibt die Spalte
  const collectsJson = body.collects === undefined && body.collectsHand === undefined ? f.collect_slides ?? null
    : collectSlidesStore({ pdf: checkCollects(body.collects, pages), hand: body.collectsHand === undefined || body.collectsHand === null ? null : checkCollects(body.collectsHand, pages, true) });
  // Wippe- und Plenums-Folien (Nachtrag 70): ebenso – wippes = aus der PDF erkannt, wippesHand = von der Lehrkraft festgelegt; fehlen beide, bleibt die Spalte
  const wippesJson = body.wippes === undefined && body.wippesHand === undefined ? f.wippe_slides ?? null
    : wippeSlidesStore({ pdf: checkWippes(body.wippes, pages), hand: body.wippesHand === undefined || body.wippesHand === null ? null : checkWippes(body.wippesHand, pages, true) });
  // Sicherungsfolien (Nachtrag 64): aus der unsichtbaren Zeile „Unterricks-Sicherung: Foto x y b h“ – nachsichtig (Ungültiges entfällt, eine ungültige Fläche wird zur
  // Rückfall-Fläche); fehlt das Feld (ältere offene Seite), bleibt die Spalte. Fotos bleiben, wie sie sind (sie gehören zu dieser Datei)
  const tafelJson = body.tafel === undefined ? f.tafel_slides ?? null : tafelSlidesStore(cleanTafelSlides(body.tafel, pages));
  await c.db.prepare("UPDATE files SET pages=?2, status='ready', code_slides=?4, notes=?5, clean_size=CASE WHEN ?6 THEN COALESCE(clean_size, 0) ELSE clean_size END, slide_phases=?7, video_slides=?8, poll_slides=?9, collect_slides=?10, tafel_slides=?11, wippe_slides=?12, updated_at=?3 WHERE id=?1")
    .bind(f.id, pages, c.now, cs.length ? JSON.stringify(cs) : null, notesJson, body.clean === true ? 1 : 0, phasesJson, videosJson, pollsJson, collectsJson, tafelJson, wippesJson).run();
  return json({ ok: true, file: fileOut(await getFile(c.db, f.id)) });
}
/* Phasen der Folien prüfen (fehlt/null = keine); ungültig → 400 */
function checkPhases(raw, pages) {
  if (raw === undefined || raw === null) return null;
  const v = cleanSlidePhases(raw, pages);
  if (v === undefined) throw bad("Ungültige Phasen der Folien: je Folie eine Zahl von 1 bis " + PHASE_MAX + " oder keine (" + pages + " Einträge).");
  return v;
}
const phasesStore = (o) => (o.pdf || o.hand || o.auto ? JSON.stringify({ v: 1, pdf: o.pdf || null, hand: o.hand || null, auto: o.auto || null }) : null);
/* Videofolien prüfen (Nachtrag 38): aus der PDF gelesen nachsichtig (Ungültiges entfällt, leer = keine), von der Lehrkraft (keep: [] bleibt [] = bewusst keine) streng – ungültig → 400 */
function checkVideos(raw, pages, keep = false) {
  if (raw === undefined || raw === null) return null;
  const v = cleanVideoSlides(raw, pages, keep);
  if (v === undefined) throw bad("Ungültige Videofolien: je Eintrag eine Folie von 1 bis " + pages + " (jede nur einmal), ein YouTube-Video und – falls angegeben – Start vor Ende (höchstens " + VIDEO_LIMITS.slides + ").");
  return keep ? v : v.length ? v : null;
}
/* Umfragefolien prüfen (Nachtrag 46): aus der PDF gelesen nachsichtig (Ungültiges entfällt, leer = keine), von der Lehrkraft (keep: [] bleibt [] = bewusst keine) streng – ungültig → 400 */
function checkPolls(raw, pages, keep = false) {
  if (raw === undefined || raw === null) return null;
  const v = cleanPollSlides(raw, pages, keep);
  if (v === undefined) throw bad("Ungültige Umfragefolien: je Eintrag eine Folie von 1 bis " + pages + " (jede nur einmal), eine Frage (höchstens " + POLL_LIMITS.question + " Zeichen) und " +
    POLL_LIMITS.optionsMin + " bis " + POLL_LIMITS.optionsMax + " verschiedene Antworten (je höchstens " + POLL_LIMITS.option + " Zeichen); höchstens " + POLL_LIMITS.slides + " Umfragen.");
  return keep ? v : v.length ? v : null;
}
/* Wortwolken- und Textbündelfolien prüfen (Nachtrag 54): aus der PDF gelesen nachsichtig, von der Lehrkraft (keep: [] bleibt [] = bewusst keine) streng – ungültig → 400 */
function checkCollects(raw, pages, keep = false) {
  if (raw === undefined || raw === null) return null;
  const v = cleanCollectSlides(raw, pages, keep);
  if (v === undefined) throw bad("Ungültige Wortwolken- bzw. Textbündelfolien: je Eintrag eine Folie von 1 bis " + pages + " (jede nur einmal), die Art (Wortwolke oder Textbündel), eine Fragestellung (höchstens " +
    COLLECT_LIMITS.question + " Zeichen) und die Höchstzahl je Schüler:in (" + COLLECT_LIMITS.maxMin + " bis " + COLLECT_LIMITS.maxMax + "); höchstens " + COLLECT_LIMITS.slides + " solche Folien.");
  return keep ? v : v.length ? v : null;
}
/* Wortwolken- und Textbündelfolien ändern (Nachtrag 54, nur Lehrkraft): hand = Liste der Lehrkraft ([] = keine), null = wieder die aus der PDF. Eine Folie mit
   Umfrage ist erlaubt – beim Zeigen gilt die Umfrage (die Sitzungsseite warnt) */
export async function routeCollectsPut(c, fileId) {
  await requireTeacher(c);
  const f = await getFile(c.db, fileId);
  if (f.area !== "presentation" || f.status !== "ready") throw bad("Die Präsentation ist noch nicht bereit.");
  const body = await readJson(c.request, 60000);
  if (body.hand === undefined) throw bad("Bitte die Wortwolken- und Textbündelfolien angeben.");
  const cur = collectSlidesFileOf(f), hand = body.hand === null ? null : checkCollects(body.hand, f.pages, true);
  await c.db.prepare("UPDATE files SET collect_slides=?2, updated_at=?3 WHERE id=?1").bind(f.id, collectSlidesStore({ pdf: cur.pdf, hand }), c.now).run();
  return json({ ok: true, file: fileOut(await getFile(c.db, f.id)) });
}
/* Wippe- und Plenums-Folien prüfen (Nachtrag 70): aus der PDF gelesen nachsichtig, von der Lehrkraft (keep: [] bleibt [] = bewusst keine) streng – ungültig → 400 */
function checkWippes(raw, pages, keep = false) {
  if (raw === undefined || raw === null) return null;
  const v = cleanWippeSlides(raw, pages, keep);
  if (v === undefined) throw bad("Ungültige Wippe- bzw. Plenums-Folien: je Eintrag eine Folie von 1 bis " + pages + " (jede nur einmal), die Art (Argumentationswippe oder Plenums-Argumente), " +
    "eine Beurteilungsfrage (höchstens " + WIPPE_LIMITS.question + " Zeichen) und bei der Wippe höchstens " + WIPPE_LIMITS.task + " Zeichen Aufgabe; höchstens " + WIPPE_LIMITS.slides + " solche Folien.");
  return keep ? v : v.length ? v : null;
}
/* Wippe- und Plenums-Folien ändern (Nachtrag 70, nur Lehrkraft): hand = Liste der Lehrkraft ([] = keine), null = wieder die aus der PDF. Eine Folie mit Umfrage bzw.
   Sammlung ist erlaubt – beim Zeigen gilt diese (die Sitzungsseite warnt) */
export async function routeWippesPut(c, fileId) {
  await requireTeacher(c);
  const f = await getFile(c.db, fileId);
  if (f.area !== "presentation" || f.status !== "ready") throw bad("Die Präsentation ist noch nicht bereit.");
  const body = await readJson(c.request, 60000);
  if (body.hand === undefined) throw bad("Bitte die Wippe- und Plenums-Folien angeben.");
  const cur = wippeSlidesFileOf(f), hand = body.hand === null ? null : checkWippes(body.hand, f.pages, true);
  await c.db.prepare("UPDATE files SET wippe_slides=?2, updated_at=?3 WHERE id=?1").bind(f.id, wippeSlidesStore({ pdf: cur.pdf, hand }), c.now).run();
  return json({ ok: true, file: fileOut(await getFile(c.db, f.id)) });
}
/* Umfragefolien ändern (Nachtrag 46, nur Lehrkraft): hand = Liste der Lehrkraft ([] = keine Umfragefolien), null = wieder die aus der PDF */
export async function routePollsPut(c, fileId) {
  await requireTeacher(c);
  const f = await getFile(c.db, fileId);
  if (f.area !== "presentation" || f.status !== "ready") throw bad("Die Präsentation ist noch nicht bereit.");
  const body = await readJson(c.request, 60000);
  if (body.hand === undefined) throw bad("Bitte die Umfragefolien angeben.");
  const cur = pollSlidesFileOf(f), hand = body.hand === null ? null : checkPolls(body.hand, f.pages, true);
  await c.db.prepare("UPDATE files SET poll_slides=?2, updated_at=?3 WHERE id=?1").bind(f.id, pollSlidesStore({ pdf: cur.pdf, hand }), c.now).run();
  return json({ ok: true, file: fileOut(await getFile(c.db, f.id)) });
}
/* Videofolien ändern (Nachtrag 38, nur Lehrkraft): hand = Liste der Lehrkraft ([] = keine Videofolien), null = wieder die aus der PDF */
export async function routeVideosPut(c, fileId) {
  await requireTeacher(c);
  const f = await getFile(c.db, fileId);
  if (f.area !== "presentation" || f.status !== "ready") throw bad("Die Präsentation ist noch nicht bereit.");
  const body = await readJson(c.request, 60000);
  if (body.hand === undefined) throw bad("Bitte die Videofolien angeben.");
  const cur = videoSlidesFileOf(f), hand = body.hand === null ? null : checkVideos(body.hand, f.pages, true);
  await c.db.prepare("UPDATE files SET video_slides=?2, updated_at=?3 WHERE id=?1").bind(f.id, videoSlidesStore({ pdf: cur.pdf, hand }), c.now).run();
  return json({ ok: true, file: fileOut(await getFile(c.db, f.id)) });
}
/* Phasen der Folien ändern (Nachtrag 34, nur Lehrkraft): hand = Zuordnung der Lehrkraft (null = wieder die aus der PDF), auto = wo Unterricks zuletzt
   selbst einen Zwischenstopp eingetragen hat ({phase, until} bzw. null) – die Sitzungsseite schreibt es nach dem Markieren der letzten gezeigten Folie.
   Fehlt ein Feld, bleibt es, wie es ist. */
export async function routePhasesPut(c, fileId) {
  await requireTeacher(c);
  const f = await getFile(c.db, fileId);
  if (f.area !== "presentation" || f.status !== "ready") throw bad("Die Präsentation ist noch nicht bereit.");
  const body = await readJson(c.request, 20000);
  const cur = slidePhasesOf(f), next = { ...cur };
  if (body.hand !== undefined) next.hand = checkPhases(body.hand, f.pages);
  if (body.auto !== undefined) {
    const a = body.auto;
    if (a === null) next.auto = null;
    else if (a && Number.isInteger(a.phase) && a.phase >= 1 && a.phase <= PHASE_MAX && (a.until === null || (Number.isInteger(a.until) && a.until >= 1 && a.until <= f.pages))) next.auto = { phase: a.phase, until: a.until };
    else throw bad("Ungültiger Zwischenstopp.");
  }
  await c.db.prepare("UPDATE files SET slide_phases=?2, updated_at=?3 WHERE id=?1").bind(f.id, phasesStore(next), c.now).run();
  return json({ ok: true, file: fileOut(await getFile(c.db, f.id)) });
}
/* Fassung der Präsentation ohne Anhänge und Notiz-Anmerkungen (Nachtrag 20): erzeugt der Browser der Lehrkraft mit pdf-lib (public/pdfcut.js) –
   Schüler:innen bekommen nach der Freigabe nur sie, nie die hochgeladene PDF mit den Notizen */
export async function routeCleanPut(c, fileId) {
  await requireTeacher(c);
  const f = await getFile(c.db, fileId);
  if (f.area !== "presentation") throw bad("Keine Präsentation.");
  if (String(c.request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase() !== "application/pdf") throw bad("Die bereinigte Präsentation muss eine PDF-Datei sein.");
  const len = uploadLength(c, MAX_FILE);
  await checkStorage(c, Math.max(0, len - (f.clean_size || 0)));
  await c.env.FILES.put(cleanKey(f.lesson_id, f.id), c.request.body, { httpMetadata: { contentType: "application/pdf" } });
  await c.db.prepare("UPDATE files SET clean_size=?2, updated_at=?3 WHERE id=?1").bind(f.id, len, c.now).run();
  return json({ ok: true, file: fileOut(await getFile(c.db, f.id)) });
}
/* Notizen der Lehrkraft zu den Folien (Nachtrag 20): nur angemeldet. PUT mit rev (Stand, den die Seite kennt) – hat sich der Stand inzwischen
   geändert, 409 notes_conflict mit dem aktuellen Stand (nie still überschreiben). Leere Notizen löschen die Anmerkungs-PDF. */
async function presentationFile(c, fileId) {
  await requireTeacher(c);
  const f = await getFile(c.db, fileId);
  if (f.area !== "presentation" || f.status !== "ready") throw bad("Die Präsentation ist noch nicht bereit.");
  return f;
}
const notesOut = (f) => { const d = notesData(f); return { notes: d.slides, rev: d.rev, pages: f.pages, codeSlides: codeSlidesOf(f) }; };
export async function routeNotesGet(c, fileId) {
  return json({ ok: true, ...notesOut(await presentationFile(c, fileId)) });
}
export async function deleteAnnotated(c, f, exceptId = "") {
  const r = exceptId
    ? await c.db.prepare("SELECT * FROM files WHERE lesson_id=?1 AND notes_of=?2 AND id<>?3 AND rowid < (SELECT rowid FROM files WHERE id=?3)").bind(f.lesson_id, f.id, exceptId).all()
    : await c.db.prepare("SELECT * FROM files WHERE lesson_id=?1 AND notes_of=?2").bind(f.lesson_id, f.id).all();
  for (const x of r.results || []) await deleteFileObjects(c, x);
  return (r.results || []).map((x) => x.id);
}
export async function routeNotesPut(c, fileId) {
  const f = await presentationFile(c, fileId);
  const body = await readJson(c.request, 1_500_000);
  const base = Number(body.rev), cur = notesData(f);
  if (!Number.isInteger(base) || base < 0) throw bad("Der Stand der Notizen fehlt.");
  const notes = cleanSlideNotes(body.notes, f.pages);
  const rev = cur.rev + 1, j = JSON.stringify({ v: 1, rev, slides: notes });
  // bedingt: nur, wenn noch genau der Stand gilt, den die Seite kennt (zwei Tabs, Sitzungsdatei)
  const r = await c.db.prepare("UPDATE files SET notes=?2, updated_at=?3 WHERE id=?1 AND (CASE WHEN json_valid(notes) THEN COALESCE(json_extract(notes, '$.rev'), 0) ELSE 0 END)=?4")
    .bind(f.id, j, c.now, base).run();
  if (!(r.meta && r.meta.changes)) {
    const now = notesData(await getFile(c.db, f.id));
    throw new HttpError(409, "notes_conflict", "Die Notizen wurden inzwischen an anderer Stelle geändert.", { current: { notes: now.slides, rev: now.rev } });
  }
  const removed = notes.length ? [] : await deleteAnnotated(c, f);
  return json({ ok: true, notes, rev, removed, file: fileOut(await getFile(c.db, f.id)) });
}
/* Anmerkungs-PDF (Nachtrag 20): jede Folie, dahinter ihre Anmerkungsfolie – erzeugt im Browser der Lehrkraft (public/pdfnotes.js), abgelegt unter
   „Material nur für die Lehrkraft“ (area teacher, notes_of = Präsentation); ersetzt die vorige Fassung. ?rev = Stand der Notizen, aus dem sie
   entstand – ist er nicht mehr aktuell, 409 stale (eine neuere Fassung ist unterwegs). */
export async function routeAnnotatedPut(c, fileId) {
  const f = await presentationFile(c, fileId);
  const rev = Number(new URL(c.request.url).searchParams.get("rev")), cur = notesData(f);
  if (!Number.isInteger(rev) || rev !== cur.rev) throw new HttpError(409, "stale", "Die Notizen wurden inzwischen geändert – die Anmerkungs-PDF wird neu erstellt.");
  if (!cur.slides.length) throw bad("Zu dieser Präsentation gibt es keine Notizen.");
  if (String(c.request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase() !== "application/pdf") throw bad("Die Anmerkungs-PDF muss eine PDF-Datei sein.");
  const len = uploadLength(c, MAX_FILE);
  await checkStorage(c, len);
  const id = randomId(8), name = cleanLine(annotatedName(f.name), 200);
  await c.env.FILES.put(fileKey(f.lesson_id, id), c.request.body, { httpMetadata: { contentType: "application/pdf" } });
  await c.db.prepare("INSERT INTO files(id, lesson_id, area, kind, name, mime, size, status, source, notes_of, created_at, updated_at) VALUES(?1, ?2, 'teacher', 'file', ?3, 'application/pdf', ?4, 'ready', 'anmerkungen', ?5, ?6, ?6)")
    .bind(id, f.lesson_id, name, len, f.id, c.now).run();
  // inzwischen gelöscht bzw. ersetzt? Dann gehört die Anmerkungs-PDF zu nichts mehr; sonst die älteren Fassungen entfernen (die neueste bleibt)
  const still = await c.db.prepare("SELECT id FROM files WHERE id=?1 AND area='presentation'").bind(f.id).first();
  if (!still) { await deleteFileObjects(c, await getFile(c.db, id)); throw new HttpError(404, "not_found", "Die Präsentation wurde inzwischen gelöscht."); }
  const removed = await deleteAnnotated(c, f, id);
  return json({ ok: true, file: fileOut(await getFile(c.db, id)), removed });
}
/* Letzte im Unterricht gezeigte Folie: Schüler:innen bekommen nach der Freigabe nur Folie 1 bis hier. Die gekürzte PDF erzeugt der Browser
   der Lehrkraft (pdf-lib, public/pdfcut.js) und lädt sie hier hoch (?until=N); DELETE hebt die Markierung auf. */
export async function routeShownPut(c, fileId) {
  await requireTeacher(c);
  const f = await getFile(c.db, fileId), n = Number(new URL(c.request.url).searchParams.get("until"));
  if (f.area !== "presentation" || f.status !== "ready") throw bad("Die Präsentation ist noch nicht bereit.");
  if (!Number.isInteger(n) || n < 1 || n >= f.pages) throw bad("Bitte eine Folie zwischen 1 und " + Math.max(1, f.pages - 1) + " wählen (bei der letzten Folie sehen Schüler:innen ohnehin alles).");
  if (String(c.request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase() !== "application/pdf") throw bad("Die gekürzte Präsentation muss eine PDF-Datei sein.");
  // trägt die Präsentation Notizen bzw. Anhänge (Nachtrag 20), muss die gekürzte Fassung bereinigt sein – eine ältere, noch offene Seite kürzte ohne
  if (f.clean_size != null && new URL(c.request.url).searchParams.get("clean") !== "1") throw new HttpError(409, "reload", "Bitte laden Sie die Seite neu und markieren Sie die Folie noch einmal.");
  const len = uploadLength(c, MAX_FILE);
  await checkStorage(c, Math.max(0, len - (f.cut_size || 0)));
  await c.env.FILES.put(cutKey(f.lesson_id, f.id), c.request.body, { httpMetadata: { contentType: "application/pdf" } });
  // Nachtrag 44 (Befund der Gegenprüfung): nach der Freigabe der Präsentation nimmt eine neue bzw. verschobene Markierung kein Material zurück, das die
  // Schüler:innen schon sehen – vorher festhalten (reveals nur, wenn etwas festgehalten wurde; die Seite der Lehrkraft übernimmt den Stand)
  const reveals = await keepEndReleases(c, f);
  await c.db.prepare("UPDATE files SET shown_until=?2, cut_size=?3, updated_at=?4 WHERE id=?1").bind(f.id, n, len, c.now).run();
  return json({ ok: true, file: fileOut(await getFile(c.db, f.id)), ...(reveals ? { reveals } : {}) });
}
export async function routeShownDelete(c, fileId) {
  await requireTeacher(c);
  const f = await getFile(c.db, fileId);
  if (f.area !== "presentation") throw bad("Keine Präsentation.");
  await c.env.FILES.delete(cutKey(f.lesson_id, f.id));
  await c.db.prepare("UPDATE files SET shown_until=NULL, cut_size=NULL, updated_at=?2 WHERE id=?1").bind(f.id, c.now).run();
  return json({ ok: true, file: fileOut(await getFile(c.db, f.id)) });
}
export async function routeTeacherSlides(c, fileId) {
  await requireTeacher(c);
  const f = await getFile(c.db, fileId);
  if (f.area !== "presentation" || f.status !== "ready") throw bad("Die Präsentation ist noch nicht bereit.");
  const secret = requireSecret(c.env), urls = [], nd = notesData(f);
  for (let n = 1; n <= f.pages; n++) urls.push(await slideUrl(secret, f.id, n, 12 * 3600e3, c.now));
  // Notizen (Nachtrag 20): nur hier und in …/notes – beide nur für die angemeldete Lehrkraft
  // Fotos vom Tafelbild (Nachtrag 64): Sicherungsfolien und Fotos mit signierten Links (so lange wie die Folienbilder)
  return json({ ok: true, pages: f.pages, urls, codeSlides: codeSlidesOf(f), notes: nd.slides, notesRev: nd.rev, phases: slidePhasesOf(f), videos: videoSlidesFileOf(f), polls: pollSlidesFileOf(f), collects: collectSlidesFileOf(f), wippes: wippeSlidesFileOf(f),
    tafel: await tafelWithUrls(secret, f, 12 * 3600e3, c.now) });
}
export async function slideUrl(secret, fileId, n, ttl, now = Date.now()) {
  const { e, s } = await signLink(secret, ["slide", fileId, n], ttl, now);
  return "/api/slide/" + fileId + "/" + n + "?e=" + e + "&s=" + encodeURIComponent(s);
}
/* Folienfenster der Schüler:innen nach der Sitzung (Nachtrag 19): eigene Signatur (p=st), damit routeSlide beim Ausliefern noch einmal gegen
   die markierte letzte gezeigte Folie prüft – ein gültiger Link jenseits einer inzwischen zurückgesetzten Markierung liefert nichts.
   Ablauf auf Viertelstunden gerundet (15–30 Minuten): wer dieselben Folien erneut anfragt, bekommt dieselben Adressen (Browser-Cache). */
export const STUDENT_SLIDE_WINDOW_MS = 15 * 60e3;
export const studentSlideExp = (now) => (Math.floor(now / STUDENT_SLIDE_WINDOW_MS) + 2) * STUDENT_SLIDE_WINDOW_MS;
export async function studentSlideUrl(secret, fileId, n, exp, now = Date.now()) {
  const { e, s } = await signLink(secret, ["slide", fileId, n, "st"], exp - now, now);
  return "/api/slide/" + fileId + "/" + n + "?p=st&e=" + e + "&s=" + encodeURIComponent(s);
}
// so weit dürfen Schüler:innen nach der Freigabe (bei markierter letzter gezeigter Folie nur bis dorthin – wie die heruntergeladene PDF)
export const studentSlideLimit = (f) => (f.shown_until && f.shown_until < f.pages ? f.shown_until : f.pages);
// variant: "" = die Datei selbst, "cut" (bzw. true) = gekürzte Präsentation, "clean" = Präsentation ohne Notizen/Anhänge (Nachtrag 20),
// "pr" = dieselbe Datei unter ihrem Namen auf der Druckliste („1x - farbig - einseitig - Reli2 - Bildkarten – ….pdf“, Nachtrag 31/32 – auch wo der Browser das
// download-Attribut nicht beachtet, z. B. auf GitHub Pages)
export async function downloadUrl(secret, f, inline, ttl = 10 * 60e3, now = Date.now(), variant = "") {
  const disp = inline && INLINE_SAFE.test(f.mime) ? "i" : "a", p = variant === true ? "cut" : variant === "cut" || variant === "clean" || variant === "pr" ? variant : "";
  const { e, s } = await signLink(secret, p ? ["dl", f.id, disp, p] : ["dl", f.id, disp], ttl, now);
  return "/api/dl/" + f.id + "?d=" + disp + (p ? "&p=" + p : "") + "&e=" + e + "&s=" + encodeURIComponent(s);
}
// Name der gekürzten Präsentation: „BVerfG (Folie 1–12).pdf“
export const cutName = (f) => String(f.name || "Präsentation.pdf").replace(/\.pdf$/i, "") + " (" + slidesUpTo(f.shown_until) + ").pdf";
export async function routeTeacherFileLink(c, fileId) {
  await requireTeacher(c);
  const f = await getFile(c.db, fileId);
  if (f.kind !== "file") throw bad(f.kind === "link" ? "Ein Link wird direkt geöffnet." : "Text-Material wird im Browser als PDF erzeugt.");
  const body = await readJson(c.request, 1000);
  // print: aus der Druckliste – Name wie dort (nur Dateien, die auf der Liste stehen; sonst wie bisher)
  const pr = body.print === true && onPrintList(f);
  // Bildkarten (Nachtrag 31, Prüfung): aus der Druckliste nur die PDF ihrer AKTUELLEN Gestaltung – auch wenn die Seite der Lehrkraft einen älteren Stand
  // zeigt (zweites Fenster, Claude hat inzwischen neu gestaltet); die bisherige PDF zeigt die alten Karten und käme sonst still in die Druckdateien. Seit
  // Nachtrag 31b auch für Bildkarten, die nur auf der Druckliste einer ANDEREN Sitzung stehen (wiederverwendet; ihre eigene Sitzung hat sie womöglich abgewählt)
  if (body.print === true && f.cards != null && f.html != null && (!f.pdf_at || (f.html_at || 0) > f.pdf_at))
    throw new HttpError(409, "cards_not_printed", "Die Bildkarten „" + String(f.name).replace(/\.pdf$/i, "") + "“ sind in ihrer neuen Gestaltung noch nicht als PDF gedruckt – bitte die Seite neu laden, dann druckt Unterricks sie.");
  return json({ ok: true, url: await downloadUrl(requireSecret(c.env), f, !!body.inline, 10 * 60e3, c.now, pr ? "pr" : "") });
}

/* ---------- Ausliefern (signierte Links, ohne Anmeldung im Kopf der Anfrage) ---------- */
export async function routeDownload(c, fileId) {
  const u = new URL(c.request.url), d = u.searchParams.get("d") === "i" ? "i" : "a", pv = u.searchParams.get("p"), cut = pv === "cut", clean = pv === "clean", pr = pv === "pr";
  if (!(await checkLink(requireSecret(c.env), cut || clean || pr ? ["dl", fileId, d, pv] : ["dl", fileId, d], u.searchParams.get("e"), u.searchParams.get("s"), c.now)))
    throw new HttpError(403, "link_expired", "Der Link ist abgelaufen. Bitte noch einmal auf „Herunterladen“ tippen.");
  const f = await getFile(c.db, fileId);
  if (cut && !(f.area === "presentation" && f.shown_until && f.cut_size)) throw new HttpError(404, "not_found", "Die gekürzte Präsentation gibt es nicht (mehr).");
  if (clean && !(f.area === "presentation" && f.clean_size > 0)) throw new HttpError(404, "not_found", "Diese Fassung der Präsentation gibt es nicht (mehr).");
  const key = cut ? cutKey(f.lesson_id, f.id) : clean ? cleanKey(f.lesson_id, f.id) : fileKey(f.lesson_id, f.id);
  // Range-Anfragen (Nachtrag 75): Video und Audio spielt Safari auf dem iPad nur mit 206 Partial Content ab – für die Datei selbst (nicht gekürzte Fassungen)
  const rg = !cut && !clean && f.size > 0 ? parseRange(c.request.headers.get("range"), Number(f.size)) : null;
  const inline = d === "i" && INLINE_SAFE.test(f.mime);
  const base = { "Content-Type": f.mime || "application/octet-stream", "Accept-Ranges": cut || clean ? "none" : "bytes",
    "Content-Disposition": contentDisposition(cut ? cutName(f) : f.area === "print" || (pr && onPrintList(f)) ? printNameOf(f) : f.name, !inline),
    "Cache-Control": "private, max-age=300", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:",
    "Referrer-Policy": "no-referrer" };
  if (rg === "bad") return new Response(null, { status: 416, headers: { ...base, "Content-Range": "bytes */" + f.size } });
  const obj = await c.env.FILES.get(key, rg ? { range: { offset: rg.start, length: rg.end - rg.start + 1 } } : undefined);
  if (!obj) throw new HttpError(404, "not_found", "Die Datei fehlt im Speicher.");
  if (rg) return new Response(obj.body, { status: 206, headers: { ...base, "Content-Length": String(rg.end - rg.start + 1), "Content-Range": "bytes " + rg.start + "-" + rg.end + "/" + f.size } });
  return new Response(obj.body, { headers: { ...base, "Content-Length": String(obj.size) } });
}
export async function routeSlide(c, fileId, nRaw) {
  const u = new URL(c.request.url), n = Number(nRaw), st = u.searchParams.get("p") === "st";
  if (!Number.isInteger(n) || !(await checkLink(requireSecret(c.env), st ? ["slide", fileId, n, "st"] : ["slide", fileId, n], u.searchParams.get("e"), u.searchParams.get("s"), c.now)))
    throw new HttpError(403, "link_expired", "Diese Folie ist nicht (mehr) freigegeben.");
  const f = await getFile(c.db, fileId);
  if (st && !(f.area === "presentation" && f.status === "ready" && n >= 1 && n <= studentSlideLimit(f)))
    throw new HttpError(403, "link_expired", "Diese Folie ist nicht (mehr) freigegeben.");
  const obj = await c.env.FILES.get(slideKey(f.lesson_id, f.id, n));
  if (!obj) throw new HttpError(404, "not_found", "Folie nicht gefunden.");
  return new Response(obj.body, { headers: { "Content-Type": (obj.httpMetadata && obj.httpMetadata.contentType) || "image/jpeg", "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" } });
}

/* ---------- Foto vom Tafelbild in der Sicherungsfolie (Nachtrag 64, Wunsch der Lehrkraft vom 02.12.2026) ----------
 * Auf Sicherungsfolien (tafel_slides, aus der PDF) zeigt Unterricks im Beamerfenster, am Beamergerät und in der Präsentationsansicht unten rechts einen QR-Code zur
 * Upload-Seite der Lehrkraft (#/lk/tafel/<Sitzung>/<Folie>, nur mit Anmeldung). Das Foto (JPEG, im Browser verkleinert) liegt in R2 (tafelKey), seine Angaben in
 * tafel_photos; das Durable Object bekommt den neuen Stand (notifyTafel) und schickt allen – auch den Schüler:innen – das Foto der aktuellen Folie mit. */
export const MAX_TAFEL = TAFEL_LIMITS.bytes;
/* signierter Link auf ein Foto: v = Stand (ein ersetztes bzw. entferntes Foto liefert über einen alten Link nichts); student = nach der Sitzung (Folienfenster, Download):
   der Server prüft beim Ausliefern zusätzlich die Freigabe der Folie (wie p=st bei Folienbildern) */
export async function tafelPhotoUrl(secret, fileId, n, v, ttl, now = Date.now(), student = false) {
  const { e, s } = await signLink(secret, student ? ["tafel", fileId, n, v, "st"] : ["tafel", fileId, n, v], ttl, now);
  return "/api/tafel/" + fileId + "/" + n + "?v=" + v + (student ? "&p=st" : "") + "&e=" + e + "&s=" + encodeURIComponent(s);
}
/* Sicherungsfolien und Fotos einer Präsentation, die Fotos mit Link (Lehrkraft) */
export async function tafelWithUrls(secret, f, ttl, now) {
  const t = tafelFileOf(f), photos = [];
  for (const p of t.photos) photos.push({ ...p, url: await tafelPhotoUrl(secret, f.id, p.n, p.v, ttl, now) });
  return { slides: t.slides, photos };
}
/* an das Durable Object der Sitzung: Sicherungsfolien und Stände der Fotos dieser Präsentation – es schickt allen den neuen Stand (das Foto der aktuellen Folie) */
async function notifyTafel(c, f, photos) {
  const t = tafelFileOf(f);
  try {
    await c.env.LIVE.get(c.env.LIVE.idFromName(f.lesson_id)).fetch("https://live/tafel?file=" + f.id,
      { method: "POST", body: JSON.stringify({ slides: t.slides.map((x) => ({ n: x.n, box: x.box })), photos }) });
  } catch {}
}
const slideNo = (raw, pages) => { const n = Number(raw); return Number.isInteger(n) && n >= 1 && n <= pages ? n : null; };
const notMarked = (n) => new HttpError(409, "not_marked", "Folie " + n + " ist keine Sicherungsfolie – dort lässt sich kein Foto vom Tafelbild einbauen.");
const REPLACED = "Diese Präsentation gibt es nicht mehr – bitte den QR-Code auf der Folie neu scannen.";
/* Upload-Seite (Handy der Lehrkraft): Sitzung, Präsentation, Folie (Überschrift, Phase), ihr Folienbild und das bisherige Foto */
export async function routeTafelInfo(c, lessonId, nRaw) {
  await requireTeacher(c);
  const l = await getLesson(c.db, lessonId);
  const f = await c.db.prepare("SELECT * FROM files WHERE lesson_id=?1 AND area='presentation' ORDER BY created_at DESC LIMIT 1").bind(lessonId).first();
  if (!f) throw new HttpError(404, "no_presentation", "Zu dieser Sitzung gibt es keine Präsentation (mehr).");
  if (f.status !== "ready") throw new HttpError(409, "not_ready", "Die Präsentation wird gerade noch vorbereitet – bitte gleich noch einmal versuchen.");
  const n = slideNo(nRaw, f.pages);
  if (!n) throw new HttpError(404, "not_found", "Folie " + nRaw + " gibt es in der Präsentation nicht (mehr) – vielleicht wurde sie inzwischen ersetzt.");
  const t = tafelFileOf(f), mark = tafelAt(t.slides, n);
  if (!mark) throw notMarked(n);
  const secret = requireSecret(c.env), ph = tafelAt(t.photos, n), pd = slidePhasesOf(f), phases = pd.hand || pd.pdf;
  const phaseNo = phases && Number.isInteger(phases[n - 1]) ? phases[n - 1] : null, head = phaseNo ? portalPhases(l.portal).find((x) => x.n === phaseNo) : null;
  const sl = await c.db.prepare("SELECT w, h FROM slides WHERE file_id=?1 AND n=?2").bind(f.id, n).first();
  return json({ ok: true,
    lesson: { id: l.id, title: l.title || "", topic: l.topic || "", subject: l.subject, klass: l.klass, date: l.lesson_date || null },
    file: { id: f.id, name: f.name, pages: f.pages },
    slide: { n, box: mark.box, ...(mark.std ? { std: true } : {}), title: mark.title || "", phase: phaseNo ? { n: phaseNo, title: head ? head.title : "" } : null,
      url: await slideUrl(secret, f.id, n, 3600e3, c.now), w: (sl && sl.w) || null, h: (sl && sl.h) || null },
    photo: ph ? { ...ph, url: await tafelPhotoUrl(secret, f.id, n, ph.v, 3600e3, c.now) } : null }, 200, { "Cache-Control": "no-store" });
}
/* Liste der Sicherungsfolien und Fotos einer Präsentation (Sitzungsseite, Downloads der Lehrkraft) */
export async function routeTafelList(c, fileId) {
  await requireTeacher(c);
  const f = await getFile(c.db, fileId);
  if (f.area !== "presentation" || f.status !== "ready") throw bad("Die Präsentation ist noch nicht bereit.");
  return json({ ok: true, fileId: f.id, pages: f.pages, ...(await tafelWithUrls(requireSecret(c.env), f, 3600e3, c.now)) }, 200, { "Cache-Control": "no-store" });
}
async function tafelTarget(c, fileId, nRaw) {
  await requireTeacher(c);
  if (!isId(fileId)) throw new HttpError(409, "replaced", REPLACED);
  const f = await c.db.prepare("SELECT * FROM files WHERE id=?1").bind(fileId).first();
  if (!f || f.area !== "presentation") throw new HttpError(409, "replaced", REPLACED);
  if (f.status !== "ready") throw new HttpError(409, "not_ready", "Die Präsentation wird gerade noch vorbereitet – bitte gleich noch einmal versuchen.");
  const n = slideNo(nRaw, f.pages);
  if (!n) throw new HttpError(404, "not_found", "Diese Folie gibt es in der Präsentation nicht.");
  if (!tafelAt(tafelFileOf(f).slides, n)) throw notMarked(n);
  return { f, n };
}
/* Fotos einer Präsentation ändern: nur, wenn sich die Spalte seit dem Lesen nicht geändert hat (zwei Geräte zugleich) – sonst mit dem frischen Stand, höchstens dreimal.
   change(list) → neue Liste. → {f (frisch), list, old (Liste davor)} */
async function updateTafelPhotos(c, f, change) {
  let cur = f;
  for (let i = 0; i < 3; i++) {
    const old = tafelPhotosData(cur.tafel_photos, cur.pages), list = change(old);
    const raw = tafelPhotosStore(list), size = list.reduce((a, p) => a + p.size, 0);
    const r = await c.db.prepare("UPDATE files SET tafel_photos=?2, tafel_size=?3, updated_at=?4 WHERE id=?1 AND area='presentation' AND tafel_photos IS ?5")
      .bind(cur.id, raw, size || null, c.now, cur.tafel_photos ?? null).run();
    if (r && r.meta && r.meta.changes) return { f: { ...cur, tafel_photos: raw, tafel_size: size || null }, list, old };
    cur = await c.db.prepare("SELECT * FROM files WHERE id=?1").bind(f.id).first();
    if (!cur || cur.area !== "presentation") throw new HttpError(409, "replaced", REPLACED);
  }
  throw new HttpError(503, "busy", "Das Foto ließ sich gerade nicht speichern. Bitte versuchen Sie es gleich noch einmal.");
}
/* Foto hochladen (Upload-Seite bzw. Sitzungsseite): JPEG (Kopf und Maße geprüft), höchstens 2 MB, nur auf Sicherungsfolien; ersetzt ein vorhandenes */
export async function routeTafelUpload(c, fileId, nRaw) {
  const { f, n } = await tafelTarget(c, fileId, nRaw);
  if (String(c.request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase() !== "image/jpeg") throw bad("Bitte ein Foto als JPEG hochladen – Unterricks verkleinert es dafür im Browser.");
  uploadLength(c, MAX_TAFEL);
  const bytes = new Uint8Array(await c.request.arrayBuffer());
  if (bytes.length > MAX_TAFEL) throw new HttpError(413, "too_large", "Die Datei ist zu groß (höchstens " + Math.round(MAX_TAFEL / 1024 ** 2) + " MB).");
  const dim = jpegSize(bytes);
  if (!dim) throw bad("Das ist kein lesbares JPEG-Foto.");
  if (dim.w > TAFEL_LIMITS.px || dim.h > TAFEL_LIMITS.px) throw bad("Das Foto ist zu groß (höchstens " + TAFEL_LIMITS.px + " Pixel je Seite).");
  const before = tafelAt(tafelPhotosData(f.tafel_photos, f.pages), n);
  await checkStorage(c, Math.max(0, bytes.length - (before ? before.size : 0)));
  const v = Math.max(c.now, before ? before.v + 1 : 0), key = tafelKey(f.lesson_id, f.id, n, v);
  await c.env.FILES.put(key, bytes, { httpMetadata: { contentType: "image/jpeg" } });
  let res;
  try { res = await updateTafelPhotos(c, f, (list) => [...list.filter((x) => x.n !== n), { n, v, w: dim.w, h: dim.h, size: bytes.length, at: c.now }].sort((a, b) => a.n - b.n)); }
  catch (e) { try { await c.env.FILES.delete(key); } catch {} throw e; }
  const gone = tafelAt(res.old, n);   // ersetzt: das bisherige Foto (auch eines, das ein anderes Gerät eben erst hochgeladen hatte)
  if (gone && gone.v !== v) { try { await c.env.FILES.delete(tafelKey(f.lesson_id, f.id, n, gone.v)); } catch {} }
  await notifyTafel(c, res.f, res.list);
  const ph = tafelAt(res.list, n), secret = requireSecret(c.env);
  return json({ ok: true, photo: { ...ph, url: await tafelPhotoUrl(secret, f.id, n, ph.v, 3600e3, c.now) }, ...(await tafelWithUrls(secret, res.f, 3600e3, c.now)) });
}
/* Foto entfernen (Sitzungsseite bzw. Upload-Seite) – sofort auch am Beamer und bei den Schüler:innen */
export async function routeTafelDelete(c, fileId, nRaw) {
  await requireTeacher(c);
  const f = await getFile(c.db, fileId), n = Number(nRaw);
  if (f.area !== "presentation" || !Number.isInteger(n)) throw new HttpError(404, "not_found", "Dieses Foto gibt es nicht (mehr).");
  const res = await updateTafelPhotos(c, f, (list) => list.filter((x) => x.n !== n));
  const gone = tafelAt(res.old, n);
  if (gone) { try { await c.env.FILES.delete(tafelKey(f.lesson_id, f.id, n, gone.v)); } catch {} await notifyTafel(c, res.f, res.list); }
  return json({ ok: true, removed: !!gone, ...(await tafelWithUrls(requireSecret(c.env), res.f, 3600e3, c.now)) });
}
/* Ausliefern (signierter Link, ohne Anmeldung im Kopf): nur der aktuelle Stand des Fotos; p=st (Schüler:innen nach der Sitzung) nur bis zur freigegebenen Folie */
export async function routeTafelPhoto(c, fileId, nRaw) {
  const u = new URL(c.request.url), n = Number(nRaw), v = Number(u.searchParams.get("v")), st = u.searchParams.get("p") === "st";
  if (!Number.isInteger(n) || !Number.isInteger(v) || !(await checkLink(requireSecret(c.env), st ? ["tafel", fileId, n, v, "st"] : ["tafel", fileId, n, v], u.searchParams.get("e"), u.searchParams.get("s"), c.now)))
    throw new HttpError(403, "link_expired", "Dieses Foto ist nicht (mehr) freigegeben.");
  const f = await getFile(c.db, fileId), ph = f.area === "presentation" ? tafelAt(tafelPhotosData(f.tafel_photos, f.pages), n) : null;
  if (!ph || ph.v !== v) throw new HttpError(404, "not_found", "Dieses Foto gibt es nicht (mehr).");
  if (st && !(f.status === "ready" && n <= studentSlideLimit(f))) throw new HttpError(403, "link_expired", "Dieses Foto ist nicht (mehr) freigegeben.");
  const obj = await c.env.FILES.get(tafelKey(f.lesson_id, f.id, n, v));
  if (!obj) throw new HttpError(404, "not_found", "Das Foto fehlt im Speicher.");
  return new Response(obj.body, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" } });
}
