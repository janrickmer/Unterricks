// Nachtrag 69 (Wunsch der Lehrkraft vom 07.12.2026): Im roten Kasten „Hinweis: Die letzte Stunde wurde nicht vollständig beendet“ steht auch, welche
// Hausaufgabe die Schüler:innen in der letzten Stunde aufbekamen (Gymnasium und Grundschule; ohne Hausaufgabe „keine eingetragen“), und Claude erfährt sie
// beim Planen (Prompt „Stunde mit Claude planen“, get_lesson, Backup-Chat). Fehlt das Feld (älterer Server, knappe Objekte), bleibt alles wie bisher.
// Frei erfundene Inhalte.
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
const { installDom, stubs } = await import("./fake-dom.mjs");
register(stubs);
installDom({ hash: "#/lk" });
const S = await import("../../public/shared.js");
const PV = await import("../../public/portalview.js");
const P = await import("../../public/planning.js");
const G = await import("../../public/gsplanning.js");
const F = await import("./stop-fixtures.mjs");
const { fakeCtx } = await import("./fake-d1.mjs");
const L = await import("../../worker/lessons.js");
const GS = await import("../../worker/gs.js");
const { routeMcp } = await import("../../worker/mcp.js");
const { sha256Hex } = await import("../../worker/lib.js");
const { setSetting } = await import("../../worker/db.js");

const PORTAL = "**1) Einstieg**\n- Karikatur\n" + S.STOP_LINE + "\n**2) Partnerarbeit**\n- ~~M1~~ lesen";
const PS = (extra = {}) => ({ id: "a".repeat(16), title: "Was ist Macht?", date: "2026-11-24", portal: PORTAL, portalVersion: 2, done: "**1) Einstieg**\n- Karikatur",
  open: "**2) Partnerarbeit**\n- ~~M1~~ lesen", decision: null, ...extra });
const HW = "Lies M2 und beantworte Aufgabe 3 schriftlich.\nBring dein Heft mit.";

test("Texte: Überschrift, „keine eingetragen“ und der Satz an Claude", () => {
  assert.equal(P.STOP_HW_HEAD, "Hausaufgabe der vorigen Stunde (so in Unterricks eingetragen):");
  assert.equal(P.STOP_HW_NONE, "Hausaufgabe der vorigen Stunde: keine eingetragen.");
  assert.equal(P.STOP_HW_USE, "Berücksichtige sie beim Planen dieser Stunde (z. B. eine kurze Besprechung), soweit sie dazu passt.");
  assert.equal(PV.STOP_HW_LABEL, "Hausaufgabe aus der letzten Stunde: ");
  assert.equal(PV.STOP_HW_EMPTY, "keine eingetragen");
  assert.deepEqual([P.stopHomeworkOf(PS()), P.stopHomeworkOf(PS({ homework: "" })), P.stopHomeworkOf(PS({ homework: "  x \n" })), P.stopHomeworkOf(null)], [null, "", "x", null]);
});

test("Karte: Hausaufgabe nach „Nicht geschafft“ (Gymnasium mit Schulportal-Zeichen, Grundschule als Text); ohne Hausaufgabe „keine eingetragen“; ohne Feld keine Zeile; sehr lange gekürzt", () => {
  // Gymnasium: wie überall bei der Hausaufgabe mit Schulportal-Zeichen – je Zeile ein Absatz, **fett** fett
  const gym = PV.prevStopCard(PS({ homework: "Lies **M2** und beantworte Aufgabe 3.\n- Heft mitbringen" }), { id: "prevstop" }).querySelector("#prevstop-hw");
  assert.equal(gym.textContent, "Hausaufgabe aus der letzten Stunde: Lies M2 und beantworte Aufgabe 3.Heft mitbringen");
  assert.deepEqual([gym.querySelectorAll(".stophw-text p.pl").length, gym.querySelectorAll(".stophw-text li").length, gym.querySelector(".stophw-text strong").textContent], [1, 1, "M2"]);
  // Grundschule (für die Eltern, reiner Text): Zeilenumbrüche bleiben im Text (CSS pre-line)
  const gsHw = PV.prevStopCard(PS({ homework: "Male **ein** Bild.\nBring Stifte mit." }), { gs: true, id: "gs-prevstop" }).querySelector("#gs-prevstop-hw");
  assert.equal(gsHw.querySelector("span.stophw-text").textContent, "Male **ein** Bild.\nBring Stifte mit.");
  for (const gs of [false, true]) {
    const id = gs ? "gs-prevstop" : "prevstop";
    const card = PV.prevStopCard(PS({ homework: HW }), { gs, id });
    const hw = card.querySelector("#" + id + "-hw");
    assert.ok(hw && hw.classList.contains("stophw") && hw.classList.contains("small"), "eigene Zeile");
    assert.equal(hw.textContent, "Hausaufgabe aus der letzten Stunde: " + (gs ? HW : HW.replace("\n", "")));
    assert.equal(hw.querySelector("strong").textContent, "Hausaufgabe aus der letzten Stunde: ");
    assert.equal(hw.previousElementSibling.id, id + "-open", "direkt nach „Nicht geschafft“");
    assert.equal(hw.nextElementSibling.id, id + "-state", "vor dem Stand der Entscheidung");
    assert.equal(PV.prevStopCard(PS({ homework: "" }), { gs, id }).querySelector("#" + id + "-hw").textContent, "Hausaufgabe aus der letzten Stunde: keine eingetragen");
    assert.equal(PV.prevStopCard(PS({ homework: "   \n " }), { gs, id }).querySelector("#" + id + "-hw").textContent, "Hausaufgabe aus der letzten Stunde: keine eingetragen");
    assert.equal(PV.prevStopCard(PS(), { gs, id }).querySelector("#" + id + "-hw"), null, "älterer Server ohne Feld: keine Zeile (nichts Falsches behaupten)");
  }
  const long = "x".repeat(5000), t = PV.prevStopCard(PS({ homework: long }), { id: "p" }).querySelector("#p-hw").textContent;
  assert.equal(t, "Hausaufgabe aus der letzten Stunde: " + "x".repeat(1199) + "…");
  // Nutzertext nur als Text (kein HTML)
  const evil = PV.prevStopCard(PS({ homework: "<b>fett</b><img src=x onerror=alert(1)>" }), { id: "p" }).querySelector("#p-hw");
  assert.equal(evil.querySelector("img"), null);
  assert.ok(evil.textContent.endsWith("<b>fett</b><img src=x onerror=alert(1)>"));
});

