// Nachtrag 75 (Wunsch der Lehrkraft vom 10.12.2026): Selbstlern-Phase ohne Lehrkraft – Arbeitsaufträge für zwei Drittel der Zeit, Einzelarbeit, Sicherung über das
// Feibeitsblatt, Methodenwechsel, Erklärvideo bzw. -podcast aus Gemini Notebook (Station erklaermedium) und die Leitpräsentation, die die Schüler:innen oben
// selbst durchklicken (Feibeitsblätter erst ab ihrer Folie). Prompt, Zuordnung Folie → Feibeitsblatt, Prüfen der Dateien, Routen, Range-Anfragen. Frei erfundene Inhalte.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { register } from "node:module";
const { stubs } = await import("./fake-dom.mjs");
register(stubs);
const SL = await import("../../public/selbstlern.js");
const S = await import("../../public/shared.js");
const { fakeCtx } = await import("./fake-d1.mjs");
const L = await import("../../worker/lessons.js");
const SUB = await import("../../worker/substitute.js");
const ST = await import("../../worker/student.js");
const F = await import("../../worker/files.js");
const { routeMcp } = await import("../../worker/mcp.js");
const { sha256Hex, parseRange } = await import("../../worker/lib.js");
const PC = await import("../../worker/podcast.js");
const { setSetting } = await import("../../worker/db.js");

const ID = "0123456789abcdef";
const CTX = (klass, durationMin) => ({ lessonId: ID, code: "K7QM4X", subject: "powi", klass, lesson: { title: "Inflation", durationMin, date: "2026-12-14", startTime: "08:00" }, classSize: 26, teacherNextDate: "2026-12-16" });

/* ---------- Prompt ---------- */
test("Prompt: zwei Drittel der Zeit, Einzelarbeit, Sicherung über das Feibeitsblatt, Methodenwechsel, Gemini Notebook, Leitpräsentation als Schritt 9", () => {
  assert.equal(SL.selbstlernWorkMinutes(90), 60);
  assert.equal(SL.selbstlernWorkMinutes(45), 30);
  assert.equal(SL.selbstlernWorkMinutes(0), 30, "ohne Dauer: 45 Minuten");
  const p = SL.claudeSelbstlernPrompt(CTX("9B", 90));
  for (const s of ["- Dauer: 90 Minuten – plane Arbeitsaufträge für 60 Minuten (zwei Drittel, siehe „Feste Vorgaben“)",
    "Weil ich nicht da bin, erschließen die Schüler:innen die Inhalte in Einzelarbeit.",
    "Plane die Arbeitsaufträge nur für zwei Drittel der Sitzung – die Minuten aller Stationen ergeben zusammen ungefähr 60 Minuten (zwei Drittel von 90 Minuten).",
    "- Einzelarbeit: Jede Schülerin und jeder Schüler erschließt die Inhalte allein – keine Partner- oder Gruppenarbeit",
    "- Sicherung: Eine Sicherung im Plenum ist nicht möglich – diese Rolle übernimmt das Feibeitsblatt: Die Schüler:innen holen sich die KI-Rückmeldung (sie gleicht ihre Antworten mit der Checkliste ab)",
    "bekommen danach die Lösungs-PDF mit Checkliste und Musterlösungen", "Ohne eine von mir bestätigte Checkliste gibt es kein KI-Feedback",
    "- Methodenwechsel: Lange Einzelarbeit ist anstrengend – wechsle Methoden und Antwortformen, nicht überall nur Text schreiben: z. B. ein Schaubild im Feibeitsblatt zeichnen (Antwortart „foto“",
    "- Erklärvideo oder Erklär-Podcast aus Gemini Notebook (`erklaermedium`): Gemini Notebook (früher NotebookLM) von Google", "du in diesem Chat Claude in Chrome nutzen kannst",
    "keine Angaben über Schüler:innen", "In der Station gibst du keine file_id an.", "(MP4, M4A, MP3, AAC oder WAV, höchstens 95 MB)", "sag es mir und wähle eine andere Methode",
    "## Leitpräsentation (erst nach meiner Zustimmung, Schritt 9)", "direkt eine **PDF-Datei** im Querformat 16:9", "Text als echter Text (nicht als Bild)",
    "und als letzte Zeile steht in roter, fetter Schrift: „Danach: Komm zurück zu dieser Präsentation und klicke weiter.“",
    "Ein Feibeitsblatt erscheint für die Schüler:innen erst, wenn sie die erste Folie erreichen, die das Wort „Feibeitsblatt“ zusammen mit seinem Titel nennt",
    "Nenne den Titel deshalb erst auf der Folie, die seine Bearbeitung anweist", "(zusammen ca. 60 Minuten)",
    "9. Erst wenn die Sitzung umgestellt ist: Erstelle die Leitpräsentation", "10. Sage mir zum Schluss kurz",
    "dann löschst du sie mit `delete_material` (Papierkorb, 30 Tage wiederherstellbar)"]) assert.ok(p.includes(s), s);
  assert.ok(!p.includes("Der Connector kann nichts löschen"), "Nachtrag 74: der Connector kann löschen");
  assert.ok(!/Partner\b|Sitznachbar/.test(p.replace("keine Partner- oder Gruppenarbeit", "")), "keine Partnerarbeit mehr als Beispiel");
  assert.ok(p.indexOf("8. Stelle die Sitzung mit `save_selbstlern` um") < p.indexOf("9. Erst wenn die Sitzung umgestellt ist") && p.indexOf("9. Erst wenn") < p.indexOf("10. Sage mir"), "Reihenfolge der Schritte");
  assert.ok(p.indexOf("4. Passe die gewählte Idee nach meinen Wünschen an, bis ich ihr ausdrücklich zustimme") < p.indexOf("9. Erst wenn"), "Leitpräsentation erst nach der Zustimmung");
  // Jg. 5/6: auf Papier – keine Leitpräsentation, kein Erklärvideo, aber zwei Drittel und Einzelarbeit
  const a = SL.claudeSelbstlernPrompt(CTX("6B", 45));
  assert.ok(a.includes("Plane die Arbeitsaufträge nur für zwei Drittel der Sitzung – die Minuten aller Stationen ergeben zusammen ungefähr 30 Minuten (zwei Drittel von 45 Minuten)."));
  assert.ok(a.includes("- Einzelarbeit:") && a.includes("- Methodenwechsel: Lange Einzelarbeit ist anstrengend – wechsle die Arbeitsformen"));
  for (const s of ["Leitpräsentation", "erklaermedium", "Gemini Notebook", "- Sicherung:"]) assert.ok(!a.includes(s), "Jg. 5/6 ohne " + s);
  assert.ok(a.includes("9. Sage mir zum Schluss kurz") && !a.includes("10. "));
});

