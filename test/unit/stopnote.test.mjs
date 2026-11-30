// Nachtrag 61 (Entscheidung der Lehrkraft vom 30.11.2026): Vermerk am Zwischenstopp – „⏸ Zwischenstopp – weiter bei Bildkarte 4“. Endet die Stunde mitten in einer
// Geschichte, geht es in der nächsten Stunde dort weiter statt mit der ganzen Vorlesezeile von vorn. Geprüft: insertStop mit und ohne Vermerk (ohne byte-gleich),
// alle Helfer rund um die Stopp-Zeile, stopParts/stopNoteOf, die Anzeige (Vorschau Grundschule und Gymnasium), die Weitergabe an die nächste Stunde (Prompt
// „Stunde mit Claude planen“, get_lesson samt prevStopInfo) und der Hinweis zum Zwischenstopp der Sitzung selbst in get_lesson. Frei erfundene Inhalte.
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
const { installDom, stubs } = await import("./fake-dom.mjs");
register(stubs);
installDom({ hash: "#/lk" });
const S = await import("../../public/shared.js");
const SH = await import("../../public/sharelib.js");
const PV = await import("../../public/portalview.js");
const P = await import("../../public/planning.js");
const { fakeCtx } = await import("./fake-d1.mjs");
const L = await import("../../worker/lessons.js");
const GS = await import("../../worker/gs.js");
const { routeMcp } = await import("../../worker/mcp.js");
const { sha256Hex } = await import("../../worker/lib.js");
const { setSetting } = await import("../../worker/db.js");

const PLAN = "**1) Ankommen (5 Min.)**\n- Begrüßungslied\n\n**2) Erzählung (15 Min., Sitzkreis)**\n- __Lehrkraft liest den Vorlesetext vor.__\n- Gespräch\n**3) Abschluss**\n- Lied";
const NOTE = "weiter bei Bildkarte 4", WITH = "⏸ Zwischenstopp – weiter bei Bildkarte 4";

test("insertStop mit Vermerk: eigene Zeile „⏸ Zwischenstopp – …“, ohne Vermerk byte-gleich wie bisher; einzeilig, ohne Zeichen, höchstens 80 Zeichen", () => {
  const a = S.insertStop(PLAN, 3, NOTE);
  assert.deepEqual(a, { text: PLAN.replace("**2) Erzählung", WITH + "\n**2) Erzählung"), line: 3 });
  for (const n of [undefined, null, "", "   ", "**", "\n"]) assert.deepEqual(S.insertStop(PLAN, 3, n), { text: PLAN.replace("**2) Erzählung", S.STOP_LINE + "\n**2) Erzählung"), line: 3 }, String(n));
  assert.equal(S.insertStop(PLAN, 3).text.split("\n")[3], "⏸ Zwischenstopp");
  // Verschieben: ein vorhandener Zwischenstopp (mit Vermerk) fällt weg, der neue trägt seinen eigenen bzw. keinen
  assert.equal(S.insertStop(a.text, 6).text, PLAN.replace("- Gespräch", S.STOP_LINE + "\n- Gespräch"));
  assert.equal(S.insertStop(a.text, 6, "weiter bei Bildkarte 6").text, PLAN.replace("- Gespräch", "⏸ Zwischenstopp – weiter bei Bildkarte 6\n- Gespräch"));
  assert.equal(S.insertStop(PLAN, 3, "a\nb **fett** ~~k~~ __u__ --s-- `c` [[pdf:0123456789abcdef]]").text.split("\n")[3], "⏸ Zwischenstopp – a b fett k u s c pdf:0123456789abcdef");
  assert.equal(S.insertStop(PLAN, 3, "x".repeat(200)).text.split("\n")[3], "⏸ Zwischenstopp – " + "x".repeat(80));
  assert.equal(S.STOP_NOTE_MAX, 80);
});

