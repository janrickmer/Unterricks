// Nachtrag 72 (Wunsch der Lehrkraft vom 08.12.2026): ein veröffentlichtes Feibeitsblatt mit Claude ändern – Schnappschuss mode „edit“ (public/fbrevise-lib.js), gespeicherte Form,
// Vergleich und Aufbau des Live-Bearbeitens (public/fbedit-lib.js), Prüfung von Claudes neuer Fassung, Wunsch aus dem Planungschat und Freigabe (worker/fbedit.js, worker/fbrevise.js),
// Connector-Werkzeuge request_feibeitsblatt_edit und save_feibeitsblatt_edit. Gegen die echte Prüfung des Feibeitsblatts (validateSheetEdit, taskFingerprint), wenn ihr Quelltext daneben
// liegt. Frei erfundene Inhalte.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { pathToFileURL, fileURLToPath } from "node:url";
import { register } from "node:module";
register("data:text/javascript," + encodeURIComponent('export async function resolve(s, c, n) { return s === "cloudflare:workers" ? { url: "data:text/javascript,export class DurableObject {}", shortCircuit: true } : n(s, c); }'));
const R = await import("../../public/fbrevise-lib.js");
const E = await import("../../public/fbedit-lib.js");
const W = await import("../../worker/fbedit.js");
const { fakeCtx } = await import("./fake-d1.mjs");
const { routeMcp } = await import("../../worker/mcp.js");
const RV = await import("../../worker/fbrevise.js");
const { sha256Hex } = await import("../../worker/lib.js");
const { setSetting } = await import("../../worker/db.js");
const src = (f) => readFileSync(new URL("../../" + f, import.meta.url), "utf8");

const IMG1 = "a1".repeat(8), IMG2 = "b2".repeat(8), CARD = "c3".repeat(8), PDF1 = "d4".repeat(8), LID = "a".repeat(16);
/* ein Blatt, wie es die Lehrkraft-Schnittstelle des Feibeitsblatts mit Live-Bearbeiten liefert (Stand version, feste Kennungen tids, Bilder samt Kartenbildern, PDF-Dateien, Videos) */
const SHEET = { code: "K7QM4X", title: "Wahlen", version: 4, submissionCount: 12, tids: ["t1", "t2", "t3", "t4", "t5", "t6"], tasks: [
  { text: "Nenne zwei Wahlrechtsgrundsätze.", textFmt: [[{ t: "Nenne " }, { t: "zwei", f: "i" }, { t: " Wahlrechtsgrundsätze." }]], material: [[{ t: "Art. 38 GG – " }, { t: "bpb", h: "https://www.bpb.de/x" }]],
    solution: "- Grundsätze", answer: { type: "text" }, images: [{ id: IMG1, mode: "inline", w: 800, h: 600, alt: "Wahlurne" }], files: [{ id: PDF1, name: "Gesetz.pdf", bytes: 1000 }],
    videos: [{ id: "dQw4w9WgXcQ", start: 90, title: "Erklärvideo" }], before: [{ title: "Worum es geht", body: [[{ t: "Lies " }, { t: "M1", f: "b" }, { t: " " }, { t: "genau", f: "u" }]], color: "blue" }] },
  { text: "Fülle die Tabelle.", solution: "", answer: { type: "table", columns: ["Grundsatz", "Bedeutung"], rows: 3, cells: [["allgemein", ""]] } },
  { text: "Ergänze.", solution: "", answer: { type: "gap", mode: "free", parts: ["Wählen darf man ab ", " Jahren."], gaps: [{ a: "18", alts: ["achtzehn"] }] } },
  { text: "Ordne zu.", solution: "", answer: { type: "map", map: "world", items: [{ id: "de", label: "Deutschland", image: CARD, countries: [{ id: "276", name: "Deutschland" }] }] },
    images: [{ id: CARD, mode: "card", w: 400, h: 300, alt: "" }] },
  { text: "Wäge ab.", solution: "", answer: { type: "wippe", q: "Wahlalter 16?" } },
  { text: "Gestalte ein Plakat.", solution: "Plakat", answer: { type: "photo" }, images: [{ id: IMG2, mode: "thumb", w: 200, h: 200, alt: "" }], after: [{ title: "Geschafft", body: [[{ t: "Gib ab." }]] }] }] };
const CK = { draft: null, final: { v: 1, ai: true, by: "claude", tasks: [{ n: 1, points: ["Du nennst allgemein."] }, { n: 2, points: ["Du erklärst allgemein."] }, { n: 5, points: ["Du wägst ab."] }], stale: [2] } };
const SOL = { final: { v: 1, ai: true, by: "claude", tasks: [{ n: 1, text: "Allgemein und geheim." }], sachlage: "Wahlen …", terms: [] } };
const snap = (wish = "") => ({ ...R.revSnapshot(SHEET, CK, SOL, 8, "edit"), wish });

