// Nachtrag 54 (29.11.2026): Feld „Wortwolken- und Textbündelfolien“ der Sitzungsseite (public/collectpanel.js) – Zeilen lesen und prüfen, Speichern an der
// Präsentation (hand), Warnung bei einer Umfrage auf derselben Folie, „Stand in dieser Sitzung“ mit Ausblenden/Einblenden und „Ergebnis löschen“; Sitzungsdatei
// (slideCollects, nur die Festlegung der Lehrkraft) und Prompts (Präsentations-Prompt, „Stunde mit Claude planen“, Chat der Plattform). Den Ablauf im Browser
// prüft E2E. Frei erfundene Inhalte.
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { readFileSync } from "node:fs";
const { installDom, stubs } = await import("./fake-dom.mjs");
register(stubs);
const D = installDom({ hash: "#/lk" });
const CP = await import("../../public/collectpanel.js");
const C = await import("../../public/collects.js");
const IO = await import("../../public/sessionio.js");
const { cleanSessionFile, SESSION_FILE } = await import("../../public/sessionfile.js");
const { claudePresentationPrompt, planningSystemPrompt, COLLECT_CHAT_RULE, GS_SUBJECT } = await import("../../public/shared.js");
const { claudeLessonPrompt } = await import("../../public/planning.js");
const { pollPromptSection } = await import("../../public/polls.js");
const src = (f) => readFileSync(new URL("../../" + f, import.meta.url), "utf8");
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const mount = (el) => { const app = document.getElementById("app"); while (app.firstChild) app.firstChild.remove(); app.append(el); };
const tick = async (n = 4) => { for (let i = 0; i < n; i++) await D.sleep(0); };
const until = async (fn, what, ms = 1000) => { const t0 = Date.now(); while (!fn()) { if (Date.now() - t0 > ms) throw new Error("Zeitüberschreitung: " + what); await D.sleep(2); } };
const btn = (root, text) => $$("button", root).find((b) => b.textContent.trim() === text) || null;
const change = (el, v) => { el.value = v; D.fire(el, "input"); D.fire(el, "change"); };

const FILE = "0123456789abcdef", OLD = "fedcba9876543210", LESSON = "aaaaaaaaaaaaaaaa";
const Q1 = "Was fällt dir zum Begriff Demokratie ein?", Q2 = "Was nimmst du aus der heutigen Stunde mit?";
const K3 = C.collectKey(FILE, 3), K5 = C.collectKey(FILE, 5), KOLD = C.collectKey(OLD, 2);

/* ---------- eine Zeile lesen ---------- */
test("Zeile des Formulars: Folie, Art, Fragestellung, Höchstzahl – Meldungen sagen, was fehlt, und nennen das Feld; kopierter Text wird bereinigt", () => {
  assert.deepEqual(CP.readCollectRow({ slide: "3", kind: "cloud", q: "  Was   fällt dir ein? ", max: "3" }, 1), { v: { n: 3, kind: "cloud", q: "Was fällt dir ein?", max: 3 } });
  assert.deepEqual(CP.readCollectRow({ slide: "7", kind: "texts", q: Q2, max: 1 }, 1), { v: { n: 7, kind: "texts", q: Q2, max: 1 } });
  // zusammengesetzte Umlaute (NFD) und weiche Trennstriche aus kopiertem Text
  assert.deepEqual(CP.readCollectRow({ slide: "2", kind: "cloud", q: "Was fällt dir zu Demo­kratie ein?", max: "2" }, 1).v, { n: 2, kind: "cloud", q: "Was fällt dir zu Demokratie ein?", max: 2 });
  const err = (row, field, re) => { const r = CP.readCollectRow({ slide: "2", kind: "cloud", q: "Frage?", max: "3", ...row }, 4); assert.equal(r.field, field, JSON.stringify(row)); assert.match(r.error, re); };
  err({ slide: "" }, "sel", /^Wortwolke 4: Bitte eine Folie wählen\.$/);
  err({ slide: "0" }, "sel", /Bitte eine Folie wählen/);
  err({ kind: "poll" }, "kind", /^Sammelfolie 4: Bitte wählen Sie, ob Unterricks auf dieser Folie eine Wortwolke oder ein Textbündel sammelt\.$/);
  err({ q: "   " }, "q", /^Wortwolke 4: Bitte die Fragestellung eingeben\.$/);
  err({ q: "x".repeat(C.COLLECT_LIMITS.question + 1) }, "q", /Die Fragestellung ist zu lang \(höchstens 240 Zeichen\)/);
  err({ q: "Ja | Nein?" }, "q", /keinen senkrechten Strich/);
  err({ q: "Ja ｜ Nein?", kind: "texts" }, "q", /^Textbündel 4: Die Fragestellung darf keinen senkrechten Strich enthalten\.$/);
  for (const max of ["", "0", "11", "2.5", "drei", null]) err({ max }, "max", /^Wortwolke 4: Bitte wählen Sie, wie viele Begriffe jede:r Schüler:in höchstens schicken darf \(1 bis 10\)\.$/);
  err({ kind: "texts", max: "12" }, "max", /wie viele Texte jede:r Schüler:in/);
  assert.equal(CP.readCollectRow({ slide: "2", kind: "cloud", q: "x".repeat(240), max: 10 }, 1).v.q.length, 240, "genau die Grenze geht");
});

