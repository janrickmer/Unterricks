// Planungsgrundlagen im Browser-Ersatz (fake-dom.mjs, Attrappen für app.js und teacher.js): das „Kerncurriculum Sekundarstufe I“ (Nachtrag 56) in der
// Übersicht je Jahrgang (vorhanden bzw. „fehlt“ nur in Jg. 5–10), in der Auswahl beim Hochladen (Hinweis, Geltungsbereich Jg. 5–10) und in der Dokumentliste.
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
const { installDom, stubs } = await import("./fake-dom.mjs");
register(stubs);
// PDF.js: Text je Seite aus globalThis.__pdfTexts (eine Zeile je Textstück, Grundlinie je Zeile tiefer)
const PDFJS = "export const GlobalWorkerOptions = {}; export function getDocument() { const t = globalThis.__pdfTexts; return { promise: Promise.resolve({ numPages: t.length, destroy: async () => {}, " +
  "getPage: async (i) => ({ getTextContent: async () => ({ items: t[i - 1].map((str, k) => ({ str, transform: [0, 0, 0, 0, 0, 700 - k * 20] })) }), cleanup() {} }) }) }; }";
register("data:text/javascript," + encodeURIComponent("export async function resolve(s, c, n) { return s === '/vendor/pdf.min.mjs' ? { url: " +
  JSON.stringify("data:text/javascript," + encodeURIComponent(PDFJS)) + ", shortCircuit: true } : n(s, c); }"));
const D = installDom({ hash: "#/lk/grundlagen/ethik" });
const { ApiError } = await import("../../public/ui.js");
const BA = await import("../../public/bases.js");
const { BASE_KINDS } = await import("../../public/bases-detect.js");

function server(routes) {
  globalThis.__tapi = async (method, path, o = {}) => {
    for (const [re, fn] of routes) { const m = re.exec(method + " " + path); if (m) return fn(m, o.body || {}); }
    throw new ApiError("nicht nachgebildet: " + method + " " + path, 404, { code: "not_found" });
  };
}
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const base = (id, kind, title, sections, extra = {}) => ({ id, subject: "ethik", kind, kindLabel: BASE_KINDS[kind].label, title, pages: 4, scope: [], sections, note: "", fileName: title + ".pdf", createdAt: 1, pdf: false, ...extra });
const SC = base("a1".repeat(8), "schulcurriculum", "Schulcurriculum Ethik", { 7: [1], 8: [2] });
const KC = base("b2".repeat(8), "kc-sek1", "KC Ethik", { 7: [3], 8: [3] }, { scope: ["7", "8"] });
const CFG = { ethik: { grades: ["7", "8", "9", "E"], gradeNotes: {}, rules: "", complete: false } };
const COMPS = { ok: true, subject: "ethik", lists: { sek1: null, ob: null }, docs: { kcSek1: true, kcgo: false } };

