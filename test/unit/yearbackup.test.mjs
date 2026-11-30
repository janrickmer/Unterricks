// „Bisheriges Schuljahr sichern und löschen“ (Nachtrag 55, public/yearbackup.js): reine Hilfen (Schuljahre, Vorauswahl, Ordner- und Dateinamen,
// „Lies mich.txt“), der Aufbau der ZIP-Datei (backup.js, share.js und sessionio.js sind Attrappen: globalThis.__yb) und der Ablauf in der
// DOM-Nachbildung (fake-dom.mjs): Schuljahr wählen → Passwort → Sicherung (abbrechbar) → erst nach dem Herunterladen „Jetzt löschen?“ → Löschen mit
// dem Stand (mark) aus der Übersicht → Aufräumrunden. Frei erfundene Inhalte.
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { readFileSync } from "node:fs";
const { installDom, stubs } = await import("./fake-dom.mjs");
register(stubs);
const FAKES = {
  "/public/backup.js": "export const buildUnitZip = (...a) => globalThis.__yb.unit(...a); export const dropPending = async (id) => { globalThis.__yb.dropped.push(id); };",
  "/public/share.js": "export const buildShareZip = (...a) => globalThis.__yb.share(...a);",
  "/public/sessionio.js": "export const buildSessionZip = (...a) => globalThis.__yb.session(...a); export const retry = (fn) => fn();",
};
const urls = Object.fromEntries(Object.entries(FAKES).map(([k, v]) => [k, "data:text/javascript," + encodeURIComponent(v)]));
register("data:text/javascript," + encodeURIComponent("const U = " + JSON.stringify(urls) +
  "; export async function resolve(s, c, n) { const r = await n(s, c); for (const k of Object.keys(U)) if (r.url.endsWith(k)) return { url: U[k], shortCircuit: true }; return r; }"));
const D = installDom({ hash: "#/lk/einstellungen" });
const Y = await import("../../public/yearbackup.js");
const { readZip, ZipBlob } = await import("../../public/zip.js");
const { ApiError } = await import("../../public/ui.js");
const { deriveLogin } = await import("../../public/fblink.js");

const te = new TextEncoder(), td = new TextDecoder();
const until = async (fn, ms = 4000) => { for (let i = 0; i < ms / 5; i++) { if (fn()) return true; await D.sleep(5); } return false; };
const btn = (t, root = document) => [...root.querySelectorAll("button")].find((b) => b.textContent.trim() === t);
const modalOf = (title) => [...document.querySelectorAll(".modal")].find((m) => m.getAttribute("aria-label") === title);
const anyModal = () => document.querySelector(".modal");
const clean = () => { const app = document.getElementById("app"); while (app.firstChild) app.firstChild.remove(); for (const m of document.querySelectorAll(".modal-back")) m.remove(); globalThis.__leave(); };

/* ---------- reine Hilfen ---------- */
test("Schuljahre: Kennung, Anzeige, Auswahlliste (nur mit Einträgen, älteste zuerst) und Einträge ohne Termin", () => {
  assert.equal(Y.yearKey("2026/27"), "2026-27");
  assert.equal(Y.yearKey("2026-27"), "2026-27");
  assert.equal(Y.yearKey(" 1999/00 "), "1999-00");
  for (const bad of ["2026/28", "2026", "26/27", "x", null, undefined, "2026-27/../x"]) assert.equal(Y.yearKey(bad), null, String(bad));
  assert.equal(Y.yearText("2026-27"), "2026/27");
  assert.equal(Y.yearText("kaputt"), "");
  const list = Y.yearOptions({ years: [{ label: "2026/27", from: "egal", units: 2, lessons: 7, later: 1 }, { label: "2025-26", units: 8, lessons: 64 }, { label: "2027/28", units: 0, lessons: 0 },
    { label: "kaputt", units: 3, lessons: 3 }, { label: "2024/25", units: -1, lessons: 1.5 }, { label: "2023/24", units: 0, lessons: 2 }] });
  assert.deepEqual(list, [
    { key: "2023-24", text: "2023/24", from: "2023-08-01", to: "2024-07-31", units: 0, lessons: 2, later: 0 },
    { key: "2025-26", text: "2025/26", from: "2025-08-01", to: "2026-07-31", units: 8, lessons: 64, later: 0 },
    { key: "2026-27", text: "2026/27", from: "2026-08-01", to: "2027-07-31", units: 2, lessons: 7, later: 1 }]);
  assert.deepEqual(Y.yearOptions(null), []);
  assert.deepEqual(Y.yearOptions({ years: "x" }), []);
  assert.deepEqual(Y.undatedOf({ undated: { units: 1, lessons: 3 } }), { units: 1, lessons: 3 });
  assert.deepEqual(Y.undatedOf({}), { units: 0, lessons: 0 });
});

test("Vorauswahl: das zuletzt begonnene Schuljahr mit Einträgen (am 29.11.2026 also 2026/27); Beschriftungen mit laufendem und künftigem Schuljahr", () => {
  const list = Y.yearOptions({ years: [{ label: "2025/26", units: 8, lessons: 64 }, { label: "2026/27", units: 1, lessons: 1 }, { label: "2027/28", units: 1, lessons: 4 }] });
  assert.equal(Y.defaultYear(list, "2026-11-29"), "2026-27");
  assert.equal(Y.defaultYear(list, "2026-08-01"), "2026-27", "am 1. August hat das neue Schuljahr begonnen");
  assert.equal(Y.defaultYear(list, "2026-07-31"), "2025-26");
  assert.equal(Y.defaultYear(list.filter((y) => y.key !== "2026-27"), "2026-11-29"), "2025-26", "ohne Einträge im laufenden Schuljahr: das davor");
  assert.equal(Y.defaultYear(list.filter((y) => y.key === "2027-28"), "2026-11-29"), null, "noch keines begonnen: keine Vorauswahl");
  assert.equal(Y.optionText(list[0], "2026-11-29"), "2025/26 – 8 Einheiten, 64 Sitzungen");
  assert.equal(Y.optionText(list[1], "2026-11-29"), "2026/27 – 1 Einheit, 1 Sitzung (laufendes Schuljahr)");
  assert.equal(Y.optionText(list[2], "2026-11-29"), "2027/28 – 1 Einheit, 4 Sitzungen (beginnt am 01.08.2027)");
  assert.equal(Y.countText(0, 2), "0 Einheiten, 2 Sitzungen");
});

