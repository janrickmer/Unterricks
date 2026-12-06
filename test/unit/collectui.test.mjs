// Nachtrag 54: Anzeige von Wortwolke und Textbündel (public/collectview.js) im Browser-Ersatz (fake-dom.mjs) – die Wolke (gleich häufig = gleich groß,
// häufiger = größer, Zahl als Text für Screenreader), die Karten des Textbündels, die Eingabe der Schüler:innen (offen, gesperrt, beendet, Höchstzahl je Gerät,
// doppelte Begriffe werden gar nicht erst gesendet, Fehler des Servers, Fokus), die Ergebnisse ganz unten (Wortwolke vor Textbündel, Textbündel aufklappbar), der
// Beamer (Plakette bzw. die Einträge groß) und das Feld in der Präsentationsansicht der Lehrkraft (Befehle an den Server, Prüfliste, Beamerfenster nie mit
// ausgeblendeten Einträgen). Den Ablauf mit dem Server prüft test/unit/collects.test.mjs. Frei erfundene Inhalte.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
const { installDom, stubs } = await import("./fake-dom.mjs");
register(stubs);   // public/beamer.js braucht render/onLeave aus app.js (Attrappe)
const D = installDom({ hash: "#/" });
const V = await import("../../public/collectview.js");
const C = await import("../../public/collects.js");
const { store } = await import("../../public/ui.js");
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const K = "0123456789abcdef:2", Q = "Was fällt dir zum Begriff Demokratie ein?", QT = "Was nimmst du aus der heutigen Stunde mit?";
const mount = (el) => { const app = document.getElementById("app"); while (app.firstChild) app.firstChild.remove(); app.append(el); };
const tick = async (n = 3) => { for (let i = 0; i < n; i++) await D.sleep(0); };
const src = (f) => readFileSync(new URL("../../" + f, import.meta.url), "utf8");
const apiErr = (code, msg) => Object.assign(new Error(msg), { code: "collect_" + code });

test("Wortwolke: gleich häufig genannte Begriffe gleich groß, häufigere größer; die Zahl steht als Text für Screenreader dabei; ohne Begriffe ein Hinweis", () => {
  const items = [{ t: "Freiheit", c: 3 }, { t: "Wahlen", c: 3 }, { t: "Parteien", c: 2 }, { t: "Rechtsstaat", c: 1 }, { t: "Presse", c: 1 }];
  const ul = V.cloudDom(items, { label: Q });
  assert.equal(ul.tagName, "UL"); assert.ok(ul.classList.contains("cloud")); assert.ok(!ul.classList.contains("big"));
  assert.equal(ul.getAttribute("aria-label"), "Wortwolke: " + Q);
  const lis = $$("li.cloud-w", ul), size = (t) => Number(lis.find((li) => li.querySelector(".cw-t").textContent === t).style["--s"]);
  assert.equal(lis.length, 5);
  assert.equal(size("Freiheit"), size("Wahlen"), "gleich häufig → gleich groß");
  assert.equal(size("Rechtsstaat"), size("Presse"));
  assert.ok(size("Freiheit") > size("Parteien") && size("Parteien") > size("Rechtsstaat"), "häufiger → größer");
  assert.deepEqual(lis.map((li) => li.textContent), lis.map((li) => li.querySelector(".cw-t").textContent + " (" + li.dataset.c + "-mal)"));
  assert.ok(lis.every((li) => li.querySelector(".sr-only").textContent === " " + V.timesText(Number(li.dataset.c))), "Zahl als Text, nicht nur als Größe");
  // Reihenfolge wie cloudOrder: die größten in der Mitte
  assert.deepEqual(lis.map((li) => li.querySelector(".cw-t").textContent), C.cloudOrder(C.cloudSizes(items)).map((x) => x.t));
  // die Farbe hängt am Begriff selbst (nicht an der Stelle): kommt ein Begriff dazu, behält jeder seine Farbe
  const color = (ul2, t) => $$("li.cloud-w", ul2).find((li) => li.querySelector(".cw-t").textContent === t).className.split(" ").find((c) => /^cw-\d$/.test(c));
  const ul2 = V.cloudDom([...items, { t: "Gewaltenteilung", c: 5 }], { big: true });
  for (const x of items) assert.equal(color(ul2, x.t), color(ul, x.t), x.t);
  assert.ok(ul2.classList.contains("big"));
  assert.equal(ul2.getAttribute("aria-label"), null);
  const empty = V.cloudDom([]);
  assert.equal(empty.tagName, "P"); assert.ok(empty.classList.contains("muted") && empty.classList.contains("small")); assert.equal(empty.textContent, "Noch keine Begriffe.");
  assert.equal(V.cloudDom([{ t: "Nur einer", c: 1 }]).querySelector("li").style["--s"], String(C.cloudSizes([{ t: "Nur einer", c: 1 }])[0].size), "eine Häufigkeit: die Mitte");
});

test("Textbündel: je Text eine Karte, Zeilenumbrüche bleiben im Text; ohne Texte ein Hinweis", () => {
  const ul = V.textsDom([{ id: "a1b2c3d4", t: "Gewaltenteilung schützt.\nUnd die Presse auch." }, { t: "Wählen ist wichtig." }], { big: true });
  assert.ok(ul.classList.contains("textcards") && ul.classList.contains("big"));
  assert.deepEqual($$("li.textcard", ul).map((li) => li.textContent), ["Gewaltenteilung schützt.\nUnd die Presse auch.", "Wählen ist wichtig."]);
  const css = src("public/styles.css");
  assert.match(css, /\.textcard \{[^}]*white-space: pre-line/, "Zeilenumbrüche sichtbar");
  assert.match(css, /\.cloud \.cloud-w \{[^}]*font-size: calc\(var\(--s, 1\) \* 1em\)/, "Schriftgröße aus --s");
  assert.equal(V.textsDom([]).textContent, "Noch keine Texte.");
});

