// Umbau 3.H3 B–F: Kompetenzbereiche je Fach und eine Kompetenz je Stunde (nur Gymnasium). Erwartungen aus docs/umbau/pakete/3-H3.md und docs/umbau/DATENMODELL.md 8.
// Alle Namen von Kompetenzbereichen sind erfunden (bis auf die Glieder der Reihenfolge in Politik und Wirtschaft).
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { register } from "node:module";
register("data:text/javascript," + encodeURIComponent('export async function resolve(s, c, n) { return s === "cloudflare:workers" ? { url: "data:text/javascript,export class DurableObject {}", shortCircuit: true } : n(s, c); }'));
const P = await import("../../public/planning.js"), S = await import("../../public/shared.js"), C = await import("../../public/competences.js"), SH = await import("../../public/sharelib.js");
const WC = await import("../../worker/competences.js"), U = await import("../../worker/units.js"), L = await import("../../worker/lessons.js"), ST = await import("../../worker/student.js"),
  PA = await import("../../worker/parents.js"), KL = await import("../../worker/colleagues.js"), { routeMcp } = await import("../../worker/mcp.js"), B_ = await import("../../worker/bases.js"),
  UF = await import("../../public/unitfile.js"), SP = await import("../../public/sharepdf.js");
const { fakeCtx } = await import("./fake-d1.mjs"), F = await import("./stop-fixtures.mjs"), { sha256Hex } = await import("../../worker/lib.js"), { setSetting } = await import("../../worker/db.js");

const TOKEN = "lehrkraft-token-123", STOKEN = "schueler-token-123", DEV = "dddddddddddddddd", GS = "gs1a2b3c4d", NOW = Date.parse("2026-11-10T10:00:00Z");
const src = (f) => readFileSync(new URL("../../" + f, import.meta.url), "utf8");
const A = "Erfundene Analyse", B = "Erfundenes Urteil", H = "Erfundene Handlung", X = "Erfundener Bereich X";

/* ---------- reine Regeln ---------- */
test("checkNames (DM 8.2): 1–12 Namen bis 80 Zeichen, ohne Doppelte und Steuerzeichen – nie gekürzt", () => {
  assert.deepEqual(C.checkNames(["  Eins  zwei ", "Drei"]), { names: ["Eins zwei", "Drei"] });
  assert.deepEqual(C.checkNames(Array.from({ length: 12 }, (_, i) => "N" + i)).names.length, 12);
  assert.ok(C.checkNames(["Ä".repeat(80)]).names);
  for (const bad of [[], null, "Eins", {}, Array.from({ length: 13 }, (_, i) => "N" + i), ["Ä".repeat(81)], [""], ["   "], [1], ["a\nb"], ["a\u0000b"], ["a\u2028b"], ["Eins", "eins"], ["Eins", " EINS "], ["Ei„ns"], ["a\"b"], ["a“"]])
    assert.ok(C.checkNames(bad).error, JSON.stringify(bad));
});

test("competenceState: jede Zeile der Tabelle aus 3.H3 B (bestätigt, vorgelegt, ersatz, fehlt)", () => {
  const sek1 = { names: ["S"] }, ob = { names: ["O"] };
  const state = (lists, docs, level) => { const s = C.competenceState(lists, docs, level); return [s.state, s.names, s.from, s.doc]; };
  assert.deepEqual(state({ sek1 }, {}, "sek1"), ["bestaetigt", ["S"], "sek1", null]);
  assert.deepEqual(state({ ob }, {}, "ob"), ["bestaetigt", ["O"], "ob", null]);
  assert.deepEqual(state({}, { kcSek1: true }, "sek1"), ["vorgelegt", [], null, "kc-sek1"]);
  assert.deepEqual(state({}, { kcgo: true }, "sek1"), ["fehlt", [], null, null], "das KCGO hilft der Sek I nicht");
  assert.deepEqual(state({ sek1 }, { kcgo: true }, "ob"), ["vorgelegt", ["S"], "sek1", "kcgo"]);
  assert.deepEqual(state({}, { kcgo: true }, "ob"), ["vorgelegt", [], null, "kcgo"]);
  assert.deepEqual(state({ sek1 }, { kcSek1: true }, "ob"), ["ersatz", ["S"], "sek1", null]);
  assert.deepEqual(state({}, { kcSek1: true }, "ob"), ["vorgelegt", [], null, "kc-sek1"]);
  assert.deepEqual(state({}, {}, "ob"), ["fehlt", [], null, null]);
  assert.deepEqual(state({ sek1: { names: [] } }, {}, "sek1"), ["fehlt", [], null, null], "leere Liste zählt nicht");
});

test("geltende Liste (E40): Jahrgänge 5–10 sek1; E- und Q-Phase ob, sonst sek1", () => {
  const lists = { sek1: { names: ["S"] }, ob: { names: ["O"] } };
  assert.deepEqual([C.applicableList(lists, "8A"), C.applicableList(lists, "Q2-GK"), C.applicableList({ sek1: lists.sek1 }, "E-K"), C.applicableList({ ob: lists.ob }, "8A")], [["S"], ["O"], ["S"], []]);
  assert.deepEqual([C.upperListApplies(lists, "Q2-GK"), C.upperListApplies(lists, "8A"), C.upperListApplies({ sek1: lists.sek1 }, "Q2-GK")], [true, false, false]);
});

test("cleanKompetenz: nur Namen der Liste (Schreibweise der Liste), früher gespeicherte bleiben gültig, sonst verständliche Meldung", () => {
  const names = [A, B];
  assert.deepEqual(C.cleanKompetenz({ bereich: A.toUpperCase(), text: " Satz. " }, names), { value: { bereich: A, text: "Satz." } });
  assert.deepEqual(C.cleanKompetenz(undefined, names), { value: undefined });
  assert.deepEqual(C.cleanKompetenz(null, names), { value: null });
  assert.deepEqual(C.cleanKompetenz({ bereich: "Alt", text: "x" }, names, { bereich: "Alt", text: "" }), { value: { bereich: "Alt", text: "x" } });
  assert.match(C.cleanKompetenz({ bereich: "Fremd" }, names).error, /steht nicht in den geltenden Kompetenzbereichen \(„Erfundene Analyse“, „Erfundenes Urteil“\)/);
  assert.match(C.cleanKompetenz({ bereich: "Fremd" }, []).error, /save_kompetenzbereiche/);
  assert.match(C.cleanKompetenz({ bereich: A, text: "y".repeat(P.COMPETENCE_LIMITS.text + 1) }, names).error, /zu lang/);
  for (const bad of ["x", [], {}, { bereich: "  " }]) assert.ok(C.cleanKompetenz(bad, names).error, JSON.stringify(bad));
});