test("Knopf „Leitpräsentation mit Claude erstellen“: eigener Prompt mit denselben Regeln, erst Aufbau abstimmen, nichts in Unterricks ändern", () => {
  const p = SL.claudeGuidePrompt(CTX("9B", 90));
  for (const s of ["Sitzungs-ID: " + ID, "90 Minuten (Arbeitsaufträge für etwa 60 Minuten)", ...SL.GUIDE_RULES, "`get_lesson` mit der Sitzungs-ID " + ID,
    "Zeige mir den Aufbau Folie für Folie", "Ändere nichts in Unterricks.", "Erstelle dann die PDF-Datei zum Herunterladen."]) assert.ok(p.includes(s), s);
  for (const s of SL.GUIDE_RULES) assert.ok(SL.claudeSelbstlernPrompt(CTX("9B", 90)).includes(s), "dieselben Regeln im Prompt der Umplanung");
});

/* ---------- Folien → Feibeitsblätter ---------- */
test("Zuordnung: ein Feibeitsblatt erscheint ab der ersten Folie, die „Feibeitsblatt“ und seinen Titel nennt – eine Übersicht ohne Titel zählt nicht", () => {
  const refs = SL.cleanGuideRefs([
    { n: 2, text: "Heute: Station 1 Erklärvideo · Station 2 Feibeitsblatt · Station 3 Feibeitsblatt" },                       // Übersicht ohne Titel
    { n: 5, text: "Bearbeite jetzt Aufgabe 1 bis 3 im Feibeitsblatt „Inflation verstehen“ (unten auf dieser Seite). Danach: Komm zurück …" },
    { n: 9, text: "Feibeitsblatt „Inflation verstehen“: Aufgabe 4" },
    { n: 11, text: "Bearbeite das Feibeitsblatt | FeibeitsblattWarenkorbund Preise" },                                          // in Stücken gesetzt
    { n: 12, text: "Ohne das Wort: Inflation verstehen" },                                                                      // fällt weg
    { n: 5, text: "Feibeitsblatt doppelt" }, { n: 0, text: "Feibeitsblatt" }, { n: 99, text: "Feibeitsblatt" }, null, "x",
  ], 20);
  assert.deepEqual(refs.map((r) => r.n), [2, 5, 9, 11]);
  const g = { fileId: "a".repeat(16), pages: 20, refs };
  assert.deepEqual(SL.guideLocks(g, [{ code: "AEH4VY", titles: ["Inflation verstehen", "Station: Inflation"] }, { code: "K7QM4X", titles: ["Der Warenkorb"] },
    { code: "ZZZ222", titles: ["Gibt es nicht"] }]), { AEH4VY: 5 }, "Warenkorb: nicht alle Wörter auf einer Folie; ohne Folie → von Beginn an sichtbar");
  assert.equal(SL.guideNames("Feibeitsblatt „Die Rolle der EZB“", "Rolle der EZB"), true);
  assert.equal(SL.guideNames("Feibeitsblatt: Preise, Inflation und Geld", "Inflation und Preise"), true, "alle Wörter (≥ 3 Buchstaben) genügen");
  assert.equal(SL.guideNames("Feibeitsblatt: EZB", "EZB"), false, "zu kurz für einen wörtlichen Treffer, nur ein Wort");
  assert.deepEqual(SL.guideLocks(null, [{ code: "AEH4VY", titles: ["x"] }]), {});
  assert.equal(SL.cleanGuideRefs(Array.from({ length: 200 }, (_, i) => ({ n: i + 1, text: "Feibeitsblatt " + "x".repeat(2000) })), 150).length, SL.GUIDE_LIMITS.refs);
  assert.ok(SL.cleanGuideRefs([{ n: 1, text: "Feibeitsblatt " + "y".repeat(5000) }], 1)[0].text.length <= SL.GUIDE_LIMITS.text);
});