test("Alle Zeilen: nach Folie sortiert, je Folie höchstens eine Sammlung (Meldung mit der Nummer je Art), die erste fehlerhafte Zeile wird genannt", () => {
  const rows = [{ slide: "7", kind: "texts", q: Q2, max: "1" }, { slide: "3", kind: "cloud", q: Q1, max: "3" }, { slide: "5", kind: "cloud", q: "Und hier?", max: "2" }];
  assert.deepEqual(CP.readCollectRows(rows), { list: [{ n: 3, kind: "cloud", q: Q1, max: 3 }, { n: 5, kind: "cloud", q: "Und hier?", max: 2 }, { n: 7, kind: "texts", q: Q2, max: 1 }] });
  assert.deepEqual(CP.readCollectRows([]), { list: [] }, "keine Zeile = bewusst keine Sammelfolie");
  const dup = CP.readCollectRows([...rows, { slide: "3", kind: "texts", q: "Noch einmal?", max: "1" }]);
  assert.deepEqual(dup, { error: "Textbündel 2: Auf Folie 3 steht schon eine Wortwolke – je Folie höchstens eine Wortwolke oder ein Textbündel.", index: 3, field: "sel" });
  const bad = CP.readCollectRows([rows[0], { slide: "4", kind: "cloud", q: "", max: "3" }]);
  assert.deepEqual([bad.index, bad.field, bad.error], [1, "q", "Wortwolke 1: Bitte die Fragestellung eingeben."]);
});

test("Kopf, Hinweis, Warnung, Meldung nach dem Hochladen: woher die Folien kommen, was die Lehrkraft wissen muss, dass eine Umfrage auf derselben Folie gilt", () => {
  const s = { n: 3, kind: "cloud", q: Q1, max: 3 }, t = { n: 7, kind: "texts", q: Q2, max: 1 };
  assert.equal(CP.collectsSummary({ collects: { pdf: [s, t], hand: null } }), "aus der PDF: Wortwolke auf Folie 3, Textbündel auf Folie 7");
  assert.equal(CP.collectsSummary({ collects: { pdf: [s], hand: [t] } }), "von Ihnen festgelegt: Textbündel auf Folie 7");
  assert.equal(CP.collectsSummary({ collects: { pdf: [s], hand: [] } }), "keine (von Ihnen festgelegt)");
  assert.equal(CP.collectsSummary({ collects: { pdf: null, hand: null } }), "keine");
  assert.equal(CP.collectsSummary({}), "keine", "ältere Präsentation ohne Feld");
  const hint = CP.COLLECTS_HINT.join(" ");
  for (const x of ["einzeln Begriffe", "höchstens 300 Zeichen", "anonym", "nur solange Sie genau diese Folie live zeigen", "je Gerät höchstens so viele, wie Sie hier festlegen (1 bis 10",
    "Claude fragt Sie beim Planen danach", "Häufiger genannte stehen in der Wortwolke größer, gleich häufige gleich groß", "nur ihre eigenen Einträge", "ab wann alle Einträge über der Folie am Beamer stehen",
    "sperren bei Bedarf die Eingabe", "blenden einzelne Einträge aus", "weder am Beamer noch bei den Schüler:innen", "Mit der nächsten Folie endet die Sammlung", "„Wieder öffnen“",
    "ganz unten in ihrer Sitzung unter „Wortwolke“ bzw. „Textbündel“", "gilt dort die Umfrage"]) assert.ok(hint.includes(x), x);
  assert.ok(!/\b(du|dein|ihr)\b/i.test(hint), "Lehrkraft gesiezt");
  assert.equal(CP.pollClashText(4, "texts"), "Auf Folie 4 steht auch eine Umfrage – dort gilt die Umfrage; das Textbündel sammelt Unterricks auf dieser Folie nicht.");
  assert.deepEqual(CP.pollClashes([s, t, { ...s, n: 9 }], [{ n: 7 }, { n: 9 }, { n: 1 }]), [7, 9]);
  assert.equal(CP.collectUploadNote([]), "");
  assert.equal(CP.collectUploadNote(undefined), "", "ältere presenter.js ohne collects");
  assert.equal(CP.collectUploadNote([s]), " Im Unterricht sammelt Unterricks auf Folie 3 eine Wortwolke (siehe „Wortwolken- und Textbündelfolien“).");
  assert.equal(CP.collectUploadNote([s, t, { ...t, n: 9 }]), " Im Unterricht sammelt Unterricks auf Folie 3 eine Wortwolke, auf Folie 7 ein Textbündel und auf Folie 9 ein Textbündel (siehe „Wortwolken- und Textbündelfolien“).");
  assert.match(CP.collectResetText("cloud"), /^Alle Begriffe dieser Wortwolke werden gelöscht – auch am Beamer und ganz unten bei den Schüler:innen\. .*so viele Begriffe schicken/);
  assert.match(CP.collectResetText("texts"), /^Alle Texte dieses Textbündels werden gelöscht.*so viele Texte schicken/);
  // die Folie wird gerade live gezeigt: der Server legt die Sammlung sofort neu an – der Text sagt es (Prüfbefund)
  assert.equal(CP.collectResetText("cloud", true), "Alle Begriffe dieser Wortwolke werden gelöscht – auch am Beamer und ganz unten bei den Schüler:innen. Die Folie wird gerade live gezeigt: " +
    "Die Sammlung beginnt sofort von vorn – jedes Gerät kann dann wieder so viele Begriffe schicken, wie Sie erlaubt haben.");
  assert.ok(CP.collectResetText("cloud").includes("Zeigen Sie die Folie wieder live, beginnt die Sammlung von vorn: Jedes Gerät"));
  assert.equal(CP.collectResetDone("texts", 5, true), "Gelöscht – das Textbündel auf Folie 5 beginnt sofort von vorn (die Folie wird gerade live gezeigt).");
  assert.equal(CP.collectResetDone("cloud", 3), "Gelöscht – die Wortwolke auf Folie 3 beginnt von vorn, sobald Sie die Folie wieder live zeigen.");
});