test("Schnappschuss zum Ändern: Stand, Abgaben, feste Kennungen, Bilder (ohne Kartenbilder), PDF-Dateien, Videos, Infokästen mit Farbe, Hinweise auf kursiv/unterstrichen", () => {
  const d = snap();
  assert.deepEqual([d.mode, d.sv, d.subs, d.grade], ["edit", 4, 12, 8]);
  assert.deepEqual(d.tasks.map((t) => t.tid), ["t1", "t2", "t3", "t4", "t5", "t6"]);
  assert.deepEqual(d.tasks[0], { n: 1, tid: "t1", type: "text", text: "Nenne zwei Wahlrechtsgrundsätze.", material: "Art. 38 GG – [bpb](https://www.bpb.de/x)", sugg: "- Grundsätze", iu: ["text"],
    images: [{ id: IMG1, mode: "inline", alt: "Wahlurne" }], files: [{ id: PDF1, name: "Gesetz.pdf" }], videos: [{ id: "dQw4w9WgXcQ", start: 90, title: "Erklärvideo" }],
    before: [{ title: "Worum es geht", text: "Lies **M1** genau", color: "blue", iu: true }] });
  assert.deepEqual([d.tasks[3].type, d.tasks[3].images, d.tasks[3].items], ["map", undefined, ["Deutschland"]], "Kartenbilder gehören zur Weltkarte (nur verschieben)");
  assert.deepEqual([d.tasks[4].type, d.tasks[4].q], ["wippe", "Wahlalter 16?"]);
  assert.deepEqual(d.tasks[5].images, [{ id: IMG2, mode: "thumb", alt: "" }]);
  assert.deepEqual(d.after, [{ title: "Geschafft", text: "Gib ab." }]);
  assert.deepEqual([d.current.ckStale, d.current.checklist[4].points], [[2], ["Du wägst ab."]], "Wippe mit Checkliste, Stale-Nummern aus dem Feibeitsblatt");
  // ältere Feibeitsblätter ohne tids bzw. mit doppelten: nach der Stelle; fremde Kennungen gekappt
  assert.deepEqual(R.revSnapshot({ ...SHEET, tids: undefined }, null, null, null, "edit").tasks.map((t) => t.tid), ["n1", "n2", "n3", "n4", "n5", "n6"]);
  assert.deepEqual(R.revSnapshot({ ...SHEET, tids: ["a", "a", "B!", "x", "y", "z"] }, null, null, null, "edit").tasks.map((t) => t.tid), ["a", "n2", "n3", "x", "y", "z"]);
  const dirty = R.cleanRevisionData({ ...d, lesson: "ZZ", tasks: [{ ...d.tasks[0], images: [{ id: "nope" }, { id: IMG1, mode: "card" }], videos: [{ id: "kurz" }, { id: "dQw4w9WgXcQ", start: 999999 }] }] });
  assert.deepEqual([dirty.tasks[0].images, dirty.tasks[0].videos, dirty.lesson], [[{ id: IMG1, mode: "thumb", alt: "" }], [{ id: "dQw4w9WgXcQ" }], undefined]);
  assert.equal(R.cleanRevisionData({ ...d, lesson: LID }).lesson, LID);
  assert.equal(R.cleanRevisionData({ ...d, mode: "check", lesson: LID }).lesson, undefined, "Sitzung nur beim Ändern des Blattes");
});

/* eine neue Fassung, wie sie save_feibeitsblatt_edit speichert: t2 nach vorn (unverändert), t1 umformuliert (Bild klein), neue Foto-Aufgabe mit Bild aus der Sitzung, Weltkarte (Änderungen
   werden verworfen), Wippe; t3 und t6 entfernt */
const RAW = { kind: "edit", at: 7, lesson: LID, summary: "Aufgabe 1 schärfer, Plakat entfällt.", title: "Wahlen 2026", tasks: [
  { from: "t2", text: "Fülle die Tabelle.", answer: { type: "table", columns: ["Grundsatz", "Bedeutung"], rows: 3, cells: [["allgemein", ""]] } },
  { from: "t1", text: "Nenne **drei** Wahlrechtsgrundsätze.", images: [{ id: IMG1, mode: "thumb", alt: "Wahlurne" }], points: ["Du nennst allgemein, frei und geheim."], solution: "Allgemein, frei, geheim." },
  { text: "Fotografiere dein Plakat.", answer: { type: "photo" }, images: [{ file: "e".repeat(16), name: "Beispiel.png", mode: "inline", alt: "Beispielplakat" }] },
  { from: "t4", text: "geändert", answer: { type: "text" } },
  { from: "t5", points: ["Du nennst das Wahlalter 16."] }],
  after: null, sachlage: null, terms: null };

test("gespeicherte Form: Unverändertes wird null, Weltkarte/Wippe nur verschieben, neue Aufgabe braucht Text; Vergleich (neu, geändert, verschoben, entfernt) und was die Lehrkraft bestätigt", () => {
  const d = snap(), res = E.cleanEditResult(RAW, d);
  assert.deepEqual(res.tasks.map((t) => t.from), ["t2", "t1", null, "t4", "t5"]);
  assert.deepEqual(res.tasks[0], { from: "t2", text: null, material: null, answer: null, images: null, files: null, videos: null, before: null, points: null, solution: null }, "unverändert");
  assert.deepEqual([res.tasks[1].text, res.tasks[1].images, res.tasks[1].files], ["Nenne **drei** Wahlrechtsgrundsätze.", [{ id: IMG1, mode: "thumb", alt: "Wahlurne" }], null]);
  assert.deepEqual([res.tasks[2].answer, res.tasks[2].images], [{ type: "photo" }, [{ file: "e".repeat(16), name: "Beispiel.png", mode: "inline", alt: "Beispielplakat" }]]);
  assert.deepEqual([res.tasks[3].text, res.tasks[3].answer], [null, null], "Weltkarte: Änderungen verworfen");
  assert.deepEqual(res.tasks[4].points, ["Du nennst das Wahlalter 16."]);
  assert.deepEqual([res.title, res.summary, res.lesson, res.at, res.after, res.sachlage, res.terms], ["Wahlen 2026", "Aufgabe 1 schärfer, Plakat entfällt.", LID, 7, null, null, null]);
  // ein zweites Mal bereinigt: gleich (so liest der Server das gespeicherte Ergebnis)
  assert.deepEqual(E.cleanEditResult(JSON.parse(JSON.stringify(res)), d), res);
  // ohne Text: eine neue Aufgabe fällt weg; dieselbe Kennung zweimal: die zweite gilt als neu (mit Text) bzw. fällt weg; falsche Art → null
  const odd = E.cleanEditResult({ kind: "edit", tasks: [{ from: "t1" }, { from: "t1", text: "Kopie" }, { from: "t1" }, { text: "" }, { from: "zz9", text: "x" }] }, d);
  assert.deepEqual(odd.tasks.map((t) => [t.from, t.text]), [["t1", null], [null, "Kopie"], [null, "x"]]);
  assert.equal(E.cleanEditResult({ ...RAW, kind: "check" }, d), null);
  assert.equal(E.cleanEditResult(RAW, { ...d, mode: "check" }), null);
  // Vergleich
  const diff = E.revEditDiff(d, res);
  assert.deepEqual(diff.tasks.map((t) => [t.n, t.from, t.type, t.status, t.moved, t.content]), [[1, 2, "table", "unverändert", false, false], [2, 1, "text", "geändert", true, true],
    [3, null, "photo", "neu", false, true], [4, 4, "map", "unverändert", false, false], [5, 5, "wippe", "unverändert", false, false]]);
  assert.deepEqual(diff.tasks[1].changes, ["Aufgabenstellung", "Bilder"]);
  assert.deepEqual(diff.removed.map((t) => [t.n, t.type]), [[3, "gap"], [6, "photo"]]);
  assert.deepEqual([diff.titleChanged, diff.afterChanged, diff.reordered, diff.any], [true, false, true, true]);
  // bestätigen: neu bzw. inhaltlich geändert, vorher im Feibeitsblatt „neu zu bestätigen“ (t2: bisher 2), von Claude neu geschrieben (Wippe)
  assert.deepEqual(E.revEditConfirm(d, res, diff), { ck: [1, 2, 3, 5], sol: [2, 3] });
  // nichts geändert
  const same = E.cleanEditResult({ kind: "edit", tasks: d.tasks.map((t) => ({ from: t.tid })) }, d);
  assert.equal(E.revEditDiff(d, same).any, false);
  // nur Vorziehen einer Aufgabe: nur sie gilt als verschoben
  const pull = E.cleanEditResult({ kind: "edit", tasks: ["t5", "t1", "t2", "t3", "t4", "t6"].map((from) => ({ from })) }, d);
  assert.deepEqual(E.revEditDiff(d, pull).tasks.filter((t) => t.moved).map((t) => t.from), [5]);
  assert.equal(E.answerName({ type: "gap" }), "Lückentext");
  assert.equal(E.editListOf([1, 2, 3]), "den Aufgaben 1, 2 und 3");
});

