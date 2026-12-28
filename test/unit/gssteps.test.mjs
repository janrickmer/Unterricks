// Nachtrag 61 (30.11.2026, Grundschule): „Ablauf Schritt für Schritt“ – Claude schreibt die Stunde als Folge kurzer Schritte für die Lehrkraft
// (save_unterrichtsablauf); in „Ich bin jetzt im Unterricht“ geht sie am Smartphone mit „Unterricht starten“ von Schritt zu Schritt. Teil A: strenge Prüfung,
// Speicherform, Anker im Verlaufsplan (Phase und Stichpunkt – ein Zwischenstopp verschiebt nichts), ob die Liste noch passt, Prüfung der Dateien, Sitzung (PATCH,
// Detail-GET, Import, EMPTY_LESSON), Abschnitt in get_lesson, Erinnerung und Antwort des Connectors – und nie für Eltern oder Kolleg:innen.
// Frei erfundene Inhalte.
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
// worker/mcp.js (über worker/live.js) lädt „cloudflare:workers“ – im Test eine leere Klasse
register("data:text/javascript," + encodeURIComponent('export async function resolve(s, c, n) { return s === "cloudflare:workers" ? { url: "data:text/javascript,export class DurableObject {}", shortCircuit: true } : n(s, c); }'));
const S = await import("../../public/shared.js");
const G = await import("../../public/gssteps.js");
const W = await import("../../worker/gssteps.js");
const { fakeCtx } = await import("./fake-d1.mjs");
const L = await import("../../worker/lessons.js");
const GS = await import("../../worker/gs.js");
const U = await import("../../worker/units.js");
const PA = await import("../../worker/parents.js");
const KL = await import("../../worker/colleagues.js");
const { sha256Hex } = await import("../../worker/lib.js");

const STOP = S.STOP_LINE;
const CARDS = "c1".repeat(8), STORY = "c2".repeat(8), AB = "c3".repeat(8), SOL = "c4".repeat(8), REUSED = "c5".repeat(8), FOREIGN = "c6".repeat(8), ARCH = "c7".repeat(8);
const PLAN = "**1) Ankommen (5 Min., Sitzkreis)**\n- Kerze anzünden, Begrüßungslied\n\n**2) Erzählung (15 Min., Sitzkreis)**\n- __Lehrkraft liest den Vorlesetext " + S.pdfRef(STORY) + " vor.__\n" +
  "- Bildkarten " + S.pdfRef(CARDS) + " dazu hinlegen\n- Gespräch: Wie geht es Josef?\n\n**3) Arbeitsphase (20 Min., Einzelarbeit)**\n- Arbeitsblatt " + S.pdfRef(AB) + "\n\n--> Nächste Stunde\n\n**4) Abschluss**\n- Lied";
const ARGS = [
  { art: "tun", phase: 1, text: "Kerze anzünden und das Begrüßungslied anstimmen." },
  { art: "tun", phase: 1, stichpunkt: 1, text: "Fragen: Wie war eure Woche?" },
  { art: "vorlesen", phase: 2, stichpunkt: 1, text: "Jakob hatte zwölf Söhne.\nJosef war sein Liebling.\n\nEr bekam einen bunten Mantel.", bildkarte: { file_id: CARDS, nr: 1 }, datei: STORY },
  { art: "vorlesen", phase: 2, stichpunkt: 1, text: "Die Brüder wurden neidisch.", bildkarte: { file_id: CARDS, nr: 2 }, datei: STORY },
  { art: "tun", phase: 2, stichpunkt: 3, text: "Fragen: Wie geht es Josef jetzt?" },
  { art: "austeilen", phase: 3, stichpunkt: 1, text: "Jedes Kind bekommt ein Blatt.", datei: AB },
];
const STEPS = G.gsStepsFromArgs(ARGS);
const err = (fn, x) => { try { fn(x); return null; } catch (e) { return e.message; } };

/* ---------- reine Funktionen (public/gssteps.js) ---------- */
test("gsStepsFromArgs: streng geprüft – Art, Phase, Stichpunkt, Text (Länge, Zeichen), Bildkarte, Datei, unbekannte Felder; Leerraum zusammengefasst, Absätze beim Vorlesen; [] = löschen", () => {
  assert.deepEqual(STEPS, [
    { k: "do", n: 1, p: 0, t: "Kerze anzünden und das Begrüßungslied anstimmen." },
    { k: "do", n: 1, p: 1, t: "Fragen: Wie war eure Woche?" },
    { k: "read", n: 2, p: 1, t: "Jakob hatte zwölf Söhne.\nJosef war sein Liebling.\n\nEr bekam einen bunten Mantel.", card: { f: CARDS, i: 1 }, file: STORY },
    { k: "read", n: 2, p: 1, t: "Die Brüder wurden neidisch.", card: { f: CARDS, i: 2 }, file: STORY },
    { k: "do", n: 2, p: 3, t: "Fragen: Wie geht es Josef jetzt?" },
    { k: "handout", n: 3, p: 1, t: "Jedes Kind bekommt ein Blatt.", file: AB },
  ]);
  assert.deepEqual(G.gsStepsFromArgs([]), []);
  // Leerraum: „tun“ einzeilig, „vorlesen“ mit Absätzen (höchstens eine Leerzeile), Steuerzeichen weg; stichpunkt null = weggelassen
  assert.deepEqual(G.gsStepsFromArgs([{ art: "tun", phase: 2, stichpunkt: null, text: "  Kerze\n anzünden\t " }, { art: "vorlesen", phase: 2, text: " Es war\r\n\r\n\r\n\r\neinmal  ein \u0007 Hirte. \n" }]),
    [{ k: "do", n: 2, p: 0, t: "Kerze anzünden" }, { k: "read", n: 2, p: 0, t: "Es war\n\neinmal ein Hirte." }]);
  const e = (x) => err(G.gsStepsFromArgs, x), one = (o) => e([{ art: "tun", phase: 1, text: "Lied", ...o }]);
  assert.equal(e("Schritt 1: Lied"), "schritte ist eine Liste [{art, phase, stichpunkt, text, bildkarte, datei}] ([] löscht den Ablauf).");
  assert.equal(e(Array.from({ length: 81 }, () => ({ art: "tun", phase: 1, text: "x" }))), "Der Ablauf hat zu viele Schritte (81, höchstens 80) – fasse Schritte zusammen.");
  assert.equal(e(Array.from({ length: 80 }, () => ({ art: "tun", phase: 1, text: "x" }))), null, "genau 80 Schritte gehen");
  assert.equal(e([{ art: "tun", phase: 1, text: "a" }, "b"]), "Schritt 2: ein Schritt ist ein Objekt {art, phase, text, …}.");
  assert.equal(one({ stichpunkte: 2 }), "Schritt 1: unbekanntes Feld „stichpunkte“ (erlaubt: art, phase, stichpunkt, text, bildkarte, datei).");
  assert.equal(one({ art: "erzählen" }), "Schritt 1: art ist „tun“, „vorlesen“ oder „austeilen“.");
  assert.equal(one({ art: "do" }), "Schritt 1: art ist „tun“, „vorlesen“ oder „austeilen“.", "nur die deutschen Arten");
  for (const phase of [0, 100, "2", 1.5, undefined]) assert.equal(one({ phase }), "Schritt 1: phase ist die Nummer einer Phase (1–99) wie im Verlaufsplan, z. B. 3 für „**3) …**“.", String(phase));
  for (const stichpunkt of [0, 51, "1", 2.5]) assert.equal(one({ stichpunkt }), "Schritt 1: stichpunkt ist die Nummer eines Stichpunkts dieser Phase (1–50, ab 1 gezählt) – ohne stichpunkt gehört der Schritt zur Überschrift der Phase.", String(stichpunkt));
  assert.equal(one({ stichpunkt: 50 }), null);
  assert.equal(one({ text: 7 }), "Schritt 1: text ist kein Text.");
  assert.equal(one({ text: " \n " }), "Schritt 1: text ist leer.");
  for (const text of ["Lied **singen**", "Lied ~~singen~~", "__Lied__", "Lied " + S.pdfRef(AB), "[[PDF:x]]"])
    assert.equal(one({ text }), "Schritt 1: text erscheint als schlichter Text – schreibe ihn ohne die Zeichen des Verlaufsplans (**, ~~, __) und ohne Verweise [[pdf:…]] (Material mit seinem Titel).", text);
  assert.equal(one({ text: "x".repeat(200) }), null, "genau 200 Zeichen gehen");
  assert.equal(one({ text: "x".repeat(201) }), "Schritt 1: text ist zu lang (201 Zeichen, höchstens 200) – ein Schritt ist ein kurzer Stichpunkt; bitte kürzen oder auf zwei Schritte verteilen.");
  assert.equal(one({ art: "austeilen", text: "x".repeat(201), datei: AB }), "Schritt 1: text ist zu lang (201 Zeichen, höchstens 200) – ein Schritt ist ein kurzer Stichpunkt; bitte kürzen oder auf zwei Schritte verteilen.");
  assert.equal(one({ art: "vorlesen", text: "x".repeat(1500) }), null, "ein Abschnitt zum Vorlesen darf 1500 Zeichen haben");
  assert.equal(one({ art: "vorlesen", text: "x".repeat(1501) }), "Schritt 1: text ist zu lang (1501 Zeichen, höchstens 1500) – teile den Vorlesetext auf mehr Abschnitte (Bildkarten) auf.");
  assert.equal(e(Array.from({ length: 27 }, () => ({ art: "vorlesen", phase: 1, text: "x".repeat(1500) }))), "Der Ablauf ist zu lang (40500 Zeichen Text, höchstens 40000) – kürze die Schritte.");
  // Bildkarte und Datei
  const cardMsg = "Schritt 1: bildkarte ist ein Objekt {file_id, nr} – file_id des Bildkartensatzes (16 Zeichen aus get_lesson) und nr der Karte (1–40).";
  for (const bildkarte of ["1", { file_id: CARDS }, { file_id: CARDS, nr: 0 }, { file_id: CARDS, nr: 41 }, { file_id: "ABC", nr: 1 }, { file_id: CARDS, nr: 1, seite: 2 }, [CARDS, 1]])
    assert.equal(one({ bildkarte }), cardMsg, JSON.stringify(bildkarte));
  assert.equal(one({ bildkarte: { file_id: CARDS, nr: 40 } }), null);
  assert.equal(one({ art: "austeilen", datei: AB, bildkarte: { file_id: CARDS, nr: 1 } }), "Schritt 1: Beim Austeilen zeigt Unterricks das Material (datei) – eine bildkarte gehört zu „tun“ oder „vorlesen“.");
  assert.equal(one({ datei: "nicht-hex" }), "Schritt 1: datei ist die file_id einer PDF-Datei (16 Zeichen, Kleinbuchstaben a–f und Ziffern, aus get_lesson).");
  assert.equal(one({ art: "austeilen" }), "Schritt 1: Beim Austeilen nennt datei das Material (seine file_id aus get_lesson).");
  assert.equal(one({ datei: AB }), null, "auch „tun“ darf eine Datei nennen");
  // PATCH der Sitzung: interne Felder, genauso streng; p = 0 ist die Überschrift
  assert.deepEqual(G.gsStepsFromBody(STEPS), STEPS);
  const b = (x) => err(G.gsStepsFromBody, x);
  assert.equal(b({ k: "do" }), "Der Ablauf Schritt für Schritt ist eine Liste [{k, n, p, t, card, file}] ([] bzw. null löscht ihn).");
  assert.equal(b([{ k: "tun", n: 1, t: "x" }]), "Schritt 1: k ist „do“, „read“ oder „handout“.");
  assert.equal(b([{ k: "do", n: 1, p: 0, t: "x" }]), null);
  assert.equal(b([{ k: "do", n: 1, p: -1, t: "x" }]), "Schritt 1: p ist die Nummer eines Stichpunkts dieser Phase (0–50, ab 1 gezählt) – ohne p bzw. mit 0 gehört der Schritt zur Überschrift der Phase.");
  assert.equal(b([{ k: "handout", n: 1, t: "x" }]), "Schritt 1: Beim Austeilen nennt file das Material (seine file_id aus get_lesson).");
  assert.equal(b([{ k: "read", n: 1, t: "x", card: { file_id: CARDS, nr: 1 } }]), "Schritt 1: card ist ein Objekt {f, i} – f des Bildkartensatzes (16 Zeichen aus get_lesson) und i der Karte (1–40).");
  assert.equal(b([{ k: "do", n: 1, t: "x", art: "tun" }]), "Schritt 1: unbekanntes Feld „art“ (erlaubt: k, n, p, t, card, file).");
});

