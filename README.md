# Unterricks

Digitale Unterrichtsplattform für Politik und Wirtschaft, Evangelische Religion und Ethik: Unterrichtssitzungen mit KI planen,
Schulportal-Eintrag erzeugen, Prompts für Claude, Material in zwei getrennten Bereichen, Live-Präsentation auf den Geräten der
Schüler:innen, Feibeitsblätter direkt anlegen und Abgaben einsehen – plus Connector, mit dem Claude (Pro-Abo) in claude.ai
direkt mit den Sitzungen arbeitet. Für den Unterricht an einer **Grundschule** gibt es einen eigenen Bereich: Kurse der Jahrgänge
1–4, Verlaufspläne mit gelb markierten PDF-Dateien, Bildkarten, eine Elternansicht über einen geheimen Link und das Verschieben der
Stunden bei Krankheit (siehe [Grundschule](#grundschule)).

**Architektur, Prüfergebnis zur Claude-Integration, Kosten und Grenzen:** [docs/ARCHITEKTUR.md](docs/ARCHITEKTUR.md) ·
**Gestaltung („Folie & Aufdecken“):** [DESIGN.md](DESIGN.md)

## Einrichtung (einmalig, ca. 15 Minuten)

1. **Cloudflare-Konto** (dasselbe wie für Feibeitsblatt): Im Dashboard **R2 Object Storage** einmal aktivieren
   (Plan wählen; kostenlos bis 10 GB/Monat, Cloudflare verlangt dafür ein hinterlegtes Zahlungsmittel).
2. **API-Token** anlegen (Dashboard → Mein Profil → API-Tokens): Vorlage *„Cloudflare Workers bearbeiten“* und zusätzlich
   *Konto → D1 → Bearbeiten* – wie beim Feibeitsblatt. Fehlt in der Vorlage *Workers R2 Storage: Bearbeiten*, bitte ergänzen.
   Das vorhandene Feibeitsblatt-Token funktioniert, wenn es diese Rechte hat. Scheitert der Deploy an der Bindung `BROWSER`
   (PDF-Druck mit Cloudflare Browser Run), dem Token zusätzlich *Konto → Browser Rendering → Bearbeiten* geben.
3. Im GitHub-Repository unter *Settings → Secrets and variables → Actions* anlegen:
   - `CLOUDFLARE_API_TOKEN` (Pflicht), `CLOUDFLARE_ACCOUNT_ID` (optional),
   - `SETUP_CODE` (empfohlen: ein beliebiger Code, der die Ersteinrichtung des Lehrkraft-Zugangs schützt).
4. Auf `main` bzw. den Arbeitsbranch `ccr-a0b9567a-04ain7` pushen (jeder Push veröffentlicht automatisch, sobald die
   Unit-Tests grün sind) oder den Workflow **Deploy** von Hand starten (*Actions → Deploy → Run workflow*). Er legt Datenbank und Dateiablage in der EU an,
   veröffentlicht den Worker und erzeugt `SETTINGS_SECRET`. Am Ende steht die Adresse im Protokoll
   (`https://unterricks.<subdomain>.workers.dev`). Außerdem trägt er für die Dateiablage eine **Lebenszyklus-Regel** ein
   (`podcast-sicherheitsnetz`: Dateien unter `podcast/` verfallen nach 90 Tagen) – ein Sicherheitsnetz für Podcasts, die das Aufräumen von
   Unterricks einmal nicht erwischt. Fehlt dem Token das Recht dafür, meldet der Workflow nur eine Warnung (der Deploy läuft weiter);
   die Regel lässt sich dann im Dashboard unter *R2 → unterricks-files → Settings → Object lifecycle rules* von Hand anlegen.
5. Seite öffnen → unten **„Lehrkräfte“** → Benutzername und Passwort festlegen (einmalig).
6. **Einstellungen → Claude-Connector:** Adresse erzeugen und in claude.ai als benutzerdefinierten Connector eintragen. Beim
   ersten Einsatz in einem Chat fragt claude.ai, ob der Connector verbunden werden und zugreifen darf – erlauben.
7. **Einstellungen → KI-Modelle (Backup):** einen kostenlosen Groq-Schlüssel eintragen. Reihenfolge beim Planen:
   **1. Claude** (Pro-Abo, Connector) → **2. Groq** im Chat der Plattform, wenn das Claude-Kontingent erschöpft ist →
   **3. Cloudflare Workers AI** automatisch, wenn auch das Groq-Kontingent erschöpft ist oder Groq nicht antwortet. Weitere
   Anbieter (Gemini, Cerebras, OpenRouter) lassen sich als Ausweichmodelle ergänzen.

8. **Optional – eigene Adresse `https://unterricks.janrickmer.de` über GitHub Pages** (der Server bleibt der Worker):
   1. DNS: `CNAME unterricks → janrickmer.github.io` (bei Strato bereits eingetragen). Falls noch nicht geschehen, die Domain
      `janrickmer.de` in den GitHub-Kontoeinstellungen unter *Pages → Verified domains* bestätigen (TXT-Eintrag bei Strato) –
      das schützt die Subdomains davor, dass ein fremdes Repository sie übernimmt.
   2. Im Repository *Settings → Pages → Build and deployment → Source* auf **„GitHub Actions“** stellen, unter *Custom domain*
      `unterricks.janrickmer.de` eintragen und speichern; sobald der DNS-Check grün ist, **„Enforce HTTPS“** einschalten.
   3. Den Workflow **Deploy** starten: Nach dem Worker baut der Job „Oberfläche auf GitHub Pages veröffentlichen“ die Seite mit
      der Worker-Adresse (`dist-pages/`) und veröffentlicht sie. Ist Pages nicht eingerichtet, gibt er nur einen Hinweis aus.
   Die Worker-Adresse funktioniert weiter. Anfragen von der Pages-Seite erlaubt der Worker nur für die Adressen in
   `PAGES_ORIGINS` (`wrangler.jsonc`). Der Connector für claude.ai bleibt die Worker-Adresse. **Datenschutz:** Beim Laden der
   Seite über GitHub Pages erhält GitHub, Inc. (USA) die IP-Adresse der Besucher:innen – Unterricks hat bisher keinen eigenen
   Datenschutzhinweis; das sollte vor dem Einsatz mit Schüler:innen ergänzt werden.

Feibeitsblatt braucht keine Änderung. Die Adressen stehen in `wrangler.jsonc` (`FEIBEITSBLATT_API`, `FEIBEITSBLATT_URL`) und in
`public/_headers` (CSP, `connect-src`). Eingebettet werden darf nur der Videoplayer von `https://www.youtube-nocookie.com` (CSP `frame-src`,
gleich in `public/_headers`, im Worker und – für GitHub Pages – in `scripts/build.mjs`; ein Unit-Test vergleicht alle drei).

## Bedienung in Kürze

* **Schüler:innen:** Seite öffnen → Sitzungscode eingeben → beim ersten Mal auf diesem Gerät Fach und Klasse wählen (danach merkt
  sich das Gerät die Auswahl und jede geöffnete Sitzung). Ein Passwort gibt es nicht mehr, ebenso keine Abmeldung nach 90 Minuten
  (Nachtrag 50). Jede Sitzung hat außerdem einen **Schüler-Link** (`https://unterricks.janrickmer.de/#/schueler/code/<CODE>` – im
  Schulportal-Eintrag und als QR-Code auf der Codefolie der Präsentation): Er öffnet die Sitzung direkt, ohne Code und ohne Auswahl.
  **Freigeschaltet wird eine Sitzung erst zu ihrem Beginn laut Kalender** (Datum und Uhrzeit der Sitzung); ohne eingetragenen Beginn
  bleibt sie gesperrt. Vorher steht dort „Die Unterrichtssitzung, zu der dieser Link gehört, wurde noch nicht gestartet …“ mit dem
  Beginn – die Seite öffnet sich zur Zeit von selbst. Ganz unten in der Sitzung klappt „Bisherige Unterrichtssitzungen zu diesem Thema
  auf Unterricks“ die schon begonnenen Sitzungen derselben Einheit dieser Lerngruppe auf (Fragestellung groß, Datum und Länge klein,
  die gerade geöffnete hervorgehoben).
  In Ev. Religion und Ethik wählen sie ebenfalls ihre eigene Klasse – die Plattform ordnet sie dem Kurs ihres Jahrgangs zu.
  Oben läuft die Live-Präsentation, darunter Material (Download, z. B. für GoodNotes) und Feibeitsblätter – Material mit eigener
  Materialfolie erscheint erst, wenn die Lehrkraft diese Folie live zeigt.
  Unter dem Feld für den Sitzungscode steht immer, wo es ihn gibt: Die Lehrkraft zeigt ihn zu Beginn der Stunde, und er steht im
  Schulportal im Feld „Hausaufgabe“. Hat eine spätere Sitzung des Kurses schon begonnen (laut Datum und Beginn – oder ihre
  Live-Präsentation läuft an ihrem Tag schon), steht in der älteren Sitzung ganz oben ein roter Hinweis „Das ist nicht die aktuellste
  Sitzung“ mit dem Knopf „Aktuellste Sitzung laden“ (führt zur Eingabe des Sitzungscodes). Ohne Neuladen erscheint er zum geplanten
  Beginn, beim Aufwachen des Geräts und – startet die Lehrkraft die Präsentation früher – in der halben Stunde vor dem Beginn
  spätestens nach einer Minute, solange die Seite offen ist. Eine Präsentation, die die Lehrkraft an einem früheren Tag nur angesehen
  und mit „Schließen“ offen gelassen hat, zählt nicht.
* **Lehrkraft:** Einmalig unter **Planungsgrundlagen** je Fach Schulcurriculum, Kerncurriculum Sekundarstufe I (Jahrgänge 5–10),
  KCGO, E-Phasen-Curriculum und Abiturerlass (je Q-Kurs; bei Ev. Religion auch das Schulcurriculum der Grundschule, Jahrgänge 1–4) als
  PDF hochladen und die Fach-Einstellungen
  prüfen. Jede Planungsgrundlage lässt sich aus der Planung heraus in einem neuen Tab öffnen (Original-PDF; ältere ohne PDF als Text,
  bis Sie mit „Original-PDF hinzufügen“ dieselbe Datei nachreichen). Dann: Menü **„Klassen &
  Unterrichtseinheiten“** → **„Neue Klasse / neuer Kurs“** (Schule, Fach, Jahrgang, Klasse, Stundenplan – auf Wunsch mit A- und B-Wochen –
  und Schülerzahl; später auf der Seite der Klasse unter **Kurseinstellungen** änderbar – neue Einheiten übernehmen den Stundenplan, Claude
  nimmt die Schülerzahl als Zahl der Ausdrucke) → **Neue Unterrichtseinheit planen**
  (Rahmendaten → „Einheit mit Claude planen“ → Leupold-Schema und Tabelle prüfen → „Einheit festlegen und Sitzungen anlegen“) →
  Sitzung öffnen → **„Stunde mit Claude planen“** (Prompt kopieren, in claude.ai mit dem Connector einfügen; Claude speichert
  Schulportal-Eintrag, Hausaufgabe, Materialien und Feibeitsblatt-Entwurf auf Wunsch direkt in der Sitzung – beim Zurückkehren
  erscheinen sie) → Schulportal-Eintrag prüfen und kopieren → „Prompt für die Präsentation kopieren“ (daneben steht klein der Link
  **„claude.ai öffnen“**, der claude.ai in einem neuen Tab öffnet – Prompt kopieren und gleich dort einfügen, Nachtrag 61) → in claude.ai einfügen →
  die von Claude erzeugte **PDF** hochladen (Claude liefert nur die PDF, keine PowerPoint-Datei; die Präsentation ist zeitlos –
  ohne Datum, Klasse und Sitzungscode, Hausaufgabe „bis zur nächsten Unterrichtssitzung“ –, damit sie in ein paar Jahren in einer
  anderen Klasse desselben Jahrgangs wieder passt; Folie 1 ist eine gestaltete Titelfolie) → im Unterricht „Ich bin im Unterricht und
  starte die Präsentation für alle.“ Vor Folie 1 zeigt Unterricks dann automatisch die **Codefolie** – dieselbe wie „Für den Beamer
  zeigen“, mit dem Sitzungscode und dem QR-Code der **aktuellen** Sitzung – am Beamer und live auf den iPads. Wo die Präsentation den
  Code noch einmal zeigen soll, setzt Claude eine **Unterricks-Codefolie** (eine Folie mit der Zeile „Unterricks-Codefolie: …“); jede
  Materialfolie mit Material aus Unterricks ist eine – mit der Aufforderung und dem Titel des Materials, z. B. dem Namen des
  Feibeitsblatts, als Überschrift über Code und QR-Code (ausgedrucktes Material und Jahrgang 5/6 ohne iPads: gewöhnliche Folie mit
  „(auf Papier)“). Unterricks erkennt diese Folien beim Hochladen (die Meldung nennt sie, im Folienstreifen tragen sie „Code“) und
  zeigt im Unterricht an ihrer Stelle die Codefolie. „Sitzungscode zeigen“ (Taste C) blendet sie jederzeit ein (am Beamer; die Schüler:innen sehen
  dabei weiter die Folie – Nachtrag 73). Im Präsentationsmodus
  sehen Sie groß die aktuelle Folie und daneben kleiner die **nächste** („Als Nächstes“; hochkant darunter). „Vorschau“ (Taste V)
  blendet sie aus und ein – Unterricks merkt sich die Wahl. Ist der Bildschirm auf den Beamer **gespiegelt**, sieht die Klasse die
  Vorschau mit: Blenden Sie sie dann aus, oder richten Sie den Beamer als **erweiterten Bildschirm** ein und öffnen Sie
  „Beamerfenster öffnen“. Das ist ein zweites Fenster nur mit der aktuellen Folie. Sie ziehen es auf den Beamer und klicken dort auf
  „Vollbild“; in Chrome und Edge geht das direkt über „Vollbild auf dem Beamer“. Gesteuert wird weiter im Präsentationsfenster, Pfeiltasten und
  Presenter wirken auch im Beamerfenster. Ein offenes Beamerfenster übernimmt jede neu gestartete Präsentation von selbst.
  **Beamer über ein zweites Gerät – z. B. Schul-iPad an Apple TV:** Ein iPad spiegelt per AirPlay immer den ganzen Bildschirm. Damit die
  Klasse trotzdem nur die aktuelle Folie sieht, öffnen Sie auf einem zweiten Gerät am Beamer (ein Schul-iPad, das an Apple TV spiegelt, oder
  ein PC bzw. Laptop am Beamer) `unterricks.janrickmer.de/#/beamer` – am besten als Lesezeichen bzw. auf dem Home-Bildschirm; auf der
  Startseite steht unten „Dieses Gerät als Beamer verwenden“. Das Gerät zeigt groß einen sechsstelligen **Beamer-Code** (10 Minuten
  gültig, danach erscheint von selbst ein neuer; beim Neuladen bleibt er stehen; hat zwei Stunden lang niemand einen Code eingegeben oder das Gerät berührt, holt es keinen
  neuen mehr – dann dort auf „Neuen Beamer-Code anzeigen“ tippen). In der Präsentation auf Ihrem iPad tippen Sie auf **„Beamer verbinden“** (auf allen
  Geräten, auch auf dem iPad) und geben den Code ein – das Feld öffnet sich in der Präsentation, das Vollbild bleibt. Spiegeln Sie Ihr
  iPad dann nicht. Nach etwa 2 Sekunden zeigt das Gerät am Beamer nur die aktuelle Folie (bzw. die Codefolie); Ihr iPad zeigt weiter die
  aktuelle und die nächste Folie und steuert, der Knopf heißt dann „Beamer verbunden“. Tasten und ein Presenter wirken nur auf Ihrem
  Gerät, nicht am Beamergerät. Die Kopplung gilt für diese Sitzung bis zu 6 Stunden, auch nach dem Neuladen des Beamergeräts; „Beamer
  verbunden“ → **„Beamer trennen“** löst sie (der Beamer zeigt dann „Getrennt“ und einen neuen Code). Nach „Präsentation für alle beenden“
  zeigt der Beamer „Die Präsentation ist beendet.“ und einen neuen Code für die nächste Stunde in diesem Raum; startet dieselbe Sitzung
  erneut, zeigt er sie wieder, ein Code aus einer anderen Sitzung holt ihn dorthin. Grenzen: Ein spiegelndes iPad behält sein
  Seitenverhältnis (Ränder am Beamer). Am Beamer-iPad die **„Automatische Sperre“** (Einstellungen → Anzeige & Helligkeit) auf „Nie“
  stellen – Unterricks hält den Bildschirm wach, wo der Browser das erlaubt; sperrt sich das iPad trotzdem, bricht AirPlay ab. Das
  Beamergerät braucht keine Anmeldung, zeigt nur, was auch die Schüler:innen live sehen (die nächste Folie lädt es nur unsichtbar vor), und zählt nicht als Schüler:in.
  **Timer für Arbeitsaufträge:** Im Präsentationsmodus öffnet **„Timer“** (Stoppuhr in der Leiste, am Laptop auch Taste T) ein Feld in der
  Präsentation – das Vollbild bleibt: Dauer wählen (1, 2, 3, 5, 10, 15 oder 20 Minuten oder eigene Minuten von 1 bis 120) und „Timer starten“.
  Der Timer steht dann **oben über der Präsentation**: live auf den iPads der Schüler:innen, im Beamerfenster, am Beamergerät und bei Ihnen über
  der großen aktuellen Folie (nicht über der Vorschau) – die Folie rückt darunter, nichts wird verdeckt. Er zeigt „Noch 4:12“ mit einem schmalen
  Balken, in der **letzten Minute orange**; ist die Zeit um, wird er **rot** und zeigt „Die Zeit ist um!“, bis Sie ihn schließen – ohne Ton,
  ohne Beschriftung. Während er läuft, zeigt der Knopf die Restzeit (am iPad hochkant nur die Stoppuhr in der Farbe des Timers, damit die Leiste
  nicht höher wird) und öffnet „Pause“/„Weiter“, „+1 Min“, „+5 Min“ (insgesamt höchstens 180 Minuten) und „Timer beenden“; nach Ablauf „+1 Min“,
  „+5 Min“ (der Timer beginnt dann mit dieser Zeit neu) und „Timer schließen“. Folienwechsel, „Sitzungscode zeigen“ und „Schließen“ des
  Präsentationsfensters lassen ihn weiterlaufen, „Präsentation für alle beenden“ beendet ihn. Die Restzeit rechnet der Server – falsch gehende
  Uhren der iPads spielen keine Rolle.
  **YouTube-Videos in der Präsentation (Videofolien):** Steht im Schulportal-Eintrag (in einer Phase) oder bei den Links der Sitzung ein
  YouTube-Video, nennt der Präsentations-Prompt es Claude mit der Phase, dem Link und – falls angegeben, z. B. „(1:30–4:05)“ hinter dem Link oder
  `?t=90` im Link – dem Ausschnitt und beschreibt genau die **Videofolie**: oben „Video: <Titel>“, darunter der Link (auch anklickbar), bei einem
  Ausschnitt „Ausschnitt: 1:30–4:05“, ein schlichtes Abspielsymbol und eine **unsichtbare Zeile**
  `Unterricks-Video: https://www.youtube.com/watch?v=… | Start: 1:30 | Ende: 4:05 | Titel: …`, an der Unterricks die Folie beim Hochladen
  erkennt (die Meldung nennt die Videofolien). Unter **„Videofolien“** in der Präsentationskarte prüfen und ändern Sie sie (Folie, Link, Start,
  Ende, Titel) oder legen sie selbst fest – auch für eigene PDFs ohne die Zeile; „Videofolien aus der PDF übernehmen“ macht das rückgängig.
  Im Unterricht steht auf einer Videofolie unter der Folie ein Feld mit Titel, Ausschnitt und den Knöpfen „Video abspielen“ bzw. „Pause“,
  „−10 s“, „+10 s“, „Von vorn“, „Video schließen“ und „Auf YouTube öffnen“. **„Weiter“** (→, Leertaste, Presenter, Tippen rechts) startet auf
  einer Videofolie zuerst das Video, ein weiteres „Weiter“ geht zur nächsten Folie. Wo das Video spielt, entscheidet Unterricks: an einem
  **verbundenen Beamergerät** („Beamer verbinden“, über den Server), sonst in einem **verbundenen Beamerfenster**, sonst **in der Präsentation
  selbst** (iPad bzw. Laptop gespiegelt) – nie doppelt. Das Feld sagt, wo, und meldet „Spielt am Beamer.“, „Pausiert.“, „Ausschnitt zu Ende.“
  (das Ende des Ausschnitts hält Unterricks selbst ein). Verliert der Beamer nur kurz die Verbindung (WLAN), läuft das Video dort weiter;
  „Beamer trennen“ beendet es sofort. Mit mehreren Beamern gibt nur der erste den Ton. Tippen Sie ins Video, steuern Pfeiltasten und Presenter
  danach trotzdem die Präsentation.
  Verlangt der Browser am Beamer für den Ton erst eine Bedienung an diesem Gerät (z. B. am iPad, das an Apple TV spiegelt), sagt das Feld es,
  und am Beamer steht „Video abspielen“ – einmal dort tippen bzw. direkt auf das Video. Lässt YouTube das Einbetten eines Videos nicht zu, sagt
  das Feld auch das; dann hilft „Auf YouTube öffnen“. Die **Schüler:innen** sehen live nur die Folie (mit Titel und Link) – auf ihren Geräten
  lädt nichts von YouTube; nach der Stunde steht im Folienfenster unter der Videofolie „Video auf YouTube ansehen: „…““ (öffnet YouTube in
  einem neuen Tab). Eingebettet wird nur der Player von youtube-nocookie.com, und erst, wenn Sie das Video abspielen: Google erhält dabei die
  IP-Adresse des Geräts, auf dem es spielt (Beamergerät, Beamerfenster bzw. Ihr Gerät), nie die der Schüler:innen. Grenzen: abgespielt mit
  einem echten YouTube-Video ließ es sich in der Testumgebung nicht (dort gibt es keine Videowiedergabe) – geprüft sind das Steuerprotokoll des
  Players und alle Abläufe mit einer Attrappe; bitte einmal am Schul-iPad und am Beamer ausprobieren.
  **Notizen zu den Folien (nur für Sie):** Der Präsentations-Prompt bittet Claude, zu jeder Folie Stichpunkte für Sie zu schreiben – **zuerst
  immer eine klare Anweisung, was Sie jetzt tun** („Lehrkraft: Erklärt kurz, was Martin Luther am Ablasshandel kritisiert hat.“ oder „Lehrkraft:
  Startet die Partnerarbeit (10 Min.) und geht herum.“; was Sie mit der Codefolie vor Folie 1 tun, steht als erster Satz der Anweisung zu
  Folie 1), danach die Hintergründe (was Sie sagen oder fragen, Impulse, erwartete Antworten, Zeit). Diese Anweisung ist hervorgehoben: in der
  Präsentationsansicht „Lehrkraft:“ fett in Orange – an der Codefolie vor Folie 1, mit der jede Stunde beginnt, steht schon die Anweisung aus
  Folie 1 –, in der „Präsentation mit Anmerkungen“ der ganze Stichpunkt fett, in der PowerPoint-Datei (geteilte Einheit, Ordner „Alle
  Unterlagen dieser Sitzung“) „Lehrkraft:“ fett; im Notizfeld der Sitzung ist sie die erste Zeile (eine Zeile, die Sie selbst mit „Lehrkraft:“
  beginnen, wird ebenso hervorgehoben; schreibt Claude „**Lehrkraft:**“, entfernt Unterricks die Sternchen). Eine „Präsentation mit
  Anmerkungen“ aus der Zeit vor dieser Hervorhebung bekommt den Fettdruck erst, wenn Sie die Präsentation neu hochladen oder „Notizen
  speichern“. In der geteilten Einheit stehen die Notizen wörtlich – auch der Satz zur Unterricks-Codefolie bei Folie 1, den Kolleg:innen ohne
  Unterricks überspringen können. Wie alle Notizen gehört die Anweisung laut Prompt nie auf
  die Folien – auch nicht unsichtbar –, sondern nur in den **unsichtbaren Dateianhang** der PDF
  (`unterricks-notizen.json`); kann Claude keine Datei einbetten, steht der Block im Chat und Sie fügen ihn in Unterricks ein. Beim Hochladen
  übernimmt Unterricks die Notizen („Notizen zu n Folien übernommen“). In der Präsentationsansicht erscheinen sie als Stichpunkte **unter der
  großen aktuellen Folie** – aber **nur, wenn das Beamerbild getrennt läuft**: mit verbundenem Beamerfenster (erweiterter Bildschirm) oder
  Beamergerät („Beamer verbinden“). Ein einzeln gespiegeltes iPad (z. B. per AirPlay an Apple TV) oder ein gespiegelter Laptop zeigt sie
  nie – sonst sähe die Klasse sie mit; dort bleibt alles, wie es war (Folie und Vorschau), und die Leiste sagt kurz, wann Notizen erscheinen.
  Auch ein Beamerfenster zählt nur, solange es zu sehen ist und – in Chrome und Edge – ein zweiter Bildschirm erkannt ist (ein Beamerfenster auf
  demselben, gespiegelten Bildschirm oder ein zweiter Tab am iPad ist kein getrenntes Beamerbild).
  „Vorschau“ (Taste V) blendet Vorschau und Notizen gemeinsam aus. Ein eigener Knopf am iPad, der nur die Folien an Apple TV schickt, ist
  nicht zuverlässig möglich (AirPlay spiegelt) – deshalb gibt es zusätzlich unter **„Material nur für die Lehrkraft“** die **„Präsentation
  mit Anmerkungen – <Titel>.pdf“**: jede Folie, dahinter eine Anmerkungsfolie mit ihren Notizen (z. B. zum Ausdrucken neben dem iPad). In der
  Präsentationskarte der Sitzung zeigt **„Notizen ansehen und bearbeiten“** je Folie das Vorschaubild und ein Textfeld (ein Stichpunkt je
  Zeile); „Notizen speichern“ (mit Versionsschutz) erneuert die Anmerkungs-PDF, die PDF der Präsentation bleibt unverändert. Grenzen: je Folie
  höchstens 12 Stichpunkte mit je 300 Zeichen – was darüber hinausgeht, kürzt Unterricks beim Speichern und sagt es vorher am Feld und danach in
  der Meldung; in der Anmerkungs-PDF erscheinen Zeichen, die die Standardschrift nicht kennt (z. B. Emojis oder griechische Buchstaben), als „?“.
  Eine neu hochgeladene PDF ersetzt mit der alten Präsentation auch deren Notizen (es gelten die der neuen PDF); findet Unterricks im Anhang
  keine lesbaren Notizen, sagt es die Meldung nach dem Hochladen. Schüler:innen
  sehen die Notizen **nie**: weder live noch im Beamerfenster oder am Beamergerät, nicht in den Folienbildern und nicht in der PDF nach der
  Stunde – sie bekommen eine bereinigte Fassung ohne Anhänge und ohne Kommentare (Links bleiben), auch gekürzt bis zur markierten Folie;
  solange die fehlt, bekommen sie gar keine. Bereinigt wird auch, wenn Claude die Notizen entgegen dem Prompt anders in die PDF geschrieben
  hat (Kommentare oder Formen mit Text, Metadaten, Dokumenteigenschaften) – dann übernimmt Unterricks sie aber nicht als Notizen; bitten Sie
  Claude in dem Fall um den JSON-Block für „JSON aus dem Chat einfügen“. Nicht entfernen lässt sich Text, der unsichtbar auf den Folien selbst steht (z. B. weiße
  Schrift oder ausgeblendete Ebenen) – deshalb bittet der Prompt ausdrücklich nur um den Dateianhang. Ältere Präsentationen
  mit einem Code auf den Folien: Unterricks ersetzt ihn beim Hochladen durch den Code dieser Sitzung (wo das nicht sicher geht, z. B.
  bei einem unruhigen Foto hinter dem Code, bleibt die Folie unverändert und die Meldung nennt sie). Am Stundenende: Hausaufgabe eintragen und die letzte gezeigte Folie
  markieren – den Zwischenstopp im Schulportal-Eintrag trägt Unterricks dann selbst ein (siehe „Zwischenstopp aus der Präsentation“ unten); von Hand
  geht es weiter per Rechtsklick im Schulportal-Eintrag „Zwischenstopp einfügen“, falls nicht alles geschafft wurde. In der nächsten Sitzung zeigt dann die Karte
  „Die letzte Stunde wurde nicht vollständig beendet“, was nicht geschafft wurde. Beim Planen mit Claude („Stunde mit Claude planen“)
  erklärt Claude zuerst den offenen Teil und fragt, ob er in diese Stunde übernommen oder darauf verzichtet wird (die Karte zeigt danach
  „Entschieden am …“). Ist danach auch der Schulportal-Eintrag dieser Sitzung gespeichert (von Claude oder von Ihnen auf der Seite), ist der
  Hinweis erledigt und die Karte verschwindet ganz – beim Zurückkehren in den Tab, ohne Neuladen; die Zusammenfassung, das Datum oder eine
  geladene Sitzungsdatei allein reichen dafür nicht. Wird der Zwischenstopp der vorigen Sitzung verschoben oder ihr Eintrag geändert, gilt die
  Entscheidung nicht mehr und die Karte erscheint wieder (die Karte auf der Seite der Klasse bleibt wie bisher). Übernehmen: Was keinen Platz mehr hat, rückt in die nächste Stunde der Einheit usw. – die Termine bleiben; für den
  Überhang am Ende fragt Claude, ob die Einheit um eine Stunde verlängert werden kann (bis zum nächsten Termin laut Stundenplan – Claude nennt
  ihn; nach Ihrer Zustimmung trägt Claude das selbst ein, mit Sitzung) oder ob gekürzt wird (drei Vorschläge, einer als Favorit). Ist eine
  spätere Stunde, in die Inhalte nachrücken, schon geplant, sagt Claude es Ihnen: Deren Sitzung samt Material und Druckliste (und damit die
  Druckaufträge) passt sich nicht von selbst an – planen Sie sie dort mit „Stunde mit Claude planen“ neu. Verzichten: In der Zeile
  der vorigen Stunde steht danach, was tatsächlich behandelt wurde und worauf verzichtet wurde. Angepasst wird die Einheit erst, wenn Sie
  die Planung der neuen Stunde bestätigt haben. Setzen Sie den Zwischenstopp, nachdem die nächste Sitzung schon geplant ist, öffnen Sie
  dort erneut „Stunde mit Claude planen“. „Für das Schulportal kopieren“ bei der
  Hausaufgabe liefert sie im Format der Lehrkraft: **Hausaufgabe zum 25. November 2026:** (Datum der nächsten Sitzung), eine
  Leerzeile, je Zeile ein Stichpunkt und darunter (Nachtrag 50) der Abschnitt „__Unterricks:__“ – „Damit du auch nach der
  Unterrichtssitzung auf alle Inhalte und Materialien zugreifen kannst und Feibeitsblatt-Abgaben erledigen kannst, nutzen wir Unterricks.
  Unter dem folgenden Link kannst du alles einsehen, was du zu dieser Unterrichtssitzung brauchst: <Sitzungslink>“ und „Alternativ lässt
  sich auch der Sitzungscode ~~K7Q-M4X~~ auf unterricks.janrickmer.de eingeben.“ (dieser Abschnitt erscheint nur im Schulportal). Der Prompt „Stunde mit Claude planen“ beginnt mit dem Chat-Namen,
  z. B. „Jg. 8 - PoWi - Sitzung 1 - Das Bundesverfassungsgericht“ (Jahrgang bzw. „E-Phase“/„Q2 GK“, Fach, Stunde in der
  Einheit, Titel der Sitzung); den Namen vergibt claude.ai selbst – passt er nicht, im Dialog „Chat-Namen kopieren“ und in
  claude.ai über „Umbenennen“ einfügen.
* **Zusammenfassung der Sitzung für die Lehrkraft:** Gibt man Claude im Chat frei, die Planung abzulegen (auch nur einen Teil davon), schreibt
  Claude als letzten Speicherschritt – ohne eigene Rückfrage – auch eine kurze Zusammenfassung des Ablaufs, so, dass eine Lehrkraft, die nicht
  mitgeplant hat, versteht, was in der Stunde passieren wird (Ablauf mit ungefähren Minuten und Sozialformen, was die Lehrkraft tut und sagt, was
  die Schüler:innen tun, Materialien mit Titel, ein schon angelegtes Feibeitsblatt mit Code, erwartete Ergebnisse, Hausaufgabe, Stolperstellen;
  schlichte, gut vorlesbare Sätze ohne Abkürzungen, etwa 120–300 Wörter, ohne Namen von Schüler:innen). Connector: `update_lesson` mit
  `zusammenfassung_lehrkraft` (höchstens 4000 Zeichen, leer = löschen); fehlt sie oder beschreibt sie eine frühere Planung, erinnert die Antwort
  von `save_schulportal_entry` bzw. `save_verlaufsplan` daran; beim Umbau in eine Selbstlern-Phase bleibt sie, wie sie ist (sie beschreibt dann
  die ursprüngliche Planung). `get_lesson` zeigt sie im
  Abschnitt „Zusammenfassung der Sitzung für die Lehrkraft“. Sie steht in der Sitzung **ganz oben** (Gymnasium und
  Grundschule) in der Karte „Zusammenfassung der Sitzung für die Lehrkraft“. Die erste Zeile setzt Unterricks **automatisch** aus den
  aktuellen Sitzungsdaten – Fach, Jahrgang, Wochentag mit Datum und Beginn, z. B. „Politik und Wirtschaft · Jahrgang 8 (Klasse 8b) ·
  Dienstag, 17.11.2026, 8:00 Uhr“ (ohne Uhrzeit „Beginn noch nicht eingetragen“); sie stimmt deshalb auch nach dem Verschieben. Darunter
  der Text, „Stand: …“ und – wurde der Schulportal-Eintrag bzw. Verlaufsplan danach geändert (ein Zwischenstopp zählt nicht) – der
  Hinweis „Die Planung wurde danach geändert – die Zusammenfassung ist vielleicht nicht mehr aktuell.“ Mit **„Bearbeiten“** ändern Sie
  sie selbst (leeren und speichern = löschen); hat Claude inzwischen eine neue Fassung gespeichert, fragt Unterricks wie beim
  Schulportal-Eintrag, welche gilt. Plant Claude ohne Connector, gibt es die Zusammenfassung am Ende zum Kopieren aus. Schüler:innen,
  Eltern, Beamer und Live-Präsentation sehen sie nie; sie kommt mit „Sitzung als Datei“ (Datumsangaben angepasst; war sie schon beim
  Herunterladen nicht mehr aktuell, bleibt der Hinweis) und der Sicherung mit.
* **Kurzplan für die Lehrkraft (Nachtrag 42):** Zusammen mit der Zusammenfassung schreibt Claude beim Planen für jede Phase des
  Schulportal-Eintrags bzw. Verlaufsplans 1–3 kurze, klare Anweisungen, was Sie dort tun (z. B. „Lehrkraft erklärt kurz, was Martin Luther am
  Ablasshandel kritisiert hat.“). Unterricks zeigt ihn **nur in „Ich bin jetzt im Unterricht“** statt des langen Verlaufsplans (siehe dort).
  Connector: `update_lesson` mit `kurzplan_lehrkraft` ([] = löschen; die Antwort nennt Phasen, die es im Plan nicht gibt), `get_lesson` zeigt ihn
  im Abschnitt „Kurzplan für die Lehrkraft“ samt Hinweis, wenn die Planung danach geändert wurde; ändert `save_schulportal_entry` bzw.
  `save_verlaufsplan` die Planung so, dass er nicht mehr passt, erinnert die Antwort daran. Beim Umbau in eine Selbstlern-Phase bleibt er (solange sie
  bzw. eine bestätigte Vertretung gilt, fordert `get_lesson` keinen neuen an).
* **Fachbegriffe dieser Sitzung – Karteikarten (Nachtrag 44 und 47):** In allen Sitzungen am Gymnasium – Jahrgang 5 bis 10, E-Phase und
  Q1–Q4 (zuerst nur in der Oberstufe, seit Nachtrag 47 in jedem Jahrgang) – schreibt Claude beim Planen
  („Stunde mit Claude planen“, direkt nach der Hausaufgabe) 3 bis 8 zentrale Fachbegriffe der Stunde mit je einer kurzen Definition (ein bis zwei
  Sätze, höchstens 300 Zeichen; Begriff höchstens 60 Zeichen), die Sprache dem Jahrgang angepasst: in Jg. 5–7 einfache, kurze Sätze mit
  Alltagsbeispiel, in Jg. 8–10 gut verständlich mit behutsamer Fachsprache, in der Oberstufe fachsprachlich präzise. Schüler:innen sehen sie **ab 2 Minuten vor dem Ende der Sitzung** ganz unten in
  ihrer Ansicht als Karteikarten – vorne der Begriff; ein Tippen, Klicken bzw. Enter oder Leertaste dreht die Karte, hinten steht die Definition –
  und danach dauerhaft. Vorher liefert der Server sie nicht aus (ohne Beginn oder Dauer der Sitzung nie), in der Grundschule gibt es sie
  nicht, Sitzungen ohne Begriffe (z. B. vor Nachtrag 47 geplante Sitzungen der Sek I) zeigen den Bereich nicht – Claude ergänzt sie beim nächsten
  Planen bzw. Überarbeiten, oder Sie tragen sie auf der Sitzungsseite selbst ein. Auf der Sitzungsseite steht nach der Hausaufgabe die Karte **„Fachbegriffe dieser
  Sitzung“** mit der Uhrzeit, ab der die Schüler:innen sie sehen; mit **„Bearbeiten“** ändern, ergänzen oder entfernen Sie Begriffe selbst (hat Claude
  inzwischen eine neue Liste gespeichert, fragt Unterricks, welche gilt). Connector: `update_lesson` mit `fachbegriffe` ([] = löschen), `get_lesson`
  zeigt sie im Abschnitt „Fachbegriffe dieser Sitzung“. Sie kommen mit „Sitzung als Datei“, der Sicherung und „Alle Unterlagen dieser Sitzung“
  (im Verlaufsplan) mit; in eine Sitzung außerhalb der Oberstufe lädt Unterricks sie nicht (der Dialog sagt es).
* **Feibeitsblatt-Verbindung:** Türcode und Feibeitsblatt-Passwort nur einmal eingeben (Haken „Verbindung verschlüsselt in meinem
  Benutzerkonto speichern“). Danach verbindet sich Unterricks auf jedem Gerät, auf dem Sie sich mit Ihrem Passwort anmelden,
  automatisch; Geräte, die schon vorher angemeldet waren, entsperren sie einmal mit dem Unterricks-Passwort. Der Server sieht dabei
  weder Passwort noch Schlüssel.
* **Druckaufträge für den nächsten Arbeitstag:** Ganz oben auf der Startseite (Menüpunkt „Startseite“, Nachtrag 58) steht ein
  oranges Feld mit Drucker-Symbol. Es zeigt die Druckaufträge **beider Schulformen** für den nächsten Tag mit
  Unterricht: Montag bis Donnerstag den folgenden Tag, Freitag bis Sonntag den Montag; ist dort laut Stundenplan kein Unterricht (Ferien,
  Feiertag oder ein ausgefallener Termin – maßgeblich sind die Stundenpläne der Einheiten mit den unterrichtsfreien Tagen aus den
  Einstellungen und die Termine der Sitzungen, Ausfall-Einträge der Grundschule zählen nicht), nennt das Feld den freien Tag und zeigt den
  nächsten Tag mit Unterricht (höchstens 70 Tage voraus) – unterrichtsfreie Tage mit Bezeichnung und Schule, z. B. „Von Montag, 05.10.2026,
  bis Freitag, 16.10.2026, ist unterrichtsfrei (Herbstferien, beide Schulen) – deshalb die Druckaufträge für …“. Dieselbe Regel bestimmt beim
  Podcast den „nächsten Schultag“.
  Nach Sitzung gruppiert (Beginn, Fach und Klasse bzw. Grundschulkurs, Titel – ein Klick öffnet die Sitzung) stehen alle Dateien genau
  so wie in deren Liste „Von der Lehrkraft auszudrucken“, z. B. „28x - sw - beidseitig - PoWi8 - Arbeitsblatt.pdf“ (in der Grundschule auch
  Arbeitsblätter der Kinder mit „Auch ausdrucken“ und die Bildkarten der Sitzung, z. B. „1x - farbig - einseitig - Reli2 - Bildkarten – Josef.pdf“). Jede Datei lässt sich einzeln herunterladen; **„Alle Dateien herunterladen“** lädt
  seit dem 16.11.2026 (Nachtrag 36) alle Dateien des Tages als **eine ZIP-Datei**, z. B. „Druckaufträge - Dienstag, 17.11.2026.zip“ (vorher einzeln
  nacheinander). Am iPad öffnen Sie sie in der App „Dateien“: Antippen entpackt sie in einen Ordner. Heißen zwei Dateien gleich (z. B. dasselbe
  Arbeitsblatt für die 8A und die 8B), bekommt die zweite in der ZIP-Datei „ (2)“ – damit nichts überschrieben wird. Dateien einer Sitzung mit
  gleichen Druckangaben stehen als **Sitzungspaket** da (siehe unten) – im Feld oben mit „Herunterladen“, die einzelnen Dateien klein darunter, in
  der ZIP-Datei als eine PDF. Lässt sich eine Datei nicht
  laden, fehlt nur sie, und die Meldung unter dem Knopf nennt sie. Von Claude gestaltete Vorlagen, die noch als PDF gedruckt werden, kommen
  erst danach dazu und werden genannt. Anzahl, Druckart und Namen ändern Sie in der Sitzung („In der Sitzung bearbeiten“ springt zu
  deren Druckliste); das Feld selbst ist nur eine Übersicht.
* **Druckaufträge bis zum Ende der jeweiligen Sitzung (seit dem 16.11.2026):** Die Druckaufträge einer Sitzung bleiben im Feld, bis
  die Sitzung wirklich vorbei ist – geplantes Ende = Startzeit der Sitzung (aus dem Stundenplan ihrer Einheit bzw. von Hand in der Sitzung
  geändert) plus ihre Dauer; eine Sitzung ohne Uhrzeit bleibt bis zum Ende des Tages. Morgens stehen deshalb oft zwei Tage im Feld, z. B. um
  8:00 Uhr an einem Montag mit Stunden um 9:00 und 11:00: **„Heute, Montag, 16.11.2026“** mit beiden Stunden und **„Morgen, Dienstag,
  17.11.2026“**; der Titel heißt dann „Druckaufträge für heute und den nächsten Arbeitstag“, bei den Stunden von heute steht auch das Ende
  („09:00–09:45“). Jede Stunde verschwindet einzeln, sobald sie vorbei ist (um 9:50 Uhr steht unter „Heute“ nur noch die 11:00-Stunde), nach der
  letzten Stunde des Tages nur noch der nächste Arbeitstag – wie bisher. Das geschieht auch, wenn die Startseite offen bleibt: Unterricks lädt
  das Feld zum Ende der Stunde von selbst neu (die Uhr des Servers entscheidet), ohne die Seite neu zu laden; eine Zeile, in der Sie gerade
  eine Datei herunterladen, bleibt bis zum Ende des Downloads stehen, und der Tastaturfokus bleibt, wo er war. Ist das Netz gerade weg (z. B. kurz
  nach dem Aufwachen des iPads), bleiben die bisherigen Druckaufträge stehen, und Unterricks versucht es von selbst noch einmal. Den nächsten Arbeitstag bestimmt
  Unterricks wie bisher (unterrichtsfreie Tage, Ausfall-Einträge zählen nie). Hat heute keine der noch anstehenden Stunden Druckaufträge,
  sieht das Feld aus wie bisher. **„Alle Dateien herunterladen“** gibt es dann **je Tag** (unter „Heute“ nur die Dateien von heute, unter
  dem nächsten Arbeitstag nur dessen Dateien) – je Tag eine ZIP-Datei (Nachtrag 36), mit den Druck-Namen und den Bildkarten wie oben. Der rote
  Kasten folgt derselben Regel: Gegenstände für die heute noch anstehenden Stunden und für den nächsten Arbeitstag, je Tag beschriftet
  („Für heute und den nächsten Arbeitstag einpacken“).
* **Für den nächsten Arbeitstag einpacken:** Braucht eine Sitzung desselben Tages etwas, das Sie von zu Hause oder aus dem Lehrerzimmer
  mitbringen müssen (z. B. eine Bibel oder einen Beutel), steht direkt unter den Druckaufträgen ein **roter Kasten** mit diesen Gegenständen
  als Stichpunkte – für beide Schulformen, für denselben Tag wie die Druckaufträge (auch mit unterrichtsfreien Tagen; Ausfall-Einträge zählen
  nicht; ist eine Stunde des Gymnasiums eine Selbstlern-Phase (oder gilt dort noch eine ältere Vertretung), fehlen deren Gegenstände – Sie
  kommen ja nicht). Ein Klick (oder
  Enter) auf einen Gegenstand klappt in kleinerer Schrift auf, **an welcher Stelle und in welcher Lerngruppe** er
  gebraucht wird; die Lerngruppe führt zur Sitzung. Brauchen mehrere Stunden denselben Gegenstand, steht er einmal da (z. B. „Beutel ·
  2 Stunden“), aufgeklappt mit je einem Eintrag pro Stunde. Ohne Gegenstände gibt es den Kasten nicht. Die Gegenstände trägt **Claude beim
  Planen** ein („Stunde mit Claude planen“, Gymnasium und Grundschule – je Gegenstand höchstens zwei Sätze: wo in der Stunde und in welcher
  Lerngruppe); Sie ergänzen, ändern oder löschen sie auf der Sitzungsseite in der Karte **„Mitbringen“** (rechts unter den Sitzungsdaten;
  höchstens 10 je Sitzung). Hat Claude die Liste inzwischen geändert, übernimmt die Karte Ihre Änderung in den neuen Stand. Die Gegenstände
  kommen mit der Sitzungsdatei und der Sicherung mit; beim Laden einer Sitzungsdatei passt Unterricks Datum und Lerngruppe in den Hinweisen an.
  Schüler:innen und Eltern sehen sie nie.
* **Wochenkalender:** Ganz oben auf Ihrer Startseite (unter den Druckaufträgen) steht die Woche (Mo–Fr) mit Ihrem Unterricht – aus den Stundenplänen Ihrer
  Unterrichtseinheiten (Wochentag, Uhrzeit, Dauer, Zeitraum, Ferien/Ausfälle). Mit ‹ › blättern Sie, „Heute“ führt zurück; am
  Wochenende zeigt er die kommende Woche. Unterricht ohne eingetragene Uhrzeit steht in der Zeile „ohne Uhrzeit“. Ein Klick auf einen
  Eintrag öffnet die Klasse bzw. den Kurs. Auf dem Handy und dem iPad hochkant erscheint die Woche als Liste je Tag. Der Kalender zeigt
  immer beide Schulformen – auf der Startseite (Nachtrag 58); Termine der Grundschule sind mit
  „Grundschule“ gekennzeichnet und öffnen den Grundschulkurs. **Unterrichtsfreie Tage** (Einstellungen) stehen als schraffiertes Band
  oben am Tag, z. B. „Herbstferien – unterrichtsfrei (Gymnasium)“; der Unterricht der anderen Schule erscheint an dem Tag weiter, ist der
  Tag für beide Schulen frei, ist der ganze Tag schraffiert. Eine Sitzung, die trotzdem an einem solchen Tag liegt (nach „Nur speichern“),
  steht mit der Markierung „unterrichtsfrei“ da und öffnet die Sitzung.
* **Unterrichtsfreie Tage** (Einstellungen, ganz oben): Tragen Sie Ferien, Feiertage, Pädagogische Tage oder Brückentage als **Zeitraum mit
  Bezeichnung** ein („Von“ und „Bis“; ein einzelner Tag: „Bis“ wie „Von“) und wählen Sie bei **„Betrifft“**, ob der Eintrag die
  **Grundschule**, das **Gymnasium** oder **beide Schulen** betrifft – die Wahl ist Pflicht, es gibt keine Vorauswahl. Unterricks kennt
  keine Feiertage von selbst, auch keine halben Tage. An diesen Tagen gibt es für die betroffene Schule keine Termine: Der Kalender zeigt sie
  als unterrichtsfrei, „Sitzungen verfügbar“, „Termine neu verteilen“, die Krankmeldung der Grundschule, Claudes Planung (`extend_unit`,
  `save_unit_plan`), Druckaufträge und Podcast lassen sie aus. Liegen an den neuen Tagen schon Sitzungen (heute oder später, ohne
  Ausfall-Einträge) oder Stunden einer Einheit, fragt Unterricks vor dem Speichern mit einer Liste (Datum, Uhrzeit, Fach/Kurs, Klasse,
  Titel): **„Speichern und verschieben“** (empfohlen) rückt sie und alle folgenden Stunden ihrer Einheit auf die nächsten freien Termine
  laut Stundenplan – wie die Krankmeldung, aber ohne Ausfall-Eintrag; was hinter das Ende rutscht, bleibt ohne Termin –, danach steht in
  jeder betroffenen Einheit ein Hinweis mit **„Einheit mit Claude überarbeiten“** (Grundschule: der rote Kasten, Grund „unterrichtsfreie
  Tage“; Gymnasium: derselbe Kasten auf der Einheitsseite und auf den Sitzungsseiten der Einheit, dazu „überarbeiten“ in der Liste der Klasse;
  Sitzungen ohne Termin stehen dort am Ende und tragen „ohne Termin“). **„Nur speichern – Sitzungen
  bleiben“** lässt die Sitzungen, wo sie sind; sie tragen dann in Sitzung, Tabelle der Einheit und Kalender den Hinweis „Liegt auf einem
  unterrichtsfreien Tag (…)“. Sitzungen ohne Einheit verschieben Sie selbst (die Liste nennt sie). Wurde eine Einheit inzwischen woanders
  geändert, bleibt der Eintrag trotzdem gespeichert und die Meldung nennt sie. **Löschen** macht die Tage wieder zu Unterrichtstagen –
  verschobene Sitzungen rücken nicht zurück. Ein Datum, das Sie (oder Claude) direkt auf einen unterrichtsfreien Tag legen, lehnt Unterricks
  ab: „Am … ist unterrichtsfrei (Herbstferien, Gymnasium). Bitte einen anderen Tag wählen.“ Ebenso legt „Krankmeldung rückgängig machen“ keine
  Stunde zurück auf einen Tag, der inzwischen für die Grundschule unterrichtsfrei ist – dann passen Sie die Termine von Hand an. In den Rahmendaten jeder Einheit stehen die
  geltenden Tage ihrer Schule zur Ansicht („In den Einstellungen bearbeiten“); „Ferien und bekannte Ausfälle“ der Einheit bleibt für Ausfälle
  nur dieser Klasse (z. B. eine Exkursion). Claude sieht die Tage in `get_unit` (Abschnitt „Unterrichtsfreie Tage (…)“, im Zeitraum und bis acht
  Wochen danach) und in den Prompts („Unterrichtsfreie Tage: …“); Stunden, die nach „Nur speichern“ an einem solchen Tag liegen, nennen
  `get_unit`, `get_lesson` und der Prompt „Einheit mit Claude überarbeiten“ ausdrücklich – Claude fragt dann, ob sie verschoben werden sollen.
* **Podcast für den kommenden Unterricht:** Direkt unter dem Wochenkalender auf der Startseite steht der Knopf mit Kopfhörer-Symbol **„Podcast für den kommenden Unterricht entwickeln“**. Ein Podcast erklärt den
  Ablauf **aller Stunden eines Tages** beider Schulformen in der Reihenfolge, in der Sie unterrichten. Ablauf:
  1. Klick auf den Knopf: Steht heute noch Unterricht bevor (eine Sitzung, deren Beginn später ist als jetzt; eine Sitzung ohne
     eingetragenen Beginn zählt bis 18 Uhr), fragt Unterricks „Für welchen Unterricht ist der Podcast gedacht?“ – „Heute, …“ oder
     „Nächster Schultag, …“. Sonst gilt gleich der nächste Schultag (wie bei den Druckaufträgen: Freitag bis Sonntag der Montag, Ferien und
     Ausfälle laut Stundenplan übersprungen). Selbstlern-Phasen (und ältere, bestätigte Vertretungen) gehören nicht dazu – die Karte nennt sie
     mit „Selbstlern-Phase – nicht im Podcast“.
  2. Die Karte nennt die Sitzungen des Tages mit ihrer Kopfzeile (Fach, Jahrgang, Wochentag, Datum, Beginn). Grundlage ist die
     **„Zusammenfassung der Sitzung für die Lehrkraft“**; fehlt sie, nimmt Unterricks **Thema und Schulportal-Eintrag** (Grundschule:
     **Verlaufsplan**) – ohne Schulportal-Zeichen und ohne die Zeile „⏸ Zwischenstopp“ – und sagt vorher, für welche Sitzungen das gilt.
     Endete die vorige Stunde eines Kurses mit einem **Zwischenstopp** und steht der offene Teil noch nicht in der Planung dieser Stunde
     (noch nicht entschieden bzw. „übernehmen“ entschieden, aber noch nicht neu geplant), nennt der Podcast ihn dazu („Achtung: In der
     vorigen Stunde dieses Kurses … wurde nicht alles geschafft …“), und die Karte sagt es bei der Sitzung – am besten planen Sie die
     Stunde vorher mit Claude. Der Quelltext ist auf etwa 20 000 Zeichen begrenzt (je Sitzung höchstens 4 000 samt offenem Teil, bei vielen
     Stunden etwas weniger – dann steht „Für den Podcast gekürzt.“ dabei).
  3. **„Auftrag für Claude in Chrome kopieren“**, dann in **Claude in Chrome** (Seitenleiste mit Strg+E bzw. Cmd+E) einfügen und Enter.
     Claude öffnet Gemini Notebook (notebook.google.com) in einem neuen Tab, legt das Notizbuch „Unterricks-Podcast TT.MM.JJJJ“ mit dem
     Quelltext als „Kopierter Text“ an, erzeugt im Bereich „Studio“ die „Audio-Zusammenfassung“ (Format „Detaillierte Analyse“, Deutsch;
     die Steueranweisung bittet um höchstens 12 bis 15 Minuten), wartet und lädt die Folge herunter. Fragt Google nach Anmeldung oder
     Bestätigung, hält Claude an – das erledigen Sie selbst.
  4. **Ziehen Sie die heruntergeladene Datei** aus den Downloads von Chrome (Download-Symbol oben rechts) auf das Feld **„Podcast-Datei
     hier ablegen oder auswählen“** (auch daneben auf die Seite; oder Feld anklicken bzw. antippen und die Datei auswählen). Erlaubt:
     M4A bzw. MP4-Audio, WAV, MP3, AAC, Ogg, WebM (Unterricks prüft die ersten Bytes, nicht nur die Endung), höchstens 95 MB.
  5. Sobald Sie Claude bestätigt haben, dass der Podcast in Unterricks zu sehen ist, fragt Claude, ob es das Notizbuch in Gemini Notebook
     löschen soll, und löscht nach Ihrer Zustimmung nur dieses Notizbuch.

  Danach steht an der Stelle des Knopfes der **Player** „Podcast zum Unterricht am Montag, 16. November 2026“ mit „Abspielen“, „Pause“,
  Schieberegler zum Spulen (Pfeiltasten ±5 s, Bild auf/ab ±30 s) und Zeitangabe, darunter „KI-erzeugt mit Gemini Notebook“, „Podcast
  löschen“ (mit Rückfrage) und „Podcast für einen anderen Tag entwickeln“. **Ohne Claude (z. B. am iPad):** aufklappbar in der Karte stehen
  Quelltext und Steueranweisung zum einzelnen Kopieren und die Schritte in Gemini Notebook von Hand.
  * **Voraussetzungen:** Claude in Chrome ist eine Browser-Erweiterung – nur in Chrome am Computer und mit einem bezahlten Claude-Tarif;
    Browser-Aufträge verbrauchen deutlich mehr Claude-Kontingent als ein Chat. Gemini Notebook nutzen Sie mit **Ihrem** Google-Konto (mit
    einem Schulkonto sind womöglich nur wenige Audio-Zusammenfassungen am Tag möglich, z. B. drei). Unterricks steuert Gemini Notebook nicht
    selbst (es gibt keine offizielle Schnittstelle dafür) und gibt Claude nie selbst einen Auftrag – er steht nur in Ihrer Zwischenablage.
  * **Länge:** In Gemini Notebook lässt sich die Länge auf Deutsch nicht fest vorgeben (laut Google-Hilfe gibt es die Längenauswahl nur auf
    Englisch); die Steueranweisung bittet um höchstens 12 bis 15 Minuten, garantiert ist das nicht.
  * **Datenfluss:** An Google gehen über Ihr Konto nur die Zusammenfassungen bzw. die Planung der Stunden und – seit Nachtrag 68 – das „Fachwissen
    für die Lehrkraft“ (Quelltext unter „Ohne Claude“ zum Nachlesen). Unterricks speichert keine Namen von Schüler:innen, Claude schreibt die Zusammenfassungen ohne Namen, und die Steueranweisung
    verbietet Namen ausdrücklich; stehen trotzdem Namen in einer Zusammenfassung oder Planung (z. B. von Hand ergänzt), gehen sie mit – prüfen
    Sie den Quelltext im Zweifel vor dem Kopieren. Claude in Chrome sieht die Tabs, in denen es arbeitet –
    am besten ein eigenes Chrome-Profil nur für diese Arbeit verwenden. In Unterricks liegt die Folge in R2 (EU) und ist nur für Sie
    abspielbar (über einen signierten Link, 12 Stunden gültig) – nie für Schüler:innen, Eltern, am Beamer oder in der Präsentation. Die
    heruntergeladene Datei bleibt außerdem in Ihrem Download-Ordner, bis Sie sie löschen (die Karte erinnert daran), und in Gemini Notebook,
    bis Claude bzw. Sie das Notizbuch gelöscht haben.
  * **Löschen:** Ein Podcast je Tag (eine neue Datei ersetzt die alte). Ist der Unterrichtstag vorbei, erscheint wieder der Knopf; die Datei
    wird **zwei Tage nach dem Unterrichtstag** automatisch gelöscht (Podcast für Montag → ab Mittwoch 0:00 Uhr) – beim nächsten Öffnen einer
    Startseite bzw. im gelegentlichen Aufräumen; die Lebenszyklus-Regel für R2 (siehe Einrichtung, Schritt 4) ist das Sicherheitsnetz. Podcasts sind nicht
    in der Sicherung und nicht in Sitzungsdateien; „Unterricks zurücksetzen“ löscht sie mit.
* **Aufforderungen an die Lehrkraft unterstrichen:** Muss die Lehrkraft an einer Stelle auf Material zurückgreifen, das nur sie hat
  (z. B. einen Vorlesetext oder eine Lösung), schreiben Claude und die kostenlose KI das als eigenen, unterstrichenen Stichpunkt in die
  Phase, z. B. `- __Lehrkraft liest den Vorlesetext ~~Die Arche Noah~~ vor.__` im Schulportal-Eintrag (bzw. im Verlaufsplan der
  Grundschule mit dem gelb markierten PDF-Verweis). Materialtitel, Leitfragen und Codes bleiben kursiv.
* **Beginn, Hausaufgabe, Präsentation:** Den Beginn der Sitzung tragen Sie im Stundenplan der Einheit (je Wochentag) oder in der
  Sitzung ein. Schüler:innen sehen die Hausaufgabe ab 15 Minuten vor dem Ende und können die Präsentation 5 Minuten nach dem Ende selbst
  öffnen – ohne Beginn weder noch. Am Ende der Stunde markieren Sie die letzte gezeigte Folie (im Vollbild „Bis hier gezeigt“ oder in
  der Sitzung, auch per Rechtsklick); Schüler:innen bekommen dann nur die Folien bis dorthin. Nach der Freigabe zeigt die Schüleransicht
  die Präsentation in einem Folienfenster (zuerst Folie 1, „Vorherige Folie“/„Nächste Folie“, Wischen und Pfeiltasten, Vollbild; mit
  Markierung „Folie 3 von 7“ und „So weit, wie ihr im Unterricht gekommen seid.“), darunter „Diese Präsentation herunterladen“ – die PDF
  bis zur Markierung als Datei. Folien nach der Markierung liefert der Server auch auf Umwegen nicht aus. „Für den Beamer zeigen“ zeigt neben dem
  Code einen QR-Code zu unterricks.janrickmer.de – dieselbe Codefolie erscheint beim Start der Präsentation vor Folie 1.
* **Zwischenstopp aus der Präsentation (Nachtrag 34):** Den Zwischenstopp setzen Sie am Ende der Stunde nur noch einmal – mit der letzten gezeigten
  Folie (Auswahl „Letzte im Unterricht gezeigte Folie“, Rechtsklick auf eine Folie oder „Bis hier gezeigt“ in der Präsentation; am iPad die Auswahl oder „Bis hier gezeigt“). Unterricks
  trägt ihn dann selbst in den Schulportal-Eintrag ein und speichert ihn (mit demselben Hinweis zur nächsten Sitzung wie von Hand); die Meldung nennt
  die Phase, z. B. „Zwischenstopp im Schulportal-Eintrag vor „3) Partnerarbeit“ eingetragen.“ (in der Präsentation steht es kurz neben „Bis hier
  gezeigt“). Woher Unterricks die Phase einer Folie kennt: Der Präsentations-Prompt bittet Claude, auf jede Folie unsichtbar eine Zeile
  „Unterricks-Phase: 3“ zu schreiben (die Nummer der Phase **3)** im Schulportal-Eintrag) – als unsichtbaren Text oder winzig in der Farbe des
  Hintergrunds. Sie erscheint nicht in den Folienbildern (Beamer, Schüler:innen) und nie in der Überschrift einer Codefolie; nur in der Textebene der
  PDF, die Schüler:innen nach der Stunde herunterladen können, steht sie weiter (z. B. beim Markieren von Text) – harmlos, kein Geheimnis.
  **Regel** (Ihre Entscheidung „vor diese Phase“): Gehört die Folie nach der letzten gezeigten noch zur selben Phase, ist die Phase angefangen, aber nicht
  geschafft – der Zwischenstopp kommt **vor** sie; sonst vor die nächste Phase des Eintrags (auch eine Phase ohne eigene Folien gilt dann als nicht
  geschafft). Folien ohne Phase (z. B. Quellen) zählen nicht. Ist die letzte Phase gezeigt, ist die Stunde geschafft – kein Zwischenstopp. Heben Sie die
  Markierung auf („Markierung aufheben“ bzw. „Letzte Folie: alle Folien freigeben“), entfernt Unterricks den Zwischenstopp nur, wenn er noch dort steht,
  wo Unterricks ihn eingetragen hat; einen, den Sie selbst gesetzt oder verschoben haben, lässt es stehen. Eine neue Markierung setzt ihn immer neu.
  Steht die Phase nicht (mehr) im Eintrag (z. B. umnummeriert), ändert Unterricks nichts und sagt es. **Präsentationen ohne diese Zeile** (ältere
  oder eigene PowerPoint-Exporte): kein automatischer Zwischenstopp – das steht an der Auswahl der letzten Folie. Unter **„Phasen der Folien“** in der
  Präsentationskarte legen Sie dann je Phase des Schulportal-Eintrags fest, bei welcher Folie sie beginnt (vorbelegt aus den Zeilen der PDF; auch
  zum Korrigieren); „Phasen aus der PDF übernehmen“ macht das rückgängig. Haben Sie die letzte Folie schon markiert, trägt Unterricks den
  Zwischenstopp gleich beim Speichern der Zuordnung ein (einen, den Sie selbst gesetzt oder verschoben haben, lässt es dabei stehen). Die Zuordnung
  kommt mit in „Sitzung als Datei“ und in die Sicherung. Phasen nach „--> Nächste Stunde“ zählen mit: Endet die Stunde wie geplant vor ihnen, steht
  der Zwischenstopp vor der ersten von ihnen – so bleibt sichtbar, was noch offen ist (so von Ihnen am 16.11.2026 bestätigt). Haben Sie an einem anderen Gerät markiert, holt die Seite vor
  dem Markieren bzw. Aufheben erst den neuesten Stand.
  Den Zwischenstopp von Hand setzen und verschieben können Sie wie bisher; in der Grundschule (ohne Präsentation) ändert sich nichts.
