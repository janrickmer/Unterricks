// Nachtrag 27 (15.11.2026): „Konzentrationsaufgabe“ in jeder geplanten Sitzung der Grundschule – für Kinder, die in Plenumsphasen den Sitzkreis
// verlassen und beim Zuhören ausmalen. Prompt „Stunde mit Claude planen“ (Grundschule) und Überarbeitung der Einheit, get_lesson (gibt es sie schon?),
// add_material_pdf (immer nur Druckliste: 5x, beidseitig, schwarz-weiß; mehr als zwei Seiten → Hinweis), save_verlaufsplan (Erinnerung), nie in der
// Elternansicht. Gymnasium bleibt unverändert; die MCP-Anweisungen werden nicht länger.
// Nachtrag 60 (30.11.2026): Jahrgang 4 hat einen eigenen Aufbau (Seite 1 zwei Ausmalbilder, Seite 2 oben leichtere Rätsel für alle, unten die Aufgaben zur
// roten Karte); Jahrgang 1–3 bleiben byte-gleich (Prüfsumme vom Stand vor Nachtrag 60), ohne Jahrgang stehen beide Aufbauten im Text.
import test from "node:test";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { register } from "node:module";
register("data:text/javascript," + encodeURIComponent('export async function resolve(s, c, n) { return s === "cloudflare:workers" ? { url: "data:text/javascript,export class DurableObject {}", shortCircuit: true } : n(s, c); }'));
const { fakeCtx } = await import("./fake-d1.mjs");
const GS = await import("../../worker/gs.js");
const L = await import("../../worker/lessons.js");
const F = await import("../../worker/files.js");
const PA = await import("../../worker/parents.js");
const { routeMcp } = await import("../../worker/mcp.js");
const { sha256Hex } = await import("../../worker/lib.js");
const { setSetting } = await import("../../worker/db.js");
const S = await import("../../public/shared.js");
const P = await import("../../public/planning.js");
const SL = await import("../../public/selbstlern.js");
const G = await import("../../public/gsplanning.js");
const FX = await import("./stop-fixtures.mjs");

/* ---------- reine Bausteine ---------- */
test("Name und Titel: erkennt die Konzentrationsaufgabe (auch Varianten), Titel einheitlich „Konzentrationsaufgabe – <Thema>“, Name auf der Druckliste", () => {
  for (const n of ["Konzentrationsaufgabe – Josef.pdf", "konzentrationsaufgabe", "  Konzentrations-Aufgabe: Josef", "KONZENTRATIONSAUFGABE Noah", "Konzentrations Aufgabe – x"]) assert.ok(G.isConcName(n), n);
  for (const n of ["Konzentrationsaufgaben.pdf", "Arbeitsblatt Konzentrationsaufgabe", "", null, undefined, 5, "Konzentration"]) assert.ok(!G.isConcName(n), String(n));
  assert.equal(G.concTitleOf("Konzentrationsaufgabe – Josef in Ägypten", "x"), "Konzentrationsaufgabe – Josef in Ägypten");
  assert.equal(G.concTitleOf("Konzentrations-Aufgabe: Josef  in Ägypten.pdf", "x"), "Konzentrationsaufgabe – Josef in Ägypten");
  assert.equal(G.concTitleOf("Konzentrationsaufgabe", "Die Schöpfung"), "Konzentrationsaufgabe – Die Schöpfung", "ohne Thema: das der Sitzung");
  assert.equal(G.concTitleOf("konzentrationsaufgabe -", ""), "Konzentrationsaufgabe");
  // Druckliste: der Gedankenstrich bleibt im Namen (printBase ersetzt nur unzulässige Zeichen)
  assert.equal(S.printFileName({ name: "Konzentrationsaufgabe – Josef in Ägypten.pdf", copies: G.CONC_PRINT.copies, duplex: G.CONC_PRINT.duplex, color: G.CONC_PRINT.color }),
    "5x - sw - beidseitig - Konzentrationsaufgabe – Josef in Ägypten.pdf");
  assert.deepEqual(G.CONC_PRINT, { copies: 5, duplex: true, color: false });
  assert.equal(G.CONC_PAGES_MAX, 2);
});

test("Regeln (Nachtrag 43, seit Nachtrag 60 nur Jahrgang 1–3): zwei A4-Seiten, Seite 1 und obere Hälfte von Seite 2 Ausmalbilder, untere Hälfte Lückentext, Ankreuzaufgabe und Suchsel nach Jahrgang, rote Karte im Seitenrand mit Pflicht-Satz", () => {
  const r = G.CONC_RULES.join("\n");
  for (const s of ["Höchstens zwei DIN-A4-Seiten", "@page { size: A4; margin: 12mm }", "Seite 1 ein Block mit height: 272mm, overflow: hidden und break-after: page",
    "Seite 2 ein Block mit min-height: 272mm, display: flex und flex-direction: column, ohne overflow: hidden – oben das Ausmalbild (flex: 1; min-height: 70mm), darunter die Aufgaben (flex: none).",
    "Ist Seite 2 zu voll, entsteht eine dritte Seite, Unterricks meldet das beim Ablegen, und du kürzt.",
    "„Konzentrationsaufgabe – <Thema der Stunde>“", "Seite 1 ganz und der obere Teil von Seite 2: mindestens zwei Ausmalbilder, die den aktuellen Unterrichtsinhalt zeigen, in der Reihenfolge der Stunde",
    "Bilder zur Geschichte, die die Lehrkraft erzählt", "kräftigen schwarzen Konturen", "keine grauen oder farbigen Füllungen", "ohne Text verständlich",
    "Der untere Teil von Seite 2 hat drei kurze Aufgaben zum Inhalt dieser Stunde, die die Kinder selbst erledigen: einen Lückentext zum Ausfüllen",
    "eine Ankreuzaufgabe", "ein Suchsel", "So wird nichts abgeschnitten", "links der Lückentext und darunter die Ankreuzaufgabe, rechts das Suchsel",
    "abweichend von den Gestaltungsregeln für Materialien und den Grundschul-Regeln (Schriftgröße, Lineatur): Schrift 13 pt (Jahrgang 1/2: 15 pt), Zeilenabstand im Lückentext etwa 9 mm",
    "Die Aufgaben nehmen etwa die untere Hälfte von Seite 2 ein; brauchen sie mehr (meist ab Jahrgang 2), wird das Ausmalbild oben entsprechend kleiner (so von der Lehrkraft gewünscht) – die Zahl der Sätze, Aussagen und Wörter bleibt.", "Die rote Karte steht im Seitenrand neben diesen drei Aufgaben", "abgerundeten Ecken", "rot gefüllt", "aria-label=\"Rote Karte\"", "kein Emoji",
    "direkt darunter klein der Satz „Diese Aufgaben sind nur Pflicht, wenn du eine rote Karte bekommen hast.“"]) assert.ok(r.includes(s), s);
  assert.equal(G.CONC_RED_NOTE, "Diese Aufgaben sind nur Pflicht, wenn du eine rote Karte bekommen hast.");
  assert.ok(!r.includes("Erst nach der roten Karte") && !r.includes("Danach das Symbol einer roten Karte") && !r.includes("jede Seite ein Block mit height: 272mm"), "der alte Aufbau (Karte, dann eine Aufgabe; Seite 2 abgeschnitten) ist weg");
  // Reihenfolge: Seiten, Ausmalbilder, untere Hälfte, Schwierigkeit, rote Karte
  const at = (x) => r.indexOf(x);
  assert.ok(at("Höchstens zwei") < at("Ausmalbilder") && at("Ausmalbilder") < at("Der untere Teil") && at("Der untere Teil") < at("Schwierigkeit") && at("Schwierigkeit") < at("Die rote Karte steht"));
  // Schwierigkeit: ohne Jahrgang alle vier Stufen (Jahrgang 4 seit Nachtrag 60 in seinen eigenen Punkten), mit Jahrgang nur seine (wie mit der Lehrkraft vereinbart)
  const lv = { 1: ["2–3 kurzen Sätzen in Großbuchstaben", "jedes mit einem kleinen Bild", "Ankreuzaufgabe mit 2–3 kurzen Aussagen", "Suchsel 6 × 6 mit 3–4 kurzen Wörtern, nur waagerecht"],
    2: ["Lückentext mit 3–4 Sätzen", "Suchsel 7 × 7 mit 4–5 Wörtern, waagerecht und senkrecht"], 3: ["Lückentext mit 4–5 Sätzen, im Wörterkasten steht ein Wort zu viel", "Suchsel 8 × 8 mit 5–6 Wörtern"],
    4: ["Lückentext mit 5–6 Sätzen, im Wörterkasten steht ein Wort zu viel", "Suchsel 9 × 9 mit 6–8 Wörtern"] };
  for (const g of [1, 2, 3, 4]) {
    const one = G.concRules(g).join("\n");
    // Jahrgang 4 seit Nachtrag 60: unten bei der roten Karte dieselbe Stufe, oben leichter (eigener Test unten)
    assert.ok(one.includes(g === 4 ? "unten bei der roten Karte: " + G.CONC_LEVELS[4] + "." : "Schwierigkeit für diese Lerngruppe (Jahrgang " + g + "): " + G.CONC_LEVELS[g] + "."), "Jahrgang " + g);
    for (const x of lv[g]) { assert.ok(one.includes(x) && r.includes("Jahrgang " + g + ": ") && r.includes(x), g + ": " + x); }
    for (const o of [1, 2, 3, 4].filter((x) => x !== g)) assert.ok(!one.includes(G.CONC_LEVELS[o]), "Jahrgang " + g + " ohne Stufe " + o);
    assert.ok(one.includes("die gesuchten Wörter stehen immer unter dem Suchsel") && one.includes("nie diagonal oder rückwärts"));
    // Jahrgang 1–3: nur die Stufe unterscheidet sich – untereinander und gegenüber dem Teil für Jahrgang 1–3 im Text ohne Jahrgang (Punkte 2–7)
    if (g < 4) assert.deepEqual(G.concRules(g).filter((x) => !x.startsWith("Schwierigkeit")), G.CONC_RULES.slice(1, 7).filter((x) => !x.startsWith("Schwierigkeit")), "nur die Stufe unterscheidet sich");
  }
  assert.ok(r.includes("Schwierigkeit nach dem Jahrgang der Lerngruppe (siehe „Lerngruppe“): Jahrgang 1: "));
  for (const bad of [null, undefined, 0, 5, 2.5, "x", ""]) assert.deepEqual(G.concRules(bad), G.CONC_RULES, String(bad));
  assert.deepEqual(G.concRules("3"), G.concRules(3), "Jahrgang als Text aus der Datenbank");
  // Zweck im Wortlaut der Lehrkraft
  assert.ok(G.CONC_WHY.startsWith("In jeder Klasse gibt es Kinder, die ihre Aufmerksamkeit nur bündeln können, wenn sie in Plenumsphasen den Sitzkreis verlassen und während des Zuhörens etwas ausmalen."));
  assert.ok(G.concSaveArgs("Josef").includes("`bereich` \"druck\", `anzahl` 5, `beidseitig` true, `farbe` false") && G.concSaveArgs("Josef").includes("hier z. B. „Konzentrationsaufgabe – Josef“") && !G.concSaveArgs("").includes("hier z. B."));
  assert.ok(G.concWhere(true).includes("meiner Druckliste („5x - sw - beidseitig - <Kurs> - Konzentrationsaufgabe – ….pdf“), nie bei Eltern oder Kindern.") && G.concWhere().includes("der Druckliste der Lehrkraft"));
});

