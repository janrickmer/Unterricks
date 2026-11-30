// bases-detect.js – Abschnitte in Planungsgrundlagen erkennen (läuft im Browser beim Hochladen; ohne DOM, auch in Node testbar).
// pages = Text je Seite (Index 0 = Seite 1). Ergebnis: { abschnitt: [Seitennummern ab 1] }; die Lehrkraft kann alles korrigieren.

const lines = (t) => String(t || "").split("\n").map((l) => l.trim()).filter(Boolean);
const isToc = (t) => (String(t).match(/\.{6,}/g) || []).length >= 3;   // Inhaltsverzeichnis mit Punktlinien
const range = (a, b) => Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => a + i);

/* Hessische KCGO-Vorlage: 2 Bildungsbeitrag …, 3.2 Bildungsstandards, 3.3 Kurshalbjahre und Themenfelder, dann E1, E2, Q1–Q4 */
export function detectKcgo(pages) {
  const n = pages.length, find = (re, from = 0) => { for (let i = from; i < n; i++) if (!isToc(pages[i]) && lines(pages[i]).some((l) => re.test(l))) return i; return -1; };
  const out = {};
  const ch2 = find(/^2\s+[A-ZÄÖÜ]/), ch3 = find(/^3\s+[A-ZÄÖÜ]/, ch2 + 1), s32 = find(/^3\.2\s+[A-ZÄÖÜ]/), s33 = find(/^3\.3\s+[A-ZÄÖÜ]/);
  if (ch2 >= 0 && ch3 > ch2) out.grundlagen = range(ch2 + 1, ch3);
  if (s32 >= 0 && s33 > s32) out.standards = range(s32 + 1, s33);
  if (s33 >= 0) out.regeln = [s33 + 1];
  // Beginn je Kurshalbjahr: erste Seite mit eigener Überschrift „E1 …“ nach 3.3, Übersichtsseiten (mehrere Halbjahre) überspringen
  const heads = ["E1", "E2", "Q1", "Q2", "Q3", "Q4"], start = {};
  for (let i = Math.max(0, s33); i < n; i++) {
    if (isToc(pages[i])) continue;
    const hy = heads.filter((h) => lines(pages[i]).some((l) => new RegExp("^" + h + "\\s+[A-ZÄÖÜ]").test(l)));
    if (hy.length >= 3) continue;   // Übersicht über alle Kurshalbjahre
    for (const h of hy) if (start[h] === undefined) start[h] = i;
  }
  const found = heads.filter((h) => start[h] !== undefined).sort((a, b) => start[a] - start[b]);
  found.forEach((h, k) => { const end = k + 1 < found.length ? start[found[k + 1]] - 1 : n - 1; out[h] = range(start[h] + 1, Math.max(start[h], end) + 1); });
  return out;
}

/* Abiturerlass: Fachteil beginnt mit einer Zeile „<Fach>“, direkt gefolgt von „N.1 Kursart“, und endet beim nächsten „(N+1).1 Kursart“ */
export function detectErlass(pages, subjectName) {
  const n = pages.length, norm = (s) => s.toLowerCase().replace(/\s+/g, " ").trim(), want = norm(subjectName);
  for (let i = 0; i < n; i++) {
    const L = lines(pages[i]);
    if (L.filter((l) => /^\d+\.1\s+Kursart/.test(l)).length > 2) continue;   // Inhaltsverzeichnis
    for (let k = 0; k < L.length - 1; k++) {
      const m = /^(\d+)\.1\s+Kursart/.exec(L[k + 1]);
      if (norm(L[k]) === want && m) {
        const nr = Number(m[1]) + 1, re = new RegExp("^" + nr + "\\.1\\s+Kursart");
        let end = n - 1;
        for (let j = i + 1; j < n; j++) if (lines(pages[j]).some((l) => re.test(l))) { end = j; break; }
        return { fach: range(i + 1, end + 1) };
      }
    }
  }
  return {};
}

/* Schulcurriculum Sek I: Jahrgang je Seite („(8_1) Unterrichtseinheit“, „Jahrgang 6“, „Klasse 9“) – Seiten ohne Angabe gehören zum vorigen Jahrgang */
export function detectCurriculum(pages) {
  const out = {};
  let cur = null;
  pages.forEach((t, i) => {
    const head = lines(t).slice(0, 8).join(" ");
    const m = /\((\d{1,2})_\d+\)/.exec(head) || /\b(?:Jahrgang|Jahrgangsstufe|Klasse|Jg\.)\s*(\d{1,2})\b/.exec(head);
    const g = m && Number(m[1]) >= 5 && Number(m[1]) <= 10 ? String(Number(m[1])) : null;
    // Übersichtsseiten mit mehreren Jahrgängen nicht einem einzelnen Jahrgang zuordnen
    const many = new Set((head.match(/\bJahrgang\s*(\d{1,2})\b/g) || []).map((x) => x.replace(/\D/g, ""))).size > 1;
    if (many) { (out.allgemein = out.allgemein || []).push(i + 1); cur = null; return; }
    if (g) cur = g;
    if (cur) (out[cur] = out[cur] || []).push(i + 1); else (out.allgemein = out.allgemein || []).push(i + 1);
  });
  return out;
}

