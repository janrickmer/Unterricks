// Nachtrag 61 (30.11.2026): „Unterricht starten“ – die Stunde der Grundschule Schritt für Schritt (public/stepper.js) in der DOM-Nachbildung: Öffnen als
// Dialog, Zähler, Live-Region, „zurück“/„weiter“ mit aria-disabled, Tasten, Vorlesen mit Bildkarte, Austeilen mit Miniatur, Minimieren und Fortsetzen über die
// kompakte Ansicht (public/inclass.js, Sitzungsseite der Grundschule), „Unterricht hier beenden“ (Zwischenstopp vor der Zeile, PUT …/portal), Endbildschirm,
// Planänderung bei offenem Ablauf. Die Nachbildung hat kein localStorage (die Stelle liegt dann im Arbeitsspeicher), kein wakeLock und keine history-API.
// Frei erfundene Inhalte.
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
const { installDom, stubs } = await import("./fake-dom.mjs");
register(stubs);
const LID = "d7".repeat(8), FV = "e7".repeat(8), FC = "e8".repeat(8), FA = "e9".repeat(8);
const D = installDom({ hash: "#/lk/s/" + LID });
const { ApiError } = await import("../../public/ui.js");
const S = await import("../../public/shared.js");
const SL = await import("../../public/stepperlib.js");
const ST = await import("../../public/stepper.js");
const PT = await import("../../public/pdfthumb.js");
const GSS = await import("../../public/gssession.js");
const { resetPrintQueue } = await import("../../public/designrender.js");

const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
async function until(cond, what) { for (let i = 0; i < 1500; i++) { if (cond()) return; await D.sleep(2); } assert.fail("nicht eingetreten: " + what); }
const noErrors = () => assert.equal((globalThis.__domErrors || []).length, 0, (globalThis.__domErrors || []).map((e) => e && e.stack).join("\n"));
// kein PDF.js in Node: eine Seite lässt sich nicht rendern → „Keine Vorschau.“ (der Knopf „„…“ öffnen“ steht ohnehin daneben)
PT.thumbIo.loadPdfjs = async () => { throw new Error("kein PDF.js im Test"); };
PT.thumbIo.fetch = async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) });

const pdf = (id, name, area, extra = {}) => ({ id, area, kind: "file", name, mime: "application/pdf", size: 2048, pages: 1, status: "ready", source: "claude", createdAt: 3, ...extra });
const FILES = [
  pdf(FV, "Vorlesetext Josef.pdf", "teacher", { design: { outdated: false, error: null, htmlAt: 5, pdfAt: 6, text: "Jakob hatte zwölf Söhne.\n\nJosef war sein Liebling." } }),
  pdf(FC, "Bildkarten Josef.pdf", "teacher", { pages: 3, cards: { texts: [], share: false, rev: 0, pages: 3, current: true, version: 4 }, design: { outdated: false, error: null, htmlAt: 3, pdfAt: 4, text: "" } }),
  pdf(FA, "Arbeitsblatt Josef.pdf", "student"),
];
const fileOf = (id) => FILES.find((f) => f.id === id) || null;
const PLAN = [
  "**1) Ankommen im Sitzkreis (5 Min.)**",                                    // 0
  "- Begrüßungslied",                                                         // 1
  "",                                                                         // 2
  "**2) Erzählung (15 Min., Sitzkreis)**",                                    // 3
  "- __Lehrkraft liest [[pdf:" + FV + "|Vorlesetext]] vor.__",                // 4
  "- Bildkarten [[pdf:" + FC + "]] in die Mitte legen",                      // 5
  "**3) Arbeitsblatt (15 Min., Einzelarbeit)**",                              // 6
  "- [[pdf:" + FA + "]]",                                                     // 7
  "**4) Abschluss (5 Min.)**",                                                // 8
  "- Lied",                                                                   // 9
].join("\n");
const CLAUDE = [
  { k: "do", n: 1, p: 1, t: "Kerze anzünden und das Begrüßungslied anstimmen." },
  { k: "read", n: 2, p: 1, t: "Jakob hatte zwölf Söhne.", card: { f: FC, i: 1 }, file: FV },
  { k: "read", n: 2, p: 1, t: "Josef war sein Liebling.\n\nEr bekam einen bunten Mantel.", card: { f: FC, i: 2 }, file: FV },
  { k: "read", n: 2, p: 1, t: "Die Brüder wurden neidisch.", card: { f: FC, i: 3 }, file: FV },
  { k: "handout", n: 3, p: 1, t: "Arbeitsblatt austeilen: Male Josefs Mantel bunt an.", file: FA },
  { k: "do", n: 4, p: 1, t: "Abschlusslied singen." },
];
const CARDS_GET = { img: { base: "/api/card/" + FC + "/", q: "?e=1&s=x" }, w: 400, h: 300, pages: 3, texts: ["Jakob", "Josef", "Brüder"], share: false, rev: 0, current: true, status: "ready",
  version: 4, name: "Bildkarten Josef.pdf", pdfPages: 3 };

/* ---------- Ablauf allein (Attrappe der Ansicht) ---------- */
function fakeApi(text = PLAN, gsSteps = null) {
  const calls = [];
  const api = { id: "0123456789abcdef", text, planText: () => api.text, gsSteps: () => gsSteps, fileOf, planRuns: null,
    insertStop: (l, note) => calls.push(note ? ["stop", l, note] : ["stop", l]), dropStop: () => calls.push(["drop"]), stopDialog: () => calls.push(["dialog"]) };
  return { api, calls };
}
const fakeThumbs = () => {
  const asked = [];
  return { asked, card: async (f, i) => { asked.push(["card", typeof f === "object" ? f.id : f, i]); return { url: "blob:karte" + i, w: 400, h: 300, pages: 3 }; },
    cardCount: async () => 3, page: async (f, n) => { asked.push(["page", f.id, n]); return { url: "blob:seite", w: 210, h: 297 }; }, prefetch: (l) => asked.push(["prefetch", l.length]), destroy() {} };
};
const reset = () => { for (const x of document.querySelectorAll(".stepper, .modal-back")) x.remove(); document.documentElement.classList.remove("st-open"); globalThis.__domErrors = []; };