test("Erklärvideo bzw. -podcast: Art aus den ersten Bytes – nur, was ein iPad abspielt", () => {
  const bytes = (...parts) => { const out = new Uint8Array(64); let i = 0; for (const p of parts) for (const b of typeof p === "string" ? [...p].map((ch) => ch.charCodeAt(0)) : p) out[i++] = b; return out; };
  const ftyp = (brand) => bytes([0, 0, 0, 24], "ftyp" + brand);
  assert.deepEqual(SL.mediaKind(ftyp("isom")), { mime: "video/mp4", video: true, label: "MP4" });
  assert.deepEqual(SL.mediaKind(ftyp("M4A ")), { mime: "audio/mp4", video: false, label: "M4A" });
  assert.equal(SL.mediaKind(ftyp("mp42"), "Podcast.m4a").mime, "audio/mp4");
  assert.equal(SL.mediaKind(ftyp("qt  ")).mime, "video/quicktime");
  assert.equal(SL.mediaKind(ftyp("heic")), null, "Foto im selben Behälterformat");
  assert.equal(SL.mediaKind(bytes("RIFF", [1, 2, 3, 4], "WAVE")).mime, "audio/wav");
  assert.equal(SL.mediaKind(bytes("ID3", [4, 0])).mime, "audio/mpeg");
  assert.equal(SL.mediaKind(bytes([0xff, 0xfb, 0x90, 0x64])).mime, "audio/mpeg");
  assert.equal(SL.mediaKind(bytes([0xff, 0xf1, 0x50, 0x80])).mime, "audio/aac");
  assert.equal(SL.mediaKind(bytes("%PDF-1.7")), null);
  assert.equal(SL.mediaKind(bytes("OggS")), null, "Ogg spielt nicht jedes iPad");
  assert.equal(SL.mediaKind(new Uint8Array(4)), null);
  assert.ok(SL.isMediaMime("video/mp4") && SL.isMediaMime("audio/mpeg") && !SL.isMediaMime("application/pdf") && !SL.isMediaMime("audio/ogg"));
  assert.ok(SL.MEDIA_AI_NOTE(true).includes("hat eine KI erstellt (Gemini Notebook von Google)") && SL.MEDIA_AI_NOTE(false).startsWith("Diesen Erklär-Podcast"));
});

test("normalizeSelbstlern: erklaermedium ohne file_id; ungültige file_id gemeldet; Jg. 5/6 nicht", () => {
  const st = { titel: "Erklärvideo", typ: "erklaermedium", anleitung: "Schau dir das Erklärvideo an.", minuten: 8 };
  assert.deepEqual(SL.normalizeSelbstlern({ stationen: [st] }).errors, []);
  assert.equal(SL.normalizeSelbstlern({ stationen: [st] }).data.stationen[0].fileId, undefined);
  assert.equal(SL.normalizeSelbstlern({ stationen: [{ ...st, file_id: "a".repeat(16) }] }).data.stationen[0].fileId, "a".repeat(16));
  assert.ok(SL.normalizeSelbstlern({ stationen: [{ ...st, file_id: "x" }] }).errors[0].includes("file_id ist ungültig – lass sie weg"));
  assert.ok(SL.normalizeSelbstlern({ stationen: [st] }, { analog: true }).errors[0].includes("In den Jahrgängen 5 und 6 gibt es keine iPads"));
  assert.equal(SL.stationLabel("erklaermedium"), "Erklärvideo oder -podcast");
});

