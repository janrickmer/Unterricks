// Unit-Tests: Zurückrollen und wieder vorwärts (docs/umbau/DATENMODELL.md 11, Paket 3.H2 Teil A, Abnahmekriterium 3). Der vorige Stand ist Commit 7433e54: Er kennt nur
// Kurseinstellungen (course_settings) und Fach-Einstellungen (settings, Schlüssel subjects), keine Einträge je Schuljahr. Ablauf je Fall: Der neue Stand legt Daten über seine Routen
// an → ALT schreibt mit den wörtlichen SQL-Anweisungen des vorigen Standes → assignCourses läuft wieder (vor). Erwartet wird genau das Geänderte und kein alter Spiegelwert, auch nach
// dem 1. August. Nicht hier: das erste Zuordnen (DATENMODELL 10) und die Routen selbst. Daten erfunden, feste Uhr, nur im Arbeitsspeicher.
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
register("data:text/javascript," + encodeURIComponent('export async function resolve(s, c, n) { return s === "cloudflare:workers" ? { url: "data:text/javascript,export class DurableObject {}", shortCircuit: true } : n(s, c); }'));
const { fakeCtx } = await import("./fake-d1.mjs");
const K = await import("../../worker/classes.js");
const CS = await import("../../worker/courses.js");
const GS = await import("../../worker/gs.js");
const U = await import("../../worker/units.js");
const L = await import("../../worker/lessons.js");
const B = await import("../../worker/bases.js");
const TT = await import("../../worker/timetable.js");
const { timesAt } = await import("../../public/planning.js");
const { sha256Hex } = await import("../../worker/lib.js");
const worker = (await import("../../worker/index.js")).default;

/* Wörtlich aus dem vorigen Stand (git show 7433e54:worker/<Datei>), davor jeweils Datei und Funktion */
const ALT = {
  // courses.js: routeCourseSettingsPut, courseSettingsStmt (lesen), courseClassSize (lesen), courseSettingsCopyStmt
  kurs: "INSERT INTO course_settings(subject, klass, weekdays, class_size, updated_at) VALUES(?1, ?2, ?3, ?4, ?5) " +
    "ON CONFLICT(subject, klass) DO UPDATE SET weekdays=excluded.weekdays, class_size=excluded.class_size, updated_at=excluded.updated_at",
  kursLesen: "SELECT weekdays, class_size, updated_at FROM course_settings WHERE subject=?1 AND klass=?2",
  anzahl: "SELECT cs.class_size AS n FROM lessons l JOIN course_settings cs ON cs.subject=l.subject AND cs.klass=l.klass WHERE l.id=?1",
  kursKopie: "INSERT OR IGNORE INTO course_settings(subject, klass, weekdays, class_size, updated_at) " +
    "SELECT ?1, ?2, weekdays, class_size, ?4 FROM course_settings WHERE subject=?1 AND klass IN (SELECT value FROM json_each(?3)) ORDER BY klass LIMIT 1",
  // db.js: getSetting (lesen), setSetting · bases.js: routeSubjectPut (danach kursKopie)
  einstellungLesen: "SELECT value FROM settings WHERE key=?1",
  einstellung: "INSERT INTO settings(key,value) VALUES(?1,?2) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
  umzug: ["UPDATE lessons SET klass=?1, updated_at=?4 WHERE subject=?2 AND klass IN (SELECT value FROM json_each(?3))",
    "UPDATE units SET klass=?1, updated_at=?4 WHERE subject=?2 AND klass IN (SELECT value FROM json_each(?3))"],
  // gs.js: routeGsCourses (lesen), routeGsCourseCreate (ein Batch), routeGsCoursePatch, routeGsCourseDelete (ein Batch)
  gsListe: "SELECT g.*, s.weekdays AS cs_weekdays, s.class_size AS cs_class_size, s.updated_at AS cs_updated_at FROM gs_courses g " +
    "LEFT JOIN course_settings s ON s.subject='gs' AND s.klass=g.id ORDER BY g.school_year DESC, g.grade, g.created_at LIMIT 500",
  gsNeu: "INSERT INTO gs_courses(id, grade, classes, religion, subject_name, description, school_year, created_at, updated_at) " +
    "VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8) ON CONFLICT(id) DO NOTHING RETURNING id",
  gsNeuPlan: "INSERT INTO course_settings(subject, klass, weekdays, class_size, updated_at) SELECT 'gs', ?1, ?2, ?3, ?4 WHERE EXISTS(SELECT 1 FROM gs_courses WHERE id=?1 AND created_at=?4 AND updated_at=?4) " +
    "ON CONFLICT(subject, klass) DO UPDATE SET weekdays=excluded.weekdays, class_size=excluded.class_size, updated_at=excluded.updated_at",
  gsAendern: "UPDATE gs_courses SET grade=?2, classes=?3, religion=?4, subject_name=?5, description=?6, school_year=?7, updated_at=?8 WHERE id=?1",
  gsLoeschen: ["DELETE FROM base_pages WHERE base_id IN (SELECT id FROM bases WHERE subject=?1)", "DELETE FROM bases WHERE subject=?1",
    "DELETE FROM course_settings WHERE subject='gs' AND klass=?1", "DELETE FROM gs_courses WHERE id=?1"],
  // units.js: routeUnitCreate, saveUnit (nur params geändert), routeUnitSessions · lessons.js: createLessonsBulk, createLesson
  einheit: "INSERT INTO units(id, subject, klass, title, params, created_at, updated_at) VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?6)",
  einheitAendern: "UPDATE units SET params=?2, updated_at=?3, source=?4, version=version+1 WHERE id=?1 AND version=?5 RETURNING version",
  geplant: "UPDATE units SET status='geplant', updated_at=?2 WHERE id=?1",
  sitzungen: "INSERT INTO lessons(id, subject, klass, title, topic, duration_min, lesson_date, ideas, homework, code, unit_id, unit_row, created_at, updated_at, start_time) " +
    "SELECT json_extract(value,'$.id'), ?1, ?2, json_extract(value,'$.title'), ?3, json_extract(value,'$.min'), json_extract(value,'$.date'), '', '', json_extract(value,'$.code'), " +
    "?4, json_extract(value,'$.row'), ?5, ?5, json_extract(value,'$.time') FROM json_each(?6) WHERE true ON CONFLICT DO NOTHING",
  sitzung: "INSERT INTO lessons(id, subject, klass, title, topic, duration_min, lesson_date, ideas, homework, code, unit_id, unit_row, created_at, updated_at, start_time) " +
    "VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?13, ?14) ON CONFLICT(code) DO NOTHING",
};

/* ---------- Uhr, Termine, Datenbank ---------- */
const TOKEN = "lehrkraft-token-123";
const TERMIN = { Mo: { day: 1, minutes: 45, time: "08:00" }, MoA: { day: 1, minutes: 45, time: "08:00", week: "A" }, Di: { day: 2, minutes: 45, time: "09:50" },
  Do: { day: 4, minutes: 90, time: "11:40" }, Fr: { day: 5, minutes: 45, time: "10:45" } };
const plan = (text) => text.split(" ").filter(Boolean).map((k) => TERMIN[k]);   // „Mo Do“ → Liste der Termine, „“ → leer
const kurz = (json) => JSON.parse(json).map((w) => Object.keys(TERMIN).find((k) => JSON.stringify(TERMIN[k]) === JSON.stringify(w)) || JSON.stringify(w)).join(" ") || "–";
const uhr = (c, tag, zeit = "10:00") => { c.tag = tag; c.now = Date.parse(tag + "T" + zeit + (/-(0[4-9]|10)-/.test(tag) ? "+02:00" : "+01:00")); return c; };   // Berliner Tag und Uhrzeit
async function ctx(tag) {
  const c = uhr(fakeCtx(), tag);
  await tu(c, "INSERT INTO teacher_tokens(token_hash, device_hash, created_at, expires_at, last_used) VALUES(?1, 'd', 1, ?2, 1)", await sha256Hex(TOKEN), Date.parse("2099-01-01"));
  return c;
}
const alle = async (c, sql, ...a) => (await c.db.prepare(sql).bind(...a).all()).results;
const tu = (c, sql, ...a) => c.db.prepare(sql).bind(...a).run();
const dump = async (c) => Object.fromEntries(await Promise.all((await alle(c, "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"))
  .map(async ({ name }) => [name, (await alle(c, "SELECT * FROM " + name)).map((r) => JSON.stringify(r)).sort()])));