test("Speicherform: gsStepsStore/gsStepsOf (tolerant gelesen, Grenzen gekappt); gsStepFileIds", () => {
  const raw = G.gsStepsStore(STEPS, S.planFingerprint(PLAN), 5);
  assert.deepEqual(JSON.parse(raw), { v: 1, plan: S.planFingerprint(PLAN), at: 5, steps: STEPS });
  assert.deepEqual(G.gsStepsOf(raw), { steps: STEPS, plan: S.planFingerprint(PLAN), at: 5 });
  assert.deepEqual(G.gsStepsOf(JSON.parse(raw)), G.gsStepsOf(raw), "auch als Objekt");
  assert.equal(G.gsStepsStore([], "p1:x", 1), null, "ohne Schritte: keine Liste");
  for (const x of ["kaputt", null, "[]", JSON.stringify({ v: 1, steps: [] }), JSON.stringify({ v: 1, steps: [{ k: "x", n: 1, t: "a" }] })]) assert.equal(G.gsStepsOf(x), null, String(x));
  // fremde Daten: Ungültiges entfällt, Grenzen gekappt, „austeilen“ ohne Datei wird „tun“, eine Bildkarte beim Austeilen entfällt
  const messy = G.cleanGsSteps([{ k: "do", n: 1, p: 99, t: "  a \n b " }, { k: "read", n: 2, t: "x".repeat(1600), card: { f: CARDS, i: 50 } }, { k: "handout", n: 3, t: "Blatt" },
    { k: "handout", n: 3, t: "Blatt", file: AB, card: { f: CARDS, i: 1 } }, { k: "do", n: 0, t: "x" }, { k: "do", n: 1, t: "   " }, { k: "do", n: 1, t: 5 }, null, ["x"], { k: "do", n: 1, t: "y".repeat(300), file: "zz" }]);
  assert.deepEqual(messy, [{ k: "do", n: 1, p: 0, t: "a b" }, { k: "read", n: 2, p: 0, t: "x".repeat(1500) }, { k: "do", n: 3, p: 0, t: "Blatt" }, { k: "handout", n: 3, p: 0, t: "Blatt", file: AB },
    { k: "do", n: 1, p: 0, t: "y".repeat(200) }]);
  assert.equal(G.cleanGsSteps(Array.from({ length: 100 }, () => ({ k: "do", n: 1, t: "x" }))).length, 80);
  assert.equal(G.cleanGsSteps(Array.from({ length: 30 }, () => ({ k: "read", n: 1, t: "x".repeat(1500) }))).length, 26, "höchstens 40 000 Zeichen zusammen");
  assert.deepEqual(G.gsStepFileIds(STEPS), [CARDS, STORY, AB]);
  assert.deepEqual(G.gsStepFileIds(null), []);
  assert.deepEqual([G.GS_STEPS_TITLE, G.GS_STEP_ART, G.GS_STEPS_LIMITS.steps, G.GS_STEPS_LIMITS.chars, G.GS_STEPS_LIMITS.read, G.GS_STEPS_LIMITS.total, G.GS_STEPS_LIMITS.cardNr],
    ["Ablauf Schritt für Schritt", { tun: "do", vorlesen: "read", austeilen: "handout" }, 80, 200, 1500, 40000, 40]);
});

test("gsPhaseBlocks/gsStepAnchor: Inhaltszeilen je Phase – Leer- und Stoppzeilen zählen nicht, „-->“ beendet die Phase, Text davor gehört zu keiner; doppelte Nummer: die erste", () => {
  assert.deepEqual(S.parsePlanMarkup(PLAN).length, 15);
  assert.deepEqual(G.gsPhaseBlocks(PLAN), [
    { n: 1, head: 0, label: "1) Ankommen (5 Min., Sitzkreis)", lines: [1] },
    { n: 2, head: 3, label: "2) Erzählung (15 Min., Sitzkreis)", lines: [4, 5, 6] },
    { n: 3, head: 8, label: "3) Arbeitsphase (20 Min., Einzelarbeit)", lines: [9] },
    { n: 4, head: 13, label: "4) Abschluss", lines: [14] },
  ]);
  const t = "Vorab: Stühle stellen\n**1) TOP 10**\n\n**2) Erzählung**\n- Kerze\n" + STOP + "\n\n- Geschichte\nnoch ein Absatz\n--> Nächste Stunde\n- Hefte einsammeln\n**2) Noch einmal**\n- x";
  assert.deepEqual(G.gsPhaseBlocks(t).map((b) => [b.n, b.head, b.lines]), [[1, 1, []], [2, 3, [4, 7, 8]], [2, 11, [12]]]);
  assert.deepEqual([G.gsStepAnchor(t, 1, 0), G.gsStepAnchor(t, 1, 1), G.gsStepAnchor(t, 2, 0), G.gsStepAnchor(t, 2, 2), G.gsStepAnchor(t, 2, 3), G.gsStepAnchor(t, 2, 4), G.gsStepAnchor(t, 7, 0)],
    [1, null, 3, 7, 8, null, null], "die zweite Phase 2 erreicht kein Anker");
  // ein Zwischenstopp verschiebt keinen Anker: dieselbe Zeile – nur um die Stopp-Zeile versetzt; insertStop davor landet direkt vor ihr
  const before = G.gsStepAnchor(PLAN, 2, 3), withStop = S.insertStop(PLAN, 5).text;
  assert.equal(S.parsePlanMarkup(withStop)[G.gsStepAnchor(withStop, 2, 3)].runs.map((r) => r.text).join(""), "Gespräch: Wie geht es Josef?");
  assert.equal(G.gsStepAnchor(withStop, 2, 3), before + 1);
  const ins = S.insertStop(withStop, G.gsStepAnchor(withStop, 2, 1));
  assert.equal(ins.text.split("\n")[ins.line + 1], "- __Lehrkraft liest den Vorlesetext " + S.pdfRef(STORY) + " vor.__", "der Zwischenstopp wandert vor den Anker");
  assert.equal(G.gsStepAnchor("", 1, 0), null);
  // ein Verweis allein ist Inhalt
  assert.deepEqual(G.gsPhaseBlocks("**1) A**\n- " + S.pdfRef(AB) + "\n- ")[0].lines, [1]);
});