/* ---------- das Feld im Browser-Ersatz ---------- */
function panel(p, routes) {
  const calls = [], saved = [];
  const request = async (method, path, o = {}) => {
    calls.push({ method, path, body: o.body === undefined ? undefined : structuredClone(o.body) });
    for (const [re, fn] of routes) { const m = re.exec(method + " " + path); if (m) return fn(m, o.body || {}); }
    throw Object.assign(new Error("kein Weg: " + method + " " + path), { status: 404 });
  };
  const box = CP.collectsPanel({ p, lessonId: LESSON, request, onSaved: (f) => saved.push(f) });
  mount(box);
  const open = async () => { box.open = true; D.fire(box, "toggle"); await tick(); };
  return { box, calls, saved, open };
}
const emptyStatus = [/^GET \/api\/teacher\/lessons\/\w+\/collects$/, () => ({ ok: true, collects: [], current: null, fileId: FILE, now: 1 })];

test("Feld: Zeilen aus der PDF, neue Zeile, Wechsel der Art (Vorgabe 3 bzw. 1, solange unverändert), Warnung bei einer Umfrage, Prüfen mit Fokus aufs Feld, Speichern, „aus der PDF übernehmen“", async () => {
  const pdf = [{ n: 3, kind: "cloud", q: Q1, max: 3 }];
  const p = { id: FILE, pages: 6, collects: { pdf, hand: null }, polls: { pdf: [{ n: 4, q: "Soll das Wahlalter sinken?", options: ["Ja", "Nein"] }], hand: null } };
  const P = panel(p, [emptyStatus,
    [/^PUT \/api\/teacher\/files\/(\w+)\/collects$/, (m, b) => ({ ok: true, file: { id: m[1], collects: { pdf, hand: b.hand } } })]]);
  const { box, calls, saved } = P;
  assert.equal($("summary", box).textContent, "Wortwolken- und Textbündelfolien – aus der PDF: Wortwolke auf Folie 3");
  assert.equal(calls.length, 0, "zugeklappt: nichts geladen");
  await P.open();
  assert.deepEqual(calls.map((x) => x.method + " " + x.path), ["GET /api/teacher/lessons/" + LESSON + "/collects"], "der Stand wird beim Aufklappen geladen");
  let rows = $$("fieldset.collectrow", box);
  assert.equal(rows.length, 1);
  const f = (row) => { const [sel, kind, max] = $$("select", row); return { sel, kind, max, q: $("input", row), legend: $("legend", row).textContent, warn: $(".warnc", row) }; };
  let r1 = f(rows[0]);
  assert.deepEqual([r1.legend, r1.sel.value, r1.kind.value, r1.max.value, r1.q.value], ["Wortwolke 1", "3", "cloud", "3", Q1]);
  assert.deepEqual($$("option", r1.kind).map((o) => o.textContent), ["Wortwolke", "Textbündel"]);
  assert.deepEqual($$("option", r1.max).map((o) => o.textContent).slice(0, 3), ["1 Begriff", "2 Begriffe", "3 Begriffe"]);
  assert.equal($$("option", r1.max).length, 10, "1 bis 10");
  assert.ok(r1.warn.classList.contains("hidden") && !r1.sel.hasAttribute("aria-describedby"), "keine Umfrage auf Folie 3");
  for (const [id, text] of [["col-n-", "Folie"], ["col-k-", "Art"], ["col-m-", "Höchstens je Schüler:in"], ["col-q-", "Fragestellung"]]) {
    const lab = $$("label", rows[0]).find((l) => l.getAttribute("for").startsWith(id));
    assert.equal(lab.textContent, text); assert.ok(document.getElementById(lab.getAttribute("for")), "Beschriftung gehört zum Feld: " + text);
  }
  assert.ok(btn(box, "Wortwolken und Textbündel aus der PDF übernehmen").classList.contains("hidden"), "ohne eigene Festlegung nichts zu übernehmen");
  // neue Zeile: Fokus auf die Folie; Art wechseln → Vorgabe 1 Text, Bezeichnungen der Höchstzahl passen sich an
  D.userClick(btn(box, "Wortwolke oder Textbündel hinzufügen"));
  rows = $$("fieldset.collectrow", box);
  let r2 = f(rows[1]);
  assert.equal(document.activeElement, r2.sel);
  assert.deepEqual([r2.legend, r2.kind.value, r2.max.value], ["Wortwolke 2", "cloud", "3"]);
  assert.equal($(".save-state", box).textContent, "Nicht gespeichert");
  change(r2.kind, "texts");
  r2 = f(rows[1]);
  assert.deepEqual([r2.legend, r2.max.value], ["Textbündel 1", "1"]);
  assert.equal($$("option", r2.max).map((o) => o.textContent)[2], "3 Texte");
  assert.equal(rows[1].querySelector(".btn.danger").getAttribute("aria-label"), "Textbündel 1 entfernen");
  // Folie mit Umfrage: Warnung (am Auswahlfeld beschrieben), gespeichert werden darf es trotzdem
  change(r2.sel, "4");
  assert.ok(!r2.warn.classList.contains("hidden"));
  assert.equal(r2.warn.textContent, "Auf Folie 4 steht auch eine Umfrage – dort gilt die Umfrage; das Textbündel sammelt Unterricks auf dieser Folie nicht.");
  assert.equal(r2.sel.getAttribute("aria-describedby"), r2.warn.id);
  // ohne Fragestellung: Meldung, Fokus ins Feld, nichts gesendet
  D.userClick(btn(box, "Wortwolken und Textbündel speichern"));
  const err = $("#collect-edit-err", box);
  assert.equal(err.textContent, "Textbündel 1: Bitte die Fragestellung eingeben."); assert.ok(!err.classList.contains("hidden"));
  assert.equal(document.activeElement, r2.q);
  assert.equal(calls.filter((x) => x.method === "PUT").length, 0);
  change(r2.q, "  " + Q2 + " ");
  assert.ok(err.classList.contains("hidden"), "beim Tippen verschwindet die Meldung");
  D.userClick(btn(box, "Wortwolken und Textbündel speichern"));
  await until(() => saved.length === 1, "gespeichert");
  const put = calls.find((x) => x.method === "PUT");
  assert.equal(put.path, "/api/teacher/files/" + FILE + "/collects");
  assert.deepEqual(put.body, { hand: [{ n: 3, kind: "cloud", q: Q1, max: 3 }, { n: 4, kind: "texts", q: Q2, max: 1 }] });
  assert.deepEqual(p.collects.hand, put.body.hand, "die Präsentation kennt die neue Festlegung");
  assert.equal($("summary", box).textContent, "Wortwolken- und Textbündelfolien – von Ihnen festgelegt: Wortwolke auf Folie 3, Textbündel auf Folie 4");
  const state = $(".save-state", box).textContent;
  assert.ok(state.startsWith("Gespeichert – Unterricks folgt jetzt Ihren Wortwolken- und Textbündelfolien. Eine laufende Präsentation übernimmt sie beim nächsten Start."), state);
  assert.ok(state.includes("gilt eine Änderung an ihr erst nach „Ergebnis löschen“") && state.endsWith(" Auf Folie 4 gilt die Umfrage."), state);
  assert.ok(!btn(box, "Wortwolken und Textbündel aus der PDF übernehmen").classList.contains("hidden"), "jetzt lässt sich die PDF wieder übernehmen");
  assert.equal(calls.filter((x) => x.method === "GET").length, 2, "nach dem Speichern wird der Stand neu geladen");
  // selbst gewählte Höchstzahl bleibt beim Wechsel der Art
  change(r2.max, "5");
  change(r2.kind, "cloud");
  r2 = f(rows[1]);
  assert.deepEqual([r2.legend, r2.max.value, $$("option", r2.max)[4].textContent], ["Wortwolke 2", "5", "5 Begriffe"]);
  // zweimal dieselbe Folie
  change(r2.sel, "3");
  assert.ok(r2.warn.classList.contains("hidden"), "Folie 3 hat keine Umfrage");
  D.userClick(btn(box, "Wortwolken und Textbündel speichern"));
  assert.equal(err.textContent, "Wortwolke 2: Auf Folie 3 steht schon eine Wortwolke – je Folie höchstens eine Wortwolke oder ein Textbündel.");
  assert.equal(document.activeElement, r2.sel);
  // Zeile entfernen: der Fokus geht auf die vorige Zeile
  D.userClick(rows[1].querySelector(".btn.danger"));
  assert.equal($$("fieldset.collectrow", box).length, 1);
  assert.equal(document.activeElement, f($$("fieldset.collectrow", box)[0]).sel);
  // aus der PDF übernehmen: hand = null, die Zeilen zeigen wieder die PDF
  D.userClick(btn(box, "Wortwolken und Textbündel aus der PDF übernehmen"));
  await until(() => saved.length === 2, "PDF übernommen");
  assert.deepEqual(calls.filter((x) => x.method === "PUT").pop().body, { hand: null });
  assert.equal($("summary", box).textContent, "Wortwolken- und Textbündelfolien – aus der PDF: Wortwolke auf Folie 3");
  assert.ok($(".save-state", box).textContent.startsWith("Gespeichert – es gelten wieder die Wortwolken und Textbündel aus der PDF."));
  assert.equal($$("fieldset.collectrow", box).length, 1);
  assert.ok(btn(box, "Wortwolken und Textbündel aus der PDF übernehmen").classList.contains("hidden"));
  await until(() => document.activeElement === btn(box, "Wortwolken und Textbündel speichern"), "der Knopf ist weg – der Fokus geht auf „… speichern“");
  // Speichern scheitert: Meldung, nichts geändert
  const Pf = panel({ id: FILE, pages: 3, collects: { pdf: null, hand: [] }, polls: null }, [emptyStatus, [/^PUT /, () => { throw new Error("Der Server ist gerade nicht erreichbar."); }]]);
  await Pf.open();
  assert.equal($$("fieldset.collectrow", Pf.box).length, 0, "bewusst keine");
  D.userClick(btn(Pf.box, "Wortwolken und Textbündel speichern"));
  await until(() => $(".save-state", Pf.box).textContent.startsWith("Nicht gespeichert:"), "Fehler");
  assert.equal($(".save-state", Pf.box).textContent, "Nicht gespeichert: Der Server ist gerade nicht erreichbar.");
  assert.equal(Pf.saved.length, 0);
  assert.deepEqual(globalThis.__domErrors, []);
});

