// Nachtrag 63, Teil A (Wunsch der Lehrkraft vom 02.12.2026): In der Planung jeder Unterrichtsstunde am Gymnasium (Jahrgänge 5–13) folgt auf jede Arbeitsphase eine
// kurze Besprechung der Ergebnisse im Plenum – auch nach einem Feibeitsblatt; die Präsentation zeigt dazu Gerüst- und Ergebnis-Folie. Die Grundschule bleibt unverändert.
// Byte-Gleichheit ohne den Baustein prüft test/unit/zwischenstopp.test.mjs (withoutPlenum). Frei erfundene Inhalte.
import test from "node:test";
import assert from "node:assert/strict";
const S = await import("../../public/shared.js");
const P = await import("../../public/planning.js");
const G = await import("../../public/gsplanning.js");
const SL = await import("../../public/selbstlern.js");
const F = await import("./stop-fixtures.mjs");

const KEY = "Besprechung der Ergebnisse im Plenum";
const count = (p, s) => p.split(s).length - 1;

test("Baustein: Besprechung nach jeder Arbeitsphase, auch nach einem Feibeitsblatt; Schaubild bzw. Tabelle, gekürzt und exemplarisch; Raum für Fragen; eigener Stichpunkt – Jg. 5/6 ohne Feibeitsblatt", () => {
  const r = S.plenumRule(false), a = S.plenumRule(true);
  assert.equal(S.PLENUM_RULE, r); assert.equal(S.PLENUM_RULE_ANALOG, a);
  for (const s of ["Plane nach jeder Arbeitsphase (Arbeitsblatt, Partner- oder Gruppenarbeit, Feibeitsblatt) eine kurze " + KEY + " ein",
    "auch nach einem Feibeitsblatt, obwohl das KI-Feedback die Antworten schon rückmeldet", "Die Lösungen werden kurz besprochen und verdeutlicht",
    "gibt gezielt Raum für Fragen und ermöglicht den Schüler:innen Sicherung und Verständnis", "als Schaubild oder als Tabelle fest", "leicht gekürzt und teilweise exemplarisch, wo das sinnvoll ist",
    "(als Tafelbild bzw. Material für die Lehrkraft)", "Im Schulportal-Eintrag steht die Besprechung als eigener Stichpunkt der Arbeitsphase", "oder als eigene Phase"]) assert.ok(r.includes(s), s);
  assert.ok(a.startsWith("Plane nach jeder Arbeitsphase (Arbeitsblatt, Partner- oder Gruppenarbeit) eine kurze " + KEY + " ein: Die Lösungen") && !a.includes("Feibeitsblatt") && !a.includes("KI-Feedback"),
    "Jg. 5/6 (keine Feibeitsblätter): ohne den Satz zum Feibeitsblatt");
  // knapp (drei Sätze nach dem Doppelpunkt, unter 800 Zeichen) und ohne Ich-Form – so passt er in die Prompts für Claude und in den Chat der Plattform
  for (const x of [r, a]) { assert.equal(x.replace(/z\. B\.|bzw\./g, "").split(/[.!?](?:\s|$)/).filter((t) => t.trim()).length, 3, x); assert.ok(x.length < 800 && !/\b(ich|mir|mich|mein)\b/i.test(x)); }
});

test("„Stunde mit Claude planen“: der Baustein steht genau einmal unter „Feste Vorgaben“ in jeder Gymnasial-Stunde (Jg. 5, 8, E, Q) – nie in der Grundschule", () => {
  const s = F.sekCtx(P.unitContext);
  for (const [klass, analog] of [["5A", true], ["6B", true], ["8B", false], ["10-K", false], ["EA", false], ["E-K", false], ["Q2-GK", false], ["Q4-LK", false]]) {
    const p = P.claudeLessonPrompt({ ...s, klass, ...(analog ? { unit: null, row: null, unitText: "" } : {}) });
    assert.equal(count(p, "\n- " + S.plenumRule(analog)), 1, klass);
    assert.equal(count(p, KEY), 1, klass + ": nur einmal");
    const fv = p.slice(p.indexOf("## Feste Vorgaben"), p.indexOf("## Gestaltungsregeln"));
    assert.ok(fv.includes(S.plenumRule(analog)), klass + ": unter „Feste Vorgaben“");
    if (analog) assert.ok(!fv.includes(S.plenumRule(false)), klass + ": ohne Feibeitsblatt");
  }
  // mit Zwischenstopp der vorigen Stunde bzw. „Stunde mit Claude ändern“: dieselbe Vorgabe (dieselbe Funktion)
  assert.equal(count(P.claudeLessonPrompt({ ...s, portal: "**1) Einstieg**", replan: true }), KEY), 1, "Stunde mit Claude ändern");
  const g = F.gsCtx(P.unitContext);
  for (const p of [G.claudeGsLessonPrompt(g), G.claudeGsLessonPrompt({ ...g, unit: null, row: null, unitText: "" })]) assert.ok(!p.includes(KEY) && !p.includes("Gerüst-Folie"), "Grundschule unverändert");
});

