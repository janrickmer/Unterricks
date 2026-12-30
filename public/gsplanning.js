// gsplanning.js – Prompts für Claude in der Grundschule (Wunsch der Lehrkraft vom 12.11.2026): Einheit planen. Gemeinsam für Browser und
// Worker (keine DOM-Zugriffe). Die Kinder arbeiten nicht digital: nur analoges, ausdruckbares Material.
import { fmtDay, SYSTEM_PROMPT_ROLE, UNIT_RULE_BASE, materialDesignText, summarySaveStep, SUMMARY_FALLBACK, berlinToday, CARD_PRINT, printFileName } from "./shared.js";
import { lessonSlots, paramsText, rowNumber, freeSlots, normalizeParams, stopCarrySection, stopCarryStep, stopFallbackText, freeDaysInRange, freeBreakOf, freeRowNote, reviseItems, reviseKind, keptOf, revisionFacts, revisionSteps, planCheckText, REVISED_ASK } from "./planning.js";
import { bringSaveStep } from "./bring.js";
import { shareSaveStep } from "./sharelib.js";
import { teacherPlanSaveStep, TEACHER_PLAN_TITLE } from "./teacherplan.js";
import { gsStepsSaveStep, GS_STEPS_TITLE, GS_STEPS_TOOL } from "./gssteps.js";

export const GS_RULE = "In der Grundschule arbeiten die Kinder nicht digital: Plane ausschließlich analoges Material (ausdruckbare Arbeitsblätter, Bildkarten, Tafel- und Bodenbilder) – keine Feibeitsblätter, keine Escape-Rooms, keine Online-Aufgaben, keine Präsentation zum Mitverfolgen.";

/* ---------- Prompt für Claude: Unterrichtseinheit eines Grundschulkurses planen (claude.ai + Connector) ----------
 * ctx = {unitId, course (Kurs wie vom Server: subjectName, description, gradeText, …), title, params, slots, bases: [Titel], missing: [Text], classSize,
 * hasSessions (die Einheit hat schon Sitzungen → Claude speichert mit der uid jeder Stunde)} */
export function claudeGsUnitPrompt(ctx) {
  const c = ctx.course || {}, slots = lessonSlots(ctx.slots || []), fach = c.subjectName || "Religion";
  const list = slots.map((s, i) => (i + 1) + ". " + fmtDay(s.date) + (s.time ? " " + s.time : "") + " (" + s.minutes + " min)").join("\n");
  const steps = [
    "1. Rufe zuerst mit dem Connector „Unterricks“ `get_planning_basis` für die Einheit " + ctx.unitId + " auf und lies die Planungsgrundlagen gründlich. Beziehe dich bei allen Vorschlägen auf die Vorgaben zu den Unterrichtsinhalten dieses Jahrgangs.",
    "2. Kläre mit mir kurz Thema und Schwerpunkt der Einheit im Rahmen der Vorgaben und warte auf meine Entscheidung.",
    "3. Schlage mir **drei** zentrale Lernaufgaben vor (kompetenzorientiert, grundschulgerecht, mit einem Lernprodukt der Kinder, z. B. ein gestaltetes Bild, ein kleines Buch, ein Bodenbild oder ein Rollenspiel). Die zentrale Lernaufgabe ist das Ziel der Unterrichtseinheit. Warte, bis ich eine festlege – ohne festgelegte Lernaufgabe entwickelst du noch keinen Ablauf.",
    "4. Entwickle dann das **Leupold-Schema**: links die Ausgangslage der Lerngruppe (Lernvoraussetzungen und angestrebter Kompetenzschwerpunkt), in der Mitte die Lernschritte der Einheit als Abfolge von Paaren aus Tätigkeitsbeschreibung in kindgerechter Sprache und knappem Schritt-Titel, rechts die festgelegte Lernaufgabe. Die Lernschritte führen folgerichtig von der Ausgangslage zur Lernaufgabe.",
    "5. Stelle darauf aufbauend den Ablauf der Unterrichtseinheit **tabellarisch** dar: genau " + slots.length + " Zeilen, eine je verfügbarer Sitzung in zeitlicher Reihenfolge. Spalte 1: Stundenfrage, Spalte 2: grober Stundenablauf in Stichpunkten (kurze Phasen, Sitzkreis, Erzählung, Bewegung, Gestalten). Ordne jede Stunde einem Lernschritt zu; die letzten Stunden münden in die zentrale Lernaufgabe.",
    "6. Wenn ich zufrieden bin, speichere das Ergebnis mit `save_unit_plan` in der Einheit " + ctx.unitId + " (Planungsgrundlage, Lernaufgabe, Ausgangslage, Lernschritte und die Stunden mit Stundenfrage, Ablauf und Nummer des Lernschritts). Ich prüfe und bearbeite den Plan danach in der Plattform; die Sitzungen legt die Plattform mit den Terminen an." +
      // Einheit mit Sitzungen: ohne uid lehnt die Plattform den Plan ab (Abschlussprüfung F17)
      (ctx.hasSessions ? " Diese Einheit hat schon Sitzungen: Rufe vorher `get_unit` für die Einheit " + ctx.unitId + " auf und gib beim Speichern bei jeder Stunde, die bleibt, ihre `uid` von dort an – sie behält ihre Sitzung samt Verlaufsplan und Material; Stunden ohne `uid` sind neu. Eine Stunde, deren Sitzung schon geplant ist, darf nicht wegfallen; ganz ohne `uid` speichert die Plattform nicht." : ""),
  ];
  return [
    "Du bist eine erfahrene Fachdidaktikerin bzw. ein erfahrener Fachdidaktiker für " + fach + " an einer Grundschule in Hessen und planst mit mir eine Unterrichtseinheit. Arbeite gründlich, fachlich korrekt, kindgerecht und dialogisch: Gehe Schritt für Schritt vor und warte an den markierten Stellen auf meine Entscheidung.",
    "",
    "## Rahmendaten (von der Plattform erfasst)",
    "- Fach: " + fach + " (Grundschule)",
    c.description ? "- Ziel des Unterrichts in diesem Kurs (Beschreibung der Lehrkraft): " + c.description.replace(/\s*\n\s*/g, " ") : "",
    "- Lerngruppe: " + (c.gradeText || "Grundschule"),
    Number.isInteger(ctx.classSize) ? "- Schülerzahl: " + ctx.classSize + " Kinder (laut Kurseinstellungen)" : "",
    ctx.title ? "- Thema/Arbeitstitel der Einheit: " + ctx.title : "- Thema: noch offen (aus den Vorgaben ableiten und mit mir abstimmen)",
    paramsText(ctx.params, { exam: false }).split("\n").filter(Boolean).map((l) => "- " + l).join("\n"),
    "- Verfügbare Sitzungen bis zum Ende der Einheit: " + slots.length + (slots.length ? "\n" + list : ""),
    "",
    "## Vorgaben",
    "- " + GS_RULE,
    ctx.bases && ctx.bases.length ? "- Hinterlegte Planungsgrundlagen: " + ctx.bases.join("; ") : "- Es sind noch keine Planungsgrundlagen hinterlegt – sage mir, welche Dateien fehlen, und plane bis dahin nur mit ausdrücklich gekennzeichneten Annahmen.",
    ctx.missing && ctx.missing.length ? "- Es fehlen noch: " + ctx.missing.join("; ") + " – kennzeichne, wo du deshalb ohne Vorgabe planst." : "",
    "- Nenne nie Namen von Kindern.",
    "",
    "## Vorgehen",
    ...steps,
    "",
    "Falls der Connector „Unterricks“ in diesem Chat nicht verfügbar ist, sage es mir sofort (er muss in claude.ai unter „Connectors“ eingerichtet und im Chat aktiviert sein).",
  ].filter((l) => l !== "").join("\n").replace(/\n{3,}/g, "\n\n");
}

