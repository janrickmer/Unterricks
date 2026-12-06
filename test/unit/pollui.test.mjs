// Nachtrag 46: Anzeige der anonymen Umfrage (public/pollview.js) und das Feld „Umfragefolien“ der Sitzungsseite (public/pollpanel.js) – Abstimmen bei den
// Schüler:innen, „Abstimmungsergebnis“ (aufklappbar), Beamer (nur die Zahl bzw. nach dem Zeigen die Verteilung), eine Zeile des Formulars lesen.
// Den Ablauf im Browser prüft E2E (polls.mjs). Frei erfundene Inhalte.
import test from "node:test";
import assert from "node:assert/strict";
const { installDom } = await import("./fake-dom.mjs");
const D = installDom({ hash: "#/" });
const V = await import("../../public/pollview.js");
const P = await import("../../public/polls.js");
const { readPollRow, pollsSummary, POLLS_HINT } = await import("../../public/pollpanel.js");
const { store } = await import("../../public/ui.js");
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const K = "0123456789abcdef:2", Q = "Soll das Wahlalter auf 16 sinken?", OPTS = ["Ja", "Nein", "Unentschieden"];
const mount = (el) => { const app = document.getElementById("app"); while (app.firstChild) app.firstChild.remove(); app.append(el); };
const tick = () => D.sleep(0);

test("Balken: je Antwort Text und „Zahl · Prozent“ als Text; die meistgewählte ist hervorgehoben", () => {
  const ul = V.pollBars(OPTS, [3, 1, 0]);
  assert.deepEqual($$("li.pollbar", ul).map((li) => [li.querySelector(".pb-text").textContent, li.querySelector(".pb-num").textContent, li.classList.contains("lead")]),
    [["Ja", "3 · 75 %", true], ["Nein", "1 · 25 %", false], ["Unentschieden", "0 · 0 %", false]]);
  assert.ok($$(".pb-track", ul).every((t) => t.getAttribute("aria-hidden") === "true"), "der Balken selbst ist Zierde – die Zahl steht daneben");
  assert.ok(!$$("li.pollbar", V.pollBars(OPTS, [0, 0, 0])).some((li) => li.classList.contains("lead")), "ohne Stimmen keine Hervorhebung");
});