* **„Ich bin jetzt im Unterricht“ (Nachtrag 35):** Ganz oben in jeder Sitzung (über der Zusammenfassung) steht dieser Knopf. Er zeigt die Sitzung
  kompakt für die Stunde selbst, in dieser Reihenfolge:
  1. **Präsentation:** „Präsentation live starten“ (derselbe Präsentationsmodus wie „Ich bin im Unterricht und starte die Präsentation für alle.“ –
     läuft sie schon, auch auf einem anderen Gerät, geht es an der laufenden Stelle weiter; „Bis hier gezeigt“ trägt den Zwischenstopp ein wie oben),
     „Präsentation als PDF-Datei herunterladen“ (die PDF, wie Sie sie hochgeladen haben) und – gibt es Notizen – „Präsentation mit Anmerkungen
     herunterladen“ (nur für Sie). Die Dateien werden wirklich heruntergeladen, auch über unterricks.janrickmer.de und am iPad. Daneben der Stand:
     „LIVE · Folie 5 / 12 · 23 verbunden“ bzw. „Gerade nicht live.“
  2. **Verlaufsplan – kompakt (Nachtrag 42):** je Phase nur die fette Überschrift und darunter, etwas größer, **was Sie als Lehrkraft tun** – z. B.
     „Lehrkraft liest den Erzähltext ‚Josef‘ bis Nr. 3 vor und legt dabei die Bildkarten 1–3 hin.“ Diesen **„Kurzplan für die Lehrkraft“** schreibt Claude
     beim Planen gleich mit (je Phase 1–3 kurze Anweisungen; Connector: `update_lesson` mit `kurzplan_lehrkraft`, `get_lesson` zeigt ihn). Gibt es
     keinen (ältere Sitzungen) oder passt er nicht mehr, weil der Schulportal-Eintrag danach geändert wurde, kürzt Unterricks selbst: die Phasen mit Ihren
     unterstrichenen Aufgaben (__…__), bei einer Phase ohne solche Zeile ihr erster Stichpunkt, gekürzt. Ein kleiner Satz darüber sagt, was Sie sehen
     („Kurzplan von Claude“ bzw. „Automatisch gekürzt – …“). „--> Nächste Stunde“ und der Zwischenstopp stehen an ihrer Stelle; liegt der
     Zwischenstopp mitten in einer Phase, steht darüber nur ihr Anfang und der offene Rest als „(Fortsetzung)“ darunter (die Anweisungen von Claude
     gelten für die ganze Phase und tragen dann einen kurzen Hinweis). Der **vollständige
     Verlaufsplan** ist darunter aufklappbar („Vollständigen Verlaufsplan anzeigen“). Den Kurzplan sehen Sie nur hier – nicht in der vollständigen
     Ansicht, nicht in „Alle Unterlagen dieser Sitzung“, und Schüler:innen, Eltern und Beamer nie; er kommt mit „Sitzung als Datei“ und in die Sicherung.
     Ein **grüner Pfeil** am rechten Rand („jetzt“) zeigt auf die
     Phase, in der die Live-Präsentation gerade ist – er folgt jeder Folie ohne Neuladen, auch wenn Sie an einem anderen Gerät oder in einem anderen
     Tab blättern. Die Codefolie vor Folie 1 gehört zur Phase von Folie 1, eine Folie ohne Phase zur Phase der Folie davor. Läuft die Präsentation nicht
     live oder tragen die Folien keine Phasen (siehe „Phasen der Folien“), gibt es keinen Pfeil; ein ruhiger Satz darüber sagt, warum. Einen
     Zwischenstopp setzen Sie hier auch von Hand: Rechtsklick auf eine Phase (am iPad: antippen) – er steht dann vor ihr; genauer im aufgeklappten
     vollständigen Verlaufsplan (jede Zeile) oder mit „Zwischenstopp eintragen …“ (per Tastatur).
  3. **Material** als Tabelle: links **„Für Schüler:innen sichtbar“** (Feibeitsblätter mit „Code kopieren und Feibeitsblatt öffnen“ wie bei den
     Schüler:innen, Material und Links für Schüler:innen, zuletzt die Notfall-Feibeitsblätter), rechts **„Nur für die Lehrkraft“** (Ihr Material,
     Notfall-Feibeitsblätter für Lehrkräfte und alles von der Druckliste, markiert **„zum Ausdrucken“**, unter dem Namen der Druckliste). Jeder
     Eintrag öffnet bzw. lädt wie in der vollständigen Ansicht. Am Handy stehen die Spalten untereinander, jede mit ihrer Überschrift.
  4. **Hausaufgabe:** dasselbe Feld wie in der vollständigen Ansicht (gleiches Speichern, gleiche Hinweise, „Für das Schulportal kopieren“).

  **„Vollständige Ansicht“** führt zurück. Umschalten verliert nichts (Hausaufgabe und Schulportal-Eintrag sind dieselben Felder) und beendet nie
  eine laufende Präsentation. Was ein anderes Gerät ändert (z. B. „Bis hier gezeigt“ am iPad, während der Laptop die kompakte Ansicht zeigt), steht
  hier nach spätestens 20 Sekunden – sofort, wenn Sie ins Fenster zurückkehren oder die Präsentation beginnt bzw. endet. Gerade nach dem Öffnen rollt
  die Seite nicht von selbst zur aktuellen Phase. Die kompakte Ansicht bleibt beim Neuladen dieses Tabs erhalten und endet, wenn Sie die Sitzung verlassen. In einer
  **Selbstlern-Phase** (und bei einer älteren, laufenden Vertretung) gibt es den Knopf nicht – Sie sind dann nicht im Unterricht; nach
  „Wiederherstellen“ ist er wieder da.