test("parseRange: wie beim Podcast (lib.js, podcast.js gibt dieselbe Funktion weiter)", () => {
  assert.equal(PC.parseRange, parseRange);
  assert.deepEqual(parseRange("bytes=0-1", 10), { start: 0, end: 1 });
  assert.deepEqual(parseRange("bytes=4-", 10), { start: 4, end: 9 });
  assert.deepEqual(parseRange("bytes=-3", 10), { start: 7, end: 9 });
  assert.equal(parseRange("bytes=20-", 10), "bad");
  assert.equal(parseRange(null, 10), null);
});

/* ---------- Worker ---------- */
const TOKEN = "lehrkraft-token-123", STOKEN = "schueler-token-123", DEV = "dddddddddddddddd", NOW = Date.parse("2026-12-10T10:00:00Z"), SSTART = Date.parse("2026-12-14T07:00:00Z");
const callAs = (tok) => async (c, fn, method, path, body, ...args) => {
  const raw = body instanceof Uint8Array;
  const req = new Request("https://unterricks.test" + path, { method, headers: { ...(tok ? { Authorization: "Bearer " + tok } : {}), "Content-Type": raw ? "application/octet-stream" : "application/json",
    ...(raw ? { "Content-Length": String(body.length) } : {}) }, body: body === undefined ? undefined : raw ? body : JSON.stringify(body) });
  try { const res = await fn({ ...c, request: req, ip: "1.2.3.4", waitUntil: () => {} }, ...args); return { status: res.status, data: await res.json() }; }
  catch (e) { return { status: e.status || 500, data: { error: e.message, code: e.code } }; }
};
const call = callAs(TOKEN), scall = (c, ...a) => callAs(STOKEN)({ ...c, now: Math.max(c.now, SSTART) }, ...a);
async function tool(c, name, args) {
  const req = new Request("https://unterricks.test/mcp/geheim", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) });
  const r = (await (await routeMcp({ ...c, request: req, ip: "1.2.3.4", waitUntil: () => {} }, "geheim")).json()).result;
  return { text: r.content[0].text, isError: !!r.isError };
}
const PDF = (n) => new TextEncoder().encode("%PDF-1.7\n% Leitpräsentation " + n + "\n");
const MP4 = () => { const b = new Uint8Array(4000); b.set([0, 0, 0, 24]); b.set([..."ftypisom"].map((x) => x.charCodeAt(0)), 4); for (let i = 12; i < b.length; i++) b[i] = i % 251; return b; };
async function setup(klass = "9B") {
  const c = fakeCtx({ SETTINGS_SECRET: "nur-test-geheimnis-1234" });
  c.now = NOW;
  await c.db.prepare("INSERT INTO teacher_tokens(token_hash, device_hash, created_at, expires_at, last_used) VALUES(?1, 'd', ?2, ?3, ?2)").bind(await sha256Hex(TOKEN), c.now, c.now + 3600e3).run();
  await setSetting(c.db, "mcp", { hash: await sha256Hex("mcp|geheim"), createdAt: 1 });
  const l = await L.createLesson(c.db, { subject: "powi", klass, title: "Inflation", date: "2026-12-14", startTime: "08:00", durationMin: 90 }, c.now);
  await L.createLesson(c.db, { subject: "powi", klass, title: "Nächste", date: "2026-12-16", startTime: "08:00", durationMin: 90 }, c.now);
  c.db.raw.prepare("INSERT INTO fb_sheets(lesson_id, code, title, created_at) VALUES(?, 'AEH4VY', 'Inflation verstehen', ?)").run(l.id, c.now);
  c.db.raw.prepare("INSERT INTO files(id, lesson_id, area, kind, name, mime, size, status, source, fb_code, created_at, updated_at) VALUES(?, ?, 'student', 'file', 'Notfall-Feibeitsblatt – Inflation verstehen.pdf', 'application/pdf', 4, 'ready', 'notfall', 'AEH4VY', ?, ?)")
    .run("4".repeat(16), l.id, c.now, c.now);
  c.env.FILES.m.set("l/" + l.id + "/f/" + "4".repeat(16), new Uint8Array([37, 80, 68, 70]));
  c.db.raw.prepare("INSERT INTO student_devices(id, token_hash, klass, subject, created_at, last_seen, auth_until) VALUES(?, ?, ?, 'powi', ?, ?, ?)").run(DEV, await sha256Hex(STOKEN), klass, c.now, c.now, c.now + 3600e3);
  assert.equal((await scall(c, ST.routeStudentJoin, "POST", "/api/student/join", { code: l.code })).status, 200);
  return { c, l };
}
const ARGS = (l, extra = {}) => ({ lesson_id: l.id, schulportal: "**1) Selbstlern-Phase**\n- Öffne die Sitzung in ~~Unterricks~~.", stationen: [
  { titel: "Erklärvideo zur Inflation", typ: "erklaermedium", anleitung: "Schau dir das Erklärvideo an.", minuten: 10 },
  { titel: "Inflation verstehen", typ: "feibeitsblatt", anleitung: "Bearbeite das Feibeitsblatt.", minuten: 40, feibeitsblatt_code: "AEH-4VY" },
  { titel: "Zusammenfassen", typ: "aufgabe", anleitung: "Schreibe drei Sätze in dein Heft.", minuten: 10 }], ...extra });