test("Ordner- und Dateinamen: wie backup.js/unitfile.js (Fach bzw. Grundschule, Klasse bzw. Kurzname des Kurses), eindeutig lesbar und ohne verbotene Zeichen", () => {
  assert.equal(Y.yearZipName("2026-27", "2026-11-29"), "Unterricks - Schuljahr 2026-27 - Sicherung - 2026-11-29.zip");
  assert.equal(Y.RELOAD_DIR, "1 - Wieder in Unterricks laden");
  assert.equal(Y.SHARE_DIR, "2 - Zum Teilen mit Kolleg-innen");
  const u = { subject: "powi", klass: "8B", title: "Wahlen" }, g = { subject: "gs", klass: "gs1a2b3c4d", title: "Josef" };
  assert.equal(Y.reloadUnitPath(u), "1 - Wieder in Unterricks laden/Politik und Wirtschaft/8B - Wahlen.zip");
  assert.equal(Y.reloadUnitPath(g, "Religion 2ab"), "1 - Wieder in Unterricks laden/Grundschule/Religion 2ab - Josef.zip");
  assert.equal(Y.shareUnitPath(u), "2 - Zum Teilen mit Kolleg-innen/Politik und Wirtschaft/Unterrichtseinheit - PoWi - Jg. 8 - Wahlen - zum Teilen.zip");
  assert.equal(Y.shareUnitPath(g, "Religion 2ab"), "2 - Zum Teilen mit Kolleg-innen/Grundschule/Unterrichtseinheit - Grundschule - Religion 2ab - Josef - zum Teilen.zip");
  assert.equal(Y.looseDir("powi", "8B"), "1 - Wieder in Unterricks laden/Politik und Wirtschaft/8B - Sitzungen ohne Einheit");
  assert.equal(Y.looseDir("gs", "gs1a2b3c4d", "Religion 2ab"), "1 - Wieder in Unterricks laden/Grundschule/Religion 2ab - Sitzungen ohne Einheit");
  assert.equal(Y.looseSessionName({ date: "2026-11-12", title: "Wer kontrolliert wen?" }), "Unterrickssitzung - 2026-11-12 - Wer kontrolliert wen.zip");
  assert.equal(Y.looseSessionName({ date: null, title: "" }), "Unterrickssitzung - ohne Datum.zip");
  assert.equal(Y.looseSessionName({ date: "2026-11-12", title: "a/b: c*d" }), "Unterrickssitzung - 2026-11-12 - a b c d.zip");
  const long = Y.looseSessionName({ date: "2026-11-12", title: "Warum die Gewaltenteilung in der Demokratie so wichtig ist und bleibt." });
  assert.equal(long, "Unterrickssitzung - 2026-11-12 - Warum die Gewaltenteilung in der.zip", "an einer Wortgrenze gekürzt, ohne Punkt am Ende");
  // lange Titel: der Pfad bleibt kurz genug für Windows (unter dem entpackten Ordner der Sicherung)
  const t = "Ein sehr langer Titel einer Unterrichtseinheit über Wirtschaftspolitik in der Sozialen Marktwirtschaft und ihre Grenzen";
  for (const p of [Y.reloadUnitPath({ subject: "evrel", klass: "10-K", title: t }), Y.shareUnitPath({ subject: "evrel", klass: "10-K", title: t })])
    assert.ok((Y.yearZipName("2026-27", "2026-11-29").replace(/\.zip$/, "") + "/" + p).length < 200, p);
});

