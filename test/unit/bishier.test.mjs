// Umbau 4.H2 (Wunsch 6): Fenster nach „Bis hier gezeigt“ – Formatieren am Hausaufgabenfeld (toggleMark) und die linke Seite (markedPlanView).
import { test } from "node:test";
import assert from "node:assert/strict";
import * as S from "../../public/shared.js";

// [ ] in der Eingabe = Auswahl (| = Schreibmarke); → Ergebnis in derselben Schreibweise
function toggle(input, mark) {
  const caret = input.indexOf("|");
  const value = caret >= 0 ? input.replace("|", "") : input.replace("[", "").replace("]", "");
  const start = caret >= 0 ? caret : input.indexOf("["), end = caret >= 0 ? caret : input.indexOf("]") - 1;
  const r = S.toggleMark(value, start, end, mark);
  if (!r) return null;
  const out = value.slice(0, r.from) + r.insert + value.slice(r.to);
  return r.start === r.end ? out.slice(0, r.start) + "|" + out.slice(r.start) : out.slice(0, r.start) + "[" + out.slice(r.start, r.end) + "]" + out.slice(r.end);
}

test("Formatieren: an, aus (zweiter Klick), andere Zeichen bleiben", () => {
  assert.equal(toggle("Lies den [Testtext] bis morgen.", "**"), "Lies den **[Testtext]** bis morgen.");
  assert.equal(toggle("Lies den **[Testtext]** bis morgen.", "**"), "Lies den [Testtext] bis morgen.");
  assert.equal(toggle("Lies den [**Testtext**] bis morgen.", "**"), "Lies den [Testtext] bis morgen.");
  assert.equal(toggle("bis [morgen].", "__"), "bis __[morgen]__.");
  assert.equal(toggle("bis **[morgen]**.", "~~"), "bis **~~[morgen]~~**.");
  assert.equal(toggle("bis ~~**[morgen]**~~.", "**"), "bis ~~[morgen]~~.");
  // Leerzeichen am Rand bleiben draußen
  assert.equal(toggle("a[ b ]c", "**"), "a **[b]** c");
});

test("Formatieren: mehrere Zeilen je für sich, „- “ bleibt außerhalb, leere Zeilen bleiben", () => {
  assert.equal(toggle("[- eins\n\n- zwei]", "**"), "- **[eins**\n\n- **zwei]**");
  assert.equal(toggle("- **[eins**\n\n- **zwei]**", "**"), "- [eins\n\n- zwei]");
  // nur eine Zeile schon fett: die andere wird es auch (nicht umgekehrt)
  assert.equal(toggle("[**a**\nb]", "**"), "**[a**\n**b]**");
  // Auswahl endet am Anfang der nächsten Zeile: diese bleibt unberührt
  assert.equal(toggle("[eins\n]zwei", "~~"), "~~[eins]~~\nzwei");
  assert.equal(toggle("x\n[- ]y", "**"), null);
});

test("Formatieren: ohne Auswahl beide Zeichen an die Schreibmarke, noch einmal nimmt sie weg", () => {
  assert.equal(toggle("ab|cd", "**"), "ab**|**cd");
  assert.equal(toggle("ab**|**cd", "**"), "ab|cd");
  assert.equal(toggle("|", "__"), "__|__");
});

test("Formatieren: trifft die Auswahl eine formatierte Stelle nur teilweise, bleiben keine Zeichen als Text stehen", () => {
  assert.equal(toggle("a [**b] c** d", "**"), "a [b] **c** d");   // das Ausgewählte ist schon fett: es wird wieder normal
  assert.equal(toggle("[a **b] c** d", "**"), "**[a b] c** d");
  assert.equal(toggle("a **[b** c]", "**"), "a **[b c]**");
  assert.equal(toggle("**[foo] bar**", "**"), "[foo] **bar**");
  assert.equal(toggle("**a [b] c**", "**"), "**a** [b] **c**");
  // Lücken zum Ausfüllen (Unterstriche ohne Gegenstück) und „-->“ bleiben Text
  assert.equal(toggle("______ [Wort]", "__"), "______ __[Wort]__");
});