test("Schüler:in, Wortwolke: Begriffe einzeln schicken – leer und zu lang mit Meldung, doppelte Begriffe gar nicht erst senden, Höchstzahl je Gerät, Fokus bleibt im Feld", async () => {
  store.del("u.collect." + K);
  const sent = [], changes = [];
  const sc = V.studentCollect({ send: async (k, text) => { sent.push([k, text]); return { ok: true, used: sent.length, max: 2 }; }, onChange: () => changes.push(sc.open) });
  mount(sc.el);
  sc.set(null);
  assert.equal(sc.el.textContent, "", "ohne Sammelfolie nichts"); assert.equal(sc.open, false); assert.equal(sc.kind, null);
  sc.set({ k: K, n: 2, kind: "cloud", q: Q, max: 2, open: true, locked: false, ended: false });
  const sec = sc.el.querySelector("section.collectbox");
  assert.equal(sec.querySelector("h2").textContent, "Wortwolke"); assert.equal(sec.querySelector(".collect-q").textContent, Q);
  assert.equal(sec.querySelector("#collect-hint").textContent, C.COLLECT_STUDENT.cloud.hint(2));
  assert.equal(sec.querySelector("label").textContent, C.COLLECT_STUDENT.cloud.label);
  assert.equal(sec.querySelector('button[type="submit"]').textContent, C.COLLECT_STUDENT.cloud.go);
  assert.equal(sec.querySelector(".collect-state").textContent, C.COLLECT_STUDENT.cloud.left(2));
  assert.equal(sc.open, true); assert.equal(sc.kind, "cloud"); assert.equal(changes.at(-1), true, "onChange: Plakette zeigen");
  assert.equal(sc.el.querySelector('p.sr-only[role="status"]').textContent, "Wortwolke: " + Q + " – du kannst jetzt unter der Präsentation Begriffe schicken.", "angesagt (das Feld erscheint ohne Fokuswechsel)");
  const input = sec.querySelector("#collect-in"), form = sec.querySelector("form"), err = sec.querySelector("#collect-err");
  assert.equal(input.tagName, "INPUT"); assert.equal(input.getAttribute("aria-describedby"), "collect-hint collect-err");
  input.focus();
  // leer bzw. nur Satzzeichen
  input.value = "  !! ";
  D.fire(form, "submit"); await tick();
  assert.equal(err.textContent, C.COLLECT_ERRORS.empty); assert.ok(!err.classList.contains("hidden")); assert.deepEqual(sent, []);
  assert.equal(input.getAttribute("aria-invalid"), "true");
  D.fire(input, "input");
  assert.ok(err.classList.contains("hidden"), "beim Tippen verschwindet die Meldung");
  // zu lang
  input.value = "x".repeat(C.COLLECT_LIMITS.term + 1);
  D.fire(form, "submit"); await tick();
  assert.equal(err.textContent, C.collectErrorText("too_long", "cloud")); assert.deepEqual(sent, []);
  // gesendet (bereinigt), gemerkt, Feld leer, Fokus bleibt im Feld (der nächste Begriff)
  input.value = "  Freiheit! ";
  D.fire(form, "submit"); await tick(5);
  assert.deepEqual(sent, [[K, "Freiheit"]]);
  assert.equal(input.value, ""); assert.equal(document.activeElement, input);
  assert.equal(sec.querySelector(".collect-state").textContent, "Angekommen: „Freiheit“. " + C.COLLECT_STUDENT.cloud.left(1));
  assert.deepEqual($$(".collect-mine li", sec).map((li) => li.textContent), ["Freiheit"]);
  assert.equal(sec.querySelector(".collect-mine-h").textContent, C.COLLECT_STUDENT.cloud.mine);
  assert.deepEqual(JSON.parse(store.get("u.collect." + K)).t, ["Freiheit"]);
  // derselbe Begriff (andere Schreibweise): nicht gesendet
  input.value = "freiheit";
  D.fire(form, "submit"); await tick();
  assert.equal(err.textContent, C.COLLECT_STUDENT.same); assert.equal(sent.length, 1);
  // derselbe Stand noch einmal: nichts wird neu aufgebaut (die Eingabe bliebe sonst nicht)
  input.value = "Wahl";
  sc.set({ k: K, n: 2, kind: "cloud", q: Q, max: 2, open: true, locked: false, ended: false });
  assert.equal(sc.el.querySelector("section.collectbox"), sec); assert.equal(input.value, "Wahl");
  // Fremde Einträge oder Zahlen aus einer (falschen) Nachricht erscheinen hier nie
  sc.set({ k: K, n: 2, kind: "cloud", q: Q, max: 2, open: true, locked: false, ended: false, total: 27, items: [{ t: "Geheimbegriff", c: 9 }] });
  assert.ok(!/Geheimbegriff|27/.test(sc.el.textContent));
  // der letzte erlaubte Begriff: das Feld verschwindet, der Fokus geht auf die Meldung
  D.fire(form, "submit"); await tick(5);
  assert.deepEqual(sent, [[K, "Freiheit"], [K, "Wahl"]]);
  assert.equal(form.hidden, true);
  const st = sec.querySelector(".collect-state");
  assert.equal(st.textContent, C.COLLECT_STUDENT.cloud.done); assert.equal(document.activeElement, st, "der Fokus geht nicht verloren");
  assert.equal(sc.open, false); assert.equal(changes.at(-1), false, "onChange: Plakette weg");
  assert.deepEqual($$(".collect-mine li", sec).map((li) => li.textContent), ["Freiheit", "Wahl"]);
  // neu geladen (dasselbe Gerät): weiter „alles geschickt“
  const sc2 = V.studentCollect({ send: async () => { throw new Error("darf nicht senden"); } });
  sc2.set({ k: K, n: 2, kind: "cloud", q: Q, max: 2, open: true, locked: false, ended: false });
  assert.equal(sc2.open, false); assert.equal(sc2.el.querySelector("form").hidden, true);
  // nach „Ergebnis löschen“ (r): dieses Gerät beginnt neu
  sc.set({ k: K, n: 2, kind: "cloud", q: Q, max: 2, open: true, locked: false, ended: false, r: 1800000000000 });
  assert.notEqual(sc.el.querySelector("section.collectbox"), sec, "neu aufgebaut");
  assert.equal(sc.open, true); assert.equal(sc.el.querySelector(".collect-minebox").hidden, true);
  assert.equal(document.activeElement, sc.el.querySelector("#collect-in"), "lag der Fokus im alten Feld: ins neue Eingabefeld");
  document.activeElement.blur();
  sc.set(null);
  assert.equal(sc.el.textContent, "");
  store.del("u.collect." + K); store.del("u.collect." + K + ".1800000000000");
});

test("Schüler:in: gesperrt → keine Eingabe (der Entwurf bleibt), wieder erlaubt → weiter; beendet → Hinweis auf „Wortwolke“ ganz unten; der Fokus wandert mit", async () => {
  store.del("u.collect." + K);
  const sc = V.studentCollect({ send: async () => ({ ok: true, used: 1, max: 3 }) });
  mount(sc.el);
  const base = { k: K, n: 2, kind: "cloud", q: Q, max: 3, open: true, locked: false, ended: false };
  sc.set(base);
  const input = sc.el.querySelector("#collect-in"), form = sc.el.querySelector("form"), st = sc.el.querySelector(".collect-state");
  input.focus(); input.value = "Mitbestimmung";
  sc.set({ ...base, open: false, locked: true });
  assert.equal(form.hidden, true); assert.equal(st.textContent, C.COLLECT_STUDENT.locked);
  assert.equal(document.activeElement, st, "der Fokus lag im Feld: jetzt auf der Meldung");
  assert.equal(sc.open, false);
  sc.set(base);
  assert.equal(form.hidden, false); assert.equal(input.value, "Mitbestimmung", "der Entwurf ist noch da");
  assert.equal(document.activeElement, input, "zurück ins Feld");
  assert.equal(st.textContent, C.COLLECT_STUDENT.cloud.left(3));
  // die Folie verschwindet (nächste Folie bzw. „Sitzungscode zeigen“), während hier getippt wird: das Feld bleibt ohne Eingabe stehen, der Fokus auf der Meldung
  input.focus();
  sc.set(null);
  assert.equal(sc.el.querySelector("section.collectbox"), st.closest("section"), "nicht unter dem Fokus entfernt");
  assert.equal(st.textContent, C.COLLECT_ERRORS.not_open); assert.equal(form.hidden, true); assert.equal(document.activeElement, st); assert.equal(sc.open, false);
  sc.set(base);   // „Sitzungscode zeigen“ war es nur: dieselbe Sammlung ist wieder offen
  assert.equal(form.hidden, false); assert.equal(input.value, "Mitbestimmung"); assert.equal(document.activeElement, input);
  sc.set(null);
  const out = document.createElement("button"); document.body.append(out);
  out.focus();
  assert.equal(sc.el.textContent, "", "verlässt der Fokus das Feld, verschwindet es");
  out.remove();
  // ohne Fokus im Feld verschwindet es sofort
  sc.set(base);
  sc.set({ ...base, open: false, ended: true });
  const st2 = sc.el.querySelector(".collect-state");
  assert.equal(st2.textContent, C.COLLECT_STUDENT.ended("cloud")); assert.match(st2.textContent, /„Wortwolke“/);
  assert.equal(sc.el.querySelector("form").hidden, true); assert.equal(sc.open, false);
  sc.set(null);
  assert.equal(sc.el.textContent, "");
  store.del("u.collect." + K);
});