test("Hinweise zum Teilen und „Lies mich.txt“: Aufbau, wieder laden, Grundschule nur mit Grundschul-Inhalten, fehlende Dateien und Hinweise", () => {
  assert.deepEqual(Y.shareGaps({ noText: [2, 5], missing: 3 }), [
    "Zu Sitzung 2, 5 fehlt der Absatz unter dem Leupold-Schema (was passiert, zentrale Kompetenz, Ziel) – dort steht nur, was schon da ist, und der grobe Ablauf.",
    "3 Stunden sind noch nicht geplant – „Fehlende Sitzungen.pdf“ nennt Stundenfrage und groben Ablauf."]);
  assert.deepEqual(Y.shareGaps({ noText: [], missing: 1 }), ["1 Stunde ist noch nicht geplant – „Fehlende Sitzungen.pdf“ nennt Stundenfrage und groben Ablauf."]);
  assert.deepEqual(Y.shareGaps({}), []);
  const t = Y.yearReadme({ text: "2026/27", when: "29.11.2026", counts: { units: 2, lessons: 7, loose: 2 }, gsExample: "1 - Wieder in Unterricks laden/Grundschule/Religion 2ab - Josef.zip",
    notes: ["Hinweis A"], missing: ["Fehlt B"], share: ["Teilen C"] });
  const lines = t.split("\r\n");
  assert.ok(!/[^\r]\n/.test(t), "Zeilenenden \\r\\n");
  assert.equal(lines[0], "Sicherung des Schuljahres 2026/27 aus Unterricks vom 29.11.2026.");
  assert.ok(lines.includes("Inhalt: 2 Unterrichtseinheiten und 7 Sitzungen (davon 2 Sitzungen ohne Einheit)."));
  for (const s of ["„1 - Wieder in Unterricks laden“", "„2 - Zum Teilen mit Kolleg-innen“", "„Einheit als Datei herunterladen“", "„Unterrichtseinheit mit KollegInnen teilen“",
    "„Einheit aus Datei laden“", "„Sitzung aus Datei laden“", "nicht entpacken", "Sitzungen ohne Einheit", "Religion 2ab - Josef.zip", "Elternlinks"]) assert.ok(t.includes(s), s);
  assert.ok(lines.includes("Grundschule:"), "Abschnitt zur Grundschule");
  const at = (h) => lines.indexOf(h);
  assert.equal(lines[at("Diese Dateien fehlen in der Sicherung:") + 1], "- Fehlt B");
  assert.equal(lines[at("Hinweise zur Sicherung:") + 1], "- Hinweis A");
  assert.equal(lines[at("Hinweise zu den Ordnern zum Teilen (vor dem Weitergeben prüfen):") + 1], "- Teilen C");
  const plain = Y.yearReadme({ text: "2025/26", when: "31.07.2026", counts: { units: 1, lessons: 1, loose: 0 } });
  assert.ok(plain.includes("Inhalt: 1 Unterrichtseinheit und 1 Sitzung.\r\n"));
  for (const s of ["Grundschule:", "Diese Dateien fehlen in der Sicherung:", "Hinweise zur Sicherung:", "Hinweise zu den Ordnern zum Teilen (vor dem Weitergeben prüfen):"]) assert.ok(!plain.split("\r\n").includes(s), s);
});

/* ---------- Server- und Baustein-Attrappen ---------- */
const U1 = "a".repeat(16), U2 = "b".repeat(16), GS = "gs1a2b3c4d";
const L = (id, unitId, date, title, subject = "powi", klass = "8B") => ({ id, subject, klass, title, date, unitId, unitRow: unitId ? "r" + id : null, createdAt: 1 });
const LESSONS = [L("1".repeat(16), U1, "2026-09-01", "Eins"), L("2".repeat(16), U1, "2026-09-08", "Zwei"), L("3".repeat(16), U1, "2027-08-30", "Drei"),
  L("4".repeat(16), U2, "2026-10-01", "Advent?", "gs", GS), L("5".repeat(16), U2, "2026-10-08", "Krippe", "gs", GS),
  L("6".repeat(16), null, "2026-12-01", "Debatte"), L("7".repeat(16), null, "2027-01-10", "Sterne", "gs", GS)];
const INDEX = { ok: true, mark: "m1", gsCourses: [{ id: GS, short: "Religion 2ab", label: "Religion 2ab (Jg. 2)" }], totals: { units: 2, lessons: 7 },
  units: [{ id: U2, subject: "gs", klass: GS, title: "Josef", params: {} }, { id: U1, subject: "powi", klass: "8B", title: "Wahlen", params: { start: "2026-09-01" } }], lessons: LESSONS };
const SALT = "AAAAAAAAAAAAAAAAAAAAAA", PW = "Mein-geheimes-Passwort";
const AUTH = (await deriveLogin(PW, SALT, 1000)).authKey;

function server(o = {}) {
  const s = { calls: [], deleted: null, pending: o.pending ?? 2, years: o.years || { ok: true, years: [{ label: "2025/26", key: "2025-26", units: 8, lessons: 64, later: 0 }, { label: "2026/27", key: "2026-27", units: 2, lessons: 7, later: 1 }], undated: { units: 1, lessons: 3 } } };
  globalThis.__tapi = async (method, path, opt = {}) => {
    s.calls.push(method + " " + path + (opt.body ? " " + JSON.stringify(opt.body) : ""));
    if (method === "GET" && path === "/api/teacher/schoolyears") return s.years;
    if (method === "GET" && path === "/api/teacher/schoolyears/2026-27/index") return INDEX;
    let m;
    if (method === "GET" && (m = /^\/api\/teacher\/units\/(\w+)$/.exec(path))) { const u = INDEX.units.find((x) => x.id === m[1]); return { ok: true, unit: { ...u, rows: [], lessons: LESSONS.filter((l) => l.unitId === u.id) } }; }
    if (method === "GET" && (m = /^\/api\/teacher\/lessons\/(\w+)\?full=1$/.exec(path))) return { ok: true, lesson: LESSONS.find((l) => l.id === m[1]) };
    if (method === "GET" && path === "/api/teacher/me") return { ok: true, username: "lehrkraft" };
    if (method === "POST" && path === "/api/teacher/verify-password") { if (opt.body.authKey !== AUTH) throw new ApiError("Das Passwort ist falsch.", 401, { code: "bad_password" }); return { ok: true }; }
    if (method === "POST" && path === "/api/teacher/schoolyears/2026-27/delete") { if (o.deleteError) throw o.deleteError; s.deleted = opt.body; return { ok: true, deleted: { units: 2, lessons: 7 }, pending: s.pending }; }
    if (method === "POST" && path === "/api/teacher/reset/cleanup") { s.pending = Math.max(0, s.pending - 1); return { ok: true, pending: s.pending }; }
    throw new Error("unerwartet " + method + " " + path);
  };
  return s;
}
/* Bausteine: Einheitsdatei, Ordner zum Teilen (Grundschule scheitert), Sitzungsdatei */
function builders(o = {}) {
  const b = { unitOpts: [], sessionOpts: [], dropped: [] };
  globalThis.__yb = {
    dropped: b.dropped,
    unit: async (full, opts) => { b.unitOpts.push({ id: full.id, full: opts.full, n: full.lessons.length }); if (o.hold) await o.hold; if (o.unitError) throw o.unitError;
      return { blob: new Blob([te.encode("einheit-" + full.id)]), name: "x.zip", sessions: full.lessons.length, notes: ["01 - 01.09.2026 - Eins: Feibeitsblatt „X“: nur der Code"], missing: full.id === U1 ? ["02 - 08.09.2026 - Zwei: „Bild.pdf“: Fehler 404"] : [] }; },
    share: async (full) => { if (full.subject === "gs") throw new Error("Präsentation kaputt");
      return { blob: new Blob([te.encode("teilen-" + full.id)]), name: "y.zip", sessions: 2, missing: 1, noText: [2], notes: ["Sitzung 1: Zu dieser Sitzung gibt es keine Präsentation."] }; },
    session: async (detail, opts) => { b.sessionOpts.push({ id: detail.lesson.id, full: opts.full, fileName: opts.fileName });
      return { name: opts.fileName, bytes: te.encode("sitzung-" + detail.lesson.id), files: 0, notes: [], missing: detail.lesson.subject === "gs" ? ["„Karte.pdf“: Fehler 404"] : [] }; },
  };
  return b;
}

