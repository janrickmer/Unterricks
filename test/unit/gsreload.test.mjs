// Grundschul-Einheiten und -Sitzungen wieder laden (Nachtrag 55, Wunsch der Lehrkraft vom 29.11.2026): Rundweg Einheit der Grundschule → „Einheit als Datei“
// (ZIP) → in eine neue Einheit eines anderen Grundschulkurses laden → Sitzungen anlegen und füllen – Verlaufsplan mit umgeschriebenen PDF-Verweisen (ohne
// Zwischenstopp), Inhalt und Hinweis für die Eltern, Hausaufgabe, Zusammenfassung, Kurzplan, Gegenstände, PDFs je Bereich samt „Auch ausdrucken“, Bildkarten
// (hochgeladen und von Claude gestaltet) samt Erzähltexten, Freigabe und Druckangaben, Druckliste, Druckangaben wiederverwendeter Bildkarten. Dazu die Ablehnung
// bei vermischten Schulformen (Browser und Worker) und dass das Gymnasium bleibt, wie es war. Browser-Module mit fake-dom.mjs, Server über worker/index.js mit
// D1 auf SQLite und R2 als Map (fake-d1.mjs); Hochladen (XMLHttpRequest) und Herunterladen (fetch) gehen an denselben Worker.
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
const { installDom, stubs } = await import("./fake-dom.mjs");
register(stubs);
const D = installDom({ hash: "#/lk" });
const { fakeCtx } = await import("./fake-d1.mjs");
const { sha256Hex } = await import("../../worker/lib.js");
const { fileKey } = await import("../../worker/files.js");
const worker = (await import("../../worker/index.js")).default;
const { createLesson } = await import("../../worker/lessons.js");
const { ApiError } = await import("../../public/ui.js");
const S = await import("../../public/shared.js");
const TP = await import("../../public/teacherplan.js");
const UF = await import("../../public/unitfile.js");
const IO = await import("../../public/sessionio.js");
const B = await import("../../public/backup.js");
const UN = await import("../../public/units.js");
const { readZip } = await import("../../public/zip.js");

const TOKEN = "lehrkraft";   // wie T.token der Attrappe von teacher.js (ui.js upload)
const te = new TextEncoder(), td = new TextDecoder();
const pdf = (tag) => te.encode("%PDF-1.4\n% " + tag + "\n%%EOF\n");
const HTML = (tag) => "<style>@page{size:A4;margin:0}</style><section>" + tag + "</section>";

/* ---------- Server: der echte Worker auf D1 (SQLite) und R2 (Map) ---------- */
async function server() {
  const c = fakeCtx({ SETTINGS_SECRET: "nur-test-geheimnis-gsreload" });
  await c.db.prepare("INSERT INTO teacher_tokens(token_hash, device_hash, created_at, expires_at, last_used) VALUES(?1, 'd', ?2, ?3, ?2)").bind(await sha256Hex(TOKEN), Date.now(), Date.now() + 30 * 86400e3).run();
  const env = c.env, calls = [];
  const send = (path, init) => worker.fetch(new Request("https://unterricks.test" + path, init), env, { waitUntil: () => {} });
  const api = async (method, path, o = {}) => {
    calls.push({ method, path, body: o.body });
    const res = await send(path, { method, headers: { Authorization: "Bearer " + TOKEN, ...(o.body !== undefined ? { "Content-Type": "application/json" } : {}) }, body: o.body !== undefined ? JSON.stringify(o.body) : undefined });
    const d = await res.json();
    if (!res.ok || !d.ok) throw new ApiError(d.error || "Fehler " + res.status, res.status, d);
    return d;
  };
  // Hochladen roh (wie ui.js upload) – auch für die Testdaten
  const put = async (path, bytes, type = "application/pdf") => {
    const res = await send(path, { method: "POST", headers: { Authorization: "Bearer " + TOKEN, "Content-Type": type, "Content-Length": String(bytes.length) }, body: bytes });
    const d = await res.json();
    if (!res.ok || !d.ok) throw new ApiError(d.error || "Fehler " + res.status, res.status, d);
    return d;
  };
  globalThis.__tapi = api;
  globalThis.XMLHttpRequest = class {
    constructor() { this.upload = {}; this.headers = {}; }
    open(m, u) { this.method = m; this.url = u; }
    setRequestHeader(k, v) { this.headers[k] = v; }
    send(body) {
      (async () => {
        const bytes = new Uint8Array(await body.arrayBuffer());
        calls.push({ method: this.method, path: this.url, upload: true });
        const res = await send(this.url, { method: this.method, headers: { ...this.headers, "Content-Length": String(bytes.length) }, body: bytes });
        this.status = res.status; this.responseText = await res.text(); this.onload();
      })().catch((e) => { this.onerror(e); });
    }
  };
  const realFetch = globalThis.__realFetch || (globalThis.__realFetch = globalThis.fetch);
  globalThis.fetch = (u, init = {}) => (typeof u === "string" && u.startsWith("/api/") ? send(u, { method: init.method || "GET" }) : realFetch(u, init));
  return { c, env, api, put, calls };
}
const row = (c, sql, ...a) => c.db.raw.prepare(sql).get(...a);
// eine Sitzung ohne Einheit (die Oberfläche legt Sitzungen nur aus Einheiten an) – wie in gssession.test.mjs direkt in der Datenbank
const lesson = async (s, body) => (await s.api("GET", "/api/teacher/lessons/" + (await createLesson(s.c.db, body, Date.now())).id)).lesson;
const rows = (c, sql, ...a) => c.db.raw.prepare(sql).all(...a);

