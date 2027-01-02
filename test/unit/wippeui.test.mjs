// Nachtrag 70: Argumentationswippe und Plenums-Argumente im Browser-Ersatz (fake-dom.mjs) – die Wippe als SVG (Bausteine je Gewicht, Neigung, Knöpfe), das Fenster
// der Schüler:innen (freischalten, Argumente hinzufügen, ändern, entfernen, zuklappen; nur auf diesem Gerät gespeichert, nie gesendet), die Plenums-Argumente auf
// den Geräten (mitlesen, bewerten nur mit Gewichten der passenden Seite, Gruppenergebnis live, die offene Auswahl bleibt), der Beamer und das Feld in der
// Präsentationsansicht der Lehrkraft (Befehle an den Server, Tasten im Eingabefeld blättern nicht, Punkte nur getrennt oder sichtbar). Den Ablauf mit dem Server
// prüft test/unit/wippelive.test.mjs. Frei erfundene Inhalte.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
const { installDom, stubs } = await import("./fake-dom.mjs");
register(stubs);
const D = installDom({ hash: "#/" });
const V = await import("../../public/wippeview.js");
const W = await import("../../public/wippe.js");
const { store } = await import("../../public/ui.js");
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const LESSON = "0123456789abcdef", FILE = "fedcba9876543210";
const Q = "Ist das Bundesverfassungsgericht zu mächtig?", Q2 = "Sollte das Wahlalter auf 16 sinken?", TASK = "Sammle Argumente und gewichte sie.";
const T = W.WIPPE_TEXT, PT = W.PLENUM_TEXT, PLT = W.PLENUM_TEACHER;
const mount = (el) => { const app = document.getElementById("app"); while (app.firstChild) app.firstChild.remove(); app.append(el); };
const tick = async (n = 3) => { for (let i = 0; i < n; i++) await D.sleep(0); };
const src = (f) => readFileSync(new URL("../../" + f, import.meta.url), "utf8");
const KEY = W.WIPPE_STORE_KEY(LESSON);
const stored = () => JSON.parse(store.get(KEY) || "null");

test("Wippe als SVG: Bausteine je Gewicht (±3 = dreimal so hoch wie ±1), Pro links grün, Contra rechts rot, Neigung in drei Zuständen; antippbar nur mit onBlock", () => {
  const hits = [];
  const g = V.wippeGraphic({ onBlock: (item) => hits.push(item.id), label: Q });
  assert.equal(g.el.getAttribute("aria-label"), "Argumentationswippe: " + Q);
  assert.equal(g.el.getAttribute("role"), "group");
  let L = g.set([]);
  assert.equal(g.el.dataset.tilt, "even"); assert.equal(L.blocks.length, 0);
  const texts = $$("text", g.el).map((t) => t.textContent);
  assert.ok(texts.includes("Pro-Argumente") && texts.includes("Contra-Argumente"), "Aufschrift auf beiden Hälften");
  const items = [{ id: "a1a1a1a1", t: "Schützt die Grundrechte", w: 3 }, { id: "b2b2b2b2", t: "Nicht gewählt", w: -2 }, { id: "c3c3c3c3", t: "Langsame Verfahren", w: -1 }];
  L = g.set(items);
  assert.equal(g.el.dataset.tilt, "even", "+3 gegen −2 und −1: ausgeglichen");
  const blk = (id) => g.el.querySelector('[data-id="' + id + '"]');
  const hgt = (id) => Number(blk(id).querySelector("rect").getAttribute("height"));
  assert.equal(hgt("a1a1a1a1"), 3 * hgt("c3c3c3c3"), "±3 dreimal so hoch wie ±1");
  assert.equal(hgt("b2b2b2b2"), 2 * hgt("c3c3c3c3"));
  assert.equal(blk("a1a1a1a1").getAttribute("role"), "button"); assert.equal(blk("a1a1a1a1").getAttribute("tabindex"), "0");
  assert.equal(blk("a1a1a1a1").getAttribute("aria-label"), T.blockLabel(items[0]));
  assert.equal(blk("a1a1a1a1").querySelector("rect").getAttribute("fill"), W.WIPPE_COLORS.proBg);
  assert.equal(blk("b2b2b2b2").querySelector("rect").getAttribute("fill"), W.WIPPE_COLORS.contraBg);
  assert.ok(Number(blk("a1a1a1a1").querySelector("rect").getAttribute("x")) < Number(blk("c3c3c3c3").querySelector("rect").getAttribute("x")), "Pro links, Contra rechts");
  assert.equal($$("tspan", blk("a1a1a1a1")).map((t) => t.textContent).join(" "), "Schützt die Grundrechte", "der ganze Text steht im Baustein (je Zeile ein tspan)");
  D.fire(blk("b2b2b2b2"), "click");
  D.fire(blk("c3c3c3c3"), "keydown", { key: "Enter" });
  assert.deepEqual(hits, ["b2b2b2b2", "c3c3c3c3"], "Klick bzw. Enter auf einem Baustein");
  g.set([...items, { id: "d4d4d4d4", t: "Hüter der Verfassung", w: 1 }]);
  assert.equal(g.el.dataset.tilt, "pro", "Übergewicht Pro");
  g.set([{ id: "e5e5e5e5", t: "Zu mächtig", w: -1 }]);
  assert.equal(g.el.dataset.tilt, "contra");
  // ohne onBlock (Bild): keine Knöpfe, Bezeichnung ohne „zum Ändern antippen“
  const g2 = V.wippeGraphic();
  g2.set(items);
  const b2 = g2.el.querySelector('[data-id="a1a1a1a1"]');
  assert.equal(b2.getAttribute("role"), null); assert.equal(b2.getAttribute("tabindex"), null);
  assert.ok(!b2.getAttribute("aria-label").includes("antippen"));
});

