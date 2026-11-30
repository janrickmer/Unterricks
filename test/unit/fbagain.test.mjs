// Nachtrag 45 (23.11.2026): Feibeitsblatt aus einer früheren Sitzung wieder gebraucht – Zeile in der Schüleransicht (public/fbagain.js) und Übergabe der
// Zwischenstand-PDF an das Feibeitsblatt nach dem Protokoll v1 (postMessage von Tab zu Tab: Bereitschaft, genau einmal senden, Antwort; Rückfall nach 10 s).
// Nachtrag 59 (30.11.2026): zwei gleichwertige Wege – „Ich habe einen Zwischenstand“ und „Ich habe noch keinen Zwischenstand“ (Code groß, „Code kopieren und
// Feibeitsblatt öffnen“ statt des kleinen „Von vorn beginnen“).
// Mit einem nachgebildeten Fenster (open, postMessage) und der Nachbildung des DOM; frei erfundene Inhalte.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
const { installDom, stubs } = await import("./fake-dom.mjs");
register(stubs);
const D = installDom({ hash: "#/schueler" });
const A = await import("../../public/fbagain.js");

const FB = "https://feibeitsblatt.example/", ORIGIN = "https://feibeitsblatt.example";
const pdf = (n = 200) => { const b = new Uint8Array(n); b.set([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]); return b.buffer; };
/* nachgebildetes Fenster: open → Tab (zeichnet postMessage auf), message-Ereignisse von außen */
function fakeWin({ block = false } = {}) {
  const ls = new Set(), opened = [];
  const win = {
    opened,
    open(url, target, feat) { if (block) return null; const tab = { url, target, feat, posted: [], postMessage(data, origin, transfer) { this.posted.push({ data, origin, transfer }); } }; opened.push(tab); return tab; },
    addEventListener(t, fn) { if (t === "message") ls.add(fn); },
    removeEventListener(t, fn) { if (t === "message") ls.delete(fn); },
    say(source, data, origin = ORIGIN) { for (const fn of [...ls]) fn({ origin, source, data }); },
    listeners: () => ls.size,
  };
  return win;
}

test("Datei prüfen: höchstens 5 MB, beginnt mit „%PDF-“; Adresse mit der Marke #von-unterricks", () => {
  assert.equal(A.draftPdfIssue(200, new Uint8Array(pdf())), "");
  assert.equal(A.draftPdfIssue(A.FB_AGAIN.maxBytes + 1, null), A.AGAIN_TEXT.tooBig);
  assert.equal(A.draftPdfIssue(0, null), A.AGAIN_TEXT.notPdf);
  assert.equal(A.draftPdfIssue(10, new TextEncoder().encode("Hallo Welt")), A.AGAIN_TEXT.notPdf);
  assert.equal(A.FB_AGAIN.maxBytes, 5 * 1024 * 1024, "= PDF_MAX_BYTES im Feibeitsblatt");
  assert.deepEqual(A.handoverTarget("https://feibeitsblatt.janrickmer.de/"), { href: "https://feibeitsblatt.janrickmer.de/#von-unterricks", origin: "https://feibeitsblatt.janrickmer.de" });
  assert.deepEqual(A.handoverTarget("http://localhost:8788/#alt"), { href: "http://localhost:8788/#von-unterricks", origin: "http://localhost:8788" });
  for (const u of ["", "javascript:alert(1)", "kaputt", null]) assert.equal(A.handoverTarget(u), null);
  assert.equal(A.AGAIN_TEXT.ok, "Dein Zwischenstand ist im Feibeitsblatt geöffnet.");
  assert.equal(A.AGAIN_TEXT.fallback, "Tippe im Feibeitsblatt auf „Zwischenstand-PDF hochladen“ und wähle deine PDF-Datei.");
});