/* ---------- Testdaten (frei erfunden): Kurs 1 mit einer Einheit aus zwei Sitzungen und einer Sitzung ohne Einheit ---------- */
const TT = [{ day: 2, minutes: 45, time: "08:00" }];
const PLAN = { lernaufgabe: "Wir legen ein Bodenbild zur Josefsgeschichte.", ausgangslage: "Die Kinder kennen Abraham.", schritte: [{ titel: "Josef und seine Brüder", beschreibung: "erzählen" }, { titel: "Josef in Ägypten", beschreibung: "nachspielen" }] };
const ROWS = [{ stundenfrage: "Warum sind die Brüder neidisch?", ablauf: ["Bodenbild", "Erzählung"], schritt: 0 }, { stundenfrage: "Wie geht es Josef in Ägypten?", ablauf: ["Wiederholung", "Rollenspiel"], schritt: 1 }];
async function gsUnit(s, { course, start, end, title = "Josef", withRows = true }) {
  const unit = (await s.api("POST", "/api/teacher/units", { body: { subject: "gs", klass: course.id, title, params: { start, end, weekdays: TT } } })).unit;
  if (!withRows) return unit;
  await s.api("PATCH", "/api/teacher/units/" + unit.id, { body: { plan: PLAN, rows: ROWS.map((r) => ({ ...r, date: null, time: null, minutes: null })), assignDates: true } });
  return (await s.api("POST", "/api/teacher/units/" + unit.id + "/sessions")).unit;
}
async function fixture() {
  const s = await server();
  const course = (await s.api("POST", "/api/teacher/gs/courses", { body: { grade: 2, classes: ["a", "b"], religion: true, weekdays: TT, classSize: 22 } })).course;
  const u = await gsUnit(s, { course, start: "2027-01-11", end: "2027-01-20" });
  const [L1, L2] = u.rows.map((r) => u.lessons.find((l) => l.row === r.uid));
  assert.ok(L1 && L2 && L1.date && L2.date, "zwei Sitzungen mit Termin");
  // eine Sitzung ohne Einheit im selben Kurs: auf ihr PDF verweist Sitzung 2 – in einem anderen Kurs gibt es sie nicht
  const LX = await lesson(s, { subject: "gs", klass: course.id, title: "Wiederholung", date: "2027-01-05", startTime: "08:00", durationMin: 45 });
  const X = (await s.put("/api/teacher/lessons/" + LX.id + "/files?area=student&name=" + encodeURIComponent("Altes Blatt.pdf"), pdf("altes-blatt"))).file;
  // Sitzung 1: alle Arten von Material
  const ab = (await s.put("/api/teacher/lessons/" + L1.id + "/files?area=student&name=AB.pdf", pdf("ab"))).file;
  await s.api("PATCH", "/api/teacher/files/" + ab.id, { body: { copies: 22, duplex: true, color: false } });   // „Auch ausdrucken“
  const vorlese = (await s.put("/api/teacher/lessons/" + L1.id + "/files?area=teacher&name=" + encodeURIComponent("Erzähltext.pdf"), pdf("vorlese"))).file;
  const druck = (await s.put("/api/teacher/lessons/" + L1.id + "/print?name=Malvorlage.pdf&copies=3&duplex=0&color=1", pdf("malvorlage"))).file;
  await s.api("POST", "/api/teacher/lessons/" + L1.id + "/texts", { body: { area: "student", title: "Lied", text: "Josef, Josef, wo bist du?" } });
  await s.api("POST", "/api/teacher/lessons/" + L1.id + "/links", { body: { area: "teacher", title: "Hintergrund", url: "https://example.org/josef" } });
  // Bildkarten hochgeladen (für Eltern freigegeben, nicht auf der Druckliste) – die Kartenbilder sind erstellt (status ready)
  const karten = (await s.put("/api/teacher/lessons/" + L1.id + "/cards?name=" + encodeURIComponent("Josef - Bildkarten.pdf") + "&share=1", pdf("karten"))).file;
  await s.api("PUT", "/api/teacher/files/" + karten.id + "/cards", { body: { rev: 0, texts: ["Josef träumt.", "", "Die Brüder sind neidisch."] } });
  await s.api("PATCH", "/api/teacher/files/" + karten.id, { body: { copies: null } });
  s.c.db.raw.prepare("UPDATE files SET status='ready', card_pages=3, card_img_at=created_at WHERE id=?").run(karten.id);
  // Bildkarten von Claude gestaltet und gedruckt (2x auf der Druckliste) und eine Konzentrationsaufgabe, deren PDF noch nicht gedruckt ist
  const now = Date.now(), designed = "d1".repeat(8), conc = "c0".repeat(8);
  s.c.db.raw.prepare("INSERT INTO files(id, lesson_id, area, kind, name, mime, size, status, source, html, html_at, pdf_at, text, cards, print_copies, print_duplex, print_color, card_pages, card_img_at, created_at, updated_at) " +
    "VALUES(?, ?, 'teacher', 'file', 'Bildkarten – Brunnen.pdf', 'application/pdf', 20, 'ready', 'claude', ?, ?, ?, 'Brunnen', ?, 2, 0, 1, 2, ?, ?, ?)")
    .run(designed, L1.id, HTML("Brunnen"), now, now + 1, JSON.stringify({ v: 1, texts: ["Josef im Brunnen.", "Die Händler kommen."], share: false, rev: 3 }), now + 1, now, now);
  await s.env.FILES.put(fileKey(L1.id, designed), pdf("brunnen"));
  // … und von Claude gestaltete Bildkarten, deren PDF noch nicht gedruckt ist (nicht auf der Druckliste)
  const agypten = "e9".repeat(8);
  s.c.db.raw.prepare("INSERT INTO files(id, lesson_id, area, kind, name, mime, size, status, source, html, html_at, text, cards, created_at, updated_at) " +
    "VALUES(?, ?, 'teacher', 'file', 'Bildkarten – Ägypten.pdf', 'application/pdf', 0, 'pending', 'claude', ?, ?, 'Ägypten', ?, ?, ?)")
    .run(agypten, L1.id, HTML("Ägypten"), now, JSON.stringify({ v: 1, texts: ["Josef beim Pharao."], share: true, rev: 1 }), now, now);
  s.c.db.raw.prepare("INSERT INTO files(id, lesson_id, area, kind, name, mime, size, status, source, html, html_at, text, print_copies, print_duplex, print_color, created_at, updated_at) " +
    "VALUES(?, ?, 'print', 'file', 'Konzentrationsaufgabe – Josef.pdf', 'application/pdf', 0, 'pending', 'claude', ?, ?, 'Ausmalen', 22, 1, 0, ?, ?)").run(conc, L1.id, HTML("Ausmalen"), now, now, now);
  const portal1 = "**1) Ankommen im Sitzkreis (5 Min.)**\n- Arbeitsblatt [[pdf:" + ab.id + "]] austeilen\n- Erzählen mit [[pdf:" + karten.id + "|Bildkarten]] und [[pdf:" + designed + "]] (später [[pdf:" + agypten + "]])\n- __Lehrkraft liest [[pdf:" + vorlese.id + "]] vor.__";
  await s.api("PUT", "/api/teacher/lessons/" + L1.id + "/portal", { body: { text: portal1, force: true } });
  await s.api("PATCH", "/api/teacher/lessons/" + L1.id, { body: { ideas: "Bodenbild mit Tüchern", homework: "Male Josefs Mantel bis zum " + S.fmtDay(L2.date).slice(4, 14) + ".",
    parentSummary: "Wir haben gehört, wie Josef von seinen Brüdern verkauft wurde.", parentNote: "Bitte bringen Sie bis " + S.fmtDay(L2.date).slice(4, 14) + " ein Tuch mit.",
    teacherSummary: "Die Kinder erleben den Neid der Brüder.", teacherPlan: [{ n: 1, steps: ["Kinder im Sitzkreis begrüßen"] }], bring: [{ item: "Tücher", note: "für das Bodenbild" }] } });
  // Sitzung 2: eigenes PDF, Verweise auf die Bildkarten aus Sitzung 1 (wiederverwendet, 2x statt 1x) und auf das PDF der Sitzung ohne Einheit, Zwischenstopp
  const brunnen = (await s.put("/api/teacher/lessons/" + L2.id + "/files?area=student&name=Brunnen.pdf", pdf("brunnen-ab"))).file;
  const portal2 = "**1) Wiederholung**\n- Bildkarten [[pdf:" + karten.id + "]] zeigen\n- [[pdf:" + X.id + "]] noch einmal ansehen\n" + S.STOP_LINE + "\n**2) Rollenspiel**\n- [[pdf:" + brunnen.id + "]]";
  await s.api("PUT", "/api/teacher/lessons/" + L2.id + "/portal", { body: { text: portal2, force: true } });
  await s.api("PUT", "/api/teacher/lessons/" + L2.id + "/card-prints", { body: { fileId: karten.id, copies: 2 } });
  await s.api("PATCH", "/api/teacher/lessons/" + L2.id, { body: { parentSummary: "Josef kommt nach Ägypten." } });
  return { ...s, course, unit: u, L1, L2, LX, X, ids: { ab: ab.id, vorlese: vorlese.id, druck: druck.id, karten: karten.id, designed, agypten, conc, brunnen: brunnen.id } };
}