* **Arbeitsblätter und Material von Claude:** Claude gestaltet Arbeitsblätter, Texte, Schaubilder, Kärtchen und Erwartungshorizonte
  selbst als HTML-Seite und legt sie über den Connector ab (`add_material_pdf`); Unterricks druckt sie unverändert mit Chromium als
  A4-PDF (Cloudflare Browser Run, kostenlos bis 10 Minuten Browserzeit am Tag – das reicht für weit über hundert Seiten). Für
  Schüler:innen, nur für Sie oder in die Druckliste. Schüler:innen sehen ein Material, sobald seine PDF gedruckt ist; in der Sitzung
  steht dann „PDF, von Claude gestaltet · 2 Seiten“. Ist der Drucker gerade ausgelastet, druckt Unterricks nach, sobald Sie die
  Sitzung oder die Startseite öffnen („wartet auf den PDF-Drucker …“; der Tab kann dabei weiterarbeiten); meldet er einen Fehler, steht dort „Druck fehlgeschlagen“ mit „Erneut drucken“ – Claude kann die
  Gestaltung dann mit derselben Datei überarbeiten. Der
  Chat mit kostenloser KI bleibt der Rückfall: „Als Material übernehmen“ setzt daraus eine einfache PDF ohne eigene Gestaltung.
  Nach dem Ausrollen prüft `https://<Worker-Adresse>/api/health/pdf` den Druck (höchstens einmal je Stunde; `?pdf=1` zeigt die
  Testseite).
* **Material:** auch Links mit Titel (für Schüler:innen oder nur für Sie). Ganz unten in der Sitzung: **„Von der Lehrkraft
  auszudrucken“** – nur PDF, alles A4 (andere Formate rechnet Unterricks um), Name wie „28x - sw - beidseitig - PoWi8 - Arbeitsblatt.pdf“
  (siehe **Dateinamen der Druckliste**), einzeln oder alle als ZIP; Claude gestaltet Druckvorlagen über den Connector selbst (mit Anzahl, beidseitig und Farbe). Darunter **„Sitzung als Datei herunterladen“** und
  **„Sitzung aus Datei laden“**, um eine gehaltene Sitzung in einer anderen Lerngruppe erneut durchzuführen (Datum, Beginn und Dauer
  bleiben, Datumsangaben in den Texten werden angepasst, Feibeitsblätter kommen als Entwürfe). Seit Nachtrag 55 geht das auch in der
  Grundschule (Karte „Sitzung als Datei“ ganz unten im Raster der Sitzung) – geladen wird nur innerhalb derselben Schulform: eine Sitzung
  der Grundschule nur in eine Sitzung der Grundschule, eine des Gymnasiums nur ans Gymnasium; sonst lehnt Unterricks die Datei mit einer
  Meldung ab. Ganz unten (Gymnasium und Grundschule):
  **„Alle Unterlagen herunterladen (ZIP)“** – ein Ordner mit Verlaufsplan (PDF), am Gymnasium der Präsentation als PDF und PowerPoint (Ihre Notizen in
  der Referentenansicht) samt Notizen zu den Folien, den Druckvorlagen unter ihrem Druck-Namen und allem übrigen Material, nach Schüler:innen und
  Lehrkraft getrennt; was fehlt (z. B. noch nicht gedruckt), nennt ein Hinweis.
* **Dateinamen der Druckliste:** Jede Datei, die Sie ausdrucken (Druckliste der Sitzung, in der Grundschule auch Arbeitsblätter mit
  „Auch ausdrucken“, Bildkarten und die Konzentrationsaufgabe, „Druckaufträge für den nächsten Arbeitstag“, ZIP-Datei, einzelne Downloads),
  heißt **„Anzahl - sw/farbig - einseitig/beidseitig - Kurs - Titel.pdf“**, z. B. „23x - sw - einseitig - Reli4 - Die Arche Noah.pdf“,
  „1x - farbig - einseitig - Reli2 - Bildkarten Arche Noah.pdf“ oder „5x - sw - beidseitig - Reli2 - Konzentrationsaufgabe – Schöpfung.pdf“.
  Der Kurs ist die Kurzform des Fachs mit dem Jahrgang, ohne Leerzeichen: Ev. Religion „Reli“, Politik und Wirtschaft „PoWi“, Ethik „Eth“;
  Klasse 8a oder Kurs 8-K → „PoWi8“, „Reli8“, „Eth8“; E-Phase (Klassen EA–EH, Kurs E-K) → „PoWiE“, „ReliE“; Qualifikationsphase mit
  Kurshalbjahr und Grund- bzw. Leistungskurs → „PoWiQ3LK“, „ReliQ1GK“. Grundschule: Religion → „Reli“ + Jahrgang („Reli4“), ein anderes
  Fach → die ersten vier Buchstaben seines Namens + Jahrgang („Sachunterricht“ → „Sach3“). Der Name entsteht beim Herunterladen – auch schon
  vorhandene Dateien heißen so, und ändern Sie Fach oder Jahrgang eines Grundschulkurses, heißen seine Dateien gleich danach entsprechend.
  Den Titel wählen Sie wie bisher („Umbenennen“ in der Druckliste); Anzahl, schwarz-weiß/farbig und einseitig/beidseitig stellen Sie in
  der Zeile ein – in dieser Reihenfolge. Laden Sie eine früher heruntergeladene Druckdatei wieder hoch (z. B. für eine andere Klasse), behält
  Unterricks nur ihren Titel: „23x - sw - einseitig - Reli4 - Die Arche Noah.pdf“ heißt in einer Sitzung der Reli3 mit 21 Exemplaren
  „21x - sw - einseitig - Reli3 - Die Arche Noah.pdf“ – nie doppelt.
* **Sitzungspaket (seit dem 23.11.2026, Nachtrag 42):** Sollen mehrere Dateien einer Sitzung gleich oft, gleich farbig und gleich ein- bzw.
  beidseitig gedruckt werden (z. B. Bildkarten und Erzählkarten für den Sitzkreis, je 1x, einseitig, farbig), fasst Unterricks sie beim Drucken
  zu **einer** PDF-Datei zusammen – ein Druckauftrag statt vieler. Sie heißt nach dem bekannten Muster, nur mit dem Titel „Sitzungspaket“, z. B.
  **„1x - farbig - einseitig - Reli2 - Sitzungspaket.pdf“**. Darin stehen die Materialien in der Reihenfolge, in der der Verlaufsplan sie braucht:
  in der Grundschule nach den PDF-Verweisen des Verlaufsplans, am Gymnasium nach der Stelle, an der der Schulportal-Eintrag ihren Titel nennt
  (kursiv, z. B. „~~AB - Gewaltenteilung~~“); nicht genannte stehen dahinter. Beim beidseitigen Druck beginnt jedes Material auf einem neuen Blatt
  (nach einem Material mit ungerader Seitenzahl eine Leerseite; die Datei endet mit einer geraden Seitenzahl, damit auch die nächste Kopie auf
  einem neuen Blatt beginnt). Das Paket gilt überall beim Drucken: in der Druckliste der Sitzung (oben die Paketzeile mit „Herunterladen“ und der
  Reihenfolge, darunter klein die einzelnen Dateien – ändern Sie dort Anzahl, Farbe oder Druckart einer Datei, kommt sie aus dem Paket bzw. in ein anderes),
  in „Alle herunterladen (ZIP)“, in den „Druckaufträgen …“ der Startseiten samt der ZIP-Datei des Tages (zwei gleich benannte Pakete zweier
  Sitzungen bekommen „ (2)“), in „Ich bin jetzt im Unterricht“ und im Ordner „Zum Ausdrucken“ von „Alle Unterlagen dieser Sitzung“ (der
  Verlaufsplan im Ordner nennt dann das Paket und den Teil, z. B. „Zum Ausdrucken/… - Sitzungspaket.pdf (Teil 2)“; ein Arbeitsblatt der Kinder
  mit „Auch ausdrucken“, das in einem Paket steckt, liegt zusätzlich als eigene Datei in „Material für die Kinder“). Was noch nicht als PDF
  gedruckt ist oder sich nicht lesen lässt, bleibt draußen und wird genannt – mit dem Grund, z. B. „wird gerade als PDF gedruckt“ oder „der
  PDF-Druck hat nicht geklappt – in der Sitzung „Erneut drucken““; ist erst eine Datei eines Pakets fertig, kommt sie einzeln. Lässt sich ein
  Paket im Browser nicht zusammenfügen, liegen seine Dateien in den ZIP-Dateien einzeln (mit Hinweis); „Herunterladen“ des Pakets sagt es und
  nennt die Dateien, die Sie dann über ihre eigenen Zeilen darunter herunterladen. Die Dokumenteigenschaften der Paket-PDF (Betreff) nennen,
  welche Datei auf welchen Seiten steht. Das Paket wird nicht gespeichert – es entsteht jedes Mal neu aus den Druckangaben, die Namen der
  einzelnen Dateien bleiben, wie sie sind.
* **Einheit als Datei:** Auf der Planungsseite einer Einheit, Karte **„Einheit als Datei“**, gibt es zwei Knöpfe – am Gymnasium und
  seit Nachtrag 55 auch in der Grundschule.
  * **„Einheit als Datei herunterladen“** erzeugt eine ZIP-Datei. Darin liegt die Einheitsdatei mit Rahmendaten, Leupold-Schema und
    Ablauf. Dazu kommt je Sitzung ein Ordner, in der Reihenfolge der Einheit nummeriert („01 - 12.11.2026 - …“), mit der Sitzungsdatei.
  * **„Einheit aus Datei laden“** geht nur in eine Einheit, zu der es noch keine Sitzungen gibt (auch über „Gesicherte Einheit laden“ in
    „Planung mit Claude“). Titel, Leupold-Schema und Ablauf kommen aus der Datei. Die Rahmendaten bleiben, die Termine werden neu
    verteilt. Die gesicherten Sitzungen warten auf diesem Gerät. Bei „Einheit festlegen und Sitzungen anlegen“ bekommt jede Sitzung
    ihren Inhalt (Materialien, Präsentation, Planungsverlauf, Hausaufgabe, Feibeitsblatt-Entwürfe), mit angepassten Datumsangaben.
  * Geladen wird nur innerhalb derselben Schulform: eine Einheit der Grundschule nur in eine Einheit der Grundschule, eine des Gymnasiums
    nur ans Gymnasium – sonst lehnt Unterricks die Datei mit einer Meldung ab. Was eine Grundschul-Sitzung mitbringt, steht unter
    „Nachträge vom 29.11.2026 (54–58)“, Punkt „Grundschule: Einheiten und Sitzungen wieder laden (55)“.
  * Geladen werden kann auch nur die Einheitsdatei (.json) aus einer Sicherung. Dann kommt nur die Planung.
* **Mit Kolleg:innen teilen:** Ganz unten auf der Seite jeder Einheit (Gymnasium und Grundschule) erzeugt **„Unterrichtseinheit mit KollegInnen
  teilen“** einen ZIP-Ordner zum Weitergeben:
  * **„Leupold-Schema - <Titel>.pdf“** – das Schema, darunter zu jeder Sitzung ein kurzer Absatz: was passiert, die zentrale Kompetenz (in der
    Oberstufe aus dem KCGO, in den Jahrgängen 5–10 vorrangig aus dem Kerncurriculum Sekundarstufe I, sonst aus dem Schulcurriculum bzw. der
    hinterlegten Planungsgrundlage, in der Grundschule aus dem Curriculum der Grundschule) und das Ziel der Sitzung. Die Absätze
    schreibt Claude: **„Absätze mit Claude schreiben“** kopiert den Prompt; Claude liest Einheit, Planungsgrundlagen und Sitzungen über den Connector,
    zeigt Ihnen die Absätze und speichert sie nach Ihrer Zustimmung. Unter **„Absätze prüfen und bearbeiten“** ändern Sie sie. Beim Planen einer
    Stunde mit Claude entsteht der Absatz künftig gleich mit.
  * **„Erklärung - Das ist ein Feibeitsblatt.pdf“** (nur wenn die Einheit Feibeitsblätter nutzt): was ein Feibeitsblatt ist und wie es funktioniert;
    fett der Hinweis, dass Kolleg:innen das digitale Feibeitsblatt nach Absprache mit Ihnen nutzen können (die Abgaben kämen bei Ihnen an) – sonst
    bearbeiten die Schüler:innen das Notfall-Feibeitsblatt auf dem Tablet als Dokument.
  * je geplanter Sitzung ein Ordner **„Sitzung 1“, „Sitzung 2“ …** (Nummer der Stunde in der Einheit) mit der Präsentation – als PDF und als
    PowerPoint-Datei (jede Folie als Bild, Links anklickbar; Ihre Notizen zu den Folien stehen in den Notizen der Folie, also in der
    Referentenansicht von PowerPoint; den Folientext kann man in PowerPoint nicht ändern) –, den Notizen zu den Folien (eigene PDF), dem Verlaufsplan und allen PDF-Dateien der Sitzung (für Schüler:innen samt Notfall-Feibeitsblättern, Druckliste, Material für die
    Lehrkraft, in der Grundschule samt Bildkarten). In der Präsentation fallen reine Codefolien weg; Materialfolien bleiben, ihre kleine
    Unterricks-Zeile wird überdeckt. Jede Folie trägt unten klein und blass „Copyright Jan-Rickmer Feindt“ (ebenso Leupold-Schema, Erklärung,
    „Fehlende Sitzungen“ und die Verlaufspläne). Ältere Präsentationen mit aufgedrucktem Sitzungscode: der Code wird überdeckt; ein QR-Code zu
    Unterricks kann noch zu sehen sein – das sagt ein Hinweis nach dem Herunterladen. Bei einer Selbstlern-Phase bzw. Vertretung kommt die
    ursprüngliche Planung in den Ordner. Was fehlt (z. B. ein Notfall-Feibeitsblatt oder eine Präsentation), zählt der Dialog „Hinweise zum
    Ordner“ nach dem Herunterladen auf.
  * **„Fehlende Sitzungen.pdf“**, wenn noch nicht alle Stunden geplant sind: die noch nicht geplanten Stunden mit Stundenfrage und grobem Ablauf.
* **Unterricks zurücksetzen** (Einstellungen, ganz unten): **„Alle Unterrichtsinhalte löschen und Unterricks zurücksetzen“**.
  Nur ein Schuljahr sichern und löschen: Karte direkt darüber, siehe „Nachträge vom 29.11.2026 (54–58)“, Punkt „Bisheriges Schuljahr sichern und löschen (55)“.
  * Gelöscht werden alle Unterrichtseinheiten und Sitzungen mit allem, was dazugehört – in der Grundschule auch Verlaufspläne,
    Bildkarten und Elternlinks (die verteilten Links funktionieren danach nicht mehr).
  * Es bleiben: Zugang, Planungsgrundlagen (mit ihren PDF-Dateien), Fach-Einstellungen mit Kursen, Kurseinstellungen (Stundenplan und
    Schülerzahl), die Grundschulkurse, die unterrichtsfreien Tage, KI, Connector, Feibeitsblatt-Verbindung und Schülergeräte. Gelöscht
    werden auch die Links für Kolleg:innen.
    Die Feibeitsblätter und ihre Abgaben bleiben im Feibeitsblatt. Die unterrichtsfreien Tage stehen zum Nachlesen in der Sicherung
    („Unterrichtsfreie Tage.txt“).
  * Zuerst fragt Unterricks Ihr Passwort ab (zwei Fehlversuche sperren wie bei der Anmeldung 30 Minuten). Dann bietet es eine
    Sicherung als ZIP-Datei an: 1. Ebene Fächer, 2. Ebene Einheiten mit der Einheitsdatei, 3. Ebene die Sitzungen, in der
    Reihenfolge der Einheit nummeriert, je als Sitzungsdatei. Sitzungen ohne Einheit liegen in „… - Sitzungen ohne Einheit“.
  * Vertretene Sitzungen bringen ihre ursprüngliche Planung mit (in der Sitzungsdatei unter „archive“ und im Ordner „archiv/“).
  * Die Grundschule liegt im Ordner „Grundschule/<Kurs> - <Einheit>/…“. Ihre Sitzungsdateien enthalten Verlaufsplan, Inhalt und
    Hinweis für die Eltern, Material und Bildkarten mit Erzähltexten; ein ausgefallener Termin steht als eigener Ordner
    „… - Unterricht ausgefallen“. Seit Nachtrag 55 lassen sie sich wieder in die Grundschule laden – nur dort (die des Gymnasiums nur ans
    Gymnasium); die PDF-Verweise im Verlaufsplan zeigen danach auf die neuen PDFs, der Zwischenstopp und die Ausfall-Einträge kommen nicht
    mit („Lies mich.txt“ sagt es).
  * Gelöscht wird erst nach einer letzten Bestätigung mit Kästchen. Dort lässt sich die Sicherung auch erneut herunterladen. Hat sich
    seit der Sicherung etwas geändert (z. B. über Claude), löscht Unterricks nichts und bittet, neu zu sichern.
* **KI-Begriffshilfe:** Während der Stunde können Schüler:innen unter der Live-Präsentation Fachbegriffe kurz und einfach erklären
  lassen – nur nach ihrer Einwilligung, mit der kostenlosen KI; in den Sitzungsdaten abschaltbar. In einer Selbstlern-Phase steht sie ganz
  unten und gibt es bis zur nächsten Sitzung mit Ihnen (siehe „Ohne Lehrkraft: Selbstlern-Phase“). Bitte vor dem Einsatz prüfen, ob
  das an Ihrer Schule zulässig ist (siehe docs/ARCHITEKTUR.md, 4k und 4x) – das gilt ebenso für den Erklär-Chatbot und eingebettete YouTube-Videos.
* **Feibeitsblatt-Entwürfe:** Je Aufgabe steht ein **„Auftrag an die KI“** – keine Musterlösung, sondern Ihre Erwartungen an die Antwort
  (Inhalte, Kriterien, typische Fehler); daraus schlägt die KI des Feibeitsblatts Checkliste und Lösungsteil vor, und beim Abgleich legt sie ihn
  als Maßstab an. Unterricks ergänzt jeden Auftrag um die **altersgemäße Erwartung** der Lerngruppe (z. B. „Jahrgangsstufe
  7: eine kurze, richtige Antwort in eigenen Worten genügt …“), weil das Feibeitsblatt den Jahrgang nicht kennt; im Editor sichtbar und
  änderbar. Seit Nachtrag 66 stehen darunter je Aufgabe die **Checkliste** (Grundlage des KI-Feedbacks – ohne sie gibt es zu Text- und
  Tabellenaufgaben keines) und die **Musterlösung**, am Ende des Entwurfs der **Lösungsteil** (Informationen zur Sachlage, Fachbegriffe) –
  siehe „Nachtrag vom 02.12.2026 (66)“.
  **Links** zu anderen Internetseiten im Material und in der Aufgabenstellung schreiben Sie (und Claude) als `[Linktext](https://…)` oder als
  vollständige Adresse `https://…` – im Feibeitsblatt werden sie anklickbar und öffnen sich für die Schüler:innen in einem neuen Tab; der
  Editor zeigt unter dem Feld, welche Links erkannt wurden (**fett** geht in beiden Feldern mit `**…**`). Schon angelegte Feibeitsblätter
  ändern sich dadurch nicht (Feibeitsblätter sind unveränderlich) – wer dort anklickbare Links möchte, legt das Blatt neu an.
  **Bilder, PDF-Dateien und YouTube-Videos** (Nachtrag 37): Claude kann einer Aufgabe außer Text auch **Bilder und PDF-Dateien dieser
  Sitzung** (hochgeladen oder von Claude als PDF gestaltet) und **YouTube-Videos** als Material mitgeben. Der Entwurf zeigt sie je Aufgabe
  in einer eigenen Gruppe – Bilder mit Vorschau, Anzeige (groß unter der Aufgabenstellung oder klein daneben) und Bildbeschreibung zum
  Vorlesen, PDF-Dateien mit Größe, Videos mit Startzeit und Link; alles lässt sich dort entfernen. Dateien aus **„Nur für die Lehrkraft“**
  sind erlaubt (z. B. ein PDF, das Claude nur für das Feibeitsblatt gestaltet), tragen aber einen Warnhinweis: Im Feibeitsblatt sieht sie
  jede:r mit dem Code. Beim Anlegen überträgt Unterricks die Bilder (verkleinert auf höchstens 1600 px und 500 KB) und die PDF-Dateien
  (höchstens 6 MB je Datei, 20 MB je Blatt) ins Feibeitsblatt; fehlt eine Datei inzwischen oder wird ein gestaltetes PDF noch gedruckt,
  wird das Blatt erst gar nicht angelegt. Scheitert das Übertragen einer Datei, nennt die Bestätigung sie mit „Erneut versuchen“. Videos
  anderer Seiten bleiben Links im Material. Eine Sitzungsdatei nimmt nur die Videos eines Entwurfs mit, keine Bilder und PDF-Dateien.
* **Notfall-Feibeitsblätter:** Zu jedem Feibeitsblatt der Sitzung legt Unterricks automatisch dessen analoges Arbeitsblatt
  (im Feibeitsblatt „Analoges Arbeitsblatt als PDF herunterladen“, dieselbe Datei) als PDF unter „Material – Für Schüler:innen
  zugänglich“ ab, sobald die Sitzung mit dem Feibeitsblatt verbunden ist. Nach dem Bestätigen der Checkliste wird es mit dem
  QR-Code zur Checkliste erneuert; entfernen Sie das Blatt aus der Sitzung, verschwindet auch sein Notfall-Feibeitsblatt. Zum
  Finale eines Escape-Rooms gibt es keines. Die Schüler:innen sehen die Notfall-Feibeitsblätter in einem eigenen, **zugeklappten**
  Kästchen „Notfall-Feibeitsblätter (nur bei technischen Problemen)“ unter dem Material; erst wenn sie es aufklappen, erscheinen der rote
  Hinweis, dass sie nur bei technischen Problemen gedacht sind, und die PDF-Dateien – so öffnen sie zuerst das Material. In den Jahrgängen 5 und 6 (nur analoges
  Material) gibt es keine. **Bestehende Sitzungen**, deren Feibeitsblätter schon vorher verknüpft waren, bekommen ihr
  Notfall-Feibeitsblatt automatisch nachgeholt: Sobald Sie als Lehrkraft angemeldet und mit Feibeitsblatt verbunden sind (gespeicherte
  Verbindung), ergänzt Unterricks die fehlenden im Hintergrund – erzeugt werden sie in Ihrem Browser, lassen Sie Unterricks also
  geöffnet, bis es fertig ist (ein unterbrochener Lauf geht beim nächsten Öffnen weiter). Den Stand sehen Sie unter
  *Einstellungen → Feibeitsblatt*; dort erneuert „Alle prüfen und aktualisieren“ auch veraltete (z. B. nach dem Bestätigen einer
  Checkliste). Haben Sie ein Notfall-Feibeitsblatt „nur für Lehrkräfte“ gestellt, bleibt auch das erneuerte dort.