/* Kerncurriculum Sekundarstufe I (Nachtrag 56): Kerncurriculum des Landes für die Jahrgänge 5–10 des Gymnasiums. Seiten je Jahrgang – eine Überschrift
   „Jahrgangsstufen 5/6“ (auch „5 und 6“, „5–6“, „Doppeljahrgangsstufe 7/8“) gilt für beide Jahrgänge, „Jahrgangsstufe 9“ bzw. „Klasse 9“ für einen; nennt der
   Kopf einer Seite mehr als zwei Jahrgänge (Übersicht, „Jahrgangsstufen 5–10“, „Jahrgangsstufen 4 – 9/10“) oder stellt er einen Jahrgang der Grundschule
   neben einen der Sekundarstufe I (Synopse „Bildungsstandards am Ende der Jahrgangsstufe 4“ | „… 9/10“), gehört sie zu den allgemeinen Teilen. Seiten ohne
   Angabe gehören zum vorigen Abschnitt; eine nummerierte Kapitelüberschrift eines allgemeinen Teils („3.2 Bildungsstandards“, „8 Synopsen“) beendet den
   Abschnitt eines Jahrgangs (nennt sie selbst einen Doppeljahrgang bzw. Jahrgang, beginnt sie dessen Abschnitt). „Kompetenzerwartungen am Ende der
   Jahrgangsstufe 6“ gehört zu 5/6, „… 8“ zu 7/8 und „… 10“ bzw. das Ende der Sekundarstufe I („… 9/10“, „9 bzw. 10“, „9 (G8) bzw. 10 (G9)“, „9 (ÜSekII)“,
   „am Ende der Sekundarstufe I“) zu 9/10; nur die Bildungsstandards am Ende der Sekundarstufe I gelten für alle Jahrgänge. Allgemeine Teile (gelten für alle
   Jahrgänge 5–10): „kompetenzen“ (Kompetenzbereiche, Bildungsstandards), „inhaltsfelder“ (auch „Inhaltliche Konzepte“ und „Schwerpunktsetzungen in den
   Inhaltsfeldern“ – Nachtrag 56, Gegenprüfung), sonst „allgemein“ (Bildungsbeitrag, Einführung, Übersichten, Synopsen). Inhaltsverzeichnisse gehören zu keinem Abschnitt. Ohne Angaben zu Jahrgängen gilt das ganze Dokument für alle Jahrgänge 5–10 (wantedSections).
   Aufbau der hessischen Kerncurricula Sek I (Gymnasium, geprüft an Ethik, Politik und Wirtschaft, Ev. und Kath. Religion, Biologie): Kap. 1–5 allgemein, Kap. 6 „…
   am Ende der Jahrgangsstufe 9/10 (für den Übergang in die Sekundarstufe II)“, 7.1 „… Jahrgangsstufe 6“, 7.2 „… 8“, Kap. 8 Synopsen; jede Seite beginnt mit
   einer Kopfzeile aus 4–7 Zeilen (kcBody), im älteren Layout steht die Kapitelnummer in eigener Zeile. */