test("Schüler:in: lehnt der Server ab – beendet/gesperrt → Meldung, das Formular bleibt; schon alle angekommen (anderer Tab) → nicht mehr anbieten", async () => {
  store.del("u.collect." + K);
  let mode = "closed";
  const sc = V.studentCollect({ send: async () => { throw apiErr(mode, mode === "full" ? C.COLLECT_ERRORS.full : C.COLLECT_ERRORS.closed); } });
  mount(sc.el);
  sc.set({ k: K, n: 2, kind: "cloud", q: Q, max: 3, open: true, locked: false, ended: false });
  const input = sc.el.querySelector("#collect-in"), form = sc.el.querySelector("form");
  const go = form.querySelector('button[type="submit"]');
  input.value = "Wahlen";
  go.focus(); D.fire(form, "submit"); await tick(5);   // wie ein Klick auf „Begriff senden“ (fake-dom schickt Formulare nicht selbst ab)
  assert.equal(sc.el.querySelector("#collect-err").textContent, C.COLLECT_ERRORS.closed);
  assert.equal(form.hidden, false, "das Formular bleibt (der nächste Stand der Live-Verbindung zeichnet es)");
  assert.equal(input.value, "Wahlen", "nichts geht verloren"); assert.equal(store.get("u.collect." + K), null);
  assert.equal(document.activeElement, input, "der Knopf war gesperrt – der Fokus fällt nicht auf die Seite, sondern geht ins Feld");
  assert.equal(go.disabled, false);
  mode = "full";
  D.fire(form, "submit"); await tick(5);
  assert.equal(form.hidden, true); assert.equal(sc.el.querySelector(".collect-state").textContent, C.COLLECT_ERRORS.full);
  assert.equal(sc.open, false); assert.equal(JSON.parse(store.get("u.collect." + K)).full, true);
  sc.set(null);
  store.del("u.collect." + K);
});

test("Schüler:in, Textbündel: Textfeld mit Zähler, Zeilenumbrüche werden gesendet, Strg+Enter schickt ab; doppelte Texte sind erlaubt", async () => {
  const KT = "0123456789abcdef:5";
  store.del("u.collect." + KT);
  const sent = [];
  const sc = V.studentCollect({ send: async (k, text) => { sent.push(text); return { ok: true, used: sent.length, max: 2 }; } });
  mount(sc.el);
  sc.set({ k: KT, n: 5, kind: "texts", q: QT, max: 2, open: true, locked: false, ended: false });
  const sec = sc.el.querySelector("section.collectbox");
  assert.equal(sec.querySelector("h2").textContent, "Textbündel");
  const ta = sec.querySelector("#collect-in"), count = sec.querySelector("#collect-count");
  assert.equal(ta.tagName, "TEXTAREA"); assert.equal(ta.getAttribute("maxlength"), String(C.COLLECT_LIMITS.text));
  assert.equal(ta.getAttribute("aria-describedby"), "collect-hint collect-count collect-err");
  assert.equal(count.textContent, "0 von 300 Zeichen");
  ta.value = "Gewaltenteilung\nschützt uns."; D.fire(ta, "input");
  assert.equal(count.textContent, "28 von 300 Zeichen");
  ta.focus();
  D.press("Enter");
  await tick();
  assert.deepEqual(sent, [], "Enter allein macht eine neue Zeile");
  D.press("Enter", { ctrlKey: true }); await tick(5);
  assert.deepEqual(sent, ["Gewaltenteilung\nschützt uns."]);
  assert.equal(count.textContent, "0 von 300 Zeichen");
  assert.equal(sec.querySelector(".collect-state").textContent, "Angekommen: „Gewaltenteilung schützt uns.“. " + C.COLLECT_STUDENT.texts.left(1));
  assert.deepEqual($$(".collect-mine li", sec).map((li) => li.textContent), ["Gewaltenteilung\nschützt uns."]);
  ta.value = "Gewaltenteilung\nschützt uns.";
  D.fire(sec.querySelector("form"), "submit"); await tick(5);
  assert.equal(sent.length, 2, "Texte dürfen gleich sein (die Sperre gilt nur für Begriffe der Wortwolke)");
  assert.equal(sec.querySelector(".collect-state").textContent, C.COLLECT_STUDENT.texts.done);
  sc.set(null);
  store.del("u.collect." + KT);
});

test("Ergebnis ganz unten: Wortwolke vor Textbündel; Wortwolke sichtbar, jedes Textbündel aufklappbar (zunächst zu, aufgeklappt bleibt beim Neuladen); neue Ergebnisse angesagt", () => {
  const r = V.collectResults();
  mount(r.el);
  r.update([]);
  assert.equal(r.el.textContent, "");
  const texts = { id: "5-9000", kind: "texts", q: QT, items: [{ t: "Mehr über Wahlen.\nDanke!" }, { t: "Die Presse ist wichtig." }] };
  const cloud = { id: "2-5000", kind: "cloud", q: Q, items: [{ t: "Freiheit", c: 4 }, { t: "Wahlen", c: 2 }] };
  r.update([texts, cloud, { id: "7-1", kind: "cloud", q: "Leer?", items: [] }]);
  const secs = $$("section.collectresbox", r.el);
  assert.deepEqual(secs.map((s) => s.querySelector("h2").textContent), ["Wortwolke", "Textbündel"], "Wortwolke vor Textbündel; ohne Einträge entfällt eine Sammlung");
  assert.equal(secs[0].querySelector("details"), null, "die Wortwolke ist nicht aufklappbar");
  assert.equal(secs[0].querySelector(".cr-q").textContent, Q); assert.equal(secs[0].querySelector(".cr-n").textContent, "6 Begriffe");
  assert.deepEqual($$("li.cloud-w .cw-t", secs[0]).map((x) => x.textContent).sort(), ["Freiheit", "Wahlen"]);
  const d = secs[1].querySelector("details.collectres");
  assert.ok(!d.open, "zunächst zugeklappt");
  assert.equal(d.querySelector("summary").textContent, QT + "· 2 Texte");
  assert.deepEqual($$("li.textcard", d).map((x) => x.textContent), ["Mehr über Wahlen.\nDanke!", "Die Presse ist wichtig."]);
  const live = r.el.querySelector('p.sr-only[role="status"]');
  assert.equal(live.textContent, "Neue Wortwolke: „" + Q + "“. Neues Textbündel: „" + QT + "“.", "angesagt, weil es bei offener Seite dazukam");
  // aufgeklappt, dann kommt ein zweites Textbündel dazu: das erste bleibt offen, das neue ist zu; der Fokus bleibt auf seiner Frage
  d.open = true; D.fire(d, "toggle");
  d.querySelector("summary").focus();
  r.update([cloud, texts, { id: "6-9500", kind: "texts", q: "Zweite Frage?", items: [{ t: "Antwort" }] }]);
  const ds = $$("details.collectres", r.el);
  assert.deepEqual(ds.map((x) => !!x.open), [true, false]);
  assert.equal(document.activeElement, ds[0].querySelector("summary"));
  assert.equal(live.textContent, "Neues Textbündel: „Zweite Frage?“.", "angesagt wird nur das neue");
  // dieselben Daten: nichts neu gezeichnet
  const keep = r.el.querySelector("details.collectres");
  r.update([cloud, texts, { id: "6-9500", kind: "texts", q: "Zweite Frage?", items: [{ t: "Antwort" }] }]);
  assert.equal(r.el.querySelector("details.collectres"), keep);
  r.update(null);
  assert.equal(r.el.textContent, "", "Ergebnis gelöscht: der Bereich verschwindet");
  const r2 = V.collectResults();
  r2.update([cloud]);
  assert.equal(r2.el.querySelector('p.sr-only[role="status"]').textContent, "", "beim Öffnen der Seite schon da: nicht als neu angesagt");
});