test("Sicherung: beide Ordner je Einheit (Fach vor Grundschule), Sitzungen ohne Einheit je Lerngruppe, „Lies mich.txt“; Einheitsdatei mit Archiv (full), Teilen darf scheitern", async () => {
  server(); const b = builders();
  const steps = [], prog = [];
  const r = await Y.buildYearZip("2026-27", { today: "2026-11-29", onStep: (m) => steps.push(m), onProgress: (d, n) => prog.push([d, n]) });
  const entries = await readZip(new Uint8Array(await r.blob.arrayBuffer()));
  assert.deepEqual(entries.map((e) => e.name), [
    "1 - Wieder in Unterricks laden/Politik und Wirtschaft/8B - Wahlen.zip",
    "2 - Zum Teilen mit Kolleg-innen/Politik und Wirtschaft/Unterrichtseinheit - PoWi - Jg. 8 - Wahlen - zum Teilen.zip",
    "1 - Wieder in Unterricks laden/Grundschule/Religion 2ab - Josef.zip",
    "1 - Wieder in Unterricks laden/Politik und Wirtschaft/8B - Sitzungen ohne Einheit/Unterrickssitzung - 2026-12-01 - Debatte.zip",
    "1 - Wieder in Unterricks laden/Grundschule/Religion 2ab - Sitzungen ohne Einheit/Unterrickssitzung - 2027-01-10 - Sterne.zip",
    "Lies mich.txt"]);
  const byName = new Map(entries.map((e) => [e.name, td.decode(e.data)]));
  assert.equal(byName.get(entries[0].name), "einheit-" + U1, "genau die Datei von „Einheit als Datei herunterladen“");
  assert.equal(byName.get(entries[1].name), "teilen-" + U1, "genau die Datei von „… mit KollegInnen teilen“");
  assert.equal(byName.get(entries[2].name), "einheit-" + U2);
  assert.equal(byName.get(entries[3].name), "sitzung-" + "6".repeat(16));
  assert.equal(r.name, "Unterricks - Schuljahr 2026-27 - Sicherung - 2026-11-29.zip");
  assert.deepEqual(r.counts, { units: 2, lessons: 7, loose: 2 });
  assert.equal(r.mark, "m1");
  assert.deepEqual(r.unitIds.sort(), [U1, U2].sort());
  // die Einheiten samt aller Sitzungen (auch der ins nächste Schuljahr gefallenen) – mit dem Archiv vertretener Sitzungen; Sitzungsdateien ebenso
  assert.deepEqual(b.unitOpts, [{ id: U1, full: true, n: 3 }, { id: U2, full: true, n: 2 }]);
  assert.deepEqual(b.sessionOpts.map((x) => [x.id, x.full, x.fileName]), [["6".repeat(16), true, "Unterrickssitzung - 2026-12-01 - Debatte.zip"], ["7".repeat(16), true, "Unterrickssitzung - 2027-01-10 - Sterne.zip"]]);
  assert.deepEqual(r.missing, ["Politik und Wirtschaft · 8B - Wahlen: 02 - 08.09.2026 - Zwei: „Bild.pdf“: Fehler 404",
    "Grundschule · Religion 2ab - Sitzungen ohne Einheit · Unterrickssitzung - 2027-01-10 - Sterne.zip: „Karte.pdf“: Fehler 404"]);
  assert.ok(r.notes.includes("Grundschule · Religion 2ab - Josef: 01 - 01.09.2026 - Eins: Feibeitsblatt „X“: nur der Code"));
  assert.ok(r.share.some((x) => x.startsWith("Grundschule · Religion 2ab - Josef: Die Datei zum Teilen ließ sich nicht erstellen (Präsentation kaputt).")), "gescheitertes Teilen nur als Hinweis");
  assert.ok(r.share.includes("Politik und Wirtschaft · 8B - Wahlen: Zu Sitzung 2 fehlt der Absatz unter dem Leupold-Schema (was passiert, zentrale Kompetenz, Ziel) – dort steht nur, was schon da ist, und der grobe Ablauf."));
  const readme = byName.get("Lies mich.txt");
  assert.ok(readme.startsWith("Sicherung des Schuljahres 2026/27 aus Unterricks vom 29.11.2026."));
  for (const x of [...r.missing, ...r.notes, ...r.share]) assert.ok(readme.includes("- " + x), x);
  assert.ok(readme.includes("„1 - Wieder in Unterricks laden/Grundschule/Religion 2ab - Josef.zip“"), "Beispiel der Grundschule");
  assert.deepEqual(prog.at(-1), [prog.at(-1)[1], 2 * 4 + 2 * 3 + 2], "Fortschritt bis zum Ende (je Einheit zweimal 1 + Sitzungen, je Sitzung ohne Einheit 1)");
  assert.ok(steps.some((m) => m.startsWith("Einheit 1 von 2 (Politik und Wirtschaft) · Wieder laden")) || steps.includes("Einheit 1 von 2 (Politik und Wirtschaft) …"));
});