test("Schüler:in: Fenster je freigeschalteter Wippe (aufgeklappt, neueste oben, Folie und Aufgabe), Argument nur mit Text und Gewicht, bleibt auf diesem Gerät", async () => {
  store.del(KEY);
  const changes = [];
  const ws = V.studentWippes({ lessonId: LESSON, onChange: () => changes.push(ws.showing) });
  mount(ws.el);
  ws.sync([]);
  assert.equal($$("details.wippebox", ws.el).length, 0, "ohne Freischaltung kein Fenster");
  // die Präsentation zeigt die Wippe-Folie: das Fenster erscheint aufgeklappt, angesagt ohne Fokuswechsel
  ws.live({ k: FILE + ":4", n: 4, q: Q, task: TASK });
  const box = ws.el.querySelector("details.wippebox");
  assert.ok(box); assert.equal(box.open, true, "aufgeklappt");
  assert.ok(box.classList.contains("onair"), "die Wippe der gezeigten Folie ist hervorgehoben");
  assert.equal(ws.showing, true); assert.equal(changes.at(-1), true);
  assert.equal(box.querySelector(".wippe-q").textContent, Q);
  assert.equal(box.querySelector(".wippe-slide").textContent, "Zu Folie 4 der Präsentation");
  assert.equal(box.querySelector(".wippe-task").textContent, TASK);
  assert.equal(box.querySelector(".wippe-tiltline").textContent, T.empty);
  assert.equal(ws.el.querySelector('p.sr-only[role="status"]').textContent, T.newSay(Q));
  const ta = box.querySelector("textarea.wippe-arg"), sel = box.querySelector("select.wippe-weight"), form = box.querySelector("form.wippe-form"), err = box.querySelector(".err");
  assert.equal(ta.getAttribute("rows"), "3");
  assert.deepEqual($$("option", sel).map((o) => o.value), ["", "-3", "-2", "-1", "1", "2", "3"], "Gewicht −3 bis +3 (ohne 0)");
  assert.equal(box.querySelector('button[type="submit"]').textContent, T.add);
  assert.equal(box.querySelector(".wippe-dl").textContent, T.download);
  assert.equal(box.querySelector(".wippe-stored").textContent, T.stored);
  // ohne Text bzw. ohne Gewicht: Meldung, nichts gespeichert
  ta.value = "   "; sel.value = "2";
  D.fire(form, "submit");
  assert.equal(err.textContent, T.needText); assert.equal(ta.getAttribute("aria-invalid"), "true"); assert.equal(document.activeElement, ta);
  ta.value = "Schützt die Grundrechte"; sel.value = "";
  D.fire(form, "submit");
  assert.equal(err.textContent, T.needWeight); assert.equal(document.activeElement, sel);
  assert.equal(stored().list[0].items.length, 0);
  ta.value = "x".repeat(W.WIPPE_LIMITS.arg + 1); sel.value = "1";
  D.fire(form, "submit");
  assert.equal(err.textContent, T.tooLong);
  // hinzufügen: Baustein auf der Wippe, Feld leer, Fokus bleibt für das nächste Argument
  ta.value = "  Schützt die Grundrechte  "; sel.value = "3";
  D.fire(form, "submit");
  assert.ok(err.classList.contains("hidden"));
  assert.equal(ta.value, ""); assert.equal(sel.value, ""); assert.equal(document.activeElement, ta);
  const it = stored().list[0].items;
  assert.equal(it.length, 1); assert.equal(it[0].t, "Schützt die Grundrechte"); assert.equal(it[0].w, 3); assert.match(it[0].id, /^[a-f0-9]{8}$/);
  assert.ok(box.querySelector(".wippe-st").textContent.startsWith(T.added(3)));
  assert.equal(box.querySelector("svg").dataset.tilt, "pro");
  ta.value = "Nicht vom Volk gewählt"; sel.value = "-2"; D.fire(form, "submit");
  ta.value = "Langsame Verfahren"; sel.value = "-1"; D.fire(form, "submit");
  assert.equal(box.querySelector("svg").dataset.tilt, "even", "+3 gegen −2 und −1");
  assert.equal(box.querySelector(".wippe-tiltline").textContent, W.tiltText("even", 0));
  assert.equal($$(".wippe-block", box).length, 3);
  // weitergeblättert: das Fenster bleibt (nur nicht mehr hervorgehoben)
  ws.live(null);
  assert.equal(ws.el.querySelector("details.wippebox"), box); assert.ok(!box.classList.contains("onair")); assert.equal(ws.showing, false);
  // eine zweite Wippe erscheint oben; die erste bleibt darunter
  ws.live({ k: FILE + ":9", n: 9, q: Q2, task: "" });
  const boxes = $$("details.wippebox", ws.el);
  assert.equal(boxes.length, 2); assert.equal(boxes[0].querySelector(".wippe-q").textContent, Q2); assert.equal(boxes[1], box);
  assert.equal(boxes[0].querySelector(".wippe-task").textContent, W.WIPPE_TASK_DEFAULT, "ohne Aufgabe der Lehrkraft: die Vorgabe");
  // zuklappen merkt sich das Gerät
  box.open = false; D.fire(box, "toggle");
  assert.equal(stored().list.find((x) => x.q === Q).closed, true);
  // neu geladen (dieselbe Sitzung, dieses Gerät): alles wieder da, zugeklappt wie verlassen
  const ws2 = V.studentWippes({ lessonId: LESSON });
  ws2.sync([{ n: 4, q: Q, task: TASK }]);
  const again = $$("details.wippebox", ws2.el).find((b) => b.querySelector(".wippe-q").textContent === Q);
  assert.equal($$(".wippe-block", again).length, 3); assert.equal(again.open, false);
  // nichts davon geht an einen Server: das Modul kennt keine Netzwerkaufrufe
  const code = src("public/wippeview.js");
  assert.ok(!/\bfetch\(|sapi\(|api\(|XMLHttpRequest|sendBeacon/.test(code.slice(0, code.indexOf("export function plenumBoard"))), "die Wippe selbst sendet nichts");
});

test("Schüler:in: Baustein antippen öffnet „Argument ändern“ – Text und Gewicht ändern bzw. entfernen; Fokus zurück auf den Baustein; ein misslungenes Bild löscht nichts", async () => {
  store.del(KEY);
  const ws = V.studentWippes({ lessonId: LESSON });
  mount(ws.el);
  ws.live({ k: FILE + ":4", n: 4, q: Q, task: TASK });
  const box = ws.el.querySelector("details.wippebox"), ta = box.querySelector("textarea.wippe-arg"), sel = box.querySelector("select.wippe-weight"), form = box.querySelector("form");
  ta.value = "Schützt die Grundrechte"; sel.value = "1"; D.fire(form, "submit");
  ta.value = "Nicht gewählt"; sel.value = "-1"; D.fire(form, "submit");
  const id = stored().list[0].items[0].id;
  D.fire(box.querySelector('[data-id="' + id + '"]'), "click");
  const dlg = document.querySelector(".modal");
  assert.ok(dlg); assert.equal(dlg.getAttribute("aria-label"), T.editTitle);
  const eTa = dlg.querySelector("textarea"), eSel = dlg.querySelector("select");
  assert.equal(eTa.value, "Schützt die Grundrechte"); assert.equal(eSel.value, "1");
  const btn = (t) => $$("footer button", dlg).find((b) => b.textContent === t);
  assert.ok(btn(T.remove) && btn("Abbrechen") && btn(T.save));
  // leer: bleibt offen mit Meldung
  eTa.value = ""; btn(T.save).click(); await tick();
  assert.ok(document.querySelector(".modal"), "der Dialog bleibt"); assert.equal(dlg.querySelector(".err").textContent, T.needText);
  eTa.value = "Schützt die Grundrechte aller"; eSel.value = "3"; btn(T.save).click(); await tick(5);
  assert.equal(document.querySelector(".modal"), null);
  assert.deepEqual(stored().list[0].items.map((x) => [x.t, x.w]), [["Schützt die Grundrechte aller", 3], ["Nicht gewählt", -1]]);
  assert.equal(box.querySelector("svg").dataset.tilt, "pro");
  assert.ok(box.querySelector(".wippe-st").textContent.startsWith(T.saved));
  await D.sleep(5);
  assert.equal(document.activeElement, box.querySelector('[data-id="' + id + '"]'), "Fokus auf den neu gezeichneten Baustein");
  // entfernen
  D.fire(box.querySelector('[data-id="' + id + '"]'), "click");
  $$(".modal footer button").find((b) => b.textContent === T.remove).click(); await tick(5);
  assert.deepEqual(stored().list[0].items.map((x) => x.t), ["Nicht gewählt"]);
  assert.ok(box.querySelector(".wippe-st").textContent.startsWith(T.removed));
  await D.sleep(5);
  assert.equal(document.activeElement, ta, "der Baustein ist weg: Fokus ins Feld");
  // Bild herunterladen: ohne Canvas scheitert es hier – die Wippe bleibt unverändert
  box.querySelector(".wippe-dl").click(); await tick(8);
  assert.equal(box.querySelector(".wippe-st").textContent, T.imgFail);
  assert.deepEqual(stored().list[0].items.map((x) => x.t), ["Nicht gewählt"], "das Herunterladen löscht nichts");
});

test("Schüler:in, Plenums-Argumente: mitlesen (nur lesen), bewerten nur mit Gewichten der passenden Seite, Fehler verständlich; Gruppenergebnis live – die offene Auswahl bleibt", async () => {
  const rated = [];
  let fail = null;
  const pl = V.studentPlenum({ rate: async (k, arg, w) => { if (fail) throw fail; rated.push([k, arg, w]); return { ok: true }; } });
  mount(pl.el);
  pl.set(null);
  assert.equal(pl.el.textContent, ""); assert.equal(pl.open, false); assert.equal(pl.phase, null);
  const K = FILE + ":5";
  const args = [{ id: "a1a1a1a1", side: "pro", t: "Schützt die Grundrechte" }, { id: "b2b2b2b2", side: "contra", t: "Nicht gewählt" }];
  pl.set({ k: K, n: 5, q: Q, phase: "collect", args, shown: false });
  const card = pl.el.querySelector("section.plenumbox");
  assert.equal(card.querySelector("#plenum-h").textContent, Q);
  assert.equal(card.querySelector(".plenum-hint").textContent, PT.collect);
  assert.deepEqual($$(".plenum-col.pro .plenum-arg-t", card).map((x) => x.textContent), ["Schützt die Grundrechte"]);
  assert.deepEqual($$(".plenum-col.contra .plenum-arg-t", card).map((x) => x.textContent), ["Nicht gewählt"]);
  assert.equal($$("select, input, textarea, button", card).length, 0, "nur lesen");
  assert.equal(pl.phase, "collect");
  assert.equal(pl.el.querySelector('p.sr-only[role="status"]').textContent, PT.title + ": " + Q);
  // bewerten
  pl.set({ k: K, n: 5, q: Q, phase: "rate", args, shown: false });
  assert.equal(card.querySelector(".plenum-hint").textContent, PT.rate);
  const sPro = card.querySelector("#plenum-r-a1a1a1a1"), sCon = card.querySelector("#plenum-r-b2b2b2b2");
  assert.deepEqual($$("option", sPro).map((o) => o.value), ["0", "1", "2", "3"], "Pro: nur +1 bis +3");
  assert.deepEqual($$("option", sCon).map((o) => o.value), ["0", "-1", "-2", "-3"], "Contra: nur −1 bis −3");
  assert.equal(sPro.getAttribute("aria-label"), PT.rateLabel(args[0]));
  sPro.value = "2"; D.fire(sPro, "change"); await tick(5);
  assert.deepEqual(rated, [[K, "a1a1a1a1", 2]]);
  assert.equal(sPro.parentNode.querySelector(".plenum-rate-st").textContent, PT.rated);
  // Fehler des Servers: Auswahl springt zurück, verständlicher Text
  fail = Object.assign(new Error("x"), { code: "plenum_closed" });
  sCon.value = "-3"; D.fire(sCon, "change"); await tick(5);
  assert.equal(sCon.value, "0"); assert.equal(sCon.parentNode.querySelector(".plenum-rate-st").textContent, W.PLENUM_ERRORS.closed);
  fail = null;
  // Gruppenergebnis sichtbar: oben das Ergebnis (Größe nach Punkten), darunter weiter bewerten – dieselben Auswahlfelder (nichts schließt sich)
  sCon.focus();
  pl.set({ k: K, n: 5, q: Q, phase: "rate", args, shown: true, res: [{ id: "a1a1a1a1", s: 7, c: 3 }, { id: "b2b2b2b2", s: -2, c: 1 }], voters: 3 });
  assert.equal(card.querySelector(".plenum-hint").textContent, PT.resultNote + " " + PT.rateMore);
  const res = card.querySelector(".plenum-resbox");
  assert.ok(res.querySelector(".plenum-res-h").textContent.startsWith(PT.result));
  assert.deepEqual($$(".plenum-res-item .plenum-res-t", res).map((x) => x.textContent), ["Schützt die Grundrechte", "Nicht gewählt"]);
  assert.deepEqual($$(".plenum-res-item .plenum-pts", res).map((x) => x.textContent), [W.pointsText(7, 3), W.pointsText(-2, 1)]);
  assert.ok($$(".plenum-res-item", res).every((li) => li.classList.contains("top")), "je Seite das stärkste hervorgehoben");
  assert.equal(card.querySelector("#plenum-r-b2b2b2b2"), sCon, "die Auswahl bleibt dasselbe Element"); assert.equal(document.activeElement, sCon);
  // neue Bewertungen anderer Geräte: nur das Ergebnis ändert sich
  pl.set({ k: K, n: 5, q: Q, phase: "rate", args, shown: true, res: [{ id: "a1a1a1a1", s: 9, c: 4 }, { id: "b2b2b2b2", s: -2, c: 1 }], voters: 4 });
  assert.equal(card.querySelector("#plenum-r-b2b2b2b2"), sCon);
  assert.equal($$(".plenum-pts", card.querySelector(".plenum-resbox"))[0].textContent, W.pointsText(9, 4));
  // die Lehrkraft beendet das Bewerten, das Ergebnis bleibt sichtbar: ohne Auswahlfelder
  pl.set({ k: K, n: 5, q: Q, phase: "collect", args, shown: true, res: [{ id: "a1a1a1a1", s: 9, c: 4 }, { id: "b2b2b2b2", s: -2, c: 1 }], voters: 4 });
  assert.equal($$("select", card).length, 0);
  // Folie weiter: weg (nichts bleibt in der Sitzung)
  pl.set(null);
  assert.equal(pl.el.querySelector("section.plenumbox"), null); assert.equal(pl.open, false);
});

test("Beamer: Tabelle bzw. Gruppenergebnis groß über der Folie; die Zahl der bewertenden Geräte aktualisiert sich; ohne Plenum verborgen", () => {
  const b = V.beamerPlenum();
  assert.equal(b.el.hidden, true);
  const args = [{ id: "a1a1a1a1", side: "pro", t: "Schützt die Grundrechte" }];
  b.set({ k: FILE + ":5", n: 5, q: Q, phase: "collect", args, shown: false });
  assert.equal(b.el.hidden, false);
  assert.equal(b.el.querySelector(".bpl-kick").textContent, PLT.title); assert.equal(b.el.querySelector(".bpl-q").textContent, Q);
  assert.ok(b.el.querySelector(".plenum-board.big"));
  assert.deepEqual($$(".plenum-arg-t", b.el).map((x) => x.textContent), ["Schützt die Grundrechte"]);
  b.set({ k: FILE + ":5", n: 5, q: Q, phase: "rate", args, shown: true, res: [{ id: "a1a1a1a1", s: 4, c: 2 }], voters: 2 });
  assert.ok(b.el.querySelector(".plenum-res-h").textContent.includes("2 Geräte haben bewertet"));
  b.set({ k: FILE + ":5", n: 5, q: Q, phase: "rate", args, shown: true, res: [{ id: "a1a1a1a1", s: 4, c: 2 }], voters: 3 });
  assert.ok(b.el.querySelector(".plenum-res-h").textContent.includes("3 Geräte haben bewertet"), "nur die Zahl der Geräte geändert – trotzdem neu");
  const many = Array.from({ length: 18 }, (_, i) => ({ id: (i + 10).toString(16).padStart(8, "0"), side: i % 2 ? "pro" : "contra", t: "Argument " + i }));
  b.set({ k: FILE + ":5", n: 5, q: Q, phase: "collect", args: many, shown: false });
  assert.equal(b.el.querySelector(".bpl-card").style["--many"], "0.72", "viele Argumente: kleiner");
  b.set(null);
  assert.equal(b.el.hidden, true);
  const css = src("public/styles.css");
  assert.match(css, /\.bm-plenum\[hidden\] \{ display: none; \}/);
  assert.match(css, /\.plenum-res-t \{[^}]*font-size: calc\(1rem \* var\(--s, 1\)\)/, "Schriftgröße aus --s");
  assert.match(css, /\.wippe-arg \{[^}]*resize: none;[^}]*overflow-y: auto/, "drei Zeilen, darin scrollen");
});

/* ---------- Präsentationsansicht der Lehrkraft ---------- */
const NativeResponse = globalThis.Response;
async function openPresenter() {
  const socks = [], posts = [], chans = [];
  globalThis.WebSocket = class { constructor(u) { this.url = u; this.readyState = 0; this.sent = []; socks.push(this); } send(m) { this.sent.push(m); } close() { this.readyState = 3; } };
  globalThis.Image = class { set src(v) { this._s = v; } get src() { return this._s || ""; } };
  const share = { id: "aaaaaaaaaaaaaaaa", q: Q, n: 2, num: 1, code: "AB", items: [{ t: "Schützt die Grundrechte", w: 2 }], at: 0 };
  globalThis.fetch = async (u) => new NativeResponse(JSON.stringify(String(u).endsWith("/wippe-shares") ? { ok: true, shares: [share] } : { ok: true, url: "/api/live/l1?r=teacher&u=t&e=1&s=x" }), { headers: { "Content-Type": "application/json" } });
  globalThis.BroadcastChannel = class { constructor() { chans.push(this); } postMessage(m) { posts.push(structuredClone(m)); } close() {} };
  const { startPresenter } = await import("../../public/presenter.js");
  // Folie 2 Wippe, Folie 3 Plenum, Folie 4 Umfrage und zugleich Wippe (die Umfrage gewinnt), Folie 5 Codefolie mit Plenum (gilt nicht)
  const wps = [{ n: 2, kind: "wippe", q: Q, task: TASK }, { n: 3, kind: "plenum", q: Q }, { n: 4, kind: "wippe", q: Q2 }, { n: 5, kind: "plenum", q: Q2 }];
  const pres = await startPresenter({ lessonId: "l1", file: { id: FILE }, token: "t", code: "K7QM4X", title: "Demokratie",
    slides: { urls: ["/f/1", "/f/2", "/f/3", "/f/4", "/f/5"], pages: 5, codeSlides: [{ n: 5, lines: ["Partnerarbeit"] }], notes: [],
      polls: { pdf: [{ n: 4, q: "Wahlalter 16?", options: ["Ja", "Nein"] }], hand: null }, collects: { pdf: null, hand: null }, wippes: { pdf: wps, hand: null } } });
  for (let i = 0; i < 50 && !socks.length; i++) await D.sleep(5);
  const ws = socks[socks.length - 1];
  ws.readyState = 1; ws.onopen();
  // wie der Server: jeder Stand quittiert die bisher gesendeten Plenums-Befehle (plmAck, Paket 4.H4 A); o.plmAck = 0: ein Stand von davor
  const raw = () => ws.sent.filter((m) => m !== "ping").map((m) => JSON.parse(m));
  const state = (o = {}) => ws.onmessage({ data: JSON.stringify({ t: "state", active: true, slide: 2, pages: 5, v: 1, fileId: FILE, students: 0, beamers: 0, plmAck: Math.max(0, ...raw().map((m) => m.no || 0)), ...o }) });
  const root = document.querySelector(".presenter"), wpane = root.querySelector(".wippepane"), pane = root.querySelector(".plenumpane");
  // ohne die Felder der Quittung (Folie, Seite, Nummer)
  const sent = () => raw().map((m) => { if (m.t !== "plenum") return m; const { k, page, no, ...rest } = m; return rest; });
  return { socks, raw, pres, ws, posts, bc: chans[0], pid: (posts.find((m) => m.t === "claim") || {}).id, state, root, wpane, pane, sent, btn: (c) => pane.querySelector("." + c) };
}

test("Präsentationsansicht: Start-Nachricht mit den geltenden Wippe-/Plenums-Folien; Wippe-Folie mit kurzem Hinweis; Plenum: eintragen, Tasten im Feld blättern nicht", async () => {
  const P = await openPresenter();
  try {
    const start = P.sent().find((m) => m.t === "start");
    assert.deepEqual(start.wippeSlides.map((x) => [x.n, x.kind]), [[2, "wippe"], [3, "plenum"]], "Folie 4 ist Umfragefolie, Folie 5 Codefolie");
    P.state();
    assert.ok(P.root.classList.contains("with-wippe")); assert.ok(!P.root.classList.contains("with-plenum"));
    assert.equal(P.wpane.querySelector(".pv-title").textContent, PLT.wippeTitle);
    assert.equal(P.wpane.querySelector(".cp-q").textContent, Q);
    assert.equal(P.wpane.querySelector(".pv-msg").textContent, PLT.wippeText);
    document._setFocus(null);
    // dazwischen die Folie zum Zeigen (Paket 4.H4 D): derselbe Foliezähler, über der Folie die Frage an die Klasse
    D.press("ArrowRight");
    assert.equal(P.root.querySelector(".wzpane").hidden, false);
    assert.equal(P.root.querySelector(".stage .bm-share").hidden, false);
    assert.deepEqual(P.raw().at(-1), { t: "goto", slide: 2, wz: true });
    // ein Bildschirm: die Liste ist zugeklappt (Paket 4.H4 D); aufgeklappt sind die Einträge nach dem Kürzel benannt; das Stylesheet hebt „hidden“ nicht auf
    await D.sleep(20);
    assert.equal(P.root.querySelector(".wzpane ul").hidden, true);
    P.root.querySelector(".wz-toggle").click();
    assert.equal(P.root.querySelector(".wzpane ul").hidden, false);
    assert.match(P.root.querySelector(".wzpane ul button").textContent, /^AB \(Wippe 1\) · 1 Argument · /);
    assert.match(src("public/styles.css"), /\.presenter \.wzpane \[hidden\] \{ display: none; \}/);
    D.press("ArrowRight");
    assert.equal(P.root.querySelector(".wzpane").hidden, true);
    assert.ok(!P.root.classList.contains("with-wippe")); assert.ok(P.root.classList.contains("with-plenum"));
    assert.equal(P.pane.querySelector(".cp-q").textContent, Q);
    assert.equal(P.pane.querySelector(".cp-state").textContent, PLT.phaseCollect);
    assert.equal(P.btn("pm-rate").textContent, PLT.rateGo); assert.equal(P.btn("pm-rate").getAttribute("aria-disabled"), "true");
    assert.equal(P.btn("pm-show").hidden, true); assert.equal(P.btn("pm-clear").hidden, true);
    assert.equal(P.pane.querySelector(".pv-msg").textContent, PLT.collectText(false));
    // ohne Argument nicht bewerten lassen
    const before = P.sent().length;
    P.btn("pm-rate").click();
    assert.equal(P.pane.querySelector(".pv-msg").textContent, PLT.needArg); assert.equal(P.sent().length, before);
    // eintragen: leer → Meldung; sonst an den Server, Feld leer, Fokus bleibt
    const inPro = P.pane.querySelector("#pm-in-pro"), formPro = inPro.closest("form");
    assert.equal(P.pane.querySelector('label[for="pm-in-pro"]').textContent, PLT.inputLabel.pro);
    inPro.value = "  "; D.fire(formPro, "submit");
    assert.equal(P.pane.querySelector(".pv-msg").textContent, PLT.errors.empty); assert.equal(P.sent().length, before);
    inPro.focus();
    // Tasten im Eingabefeld gehören dem Feld: kein Blättern, kein Sitzungscode (C), kein Video (V)
    for (const k of ["n", "p", "c", "v", "t", " ", "ArrowRight", "ArrowLeft", "Backspace"]) D.press(k);
    assert.ok(P.root.classList.contains("with-plenum"), "noch auf Folie 3");
    assert.equal(P.sent().filter((m) => m.t !== "plenum").length, before, "kein Befehl außer den Plenums-Argumenten");
    inPro.value = "Schützt die Grundrechte"; D.fire(formPro, "submit");
    const add = P.sent().at(-1);
    assert.equal(add.t, "plenum"); assert.equal(add.op, "add"); assert.equal(add.side, "pro"); assert.equal(add.text, "Schützt die Grundrechte"); assert.match(add.id, /^[a-f0-9]{8}$/);
    assert.equal(inPro.value, ""); assert.equal(document.activeElement, inPro);
    assert.deepEqual($$(".pm-col.pro .pm-t", P.pane).map((x) => x.textContent), ["Schützt die Grundrechte"]);
    const inCon = P.pane.querySelector("#pm-in-contra");
    inCon.value = "Nicht gewählt"; D.fire(inCon.closest("form"), "submit");
    const idC = P.sent().at(-1).id;
    // jeder Befehl trägt Folie, Seite und Nummer; ein Stand, der älter ist als die Befehle, nimmt nichts zurück (Paket 4.H4 A)
    assert.deepEqual(P.raw().filter((m) => m.t === "plenum").map((m) => [m.k, m.no, m.page === P.raw()[0].page]), [[FILE + ":3", 1, true], [FILE + ":3", 2, true]]);
    P.state({ slide: 3, plmAck: 0, plenum: { k: FILE + ":3", n: 3, q: Q, phase: "collect", args: [{ id: add.id, side: "pro", t: "Schützt die Grundrechte" }], shown: false } });
    assert.equal($$(".pm-item", P.pane).length, 2, "noch nicht quittiert: bleibt stehen");
    // der Stand des Servers (mit denselben Argumenten): die Zeilen bleiben dieselben Elemente
    const row = P.pane.querySelector(".pm-col.pro .pm-item");
    P.state({ slide: 3, plenum: { k: FILE + ":3", n: 3, q: Q, phase: "collect", args: [{ id: add.id, side: "pro", t: "Schützt die Grundrechte" }, { id: idC, side: "contra", t: "Nicht gewählt" }], shown: false } });
    assert.equal(P.pane.querySelector(".pm-col.pro .pm-item"), row);
    assert.equal(P.btn("pm-clear").hidden, false);
    // ändern: Feld in der Zeile, Esc bricht ab (Fokus zurück auf „Ändern“), Speichern sendet edit
    const edit = row.querySelector(".pm-edit");
    assert.equal(edit.getAttribute("aria-label"), PLT.edit + ": Schützt die Grundrechte");
    edit.click();
    const ein = row.querySelector(".pm-editform input");
    assert.equal(row.querySelector(".pm-view").hidden, true); assert.equal(ein.value, "Schützt die Grundrechte"); assert.equal(document.activeElement, ein);
    D.press("Escape");
    assert.equal(row.querySelector(".pm-view").hidden, false); assert.equal(document.activeElement, edit);
    edit.click();
    row.querySelector(".pm-editform input").value = "Schützt die Grundrechte aller";
    D.fire(row.querySelector(".pm-editform"), "submit");
    assert.deepEqual(P.sent().at(-1), { t: "plenum", op: "edit", id: add.id, text: "Schützt die Grundrechte aller" });
    assert.equal(row.querySelector(".pm-t").textContent, "Schützt die Grundrechte aller");
    // Fehler des Servers: Meldung, Stand neu holen
    P.ws.onmessage({ data: JSON.stringify({ t: "plenumerr", code: "many", op: "add" }) });
    assert.equal(P.pane.querySelector(".pv-msg").textContent, PLT.errors.many);
    for (const f of ["public/presenter.js", "public/wippeview.js", "public/wippepanel.js"]) assert.ok(!/\.innerHTML\s*=/.test(src(f)), f + ": nur textContent");
  } finally { P.pres.end(false); }
});

test("Präsentationsansicht, ein Bildschirm: Bewerten freigeben, Punkte erst mit „Gruppenergebnis sichtbar machen“ (dann groß über der Folie); bewertetes Argument erst nach Rückfrage entfernen", async () => {
  const P = await openPresenter();
  try {
    const A = [{ id: "a1a1a1a1", side: "pro", t: "Schützt die Grundrechte" }, { id: "b2b2b2b2", side: "contra", t: "Nicht gewählt" }];
    P.state({ slide: 3, plenum: { k: FILE + ":3", n: 3, q: Q, phase: "collect", args: A, shown: false } });
    assert.ok(P.root.classList.contains("with-plenum"));
    const overlay = P.root.querySelector(".stage .bm-plenum");
    assert.equal(overlay.hidden, false, "ein Bildschirm: die Tabelle groß über der Folie");
    P.btn("pm-rate").click();
    assert.deepEqual(P.sent().at(-1), { t: "plenum", op: "phase", phase: "rate" });
    assert.equal(P.btn("pm-rate").textContent, PLT.rateBack); assert.equal(P.btn("pm-show").hidden, false); assert.equal(P.btn("pm-show").textContent, PLT.showOn);
    assert.equal(P.pane.querySelector(".pv-msg").textContent, PLT.rateText(false));
    P.state({ slide: 3, plenum: { k: FILE + ":3", n: 3, q: Q, phase: "rate", args: A, shown: false, res: [{ id: "a1a1a1a1", s: 5, c: 2 }, { id: "b2b2b2b2", s: -1, c: 1 }], voters: 2 } });
    assert.equal(P.pane.querySelector(".cp-count").textContent, PLT.voters(2));
    assert.ok($$(".pm-pts", P.pane).every((x) => x.hidden && x.textContent === ""), "dieser Bildschirm ist für die Klasse zu sehen: noch keine Punkte");
    assert.equal(overlay.querySelector(".plenum-res"), null);
    P.btn("pm-show").click();
    assert.deepEqual(P.sent().at(-1), { t: "plenum", op: "show", on: true });
    assert.equal(P.btn("pm-show").textContent, PLT.showOff); assert.ok(P.btn("pm-show").classList.contains("on"));
    assert.equal(P.pane.querySelector(".cp-state").textContent, PLT.phaseShown);
    assert.deepEqual($$(".pm-pts", P.pane).map((x) => x.textContent), [W.pointsText(5, 2), W.pointsText(-1, 1)]);
    assert.deepEqual($$(".plenum-res-t", overlay).map((x) => x.textContent), ["Schützt die Grundrechte", "Nicht gewählt"], "das Gruppenergebnis groß über der Folie");
    // hin und her geblättert: der letzte Stand bleibt stehen, auch wenn inzwischen ein Stand zu einer anderen Folie kommt (Paket 4.H4 A)
    document._setFocus(null);
    D.press("ArrowRight"); P.state({ slide: 4 }); D.press("ArrowLeft");
    assert.equal($$(".pm-item", P.pane).length, 2);
    // ein Befehl in einer schon toten Verbindung: die neue Verbindung bekommt ihn noch einmal
    const spaet = P.pane.querySelector("#pm-in-contra");
    spaet.value = "Spät"; D.fire(spaet.closest("form"), "submit");
    P.ws.onclose();
    for (let i = 0; i < 300 && P.socks.length < 2; i++) await D.sleep(10);
    const ws2 = P.socks.at(-1); ws2.readyState = 1; ws2.onopen();
    assert.deepEqual(ws2.sent.map((m) => JSON.parse(m)).filter((m) => m.t === "plenum").map((m) => m.op), ["add"], "nur das noch nicht Quittierte");
    P.ws.send = (m) => ws2.send(m); P.ws.sent = ws2.sent;
    // ein bewertetes Argument: erst „Wirklich entfernen?“
    const del = P.pane.querySelector(".pm-col.pro .pm-del"), n0 = P.sent().length;
    del.click();
    assert.equal(P.sent().length, n0); assert.equal(P.pane.querySelector(".pm-col.pro .pm-del").textContent, PLT.removeSure);
    P.pane.querySelector(".pm-col.pro .pm-del").click();
    assert.deepEqual(P.sent().at(-1), { t: "plenum", op: "del", id: "a1a1a1a1" });
    assert.equal($$(".pm-col.pro .pm-item", P.pane).length, 0);
    // Tabelle leeren: zweimal
    P.btn("pm-clear").click();
    assert.equal(P.btn("pm-clear").textContent, PLT.clearSure); assert.equal(P.pane.querySelector(".pv-msg").textContent, PLT.clearText);
    P.btn("pm-clear").click();
    assert.deepEqual(P.sent().at(-1), { t: "plenum", op: "clear" });
    assert.equal($$(".pm-item", P.pane).length, 0); assert.equal(P.btn("pm-rate").textContent, PLT.rateGo);
    // Folie weiter: das Feld und die Fläche über der Folie verschwinden
    document._setFocus(null);
    D.press("ArrowRight");
    assert.ok(!P.root.classList.contains("with-plenum")); assert.equal(overlay.hidden, true);
  } finally { P.pres.end(false); }
});

test("Präsentationsansicht, Beamerfenster: die Punkte stehen hier, das Beamerfenster bekommt sie erst mit „Gruppenergebnis sichtbar machen“", async () => {
  const P = await openPresenter();
  try {
    P.bc.onmessage({ data: { t: "following", bid: "beamer1", id: P.pid, vis: true } });
    const A = [{ id: "a1a1a1a1", side: "pro", t: "Schützt die Grundrechte" }];
    P.state({ slide: 3, plenum: { k: FILE + ":3", n: 3, q: Q, phase: "rate", args: A, shown: false, res: [{ id: "a1a1a1a1", s: 5, c: 2 }], voters: 2 } });
    assert.equal(P.root.querySelector(".stage .bm-plenum").hidden, true, "getrennter Beamer: nicht über der eigenen Folie");
    assert.equal(P.pane.querySelector(".pm-pts").textContent, W.pointsText(5, 2), "die Punkte hier (nur die Lehrkraft sieht diesen Bildschirm)");
    assert.equal(P.pane.querySelector(".pv-msg").textContent, PLT.rateText(true));
    const wire = () => P.posts.filter((m) => (m.t === "plenum" || m.t === "show") && "plenum" in m).at(-1).plenum;
    assert.equal(wire().shown, false); assert.equal(wire().res, undefined, "ohne Freigabe keine Punkte an das Beamerfenster"); assert.equal(wire().voters, undefined);
    assert.deepEqual(wire().args, A);
    P.btn("pm-show").click();
    assert.equal(wire().shown, true); assert.deepEqual(wire().res, [{ id: "a1a1a1a1", s: 5, c: 2 }]); assert.equal(wire().voters, 2);
  } finally { P.pres.end(false); }
});

test("keine Fehler in Ereignis-Handlern (Klicks, Tasten, Formulare) in den Tests oben", () => {
  assert.deepEqual(globalThis.__domErrors, []);
});
