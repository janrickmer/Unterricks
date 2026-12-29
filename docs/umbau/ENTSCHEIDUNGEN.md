# Entscheidungen zum Umbau

Hier steht, was die Lehrkraft entschieden hat. Wo eine Entscheidung der Wunschliste (`WUENSCHE.md`) widerspricht oder sie
genauer fasst, **gilt die Entscheidung**. Neue Entscheidungen tragen nur Klärungsrunden ein (Kennung `<n>.H1`; für Wunsch 13 auch 0.H4 und 0.H5) – mit Datum,
fortlaufender Nummer und der Kennung der Sitzung. Bau-Sitzungen lesen hier, schreiben hier aber nicht.

## Feststehend

| Nr. | Datum | Entscheidung |
|---|---|---|
| E1 | 11.12.2026 | **Reihenfolge:** erst der Umzug auf den IONOS VPS Linux S+ (Domain unterricks.de), danach alle neuen Funktionen. Neue Funktionen werden nur noch auf dem neuen Server gebaut. |
| E2 | 11.12.2026 | **Zeitfenster:** Die Vorarbeit (Abschnitt 0) darf ab dem 11.12.2026 laufen; die Hauptphase beginnt am 18.12.2026, Ziel ist der 10.01.2027. Unterricht ist bis einschließlich 22.12.2026 und wieder ab 13.01.2027 – bis zum Umschalten bleibt das heutige System ungestört. Umschalten frühestens nach Unterrichtsschluss am 22.12.2026, spätestens am 06.01.2027. *Der Teil zum Unterricht bis 22.12.2026 und zum frühesten Umschalten ist überholt durch E30; der Rest gilt weiter.* |
| E3 | 11.12.2026 | **Altes Feibeitsblatt:** Das eigenständige Feibeitsblatt (eigenes Repository, Cloudflare) bleibt unverändert bestehen und wird nicht abgeschaltet; ob es später umzieht, ist offen. Unterricks behandelt es als Auslaufmodell: Sobald Unterricks-Feibeitsblatt abgenommen ist, speichert Unterricks dort nichts Neues mehr. Bis dahin muss die heutige Anbindung weiter funktionieren. |
| E4 | 11.12.2026 | **Arbeitsplatz der Lehrkraft:** am PC nur Chrome mit der Claude-Erweiterung – kein Terminal, keine Desktop-App. Alles Serverseitige muss ohne SSH vom Rechner der Lehrkraft auskommen. |
| E5 | 11.12.2026 | **KI:** Die Planung von Einheiten und Sitzungen bleibt bei Claude über den Konnektor. Andere KI-Aufgaben sollen später über den IONOS AI Model Hub laufen (Wunsch 13) – erst nach der Modellentscheidung der Lehrkraft. *Der Teil zum IONOS AI Model Hub ist überholt durch E11; der Rest gilt weiter.* |
| E6 | 11.12.2026 | **Schülerkonten** sind freiwillig und kommen ohne Klarnamen aus (Wunsch 10). Gebaut wird hinter einem Schalter; eingeschaltet wird erst nach der Datenschutz-Klärung mit der Schule. |
| E7 | 11.12.2026 | **Sprachregelung:** „Feibeitsblatt“ meint in diesem Umbau immer Unterricks-Feibeitsblatt, außer es steht „altes Feibeitsblatt“ da. |
| E8 | 11.12.2026 | **Konto-ID (Wunsch 10):** Sie wird aus Kürzel und Geburtstag berechnet. Nur wenn für zwei verschiedene Konten dieselbe ID herauskäme, wird eine zufällige Zahl ergänzt. Die ID ist damit vorhersagbar: Sie ist nie ein Geheimnis und nie allein der Zugang. |
| E9 | 11.12.2026 | **Quiz (Wunsch 10):** 30 Sekunden je Frage (nicht 20). Eine Runde endet sofort, wenn alle noch mitspielenden Spieler:innen geantwortet haben, spätestens nach 30 Sekunden. |
| E10 | 11.12.2026 | **Stufen 1–4 der Abgaben (Wunsch 11):** Sie werden ohne KI aus den gespeicherten Schritten berechnet (bearbeitet, KI-Feedback angefordert, danach überarbeitet). Zeigt das Konzept in 7.H1, dass das nicht reicht, entscheidet die Lehrkraft neu. |
| E11 | 11.12.2026 (0.H5) | **KI-Dienst (Wunsch 13):** Der IONOS AI Model Hub scheidet aus, weil sich das Angebot der IONOS Cloud nur an Gewerbetreibende richtet und die Lehrkraft Privatperson ist. Die KI-Aufgaben außer der Planung (siehe E5) laufen später über einen europäischen KI-Dienst mit OpenAI-kompatibler Schnittstelle, der Privatpersonen annimmt. Favorit ist OVHcloud AI Endpoints; endgültig wählt die Lehrkraft nach der Recherche 0.H4. Der Rest von Wunsch 13 bleibt: Vorschläge und Kostentabelle zuerst, Kostenzähler in Euro, 20-Euro-Sperre, Ausweich-KI. Der IONOS VPS (E1) ist davon nicht berührt. |
| E12 | 11.12.2026 (0.H4) | **KI-Dienst endgültig (E11):** OVHcloud AI Endpoints (OpenAI-kompatibel, `https://oai.endpoints.kepler.ai.cloud.ovh.net/v1`, Abrechnung je Token). Alle KI-Aufgaben außer der Planung über den Konnektor laufen über diesen **einen** Dienst. Rechenzentrum laut Katalog in Frankreich, vertraglich in der EU; Ein- und Ausgaben werden laut Vertrag nicht gespeichert und nicht zum Training genutzt; der Vertrag zur Auftragsverarbeitung gehört automatisch zum Vertrag. Konto: Privatkonto mit Public-Cloud-Projekt (0.P5); siehe V1. |
| E13 | 11.12.2026 (0.H4) | **Modellzuteilung (F19):** `DeepSeek-V4.1-Flash-1017` für Prüfung gegen die Checkliste, ausführlichere Hinweise, Erklär-Chatbot, Lösungs- und Checklisten-Vorschlag; `gemma-4-26b-a4b` für die KI-Begriffshilfe. Denkmodus aus. Grund: Die drei besten Modelle für Deutsch (DeepSeek-V4.1-Flash, Qwen3.5-397B, Qwen3.8-27B) liegen in unabhängigen Tests gleichauf, DeepSeek ist von ihnen das günstigste; für kurze Begriffserklärungen reicht das schnellere Gemma 4. Geschätzt 0,93 € brutto im Monat beim bisherigen Verbrauch, 9,30 € beim zehnfachen. Vor dem Einsatz bei Schüler:innen vergleicht 5.H2 jede Aufgabe mit der Stufe tiefer und höher. |
| E14 | 11.12.2026 (0.H4) | **Planungs-Knöpfe in Unterricks** (Planungs-Chat, Schulportal-Eintrag und Feibeitsblatt-Entwurf aus dem Chat) laufen ebenfalls über OVHcloud, mit `DeepSeek-V4.1-Flash-1017`. Die kostenlosen US-Dienste (Groq, Gemini, Cerebras, OpenRouter) und Workers AI entfallen in Unterricks. Das alte Feibeitsblatt behält seine eigene KI-Einstellung (E3). |
| E15 | 11.12.2026 (0.H4) | **Zuteilung änderbar:** In den Einstellungen von Unterricks wählt die Lehrkraft je KI-Aufgabe ein Modell aus der OVH-Liste, mit Kostenschätzung je Modell. Vorgabe ist die Zuteilung aus E13/E14; ein Knopf stellt sie wieder her. |
| E16 | 11.12.2026 (0.H4) | **20-€-Grenze (F17):** 20 € brutto (inkl. 19 % USt., wie auf der Rechnung) je Kalendermonat, fest im Code. Ab 15 € zeigt Unterricks eine Warnung. Erreicht der Zähler die Grenze, sperrt Unterricks OVHcloud bis zum Monatsende und nutzt die Ausweich-KI. Am 1. des Monats ist OVHcloud wieder frei. Unterricks zählt selbst, weil OVHcloud keine harte Ausgabengrenze anbietet. |
| E17 | 11.12.2026 (0.H4) | **Ausweich-KI:** frei wählbar, ohne Vorgabe – ein OpenAI-kompatibler Dienst mit Basis-Adresse, Schlüssel und Modell, den die Lehrkraft in den Einstellungen einträgt. Sie springt ein, wenn OVHcloud an der Grenze gesperrt ist oder nicht antwortet. (Recherche 0.H4: Regolo.ai und Scaleway nehmen laut AGB Privatpersonen an und rechnen in der EU; die Mistral-API nur Geschäftskunden.) |
| E18 | 11.12.2026 (0.H4) | **OVHcloud-Konto und Haftpflicht (F18):** Das Privatkonto genügt. Die AGB der OVH GmbH gelten für Verbraucher wie für Gewerbetreibende; wer Verbraucher ist, bestimmt das deutsche Recht (AGB 14.1), also § 13 BGB – danach bleibt eine angestellte oder verbeamtete Lehrkraft Verbraucher, auch wenn sie etwas für ihren Beruf nutzt. Nur die Anleitung zur Kontoerstellung ist enger gefasst („für ihren privaten Bedarf“); eine schriftliche Nachfrage bei OVHcloud ist freiwillig, im ungünstigsten Fall wäre die Kontoart zu ändern. Die nach AGB 10.6 bei beruflicher Nutzung verlangte Haftpflichtversicherung besteht als Diensthaftpflicht der Lehrkraft (Grenze für Vermögensschäden nicht geprüft). Land und Auftragsverarbeitung: siehe E12. Wer datenschutzrechtlich verantwortlich ist, bleibt Teil der Datenschutz-Klärung mit der Schule (0.H3, E6). |
| E19 | 12.12.2026 (1.H1) | **Server (Steckbrief 0.P2) und Neuaufbau:** IONOS „VPS 1-2-60“ – 1 vCore, 2 GB RAM, 60 GB NVMe, Rechenzentrum Berlin, Ubuntu 26.04, eine IPv4-Adresse, keine IPv6-Adresse. Der Server wird über „Image neu installieren“ frisch aufgesetzt (Ubuntu 26.04 ohne Docker, Startskript im Feld „Benutzerdaten“); was jetzt darauf liegt, darf gelöscht werden. DNS (Schritt 0.P4): A-Einträge für `@`, `www`, `test` und `system` auf die Adresse des Servers; der AAAA-Eintrag für `@` entfällt. |
| E20 | 12.12.2026 (1.H1) | **Zugänge zum Server:** In der IONOS-Firewall bleiben eingehend nur die Ports 80 und 443 offen; 22, 8443 und 8447 werden geschlossen, der SSH-Dienst auf dem Server wird abgeschaltet. Notzugang ist allein „Remotekonsole öffnen“ im IONOS-Panel. |
| E21 | 12.12.2026 (1.H1) | **Zeiger `live`:** Er ist ein Branch `live` im Repository. Nur die Lehrkraft gibt frei, was auf unterricks.de und mit Systemrechten auf dem Server läuft; Freigabe-Sitzungen bereiten das vor. Alles, was auf dem Server mit Systemrechten läuft, kommt nur von `live` (siehe E27). **Wie** die Freigabe technisch erzwungen wird, regelt E29 – die zuerst gewählte GitHub-Regel („nur ich per Klick auf Merge“) trägt nicht, weil Sitzungen auf GitHub unter dem Konto der Lehrkraft handeln. |
| E22 | 12.12.2026 (1.H1) | **Testserver (F2):** test.unterricks.de bekommt eine **entschärfte Kopie** der echten Daten: Eltern-, Kollegiums- und Schüler-Zugänge, Sitzungen und vertraute Geräte der Lehrkraft, Konnektor-Schlüssel und KI-Schlüssel werden beim Import ungültig gemacht. Kein zusätzliches Passwort vor der Seite; Suchmaschinen sind ausgesperrt. Wie man hineinkommt, regelt E28. |
| E23 | 12.12.2026 (1.H1) | **Sicherung (F1):** Kein externer Speicherdienst. Der Server sichert täglich auf die eigene Platte; die Lehrkraft lädt die verschlüsselte Sicherung selbst herunter, Unterricks erinnert wöchentlich daran. Den Wiederherstellungsschlüssel zeigt Unterricks einmalig in den Einstellungen; die Lehrkraft verwahrt ihn. Dazu eine monatliche Probe-Wiederherstellung auf dem Server. Bekannte Folge: Geht der Server verloren, fehlt alles seit dem letzten Download (siehe V2). |
| E24 | 12.12.2026 (1.H1) | **KI ab dem Umschalten (F3):** Die KI-Knöpfe in Unterricks nutzen sofort OVHcloud (E12), eingetragen als „eigener Dienst“ – ohne Euro-Zähler und ohne 20-€-Sperre, bis Paket 5.H1 beides baut. Die Lehrkraft tippt den Schlüssel aus 0.P5 in die Einstellungen. Die bisherigen KI-Schlüssel (Groq, Gemini, …) ziehen nicht mit um; Workers AI entfällt. |
| E25 | 12.12.2026 (1.H1) | **Altes Feibeitsblatt (F4):** Dort wird eine Zeile geändert, damit es unterricks.de als Unterricks-Adresse kennt (die beiden alten Adressen bleiben erlaubt) – Paket 2.H2, nur mit ausdrücklicher Freigabe in dessen Prompt (E3). |
| E26 | 12.12.2026 (1.H1) | **Änderungen am Altsystem für den Umzug:** Eingeplant sind zwei Änderungen am laufenden System: (1) vor dem Probe-Umzug ein Nur-Lese-Export, den nur der neue Server abrufen kann (Paket 1.H7); (2) beim Umschalten ein Wartungsmodus mit Umleitung der alten Adressen auf unterricks.de (Paket 2.H1). Die Freigabe selbst steht jeweils erst im Prompt des Pakets. |
| E27 | 12.12.2026 (1.H1) | **Leitplanken L1–L7 (F6):** übernommen mit diesen Änderungen: (a) alles mit Systemrechten kommt nur von `live`, nie automatisch aus `umbau`; (b) der PDF-Druck läuft als abgeschotteter lokaler Dienst ohne Netzzugang; (c) jede Instanz bekommt ein eigenes neues Server-Geheimnis, die wenigen versiegelten Werte übersetzt der Import; (d) Sicherung wie E23; (e) ein Wächter außerhalb des Servers meldet Ausfälle. Begründung je Leitplanke: `ZIELBILD.md`, Abschnitt 2. |
| E28 | 12.12.2026 (1.H1) | **Anmeldung am Testserver** (Nachfrage nach dem Gegenlesen durch `sicherheit`): test.unterricks.de bekommt einen **eigenen Testzugang mit eigenem Passwort** – das echte Passwort der Lehrkraft wird dort nie eingegeben, weil auf dem Testserver auch noch nicht abgenommener Code läuft. Beim Entschärfen wird der Zugang der Lehrkraft nicht übernommen und die gespeicherte Verbindung zum alten Feibeitsblatt aus der Kopie gelöscht. Die Lehrkraft legt das Test-Passwort einmal an (mit dem Einrichtungscode der Testinstanz, den sie in der IONOS-Remotekonsole abliest); es bleibt über spätere Auffrischungen der Testdaten erhalten. |
| E29 | 12.12.2026 (1.H1) | **Freigabe-Passwort am Server** (Nachfrage nach dem Gegenlesen durch `pruefer`; ersetzt den Mechanismus aus E21): Der Server übernimmt einen neuen Stand von `live` – Anwendung auf unterricks.de, Systemebene und Aufträge – erst, wenn die Lehrkraft ihn auf `https://system.unterricks.de/freigabe/` mit einem Freigabe-Passwort bestätigt, das nur sie kennt. Sie legt es einmal mit dem Systemcode aus der IONOS-Remotekonsole fest. Je Freigabe: Seite öffnen, die angezeigte Stand-Kennung mit der aus der Abschlussnachricht der Sitzung vergleichen, Passwort eintippen. Den Branch `live` selbst darf eine Sitzung bewegen, deren Prompt die ausdrückliche Freigabe enthält; eine GitHub-Regel und ein zweites GitHub-Konto braucht es nicht. |
| E30 | 17.12.2026 (Lehrkraft, direkt) | **Zeitfenster – Ferienbeginn (ändert E2):** An der Schule der Lehrkraft beginnen die Weihnachtsferien schon mit dem Ende des Schultags am 18.12.2026. Unterricht ist bis einschließlich 18.12.2026 und wieder ab 13.01.2027. Umschalten frühestens nach Unterrichtsschluss am 18.12.2026, spätestens am 06.01.2027. Alles andere aus E2 gilt weiter (Hauptphase ab 18.12.2026, Ziel 10.01.2027; bis zum Umschalten bleibt das heutige System ungestört). Eingetragen auf ausdrücklichen Auftrag der Lehrkraft vom 17.12.2026, außerhalb einer Klärungsrunde. |
| E31 | 18.12.2026 (1.H6C, Klärung auf Auftrag der Lehrkraft) | **Sockets der Instanzen** (offene Frage 5 aus dem Ergebnis von 1.H6): Die Unix-Sockets der Instanzen „live“ und „test“ legt **systemd** an (Socket-Aktivierung wie bei den Druckern). Ihre Ordner unter `/run/unterricks/` gehören root (lesbar nur für die Gruppe von Caddy); die Instanz bekommt den fertigen Socket und kann in dem Ordner nichts anlegen, löschen oder ersetzen. Grund: Code aus `umbau` läuft ungeprüft als Benutzer der Testinstanz; solange ihm der Ordner gehört, könnte er `test.sock` durch einen Verweis auf den Socket von „live“ ersetzen – Caddy leitete test.unterricks.de dann an „live“ weiter, und die Prüfungen des Ausrollens fragten „live“ statt „test“. Gebaut wird das als eigenes Paket **1.H6C direkt vor 1.H7**, also bevor echte Daten auf dem Server liegen. Gewählt statt fester Ports mit Bind-Sperre je Dienst (gleichwertig nur, wenn wirklich jeder Dienst gesperrt ist – mehr Stellen, an denen eine Lücke entstehen kann). |
| E32 | 20.12.2026 (Lehrkraft, direkt) | **Weitere Anwendungen auf dem Server:** Auf dem IONOS-Server sollen später neben Unterricks weitere Anwendungen der Lehrkraft laufen. Jede davon läuft in einer **von Unterricks getrennten Umgebung**: eigener Bereich mit eigenen Daten, eigenen Benutzern und Prozessen und eigenen Geheimnissen, getrennt von Unterricks und von anderen Programmen auf dem Server; gemeinsam genutzt wird nur, was alle brauchen (etwa Caddy für die Ports 80 und 443 und die Zertifikate). Der Umbau berücksichtigt das bei Entscheidungen am Server, baut für weitere Anwendungen aber nichts: Er vermeidet Festlegungen, die eine solche getrennte Umgebung später verhindern oder nur mit einem Umbau der Systemebene erlauben würden – etwa dass Unterricks den ganzen Server, Caddy oder den Arbeitsspeicher für sich allein voraussetzt. Eine weitere Anwendung wird erst eingebaut, wenn der Umzug von Unterricks abgeschlossen ist, und ist nicht Teil dieses Umbaus. Eingetragen auf ausdrücklichen Auftrag der Lehrkraft vom 20.12.2026, außerhalb einer Klärungsrunde. |
| E33 | 21.12.2026 (Lehrkraft, direkt) | **Export vor dem AVV** (Frage von `sicherheit` aus dem Ergebnis von 1.H7): Der Nur-Lese-Export im heutigen System (Paket 1.H7, E26) **soll schon vor dem Abschluss des Vertrags zur Auftragsverarbeitung** mit IONOS (Schritt 1.P1, R15) bereitstehen. Daten holt der Server erst mit einem Umzugs-Auftrag, der ein Datum dieses Vertrags nennt (Feld `avv`; ohne das Feld läuft kein Umzugs-Auftrag; ob es das richtige Datum ist, prüft die Lehrkraft auf der Freigabe-Seite, die es anzeigt), und erst nachdem die Lehrkraft den Stand mit diesem Auftrag freigegeben hat (E29); ohne Auftrag ruft der Server nichts ab. **In Kauf genommenes Restrisiko:** Diese Bedingungen prüft allein der Import auf dem Server; der Export selbst prüft nur die Signatur. Wer den privaten Signier-Schlüssel hat (root auf dem Server bei IONOS, `/etc/unterricks/umzug/` – also auch Code der Systemebene und technisch der Hoster), könnte bis einschließlich 28.02.2027 alle Daten außer den KI-Schlüsseln und der Sperrliste `locks` abrufen, darunter den Passwort-Hash der Lehrkraft samt Salz, die Sitzungscodes im Klartext und die Eltern- und Kollegiums-Links (als Umschlag für den zweiten privaten Schlüssel im selben Ordner). Der Export antwortet bis dahin auch auf „test“ und „live“ (die Node-Laufzeit lädt `worker/index.js`). Eingetragen nach der Antwort der Lehrkraft vom 21.12.2026, außerhalb einer Klärungsrunde. |
| E34 | 22.12.2026 (Lehrkraft, direkt) | **Frist für den Spiegel des Altsystems** (Frage 2 aus Abschnitt 6 von `DREHBUCH.md`): Der Spiegel des Altsystems auf dem Server – die nicht entschärfte Kopie aller Daten, nur für root lesbar – wird **erst 28 Tage nach dem Tausch** (dem gelungenen endgültigen Umzug) gelöscht statt nach 14, spätestens weiterhin mit dem Ablauf des Exports (Ende 28.02.2027). Umgesetzt mit Paket 1.H8B. Eine Auftragsart, die den Spiegel vorzeitig löscht (Möglichkeit b der Frage), nennt die Entscheidung nicht; gebaut wird sie deshalb nicht. Eingetragen auf ausdrücklichen Auftrag der Lehrkraft vom 22.12.2026, außerhalb einer Klärungsrunde. |
| E35 | 28.12.2026 (3.H1) | **Klassen am Gymnasium je Schuljahr (F20):** Jedes Schuljahr hat einen eigenen Eintrag, wie heute schon in der Grundschule. Ältere stehen unter „Frühere Schuljahre“. |
| E36 | 28.12.2026 (3.H1) | **Kurse der Q-Phase (F21):** Ein Kurs läuft das ganze Schuljahr („Q1/Q2 GK“); jede Einheit darin gehört weiter zu Q1 oder Q2. So gehen Stundenplan und Zwischenstopps über den Halbjahreswechsel weiter. |
| E37 | 28.12.2026 (3.H1) | **Laufende Nummer der Sitzungen (F22):** Wird eine Stunde eingefügt oder gestrichen, rücken die folgenden Nummern nach; es gibt keine Lücken. |
| E38 | 28.12.2026 (3.H1) | **Neuer Stundenplan (F23):** Die Lehrkraft sieht eine Vorschau. Dann verteilt Unterricks alle noch nicht gehaltenen Sitzungen der Reihe nach auf die neuen Termine, ohne Tokens zu verbrauchen, und zeigt den Hinweis zum Überarbeiten. „Nur speichern“ steht daneben. |
| E39 | 28.12.2026 (3.H1) | **Ausfall – Sitzungen bleiben, und es wird immer gefragt (F24):** Nimmt die Lehrkraft eine Klasse aus dem Stundenplan, bleiben Einheit, Sitzungen und Material; künftige Sitzungen verlieren nur ihren Termin. Dazu die Lehrkraft wörtlich: „Bei 5 ist a) gut, aber trotzdem muss immer beim Eintragen einer Ausfallenden Sitzung erfragt werden, wie das abgespeichert werden soll.“ *Auslegung der Klärungsrunde (3.H4):* Überall, wo ein Ausfall eingetragen wird, fragt Unterricks vor dem Speichern, was mit den betroffenen Sitzungen geschieht: verschieben, nur den Termin streichen oder in den Papierkorb. Ohne Antwort wird nichts gespeichert. Bei „Unterrichtsfreie Tage“ fragt Unterricks schon heute (verschieben oder stehen lassen); das bleibt so. Am Gymnasium bekommt die Sitzung dafür einen Knopf „Diese Sitzung fällt aus …“, den es bisher nur in der Grundschule gibt. |
| E40 | 28.12.2026 (3.H1) | **Kompetenzbereiche in E- und Q-Phase (F25):** Sie kommen aus dem KCGO, wenn es in den Planungsgrundlagen liegt, sonst aus dem Kerncurriculum der Sek I. |
| E41 | 28.12.2026 (3.H1) | **Reihenfolge Analyse → Urteil → Handlung in Politik und Wirtschaft (F26):** Claude plant so. Weicht ein Plan ab, speichert Unterricks ihn und warnt. |
| E42 | 28.12.2026 (3.H1) | **Große Kästen auf der Startseite (F27, anders als empfohlen):** „Druckaufträge …“ und „… einpacken“ bleiben zusätzlich zu den neuen Knöpfen unter den Wochentagen. |
| E43 | 28.12.2026 (3.H1) | **„Sie sind gerade im Unterricht“ (F28):** Der Kasten steht während der Stunde über dem Kalender. Sonst ist der Kalender ganz oben. |
| E44 | 28.12.2026 (3.H1) | **Termine, für die es noch keine Sitzung gibt (F29):** Sie erscheinen im Kalender blass als „noch nicht geplant“ und führen zur Einheit oder Klasse. |
| E45 | 28.12.2026 (3.H1) | **Zwei Aufgaben aus 1.H8B (F30):** Die zwei Wartestellen im E2E-Schritt `timer` kommen in 3.H2. Die Meldung liegen gebliebener Ordner auf der Statusseite kommt in 3.H3, als eigener kleiner Pull Request. |
| E46 | 28.12.2026 (3.H1) | **A- und B-Wochen (Änderung am Vorschlag „nur wöchentliche Termine“):** Die Lehrkraft wörtlich: „Richte es so ein, dass ich bei einer Klasse / einem Kurs hinterlegen kann, ob es A- & B-Wochen gibt. Diese können manchmal auch nur einzelne der Sitzungen betreffen, während andere Sitzungen weiterhin regelmäßig jede Woche vorkommen.“ *Auslegung der Klärungsrunde:* Bei der Klasse steht, ob es A- und B-Wochen gibt; dann hat jeder ihrer Termine die Wahl „jede Woche“, „nur A-Woche“ oder „nur B-Woche“. Welche Kalenderwoche eine A-Woche ist, gilt je Schule für alle Klassen und lässt sich ab einem Datum berichtigen. |
| E47 | 28.12.2026 (3.H1) | **Vorgaben der Klärungsrunde, denen die Lehrkraft zugestimmt hat** („Ansonsten immer a)“): (1) Menü: Startseite, Klassen & Unterrichtseinheiten, Planungsgrundlagen, Einstellungen, Abmelden; alte Links und Lesezeichen funktionieren weiter. (2) Der Kalender bleibt eine Wochenansicht zum Blättern, die Liste beginnt heute. (3) Im Kalender steht Grün für Grundschule und Blau für Gymnasium, das Fach steht als Text dabei; die heutigen Fachfarben entfallen dort. (4) Reichen die Termine nach einer Änderung des Stundenplans nicht, bleiben die letzten Sitzungen ohne Datum, und der Hinweis nennt sie. (5) Kompetenzbereiche liest Claude je Fach aus dem Kerncurriculum, die Lehrkraft bestätigt sie einmal, Unterricks merkt sich die Liste. (6) Bestehende Einheiten bekommen keine Kompetenz von selbst; Claude schlägt sie beim Planen der nächsten Sitzung vor, oder die Lehrkraft wählt sie in der Einheit. (7) Löschen lassen sich nur Klassen ohne Einheiten und Sitzungen. |