test("Ablauf: Dialog über der Seite, Fokus in der Mitte, Zähler, aria-disabled an den Enden, Live-Region, Fortschritt", async () => {
  reset();
  const { api, calls } = fakeApi(PLAN, { steps: CLAUDE, plan: S.planFingerprint(PLAN), at: 10 });
  const r = SL.gsStepsFor(PLAN, api.gsSteps(), { fileOf });
  assert.equal(r.mode, "claude");
  const v = ST.stepperView({ api, steps: r.steps, start: 0, thumbs: fakeThumbs(), onMinimize: (i) => calls.push(["min", i]), onEnd: (i) => calls.push(["end", i]) });
  const el = $("#stepper");
  assert.equal(el, v.el);
  assert.equal(el.parentNode, document.body, "eigene Ebene am Ende von body");
  assert.deepEqual([el.getAttribute("role"), el.getAttribute("aria-modal"), el.getAttribute("aria-label")], ["dialog", "true", "Unterricht – Schritt für Schritt"]);
  assert.ok(document.documentElement.classList.contains("st-open"));
  assert.ok($("#app").hasAttribute("inert"), "die Seite darunter ist inert");
  assert.equal(document.activeElement, $("#st-body"));
  assert.deepEqual([$("#st-body").getAttribute("role"), $("#st-body").getAttribute("tabindex"), $("#st-body").getAttribute("aria-labelledby")], ["group", "-1", "st-count"]);
  assert.deepEqual([$("#st-count").textContent, $("#st-phase").textContent, $("#st-body").textContent], ["Schritt 1 von 6", "1) Ankommen im Sitzkreis (5 Min.)", "Kerze anzünden und das Begrüßungslied anstimmen."]);
  assert.equal($("#st-live").getAttribute("role"), "status");
  assert.equal($("#st-live").textContent, "", "beim Öffnen liest der Screenreader den Zähler über den Fokus – keine doppelte Ansage");
  assert.deepEqual([$("#st-prev").getAttribute("aria-disabled"), $("#st-next").getAttribute("aria-disabled"), $("#st-prev").disabled], ["true", "false", false]);
  assert.deepEqual([$("#st-min").textContent, $("#st-end").textContent, $("#st-prev").textContent, $("#st-next").textContent],
    ["Präsentation minimieren und an dieser Stelle später wieder aufrufen", "Unterricht hier beenden", "zurück", "weiter"]);
  // Reihenfolge: oben minimieren, unten „Unterricht hier beenden“, darunter „zurück“ links, „weiter“ rechts
  const order = $$("#stepper button").map((b) => b.id);
  assert.deepEqual(order, ["st-min", "st-end", "st-prev", "st-next"]);
  // zurück am Anfang: nichts passiert, der Fokus bleibt
  D.userClick($("#st-prev"));
  assert.deepEqual([$("#st-count").textContent, document.activeElement.id], ["Schritt 1 von 6", "st-prev"]);
  D.userClick($("#st-next"));
  assert.deepEqual([$("#st-count").textContent, document.activeElement.id, $("#st-prev").getAttribute("aria-disabled")], ["Schritt 2 von 6", "st-next", "false"]);
  assert.equal($("#st-live").textContent, "Schritt 2 von 6 · 2) Erzählung · Lehrkraft liest vor: Jakob hatte zwölf Söhne.");
  assert.equal($(".st-bar i").style.width, "33%");
  assert.equal($(".st-bar").getAttribute("aria-hidden"), "true");
  v.close();
  assert.ok(!$("#stepper") && !document.documentElement.classList.contains("st-open") && !$("#app").hasAttribute("inert"));
  noErrors();
});

test("Ablauf: Vorlesen mit Bildkarte (Alt-Text, „jetzt hinlegen“), Absätze; Austeilen mit Miniatur und Link; Tasten; Ende", async () => {
  reset();
  const { api, calls } = fakeApi(PLAN, { steps: CLAUDE, plan: S.planFingerprint(PLAN), at: 10 });
  const th = fakeThumbs();
  const v = ST.stepperView({ api, steps: SL.gsStepsFor(PLAN, api.gsSteps(), { fileOf }).steps, start: 2, thumbs: th, onMinimize: (i) => calls.push(["min", i]), onEnd: (i) => calls.push(["end", i]) });
  await until(() => !!$("#stepper .st-card img"), "Bildkarte");
  const body = $("#st-body");
  assert.equal($(".st-lead", body).textContent, "Lehrkraft liest vor:");
  assert.equal($(".st-card img", body).getAttribute("alt"), "Bildkarte 2 von 3: Bildkarten Josef");
  assert.equal($(".st-card img", body).getAttribute("src"), "blob:karte2");
  assert.equal($(".st-card figcaption", body).textContent, "Bildkarte 2 von 3 jetzt hinlegen");
  assert.deepEqual($$(".st-read p", body).map((p) => p.textContent), ["Josef war sein Liebling.", "Er bekam einen bunten Mantel."]);
  assert.ok($(".st-c", body).classList.contains("has-media"));
  // vorgeladen: aktueller und die zwei nächsten Schritte
  assert.ok(th.asked.some((a) => a[0] === "prefetch" && a[1] > 0));
  // Tasten ohne Modifier: → bzw. Bild↓ weiter, ← bzw. Bild↑ zurück, Pos1/Ende
  D.press("ArrowRight");
  assert.equal($("#st-count").textContent, "Schritt 4 von 6");
  D.press("PageDown");
  assert.equal($("#st-count").textContent, "Schritt 5 von 6");
  await until(() => !!$("#stepper .st-page img"), "Miniatur des Arbeitsblatts");
  assert.deepEqual([$(".st-lead", body).textContent, $(".st-text", body).textContent], ["Austeilen:", "Arbeitsblatt austeilen: Male Josefs Mantel bunt an."]);
  assert.equal($(".st-page img", body).getAttribute("alt"), "Arbeitsblatt „Arbeitsblatt Josef“, Seite 1");
  assert.deepEqual([$("a.st-open", body).getAttribute("href"), $("a.st-open", body).getAttribute("target"), $("a.st-open", body).firstChild.textContent], ["#/lk/datei/" + FA, "_blank", "„Arbeitsblatt Josef“ öffnen"]);
  D.press("ArrowRight", { shiftKey: true });
  assert.equal($("#st-count").textContent, "Schritt 5 von 6", "mit Umschalttaste nicht");
  D.press("ArrowLeft");
  assert.equal($("#st-count").textContent, "Schritt 4 von 6");
  D.press("End");
  assert.equal($("#st-count").textContent, "Schritt 6 von 6");
  D.press("Home");
  assert.equal($("#st-count").textContent, "Schritt 1 von 6");
  D.press("End"); D.press("ArrowRight");
  assert.deepEqual([$("#st-count").textContent, $("#st-body").textContent, $("#st-next").getAttribute("aria-disabled"), $("#st-phase").classList.contains("hidden")],
    ["Ende – alle 6 Schritte geschafft", "Geschafft – das war der letzte Schritt.", "true", true]);
  D.press("ArrowRight");
  assert.equal($("#st-count").textContent, "Ende – alle 6 Schritte geschafft");
  // Escape minimiert (die Stelle bleibt)
  D.press("Escape");
  assert.ok(!$("#stepper"));
  assert.deepEqual(calls, [["min", 6]]);
  const pos = SL.readStepPos(api.id);
  assert.deepEqual([pos.i, pos.open, pos.id], [6, false, null]);
  noErrors();
});