test("die Stopp-Zeile mit Vermerk zählt überall wie ohne: isStopLine, hasStop, removeStops, Fingerabdruck, Kopieren ins Schulportal, Verweise, Weitergabe, stopForShown", () => {
  const t = S.insertStop(PLAN, 3, NOTE).text, t0 = S.insertStop(PLAN, 3).text;
  assert.ok(S.isStopLine(WITH) && S.isStopLine("  ⏸  Zwischenstopp: Rest morgen") && !S.isStopLine("Zwischenstopp – weiter") && !S.isStopLine("⏸ Zwischenstoppen"));
  assert.ok(S.hasStop(t));
  assert.equal(S.removeStops(t), PLAN);
  assert.equal(S.portalForCopy(t), PLAN);
  assert.equal(S.planFingerprint(t), S.planFingerprint(PLAN), "ein Zwischenstopp – auch mit Vermerk – ändert die Planung nicht");
  assert.equal(S.planFingerprint(t), S.planFingerprint(t0));
  assert.equal(SH.planWithoutStop(t), PLAN);
  assert.equal(SH.isPlannedText(WITH), false, "nur ein Zwischenstopp ist keine Planung");
  assert.deepEqual(S.planRefs("- [[pdf:0123456789abcdef]]\n⏸ Zwischenstopp – weiter bei [[pdf:fedcba9876543210]]\n- [[pdf:1111111111111111]]"),
    { all: ["0123456789abcdef", "1111111111111111"], beforeStop: ["0123456789abcdef"], hasStop: true });
  // Zwischenstopp aus der Präsentation: ein vorhandener mit Vermerk wird verschoben (insertStop)
  const r = S.stopForShown(t, [1, 2, 3], 2, null);
  assert.equal(r.text, PLAN.replace("**3) Abschluss**", S.STOP_LINE + "\n**3) Abschluss**"));
});

test("stopParts liefert den Vermerk (nur mit Vermerk), stopNoteOf liest ihn; parsePlanMarkup und parsePortalMarkup tragen ihn an der Stopp-Zeile", () => {
  const t = S.insertStop(PLAN, 3, NOTE).text;
  assert.deepEqual(S.stopParts(t), { done: "**1) Ankommen (5 Min.)**\n- Begrüßungslied", open: PLAN.slice(PLAN.indexOf("**2)")), note: NOTE });
  assert.deepEqual(S.stopParts(S.insertStop(PLAN, 3).text), { done: "**1) Ankommen (5 Min.)**\n- Begrüßungslied", open: PLAN.slice(PLAN.indexOf("**2)")) }, "ohne Vermerk wie bisher");
  assert.deepEqual(S.stopParts(PLAN), { done: PLAN, open: "" });
  assert.equal(S.stopNoteOf(t), NOTE);
  assert.equal(S.stopNoteOf(WITH), NOTE);
  for (const [line, want] of [["⏸ Zwischenstopp", ""], ["⏸ Zwischenstopp:  Rest morgen ", "Rest morgen"], ["⏸Zwischenstopp—weiter bei Bildkarte 2", "weiter bei Bildkarte 2"], ["kein Stopp", ""], [null, ""]])
    assert.equal(S.stopNoteOf(line), want, String(line));
  assert.equal(S.stopNoteOf("x\n" + WITH + "\n⏸ Zwischenstopp – anders"), NOTE, "der erste zählt");
  assert.deepEqual(S.parsePlanMarkup(t)[3], { type: "stop", runs: [], note: NOTE });
  assert.deepEqual(S.parsePortalMarkup(t)[3], { type: "stop", runs: [], note: NOTE });
  assert.deepEqual(S.parsePlanMarkup(S.insertStop(PLAN, 3).text)[3], { type: "stop", runs: [] }, "ohne Vermerk wie bisher");
  assert.equal(S.stopNoteText(NOTE), "Vermerk am Zwischenstopp: „weiter bei Bildkarte 4“ – die Geschichte wurde bis vor Bildkarte 4 vorgelesen; setze dort fort.");
  assert.equal(S.stopNoteText("Rest morgen"), "Vermerk am Zwischenstopp: „Rest morgen“.");
});