test("Beamer: ohne Freigabe nur die Plakette mit der Zahl, mit „Am Beamer zeigen“ Fragestellung und Einträge groß; ohne Sammlung verborgen", () => {
  const b = V.beamerCollect();
  mount(b.el);
  assert.equal(b.el.hidden, true);
  const base = { k: K, n: 2, kind: "cloud", q: Q, max: 3, open: true, locked: false, ended: false, total: 12, shown: false };
  b.set(base);
  assert.equal(b.el.hidden, false); assert.equal(b.el.textContent, "Wortwolke · 12 Begriffe");
  // Einträge ohne Freigabe (dürfte nie kommen) werden trotzdem nicht gezeigt
  b.set({ ...base, items: [{ t: "Freiheit", c: 7 }] });
  assert.equal(b.el.querySelector(".cloud"), null); assert.ok(!b.el.textContent.includes("Freiheit"));
  b.set({ ...base, open: false, locked: true });
  assert.equal(b.el.textContent, "Wortwolke · 12 Begriffe · gesperrt");
  b.set({ ...base, shown: true, items: [{ t: "Freiheit", c: 7 }, { t: "Wahlen", c: 5 }] });
  assert.ok(b.el.classList.contains("shown"));
  const card = b.el.querySelector(".bcl-card");
  assert.equal(card.querySelector(".bcl-q").textContent, Q);
  assert.deepEqual($$(".cloud.big li .cw-t", card).map((x) => x.textContent).sort(), ["Freiheit", "Wahlen"]);
  assert.equal(card.querySelector(".bcl-n").textContent, "12 Begriffe");
  // neue Einträge: dieselbe Karte, nur der Inhalt wechselt (sie erscheint nicht jedes Mal neu)
  b.set({ ...base, shown: true, total: 13, items: [{ t: "Freiheit", c: 8 }, { t: "Wahlen", c: 5 }] });
  assert.equal(b.el.querySelector(".bcl-card"), card);
  assert.equal(card.querySelector(".bcl-n").textContent, "13 Begriffe");
  b.set({ ...base, shown: true, open: false, ended: true, items: [] });
  assert.equal(card.querySelector(".bcl-body").textContent, "Noch keine Begriffe.");
  assert.equal(card.querySelector(".bcl-n").textContent, "12 Begriffe · Wortwolke beendet");
  // Textbündel
  b.set({ k: "0123456789abcdef:5", n: 5, kind: "texts", q: QT, max: 1, open: true, locked: false, ended: false, total: 2, shown: true, items: [{ id: "a1b2c3d4", t: "Eins\nzwei" }, { id: "b1b2c3d4", t: "Drei" }] });
  assert.deepEqual($$(".textcards.big li", b.el).map((x) => x.textContent), ["Eins\nzwei", "Drei"]);
  assert.equal(b.el.querySelector(".bcl-n").textContent, "2 Texte");
  b.set({ k: "0123456789abcdef:5", n: 5, kind: "texts", q: QT, max: 1, open: false, locked: false, ended: true, total: 2, shown: false });
  assert.equal(b.el.textContent, "Textbündel · 2 Texte · beendet");
  b.set(null);
  assert.equal(b.el.hidden, true); assert.equal(b.el.textContent, "");
});

/* ---------- Präsentationsansicht der Lehrkraft (presenter.js) ---------- */
const NativeResponse = globalThis.Response;
const FILE = "0123456789abcdef";
async function openPresenter({ beamers = 0, collects } = {}) {
  const socks = [], posts = [], chans = [];
  globalThis.WebSocket = class { constructor(u) { this.url = u; this.readyState = 0; this.sent = []; socks.push(this); } send(m) { this.sent.push(m); } close() { this.readyState = 3; } };
  globalThis.Image = class { set src(v) { this._s = v; } get src() { return this._s || ""; } };
  globalThis.fetch = async () => new NativeResponse(JSON.stringify({ ok: true, url: "/api/live/l1?r=teacher&u=t&e=1&s=x" }), { headers: { "Content-Type": "application/json" } });
  globalThis.BroadcastChannel = class { constructor() { chans.push(this); } postMessage(m) { posts.push(structuredClone(m)); } close() {} };
  const { startPresenter } = await import("../../public/presenter.js");
  // Folie 2 Wortwolke, Folie 3 Umfrage und zugleich Textbündel (die Umfrage gewinnt), Folie 4 Codefolie mit Textbündel (gilt nicht), Folie 5 Textbündel
  const cs = [{ n: 2, kind: "cloud", q: Q, max: 3 }, { n: 3, kind: "texts", q: "Doppelt?", max: 1 }, { n: 4, kind: "texts", q: "Codefolie?", max: 1 }, { n: 5, kind: "texts", q: QT, max: 1 }];
  const pres = await startPresenter({ lessonId: "l1", file: { id: FILE }, token: "t", code: "K7QM4X", title: "Demokratie",
    slides: { urls: ["/f/1", "/f/2", "/f/3", "/f/4", "/f/5"], pages: 5, codeSlides: [{ n: 4, lines: ["Partnerarbeit"] }], notes: [],
      polls: { pdf: [{ n: 3, q: "Wahlalter 16?", options: ["Ja", "Nein"] }], hand: null }, collects: { pdf: cs, hand: null } }, ...(collects === undefined ? {} : { collects }) });
  for (let i = 0; i < 50 && !socks.length; i++) await D.sleep(5);
  const ws = socks[socks.length - 1];
  ws.readyState = 1; ws.onopen();
  const state = (o = {}) => ws.onmessage({ data: JSON.stringify({ t: "state", active: true, slide: 2, pages: 5, v: 1, fileId: FILE, students: 0, beamers, ...o }) });
  const pane = document.querySelector(".presenter .collectpane"), root = document.querySelector(".presenter");
  const btn = (cls) => pane.querySelector("." + cls);
  const sent = () => ws.sent.filter((m) => m !== "ping").map((m) => JSON.parse(m));
  return { pres, ws, posts, bc: chans[0], pid: (posts.find((m) => m.t === "claim") || {}).id, state, pane, root, btn, sent };
}
const teacherMsg = (o = {}) => ({ k: FILE + ":2", n: 2, kind: "cloud", q: Q, max: 3, open: true, locked: false, ended: false, total: 6, all: 7, devices: 4, shown: false,
  items: [{ key: "freiheit", t: "Freiheit", c: 4, hidden: false }, { key: "wahlen", t: "Wahlen", c: 2, hidden: false }, { key: "quatsch", t: "Quatsch", c: 1, hidden: true }], ...o });