Aus dem Auftrag vom 11.12.2026 folgen außerdem diese festen Rahmenbedingungen (Einzelheiten in `ARBEITSWEISE.md`):

- Bis zum Umschalten ändert sich am laufenden System nichts. Jeder Push auf `ccr-a0b9567a-04ain7` veröffentlicht sofort –
  dorthin wird nur nach ausdrücklicher Freigabe im Prompt gepusht.
- Das Repository ist öffentlich: keine Geheimnisse, keine echten Namen, keine Schülerdaten in Dateien, Commits oder
  Actions-Protokollen.
- Den Zeiger `live` (→ unterricks.de) bewegt nur eine Sitzung, deren Prompt die ausdrückliche Freigabe der Lehrkraft
  enthält; wirksam wird der Stand erst, wenn die Lehrkraft ihn auf dem Server mit ihrem Freigabe-Passwort bestätigt
  (E21, E29).

## Leitplanken für den Umzug (Vorschlag der Vorarbeit – entschieden mit E27)

Die Klärungsrunde 1.H1 hat diese Punkte am Code geprüft. Es gilt **E27**; was je Leitplanke übernommen oder geändert
wurde, steht in `ZIELBILD.md`, Abschnitt 2. Der Wortlaut unten ist der ursprüngliche Vorschlag und bleibt nur zum
Nachlesen stehen.