test("Veröffentlichen: Uploads (Bild der Sitzung, Bild mit neuer Anzeigeart), PUT-Rumpf mit Kennungen, unveränderte Teile genau wie im Blatt; Checkliste und Lösungsteil zusammenführen", () => {
  const d = snap(), res = E.cleanEditResult(RAW, d);
  const up = E.revEditUploads(SHEET, res);
  assert.deepEqual(up, [{ key: "1:image:0", j: 1, kind: "image", source: IMG1, name: "Wahlurne", mode: "thumb", alt: "Wahlurne" },
    { key: "2:image:0", j: 2, kind: "image", file: "e".repeat(16), name: "Beispiel.png", mode: "inline", alt: "Beispielplakat" }]);
  const NEW1 = "f6".repeat(8), NEW2 = "e5".repeat(8), ids = new Map([["1:image:0", NEW1], ["2:image:0", NEW2]]);
  const body = E.revEditBody(SHEET, res, ids);
  assert.equal(body.title, "Wahlen 2026");
  assert.deepEqual(body.tasks.map((t) => t.tid), ["t2", "t1", undefined, "t4", "t5"]);
  assert.deepEqual(body.tasks.map((t) => t.images), [[], [NEW1], [NEW2], [CARD], []]);
  assert.deepEqual(body.tasks.map((t) => t.files), [[], [PDF1], [], [], []]);
  assert.deepEqual(body.tasks[0], { tid: "t2", text: "Fülle die Tabelle.", solution: "", answer: SHEET.tasks[1].answer, images: [], files: [] }, "unverändert wie im Blatt");
  assert.equal(body.tasks[1].text, "Nenne **drei** Wahlrechtsgrundsätze.");
  assert.deepEqual(body.tasks[1].textFmt, [[{ t: "Nenne " }, { t: "drei", f: "b" }, { t: " Wahlrechtsgrundsätze." }]]);
  assert.equal(body.tasks[1].solution, "- Du nennst allgemein, frei und geheim.", "inhaltlich geändert: Vorschläge = Claudes Punkte");
  assert.deepEqual([body.tasks[1].material, body.tasks[1].videos, body.tasks[1].before], [SHEET.tasks[0].material, SHEET.tasks[0].videos, SHEET.tasks[0].before], "unveränderte Teile mit ihren Läufen");
  assert.deepEqual([body.tasks[2].answer, body.tasks[2].solution], [{ type: "photo" }, ""]);
  assert.deepEqual(body.tasks[3].answer, SHEET.tasks[3].answer, "Weltkarte unverändert");
  assert.equal(body.tasks[4].solution, "", "Wippe: Vorschläge bleiben (keine)");
  assert.deepEqual(body.tasks[4].after, SHEET.tasks[5].after, "Infokasten am Ende bleibt am Ende");
  // Fehler: Blatt inzwischen geändert, Bild fehlt, zu viele Infokästen, zu langer Infokasten
  assert.throws(() => E.revEditBody({ ...SHEET, tids: ["x1", "x2", "x3", "x4", "x5", "x6"] }, res, ids), (e) => e.code === "edit_changed");
  assert.throws(() => E.revEditBody(SHEET, res, new Map()), (e) => e.code === "media_missing");
  const boxes = Array.from({ length: 21 }, (_, i) => ({ title: "K" + i, text: "", color: "" }));
  assert.throws(() => E.revEditBody(SHEET, { ...res, after: boxes }, ids), (e) => e.code === "too_many_boxes");
  assert.throws(() => E.revEditBody(SHEET, { ...res, after: [{ title: "", text: "x".repeat(4001), color: "" }] }, ids), (e) => e.code === "box_too_long");
  // ein unveränderter Infokasten behält seine Läufe (auch unterstrichen), ein geänderter bekommt neue
  const kept = E.revEditBody(SHEET, { ...res, after: [{ title: "Worum es geht", text: "Lies **M1** genau", color: "blue" }, { title: "Neu", text: "**Ende**", color: "green" }] }, ids);
  assert.deepEqual(kept.tasks[4].after, [SHEET.tasks[0].before[0], { title: "Neu", body: [[{ t: "Ende", f: "b" }]], color: "green" }]);
  // Checkliste und Lösungsteil nach dem Veröffentlichen
  const types = ["table", "text", "photo", "map", "wippe"];
  assert.deepEqual(E.mergeChecklist(types, { tasks: [{ n: 1, points: ["alt"] }, { n: 4, points: ["weg"] }, { n: 5, points: ["1", "2", "3", "4", "5", "6"] }] }, new Map([[2, ["neu"]], [3, ["Foto zeigt …"]]])),
    [{ n: 1, points: ["alt"] }, { n: 2, points: ["neu"] }, { n: 3, points: ["Foto zeigt …"] }, { n: 4, points: [] }, { n: 5, points: ["1", "2", "3", "4", "5"] }]);
  assert.deepEqual(E.mergeSolution(types, { tasks: [{ n: 1, text: "alt" }, { n: 5, text: "weg" }], sachlage: "S", terms: [{ t: "A", d: "B" }] }, new Map([[2, "neu"]]), { sachlage: null, terms: null }),
    { tasks: [{ n: 1, text: "alt" }, { n: 2, text: "neu" }, { n: 3, text: "" }, { n: 4, text: "" }, { n: 5, text: "" }], sachlage: "S", terms: [{ t: "A", d: "B" }] });
  assert.equal(E.mergeSolution(types, null, new Map(), { sachlage: "Neu", terms: null }).sachlage, "Neu");
  // Prompt für claude.ai
  const p = E.revEditPrompt("0123456789abcdef", d);
  for (const s of ["Mein Feibeitsblatt „Wahlen“ (K7Q-M4X) ändern", "get_feibeitsblatt_revision", "save_feibeitsblatt_edit (revision_id: \"0123456789abcdef\")", "vorher ändert sich im Feibeitsblatt nichts"]) assert.ok(p.includes(s), s);
});