test("Sicherung: Abbrechen wirkt sofort; eine Einheitsdatei, die sich nicht erstellen lässt, bricht ab (sonst fehlte eine Einheit, die danach gelöscht würde)", async () => {
  server(); builders();
  let n = 0;
  await assert.rejects(Y.buildYearZip("2026-27", { today: "2026-11-29", onProgress: () => {}, cancelled: () => ++n > 4 }), (e) => e.cancelled === true);
  builders({ unitError: new Error("„Folien.pdf“ ließ sich nicht laden (Fehler 404).") });
  await assert.rejects(Y.buildYearZip("2026-27", { today: "2026-11-29" }), (e) => !e.cancelled && e.message === "„8B - Wahlen“ (Politik und Wirtschaft) ließ sich nicht sichern – „Folien.pdf“ ließ sich nicht laden (Fehler 404).");
  const s = server(); s.years = null;
  const empty = { ...INDEX, units: [], lessons: [] };
  globalThis.__tapi = async (m, p) => (p.endsWith("/index") ? empty : null);
  await assert.rejects(Y.buildYearZip("2026-27", { today: "2026-11-29" }), /Im Schuljahr 2026\/27 gibt es keine Unterrichtseinheiten und Sitzungen \(mehr\)\./);
});

test("Sicherung (iPad-Speicher): Einheits- und Teilen-Dateien werden nie ganz gelesen – nur in Stücken für die Prüfsumme, der Blob selbst kommt in die ZIP-Datei", async () => {
  server(); const b = builders();
  // ein Blob, der zählt, wie oft er ganz gelesen wird (slice liefert einen gewöhnlichen Blob – das Lesen in Stücken zählt nicht)
  let whole = 0;
  class Counted extends Blob { arrayBuffer() { whole++; return super.arrayBuffer(); } bytes() { whole++; return super.bytes(); } stream() { whole++; return super.stream(); } text() { whole++; return super.text(); } }
  const made = new Set(), wrap = (fn) => async (...a) => { const r = await fn(...a); const blob = new Counted([await r.blob.arrayBuffer()]); made.add(blob); return { ...r, blob }; };
  globalThis.__yb.unit = wrap(globalThis.__yb.unit); globalThis.__yb.share = wrap(globalThis.__yb.share);
  const seen = [], add = ZipBlob.prototype.addBlob;
  ZipBlob.prototype.addBlob = function (name, blob, ...rest) { seen.push(blob); return add.call(this, name, blob, ...rest); };
  try {
    const r = await Y.buildYearZip("2026-27", { today: "2026-11-29" });
    assert.equal(whole, 0, "keine Einheits- oder Teilen-Datei ganz im Arbeitsspeicher");
    assert.equal(seen.length, 3, "Wahlen (wieder laden, teilen) und Josef (wieder laden; Teilen scheitert)");
    assert.ok(seen.every((x) => made.has(x)), "genau die Blobs der Bausteine – keine Kopie");
    const entries = await readZip(new Uint8Array(await r.blob.arrayBuffer()));   // prüft auch die Prüfsummen
    assert.deepEqual(entries.slice(0, 3).map((e) => td.decode(e.data)), ["einheit-" + U1, "teilen-" + U1, "einheit-" + U2]);
    assert.deepEqual(b.unitOpts.map((x) => x.id), [U1, U2]);
  } finally { ZipBlob.prototype.addBlob = add; }
});

/* ---------- Ablauf in der Oberfläche ---------- */
function setup(o = {}) {
  const s = server(o), b = builders(o);
  const realFetch = globalThis.fetch, realUrl = URL.createObjectURL, blobs = [];
  globalThis.fetch = async (url, init) => {
    s.calls.push("fetch " + url + " " + init.body);
    return new Response(JSON.stringify({ ok: true, salt: SALT, iterations: 1000 }), { status: 200, headers: { "content-type": "application/json" } });
  };
  URL.createObjectURL = (x) => { blobs.push(x); return "blob:x"; };
  const card = Y.yearCard({ today: "2026-11-29" });
  document.getElementById("app").append(card);
  const start = card.querySelector("#yb-start"), status = card.querySelector(".yb-status");
  return { s, b, blobs, card, start, status, restore: () => { globalThis.fetch = realFetch; URL.createObjectURL = realUrl; clean(); } };
}
/* bis zur Rückfrage „Jetzt löschen?“: Schuljahr (vorausgewählt) → Passwort → Sicherung */
async function toConfirm(x) {
  D.userClick(x.start);
  assert.ok(await until(() => modalOf(Y.YEAR_LABEL)));
  D.userClick(btn("Weiter", modalOf(Y.YEAR_LABEL)));
  assert.ok(await until(() => modalOf("Schuljahr 2026/27: Passwort bestätigen")));
  const pw = document.getElementById("yb-pw"); pw.value = PW;
  D.userClick(btn("Weiter", modalOf("Schuljahr 2026/27: Passwort bestätigen")));
  assert.ok(await until(() => modalOf("Sicherung heruntergeladen – Schuljahr 2026/27 jetzt löschen?")));
}
const CONFIRM = "Sicherung heruntergeladen – Schuljahr 2026/27 jetzt löschen?";