test("Feld: höchstens 20 Sammelfolien; Umfragefolien später gespeichert → _sync gleicht Kopf und Warnungen an, ohne das Formular neu zu bauen", async () => {
  const p = { id: FILE, pages: 30, collects: { pdf: null, hand: Array.from({ length: 20 }, (_, i) => ({ n: i + 1, kind: "cloud", q: "Frage " + (i + 1) + "?", max: 3 })) }, polls: { pdf: null, hand: [] } };
  const P = panel(p, [emptyStatus]);
  await P.open();
  D.userClick(btn(P.box, "Wortwolke oder Textbündel hinzufügen"));
  assert.equal($$("fieldset.collectrow", P.box).length, 20);
  assert.equal($("#collect-edit-err", P.box).textContent, "Höchstens 20 Wortwolken und Textbündel je Präsentation.");
  const row = $$("fieldset.collectrow", P.box)[1], q = $("input", row);
  change(q, "Ungespeicherte Änderung?");
  assert.ok($(".warnc", row).classList.contains("hidden"));
  p.polls = { pdf: null, hand: [{ n: 2, q: "Umfrage?", options: ["a", "b"] }] };
  P.box._sync();
  assert.ok(!$(".warnc", row).classList.contains("hidden"), "jetzt steht auf Folie 2 eine Umfrage");
  assert.equal($$("fieldset.collectrow", P.box)[1], row); assert.equal(q.value, "Ungespeicherte Änderung?", "das Formular bleibt");
});