const proposal = (c, l) => JSON.parse(c.db.raw.prepare("SELECT proposal FROM substitutes WHERE lesson_id=?").get(l.id).proposal);

test("Leitpräsentation: hochladen (erst unsichtbar) → Folientexte → Feibeitsblatt erst ab seiner Folie; Ersetzen, get_lesson, erneutes save_selbstlern behält sie, Entfernen", async () => {
  const { c, l } = await setup();
  const G = "/api/teacher/lessons/" + l.id + "/selbstlern/guide?name=" + encodeURIComponent("Leitpräsentation Inflation.pdf");
  assert.equal((await call(c, SUB.routeGuideUpload, "POST", G, PDF(1), l.id)).status, 409, "ohne Selbstlern-Phase");
  assert.ok(!(await tool(c, "save_selbstlern", ARGS(l))).isError);
  assert.equal((await call(c, SUB.routeGuideUpload, "POST", G, new TextEncoder().encode("kein PDF hier"), l.id)).status, 415);
  const up = await call(c, SUB.routeGuideUpload, "POST", G, PDF(1), l.id);
  assert.equal(up.status, 200, JSON.stringify(up.data));
  const fid = up.data.file.id;
  assert.equal(c.db.raw.prepare("SELECT status, source, area FROM files WHERE id=?").get(fid).status, "processing");
  let sv = (await scall(c, ST.routeStudentLesson, "GET", "/x", undefined, l.id)).data;
  assert.equal(sv.selbstlern.guide, undefined, "noch nicht fertig: keine Leitpräsentation, nichts gesperrt");
  assert.ok(!sv.files.some((f) => f.id === fid));
  assert.equal((await call(c, SUB.routeGuidePut, "PUT", "/x", { fileId: "f".repeat(16), pages: 3, refs: [] }, l.id)).status, 404);
  assert.equal((await call(c, SUB.routeGuidePut, "PUT", "/x", { fileId: fid, pages: 0, refs: [] }, l.id)).status, 400);
  const put = await call(c, SUB.routeGuidePut, "PUT", "/x", { fileId: fid, pages: 8, refs: [{ n: 1, text: "Heute: Feibeitsblatt (Station 2)" }, { n: 4, text: "Bearbeite jetzt das Feibeitsblatt „Inflation verstehen“. Danach: Komm zurück …" }] }, l.id);
  assert.equal(put.status, 200, JSON.stringify(put.data));
  assert.deepEqual(put.data.guide.refs.map((r) => r.n), [1, 4]);
  sv = (await scall(c, ST.routeStudentLesson, "GET", "/x", undefined, l.id)).data;
  assert.deepEqual(sv.selbstlern.guide, { fileId: fid, pages: 8, locks: { AEH4VY: 4 } });
  assert.ok(sv.files.some((f) => f.id === fid && f.mime === "application/pdf"), "die PDF selbst ist abrufbar (Folienfenster)");
  assert.deepEqual(sv.files.find((f) => f.notfall).fbCode, "AEH4VY", "Notfall-Feibeitsblatt trägt seinen Code (wird bis zur Folie ausgeblendet)");
  // get_lesson nennt Leitpräsentation und Folie
  const gl = await tool(c, "get_lesson", { lesson_id: l.id });
  assert.ok(gl.text.includes("Leitpräsentation: „Leitpräsentation Inflation.pdf“") && gl.text.includes("AEH-4VY ab Folie 4"), gl.text.slice(gl.text.indexOf("Leitpräsentation"), gl.text.indexOf("Leitpräsentation") + 300));
  // erneutes save_selbstlern (Claude überarbeitet): die Leitpräsentation bleibt
  const r2 = await tool(c, "save_selbstlern", ARGS(l, { schulportal: undefined }));
  assert.ok(!r2.isError, r2.text);
  assert.ok(r2.text.includes("Leitpräsentation: hochgeladen (8 Folien)"), r2.text);
  assert.equal(proposal(c, l).guide.fileId, fid);
  // ersetzen: die alte Datei und ein nie fertiger Versuch verschwinden
  const stale = (await call(c, SUB.routeGuideUpload, "POST", G, PDF(2), l.id)).data.file.id;
  const fid2 = (await call(c, SUB.routeGuideUpload, "POST", G, PDF(3), l.id)).data.file.id;
  assert.equal((await call(c, SUB.routeGuidePut, "PUT", "/x", { fileId: fid2, pages: 5, refs: [] }, l.id)).status, 200);
  for (const x of [fid, stale]) { assert.equal(c.db.raw.prepare("SELECT COUNT(*) AS n FROM files WHERE id=?").get(x).n, 0); assert.ok(!c.env.FILES.m.has("l/" + l.id + "/f/" + x)); }
  sv = (await scall(c, ST.routeStudentLesson, "GET", "/x", undefined, l.id)).data;
  assert.deepEqual(sv.selbstlern.guide.locks, {}, "keine Folie nennt das Blatt: von Beginn an sichtbar");
  // gelöschte Datei (z. B. in der Materialliste): keine Leitpräsentation mehr – nichts bleibt gesperrt
  c.db.raw.prepare("UPDATE files SET status='processing' WHERE id=?").run(fid2);
  assert.equal((await scall(c, ST.routeStudentLesson, "GET", "/x", undefined, l.id)).data.selbstlern.guide, undefined);
  c.db.raw.prepare("UPDATE files SET status='ready' WHERE id=?").run(fid2);
  assert.equal((await call(c, SUB.routeGuideDelete, "DELETE", "/x", undefined, l.id)).data.deleted, 1);
  assert.equal(proposal(c, l).guide, null);
  assert.ok(!c.env.FILES.m.has("l/" + l.id + "/f/" + fid2));
});