- **L1 Verträglichkeits-Schicht statt Neuschreiben:** Der Worker-Code bleibt; eine Node-Laufzeit stellt die Bindungen bereit
  (D1 → `node:sqlite`, R2 → Dateisystem, LiveRoom/Durable Object → WebSockets, Speicher und Wecker im Prozess, ASSETS →
  statische Dateien samt `/v/<build>/`, `scheduled` → Zeitgeber, BROWSER → lokales Chromium hinter der vorhandenen
  Render-Schnittstelle; die Workers-AI-Bindung entfällt). Abnahme: alle Unit-Tests und die komplette E2E-Suite laufen grün
  gegen die neue Laufzeit.
- **L2 Ausrollen ohne SSH:** Der Server holt sich den Stand selbst aus dem öffentlichen Repository. Branch `umbau` →
  test.unterricks.de; ein Zeiger `live` → unterricks.de, den nur eine ausdrückliche Freigabe bewegt. Gesundheitsprüfung,
  automatisches Zurückrollen, öffentliche Statusseite ohne sensible Inhalte.
- **L3 Ersteinrichtung** über IONOS „Image neu installieren“ mit Startskript (Feld „User Data“); Rückfall: KVM-Konsole mit
  einer einzigen Befehlszeile. Geheimnisse entstehen auf dem Server. Nichts Geheimes im Chat, im Repository oder in
  Actions-Protokollen (die sind öffentlich).