test("Ablauf: automatisch – Vorlesetext am Stück mit der Leiste der Bildkarten, ohne Vorschau ein Link; Überschrift ohne Inhalt groß", async () => {
  reset();
  const text = "**1) TOP 10**\n\n**2) Erzählung**\n- __Lehrkraft liest [[pdf:" + FV + "]] vor.__\n- Bildkarten [[pdf:" + FC + "]] hinlegen\n**3) Arbeit**\n- [[pdf:" + FA + "]]";
  const { api } = fakeApi(text);
  const th = fakeThumbs();
  th.page = async () => { throw new Error("kaputt"); };
  const steps = SL.gsStepsFor(text, null, { fileOf }).steps;
  const v = ST.stepperView({ api, steps, start: 0, thumbs: th });
  assert.deepEqual([$("#st-count").textContent, $("#st-phase").classList.contains("hidden"), $(".st-text.st-head").textContent], ["Schritt 1 von 4", true, "1) TOP 10"]);
  D.press("ArrowRight");
  await until(() => $$("#stepper .st-strip img").length === 3, "Leiste der Bildkarten");
  assert.deepEqual($$("#stepper .st-strip img").map((x) => x.getAttribute("alt")), ["Bildkarte 1 von 3: Bildkarten Josef", "Bildkarte 2 von 3: Bildkarten Josef", "Bildkarte 3 von 3: Bildkarten Josef"]);
  assert.deepEqual($$("#stepper .st-strip .st-num").map((x) => [x.textContent, x.getAttribute("aria-hidden")]), [["1", "true"], ["2", "true"], ["3", "true"]]);
  assert.equal($("#stepper .st-striph").textContent, "„Bildkarten Josef“");
  assert.equal(ST.STEP_TEXTS.cardsOf("Josef und seine Brüder"), "Bildkarten „Josef und seine Brüder“");
  assert.deepEqual($$("#stepper .st-read p").map((p) => p.textContent), ["Jakob hatte zwölf Söhne.", "Josef war sein Liebling."]);
  D.press("ArrowRight"); D.press("ArrowRight");
  await until(() => !!$("#stepper .st-nopv"), "ohne Vorschau");
  // Gegenprüfung: ohne Vorschau nur ein Hinweis – der Knopf „„…“ öffnen“ (≥ 44 px) steht genau einmal da, nicht noch ein kleiner Link im Text
  assert.equal($("#stepper .st-nopv").textContent, "Keine Vorschau.");
  assert.deepEqual($$("#stepper a").map((a) => [a.getAttribute("href"), a.className, a.firstChild.textContent]), [["#/lk/datei/" + FA, "btn st-open", "„Arbeitsblatt Josef“ öffnen"]]);
  assert.equal($("#stepper .st-text").textContent, "„Arbeitsblatt Josef“ austeilen");
  v.close();
  // „--> Nächste Stunde“ als eigener Schritt mit Erklärung
  const t2 = "**1) A**\n- Lied\n--> Nächste Stunde\n**2) B**\n- Spiel";
  const v2 = ST.stepperView({ api: fakeApi(t2).api, steps: SL.gsStepsFor(t2, null, { fileOf }).steps, start: 1, thumbs: th });
  assert.deepEqual([$("#st-phase").textContent, $("#stepper .st-text.st-nextline").textContent], ["Für die nächste Stunde", "--> Nächste Stunde – ab hier ist für die nächste Stunde geplant."]);
  v2.close();
  noErrors();
});

test("Ablauf: update() behält die Stelle; „Unterricht hier beenden“ mitten in der Geschichte: Zwischenstopp vor die Phase mit dem Vermerk „weiter bei Bildkarte 3“ (Nachtrag 61)", async () => {
  reset();
  const g = { steps: CLAUDE, plan: S.planFingerprint(PLAN), at: 10 };
  const { api, calls } = fakeApi(PLAN, g);
  const v = ST.stepperView({ api, steps: SL.gsStepsFor(PLAN, g, { fileOf }).steps, start: 3, thumbs: fakeThumbs(), onEnd: (i) => calls.push(["end", i]) });
  // ein Zwischenstopp von einem anderen Gerät: dieselbe Stelle
  api.text = S.insertStop(PLAN, 8).text;
  v.update(SL.gsStepsFor(api.text, g, { fileOf }).steps);
  assert.equal($("#st-count").textContent, "Schritt 4 von 6");
  D.userClick($("#st-end"));
  await until(() => !!$(".modal-back"), "Rückfrage");
  const dlg = $(".modal");
  assert.equal($("h2", dlg).textContent, "Unterricht hier beenden?");
  // die Vorlesezeile ist die erste Inhaltszeile der Phase: vor ihre Überschrift; Bildkarte 3 ist nicht der erste Vorlese-Schritt der Zeile → Vermerk
  assert.equal($(".body p", dlg).textContent, "Der Zwischenstopp kommt im Verlaufsplan vor „2) Erzählung (15 Min., Sitzkreis)“ – mit dem Vermerk „weiter bei Bildkarte 3“: " +
    "In der nächsten Stunde geht es mit Bildkarte 3 weiter. Dieser Schritt und alles danach gelten als nicht geschafft. Eltern sehen nur das Material bis dorthin.");
  assert.deepEqual($$("footer button", dlg).map((b) => [b.textContent, b.className]), [["Weiter unterrichten", "btn "], ["Unterricht hier beenden", "btn danger"]]);
  // „Weiter unterrichten“: nichts geschieht, der Ablauf bleibt offen
  D.userClick($$("footer button", dlg)[0]);
  await D.sleep(5);
  assert.ok($("#stepper") && !$(".modal-back") && calls.length === 0);
  D.userClick($("#st-end"));
  await until(() => !!$(".modal-back"), "Rückfrage 2");
  D.userClick($$(".modal footer button")[1]);
  await until(() => calls.length === 2, "eingetragen");
  assert.deepEqual(calls.splice(0), [["end", 3], ["stop", 3, "weiter bei Bildkarte 3"]], "Ablauf geschlossen, dann der Zwischenstopp mit Vermerk vor Zeile 3 (der bisherige wird verschoben)");
  assert.ok(!$("#stepper"));
  assert.deepEqual([SL.readStepPos(api.id).i, SL.readStepPos(api.id).open], [3, false]);
  // der erste Vorlese-Schritt der Zeile (Bildkarte 1): ohne Vermerk – die Geschichte beginnt ohnehin von vorn; die ganze Zeile gilt als nicht geschafft
  ST.stepperView({ api, steps: SL.gsStepsFor(api.text, g, { fileOf }).steps, start: 1, thumbs: fakeThumbs(), onEnd: (i) => calls.push(["end", i]) });
  D.userClick($("#st-end"));
  await until(() => !!$(".modal-back"), "Rückfrage 3");
  assert.equal($(".modal .body p").textContent, "Der Zwischenstopp kommt im Verlaufsplan vor „2) Erzählung (15 Min., Sitzkreis)“. Dieser Schritt und alles danach gelten als nicht geschafft – " +
    "in der nächsten Stunde geht es hier weiter. Eltern sehen nur das Material bis dorthin. Die Zeile mit diesem Schritt umfasst die Schritte 2 bis 4 – sie gilt ganz als nicht geschafft.");
  D.userClick($$(".modal footer button")[1]);
  await until(() => calls.length === 2, "eingetragen 2");
  assert.deepEqual(calls.splice(0), [["end", 1], ["stop", 3]]);
  // automatische Schritte (der Vorlesetext am Stück): nie ein Vermerk
  const auto = SL.gsStepsFor(PLAN, null, { fileOf }).steps;
  assert.deepEqual(auto.map((x, k) => SL.stepStopNote(auto, k)), auto.map(() => ""));
  noErrors();
});