/* ---------- Nachtrag 60 (30.11.2026): Jahrgang 4 – Seite 1 nur Ausmalbilder, Seite 2 oben leichtere Rätsel für alle, unten die Aufgaben zur roten Karte ---------- */
// Prüfsumme der Regeln für Jahrgang 1–3 (JSON von concRules(1), concRules(2), concRules(3)), erzeugt mit dem Stand vor Nachtrag 60 (git show HEAD:public/gsplanning.js)
const RULES_1_TO_3_SHA = "1dbc082d4c7f06e257ee70e4848f739f5cff78a12e35a5b4c257a63a1db93202";
const OLD_ONLY = ["Seite 1 ganz und der obere Teil von Seite 2", "oben das Ausmalbild (flex: 1; min-height: 70mm)", "mindestens zwei Ausmalbilder", "wird das Ausmalbild oben entsprechend kleiner", "Jahrgang 1/2"];

test("Nachtrag 60: Jahrgang 1–3 byte-gleich zum Stand vor Nachtrag 60 (Prüfsumme), ohne Vorsatz „Jahrgang 4:“ und ohne den neuen Aufbau", () => {
  assert.equal(createHash("sha256").update(JSON.stringify([1, 2, 3].map((g) => G.concRules(g)))).digest("hex"), RULES_1_TO_3_SHA, "concRules(1–3) unverändert");
  for (const g of [1, 2, 3]) {
    const one = G.concRules(g), t = one.join("\n");
    assert.equal(one.length, 6, "sechs Punkte wie seit Nachtrag 43");
    assert.equal(G.concLevelRule(g), one[4]);
    assert.deepEqual(G.concRules(String(g)), one, "Jahrgang als Text");
    for (const x of [G.CONC4_PAGES, G.CONC4_PICTURES, G.CONC4_TOP, G.CONC4_TOP_DESIGN, G.CONC4_BOTTOM, G.CONC4_SIZES, G.CONC4_LEVEL, G.CONC4_RED, G.CONC_GRADE_SPLIT, "Rätsel", "Kreuzworträtsel"]) assert.ok(!t.includes(x), g + ": " + x.slice(0, 40));
    assert.ok(!one.some((r) => r.startsWith(G.CONC4_PREFIX)));
    assert.ok(t.includes("Seite 1 ganz und der obere Teil von Seite 2: mindestens zwei Ausmalbilder") && t.includes("oben das Ausmalbild (flex: 1; min-height: 70mm)"), "bisheriger Aufbau");
  }
});

