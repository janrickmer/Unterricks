// Nachtrag 65, Teil 1 (02.12.2026): Fachbegriffe je Phase – jeder Begriff kann eine Stelle im Unterricht tragen (Phase und Stichpunkt im Schulportal-Eintrag, wie die
// Anker in Nachtrag 61). Die Schüler:innen sehen ihn ab termsAt nur, wenn diese Stelle vor dem Zwischenstopp liegt; ohne Zwischenstopp alle; ohne Stelle bzw. mit einer
// Stelle, die es nicht mehr gibt, wie bisher immer. Prüfen (terms.js), Speicherform, Prompt, PATCH, Connector (update_lesson, get_lesson, Erinnerung), Schüler-Route,
// Weitergabe an die nächste Stunde (prevStopInfo, get_lesson, Prompt), Karte der Lehrkraft (termsedit.js) und Sitzungsdatei. Frei erfundene Inhalte.
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
const { installDom, stubs } = await import("./fake-dom.mjs");
register(stubs);
const D = installDom({ hash: "#/lk" });
const S = await import("../../public/shared.js");
const TM = await import("../../public/terms.js");
const P = await import("../../public/planning.js");
const SF = await import("../../public/sessionfile.js");
const TE = await import("../../public/termsedit.js");
const { ApiError } = await import("../../public/ui.js");
const { fakeCtx } = await import("./fake-d1.mjs");
const L = await import("../../worker/lessons.js");
const ST = await import("../../worker/student.js");
const { routeMcp } = await import("../../worker/mcp.js");
const { sha256Hex } = await import("../../worker/lib.js");
const { setSetting } = await import("../../worker/db.js");

const STOP = S.STOP_LINE;
const PORTAL = "**1) Einstieg**\n- Karikatur ~~Wer hat die Macht?~~ beschreiben\n\n**2) Partnerarbeit**\n- Feibeitsblatt ~~Gewaltenteilung~~ bearbeiten\n- Ergebnisse im Plenum besprechen\n\n**3) Diskussion**\n- Ist das Gericht zu mächtig?";
const stopBefore = (start) => { const ls = PORTAL.split("\n"), i = ls.findIndex((l) => l.startsWith(start)); return S.insertStop(PORTAL, i).text; };
const T4 = [{ term: "Macht", definition: "Die Möglichkeit, den eigenen Willen durchzusetzen.", phase: 1, point: 1 },
  { term: "Gewaltenteilung", definition: "Aufteilung der Staatsgewalt auf drei Gewalten.", phase: 2, point: 1 },
  { term: "Kontrolle", definition: "Die Gewalten überwachen sich gegenseitig.", phase: 2, point: 2 },
  { term: "Verfassungsgericht", definition: "Gericht, das über die Verfassung wacht.", phase: 3 }];
const ARGS = T4.map((x) => ({ begriff: x.term, definition: x.definition, phase: x.phase, ...(x.point !== undefined ? { stichpunkt: x.point } : {}) }));

