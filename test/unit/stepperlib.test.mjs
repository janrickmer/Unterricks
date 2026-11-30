// Nachtrag 61 (30.11.2026): „Unterricht starten“ – reine Helfer (public/stepperlib.js): automatische Schritte aus dem Verlaufsplan (jede Inhaltszeile, leere
// Phase, Vorlesen, Austeilen, „-->“, Text vor Phase 1, Zwischenstopp übersprungen, stabile Kennungen), Ablauf von Claude mit automatischen Phasen gemischt,
// veraltete Liste, Zeile für den Zwischenstopp, Texte der kompakten Ansicht und die Stelle auf dem Gerät. Frei erfundene Inhalte.
import test from "node:test";
import assert from "node:assert/strict";
const S = await import("../../public/shared.js");
const SL = await import("../../public/stepperlib.js");
const GS = await import("../../public/gssteps.js");

const FV = "a".repeat(16), FC = "c".repeat(16), FA = "b".repeat(16), FK = "d".repeat(16), FP = "e".repeat(16), FU = "f".repeat(16);
const LONG = "Es war einmal ein langer Text. ".repeat(220).trim();
const files = {
  [FV]: { id: FV, name: "Vorlesetext Josef.pdf", area: "teacher", design: { text: "Jakob hatte zwölf Söhne.\n\nJosef war sein Liebling.", htmlAt: 5 } },
  [FC]: { id: FC, name: "Bildkarten Josef.pdf", area: "teacher", cards: { pages: 8 }, design: { htmlAt: 4 } },
  [FA]: { id: FA, name: "Arbeitsblatt Josef.pdf", area: "student" },
  [FK]: { id: FK, name: "Konzentrationsaufgabe – Josef.pdf", area: "print" },
  [FP]: { id: FP, name: "Plakat.pdf", area: "print" },
  [FU]: { id: FU, name: "Erzähltext (hochgeladen).pdf", area: "teacher" },
};
const fileOf = (id) => files[id] || null;
const PLAN = [
  "Vorab: Stuhlkreis stellen",                                             // 0
  "**1) TOP 10**",                                                         // 1
  "",                                                                      // 2
  "**2) Erzählung (15 Min., Sitzkreis)**",                                 // 3
  "- __Lehrkraft liest [[pdf:" + FV + "|Vorlesetext]] vor.__",             // 4
  "- Bildkarten [[pdf:" + FC + "]] in die Mitte legen",                   // 5
  "**3) Arbeitsblatt (15 Min.)**",                                         // 6
  "- [[pdf:" + FA + "]]",                                                  // 7
  "- [[pdf:" + FK + "]] für Kinder mit roter Karte",                       // 8
  "- Plakat [[pdf:" + FP + "]] aufhängen",                                 // 9
  "--> Nächste Stunde",                                                    // 10
  "**4) Abschluss**",                                                      // 11
  "- Lied singen",                                                         // 12
].join("\n");
const brief = (st) => st.map((x) => [x.id, x.kind, x.line, x.n, x.lead, x.file, x.cards.join(","), x.afterStop]);