test("Rundweg: Einheit der Grundschule → Datei → in eine neue Grundschul-Einheit laden → Sitzungen mit allen Inhalten (PDF-Verweise umgeschrieben)", async () => {
  const s = await fixture();
  // 1) Einheit als Datei (wie units.js exportUnit)
  const full = (await s.api("GET", "/api/teacher/units/" + s.unit.id)).unit;
  const z = await B.buildUnitZip(full);
  assert.equal(z.sessions, 2);
  assert.ok(z.name.startsWith("Unterrichtseinheit - Grundschule - Religion 2ab - Josef"), z.name);
  const entries = await readZip(new Uint8Array(await z.blob.arrayBuffer()));
  const unitJson = JSON.parse(td.decode(entries.find((e) => e.name.endsWith(".json")).data));
  assert.equal(unitJson.source.course, "Religion 2ab", "die Einheitsdatei nennt den Kurs");
  // sitzung.json der ersten Sitzung: bisherige Kennungen, Namen der Verweise, Druckangaben
  const first = await IO.readSessionZip(entries.find((e) => /^01 - /.test(e.name) && e.name.endsWith(".zip")).data);
  const raw1 = JSON.parse(td.decode((await readZip(entries.find((e) => /^01 - /.test(e.name) && e.name.endsWith(".zip")).data)).find((e) => e.name === "sitzung.json").data));
  assert.ok(raw1.files.filter((f) => f.kind === "file").every((f) => /^[a-f0-9]{16}$/.test(f.ref)), "jede Datei mit ihrer bisherigen Kennung");
  assert.equal(raw1.gs.refNames[s.ids.vorlese], "Erzähltext.pdf");
  assert.equal(first.data.lesson.parentSummary, "Wir haben gehört, wie Josef von seinen Brüdern verkauft wurde.");
  const second = await IO.readSessionZip(entries.find((e) => /^02 - /.test(e.name) && e.name.endsWith(".zip")).data);
  assert.deepEqual(second.data.gs.cardPrints, { [s.ids.karten]: { copies: 2, duplex: false, color: true } });
  assert.equal(second.data.gs.refNames[s.X.id], "Altes Blatt.pdf", "auch der Name eines PDFs einer anderen Sitzung");

  // 2) neue Einheit in einem anderen Grundschulkurs (ohne Sitzungen) – wie units.js importUnit
  const course2 = (await s.api("POST", "/api/teacher/gs/courses", { body: { grade: 2, classes: ["c"], religion: true, weekdays: TT, classSize: 18 } })).course;
  let u2 = await gsUnit(s, { course: course2, start: "2027-03-01", end: "2027-03-12", title: "Neu", withRows: false });
  const r = await B.readUnitFile(z.blob, { subject: "gs" });
  assert.deepEqual([r.unit.rows.length, r.sessions.filter(Boolean).length, r.missing, r.unit.source.subject, r.unit.source.course], [2, 2, 0, "gs", "Religion 2ab"]);
  u2 = (await s.api("PATCH", "/api/teacher/units/" + u2.id, { body: { title: r.unit.title, plan: r.unit.plan, rows: r.unit.rows, assignDates: true, baseVersion: u2.version } })).unit;
  assert.equal(u2.title, "Josef");
  assert.deepEqual(u2.plan.lernaufgabe, PLAN.lernaufgabe);
  const rec = { unitId: u2.id, rows: {} };
  r.sessions.forEach((b, i) => { if (b) rec.rows[u2.rows[i].uid] = new Blob([b], { type: "application/zip" }); });
  u2 = (await s.api("POST", "/api/teacher/units/" + u2.id + "/sessions")).unit;
  const [N1, N2] = u2.rows.map((x) => u2.lessons.find((l) => l.row === x.uid));
  const steps = [];
  const report = await B.applyPending(u2.id, u2.lessons.map((l) => ({ id: l.id, row: l.row, date: l.date, title: l.title })), rec, { onStep: (m) => steps.push(m) });
  assert.deepEqual([report.done, report.failed], [2, []], JSON.stringify(report));
  assert.equal(report.gs, true); assert.equal(report.stops, 1, "der Zwischenstopp der zweiten Stunde kam nicht mit");
  assert.ok(report.missing.some((m) => m.includes("Verweis auf „Altes Blatt“ im Verlaufsplan")), report.missing.join(" | "));
  assert.deepEqual(report.missing.filter((m) => !m.includes("„Altes Blatt“")), [], "sonst fehlt nichts");

  // 3) Sitzung 1: Texte, Eltern, Hausaufgabe (Datum angepasst), Zusammenfassung, Kurzplan, Gegenstände
  const d1 = await s.api("GET", "/api/teacher/lessons/" + N1.id), l1 = d1.lesson;
  assert.equal(l1.title, "Warum sind die Brüder neidisch?");
  assert.equal(l1.parentSummary, "Wir haben gehört, wie Josef von seinen Brüdern verkauft wurde.");
  assert.equal(l1.parentNote, "Bitte bringen Sie bis " + S.fmtDay(N2.date).slice(4, 14) + " ein Tuch mit.", "Datum der nächsten Sitzung angepasst");
  assert.equal(l1.homework, "Male Josefs Mantel bis zum " + S.fmtDay(N2.date).slice(4, 14) + ".");
  assert.equal(l1.ideas, "Bodenbild mit Tüchern");
  assert.equal(l1.teacherSummary, "Die Kinder erleben den Neid der Brüder.");
  assert.deepEqual(l1.teacherPlan.phases, [{ n: 1, steps: ["Kinder im Sitzkreis begrüßen"] }]);
  assert.deepEqual(l1.bring.map((x) => [x.item, x.note]), [["Tücher", "für das Bodenbild"]]);
  assert.deepEqual([l1.date, l1.klass], [N1.date, course2.id], "Termin und Kurs bleiben die der neuen Sitzung");
  // Dateien je Bereich – mit Druckangaben, Bildkarten mit Erzähltexten und Freigabe
  const byName = (d, n) => d.files.find((f) => f.name === n);
  const ab = byName(d1, "AB.pdf"), vorlese = byName(d1, "Erzähltext.pdf"), druck = byName(d1, "Malvorlage.pdf"), karten = byName(d1, "Josef - Bildkarten.pdf"), brunnenK = byName(d1, "Bildkarten – Brunnen.pdf"), conc = byName(d1, "Konzentrationsaufgabe – Josef.pdf");
  assert.ok(ab && vorlese && druck && karten && brunnenK && conc, d1.files.map((f) => f.name).join(", "));
  assert.deepEqual([ab.area, ab.print], ["student", { copies: 22, duplex: true, color: false }], "„Auch ausdrucken“ bleibt");
  assert.deepEqual([vorlese.area, vorlese.print], ["teacher", undefined]);
  assert.deepEqual([druck.area, druck.print], ["print", { copies: 3, duplex: false, color: true }]);
  assert.deepEqual([byName(d1, "Lied").kind, byName(d1, "Lied").text, byName(d1, "Hintergrund").url], ["text", "Josef, Josef, wo bist du?", "https://example.org/josef"]);
  assert.deepEqual([karten.area, karten.cards.texts, karten.cards.share, karten.print, karten.source], ["teacher", ["Josef träumt.", "", "Die Brüder sind neidisch."], true, undefined, "uebernommen"], "nicht auf der Druckliste – wie in der Datei");
  assert.deepEqual([brunnenK.cards.texts, brunnenK.cards.share, brunnenK.print, brunnenK.status, !!brunnenK.design, brunnenK.design.outdated],
    [["Josef im Brunnen.", "Die Händler kommen."], false, { copies: 2, duplex: false, color: true }, "ready", true, false], "gestaltet: Gestaltung angehängt, die PDF gilt als ihr Druck");
  assert.deepEqual([conc.area, conc.status, conc.print.copies, !!conc.design], ["print", "pending", 22, true], "noch nicht gedruckt: nur die Gestaltung – Unterricks druckt sie");
  const agypten = byName(d1, "Bildkarten – Ägypten.pdf");
  assert.deepEqual([agypten.area, agypten.status, agypten.cards.texts, agypten.cards.share, agypten.print, agypten.design.outdated, agypten.source],
    ["teacher", "pending", ["Josef beim Pharao."], true, undefined, true, "uebernommen"], "gestaltete Bildkarten ohne PDF: als Gestaltung angelegt – Unterricks druckt sie");
  assert.ok(row(s.c, "SELECT html FROM files WHERE id=?", brunnenK.id).html.includes(HTML("Brunnen")), "die Gestaltung hängt an den Bildkarten");
  // dieselben Bytes in R2
  const bytes = async (lessonId, fid) => td.decode(s.env.FILES.m.get(fileKey(lessonId, fid)));
  assert.equal(await bytes(N1.id, ab.id), td.decode(pdf("ab")));
  assert.equal(await bytes(N1.id, karten.id), td.decode(pdf("karten")));
  assert.equal(await bytes(N1.id, brunnenK.id), td.decode(pdf("brunnen")));
  // Verlaufsplan: Verweise zeigen auf die neuen Dateien
  assert.equal(l1.portal, "**1) Ankommen im Sitzkreis (5 Min.)**\n- Arbeitsblatt [[pdf:" + ab.id + "]] austeilen\n- Erzählen mit [[pdf:" + karten.id + "]] und [[pdf:" + brunnenK.id + "]] (später [[pdf:" + agypten.id + "]])\n- __Lehrkraft liest [[pdf:" + vorlese.id + "]] vor.__");
  // die umgeschriebenen Verweise sind keine neue Planung: Zusammenfassung und Kurzplan aus der Datei passen weiter, plan_saved_at bleibt leer (Nachtrag 26)
  assert.equal(S.summaryOutdated(l1.teacherSummary, l1.teacherSummaryPlan, l1.portal), false, "Zusammenfassung nicht „danach geändert“");
  assert.equal(TP.teacherPlanFits(l1.teacherPlan, l1.portal).fits, true, "Kurzplan passt");
  assert.deepEqual([N1.id, N2.id].map((x) => row(s.c, "SELECT plan_saved_at FROM lessons WHERE id=?", x).plan_saved_at), [null, null], "keine Planung dieser Sitzungen");
  assert.ok(!s.calls.some((x) => x.method === "PUT" && [N1.id, N2.id].some((id) => x.path === "/api/teacher/lessons/" + id + "/portal")), "kein PUT …/portal beim Laden");
  assert.ok(s.calls.some((x) => x.method === "PUT" && x.path === "/api/teacher/lessons/" + N1.id + "/portal-refs"), "die Verweise über …/portal-refs");
  // die Bildkarten bekommen ihre Bilder danach (die Startseiten erstellen sie)
  const pend = (await s.api("GET", "/api/teacher/cards/pending")).files.map((f) => f.id);
  assert.ok(pend.includes(karten.id) && pend.includes(brunnenK.id), "Kartenbilder werden neu erstellt");

  // 4) Sitzung 2: Verweis auf die Bildkarten der Sitzung 1 → neue Kennung, ihre Druckangaben (2x); Verweis ins Leere → Name; ohne Zwischenstopp
  const d2 = await s.api("GET", "/api/teacher/lessons/" + N2.id), l2 = d2.lesson, br = byName(d2, "Brunnen.pdf");
  assert.equal(l2.portal, "**1) Wiederholung**\n- Bildkarten [[pdf:" + karten.id + "]] zeigen\n- ~~Altes Blatt~~ noch einmal ansehen\n**2) Rollenspiel**\n- [[pdf:" + br.id + "]]");
  assert.ok(!S.hasStop(l2.portal));
  assert.deepEqual(d2.cardPrints, { [karten.id]: { copies: 2, duplex: false, color: true } }, "Druckangaben wiederverwendeter Bildkarten");
  assert.equal(l2.parentSummary, "Josef kommt nach Ägypten.");
  // die alte Einheit bleibt unverändert
  assert.equal((await s.api("GET", "/api/teacher/lessons/" + s.L2.id)).lesson.portal.includes(S.STOP_LINE), true);
  assert.ok(steps.some((m) => m.includes("Passe die PDF-Verweise im Verlaufsplan an")));
});