const REAL_LIB = process.env.FEIBEITSBLATT_DIR ? process.env.FEIBEITSBLATT_DIR.replace(/\/$/, "") + "/worker/lib.js" : fileURLToPath(new URL("../../../feibeitsblatt/worker/lib.js", import.meta.url));
test("echte Prüfung des Feibeitsblatts (falls vorhanden): der PUT-Rumpf wird angenommen, unveränderte Aufgaben behalten ihren Fingerabdruck (nicht „neu zu bestätigen“), geänderte nicht",
  { skip: !existsSync(REAL_LIB) && "Quelltext des Feibeitsblatts nicht vorhanden" }, async () => {
    const real = await import(pathToFileURL(REAL_LIB).href);
    // das gespeicherte Blatt so, wie das Feibeitsblatt es selbst geprüft hätte (Läufe, abgeleiteter Text)
    const stored = real.validateSheetInput({ title: SHEET.title, tasks: SHEET.tasks.map(({ images, files, ...t }) => t) }).tasks;
    const sheet = { ...SHEET, tasks: stored.map((t, i) => ({ ...t, images: SHEET.tasks[i].images, files: SHEET.tasks[i].files })) };
    const d = { ...R.revSnapshot(sheet, CK, SOL, 8, "edit") }, res = E.cleanEditResult(RAW, d);
    const ids = new Map([["1:image:0", "f6".repeat(8)], ["2:image:0", "e5".repeat(8)]]);
    const e = real.validateSheetEdit({ token: "0".repeat(32), version: 4, ...E.revEditBody(sheet, res, ids) }, SHEET.tids);
    assert.equal(e.title, "Wahlen 2026");
    assert.deepEqual(e.tasks.slice(0, 2).concat(e.tasks.slice(3)).map((t) => t.tid), ["t2", "t1", "t4", "t5"]);
    assert.ok(/^[a-z0-9]{1,16}$/.test(e.tasks[2].tid) && !SHEET.tids.includes(e.tasks[2].tid), "neue Aufgabe: frische Kennung");
    assert.deepEqual(e.media.map((m) => m.images), [[], ["f6".repeat(8)], ["e5".repeat(8)], [CARD], []]);
    const fp = real.taskFingerprint;
    assert.equal(fp(e.tasks[0]), fp(stored[1]), "Tabelle unverändert");
    assert.equal(fp(e.tasks[3]), fp(stored[3]), "Weltkarte unverändert");
    assert.equal(fp(e.tasks[4]), fp(stored[4]), "Wippe unverändert");
    assert.notEqual(fp(e.tasks[1]), fp(stored[0]), "umformuliert → neu zu bestätigen");
    assert.deepEqual(e.tasks[1].before, stored[0].before, "Infokasten mit unterstrichenem Text unverändert");
    // jede Antwortart der neuen Fassung (Tabelle mit Vorgaben, Lückentext mit Bausteinen) und Infokästen aus Claudes Schreibweise
    const more = E.cleanEditResult({ kind: "edit", tasks: [{ from: "t1" }, { text: "Ergänze [Links](https://x.de) und **mehr**.", material: "**M1** https://y.de/a_(b)", answer: { type: "gap", mode: "bank", text: "Wählen ab [18].", extra: ["16"] },
      before: [{ title: "Neu", text: "Ein [Link](https://z.de).", color: "yellow" }] }, { text: "Tabelle", answer: { type: "table", columns: ["A", "B"], rows: 2, cells: [["x", ""]] } }], after: [] }, d);
    const e2 = real.validateSheetEdit({ token: "1".repeat(32), version: 4, ...E.revEditBody(sheet, more) }, SHEET.tids);
    assert.deepEqual(e2.tasks.map((t) => (t.answer && t.answer.type) || "text"), ["text", "gap", "table"]);
    assert.equal(fp(e2.tasks[0]), fp(stored[0]), "unverändert");
    assert.ok(e2.tasks[1].before[0].color === "yellow" && e2.tasks.every((t) => !t.after), "Infokästen am Ende entfernt");
  });

/* ---------- Server: Routen und Connector ---------- */
const TT = "lehrkraft-token-aendern";
const FIMG = "e".repeat(16), FPDF = "f".repeat(16), FPRES = "9".repeat(16), FDES = "8".repeat(16);
async function setup() {
  const c = fakeCtx({ SETTINGS_SECRET: "nur-test-geheimnis-1234" }), db = c.db.raw;
  c.now = Date.UTC(2026, 11, 8, 9, 0); c.waitUntil = () => {};
  db.prepare("INSERT INTO teacher_tokens(token_hash, device_hash, created_at, expires_at, last_used) VALUES(?, 'd', ?, ?, ?)").run(await sha256Hex(TT), c.now, c.now + 3600e3, c.now);
  db.prepare("INSERT INTO lessons(id, subject, klass, title, duration_min, lesson_date, start_time, code, student_ai, created_at, updated_at) VALUES(?, 'powi', '8B', 'Wahlen', 90, '2026-12-08', '08:00', 'L7QM4X', 0, 1, 1)").run(LID);
  db.prepare("INSERT INTO lessons(id, subject, klass, title, duration_min, lesson_date, start_time, code, student_ai, created_at, updated_at) VALUES(?, 'gs', 'gs12345678', 'Reli', 45, '2026-12-08', '08:00', 'G7QM4X', 0, 1, 1)").run("b".repeat(16));
  db.prepare("INSERT INTO fb_sheets(lesson_id, code, title, created_at) VALUES(?, 'K7QM4X', 'Wahlen (Sitzung)', 1)").run(LID);
  const file = (id, area, name, mime, extra = {}) => db.prepare("INSERT INTO files(id, lesson_id, area, kind, name, mime, size, status, source, html, html_at, pdf_at, created_at, updated_at) VALUES(?, ?, ?, 'file', ?, ?, 1000, ?, NULL, ?, ?, ?, 1, 1)")
    .run(id, LID, area, name, mime, extra.status || "ready", extra.html || null, extra.html_at || null, extra.pdf_at || null);
  file(FIMG, "student", "Beispiel.png", "image/png"); file(FPDF, "teacher", "Lösung.pdf", "application/pdf"); file(FPRES, "presentation", "Folien.pdf", "application/pdf");
  file(FDES, "student", "Gestaltet.pdf", "application/pdf", { html: "<p>x</p>", html_at: 5, pdf_at: 2, status: "rendering" });
  await setSetting(c.db, "mcp", { hash: await sha256Hex("mcp|geheim"), createdAt: 1 });
  return c;
}
const req = (c, path, method = "GET", body, token = TT) => ({ ...c, request: new Request("https://x" + path, { method, headers: { ...(token ? { Authorization: "Bearer " + token } : {}), "Content-Type": "application/json" },
  body: body === undefined ? undefined : JSON.stringify(body) }) });