test("Prompt „Stunde mit Claude planen“ (Gymnasium und Grundschule): Hausaufgabe nach dem offenen Teil; ohne Feld byte-gleich wie bisher", () => {
  const carry0 = P.stopCarrySection(PS(), { gs: false });
  const carry = P.stopCarrySection(PS({ homework: HW }), { gs: false });
  const block = P.STOP_HW_HEAD + "\n<<<\n" + HW + "\n>>>\n" + P.STOP_HW_USE;
  assert.ok(!carry0.includes("Hausaufgabe der vorigen Stunde"), "ohne Feld nichts");
  assert.equal(carry, carry0.replace("\n>>>\nStand:", "\n>>>\n" + block + "\nStand:"), "direkt nach dem nicht geschafften Teil, vor dem Stand");
  assert.equal(P.stopCarrySection(PS({ homework: "" }), { gs: false }), carry0.replace("\n>>>\nStand:", "\n>>>\n" + P.STOP_HW_NONE + "\nStand:"));
  // Grundschule: vor dem Material nach dem Zwischenstopp
  const g0 = P.stopCarrySection(PS(), { gs: true }), g = P.stopCarrySection(PS({ homework: HW }), { gs: true });
  assert.equal(g, g0.replace("\n>>>\nMaterial", "\n>>>\n" + block + "\nMaterial"));
  // ganze Prompts
  const sek = P.claudeLessonPrompt({ ...F.sekCtx(P.unitContext), previousStop: PS({ homework: HW }) });
  assert.ok(sek.includes("## Vorige Stunde nicht vollständig beendet") && sek.includes(block));
  const gctx = F.gsCtx(P.unitContext), gs = G.claudeGsLessonPrompt({ ...gctx, previousStop: PS({ homework: "" }) });
  assert.ok(gs.includes(P.STOP_HW_NONE));
  // sehr lange Hausaufgabe: gekürzt
  assert.ok(P.stopCarrySection(PS({ homework: "y".repeat(2500) }), {}).includes("<<<\n" + "y".repeat(2000) + " […gekürzt]\n>>>\n" + P.STOP_HW_USE));
});

test("get_lesson und Backup-Chat (stopLessonLines, stopChatSection): dieselben Angaben als eigene Zeilen", () => {
  const lines0 = P.stopLessonLines(PS(), { gs: false }), lines = P.stopLessonLines(PS({ homework: HW }), { gs: false });
  const k = lines.indexOf(P.STOP_HW_HEAD);
  assert.ok(k > 0 && lines[k - 1] === ">>>" && lines[k + 1] === "<<<" && lines[k + 2] === HW && lines[k + 3] === ">>>" && lines[k + 4] === P.STOP_HW_USE, lines.join("\n"));
  assert.deepEqual(lines.slice(0, k).concat(lines.slice(k + 5)), lines0);
  assert.ok(P.stopLessonLines(PS({ homework: "" }), { gs: true }).includes(P.STOP_HW_NONE));
  const chat = P.stopChatSection(PS({ homework: HW }), { gs: false });
  assert.ok(chat.includes(P.STOP_HW_HEAD + "\n<<<\n" + HW + "\n>>>\n" + P.STOP_HW_USE));
  assert.ok(!P.stopChatSection(PS(), { gs: false }).includes("Hausaufgabe der vorigen Stunde"));
});