test("Ablauf: erster Schritt; Plan inzwischen geändert → Zeile wählen; Endbildschirm entfernt einen Zwischenstopp, ohne Zwischenstopp nur schließen", async () => {
  reset();
  const { api, calls } = fakeApi(PLAN);
  let v = ST.stepperView({ api, steps: SL.gsStepsFor(PLAN, null, { fileOf }).steps, start: 0, thumbs: fakeThumbs(), onEnd: (i) => calls.push(["end", i]) });
  D.userClick($("#st-end"));
  await until(() => !!$(".modal-back"), "Rückfrage");
  // erster Stichpunkt der Phase: der Zwischenstopp kommt vor ihre Überschrift (Gegenprüfung)
  assert.equal($(".modal .body p").textContent, "Der Zwischenstopp kommt im Verlaufsplan vor „1) Ankommen im Sitzkreis (5 Min.)“. Dieser Schritt und alles danach gelten als " +
    "nicht geschafft – in der nächsten Stunde geht es hier weiter. Eltern sehen nur das Material bis dorthin. Es wurde noch nichts geschafft – der ganze Verlaufsplan bleibt offen.");
  D.press("Escape");
  await D.sleep(5);
  assert.ok($("#stepper") && calls.length === 0, "Esc schließt nur die Rückfrage");
  // inzwischen anders: die Zeile gibt es so nicht mehr → Auswahl der Zeile auf der kompakten Ansicht
  api.text = PLAN.replace("- Begrüßungslied", "- Guten-Morgen-Lied");
  D.userClick($("#st-end"));
  await until(() => calls.length === 2, "Plan geändert");
  assert.deepEqual(calls.splice(0), [["end", 0], ["dialog"]]);
  assert.ok(!$("#stepper"));
  assert.ok([...document.querySelectorAll("#toasts .toast")].some((t) => t.textContent === "Der Verlaufsplan wurde inzwischen geändert – bitte wählen Sie die Zeile."));
  // Endbildschirm mit Zwischenstopp: alles geschafft – er wird entfernt
  api.text = S.insertStop(PLAN, 6).text;
  let steps = SL.gsStepsFor(api.text, null, { fileOf }).steps;
  v = ST.stepperView({ api, steps, start: steps.length, thumbs: fakeThumbs(), onEnd: (i) => calls.push(["end", i]) });
  D.userClick($("#st-end"));
  await until(() => !!$(".modal-back"), "Rückfrage am Ende");
  assert.equal($(".modal .body p").textContent, "Alles geschafft – der Zwischenstopp wird entfernt.");
  D.userClick($$(".modal footer button")[1]);
  await until(() => calls.length === 2, "entfernt");
  assert.deepEqual(calls.splice(0), [["end", steps.length], ["drop"]]);
  // ohne Zwischenstopp: nur schließen
  api.text = PLAN;
  steps = SL.gsStepsFor(PLAN, null, { fileOf }).steps;
  v = ST.stepperView({ api, steps, start: steps.length, thumbs: fakeThumbs(), onEnd: (i) => calls.push(["end", i]) });
  D.userClick($("#st-end"));
  await until(() => calls.length === 1, "geschlossen");
  assert.ok(!$(".modal-back") && !$("#stepper"));
  assert.deepEqual(calls, [["end", steps.length]]);
  noErrors();
});

/* ---------- Befunde der Gegenprüfung ---------- */
// Attrappe der history-API (die DOM-Nachbildung hat keine): Einträge mit state; back() löst popstate wie im Browser erst etwas später aus
function fakeHistory(state0 = null) {
  return { entries: [{ state: state0 }], idx: 0, pushes: 0,
    get state() { return this.entries[this.idx].state; }, get length() { return this.entries.length; },
    pushState(state) { this.entries.splice(this.idx + 1); this.entries.push({ state }); this.idx++; this.pushes++; },
    back() { if (this.idx === 0) return; setTimeout(() => { this.idx--; window.dispatchEvent(new D.Event("popstate")); }, 3); } };
}
const withHistory = async (h, fn) => { globalThis.history = h; try { await fn(); } finally { delete globalThis.history; } };

