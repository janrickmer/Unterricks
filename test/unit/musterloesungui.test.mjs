// Nachtrag 63, Teil B: Musterlösung einer Selbstlern-Phase – Lehrkraft-Seite (Karte „Selbstlern-Phase“ mit Zustand und „Jetzt freigeben“, Abzeichen in der Materialliste),
// Sitzungsdatei und „Alle Unterlagen dieser Sitzung“ (die Kennzeichnung reist mit, nie als Material, das Schüler:innen sofort sähen) und die Schüleransicht (Quelltext –
// app.js lässt sich ohne Router nicht laden; im echten Browser prüft es der E2E-Schritt). Frei erfundene Inhalte.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
const { stubs, installDom } = await import("./fake-dom.mjs");
register(stubs);
const D = installDom({ hash: "#/lk/s/x" });
const SL = await import("../../public/selbstlern.js");
const UI = await import("../../public/substitute.js");
const IO = await import("../../public/sessionio.js");
const { readZip } = await import("../../public/zip.js");
const src = (f) => readFileSync(new URL("../../public/" + f, import.meta.url), "utf8");

const SEK = { lessonId: "l1", code: "K7QM4X", subject: "powi", klass: "8B", lesson: { title: "Gewaltenteilung", durationMin: 45, date: "2026-11-17", startTime: "08:00" } };
const STORED = { kind: "selbstlern", v: 1, analog: false, einleitung: "", hinweisAufsicht: "", material: [], hausaufgabe: "Erledige alle Stationen.",
  stationen: [{ nr: 1, id: "11111111", titel: "Arbeitsblatt", typ: "material", anleitung: "Bearbeite es.", minuten: 30, fileId: "5".repeat(16) }] };
const SOL = "9".repeat(16);
function mount({ next = { date: "2026-11-19", startTime: "08:00" }, releasedAt = null, analog = false, withSol = true } = {}) {
  const calls = [], painted = [];
  globalThis.__tapi = async (method, path) => {
    calls.push(method + " " + path);
    if (path === "/api/teacher/files/" + SOL + "/release") return { ok: true, file: { id: SOL, name: "Musterlösung.pdf", area: "student", status: "ready", source: "selbstlern", solution: { releasedAt: 123 } } };
    return { ok: true };
  };
  const st = { lesson: { id: "l1", subject: "powi", klass: analog ? "6B" : "8B", title: "Gewaltenteilung", date: "2026-11-17", homework: "" },
    files: [{ id: "5".repeat(16), name: "Arbeitsblatt.pdf", area: "student", status: "ready", source: "selbstlern" },
      ...(withSol ? [{ id: SOL, name: "Musterlösung.pdf", area: "student", status: "ready", source: "selbstlern", solution: { releasedAt } }] : [])],
    drafts: [], sheets: [], sub: { status: "selbstlern", proposal: { ...STORED, analog }, archive: { portal: "", sheets: [] }, confirmedAt: 1, updatedAt: 1 } };
  const cards = UI.substituteCards({ id: "l1", st, L: () => st.lesson, ctx: () => SEK, analog, reload: () => {}, openDraft: () => {}, flushPortal: () => {},
    teacherNext: () => "2026-11-19", solutionNext: () => next, onFilesChanged: () => painted.push(1) });
  const app = document.getElementById("app"); while (app.firstChild) app.firstChild.remove(); app.append(cards.main, cards.side);
  const btn = (t) => [...document.querySelectorAll("#app button")].find((b) => b.textContent === t);
  return { st, calls, painted, btn, cards };
}