test("deriveGsSteps: jede Inhaltszeile ein Schritt, leere Phase als eigener Schritt, Vorlesen und Austeilen erkannt, „-->“ und Text vor der ersten Phase", () => {
  const st = SL.deriveGsSteps(PLAN, { fileOf });
  assert.deepEqual(brief(st), [
    ["a:0", "do", 0, null, null, null, "", false],
    ["a:1", "head", 1, 1, null, null, "", false],
    ["a:4", "read", 4, 2, "Lehrkraft liest vor:", FV, FC, false],
    ["a:5", "do", 5, 2, null, null, FC, false],
    ["a:7", "handout", 7, 3, "Austeilen:", FA, "", false],
    ["a:8", "handout", 8, 3, "Austeilen:", FK, "", false],
    ["a:9", "handout", 9, 3, "Material:", FP, "", false],
    ["a:10", "next", 10, null, null, null, "", false],
    ["a:12", "do", 12, 4, null, null, "", false],
  ]);
  assert.deepEqual(st.map((x) => x.phase), [SL.STEPS_PRE_PHASE, "1) TOP 10", "2) Erzählung (15 Min., Sitzkreis)", "2) Erzählung (15 Min., Sitzkreis)", "3) Arbeitsblatt (15 Min.)",
    "3) Arbeitsblatt (15 Min.)", "3) Arbeitsblatt (15 Min.)", SL.STEPS_AFTER_NEXT, "4) Abschluss"]);
  assert.equal(SL.STEPS_PRE_PHASE, "Vor der ersten Phase");
  // Vorlesen: der ganze Text der Gestaltung, die Bildkarten des Phasenblocks als Leiste
  assert.deepEqual([st[2].text, st[2].more], ["Jakob hatte zwölf Söhne.\n\nJosef war sein Liebling.", false]);
  // Austeilen: nur der Verweis → „„Name“ austeilen“; mit eigenem Text die Läufe der Zeile (gelbe Verweise)
  assert.deepEqual([st[4].text, st[4].runs], ["„Arbeitsblatt Josef“ austeilen", null]);
  assert.equal(st[5].text, null);
  assert.equal(SL.stepLinePlain(st[5].runs, fileOf), "Konzentrationsaufgabe – Josef für Kinder mit roter Karte");
  assert.equal(st[7].text, "--> Nächste Stunde – ab hier ist für die nächste Stunde geplant.");
  assert.equal(st[7].text, SL.STEPS_NEXT_TEXT);
  // Schlüssel = die Zeile im Plan (Wiederfinden beim Zwischenstopp)
  assert.equal(st[2].key, "- __Lehrkraft liest [[pdf:" + FV + "|Vorlesetext]] vor.__");
  assert.deepEqual(SL.deriveGsSteps("", { fileOf }), []);
  assert.deepEqual(SL.deriveGsSteps("\n\n" + S.STOP_LINE + "\n", { fileOf }), []);
});

test("deriveGsSteps: Vorlesen nur als unterstrichene Aufforderung mit einer PDF der Lehrkraft (keine Bildkarten) und „liest … vor“, „vorlesen“, „trägt … vor“", () => {
  const one = (line) => SL.deriveGsSteps("**1) Erzählung**\n" + line, { fileOf })[0];
  for (const line of ["- __Lehrkraft liest [[pdf:" + FV + "]] vor.__", "- __[[pdf:" + FV + "]] vorlesen__", "- __Lehrkraft trägt die Geschichte [[pdf:" + FV + "]] vor.__",
    "- __Die Geschichte [[pdf:" + FV + "]] wird vorgelesen.__", "__Lehrkraft liest [[pdf:" + FV + "]] vor__"]) assert.equal(one(line).kind, "read", line);
  for (const line of ["- Lehrkraft liest [[pdf:" + FV + "]] vor.", "- __Lehrkraft legt [[pdf:" + FV + "]] bereit.__", "- __Lehrkraft liest vor.__",
    "- __Lehrkraft liest [[pdf:" + FC + "]] vor.__"]) assert.equal(one(line).kind, "do", line);
  assert.equal(one("- __Lehrkraft liest [[pdf:" + FA + "]] vor.__").kind, "handout", "eine PDF der Kinder: austeilen");
  // ohne Text der Gestaltung (hochgeladene PDF): Miniatur der ersten Seite und „Vorlesetext öffnen“
  const up = one("- __Lehrkraft liest [[pdf:" + FU + "]] vor.__");
  assert.deepEqual([up.kind, up.text, up.more, up.file], ["read", null, true, FU]);
  // sehr langer Text (der Server liefert höchstens 6000 Zeichen): zusätzlich „Vorlesetext öffnen“
  files[FV].design.text = LONG.slice(0, 6000);
  try { assert.deepEqual([one("- __Lehrkraft liest [[pdf:" + FV + "]] vor.__").more, SL.STEPS_TEXT_MAX], [true, 6000]); } finally { files[FV].design.text = "Jakob hatte zwölf Söhne.\n\nJosef war sein Liebling."; }
  // ein fehlender Verweis (PDF gelöscht) bleibt ein gewöhnlicher Schritt
  assert.equal(SL.deriveGsSteps("**1) A**\n- __Lehrkraft liest [[pdf:" + "9".repeat(16) + "]] vor.__", { fileOf })[0].kind, "do");
});