test("Ablauf: Schuljahr vorausgewählt (Fokus darauf), Passwort, Sicherung herunterladen – gelöscht wird erst nach dem Kästchen; dann mit mark, Aufräumrunden, Fokus bleibt", async () => {
  const x = setup();
  try {
    assert.equal(x.card.querySelector("h2").textContent, "Bisheriges Schuljahr sichern und löschen");
    assert.ok(x.card.textContent.includes("„1 - Wieder in Unterricks laden“") && x.card.textContent.includes("„2 - Zum Teilen mit Kolleg-innen“"));
    assert.ok(x.card.classList.contains("dangerzone"));
    D.userClick(x.start);
    assert.ok(await until(() => modalOf(Y.YEAR_LABEL)));
    const dlg = modalOf(Y.YEAR_LABEL);
    assert.deepEqual([...dlg.querySelectorAll(".yb-year")].map((l) => l.textContent), ["2025/26 – 8 Einheiten, 64 Sitzungen", "2026/27 – 2 Einheiten, 7 Sitzungen (laufendes Schuljahr)"]);
    assert.equal(dlg.querySelector("legend").textContent, "Schuljahr");
    assert.equal(document.getElementById("yb-y-2026-27").checked, true, "vorausgewählt: das zuletzt begonnene Schuljahr mit Einträgen");
    assert.equal(document.getElementById("yb-y-2025-26").checked, false);
    assert.equal(document.activeElement.id, "yb-y-2026-27", "der Fokus steht auf der Vorauswahl");
    await D.sleep(40);
    assert.equal(document.activeElement.id, "yb-y-2026-27", "… auch nach dem ersten Halt des Dialogs");
    assert.ok(dlg.textContent.includes("Ohne Termin: 1 Einheit, 3 Sitzungen – sie gehören zu keinem Schuljahr und bleiben, wie sie sind."));
    D.press("Enter");   // Enter auf dem Schuljahr = „Weiter“
    assert.ok(await until(() => modalOf("Schuljahr 2026/27: Passwort bestätigen")));
    assert.ok(await until(() => document.activeElement.id === "yb-pw"), "der Fokus steht im Passwortfeld");
    const pwDlg = modalOf("Schuljahr 2026/27: Passwort bestätigen");
    assert.ok(pwDlg.textContent.includes("Gesichert und danach gelöscht werden 2 Unterrichtseinheiten und 7 Sitzungen des Schuljahres 2026/27."));
    // leer: keine Anfrage
    D.userClick(btn("Weiter", pwDlg));
    assert.equal(pwDlg.querySelector(".err").textContent, "Bitte geben Sie Ihr Unterricks-Passwort ein.");
    assert.equal(document.activeElement.id, "yb-pw");
    assert.ok(!x.s.calls.some((c) => c.includes("verify-password")));
    // falsch: Meldung, Fokus im Feld
    document.getElementById("yb-pw").value = "falsch";
    D.userClick(btn("Weiter", pwDlg));
    assert.ok(await until(() => pwDlg.querySelector(".err").textContent === "Das Passwort ist falsch."));
    assert.equal(document.activeElement.id, "yb-pw");
    assert.ok(!x.s.calls.some((c) => c.includes("/index")), "vor dem richtigen Passwort wird nichts gesichert");
    document.getElementById("yb-pw").value = PW;
    D.press("Enter");
    assert.ok(await until(() => modalOf(CONFIRM)));
    assert.ok(x.s.calls.includes("fetch /api/teacher/salt " + JSON.stringify({ username: "lehrkraft" })));
    assert.equal(x.blobs.length, 1, "die Sicherung ist heruntergeladen");
    const entries = await readZip(new Uint8Array(await x.blobs[0].arrayBuffer()));
    assert.ok(entries.some((e) => e.name === "Lies mich.txt"));
    assert.equal(x.s.deleted, null, "noch nichts gelöscht");
    const c = modalOf(CONFIRM);
    for (const t of ["Unterricks - Schuljahr 2026-27 - Sicherung - 2026-11-29.zip", "2 Einheiten, 7 Sitzungen", "Diese Dateien fehlen in der Sicherung – sie gingen beim Löschen verloren",
      "Das Schuljahr 2026/27 läuft noch: Auch seine noch kommenden Sitzungen werden gelöscht.", "Endgültig gelöscht werden 2 Unterrichtseinheiten und 7 Sitzungen des Schuljahres 2026/27.",
      "Darunter ist 1 Sitzung nach dem 31.07.2027: Sie gehört zu einer Einheit dieses Schuljahres und wird mit ihr gesichert und gelöscht.",
      "„Lies mich.txt“"]) assert.ok(c.textContent.includes(t), t);
    // erneut herunterladen
    D.userClick(btn("Sicherung erneut herunterladen", c));
    assert.equal(x.blobs.length, 2);
    // ohne Kästchen: nichts
    D.userClick(btn("Jetzt endgültig löschen", c));
    assert.equal(x.s.deleted, null);
    assert.equal(document.activeElement.id, "yb-ok");
    D.userClick(document.getElementById("yb-ok"));
    D.userClick(btn("Jetzt endgültig löschen", c));
    assert.ok(await until(() => x.status.dataset.state === "ok" && x.s.pending === 0));
    assert.deepEqual(x.s.deleted, { authKey: AUTH, mark: "m1" }, "mit dem Stand aus der Übersicht und dem geprüften Schlüssel");
    assert.equal(x.s.calls.filter((c) => c === "POST /api/teacher/reset/cleanup").length, 2, "Aufräumrunden, bis nichts mehr offen ist");
    assert.equal(x.status.textContent, "Das Schuljahr 2026/27 ist gelöscht: 2 Einheiten und 7 Sitzungen.");
    assert.deepEqual(x.b.dropped.sort(), [U1, U2].sort(), "gesicherte Sitzungen gelöschter Einheiten auf diesem Gerät verworfen");
    assert.ok(await until(() => document.activeElement === x.start, 500), "der Fokus bleibt auf dem Knopf" + " (" + document.activeElement.tagName + "#" + document.activeElement.id + ")");
    assert.equal(x.start.getAttribute("aria-disabled"), null);
    assert.equal(x.start.textContent, "Bisheriges Schuljahr sichern und löschen");
    assert.ok(!anyModal());
  } finally { x.restore(); }
});