test("Schüler:in: Auswahl mit Optionsfeldern, ohne Auswahl eine Meldung, nach der Stimme „gezählt“ (gemerkt), beendet → Hinweis auf „Abstimmungsergebnis“", async () => {
  store.del("u.poll." + K);
  const sent = [];
  const sp = V.studentPoll({ vote: async (k, choice) => { sent.push([k, choice]); } });
  mount(sp.el);
  sp.set(null);
  assert.equal(sp.el.textContent, "", "ohne Umfragefolie nichts");
  sp.set({ k: K, n: 2, q: Q, options: OPTS, open: true });
  const sec = sp.el.querySelector("section.pollbox");
  assert.equal(sec.querySelector("h2").textContent, "Umfrage"); assert.equal(sec.querySelector(".poll-q").textContent, Q);
  assert.deepEqual($$('input[type="radio"]', sec).map((i) => i.getAttribute("name")), ["poll-choice", "poll-choice", "poll-choice"]);
  assert.deepEqual($$("label.poll-opt", sec).map((l) => l.textContent), OPTS);
  assert.equal(sec.querySelector("fieldset").getAttribute("aria-labelledby"), "poll-q");
  assert.equal(sec.querySelector("#poll-hint").textContent, P.POLL_STUDENT.hint);
  assert.equal(sp.open, true);
  assert.equal(sp.el.querySelector('p.sr-only[role="status"]').textContent, "Umfrage: " + Q + " – du kannst jetzt unter der Präsentation abstimmen.", "angesagt (das Feld erscheint ohne Fokuswechsel)");
  // ohne Auswahl
  D.fire(sec.querySelector("form"), "submit");
  await tick();
  assert.equal(sec.querySelector("#poll-err").textContent, P.POLL_STUDENT.pick); assert.deepEqual(sent, []);
  // derselbe Stand noch einmal: nichts wird neu gezeichnet (die Auswahl bliebe sonst nicht)
  D.userClick($$('input[type="radio"]', sec)[1]);
  sp.set({ k: K, n: 2, q: Q, options: OPTS, open: true });
  assert.equal(sp.el.querySelector("section.pollbox"), sec);
  D.fire(sec.querySelector("form"), "submit");
  await tick(); await tick();
  assert.deepEqual(sent, [[K, 1]]);
  assert.equal(sp.el.querySelector(".poll-state").textContent, P.POLL_STUDENT.done);
  assert.equal(sp.el.querySelector("form"), null, "kein zweites Abstimmen");
  assert.equal(store.get("u.poll." + K), "1"); assert.equal(sp.open, false);
  // beendet
  sp.set({ k: K, n: 2, q: Q, options: OPTS, open: false });
  assert.equal(sp.el.querySelector(".poll-state").textContent, P.POLL_STUDENT.closed);
  // Zahlen aus einer (falschen) Nachricht erscheinen hier nie
  sp.set({ k: K, n: 2, q: Q, options: OPTS, open: false, counts: [9, 9, 9], total: 27 });
  assert.ok(!/\b9\b|27/.test(sp.el.textContent));
  // von der Lehrkraft neu geöffnet (r): dasselbe Gerät darf wieder einmal
  sp.set({ k: K, n: 2, q: Q, options: OPTS, open: true });
  assert.equal(sp.el.querySelector("form"), null, "ohne Neuöffnen bleibt es bei „gezählt“");
  sp.set({ k: K, n: 2, q: Q, options: OPTS, open: true, r: 1800000000000 });
  assert.ok(sp.el.querySelector("form"), "neu geöffnet: wieder das Formular"); assert.equal(sp.open, true);
  sp.set(null);
  assert.equal(sp.el.textContent, "");
});

test("Schüler:in: lehnt der Server ab – schon abgestimmt → wie gezählt; nicht geöffnet → Meldung, das Formular bleibt", async () => {
  store.del("u.poll." + K);
  let mode = "not_open";
  const sp = V.studentPoll({ vote: async () => { const e = new Error(mode === "voted" ? P.POLL_ERRORS.voted : P.POLL_ERRORS.not_open); e.code = "poll_" + mode; throw e; } });
  mount(sp.el);
  sp.set({ k: K, n: 2, q: Q, options: OPTS, open: true });
  D.userClick($$('input[type="radio"]', sp.el)[0]);
  D.fire(sp.el.querySelector("form"), "submit");
  await tick(); await tick();
  assert.equal(sp.el.querySelector("#poll-err").textContent, P.POLL_ERRORS.not_open);
  assert.ok(sp.el.querySelector("form"), "das Formular bleibt"); assert.equal(store.get("u.poll." + K), null);
  mode = "voted";
  D.fire(sp.el.querySelector("form"), "submit");
  await tick(); await tick();
  assert.equal(sp.el.querySelector("form"), null); assert.equal(store.get("u.poll." + K), "1");
  store.del("u.poll." + K);
});

