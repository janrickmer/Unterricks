// einheiten.mjs – Dienste, Zeitgeber und Systemdateien des Servers (Paket 1.H6, ZIELBILD 4.1/4.2/11). Reine Funktionen: erzeugen nur Text,
// einrichten.mjs schreibt ihn. Jeder Dienst hat einen eigenen Benutzer ohne Anmeldung, keine neuen Rechte, ein schreibgeschütztes System, einen
// eigenen Wegwerf-Ordner und Grenzen für Speicher und Prozessor. Kein Dienst, der Anfragen aus dem Netz annimmt, läuft mit Systemrechten.
import { join } from "node:path";
import { BENUTZER, DRUCK_PORT, NAMEN, INSTANZEN } from "./pfade.mjs";

const HINWEIS = "# Von server/system/einheiten.mjs erzeugt (Paket 1.H6) – nicht von Hand ändern.\n";

/** Socket einer Instanz (legt systemd an, Paket 1.H6C) */
export const socketPfad = (P, instanz) => join(P.sockets, instanz, instanz + ".sock");
/** Socket-Ordner einer Instanz: gehört root, Gruppe Caddy (nur lesen und durchgehen) – die Instanz selbst hat dort keine Rechte */
export const SOCKET_ORDNER = { eigentuemer: "root", modus: 0o750 };

/** Sandbox für Dienste unter eigenem Benutzer */
const HART = [
  "NoNewPrivileges=yes", "ProtectSystem=strict", "ProtectHome=yes", "PrivateTmp=yes", "PrivateDevices=yes", "ProtectKernelTunables=yes",
  "ProtectKernelModules=yes", "ProtectKernelLogs=yes", "ProtectControlGroups=yes", "ProtectClock=yes", "ProtectHostname=yes", "ProtectProc=invisible",
  "ProcSubset=pid", "RestrictSUIDSGID=yes", "RestrictRealtime=yes", "LockPersonality=yes", "SystemCallArchitectures=native", "CapabilityBoundingSet=",
  "AmbientCapabilities=", "KeyringMode=private", "RemoveIPC=yes", "UMask=0077",
];

const einheit = (beschreibung, unit, service, install = "[Install]\nWantedBy=multi-user.target\n") =>
  HINWEIS + "[Unit]\nDescription=" + beschreibung + "\n" + unit.map((x) => x + "\n").join("") + "\n[Service]\n" + service.map((x) => x + "\n").join("") + (install ? "\n" + install : "");