test("deriveGsSteps: Zwischenstopp- und Leerzeilen zählen nicht, die Kennungen bleiben beim Einfügen, Verschieben und Entfernen des Zwischenstopps; afterStop", () => {
  const base = SL.deriveGsSteps(PLAN, { fileOf });
  const ids = (st) => st.map((x) => x.id + "|" + x.key);
  for (const at of [0, 4, 5, 7, 11, 12]) {
    const t = S.insertStop(PLAN, at).text, st = SL.deriveGsSteps(t, { fileOf });
    assert.deepEqual(ids(st), ids(base), "Zwischenstopp vor Zeile " + at);
    const k = st.findIndex((x) => x.afterStop);
    assert.ok(k >= 0 && st.slice(k).every((x) => x.afterStop) && st.slice(0, k).every((x) => !x.afterStop), "afterStop ab dem Zwischenstopp");
    assert.equal(SL.stepStopLine(t, st[k]), S.insertStop(t, st[k].line).line + 1, "die Zeile des Schritts im neuen Text");
    // verschoben und wieder entfernt
    assert.deepEqual(ids(SL.deriveGsSteps(S.insertStop(t, 12).text, { fileOf })), ids(base));
    assert.deepEqual(ids(SL.deriveGsSteps(S.removeStops(t), { fileOf })), ids(base));
  }
  // eine leere Phase vor dem Zwischenstopp, ihr Inhalt danach: die Überschrift hat Inhalt (der Zwischenstopp unterbricht nicht)
  const t2 = "**1) Einstieg**\n" + S.STOP_LINE + "\n- Lied";
  assert.deepEqual(SL.deriveGsSteps(t2, { fileOf }).map((x) => [x.kind, x.afterStop]), [["do", true]]);
});

test("stepStopLine: automatische Schritte über die Zahl der Zeilen ohne Zwischenstopp; Schritte von Claude über ihre Stelle (gsStepAnchor), sonst die Überschrift", () => {
  const st = SL.deriveGsSteps(PLAN, { fileOf });
  for (const x of st) assert.equal(SL.stepStopLine(PLAN, x), x.line, x.id);
  const withStop = S.insertStop(PLAN, 3).text;   // Zwischenstopp vor Phase 2 – alle späteren Zeilen rücken eins weiter
  assert.equal(SL.stepStopLine(withStop, st[2]), 5);
  assert.equal(SL.stepStopLine(withStop, st[0]), 0);
  assert.equal(SL.stepStopLine("kurz", st[8]), null, "die Zeile gibt es nicht mehr");
  const c = (n, p) => ({ id: "c:0", src: "claude", n, p });
  assert.equal(SL.stepStopLine(PLAN, c(2, 0)), 3);
  assert.equal(SL.stepStopLine(PLAN, c(2, 2)), 5);
  assert.equal(SL.stepStopLine(withStop, c(2, 2)), 6);
  assert.equal(SL.stepStopLine(PLAN, c(2, 7)), 3, "Stichpunkt gibt es nicht (mehr): die Überschrift");
  assert.equal(SL.stepStopLine(PLAN, c(9, 1)), null);
  assert.equal(SL.stepStopLine(PLAN, null), null);
});