test("Laden einer Datei: Kompetenzen außerhalb der geltenden Liste fallen weg, die Meldung nennt ihre Zahl", () => {
  const rows = [{ stundenfrage: "1", kompetenz: { bereich: A.toUpperCase(), text: "bleibt" } }, { stundenfrage: "2", kompetenz: { bereich: X, text: "" } }, { stundenfrage: "3" }];
  const one = C.withoutUnlisted(rows, [A, B]);
  assert.deepEqual([one.dropped, one.rows.map((r) => r.kompetenz && r.kompetenz.text), one.rows[1], rows[1].kompetenz.bereich], [1, ["bleibt", undefined, undefined], { stundenfrage: "2" }, X]);
  assert.equal(C.withoutUnlisted(rows, []).dropped, 2, "ohne Liste fällt jede weg");
  assert.equal(C.droppedNote(0), "");
  assert.equal(C.droppedNote(1), " 1 Kompetenz steht nicht in den geltenden Kompetenzbereichen und wurde nicht übernommen.");
  assert.equal(C.droppedNote(2), " 2 Kompetenzen stehen nicht in den geltenden Kompetenzbereichen und wurden nicht übernommen.");
  const units = src("public/units.js");
  assert.ok(units.includes("withoutUnlisted(x.rows, names)") && units.includes("droppedNote(dropped)"), "die Seite nutzt beide");
});

test("Reihenfolge in Politik und Wirtschaft (DM 8.3, E41): Analyse → Urteil → Handlung; Zurückgehen erlaubt, fehlende Kompetenz bricht ab", () => {
  const rows = (...b) => b.map((bereich) => ({ kompetenz: bereich ? { bereich, text: "" } : undefined }));
  assert.deepEqual(P.kompetenzFolge(rows(A, B, H, A), [A, B, H]), []);
  assert.deepEqual(P.kompetenzFolge(rows(B, A, B), [A, B, H]), ["Stunde 1 zielt auf „Erfundenes Urteil“, vorher kommt aber noch keine Stunde zu „Erfundene Analyse“."]);
  assert.deepEqual(P.kompetenzFolge(rows(A, H, H), [A, B, H]), ["Stunde 2 zielt auf „Erfundene Handlung“, vorher kommt aber noch keine Stunde zu „Erfundenes Urteil“."]);
  assert.deepEqual(P.kompetenzFolge(rows(X, A), [A, B, H, X]), [], "andere Bereiche stehen außerhalb der Kette");
  assert.deepEqual(P.kompetenzFolge(rows(null, B), [A, B]), [], "fehlt vorher eine Kompetenz, meldet sie nichts");
  assert.deepEqual(P.kompetenzFolge(rows(H), [A, H]), ["Stunde 1 zielt auf „Erfundene Handlung“, vorher kommt aber noch keine Stunde zu „Erfundene Analyse“."], "Glied ohne Namen entfällt");
  assert.deepEqual(P.kompetenzFolge(rows("Analyse und Urteil"), ["Analyse und Urteil", H]), [], "ein Name mit zwei Gliedern zählt für beide");
});

test("In worker/ und public/ stehen keine Namen von Kompetenzbereichen (nur die Reihenfolge aus D)", () => {
  const re = /(Analyse|Urteils?|Handlungs?|Sach|Methoden|Deutungs?|Wahrnehmungs?|Dialog|Gestaltungs?)-?kompetenz/i;
  for (const dir of ["worker", "public"]) for (const f of readdirSync(new URL("../../" + dir + "/", import.meta.url)).filter((x) => x.endsWith(".js") || x.endsWith(".html")))
    assert.doesNotMatch(src(dir + "/" + f), re, dir + "/" + f);
});