test("Formatieren: auch die äußere von mehreren Formatierungen lässt sich ohne Reste wegnehmen", () => {
  let t = toggle("[morgen]", "~~");
  for (const mark of ["**", "~~"]) t = toggle(t, mark);
  assert.equal(t, "**[morgen]**");
  assert.equal(toggle("~~**[morgen]**~~", "~~"), "**[morgen]**");
  assert.equal(toggle("**~~__[morgen]__~~**", "**"), "__~~[morgen]~~__");
  assert.equal(toggle("~~**[ab] cd**~~", "~~"), "**[ab] ~~cd~~**");
});

test("Formatieren: mit Unterstrichen im Text (Lücken, „Schüler_innen“) bleiben keine Zeichen sichtbar und der Text derselbe", () => {
  const shown = (t, key) => S.parsePortalMarkup(t)[0].runs.filter((r) => r[key]).map((r) => r.text).join("");
  const text = (t) => S.parsePortalMarkup(t)[0].runs.map((r) => r.text).join("");
  const gap = toggle("______ [Wort]", "__").replace(/[[\]]/g, "");
  assert.equal(shown(gap, "u"), "Wort"); assert.equal(text(gap), "______ Wort");
  assert.equal(shown("Fülle ______ aus und __lies__", "u"), "lies");
  // Unterstreichen über eine Lücke hinweg: die Lücke bleibt, wie sie ist, die Wörter daneben werden unterstrichen
  for (const t of ["______ ist rot", "Fülle ______ aus"]) {
    const once = toggle("[" + t + "]", "__"), raw = once.replace(/[[\]]/g, "");
    assert.equal(text(raw), t, once); assert.ok(shown(raw, "u").length, once);
    assert.equal(toggle(once, "__").replace(/[[\]]/g, ""), t);
  }
  // Satzzeichen an der Lücke bleiben wie die Lücke ohne Unterstrich
  const dot = toggle("[Die Hauptstadt ist ______.]", "__").replace(/[[\]]/g, "");
  assert.equal(text(dot), "Die Hauptstadt ist ______."); assert.equal(shown(dot, "u"), "Die Hauptstadt ist");
  // eine Zeile, die sich nicht ohne Schaden schreiben lässt, bleibt stehen – die anderen werden formatiert
  assert.equal(toggle("[eins\nName:___Wort]", "__").replace(/[[\]]/g, ""), "__eins__\nName:___Wort");
  // auch mit so einer Zeile in der Mitte nimmt der zweite Klick die Unterstreichung wieder weg
  const three = "[eins\nDie Haupt___stadt\nzwei]", set = toggle(three, "__");
  assert.equal(set.replace(/[[\]]/g, ""), "__eins__\nDie Haupt___stadt\n__zwei__");
  assert.equal(toggle(set, "__"), three);
  // unmittelbar an der Lücke ginge es nur auf Kosten des Texts: dann passiert nichts
  assert.equal(S.toggleMark("Name:___Wort", 8, 12, "__"), null);
  const gender = toggle("[Schüler_innen] lesen", "**").replace(/[[\]]/g, "");
  assert.equal(shown(gender, "b"), "Schülerinnen"); assert.ok(!text(gender).includes("*"), text(gender));
  // der zweite Klick stellt den Text wieder her
  assert.equal(toggle(toggle("[Schüler_innen] lesen", "**"), "**"), "[Schüler_innen] lesen");
});