test("Nachtrag 60: Jahrgang 4 – eigener Aufbau mit allen Pflichtangaben (Seiten, zwei Ausmalbilder, Rätsel oben, rote Karte unten, Maße, Stufe), in dieser Reihenfolge", () => {
  const r4 = G.concRules(4), t = r4.join("\n");
  assert.deepEqual(r4, [G.CONC4_PAGES, G.concRules(2)[1], G.CONC4_PICTURES, G.CONC4_TOP, G.CONC4_TOP_DESIGN, G.CONC4_BOTTOM, G.CONC4_SIZES, G.concLevelRule(4), G.CONC4_RED]);
  assert.deepEqual(G.concRules("4"), r4, "Jahrgang als Text aus der Datenbank");
  // Seitenaufbau: Seite 1 fest, Seite 2 als Flex-Spalte ohne Abschneiden; der Block der roten Karte bleibt beisammen und rutscht notfalls ganz auf Seite 3
  for (const s of ["Höchstens zwei DIN-A4-Seiten im PDF (hochkant): @page { size: A4; margin: 12mm }", "Seite 1 ein Block mit height: 272mm, overflow: hidden und break-after: page",
    "Seite 2 ein Block mit min-height: 272mm, display: flex und flex-direction: column, ohne overflow: hidden – oben die Rätsel (flex: 1 0 auto), darunter der Block mit den Aufgaben zur roten Karte (flex: none; break-inside: avoid).",
    "Ist Seite 2 zu voll, rutscht dieser Block als Ganzes auf eine dritte Seite, Unterricks meldet das beim Ablegen, und du kürzt."]) assert.ok(G.CONC4_PAGES.includes(s), s);
  // Überschrift und Kopf wie bisher
  assert.equal(r4[1], "Überschrift „Konzentrationsaufgabe – <Thema der Stunde>“, Kopf nur „Name:“ und „Datum:“.");
  // Seite 1: nur Ausmalbilder (zwei), das dritte entfällt
  for (const s of ["Seite 1: zwei Ausmalbilder untereinander, die den aktuellen Unterrichtsinhalt zeigen, in der Reihenfolge der Stunde", "Bilder zur Geschichte, die die Lehrkraft erzählt",
    "kräftigen schwarzen Konturen", "keine grauen oder farbigen Füllungen", "ohne Text verständlich", "Ein drittes Ausmalbild gibt es nicht – auf Seite 2 steht keines.",
    "Überschrift und Kopf stehen nur auf Seite 1."]) assert.ok(G.CONC4_PICTURES.includes(s), s);
  // Seite 2 oben: normale Konzentrationsaufgaben für alle, mehrere Rätselarten, Claude wählt und wechselt ab, leichter, anders als unten; Raster und nur zwei Aufteilungen (Prüfbefund: Platz)
  for (const s of ["Seite 2, obere Hälfte – die Konzentrationsaufgaben für alle Kinder, die dieses Blatt bekommen (nicht nur mit roter Karte)", "Seite 2 beginnt ohne Kopf mit einer Überschriftzeile",
    "„Rätsel zu <Thema der Stunde>“; eine Zeile, höchstens 40 Zeichen", "zwei oder drei Rätsel verschiedener Art zum Inhalt dieser Stunde, etwas leichter als die Aufgaben unten", "Zuordnen mit Linien",
    "ein kleines Kreuzworträtsel", "ein Silbenrätsel", "ein Lückentext", "eine Ankreuzaufgabe", "ein Suchsel", "Wähle die Arten passend zur Stunde und wechsle von Stunde zu Stunde ab",
    "mindestens eines ist Zuordnen, Kreuzworträtsel oder Silbenrätsel", "Oben und unten wiederholen sich keine Sätze, Aussagen oder gesuchten Wörter.",
    "zwei gleich breiten Spalten von je 89 mm (display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 5mm 8mm; align-items: start)", "break-inside: avoid",
    "nichts darf über den Rand seiner Spalte ragen (sonst verkleinert der Druck das ganze Blatt)", "entweder zwei Rätsel nebeneinander, je eines in einer Spalte, oder drei",
    "oben nebeneinander zwei aus Lückentext, Ankreuzaufgabe und Zuordnen, darunter über beide Spalten (grid-column: 1 / -1) das dritte, ein Zuordnen oder eine Ankreuzaufgabe",
    "Kreuzworträtsel, Silbenrätsel und Suchsel stehen also immer in einer Spalte neben einem zweiten Rätsel; mehr als drei Rätsel gibt es nicht."]) assert.ok(G.CONC4_TOP.includes(s), s);
  for (const s of ["Zuordnen – links und rechts je ein Begriff in normaler Groß- und Kleinschreibung", "(3,5 mm, 1,5 mm Abstand zum Begriff)", "die rechte Seite gemischt, von Paar zu Paar 11 mm",
    "grid-template-columns: minmax(0, 1fr) 28mm minmax(0, 1fr); grid-auto-rows: minmax(11mm, auto); align-items: center", "nie max-content oder fit-content",
    "in einer Spalte je Begriff höchstens 9 Zeichen", "über beide Spalten höchstens 28 Zeichen", "Kreuzworträtsel – nur in dieser Form: die Wörter waagerecht untereinander", "ein Lösungswort",
    "td { width: 7.5mm; height: 7.5mm; padding: 0 }", "die Nummer 9 pt", "höchstens 11 Kästchen nebeneinander", "je Hinweis eine Zeile mit höchstens 30 Zeichen",
    "Silbenrätsel – die Silben aller Wörter gemischt in Großbuchstaben in einem Kasten", "Hinweis von höchstens 16 Zeichen und einem Strich von 44 mm", "grid-template-columns: minmax(0, 1fr) 44mm",
    "Wörter mit höchstens 11 Buchstaben", "Lückentext, Ankreuzaufgabe und Suchsel wie unten, nur kürzer: jeder Satz höchstens 24 Zeichen ohne die Lücke, jede Aussage höchstens 32 Zeichen, das Suchsel 8 × 8 mit Kästchen von 7 mm."])
    assert.ok(G.CONC4_TOP_DESIGN.includes(s), s);
  // Seite 2 unten: die Aufgaben zur roten Karte wie bisher, mit festem Raster und einzeiligen Sätzen und Aussagen; die rote Karte im Seitenrand daneben mit dem Pflicht-Satz
  for (const s of ["Seite 2, untere Hälfte – die Aufgaben zur roten Karte, durch eine gestrichelte Linie von den Rätseln oben getrennt", "einen Lückentext zum Ausfüllen (Wörterkasten, jede Lücke ein Strich von 28 mm, Lückenwörter mit höchstens 8 Buchstaben)",
    "eine Ankreuzaufgabe (eine Zeile je Aussage, Kästchen als gezeichnete Rahmen, kein Sonderzeichen)", "ein Suchsel (Buchstabengitter mit sichtbaren Linien, nur Wörter aus dieser Stunde)",
    "display: grid; grid-template-columns: 24mm minmax(0, 1fr) 59mm; column-gap: 5mm; margin-top: 4mm; border-top: 1.5pt dashed #000; padding-top: 4mm",
    "links die rote Karte, in der Mitte der Lückentext und darunter die Ankreuzaufgabe, rechts das Suchsel", "höchstens 26 Zeichen ohne die Lücke", "jede Aussage ebenso (höchstens 34 Zeichen)",
    "So braucht dieser Teil auch mit den größten Mengen höchstens etwa 146 mm; für die Rätsel oben samt Überschriftzeile bleiben dann gut 120 mm."]) assert.ok(G.CONC4_BOTTOM.includes(s), s);
  for (const s of ["abweichend von den Gestaltungsregeln für Materialien und den Grundschul-Regeln (Schriftgröße, Lineatur, Überschriften, Abstände) genau dies, sonst reicht der Platz nicht: Schrift 13 pt mit line-height: 1.4",
    "die Überschriftzeile 15 pt mit line-height: 1.2 und margin: 0 0 3mm", "jedes Rätsel und jede Aufgabe beginnt mit genau einer Anweisungszeile als Überschrift",
    "13 pt fett, höchstens 28 Zeichen (über dem Suchsel unten höchstens 18), margin: 0 0 2mm –, ohne zusätzlichen Titel, Nummer oder Erklärtext",
    "Wörter- und Silbenkasten mit 1 px Rahmen, padding: 1mm 2mm und margin: 0 0 2mm", "unten grid-template-columns: repeat(4, minmax(0, 1fr)), oben repeat(3, minmax(0, 1fr))",
    "im Lückentext und im Silbenrätsel von Zeile zu Zeile genau 9 mm (margin: 0; line-height: 9mm) ohne Hilfslinien", "von Aussage zu Aussage genau 9 mm (margin: 0; min-height: 9mm; Kästchen 5 mm, 3 mm Abstand zum Text)",
    "unten zwischen Lückentext und Ankreuzaufgabe 4 mm", "Suchsel-Kästchen 6,5 mm unten (9 × 9) und 7 mm oben, die gesuchten Wörter darunter mit 2 mm Abstand",
    "außer der roten Karte und den Symbolen keine Bilder und sonst keine weiteren Texte, Rahmen oder Abstände."]) assert.ok(G.CONC4_SIZES.includes(s), s);
  // Stufe: oben etwa Jahrgang 3 (eigene Mengen, nicht CONC_LEVELS[3]), unten CONC_LEVELS[4] wie bisher
  assert.equal(G.concLevelRule(4), "Schwierigkeit für diese Lerngruppe (Jahrgang 4): " + G.CONC4_LEVEL + ". Im Suchsel nur Großbuchstaben, die Wörter nie diagonal oder rückwärts; die gesuchten Wörter stehen immer unter dem Suchsel.");
  for (const s of ["oben etwas leichter, etwa wie Jahrgang 3 – bei zwei Rätseln: Zuordnen mit 4–5 Paaren", "Kreuzworträtsel mit 4–5 Wörtern", "Silbenrätsel mit 4–5 Wörtern aus zwei oder drei Silben",
    "Lückentext mit 4 Sätzen (im Wörterkasten ein Wort zu viel)", "Ankreuzaufgabe mit 4 Aussagen", "Suchsel 8 × 8 mit 5–6 Wörtern",
    "bei drei Rätseln die beiden nebeneinander mit 4 Sätzen, 4 Aussagen bzw. 4 Paaren und das dritte darunter mit 3 Paaren bzw. 3 Aussagen", "unten bei der roten Karte: " + G.CONC_LEVELS[4]]) assert.ok(G.CONC4_LEVEL.includes(s), s);
  for (const o of [1, 2, 3]) assert.ok(!t.includes(G.CONC_LEVELS[o]), "ohne Stufe " + o);
  assert.equal(G.CONC4_RED, G.concRules(2)[5].replace("neben diesen drei Aufgaben", "neben den drei Aufgaben der unteren Hälfte von Seite 2"), "rote Karte wie bisher, nur der Ort");
  assert.ok(G.CONC4_RED.endsWith("direkt darunter klein der Satz „" + G.CONC_RED_NOTE + "“") && G.CONC4_RED.includes("aria-label=\"Rote Karte\" – kein Emoji"));
  // nicht mehr: Ausmalbild auf Seite 2, Bild kleiner, Angaben für Jahrgang 1/2; kein Vorsatz „Jahrgang 4:“ (der steht nur ohne Jahrgang)
  for (const x of OLD_ONLY) assert.ok(!t.includes(x), x);
  assert.ok(!r4.some((r) => r.startsWith(G.CONC4_PREFIX)) && !t.includes(G.CONC_GRADE_SPLIT));
  const at = (x) => t.indexOf(x);
  assert.ok(at("Höchstens zwei") < at("Seite 1: zwei Ausmalbilder") && at("Seite 1: zwei Ausmalbilder") < at("Seite 2, obere Hälfte") && at("Seite 2, obere Hälfte") < at("Gestaltung der Rätsel oben")
    && at("Gestaltung der Rätsel oben") < at("Seite 2, untere Hälfte") && at("Seite 2, untere Hälfte") < at("Für alle Rätsel und Aufgaben auf Seite 2") && at("Für alle Rätsel und Aufgaben auf Seite 2") < at("Schwierigkeit für diese Lerngruppe (Jahrgang 4)")
    && at("Schwierigkeit für diese Lerngruppe (Jahrgang 4)") < at("Die rote Karte steht"), "Reihenfolge");
});

/* Prüfbefund zu Nachtrag 60 (Platz): Wer sich wörtlich an den Regeltext hält, bekommt auch mit den größten erlaubten Mengen genau zwei Seiten, und nichts ragt über
   seine Spalte (gedruckt in Chromium wie worker/render.js, ARCHITEKTUR 4zzg). Hier: keine widersprüchlichen oder offenen Angaben mehr, die Platzrechnung mit den
   Maßen des Regeltexts und das Beispielblatt der E2E-Tests (CONC_HTML_4, oberes Ende) nach genau diesen Maßen. */
test("Nachtrag 60, Prüfbefund: Mengen des dritten Rätsels passen zur Stufe, keine offenen Höhen oder Breiten mehr, jede Aufgabe genau eine Anweisungszeile", () => {
  const t = G.concRules(4).join("\n");
  // drittes Rätsel: Aufteilung (CONC4_TOP) und Mengen (Stufe) sagen dasselbe – nur Zuordnen oder Ankreuzaufgabe, mit 3 Paaren bzw. 3 Aussagen
  assert.ok(G.CONC4_TOP.includes("das dritte, ein Zuordnen oder eine Ankreuzaufgabe (Mengen siehe „Schwierigkeit“)") && !/\d\s*(Paaren|Aussagen)/.test(G.CONC4_TOP), "Mengen nur in der Stufe");
  assert.ok(G.CONC4_LEVEL.includes("das dritte darunter mit 3 Paaren bzw. 3 Aussagen") && G.CONC4_LEVEL.includes("bei drei Rätseln die beiden nebeneinander mit 4 Sätzen, 4 Aussagen bzw. 4 Paaren"));
  // nicht mehr: offene oder zu großzügige Angaben der ersten Fassung (ragten hinaus bzw. führten zu einer dritten Seite)
  for (const x of ["höchstens 85 mm", "1–2 Wörter je Seite", "fit-content(40%)", "(etwa 32 mm)", "nur dann bleibt dieser Teil bei der unteren Hälfte", "je höchstens etwa 65 mm hoch", "3–4 Aussagen",
    "Kreuzworträtsel mit Kreuzungen", "etwa 30 Zeichen", "etwa 38 Zeichen", "mit kleiner Nummer", "lang genug für das Wort", "mindestens 11 mm", "Kästchen im Kreuzworträtsel 7–7,5 mm"]) assert.ok(!t.includes(x), x);
  // jede Zeichengrenze steht genau einmal da (an der Stelle, an der sie gilt)
  for (const x of ["höchstens 40 Zeichen", "höchstens 28 Zeichen (über dem Suchsel unten höchstens 18)", "je Begriff höchstens 9 Zeichen", "über beide Spalten höchstens 28 Zeichen", "höchstens 11 Kästchen nebeneinander",
    "höchstens 30 Zeichen", "höchstens 16 Zeichen", "jeder Satz höchstens 24 Zeichen ohne die Lücke", "jede Aussage höchstens 32 Zeichen", "höchstens 26 Zeichen ohne die Lücke", "höchstens 34 Zeichen",
    "Lückenwörter mit höchstens 8 Buchstaben", "Wörter mit höchstens 11 Buchstaben"]) assert.equal(t.split(x).length - 1, 1, x);
  assert.ok(t.includes("genau einer Anweisungszeile als Überschrift") && t.includes("ohne zusätzlichen Titel, Nummer oder Erklärtext"));
});