/* ---------- Sitzungen der Grundschule (Verlaufsplan statt Schulportal-Eintrag) ---------- */
// Zusätzliche Gestaltungsregeln für Material der Grundschule (gehen den allgemeinen Regeln vor)
export const GS_MATERIAL_RULES = [
  "Grundschule: gut lesbare Druckschrift ab 16 pt (Jahrgang 1/2: 18–22 pt), kurze Sätze, viel Weißraum, große Abbildungen als Inline-SVG.",
  "Arbeitsanweisungen in einfacher Sprache mit Symbolen (Stift = schreiben, Schere = ausschneiden, Auge = ansehen); keine Operatoren-Fachsprache, keine Anforderungsbereiche.",
  "Schreiblinien: Jahrgang 1/2 Grundschul-Lineatur mit Hilfslinien (Zeilenhöhe etwa 15–16 mm), Jahrgang 3/4 Linien mit 10–12 mm Abstand.",
  "Kopf nur „Name:“ und „Datum:“; Ausmal- und Schneidevorlagen mit klaren, dicken Konturen, schwarz-weiß druckbar.",
  "Nie Namen von Kindern.",
];
// Bildkarten zu einer Geschichte (eine Seite = eine Karte; Erzähltext je Karte für die Elternansicht)
export const CARD_DESIGN_RULES = [
  "Eine Bildkarte = eine Seite: @page { size: A4 landscape; margin: 0 }; jede Karte ein Block von 297 × 210 mm mit break-after: page und overflow: hidden – nichts darf auf eine zweite Seite laufen.",
  "Großes, kindgerechtes Bild als Inline-SVG (klare Formen, freundliche Figuren, im Sitzkreis gut erkennbar); höchstens eine kurze Überschrift; kein Kopf mit Name oder Datum.",
  "4–12 Karten in der Reihenfolge der Geschichte; Farbe erlaubt, aber kontrastreich.",
  "Zu jeder Karte genau ein Erzähltext (gleiche Reihenfolge): 2–4 kurze Sätze, mit denen Eltern die Geschichte mit ihrem Kind nacherzählen können; nie Namen von Kindern.",
];
/* ---------- Bildkarten bei jeder Geschichte im Sitzkreis (Nachtrag 31 vom 16.11.2026: „Ja, immer Bildkarten“) ----------
 * Erzählt die Lehrkraft im Sitzkreis eine Geschichte, gehören Bildkarten dazu; neue Bildkarten stehen von selbst auf ihrer Druckliste (CARD_PRINT: 1x, einseitig,
 * farbig – „1x - farbig - einseitig - <Kurs> - <Titel>.pdf“, Nachtrag 32). Prompt „Stunde mit Claude planen“, Überarbeitung der Einheit, get_lesson, add_picture_cards und
 * save_verlaufsplan nutzen dieselben Bausteine. Die Konzentrationsaufgabe (Nachtrag 27) bleibt davon unberührt. */
export const CARD_PRINT_TEXT = CARD_PRINT.copies + "x, einseitig, farbig";
/* Druckangaben in Worten wie CARD_PRINT_TEXT („1x, einseitig, farbig“, „3x, beidseitig, schwarz-weiß“) – für die Antwort von save_verlaufsplan zu wiederverwendeten
   Bildkarten: die Druckangaben DIESER Sitzung (Nachtrag 31b, Prüfung – vorher immer CARD_PRINT_TEXT, auch wenn die Lehrkraft sie geändert hatte) */
export const printSettingsText = (p) => p.copies + "x, " + (p.duplex ? "beidseitig" : "einseitig") + ", " + (p.color ? "farbig" : "schwarz-weiß");
// Name auf der Druckliste mit Platzhaltern für Kurs und Titel (Nachtrag 32): „1x - farbig - einseitig - <Kurs> - <Titel>.pdf“
export const printNamePattern = (p) => printFileName({ ...p, name: "Titel", course: "Kurs" }).replace(/ - Kurs - Titel\.pdf$/, " - <Kurs> - <Titel>.pdf");
export const CARD_PRINT_NAME = printNamePattern(CARD_PRINT);
// me: im Prompt spricht die Lehrkraft („meiner Druckliste“)
export const cardsWhere = (me = false) => "Neue Bildkarten stehen von selbst auf " + (me ? "meiner Druckliste" : "der Druckliste der Lehrkraft") + " („" + CARD_PRINT_NAME + "“: " + CARD_PRINT_TEXT + ").";
export const CARDS_METHOD = "Erzählung mit Bildkarten";   // vorher „Erzählung (gern mit Bildkarten)“
// Prüfung: ohne „du“ formuliert – erzählt bzw. vorgelesen wird in der Stunde von der Lehrkraft; „Erzählst du …“ konnte Claude als „nicht meine Aufgabe“ lesen
export const CARDS_ALWAYS = "Wird in der Stunde im Sitzkreis eine Geschichte erzählt oder vorgelesen (auch eine biblische Geschichte), gehören immer Bildkarten dazu: Du gestaltest sie selbst und legst sie mit `add_picture_cards` ab. " + cardsWhere(true);
export const cardsPromptStep = () => "   - Zu jeder Geschichte, die im Sitzkreis erzählt oder vorgelesen wird, gestaltest du Bildkarten und legst sie mit `add_picture_cards` ab – mit einem gekürzten Erzähltext je Karte " +
  "(zum Nacherzählen mit den Kindern zu Hause); sie stehen dann von selbst auf meiner Druckliste (" + CARD_PRINT_TEXT + "). Im Verlaufsplan stehen sie in der Erzählphase ([[pdf:<file_id>]]).";
// Überarbeitung der Einheit (Grundschule): plant Claude dabei eine Sitzung neu, gehören zu einer Geschichte im Sitzkreis Bildkarten
export const CARDS_REVISION = " Erzählt eine neu geplante oder geänderte Stunde im Sitzkreis eine Geschichte, gehören Bildkarten dazu (`add_picture_cards`; sie stehen dann von selbst auf meiner Druckliste: " + CARD_PRINT_TEXT + ").";
/* Erzählt der Verlaufsplan eine Geschichte? Bewusst großzügig (lieber einmal unnötig erinnern als eine Geschichte ohne Bildkarten): eine Zeile zählt, wenn sie
   ein deutliches Wort für eine erzählte oder vorgelesene Geschichte enthält (Geschichte, Erzählung, vorlesen, Bilderbuch, Kamishibai, Märchen, Legende, Gleichnis,
   Fabel, Kinderbibel, nacherzählen …) oder „erzähl…“ – außer die Kinder erzählen selbst von etwas (Erzählkreis, Erzählrunde, „Kinder erzählen von …“).
   Ein Sitzkreis wird nicht verlangt: Geschichten werden in der Grundschule fast immer im Kreis erzählt, und „Sitzkreis“ steht oft nur in der Überschrift der Phase.
   Verweise [[pdf:…]] zählen nur mit ihrer Beschriftung („[[pdf:…|Vorlesetext – Die Arche Noah]]“). → die erste passende Zeile (gekürzt, ohne Zeichen) oder null
   Prüfung: auch vorgetragene Texte („trägt … vor“, Vortrag), Bibeltexte und das Erzählen mit Egli- bzw. biblischen Erzählfiguren zählen. */
const STORY_STRONG = /geschicht|erzählung|vorles|vorgeles|\bliest\b.*\bvor\b|\blese\b.*\bvor\b|bilderbuch|kamishibai|erzähltheater|märchen|legende|gleichnis|fabel|kinderbibel|nacherzähl|vortrag|vorgetragen|\bträgt\b.*\bvor\b|bibeltext|\begli/;
const STORY_TELL = /erzähl/, STORY_KIDS = /erzählkreis|erzählrunde|erzählstein|kinder erzählen|erzählen (?:sie |die kinder |einander |sich )?(?:von|über)\b/;
export function storyInPlan(text) {
  const lines = String(text == null ? "" : text).replace(/\[\[pdf:[a-f0-9]{16}\|([^\]\n]*)\]\]/g, "$1").replace(/\[\[pdf:[^\]\n]*\]\]/g, "").split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.replace(/\*\*|~~|__|--/g, "").replace(/^\s*-\s+/, "").replace(/\s+/g, " ").trim(), l = line.toLowerCase();
    if (!l || l.startsWith("⏸")) continue;
    if (STORY_STRONG.test(l) || (STORY_TELL.test(l) && !STORY_KIDS.test(l))) return line.length > 120 ? line.slice(0, 119) + "…" : line;
  }
  return null;
}
// Antwort von save_verlaufsplan und get_lesson: der Verlaufsplan erzählt eine Geschichte, aber die Sitzung hat keine Bildkarten
export const cardsMissingText = (line) => " Der Verlaufsplan erzählt eine Geschichte („" + line + "“), aber diese Sitzung hat noch keine Bildkarten – zu jeder Geschichte im Sitzkreis " +
  "gehören Bildkarten: gestalte sie mit der Lehrkraft, lege sie nach ihrer Freigabe mit add_picture_cards ab – sie stehen dann von selbst auf der Druckliste der Lehrkraft (" + CARD_PRINT_TEXT +
  ") – und nenne sie in der Erzählphase ([[pdf:<file_id>]]). Wird in der Stunde keine Geschichte erzählt, gilt dieser Hinweis nicht.";
export const VERLAUFSPLAN_EXAMPLE = "**1) Ankommen im Sitzkreis (5 Min.)**\n- Begrüßungslied, Kerze anzünden\n**2) Erzählung mit Bildkarten (15 Min., Sitzkreis)**\n" +
  "- [[pdf:<file_id>]] Karten der Reihe nach zeigen und frei erzählen\n- __Lehrkraft liest [[pdf:<file_id>|Vorlesetext – Josef und seine Brüder]] vor.__\n**3) Arbeitsblatt (15 Min., Einzelarbeit)**\n- [[pdf:<file_id>]]\n" +
  "**4) Abschluss (10 Min., Sitzkreis)**\n- Gesprächsrunde: Was hat Josef seinen Brüdern verziehen?";