test("409 „changed“: nichts gelöscht, Meldung „… neu erstellen“, keine Aufräumrunden", async () => {
  const x = setup({ deleteError: new ApiError("Seit der Sicherung hat sich an diesem Schuljahr etwas geändert (z. B. über Claude oder ein anderes Gerät). Es wurde nichts gelöscht.", 409, { code: "changed" }) });
  try {
    await toConfirm(x);
    D.userClick(document.getElementById("yb-ok"));
    D.userClick(btn("Jetzt endgültig löschen", modalOf(CONFIRM)));
    assert.ok(await until(() => x.status.dataset.state === "err"));
    assert.equal(x.status.textContent, "Seit der Sicherung hat sich an diesem Schuljahr etwas geändert (z. B. über Claude oder ein anderes Gerät). Es wurde nichts gelöscht. Bitte die Sicherung neu erstellen.");
    assert.ok(!x.s.calls.includes("POST /api/teacher/reset/cleanup"));
    assert.deepEqual(x.b.dropped, []);
    assert.ok(await until(() => document.activeElement === x.start, 500), "Fokus auf dem Knopf" + " (" + document.activeElement.tagName + "#" + document.activeElement.id + ")");
  } finally { x.restore(); }
});

test("Abbrechen: in der Rückfrage nichts gelöscht; während der Sicherung sofort abgebrochen (kein Download, keine Rückfrage); ohne Schuljahre nur ein Hinweis", async () => {
  let x = setup();
  try {
    await toConfirm(x);
    D.userClick(btn("Abbrechen – nichts löschen", modalOf(CONFIRM)));
    assert.ok(await until(() => x.status.textContent === "Die Sicherung des Schuljahres 2026/27 ist heruntergeladen – gelöscht wurde nichts."));
    assert.ok(!x.s.calls.some((c) => c.includes("/delete")));
    assert.ok(await until(() => document.activeElement === x.start, 500), "Fokus auf dem Knopf" + " (" + document.activeElement.tagName + "#" + document.activeElement.id + ")");
  } finally { x.restore(); }
  // während der Sicherung
  let release; const hold = new Promise((r) => { release = r; });
  x = setup({ hold });
  try {
    D.userClick(x.start);
    assert.ok(await until(() => modalOf(Y.YEAR_LABEL)));
    D.userClick(btn("Weiter", modalOf(Y.YEAR_LABEL)));
    assert.ok(await until(() => modalOf("Schuljahr 2026/27: Passwort bestätigen")));
    document.getElementById("yb-pw").value = PW;
    D.userClick(btn("Weiter", modalOf("Schuljahr 2026/27: Passwort bestätigen")));
    assert.ok(await until(() => modalOf("Sicherung des Schuljahres 2026/27 wird erstellt") && x.b.unitOpts.length === 1));
    const prog = modalOf("Sicherung des Schuljahres 2026/27 wird erstellt").querySelector("[role=progressbar]");
    assert.equal(prog.getAttribute("aria-valuenow"), "0");
    D.userClick(btn("Abbrechen", modalOf("Sicherung des Schuljahres 2026/27 wird erstellt")));
    assert.equal(x.status.textContent, "Die Sicherung wird abgebrochen …");
    release();
    assert.ok(await until(() => x.status.textContent === "Sicherung abgebrochen – es wurde nichts gelöscht."));
    assert.equal(x.blobs.length, 0, "nichts heruntergeladen");
    assert.ok(!modalOf(CONFIRM));
    assert.ok(!x.s.calls.some((c) => c.includes("/delete")));
    assert.equal(x.b.unitOpts.length, 1, "nach dem Abbrechen keine weitere Einheit");
  } finally { x.restore(); }
  // Schuljahr-Dialog abgebrochen: kein Passwort, keine Sicherung
  x = setup();
  try {
    D.userClick(x.start);
    assert.ok(await until(() => modalOf(Y.YEAR_LABEL)));
    D.press("Escape");
    assert.ok(await until(() => !anyModal()));
    await D.sleep(10);
    assert.deepEqual(x.s.calls, ["GET /api/teacher/schoolyears"]);
    assert.ok(await until(() => document.activeElement === x.start, 500), "Fokus auf dem Knopf" + " (" + document.activeElement.tagName + "#" + document.activeElement.id + ")");
  } finally { x.restore(); }
  // ohne Schuljahre mit Einträgen
  x = setup({ years: { ok: true, years: [], undated: { units: 1, lessons: 0 } } });
  try {
    D.userClick(x.start);
    assert.ok(await until(() => x.status.textContent !== ""));
    assert.equal(x.status.textContent, "Es gibt keine Unterrichtseinheiten und Sitzungen mit Termin – nichts zu sichern und zu löschen. Ohne Termin (bleiben, wie sie sind): 1 Einheit, 0 Sitzungen.");
    assert.ok(!anyModal());
  } finally { x.restore(); }
});