test("Nachtrag 60, Prüfbefund: Platzrechnung mit den Maßen des Regeltexts – größte Mengen ergeben höchstens etwa 264 von 272 mm auf Seite 2 (gemessen 263,2 mm)", () => {
  const t = G.concRules(4).join("\n");
  // jedes Maß der Rechnung steht so im Regeltext (ändert sich eines, muss neu gemessen werden – ARCHITEKTUR 4zzg)
  for (const x of ["Schrift 13 pt mit line-height: 1.4", "15 pt mit line-height: 1.2 und margin: 0 0 3mm", "13 pt fett, höchstens 28 Zeichen", "margin: 0 0 2mm", "padding: 1mm 2mm und margin: 0 0 2mm",
    "unten grid-template-columns: repeat(4, minmax(0, 1fr)), oben repeat(3, minmax(0, 1fr))", "von Zeile zu Zeile genau 9 mm", "von Aussage zu Aussage genau 9 mm", "von Paar zu Paar 11 mm",
    "unten zwischen Lückentext und Ankreuzaufgabe 4 mm", "gap: 5mm 8mm", "margin-top: 4mm; border-top: 1.5pt dashed #000; padding-top: 4mm", "Kästchen genau 7,5 × 7,5 mm",
    "Suchsel-Kästchen 6,5 mm unten (9 × 9) und 7 mm oben", "Lückentext mit 5–6 Sätzen", "Ankreuzaufgabe mit 4–5 Aussagen", "Suchsel 9 × 9 mit 6–8 Wörtern"]) assert.ok(t.includes(x), x);
  const pt = 25.4 / 72, LINE = 13 * pt * 1.4, ANW = LINE + 2, PX = 25.4 / 96;
  const BOX2 = 2 * LINE + 2 + 2 * PX + 2;                         // Wörterkasten mit zwei Zeilen (7 Wörter in 4 Spalten, 5 Wörter in 3 Spalten)
  const H2 = 15 * pt * 1.2 + 3;                                    // Überschriftzeile
  const bottom = 4 + 1.5 * pt + 4 + (ANW + BOX2 + 6 * 9 + 4 + ANW + 5 * 9);   // Linie + Lückentext (6 Sätze) + Ankreuzaufgabe (5 Aussagen); Suchsel-Spalte und Karte sind kürzer
  const suchselCol = ANW * 2 + 9 * 6.5 + 2 + 4 * LINE;             // auch mit zweizeiliger Anweisung und vier Zeilen gesuchter Wörter kürzer als die Mitte
  assert.ok(suchselCol < bottom - 8.5, "Suchsel-Spalte bestimmt die Höhe nicht");
  const lt4 = ANW + BOX2 + 4 * 9, ak4 = ANW + 4 * 9, zu4 = ANW + 4 * 11, zu3 = ANW + 3 * 11, ak3 = ANW + 3 * 9;
  const top3 = H2 + Math.max(lt4, ak4, zu4) + 5 + Math.max(zu3, ak3);
  const kw5 = ANW + 5 * 7.5 + 2 + 7.5 + 2 + 5 * LINE + 2.5, sil5 = ANW + (3 * LINE + 2 + 2 * PX + 2) + 5 * 9, su8 = ANW + 8 * 7 + 2 + 3 * LINE, zu5 = ANW + 5 * 11;
  const top2 = H2 + Math.max(kw5, sil5, su8, zu5, lt4, ak4);
  assert.ok(Math.abs(bottom - 145.7) < 0.5 && Math.abs(top3 - 117.5) < 0.5, "Rechnung = Messung (unten 145,7 mm, oben 117,5 mm): " + bottom.toFixed(1) + " / " + top3.toFixed(1));
  assert.ok(top3 + bottom <= 272 - 8, "drei Rätsel: " + (top3 + bottom).toFixed(1) + " mm");
  assert.ok(top2 + bottom <= 272 - 20, "zwei Rätsel: " + (top2 + bottom).toFixed(1) + " mm");
  assert.ok(bottom <= 146 && 272 - bottom >= 120, "Angabe im Regeltext: unten höchstens etwa 146 mm, oben gut 120 mm");
});