test("Sitzung aus Datei laden (Grundschule): eine Sitzungsdatei in eine Sitzung eines anderen Kurses – Verweise auf PDFs anderer Sitzungen werden zum Namen", async () => {
  const s = await fixture();
  // mit Zusammenfassung und Kurzplan (beide passen zum Verlaufsplan) – nach dem Laden passen sie weiter
  await s.api("PATCH", "/api/teacher/lessons/" + s.L2.id, { body: { teacherSummary: "Die Kinder spielen Josef in Ägypten nach.", teacherPlan: [{ n: 1, steps: ["Bildkarten zeigen"] }, { n: 2, steps: ["Rollenspiel"] }] } });
  const detail = await s.api("GET", "/api/teacher/lessons/" + s.L2.id + "?full=1");
  const z = await IO.buildSessionZip(detail, { fb: null });
  const course2 = (await s.api("POST", "/api/teacher/gs/courses", { body: { grade: 3, classes: ["a"], religion: false, subjectName: "Sachunterricht", weekdays: TT, classSize: 20 } })).course;
  const target = await lesson(s, { subject: "gs", klass: course2.id, title: "Leer", date: "2027-02-02", startTime: "09:00", durationMin: 45 });
  const { data, byPath } = await IO.readSessionZip(z.bytes);
  const plan = IO.planSessionImport(data, target);
  assert.deepEqual([plan.gs, plan.stopDropped, plan.cards], [true, true, 0]);
  const r = await IO.applySessionImport(target.id, plan, data, byPath, { target });
  assert.deepEqual([r.pending, r.missing.length], [false, 2], r.missing.join(" | "));
  const d = await s.api("GET", "/api/teacher/lessons/" + target.id), br = d.files.find((f) => f.name === "Brunnen.pdf");
  // die Bildkarten gehören zu Sitzung 1 (nicht in dieser Datei) und das alte Blatt zu einer Sitzung des anderen Kurses: hier nur ihre Namen
  assert.equal(d.lesson.portal, "**1) Wiederholung**\n- Bildkarten ~~Josef - Bildkarten~~ zeigen\n- ~~Altes Blatt~~ noch einmal ansehen\n**2) Rollenspiel**\n- [[pdf:" + br.id + "]]");
  assert.deepEqual(d.cardPrints, {}, "Druckangaben für Bildkarten, die es hier nicht gibt, entfallen");
  assert.deepEqual([d.lesson.title, d.lesson.date, d.lesson.parentSummary], ["Wie geht es Josef in Ägypten?", "2027-02-02", "Josef kommt nach Ägypten."]);
  // die umgeschriebenen Verweise (…/portal-refs) sind keine Planung: Zusammenfassung und Kurzplan passen, plan_saved_at bleibt leer (Nachtrag 26)
  assert.equal(d.lesson.teacherSummary, "Die Kinder spielen Josef in Ägypten nach.");
  assert.equal(S.summaryOutdated(d.lesson.teacherSummary, d.lesson.teacherSummaryPlan, d.lesson.portal), false, "Zusammenfassung nicht „danach geändert“");
  assert.equal(TP.teacherPlanFits(d.lesson.teacherPlan, d.lesson.portal).fits, true, "Kurzplan passt");
  assert.equal(row(s.c, "SELECT plan_saved_at FROM lessons WHERE id=?", target.id).plan_saved_at, null, "keine Planung dieser Sitzung");
  // im selben Kurs (andere Sitzung): der Verweis auf die Bildkarten der Sitzung 1 bleibt – es gibt sie dort
  const same = await lesson(s, { subject: "gs", klass: s.course.id, title: "Leer", date: "2027-02-09", startTime: "08:00", durationMin: 45 });
  const p2 = IO.planSessionImport(data, same);
  await IO.applySessionImport(same.id, p2, data, byPath, { target: same });
  const d3 = await s.api("GET", "/api/teacher/lessons/" + same.id);
  assert.ok(d3.lesson.portal.includes("[[pdf:" + s.ids.karten + "]]") && d3.lesson.portal.includes("[[pdf:" + s.X.id + "]]"), d3.lesson.portal);
  assert.deepEqual(d3.cardPrints, { [s.ids.karten]: { copies: 2, duplex: false, color: true } });
});