/* Eintrag „Fach Lerngruppe Schuljahr“ aus courses und course_times: „Schülerzahl | gültig ab Termine | … | Klassen des gemischten Kurses“ – null, wenn es ihn nicht gibt */
async function eintrag(c, was) {
  const [e] = await alle(c, "SELECT * FROM courses WHERE subject=?1 AND group_key=?2 AND school_year=?3", ...was.split(" "));
  if (!e) return null;
  const zeilen = await alle(c, "SELECT valid_from, weekdays FROM course_times WHERE course_id=?1 ORDER BY valid_from", e.id);
  return [e.class_size ?? "–", ...zeilen.map((z) => z.valid_from + " " + kurz(z.weekdays)), ...(e.members ? [JSON.parse(e.members).join("+")] : [])].join(" | ");
}
/* was der vorige Stand für „Fach Klasse“ liest: „Termine Schülerzahl“, beim gemischten Kurs „… | Klassen“ – null, wenn dort nichts steht */
async function lesen(c, was) {
  const [subject, klass] = was.split(" "), [r] = await alle(c, ALT.kursLesen, subject, klass), [s] = await alle(c, ALT.einstellungLesen, "subjects");
  const klassen = klass.endsWith("-K") ? ((((s ? JSON.parse(s.value) : {})[subject] || {}).courses || {})[klass.slice(0, -2)] || []).join("+") : "";
  return [r ? kurz(r.weekdays) + " " + (r.class_size ?? "–") : "", klassen].filter(Boolean).join(" | ") || null;
}
const vergleich = (fn) => async (c, soll, text) => { const ist = {}; for (const k of Object.keys(soll)) ist[k] = await fn(c, k); assert.deepEqual(ist, soll, text); };
const sind = vergleich(eintrag), liest = vergleich(lesen);   // {was: erwartet, …}
/* wohin gehören Einheiten und Sitzungen? {Titel: „klass → Lerngruppe Schuljahr“} */
const wohin = async (c) => Object.fromEntries((await alle(c, "SELECT x.title, x.klass || ' → ' || c.group_key || ' ' || c.school_year AS w FROM (SELECT title, subject, klass, course_id FROM units " +
  "UNION ALL SELECT title, subject, klass, course_id FROM lessons) x LEFT JOIN courses c ON c.id=x.course_id AND c.subject=x.subject")).map((x) => [x.title, x.w]));