test("Nachtrag 60, Prüfbefund: Beispielblatt der E2E-Tests (CONC_HTML_4) wörtlich nach dem Regeltext und am oberen Ende (größte Aufteilung, größte Mengen, Zeichengrenzen)", async () => {
  const { CONC_HTML_4, CONC4_PARTS: P, CONC4_WORDS } = await import("../e2e/konzentration.mjs");
  const t = G.concRules(4).join("\n"), n = (x) => [...x].length;
  for (const css of ["@page { size: A4; margin: 12mm }", "height: 272mm", "overflow: hidden", "break-after: page", "min-height: 272mm", "flex: 1 0 auto", "line-height: 1.4", "line-height: 1.2", "margin: 0 0 3mm",
    "display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 5mm 8mm; align-items: start", "break-inside: avoid", "grid-column: 1 / -1", "margin: 0 0 2mm", "padding: 1mm 2mm",
    "column-gap: 2mm", "repeat(4, minmax(0, 1fr))", "repeat(3, minmax(0, 1fr))", "margin: 0; line-height: 9mm", "margin: 0; min-height: 9mm", "grid-template-columns: minmax(0, 1fr) 28mm minmax(0, 1fr)",
    "grid-auto-rows: minmax(11mm, auto); align-items: center", "flex: none", "display: grid; grid-template-columns: 24mm minmax(0, 1fr) 59mm; column-gap: 5mm; margin-top: 4mm; border-top: 1.5pt dashed #000; padding-top: 4mm"])
    assert.ok(t.includes(css) && CONC_HTML_4.includes(css), css);
  // größte Aufteilung oben: Lückentext (4 Sätze) und Ankreuzaufgabe (4 Aussagen) nebeneinander, darunter über beide Spalten Zuordnen (3 Paare); unten 6 Sätze + 1 Wort zu viel, 5 Aussagen, 8 Wörter
  assert.deepEqual([P.topGaps.length, P.topCheck.length, P.pairs.length, P.gaps.length, P.check.length, CONC4_WORDS.length], [4, 4, 3, 6, 5, 8]);
  assert.ok(CONC_HTML_4.includes('<div class="raetsel breit">') && (CONC_HTML_4.match(/class="raetsel/g) || []).length === 6 && !/<img|Kreuzworträtsel/.test(CONC_HTML_4));
  // jede Zeichengrenze genau erreicht (Anweisungen 28, über dem Suchsel 18; Sätze 24/26 ohne Lücke; Aussagen 32/34; Begriffe über beide Spalten 28; Lückenwörter bis 8 Buchstaben)
  for (const [a, , b] of P.topGaps) assert.equal(n(a + b), 24, a);
  for (const [a, , b] of P.gaps) assert.equal(n(a + b), 26, a);
  for (const x of P.topCheck) assert.equal(n(x), 32, x);
  for (const x of P.check) assert.equal(n(x), 34, x);
  for (const x of P.pairs.flat()) assert.equal(n(x), 28, x);
  for (const w of [...P.topGaps, ...P.gaps].map((g) => g[1]).concat(P.topExtra, P.extra)) assert.ok(n(w) <= 8, w);
  assert.equal(n(P.extra), 8);
  assert.deepEqual(P.instr.map(n), [28, 28, 28, 28, 28, 18]);
  for (const w of CONC4_WORDS) assert.ok(/^[A-ZÄÖÜ]{3,9}$/.test(w) && CONC_HTML_4.includes(w), w);
  // oben und unten keine gleichen Lückenwörter oder gesuchten Wörter (Ergänzung von Claude im Regeltext)
  const up = new Set(P.topGaps.map((g) => g[1].toUpperCase())), down = [...P.gaps.map((g) => g[1].toUpperCase()), ...CONC4_WORDS];
  assert.ok(down.every((w) => !up.has(w)));
});

test("Nachtrag 60: ohne Jahrgang beide Aufbauten – zuerst der Hinweis, dann Jahrgang 1–3 wie bisher (Stufen 1–3), dann Jahrgang 4 mit dem Vorsatz „Jahrgang 4:“", () => {
  const r = G.CONC_RULES;
  assert.deepEqual(G.concRules(null), r);
  assert.equal(r[0], G.CONC_GRADE_SPLIT);
  assert.ok(G.CONC_GRADE_SPLIT.includes("Für die Jahrgänge 1–3 gelten die Punkte ohne Vorsatz; für Jahrgang 4 gelten stattdessen nur die Punkte, die mit „Jahrgang 4:“ beginnen"), G.CONC_GRADE_SPLIT);
  // Jahrgang 1–3: die sechs Punkte von Nachtrag 43, die Stufe mit allen drei Jahrgängen und dem Verweis auf Jahrgang 4
  assert.deepEqual(r.slice(1, 7).filter((x) => !x.startsWith("Schwierigkeit")), G.concRules(2).filter((x) => !x.startsWith("Schwierigkeit")));
  assert.equal(r[5], G.concLevelRule(null));
  assert.ok(r[5].startsWith("Schwierigkeit nach dem Jahrgang der Lerngruppe (siehe „Lerngruppe“): " + [1, 2, 3].map((n) => "Jahrgang " + n + ": " + G.CONC_LEVELS[n]).join(". ") + ". Für Jahrgang 4 gelten die Punkte, die mit „Jahrgang 4:“ beginnen."), r[5]);
  assert.ok(!r[5].includes(G.CONC_LEVELS[4]), "die Stufe für Jahrgang 4 steht in seinen eigenen Punkten");
  // Jahrgang 4: dieselben Punkte wie mit Jahrgang 4, je mit dem Vorsatz (die Stufe ohne „für diese Lerngruppe“)
  assert.equal(G.CONC4_PREFIX, "Jahrgang 4: ");
  assert.deepEqual(r.slice(7), G.concRules(4).map((x) => G.CONC4_PREFIX + x.replace("Schwierigkeit für diese Lerngruppe (Jahrgang 4): ", "Schwierigkeit: ")));
  assert.ok(r.slice(1, 7).every((x) => !x.startsWith(G.CONC4_PREFIX)) && r.slice(7).every((x) => x.startsWith(G.CONC4_PREFIX)));
  assert.ok(r.includes("Jahrgang 4: Schwierigkeit: " + G.CONC4_LEVEL + ". Im Suchsel nur Großbuchstaben, die Wörter nie diagonal oder rückwärts; die gesuchten Wörter stehen immer unter dem Suchsel."));
  // beide Aufbauten erkennbar
  const t = r.join("\n");
  assert.ok(t.includes("Seite 1 ganz und der obere Teil von Seite 2: mindestens zwei Ausmalbilder") && t.includes("Jahrgang 4: Seite 1: zwei Ausmalbilder untereinander")
    && t.includes("Jahrgang 4: Seite 2, obere Hälfte – die Konzentrationsaufgaben für alle Kinder") && t.includes("Jahrgang 4: Die rote Karte steht im Seitenrand neben den drei Aufgaben der unteren Hälfte von Seite 2"));
  // Prompt ohne Jahrgang: Abschnitt mit allen Punkten (Bausteine wie im Prompt)
  assert.ok(G.concPromptSection().endsWith(r.map((x) => "- " + x).join("\n")));
});

test("Prompt „Stunde mit Claude planen“ (Grundschule): eigener Abschnitt mit Zweck und Regeln, Speicherschritt (druck, 5, beidseitig, sw) vor dem Verlaufsplan, im Verlaufsplan genannt", () => {
  const g = FX.gsCtx(P.unitContext), p = G.claudeGsLessonPrompt(g);
  const sec = p.slice(p.indexOf("## Konzentrationsaufgabe (gehört zu jeder Sitzung)"), p.indexOf("## Vorgehen"));
  assert.ok(sec.length > 200, "Abschnitt vor „## Vorgehen“");
  for (const s of [G.CONC_WHY, "Gestalte deshalb zusammen mit dem übrigen Material dieser Sitzung die „Konzentrationsaufgabe“", "stelle sie mir mit dem übrigen Material vor", "Ich drucke sie 5-mal beidseitig in Schwarz-Weiß aus; sie ist nur für mich.",
    "Hat die Sitzung schon eine (siehe `get_lesson`), passe sie an, statt eine zweite anzulegen.", ...G.CONC_RULES.map((r) => "- " + r)]) assert.ok(sec.includes(s), s);
  const v = p.slice(p.indexOf("## Vorgehen"));
  const step = v.slice(v.indexOf("   - Die Konzentrationsaufgabe speicherst du mit"), v.indexOf("   - Den Stundenverlauf speicherst du"));
  for (const s of ["`add_material_pdf` (`bereich` \"druck\", `anzahl` 5, `beidseitig` true, `farbe` false, `titel` „Konzentrationsaufgabe – <Thema der Stunde>“, hier z. B. „Konzentrationsaufgabe – Josef in Ägypten“)",
    "Dann steht sie nur auf meiner Druckliste („5x - sw - beidseitig - <Kurs> - Konzentrationsaufgabe – ….pdf“), nie bei Eltern oder Kindern.", "Im Verlaufsplan steht sie in der ersten Plenumsphase als eigener Stichpunkt",
    "„- Konzentrationsaufgabe [[pdf:<file_id>]] für Kinder, die beim Zuhören am Platz ausmalen“"]) assert.ok(step.includes(s), s);
  assert.ok(v.indexOf("`add_picture_cards`") < v.indexOf("Die Konzentrationsaufgabe speicherst du") && v.indexOf("Die Konzentrationsaufgabe speicherst du") < v.indexOf("`save_verlaufsplan`"), "nach den Bildkarten, vor dem Verlaufsplan (file_id für den Verweis)");
  // Thema der Sitzung (topic) geht vor dem Titel; ohne beides nur der Platzhalter
  assert.ok(G.claudeGsLessonPrompt({ ...g, lesson: { ...g.lesson, topic: "Josef deutet Träume" } }).includes("hier z. B. „Konzentrationsaufgabe – Josef deutet Träume“"));
  assert.ok(!G.claudeGsLessonPrompt({ ...g, lesson: { ...g.lesson, title: "", topic: "" } }).includes("hier z. B. „Konzentrationsaufgabe"));
  // Nachtrag 43: mit dem Jahrgang des Kurses nur seine Stufe; ohne (ältere Daten) alle vier
  const p2 = G.claudeGsLessonPrompt({ ...g, course: { ...g.course, grade: 2 } });
  assert.ok(p2.includes(G.concPromptSection(2)) && p2.includes("- Schwierigkeit für diese Lerngruppe (Jahrgang 2): " + G.CONC_LEVELS[2] + ".") && !p2.includes(G.CONC_LEVELS[3]) && !p2.includes("Schwierigkeit nach dem Jahrgang"));
  assert.ok(p.includes("- Schwierigkeit nach dem Jahrgang der Lerngruppe (siehe „Lerngruppe“): Jahrgang 1: "), "ohne Jahrgang: alle Stufen");
  // Nachtrag 60: Jahrgang 4 – der neue Aufbau (alle Punkte), nichts vom bisherigen, kein Vorsatz; ohne Jahrgang beide (Hinweis vorn)
  const p4 = G.claudeGsLessonPrompt({ ...g, course: { ...g.course, grade: 4 } });
  const sec4 = p4.slice(p4.indexOf("## Konzentrationsaufgabe (gehört zu jeder Sitzung)"), p4.indexOf("## Vorgehen"));
  assert.ok(p4.includes(G.concPromptSection(4)) && G.concRules(4).every((r) => sec4.includes("\n- " + r + "\n") || sec4.endsWith("\n- " + r)), "alle Punkte für Jahrgang 4 im Abschnitt");
  for (const x of [...OLD_ONLY, G.CONC_GRADE_SPLIT, "- " + G.CONC4_PREFIX, "Schwierigkeit nach dem Jahrgang", G.CONC_LEVELS[3]]) assert.ok(!sec4.includes(x), x);
  for (const x of ["- Seite 1: zwei Ausmalbilder untereinander", "- Seite 2, obere Hälfte – die Konzentrationsaufgaben für alle Kinder", "- Seite 2, untere Hälfte – die Aufgaben zur roten Karte",
    "- Schwierigkeit für diese Lerngruppe (Jahrgang 4): oben etwas leichter, etwa wie Jahrgang 3", "unten bei der roten Karte: " + G.CONC_LEVELS[4], G.CONC_RED_NOTE]) assert.ok(sec4.includes(x), x);
  // außerhalb des Abschnitts ist der Prompt für Jahrgang 4 derselbe wie für Jahrgang 2 (nur Abschnitt und Lerngruppe hängen am Jahrgang)
  assert.equal(p4.replace(G.concPromptSection(4), ""), p2.replace(G.concPromptSection(2), ""));
  assert.ok(p.includes("\n- " + G.CONC_GRADE_SPLIT + "\n") && p.includes("\n- Jahrgang 4: Seite 1: zwei Ausmalbilder untereinander"), "ohne Jahrgang: beide Aufbauten");
  // mit Zwischenstopp der vorigen Stunde: Abschnitt und Schritt bleiben (genau einmal)
  const ps = G.claudeGsLessonPrompt({ ...g, previousStop: { title: "Vorige", date: "2026-11-10", portal: "**1) A**\n" + S.STOP_LINE + "\n**2) B**" } });
  assert.equal(ps.split("## Konzentrationsaufgabe").length - 1, 1); assert.equal(ps.split("Die Konzentrationsaufgabe speicherst du").length - 1, 1);
});

test("Überarbeitung der Einheit (Grundschule): Schritt 5 nennt die Konzentrationsaufgabe; Gymnasium, Einheitsplanung und Selbstlern-Phase ohne sie", () => {
  const rev = G.claudeUnitRevisionPrompt({ unit: { id: "u".repeat(16), rows: [], plan: {}, params: {}, revise: { items: [] }, lessons: [] }, now: Date.parse("2026-11-02T10:00:00Z") });
  assert.equal(rev.split(G.CONC_REVISION).length - 1, 1);
  // Nachtrag 31: danach folgt der Satz zu Bildkarten (CARDS_REVISION) – Schritt 5 endet jetzt mit ihm (Nachtrag 39: davor auch der Absatz für die Weitergabe)
  assert.ok(rev.includes("„Zusammenfassung der Sitzung für die Lehrkraft“, sowie `weitergabe`, den „Absatz für die Weitergabe“)." + G.CONC_REVISION + G.CARDS_REVISION + "\n"), "am Ende von Schritt 5");
  assert.ok(G.CONC_REVISION.includes("gehört auch ihre „Konzentrationsaufgabe“ dazu") && G.CONC_REVISION.includes("sagt `get_lesson` dieser Sitzung"));
  const s = FX.sekCtx(P.unitContext), u = { id: "u".repeat(16), subject: "powi", klass: "8B", rows: [], plan: {}, params: {}, revise: { items: [] }, lessons: [] };
  for (const [n, p] of [["Gymnasium", P.claudeLessonPrompt(s)], ["Jg. 6", P.claudeLessonPrompt({ ...s, klass: "6B", unit: null, row: null, unitText: "" })], ["Selbstlern-Phase", SL.claudeSelbstlernPrompt({ ...s, row: null })],
    ["Einheit Gymnasium", P.claudeUnitPrompt({ unitId: u.id, subject: "powi", klass: "8B", params: {}, slots: [], bases: [], missing: [] })], ["Überarbeitung Gymnasium", P.claudeGymRevisionPrompt({ unit: u, now: Date.now() })],
    ["Einheit Grundschule", G.claudeGsUnitPrompt({ unitId: u.id, course: { subjectName: "Religion" }, params: {}, slots: [] })]]) assert.ok(!/Konzentrationsaufgabe/.test(p), n);
});

test("get_lesson-Abschnitt: fehlt → Zweck, Ablage und Aufbau; vorhanden → Druckliste und Seiten; falscher Bereich, zu viele Seiten und mehrere gemeldet", () => {
  const miss = G.concSection([{ id: "a".repeat(16), name: "Arbeitsblatt.pdf", area: "student" }], "Josef", S.printFileName).join("\n");
  assert.ok(miss.startsWith("\n## Konzentrationsaufgabe (gehört zu jeder Sitzung der Grundschule; nur für die Lehrkraft)\nFehlt noch. " + G.CONC_WHY));
  for (const s of [G.concSaveArgs("Josef") + " ab. " + G.concWhere(), "Aufbau:", ...G.CONC_RULES.map((r) => "- " + r)]) assert.ok(miss.includes(s), s);
  const f = { id: "b".repeat(16), name: "Konzentrationsaufgabe – Josef.pdf", area: "print", status: "ready", pages: 2, designed: 1, print_copies: 5, print_duplex: 1, print_color: 0 };
  let t = G.concSection([f], "Josef", S.printFileName).join("\n");
  assert.ok(t.includes("- file_id " + f.id + ": „Konzentrationsaufgabe – Josef.pdf“ (auf der Druckliste als „5x - sw - beidseitig - Konzentrationsaufgabe – Josef.pdf“; 2 Seiten) → [[pdf:" + f.id + "]]"), t);
  // Nachtrag 43: eine überarbeitete bekommt den aktuellen Aufbau, sonst bleibt sie (fertige Blätter werden nicht umgebaut)
  assert.ok(!t.includes("Fehlt noch") && !t.includes("Achtung") && t.endsWith("Ändert sich der Inhalt der Stunde, passe sie an (add_material_pdf mit ihrer file_id). Gestaltest du sie dabei neu, gilt der aktuelle Aufbau " +
    "(sonst bleibt sie, wie sie ist):\n" + G.CONC_RULES.map((r) => "- " + r).join("\n")), t);
  const t3 = G.concSection([f], "Josef", S.printFileName, 3).join("\n");
  assert.ok(t3.includes("- Schwierigkeit für diese Lerngruppe (Jahrgang 3): ") && !t3.includes(G.CONC_LEVELS[1]), "Jahrgang des Kurses");
  assert.ok(G.concSection([], "Josef", S.printFileName, 1).join("\n").includes("Aufbau:\n" + G.concRules(1).map((r) => "- " + r).join("\n")), "fehlt: Aufbau mit der Stufe des Jahrgangs");
  // Nachtrag 60: Jahrgang 4 – fehlt, überarbeitet und Text-Rückfall bekommen den neuen Aufbau; eine fertige im alten Aufbau bleibt, bis Claude sie neu gestaltet
  assert.ok(G.concSection([], "Josef", S.printFileName, 4).join("\n").endsWith("Aufbau:\n" + G.concRules(4).map((r) => "- " + r).join("\n")), "fehlt: Aufbau für Jahrgang 4");
  assert.ok(G.concSection([f], "Josef", S.printFileName, 4).join("\n").endsWith("Gestaltest du sie dabei neu, gilt der aktuelle Aufbau (sonst bleibt sie, wie sie ist):\n" + G.concRules(4).map((r) => "- " + r).join("\n")), "überarbeitet: Aufbau für Jahrgang 4");
  assert.ok(G.concSection([{ ...f, kind: "text", designed: 0 }], "Josef", S.printFileName, "4").join("\n").endsWith("Aufbau, wenn du sie mit add_material_pdf neu gestaltest:\n" + G.concRules(4).map((r) => "- " + r).join("\n")), "Text-Rückfall: Aufbau für Jahrgang 4");
  t = G.concSection([{ ...f, pages: 3 }, { ...f, id: "c".repeat(16), area: "student", designed: 0, status: "pending", pages: null }, { ...f, id: "d".repeat(16), area: "archive" }], "Josef", S.printFileName).join("\n");
  assert.ok(t.includes("  Achtung: 3 Seiten – höchstens 2 A4-Seiten; kürze sie (add_material_pdf mit file_id " + f.id + ")."), t);
  assert.ok(t.includes("Achtung: liegt nicht auf der Druckliste, sondern beim Material für die Kinder – Eltern sehen sie nach der Stunde; sie gehört nur auf die Druckliste – sag es der Lehrkraft; wartet auf den Druck"), t);
  assert.ok(t.includes("Es gibt 2 Konzentrationsaufgaben") && !t.includes("d".repeat(16)), "archivierte zählen nicht");
  // von der Lehrkraft hochgeladen (nicht gestaltet): kein Hinweis auf add_material_pdf
  t = G.concSection([{ ...f, designed: 0, pages: 4 }], "", S.printFileName).join("\n");
  assert.ok(t.includes("Achtung: 4 Seiten – höchstens 2 A4-Seiten (von der Lehrkraft hochgeladen).") && !t.includes("passe sie an") && !t.includes("Lückentext"), t);
});

/* ---------- Connector mit der D1-Nachbildung ---------- */
const TOKEN = "lehrkraft-token-123";
const PDF = (pages) => new TextEncoder().encode("%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Count " + pages + " /Kids [] >> endobj\n%%EOF");
let printerPages = 2;
async function setup(grade = 2) {
  const c = fakeCtx({ RENDER_MOCK_URL: "http://127.0.0.1:9/pdf", RENDER_GAP_MS: "0", PARENT_SECRET: "x" });
  await c.db.prepare("INSERT INTO teacher_tokens(token_hash, device_hash, created_at, expires_at, last_used) VALUES(?1, 'd', ?2, ?3, ?2)").bind(await sha256Hex(TOKEN), c.now, c.now + 3600e3).run();
  await setSetting(c.db, "mcp", { hash: await sha256Hex("mcp|geheim"), createdAt: 1 });
  const req = new Request("https://unterricks.test/x", { method: "POST", headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" },
    body: JSON.stringify({ grade, classes: ["a", "b"], religion: true, weekdays: [{ day: 2, minutes: 45, time: "08:00" }], classSize: 22 }) });
  const k = (await (await GS.routeGsCourseCreate({ ...c, request: req, ip: "1.2.3.4", waitUntil: () => {} })).json()).course;
  const day = new Date(c.now - 3 * 864e5).toISOString().slice(0, 10);   // vorbei: Eltern sähen das Material
  const l = await L.createLesson(c.db, { subject: "gs", klass: k.id, title: "Josef in Ägypten", date: day, startTime: "08:00", durationMin: 45 }, c.now);
  const sek = await L.createLesson(c.db, { subject: "powi", klass: "8B", title: "Gewaltenteilung", date: day }, c.now + 1);
  const mcp = async (name, args) => {
    const r = new Request("https://unterricks.test/mcp/geheim", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: name ? "tools/call" : name === null ? "tools/list" : "initialize",
      params: name ? { name, arguments: args } : name === null ? {} : { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } }) });
    return (await (await routeMcp({ ...c, request: r, ip: "1.2.3.4", waitUntil: () => {} }, "geheim")).json()).result;
  };
  return { c, k, l, sek, mcp };
}
// Drucker-Attrappe (RENDER_MOCK_URL): liefert eine PDF mit printerPages Seiten
const orig = globalThis.fetch;
globalThis.fetch = async (url, init) => (String(url).startsWith("http://127.0.0.1:9/") ? new Response(PDF(printerPages)) : orig(url, init));
test.after(() => { globalThis.fetch = orig; });