* **Material erscheint mit seiner Materialfolie (Nachtrag 44):** Hat ein Material für Schüler:innen bzw. ein Feibeitsblatt eine eigene
  Materialfolie in der Präsentation (eine Unterricks-Codefolie, deren Überschrift seinen Titel nennt), sehen die Schüler:innen es erst,
  wenn Sie diese Folie live zeigen – dann erscheint es ohne Neuladen in ihrer Ansicht unter „Material“ (markiert „neu“), das
  Notfall-Feibeitsblatt mit seinem Feibeitsblatt. Einmal freigegeben bleibt es sichtbar, auch nach der Stunde – auch wenn Sie danach
  „Bis hier gezeigt“ setzen. Wurde die Folie nie live gezeigt (auch wenn Sie die Präsentation gar nicht live über Unterricks zeigen, z. B.
  die PDF direkt), wird das Material wie die Präsentation 5 Minuten nach dem Ende der Sitzung frei (nur bis zur markierten letzten
  gezeigten Folie) – in der Stunde selbst geben Sie es dann mit „Jetzt freigeben“ frei. Material ohne eigene Materialfolie, Sitzungen ohne
  Präsentation, ohne Beginn oder Dauer, Selbstlern-Phasen und die Jahrgänge 5/6 bleiben wie bisher. In der Sitzung und in „Ich bin jetzt im
  Unterricht“ steht am Material klein, ab welcher Folie es erscheint bzw. seit wann es sichtbar ist; mit **„Jetzt freigeben“** zeigen Sie
  ein wartendes Material sofort (z. B. wenn der Beamer streikt). Scheitert bei einem iPad das Nachladen (WLAN), versucht die Seite es von
  selbst noch einmal. Der Server gibt wartendes Material auch über die Schnittstelle nicht heraus, und die KI-Begriffshilfe kennt die Codes
  der Feibeitsblätter nicht. Hinweis: Veröffentlichen Sie den Code eines Feibeitsblatts schon vorher im Schulportal, kennen die
  Schüler:innen ihn von dort.
* **Feibeitsblatt aus einer früheren Sitzung (Nachtrag 45):** Ist ein Feibeitsblatt mit dieser Sitzung und mit einer früheren Sitzung
  desselben Kurses verknüpft („Vorhandenes Feibeitsblatt verknüpfen“ oder Claude mit `link_feibeitsblatt`, z. B. nach einem
  Zwischenstopp), steht es bei den Schüler:innen als **„Wieder gebraucht“** mit zwei gleichwertigen Wegen (seit Nachtrag 59, siehe unten):
  **„Ich habe einen Zwischenstand“** – ein Feld für ihre Zwischenstand-PDF, dann „Im Feibeitsblatt weiterarbeiten“: Feibeitsblatt öffnet
  sich in einem neuen Tab mit ihrem Zwischenstand (die PDF geht nur von Tab zu Tab, nie über einen Server). Kann das Feibeitsblatt die
  Übergabe noch nicht, sagt Unterricks nach 10 Sekunden, wie man die PDF dort selbst hochlädt. **„Ich habe noch keinen Zwischenstand“** –
  groß der Code und „Code kopieren und Feibeitsblatt öffnen“ wie bei jedem Feibeitsblatt (z. B. wer gefehlt hat oder von vorn beginnen
  möchte; ersetzt den früheren kleinen Knopf „Von vorn beginnen“). Vor dem ersten Einsatz
  einmal auf einem echten iPad ausprobieren: Safari kann den Unterricks-Tab im Hintergrund anhalten – dann käme die PDF erst an, wenn
  man kurz zu Unterricks zurückwechselt.
* **Anonyme Umfrage in der Präsentation (Nachtrag 46):** Eine Folie der Präsentation kann eine Umfrage sein – mit einer Frage und zwei
  bis sechs Antworten, von denen genau eine wählbar ist. Sie legen die Umfrage beim Erstellen der Präsentation fest: im Stundenverlauf
  (z. B. „Umfrage: …“) oder im Chat mit Claude; Claude baut dann eine Umfragefolie, die Unterricks beim Hochladen erkennt. In der
  Präsentationskarte prüfen, ändern oder ergänzen Sie sie unter **„Umfragefolien“**. Die Schüler:innen stimmen in ihrer Sitzung direkt
  unter der Live-Präsentation ab – **nur solange Sie genau diese Folie zeigen und von jedem Gerät nur einmal**. Die Umfrage ist anonym:
  Gezählt wird nur, wie oft jede Antwort gewählt wurde; welches Gerät was gewählt hat, wird nicht gespeichert. **Etwa 2 Minuten nach
  der ersten Antwort endet die Abstimmung**; ab dann sehen die Schüler:innen das Ergebnis ganz unten in ihrer Sitzung unter
  **„Abstimmungsergebnis“** (aufklappbar, ohne die Seite neu zu laden). Sie sehen in Ihrer Präsentationsansicht live, wie viele
  abgestimmt haben; am Beamer steht nur die Zahl der Antworten, bis Sie – **nach dem Ende der Abstimmung** – **„Ergebnis am Beamer
  zeigen“** wählen. Schon während der Abstimmung zeigt **„Ergebnis schon jetzt für alle zeigen“** die Verteilung am Beamer und auf den
  Geräten der Schüler:innen – die Abstimmung läuft weiter (seit Nachtrag 68, siehe unten). Nach einem Probelauf löschen Sie die Zählung mit „Ergebnis löschen und Umfrage neu öffnen“ (in der
  Präsentationsansicht oder unter „Umfragefolien“). Abgestimmt werden kann nur, solange Ihre Präsentation geöffnet ist. „Je Gerät“ meint das angemeldete Gerät:
  Wer die Daten der Seite löscht und sich neu anmeldet, könnte noch einmal abstimmen.
* **Kurse in Ev. Religion und Ethik (Jg. 5–10, E-Phase):** Je Jahrgang gibt es einen Kurs mit Schüler:innen aus mehreren
  Klassen. **„Neue Klasse / neuer Kurs“** → Fach und Jahrgang → alle Klassen ankreuzen, die im Kurs vertreten sind (später auf der Seite des
  Kurses über „Klassen ändern“ anpassbar). Sitzungen und Einheiten dieses Schuljahres, die bisher in einer dieser Klassen lagen, ziehen dabei in den Kurs um.
  Politik und Wirtschaft bleibt im Klassenverband, die Qualifikationsphase bei GK/LK.
  Ist das Claude-Kontingent erschöpft, plant der Chat **„Backup: Planung mit kostenloser KI“** in derselben Sitzung weiter
  (Groq, danach automatisch Workers AI); „Schulportal-Eintrag erstellen“ baut dann auf diesem Verlauf auf.
* **Ohne Lehrkraft: Selbstlern-Phase** (ersetzt seit dem 15.11.2026 die Krankheitsvertretung, nur Gymnasium): Können Sie zu einer Sitzung
  nicht da sein, klicken Sie in der Sitzung (Karte „Ohne Lehrkraft“) auf **„Präsenz der Lehrkraft nicht möglich – Unterricht in
  Selbstlern-Phase umbauen“**. Wie bei „Stunde mit Claude planen“ wählen Sie Sprachmodell und Aufwand, kopieren den Prompt und öffnen
  claude.ai. Claude liest die Sitzung (`get_lesson`: Thema, Stundenfrage, geplanter Inhalt, Material, Zeile der Einheit), behält
  Lerninhalte und Stundenziel und stellt Ihnen **mindestens drei Ideen** für eine Selbstlern-Sitzung vor, die ganz ohne Lehrkraft
  funktioniert – als Stationen in einer festen Reihenfolge: eine **selbst durchklickbare, erklärende Präsentation**, ein
  **Feibeitsblatt**, ein **KI-Chatbot, dem die Schüler:innen erklären, was sie erarbeitet haben** (er fragt kritisch nach), ein
  **YouTube-Video** (nur ein Video, dessen Link Sie Claude geben – Claude erfindet keine), ein **Escape-Room** nach dem bekannten
  Aufbau, Material oder ein einfacher Arbeitsauftrag. Erst wenn Sie einer Idee **ausdrücklich zustimmen**, legt Claude das Material an und
  stellt die Sitzung mit `save_selbstlern` in einem Schritt um. Muss vorher Material von Hand gelöscht werden (der Connector kann nichts
  löschen), nennt Claude Ihnen im Chat genau welche Dateien (Titel und Bereich) und wartet auf Ihre Bestätigung.
  Beim Umstellen wird die **ursprüngliche Planung archiviert** (Schulportal-Eintrag, Hausaufgabe, Material und Feibeitsblätter, auf
  die keine Station verweist – für die Schüler:innen unsichtbar). Claude schreibt den **Schulportal-Eintrag** für die Selbstlern-Phase neu
  (die Schüler:innen öffnen die Sitzung mit dem Code), und die **Hausaufgabe** lautet: alle Stationen bis zum Beginn der nächsten Stunde
  **mit Ihnen** erledigen (mit Datum, wenn diese Sitzung schon angelegt ist; Selbstlern-Phasen dazwischen zählen nicht) – die
  Schüler:innen sehen sie **von Anfang an**, nicht erst 15 Minuten vor dem Ende. Die Karte **„Selbstlern-Phase“** oben in der Sitzung zeigt,
  was die Schüler:innen ganz oben lesen, den Ablaufplan mit allen Stationen (Material, Video-Link, was dem Chatbot erklärt wird und – nur
  für Sie – woran er eine gute Erklärung erkennt), die Hausaufgabe, einen Hinweis für die Aufsicht, die **Musterlösung** (für die Schüler:innen
  erst ab dem Beginn der nächsten Sitzung, „Jetzt freigeben“ – Nachtrag 63) und die archivierte Planung.
  Feibeitsblätter der Stationen legen Sie dort mit „Feibeitsblatt prüfen und anlegen“ an (beim Escape-Room das Finale). Mit
  **„Wiederherstellen – zurück zur normalen Sitzung“** kehrt die ursprüngliche Planung zurück; das Material der Selbstlern-Phase wird
  dabei gelöscht (der Dialog nennt es). „Ursprüngliche Planung in eine andere Sitzung übernehmen“ kopiert sie z. B. in die nächste Stunde.
  Die Selbstlern-Phase lässt sich mit Claude jederzeit überarbeiten (derselbe Knopf). **Jahrgang 5/6** (keine iPads): derselbe Knopf, aber
  **analoge Stationen** – Laufzettel, Arbeitsblätter je Station und eine Lösungskontrolle auf Ihrer Druckliste (Anzahl = Schülerzahl);
  die Aufsicht teilt nur aus. Die Druckaufträge für den nächsten Arbeitstag kennzeichnen solche Sitzungen mit „Selbstlern-Phase –
  Ausdrucke für die Aufsicht“. Ältere Vertretungsvorschläge bleiben lesbar (verwerfen), ältere aktive Vertretungen lassen sich wie bisher
  wiederherstellen.
  **Das sehen die Schüler:innen (ab Jahrgang 7, mit iPads):** Ganz oben die Erklärung, dass Sie zu dieser Sitzung nicht da sein können und es
  deshalb einen Selbstlern-Unterricht gibt (samt dem Satz von Claude), darunter den **Ablaufplan** – die Stationen nummeriert in der richtigen
  Reihenfolge, je mit Arbeitsauftrag, Minuten und ihrem Element: die **Präsentation** zum Durchklicken im Folienfenster (die Folien entstehen auf
  dem iPad aus der PDF, „Präsentation herunterladen“ darunter), das **Feibeitsblatt** mit „Code kopieren und Feibeitsblatt öffnen“, der
  **Erklär-Chatbot** (die Schüler:innen erklären, der Chatbot fragt nach – eine Rückfrage auf einmal, kurz und in der Sprache des Jahrgangs; „Gespräch
  beenden und Rückmeldung bekommen“ liefert eine kurze Rückmeldung, was gut erklärt war und was sie sich noch einmal ansehen sollten), das
  **YouTube-Video** (erst nach einem Klick eingebettet, siehe unten) und der Escape-Room. Jede Station lässt sich abhaken – das merkt sich nur das
  Gerät. Darunter die **Hausaufgabe** (von Anfang an), weiteres Material, ab dem Beginn der nächsten Sitzung die **Musterlösung** (vorher nur ein
  Hinweis, wann sie erscheint – Nachtrag 63) und **ganz unten die KI-Begriffshilfe** für Fachbegriffe und
  Verständnisfragen (kurz, in der Sprache der Altersgruppe; sie erledigt keine Stationen und keine Hausaufgaben). Es gibt kein Live-Fenster und
  nicht die Präsentation der ursprünglichen Planung. **Erklär-Chatbot und KI-Begriffshilfe gibt es ab dem Beginn der Sitzung bis zum Beginn der
  nächsten Sitzung mit Ihnen** (die Stationen sind bis dahin Hausaufgabe; ist die nächste Sitzung noch nicht angelegt, bis 7 Tage nach dem Ende);
  nach der Abmeldung nach 90 Minuten geht es mit dem Passwort weiter, ein Gespräch beginnt dann neu. Den Schalter für die KI-Begriffshilfe in
  den Sitzungsdaten gibt es weiter; der Erklär-Chatbot gehört zur Station. In Jahrgang 5/6 (auf Papier) sehen die Schüler:innen den Hinweis und die
  Stationen als Schritte, die Hausaufgabe und „Den Laufzettel und die Arbeitsblätter der Stationen bekommst du ausgedruckt.“ – ohne Live-Fenster.
  In keiner Selbstlern-Phase sehen die Schüler:innen die Präsentation der ursprünglichen Planung. Auf der Sitzungsseite sagen auch Hausaufgabe
  („für Schüler:innen von Anfang an sichtbar“, fällig zur nächsten Sitzung mit Ihnen) und Sitzungsdaten, was in der Selbstlern-Phase gilt. Fehlen Sie
  mehrere Tage, nennt der vorgeschlagene Hausaufgaben-Text immer den aktuellen Termin der nächsten Sitzung mit Ihnen (ein eigener Text bleibt, wie er ist).
  **Zusammenspiel:** Endete die vorige Stunde mit einem **Zwischenstopp**, fragt Claude im Chat zur Selbstlern-Phase zuerst, ob der offene Teil
  als Station in die Selbstlern-Phase kommt oder ob darauf verzichtet wird; nach dieser Entscheidung und dem Umstellen verschwindet der Hinweis
  „Die letzte Stunde wurde nicht vollständig beendet“ wie nach einer normalen Planung (nach „Wiederherstellen“ gilt er für die ursprüngliche
  Planung wieder). Planen Sie danach die **nächste Stunde mit Ihnen**, nennt `get_lesson` Claude die Selbstlern-Phase davor samt Stationen und der
  jetzt fälligen Hausaufgabe – Claude fragt Sie, ob die Stunde mit einer kurzen Besprechung der Ergebnisse beginnt. Die Karte „Mitbringen“ einer
  Selbstlern-Sitzung sagt, warum ihre Gegenstände nicht im roten Kasten der Startseite stehen. „Sitzung als Datei herunterladen“ enthält bei einer
  Selbstlern-Phase ihre jetzige Fassung (der Hinweis danach sagt es); die ursprüngliche Planung steht in der großen Sicherung.
  **Datenschutz (für Schüler:innen und Eltern):** Beide KI-Chatbots nutzen dieselben kostenlosen KI-Dienste wie die KI-Begriffshilfe und dieselbe
  Einwilligung (einmal je Sitzung und Gerät, gilt für beide; jederzeit zurücknehmbar). An den KI-Dienst gehen nur der eingetippte Text, das Thema der
  Sitzung und beim Erklär-Chatbot der Auftrag der Station – nie Namen oder eine Kennung des Geräts; Unterricks speichert die Gespräche nicht. Wer
  keine KI nutzen möchte, schreibt die Erklärung ins Heft. Ein **YouTube-Video** lädt die Seite erst nach dem Klick auf „Video von YouTube laden“
  (über youtube-nocookie.com, ohne Vorschaubild); dabei erhält Google unter anderem die IP-Adresse und kann Cookies setzen, Daten können in die USA
  gelangen – so steht es auch über dem Knopf. Die Zustimmung zum Video speichert Unterricks nicht. „Video in neuem Tab öffnen“ öffnet YouTube direkt.
* **Speicher (Fußzeile):** Ganz unten auf jeder Seite der Lehrkräfteansicht steht, wie viel des Speichers von Unterricks belegt ist, z. B.
  **„Speicher: 12 % belegt“**. Es gibt zwei Grenzen: **Dateien** (Material, Präsentationen, Bildkarten, PDFs der Planungsgrundlagen, Podcasts)
  höchstens **9 GB**, die **Datenbank** (Sitzungen, Einheiten, Texte, Chats) höchstens **500 MB** – so bleibt Unterricks im kostenlosen
  Angebot von Cloudflare. Angezeigt wird der knappere der beiden Werte; ein Klick bzw. Antippen zeigt beide („Dateien: 1,1 von 9 GB ·
  Datenbank: 40 von 500 MB“). Ab 80 % erscheint ein Warnsymbol mit dem Hinweis, bei Gelegenheit nicht mehr benötigte Dateien oder Sitzungen
  zu löschen, ab 95 % steht der Wert rot mit „fast voll“ da (bei vollem Dateispeicher lassen sich keine Dateien mehr hochladen). Die Zahl wird
  alle paar Minuten aktualisiert und beim Aufklappen neu abgefragt. Schüler:innen, Eltern und der Beamer sehen sie nie.
* **Nach einem Update von Unterricks:** Ein Tab, der schon vorher offen war, merkt das beim nächsten Seitenwechsel (z. B. beim Klick auf
  eine Sitzung) und lädt sich dann an derselben Stelle neu – Sie müssen nichts tun. Solange ein Dialog offen ist, eine Präsentation läuft
  (auch am Beamergerät und im Live-Fenster der Schüler:innen) oder noch etwas gespeichert, hochgeladen oder heruntergeladen wird, lädt er
  nicht von selbst neu; fehlt dann ein Programmteil, erscheint der Hinweis „Unterricks wurde aktualisiert“ mit „Jetzt neu laden“. Der Knopf
  speichert vorher, was sich speichern lässt (im Escape-Room geht es danach an derselben Stelle weiter); gibt es noch ungespeicherte
  Änderungen, z. B. eine Zusammenfassung in Bearbeitung, lädt er nicht neu, sondern bittet Sie, erst zu speichern.

## Nachträge vom 29.11.2026 (49–53)

* **Vergangene Sitzungen grau (49):** In den Listen der Sitzungen einer Klasse bzw. eines Grundschulkurses und im Wochenkalender sind
  vergangene Sitzungen grau statt farbig – weiter anklickbar. „Vergangen“ heißt: geplantes Ende erreicht (ohne Uhrzeit: Ende des Tages).
* **Schülerzugang ohne Passwort, Schüler-Link, QR-Code (50):** siehe „Bedienung in Kürze“. Die Codefolie der Präsentation zeigt groß
  einen QR-Code zum Schüler-Link der Sitzung und darunter klein den Sitzungscode als Ersatz. Die Einstellung „Schülerpasswort“ ist entfallen.
* **Per Link mit Kolleg:in teilen (51):** neben „Alle Unterlagen dieser Sitzung“ (jede Sitzung) und neben dem ZIP-Knopf „Mit
  Kolleg:innen teilen“ (jede Einheit). Der Dialog fragt nach dem Namen der Kollegin bzw. des Kollegen – jeder Link gehört zu genau einer
  Person – und listet alle Links dieser Sitzung bzw. Einheit mit „Link kopieren“, „zuletzt geöffnet“ und „Deaktivieren“ (danach führt
  der Link sofort ins Leere). Die Ansicht ist nur zum Lesen und Herunterladen: Schulportal-Eintrag bzw. Verlaufsplan, Zusammenfassung,
  Kurzplan, Hausaufgabe, die Titel der Feibeitsblätter und die Dateien (Präsentation, Material für die Lehrkraft, Druckvorlagen,
  Material für die Schüler:innen; Textmaterial als A4-PDF) – immer im aktuellen Stand, bei einer Einheit samt Leupold-Schema und allen
  Sitzungen, auch solchen, die Sie später planen. Nie zu sehen: Ideen, Planungsverlauf (Chat), Sitzungs- und Feibeitsblatt-Codes
  (im Text durch „(Code)“ ersetzt), Abgaben, Freischaltungen und Elternlinks.
* **Fenster nach „Bis hier gezeigt“ (52):** In der Live-Präsentation öffnet „Bis hier gezeigt“ zusätzlich das Fenster „Verlaufsplan und
  Hausaufgabe“: links der Verlaufsplan mit dem neuen Zwischenstopp, rechts „Hausaufgabe zur nächsten Sitzung“ zum Bearbeiten (wird
  gespeichert wie auf der Sitzungsseite), darunter „Eintrag kopieren“ und „Für das Schulportal kopieren“.
* **Neue Sitzungsseite (53):** oben „Ich bin jetzt im Unterricht“, daneben die **To-Do-Liste** (rot mit Stichpunkten, solange etwas offen
  ist: Stunde noch nicht geplant, Feibeitsblatt-Entwurf von Claude noch nicht geprüft und angelegt, ein Feibeitsblatt aus einer früheren
  Sitzung steht im Schulportal-Eintrag, ist mit dieser Sitzung aber noch nicht verknüpft, keine Präsentation hochgeladen; sonst grün „Die
  Sitzung kann so gestartet werden“) und – nur wenn es welche gibt – rot die Gegenstände zum Mitbringen. Darunter links die Zusammenfassung,
  rechts schmal der Sitzungscode mit dem kopierbaren Sitzungslink. Direkt unter der Zusammenfassung das Präsentationsfenster: geplant und
  ohne Präsentation rot „Präsentation mit Claude erstellen“ mit dem Feld zum Hochladen; mit Präsentation „Präsentation für den Unterricht“
  und darunter zugeklappt „Präsentation mit Claude erstellen“. Ist die Stunde geplant, heißt die gelbe Karte „Stunde mit Claude ändern“
  und ist zugeklappt – ihr Prompt enthält die bisherige Planung und lässt Claude zuerst fragen, was umgeplant werden soll.
  „Schulportal-Eintrag und Hausaufgabe“ ist ein Fenster: aufgeklappt, solange der Schulportal-Eintrag in seinem Stand noch nie kopiert
  wurde, sonst zugeklappt. Unten zugeklappt Unterrichtseinheit, Fachbegriffe und „Backup: Planung mit kostenloser KI“, ganz unten „Sitzung
  als Datei“ und „Alle Unterlagen dieser Sitzung“ (Gymnasium; die Grundschule bleibt wie bisher).
* **Startseite (53):** „Druckaufträge für den nächsten Arbeitstag“ ist zugeklappt („Aufklappen (n Dateien)“), an seinem Platz und in
  seiner Farbe. In den 90 Minuten vor der ersten Stunde eines Tages (in der Sie selbst unterrichten) ordnet sich die Startseite um:
  oben der Podcast (nur wenn einer hochgeladen ist), darunter die Gegenstände, die zugeklappte Druckliste, dann Kalender und Rest. Läuft
  laut Termin gerade eine Ihrer Sitzungen, steht ganz oben „Sie sind gerade im Unterricht“ mit „Diese Sitzung öffnen“. Seit Nachtrag 58
  steht all das auf der eigenen Startseite (Menüpunkt „Startseite“).

## Nachträge vom 29.11.2026 (54–58)

* **Wortwolke und Textbündel in der Live-Präsentation (54):** Eine Folie kann eine Wortwolke oder ein Textbündel auslösen (nur in Klassen
  mit iPads, also nicht in Jg. 5/6, nicht in der Grundschule und nicht in einer Selbstlern-Phase). Die Schüler:innen sehen die Fragestellung
  der Folie in ihrer Sitzung und schicken einzeln Begriffe (Wortwolke) bzw. kurze Texte bis 300 Zeichen (Textbündel) – höchstens so viele,
  wie Sie festgelegt haben (Claude fragt beim Planen danach; Vorgabe Wortwolke 3, Textbündel 1; änderbar auf der Sitzungsseite unter
  „Wortwolken- und Textbündelfolien“). Live sehen die Schüler:innen zunächst nur ihre eigenen Einträge – mit **„Einträge für alle sichtbar
  machen“** zeigen Sie alle Einträge sofort am Beamer und auf ihren Geräten (seit Nachtrag 68, siehe unten). Gleiche Begriffe zählen zusammen: häufiger genannte
  stehen größer, gleich häufige gleich groß. In der Präsentationsansicht entscheiden Sie mit Knöpfen, ab wann die Einträge über der Folie am
  Beamer stehen und ab wann nicht mehr, sperren die Eingabe und blenden einzelne Einträge aus (ausgeblendete erscheinen weder am Beamer noch
  bei den Schüler:innen; wieder einblenden geht jederzeit, auch nach der Stunde auf der Sitzungsseite). Mit der nächsten Folie endet die
  Sammlung; blättern Sie zurück, bleibt sie beendet, bis Sie „Wieder öffnen“ wählen. Danach stehen die sichtbaren Einträge ganz unten in der
  Sitzung der Schüler:innen (Reihenfolge: Fachbegriffe → Abstimmungsergebnis → Wortwolke → Textbündel (aufklappbar) → „Bisherige
  Unterrichtssitzungen zu diesem Thema auf Unterricks“). Steht auf einer Folie auch eine Umfrage, gilt die Umfrage. Eine Sammlung ohne einen
  einzigen Eintrag hinterlässt kein Ergebnis und beginnt beim nächsten Zeigen von vorn. Der Server speichert nicht, wer welchen Eintrag
  geschickt hat. Claude kennzeichnet diese Folien laut Präsentations-Prompt mit einer unsichtbaren Zeile in der PDF
  („Unterricks-Wortwolke: Frage | 3“ bzw. „Unterricks-Textbündel: Frage | 1“).
* **Bisheriges Schuljahr sichern und löschen (55):** Einstellungen, Karte direkt über „Unterricks zurücksetzen“, Knopf **„Bisheriges
  Schuljahr sichern und löschen“**. Ein Schuljahr reicht vom 1. August bis zum 31. Juli. Eine Einheit gehört zum Schuljahr ihrer ersten
  Sitzung mit Termin (hat sie keine, zum Beginn in ihren Rahmendaten); ihre Sitzungen gehen mit ihr, auch wenn einzelne ins nächste
  Schuljahr fallen. Sitzungen ohne Einheit gehören zum Schuljahr ihres Termins; Einheiten und Sitzungen ganz ohne Termin gehören zu keinem
  Schuljahr und bleiben. Der Ablauf:
  1. **Schuljahr wählen:** Die Liste nennt jedes Schuljahr mit Einträgen samt Zahlen („2025/26 – 8 Einheiten, 64 Sitzungen“, das laufende
     mit „(laufendes Schuljahr)“); vorausgewählt ist das zuletzt begonnene Schuljahr mit Einträgen. Die Zahl der Einträge ohne Termin steht
     als Hinweis darunter.
  2. **Passwort bestätigen** (Sperren wie bei der Anmeldung).
  3. **Sicherung erstellen und herunterladen** – mit Fortschritt, jederzeit abbrechbar (auch mit Esc oder beim Verlassen der Seite); bis
     dahin wird nichts gelöscht. Die ZIP-Datei **„Unterricks - Schuljahr 2026-27 - Sicherung - <Datum>.zip“** enthält „Lies mich.txt“
     (Aufbau, wie man wieder lädt, was fehlt) und zwei Ordner, je Fach bzw. „Grundschule“ unterteilt:
     * **„1 - Wieder in Unterricks laden“**: je Einheit die Datei von „Einheit als Datei herunterladen“ (z. B. „8B - Wahlen.zip“),
       dazu die ursprüngliche Planung vertretener Sitzungen, und für Sitzungen ohne Einheit je Lerngruppe ein Ordner „… - Sitzungen ohne
       Einheit“ mit je einer Sitzungsdatei. Wieder laden (die ZIP-Dateien dafür nicht entpacken): eine neue Einheit anlegen und „Einheit aus
       Datei laden“ wählen bzw. in einer Sitzung „Sitzung aus Datei laden“ – auch in der Grundschule.
     * **„2 - Zum Teilen mit Kolleg-innen“**: je Einheit genau die Datei von „Unterrichtseinheit mit KollegInnen teilen“. Fehlen Absätze
       oder sind Stunden noch nicht geplant, steht das in „Lies mich.txt“.
  4. **Erst danach „Jetzt löschen?“** mit den Zahlen, „Sicherung erneut herunterladen“, den Dateien, die in der Sicherung fehlen, einem
     Hinweis, wenn das Schuljahr noch läuft, und einem Kästchen. Hat sich seit der Sicherung an den Einheiten oder Sitzungen dieses
     Schuljahres etwas geändert (z. B. über Claude), löscht Unterricks nichts und bittet, die Sicherung neu zu erstellen. Die Dateien der
     gelöschten Sitzungen verschwinden danach in Runden; wird das unterbrochen, geht es beim nächsten Öffnen der Einstellungen weiter.

  Gelöscht werden nur die Einheiten und Sitzungen dieses Schuljahres mit allem, was an ihnen hängt: Materialien, Präsentationen,
  Planungsverläufe, Schulportal-Einträge bzw. Verlaufspläne, Hausaufgaben, Drucklisten, Verknüpfungen und Entwürfe von Feibeitsblättern,
  Vertretungen, Ergebnisse von Umfragen, Wortwolken und Textbündeln, die Freischaltungen der Schüler:innen, die Links für Kolleg:innen zu
  diesen Einheiten und Sitzungen, in der Grundschule auch Bildkarten und Elternlinks. Ein Podcast geht nur mit, wenn an seinem Tag danach
  keine Sitzung mehr liegt (er gilt für den ganzen Unterrichtstag). Es bleiben: Zugang, Kurse mit Stundenplänen (auch die Grundschulkurse),
  Planungsgrundlagen, unterrichtsfreie Tage, KI-, Connector- und Feibeitsblatt-Einstellungen, die Einheiten und Sitzungen anderer
  Schuljahre und alles ganz ohne Termin; die Feibeitsblätter selbst bleiben im Feibeitsblatt.
