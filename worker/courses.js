// courses.js – Kurseinstellungen aller Kurse (Wunsch der Lehrkraft vom 12.11.2026): wann der Kurs stattfindet (Stundenplan wie in den
// Rahmendaten einer Einheit) und wie viele Schüler:innen dazugehören. Gymnasium: Fach|Klasse bzw. Kurs (powi|8A, evrel|8-K, powi|Q2-GK);
// Grundschule: gs|<Kurs-ID>. Neue Einheiten übernehmen den Stundenplan, Claude kennt die Schülerzahl (z. B. für die Zahl der Ausdrucke).
// Seit dem Umbau (3.H2) stehen beide im Eintrag der Klasse (worker/classes.js); die Routen hier nennen nur Fach und Klasse und meinen den Eintrag von heute.
import { HttpError, bad, json, readJson } from "./lib.js";
import { requireTeacher } from "./auth.js";
import { loadSubjectConfigs } from "./bases.js";
import { isValidSubject, classAllowed, GS_SUBJECT, isGsCourseId } from "../public/shared.js";
import { normalizeCourseSettings } from "../public/planning.js";
import { gsCourseOut } from "./gs.js";
import { getCourseSettings, saveSettings } from "./classes.js";
export { getCourseSettings, courseInfo, courseEntry, courseClassSize } from "./classes.js";

const GS_GONE = "Diesen Grundschulkurs gibt es nicht (mehr).";

/* Kurs prüfen: Gymnasium nur mit Fach und einer laut Fach-Einstellungen unterrichteten Klasse (wie bisher), Grundschule nur einen
   vorhandenen Kurs. → {gs:false, cfg} | {gs:true, course: gsCourseOut} */
export async function courseRef(db, subject, klass) {
  if (isValidSubject(subject)) {
    const cfg = (await loadSubjectConfigs(db))[subject];
    if (cfg && classAllowed(cfg, klass)) return { gs: false, cfg };
  } else if (subject === GS_SUBJECT && isGsCourseId(klass)) {
    const course = await db.prepare("SELECT * FROM gs_courses WHERE id=?1").bind(klass).first();
    if (!course) throw new HttpError(404, "not_found", GS_GONE);
    return { gs: true, course: gsCourseOut(course) };
  }
  throw bad("Fach oder Klasse ungültig.");
}

const courseParams = (u) => ({ subject: u.searchParams.get("subject"), klass: u.searchParams.get("klass") });
export async function routeCourseSettingsGet(c) {
  await requireTeacher(c);
  const { subject, klass } = courseParams(new URL(c.request.url));
  await courseRef(c.db, subject, klass);
  return json({ ok: true, settings: await getCourseSettings(c.db, subject, klass, c.now) });
}
export async function routeCourseSettingsPut(c) {
  await requireTeacher(c);
  const body = await readJson(c.request, 20000);
  const ref = await courseRef(c.db, body.subject, body.klass);
  let s;
  try { s = normalizeCourseSettings(body, { requireTime: ref.gs }); } catch (e) { throw bad(e.message); }
  await saveSettings(c.db, { subject: body.subject, klass: body.klass, year: ref.gs ? ref.course.schoolYear : null }, s, body.schoolWeek, c.now);
  return json({ ok: true, settings: { ...s, updatedAt: c.now } });
}