- **L4 Daten-Umzug:** signierter Nur-Lese-Export aus dem alten Worker (Tabellen, R2-Dateien, LiveRoom-Zustände,
  Einstellungen), den nur der neue Server abholen kann; beliebig oft probbar; Prüfbericht mit Zählungen und Prüfsummen.
  KI-Schlüssel trägt die Lehrkraft im Zweifel neu ein.
- **L5 Alte Adressen** (unterricks.janrickmer.de, unterricks.feindt.workers.dev) leiten nach dem Umschalten samt Pfad und
  #-Teil auf unterricks.de um. Der Konnektor wird neu verbunden.
- **L6 „Nachts in Ruhe“:** eine Auftragsliste mit „sofort“ und „nachts“ (PDF-Druck, Aufräumen, Sicherungen, später die
  Wochen-Auswertung). Der Server ist klein (laut Tarif 1–2 Kerne, 2 GB RAM – im Steckbrief prüfen): sparsam planen.
- **L7 Sicherung:** täglich, verschlüsselt, mit geübter Wiederherstellung.

## Offene Fragen

Jede Frage gehört zu der Klärungsrunde, die sie stellt (gesammelt, mit Empfehlung). Beantwortete Fragen wandern mit Datum
und neuer Nummer nach oben; hier bleibt dann nur ein Verweis.