test("„Abstimmungsergebnis“: leer ohne Ergebnis; je Umfrage ein aufklappbares Feld (zunächst zu) mit Frage, Zahl der Antworten und Balken; aufgeklappt bleibt beim Neuladen", () => {
  const r = V.pollResults();
  mount(r.el);
  r.update([]);
  assert.equal(r.el.textContent, "");
  const one = { id: "2-5000", q: Q, options: OPTS, counts: [3, 1, 0], total: 4 };
  r.update([one]);
  const sec = r.el.querySelector("section.pollresbox");
  assert.equal(sec.querySelector("h2").textContent, "Abstimmungsergebnis"); assert.equal(sec.getAttribute("aria-labelledby"), "polls-sh");
  const d = sec.querySelector("details.pollres");
  assert.ok(!d.open, "zunächst zugeklappt");
  assert.equal(d.querySelector("summary .pr-q").textContent, Q); assert.equal(d.querySelector("summary .pr-n").textContent, "4 Antworten");
  assert.deepEqual($$(".pb-num", d).map((x) => x.textContent), ["3 · 75 %", "1 · 25 %", "0 · 0 %"]);
  const live = r.el.querySelector('p.sr-only[role="status"]');
  assert.match(live.textContent, /Neues Abstimmungsergebnis: „Soll das Wahlalter auf 16 sinken\?“/, "angesagt, weil es bei offener Seite dazukam");
  assert.equal(sec.querySelector('[role="status"]'), null, "die Live-Region bleibt stehen (außerhalb des neu gezeichneten Bereichs)");
  // dieselben Daten: nichts neu gezeichnet
  r.update([{ ...one }]);
  assert.equal(r.el.querySelector("details.pollres"), d);
  // aufgeklappt, dann kommt ein zweites Ergebnis dazu: das erste bleibt offen, das neue ist zu
  d.open = true; D.fire(d, "toggle");
  r.update([one, { id: "4-9000", q: "Zweite Frage?", options: ["a", "b"], counts: [1, 1], total: 2 }]);
  const ds = $$("details.pollres", r.el);
  assert.deepEqual(ds.map((x) => !!x.open), [true, false]);
  assert.equal(r.el.querySelector('p.sr-only[role="status"]'), live);
  assert.match(live.textContent, /^Neues Abstimmungsergebnis: „Zweite Frage\?“\.$/, "angesagt wird nur das neue");
  r.update(null);
  assert.equal(r.el.textContent, "", "Ergebnis gelöscht: der Bereich verschwindet");
  // Ergebnisse, die beim Öffnen der Seite schon da sind, werden nicht als „neu“ angesagt
  const r2 = V.pollResults();
  r2.update([one]);
  assert.equal(r2.el.querySelector('p.sr-only[role="status"]').textContent, "");
});

test("Beamer: ohne Freigabe nur „Umfrage · n Antworten“, mit „Ergebnis am Beamer zeigen“ die Verteilung; ohne Umfrage verborgen", () => {
  const b = V.beamerPoll();
  mount(b.el);
  assert.equal(b.el.hidden, true);
  b.set({ k: K, n: 2, q: Q, options: OPTS, open: true, total: 12, shown: false });
  assert.equal(b.el.hidden, false); assert.equal(b.el.textContent, "Umfrage · 12 Antworten");
  assert.equal(b.el.querySelector(".pollbars"), null, "keine Verteilung");
  // Zahlen ohne Freigabe (dürfte der Server nie schicken) werden trotzdem nicht gezeigt
  b.set({ k: K, n: 2, q: Q, options: OPTS, open: true, total: 12, shown: false, counts: [7, 4, 1] });
  assert.equal(b.el.querySelector(".pollbars"), null);
  b.set({ k: K, n: 2, q: Q, options: OPTS, open: false, total: 12, shown: true, counts: [7, 4, 1] });
  assert.ok(b.el.classList.contains("shown"));
  assert.equal(b.el.querySelector(".bmp-q").textContent, Q);
  assert.deepEqual($$(".pb-num", b.el).map((x) => x.textContent), ["7 · 59 %", "4 · 33 %", "1 · 8 %"]);
  assert.equal(b.el.querySelector(".bmp-n").textContent, "12 Antworten · Abstimmung beendet");
  b.set(null);
  assert.equal(b.el.hidden, true); assert.equal(b.el.textContent, "");
});