test("Ohne Vorauswahl (nur künftige Schuljahre): „Weiter“ verlangt eine Wahl, Meldung am Feld", async () => {
  const x = setup({ years: { ok: true, years: [{ label: "2027/28", units: 1, lessons: 2 }], undated: {} } });
  try {
    D.userClick(x.start);
    assert.ok(await until(() => modalOf(Y.YEAR_LABEL)));
    const dlg = modalOf(Y.YEAR_LABEL);
    assert.equal(document.getElementById("yb-y-2027-28").checked, false);
    D.userClick(btn("Weiter", dlg));
    assert.equal(dlg.querySelector("#yb-err").textContent, "Bitte wählen Sie ein Schuljahr.");
    assert.equal(dlg.querySelector("#yb-years").getAttribute("aria-invalid"), "true");
    assert.equal(document.activeElement.id, "yb-y-2027-28");
    D.userClick(document.getElementById("yb-y-2027-28"));
    assert.equal(dlg.querySelector("#yb-err").textContent, "", "die Meldung verschwindet mit der Wahl");
    D.userClick(btn("Abbrechen", dlg));
    assert.ok(await until(() => !anyModal()));
  } finally { x.restore(); }
});

test("teacher.js: die Karte steht in den Einstellungen direkt über „Unterricks zurücksetzen“ (Modul erst mit der Seite geladen)", () => {
  const src = readFileSync(new URL("../../public/teacher.js", import.meta.url), "utf8");
  const page = src.slice(src.indexOf("async function settingsPage()"), src.indexOf("/* ---------- Unterricks zurücksetzen"));
  assert.match(page, /lazy\(import\("\.\/yearbackup\.js"\)\)\.catch\(\(\) => null\)/);
  assert.match(page, /fbSection\(\), Y \? Y\.yearCard\(\) : null, resetSection\(\)/);
  const css = readFileSync(new URL("../../public/styles.css", import.meta.url), "utf8");
  assert.ok(css.includes("Nachtrag 55") && /\.yb-year \{[^}]*min-height: 44px/.test(css), "Optionen mindestens 44 px hoch");
});

test("teacher.js: ein fortgesetztes Aufräumen (z. B. nach dem Löschen eines Schuljahres) meldet nicht „Alle Unterrichtsinhalte sind gelöscht.“ – nur das Zurücksetzen selbst", () => {
  const src = readFileSync(new URL("../../public/teacher.js", import.meta.url), "utf8");
  assert.match(src, /async function finishCleanup\(status, pending, done = "Die Dateien der gelöschten Sitzungen sind gelöscht\."\)/);
  const reset = src.slice(src.indexOf("async function startReset("), src.indexOf("/* nach einem unterbrochenen Zurücksetzen"));
  const calls = [...src.matchAll(/finishCleanup\(([^)]*)\)/g)].map((m) => m[1]).filter((a) => !a.startsWith("status, pending, done"));
  assert.deepEqual(calls.filter((a) => a.includes("ALL_DELETED")), ["status, r.pending, ALL_DELETED"]);
  assert.ok(reset.includes("finishCleanup(status, r.pending, ALL_DELETED)"), "nach dem Zurücksetzen: „Alle Unterrichtsinhalte …“");
  assert.equal(calls.length, 3, "Fortsetzen beim Öffnen der Einstellungen, „nichts zu löschen“ und nach dem Zurücksetzen");
});

test("teacher.js (Verhalten): setzt „Unterricks zurücksetzen“ beim Öffnen der Einstellungen ein unterbrochenes Aufräumen fort, endet es neutral – „Alle Unterrichtsinhalte sind gelöscht.“ nur nach dem Zurücksetzen", async () => {
  // finishCleanup und die Zeile in resetSection, die ein unterbrochenes Aufräumen fortsetzt, aus dem Quelltext (teacher.js ist in fake-dom.mjs eine Attrappe)
  const src = readFileSync(new URL("../../public/teacher.js", import.meta.url), "utf8");
  const fn = src.slice(src.indexOf("async function finishCleanup("), src.indexOf("\nfunction providerOptions("));
  const section = src.slice(src.indexOf("function resetSection()"), src.indexOf("async function startReset("));
  const resume = /^\s*(tapi\("GET", "\/api\/teacher\/reset"\)\.then\(.*\)\.catch\(\(\) => \{\}\));\s*$/m.exec(section)[1];
  const lines = [];
  let pending = 0;
  const stateLine = (el, text, kind) => lines.push([text, kind || ""]);
  const tapi = async (m, p) => {
    if (m === "GET" && p === "/api/teacher/reset") return { ok: true, pending };
    if (m === "POST" && p === "/api/teacher/reset/cleanup") { pending = Math.max(0, pending - 1); return { ok: true, pending }; }
    throw new Error("unerwartet " + m + " " + p);
  };
  const run = new Function("stateLine", "tapi", "status", fn + "\nreturn { finishCleanup, resume: () => " + resume + " };")(stateLine, tapi, {});
  // z. B. nach „Bisheriges Schuljahr sichern und löschen“ unterbrochen: drei Runden offen
  pending = 3;
  await run.resume();
  assert.ok(await until(() => lines.length && lines.at(-1)[1] === "ok"), JSON.stringify(lines));
  assert.deepEqual(lines.at(-1), ["Die Dateien der gelöschten Sitzungen sind gelöscht.", "ok"]);
  assert.ok(lines.every(([t]) => !t.includes("Alle Unterrichtsinhalte")), "die übrigen Schuljahre sind ja noch da");
  assert.equal(pending, 0);
  // nach dem Zurücksetzen selbst (startReset reicht den Text hinein)
  lines.length = 0; pending = 1;
  await run.finishCleanup({}, 1, "Alle Unterrichtsinhalte sind gelöscht.");
  assert.deepEqual(lines.at(-1), ["Alle Unterrichtsinhalte sind gelöscht.", "ok"]);
  // nichts offen: keine Anfrage, keine Meldung
  lines.length = 0; pending = 0;
  await run.resume(); await D.sleep(5);
  assert.deepEqual(lines, []);
});