test("add_material_pdf (Grundschule): Konzentrationsaufgabe immer nur auf der Druckliste – 5x, beidseitig, sw; Antwort mit Druck-Namen und Seiten; Abweichungen gemeldet", async () => {
  const { c, l, sek, mcp } = await setup();
  printerPages = 2;
  let r = await mcp("add_material_pdf", { lesson_id: l.id, bereich: "druck", titel: "Konzentrationsaufgabe – Josef in Ägypten", html: "<h1>x</h1>", anzahl: 5, beidseitig: true, farbe: false });
  const id = r.structuredContent.file_id;
  let f = await F.getFile(c.db, id);
  assert.deepEqual([f.area, f.name, f.print_copies, f.print_duplex, f.print_color, f.pages], ["print", "Konzentrationsaufgabe – Josef in Ägypten.pdf", 5, 1, 0, 2]);
  assert.equal(r.content[0].text, "„Konzentrationsaufgabe – Josef in Ägypten.pdf“ gespeichert und als PDF gedruckt: 2 Seiten, 1 KB, in der Liste „Von der Lehrkraft auszudrucken“ als " +
    "„5x - sw - beidseitig - Reli2 - Konzentrationsaufgabe – Josef in Ägypten.pdf“ – nie für Eltern oder Kinder. Ändern: add_material_pdf mit file_id " + id + ". Verweis im Verlaufsplan: [[pdf:" + id + "]].");
  assert.deepEqual([r.structuredContent.konzentrationsaufgabe, r.structuredContent.zu_lang], [true, false]);
  // Claude nimmt aus Gewohnheit die Schülerzahl und „für die Kinder“: Unterricks legt sie trotzdem nur auf die Druckliste (5x, beidseitig, sw), Titel einheitlich
  const { c: c2, l: l2, mcp: mcp2 } = await setup();
  r = await mcp2("add_material_pdf", { lesson_id: l2.id, bereich: "schueler", titel: "Konzentrations-Aufgabe: Josef", html: "<h1>x</h1>", anzahl: 22, farbe: true });
  f = await F.getFile(c2.db, r.structuredContent.file_id);
  assert.deepEqual([f.area, f.name, f.print_copies, f.print_duplex, f.print_color], ["print", "Konzentrationsaufgabe – Josef.pdf", 5, 1, 0]);
  assert.ok(r.content[0].text.includes("„5x - sw - beidseitig - Reli2 - Konzentrationsaufgabe – Josef.pdf“ – nie für Eltern oder Kinder") &&
    r.content[0].text.includes("(Die Konzentrationsaufgabe legt Unterricks immer so auf die Druckliste: 5x, beidseitig, schwarz-weiß – die Lehrkraft kann das in der Sitzung ändern.)"), r.content[0].text);
  // Nachtrag 48: eine zweite ohne file_id ersetzt die vorhandene (dieselbe Datei, Druckeinstellungen der Lehrkraft bleiben) – es gibt nie zwei
  const first = r.structuredContent.file_id;
  await c2.db.prepare("UPDATE files SET print_copies=7 WHERE id=?1").bind(first).run();
  r = await mcp2("add_material_pdf", { lesson_id: l2.id, titel: "Konzentrationsaufgabe", html: "<h1>neu</h1>" });
  assert.equal(r.structuredContent.file_id, first, "dieselbe file_id");
  f = await F.getFile(c2.db, first);
  assert.deepEqual([f.area, f.name, f.print_copies, f.html.includes("neu")], ["print", "Konzentrationsaufgabe – Josef in Ägypten.pdf", 7, true], "Titel ohne Thema: das der Sitzung; Anzahl der Lehrkraft bleibt");
  assert.ok(r.content[0].text.includes("überarbeitet und als PDF gedruckt") && r.content[0].text.includes("Diese Sitzung hatte schon eine Konzentrationsaufgabe („Konzentrationsaufgabe – Josef.pdf“, file_id " + first +
    ") – die neue Gestaltung ersetzt sie (dieselbe file_id, die Druckeinstellungen der Lehrkraft bleiben), damit es nur eine gibt.") && !r.content[0].text.includes("Achtung: Diese Sitzung hat jetzt"), r.content[0].text);
  assert.equal((await c2.db.prepare("SELECT COUNT(*) AS n FROM files WHERE lesson_id=?1").bind(l2.id).first()).n, 1, "nur eine Datei");
  // von der Lehrkraft hochgeladen (ohne Gestaltung): bleibt unangetastet – die neue kommt dazu, die Antwort sagt es
  await c2.db.prepare("UPDATE files SET html=NULL WHERE id=?1").bind(first).run();
  r = await mcp2("add_material_pdf", { lesson_id: l2.id, titel: "Konzentrationsaufgabe – Josef", html: "<h1>x</h1>" });
  assert.notEqual(r.structuredContent.file_id, first);
  assert.ok(r.content[0].text.includes("Achtung: Diese Sitzung hat jetzt 2 Konzentrationsaufgaben") && r.content[0].text.includes("überzählige kann nur die Lehrkraft in der Sitzung löschen"), r.content[0].text);
  // mehr als zwei Seiten: gespeichert, aber gemeldet
  printerPages = 3;
  r = await mcp("add_material_pdf", { lesson_id: l.id, titel: "Konzentrationsaufgabe – Josef in Ägypten", html: "<h1>lang</h1>", file_id: id });
  assert.ok(r.content[0].text.includes("überarbeitet und als PDF gedruckt: 3 Seiten") && r.content[0].text.includes("Achtung: Die Konzentrationsaufgabe hat 3 Seiten – sie soll auf höchstens 2 A4-Seiten passen (beidseitig gedruckt ein Blatt). " +
    "Bitte kürzen und mit add_material_pdf (file_id " + id + ") erneut senden."), r.content[0].text);
  assert.equal(r.structuredContent.zu_lang, true);
  // Überarbeiten behält die Druckeinstellung der Lehrkraft (sie hat 6 eingestellt), auch wenn Claude andere schickt; bereich wird ignoriert
  await c.db.prepare("UPDATE files SET print_copies=6 WHERE id=?1").bind(id).run();
  printerPages = 2;
  r = await mcp("add_material_pdf", { lesson_id: l.id, bereich: "schueler", titel: "Ausmalbilder Josef", html: "<h1>kurz</h1>", file_id: id, anzahl: 22 });
  f = await F.getFile(c.db, id);
  assert.ok(!r.isError, r.content[0].text);
  assert.deepEqual([f.area, f.print_copies, f.name, f.pages], ["print", 6, "Konzentrationsaufgabe – Ausmalbilder Josef.pdf", 2], "bleibt die Konzentrationsaufgabe (Titel), Einstellung der Lehrkraft bleibt");
  assert.ok(!r.content[0].text.includes("Achtung: Die Konzentrationsaufgabe hat"));
  // ein Arbeitsblatt der Kinder lässt sich nicht in die Konzentrationsaufgabe umbenennen (Eltern sähen es)
  const ab = (await mcp("add_material_pdf", { lesson_id: l.id, bereich: "schueler", titel: "Arbeitsblatt Josef", html: "<h1>AB</h1>", anzahl: 22 })).structuredContent.file_id;
  r = await mcp("add_material_pdf", { lesson_id: l.id, titel: "Konzentrationsaufgabe – Josef", html: "<h1>x</h1>", file_id: ab });
  assert.ok(r.isError && r.content[0].text.startsWith("Die Konzentrationsaufgabe gehört nur auf die Druckliste der Lehrkraft (nie für Eltern oder Kinder) – dieses Material liegt beim Material für die Kinder."), r.content[0].text);
  assert.equal((await F.getFile(c.db, ab)).name, "Arbeitsblatt Josef.pdf");
  // Gymnasium: unverändert (kein Sonderfall, kein Verweis)
  r = await mcp("add_material_pdf", { lesson_id: sek.id, bereich: "schueler", titel: "Konzentrationsaufgabe", html: "<h1>x</h1>", anzahl: 5 });
  f = await F.getFile(c.db, r.structuredContent.file_id);
  assert.deepEqual([f.area, f.print_copies, f.name], ["student", null, "Konzentrationsaufgabe.pdf"]);
  assert.ok(!r.content[0].text.includes("[[pdf:") && !r.content[0].text.includes("nie für Eltern") && r.structuredContent.konzentrationsaufgabe === undefined);
});