/** alle Dateien: {pfad relativ zu /etc (oder absolut beim Schreiben ergänzt) → Inhalt}. node: Pfad zum Node der Systemebene */
export function systemDateien({ P, node }) {
  const sys = join(P.system, "aktuell");
  const f = {};
  const leer = (pfade) => "InaccessiblePaths=-" + pfade.join(" -");
  const geheim = [P.etc, P.sicherungen, P.zustand, P.systemDienst, P.oeffner, P.repo, P.caddyDaten];

  for (const i of ["live", "test"]) {
    const andere = i === "live" ? "test" : "live";
    const daten = join(P.daten, i), stand = join(P.srv, i, "aktuell"), start = join(stand, "server", "start.mjs");
    // Socket von systemd (Paket 1.H6C, E31): Ordner und Socket gehören root, nur die Gruppe von Caddy darf ihn öffnen. Die Instanz bekommt ihn als
    // Deskriptor und kann im Ordner nichts anlegen oder ersetzen – Code aus `umbau` (Instanz „test“) leitete Caddy und das Ausrollen sonst mit
    // einem Verweis auf den Socket von „live“ um. Gestartet nur mit Stand (vorher gäbe es nur vergebliche Weckversuche).
    f["systemd/system/unterricks-" + i + ".socket"] = HINWEIS + "[Unit]\nDescription=Unterricks – Instanz " + i + " (Socket)\nConditionPathExists=" + start + "\n\n[Socket]\n" +
      "ListenStream=" + socketPfad(P, i) + "\nSocketUser=root\nSocketGroup=" + BENUTZER.caddy + "\nSocketMode=0660\nDirectoryMode=0750\nRemoveOnStop=yes\n" +
      "Service=unterricks-" + i + ".service\n\n[Install]\nWantedBy=sockets.target\n";
    f["systemd/system/unterricks-" + i + ".service"] = einheit("Unterricks – Instanz " + i, [
      "Requires=unterricks-" + i + ".socket", "After=network-online.target unterricks-" + i + ".socket unterricks-druck-" + i + ".socket",
      "Wants=network-online.target unterricks-druck-" + i + ".socket", "ConditionPathExists=" + start, "StartLimitIntervalSec=0",
    ], [
      "Type=simple", "User=" + BENUTZER[i], "Group=" + BENUTZER[i], "Sockets=unterricks-" + i + ".socket",
      "Environment=UNTERRICKS_SERVERBETRIEB=1 UNTERRICKS_INSTANZ=" + i + " PLAYWRIGHT_BROWSERS_PATH=0",
      "ExecStart=" + node + " " + start + " --serverbetrieb --instanz " + i + " --daten " + daten + " --systemd-socket" +
        " --umgebung " + join(P.etc, i + ".env") + " --oberflaeche " + join(stand, "dist") + " --status " + join(P.status, "status.json"),
      "WorkingDirectory=" + stand, "Restart=always", "RestartSec=3", "TimeoutStopSec=30",
      ...(i === "live" ? ["MemoryHigh=450M", "MemoryMax=500M", "CPUWeight=100", "OOMScoreAdjust=0"] : ["MemoryHigh=300M", "MemoryMax=350M", "CPUWeight=30", "Nice=5", "IOWeight=30", "OOMScoreAdjust=500"]),
      "TasksMax=256", "LimitNOFILE=8192", ...HART, "RestrictNamespaces=yes", "RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6",
      // unter /run/unterricks nichts – auch nicht der eigene Socket-Ordner (den Socket hat sie als Deskriptor)
      "ReadWritePaths=" + daten, leer([join(P.daten, andere), P.sockets, ...geheim.filter((x) => x !== P.etc), join(P.etc, andere + ".env"), join(P.etc, "codes.json"), join(P.etc, "umzug"), P.umzug, join(P.daten, "beiseite")]),
    ]);
    // Drucker: Socket von systemd (am eigenen Rechner), der Dienst selbst ohne jedes Netz – Chromium erst recht
    f["systemd/system/unterricks-druck-" + i + ".socket"] = HINWEIS + "[Unit]\nDescription=Unterricks – Drucker " + i + " (Socket)\n\n[Socket]\nListenStream=127.0.0.1:" + DRUCK_PORT[i] +
      "\nNoDelay=yes\nBacklog=16\n\n[Install]\nWantedBy=sockets.target\n";
    f["systemd/system/unterricks-druck-" + i + ".service"] = einheit("Unterricks – Drucker " + i, ["Requires=unterricks-druck-" + i + ".socket", "After=unterricks-druck-" + i + ".socket", "StartLimitIntervalSec=0"], [
      "Type=simple", "User=" + BENUTZER[i === "live" ? "druckLive" : "druckTest"], "Group=" + BENUTZER[i === "live" ? "druckLive" : "druckTest"],
      "Slice=unterricks-druck.slice", "Environment=PLAYWRIGHT_BROWSERS_PATH=" + P.chromium + " HOME=/tmp",
      "ExecStart=" + node + " " + join(stand, "server", "druck", "dienst.mjs") + " --systemd-socket --ordner /tmp/druck",
      "WorkingDirectory=" + stand, "Restart=always", "RestartSec=3", "PrivateNetwork=yes",
      ...(i === "live" ? ["MemoryMax=600M", "CPUWeight=80"] : ["MemoryMax=450M", "CPUWeight=20", "Nice=10"]),
      "TasksMax=512", ...HART.filter((x) => x !== "ProtectProc=invisible" && x !== "ProcSubset=pid"),
      "RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6 AF_NETLINK",   // Chromium braucht Namensräume für seine Sandbox (AppArmor-Profil „unterricks-chromium“)
      leer([join(P.daten, "live"), join(P.daten, "test"), P.sockets, ...geheim, P.umzug, join(P.daten, "beiseite")]),
    ], "");
  }
  f["systemd/system/unterricks-druck.slice"] = HINWEIS + "[Unit]\nDescription=Unterricks – beide Drucker zusammen\n\n[Slice]\nMemoryMax=800M\n";

  // Systemseiten (uk-system) und Öffner (uk-oeffner): nur Unix-Sockets, kein Netz
  f["systemd/system/unterricks-system.service"] = einheit("Unterricks – Systemseiten (Freigabe, Wiederherstellung)", ["After=unterricks-oeffner.service", "Wants=unterricks-oeffner.service", "StartLimitIntervalSec=0"], [
    "Type=simple", "User=" + BENUTZER.system, "Group=" + BENUTZER.system, "ExecStart=" + node + " " + join(sys, "server", "freigabe", "dienst.mjs"),
    "WorkingDirectory=" + sys, "Restart=always", "RestartSec=3", "PrivateNetwork=yes", "MemoryMax=300M", "CPUWeight=50", "TasksMax=64", ...HART,
    "RestrictNamespaces=yes", "RestrictAddressFamilies=AF_UNIX",
    "ReadWritePaths=" + [P.systemEigen, P.vermerke, join(P.sockets, "system")].join(" "),
    leer([join(P.daten, "live"), join(P.daten, "test"), P.etc, P.sicherungen, P.zustand, P.oeffner, P.repo, P.caddyDaten, P.umzug, join(P.daten, "beiseite")]),
  ]);
  f["systemd/system/unterricks-oeffner.service"] = einheit("Unterricks – Öffner für hochgeladene Sicherungen", ["StartLimitIntervalSec=0"], [
    "Type=simple", "User=" + BENUTZER.oeffner, "Group=" + BENUTZER.oeffner, "ExecStart=" + node + " " + join(sys, "server", "freigabe", "oeffner.mjs"),
    "WorkingDirectory=" + sys, "Restart=always", "RestartSec=3", "PrivateNetwork=yes", "MemoryMax=600M", "CPUWeight=20", "Nice=10", "IOWeight=20", "TasksMax=64", ...HART,
    "RestrictNamespaces=yes", "RestrictAddressFamilies=AF_UNIX",
    "ReadWritePaths=" + [P.oeffner, join(P.sockets, "oeffner")].join(" "),
    leer([join(P.daten, "live"), join(P.daten, "test"), P.etc, P.sicherungen, P.zustand, P.systemDienst, P.repo, P.caddyDaten, P.umzug, join(P.daten, "beiseite")]),
  ]);
  // Caddy
  f["systemd/system/unterricks-caddy.service"] = einheit("Unterricks – Caddy (TLS, Weiterleitung)", ["After=network-online.target", "Wants=network-online.target", "StartLimitIntervalSec=0"], [
    "Type=notify", "User=" + BENUTZER.caddy, "Group=" + BENUTZER.caddy, "Environment=HOME=" + P.caddyDaten + " XDG_DATA_HOME=" + P.caddyDaten + " XDG_CONFIG_HOME=" + P.caddyDaten,
    "ExecStart=" + join(P.caddy, "aktuell", "caddy") + " run --environ=false --config " + P.caddyfile + " --adapter caddyfile",
    "Restart=always", "RestartSec=3", "TimeoutStopSec=10", "LimitNOFILE=65536", "MemoryMax=300M", "TasksMax=512",
    ...HART.filter((x) => !x.startsWith("CapabilityBoundingSet") && !x.startsWith("AmbientCapabilities")),
    "CapabilityBoundingSet=CAP_NET_BIND_SERVICE", "AmbientCapabilities=CAP_NET_BIND_SERVICE", "RestrictNamespaces=yes", "RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6",
    "ReadWritePaths=" + P.caddyDaten, "ReadOnlyPaths=" + P.status,
    leer([join(P.daten, "live"), join(P.daten, "test"), P.sicherungen, P.zustand, P.systemDienst, P.oeffner, P.repo, join(P.etc, "live.env"), join(P.etc, "test.env"), join(P.etc, "codes.json"), join(P.etc, "umzug"), P.umzug, join(P.daten, "beiseite")]),
  ]);

  // Systemebene (root): Ausrollen alle zwei Minuten, Sicherung nachts, Codes auf die Konsole
  const root = (beschreibung, skript, extra = []) => einheit(beschreibung, ["After=network-online.target", "Wants=network-online.target"], [
    "Type=oneshot", "ExecStart=" + node + " " + join(sys, skript), "WorkingDirectory=" + sys, "Nice=10", "IOSchedulingClass=idle", "TimeoutStartSec=3h", "UMask=0022", ...extra,
  ], "");
  f["systemd/system/unterricks-ausrollen.service"] = root("Unterricks – Ausrollen (Stände holen, prüfen, freigegebene übernehmen)", "server/ausrollen/lauf.mjs");
  f["systemd/system/unterricks-ausrollen.timer"] = HINWEIS + "[Unit]\nDescription=Unterricks – Ausrollen alle zwei Minuten\n\n[Timer]\nOnBootSec=1min\nOnUnitInactiveSec=2min\nAccuracySec=15s\n\n[Install]\nWantedBy=timers.target\n";
  f["systemd/system/unterricks-sicherung.service"] = root("Unterricks – nächtliche Sicherung der Instanz live", "server/sicherung/lauf.mjs");
  f["systemd/system/unterricks-sicherung.timer"] = HINWEIS + "[Unit]\nDescription=Unterricks – Sicherung im Nachtfenster\n\n[Timer]\nOnCalendar=*-*-* 01:30:00 Europe/Berlin\nPersistent=false\nAccuracySec=1min\n\n[Install]\nWantedBy=timers.target\n";
  f["systemd/system/unterricks-codes.service"] = HINWEIS + "[Unit]\nDescription=Unterricks – Codes auf den Bildschirm der Konsole\nAfter=getty@tty1.service systemd-user-sessions.service\n\n[Service]\nType=oneshot\n" +
    "ExecStartPre=/bin/sleep 5\nExecStart=" + node + " " + join(sys, "server", "system", "konsole.mjs") + "\nStandardOutput=null\nStandardError=null\nRemainAfterExit=yes\n\n[Install]\nWantedBy=multi-user.target\n";

  // Verzeichnisse unter /run (nach jedem Neustart neu). Instanzen: gehören root – ihre Sockets legt systemd an (1.H6C). Systemseiten und Öffner
  // legen ihren Socket selbst an: setgid, damit er der Gruppe des Lesenden gehört.
  f["tmpfiles.d/unterricks.conf"] = HINWEIS + [
    "d " + P.sockets + " 0755 root root -",
    ...INSTANZEN.map((i) => "d " + join(P.sockets, i) + " " + SOCKET_ORDNER.modus.toString(8).padStart(4, "0") + " " + SOCKET_ORDNER.eigentuemer + " " + BENUTZER.caddy + " -"),
    "d " + join(P.sockets, "system") + " 2750 " + BENUTZER.system + " " + BENUTZER.caddy + " -",
    "d " + join(P.sockets, "oeffner") + " 2750 " + BENUTZER.oeffner + " " + BENUTZER.system + " -",
  ].join("\n") + "\n";
  // Protokolle: 14 Tage
  f["systemd/journald.conf.d/unterricks.conf"] = HINWEIS + "[Journal]\nMaxRetentionSec=14day\nSystemMaxUse=500M\nForwardToConsole=no\nForwardToWall=no\nForwardToSyslog=no\n";
  // Sicherheits-Updates mit Neustart im Nachtfenster (02:00 UTC = 03:00/04:00 Uhr in Berlin)
  f["apt/apt.conf.d/52unterricks-updates"] = HINWEIS.replace("# ", "// ") + "APT::Periodic::Update-Package-Lists \"1\";\nAPT::Periodic::Unattended-Upgrade \"1\";\n" +
    "Unattended-Upgrade::Automatic-Reboot \"true\";\nUnattended-Upgrade::Automatic-Reboot-WithUsers \"true\";\nUnattended-Upgrade::Automatic-Reboot-Time \"02:00\";\n" +
    "Unattended-Upgrade::Remove-Unused-Dependencies \"true\";\n";
  f["systemd/system/apt-daily-upgrade.timer.d/unterricks.conf"] = HINWEIS + "[Timer]\nOnCalendar=\nOnCalendar=*-*-* 01:15:00\nRandomizedDelaySec=30min\n";
  // Chromium darf Namensräume für seine Sandbox anlegen (Ubuntu beschränkt sie sonst über AppArmor)
  f["apparmor.d/unterricks-chromium"] = HINWEIS + "abi <abi/4.0>,\ninclude <tunables/global>\n\nprofile unterricks-chromium " + P.chromium + "/*/chrome-linux*/{chrome,headless_shell,chrome-headless-shell} flags=(unconfined) {\n  userns,\n}\n" +
    "\nprofile unterricks-chromium-shell " + P.chromium + "/*/chrome-headless-shell-linux*/chrome-headless-shell flags=(unconfined) {\n  userns,\n}\n";
  f["nftables.d/unterricks.nft"] = firewall();
  return f;
}