test("Schulform-Mischung: Grundschul-Datei nicht ans Gymnasium, Gymnasial-Datei nicht in die Grundschule – Browser und Worker mit klarer Meldung", async () => {
  const s = await fixture();
  const gsMsg = "Diese Sitzung stammt aus der Grundschule – sie lässt sich nur in eine Sitzung der Grundschule laden, nicht in eine Sitzung des Gymnasiums.";
  const gymMsg = "Diese Sitzung stammt aus dem Gymnasium – sie lässt sich nur in eine Sitzung des Gymnasiums laden, nicht in eine Sitzung der Grundschule.";
  const gsData = (await IO.readSessionZip((await IO.buildSessionZip(await s.api("GET", "/api/teacher/lessons/" + s.L1.id + "?full=1"), { fb: null })).bytes)).data;
  const gym = await lesson(s, { subject: "powi", klass: "8B", title: "Wahlen", date: "2027-02-02" });
  assert.throws(() => IO.planSessionImport(gsData, gym), (e) => e.message === gsMsg && e.code === "school_mismatch");
  const gymData = (await IO.readSessionZip((await IO.buildSessionZip({ lesson: gym, files: [], drafts: [], sheets: [], messages: [] }, { fb: null })).bytes)).data;
  const gsTarget = (await s.api("GET", "/api/teacher/lessons/" + s.L1.id)).lesson;   // wie die Seiten: die ganze Sitzung (mit Fach)
  assert.throws(() => IO.planSessionImport(gymData, gsTarget), (e) => e.message === gymMsg);
  // Worker: from passt nicht – nichts gespeichert; in die Grundschule nie ohne from
  const n = (id) => row(s.c, "SELECT COUNT(*) AS n FROM files WHERE lesson_id=?", id).n;
  const before = [n(gym.id), n(s.L2.id), row(s.c, "SELECT title FROM lessons WHERE id=?", s.L2.id).title];
  await assert.rejects(s.api("POST", "/api/teacher/lessons/" + gym.id + "/import", { body: { from: "gs", lesson: { title: "X" }, texts: [{ area: "student", title: "T", text: "x" }] } }), (e) => e.status === 400 && e.message === gsMsg);
  await assert.rejects(s.api("POST", "/api/teacher/lessons/" + s.L2.id + "/import", { body: { from: "gym", lesson: { title: "X" } } }), (e) => e.status === 400 && e.message === gymMsg);
  await assert.rejects(s.api("POST", "/api/teacher/lessons/" + s.L2.id + "/import", { body: { lesson: { title: "X" } } }), (e) => e.status === 400 && /nur mit einer Sitzungsdatei der Grundschule/.test(e.message));
  assert.deepEqual([n(gym.id), n(s.L2.id), row(s.c, "SELECT title FROM lessons WHERE id=?", s.L2.id).title], before, "nichts geschrieben");
  // Einheit: eine Grundschul-Datei nicht in eine Einheit des Gymnasiums – und umgekehrt (auch nur die Einheitsdatei .json)
  const z = await B.buildUnitZip((await s.api("GET", "/api/teacher/units/" + s.unit.id)).unit);
  await assert.rejects(B.readUnitFile(z.blob, { subject: "powi" }), (e) => e.message === UF.schoolMismatchText(true, "Einheit") && e.message.includes("im passenden Kurs der Grundschule"));
  const gymUnit = UF.unitFileData({ subject: "powi", klass: "8B", title: "Wahlen", plan: {}, rows: [{ uid: "aaaaaaaa", stundenfrage: "Wer wählt?", ablauf: [] }] });
  const jf = new Blob([JSON.stringify(gymUnit)], { type: "application/json" });
  await assert.rejects(B.readUnitFile(jf, { subject: "gs" }), (e) => e.message === "Diese Einheit stammt aus dem Gymnasium – sie lässt sich nur in eine Einheit des Gymnasiums laden, nicht in eine Einheit der Grundschule. Legen Sie dafür auf der Seite der Klasse eine neue Einheit an.");
  assert.equal((await B.readUnitFile(jf, { subject: "ethik" })).unit.rows.length, 1, "Gymnasium in Gymnasium: wie bisher (ein anderes Fach nennt nur der Dialog)");
  // ein Ausfall-Eintrag in der Datei füllt keine Sitzung; ein Ausfall-Eintrag als Ziel lehnt der Worker ab
  assert.throws(() => IO.planSessionImport({ ...gsData, source: { ...gsData.source, cancelled: true } }, s.L2), /ausgefallenen Termin/);
  s.c.db.raw.prepare("UPDATE lessons SET cancelled=1 WHERE id=?").run(s.LX.id);
  await assert.rejects(s.api("POST", "/api/teacher/lessons/" + s.LX.id + "/import", { body: { from: "gs", lesson: {} } }), (e) => e.status === 400 && /Ausfall-Eintrag/.test(e.message));
});