test("Präsentationsansicht: Start-Nachricht mit den geltenden Sammelfolien (ohne Umfragefolie und Codefolie); unter der Folie Fragestellung, Zahlen, Knöpfe – Befehle an den Server", async () => {
  const P = await openPresenter();
  try {
    const start = P.sent().find((m) => m.t === "start");
    assert.deepEqual(start.collectSlides.map((x) => x.n), [2, 5], "Folie 3 ist Umfragefolie, Folie 4 eine Codefolie");
    P.state({ collect: teacherMsg() });
    assert.ok(P.root.classList.contains("with-collect"));
    assert.equal(P.pane.getAttribute("aria-label"), "Wortwolke dieser Folie");
    assert.equal(P.pane.querySelector(".pv-title").textContent, "Wortwolke");
    assert.equal(P.pane.querySelector(".cp-q").textContent, Q);
    assert.equal(P.pane.querySelector(".cp-count").textContent, "7 Begriffe von 4 Geräten · 1 ausgeblendet");
    assert.equal(P.pane.querySelector(".cp-state").textContent, "sammelt");
    // ein Bildschirm (kein Beamer verbunden): „Einträge zeigen“, die Prüfliste nur nach bewusstem Aufklappen
    // die Beschriftung nennt, was der Knopf tut – kein aria-pressed (sonst doppeldeutig: „Einträge ausblenden, gedrückt“); hervorgehoben per Klasse „on“
    assert.equal(P.btn("cp-show").textContent, "Einträge zeigen"); assert.equal(P.btn("cp-show").getAttribute("aria-pressed"), null); assert.ok(!P.btn("cp-show").classList.contains("on"));
    assert.equal(P.pane.querySelector(".cp-listbox").hidden, true, "die Einträge stehen nicht ungefragt auf dem (gespiegelten) Bildschirm");
    assert.ok(!P.pane.textContent.includes("Freiheit"));
    const peek = P.btn("cp-peek");
    assert.equal(peek.textContent, "Einträge hier prüfen (auch für die Klasse sichtbar, wenn dieser Bildschirm gespiegelt wird)");
    assert.equal(peek.getAttribute("aria-expanded"), "false"); assert.equal(peek.getAttribute("aria-controls"), "cp-list");
    peek.click();
    assert.equal(P.pane.querySelector(".cp-listbox").hidden, false); assert.equal(peek.getAttribute("aria-expanded"), "true");
    const rows = $$(".cp-item", P.pane);
    // ein Bildschirm (gespiegelt): ein ausgeblendeter Eintrag steht ohne seinen Text da – die Klasse sieht diese Liste mit
    assert.deepEqual(rows.map((li) => li.querySelector(".cp-t").textContent), ["Freiheit", "Wahlen", "ausgeblendeter Begriff"], "nach Häufigkeit; „Quatsch“ verdeckt");
    assert.ok(!P.pane.textContent.includes("Quatsch"), "der ausgeblendete Text steht nirgends im Feld");
    assert.ok(rows[2].classList.contains("masked")); assert.equal(rows[2].querySelector("button").getAttribute("aria-label"), "Einblenden: ausgeblendeter Begriff");
    assert.equal(rows[0].querySelector(".cp-c").textContent, "4×", "Begriffe mit Zahl"); assert.equal(rows[0].querySelector(".cp-c").getAttribute("aria-hidden"), "true");
    assert.equal(rows[0].querySelector(".cp-text .sr-only").textContent, " (4-mal)");
    assert.ok(rows[2].classList.contains("hidden-item") && rows[2].querySelector(".cp-off").hidden, "ausgeblendet und verdeckt: der Platzhalter sagt es (kein zweites „ausgeblendet“)");
    assert.ok(rows[0].querySelector(".cp-off").hidden);
    assert.equal(rows[0].querySelector("button").textContent, "Ausblenden"); assert.equal(rows[2].querySelector("button").textContent, "Einblenden");
    assert.equal(rows[0].querySelector("button").getAttribute("aria-label"), "Ausblenden: „Freiheit“");
    // ausblenden: Befehl an den Server, sofort markiert; der Fokus bleibt auf dem Knopf derselben Zeile
    const b0 = rows[0].querySelector("button");
    b0.focus(); b0.click();
    assert.deepEqual(P.sent().at(-1), { t: "collect", op: "hide", k: FILE + ":2", item: "freiheit", on: true });
    assert.ok(rows[0].classList.contains("hidden-item")); assert.equal(b0.textContent, "Einblenden"); assert.equal(document.activeElement, b0);
    assert.equal(rows[0].querySelector(".cp-t").textContent, "ausgeblendeter Begriff", "gleich nach dem Ausblenden verdeckt");
    assert.ok(!P.pane.textContent.includes("Freiheit"));
    // am Beamer zeigen / sperren
    P.btn("cp-show").click();
    assert.deepEqual(P.sent().at(-1), { t: "collect", op: "show", on: true });
    assert.equal(P.btn("cp-show").textContent, "Einträge ausblenden"); assert.equal(P.btn("cp-show").getAttribute("aria-pressed"), null); assert.ok(P.btn("cp-show").classList.contains("on"));
    assert.equal(peek.hidden, true, "gezeigt: die Liste steht ohnehin da");
    assert.deepEqual($$(".cp-item .cp-t", P.pane).map((x) => x.textContent), ["ausgeblendeter Begriff", "Wahlen", "ausgeblendeter Begriff"], "auch gezeigt: ausgeblendete ohne Text");
    assert.match(P.pane.querySelector(".pv-msg").textContent, /„Ausblenden“ nimmt einen Eintrag aus der Anzeige und aus dem Ergebnis der Schüler:innen – in dieser Liste steht er dann ohne seinen Text\.$/);
    // ein Bildschirm: die gezeigten Einträge groß über der Folie (ohne ausgeblendete)
    const over = document.querySelector(".presenter .stage .bm-collect");
    assert.ok(over && over.classList.contains("shown"));
    assert.deepEqual($$(".cw-t", over).map((x) => x.textContent), ["Wahlen"], "ohne die ausgeblendeten (Freiheit, Quatsch)");
    P.btn("cp-lock").click();
    assert.deepEqual(P.sent().at(-1), { t: "collect", op: "lock", on: true });
    assert.equal(P.btn("cp-lock").textContent, "Eingabe wieder erlauben"); assert.equal(P.btn("cp-lock").getAttribute("aria-pressed"), null); assert.ok(P.btn("cp-lock").classList.contains("on"));
    // beendet (vom Server): „Wieder öffnen“ statt „Eingabe sperren“; der Fokus wandert mit
    P.state({ collect: teacherMsg({ open: false, ended: true, shown: true }) });
    assert.equal(P.pane.querySelector(".cp-state").textContent, "beendet");
    assert.equal(P.btn("cp-lock").hidden, true); assert.equal(P.btn("cp-reopen").hidden, false);
    assert.match(P.pane.querySelector(".pv-msg").textContent, /ganz unten in ihrer Sitzung unter „Wortwolke“/);
    const re = P.btn("cp-reopen");
    re.focus(); re.click();
    assert.deepEqual(P.sent().at(-1), { t: "collect", op: "reopen" });
    assert.equal(re.hidden, true); assert.equal(document.activeElement, P.btn("cp-lock"), "der Fokus fällt nicht auf die Seite");
  } finally { P.pres.end(false); }
});