/**
 * Firewall des Servers (nftables): eingehend nur 80 und 443 (und Antworten); je Benutzer: Instanzen erreichen am eigenen Rechner nur den
 * Port ihres Druckers, Drucker gar nichts (sie laufen ohnehin ohne Netz), Systemseiten und Öffner nichts, Caddy nur seine Ziele draußen.
 * Wer nach draußen muss (Instanzen, Bau-Benutzer, Caddy), darf am eigenen Rechner außerdem die Namensauflösung fragen: Ubuntu löst Namen über
 * systemd-resolved auf 127.0.0.53 auf. Ohne diese Ausnahme träfe ihn die Sperre „am eigenen Rechner nichts“ – npm ci fände die Paketquelle
 * nicht mehr (kein Stand ließe sich nach der Ersteinrichtung bauen), Caddy bekäme kein Zertifikat, die Instanzen erreichten keinen KI-Dienst.
 */
export function firewall() {
  const lokal = "fib daddr type local";
  const namen = (protokoll) => "\t\tmeta skuid { \"" + [BENUTZER.live, BENUTZER.test, BENUTZER.bau, BENUTZER.caddy].join("\", \"") + "\" } " + lokal + " " + protokoll + " dport 53 accept\n";
  const nur = (benutzer, port) => "\t\tmeta skuid \"" + benutzer + "\" " + lokal + " tcp dport " + port + " accept\n\t\tmeta skuid \"" + benutzer + "\" " + lokal + " counter reject\n";
  return "#!/usr/sbin/nft -f\n" + HINWEIS + "table inet unterricks\ndelete table inet unterricks\ntable inet unterricks {\n" +
    "\tchain eingang {\n\t\ttype filter hook input priority filter; policy drop;\n\t\tct state established,related accept\n\t\tct state invalid drop\n\t\tiif \"lo\" accept\n" +
    "\t\tip protocol icmp icmp type { echo-request, destination-unreachable, time-exceeded } limit rate 10/second accept\n" +
    "\t\tip6 nexthdr icmpv6 icmpv6 type { echo-request, destination-unreachable, packet-too-big, time-exceeded, nd-neighbor-solicit, nd-neighbor-advert, nd-router-advert } accept\n" +
    "\t\ttcp dport { 80, 443 } accept\n\t\tudp dport 443 accept\n\t}\n" +
    "\tchain ausgang {\n\t\ttype filter hook output priority filter; policy accept;\n\t\tct state established,related accept\n" +
    namen("udp") + namen("tcp") +   // vor allen Sperren
    nur(BENUTZER.live, DRUCK_PORT.live) + nur(BENUTZER.test, DRUCK_PORT.test) +
    "\t\tmeta skuid { \"" + [BENUTZER.druckLive, BENUTZER.druckTest, BENUTZER.system, BENUTZER.oeffner, BENUTZER.bau].join("\", \"") + "\" } " + lokal + " counter reject\n" +
    "\t\tmeta skuid { \"" + [BENUTZER.druckLive, BENUTZER.druckTest, BENUTZER.system, BENUTZER.oeffner].join("\", \"") + "\" } counter reject\n" +
    "\t\tmeta skuid \"" + BENUTZER.caddy + "\" " + lokal + " counter reject\n\t}\n}\n";
}

export { NAMEN };