export const KC_SEK1 = "kc-sek1";
export const SEK1_GRADES = ["5", "6", "7", "8", "9", "10"];
export const KC_SEK1_GENERAL = ["kompetenzen", "inhaltsfelder", "allgemein", "alle"];
// „Jahrgangsstufen 5/6“, „Jahrgang 9“, „Klassen 7 und 8“, „Jahrgangsstufen 5/6, 7/8 und 9/10“, „Jahrgangsstufen 5–10“ bzw. „4 – 9/10“ (Bereich), „9 bzw. 10“:
// die Zahlen nach dem Wort (1–13; nur 5–10 sind Jahrgänge der Sekundarstufe I), auch mit dem Zusatz „(G8)“/„(G9)“ („Jahrgangsstufen 9 (G8) bzw. 10 (G9)“ –
// Nachtrag 56, Gegenprüfung: sonst endete die Aufzählung vor „(G8)“, und Jahrgang 10 verlor seine Seiten)
const SEK1_NR = "(?:1[0-3]|[1-9])(?!\\d)(?:\\s*\\(G[89]\\))?";
const SEK1_HEAD = new RegExp("\\b(?:Doppeljahrgangsstufen?|Jahrgangsstufen?|Jahrgänge|Jahrgang|Klassen?|Jg\\.)\\s*(" + SEK1_NR + "(?:\\s*(?:\\/|–|-|,|und|sowie|bis|bzw\\.?|oder)\\s*" + SEK1_NR + ")*)", "gi");
function sek1Grades(list, into) {   // „5/6, 7/8“ → 5, 6, 7, 8; „5–10“ bzw. „5 bis 10“ → 5 … 10; „4 – 9/10“ → 5 … 10 (Jahrgang 4 gehört zur Grundschule)
  let prev = null, span = false;
  const put = (x) => { if (x >= 5 && x <= 10) into.add(String(x)); };
  for (const [, nr, sep] of list.replace(/\(G[89]\)/g, " ").matchAll(/(1[0-3]|[1-9])|(–|-|bis)/g)) {   // die 8 aus „(G8)“ ist kein Jahrgang
    if (sep) { span = prev !== null; continue; }
    const g = Number(nr);
    if (span) for (let x = Math.min(prev, g); x <= Math.max(prev, g); x++) put(x);
    put(g); prev = g; span = false;
  }
}
// Jahrgang der Grundschule in einer Überschrift („Bildungsstandards am Ende der Jahrgangsstufe 4“, Spaltenkopf der Synopse)
const KC_PRIM = /\b(?:Jahrgangsstufen?|Jahrgänge|Jahrgang|Klassen?|Jg\.)\s*[1-4](?!\d)/i;
const KC_CHAPTERS = [
  ["kompetenzen", /^(?:Kompetenz|Bildungsstandard|Überfachliche Kompetenz|Lernzeitbezogene Kompetenz)/i],
  ["inhaltsfelder", /^(?:Inhaltsfeld|Inhaltliche Konzepte|Schwerpunktsetzung)/i],   // Kap. 5 „Inhaltliche Konzepte des Faches“, 7.3/8.3 „Schwerpunktsetzungen …“ (Nachtrag 56, Gegenprüfung)
  ["allgemein", /^(?:Bildungsbeitrag|Didaktische|Einleitung|Einführung|Vorbemerkung|Grundlagen|Synopse|Übersicht|Anhang)/i],
];
// „3.2 Bildungsstandards …“ → "kompetenzen"; keine nummerierte Überschrift eines allgemeinen Teils → null. kcKind: dasselbe ohne Nummer („Bildungsstandards am Ende …“)
const kcKind = (t) => (KC_CHAPTERS.find(([, re]) => re.test(t)) || [])[0] || null;
const kcChapter = (l) => { const m = /^\d+(?:\.\d+)*\.?\s+(\S.*)$/.exec(l); return m ? kcKind(m[1]) : null; };
const KC_NUMBERED = /^\d{1,2}(?:\.\d{1,2})*\.?\s+[A-ZÄÖÜ„"]/;   // nummerierte Überschrift, auch eines Teils ohne bekannten Namen („1 Konzept – Struktur – Perspektiven“)
// Kopfzeile → {text, end, kind} – wie die Doppeljahrgänge 5/6 und 7/8 (Nachtrag 56, Prüfung): „am Ende der Jahrgangsstufe 6“ meint 5/6 (text „Jahrgangsstufen 5/6“),
// „… 8“ 7/8, „… 10“ bzw. das Ende der Sekundarstufe I (SEK1_LAST: „9/10“, „9 bzw. 10“, „9 (G8) bzw. 10 (G9)“, „9 (ÜSekII)“, „am Ende der Sekundarstufe I
// (Jahrgangsstufe 10)“) 9/10. Ausnahme: Die Bildungsstandards am Ende der Sekundarstufe I (stand – die Seite nennt sie in einer Überschrift) gelten für alle
// Jahrgänge (end, kind = Art des Teils laut Zeile, sonst „kompetenzen“) – in jeder dieser Formen. Im Fließtext (heading = false: „Die Lernenden können am Ende der
// Jahrgangsstufe 10 …“) zählt ein „Ende …“ nie – sonst rutschten die folgenden Seiten eines allgemeinen Teils in einen Jahrgang; lieber eine Seite zu viel für
// einen Jahrgang als eine zu wenig
const SEK1_LAST = "(?:9\\s*(?:\\(G8\\)\\s*)?(?:\\/|bzw\\.?|oder|und|–|-)\\s*(?:(?:Jahrgangsstufe|Klasse)\\s*)?10(?:\\s*\\(G9\\))?|9\\s*\\((?:Ü\\s*)?Sek\\.?\\s*II\\)|9\\s*\\(für den Übergang\\b|10)";
const SEK1_END_SRC = "\\bEnde\\s+(?:der\\s+|des\\s+|von\\s+)?(?:Jahrgangsstufen?|Jahrgangs?|Klassen?)\\s*(" + SEK1_LAST + "|[5-9])(?!\\d)";
const SEK1_END = new RegExp(SEK1_END_SRC, "gi"), SEK1_END1 = new RegExp(SEK1_END_SRC, "i");
const SEK1_FINAL = /\bEnde\s+(?:der\s+)?Sekundarstufe\s+I\b/i;
const SEK1_LAST_GRADE = new RegExp("\\b(?:Jahrgangsstufen?|Jahrgang|Klassen?)\\s*(?:" + SEK1_LAST + "|9)(?!\\d)", "gi");   // „(Jahrgangsstufe 9 bzw. 10)“ hinter „Ende der Sekundarstufe I“
function sek1Line(l, heading = true, stand = false) {
  let end = false, t = l;
  const last = () => (!heading ? "" : stand ? ((end = true), "") : "Jahrgangsstufen 9/10");   // Ende der Jahrgangsstufe 10 = Ende der Sekundarstufe I
  if (SEK1_FINAL.test(t)) t = t.replace(SEK1_LAST_GRADE, "").replace(new RegExp(SEK1_FINAL.source, "gi"), last);
  t = t.replace(SEK1_END, (x, n) => (!heading ? "" : !/^[5-9]$/.test(n) ? last() : Number(n) % 2 ? "Jahrgang " + n : "Jahrgangsstufen " + (Number(n) - 1) + "/" + n));
  return { text: t, end, kind: end ? kcKind(l.replace(/^\d+(?:\.\d+)*\.?\s+/, "")) || "kompetenzen" : null };
}
// überschriftartige Zeile: kein Satzende, beginnt mit einer Kapitelnummer, einer Jahrgangsangabe, „(am) Ende …“ oder dem Namen eines allgemeinen Teils; kurz –
// höchstens 100 Zeichen, bei einem „Ende … N“ gezählt bis zum Beginn der Jahrgangszahl (Nachtrag 56, Gegenprüfung: „9 (G8) bzw. 10 (G9)“ ist 15 Zeichen länger
// als „9/10“). Ist die Zeile länger, folgt hinter „Ende … N“ nichts mehr oder nur noch eine Klammer bis zum Zeilenende, auch eine nicht geschlossene
// („Lernzeitbezogene Kompetenzerwartungen und Inhaltsfelder am Ende der Jahrgangsstufe 9/10 (für den Übergang in die“ hat 112 Zeichen) – „… am Ende der
// Jahrgangsstufe 8 (vgl. Kapitel 2) werden in den folgenden Tabellen …“ ist umbrochener Fließtext. Eine Zeile, die mit „(am) Ende …“ beginnt, endet ebenso
// damit bzw. mit einer Klammer bis zum Zeilenende – „am Ende der Jahrgangsstufe 8 über folgende Kompetenzen:“ ist umbrochener Fließtext
const kcShort = (l) => l.length <= 60 && !/[.!?…,;:]$/.test(l);   // kurze Zeile ohne Satzzeichen am Ende (Tabellenkopf, Spaltenüberschrift)
const SEK1_KEY = /^(?:Doppeljahrgangsstufen?|Jahrgangsstufen?|Jahrgänge|Jahrgang|Klassen?|Jg\.)\s*(?:10|[5-9])(?!\d)/i;
// nichts oder eine Klammer bis zum Zeilenende; open: die Klammer ist schon im Treffer geöffnet („… 9 (für den Übergang“ | „in die Sekundarstufe II)“)
const kcParenRest = (rest, open) => !rest || (open ? /^[^()]*\)?$/ : /^\([^)]*\)?$/).test(rest);
function kcHeadLike(l) {
  if (/[.!?…]$/.test(l)) return false;
  const m = SEK1_END1.exec(l) || SEK1_FINAL.exec(l), stop = m ? m.index + m[0].length : l.length, upto = m ? stop - (m[1] || "").length : l.length;
  const tail = kcParenRest(m ? l.slice(stop).trim() : "", !!m && /\([^)]*$/.test(m[0]));
  if (upto > 100 || (l.length > 100 && !tail)) return false;
  if (/^(?:am\s+|bis\s+zum\s+)?Ende\s/i.test(l)) return tail;
  return /^\d+(?:\.\d+)*\.?\s+\S/.test(l) || SEK1_KEY.test(l) || !!kcKind(l);
}

