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
  assert.equal(toggle("bis **[morgen]**.", "~~"), "bis ~~**[morgen]**~~.");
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

test("Formatieren: am Rand einer formatierten Stelle verdoppelt sich kein Zeichen; die Vorschau zeigt es", () => {
  assert.equal(toggle("**[foo] bar**", "**"), "[foo]** bar**");
  const bold = (t) => S.parsePortalMarkup(t)[0].runs.filter((r) => r.b).map((r) => r.text).join("");
  assert.equal(bold("foo** bar**"), " bar");
  assert.equal(bold("Lies den **Testtext** bis morgen."), "Testtext");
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