test("Übergabe: neuer Tab ohne noopener, Bereitschaft nur aus diesem Tab und von seiner Herkunft, genau einmal gesendet (eine Kopie übertragen), Antwort ok", () => {
  const win = fakeWin(), states = [], buf = pdf();
  const run = A.fbHandover({ url: FB, name: "Zwischenstand – Wehrhafte Demokratie.pdf", buf, win, onStatus: (s) => states.push(s), readyMs: 60000 });
  assert.ok(run);
  const tab = win.opened[0];
  assert.deepEqual([tab.url, tab.target, tab.feat], [FB + "#von-unterricks", "_blank", undefined], "ohne noopener – das Feibeitsblatt antwortet über window.opener");
  assert.deepEqual(states, ["opening"]);
  win.say({ other: true }, { kind: "feibeitsblatt-bereit", v: 1 });                      // anderer Tab
  win.say(tab, { kind: "feibeitsblatt-bereit", v: 1 }, "https://boese.example");         // andere Herkunft
  win.say(tab, { kind: "feibeitsblatt-bereit", v: 2 });                                   // andere Fassung
  win.say(tab, "feibeitsblatt-bereit");
  assert.equal(tab.posted.length, 0);
  win.say(tab, { kind: "feibeitsblatt-bereit", v: 1 });
  win.say(tab, { kind: "feibeitsblatt-bereit", v: 1 });
  assert.equal(tab.posted.length, 1, "genau einmal");
  const p = tab.posted[0];
  assert.deepEqual([p.data.kind, p.data.v, p.data.name, p.origin], ["unterricks-zwischenstand", 1, "Zwischenstand – Wehrhafte Demokratie.pdf", ORIGIN]);
  assert.ok(p.data.pdf !== buf && p.data.pdf.byteLength === buf.byteLength && p.transfer.length === 1 && p.transfer[0] === p.data.pdf, "eine Kopie wird übertragen …");
  assert.ok(buf.byteLength > 0 && new Uint8Array(buf)[0] === 0x25, "… die gewählte Datei bleibt für einen weiteren Versuch erhalten");
  assert.deepEqual(states, ["opening", "sending"]);
  win.say(tab, { kind: "feibeitsblatt-zwischenstand-angekommen", v: 1, ok: true }, "https://boese.example");
  assert.deepEqual(states, ["opening", "sending"]);
  win.say(tab, { kind: "feibeitsblatt-zwischenstand-angekommen", v: 1, ok: true });
  assert.deepEqual(states, ["opening", "sending", "ok"]);
  assert.equal(win.listeners(), 0, "danach hört die Seite nicht mehr zu");
});

test("Übergabe: ok:false (z. B. beschäftigt) und keine Bereitschaft binnen 10 s → Anleitung; eine verspätete Bereitschaft wird noch übergeben; blockierter Tab", async () => {
  let win = fakeWin(), states = [];
  A.fbHandover({ url: FB, name: "a.pdf", buf: pdf(), win, onStatus: (s, g) => states.push(g ? s + ":" + g : s) });
  win.say(win.opened[0], { kind: "feibeitsblatt-bereit", v: 1 });
  win.say(win.opened[0], { kind: "feibeitsblatt-zwischenstand-angekommen", v: 1, ok: false, grund: "beschaeftigt" });
  assert.deepEqual(states, ["opening", "sending", "fallback:beschaeftigt"]);
  // älteres Feibeitsblatt ohne Übergabe: nach readyMs die Anleitung (der Tab ist schon offen)
  win = fakeWin(); states = [];
  A.fbHandover({ url: FB, name: "a.pdf", buf: pdf(), win, onStatus: (s) => states.push(s), readyMs: 20, listenMs: 2000 });
  await D.sleep(60);
  assert.deepEqual(states, ["opening", "fallback"]);
  win.say(win.opened[0], { kind: "feibeitsblatt-bereit", v: 1 });
  assert.equal(win.opened[0].posted.length, 1, "kommt die Bereitschaft doch noch, wird übergeben");
  win.say(win.opened[0], { kind: "feibeitsblatt-zwischenstand-angekommen", v: 1, ok: true });
  assert.deepEqual(states, ["opening", "fallback", "sending", "ok"]);
  // Antwort ohne vorheriges Senden zählt nicht
  win = fakeWin(); states = [];
  A.fbHandover({ url: FB, name: "a.pdf", buf: pdf(), win, onStatus: (s) => states.push(s) });
  win.say(win.opened[0], { kind: "feibeitsblatt-zwischenstand-angekommen", v: 1, ok: true });
  assert.deepEqual(states, ["opening"]);
  // Pop-up blockiert: nichts gesendet, nichts zugehört
  win = fakeWin({ block: true }); states = [];
  assert.equal(A.fbHandover({ url: FB, name: "a.pdf", buf: pdf(), win, onStatus: (s) => states.push(s) }), null);
  assert.deepEqual(states, ["blocked"]); assert.equal(win.listeners(), 0);
});