test("Zurück-Taste: minimiert – auch nach einem Minimieren per Knopf, Escape oder „Unterricht hier beenden“ und beim schnellen Wiederöffnen; ein eigener Eintrag", async () => {
  reset();
  const H = fakeHistory();
  await withHistory(H, async () => {
    const { api, calls } = fakeApi(PLAN);
    const steps = SL.gsStepsFor(PLAN, null, { fileOf }).steps;
    const open = () => ST.stepperView({ api, steps, start: 0, thumbs: fakeThumbs(), onMinimize: (i) => calls.push(["min", i]), onEnd: (i) => calls.push(["end", i]) });
    const back = async () => { H.back(); await D.sleep(15); };
    open();
    assert.deepEqual([H.length, H.state], [2, { unterricksStepper: api.id }]);
    await back();
    assert.ok(!$("#stepper"), "Zurück-Taste minimiert");
    assert.deepEqual([calls.splice(0), H.idx], [[["min", 0]], 0]);
    // per Knopf minimiert: der eigene Eintrag geht weg, dessen popstate zählt nicht als Zurück-Taste …
    open();
    D.userClick($("#st-min"));
    await D.sleep(15);
    assert.deepEqual([calls.splice(0), H.idx], [[["min", 0]], 0]);
    // … und die nächste echte Zurück-Taste minimiert wieder (Befund: sie wurde geschluckt, der Ablauf blieb offen, die zweite verließ die Seite)
    open();
    await back();
    assert.ok(!$("#stepper"), "nach dem Minimieren per Knopf: Zurück-Taste minimiert");
    assert.deepEqual(calls.splice(0), [["min", 0]]);
    // Escape, dann sofort wieder öffnen (das popstate des Zurücknehmens kommt erst danach): der neue Ablauf bleibt offen und hat seinen Eintrag
    open();
    D.press("Escape");
    open();
    await D.sleep(15);
    assert.ok($("#stepper"), "das späte popstate schließt den neuen Ablauf nicht");
    assert.deepEqual([H.state, H.idx], [{ unterricksStepper: api.id }, 1]);
    await back();
    assert.ok(!$("#stepper"));
    assert.deepEqual(calls.splice(0), [["min", 0], ["min", 0]]);
    // „Unterricht hier beenden“: danach minimiert die Zurück-Taste den nächsten Ablauf ebenso
    open();
    D.userClick($("#st-next"));
    D.userClick($("#st-end"));
    await until(() => !!$(".modal-back"), "Rückfrage");
    D.userClick($$(".modal footer button")[1]);
    await D.sleep(15);
    assert.deepEqual([calls.splice(0), H.idx], [[["end", 1], ["stop", 3]], 0], "erster Stichpunkt von Phase 2: vor ihre Überschrift");
    open();
    await back();
    assert.ok(!$("#stepper"));
    assert.deepEqual(calls.splice(0), [["min", 0]]);
    assert.equal(H.pushes, 7, "je Öffnen genau ein Eintrag (7-mal geöffnet)");
  });
  noErrors();
});

test("Zurück-Taste bei offener Rückfrage schließt nur die Rückfrage (der Ablauf behält seinen Eintrag); nach dem Neuladen kein zweiter Eintrag", async () => {
  reset();
  let H = fakeHistory();
  await withHistory(H, async () => {
    const { api, calls } = fakeApi(PLAN);
    const steps = SL.gsStepsFor(PLAN, null, { fileOf }).steps;
    ST.stepperView({ api, steps, start: 2, thumbs: fakeThumbs(), onMinimize: (i) => calls.push(["min", i]), onEnd: (i) => calls.push(["end", i]) });
    D.userClick($("#st-end"));
    await until(() => !!$(".modal-back"), "Rückfrage");
    H.back(); await D.sleep(15);
    assert.ok(!$(".modal-back") && $("#stepper"), "nur die Rückfrage ist zu");
    assert.deepEqual([calls.length, H.state], [0, { unterricksStepper: api.id }]);
    H.back(); await D.sleep(15);
    assert.ok(!$("#stepper"));
    assert.deepEqual(calls, [["min", 2]]);
  });
  // Neuladen bei offenem Ablauf: oben liegt schon unser Eintrag – kein weiterer (history.length wächst nicht)
  H = fakeHistory({ unterricksStepper: "0123456789abcdef" });
  await withHistory(H, async () => {
    const { api, calls } = fakeApi(PLAN);
    ST.stepperView({ api, steps: SL.gsStepsFor(PLAN, null, { fileOf }).steps, start: 0, thumbs: fakeThumbs(), onMinimize: (i) => calls.push(["min", i]) });
    assert.deepEqual([H.pushes, H.length], [0, 1]);
    // ein Eintrag einer anderen Sitzung zählt nicht
    H.entries[0].state = { unterricksStepper: "ffffffffffffffff" };
    D.press("Escape");
    assert.deepEqual(calls, [["min", 0]]);
  });
  noErrors();
});

test("„Bildkarten werden noch gedruckt“: die Ansicht sieht nach einer Weile wieder nach; pdfthumb fragt nicht fertige Kartenbilder gedrosselt neu (Gegenprüfung)", async () => {
  reset();
  // pdfthumb: die Antwort „noch nicht gedruckt“ gilt nur kurz, fertige Kartenbilder 11 Stunden
  let t = 0, ready = false, asked = 0;
  const tl = PT.thumbLoader({ tapi: async () => { asked++; return ready ? CARDS_GET : { img: null, pages: 0, current: false, status: "processing", version: 4, pdfPages: 3 }; },
    apiUrl: (u) => u, now: () => t });
  assert.deepEqual(await tl.card({ id: FC, design: { htmlAt: 9, pdfAt: 4 }, status: "processing" }, 1), { pending: true, pages: 3 });
  ready = true; t += 5000;
  assert.equal((await tl.card({ id: FC, status: "processing", design: { htmlAt: 9, pdfAt: 4 } }, 1)).pending, true, "gedrosselt: innerhalb weniger Sekunden keine neue Abfrage");
  assert.equal(asked, 1);
  t += 11000;
  const c = await tl.card(FC, 1);
  assert.deepEqual([c.url, asked], ["/api/card/" + FC + "/1?e=1&s=x", 2]);
  t += 3600e3;
  await tl.card(FC, 2);
  assert.equal(asked, 2, "fertige Kartenbilder: keine neue Abfrage");
  tl.destroy();
  // Ansicht: der Platzhalter verschwindet von selbst, sobald die Bildkarten gedruckt sind
  const old = ST.STEP_TIMING.pendingMs;
  ST.STEP_TIMING.pendingMs = 10;
  try {
    const g = { steps: CLAUDE, plan: S.planFingerprint(PLAN), at: 10 };
    const { api } = fakeApi(PLAN, g);
    let printed = false;
    const th = fakeThumbs();
    th.card = async (f, i) => (printed ? { url: "blob:karte" + i, w: 400, h: 300, pages: 3 } : { pending: true, pages: 3 });
    const v = ST.stepperView({ api, steps: SL.gsStepsFor(PLAN, g, { fileOf }).steps, start: 1, thumbs: th });
    await until(() => ($("#stepper .st-card .st-ph") || {}).textContent === "Bildkarten werden noch gedruckt", "Platzhalter");
    printed = true;
    await until(() => !!$("#stepper .st-card img"), "Kartenbild nach dem Drucken");
    assert.equal($("#stepper .st-card img").getAttribute("src"), "blob:karte1");
    v.close();
  } finally { ST.STEP_TIMING.pendingMs = old; }
  noErrors();
});

