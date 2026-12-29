// Planungsgrundlage „Kerncurriculum Sekundarstufe I“ (Nachtrag 56 der Lehrkraft vom 29.11.2026): Abschnitte erkennen (Doppeljahrgänge, Jahrgänge,
// allgemeine Teile), welche Seiten für eine Klasse gelten, „fehlt“ nur in den Jahrgängen 5–10, Server (Art erlaubt, Geltungsbereich, Vorrang beim Kürzen),
// Connector (get_planning_basis, get_lesson, Beschreibung) und die Prompts („Stunde mit Claude planen“, Absätze für die Weitergabe).
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
// mcp.js zieht über student.js die Live-Präsentation (Durable Object aus „cloudflare:workers“) mit – hier eine leere Attrappe
register("data:text/javascript," + encodeURIComponent('export async function resolve(s, c, n) { return s === "cloudflare:workers" ? { url: "data:text/javascript,export class DurableObject {}", shortCircuit: true } : n(s, c); }'));
const D = await import("../../public/bases-detect.js");
const P = await import("../../public/planning.js");
const SH = await import("../../public/sharelib.js");
const { fakeCtx } = await import("./fake-d1.mjs");
const B = await import("../../worker/bases.js");
const U = await import("../../worker/units.js");
const { routeMcp } = await import("../../worker/mcp.js");
const { sha256Hex } = await import("../../worker/lib.js");
const { setSetting } = await import("../../worker/db.js");

/* ---------- Erkennen ---------- */
const KC = [
  "Kerncurriculum für Hessen\nSekundarstufe I – Gymnasium\nEthik",                                                       // 1 Titel
  "Inhalt\n1 Bildungsbeitrag ........ 5\n2 Kompetenzbereiche ........ 9\n3 Inhaltsfelder ........ 12\n4 Jahrgangsstufen 5/6 ........ 20",   // 2 Inhaltsverzeichnis
  "1 Bildungsbeitrag und didaktische Grundsätze\nText", "weiter Bildungsbeitrag",                                       // 3, 4
  "2 Kompetenzbereiche\nWahrnehmen und Deuten", "2.1 Bildungsstandards am Ende der Jahrgangsstufe 10\nDie Lernenden können …",   // 5, 6
  "3 Inhaltsfelder\nIch, Wir, Welt", "Übersicht der Jahrgangsstufen 5/6, 7/8 und 9/10",                                   // 7, 8
  "4 Lernzeitbezogene Kompetenzerwartungen", "Jahrgangsstufen 5/6\nInhaltsfeld 1: Ich", "Inhaltsfeld 2: Wir",              // 9, 10, 11
  "Doppeljahrgangsstufe 7/8\nGewissen", "Kompetenzerwartungen am Ende der Jahrgangsstufe 10\nVerantwortung", "Jahrgangsstufe 9\nVerantwortung", "Klasse 10\nTod",   // 12–15
  "5 Anhang\nGlossar",                                                                                                  // 16
];
test("Kerncurriculum Sek I: Doppeljahrgänge und Jahrgänge, allgemeine Teile (Kompetenzen, Inhaltsfelder, Allgemeines), ohne Inhaltsverzeichnis", () => {
  const s = D.detectKcSek1(KC);
  assert.deepEqual(s, { 5: [10, 11], 6: [10, 11], 7: [12], 8: [12], 9: [13, 14], 10: [13, 15], allgemein: [1, 3, 4, 16], kompetenzen: [5, 6, 9], inhaltsfelder: [7, 8] });
  assert.deepEqual(D.detectSections("kc-sek1", "Ethik", KC), s);
  // Kopfzeilen: Doppeljahrgang, Bereich, Aufzählung, „am Ende der Jahrgangsstufe 6“ = 5/6, „… 10“ = 9/10 (Bildungsstandards am Ende der Sek I: für alle), keine Oberstufe/Grundschule
  for (const [t, want] of [["Jahrgangsstufen 7–8", { 7: [1], 8: [1] }], ["Klassen 7 und 8", { 7: [1], 8: [1] }], ["JAHRGANGSSTUFE 9/10", { 9: [1], 10: [1] }],
    ["Jahrgangsstufen 5–10", { allgemein: [1] }], ["Jahrgang 5 bis 10", { allgemein: [1] }], ["Jahrgangsstufen 5/6, 7/8 und 9/10", { allgemein: [1] }],
    ["Kompetenzen am Ende der Jahrgangsstufe 6", { 5: [1], 6: [1] }], ["am Ende der Klasse 10", { 9: [1], 10: [1] }], ["Ende der Jahrgangsstufe 7", { 7: [1] }],
    ["Jahrgangsstufe 11", { allgemein: [1] }], ["Klasse 12", { allgemein: [1] }], ["Jahrgangsstufe 3/4", { allgemein: [1] }], ["Klassenarbeit 7", { allgemein: [1] }]])
    assert.deepEqual(D.detectKcSek1([t]), want, t);
  // eine nummerierte Überschrift eines allgemeinen Teils beendet den Abschnitt des Jahrgangs; ohne Jahrgänge nur allgemeine Teile
  assert.deepEqual(D.detectKcSek1(["Jahrgangsstufen 7/8\nA", "B", "3.2 Bildungsstandards\nC", "D"]), { 7: [1, 2], 8: [1, 2], kompetenzen: [3, 4] });
  assert.deepEqual(D.detectKcSek1(["Titel", "Text ohne Jahrgang", "noch mehr"]), { allgemein: [1, 2, 3] });
  assert.equal(D.BASE_KINDS["kc-sek1"].label, "Kerncurriculum Sekundarstufe I");
  assert.ok(D.BASE_KINDS["kc-sek1"].hint.includes("Jahrgänge 5–10") && D.BASE_KINDS["kc-sek1"].hint.includes("Bildungsstandards"));
  assert.deepEqual(Object.keys(D.BASE_KINDS).slice(0, 3), ["schulcurriculum", "kc-sek1", "kcgo"], "Auswahl beim Hochladen: direkt nach dem Schulcurriculum");
  assert.deepEqual(["kompetenzen", "inhaltsfelder", "allgemein", "7"].map(D.sectionLabel), ["Kompetenzen/Bildungsstandards", "Inhaltsfelder", "Allgemein/Übersicht", "Jahrgang 7"]);
});

// Prüfung zu Nachtrag 56: „Ende … 10“ gehört wie „Ende … 6“ (5/6) und „Ende … 8“ (7/8) zum Doppeljahrgang 9/10 – nie zum vorigen Abschnitt; Jg. 9/10 fehlt dann nicht
test("Kerncurriculum Sek I: „Kompetenzerwartungen am Ende der Jahrgangsstufe 6 / 8 / 10“ → 5/6, 7/8, 9/10 – die Seiten zu 10 hängen nicht an 7/8", () => {
  const seq = ["Kompetenzerwartungen am Ende der Jahrgangsstufe 6\na", "weiter", "Kompetenzerwartungen am Ende der Jahrgangsstufe 8\nb", "weiter",
    "Kompetenzerwartungen am Ende der Jahrgangsstufe 10\nc", "weiter"];
  const s = D.detectKcSek1(seq), b = { kind: "kc-sek1", pages: seq.length, sections: s, scope: [] };
  assert.deepEqual(s, { 5: [1, 2], 6: [1, 2], 7: [3, 4], 8: [3, 4], 9: [5, 6], 10: [5, 6] });
  for (const [k, want] of [["5A", [1, 2]], ["8B", [3, 4]], ["9A", [5, 6]], ["10A", [5, 6]], ["10-K", [5, 6]]]) assert.deepEqual(D.wantedSections(b, k).map((w) => w.n), want, k);
  const sc = { kind: "schulcurriculum", pages: 2, sections: {}, scope: [] };
  for (const k of ["9A", "10H"]) assert.deepEqual(D.missingFor([sc, b], "ethik", "Ethik", k), [], k + ": das Kerncurriculum liegt vor");
  // „am Ende der Sekundarstufe I (Jahrgangsstufe 10)“ ebenso – nur die Bildungsstandards am Ende der Sekundarstufe I gelten für alle Jahrgänge
  assert.deepEqual(D.detectKcSek1(["Jahrgangsstufen 7/8\na", "Kompetenzerwartungen am Ende der Sekundarstufe I (Jahrgangsstufe 10)\nb", "weiter"]), { 7: [1], 8: [1], 9: [2, 3], 10: [2, 3] });
  assert.deepEqual(D.detectKcSek1(["Jahrgangsstufen 7/8\na", "Bildungsstandards am Ende der Jahrgangsstufe 10\nb", "weiter"]), { 7: [1], 8: [1], kompetenzen: [2, 3] });
});