test("Umfragefolie aus dem Formular: Folie, Frage, Antworten je Zeile – Meldungen sagen, was fehlt, und nennen das Feld", () => {
  assert.deepEqual(readPollRow({ slide: "3", q: "  Bist   du dafür? ", options: " Ja \n\nNein\n  Weiß nicht " }, 1), { v: { n: 3, q: "Bist du dafür?", options: ["Ja", "Nein", "Weiß nicht"] } });
  const err = (row, field, re) => { const r = readPollRow({ slide: "2", q: "Frage?", options: "a\nb", ...row }, 4); assert.equal(r.field, field, JSON.stringify(row)); assert.match(r.error, re); };
  err({ slide: "" }, "sel", /^Umfrage 4: Bitte eine Folie wählen\.$/);
  err({ q: "  " }, "q", /^Umfrage 4: Bitte die Frage eingeben\.$/);
  err({ q: "x".repeat(P.POLL_LIMITS.question + 1) }, "q", /Die Frage ist zu lang/);
  err({ options: "nur eine" }, "opts", /mindestens 2 Antworten/);
  err({ options: "1\n2\n3\n4\n5\n6\n7" }, "opts", /Höchstens 6 Antworten/);
  err({ options: "Ja\nja" }, "opts", /Zwei Antworten sind gleich/);
  err({ options: "a | b\nc" }, "opts", /keinen senkrechten Strich/);
  // kopierter Text: zusammengesetzte Umlaute (NFD) und weiche Trennstriche werden bereinigt statt abgelehnt
  assert.deepEqual(readPollRow({ slide: "2", q: "Wa\u0308hlen ab 16?", options: "Da\u00ADfür\nDagegen" }, 1), { v: { n: 2, q: "Wählen ab 16?", options: ["Dafür", "Dagegen"] } });
  err({ options: "x".repeat(P.POLL_LIMITS.option + 1) + "\nb" }, "opts", /Eine Antwort ist zu lang/);
});

test("Kopf des Feldes: woher die Umfragefolien kommen; der Hinweis nennt Anonymität, einmal je Gerät und die 2 Minuten", () => {
  const s = { n: 2, q: Q, options: OPTS };
  assert.equal(pollsSummary({ polls: { pdf: [s, { ...s, n: 5 }], hand: null } }), "aus der PDF: Folien 2, 5");
  assert.equal(pollsSummary({ polls: { pdf: null, hand: [{ ...s, n: 4 }] } }), "von Ihnen festgelegt: Folie 4");
  assert.equal(pollsSummary({ polls: { pdf: [s], hand: [] } }), "keine (von Ihnen festgelegt)");
  assert.equal(pollsSummary({ polls: { pdf: null, hand: null } }), "keine");
  assert.ok(POLLS_HINT.includes("anonym") && POLLS_HINT.includes("je Gerät einmal") && POLLS_HINT.includes("2 Minuten nach der ersten Antwort") && POLLS_HINT.includes("„Abstimmungsergebnis“"));
});