/* ---------- Ablauf von Claude ---------- */
const CLAUDE = [
  { k: "do", n: 2, p: 0, t: "Alle in den Sitzkreis holen und die Kerze anzünden." },
  { k: "read", n: 2, p: 1, t: "Jakob hatte zwölf Söhne.", card: { f: FC, i: 1 }, file: FV },
  { k: "read", n: 2, p: 1, t: "Josef war sein Liebling.\n\nEr bekam einen bunten Mantel.", card: { f: FC, i: 2 }, file: FV },
  { k: "do", n: 2, p: 2, t: "Fragen: Wie fühlen sich die Brüder?" },
  { k: "handout", n: 3, p: 1, t: "Das Arbeitsblatt austeilen und Aufgabe 1 vorlesen.", file: FA },
];
const stored = (steps = CLAUDE, plan = S.planFingerprint(PLAN), at = 10) => ({ steps, plan, at });

test("gsStepsFor: Ablauf von Claude je Phase in der Reihenfolge des Plans, Phasen ohne Schritte automatisch; Zwischenstopp ändert nichts", () => {
  const r = SL.gsStepsFor(PLAN, stored(), { fileOf });
  assert.deepEqual([r.mode, r.why, r.autoPhases], ["claude", null, [4]]);
  assert.deepEqual(r.steps.map((x) => [x.id, x.src, x.kind, x.line, x.n]), [
    ["a:0", "auto", "do", 0, null], ["a:1", "auto", "head", 1, 1],
    ["c:0", "claude", "do", 3, 2], ["c:1", "claude", "read", 4, 2], ["c:2", "claude", "read", 4, 2], ["c:3", "claude", "do", 5, 2],
    ["c:4", "claude", "handout", 7, 3],
    ["a:10", "auto", "next", 10, null], ["a:12", "auto", "do", 12, 4],
  ]);
  const rd = r.steps[3];
  assert.deepEqual([rd.lead, rd.text, rd.card, rd.file, rd.phase, rd.p], ["Lehrkraft liest vor:", "Jakob hatte zwölf Söhne.", { f: FC, i: 1 }, FV, "2) Erzählung (15 Min., Sitzkreis)", 1]);
  assert.equal(r.steps[6].lead, "Austeilen:");
  // Phase 1 („TOP 10“, ohne Inhalt) zählt nicht als automatisch (wie beim Kurzplan)
  assert.ok(!r.autoPhases.includes(1));
  // ein Zwischenstopp mitten in Phase 2: dieselben Schritte, die Stellen danach gelten als nicht geschafft
  const t = S.insertStop(PLAN, 5).text, r2 = SL.gsStepsFor(t, stored(), { fileOf });
  assert.equal(r2.mode, "claude");
  assert.deepEqual(r2.steps.map((x) => x.id), r.steps.map((x) => x.id));
  assert.deepEqual(r2.steps.map((x) => x.afterStop), [false, false, false, false, false, true, true, true, true]);
  assert.equal(SL.stepsSig(r2.steps), SL.stepsSig(r.steps), "ein Zwischenstopp ändert das Kennzeichen der Schritte nicht");
});

