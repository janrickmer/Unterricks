---
name: Unterricks
description: "Unterrichtsplattform einer Lehrkraft: jede Sitzung eine getönte Overhead-Folie – mit Folienstift beschriftet, bis zum Abdeckblatt aufgedeckt."
colors:
  # Leuchtfläche und Tinte (hell)
  ground: "#f2f5fa"
  surface: "#ffffff"
  surface-2: "#e9eef6"
  paper: "#eef2f8"
  text: "#13213b"
  ink: "#13213b"
  muted: "#4d5a73"
  line: "#d5dce8"
  line-ui: "#7d8aa2"
  # Fachfolien und Marke
  blau: "#2557c7"
  violett: "#6a3cc0"
  kupfer: "#b2490c"
  marke: "#16264a"
  blau-t: "#e5ebf8"
  violett-t: "#ede8f7"
  kupfer-t: "#f6e9e2"
  marke-t: "#e8edf7"
  # Markerfolie
  gelb: "#ffd43b"
  gelb-kante: "#e5b80f"
  gelb-t: "#fff5cf"
  # Signale
  rot: "#c8281e"
  rot-tief: "#a81f17"
  rot-t: "#fbe9e7"
  gruen: "#14794a"
  gruen-tief: "#116a40"
  gruen-t: "#e3f2ea"
  # Kennfarbe des Feldes „Druckaufträge für den nächsten Arbeitstag“ (Wunsch der Lehrkraft, nur dort)
  orange: "#e05d00"
  orange-t: "#fff0dc"
  # Unterrichtsfrei (Nachtrag 24): Schraffur aus zwei Tönen mit Kante
  frei-t: "#edf0f5"
  frei-s: "#dce2ec"
  frei-k: "#7d8aa2"
  # Grüner Pfeil der Ansicht „Ich bin jetzt im Unterricht“ (Nachtrag 35): aktuelle Phase laut Live-Präsentation
  pfeil: "#14794a"
  # Grüner Knopf „Unterricht starten“ (Nachtrag 61, Wunsch der Lehrkraft – Ausnahme von der Signal-Regel)
  start: "#14794a"
  # Projektionsfläche des Live-Fensters (in beiden Modi gleich)
  stage: "#0b111e"
  stage-text: "#cfd8e6"
  # Timer der Live-Präsentation (Nachtrag 16; liegt auf der Projektionsfläche – in beiden Modi gleich)
  timer: "#13213b"
  timer-bar: "#ffd43b"
  timer-last: "#ff9a45"
  timer-over: "#c8281e"
  timer-pause: "#2b3550"
  # Dunkelmodus: Projektor im abgedunkelten Raum
  ground-dark: "#0b111e"
  surface-dark: "#131b2c"
  surface-2-dark: "#1a2438"
  paper-dark: "#182134"
  text-dark: "#e8edf6"
  muted-dark: "#a6b2c7"
  line-dark: "#26324a"
  line-ui-dark: "#5a6884"
  marke-dark: "#23396a"
  blau-t-dark: "#1a2a4f"
  violett-t-dark: "#261d45"
  kupfer-t-dark: "#3a2216"
  marke-t-dark: "#1c2436"
  gelb-t-dark: "#3a3214"
  rot-t-dark: "#3d1a1a"
  gruen-t-dark: "#12301f"
  orange-dark: "#ff9a45"
  orange-t-dark: "#37230f"
  frei-t-dark: "#182033"
  frei-s-dark: "#232d44"
  frei-k-dark: "#7987a3"
  pfeil-dark: "#5fd39a"
  start-dark: "#5fd39a"
  fach-text-dark: "#c9d3e6"
  blau-text-dark: "#8db0ff"
  violett-text-dark: "#bfa6ff"
  kupfer-text-dark: "#ffa766"
  ok-dark: "#5fd39a"
  err-dark: "#ff8a80"
typography:
  display:
    fontFamily: '"Atkinson Mono", ui-monospace, "SF Mono", Menlo, Consolas, monospace'
    fontSize: "clamp(3.5rem, 15vw, 12rem)"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: ".1em"
  code:
    fontFamily: '"Atkinson Mono", ui-monospace, "SF Mono", Menlo, Consolas, monospace'
    fontSize: "clamp(2.2rem, 1.6rem + 2.2vw, 3.2rem)"
    fontWeight: 800
    lineHeight: 1.1
    letterSpacing: ".08em"
    fontFeature: "tnum"
  headline:
    fontFamily: '"Atkinson Next", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'
    fontSize: "clamp(1.8rem, 1.25rem + 1.9vw, 2.6rem)"
    fontWeight: 800
    lineHeight: 1.18
    letterSpacing: "-.02em"
  title:
    fontFamily: '"Atkinson Next", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'
    fontSize: "1.28rem"
    fontWeight: 800
    lineHeight: 1.18
    letterSpacing: "-.01em"
  title-small:
    fontFamily: '"Atkinson Next", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'
    fontSize: "1.08rem"
    fontWeight: 700
    lineHeight: 1.18
  body:
    fontFamily: '"Atkinson Next", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'
    fontSize: "1.0625rem"
    fontWeight: 400
    lineHeight: 1.55
  label:
    fontFamily: '"Atkinson Next", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'
    fontSize: ".95rem"
    fontWeight: 700
  button:
    fontFamily: '"Atkinson Next", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'
    fontSize: "1rem"
    fontWeight: 700
    lineHeight: 1.2
  chip:
    fontFamily: '"Atkinson Next", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'
    fontSize: ".92rem"
    fontWeight: 700
    lineHeight: 1.2
  badge:
    fontFamily: '"Atkinson Next", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'
    fontSize: ".82rem"
    fontWeight: 700
    lineHeight: 1.2
  tag:
    fontFamily: '"Atkinson Next", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'
    fontSize: ".78rem"
    fontWeight: 800
    lineHeight: 1.2
  hint:
    fontFamily: '"Atkinson Next", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'
    fontSize: ".9rem"
    fontWeight: 400
  brand:
    fontFamily: '"Atkinson Next", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'
    fontSize: "1.2rem"
    fontWeight: 800
    letterSpacing: "-.01em"
  code-input:
    fontFamily: '"Atkinson Mono", ui-monospace, "SF Mono", Menlo, Consolas, monospace'
    fontSize: "1.3rem"
    fontWeight: 400
    letterSpacing: ".12em"
rounded:
  radius: "16px"
  radius-s: "10px"
  pill: "999px"
  foil: "20px"
  modal: "18px"
  item: "12px"
  tag: "8px"
  focus: "6px"
spacing:
  container: "1280px"
  container-narrow: "780px"
  sidebar: "360px"
  gutter: "1rem"
  gutter-mobile: ".75rem"
  grid: "1.25rem"
  card-gap: "1.15rem"
  field: ".95rem"
  stack: ".8rem"
  row: ".6rem"
  list: ".55rem"
  chips: ".45rem"
components:
  button:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    typography: "{typography.button}"
    rounded: "{rounded.radius-s}"
    padding: ".6rem 1.05rem"
    height: "44px"
  button-hover:
    backgroundColor: "{colors.surface-2}"
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "#fff"
    typography: "{typography.button}"
    rounded: "{rounded.radius-s}"
    padding: ".6rem 1.05rem"
    height: "44px"
  button-primary-dark:
    backgroundColor: "{colors.text-dark}"
    textColor: "{colors.ink}"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.text}"
  button-danger:
    textColor: "{colors.rot}"
  button-danger-hover:
    backgroundColor: "{colors.rot-t}"
  button-onair:
    backgroundColor: "{colors.rot}"
    textColor: "#fff"
  button-onair-hover:
    backgroundColor: "{colors.rot-tief}"
  button-small:
    padding: ".35rem .7rem"
    height: "36px"
  button-big:
    rounded: "{rounded.item}"
    padding: ".85rem 1.4rem"
    height: "54px"
  button-on-band:
    backgroundColor: "rgba(10, 16, 30, .22)"
    textColor: "#fff"
  button-on-band-hover:
    backgroundColor: "rgba(10, 16, 30, .34)"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    typography: "{typography.body}"
    rounded: "{rounded.radius-s}"
    padding: ".6rem .75rem"
    height: "44px"
  input-code:
    typography: "{typography.code-input}"
  nav-link:
    backgroundColor: "transparent"
    textColor: "{colors.text}"
    rounded: "{rounded.radius-s}"
    padding: ".5rem .8rem"
  nav-link-hover:
    backgroundColor: "{colors.surface-2}"
  nav-link-current:
    backgroundColor: "{colors.marke-t}"
    textColor: "{colors.marke}"
  pagehead:
    backgroundColor: "{colors.marke}"
    textColor: "#fff"
    typography: "{typography.headline}"
    padding: "1.5rem 0 1.65rem"
  pagehead-powi:
    backgroundColor: "{colors.blau}"
  pagehead-evrel:
    backgroundColor: "{colors.violett}"
  pagehead-ethik:
    backgroundColor: "{colors.kupfer}"
  chip:
    backgroundColor: "rgba(10, 16, 30, .2)"
    textColor: "#fff"
    typography: "{typography.chip}"
    rounded: "{rounded.pill}"
    padding: ".32rem .8rem"
  chip-strong:
    backgroundColor: "#fff"
    textColor: "{colors.marke}"
  badge:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.muted}"
    typography: "{typography.badge}"
    rounded: "{rounded.pill}"
    padding: ".22rem .62rem"
  badge-ok:
    backgroundColor: "{colors.gruen-t}"
    textColor: "{colors.gruen}"
  badge-stop:
    backgroundColor: "{colors.rot-t}"
    textColor: "{colors.rot}"
  badge-onair:
    backgroundColor: "{colors.rot}"
    textColor: "#fff"
  badge-ink:
    backgroundColor: "{colors.ink}"
    textColor: "#fff"
  badge-hw:
    backgroundColor: "{colors.gelb-t}"
    textColor: "{colors.text}"
  ftag:
    backgroundColor: "{colors.marke}"
    textColor: "#fff"
    typography: "{typography.tag}"
    rounded: "{rounded.tag}"
    padding: ".34rem .5rem"
  ftag-powi:
    backgroundColor: "{colors.blau}"
  ftag-evrel:
    backgroundColor: "{colors.violett}"
  ftag-ethik:
    backgroundColor: "{colors.kupfer}"
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.radius}"
    padding: "1.25rem 1.35rem"
  card-mobile:
    padding: "1rem .95rem"
  card-row:
    backgroundColor: "transparent"
    padding: ".75rem .4rem"
  card-row-hover:
    backgroundColor: "{colors.marke-t}"
  list-item:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.item}"
    padding: ".75rem .9rem"
  hauptweg:
    backgroundColor: "{colors.gelb}"
    textColor: "{colors.ink}"
    rounded: "{rounded.radius}"
    padding: "1.25rem 1.35rem"
  hauptweg-button:
    backgroundColor: "{colors.ink}"
    textColor: "#fff"
    rounded: "{rounded.item}"
    padding: ".85rem 1.4rem"
    height: "54px"
  stopfield:
    backgroundColor: "{colors.rot}"
    textColor: "#fff"
    rounded: "{rounded.tag}"
    padding: ".32rem .75rem"
  covered:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.muted}"
    padding: ".7rem 1rem .95rem"
  code-box:
    backgroundColor: "{colors.marke-t}"
    textColor: "{colors.text}"
    typography: "{typography.code}"
    rounded: "{rounded.item}"
    padding: ".9rem .6rem .8rem"
  codeshow:
    backgroundColor: "{colors.marke}"
    textColor: "#fff"
    typography: "{typography.display}"
    padding: "2rem"
  live-idle:
    backgroundColor: "{colors.marke-t}"
    textColor: "{colors.text}"
    rounded: "{rounded.radius}"
  live-stage:
    backgroundColor: "{colors.stage}"
    textColor: "{colors.stage-text}"
    rounded: "{rounded.radius}"
  tile:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.radius}"
    padding: "1.15rem 4.4rem 1.15rem 1.2rem"
  class-btn:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.item}"
    padding: ".7rem .3rem"
    height: "48px"
  class-btn-hover:
    backgroundColor: "{colors.marke-t}"
  class-btn-pressed:
    backgroundColor: "{colors.marke}"
    textColor: "#fff"
  lesson-number:
    backgroundColor: "{colors.marke-t}"
    textColor: "{colors.marke}"
    height: "2.1rem"
  course-members:
    textColor: "{colors.muted}"
    typography: "{typography.label}"
  notice:
    backgroundColor: "{colors.marke-t}"
    textColor: "{colors.text}"
    rounded: "{rounded.radius-s}"
    padding: ".75rem .95rem"
  notice-warn:
    backgroundColor: "{colors.paper}"
  notice-err:
    backgroundColor: "{colors.rot-t}"
  notice-ok:
    backgroundColor: "{colors.gruen-t}"
  toast:
    backgroundColor: "{colors.ink}"
    textColor: "#fff"
    rounded: "{rounded.item}"
    padding: ".75rem 1.05rem"
  toast-err:
    backgroundColor: "{colors.rot-tief}"
  toast-ok:
    backgroundColor: "{colors.gruen-tief}"
  modal:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.modal}"
---

# Design System: Unterricks

## Overview

**Creative North Star: „Folie & Aufdecken“**

Jede Sitzung ist eine Folie auf dem Overhead-Projektor. Die Seite ist die kühle Leuchtfläche, geschrieben wird mit Folienstift-Tinte, und jedes Fach legt seine getönte Farbfolie über den Kopf der Seite: Blau für Politik und Wirtschaft, Violett für Ev. Religion, Kupfer für Ethik. Die gelbe Markerfolie zeigt den Hauptweg „Stunde mit Claude planen“ bzw. „Einheit mit Claude planen“. Im Verlaufsplan liegt ab dem Zwischenstopp ein Abdeckblatt mit roter Kante – was darunter steht, ist noch nicht aufgedeckt, bleibt aber lesbar. Fach, Kurs und „Stunde n von m“ stehen auf jeder Seite im Kopfband.

Die Gestaltung ist ruhig und lesbar bis in die letzte Reihe eines hellen Klassenraums: eine Schriftfamilie (Atkinson Hyperlegible Next, für Codes ihre Mono-Schwester), Hierarchie allein über Größe und Gewicht, volle Farbe flächig und ohne Verlauf, weiche nach unten versetzte Schatten, Haarlinien statt Kästen in Kästen. Die Arbeitsseiten der Lehrkraft sind dicht und zweispaltig (in der Sitzung: Inhalt links, Sitzungscode und Sitzungsdaten rechts), Schüler:innen-Seiten schmal und einspaltig mit einem eindeutigen nächsten Schritt. Bewegung gibt es nur in der Sprache der Folien (seit Nachtrag 40, Freigabe der Lehrkraft vom 19.11.2026): Folien werden aufgelegt, der Folienstift schreibt, das Abdeckblatt wird weggezogen – benannt im Abschnitt „Bewegung“; Präsentation, Beamer und Live-Fenster bleiben ganz ohne Bewegung.

Verweigert sind graue Lernplattform-Karten mit einem einzigen Blau; falsch wäre eine Oberfläche, die kindlich, unruhig oder kühl-technisch wirkt. Hell- und Dunkelmodus folgen der Geräteeinstellung. Nichts wird von außen geladen – die Schriften liegen unter der SIL Open Font License in `public/fonts`. Kein Schulname, kein Schullogo, keine Schulfarben. Eine bewusst begrenzte Ausnahme ist der Escape-Room (`.er`, Petrol und Ocker, Serifenschrift): Er behält die von der Lehrkraft vorgegebene Gestaltung und gehört nicht zum System (siehe Components).

**Key Characteristics:**
- Leuchtfläche (`--ground`) und Folienstift-Tinte (`--ink`); drei Fachfolien, die sich per multiply mischen.
- Randloses Kopfband in der Fachfarbe mit Brotkrumen, Titel und Chips; „Stunde n von m“ als weißer Chip vorn.
- Gelb ist die Markerfolie des Hauptwegs, Rot steht nur für Zwischenstopp, Live und Fehler (als Fläche dazu nur die ausdrücklich gewünschten roten Hinweise: Notfall-Feibeitsblätter, „Das ist nicht die aktuellste Sitzung“, Hinweis der Lehrkraft für Eltern), Grün nur für erledigt bzw. gespeichert; Warnungen stehen in Tinte mit Warnsymbol.
- Eine Schriftfamilie in drei Gewichten (400, 700, 800); Codes in Atkinson Mono.
- Flache Flächen, weiche versetzte Schatten, Haarlinien; Symbole als eigene Strichzeichnungen im 24er-Raster.
- Signaturen: Kopfband mit Fachfolie, Hauptweg-Markerfolie, Abdeckblatt am Zwischenstopp, Sitzungscode groß in Mono.

## Colors

Kühle Leuchtfläche, Folienstift-Tinte und drei flächige Fachfolien; Gelb, Rot und Grün sind Signale mit genau einem Auftrag.

