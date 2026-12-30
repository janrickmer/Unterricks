# Abnahme-Checklisten

Je Abschnitt eine Datei `<n>.md` (z. B. `3.md`). Die Klärungsrunde des Abschnitts (`<n>.H1`) schreibt sie zusammen mit den
Paketdateien. Teil A arbeitet die Lehrkraft am Testserver im Browser ab, danach folgt die Freigabe-Sitzung `<n>.F`. Was über
den Konnektor läuft, steht in Teil B; ihn prüft sie nach der Freigabe auf unterricks.de.

Jeder Punkt ist ohne Vorwissen prüfbar und besteht aus:

- **Wo:** Adresse am Testserver und Klickweg.
- **Was tun:** ein bis drei Schritte, bei „Ihr Schritt“ auch mehr.
- **Erwartet:** was dann zu sehen ist (auch: am iPad, im Dunkelmodus, wenn es darauf ankommt).
- **Paket:** Kennung des Pakets, das den Punkt gebaut hat.

## Für die Chrome-Erweiterung schreiben

Viele Punkte lässt die Lehrkraft von der Claude-Erweiterung in Chrome abarbeiten. Deren Prompt setzt Grenzen, und jede
Checkliste muss dazu passen (Vorgabe der Lehrkraft, 3.H1):

- Die Erweiterung gibt keine Passwörter und keine Schlüssel ein, löscht nichts, ändert keine Einstellungen und notiert keine
  Codes, Links oder Namen von Schüler:innen. Sie macht nur die Eingaben, die in der Liste stehen.
- Der erste Punkt jeder Liste prüft auf der Statusseite, ob die Testkopie auf test.unterricks.de noch da ist (Muster:
  `3.md`, Punkt 1).
- Weicht ein Punkt davon ab oder braucht er ein anderes Gerät, den Konnektor oder das Urteil der Lehrkraft, steht „Ihr
  Schritt“ in seiner Überschrift und hinter dem Paket. Die Erweiterung trägt dort nur „mache ich selbst“ ein.
- „Ihr Schritt“-Punkte, auf denen andere aufbauen, stehen vor diesen; der abhängige Punkt sagt, was ohne sie gilt („unklar“
  eintragen). So kommt die Erweiterung nie ins Stocken.
- Jeder andere Punkt nennt genau, was einzugeben ist (erfundene Testdaten), und endet mit etwas Sichtbarem, zu dem man
  „bestanden“, „nicht bestanden“ oder „unklar“ sagen kann.
- Was über den Konnektor läuft, wird nie am Testserver geprüft (ZIELBILD 6), sondern nach der Freigabe auf unterricks.de –
  in einem eigenen Teil der Liste, der ganz „Ihr Schritt“ ist.
- Die Klärungsrunde nennt alle „Ihr Schritt“-Punkte in ihrer Abschlussnachricht. Ob die Erweiterung für einzelne eine
  Ausnahme bekommt, entscheidet die Lehrkraft im Prompt der Abnahme – nie für Passwörter und Schlüssel und nie dafür,
  Codes, Links oder Namen von Schüler:innen zu notieren.

## Danach

Fällt ein Punkt durch, schreibt die Lehrkraft dazu, was sie stattdessen gesehen hat. Wie es weitergeht, hängt davon ab, wann
er durchfällt (Vorgabe der Lehrkraft, 4.H1):

- **Vor der Freigabe (Teil A):** Der Punkt wird zuerst behoben, als Nacharbeit im Paket, das er nennt. Dann prüft die
  Lehrkraft ihn am Testserver noch einmal. Erst wenn er bestanden ist, folgt die Freigabe-Sitzung. Sie baut nichts nach.
- **Nach der Freigabe (Teil B, Konnektor):** Der Punkt wird ebenso behoben. Die Korrektur geht mit einer weiteren Freigabe
  der Lehrkraft live, und sie prüft den Punkt auf unterricks.de noch einmal.
- **„Unklar“** hält die Freigabe auf, außer die Checkliste nimmt den Punkt ausdrücklich davon aus.