test("„tun“ von Claude mit datei: das Material steht als Knopf „„…“ öffnen“ darunter (Gegenprüfung)", async () => {
  reset();
  const steps = [{ k: "do", n: 3, p: 1, t: "Arbeitsblatt bereitlegen und Aufgabe 1 erklären.", file: FA }, { k: "do", n: 4, p: 1, t: "Lied." }];
  const g = { steps, plan: S.planFingerprint(PLAN), at: 10 };
  const { api } = fakeApi(PLAN, g);
  const all = SL.gsStepsFor(PLAN, g, { fileOf }).steps, k = all.findIndex((x) => x.id === "c:0");
  const v = ST.stepperView({ api, steps: all, start: k, thumbs: fakeThumbs() });
  assert.deepEqual([$("#stepper .st-text").textContent, $$("#stepper a").map((a) => [a.getAttribute("href"), a.className, a.firstChild.textContent])],
    ["Arbeitsblatt bereitlegen und Aufgabe 1 erklären.", [["#/lk/datei/" + FA, "btn st-open", "„Arbeitsblatt Josef“ öffnen"]]]);
  D.press("ArrowRight");
  assert.equal($$("#stepper a").length, 0, "ohne datei kein Knopf");
  v.close();
  noErrors();
});

/* ---------- In der Sitzung (Grundschule): „Ich bin jetzt im Unterricht“ → „Unterricht starten“ ---------- */
test("Sitzungsseite: „Unterricht starten“ zuerst, Schritte von Claude, minimieren und an derselben Stelle fortsetzen, „Unterricht hier beenden“ → PUT …/portal mit dem Zwischenstopp vor der Ankerzeile", async () => {
  if (globalThis.__leave) globalThis.__leave();
  reset();
  resetPrintQueue();
  SL.dropStepPos(LID);
  const lesson = { id: LID, subject: "gs", klass: "gs1", title: "Josef", topic: "Josef", date: "2026-11-24", startTime: "08:00", durationMin: 45, ideas: "", homework: "", portal: PLAN, portalVersion: 1,
    portalUpdatedAt: 1, portalSource: "claude", parentSummary: "", parentNote: "", createdAt: 1, unitId: null, unitRow: null, cancelled: false, teacherPlan: null,
    gsSteps: { steps: CLAUDE, plan: S.planFingerprint(PLAN), at: 10 } };
  let served = lesson, version = 1;
  const puts = [];
  globalThis.__tapi = async (method, path, o = {}) => {
    if (method === "GET" && path === "/api/teacher/lessons/" + LID) return { lesson: served, files: FILES, refFiles: [], messages: [], unit: null, courseCards: [], cardPrints: {}, previousStop: null, nextLesson: null };
    if (/parent-link$/.test(path)) return { token: "tokA" };
    if (method === "GET" && path === "/api/teacher/files/" + FC + "/cards") return CARDS_GET;
    if (method === "PUT" && path === "/api/teacher/lessons/" + LID + "/portal") {
      puts.push(o.body.text); version++;
      served = { ...served, portal: o.body.text, portalVersion: version };
      return { portal: { text: o.body.text, version, updatedAt: 1000 + version, source: "lehrkraft" } };
    }
    throw new ApiError("nicht nachgebildet: " + method + " " + path, 404, { code: "not_found" });
  };
  const course = { gs: { short: "Reli 2a", label: "Religion · Jahrgang 2 (Klasse 2a)", subjectName: "Religion", religion: true, grade: 2, classes: ["a"], gradeText: "Jahrgangsstufe 2" }, classSize: 22 };
  await GSS.gsSessionPage(LID, { lesson: { ...lesson }, course, messages: [], refFiles: [], files: FILES, unit: null, courseCards: [], cardPrints: {} });
  await D.sleep(5);
  D.userClick($("#inclass-go"));
  await until(() => !!$("#ic-steps-start"), "kompakte Ansicht");
  const view = $("#inclass .inclass-view");
  assert.equal(view.firstElementChild, $("#ic-go"), "„Unterricht starten“ steht als Erstes");
  assert.equal($("#ic-go").tagName, "DIV", "kein section (die Karten der Ansicht bleiben, wie sie sind)");
  const go = $("#ic-steps-start");
  assert.deepEqual([go.className, go.textContent, go.getAttribute("aria-describedby"), go.getAttribute("aria-disabled"), !!$("svg", go)], ["btn go big", "Unterricht starten", "ic-go-info", "false", true]);
  assert.equal($("#ic-go-info").textContent, "6 Schritte – Ablauf von Claude.");
  assert.ok($("#ic-go-restart").classList.contains("hidden"));
  D.userClick(go);
  await until(() => !!$("#stepper"), "Ablauf geöffnet");
  assert.equal(document.activeElement, $("#st-body"));
  assert.equal($("#st-count").textContent, "Schritt 1 von 6");
  D.userClick($("#st-next"));
  await until(() => !!$("#stepper .st-card img"), "Kartenbild");
  assert.equal($("#stepper .st-card img").getAttribute("src"), "/api/card/" + FC + "/1?e=1&s=x", "signiertes Kartenbild (apiUrl)");
  D.userClick($("#st-next"));
  assert.equal($("#st-count").textContent, "Schritt 3 von 6");
  // minimieren: zurück zur kompakten Ansicht, Fokus auf dem grünen Knopf, die Stelle steht darunter
  D.userClick($("#st-min"));
  assert.ok(!$("#stepper"));
  assert.equal(document.activeElement, go);
  assert.equal($("#ic-go-info").textContent, "Weiter bei Schritt 3 von 6 in „2) Erzählung“. 6 Schritte – Ablauf von Claude.");
  assert.ok(!$("#ic-go-restart").classList.contains("hidden"));
  assert.equal($("#ic-go-restart").textContent, "Von vorn beginnen");
  // wieder öffnen: an derselben Stelle
  D.userClick(go);
  await until(() => !!$("#stepper"), "wieder geöffnet");
  assert.equal($("#st-count").textContent, "Schritt 3 von 6");
  // Unterricht hier beenden (mitten im Vorlesen, Bildkarte 2): Zwischenstopp vor die Phase (die Vorlesezeile ist ihre erste Inhaltszeile) mit dem Vermerk (Nachtrag 61)
  D.userClick($("#st-end"));
  await until(() => !!$(".modal-back"), "Rückfrage");
  assert.ok($(".modal .body p").textContent.includes(" – mit dem Vermerk „weiter bei Bildkarte 2“: In der nächsten Stunde geht es mit Bildkarte 2 weiter."));
  D.userClick($$(".modal footer button")[1]);
  await until(() => puts.length === 1, "PUT …/portal");
  const lines = puts[0].split("\n");
  assert.deepEqual([lines[3], lines[4], lines[5]], ["⏸ Zwischenstopp – weiter bei Bildkarte 2", "**2) Erzählung (15 Min., Sitzkreis)**", "- __Lehrkraft liest [[pdf:" + FV + "|Vorlesetext]] vor.__"],
    "der Zwischenstopp mit Vermerk direkt vor der Phase");
  assert.deepEqual([S.stopParts(puts[0]).note, S.stopParts(puts[0]).done.includes("Erzählung"), S.stopParts(puts[0]).open.split("\n")[0]],
    ["weiter bei Bildkarte 2", false, "**2) Erzählung (15 Min., Sitzkreis)**"], "Vermerk; die ganze Phase gilt als offen");
  assert.ok(!$("#stepper"));
  assert.equal(document.activeElement, go);
  assert.ok([...document.querySelectorAll("#toasts .toast")].some((t) => t.textContent === "Zwischenstopp eingetragen – Eltern sehen nur das Material bis dorthin."));
  assert.equal($("#ic-plan .stopfield").textContent, "Zwischenstopp – bis hierher geschafft, weiter bei Bildkarte 2", "der Zwischenstopp mit Vermerk im kompakten Verlaufsplan");
  assert.equal($("#ic-plan-full .stopfield").textContent, "Zwischenstopp – bis hierher geschafft, weiter bei Bildkarte 2", "… und im vollständigen");
  // der Zwischenstopp ändert die Schritte nicht: weiter an derselben Stelle
  assert.equal($("#ic-go-info").textContent, "Weiter bei Schritt 3 von 6 in „2) Erzählung“. 6 Schritte – Ablauf von Claude.");
  // „Von vorn beginnen“
  D.userClick($("#ic-go-restart"));
  await until(() => !!$("#stepper"), "von vorn");
  assert.equal($("#st-count").textContent, "Schritt 1 von 6");
  D.userClick($("#st-next")); D.userClick($("#st-next"));
  // Planänderung bei offenem Ablauf (Claude ändert den Verlaufsplan): automatisch, die Stelle bleibt beim selben Schritt bzw. begrenzt
  served = { ...served, portal: served.portal + "\n- Segen", portalVersion: ++version };
  D.fire(document, "visibilitychange");
  await until(() => $("#ic-go-info").textContent.includes("automatisch"), "neu berechnet");
  assert.equal($("#ic-go-info").textContent, "Weiter bei Schritt 2 von 6 in „2) Erzählung“. 6 Schritte – automatisch aus dem Verlaufsplan (jede Zeile ein Schritt) – der Ablauf von Claude passt " +
    "nicht mehr zum geänderten Verlaufsplan.");
  // der gezeigte Schritt von Claude („c:2“, Bildkarte 2 beim Vorlesen) fehlt jetzt: derselbe Stichpunkt des Plans – das Vorlesen am Stück (Gegenprüfung: nicht nur nach der Nummer)
  assert.deepEqual([$("#st-count").textContent, $("#st-body .st-lead").textContent], ["Schritt 2 von 6", "Lehrkraft liest vor:"]);
  assert.ok($("#stepper"), "der Ablauf bleibt offen");
  D.userClick($("#st-min"));
  D.userClick($("#inclass-back"));
  noErrors();
});