### Abschnitt 1 und 2 (Klärungsrunde 1.H1)

- F1 → E23 · F2 → E22 · F3 → E24 · F4 → E25 · F6 → E27 · offene Frage 5 aus dem Ergebnis von 1.H6 (Sockets der Instanzen) → E31 · Frage aus dem Ergebnis von 1.H7 (Export vor dem AVV) → E33 · Frage 2 aus Abschnitt 6 des Drehbuchs (Spiegel des Altsystems) → E34; Frage 1 dort (Datenschutzhinweis) beantwortet die Lehrkraft im Prompt von 2.H1.
- **F5** Zeitpunkt des Umschaltens: **von der Lehrkraft am 12.12.2026 vertagt** („Ein genauer Termin steht noch nicht
  fest“). Es gilt das Fenster aus E2 in der Fassung von E30 (nach Unterrichtsschluss am 18.12.2026 bis spätestens
  06.01.2027). Den Termin
  nennt die Lehrkraft im Prompt von Paket 2.H1; nur dieses Paket wartet darauf.

### Wünsche 2, 8, 4 und 1 – Klassen, Einheiten, Startseite (Klärungsrunde 3.H1)

- F20 → E35 · F21 → E36 · F22 → E37 · F23 → E38 · F24 → E39 · F25 → E40 · F26 → E41 · F27 → E42 · F28 → E43 · F29 → E44 ·
  F30 → E45. Dazu E46 (A- und B-Wochen) und E47 (Vorgaben, denen die Lehrkraft zugestimmt hat). Das Datenmodell dazu
  steht in `DATENMODELL.md`.