test("Anzeige: Reiter „Zwischenstopp – bis hierher geschafft, weiter bei Bildkarte 4“ im Verlaufsplan (Grundschule) und im Schulportal-Eintrag (Gymnasium); ohne Vermerk wie bisher", () => {
  const t = S.insertStop(PLAN, 3, NOTE).text;
  const gs = PV.paintPlanPreview(document.createElement("div"), t), gym = PV.paintPortalPreview(document.createElement("div"), t);
  for (const box of [gs, gym]) {
    const f = box.querySelector(".stopfield");
    assert.equal(f.textContent, "Zwischenstopp – bis hierher geschafft, weiter bei Bildkarte 4");
    assert.deepEqual([f.getAttribute("role"), f.querySelector(".stopnote").textContent, f.parentNode.dataset.line], ["note", NOTE, "3"]);
  }
  assert.equal(PV.paintPlanPreview(document.createElement("div"), S.insertStop(PLAN, 3).text).querySelector(".stopfield").textContent, "Zwischenstopp – bis hierher geschafft, ab hier weiterarbeiten");
  assert.equal(PV.stopField().textContent, "Zwischenstopp" + PV.STOP_FIELD_TEXT);
  assert.equal(PV.stopField().querySelector(".stopnote"), null);
});

/* ---------- Weitergabe an die nächste Stunde ---------- */
const PS = (portal, extra = {}) => ({ id: "a".repeat(16), title: "Josef und seine Brüder", date: "2026-11-24", portal, portalVersion: 3, ...extra });
test("Prompt „Stunde mit Claude planen“ und get_lesson (stopCarrySection, stopLessonLines): mit Vermerk eine Zeile dazu, ohne Vermerk byte-gleich", () => {
  const t = S.insertStop(PLAN, 3, NOTE).text, t0 = S.insertStop(PLAN, 3).text;
  const carry = P.stopCarrySection(PS(t), { gs: true }), carry0 = P.stopCarrySection(PS(t0), { gs: true });
  const line = "Vermerk am Zwischenstopp: „weiter bei Bildkarte 4“ – die Geschichte wurde bis vor Bildkarte 4 vorgelesen; setze dort fort.";
  assert.equal(carry, carry0.replace("\n>>>\nMaterial", "\n>>>\n" + line + "\nMaterial"), "direkt nach dem nicht geschafften Teil");
  assert.ok(!carry0.includes("Vermerk"));
  // vom Server (prevStopInfo mit done/open/note) wie aus dem Eintrag
  const p = S.stopParts(t);
  assert.equal(P.stopCarrySection(PS(t, { done: p.done, open: p.open, note: p.note }), { gs: true }), carry);
  assert.equal(P.stopCarrySection(PS(t0, { done: p.done, open: p.open }), { gs: true }), carry0);
  const lines = P.stopLessonLines(PS(t), { gs: true }), lines0 = P.stopLessonLines(PS(t0), { gs: true });
  const k = lines.indexOf(line);
  assert.ok(k > 0 && lines[k - 1] === ">>>" && lines[k - 2] === p.open, "get_lesson: nach dem nicht geschafften Teil");
  assert.deepEqual(lines.filter((x) => x !== line), lines0);
  // Gymnasium (von Hand eingetippter Vermerk): dieselbe Zeile ohne den Satz zur Geschichte
  const g = P.stopLessonLines(PS("**1) A**\n⏸ Zwischenstopp – ab Aufgabe 3\n**2) B**"), { gs: false });
  assert.ok(g.includes("Vermerk am Zwischenstopp: „ab Aufgabe 3“."));
});