test("Zeile der Schüleransicht: Kopf für beide Wege, zwei Kästen als Gruppen mit Namen; erster Weg: Feld für die PDF, Knopf erst mit gültiger Datei, Übergabe mit Meldungen", async () => {
  const win = fakeWin(), leaves = [];
  const el = A.fbAgainItem({ code: "WHD4KT", title: "Die wehrhafte Demokratie", again: true }, FB, { leave: (fn) => leaves.push(fn), win });
  document.getElementById("app").append(el);
  const $ = (s) => el.querySelector(s);
  const named = (g) => document.getElementById(g.getAttribute("aria-labelledby")).textContent;
  // gemeinsamer Kopf: Titel, Abzeichen, ein Satz für beide Wege – ohne zu behaupten, dass jede:r das Blatt schon kennt (wer gefehlt hat, kennt es nicht)
  assert.equal(el.getAttribute("role"), "group"); assert.equal(named(el), "Die wehrhafte Demokratie");
  assert.equal($(".name").textContent, "Die wehrhafte Demokratie");
  assert.equal($(".badge.again").textContent, "Wieder gebraucht");
  assert.equal($(".fba-intro").textContent, "Dieses Feibeitsblatt gab es schon in einer früheren Sitzung. Wähle einen der beiden Wege:");
  assert.ok(!/kennst du|kennt ihr|schon bearbeitet/.test($(".fba-intro").textContent));
  // zwei Kästen in .fba-ways, je eine Gruppe mit Namen; bewusst keine Überschriften (Ebene hinge von der Umgebung ab: h2 „Material“ bzw. Station h3)
  const ways = el.querySelectorAll(".fba-ways > .fba-way");
  assert.equal(ways.length, 2);
  assert.ok(ways[0].classList.contains("fba-have") && ways[1].classList.contains("fba-new"));
  assert.deepEqual(ways.map((g) => [g.getAttribute("role"), named(g)]), [["group", "Ich habe einen Zwischenstand"], ["group", "Ich habe noch keinen Zwischenstand"]]);
  assert.equal(el.querySelectorAll("h1, h2, h3, h4, h5, h6").length, 0);
  assert.equal(ways[0].querySelector(".fba-waytext").textContent, "Wähle die Zwischenstand-PDF aus, die du im Feibeitsblatt gespeichert hast – damit arbeitest du dort weiter.");
  assert.equal(ways[1].querySelector(".fba-waytext").textContent, "Zum Beispiel, weil du gefehlt hast – oder wenn du von vorn beginnen möchtest. Öffne das Feibeitsblatt mit diesem Code:");
  // kein „Von vorn beginnen“ mehr (der zweite Weg ersetzt ihn)
  assert.equal($(".fba-restart"), null); assert.equal($(".fba-foot"), null);
  assert.ok(!("restart" in A.AGAIN_TEXT) && !("restartHint" in A.AGAIN_TEXT));
  assert.ok(![...el.querySelectorAll("button")].some((b) => b.textContent.includes("Von vorn beginnen")));
  // erster Weg: alles zum Zwischenstand steht im ersten Kasten
  for (const sel of ["label.fba-pick", ".fba-chosen", ".fba-err", ".fba-go", ".fba-status"]) assert.ok(!!ways[0].querySelector(sel) && !ways[1].querySelector(sel), sel);
  const input = $("input.fba-file");
  assert.equal(input.getAttribute("type"), "file"); assert.equal(input.getAttribute("accept"), "application/pdf,.pdf");
  assert.equal(input.closest("label.fba-pick").textContent, "Zwischenstand-PDF auswählen", "das Feld nennt sich selbst (Name des Dateifelds)");
  const desc = input.getAttribute("aria-describedby").split(" ").map((id) => document.getElementById(id));
  assert.ok(desc.length === 2 && desc[0] === ways[0].querySelector(".fba-waytext") && desc[1] === $(".fba-err"), "das Dateifeld beschreiben der Satz des ersten Kastens und die Fehlermeldung");
  assert.equal($(".fba-go").hidden, true, "ohne Datei kein Knopf");
  // falsche Datei per Ablegen
  const drop = (file) => D.fire($(".fba-pick"), "drop", { dataTransfer: { files: [file] } });
  drop({ name: "foto.jpg", size: 30, arrayBuffer: async () => new TextEncoder().encode("JFIF und mehr").buffer });
  await D.sleep(5);
  assert.equal($(".fba-err").textContent, A.AGAIN_TEXT.notPdf); assert.equal($(".fba-go").hidden, true);
  drop({ name: "riesig.pdf", size: 6 * 1024 * 1024, arrayBuffer: async () => { throw new Error("nicht lesen"); } });
  await D.sleep(5);
  assert.equal($(".fba-err").textContent, A.AGAIN_TEXT.tooBig);
  // richtige Datei
  drop({ name: "Zwischenstand.pdf", size: 200, arrayBuffer: async () => pdf() });
  await D.sleep(5);
  assert.equal($(".fba-err").textContent, ""); assert.equal($(".fba-go").hidden, false);
  assert.ok($(".fba-chosen").textContent.includes("Zwischenstand.pdf") && $(".fba-picktext").textContent === "Andere Datei wählen");
  assert.equal($(".fba-go").textContent, "Im Feibeitsblatt weiterarbeiten");
  D.userClick($(".fba-go"));
  const tab = win.opened[0];
  assert.equal(tab.url, FB + "#von-unterricks");
  assert.equal($(".fba-status").textContent, A.AGAIN_TEXT.opening);
  assert.ok(document.activeElement === $(".fba-go"));
  win.say(tab, { kind: "feibeitsblatt-bereit", v: 1 });
  assert.equal(tab.posted[0].data.name, "Zwischenstand.pdf");
  assert.equal($(".fba-status").textContent, A.AGAIN_TEXT.sending);
  assert.equal($(".fba-go").hidden, true, "übergeben: die Datei ist weg (für einen neuen Versuch wieder wählen)");
  assert.ok(document.activeElement === $(".fba-status"), "der Knopf verschwindet mit dem Fokus darauf: die Statuszeile bekommt ihn (Befund der Gegenprüfung)");
  assert.equal($(".fba-status").getAttribute("tabindex"), "-1");
  win.say(tab, { kind: "feibeitsblatt-zwischenstand-angekommen", v: 1, ok: true });
  assert.equal($(".fba-status").textContent, "Dein Zwischenstand ist im Feibeitsblatt geöffnet.");
  assert.equal($(".fba-status").getAttribute("role"), "status");
  assert.equal(leaves.length, 1, "beim Verlassen der Seite: Übergabe beenden, Datei vergessen");
  el.remove();
});