test("gsStepsAnchorErrors und gsStepsFits: Phase fehlt, stichpunkt zu groß, Anker springt zurück; Zwischenstopp zählt nicht, geänderter Plan schon; Phasen ohne Schritte", () => {
  assert.deepEqual(G.gsStepsAnchorErrors(STEPS, PLAN), []);
  const bad = [{ k: "do", n: 3, p: 0, t: "a" }, { k: "do", n: 2, p: 5, t: "b" }, { k: "do", n: 2, p: 1, t: "c" }, { k: "do", n: 9, p: 0, t: "d" }, { k: "do", n: 4, p: 1, t: "e" }, { k: "do", n: 4, p: 0, t: "f" }];
  assert.deepEqual(G.gsStepsAnchorErrors(bad, PLAN), [
    "Schritt 2: Phase 2 hat nur 3 Stichpunkte – stichpunkt 5 gibt es dort nicht.",
    "Schritt 3: steht im Verlaufsplan vor Schritt 1 – ordne die Schritte in der Reihenfolge des Verlaufsplans (phase und stichpunkt springen nie zurück).",
    "Schritt 4: Phase 9 gibt es im Verlaufsplan nicht (dort: 1, 2, 3, 4).",
    "Schritt 6: steht im Verlaufsplan vor Schritt 5 – ordne die Schritte in der Reihenfolge des Verlaufsplans (phase und stichpunkt springen nie zurück).",
  ]);
  assert.deepEqual(G.gsStepsAnchorErrors([{ k: "do", n: 1, p: 1, t: "a" }], "**1) TOP 10**\n**2) B**\n- x"),
    ["Schritt 1: Phase 1 hat keine Stichpunkte – stichpunkt 1 gibt es dort nicht (lass stichpunkt weg, dann gehört der Schritt zur Überschrift)."]);
  assert.deepEqual(G.gsStepsAnchorErrors([{ k: "do", n: 1, p: 2, t: "a" }], "**1) A**\n- x"), ["Schritt 1: Phase 1 hat nur 1 Stichpunkt – stichpunkt 2 gibt es dort nicht."]);
  assert.deepEqual(G.gsStepsAnchorErrors([{ k: "do", n: 1, p: 0, t: "a" }], "- nur Text"), ["Schritt 1: Phase 1 gibt es im Verlaufsplan nicht (dort: keine nummerierten Phasen)."]);
  assert.deepEqual(G.gsStepsAnchorErrors([{ k: "do", n: 2, p: 1, t: "a" }, { k: "do", n: 2, p: 1, t: "b" }, { k: "do", n: 2, p: 0, t: "c" }], PLAN),
    ["Schritt 3: steht im Verlaufsplan vor Schritt 2 – ordne die Schritte in der Reihenfolge des Verlaufsplans (phase und stichpunkt springen nie zurück)."], "mehrere Schritte an einem Stichpunkt gehen");
  const st = { steps: STEPS, plan: S.planFingerprint(PLAN), at: 5 };
  assert.deepEqual(G.gsStepsFits(st, PLAN), { fits: true, why: null, uncovered: [4] });
  assert.equal(G.gsStepsFits(st, S.insertStop(PLAN, 6).text).fits, true, "ein Zwischenstopp ändert nichts");
  assert.equal(G.gsStepsFits(st, PLAN.replace("\n\n**3)", "\n\n\n**3)")).fits, true, "Leerzeilen auch nicht");
  assert.deepEqual(G.gsStepsFits(st, PLAN + "\n- Segen"), { fits: false, why: "changed", uncovered: [4] });
  assert.equal(G.gsStepsFits({ ...st, plan: S.PLAN_FINGERPRINT_STALE }, PLAN).why, "changed", "veraltet aus einem Import");
  // gleicher Fingerabdruck (Leerraum zählt nicht), aber Zeilen zusammengezogen: die Anker passen nicht mehr
  const joined = PLAN.replace("- Bildkarten", "Bildkarten").replace("\n- Gespräch", " - Gespräch").replace("Bildkarten", "- Bildkarten");
  assert.equal(S.planFingerprint(joined), S.planFingerprint(PLAN));
  assert.deepEqual(G.gsStepsFits(st, joined), { fits: false, why: "anchors", uncovered: [4] });
  assert.deepEqual(G.gsStepsFits({ ...st, plan: null }, PLAN), { fits: true, why: null, uncovered: [4] }, "ohne Fingerabdruck zählen die Anker");
  assert.deepEqual(G.gsStepsFits(null, PLAN), { fits: false, why: "none", uncovered: [] });
  assert.deepEqual(G.gsStepsFits({ steps: [] }, PLAN).why, "none");
  // Phasen ohne Inhalt fehlen nicht
  assert.deepEqual(G.gsStepsFits({ steps: [{ k: "do", n: 2, p: 0, t: "x" }], plan: null }, "**1) TOP 10**\n**2) A**\n- y\n**3) Leer**").uncovered, []);
});

test("gsStepsRedesigned: Vorlesetext (datei eines Schritts „vorlesen“) und Bildkarten, die nach dem Speichern neu gestaltet wurden", () => {
  const st = { steps: STEPS, plan: null, at: 1000 }, at = { [CARDS]: 900, [STORY]: 1000, [AB]: 5000 };
  assert.deepEqual(G.gsStepsRedesigned(st, (id) => at[id]), [], "das Arbeitsblatt zählt nicht, gleicher Zeitpunkt auch nicht");
  assert.deepEqual(G.gsStepsRedesigned(st, (id) => ({ ...at, [STORY]: 1001, [CARDS]: 2000 })[id]), [CARDS, STORY]);
  assert.deepEqual(G.gsStepsRedesigned({ ...st, at: null }, () => 9e12), [], "ohne Zeitpunkt: nichts");
  assert.deepEqual(G.gsStepsRedesigned(st, () => null), []);
});

test("Texte für Claude: gsStepsRules (Werkzeugbeschreibung) und gsStepsSaveStep (Prompt) wie vereinbart", () => {
  const r = G.gsStepsRules();
  for (const s of ["Jeder Schritt zeigt der Lehrkraft genau eine Sache, in der Reihenfolge des Verlaufsplans: art \"tun\" = ein kurzer Stichpunkt, was die Lehrkraft sagt oder macht (text, höchstens 200 Zeichen,",
    "„Kerze anzünden und das Begrüßungslied anstimmen.“", "„Fragen: Was hat Josef seinen Brüdern verziehen?“", "art \"vorlesen\" = ein Abschnitt des Vorlesetexts im Wortlaut (text, höchstens 1500 Zeichen)",
    "(bildkarte: file_id und nr der Karte), und nenne den Vorlesetext (datei)", "art \"austeilen\" = die Lehrkraft teilt ein Arbeitsblatt oder anderes Material aus (datei = seine file_id, text = was sie dazu sagt)",
    "an dieser Stelle setzt Unterricks den Zwischenstopp, wenn die Stunde dort endet.", "ohne Verweise [[pdf:…]]; nie Namen von Kindern."]) assert.ok(r.includes(s), s);
  const p = G.gsStepsSaveStep();
  assert.ok(p.startsWith("   - Zuletzt den „Ablauf Schritt für Schritt“ → `save_unterrichtsablauf`, nachdem der Verlaufsplan gespeichert ist: Im Unterricht gehe ich ihn auf dem Smartphone mit „weiter“ und „zurück“ durch;"));
  for (const s of ["(`phase` = Nummer der Phase, `stichpunkt` = der wievielte Stichpunkt dieser Phase, ab 1 – ohne `stichpunkt` die Überschrift;", "(`text`, höchstens 200 Zeichen)",
    "jeder Abschnitt (`text`, höchstens 1500 Zeichen) zu genau einer Bildkarte gehört, die ich dabei hinlege (`bildkarte` mit `file_id` und `nr`), und nenne den Vorlesetext (`datei`).",
    "`art` \"austeilen\": ich teile ein Arbeitsblatt oder anderes Material aus (`datei` = seine file_id, `text` = was ich dazu sage)."]) assert.ok(p.includes(s), s);
  assert.ok(p.endsWith("Ändern wir später den Verlaufsplan oder den Vorlesetext, schreibe auch den Ablauf neu."));
  assert.ok(!p.includes("\n"), "eine Zeile");
});