test("gsStepsFor: veraltet (Verlaufsplan geändert, Stellen passen nicht, Vorlesetext bzw. Bildkarten neu gestaltet) → automatisch mit Grund; ohne Plan leer", () => {
  assert.deepEqual(SL.gsStepsFor("", stored(), { fileOf }), { mode: "empty", why: null, steps: [], autoPhases: [] });
  assert.equal(SL.gsStepsFor(S.STOP_LINE, null, { fileOf }).mode, "empty");
  assert.deepEqual([SL.gsStepsFor(PLAN, null, { fileOf }).mode, SL.gsStepsFor(PLAN, null, { fileOf }).why], ["auto", "none"]);
  assert.equal(SL.gsStepsFor(PLAN, { steps: [], plan: null, at: 1 }, { fileOf }).why, "none");
  const changed = PLAN + "\n- Segen";
  let r = SL.gsStepsFor(changed, stored(), { fileOf });
  assert.deepEqual([r.mode, r.why], ["auto", "changed"]);
  assert.deepEqual(r.steps.map((x) => x.id), SL.deriveGsSteps(changed, { fileOf }).map((x) => x.id));
  // Stelle gibt es nicht (z. B. Import mit gleichem Fingerabdruck, aber anderem Stand)
  r = SL.gsStepsFor(PLAN, stored([{ k: "do", n: 2, p: 9, t: "x" }]), { fileOf });
  assert.deepEqual([r.mode, r.why], ["auto", "changed"]);
  // Vorlesetext bzw. Bildkarten nach dem Speichern neu gestaltet
  r = SL.gsStepsFor(PLAN, stored(CLAUDE, S.planFingerprint(PLAN), 4.5), { fileOf });
  assert.deepEqual([r.mode, r.why], ["auto", "text"]);
  r = SL.gsStepsFor(PLAN, stored(CLAUDE.filter((x) => x.k !== "read").concat([{ k: "do", n: 4, p: 1, t: "Karte zeigen", card: { f: FC, i: 3 } }]), S.planFingerprint(PLAN), 3), { fileOf });
  assert.deepEqual([r.mode, r.why], ["auto", "cards"]);
  // als Text gespeichert (wie lessons.gs_steps) – tolerant gelesen
  assert.equal(SL.gsStepsFor(PLAN, JSON.stringify(stored()), { fileOf }).mode, "claude");
  assert.equal(SL.gsStepsFor(PLAN, "kaputt", { fileOf }).why, "none");
});

test("stepsInfo: Zahl der Schritte, Herkunft und gemerkte Stelle (Sie-Form, ohne Fachbegriffe)", () => {
  const auto = SL.gsStepsFor(PLAN, null, { fileOf }), claude = SL.gsStepsFor(PLAN, stored(), { fileOf });
  assert.equal(SL.stepsInfo(auto), "9 Schritte – automatisch aus dem Verlaufsplan (jede Zeile ein Schritt). Einen Ablauf mit dem Vorlesetext je Bildkarte schreibt Claude beim Planen.");
  assert.equal(SL.stepsInfo(claude), "9 Schritte – Ablauf von Claude. Phase 4 automatisch aus dem Verlaufsplan (jede Zeile ein Schritt) – dazu hat Claude nichts geschrieben.");
  assert.equal(SL.stepsInfo(SL.gsStepsFor(PLAN + "\n- x", stored(), { fileOf })),
    "10 Schritte – automatisch aus dem Verlaufsplan (jede Zeile ein Schritt) – der Ablauf von Claude passt nicht mehr zum geänderten Verlaufsplan.");
  assert.equal(SL.stepsInfo({ mode: "auto", why: "text", steps: [{}], autoPhases: [] }),
    "1 Schritt – automatisch aus dem Verlaufsplan (jede Zeile ein Schritt) – der Ablauf von Claude passt nicht mehr zum geänderten Vorlesetext.");
  assert.ok(SL.stepsInfo({ mode: "auto", why: "cards", steps: [{}, {}], autoPhases: [] }).endsWith(" zu den geänderten Bildkarten."));
  assert.equal(SL.stepsInfo(SL.gsStepsFor("", null, {})), "Noch kein Verlaufsplan – erst danach gibt es Schritte.");
  assert.equal(SL.stepsInfo(claude, { i: 3 }), "Weiter bei Schritt 4 von 9 in „2) Erzählung“. " + SL.stepsInfo(claude));
  assert.equal(SL.stepsInfo(claude, { i: 0 }), SL.stepsInfo(claude));
  assert.equal(SL.stepsInfo(claude, { i: 9 }), "Zuletzt am Ende des Ablaufs. " + SL.stepsInfo(claude));
  for (const s of [SL.stepsInfo(auto), SL.stepsInfo(claude, { i: 3 })]) assert.ok(!/\b(du|dein|deine)\b/i.test(s), s);
  assert.equal(SL.phaseShort("2) Erzählung (15 Min., Sitzkreis)"), "2) Erzählung");
  assert.equal(SL.phaseShort("3) Arbeitsblatt"), "3) Arbeitsblatt");
});