test("Sitzungsseite: ohne Verlaufsplan ist „Unterricht starten“ gesperrt (aria-disabled, mit Grund); war der Ablauf offen, öffnet er beim Öffnen der Ansicht wieder", async () => {
  if (globalThis.__leave) globalThis.__leave();
  reset();
  resetPrintQueue();
  SL.dropStepPos(LID);
  const base = { id: LID, subject: "gs", klass: "gs1", title: "Josef", topic: "Josef", date: "2026-11-24", startTime: "08:00", durationMin: 45, ideas: "", homework: "", portal: "", portalVersion: 1,
    portalUpdatedAt: 1, portalSource: "claude", parentSummary: "", parentNote: "", createdAt: 1, unitId: null, unitRow: null, cancelled: false, teacherPlan: null, gsSteps: null };
  globalThis.__tapi = async (method, path) => {
    if (/parent-link$/.test(path)) return { token: "tokA" };
    throw new ApiError("nicht nachgebildet: " + method + " " + path, 404, { code: "not_found" });
  };
  const course = { gs: { short: "Reli 2a", label: "Religion · Jahrgang 2 (Klasse 2a)", subjectName: "Religion", religion: true, grade: 2, classes: ["a"], gradeText: "Jahrgangsstufe 2" }, classSize: 22 };
  await GSS.gsSessionPage(LID, { lesson: { ...base }, course, messages: [], refFiles: [], files: FILES, unit: null, courseCards: [], cardPrints: {} });
  await D.sleep(5);
  D.userClick($("#inclass-go"));
  await until(() => !!$("#ic-steps-start"), "kompakte Ansicht");
  assert.deepEqual([$("#ic-steps-start").getAttribute("aria-disabled"), $("#ic-go-info").textContent], ["true", "Noch kein Verlaufsplan – erst danach gibt es Schritte."]);
  D.userClick($("#ic-steps-start"));
  await D.sleep(10);
  assert.ok(!$("#stepper") && document.activeElement === $("#ic-steps-start"));
  D.userClick($("#inclass-back"));
  // mit Plan und gemerkter offener Stelle (z. B. Seite neu geladen): wieder offen
  if (globalThis.__leave) globalThis.__leave();
  const steps = SL.gsStepsFor(PLAN, null, { fileOf }).steps;
  SL.writeStepPos(LID, steps, 2, true);
  await GSS.gsSessionPage(LID, { lesson: { ...base, portal: PLAN }, course, messages: [], refFiles: [], files: FILES, unit: null, courseCards: [], cardPrints: {} });
  await D.sleep(5);
  D.userClick($("#inclass-go"));
  await until(() => !!$("#stepper"), "von selbst wieder geöffnet");
  assert.equal($("#st-count").textContent, "Schritt 3 von 5");
  // die Sitzung verlassen: der Ablauf schließt (die Stelle bleibt)
  globalThis.__leave();
  assert.ok(!$("#stepper") && !document.documentElement.classList.contains("st-open"));
  assert.equal(SL.readStepPos(LID).i, 2);
  noErrors();
});