// Regeln des Verlaufsplans (Werkzeug save_verlaufsplan und Prompt „Stunde mit Claude planen“)
export const VERLAUFSPLAN_RULES = "Nummerierte, fette Phasen mit Minuten und Sozialform (**1) Titel (10 Min., Sitzkreis)**), darunter Stichpunkte mit „- “; " +
  "jede PDF-Datei genau an der Stelle, an der sie benutzt wird, als [[pdf:<file_id>]] (Unterricks zeigt dort ihren Namen gelb markiert); weitere Zeichen: **fett**, ~~kursiv~~, __unterstrichen__. " +
  "Muss die Lehrkraft an einer Stelle auf Material zurückgreifen, das nur sie hat (bereich \"lehrkraft\", z. B. ein Vorlesetext, ein Erzähltext oder eine Lösung), steht diese Aufforderung als eigener Stichpunkt " +
  "in der passenden Phase und ist unterstrichen, z. B. „- __Lehrkraft liest [[pdf:<file_id>|Vorlesetext – Die Arche Noah]] vor.__“ – unterstrichen wird nur diese Aufforderung.";

/* ---------- Konzentrationsaufgabe (Nachtrag 27 vom 15.11.2026) ----------
 * Für Kinder, die ihre Aufmerksamkeit in Plenumsphasen nur bündeln können, wenn sie den Sitzkreis verlassen und beim Zuhören ausmalen: in jeder
 * geplanten Sitzung der Grundschule, nur auf der Druckliste der Lehrkraft (Bereich „druck“, 5x, beidseitig, schwarz-weiß) – nie für Eltern oder Kinder.
 * Prompt „Stunde mit Claude planen“, Überarbeitung der Einheit, get_lesson, add_material_pdf und save_verlaufsplan nutzen dieselben Bausteine. */
export const CONC_TITLE = "Konzentrationsaufgabe";
export const CONC_PRINT = { copies: 5, duplex: true, color: false };
export const CONC_PAGES_MAX = 2;
export const CONC_WHY = "In jeder Klasse gibt es Kinder, die ihre Aufmerksamkeit nur bündeln können, wenn sie in Plenumsphasen den Sitzkreis verlassen und während des Zuhörens etwas ausmalen. " +
  "Was sie ausmalen, zeigt den Unterrichtsinhalt – so verknüpfen sie das Gehörte mit dem Bild und können der Stunde inhaltlich folgen.";
/* Nachtrag 43 (23.11.2026): Seite 1 und die obere Hälfte von Seite 2 zum Ausmalen; die untere Hälfte von Seite 2 hat Lückentext, Ankreuzaufgabe und Suchsel
 * – Schwierigkeit nach dem Jahrgang (CONC_LEVELS, Vorschlag von Claude, von der Lehrkraft übernommen) – und die rote Karte im Seitenrand daneben mit
 * dem Satz CONC_RED_NOTE. Brauchen die Aufgaben mehr als die halbe Seite, wird das Ausmalbild oben kleiner (Entscheidung der Lehrkraft nach der Messung:
 * mit beschreibbaren Zeilen passen die Mengen ab Jahrgang 2 nicht in 128 mm). Gilt für neu geplante bzw. überarbeitete Konzentrationsaufgaben.
 * Seit Nachtrag 60 (30.11.2026) gilt dieser Aufbau nur noch für Jahrgang 1–3 (Wortlaut unverändert); Jahrgang 4 hat einen eigenen (CONC4_*, unten). */
export const CONC_RED_NOTE = "Diese Aufgaben sind nur Pflicht, wenn du eine rote Karte bekommen hast.";
export const CONC_LEVELS = {
  1: "Lückentext mit 2–3 kurzen Sätzen in Großbuchstaben, die Lückenwörter stehen im Wörterkasten, jedes mit einem kleinen Bild; Ankreuzaufgabe mit 2–3 kurzen Aussagen; " +
    "Suchsel 6 × 6 mit 3–4 kurzen Wörtern, nur waagerecht",
  2: "Lückentext mit 3–4 Sätzen, die Lückenwörter stehen im Wörterkasten; Ankreuzaufgabe mit 3–4 Aussagen; Suchsel 7 × 7 mit 4–5 Wörtern, waagerecht und senkrecht",
  3: "Lückentext mit 4–5 Sätzen, im Wörterkasten steht ein Wort zu viel; Ankreuzaufgabe mit 4 Aussagen; Suchsel 8 × 8 mit 5–6 Wörtern, waagerecht und senkrecht",
  4: "Lückentext mit 5–6 Sätzen, im Wörterkasten steht ein Wort zu viel; Ankreuzaufgabe mit 4–5 Aussagen; Suchsel 9 × 9 mit 6–8 Wörtern, waagerecht und senkrecht",
};
const concGrade = (g) => { const n = Number(g); return Number.isInteger(n) && n >= 1 && n <= 4 ? n : null; };
const CONC_SUCHSEL_RULE = " Im Suchsel nur Großbuchstaben, die Wörter nie diagonal oder rückwärts; die gesuchten Wörter stehen immer unter dem Suchsel.";
// gemeinsame Bausteine beider Aufbauten (Wortlaut wie seit Nachtrag 43)
const CONC_HEAD_RULE = "Überschrift „Konzentrationsaufgabe – <Thema der Stunde>“, Kopf nur „Name:“ und „Datum:“.";
const concRedRule = (where) => "Die rote Karte steht im Seitenrand neben " + where + " (eine schmale Randspalte von etwa 24 mm links von ihnen): Inline-SVG einer hochkanten Karte mit abgerundeten Ecken, " +
  "rot gefüllt mit dickem schwarzem Rand (auch schwarz-weiß gedruckt als Karte erkennbar), mit role=\"img\" und aria-label=\"Rote Karte\" – kein Emoji; direkt darunter klein der Satz " +
  "„" + CONC_RED_NOTE + "“";

/* Nachtrag 60 (30.11.2026, Wunsch der Lehrkraft): „Hinterlege grundsätzlich bei Jahrgang 4, dass die Konzentrationsaufgaben anders aufgebaut sein sollen. Nur die erste
 * Seite besteht aus Ausmalbildern. Auf der zweiten Seite sollen viel mehr von der Art Aufgaben sein, die auch in der roten Karte zu finden sind. Die obere Hälfte dieser
 * Aufgabe gehört noch zu den normalen Konzentrationsaufgaben und die untere Hälfte gehört zu der roten Karte. Dafür entfällt das dritte Ausmalbild.“ Rückfragen: oben auch
 * weitere Rätselarten (Zuordnen, kleines Kreuzworträtsel, Silbenrätsel …; Claude wählt passend zur Stunde und wechselt ab), oben etwas leichter (etwa Jahrgang 3),
 * unten bei der roten Karte CONC_LEVELS[4] wie bisher. Nur Jahrgang 4; gilt für neu geplante bzw. überarbeitete.
 * Prüfung (zweite Fassung): Mengen, Zeichenzahlen, Maße und CSS sind so festgelegt, dass ein Blatt, das sich wörtlich daran hält, auch mit den größten erlaubten
 * Mengen auf genau zwei Seiten passt und nichts über seine Spalte ragt (in Chromium wie worker/render.js gedruckt, siehe ARCHITEKTUR 4zzg): Seite 2 hat 272 mm,
 * der Block der roten Karte braucht höchstens etwa 146 mm, die Rätsel oben samt Überschriftzeile höchstens etwa 118 mm. Ergänzungen von Claude (von der Lehrkraft
 * so nicht gesagt): die Überschriftzeile über den Rätseln, die gestrichelte Linie, „mindestens eines ist Zuordnen, Kreuzworträtsel oder Silbenrätsel“ und
 * „keine Wiederholungen oben/unten“; aus Platzgründen nur zwei Aufteilungen oben und das Kreuzworträtsel nur mit Lösungswort. */
// Seitenaufbau: Seite 2 als Flex-Spalte; der Block der roten Karte bleibt beisammen (break-inside: avoid) – ist Seite 2 zu voll, rutscht er ganz auf Seite 3 (Messung: ohne avoid bliebe die Linie allein stehen)
export const CONC4_PAGES = "Höchstens zwei DIN-A4-Seiten im PDF (hochkant): @page { size: A4; margin: 12mm }; Seite 1 ein Block mit height: 272mm, overflow: hidden und break-after: page; " +
  "Seite 2 ein Block mit min-height: 272mm, display: flex und flex-direction: column, ohne overflow: hidden – oben die Rätsel (flex: 1 0 auto), darunter der Block mit den Aufgaben zur roten Karte " +
  "(flex: none; break-inside: avoid). So wird nichts abgeschnitten: Ist Seite 2 zu voll, rutscht dieser Block als Ganzes auf eine dritte Seite, Unterricks meldet das beim Ablegen, und du kürzt.";
// Seite 1: nur Ausmalbilder (zwei) – das dritte entfällt; Überschrift und Kopf nur hier
export const CONC4_PICTURES = "Seite 1: zwei Ausmalbilder untereinander, die den aktuellen Unterrichtsinhalt zeigen, in der Reihenfolge der Stunde (z. B. Bilder zur Geschichte, die die Lehrkraft erzählt): " +
  "Inline-SVG mit kräftigen schwarzen Konturen und großen weißen Flächen zum Ausmalen, keine grauen oder farbigen Füllungen, kindgerecht und ohne Text verständlich. " +
  "Ein drittes Ausmalbild gibt es nicht – auf Seite 2 steht keines. Überschrift und Kopf stehen nur auf Seite 1.";