* **Grundschule: Einheiten und Sitzungen wieder laden (55):** „Einheit als Datei“ (Planungsseite der Einheit) und „Gesicherte Einheit
  laden“ (in „Planung mit Claude“, solange die Einheit keine Sitzungen hat) gibt es jetzt auch in der Grundschule, auf der Sitzungsseite
  der Grundschule ganz unten im Raster die Karte **„Sitzung als Datei“** („Sitzung als Datei herunterladen“ mit dem aktuellen Stand der
  Felder, „Sitzung aus Datei laden“ mit Rückfrage). Geladen wird nur innerhalb derselben Schulform (eine Datei der Grundschule nur in die
  Grundschule, eine des Gymnasiums nur ans Gymnasium – sonst eine klare Meldung). Beim Laden einer einzelnen Sitzung bleiben ihr Datum,
  Beginn und Dauer; beim Laden einer Einheit bleiben ihre Rahmendaten, die Termine verteilt Unterricks neu, und bei „Einheit festlegen und
  Sitzungen anlegen“ bekommt jede Sitzung ihren Inhalt. Mit kommen jeweils Verlaufsplan, Inhalt
  und Hinweis für die Eltern, Hausaufgabe, Zusammenfassung und Kurzplan, Gegenstände zum Mitbringen, die PDFs je Bereich (samt „Auch
  ausdrucken“), die Bildkarten mit Erzähltexten, Freigabe für die Eltern und Druckangaben und die Druckliste – Datumsangaben angepasst.
  Die PDF-Verweise im Verlaufsplan zeigen danach auf die neuen Dateien; ein Verweis auf eine PDF, die es im Kurs nicht gibt, wird zu ihrem
  Namen (der Bericht nennt ihn). Das Umschreiben zählt nicht als neue Planung: Zusammenfassung und Kurzplan aus der Datei gelten weiter als
  passend. Nicht mit kommen der Zwischenstopp einer gehaltenen Stunde und die Ausfall-Einträge; ein Ausfall-Eintrag lässt sich auch nicht
  aus einer Datei füllen. Die Bilder der Bildkarten erstellt Unterricks beim nächsten Öffnen der Sitzung bzw. der Startseite.
* **Kerncurriculum Sekundarstufe I als Planungsgrundlage (56):** Unter *Planungsgrundlagen → Fach* gibt es beim Hochladen die Art
  **„Kerncurriculum Sekundarstufe I“** (direkt nach dem Schulcurriculum; optional nur für einzelne Jahrgänge 5–10). Unterricks erkennt
  Abschnitte je Doppeljahrgang („Jahrgangsstufen 7/8“ gilt für 7 und 8) bzw. je Jahrgang – „am Ende der Jahrgangsstufe 6“ zählt zu 5/6,
  „… 8“ zu 7/8, „… 9/10“ bzw. „… 10“ (das Ende der Sekundarstufe I, auch „9 bzw. 10“, „9 (G8) bzw. 10 (G9)“ – auch über zwei Zeilen
  umbrochen) zu 9/10 – und die allgemeinen Teile (Kompetenzen und Bildungsstandards, auch die am Ende der Sekundarstufe I in jeder dieser
  Formen, Inhaltsfelder samt „Inhaltlichen Konzepten“ und „Schwerpunktsetzungen“, Einführung, Synopsen u. Ä.), die für alle Jahrgänge 5–10
  gelten. Geprüft an den hessischen Kerncurricula Sek I des Gymnasiums (Ethik, Politik und Wirtschaft, Ev. und Kath. Religion, Biologie):
  Die Kopfzeilen der Seiten (Fachname, Ministerium, Seitenzahl) stören nicht – auch nicht, wenn Seiten aus der PDF gelöscht wurden oder nur
  ein Ausschnitt (z. B. nur die Synopsen) hochgeladen wird –, umbrochene Überschriften werden zusammengesetzt,
  Kap. 6 („… am Ende der Jahrgangsstufe 9/10“) gilt für 9 und 10, 7.1 für 5 und 6, 7.2 für 7 und 8, die Synopsen (Kap. 8) für alle; wo
  Kap. 7 entfällt (Politik und Wirtschaft), gelten in 5–8 die allgemeinen Teile. Findet es keine Jahrgänge, sagt ein Hinweis, dass das ganze
  Dokument für alle Jahrgänge 5–10 gilt; jede Seitenangabe lässt sich korrigieren. Die Übersicht meldet es in den Jahrgängen 5–10 jedes
  Fachs (auch in Kursen wie 8-K) als fehlend („Kerncurriculum Sekundarstufe I <Fach>“), solange keins mit Seiten für diesen Jahrgang
  vorliegt – nie in der E- und Q-Phase (dort gilt das KCGO) und nie in der Grundschule. Claude bekommt es dort über `get_planning_basis`
  mit (nach dem Schulcurriculum; wird der Text zu lang, entfallen zuerst seine allgemeinen Teile, dann seine Jahrgangsseiten – nie das
  Schulcurriculum). `get_lesson`, `get_unit`, „Stunde mit Claude planen“ und der Prompt der Selbstlern-Phase nennen es in den Jahrgängen
  5–10; die Absätze für Kolleg:innen nehmen die zentrale Kompetenz dort vorrangig daraus.
* **Lerngruppe mit mehreren Einheiten (57):** Hat eine Klasse (Gymnasium) bzw. ein Kurs (Grundschule) mehr als eine Unterrichtseinheit,
  steht jede aufklappbar da: die laufende aufgeklappt und mit „aktuell“ gekennzeichnet, alle anderen zugeklappt; abgeschlossene stehen
  grau unter „Abgeschlossen“. Laufen zwei, ist die zuletzt begonnene offen; zwischen zwei Einheiten (z. B. in den Ferien) ist die als
  Nächstes beginnende offen, ohne „aktuell“. Eine einzige Einheit bleibt eine feste Karte, solange sie nicht abgeschlossen ist. Auf der Seite der Lerngruppe gibt es „Per Link mit Kolleg:in teilen“:
  Der Dialog fragt zuerst, welche der Einheiten geteilt wird (vorausgewählt die aktuelle); der Link gehört dann fest zu dieser Einheit.
* **Ansicht für Kolleg:innen:** Bei einer geteilten Einheit stehen die aufklappbaren Sitzungen oben, die Angaben zur Einheit
  (Leupold-Schema, Ablauf) darunter.
* **Startseite (58):** Menüpunkt **„Startseite“** ganz vorn; nach der Anmeldung landen Sie dort. Sie zeigt für beide Schulformen „Sie sind
  gerade im Unterricht“, die Druckaufträge, die Gegenstände zum Mitbringen, den Wochenkalender und den Podcast. Alle Klassen und Kurse
  beider Schulen stehen im Menü unter „Klassen & Unterrichtseinheiten“ (siehe unten).

## Nachtrag vom 30.11.2026 (59)

* **Wieder gebrauchtes Feibeitsblatt – zwei Wege (59):** Ist ein Feibeitsblatt mit dieser und einer früheren Sitzung desselben Kurses
  verknüpft (Nachtrag 45), sehen die Schüler:innen unter „Material“ zwei gleichwertige Kästen – auf dem iPad nebeneinander, am Handy
  untereinander. **„Ich habe einen Zwischenstand“:** Zwischenstand-PDF wählen und „Im Feibeitsblatt weiterarbeiten“ wie bisher.
  **„Ich habe noch keinen Zwischenstand“** – etwa, wer in der früheren Sitzung gefehlt hat oder von vorn beginnen möchte: groß der
  Feibeitsblatt-Code und der Knopf „Code kopieren und Feibeitsblatt öffnen“ (kopiert den Code und öffnet das Feibeitsblatt in einem neuen
  Tab, dort den Code einfügen – wie bei jedem Feibeitsblatt; am Feibeitsblatt selbst ändert sich nichts). Der kleine Knopf „Von vorn
  beginnen“ ist entfallen. Der einleitende Satz lautet jetzt „Dieses Feibeitsblatt gab es schon in einer früheren Sitzung. Wähle einen der
  beiden Wege:“ – er behauptet nicht mehr, dass jede:r das Blatt schon kennt. Erscheint das Blatt erst mit seiner Materialfolie, steht
  „neu“ wie bei jedem Material direkt am Titel. Auf Ihrer Sitzungsseite und in den Texten für Claude (Connector, Zwischenstopp) stehen
  beide Wege.

## Nachtrag vom 30.11.2026 (60)

* **Konzentrationsaufgabe in Jahrgang 4 anders aufgebaut (60):** In Kursen des Jahrgangs 4 besteht nur noch die **erste Seite** aus
  Ausmalbildern (zwei – das dritte Ausmalbild entfällt). Die **zweite Seite** hat oben die „normalen“ Konzentrationsaufgaben für alle Kinder, die
  das Blatt bekommen: zwei oder drei **Rätsel**, etwas leichter (etwa wie Jahrgang 3) – neben Lückentext, Ankreuzaufgabe und Suchsel auch
  **Zuordnen mit Linien**, ein **kleines Kreuzworträtsel** oder ein **Silbenrätsel**; Claude wählt passend zur Stunde und wechselt von Stunde zu
  Stunde ab. Die **untere Hälfte** gehört wie bisher zur **roten Karte** (Lückentext mit 5–6 Sätzen, 4–5 Aussagen zum Ankreuzen, Suchsel 9 × 9
  mit 6–8 Wörtern, die Karte im Seitenrand mit dem Satz „Diese Aufgaben sind nur Pflicht, wenn du eine rote Karte bekommen hast.“). Jahrgang 1–3
  bleiben unverändert. Wie beim Aufbau vom 23.11.2026 gilt das nur für neu geplante bzw. überarbeitete Konzentrationsaufgaben.
  * **Damit es sicher auf zwei Seiten passt** (nach einer Prüfung überarbeitet): Die Vorgaben für Claude legen Schrift (13 pt), Zeilen- und
    Kästchenmaße, Abstände und die **Länge** jedes Satzes, jeder Aussage und jedes Begriffs fest (z. B. unten höchstens 26 Zeichen je Satz ohne die
    Lücke). Oben gibt es nur zwei Aufteilungen: **zwei Rätsel nebeneinander** oder **drei** – Lückentext, Ankreuzaufgabe und Zuordnen, das dritte
    davon klein (3 Paare bzw. 3 Aussagen) über die ganze Breite darunter. Das Kreuzworträtsel hat immer die Form mit **Lösungswort** (Wörter
    untereinander), jede Aufgabe genau eine kurze Arbeitsanweisung mit Symbol als Überschrift. Mit den größten erlaubten Mengen braucht die zweite
    Seite so 263 von 272 mm, und nichts ragt über den Rand (gedruckt wie bei Unterricks). Ist eine Konzentrationsaufgabe trotzdem zu voll, rutscht
    der Teil mit der roten Karte geschlossen auf eine dritte Seite, und Unterricks meldet es beim Ablegen.
  * **Ergänzungen von Claude** (so von Ihnen nicht gesagt): die Überschriftzeile über den Rätseln (z. B. „Rätsel zu <Thema>“), die gestrichelte
    Linie über dem Teil der roten Karte, dass mindestens eines der Rätsel oben Zuordnen, Kreuzworträtsel oder Silbenrätsel ist (damit oben nicht
    dieselben Arten wie unten stehen) und dass sich oben und unten keine Sätze, Aussagen oder gesuchten Wörter wiederholen; aus Platzgründen außerdem
    die beiden festen Aufteilungen oben und das Kreuzworträtsel nur mit Lösungswort.

## Nachtrag vom 30.11.2026 (61)

* **„Unterricht starten“ – die Stunde Schritt für Schritt am Smartphone (Grundschule):** In „Ich bin jetzt im Unterricht“ steht ganz oben
  der grüne Knopf **„Unterricht starten“**, darunter eine Zeile, wie viele Schritte es sind und woher sie kommen. Er öffnet eine Ansicht über
  den ganzen Bildschirm, gedacht fürs Handy im **Hochformat** (quer geht auch): oben die Phase und „Schritt 7 von 23“, in der Mitte groß
  **genau eine Sache** – ein kurzer Stichpunkt, was Sie sagen oder tun –, unten **„zurück“** links und **„weiter“** rechts.
  * **Vorlesen:** Statt des Stichpunkts steht **„Lehrkraft liest vor:“** mit dem Text zum Vorlesen; daneben klein die **Bildkarte**, die Sie
    dabei hinlegen („Bildkarte 3 von 8 jetzt hinlegen“).
  * **Austeilen:** „Austeilen:“ mit einer kleinen Ansicht der ersten Seite des **Arbeitsblatts** und „„…“ öffnen“ (neuer Tab). Die kleinen
    Ansichten lädt Unterricks erst beim Öffnen – beim ersten Mal kann das ein, zwei Sekunden dauern.
  * **Wer schreibt die Schritte?** **Claude** – beim Planen („Stunde mit Claude planen“) als Letztes, nachdem der Verlaufsplan gespeichert ist,
    der **„Ablauf Schritt für Schritt“**: die ganze Stunde als Folge kurzer Schritte; den Vorlesetext teilt Claude dabei so auf, dass jeder
    Abschnitt zu genau einer Bildkarte gehört. Ohne diesen Ablauf (z. B. bei älteren Sitzungen) oder wenn er nicht mehr passt (Verlaufsplan,
    Vorlesetext oder Bildkarten danach geändert), macht Unterricks die Schritte **automatisch**: jede Zeile des Verlaufsplans ist ein Schritt,
    ein Vorlesetext steht dann am Stück da, darunter alle Bildkarten dieser Phase als kleine nummerierte Leiste. Die Zeile unter dem grünen
    Knopf sagt, was gilt – „23 Schritte – Ablauf von Claude.“ bzw. „… automatisch aus dem Verlaufsplan (jede Zeile ein Schritt).“, bei einem
    veralteten Ablauf mit dem Grund. Ein Zwischenstopp macht den Ablauf nicht ungültig. Ändern Sie mit Claude später den Verlaufsplan, schreibt
    Claude den Ablauf neu (Unterricks erinnert Claude daran).
  * **„Unterricht hier beenden“** (immer zu sehen, rote Umrandung): Nach einer Rückfrage kommt der **Zwischenstopp** in den Verlaufsplan, und
    zwar **vor** die Stelle des gerade gezeigten Schritts – dieser Schritt und alles danach gelten als nicht geschafft, die nächste Stunde
    beginnt dort (Eltern sehen wie bisher nur das Material bis zum Zwischenstopp). Ist es der erste Schritt einer Phase, kommt der Zwischenstopp vor
    ihre Überschrift – von dieser Phase ist dann nichts geschafft. Steht schon einer im Verlaufsplan, wird er verschoben.
    Nach dem letzten Schritt („Geschafft – das war der letzte Schritt.“) entfernt der Knopf einen vorhandenen Zwischenstopp – alles ist geschafft.
  * **Mitten in einer Geschichte** (Vorlesen mit Bildkarten): Der Zwischenstopp steht immer vor einer **ganzen Zeile** des Verlaufsplans, und die
    Vorlesezeile („Lehrkraft liest … vor.“) ist **eine** Zeile, auch wenn sie im Ablauf mehrere Schritte (Abschnitte) hat – für den Verlaufsplan und
    die Eltern gilt sie deshalb **ganz als offen**. Endet die Stunde mitten in der Geschichte (z. B. bei Bildkarte 4 von 8), setzt „Unterricht hier
    beenden“ den Zwischenstopp mit dem **Vermerk „weiter bei Bildkarte 4“** (Ihre Entscheidung vom 30.11.2026) („⏸ Zwischenstopp – weiter bei Bildkarte 4“; die Rückfrage sagt
    „In der nächsten Stunde geht es mit Bildkarte 4 weiter.“) – beim Planen der nächsten Stunde knüpft Claude genau dort an, statt die Geschichte
    von vorn zu lesen. Beim **ersten** Abschnitt der Geschichte gibt es keinen Vermerk (sie beginnt dann ohnehin von vorn; die Rückfrage sagt „Die Zeile
    mit diesem Schritt umfasst die Schritte 3 bis 6 – sie gilt ganz als nicht geschafft.“). Ist die Vorlesezeile die erste Zeile ihrer Phase, steht der
    Zwischenstopp vor der Überschrift der Phase. Am Verlaufsplan zeigt der rote Reiter dann „Zwischenstopp – bis hierher geschafft, weiter bei
    Bildkarte 4“; beim Kopieren und in der Elternansicht entfällt die Zeile wie jeder Zwischenstopp. Der Vermerk entsteht nur hier – automatische
    Schritte (der Vorlesetext am Stück) setzen den Zwischenstopp ohne Vermerk.
  * **„Präsentation minimieren und an dieser Stelle später wieder aufrufen“** (oben): zurück zur kompakten Ansicht; dort steht „Weiter bei
    Schritt 7 von 23 …“, und der grüne Knopf führt genau dorthin zurück („Von vorn beginnen“ fängt neu an). Die Stelle merkt sich **dieses
    Gerät** (12 Stunden) – auch nach dem Neuladen; war der Ablauf offen, öffnet er sich gleich wieder. Ändert sich der Ablauf inzwischen (z. B. Claude
    schreibt ihn neu), sucht Unterricks denselben Schritt bzw. dieselbe Zeile des Verlaufsplans. Auf dem Server wird dabei nichts
    gespeichert, ein anderes Gerät beginnt deshalb bei Schritt 1. Die Zurück-Taste (Android), das Zurückwischen (iPhone) und Esc minimieren ebenso.
  * Solange der Ablauf offen ist, bleibt der Bildschirm an (wo der Browser das erlaubt). Mit einer Tastatur blättern auch die Pfeiltasten.
  * **Nur für Sie:** Der Ablauf erscheint nie bei Eltern, Kindern oder Kolleg:innen. Er reist nicht mit „Sitzung als Datei“ und der Sicherung mit –
    nach dem Laden gelten die automatischen Schritte, bis Claude ihn neu schreibt.
  * **Ergänzungen von Claude** (so nicht von Ihnen gewünscht, leicht zu entfernen): die Rückfrage vor „Unterricht hier beenden“, „Von vorn
    beginnen“, der Bildschirm bleibt an, die Zurück-Taste minimiert.
* **„claude.ai öffnen“ (61):** In „Präsentation mit Claude erstellen“ steht neben „Prompt für die Präsentation kopieren“ klein der Link
  „claude.ai öffnen“ (neuer Tab) – den kopierten Prompt fügen Sie dort gleich ein.

## Nachtrag vom 01.12.2026 (62)

* **Infokästen in Feibeitsblättern – Claude setzt sie selbst ein (62):** Infokästen sind Texte zwischen den Aufgaben (vor einer Aufgabe oder
  am Ende) mit einem Titel in großer, fetter Schrift, einem Text darunter (**fett** und Links wie beim Material) und einer zarten Fläche – keine
  Aufgaben. Claude legte sie bisher nicht selbst an, sondern bat Sie darum oder schrieb den Text in die Aufgabenstellung. Jetzt steht im Prompt
  „Stunde mit Claude planen“ und im Prompt zur Selbstlern-Phase (Ihre Entscheidungen): Claude setzt Infokästen **von sich aus ein, wo sie
  helfen** – z. B. eine kurze Einleitung oder Situation vor Aufgabe 1, ein Hinweis oder Tipp, eine Überleitung oder ein Schlusswort –, nicht
  bei jedem Blatt und nicht statt Material, und legt sie mit dem Entwurf gleich mit an. **Farbe sparsam:** meist keine, nur für einen
  besonderen Hinweis (z. B. Gelb für einen Tipp). Die Entwurfsliste nennt die Zahl („2 Aufgaben · 2 Infokästen · Entwurf von Claude“).
* **Im Entwurf ganz bearbeiten (62):** Unter „Prüfen und anlegen“ steht jeder Infokasten an seiner Stelle als „Infokasten 2 · vor Aufgabe 2“
  bzw. „· nach der letzten Aufgabe“. Sie ändern Titel, Text und Hintergrund wie bisher und jetzt auch die **Stelle**: mit der Auswahl
  „Stelle“ (vor Aufgabe 1 … nach der letzten Aufgabe) springt er direkt dorthin, mit **↑/↓** rückt er einen Schritt (an einer Aufgabe vorbei
  an die Stelle davor bzw. danach – so ordnen Sie auch zwei Kästen an derselben Stelle). „+ Infokasten davor“, „+ Infokasten am Ende“ und
  „Entfernen“ bleiben. **Von Claude so entschieden:** Verschieben Sie eine **Aufgabe** mit ↑/↓, bleiben die Infokästen, wo sie sind (die
  Einleitung vor Aufgabe 1 bleibt oben) – bisher wanderten sie mit der Aufgabe. Entfernen Sie eine Aufgabe, rücken ihre Infokästen vor die
  nächste (bzw. ans Ende vor die Kästen dort). Mit der Tastatur bleibt der Fokus beim verschobenen Kasten bzw. der verschobenen Aufgabe.
* **Hinweis bei einem älteren Feibeitsblatt (62):** Übernimmt Ihr Feibeitsblatt die Infokästen nicht (eine ältere Version des Feibeitsblatts
  übergeht sie still), sagt die Bestätigung „Feibeitsblatt angelegt“: „Ihr Feibeitsblatt hat die Infokästen nicht übernommen – vermutlich eine
  ältere Version des Feibeitsblatts. Die Infokästen fehlen im Blatt.“

## Nachtrag vom 02.12.2026 (63)

* **Besprechung im Plenum nach jeder Arbeitsphase (63, Gymnasium, Jahrgänge 5–13):** Ihr Wunsch steht jetzt in jedem Prompt, mit dem Claude eine
  Stunde am Gymnasium plant: „Stunde mit Claude planen“ bzw. „Stunde mit Claude ändern“ (auch nach einem Zwischenstopp), der Chat der Plattform
  („Backup: Planung mit kostenloser KI“) und das Überarbeiten einer Einheit nach unterrichtsfreien Tagen, wenn dabei eine Stunde neu geplant wird.
  Wortlaut für Claude: „Plane nach jeder Arbeitsphase (Arbeitsblatt, Partner- oder Gruppenarbeit, Feibeitsblatt) eine kurze Besprechung der
  Ergebnisse im Plenum ein – auch nach einem Feibeitsblatt, obwohl das KI-Feedback die Antworten schon rückmeldet: Die Lösungen werden kurz
  besprochen und verdeutlicht; die Besprechung gibt gezielt Raum für Fragen und ermöglicht den Schüler:innen Sicherung und Verständnis. Halte die
  Ergebnisse an geeigneter Stelle als Schaubild oder als Tabelle fest – leicht gekürzt und teilweise exemplarisch, wo das sinnvoll ist (als Tafelbild
  bzw. Material für die Lehrkraft). Im Schulportal-Eintrag steht die Besprechung als eigener Stichpunkt der Arbeitsphase (z. B. „Ergebnisse im Plenum
  besprechen, Fragen klären“) oder als eigene Phase.“ In Jahrgang 5/6 (keine Feibeitsblätter) ohne den Teil zum Feibeitsblatt. **Nicht** in der
  Grundschule, nicht in der Planung einer ganzen Einheit (dort stehen nur Stundenfrage und grober Ablauf) und nicht in der Selbstlern-Phase (Sie sind
  dann nicht da – die nächste Stunde mit Ihnen beginnt auf Nachfrage von Claude ohnehin mit einer Besprechung, jetzt mit der Musterlösung, siehe unten).
* **Präsentation (63):** Der Prompt „Präsentation mit Claude erstellen“ verlangt zu **jeder Arbeitsphase** – auch nach einem Feibeitsblatt – eine
  Sicherung im Plenum: zuerst eine **Gerüst-Folie** mit dem leeren Schaubild bzw. der leeren Tabelle, die die Klasse gemeinsam füllt (mit Raum für
  Fragen), danach die **Ergebnis-Folie** mit den Lösungen (leicht gekürzt, teils exemplarisch). In Ihren Notizen zur Gerüst-Folie steht, wie Sie die
  Besprechung führen, z. B. „Lehrkraft: Sammelt Fragen zur Arbeitsphase, klärt sie und füllt die Tabelle gemeinsam mit der Klasse.“
* **Musterlösung nach einer Selbstlern-Phase (63):** Baut Claude eine Sitzung in eine Selbstlern-Phase um, legt es jetzt auch eine **Musterlösung**
  an – Pflicht, wenn die Stationen Aufgaben mit Lösungen haben: die Lösungen der Stationen bzw. Aufgaben, leicht gekürzt und teils exemplarisch, bei
  einem Feibeitsblatt die erwarteten Inhalte. Die Schüler:innen sehen sie **erst ab dem Beginn der nächsten Sitzung dieser Lerngruppe** (Ihr Wortlaut:
  „sobald die danach folgende Sitzung startet“) – vorher weder in der Liste noch über einen Link. „Nächste Sitzung“ heißt: die nächste, nicht
  ausgefallene Sitzung derselben Klasse bzw. desselben Kurses nach dieser (Datum und Beginn; ohne Uhrzeit ab 0 Uhr ihres Tages), **auch wenn sie
  selbst wieder eine Selbstlern-Phase ist**. Unterricks rechnet das bei jedem Abruf neu: Verschieben Sie die nächste Sitzung, gilt der neue Termin.
  * **Ihre Karte „Selbstlern-Phase“** zeigt den Abschnitt **„Musterlösung“** mit dem Zustand – „für die Schüler:innen ab Do, 03.12.2026, 10:00 Uhr
    (Beginn der nächsten Sitzung)“, „noch keine folgende Sitzung – wird freigegeben, sobald die nächste Sitzung dieser Lerngruppe beginnt“ bzw.
    „für die Schüler:innen sichtbar …“ – und solange sie wartet den Knopf **„Jetzt freigeben“** (mit Rückfrage; sofort sichtbar, lässt sich nicht
    zurücknehmen). Gibt es noch keine folgende Sitzung, gibt Unterricks sie nicht von selbst frei – dann „Jetzt freigeben“. In der Materialliste trägt
    sie das Abzeichen „Musterlösung – …“. Ältere Selbstlern-Phasen ohne Musterlösung bleiben, wie sie sind.
  * **Die Schüler:innen** sehen unter dem Material die Karte **„Musterlösung“** – vorher nur „Die Musterlösung erscheint hier zu Beginn der nächsten
    Sitzung (Do, 03.12.2026, 10:00 Uhr).“ (ohne Titel), danach die Datei zum Herunterladen mit „Vergleiche deine Ergebnisse aus der Selbstlern-Phase mit
    der Musterlösung.“ Eine geöffnete Seite zeigt sie zum Beginn der nächsten Sitzung von selbst (nach „Jetzt freigeben“ beim nächsten Neuladen bzw.
    Zurückkehren auf die Seite).
  * **Jahrgang 5/6** (keine iPads): Die Musterlösung liegt ebenfalls beim Material für die Schüler:innen (nicht auf der Druckliste – sonst teilte die
    Aufsicht sie am Tag der Selbstlern-Phase aus) und erscheint in der Schüleransicht für zu Hause erst ab der nächsten Sitzung. Für die Besprechung
    drucken Sie sie bei Bedarf über „Herunterladen“ aus; planen Sie die nächste Stunde mit Claude, nennt `get_lesson` die Musterlösung, und Claude kann
    sie für die Besprechung auf die Druckliste dieser Sitzung legen (die Karte sagt das).
  * **Claude** legt sie mit `add_material_pdf` an (`selbstlern: true`, `musterloesung: true`, bereich „schueler“; nie in einer Station oder in
    `material` von `save_selbstlern` – beides lehnt Unterricks mit einer klaren Meldung ab). `save_selbstlern` und `get_lesson` nennen sie mit dem
    Freigabetermin (fehlt sie, erinnert die Antwort daran), und `get_lesson` der nächsten Stunde mit Ihnen nennt sie für die Besprechung.
  * **„Wiederherstellen“** löscht sie wie alles Material der Selbstlern-Phase; „Ursprüngliche Planung … übernehmen“ kopiert sie nicht. **„Sitzung als
    Datei“** (auch in der Sicherung) enthält sie gekennzeichnet (`musterloesung: true`) als Material **nur für die Lehrkraft** – geladen wird eine
    normale Sitzung, die Schüler:innen sähen sie dort sonst sofort (der Hinweis nach dem Herunterladen sagt es). „Alle Unterlagen dieser Sitzung“
    legt sie in den Ordner „Material für die Lehrkraft“. Kolleg:innen mit einem Freigabe-Link sehen sie wie anderes Material.
  * **Von Claude so entschieden** (so nicht von Ihnen gesagt): der Hinweis für die Schüler:innen vor der Freigabe, die Rückfrage vor „Jetzt freigeben“,
    „Jetzt freigeben“ auch, wenn die nächste Sitzung schon angelegt ist, der Weg in Jahrgang 5/6 und die Musterlösung als Material nur für die
    Lehrkraft in der Sitzungsdatei.

## Nachtrag vom 02.12.2026 (64)