test("Planungsgrundlagen eines Fachs: Status je Jahrgang mit dem Kerncurriculum Sek I, Auswahl beim Hochladen, Dokumentliste", async () => {
  server([[/^GET \/api\/teacher\/competences\/ethik$/, () => COMPS], [/^GET \/api\/teacher\/bases\?subject=ethik$/, () => ({ bases: [SC, KC] })], [/^GET \/api\/teacher\/subjects$/, () => ({ subjects: CFG })]]);
  await BA.basesPage("ethik");
  await D.sleep(5);
  const row = (label) => $$(".unit-table tr").find((tr) => tr.querySelector("td") && tr.querySelector("td").textContent === label);
  const cells = (label) => [...row(label).querySelectorAll("td")].map((td) => td.textContent);
  assert.deepEqual(cells("Jahrgang 7"), ["Jahrgang 7", "Schulcurriculum Ethik (S. 1) (öffnet in neuem Tab)KC Ethik (S. 3) (öffnet in neuem Tab)", "vollständig"]);
  assert.deepEqual(cells("Jahrgang 9"), ["Jahrgang 9", "–", "fehlt: Schulcurriculum Ethik für Jahrgang 9; Kerncurriculum Sekundarstufe I Ethik"]);
  assert.deepEqual(cells("E-Phase"), ["E-Phase", "–", "fehlt: KCGO Ethik"], "Oberstufe: kein Kerncurriculum Sek I");
  assert.ok($(".notice.warn").textContent.includes("(Schulcurriculum, Kerncurriculum Sekundarstufe I, KCGO, Abiturerlass, ggf. Fachkonferenzbeschlüsse)"));
  // Dokumentliste: Art und Geltungsbereich
  assert.ok($('[data-base="' + KC.id + '"] .meta').textContent.startsWith("Kerncurriculum Sekundarstufe I · 4 Seiten · für Jg. 7, Jg. 8 · "));
  // Hochladen: Art wählbar (nach dem Schulcurriculum), Hinweis und Geltungsbereich Jg. 5–10
  const sel = $('select[aria-label="Art der Planungsgrundlage"]');
  assert.deepEqual([...sel.querySelectorAll("option")].map((o) => o.value), ["schulcurriculum", "kc-sek1", "kcgo", "e-curriculum", "abiturerlass", "sonstiges"]);
  assert.equal(sel.querySelectorAll("option")[1].textContent, "Kerncurriculum Sekundarstufe I");
  sel.value = "kc-sek1"; D.fire(sel, "change");
  const card = $$("section.card").find((s) => s.querySelector("h2").textContent === "Neue Planungsgrundlage hochladen");
  assert.equal(card.querySelector(".meta-grid p.hint").textContent, BASE_KINDS["kc-sek1"].hint);
  assert.deepEqual([...card.querySelectorAll('label.chk input[type="checkbox"]')].map((i) => i.value), ["5", "6", "7", "8", "9", "10"]);
  assert.deepEqual([...card.querySelectorAll("label.chk")].map((l) => l.textContent), ["Jg. 5", "Jg. 6", "Jg. 7", "Jg. 8", "Jg. 9", "Jg. 10"]);
  assert.ok([...card.querySelectorAll("p.hint")].some((p) => p.textContent === "Optional: nur für diese Jahrgänge verwenden (leer = alle Jahrgänge 5–10 nach den erkannten Abschnitten)."));
});

test("Übersicht über alle Fächer: nennt das Kerncurriculum Sek I und zählt fehlende Jahrgänge mit", async () => {
  server([[/^GET \/api\/teacher\/bases$/, () => ({ bases: [{ ...SC, sections: {} }] })], [/^GET \/api\/teacher\/subjects$/, () => ({ subjects: {
    powi: { grades: ["E"], gradeNotes: {}, rules: "", complete: true }, evrel: { grades: ["Q"], gradeNotes: {}, rules: "", complete: true }, ethik: { grades: ["7", "8"], gradeNotes: {}, rules: "", complete: false } } })]]);
  await BA.basesOverview();
  await D.sleep(5);
  assert.ok($("main p.small").textContent.startsWith("Die KI plant Unterrichtseinheiten auf Grundlage dieser Vorgaben: in den Jahrgängen 5–10 das Schulcurriculum und das Kerncurriculum Sekundarstufe I, in der E-Phase"));
  // Ethik: Schulcurriculum ohne Abschnitte gilt für 7 und 8 – es fehlt dort nur noch das Kerncurriculum
  assert.equal($('a.tile[data-fach="ethik"] .s').textContent, "1 Dokument · bei 2 Jahrgang/Kurs fehlt noch etwas");
});