test("stepLiveText und stepCounter: „Schritt 7 von 23 · Phase · …“, höchstens 120 Zeichen; Ende", () => {
  const r = SL.gsStepsFor(PLAN, stored(), { fileOf });
  assert.equal(SL.stepCounter(3, 9), "Schritt 4 von 9");
  assert.equal(SL.stepCounter(9, 9), "Ende – alle 9 Schritte geschafft");
  assert.equal(SL.stepLiveText(r.steps, 3, fileOf), "Schritt 4 von 9 · 2) Erzählung · Lehrkraft liest vor: Jakob hatte zwölf Söhne.");
  assert.equal(SL.stepLiveText(r.steps, 6, fileOf), "Schritt 7 von 9 · 3) Arbeitsblatt · Austeilen: Das Arbeitsblatt austeilen und Aufgabe 1 vorlesen.");
  assert.equal(SL.stepLiveText(r.steps, 9, fileOf), "Ende – alle 9 Schritte geschafft · Geschafft – das war der letzte Schritt.");
  const long = [{ id: "c:0", kind: "read", lead: "Lehrkraft liest vor:", text: LONG, phase: "2) Erzählung (15 Min., Sitzkreis)" }];
  const t = SL.stepLiveText(long, 0, fileOf);
  assert.ok(t.length <= 120 && t.endsWith(" …") && t.startsWith("Schritt 1 von 1 · 2) Erzählung · Lehrkraft liest vor: Es war einmal"), t);
  // Überschrift ohne Inhalt: nennt sie nur einmal
  const auto = SL.deriveGsSteps(PLAN, { fileOf });
  assert.equal(SL.stepLiveText(auto, 1, fileOf), "Schritt 2 von 9 · 1) TOP 10");
});

test("stepEndText: Zwischenstopp vor der Zeile (gekürzt), Phase, erster Schritt, mehrere Schritte auf einer Zeile", () => {
  assert.equal(SL.stepEndText({ plain: "Lehrkraft liest Vorlesetext Josef vor.", phase: "2) Erzählung (15 Min., Sitzkreis)", first: false, span: null }),
    "Der Zwischenstopp kommt im Verlaufsplan vor „Lehrkraft liest Vorlesetext Josef vor.“ in der Phase „2) Erzählung“. Dieser Schritt und alles danach gelten als " +
    "nicht geschafft – in der nächsten Stunde geht es hier weiter. Eltern sehen nur das Material bis dorthin.");
  const t = SL.stepEndText({ plain: "x ".repeat(80), phase: null, first: true, span: [5, 10] });
  assert.ok(t.startsWith("Der Zwischenstopp kommt im Verlaufsplan vor „x x x") && t.includes(" …“. Dieser Schritt"));
  assert.ok(t.endsWith(" Es wurde noch nichts geschafft – der ganze Verlaufsplan bleibt offen. Diese Zeile umfasst die Schritte 5 bis 10 – sie gilt ganz als nicht geschafft."));
  assert.ok(!SL.stepEndText({ plain: "a", span: [3, 3] }).includes("umfasst"));
});