test("Präsentationsansicht: Beamer getrennt (Beamerfenster) – Prüfliste ohne Aufklappen, „Am Beamer zeigen“; das Beamerfenster bekommt nie ausgeblendete Einträge", async () => {
  const P = await openPresenter();
  try {
    P.bc.onmessage({ data: { t: "following", bid: "beamer1", id: P.pid, vis: true } });
    P.state({ collect: teacherMsg() });
    assert.equal(P.btn("cp-show").textContent, "Am Beamer zeigen");
    assert.equal(P.btn("cp-peek").hidden, true);
    assert.equal(P.pane.querySelector(".cp-listbox").hidden, false, "getrennter Beamer: die Prüfliste steht hier");
    assert.deepEqual($$(".cp-item .cp-t", P.pane).map((x) => x.textContent), ["Freiheit", "Wahlen", "Quatsch"], "getrennt: ausgeblendete mit ihrem Text (zum Prüfen)");
    assert.ok(!$$(".cp-item", P.pane)[2].querySelector(".cp-off").hidden, "mit dem Wort „ausgeblendet“");
    assert.equal($$(".cp-item", P.pane)[2].querySelector("button").getAttribute("aria-label"), "Einblenden: „Quatsch“");
    assert.equal(document.querySelector(".presenter .stage .bm-collect").hidden, true, "nicht über der eigenen Folie");
    const wire = () => P.posts.filter((m) => m.t === "collect" || m.t === "show").at(-1).collect;
    assert.equal(wire().shown, false); assert.equal(wire().items, undefined, "ohne Freigabe keine Einträge an das Beamerfenster");
    assert.equal(wire().total, 6, "nur sichtbare zählen");
    P.btn("cp-show").click();
    assert.deepEqual(wire().items, [{ t: "Freiheit", c: 4 }, { t: "Wahlen", c: 2 }], "ohne den ausgeblendeten Eintrag");
    assert.equal(P.btn("cp-show").textContent, "Am Beamer ausblenden");
    $$(".cp-item", P.pane)[0].querySelector("button").click();
    assert.deepEqual(wire().items, [{ t: "Wahlen", c: 2 }]); assert.equal(wire().total, 2);
    assert.ok(!JSON.stringify(P.posts.filter((m) => m.collect)).includes("Quatsch"), "ausgeblendete Einträge gehen nie ans Beamerfenster");
    // Folienwechsel: das Feld verschwindet; zurück: eine Textbündelfolie zeigt die neuesten Texte oben
    D.press("ArrowRight");
    assert.ok(!P.root.classList.contains("with-collect"), "Folie 3 ist Umfragefolie");
    D.press("ArrowRight"); D.press("ArrowRight");
    P.state({ slide: 5, collect: { k: FILE + ":5", n: 5, kind: "texts", q: QT, max: 1, open: true, locked: false, ended: false, total: 2, all: 2, devices: 2, shown: false,
      items: [{ id: "a1b2c3d4", t: "Erster Text", hidden: false }, { id: "b1b2c3d4", t: "Zweiter\nText", hidden: false }] } });
    assert.equal(P.pane.querySelector(".pv-title").textContent, "Textbündel");
    assert.deepEqual($$(".cp-item .cp-t", P.pane).map((x) => x.textContent), ["Zweiter\nText", "Erster Text"]);
    assert.equal(P.pane.querySelector(".cp-count").textContent, "2 Texte von 2 Geräten");
  } finally { P.pres.end(false); }
});

test("Präsentationsansicht, ein Bildschirm: die aufgeklappte Prüfliste schließt mit dem Verlassen der Folie – zurückgeblättert steht sie nicht ungefragt wieder da", async () => {
  const P = await openPresenter();
  try {
    P.state({ collect: teacherMsg() });
    P.btn("cp-peek").click();
    assert.equal(P.pane.querySelector(".cp-listbox").hidden, false);
    D.press("ArrowRight");   // Folie 3 (Umfragefolie, keine Sammlung)
    assert.ok(!P.root.classList.contains("with-collect"));
    D.press("ArrowLeft");
    P.state({ collect: teacherMsg({ open: false, ended: true }) });
    assert.ok(P.root.classList.contains("with-collect"));
    assert.equal(P.pane.querySelector(".cp-listbox").hidden, true, "zu – erst nach erneutem Aufklappen");
    assert.equal(P.btn("cp-peek").getAttribute("aria-expanded"), "false");
  } finally { P.pres.end(false); }
});

test("Präsentationsansicht, Jg. 5/6 (collects: false): keine Sammelfolien in der Start-Nachricht und kein Feld – auch wenn die PDF sie trägt", async () => {
  const P = await openPresenter({ collects: false });
  try {
    assert.deepEqual(P.sent().find((m) => m.t === "start").collectSlides, [], "der Server legt keine Sammlung an");
    P.state({ collect: teacherMsg() });
    assert.ok(!P.root.classList.contains("with-collect"), "kein Feld unter der Folie");
    assert.equal(document.querySelector(".presenter .stage .bm-collect").hidden, true);
  } finally { P.pres.end(false); }
  const src2 = src("public/session.js");
  assert.ok(src2.includes("code: L().code, title: L().title, collects: !analog,"), "die Sitzungsseite gibt die Klasse mit");
});

/* ---------- Beamerfenster und Beamergerät (beamer.js) ---------- */
test("Beamerfenster (lokal): über der Folie erst die Zahl, nach „Am Beamer zeigen“ die Begriffe; eine andere Präsentation ändert nichts; ohne Sammelfolie und am Ende nichts", async () => {
  const saved = { BroadcastChannel: globalThis.BroadcastChannel, WebSocket: globalThis.WebSocket, fetch: globalThis.fetch };
  const chans = [];
  globalThis.BroadcastChannel = class { constructor() { chans.push(this); } postMessage() {} close() {} };
  try {
    const { beamerPage } = await import("../../public/beamer.js");
    beamerPage();
    const ch = chans.at(-1), PID = "00112233445566ff", view = { kind: "code", code: "K7QM4X", title: "Demokratie", lines: [] };
    const wire = { k: K, n: 2, kind: "cloud", q: Q, max: 3, open: true, locked: false, ended: false, total: 9, shown: false };
    ch.onmessage({ data: { t: "show", id: PID, at: Date.now(), view, slide: 2, collect: wire } });
    const el = document.querySelector(".beamer .bm-collect");
    assert.equal(el.hidden, false); assert.equal(el.textContent, "Wortwolke · 9 Begriffe");
    ch.onmessage({ data: { t: "collect", id: PID, at: 0, slide: 2, collect: { ...wire, shown: true, items: [{ t: "Freiheit", c: 5 }, { t: "Wahlen", c: 4 }] } } });
    assert.ok(el.classList.contains("shown"));
    assert.deepEqual($$(".cw-t", el).map((x) => x.textContent).sort(), ["Freiheit", "Wahlen"]);
    ch.onmessage({ data: { t: "collect", id: "ffffffffffffffff", at: 0, slide: 2, collect: null } });
    assert.ok(el.classList.contains("shown"), "gehört zu einem anderen Präsentationsfenster");
    ch.onmessage({ data: { t: "show", id: PID, at: Date.now() + 1, view, slide: 3, collect: null } });
    assert.equal(el.hidden, true, "nächste Folie: nichts mehr");
    ch.onmessage({ data: { t: "show", id: PID, at: Date.now() + 2, view, slide: 2, collect: { ...wire, open: false, ended: true } } });
    assert.equal(el.textContent, "Wortwolke · 9 Begriffe · beendet");
    ch.onmessage({ data: { t: "end", id: PID, why: "stop" } });
    assert.equal(el.hidden, true, "Präsentation beendet");
  } finally { globalThis.__leave(); Object.assign(globalThis, saved); }
});