// Prüfung zu Nachtrag 56: erfundene Gliederung mit nummerierten Kapiteln, deren Überschrift den Jahrgang in derselben Zeile nennt („4.1 … am Ende der
// Jahrgangsstufe 6“), ohne Kopfzeilen – den Aufbau der echten Kerncurricula bilden KC_ETHIK und KC_KATH weiter unten nach
const KC_HE = [
  "Bildungsstandards und Inhaltsfelder\nDas neue Kerncurriculum für Hessen\nSekundarstufe I – Gymnasium\nPolitik und Wirtschaft",                       // 1 Titel
  "Inhaltsverzeichnis\n1 Die Bildungsstandards und das Kerncurriculum ........ 5\n2 Bildungsbeitrag ........ 7\n3 Bildungsstandards und Inhaltsfelder ........ 11\n4 Lernzeitbezogene Kompetenzerwartungen ........ 21",   // 2
  "1 Die Bildungsstandards und das Kerncurriculum\nDie Bildungsstandards gelten am Ende der Jahrgangsstufe 9 (G8) bzw. 10 (G9).",                      // 3
  "2 Bildungsbeitrag und didaktische Grundlagen des Faches\n2.1 Beitrag des Faches zur Bildung",                                                     // 4
  "2.2 Kompetenz-Strukturmodell\nDie Lernenden erwerben bis zum Ende der Jahrgangsstufe 8 …",                                                       // 5
  "3 Bildungsstandards und Inhaltsfelder\n3.1 Einführende Erläuterungen",                                                                           // 6
  "3.2 Fachbezogene Kompetenzbereiche und Bildungsstandards am Ende der Sekundarstufe I (Jahrgangsstufe 10)\nAnalysekompetenz",                       // 7
  "Urteilskompetenz\nDie Lernenden können am Ende der Jahrgangsstufe 10 politische Entscheidungen",                                                  // 8 Fließtext
  "3.3 Inhaltsfelder\nDemokratie, Wirtschaft, Internationale Beziehungen",                                                                          // 9
  "4 Lernzeitbezogene Kompetenzerwartungen\n4.0 Einführende Erläuterungen",                                                                          // 10
  "4.1 Lernzeitbezogene Kompetenzerwartungen am Ende der Jahrgangsstufe 6\nInhaltsfeld Demokratie",                                                 // 11
  "Inhaltsfeld Wirtschaft\nDie Lernenden können am Ende der Jahrgangsstufe 6 Bedürfnisse",                                                           // 12
  "4.2 Lernzeitbezogene Kompetenzerwartungen am Ende der Jahrgangsstufe 8\nInhaltsfeld Demokratie",                                                 // 13
  "4.3 Inhaltsfelder der Jahrgangsstufen 7/8\nÜbersicht",                                                                                           // 14
  "4.4 Kompetenzerwartungen am Ende der Jahrgangsstufe 10\nInhaltsfeld Internationale Beziehungen", "weiter",                                       // 15, 16
  "5 Anhang\nOperatoren",                                                                                                                            // 17
];
test("Kerncurriculum Sek I: nummerierte Kapitel mit Jahrgang („4.1 Lernzeitbezogene Kompetenzerwartungen am Ende der Jahrgangsstufe 6“) beginnen dessen Abschnitt", () => {
  const s = D.detectKcSek1(KC_HE);
  assert.deepEqual(s, { allgemein: [1, 3, 4, 17], kompetenzen: [5, 6, 7, 8, 10], inhaltsfelder: [9], 5: [11, 12], 6: [11, 12], 7: [13, 14], 8: [13, 14], 9: [15, 16], 10: [15, 16] });
  // einzeln: Kapitelüberschrift mit (Doppel-)Jahrgang; ohne Jahrgang bleibt sie ein allgemeiner Teil
  for (const [t, want] of [["4.1 Lernzeitbezogene Kompetenzerwartungen am Ende der Jahrgangsstufe 6", { 5: [1], 6: [1] }], ["4.2 Inhaltsfelder der Jahrgangsstufen 7/8", { 7: [1], 8: [1] }],
    ["4.2 Lernzeitbezogene Kompetenzerwartungen (Ende Jahrgangsstufe 8)", { 7: [1], 8: [1] }], ["4 Lernzeitbezogene Kompetenzerwartungen", { kompetenzen: [1] }],
    ["3.3 Inhaltsfelder", { inhaltsfelder: [1] }]])
    assert.deepEqual(D.detectKcSek1([t, "weiter"]), Object.fromEntries(Object.entries(want).map(([k, v]) => [k, [...v, 2]])), t);
  const b = { kind: "kc-sek1", pages: KC_HE.length, sections: s, scope: [] }, gen = [5, 6, 7, 8, 10, 9, 1, 3, 4, 17];
  assert.deepEqual(D.wantedSections(b, "6C").map((w) => w.n), [11, 12, ...gen]);
  assert.deepEqual(D.wantedSections(b, "7-K").map((w) => w.n), [13, 14, ...gen]);
  assert.deepEqual(D.wantedSections(b, "9A").map((w) => w.n), [15, 16, ...gen]);
});