test("Gymnasium unverändert: Sitzungsdatei ohne Kennungen und ohne „gs“, Laden wie bisher (from gym), keine Grundschul-Felder", async () => {
  const s = await server();
  const a = await lesson(s, { subject: "powi", klass: "8B", title: "Wahlen", date: "2027-02-02" });
  const f = (await s.put("/api/teacher/lessons/" + a.id + "/files?area=student&name=M1.pdf", pdf("m1"))).file;
  await s.api("PUT", "/api/teacher/lessons/" + a.id + "/portal", { body: { text: "**1) Einstieg**\n- " + S.STOP_LINE + " bleibt am Gymnasium, wie es war", force: true } });
  await s.api("PATCH", "/api/teacher/lessons/" + a.id, { body: { teacherSummary: "Die Klasse wiederholt die Wahlgrundsätze.", teacherPlan: [{ n: 1, steps: ["Einstieg mit der Karikatur"] }] } });
  const z = await IO.buildSessionZip(await s.api("GET", "/api/teacher/lessons/" + a.id + "?full=1"), { fb: null });
  const raw = JSON.parse(td.decode((await readZip(z.bytes)).find((e) => e.name === "sitzung.json").data));
  assert.ok(!("gs" in raw) && raw.files.every((x) => !("ref" in x)) && !("parentSummary" in raw.lesson), "die Datei bleibt, wie sie war");
  const { data, byPath } = await IO.readSessionZip(z.bytes);
  assert.ok(!("gs" in data) && !("parentSummary" in data.lesson) && data.files.every((x) => !("ref" in x) && !("gsPrint" in x)));
  const b = await lesson(s, { subject: "powi", klass: "8C", title: "Leer", date: "2027-02-09" });
  const plan = IO.planSessionImport(data, b);
  assert.ok(!("gs" in plan) && !("stopDropped" in plan));
  const r = await IO.applySessionImport(b.id, plan, data, byPath, { target: b });
  assert.deepEqual(Object.keys(r), ["missing"]);
  const imp = s.calls.filter((x) => x.path === "/api/teacher/lessons/" + b.id + "/import");
  assert.equal(imp.length, 1); assert.equal(imp[0].body.from, "gym");
  assert.ok(!s.calls.some((x) => x.path.startsWith("/api/teacher/lessons/" + b.id + "/portal") || x.path.includes("/card-prints")), "kein Umschreiben von Verweisen am Gymnasium");
  const d = await s.api("GET", "/api/teacher/lessons/" + b.id);
  assert.deepEqual([d.lesson.portal, d.files.map((x) => x.name)], ["**1) Einstieg**\n- " + S.STOP_LINE + " bleibt am Gymnasium, wie es war", ["M1.pdf"]]);
  assert.ok(d.files[0].id !== f.id);
  // auch am Gymnasium (Befund zu Nachtrag 55 geprüft): nach dem Laden passen Zusammenfassung und Kurzplan aus der Datei, und das Laden zählt nicht als Planung
  assert.equal(d.lesson.teacherSummary, "Die Klasse wiederholt die Wahlgrundsätze.");
  assert.equal(S.summaryOutdated(d.lesson.teacherSummary, d.lesson.teacherSummaryPlan, d.lesson.portal), false, "Zusammenfassung nicht „danach geändert“");
  assert.equal(TP.teacherPlanFits(d.lesson.teacherPlan, d.lesson.portal).fits, true, "Kurzplan passt");
  assert.equal(row(s.c, "SELECT plan_saved_at FROM lessons WHERE id=?", b.id).plan_saved_at, null, "keine Planung dieser Sitzung (Nachtrag 26)");
});