### Wunsch 10 – Schülerkonten, Fachbegriffe, Spiele (Klärungsrunden 6.H1 und 8.H1)

- **F7** Rechenweg der Konto-ID: Sollen Kürzel und Geburtstag aus der ID ablesbar sein oder nicht?
- **F8** Womit meldet man sich an (ID, Kürzel + Geburtstag, etwas anderes) – zusammen mit dem Passwort?
- **F9** „Passwort eingeben und 2× bestätigen“: wirklich drei Eingaben oder Eingabe + eine Bestätigung?
- **F10** Quiz-Punkte: „zwei Nachkommastellen“ sind Hundertstelsekunden, nicht Millisekunden – so umsetzen?
  (Die Punkteformel richtet sich nach E9: 30 Sekunden je Frage.)

### Wunsch 11 – Unterricks-Feibeitsblatt (Klärungsrunde 7.H1)

- **F11** Ab wann gilt eine Aufgabe als „bearbeitet“ und ab wann als „überarbeitet“ (Regeln für die Berechnung ohne KI, E10)?
- **F12** Auswertung jederzeit aktuell statt nur einmal pro Woche?
- **F13** Abgaben müssen für Lehrkraft-Ansicht, Auswertung und Konto serverseitig lesbar sein (das alte Feibeitsblatt
  verschlüsselt Ende-zu-Ende): Wie werden sie stattdessen geschützt, und was sagt der Datenschutzhinweis dazu?