test("validateTerms: Stelle optional (phase 1–99, stichpunkt 0–50, ohne phase kein stichpunkt); Speicherform {t, d, n, p} – ohne Stelle byte-gleich wie bisher", () => {
  const v = TM.validateTerms(T4);
  assert.deepEqual(v.map((x) => [x.phase, x.point]), [[1, 1], [2, 1], [2, 2], [3, 0]], "ohne stichpunkt = 0 (die Phase allgemein)");
  const plain = [{ term: "A", definition: "a" }, { term: "B", definition: "b" }, { term: "C", definition: "c" }];
  assert.deepEqual(TM.validateTerms(plain), plain, "ohne Stelle wie bisher (keine weiteren Felder)");
  assert.equal(TM.termsStore(plain), JSON.stringify({ v: 1, rev: 0, items: [{ t: "A", d: "a" }, { t: "B", d: "b" }, { t: "C", d: "c" }] }), "Speicherform ohne Stelle byte-gleich");
  assert.deepEqual(JSON.parse(TM.termsStore(v)).items[3], { t: "Verfassungsgericht", d: "Gericht, das über die Verfassung wacht.", n: 3, p: 0 });
  assert.deepEqual(TM.termsRead(TM.termsStore(v)).items, v, "zurückgelesen");
  assert.deepEqual(TM.cleanTerms([{ term: "X", definition: "x", phase: 120, point: 2 }]), [{ term: "X", definition: "x" }], "fremde Daten: ungültige Stelle entfällt");
  const err = (x, re) => assert.throws(() => TM.validateTerms([...plain.slice(0, 2), x]), re);
  err({ term: "C", definition: "c", phase: 0 }, /Fachbegriff 3 \(„C“\): phase ist die Nummer einer Phase im Schulportal-Eintrag \(1–99\)/);
  err({ term: "C", definition: "c", phase: 2, point: 51 }, /stichpunkt ist die Nummer eines Stichpunkts dieser Phase \(1–50/);
  err({ term: "C", definition: "c", point: 1 }, /stichpunkt gehört zu einer phase – gib auch phase an \(oder lass beides weg\)/);
});

test("Stellen gegen den Eintrag: Fehler (Phase fehlt, Stichpunkt zu groß, kein Eintrag); sichtbar nur vor dem Zwischenstopp, ohne Zwischenstopp alle, nicht mehr vorhandene Stelle = immer", () => {
  const v = TM.validateTerms(T4);
  assert.deepEqual(TM.termsAnchorErrors(v, PORTAL), []);
  assert.deepEqual(TM.termsAnchorErrors([{ term: "X", definition: "x", phase: 5 }, { term: "Y", definition: "y", phase: 3, point: 2 }, { term: "Z", definition: "z" }], PORTAL),
    ["Fachbegriff 1 („X“): Phase 5 gibt es im Schulportal-Eintrag nicht (dort: 1, 2, 3).", "Fachbegriff 2 („Y“): Phase 3 hat nur 1 Stichpunkt – stichpunkt 2 gibt es dort nicht."]);
  assert.deepEqual(TM.termsAnchorErrors(v, ""), ["Der Schulportal-Eintrag hat noch keine nummerierten Phasen („**1) …**“) – speichere zuerst den Schulportal-Eintrag (save_schulportal_entry) oder lass phase und stichpunkt weg."]);
  assert.deepEqual(TM.termsAnchorErrors([{ term: "Z", definition: "z" }], ""), [], "ohne Stellen keine Prüfung");
  const shown = (t) => v.filter((x) => TM.termVisible(x, t)).map((x) => x.term);
  assert.deepEqual(shown(PORTAL), ["Macht", "Gewaltenteilung", "Kontrolle", "Verfassungsgericht"], "ohne Zwischenstopp alle");
  assert.deepEqual(shown(stopBefore("- Ergebnisse")), ["Macht", "Gewaltenteilung"], "mitten in Phase 2");
  assert.deepEqual(shown(stopBefore("**2)")), ["Macht"], "vor der Überschrift von Phase 2: nichts davon");
  assert.deepEqual(shown(stopBefore("**3)")), ["Macht", "Gewaltenteilung", "Kontrolle"]);
  assert.deepEqual(shown(stopBefore("- Ist das")), ["Macht", "Gewaltenteilung", "Kontrolle", "Verfassungsgericht"], "Stichpunkt 0: die Phase wurde angefangen");
  assert.deepEqual(shown(stopBefore("**1)")), [], "Zwischenstopp am Anfang: keiner");
  // Eintrag geändert: Phase 3 gibt es nicht mehr → gilt als „immer“ (nie still verloren)
  const changed = stopBefore("**2)").replace("**3) Diskussion**\n- Ist das Gericht zu mächtig?", "");
  assert.deepEqual(shown(changed), ["Macht", "Verfassungsgericht"]);
  assert.deepEqual(TM.termsStale(v, changed).map((x) => x.term), ["Verfassungsgericht"]);
  assert.deepEqual(TM.termsOpen(v, stopBefore("**2)")).map((x) => x.term), ["Gewaltenteilung", "Kontrolle", "Verfassungsgericht"]);
  assert.equal(TM.termsOpenText(TM.termsOpen(v, stopBefore("**2)"))), "Fachbegriffe der nicht geschafften Phasen (den Schüler:innen noch nicht gezeigt): Gewaltenteilung (Phase 2 · Stichpunkt 1), " +
    "Kontrolle (Phase 2 · Stichpunkt 2), Verfassungsgericht (Phase 3) – übernimmst du den offenen Teil, nimm sie in die Fachbegriffe dieser Stunde auf (update_lesson mit fachbegriffe, mit der neuen Stelle).");
  assert.equal(TM.termsOpenText([]), "");
});

test("Bausteine: Speicherschritt und get_lesson nennen die Stelle; Abschnitt mit Stellen, verborgenen und nicht mehr vorhandenen – ohne Stellen wie bisher", () => {
  const step = TM.termsSaveStep("8B");
  for (const x of ["Gib zu jedem Begriff die Stelle an, an der er im Unterricht vorkommt: `phase` = Nummer der Phase im gespeicherten Schulportal-Eintrag (z. B. 3 für „**3) …**“), " +
    "`stichpunkt` = der wievielte Stichpunkt dieser Phase (ab 1; Leerzeilen und „⏸ Zwischenstopp“ zählen nicht; 0 bzw. ohne `stichpunkt` = die Phase allgemein) – speichere die Fachbegriffe deshalb nach dem Schulportal-Eintrag. " +
    "Die Schüler:innen sehen einen Begriff nur, wenn diese Stelle erreicht wurde (sie steht vor einem Zwischenstopp). Ändern wir die Planung später, passe auch die Fachbegriffe an."]) assert.ok(step.endsWith(x), step);
  assert.ok(TM.termsSection([], "", "8B")[2].includes("Gib zu jedem Begriff die Stelle an"));
  const v = TM.validateTerms(T4), sec = TM.termsSection(v, "W", "8B", stopBefore("- Ergebnisse"));
  assert.deepEqual(sec.slice(2), ["- Macht: Die Möglichkeit, den eigenen Willen durchzusetzen. (Phase 1, Stichpunkt 1: „Karikatur Wer hat die Macht? beschreiben“)",
    "- Gewaltenteilung: Aufteilung der Staatsgewalt auf drei Gewalten. (Phase 2, Stichpunkt 1: „Feibeitsblatt Gewaltenteilung bearbeiten“)",
    "- Kontrolle: Die Gewalten überwachen sich gegenseitig. (Phase 2, Stichpunkt 2: „Ergebnisse im Plenum besprechen“ – nach dem Zwischenstopp, den Schüler:innen nicht gezeigt)",
    "- Verfassungsgericht: Gericht, das über die Verfassung wacht. (Phase 3: „3) Diskussion“ – nach dem Zwischenstopp, den Schüler:innen nicht gezeigt)", "W",
    "Wegen des Zwischenstopps sehen die Schüler:innen diese Begriffe nicht (ihre Stelle wurde nicht erreicht): Kontrolle, Verfassungsgericht.",
    "(Ändern mit update_lesson und fachbegriffe – die Liste ersetzt die bisherige, [] leert sie.)"]);
  const plain = [{ term: "A", definition: "a" }, { term: "B", definition: "b" }, { term: "C", definition: "c" }];
  assert.deepEqual(TM.termsSection(plain, "W", "8B", PORTAL), TM.termsSection(plain, "W", "8B"), "ohne Stellen wie bisher");
  const mixed = TM.termsSection([...plain.slice(0, 2), { term: "C", definition: "c", phase: 9 }], "", "8B", PORTAL);
  assert.ok(mixed.includes("Achtung: Die Stelle von „C“ gibt es im Schulportal-Eintrag nicht mehr – Unterricks zeigt ihn deshalb immer. Gib phase und stichpunkt mit update_lesson (fachbegriffe) neu an.") &&
    mixed.includes("Ohne Stelle (immer gezeigt): A, B."));
});

/* ---------- Worker und Connector ---------- */
const TOKEN = "lehrkraft-token-anker", STOKEN = "schueler-token-anker", DEV = "acacacacacacacac";
const NOW = Date.UTC(2026, 10, 17, 9, 0), TERMS_AT = Date.UTC(2026, 10, 17, 10, 28);
const callAs = (tok) => async (c, fn, method, path, body, ...args) => {
  const req = new Request("https://unterricks.test" + path, { method, headers: { ...(tok ? { Authorization: "Bearer " + tok } : {}), "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  try { const res = await fn({ ...c, request: req, ip: "1.2.3.4", waitUntil: () => {} }, ...args); return { status: res.status, data: await res.json() }; }
  catch (e) { return { status: e.status || 500, data: { error: e.message, code: e.code, ...(e.extra || {}) } }; }
};
const call = callAs(TOKEN), scall = callAs(STOKEN);
async function mcp(c, method, params) {
  const req = new Request("https://unterricks.test/mcp/geheim", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  return (await (await routeMcp({ ...c, request: req, ip: "1.2.3.4", waitUntil: () => {} }, "geheim")).json()).result;
}
const tool = async (c, name, args) => { const r = await mcp(c, "tools/call", { name, arguments: args }); return { text: r.content[0].text, isError: !!r.isError, data: r.structuredContent }; };
async function setup() {
  const c = fakeCtx({ SETTINGS_SECRET: "nur-test-geheimnis-1234" });
  c.now = NOW;
  await c.db.prepare("INSERT INTO teacher_tokens(token_hash, device_hash, created_at, expires_at, last_used) VALUES(?1, 'd', ?2, ?3, ?2)").bind(await sha256Hex(TOKEN), c.now, c.now + 3600e3 * 24 * 30).run();
  await setSetting(c.db, "mcp", { hash: await sha256Hex("mcp|geheim"), createdAt: 1 });
  const l = await L.createLesson(c.db, { subject: "powi", klass: "8B", title: "Gewaltenteilung", date: "2026-11-17", startTime: "10:00", durationMin: 90 }, c.now);
  const n = await L.createLesson(c.db, { subject: "powi", klass: "8B", title: "Ist das Gericht zu mächtig?", date: "2026-11-19", startTime: "10:00", durationMin: 90 }, c.now);
  c.db.raw.prepare("INSERT INTO student_devices(id, token_hash, klass, subject, created_at, last_seen, auth_until) VALUES(?, ?, '8B', 'powi', ?, ?, ?)").run(DEV, await sha256Hex(STOKEN), c.now, c.now, c.now + 3600e3 * 24 * 30);
  return { c, l, n };
}

test("Connector: update_lesson fachbegriffe mit phase/stichpunkt (Schema, Antwort mit Stellen), Prüfung gegen den gespeicherten Eintrag ohne Speichern; ohne Stellen wie bisher", async () => {
  const { c, l } = await setup();
  const ul = (await mcp(c, "tools/list", {})).tools.find((t) => t.name === "update_lesson"), it = ul.inputSchema.properties.fachbegriffe.items;
  assert.deepEqual([it.required, it.properties.phase.minimum, it.properties.phase.maximum, it.properties.stichpunkt.minimum, it.properties.stichpunkt.maximum], [["begriff", "definition"], 1, 99, 0, 50]);
  assert.ok(ul.description.includes(" – je Begriff nur, wenn seine Stelle im Unterricht (phase, stichpunkt) vor einem Zwischenstopp liegt."));
  // vor dem Schulportal-Eintrag: abgelehnt, nichts gespeichert
  let r = await tool(c, "update_lesson", { lesson_id: l.id, fachbegriffe: ARGS, titel: "Neu" });
  assert.ok(r.isError && r.text.startsWith("Die Fachbegriffe passen nicht zum gespeicherten Schulportal-Eintrag – nichts gespeichert. Der Schulportal-Eintrag hat noch keine nummerierten Phasen"), r.text);
  assert.deepEqual([(await L.getLesson(c.db, l.id)).title, (await L.getLesson(c.db, l.id)).terms], ["Gewaltenteilung", null]);
  await L.savePortal(c.db, l.id, PORTAL, null, "claude", c.now, true);
  r = await tool(c, "update_lesson", { lesson_id: l.id, fachbegriffe: [...ARGS.slice(0, 3), { ...ARGS[3], phase: 3, stichpunkt: 4 }] });
  assert.ok(r.isError && r.text.includes("Fachbegriff 4 („Verfassungsgericht“): Phase 3 hat nur 1 Stichpunkt – stichpunkt 4 gibt es dort nicht.") && r.text.endsWith("0 bzw. ohne stichpunkt = die Phase allgemein.)"), r.text);
  r = await tool(c, "update_lesson", { lesson_id: l.id, fachbegriffe: [...ARGS.slice(0, 2), { begriff: "X", definition: "x", stichpunkt: 1 }] });
  assert.ok(r.isError && r.text.startsWith("fachbegriffe: Fachbegriff 3 („X“): stichpunkt gehört zu einer phase"), r.text);
  r = await tool(c, "update_lesson", { lesson_id: l.id, fachbegriffe: ARGS });
  assert.equal(r.text, "Gespeichert. Fachbegriffe dieser Sitzung (4): Macht, Gewaltenteilung, Kontrolle, Verfassungsgericht – die Schüler:innen sehen sie ab Di., 17.11.2026, 11:28 Uhr (2 Minuten vor dem Ende der Sitzung). " +
    "Stellen: Macht → Phase 1 · Stichpunkt 1; Gewaltenteilung → Phase 2 · Stichpunkt 1; Kontrolle → Phase 2 · Stichpunkt 2; Verfassungsgericht → Phase 3.");
  assert.deepEqual(r.data.lesson.terms, TM.validateTerms(T4));
  // PATCH der Sitzungsseite: dieselbe Prüfung
  let p = await call(c, L.routeLessonPatch, "PATCH", "/x", { terms: [...T4.slice(0, 3), { ...T4[3], phase: 8 }] }, l.id);
  assert.ok(p.status === 400 && p.data.error.includes("Phase 8 gibt es im Schulportal-Eintrag nicht (dort: 1, 2, 3)."));
  // Zwischenstopp (aus der Präsentation): die Antwort nennt, wer nicht angezeigt wird
  await L.savePortal(c.db, l.id, stopBefore("**3)"), null, "lehrkraft", c.now);
  r = await tool(c, "update_lesson", { lesson_id: l.id, fachbegriffe: ARGS });
  assert.ok(r.text.endsWith(" Wegen des Zwischenstopps sehen die Schüler:innen Verfassungsgericht nicht (Stelle nach dem Zwischenstopp)."), r.text);
  // Eintrag geändert, Phase 3 fehlt → Erinnerung in save_schulportal_entry; get_lesson nennt es
  r = await tool(c, "save_schulportal_entry", { lesson_id: l.id, text: "**1) Einstieg**\n- Karikatur\n\n**2) Partnerarbeit**\n- Feibeitsblatt\n- Ergebnisse" });
  assert.ok(r.text.endsWith(" Die Stelle der Fachbegriffe „Verfassungsgericht“ gibt es im neuen Schulportal-Eintrag nicht mehr – sie gelten jetzt als „immer“ (die Schüler:innen sehen sie auch nach einem Zwischenstopp); " +
    "gib phase und stichpunkt mit update_lesson (fachbegriffe) neu an."), r.text);
  const g = (await tool(c, "get_lesson", { lesson_id: l.id })).text;
  assert.ok(g.includes("- Verfassungsgericht: Gericht, das über die Verfassung wacht. (Phase 3 – gibt es im Schulportal-Eintrag nicht mehr; gilt als „immer“)"));
  assert.ok(g.includes("Achtung: Die Stelle von „Verfassungsgericht“ gibt es im Schulportal-Eintrag nicht mehr"));
});

test("Schüler:innen: ab termsAt nur Begriffe erreichter Stellen; Zwischenstopp verschoben → folgt beim nächsten Abruf; entfernt → alle; ohne Stellen alle (wie bisher); nie die Zahl der verborgenen", async () => {
  const { c, l } = await setup();
  await L.savePortal(c.db, l.id, stopBefore("- Ergebnisse"), null, "claude", c.now, true);
  assert.equal((await call(c, L.routeLessonPatch, "PATCH", "/x", { terms: T4 }, l.id)).status, 200);
  assert.equal((await scall(c, ST.routeStudentJoin, "POST", "/api/student/join", { code: l.code })).status, 200);
  const view = async () => (await scall(c, ST.routeStudentLesson, "GET", "/x", undefined, l.id)).data;
  assert.equal((await view()).terms, null, "vor termsAt nichts");
  c.now = TERMS_AT;
  let v = await view();
  assert.deepEqual(v.terms.map((x) => x.term), ["Macht", "Gewaltenteilung"]);
  assert.ok(!JSON.stringify(v).includes("Kontrolle") && !JSON.stringify(v).includes("Verfassungsgericht") && !JSON.stringify(v).includes("Ergebnisse im Plenum"), "weder Begriff noch Eintrag");
  assert.deepEqual(Object.keys(v.terms[0]), ["term", "definition"], "keine Stelle an die Schüler:innen");
  await L.savePortal(c.db, l.id, stopBefore("**3)"), null, "lehrkraft", c.now);
  assert.deepEqual((await view()).terms.map((x) => x.term), ["Macht", "Gewaltenteilung", "Kontrolle"], "verschoben (nach termsAt)");
  await L.savePortal(c.db, l.id, PORTAL, null, "lehrkraft", c.now);
  assert.deepEqual((await view()).terms.map((x) => x.term), ["Macht", "Gewaltenteilung", "Kontrolle", "Verfassungsgericht"], "ohne Zwischenstopp alle");
  await L.savePortal(c.db, l.id, STOP + "\n" + PORTAL, null, "lehrkraft", c.now);
  assert.equal((await view()).terms, null, "Zwischenstopp ganz am Anfang: keiner");
  // ohne Stellen: wie bisher alle
  assert.equal((await call(c, L.routeLessonPatch, "PATCH", "/x", { terms: T4.map((x) => ({ term: x.term, definition: x.definition })) }, l.id)).status, 200);
  assert.equal((await view()).terms.length, 4);
});

test("Weitergabe: prevStopInfo.openTerms, get_lesson und Prompt der nächsten Stunde nennen die Begriffe der nicht geschafften Phasen – ohne solche byte-gleich", async () => {
  const { c, l, n } = await setup();
  await L.savePortal(c.db, l.id, stopBefore("**2)"), null, "claude", c.now, true);
  assert.equal((await call(c, L.routeLessonPatch, "PATCH", "/x", { terms: T4 }, l.id)).status, 200);
  const d = (await call(c, L.routeLessonGet, "GET", "/x", undefined, n.id)).data;
  assert.deepEqual(d.previousStop.openTerms.map((x) => [x.term, x.phase, x.point]), [["Gewaltenteilung", 2, 1], ["Kontrolle", 2, 2], ["Verfassungsgericht", 3, 0]]);
  const line = TM.termsOpenText(d.previousStop.openTerms);
  const g = (await tool(c, "get_lesson", { lesson_id: n.id })).text;
  const sec = g.slice(g.indexOf("## Vorige Stunde nicht vollständig beendet"));
  // Nachtrag 69: danach die Hausaufgabe der vorigen Stunde (hier keine)
  assert.ok(sec.includes(">>>\n" + line + "\n" + P.STOP_HW_NONE + "\nEntscheidung der Lehrkraft: noch nicht entschieden"), sec.slice(0, 1200));
  const prompt = P.claudeLessonPrompt({ lessonId: n.id, subject: "powi", klass: "8B", lesson: { title: n.title, durationMin: 90 }, materials: [], sheets: [], messages: [], previousStop: d.previousStop });
  assert.ok(prompt.includes(">>>\n" + line + "\n" + P.STOP_HW_NONE + "\nStand: Ich habe noch nicht entschieden"), "Prompt „Stunde mit Claude planen“");
  // alle Begriffe vor dem Zwischenstopp bzw. ohne Stellen: kein Satz, previousStop ohne openTerms
  assert.equal((await call(c, L.routeLessonPatch, "PATCH", "/x", { terms: T4.map((x) => ({ term: x.term, definition: x.definition })) }, l.id)).status, 200);
  const d2 = (await call(c, L.routeLessonGet, "GET", "/x", undefined, n.id)).data;
  assert.ok(!("openTerms" in d2.previousStop));
  assert.ok(!(await tool(c, "get_lesson", { lesson_id: n.id })).text.includes("Fachbegriffe der nicht geschafften Phasen"));
});

/* ---------- Karte der Lehrkraft (public/termsedit.js) ---------- */
test("Karte der Lehrkraft: Stelle je Begriff (Auswahl aus Phasen und Stichpunkten, „immer“), Liste mit Stelle und Hinweis auf verborgene; nicht mehr vorhandene Stelle → Hinweis, „immer“ vorgewählt", async () => {
  const calls = [];
  const lesson = { id: "l1", subject: "powi", klass: "8B", date: "2026-11-17", startTime: "10:00", durationMin: 90, portal: stopBefore("**3)"),
    terms: [...TM.validateTerms(T4).slice(0, 3), { term: "Alt", definition: "Eine alte Stelle.", phase: 9, point: 0 }], termsRev: 1 };
  globalThis.__tapi = async (method, path, o = {}) => {
    calls.push({ method, path, body: o.body });
    if (method === "PATCH") { lesson.termsRev++; return { ok: true, lesson: { terms: TM.validateTerms(o.body.terms), termsRev: lesson.termsRev } }; }
    throw new ApiError("nicht nachgebildet", 404, {});
  };
  const card = TE.termsCard({ id: "l1", L: () => lesson });
  const app = document.getElementById("app"); while (app.firstChild) app.firstChild.remove(); app.append(card.el);
  const q = (s) => card.el.querySelector(s), $$ = (s) => [...card.el.querySelectorAll(s)];
  assert.deepEqual($$(".terms-item dd.terms-at").map((x) => x.textContent), ["Stelle: Phase 1 · Stichpunkt 1 – „Karikatur Wer hat die Macht? beschreiben“",
    "Stelle: Phase 2 · Stichpunkt 1 – „Feibeitsblatt Gewaltenteilung bearbeiten“", "Stelle: Phase 2 · Stichpunkt 2 – „Ergebnisse im Plenum besprechen“",
    "Stelle: Phase 9 – gibt es im Schulportal-Eintrag nicht mehr; der Begriff wird deshalb immer angezeigt."]);
  assert.equal(q("#terms-hidden").classList.contains("hidden"), true, "vor Phase 3: alle drei erreicht");
  lesson.portal = stopBefore("- Ergebnisse"); card.paintList();
  assert.equal(q("#terms-hidden").textContent, "Wegen des Zwischenstopps sehen die Schüler:innen diesen Begriff nicht – ihre Stelle im Unterricht wurde nicht erreicht: „Kontrolle“.");
  assert.ok($$(".terms-item")[2].querySelector(".terms-hidden-badge"));
  // Bearbeiten: Auswahl
  D.userClick(q("#terms-edit"));
  const sel = $$("select.terms-a");
  assert.equal(sel.length, 4);
  assert.deepEqual([...sel[0].querySelectorAll("optgroup")].map((g) => g.getAttribute("label")), ["1) Einstieg", "2) Partnerarbeit", "3) Diskussion"]);
  assert.deepEqual([...sel[0].querySelectorAll("option")].map((o) => o.value), ["", "1:0", "1:1", "2:0", "2:1", "2:2", "3:0", "3:1"]);
  assert.deepEqual(sel.map((s) => s.value), ["1:1", "2:1", "2:2", ""], "nicht mehr vorhandene Stelle → „immer“");
  assert.ok($$(".terms-row")[3].textContent.includes("Die bisherige Stelle (Phase 9) gibt es im Schulportal-Eintrag nicht mehr – bitte neu wählen (sonst „immer“)."));
  assert.equal($$(".terms-row")[0].querySelectorAll("label")[2].textContent, "Stelle im Unterricht zu Begriff 1");
  assert.equal(q("#terms-a-h").textContent, TE.TERMS_AT_HINT);
  sel[3].value = "3:1";
  D.fire(q("#terms-form"), "submit"); await D.sleep(10);
  assert.deepEqual(calls[0].body.terms.map((x) => [x.term, x.phase, x.point]), [["Macht", 1, 1], ["Gewaltenteilung", 2, 1], ["Kontrolle", 2, 2], ["Alt", 3, 1]]);
  // „immer“ gewählt: ohne Stelle im Body
  D.userClick(q("#terms-edit"));
  $$("select.terms-a")[0].value = "";
  D.fire(q("#terms-form"), "submit"); await D.sleep(10);
  assert.deepEqual(calls[1].body.terms[0], { term: "Macht", definition: "Die Möglichkeit, den eigenen Willen durchzusetzen." });
});

test("Sitzungsdatei: Stellen reisen mit dem Schulportal-Eintrag (tolerant gelesen)", () => {
  const data = SF.cleanSessionFile({ kind: "unterricks-sitzung", v: 1, source: { subject: "powi", klass: "8B" }, lesson: { portal: PORTAL, terms: [...T4.slice(0, 3), { term: "Kaputt", definition: "x", phase: "drei" }] }, files: [] });
  assert.deepEqual(data.lesson.terms.map((x) => [x.term, x.phase]), [["Macht", 1], ["Gewaltenteilung", 2], ["Kontrolle", 2], ["Kaputt", undefined]]);
});