test("rewriteRefs: neue Kennung, vorhandene bleibt, offen bleibt (keepOpen) oder wird zum Namen (kursiv, ohne „.pdf“)", () => {
  const A = "a1".repeat(8), Bk = "b2".repeat(8), C = "c3".repeat(8), N = "d4".repeat(8);
  const text = "- [[pdf:" + A + "|Blatt]] und [[pdf:" + Bk + "]]\n- [[pdf:" + C + "]] [[pdf:" + C + "]]";
  const ids = new Map([[A, N]]), known = new Set([Bk]);
  const r = IO.rewriteRefs(text, ids, known, { [C]: "Mein ~~Blatt~~ [x].pdf" });
  assert.deepEqual(r, { text: "- [[pdf:" + N + "]] und [[pdf:" + Bk + "]]\n- ~~Mein ~Blatt~ x~~ ~~Mein ~Blatt~ x~~", dropped: ["„Mein ~Blatt~ x“"], open: [],
    ids: { [A]: N }, drop: { [C]: "Mein ~~Blatt~~ [x].pdf" } });
  // was der Server mit ids/drop macht (PUT …/portal-refs), ergibt denselben Text
  assert.equal(S.replacePlanRefs(text, r.ids, r.drop), r.text);
  assert.deepEqual(IO.rewriteRefs(text, ids, known, {}, { keepOpen: true }).open, [C]);
  assert.deepEqual(IO.rewriteRefs(text, ids, known, {}, { keepOpen: true }).drop, {});
  assert.equal(IO.rewriteRefs("[[pdf:" + C + "]]", new Map(), new Set()).text, "(PDF fehlt)");
});

test("PUT …/portal-refs: nur Verweise ersetzt, keine Planung (plan_saved_at bleibt), Fingerabdruck von Zusammenfassung und Kurzplan folgt nur, wo er passte", async () => {
  const s = await server();
  const course = (await s.api("POST", "/api/teacher/gs/courses", { body: { grade: 2, classes: ["a"], religion: true, weekdays: TT, classSize: 22 } })).course;
  const L = await lesson(s, { subject: "gs", klass: course.id, title: "Josef", date: "2027-02-02", startTime: "08:00", durationMin: 45 });
  const A = "a1".repeat(8), C = "c3".repeat(8), K = "e5".repeat(8), N = "d4".repeat(8);
  const portal = "**1) Erzählung**\n- [[pdf:" + A + "|Blatt]] austeilen\n- [[pdf:" + C + "]] zeigen\n- [[pdf:" + K + "]] bleibt";
  await s.api("PUT", "/api/teacher/lessons/" + L.id + "/portal", { body: { text: portal, force: true } });
  await s.api("PATCH", "/api/teacher/lessons/" + L.id, { body: { teacherSummary: "Die Kinder hören von Josef.", teacherPlan: [{ n: 1, steps: ["Erzählen"] }] } });
  s.c.db.raw.prepare("UPDATE lessons SET plan_saved_at=NULL WHERE id=?").run(L.id);
  const v = (await s.api("GET", "/api/teacher/lessons/" + L.id)).lesson.portalVersion;
  // fremde Angaben: ungültige Kennungen entfallen; C wird zum Namen, K bleibt (nicht genannt)
  const r = await s.api("PUT", "/api/teacher/lessons/" + L.id + "/portal-refs", { body: { ids: { [A]: N, [K]: "kein-id", x: N }, drop: { [C]: "Altes Blatt.pdf", [A]: "nicht" } } });
  const want = "**1) Erzählung**\n- [[pdf:" + N + "]] austeilen\n- ~~Altes Blatt~~ zeigen\n- [[pdf:" + K + "]] bleibt";
  assert.deepEqual([r.portal.text, r.portal.version], [want, v + 1]);
  let l = (await s.api("GET", "/api/teacher/lessons/" + L.id)).lesson;
  assert.equal(l.portal, want);
  assert.deepEqual([l.teacherSummaryPlan, l.teacherPlan.plan], [S.planFingerprint(want), S.planFingerprint(want)], "Fingerabdruck folgt dem neuen Text");
  assert.equal(S.summaryOutdated(l.teacherSummary, l.teacherSummaryPlan, l.portal), false);
  assert.equal(TP.teacherPlanFits(l.teacherPlan, l.portal).fits, true);
  assert.equal(row(s.c, "SELECT plan_saved_at FROM lessons WHERE id=?", L.id).plan_saved_at, null, "keine Planung (Nachtrag 26)");
  // nichts zu ersetzen: Version bleibt
  assert.equal((await s.api("PUT", "/api/teacher/lessons/" + L.id + "/portal-refs", { body: { ids: { [A]: K } } })).portal.version, v + 1);
  // schon unpassend (aus der Datei: „danach geändert“) bzw. zu einer anderen Fassung: bleibt unpassend
  s.c.db.raw.prepare("UPDATE lessons SET teacher_summary_plan=?, teacher_plan=json_set(teacher_plan,'$.plan','p1:00000000') WHERE id=?").run(S.PLAN_FINGERPRINT_STALE, L.id);
  await s.api("PUT", "/api/teacher/lessons/" + L.id + "/portal-refs", { body: { ids: { [N]: A } } });
  l = (await s.api("GET", "/api/teacher/lessons/" + L.id)).lesson;
  assert.deepEqual([l.portal.includes("[[pdf:" + A + "]] austeilen"), l.teacherSummaryPlan, l.teacherPlan.plan], [true, S.PLAN_FINGERPRINT_STALE, "p1:00000000"]);
  assert.equal(S.summaryOutdated(l.teacherSummary, l.teacherSummaryPlan, l.portal), true, "der Hinweis „danach geändert“ bleibt");
  // Ausfall-Eintrag: kein Verlaufsplan
  s.c.db.raw.prepare("UPDATE lessons SET cancelled=1 WHERE id=?").run(L.id);
  await assert.rejects(s.api("PUT", "/api/teacher/lessons/" + L.id + "/portal-refs", { body: { ids: { [A]: N } } }), (e) => e.status === 400);
});

/* ---------- Oberfläche: Einheitsseite der Grundschule ---------- */
test("Einheitsseite der Grundschule ohne Sitzungen: „Einheit als Datei“ mit „Einheit aus Datei laden“; eine Einheit des Gymnasiums wird mit Meldung abgelehnt", async () => {
  const s = await server();
  const course = (await s.api("POST", "/api/teacher/gs/courses", { body: { grade: 2, classes: ["a"], religion: true, weekdays: TT, classSize: 22 } })).course;
  const u = await gsUnit(s, { course, start: "2027-03-01", end: "2027-03-12", withRows: false });
  await UN.unitPage(u.id);
  await D.sleep(10);
  const btn = (t) => [...document.querySelectorAll("main button")].find((b) => b.textContent.trim() === t);
  assert.ok(btn("Gesicherte Einheit laden") && btn("Einheit aus Datei laden") && btn("Einheit als Datei herunterladen"), "Laden und Herunterladen auch in der Grundschule");
  assert.ok(document.querySelector("#uio-hint").textContent.includes("Laden lassen sich hier nur Einheiten der Grundschule"));
  const inp = document.querySelector("main input[type=file]");
  const gymUnit = UF.unitFileData({ subject: "powi", klass: "8B", title: "Wahlen", plan: {}, rows: [{ uid: "aaaaaaaa", stundenfrage: "Wer wählt?", ablauf: [] }] });
  Object.defineProperty(inp, "files", { value: [new File([JSON.stringify(gymUnit)], "Wahlen.json", { type: "application/json" })], configurable: true });
  D.fire(inp, "change");
  for (let i = 0; i < 100 && !document.querySelector("#toasts .toast"); i++) await D.sleep(5);
  assert.equal(document.querySelector("#toasts .toast").textContent, UF.schoolMismatchText(false, "Einheit"));
  assert.ok(!document.querySelector(".modal"), "kein Dialog – nichts übernommen");
  assert.equal((await s.api("GET", "/api/teacher/units/" + u.id)).unit.title, "Josef");
  if (globalThis.__leave) globalThis.__leave();
});