/* ---------- Server: prevStopInfo, GET lesson und get_lesson (D1-Nachbildung) ---------- */
const TOKEN = "lehrkraft-token-69";
test("Server: previousStop.homework ist die Hausaufgabe der vorigen Sitzung (getrimmt, \"\" = keine); GET lesson und get_lesson nennen sie", async () => {
  const c = fakeCtx();
  await c.db.prepare("INSERT INTO teacher_tokens(token_hash, device_hash, created_at, expires_at, last_used) VALUES(?1, 'd', ?2, ?3, ?2)").bind(await sha256Hex(TOKEN), c.now, c.now + 3600e3).run();
  await setSetting(c.db, "mcp", { hash: await sha256Hex("mcp|geheim"), createdAt: 1 });
  const l1 = await L.createLesson(c.db, { subject: "powi", klass: "8B", title: "Was ist Macht?", date: "2026-11-24", startTime: "08:00", durationMin: 45, homework: "  " + HW + "\n" }, c.now);
  const l2 = await L.createLesson(c.db, { subject: "powi", klass: "8B", title: "Wer hat Macht?", date: "2026-12-01", startTime: "08:00", durationMin: 45 }, c.now + 1);
  await L.savePortal(c.db, l1.id, PORTAL, null, "lehrkraft", c.now);
  const get = async (id) => (await (await L.routeLessonGet({ ...c, request: new Request("https://unterricks.test/api/teacher/lessons/" + id, { headers: { Authorization: "Bearer " + TOKEN } }), ip: "1.2.3.4", waitUntil: () => {} }, id)).json());
  const mcp = async (name, args) => {
    const r = new Request("https://unterricks.test/mcp/geheim", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) });
    return (await (await routeMcp({ ...c, request: r, ip: "1.2.3.4", waitUntil: () => {} }, "geheim")).json()).result.content[0].text;
  };
  let d = await get(l2.id);
  assert.equal(d.previousStop.homework, HW);
  let t = await mcp("get_lesson", { lesson_id: l2.id });
  const sec = t.slice(t.indexOf("## Vorige Stunde nicht vollständig beendet"));
  assert.ok(sec.includes(P.STOP_HW_HEAD + "\n<<<\n" + HW + "\n>>>\n" + P.STOP_HW_USE), sec.slice(0, 2500));
  // Hausaufgabe der vorigen Sitzung gelöscht → „keine eingetragen“ (Karte und get_lesson)
  await L.updateLesson(c.db, l1.id, { homework: "" }, c.now + 5);
  d = await get(l2.id);
  assert.equal(d.previousStop.homework, "");
  t = await mcp("get_lesson", { lesson_id: l2.id });
  assert.ok(t.includes(P.STOP_HW_NONE) && !t.includes(P.STOP_HW_HEAD));
  // ohne Zwischenstopp in der vorigen Sitzung: kein Abschnitt, also auch keine Hausaufgabe daraus
  await L.savePortal(c.db, l1.id, "**1) Einstieg**\n**2) Partnerarbeit**", null, "lehrkraft", c.now + 6);
  assert.equal((await get(l2.id)).previousStop, null);
  assert.ok(!(await mcp("get_lesson", { lesson_id: l2.id })).includes("Hausaufgabe der vorigen Stunde"));
  // Grundschule (Hausaufgabe für die Eltern) über prevStopInfo
  const req = new Request("https://unterricks.test/api/teacher/gs/courses", { method: "POST", headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" },
    body: JSON.stringify({ grade: 2, classes: ["a"], religion: true, description: "Bibel", weekdays: [{ day: 2, minutes: 45, time: "08:00" }], classSize: 20 }) });
  const k = (await (await GS.routeGsCourseCreate({ ...c, request: req, ip: "1.2.3.4", waitUntil: () => {} })).json()).course;
  const g1 = await L.createLesson(c.db, { subject: "gs", klass: k.id, title: "Josef", date: "2026-11-24", startTime: "08:00", durationMin: 45, homework: "Male ein Bild von Josef." }, c.now);
  const g2 = await L.createLesson(c.db, { subject: "gs", klass: k.id, title: "Josef in Ägypten", date: "2026-12-01", startTime: "08:00", durationMin: 45 }, c.now + 1);
  await L.savePortal(c.db, g1.id, "**1) Ankommen**\n" + S.STOP_LINE + "\n**2) Erzählung**", null, "lehrkraft", c.now);
  const ps = await L.prevStopInfo(c.db, await L.getLesson(c.db, g2.id), await L.getLesson(c.db, g1.id), null);
  assert.equal(ps.homework, "Male ein Bild von Josef.");
  assert.equal((await get(g2.id)).previousStop.homework, "Male ein Bild von Josef.");
});