/* ---------- Neuer Stand: über die Routen ---------- */
async function ruf(c, fn, method, body, ...args) {
  const req = new Request("https://unterricks.test/x", { method, headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" }, body: body && JSON.stringify(body) });
  const res = await fn({ ...c, request: req, ip: "1.2.3.4", waitUntil: () => {} }, ...args), data = await res.json();
  assert.equal(res.status, 200, JSON.stringify(data));
  return data;
}
const neu = {
  klasse: async (c, was, termine, classSize, klassen = "", mehr = {}) => {
    const [subject, groupKey, schoolYear] = was.split(" "), members = klassen ? { members: klassen.split("+") } : {};
    return (await ruf(c, K.routeCourseCreate, "POST", { school: "gym", subject, groupKey, schoolYear, weekdays: plan(termine), classSize, ...members, ...mehr })).course.id;
  },
  aendern: (c, id, body) => ruf(c, K.routeCoursePatch, "PATCH", body, id),
  loeschen: (c, id) => ruf(c, K.routeCourseDelete, "DELETE", undefined, id),
  kurs: (c, was, termine, classSize) => ruf(c, CS.routeCourseSettingsPut, "PUT", { subject: was.split(" ")[0], klass: was.split(" ")[1], weekdays: plan(termine), classSize }),
  gs: async (c, grade, schoolYear, termine, classSize) => (await ruf(c, GS.routeGsCourseCreate, "POST", { grade, classes: ["a"], religion: true, schoolYear, weekdays: plan(termine), classSize })).course.id,
  einheit: async (c, was, title, params) => (await ruf(c, U.routeUnitCreate, "POST", { subject: was.split(" ")[0], klass: was.split(" ")[1], title, params })).unit,
  // „Stundenplan ändern“ ab einem Tag (3.H4), mit Vorschau: Alle bisherigen Termine entfallen, diese kommen dazu. Klassen mit Terminen ändern sich nur so
  geplant: async (c, id, tag, termine) => {
    const e = await K.entryById(c.db, id), terms = [...(timesAt(e.times, tag) || { weekdays: [] }).weekdays.map((from) => ({ from, to: null })), ...plan(termine).map((to) => ({ from: null, to }))], body = { from: tag, classes: [{ id, terms }] };
    const { check } = await ruf(c, TT.routeTimetablePreview, "POST", body);
    await ruf(c, TT.routeTimetableSave, "POST", { ...body, check, shift: true });
  },
  // so stand ein Eintrag da, dessen Kurseinstellungen vor 3.H4 geleert wurden
  geleert: async (c, id) => { const e = await K.entryById(c.db, id); await c.db.batch(K.saveStmts(c.db, [{ ...e, size: null, times: [{ from: e.times[0].from, weekdays: [] }] }], c.now)); },
};

/* ---------- Voriger Stand: schreibt nur mit ALT ---------- */
const alt = {
  kurs: (c, was, termine, n) => tu(c, ALT.kurs, ...was.split(" "), JSON.stringify(plan(termine)), n, c.now),
  klassen: async (c, was, klassen) => {   // „evrel 8“: erst die Fach-Einstellungen, dann in einem Batch der Umzug in den Kurs und dessen Kurseinstellungen
    const [subject, jg] = was.split(" "), [r] = await alle(c, ALT.einstellungLesen, "subjects"), all = r ? JSON.parse(r.value) : {}, cur = all[subject] || { rules: "Regeln" }, liste = klassen.split("+");
    await tu(c, ALT.einstellung, "subjects", JSON.stringify({ ...all, [subject]: { ...cur, courses: { ...cur.courses, [jg]: liste } } }));
    await c.db.batch([...ALT.umzug.map((q) => c.db.prepare(q).bind(jg + "-K", subject, JSON.stringify(liste), c.now)), c.db.prepare(ALT.kursKopie).bind(subject, jg + "-K", JSON.stringify(liste), c.now)]);
  },
  gsNeu: (c, id, grade, jahr, termine, n) => c.db.batch([c.db.prepare(ALT.gsNeu).bind(id, grade, '["a"]', 1, "Religion", "", jahr, c.now), c.db.prepare(ALT.gsNeuPlan).bind(id, JSON.stringify(plan(termine)), n, c.now)]),
  gsAendern: (c, id, grade, jahr) => tu(c, ALT.gsAendern, id, grade, '["a"]', 1, "Religion", "", jahr, c.now),
  gsLoeschen: (c, id) => c.db.batch(ALT.gsLoeschen.map((q) => c.db.prepare(q).bind(id))),
  einheit: (c, was, id, params) => tu(c, ALT.einheit, id, ...was.split(" "), id, JSON.stringify(params), c.now),
  sitzungen: async (c, was, unitId, ...tage) => {   // gesammelt aus der Einheit
    const zeilen = tage.map((date) => ({ id: "s" + date + unitId, code: "C" + date + unitId, title: unitId + " " + date, date, min: 45, row: "z" + date, time: "08:00" }));
    await tu(c, ALT.sitzungen, ...was.split(" "), "Thema", unitId, c.now, JSON.stringify(zeilen)); await tu(c, ALT.geplant, unitId, c.now);
  },
  lose: async (c, was, ...tage) => { for (const tag of tage) await tu(c, ALT.sitzung, "l" + tag, ...was.split(" "), "lose " + tag, "", 45, tag, "", "", "L" + tag, null, null, c.now, null); },
};

/* ---------- Spiegel und Lauf ---------- */
const halbe = (g, j) => (g[0] === "Q" ? [["Q" + g[1] + g.slice(3), j + "-08-01", j + 1 + "-01-31"], ["Q" + g[2] + g.slice(3), j + 1 + "-02-01", j + 1 + "-07-31"]] : [[g, j + "-08-01", j + 1 + "-07-31"]]);
/* Der Spiegel, hier unabhängig nachgerechnet (DATENMODELL 3.3, 4.1, 11): je Lerngruppe der Eintrag von heute, darin die Zeile von heute (begrenzt auf Schuljahr bzw. Halbjahr) → Abweichungen */
async function spiegelFehler(c) {
  const jahr = c.tag.slice(0, 4) - (c.tag.slice(5) < "08-01" ? 1 : 0), gruppen = new Map();
  const fehler = (await alle(c, "SELECT subject || ' ' || klass AS k FROM course_settings WHERE mirror_at IS NOT updated_at")).map((s) => s.k + ": mirror_at");
  for (const e of await alle(c, "SELECT * FROM courses ORDER BY school_year")) { const k = e.subject + " " + e.group_key; gruppen.set(k, [...(gruppen.get(k) || []), { ...e, j: +e.school_year.slice(0, 4) }]); }
  for (const liste of gruppen.values()) {
    const e = liste.find((x) => x.j >= jahr) || liste.at(-1), klassen = e.group_key.endsWith("-K") && e.members ? " | " + JSON.parse(e.members).join("+") : "";
    for (const [klass, von, bis] of halbe(e.group_key, e.j)) {
      const [z] = await alle(c, "SELECT weekdays FROM course_times WHERE course_id=?1 AND valid_from<=?2 ORDER BY valid_from DESC LIMIT 1", e.id, c.tag < von ? von : c.tag > bis ? bis : c.tag);
      const soll = kurz(z.weekdays) + " " + (e.class_size ?? "–") + klassen, ist = await lesen(c, e.subject + " " + klass);
      if (ist !== soll && (ist || "") !== soll.replace(/^– –( \| )?/, "")) fehler.push(e.subject + " " + klass + ": „" + ist + "“ statt „" + soll + "“");   // ohne Plan und Zahl darf die Zeile fehlen
    }
    if (klassen && e.members_mirror !== e.members) fehler.push(e.subject + " " + e.group_key + ": members_mirror");
  }
  return fehler;
}
/* Wieder vorwärts. Gilt immer: An Einheiten und Sitzungen ändert sich nur course_id, der Spiegel stimmt, ein zweiter Lauf ändert nichts */
async function vor(c, tag, zeit) {
  const ohne = (d) => [d.units, d.lessons].map((t) => t.map((r) => JSON.stringify({ ...JSON.parse(r), course_id: 0 })).sort()), davor = await dump(uhr(c, tag, zeit));
  assert.equal(await K.assignCourses(c.db, c.now), true);
  const danach = await dump(c);
  assert.deepEqual(ohne(danach), ohne(davor), "an Einheiten und Sitzungen nur course_id");
  assert.deepEqual(await spiegelFehler(c), []);
  assert.equal(await K.assignCourses(c.db, c.now + 60e3), true);
  assert.deepEqual(await dump(c), danach, "ein zweiter Lauf ändert nichts");
}
/* nächtliches Aufräumen über den Einstieg, mit gestellter Uhr */
async function nachts(c, tag) {
  const echt = Date.now;
  Date.now = () => uhr(c, tag, "03:17").now;
  try { await worker.scheduled({}, c.env); } finally { Date.now = echt; }
}

/* ---------- Der Spiegel ---------- */
test("Spiegel: Mit jeder Änderung schreibt der neue Stand course_settings (in der Q-Phase beide Halbjahre) und die Klassen des Kurses für den Eintrag von heute, updated_at gleich mirror_at", async () => {
  const c = await ctx("2026-11-09"), stimmt = async (soll = {}) => { await liest(c, soll); assert.deepEqual(await spiegelFehler(c), []); };
  const a = await neu.klasse(c, "powi 8A 2026/27", "Mo", 24), a2 = await neu.klasse(c, "powi 8A 2027/28", "Fr", 22); await stimmt({ "powi 8A": "Mo 24" });
  await neu.aendern(c, a2, { classSize: 21 }); await stimmt({ "powi 8A": "Mo 24" });   // kommendes Schuljahr: Gespiegelt wird der Eintrag von heute
  uhr(c, "2026-11-10"); await neu.geplant(c, a, "2026-11-10", "Mo Do"); await stimmt({ "powi 8A": "Mo Do 24" });
  await neu.geplant(c, a, "2026-11-10", "Di"); await stimmt({ "powi 8A": "Di 24" }); await neu.kurs(c, "powi 8A", "Di", 25); await stimmt({ "powi 8A": "Di 25" });
  const o = await neu.klasse(c, "powi 10A 2026/27", "", 26); await stimmt({ "powi 10A": "– 26" }); await neu.aendern(c, o, { weekdays: plan("Fr") }); await stimmt({ "powi 10A": "Fr 26" });
  const q = await neu.klasse(c, "powi Q12-GK 2026/27", "Di", 20); await stimmt({ "powi Q1-GK": "Di 20", "powi Q2-GK": "Di 20" });
  await neu.geplant(c, q, "2027-02-01", "Fr"); await neu.kurs(c, "powi Q2-GK", "Fr", 19); await stimmt({ "powi Q1-GK": "Di 19", "powi Q2-GK": "Fr 19" });
  const k = await neu.klasse(c, "evrel 8-K 2026/27", "Mo", 18, "8A+8B"), k2 = await neu.klasse(c, "evrel 8-K 2027/28", "Do", 17, "8C+8D"); await stimmt({ "evrel 8-K": "Mo 18 | 8A+8B" });
  await neu.aendern(c, k, { members: ["8A", "8C"] }); await stimmt({ "evrel 8-K": "Mo 18 | 8A+8C" });
  await ruf(c, B.routeSubjectPut, "PUT", { courses: { 8: ["8B", "8C", "8D"] } }, "evrel"); await stimmt({ "evrel 8-K": "Mo 18 | 8B+8C+8D" });
  const g = await neu.gs(c, 2, "2026/27", "Di", 21); await stimmt({ ["gs " + g]: "Di 21" });
  await neu.geplant(c, g, "2026-11-10", "Do"); await neu.kurs(c, "gs " + g, "Do", 22); await stimmt({ ["gs " + g]: "Do 22" });
  await ruf(c, GS.routeGsCoursePatch, "PATCH", { schoolYear: "2027/28" }, g); await stimmt({ ["gs " + g]: "Do 22" });
  await neu.einheit(c, "powi 9B", "Neue Klasse durch eine Einheit", { start: "2026-11-16" }); assert.ok(await eintrag(c, "powi 9B 2026/27")); await stimmt();
  // Löschen: Der Spiegel folgt einem anderen Eintrag derselben Lerngruppe oder verschwindet (3.6)
  await neu.loeschen(c, a); await stimmt({ "powi 8A": "Fr 21" }); await neu.loeschen(c, a2); await stimmt({ "powi 8A": null });
  await neu.loeschen(c, k); await stimmt({ "evrel 8-K": "Do 17 | 8C+8D" }); await neu.loeschen(c, k2); await stimmt({ "evrel 8-K": null });
  await ruf(c, GS.routeGsCourseDelete, "DELETE", undefined, g); await stimmt({ ["gs " + g]: null });
});
test("Der vorige Stand liest aus dem Spiegel sinnvolle Werte: die Schülerzahl zu einer Sitzung (auch im zweiten Halbjahr) und die Kursliste der Grundschule", async () => {
  const c = await ctx("2026-11-09"); await neu.klasse(c, "powi 8A 2026/27", "Mo", 24); await neu.klasse(c, "powi Q12-LK 2026/27", "Di Do", 14);
  for (const [klass, date, n] of [["8A", "2026-11-16", 24], ["Q1-LK", "2026-11-17", 14], ["Q2-LK", "2027-02-09", 14]]) {
    const l = await L.createLesson(c.db, { subject: "powi", klass, title: "Sitzung", date, durationMin: 45 }, c.now); assert.deepEqual(await alle(c, ALT.anzahl, l.id), [{ n }], klass);
  }
  const g = await neu.gs(c, 2, "2026/27", "Di", 21), h = await neu.gs(c, 3, "2027/28", "Fr", 19);
  assert.deepEqual((await alle(c, ALT.gsListe)).map((r) => [r.id, kurz(r.cs_weekdays), r.cs_class_size, r.cs_updated_at]), [[h, "Fr", 19, c.now], [g, "Di", 21, c.now]]);
});
test("Beim nächtlichen Aufräumen schreibt der neue Stand den Spiegel neu, wenn eine geplante Änderung gültig wird oder das Schuljahr wechselt", async () => {
  const c = await ctx("2026-11-09"), a = await neu.klasse(c, "powi 8A 2026/27", "Mo", 24); await neu.geplant(c, a, "2027-01-13", "Do"); await neu.klasse(c, "powi 8A 2027/28", "Fr", 22);
  await neu.geplant(c, await neu.klasse(c, "powi Q12-GK 2026/27", "Di", 20), "2027-02-01", "Do"); await neu.klasse(c, "powi Q12-GK 2027/28", "Mo", 18);
  await neu.klasse(c, "evrel 8-K 2026/27", "Mo", 16, "8A+8B"); await neu.klasse(c, "evrel 8-K 2027/28", "Do", 17, "8C+8D");
  const winter = { "powi 8A": "Do 24", "powi Q1-GK": "Di 20", "powi Q2-GK": "Do 20", "evrel 8-K": "Mo 16 | 8A+8B" };
  const neues = { "powi 8A": "Fr 22", "powi Q1-GK": "Mo 18", "powi Q2-GK": "Mo 18", "evrel 8-K": "Do 17 | 8C+8D" };
  for (const [tag, soll] of [["2027-01-12", { ...winter, "powi 8A": "Mo 24" }], ["2027-01-13", winter], ["2027-02-01", winter], ["2027-07-31", winter], ["2027-08-01", neues]]) {
    await nachts(c, tag); await liest(c, soll, tag); assert.deepEqual(await spiegelFehler(c), [], tag);
  }
  assert.deepEqual(await alle(c, "SELECT DISTINCT updated_at, mirror_at FROM course_settings"), [{ updated_at: c.now, mirror_at: c.now }]);
  const danach = await dump(c); await nachts(c, "2027-08-02"); assert.deepEqual(await dump(c), danach, "Unverändertes bleibt unberührt");
});

/* ---------- Wieder vorwärts im selben Schuljahr ---------- */
test("Ein gelöschter gemischter Kurs entsteht nicht wieder, auch wenn ein früheres Schuljahr einen Eintrag ohne eigene Klassen hat; der bekommt sie nicht nachträglich", async () => {
  // … den früheren Eintrag gibt es aus den Kurseinstellungen oder nur durch eine Sitzung mit älterem Datum
  const c = await ctx("2027-06-15"); await neu.kurs(c, "evrel 8-K", "Mo", 18);
  uhr(c, "2027-08-16"); await neu.loeschen(c, await neu.klasse(c, "evrel 8-K 2027/28", "Di", 17, "8C+8D"));
  for (const tag of ["2027-08-17", "2027-08-18"]) { await nachts(c, tag); await sind(c, { "evrel 8-K 2026/27": "18 | 2026-08-01 Mo", "evrel 8-K 2027/28": null }, tag); }
  // ändert der vorige Stand die Klassen danach, ist das eine Änderung
  uhr(c, "2027-09-06"); await alt.klassen(c, "evrel 8", "8B+8C"); await vor(c, "2027-09-07"); await sind(c, { "evrel 8-K 2026/27": "18 | 2026-08-01 Mo", "evrel 8-K 2027/28": "– | 2027-08-01 – | 8B+8C" });
  const d = await ctx("2026-11-09"), id = await neu.klasse(d, "evrel 8-K 2026/27", "Di", 17, "8C+8D");
  await L.createLesson(d.db, { subject: "evrel", klass: "8-K", title: "älter", date: "2026-06-10", durationMin: 45 }, d.now); await neu.loeschen(d, id);
  await nachts(d, "2026-11-10"); await sind(d, { "evrel 8-K 2025/26": "– | 2025-08-01 –", "evrel 8-K 2026/27": null });
});
test("Hat der vorige Stand nichts geändert, ändert sich in keiner Tabelle etwas; hat er Unverändertes gespeichert, bekommt nur die Kurseinstellung ihren Vermerk", async () => {
  const c = await ctx("2026-11-09"), a = await neu.klasse(c, "powi 8A 2026/27", "Mo", 24); await neu.geplant(c, a, "2027-01-13", "Do"); await neu.klasse(c, "powi 9A 2026/27", "", null);
  await neu.geplant(c, await neu.klasse(c, "powi Q12-GK 2026/27", "Di", 20), "2027-02-01", "Fr"); await neu.klasse(c, "evrel 8-K 2026/27", "Mo", 16, "8A+8B"); await neu.gs(c, 2, "2026/27", "Di", 21);
  await neu.einheit(c, "powi 8A", "Einheit", { start: "2026-11-02", end: "2026-12-18" }); await L.createLesson(c.db, { subject: "powi", klass: "Q1-GK", title: "lose", date: "2026-11-30" }, c.now);
  const davor = await dump(c); await vor(c, "2026-11-25"); assert.deepEqual(await dump(c), davor);
  uhr(c, "2026-11-26"); await alt.kurs(c, "powi 8A", "Mo", 24); await alt.kurs(c, "powi Q2-GK", "Fr", 20); await alt.kurs(c, "evrel 8-K", "Mo", 16); await alt.klassen(c, "evrel 8", "8A+8B");
  const ohneVermerk = (d) => ({ ...d, course_settings: d.course_settings.map((r) => JSON.stringify({ ...JSON.parse(r), mirror_at: 0 })) }), gespeichert = await dump(c);
  await vor(c, "2026-11-30"); assert.deepEqual(ohneVermerk(await dump(c)), ohneVermerk(gespeichert));
});
test("Stundenplan im vorigen Stand geändert: Er gilt ab dem Tag der Änderung (Berlin), die frühere Zeile bleibt", async () => {
  const c = await ctx("2026-11-09"); await neu.klasse(c, "powi 8A 2026/27", "Mo", 24); await neu.klasse(c, "powi 8B 2026/27", "MoA", 23, "", { schoolWeek: { monday: "2026-11-09", week: "A" } });
  uhr(c, "2026-11-20", "00:30"); await alt.kurs(c, "powi 8A", "Do", 24); await alt.kurs(c, "powi 8B", "Mo Do", 23); await vor(c, "2026-11-25");   // in UTC noch der 19.
  await sind(c, { "powi 8A 2026/27": "24 | 2026-08-01 Mo | 2026-11-20 Do", "powi 8B 2026/27": "23 | 2026-08-01 MoA | 2026-11-20 Mo Do" });   // die A-Woche darf erst ab dem Speichern fehlen
  uhr(c, "2026-12-01"); await alt.kurs(c, "powi 8A", "", null); await vor(c, "2026-12-02");   // geleert: ab diesem Tag nicht mehr im Stundenplan
  await sind(c, { "powi 8A 2026/27": "– | 2026-08-01 Mo | 2026-11-20 Do | 2026-12-01 –" });
});
test("Nur die Schülerzahl geändert: Der Stundenplan bleibt, auch eine geplante spätere Zeile", async () => {
  const c = await ctx("2026-11-09"); await neu.geplant(c, await neu.klasse(c, "powi 8A 2026/27", "Mo", 24), "2027-01-13", "Do");
  uhr(c, "2026-11-20"); await alt.kurs(c, "powi 8A", "Mo", 26); await vor(c, "2026-11-25"); await sind(c, { "powi 8A 2026/27": "26 | 2026-08-01 Mo | 2027-01-13 Do" });
});
test("Nur die Schülerzahl geändert, nachdem die geplante Zeile gültig wurde: Der alte Stundenplan aus dem Spiegel kommt nicht zurück", async () => {
  const c = await ctx("2026-11-09"); await neu.geplant(c, await neu.klasse(c, "powi 8A 2026/27", "Mo", 24), "2027-01-13", "Do");
  uhr(c, "2027-01-20"); await liest(c, { "powi 8A": "Mo 24" }); await alt.kurs(c, "powi 8A", "Mo", 26); await vor(c, "2027-01-22");   // der vorige Stand zeigt und speichert noch „Mo“
  await sind(c, { "powi 8A 2026/27": "26 | 2026-08-01 Mo | 2027-01-13 Do" });
});
test("Neue Klasse im vorigen Stand: Sie bekommt einen Eintrag im laufenden Schuljahr ab dem 1. August; leere Einstellungen gelten nur als gesehen, bis er sie füllt", async () => {
  const c = await ctx("2026-11-09"); await neu.klasse(c, "powi 8A 2026/27", "Mo", 24);
  uhr(c, "2026-11-20"); await alt.kurs(c, "powi 8B", "Di", 25); await alt.kurs(c, "powi 9A", "", 23); await alt.kurs(c, "powi 10A", "", null);
  uhr(c, "2026-11-25"); assert.deepEqual(await Promise.all([1, 2].map(() => K.assignCourses(c.db, c.now))), [true, true]); await vor(c, "2026-11-25", "11:00");   // zwei Wege gleichzeitig
  await sind(c, { "powi 8A 2026/27": "24 | 2026-08-01 Mo", "powi 8B 2026/27": "25 | 2026-08-01 Di", "powi 9A 2026/27": "23 | 2026-08-01 –", "powi 10A 2026/27": null });
  uhr(c, "2026-12-01"); await alt.kurs(c, "powi 10A", "Fr", 27); await vor(c, "2026-12-02"); await sind(c, { "powi 10A 2026/27": "27 | 2026-08-01 Fr" });
  assert.deepEqual(await alle(c, "SELECT COUNT(*) AS n FROM courses"), [{ n: 4 }]);
  const d = await ctx("2027-07-12"); await alt.kurs(d, "powi 8B", "Di", 25); await vor(d, "2027-08-10");   // „im laufenden“ (10.4) heißt: in dem, das beim Lauf gilt
  await sind(d, { "powi 8B 2026/27": null, "powi 8B 2027/28": "25 | 2027-08-01 Di" });
});
test("Gab es den Eintrag schon, seine Zeile in course_settings aber noch nicht (mirror_at leer), wird sie ab dem Tag der Änderung übernommen", async () => {
  const c = await ctx("2026-11-09"); await neu.klasse(c, "powi 8A 2026/27", "", null); await neu.klasse(c, "powi Q34-GK 2026/27", "", null); assert.deepEqual(await alle(c, "SELECT * FROM course_settings"), []);
  uhr(c, "2026-11-20"); await alt.kurs(c, "powi 8A", "Mo", 24); await alt.kurs(c, "powi Q3-GK", "Di", 17); await vor(c, "2026-11-25");
  await sind(c, { "powi 8A 2026/27": "24 | 2026-08-01 – | 2026-11-20 Mo", "powi Q34-GK 2026/27": "17 | 2026-08-01 – | 2026-11-20 Di | 2027-02-01 –" });
});
test("Ist unbekannt, was gespiegelt war, zählt nur, was dasteht – Leeres löscht nichts: Trägt der vorige Stand erst in der Q1 alles, dann in der Q2 nur den Stundenplan ein, bleibt die Schülerzahl", async () => {
  const c = await ctx("2026-11-09"); await neu.klasse(c, "powi Q12-GK 2026/27", "", null);
  uhr(c, "2026-11-20"); await alt.kurs(c, "powi Q1-GK", "Do", 20); uhr(c, "2026-11-21"); await alt.kurs(c, "powi Q2-GK", "Fr", null); await vor(c, "2026-11-25");
  await sind(c, { "powi Q12-GK 2026/27": "20 | 2026-08-01 – | 2026-11-20 Do | 2027-02-01 Fr" });
});
test("Q-Phase: Eine übernommene Zeile gilt nur für ihr Halbjahr – nur Q1-GK bzw. nur Q2-LK geändert, auch wenn das erste Halbjahr schon vorbei ist", async () => {
  const c = await ctx("2026-11-09"); await neu.klasse(c, "powi Q12-GK 2026/27", "Di", 20); await neu.klasse(c, "powi Q12-LK 2026/27", "Di", 15);
  uhr(c, "2026-11-20"); await alt.kurs(c, "powi Q1-GK", "Do", 20); await alt.kurs(c, "powi Q2-LK", "Fr", 14); await vor(c, "2026-11-25");
  await sind(c, { "powi Q12-GK 2026/27": "20 | 2026-08-01 Di | 2026-11-20 Do | 2027-02-01 Di", "powi Q12-LK 2026/27": "14 | 2026-08-01 Di | 2027-02-01 Fr" });
  uhr(c, "2027-02-10"); await alt.kurs(c, "powi Q2-GK", "Mo", 20); await alt.kurs(c, "powi Q1-LK", "Mo", 14); await vor(c, "2027-02-12");
  await sind(c, { "powi Q12-GK 2026/27": "20 | 2026-08-01 Di | 2026-11-20 Do | 2027-02-01 Di | 2027-02-10 Mo" }); assert.match(await eintrag(c, "powi Q12-LK 2026/27"), / \| 2027-02-01 Fr$/);
  uhr(c, "2027-02-15"); await alt.kurs(c, "powi Q2-GK", "Mo", 22); uhr(c, "2027-02-16"); await alt.kurs(c, "powi Q1-GK", "Do", 24); await vor(c, "2027-02-18");   // eine Schülerzahl für beide Halbjahre: die spätere
  await sind(c, { "powi Q12-GK 2026/27": "24 | 2026-08-01 Di | 2026-11-20 Do | 2027-02-01 Di | 2027-02-10 Mo" });
});
test("Q-Phase: Hat der vorige Stand erst die Schülerzahl der Q1, dann nur den Stundenplan der Q2 geändert, bleibt die neue Schülerzahl", async () => {
  const c = await ctx("2026-11-09"); await neu.klasse(c, "powi Q12-GK 2026/27", "Di", 20);
  uhr(c, "2026-11-20"); await alt.kurs(c, "powi Q1-GK", "Di", 23); uhr(c, "2026-11-21"); await alt.kurs(c, "powi Q2-GK", "Fr", 20); await vor(c, "2026-11-25");   // die 20 stammt aus dem Spiegel
  await sind(c, { "powi Q12-GK 2026/27": "23 | 2026-08-01 Di | 2027-02-01 Fr" });
});
test("Q-Phase: Neuer Kurs im vorigen Stand mit einer Zeile nur für Q1-GK bzw. nur für Q4-LK – das zweite Halbjahr gilt erst ab dem 1. Februar", async () => {
  const c = await ctx("2026-11-20"); await alt.kurs(c, "powi Q1-GK", "Do", 20); await alt.kurs(c, "powi Q4-LK", "Fr", 13); await vor(c, "2026-11-25");
  await sind(c, { "powi Q12-GK 2026/27": "20 | 2026-08-01 Do", "powi Q34-LK 2026/27": "13 | 2026-08-01 – | 2027-02-01 Fr" });
});
test("Gemischter Kurs: Im vorigen Stand geänderte Klassen stehen im Eintrag; umgezogene Einheiten und Sitzungen gehören zum Kurs ihres Schuljahres", async () => {
  const c = await ctx("2026-11-09"); await neu.klasse(c, "evrel 8-K 2026/27", "Mo", 18, "8A+8B"); await neu.klasse(c, "evrel 8C 2026/27", "Di", 12); await neu.klasse(c, "ethik 9A 2026/27", "Do", 14);
  await alt.einheit(c, "evrel 8C", "früher", { start: "2026-03-02" }); await alt.einheit(c, "evrel 8C", "heute", { start: "2026-11-02" }); await alt.sitzungen(c, "evrel 8C", "heute", "2026-11-10");
  await vor(c, "2026-11-10");
  assert.deepEqual(await wohin(c), { früher: "8C → 8C 2025/26", heute: "8C → 8C 2026/27", "heute 2026-11-10": "8C → 8C 2026/27" });
  uhr(c, "2026-11-20"); await alt.klassen(c, "evrel 8", "8A+8B+8C"); await alt.klassen(c, "ethik 9", "9A+9B"); await alt.kurs(c, "evrel 8A", "Fr", 9); const { settings } = await dump(c); await vor(c, "2026-11-25");
  // 9-K im vorigen Stand neu: mit den Kurseinstellungen der ersten Klasse; Einstellungen zu 8A, die zum Kurs gehört, gelten nur als gesehen (10.4); leere Einträge der Klassen fallen weg (3.5)
  await sind(c, { "evrel 8-K 2026/27": "18 | 2026-08-01 Mo | 8A+8B+8C", "ethik 9-K 2026/27": "14 | 2026-08-01 Do | 9A+9B", "evrel 8A 2026/27": null, "evrel 8C 2026/27": null, "ethik 9A 2026/27": null });
  assert.deepEqual(await wohin(c), { früher: "8-K → 8-K 2025/26", heute: "8-K → 8-K 2026/27", "heute 2026-11-10": "8-K → 8-K 2026/27" }); assert.deepEqual((await dump(c)).settings, settings);
  uhr(c, "2026-12-01"); await alt.klassen(c, "evrel 8", "8B+8C"); await vor(c, "2026-12-02"); await sind(c, { "evrel 8-K 2026/27": "18 | 2026-08-01 Mo | 8B+8C" });
});
test("Gemischter Kurs: Leere Einträge der Klassen fallen nur weg, wenn der vorige Stand sie zusammengelegt hat, und nur in diesem Schuljahr – eine danach von Hand angelegte Klasse bleibt", async () => {
  const c = await ctx("2026-06-15"); await neu.klasse(c, "evrel 8C 2025/26", "Di", 12); await neu.klasse(c, "evrel 8C 2026/27", "Di", 13); await neu.klasse(c, "evrel 8-K 2026/27", "Mo", 18, "8A+8B"); await vor(c, "2026-08-03");
  await sind(c, { "evrel 8C 2025/26": "12 | 2025-08-01 Di", "evrel 8C 2026/27": "13 | 2026-08-01 Di" });
  uhr(c, "2026-09-07"); await alt.klassen(c, "evrel 8", "8A+8B+8C"); await vor(c, "2026-09-09");
  await sind(c, { "evrel 8C 2025/26": "12 | 2025-08-01 Di", "evrel 8C 2026/27": null, "evrel 8-K 2026/27": "18 | 2026-08-01 Mo | 8A+8B+8C" });
  await neu.klasse(c, "evrel 8C 2026/27", "Do", 5); for (const tag of ["2026-09-10", "2027-08-02"]) { await vor(c, tag); await sind(c, { "evrel 8C 2026/27": "5 | 2026-08-01 Do" }); }
});
test("… hat der gemischte Kurs in diesem Schuljahr weder Stundenplan noch Schülerzahl, übernimmt er sie vorher von der ersten Klasse, die etwas hat (3.5); hat er etwas, behält er es", async () => {
  // den Kurs gibt es nur aus dem Vorjahr, die Klassen für das neue Schuljahr hat die Lehrkraft schon angelegt; zusammengelegt wird im August oder schon im Juli
  for (const [angelegt, zusammen] of [["2027-08-09", "2027-08-16"], ["2027-07-05", "2027-07-12"]]) {
    const c = await ctx("2027-06-15"); await neu.klasse(c, "evrel 8-K 2026/27", "Mo", 18, "8A+8B");
    uhr(c, angelegt); await neu.klasse(c, "evrel 8B 2027/28", "", null); await neu.klasse(c, "evrel 8C 2027/28", "Di", 12); await neu.klasse(c, "evrel 8D 2027/28", "Fr", 9);
    uhr(c, zusammen); await alt.klassen(c, "evrel 8", "8B+8C+8D"); await vor(c, "2027-08-20");
    await sind(c, { "evrel 8-K 2027/28": "12 | 2027-08-01 Di | 8B+8C+8D", "evrel 8B 2027/28": null, "evrel 8C 2027/28": null, "evrel 8D 2027/28": null });
  }
  // … oder er ist wieder geleert worden
  const c = await ctx("2026-11-09"), kurs = await neu.klasse(c, "evrel 8-K 2026/27", "Mo", 18, "8A+8B"); await neu.klasse(c, "evrel 8C 2026/27", "Di", 12); await neu.geleert(c, kurs);
  uhr(c, "2026-11-20"); await alt.klassen(c, "evrel 8", "8A+8B+8C"); await vor(c, "2026-11-25");
  await sind(c, { "evrel 8-K 2026/27": "12 | 2026-08-01 Di | 8A+8B+8C", "evrel 8C 2026/27": null });
  // nur die Schülerzahl eingetragen: Sie bleibt, und den Stundenplan übernimmt er
  const d = await ctx("2026-11-09"); await neu.klasse(d, "evrel 8-K 2026/27", "", 18, "8A+8B"); await neu.klasse(d, "evrel 8C 2026/27", "Di", 12);
  uhr(d, "2026-11-20"); await alt.klassen(d, "evrel 8", "8A+8B+8C"); await vor(d, "2026-11-25");
  await sind(d, { "evrel 8-K 2026/27": "18 | 2026-08-01 Di | 8A+8B+8C", "evrel 8C 2026/27": null });
});
test("… auch, wenn die Klasse schon eine Einheit hat und der Eintrag des Kurses erst mit ihr entsteht: Es gelten die Kurseinstellungen der Klasse, nicht der Stundenplan der Einheit", async () => {
  const c = await ctx("2027-06-15"); await neu.klasse(c, "evrel 8-K 2026/27", "Mo", 18, "8A+8B");
  uhr(c, "2027-08-09"); await neu.klasse(c, "evrel 8C 2027/28", "Di", 12); await neu.einheit(c, "evrel 8C", "mit Einheit", { start: "2027-08-16", weekdays: plan("Do") });
  uhr(c, "2027-08-16"); await alt.klassen(c, "evrel 8", "8A+8B+8C"); await vor(c, "2027-08-20");
  await sind(c, { "evrel 8-K 2026/27": "18 | 2026-08-01 Mo | 8A+8B", "evrel 8-K 2027/28": "12 | 2027-08-01 Di | 8A+8B+8C", "evrel 8C 2027/28": null });
  // ebenso, wenn der vorige Stand für den Kurs dabei nur die Schülerzahl geändert hat
  const d = await ctx("2027-06-15"); await neu.klasse(d, "evrel 8-K 2026/27", "Mo", 18, "8A+8B"); await alt.einheit(d, "evrel 8-K", "e1", { start: "2027-08-23", end: "2027-10-01", weekdays: plan("Do") });
  uhr(d, "2027-08-09"); await neu.klasse(d, "evrel 8C 2027/28", "Di", 12);
  uhr(d, "2027-08-16"); await alt.kurs(d, "evrel 8-K", "Mo", 20); await alt.klassen(d, "evrel 8", "8A+8B+8C"); await vor(d, "2027-08-20");
  await sind(d, { "evrel 8-K 2027/28": "20 | 2027-08-01 Di | 8A+8B+8C", "evrel 8C 2027/28": null });
});
test("Gehörte eine Klasse nur im vorigen Schuljahr zum gemischten Kurs, bekommt sie durch neue Kurseinstellungen ihren Eintrag; gehört sie jetzt dazu, bekommt sie keinen", async () => {
  const c = await ctx("2026-06-15"); await neu.klasse(c, "evrel 8-K 2025/26", "Mo", 18, "8A+8B"); await neu.klasse(c, "evrel 8-K 2026/27", "Do", 17, "8B+8C"); await nachts(c, "2026-08-01");
  uhr(c, "2026-11-20"); for (const k of ["8A", "8B", "8C"]) await alt.kurs(c, "evrel " + k, "Fr", 9); await vor(c, "2026-11-25");
  await sind(c, { "evrel 8A 2026/27": "9 | 2026-08-01 Fr", "evrel 8B 2026/27": null, "evrel 8C 2026/27": null, "evrel 8-K 2026/27": "17 | 2026-08-01 Do | 8B+8C" });
});
test("… auch über den 1. August: Gehört die Klasse im neuen Schuljahr zum gemischten Kurs oder gehörte sie bei der Änderung dazu, entsteht kein eigener Eintrag", async () => {
  const c = await ctx("2027-07-12"); await neu.klasse(c, "evrel 8-K 2026/27", "Mo", 18, "8A"); await neu.klasse(c, "evrel 8-K 2027/28", "Do", 17, "8B");
  uhr(c, "2027-07-20"); for (const k of ["8A", "8B", "8C"]) await alt.kurs(c, "evrel " + k, "Fr", 9); await vor(c, "2027-08-24");
  await sind(c, { "evrel 8A 2026/27": null, "evrel 8A 2027/28": null, "evrel 8B 2026/27": null, "evrel 8B 2027/28": null, "evrel 8C 2027/28": "9 | 2027-08-01 Fr" });
});
test("… hat der vorige Stand sie aus dem Kurs genommen und ihr eigene Kurseinstellungen gegeben, bekommt sie ihren Eintrag, auch im neuen Schuljahr – wann er sie herausnahm, steht nirgends", async () => {
  for (const [tag, jahr, kurs] of [["2026-11-25", "2026/27", { "evrel 8-K 2026/27": "18 | 2026-08-01 Mo | 8A" }], ["2027-08-24", "2027/28", { "evrel 8-K 2026/27": "18 | 2026-08-01 Mo | 8A+8B", "evrel 8-K 2027/28": "– | 2027-08-01 – | 8A", "evrel 8B 2026/27": null }]]) {
    const c = await ctx("2026-11-09"); await neu.klasse(c, "evrel 8-K 2026/27", "Mo", 18, "8A+8B");
    uhr(c, "2026-11-20"); await alt.klassen(c, "evrel 8", "8A"); await alt.kurs(c, "evrel 8B", "Fr", 9); await vor(c, tag);
    await sind(c, { ...kurs, ["evrel 8B " + jahr]: "9 | " + jahr.slice(0, 4) + "-08-01 Fr" }, tag);
  }
});
test("… auch dann, wenn der Kurs im neuen Schuljahr schon einen Eintrag hat: aus geänderten Kurseinstellungen oder durch eine Einheit, die im neuen Schuljahr beginnt", async () => {
  const c = await ctx("2026-11-09"); await neu.klasse(c, "evrel 8-K 2026/27", "Mo", 18, "8A+8B");
  uhr(c, "2026-11-20"); await alt.klassen(c, "evrel 8", "8A"); await alt.kurs(c, "evrel 8B", "Fr", 9);
  uhr(c, "2027-08-16"); await alt.kurs(c, "evrel 8-K", "Do", 18); await vor(c, "2027-08-24");
  await sind(c, { "evrel 8-K 2027/28": "– | 2027-08-01 Do | 8A", "evrel 8B 2027/28": "9 | 2027-08-01 Fr" });
  const d = await ctx("2026-11-09"); await neu.klasse(d, "evrel 8-K 2026/27", "", null, "8B");
  await alt.einheit(d, "evrel 8-K", "e1", { start: "2027-11-08", end: "2027-12-20", weekdays: plan("Di") }); await alt.kurs(d, "evrel 8B", "Do", null);
  uhr(d, "2027-08-16"); await alt.klassen(d, "evrel 8", "8A"); await vor(d, "2027-08-17"); await sind(d, { "evrel 8B 2027/28": "– | 2027-08-01 Do" });
});
test("Entsteht nach dem Spiegeln der Eintrag eines früheren Schuljahres (Sitzung mit älterem Datum), zählt weiter, was wirklich gespiegelt war: geleert, unverändert gespeichert, nur die Schülerzahl", async () => {
  const lage = async (geplant) => {
    const c = await ctx("2026-06-15"), id = await neu.klasse(c, "powi 8A 2026/27", "Mo", 21); uhr(c, "2026-09-07");
    await L.createLesson(c.db, { subject: "powi", klass: "8A", title: "älter", date: "2026-06-10", durationMin: 45 }, c.now); if (geplant) await neu.geplant(c, id, "2027-01-13", "Di"); return c;
  };
  const c = await lage(false); uhr(c, "2026-09-07", "12:00"); await alt.kurs(c, "powi 8A", "", null); await vor(c, "2026-09-08"); await sind(c, { "powi 8A 2026/27": "– | 2026-08-01 Mo | 2026-09-07 –" });
  for (const zahl of [21, 22]) {
    const d = await lage(true); uhr(d, "2027-01-20"); await liest(d, { "powi 8A": "Mo 21" }); await alt.kurs(d, "powi 8A", "Mo", zahl); await vor(d, "2027-01-21");
    await sind(d, { "powi 8A 2026/27": zahl + " | 2026-08-01 Mo | 2027-01-13 Di" });
  }
});
test("Grundschulkurs im vorigen Stand angelegt, geändert (Stundenplan, Schuljahr) und gelöscht: Der Eintrag mit derselben Kennung folgt", async () => {
  const c = await ctx("2026-11-09"), a = await neu.gs(c, 2, "2026/27", "Di", 21), b = await neu.gs(c, 3, "2026/27", "Do", 19), weg = await neu.gs(c, 4, "2026/27", "Mo", 17), n = "gs0a1b2c3d";
  uhr(c, "2026-11-20"); await alt.kurs(c, "gs " + a, "Fr", 22); await alt.gsAendern(c, b, 4, "2027/28"); await alt.gsLoeschen(c, weg); await alt.gsNeu(c, n, 1, "2027/28", "Mo", 16); await vor(c, "2026-11-25");
  await sind(c, { ["gs " + a + " 2026/27"]: "22 | 2026-08-01 Di | 2026-11-20 Fr", ["gs " + b + " 2026/27"]: null, ["gs " + b + " 2027/28"]: "19 | 2027-08-01 Do", ["gs " + n + " 2027/28"]: "16 | 2027-08-01 Mo" });
  assert.deepEqual((await alle(c, "SELECT id FROM courses")).map((x) => x.id).sort(), [a, b, n].sort());
  assert.deepEqual(await alle(c, "SELECT course_id FROM course_times WHERE course_id=?1 UNION SELECT klass FROM course_settings WHERE klass=?1", weg), []);
});
test("Jede übernommene Änderung am Stundenplan setzt auch courses.updated_at (6), auch der Wechsel des Schuljahres in der Grundschule; Unberührtes behält seines", async () => {
  const c = await ctx("2026-11-09"), davor = c.now, g = await neu.gs(c, 2, "2026/27", "Di", 21); await neu.klasse(c, "powi 8A 2026/27", "Mo", 24); await neu.klasse(c, "powi 8B 2026/27", "Mo", 23);
  uhr(c, "2026-11-20"); await alt.kurs(c, "powi 8A", "Do", 24); await alt.gsAendern(c, g, 3, "2027/28"); await vor(c, "2026-11-25");
  assert.deepEqual(Object.fromEntries((await alle(c, "SELECT group_key, updated_at FROM courses")).map((x) => [x.group_key, x.updated_at > davor])), { "8A": true, "8B": false, [g]: true });
});
test("Einheit und Sitzung, im vorigen Stand ohne course_id angelegt, bekommen ihren Eintrag; was schon einen hatte, behält ihn auch mit neuem Beginn", async () => {
  const c = await ctx("2026-11-09"); await neu.geplant(c, await neu.klasse(c, "powi 8A 2026/27", "Mo", 24), "2027-01-13", "Do");
  const u = await neu.einheit(c, "powi 8A", "schon da", { start: "2026-11-02", end: "2027-02-26" }), [{ times_before: stand }] = await alle(c, "SELECT times_before FROM units"); assert.ok(stand);
  uhr(c, "2026-11-20"); await alt.einheit(c, "powi 8A", "neu", { start: "2026-11-23", weekdays: plan("Mo") });
  await alt.sitzungen(c, "powi 8A", "neu", "2026-11-23", "2026-11-30"); await alt.sitzungen(c, "powi 8A", u.id, "2026-11-23");
  const params = JSON.stringify({ start: "2027-09-06", weekdays: plan("Fr") });   // „schon da“ beginnt jetzt im nächsten Schuljahr: course_id ändert sich nie von selbst (3.4)
  assert.deepEqual(await alle(c, ALT.einheitAendern, u.id, params, c.now, "lehrkraft", u.version), [{ version: u.version + 1 }]);
  await alt.einheit(c, "powi Q2-GK", "Q2", { start: "2027-02-08", weekdays: plan("Fr") }); await alt.lose(c, "powi 9B", "2026-11-27"); await alt.lose(c, "powi 8A", "2026-11-30"); await vor(c, "2026-11-25");
  const a = "8A → 8A 2026/27", soll = { "schon da": a, [u.id + " 2026-11-23"]: a, neu: a, "neu 2026-11-23": a, "neu 2026-11-30": a, "lose 2026-11-30": a };
  assert.deepEqual(await wohin(c), { ...soll, Q2: "Q2-GK → Q12-GK 2026/27", "lose 2026-11-27": "9B → 9B 2026/27" });
  assert.deepEqual(await alle(c, "SELECT times_before, params, version, source FROM units WHERE id=?1", u.id), [{ times_before: stand, params, version: u.version + 1, source: "lehrkraft" }]);
  await sind(c, { "powi 8A 2026/27": "24 | 2026-08-01 Mo | 2027-01-13 Do", "powi Q12-GK 2026/27": "– | 2026-08-01 – | 2027-02-01 Fr" });   // eine Einheit ändert den Stundenplan der Klasse nicht
});

/* ---------- Über den 1. August hinweg ---------- */
/* Juni 2027: 8A und Q12-GK haben schon einen Eintrag für 2027/28, 8B und der gemischte Kurs 9-K nur einen für 2026/27 */
async function sommer() {
  const c = await ctx("2027-06-15"); await neu.klasse(c, "powi 8A 2026/27", "Mo", 24); await neu.klasse(c, "powi 8A 2027/28", "Fr", 22); await neu.klasse(c, "powi 8B 2026/27", "Di", 23);
  await neu.klasse(c, "powi Q12-GK 2026/27", "Mo", 20); await neu.klasse(c, "powi Q12-GK 2027/28", "Fr", 19); await neu.klasse(c, "evrel 9-K 2026/27", "Do", 17, "9A+9B"); return c;
}
test("Über den 1. August ohne Änderung: Kein Eintrag ändert sich, es entsteht keiner, nur der Spiegel wechselt ins neue Schuljahr", async () => {
  const c = await sommer(), davor = await dump(c); await vor(c, "2027-08-10"); assert.deepEqual({ ...await dump(c), course_settings: 0 }, { ...davor, course_settings: 0 });
  await liest(c, { "powi 8A": "Fr 22", "powi 8B": "Di 23", "powi Q1-GK": "Fr 19", "powi Q2-GK": "Fr 19", "evrel 9-K": "Do 17 | 9A+9B" });
});
test("Änderung im Juli, wieder vorwärts im August: Sie gehört ab ihrem Tag ins alte Schuljahr; der Eintrag des neuen bleibt, und es entsteht keiner", async () => {
  const c = await sommer(); uhr(c, "2027-07-12"); await alt.kurs(c, "powi 8A", "Do", 26); await alt.kurs(c, "powi 8B", "Do", 25); await alt.kurs(c, "powi Q2-GK", "Do", 21); await vor(c, "2027-08-10");
  await sind(c, { "powi 8A 2026/27": "26 | 2026-08-01 Mo | 2027-07-12 Do", "powi 8A 2027/28": "22 | 2027-08-01 Fr", "powi 8B 2026/27": "25 | 2026-08-01 Di | 2027-07-12 Do", "powi 8B 2027/28": null,
    "powi Q12-GK 2026/27": "21 | 2026-08-01 Mo | 2027-07-12 Do", "powi Q12-GK 2027/28": "19 | 2027-08-01 Fr" });
});
test("Änderung im August: Sie gilt ab ihrem Tag im neuen Schuljahr – fehlt dessen Eintrag, entsteht er ab dem 1. August; der des alten bleibt", async () => {
  const c = await sommer(); uhr(c, "2027-08-01", "00:15"); await alt.kurs(c, "powi 8B", "Do", 25);   // in UTC noch der 31. Juli
  uhr(c, "2027-08-16"); await alt.kurs(c, "powi 8A", "Do", 26); await alt.kurs(c, "powi Q1-GK", "Do", 21); await alt.kurs(c, "evrel 9-K", "", null); await vor(c, "2027-08-20");
  await sind(c, { "powi 8A 2026/27": "24 | 2026-08-01 Mo", "powi 8A 2027/28": "26 | 2027-08-01 Fr | 2027-08-16 Do", "powi 8B 2026/27": "23 | 2026-08-01 Di", "powi 8B 2027/28": "25 | 2027-08-01 Do",
    "powi Q12-GK 2026/27": "20 | 2026-08-01 Mo", "powi Q12-GK 2027/28": "21 | 2027-08-01 Fr | 2027-08-16 Do | 2028-02-01 Fr", "evrel 9-K 2026/27": "17 | 2026-08-01 Do | 9A+9B" });
});
test("Nach dem 1. August zählt nur, was der vorige Stand wirklich geändert hat – nicht Stundenplan oder Schülerzahl des Vorjahres, die er aus dem Spiegel mitspeichert", async () => {
  const c = await sommer(); await neu.klasse(c, "powi 9A 2026/27", "Mo", 24); await neu.klasse(c, "powi 9A 2027/28", "Fr", 22);
  uhr(c, "2027-08-16"); await liest(c, { "powi 8A": "Mo 24", "powi 9A": "Mo 24" });   // der vorige Stand zeigt noch 2026/27; er ändert in der 8A nur die Zahl, in der 9A nur den Plan
  await alt.kurs(c, "powi 8A", "Mo", 25); await alt.kurs(c, "powi 9A", "Do", 24); await vor(c, "2027-08-20");
  await sind(c, { "powi 8A 2027/28": "25 | 2027-08-01 Fr", "powi 9A 2027/28": "22 | 2027-08-01 Fr | 2027-08-16 Do", "powi 8A 2026/27": "24 | 2026-08-01 Mo", "powi 9A 2026/27": "24 | 2026-08-01 Mo" });
});
test("… auch wenn es nur den vergangenen Eintrag gibt: Der neue hat genau das Geänderte; unverändert oder leer gespeichert, entsteht keiner; der vergangene bleibt", async () => {
  const c = await sommer(), old = {}; for (const k of ["8C", "8D", "8E"]) await neu.klasse(c, "powi " + k + " 2026/27", "Di", 23);
  uhr(c, "2027-08-16"); await alt.kurs(c, "powi 8B", "Di", 25); await alt.kurs(c, "powi 8C", "Do", 23); await alt.kurs(c, "powi 8D", "Di", 23); await alt.kurs(c, "powi 8E", "", null);
  await alt.kurs(c, "powi Q2-GK", "Mo", 21); await vor(c, "2027-08-20"); for (const k of "BCDE") old["powi 8" + k + " 2026/27"] = "23 | 2026-08-01 Di";
  await sind(c, { "powi 8B 2027/28": "25 | 2027-08-01 –", "powi 8C 2027/28": "– | 2027-08-01 Do", "powi 8D 2027/28": null, "powi 8E 2027/28": null, ...old });
  const d = await ctx("2027-06-15"); await neu.klasse(d, "powi Q34-GK 2026/27", "Mo", 13);   // … ebenso in der Q-Phase: nur die Zahl, danach in der anderen Hälfte nur der Plan
  uhr(d, "2027-08-16"); await alt.kurs(d, "powi Q3-GK", "Mo", 14); uhr(d, "2027-08-17"); await alt.kurs(d, "powi Q4-GK", "Fr", 13); await vor(d, "2027-08-20");
  await sind(d, { "powi Q34-GK 2026/27": "13 | 2026-08-01 Mo", "powi Q34-GK 2027/28": "14 | 2027-08-01 – | 2028-02-01 Fr" });
});
test("Eine Änderung aus dem Juli bleibt im alten Schuljahr, auch wenn der neue Eintrag erst danach aus einem anderen Grund entsteht (eine Einheit des vorigen Standes)", async () => {
  const c = await sommer(); await neu.klasse(c, "powi Q34-GK 2026/27", "Mo", 13);
  uhr(c, "2027-07-12"); await alt.kurs(c, "powi 8B", "Di", 25); await alt.kurs(c, "powi Q4-GK", "Do", 14); uhr(c, "2027-08-16");
  for (const k of ["8B", "Q3-GK"]) await alt.einheit(c, "powi " + k, "neu " + k, { start: "2027-08-30", weekdays: plan("Fr") });
  await vor(c, "2027-08-20");
  await sind(c, { "powi 8B 2026/27": "25 | 2026-08-01 Di", "powi 8B 2027/28": "– | 2027-08-01 Fr", "powi Q34-GK 2026/27": "14 | 2026-08-01 Mo | 2027-07-12 Do", "powi Q34-GK 2027/28": "– | 2027-08-01 Fr" });
});
test("Q-Phase nach dem 1. August: Entsteht der Eintrag durch die Änderung an einem Halbjahr, bekommt das andere nicht den gespiegelten Stundenplan des Vorjahres", async () => {
  const c = await ctx("2027-06-15"); await neu.klasse(c, "powi Q12-LK 2026/27", "Mo", 15); await neu.klasse(c, "powi Q34-LK 2026/27", "Mo", 13);
  uhr(c, "2027-08-16"); await alt.kurs(c, "powi Q1-LK", "Do", 16); await alt.kurs(c, "powi Q4-LK", "Fr", 14); await vor(c, "2027-08-20");
  const a = await eintrag(c, "powi Q12-LK 2027/28"), b = await eintrag(c, "powi Q34-LK 2027/28");
  assert.match(a, /^16 \| 2027-08-01 Do/); assert.match(b, /^14 \| .*2028-02-01 Fr$/); assert.doesNotMatch(a + " und " + b, /Mo/);
});
test("Nach dem 1. August wandern die Klassen des Vorjahres nicht in den neuen Eintrag, wenn dort eigene stehen – auch nicht, wenn er früher schon gespiegelt war", async () => {
  for (const [zuerst, geaendert] of [["2026/27", ""], ["2026/27", "8A+8B+8E"], ["2027/28", ""]]) {   // 2027/28 zuerst angelegt: Er war schon einmal der Eintrag von heute
    const c = await ctx("2027-06-15"), anlegen = { "2026/27": () => neu.klasse(c, "evrel 8-K 2026/27", "Mo", 18, "8A+8B"), "2027/28": () => neu.klasse(c, "evrel 8-K 2027/28", "Do", 17, "8C+8D") };
    await anlegen[zuerst](); await anlegen[zuerst === "2026/27" ? "2027/28" : "2026/27"](); await liest(c, { "evrel 8-K": "Mo 18 | 8A+8B" });
    if (geaendert) { uhr(c, "2027-07-12"); await alt.klassen(c, "evrel 8", geaendert); }
    await vor(c, "2027-08-10"); await sind(c, { "evrel 8-K 2027/28": "17 | 2027-08-01 Do | 8C+8D" }); await liest(c, { "evrel 8-K": "Do 17 | 8C+8D" });
  }
});
test("Gemischter Kurs im neuen Schuljahr: Stellt der vorige Stand die Klassen auf die Liste des Vorjahres zurück, wird auch das übernommen", async () => {
  const c = await ctx("2027-06-15"); await neu.klasse(c, "evrel 8-K 2026/27", "Mo", 18, "8A+8B"); await neu.klasse(c, "evrel 8-K 2027/28", "Do", 17, "8A+8B+8C");
  await nachts(c, "2027-08-01"); await liest(c, { "evrel 8-K": "Do 17 | 8A+8B+8C" });
  uhr(c, "2027-09-06"); await alt.klassen(c, "evrel 8", "8A+8B"); await vor(c, "2027-09-08"); await sind(c, { "evrel 8-K 2027/28": "17 | 2027-08-01 Do | 8A+8B" });
});
test("Gemischter Kurs nur mit vergangenem Eintrag: Ändert der vorige Stand die Klassen, entsteht der Eintrag des laufenden Schuljahres; der vergangene bleibt, wie er war", async () => {
  const c = await ctx("2027-06-15"); await neu.klasse(c, "evrel 8-K 2026/27", "Mo", 18, "8A+8B"); await vor(c, "2027-08-10");
  await sind(c, { "evrel 8-K 2027/28": null });   // ohne Änderung entsteht nichts
  uhr(c, "2027-08-16"); await alt.klassen(c, "evrel 8", "8C+8D"); await vor(c, "2027-08-20");
  await sind(c, { "evrel 8-K 2026/27": "18 | 2026-08-01 Mo | 8A+8B", "evrel 8-K 2027/28": "– | 2027-08-01 – | 8C+8D" });
  // … auch, wenn der vergangene nie Klassen hatte: Sie gehören nicht nachträglich zu ihm
  const d = await ctx("2027-06-15"); await neu.kurs(d, "evrel 8-K", "Mo", 18); uhr(d, "2027-08-16"); await alt.klassen(d, "evrel 8", "8C+8D"); await vor(d, "2027-08-20");
  await sind(d, { "evrel 8-K 2026/27": "18 | 2026-08-01 Mo", "evrel 8-K 2027/28": "– | 2027-08-01 – | 8C+8D" });
});
test("Über den 1. August: Einheiten und Sitzungen des vorigen Standes gehören ins Schuljahr ihrer Termine, in der Grundschule in das ihres Kurses", async () => {
  const c = await sommer(), g = await neu.gs(c, 2, "2026/27", "Di", 21), h = await neu.gs(c, 3, "2026/27", "Di", 20); uhr(c, "2027-07-12");
  await alt.einheit(c, "powi 8A", "Juli", { start: "2027-09-06" }); await alt.sitzungen(c, "powi 8A", "Juli", "2027-07-13", "2027-09-07"); await alt.lose(c, "powi 8A", "2027-07-14", "2027-09-01");
  await alt.einheit(c, "powi 8A", "August", { start: "2027-08-30" }); await alt.einheit(c, "powi 8A", "ohne Datum", {}); await alt.einheit(c, "powi Q2-GK", "Q2", { start: "2027-06-14" });
  await alt.einheit(c, "gs " + g, "Grundschule", { start: "2027-09-06" }); await alt.kurs(c, "gs " + g, "Do", 21); await alt.gsAendern(c, h, 4, "2027/28");
  uhr(c, "2027-08-03"); await alt.kurs(c, "gs " + h, "Fr", 18); await vor(c, "2027-08-10"); const a = "8A → 8A 2026/27", b = "8A → 8A 2027/28";
  assert.deepEqual(await wohin(c), { Juli: a, "Juli 2027-07-13": a, "Juli 2027-09-07": a, "lose 2027-07-14": a, August: b, "ohne Datum": b, "lose 2027-09-01": b,
    Q2: "Q2-GK → Q12-GK 2026/27", Grundschule: g + " → " + g + " 2026/27" });
  await sind(c, { ["gs " + g + " 2026/27"]: "21 | 2026-08-01 Di | 2027-07-12 Do", ["gs " + h + " 2026/27"]: null, ["gs " + h + " 2027/28"]: "18 | 2027-08-01 Di | 2027-08-03 Fr" });
});