/* ---------- Nachtrag 66, Änderung 1: Ergebnis vorzeitig für alle sichtbar ---------- */
test("Nachtrag 66 – Schüler:in: „Zwischenstand“ unter dem Formular, sobald die Lehrkraft das Ergebnis für alle zeigt; neue Zahlen ändern nur ihn (Auswahl und Fokus bleiben); nach der Stimme und nach dem Ende weiter", async () => {
  store.del("u.poll." + K);
  const sent = [];
  const sp = V.studentPoll({ vote: async (k, choice) => { sent.push([k, choice]); } });
  mount(sp.el);
  const base = { k: K, n: 2, q: Q, options: OPTS, open: true };
  sp.set(base);
  const sec = sp.el.querySelector("section.pollbox"), live = sp.el.querySelector(".poll-live");
  assert.ok(live && live.hidden, "ohne „für alle“ kein Zwischenstand");
  // Zahlen ohne forAll (dürfte der Server nie schicken) erscheinen nie
  sp.set({ ...base, total: 3, counts: [2, 1, 0] });
  assert.ok(sp.el.querySelector(".poll-live").hidden); assert.equal(sp.el.querySelector(".pollbars"), null);
  // eine Antwort gewählt, Fokus auf dem Optionsfeld – dann schaltet die Lehrkraft das Ergebnis für alle sichtbar
  const r1 = $$('input[type="radio"]', sec)[1];
  D.userClick(r1); r1.focus();
  sp.set({ ...base, forAll: true, total: 3, counts: [2, 1, 0] });
  assert.equal(sp.el.querySelector("section.pollbox"), sec, "das Formular bleibt stehen");
  assert.equal(document.activeElement, r1, "der Fokus bleibt"); assert.ok(r1.checked, "die Auswahl bleibt");
  const lv = sp.el.querySelector(".poll-live");
  assert.ok(!lv.hidden); assert.equal(lv.getAttribute("aria-labelledby"), "poll-live-h");
  assert.equal(lv.querySelector("h3").textContent, P.POLL_STUDENT.liveH);
  assert.equal(lv.querySelector(".poll-live-note").textContent, P.POLL_STUDENT.liveNote);
  assert.deepEqual($$(".pb-num", lv).map((x) => x.textContent), ["2 · 67 %", "1 · 33 %", "0 · 0 %"]);
  assert.equal(lv.querySelector(".poll-live-n").textContent, "3 Antworten");
  assert.equal(sec.lastElementChild, lv, "unter dem Formular – zuerst abstimmen, dann der Zwischenstand"); assert.equal(sec.querySelector("form").nextElementSibling, lv);
  assert.equal(sp.el.querySelector('p.sr-only[role="status"]').textContent, P.POLL_STUDENT.liveSay, "einmal angesagt");
  // eine weitere Stimme: die Balken wachsen, angesagt wird nichts Neues
  sp.set({ ...base, forAll: true, total: 4, counts: [2, 2, 0] });
  assert.equal(sp.el.querySelector("section.pollbox"), sec); assert.equal(document.activeElement, r1);
  assert.deepEqual($$(".pollbox .pb-num", sp.el).map((x) => x.textContent), ["2 · 50 %", "2 · 50 %", "0 · 0 %"]);
  assert.equal(sp.el.querySelector(".poll-live-n").textContent, "4 Antworten");
  // abstimmen geht weiter
  D.fire(sec.querySelector("form"), "submit");
  await tick(); await tick();
  assert.deepEqual(sent, [[K, 1]]);
  assert.equal(sp.el.querySelector(".poll-state").textContent, P.POLL_STUDENT.done);
  assert.ok(!sp.el.querySelector(".poll-live").hidden, "nach der eigenen Stimme: der Zwischenstand bleibt");
  assert.deepEqual($$(".pollbox .pb-num", sp.el).map((x) => x.textContent), ["2 · 50 %", "2 · 50 %", "0 · 0 %"]);
  sp.set({ ...base, forAll: true, total: 5, counts: [2, 3, 0] });
  assert.equal(sp.el.querySelector(".poll-live-n").textContent, "5 Antworten");
  // beendet: „Ergebnis“ ohne den Satz zum Wachsen
  sp.set({ ...base, open: false, forAll: true, total: 5, counts: [2, 3, 0] });
  assert.equal(sp.el.querySelector(".poll-state").textContent, P.POLL_STUDENT.closed);
  assert.equal(sp.el.querySelector(".poll-live h3").textContent, P.POLL_STUDENT.endH);
  assert.equal(sp.el.querySelector(".poll-live-note"), null);
  // wieder verborgen
  sp.set({ ...base, open: false });
  assert.ok(sp.el.querySelector(".poll-live").hidden); assert.equal(sp.el.querySelector(".pollbars"), null);
  assert.ok(!/\b(Sie|Ihre)\b/.test(P.POLL_STUDENT.liveNote + P.POLL_STUDENT.liveSay), "Schüler:innen werden geduzt");
  store.del("u.poll." + K);
});