* **Foto vom Tafelbild in die Sicherungsfolie (64, Gymnasium):** Halten Sie die Ergebnisse einer Besprechung an der Tafel fest, fotografieren Sie
  das Tafelbild mit dem Handy – Unterricks setzt das Foto in eine freie Fläche der Gerüst-Folie (Sicherungsfolie, siehe Nachtrag 63): **sofort am
  Beamer und bei den Schüler:innen** (auch auf ihren iPads in der Live-Ansicht) und **später in der PDF**, die sie mit „Diese Präsentation
  herunterladen“ speichern.
  * **Welche Folien:** Der Prompt „Präsentation mit Claude erstellen“ bittet Claude jetzt, auf jeder Gerüst-Folie eine Fläche frei zu lassen und sie
    – unsichtbar wie die Zeile „Unterricks-Phase: …“ – mit einer Zeile **„Unterricks-Sicherung: Foto 52 20 44 72“** zu kennzeichnen (Abstand links,
    Abstand oben, Breite, Höhe in Prozent der Folie). Unterricks liest die Zeile beim Hochladen der PDF. Fehlen die Zahlen oder sind sie unbrauchbar,
    nimmt Unterricks die rechte Hälfte unter der Überschrift. **Nur neu erstellte Präsentationen** haben solche Folien; ältere bleiben, wie sie sind
    (ohne QR-Code). Die Ergebnis-Folie, andere Folien und Codefolien bekommen nie eine Fläche.
  * **QR-Code unten rechts – nur für Sie:** Auf jeder Sicherungsfolie zeigt Unterricks in der unteren rechten Ecke einen kleinen QR-Code mit der
    Beschriftung „Foto vom Tafelbild“ – im **Beamerfenster**, am **Beamergerät** und in Ihrer **Präsentationsansicht**, nie bei den Schüler:innen.
    Am Beamer verschwindet er, sobald ein Foto da ist; in Ihrer Präsentationsansicht bleibt er (zum Neu-Aufnehmen). Der QR-Code enthält kein
    Geheimnis (der Raum sieht ihn): Er öffnet die Adresse `https://unterricks.janrickmer.de/#/lk/tafel/<Sitzung>/<Folie>`, und die Seite verlangt
    Ihre Anmeldung als Lehrkraft. Sind Sie auf dem Handy nicht angemeldet, kommt erst die Anmeldung, danach führt Unterricks Sie direkt zurück.
  * **Upload-Seite am Handy („Foto vom Tafelbild“):** oben Sitzung und Folie („Folie 5: Gewaltenteilung · Phase 3 (Sicherung)“), darunter die Folie,
    wie sie gerade aussieht – die freie Fläche gestrichelt mit „Hier erscheint das Foto.“ –, der Hinweis **„Fotografieren Sie nur das Tafelbild – ohne
    Schüler:innen.“** und zwei große Knöpfe **„Foto aufnehmen“** (öffnet die Kamera) und **„Bild auswählen“** (Galerie bzw. Dateien). Unterricks
    verkleinert das Foto auf Ihrem Gerät (höchstens 2000 Pixel lange Seite, JPEG bis 1,5 MB, ohne Aufnahmeort), zeigt es mit „Bereit zum Hochladen:
    …“ und lädt es mit **„Hochladen“** hoch (Fortschritt in Prozent). Danach: **„Das Foto ist auf Folie 5 eingebaut.“** Je Folie gibt es ein Foto –
    ein neues ersetzt das bisherige; **„Foto entfernen“** (mit Rückfrage) nimmt es wieder heraus. Ein Bild, das der Browser nicht öffnen kann
    (z. B. HEIC), meldet die Seite mit einem Tipp („Maximale Kompatibilität“ in den Kamera-Einstellungen).
  * **Sitzungsseite:** In der Karte der Präsentation steht – nur, wenn sie Sicherungsfolien hat – **„Fotos vom Tafelbild (k von n Sicherungsfolien mit
    Foto)“** (aufklappbar): je Sicherungsfolie eine Zeile mit Miniatur, „Folie n: Überschrift“, „Hochgeladen um 10:42 Uhr · 2000 × 1500 Pixel · 412 KB“
    bzw. „Noch kein Foto.“, dem Link **„Neu aufnehmen“** bzw. „Foto aufnehmen“ (öffnet die Upload-Seite in einem neuen Tab) und **„Entfernen“** (mit
    Rückfrage). In der Folienleiste tragen Sicherungsfolien das Schild „Sicherung“.
  * **Downloads mit Foto:** „Diese Präsentation herunterladen“ und das Folienfenster der Schüler:innen nach der Sitzung, „PDF ansehen“ auf der
    Sitzungsseite, die Downloads unter „Unterricht starten“, die Notizen-PDF (Anmerkungen zu den Folien) und „Alle Unterlagen dieser Sitzung“ (PDF,
    PowerPoint, Notizen) enthalten das Foto auf seiner Folie. Unterricks setzt es dafür im Browser in die PDF ein; die gespeicherte Original-PDF
    bleibt unverändert. Klappt das Einsetzen nicht, kommt die PDF wie bisher ohne Foto.
  * **Bewusst ohne Foto:** der Teilen-Ordner und die PowerPoint für Kolleg:innen (eine Vorlage – das Tafelbild gehört zu dieser Lerngruppe) und der
    Freigabe-Link für Kolleg:innen. **„Sitzung als Datei“** (auch in der Sicherung) enthält die Fotos als JPEG bei „Material nur für die Lehrkraft“
    („Foto vom Tafelbild – Folie 5 – Gewaltenteilung.jpg“); beim Laden in eine andere Sitzung erscheinen sie **nicht** auf den Folien (sonst sähe eine
    andere Lerngruppe das Tafelbild dieser Stunde) – der Hinweis nach dem Herunterladen sagt es.
  * **Datenschutz:** Das Foto geht an keine KI. Es liegt bei Cloudflare (R2) wie die Folienbilder, erreichbar nur über kurz gültige, signierte Links –
    für die Schüler:innen nur bis zur freigegebenen Folie. Löschen Sie die Präsentation oder laden Sie eine neue hoch, sind auch die Fotos weg.
  * **Von Claude so entschieden** (so nicht von Ihnen gesagt): die Rückfall-Fläche (rechte Hälfte unter der Überschrift), der QR-Code am Beamer nur,
    solange kein Foto da ist, die Größe des Fotos (2000 Pixel, 1,5 MB), die Sitzungsdatei ohne Foto auf den Folien und der Teilen-Ordner ohne Foto.

## Nachtrag vom 02.12.2026 (65)

* **Fachbegriffe je Phase (65, Gymnasium Jg. 5 bis Q4):** Claude hinterlegt beim Planen zu jedem Fachbegriff, **in welcher Phase und an welchem Stichpunkt** des
  Schulportal-Eintrags er vorkommt (`update_lesson` mit `fachbegriffe`, je Begriff `phase` und `stichpunkt`; ohne Stichpunkt bzw. 0 = die Phase allgemein). Die
  Schüler:innen sehen einen Begriff gegen Ende der Sitzung (wie bisher ab 2 Minuten vor dem Ende) **nur, wenn seine Stelle erreicht wurde** – also vor dem
  Zwischenstopp steht (Ihre Antwort: „erreicht“ = am Zwischenstopp; er entsteht auch automatisch aus den gezeigten Folien). Ohne Zwischenstopp sehen sie alle.
  Begriffe nicht erreichter Phasen erscheinen gar nicht (auch nicht ihre Zahl). Setzen oder verschieben Sie den Zwischenstopp später, folgt die Ansicht beim
  nächsten Laden der Seite.
  * **Genaue Regel (von Claude so festgelegt):** Eine Stelle ist erreicht, wenn ihre Zeile vor der Zeile „⏸ Zwischenstopp“ steht – beim Stichpunkt seine Zeile, bei der
    Phase allgemein ihre Überschrift (die Phase wurde also angefangen). „--> Nächste Stunde“ zählt nicht als Zwischenstopp.
  * Ältere Begriffe **ohne Stelle** gelten wie bisher als „immer“. Ändert sich der Schulportal-Eintrag so, dass es eine Stelle nicht mehr gibt, gilt der Begriff ebenfalls
    als „immer“ (er geht nie still verloren); die Antwort von `save_schulportal_entry` und `get_lesson` sagen es Claude.
  * **Auf Ihrer Sitzungsseite** steht unter jeder Definition die Stelle („Stelle: Phase 2 · Stichpunkt 1 – „…““) und gelb, welche Begriffe wegen des Zwischenstopps
    nicht angezeigt werden. Unter „Bearbeiten“ wählen Sie die Stelle je Begriff aus den Phasen und Stichpunkten des gespeicherten Eintrags (oder „immer“).
  * **Nächste Stunde:** `get_lesson` und der Prompt „Stunde mit Claude planen“ der nächsten Sitzung nennen im Abschnitt zum Zwischenstopp „Fachbegriffe der nicht
    geschafften Phasen (den Schüler:innen noch nicht gezeigt): …“ – Claude kann sie dort aufnehmen.
* **„Inhalte dieser Sitzung“ (65, Gymnasium Jg. 5 bis Q4):** Claude schreibt beim Planen **zu jeder Phase einen Text** für die Schüler:innen – in der Sprache des
  Jahrgangs, in der du-Form, etwa 3 bis 8 Sätze –, der genau erklärt, was sie in dieser Phase an Fachwissen lernen (neues Werkzeug `save_phasentexte`, nach dem
  Schulportal-Eintrag; optional mit einer kurzen inhaltlichen Überschrift). **Am Zwischenstopp** fügt Unterricks die Texte der **abgeschlossenen** Phasen zur
  PDF „Inhalte dieser Sitzung“ zusammen (schlicht, A4, mit Stunde, Fach, Lerngruppe und Termin) und druckt sie wie Claudes Material auf dem Server. **Ohne
  Zwischenstopp** entsteht sie **nach dem Ende der Sitzung mit allen Phasen** (Ihre Antwort). Die Schüler:innen finden sie in ihrer Ansicht der Sitzung **direkt unter
  der Präsentation** als eigene Karte – erst, sobald sie gedruckt ist, und nicht noch einmal in der Liste „Material“.
  * **Abgeschlossen** heißt: Überschrift und alle Stichpunkte der Phase stehen vor dem Zwischenstopp (steht er mitten in einer Phase, fehlt diese Phase noch).
  * **Wann sie entsteht:** bei jedem Speichern des Schulportal-Eintrags, das den Zwischenstopp setzt, verschiebt oder entfernt – von Hand, aus der Präsentation, beim
    Wiederherstellen einer Selbstlern-Phase oder beim Laden einer Sitzungsdatei –, wenn Claude die Phasentexte speichert, und ohne Zwischenstopp beim **ersten Öffnen der
    Sitzung nach ihrem Ende** (durch eine Schülerin, einen Schüler oder Sie; Unterricks hat keinen Zeitplan). Eine offene Schülerseite lädt zum Ende ohnehin neu und fragt
    danach kurz nach, bis die PDF da ist.
  * **Nie zwei:** Jede Änderung ersetzt dieselbe Datei. Neu gedruckt wird nur, wenn sich die Menge der abgeschlossenen Phasen (oder ein Text bzw. die Sitzungsdaten)
    ändert – wandert der Zwischenstopp innerhalb einer Phase, bleibt die PDF. Rückt er nach vorn (weniger Phasen), ist die bisherige PDF bis zum neuen Druck ausgeblendet;
    kommen Phasen dazu, bleibt sie bis dahin sichtbar. Steht der Zwischenstopp ganz am Anfang, gibt es keine PDF.
  * **Scheitert der Druck** (Drucker ausgelastet, Tageskontingent), versucht Unterricks es erneut: Ihre Sitzungs- und Startseite drucken sie nach, und jedes Öffnen der
    Sitzung frühestens zwei Minuten später ebenso – keine Seite wartet darauf. Lehnt der Drucker die Seite ab, steht die Meldung auf Ihrer Sitzungsseite.
  * **Ihre Sitzungsseite** zeigt zugeklappt unter den Fachbegriffen die Karte **„Inhalte dieser Sitzung“**: ob es Phasentexte gibt (zu welchen Phasen, ob der Eintrag danach
    geändert wurde), den Stand der PDF („Für die Schüler:innen sichtbar mit Phasen 1 und 2 – erstellt am …“, „wird gerade erstellt …“, „Der Druck ist gescheitert …“) mit
    „Herunterladen“ und zum Lesen die Texte selbst (offene Phasen mit „noch offen“). Die Texte ändert Claude („Stunde mit Claude ändern“). Die PDF steht nicht in Ihrer
    Materialliste und lässt sich nicht von Hand löschen. Ändert Claude später den Schulportal-Eintrag, erinnert die Antwort von `save_schulportal_entry` an neue Phasentexte.
  * **Nicht in einer Selbstlern-Phase** (Sie sind nicht da, die Phasen wurden nicht unterrichtet – zur Sicherung gibt es die Musterlösung aus Nachtrag 63) und nicht in der
    Grundschule (dort gibt es keine Schüleransicht). **„Sitzung als Datei“** und die Sicherung enthalten die Phasentexte (und die Stellen der Fachbegriffe), nie die PDF –
    sie entsteht in der Zielsitzung neu. **„Alle Unterlagen dieser Sitzung“** enthält die PDF bei den Materialien der Schüler:innen.
  * **Prompt:** „Stunde mit Claude planen“ bzw. „… ändern“ hat einen Speicherschritt direkt nach den Fachbegriffen; „Einheit mit Claude überarbeiten“ (nach
    unterrichtsfreien Tagen) erinnert daran, Phasentexte und Stellen der Fachbegriffe bei geänderten Einträgen neu zu speichern.
* **Von Claude so entschieden** (so nicht von Ihnen gesagt, leicht zu ändern): die genaue Regel für „erreicht“ und „abgeschlossen“ (oben), „--> Nächste Stunde“ ist kein
  Zwischenstopp, Stellen, die es nicht mehr gibt, zählen als „immer“, die optionale Überschrift je Phase, keine PDF in der Selbstlern-Phase, das Ausblenden einer PDF mit
  zu vielen Phasen bis zum neuen Druck, kein automatischer neuer Versuch, wenn der Drucker die Seite ablehnt, und die Karte auf Ihrer Sitzungsseite.

## Nachtrag vom 02.12.2026 (66)

Das Feibeitsblatt wurde umgebaut (Ihr Wunsch vom 02.12.2026): Das **KI-Feedback gleicht die Antworten nur noch mit der von Ihnen bestätigten
Checkliste ab** – je Punkt grün (erfüllt) oder rot (noch nicht), je Aufgabe bis zu fünfmal (Lückentext dreimal, danach wird das richtige Wort
vorgesagt), auf Wunsch mit „Ausführlicheren Hinweisen“. **Ohne bestätigte Checkliste gibt es zu Text- und Tabellenaufgaben kein KI-Feedback.** Eine
finale KI-Rückmeldung nach der Abgabe gibt es nicht mehr; stattdessen bekommen die Schüler:innen eine **Lösungs-PDF** mit der Checkliste, einer
**Musterlösung je Aufgabe**, **„Informationen zur Sachlage“** und bis zu 8 **Fachbegriffen** mit kurzer Erklärung (zusammen der **Lösungsteil**). Der
„Auftrag an die KI“ bleibt: Grundlage für die Vorschläge und Maßstab beim Abgleich. Unterricks plant jetzt damit:

* **Claude plant Checkliste und Lösungsteil gleich mit (66):** Im Prompt „Stunde mit Claude planen“, im Prompt der Selbstlern-Phase und in der
  Beschreibung von `propose_feibeitsblatt` steht, wie das Feibeitsblatt jetzt rückmeldet. Claude legt je Text-, Tabellen- und Foto-Aufgabe eine
  **Checkliste** an (`checkliste`: 1–6 kurze, prüfbare Punkte in Du-Form, z. B. „Du nennst zwei Ursachen.“, höchstens 8 zu je 160 Zeichen, nur was
  Aufgabe und Auftrag verlangen) und eine **Musterlösung** (`musterloesung`, höchstens 4000 Zeichen: so könnte eine Antwort aussehen, die die
  Aufgabe erfüllt und alle Punkte beachtet – altersgemäß), zum Blatt die **Informationen zur Sachlage** (`sachlage`, höchstens 3000 Zeichen) und bis zu
  8 **Fachbegriffe** (`fachbegriffe`: Begriff höchstens 80, Erklärung höchstens 600 Zeichen und vier Sätze). Beim Lückentext entfallen Checkliste und
  Musterlösung (dort prüft das Feibeitsblatt je Lücke). Die Checkliste ist nach dem Anlegen über den QR-Code des Notfall-Feibeitsblatts öffentlich;
  Musterlösung, Sachlage und Fachbegriffe sehen die Schüler:innen erst nach der Abgabe. Fehlt etwas, sagt die Antwort von `propose_feibeitsblatt` es
  Claude. Dasselbe gilt für „Feibeitsblatt-Entwurf aus dem Chat“ und das Finale eines Escape-Rooms der Selbstlern-Phase. Die **Fachbegriffe des
  Feibeitsblatts** sind nicht dieselben wie die Karteikarten „Fachbegriffe dieser Sitzung“ (die bleiben, wie sie sind).
* **Im Entwurf (66):** Unter „Prüfen und anlegen“ steht je Aufgabe (nicht beim Lückentext) unter dem Auftrag an die KI das Feld **„Checkliste (eine
  Zeile je Punkt)“** – mit der Zahl der Punkte bzw. dem Hinweis „Noch keine Punkte – ohne Checkliste gibt es zu dieser Aufgabe kein KI-Feedback.“ – und
  **„Musterlösung“**; am Ende des Entwurfs der Abschnitt **„Lösungsteil“** mit „Informationen zur Sachlage“ und 8 Zeilen Fachbegriff + Erklärung.
  Zu lange Punkte oder eine Erklärung ohne Begriff meldet der Editor, bevor gespeichert oder angelegt wird.
* **Anlegen (66):** „Feibeitsblatt jetzt anlegen“ überträgt Checkliste und Lösungsteil aus dem Entwurf gleich ins Feibeitsblatt – sie gelten damit als
  bestätigt (die Rückfrage vor dem Anlegen sagt es und nennt Aufgaben, denen die Checkliste noch fehlt). Mitgeschickt wird die Jahrgangsstufe der
  Lerngruppe (das Feibeitsblatt schreibt danach altersgemäß) und ob die Inhalte von einer KI stammen (Entwurf von Claude, aus dem Chat oder der
  Selbstlern-Phase). Danach erneuert Unterricks das Notfall-Feibeitsblatt (mit Checkliste samt QR-Code).
* **„Feibeitsblatt angelegt“ – nicht mehr „optional“ (66):** Fehlt dem Entwurf die Checkliste (oder ließ sie sich nicht übertragen), führt der Dialog
  durch **„Checkliste bestätigen“**: „Checkliste vorschlagen lassen“ (die KI des Feibeitsblatts schlägt vor) oder „Checkliste selbst schreiben“, prüfen,
  ändern, „Checkliste bestätigen“. Danach folgt **„Lösungsteil bestätigen“** genauso (Musterlösung je Aufgabe, Sachlage, Fachbegriffe). Was schon
  übertragen ist, steht dort mit Haken; ein gescheitertes Übertragen bietet die Inhalte aus dem Entwurf gleich zum erneuten Bestätigen an. Ist die KI
  gerade nicht verfügbar, sagt der Dialog es ruhig, und Sie schreiben die Punkte selbst.
* **Fehlende Checklisten sichtbar (66):** Im Abschnitt „Feibeitsblatt“ der Sitzung steht an jedem verknüpften Blatt, dem etwas fehlt, z. B.
  „Checkliste fehlt bei 2 Aufgaben – dort gibt es kein KI-Feedback.“ bzw. „Lösungsteil fehlt – …“ mit dem Knopf **„Checkliste und Lösungsteil
  ergänzen“** bzw. „Lösungsteil ergänzen“ (dieselben Schritte). Unterricks fragt das Feibeitsblatt dafür einmal je Anzeige (nur wenn verbunden); ein
  älteres Feibeitsblatt kennt die Angaben nicht – dann steht dort nichts.
* **Weiteres (66):** „Abgaben ansehen“ zeigt das neue KI-Feedback als letzten Stand je Punkt („✓ erfüllt“ / „✗ noch nicht“, Zahl der Prüfungen,
  ausführlichere Hinweise); ältere Abgaben wie bisher. Die Wartezeit auf die finale KI-Rückmeldung erscheint nur noch bei einem älteren Feibeitsblatt.
  Eine **Sitzungsdatei** nimmt die bestätigte Checkliste und den Lösungsteil eines vorhandenen Blattes mit in den Entwurf. Das Begleitdokument
  „Erklärung – Das ist ein Feibeitsblatt“ für Kolleg:innen beschreibt das neue Verhalten.
* **Von Claude so entschieden:** Inhalte aus einer Sitzungsdatei gehen ohne den Vermerk „KI-Vorschlag“ ins Feibeitsblatt (Unterricks weiß nicht, woher
  sie stammen); bei Foto-Aufgaben bietet Unterricks Checkliste und Musterlösung an (sie stehen nur in der Lösungs-PDF, Fotos gehen nie an eine KI); ein
  Blatt nur mit Lückentexten braucht keine Checkliste.

## Nachtrag vom 03.12.2026 (67)

Ihr Wunsch: „Ich möchte, dass Claude beim Anlegen des Feibeitsblattes auch den Vorschlag für die Checkliste und auch die Musterlösungen generiert, da
ich den anderen KI-Systemen für diese verantwortungsvolle Aufgabe nicht traue. Die Checkliste soll konkret sein und nicht allgemein gehalten. Außerdem
möchte ich, dass ich durch einen Button bei einem bestehenden Feibeitsblatt Checkliste und Musterlösungen mithilfe von Claude ändern kann.“ – und: „Beim
Erstellen eines Feibeitsblattes soll man als Lehrkraft keinen Auftrag mehr an die KI formulieren, sondern Vorschläge für die Checkliste, die für die
Schüler genutzt wird.“ Ihre Entscheidungen: nur über Unterricks und claude.ai (kein eigener Schlüssel für Claude), die KI des Feibeitsblatts als
Notlösung, Ihre Punkte konkretisieren und ergänzen, auch in Unterricks, die Checkliste konkret, der Knopf in Unterricks und im Feibeitsblatt.

* **Kein „Auftrag an die KI“ mehr (67):** Claude plant Feibeitsblätter (Prompt „Stunde mit Claude planen“, Selbstlern-Phase, Escape-Room-Finale,
  `propose_feibeitsblatt`, „Feibeitsblatt-Entwurf aus dem Chat“) ohne `ki_auftrag`, dafür mit einer **konkreten Checkliste** – jeder Punkt nennt die
  erwarteten Inhalte selbst (z. B. „Du nennst den Anstieg der Mieten als Folge.“ statt „Du nennst zwei Folgen.“) – und einer Musterlösung je Aufgabe.
  Im Entwurf heißt das Feld jetzt **„Vorschläge für die Checkliste (optional)“**: Was Sie dort schreiben, geht als Ihre Vorschläge ins Feibeitsblatt;
  ohne eigene Vorschläge stehen dort die Punkte der Checkliste. Der früher automatisch angehängte Absatz „Altersgemäße Erwartung …“ fällt weg – die
  Jahrgangsstufe geht mit der Checkliste ins Feibeitsblatt. Ältere Entwürfe und Chats mit `ki_auftrag` lassen sich weiter übernehmen.
* **Checkliste und Lösungsteil von Claude kommen als „von Claude“ an (67):** Legen Sie einen Entwurf von Claude an (aus claude.ai oder der Selbstlern-Phase),
  überträgt Unterricks Checkliste und Lösungsteil mit dem Vermerk „von Claude“; das Feibeitsblatt zeigt ihn an. Entwürfe aus dem Chat der Plattform tragen
  ihn nicht.
* **„Checkliste und Musterlösungen mit Claude“ (67):** eine neue Seite in Unterricks (`#/lk/feibeitsblatt/<Code>`, auch nach der Anmeldung wieder dort).
  Sie erreichen sie über den Knopf **„Checkliste und Musterlösungen mit Claude“** an jedem verknüpften Blatt einer Sitzung, im Schritt „Checkliste
  bestätigen“ nach dem Anlegen („Mit Claude schreiben (empfohlen)“) und aus dem Feibeitsblatt selbst („Checkliste und Musterlösungen mit Claude schreiben“
  im Checklisten-Editor, „Mit Claude überarbeiten“ in den Blattdetails) – jeweils in einem neuen Tab. Die Seite liest das Blatt aus dem Feibeitsblatt (dafür
  braucht Unterricks die Verbindung zum Feibeitsblatt; ist sie gesperrt, entsperren Sie sie dort mit Ihrem Unterricks-Passwort), zeigt den Stand (Checkliste
  und Lösungsteil, von wem) und fragt: Jahrgangsstufe (vorgeschlagen aus der verknüpften Sitzung) und Ihr Wunsch an Claude (optional). **„Mit Claude
  schreiben“** legt eine Überarbeitung an und öffnet den bekannten Dialog „Prompt kopieren“; in claude.ai liest Claude das Blatt mit
  `get_feibeitsblatt_revision`, schreibt die konkrete Checkliste, die Musterlösungen, „Informationen zur Sachlage“ und Fachbegriffe und speichert sie mit
  `save_feibeitsblatt_revision` – im Feibeitsblatt ändert sich dadurch noch nichts. Zurück auf der Seite (sie sieht beim Zurückkehren nach, oder „Nach
  Claudes Vorschlag sehen“) prüfen und ändern Sie alles und klicken **„Bestätigen und ins Feibeitsblatt übertragen“**; „Vorschlag verwerfen“ löscht ihn.
  Überarbeitungen speichert Unterricks 30 Tage (Datenbank in der EU-Jurisdiktion), ohne Abgaben oder Daten von Schüler:innen.
* **Die KI des Feibeitsblatts nur noch als Notlösung (67):** Im Schritt „Checkliste bestätigen“ bzw. „Lösungsteil bestätigen“ steht Claude zuerst; „Notlösung:
  von der KI des Feibeitsblatts vorschlagen lassen“ und „… selbst schreiben“ bleiben. Ein Vorschlag der Notlösung ist als „Vorschlag der KI des
  Feibeitsblatts (Notlösung, nicht Claude)“ gekennzeichnet.
* **Von Claude so entschieden** (so nicht von Ihnen gesagt, leicht zu ändern): Claude speichert seinen Vorschlag in Unterricks, bestätigt wird er immer
  von Ihnen; zu Text- und Tabellenaufgaben verlangt `save_feibeitsblatt_revision` eine Checkliste, allgemein klingende Punkte meldet es Claude nur als
  Hinweis; Hinweise an die KI in Ihren Vorschlägen (z. B. „Die Lösung darf genannt werden.“) werden keine Punkte; die Seite schlägt die Jahrgangsstufe
  aus der verknüpften Sitzung vor; Überarbeitungen werden nach 30 Tagen gelöscht.

## Nachtrag vom 06.12.2026 (68)

* **Änderung 1 – Antworten vorzeitig für alle sichtbar (Umfrage, Wortwolke, Textbündel; Gymnasium mit iPads):** Ihr Wunsch: „Während Umfragen oder Wortwolken
  in einer Live-Präsentation laufen, sind die Antworten noch nicht für die Schüler auf ihren Geräten und am Beamer sofort sichtbar. Das ist auch gut so. Allerdings
  soll es bei diesen Folien einen Button geben, mit dem die Lehrkraft die Antworten vorzeitig für alle sichtbar schalten kann, sodass diese auch am Beamer sichtbar
  sind.“ Der Knopf steht in Ihrer **Präsentationsansicht** im Feld unter der Folie (auch, wenn Sie die Präsentation aus „Ich bin jetzt im Unterricht“ starten; das
  Beamergerät selbst steuert nichts).
  * **Umfrage:** Solange abgestimmt wird, heißt der Knopf **„Ergebnis schon jetzt für alle zeigen“**. Danach zeigen Beamerfenster bzw. Beamergerät und die Geräte
  der Schüler:innen die Verteilung (Balken mit Zahl und Prozent) – sie **wächst mit jeder weiteren Stimme live mit**. Die Abstimmung **läuft weiter**: Wer noch
  nicht abgestimmt hat, kann es weiter tun; sie endet wie bisher etwa 2 Minuten nach der ersten Antwort. Am Beamer steht unter den Balken „· Abstimmung läuft“, bei
  den Schüler:innen unter der Frage der Kasten **„Zwischenstand“** („Deine Lehrkraft zeigt das Ergebnis schon jetzt allen – es wächst mit jeder Stimme. Wer was
  gewählt hat, sieht niemand.“), nach dem Ende dort „Ergebnis“ – und wie bisher ganz unten unter „Abstimmungsergebnis“. Mit **„Ergebnis für alle verbergen“**
  nehmen Sie es wieder zurück (am Beamer und auf den Geräten). Nach dem Ende heißt derselbe Knopf wie bisher „Ergebnis am Beamer zeigen“ bzw. „… ausblenden“.
  * **Wortwolke und Textbündel:** Neben „Am Beamer zeigen“ steht **„Einträge für alle sichtbar machen“**. Die Einträge erscheinen sofort am Beamer und bei den
  Schüler:innen unter „Deine Begriffe“ bzw. „Deine Texte“ als **„Alle Begriffe“** (die Wolke) bzw. **„Alle Texte“** – neue Einträge kommen live dazu, ausgeblendete
  erscheinen nirgends. **„Einträge auf den Schülergeräten verbergen“** nimmt sie dort wieder weg; am Beamer bleiben sie, bis Sie „Am Beamer ausblenden“ wählen (das
  nimmt beides zurück).
  * **Wie bisher:** Die nächste Folie beendet das Zeigen (blättern Sie zurück, ist es wieder verborgen), ebenso „Ergebnis löschen“ („Sitzungscode zeigen“ seit
    Nachtrag 73 nicht mehr).
  Anonym bleibt alles: Die Schüler:innen bekommen nur Zahlen bzw. Einträge, nie, wer was gewählt oder geschickt hat. Vor dem Sichtbarschalten gibt der Server ihnen
  auch über die Schnittstelle nichts davon heraus.
  * **Nebenbei behoben:** Das Eingabefeld der Wortwolke auf den Schülergeräten stand seit Nachtrag 54 ohne seitlichen Rand und zentriert (wie die Wolke selbst) – jetzt
  ist es wie das Feld der Umfrage gesetzt.
  * **Von Claude so entschieden** (so nicht von Ihnen gesagt, leicht zu ändern): die Rücknahme („Ergebnis für alle verbergen“ verbirgt bei der Umfrage auch den Beamer –
  vor dem Ende gibt es kein Ergebnis nur am Beamer; „Einträge auf den Schülergeräten verbergen“ lässt den Beamer stehen, denn dort konnten Sie die Einträge schon
  bisher jederzeit zeigen und verstecken), dass das Zeigen mit der nächsten Folie endet, bei der Umfrage ein Knopf an der Stelle des bisher wirkungslosen
  „Ergebnis am Beamer zeigen“ und die Wortlaute der Knöpfe.
* **Änderung 2 – Verlaufsplan bis zum Zwischenstopp kopieren (Gymnasium):** Im Fenster **„Verlaufsplan und Hausaufgabe“**, das sich nach **„Bis hier gezeigt“** in der
  Präsentation öffnet (Nachtrag 52), heißt der Kopierknopf jetzt **„Eintrag bis zum Zwischenstopp kopieren“** und kopiert **nur den Teil vor dem Zwischenstopp** – das, was
  in dieser Stunde geschafft wurde –, wie bisher ohne interne Markierungen und fertig fürs Schulportal. Darunter steht klein: „Kopiert wird nur der Teil vor dem Zwischenstopp –
  das, was in dieser Stunde geschafft wurde (ohne „--> Nächste Stunde“).“ Die Rückmeldung lautet „Eintrag bis zum Zwischenstopp kopiert – im Schulportal einfügen.“
  * **„--> Nächste Stunde“** fällt im kopierten Teil weg: Steht der Zwischenstopp direkt vor der ersten Phase für die nächste Stunde (alles Geplante geschafft), stünde die
    Markierung sonst ohne Inhalt am Ende; steht er mitten im Teil für die nächste Stunde (Sie waren schneller), wurde auch das in dieser Stunde gemacht.
  * **Ohne Zwischenstopp** (z. B. „Letzte Folie gezeigt – alle Folien freigegeben“) heißt der Knopf wie bisher „Eintrag kopieren“ und kopiert alles. Steht der Zwischenstopp ganz
    am Anfang, kopiert der Knopf nichts und sagt „Vor dem Zwischenstopp steht noch nichts – es wurde nichts kopiert.“
  * **Unverändert:** „Eintrag kopieren“ auf der Sitzungsseite (der ganze Eintrag ohne Zwischenstopp-Zeile) und „Für das Schulportal kopieren“ (Hausaufgabe). Das kopierte Stück
    zählt wie bisher als „Eintrag kopiert“ (das Fenster „Schulportal-Eintrag und Hausaufgabe“ ist beim nächsten Öffnen zugeklappt). In der **Grundschule** gibt es dieses
    Fenster nicht (dort keine Präsentation und kein „Bis hier gezeigt“) – also auch keinen solchen Knopf.