/* ---------- Stelle auf dem Gerät ---------- */
function memStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return { m, get: (k) => (m.has(k) ? m.get(k) : null), set: (k, v) => m.set(k, String(v)), del: (k) => m.delete(k), keys: () => [...m.keys()] };
}
test("Stelle: schreiben und lesen (12 Stunden, „offen“ 3 Stunden), wiederfinden über das Kennzeichen, die Kennung oder begrenzt; alte Einträge anderer Sitzungen weg", () => {
  const st = SL.gsStepsFor(PLAN, stored(), { fileOf }).steps, L = "0123456789abcdef", T0 = 1_800_000_000_000;
  const mem = memStorage({ "u.ablauf.1111111111111111": JSON.stringify({ v: 1, i: 2, at: T0 - 3 * 86400e3 }), "u.ablauf.2222222222222222": JSON.stringify({ v: 1, i: 2, at: T0 - 86400e3 }),
    "u.anders": "bleibt", "u.ablauf.3333333333333333": "kaputt" });
  SL.writeStepPos(L, st, 4, true, T0, mem);
  assert.deepEqual(JSON.parse(mem.get("u.ablauf." + L)), { v: 1, sig: SL.stepsSig(st), id: "c:2", i: 4, open: true, at: T0 });
  assert.deepEqual([...mem.m.keys()].sort(), ["u.ablauf." + L, "u.ablauf.2222222222222222", "u.anders"], "älter als 2 Tage bzw. unlesbar: entfernt");
  let p = SL.readStepPos(L, T0 + 3600e3, mem);
  assert.deepEqual([p.i, p.id, p.open], [4, "c:2", true]);
  assert.equal(SL.readStepPos(L, T0 + 4 * 3600e3, mem).open, false, "nach 3 Stunden nicht mehr von selbst öffnen");
  assert.equal(SL.readStepPos(L, T0 + 13 * 3600e3, mem), null, "nach 12 Stunden vergessen");
  assert.equal(SL.readStepPos("ffffffffffffffff", T0, mem), null);
  // gleiche Schritte: dieselbe Stelle; anders: der Schritt mit derselben Kennung; sonst begrenzt; Ende bleibt Ende
  assert.equal(SL.restoreStepIndex(p, st), 4);
  const more = [st[0], { id: "a:99", key: "neu" }, ...st.slice(1)];
  assert.equal(SL.restoreStepIndex(p, more), 5);
  assert.equal(SL.restoreStepIndex({ ...p, id: "c:77" }, st.slice(0, 3)), 3);
  assert.equal(SL.restoreStepIndex({ ...p, id: "c:77", i: 1 }, st.slice(0, 3)), 1);
  SL.writeStepPos(L, st, st.length, false, T0, mem);
  p = SL.readStepPos(L, T0, mem);
  assert.deepEqual([p.i, p.id, p.open, SL.restoreStepIndex(p, st), SL.restoreStepIndex(p, more)], [9, null, false, 9, 10]);
  assert.equal(SL.restoreStepIndex(null, st), 0);
  SL.dropStepPos(L, mem);
  assert.equal(SL.readStepPos(L, T0, mem), null);
  // ungültige Einträge
  for (const raw of ["{", "null", JSON.stringify({ v: 2, i: 1, at: T0 }), JSON.stringify({ v: 1, i: -1, at: T0 }), JSON.stringify({ v: 1, i: 1.5, at: T0 }), JSON.stringify({ v: 1, i: 1 })])
    assert.equal(SL.readStepPos("x", T0, memStorage({ "u.ablauf.x": raw })), null, raw);
  // ohne localStorage (Node): Arbeitsspeicher über store aus ui.js
  SL.writeStepPos("4444444444444444", st, 2, false, T0);
  assert.equal(SL.readStepPos("4444444444444444", T0).i, 2);
});

test("Anker und Phasenblöcke kommen aus gssteps.js (eine Quelle für Server und Browser)", () => {
  const blocks = GS.gsPhaseBlocks(PLAN);
  const st = SL.deriveGsSteps(PLAN, { fileOf });
  // jede Inhaltszeile eines Blocks ist genau ein automatischer Schritt; eine Phase ohne Zeilen ist ein Schritt „head“
  for (const b of blocks) {
    const mine = st.filter((x) => x.n === b.n);
    assert.deepEqual(mine.map((x) => x.line), b.lines.length ? b.lines : [b.head], "Phase " + b.n);
  }
});