test("get_lesson, save_verlaufsplan und Elternansicht: fehlt → Erinnerung; vorhanden, aber nicht im Verlaufsplan → Hinweis; Eltern sehen sie nie (auch nicht verwiesen)", async () => {
  const { c, k, l, mcp } = await setup();
  printerPages = 2;
  let t = (await mcp("get_lesson", { lesson_id: l.id })).content[0].text;
  assert.ok(t.includes("\n## Konzentrationsaufgabe (gehört zu jeder Sitzung der Grundschule; nur für die Lehrkraft)\nFehlt noch. ") && t.includes(G.concSaveArgs("Josef in Ägypten")) && t.includes("- " + G.concRules(2)[0]), t);
  assert.ok(t.includes("Aufbau:\n" + G.concRules(2).map((r) => "- " + r).join("\n")), "Nachtrag 43: Stufe des Kurses (Jahrgang 2)");
  const ab = (await mcp("add_material_pdf", { lesson_id: l.id, bereich: "schueler", titel: "Arbeitsblatt Josef", html: "<h1>AB</h1>", anzahl: 22 })).structuredContent.file_id;
  // Verlaufsplan ohne Konzentrationsaufgabe: Erinnerung (vor der an die Zusammenfassung)
  let r = await mcp("save_verlaufsplan", { lesson_id: l.id, text: "**1) Erzählung (15 Min., Sitzkreis)**\n**2) Arbeitsblatt (15 Min.)**\n- [[pdf:" + ab + "]]", base_version: 0 });
  // Nachtrag 31: „Erzählung“ ohne Bildkarten → zusätzlich die Erinnerung an Bildkarten (zwischen Konzentrationsaufgabe und Zusammenfassung)
  assert.ok(r.content[0].text.includes("Eltern sehen nach der Stunde: „Arbeitsblatt Josef.pdf“." + G.concMissingText("Josef in Ägypten") + G.cardsMissingText("1) Erzählung (15 Min., Sitzkreis)") + " Schreibe zum Schluss auch die „"), r.content[0].text);
  assert.equal(r.structuredContent.konzentrationsaufgabe, false);
  const cid = (await mcp("add_material_pdf", { lesson_id: l.id, bereich: "druck", titel: "Konzentrationsaufgabe – Josef in Ägypten", html: "<h1>x</h1>", anzahl: 5, beidseitig: true, farbe: false })).structuredContent.file_id;
  t = (await mcp("get_lesson", { lesson_id: l.id })).content[0].text;
  assert.ok(t.includes("- file_id " + cid + ": „Konzentrationsaufgabe – Josef in Ägypten.pdf“ (auf der Druckliste als „5x - sw - beidseitig - Reli2 - Konzentrationsaufgabe – Josef in Ägypten.pdf“; 2 Seiten) → [[pdf:" + cid + "]]") && !t.includes("Fehlt noch"), t);
  // vorhanden, aber nicht im Verlaufsplan
  r = await mcp("save_verlaufsplan", { lesson_id: l.id, text: "**1) Erzählung (15 Min., Sitzkreis)**\n**2) Arbeitsblatt (15 Min.)**\n- [[pdf:" + ab + "]]", base_version: 1 });
  assert.ok(r.content[0].text.includes("Eltern sehen nach der Stunde: „Arbeitsblatt Josef.pdf“." + G.concUnplannedText([cid])) && !r.content[0].text.includes("fehlt in dieser Sitzung noch (für Kinder"), r.content[0].text);
  // im Verlaufsplan verwiesen: keine Erinnerung; Eltern sehen nur das Arbeitsblatt
  const PLAN = "**1) Erzählung (15 Min., Sitzkreis)**\n- " + G.CONC_TITLE + " [[pdf:" + cid + "]] für Kinder, die beim Zuhören am Platz ausmalen\n**2) Arbeitsblatt (15 Min.)**\n- [[pdf:" + ab + "]]";
  r = await mcp("save_verlaufsplan", { lesson_id: l.id, text: PLAN, base_version: 2 });
  assert.ok(!r.isError && r.content[0].text.includes("Eltern sehen nach der Stunde: „Arbeitsblatt Josef.pdf“.") && !r.content[0].text.includes("Konzentrationsaufgabe"), r.content[0].text);
  assert.deepEqual([r.structuredContent.konzentrationsaufgabe, r.structuredContent.unknown_refs, r.structuredContent.later_refs], [true, [], []]);
  // Elternansicht (Prüfung parentFiles, Nutzlast und Vorschau der Lehrkraft): nie die Konzentrationsaufgabe
  const lesson = await L.getLesson(c.db, l.id), course = GS.gsCourseOut(await GS.getGsCourse(c.db, k.id));
  assert.deepEqual((await PA.parentFiles(c, lesson)).files.map((f) => f.id), [ab]);
  for (const preview of [false, true]) {
    const v = await PA.parentView(c, lesson, course, { preview });
    assert.equal(v.state, "open");
    assert.ok(!JSON.stringify(v).includes(cid) && !JSON.stringify(v).includes("Konzentrationsaufgabe"), JSON.stringify(v));
  }
  t = (await mcp("get_lesson", { lesson_id: l.id })).content[0].text;
  assert.ok(t.includes("Eltern sehen nach der Stunde: „Arbeitsblatt Josef.pdf“\n"), t);
  // Druckaufträge für den nächsten Arbeitstag und Druckliste: Name wie dort (lessonOut/fileOut)
  const o = L.fileOut(await F.getFile(c.db, cid));
  assert.equal(o.printName, "5x - sw - beidseitig - Reli2 - Konzentrationsaufgabe – Josef in Ägypten.pdf");
  // Ausfall-Eintrag: kein Abschnitt
  await c.db.prepare("UPDATE lessons SET cancelled=1 WHERE id=?1").bind(l.id).run();
  assert.ok(!(await mcp("get_lesson", { lesson_id: l.id })).content[0].text.includes("## Konzentrationsaufgabe"));
});