* **Änderung 3 – Fachwissen für die Lehrkraft (Gymnasium Jg. 5 bis Q4):** Beim Planen einer Sitzung hinterlegt Claude jetzt einen **kurzen, sachlichen Text (etwa 150 bis
  300 Wörter)** mit den **Grundzügen des Fachwissens, das Sie brauchen, um die Inhalte dieser Stunde zu erklären** – für Sie, nicht für die Schüler:innen (`update_lesson` mit
  `fachwissen_lehrkraft`, gern zusammen mit der Zusammenfassung; nicht in der Grundschule).
  * **Sitzungsseite:** aufklappbare Karte **„Fachwissen für die Lehrkraft“** unter „Stunde mit Claude planen/ändern“ (vor „Schulportal-Eintrag und Hausaufgabe“), zugeklappt
    mit der Wortzahl im Kopf („105 Wörter“ bzw. „noch leer“). Aufgeklappt: der Text in Absätzen, „Stand: …“, „Bearbeiten“ (Textfeld mit Zeichen- und Wortzähler, Strg/⌘+Enter
    speichert; leeren und speichern = löschen). Hat Claude inzwischen eine neue Fassung gespeichert, fragt die Seite wie bei der Zusammenfassung, welche gelten soll. Wurde der
    Schulportal-Eintrag danach geändert, steht „Der Schulportal-Eintrag wurde danach geändert – das Fachwissen passt vielleicht nicht mehr ganz.“ (ein Zwischenstopp zählt nicht).
  * **„Ich bin jetzt im Unterricht“:** zugeklappt und unaufdringlich direkt unter dem Verlaufsplan (nur, wenn es einen Text gibt) – zum schnellen Nachlesen in der Stunde.
  * **Podcast zum Unterrichtstag:** Der Quelltext enthält je Sitzung nach ihrem Ablauf den Abschnitt „Fachwissen für die Lehrkraft zu dieser Stunde (Grundzüge des Fachwissens,
    das sie braucht, um die Inhalte zu erklären):“; die Steueranweisung bittet dann zusätzlich: „Erkläre außerdem zu jeder Stunde mit „Fachwissen für die Lehrkraft“ in Grundzügen
    das Fachwissen, das sie zum Erklären braucht.“ (zusammen 483 von höchstens 500 Zeichen; die Bitte um höchstens 12 bis 15 Minuten bleibt). Die Karte nennt bei der Sitzung
    „mit Fachwissen“. Eine Sitzung mit Fachwissen bekommt im Quelltext mehr Platz; bei sehr vielen Stunden wird gekürzt („Für den Podcast gekürzt.“). **Ohne Fachwissen** bleiben
    Quelltext und Steueranweisung genau wie bisher.
  * **Prompts:** „Stunde mit Claude planen“ bzw. „… ändern“ hat einen Speicherschritt direkt nach den Phasentexten („sachlich und fachlich korrekt, für mich – nicht für die
    Schüler:innen …, etwa 150 bis 300 Wörter … Überarbeiten wir die Planung später (z. B. nach einem Zwischenstopp), aktualisiere auch das Fachwissen.“); ohne Connector bittet
    Claude Sie, es selbst einzutragen. „Einheit mit Claude überarbeiten“ (nach unterrichtsfreien Tagen) erinnert daran, das Fachwissen anzupassen, wenn sich die Inhalte einer
    Sitzung ändern. `get_lesson` zeigt es (bzw. „noch leer“), `save_schulportal_entry` erinnert, wenn es fehlt oder der Eintrag danach geändert wurde.
  * **Wo es noch steht:** „Sitzung als Datei“ und die Sicherung (beim Laden in eine Sitzung am Gymnasium übernommen, Datumsangaben angepasst), **„Alle Unterlagen dieser
    Sitzung“** und der Teilen-Ordner für Kolleg:innen (im Verlaufsplan-PDF direkt nach der Zusammenfassung) und der **Freigabe-Link für Kolleg:innen** (unter der Zusammenfassung).
    **Nie** bei den Schüler:innen (weder Schüleransicht noch Schnittstelle), nie bei Eltern, Beamer oder Live.
  * **Von Claude so entschieden** (so nicht von Ihnen gesagt, leicht zu ändern): der Platz der Karte unter „Stunde mit Claude planen/ändern“ (direkt unter der Zusammenfassung
    steht laut Nachtrag 53 die Präsentation), zugeklappt auch auf der Sitzungsseite, die Erinnerung in `save_schulportal_entry`, das Fachwissen im Verlaufsplan-PDF von „Alle
    Unterlagen“ und im Teilen-Ordner (wie die Zusammenfassung – beides ist für Lehrkräfte gedacht), höchstens 3 000 Zeichen, der Hinweis „danach geändert“ wie bei der
    Zusammenfassung, kein Fachwissen in einer Selbstlern-Phase bzw. Vertretung im Podcast (die Sitzung steht dann ohnehin nicht darin).


## Nachtrag vom 07.12.2026 (69)

* **Hausaufgabe der letzten Stunde im Hinweis zum Zwischenstopp (Gymnasium und Grundschule):** Ihr Wunsch: „Wenn eine neue Sitzung geplant wird, steht dort bei der
  Verwendung eines Zwischenstopps in der vorherigen Sitzung der rote Kasten "Hinweis: Die letzte Stunde wurde nicht vollständig beendet". Dort soll auch angezeigt werden,
  welche Hausaufgabe die Schüler in der letzten Stunde aufbekamen.“
  * **Im roten Kasten** steht jetzt direkt unter „Nicht geschafft: …“ die Zeile **„Hausaufgabe aus der letzten Stunde: …“** – so, wie sie in der vorigen Sitzung im Feld
  „Hausaufgabe“ steht (am Gymnasium mit den Schulportal-Zeichen, also z. B. **fett**; in der Grundschule der Text für die Eltern mit seinen Zeilenumbrüchen). War dort keine
  Hausaufgabe eingetragen, steht **„Hausaufgabe aus der letzten Stunde: keine eingetragen“**. Ändern Sie die Hausaufgabe der vorigen Sitzung, zeigt der Kasten beim nächsten
  Laden bzw. Zurückkehren in den Tab den neuen Stand.
  * **Claude erfährt sie beim Planen** (Ihre Antwort „Kasten + Claude“): Im Prompt „Stunde mit Claude planen“ (Abschnitt „Vorige Stunde nicht vollständig beendet“), in
  `get_lesson` und im Backup-Chat steht nach dem nicht geschafften Teil „Hausaufgabe der vorigen Stunde (so in Unterricks eingetragen):“ mit dem Text und dem Satz
  „Berücksichtige sie beim Planen dieser Stunde (z. B. eine kurze Besprechung), soweit sie dazu passt.“ – ohne Hausaufgabe „Hausaufgabe der vorigen Stunde: keine
  eingetragen.“
  * **Von Claude so entschieden** (so nicht von Ihnen gesagt, leicht zu ändern): der Wortlaut der Zeile und des Satzes an Claude, ihr Platz direkt nach „Nicht geschafft“,
  sehr lange Hausaufgaben im Kasten nach 1 200 Zeichen gekürzt (im Prompt nach 2 000, in `get_lesson` nach 3 000 Zeichen), und dass Unterricks die Hausaufgabe nennt, wie sie
  eingetragen ist – ob sie wegen des Zwischenstopps in der Stunde tatsächlich noch gegeben wurde, weiß Unterricks nicht (am Gymnasium sehen die Schüler:innen sie ab 15
  Minuten vor dem Ende der Sitzung).

## Nachtrag vom 07.12.2026 (70)

* **Argumentationswippe und Plenums-Argumente in der Live-Präsentation (Gymnasium mit iPads):** Ihr Wunsch: Sollen die Schüler:innen eine Beurteilungsfrage
  beurteilen und dazu Argumente abwägen, startet die Präsentation eine **Argumentationswippe**; direkt danach folgt immer eine Folie **„Plenums-Argumente“**, auf der Sie
  im Gespräch Argumente sammeln und der Kurs sie gewichtet. Antworten auf die Rückfragen: Bewertet wird **nur auf der passenden Seite** (Pro +1/+2/+3, Contra −1/−2/−3),
  das **Gruppenergebnis** erscheint **am Beamer und live auf den iPads**, und die Vorlage des Schulportal-Eintrags nennt die Wippe in Unterricks statt
  argumentationswippe.de.
  * **Die Wippe der Schüler:innen:** Zeigt die Präsentation eine Wippe-Folie, erscheint unter der Live-Präsentation das Fenster **„Argumentationswippe“** – aufgeklappt,
    zum Zuklappen –, oben „Zu Folie n der Präsentation“, die Beurteilungsfrage als Titel und darunter die Aufgabe, dann die Wippe: links grün **„Pro-Argumente“**, rechts rot
    **„Contra-Argumente“**. Darunter das Textfeld „Dein Argument“ (immer drei Zeilen hoch, längere Texte scrollen darin), daneben das Pflicht-Menü „Gewicht“ (−3 … +3, ohne Auswahl kommt
    „Bitte wähle aus, wie stark dein Argument ist (−3 bis +3).“) und der Knopf **„Zur Wippe hinzufügen und weiteres Argument eintragen“**. Jedes Argument wird ein Baustein:
    ±1 innen am Drehpunkt, ±2 dazwischen, ±3 außen; ein Baustein auf ±3 ist dreimal so groß wie einer auf ±1 (±1 auf beiden Seiten gleich groß). Der ganze Text steht im
    Baustein – bei mehr Text kleiner. Die Wippe neigt sich nach den Gewichten (drei Zustände: Überhang Pro, ausgeglichen, Überhang Contra; +3 gegen −2 und −1 ist
    ausgeglichen), darunter steht es als Satz („Die Wippe neigt sich zur Pro-Seite (Überhang +2).“). Ein Klick auf einen Baustein öffnet **„Argument ändern“** (Text und
    Gewicht, „Änderung speichern“, „Argument entfernen“). Unten **„Argumentationswippe als Bilddatei herunterladen und speichern“** (PNG,
    „Argumentationswippe-<Frage>.png“) – die Wippe bleibt dabei stehen. Das Fenster bleibt auf allen folgenden Folien, nach dem Neuladen und nach dem Ende der Präsentation;
    eine zweite Wippe in derselben Sitzung kommt als eigenes Fenster obendrauf.
  * **Nur auf dem Gerät:** Die Wippe liegt im Speicher des Browsers auf dem iPad (je Sitzung), **nie auf dem Server und nie bei Ihnen** – sie verschwindet erst, wenn die
    Browser-Daten gelöscht werden (so steht es auch im Fenster). Unterricks merkt sich nur, welche Wippe-Folien schon gezeigt wurden (Folie, Frage, Aufgabe), damit auch
    später dazukommende Geräte das Fenster bekommen.
  * **Plenums-Argumente (Ihre Präsentationsansicht):** Auf der Plenums-Folie steht unter der aktuellen Folie die Tabelle **Pro | Contra** mit je einem Eingabefeld
    („Neues Pro-Argument“ / „Neues Contra-Argument“, Enter fügt hinzu); „Ändern“ und „Entfernen“ je Argument (Entfernen fragt durch zweites Drücken nach). Die Schüler:innen
    lesen die Tabelle live mit (nur lesen). **„Eintragen abschließen – Schüler:innen bewerten lassen“** öffnet das Bewerten: Jedes iPad wählt je Argument ein Gewicht seiner
    Seite – anonym, je Gerät eine Bewertung je Argument, änderbar, solange die Folie gezeigt wird. Neben jedem Argument stehen bei Ihnen die Punkte („+5 Gewichtungspunkte ·
    2 Bewertungen“) und wie viele Geräte bewertet haben – mit Beamerfenster bzw. Beamergerät sofort, auf einem einzigen Bildschirm (den die Klasse mitsieht) erst mit dem
    Gruppenergebnis. **„Gruppenergebnis sichtbar machen“** zeigt am Beamer und auf den iPads die Argumente nach ihren Punkten: das stärkste Pro-Argument am größten in Grün,
    das stärkste Contra-Argument am größten in Rot, die übrigen kleiner (je weniger Punkte, desto kleiner), darunter klein die Punkte. Kommen weitere Bewertungen, ändert sich
    das Bild sofort. „Gruppenergebnis ausblenden“, „Bewerten beenden und weiter eintragen“ und „Tabelle leeren“ (mit Nachfrage) gibt es auch.
  * **Nicht gespeichert für die Schüler:innen:** Tabelle und Gruppenergebnis stehen nur in der Präsentation – nicht in der Sitzung der Schüler:innen (keine Box „unten“ wie
    bei der Wortwolke). Unterricks hält die Tabelle samt Bewertungen nur im Live-Zustand der Sitzung (blättern Sie zurück, steht sie wieder da); mit einer neuen bzw.
    gelöschten Präsentation verschwindet sie.
  * **Folien erkennen, prüfen, festlegen:** Claude kennzeichnet beide Folien laut Präsentations-Prompt mit einer unsichtbaren Zeile
    („Unterricks-Argumentationswippe: <Frage> | <Aufgabe>“ bzw. „Unterricks-Plenums-Argumente: <Frage>“). Auf der Sitzungsseite steht in der Präsentationskarte das Feld
    **„Argumentationswippe und Plenums-Argumente“**: Folien prüfen, ändern oder selbst festlegen (Folie, Art, Beurteilungsfrage, Aufgabe). Die Meldung nach dem Hochladen
    nennt die Folien und warnt, wenn nach einer Wippe die Plenums-Folie fehlt. „Sitzung als Datei“ trägt Ihre festgelegten Folien mit (nie Argumente oder Bewertungen),
    `get_lesson` nennt sie Claude.
  * **Prompts:** „Stunde mit Claude planen“ und der Chat der Plattform sehen die Wippe vor, wenn Argumente zu einer Beurteilungsfrage abgewogen werden sollen („… auf der
    Argumentationswippe in der Live-Präsentation festhalten“), der Präsentations-Prompt beschreibt beide Folien. Die Vorlage des Schulportal-Eintrags nennt die Wippe in
    der Live-Präsentation statt argumentationswippe.de.
  * **Von Claude so entschieden** (so nicht von Ihnen gesagt, leicht zu ändern): nur am Gymnasium in Klassen mit iPads (nicht Jg. 5/6, nicht Grundschule); höchstens 300
    Zeichen je Argument und 120 Argumente je Wippe (Ihr „unbegrenzt lange“ verstehe ich als zeitlich unbegrenzt – die Wippe bleibt offen); höchstens 40
    Plenums-Argumente je Folie (200 Zeichen); die Texte im Fenster und in Ihrer Ansicht; der Bearbeiten-Dialog mit „Argument entfernen“; ein Argument, das Sie auf die
    andere Seite verschieben, verliert seine Bewertungen; das sichtbare Gruppenergebnis endet mit dem nächsten Folienwechsel; in der Statuszeile der Schüler:innen ein
    Hinweis („Argumentationswippe – erstelle deine Wippe unter der Präsentation“).

## Nachtrag vom 07.12.2026 (71)

* **Argumentationswippe im Feibeitsblatt (Einzelarbeit):** Ihr Wunsch: In einer Stunde, in der die Schüler:innen etwas bewerten und dazu vorher abwägen, kann ein
  Feibeitsblatt eine Argumentationswippe enthalten, an der jede:r selbst arbeitet – **immer verteilt auf zwei Aufgaben** (davor und danach dürfen weitere stehen). Antworten
  auf die Rückfragen: Operator **„bewerten“** (Sach- und Werturteil; der Infokasten sagt, was bei „beurteilen“ anders wäre), Infokasten **vorausgefüllt und änderbar**, auch
  **live in Gruppen**, und in Unterricks **beides** – die Wippe in der Live-Präsentation (Nachtrag 70) und die Wippe im Feibeitsblatt.
  * **Aufgabe 1 – abwägen:** Antwortart „Argumentationswippe“ mit der Urteilsfrage. Die Schüler:innen sammeln Argumente, legen sie auf Pro oder Contra und gewichten sie
    (±1 bis ±3) – wie in der Präsentation. Das KI-Feedback prüft immer drei feste Punkte: mindestens zwei Argumente auf der Pro- und zwei auf der Contra-Seite (zählt das
    Feibeitsblatt selbst) und ob jedes Argument auf der passenden Seite liegt (KI) – **nie die persönliche Gewichtung** (die KI sieht die Gewichte gar nicht). Dazu kommen
    bis zu 5 eigene Punkte der Checkliste (freiwillig). Eine Musterlösung gibt es nicht. Bei der Abgabe wird die Wippe als Bild gespeichert und steht in der Lösungs-PDF
    und in Ihrer Ansicht der Abgaben.
  * **Aufgabe 2 – bewerten:** direkt dahinter eine Textaufgabe zur selben Urteilsfrage mit einem blauen Infokasten **„So bewertest du eine Frage (Operator „bewerten“)“**
    (Aufbau Einleitung → Kriterien → Abwägung → Sachurteil → Werturteil → Fazit, Sach- und Werturteil erklärt, Tipps, der Unterschied zu „beurteilen“), einer **Waage als
    Miniatur** und den Bestandteilen einer Bewertung als Checkliste.
  * **Mit Claude:** `propose_feibeitsblatt` kennt die Antwortart `{"argumentationswippe": "<Urteilsfrage>", "bewertung": {"checkliste": […], "musterloesung": "…"}}` –
    Unterricks setzt die Bewertungsaufgabe samt Infokasten und Waage selbst dahinter (Claude schreibt nur deren konkrete Checkliste und Musterlösung) und sagt Claude, an
    welcher Stelle sie steht. „Stunde mit Claude planen“ und der Chat der Plattform nennen die Feibeitsblatt-Wippe neben der Präsentations-Wippe.
  * **Im Entwurf:** „+ Argumentationswippe“ fragt die Urteilsfrage ab und legt beide Aufgaben an (leere Aufgaben am Ende weichen); die Antwortart „Argumentationswippe“
    hat das Feld „Urteilsfrage“, die Checkliste den Hinweis auf die drei festen Punkte und höchstens 5 eigene, keine Musterlösung. Die Waage steht unter „Bilder,
    PDF-Dateien und Videos“ der Bewertungsaufgabe und lässt sich entfernen; beim Anlegen lädt Unterricks sie als Miniatur rechts hoch (Bildbeschreibung „Waage: Zwei Seiten
    werden gegeneinander abgewogen – die schwerere Seite sinkt.“). Höchstens 3 Wippen je Blatt.
  * **Weiter:** Checklisten-Editor nach dem Anlegen und „Checkliste und Musterlösungen mit Claude“ kennen die Wippe (höchstens 5 eigene Punkte, keine Musterlösung);
    „Vorhandenes Feibeitsblatt“ als Entwurf behält Wippe und Waage (keine zweite Bewertungsaufgabe); die Abgaben zeigen die Argumente als Text und das Bild der Wippe
    („Argumentationswippe speichern“); das Notfall-Feibeitsblatt druckt eine leere Pro/Contra-Tabelle.
  * **Von Claude so entschieden** (so nicht von Ihnen gesagt, leicht zu ändern): die Texte von Aufgaben, Infokasten und Checkliste (gemeinsam mit dem Feibeitsblatt aus
    dessen Block WIPPE übernommen, `public/fbwippe.js`); die Waage als eigene Zeichnung; ohne Angabe von Claude die allgemeinen Bestandteile einer Bewertung als Checkliste
    der Bewertungsaufgabe; die Waage nur an einer Textaufgabe und nur, wenn dort noch Platz für ein Bild ist.
  * **Erklärvideo (Wunsch vom 08.12.2026):** In der Bewertungsaufgabe steht außerdem Ihr Video **„Operatoren in der Sekundarstufe II: Bewerten“**
    (<https://www.youtube.com/watch?v=ET63ODfFmPo>, Titel wie auf YouTube) – bei jedem neu angelegten Paar (Claude über den Konnektor und „+ Argumentationswippe“
    im Entwurf) unter „Bilder, PDF-Dateien und Videos“, dort entfernbar wie jedes Video; im Feibeitsblatt laden die Schüler:innen es erst mit einem Klick. Schon
    angelegte Blätter bekommen es nicht nachträglich (dort über „Live bearbeiten“ im Feibeitsblatt ergänzen).

## Nachtrag vom 08.12.2026 (72)

* **Veröffentlichte Feibeitsblätter mit Claude ändern:** Ihr Wunsch: Unterricks soll über den Connector auch bestehende Feibeitsblätter bearbeiten können – so, wie Sie
  es seit Neuestem im Feibeitsblatt selbst können (Live-Bearbeiten). Antworten auf die Rückfragen: Veröffentlicht wird **erst nach Ihrem Klick**, Sie starten **auf
  einer eigenen Seite oder im Planungschat**, Claude darf **alles wie Sie** ändern, und **Abgaben sind kein Hindernis** – Sie bekommen vorher einen Hinweis.
  * **Starten auf der Seite:** In der Sitzung steht bei jedem Feibeitsblatt (nicht beim Finale eines Escape-Rooms) der Knopf **„Mit Claude ändern“**; auch die Seite
    „Checkliste und Musterlösungen mit Claude“ verweist darauf. Die Seite **„Feibeitsblatt mit Claude ändern“** fragt nach Ihrem Wunsch und der Jahrgangsstufe, liest das
    Blatt aus dem Feibeitsblatt (Aufgaben, Material, Bilder, Videos, Infokästen, Checkliste, Lösungsteil – **keine Abgaben**) und kopiert den Prompt für claude.ai.
  * **Starten im Planungschat:** Wünschen Sie dort eine Änderung, fragt Claude mit dem neuen Werkzeug `request_feibeitsblatt_edit` die Freigabe an. In der Sitzung steht
    dann beim Blatt „Claude möchte dieses Blatt ändern: „…““ mit dem Knopf **„Blatt für Claude freigeben“** – erst nach Ihrem Klick liest Ihr Browser das Blatt und gibt es
    Claude zum Lesen frei (Unterricks selbst kann das Feibeitsblatt nicht lesen). Danach liest Claude es mit `get_feibeitsblatt_revision` und speichert die neue Fassung mit
    `save_feibeitsblatt_edit`.
  * **Was Claude ändern kann:** Aufgaben umformulieren, umstellen, ergänzen und entfernen, Titel, Material, Antwortart (Textfeld, Tabelle, Lückentext, Foto), Infokästen,
    YouTube-Videos, Bilder und PDF-Dateien (aus dem Blatt oder aus einer Sitzung). Weltkarte und Argumentationswippe (Nachtrag 71) lassen sich nur verschieben oder entfernen – eine
    neue Wippe legen Sie selbst im Feibeitsblatt an. Zu neuen und
    inhaltlich geänderten Aufgaben schreibt Claude Checkliste und Musterlösung.
  * **Prüfen und veröffentlichen:** Hat Claude gespeichert, steht in der Sitzung „Vorschlag prüfen und veröffentlichen“. Die Seite zeigt Aufgabe für Aufgabe, was **neu**,
    **geändert** (mit der bisherigen Fassung zum Aufklappen), **verschoben** oder **entfernt** ist, dazu Claudes Zusammenfassung, den neuen Titel und die Felder für
    Checkliste und Lösungsteil (Claudes Punkte für neue und geänderte Aufgaben, sonst die bisher bestätigten). Gibt es schon Abgaben, sagt ein Hinweis, dass Antworten zu
    entfernten Aufgaben bzw. Aufgaben mit geänderter Antwortart danach unter **„Frühere Antworten“** stehen. Erst **„Änderungen live veröffentlichen“** (mit Rückfrage)
    ändert das Blatt: Ihr Browser sperrt es für wenige Sekunden, überträgt neue Bilder und PDF-Dateien, veröffentlicht die neue Fassung und bestätigt Checkliste und
    Lösungsteil zum neuen Stand. Schüler:innen, die das Blatt offen haben, bekommen die neue Fassung, bevor sie KI-Feedback anfordern oder abgeben.
  * **Sicher:** Vorher ändert sich im Feibeitsblatt nichts. Scheitert etwas, gibt Ihr Browser die Sperre sofort wieder frei (auch beim Schließen des Tabs). Wird das Blatt
    gerade anderswo bearbeitet, fragt Unterricks „Andere Bearbeitung übernehmen?“; wurde es seit Claudes Vorschlag schon anders geändert, wird nichts veröffentlicht –
    Claude muss dann neu ändern. Ein älteres Feibeitsblatt ohne Live-Bearbeiten nennt die Seite („bitte aktualisieren Sie das Feibeitsblatt“).
  * **Danach:** Der neue Titel steht auch in der Sitzung, und das **Notfall-Feibeitsblatt** erneuert Unterricks beim nächsten Öffnen der Sitzung.
  * **Von Claude so entschieden** (so nicht von Ihnen gesagt, leicht zu ändern): die Wortlaute der Seite und der Hinweise; dass ein neuer Wunsch aus dem Planungschat einen
    noch nicht freigegebenen älteren zum selben Blatt ersetzt; dass „Blatt für Claude freigeben“ die Jahrgangsstufe aus der Lerngruppe der Sitzung nimmt; dass Unterricks
    kursiven oder unterstrichenen Text in Feldern verliert, die Claude neu schreibt (Claude wird darauf hingewiesen).

## Nachtrag vom 09.12.2026 (73)

* **„Sitzungscode zeigen“ sperrt die Eingabe nicht mehr:** Ihr Wunsch: Während einer Wortwolke oder einer anderen Folie, auf der die Schüler:innen etwas eingeben,
  wollen Sie den Sitzungscode noch einmal zeigen können, ohne dass die Eingabe gesperrt wird. Antworten auf die Rückfragen: **am Beamer die ganze Codefolie** wie
  bisher, **auf den iPads weiter die Folie mit dem Eingabefeld**, und **gezeigte Ergebnisse bleiben bestehen**.
  * **Am Beamer** (Beamerfenster, Beamergerät bzw. gespiegelter Bildschirm) steht die große Codefolie mit QR-Code – ohne Wortwolke, Umfrage oder Plenum darüber.
    „Zurück zu Folie n“ (oder die nächste Taste) zeigt wieder die Folie, und was Sie dort schon gezeigt hatten (Wortwolke, Textbündel, Abstimmungsergebnis,
    Gruppenergebnis), steht sofort wieder da.
  * **Auf den Geräten der Schüler:innen** ändert sich nichts: Sie sehen weiter die Folie und schreiben, stimmen ab bzw. bewerten weiter – bei Wortwolke, Textbündel,
    Umfrage, Argumentationswippe und Plenums-Argumenten. Wer gerade mit dem Code dazukommt, landet direkt bei der Folie mit dem Eingabefeld. Was Sie „für alle
    sichtbar“ gemacht haben, bleibt auf den Geräten die ganze Zeit sichtbar.
  * **In der Präsentationsansicht** bleiben Wortwolke, Umfrage und Plenum mit ihren Knöpfen stehen, die Einträge kommen weiter an; ein Hinweis sagt „Am Beamer steht
    gerade der Sitzungscode – die Schüler:innen schicken auf ihren Geräten weiter Begriffe. Mit „Zurück zu Folie n“ steht die Folie wieder am Beamer.“ (je nach Folie
    „stimmen … weiter ab“, „bewerten … weiter“ bzw. „lesen … weiter mit“).
  * **Wie bisher:** Ein laufendes Video endet mit „Sitzungscode zeigen“ (es läuft am Beamer, dort steht jetzt der Code); Folienwechsel beenden Sammlungen und das Zeigen
    wie gewohnt.
  * **Von Claude so entschieden** (so nicht von Ihnen gesagt, leicht zu ändern): Drücken Sie während des Codes „Am Beamer zeigen“, „Ergebnis … zeigen“, „… für alle
    sichtbar machen“ oder „Gruppenergebnis sichtbar machen“, kehrt die Präsentation zuerst zur Folie zurück – sonst sähe die Klasse es nicht; die Wortlaute des Hinweises.

## Nachtrag vom 09.12.2026 (74)

* **Claude darf über den Konnektor löschen – alles landet im Papierkorb:** Ihr Wunsch: Claude soll im Planungschat auch Inhalte in Unterricks löschen können.
  Antworten auf die Rückfragen: **Material einer Sitzung, Feibeitsblatt-Entwürfe und -Verknüpfungen, ganze Sitzungen und ganze Unterrichtseinheiten**; abgesichert
  über einen **Papierkorb**, in dem Gelöschtes **30 Tage** liegt und sich mit einem Klick wiederherstellen lässt.
  * **Neue Werkzeuge im Konnektor:** `delete_material`, `delete_feibeitsblatt` (Entwurf oder Verknüpfung), `delete_lesson`, `delete_unit` sowie `list_trash` und
    `restore_from_trash`. Jede Beschreibung sagt Claude: nur, wenn Sie es ausdrücklich möchten – vorher genau nennen, was gelöscht wird (Titel und Sitzung bzw.
    Einheit), und auf Ihre Bestätigung warten. Die allgemeinen Anweisungen des Konnektors bleiben unverändert (manche Clients kürzen sie).
  * **Eine Einheit mit Sitzungen** löscht Claude nur, wenn Sie das ausdrücklich möchten (`mit_sitzungen`); sonst nennt Unterricks Claude die Zahl der Sitzungen. Eine
    gelöschte Sitzung lässt ihre Stunde in der Einheit stehen. **Nicht** über den Konnektor: die Präsentation (mit ihr gingen Umfrage- und Wortwolken-Ergebnisse
    verloren), Anmerkungs-PDF, Notfall-Feibeitsblatt, „Inhalte dieser Sitzung“, das archivierte Material einer Selbstlern-Phase, die Verknüpfung des
    Escape-Room-Finales – und keine Sitzung, in der gerade die Live-Präsentation läuft. Das Feibeitsblatt selbst und die Abgaben der Schüler:innen bleiben immer im
    Feibeitsblatt.
  * **Papierkorb** (*Einstellungen → Papierkorb → „Papierkorb öffnen“*): je Eintrag Art, Titel, Ort (Sitzung bzw. Einheit), Umfang, wann gelöscht und bis wann
    wiederherstellbar (die letzten drei Tage hervorgehoben); **„Wiederherstellen“** bringt alles mit denselben Kennungen zurück (Links und Verweise gelten wieder) und
    bietet danach „Sitzung öffnen“ bzw. „Einheit öffnen“ an; **„Endgültig löschen“** und **„Papierkorb leeren“** fragen vorher nach. Liegt Material einer Sitzung im
    Papierkorb, steht auf der Sitzungsseite der Kasten **„Von Claude gelöscht“** mit Link zum Papierkorb. Eine verknüpfte Sitzung kommt in ihre Stunde der Einheit
    zurück; ist dort inzwischen eine neue Sitzung, sagt Unterricks das, statt sie zu überschreiben.
  * **Speicher:** Was im Papierkorb liegt, zählt weiter zum belegten Speicher (Satz in der Fußzeile), bis es endgültig gelöscht ist. Nach 30 Tagen löscht Unterricks
    es von selbst – beim gelegentlichen Aufräumen, beim Öffnen des Papierkorbs und wenn Claude etwas löscht. „Alle Unterrichtsinhalte löschen und Unterricks
    zurücksetzen“ leert auch den Papierkorb.
  * **Wie bisher:** Was Sie selbst in Unterricks löschen, ist sofort endgültig (dort fragt jeweils ein Dialog nach) und landet nicht im Papierkorb.
  * **Von Claude so entschieden** (so nicht von Ihnen gesagt, leicht zu ändern): was nicht über den Konnektor gelöscht werden kann (siehe oben), die Wortlaute der Seite,
    des Kastens und der Antworten an Claude; die Verknüpfung eines Feibeitsblatts nimmt beim Löschen ihr Notfall-Feibeitsblatt mit (wie wenn Sie das Blatt aus der
    Sitzung entfernen) – nach dem Wiederherstellen legt Unterricks es wie gewohnt neu an.