test("Links: ein schließendes Zeichen direkt dahinter gehört nicht zur Adresse – auch mit Satzzeichen", () => {
  const link = (t) => S.parsePortalMarkup(t)[0].runs.filter((r) => r.href).map((r) => r.href);
  assert.deepEqual(link("**Schau https://example.org/video**."), ["https://example.org/video"]);
  // beim Formatieren bleibt die Adresse dieselbe wie vorher (samt Punkt dahinter)
  assert.deepEqual(link(toggle("[Schau https://example.org/video].", "**").replace(/[[\]]/g, "")), link("Schau https://example.org/video."));
  assert.deepEqual(link("**~~https://example.org/a~~**, dann"), ["https://example.org/a"]);
  assert.deepEqual(link("__https://example.org/a__"), ["https://example.org/a"]);
  // ohne offene Marke davor bleibt die Adresse, wie sie ist
  assert.deepEqual(link("https://example.org/a__b--"), ["https://example.org/a__b--"]);
  assert.deepEqual(link("__Video:__ https://example.org/v=abc__"), ["https://example.org/v=abc__"]);
  // die Adresse selbst wird beim Formatieren nicht zerlegt
  assert.equal(toggle("[https://example.org/a__b__c]", "__"), "__[https://example.org/a__b__c]__");
});

test("Kopieren fürs Schulportal: die Zeichen gehen nicht verloren und stehen nicht doppelt", () => {
  const out = S.homeworkForPortal("**Lies** M2.\n- ~~Kurz~~ __antworten__", "ABC234", "2027-01-14");
  assert.ok(out.includes("- **Lies** M2.\n- ~~Kurz~~ __antworten__"), out);
});

const PLAN = "**1) TOP 10**\n\n**2) Partnerarbeit**\n- Aufgabe\n\n**3) Sicherung**\n- Tafelbild";
test("linke Seite mit Zwischenstopp: nur der Teil davor", () => {
  const v = S.markedPlanView(S.insertStop(PLAN, 5).text);
  assert.equal(v.stop, true);
  assert.equal(v.until, "2) Partnerarbeit");
  assert.equal(v.text, "**1) TOP 10**\n\n**2) Partnerarbeit**\n- Aufgabe");
});

test("linke Seite: geschafft (kein Zwischenstopp) = der ganze Eintrag; vor der ersten Phase nichts", () => {
  const v = S.markedPlanView(PLAN);
  assert.deepEqual([v.stop, v.text, v.heads.length, v.until], [false, PLAN, 3, "3) Sicherung"]);
  const none = S.markedPlanView("Thema: Wahlen\n" + S.insertStop(PLAN, 0).text);
  assert.deepEqual([none.stop, none.text, none.until], [true, "", ""]);
});

test("linke Seite ohne nummerierte Phasen: keine Auswahl, der Eintrag bis zu einem Zwischenstopp", () => {
  const v = S.markedPlanView("Einstieg\n- Bild\nSicherung");
  assert.deepEqual([v.heads.length, v.stop, v.text], [0, false, "Einstieg\n- Bild\nSicherung"]);
  assert.equal(S.markedPlanView(S.insertStop("Einstieg\n- Bild\nSicherung", 2).text).text, "Einstieg\n- Bild");
});

test("Kollegiumsansicht: die Hausaufgabe steht formatiert da, ohne sichtbare Zeichen", async () => {
  const { installDom, stubs } = await import("./fake-dom.mjs");
  const { register } = await import("node:module");
  installDom({ hash: "#/kollegium/x" }); register(stubs);
  const CV = await import("../../public/colleague.js");
  const el = CV.lessonDom("t", { id: "l", title: "Wahlen", portal: "", homework: "**Lies** M2.\n- ~~kurz~~ __antworten__", files: [], sheets: [] }, false);
  const text = el.textContent;
  assert.ok(text.includes("Lies M2.") && text.includes("kurz antworten") && !/\*\*|~~|__/.test(text), text);
  for (const [tag, want] of [["strong", "Lies"], ["em", "kurz"], ["u", "antworten"]]) assert.ok([...el.querySelectorAll(tag)].some((x) => x.textContent === want), tag);
});