// Gegenprüfung zu Nachtrag 56 an den echten Kerncurricula Sek I (Gymnasium) – Ethik, Politik und Wirtschaft, Ev. und Kath. Religion, Biologie: Kap. 1–5
// allgemein, Kap. 6 „… am Ende der Jahrgangsstufe 9/10 (für den Übergang in die Sekundarstufe II)“, 7.1 „… Jahrgangsstufe 6“, 7.2 „… 8“ (in Politik und
// Wirtschaft entfällt Kap. 7), Kap. 8 Synopsen; jede Seite beginnt mit einer Kopfzeile aus 4–7 Zeilen. Überschriften und Kopfzeilen wörtlich, Fließtext als „Text“.
// Layout von 2011 (Ethik, PoWi, Biologie): gesperrter Fachname und Kapitel, Seitenzahl, Kapitelnummer in eigener Zeile
const kcPdf = (kopf, list) => list.map((z, i) => (typeof z === "string" ? z : kopf(i + 1, z[0]) + "\n" + z.slice(1).join("\n")));
const KOPF_2011 = (n, kap) => ["E T H I K", ...(kap ? ["K A P IT E L " + kap] : []), "Hessisches Kultusministerium", "Kerncurriculum Hessen", "Sekundarstufe I – Gymnasium", String(n)].join("\n");
const ETHIK = [
  "Hessisches Kultusministerium\nBildungsstandards und Inhaltsfelder\nDas neue Kerncurriculum für Hessen\nSekundarstufe I – Gymnasium\nETHIK",                 // 1 Titel
  ["", "INHALT", "Teil A..................... 5", "1 Konzept – Struktur – Perspektiven .......... 5", "2 Überfachliche Kompetenzen .......... 8"],            // 2 Inhalt
  ["", "Teil A", "1 Konzept – Struktur – Perspektiven", "Konzeptionelle Grundlagen", "Text"], ["", "2 Überfachliche Kompetenzen", "Text"],             // 3, 4
  ["", "Teil B", "3 Kompetenzorientierung und Beitrag des Faches zur Bildung", "Text"], ["", "4 Kompetenzbereiche des Faches", "Text"],                  // 5, 6
  ["", "5 Inhaltliche Konzepte des Faches", "Text"],                                                                                                    // 7
  ["6", "6", "Lernzeitbezogene Kompetenzerwartungen und Inhaltsfelder am Ende der Jahrgangsstufe 9/10 (für den Übergang in die", "Sekundarstufe II)", "Kompetenzbereiche"],   // 8
  ["6", "Inhaltsfelder", "Text"],                                                                                                                       // 9
  ["7 . 1", "7", "Lernzeitbezogene Kompetenzerwartungen und Inhaltsfelder", "7.1", "Lernzeitbezogene Kompetenzerwartungen und Inhaltsfelder am Ende der Jahrgangsstufe 6", "Kompetenzbereiche"],   // 10
  ["7 . 1", "Inhaltsfelder", "Text"],                                                                                                                   // 11
  ["7 . 2", "7.2", "Lernzeitbezogene Kompetenzerwartungen und Inhaltsfelder am Ende der Jahrgangsstufe 8", "Kompetenzbereiche"], ["7 . 2", "Text"],      // 12, 13
  ["8 . 1", "8", "Synopsen", "8.1", "Kompetenzentwicklung (Jahrgangsstufen 4 – 10)", "Bildungsstandards am Ende der Jahrgangsstufe 4"],                   // 14
  ["8 . 1", "Bildungsstandards am Ende der Jahrgangsstufe 4", "Bildungsstandards am Ende", "der Jahrgangsstufe 9 (ÜSekII)", "Text"],                     // 15
  ["8 . 2", "8.2", "Bildungsstandards nach Bildungsgängen", "Bildungsstandards Hauptschulabschluss (HSA)", "Bildungsstandards", "Mittlerer Schulabschluss (MSA)",
    "Lernzeitbezogene Kompetenzerwartungen am", "Ende der Jahrgangsstufe 9/10 (ÜSekII)"],                                                              // 16
  ["8 . 2", "Bildungsstandards Hauptschulabschluss (HSA)", "Bildungsstandards", "Mittlerer Schulabschluss (MSA)", "Lernzeitbezogene Kompetenzerwartungen am", "Ende der Jahrgangsstufe 9/10 (ÜSekII)"],   // 17
];
const KC_ETHIK = kcPdf(KOPF_2011, ETHIK);
// Layout von 2026 (Ev. und Kath. Religion): „HMKB“, Fachname gesperrt – auf jeder zweiten Seite in derselben Zeile wie „Sekundarstufe I – Gymnasium“ –,
// Kapitelnummer in der Zeile der Überschrift; die Synopse stellt „… am Ende der Jahrgangsstufe 4“ neben „… am Ende der“ | „Jahrgangsstufe 9/10 (ÜSekII)“
const KOPF_2026 = (n) => "HMKB\nKerncurriculum Hessen\n" + (n % 2 ? "Sekundarstufe I – GymnasiumKATH O LIS C HE R E LIG IO N" : "Sekundarstufe I – Gymnasium\nKATH O LIS CHE RE LIG IO N") + "\n" + n;
const KC_KATH = kcPdf(KOPF_2026, [
  "BILDUNGSSTANDARDS\nUND INHALTSFELDER\nDas neue Kerncurriculum für Hessen\nSekundarstufe I – Gymnasium\nKATHOLISCHE RELIGION\nAusgabe 2026",          // 1 Titel
  ["", "Teil A", "1. Konzept – Struktur – Perspektiven", "Konzeptionelle Grundlagen"], ["", "2. Überfachliche Kompetenzen", "Text"],                     // 2, 3
  ["", "6. Lernzeitbezogene Kompetenzerwartungen und Inhaltsfelder am Ende der Jahrgangsstufe 9/10 (für den Übergang in die", "Sekundarstufe II)"],      // 4
  ["", "Inhaltsfelder", "Verbindliche Inhaltsfelder"],                                                                                                  // 5
  ["", "7. Lernzeitbezogene Kompetenzerwartungen und Inhaltsfelder", "7.1 Lernzeitbezogene Kompetenzerwartungen und Inhaltsfelder am Ende der Jahrgangsstufe 6"],   // 6
  ["", "7.2 Lernzeitbezogene Kompetenzerwartungen und Inhaltsfelder am Ende der Jahrgangsstufe 8", "Kompetenzbereiche Lernzeitbezogene Kompetenzerwartungen"],   // 7
  ["", "8. Synopsen", "8.1 Kompetenzentwicklung (Jahrgangsstufen 4 – 9/10)"],                                                                           // 8
  ["", "Kompetenzbereiche Bildungsstandards am Ende der Jahrgangsstufe 4", "Lernzeitbezogene Kompetenzerwartungen am Ende der", "Jahrgangsstufe 9/10 (ÜSekII)", "Deutungskompetenz"],   // 9
  ["", "Kompetenzbereiche Bildungsstandards am Ende der Jahrgangsstufe 4", "Lernzeitbezogene Kompetenzerwartungen am Ende der", "Jahrgangsstufe 9/10 (ÜSekII)", "Urteilskompetenz"],   // 10
  ["", "8.2 Bildungsstandards nach Bildungsgängen", "Bildungsstandards Hauptschulabschluss (HSA)", "Bildungsstandards", "Mittlerer Schulabschluss (MSA)",
    "Lernzeitbezogene Kompetenzerwartungen am", "Ende der Jahrgangsstufe 9/10 (ÜSekII)"],                                                              // 11
  ["", "8.3 Schwerpunktsetzungen in den Inhaltsfeldern", "Lernzeitbezogen 8"],                                                                          // 12
]);
test("Kerncurriculum Sek I (Gegenprüfung an echten Kerncurricula): Kopfzeilen, Kapitelnummer in eigener Zeile, Kap. 6 → 9/10, 7.1 → 5/6, 7.2 → 7/8, Synopsen für alle", () => {
  // Kap. 5 „Inhaltliche Konzepte des Faches“ heißt „Inhaltsfelder“ (Nachtrag 56, Gegenprüfung) – wie alle allgemeinen Teile gilt es für jeden Jahrgang
  const want = { allgemein: [1, 3, 14], kompetenzen: [4, 5, 6, 15, 16, 17], inhaltsfelder: [7], 9: [8, 9], 10: [8, 9], 5: [10, 11], 6: [10, 11], 7: [12, 13], 8: [12, 13] };
  assert.deepEqual(D.detectKcSek1(KC_ETHIK), want);
  // Seitenzahlen gegen die PDF-Seiten versetzt (zwei Seiten davor) bzw. ganz ohne Seitenzahlen: dieselbe Zuordnung
  const shift = (o, d, pre) => ({ ...Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.map((n) => n + d)])), allgemein: [...pre, ...o.allgemein.map((n) => n + d)] });
  assert.deepEqual(D.detectKcSek1(["Deckblatt", "Vorwort", ...KC_ETHIK]), shift(want, 2, [1, 2]));
  assert.deepEqual(D.detectKcSek1(KC_ETHIK.map((t, i) => t.split("\n").filter((l) => l !== String(i + 1)).join("\n"))), want, "ohne Seitenzahlen");
  // Politik und Wirtschaft: Kap. 7 entfällt („Lernzeitbezogene Kompetenzerwartungen und Inhaltsfelder“ ohne 7.1/7.2) – es beendet 9/10; kein Jahrgang 5–10 fehlt
  const powi = kcPdf(KOPF_2011, [...ETHIK.slice(0, 9), ["7", "7", "Lernzeitbezogene Kompetenzerwartungen und Inhaltsfelder", "Text"], ...ETHIK.slice(13)]);
  const sp = D.detectKcSek1(powi);
  assert.deepEqual(sp, { allgemein: [1, 3, 11], kompetenzen: [4, 5, 6, 10, 12, 13, 14], inhaltsfelder: [7], 9: [8, 9], 10: [8, 9] });
  const sc = { kind: "schulcurriculum", pages: 2, sections: {}, scope: [] };
  for (const k of ["5A", "6B", "7C", "8D", "9E", "10F"]) assert.deepEqual(D.missingFor([sc, { kind: "kc-sek1", pages: powi.length, sections: sp, scope: [] }], "powi", "Politik und Wirtschaft", k), [], k);
  // Layout von 2026: Kopfzeile mit „HMKB“, Synopse mit Spaltenköpfen „… Jahrgangsstufe 4“ | „Jahrgangsstufe 9/10 (ÜSekII)“ gilt für alle
  assert.deepEqual(D.detectKcSek1(KC_KATH), { allgemein: [1, 2, 8], kompetenzen: [3, 9, 10, 11], inhaltsfelder: [12], 9: [4, 5], 10: [4, 5], 5: [6], 6: [6], 7: [7], 8: [7] });
  // einzeln: die 112 Zeichen lange Überschrift nach der Kapitelnummer in eigener Zeile; die Synopse nach einem Jahrgang gehört nicht mehr zu ihm
  assert.deepEqual(D.detectKcSek1(["Jahrgangsstufen 7/8\na", "6\nLernzeitbezogene Kompetenzerwartungen und Inhaltsfelder am Ende der Jahrgangsstufe 9/10 (für den Übergang in die\nSekundarstufe II)", "weiter"]),
    { 7: [1], 8: [1], 9: [2, 3], 10: [2, 3] });
  assert.deepEqual(D.detectKcSek1(["Lernzeitbezogene Kompetenzerwartungen und Inhaltsfelder am Ende der Jahrgangsstufe 9/10 (für den Übergang in die\nSekundarstufe II)"]), { 9: [1], 10: [1] }, "auch ohne Kapitelnummer");
  assert.deepEqual(D.detectKcSek1(["7.2\nLernzeitbezogene Kompetenzerwartungen und Inhaltsfelder am Ende der Jahrgangsstufe 8", "8\nSynopsen\n8.1\nKompetenzentwicklung (Jahrgangsstufen 4 – 10)", "weiter"]),
    { 7: [1], 8: [1], allgemein: [2, 3] });
  assert.deepEqual(D.detectKcSek1(["Jahrgangsstufen 7/8\na", "Bildungsstandards am Ende der Jahrgangsstufe 4\nBildungsstandards am Ende\nder Jahrgangsstufe 9 (ÜSekII)", "weiter"]),
    { 7: [1], 8: [1], kompetenzen: [2, 3] });
});