test("Beamergerät (Server): Wortwolke bzw. Textbündel nach dem Stand vom Server – auch wenn sich sonst nichts ändert (v gleich)", async () => {
  const socks = [];
  const saved = { WebSocket: globalThis.WebSocket, fetch: globalThis.fetch, BroadcastChannel: globalThis.BroadcastChannel };
  globalThis.WebSocket = class { constructor(u) { this.url = u; this.readyState = 0; this.sent = []; socks.push(this); } send(m) { this.sent.push(m); } close() { this.readyState = 3; } };
  globalThis.BroadcastChannel = undefined;   // ohne Präsentationsfenster im selben Browser: gleich Beamergerät
  globalThis.fetch = async (url) => {
    if (String(url).endsWith("/api/beamer/live-ticket")) return new NativeResponse(JSON.stringify({ ok: true, url: "/api/live/0123456789abcdef?r=beamer&u=1.1&e=1&s=x", fach: "powi" }), { headers: { "Content-Type": "application/json" } });
    throw new Error("nicht nachgebildet: " + url);
  };
  store.set("u.beamer", JSON.stringify({ lessonId: "0123456789abcdef", key: "1.1234567890123.abcdefghijklmnopqrstuv", exp: Date.now() + 3600e3 }));
  try {
    const { beamerPage } = await import("../../public/beamer.js");
    beamerPage();
    for (let i = 0; i < 100 && !socks.length; i++) await D.sleep(5);
    const ws = socks.at(-1);
    ws.readyState = 1; ws.onopen();
    const msg = (o) => ws.onmessage({ data: JSON.stringify({ t: "state", active: true, slide: 5, pages: 5, v: 4, view: "code", code: "K7QM4X", title: "Demokratie", lines: [], codeShown: false, ...o }) });
    const tw = { k: "0123456789abcdef:5", n: 5, kind: "texts", q: QT, max: 1, open: true, locked: false, ended: false, total: 3, shown: false };
    msg({ collect: tw });
    const el = document.querySelector(".beamer .bm-collect");
    assert.equal(el.textContent, "Textbündel · 3 Texte");
    msg({ collect: { ...tw, shown: true, items: [{ id: "a1b2c3d4", t: "Eins" }, { id: "b1b2c3d4", t: "Zwei\nDrei" }] } });
    assert.deepEqual($$(".textcard", el).map((x) => x.textContent), ["Eins", "Zwei\nDrei"], "derselbe Stand v – trotzdem übernommen");
    msg({ active: false, v: 5 });
    assert.equal(el.hidden, true, "Präsentation beendet");
  } finally { globalThis.__leave(); store.del("u.beamer"); Object.assign(globalThis, saved); }
});

test("Quelltext: Eingabe direkt unter dem Umfragefeld, Ergebnisse zwischen Abstimmungsergebnis und den bisherigen Sitzungen; nur textContent", () => {
  const app = src("public/app.js");
  assert.ok(app.includes("main.append(live, pollVote.el, presRow, kiBox, hwBox);\n    pollVote.el.after(collectIn.el);"), "direkt nach dem Umfragefeld unter dem Live-Fenster");
  const iPoll = app.indexOf("main.append(pollRes.el);"), iCol = app.indexOf("main.append(collectRes.el);"), iUnit = app.indexOf("main.append(unitBox.el);");
  assert.ok(iPoll > 0 && iPoll < iCol && iCol < iUnit, "Abstimmungsergebnis → Wortwolke/Textbündel → bisherige Sitzungen");
  assert.ok(app.includes('sapi("POST", "/api/student/lessons/" + lessonId + "/collect", { body: { k, text } })'));
  assert.ok(app.includes("collectIn.set(st.active ? st.collect : null); pw.want(st.collectAt);"), "neu laden bei collectAt (derselbe Mechanismus wie pollAt)");
  assert.ok(app.includes("collectRes.update(r.collects);"));
  assert.ok(!/\.innerHTML\b/.test(src("public/collectview.js")), "nur textContent");
  const pres = src("public/presenter.js");
  assert.ok(/if \(pol\) polls\.push\(\{ n: i, \.\.\.pol \}\);\s*else \{[^}]*collectMarkOf\(lines, items\)/.test(pres), "beim Hochladen: eine Folie mit Umfrage ist nur Umfragefolie");
  assert.ok(pres.includes("collects: cols, collectsHand"));
});

test("keine Fehler in Ereignis-Handlern (Klicks, Tasten, Formulare) in den Tests oben", () => {
  assert.deepEqual((globalThis.__domErrors || []).map((e) => String(e && e.stack || e)), []);
});