test("Zweiter Weg „Ich habe noch keinen Zwischenstand“: groß der Code, „Code kopieren und Feibeitsblatt öffnen“ – Tab mit noopener direkt im Klick, Code kopiert, Meldung", async () => {
  const win = fakeWin();
  const el = A.fbAgainItem({ code: "WAH2LN", title: "Wahlen in Deutschland", again: true }, FB, { win });
  document.getElementById("app").append(el);
  const box = el.querySelector(".fba-new"), $ = (s) => box.querySelector(s);
  assert.equal($(".fba-code").textContent, "Feibeitsblatt-Code WAH-2LN", "vorgelesen mit Leerzeichen zwischen Bezeichnung und Code");
  assert.equal($(".fba-codelbl").textContent, "Feibeitsblatt-Code ");
  const val = $(".fba-codeval");
  assert.equal(val.textContent, "WAH-2LN"); assert.ok(val.classList.contains("mono"), "Code in Mono (Größe in styles.css)");
  const open = $("button.fba-open");
  assert.equal(open.textContent, "Code kopieren und Feibeitsblatt öffnen", "wie bei jedem anderen Feibeitsblatt");
  assert.equal(open.getAttribute("type"), "button"); assert.ok(open.classList.contains("btn") && !open.classList.contains("small"), "≥ 44 px (kein .btn.small)");
  assert.ok(document.getElementById(open.getAttribute("aria-describedby")) === $(".fba-code"), "der Knopf nennt den Code (Beschreibung)");
  assert.equal(A.AGAIN_TEXT.open, "Code kopieren und Feibeitsblatt öffnen");
  // Vorher aus einem anderen Test in der Zwischenablage: leeren
  D.clip.text = "";
  const toasts = document.getElementById("toasts");
  while (toasts.firstChild) toasts.firstChild.remove();
  D.userClick(open);
  assert.equal(win.opened.length, 1, "der Tab geht direkt im Klick auf – vor jedem await (iPad-Safari blockiert ihn sonst)");
  assert.deepEqual([win.opened[0].url, win.opened[0].target, win.opened[0].feat], [FB, "_blank", "noopener"], "ohne Marke und mit noopener – keine Übergabe");
  await D.sleep(5);
  assert.equal(D.clip.text, "WAH-2LN");
  assert.equal(toasts.lastElementChild && toasts.lastElementChild.textContent, "Code WAH-2LN kopiert – füge ihn im Feibeitsblatt ein.");
  assert.ok(document.activeElement === open, "der Fokus bleibt auf dem Knopf");
  // Kopieren scheitert (z. B. keine Berechtigung; wie im Browser nimmt ein ausgewähltes, wieder entferntes Textfeld dem Knopf den Fokus): Meldung zum
  // Eintippen, der Knopf bekommt den Fokus zurück
  const keep = navigator.clipboard.writeText, exec = document.execCommand;
  navigator.clipboard.writeText = async () => { const t = document.createElement("textarea"); document.body.append(t); t.focus(); t.remove(); throw new Error("verweigert"); };
  document.execCommand = () => false;
  try {
    D.userClick(open);
    assert.equal(win.opened.length, 2);
    await D.sleep(5);
    assert.equal(toasts.lastElementChild.textContent, "Bitte den Code WAH-2LN im Feibeitsblatt eintippen.");
    assert.ok(document.activeElement === open, "der Fokus geht nicht verloren");
  } finally { navigator.clipboard.writeText = keep; document.execCommand = exec; }
  el.remove();
});