// Seite 2 oben: die „normalen“ Konzentrationsaufgaben – mehrere Rätselarten, Claude wählt und wechselt ab; nur zwei Aufteilungen (beide gemessen: passen auch mit den größten Mengen)
export const CONC4_TOP = "Seite 2, obere Hälfte – die Konzentrationsaufgaben für alle Kinder, die dieses Blatt bekommen (nicht nur mit roter Karte): Seite 2 beginnt ohne Kopf mit einer " +
  "Überschriftzeile (z. B. „Rätsel zu <Thema der Stunde>“; eine Zeile, höchstens 40 Zeichen), darunter zwei oder drei Rätsel verschiedener Art zum Inhalt dieser Stunde, etwas leichter " +
  "als die Aufgaben unten – zur Auswahl: Zuordnen mit Linien, ein kleines Kreuzworträtsel, ein Silbenrätsel, ein Lückentext, eine Ankreuzaufgabe oder ein Suchsel. Wähle die Arten passend " +
  "zur Stunde und wechsle von Stunde zu Stunde ab; mindestens eines ist Zuordnen, Kreuzworträtsel oder Silbenrätsel. Oben und unten wiederholen sich keine Sätze, Aussagen oder " +
  "gesuchten Wörter. Anordnung: ein Raster mit zwei gleich breiten Spalten von je 89 mm (display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 5mm 8mm; " +
  "align-items: start), jedes Rätsel mit break-inside: avoid; nichts darf über den Rand seiner Spalte ragen (sonst verkleinert der Druck das ganze Blatt). Nur zwei Aufteilungen " +
  "passen sicher: entweder zwei Rätsel nebeneinander, je eines in einer Spalte, oder drei – oben nebeneinander zwei aus Lückentext, Ankreuzaufgabe und Zuordnen, darunter über " +
  "beide Spalten (grid-column: 1 / -1) das dritte, ein Zuordnen oder eine Ankreuzaufgabe (Mengen siehe „Schwierigkeit“). Kreuzworträtsel, Silbenrätsel und Suchsel stehen also " +
  "immer in einer Spalte neben einem zweiten Rätsel; mehr als drei Rätsel gibt es nicht.";
// Gestaltung der Rätselarten oben (Maße und Zeichenzahlen aus der Messung: in einer Spalte von 89 mm ragt dann nichts hinaus; Zuordnen nie mit max-content oder fit-content)
export const CONC4_TOP_DESIGN = "Gestaltung der Rätsel oben: Zuordnen – links und rechts je ein Begriff in normaler Groß- und Kleinschreibung, an der Innenseite je ein schwarzer Punkt " +
  "(3,5 mm, 1,5 mm Abstand zum Begriff), die rechte Seite gemischt, von Paar zu Paar 11 mm; als Raster mit drei Spalten (grid-template-columns: minmax(0, 1fr) 28mm minmax(0, 1fr); " +
  "grid-auto-rows: minmax(11mm, auto); align-items: center), die linke Spalte rechtsbündig – nie max-content oder fit-content; in einer Spalte je Begriff höchstens 9 Zeichen (z. B. „Arche“, „zu zweit“, " +
  "„Ölzweig“), über beide Spalten höchstens 28 Zeichen. Kreuzworträtsel – nur in dieser Form: die Wörter waagerecht untereinander, die dick umrandeten Kästchen einer Spalte " +
  "ergeben ein Lösungswort; Kästchen genau 7,5 × 7,5 mm (td { width: 7.5mm; height: 7.5mm; padding: 0 }), die Nummer 9 pt oben links im ersten Kästchen jedes Worts; " +
  "höchstens 11 Kästchen nebeneinander, vom am weitesten links beginnenden bis zum am weitesten rechts endenden Wort gezählt; darunter mit 2 mm Abstand „Lösungswort:“ mit " +
  "Kästchen von 7,5 mm, darunter mit 2 mm Abstand die nummerierten Hinweise (ol mit margin: 0), je Hinweis eine Zeile mit höchstens 30 Zeichen. Silbenrätsel – die Silben " +
  "aller Wörter gemischt in Großbuchstaben in einem Kasten, darunter je Wort eine Zeile mit einem Hinweis von höchstens 16 Zeichen und einem Strich von 44 mm zum Schreiben " +
  "(display: grid; grid-template-columns: minmax(0, 1fr) 44mm); Wörter mit höchstens 11 Buchstaben. Lückentext, Ankreuzaufgabe und Suchsel wie unten, nur kürzer: jeder Satz " +
  "höchstens 24 Zeichen ohne die Lücke, jede Aussage höchstens 32 Zeichen, das Suchsel 8 × 8 mit Kästchen von 7 mm.";
// Seite 2 unten: die Aufgaben zur roten Karte wie seit Nachtrag 43 – mit festen Maßen und einzeiligen Sätzen und Aussagen höchstens etwa 146 mm
export const CONC4_BOTTOM = "Seite 2, untere Hälfte – die Aufgaben zur roten Karte, durch eine gestrichelte Linie von den Rätseln oben getrennt: drei kurze Aufgaben zum Inhalt dieser Stunde, " +
  "die die Kinder selbst erledigen: einen Lückentext zum Ausfüllen (Wörterkasten, jede Lücke ein Strich von 28 mm, Lückenwörter mit höchstens 8 Buchstaben), eine Ankreuzaufgabe " +
  "(eine Zeile je Aussage, Kästchen als gezeichnete Rahmen, kein Sonderzeichen) und ein Suchsel (Buchstabengitter mit sichtbaren Linien, nur Wörter aus dieser Stunde). Anordnung: " +
  "ein Raster mit drei Spalten (display: grid; grid-template-columns: 24mm minmax(0, 1fr) 59mm; column-gap: 5mm; margin-top: 4mm; border-top: 1.5pt dashed #000; padding-top: 4mm) – " +
  "links die rote Karte, in der Mitte der Lückentext und darunter die Ankreuzaufgabe, rechts das Suchsel. Jeder Satz des Lückentexts passt in eine Zeile (höchstens 26 Zeichen " +
  "ohne die Lücke), jede Aussage ebenso (höchstens 34 Zeichen). So braucht dieser Teil auch mit den größten Mengen höchstens etwa 146 mm; für die Rätsel oben samt " +
  "Überschriftzeile bleiben dann gut 120 mm.";
// Schrift, Abstände und Maße auf Seite 2 (abweichend von den Gestaltungsregeln wie seit Nachtrag 43) – genau so, sonst stimmt die Rechnung oben nicht
export const CONC4_SIZES = "Für alle Rätsel und Aufgaben auf Seite 2 gilt abweichend von den Gestaltungsregeln für Materialien und den Grundschul-Regeln (Schriftgröße, Lineatur, Überschriften, " +
  "Abstände) genau dies, sonst reicht der Platz nicht: Schrift 13 pt mit line-height: 1.4; die Überschriftzeile 15 pt mit line-height: 1.2 und margin: 0 0 3mm; jedes Rätsel und jede " +
  "Aufgabe beginnt mit genau einer Anweisungszeile als Überschrift – Symbol (Stift bzw. Auge, 5 mm) und ein kurzer Satz, 13 pt fett, höchstens 28 Zeichen (über dem Suchsel unten " +
  "höchstens 18), margin: 0 0 2mm –, ohne zusätzlichen Titel, Nummer oder Erklärtext; Wörter- und Silbenkasten mit 1 px Rahmen, padding: 1mm 2mm und margin: 0 0 2mm, im " +
  "Wörterkasten die Wörter als Raster mit gleich breiten Spalten (display: grid; column-gap: 2mm; unten grid-template-columns: repeat(4, minmax(0, 1fr)), oben " +
  "repeat(3, minmax(0, 1fr))), die Silben mit 4 mm Abstand; im " +
  "Lückentext und im Silbenrätsel von Zeile zu Zeile genau 9 mm (margin: 0; line-height: 9mm) ohne Hilfslinien; jede Aussage der Ankreuzaufgabe eine Zeile, von Aussage zu Aussage " +
  "genau 9 mm (margin: 0; min-height: 9mm; Kästchen 5 mm, 3 mm Abstand zum Text); unten zwischen Lückentext und Ankreuzaufgabe 4 mm; Suchsel-Kästchen 6,5 mm unten (9 × 9) und 7 mm oben, die gesuchten Wörter darunter mit " +
  "2 mm Abstand; außer der roten Karte und den Symbolen keine Bilder und sonst keine weiteren Texte, Rahmen oder Abstände.";