test("Karte „Selbstlern-Phase“: Abschnitt „Musterlösung“ mit Zustand (ab Beginn der nächsten Sitzung), „Jetzt freigeben“ mit Rückfrage, danach sichtbar – Fokus auf dem neuen Zustand", async () => {
  const next = { date: "2030-01-10", startTime: "08:00" };   // die Karte rechnet mit der Uhr des Geräts – die nächste Sitzung liegt hier in der Zukunft
  const m = mount({ next });
  const box = document.querySelector(".sl-solution");
  assert.ok(box && box.querySelector("h3#sl-sol-h").textContent === "Musterlösung" && box.getAttribute("aria-labelledby") === "sl-sol-h");
  const t = box.textContent;
  for (const s of ["„Musterlösung.pdf“", "für die Schüler:innen ab Do, 10.01.2030, 08:00 Uhr (Beginn der nächsten Sitzung)", "erst ab dem Beginn der nächsten Sitzung dieser Lerngruppe – vorher weder in der Liste noch über einen Link",
    "Mit „Jetzt freigeben“ geben Sie sie sofort frei."]) assert.ok(t.includes(s), s);
  assert.ok(!document.querySelector(".selbstlern").textContent.includes("ohne Station (die Schüler:innen sehen es trotzdem)"), "die Musterlösung ist kein Material ohne Station");
  assert.ok(!t.includes("Jahrgang 5/6"), "Hinweis zu Jg. 5/6 nur dort");
  // Abbrechen: nichts gesendet
  m.btn("Jetzt freigeben").click(); await D.sleep(5);
  let dlg = document.querySelector(".modal");
  assert.ok(dlg.textContent.includes("Musterlösung jetzt freigeben?") && dlg.textContent.includes("„Musterlösung.pdf“ ist dann sofort für die Schüler:innen sichtbar – nicht erst zu Beginn der nächsten Sitzung. Das lässt sich nicht zurücknehmen."));
  [...dlg.querySelectorAll("button")].find((b) => b.textContent === "Abbrechen").click(); await D.sleep(5);
  assert.ok(!m.calls.some((x) => x.endsWith("/release")));
  // Jetzt freigeben
  m.btn("Jetzt freigeben").click(); await D.sleep(5);
  dlg = document.querySelector(".modal");
  [...dlg.querySelectorAll("button")].find((b) => b.textContent === "Jetzt freigeben").click(); await D.sleep(20);
  assert.ok(m.calls.includes("POST /api/teacher/files/" + SOL + "/release") && m.painted.length === 1);
  const state = document.querySelector(".sl-sol-state");
  assert.ok(state.textContent === "für die Schüler:innen sichtbar (von Ihnen freigegeben)" && state.className.includes("okc") && !m.btn("Jetzt freigeben"));
  assert.equal(document.activeElement, state, "der Fokus geht auf den neuen Zustand (der Knopf ist weg)");
  assert.ok([...document.querySelectorAll(".toast")].some((x) => x.textContent === "Die Musterlösung ist jetzt für die Schüler:innen sichtbar."));
});

test("Karte: ohne folgende Sitzung (Hinweis + „Jetzt freigeben“), nach dem Beginn der nächsten Sitzung sichtbar ohne Knopf, Jg. 5/6 mit Hinweis zum Ausdrucken; ohne Musterlösung kein Abschnitt", () => {
  mount({ next: null });
  assert.ok(document.querySelector(".sl-sol-state").textContent === "noch keine folgende Sitzung – wird freigegeben, sobald die nächste Sitzung dieser Lerngruppe beginnt" &&
    [...document.querySelectorAll(".sl-solution button")].some((b) => b.textContent === "Jetzt freigeben"));
  mount({ next: { date: "2026-11-01", startTime: "08:00" } });
  assert.ok(document.querySelector(".sl-sol-state").textContent.startsWith("für die Schüler:innen sichtbar (seit dem Beginn der nächsten Sitzung am So, 01.11.2026, 08:00 Uhr)") && !document.querySelector(".sl-solution button"));
  mount({ analog: true });
  assert.ok(document.querySelector(".sl-solution .hint").textContent === SL.SOLUTION_ANALOG_HINT);
  mount({ withSol: false });
  assert.equal(document.querySelector(".sl-solution"), null, "ältere Selbstlern-Phasen ohne Musterlösung bleiben, wie sie waren");
});

test("Sitzungsseite: Abzeichen „Musterlösung – …“ in der Materialliste, Karte und Liste folgen der nächsten Sitzung und der Freigabe (auch aus einem anderen Fenster)", () => {
  const s = src("session.js");
  assert.ok(s.includes("const revealFileBadge = (f) => (f.solution && f.area === \"student\" ? solutionBadge(f)"), "statt des Hinweises zur Materialfolie");
  assert.ok(s.includes("solutionNext: () => d.solutionNext || null, onFilesChanged: () => { paintFiles(); solPainted = solSig(); } }"));
  assert.ok(s.includes("if (solSig() !== solPainted) { solPainted = solSig(); if (st.sub && st.sub.status === \"selbstlern\") sub.paint(); paintFiles(); }"), "nur bei einer Änderung neu (Fokus)");
});