test("Fokus bleibt, wo er ist, wenn er nicht auf dem Knopf lag; ohne Fokus auf dem Knopf kein Sprung", async () => {
  const win = fakeWin();
  const el = A.fbAgainItem({ code: "GWT4KQ", title: "Gewaltenteilung", again: true }, FB, { win });
  document.getElementById("app").append(el);
  const $ = (s) => el.querySelector(s);
  D.fire($(".fba-pick"), "drop", { dataTransfer: { files: [{ name: "z.pdf", size: 200, arrayBuffer: async () => pdf() }] } });
  await D.sleep(5);
  $(".fba-go").click();                 // per Skript, der Fokus liegt woanders
  const other = $(".fba-open"); other.focus();
  assert.ok(document.activeElement === other);
  win.say(win.opened[0], { kind: "feibeitsblatt-bereit", v: 1 });
  assert.equal($(".fba-go").hidden, true);
  assert.ok(document.activeElement === other, "kein Sprung, wenn der Fokus nicht auf dem Knopf lag");
});

test("„neu“ (Nachtrag 44) steht am Titel des wieder gebrauchten Feibeitsblatts, nicht unter den Kästen (Befund der Gegenprüfung zu Nachtrag 59)", () => {
  // app.js fill() hängt bei neu erschienenem Material „neu“ ans Ende von „.main“ der Zeile – genau diese Stelle ist hier nachgebildet
  const app = readFileSync(new URL("../../public/app.js", import.meta.url), "utf8");
  assert.ok(app.includes('const m = row.querySelector(".main"); if (m) m.append(h("span", { class: "badge neu", text: "neu" }));'),
    "app.js hängt „neu“ ans Ende von .main – ändert sich das, hier und in fbagain.js (.fba-body) nachziehen");
  const el = A.fbAgainItem({ code: "NEU4KQ", title: "Föderalismus", again: true }, FB, { win: fakeWin() });
  document.getElementById("app").append(el);
  const m = el.querySelector(".main");
  assert.deepEqual(m.children.map((c) => c.className), ["name", "meta"], ".main trägt nur Titel und Meta-Zeile");
  assert.ok(!m.querySelector(".fba-intro") && !m.querySelector(".fba-ways"), "Einleitung und Kästen stehen nicht in .main");
  assert.ok(m.parentNode.classList.contains("fba-body") && m.parentNode.parentNode === el);
  assert.deepEqual(m.parentNode.children.map((c) => c.className), ["main", "fba-intro", "fba-ways"]);
  el.classList.add("fresh");
  const b = document.createElement("span"); b.className = "badge neu"; b.textContent = "neu";
  el.querySelector(".main").append(b);
  assert.ok(b.previousElementSibling === el.querySelector(".meta"), "direkt unter der Meta-Zeile („Wieder gebraucht · …“)");
  assert.ok(b.compareDocumentPosition(el.querySelector(".fba-intro")) & 4, "vor dem Einleitungssatz – auch beim Vorlesen");
  assert.ok(b.compareDocumentPosition(el.querySelector(".fba-new")) & 4);
  assert.ok(el.querySelector(".badge.neu") === b, "fill() findet es zum Entfernen wieder");
  // Gestaltung: .fba-body übernimmt die Rolle von .item .main in der Flex-Zeile (wächst, darf schmaler werden als sein Inhalt)
  const css = readFileSync(new URL("../../public/styles.css", import.meta.url), "utf8");
  assert.ok(css.includes(".item.fbagain > .fba-body { flex: 1 1 auto; min-width: 0; }"));
  el.remove();
});