/* ---------- Oberfläche: Sitzungsseite der Grundschule („Sitzung als Datei“) ---------- */
test("Sitzungsseite der Grundschule: „Sitzung als Datei“ – herunterladen mit dem Stand der Felder, laden mit Rückfrage, Seite neu, Gymnasium abgelehnt", async () => {
  const s = await fixture();
  const GSS = await import("../../public/gssession.js");
  const course2 = (await s.api("POST", "/api/teacher/gs/courses", { body: { grade: 2, classes: ["c"], religion: true, weekdays: TT, classSize: 18 } })).course;
  const target = await lesson(s, { subject: "gs", klass: course2.id, title: "Leer", date: "2027-02-02", startTime: "08:00", durationMin: 45 });
  const open = async () => { if (globalThis.__leave) globalThis.__leave(); document.querySelectorAll(".modal-back").forEach((x) => x.remove()); await GSS.gsSessionPage(target.id, await s.api("GET", "/api/teacher/lessons/" + target.id)); await D.sleep(10); };
  const btn = (root, t) => [...(root || document).querySelectorAll("button")].find((b) => b.textContent.trim() === t);
  const waitFor = async (fn, what) => { for (let i = 0; i < 400; i++) { if (fn()) return; await D.sleep(5); } assert.fail("gewartet auf: " + what); };
  await open();
  const card = document.querySelector("#gs-io");
  assert.ok(card && btn(card, "Sitzung als Datei herunterladen") && btn(card, "Sitzung aus Datei laden"), "Karte mit beiden Knöpfen");
  assert.ok(document.querySelector("#gs-io-hint").textContent.startsWith("Laden lassen sich nur Sitzungen der Grundschule."));
  // herunterladen: mit dem Inhalt für die Eltern, wie er gerade im Feld steht (noch nicht gespeichert)
  const blobs = [], orig = URL.createObjectURL; URL.createObjectURL = (b) => { blobs.push(b); return "blob:x"; };
  try {
    const sum = document.querySelector("#gs-summary"); sum.value = "Gerade getippt."; D.fire(sum, "input");
    btn(card, "Sitzung als Datei herunterladen").click();
    await waitFor(() => blobs.length, "Download");
    const raw = JSON.parse(td.decode((await readZip(new Uint8Array(await blobs[0].arrayBuffer()))).find((e) => e.name === "sitzung.json").data));
    assert.equal(raw.lesson.parentSummary, "Gerade getippt.");
  } finally { URL.createObjectURL = orig; }
  await D.sleep(1000);   // das verzögerte Speichern des Feldes ist durch
  // laden: die Sitzungsdatei der ersten Sitzung aus Kurs 1
  const z = await IO.buildSessionZip(await s.api("GET", "/api/teacher/lessons/" + s.L1.id + "?full=1"), { fb: null });
  const pick = (file) => { const inp = document.querySelector("#gs-io input[type=file]"); Object.defineProperty(inp, "files", { value: [file], configurable: true }); D.fire(inp, "change"); };
  pick(new File([z.bytes], "Unterrickssitzung.zip", { type: "application/zip" }));
  await waitFor(() => document.querySelector(".modal") && document.querySelector(".modal").textContent.includes("Sitzung aus Datei laden?"), "Rückfrage");
  const m = document.querySelector(".modal").textContent;
  assert.ok(m.includes("Dazu kommen: 4 Materialien, 3 Sätze Bildkarten, 2 Druckvorlagen.") && m.includes("Die PDF-Verweise im Verlaufsplan zeigen danach auf die neuen Dateien."), m);
  assert.equal(document.querySelector("#gs-io-load").getAttribute("aria-disabled"), "true", "gesperrt, solange geladen wird (Fokus bleibt)");
  btn(document.querySelector(".modal"), "Übernehmen").click();
  await waitFor(() => [...document.querySelectorAll(".modal h2")].some((x) => x.textContent === "Sitzung übernommen"), "Bericht");
  assert.ok(document.querySelector(".modal").textContent.includes("Die Bilder der Bildkarten erstellt Unterricks gleich neu."));
  const d = await s.api("GET", "/api/teacher/lessons/" + target.id);
  assert.deepEqual([d.lesson.title, d.lesson.parentSummary, d.files.length], ["Warum sind die Brüder neidisch?", "Wir haben gehört, wie Josef von seinen Brüdern verkauft wurde.", 9]);
  assert.ok(!/\[\[pdf:(?!(?:[a-f0-9]{16})\]\])/.test(d.lesson.portal) && S.planRefs(d.lesson.portal).all.every((id) => d.files.some((f) => f.id === id)), "alle Verweise auf die neuen Dateien");
  assert.ok(document.querySelector("#gs-io"), "die Seite ist neu aufgebaut");
  // eine Sitzung des Gymnasiums: klare Meldung, nichts übernommen
  btn(document.querySelector(".modal"), "Fertig").click();
  const gym = await lesson(s, { subject: "powi", klass: "8B", title: "Wahlen", date: "2027-02-02" });
  const gz = await IO.buildSessionZip({ lesson: gym, files: [], drafts: [], sheets: [], messages: [] }, { fb: null });
  document.querySelectorAll("#toasts .toast").forEach((t) => t.remove());
  pick(new File([gz.bytes], "Gym.zip", { type: "application/zip" }));
  await waitFor(() => document.querySelector("#toasts .toast"), "Meldung");
  assert.equal(document.querySelector("#toasts .toast").textContent, "Diese Sitzung stammt aus dem Gymnasium – sie lässt sich nur in eine Sitzung des Gymnasiums laden, nicht in eine Sitzung der Grundschule.");
  assert.ok(!document.querySelector(".modal"), "keine Rückfrage");
  assert.equal(document.querySelector("#gs-io-load").getAttribute("aria-disabled"), null, "wieder frei");
  if (globalThis.__leave) globalThis.__leave();
});