test("Erklärvideo: Hochladen je Station (Bytes geprüft), Abspielen über einen langen, inline signierten Link mit Range-Anfragen; Ersetzen, erneutes save_selbstlern, Wiederherstellen", async () => {
  const { c, l } = await setup();
  assert.ok(!(await tool(c, "save_selbstlern", ARGS(l))).isError);
  const sid = proposal(c, l).stationen[0].id, M = (q) => "/api/teacher/lessons/" + l.id + "/selbstlern/media?station=" + q + "&name=Erkl%C3%A4rvideo.mp4";
  assert.equal((await call(c, SUB.routeMediaUpload, "POST", M(proposal(c, l).stationen[2].id), MP4(), l.id)).status, 404, "nur Stationen erklaermedium");
  const bad = await call(c, SUB.routeMediaUpload, "POST", M(sid), PDF(1), l.id);
  assert.equal(bad.status, 415); assert.ok(bad.data.error.includes("MP4, M4A, MP3, AAC oder WAV"));
  assert.equal(c.db.raw.prepare("SELECT COUNT(*) AS n FROM files WHERE source='selbstlern'").get().n, 0, "nichts gespeichert");
  let sv = (await scall(c, ST.routeStudentLesson, "GET", "/x", undefined, l.id)).data;
  assert.equal(sv.selbstlern.stationen[0].fileId, undefined);
  const up = await call(c, SUB.routeMediaUpload, "POST", M(sid), MP4(), l.id);
  assert.equal(up.status, 200, JSON.stringify(up.data));
  assert.deepEqual({ mime: up.data.file.mime, video: up.data.file.video, size: up.data.file.size }, { mime: "video/mp4", video: true, size: 4000 });
  const vid = up.data.file.id;
  assert.equal(proposal(c, l).stationen[0].fileId, vid);
  sv = (await scall(c, ST.routeStudentLesson, "GET", "/x", undefined, l.id)).data;
  assert.equal(sv.selbstlern.stationen[0].fileId, vid);
  // Link: inline (zum Abspielen) und 6 Stunden gültig
  const link = await scall(c, ST.routeStudentFileLink, "POST", "/x", {}, vid);
  assert.equal(link.status, 200);
  const u = new URL("https://unterricks.test" + link.data.url);
  assert.equal(u.searchParams.get("d"), "i");
  assert.ok(Number(u.searchParams.get("e")) - SSTART >= SL.MEDIA_LINK_TTL_MS - 1000);
  const dl = async (range) => F.routeDownload({ ...c, now: SSTART + 3600e3, request: new Request(u, { headers: range ? { Range: range } : {} }) }, vid);
  let res = await dl("bytes=0-1");
  assert.equal(res.status, 206); assert.equal(res.headers.get("content-range"), "bytes 0-1/4000"); assert.equal(res.headers.get("accept-ranges"), "bytes");
  assert.deepEqual([...new Uint8Array(await res.arrayBuffer())], [0, 0]);
  res = await dl("bytes=3990-"); assert.equal(res.status, 206); assert.equal((await res.arrayBuffer()).byteLength, 10);
  res = await dl("bytes=5000-"); assert.equal(res.status, 416); assert.equal(res.headers.get("content-range"), "bytes */4000");
  res = await dl(null); assert.equal(res.status, 200); assert.equal(res.headers.get("content-length"), "4000");
  assert.ok(/^inline/.test(res.headers.get("content-disposition")));
  // erneutes save_selbstlern: die Datei bleibt an der Station mit demselben Titel; die Antwort nennt nichts mehr hochzuladen
  const r2 = await tool(c, "save_selbstlern", ARGS(l, { schulportal: undefined }));
  assert.ok(!r2.isError && !r2.text.includes("Noch hochzuladen"), r2.text);
  assert.equal(proposal(c, l).stationen[0].fileId, vid);
  // Claude darf die hochgeladene Datei nennen – aber nie eine andere Datei als Erklärvideo
  const r3 = await tool(c, "save_selbstlern", ARGS(l, { schulportal: undefined, stationen: [{ ...ARGS(l).stationen[0], file_id: "4".repeat(16) }] }));
  assert.ok(r3.isError && r3.text.includes("ist kein Erklärvideo bzw. -podcast, den die Lehrkraft in der Karte „Selbstlern-Phase“ hochgeladen hat"), r3.text);
  // ersetzen löscht die alte Datei
  const sid2 = proposal(c, l).stationen[0].id;
  const up2 = await call(c, SUB.routeMediaUpload, "POST", M(sid2), new Uint8Array([..."ID3"].map((x) => x.charCodeAt(0)).concat(Array(40).fill(0))), l.id);
  assert.equal(up2.status, 200); assert.equal(up2.data.file.mime, "audio/mpeg");
  assert.ok(!c.env.FILES.m.has("l/" + l.id + "/f/" + vid) && c.db.raw.prepare("SELECT COUNT(*) AS n FROM files WHERE id=?").get(vid).n === 0);
  // entfernen
  assert.equal((await call(c, SUB.routeMediaDelete, "DELETE", "/x?station=ffffffff", undefined, l.id)).status, 404, "unbekannte Station");
  assert.equal((await call(c, SUB.routeMediaDelete, "DELETE", "/api/teacher/lessons/" + l.id + "/selbstlern/media?station=" + sid2, undefined, l.id)).data.deleted, 1);
  assert.equal(proposal(c, l).stationen[0].fileId, undefined);
  const r4 = await tool(c, "save_selbstlern", ARGS(l, { schulportal: undefined }));
  assert.ok(r4.text.includes("Noch hochzuladen (Lehrkraft, Karte „Selbstlern-Phase“): Station 1 – Erklärvideo bzw. -podcast aus Gemini Notebook."), r4.text);
  // Wiederherstellen löscht alles Material der Selbstlern-Phase
  const up3 = await call(c, SUB.routeMediaUpload, "POST", M(proposal(c, l).stationen[0].id), MP4(), l.id);
  assert.equal((await call(c, SUB.routeSubstituteRestore, "POST", "/x", {}, l.id)).status, 200);
  assert.ok(!c.env.FILES.m.has("l/" + l.id + "/f/" + up3.data.file.id));
});