const run = async (fn) => { try { const r = await fn(); return { status: r.status, data: await r.json() }; } catch (e) { if (!e.status) throw e; return { status: e.status, error: e.message }; } };
async function mcp(c, method, params) {
  const r = new Request("https://unterricks.test/mcp/geheim", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  return (await (await routeMcp({ ...c, request: r, ip: "1.2.3.4", waitUntil: () => {} }, "geheim")).json()).result;
}
const tool = async (c, name, args) => { const r = await mcp(c, "tools/call", { name, arguments: args }); return { text: r.content[0].text, isError: !!r.isError, data: r.structuredContent }; };
// Claudes Eingabe zur neuen Fassung RAW (Schreibweise des Connectors)
const ARGS = (id) => ({ revision_id: id, titel: "Wahlen 2026", aenderungen: "Aufgabe 1 schärfer, Plakat entfällt.", aufgaben: [
  { bisher: 2 },
  { bisher: 1, text: "Nenne **drei** Wahlrechtsgrundsätze.", bilder: [{ bild_id: IMG1, anzeige: "klein" }], checkliste: ["Du nennst allgemein, frei und geheim."], musterloesung: "Allgemein, frei, geheim." },
  { text: "Fotografiere dein Plakat.", antwort: "foto", bilder: [{ file_id: FIMG, beschreibung: "Beispielplakat" }], checkliste: ["Das Plakat zeigt die drei Grundsätze."] },
  { bisher: 4 }, { bisher: 5, checkliste: ["Du nennst das Wahlalter 16."] }] });

test("Routen: Überarbeitung „Blatt ändern“ anlegen (Stand Pflicht, Sitzung vom Server), Ergebnis gespeichert als neue Fassung", async () => {
  const c = await setup();
  assert.equal((await run(() => RV.routeRevisionCreate(req(c, "/x", "POST", { data: { ...snap("Aufgabe 1 schärfer."), sv: null } })))).status, 400);
  const cr = await run(() => RV.routeRevisionCreate(req(c, "/x", "POST", { data: { ...snap("Aufgabe 1 schärfer."), lesson: "c".repeat(16) } })));
  assert.equal(cr.status, 200);
  const rev = cr.data.revision;
  assert.deepEqual([rev.status, rev.data.mode, rev.data.sv, rev.data.wish, rev.data.lesson], ["open", "edit", 4, "Aufgabe 1 schärfer.", LID], "die Sitzung kommt aus fb_sheets, nie aus dem Browser");
  assert.ok(src("worker/index.js").includes('["POST", "/api/teacher/fb-revisions/" + ID + "/release", RV.routeRevisionRelease]'));
});

test("Connector: get_feibeitsblatt_revision (Blatt ändern), save_feibeitsblatt_edit prüft die neue Fassung gegen Blatt und Sitzung, save_feibeitsblatt_revision verweist auf das richtige Werkzeug", async () => {
  const c = await setup();
  const tools = (await mcp(c, "tools/list", {})).tools;
  const se = tools.find((t) => t.name === "save_feibeitsblatt_edit"), rq = tools.find((t) => t.name === "request_feibeitsblatt_edit");
  assert.deepEqual(Object.keys(se.inputSchema.properties).sort(), ["aenderungen", "aufgaben", "fachbegriffe", "infokaesten_ende", "lesson_id", "revision_id", "sachlage", "titel"]);
  assert.deepEqual(Object.keys(se.inputSchema.properties.aufgaben.items.properties).sort(), ["antwort", "bilder", "bisher", "checkliste", "infokaesten_davor", "material", "musterloesung", "pdfs", "text", "videos"]);
  assert.deepEqual(se.inputSchema.required, ["revision_id", "aufgaben", "aenderungen"]);
  assert.deepEqual(rq.inputSchema.required, ["lesson_id", "code", "wunsch"]);
  assert.ok(se.annotations.readOnlyHint === false && rq.annotations.readOnlyHint === false);
  const id = (await run(() => RV.routeRevisionCreate(req(c, "/x", "POST", { data: snap("Aufgabe 1 schärfer, Plakat weg.") })))).data.revision.id;
  const got = await tool(c, "get_feibeitsblatt_revision", { revision_id: id });
  assert.ok(!got.isError);
  assert.equal(got.data, undefined, "nur Text (Claude liest neben Daten keinen Text)");
  for (const s of ["# Feibeitsblatt „Wahlen“ (Code K7Q-M4X) ändern – Überarbeitung " + id, "Wunsch der Lehrkraft: \n<<<\nAufgabe 1 schärfer, Plakat weg.\n>>>", "Abgaben bisher: 12",
    "lesson_id " + LID, "## Infokasten vor Aufgabe 1: Worum es geht (farbe: blau)\n<<<\nLies **M1** genau\n>>>", "Hinweis: Dieser Infokasten enthält kursiven oder unterstrichenen Text",
    "## Aufgabe 1 – bisher: 1 (Textfeld)", "Hinweis: Die Aufgabenstellung enthält kursiven oder unterstrichenen Text", "Material (material):\n<<<\nArt. 38 GG – [bpb](https://www.bpb.de/x)\n>>>",
    "Bild: bild_id " + IMG1 + " (anzeige gross, beschreibung: „Wahlurne“)", "PDF-Datei: pdf_id " + PDF1 + " „Gesetz.pdf“", "Video: https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=90s – titel: „Erklärvideo“",
    "Antwort (antwort): Tabelle – Spalten: Grundsatz | Bedeutung; Zeilen: 3", "Antwort (antwort): Lückentext, variante frei:\n<<<\nWählen darf man ab [18|achtzehn] Jahren.", "Weltkarten-Zuordnung mit den Karten: Deutschland (nur verschieben oder entfernen)",
    "Argumentationswippe – Urteilsfrage: Wahlalter 16? (nur verschieben oder entfernen", "Achtung: Diese Aufgabe wurde seit dem Bestätigen live geändert", "## Infokasten nach der letzten Aufgabe (infokaesten_ende): Geschafft",
    W.EDIT_RULES, R.REV_RULES, "save_feibeitsblatt_edit (revision_id \"" + id + "\")"]) assert.ok(got.text.includes(s), s);
  const wrong = await tool(c, "save_feibeitsblatt_revision", { revision_id: id, aufgaben: [] });
  assert.ok(wrong.isError && wrong.text.includes("save_feibeitsblatt_edit"));
  // Fehler: nichts gespeichert
  const fail = async (args, re) => { const r = await tool(c, "save_feibeitsblatt_edit", { revision_id: id, aenderungen: "x", ...args }); assert.ok(r.isError, JSON.stringify(args)); assert.match(r.text, re); };
  const A = ARGS(id).aufgaben;
  await fail({ aufgaben: [{ bisher: 7 }] }, /bisher muss die Nummer einer bisherigen Aufgabe sein \(1 bis 6\)/);
  await fail({ aufgaben: [{ bisher: 1 }, { bisher: 1 }] }, /Die bisherige Aufgabe 1 steht zweimal/);
  await fail({ aufgaben: [{ material: "x" }] }, /Eine neue Aufgabe \(ohne bisher\) braucht eine Aufgabenstellung/);
  await fail({ aufgaben: [{ bisher: 5, text: "Neue Frage?" }] }, /Argumentationswippe – sie lässt sich hier nur verschieben oder entfernen/);
  await fail({ aufgaben: [{ bisher: 4, bilder: [] }] }, /Weltkarte – sie lässt sich hier nur verschieben/);
  await fail({ aufgaben: [{ text: "Wäge ab.", antwort: { argumentationswippe: "Wahlpflicht?" }, checkliste: ["Du nennst A."] }] }, /Eine Argumentationswippe legst du hier nicht an/);
  await fail({ aufgaben: [{ bisher: 1, bilder: [{ bild_id: "0".repeat(16) }] }] }, /gibt es in diesem Blatt nicht/);
  await fail({ aufgaben: [{ bisher: 1 }, { text: "Neu", bilder: [{ bild_id: IMG1 }], checkliste: ["Du nennst A."] }] }, /steht bei Aufgabe 1 und 2 der neuen Fassung \(bei Aufgabe 1 unverändert aus der bisherigen Aufgabe 1 – gib dort bilder bzw\. pdfs ohne sie an\)/);
  await fail({ aufgaben: [1, 2, 3, 4].map((k) => ({ text: "Foto " + k, antwort: "foto" })) }, /Höchstens 3 Aufgaben mit der Antwortart Foto/);
  await fail({ aufgaben: [{ text: "Neu", pdfs: [{ file_id: FPRES }], checkliste: ["Du nennst A."] }] }, /„Folien\.pdf“ lässt sich nicht ins Feibeitsblatt übernehmen \(Präsentation der Sitzung\)/);
  await fail({ aufgaben: [{ text: "Neu", bilder: [{ file_id: FPDF }], checkliste: ["Du nennst A."] }] }, /ist kein Bild/);
  await fail({ aufgaben: [{ text: "Neu", videos: [{ url: "https://vimeo.com/1" }], checkliste: ["Du nennst A."] }] }, /Video 1: .*Link ins Material/);
  await fail({ aufgaben: [{ text: "Neu", antwort: { lueckentext: "ohne Lücke", variante: "frei" } }] }, /der neuen Fassung: Lückentext/);
  await fail({ aufgaben: [{ bisher: 2, text: "Fülle die Tabelle aus." }] }, /Zu Aufgabe 1 der neuen Fassung fehlt die checkliste/);
  await fail({ aufgaben: [1, 2, 3, 4, 5, 6].map((bisher) => ({ bisher })) }, /gleicht dem bisherigen Blatt/);
  await fail({ aufgaben: [{ bisher: 1, infokaesten_davor: [{ titel: "T", farbe: "lila" }] }] }, /Die Farbe ist ungültig/);
  await fail({ aufgaben: [{ bisher: 1, text: "x".repeat(4001) }] }, /Die Aufgabenstellung ist zu lang \(höchstens 4000 Zeichen/);
  await fail({ titel: " ", aufgaben: A }, /titel darf nicht leer sein/);
  assert.equal((await run(() => RV.routeRevisionGet(req(c, "/x"), id))).data.revision.result, null);
  // ohne lesson_id: die Sitzung aus der Überarbeitung; eine andere Sitzung muss existieren und darf keine Grundschule sein
  const gs = await tool(c, "save_feibeitsblatt_edit", { ...ARGS(id), lesson_id: "b".repeat(16) });
  assert.ok(gs.isError && gs.text.includes("Grundschule"));
  // gespeichert
  const ok = await tool(c, "save_feibeitsblatt_edit", { ...ARGS(id), aufgaben: [...A.slice(0, 2), { ...A[2], pdfs: [{ file_id: FPDF }, { file_id: FDES }] }, ...A.slice(3)] });
  assert.ok(!ok.isError, ok.text);
  assert.ok(ok.text.startsWith("Neue Fassung gespeichert (5 Aufgaben; neu: 3; geändert: 2; verschoben: 2; entfernt: bisherige 3, 6; neuer Titel „Wahlen 2026“)."), ok.text);
  for (const s of ["Die Lehrkraft bestätigt beim Prüfen die Checkliste zu den Aufgaben 1, 2, 3 und 5 und die Musterlösung zu den Aufgaben 2 und 3.",
    "Es gibt schon 12 Abgaben: Antworten zu den entfernten Aufgaben sieht die Lehrkraft danach als „Frühere Antworten“.", "veröffentlicht sie live",
    "Achtung: In die Aufgabenstellung von Aufgabe 2 geht kursiver bzw. unterstrichener Text verloren", "„Lösung.pdf“ liegt bei „Nur für die Lehrkraft“", "„Gestaltet.pdf“ wird noch als PDF gedruckt",
    "Zu Aufgabe 3 fehlt noch eine Musterlösung."]) assert.ok(ok.text.includes(s), s);
  assert.deepEqual(ok.data, { antwort: ok.text, revision_id: id, status: "proposed", tasks: 5, removed: 2 });
  const rv = (await run(() => RV.routeRevisionGet(req(c, "/x"), id))).data.revision;
  assert.equal(rv.status, "proposed");
  assert.deepEqual(rv.result.tasks.map((t) => t.from), ["t2", "t1", null, "t4", "t5"]);
  assert.deepEqual(rv.result.tasks[2].files, [{ file: FPDF, name: "Lösung.pdf" }, { file: FDES, name: "Gestaltet.pdf" }]);
  assert.deepEqual(rv.result.tasks[2].images, [{ file: FIMG, name: "Beispiel.png", mode: "inline", alt: "Beispielplakat" }]);
  assert.deepEqual([rv.result.title, rv.result.lesson, rv.result.at], ["Wahlen 2026", LID, c.now]);
  assert.ok((await tool(c, "get_feibeitsblatt_revision", { revision_id: id })).text.includes("Hinweis: Zu dieser Überarbeitung ist schon eine neue Fassung gespeichert"));
  // Antwortart geändert: Hinweis auf frühere Antworten nennt sie
  const typed = await tool(c, "save_feibeitsblatt_edit", { revision_id: id, aenderungen: "Tabelle wird Textfeld.", aufgaben: [{ bisher: 1 }, { bisher: 2, antwort: "text", checkliste: ["Du erklärst allgemein."] }, { bisher: 3 }, { bisher: 4 }, { bisher: 5 }, { bisher: 6 }] });
  assert.ok(typed.text.includes("Es gibt schon 12 Abgaben: Antworten zu Aufgaben mit geänderter Antwortart (Aufgabe 2: Tabelle → Textfeld) sieht die Lehrkraft danach als „Frühere Antworten“."), typed.text);
  // veröffentlicht → nichts mehr
  await run(() => RV.routeRevisionDone(req(c, "/x", "POST"), id));
  assert.ok((await tool(c, "save_feibeitsblatt_edit", ARGS(id))).isError);
});

test("Wunsch aus dem Planungschat: request_feibeitsblatt_edit (nur verknüpfte Blätter), get_lesson nennt den Stand, Freigabe durch die Lehrkraft mit dem gelesenen Blatt", async () => {
  const c = await setup();
  const notLinked = await tool(c, "request_feibeitsblatt_edit", { lesson_id: LID, code: "A2B3C4", wunsch: "x" });
  assert.ok(notLinked.isError && notLinked.text.includes("nicht mit dieser Sitzung verknüpft"));
  assert.ok((await tool(c, "request_feibeitsblatt_edit", { lesson_id: "b".repeat(16), code: "K7Q-M4X", wunsch: "x" })).text.includes("Grundschule"));
  assert.ok((await tool(c, "request_feibeitsblatt_edit", { lesson_id: LID, code: "K7Q-M4X", wunsch: " " })).isError);
  const first = await tool(c, "request_feibeitsblatt_edit", { lesson_id: LID, code: "K7Q-M4X", wunsch: "Erst so." });
  const r = await tool(c, "request_feibeitsblatt_edit", { lesson_id: LID, code: "k7qm4x", wunsch: "Aufgabe 2 als Lückentext." });
  assert.ok(!r.isError && r.text.includes("„Blatt für Claude freigeben“") && r.text.includes("get_feibeitsblatt_revision (revision_id \"" + r.data.revision_id + "\")"));
  assert.deepEqual(r.data, { antwort: r.text, revision_id: r.data.revision_id, code: "K7Q-M4X", status: "requested" });
  assert.equal((await run(() => RV.routeRevisionGet(req(c, "/x"), first.data.revision_id))).status, 404, "ein neuer Wunsch ersetzt den offenen");
  const id = r.data.revision_id;
  // vor der Freigabe: Claude liest nichts, speichert nichts; die Lehrkraft sieht den Wunsch
  const early = await tool(c, "get_feibeitsblatt_revision", { revision_id: id });
  assert.ok(early.isError && early.text.includes("noch nicht für dich freigegeben"));
  assert.ok((await tool(c, "save_feibeitsblatt_edit", ARGS(id))).text.includes("noch nicht freigegeben"));
  const fc = (await run(() => RV.routeRevisionForCode(req(c, "/x"), "K7QM4X"))).data.revision;
  assert.deepEqual([fc.status, fc.data, fc.request], ["requested", null, { code: "K7QM4X", title: "Wahlen (Sitzung)", wish: "Aufgabe 2 als Lückentext.", mode: "edit", lesson: LID }]);
  const lesson = await tool(c, "get_lesson", { lesson_id: LID });
  for (const s of ["## Feibeitsblätter dieser Sitzung ändern", "request_feibeitsblatt_edit", "- „Wahlen (Sitzung)“ (K7Q-M4X): Überarbeitung " + id + " (Blatt ändern) – wartet auf die Freigabe der Lehrkraft"]) assert.ok(lesson.text.includes(s), s);
  // Freigabe: nur angemeldet, nur ein passender Schnappschuss; Wunsch und Sitzung aus dem gespeicherten Wunsch
  assert.equal((await run(() => RV.routeRevisionRelease(req(c, "/x", "POST", { data: snap() }, ""), id))).status, 401);
  assert.equal((await run(() => RV.routeRevisionRelease(req(c, "/x", "POST", { data: { ...snap(), code: "A2B3C4" } }), id))).status, 400);
  assert.equal((await run(() => RV.routeRevisionRelease(req(c, "/x", "POST", { data: { ...snap(), mode: "check" } }), id))).status, 400);
  const rel = await run(() => RV.routeRevisionRelease(req(c, "/x", "POST", { data: { ...snap("vom Browser"), lesson: "c".repeat(16) } }), id));
  assert.equal(rel.status, 200);
  assert.deepEqual([rel.data.revision.status, rel.data.revision.data.wish, rel.data.revision.data.lesson, rel.data.revision.data.tasks.length], ["open", "Aufgabe 2 als Lückentext.", LID, 6]);
  assert.equal((await run(() => RV.routeRevisionRelease(req(c, "/x", "POST", { data: snap() }), id))).data.already, true);
  assert.ok(!(await tool(c, "get_feibeitsblatt_revision", { revision_id: id })).isError);
  assert.ok((await tool(c, "get_lesson", { lesson_id: LID })).text.includes("freigegeben, noch ohne Vorschlag"));
  assert.equal((await run(() => RV.routeRevisionRelease(req(c, "/x", "POST", { data: snap() }), "0".repeat(16)))).status, 404);
});

test("Sitzungsseite und Seite „Blatt ändern“: offene Änderungen je verknüpftem Blatt, Überarbeitung nach Art, erledigt mit neuem Titel", async () => {
  const c = await setup(), db = c.db.raw;
  const check = (await run(() => RV.routeRevisionCreate(req(c, "/x", "POST", { data: R.revSnapshot(SHEET, CK, SOL, 8) })))).data.revision;
  c.now += 1000;
  const ed = (await run(() => RV.routeRevisionCreate(req(c, "/x", "POST", { data: snap("Aufgabe 2 streichen.") })))).data.revision;
  const forMode = async (m) => (await run(() => RV.routeRevisionForCode(req(c, "/x" + (m ? "?mode=" + m : "")), "K7QM4X"))).data.revision;
  assert.equal((await forMode("")).id, ed.id, "ohne Art: die jüngste");
  assert.equal((await forMode("check")).id, check.id, "Checkliste und Musterlösungen: nur diese Art");
  assert.equal((await forMode("edit")).id, ed.id);
  // Liste für die Sitzung: je Blatt die jüngste offene Änderung (ein Wunsch aus dem Planungschat ersetzt die freigegebene nicht – beide offen, die jüngste zählt)
  db.prepare("INSERT INTO fb_sheets(lesson_id, code, title, created_at) VALUES(?, 'A2B3C4', 'Anderes Blatt', 2)").run(LID);
  c.now += 1000;
  const rq = await tool(c, "request_feibeitsblatt_edit", { lesson_id: LID, code: "A2B3C4", wunsch: "Tabelle statt Textfeld." });
  const list = (await run(() => RV.routeLessonRevisions(req(c, "/x"), LID))).data.revisions;
  assert.deepEqual(list.map((x) => [x.code, x.status, x.wish, x.title]), [["A2B3C4", "requested", "Tabelle statt Textfeld.", "Anderes Blatt"], ["K7QM4X", "open", "Aufgabe 2 streichen.", "Wahlen (Sitzung)"]]);
  assert.equal(list[0].id, rq.data.revision_id);
  assert.equal((await run(() => RV.routeLessonRevisions(req(c, "/x", "GET", undefined, ""), LID))).status, 401);
  assert.deepEqual((await run(() => RV.routeLessonRevisions(req(c, "/x"), "b".repeat(16)))).data.revisions, [], "andere Sitzung: nichts");
  // erledigt mit dem Titel der veröffentlichten Fassung → gilt auch in der Sitzung (nur der Titel dieses Blattes); ohne Rumpf wie bisher
  assert.equal((await run(() => RV.routeRevisionDone(req(c, "/x", "POST", { title: "  Wahlen\n2026 " }), ed.id))).status, 200);
  assert.deepEqual(db.prepare("SELECT code, title FROM fb_sheets ORDER BY code").all().map((r) => [r.code, r.title]), [["A2B3C4", "Anderes Blatt"], ["K7QM4X", "Wahlen 2026"]]);
  assert.equal((await run(() => RV.routeRevisionDone(req(c, "/x", "POST"), check.id))).status, 200);
  assert.equal(db.prepare("SELECT title FROM fb_sheets WHERE code='K7QM4X'").get().title, "Wahlen 2026");
  assert.deepEqual((await run(() => RV.routeLessonRevisions(req(c, "/x"), LID))).data.revisions.map((x) => x.code), ["A2B3C4"], "erledigte zählen nicht");
  assert.ok(src("worker/index.js").includes('["GET", "/api/teacher/lessons/" + ID + "/fb-revisions", RV.routeLessonRevisions]'));
});

test("Browser (Quelltext): Veröffentlichen mit Sperre, Lebenszeichen, Uploads unter task 0, Freigabe bei Fehlern; Seite und Sitzungsseite", () => {
  const e = src("public/fbedit.js"), c = src("public/fbclient.js"), p = src("public/fbrevise.js"), s = src("public/session.js");
  for (const x of ["if (sheet.version !== d.sv) throw new EditError(EDIT_CHANGED, \"edit_changed\")", "await fb.editStart(code, token, d.sv);", "await fb.editStart(code, token, d.sv, true);",
    "setInterval(() => { fb.editStart(code, token, d.sv)", "EDIT_HEARTBEAT_MS = 30000", "task: 0, edit: token", "fb.publishSheet(code, { token, version: d.sv, title: body.title, tasks: body.tasks })",
    "if (!published) fb.editCancel(code, token).catch(() => {});", "window.addEventListener(\"pagehide\", release)", "fb.checklistSave(code, true, opt.ck.tasks, opt.grade, \"claude\", v)",
    "fb.solutionSave(code, true, opt.sol.part, \"claude\", v)", "/release\", { body: { data } }", "/done\", { body: { title: out.title } }", "„Frühere Antworten“"]) assert.ok(e.includes(x), x);
  // vor der Sperre vorbereitet (ein Fehler beim Vorbereiten sperrt nichts)
  assert.ok(e.indexOf("prepareImage(blob, f.name)") < e.indexOf("const token = newEditToken()"));
  for (const x of ["editStart(code, token, version, force = false)", "editCancel(code, token, keepalive = false)", "publishSheet(code, body)", "...(keepalive ? { keepalive: true } : {})", "sheetVersion"]) assert.ok(c.includes(x), x);
  for (const x of ["fbRevisePage(rawCode, mode = \"check\")", "\"?mode=\" + (edit ? \"edit\" : \"check\")", "editSections(editCtx)", "fbEditHref(code)"]) assert.ok(p.includes(x), x);
  for (const x of ["/fb-revisions\")", "E.releaseRevision(fb, rv, gradeInfo(L().klass).stufe)", "\"Blatt für Claude freigeben\"", "\"Mit Claude ändern\"", "fbEditLine(s)"]) assert.ok(s.includes(x), x);
});

test("Checkliste der Argumentationswippe (fbcheck.js): höchstens 5 eigene Punkte, ohne Musterlösung", () => {
  const f = src("public/fbcheck.js");
  for (const s of ['const CK_TYPES = ["text", "table", "photo", "wippe"]', 'const SOL_TYPES = ["text", "table", "photo"]', "FB_WIPPE.ownPoints", "export const FB_CK_WIPPE"]) assert.ok(f.includes(s), s);
  assert.equal(R.revCkMax("wippe"), 5); assert.equal(R.revSolType("wippe"), false); assert.equal(R.revCheckType("wippe"), true); assert.equal(R.revNeedsPoints("wippe"), false);
});