// Schwierigkeit: oben etwa Jahrgang 3 (Mengen nach der Messung; bei drei Rätseln weniger – so passt es), unten CONC_LEVELS[4]
export const CONC4_LEVEL = "oben etwas leichter, etwa wie Jahrgang 3 – bei zwei Rätseln: Zuordnen mit 4–5 Paaren, Kreuzworträtsel mit 4–5 Wörtern, Silbenrätsel mit 4–5 Wörtern aus " +
  "zwei oder drei Silben, Lückentext mit 4 Sätzen (im Wörterkasten ein Wort zu viel), Ankreuzaufgabe mit 4 Aussagen, Suchsel 8 × 8 mit 5–6 Wörtern, waagerecht und senkrecht; " +
  "bei drei Rätseln die beiden nebeneinander mit 4 Sätzen, 4 Aussagen bzw. 4 Paaren und das dritte darunter mit 3 Paaren bzw. 3 Aussagen; unten bei der roten Karte: " + CONC_LEVELS[4];
export const CONC4_RED = concRedRule("den drei Aufgaben der unteren Hälfte von Seite 2");
// ohne bekannten Jahrgang: zuerst dieser Satz, dann der Aufbau für Jahrgang 1–3 (unverändert), dann der für Jahrgang 4 mit dem Vorsatz CONC4_PREFIX
export const CONC4_PREFIX = "Jahrgang 4: ";
export const CONC_GRADE_SPLIT = "Der Aufbau hängt vom Jahrgang der Lerngruppe ab (siehe „Lerngruppe“): Für die Jahrgänge 1–3 gelten die Punkte ohne Vorsatz; für Jahrgang 4 gelten " +
  "stattdessen nur die Punkte, die mit „" + CONC4_PREFIX.trim() + "“ beginnen (Seite 1 zum Ausmalen, Seite 2 oben Rätsel für alle, unten die Aufgaben zur roten Karte).";

// Schwierigkeit: mit Jahrgang (Kurs) nur seine Stufe, sonst die Stufen 1–3 (Jahrgang 4 in seinen eigenen Punkten) – Claude liest den Jahrgang dann unter „Lerngruppe“
export const concLevelRule = (grade) => {
  const g = concGrade(grade);
  if (g === 4) return "Schwierigkeit für diese Lerngruppe (Jahrgang 4): " + CONC4_LEVEL + "." + CONC_SUCHSEL_RULE;
  return (g ? "Schwierigkeit für diese Lerngruppe (Jahrgang " + g + "): " + CONC_LEVELS[g] + "."
    : "Schwierigkeit nach dem Jahrgang der Lerngruppe (siehe „Lerngruppe“): " + [1, 2, 3].map((n) => "Jahrgang " + n + ": " + CONC_LEVELS[n]).join(". ") + ". " +
      "Für Jahrgang 4 gelten die Punkte, die mit „" + CONC4_PREFIX.trim() + "“ beginnen.") + CONC_SUCHSEL_RULE;
};
// Aufbau seit Nachtrag 43 (Jahrgang 1–3; ohne Jahrgang mit den Stufen 1–3) – Wortlaut unverändert
const concRules43 = (grade) => [
  "Höchstens zwei DIN-A4-Seiten im PDF (hochkant): @page { size: A4; margin: 12mm }; Seite 1 ein Block mit height: 272mm, overflow: hidden und break-after: page; " +
    "Seite 2 ein Block mit min-height: 272mm, display: flex und flex-direction: column, ohne overflow: hidden – oben das Ausmalbild (flex: 1; min-height: 70mm), darunter die Aufgaben (flex: none). " +
    "So wird nichts abgeschnitten: Ist Seite 2 zu voll, entsteht eine dritte Seite, Unterricks meldet das beim Ablegen, und du kürzt.",
  CONC_HEAD_RULE,
  "Seite 1 ganz und der obere Teil von Seite 2: mindestens zwei Ausmalbilder, die den aktuellen Unterrichtsinhalt zeigen, in der Reihenfolge der Stunde (z. B. Bilder zur Geschichte, die die Lehrkraft erzählt): " +
    "Inline-SVG mit kräftigen schwarzen Konturen und großen weißen Flächen zum Ausmalen, keine grauen oder farbigen Füllungen, kindgerecht und ohne Text verständlich.",
  "Der untere Teil von Seite 2 hat drei kurze Aufgaben zum Inhalt dieser Stunde, die die Kinder selbst erledigen: einen Lückentext zum Ausfüllen " +
    "(Wörterkasten, jede Lücke ein Strich, lang genug für das Wort), eine Ankreuzaufgabe (eine Zeile je Aussage, Kästchen als gezeichnete Rahmen, kein Sonderzeichen) und ein Suchsel " +
    "(Buchstabengitter mit sichtbaren Linien, nur Wörter aus dieser Stunde). Anordnung: links der Lückentext und darunter die Ankreuzaufgabe, rechts das Suchsel. Für diese drei Aufgaben gilt " +
    "abweichend von den Gestaltungsregeln für Materialien und den Grundschul-Regeln (Schriftgröße, Lineatur): Schrift 13 pt (Jahrgang 1/2: 15 pt), Zeilenabstand im Lückentext etwa 9 mm " +
    "(Jahrgang 1/2: etwa 11–12 mm) ohne Hilfslinien, Suchsel-Kästchen 6,5–7 mm (Jahrgang 1/2: 8–9 mm). Platz: Die Aufgaben nehmen etwa die untere Hälfte von Seite 2 ein; " +
    "brauchen sie mehr (meist ab Jahrgang 2), wird das Ausmalbild oben entsprechend kleiner (so von der Lehrkraft gewünscht) – die Zahl der Sätze, Aussagen und Wörter bleibt.",
  concLevelRule(grade),
  concRedRule("diesen drei Aufgaben"),
];
// Aufbau für Jahrgang 4 (Nachtrag 60); levelRule = die Zeile zur Schwierigkeit (ohne Jahrgang ohne „für diese Lerngruppe“)
const concRules60 = (levelRule) => [CONC4_PAGES, CONC_HEAD_RULE, CONC4_PICTURES, CONC4_TOP, CONC4_TOP_DESIGN, CONC4_BOTTOM, CONC4_SIZES, levelRule, CONC4_RED];
// Aufbau (Prompt, get_lesson); grade = Jahrgang des Kurses (1–4) oder unbekannt – Jahrgang 1–3 wie seit Nachtrag 43, Jahrgang 4 seit Nachtrag 60 eigener Aufbau,
// ohne Jahrgang beide (CONC_GRADE_SPLIT, die Punkte für 1–3, dann die für Jahrgang 4 mit „Jahrgang 4:“ davor)
export const concRules = (grade) => {
  const g = concGrade(grade);
  if (g === 4) return concRules60(concLevelRule(4));
  if (g) return concRules43(g);
  return [CONC_GRADE_SPLIT, ...concRules43(null), ...concRules60("Schwierigkeit: " + CONC4_LEVEL + "." + CONC_SUCHSEL_RULE).map((r) => CONC4_PREFIX + r)];
};
// ohne Jahrgang (beide Aufbauten) – als Liste
export const CONC_RULES = concRules(null);
// Speicherangaben (Prompt, get_lesson): Bereich, Anzahl, Druckart und Titel
export const concSaveArgs = (topic) => "`add_material_pdf` (`bereich` \"druck\", `anzahl` " + CONC_PRINT.copies + ", `beidseitig` true, `farbe` false, `titel` „" + CONC_TITLE + " – <Thema der Stunde>“" +
  (topic ? ", hier z. B. „" + CONC_TITLE + " – " + topic + "“" : "") + ")";
// me: im Prompt spricht die Lehrkraft („meiner Druckliste“)
export const concWhere = (me = false) => "Dann steht sie nur auf " + (me ? "meiner Druckliste" : "der Druckliste der Lehrkraft") + " („" + printNamePattern(CONC_PRINT).replace(/<Titel>\.pdf$/, CONC_TITLE + " – ….pdf") +
  "“), nie bei Eltern oder Kindern.";
// Name einer Datei (mit oder ohne .pdf) bzw. Titel: ist das die Konzentrationsaufgabe? (auch „Konzentrations-Aufgabe: …“)
const CONC_RE = /^\s*konzentrations[\s-]*aufgabe(?![a-zäöüß])/i;
export const isConcName = (name) => CONC_RE.test(typeof name === "string" ? name : "");
// Titel einheitlich „Konzentrationsaufgabe – <Thema>“ (Name auf der Druckliste); ohne Thema das der Sitzung
export function concTitleOf(raw, topic) {
  const rest = String(raw == null ? "" : raw).replace(/\.pdf\s*$/i, "").replace(CONC_RE, "").replace(/^[\s\-–—:|,.]+/, "").replace(/\s+/g, " ").trim();
  const t = rest || String(topic == null ? "" : topic).replace(/\s+/g, " ").trim();
  return CONC_TITLE + (t ? " – " + t : "");
}
// Prompt „Stunde mit Claude planen“ (Grundschule): eigener Abschnitt vor „## Vorgehen“ und ein Speicherschritt nach den Bildkarten (vor dem Verlaufsplan)
export const concPromptSection = (grade = null) => ["", "## " + CONC_TITLE + " (gehört zu jeder Sitzung)",
  CONC_WHY + " Gestalte deshalb zusammen mit dem übrigen Material dieser Sitzung die „" + CONC_TITLE + "“ für diese Kinder und stelle sie mir mit dem übrigen Material vor. " +
  "Ich drucke sie " + CONC_PRINT.copies + "-mal beidseitig in Schwarz-Weiß aus; sie ist nur für mich. Hat die Sitzung schon eine (siehe `get_lesson`), passe sie an, statt eine zweite anzulegen.",
  ...concRules(grade).map((r) => "- " + r)].join("\n");