// Gegenprüfung zu Nachtrag 56: die amtlichen Formen für das Ende der Sekundarstufe I – „9/10“, „9 bzw. 10“, „9 (G8) bzw. 10 (G9)“, „9 (ÜSekII)“ – wie „… 10“
test("Kerncurriculum Sek I: Bildungsstandards am Ende der Sekundarstufe I in jeder amtlichen Form für alle, Kompetenzerwartungen am Ende der Sek I für 9/10", () => {
  for (const t of ["Bildungsstandards am Ende der Jahrgangsstufe 9/10", "3.2 Bildungsstandards am Ende der Sekundarstufe I (Jahrgangsstufe 9 bzw. 10)",
    "3.2 Bildungsstandards am Ende der Jahrgangsstufe 9 (G8) bzw. 10 (G9)", "Bildungsstandards am Ende der Sekundarstufe I (Jahrgangsstufe 9/10)", "Bildungsstandards am Ende der Jahrgangsstufe 9 (ÜSekII)"])
    assert.deepEqual(D.detectKcSek1(["Jahrgangsstufen 7/8\na", t + "\nb", "weiter"]), { 7: [1], 8: [1], kompetenzen: [2, 3] }, t);
  for (const t of ["Kompetenzerwartungen am Ende der Jahrgangsstufe 9 (G8) bzw. 10 (G9)", "Lernzeitbezogene Kompetenzerwartungen am Ende der Jahrgangsstufe 9/10 (ÜSekII)",
    "Kompetenzerwartungen am Ende der Sekundarstufe I (Jahrgangsstufe 9 bzw. 10)"])
    assert.deepEqual(D.detectKcSek1(["Jahrgangsstufen 7/8\na", t + "\nb", "weiter"]), { 7: [1], 8: [1], 9: [2, 3], 10: [2, 3] }, t);
  // „am Ende der Jahrgangsstufe 9“ ohne Zusatz bleibt Jahrgang 9
  assert.deepEqual(D.detectKcSek1(["Kompetenzerwartungen am Ende der Jahrgangsstufe 9\na"]), { 9: [1] });
});

// Prüfung zu Nachtrag 56: ein Jahrgang im Fließtext macht den allgemeinen Teil (Bildungsstandards, Kompetenzbereiche) nicht zur Seite eines Jahrgangs – auch
// nicht für die folgenden Seiten; die Bildungsstandards am Ende der Sekundarstufe I gelten für alle Jahrgänge
test("Kerncurriculum Sek I: Jahrgang im Fließtext schlägt die Kapitelüberschrift nicht; „Bildungsstandards am Ende der Sekundarstufe I (Jahrgangsstufe 10)“ gilt für alle", () => {
  assert.deepEqual(D.detectKcSek1(["3 Bildungsstandards und Inhaltsfelder\nDie Bildungsstandards gelten am Ende der Jahrgangsstufe 9 (G8) bzw. 10 (G9).", "weiter", "weiter"]),
    { kompetenzen: [1, 2, 3] });
  assert.deepEqual(D.detectKcSek1(["Bildungsstandards am Ende der Sekundarstufe I (Jahrgangsstufe 10)\nAnalysekompetenz", "weiter"]), { kompetenzen: [1, 2] });
  assert.deepEqual(D.detectKcSek1(["1 Kompetenzbereiche\nDie Lernenden erwerben bis zum Ende der Jahrgangsstufe 8 …", "weiter"]), { kompetenzen: [1, 2] });
  // auch auf Folgeseiten ohne Kapitelüberschrift zieht ein „Ende …“ im Fließtext den allgemeinen Teil nicht in einen Jahrgang
  assert.deepEqual(D.detectKcSek1(["2 Kompetenzbereiche\nx", "Wahrnehmen und Deuten\nDie Lernenden können am Ende der Jahrgangsstufe 10 Situationen", "weiter"]), { kompetenzen: [1, 2, 3] });
  // Überschrift über zwei Zeilen umbrochen: Bildungsstandards bleiben allgemein
  assert.deepEqual(D.detectKcSek1(["3.2 Bildungsstandards und Inhaltsfelder am\nEnde der Jahrgangsstufe 10", "weiter"]), { kompetenzen: [1, 2] });
  // Gegenprüfung: umbrochener Fließtext, der mit „am Ende der Jahrgangsstufe 8 …“ beginnt; Fließtext unter einer nummerierten Überschrift ohne bekannten Namen
  assert.deepEqual(D.detectKcSek1(["2 Kompetenzbereiche\nx", "Die Lernenden verfügen\nam Ende der Jahrgangsstufe 8 über folgende Kompetenzen:", "weiter"]), { kompetenzen: [1, 2, 3] });
  assert.deepEqual(D.detectKcSek1(["1 Konzept – Struktur – Perspektiven\nKonzeptionelle Grundlagen\nDer Kompetenzaufbau reicht von der Grundschule bis zur Jahrgangsstufe 10 und folgt in allen Fächern", "weiter"]),
    { allgemein: [1, 2] });
  // … kurze Zeilen (Tabellenköpfe) zählen dort aber: „Schwerpunktsetzungen … (Jahrgangsstufen / Übersicht)“ mit den Spalten 5/6 und 9/10 ist eine Übersicht
  // (allgemeiner Teil „Inhaltsfelder“ – Nachtrag 56, Gegenprüfung)
  assert.deepEqual(D.detectKcSek1(["7.2 Lernzeitbezogene Kompetenzerwartungen und Inhaltsfelder am Ende der Jahrgangsstufe 8",
    "7.3 Schwerpunktsetzungen in den Inhaltsfeldern (Jahrgangsstufen / Übersicht)\nJahrgangsstufe 5/6\nzusätzlich dazu nach Abschluss der Jahrgangsstufe 9/10",
    "Jahrgangsstufe 5/6\nzusätzlich dazu nach Abschluss der Jahrgangsstufe 9/10"]), { 7: [1], 8: [1], inhaltsfelder: [2, 3] });
  // ohne Kerncurriculum-Seiten für andere Jahrgänge fehlt nichts: die allgemeinen Teile gelten für jeden Jahrgang
  const b = { kind: "kc-sek1", pages: 3, sections: D.detectKcSek1(["3 Bildungsstandards und Inhaltsfelder\nDie Bildungsstandards gelten am Ende der Jahrgangsstufe 9 (G8) bzw. 10 (G9).", "w", "w"]), scope: [] };
  const sc = { kind: "schulcurriculum", pages: 2, sections: {}, scope: [] };
  for (const k of ["5A", "7B", "9C", "10D"]) assert.deepEqual(D.missingFor([sc, b], "powi", "Politik und Wirtschaft", k), [], k);
});

// Gegenprüfung zu Nachtrag 56 (Befunde A und G): Die Länge einer Überschrift zählt bis zum Beginn der Jahrgangszahl („9 (G8) bzw. 10 (G9)“ ist 15 Zeichen
// länger als „9/10“); hinter „Ende … N“ folgt bei Zeilen über 100 Zeichen nichts mehr oder nur eine Klammer bis zum Zeilenende
test("Kerncurriculum Sek I: lange Überschrift „… 9 (G8) bzw. 10 (G9) (für den Übergang in die“ auch ohne Kapitelnummer → 9/10; Fließtext hinter einer Klammer zählt nicht", () => {
  const g910 = { 7: [1], 8: [1], 9: [2, 3], 10: [2, 3] };
  assert.deepEqual(D.detectKcSek1(["Jahrgangsstufen 7/8\na", "Lernzeitbezogene Kompetenzerwartungen und Inhaltsfelder am Ende der Jahrgangsstufe 9 (G8) bzw. 10 (G9) (für den Übergang in die\nSekundarstufe II)", "weiter"]), g910);
  // die Klammer schon im Treffer geöffnet („… 9 (für den Übergang“ | „in die“)
  assert.deepEqual(D.detectKcSek1(["Jahrgangsstufen 7/8\na", "Lernzeitbezogene Kompetenzerwartungen und Inhaltsfelder am Ende der Jahrgangsstufe 9 (für den Übergang in die\nSekundarstufe II)", "weiter"]), g910);
  // 103 Zeichen, die Zeile endet mit dem Treffer: Bildungsstandards am Ende der Sekundarstufe I – ein allgemeiner Teil, der 7/8 beendet
  assert.deepEqual(D.detectKcSek1(["Jahrgangsstufen 7/8\na", "3.2 Fachbezogene Kompetenzbereiche und Bildungsstandards am Ende der Jahrgangsstufe 9 (G8) bzw. 10 (G9)\nAnalysekompetenz", "weiter"]),
    { 7: [1], 8: [1], kompetenzen: [2, 3] });
  // G: hinter der Klammer geht umbrochener Fließtext weiter (136 Zeichen bzw. eine Zeile, die mit „am Ende …“ beginnt) – keine Überschrift, der allgemeine Teil bleibt
  assert.deepEqual(D.detectKcSek1(["2 Kompetenzbereiche\nx", "Inhaltsfeld Demokratie\nKompetenzerwartungen am Ende der Jahrgangsstufe 8 (vgl. Kapitel 2) werden in den folgenden Tabellen nach den Inhaltsfeldern geordnet und", "weiter"]),
    { kompetenzen: [1, 2, 3] });
  assert.deepEqual(D.detectKcSek1(["2 Kompetenzbereiche\nx", "am Ende der Jahrgangsstufe 8 (vgl. Kapitel 2) werden die Kompetenzen nach Inhaltsfeldern geordnet", "weiter"]), { kompetenzen: [1, 2, 3] });
});