/* Seitentext ohne Kopf- und Fußzeilen (Nachtrag 56, Prüfung an echten Kerncurricula): Die hessischen Kerncurricula beginnen jede Seite mit 4–7 Zeilen wie
   „E T H I K“, „K A P IT E L 7 . 1“ (gesperrt), „Hessisches Kultusministerium“ bzw. „HMKB“, „Kerncurriculum Hessen“, „Sekundarstufe I – Gymnasium“ (auch mit dem
   gesperrten Fachnamen in derselben Zeile) und der Seitenzahl – ohne sie fiele die Überschrift aus dem Kopf der Seite. Entfernt werden in den ersten KC_TOP und
   den letzten KC_FOOT Zeilen: gesperrte Zeilen, die Seitenzahl (je Seite die erste allein stehende Zahl, deren Abstand zur Nummer der PDF-Seite auf mindestens
   40 % der Seiten vorkommt – auch bei vorangestellten Seiten – oder auf mindestens 15 %, wenn dabei eine Zahl über 12 steht: Wurden aus der PDF Seiten
   entfernt, gibt es mehrere Abstände, und hinter der Lücke blieb sonst die Seitenzahl stehen (Nachtrag 56, Gegenprüfung); Kapitelnummern in eigener Zeile –
   höchstens 12 – auf aufeinanderfolgenden Seiten haben dagegen ebenfalls einen gemeinsamen Abstand und bleiben, solange er auf weniger als 40 % der Seiten vorkommt) und Zeilen, die oben bzw. unten auf mindestens 30 % der Seiten stehen – nie eine Zeile mit einem Jahrgang
   oder einer Kapitelnummer und nie ein Spaltenkopf einer Synopse: eine Zeile mit dem Namen eines allgemeinen Teils („Bildungsstandards“, „Bildungsstandards
   Hauptschulabschluss (HSA)“), die auf mindestens der Hälfte ihrer Seiten höchstens KC_NEAR Zeilen neben einer Jahrgangsangabe steht (in einem kurzen
   Ausschnitt mit den Synopsen stünde sie auf 30 % der Seiten; „Bildungsstandards und Inhaltsfelder“ als Kopfzeile jeder Seite entfällt weiter, solange sie auf weniger als der Hälfte ihrer Seiten neben einer Jahrgangsangabe steht). Danach werden
   Fortsetzungszeilen verbunden: eine Kapitelnummer in eigener Zeile mit ihrer Überschrift („6“ | „Lernzeitbezogene …“; nur Kapitel 1–12 – eine stehen
   gebliebene Seitenzahl wie „22“ | „Inhaltsfelder“ wird so nicht zur Kapitelüberschrift), ein umbrochenes „… am Ende der“ | „Jahrgangsstufe 9/10“, eine
   Jahrgangszahl am Anfang der nächsten Zeile („… am Ende der Jahrgangsstufe“ | „6“ – vor der Regel zur Kapitelnummer), die zweite Hälfte von „9 (G8) bzw. 10 (G9)“
   („… 9 (G8)“ | „bzw. 10 (G9)“, „… 9“ | „(G8) bzw. 10 (G9)“) und „und …“/„sowie …“ hinter einer kurzen nummerierten Überschrift („6 Lernzeitbezogene
   Kompetenzerwartungen“ | „und Inhaltsfelder am Ende der Jahrgangsstufe 9/10 …“); Zeilen ohne Buchstaben und Ziffern (Aufzählungszeichen) entfallen. */