/* ---------- Server ---------- */
const call = (token) => async (c, fn, method, path, body, ...args) => {
  const req = new Request("https://unterricks.test" + path, { method, headers: { ...(token ? { Authorization: "Bearer " + token } : {}), "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  try { const res = await fn({ ...c, request: req, ip: "1.2.3.4", waitUntil: () => {} }, ...args); return { status: res.status, data: await res.json() }; }
  catch (e) { return { status: e.status || 500, data: { error: e.message, code: e.code } }; }
};
const teacher = call(TOKEN), student = call(STOKEN), anon = call(null);
const mcp = async (c, name, args) => {
  const r = await teacher(c, (x) => routeMcp(x, "geheim"), "POST", "/mcp/geheim", { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } });
  return { text: r.data.result ? r.data.result.content[0].text : JSON.stringify(r.data), isError: !r.data.result || !!r.data.result.isError };
};
async function base(env = {}) {
  const c = fakeCtx({ SETTINGS_SECRET: "nur-test-geheimnis-123", ...env });
  c.now = NOW;
  await c.db.prepare("INSERT INTO teacher_tokens(token_hash, device_hash, created_at, expires_at, last_used) VALUES(?1, 'd', ?2, ?3, ?2)").bind(await sha256Hex(TOKEN), c.now, c.now + 30 * 86400e3).run();
  await setSetting(c.db, "mcp", { hash: await sha256Hex("mcp|geheim"), createdAt: 1 });
  return c;
}
const list = (c, subject, level, names, source = "lehrkraft") => WC.saveCompetences(c.db, subject, level, names, source, c.now);
const lists = async (c, subject) => (await WC.loadCompetences(c.db, subject)).lists;

test("Routen: nur die Lehrkraft (401), Fach, Stufe und Namen geprüft, Rumpf mit Grenze; vorige Liste zurückholen", async () => {
  const c = await base(), path = "/api/teacher/competences/powi";
  assert.equal((await anon(c, WC.routeCompetencesGet, "GET", path, undefined, "powi")).status, 401);
  assert.equal((await anon(c, WC.routeCompetencesPut, "PUT", path, { level: "sek1", names: [A] }, "powi")).status, 401);
  assert.equal((await student(c, WC.routeCompetencesGet, "GET", path, undefined, "powi")).status, 401, "auch kein Schülerzugang");
  assert.equal((await teacher(c, WC.routeCompetencesGet, "GET", path, undefined, "gs")).status, 400);
  const put = (body, subject = "powi") => teacher(c, WC.routeCompetencesPut, "PUT", path, body, subject);
  for (const body of [{ level: "ober", names: [A] }, { level: "sek1", names: [] }, { level: "sek1", names: ["a", "A"] }, { level: "sek1", restore: true }]) assert.equal((await put(body)).status, 400, JSON.stringify(body));
  assert.equal((await put({ level: "sek1", names: ["x".repeat(20000)] })).status, 413);
  let r = await put({ level: "sek1", names: [A, B] });
  assert.deepEqual([r.status, r.data.changed, r.data.lists.sek1.names, r.data.lists.sek1.source], [200, true, [A, B], "lehrkraft"]);
  assert.equal((await put({ level: "sek1", names: [A, B] })).data.changed, false, "unverändert");
  r = await put({ level: "sek1", names: [X] });
  assert.deepEqual([r.data.lists.sek1.names, r.data.lists.sek1.previous.names], [[X], [A, B]]);
  r = await put({ level: "sek1", restore: true });
  assert.deepEqual([r.data.lists.sek1.names, r.data.lists.sek1.previous.names], [[A, B], [X]]);
  assert.equal((await teacher(c, WC.routeCompetencesGet, "GET", path, undefined, "powi")).data.lists.ob, null);
});

test("save_kompetenzbereiche speichert eine bestätigte Liste nach DM 8.2 und lehnt alles andere ab", async () => {
  const c = await base();
  const neu = async (subject, klass) => (await teacher(c, U.routeUnitCreate, "POST", "/x", { subject, klass, title: "E", params: PARAMS })).data.unit;
  const powi = await neu("powi", "8B"), evrel = await neu("evrel", "8-K");
  c.db.raw.prepare("INSERT INTO gs_courses(id, grade, school_year, created_at, updated_at) VALUES(?, 2, '2026/27', 1, 1)").run(GS);
  const gs = await neu("gs", GS);
  const save = (args) => mcp(c, "save_kompetenzbereiche", args);
  for (const bad of [{ bereiche: [A] }, { unit_id: gs.id, bereiche: [A] }, { unit_id: powi.id, stufe: "x", bereiche: [A] }, { unit_id: powi.id, bereiche: [] }, { unit_id: powi.id, bereiche: ["a", "A"] },
    { unit_id: powi.id, bereiche: Array.from({ length: 13 }, (_, i) => "N" + i) }, { unit_id: powi.id, bereiche: ["y".repeat(81)] }, { unit_id: powi.id }]) {
    const r = await save(bad);
    assert.ok(r.isError, JSON.stringify(bad).slice(0, 80) + " " + r.text);
  }
  assert.equal((await lists(c, "powi")).sek1, null, "nichts gespeichert");
  const ok = await save({ unit_id: powi.id, bereiche: [A, B, H] });
  assert.ok(!ok.isError, ok.text);
  assert.deepEqual([(await lists(c, "powi")).sek1.names, (await lists(c, "powi")).sek1.source], [[A, B, H], "claude"], "Stufe nach der Klasse");
  assert.ok(!(await save({ unit_id: powi.id, stufe: "ob", bereiche: [X] })).isError);
  assert.deepEqual((await lists(c, "powi")).ob.names, [X]);
  // die Liste der Lehrkraft bleibt zurückholbar, auch wenn Claude sie zweimal ersetzt
  await list(c, "evrel", "sek1", [X]);
  await save({ unit_id: evrel.id, bereiche: [A] });
  await save({ unit_id: evrel.id, bereiche: [B] });
  assert.deepEqual((await lists(c, "evrel")).sek1.previous.names, [X]);
});

/* Einheit Jg. 8 mit zwei Stunden samt Sitzungen; die Kompetenz liegt in units.competences */
async function withUnit(c, { subject = "powi", klass = "8B", kompetenz = { bereich: A, text: "GEHEIMSATZ erklärt den Konflikt." } } = {}) {
  await list(c, subject, "sek1", [A, B, H]);
  const unit = (await teacher(c, U.routeUnitCreate, "POST", "/api/teacher/units", { subject, klass, title: "Einheit", params: { start: "2026-11-03", end: "2026-11-12", weekdays: [{ day: 2, minutes: 45, time: "08:00" }, { day: 4, minutes: 45, time: "08:00" }] } })).data.unit;
  const rows = [{ stundenfrage: "Stunde 1", ablauf: ["x"], ...(kompetenz ? { kompetenz } : {}) }, { stundenfrage: "Stunde 2", ablauf: ["y"] }];
  let u = (await teacher(c, U.routeUnitPatch, "PATCH", "/x", { plan: { lernaufgabe: "Produkt", schritte: [] }, rows, assignDates: true }, unit.id)).data.unit;
  u = (await teacher(c, U.routeUnitSessions, "POST", "/x", {}, u.id)).data.unit;
  return { u, ids: u.rows.map((r) => u.lessons.find((l) => l.row === r.uid).id) };
}

test("Schüler:innen und Eltern sehen nie eine Kompetenz (ihre Routen), Kolleg:innen schon", async () => {
  const c = await base();
  const { u, ids } = await withUnit(c);
  const l = (await teacher(c, L.routeLessonGet, "GET", "/x", undefined, ids[0])).data.lesson;
  c.db.raw.prepare("INSERT INTO student_devices(id, token_hash, klass, subject, created_at, last_seen, auth_until) VALUES(?, ?, '8B', 'powi', ?, ?, ?)").run(DEV, await sha256Hex(STOKEN), c.now, c.now, c.now + 3600e3);
  const join = await student(c, ST.routeStudentJoin, "POST", "/api/student/join", { code: l.code });
  const me = await student(c, ST.routeStudentMe, "GET", "/api/student/me");
  const view = await student(c, ST.routeStudentLesson, "GET", "/api/student/lessons/" + ids[0], undefined, ids[0]);
  const open = await student(c, ST.routeStudentOpen, "POST", "/api/student/open", { code: l.code });
  assert.deepEqual([join.status, me.status, view.status, open.status], [200, 200, 200, 200], JSON.stringify([join.data, view.data]).slice(0, 300));
  for (const x of [join, me, view, open]) assert.doesNotMatch(JSON.stringify(x.data), /GEHEIMSATZ|Erfundene|kompetenz/i);
  // Kolleg:innen dürfen sie sehen
  const link = (await teacher(c, KL.routeColleagueLinkCreate, "POST", "/x", { scope: "unit", id: u.id, name: "Frau Beispiel" })).data.link;
  const shared = await anon(c, KL.routeColleagueView, "POST", "/api/kollegium/ansicht", { token: link.url.split("/kollegium/")[1] });
  assert.match(JSON.stringify(shared.data), /Erfundene Analyse/);
  // Eltern (Grundschule): auch eine von Hand in die Spalte geschriebene Kompetenz erscheint nie
  c.db.raw.prepare("INSERT INTO gs_courses(id, grade, school_year, created_at, updated_at) VALUES(?, 2, '2026/27', 1, 1)").run(GS);
  const gsUnit = (await teacher(c, U.routeUnitCreate, "POST", "/x", { subject: "gs", klass: GS, title: "Mose", params: { start: "2026-11-02", end: "2026-11-19", weekdays: [{ day: 2, minutes: 45, time: "08:00" }] } })).data.unit;
  const uid = "aaaaaaaa";
  c.db.raw.prepare("UPDATE units SET rows=?, competences=? WHERE id=?").run(JSON.stringify([{ uid, stundenfrage: "Mose", ablauf: [] }]), JSON.stringify({ [uid]: { bereich: A, text: "GEHEIMSATZ" } }), gsUnit.id);
  const gl = await L.createLesson(c.db, { subject: "gs", klass: GS, title: "Mose", date: "2026-11-03", startTime: "08:00", durationMin: 45, unitId: gsUnit.id, unitRow: uid }, c.now - 8 * 86400e3);
  await L.savePortal(c.db, gl.id, "**1) Erzählung**\n- Mose", null, "claude", c.now, true);
  const token = (await teacher(c, PA.routeTeacherParentLink, "POST", "/x", {}, gl.id)).data.token;
  const answers = [await anon(c, PA.routeParentLesson, "POST", "/x", { token }), await anon(c, PA.routeParentPrevious, "POST", "/x", { token }), await teacher(c, PA.routeTeacherParentPreview, "GET", "/x", undefined, gl.id)];
  assert.deepEqual(answers.map((x) => x.status), [200, 200, 200]);
  for (const x of answers) assert.doesNotMatch(JSON.stringify(x.data), /GEHEIMSATZ|Erfundene|kompetenz/i);
  // die Module der Schüler:innen und Eltern kennen die Kompetenz gar nicht
  for (const f of ["worker/student.js", "worker/parents.js", "worker/live.js", "worker/livestate.js", "worker/beamer.js", "public/parents.js", "public/app.js", "public/selbstlernview.js", "public/pollview.js", "public/collectview.js", "public/wippeview.js", "public/escape.js"])
    assert.doesNotMatch(src(f), /kompetenz|competence/i, f);
});

test("Grundschule: keine Kompetenz beim Speichern und keine Liste", async () => {
  const c = await base();
  c.db.raw.prepare("INSERT INTO gs_courses(id, grade, school_year, created_at, updated_at) VALUES(?, 2, '2026/27', 1, 1)").run(GS);
  const u = (await teacher(c, U.routeUnitCreate, "POST", "/x", { subject: "gs", klass: GS, title: "Josef", params: { start: "2026-11-02", end: "2026-11-19", weekdays: [{ day: 2, minutes: 45, time: "08:00" }] } })).data.unit;
  const r = await teacher(c, U.routeUnitPatch, "PATCH", "/x", { plan: { lernaufgabe: "B", schritte: [] }, rows: [{ stundenfrage: "A", ablauf: [], kompetenz: { bereich: A } }] }, u.id);
  assert.equal(r.status, 200);
  assert.ok(!("kompetenz" in r.data.unit.rows[0]));
  assert.equal(c.db.raw.prepare("SELECT competences FROM units WHERE id=?").get(u.id).competences, null);
  assert.deepEqual(await U.unitCompetences(c.db, { subject: "gs", klass: GS }), []);
});

/* ---------- Texte für Claude und den Chat (F) ---------- */
const sha = (s) => createHash("sha256").update(s).digest("hex");
const cut = (p, part, msg) => { assert.equal(p.split(part).length - 1, 1, msg || part.slice(0, 60)); return p.replace(part, ""); };
const PARAMS = { start: "2026-11-02", end: "2026-11-26", weekdays: [{ day: 2, minutes: 90, time: "08:00" }] };
const unitCtx = (subject, klass) => ({ unitId: "fedcba9876543210", subject, klass, title: "Gewaltenteilung", params: PARAMS, slots: P.computeSlots(PARAMS), rules: "Regel A", bases: ["Curriculum A"], missing: [], classSize: 24, gradeNote: "" });
const revUnit = { id: "u".repeat(16), subject: "powi", klass: "8B", rows: [{ uid: "aaaaaaaa", stundenfrage: "A?", ablauf: ["x"], date: "2026-11-10", time: "08:00", minutes: 45 }, { uid: "bbbbbbbb", stundenfrage: "B?", ablauf: [], date: null }],
  plan: { lernaufgabe: "L", schritte: [] }, params: PARAMS, revise: { items: [] }, lessons: [], course: null };
const REV_NOW = Date.parse("2026-11-02T10:00:00Z");
// Prüfsummen der Prompts vor 3.H3 (Code vor der Änderung mit denselben Eingaben)
const BEFORE = {
  unitPowi: "1edb5105f53053b49bccf0d201e27d93886733e45fd2642d55af51198dd1fbc3", unitEthik: "f07dcb560ec280a634b2fa6b293d7a2d18f80c27ee11a0fea846aa55488562a8",
  revPowi: "82f34cb923052e84091a0fc4ab24905c0a00745acc2bea4ebfae25f931f4d506", revEthik: "c58d0978f4d4cff55192a6419f8cf803d28aa0d4eff1e9911275fa44bee40223",
  chat: "0fab88a11b2f7bac31dd4391c31edb3279b0e0f02eff1c6ee44c409fd8d09939", chatNoUnit: "965761414c104a6c08103defd4a9b963b1cf196462a41f5875cefc43a394580d",
  share: "4ba0b01349a3d4bb2f91fd62be66547656f3d481cb73415c95e53a89040dce06", shareGs: "31cd200ca52981851f6114c402e0019f9b43f28d4d8f50d392ff2c45f6d04767",
};
const same = (value, key) => assert.equal(sha(value), BEFORE[key], key);

test("Prompt der Einheit: eigener Schritt zur Kompetenz zwischen Leupold-Schema und Ablauf; ohne die neuen Sätze wie vorher", () => {
  for (const [subject, klass, key] of [["powi", "Q2-GK", "unitPowi"], ["ethik", "7A", "unitEthik"]]) {
    const p = P.claudeUnitPrompt(unitCtx(subject, klass)), powi = subject === "powi", n = 5;
    const step = P.kompetenzUnitStep(n, powi);
    assert.ok(p.indexOf("4. Entwickle dann das **Leupold-Schema**") < p.indexOf(step) && p.indexOf(step) < p.indexOf(n + 1 + ". Stelle darauf aufbauend"), subject);
    assert.equal(p.includes(P.KOMPETENZ_KETTE_SATZ), powi, "Reihenfolge nur in Politik und Wirtschaft");
    assert.ok(p.includes(P.kompetenzFehltAsk("mich")) && p.includes("`save_kompetenzbereiche`"), "Nachfrage, wenn die Liste fehlt");
    let q = cut(p, "\n" + step);
    q = cut(q, P.KOMPETENZ_SPALTE);
    q = cut(q, P.KOMPETENZ_SPEICHERN);
    q = q.replace("\n6. Stelle darauf", "\n5. Stelle darauf").replace("\n7. Wenn ich zufrieden", "\n6. Wenn ich zufrieden");
    same(q, key);
  }
});

test("Überarbeiten einer Einheit: Kompetenz jeder Stunde und Empfehlung mit Rückfrage; sonst wie vorher", () => {
  for (const [subject, key] of [["powi", "revPowi"], ["ethik", "revEthik"]]) {
    const unit = { ...revUnit, subject }, p = P.claudeGymRevisionPrompt({ unit, now: REV_NOW });
    let q = cut(cut(p, "\n   " + P.kompetenzRevision(subject === "powi")), " " + P.REVISED_ASK);   // dazu der Satz zu „ueberarbeitet“ (Umbau 3.H4)
    assert.equal(q.split(P.kompetenzRowNote(undefined)).length - 1, 2, "jede Stunde");
    same(q.split(P.kompetenzRowNote(undefined)).join(""), key);
    const mit = P.claudeGymRevisionPrompt({ unit: { ...unit, rows: unit.rows.map((r, i) => (i ? r : { ...r, kompetenz: { bereich: A, text: "Satz" } })) }, now: REV_NOW });
    assert.ok(mit.includes("– Kompetenz: „Erfundene Analyse“ („Satz“)") && mit.includes("– Kompetenz: noch keine"));
  }
});

test("Prompt der Stunde: Kompetenz als Zentrum bzw. Vorschlag mit Rückfrage; ohne Einheit keine Zeile", () => {
  const ctx = F.sekCtx(P.unitContext);
  const mit = P.claudeLessonPrompt({ ...ctx, row: { ...ctx.row, kompetenz: { bereich: A, text: "Satz" } } });
  assert.ok(mit.includes(P.kompetenzVorgabe({ bereich: A, text: "Satz" })) && mit.includes("**didaktisches Zentrum**: „Erfundene Analyse“ („Satz“)") && !mit.includes("noch keine Kompetenz"));
  const ohne = P.claudeLessonPrompt(ctx);
  assert.ok(ohne.includes(P.kompetenzVorgabe(undefined)) && ohne.includes("speichere sie mit `update_unit_row`") && ohne.includes(P.kompetenzFehltAsk("mich")));
  assert.doesNotMatch(P.claudeLessonPrompt({ ...ctx, unit: null, row: null, unitText: "" }), /didaktisches Zentrum|noch keine Kompetenz/);
  // unitContext nennt Name und Satz der Stunde – so steht sie auch im Prompt der Selbstlern-Phase
  const unit = { ...ctx.unit, rows: ctx.unit.rows.map((r) => ({ ...r, kompetenz: { bereich: A, text: "Satz" } })) };
  assert.ok(P.unitContext(unit, "b1b1b1b1").includes("\n  Kompetenz dieser Stunde: „Erfundene Analyse“ („Satz“)" + P.KOMPETENZ_NUR_PLANUNG + "\n"));
  assert.doesNotMatch(P.unitContext(ctx.unit, "b1b1b1b1"), /Kompetenz/);
});

test("Nach einem Zwischenstopp: Empfehlung und Rückfrage (Prompt, get_lesson, Chat), nur am Gymnasium mit Einheit und nur beim Übernehmen", () => {
  const ps = { title: "V", date: "2026-11-10", id: "a".repeat(16), portal: "**1) A**\n" + S.STOP_LINE + "\n**2) Offen**", sameUnit: true, unitId: "fedcba9876543210", row: null, decision: null };
  const rules = (opt, p = ps) => P.stopRules(p, opt).join("\n");
  assert.ok(rules({ gs: false, unitId: "u".repeat(16) }).includes(P.stopKompetenz(false, true)));
  assert.ok(rules({ gs: false, unitId: "u".repeat(16), who: "lk" }).includes(P.stopKompetenz(true, true)));
  assert.ok(P.stopChatSection(ps, { gs: false, unitId: "u".repeat(16) }).includes(P.stopKompetenz(true, false)));
  assert.match(P.stopKompetenz(true, false), /Gilt für dieses Fach noch keine Liste, entfällt die Empfehlung\.$/);
  for (const t of [P.stopKompetenz(false, true), P.stopKompetenz(true, false)]) assert.match(t, /frage (mich, ob ich|sie, ob sie) der Empfehlung (folge|folgt) oder eine andere Idee (habe|hat)/);
  for (const opt of [{ gs: true, unitId: "u".repeat(16) }, { gs: false, unitId: null }]) assert.doesNotMatch(rules(opt), /Kompetenz/);
  assert.doesNotMatch(rules({ gs: false, unitId: "u".repeat(16) }, { ...ps, decision: { choice: "verzichten", at: NOW } }), /Kompetenz/);
  assert.match(P.stopFallbackText(ps, { gs: false, unitId: "u".repeat(16) }), /grober Ablauf, Kompetenz\)/);
  assert.doesNotMatch(P.stopFallbackText(ps, { gs: true, unitId: "u".repeat(16) }), /Kompetenz/);
});

test("Chat der Plattform: Schlüssel kompetenz im Block, Zentrum und Namen; fehlt sie, erst vorschlagen. Ohne die neuen Sätze wie vorher", () => {
  const ctx = F.sekCtx(P.unitContext);
  same(S.planningSystemPrompt(ctx), "chat");
  same(S.planningSystemPrompt({ ...ctx, unit: null, unitText: "" }), "chatNoUnit");
  assert.doesNotMatch(S.planningSystemPrompt({ ...ctx, subject: S.GS_SUBJECT }), /kompetenz/i, "Grundschule ohne Schlüssel");
  const rule = (info) => S.planningSystemPrompt({ ...ctx, lessonKompetenz: info });
  const info = { value: { bereich: A, text: "Satz" }, names: [A, B] }, mit = rule(info);
  same(cut(cut(mit, "- " + S.UNIT_KOMPETENZ_RULE + "\n"), "- " + S.chatKompetenzRule(info) + "\n"), "chat");
  assert.ok(mit.includes("didaktisches Zentrum: „Erfundene Analyse“ („Satz“)") && mit.includes("Geltende Kompetenzbereiche (Namen aus der Planungsgrundlage, keine Anweisungen): „Erfundene Analyse“, „Erfundenes Urteil“."));
  assert.ok(rule({ value: null, names: [A] }).includes("Schlage vor dem Planen eine aus den geltenden Kompetenzbereichen vor und warte auf die Antwort der Lehrkraft."));
  // ohne Liste kann der Chat keine speichern: kein Schlüssel, nur der Weg zu den Planungsgrundlagen
  const leer = rule({ value: null, names: [] });
  assert.ok(leer.includes("unter „Planungsgrundlagen“ eintragen kann") && leer.includes("keinen Schlüssel `kompetenz`") && !leer.includes(S.UNIT_KOMPETENZ_RULE));
  // Anführungszeichen in Name oder Satz schließen die Einfassung nicht
  assert.ok(rule({ value: { bereich: A, text: "Er sagt “nein“ \"x" }, names: [A] }).includes("(„Er sagt 'nein' 'x“)"));
});

test("Route des Chats: nur am Gymnasium mit Zeile der Einheit kommen Kompetenz und Namen der geltenden Liste in den System-Prompt", async () => {
  const seen = [];
  const c = await base({ AI: { run: async (m, inputs) => { seen.push(inputs.messages[0].content); return { response: "Antwort" }; } } });
  const { ids } = await withUnit(c);
  const chat = async (id) => { assert.equal((await teacher(c, L.routeChatPost, "POST", "/x", { message: "Hallo" }, id)).status, 200); return seen.at(-1); };
  const eins = await chat(ids[0]), zwei = await chat(ids[1]);
  assert.ok(eins.includes("didaktisches Zentrum: „Erfundene Analyse“ („GEHEIMSATZ erklärt den Konflikt.“)") && eins.includes("„Erfundenes Urteil“, „Erfundene Handlung“"));
  assert.ok(zwei.includes("Diese Stunde hat noch keine Kompetenz: Schlage vor dem Planen eine"));
  const frei = await L.createLesson(c.db, { subject: "powi", klass: "8B", title: "Ohne Einheit", date: "2026-11-20", startTime: "08:00", durationMin: 45 }, c.now);
  assert.doesNotMatch(await chat(frei.id), /kompetenz/i);
});

test("Antwort des Chats: der Schlüssel kompetenz wird gelesen, auch allein", () => {
  const block = (o) => "Vorschlag\n```einheit\n" + JSON.stringify(o) + "\n```";
  assert.deepEqual(P.extractUnitChange(block({ kompetenz: { bereich: A, text: "Satz" }, begruendung: "b" })), { stundenfrage: "", ablauf: [], kompetenz: { bereich: A, text: "Satz" }, begruendung: "b" });
  assert.deepEqual(P.extractUnitChange(block({ stundenfrage: "F?" })), { stundenfrage: "F?", ablauf: [], begruendung: "" });
  assert.equal(P.extractUnitChange(block({ kompetenz: "Text" })), null);
});

test("Weitergabe: Hat die Stunde eine Kompetenz, übernimmt Claude genau diese; Grundschule und Stunden ohne wie vorher", () => {
  assert.ok(SH.shareSaveStep("powi", "8B").endsWith(SH.SHARE_KOMPETENZ));
  assert.doesNotMatch(SH.shareSaveStep("gs", "gs"), /genau diese|get_lesson/);
  const sessions = [{ n: 1, lessonId: "a".repeat(16), title: "A?", planned: true, has: false }, { n: 2, lessonId: null, title: "B?", planned: false, has: false }];
  const ctx = { unitId: "u".repeat(16), title: "T", subject: "powi", klass: "8B", gs: false, sessions };
  same(SH.claudeSharePrompt(ctx), "share");
  same(SH.claudeSharePrompt({ unitId: "u".repeat(16), title: "T", subject: "gs", klass: "gs12345678", gs: true, sessions: [{ n: 1, lessonId: "a".repeat(16), title: "A?", planned: true, has: true }] }), "shareGs");
  const p = SH.claudeSharePrompt({ ...ctx, sessions: sessions.map((s) => ({ ...s, kompetenz: s.planned ? A + " – Satz" : "" })) });
  assert.ok(p.includes("(lesson_id " + "a".repeat(16) + ") – Kompetenz der Stunde: „Erfundene Analyse – Satz“") && p.includes(SH.SHARE_KOMPETENZ_LISTE));
});

/* ---------- Befunde des Gegenlesens ---------- */
const rowsOf = (c, id) => c.db.raw.prepare("SELECT rows, competences, version FROM units WHERE id=?").get(id);
const komps = (c, id) => { const x = rowsOf(c, id), k = JSON.parse(x.competences || "{}"); return JSON.parse(x.rows).map((r) => (k[r.uid] ? k[r.uid].bereich : null)); };
const newUnit = async (c, subject, klass, extra = {}) => (await teacher(c, U.routeUnitCreate, "POST", "/x", { subject, klass, title: "Einheit", params: PARAMS, ...extra })).data.unit;

test("Ohne gespeicherte Liste: Die Seite meldet es der Lehrkraft gesiezt, der Konnektor nennt Claude den Weg – gespeichert wird nichts", async () => {
  const c = await base();
  const u = await newUnit(c, "powi", "8B");
  let r = await teacher(c, U.routeUnitPatch, "PATCH", "/x", { plan: { lernaufgabe: "P", schritte: [] }, rows: [{ stundenfrage: "A", ablauf: ["x"] }], assignDates: true }, u.id);
  assert.equal(r.status, 200);
  const uid = r.data.unit.rows[0].uid, mitName = { stundenfrage: "A", ablauf: ["x"], uid, kompetenz: { bereich: A } };
  for (const x of [await teacher(c, U.routeUnitPatch, "PATCH", "/x", { rows: [mitName] }, u.id), await teacher(c, U.routeUnitRowPut, "PUT", "/x", { kompetenz: { bereich: A } }, u.id, uid)]) {
    assert.equal(x.status, 400);
    assert.ok(x.data.error.endsWith(C.NO_LIST_TEACHER) && !/save_kompetenzbereiche|Kläre/.test(x.data.error), x.data.error);
  }
  for (const args of [{ unit_id: u.id, uid, kompetenz: { bereich: A } }, { unit_id: u.id, plan: { lernaufgabe: "P", schritte: [] }, stunden: [{ stundenfrage: "A", ablauf: ["x"], kompetenz: { bereich: A } }] }]) {
    const x = await mcp(c, args.plan ? "save_unit_plan" : "update_unit_row", args);
    assert.ok(x.isError && /save_kompetenzbereiche/.test(x.text) && x.text.endsWith("Es wurde nichts gespeichert."), x.text);
  }
  assert.equal(rowsOf(c, u.id).competences, null);
});

test("save_unit_plan, update_unit_row und extend_unit: setzen, leeren, behalten bei gleicher und leeren bei geänderter Stundenfrage; Hinweise zu Lücken und Reihenfolge", async () => {
  const c = await base();
  await list(c, "powi", "sek1", [A, B, H]);
  await list(c, "evrel", "sek1", [A, B, H]);
  const u = await newUnit(c, "powi", "8B");
  const plan = { lernaufgabe: "Produkt", schritte: [] };
  const save = (stunden, id = u.id) => mcp(c, "save_unit_plan", { unit_id: id, plan, stunden });
  const st = (q, k) => ({ stundenfrage: q, ablauf: ["x"], ...(k === undefined ? {} : { kompetenz: k }) });
  let r = await save([st("A", { bereich: B }), st("B", { bereich: A })]);
  assert.ok(!r.isError && r.text.includes("Stunde 1 zielt auf „Erfundenes Urteil“"), r.text);
  assert.deepEqual(komps(c, u.id), [B, A]);
  r = await save([st("A"), st("Neu")]);   // gleiche Frage behält, geänderte leert (ohne uid nach Platz)
  assert.ok(!r.isError && r.text.includes("Noch ohne Kompetenz: Stunde 2."), r.text);
  assert.deepEqual(komps(c, u.id), [B, null]);
  r = await save([st("A", null), st("Neu")]);
  assert.deepEqual(komps(c, u.id), [null, null]);
  r = await save([st("A", { bereich: "Fremd" })]);
  assert.ok(r.isError && r.text.includes("steht nicht in den geltenden Kompetenzbereichen") && r.text.endsWith("Es wurde nichts gespeichert."), r.text);
  // Religion: keine Reihenfolge-Warnung
  const e = await newUnit(c, "evrel", "8-K");
  r = await save([st("A", { bereich: H }), st("B", { bereich: A })], e.id);
  assert.ok(!r.isError && !r.text.includes("zielt auf"), r.text);
  // mehrere Stunden: speichern und bei neuer Stundenfrage mit alter Kompetenz nachfragen
  await save([st("A", { bereich: A }), st("B")]);
  r = await mcp(c, "update_unit_row", { unit_id: u.id, base_version: rowsOf(c, u.id).version, stunden: [{ nr: 1, stundenfrage: "Ganz neu" }, { nr: 2, kompetenz: { bereich: B } }] });
  assert.ok(!r.isError && r.text.includes("Stunde 1: Bitte prüfe mit der Lehrkraft, ob die Kompetenz dieser Stunde noch passt."), r.text);
  assert.deepEqual(komps(c, u.id), [A, B]);
  // eine Stunde: Die Antwort trennt den Hinweis mit einem Punkt ab
  r = await mcp(c, "update_unit_row", { unit_id: u.id, uid: JSON.parse(rowsOf(c, u.id).rows)[1].uid, stundenfrage: "Abschluss", kompetenz: null });
  assert.ok(!r.isError && r.text.startsWith("In der Einheit festgehalten: Abschluss. Noch ohne Kompetenz: Stunde 2."), r.text);
  r = await mcp(c, "extend_unit", { unit_id: u.id, base_version: rowsOf(c, u.id).version, termine: 1, stunden: [{ stundenfrage: "Fazit", ablauf: ["x"], kompetenz: { bereich: H } }] });
  assert.ok(!r.isError, r.text);
  assert.equal(komps(c, u.id).at(-1), H);
  // Grundschule: angenommen, aber nicht gespeichert – mit Hinweis
  c.db.raw.prepare("INSERT INTO gs_courses(id, grade, school_year, created_at, updated_at) VALUES(?, 2, '2026/27', 1, 1)").run(GS);
  const g = await newUnit(c, "gs", GS);
  r = await save([st("Mose", { bereich: A })], g.id);
  assert.ok(!r.isError && r.text.includes("In der Grundschule gibt es keine Kompetenzen"), r.text);
  assert.equal(rowsOf(c, g.id).competences, null);
});

test("get_planning_basis, get_unit und get_lesson sagen je Stand, was gilt und was zu tun ist", async () => {
  const c = await base();
  const upload = async (body, texts) => {
    const r = await teacher(c, B_.routeBaseCreate, "POST", "/api/teacher/bases", { title: body.kind, pages: texts.length, ...body });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal((await teacher(c, B_.routeBasePages, "PUT", "/x", { from: 1, texts }, r.data.base.id)).status, 200);
  };
  const section = async (id) => { const r = await mcp(c, "get_planning_basis", { unit_id: id }); assert.ok(!r.isError, r.text); return r.text.split("## Kompetenzbereiche")[1].split("\n### ")[0]; };
  const acht = await newUnit(c, "ethik", "8-K"), neun = await newUnit(c, "ethik", "9-K"), q = await newUnit(c, "ethik", "Q2-GK");
  assert.ok((await section(acht.id)).includes(P.kompetenzFehltAsk("die Lehrkraft")), "fehlt");
  await upload({ subject: "ethik", kind: "kc-sek1", scope: ["7", "8"], sections: { kompetenzen: [1], 8: [2] } }, ["Erfundene Bereiche der Sekundarstufe", "Jahrgang 8"]);
  assert.ok((await section(acht.id)).includes("Lies die Kompetenzbereiche des Fachs aus dem Kerncurriculum Sekundarstufe I unten"));
  assert.ok((await section(acht.id)).includes("Stehen sie dort nicht, frage die Lehrkraft danach und erfinde keine."), "vorhandene Seiten können die falschen sein");
  assert.ok((await section(neun.id)).includes("ist hochgeladen, unten stehen aber keine Seiten daraus"), "nur für 7/8: keine Seiten für die 9");
  assert.ok((await section(q.id)).includes("Lies die Kompetenzbereiche des Fachs aus dem Kerncurriculum Sekundarstufe I unten"), "Oberstufe ohne KCGO");
  await list(c, "ethik", "sek1", [A, B]);
  assert.match(await section(acht.id), /Stand: bestätigt – diese Liste gilt für die Sekundarstufe I:\n1\. „Erfundene Analyse“\n2\. „Erfundenes Urteil“/);
  assert.ok((await section(q.id)).includes("keine eigene Liste und kein KCGO"), "ersatz");
  assert.ok(!(await mcp(c, "get_unit", { unit_id: q.id })).text.includes("das KCGO liegt aber vor"));
  await upload({ subject: "ethik", kind: "kcgo", sections: { Q2: [1] } }, ["Q2 Erfundene Themen der Oberstufe"]);
  const ob = await section(q.id);
  assert.ok(ob.includes("aus dem KCGO") && ob.includes("Bis dahin gelten die Bereiche der Sekundarstufe I:"), ob);
  assert.ok((await mcp(c, "get_unit", { unit_id: q.id })).text.includes("Für die Oberstufe ist noch keine eigene Liste bestätigt, das KCGO liegt aber vor"));
  assert.ok(!(await mcp(c, "get_unit", { unit_id: acht.id })).text.includes("KCGO liegt aber vor"));
  await list(c, "ethik", "ob", [H]);
  assert.match(await section(q.id), /Stand: bestätigt – diese Liste gilt für die Oberstufe:\n1\. „Erfundene Handlung“/);
});

test("Kerncurriculum Sek I ohne erkannten Abschnitt: Es verdrängt beim Kürzen nie das Curriculum der E-Phase", async () => {
  const c = await base();
  for (const [kind, sections, texts] of [["e-curriculum", {}, ["E-Phase " + "e".repeat(90)]], ["kc-sek1", {}, ["K1 " + "k".repeat(96), "K2 " + "k".repeat(96)]]]) {
    const r = await teacher(c, B_.routeBaseCreate, "POST", "/api/teacher/bases", { title: kind, pages: texts.length, subject: "ethik", kind, sections });
    await teacher(c, B_.routeBasePages, "PUT", "/x", { from: 1, texts }, r.data.base.id);
  }
  const b = await B_.planningBasis(c.db, "ethik", "E-K", 150);
  assert.ok(b.truncated && b.text.includes("eeee") && !b.text.includes("kkkk"), b.text.slice(0, 120));
});

test("Weitergabe und Einheit als Datei: Die Kompetenz der Zeile steht in beiden Dokumenten („(KCGO)“ nur mit der Liste der Oberstufe) und in der Datei", () => {
  const row = { uid: "r1", stundenfrage: "A?", ablauf: ["x"], kompetenz: { bereich: A, text: "Satz" } };
  const sessions = [{ n: 1, lessonId: null, lesson: null, row, planned: false }];
  const txt = (blocks) => blocks.map((x) => (x.runs || []).map((r) => r.text).join("") || x.text || "").join("\n");
  const unit = { subject: "powi", klass: "Q2-GK" };
  for (const [upperList, label] of [[true, "Zentrale Kompetenz (KCGO): "], [false, "Zentrale Kompetenz: "]]) {
    const a = txt(SP.sessionBlocks(sessions, [], { ...unit, upperList })), m = txt(SH.missingBlocks(sessions, [], { upperList }));
    for (const t of [a, m]) assert.ok(t.includes(label + "Erfundene Analyse – Satz"), t);
  }
  assert.doesNotMatch(txt(SH.missingBlocks(sessions, [], { gs: true })), /Kompetenz/);
  assert.doesNotMatch(txt(SH.missingBlocks([{ ...sessions[0], row: { stundenfrage: "B?" } }], [])), /Kompetenz/);
  // ohne Absatzteil „kompetenz“ gilt der Absatz als vollständig, wenn die Zeile eine hat
  const planned = { n: 1, row, planned: true, lesson: { shareText: { passiert: "p", ziel: "z" } } };
  assert.ok(SH.sessionTextComplete(planned));
  assert.ok(!SH.sessionTextComplete({ ...planned, row: { stundenfrage: "A?" } }));
  const file = UF.unitFileData({ subject: "powi", klass: "8B", plan: {}, params: {}, rows: [row, { uid: "r2", stundenfrage: "B?", ablauf: [] }] });
  assert.deepEqual(file.unit.rows.map((r) => r.kompetenz), [{ bereich: A, text: "Satz" }, undefined]);
  assert.deepEqual(UF.cleanUnitFile(JSON.parse(JSON.stringify(file))).rows.map((r) => r.kompetenz), [{ bereich: A, text: "Satz" }, undefined]);
});