/* ---------- Worker ---------- */
const TOKEN = "lehrkraft-token-61", NOW = Date.parse("2026-11-20T10:00:00Z");
const callAs = (tok) => async (c, fn, method, path, body, ...args) => {
  const req = new Request("https://unterricks.test" + path, { method, headers: { ...(tok ? { Authorization: "Bearer " + tok } : {}), "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  try { const res = await fn({ ...c, request: req, ip: "1.2.3.4", waitUntil: () => {} }, ...args); return { status: res.status, data: await res.json() }; }
  catch (e) { return { status: e.status || 500, data: { error: e.message, code: e.code, ...(e.extra || {}) } }; }
};
const call = callAs(TOKEN), pub = callAs(null);
async function base() {
  const c = fakeCtx({ SETTINGS_SECRET: "nur-test-geheimnis-1234" });
  c.now = NOW;
  await c.db.prepare("INSERT INTO teacher_tokens(token_hash, device_hash, created_at, expires_at, last_used) VALUES(?1, 'd', ?2, ?3, ?2)").bind(await sha256Hex(TOKEN), c.now, c.now + 3600e3).run();
  return c;
}
const course = async (c, grade = 2) => (await call(c, GS.routeGsCourseCreate, "POST", "/x", { grade, classes: ["a", "b"], religion: true, weekdays: [{ day: 1, minutes: 45, time: "09:50" }], classSize: 22 })).data.course;
const file = (c, id, lessonId, o) => c.db.raw.prepare("INSERT INTO files(id, lesson_id, area, kind, name, mime, size, text, pages, status, created_at, updated_at, cards, card_pages, html, html_at, pdf_at) " +
  "VALUES(?, ?, ?, 'file', ?, 'application/pdf', 100, ?, ?, 'ready', ?, ?, ?, ?, ?, ?, ?)").run(id, lessonId, o.area || "student", o.name, o.text ?? null, o.pages ?? 1, NOW - 9e5, NOW - 9e5,
  o.cards ? JSON.stringify({ v: 1, texts: o.cards, share: true, rev: 0 }) : null, o.cardPages ?? null, o.html ? "<p>x</p>" : null, o.html ? NOW - 9e5 : null, o.html ? NOW - 8e5 : null);
const storedRaw = (c, id) => c.db.raw.prepare("SELECT gs_steps AS s FROM lessons WHERE id=?").get(id).s;
// Sitzung der Grundschule mit Verlaufsplan, Bildkarten, Vorlesetext, Arbeitsblatt, Lösung (nur Lehrkraft), Bildkarten einer früheren Sitzung und PDF eines anderen Kurses
async function gsFixture(c) {
  const k = await course(c), other = await course(c, 3);
  const prev = await L.createLesson(c.db, { subject: "gs", klass: k.id, title: "Abraham", date: "2026-11-16", startTime: "09:50", durationMin: 45 }, c.now - 864e5);
  const l = await L.createLesson(c.db, { subject: "gs", klass: k.id, title: "Josef", date: "2026-11-23", startTime: "09:50", durationMin: 45 }, c.now);
  const o = await L.createLesson(c.db, { subject: "gs", klass: other.id, title: "Mose", date: "2026-11-23", startTime: "08:00", durationMin: 45 }, c.now);
  file(c, CARDS, l.id, { area: "teacher", name: "Bildkarten – Josef", pages: 4, cards: ["a", "b", "c", "d"], cardPages: 4, html: true });
  file(c, STORY, l.id, { area: "teacher", name: "Vorlesetext – Josef", pages: 2, html: true, text: "Jakob hatte zwölf Söhne." });
  file(c, AB, l.id, { area: "student", name: "Arbeitsblatt – Josef" });
  file(c, SOL, l.id, { area: "teacher", name: "Lösung – Josef" });
  file(c, ARCH, l.id, { area: "archive", name: "Alt" });
  file(c, REUSED, prev.id, { area: "teacher", name: "Bildkarten – Abraham", pages: 3, cards: ["a", "b", "c"], cardPages: null });
  file(c, FOREIGN, o.id, { area: "student", name: "Fremd" });
  await L.savePortal(c.db, l.id, PLAN, null, "claude", c.now, true);
  return { l, prev, o, k };
}
const patch = (c, id, body) => call(c, L.routeLessonPatch, "PATCH", "/x", body, id);

test("Sitzung (PATCH gsSteps): nur Grundschule, gespeichert mit Fingerabdruck und Zeitpunkt; [] bzw. null löscht; Fehler (streng, Anker, ohne Phasen, Ausfall) speichern nichts", async () => {
  const c = await base(), { l, k } = await gsFixture(c);
  let r = await patch(c, l.id, { gsSteps: STEPS });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.ok(!("gsSteps" in r.data.lesson), "die PATCH-Antwort bleibt ohne die Liste (lessonOut)");
  assert.deepEqual(JSON.parse(storedRaw(c, l.id)), { v: 1, plan: S.planFingerprint(PLAN), at: NOW, steps: STEPS });
  // Detail-GET: die Lehrkraft bekommt sie (nur in der Grundschule), die Liste der Sitzungen nicht
  const g = await call(c, L.routeLessonGet, "GET", "/x", undefined, l.id);
  assert.deepEqual(g.data.lesson.gsSteps, { steps: STEPS, plan: S.planFingerprint(PLAN), at: NOW });
  const list = await call(c, L.routeLessonsList, "GET", "/api/teacher/lessons?subject=gs&klass=" + k.id);
  assert.ok(list.status === 200 && !JSON.stringify(list.data).includes("Jakob hatte") && !("gsSteps" in list.data.lessons[0]));
  const before = storedRaw(c, l.id);
  for (const [body, msg] of [
    [{ gsSteps: "1) Lied" }, "Der „Ablauf Schritt für Schritt“ ist eine Liste [{k, n, p, t, card, file}] ([] bzw. null löscht ihn)."],
    [{ gsSteps: [{ k: "do", n: 1, t: "x".repeat(201) }] }, "Der „Ablauf Schritt für Schritt“ ist ungültig: Schritt 1: t ist zu lang (201 Zeichen, höchstens 200) – ein Schritt ist ein kurzer Stichpunkt; bitte kürzen oder auf zwei Schritte verteilen."],
    [{ gsSteps: [{ k: "do", n: 2, p: 4, t: "x" }], title: "Neu" }, "Der „Ablauf Schritt für Schritt“ passt nicht zum gespeicherten Verlaufsplan – nichts gespeichert. Schritt 1: Phase 2 hat nur 3 Stichpunkte – stichpunkt 4 gibt es dort nicht. " +
      "(phase = Nummer der Phase, stichpunkt = der wievielte Stichpunkt dieser Phase ab 1 – Leerzeilen und „⏸ Zwischenstopp“ zählen nicht.)"],
    [{ gsSteps: [{ k: "do", n: 1, t: "x", file: FOREIGN }] }, "Der „Ablauf Schritt für Schritt“ verweist auf Dateien, die es so nicht gibt – nichts gespeichert. Schritt 1: Die Datei " + FOREIGN + " ist keine PDF-Datei dieses Kurses (file_id aus get_lesson)."],
  ]) {
    r = await patch(c, l.id, body);
    assert.deepEqual([r.status, r.data.error], [400, msg]);
  }
  assert.equal(storedRaw(c, l.id), before, "nichts geändert");
  assert.equal((await call(c, L.routeLessonGet, "GET", "/x", undefined, l.id)).data.lesson.title, "Josef", "auch die übrigen Felder nicht (nie halb gespeichert)");
  // Zwischenstopp im Verlaufsplan: die Anker gelten weiter
  await L.savePortal(c.db, l.id, S.insertStop(PLAN, 4).text, null, "lehrkraft", c.now, true);
  assert.equal((await patch(c, l.id, { gsSteps: STEPS })).status, 200);
  assert.equal(JSON.parse(storedRaw(c, l.id)).plan, S.planFingerprint(PLAN), "der Fingerabdruck ohne Zwischenstopp");
  // löschen
  assert.equal((await patch(c, l.id, { gsSteps: [] })).status, 200);
  assert.equal(storedRaw(c, l.id), null);
  await patch(c, l.id, { gsSteps: STEPS });
  assert.equal((await patch(c, l.id, { gsSteps: null })).status, 200);
  assert.equal(storedRaw(c, l.id), null);
  // ohne Phasen im Verlaufsplan
  const empty = await L.createLesson(c.db, { subject: "gs", klass: k.id, title: "Leer", date: "2026-11-30" }, c.now);
  r = await patch(c, empty.id, { gsSteps: [{ k: "do", n: 1, t: "x" }] });
  assert.deepEqual([r.status, r.data.error], [400, "Der Verlaufsplan hat noch keine nummerierten Phasen („**1) …**“) – nichts gespeichert. Speichere zuerst den Verlaufsplan."]);
  assert.equal((await patch(c, empty.id, { gsSteps: [] })).status, 200, "löschen geht immer");
  // Ausfall-Eintrag und Gymnasium
  c.db.raw.prepare("UPDATE lessons SET cancelled=1 WHERE id=?").run(empty.id);
  r = await patch(c, empty.id, { gsSteps: [] });
  assert.deepEqual([r.status, r.data.error], [400, "Bei einem Ausfall-Eintrag lässt sich nur der Hinweis der Lehrkraft für die Eltern ändern."]);
  const gym = await L.createLesson(c.db, { subject: "evrel", klass: "8-K", title: "Psalmen", date: "2026-11-24", startTime: "08:00" }, c.now);
  await L.savePortal(c.db, gym.id, "**1) Einstieg**\n- Psalm 23", null, "lehrkraft", c.now);
  r = await patch(c, gym.id, { gsSteps: [{ k: "do", n: 1, t: "x" }] });
  assert.deepEqual([r.status, r.data.error], [400, "Den „Ablauf Schritt für Schritt“ gibt es nur bei Sitzungen der Grundschule."]);
  assert.ok(!("gsSteps" in (await call(c, L.routeLessonGet, "GET", "/x", undefined, gym.id)).data.lesson), "am Gymnasium nie im Detail-GET");
  assert.equal((await call(c, L.routeLessonGet, "GET", "/x", undefined, l.id)).data.lesson.gsSteps, null, "Grundschule ohne Liste: null");
});

test("Dateien der Schritte (checkGsStepFiles, eine Abfrage): Fehler – keine PDF des Kurses, kein Bildkartensatz, Karte gibt es nicht; Hinweise – vorlesen ohne Bildkarte, Material der Lehrkraft austeilen, nicht im Verlaufsplan", async () => {
  const c = await base(), { l } = await gsFixture(c);
  const row = await L.getLesson(c.db, l.id);
  let n = 0;
  const orig = c.db.prepare.bind(c.db);
  c.db.prepare = (sql) => { n++; return orig(sql); };
  let r = await W.checkGsStepFiles(c.db, row, STEPS);
  c.db.prepare = orig;
  assert.deepEqual([r.errors, r.warnings, n], [[], [], 1]);
  assert.deepEqual(r.files.map((f) => f.id).sort(), [CARDS, STORY, AB].sort());
  r = await W.checkGsStepFiles(c.db, row, [{ k: "do", n: 1, p: 0, t: "x" }]);
  assert.deepEqual([r.errors, r.warnings], [[], []], "ohne Dateien keine Abfrage nötig");
  r = await W.checkGsStepFiles(c.db, row, G.gsStepsFromArgs([
    { art: "tun", phase: 1, text: "a", datei: FOREIGN },
    { art: "tun", phase: 1, text: "b", datei: ARCH },
    { art: "vorlesen", phase: 2, stichpunkt: 1, text: "c", bildkarte: { file_id: STORY, nr: 1 } },
    { art: "vorlesen", phase: 2, stichpunkt: 1, text: "d", bildkarte: { file_id: CARDS, nr: 5 } },
    { art: "vorlesen", phase: 2, stichpunkt: 1, text: "e", bildkarte: { file_id: "ab".repeat(8), nr: 1 } },
  ]));
  assert.deepEqual(r.errors, [
    "Schritt 1: Die Datei " + FOREIGN + " ist keine PDF-Datei dieses Kurses (file_id aus get_lesson).",
    "Schritt 2: Die Datei " + ARCH + " ist keine PDF-Datei dieses Kurses (file_id aus get_lesson).",
    "Schritt 3: „Vorlesetext – Josef“ ist kein Bildkartensatz – Bildkarten legst du mit add_picture_cards an (file_id aus get_lesson, Abschnitt „Bildkarten“).",
    "Schritt 4: Die Bildkarten „Bildkarten – Josef“ haben nur 4 Karten – Karte 5 gibt es nicht.",
    "Schritt 5: Die Bildkarte verweist auf " + "ab".repeat(8) + " – das ist keine PDF-Datei dieses Kurses (file_id des Bildkartensatzes aus get_lesson).",
  ]);
  // Kartenzahl ohne gedruckte PDF: die der Kartenbilder; ist beides unbekannt, prüft erst die Anzeige
  c.db.raw.prepare("UPDATE files SET pages=NULL, card_pages=2 WHERE id=?").run(CARDS);
  assert.deepEqual((await W.checkGsStepFiles(c.db, row, [{ k: "read", n: 2, p: 1, t: "x", card: { f: CARDS, i: 3 } }])).errors, ["Schritt 1: Die Bildkarten „Bildkarten – Josef“ haben nur 2 Karten – Karte 3 gibt es nicht."]);
  c.db.raw.prepare("UPDATE files SET pages=NULL, card_pages=NULL WHERE id=?").run(CARDS);
  assert.deepEqual((await W.checkGsStepFiles(c.db, row, [{ k: "read", n: 2, p: 1, t: "x", card: { f: CARDS, i: 40 } }])).errors, []);
  // Hinweise (gespeichert wird trotzdem)
  r = await W.checkGsStepFiles(c.db, row, G.gsStepsFromArgs([
    { art: "vorlesen", phase: 2, stichpunkt: 1, text: "a", datei: STORY },
    { art: "vorlesen", phase: 2, stichpunkt: 1, text: "b", bildkarte: { file_id: REUSED, nr: 3 }, datei: STORY },
    { art: "vorlesen", phase: 2, stichpunkt: 1, text: "c" },
    { art: "austeilen", phase: 3, stichpunkt: 1, text: "d", datei: SOL },
    { art: "tun", phase: 3, stichpunkt: 1, text: "e", bildkarte: { file_id: REUSED, nr: 1 } },
  ]));
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.warnings, [
    "Vorlesen ohne Bildkarte: Schritte 1 und 3.",
    "Austeilen von Material nur für die Lehrkraft: Schritt 4 („Lösung – Josef“) – ausgeteilt werden Arbeitsblätter der Kinder (bereich „schueler“) bzw. Material zum Ausdrucken.",
    "Nicht im Verlaufsplan genannt: „Bildkarten – Abraham“ (Schritte 2 und 5), „Lösung – Josef“ (Schritt 4) – nenne sie dort mit [[pdf:<file_id>]] an der Stelle, an der sie gebraucht werden (save_verlaufsplan).",
  ]);
  r = await W.checkGsStepFiles(c.db, row, [{ k: "handout", n: 3, p: 1, t: "x", file: SOL }]);
  assert.equal(r.warnings[1], "Nicht im Verlaufsplan genannt: „Lösung – Josef“ (Schritt 1) – nenne es dort mit " + S.pdfRef(SOL) + " an der Stelle, an der es gebraucht wird (save_verlaufsplan).");
  // updateLesson gibt die Hinweise zurück (Antwort von save_unterrichtsablauf); ein Fehler speichert nichts
  const u = await L.updateLesson(c.db, l.id, { gsSteps: [{ k: "read", n: 2, p: 1, t: "x" }] }, c.now);
  assert.deepEqual(u.gsStepsWarnings, ["Vorlesen ohne Bildkarte: Schritt 1."]);
  assert.deepEqual((await L.updateLesson(c.db, l.id, { gsSteps: [] }, c.now)).gsStepsWarnings, []);
  assert.ok(!("gsStepsWarnings" in (await L.updateLesson(c.db, l.id, { title: "Josef 2" }, c.now))), "nur, wenn die Liste geschickt wurde");
});

test("get_lesson-Abschnitt (gsStepsSection), Erinnerung von save_verlaufsplan (gsStepsReminder) und Antwort von save_unterrichtsablauf (gsStepsSavedText)", async () => {
  const c = await base(), { l } = await gsFixture(c);
  const files = () => c.db.raw.prepare("SELECT id, name, cards, html_at FROM files").all();
  let row = await L.getLesson(c.db, l.id);
  assert.deepEqual(W.gsStepsSection(row, files()), ["", "## Ablauf Schritt für Schritt (zeigt Unterricks nur in „Ich bin jetzt im Unterricht“ → „Unterricht starten“)",
    "(noch keiner – schreibe ihn mit save_unterrichtsablauf, nachdem der Verlaufsplan gespeichert ist; bis dahin zeigt Unterricks jede Zeile des Verlaufsplans als eigenen Schritt, einen Vorlesetext am Stück)"]);
  assert.equal(W.gsStepsReminder(row, PLAN + "\n- Neu"), "", "ohne Liste: keine Erinnerung");
  assert.equal(W.gsStepsSavedText(row), "Ablauf Schritt für Schritt gelöscht – Unterricks zeigt jede Zeile des Verlaufsplans als eigenen Schritt.");
  const long = "Es war einmal ein Hirte, der hatte viele Schafe und wohnte mit seiner großen Familie in einem Zelt am Rand der Wüste, weit weg von der Stadt.";
  const u = await L.updateLesson(c.db, l.id, { gsSteps: [...STEPS.slice(0, 3), { ...STEPS[3], t: long }, ...STEPS.slice(4)] }, c.now);
  row = u.lesson;
  assert.equal(W.gsStepsSavedText(row, u.gsStepsWarnings), "Ablauf Schritt für Schritt gespeichert: 6 Schritte (3 tun, 2 vorlesen, 1 austeilen) – die Lehrkraft geht ihn in „Ich bin jetzt im Unterricht“ mit " +
    "„Unterricht starten“ durch; „Unterricht hier beenden“ setzt den Zwischenstopp vor die Stelle des gezeigten Schritts. Ohne Schritte: Phase 4 – dort zeigt Unterricks jede Zeile des Verlaufsplans als eigenen Schritt.");
  assert.equal(W.gsStepsSavedText(row, ["Vorlesen ohne Bildkarte: Schritt 9."]).endsWith(" Ohne Schritte: Phase 4 – dort zeigt Unterricks jede Zeile des Verlaufsplans als eigenen Schritt. Vorlesen ohne Bildkarte: Schritt 9."), true);
  assert.deepEqual(W.gsStepsResult(row), { schritte: 6, ohne_schritte: [4] });
  const sec = W.gsStepsSection(row, files());
  assert.deepEqual(sec.slice(2), [
    "- Schritt 1 (Phase 1) tun: Kerze anzünden und das Begrüßungslied anstimmen.",
    "- Schritt 2 (Phase 1, Stichpunkt 1) tun: Fragen: Wie war eure Woche?",
    "- Schritt 3 (Phase 2, Stichpunkt 1) vorlesen mit Bildkarte 1 aus „Bildkarten – Josef“, Vorlesetext „Vorlesetext – Josef“: „Jakob hatte zwölf Söhne. Josef war sein Liebling. Er bekam einen bunten Mantel.“",
    "- Schritt 4 (Phase 2, Stichpunkt 1) vorlesen mit Bildkarte 2 aus „Bildkarten – Josef“, Vorlesetext „Vorlesetext – Josef“: „Es war einmal ein Hirte, der hatte viele Schafe und wohnte mit seiner großen Familie in einem Zelt …“",
    "- Schritt 5 (Phase 2, Stichpunkt 3) tun: Fragen: Wie geht es Josef jetzt?",
    "- Schritt 6 (Phase 3, Stichpunkt 1) austeilen „Arbeitsblatt – Josef“: Jedes Kind bekommt ein Blatt.",
    "(Stand: 20.11.2026, 11:00 Uhr)",
    "Ohne Schritte: Phase 4 – dort zeigt Unterricks jede Zeile des Verlaufsplans als eigenen Schritt.",
  ]);
  assert.ok(W.gsStepsSection(row, []).includes("- Schritt 6 (Phase 3, Stichpunkt 1) austeilen file_id " + AB + ": Jedes Kind bekommt ein Blatt."), "ohne bekannte Datei: ihre file_id");
  // Erinnerung nur, wenn die Liste zum neuen Verlaufsplan nicht mehr passt (ein Zwischenstopp zählt nicht); Gymnasium nie
  assert.equal(W.gsStepsReminder(row, PLAN), "");
  assert.equal(W.gsStepsReminder(row, S.insertStop(PLAN, 9).text), "");
  assert.equal(W.gsStepsReminder(row, PLAN + "\n- Segen"), " Der „Ablauf Schritt für Schritt“ passt nicht mehr zum neuen Verlaufsplan – schreibe ihn zum Schluss mit save_unterrichtsablauf neu.");
  assert.equal(W.gsStepsReminder({ ...row, subject: "evrel" }, PLAN + "\n- Segen"), "");
  // Verlaufsplan danach geändert bzw. Vorlesetext und Bildkarten neu gestaltet: Hinweise
  await L.savePortal(c.db, l.id, PLAN + "\n- Segen", null, "lehrkraft", c.now, true);
  row = await L.getLesson(c.db, l.id);
  assert.ok(W.gsStepsSection(row, files()).includes("Achtung: Der Verlaufsplan wurde danach geändert – Unterricks zeigt solange jede Zeile des Verlaufsplans als eigenen Schritt. Schreibe den Ablauf mit save_unterrichtsablauf neu, wenn du die Planung überarbeitest."));
  assert.ok(!W.gsStepsSection(row, files()).some((x) => x.startsWith("Ohne Schritte")), "passt nicht: kein Hinweis auf Phasen ohne Schritte");
  await L.savePortal(c.db, l.id, PLAN, null, "lehrkraft", c.now, true);
  c.db.raw.prepare("UPDATE files SET html_at=? WHERE id=?").run(NOW + 1000, STORY);
  row = await L.getLesson(c.db, l.id);
  let s = W.gsStepsSection(row, files());
  assert.ok(s.includes("Achtung: Der Vorlesetext „Vorlesetext – Josef“ wurde danach neu gestaltet – Unterricks zeigt solange jede Zeile des Verlaufsplans als eigenen Schritt. Schreibe den Ablauf mit save_unterrichtsablauf neu (der Wortlaut der Abschnitte zum Vorlesen soll zum Vorlesetext passen)."), s.join("\n"));
  c.db.raw.prepare("UPDATE files SET html_at=? WHERE id=?").run(NOW + 1000, CARDS);
  s = W.gsStepsSection(row, files());
  assert.ok(s.includes("Achtung: Die Bildkarten „Bildkarten – Josef“ und der Vorlesetext „Vorlesetext – Josef“ wurden danach neu gestaltet – Unterricks zeigt solange jede Zeile des Verlaufsplans als eigenen Schritt. " +
    "Schreibe den Ablauf mit save_unterrichtsablauf neu (der Wortlaut der Abschnitte zum Vorlesen soll zum Vorlesetext passen)."), s.join("\n"));
  // Anker passen nicht (gleicher Fingerabdruck, Zeilen zusammengezogen)
  c.db.raw.prepare("UPDATE files SET html_at=? WHERE id IN (?, ?)").run(NOW - 9e5, STORY, CARDS);
  await L.savePortal(c.db, l.id, PLAN.replace("\n- Gespräch", " - Gespräch"), null, "lehrkraft", c.now, true);
  s = W.gsStepsSection(await L.getLesson(c.db, l.id), files());
  assert.ok(s.includes("Achtung: Der Ablauf passt nicht zu den Phasen und Stichpunkten des Verlaufsplans (Schritt 5: Phase 2 hat nur 2 Stichpunkte – stichpunkt 3 gibt es dort nicht.) – Unterricks zeigt solange jede Zeile des Verlaufsplans als eigenen Schritt. Schreibe den Ablauf mit save_unterrichtsablauf neu."), s.join("\n"));
});

test("Laden aus einer Sitzungsdatei löscht die Liste (sie reist nicht mit); eine Sitzung nur mit Liste ist nicht „leer“ (EMPTY_LESSON)", async () => {
  const c = await base(), { l, k } = await gsFixture(c);
  await patch(c, l.id, { gsSteps: STEPS });
  assert.notEqual(storedRaw(c, l.id), null);
  const r = await call(c, L.routeLessonImport, "POST", "/x", { from: "gs", lesson: { title: "Josef (geladen)", portal: PLAN } }, l.id);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(storedRaw(c, l.id), null);
  assert.equal((await call(c, L.routeLessonGet, "GET", "/x", undefined, l.id)).data.lesson.gsSteps, null);
  // „leer“ beim Überarbeiten einer Einheit
  const u = (await call(c, U.routeUnitCreate, "POST", "/x", { subject: "gs", klass: k.id, title: "Josef", params: { start: "2026-11-24", end: "2026-11-24", weekdays: [{ day: 2, minutes: 45, time: "08:00" }] } })).data.unit;
  const empty = await L.createLesson(c.db, { subject: "gs", klass: k.id, title: "Leer", date: "2026-11-24", unitId: u.id, unitRow: "aaaaaaaa" }, c.now);
  c.db.raw.prepare("DELETE FROM chat WHERE lesson_id=?").run(empty.id);
  assert.equal((await U.linkedLessons(c.db, u.id, true))[0].hasContent, false);
  c.db.raw.prepare("UPDATE lessons SET gs_steps=? WHERE id=?").run(G.gsStepsStore(STEPS, "p1:x", NOW), empty.id);
  assert.equal((await U.linkedLessons(c.db, u.id, true))[0].hasContent, true);
});

test("Nie für Eltern oder Kolleg:innen: Elternansicht samt Vorschau, Freigabe-Link für Kolleg:innen; nur bestimmte Module kennen die Liste", async () => {
  const c = await base();
  const k = await course(c), day = new Date(c.now - 864e5).toISOString().slice(0, 10);
  const l = await L.createLesson(c.db, { subject: "gs", klass: k.id, title: "Mose", date: day, startTime: "08:00", durationMin: 45 }, c.now - 2 * 864e5);
  await L.savePortal(c.db, l.id, "**1) Ankommen**\n- Lied\n**2) Erzählung**\n- Mose im Körbchen", null, "claude", c.now, true);
  const r = await patch(c, l.id, { gsSteps: [{ k: "do", n: 1, t: "ABLAUFGEHEIM Lied anstimmen." }, { k: "read", n: 2, p: 1, t: "ABLAUFGEHEIM Es war einmal ein Körbchen." }], parentSummary: "Wir haben von Mose gehört." });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const tok = (await call(c, PA.routeTeacherParentLink, "POST", "/x", {}, l.id)).data.token;
  const link = (await call(c, KL.routeColleagueLinkCreate, "POST", "/api/teacher/colleague-links", { scope: "lesson", id: l.id, name: "Frau Beispiel" })).data.link;
  const outs = [await pub(c, PA.routeParentLesson, "POST", "/x", { token: tok }), await call(c, PA.routeTeacherParentPreview, "GET", "/x", undefined, l.id),
    await pub(c, KL.routeColleagueView, "POST", "/api/kollegium/ansicht", { token: link.url.split("/kollegium/")[1] }),
    await call(c, L.routeLessonsList, "GET", "/api/teacher/lessons?school=gs")];
  assert.ok(outs.every((x) => x.status === 200), JSON.stringify(outs.map((x) => x.status)));
  assert.ok(JSON.stringify(outs[0].data).includes("Wir haben von Mose gehört.") && JSON.stringify(outs[2].data).includes("Mose im Körbchen"));
  for (const x of outs) assert.ok(!JSON.stringify(x.data).includes("ABLAUFGEHEIM") && !JSON.stringify(x.data).includes("gsSteps"));
  assert.ok(JSON.stringify((await call(c, L.routeLessonGet, "GET", "/x", undefined, l.id)).data).includes("ABLAUFGEHEIM"), "die Lehrkraft schon");
  // im Quelltext: Schüler-, Eltern-, Beamer-, Live-, Vertretungs- und Kolleg:innen-Routen bzw. -Seiten, Podcast, Sitzungsdatei, Sicherung, „Alle Unterlagen“ und
  // „Unterrichtseinheit mit KollegInnen teilen“ kennen sie nie
  const { readFileSync, existsSync } = await import("node:fs");
  const root = new URL("../../", import.meta.url);
  for (const f of ["worker/student.js", "worker/parents.js", "worker/beamer.js", "worker/live.js", "worker/livestate.js", "worker/substitute.js", "worker/colleagues.js", "worker/podcast.js",
    "public/parents.js", "public/colleague.js", "public/beamer.js", "public/substitute.js", "public/sessionfile.js", "public/sessionio.js", "public/lessonzip.js", "public/podcast.js", "public/backup.js", "public/share.js", "public/sharepdf.js"]) {
    assert.ok(existsSync(new URL(f, root)), f);
    assert.ok(!/gs_steps|gsSteps|gssteps|save_unterrichtsablauf/.test(readFileSync(new URL(f, root), "utf8")), f);
  }
});

/* ---------- Connector und Prompt (Nachtrag 61, nach Nachtrag 60 eingebaut) ---------- */
const { routeMcp } = await import("../../worker/mcp.js");
const { setSetting } = await import("../../worker/db.js");
const GP = await import("../../public/gsplanning.js");
const TP = await import("../../public/teacherplan.js");
async function mcp(c, method, params) {
  const req = new Request("https://unterricks.test/mcp/geheim", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  return (await (await routeMcp({ ...c, request: req, ip: "1.2.3.4", waitUntil: () => {} }, "geheim")).json()).result;
}
const tool = async (c, name, args) => { const r = await mcp(c, "tools/call", { name, arguments: args }); return { text: r.content[0].text, isError: !!r.isError, data: r.structuredContent }; };
async function mcpBase() {
  const c = await base();
  await setSetting(c.db, "mcp", { hash: await sha256Hex("mcp|geheim"), createdAt: 1 });
  return c;
}

test("Connector: Werkzeug save_unterrichtsablauf direkt nach save_verlaufsplan (Schema, Beschreibung), Hinweis in save_verlaufsplan; die Anweisungen bleiben unverändert", async () => {
  const c = await mcpBase();
  const tools = (await mcp(c, "tools/list", {})).tools, names = tools.map((t) => t.name), by = (n) => tools.find((t) => t.name === n);
  assert.equal(names.indexOf("save_unterrichtsablauf"), names.indexOf("save_verlaufsplan") + 1);
  const t = by("save_unterrichtsablauf"), it = t.inputSchema.properties.schritte.items;
  assert.deepEqual([t.title, t.annotations.destructiveHint, t.inputSchema.required, t.inputSchema.properties.schritte.maxItems], ["Ablauf Schritt für Schritt speichern (Grundschule)", true, ["lesson_id", "schritte"], 80]);
  assert.deepEqual([it.required, it.additionalProperties, it.properties.art.enum, it.properties.phase.minimum, it.properties.phase.maximum, it.properties.stichpunkt.minimum, it.properties.stichpunkt.maximum,
    it.properties.text.maxLength, it.properties.bildkarte.properties.file_id.pattern, it.properties.bildkarte.properties.nr.maximum, it.properties.bildkarte.additionalProperties, it.properties.datei.pattern],
    [["art", "phase", "text"], false, ["tun", "vorlesen", "austeilen"], 1, 99, 1, 50, 1500, "^[a-f0-9]{16}$", 40, false, "^[a-f0-9]{16}$"]);
  for (const s of ["Nur für Sitzungen der Grundschule: speichert den „Ablauf Schritt für Schritt“ – die Stunde als Folge kurzer Schritte für die Lehrkraft.",
    "„Unterricht hier beenden“ setzt den Zwischenstopp im Verlaufsplan vor die Stelle des gezeigten Schritts.", "Speichere ihn als Letztes, nachdem der Verlaufsplan gespeichert ist",
    G.gsStepsRules(), "Ersetzt den bisherigen Ablauf; [] löscht ihn.", "Nie für Eltern oder Kinder sichtbar."]) assert.ok(t.description.includes(s), s);
  assert.ok(by("save_verlaufsplan").description.includes("(kurzplan_lehrkraft). Zuletzt den „Ablauf Schritt für Schritt“ (save_unterrichtsablauf). Beispiel:\n"));
  const init = await mcp(c, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } });
  assert.ok(!init.instructions.includes("unterrichtsablauf") && !init.instructions.includes("Schritt für Schritt"), "INSTRUCTIONS byte-gleich");
});

test("Connector: save_unterrichtsablauf speichert (Antwort mit Zahlen und Hinweisen, structuredContent), Fehler speichern nichts, [] löscht; nur Grundschule, kein Ausfall-Eintrag", async () => {
  const c = await mcpBase(), { l, k } = await gsFixture(c);
  let r = await tool(c, "save_unterrichtsablauf", { lesson_id: l.id, schritte: ARGS });
  assert.deepEqual([r.isError, r.text, r.data], [false, "Ablauf Schritt für Schritt gespeichert: 6 Schritte (3 tun, 2 vorlesen, 1 austeilen) – die Lehrkraft geht ihn in „Ich bin jetzt im Unterricht“ mit " +
    "„Unterricht starten“ durch; „Unterricht hier beenden“ setzt den Zwischenstopp vor die Stelle des gezeigten Schritts. Ohne Schritte: Phase 4 – dort zeigt Unterricks jede Zeile des Verlaufsplans als eigenen Schritt.",
    { antwort: r.text, schritte: 6, ohne_schritte: [4] }]);
  assert.deepEqual(JSON.parse(storedRaw(c, l.id)), { v: 1, plan: S.planFingerprint(PLAN), at: NOW, steps: STEPS });
  r = await tool(c, "save_unterrichtsablauf", { lesson_id: l.id, schritte: [{ art: "vorlesen", phase: 2, stichpunkt: 1, text: "Es war einmal.", datei: STORY }, ...ARGS.slice(4), { art: "tun", phase: 4, stichpunkt: 1, text: "Lied" }] });
  assert.ok(!r.isError && r.text.endsWith(" Vorlesen ohne Bildkarte: Schritt 1."), r.text);
  const before = storedRaw(c, l.id);
  for (const [args, msg] of [
    [{ schritte: "Phase 1: Lied" }, "schritte ist eine Liste [{art, phase, stichpunkt, text, bildkarte, datei}] ([] löscht den Ablauf)."],
    [{ schritte: [{ art: "tun", phase: 1, text: "x".repeat(201) }] }, "schritte: Schritt 1: text ist zu lang (201 Zeichen, höchstens 200) – ein Schritt ist ein kurzer Stichpunkt; bitte kürzen oder auf zwei Schritte verteilen."],
    [{ schritte: [{ art: "tun", phase: 6, text: "x" }] }, "Der „Ablauf Schritt für Schritt“ passt nicht zum gespeicherten Verlaufsplan – nichts gespeichert. Schritt 1: Phase 6 gibt es im Verlaufsplan nicht (dort: 1, 2, 3, 4). " +
      "(phase = Nummer der Phase, stichpunkt = der wievielte Stichpunkt dieser Phase ab 1 – Leerzeilen und „⏸ Zwischenstopp“ zählen nicht.)"],
    [{ schritte: [{ art: "vorlesen", phase: 2, text: "x", bildkarte: { file_id: STORY, nr: 1 } }] }, "Der „Ablauf Schritt für Schritt“ verweist auf Dateien, die es so nicht gibt – nichts gespeichert. Schritt 1: „Vorlesetext – Josef“ ist kein Bildkartensatz – Bildkarten legst du mit add_picture_cards an (file_id aus get_lesson, Abschnitt „Bildkarten“)."],
  ]) {
    r = await tool(c, "save_unterrichtsablauf", { lesson_id: l.id, ...args });
    assert.deepEqual([r.isError, r.text], [true, msg]);
  }
  assert.equal(storedRaw(c, l.id), before, "nichts geändert");
  r = await tool(c, "save_unterrichtsablauf", { lesson_id: l.id, schritte: [] });
  assert.deepEqual([r.isError, r.text, r.data, storedRaw(c, l.id)], [false, "Ablauf Schritt für Schritt gelöscht – Unterricks zeigt jede Zeile des Verlaufsplans als eigenen Schritt.", { antwort: r.text, schritte: 0, ohne_schritte: [] }, null]);
  // ohne Verlaufsplan, Gymnasium, Ausfall-Eintrag
  const empty = await L.createLesson(c.db, { subject: "gs", klass: k.id, title: "Leer", date: "2026-11-30" }, c.now);
  r = await tool(c, "save_unterrichtsablauf", { lesson_id: empty.id, schritte: [{ art: "tun", phase: 1, text: "x" }] });
  assert.deepEqual([r.isError, r.text], [true, "Der Verlaufsplan hat noch keine nummerierten Phasen („**1) …**“) – nichts gespeichert. Speichere zuerst den Verlaufsplan."]);
  const gym = await L.createLesson(c.db, { subject: "powi", klass: "8B", title: "Macht", date: "2026-11-24", startTime: "08:00" }, c.now);
  r = await tool(c, "save_unterrichtsablauf", { lesson_id: gym.id, schritte: [] });
  assert.deepEqual([r.isError, r.text], [true, "Nur für Sitzungen der Grundschule."]);
  c.db.raw.prepare("UPDATE lessons SET cancelled=1 WHERE id=?").run(empty.id);
  r = await tool(c, "save_unterrichtsablauf", { lesson_id: empty.id, schritte: [] });
  assert.ok(r.isError && r.text.startsWith("Diese Sitzung ist ein Ausfall-Eintrag"), r.text);
});

test("Connector: get_lesson-Abschnitt nach dem Kurzplan (auch mit Dateien anderer Sitzungen), Erinnerung von save_verlaufsplan nur bei unpassendem Ablauf; Ausfall-Eintrag ohne Abschnitt", async () => {
  const c = await mcpBase(), { l, k } = await gsFixture(c);
  // Bildkarten einer älteren Sitzung (nicht der vorigen), auf die nur der Ablauf verweist: get_lesson kennt ihren Namen trotzdem (dieselbe Abfrage)
  const old = await L.createLesson(c.db, { subject: "gs", klass: k.id, title: "Noah", date: "2026-11-09", startTime: "09:50", durationMin: 45 }, c.now - 2 * 864e5);
  const OLDCARDS = "c8".repeat(8);
  file(c, OLDCARDS, old.id, { area: "teacher", name: "Bildkarten – Noah", pages: 5, cards: ["a", "b", "c", "d", "e"], cardPages: 5 });
  let g = await tool(c, "get_lesson", { lesson_id: l.id });
  assert.ok(g.text.includes("\n## Ablauf Schritt für Schritt (zeigt Unterricks nur in „Ich bin jetzt im Unterricht“ → „Unterricht starten“)\n(noch keiner – schreibe ihn mit save_unterrichtsablauf, nachdem der Verlaufsplan gespeichert ist; " +
    "bis dahin zeigt Unterricks jede Zeile des Verlaufsplans als eigenen Schritt, einen Vorlesetext am Stück)\n"), g.text);
  assert.ok(g.text.indexOf("## Kurzplan für die Lehrkraft") < g.text.indexOf("## Ablauf Schritt für Schritt") && g.text.indexOf("## Ablauf Schritt für Schritt") < g.text.indexOf("## Absatz für die Weitergabe"));
  let r = await tool(c, "save_verlaufsplan", { lesson_id: l.id, text: PLAN });
  assert.ok(!r.text.includes("Schritt für Schritt"), "ohne Ablauf: Antwort wie bisher");
  await tool(c, "save_unterrichtsablauf", { lesson_id: l.id, schritte: [...ARGS, { art: "tun", phase: 4, text: "Segen", bildkarte: { file_id: OLDCARDS, nr: 2 } }] });
  g = await tool(c, "get_lesson", { lesson_id: l.id });
  for (const s of ["- Schritt 3 (Phase 2, Stichpunkt 1) vorlesen mit Bildkarte 1 aus „Bildkarten – Josef“, Vorlesetext „Vorlesetext – Josef“: „Jakob hatte zwölf Söhne. Josef war sein Liebling. Er bekam einen bunten Mantel.“",
    "- Schritt 7 (Phase 4) tun (Bildkarte 2 aus „Bildkarten – Noah“): Segen", "(Stand: 20.11.2026, 11:00 Uhr)"]) assert.ok(g.text.includes(s), s);
  r = await tool(c, "save_verlaufsplan", { lesson_id: l.id, text: S.insertStop(PLAN, 5).text });
  assert.ok(!r.text.includes("Schritt für Schritt"), "Zwischenstopp: keine Erinnerung");
  r = await tool(c, "save_verlaufsplan", { lesson_id: l.id, text: PLAN + "\n- Segen" });
  assert.ok(r.text.includes(" Der „Ablauf Schritt für Schritt“ passt nicht mehr zum neuen Verlaufsplan – schreibe ihn zum Schluss mit save_unterrichtsablauf neu."), r.text);
  assert.ok((await tool(c, "get_lesson", { lesson_id: l.id })).text.includes("Achtung: Der Verlaufsplan wurde danach geändert – Unterricks zeigt solange jede Zeile des Verlaufsplans als eigenen Schritt."));
  c.db.raw.prepare("UPDATE lessons SET cancelled=1 WHERE id=?").run(l.id);
  assert.ok(!(await tool(c, "get_lesson", { lesson_id: l.id })).text.includes("Schritt für Schritt"));
});

test("Prompts: „Stunde mit Claude planen“ (Grundschule) mit genau einem Speicherschritt direkt nach dem Kurzplan, nie am Gymnasium; Überarbeitung der Einheit mit eigener Zeile", () => {
  const gsCtx = { lessonId: "b".repeat(16), subject: "gs", klass: "gs12345678", course: { short: "Religion 2ab", label: "Religion · Jahrgang 2 (Klassen 2a, 2b)", subjectName: "Religion", grade: 2, classes: ["a", "b"] }, lesson: { title: "Josef", durationMin: 45 }, materials: [] };
  const p = GP.claudeGsLessonPrompt(gsCtx), step = G.gsStepsSaveStep();
  assert.equal(p.split(step).length - 1, 1);
  assert.ok(p.includes(TP.teacherPlanSaveStep(true) + "\n" + step + "\n"), "direkt nach dem Kurzplan");
  assert.ok(p.indexOf(step) < p.indexOf("Sage mir zum Schluss kurz"));
  const rev = GP.claudeUnitRevisionPrompt({ unit: { id: "u".repeat(16), rows: [], plan: {}, params: {}, revise: { items: [] }, lessons: [] }, now: Date.parse("2026-11-02T10:00:00Z") });
  assert.ok(rev.includes("(`update_lesson` mit `kurzplan_lehrkraft`: je Phase 1–3 kurze Anweisungen, was ich tue).\n   Ändert sich dabei der Verlaufsplan einer Sitzung, schreibe danach auch ihren „Ablauf Schritt für Schritt“ neu (`save_unterrichtsablauf`).\n"));
});