test("Nachtrag 60: get_lesson in einem Kurs des Jahrgangs 4 – fehlt bzw. überarbeiten: der neue Aufbau (nichts vom bisherigen); Ablage wie bisher (Reli4, 5x, beidseitig, sw)", async () => {
  const { l, mcp } = await setup(4);
  printerPages = 2;
  const sec = (t) => t.slice(t.indexOf("\n## Konzentrationsaufgabe (gehört zu jeder Sitzung der Grundschule; nur für die Lehrkraft)"));
  let t = (await mcp("get_lesson", { lesson_id: l.id })).content[0].text;
  assert.ok(t.includes("Jahrgang 4 (Klassen 4a, 4b)"), "Kurs des Jahrgangs 4");
  assert.ok(sec(t).includes("Fehlt noch. ") && sec(t).includes("Aufbau:\n" + G.concRules(4).map((r) => "- " + r).join("\n")), sec(t));
  for (const x of [...OLD_ONLY, G.CONC_GRADE_SPLIT, "- " + G.CONC4_PREFIX, "Schwierigkeit nach dem Jahrgang"]) assert.ok(!sec(t).includes(x), x);
  const r = await mcp("add_material_pdf", { lesson_id: l.id, bereich: "druck", titel: "Konzentrationsaufgabe – Josef in Ägypten", html: "<h1>x</h1>", anzahl: 5, beidseitig: true, farbe: false });
  const id = r.structuredContent.file_id;
  assert.ok(!r.isError && r.content[0].text.includes("als „5x - sw - beidseitig - Reli4 - Konzentrationsaufgabe – Josef in Ägypten.pdf“ – nie für Eltern oder Kinder") && r.structuredContent.zu_lang === false, r.content[0].text);
  t = (await mcp("get_lesson", { lesson_id: l.id })).content[0].text;
  assert.ok(sec(t).includes("- file_id " + id + ": „Konzentrationsaufgabe – Josef in Ägypten.pdf“ (auf der Druckliste als „5x - sw - beidseitig - Reli4 - Konzentrationsaufgabe – Josef in Ägypten.pdf“; 2 Seiten) → [[pdf:" + id + "]]")
    && sec(t).includes("Gestaltest du sie dabei neu, gilt der aktuelle Aufbau (sonst bleibt sie, wie sie ist):\n" + G.concRules(4).map((x) => "- " + x).join("\n")) && !sec(t).includes("Fehlt noch"), sec(t));
  for (const x of OLD_ONLY) assert.ok(!sec(t).includes(x), x);
  // ein Kurs des Jahrgangs 3 bleibt beim bisherigen Aufbau
  const { l: l3, mcp: mcp3 } = await setup(3);
  const t3 = sec((await mcp3("get_lesson", { lesson_id: l3.id })).content[0].text);
  assert.ok(t3.includes("Aufbau:\n" + G.concRules(3).map((x) => "- " + x).join("\n")) && !t3.includes(G.CONC4_TOP) && !t3.includes("Rätsel"), t3);
});

test("Werkzeuge und Anweisungen: Beschreibungen von add_material_pdf und save_verlaufsplan nennen sie; die MCP-Anweisungen werden nicht länger (gekürzte Clients)", async () => {
  const { mcp } = await setup();
  const tools = (await mcp(null)).tools, by = (n) => tools.find((t) => t.name === n).description;
  assert.ok(by("add_material_pdf").includes("Zu jeder Sitzung der Grundschule gehört die „Konzentrationsaufgabe“") && by("add_material_pdf").includes("5x, beidseitig, schwarz-weiß; nie für Eltern oder Kinder") &&
    by("add_material_pdf").includes("meldet, wenn sie mehr als 2 Seiten hat"));
  assert.ok(by("save_verlaufsplan").includes("Zu jeder Sitzung gehört die „Konzentrationsaufgabe“ (nur auf der Druckliste der Lehrkraft, siehe get_lesson): nenne sie in der ersten Plenumsphase als eigenen Stichpunkt."));
  const init = await mcp(undefined);
  assert.ok(!init.instructions.includes("Konzentration") && init.instructions.length <= 5724, "Anweisungen ohne neuen Text – höchstens so lang wie vor Nachtrag 27 (5724 Zeichen; jetzt " + init.instructions.length + ")");
});

/* ---------- Prüfbefunde (16.11.2026): weitere Wege, auf denen die Konzentrationsaufgabe bei Eltern landen oder anders auf der Druckliste stehen könnte ---------- */
test("Prüfbefund: als Bildkarten abgelehnt (die sähen Eltern); Rückfall add_print_material ebenfalls 5x, beidseitig, sw; Text-Rückfall in get_lesson ohne [[pdf:]]", async () => {
  const { c, l, sek, mcp } = await setup();
  printerPages = 2;
  // Bildkarten mit dem Titel der Konzentrationsaufgabe: nichts angelegt, Hinweis auf add_material_pdf (druck)
  let r = await mcp("add_picture_cards", { lesson_id: l.id, titel: "Konzentrationsaufgabe – Josef (Ausmalbilder)", html: "<h1>x</h1>", erzaehltexte: ["Josef träumt."] });
  assert.ok(r.isError && r.content[0].text.startsWith("Die Konzentrationsaufgabe legst du nicht als Bildkarten ab – Bildkarten sehen Eltern nach der Stunde") &&
    r.content[0].text.includes("`add_material_pdf` (`bereich` \"druck\", `anzahl` 5, `beidseitig` true, `farbe` false"), r.content[0].text);
  assert.equal((await c.db.prepare("SELECT COUNT(*) AS n FROM files WHERE lesson_id=?1").bind(l.id).first()).n, 0, "nichts gespeichert");
  // andere Bildkarten bleiben möglich
  r = await mcp("add_picture_cards", { lesson_id: l.id, titel: "Bildkarten – Josef", html: "<h1>x</h1>", erzaehltexte: ["Josef träumt."] });
  assert.ok(!r.isError, r.content[0].text);
  // Rückfall add_print_material: wie add_material_pdf immer 5x, beidseitig, sw; einheitlicher Titel; Abweichung gemeldet
  r = await mcp("add_print_material", { lesson_id: l.id, titel: "Konzentrationsaufgabe Josef", markdown: "# Ausmalen", anzahl: 22, beidseitig: false });
  const pf = await F.getFile(c.db, r.structuredContent.file_id);
  assert.deepEqual([pf.area, pf.kind, pf.name, pf.print_copies, pf.print_duplex, pf.print_color], ["print", "text", "Konzentrationsaufgabe – Josef", 5, 1, 0]);
  assert.equal(r.content[0].text, "Druckvorlage gespeichert: „5x - sw - beidseitig - Reli2 - Konzentrationsaufgabe – Josef.pdf“ (Liste „Von der Lehrkraft auszudrucken“ – nie für Eltern oder Kinder). " +
    "(Die Konzentrationsaufgabe legt Unterricks immer so auf die Druckliste: 5x, beidseitig, schwarz-weiß – die Lehrkraft kann das in der Sitzung ändern.)");
  // get_lesson: der Text-Rückfall ist da, aber nicht als [[pdf:]] verweisbar
  const g = (await mcp("get_lesson", { lesson_id: l.id })).content[0].text;
  assert.ok(g.includes("- file_id " + pf.id + ": „Konzentrationsaufgabe – Josef“ (auf der Druckliste als „5x - sw - beidseitig - Reli2 - Konzentrationsaufgabe – Josef.pdf“; fertig) – Druckvorlage als Text (Rückfall, ohne Ausmalbilder; im Verlaufsplan nicht verweisbar)") &&
    !g.includes("[[pdf:" + pf.id + "]]"), g);
  // Nachtrag 43 (Prüfbefund): die Aufforderung, sie neu zu gestalten, bringt den aktuellen Aufbau mit (Stufe des Kurses, Jahrgang 2)
  assert.ok(g.includes("Aufbau, wenn du sie mit add_material_pdf neu gestaltest:\n" + G.concRules(2).map((x) => "- " + x).join("\n")), g);
  // Gymnasium: add_print_material unverändert
  r = await mcp("add_print_material", { lesson_id: sek.id, titel: "Konzentrationsaufgabe", markdown: "# x", anzahl: 22, beidseitig: false });
  assert.equal(r.content[0].text, "Druckvorlage gespeichert: „22x - sw - einseitig - PoWi8 - Konzentrationsaufgabe.pdf“ (Liste „Von der Lehrkraft auszudrucken“).");
  // Elternansicht: weder Druckvorlage noch Bildkarten-Versuch – nur die erlaubten Bildkarten, wenn der Verlaufsplan sie nennt
  const les = await L.getLesson(c.db, l.id), course = (await GS.gsCourseMap(c.db)).get(les.klass);
  const pv = await PA.parentView(c, { ...les, portal: "**1) Erzählung**\n- [[pdf:" + pf.id + "]]" }, course, { preview: true });
  assert.ok(!(pv.files || []).length && !(pv.cards || []).some((x) => /konzentration/i.test(x.name)), JSON.stringify(pv));
});