/* ---------- Server: prevStopInfo und get_lesson (D1-Nachbildung) ---------- */
const TOKEN = "lehrkraft-token-61";
test("Server: prevStopInfo liefert den Vermerk; get_lesson nennt ihn bei der Sitzung selbst und bei der nächsten (offener Teil) – ohne Vermerk wie bisher", async () => {
  const c = fakeCtx();
  await c.db.prepare("INSERT INTO teacher_tokens(token_hash, device_hash, created_at, expires_at, last_used) VALUES(?1, 'd', ?2, ?3, ?2)").bind(await sha256Hex(TOKEN), c.now, c.now + 3600e3).run();
  await setSetting(c.db, "mcp", { hash: await sha256Hex("mcp|geheim"), createdAt: 1 });
  const req = new Request("https://unterricks.test/api/teacher/gs/courses", { method: "POST", headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" },
    body: JSON.stringify({ grade: 2, classes: ["a"], religion: true, description: "Bibel", weekdays: [{ day: 2, minutes: 45, time: "08:00" }], classSize: 20 }) });
  const k = (await (await GS.routeGsCourseCreate({ ...c, request: req, ip: "1.2.3.4", waitUntil: () => {} })).json()).course;
  const l1 = await L.createLesson(c.db, { subject: "gs", klass: k.id, title: "Josef und seine Brüder", date: "2026-11-24", startTime: "08:00", durationMin: 45 }, c.now);
  const l2 = await L.createLesson(c.db, { subject: "gs", klass: k.id, title: "Josef in Ägypten", date: "2026-12-01", startTime: "08:00", durationMin: 45 }, c.now + 1);
  await L.savePortal(c.db, l1.id, S.insertStop(PLAN, 3, NOTE).text, null, "lehrkraft", c.now);
  const mcp = async (name, args) => {
    const r = new Request("https://unterricks.test/mcp/geheim", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) });
    return (await (await routeMcp({ ...c, request: r, ip: "1.2.3.4", waitUntil: () => {} }, "geheim")).json()).result.content[0].text;
  };
  const prev = await L.getLesson(c.db, l1.id), cur = await L.getLesson(c.db, l2.id);
  const ps = await L.prevStopInfo(c.db, cur, prev, null);
  assert.deepEqual([ps.note, ps.open.split("\n")[0]], [NOTE, "**2) Erzählung (15 Min., Sitzkreis)**"]);
  let t = await mcp("get_lesson", { lesson_id: l1.id });
  assert.ok(t.includes("(„⏸ Zwischenstopp“ hat die Lehrkraft gesetzt: bis dorthin wurde die Stunde geschafft, alles danach ist noch offen. Vermerk am Zwischenstopp: „weiter bei Bildkarte 4“ – " +
    "die Geschichte wurde bis vor Bildkarte 4 vorgelesen; setze dort fort.)"), t.slice(0, 2000));
  t = await mcp("get_lesson", { lesson_id: l2.id });
  assert.ok(t.includes("## Vorige Stunde nicht vollständig beendet") && t.includes(">>>\nVermerk am Zwischenstopp: „weiter bei Bildkarte 4“ – die Geschichte wurde bis vor Bildkarte 4 vorgelesen; setze dort fort.\n"), t);
  // ohne Vermerk: wie bisher
  await L.savePortal(c.db, l1.id, S.insertStop(PLAN, 3).text, null, "lehrkraft", c.now + 5);
  const ps0 = await L.prevStopInfo(c.db, cur, await L.getLesson(c.db, l1.id), null);
  assert.ok(!("note" in ps0));
  t = await mcp("get_lesson", { lesson_id: l1.id });
  assert.ok(t.includes("(„⏸ Zwischenstopp“ hat die Lehrkraft gesetzt: bis dorthin wurde die Stunde geschafft, alles danach ist noch offen.)") && !t.includes("Vermerk am Zwischenstopp"));
  assert.ok(!(await mcp("get_lesson", { lesson_id: l2.id })).includes("Vermerk am Zwischenstopp"));
});