test("Nachtrag 66 – Beamer: vorzeitig gezeigt steht unter den Balken „… · Abstimmung läuft“", () => {
  const b = V.beamerPoll();
  mount(b.el);
  b.set({ k: K, n: 2, q: Q, options: OPTS, open: true, total: 3, shown: true, forAll: true, counts: [2, 1, 0] });
  assert.ok(b.el.classList.contains("shown"));
  assert.deepEqual($$(".pb-num", b.el).map((x) => x.textContent), ["2 · 67 %", "1 · 33 %", "0 · 0 %"]);
  assert.equal(b.el.querySelector(".bmp-n").textContent, "3 Antworten · Abstimmung läuft");
  b.set({ k: K, n: 2, q: Q, options: OPTS, open: true, total: 4, shown: true, forAll: true, counts: [2, 2, 0] });
  assert.equal(b.el.querySelector(".bmp-n").textContent, "4 Antworten · Abstimmung läuft", "wächst live");
});

/* Präsentationsansicht der Lehrkraft (presenter.js): derselbe Knopf heißt während der Abstimmung „Ergebnis schon jetzt für alle zeigen“ */
const NativeResponse = globalThis.Response;
const FILE = "0123456789abcdef";
async function openPresenter() {
  const socks = [], posts = [];
  globalThis.WebSocket = class { constructor(u) { this.url = u; this.readyState = 0; this.sent = []; socks.push(this); } send(m) { this.sent.push(m); } close() { this.readyState = 3; } };
  globalThis.Image = class { set src(v) { this._s = v; } get src() { return this._s || ""; } };
  globalThis.fetch = async () => new NativeResponse(JSON.stringify({ ok: true, url: "/api/live/l1?r=teacher&u=t&e=1&s=x" }), { headers: { "Content-Type": "application/json" } });
  const chans = [];
  globalThis.BroadcastChannel = class { constructor() { chans.push(this); } postMessage(m) { posts.push(structuredClone(m)); } close() {} };
  const { startPresenter } = await import("../../public/presenter.js");
  const pres = await startPresenter({ lessonId: "l1", file: { id: FILE }, token: "t", code: "K7QM4X", title: "Wahlen",
    slides: { urls: ["/f/1", "/f/2", "/f/3"], pages: 3, codeSlides: [], notes: [], polls: { pdf: [{ n: 2, q: Q, options: OPTS }], hand: null }, collects: { pdf: null, hand: null } } });
  for (let i = 0; i < 50 && !socks.length; i++) await D.sleep(5);
  const ws = socks[socks.length - 1];
  ws.readyState = 1; ws.onopen();
  const state = (o = {}) => ws.onmessage({ data: JSON.stringify({ t: "state", active: true, slide: 2, pages: 3, v: 1, fileId: FILE, students: 0, beamers: 0, ...o }) });
  const pane = document.querySelector(".presenter .pollpane");
  const sent = () => ws.sent.filter((m) => m !== "ping").map((m) => JSON.parse(m));
  return { pres, state, pane, btn: () => pane.querySelector(".pp-show"), msg: () => pane.querySelector(".pv-msg").textContent, sent, posts, bc: chans[0], pid: () => (posts.find((m) => m.t === "claim") || {}).id };
}
const tmsg = (o = {}) => ({ k: FILE + ":2", n: 2, q: Q, options: OPTS, open: true, total: 3, shown: false, counts: [2, 1, 0], left: 90000, ...o });