test("Ablauf ohne Auslöser wieder geöffnet (Neuladen): nach „Unterricht hier beenden“ steht der Fokus auf „Unterricht starten“, nicht auf body (E2E-Befund)", async () => {
  if (globalThis.__leave) globalThis.__leave();
  reset();
  resetPrintQueue();
  SL.dropStepPos(LID);
  let version = 1;
  const puts = [];
  const base = { id: LID, subject: "gs", klass: "gs1", title: "Josef", topic: "Josef", date: "2026-11-24", startTime: "08:00", durationMin: 45, ideas: "", homework: "", portal: PLAN, portalVersion: 1,
    portalUpdatedAt: 1, portalSource: "claude", parentSummary: "", parentNote: "", createdAt: 1, unitId: null, unitRow: null, cancelled: false, teacherPlan: null, gsSteps: null };
  globalThis.__tapi = async (method, path, o = {}) => {
    if (/parent-link$/.test(path)) return { token: "tokA" };
    if (method === "PUT" && path === "/api/teacher/lessons/" + LID + "/portal") { puts.push(o.body.text); version++; return { portal: { text: o.body.text, version, updatedAt: 1000 + version, source: "lehrkraft" } }; }
    throw new ApiError("nicht nachgebildet: " + method + " " + path, 404, { code: "not_found" });
  };
  const course = { gs: { short: "Reli 2a", label: "Religion · Jahrgang 2 (Klasse 2a)", subjectName: "Religion", religion: true, grade: 2, classes: ["a"], gradeText: "Jahrgangsstufe 2" }, classSize: 22 };
  SL.writeStepPos(LID, SL.gsStepsFor(PLAN, null, { fileOf }).steps, 2, true);
  await GSS.gsSessionPage(LID, { lesson: { ...base }, course, messages: [], refFiles: [], files: FILES, unit: null, courseCards: [], cardPrints: {} });
  await D.sleep(5);
  D.userClick($("#inclass-go"));
  await until(() => !!$("#stepper"), "von selbst wieder geöffnet");
  D.userClick($("#st-end"));
  await until(() => !!$(".modal-back"), "Rückfrage");
  D.userClick($$(".modal footer button")[1]);
  await until(() => puts.length === 1 && !$("#stepper"), "beendet");
  await D.sleep(40);
  assert.ok(!$(".modal-back") && !$("#app").hasAttribute("inert"));
  assert.equal(document.activeElement, $("#ic-steps-start"), "Fokus auf dem grünen Knopf");
  D.userClick($("#inclass-back"));
  noErrors();
});

test("Miniaturen (pdfthumb.js): Kartenbilder signiert, einmal neu holen; nicht gedruckt → Platzhalter; Seite über PDF.js (Attrappe), Zwischenspeicher, freigeben", async () => {
  const asked = [];
  const tapi = async (method, path) => {
    asked.push(method + " " + path);
    if (path.endsWith("/cards")) return path.includes(FC) ? CARDS_GET : { img: null, pages: 0, current: false, status: "processing", version: 7, pdfPages: 2 };
    if (path.endsWith("/link")) return { url: "/api/dl/x?e=1" };
    throw new Error("unbekannt");
  };
  let rendered = 0, destroyed = 0;
  const realCreate = document.createElement.bind(document);
  const canvas = () => { const c = realCreate("canvas"); c.getContext = () => ({ fillRect() {}, set fillStyle(v) {} }); c.toBlob = (cb) => cb({ size: 10 }); return c; };
  document.createElement = (t) => (t === "canvas" ? canvas() : realCreate(t));
  globalThis.URL.createObjectURL = () => "blob:seite" + (++rendered);
  const revoked = [];
  globalThis.URL.revokeObjectURL = (u) => revoked.push(u);
  const lib = { getDocument: () => ({ promise: Promise.resolve({ numPages: 2, getPage: async (n) => ({ getViewport: ({ scale }) => ({ width: 595 * scale, height: 842 * scale }), render: () => ({ promise: Promise.resolve() }), cleanup() {} }), destroy: async () => { destroyed++; } }) }) };
  try {
    const t = PT.thumbLoader({ tapi, apiUrl: (u) => "https://api.test" + u, loadPdfjs: async () => lib, fetchFn: async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(4) }) });
    const c = await t.card(FC, 2);
    assert.deepEqual(c, { url: "https://api.test/api/card/" + FC + "/2?e=1&s=x", w: 400, h: 300, pages: 3 });
    await t.card(FC, 3);
    assert.equal(asked.filter((a) => a.endsWith("/cards")).length, 1, "je Satz eine Abfrage");
    await t.card(FC, 1, { fresh: true });
    assert.equal(asked.filter((a) => a.endsWith("/cards")).length, 2, "nach einem Ladefehler neu holen");
    assert.deepEqual(await t.card({ id: FA, design: { htmlAt: 1 }, status: "processing" }, 1), { pending: true, pages: 2 });
    assert.equal(await t.cardCount({ id: FC, cards: { pages: 3 } }), 3);
    const p1 = await t.page({ id: FA, createdAt: 3 }, 1);
    assert.deepEqual(p1, { url: "blob:seite1", w: 480, h: 679 });
    assert.equal(await t.page({ id: FA, createdAt: 3 }, 1), p1, "Zwischenspeicher");
    assert.notEqual((await t.page({ id: FA, createdAt: 3, design: { pdfAt: 9 } }, 1)).url, p1.url, "neu gedruckt: neu gerendert");
    await t.page({ id: FV, createdAt: 1 }, 1);
    assert.equal(destroyed, 1, "höchstens zwei offene PDFs");
    t.destroy();
    assert.deepEqual(revoked, ["blob:seite1", "blob:seite2", "blob:seite3"]);
    await assert.rejects(t.page({ id: FA, createdAt: 3 }, 2));
  } finally { document.createElement = realCreate; }
});