// Gegenprüfung zu Nachtrag 56 (Befund B): „9 (G8) bzw. 10 (G9)“ in einer Aufzählung oder über zwei Zeilen umbrochen gilt für 9 und 10 – sonst verlöre Jahrgang 10
// seine Seiten, ohne dass etwas als fehlend gemeldet würde
test("Kerncurriculum Sek I: „9 (G8) bzw. 10 (G9)“ auch hinter „Jahrgangsstufen“/„Klasse“ und umbrochen nach „(G8)“, „9“ oder „bzw.“ → 9/10", () => {
  for (const t of ["4.3 Inhaltsfelder der Jahrgangsstufen 9 (G8) bzw. 10 (G9)", "Klasse 9 (G8) bzw. 10 (G9)", "Jahrgangsstufen 9 (G8) bzw. 9/10 (G9)",
    "4.3 Lernzeitbezogene Kompetenzerwartungen am Ende der Jahrgangsstufe 9 (G8)\nbzw. 10 (G9)", "4.3 Lernzeitbezogene Kompetenzerwartungen am Ende der Jahrgangsstufe 9\n(G8) bzw. 10 (G9)",
    "4.3 Lernzeitbezogene Kompetenzerwartungen am Ende der Jahrgangsstufe 9 (G8) bzw.\n10 (G9)"])
    assert.deepEqual(D.detectKcSek1(["Jahrgangsstufen 7/8\na", t + "\nText", "weiter"]), { 7: [1], 8: [1], 9: [2, 3], 10: [2, 3] }, t);
  // die Bildungsstandards am Ende der Sekundarstufe I bleiben auch umbrochen ein allgemeiner Teil (nicht Jahrgang 9)
  assert.deepEqual(D.detectKcSek1(["Jahrgangsstufen 7/8\na", "3.2 Bildungsstandards am Ende der Jahrgangsstufe 9 (G8)\nbzw. 10 (G9)\nText", "weiter"]), { 7: [1], 8: [1], kompetenzen: [2, 3] });
});

// Gegenprüfung zu Nachtrag 56 (Befund C): Kapitelnummer in eigener Zeile und eine lange Überschrift, an anderer Stelle umbrochen – Fortsetzungszeilen gehören dazu
test("Kerncurriculum Sek I: umbrochene Kapitelüberschriften („6“ | „Lernzeitbezogene Kompetenzerwartungen“ | „und Inhaltsfelder am Ende …“, „… Jahrgangsstufe“ | „6“)", () => {
  assert.deepEqual(D.detectKcSek1(["Jahrgangsstufen 7/8\na", "6\nLernzeitbezogene Kompetenzerwartungen\nund Inhaltsfelder am Ende der Jahrgangsstufe 9/10 (für den Übergang in die Sekundarstufe II)\nKompetenzbereiche", "weiter"]),
    { 7: [1], 8: [1], 9: [2, 3], 10: [2, 3] });
  assert.deepEqual(D.detectKcSek1(["Jahrgangsstufen 7/8\na", "6\nLernzeitbezogene Kompetenzerwartungen\nsowie Inhaltsfelder am Ende der Jahrgangsstufe 9/10\nKompetenzbereiche", "weiter"]),
    { 7: [1], 8: [1], 9: [2, 3], 10: [2, 3] });
  // die Jahrgangszahl in eigener Zeile wird nicht zur Kapitelnummer von „Kompetenzbereiche“
  assert.deepEqual(D.detectKcSek1(["Jahrgangsstufen 7/8\na", "7.1\nLernzeitbezogene Kompetenzerwartungen und Inhaltsfelder am Ende der Jahrgangsstufe\n6\nKompetenzbereiche", "weiter"]),
    { 5: [2, 3], 6: [2, 3], 7: [1], 8: [1] });
  assert.deepEqual(D.detectKcSek1(["Jahrgangsstufen 5/6\na", "7.2\nLernzeitbezogene Kompetenzerwartungen und Inhaltsfelder am Ende der Jahrgangsstufe\n8\nKompetenzbereiche", "weiter"]),
    { 5: [1], 6: [1], 7: [2, 3], 8: [2, 3] });
});

// Gegenprüfung zu Nachtrag 56 (Befund E): Fehlt eine PDF-Seite (z. B. von der Lehrkraft gelöscht), haben die Seitenzahlen dahinter einen anderen Abstand zur
// PDF-Seite; sie bleiben trotzdem nicht stehen – sonst klebte „15“ als Kapitelnummer an „Inhaltsfelder“ und beendete den Abschnitt des Jahrgangs
test("Kerncurriculum Sek I: Seite aus der PDF entfernt – die übrigen Seiten behalten ihre Abschnitte; Kapitelnummern auf aufeinanderfolgenden Seiten bleiben", () => {
  // Ethik (Layout 2011) mit vier weiteren Seiten zu Kap. 1, damit die Seitenzahlen vor der Lücke überwiegen
  const doc = kcPdf(KOPF_2011, [...ETHIK.slice(0, 3), ...Array.from({ length: 4 }, () => ["", "Text"]), ...ETHIK.slice(3)]), full = D.detectKcSek1(doc);
  assert.deepEqual(full, { allgemein: [1, 3, 4, 5, 6, 7, 18], kompetenzen: [8, 9, 10, 19, 20, 21], inhaltsfelder: [11], 9: [12, 13], 10: [12, 13], 5: [14, 15], 6: [14, 15], 7: [16, 17], 8: [16, 17] });
  const without = (s, del) => Object.fromEntries(Object.entries(s).map(([k, v]) => [k, v.filter((n) => n !== del).map((n) => (n > del ? n - 1 : n))]).filter(([, v]) => v.length));
  for (let del = 4; del <= doc.length; del++) if (![12, 14, 16, 18, 20].includes(del))   // nicht die Seiten mit den Überschriften 6, 7.1, 7.2, 8.1, 8.2
    assert.deepEqual(D.detectKcSek1(doc.filter((_, i) => i + 1 !== del)), without(full, del), "ohne PDF-Seite " + del);
  // eine stehen gebliebene Seitenzahl über 12 wird nie zur Kapitelnummer
  assert.deepEqual(D.detectKcSek1(["Jahrgangsstufen 7/8\na", "22\nInhaltsfelder\nText", "weiter"]), { 7: [1, 2, 3], 8: [1, 2, 3] });
  // Kopf mit „Seite n“, Kapitel 1–6 je auf einer Seite mit der Nummer in eigener Zeile: gemeinsamer Abstand zur PDF-Seite (auf 6 von 16 Seiten), aber keine
  // Seitenzahlen – sonst fehlte „6“ vor „Lernzeitbezogene Kompetenzerwartungen“ | „und Inhaltsfelder am Ende der Jahrgangsstufe 9/10 …“
  const seite = ["Titel", "INHALT\n1 Konzept ........ 3\n2 Überfachliche Kompetenzen ........ 4\n6 Lernzeitbezogene ........ 8", "1\nKonzept – Struktur – Perspektiven\nText",
    "2\nÜberfachliche Kompetenzen\nText", "3\nKompetenzorientierung und Beitrag des Faches zur Bildung\nText", "4\nKompetenzbereiche des Faches\nText", "5\nInhaltliche Konzepte des Faches\nText",
    "6\nLernzeitbezogene Kompetenzerwartungen\nund Inhaltsfelder am Ende der Jahrgangsstufe 9/10 (für den Übergang in die Sekundarstufe II)\nKompetenzbereiche", "Inhaltsfelder\nText", "Text",
    "7\nLernzeitbezogene Kompetenzerwartungen und Inhaltsfelder\n7.1\nLernzeitbezogene Kompetenzerwartungen und Inhaltsfelder am Ende der Jahrgangsstufe 6", "Inhaltsfelder\nText",
    "7.2\nLernzeitbezogene Kompetenzerwartungen und Inhaltsfelder am Ende der Jahrgangsstufe 8", "Inhaltsfelder\nText", "8\nSynopsen\nText", "Text"]
    .map((t, i) => "Hessisches Kultusministerium\nKerncurriculum Hessen\nSekundarstufe I – Gymnasium\nSeite " + (i + 1) + "\n" + t);
  assert.deepEqual(D.detectKcSek1(seite), { allgemein: [1, 3, 15, 16], kompetenzen: [4, 5, 6], inhaltsfelder: [7], 9: [8, 9, 10], 10: [8, 9, 10], 5: [11, 12], 6: [11, 12], 7: [13, 14], 8: [13, 14] });
});