test("Jg. 5/6: keine Leitpräsentation und kein Erklärvideo (keine iPads)", async () => {
  const { c, l } = await setup("6B");
  await L.savePortal(c.db, l.id, "x", null, "claude", c.now);
  c.db.raw.prepare("INSERT INTO files(id, lesson_id, area, kind, name, mime, size, status, source, created_at, updated_at) VALUES(?, ?, 'print', 'file', 'Laufzettel.pdf', 'application/pdf', 4, 'ready', 'selbstlern', ?, ?)").run("9".repeat(16), l.id, c.now, c.now);
  const r = await tool(c, "save_selbstlern", { lesson_id: l.id, schulportal: "x", stationen: [{ titel: "Laufzettel", typ: "material", anleitung: "Arbeite den Laufzettel ab.", file_id: "9".repeat(16) }] });
  assert.ok(!r.isError, r.text);
  assert.ok(!r.text.includes("Leitpräsentation"), "Jg. 5/6: kein Hinweis auf die Leitpräsentation");
  const up = await call(c, SUB.routeGuideUpload, "POST", "/api/teacher/lessons/" + l.id + "/selbstlern/guide?name=x.pdf", PDF(1), l.id);
  assert.equal(up.status, 400); assert.ok(up.data.error.includes("keine iPads"));
});