test("Chat der Plattform (planningSystemPrompt): Gymnasium mit, Grundschule ohne; Überarbeiten einer Einheit nach unterrichtsfreien Tagen mit; Einheitenplanung und Selbstlern-Phase ohne", () => {
  const base = { subject: "powi", klass: "8B", lesson: { title: "Gewaltenteilung", topic: "Demokratie", durationMin: 45 }, materials: [], sheets: [], portal: "" };
  assert.equal(count(S.planningSystemPrompt(base), "- " + S.plenumRule(false) + "\n"), 1, "Jg. 8");
  assert.equal(count(S.planningSystemPrompt({ ...base, klass: "6B" }), "- " + S.plenumRule(true) + "\n"), 1, "Jg. 6 ohne Feibeitsblatt");
  assert.equal(count(S.planningSystemPrompt({ ...base, klass: "Q2-LK" }), KEY), 1, "Q-Phase");
  assert.ok(S.planningSystemPrompt(base).indexOf(KEY) > S.planningSystemPrompt(base).indexOf("- Formuliere Materialien"), "nach den Materialien");
  assert.ok(!S.planningSystemPrompt({ ...base, subject: S.GS_SUBJECT, klass: "gs0123abcd" }).includes(KEY), "Grundschule ohne");
  const u = { id: "u".repeat(16), subject: "powi", klass: "8B", rows: [], plan: {}, params: {}, revise: { items: [] }, lessons: [] };
  const rev = P.claudeGymRevisionPrompt({ unit: u, now: Date.now() });
  assert.ok(rev.includes("\n   Planst du dabei eine Stunde neu, gilt: " + S.plenumRule(false)) && rev.indexOf(KEY) > rev.indexOf("5. Passe betroffene Sitzungen"), "Überarbeitung: nach Schritt 5");
  assert.ok(P.claudeGymRevisionPrompt({ unit: { ...u, klass: "5C" }, now: Date.now() }).includes(S.plenumRule(true)), "Überarbeitung Jg. 5");
  // bewusst ohne: die Einheitenplanung legt nur Stundenfrage und groben Ablauf fest; die Selbstlern-Phase findet ohne Lehrkraft statt (die Besprechung folgt in der
  // nächsten Stunde mit ihr – get_lesson fragt danach); die Grundschule bleibt unverändert
  const s = F.sekCtx(P.unitContext);
  for (const [n, p] of [["Einheit", P.claudeUnitPrompt({ unitId: u.id, subject: "powi", klass: "8B", params: {}, slots: [], bases: [], missing: [] })], ["Selbstlern-Phase", SL.claudeSelbstlernPrompt({ ...s, row: null })],
    ["Selbstlern-Phase Jg. 6", SL.claudeSelbstlernPrompt({ ...s, klass: "6B", row: null })], ["Einheit Grundschule", G.claudeGsUnitPrompt({ unitId: u.id, course: { subjectName: "Religion" }, params: {}, slots: [] })],
    ["Überarbeitung Grundschule", G.claudeUnitRevisionPrompt({ unit: { ...u, subject: "gs", klass: "gs0123abcd" }, now: Date.now() })]]) assert.ok(!p.includes(KEY), n);
});

test("Präsentations-Prompt: zu jeder Arbeitsphase Gerüst-Folie (leeres Schaubild bzw. leere Tabelle, Raum für Fragen) und Ergebnis-Folie; Hinweis in den Notizen der Lehrkraft", () => {
  const ctx = { subject: "powi", klass: "8C", lesson: { title: "BVerfG", topic: "Das Bundesverfassungsgericht", durationMin: 45 }, materials: [], sheets: [], code: "K7QM4X" };
  const r = S.plenumSlidesRule(false), a = S.plenumSlidesRule(true);
  for (const s of ["Sicherung im Plenum zu jeder Arbeitsphase – auch nach einem Feibeitsblatt, obwohl das KI-Feedback die Antworten schon rückmeldet",
    "zuerst eine Gerüst-Folie mit dem leeren Schaubild bzw. der leeren Tabelle, die die Klasse gemeinsam füllt (mit Raum für Fragen)", "danach die Ergebnis-Folie mit den Lösungen",
    "leicht gekürzt und teilweise exemplarisch, wo das sinnvoll ist", "In den Notizen zur Gerüst-Folie steht, wie die Lehrkraft die Besprechung führt", "„" + S.NOTE_DO_LABEL + " Sammelt Fragen zur Arbeitsphase"])
    assert.ok(r.includes(s), s);
  assert.ok(a.startsWith("Sicherung im Plenum zu jeder Arbeitsphase: zuerst eine Gerüst-Folie") && !a.includes("Feibeitsblatt"), "Jg. 5/6 ohne Feibeitsblatt");
  for (const [klass, rule] of [["8C", r], ["Q2-GK", r], ["EA", r], ["6B", a], ["5A", a]]) {
    const p = S.claudePresentationPrompt({ ...ctx, klass }, "**1) Einstieg**\n- Karikatur\n\n**2) Partnerarbeit**\n- Feibeitsblatt ~~Gewaltenteilung~~", []);
    assert.equal(count(p, rule), 1, klass);
    assert.ok(p.includes("keine Lösungen vor den Arbeitsphasen.\n- " + rule + "\n"), klass + ": direkt nach den Sicherungsfolien");
    assert.ok(!/Platzhalter/.test(p), "„Platzhalter“ bleibt ein internes Wort");
  }
  // die Grundschule hat keine Präsentation – riefe sie den Prompt doch auf, bliebe er ohne den Baustein
  assert.ok(!S.claudePresentationPrompt({ ...ctx, subject: S.GS_SUBJECT, klass: "gs0123abcd" }, "**1) Einstieg**", []).includes("Gerüst-Folie"));
});