// Gegenprüfung zu Nachtrag 56 (Befund F): In einem kurzen Ausschnitt stehen die Spaltenköpfe der Synopse 8.2 („Bildungsstandards“, „Bildungsstandards
// Hauptschulabschluss (HSA)“) auf mehr als 30 % der Seiten – sie stehen neben einer Jahrgangsangabe und sind keine Kopfzeilen; die Synopse gilt für alle
test("Kerncurriculum Sek I: Spaltenköpfe der Synopsen bleiben auch in kurzen Ausschnitten stehen; „Bildungsstandards und Inhaltsfelder“ als Kopfzeile entfällt weiter", () => {
  const ausschnitt = kcPdf(KOPF_2011, [ETHIK[11], ETHIK[12], ETHIK[15], ETHIK[16], ETHIK[16], ETHIK[16]]);   // 7.2 mit Folgeseite, 8.2 mit drei Folgeseiten
  assert.deepEqual(D.detectKcSek1(ausschnitt), { 7: [1, 2], 8: [1, 2], kompetenzen: [3, 4, 5, 6] });
  // der Titel „Bildungsstandards und Inhaltsfelder“ in der Kopfzeile jeder Seite (neben einem Jahrgang nur auf den Seiten mit Abschnittsüberschrift): weiter
  // entfernt – sonst gälte „6 … am Ende der Jahrgangsstufe 9/10“ als Bildungsstandards am Ende der Sekundarstufe I, und 9/10 verlöre seine Seiten
  const KOPF_TITEL = (n, kap) => KOPF_2011(n, kap) + "\nBildungsstandards und Inhaltsfelder";
  const mitTitel = D.detectKcSek1(kcPdf(KOPF_TITEL, ETHIK));
  assert.deepEqual(mitTitel, D.detectKcSek1(KC_ETHIK));
  assert.deepEqual([mitTitel[9], mitTitel[10]], [[8, 9], [8, 9]]);
});

// Gegenprüfung zu Nachtrag 56 (Befund D): Kap. 5 „Inhaltliche Konzepte des Faches“ und „Schwerpunktsetzungen in den Inhaltsfeldern“ heißen „Inhaltsfelder“; als
// nummerierte Kapitel eines allgemeinen Teils beenden sie den Abschnitt eines Jahrgangs
test("Kerncurriculum Sek I: „Inhaltliche Konzepte“ und „Schwerpunktsetzungen in den Inhaltsfeldern“ sind der allgemeine Teil „Inhaltsfelder“", () => {
  assert.deepEqual(D.detectKcSek1(["5 Inhaltliche Konzepte des Faches\nText", "weiter"]), { inhaltsfelder: [1, 2] });
  assert.deepEqual(D.detectKcSek1(["7.2 Lernzeitbezogene Kompetenzerwartungen und Inhaltsfelder am Ende der Jahrgangsstufe 8", "7.3 Schwerpunktsetzungen in den Inhaltsfeldern\nText", "weiter"]),
    { 7: [1], 8: [1], inhaltsfelder: [2, 3] });
});

test("Kerncurriculum Sek I: Seiten je Klasse nur in den Jahrgängen 5–10 (Kurse eingeschlossen) – nie E/Q, nie Grundschule; Geltungsbereich; ohne Abschnitte alles", () => {
  const s = D.detectKcSek1(KC), b = { kind: "kc-sek1", pages: KC.length, sections: s, scope: [] };
  const gen = [5, 6, 9, 7, 8, 1, 3, 4, 16];
  assert.deepEqual(D.wantedSections(b, "5A").map((w) => w.n), [10, 11, ...gen]);
  assert.deepEqual(D.wantedSections(b, "8-K").map((w) => w.n + w.part).slice(0, 3), ["128", "5kompetenzen", "6kompetenzen"], "Kurs des Jahrgangs 8");
  assert.deepEqual(D.wantedSections(b, "10H").map((w) => w.n), [13, 15, ...gen]);
  for (const k of ["EA", "E-K", "Q2-GK", "Q4-LK", "gs1a2b3c4d", "", null]) assert.deepEqual(D.wantedSections(b, k), [], String(k));
  assert.deepEqual(D.wantedSections({ ...b, scope: ["7", "8"] }, "9A"), [], "Geltungsbereich");
  assert.equal(D.wantedSections({ ...b, scope: JSON.stringify(["9"]) }, "9A").length, 11, "Geltungsbereich als JSON-Text (Datenbank)");
  assert.deepEqual(D.wantedSections({ ...b, sections: "{}", pages: 3 }, "6B").map((w) => w.n + w.part), ["1alle", "2alle", "3alle"], "ohne Abschnitte: das ganze Dokument");
  assert.deepEqual(D.wantedSections({ ...b, sections: { 5: [1], 6: [1] } }, "9A"), [], "nur andere Jahrgänge, keine allgemeinen Teile");
  assert.deepEqual(D.wantedSections({ ...b, sections: { kompetenzen: [2], allgemein: [1] } }, "9A").map((w) => w.n), [2, 1], "nur allgemeine Teile: gelten für jeden Jahrgang");
  // kein anderes Dokument liest die Seiten des Kerncurriculums – und ein Schulcurriculum bleibt, wie es war
  const sc = { kind: "schulcurriculum", pages: 2, sections: { 8: [1] }, scope: [] };
  assert.deepEqual(D.wantedSections(sc, "8A").map((w) => w.n), [1]);
  assert.deepEqual([D.isSek1Class("5A"), D.isSek1Class("10-K"), D.isSek1Class("EA"), D.isSek1Class("Q1-GK"), D.isSek1Class("gs1a2b3c4d"), D.isSek1Class(undefined)], [true, true, false, false, false, false]);
});

test("Kerncurriculum Sek I fehlt in den Jahrgängen 5–10 jedes Fachs, solange keins mit passenden Seiten vorliegt – nicht in E/Q, nicht in der Grundschule", () => {
  const kc = { kind: "kc-sek1", pages: 4, sections: { 5: [2], 6: [2], kompetenzen: [1] }, scope: [] }, sc = { kind: "schulcurriculum", pages: 2, sections: {}, scope: [] };
  for (const [subject, name] of [["powi", "Politik und Wirtschaft"], ["evrel", "Evangelische Religion"], ["ethik", "Ethik"]])
    for (const k of ["5A", "6B", "7-K", "8C", "9D", "10E"]) assert.deepEqual(D.missingFor([sc], subject, name, k), ["Kerncurriculum Sekundarstufe I " + name], subject + " " + k);
  assert.deepEqual(D.missingFor([], "ethik", "Ethik", "7A"), ["Schulcurriculum Ethik für Jahrgang 7", "Kerncurriculum Sekundarstufe I Ethik"]);
  assert.deepEqual(D.missingFor([sc, kc], "ethik", "Ethik", "9A"), [], "allgemeine Teile gelten auch für Jahrgang 9");
  assert.deepEqual(D.missingFor([sc, { ...kc, sections: { 5: [2], 6: [2] } }], "ethik", "Ethik", "9A"), ["Kerncurriculum Sekundarstufe I Ethik"], "nur Seiten für 5/6");
  assert.deepEqual(D.missingFor([sc, { ...kc, scope: ["5", "6"] }], "ethik", "Ethik", "8A"), ["Kerncurriculum Sekundarstufe I Ethik"], "Geltungsbereich ohne Jahrgang 8");
  // Oberstufe und Grundschule: wie bisher
  assert.deepEqual(D.missingFor([], "powi", "Politik und Wirtschaft", "EB"), ["KCGO Politik und Wirtschaft", "schulinternes E-Phasen-Curriculum"]);
  assert.deepEqual(D.missingFor([kc], "ethik", "Ethik", "Q2-GK"), ["KCGO Ethik", "Abiturerlass für den Kurs Q2 GK"]);
  assert.deepEqual(D.missingForGs([kc], { religion: true, grade: 2 }), ["Schulcurriculum Ev. Religion (Grundschule) für Jahrgang 2"]);
  assert.deepEqual(D.wantedGsSections({ ...kc, kind: "gs-curriculum", sections: {} }, "2").length, 4, "die Grundschule nutzt eigene Regeln (wantedGsSections)");
});