/* ---------- Oberfläche (Quelltext) ---------- */
test("Schüleransicht und Karte: Leitpräsentation oben, Fortschritt je Gerät, Feibeitsblätter bis zur Folie gesperrt, Player mit KI-Kennzeichnung; Routen eingetragen", () => {
  const v = readFileSync(new URL("../../public/selbstlernview.js", import.meta.url), "utf8");
  for (const s of ["sections: [...(guideSec ? [guideSec] : []), intro, plan]", "SLV_TEXT.locked(at)", "writeGuide(o.lessonId, gFile.id, seen, n, o.store)", "onFail: (box) =>",
    "\"data-ai-generated\": \"true\"", "MEDIA_AI_NOTE(video)", "playsinline: true", "hidden() {"]) assert.ok(v.includes(s), s);
  assert.equal(SUB.GS_NO_SELBSTLERN.length > 0, true);
  const a = readFileSync(new URL("../../public/app.js", import.meta.url), "utf8");
  assert.ok(a.includes("onUnlock: () => paintMats(matsData)") && a.includes("slv.hidden()") && a.includes("later.has(f.fbCode)"));
  const sv = readFileSync(new URL("../../public/slideviewer.js", import.meta.url), "utf8");
  assert.ok(sv.includes("if (o.onShow) { try { o.onShow(n); } catch {} }"));
  const card = readFileSync(new URL("../../public/substitute.js", import.meta.url), "utf8");
  for (const s of ["Leitpräsentation hochladen (PDF)", "Leitpräsentation mit Claude erstellen", "Erklärvideo oder -podcast hochladen", "/selbstlern/guide", "/selbstlern/media?station=", "erscheint ab Folie "])
    assert.ok(card.includes(s), s);
  const idx = readFileSync(new URL("../../worker/index.js", import.meta.url), "utf8");
  for (const s of ["SUB.routeGuideUpload", "SUB.routeGuidePut", "SUB.routeGuideDelete", "SUB.routeMediaUpload", "SUB.routeMediaDelete"]) assert.ok(idx.includes(s), s);
  // CSP: Video und Audio vom eigenen Server (bzw. vom Worker, wenn die Seite auf GitHub Pages liegt)
  assert.ok(readFileSync(new URL("../../public/_headers", import.meta.url), "utf8").includes("media-src 'self'"));
});

/* Nachtrag 75 (Prüfung vor dem Push): tapi/api nehmen als drittes Argument Optionen ({body, signal, token, headers, raw}) – ein Objekt mit Feldern des
   Rumpfes direkt dort kommt nie beim Server an (so scheiterte das Speichern der Leitpräsentation zuerst mit 404). Gilt für alle Seiten. */
test("tapi/api: Rumpf immer als { body: … } – nie die Felder direkt als Optionen", () => {
  const OPT = new Set(["body", "signal", "token", "headers", "raw", "timeout", "keepalive"]);
  const dir = new URL("../../public/", import.meta.url), bad = [];
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".js"))) {
    const src = readFileSync(new URL(f, dir), "utf8");
    for (const m of src.matchAll(/\b(?:tapi|api)\("(?:GET|POST|PUT|PATCH|DELETE)",[^;\n]*?,\s*\{\s*([A-Za-z_$][\w$]*)\s*[:,}]/g))
      if (!OPT.has(m[1])) bad.push(f + ": " + m[0].slice(0, 120));
  }
  assert.deepEqual(bad, []);
});