test("Nachtrag 66 – Präsentationsansicht: solange abgestimmt wird „Ergebnis schon jetzt für alle zeigen“ (op „all“, kein aria-disabled mehr); danach wie bisher „Ergebnis zeigen“", async () => {
  const T = await openPresenter();
  try {
    T.state({ poll: tmsg() });
    const btn = T.btn();
    assert.equal(btn.textContent, P.POLL_ALL_ON); assert.equal(btn.getAttribute("aria-pressed"), "false"); assert.equal(btn.getAttribute("aria-disabled"), null);
    assert.equal(T.pane.querySelector(".pollbars"), null, "ein Bildschirm (gespiegelt): noch keine Verteilung");
    assert.ok(T.msg().includes("Mit „" + P.POLL_ALL_ON + "“ sehen alle die Verteilung schon vorher – die Abstimmung läuft dann weiter."));
    assert.ok(T.msg().includes("dieser Bildschirm ist für die Klasse mit zu sehen"));
    btn.focus(); btn.click();
    assert.deepEqual(T.sent().at(-1), { t: "poll", op: "all", on: true });
    assert.equal(btn.textContent, P.POLL_ALL_OFF); assert.equal(btn.getAttribute("aria-pressed"), "true"); assert.equal(document.activeElement, btn);
    assert.deepEqual($$(".pollpane .pb-num").map((x) => x.textContent), ["2 · 67 %", "1 · 33 %", "0 · 0 %"], "jetzt mit Verteilung (die Klasse sieht sie ohnehin)");
    assert.equal(T.msg(), P.pollAllText(false));
    // der Server bestätigt; eine weitere Stimme
    T.state({ poll: tmsg({ shown: true, forAll: true, total: 4, counts: [2, 2, 0] }) });
    assert.equal(btn.textContent, P.POLL_ALL_OFF);
    assert.deepEqual($$(".pollpane .pb-num").map((x) => x.textContent), ["2 · 50 %", "2 · 50 %", "0 · 0 %"]);
    // verbergen
    btn.click();
    assert.deepEqual(T.sent().at(-1), { t: "poll", op: "all", on: false });
    assert.equal(btn.textContent, P.POLL_ALL_ON); assert.equal(T.pane.querySelector(".pollbars"), null);
    // wieder an – dann endet die Abstimmung: derselbe Knopf (Fokus bleibt) heißt jetzt „Ergebnis ausblenden“ (das Ergebnis steht ja noch)
    btn.click();
    T.state({ poll: tmsg({ open: false, left: 0, shown: true, forAll: true, total: 4, counts: [2, 2, 0] }) });
    assert.equal(T.btn(), btn); assert.equal(document.activeElement, btn);
    assert.equal(btn.textContent, "Ergebnis ausblenden"); assert.equal(btn.getAttribute("aria-pressed"), "true");
    btn.click();
    assert.deepEqual(T.sent().at(-1), { t: "poll", op: "show", on: false });
    assert.equal(btn.textContent, "Ergebnis zeigen");
    btn.click();
    assert.deepEqual(T.sent().at(-1), { t: "poll", op: "show", on: true }, "nach dem Ende wie bisher „Ergebnis am Beamer zeigen“");
  } finally { T.pres.end(false); }
});

test("Nachtrag 66 – Präsentationsansicht mit Beamerfenster: „für alle“ schickt dem Beamerfenster die Verteilung; die Statuszeile nennt Beamer und Schüler:innen", async () => {
  const T = await openPresenter();
  try {
    T.bc.onmessage({ data: { t: "following", bid: "beamer1", id: T.pid(), vis: true } });
    T.state({ poll: tmsg() });
    const wire = () => T.posts.filter((m) => m.t === "poll" || m.t === "show").at(-1).poll;
    assert.equal(wire().shown, false); assert.equal(wire().counts, undefined, "vorher: am Beamer nur die Zahl");
    assert.ok(T.msg().includes("und Sie können es am Beamer zeigen."));
    T.btn().click();
    assert.deepEqual([wire().shown, wire().counts], [true, [2, 1, 0]]);
    assert.equal(T.msg(), P.pollAllText(true));
  } finally { T.pres.end(false); }
});