/* ---------- Server ---------- */
const TOKEN = "lehrkraft-token-123";
async function ctx() {
  const c = fakeCtx();
  await c.db.prepare("INSERT INTO teacher_tokens(token_hash, device_hash, created_at, expires_at, last_used) VALUES(?1, 'd', ?2, ?3, ?2)").bind(await sha256Hex(TOKEN), c.now, c.now + 3600e3).run();
  return c;
}
const call = async (c, fn, method, path, body, ...args) => {
  const req = new Request("https://unterricks.test" + path, { method, headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  try { const res = await fn({ ...c, request: req, ip: "1.2.3.4", waitUntil: () => {} }, ...args); return { status: res.status, data: await res.json() }; }
  catch (e) { return { status: e.status || 500, data: { error: e.message, code: e.code } }; }
};
const newBase = async (c, body, texts) => {
  const r = await call(c, B.routeBaseCreate, "POST", "/api/teacher/bases", { title: "Dokument", pages: texts.length, ...body });
  if (r.status === 200) await call(c, B.routeBasePages, "PUT", "/x", { from: 1, texts }, r.data.base.id);
  return r;
};

test("Server: Art „Kerncurriculum Sekundarstufe I“ in jedem Fach erlaubt, Geltungsbereich nur Jg. 5–10, nie für einen Grundschulkurs", async () => {
  const c = await ctx();
  for (const subject of ["powi", "evrel", "ethik"]) {
    const r = await newBase(c, { subject, kind: "kc-sek1", scope: ["5", "10", "E", "Q1-GK", "11", 7, "1"], sections: { 7: [1], kompetenzen: [2], "x y": [1] } }, ["Jahrgang 7", "Kompetenzen"]);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.deepEqual([r.data.base.kind, r.data.base.kindLabel], ["kc-sek1", "Kerncurriculum Sekundarstufe I"]);
    assert.deepEqual(r.data.base.scope, ["5", "10", "7"], "nur Jahrgänge 5–10");
    assert.deepEqual(r.data.base.sections, { 7: [1], kompetenzen: [2] });
  }
  assert.equal(B.KINDS["kc-sek1"], "Kerncurriculum Sekundarstufe I");
  await c.db.prepare("INSERT INTO gs_courses(id, grade, classes, religion, subject_name, description, school_year, created_at, updated_at) VALUES('gs1a2b3c4d', 2, '[\"a\"]', 1, 'Religion', '', '2026/27', 1, 1)").run();
  const gs = await newBase(c, { subject: "gs1a2b3c4d", kind: "kc-sek1" }, ["x"]);
  assert.equal(gs.status, 400); assert.equal(gs.data.error, "Für einen Grundschulkurs gibt es nur das Curriculum (Jahrgänge 1–4) oder eine andere Planungsgrundlage.");
  // Bearbeiten: derselbe Geltungsbereich
  const b = (await call(c, B.routeBasesList, "GET", "/api/teacher/bases?subject=ethik")).data.bases.find((x) => x.kind === "kc-sek1");
  const p = await call(c, B.routeBasePatch, "PATCH", "/x", { scope: ["9", "EA", "Q2-LK"] }, b.id);
  assert.deepEqual(p.data.base.scope, ["9"]);
});

test("Server: Planungsbasis der Jahrgänge 5–10 mit Kerncurriculum (nach dem Schulcurriculum, beim Kürzen zuletzt), Oberstufe ohne; fehlt gemeldet", async () => {
  const c = await ctx();
  await newBase(c, { subject: "ethik", kind: "schulcurriculum", title: "Schulcurriculum Ethik", sections: { allgemein: [1], 8: [2] } }, ["U".repeat(200), "Schulcurriculum Jahrgang 8 Gewissen" + "s".repeat(15)]);
  let pb = await B.planningBasis(c.db, "ethik", "8A");
  assert.deepEqual(pb.missing, ["Kerncurriculum Sekundarstufe I Ethik"]);
  await newBase(c, { subject: "ethik", kind: "kc-sek1", title: "KC Ethik Sek I", sections: { kompetenzen: [1], 7: [2], 8: [2] } }, ["Kompetenzbereiche" + "k".repeat(33), "K".repeat(200)]);
  pb = await B.planningBasis(c.db, "ethik", "8A");
  assert.deepEqual(pb.missing, []);
  assert.deepEqual(pb.docs.map((d) => [d.kind, d.title, d.pages]), [["schulcurriculum", "Schulcurriculum Ethik", "1–2"], ["kc-sek1", "KC Ethik Sek I", "1–2"]], "erst das Schulcurriculum, dann das Kerncurriculum");
  assert.ok(pb.text.includes("### KC Ethik Sek I (Kerncurriculum Sekundarstufe I, Seiten 1–2)") && pb.text.indexOf("### Schulcurriculum Ethik") < pb.text.indexOf("### KC Ethik Sek I"));
  // Kürzen: Jahrgang und Übersicht des Schulcurriculums vor dem Kerncurriculum (erst sein Jahrgang, dann die allgemeinen Teile)
  const cut = await B.planningBasis(c.db, "ethik", "8A", 300);
  assert.equal(cut.truncated, true);
  assert.ok(cut.text.includes("U".repeat(200)) && cut.text.includes("Gewissen") && cut.text.includes("Kompetenzbereiche") && !cut.text.includes("KKK"), cut.text);
  // Jahrgang 9: nur die allgemeinen Teile
  pb = await B.planningBasis(c.db, "ethik", "9A");
  assert.deepEqual(pb.docs.map((d) => [d.kind, d.pages]), [["kc-sek1", "1"]]);
  assert.deepEqual(pb.missing, ["Schulcurriculum Ethik für Jahrgang 9"]);
  // E-Phase und Q-Kurse (3.H3): ohne KCGO und ohne Kompetenzliste nur die Seiten „kompetenzen“, damit Claude die Bereiche vorlegen kann
  for (const k of ["EA", "E-K", "Q1-GK"]) assert.deepEqual((await B.planningBasis(c.db, "ethik", k)).docs.filter((d) => d.kind === "kc-sek1").map((d) => d.pages), ["1"], k);
  c.db.raw.prepare("INSERT INTO competences(subject, level, names, source, updated_at) VALUES('ethik', 'sek1', '[\"Bereich Eins\"]', 'lehrkraft', 1)").run();
  for (const k of ["EA", "E-K", "Q1-GK"]) assert.equal((await B.planningBasis(c.db, "ethik", k)).docs.some((d) => d.kind === "kc-sek1"), false, k);
  const prev = await call(c, B.routeBasisPreview, "GET", "/api/teacher/basis?subject=ethik&klass=7-K");
  assert.deepEqual([prev.data.docs.map((d) => [d.kind, d.pages]), prev.data.missing], [[["kc-sek1", "1–2"]], ["Schulcurriculum Ethik für Jahrgang 7"]], "Kurs des Jahrgangs 7");
});

/* ---------- Connector ---------- */
const mcpOf = async (c) => {
  await setSetting(c.db, "mcp", { hash: await sha256Hex("mcp|geheim"), createdAt: 1 });
  return async (name, args) => {
    const req = new Request("https://unterricks.test/mcp/geheim", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: name ? "tools/call" : "tools/list", params: name ? { name, arguments: args } : {} }) });
    return (await (await routeMcp({ ...c, request: req, ip: "1.2.3.4", waitUntil: () => {} }, "geheim")).json()).result;
  };
};
test("Connector: get_planning_basis liefert das Kerncurriculum für Jg. 5–10 mit (nicht in der Oberstufe), get_lesson nennt es, Beschreibung des Werkzeugs", async () => {
  const c = await ctx(), mcp = await mcpOf(c);
  const d = (await mcp(null)).tools.find((t) => t.name === "get_planning_basis").description;
  assert.ok(d.includes("Schulcurriculum (Sek I), Kerncurriculum Sekundarstufe I (Jahrgänge 5–10: Seiten des Jahrgangs bzw. Doppeljahrgangs und die allgemeinen Teile wie Kompetenzen, Bildungsstandards, Inhaltsfelder), KCGO"), d);
  await newBase(c, { subject: "powi", kind: "kc-sek1", title: "KC PoWi", sections: { 7: [1], 8: [1], inhaltsfelder: [2] } }, ["Jahrgangsstufen 7/8 Wahlen", "Inhaltsfelder Demokratie"]);
  const sek = (await call(c, U.routeUnitCreate, "POST", "/api/teacher/units", { subject: "powi", klass: "8B", title: "Wahlen" })).data.unit;
  const ob = (await call(c, U.routeUnitCreate, "POST", "/api/teacher/units", { subject: "powi", klass: "Q2-GK", title: "Europa" })).data.unit;
  let r = await mcp("get_planning_basis", { unit_id: sek.id });
  const t = r.content[0].text;
  assert.ok(t.includes("### KC PoWi (Kerncurriculum Sekundarstufe I, Seiten 1–2)") && t.includes("Jahrgangsstufen 7/8 Wahlen") && t.includes("Inhaltsfelder Demokratie"), t);
  assert.ok(t.includes("## Fehlende Planungsgrundlagen\n- Schulcurriculum Politik und Wirtschaft für Jahrgang 8") && !t.includes("- Kerncurriculum Sekundarstufe I"), t);
  assert.ok(r.structuredContent === undefined && !t.includes("Gekürzt"), "nur Text, ungekürzt ohne Hinweis");
  // gekürzt: auch ein Dokument, von dem keine Seite Platz fand, wird genannt
  await newBase(c, { subject: "powi", kind: "kc-sek1", title: "KC lang", sections: { 7: [1], 8: [1] } }, ["L".repeat(12000)]);
  const cutT = (await mcp("get_planning_basis", { unit_id: sek.id, max_zeichen: 10000 })).content[0].text;
  assert.ok(cutT.includes("(Gekürzt – weitere Seiten über max_zeichen anfordern. Passende Dokumente insgesamt: ") && cutT.includes("„KC lang“ (Seiten 1)") && cutT.includes("„KC PoWi“ (Seiten 1–2)") && !cutT.includes("### KC lang"), cutT.slice(0, 600));
  // Oberstufe: mit KCGO nie das Kerncurriculum Sek I; ohne KCGO und ohne Liste (3.H3) seine Seiten, damit Claude die Kompetenzbereiche vorlegen kann
  r = await mcp("get_planning_basis", { unit_id: ob.id });
  assert.ok(r.content[0].text.includes("### KC PoWi (Kerncurriculum Sekundarstufe I") && r.content[0].text.includes("- KCGO Politik und Wirtschaft"), r.content[0].text);
  await newBase(c, { subject: "powi", kind: "kcgo", title: "KCGO PoWi", sections: { E1: [1] } }, ["Kompetenzbereiche der Oberstufe"]);
  r = await mcp("get_planning_basis", { unit_id: ob.id });
  assert.ok(!r.content[0].text.includes("KC PoWi") && !r.content[0].text.includes("KC lang"), r.content[0].text);
  // get_unit: in Jg. 5–10 eine Zeile zu den Planungsgrundlagen, in der Oberstufe nicht
  const us = (await mcp("get_unit", { unit_id: sek.id })).content[0].text, uq = (await mcp("get_unit", { unit_id: ob.id })).content[0].text;
  assert.ok(us.includes("\nPlanungsgrundlagen (Schulcurriculum und Kerncurriculum Sekundarstufe I) liefert get_planning_basis mit der unit_id.\nEs gelten noch keine Kompetenzbereiche – kläre sie vor dem Planen mit der Lehrkraft (get_planning_basis sagt, was zu tun ist).\n\n## Plan\n"), us);
  assert.ok(!uq.includes("Planungsgrundlagen (") && uq.includes("\n\n## Plan\n"));
  // get_lesson: die Zeile zur Einheit nennt in Jg. 5–10 Schulcurriculum und Kerncurriculum, sonst bleibt sie wie bisher
  for (const [id, u] of [["a1".repeat(8), sek], ["b2".repeat(8), ob]])
    await c.db.prepare("INSERT INTO lessons(id, subject, klass, title, code, unit_id, created_at, updated_at) VALUES(?1, 'powi', ?2, 'Stunde', ?3, ?4, 1, 1)").bind(id, u.klass, id === "a1".repeat(8) ? "ABC123" : "DEF456", u.id).run();
  const gl = (await mcp("get_lesson", { lesson_id: "a1".repeat(8) })).content[0].text, gq = (await mcp("get_lesson", { lesson_id: "b2".repeat(8) })).content[0].text;
  assert.ok(gl.includes("Unterrichtseinheit: " + sek.id + " (Details mit get_unit; Planungsgrundlagen – Schulcurriculum und Kerncurriculum Sekundarstufe I – mit get_planning_basis)"), gl);
  assert.ok(gq.includes("Unterrichtseinheit: " + ob.id + " (Details mit get_unit; Planungsgrundlagen mit get_planning_basis)") && !gq.includes("Kerncurriculum Sekundarstufe I"));
});