test("Hochladen: erkannte Abschnitte des Kerncurriculums (Doppeljahrgang bei beiden Jahrgängen) bzw. Hinweis, wenn es keine Jahrgänge gibt", async () => {
  server([[/^GET \/api\/teacher\/competences\/ethik$/, () => COMPS], [/^GET \/api\/teacher\/bases\?subject=ethik$/, () => ({ bases: [] })], [/^GET \/api\/teacher\/subjects$/, () => ({ subjects: CFG })]]);
  await BA.basesPage("ethik");
  await D.sleep(5);
  const card = () => $$("section.card").find((s) => s.querySelector("h2").textContent === "Neue Planungsgrundlage hochladen");
  const sel = $('select[aria-label="Art der Planungsgrundlage"]');
  sel.value = "kc-sek1"; D.fire(sel, "change");
  const secs = () => [...card().querySelectorAll('input[aria-label^="Seiten für"]')].map((i) => i.getAttribute("aria-label").replace("Seiten für ", "") + ": " + i.value);
  const pick = async (heads) => {
    globalThis.__pdfTexts = heads.map((t) => [t, "Text ".repeat(20)]);
    const inp = $('input[aria-label="PDF-Datei"]');
    Object.defineProperty(inp, "files", { value: [new File([new Uint8Array([37, 80, 68, 70])], "KC_Ethik.pdf", { type: "application/pdf" })], configurable: true });
    D.fire(inp, "change");
    for (let i = 0; i < 200 && !secs().length; i++) await D.sleep(5);
  };
  await pick(["2 Kompetenzbereiche", "Jahrgangsstufen 7/8", "Jahrgangsstufe 9"]);
  assert.deepEqual(secs(), ["Jahrgang 7: 2", "Jahrgang 8: 2", "Jahrgang 9: 3", "Kompetenzen/Bildungsstandards: 1"]);
  assert.ok(!card().querySelector(".notice"), "mit Jahrgängen kein Hinweis");
  assert.deepEqual([...card().querySelectorAll('select[aria-label="Abschnitt hinzufügen"] option')].map((o) => o.value), ["", "5", "6", "10", "inhaltsfelder", "allgemein"]);
  await pick(["Einleitung", "Text ohne Jahrgang"]);
  assert.deepEqual(secs(), ["Allgemein/Übersicht: 1–2"]);
  assert.equal(card().querySelector(".notice").textContent, "Abschnitte je Jahrgang hat die Plattform nicht gefunden – das Kerncurriculum gilt deshalb für alle Jahrgänge 5–10. " +
    "Gibt es Abschnitte je Doppeljahrgang (z. B. „Jahrgangsstufen 7/8“), tragen Sie die Seiten bei beiden Jahrgängen ein (z. B. bei „Jahrgang 7“ und „Jahrgang 8“).");
});

test("Kompetenzbereiche speichern: Die ganze Karte zeigt den neuen Stand – die Liste der Sekundarstufe I gilt sofort auch im Block der Oberstufe", async () => {
  let lists = { sek1: null, ob: null };
  server([[/^GET \/api\/teacher\/competences\/ethik$/, () => ({ ...COMPS, lists })], [/^GET \/api\/teacher\/bases\?subject=ethik$/, () => ({ bases: [KC] })], [/^GET \/api\/teacher\/subjects$/, () => ({ subjects: CFG })],
    [/^PUT \/api\/teacher\/competences\/ethik$/, (m, body) => { lists = { ...lists, [body.level]: { names: body.names, source: "lehrkraft", previous: null, updatedAt: 1 } }; return { ...COMPS, lists, changed: true }; }]]);
  await BA.basesPage("ethik");
  await D.sleep(5);
  const state = (level) => $('.comp-block[data-level="' + level + '"] .comp-state').textContent;
  const before = state("ob");
  const input = $('.comp-block[data-level="sek1"] input');
  input.value = "Erfundene Analyse"; D.fire(input, "input");
  D.fire($('.comp-block[data-level="sek1"] .comp-save'), "click");
  for (let i = 0; i < 200 && state("ob") === before; i++) await D.sleep(5);
  assert.equal(state("sek1"), "Diese Liste gilt (von Ihnen gespeichert).");
  assert.ok(state("ob").includes("Sekundarstufe I") && state("ob") !== before, state("ob"));
  assert.equal($$(".comp-card").length, 1);
});