export const concPromptStep = (L) => "   - Die " + CONC_TITLE + " speicherst du mit " + concSaveArgs(gstr((L && (L.topic || L.title)) || "").replace(/\s+/g, " ").trim().slice(0, 120)) + ". " + concWhere(true) +
  " Im Verlaufsplan steht sie in der ersten Plenumsphase als eigener Stichpunkt, z. B. „- " + CONC_TITLE + " [[pdf:<file_id>]] für Kinder, die beim Zuhören am Platz ausmalen“.";
// Überarbeitung der Einheit (Grundschule): plant Claude dabei eine Sitzung neu, gehört ihre Konzentrationsaufgabe dazu
export const CONC_REVISION = " Planst du dabei eine Sitzung neu oder änderst ihren Inhalt, gehört auch ihre „" + CONC_TITLE + "“ dazu (für Kinder, die beim Zuhören ausmalen; nur auf meiner Druckliste) – " +
  "ob es sie schon gibt, wie sie aufgebaut ist und wie du sie ablegst, sagt `get_lesson` dieser Sitzung.";
// Antwort von save_verlaufsplan: fehlt die Konzentrationsaufgabe bzw. steht sie nicht im Verlaufsplan
export const concMissingText = (topic) => " Die „" + CONC_TITLE + "“ fehlt in dieser Sitzung noch (für Kinder, die beim Zuhören ausmalen; Zweck und Aufbau siehe get_lesson) – " +
  "gestalte sie mit der Lehrkraft und lege sie nach ihrer Freigabe mit " + concSaveArgs(topic) + " ab; nenne sie dann im Verlaufsplan.";
export const concUnplannedText = (ids) => " Die „" + CONC_TITLE + "“ steht noch nicht im Verlaufsplan – nenne sie in der ersten Plenumsphase als eigenen Stichpunkt (" + ids.map((id) => "[[pdf:" + id + "]]").join(" oder ") + ").";
const concPlural = (n) => n + (n === 1 ? " Seite" : " Seiten");
/* Abschnitt „Konzentrationsaufgabe“ von get_lesson (Grundschule): gibt es sie schon (Druckliste, Seiten) – sonst Zweck, Aufbau und Ablage.
 * files = Dateien der Sitzung (GS_CTX_FILES), topic = Thema bzw. Titel der Sitzung, printName = printFileName aus shared.js */
export function concSection(files, topic, printName, grade = null) {
  const fs = (files || []).filter((f) => f && f.area !== "archive" && f.cards == null && isConcName(f.name));
  const out = ["", "## " + CONC_TITLE + " (gehört zu jeder Sitzung der Grundschule; nur für die Lehrkraft)"];
  if (!fs.length) return [...out, "Fehlt noch. " + CONC_WHY + " Gestalte sie zusammen mit dem übrigen Material dieser Sitzung, stelle sie der Lehrkraft vor und lege sie nach ihrer Freigabe mit " + concSaveArgs(topic) + " ab. " + concWhere(), "Aufbau:", ...concRules(grade).map((r) => "- " + r)];
  for (const f of fs) {
    const st = f.status !== "ready" ? (f.render_error ? "Druck fehlgeschlagen: " + f.render_error : "wartet auf den Druck") : f.pages ? concPlural(f.pages) : "fertig";
    const where = f.area === "print" ? "auf der Druckliste als „" + printName({ name: f.name, copies: f.print_copies, duplex: f.print_duplex !== 0, color: f.print_color === 1 }) + "“"
      : "Achtung: liegt nicht auf der Druckliste, sondern " + (f.area === "student" ? "beim Material für die Kinder – Eltern sehen sie nach der Stunde" : "beim Material nur für die Lehrkraft") +
        "; sie gehört nur auf die Druckliste – sag es der Lehrkraft";
    // Rückfall add_print_material (Text-Druckvorlage ohne Bilder): kein PDF – im Verlaufsplan nicht verweisbar
    out.push("- file_id " + f.id + ": „" + f.name + "“ (" + where + "; " + st + ")" + (f.kind === "text" ? " – Druckvorlage als Text (Rückfall, ohne Ausmalbilder; im Verlaufsplan nicht verweisbar): " +
      "gestalte sie mit add_material_pdf neu, sobald der PDF-Druck wieder geht" : " → [[pdf:" + f.id + "]]"));
    if (f.status === "ready" && f.pages > CONC_PAGES_MAX) out.push("  Achtung: " + concPlural(f.pages) + " – höchstens " + CONC_PAGES_MAX + " A4-Seiten" +
      (f.designed ? "; kürze sie (add_material_pdf mit file_id " + f.id + ")." : " (von der Lehrkraft hochgeladen)."));
  }
  if (fs.length > 1) out.push("Es gibt " + fs.length + " Konzentrationsaufgaben – überarbeite die passende mit ihrer file_id, statt eine weitere anzulegen; überzählige löscht die Lehrkraft in der Sitzung.");
  // Nachtrag 43: eine überarbeitete bekommt den aktuellen Aufbau; fertige bleiben sonst, wie sie sind
  if (fs.some((f) => f.designed)) out.push("Ändert sich der Inhalt der Stunde, passe sie an (add_material_pdf mit ihrer file_id). Gestaltest du sie dabei neu, gilt der aktuelle Aufbau " +
    "(sonst bleibt sie, wie sie ist):", ...concRules(grade).map((r) => "- " + r));
  else if (fs.some((f) => f.kind === "text")) out.push("Aufbau, wenn du sie mit add_material_pdf neu gestaltest:", ...concRules(grade).map((r) => "- " + r));
  return out;
}

const gstr = (v) => (typeof v === "string" ? v : v == null ? "" : String(v));
const gclip = (s, n) => { s = gstr(s); return s.length > n ? s.slice(0, n) + " […gekürzt]" : s; };
const gsArea = (a) => (a === "student" ? "für die Kinder" : a === "teacher" ? "nur für die Lehrkraft" : a === "print" ? "zum Ausdrucken" : a);

/* Kontextblock einer Grundschul-Sitzung (Prompt und get_lesson). ctx = {course (gsCourseOut), classSize, lesson: {title, topic, durationMin, date,
   startTime, ideas, homework}, materials: [{id?, name, area, kind, text?}], unitText} */
export function gsLessonContext(ctx, opt = {}) {
  const c = ctx.course || {}, L = ctx.lesson || {};
  const lines = [
    "Schulform: Grundschule in Hessen (die Kinder arbeiten nicht digital)",
    "Fach: " + (c.subjectName || "Religion"),
    ...(c.description ? ["Ziel des Kurses (Beschreibung der Lehrkraft): " + gclip(c.description, 2000).replace(/\s*\n\s*/g, " ")] : []),
    "Lerngruppe: " + (c.label ? c.label + " – " + c.gradeText : "Grundschule"),
    ...(Number.isInteger(ctx.classSize) ? ["Schülerzahl laut Kurseinstellungen: " + ctx.classSize] : []),
    "Unterrichtssitzung: " + (L.title || "(noch ohne Titel)"),
    "Thema: " + (L.topic || "(noch nicht festgelegt)"),
    "Dauer: " + (L.durationMin ? L.durationMin + " Minuten" : "(noch nicht angegeben – bitte erfragen)"),
    L.date ? "Datum: " + fmtDay(L.date) + (L.startTime ? ", Beginn " + L.startTime + " Uhr" : "") : "Datum: noch ohne Termin",
  ];
  if (L.ideas) lines.push("Ideen und Wünsche der Lehrkraft (Notizfeld):\n" + gclip(L.ideas, opt.ideasMax || 4000));
  const mats = (ctx.materials || []).filter((m) => m.area === "student" || m.area === "teacher" || m.area === "print");
  if (mats.length) {
    lines.push("Vorhandene Materialien dieser Sitzung:");
    for (const m of mats) {
      lines.push("- " + m.name + " (" + gsArea(m.area) + (m.kind === "text" ? ", Text – erscheint nicht in der Elternansicht" : m.kind === "link" ? ", Link: " + gclip(m.text, 300) : m.kind === "file" && m.mime === "application/pdf" ? ", PDF" : "") +
        (m.id && m.kind === "file" ? ", file_id " + m.id : "") + ")");
      if (opt.materialText && (m.kind === "text" || m.kind === "file") && m.text) lines.push("  Inhalt:\n" + gclip(m.text, opt.materialMax || 3000).replace(/^/gm, "  "));
    }
  }
  if (ctx.unitText) lines.push(ctx.unitText);
  if (L.homework) lines.push("Hausaufgabe (für Eltern und Kinder sichtbar): " + gclip(L.homework, 3000));
  return lines.join("\n");
}