/* ---------- Prompts ---------- */
test("Prompts: „Stunde mit Claude planen“ nennt in Jg. 5–10 Schulcurriculum und Kerncurriculum; Absätze für die Weitergabe: Kompetenz vorrangig aus dem Kerncurriculum Sek I", () => {
  assert.deepEqual(["8B", "5-K", "EA", "Q2-GK", "gs1a2b3c4d"].map(P.basisKindsText),
    ["Schulcurriculum und Kerncurriculum Sekundarstufe I", "Schulcurriculum und Kerncurriculum Sekundarstufe I", "Schulcurriculum, KCGO, Abiturerlass", "Schulcurriculum, KCGO, Abiturerlass", "Schulcurriculum, KCGO, Abiturerlass"]);
  const lesson = (klass) => P.claudeLessonPrompt({ lessonId: "0123456789abcdef", subject: "ethik", klass, lesson: { title: "Gewissen", durationMin: 45 }, materials: [], sheets: [], portal: "", unitText: "", messages: [] });
  const s1 = lesson("8B"), q = lesson("Q1-GK");
  assert.equal(s1.split("Brauchst du die Vorgaben im Wortlaut (Schulcurriculum und Kerncurriculum Sekundarstufe I), liefert sie `get_planning_basis` mit der Sitzungs-ID.").length - 1, 1);
  assert.ok(q.includes("Brauchst du die Vorgaben im Wortlaut (Schulcurriculum, KCGO, Abiturerlass)") && !q.includes("Kerncurriculum Sekundarstufe I"), "Oberstufe wie bisher");
  // Absatz für die Weitergabe: Sek I vorrangig aus dem Kerncurriculum, Oberstufe aus dem KCGO, Grundschule aus ihrem Curriculum
  assert.ok(s1.includes("kompetenz: die zentrale Kompetenz der Stunde aus dem Kerncurriculum Sekundarstufe I, sonst dem Schulcurriculum bzw. der hinterlegten Planungsgrundlage (möglichst im Wortlaut"));
  assert.ok(SH.SHARE_RULES.includes("(in der Oberstufe aus dem KCGO, in den Jahrgängen 5–10 vorrangig aus dem Kerncurriculum Sekundarstufe I, sonst aus der hinterlegten Planungsgrundlage bzw. dem Curriculum der Grundschule)"));
  const ctx = { unitId: "u".repeat(16), title: "Gewissen", subject: "ethik", klass: "8-K", gs: false, sessions: [{ n: 1, lessonId: "a".repeat(16), title: "Was ist Gewissen?", planned: true, has: false }] };
  const sp = SH.claudeSharePrompt(ctx);
  assert.ok(sp.includes("Für die Kompetenz gilt vorrangig das Kerncurriculum Sekundarstufe I, sonst das Schulcurriculum bzw. die hinterlegte Planungsgrundlage – ein KCGO gibt es in dieser Jahrgangsstufe nicht."));
  assert.ok(sp.includes("mit dem Kompetenzbereich (aus dem Kerncurriculum Sekundarstufe I, sonst dem Schulcurriculum bzw. der hinterlegten Planungsgrundlage)"));
  const qp = SH.claudeSharePrompt({ ...ctx, klass: "Q2-GK" }), gp = SH.claudeSharePrompt({ ...ctx, subject: "gs", klass: "gs12345678", gs: true });
  assert.ok(qp.includes("Für die Kompetenz gilt das KCGO") && !qp.includes("Kerncurriculum Sekundarstufe I"));
  assert.ok(gp.includes("das hinterlegte Curriculum der Grundschule") && !gp.includes("Sekundarstufe I"));
});

test("Kerncurriculum Sek I: lange Ketten von Fortsetzungszeilen („9/“, „9 bzw.“, „Jahrgangsstufe am“) bleiben schnell (Gegenprüfung: an eine schon über 200 Zeichen lange Zeile wird nichts mehr gehängt)", () => {
  for (const line of ["9/", "9 bzw.", "bzw. 9 (G8)", "Jahrgangsstufe am", "6 Jahrgangsstufe"]) {
    const page = Array.from({ length: 20000 }, () => line).join("\n").slice(0, 20000), a = performance.now();
    D.detectKcSek1(Array.from({ length: 10 }, () => page));
    assert.ok(performance.now() - a < 1500, line + ": " + Math.round(performance.now() - a) + " ms für 10 Seiten");
  }
});