## Nachtrag vom 10.12.2026 (75)

* **Selbstlern-Phase mit Leitpräsentation, wenn Sie nicht da sein können:** Ihr Wunsch: Beim Umplanen mit Claude (Knopf „Präsenz der Lehrkraft nicht möglich –
  Unterricht in Selbstlern-Phase umbauen“) erschließen die Schüler:innen den Inhalt **in Einzelarbeit**. Claude rechnet mit **zwei Dritteln der Zeit** (90 → 60 Minuten),
  die **Sicherung übernimmt das Feibeitsblatt** (KI-Rückmeldung, Checkliste, Musterlösungen), und die **Methoden wechseln** (z. B. ein Schaubild im Feibeitsblatt zeichnen,
  ein Erklärvideo oder Erklär-Podcast aus **Gemini Notebook** über Claude in Chrome). Oben in der Schüleransicht führt eine **Leitpräsentation** Schritt für Schritt durch
  die Stunde; die Aufforderung, zur Präsentation zurückzukommen, steht **rot und fett** auf der Folie. Ein **Feibeitsblatt erscheint erst mit der Folie, die erstmals seine
  Bearbeitung anweist**. Die Präsentation erstellt Claude **am Ende, nach Ihrer Zustimmung**, und Sie laden sie in Unterricks hoch.
  * **Prompt der Umplanung:**
    * Dauer und Ablaufplan rechnen mit zwei Dritteln der Sitzung (gerundet), der Rest ist Puffer.
    * Einzelarbeit ist feste Vorgabe; Partnerarbeit kommt auch in den Beispielen nicht mehr vor.
    * Sicherung über das Feibeitsblatt: mindestens ein Blatt mit den zentralen Aufgaben, Checkliste und Musterlösungen besonders sorgfältig – ohne Ihre bestätigte
      Checkliste gibt es kein KI-Feedback.
    * Methodenwechsel und die neue Station `erklaermedium` (Erklärvideo bzw. -podcast aus Gemini Notebook, früher NotebookLM): Claude nutzt dafür nur mit Ihrer
      Zustimmung Claude in Chrome und Ihr eigenes Google-Konto. Als einzige Quelle dient ein Text, den Claude selbst schreibt (keine Angaben über Schüler:innen).
      Claude prüft das Ergebnis und lädt die Datei herunter; Sie laden sie in der Karte hoch.
    * Schritt 9: die Leitpräsentation nach festen Regeln – direkt als PDF (16:9, Text als echter Text), je Station Erklärung, Schaubild und Arbeitsfolie. Die rote,
      fette Zeile lautet „Danach: Komm zurück zu dieser Präsentation und klicke weiter.“ Den Titel eines Feibeitsblatts nennt Claude erst auf der Folie, die seine
      Bearbeitung anweist.
    * Schritt 10: die Zusammenfassung.
    * In Jahrgang 5/6 (auf Papier) gelten zwei Drittel, Einzelarbeit und Methodenwechsel. Leitpräsentation und Erklärvideo gibt es dort nicht (keine iPads).
  * **Karte „Selbstlern-Phase“ – Abschnitt „Leitpräsentation“:**
    * Hochladen als PDF, höchstens 40 MB und 120 Folien.
    * Unterricks liest die Folientexte in Ihrem Browser. Die Karte zeigt je Feibeitsblatt-Station „erscheint ab Folie n“ – oder, dass keine Folie es nennt; dann ist
      es von Beginn an sichtbar.
    * Ersetzen und Entfernen.
    * Knopf „Leitpräsentation mit Claude erstellen“: ein eigener Prompt, z. B. für Sitzungen, die schon vorher umgestellt waren.
  * **Karte „Selbstlern-Phase“ – Erklärmedium:** Je Station `erklaermedium` laden Sie die Datei hoch: MP4, M4A, MP3, AAC oder WAV, höchstens 95 MB. Unterricks prüft die
    ersten Bytes der Datei; Ersetzen und Entfernen gehen wie bei der Leitpräsentation.
  * **Schüleransicht** (gleicher Link, wie bisher ab dem Beginn der Sitzung):
    * Ganz oben steht „Schritt für Schritt durch die Stunde“ mit der Leitpräsentation zum selbst Durchklicken.
    * Das Gerät merkt sich, bis zu welcher Folie die Schülerin bzw. der Schüler gekommen ist (nach dem Neuladen geht es dort weiter, ein anderes Gerät beginnt von
      vorn). Auf dem Server wird dazu nichts gespeichert.
    * Ein gesperrtes Feibeitsblatt zeigt an seiner Station nur „… erscheint, sobald dich die Präsentation oben dorthin schickt (Folie n)“. Unter „Weiteres Material“
      steht es dann noch nicht, sein Notfall-Feibeitsblatt auch nicht. Mit dem Erreichen der Folie erscheint es hervorgehoben, mit Ansage für Screenreader.
    * Das Erklärvideo bzw. der Erklär-Podcast spielt direkt in Unterricks, von unserem Server – die Schüler:innen haben dabei keinen Kontakt zu Google.
    * Über dem Player steht: „Dieses Erklärvideo hat eine KI erstellt (Gemini Notebook von Google). KI kann sich irren – vergleiche mit deinem Material.“ Das ist die
      Kennzeichnung nach Art. 50 KI-VO, auch maschinenlesbar.
  * **Konnektor:**
    * `save_selbstlern` kennt die Station `erklaermedium`. Erneutes Speichern behält die Leitpräsentation und hochgeladene Dateien.
    * Die Antwort und `get_lesson` nennen, was Sie noch hochladen müssen und ab welcher Folie welches Blatt erscheint.
    * Korrektur zu Nachtrag 74: Prompt und Werkzeugbeschreibung sagten noch „Der Connector kann nichts löschen“. Jetzt heißt es dort: nur nach Ihrer ausdrücklichen
      Zustimmung mit `delete_material` (Papierkorb).
  * **Technik:** Downloads beantworten Range-Anfragen; ohne sie spielt Safari auf dem iPad keine Videos ab. Ein Link zum Abspielen gilt 6 Stunden.
  * **Wie bisher:** Ablaufplan und Stationen, Musterlösung (ab der nächsten Sitzung), Hausaufgabe. „Wiederherstellen“ bringt die ursprüngliche Planung samt Ihrer
    Präsentation zurück und löscht auch Leitpräsentation und Erklärmedien.
  * **Von Claude so entschieden** (so nicht von Ihnen gesagt, leicht zu ändern):
    * Die Leitpräsentation hat einen eigenen Bereich in der Karte; Ihre ursprüngliche Präsentation bleibt archiviert.
    * Gesperrt werden nur Feibeitsblätter; die übrigen Stationen sind sofort sichtbar.
    * Zugeordnet wird über das Wort „Feibeitsblatt“ zusammen mit dem Titel des Blattes bzw. der Station.
    * Fehlt eine passende Folie oder lässt sich die Präsentation nicht anzeigen, sind die Blätter sofort sichtbar – lieber zu früh als nie.
    * Der Fortschritt wird nur auf dem Gerät gespeichert.
    * Erklärvideo und -podcast liegen als Datei in Unterricks, nicht als Link zu Google (ein Link bräuchte ein Google-Konto).
    * Dateiformate und Grenzen sowie die Wortlaute.
  * **Bitte prüfen:**
    * In welchem Format Gemini Notebook Video- und Audio-Übersichten herunterlädt, nennt Google nicht; Unterricks nimmt MP4, M4A, MP3, AAC und WAV.
    * Notebooks in Gemini sind laut Google für Workspace-for-Education-Konten nicht verfügbar – deshalb Ihr eigenes Konto.
    * Nicht geprüft habe ich, ob Googles Bedingungen erlauben, solche Übersichten an Schüler:innen weiterzugeben.

## Klassen & Unterrichtseinheiten (Umbau, Paket 3.H2)

* **Eine Übersicht für beide Schulen:** Menü **„Klassen & Unterrichtseinheiten“** zeigt Ihre Klassen und Kurse am Gymnasium und an der
  Grundschule mit Stundenplan, Schülerzahl und Zahl der Sitzungen, darunter zugeklappt „Frühere Schuljahre“ und die zuletzt bearbeiteten
  Sitzungen. Lesezeichen auf die alten Seiten „Gymnasium“ und „Grundschule“ führen dorthin.
* **Neue Klasse oder neuer Kurs:** ein Formular für beide Schulen, für das laufende oder das nächste Schuljahr. Jede Klasse gehört zu einem
  Schuljahr und behält dessen Stundenplan; im neuen Schuljahr legen Sie sie neu an.
* **Seite einer Klasse:** oben „Aktuell und geplant“, darunter zugeklappt und grau „Abgeschlossen“. Löschen lässt sich eine Klasse nur ohne
  Unterrichtseinheiten und Sitzungen.
* **A- und B-Wochen:** Haken „Es gibt A- und B-Wochen“ im Stundenplan, dann je Termin „jede Woche“, „nur A-Woche“ oder „nur B-Woche“. Welche
  Woche eine A-Woche ist, fragt Unterricks je Schule einmal.
* **Einheit:** Gibt es schon ein Leupold-Schema, steht es oben und zeigt zu jedem Lernschritt seine Sitzungen mit Nummer, Datum und Link. Die Nummer
  zählt die Reihenfolge in der Einheit, nicht das Datum. Tauschen Sie in der Tabelle zwei Stunden, bleiben die Termine an ihrem Platz.
  Schuljahr und (in der Q-Phase) Halbjahr einer Einheit ändern Sie in den Rahmendaten.

## Grundschule

Kurse der Grundschule stehen im Menü unter **„Klassen & Unterrichtseinheiten“**. Druckaufträge,
Gegenstände, Wochenkalender und Podcast beider Schulformen stehen seit Nachtrag 58 auf der Startseite (Menüpunkt „Startseite“).

* **Kurs anlegen:** Knopf **„Neue Klasse / neuer Kurs“** → „Grundschule“ → Jahrgang 1–4, eine bis drei Klassen (a, b, c – z. B. alle Kinder aus
  2a oder gemischt 2a und 2b), Fach **„Religion (evangelisch)“** oder **„Anderes Fach“** mit Namen und optional einer Beschreibung, was
  die Kinder in diesem Kurs lernen sollen (Claude kennt so das Ziel des Kurses). Dazu im selben Schritt die Termine pro Woche (mit
  Uhrzeit), die Zahl der Kinder und das Schuljahr; bei einem anderen Fach als Religion lässt sich gleich ein Curriculum oder eine andere
  Planungsgrundlage als PDF hochladen. Planungsgrundlage eines Religionskurses ist das Schulcurriculum Ev. Religion (Grundschule) unter
  *Planungsgrundlagen → Evangelische Religion* („Schulcurriculum Grundschule (Jahrgänge 1–4)“).
* **Kursseite:** Unterrichtseinheiten mit ihren Sitzungen, Kurseinstellungen, „Fach, Klassen und Beschreibung“, die Planungsgrundlagen
  des Kurses (ließ sich die Original-PDF nicht speichern, reichen Sie sie dort mit „Original-PDF hinzufügen“ nach) und **„Neue
  Unterrichtseinheit planen“**. Einheiten planen Sie wie am Gymnasium (Rahmendaten → „Einheit mit Claude
  planen“ → Leupold-Schema und Tabelle → „Einheit festlegen und Sitzungen anlegen“) – ohne Klausurtermin, nur mit analogem Material.
* **Sitzung (Lehreransicht):** Ganz oben die **Zusammenfassung der Sitzung für die Lehrkraft** (wie am Gymnasium, Kopfzeile z. B.
  „Religion · Jahrgang 2 (Klassen 2a, 2b) · Montag, 16.11.2026, 9:50 Uhr“), darunter der **Verlaufsplan** (Phasen mit Minuten und Sozialform). Claude schreibt ihn beim Planen
  („Stunde mit Claude planen“ → `save_verlaufsplan`); mit **„Bearbeiten“** ändern Sie ihn selbst (wird automatisch gespeichert,
  daneben die Vorschau). Die PDF-Dateien stehen dort, wo sie benutzt werden, **gelb markiert und unterstrichen** – ein Klick öffnet die
  PDF in einem neuen Tab („PDF-Verweis einfügen …“ beim Bearbeiten). Wurden Sie nicht fertig: **„Zwischenstopp eintragen …“**, Rechtsklick
  auf eine Zeile oder am iPad eine Zeile antippen. In der nächsten Sitzung steht direkt unter dem Verlaufsplan, was nicht geschafft wurde;
  beim Planen mit Claude geht es wie am Gymnasium weiter (übernehmen oder verzichten, danach passt Claude die Einheit an – das Material
  aus dem offenen Teil verweist Claude weiter); ist entschieden und danach der Verlaufsplan dieser Sitzung gespeichert, verschwindet der Hinweis. Darunter der Stundenentwurf, die Einordnung in die Einheit, „Stunde mit Claude
  planen“, die **Bildkarten**, der **Materialkasten** (PDFs für die Kinder – mit „Auch ausdrucken (22×)“ zusätzlich auf der Druckliste
  – und Material nur für Sie; jede Datei sagt, ob Eltern sie sehen), die Druckliste (samt Bildkarten), **„Inhalt und Hausaufgabe (für die Eltern)“**
  (Claude formuliert den Inhalt in 2–3 Sätzen, Sie können ihn ändern), die Karte **„Elternansicht“**, die Karte **„Sitzung als Datei“**
  (seit Nachtrag 55: herunterladen und eine gesicherte Grundschul-Sitzung hierher laden, siehe „Grundschule: Einheiten und Sitzungen wieder laden (55)“) und ganz unten **„Alle Unterlagen dieser
  Sitzung“** (ZIP-Ordner mit Verlaufsplan, Material für die Kinder und für Sie, Druckvorlagen unter ihrem Druck-Namen und Verweisen auf andere
  Sitzungen). Kein
  Schulportal-Eintrag, keine Präsentation, kein Sitzungscode.
* **„Ich bin jetzt im Unterricht“ (wie am Gymnasium, Nachtrag 35):** ganz oben in der Sitzung; kompakt mit dem **Verlaufsplan** – seit Nachtrag 42
  je Phase nur, was Sie tun (der „Kurzplan für die Lehrkraft“, den Claude beim Planen schreibt – die gelben PDF-Verweise Ihrer unterstrichenen
  Aufforderungen stehen darunter als „Material: …“; ohne ihn die unterstrichenen Aufforderungen samt gelben PDF-Verweisen bzw. der erste
  Stichpunkt), der vollständige Verlaufsplan aufklappbar (PDF-Verweise anklickbar, Zwischenstopp per
  „Zwischenstopp eintragen …“, Rechtsklick oder Antippen einer Phase bzw. Zeile) –, dem **Material** als Tabelle – links „Für die
  Kinder sichtbar“ (mit dem Hinweis, ob Eltern es sehen), rechts „Nur für die Lehrkraft“ samt allem, was Sie ausdrucken (Arbeitsblätter mit
  „Auch ausdrucken“, Konzentrationsaufgabe, Bildkarten – markiert **„zum Ausdrucken“**) – und der **Hausaufgabe** (dasselbe Feld). Ohne Präsentation
  und ohne Pfeil. „Vollständige Ansicht“ führt zurück. Seit Nachtrag 61 steht ganz oben der grüne Knopf **„Unterricht starten“** – die Stunde
  Schritt für Schritt am Smartphone (siehe Nachtrag 61).
* **Bildkarten:** Claude gestaltet sie beim Planen selbst (eine Karte je Seite, mit einem gekürzten Erzähltext je Karte zum
  Nacherzählen), oder Sie laden eine PDF hoch (eine Seite = eine Karte). Die Erzähltexte prüfen und ändern Sie unter jeder Karte.
  Hochgeladene Bildkarten sehen Eltern erst, wenn Sie „Eltern dürfen diese Bildkarten sehen“ ankreuzen – Bildkarten von Verlagen dürfen
  meist nicht online weitergegeben werden. Die Bilder für die Elternansicht erstellt Ihr Browser, sobald Sie Unterricks öffnen.
  **Erzählen Sie im Sitzkreis eine Geschichte, gestaltet Claude immer Bildkarten dazu** (das steht so im Prompt „Stunde mit Claude planen“
  und beim Überarbeiten einer Einheit; erzählt der Verlaufsplan eine Geschichte und fehlen Bildkarten, erinnert Unterricks Claude beim
  Lesen der Sitzung und beim Speichern des Verlaufsplans).
* **Bildkarten auf der Druckliste:** Neue Bildkarten – von Claude gestaltet oder von Ihnen hochgeladen – stehen von selbst auf Ihrer
  Druckliste „Von der Lehrkraft auszudrucken“ als **„1x - farbig - einseitig - <Kurs> - <Titel>.pdf“**, z. B. „1x - farbig - einseitig - Reli2 - Bildkarten Arche Noah.pdf“ (1 Exemplar, einseitig, farbig) und damit
  auch in den Druckaufträgen für den nächsten Arbeitstag und in der ZIP-Datei der Druckliste – immer die vollständige PDF mit allen Karten
  (A4 quer, eine Karte je Seite) in ihrer aktuellen Gestaltung. Anzahl, beidseitig/einseitig und Farbe ändern Sie dort wie bei jeder
  Druckvorlage; **„Nicht ausdrucken“** (in der Druckliste) bzw. der Schalter **„Auf der Druckliste …“** bei den Bildkarten nimmt sie
  herunter und wieder auf – die Bildkarten, ihre Erzähltexte und die Elternansicht bleiben dabei unverändert. Gestaltet Claude Bildkarten
  neu, bleibt Ihre Einstellung (auch „nicht auf der Liste“). Ist die PDF neu gestalteter Bildkarten noch nicht gedruckt (oder der Druck
  ist fehlgeschlagen), sagt die Zeile das und bietet „Erneut drucken“ an; die ZIP-Datei nennt sie unter dem Knopf, statt sie stillschweigend
  wegzulassen. Die ZIP-Datei und „Alle Dateien herunterladen“ holen vorher den aktuellen Stand – auch Bildkarten, die Claude angelegt
  oder neu gestaltet hat, während die Seite offen war, sind dabei (bzw. werden genannt); die alten Karten einer neu gestalteten PDF kommen
  nie in die Druckdateien. Hochgeladene Bildkarten in einem anderen Format (z. B. A5 vom Verlag) kommen in den Druckdateien auf A4
  (Quer- bzw. Hochformat bleibt); gespeichert bleibt Ihre PDF, wie sie war. Bildkarten, die vor dem 16.11.2026 angelegt wurden, stehen
  nicht auf der Liste – mit dem Schalter nehmen Sie sie bei Bedarf auf.
* **Wiederverwendete Bildkarten (seit dem 16.11.2026):** Verweist der Verlaufsplan einer Sitzung auf Bildkarten einer **anderen** Sitzung
  desselben Kurses (z. B. dieselben Karten zu Josef in der nächsten Stunde noch einmal), stehen sie **auch auf der Druckliste dieser
  Sitzung** – wie neue Bildkarten mit 1 Exemplar, einseitig, farbig, mit dem Kurs dieser Sitzung im Namen, in der ZIP-Datei, in den
  Druckaufträgen der Startseite und in „Ich bin jetzt im Unterricht“. In der Zeile steht, aus welcher Sitzung sie kommen. Anzahl, Farbe und
  einseitig/beidseitig ändern Sie hier nur für diese Sitzung; **„Nicht ausdrucken“** nimmt sie nur hier herunter, darunter steht dann
  **„Wieder ausdrucken“**. Die Druckliste der Sitzung, der die Bildkarten gehören, bleibt unverändert. Entfernen Sie den Verweis aus dem
  Verlaufsplan, verschwinden sie auch von dieser Druckliste. Das gilt für alle Bildkarten, auch ältere. Heruntergeladen (einzeln, als ZIP-Datei
  und in „Ich bin jetzt im Unterricht“) heißt die Datei immer nach den Druckangaben dieser Sitzung – auch bei Bildkarten, die Claude gestaltet
  hat. Stehen dieselben Bildkarten in zwei Sitzungen der Druckaufträge (z. B. heute in der Sitzung, der sie gehören, und morgen noch einmal),
  hat jede Sitzung dort ihre eigene Zeile mit ihrem eigenen Namen.
* **Konzentrationsaufgabe:** Zu jeder Sitzung, die Sie mit Claude planen („Stunde mit Claude planen“, auch wenn Claude beim Überarbeiten
  einer Einheit eine Sitzung neu plant), gestaltet Claude zusammen mit dem übrigen Material die **„Konzentrationsaufgabe“** – für Kinder, die
  ihre Aufmerksamkeit in Plenumsphasen nur bündeln können, wenn sie den Sitzkreis verlassen und beim Zuhören etwas ausmalen. Aufbau
  (Jahrgang 1–3; Jahrgang 4 siehe unten): höchstens **zwei A4-Seiten**; die erste Seite und die **obere Hälfte der zweiten** sind **Ausmalbilder** zum Inhalt der Stunde in ihrer
  Reihenfolge (z. B. Bilder zur Geschichte, die Sie erzählen). Die **untere Hälfte der zweiten Seite** hat einen **Lückentext**, eine
  **Ankreuzaufgabe** und ein **Suchsel** zum Inhalt der Stunde, im Schwierigkeitsgrad passend zum Jahrgang des Kurses (Jahrgang 1: zwei, drei
  kurze Sätze in Großbuchstaben mit Bildern im Wörterkasten, Suchsel 6 × 6 nur waagerecht; bis Jahrgang 3: vier, fünf Sätze, ein Wort zu viel im
  Wörterkasten, Suchsel 8 × 8 waagerecht und senkrecht; die gesuchten Wörter stehen immer darunter). Brauchen die Aufgaben mehr als die halbe
  Seite (meist ab Jahrgang 2, damit man in die Lücken gut schreiben kann), wird das Ausmalbild oben auf der zweiten Seite kleiner. Daneben im Seitenrand das Symbol einer
  **roten Karte** mit dem Satz „Diese Aufgaben sind nur Pflicht, wenn du eine rote Karte bekommen hast.“ (seit dem 23.11.2026; schon fertige
  Konzentrationsaufgaben bleiben, wie sie sind, bis Claude sie überarbeitet). **Jahrgang 4 (seit dem 30.11.2026, Nachtrag 60):** Nur die erste Seite
  besteht aus Ausmalbildern (zwei; das dritte Ausmalbild entfällt). Auf der zweiten Seite stehen oben – für alle Kinder, die die Konzentrationsaufgabe
  bekommen – zwei oder drei etwas leichtere Rätsel (etwa auf dem Niveau von Jahrgang 3: Zuordnen mit Linien, ein kleines Kreuzworträtsel, ein
  Silbenrätsel, ein Lückentext, eine Ankreuzaufgabe oder ein Suchsel – Claude wählt passend zur Stunde und wechselt ab), unten, durch eine
  gestrichelte Linie getrennt, wie bisher die Aufgaben zur roten Karte (Lückentext mit fünf, sechs Sätzen und einem Wort zu viel, Ankreuzaufgabe,
  Suchsel 9 × 9 auf dem Niveau von Jahrgang 4). Schrift, Abstände und die Länge der Sätze sind dafür fest vorgegeben, sodass beides auch mit den
  größten Mengen auf die zweite Seite passt (siehe Nachtrag 60).
  Claude stellt sie Ihnen mit dem übrigen Material vor; nach Ihrer Freigabe steht sie **nur** auf
  Ihrer Druckliste „Von der Lehrkraft auszudrucken“ als **„5x - sw - beidseitig - <Kurs> - Konzentrationsaufgabe – <Thema>.pdf“** (z. B. „5x - sw - beidseitig - Reli2 - Konzentrationsaufgabe – Schöpfung.pdf“) und damit auch in den
  Druckaufträgen für den nächsten Arbeitstag – nie in der Elternansicht und nie für die Kinder (als Bildkarten, die Eltern sehen, nimmt
  Unterricks sie gar nicht erst an). Anzahl und Druckart ändern Sie dort wie bei
  jeder Druckvorlage. Im Verlaufsplan nennt Claude sie in der ersten Plenumsphase (gelb markiert). Fehlt sie noch, erinnert Unterricks Claude
  beim Lesen der Sitzung und beim Speichern des Verlaufsplans; hat sie mehr als zwei Seiten, sagt Unterricks es Claude beim Ablegen. Je Sitzung gibt es
  **nur eine** (seit dem 26.11.2026): Legt Claude eine neue an, obwohl die Sitzung schon eine von Claude gestaltete hat (z. B. eine im alten Aufbau von vor dem
  23.11.2026), ersetzt die neue sie – dieselbe Datei auf der Druckliste, Ihre Druckeinstellungen bleiben. Eine von Ihnen hochgeladene bleibt unangetastet.
* **Elternansicht:** **„Sitzungslink für Eltern kopieren“** legt einen geheimen, nicht erratbaren Link in die Zwischenablage (zum
  Weitergeben, z. B. per Elternbrief oder Messenger). Wer ihn hat, sieht diese Sitzung und alle vorherigen Sitzungen dieses Kurses im
  Schuljahr – jede erst, wenn sie laut Plan zu Ende ist (vorher „Diese Unterrichtssitzung hat noch nicht stattgefunden.“). Eltern sehen:
  den **„Hinweis der Lehrkraft“** (optional, ganz oben in einem roten Feld), die Bildkarten zum Durchklicken mit dem Erzähltext, den
  „Inhalt der Unterrichtsstunde“, die „Hausaufgabe“ (nur, wenn eine eingetragen ist), das „Material für die Schüler“ (nur PDFs der
  Kinder) und „Vorherige Unterrichtssitzungen dieses Schuljahres ansehen“. Bei einem Zwischenstopp nur das Material bis dorthin. Nie
  Ideen, Verlaufsplan, Zusammenfassung für die Lehrkraft, Code oder Material nur für Sie. **„Elternansicht ausprobieren“** zeigt Ihnen die Ansicht schon vorher. Ist ein
  Link in falsche Hände geraten: „Link erneuern“ – der bisherige funktioniert dann nicht mehr. Bitte in Hinweisen und Texten für Eltern
  keine Namen von Kindern nennen.
* **Krankheit:** Karte „Krankheit“ → **„Krankmeldung: Diese Stunde fällt aus“**. Eine Vorschau zeigt, wohin die Stunden rücken: Diese
  und alle folgenden Stunden der Einheit wandern um je einen Termin nach hinten (mit Verlaufsplan und Material; unterrichtsfreie Tage der
  Grundschule aus den Einstellungen überspringen sie); die letzte Stunde, die
  hinter das Ende der Einheit rutscht, bleibt ohne Datum in der Einheit stehen. Eltern sehen für den ausgefallenen Termin, dass der
  Unterricht leider nicht stattfinden konnte (der bisherige Elternlink gilt für diesen Termin weiter). In der Einheit und in jeder ihrer
  Sitzungen steht dann ein **roter Kasten** „Die Einheit muss wegen der Ausfälle überarbeitet werden“ mit **„Einheit mit Claude
  überarbeiten“** (kopiert den passenden Prompt; Claude passt die Einheit mit `save_unit_plan` an und verteilt die Termine neu),
  „Erledigt – Hinweis entfernen“ und – solange die Einheit seither nicht geändert wurde – „Krankmeldung rückgängig machen“.
  Eine Selbstlern-Phase (früher Vertretungsmaterial) gibt es in der Grundschule nicht.

## Entwicklung

```bash
npm install
npm run dev          # http://localhost:8787 (D1, R2 und Durable Objects lokal)
npm test             # Unit-Tests
npm run test:e2e     # End-to-End: Lehrkraft + Schüler:in in Chromium, Mock-KI, Nachbau der Feibeitsblatt-API
```

`public/fbanalog.js` (das analoge Arbeitsblatt für die Notfall-Feibeitsblätter) ist aus dem Feibeitsblatt übernommen und wird
nicht von Hand geändert: Nach einer Änderung im Feibeitsblatt `node scripts/fbanalog-sync.mjs <Pfad zu feibeitsblatt/index.html>
[Stand, z. B. Commit]` ausführen (übernimmt die benannten Bausteine unverändert) und `npm test` laufen lassen.

Der End-to-End-Test braucht Playwright mit Chromium (`require("playwright")`) und legt Screenshots in `test-results/` ab. Er prüft
auch die GitHub-Pages-Fassung: `PAGES_API=<Worker-Adresse> npm run build` erzeugt `dist-pages/`, der Test liefert sie von einer
zweiten Adresse aus (CORS, WebSocket, Links zum Worker, keine CSP-Fehler, Schutz gegen Einbetten). Am Ende öffnet er alle Seiten und
die wichtigsten Dialoge auf iPhone SE, iPhone 13 und iPad und prüft, dass man nur senkrecht scrollen muss (nichts ragt über den Rand,
nichts scrollt seitlich – Fundstellen in `test-results/mobile-audit.json`); mit `MOBILE_SHOTS=1` legt er von jeder Seite ein
Bildschirmfoto in `test-results/mobil/` ab. Danach bedient er Dialoge nur mit der Tastatur: Tab und Umschalt+Tab bleiben im obersten
offenen Dialog (nie auf der Seite dahinter), Esc schließt bei zwei Dialogen übereinander nur den oberen, der Fokus geht an den Auslöser
zurück – auch wenn die Seite ihn inzwischen neu gezeichnet oder gelöscht hat, in Codefolie, Präsentationsmodus und Escape-Room; am Handy
verdeckt eine Meldung den fokussierten Knopf im Dialog nicht; mit `DIALOG_SHOTS=1` legt er Bildschirmfotos mit sichtbarem Fokusrahmen
in `test-results/dialoge/` ab.

`npm run build` legt jeden Stand in einen eigenen Ordner `/v/<Stand>/` (Stand = Prüfsumme über `public/` und die Bibliotheken, für Worker
und GitHub Pages gleich); `index.html` lädt `app.js` dieses Stands, die Startdatei `/boot.js` springt nur ein, wenn es den Stand nicht mehr
gibt (veraltetes `index.html`), und erfragt ihn dann über `/version.json`. So mischt ein offener Tab nach einem Deploy nie alte und neue
Programmteile (Fehler vom 14.11.2026, Einzelheiten in `docs/ARCHITEKTUR.md`, 4t).
`public/` bleibt unversioniert. Der End-to-End-Test spielt das mit zwei Ständen nach (Schritt „Nach einem Update“, auch mit einem
eigenen `wrangler dev` auf Port 8795 – vor einem Lauf frei halten); mit `UPDATE_SHOTS=1` legt er Bildschirmfotos der Hinweise in
`test-results/update/` ab.

Die Grenzen der Speicheranzeige (Fußzeile der Lehrkraft) lassen sich als Variablen des Workers setzen: `STORAGE_LIMIT_BYTES` (Dateien in R2,
Vorgabe 9 GB – darüber lehnt der Worker Uploads ab) und `DB_LIMIT_BYTES` (Datenbank, Vorgabe 500 MB des kostenlosen D1-Plans; nur für die Anzeige).