/* Name des Chats in claude.ai, z. B. „GS Religion 2ab - Sitzung 3 - Josef in Ägypten“ */
export function gsChatName(ctx) {
  const L = (ctx && ctx.lesson) || {}, rows = (ctx && ctx.unit && ctx.unit.rows) || [], c = (ctx && ctx.course) || {};
  const n = rowNumber(rows, ctx && ctx.row ? ctx.row.uid : null);
  const title = gstr(L.title).replace(/\s+/g, " ").trim().slice(0, 90);
  return ["GS " + (c.short || "Grundschule"), n ? "Sitzung " + n : null, title || null].filter(Boolean).join(" - ");
}

/* ---------- Prompt für Claude: eine Stunde der Grundschule planen (claude.ai + Connector) ----------
 * ctx wie gsLessonContext + lessonId, unit, row, previousStop ({title, date, portal} der vorigen Stunde mit Zwischenstopp) */
export function claudeGsLessonPrompt(ctx) {
  const L = ctx.lesson || {}, id = ctx.lessonId, chatName = gsChatName(ctx), unit = !!ctx.unitText, ps = ctx.previousStop;
  const minutes = L.durationMin || (ctx.row && ctx.row.minutes) || null, n = Number.isInteger(ctx.classSize) ? ctx.classSize : null;
  const stopOpt = { gs: true, unitId: ctx.unit && ctx.unit.id ? ctx.unit.id : null, unit: ctx.unit, now: ctx.now };
  const k = (x) => (ps && x >= 2 ? x + 1 : x) + ". ";   // mit Zwischenstopp der vorigen Stunde: eigener Schritt nach get_lesson
  return [
    "Chat-Name: " + chatName,
    "",
    SYSTEM_PROMPT_ROLE,
    "",
    "Die Lehrkraft bin ich. Wir planen zusammen die folgende Unterrichtssitzung an einer Grundschule in Hessen auf meiner Unterrichtsplattform „Unterricks“. Über den Connector „Unterricks“ liest du sie und speicherst Ergebnisse auf meinen Wunsch direkt dort. Arbeite gründlich, fachlich korrekt und kindgerecht.",
    "",
    "## Die Sitzung (von der Plattform übermittelt)",
    "Sitzungs-ID: " + id,
    gsLessonContext(ctx),
    ps ? stopCarrySection(ps, stopOpt) : null,
    "",
    "## Feste Vorgaben",
    "- Plane mit Minutenangaben je Phase, die zusammen die Dauer der Sitzung ergeben, und nenne die Sozialform.",
    "- Grundschulgerechte Methoden: Sitzkreis, " + CARDS_METHOD + ", Bodenbild, Bewegung, Gestalten; kurze Phasen mit Wechsel zwischen Ruhe und Aktivität.",
    "- " + CARDS_ALWAYS,
    unit ? "- " + UNIT_RULE_BASE + " Stimme ich einer geänderten Stundenfrage oder einem geänderten groben Ablauf zu, halte das mit `update_unit_row` in der Einheit fest." : null,
    "- " + GS_RULE,
    "- In der Grundschule gibt es keinen Schulportal-Eintrag, keine Präsentation, keine Feibeitsblätter und keinen Sitzungscode: Der Stundenverlauf steht im Verlaufsplan.",
    "- Was Eltern sehen (Inhalt der Unterrichtsstunde, Hausaufgabe, Material für die Kinder, Bildkarten mit Erzähltexten), enthält nie Namen von Kindern.",
    "- Erfinde keine Quellen, Links oder Videos; kennzeichne Vorschläge, die ich prüfen sollte.",
    "",
    "## Gestaltungsregeln für Materialien (add_material_pdf)",
    materialDesignText(),
    "Zusätzlich für die Grundschule (gehen vor):",
    GS_MATERIAL_RULES.map((r) => "- " + r).join("\n"),
    "",
    "## Gestaltungsregeln für Bildkarten (add_picture_cards)",
    CARD_DESIGN_RULES.map((r) => "- " + r).join("\n"),
    "- Bildkarten von Verlagen dürfen meist nicht online weitergegeben werden – gestalte die Karten selbst.",
    concPromptSection(ctx.course && ctx.course.grade),
    "",
    "## Vorgehen",
    "0. Dieser Chat soll „" + chatName + "“ heißen. Beginne deine erste Antwort mit der Zeile „Chat-Name: " + chatName + "“ (umbenennen kann ich den Chat in claude.ai nur selbst).",
    "1. Rufe zuerst mit dem Connector „Unterricks“ `get_lesson` mit der Sitzungs-ID " + id + " auf: Dort stehen die aktuellen Daten, der Verlaufsplan mit seiner Version, die PDF-Dateien des Kurses mit ihrer file_id und der Inhalt für die Eltern." +
      (ctx.unit && ctx.unit.id ? " Die ganze Unterrichtseinheit liefert `get_unit` mit der ID " + ctx.unit.id + "." : "") + " Die Vorgaben im Wortlaut (Curriculum) liefert `get_planning_basis` mit der Sitzungs-ID.",
    ps ? stopCarryStep(ps, 2, stopOpt) : null,
    k(2) + "Frage mich dann nach der Dauer (" + (minutes ? "laut Plattform " + minutes + " Minuten – stimmt das?" : "in der Plattform noch nicht eingetragen") + ") und nach Ideen, Geschichten, Materialien oder Wünschen. Warte auf meine Antwort.",
    k(3) + "Plane mit mir dialogisch, bis ich zufrieden bin.",
    k(4) + "Speichere nur, was ich freigebe, direkt in der Plattform – in dieser Reihenfolge:",
    "   - Arbeitsblätter und anderes Material gestaltest du als HTML-Seite und legst es mit `add_material_pdf` ab: `bereich` \"schueler\" für Material, mit dem die Kinder arbeiten (Eltern sehen es nach der Stunde)" +
      (n ? ", mit `anzahl` " + n + " (laut Kurseinstellungen) – dann steht es auch auf meiner Druckliste" : ", mit `anzahl` (frag mich nach der Zahl der Kinder) – dann steht es auch auf meiner Druckliste") +
      "; \"druck\" nur für Material, das Eltern nicht sehen sollen (Tafel- und Bodenbilder, Kärtchen); \"lehrkraft\" nur für mich. Merke dir die file_id jeder Datei.",
    cardsPromptStep(),
    concPromptStep(L),
    "   - Den Stundenverlauf speicherst du mit `save_verlaufsplan` (übergib `base_version` aus `get_lesson`): " + VERLAUFSPLAN_RULES + " Setze selbst keinen Zwischenstopp – den trage ich ein, wenn wir nicht fertig werden.",
    "   - Den „Inhalt der Unterrichtsstunde“ für die Eltern speicherst du mit `update_lesson` und `inhalt_eltern`: 2–3 elternverständliche Sätze, worum es ging und was die Kinder lernen sollten. Eine Hausaufgabe nur, wenn wir eine vereinbart haben (`hausaufgabe`, schlichter Text ohne Zeichen).",
    bringSaveStep(true),   // Nachtrag 28: Gegenstände, die ich mitbringen muss
    "   - Den ausgearbeiteten Stundenentwurf (Verlauf mit Minuten, Begründung, Erwartungen) speicherst du mit `save_planning_result`.",
    unit ? "   - Eine abgestimmte Abweichung von der Einheit (Stundenfrage, grober Ablauf) hältst du mit `update_unit_row` fest." : null,
    summarySaveStep(true),
    shareSaveStep("gs", "gs"),   // Nachtrag 39: Absatz für die Weitergabe an Kolleg:innen
    teacherPlanSaveStep(true),   // Nachtrag 42: Kurzplan für die Lehrkraft („Ich bin jetzt im Unterricht“)
    gsStepsSaveStep(),   // Nachtrag 61: „Ablauf Schritt für Schritt“ („Unterricht starten“ in „Ich bin jetzt im Unterricht“)
    k(5) + "Sage mir zum Schluss kurz, was du gespeichert hast.",
    "",
    "Vorlage für den Verlaufsplan (so sieht er aus; <file_id> durch die Kennungen deiner Dateien ersetzen):",
    VERLAUFSPLAN_EXAMPLE,
    "",
    "Falls der Connector „Unterricks“ in diesem Chat nicht verfügbar ist, sage es mir sofort (beim ersten Mal muss er im Chat verbunden und sein Zugriff erlaubt werden). Plane dann mit den Angaben oben und gib mir den Verlaufsplan am Ende zum Kopieren aus" + SUMMARY_FALLBACK + "." +
      (ps ? stopFallbackText(ps, stopOpt) : ""),
  ].filter((l) => l !== null).join("\n").replace(/\n{3,}/g, "\n\n");
}

/* ---------- Prompt für Claude: Einheit nach Ausfällen, unterrichtsfreien Tagen oder einem neuen Stundenplan überarbeiten (roter Kasten „Die Einheit muss … überarbeitet werden“) ----------
 * ctx = {unit (wie GET /api/teacher/units/<id>: rows, plan, params, revise, lessons mit hasPlan/pdfs/cards, course), now} */