### Primary
Die Fachfolien – sie sagen auf jeder Seite, in welchem Fach man ist.
- **Politik-Blau** (`--blau`, #2557c7): Fachfolie für Politik und Wirtschaft – Kopfband, Fach-Schild, Fachkachel, gedrückter Klassenknopf, aktueller Lernschritt im Leupold-Schema. Die helle Tönung `--blau-t` (#e5ebf8) trägt die Flächen in der Seite: Codekasten, Hinweise, Tabellenköpfe, Listen-Hover, das ruhende Live-Fenster.
- **Religions-Violett** (`--violett`, #6a3cc0) mit `--violett-t` (#ede8f7): dieselben Aufgaben für Ev. Religion.
- **Ethik-Kupfer** (`--kupfer`, #b2490c) mit `--kupfer-t` (#f6e9e2): dieselben Aufgaben für Ethik.
- **Marken-Nachtblau** (`--marke`, #16264a) mit `--marke-t` (#e8edf7): das Band auf Seiten ohne Fach (Fächerübersicht, Einstellungen, Planungsgrundlagen, Fachwahl der Schüler:innen) und das Fach-Schild ohne Fach.

Das Attribut `data-fach` an `<html>` (`powi`, `evrel`, `ethik`; gesetzt von `setFach()` bzw. `pageHead({ fach })`) bestimmt die Fachfarbe der Seite. Es setzt drei Variablen: `--fach` (Fläche), `--fach-t` (Tönung) und `--fach-text` (Schrift-, Link- und Fokusfarbe). Ohne `data-fach` gelten `--marke` und `--marke-t`. Die Folie im Kopfband ist `--foil` = `color-mix(in srgb, var(--fach) 36%, #fff)`.

### Secondary
Die Markerfolie – der Hauptweg und, ganz dünn aufgetragen, Aufgaben und Ziele.
- **Markergelb** (`--gelb`, #ffd43b) mit der Kante `--gelb-kante` (#e5b80f): die Markerfolie des Hauptwegs – die Karte „Stunde mit Claude planen“ in der Sitzung und „Planung mit Claude“ mit dem Knopf „Einheit mit Claude planen“ in der Einheit. Auf Gelb steht immer #13213b; Gelb ändert sich im Dunkelmodus nicht.
- **Dünne Markerfolie** (`--gelb-t`, #fff5cf): Aufgabe und Ziel – die Hausaufgabe der Schüler:innen, die zentrale Lernaufgabe im Leupold-Schema, die Vertretungsanleitung für Schüler:innen und das Abzeichen „Hausaufgabe“; Kanten mit `color-mix(in srgb, var(--gelb-kante) 55%, var(--line))`.

### Tertiary
Die Signale – jede Farbe hat genau einen Auftrag.
- **Signalrot** (`--rot`, #c8281e): Zwischenstopp (Reiter, Kante des Abdeckblatts, Abzeichen), Live (Abzeichen „LIVE“, Knopf „Präsentation für alle beenden“) und Fehler (`--err`: Fehlertexte, Fehlerhinweise, Fehler-Toasts und Knöpfe für endgültige Aktionen; auch der Speicher in der Fußzeile der Lehrkraft ab 95 % – gleich scheitert das Hochladen). Als volle Fläche (`.alarm`) nur für ausdrücklich gewünschte rote Hinweise: Notfall-Feibeitsblätter, „Das ist nicht die aktuellste Sitzung“ (Nachtrag 44) und der Hinweis der Lehrkraft in der Elternansicht. Die tiefe Stufe `rot-tief` (#a81f17) trägt den Hover des Live-Knopfs und den Fehler-Toast, die Tönung `--rot-t` (#fbe9e7) Hinweise und Abzeichen.
- **Erledigt-Grün** (`--gruen`, #14794a) als `--ok`: gespeichert, verbunden, festgelegt, aktiv – in Zustandszeilen mit Häkchen. Die tiefe Stufe `gruen-tief` (#116a40) trägt Erfolgs-Toasts und das Erledigt-Abzeichen im Kopfband, die Tönung `--gruen-t` (#e3f2ea) Hinweise und Abzeichen.
- **Start-Grün** (`--start` = `--gruen` #14794a mit weißer Schrift 5,4 : 1; dunkel #5fd39a mit #0b111e, > 10 : 1 – wie `--pfeil`; Nachtrag 61): ausschließlich der Knopf „Unterricht starten“ in „Ich bin jetzt im Unterricht“ der Grundschule – ausdrücklicher Wunsch der Lehrkraft („ein Button "Unterricht starten" in grüner Farbe“). Eine Ausnahme von der Signal-Regel nur für diesen einen Knopf, wie das Orange der Druckaufträge; Grün heißt sonst weiter erledigt bzw. gespeichert, einen anderen grünen Knopf gibt es nicht.
- **Druckauftrags-Orange** (`--orange`, #e05d00, mit `--orange-t` #fff0dc; dunkel #ff9a45 und #37230f, dort das Drucker-Symbol in #13213b): das Feld „Druckaufträge für den nächsten Arbeitstag“ auf der Startseite und, seit Umbau 3.H5, der Drucker-Knopf je Tag im Kalender samt seinem Fenster – ausdrücklicher Wunsch der Lehrkraft („ein orangenes Feld mit einem Drucker als Symbol“). Kennfarbe dieses einen Feldes, keine Warnfarbe; Schrift darauf immer `--text`/`--muted`. Dieselben Farben hat seit Umbau 4.H5 der Kasten „Selbstlern-Unterricht“ ganz oben in der Schüleransicht (`.slv-intro`, Jg. 5/6 `.substitute.student`).
- **Einpack-Rot** (Nachtrag 28, nur der Kasten „Für den nächsten Arbeitstag einpacken“ direkt unter den Druckaufträgen und, seit Umbau 3.H5, der Rucksack-Knopf je Tag im Kalender): Fläche `--rot-t`, 2px-Kante, Taschen-Schild und Stichpunkte in `--err` (hell #c8281e mit weißem Symbol 5,6 : 1, dunkel #ff8a80 mit Tinte #13213b 7,0 : 1); Schrift immer `--text`/`--muted` (13,7 : 1 bzw. 13,1 : 1). Ausdrücklicher Wunsch der Lehrkraft („in einem roten Kasten“) – eine Ausnahme von der Signal-Regel nur für diesen Kasten, wie das Orange der Druckaufträge; die Karte „Mitbringen“ der Sitzungsseite bleibt neutral.
- **Timer-Farben** (`--timer-*`, nur das Band des Timers in der Live-Präsentation und der Knopf „Timer“, Nachtrag 16): läuft #13213b mit weißer Schrift und gelbem Balken (`--gelb`), **letzte Minute** #ff9a45 mit Schrift #13213b (7,6 : 1; Wunsch der Lehrkraft „letzte Minute orange“ – derselbe Ton wie das dunkle Druckauftrags-Orange, aber ein eigener Auftrag), **abgelaufen** Signalrot #c8281e mit weißer Schrift (5,6 : 1), pausiert #2b3550 mit #e8edf6 und grauem Balken (#9fb0cc). Das Band liegt immer auf der Projektionsfläche (dunkel) und ist deshalb hell wie dunkel gleich.
- **Unterrichtsfrei** (`--frei-t` #edf0f5, `--frei-s` #dce2ec, Kante `--frei-k` #7d8aa2; dunkel #182033, #232d44 und #7987a3; Nachtrag 24): die abgedeckte Folie – eine graublaue Schraffur aus zwei Tönen (`repeating-linear-gradient` 135°, 7px) für unterrichtsfreie Tage im Wochenkalender, dazu die Fläche der Schulangabe in den Einstellungen und der ruhige Hinweis „Liegt auf einem unterrichtsfreien Tag“. Keine Signalfarbe, kein Fach; Schrift darauf immer `--text` (mindestens 11 : 1 auf beiden Tönen, hell wie dunkel). Unterrichtsfrei steht nie nur als Fläche da – immer mit Text („Herbstferien – unterrichtsfrei (Gymnasium)“).
- **Warnungen haben keine eigene Farbe.** `--warn` ist `--text`: `.warnc` und `.notice.warn` zeigen Tinte mit dem Warnsymbol (`--ico-alert`, als Maske in Schriftfarbe); der Hinweis liegt auf `--paper`.

### Neutral
Leuchtfläche und Tinte.
- **Leuchtfläche** (`--ground`, #f2f5fa): Seitenhintergrund.
- **Folie** (`--surface`, #ffffff): Karten, Felder, Knöpfe, Kopfleiste.
- **Mattglas** (`--surface-2`, #e9eef6): Hover, neutrales Abzeichen, Ablagezone, Aufgabeneditor, Code-Hintergrund.
- **Papier** (`--paper`, #eef2f8): Abdeckblatt, Warnhinweis, verschachtelte Karten in Listen.
- **Folienstift-Tinte** (`--ink` und `--text`, #13213b): Schrift, Primärknopf, Tinten-Abzeichen, Toast. `--text` wechselt im Dunkelmodus, `--ink` bleibt.
- **Bleistiftgrau** (`--muted`, #4d5a73): Metadaten, Hinweise, Kursmitglieder, abgedeckter Text.
- **Haarlinie** (`--line`, #d5dce8): Trennlinien, Kartenränder, Tabellenzeilen.
- **Bedienkante** (`--line-ui`, #7d8aa2): Ränder von Feldern und Knöpfen (mindestens 3:1 gegen die Fläche, hell wie dunkel).
- **Projektionsfläche** (`stage`, #0b111e, mit Schrift `stage-text`, #cfd8e6 – feste Werte in `.live`): das laufende Live-Fenster der Schüler:innen, in beiden Modi gleich. Der Präsentationsmodus der Lehrkraft liegt auf #000.
- **Notizen der Lehrkraft** (`.notespane`, Nachtrag 20, nur im Präsentationsmodus mit getrenntem Beamerbild): unter der aktuellen Folie, so breit wie sie (auch mit Timer, wenn die Folie unter dem Band schmaler wird), gut ein Drittel der Spaltenhöhe, rollbar; Fläche #141c2e mit Kante `rgba(255, 255, 255, .14)` wie die Vorschau, Kopf „Notizen zu Folie n“ in #9fb0cc (800, Großbuchstaben wie „Als Nächstes“), Stichpunkte #f1f4fa in `clamp(1rem, 1.55vw, 1.4rem)` mit orangen Aufzählungspunkten (#f0a050) – in beiden Modi gleich (der Präsentationsmodus ist immer dunkel). Die Anweisung an die Lehrkraft (Nachtrag 42: erster Stichpunkt „Lehrkraft: …“, `li.pn-do`) ist hervorgehoben: der Satz halbfett (600), das Wort „Lehrkraft:“ als `<strong>` in 800 und Orange #f0a050 (wie die Aufzählungspunkte; auf #141c2e etwa 8 : 1), keine eigene Fläche – die Notizen bleiben ruhig; ein „Lehrkraft:“ an späterer Stelle bleibt gewöhnlich. An der Codefolie vor Folie 1 steht nur diese Anweisung aus Folie 1, im selben Aussehen, unter dem Kopf „Codefolie vor Folie 1 – Anweisung aus Folie 1“. In der Sitzung: Kasten `.notesbox` auf `--surface-2`, je Folie eine Zeile (Vorschaubild 16:9 links, Textfeld rechts; unter 560px untereinander), darüber der Hinweis zu den Grenzen samt „Beginnt die erste Zeile mit „Lehrkraft:“, wird sie als Ihre Anweisung hervorgehoben.“; würde das Speichern ein Feld kürzen, steht darunter ein Hinweis `.warnc` (Warnsymbol + fett in `--warn`, leer ausgeblendet). Die Anmerkungs-PDF: weiß, Kopfzeile grau, Überschrift dunkelblau mit orangem Strich, Stichpunkte mit orangem Punkt; die Anweisung „Lehrkraft: …“ ganz fett (Helvetica-Bold). In der PowerPoint-Fassung (Nachtrag 39) steht in den Notizen der Folie nur das Wort „Lehrkraft:“ fett.

### Dunkelmodus
„Projektor im abgedunkelten Raum“: Unter `@media (prefers-color-scheme: dark)` gilt `:root:not([data-theme="light"])` – ein `data-theme="light"` an `<html>` erzwänge den hellen Modus; derzeit setzt es kein Skript. Flächen, Linien und Tönungen kehren sich um (die Schlüssel `*-dark` in der Frontmatter), `--marke` hellt zu `marke-dark` auf. Die Fachfarben bleiben als Flächen (Band, Fach-Schild, Kachel), `--fach-text` wird zur hellen Schriftstufe des Fachs (`blau-text-dark`, `violett-text-dark`, `kupfer-text-dark`, ohne Fach `fach-text-dark`); `--ok` wird `ok-dark`, `--err` wird `err-dark`. Primärknopf und Tinten-Abzeichen kehren sich um (`text-dark` mit #13213b; der Primärknopf im Hover #fff), der Rahmen der Vertretung nimmt `--line-ui`. Die Bandfolie ist `color-mix(in srgb, var(--fach) 30%, #c8d0de)` mit Deckkraft .72 (`--foil-op`) und endet an der Bandkante. `theme-color` in `index.html`: #ffffff hell, #131b2c dunkel.

### Named Rules
**Die Fachfolien-Regel.** Die Fachfarbe kommt nur über `data-fach` und die drei Variablen `--fach`, `--fach-t` und `--fach-text` in einen Baustein – nie als fest eingetragener Wert. Fest eingetragen sind die Fachfarben nur dort, wo alle drei Fächer nebeneinander stehen: Fach-Schild, Fachkachel und die drei Folien im Band ohne Fach. Ein Fach erscheint nie als Farbe allein, sondern immer mit Namen oder Kürzel.

**Die Markerfolien-Regel.** Volles Gelb (#ffd43b) ist die Markerfolie des Hauptwegs – „Stunde mit Claude planen“, „Einheit mit Claude planen“ – und sonst nichts. Für Aufgaben und Ziele gibt es nur die dünne Markerfolie `--gelb-t`.

**Die Signal-Regel.** Rot heißt Zwischenstopp, Live oder Fehler – und als Fläche ein ausdrücklich gewünschter roter Hinweis (Notfall-Feibeitsblätter, „Das ist nicht die aktuellste Sitzung“, Hinweis der Lehrkraft für Eltern); Grün heißt erledigt bzw. gespeichert – einzige Ausnahme auf Wunsch der Lehrkraft der Knopf „Unterricht starten“ (Nachtrag 61). Keine der beiden Farben schmückt. Eine Warnfarbe gibt es nicht: Ocker wurde bewusst entfernt, Warnungen stehen in Tinte mit Warnsymbol.

## Typography

**Display Font:** Atkinson Hyperlegible Next, eingebunden als „Atkinson Next“ (variabel, Gewicht 200–800; Rückfall system-ui, -apple-system, „Segoe UI“, Roboto, sans-serif) – für alle Überschriften; nur die größte Stufe, der Beamer-Code, steht in der Mono
**Body Font:** Atkinson Hyperlegible Next (dieselbe Familie, aufrecht und kursiv)
**Label/Mono Font:** Atkinson Hyperlegible Mono, eingebunden als „Atkinson Mono“ (Rückfall ui-monospace, „SF Mono“, Menlo, Consolas, monospace) – nur für Codes, IDs, Tastenkürzel und den Rohtext des Schulportal-Eintrags

**Gedrucktes Material (PDF):** Arbeitsblätter und weiteres Material gestaltet Claude als HTML-Seite; der Server druckt sie mit Chromium (`worker/render.js`). Dieselbe Schrift wie die Oberfläche – Unterricks reicht dem Drucker Atkinson Hyperlegible Next und Mono als eingebettete `@font-face` (Ausweichschrift DejaVu Sans für Griechisch, Hebräisch u. a.). Die Gestaltungsregeln für Claude (`MATERIAL_DESIGN_RULES` in `public/shared.js`): A4 mit 15–18 mm Rand, Kopf mit Name/Klasse/Datum, M1/M2 mit Quelle, Aufgaben mit fettem Operator und AFB, Schreiblinien 8–9 mm (Jg. 5/6: 10–11 mm), ab Jg. 7 11–12 pt (Jg. 5/6 ≥ 13 pt), in Schwarz-Weiß vollständig lesbar, Farbe nur als Akzent.

**Character:** Eine Schrift, die für Lesbarkeit gebaut ist: Ähnliche Zeichen wie 0 und O oder I und l bleiben unterscheidbar, am Beamer wie auf dem iPad, freundlich, ohne kindlich zu wirken. Die Mono-Schwester macht Codes zu Kennungen, die man aus der letzten Reihe abtippen kann.

### Hierarchy
- **Display** (800, min(11cqw, 24cqh) – relativ zur Folie, 1, Sperrung .1em, Mono): der Sitzungscode auf der Codefolie (`.codeslide .c`) – im Vollbild für den Beamer, im Präsentationsmodus und im Live-Fenster.
- **Sitzungscode** (800, clamp(2.2rem, 1.6rem + 2.2vw, 3.2rem), 1.1, Sperrung .08em, Mono, tabellarische Ziffern): `.code-big` im Codekasten der Seitenleiste.
- **Headline** (800, clamp(1.8rem, 1.25rem + 1.9vw, 2.6rem), 1.18, -.02em): `h1`, der Seitentitel im Kopfband, höchstens 34ch breit; auf schmalen Seiten ohne Fach 15ch neben den Folien.
- **Title** (800, 1.28rem, 1.18, -.01em): `h2`, Kartentitel; im Dialog 1.2rem.
- **Title small** (700, 1.08rem, 1.18): `h3`, Unterabschnitte; Klassengruppen in .98rem und `--muted`.
- **Body** (400, 1.0625rem, 1.55): Fließtext; die Hausaufgabe der Schüler:innen in 1.08rem. Unterzeilen im Band höchstens 70ch.
- **Label** (700, .95rem): Feldbeschriftungen, Brotkrumen, Kursmitglieder.
- **Knopf** (700, 1rem, 1.2): klein .92rem, groß 1.1rem; Navigation .98rem.
- **Chip** (700, .92rem, 1.2), **Abzeichen** (700, .82rem, 1.2), **Fach-Schild** (800, .78rem, 1.2).
- **Hinweis** (400, .9rem, `--muted`): Hilfetexte unter Feldern; Metadaten in Listen .88rem, Zustandszeile .86rem in 700.
- **Code-Eingabe** (400, 1.3rem, Sperrung .12em, Mono, Großbuchstaben): das Feld für den Sitzungscode; der Platzhalter steht in Atkinson Next.

### Named Rules
**Die Eine-Familie-Regel.** Eine Familie in drei Gewichten – 400 für Text, 700 für Bedienung und Beschriftung, 800 für Titel und Kennungen. Hierarchie entsteht über Größe und Gewicht, nie über eine zweite Schrift; weite Sperrung (ab .08em) und `text-transform: uppercase` sind Codes vorbehalten.

**Die Kennungs-Regel.** Codes stehen immer in Atkinson Mono und gesperrt (.08–.12em): im Codekasten und am Beamer in 800, in der Code-Eingabe in Großbuchstaben. In Abzeichen und IDs genügt die Mono ohne Sperrung. Zahlen und Zeiten im Text nutzen tabellarische Ziffern (`.num`, `time`).

**Die Letzte-Reihe-Regel.** Jedes Textpaar erreicht mindestens 4,5:1, hell wie dunkel; weiße Schrift im Kopfband liegt auch über der hellsten Folienstelle bei mindestens 6,1:1.

## Layout

**Rahmen.** `main` ist höchstens 1280px breit (`main.narrow` 780px: Schüler:innen-Seiten und Einstellungen), mit 1rem Seitenrand und 1.5rem bzw. 3.5rem Abstand oben und unten. Die Kopfleiste ist sticky, mindestens 62px hoch, ihr Inhalt ebenfalls höchstens 1280px breit. Das Kopfband läuft randlos über die ganze Breite, während sein Inhalt im Raster bleibt: `border-image: linear-gradient(var(--fach) 0 0) fill 0 / / 0 100vmax` malt die Bandfläche 100vmax über den Kasten hinaus, ohne waagerechten Bildlauf; mit `margin: -1.5rem 0 1.9rem` schließt es direkt an die Kopfleiste an.

**Sitzungsseite.** Zwei Spalten, `minmax(0, 1fr) 360px`, Abstand 1.25rem. Links in dieser Reihenfolge: Vertretung (Vorschlag bzw. aktiv), voriger Zwischenstopp (nur solange der Hinweis nicht erledigt ist – entschieden und danach geplant, dann fällt die Karte ganz weg und der Hauptweg rückt an ihre Stelle), Hauptweg, Unterrichtseinheit, Backup-Chat, Schulportal-Eintrag, Hausaufgabe, Fachbegriffe dieser Sitzung (nur Oberstufe, Nachtrag 44), Präsentation mit Claude, Material, Präsentation für den Unterricht, Feibeitsblatt. Rechts die Seitenleiste: Sitzungscode, Sitzungsdaten, „Mitbringen“, „Ohne Lehrkraft“ (Selbstlern-Phase). Sie klebt nicht mehr (früher sticky, `top: 78px`): zusammen sind die Karten fast immer höher als der Bildschirm (1366 × 900: ≈ 1970px), klebend blieben „Mitbringen“ und der Knopf zur Selbstlern-Phase bis zum Seitenende unsichtbar (`.side:has(> .bring) { position: static }`, Abschlussprüfung Nr. 27–30; wie schon auf der Klassenseite mit „Kurseinstellungen“). Unter 1000px wird die Seite einspaltig.

**Rhythmus.** Abstände in rem: Karten folgen mit 1.15rem Abstand (`.card + .card`, Seitenleiste), Stapel (`.stack`) mit .8rem, Felder mit .95rem, Zeilen (`.row`, umbrechend) mit .6rem, freistehende Listenzeilen mit .55rem, Chips mit .45rem. Karten haben innen 1.25rem/1.35rem.

**Auswahlraster.** Fachkacheln `repeat(auto-fill, minmax(230px, 1fr))` mit 1rem Abstand, die Kacheln der Klassen und Kurse `minmax(min(100%, 270px), 1fr)`; Klassenknöpfe `minmax(68px, 1fr)` mit .5rem, in der Qualifikationsphase `minmax(96px, 1fr)`.

**Zweispalter in Karten.** Schulportal-Eintrag (Text | Vorschau, `minmax(0, 1fr) minmax(0, 1fr)`, Abstand .9rem) und das Leupold-Schema (`minmax(140px, 1fr) minmax(0, 3fr) minmax(140px, 1fr)`) werden unter 800px einspaltig; die Upload-Zonen stehen nur nebeneinander, wenn jede mindestens 24rem breit sein kann (`repeat(auto-fit, minmax(min(100%, 24rem), 1fr))` – auf dem iPad hochkant untereinander); Sitzungsdaten (`minmax(0, 1fr)` × 2, .7rem) und Stundenfrage | Ablauf (`minmax(0, 1fr) minmax(0, 1.4fr)`) unter 560px.

**Nur senkrecht scrollen (Wunsch der Lehrkraft vom 10.11.2026).** Auf Handy und iPad ragt nichts über den Rand, und kein Bereich scrollt seitlich:
- Rasterspalten immer als `minmax(0, …)` (nie bloß `1fr` – das wächst mit dem breitesten Inhalt), auch implizite Raster (`.list`, `.side`, `.shownbox`, Dialoge) bekommen `grid-template-columns: minmax(0, 1fr)`.
- Auswahllisten sind höchstens so breit wie ihr Platz (`max-width: 100%; min-width: 0`) – ihre längste Option bestimmt sonst die Breite; lange Wörter brechen um (`overflow-wrap: break-word`, in Links, Code und Tabellenzellen `anywhere`, Überschriften mit Silbentrennung).
- Tabellen (Ablauf der Einheit, Planungsgrundlagen) werden bis 960px zu untereinander stehenden Karten: jede Zelle nennt ihre Spalte (`data-label`), `role="table"`/`row`/`cell` halten sie für Screenreader zusammen. Tabellen und Code im Chat brechen um, die Folien-Vorschau bricht in Zeilen um (höchstens 21rem hoch, dann senkrecht scrollbar).
- Bis 400px (iPhone SE) etwas kleinere Schrift: Grundschrift 1rem, `h1` 1.6rem, `h2` 1.16rem, Sitzungscode 2.1rem, Knöpfe mit weniger Innenabstand; der Code der Beamer-Folie mindestens 2.4rem.
- `html { overflow-x: clip }` ist nur das Sicherheitsnetz gegen seitliches Wackeln; der End-to-End-Test prüft je Seite auf iPhone SE, iPhone 13 und iPad, dass nichts übersteht (`test/e2e/mobile-audit.mjs`), und dass kein Textrest wie „null“ sichtbar ist.

**Breakpoints.** 1000px (Sitzungsseite einspaltig), 960px (Tabellen als Karten), 900px (schmale Seiten ohne Fach: Folien schmaler), 800px (Zweispalter in Karten), 560px (Handy), 400px (sehr schmale Handys: kleinere Schrift).

**Mobil (≤ 560px).** Seitenrand .75rem. Die Kopfleiste ist nicht mehr sticky, ihre Navigation bricht in eine eigene Zeile unter der Wortmarke um (`order: 3`, volle Breite, Links in .92rem). Im Band entfällt die letzte Brotkrume (die aktuelle Seite, `.cur`, wiederholt nur den Titel); Brotkrumen .84rem, Chips .86rem. Karten haben innen 1rem/.95rem (bis 400px .95rem/.85rem); Listenzeilen brechen um, ihre Aktionen bekommen eine eigene Zeile; die Nummer einer Stunde bleibt neben ihrem Titel, die Marken stehen darunter.

**Bedienung mit dem Finger.** Knöpfe und Felder sind mindestens 44px hoch, Klassenknöpfe 48px, große Knöpfe 54px; kleine Knöpfe (36px) nur für Nebenaktionen in dichten Zeilen.

### Named Rules
**Die Jetzt-zuerst-Regel.** Schüler:innen-Seiten sind einspaltig (`main.narrow`) und zeigen das Jetzt zuerst: die Vertretungsanleitung, wenn es eine gibt, dann Live-Fenster, Hausaufgabe und Material – ein nächster Schritt statt einer Fläche zum Suchen.

## Elevation & Depth

Flache Flächen mit Folien-Tiefe: Flächen sind flach und voll gefärbt; Tiefe entsteht, wenn Folien übereinanderliegen (multiply) und knapp über der Leuchtfläche schweben – mit weichen, nach unten versetzten Schatten mit negativer Ausbreitung. Es gibt zwei Stufen für Flächen (aufliegend, abgehoben) und drei besondere Schatten: Bandfolie, Abdeckblatt, Dialog. Harte Versatzschatten, Leuchten und Verläufe gibt es nicht.

### Shadow Vocabulary
- **Aufliegend** (`box-shadow: var(--shadow)` = `0 1px 2px rgba(0, 0, 0, .06), 0 8px 22px -12px rgba(0, 0, 0, .24)`; dunkel `0 1px 2px rgba(0, 0, 0, .35), 0 10px 24px -12px rgba(0, 0, 0, .65)`): Karten und Fachkacheln in Ruhe.
- **Abgehoben** (`box-shadow: var(--shadow-lift)` = `0 2px 4px rgba(0, 0, 0, .08), 0 18px 40px -18px rgba(0, 0, 0, .36)`; dunkel `0 2px 4px rgba(0, 0, 0, .4), 0 20px 44px -18px rgba(0, 0, 0, .75)`): Anmeldekarte, Kachel-Hover, laufendes Live-Fenster, Kontextmenü, Toasts.
- **Folienschatten** (`box-shadow: 0 12px 18px -14px rgba(19, 33, 59, .5)`): die Fachfolie im Kopfband; beim „Folie auflegen“ setzt er sich aus `0 30px 34px -16px rgba(19, 33, 59, .5)`.
- **Abdeckblatt** (`box-shadow: 0 -10px 18px -12px rgba(19, 33, 59, .42)`): nach oben geworfen, auf das, was schon aufgedeckt ist.
- **Dialog** (`box-shadow: 0 24px 64px -12px rgba(0, 0, 0, .45)`): über der Abdunklung `rgba(11, 17, 30, .55)`.
- **Auswahlring** (`box-shadow: 0 0 0 2px var(--tc), var(--shadow)`): gewählte Fachkachel. Felder im Fokus: `0 0 0 3px color-mix(in srgb, var(--fach-text) 28%, transparent)`.
- **Innere Haarlinie** (`box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--fach) 24%, transparent)`): Dateisymbol; beim Abzeichen „Hausaufgabe“ mit `--gelb-kante` zu 60 %.

### Folien und Mischung
- **Fachseiten:** eine Folie in `--foil` (Radius 20px, `rotate(-2deg)` um die Unterkante, `width: min(36%, 460px)`, `bottom: -14px`). Die ganze Ebene `.foils` mischt sich per `mix-blend-mode: multiply` mit dem Band und ist durch `clip-path: inset(0 -100vmax -26px)` eine eigene Gruppe: über dem Band dunkler, unter der Bandkante hell. Hell hängt sie etwa 14–22px über die Bandkante, dunkel endet sie an der Kante (`clip-path: inset(0 -100vmax)`).
- **Seiten ohne Fach:** drei Folien in `--blau`, `--violett` und `--kupfer` (Radius 18px; -7deg, 4deg, -3deg) mischen sich nur untereinander – die Gruppe liegt mit `mix-blend-mode: normal` und Deckkraft .88 im Band, die Folien darin per multiply; nur Blau und Violett überlappen, alles bleibt im Band. Auf schmalen Seiten (unter 900px) werden die Folien schmaler, Titel (15ch) und Unterzeile (36ch) bleiben links daneben.
- **Anmeldung:** drei hell getönte Folien (#c9d6f4, #ddd2f3, #f3d5c3; Radius 28px; -9deg, 4deg, 7deg) per multiply auf der Leuchtfläche; dunkel in den vollen Fachfarben per `screen` mit Deckkraft .42. Seit Nachtrag 40 eigene Elemente (`.lfoil-a/-b/-c`, `loginFoils()`), nicht mehr `::before`/`::after`: auf der Startseite der Schüler:innen liegen alle drei auf der Leuchtfläche (die violette 34vmax × 21vmax bei 34 % / 18 %), bei den Lehrkräften liegt die violette in `.login-pile` hinter der Karte (120 % × 70 %, wie bisher). So kann sich die Karte bewegen, ohne dass eine Folie in ihr liegt.
- **Beamer-Code:** eine große Folie in `--foil` (70vmax × 46vmax, Radius 48px, -8deg) per multiply auf der Bandfarbe.
- **Logo:** das Folien-U – zwei versetzte U-Striche in Blau und Gelb, Gelb per multiply darüber (`icon.svg`).

### Named Rules
**Die Schwebe-Regel.** Schatten sind weich, nach unten versetzt und mit negativer Ausbreitung – eine Folie schwebt knapp über der Leuchtfläche. Nur das Abdeckblatt wirft seinen Schatten nach oben.

**Die Multiply-Regel.** Farbfolien mischen sich durch Übereinanderlegen (`mix-blend-mode: multiply`), nie durch Verläufe. Im Dunkelmodus endet die Bandfolie an der Bandkante – ein heller Überstand läse sich als Lichtfleck.

## Bewegung

Bewegung erzählt, was mit Folien auf dem Overhead-Projektor passiert – sie zeigt einen Zustandswechsel und nie Schmuck um ihrer selbst willen. Nur `transform` und `opacity` (keine Verläufe, kein Weichzeichner, kein Video, nichts von außen), nie in Schleife (Ausnahme: der Drehkreis beim Warten), nie länger als etwa 1 s. Grundlage sind die Schul-iPads: das iPad 7 bleibt bei iPadOS 18 (Safari 18) – an das Scrollen gekoppelte Animationen gibt es dort nicht und werden nicht verwendet.

- **Kurven und Zeiten:** `--ease` (`cubic-bezier(.16, 1, .3, 1)`) für alles, was sich hinlegt; für den Folienstift `cubic-bezier(.22, .9, .36, 1)`. Tippen .12s, Zustandswechsel .18s, Karten .34s, Abdeckblatt .45–.55s, Folien .7–.75s.
- **„Folien auflegen“** (Anmeldeseiten, nur beim ersten Bild nach dem Laden – `firstLay()` setzt danach `data-laid`, auch das erste Kopfband nach der Anmeldung legt dann nichts mehr auf): die drei Folien fliegen leicht versetzt (0 / 90 / 180 ms) mit Drehung ein und legen sich hin (.7s); der Folienstift schreibt das U-Logo (zwei Striche, .42s); auf der Startseite der Schüler:innen gibt ein Abdeckblatt (Papier mit roter Oberkante) den Schriftzug frei (.55s), ein gelber Markerstrich unterstreicht „an einem Ort“, die drei Schritte rücken nach; zuletzt legt sich die Anmeldekarte hin (.75s). Gesamt rund 1,2 s; alle Inhalte sind von Anfang an lesbar (nur Lage und Drehung, keine Deckkraft), Eingaben müssen nie warten.
- **„Folie auflegen“** (Kopfband): wie bisher beim ersten Kopfband nach dem Laden.
- **„Folie wechseln“:** ändert sich danach das Fach gegenüber dem vorigen *gezeigten* Kopfband (eine schon verlassene Seite, die ihr Kopfband erst nach dem Verlassen fertig baut, zählt nicht), legen sich seine Folien neu auf (`.pagehead.relay`, .7s, versetzt); beim Neuzeichnen derselben Seite nicht, und nur auf den Übersichtsseiten (`main[data-settle] > .pagehead.relay`) – Sitzung, Sitzungsraum der Schüler:innen und Grundschul-Sitzung haben auch ein Kopfband mit Fach, bleiben aber ruhig. Geblätterte Wochen im Wochenkalender blenden kurz ein (.2s, nur Deckkraft, nie beim ersten Laden).
- **„Karten legen sich auf“:** einmal je Seitenaufbau rücken die ersten sechs Bereiche unter dem Kopfband 10px nach oben auf ihren Platz (.34s, 50 ms Versatz über `--sd` – eine eigene `animation-delay`-Regel würde von der Kurzform `animation` überschrieben) – nur auf Seiten, die es wünschen (`main[data-settle]`, `settleIn()`: Fächer, Klassen, Lerngruppe, Einheit, Planungsgrundlagen, Einstellungen, Grundschule, „Meine Sitzungen“ und Fach/Klasse der Schüler:innen). Neu gezeichnete Listen (nach dem Speichern, Druckaufträge, Material) bewegen sich nie, Entferntes verschwindet sofort.
- **„Aufdecken“:** das Abdeckblatt am Zwischenstopp (.45s) – unverändert.
- **„Karteikarte umdrehen“** (Nachtrag 44, Karteikarten „Fachbegriffe dieser Sitzung“ der Schüler:innen): nur auf Tippen, Klick, Enter oder Leertaste dreht sich die Karte um die Y-Achse (`rotateY(180deg)`, `perspective` 1000px, `backface-visibility: hidden`, .4s `var(--ease)`, nur `transform`) – eine Folie, die man umdreht; das Erscheinen des Bereichs 2 Minuten vor dem Ende bewegt sich nicht. Ohne Bewegung (auch „Bewegung reduzieren“) gibt es keine 3D-Transformation: die Seite wechselt sofort (`visibility`). Die Karte der Lehrkraft auf der Sitzungsseite dreht sich nie.
- **Rückmeldung:** Knöpfe geben beim Drücken 1px nach; Kacheln heben sich nur mit Maus (`@media (hover: hover) and (pointer: fine)` – auf dem iPad bliebe der Zustand nach dem Tippen stehen); Meldungen gleiten von unten herein (.22s, nicht im Präsentationsmodus); der Hintergrund eines Dialogs dunkelt kurz ab (.18s), der Dialog legt sich auf (.32s).
- **Nie in Bewegung:** Präsentationsmodus, Beamerfenster und Beamergerät, Codefolie, Live-Fenster der Schüler:innen, Timer, Folienfenster, „Ich bin jetzt im Unterricht“, Sitzungsseiten und Escape-Room – dort zählen Ruhe, gleichzeitige Folienwechsel und Lesbarkeit aus der letzten Reihe. **Bewusste Ausnahme** (Nachtrag 61, Entscheidung beim Umsetzen): die Ebene „Unterricht starten“ blendet beim Öffnen kurz ein (.16s `ease-out`, nur Deckkraft, nur bei `prefers-reduced-motion: no-preference`) – sie legt sich als Folie über die ganze Seite, und das kurze Einblenden zeigt diesen Wechsel; Schrittwechsel, Minimieren und Schließen bleiben ohne Bewegung.
- **Blinken:** höchstens dreimal (der LIVE-Punkt pulsiert dreimal, dann ruhig; der abgelaufene Timer ebenso) – WCAG 2.2.2.
- **Reduzierte Bewegung** (`prefers-reduced-motion: reduce`, am iPad „Bewegung reduzieren“): alles steht sofort an seinem Platz – auch Pseudo-Elemente (`*, *::before, *::after`).

## Shapes

Abgerundete Rechtecke aus einer Familie, leicht gedrehte Folien, Pillen für kurze Zustände und Haarlinien.

- **Ecken:** 16px (`--radius`) für Karten, Kacheln, Live-Fenster und Ablagezonen; 18px für Dialoge; 20px für die Bandfolie; 12px für freistehende Listenzeilen, Klassenknöpfe, Codekasten, große Knöpfe, Schulportal-Vorschau, Toasts, Tabellenrahmen und Kontextmenü; 10px (`--radius-s`) für Knöpfe, Felder, Hinweise, Navigationslinks und verschachtelte Karten; 8px für Fach-Schilder, Leupold-Zellen, Menüeinträge und den Zwischenstopp-Reiter (nur oben gerundet); 6px für den Fokusring und Tastenkürzel; 999px für Chips, Abzeichen und Zähler.
- **Folien:** abgerundete Rechtecke, leicht gedreht – Band -2deg, Band ohne Fach -7deg/4deg/-3deg, Kachelecke 14deg (Hover 6deg), Anmeldung -9deg/4deg/7deg, Beamer -8deg.
- **Linien:** Haarlinien 1px `--line` für Trennungen, Kartenränder und Tabellenzeilen; Bedienkanten 1px `--line-ui`. Gestrichelt nur, was noch offen ist: Ablagezonen (2px `--line-ui`) und ein Änderungsvorschlag der KI für die Einheit (1px `--fach-text`). Der Vertretungsvorschlag hat einen 2px-Rahmen in Tinte.
- **Symbole:** eigene Strichzeichnungen aus `ICONS` in `ui.js` (trash, edit, x, expand, play, pause, check, left, right, up, down, alert): 24er-Raster, Strich 2, runde Enden und Ecken, ohne Füllung (nur play gefüllt), 1.15em groß in `currentColor`. Das Warnsymbol gibt es zusätzlich als CSS-Maske `--ico-alert`; der Winkel von Aufklappern ist eine gedrehte 2px-Ecke.

### Named Rules
**Die Eine-Kante-Regel.** Die einzige farbige Kante im System ist die 3px rote Oberkante des Abdeckblatts (`border-top: 3px solid var(--rot)`). Karten bekommen keine farbigen Seitenbalken.

## Components

### Buttons
Tastbar und ruhig: eine flache Folie mit Bedienkante, die beim Drücken 1px nachgibt.
- **Form:** sanft gerundet (`--radius-s`, 10px), mindestens 44px hoch, Innenabstand .6rem 1.05rem, 700 in 1rem; Symbol und Text mit .5rem Abstand.
- **Standard:** `--surface` mit 1px `--line-ui`, Schrift `--text`; Hover `--surface-2`; `:active` mit `translateY(1px)`. Übergänge .18s, das Nachgeben .12s, beide mit `--ease`.
- **Primär (`.primary`):** Tinte (`--ink`) mit weißer Schrift, eine Hauptaktion je Bereich; Hover `color-mix(in srgb, var(--ink) 82%, var(--fach))` – die Tinte nimmt einen Hauch Fachfarbe an. Dunkel umgekehrt (`text-dark` mit #13213b, Hover #fff).
- **Ghost (`.ghost`):** ohne Fläche und Kante für Nebenaktionen („Ausblenden“, „Klassen ändern“, Pfeile); Hover `--surface-2`.
- **Gefahr (`.danger`):** Schrift `--err`, Hover `--rot-t` mit Kante `color-mix(in srgb, var(--rot) 55%, var(--line-ui))` – für endgültige Aktionen (Löschen, Widerrufen), meist hinter einem Bestätigungsdialog.
- **Live (`.onair`):** `--rot` mit weißer Schrift, Hover `rot-tief` – nur „Präsentation für alle beenden“.
- **Start (`.go`, Nachtrag 61):** `--start` mit `--start-ink` (hell weiß, dunkel #0b111e), Hover `color-mix(in srgb, var(--start) 86%, #000)`, in erzwungenen Farben 2px-Rand – nur „Unterricht starten“ (Ausnahme von der Signal-Regel auf Wunsch der Lehrkraft).
- **Größen:** `.small` 36px, .35rem .7rem, .92rem; `.big` 54px, .85rem 1.4rem, 1.1rem, Radius 12px; `.iconbtn` mindestens 36px breit, nur Symbol mit `aria-label`.
- **Zustände:** gesperrt mit Deckkraft .5 und `cursor: not-allowed`; beschäftigt (`busy()`) mit Drehkreis `.spin` (1em, 2px-Ring, .8s linear) und kurzem Text wie „Prüfe …“.
- **Fokus:** `outline: 3px solid var(--ring, var(--fach-text))`, Abstand 2px, Radius 6px; im Band und am Beamer ist `--ring` weiß, auf der Markerfolie #13213b.
- **Im Kopfband:** `rgba(10, 16, 30, .22)` mit Kante `rgba(255, 255, 255, .55)` und weißer Schrift, Hover `rgba(10, 16, 30, .34)`.
- **Auf der Markerfolie:** Primär in #13213b (Hover #24375c), andere Knöpfe `rgba(255, 255, 255, .55)` mit Kante `rgba(19, 33, 59, .45)`.

### Chips
Kennungen im Kopfband – Fach, Kurs, Datum, Dauer.
- **Stil:** Pille (999px) in `rgba(10, 16, 30, .2)` mit weißer Schrift, 700 in .92rem, Innenabstand .32rem .8rem, Abstand .45rem; mobil .86rem und .28rem .65rem.
- **Hervorgehoben (`.chip.strong`):** weiß mit Schrift in der Fachfarbe (`--fach`), immer vorn – „Stunde n von m“ in der Sitzung, der Fachname bei den Schüler:innen.
- Chips stehen nur im Kopfband und entstehen über `pageHead({ chips })`.

### Abzeichen
Zustände kurz und flach.
- **Form:** Pille, 700 in .82rem, Innenabstand .22rem .62rem, ohne Umbruch; ein Symbol davor mit .3rem Abstand.
- **Varianten:** neutral `--surface-2` mit `--muted` (Zähler, „kein Schlüssel“); erledigt `.ok` (`--gruen-t`, `--ok`, bei Bedarf mit Häkchen); Zwischenstopp `.stop` (`--rot-t`, `--err`, mit Pause-Symbol); Live `.onair` (`--rot`, weiß, mit pulsierendem Punkt `.dot`, 1.4s) – „LIVE“; Tinte `.ink` (`--ink`, weiß) für „Vertretung aktiv“; Hausaufgabe `.hw` (`--gelb-t` mit innerer Haarlinie in `--gelb-kante`) in der Sitzungsliste der Schüler:innen; `.mono` für Codes.
- **Im Kopfband:** `rgba(255, 255, 255, .94)` mit Schrift in der Fachfarbe, erledigt in `gruen-tief`. **Auf der Markerfolie:** #13213b mit gelber Schrift („Hauptweg“).

### Fach-Schild (`.ftag`)
- **Stil:** flach, Radius 8px, weiß in 800/.78rem, Innenabstand .34rem .5rem, mindestens 4.6rem breit, zentriert; Fläche nach `data-fach` (`--blau`, `--violett`, `--kupfer`, sonst `--marke`).
- **Einsatz:** immer mit Text (Kurzname: „PoWi“, „Ev. Religion“, „Ethik“) und nur am Zeilenanfang gemischter Listen wie „Zuletzt bearbeitet“; in Listen eines Fachs entfällt es.

### Cards / Containers
- **Ecken:** 16px (`--radius`); Dialoge 18px.
- **Fläche:** `--surface` auf `--ground`. Varianten: Hauptweg (Markergelb, siehe unten); Hausaufgabe der Schüler:innen und Vertretungsanleitung für Schüler:innen (`--gelb-t`); voriger Zwischenstopp (Kante `color-mix(in srgb, var(--rot) 35%, var(--line))`, Titel in `--err`); Vertretungsvorschlag (2px Tinte, dunkel `--line-ui`).
- **Schatten:** `--shadow`; die Anmeldekarte `--shadow-lift` (siehe Elevation & Depth).
- **Rand:** 1px `--line`.
- **Innenabstand:** 1.25rem 1.35rem (mobil 1rem .95rem); die Kopfzeile `.section-title` trägt links den Titel, rechts eine Aktion oder den Zustand, darunter .75rem.
- **Listen in Karten:** Haarlinien-Zeilen statt Kästen in Kästen – `.card .item` ohne Rand, Radius und Fläche, Innenabstand .75rem .4rem, dazwischen 1px `--line`; Link-Zeilen im Hover `--fach-t`. Eine Zeile: optional Fach-Schild oder Dateisymbol (`.ficon`, 42px, Radius 11px, `--fach-t` mit `--fach-text`), Name (700), Metazeile (.88rem, `--muted`), rechts Abzeichen und Aktionen. Außerhalb von Karten ist jede Zeile eine eigene Folie (`--surface`, 1px `--line`, Radius 12px, .75rem .9rem, Abstand .55rem).

### Inputs / Fields
- **Stil:** 1px `--line-ui`, Radius 10px, Fläche `--surface`, Innenabstand .6rem .75rem, mindestens 44px hoch; Textfelder ab 5rem, nur senkrecht vergrößerbar. Beschriftung darüber (700, .95rem), Hinweis darunter (.9rem, `--muted`), .95rem bis zum nächsten Feld.
- **Fokus:** Kante `--fach-text` und `0 0 0 3px color-mix(in srgb, var(--fach-text) 28%, transparent)`, Übergang .15s; Häkchen und Auswahl nehmen `accent-color: var(--fach-text)`.
- **Fehler:** `p.err` mit `role="alert"` direkt darunter, 700 in `--err`.
- **Code-Eingabe (`.codein`):** Mono 1.3rem, Sperrung .12em, Großbuchstaben; der Platzhalter („z. B. K7Q-M4X“) in Atkinson Next.
- **Zustandszeile (`stateLine()`, `.save-state`):** .86rem in 700 und `--muted`; „Gespeichert …“ grün mit Häkchen, ein Fehler rot mit Warnsymbol, „…“ beim Tippen ohne Symbol.

### Navigation
- **Kopfleiste (`topbar()`):** weiß (`--surface`), Haarlinie unten, sticky, mindestens 62px hoch. Links die Wortmarke (Folien-U in 34px und „Unterricks“ in 800/1.2rem), rechts die Navigation: Links in 700/.98rem, Innenabstand .5rem .8rem, Radius 10px; Hover `--surface-2`; die aktuelle Seite (`aria-current="page"`) in `--fach-t` mit `--fach-text`. Lehrkraft: „Startseite“, „Klassen & Unterrichtseinheiten“, „Planungsgrundlagen“, „Einstellungen“, „Abmelden“ – die Schulen sind keine eigenen Punkte; auf dem iPad hochkant zwei Zeilen.
- **Brotkrumen:** nur über `pageHead()`; im Band weiß in 700/.95rem, Trennzeichen mit Deckkraft .65 und `aria-hidden`; die letzte Krume ist die aktuelle Seite (`aria-current="page"`).
- **Mobil (≤ 560px):** Kopfleiste nicht sticky, die Navigation bricht in eine eigene volle Zeile um, die aktuelle Brotkrume entfällt.
- **Fußzeile:** zentriert, .88rem, `--muted`, Link in 700.

### Startseite und Anmeldung (`.login-wrap`, `.start-hero`, Nachtrag 40)
- **Startseite der Schüler:innen** (`#/`): links der Schriftzug `h1.wordmark` (das Folien-U als Inline-SVG `logoMark()` und „Unterricks“ in 800, Sperrung -.035em), darunter in 700 der Satz „Präsentation, Material und Hausaufgabe deiner Stunde – an einem Ort.“ mit gelbem Markerstrich unter „an einem Ort“ (dunkel #6b5a12 deckend – per `screen` über den Folien wurde er auf schmalen Bildschirmen zu hell, 3,2:1) und die drei Schritte als Pillen (`ol.start-steps`: „1 Passwort“, „2 Fach und Klasse“, „3 Sitzungscode“; Ziffer in Mono, `aria-hidden`); rechts die Anmeldekarte mit h2 „Anmelden“, Feld „Passwort“, Hinweis „Das Passwort bekommst du von deiner Lehrkraft.“ und „Weiter“ mit Pfeil (`icon("arrow")`, rückt mit Maus bzw. Tastaturfokus 4px nach rechts). Raster `minmax(0, 1.15fr) minmax(0, 440px)`, unter 900px untereinander und zentriert.
- **Größe des Schriftzugs:** nach der Breite seiner Spalte (`container-type: inline-size`, `min(16cqi, 6.6rem)`, Rückfall 3rem) – Logo und Wort brauchen rund 5,9 em; so ragt er bei keiner Breite in die Karte und wird nie abgeschnitten (geprüft von 320 bis 2000px, E2E). Bewusst ohne Mindestgröße in rem: bei 200 % Textgröße wäre sie breiter als eine schmale Spalte.
- **Anmeldung der Lehrkräfte** (`#/lehrkraft`): Aufbau wie bisher (Karte mit Folien-U und „Lehrkräfte“), dieselbe Folge „Folien auflegen“ ohne Schriftzug und Satz.

### Kopfband mit Fachfolie (`pageHead()`)
Der Kopf jeder Seite: Fach, Kurs und Stand auf einen Blick.
- **Aufbau:** `header.pagehead` mit `.foils` (drei leere `i`, `aria-hidden`), Brotkrumen, `h1` (oder eine Zeile mit Aktion rechts), Unterzeile `.pagesub` (700, weiß, höchstens 70ch) und Chips.
- **Farbe:** Fläche `--fach`, Schrift immer weiß, Fokusring weiß; ohne Fach `--marke`.
- **Folien:** auf Fachseiten eine Fachfolie, ohne Fach die drei Fachfolien (siehe Elevation & Depth).
- **„Folie auflegen“:** `auflegen`, .75s mit `--ease` – die Folie ist von Anfang an sichtbar und senkt sich aus `translate(6px, -14px) rotate(-4deg) scale(1.025)` mit tieferem Schatten auf ihren Platz. Das geschieht nur beim ersten Kopfband nach dem Laden (`:root:not([data-laid])`; danach setzt `pageHead()` `data-laid` an `<html>`) und nie bei reduzierter Bewegung.

### Hauptweg-Markerfolie (`.claudeplan`)
- **Stil:** Karte in `--gelb` mit Kante `--gelb-kante`; alle Schrift #13213b, Hinweise mit Deckkraft .85; Abzeichen „Hauptweg“ in #13213b mit gelber Schrift; ein großer Primärknopf in #13213b (54px) – „Stunde mit Claude planen“ bzw. „Einheit mit Claude planen“; darunter der Verweis auf das Backup; Aufklapper mit Haarlinie `rgba(19, 33, 59, .22)`.
- **Platz:** vorn in der Hauptspalte (davor stehen nur Vertretung und voriger Zwischenstopp; über beiden Spalten nur die Zusammenfassung für die Lehrkraft). Das Backup bleibt erreichbar, drängt sich aber nicht vor – es ist eine normale Karte weiter unten.

### Zusammenfassung der Sitzung für die Lehrkraft (`.tsum`, `public/tsummary.js`, Nachtrag 21)
- **Platz:** die erste Karte der Sitzung, direkt unter dem Kopfband über die volle Breite (vor Hauptspalte und Seitenleiste; darüber steht nur der Knopf „Ich bin jetzt im Unterricht“, Nachtrag 35) – in beiden Schulformen.
- **Stil:** normale Karte (`--surface`, kein Gelb – der Hauptweg bleibt die Markerfolie darunter). Kopfzeile `.tsum-head` (Fach · Jahrgang · Wochentag, Datum, Beginn) als Fläche in `--fach-t` mit Schrift `--text` in 700/.98rem, Radius 10px; darunter der Text `.tsum-text` gut lesbar in 1.04rem/1.62, höchstens 75ch breit, Absätze mit .65em Abstand (Zeilenumbrüche bleiben); „Stand: …“ in .86rem `--muted`.
- **Hinweis:** „Die Planung wurde danach geändert …“ bzw. der Satz zur Vertretung als `.notice.warn` (Tinte mit Warnsymbol, keine Signalfarbe).
- **Bearbeiten:** Knopf „Bearbeiten“ mit Stift-Symbol rechts im Kartenkopf (Zustand `stateLine()` daneben); das Textfeld wächst mit dem Text (bis gut zwei Drittel der Fensterhöhe), darunter Hinweis und Zeichenzähler, dann „Speichern“ (primär) und „Abbrechen“.

### Fachwissen für die Lehrkraft (`.know`, `public/knowledgecard.js`; zugeklappt `.ic-know` in `public/inclass.js`; Nachtrag 68)
- **Platz:** Gymnasium (Jg. 5 bis Q4), Hauptspalte der Sitzungsseite direkt unter „Stunde mit Claude planen/ändern“, vor „Schulportal-Eintrag und Hausaufgabe“ – ein Aufklapper wie die übrigen (`details.card.fold`, `#knowfold`), beim Öffnen der Seite immer zugeklappt. Nicht direkt unter der Zusammenfassung: dort steht die Präsentation (Nachtrag 53).
- **Kopf:** h2 „Fachwissen für die Lehrkraft“, rechts `.know-badge` in `--muted` 600/klein („105 Wörter“, „noch leer“, mit „· Planung danach geändert“); die Zeile bricht am Handy um (`flex-wrap`), das Abzeichen rutscht dann unter die Überschrift.
- **Stil:** wie die Zusammenfassung, aber ohne Kopfzeilen-Fläche: ein Satz zum Zweck in `--muted`/klein (`.know-intro`), der Text `.know-text` in 1.02rem/1.62, höchstens 75ch, Absätze mit .65em Abstand (Zeilenumbrüche bleiben), „Stand: … · n Wörter“ in .86rem `--muted`; Hinweis „Der Schulportal-Eintrag wurde danach geändert …“ als `.notice.warn` (Tinte mit Warnsymbol). Leer: „Noch kein Fachwissen. …“ in `--muted`.
- **Bearbeiten:** „Bearbeiten“ mit Stift (≥ 44px) unter dem Text, Zustand daneben; Textfeld wächst mit, Hinweis und Zähler „1.234 von 3.000 Zeichen · 180 Wörter“, „Speichern“ (primär) und „Abbrechen“ – wie bei der Zusammenfassung.
- **„Ich bin jetzt im Unterricht“:** direkt unter dem Verlaufsplan ein zugeklappter Aufklapper `details.card.fold.ic-card.ic-know` mit demselben Kopf (h2 + Wortzahl) und dem Text – nur mit Text, nur zum Nachlesen, ohne Bearbeiten; unaufdringlich zwischen Verlaufsplan und Material.

### „Ich bin jetzt im Unterricht“ (`.inclass-bar`, `.inclass-view`, `public/inclassbar.js`, `public/inclass.js`, Nachtrag 35)
- **Knopf:** direkt unter dem Kopfband, vor der Zusammenfassung – `.btn.primary.big` (Tinte, 54px) „Ich bin jetzt im Unterricht“, allein in der Zeile, kein Symbol. In der kompakten Ansicht steht an derselben Stelle „Vollständige Ansicht“ (`.btn` mit Pfeil nach links) und daneben in `--muted`/.9rem „Kompakte Ansicht für den Unterricht – …“. Die vollständige Ansicht wird nur ausgeblendet (`.ic-hide`), nie neu aufgebaut.
- **Kompakt:** eine Spalte normaler Karten (Abstand 1.15rem), in dieser Reihenfolge: **Präsentation** (h2; Knopfzeile mit dem roten Live-Knopf `.btn.onair.big` und Play-Symbol „Präsentation live starten“, daneben `.btn` mit Download-Symbol „Präsentation als PDF-Datei herunterladen“ und gegebenenfalls „Präsentation mit Anmerkungen herunterladen“; darunter der Stand `.ic-live` mit dem Abzeichen „LIVE“ wie im Live-Fenster und „Folie 5 / 8 · 23 verbunden“ bzw. „Gerade nicht live.“ in `--muted`; dann ein Hinweis; ohne fertige Folienbilder statt Live-Knopf und Stand nur der Download und der Hinweis `.notice.warn` „… erneut hochladen …“, ohne den Satz zum Live-Start), **Verlaufsplan** (h2 mit „· Schulportal-Eintrag“ in .9rem/`--muted` am Gymnasium; rechts die gespiegelte Zustandszeile; darüber `.ic-arrowhint` in `--muted`, höchstens 75ch; die Vorschau wie `.portal-preview`, ohne Mindesthöhe; darunter „Zwischenstopp eintragen …“ mit Pause-Symbol und „Zwischenstopp entfernen“ als Geisterknopf, der Hinweis nach dem Setzen und die Bedienung als `.hint`), **Material**, **Hausaufgabe** (am Gymnasium die Karte der vollständigen Ansicht selbst).
- **Verlaufsplan kompakt – Kurzplan für die Lehrkraft** (Nachtrag 42, `.ic-plan.ic-compact`): über der Vorschau ein Satz `.ic-plansrc` in .9rem – „Kurzplan von Claude“ in 700 und `--text` (`.ic-fromclaude`), „Automatisch gekürzt – …“ in `--muted` (höchstens 75ch). In der Vorschau je Phase ein Block `.icp-phase` (Haarlinie `--line` zwischen den Blöcken, Innenabstand .45rem oben/.5rem unten): die Überschrift `.icp-head` in 800 wie im Eintrag, darunter die Anweisungen als Liste `.icp-steps` in 1.12rem/1.5 (etwas größer als die Überschrift, gut aus einem Meter lesbar), Aufforderungen ohne Unterstreichung; ein gekürzter erster Stichpunkt (`.icp-gist`, ohne Aufforderung an die Lehrkraft) in 1rem und `--muted`. „--> Nächste Stunde“ (`.icp-next`) in 700, Zwischenstopp und Abdeckblatt wie in der Vorschau. Liegt der Zwischenstopp mitten in einer Phase, folgt ihr Rest unter dem Abdeckblatt als eigener Block `.icp-phase.icp-cont` mit derselben Überschrift und dem leiseren Zusatz `.icp-contmark` „(Fortsetzung)“ (600, `--muted`); ein Block mit Anweisungen von Claude trägt dann darunter den Hinweis `.icp-partial` (small, `--muted`, höchstens 75ch). Grundschule mit Kurzplan von Claude: unter den Anweisungen die Zeile `.icp-refs` (small, eingerückt wie die Liste) „Material: “ mit den gelben PDF-Verweisen der Aufforderungen an die Lehrkraft, getrennt mit „ · “. Name der Liste für Screenreader „Verlaufsplan kompakt (…)“, beschrieben vom Satz `.ic-plansrc` (`aria-describedby`). Darunter der Aufklapper `details.box.ic-planmore` „Vollständigen Verlaufsplan anzeigen“ (Zusammenfassung ≥ 44px) mit der vollständigen Vorschau ohne Mindesthöhe (`.ic-planfull`). Ohne nummerierte Phasen bleibt es bei der vollständigen Vorschau (ohne Satz und Aufklapper).
- **Grüner Pfeil** (`.phasearrow`, nur Gymnasium): eine Pfeilform nach links (`clip-path`, Spitze .85rem) in `--pfeil` (#14794a, dunkel #5fd39a) mit Pfeilsymbol und „jetzt“ in 800/.92rem in `--pfeil-ink` (weiß bzw. #0b111e – 5,4 : 1 bzw. > 10 : 1), 2rem hoch, rechts in der Vorschau (.45rem vom Rand) auf der Höhe der Überschrift der Phase; die Vorschau hält rechts 5.8rem frei (Handy 5.1rem), das Abdeckblatt reicht trotzdem bis zum Rand. Die Überschrift der Phase – in der kompakten Liste der ganze Block der Phase (Nachtrag 42) – bekommt eine zarte Fläche `--gruen-t` (Radius 6px, auch auf dem Abdeckblatt in `--text`). Er gleitet beim Wechsel .35s von rechts herein (nur ohne `prefers-reduced-motion`); in erzwungenen Farben `Highlight`. Nie nur Farbe: Form, „jetzt“ und der Name „Aktuelle Phase laut Live-Präsentation“.
- **Material:** zwei Spalten wie eine Tabelle in einem Rahmen (1px `--line`, Radius 12px): Kopf je Spalte als h3 auf `--surface-2` („Für Schüler:innen sichtbar“ bzw. „Für die Kinder sichtbar“ · „Nur für die Lehrkraft“), Trennlinie dazwischen; je Eintrag Dateisymbol (`.ficon`, „FB“ für Feibeitsblätter), Name in 700 (Druckdateien mit dem Namen der Druckliste), Markierungen als neutrale Abzeichen mit Kante `--line-ui` („zum Ausdrucken“ mit Drucker-Symbol, „Notfall-Feibeitsblatt“, „Bildkarten“; in der Grundschule zusätzlich „Eltern sehen sie“ wie im Materialkasten), Größe bzw. Stand in `--muted`, darunter die Knöpfe (alle ≥ 44px; Druckdateien wie in der Druckliste als Primärknopf). Unter 720px stehen die Spalten untereinander, die zweite mit einer 2px-Linie `--line-ui` und eigener Überschrift.

- **Sitzungspaket** (Nachtrag 42): in der Spalte „Nur für die Lehrkraft“ vor den übrigen Druckdateien ein Eintrag `li.ic-pack` wie die anderen (Dateisymbol, Paketname in 700, Abzeichen „zum Ausdrucken“ mit Drucker-Symbol und „Sitzungspaket“, „Sitzungspaket · n Materialien …“ in `--muted`, „Herunterladen“ als Primärknopf), darunter über die volle Breite des Eintrags seine Dateien (`ul.ic-members`, um 1.2rem eingerückt, 2px-Linie `--line-ui` links; `li.ic-member` mit enger Zeile .5rem, Name .92rem/600, Dateisymbol 32px und ihren gewohnten Knöpfen).

### „Unterricht starten“ – Schritt für Schritt (`.ic-go`, `.btn.go`, `.stepper`, `.st-*`, `public/inclass.js`, `public/stepper.js`, Nachtrag 61)
- **Knopf:** in „Ich bin jetzt im Unterricht“ der Grundschule über den Karten in `div.ic-go` (höchstens 720px breit): `.btn.go.big` über die volle Breite, 60px hoch, 800/1.22rem, Play-Symbol 1.2em, in Start-Grün (siehe Farben – **ausdrückliche Ausnahme von der Signal-Regel auf Wunsch der Lehrkraft**). Darunter `.ic-go-info` in `--muted` (höchstens 75ch: wie viele Schritte, woher, „Weiter bei Schritt …“) und, mit gemerkter Stelle, daneben „Von vorn beginnen“ als Geisterknopf.
- **Ebene** (`div.stepper`, Hochformat zuerst): fest über der ganzen Seite (z-index 70 – unter Dialogen und Meldungen), `100dvh` mit sicheren Rändern, auf `--ground` (dunkel die Projektorfläche #0b111e), Inhalt höchstens 760px breit und zentriert. **Oben** der Geisterknopf „Präsentation minimieren und an dieser Stelle später wieder aufrufen“ (ganze Zeile, Pfeil nach unten, 700/.95rem, bricht um), die Phase 800/1.08rem, „Schritt 7 von 23“ 700 in `--muted` mit Tabellenziffern, das Abzeichen „nach dem Zwischenstopp“ (`--rot-t` mit `--err` – Rot heißt Zwischenstopp) und ein Fortschrittsbalken (6px, `--fach-text` auf `--surface-2`, nur Zierde – `aria-hidden`), darunter eine Haarlinie. **Mitte** (rollt nur senkrecht) genau eine Sache: Stichpunkt `clamp(1.25rem, 1.05rem + 1.4vw, 1.6rem)`/700, höchstens 38ch; „Lehrkraft liest vor:“ bzw. „Austeilen:“ 800/1.12rem; der Vorlesetext `clamp(1.12rem, 1rem + .9vw, 1.35rem)`/1.6, höchstens 62ch, Absätze mit .85em Abstand; die Bildkarte als Miniatur (44 % breit, weiß hinterlegt, Rand `--line-ui`, Radius 10px, Schatten) mit „Bildkarte 3 von 8 jetzt hinlegen“ 800/1.12rem daneben; das Arbeitsblatt `min(62%, 260px)` im Format 210/297, darunter „„Name“ öffnen“ als Knopf; alle Karten eines Satzes als umbrechendes Raster `repeat(auto-fill, minmax(76px, 1fr))` mit Nummern-Pillen (Tinte mit weißer Schrift, dunkel #e8edf6 mit #13213b) – nie seitlich schieben. Platzhalter mit festem Seitenverhältnis („Vorschau wird geladen …“ in `--muted`). **Unten** „Unterricht hier beenden“ über die volle Breite (Schrift und Rand `--err`, Hover `--rot-t`, Pause-Symbol – eine endgültige Aktion mit Rückfrage), darunter „zurück“ (Standard, Pfeil links) und „weiter“ (primär, Pfeil rechts) je halb so breit, 56px, 1.15rem. An den Enden `aria-disabled` (blass, bleibt fokussierbar).
- **Querformat** (Handy quer, höchstens 520px hoch): Phase und Minimieren nebeneinander, die Mitte zweispaltig (Text | Bild, Karte höchstens 16rem, Blatt 9.5rem), unten alle drei Knöpfe in einer Zeile (1 : 2), 48px.
- **Bewegung:** nur das kurze Einblenden beim Öffnen (siehe „Bewegung“ – bewusste Ausnahme von „Nie in Bewegung“); in erzwungenen Farben Balken in `Highlight`, Nummern mit Rand.
- **„claude.ai öffnen“** (Sitzungsseite am Gymnasium, „Präsentation mit Claude erstellen“): klein (`.small`, 600) als Link rechts neben „Prompt für die Präsentation kopieren“ in derselben Zeile (`.row.prescopy`), als Ziel trotzdem 44px hoch; öffnet einen neuen Tab (sr-only „(öffnet in neuem Tab)“).

### Abdeckblatt am Zwischenstopp (`stopField()`, `.covered`)
- **Reiter (`.stopfield`):** `--rot`, weiß, 700 in .9rem, Innenabstand .32rem .75rem, nur oben gerundet (8px), Pause-Symbol und „**Zwischenstopp** – bis hierher geschafft, ab hier weiterarbeiten“; er sitzt auf der Kante des Blatts. Mit Vermerk der Stopp-Zeile (Nachtrag 61, „⏸ Zwischenstopp – weiter bei Bildkarte 4“ von „Unterricht starten“): „**Zwischenstopp** – bis hierher geschafft, weiter bei Bildkarte 4“ – der Vermerk (`span.stopnote`, gleiche Schrift) steht statt „ab hier weiterarbeiten“.
- **Blatt (`.covered`):** `--paper` mit Schrift `--muted`, Oberkante 3px `--rot`, Schatten nach oben, über die volle Breite der Vorschau (`margin: 0 -1rem -.85rem`). Der Inhalt bleibt lesbar, aber sichtbar gedimmt; `aria-label` „Noch nicht aufgedeckt (nach dem Zwischenstopp)“.
- **„Aufdecken“:** `aufdecken`, .45s mit `--ease` aus `translateY(-10px)` bei jedem Neuzeichnen – das Blatt gleitet, wenn der Zwischenstopp verschoben wird.
- **Einsatz:** überall, wo `paintPortalPreview()` einen Schulportal-Eintrag zeichnet – in der Vorschau der Sitzung und im Hinweis auf den vorigen Zwischenstopp.

### Sitzungscode
- **Codekasten (`.code-box`):** `--fach-t`, Radius 12px, zentriert, Innenabstand .9rem .6rem .8rem; der Code in `.code-big`, darunter die Zahl der freigeschalteten Geräte (klein, `--muted`). Erste Karte der Seitenleiste, mit „Kopieren“ und „Für den Beamer zeigen“.
- **Codefolie (`.codeslide`, `codeSlideDom()` in `public/codeslide.js`):** eine Folie für drei Orte – „Für den Beamer zeigen“ (`.codeshow`, Vollbild mit Knopf „Schließen“ unten rechts), Präsentationsmodus (vor Folie 1, an Unterricks-Codefolien der PDF, „Sitzungscode zeigen“) und das Live-Fenster der Schüler:innen. Fachfarbe mit großer Folie (`::after`), oben die Überschrift (Titel der Sitzung in 600 und Deckkraft .88; an Codefolien der PDF `.cs-task`: Aufforderung und Materialtitel in 800, je Zeile höchstens zwei Zeilen), darunter der Code in Mono 800 mit Sperrung .1em und rechts daneben der QR-Code zu unterricks.janrickmer.de auf einer weißen Karte (`.qrbox`, Radius bis 18px, Schatten `0 10px 30px rgba(10, 16, 30, .25)`, `image-rendering: pixelated`) mit der Adresse in 800, ganz unten die Anleitung. Alle Größen in Container-Einheiten (`container-type: size`, `cqw`/`cqh`): Die Folie füllt Vollbild wie 16:9-Kästchen gleich; unter 260px Höhe entfällt die Anleitung, hochkant steht der Code über dem QR-Code. Knopf in `.codeshow`: `rgba(10, 16, 30, .25)` mit Kante `rgba(255, 255, 255, .6)`.

### „Das ist nicht die aktuellste Sitzung“ (`.newer-slot`, `.newer-note`, `public/newernote.js`, Nachtrag 44 Teil 2)
- In der Sitzung der Schüler:innen **direkt unter dem Kopfband**, vor allem anderen (Vertretung, Live-Fenster, Erklärung der Selbstlern-Phase). Der Platz `div.newer-slot` ist immer da, aber leer und ohne Abstand, solange keine spätere Sitzung des Kurses begonnen hat; er ist eine Live-Region (`aria-live="polite"`), damit ein Hinweis, der erst beim Neuladen der Daten erscheint, angesagt wird – ohne Fokuswechsel. Verschwindet der Hinweis, während der Fokus darin steht (spätere Sitzung verschoben bzw. ihre Präsentation vor dem Beginn beendet), geht der Fokus auf die Überschrift der Sitzung im Kopfband (`h1`, `tabindex="-1"`, weißer Fokusring des Kopfbands) – nie auf den leeren Platz, wo man ihn nicht sähe.
- Der Hinweis selbst ist ein `.alarm` (siehe unten) als `section` mit `aria-labelledby`: Warnsymbol, h2 „Das ist nicht die aktuellste Sitzung“ (1.15rem/800, weiß), ein Satz (1rem/600, weiß), darunter der Knopf **„Aktuellste Sitzung laden“** (Wortlaut der Lehrkraft): ein Link im Knopf-Stil (`a.btn.newer-go`) auf weißer Fläche mit Tinte #13213b (16,9 : 1) in 800 und Pfeil, mindestens 44px, umbrechend; Hover `#fbe9e7`, Fokus weißer 3px-Ring mit 3px Abstand und Tinten-Rand (auf Rot 5,6 : 1). Abstand nach unten 1.15rem wie zwischen Karten, Innenabstand 1rem 1.15rem. Hell und dunkel gleich (die rote Fläche ändert sich im Dunkelmodus nicht). Keine Bewegung.
- Unter dem Feld für den Sitzungscode („Neue Sitzung freischalten“) steht immer ein `.hint` (`#code-h`, mit dem Feld über `aria-describedby` verbunden): „Den Sitzungscode hat deine Lehrkraft zu Beginn der Unterrichtsstunde gezeigt. Er steht auch im Schulportal im Feld „Hausaufgabe“.“ – kein neues Element. Nach „Aktuellste Sitzung laden“ steht der Fokus einmal im Feld (auch nach einem Neuladen der Seite dazwischen), sonst nur, wenn das Gerät noch keine Sitzung hat.

### Live-Fenster der Schüler:innen (`.live`)
- **Ruhend (`.live.idle`):** ein helles, kompaktes Feld in `--fach-t` mit Kante `color-mix(in srgb, var(--fach) 22%, transparent)`, Radius 16px, ohne Schatten; Titel „Noch keine Live-Präsentation“ in 800/1.08rem und `--fach-text`.
- **Live:** erst wenn eine Folie läuft, wird es zur Projektionsfläche – `stage`, 16:9, Radius 16px, `--shadow-lift`, das Bild mit `object-fit: contain` auf #000 (bzw. die Codefolie, die die Fläche ganz füllt). Oben links die Abzeichen „LIVE“ und „Folie n / m“ (auf der Codefolie vor Folie 1 und bei „Sitzungscode zeigen“: „Sitzungscode“), unten rechts „Groß“ mit Erweitern-Symbol in `rgba(255, 255, 255, .14)` (Kante `rgba(255, 255, 255, .35)`, Hover `rgba(255, 255, 255, .24)`); im Vollbild ohne Radius.

### Folienfenster nach der Sitzung (`.slideview`, `public/slideviewer.js`, Nachtrag 19)
- Erst nach der Freigabe (5 Minuten nach dem Ende der Sitzung) unter dem Live-Fenster, statt des früheren Knopfs „… selbst öffnen“: Karte mit h2 „Präsentation aus dem Unterricht“ und – nur wenn die Lehrkraft die letzte gezeigte Folie markiert hat – „So weit, wie ihr im Unterricht gekommen seid.“ in `--muted`/.9rem. Darunter das Fenster: Projektionsfläche (`stage`, #0b111e, in beiden Modi gleich) mit 1px `--line` und Radius 10px im Seitenverhältnis der Folien (`--sv-ar` aus den Maßen der ersten Folie, sonst 16:9), höchstens 78 % der Fensterhöhe (dann eingepasst); das Folienbild mit `object-fit: contain`. Nichts liegt über der Folie.
- Leiste darunter: „Vorherige Folie“ (Pfeil links) · Zähler „Folie 3 von 7“ (700, tabellarische Ziffern, mittig) · „Nächste Folie“ (Pfeil rechts); am Anfang bzw. Ende `aria-disabled` (Deckkraft .5, der Fokus bleibt). Bis 560px nur die Pfeile (52 × 48px, der Name bleibt für Screenreader). Darunter der Primärknopf „Diese Präsentation herunterladen“ (Download-Symbol) und „Vollbild“ (Erweitern-Symbol); Meldungen dazu klein darunter (`role="status"`, z. B. „wird gerade vorbereitet“ – ruhig, keine rote Meldung).
- Laden: nach 250 ms ohne Bild ein weißer Drehkreis (2,4rem) über der gedimmten vorigen Folie (Deckkraft .35). Fehler ruhig im Fenster: Satz in 700 (#e8edf6) und „Erneut versuchen“ in `rgba(10, 16, 30, .62)` mit Kante `rgba(255, 255, 255, .55)`.
- Vollbild (bzw. ohne Vollbild-Schnittstelle als Ebene über der Seite): Fenster samt Leiste auf `stage`, die Folie so groß wie möglich, Knöpfe hell auf dunkel (`rgba(255, 255, 255, .14)`, Kante .45) und zusätzlich „Vollbild beenden“ (Kreuz) am Ende der Leiste.
- Bedienung: Pfeiltasten (auch Bild auf/ab, Pos1/Ende), solange das Fenster oder ein Knopf darin den Fokus hat; Wischen nach links/rechts über die Folie (senkrecht scrollt die Seite, `touch-action: pan-y pinch-zoom`). Eine unsichtbare Live-Region sagt „Folie 3 von 7“ an. Ohne Folienbilder (ältere Präsentation) nur der Satz „Die Folien lassen sich hier nicht anzeigen …“ in `--muted` und der Download.
- **Videofolie** (Nachtrag 38): unter der Leiste (im Vollbild ebenso, hell auf dunkel) `p.sv-video` – rotes ▶, der Link „Video auf YouTube ansehen: „…“ (Ausschnitt 0:30–0:45)“ in 700 (neuer Tab, bricht um) und darunter eingerückt „Der Link öffnet YouTube (Google) in einem neuen Tab.“ (.9rem, `--muted`); nur auf Videofolien, sonst verborgen.

### Anonyme Umfrage (`.pollbox`, `.pollbars`, `.pollresbox`, `.pollpane`, `.bm-poll`, `.polleditbox`, Nachtrag 46)
- **Balken** (`.pollbars`): je Antwort der Text, darunter ein Balken (`.pb-track` .7rem, rund, `--surface-2`; Füllung in der Fachfarbe), rechts „Zahl · Prozent“
  in Tabellenziffern. Die Zahl steht immer als Text da – der Balken ist Zierde (`aria-hidden`); die meistgewählte Antwort ist zusätzlich fett (nie nur farbig).
  Die Füllung wächst in .35s, ohne Bewegung sofort.
- **Schüler:innen – abstimmen** (`.pollbox`, direkt unter dem Live-Fenster): Karte in `--fach-t` mit Kante in der Fachfarbe; „Umfrage“ (h2), die Frage groß
  und fett, die Antworten als Optionsfelder in eigenen Zeilen (weiß, 2px `--line-ui`, 12px rund, mindestens 48px hoch; gewählt: Kante in der Fachfarbe), der
  Hinweis zur Anonymität, „Abstimmen“ (Hauptknopf, 48px). Danach nur noch die Meldung („Danke – deine Stimme ist gezählt …“ bzw. „Die Abstimmung ist beendet
  …“, `role="status"`, bekommt den Fokus). Im Live-Fenster solange ein gelbes Abzeichen „Umfrage – stimme unter der Präsentation ab“ (bricht am Handy um).
  Zeigt die Lehrkraft das Ergebnis vorzeitig für alle (Nachtrag 68), steht unter Formular bzw. Meldung der Kasten „Zwischenstand“ (`.poll-live`: `--surface` mit
  Haarlinie `--line`, Radius 10px, Innenabstand .7rem/.85rem; h3 .98rem, ein Satz als `.hint`, die Balken, „n Antworten“ in `--muted`; nach dem Ende „Ergebnis“ ohne
  den Satz). Neue Zahlen tauschen nur diesen Kasten – Auswahl und Fokus im Formular bleiben; angesagt wird nur einmal, dass er erscheint.
- **Schüler:innen – „Abstimmungsergebnis“** (`.pollresbox`, ganz unten): Karte mit h2; je Umfrage ein `details` – die Frage als `summary` (fett, mindestens
  48px, Pfeil wie `details.box`) mit der Zahl der Antworten rechts, aufgeklappt die Balken. Zunächst zugeklappt; eine höfliche Live-Region sagt ein neues
  Ergebnis an.
- **Lehrkraft – Präsentationsansicht** (`.pollpane`, unter der aktuellen Folie wie das Feld der Videofolie, dunkel #141c2e): Balkensymbol in Gelb, „Umfrage“,
  Zahl der Antworten, rechts die Restzeit; die Frage; die Balken (Füllung gelb) nur bei getrennt laufendem Beamerbild oder gezeigtem Ergebnis; Knopf
  (`aria-pressed`) solange abgestimmt wird „Ergebnis schon jetzt für alle zeigen“ / „Ergebnis für alle verbergen“ (Nachtrag 68; früher blass und ohne Wirkung),
  nach dem Ende „Ergebnis am Beamer zeigen“ – derselbe Knopf, der Fokus bleibt –, und nach dem Ende „Ergebnis löschen und
  Umfrage neu öffnen“ (zweimal drücken, beim zweiten Mal mit roter Kante), Knöpfe 44px hoch; darunter eine Statuszeile.
- **Beamer** (`.bm-poll`): unten mittig eine Pille „Umfrage · 12 Antworten“ (#13213b, gelbe Kante, groß); nach dem Zeigen liegt über der abgedunkelten Folie
  eine Karte mit der Frage und den Balken (Schrift mit der Fensterbreite, Füllung gelb); darunter „12 Antworten · Abstimmung läuft“ (vorzeitig gezeigt) bzw.
  „· Abstimmung beendet“.
- **Lehrkraft – Sitzungsseite** (`.polleditbox` in der Präsentationskarte): wie „Videofolien“ – je Umfrage ein `fieldset` (Folie, Frage, Antworten als
  Textfeld mit einer Antwort je Zeile), darunter „Stand der Umfragen in dieser Sitzung“ mit Balken und „Ergebnis löschen und Umfrage neu öffnen“ (Rückfrage).
  Vorschaubilder tragen das Abzeichen „Umfrage“ (`.badge.poll`, `--gelb-t`).

### Material erscheint mit seiner Materialfolie (`.item.fresh`, `.badge.neu`, `.reveal-note`, Nachtrag 44)
- **Schüler:innen:** Neu freigegebenes Material steht ohne Neuladen in der Liste „Material“ an seinem Platz (Feibeitsblätter vor den Dateien) – die übrigen
  Zeilen bleiben stehen, der Fokus auch. Die neue Zeile trägt einen 4px-Streifen innen links in der Fachfarbe (`inset 4px 0 0 var(--fach)`, Kante Fach 55 % in
  `--line`) und unter dem Titel das Abzeichen „neu“ (`--fach-t`/`--fach-text` wie `.slv-typ`); mit Bewegung legt sie sich wie aufgedeckt hin (`aufdecken`,
  .45s), ohne Bewegung nur die Markierung. Eine unsichtbare, höfliche Live-Region (`#mat-live`) sagt „Neues Material: „…“.“ an. „neu“ trägt nur das zuletzt
  Erschienene – kommt wieder etwas dazu, verlieren die früheren Zeilen Streifen und Abzeichen. Kein Hinweis auf wartendes
  Material – ohne freigegebenes Material steht wie bisher „Deine Lehrkraft hat für diese Sitzung noch kein Material freigegeben.“
- **Lehrkraft** (Materialkasten, Feibeitsblätter der Sitzung, „Ich bin jetzt im Unterricht“): unter Material mit Materialfolie eine kleine Zeile `.reveal-note`
  (.85rem): wartend gelb hinterlegt (`--gelb-t` mit Kante wie `.badge.hw`) „Erscheint bei den Schüler:innen erst, wenn Folie 3 (Materialfolie) live gezeigt
  wird“ mit „Jetzt freigeben“ (`btn small`, hier ≥ 44px); freigegeben ruhig in `--muted` „Für Schüler:innen sichtbar seit 10:12 Uhr – Materialfolie live
  gezeigt“ (bzw. „– von Ihnen freigegeben“). Ohne Materialfolie keine Zeile. Nach „Jetzt freigeben“ liegt der Fokus auf der neuen Zeile (per Skript
  fokussierbar, nicht in der Tab-Reihenfolge; mit der Tastatur der übliche 3px-Fokusrahmen `:focus-visible`).

### Feibeitsblatt aus einer früheren Sitzung (`.item.fbagain`, `.fba-*`, `public/fbagain.js`, Nachtrag 45; zwei Wege seit Nachtrag 59)
- Eine Zeile der Liste „Material“ wie jedes Feibeitsblatt (FB-Symbol oben ausgerichtet). **Gemeinsamer Kopf:** Titel, das Abzeichen „Wieder gebraucht“
  (`--gelb-t` wie `.badge.hw`) und ein Satz, der beide Wege einleitet („Dieses Feibeitsblatt gab es schon in einer früheren Sitzung. Wähle einen der beiden
  Wege:“ – er behauptet nicht, dass jede:r das Blatt kennt). Erscheint das Blatt erst mit seiner Materialfolie, steht „neu“ (Nachtrag 44) wie bei jeder
  Zeile direkt unter der Meta-Zeile am Titel – nicht unter den Kästen (`.main` trägt nur Titel und Meta-Zeile, Satz und Kästen stehen in `.fba-body`).
- **Zwei gleichwertige Kästen** (`.fba-ways` > `.fba-way`): Fläche `--surface`, Haarlinie `--line`, Radius `--radius-s`, Innenabstand .85rem/.95rem, Abstand
  .75rem – ruhig wie die Zeilen ringsum, keine eigene Farbe, keiner hervorgehoben. Nebeneinander und gleich breit, sobald die Zeile selbst Platz hat
  (`repeat(auto-fit, minmax(min(100%, 16.5rem), 1fr))` – gemessen an der Breite der Zeile, nicht am Bildschirm; iPad hochkant und quer nebeneinander), sonst
  untereinander (Handy). Oben im Kasten sein Name in 800 (1rem, `--text`), darunter ein Satz in `--muted` (.92rem). Jeder Kasten ist eine Gruppe mit diesem
  Namen (`role="group"`, `aria-labelledby`) – bewusst ohne Überschrift, denn die Zeile steht unter h2 „Material“ und in einer Station (h3) der
  Selbstlern-Phase, und ihr Titel ist wie bei jeder Materialzeile keine Überschrift.
- **„Ich habe einen Zwischenstand“:** das **Feld für die Zwischenstand-PDF** (`label.fba-pick`): gestrichelte 2px-Kante `--line-ui`, Fläche `--surface-2`,
  Radius `--radius-s`, mindestens 54px hoch, Upload-Symbol und „Zwischenstand-PDF auswählen“ in 700; das Dateifeld liegt unsichtbar darüber (Tastatur: Tab,
  Enter bzw. Leertaste), Fokus als 3px-Rahmen `--focus` um das Feld, Ziehen und Ablegen färbt es in `--fach-t`. Mit gewählter Datei durchgezogene Kante,
  „Andere Datei wählen“ und darunter Haken (`--ok`), Dateiname und Größe; Fehler in `.err` (du-Form). Erst dann der Primärknopf „Im Feibeitsblatt
  weiterarbeiten“ (Pfeil, 44px, volle Breite des Kastens); darunter die Statuszeile (`role="status"`, 600; Erfolg in `--ok`). Verschwindet der Knopf mit dem
  Fokus darauf (übergeben), bekommt die Statuszeile den Fokus (Fokusrahmen wie überall).
- **„Ich habe noch keinen Zwischenstand“** (statt des früheren kleinen Knopfs „Von vorn beginnen“): der Satz nennt, wer diesen Weg nimmt („Zum Beispiel,
  weil du gefehlt hast – oder wenn du von vorn beginnen möchtest. Öffne das Feibeitsblatt mit diesem Code:“), darunter klein „Feibeitsblatt-Code“ (.85rem,
  700, `--muted`) und **groß der Code** in Mono 800 (1.65rem, Laufweite .08em, `--text` – wie die Code-Anzeige der normalen Feibeitsblatt-Zeile, nur groß), dann der Knopf
  „Code kopieren und Feibeitsblatt öffnen“ (Kopier-Symbol, `btn` ohne Füllung, 44px, volle Breite des Kastens – gleich gewichtet wie das Feld nebenan; lange
  Knopftexte brechen um). Der neue Tab geht direkt im Klick auf, danach die Meldung wie bei jedem Feibeitsblatt; der Fokus bleibt auf dem Knopf.
- **Lehrkraft:** in „Feibeitsblätter dieser Sitzung“ unter dem Code das Abzeichen „Wieder gebraucht“ mit dem Satz „auch mit einer früheren Sitzung dieses
  Kurses verknüpft – …“ in der Schrift der Zeile.

### Druckaufträge für den nächsten Arbeitstag (`.printnext`, `public/printnext.js`)
- Karte auf der Startseite unter dem Kalender und dem Kasten für Hinweise (Reihenfolge unten). Dasselbe Feld öffnet sich aus dem orangefarbenen Knopf eines Tages als Fenster (`.pn-win`: aufgeklappt, ohne Schild und Aufklappen, Titel des Tages in der Kopfzeile des Fensters). Fläche `--orange-t` mit 2px-Kante `--orange` (keine Seitenbalken); links das Drucker-Symbol (`icon("printer")`) weiß auf einem orangen Schild (48px, Radius 12px, `aria-hidden`), daneben h2 „Druckaufträge für den nächsten Arbeitstag“ und darunter in 700 der Tag („für morgen, Mittwoch, 19.11.2026“ bzw. der Satz zum übersprungenen Tag); rechts der Primärknopf „Alle Dateien herunterladen“ (auf dem Handy volle Breite), darunter die Statuszeile in 700.
- Je Sitzung eine Gruppe mit Haarlinie oben (`--orange` 30 % in `--line`): h3 als Link zur Sitzung (ganze Zeile, mindestens 44px) mit Beginn in `--muted`, Fach-Schild `.ftag` („Grundschule“ grün), Klasse bzw. Kurs und Titel; rechts „In der Sitzung bearbeiten“ (`btn ghost` mit Stift). Dateien wie in der Druckliste (`.item.printrow`: Dateisymbol, Druckname in 700, Größe bzw. Stand der Gestaltung in `--muted`), je Zeile „Herunterladen“ (`btn`, 44px). Darunter klein „Ohne Druckaufträge: …“ und der Hinweis zu „Alle Dateien herunterladen“ (seit Nachtrag 36 eine ZIP-Datei je Tag; wie man sie am iPad öffnet).
- **Heute und der nächste Arbeitstag** (Nachtrag 33): Hat eine heute noch laufende Sitzung Druckaufträge, heißt die h2 „Druckaufträge für heute und den nächsten Arbeitstag“, die Zeile darunter „Heute bis zum Ende der jeweiligen Sitzung, dazu für morgen, …“, und der Inhalt teilt sich in zwei Tagesabschnitte (`.pn-dayg`): oben eine kräftigere 2px-Linie in `--orange` (die Gruppen darin behalten ihre Haarlinie), Kopf `.pn-dhead` mit h3 „Heute, Montag, 16.11.2026“ bzw. „Morgen, Dienstag, 17.11.2026“ (1.14rem, 700) und rechts daneben der Primärknopf „Alle Dateien herunterladen“ dieses Tages (auf dem Handy darunter, volle Breite), darunter die Statuszeile des Tages; der Knopf im Kopf des Feldes entfällt dann. Die Sitzungen stehen eine Ebene tiefer (h4, gleiche Gestaltung), bei heute mit Ende („09:00–09:45“). Kein neues Farb- oder Formelement – nur Linie, Überschrift und vorhandene Knöpfe. Verschwindet eine Sitzung (ihr Ende ist erreicht), fällt ihre Gruppe ohne Animation weg; alles andere bleibt stehen, der Fokus auch. Lässt sich das Feld dabei nicht neu laden (z. B. ohne Netz direkt nach dem Aufwachen), bleibt der bisherige Stand stehen – keine Fehlermeldung an Stelle der Liste.
- **Sitzungspaket** (Nachtrag 42): je Sitzung oben die Gruppe `.pn-pack` – Paketzeile `.item.pn-packrow` wie eine Dateizeile (Name in 700, „Sitzungspaket · n Materialien …“ und die nummerierte Reihenfolge in `--muted`, Knopf `btn pn-packdl` „Herunterladen“, 44px; die Rückmeldung steht in der Statuszeile des Tages), darunter die Zeilen seiner Dateien eingerückt in `.pn-members` (2px-Linie links, Orange 45 % in `--line-ui` – innerhalb des orangen Feldes), Name .92rem/600, Dateisymbol 32px; dann die übrigen Zeilen. Keine neue Farbe außerhalb des Feldes.
- **„Alle Dateien herunterladen“ als ZIP-Datei** (Nachtrag 36): Knopf und Statuszeile unverändert gestaltet; während des Packens heißt der Knopf „Packe die Dateien …“ (Spinner, `aria-disabled`), die Statuszeile zählt „Packe 2 von 5: „…“ …“ und meldet am Ende „Fertig: Alle 5 Dateien sind als eine ZIP-Datei „Druckaufträge - Dienstag, 17.11.2026.zip“ heruntergeladen.“ Der Hinweis unter dem Feld sagt, wie man die ZIP-Datei am iPad öffnet (App „Dateien“, Antippen entpackt sie).

### Für den nächsten Arbeitstag einpacken (`.packnext`, `public/printnext.js`, Nachtrag 28)
- Karte **direkt unter** den Druckaufträgen auf der Startseite (dasselbe Feld liefert die Daten), nur wenn es Gegenstände gibt. Fläche `--rot-t` mit 2px-Kante `--err`; links das Taschen-Symbol (`icon("bag")`) auf einem roten Schild (48px, Radius 12px, `aria-hidden`; unter 560px 42px), daneben h2 „Für den nächsten Arbeitstag einpacken“ und in 700 der Tag („für morgen, Dienstag, 17.11.2026“).
- Stichpunktliste (`ul.pk-list`, Punkte in `--err`): je Gegenstand ein Knopf `.pk-item` (Text in 700/1.04rem, ≥ 44px, ohne Rahmen; Hover eine zarte Rot-Tönung; Fokusring 3px `--fach-text`) mit kleinem Pfeil (`icon("chev")`, dreht sich beim Aufklappen); derselbe Gegenstand mehrerer Stunden einmal, mit „· 2 Stunden“ in 600 und `--muted`. `aria-expanded`/`aria-controls`.
- Aufgeklappt darunter ein Textfeld `.pk-note` in **kleinerer Schrift** (.9rem, Zeilenhöhe 1.5) auf `--surface` mit 1px-Kante (Rot 40 % in `--line`), Radius 10px, höchstens 70 Zeichen breit: je Stunde ein Absatz „**PoWi 9D, 07:50 Uhr**: Hinweis“ – die Lerngruppe in 700 als Link zur Sitzung; mehrere Stunden durch eine Haarlinie getrennt.
- **Heute und der nächste Arbeitstag** (Nachtrag 33): Gegenstände der heute noch laufenden Sitzungen und des nächsten Arbeitstags, je Tag eine h3 (1.06rem, „Heute, Montag, 16.11.2026“ / „Morgen, Dienstag, 17.11.2026“) über seiner Stichpunktliste, die Tage durch eine Haarlinie (Rot 45 % in `--line`) getrennt; h2 „Für heute und den nächsten Arbeitstag einpacken“ (nur heute: „Für heute einpacken“), darunter „Heute bis zum Ende der jeweiligen Sitzung, dazu für morgen, …“.

### Speicher in der Fußzeile der Lehrkraft (`footer.tfoot`, `.sf`, `public/storagefoot.js`, Nachtrag 30)
- Ganz unten auf jeder Seite der Lehrkraft, mittig, in der Schrift der Fußzeile (.88rem): ein Knopf als Pille (Radius 999px, mindestens 44px hoch, 700) mit
  Symbol, „Speicher: 12 % belegt“, einem kleinen Balken (3.5rem × 6px, Spur `--line`, aria-hidden; am Handy ausgeblendet) und dem Winkel `chev`, der sich
  beim Aufklappen dreht. Darunter aufgeklappt eine kleine Karte (`.sf-more`: `--surface`, 1px `--line`, Radius 10px, höchstens 40rem, .92rem): die beiden
  Werte in 700 („Dateien: 1,1 von 9 GB · Datenbank: 40 von 500 MB“, am Handy untereinander ohne Punkt), ab 80 % ein Satz, was zu tun ist, und klein in
  `--muted`, was zu den Dateien und zur Datenbank zählt, samt „Stand: HH:MM Uhr“.
- Stufen über `data-level` und eigene Tokens (`--sf-ink`, `--sf-bg`, `--sf-line`, `--sf-fill`, abgeleitet aus den Systemfarben, dunkel automatisch mit):
  **ruhig** (unter 80 %) `--muted` ohne Fläche mit dem Datenbank-Symbol (`database`), 6,4 : 1 hell, 8,8 : 1 dunkel; **Hinweis** (ab 80 %) Tinte `--text`
  auf `--paper` mit Kante `--line-ui` und Warnsymbol, der Satz als `.warnc` – keine Warnfarbe (Signal-Regel), 14,3 : 1 bzw. 13,7 : 1; **fast voll** (ab
  95 %) `--err` auf `--rot-t` mit roter Kante, „– fast voll“ im Knopf, der Satz als `.err` (4,7 : 1 hell, 6,8 : 1 dunkel) – Rot als Fehlersignal: ab hier
  scheitert bald das Hochladen bzw. Speichern. Der Anteil steht immer als Text, die Farbe ist nur Hinweis. Hover nur mit Maus (`@media (hover: hover)`).
- Nie auf Seiten der Schüler:innen, der Eltern oder am Beamer.

### Fachbegriffe dieser Sitzung – Karteikarten (`.termsbox`, `.tcard`, `public/termcards.js`; Karte der Lehrkraft `.terms`, `public/termsedit.js`; Nachtrag 44)
Am ganzen Gymnasium ab Jahrgang 5 (seit Nachtrag 47; zuerst nur Oberstufe), nie in der Grundschule. **Schüler:innen** (ab 2 Minuten vor dem Ende, ganz unten; in der Selbstlern-Phase über der KI-Begriffshilfe): Karte `section.card.termsbox` mit `h2` „Fachbegriffe dieser Sitzung“ (1.1rem wie die KI-Begriffshilfe) und dem Hinweis „Tippe auf eine Karte – auf der Rückseite steht die Erklärung.“; darunter ein Raster `repeat(auto-fill, minmax(min(100%, 14rem), 1fr))` mit .8rem Abstand (am Handy eine Spalte). Jede Karteikarte ist mindestens 8,5rem hoch und so hoch wie ihre längere Seite (beide Seiten im selben Rasterfeld – nichts wird abgeschnitten), Radius 14px, Haarlinie `--line`, Schatten `--shadow`. **Vorderseite:** Fachtönung `--fach-t` mit dem Begriff in `--fach-text` (800, 1.18rem, mittig), darunter klein „Umdrehen“ in `--muted` (700, .86rem). **Rückseite:** `--surface` mit dem Begriff klein in `--fach-text` (800, .95rem) und der Definition in `--text` (1.45). Ein durchsichtiger Knopf liegt über der ganzen Karte (Name = Begriff, `aria-expanded`), der Fokusring (3px `--ring`/`--fach-text`, 3px Abstand) umfährt die Karte; erzwungene Farben: Kante `CanvasText`. Dunkelmodus über dieselben Tokens. Bewegung siehe „Karteikarte umdrehen“. **Lehrkraft** (Sitzungsseite, nach der Hausaufgabe): ruhige Karte wie „Mitbringen“ – Zeitzeile (bzw. `.warnc`, was fehlt), Liste `dl` mit Begriff fett und Definition darunter (.95rem), Haarlinien zwischen den Einträgen; „Bearbeiten“ öffnet je Begriff Begriff- und Definitionsfeld (mit Zähler) und einen Symbolknopf zum Entfernen (44px), „Begriff hinzufügen“ (bei 8 `aria-disabled`), Speichern/Abbrechen.

- **Stelle im Unterricht** (Nachtrag 65): In der Liste der Lehrkraft steht unter der Definition klein in `--muted` „Stelle: Phase 2 · Stichpunkt 1 – „…““ (`dd.terms-at`; nur bei Begriffen mit Stelle, sonst bleibt die Liste wie bisher); liegt die Stelle nach dem Zwischenstopp, dahinter das gelbe Abzeichen „nicht angezeigt (nach dem Zwischenstopp)“ (`.badge.terms-hidden-badge`, umbrechend), und unter der Liste ein gelbes Kästchen `.terms-hidden` (`--gelb-t`, Kante `--gelb-kante` zu 60 %, Radius 8px) mit dem Satz, welche Begriffe die Schüler:innen deshalb nicht sehen. Gibt es die Stelle im Eintrag nicht mehr: `.warnc` „… gibt es im Schulportal-Eintrag nicht mehr; der Begriff wird deshalb immer angezeigt.“ Beim Bearbeiten je Begriff ein drittes Feld „Stelle im Unterricht zu Begriff n“ – ein natives `select` (≥ 44px, volle Breite) mit „immer (ohne Stelle)“ und je Phase einer `optgroup` („3) Partnerarbeit“: „… – allgemein“, „Stichpunkt 1: …“); darüber einmal der Hinweis `#terms-a-h`. Die Schüler:innen sehen davon nichts – nur, welche Karteikarten erscheinen.

### „Inhalte dieser Sitzung“ (`.contentsbox`, `.contentsrow` in `public/app.js`; Karte der Lehrkraft `.contents`, `public/contentscard.js`; Nachtrag 65)
Gymnasium ab Jahrgang 5. **Schüler:innen:** direkt unter der Präsentation (`.presrow`) eine gewöhnliche Karte `section.card.contentsbox` – h2 „Inhalte dieser Sitzung“, `.hint` „Hier steht zusammengefasst, was du in dieser Sitzung an Fachwissen gelernt hast – zum Nachlesen und Wiederholen.“, darunter die PDF als Materialzeile mit „Herunterladen“ (hier ≥ 44px). Erst, wenn sie gedruckt ist; vorher fehlt die Karte ganz (`.contentsrow:empty`), sie bewegt sich beim Erscheinen nicht. Nie in der Liste „Material“. **Lehrkraft** (Sitzungsseite, zugeklappt unter „Fachbegriffe dieser Sitzung“, `#contentsfold`): ruhige Karte wie die Fachbegriffe – Hinweis in `--muted`, eine Zeile zu den Phasentexten (geändert: `.warnc`), eine Statuszeile zur PDF (`role="status"`), „„Inhalte dieser Sitzung.pdf“ herunterladen“ (`.btn.small`, ≥ 44px) und aufklappbar „Phasentexte lesen (n)“ (`details`, `summary` ≥ 44px) als `dl`: je Phase fett „Phase 2 – Überschrift“, offene Phasen mit dem gelben Abzeichen „noch offen“, darunter der Text in Absätzen (.95rem, 1.5). **PDF** (Server-Druck, A4 mit den Grundeinstellungen von `worker/render.js`): Titel 21pt, darunter fett die Stunde (13pt), eine graue Kopfzeile mit Fach · Lerngruppe · Termin (und Thema) über einer 1.2pt-Linie; je Phase eine Überschrift 13pt mit einem 2.5pt-Streifen in `#2557c7` links, danach Absätze 11.5pt; am Zwischenstopp zum Schluss kursiv grau „Die übrigen Inhalte dieser Stunde folgen in der nächsten Sitzung.“ Keine Farbe außer dem Streifen (gedruckt fast immer schwarz-weiß).

### Karte „Mitbringen“ auf der Sitzungsseite (`.bring`, `public/bringcard.js`, Nachtrag 28)
- Rechte Spalte unter „Sitzungsdaten“ (Gymnasium und Grundschule), ohne eigene Farbe. h2 mit Taschen-Symbol „Mitbringen“, rechts die Zustandszeile; ein Satz zum Zweck in `--muted`/klein. Je Gegenstand eine Zeile mit Haarlinien: Name in 700, darunter der Hinweis (.9rem; ohne Hinweis „Ohne Hinweis.“ in `--muted`); rechts Stift und Papierkorb als Ghost-Symbolknöpfe (44px, `aria-label` „„Bibel“ bearbeiten“ bzw. „… löschen“, Papierkorb in `--err`).
- Gilt für die Sitzung eine Selbstlern-Phase (oder noch eine ältere, aktive Vertretung), steht unter dem Satz zum Zweck ein Hinweis (`.hint#bring-absent`): Die Lehrkraft ist nicht da, deshalb stehen die Gegenstände nicht im roten Kasten der Startseite (nach „Wiederherstellen“ wieder). Die Liste bleibt bearbeitbar.
- „Gegenstand hinzufügen“ (Plus) öffnet darunter das Formular (h3, „Gegenstand“, „Wo und in welcher Lerngruppe? (höchstens zwei Sätze)“ mit Beispiel und Zähler „n von 200 Zeichen“, Fehler `.err` mit `role="alert"`, das betroffene Feld mit `aria-invalid` und roter Kante; „Speichern“ primär, „Abbrechen“). Ab 10 Gegenständen ist „Gegenstand hinzufügen“ `aria-disabled` (Deckkraft .5, bleibt fokussierbar) mit dem Hinweis „Höchstens 10 Gegenstände je Sitzung.“.

### Selbstlern-Phase auf der Sitzungsseite (`.substitute.selbstlern`, `.selfside`, `public/substitute.js`, Nachtrag 29)
- **Knopf** in der rechten Spalte, Karte „Ohne Lehrkraft“ (`.card.sick.selfside`, h2): darunter ggf. das Abzeichen „Selbstlern-Phase aktiv“ (`.ink`) mit „seit …“, der volle Knopf **„Präsenz der Lehrkraft nicht möglich – Unterricht in Selbstlern-Phase umbauen“** (`.btn.sickbtn`, ganze Breite, linksbündig, umbrechend, 800, ≥ 44px) und ein Satz in `--muted`. Ein Klick öffnet den bekannten Dialog „Mit Claude weiterarbeiten“ (Titel „Selbstlern-Phase mit Claude entwickeln“).
- **Karte „Selbstlern-Phase“** oben in der Hauptspalte (vor dem Zwischenstopp-Hinweis und „Stunde mit Claude planen“): Fläche `--surface`, 2px-Kante in der Fachfarbe (`--fach`; dunkel wie `.substitute` `--line-ui`), h2 mit „seit …“ (`.badge.ink`). Darunter in dieser Reihenfolge: ein Satz zur Lage; h3 „Das sehen die Schüler:innen ganz oben“ mit der festen Erklärung als `.notice` (Vorschau); h3 „Ablaufplan: n Stationen (ca. x Minuten)“ als nummerierte Liste (`ol.sub-steps.sl-stations`, Haarlinie zwischen den Stationen): Titel in 700, rechts die Methode als Abzeichen in der Fachtönung (`.badge.sl-typ`) und „ca. n min“, der Arbeitsauftrag (Markdown), darunter der Verweis nur für die Lehrkraft (`.sl-ref`, `--surface-2`, Radius wie Kästen, .92rem): Datei mit Zustand („– auf Ihrer Druckliste“, „– wird noch gedruckt“, fehlt/archiviert als `.warnc`), Feibeitsblatt mit Code bzw. ein gelber Kasten (`.sl-todo`, `--gelb-t` mit Kante wie `.badge.hw`) „… ist noch nicht angelegt“ mit „Feibeitsblatt prüfen und anlegen“, Link „auf YouTube ansehen“ (neuer Tab, sr-only „(öffnet in neuem Tab)“, nie eingebettet), was dem Chatbot erklärt wird und aufklappbar (`details.box`) „Woran der Chatbot eine gute Erklärung erkennt (nur für Sie)“, beim Escape-Room `.escbox` mit Lösungswort, „Escape-Room ansehen (Vorschau)“ und ggf. „Finale-Feibeitsblatt prüfen und anlegen“. Danach „Weiteres Material“, ein Satz „KI-Chatbots für die Schüler:innen: …“ (wann es Erklär-Chatbot und Begriffshilfe gibt; nicht in Jg. 5/6), Material ohne Station als `.warnc`, h3 „Hausaufgabe (für die Schüler:innen von Anfang an sichtbar)“ mit Fälligkeit in 700 und dem Text wie in der Hausaufgabe der Schüler:innen (`.hwtext`), „Hinweis für die Aufsicht“ aufklappbar, h3 „Ursprüngliche Planung (archiviert)“ wie bei der Vertretung und zuletzt zwei Knöpfe (≥ 44px, umbrechend): „Ursprüngliche Planung in eine andere Sitzung übernehmen“ und „Wiederherstellen – zurück zur normalen Sitzung“ (`.btn.danger`, Rückfrage „Zurück zur normalen Sitzung?“ nennt das Material, das gelöscht wird).
- Ältere Vertretungen: „Älterer Vertretungsvorschlag“ (nur lesen, „Vorschlag verwerfen“ als Ghost-Gefahr-Knopf) bzw. „Vertretung aktiv“ wie bisher (`.substitute`, Tintenkante).
- **Musterlösung** (Nachtrag 63, nur wenn es eine gibt; nach dem Material ohne Station, vor der Hausaufgabe): h3 „Musterlösung“ (`.sl-solution`, `role="group"`), ein Satz, dass die Schüler:innen sie erst ab dem Beginn der nächsten Sitzung sehen, dann je Datei eine Zeile `.sl-sol` (`--surface-2`, Radius wie `.sl-ref`, Flex mit Umbruch): Name fett, darunter der Zustand (`.sl-sol-state`; freigegeben in `--ok` 700), rechts bzw. darunter **„Jetzt freigeben“** (`.btn.small`, ≥ 44px; Rückfrage „Musterlösung jetzt freigeben?“). Nach der Freigabe verschwindet der Knopf, der Fokus geht auf den Zustand (`tabindex="-1"`, Fokusring 3px `--focus` nur bei `:focus-visible`). Jg. 5/6: darunter `.hint` zum Ausdrucken für die nächste Sitzung. In der Materialliste ersetzt das Abzeichen „Musterlösung – …“ (`.badge.sol-badge`, umbrechend; wartend `.warn` gelb, frei `.ok` grün) den Hinweis zur Materialfolie.
- Übrige Sitzungsseite in einer Selbstlern-Phase (Prüfbefund 16.11.2026): Die Karte „Hausaufgabe bis zur nächsten Sitzung mit Ihnen“ beschriftet das Feld mit „Hausaufgabe (Selbstlern-Phase: für Schüler:innen von Anfang an sichtbar)“ und nennt die Fälligkeit zur nächsten Sitzung mit der Lehrkraft; die Zeile unter Beginn und Dauer (`.timesline`) sagt, was für die Schüler:innen gilt (Stationen und Hausaufgabe von Anfang an, keine Präsentation dieser Sitzung); Schalter „KI-Begriffshilfe für Schüler:innen anbieten (Selbstlern-Phase)“ mit eigenem Hinweis. Dieselben Elemente und Stile wie bisher, nur andere Texte.
- Druckaufträge: neben der Sitzung ein gelbes Abzeichen „Selbstlern-Phase – Ausdrucke für die Aufsicht“ (`.badge.pn-sl`, wie `.badge.hw`, umbrechend). Podcast: „Selbstlern-Phase – nicht im Podcast“ (`.ink`). Liste der Sitzungen einer Klasse: Abzeichen „Selbstlern-Phase“ (`.ink`).
- **„Folien der Stationen“** (`details.phasebox#sl-folien` im Abschnitt „Leitpräsentation“, wie „Phasen der Folien“): je Station „beginnt bei“ mit Auswahl, zuletzt „Schluss“, darunter die Übersicht in Worten, „Zuordnung speichern“ und „Zuordnung entfernen“. Passt sie nach einer Überarbeitung nicht mehr, steht davor fett „Bitte die Folien der Stationen prüfen.“

### Selbstlern-Phase in der Schüleransicht (`main.slv-room`, `.slv-*`, `.yt-*`, `public/selbstlernview.js`, Nachtrag 29 Teil B)
- Nur ab Jahrgang 7 (Jg. 5/6 behält die bisherige Ansicht – Hinweis und Schritte in `.substitute.student`, orange wie `.slv-intro`, h2 „Am Dienstag, …, ohne deine Lehrkraft“, darunter in `--muted` „Den Laufzettel und die Arbeitsblätter der Stationen bekommst du ausgedruckt.“, dann die Hausaufgabe; dort ebenfalls ohne Live-Fenster und ohne leere Material-Karte). Kein Live-Fenster. Reihenfolge: Kopfband der Sitzung → **Kasten** `.card.slv-intro` (in jedem Fach orange: Fläche `--orange-t`, 2px-Kante `--orange`, Schrift `--text`; h2 „Selbstlern-Unterricht am Dienstag, 12.01.2027“, nie „heute“; nur der rote Hinweis auf eine neuere Sitzung steht darüber; die feste Erklärung `.slv-lead` 1.08rem/600, darunter der Satz von Claude) → nur ohne Zuordnung der Folien: die ganze Leitpräsentation `.card.slv-guide` → **Ablaufplan** `.card.slv-plan` (h2 mit Abzeichen „n Stationen · ca. x Minuten“ rechts, Hinweis zum Abhaken in `--muted`, Fortschritt `.slv-progress` 700 als Statusmeldung) → Hausaufgabe (gelb wie bisher, „Bis zur nächsten Stunde mit deiner Lehrkraft am …“) → „Weiteres Material“ (nur wenn es welches gibt) → **Musterlösung** (Nachtrag 63, nur wenn es eine gibt; auch in Jg. 5/6: gewöhnliche `.card.solution` mit h2 „Musterlösung“ – vorher nur der Satz „Die Musterlösung erscheint hier zu Beginn der nächsten Sitzung (…).“ in `--muted`, danach `.hint` „Vergleiche deine Ergebnisse …“ und die Datei als Materialzeile mit „Herunterladen“; neu Erschienenes wie beim Material mit „neu“ und Ansage) → Notfall-Kästchen → **ganz unten die KI-Begriffshilfe**.
- **Station** `li.slv-station`: eigene Fläche `--surface` mit Kante `--line-ui`, Radius 10px, Abstand .85rem (Raster). Kopf: runde Nummer `.slv-num` (2.3rem, `--fach`, Weiß 800; Handy 2rem; nur zur Ansicht, aria-hidden), daneben h3 (der Text „Station n:“ nur für Screenreader) und darunter Methode (`.badge.slv-typ` in der Fachtönung) und „ca. n Minuten“. Darunter der Arbeitsauftrag (Markdown) und das Element (`.slv-el`, .8rem Abstand), zuletzt **„Station n erledigt“** (`label.slv-done`: gestrichelte Kante, 44px, Kästchen 1.35rem). Erledigt: Fläche `--gruen-t` zu 55 %, Kante und Nummer grün, Kante des Felds durchgezogen.
- **Folien der Station** (`.slv-stslides`, Umbau 4.H5): über dem Arbeitsauftrag das Folienfenster nur mit den Folien dieser Station (h4 „Folien der Station „Titel““, „Folie 1 von 4“), darunter „Folien dieser Station herunterladen“ (`.btn.small` mit Pfeil) und „Vollbild“. Bis die Station in die Nähe kommt, hält `.wait` die Höhe frei.
- **Frage nach dem Fallbeispiel** (`.slv-ask`, 2px-Kante `--fach`): h3 mit der Frage, je Name ein Knopf (44px, die geltende Wahl mit `aria-pressed`), darunter „Wähle zuerst aus, dann geht es weiter.“; danach „Dein Fallbeispiel: … – ändern“. Ebenso zwischen den Schritten in Jg. 5/6.
- **Hinweise** in Stationen (`.slv-note`): `--surface-2`, .95rem – z. B. „Dieses Feibeitsblatt legt deine Lehrkraft noch an …“.
- **Präsentation**: das Folienfenster der Schüleransicht (`.slideview.slv-slides`, ohne eigene Karte), Titel = Dateiname als h4 (1rem), beim Laden eine Zeile mit kreisendem Ring (`.slv-loading`); „Präsentation herunterladen“ wie „Diese Präsentation herunterladen“.
- **Video**: Platzhalter `.yt-ph` (`--surface-2`, Kante `--line`, Radius 10px, höchstens 640px breit): Titel in 700 mit „▶“ in `--fach-text` (nur sichtbar), der Einwilligungstext (.92rem), Knopf „Video von YouTube laden“ (`.btn`, Symbol play) und daneben der Link „Video in neuem Tab öffnen ↗“ (44px hoch). Nach dem Klick 16:9-Fläche `.yt-frame` (schwarz, Radius 10px) mit dem Player, darunter Titel und Link (`.yt-after`). Kein Vorschaubild.
- **Erklär-Chatbot** `.slv-bot` (`--paper`, Kante `--line`, Radius 10px): „Das erklärst du dem Chatbot: …“ (fett eingeleitet); ohne Einwilligung ein Satz, wie der Chatbot arbeitet, der Knopf „Erklär-Chatbot nutzen“ (`.btn.primary`) und in `--muted` der Weg ohne KI (Heft). Mit Einwilligung: Verlauf wie die Begriffshilfe (`.kilog`, höchstens 22rem hoch, rollt) mit sichtbaren Kleinbeschriftungen „DU“ / „CHATBOT“ (`.who`, .78rem, Versalien, `--muted`), die Erklärung in 600, die Antworten als Blase auf `--surface`; Feld „Deine Erklärung“ (Textfeld, 5.5rem), Knöpfe „Senden“ (primär) und „Gespräch beenden und Rückmeldung bekommen“ (umbrechend, am Handy je eine volle Zeile); nach dem Ende ein fetter Satz und „Neues Gespräch beginnen“. Vorher/nachher (Zeitraum) nur ein Hinweis `.slv-note`.
- **Einwilligung**: derselbe Dialog wie bei der Begriffshilfe, Titel „KI-Chatbots nutzen?“, gilt für beide Chatbots.
- Alle kleinen Knöpfe der Ansicht (`.btn.small` in Material- und Feibeitsblatt-Zeilen) sind hier mindestens 44px hoch (`.slv-room .btn.small`). Dunkel: alles über die Tokens; die Nummer bleibt Weiß auf der Fachfarbe.

### Unterrichtsfreie Tage in den Einstellungen (`.freedays`, `public/freedays.js`, Nachtrag 24)
- Erste Karte der Einstellungen. h2 „Unterrichtsfreie Tage“, ein Satz zum Zweck, dann die Liste (`.list` mit Haarlinien): Bezeichnung in 700, darunter Zeitraum („Mo, 05.10.2026 – Fr, 16.10.2026“) und die Schule als Schild `.fd-scopetag` auf der Unterrichtsfrei-Schraffur; rechts „Bearbeiten“ und „Löschen“ (`btn small`, 44px, `aria-label` mit der Bezeichnung). Vergangene Einträge in `details.fd-past` „Vergangene anzeigen (n)“ (Zusammenfassung 44px).
- Formular unter einer Haarlinie: h3 „Unterrichtsfreien Tag eintragen“ (beim Bearbeiten „Eintrag bearbeiten: …“ mit „Abbrechen“), Bezeichnung, „Von“/„Bis“ nebeneinander (unter 560px untereinander), Fieldset „Betrifft“ mit drei Wahlflächen `.fd-radio` (44px, Kante `--line-ui`, gewählt Kante `--fach-text` auf `--fach-t`; unter 560px je eine Zeile) **ohne Vorauswahl**. Fehler: Feld bzw. Fieldset mit `aria-invalid` (Kante `--err`), Meldung `.err` unter den Feldern (`role="alert"`, `aria-describedby`), Fokus auf das Feld bzw. den ersten Radioknopf.
- Rückfrage „Sitzungen an unterrichtsfreien Tagen“ (breiter Dialog): Einleitungssatz, Tabelle Datum · Uhrzeit · Fach/Kurs (`.ftag`) · Klasse · Titel (unter 560px gestapelt mit Spaltennamen), Hinweise je Zeile („ohne Einheit – bitte selbst verschieben“ als `.warnc`, „wird nicht verschoben: …“ als `.err`), drei kurze Absätze zu den Antworten; Knöpfe „Abbrechen“, „Nur speichern – Sitzungen bleiben“, Primärknopf „Speichern und verschieben (empfohlen)“. Danach eine Statuszeile und `.notice.ok` mit den verschobenen Einheiten (Links), `.notice.err` für nicht verschobene, `.notice.warn` für Sitzungen ohne Einheit.
- Einheit: unter „Ferien und bekannte Ausfälle“ ein Kasten `.fd-unit` (Fläche `--frei-t`, 4px-Kante `--frei-k` links) mit den geltenden Tagen der Schule und dem Link „In den Einstellungen bearbeiten“ (44px); in der Tabelle unter dem Datum `.fd-row` „Liegt auf einem unterrichtsfreien Tag (…)“. Sitzung: im Kopfband ein Chip `.freechip` (gestrichelte weiße Kante, kaum Fläche). Nach dem Verschieben trägt die Einheit beider Schulformen den Kasten `.revisebox` („… wegen unterrichtsfreier Tage überarbeitet werden“), am Gymnasium dazu das Abzeichen „überarbeiten“ (`.badge.stop`) in der Liste der Klasse.

### Podcast entwickeln (`.podcast`, `public/podcast.js`, Nachtrag 22, Umbau 4.H6)
- Ganz unten im Startseiten-Kopf (morgens vor dem Unterricht mit fertigem Podcast zuerst unter den Hinweisen), ohne eigene Farbe. Ohne Podcast ein großer Standardknopf (`btn big`, 54px) mit Kopfhörer-Symbol (`icon("headphones")`) „Podcast entwickeln“, auf dem Handy über die volle Breite; darunter eine Statuszeile in 700.
- Wahl des Tages als Karte an derselben Stelle: „Vollständig geplant“ als Optionsfelder (`.pc-days`, `.pc-dayl`, ≥ 44px; der nächste vorgewählt) mit Primärknopf „Für diesen Tag entwickeln“, darunter „Noch nicht vollständig“ mit Links zu den fehlenden Stunden und „Trotzdem entwickeln“; Zusätze klein in `--muted` (`.pc-sn`).
- Karte (`.card.podcast`) an derselben Stelle: links das Kopfhörer-Schild (48px, Radius 12px, Tinte mit weißem Symbol, dunkel #e8edf6 mit Tinte, `aria-hidden`), h2 „Podcast für den Unterricht am …“, darunter in 600 und `--muted`, für welchen Tag. Sitzungsliste als nummerierte Liste: Kopfzeile wie in der Zusammenfassung als Link (700, ganze Zeile ≥ 44px), Abzeichen „Zusammenfassung“ (`.ok`) bzw. neutral „Ersatz aus der Planung“ / „noch nicht geplant“, „Vertretung – nicht im Podcast“ (`.ink`); darunter je Sitzung kleine Hinweise in `--muted` (`.pc-sn`: „frühere Planung“, offener Teil der vorigen Stunde nach einem Zwischenstopp, „gekürzt“). Primärknopf „Auftrag für Claude in Chrome kopieren“ (Symbol `copy`), drei Schritte mit Tasten als `kbd`, das Ablagefeld wie im Materialkasten (`.drop`, gestrichelt, Symbol `upload`, beim Ziehen `.over` in der Fachtönung; Fortschritt als `progress` in Tinte mit Prozent und MB in tabellarischen Ziffern), „Ohne Claude (z. B. am iPad)“ als aufklappbarer Abschnitt mit Haarlinie und Pfeil wie `details.box`, „Abbrechen“ als Ghost-Knopf.
- Player (`.pc-item`): Schild und h2 „Podcast zum Unterricht am …“, darunter „KI-erzeugt mit Gemini Notebook“ (700, `--muted`). Eine Zeile mit „Abspielen“ (Symbol `play`) und „Pause“ (Symbol `pause`) – der gerade mögliche ist primär, der andere gesperrt (`aria-disabled`, Deckkraft .5; lag der Fokus auf dem Knopf, der gerade gesperrt wird, wandert er zum anderen) –, rechts der Schieberegler (`accent-color` Tinte, 44px hoch) und die Zeit „4:12 / 13:05“ in 700 und tabellarischen Ziffern; auf dem Handy die beiden Knöpfe nebeneinander über die volle Breite und der Regler darunter. Darunter klein Größe und Zeitpunkt des Löschens, rechts „Podcast löschen“ (Ghost, `.danger`, mit Rückfrage), unter allen Playern „Podcast entwickeln“ (Ghost).

### Wochenkalender (`.weekcal`, `public/weekcal.js`, Umbau 3.H5)
- Karte **ganz oben** auf der Startseite der Lehrkraft, direkt unter dem Kopfband (darüber höchstens „Sie sind gerade im Unterricht“). Reihenfolge darunter: Kasten für Hinweise (`.hinweise`: Sicherung und Platte, „Einheit überarbeiten“), Druckaufträge, „Einpacken“, Podcast (morgens: Podcast mit fertiger Datei, Einpacken, Druckaufträge).
- Kopf: h2 „Ihre Woche“ (in der Liste „Ihre Sitzungen“), rechts im Kalender Pfeil-Knöpfe (`icon("left")`/`icon("right")`, 44px), der Zeitraum mit KW und, bei A-/B-Terminen, „A-Woche“/„B-Woche“ (je Schule, wenn verschieden; `aria-live`) und „Heute“; immer ein Umschaltknopf `.wk-mode` (`icon("list")` bzw. `icon("calendar")`, 44px, „Als Liste anzeigen“/„Als Wochenkalender anzeigen“; die Wahl merkt sich das Gerät).
- **Ab 1000px Zeitraster:** links die Zeitachse (volle Stunden, Haarlinien `--line`), fünf Tagesspalten `minmax(0, 1fr)`; Einträge absolut nach Uhrzeit (`--m`, `--dur`, 1,35px je Minute, mindestens 40 Minuten hoch), Überschneidungen in Spuren nebeneinander. Über dem Raster je Tag die Knöpfe (`.wk-knopf`, an allen Tagen gleich hoch: `--krows`, damit die Zeitachse passt) und die Zeile „ohne Uhrzeit“. Heute: das Datum als Tinte-Marke, die Spalte zart getönt. **Unter 1000px** (Handy, iPad hochkant): Liste je Tag.
- **Eintrag** (`a.wk-ev[data-schule]`): **Farbe nach Schule** – Grundschule grün (`--gruen`, `--gruen-t`), Gymnasium blau (`--blau`, `--blau-t`); Schrift immer `--text`/`--muted`, das Fach als `.ftag` mit Text (nie nur Farbe). Kurze Stunden: Zeit und Klasse in einer Zeile, der Titel bleibt immer sichtbar. Eine Sitzung führt zur Sitzung; ein Termin ohne Sitzung steht blass (gestrichelt, „noch nicht geplant“, Schrift 4,5 : 1) und führt zur Einheit bzw. Klasse; der Klausurtag als „Klausur“; vergangene Sitzungen grau. „Entfällt: …“ und „kein Unterricht“ klein in `--muted`. Sitzungen am Wochenende als Zeile unter dem Raster („Außerdem am Sa, 16.01.: …“).
- **Liste** (`.dl`, `public/daylist.js`): je Tag eine Überschrift („Heute, Montag, 11.01.“), je Eintrag eine ganz anklickbare Zeile „Uhrzeit · Fach · Klasse – Titel“ (≥ 44px); freie Zeiten einmal mit Zeitraum; „Frühere anzeigen“ und „Weitere anzeigen“ (je zwei Wochen, Fokus am ersten neuen Tag).
- **Knöpfe je Tag** (`.daybtn`, `public/daywindow.js`, ≥ 44px): orange mit Drucker (`.dk-print`, Fläche wie das Schild der Druckaufträge), darunter rot mit Rucksack (`.dk-bring`, `--err`); daneben die Zahl in `--text`, `aria-label` z. B. „Druckaufträge für Dienstag, 12.01.: 5 Dateien“. Nur, wenn es etwas gibt; nur heute (bis zum Ende der Sitzung) und später. Öffnen ein Fenster (Dialog; rot: je Sitzung eine Überschrift mit Link und ihre Gegenstände).
- **Unterrichtsfreie Tage** (Nachtrag 24): oben am Tag ein Band `.wk-fband` mit Schraffur (`--frei-t`/`--frei-s`), Kante `--frei-k` (unten 3px) und dem Text „Herbstferien – unterrichtsfrei (Gymnasium)“ (800, .76rem; beide Schulen „(Grundschule und Gymnasium)“); im Raster sind alle Bänder einer Woche gleich hoch (weekcal.js misst `--fb`, die Zeitachse rückt um dieselbe Höhe), Tage ohne Eintrag bekommen ein leeres Band. Ist der Tag für eine Schule frei, erscheinen die Stunden der anderen darunter wie immer; ist er für beide frei (`.free-all`), ist auch die Spur schraffiert und „kein Unterricht“ entfällt. Eine Sitzung, die trotzdem dort liegt (`.wk-ev.onfree`), hat eine gestrichelte Kante und das kleine Schild „unterrichtsfrei“ (auch im Linktext für Screenreader). Unter 1000px steht das Band über den Einträgen des Tages mit 4px-Kante links.
### Präsentationsmodus (`.presenter`)
- **Fenster nach „Bis hier gezeigt“** (`.markdlg`, Nachtrag 52/66): mit Zwischenstopp heißt der Knopf unter dem Verlaufsplan „Eintrag bis zum Zwischenstopp kopieren“ (`#md-copy-plan`, `.btn.small` wie bisher), darunter klein in `--muted` `.md-copy-hint` „Kopiert wird nur der Teil vor dem Zwischenstopp – …“ (höchstens 60ch, am Knopf per `aria-describedby`); ohne Zwischenstopp „Eintrag kopieren“ ohne Hinweis. Die Rückmeldung steht wie bisher in der Statuszeile unten.
- Vollbild auf #000; unten eine Leiste in `rgba(11, 17, 30, .94)` mit Schrift #e8edf6 und Knöpfen in #1d2840 mit Kante #34405a; die Foliennummer in 800 mit tabellarischen Ziffern; „Präsentation für alle beenden“ als Live-Knopf. Nach kurzer Ruhe blendet die Leiste aus (.3s), der Mauszeiger verschwindet. „Bis hier gezeigt“ ist ein normaler Leistenknopf (auf der Codefolie gesperrt); seine Rückmeldung steht daneben als Text (`.markstate`), weil Toasts im Vollbild nicht zu sehen sind – seit Nachtrag 34 mit dem Zwischenstopp in Kurzform („Bis Folie 6 markiert · Zwischenstopp vor „4) Diskussion““). „Sitzungscode zeigen“ steht davor und heißt, solange die Codefolie eingeblendet ist, „Zurück zu Folie n“; die Foliennummer zeigt dann „Sitzungscode“.
- **Vorschau der nächsten Folie** (`.with-next`, Knopf „Vorschau“ mit `aria-pressed`, gedrückt in #2b4a8f mit Kante #6d8fd6): Die Fläche wird `stage` (#0b111e) mit Abstand `clamp(.75rem, 1.6vw, 1.6rem)`; links die aktuelle Folie, rechts im Verhältnis 1.85 : 1 die nächste – hochkant (Seitenverhältnis ≤ 1) darunter (1.7 : 1), beide dicht beieinander. Beide Folien stehen in Rahmen im Seitenverhältnis der Folien (`--ar`, aus dem ersten Folienbild, sonst 16:9), so groß wie die Fläche erlaubt (Container-Einheiten), auf #000 mit Radius 6px und Kante `0 0 0 1px rgba(255, 255, 255, .14)`. Über der nächsten Folie steht `.np-head`: „ALS NÄCHSTES“ in Versalien (800, .78em, Sperrung .06em, #9fb0cc) und dann „Folie n / m“ (bzw. „· Codefolie“, „Zurück zu Folie n / m“, „Ende der Präsentation“) in 700, #e8edf6, `clamp(.95rem, 1.5vw, 1.3rem)`, einzeilig. Nach der letzten Folie zeigt der Rahmen in #141c2e „Keine weitere Folie“ (#9fb0cc). Toasts stehen im Präsentationsmodus oben, weil unten die Leiste liegt. Meldungen zum Beamerfenster („verbunden“, „blockiert“, „nur ein Bildschirm erkannt“) stehen als Text in der Leiste (`.beamstate`), weil Toasts im Vollbild nicht zu sehen sind. Hat ein Knopf der Leiste den Tastaturfokus, bleibt sie sichtbar (`:focus-within`); der Fokusrahmen ist weiß (`--ring: #fff`).
- **Beamerfenster** (`.beamer`, `#/beamer`): nur die aktuelle Folie auf #000 – das Folienbild mit `object-fit: contain` bzw. die Codefolie, die die Fläche ganz füllt; davor der Wartetext in #9fb0cc. Unten liegt die Leiste wie im Präsentationsmodus, mit dem Hinweis zum Verschieben und Vollbild, „Vollbild“ (bzw. „Vollbild auf dem Beamer“) und „Fenster schließen“; Fehlermeldungen stehen darin in #ffd43b. Nach 2,5 s Ruhe blendet die Leiste aus, der Mauszeiger verschwindet.
- **Beamergerät** (`.beamer.bm-device`, `#/beamer` ohne Präsentationsfenster im selben Browser, Nachtrag 15): ohne Präsentation der **Beamer-Code** mittig auf #000 – darüber gegebenenfalls die Meldung (`.bm-msg`, #fff, 800, z. B. „Die Präsentation ist beendet.“ oder „Getrennt – …“), dann „BEAMER-CODE“ in Versalien (#9fb0cc, 800, Sperrung .08em), der Code „482 913“ in Mono 800 mit Sperrung .08em, `clamp(2.4rem, 13vw, 11rem)`, weiß auf einer Karte #13213b mit Kante `0 0 0 2px #34405a` und Radius bis 28px, darunter die Anleitung (#e8edf6, 700) und „Der Code gilt 10 Minuten …“ (#9fb0cc). Zwei Stunden unbeachtet (`.bm-pair.off`): statt Code und Anleitung der Hinweis „Seit zwei Stunden …“ (#e8edf6, 700) und der Knopf „Neuen Beamer-Code anzeigen“ (#1d2840, Kante #8796b3 – 7:1 auf Schwarz). Weiß auf Schwarz 21:1, #9fb0cc auf Schwarz 9,4:1 – hell wie dunkel gleich (ein Beamer zeigt Schwarz als „aus“). Mit Präsentation wie das Beamerfenster nur die Folie; die Leiste nennt, dass auf dem Gerät der Lehrkraft gesteuert wird, und hat nur „Vollbild“ und „Zur Startseite“ (Tippen zeigt sie wieder; „Fenster schließen“ nur, wenn ein Skript das Fenster geöffnet hat).
- **Timer** (Nachtrag 16, `public/timerband.js`): ein Band am **oberen Rand** der Präsentationsfläche – im Live-Fenster der Schüler:innen, im Beamerfenster, am Beamergerät und über der großen aktuellen Folie der Lehrkraft (nicht über der Vorschau), auch über der Codefolie. Es verdeckt nichts: Die Fläche bekommt eine eigene Rasterzeile (`.has-timer`), die Folie wird darunter eingepasst; bei der Lehrkraft mit Vorschau wird der Rahmen der aktuellen Folie um das Band höher. Text mittig in 800 mit tabellarischen Ziffern, Größe `clamp(1rem, min(3.2cqw, 5.6cqh), 4.5rem)` (relativ zur Fläche: bei den Schüler:innen nach der Breite des Live-Kästchens – `.live` ist ein Container, am Laptop rund 24px statt nach der Fensterbreite –, bei der Lehrkraft nach der Folienfläche, am Beamer nach dem Bildschirm, bei 1280 × 720 rund 40px; die Codefolie darunter ist oben eckig), Bandhöhe 1,6 × Schrift; unten ein Balken (mindestens 4px) mit dem Anteil der Restzeit. „Noch 4:12“ (ab einer Stunde „Noch 1:04:12“), „Pausiert – noch 4:12“, abgelaufen „Die Zeit ist um!“ in Rot ohne Balken – ohne `prefers-reduced-motion` dreimal kurz heller (#d93a2e, mit weißer Schrift noch 4,6 : 1), dann ruhig; mit reduzierter Bewegung kein Pulsieren. Keine Beschriftung, kein Ton. Im Präsentationsmodus der Knopf „Timer“ (Stoppuhr-Symbol, nach „Beamer verbinden“): ohne Timer „Timer“, sonst die Restzeit, Fläche in der Timer-Farbe (letzte Minute orange, abgelaufen rot „Zeit um“); bis 1000px Breite nur das Symbol (der Name „Timer 4:12“ bleibt für Screenreader) – sonst bräche die Leiste am iPad hochkant in eine dritte Zeile. Leere Statuszeilen der Leiste (`.beamstate`, `.devstate`, `.markstate`) nehmen keinen Abstand mehr ein. Das Feld „Timer“ ist ein Dialog wie „Beamer verbinden“ (`.tmc`, Farben wie `.modal`, oben angesetzt): Schnellwahl 1–20 Min als Knöpfe mit `aria-pressed` (gewählt: Tinte bzw. im Dunkelmodus #e8edf6), Feld „Minuten (1 bis 120)“, Hinweis, „Abbrechen“ und „Timer starten“; läuft er: die Restzeit groß in der Timer-Farbe, „Pause“/„Weiter“, „+1 Min“, „+5 Min“, „Timer beenden“ (nach Ablauf „Timer schließen“) und „Fertig“. Alle Ziele ≥ 44px.
- **„Beamer verbinden“** im Präsentationsmodus (auf allen Geräten): Knopf in der Leiste nach „Beamerfenster öffnen“; verbunden heißt er „Beamer verbunden“ (bzw. „2 Beamer verbunden“) – so bleibt die Leiste so schmal wie vorher, Zwischenstände („Beamer gekoppelt – verbindet sich …“, „Beamer getrennt“) stehen als Text daneben (`.devstate`) – „Beamer getrennt“ nur 6 s, damit die Leiste am iPad hochkant nicht dauerhaft in eine dritte Zeile bricht. Das Eingabefeld ist ein Dialog innerhalb der Präsentation (`.bmc`, Farben wie `.modal`, hell und dunkel, Radius 18px) über einer Abdeckung `rgba(0, 0, 0, .6)` – oben angesetzt (7vh), damit die Bildschirmtastatur des iPads es nicht verdeckt: Überschrift, Feld „Code vom Beamer eingeben“ in Mono 1.7rem (Ziffernfeld), Hinweis zum Spiegeln, Fehler in `--err`, „Abbrechen“ und „Verbinden“; verbunden darüber ein Kasten `--surface-2` mit „Beamer trennen“. Esc schließt, Tab bleibt im Dialog, Tippen daneben schließt und blättert nicht.
- **Videofolien** (Nachtrag 38): Auf einer Videofolie steht unter der großen aktuellen Folie das Feld `section.videopane` (#141c2e, Radius 8px, Kante `rgba(255, 255, 255, .14)` wie die Notizen, höchstens 62rem breit; mit Notizen dazwischen): Kopf mit rotem ▶ (#ff8a8a), „Video: <Titel>“ in 800, Ausschnitt in #9fb0cc und rechts die Zeit „0:42 / 1:15“ (800, tabellarische Ziffern, nur zur Anzeige – nicht vorgelesen); darunter die Knöpfe wie in der Leiste (#1d2840, Kante #6b7a96 = 3:1) – „Video abspielen“ bzw. „Weiter abspielen“/„Noch einmal abspielen“ als Hauptknopf (#2b4a8f, Kante #8fb0f0), während es spielt „Pause“ –, „−10 s“, „+10 s“, „Von vorn“, „Video schließen“ (erst nach dem Start) und rechts der Link „Auf YouTube öffnen“ (#a9c6ff, unterstrichen); darunter die Statuszeile (`role=status`, #c9d3e4, .92rem): wo das Video spielt („hier in der Präsentation“, „im Beamerfenster“, „am Beamer“), „Spielt …“, „Pausiert.“, „Ausschnitt zu Ende.“, „Die Verbindung zum Beamer ist unterbrochen – …“ (kurzer Aussetzer, 8 s), „Vom Beamer kommt keine Rückmeldung – …“ (nach 10 s), blockiert bzw. Fehler als ruhiger Satz – keine Alarmfarbe. Das Feld blendet mit der Leiste aus (`.idle`), ist aber da, solange es den Fokus hat. Spielt das Video hier, steht der Player an Stelle des Folienbilds in derselben Fläche (schwarz, bis YouTube das Bild zeigt); die Vorschau nennt eine kommende Videofolie „Folie 3 / 5 · Video“.
- **Video am Beamer** (Beamerfenster und Beamergerät): Player an Stelle der Folie über die ganze Fläche; verlangt der Browser eine Bedienung, oben mittig ein Feld `div.bm-vnote` (rgba(11, 17, 30, .94), Radius 10px, weiße Schrift in 700): „Der Browser spielt das Video erst nach einer Bedienung an diesem Gerät ab.“ und der Hauptknopf „Video abspielen“ – es verdeckt den Player nicht in der Mitte (dort liegt der eigene Startknopf von YouTube).

### Folienleiste der Präsentation (`.thumbs .thumb`)
- Waagerecht scrollende Leiste aller Folien (Höhe 74px, Radius 8px); Unterricks-Codefolien tragen das Abzeichen „Code“; die letzte gezeigte Folie trägt einen 3px-Ring in `--fach` und das Abzeichen „bis hier“ (`.badge.ink`), Folien danach erscheinen blass (Deckkraft .35, graustufig). Rechtsklick bzw. Kontextmenü-Taste öffnet das Kontextmenü; darunter die Auswahl „Letzte im Unterricht gezeigte Folie“ (`.shownbox`) und die Zeile zur Freigabe (`.presrel`).
- **Zwischenstopp aus der Präsentation** (Nachtrag 34): Unter der Auswahl steht der Hinweis (`#shown-hint`, `.hint`) – mit Phasen „Den Zwischenstopp im Schulportal-Eintrag trägt Unterricks dabei selbst ein …“, ohne ruhig „Diese Präsentation trägt keine Phasen – …“ – und nach einer Markierung die Rückmeldung zum Zwischenstopp als schlichte Zeile (`#stop-sync`, `.small`, in `--text`; nicht erledigt: `.warnc`; ohne Rückmeldung ausgeblendet). Sie ist nicht live (das tut der Toast). Wird „Phasen der Folien“ bei schon markierter Folie gespeichert, steht dort sofort die neue Rückmeldung (an Ort und Stelle, ohne Neuaufbau; während des Eintragens kurz „Zwischenstopp nach der neuen Zuordnung …“ neben der Auswahl). Die Namen der Vorschaubilder nennen die Phase („Folie 4 (Phase 2) – …“); sichtbar bekommen die Vorschaubilder kein weiteres Abzeichen.
- **„Phasen der Folien“** (`details.box.phasebox#phases`, zugeklappt, unter `.shownbox`): Zusammenfassung „Phasen der Folien – aus der PDF, 6 von 8 Folien“ (Stand in `--muted`/.small, im selben Fluss, bricht mobil um). Darin ein Hinweis (`.hint`), je Phase eine Zeile `.phaserow` – Beschriftung „**3) Sicherung** – beginnt bei“ (Nummer und Titel 700, Rest `--muted`; höchstens 20rem breit) und daneben das Auswahlfeld „Folie …“ (Standardfeld, ≥ 44 px, mindestens 9rem); schmal steht das Feld unter der Beschriftung. Darunter die Übersicht „Folie 1–2: Phase 1 · …“ in `--muted`, eine Fehlermeldung (`.err`, `role="alert"`) und die Knopfzeile „Zuordnung speichern“ (`.btn.small.primary`), „Phasen aus der PDF übernehmen“ (`.btn.small.ghost`) mit Status (`.save-state`, `role="status"`). Unten .7rem Abstand zur Freigabe-Zeile.
- **Videofolien** (Nachtrag 38): Videofolien tragen das Abzeichen „Video“ (`.badge.video`: `--violett-t` mit `--violett`, dunkel #c9b3ff – damit es sich von „Code“ und „bis hier“ unterscheidet); im Namen des Vorschaubilds „– Videofolie: live spielt Unterricks hier das Video „…“ ab“. Darunter `details.box.videobox#videos` „Videofolien – aus der PDF: Folien 2, 4, 5“ (Stand wie bei „Phasen der Folien“ in `--muted`/.small): Hinweis, je Video ein `fieldset.videorow` (Legende „Video 1“ in 700, Kante `--line-ui`, Radius `--radius-s`) mit Folie (Auswahl), YouTube-Link, Start und Ende (je 6.5rem, „m:ss“) und Titel (freiwillig) in einem Raster, „Entfernen“ (`btn small ghost danger`); darunter „Videofolie hinzufügen“, die Übersicht „Folie 2: … (Ausschnitt 0:30–0:45)“ in `--muted`, eine Fehlerzeile (`role=alert`, nennt Video und Feld, der Fokus geht in das Feld) und „Videofolien speichern“ (primary) / „Videofolien aus der PDF übernehmen“ (ghost) mit Statuszeile. Am Handy (≤ 40rem) zwei Spalten, Link und Titel über die volle Breite.

### Fachkacheln (`.tile`)
- **Stil:** jedes Fach als eigene Folie – weiße Karte (Radius 16px, `--shadow`, Innenabstand 1.15rem 4.4rem 1.15rem 1.2rem), oben rechts eine Ecke der Fachfolie (92px, Radius 18px, 14deg gedreht, Deckkraft .92) hinter dem Text; Titel in 800/1.15rem, Unterzeile .92rem in `--muted`.
- **Hover:** hebt sich um 2px (`--shadow-lift`, Kante `color-mix(in srgb, var(--tc) 45%, var(--line))`), die Folie dreht sich auf 6deg und rückt nach innen (.22s bzw. .35s).
- **Gewählt (`aria-pressed="true"`):** Tönung des Fachs, Kante und 2px-Ring in der Fachfarbe.
- **Klasse oder Kurs (`.tile[data-school]`, Umbau 3.H2):** dieselbe Kachel in der Übersicht der Lehrkraft, die Folie in der Farbe der Schule – Gymnasium Blau, Grundschule Grün. Die Schule nennt die Überschrift der Gruppe (unter „Frühere Schuljahre“ neben dem Schuljahr), das Fach steht immer als Text in der Kachel. Zeilen: Name (800), Fach (gemischter Kurs mit seinen Klassen), Termine in `--text`, Schülerzahl und Zahl der Sitzungen, beim kommenden Schuljahr dieses in 700, zuletzt das Abzeichen „überarbeiten“. Nur Name und Fach halten rechts 2.5rem Abstand zur Folie.

### Klassen- und Kurs-Knöpfe
- **Klassenknopf (`.class-btn`):** 800 in 1.02rem, mindestens 48px hoch, Radius 12px, 1px `--line-ui`, `--surface`; Hover mit Kante `--fach-text` und Fläche `--fach-t`; gedrückt (`aria-pressed="true"`) `--fach` mit weißer Schrift. Gruppen je Jahrgangsstufe mit `h3` in .98rem und `--muted`.
- **Verwendung:** Klassenwahl der Schüler:innen und der Dialog „Klassen ändern“ eines gemischten Kurses (Ev. Religion, Ethik; Knöpfe mit `aria-pressed`). Die Klassen eines Kurses stehen auf seiner Seite in `.course-members` („Klassen 8A, 8C“; 700, .95rem, `--muted`).

### Hinweise, Rückmeldungen, Dialoge
- **Hinweis (`.notice`):** Radius 10px, Innenabstand .75rem .95rem, .95rem; Standard `--fach-t` mit Kante `color-mix(in srgb, var(--fach) 22%, transparent)`; `.warn` auf `--paper` mit Warnsymbol und Kante `color-mix(in srgb, var(--line-ui) 70%, transparent)`; `.err` auf `--rot-t`; `.ok` auf `--gruen-t`.
- **Toast:** unten mittig, höchstens `min(92vw, 520px)` breit; Tinte mit weißer Schrift in 700/.96rem, Innenabstand .75rem 1.05rem, Radius 12px, `--shadow-lift`; Fehler in `rot-tief`, Erfolg in `gruen-tief`. Gleiche Meldungen stapeln sich nicht.
- **Dialog (`modal()`):** Abdunklung `rgba(11, 17, 30, .55)`; Fläche `--surface`, Radius 18px, höchstens 760px breit (`.wide` 1100px); Kopf mit `h2` (1.2rem) und Schließen-Knopf mit dem Symbol x; Fuß mit Haarlinie und Aktionen rechts. Bewegung `auflegen-modal`, .32s aus `translateY(10px) scale(.99)`.
- **Tastatur in Dialogen (Nachtrag 25, `openLayer()` in `ui.js`):** Der erste Fokus liegt auf dem ersten Eingabefeld bzw. Hauptknopf, sonst auf dem ersten Knopf unten („Abbrechen“), sonst auf „Schließen“. Tab und Umschalt+Tab bleiben im obersten offenen Dialog und laufen im Kreis (vom letzten Halt zum x und umgekehrt); Esc schließt nur den obersten Dialog, danach steht der Fokus wieder auf dem Auslöser (bzw. im Dialog darunter). Die Seite dahinter ist solange inert (auch für VoiceOver) – nur die Meldungen (Toasts) bleiben hörbar. Langer Text ohne Knöpfe wird selbst ein Halt, damit er sich per Tastatur rollen lässt. Dasselbe gilt für die Codefolie „Für den Beamer zeigen“ (Fokus auf „Schließen“), den Präsentationsmodus (Esc bleibt dort beim Vollbild), „Buchstabe freigeschaltet“ im Escape-Room (Esc wirkt wie der Knopf) und Folienfenster bzw. Live-Fenster im Vollbild oder als Ebene über der Seite (Esc beendet die Ebene). Kästchen und Optionsfelder zeigen im Tastaturfokus den Fokusrahmen (der blasse Schatten der Textfelder allein wäre kaum zu sehen). Wird der Auslöser inzwischen neu gezeichnet oder gelöscht, steht der Fokus danach auf dem neuen Element bzw. dem ersten Knopf des Eintrags, der jetzt an seiner Stelle steht (nie auf einem Eingabefeld); ein gesperrter Knopf im Dialog bekommt den Fokus zurück, sobald er wieder bedienbar ist. Verdeckt eine Meldung das fokussierte Element im Dialog (am Handy unten), steht sie solange am oberen Rand.
- **Nach einem Update (S24, `public/update.js`, `public/boot.js`):** Fehlt einem offenen Tab ein Programmteil, kommt ein ruhiger Dialog über `modal()` – Titel „Unterricks wurde aktualisiert“, ein Satz („Seit Sie diese Seite geöffnet haben, gibt es eine neue Version von Unterricks. Laden Sie die Seite bitte neu – Sie kommen danach an dieselbe Stelle zurück.“; Schüler:innen in der du-Form), unten „Abbrechen“ und der Hauptknopf „Jetzt neu laden“ (erster Fokus). Darunter eine Statuszeile (`.small`, `role=status`): solange vor dem Neuladen gesichert wird „Die Seite wird neu geladen …“ (der Knopf ist dann `aria-disabled`, behält aber den Fokus); bleibt etwas ungespeichert, „Die Seite wurde noch nicht neu geladen: Es gibt ungespeicherte Änderungen, … – danach können Sie die Seite neu laden.“ (du-Form für Schüler:innen) – der Dialog bleibt offen. Liegt es nicht an einem Update (Netz), heißt er „Ein Teil von Unterricks ließ sich nicht laden“ mit „Neu laden“ und darunter klein in `--muted` „Technische Angabe: …“. Beim Seitenwechsel steht derselbe Text statt der Seite in einer Karte (`main.narrow.loadfail`: oben 2.5rem Luft, `h1` 1.4–1.8rem, Zeilen höchstens 62ch, Statuszeile `[role=status]` „Die Seite wird neu geladen …“); die Startdatei zeigt ebenso „Unterricks konnte nicht geladen werden“ mit „Neu laden“. Keine Alarmfarbe, kein Symbol – es ist kein Fehler der Lehrkraft. Während der kurzen Prüfung beim Seitenwechsel steht `main.navwait` „Einen Moment bitte …“ in `--muted`, erst nach 0,5 s eingeblendet (bei reduzierter Bewegung ohne Übergang) und nicht vorgelesen.
- **Kontextmenü (`.ctxmenu`):** `--surface`, 1px `--line`, Radius 12px, `--shadow-lift`; Einträge in 700 mit Radius 8px, Hover und Fokus `--surface-2`.
- **Aufklapper (`details.box`):** Haarlinie oben, Titel in 700 mit gezeichnetem Winkel, der sich beim Öffnen um 90° dreht (.2s).

### Bilder, PDF-Dateien und Videos im Feibeitsblatt-Entwurf (`.fbmedia`, Nachtrag 37)
- Je Aufgabe unter dem Materialfeld ein `fieldset` mit Legende „Bilder, PDF-Dateien und Videos“ (700): 1px `--line`, Radius `--radius-s`, Fläche `--paper` – nur, wenn die Aufgabe solche Medien hat. Zeilen wie die übrigen Dateilisten (`.fbm-item`, Haarlinie zwischen den Zeilen): links eine 64px-Vorschau (Bild, `object-fit: cover`, Radius 8px; Video als rotes Feld `#b3261e` mit ▶; PDF mit dem Dateisymbol), daneben Name in 700, darunter Art und Auswahl der Anzeige bzw. Größe, Bildbeschreibung als Eingabefeld, rechts „Entfernen“ (`btn small ghost`). Hinweise: „Nur für die Lehrkraft“ als `.warnc`, Probleme als `.err` (der Name dann in `--err`). Unter dem Dialog eine Statuszeile (`.fbm-status`, nur sichtbar mit Text) für „Bereite … vor“, „Lege das Feibeitsblatt an …“, „Übertrage …“. Am Handy (≤ 560px) bricht die Zeile um, „Entfernen“ rechts.
- Nach dem Anlegen in der Bestätigung `.notice` „Material im Feibeitsblatt: 1 Bild, 1 PDF-Datei, 1 YouTube-Video.“ bzw. `.notice.warn` „Nicht übertragen: …“ mit „Erneut versuchen“ (`btn small`).

### Roter Hinweis (`.alarm`) – Notfall-Feibeitsblätter, „nicht die aktuellste Sitzung“ und Hinweis für Eltern
- Volle Fläche `--rot` mit weißer Schrift in 600/.95rem (Kontrast 5,6 : 1), Radius 10px, Innenabstand .8rem 1rem, Ring `0 0 0 3px color-mix(in srgb, var(--rot) 30%, transparent)`, Warnsymbol in Weiß; „Achtung!“ in 800. Er steht im eigenen Kästchen `.notfallbox` unter dem Material (Schrift .9rem, also kleiner als das Material), das zugeklappt ist: sichtbar nur die Titelzeile (`details.nfdetails > summary` mit `h2` in 1.05rem/800, Winkel wie beim Aufklapper, mindestens 44px hoch, Hover `--surface-2` nur mit Maus); aufgeklappt folgen der rote Hinweis und die Dateien (Abstand .9rem). Weitere Einsätze nur auf ausdrücklichen Wunsch der Lehrkraft: der Hinweis „Das ist nicht die aktuellste Sitzung“ ganz oben in einer älteren Sitzung der Schüler:innen (Nachtrag 44, `.newer-note`, siehe oben – größer, 1rem, mit weißem Knopf) und der „Hinweis der Lehrkraft“ in der Elternansicht der Grundschule (`.parent-note`). Sonst bleibt Rot als Fläche diesen Warnungen (und dem Live-Knopf) vorbehalten.

### KI-Begriffshilfe (`.kihelp`)
- Eine normale Karte unter der Live-Präsentation (h2 1.1rem); Fragen in 700, Antworten auf `--paper` mit 1px `--line`, Radius 10px; der Verlauf scrollt ab 22rem. Die Einwilligung ist ein Dialog mit Liste (`.kiconsent`) und Kästchen (`.checkrow`); „Einwilligung zurücknehmen“ als Textknopf (`.linkbtn`, unterstrichen in `--fach-text`).

### Druckliste (`.printcard`, `.printrow`)
- Karte ganz unten in der Sitzung; je Datei der vollständige Druckname in 700 (seit Nachtrag 32 „28x - sw - beidseitig - PoWi8 - Titel.pdf“), darunter in einer umbrechenden Zeile (`.pset`) Anzahl (Zahlfeld 5.2rem, „Exemplare“ in 700), schwarz-weiß/farbig und einseitig/beidseitig als Auswahlfelder – in der Reihenfolge des Namens (die Farboption heißt „farbig (nur wenn nötig)“); Aktionen wie bei den übrigen Dateien. Der Hinweis unter der Überschrift (`#print-name-hint`, `.small`) nennt das Muster mit einem Beispiel im Kurs der Sitzung; die langen Namen brechen am Handy um (kein seitliches Schieben, geprüft bei 390 px). Darunter „Alle herunterladen (ZIP)“, über die volle Breite „Sitzung als Datei“ (`.sessionio`) und als letzte Karte der Seite „Alle Unterlagen dieser Sitzung“ (`.lessondocs`, Nachtrag 41: ein Satz, was im Ordner ist, der Knopf „Alle Unterlagen herunterladen (ZIP)“ mit Download-Symbol, Fortschritt in der Zustandszeile neben der Überschrift, darunter klein der Hinweis, dass „Sitzung als Datei“ zum Wiederladen dient; in der Grundschule ohne diesen Hinweis die letzte Karte). Ebenso endet die Planungsseite einer Einheit mit „Einheit als Datei“ (`.sessionio.unitio`). Zeilen, deren Sitzung ihren Inhalt beim Anlegen aus der geladenen Datei bekommt, tragen in der Spalte „Sitzung“ das Abzeichen „Inhalt aus Datei“.
- **Konzentrationsaufgabe der Grundschule** (Nachtrag 27): kein neuer Baustein – eine gewöhnliche Zeile der Druckliste („5x - sw - beidseitig - <Kurs> - Konzentrationsaufgabe – <Thema>.pdf“, 5 Exemplare, schwarz-weiß, beidseitig; änderbar wie jede Zeile) und damit auch eine Zeile im Feld „Druckaufträge für den nächsten Arbeitstag“; im Verlaufsplan ein gelber PDF-Verweis wie jeder andere. Die Karte „Stunde mit Claude planen“ der Grundschul-Sitzung nennt sie im Fließtext. Die PDF selbst gestaltet Claude (zwei A4-Seiten, Ausmalbilder nur als schwarze Konturen, rote Karte rot gefüllt mit dickem schwarzem Rand, damit sie auch schwarz-weiß gedruckt als Karte erkennbar bleibt) – sie gehört nicht zum Gestaltungssystem der Plattform.
- **Bildkarten der Grundschule** (Nachtrag 31): ebenfalls kein neuer Baustein – eine gewöhnliche Zeile der Druckliste („1x - farbig - einseitig - <Kurs> - <Titel>.pdf“, 1 Exemplar, farbig, einseitig; Anzahl und Druckart änderbar wie jede Zeile), in der Zeile „· Bildkarten“ im Stand; statt des roten Papierkorbs der Textknopf **„Nicht ausdrucken“** (`btn small ghost`, wie bei „Auch ausdrucken“ der Kinder-PDFs – Löschen gibt es nur in der Karte „Bildkarten“), kein Umbenennen. Über der Liste (nur Grundschule) ein Satz in `.small` (`#print-cards-hint`), unter „Alle herunterladen (ZIP)“ bei Bedarf der Hinweis `#print-zip-note` (`.small.warnc` mit Warnsymbol, `role="status"`), welche Bildkarten noch nicht in der ZIP-Datei sind und warum – bewusst keine neue Farbe; gestaltete Bildkarten, deren neue Gestaltung noch nicht gedruckt ist, haben wie jede gestaltete Vorlage keinen Knopf „Herunterladen“, bei einem Fehlschlag die Zeile `.design-err` mit „Erneut drucken“. In der Karte „Bildkarten“ je Satz unter „Eltern dürfen diese Bildkarten sehen“ ein zweites Kästchen **„Auf der Druckliste „Von der Lehrkraft auszudrucken““** (`.checkrow`, ≥ 44px) mit einem Satz darunter (`.cs-print-d`, `.small.muted`, eingerückt bis unter den Text des Kästchens): der Druck-Name bzw. was das Einschalten tut. Im Feld „Druckaufträge für den nächsten Arbeitstag“ eine gewöhnliche Zeile mit „· Bildkarten“. Prüfung (16.11.2026): kein neuer Baustein – lädt die Lehrkraft aus einer veralteten Zeile (Claude hat inzwischen neu gestaltet), sagt die gewohnte Fehlermeldung (Toast), dass die neue Gestaltung noch nicht gedruckt ist; „Alle herunterladen (ZIP)“ und „Alle Dateien herunterladen“ (Grundschule) zeigen während des Abgleichs mit dem Server ihren üblichen Wartezustand („Packe die Dateien …“ bzw. „Lade die Druckaufträge …“), danach stehen neu angelegte Bildkarten in der Liste.
- **Wiederverwendete Bildkarten** (Nachtrag 31b): gewöhnliche Zeilen der Druckliste mit „Bildkarten aus der Sitzung „…“ (Datum)“ im Stand; abgewählt stehen sie darunter in derselben Listenform (`#print-refoff`, Stand „– in dieser Sitzung nicht ausgedruckt“) mit „Wieder ausdrucken“ (`btn small`, hier mindestens 44px hoch und einzeilig – neben dem langen Stand brach die Beschriftung sonst um). Die übrigen kleinen Knöpfe der Druckliste („Herunterladen“, „Nicht ausdrucken“ …) bleiben `btn small` (36px), auch am iPad – Entscheidung der Lehrkraft vom 17.11.2026. Kein neuer Baustein, keine neue Farbe. In „Ich bin jetzt im Unterricht“ und im Feld „Druckaufträge“ tragen sie den Druck-Namen der Sitzung, in der sie stehen; dieselben Bildkarten in zwei Sitzungen des Feldes sind zwei gewöhnliche Zeilen.
- **Sitzungspaket** (Nachtrag 42): Dateien mit gleicher Anzahl, Farbe und Druckart stehen als Gruppe `.printpack` (role group, aria-label „Sitzungspaket – <Name>“) oben in der Liste. Die Paketzeile `.item.packrow` ist eine gewöhnliche Zeile der Druckliste: Dateisymbol, Name in 700 („1x - farbig - einseitig - Reli2 - Sitzungspaket.pdf“), darunter in `--muted` „Sitzungspaket · 3 Materialien in der Reihenfolge des Verlaufsplans“ und die Materialien als nummerierte Liste (`ol.pack-order`, `.small`, `--muted`), rechts „Herunterladen“ (`btn small primary` mit Download-Symbol, aria-label mit dem Paketnamen; während des Zusammenfügens „Füge zusammen …“). Darunter die Zeilen seiner Dateien in `.packmembers`: um 1.5rem eingerückt, links eine 2px-Linie `--line-ui`, Zeilen etwas enger (.5rem), Name .92rem in 600, Dateisymbol 32px (`.printrow.pack-member`) – mit allen gewohnten Bedienelementen (Anzahl, Farbe, Druckart, Herunterladen …). Danach die übrigen Zeilen. Wandert eine Zeile (andere Druckangaben), bleibt der Fokus im Bedienelement. Unter der Liste der Hinweis `#print-pack-hint` (`.small.muted`, nur mit Paket). Kein neues Farb- oder Formelement; am Handy rückt die Gruppe nur .5rem ein.
- **Unterricks zurücksetzen** (Einstellungen, letzte Karte `.card.dangerzone`): Rand in Rot gemischt (`color-mix` 45 % `--rot`), links ein 4px breiter roter Streifen (`inset 4px 0 0 var(--rot)`), Überschrift in `--err`; der Knopf „Alle Unterrichtsinhalte löschen und Unterricks zurücksetzen“ ist `btn danger`. Die Schritte laufen in Dialogen: Passwort, „Vorher eine Sicherung herunterladen?“ (Abbrechen / Ohne Sicherung fortfahren (danger) / Sicherung herunterladen (primary)), Fortschritt mit `.progress`, letzte Bestätigung „Jetzt endgültig löschen“ (danger).

### Leupold-Schema und Einheit
- **Leupold-Schema (`.lp-grid`):** drei Spalten – Ausgangslage (`--fach-t`), Lernschritte (Zeilen Beschreibung | Titel, 1px `--line`, Radius 8px, `--surface`) und Lernaufgabe (`--gelb-t`); der Lernschritt der aktuellen Stunde als volle Fachfläche mit weißer Schrift in 800. Beschriftungen `.lp-cap` in 800/.85rem und `--fach-text`.
- **Sitzungen im Schema (`.lp-sessions`, Umbau 3.H2):** unter jedem Lernschritt eine Liste mit Haarlinien, Zeilen ≥ 44px: Nummer (`.nr`), Wochentag, Datum und Beginn (oder „ohne Termin“), Stundenfrage in 700. Eine angelegte Sitzung ist ein Link (ganze Zeile, Frage unterstrichen in `--fach-text`), sonst steht rechts „noch keine Sitzung“. Ab 901px in einer Zeile und bündig, darunter die Frage unter Nummer und Termin. Vergangenes grau mit „Vergangen“ für Screenreader. Was keinem Lernschritt zugeordnet ist, folgt unter „Noch ohne Lernschritt“; die Klausur schließt die Liste (`.lp-exam`: `--paper`, 1px `--line-ui`). Ausgangslage und Lernaufgabe beginnen dann oben statt in der Mitte. Auf den Sitzungsseiten steht das Schema verdichtet (`.compact`): nur der Lernschritt dieser Sitzung zeigt seine Stunden, die eigene auf `--fach-t` mit „diese Sitzung“.
- **Nummer einer Stunde (`.nr`):** kleines Feld (2.1rem, im Schema 1.75rem) mit 800 in `--fach-text` auf `--fach-t`, Radius 9px; „Stunde“ liest der Screenreader dazu. Dieselbe Nummer überall – sie zählt die Reihenfolge der Einheit, nicht das Datum. Vergangen: grau.
- **Einheitstabelle (`.unit-table`):** Haarlinien-Zeilen, Kopf in `--fach-t` mit 800/.85rem in `--fach-text`; Rahmen `.table-wrap` (1px `--line`, Radius 12px, waagerecht scrollbar). Pfeile und „×“ 44px. Laufen die Termine nicht der Reihe nach, steht darüber `.notice.warn.unit-order`.
- **Reihenfolge der Karten:** Gibt es Schema oder Ablauf, stehen sie oben (Leupold-Schema, Ablauf, „Einheit festlegen“), darunter Rahmendaten, Planungsgrundlagen, Planung mit Claude, „Einheit als Datei“ und „Mit Kolleg:innen teilen“. Eine leere Einheit beginnt mit den Rahmendaten. Überschriften ohne Ziffern.
- **Mit Kolleg:innen teilen (`.sharecard`, Nachtrag 39):** letzte Karte der Einheit. Stand als `.small` (mit fehlenden Absätzen bzw. Sitzungen als `.warnc`), „Absätze mit Claude schreiben“ (`btn`), `details.sharetexts` mit eigenem Pfeil (wie `.nfdetails`, ≥ 44px) und je Sitzung `fieldset.sharetext` (1px `--line`, Radius `--radius-s`; Legende mit `.badge` „Absatz vorhanden“ in `ok` bzw. „unvollständig“/„noch kein Absatz“ in `warn` = `--gelb-t`), darunter der Hauptknopf `btn primary big` mit Download-Symbol und ein `.hint`.
- **Kompetenz je Stunde (Umbau 3.H3, nur Jahrgänge 5–13):** In der Einheitstabelle steht nach „Lernschritt“ die Spalte „Kompetenz“: Auswahl `.ut-komp-sel` (erste Wahl „– noch offen –“) und darunter mit Beschriftung `.ut-kl` der freiwillige Satz (Textfeld, erst mit Auswahl bedienbar). Mit sechs Spalten braucht die Tabelle gut 1150px: zwischen 961 und 1199px stehen die Zeilen als zweispaltige Karten (`.table-wrap.komp`, `.unit-table.komp`). Über der Tabelle steht eine Statusmeldung `.unit-komp` (`role="status"`, leer unsichtbar): Stunden ohne Kompetenz, in Politik und Wirtschaft der Hinweis zur Reihenfolge, ohne Liste der Weg zu den Planungsgrundlagen. Im Leupold-Schema steht der Name unter der Sitzung (`.lp-komp`, .9rem, nicht im verdichteten Schema), auf der Sitzungsseite die Zeile „Kompetenz dieser Stunde“ (`.unit-komp-line`).
- **Einheit in der Sitzung (`.unit-row`):** Stundenfrage und grober Ablauf als Tönungsflächen (`--fach-t`, Radius 12px); ein Änderungsvorschlag der KI steht gestrichelt in `--fach-text` (`.unit-change`) und gilt erst nach Bestätigung.

### Kompetenzbereiche auf „Planungsgrundlagen“ (`.comp-card`, `public/bases.js`, Umbau 3.H3)
- Eine Karte mit je einem Block `.comp-block` für die Sekundarstufe I und die Oberstufe (Abstand 1.4rem): Überschrift, ein Satz zum Stand (`.comp-state`), je Bereich ein Feld mit Papierkorb (≥ 44px, beim letzten gesperrt), darunter `.comp-actions` mit „+ Kompetenzbereich“, „Kompetenzbereiche speichern“ (`btn small primary`) und – nur mit früherer Liste – „Vorige Liste zurückholen“. Kein neues Farb- oder Formelement.

### Escape-Room (begrenzte Ausnahme)
Alles unter `.er` (`escape.js`; Schüler:innen unter `#/schueler/escape/…`, Vorschau der Lehrkraft unter `#/lk/escape/…`) behält die Gestaltung der Escape-Rooms der Lehrkraft: hell, seriös, Petrol und Ocker, dunkle Arena. Es ist nicht Teil dieses Systems; im Stylesheet steht es als letzter Abschnitt ab „Escape-Room (Gestaltung wie die Escape-Rooms der Lehrkraft …)“. Die Ausnahme ist an die Klasse `.er` und die Präfixe `.er-*` gebunden und bringt eigene Werte mit: `--er-bg` (#f4f1ea), `--er-ink` (#1d2733), `--er-pet` (#1f4e5f), `--er-och` (#a9772a), `--er-ok` (#2f7d41), `--er-err` (#b1442f), `--er-line` (#ddd5c6), `--er-mute` (#5f6670); Überschriften in Georgia, Text in system-ui (17px/1.6), immer hell (`color-scheme: light`), Radien überwiegend 6–8px, Karten mit 4px-Kante links, gesperrte Überzeilen in Großbuchstaben, eine Arena mit radialem Verlauf und Gold (#d6b25e), Häkchen und Kreuz als Zeichen. Der Escape-Room nutzt weder Kopfleiste noch Kopfband, Karten oder Knöpfe der Plattform.

Zur Plattform gehört dagegen `.escbox`, auch wenn es am Anfang dieses Abschnitts steht: der Kasten, der in der Selbstlern-Phase (früher in der Vertretung) auf den Escape-Room hinweist – ein Blatt Papier (`--paper`, Kante `--line-ui`, Radius 10px) mit Systemwerten – seit dem 10.11.2026 ohne Gelb, das bleibt dem Hauptweg vorbehalten.

**Die Ausnahme-bleibt-drinnen-Regel.** Nichts aus `.er-*` wandert in die Plattform: keine Seitenbalken, keine Überzeilen, keine Serifenschrift, keine Verläufe, keine Zeichen als Symbole, kein Ocker.

### Kopf der Sitzungsseite (`.session-head`, `.session-top`, `.todo`, `.bring-top`, Nachtrag 53)
Unter dem Kopfband eine Zeile: links „Ich bin jetzt im Unterricht“, daneben die **To-Do-Liste** als Karte – offen Rot (`--rot-t` Fläche, 2px `--rot`) mit Stichpunkten, erledigt Grün (`--gruen-t`, 2px `--gruen`) mit einem fetten Satz – und, nur wenn es Gegenstände gibt, rot „Mitbringen“ als Stichpunkte (Gegenstand fett, Zweck klein). Die Karten der Zeile sind kompakt (`padding .75rem 1rem`, `flex 1 1 15rem`), brechen am iPad hochkant und am Handy untereinander um. Darunter das Raster: links die Zusammenfassung (breit), rechts schmal der Sitzungscode mit dem Feld „Sitzungslink für Schüler:innen“ (einzeilig, schreibgeschützt, Mono) und den Knöpfen „Sitzungslink kopieren“, „Code kopieren“, „Für den Beamer zeigen“.

### Aufklappbare Bereiche der Sitzungsseite (`details.card.fold`, Nachtrag 53)
Gleiche Karte wie sonst, die Überschrift im `summary` (≥ 44px, ganze Zeile klickbar) mit dem Winkel wie bei `.nfdetails` (dreht sich beim Öffnen). Zugeklappt ist nur der Kopf zu sehen. Verwendet für „Stunde mit Claude ändern“ (gelbe Karte bleibt gelb), „Präsentation mit Claude erstellen“ (rot hervorgehoben `.urgent`, solange geplant und ohne Präsentation; sonst ruhig), „Schulportal-Eintrag und Hausaufgabe“ (die beiden Teile als Unterkarten `.subcard` ohne eigenen Rahmen), „Unterrichtseinheit“, „Fachbegriffe dieser Sitzung“ und „Backup: Planung mit kostenloser KI“. Die Seite öffnet oder schließt einen Bereich nur, wenn sich sein Zustand ändert – nie gegen die Lehrkraft.

### Codefolie mit QR-Code (`.codeslide`, `public/codeslide.js`, Nachtrag 50)
Groß in der Mitte ein weißes Feld mit dem QR-Code (Inline-SVG, schwarz auf weiß, Ruhezone, `shape-rendering: crispEdges`) und darunter fett „QR-Code scannen – er öffnet diese Sitzung direkt in Unterricks.“; darunter klein auf der Folienfarbe „Falls der Link nicht funktioniert: … den Sitzungscode **K7Q-M4X** eingeben.“ (Code in Mono). Größen in Container-Einheiten wie bisher.

### Foto vom Tafelbild: QR-Code in der Ecke und Foto in der Folie (`.slideov`, `public/tafelview.js`, Nachtrag 64)
Eine Ebene genau über dem eingepassten Folienbild (gleiches Seitenverhältnis, Container-Einheiten, fängt keine Klicks ab). **QR-Code** (nur Lehrkraft: Beamerfenster, Beamergerät, Präsentationsansicht – nie bei den Schüler:innen): unten rechts in der Folie eine kleine weiße Platte (Rundung 1,2 % der Höhe, Haarlinie und weicher Schatten) mit dem QR-Code schwarz auf weiß (15 % der Folienhöhe, Ruhezone im SVG, `crispEdges`) und darunter fett und klein „Foto vom Tafelbild“ – so klein, dass er das Gerüst nicht stört, aus dem Raum mit dem Handy lesbar. Am Beamer verschwindet er, sobald ein Foto da ist. **Foto:** in der freien Fläche der Folie eingepasst (nie beschnitten), weiß hinterlegt, mit dünnem grauem Rand und kleiner Rundung; erscheint ohne Überblendung (keine Bewegung in Präsentation, Beamer und Live-Fenster). In den Vorschaubildern der Sitzung trägt eine Sicherungsfolie das ruhige Schild „Sicherung“ (`.badge.tafel`, Markentönung, kein Grün).

### Upload-Seite „Foto vom Tafelbild“ (`.tafelpage`, `public/tafelbild.js`, Nachtrag 64)
Für das Handy der Lehrkraft, einspaltig (`main.narrow`): Kopfband wie jede Lehrkraft-Seite, eine Karte mit Sitzung klein in `--muted`, darunter fett „Folie n: Überschrift · Phase …“, die Vorschau der Folie auf dunkler Fläche (16:9, Rundung wie Karten) mit der freien Fläche gestrichelt in Blau und dem Hinweis „Hier erscheint das Foto.“ auf weißer Platte (bzw. dem bisherigen Foto), der Datenschutz-Hinweis als `.notice` (erster Satz fett), dann zwei große Knöpfe nebeneinander bzw. am schmalen Handy untereinander (≥ 56px, volle Breite): **„Foto aufnehmen“** (Hauptknopf, Kamera-Symbol) und **„Bild auswählen“** (Bild-Symbol). Nach der Auswahl das verkleinerte Foto (höchstens halbe Bildschirmhöhe), Größe klein darunter, „Hochladen“ (Hauptknopf, ≥ 48px) und „Verwerfen“; Fortschrittsbalken und eine Statuszeile (`role="status"`; Erfolg fett in `--ok`, Fehler fett in `--err`). Ein vorhandenes Foto steht unter einer Haarlinie mit „Foto entfernen“ (ghost danger, Rückfrage). Auf der Sitzungsseite „Fotos vom Tafelbild“ als aufklappbares Feld der Präsentationskarte: je Sicherungsfolie eine Zeile auf `--surface` mit Haarlinie und Rundung 12px – Miniatur 4:3 (ohne Foto gestrichelt), „Folie n: Überschrift“ fett, Zeitpunkt und Größe klein in `--muted`, rechts „Neu aufnehmen“ bzw. „Foto aufnehmen“ (Link, neuer Tab) und „Entfernen“ (ghost danger); am Handy rutschen die Knöpfe unter den Text.

### Startseite der Lehrkraft (`.hometop`, `.nowlesson`, `public/hometop.js`, Nachtrag 53)
„Sie sind gerade im Unterricht“: Karte in Blau (`--blau-t`, 2px `--blau`) mit Symbol, je laufender Sitzung eine Zeile (Uhrzeit · Fach · Klasse – Titel, fett) und ein Hauptknopf „Diese Sitzung öffnen“ (am Handy volle Breite). Die Druckaufträge behalten Orange; zugeklappt steht rechts im Kopf „Aufklappen (n Dateien)“ (ghost, ≥ 44px, Winkel dreht sich), „Alle Dateien herunterladen“ erst aufgeklappt. Die Reihenfolge wechselt in den 90 Minuten vor der ersten Stunde (Kalender und Hinweise bleiben oben, darunter Podcast, Gegenstände, Druckliste) ohne Animation.

### Freigabe-Link für Kolleg:innen (`.kl-*`, `public/colleaguelink.js`, `public/colleague.js`, Nachtrag 51)
Dialog: Name (ein Feld mit Hinweis), Hauptknopf „Link erstellen und kopieren“, Statuszeile, darunter je Link eine Zeile auf `--surface-2` mit Name fett, „erstellt am …“ klein, dem Link in einem schreibgeschützten Feld und den Knöpfen „Link kopieren“ und „Deaktivieren“ (danger, Rückfrage). Ansicht der Kollegin: Kopfleiste wie die Elternansicht mit dem Schild „Für Kolleg:innen“, Überschrift, Fach · Lerngruppe fett, „Geteilt für …“ klein; je Sitzung eine Karte (bei einer Einheit aufklappbar mit Titel und Termin im Kopf) mit kleinen Zwischenüberschriften, Schulportal-Vorschau wie auf der Sitzungsseite und Dateien als Liste mit „Herunterladen“.

### Schüler:innen: Code-Eingabe, Hinweis „noch nicht begonnen“, bisherige Sitzungen (Nachtrag 50)
Startseite: dieselbe Folienbühne, die Karte heißt „Sitzung öffnen“ (Feld für den Code, Hinweis darunter, Hauptknopf); die Schritte lauten „Sitzungscode eingeben“ und „Fach und Klasse wählen (nur beim ersten Mal)“. Die Auswahl erscheint darunter als Karte „Wähle dein Fach und deine Klasse“ (Fokus auf die Überschrift). „Noch nicht begonnen“ (`.pending-box`): ruhige Karte mit grauer Kante links, Überschrift, Satz, Beginn fett, „Erneut prüfen“. Ganz unten in der Sitzung `details.card.unitsess`: Kopf „Bisherige Unterrichtssitzungen zu diesem Thema auf Unterricks“ mit der Zahl klein, darin eine Liste – Fragestellung groß (700), Datum und Länge klein (`--muted`), die geöffnete Sitzung auf Fachtönung mit „Diese Sitzung“ statt eines Links.

### Wortwolke und Textbündel (`.cloud`, `.collectbox`, `.collectresbox`, `.collectpane`, `.bm-collect`, `public/collectview.js`, Nachtrag 54)
Wortwolke: Begriffe zentriert in einer umbrechenden Reihe, fett (800), die Schriftgröße nach Rang der Häufigkeit (`--s`; gleich häufig = gleich groß), die Farben reihum aus Blau, Violett, Kupfer, Grün und Marke (`--cw0…4`); lange Begriffe brechen um, nie seitliches Schieben. Textbündel: Karten mit Fachkante links. Schüler:innen: Karte `.collectbox` auf Fachtönung mit der Fragestellung groß (800), Eingabefeld (≥ 48px) und Knopf in einer Zeile, darunter „Deine Einträge“ als Pillen bzw. Karten und der Zustand fett (offen, gesperrt, beendet). Ganz unten `.collectresbox`: je Wortwolke Frage und Wolke, je Textbündel ein aufklappbarer Kopf (≥ 48px, Winkel wie `.nfdetails`). Präsentationsansicht: dunkle Fläche `.collectpane` über der Folie mit Knöpfen (≥ 44px; gezeigt bzw. gesperrt als Klasse `on` in kräftigerem Blau); Beamer `.bm-collect` hell auf dunkel. Nachtrag 68: in `.collectpane` nach „Am Beamer zeigen“ der Knopf „Einträge für alle sichtbar machen“ / „Einträge auf den Schülergeräten verbergen“ (`.cp-all`, an = Klasse `on`); bei den Schüler:innen unter „Deine Begriffe“ der Kasten „Alle Begriffe“ bzw. „Alle Texte“ (`.collect-allbox`, gestaltet wie der „Zwischenstand“ der Umfrage; die Wolke wie ganz unten, am Handy kleiner). Die Anordnung der Wolke gilt nur für `ul.cloud` – das Eingabefeld trägt die Art als Klasse („collectbox cloud“) und wurde bis dahin wie eine Wolke gesetzt.

### Klassen & Unterrichtseinheiten (`.class-school`, `.class-old`, `.class-form`, `public/classes.js`, Umbau 3.H2)
**Übersicht:** im Kopfband rechts „Neue Klasse / neuer Kurs“. Je Schule eine Gruppe – h2 mit einem kleinen Folienstück in ihrer Farbe (`--tc`), darunter ein Raster ihrer Kacheln nach Jahrgang; eine leere Gruppe fehlt. „Frühere Schuljahre“ zugeklappt (`details.box.class-old`, je Schuljahr und Schule eine Überschrift in 1.08rem), zum Schluss die Karte „Zuletzt bearbeitet“ mit sechs Sitzungen beider Schulen (Fach-Schild, Titel, Klasse und Termin). **Formular** (`main.narrow`, `form.card.class-form`): zuerst die Schule, dann ihr Zweig; Auswahl mit Optionsfeldern und Kästchen, die ganze Beschriftung ist die Fläche (≥ 44px). Gibt es die Klasse schon, sagt das die Fehlerzeile über „Anlegen“ mit dem Link „Zur Klasse“. **Seite einer Klasse:** im Kopfband Fach und Klasse, darunter zwei Zeilen (Jahrgang, Schülerzahl, Schuljahr; dann die Termine) und rechts „Neue Unterrichtseinheit“. Links die Einheiten, rechts (360px) „Kurseinstellungen“, „Neue Unterrichtseinheit planen“ und zuletzt „Klasse löschen“ bzw. „Kurs löschen“; solange es Einheiten oder Sitzungen gibt, steht dort nur der Satz, warum es nicht geht.

### Einheiten einer Lerngruppe (`details.card.fold.unit-card`, `.kl-pick`, `public/unitgroup.js`, Nachtrag 57, Umbau 3.H2)
Zwei Teile mit h2: „Aktuell und geplant“ (nach Beginn, die laufende Einheit offen) und „Abgeschlossen“ (die jüngste zuerst, zugeklappt). Jede Einheit als aufklappbare Karte wie die Bereiche der Sitzungsseite; im Kopf der Titel als h3 (ohne Link) und ihre Abzeichen („aktuell“, „festgelegt“, „in Planung“ …), im geöffneten Teil Lernaufgabe, Zeitraum und die Sitzungen mit ihrer Nummer, unten klein „Einheit öffnen“. Abgeschlossenes trägt immer das Abzeichen „abgeschlossen“, Titel und Sitzungen stehen in `--muted` (`.unit-card.done`); in einer laufenden Einheit werden nur die vergangenen Sitzungen grau. Hat die Klasse nur eine Einheit, bleibt sie eine feste Karte mit dem Titel als Link, solange sie nicht abgeschlossen ist. Im Freigabe-Dialog steht über dem Namensfeld ein `fieldset.kl-pick` mit Optionsfeldern als ganze Zeilen (`label.checkrow`, ≥ 44px).

### Stundenplan (`.tt`, `public/coursecard.js`, Umbau 3.H2)
Derselbe Baustein im Formular, in den Rahmendaten einer Einheit und – bis eine Klasse zum ersten Mal Termine hat – in den Kurseinstellungen; die Felder eines Termins (`termFields`) nutzt auch die Seite „Stundenplan ändern“. Je Termin eine Zeile: Wochentag, Beginn, Dauer, „×“ (44px); was zusammengehört, bricht nicht um (`.tt-part`: Uhrzeit mit „Uhr,“, Dauer mit „Minuten“). Darunter „+ Termin pro Woche“ und das Kästchen „Es gibt A- und B-Wochen“; angehakt bekommt jede Zeile die Auswahl „jede Woche“, „nur A-Woche“, „nur B-Woche“. Ist noch nicht bekannt, welche Woche eine A-Woche ist, fragt ein Feld auf `--paper` mit 1px `--line-ui` danach (`.tt-ask`; keine Warnfarbe), sonst nennt ein Satz die laufende Woche. In Kacheln und Kopfbändern steht der Zusatz in Klammern hinter dem Termin: „Do 16:00 (nur A-Woche)“. Gelten im Zeitraum einer Einheit mehrere Stundenpläne, hat in den Rahmendaten jeder seine Zeilen (`.unit-state`, davor fett „bis So, 29.11.:“ bzw. „ab Mo, 30.11.:“); vergangene stehen nur als Text da.

### Stundenplan ab einem Datum ändern (`.tp-*`, `public/stundenplan.js`, `public/planpreview.js`, Umbau 3.H4)
- **Karte „Stundenplan“** (`.tp-card`), zweite Karte der Einstellungen: rechts oben der Hauptknopf „Stundenplan ändern“, darunter ein Satz und die Statuszeile mit dem Ergebnis der letzten Änderung, dann offene Hinweise (h3, `.ph-list`) und je Schule eine Liste mit Haarlinien – links die Klasse in 700, rechts ihre Termine von heute, darunter klein, was schon geplant ist („ab Mo, 01.02.2027: …“); unter 560px untereinander. Ein Termin bricht nie um. Gibt es A- und B-Wochen, steht über der Liste „Diese Woche ist eine A-Woche.“ mit „Ab einer Woche tauschen“.
- **Seite** (`main.narrow`): drei Karten mit nummerierter h2. 1. zwei Wahlflächen (`.fd-radio`) ohne Vorauswahl, bei „ab einem Datum“ das Datum darunter. 2. je Schule die Klassen (h4), je Termin eine Zeile: links der alte Termin, rechts die Auswahl „bleibt“, „wird zu …“, „entfällt“; bei „wird zu …“ stehen die Felder darunter, Entfallenes ist durchgestrichen und `--muted`. Darunter „+ Termin“, das Kästchen für A- und B-Wochen und als Ghost-Knopf „Klasse aus dem Stundenplan nehmen“ (dann steht dort, was geschieht, mit „Doch behalten“). „+ Klasse oder Kurs“ öffnet eine Auswahl bzw. das Formular einer neuen Klasse als aufklappbaren Teil. 3. „Vorschau anzeigen“. Alles geht ohne Maus; eine Meldung steht unter dem Feld, um das es geht, und der Fokus liegt darin. Hat eine Klasse zweimal denselben Tag und Beginn, ist das eine solche Meldung; Termine, die sich sonst überschneiden, sind nur ein Hinweis (`.notice.warn`). Ein zweiter nennt Klassen, deren Eingaben zum gewählten Datum nicht passen (`.tp-off`); dann bleibt die Seite nach dem Speichern der übrigen offen, und die Statuszeile der Vorschau sagt beides.
- **Vorschau** (`previewPane`, überall derselbe Ablauf): zuerst ein Satz in 700 mit dem Überblick (Statuszeile), dann die Tabelle „Klasse oder Kurs · bisher · ab …“ (tauscht eine Klasse zwei Termine, steht darunter klein ein Satz dazu) und je Einheit „Stunde · bisher · neu“ (am Handy gestapelt); was zu beachten ist, als `.warnc` darunter, „Ende der Einheit … verlängern“ als Kästchen. Knöpfe „Abbrechen“, „Nur speichern – Sitzungen bleiben“, Primärknopf „Speichern und Sitzungen verteilen (empfohlen)“, darüber ein Satz zu „Nur speichern“. Nach jeder weiteren Eingabe ist die Vorschau weg, und beide Knöpfe zum Speichern sind aus. „Sitzungen jetzt verschieben“ und „Ab einer Woche tauschen“ zeigen dieselbe Vorschau in einem breiten Dialog; die Knöpfe bleiben unten stehen (`.tp-foot`), bis 560 px Breite oder 620 px Höhe rollt stattdessen das ganze Fenster.
- **Ungespeichertes:** Beim Verlassen fragt ein Dialog „Seite verlassen?“ („Abbrechen“ / „Verlassen“ als `danger`; `guardLeave` in `public/app.js`), auch vor dem „Abmelden“ (`mayLeave`), beim Schließen des Fensters der Browser. Solange gespeichert wird, nimmt die Seite keine Eingabe an, und der Dialog sagt, dass es noch läuft; steht das Ergebnis fest, schließt er sich von selbst. Geht die Lehrkraft vorher, meldet ein Toast dort, wo sie dann ist, das Ergebnis. Bleibt die Antwort aus, sagt es eine Meldung über den Knöpfen: Die Schritte 1 und 2 sind blasser und gesperrt (`.tp-held`), und nur der schon gewählte Knopf geht noch einmal. Ebenso in den beiden Dialogen; schließt die Lehrkraft einen davon vorher, liest die Seite dahinter neu. Offene Rahmendaten einer Einheit bleiben dabei stehen, wenn sich die gespeicherten nicht geändert haben; ginge sonst etwas Ungespeichertes verloren, bleibt die Seite, wie sie ist, und ein Toast sagt, was zu tun ist. Steht fest, wie es ausging, rücken Meldung und Knopf bzw. die Statuszeile der neuen Vorschau ins Bild, und der Fokus geht dorthin; liegt er bei den Knöpfen oder im Dialog, bleibt er. Schreibt die Lehrkraft schon weiter, während neu gerechnet wird, bleibt er in ihrem Feld, nichts springt, und die Statuszeile sagt, dass nichts gespeichert wurde. Geht auch keine neue Vorschau, steht die Meldung unter „Vorschau anzeigen“.
- **Seite einer Klasse:** „Kurseinstellungen“ zeigen vorhandene Termine nur noch als Text, darunter „Stundenplan ändern“ (`btn small`, 44px) – bei einem Kurs aus einem vergangenen Schuljahr stattdessen der Satz, dass sich sein Stundenplan nicht mehr ändern lässt.

### Ausfall: Es wird immer gefragt (`.af-*`, `public/ausfall.js`, Umbau 3.H4)
Breiter Dialog, überall derselbe: „Stunde ausfallen lassen?“ (Grundschule), „Sitzung ausfallen lassen?“ (Gymnasium), „2 Sitzungen fallen aus“ (Rahmendaten). Zuerst, worum es geht (am Gymnasium der Hinweis auf die Selbstlern-Phase als `.notice`), dann als `fieldset` die Frage „Wie soll der Ausfall gespeichert werden?“ in 700 mit drei Wahlflächen (`.fd-radio`, 44px) untereinander, getrennt durch Haarlinien: „Verschieben“ (mit „(empfohlen)“, solange die Termine reichen), „Ohne Termin behalten“, „In den Papierkorb“. Unter jeder steht ihre Folge, mit dem Feld verknüpft (`aria-describedby`), beim Verschieben dazu die Tabelle „Stunde · bisher · neu“ (`.cancel-table`); was zu beachten ist, als `.warnc`. Nichts ist vorausgewählt, der Primärknopf „Speichern“ bleibt bis zur Wahl aus. Geht „Verschieben“ nicht, ist nur diese Fläche gesperrt, mit dem Grund darunter. Hat sich inzwischen etwas geändert, rechnet der Dialog neu und fragt noch einmal.

Knöpfe: in der Grundschule „Krankmeldung: Diese Stunde fällt aus“ in der Karte „Krankheit“, am Gymnasium „Diese Sitzung fällt aus …“ (`.sickbtn`) in der Karte „Ohne Lehrkraft“ unter dem Umbau zur Selbstlern-Phase. In der Vorschau eines neuen Stundenplans steht dieselbe Frage mit zwei Antworten je herausgenommener Klasse in einem Rahmen (`.tp-ask`); bis dahin sind beide Knöpfe zum Speichern aus, und ein Satz in 700 darüber sagt, weshalb (`.tp-need`).

### Einheiten, die überarbeitet werden müssen (`.planhints`, `.ph-item`, `public/planhints.js`, Umbau 3.H4)
Im Kasten für Hinweise direkt unter dem Kalender, nur wenn es offene Hinweise gibt (Ausfall, unterrichtsfreie Tage, neuer Stundenplan). h2 „2 Einheiten müssen überarbeitet werden“ mit rotem Warnsymbol, sonst ohne Rot. Je Einheit ein Eintrag mit Haarlinie: Klasse, Fach und Titel in 700, darunter dieselben Sätze wie im Kasten der Einheit (`.revisebox`, Text aus `reviseTexts`), rechts „Zur Einheit“ (44px). In den Einstellungen steht dieselbe Liste in der Karte „Stundenplan“.

### Startseite (Nachtrag 58, Umbau 3.H2)
Die Startseite trägt nur die Bausteine aus „Startseite der Lehrkraft“ (siehe oben); zu Klassen und Einheiten führt das Menü.

### Bisheriges Schuljahr sichern und löschen (`.card.dangerzone.yearcard`, `.yb-years`, `.yb-year`, `public/yearbackup.js`, Nachtrag 55)
Einstellungen, Karte direkt über „Unterricks zurücksetzen“ und gestaltet wie sie (`.card.dangerzone`: Rand in Rot gemischt, roter Streifen links, Überschrift in `--err`, Knopf `btn danger`); die beiden Ordner der ZIP-Datei als kurze Liste `.yb-dirs` mit fettem Ordnernamen, der lange Knopftext bricht am Handy um statt überzustehen, darunter die Statuszeile `.yb-status`. Dialoge: Schuljahr als `fieldset.yb-years` (Legende fett) mit Optionsfeldern als ganze Zeilen (`label.checkrow.yb-year`, ≥ 44px, Rahmen `--line-ui`, Hover `--surface-2`; gewählt auf Fachtönung `--fach-t` mit Kante `--fach-text`; ohne Wahl Kanten in `--err` und die Meldung `.yb-err` darunter); Passwort wie beim Zurücksetzen; Fortschritt `.progress`; letzte Bestätigung mit „Sicherung erneut herunterladen“ (`btn small`), Kästchen (`.checkrow`) und „Jetzt endgültig löschen“ (danger).

### Vergangene Sitzungen (`.item.past`, `.wk-ev.past`, Nachtrag 49)
Grau statt Fachfarbe (Fläche `--surface-2`, Schrift `--muted`, Fachstreifen grau), weiterhin Links mit Fokusring; im Kalender graue Blöcke, im Leupold-Schema graue Nummern (`.lp-s.past`).

## Do's and Don'ts

### Do:
- **Do:** Setze das Fach über `pageHead({ fach })` bzw. `setFach()` und färbe Bausteine nur mit `--fach`, `--fach-t` und `--fach-text`.
- **Do:** Beginne jede Seite mit dem Kopfband aus `pageHead()` – Brotkrumen, Titel, Chips; in der Sitzung steht „Stunde n von m“ als weißer Chip vorn.
- **Do:** Stelle den Hauptweg (Markerfolie) an den Anfang der Hauptspalte und den Sitzungscode an den Anfang der Seitenleiste.
- **Do:** Trenne Listen in Karten mit Haarlinien (1px `--line`) und beginne Zeilen gemischter Listen mit dem Fach-Schild `.ftag` samt Text.
- **Do:** Markiere den Zwischenstopp mit Reiter und Abdeckblatt (3px rote Oberkante, Schatten nach oben); der Inhalt darunter bleibt lesbar.
- **Do:** Schreibe Warnungen in Tinte mit Warnsymbol (`.warnc`, `.notice.warn`) und Zustände mit `stateLine()`.
- **Do:** Nimm Symbole aus `ICONS` über `icon()` – 24er-Raster, Strich 2, runde Enden, `currentColor`.
- **Do:** Halte Bedienelemente mindestens 44px hoch (Klassenknöpfe 48px, große Knöpfe 54px).
- **Do:** Bewege nur mit `--ease` (`cubic-bezier(.16, 1, .3, 1)`, für den Folienstift `cubic-bezier(.22, .9, .36, 1)`) und nur als eine der Bewegungen im Abschnitt „Bewegung“ (Folien auflegen, Folie auflegen, Folie wechseln, Karten legen sich auf, Aufdecken, Rückmeldung); bei `prefers-reduced-motion: reduce` steht alles still.
- **Do:** Zeige das Live-Fenster ruhend hell und kompakt; die dunkle Projektionsfläche erscheint erst, wenn eine Folie läuft.
- **Do:** Prüfe jedes neue Textpaar auf mindestens 4,5:1 – hell und dunkel.

### Don't:
- **Don't:** Volles Gelb außerhalb der Hauptweg-Karte – kein gelber Knopf, Zähler oder Chip (der Folienstift im Folien-U und der Markerstrich der Startseite sind Schrift, keine Bedienelemente). (Seit dem 10.11.2026 ist auch der Präsentations-Knopf neutral und der Zähler an den Klassenknöpfen in der Fachfarbe.)
- **Don't:** Rot für etwas anderes als Zwischenstopp, Live und Fehler (Ausnahme: die ausdrücklich gewünschten roten Hinweise `.alarm`); Grün für etwas, das nicht erledigt oder gespeichert ist (Ausnahmen auf Wunsch der Lehrkraft: der Knopf „Unterricht starten“, Nachtrag 61, und im Kalender die Kennfarbe der Grundschule, Umbau 3.H5).
- **Don't:** Eine Warnfarbe einführen – kein Ocker, kein Orange. (Einzige Ausnahme, auf Wunsch der Lehrkraft: Orange als Kennfarbe der Druckaufträge – Feld der Startseite und Drucker-Knopf je Tag – nie als Warnung und nirgends sonst.)
- **Don't:** Graue Lernplattform-Karten mit einem einzigen Blau – jede Seite trägt ihr Fach bzw. die Marke flächig im Kopfband.
- **Don't:** Ein Fach nur durch Farbe kennzeichnen.
- **Don't:** Verläufe, Leuchten oder harte Versatzschatten; `linear-gradient(var(--fach) 0 0)` im Kopfband ist nur ein einfarbiger Kniff für die randlose Fläche.
- **Don't:** Farbige Seitenbalken an Karten; die einzige farbige Kante ist die rote Oberkante des Abdeckblatts.
- **Don't:** Unicode-Zeichen als Symbole – auch der Präsentationsmodus nutzt `icon("left")`/`icon("right")`.
- **Don't:** Eine zweite Schrift, Überzeilen (Kicker) über Überschriften oder gesperrte Großbuchstaben außerhalb von Codes.
- **Don't:** Die Bandfolie im Dunkelmodus über die Bandkante hängen lassen.
- **Don't:** Die älteren Aliase `--brand`, `--brand-2`, `--accent` und `--focus` für neue Bausteine; sie heißen `--fach`, `--fach-text`, `--gelb` und `--fach-text`.
- **Don't:** Schulnamen, Schullogos oder Schulfarben; nichts von außen laden – keine fremden Schriften, Skripte oder Bilder.
- **Don't:** Gestaltungsmittel des Escape-Rooms (`.er-*`) in die Plattform übernehmen.
- **Don't:** Video-Hintergründe, Glas-Effekte (`backdrop-filter`), Mausparallaxe, Lichtkegel, Laufschrift, weiches Scrollen oder an das Scrollen gekoppelte Animationen; keine Bewegung in Präsentation, Beamer und Live-Fenster.