const KC_TOP = 10, KC_FOOT = 3, KC_NEAR = 5, KC_NUM = /^\d{1,3}$/, KC_CHNUM = /^(?:1[0-2]|[1-9])(?:\.\d{1,2}){0,3}\.?$/;
const KC_SPLIT_A = /(?:\bam|\bzum|\bEnde(?:\s+(?:der|des|von))?)$/i, KC_SPLIT_B = /^(?:(?:der|des|von)\s+)?(?:Ende\b|Doppeljahrgangsstufe|Jahrgangsstufe|Jahrgang|Klassen?\b|Sekundarstufe\b)/i;
// Fortsetzungszeilen (Nachtrag 56, Gegenprüfung): Jahrgangszahl in der nächsten Zeile; „… 9 (G8)“ | „bzw. 10 (G9)“ (ein Bindewort auf einer der beiden Seiten);
// „und …“/„sowie …“ hinter einer kurzen nummerierten Überschrift ohne Satzzeichen am Ende
const KC_GRADE_WORD = /\b(?:Doppeljahrgangsstufen?|Jahrgangsstufen?|Jahrgänge|Jahrgangs?|Klassen?)$/i, KC_GRADE_NR = /^(?:1[0-3]|[1-9])(?!\d|\.\d)/;
const KC_OR_A = /(?:^|[^\d.])(?:1[0-3]|[1-9])(?:\s*\(G[89]\))?(\s*(?:bzw\.?|oder|\/))?$/i;
const KC_OR_B = /^(?:\(G[89]\)\s*)?((?:bzw\.?|oder|\/)\s*)?(?:(?:Jahrgangsstufen?|Klassen?)\s*)?(?:1[0-3]|[1-9])(?!\d)/i;
function kcJoin(p, l) {
  if ((KC_GRADE_WORD.test(p) && KC_GRADE_NR.test(l)) || (KC_CHNUM.test(p) && /^[A-ZÄÖÜ„"]/.test(l)) || (KC_SPLIT_A.test(p) && KC_SPLIT_B.test(l))) return true;
  const a = KC_OR_A.exec(p), b = a && KC_OR_B.exec(l);
  if (b && (a[1] || b[1])) return true;
  return KC_NUMBERED.test(p) && p.length < 100 && !/[.!?…,;:]$/.test(p) && /^(?:und|sowie)\s/.test(l);
}
const KC_JOIN_MAX = 200;   // an eine schon so lange Zeile wird nichts mehr gehängt (keine Überschrift ist so lang; sonst wüchse die Zeile, und jede Prüfung läse sie ganz – Nachtrag 56, Gegenprüfung)
const kcNorm = (l) => l.toLowerCase().replace(/\s+/g, " ");
// gesperrt: mindestens 4 Stücke, im Schnitt höchstens 2,6 Zeichen, überwiegend Buchstaben („E T H I K“, „EV AN GE LIS CHE RE LIG IO N“, „K A P IT E L 7 . 1“)
const kcSpaced = (l) => { const w = l.split(/\s+/).filter(Boolean), s = w.join(""); return w.length >= 4 && s.length <= 2.6 * w.length && (s.match(/\p{L}/gu) || []).length >= Math.max(3, 0.6 * s.length); };
const SEK1_HEAD1 = new RegExp(SEK1_HEAD.source, "i"), kcGradeLine = (l) => SEK1_HEAD1.test(l) || SEK1_END1.test(l) || SEK1_FINAL.test(l);
function kcBody(pages) {
  const L = pages.map((t) => lines(t).filter((l) => /[\p{L}\d]/u.test(l))), isEdge = (ls, k) => k < KC_TOP || k >= ls.length - KC_FOOT;
  const withText = L.filter((ls) => ls.length).length, offs = new Map(), top = new Map(), freq = new Map(), near = new Map(), inc = (m, k) => m.set(k, (m.get(k) || 0) + 1);
  L.forEach((ls, i) => {
    const nums = new Map(), keys = new Map();   // nums: Abstand → Zahl; keys: Zeile → steht sie (Name eines allgemeinen Teils) neben einer Jahrgangsangabe?
    ls.forEach((l, k) => {
      if (!isEdge(ls, k)) return;
      if (KC_NUM.test(l)) nums.set(Number(l) - i - 1, Math.max(Number(l), nums.get(Number(l) - i - 1) || 0));
      else if (!/^\d/.test(l) && !kcGradeLine(l)) {
        const n = kcNorm(l);
        keys.set(n, keys.get(n) || (!!kcKind(l) && ls.slice(Math.max(0, k - KC_NEAR), k + KC_NEAR + 1).some(kcGradeLine)));
      }
    });
    nums.forEach((x, d) => { inc(offs, d); top.set(d, Math.max(x, top.get(d) || 0)); });
    keys.forEach((nb, n) => { inc(freq, n); if (nb) inc(near, n); });
  });
  const pageNo = new Set([...offs].filter(([d, c]) => c >= Math.max(2, Math.ceil(0.15 * withText)) && (c >= Math.ceil(0.4 * withText) || top.get(d) > 12)).map(([d]) => d));
  const run = [...freq].filter(([k, c]) => c >= Math.max(3, Math.ceil(0.3 * withText)) && 2 * (near.get(k) || 0) < c).map(([k]) => k);
  const isRun = (l) => { const n = kcNorm(l); return run.some((r) => n === r || (n.startsWith(r) && kcSpaced(n.slice(r.length)))); };   // „Sekundarstufe I – GymnasiumKATH O LIS …“
  return L.map((ls, i) => {
    let numDone = false;
    const kept = ls.filter((l, k) => {
      if (!isEdge(ls, k)) return true;
      if (!numDone && KC_NUM.test(l) && pageNo.has(Number(l) - i - 1)) return !(numDone = true);
      return !kcSpaced(l) && !isRun(l);
    }), res = [];
    for (const l of kept) {
      const p = res.length ? res[res.length - 1] : null;
      if (p !== null && p.length <= KC_JOIN_MAX && kcJoin(p, l)) res[res.length - 1] = p + " " + l; else res.push(l);
    }
    return res;
  });
}
export function detectKcSek1(pages) {
  const out = {}, add = (k, n) => (out[k] = out[k] || []).push(n), body = kcBody(pages);
  let cur = null, gen = "allgemein";
  pages.forEach((t, i) => {
    if (isToc(t)) return;
    const head = body[i].slice(0, 8), chs = head.map(kcChapter), ch = chs.find(Boolean) || null;
    const hl = head.map((l, k) => !!chs[k] || kcHeadLike(l)), stand = head.some((l, k) => hl[k] && /Bildungsstandard/i.test(l));
    // steht eine nummerierte Überschrift auf der Seite, zählen nur sie, überschriftartige und kurze Zeilen (Tabellenköpfe: „Jahrgangsstufe 5/6“ | „zusätzlich dazu
    // nach Abschluss der Jahrgangsstufe 9/10“) – ein Jahrgang im Fließtext („Die Lernenden erwerben bis zum Ende der Jahrgangsstufe 8 …“, „Kompetenzaufbau von
    // Jahrgang 1 bis zur Jahrgangsstufe 10“ unter „1 Konzept – Struktur – Perspektiven“) macht den Teil nicht zur Seite eines Jahrgangs
    const only = ch || head.some((l) => KC_NUMBERED.test(l));
    const use = head.map((l, k) => (!only || hl[k] || kcShort(l) ? { ...sek1Line(l, hl[k], stand), head: hl[k] } : null)).filter(Boolean), named = new Set();
    for (const m of use.map((x) => x.text).join(" ").matchAll(SEK1_HEAD)) sek1Grades(m[1], named);
    // Übersicht über mehrere Jahrgänge bzw. Synopse mit einem Jahrgang der Grundschule
    if (named.size > 2 || (named.size && use.some((x) => x.head && KC_PRIM.test(x.text)))) { cur = null; if (ch) gen = ch; add(gen, i + 1); return; }
    const end = use.find((x) => x.end);
    // eine nummerierte Überschrift beginnt den Abschnitt ihres (Doppel-)Jahrgangs („4.1 Lernzeitbezogene Kompetenzerwartungen am Ende der Jahrgangsstufe 6“ → 5/6,
    // „6 … am Ende der Jahrgangsstufe 9/10“ → 9/10), ohne Jahrgang den allgemeinen Teil; die Bildungsstandards am Ende der Sekundarstufe I gelten für alle
    // Jahrgänge – nie für den vorigen Abschnitt
    if (named.size) cur = [...named].sort((x, y) => x - y);
    else if (ch) { cur = null; gen = ch; }
    else if (end) { cur = null; gen = end.kind || gen; }
    if (cur) cur.forEach((g) => add(g, i + 1)); else add(gen, i + 1);
  });
  return out;
}

/* Schulinternes E-Phasen-Curriculum: E1.x / E2.x je Seite */
export function detectECurriculum(pages) {
  const out = {};
  pages.forEach((t, i) => {
    const m = /\bE([12])\.\d\b/.exec(t);
    const k = m ? "E" + m[1] : "alle";
    (out[k] = out[k] || []).push(i + 1);
  });
  return out;
}

/* Schulcurriculum Grundschule (Jahrgänge 1–4): „Jahrgang 2“, „Jahrgangsstufe 3/4“ (dann für 3 und 4), „Klasse 1“, „(2_1)“ –
   Seiten ohne Angabe gehören zum vorigen Jahrgang; Seiten, deren Kopf mehr als zwei Jahrgänge nennt, sind Übersicht (allgemein) */
const GS_HEAD = /\b(?:Jahrgangsstufen?|Jahrgang|Klasse|Jg\.)\s*([1-4])(?:\s*(?:\/|–|-|und)\s*([1-4]))?(?!\d)/;
export function detectGsCurriculum(pages) {
  const out = {}, add = (k, n) => (out[k] = out[k] || []).push(n);
  let cur = null;
  pages.forEach((t, i) => {
    const head = lines(t).slice(0, 8).join(" ");
    const named = new Set();
    for (const m of head.matchAll(new RegExp(GS_HEAD.source, "g"))) { named.add(m[1]); if (m[2]) named.add(m[2]); }
    if (named.size > 2) { add("allgemein", i + 1); cur = null; return; }
    const m = GS_HEAD.exec(head), u = !m && /\(([1-4])_\d+\)/.exec(head);
    if (m) cur = [...new Set([m[1], m[2]].filter(Boolean))].sort();
    else if (u) cur = [u[1]];
    if (cur) cur.forEach((g) => add(g, i + 1)); else add("allgemein", i + 1);
  });
  return out;
}

export function detectSections(kind, subjectName, pages) {
  if (kind === "kcgo") return detectKcgo(pages);
  if (kind === "gs-curriculum") return detectGsCurriculum(pages);
  if (kind === "abiturerlass") return detectErlass(pages, subjectName);
  if (kind === "schulcurriculum") return detectCurriculum(pages);
  if (kind === KC_SEK1) return detectKcSek1(pages);
  if (kind === "e-curriculum") return detectECurriculum(pages);
  return { alle: range(1, pages.length) };
}

/* Seitenangaben „12–24, 31“ ⇄ [12, …, 24, 31] */
export function parseRanges(s, max) {
  const out = new Set();
  for (const part of String(s || "").split(/[,;]+/)) {
    const m = /^\s*(\d+)\s*(?:[-–]\s*(\d+))?\s*$/.exec(part);
    if (!m) continue;
    const a = Number(m[1]), b = m[2] ? Number(m[2]) : a;
    for (let k = Math.min(a, b); k <= Math.max(a, b) && k <= (max || 9999); k++) if (k >= 1) out.add(k);
  }
  return [...out].sort((x, y) => x - y);
}
export function formatRanges(nums) {
  const s = [...(nums || [])].sort((a, b) => a - b), out = [];
  for (let i = 0; i < s.length; i++) { let j = i; while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++; out.push(i === j ? String(s[i]) : s[i] + "–" + s[j]); i = j; }
  return out.join(", ");
}
export const SECTION_LABELS = {
  grundlagen: "Didaktische Grundlagen (Kap. 2)", standards: "Bildungsstandards (3.2)", regeln: "Verbindliche Regelungen (3.3)",
  E1: "E1", E2: "E2", Q1: "Q1", Q2: "Q2", Q3: "Q3", Q4: "Q4", fach: "Fachteil", allgemein: "Allgemein/Übersicht", alle: "Ganzes Dokument",
  kompetenzen: "Kompetenzen/Bildungsstandards", inhaltsfelder: "Inhaltsfelder",   // Kerncurriculum Sekundarstufe I (Nachtrag 56)
};
export const sectionLabel = (k) => SECTION_LABELS[k] || (/^\d+$/.test(k) ? "Jahrgang " + k : k);

/* ---------- Text einer PDF-Seite aus den PDF.js-Textstücken (Zeilenwechsel, wenn sich die Grundlinie ändert) ---------- */
export function pageText(items) {
  let line = "", lastY = null, txt = "";
  for (const it of items || []) {
    if (typeof it.str !== "string") continue;
    const y = it.transform ? Math.round(it.transform[5]) : lastY;
    if (lastY !== null && y !== lastY) { txt += line.trimEnd() + "\n"; line = ""; }
    line += it.str + (it.hasEOL ? "\n" : "");
    lastY = y;
  }
  return (txt + line).replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

/* ---------- Arten von Planungsgrundlagen ---------- */
export const BASE_KINDS = {
  schulcurriculum: { label: "Schulcurriculum (Sekundarstufe I)", hint: "Fachcurriculum der Schule für die Jahrgänge 5–10. Die Plattform ordnet die Seiten den Jahrgängen zu (z. B. „(8_1)“ oder „Jahrgang 6“)." },
  [KC_SEK1]: { label: "Kerncurriculum Sekundarstufe I", hint: "Kerncurriculum des Landes für die Jahrgänge 5–10 des Gymnasiums (Bildungsstandards, Kompetenzen, Inhaltsfelder). Die Plattform erkennt Abschnitte je Doppeljahrgang („Jahrgangsstufen 7/8“ – dann für 7 und 8) bzw. je Jahrgang und die allgemeinen Teile (Kompetenzen, Bildungsstandards, Inhaltsfelder; sie gelten für alle Jahrgänge 5–10). Findet sie keine Jahrgänge, gilt das ganze Dokument für alle Jahrgänge 5–10." },
  kcgo: { label: "Kerncurriculum gymnasiale Oberstufe (KCGO)", hint: "Gilt für E-Phase und Q1–Q4. Die Plattform erkennt Grundlagen, Bildungsstandards, verbindliche Regelungen und die Kurshalbjahre E1–Q4." },
  "e-curriculum": { label: "Schulinternes E-Phasen-Curriculum", hint: "Gilt für die Einführungsphase (E1/E2)." },
  abiturerlass: { label: "Abiturerlass", hint: "Gilt für die Q-Kurse, denen Sie ihn zuordnen (je Abiturjahrgang ein eigener Erlass). Die Plattform sucht den Fachteil heraus; der Erlass darf alle Fächer enthalten." },
  "gs-curriculum": { label: "Schulcurriculum Grundschule (Jahrgänge 1–4)", hint: "Fachcurriculum der Grundschule für die Jahrgänge 1–4. Die Plattform ordnet die Seiten den Jahrgängen zu (z. B. „Jahrgang 2“ oder „Jahrgangsstufe 3/4“ – dann für 3 und 4)." },
  sonstiges: { label: "Sonstige Vorgabe", hint: "z. B. Fachkonferenzbeschluss oder Lehrplan eines anderen Fachs – gilt für die Jahrgänge/Kurse, die Sie auswählen." },
};
export const baseKindLabel = (k) => (BASE_KINDS[k] || {}).label || k;

/* ---------- Welche Seiten einer Grundlage gelten für eine Klasse bzw. einen Kurs? ---------- */
// b = { kind, pages, sections, scope } (sections/scope als Objekt/Array oder JSON-Text, wie in der Datenbank)
const obj = (v, d) => { if (typeof v !== "string") return v == null ? d : v; try { return JSON.parse(v) ?? d; } catch { return d; } };
const gkey = (k) => (/^\d+/.test(k) ? String(parseInt(k, 10)) : k ? k[0] : "");
const halfOf = (k) => (/^Q[1-4]-/.test(k) ? k.slice(0, 2) : k && k[0] === "E" ? "E" : null);
export function wantedSections(b, klass) {
  if (b.kind === "gs-curriculum") return [];   // gilt nur für die Grundschule (wantedGsSections), nie für Klassen des Gymnasiums
  const key = gkey(klass), sec = obj(b.sections, {}), scope = obj(b.scope, []);
  const all = () => range(1, b.pages).map((n) => ({ n, part: "alle" }));
  const pick = (...keys) => keys.flatMap((k) => (sec[k] || []).map((n) => ({ n, part: k })));
  if (b.kind === "schulcurriculum") {
    if (key === "E" || key === "Q") return [];
    if (scope.length && !scope.includes(key)) return [];
    if (sec[key]) return pick(key, "allgemein");
    return Object.keys(sec).some((k) => /^\d+$/.test(k)) ? [] : all();
  }
  if (b.kind === KC_SEK1) {   // Nachtrag 56: nur die Jahrgänge 5–10 – nie E/Q (dort gilt das KCGO), nie die Grundschule
    if (!SEK1_GRADES.includes(key)) return [];
    if (scope.length && !scope.includes(key)) return [];
    // Seiten des Jahrgangs (ein Doppeljahrgang steht bei beiden), dazu die allgemeinen Teile; ohne Abschnitte das ganze Dokument
    return Object.keys(sec).length ? pick(key, ...KC_SEK1_GENERAL) : all();
  }
  if (b.kind === "kcgo") {
    if (key !== "E" && key !== "Q") return [];
    return [...pick("regeln", ...(key === "E" ? ["E1", "E2"] : [halfOf(klass)])), ...pick("grundlagen", "standards")];
  }
  if (b.kind === "e-curriculum") return key === "E" ? (Object.keys(sec).length ? pick("E1", "E2", "alle") : all()) : [];
  if (b.kind === "abiturerlass") {
    if (key !== "Q" || !scope.includes(klass)) return [];
    return sec.fach ? pick("fach") : all();
  }
  return scope.includes(key) || scope.includes(klass) ? all() : [];
}
// Was fehlt für eine Klasse/einen Kurs? (Texte für die Lehrkraft)
export function missingFor(bases, subject, subjectLabel, klass) {
  const key = gkey(klass), out = [], short = String(klass || "").replace("-", " ");
  const has = (kind, f) => bases.some((b) => b.kind === kind && (!f || f(b)));
  if (key === "E" || key === "Q") {
    if (!has("kcgo")) out.push("KCGO " + subjectLabel);
    if (key === "E" && subject === "powi" && !has("e-curriculum")) out.push("schulinternes E-Phasen-Curriculum");
    if (key === "Q" && !has("abiturerlass", (b) => obj(b.scope, []).includes(klass))) out.push("Abiturerlass für den Kurs " + short);
  } else {
    if (!bases.some((b) => b.kind === "schulcurriculum" && wantedSections(b, klass).length)) out.push("Schulcurriculum " + subjectLabel + " für Jahrgang " + key);
    // Nachtrag 56: in den Jahrgängen 5–10 auch das Kerncurriculum Sekundarstufe I (fehlt, solange keins mit Seiten für diesen Jahrgang vorliegt)
    if (SEK1_GRADES.includes(key) && !has(KC_SEK1, (b) => wantedSections(b, klass).length)) out.push(BASE_KINDS[KC_SEK1].label + " " + subjectLabel);
  }
  return out;
}
/* Klasse bzw. Kurs der Jahrgänge 5–10 (Gymnasium, Sekundarstufe I): dort gilt das Kerncurriculum Sekundarstufe I – nie in E/Q, nie in der Grundschule */
export const isSek1Class = (klass) => SEK1_GRADES.includes(gkey(String(klass || "")));
/* Grundschule: welche Seiten eines Curriculums (Jahrgänge 1–4) gelten für einen Jahrgang (grade = "1" … "4")? */
export function wantedGsSections(b, grade) {
  const g = String(grade), sec = obj(b.sections, {}), scope = obj(b.scope, []);
  if (scope.length && !scope.includes(g)) return [];
  if (sec[g]) return [g, "allgemein"].flatMap((k) => (sec[k] || []).map((n) => ({ n, part: k })));
  if (Object.keys(sec).some((k) => /^\d+$/.test(k))) return [];
  return range(1, b.pages).map((n) => ({ n, part: "alle" }));
}
// Was fehlt einem Grundschulkurs? Religion: das Schulcurriculum Ev. Religion (Grundschule) für seinen Jahrgang
export function missingForGs(bases, course) {
  if (!course || !course.religion) return [];
  const grade = String(course.grade);
  const has = (bases || []).some((b) => b.kind === "gs-curriculum" && (b.subject === undefined || b.subject === "evrel") && wantedGsSections(b, grade).length);
  return has ? [] : ["Schulcurriculum Ev. Religion (Grundschule) für Jahrgang " + grade];
}
// Gibt es im laufenden (z. B. „2026/27“) oder einem schon angelegten späteren Schuljahr einen Religionskurs dieses Jahrgangs? Nur dann meldet
// die Status-Tabelle bei Ev. Religion „fehlt“ – Kurse früherer Schuljahre zählen nicht (wie „Ihre Kurse“ / „Frühere Schuljahre“ der Übersicht);
// ein Kurs ohne eingetragenes Schuljahr zählt als laufend.
export function gsReligionCourseIn(courses, grade, schoolYear) {
  return (courses || []).some((k) => k && k.religion && String(k.grade) === String(grade) && (!k.schoolYear || !schoolYear || String(k.schoolYear) >= schoolYear));
}