/* ---------- Nachtrag 68, Änderung 1: Einträge für alle sichtbar ---------- */
test("Nachtrag 68 – Schüler:in: „Alle Begriffe“ erscheint, sobald die Lehrkraft die Einträge für alle sichtbar macht – live weiter wachsend; Entwurf und Fokus im Eingabefeld bleiben", async () => {
  store.del("u.collect." + K);
  const sc = V.studentCollect({ send: async () => ({ ok: true, used: 1, max: 3 }) });
  mount(sc.el);
  const base = { k: K, n: 2, kind: "cloud", q: Q, max: 3, open: true, locked: false, ended: false };
  sc.set(base);
  const sec = sc.el.querySelector("section.collectbox"), input = sc.el.querySelector("#collect-in"), all = sc.el.querySelector(".collect-allbox");
  assert.ok(all && all.hidden, "ohne „für alle“ verborgen");
  input.focus(); input.value = "Mitbest";
  sc.set({ ...base, forAll: true, total: 3, items: [{ t: "Freiheit", c: 2 }, { t: "Wahlen", c: 1 }] });
  assert.equal(sc.el.querySelector("section.collectbox"), sec, "nichts neu aufgebaut");
  assert.equal(input.value, "Mitbest"); assert.equal(document.activeElement, input, "Entwurf und Fokus bleiben");
  assert.ok(!all.hidden); assert.equal(all.getAttribute("aria-labelledby"), "collect-all-h"); assert.equal(sec.lastElementChild, all);
  assert.equal(all.querySelector("h3").textContent, C.COLLECT_STUDENT.allH.cloud);
  assert.equal(all.querySelector(".collect-all-note").textContent, C.COLLECT_STUDENT.allNote);
  assert.equal(all.querySelector(".collect-all-n").textContent, "3 Begriffe");
  assert.deepEqual($$(".cloud .cw-t", all).map((x) => x.textContent).sort(), ["Freiheit", "Wahlen"]);
  assert.equal(all.querySelector("ul.cloud").getAttribute("aria-label"), "Wortwolke: " + Q);
  assert.equal(sc.el.querySelector('p.sr-only[role="status"]').textContent, C.COLLECT_STUDENT.allSay.cloud, "einmal angesagt");
  // ein neuer Begriff (live): nur die Wolke ändert sich
  sc.set({ ...base, forAll: true, total: 4, items: [{ t: "Freiheit", c: 2 }, { t: "Mitbestimmung", c: 1 }, { t: "Wahlen", c: 1 }] });
  assert.equal(sc.el.querySelector("section.collectbox"), sec); assert.equal(input.value, "Mitbest"); assert.equal(document.activeElement, input);
  assert.deepEqual($$(".cloud .cw-t", all).map((x) => x.textContent).sort(), ["Freiheit", "Mitbestimmung", "Wahlen"]);
  assert.equal(all.querySelector(".collect-all-n").textContent, "4 Begriffe");
  assert.equal(sc.el.querySelector('p.sr-only[role="status"]').textContent, C.COLLECT_STUDENT.allSay.cloud, "nichts Neues angesagt");
  // gesperrt: die Einträge bleiben sichtbar
  sc.set({ ...base, open: false, locked: true, forAll: true, total: 4, items: [{ t: "Freiheit", c: 2 }, { t: "Mitbestimmung", c: 1 }, { t: "Wahlen", c: 1 }] });
  assert.ok(!sc.el.querySelector(".collect-allbox").hidden);
  // auf den Schülergeräten verborgen
  sc.set({ ...base });
  assert.ok(sc.el.querySelector(".collect-allbox").hidden); assert.ok(!/Freiheit|Mitbestimmung/.test(sc.el.textContent));
  assert.ok(!/\b(Sie|Ihre)\b/.test(C.COLLECT_STUDENT.allNote + C.COLLECT_STUDENT.allSay.cloud + C.COLLECT_STUDENT.allSay.texts), "Schüler:innen werden geduzt");
  document.activeElement.blur();
  // Textbündel: die Texte als Karten
  const tc = V.studentCollect({ send: async () => ({ ok: true, used: 1, max: 1 }) });
  mount(tc.el);
  tc.set({ k: "0123456789abcdef:5", n: 5, kind: "texts", q: QT, max: 1, open: true, locked: false, ended: false, forAll: true, total: 2, items: [{ id: "a1b2c3d4", t: "Eins\nzwei" }, { id: "b1b2c3d4", t: "Drei" }] });
  const ta = tc.el.querySelector(".collect-allbox");
  assert.equal(ta.querySelector("h3").textContent, "Alle Texte"); assert.equal(ta.querySelector(".collect-all-n").textContent, "2 Texte");
  assert.deepEqual($$(".textcards li", ta).map((x) => x.textContent), ["Eins\nzwei", "Drei"]);
  assert.equal(tc.el.querySelector('p.sr-only[role="status"]').textContent, "Textbündel: " + QT + " – du kannst jetzt unter der Präsentation einen kurzen Text schicken. " + C.COLLECT_STUDENT.allSay.texts,
    "neu geöffnet und schon für alle sichtbar: beides angesagt");
  store.del("u.collect." + K); store.del("u.collect.0123456789abcdef:5");
});

test("Nachtrag 68 – Präsentationsansicht: „Einträge für alle sichtbar machen“ (op „all“) – zeigt sie auch hier über der Folie; „Einträge auf den Schülergeräten verbergen“; am Beamer ausblenden nimmt beides zurück", async () => {
  const P = await openPresenter();
  try {
    P.state({ collect: teacherMsg() });
    const all = P.btn("cp-all");
    assert.equal(all.textContent, C.COLLECT_ALL_ON); assert.equal(all.getAttribute("aria-pressed"), null); assert.ok(!all.classList.contains("on"));
    assert.equal(all.previousElementSibling, P.btn("cp-show"), "direkt neben „Einträge zeigen“");
    all.focus(); all.click();
    assert.deepEqual(P.sent().at(-1), { t: "collect", op: "all", on: true });
    assert.equal(all.textContent, C.COLLECT_ALL_OFF); assert.ok(all.classList.contains("on")); assert.equal(document.activeElement, all);
    assert.equal(P.btn("cp-show").textContent, "Einträge ausblenden", "für alle heißt auch hier über der Folie (ein Bildschirm)");
    assert.ok(document.querySelector(".presenter .stage .bm-collect").classList.contains("shown"));
    assert.ok(P.pane.querySelector(".pv-msg").textContent.includes(C.collectAllText(false)));
    // der Server bestätigt
    P.state({ collect: teacherMsg({ shown: true, forAll: true }) });
    assert.equal(all.textContent, C.COLLECT_ALL_OFF);
    // auf den Schülergeräten verbergen: hier bleiben sie gezeigt
    all.click();
    assert.deepEqual(P.sent().at(-1), { t: "collect", op: "all", on: false });
    assert.equal(all.textContent, C.COLLECT_ALL_ON); assert.equal(P.btn("cp-show").textContent, "Einträge ausblenden");
    assert.ok(!P.pane.querySelector(".pv-msg").textContent.includes("für alle sichtbar"));
    // wieder für alle, dann „Einträge ausblenden“: beides zurück
    all.click();
    P.btn("cp-show").click();
    assert.deepEqual(P.sent().at(-1), { t: "collect", op: "show", on: false });
    assert.equal(all.textContent, C.COLLECT_ALL_ON); assert.ok(!all.classList.contains("on"));
    // beendet: kein „für alle“ (die Schüler:innen sehen die Sammlung dann ganz unten)
    P.state({ collect: teacherMsg({ open: false, ended: true }) });
    assert.equal(all.hidden, true);
    P.btn("cp-reopen").click();
    assert.equal(all.hidden, false, "wieder geöffnet: wieder da");
  } finally { P.pres.end(false); }
});

test("Nachtrag 68 – Präsentationsansicht mit Beamerfenster: „für alle“ schickt dem Beamerfenster die Einträge (nie ausgeblendete); die Statuszeile nennt Beamer und Schüler:innen", async () => {
  const P = await openPresenter();
  try {
    P.bc.onmessage({ data: { t: "following", bid: "beamer1", id: P.pid, vis: true } });
    P.state({ collect: teacherMsg() });
    const wire = () => P.posts.filter((m) => m.t === "collect" || m.t === "show").at(-1).collect;
    assert.equal(wire().items, undefined);
    P.btn("cp-all").click();
    assert.deepEqual(wire().items, [{ t: "Freiheit", c: 4 }, { t: "Wahlen", c: 2 }], "ohne den ausgeblendeten Eintrag");
    assert.equal(P.btn("cp-show").textContent, "Am Beamer ausblenden");
    assert.ok(P.pane.querySelector(".pv-msg").textContent.includes(C.collectAllText(true)));
    assert.equal(document.querySelector(".presenter .stage .bm-collect").hidden, true, "nicht über der eigenen Folie (der Beamer läuft getrennt)");
  } finally { P.pres.end(false); }
});