test("Sitzungsdatei: die Musterlösung reist gekennzeichnet als Material nur für die Lehrkraft mit (beim Laden nie sofort für Schüler:innen); „Alle Unterlagen“: Ordner der Lehrkraft", async () => {
  const pdf = new Uint8Array([37, 80, 68, 70, 45, 49]);
  globalThis.__tapi = async (method, path) => { const m = /^\/api\/teacher\/files\/([0-9a-f]+)\/link$/.exec(path); if (m) return { url: "/dl/" + m[1] }; throw Object.assign(new Error("unbekannt " + path), { status: 404 }); };
  const old = globalThis.fetch;
  globalThis.fetch = async () => new Response(pdf);
  try {
    const detail = { lesson: { subject: "powi", klass: "8B", title: "T", topic: "", date: "2026-11-17", portal: "" }, drafts: [], sheets: [], messages: [],
      files: [{ id: "5".repeat(16), name: "Arbeitsblatt.pdf", area: "student", kind: "file", mime: "application/pdf", status: "ready", source: "selbstlern" },
        { id: SOL, name: "Musterlösung.pdf", area: "student", kind: "file", mime: "application/pdf", status: "ready", source: "selbstlern", solution: { releasedAt: null } }] };
    const z = await IO.buildSessionZip(detail, { fb: null });
    const data = JSON.parse(new TextDecoder().decode((await readZip(z.bytes)).find((e) => e.name === "sitzung.json").data));
    assert.deepEqual(data.files.map((f) => [f.name, f.area, f.musterloesung === true]), [["Arbeitsblatt.pdf", "student", false], ["Musterlösung.pdf", "teacher", true]]);
    assert.ok(z.notes.includes("„Musterlösung.pdf“ ist die Musterlösung der Selbstlern-Phase – in der Datei liegt sie bei „Material nur für die Lehrkraft“ (beim Laden sähen die Schüler:innen sie sonst sofort)."), z.notes.join(" | "));
    // Laden: Bereich aus der Datei (Lehrkraft) – nie bei den Schüler:innen
    const plan = IO.planSessionImport(data, { subject: "powi", klass: "8B", date: "2026-11-24" });
    assert.deepEqual(plan.bins.map((f) => [f.name, f.area]), [["Arbeitsblatt.pdf", "student"], ["Musterlösung.pdf", "teacher"]]);
  } finally { globalThis.fetch = old; }
  const lz = src("lessonzip.js");
  assert.ok(lz.includes("if (f.solution && f.area === \"student\") {\n      await put(LZ_FOLDERS.teacher, f, false);"), "„Alle Unterlagen“: Musterlösung im Ordner der Lehrkraft, mit Hinweis");
});

test("Schüleransicht (app.js): eigene Karte „Musterlösung“ unter dem Material – vorher nur der Hinweis mit dem Beginn der nächsten Sitzung; neu Erschienenes angesagt", () => {
  const a = src("app.js"), room = a.slice(a.indexOf("async function studentRoom("), a.indexOf("/* Zeile einer Datei im Material"));
  assert.ok(room.includes('h("section", { class: "card solution", "aria-labelledby": "sol-h" }, h("h2", { id: "sol-h", text: "Musterlösung" })'), "deutlich als „Musterlösung“ bezeichnet");
  assert.ok(room.includes('"Vergleiche deine Ergebnisse aus der Selbstlern-Phase mit der Musterlösung."') && room.includes('" hier zu Beginn der nächsten Sitzung" + nx + "."') && room.includes('"Die Musterlösung erscheint"'), "du-Form");
  assert.ok(room.includes("const want = [!sl || sheetsShown.length || matFiles.length ? matCard : null, sol ? solCard : null, notfallFiles.length ? nfCard : null]"), "unter dem Material, vor den Notfall-Feibeitsblättern");
  assert.ok(room.includes("const solRows = fill(solList, solFiles.map((f) => ({ k: keyOf(\"m\", f), name: f.name, make: () => fileRow(f) })), fresh);"), "„neu“ und Ansage wie beim Material");
});