- **F14** Löschfristen für Abgaben, Zwischenstände und Auswertung.
- **F15** Farbe bei genau 2,0 und genau 3,0 („über 3“ grün, „zwischen 2 und 3“ hellgrün, „unter 2“ rot).
- **F16** Hellgrün als Schriftfarbe und Lesbarkeit (WCAG AA, auch im Dunkelmodus).

### Wunsch 13 – KI über OVHcloud (Recherche 0.H4, Bau 5.H1; E11–E18)

- F17 → E16 · F18 → E18 · F19 → E13, E14, E15, E17.

## Vorgemerkt für später

Punkte, an die Claude die Lehrkraft erinnert, sobald der Anlass eintritt – auch außerhalb des Umbaus.

| Nr. | Datum | Vormerkung |
|---|---|---|
| V1 | 11.12.2026 | **Gewerbliches Angebot:** Sobald Unterricks gewerblich angeboten werden soll, erinnert Claude die Lehrkraft zuerst daran, dass der KI-Dienst umgebaut werden muss. Grund: Das Konto beim gewählten KI-Dienst OVHcloud (E12) ist ein Privatkonto – laut OVHcloud nur „für ihren privaten Bedarf“, außerhalb einer beruflichen Tätigkeit. Als Gewerbetreibende:r kann die Lehrkraft dann den IONOS AI Model Hub nutzen, den Wunsch 13 bevorzugt – IONOS bietet ihn nur Gewerbetreibenden an. Dabei auch alles prüfen, was auf dem privaten, unentgeltlichen Angebot beruht: Verträge (OVHcloud-Konto mit Auftragsverarbeitung, Ausweich-KI), Impressum und Datenschutzhinweis. |
| V2 | 12.12.2026 | **Sicherung außerhalb des Servers:** Bevor Schülerkonten eingeschaltet werden oder Unterricks-Feibeitsblatt Abgaben speichert (Klärungsrunden 6.H1 und 7.H1), erinnert Claude die Lehrkraft daran, dass die Sicherung bisher nur auf dem Server liegt und von Hand heruntergeladen wird (E23) – und fragt, ob dann ein Speicherort außerhalb des Servers dazukommen soll. |