/* ---------- Stand in dieser Sitzung ---------- */
test("Stand: je Sammlung Folie, Art, Fragestellung, Zahlen und Zustand; Wolke der sichtbaren Begriffe; Ausblenden/Einblenden je Eintrag (Fokus bleibt beim Knopf); „Ergebnis löschen“ nach Rückfrage", async () => {
  let hiddenQ = false, gone = false;
  const status = () => ({ ok: true, current: K5, fileId: FILE, now: 9, collects: [
    { k: K3, n: 3, kind: "cloud", q: Q1, max: 3, total: 5, devices: 3, open: false, locked: false, ended: true, openedAt: 1, endedAt: 2,
      items: [{ key: "demokratie", t: "Demokratie", c: 3, hidden: false }, { key: "wahlen", t: "Wahlen", c: 1, hidden: false }, { key: "quatsch", t: "Quatsch", c: 1, hidden: hiddenQ }] },
    ...(gone ? [] : [{ k: K5, n: 5, kind: "texts", q: Q2, max: 1, total: 1, devices: 1, open: false, locked: true, ended: false, openedAt: 3, endedAt: 0,
      items: [{ id: "a1b2c3d4", t: "Zeile eins\nZeile zwei", hidden: false }] }]),
    { k: KOLD, n: 2, kind: "texts", q: "Frühere Frage?", max: 2, total: 0, devices: 0, open: false, locked: false, ended: true, openedAt: 1, endedAt: 2, items: [] },
    { k: "kaputt", n: 1, kind: "cloud", q: "x", items: [] }] });
  let releaseHide = null;
  const P = panel({ id: FILE, pages: 6, collects: { pdf: null, hand: null }, polls: null }, [
    [/^GET \/api\/teacher\/lessons\/\w+\/collects$/, () => status()],
    [/^POST \/api\/teacher\/lessons\/\w+\/collects\/hide$/, async (m, b) => { if (releaseHide) await releaseHide; if (b.item === "quatsch") hiddenQ = b.on; return { ok: true }; }],
    [/^POST \/api\/teacher\/lessons\/\w+\/collects\/reset$/, (m, b) => { if (b.k === K5) gone = true; return { ok: true }; }]]);
  const { box, calls } = P;
  await P.open();
  await until(() => $$(".collectstatus", box).length === 3, "Stand geladen");
  assert.equal($("h3.cs-title", box).textContent, "Stand in dieser Sitzung");
  // CSS (Prüfbefund): durchgestrichen nur der Text – am li ginge die Dekoration an den Knopf „Einblenden“ weiter; Überschrift wie beim Umfrage-Feld; Knöpfe ≥ 44 px
  const css = src("public/styles.css");
  assert.match(css, /\.collectstatus \.cs-item\.hidden-item \.cs-t \{ text-decoration: line-through;/);
  assert.ok(!/\.collectstatus \.cs-item\.hidden-item \{[^}]*text-decoration/.test(css), "nicht am li (einem Flex-Container)");
  assert.match(css, /\.collecteditbox \.cs-title \{ font-size: 1rem; margin: \.6rem 0 0; \}/);
  assert.match(css, /\.collecteditbox \.btn\.small \{ min-height: 44px; \}/);
  assert.ok(!!$("li.cs-item .cs-t", box), "der Text steht in .cs-t, der Knopf daneben");
  const blocks = () => $$(".collectstatus", box), blockOf = (k) => blocks().find((b) => b.dataset.k === k);
  assert.deepEqual(blocks().map((b) => $(".cs-head", b).textContent), ["Wortwolke auf Folie 3: " + Q1, "Textbündel auf Folie 5: " + Q2, "Textbündel auf Folie 2 (frühere Präsentation): Frühere Frage?"],
    "ein beschädigter Eintrag fällt weg");
  assert.equal($("p.small.muted", blockOf(K3)).textContent, "5 Begriffe von 3 Geräten · höchstens 3 Begriffe je Schüler:in · beendet – die Schüler:innen sehen die Wortwolke ganz unten unter „Wortwolke“");
  assert.equal($("p.small.muted", blockOf(K5)).textContent, "1 Text von 1 Gerät · höchstens 1 Text je Schüler:in · läuft – Eingabe gesperrt");
  assert.equal($("p.small.muted", blockOf(KOLD)).textContent, "0 Texte · höchstens 2 Texte je Schüler:in · beendet – ohne sichtbaren Eintrag (die Schüler:innen sehen nichts davon)");
  assert.ok($$("p", blockOf(KOLD)).map((x) => x.textContent).includes("Noch keine Texte."));
  // Wortwolke: die Wolke (wie am Beamer) und je Begriff eine Zeile mit Zahl und Knopf
  const cloud = $("ul.cloud", blockOf(K3));
  assert.equal(cloud.getAttribute("aria-label"), "Wortwolke: " + Q1);
  assert.deepEqual($$("li.cloud-w", cloud).map((li) => li.querySelector(".cw-t").textContent).sort(), ["Demokratie", "Quatsch", "Wahlen"]);
  const items = (k) => $$("li.cs-item", blockOf(k));
  assert.deepEqual(items(K3).map((li) => li.querySelector(".cs-t").textContent), ["Demokratie (3-mal)", "Quatsch (1-mal)", "Wahlen (1-mal)"], "nach Häufigkeit, dann alphabetisch");
  assert.equal($("ul.cs-items", blockOf(K3)).getAttribute("aria-label"), "Begriffe – Wortwolke auf Folie 3");
  assert.equal(items(K5)[0].querySelector(".cs-t").textContent, "Zeile eins\nZeile zwei", "Zeilenumbrüche bleiben (CSS: pre-line)");
  assert.equal($("ul.cloud", blockOf(K5)), null, "Textbündel ohne Wolke");
  // ausblenden: POST, neu geladen, durchgestrichen, Knopf heißt jetzt „Einblenden“ und hat den Fokus
  const quatsch = () => items(K3).find((li) => li.textContent.startsWith("Quatsch"));
  const hideBtn = $("button", quatsch());
  assert.equal(hideBtn.textContent, "Ausblenden"); assert.equal(hideBtn.getAttribute("aria-label"), "Ausblenden: „Quatsch“");
  let release; releaseHide = new Promise((r) => { release = r; });
  D.userClick(hideBtn);
  await tick();
  assert.equal(hideBtn.disabled, true, "gesperrt, solange es läuft");
  release(); releaseHide = null;
  await until(() => quatsch() && quatsch().classList.contains("hidden-item"), "ausgeblendet");
  assert.deepEqual(calls.filter((x) => x.path.endsWith("/hide")).map((x) => x.body), [{ k: K3, item: "quatsch", on: true }]);
  const again = $("button", quatsch());
  assert.equal(again.textContent, "Einblenden"); assert.equal(again.getAttribute("aria-label"), "Einblenden: „Quatsch“");
  assert.equal(document.activeElement, again, "der Fokus bleibt beim selben Eintrag");
  assert.ok(quatsch().textContent.includes("(ausgeblendet)"), "für Screenreader gesagt");
  assert.deepEqual($$("li.cloud-w .cw-t", blockOf(K3)).map((x) => x.textContent).sort(), ["Demokratie", "Wahlen"], "die Wolke zeigt nur die sichtbaren");
  assert.ok($("p.small.muted", blockOf(K3)).textContent.includes("· 1 Begriff ausgeblendet ·"));
  assert.equal($$('[role="status"]', box).pop().textContent, "Ausgeblendet: „Quatsch“ – erscheint weder am Beamer noch bei den Schüler:innen.");
  // wieder einblenden
  D.userClick(again);
  await until(() => !quatsch().classList.contains("hidden-item"), "eingeblendet");
  assert.deepEqual(calls.filter((x) => x.path.endsWith("/hide")).pop().body, { k: K3, item: "quatsch", on: false });
  assert.equal(document.activeElement.textContent, "Ausblenden");
  // Textbündel: Kennung des Texts
  D.userClick($("button", items(K5)[0]));
  await until(() => calls.filter((x) => x.path.endsWith("/hide")).length === 3, "Text ausgeblendet");
  assert.deepEqual(calls.filter((x) => x.path.endsWith("/hide")).pop().body, { k: K5, item: "a1b2c3d4", on: true });
  // Ergebnis löschen: erst nach der Rückfrage; abgebrochen → nichts
  const resetBtn = () => btn(blockOf(K5), "Ergebnis löschen");
  assert.equal(resetBtn().getAttribute("aria-label"), "Ergebnis löschen – Textbündel auf Folie 5");
  D.userClick(resetBtn());
  await D.sleep(40);
  let dlg = $(".modal");
  assert.equal($("h2", dlg).textContent, "Ergebnis löschen"); assert.equal($(".body p", dlg).textContent, CP.collectResetText("texts", true), "K5 wird gerade live gezeigt");
  D.userClick(btn(dlg, "Abbrechen"));
  await tick();
  assert.equal(calls.filter((x) => x.path.endsWith("/reset")).length, 0);
  D.userClick(resetBtn());
  await D.sleep(40);
  dlg = $(".modal");
  D.userClick(btn(dlg, "Löschen"));
  await until(() => !blockOf(K5), "gelöscht");
  assert.deepEqual(calls.filter((x) => x.path.endsWith("/reset")).map((x) => [x.path, x.body]), [["/api/teacher/lessons/" + LESSON + "/collects/reset", { k: K5 }]]);
  assert.equal($$('[role="status"]', box).pop().textContent, "Gelöscht – das Textbündel auf Folie 5 beginnt sofort von vorn (die Folie wird gerade live gezeigt).");
  assert.equal(document.activeElement, btn(box, "Stand aktualisieren"), "der Block ist weg – der Fokus geht auf „Stand aktualisieren“");
  // eine Sammlung, die gerade nicht live gezeigt wird: „sobald Sie die Folie wieder live zeigen“
  D.userClick(btn(blockOf(K3), "Ergebnis löschen"));
  await D.sleep(40);
  dlg = $(".modal");
  assert.equal($(".body p", dlg).textContent, CP.collectResetText("cloud"));
  D.userClick(btn(dlg, "Löschen"));
  await until(() => $$('[role="status"]', box).pop().textContent.includes("Folie 3"), "Meldung");
  assert.equal($$('[role="status"]', box).pop().textContent, "Gelöscht – die Wortwolke auf Folie 3 beginnt von vorn, sobald Sie die Folie wieder live zeigen.");
  // Fehler beim Laden: Meldung statt des Stands
  const Pe = panel({ id: FILE, pages: 2, collects: null, polls: null }, [[/^GET /, () => { throw new Error("Zeitüberschreitung"); }]]);
  await Pe.open();
  await until(() => /konnte nicht geladen werden/.test($(".collectstatus-list", Pe.box).textContent), "Fehlermeldung");
  assert.equal($(".collectstatus-list", Pe.box).textContent, "Der Stand der Wortwolken und Textbündel konnte nicht geladen werden: Zeitüberschreitung");
  // leer
  const P0 = panel({ id: FILE, pages: 2, collects: null, polls: null }, [emptyStatus]);
  await P0.open();
  await until(() => /Noch keine Wortwolke/.test($(".collectstatus-list", P0.box).textContent), "leer");
});

/* ---------- Sitzungsdatei ---------- */
test("Sitzungsdatei: slideCollects = nur die Festlegung der Lehrkraft (wie slidePolls), geprüft beim Lesen; beim Laden an uploadPres bzw. rasterizeAndUpload weitergereicht", async () => {
  const hand = [{ n: 2, kind: "cloud", q: Q1, max: 4 }, { n: 5, kind: "texts", q: Q2, max: 1 }];
  const pres = (collects) => ({ id: FILE, area: "presentation", kind: "file", name: "Praesentation.pdf", mime: "application/pdf", status: "ready", pages: 6, collects });
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(new Uint8Array([37, 80, 68, 70]));
  globalThis.__tapi = async (method, path) => { if (/\/link$/.test(path)) return { url: "/api/dl/x" }; if (/\/import$/.test(path)) return { ok: true }; throw new Error("kein Weg: " + method + " " + path); };
  try {
    const detail = (f) => ({ lesson: { id: LESSON, subject: "powi", klass: "8B", title: "Demokratie", topic: "Demokratie", date: "2026-11-30", portal: "" }, files: [f], drafts: [], sheets: [], messages: [] });
    const { readZip } = await import("../../public/zip.js");
    const json = async (z) => JSON.parse(new TextDecoder().decode((await readZip(z.bytes)).find((e) => e.name === SESSION_FILE.json).data));
    // mit eigener Festlegung (Einträge und Ergebnisse gehören nie in die Datei – sie liegen nicht an der Präsentation)
    let z = await IO.buildSessionZip(detail(pres({ pdf: [{ n: 3, kind: "cloud", q: "aus der PDF?", max: 3 }], hand })), { fb: null });
    let data = await json(z);
    assert.deepEqual(data.files[0].slideCollects, hand);
    assert.ok(!JSON.stringify(data).includes("aus der PDF?"), "die aus der PDF liest Unterricks beim Laden wieder aus der Datei selbst");
    // bewusst keine: [] bleibt erhalten; ohne Festlegung bzw. ältere Präsentation: kein Feld
    assert.deepEqual((await json(await IO.buildSessionZip(detail(pres({ pdf: null, hand: [] })), { fb: null }))).files[0].slideCollects, []);
    assert.ok(!("slideCollects" in (await json(await IO.buildSessionZip(detail(pres({ pdf: hand, hand: null })), { fb: null }))).files[0]));
    assert.ok(!("slideCollects" in (await json(await IO.buildSessionZip(detail(pres(undefined)), { fb: null }))).files[0]));
    // lesen: fremde Daten geprüft (doppelte Folie, unbekannte Art, zu große Höchstzahl wird zur Vorgabe), nur an der Präsentation
    const raw = { kind: SESSION_FILE.kind, v: SESSION_FILE.v, files: [
      { area: "presentation", kind: "file", name: "P.pdf", path: "dateien/1 - P.pdf", slideCollects: [...hand, { n: 2, kind: "texts", q: "doppelt?", max: 1 }, { n: 7, kind: "umfrage", q: "?", max: 1 }, { n: 8, kind: "cloud", q: "zu viel?", max: 99 }] },
      { area: "student", kind: "file", name: "A.pdf", path: "dateien/2 - A.pdf", slideCollects: hand }] };
    const clean = cleanSessionFile(raw);
    assert.deepEqual(clean.files[0].slideCollects, [...hand, { n: 8, kind: "cloud", q: "zu viel?", max: 3 }]);
    assert.ok(!("slideCollects" in clean.files[1]), "nur an der Präsentation");
    assert.ok(!("slideCollects" in cleanSessionFile({ ...raw, files: [{ area: "presentation", kind: "file", name: "P.pdf", path: "p" }] }).files[0]), "ältere Datei: es gelten die aus der PDF");
    // laden: an die eigene Übernahme der Sitzungsseite (7. Argument) …
    z = await IO.buildSessionZip(detail(pres({ pdf: null, hand })), { fb: null });
    const { data: d2, byPath } = await IO.readSessionZip(z.bytes);
    const plan = IO.planSessionImport(d2, { date: "2026-12-07", nextDate: null, klass: "8C" });
    const got = [];
    await IO.applySessionImport(LESSON, plan, d2, byPath, { uploadPres: async (...a) => { got.push(a); } });
    assert.equal(got.length, 1);
    assert.deepEqual(got[0][6], hand, "uploadPres(file, sheetCodes, notes, phases, videos, polls, collects)");
    // … bzw. ohne Sitzungsseite an rasterizeAndUpload (presenter.js) – im Quelltext
    assert.ok(src("public/sessionio.js").includes("return rasterizeAndUpload(file, r.file.id, T.token, onProgress, { code, exclude, notes, phases, videos, polls, collects, wippes });"));
    assert.ok(src("public/sessionio.js").includes("collects: f.slideCollects, wippes: f.slideWippes, onProgress:"));
  } finally { globalThis.fetch = realFetch; delete globalThis.__tapi; }
});

/* ---------- Sitzungsseite (Quelltext) ---------- */
test("Sitzungsseite: Feld neben den Umfragefolien (nicht in Jg. 5/6), Plakette am Vorschaubild, Meldung nach dem Hochladen, Präsentations-Prompt mit dem Abschnitt", () => {
  const s = src("public/session.js");
  assert.ok(s.includes("collectSection: collectPromptSection({ analog: isAnalogClass(c.klass) })"));
  assert.ok(s.includes("const collectsBox = analog ? null : collectsPanel({ p, lessonId: id, ui: collectUi,"));
  assert.ok(s.includes("...nn(thumbs, cleanBox, shownBox, phasesBox, videosBox, pollsBox, collectsBox, wippesBox, presRel"), "direkt nach dem Umfrage-Feld (danach die Wippen, Nachtrag 70)");
  assert.ok(s.includes('h("span", { class: "badge collect", text: COLLECT_NAME[collectOn(n).kind] })'));
  assert.ok(s.includes("const collectOn = (n) => (analog || holders.has(n) ? null : collectSlideAt(withoutPollSlides(collectSlidesOf(p), pollSlidesOf(p)), n));"), "eine Umfrage auf derselben Folie gilt vor");
  assert.ok(s.includes("collectUploadNote(analog ? [] : withoutPollSlides(out.collects, out.polls))"));
  assert.ok(s.includes("async function uploadPres(file, moreSheetCodes = [], notes, phases, videos, polls, collects, wippes) {") && s.includes("notes, phases, videos, polls, collects, wippes });"));
  assert.ok(s.includes("p.videos, p.polls, p.collects, p.wippes]"), "eine Änderung von außen zeichnet die Präsentationskarte neu");
  for (const f of ["public/collectpanel.js", "public/session.js"]) assert.ok(!/\.innerHTML\s*=/.test(src(f)), f + ": nur textContent");
});

/* ---------- Prompts ---------- */
test("Präsentations-Prompt: Abschnitt „Wortwolken- und Textbündelfolien“ direkt nach den Umfragefolien, vor „Zeitlos gestalten“; nicht in Jg. 5/6", () => {
  const ctx = { subject: "powi", klass: "8A", lesson: { title: "Demokratie", topic: "Demokratie", durationMin: 90 }, materials: [], sheets: [], drafts: [] };
  const sec = C.collectPromptSection();
  assert.match(sec, /^## Wortwolken- und Textbündelfolien\n/);
  assert.ok(sec.includes("Unterricks-Wortwolke: Was fällt dir zum Begriff Demokratie ein? | 3") && sec.includes("Unterricks-Textbündel: Was nimmst du aus der heutigen Stunde mit? | 1"));
  assert.ok(sec.includes("frage mich danach, bevor du die Folie baust") && sec.includes("Erfinde keine eigene"));
  const p = claudePresentationPrompt({ ...ctx, pollSection: pollPromptSection(), collectSection: sec }, "**1) Einstieg**\n- Wortwolke: ~~" + Q1 + "~~ (höchstens 3 Begriffe je Schüler:in)", []);
  assert.ok(p.includes(sec));
  assert.ok(p.indexOf("## Umfragefolien") < p.indexOf("## Wortwolken- und Textbündelfolien") && p.indexOf("## Wortwolken- und Textbündelfolien") < p.indexOf("## Zeitlos gestalten"));
  assert.ok(p.includes(sec + "\n\n## Zeitlos gestalten"), "mit einer Leerzeile wie die übrigen Abschnitte");
  assert.ok(!claudePresentationPrompt(ctx, "**1) Einstieg**", []).includes("Wortwolken- und Textbündelfolien"), "ohne Abschnitt (ältere Aufrufe) unverändert");
  assert.equal(C.collectPromptSection({ analog: true }), "", "Jg. 5/6 arbeitet ohne iPads");
  const a = claudePresentationPrompt({ ...ctx, klass: "6B", collectSection: C.collectPromptSection({ analog: true }) }, "**1) Einstieg**", []);
  assert.ok(!a.includes("Wortwolke"));
});

test("Planung: „Stunde mit Claude planen“ fragt nach der Höchstzahl je Schüler:in (Feste Vorgaben, nicht in Jg. 5/6); der Chat der Plattform ebenso (nicht in Jg. 5/6, nicht in der Grundschule)", () => {
  const base = { lessonId: "0123456789abcdef", subject: "powi", klass: "8A", unit: null, row: null, unitText: "", previousStop: null, messages: [], sheets: [], materials: [],
    lesson: { title: "Demokratie", topic: "Demokratie", durationMin: 90, date: "2026-11-30", ideas: "", homework: "" } };
  const rule = C.collectPlanningRule();
  assert.ok(rule.startsWith("- Unterricks kann in der Live-Präsentation eine Wortwolke") && rule.includes("frage mich, wie viele Begriffe bzw. Texte jede:r Schüler:in höchstens abschicken darf (1 bis 10)"));
  const p = claudeLessonPrompt(base);
  assert.equal(p.split(rule).length - 1, 1, "genau einmal");
  assert.ok(p.indexOf("## Feste Vorgaben") < p.indexOf(rule) && p.indexOf(rule) < p.indexOf("## Gestaltungsregeln für Materialien"), "unter „Feste Vorgaben“");
  assert.ok(p.indexOf(rule) < p.indexOf("- Erfinde keine Quellen"));
  const a = claudeLessonPrompt({ ...base, klass: "6B" });
  assert.ok(!a.includes("Wortwolke") && !a.includes("Textbündel"), "Jg. 5/6: keine iPads");
  // Chat der Plattform (kostenlose KI): dieselbe Vorgabe in der dritten Person, Zahlen wie COLLECT_LIMITS
  assert.ok(COLLECT_CHAT_RULE.includes("höchstens " + C.COLLECT_LIMITS.text + " Zeichen") && COLLECT_CHAT_RULE.includes("(" + C.COLLECT_LIMITS.maxMin + " bis " + C.COLLECT_LIMITS.maxMax + ")"));
  assert.ok(COLLECT_CHAT_RULE.includes("frage sie, wie viele Begriffe bzw. Texte jede:r Schüler:in höchstens abschicken darf"));
  const chat = planningSystemPrompt({ ...base, portal: "" });
  assert.equal(chat.split(COLLECT_CHAT_RULE).length - 1, 1);
  assert.ok(chat.indexOf(COLLECT_CHAT_RULE) < chat.indexOf("- Erfinde keine Quellen"));
  assert.ok(!planningSystemPrompt({ ...base, klass: "6B" }).includes("Wortwolke"), "Jg. 5/6");
  assert.ok(!planningSystemPrompt({ ...base, subject: GS_SUBJECT, klass: "gs0123abcd" }).includes("Wortwolke"), "Grundschule: keine Live-Präsentation");
});