export function claudeUnitRevisionPrompt(ctx) {
  const u = ctx.unit || {}, rows = u.rows || [], plan = u.plan || {}, rv = u.revise || { items: [] }, now = ctx.now || Date.now();
  const c = (u.course && u.course.gs) || {}, n = u.course && Number.isInteger(u.course.classSize) ? u.course.classSize : null, fach = c.subjectName || "Religion";
  const p = normalizeParams(u.params), at = (d, t) => fmtDay(d) + (t ? " " + t : "");
  const byRow = new Map((u.lessons || []).filter((l) => l.row && !l.cancelled).map((l) => [l.row, l]));
  // offene Einträge: Ausfälle, unterrichtsfreie Tage (Nachtrag 24), neuer Stundenplan (Umbau 3.H4)
  const items = reviseItems(rv), kinds = new Set(items.map(reviseKind)), sb = freeDaysInRange(u.params);
  const free = freeSlots(u.params, rows, now), keptNote = keptOf(rows, rv).length ? " Stunden, die nach einem Ausfall bewusst ohne Termin bleiben (siehe oben), lässt sie ohne." : "";
  // hasContent (Server: nicht leer wie beim Speichern geprüft – auch Ideen, Hinweis oder Inhalt für die Eltern, Elternlink, anderes Material, Planungsverlauf):
  // so nennt der Prompt nur Stunden „noch nicht geplant“, die die Plattform beim Speichern auch weglassen ließe (Abschlussprüfung F21)
  const state = (l) => { if (!l) return "noch keine Sitzung"; const has = [l.hasPlan ? "Verlaufsplan" : null, l.pdfs ? l.pdfs + (l.pdfs === 1 ? " PDF" : " PDFs") : null, l.cards ? "Bildkarten" : null].filter(Boolean);
    return "Sitzung " + l.id + (has.length ? " – schon geplant: " + has.join(", ") : l.hasContent === true ? " – hat schon Inhalte (z. B. Ideen, Hinweis oder Inhalt für die Eltern, Elternlink, Material, Planungsverlauf), nicht weglassen" : " – noch nicht geplant"); };
  // Stunden, die trotzdem an einem unterrichtsfreien Tag liegen („Nur speichern“, Nachtrag 24) – ohne solche bleibt der Prompt wie bisher
  const onFree = freeBreakOf(u.params), today = berlinToday(now);
  const rowLines = rows.map((r) => rowNumber(rows, r) + ". [uid " + r.uid + "] " + (r.date ? at(r.date, r.time) : "ohne Termin") + (r.minutes ? " (" + r.minutes + " Min.)" : "") + ": „" + r.stundenfrage + "“" +
    (r.schritt != null && (plan.schritte || [])[r.schritt] ? " [Lernschritt " + (r.schritt + 1) + "]" : "") + " – " + state(byRow.get(r.uid)) + freeRowNote(onFree, r.date, today));
  const steps = (plan.schritte || []).map((x, i) => (i + 1) + ". " + x.titel + (x.beschreibung ? " – " + x.beschreibung : ""));
  return [
    "Du bist eine erfahrene Fachdidaktikerin bzw. ein erfahrener Fachdidaktiker für " + fach + " an einer Grundschule in Hessen und überarbeitest mit mir eine Unterrichtseinheit meiner Unterrichtsplattform „Unterricks“. Arbeite gründlich, kindgerecht und dialogisch: Warte an den markierten Stellen auf meine Entscheidung.",
    "",
    "## Was passiert ist",
    revisionFacts(u, items, true),
    "",
    "## Die Einheit jetzt",
    "- Kurs: " + (c.label || "Grundschule") + (c.gradeText ? " – " + c.gradeText : "") + (n ? ", " + n + " Kinder (laut Kurseinstellungen)" : ""),
    plan.lernaufgabe ? "- Zentrale Lernaufgabe (Ziel der Einheit): " + plan.lernaufgabe : null,
    steps.length ? "- Lernschritte:\n" + steps.map((x) => "  " + x).join("\n") : null,
    "- Stunden (uid = Kennung der Stunde):",
    ...rowLines.map((x) => "  " + x),
    "- Noch freie Termine bis zum Ende der Einheit: " + (free.length ? free.map((x) => at(x.date, x.time) + " (" + x.minutes + " Min.)").join("; ") : "keine"),
    sb.length ? "- Unterrichtsfreie Tage der Grundschule im Zeitraum (aus meinen Einstellungen, ohne Termine): " + sb.map((b) => b.label + " " + fmtDay(b.from) + (b.to !== b.from ? "–" + fmtDay(b.to) : "")).join("; ") : null,
    "",
    "## Vorgehen",
    ...revisionSteps(items, [
      "Rufe mit dem Connector „Unterricks“ `get_unit` mit der ID " + u.id + " auf (" + (kinds.has("plan") && !kinds.has("ausfall") ? "" : "Ausfälle, ") + "Stunden ohne Termin, freie Termine und die uid jeder Stunde). Für einzelne Sitzungen liefert `get_lesson` Verlaufsplan und Material.",
      kinds.has("plan") ? planCheckText(false, true) : "Schlage mir zwei oder drei Möglichkeiten vor, wie die Einheit trotz der " + (kinds.has("ausfall") || !kinds.size ? "Ausfälle" : "wegfallenden Termine") + " ihre zentrale Lernaufgabe erreicht – z. B. Stunden zusammenlegen oder kürzen, eine Stunde ohne Termin streichen oder mit einer anderen zusammenführen, oder die Einheit verlängern (stimme ich zu, trägst du das mit `extend_unit` ein: Die Plattform setzt das Ende auf den nächsten Termin laut Stundenplan, gibt zuerst den Stunden ohne Termin einen Termin und legt ihre Sitzungen an – sofort in der Einheit sichtbar). Nenne zu jeder Möglichkeit kurz Vor- und Nachteile.",
      "Warte auf meine Entscheidung.",
      "Soll verlängert werden, rufe zuerst `extend_unit` auf (mit `base_version` aus `get_unit` und `termine` – so viele Termine, wie gebraucht werden, höchstens 3; neue Stunden nur, wenn wir welche vereinbart haben). " +
        (kinds.has("plan") ? "Inhalte und Stundenfragen änderst du mit `update_unit_row` (`unit_id`, `base_version` und `stunden` mit der `uid` jeder geänderten Stunde) – in einer Speicherung. " + REVISED_ASK + " Nur wenn Stunden wegfallen oder dazukommen, speicherst du die ganze Einheit" : "Speichere dann die überarbeitete Einheit") +
        " mit `save_unit_plan` (mit `base_version` aus `get_unit` bzw. aus der Antwort von `extend_unit`) und " + (kinds.has("plan") ? "gibst" : "gib") + " bei jeder Stunde, die bleibt, ihre `uid` an. Stunden, deren Sitzung schon geplant ist oder schon Inhalte hat, lässt du nicht weg (Inhalt und Stundenfrage darfst du ändern); nur Stunden ohne Sitzung oder mit „noch nicht geplant“ dürfen wegfallen. " +
        (kinds.has("plan") ? "Dabei bekommt eine Stunde ohne Termin den nächsten freien, wenn es einen gibt, und die folgenden rücken nach." + keptNote : "Die Termine verteilt die Plattform neu." + keptNote + " Ist an den Stunden nichts zu ändern, genügt statt `save_unit_plan` ein Aufruf von `update_unit_row` mit `unit_id`, `base_version` und `ueberarbeitet: true` – dann verschwindet der rote Kasten."),
      "Passe betroffene Sitzungen nur nach meiner Zustimmung an (`save_verlaufsplan`, `update_lesson` mit `inhalt_eltern` und – für mich – `zusammenfassung_lehrkraft`, die „Zusammenfassung der Sitzung für die Lehrkraft“, sowie `weitergabe`, den „Absatz für die Weitergabe“)." + CONC_REVISION + CARDS_REVISION,
    ]),
    // Nachtrag 42: eigene Zeile direkt nach Schritt 5 (Schritt 5 selbst bleibt wörtlich, wie er war)
    "   Ändert sich dabei der Verlaufsplan einer Sitzung, schreibe auch ihren „" + TEACHER_PLAN_TITLE + "“ neu (`update_lesson` mit `kurzplan_lehrkraft`: je Phase 1–3 kurze Anweisungen, was ich tue).",
    // Nachtrag 61: eigene Zeile direkt danach
    "   Ändert sich dabei der Verlaufsplan einer Sitzung, schreibe danach auch ihren „" + GS_STEPS_TITLE + "“ neu (`" + GS_STEPS_TOOL + "`).",
    "",
    "Nenne nie Namen von Kindern.",
    "",
    "Falls der Connector „Unterricks“ in diesem Chat nicht verfügbar ist, sage es mir sofort (er muss in claude.ai unter „Connectors“ eingerichtet und im Chat aktiviert sein).",
  ].filter((l) => l !== null).join("\n").replace(/\n{3,}/g, "\n\n");
}
