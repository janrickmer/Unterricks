// Einrichtung (Paket 1.H6): Benutzerdaten nennen einen Vorfahren mit einrichten.sh und enthalten kein Geheimnis; versionen.json legt Node und
// Caddy mit Prüfsumme fest; Dienste ohne Systemrechte mit Sandbox; Drucker ohne Netz; Firewall nur 80/443 und je Benutzer; Geheimnisse
// entstehen einmal, werden nie überschrieben und liegen nur für root und ihren Dienst lesbar; die Testinstanz kennt nur ihren Code.
// (Der Lauf in Ubuntu 26.04 selbst: test/system/einrichten-container.sh, Job „einrichtung“ der CI.)
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, mkdirSync, readFileSync, statSync, writeFileSync, symlinkSync, chmodSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { createServer } from "node:net";
import { systemDateien, firewall, socketPfad } from "../../server/system/einheiten.mjs";
import { geheimnisse, neueKennung, verzeichnisse, umgebungAngleichen, pruefeFirewall, FIREWALL_DATEI, instanzSockets } from "../../server/system/einrichten.mjs";
import { Schritt, kenntSystemdSocket } from "../../server/ausrollen/ausrollen.mjs";
import { readdirSync } from "node:fs";
import { printerUrlOk } from "../../worker/render.js";
import { druckerAdresse, DRUCK_PORT } from "../../server/system/pfade.mjs";
import { konsolenText } from "../../server/system/konsole.mjs";
import { pfade, BENUTZER } from "../../server/system/pfade.mjs";
import { pruefe, normalisiereCode } from "../../server/freigabe/geheim.mjs";

const REPO = new URL("../..", import.meta.url).pathname;
const lies = (p) => readFileSync(join(REPO, p), "utf8");

test("Benutzerdaten: Cloud Config, genau ein voller Hash, Vorfahr dieses Stands und mit einrichten.sh; Rückfall-Zeile mit demselben Hash; kein Geheimnis", () => {
  const t = lies("server/benutzerdaten.yaml");
  assert.match(t, /^#cloud-config\n/);
  const hashes = [...new Set(t.match(/\b[0-9a-f]{40}\b/g))];
  assert.equal(hashes.length, 1, "genau ein Stand");
  const s = hashes[0];
  assert.match(t, new RegExp("^# Rückfall", "m"));
  assert.match(t, new RegExp("^# S=" + s + "; .*einrichten\\.sh --stand \\$S$", "m"));
  assert.match(t, /test "\$\(git -C "\$D" rev-parse HEAD\)" = "\$S"/, "Hash nach dem Holen geprüft");
  assert.ok(!/SECRET|PASSWOR|TOKEN|ssh_authorized_keys|password:/i.test(t), "kein Geheimnis");
  const a = spawnSync("git", ["-C", REPO, "merge-base", "--is-ancestor", s, "HEAD"]);
  assert.equal(a.status, 0, "der genannte Stand ist ein Vorfahr (CI: fetch-depth 0)");
  const datei = spawnSync("git", ["-C", REPO, "cat-file", "-e", s + ":server/einrichten.sh"]);
  assert.equal(datei.status, 0, "der Stand enthält einrichten.sh");
});

test("versionen.json: Node und Caddy genau festgelegt, https, sha256", () => {
  const v = JSON.parse(lies("server/versionen.json"));
  for (const k of ["node", "caddy"]) {
    assert.match(v[k].version, /^\d+\.\d+\.\d+$/);
    assert.match(v[k].url, /^https:\/\//); assert.ok(v[k].url.includes(v[k].version));
    assert.match(v[k].sha256, /^[0-9a-f]{64}$/);
  }
  assert.equal(v.node.version.split(".")[0], "22");
  const pkg = JSON.parse(lies("package.json"));
  assert.equal(v.chromium.version, pkg.dependencies["playwright-core"], "Chromium aus derselben Version von playwright-core");
});

test("einrichten.sh: nummerierte Schritte, bricht bei Fehlern ab, gibt keine Geheimnisse aus", () => {
  const t = lies("server/einrichten.sh");
  assert.match(t, /^set -Eeuo pipefail$/m);
  for (const n of [10, 20, 30, 40, 50, 60, 70, 80, 100]) assert.match(t, new RegExp("^schritt " + n + " ", "m"));
  assert.match(t, /sha256sum --check/);
  assert.ok(!/echo[^\n]*(SECRET|SETUP_CODE|codes\.json|\.env)/.test(t), "keine Ausgabe von Geheimnissen");
  assert.ok(!/\/etc\/issue/.test(t));
});

test("Dienste: keiner, der Anfragen annimmt, als root; Sandbox; Drucker und Systemseiten ohne Netz; test sieht live nicht", () => {
  const P = pfade();
  const f = systemDateien({ P, node: "/opt/unterricks/node/22.24.0/bin/node" });
  const netz = ["live", "test", "druck-live", "druck-test", "system", "oeffner", "caddy"].map((n) => f["systemd/system/unterricks-" + n + ".service"]);
  for (const e of netz) {
    assert.match(e, /^User=uk-[a-z-]+$/m); assert.ok(!/^User=root/m.test(e));
    for (const z of ["NoNewPrivileges=yes", "ProtectSystem=strict", "PrivateTmp=yes", "ProtectHome=yes"]) assert.ok(e.includes("\n" + z + "\n"), z);
    assert.match(e, /^MemoryMax=\d+M$/m);
  }
  for (const n of ["druck-live", "druck-test", "system", "oeffner"]) assert.match(f["systemd/system/unterricks-" + n + ".service"], /^PrivateNetwork=yes$/m, n);
  assert.match(f["systemd/system/unterricks-druck-live.service"], /--systemd-socket/);
  assert.match(f["systemd/system/unterricks-druck-live.socket"], /^ListenStream=127\.0\.0\.1:8801$/m);
  const test_ = f["systemd/system/unterricks-test.service"];
  const sperre = test_.split("\n").find((z) => z.startsWith("InaccessiblePaths="));
  for (const p of ["/var/lib/unterricks/live", "/run/unterricks", "/etc/unterricks/live.env", "/etc/unterricks/codes.json", "/var/backups/unterricks", "/var/lib/unterricks/system", "/var/lib/unterricks/oeffner"]) assert.ok(sperre.includes("-" + p), p);
  // Umzug (1.H7): Spiegel und beiseite gelegter Stand von test für keinen Dienst außer dem Ausrollen
  for (const n of ["live", "test", "druck-live", "druck-test", "system", "oeffner", "caddy"]) {
    const z = f["systemd/system/unterricks-" + n + ".service"].split("\n").find((x) => x.startsWith("InaccessiblePaths=")).slice(18).split(" ");
    for (const p of ["-/var/lib/unterricks/umzug", "-/var/lib/unterricks/beiseite"]) assert.ok(z.includes(p), n + ": " + p);
  }
  assert.match(test_, /^ReadWritePaths=\/var\/lib\/unterricks\/test$/m, "unter /run/unterricks nichts (1.H6C)");
  assert.match(f["systemd/system/unterricks-caddy.service"], /^AmbientCapabilities=CAP_NET_BIND_SERVICE$/m);
  assert.match(f["systemd/system/unterricks-sicherung.timer"], /^OnCalendar=\*-\*-\* 01:30:00 Europe\/Berlin$/m);
  assert.match(f["systemd/system/unterricks-ausrollen.timer"], /^OnUnitInactiveSec=2min$/m);
  assert.match(f["systemd/system/unterricks-codes.service"], /^StandardOutput=null$/m, "Codes nicht ins Journal");
  assert.match(f["tmpfiles.d/unterricks.conf"], /^d \/run\/unterricks\/live 0750 root uk-caddy -$/m);
  assert.match(f["systemd/journald.conf.d/unterricks.conf"], /MaxRetentionSec=14day/);
  assert.match(f["apparmor.d/unterricks-chromium"], /userns,/);
});

// Paket 1.H6C (E31), Kriterien 1–3: Den Socket einer Instanz legt systemd an – Ordner und Socket gehören root, nur die Gruppe von Caddy darf ihn
// öffnen; die Instanz bekommt ihn als Deskriptor und erreicht /run/unterricks gar nicht (kein Verweis auf den Socket von „live“ möglich).
test("Sockets der Instanzen: Socket-Einheiten von systemd, Dienste hängen daran, Ordner gehören root (1.H6C)", () => {
  const P = pfade();
  const f = systemDateien({ P, node: "/opt/unterricks/node/22.24.0/bin/node" });
  for (const i of ["live", "test"]) {
    const sock = f["systemd/system/unterricks-" + i + ".socket"], dienst = f["systemd/system/unterricks-" + i + ".service"];
    assert.ok(sock, i + ": Socket-Einheit");
    assert.equal(socketPfad(P, i), "/run/unterricks/" + i + "/" + i + ".sock");
    for (const z of ["ListenStream=/run/unterricks/" + i + "/" + i + ".sock", "SocketUser=root", "SocketGroup=uk-caddy", "SocketMode=0660",
      "ConditionPathExists=/srv/unterricks/" + i + "/aktuell/server/start.mjs", "Service=unterricks-" + i + ".service", "WantedBy=sockets.target"]) {
      assert.ok(sock.split("\n").includes(z), i + ": " + z);
    }
    assert.ok(!/^Accept=yes$/m.test(sock), "ein Dienst für alle Verbindungen");
    for (const z of ["Sockets=unterricks-" + i + ".socket", "Requires=unterricks-" + i + ".socket"]) assert.ok(dienst.split("\n").includes(z), i + ": " + z);
    assert.match(dienst, new RegExp("^After=.*\\bunterricks-" + i + "\\.socket\\b", "m"));
    const start = dienst.split("\n").find((z) => z.startsWith("ExecStart="));
    assert.match(start, / --systemd-socket( |$)/); assert.ok(!/ --socket\b/.test(start), i + ": kein eigener Socket-Pfad mehr");
    const schreibbar = dienst.split("\n").filter((z) => z.startsWith("ReadWritePaths="));
    assert.deepEqual(schreibbar, ["ReadWritePaths=/var/lib/unterricks/" + i], i + ": nur das Datenverzeichnis schreibbar");
    const sperre = dienst.split("\n").find((z) => z.startsWith("InaccessiblePaths="));
    assert.ok(sperre.split(" ").map((x) => x.replace(/^InaccessiblePaths=/, "")).includes("-/run/unterricks"), i + ": /run/unterricks unzugänglich");
    for (const z of ["NoNewPrivileges=yes", "ProtectSystem=strict", "RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6", "User=uk-" + i]) assert.ok(dienst.split("\n").includes(z), i + ": " + z);
  }
  const tmp = f["tmpfiles.d/unterricks.conf"].split("\n");
  for (const i of ["live", "test"]) assert.ok(tmp.includes("d /run/unterricks/" + i + " 0750 root uk-caddy -"), i + ": Ordner gehört root");
  assert.ok(tmp.includes("d /run/unterricks/system 2750 uk-system uk-caddy -"), "Systemseiten unverändert");
  assert.ok(tmp.includes("d /run/unterricks/oeffner 2750 uk-oeffner uk-system -"), "Öffner unverändert");
  assert.ok(!tmp.some((z) => /^d \/run\/unterricks\/(live|test) .* uk-(live|test) /.test(z)), "kein Instanz-Benutzer als Eigentümer");
});

// Kriterium 6: Übergang vom Stand vor 1.H6C – Ordner gehörte der Instanz, sie legte den Socket selbst an (vielleicht als Verweis auf live.sock)
const KENNT = 'if (a === "--systemd-socket") { out.systemdSocket = true; continue; }\n';
const legeStand = (P, i, { kennt = true } = {}) => {
  mkdirSync(join(P.srv, i, "aktuell", "server", "laufzeit"), { recursive: true });
  writeFileSync(join(P.srv, i, "aktuell", "server", "start.mjs"), "");
  writeFileSync(join(P.srv, i, "aktuell", "server", "laufzeit", "einstellungen.mjs"), kennt ? KENNT : 'if (a === "--socket") {}\n');
};
const sockSys = (aktiv, aufrufe, eigentum) => ({
  systemctl: (...a) => {
    aufrufe.push(a.join(" "));
    if (a[0] === "is-active") return aktiv.has(a[2]) ? 0 : 3;
    if (a[0] === "start") aktiv.add(a[1]);
    if (a[0] === "stop") a.slice(1).forEach((e) => aktiv.delete(e));
    return 0;
  },
  chown: (p, b, g, r) => { eigentum[p] = b + ":" + g + (r === false ? "" : " -R"); return 0; },
  befehl: (c, a) => { aufrufe.push([c, ...a].join(" ")); return { code: spawnSync(c, a).status }; },   // echtes rm aus coreutils
});

// echter Unix-Socket (wie von systemd: Eigentümer und Gruppe des Ordners); liegt, solange der Server lauscht
const lausche = (pfad) => new Promise((ok) => { const srv = createServer(); srv.listen(pfad, () => ok(srv)); });

test("Sockets der Instanzen: Übergang in Schritt 170 – Socket und Dienst angehalten, Ordner ohne Verweisen zu folgen entfernt und neu angelegt (root), Socket und Dienst starten", async () => {
  const w = mkdtempSync(join(tmpdir(), "uk-sock-"));
  let srv = null;
  try {
    const P = pfade(w);
    for (const i of ["live", "test"]) { legeStand(P, i); mkdirSync(join(P.sockets, i), { recursive: true }); chmodSync(join(P.sockets, i), 0o2750); }
    writeFileSync(join(P.sockets, "live", "live.sock"), "");
    const ziel = join(w, "ziel"); mkdirSync(ziel); writeFileSync(join(ziel, "bleibt"), "x");
    symlinkSync(join(P.sockets, "live", "live.sock"), join(P.sockets, "test", "test.sock"));   // Verweis auf den Socket von live
    symlinkSync(ziel, join(P.sockets, "test", "ordnerverweis"));
    mkdirSync(join(P.sockets, "test", "unterordner")); symlinkSync(ziel, join(P.sockets, "test", "unterordner", "tiefer"));
    const aktiv = new Set(), aufrufe = [], eigentum = {};
    const sys = sockSys(aktiv, aufrufe, eigentum);
    instanzSockets({ sys, P });
    for (const i of ["live", "test"]) {
      const o = join(P.sockets, i);
      assert.equal(eigentum[o], "root:uk-caddy", i + ": Eigentümer (nicht rekursiv)");
      assert.equal(statSync(o).mode & 0o7777, 0o750, i + ": 0750, ohne setgid");
      assert.deepEqual(readdirSync(o), [], i + ": alte Einträge entfernt");
    }
    assert.deepEqual(readdirSync(ziel), ["bleibt"], "einem Verweis wird nicht gefolgt");
    // der Ordner selbst wird entfernt und neu angelegt – ohne ACLs aus der Zeit, als er der Instanz gehörte
    const ablauf = (i) => ["stop unterricks-" + i + ".socket unterricks-" + i + ".service", "rm -rf --one-file-system -- " + join(P.sockets, i), "start unterricks-" + i + ".socket", "restart unterricks-" + i + ".service"];
    const ohneFrage = () => aufrufe.filter((a) => !a.startsWith("is-active"));
    assert.deepEqual(ohneFrage(), [...ablauf("live"), ...ablauf("test")], "erst anhalten und leeren, dann Socket, dann Dienst");
    // zweiter Lauf, Socket-Einheiten laufen: live (im Ordner nur ihr Socket von systemd) bleibt, wie sie ist – kein Anhalten, nichts gelöscht;
    // test (Code aus umbau) wird immer neu angelegt, auch bei laufender Socket-Einheit (Wettlauf nach dem daemon-reload, Revert und erneute Anwendung)
    srv = await lausche(join(P.sockets, "live", "live.sock"));
    mkdirSync(join(P.sockets, "test", "rest"));
    aufrufe.length = 0;
    instanzSockets({ sys, P });
    assert.deepEqual(readdirSync(join(P.sockets, "live")), ["live.sock"], "der Socket von live bleibt");
    assert.ok(!aufrufe.some((a) => /^(stop|rm).*live/.test(a)), "live nicht angehalten: " + aufrufe.join(" | "));
    assert.deepEqual(readdirSync(join(P.sockets, "test")), [], "Reste im Ordner von test trotz laufender Socket-Einheit entfernt");
    assert.deepEqual(ohneFrage().filter((a) => a.includes("test")), ablauf("test"));
    // liegt bei live mehr im Ordner als ihr Socket (oder statt ihm etwas anderes), wird auch er neu angelegt
    writeFileSync(join(P.sockets, "live", "fremd"), ""); aufrufe.length = 0;
    instanzSockets({ sys, P });
    assert.deepEqual(readdirSync(join(P.sockets, "live")), [], "Ordner von live neu angelegt"); assert.ok(aufrufe.includes("stop unterricks-live.socket unterricks-live.service"));
    srv.close(); srv = null;
    writeFileSync(join(P.sockets, "live", "live.sock"), ""); aufrufe.length = 0;   // eine Datei statt eines Sockets
    instanzSockets({ sys, P });
    assert.deepEqual(readdirSync(join(P.sockets, "live")), [], "keine Datei statt des Sockets");
    // ohne Stand: weder Socket noch Dienst starten
    rmSync(join(P.srv, "live", "aktuell"), { recursive: true }); aktiv.clear(); aufrufe.length = 0;
    instanzSockets({ sys, P });
    assert.ok(!aufrufe.some((a) => /(start|restart) unterricks-live/.test(a)), "ohne Stand nichts starten");
    // der Socket-Ordner selbst als Verweis → Fehlschritt, nichts gelöscht
    rmSync(join(P.sockets, "test"), { recursive: true }); symlinkSync(ziel, join(P.sockets, "test"));
    assert.throws(() => instanzSockets({ sys, P }), (e) => e instanceof Schritt && e.nummer === 170 && e.klasse === "sockets");
    assert.deepEqual(readdirSync(ziel), ["bleibt"]);
    // scheitert der Start der Socket-Einheit → Fehlschritt
    rmSync(join(P.sockets, "test")); mkdirSync(join(P.sockets, "test"));
    legeStand(P, "live");
    const kaputt = { ...sys, systemctl: (...a) => (a[0] === "start" ? 1 : sys.systemctl(...a)) };
    assert.throws(() => instanzSockets({ sys: kaputt, P }), (e) => e instanceof Schritt && e.nummer === 170 && e.klasse === "socket_live");
  } finally { if (srv) srv.close(); rmSync(w, { recursive: true, force: true }); }
});

test("Sockets der Instanzen: Anhalten oder Löschen scheitert → Fehlschritt, nichts gelöscht; „live“ mit einem Stand vor 1.H6C läuft weiter, „test“ wird immer umgestellt", () => {
  const w = mkdtempSync(join(tmpdir(), "uk-sock-"));
  try {
    const P = pfade(w);
    for (const i of ["live", "test"]) { mkdirSync(join(P.sockets, i), { recursive: true }); writeFileSync(join(P.sockets, i, i + ".sock"), ""); }
    legeStand(P, "live", { kennt: false }); legeStand(P, "test", { kennt: false });
    const aktiv = new Set(), aufrufe = [], eigentum = {};
    const sys = sockSys(aktiv, aufrufe, eigentum);
    // „live“ mit altem Stand: kein Anhalten, nichts gelöscht, Socket-Einheit und Dienst nicht angefasst – nur der Ordner gehört jetzt root
    instanzSockets({ sys, P });
    assert.deepEqual(readdirSync(join(P.sockets, "live")), ["live.sock"], "der alte Socket von live bleibt, bis das Ausrollen umstellt");
    assert.ok(!aufrufe.some((a) => / unterricks-live\.(service|socket)$/.test(a) && !a.startsWith("is-active")), "live nicht angefasst: " + aufrufe.join(" | "));
    assert.equal(eigentum[join(P.sockets, "live")], "root:uk-caddy"); assert.equal(statSync(join(P.sockets, "live")).mode & 0o7777, 0o750);
    // „test“ (Code aus umbau) wird auch mit altem Stand umgestellt: ein Verweis darf dort nicht liegen bleiben
    assert.deepEqual(readdirSync(join(P.sockets, "test")), []);
    assert.ok(aufrufe.includes("start unterricks-test.socket") && aufrufe.includes("restart unterricks-test.service"));
    // mit neuem Stand wird auch live umgestellt
    legeStand(P, "live"); aufrufe.length = 0;
    instanzSockets({ sys, P });
    assert.deepEqual(readdirSync(join(P.sockets, "live")), []); assert.ok(aufrufe.includes("start unterricks-live.socket"));
    // scheitert das Anhalten, wird nichts gelöscht
    aktiv.clear(); writeFileSync(join(P.sockets, "live", "live.sock"), "");
    const zaeh = { ...sys, systemctl: (...a) => (a[0] === "stop" ? 1 : sys.systemctl(...a)) };
    assert.throws(() => instanzSockets({ sys: zaeh, P }), (e) => e instanceof Schritt && e.nummer === 170 && e.klasse === "anhalten");
    assert.deepEqual(readdirSync(join(P.sockets, "live")), ["live.sock"], "nichts gelöscht");
    // scheitert das Löschen → Fehlschritt, Socket und Dienst nicht gestartet
    aufrufe.length = 0;
    const kaputtRm = { ...sys, befehl: (c, a) => (c === "rm" ? { code: 1 } : sys.befehl(c, a)) };
    assert.throws(() => instanzSockets({ sys: kaputtRm, P }), (e) => e instanceof Schritt && e.nummer === 170 && e.klasse === "sockets");
    assert.ok(!aufrufe.some((a) => a.startsWith("start")), "nichts gestartet");
  } finally { rmSync(w, { recursive: true, force: true }); }
});

test("kenntSystemdSocket: dieser Stand kennt den Schalter; ein Stand ohne ihn, ein Verweis oder eine fehlende Datei nicht", () => {
  assert.equal(kenntSystemdSocket(REPO), true, "der Stand dieses Repositorys");
  const w = mkdtempSync(join(tmpdir(), "uk-kennt-"));
  try {
    const P = pfade(w);
    legeStand(P, "live", { kennt: false });
    assert.equal(kenntSystemdSocket(join(P.srv, "live", "aktuell")), false);
    const echt = join(w, "echt.mjs"); writeFileSync(echt, KENNT);
    const datei = join(P.srv, "live", "aktuell", "server", "laufzeit", "einstellungen.mjs");
    rmSync(datei); symlinkSync(echt, datei);
    assert.equal(kenntSystemdSocket(join(P.srv, "live", "aktuell")), false, "einem Verweis wird nicht gefolgt");
    assert.equal(kenntSystemdSocket(join(w, "fehlt")), false);
  } finally { rmSync(w, { recursive: true, force: true }); }
});

test("Firewall: eingehend nur 80/443; jede Instanz am eigenen Rechner nur der eigene Drucker und die Namensauflösung; Drucker, Systemseiten, Öffner gar nicht", () => {
  const t = firewall();
  assert.match(t, /policy drop;/); assert.match(t, /tcp dport \{ 80, 443 \} accept/);
  assert.ok(!/dport 22\b/.test(t));
  assert.match(t, /meta skuid "uk-test" fib daddr type local tcp dport 8802 accept\n\t\tmeta skuid "uk-test" fib daddr type local counter reject/);
  assert.match(t, /meta skuid "uk-live" fib daddr type local tcp dport 8801 accept/);
  assert.ok(!/skuid "uk-test"[^\n]*8801/.test(t), "test nie zum Drucker von live");
  assert.match(t, /meta skuid \{ "uk-druck-live", "uk-druck-test", "uk-system", "uk-oeffner" \} counter reject/);
  // Namensauflösung: Ubuntu fragt systemd-resolved am eigenen Rechner (127.0.0.53). Wer nach draußen muss – Instanzen (KI-Dienst), Bau-Benutzer
  // (npm ci), Caddy (Zertifikate) –, darf dorthin; die Ausnahme steht vor jeder Sperre. Drucker, Systemseiten und Öffner brauchen keine Namen.
  for (const protokoll of ["udp", "tcp"]) {
    assert.ok(t.includes("meta skuid { \"uk-live\", \"uk-test\", \"uk-bau\", \"uk-caddy\" } fib daddr type local " + protokoll + " dport 53 accept\n"), protokoll);
  }
  assert.ok(t.lastIndexOf("dport 53 accept") < t.indexOf("reject"), "Namensauflösung vor allen Sperren");
  assert.ok(!t.split("\n").some((z) => z.includes("dport 53") && /uk-(druck-live|druck-test|system|oeffner)/.test(z)), "nur für die, die nach draußen müssen");
});

test("Geheimnisse: drei verschiedene Codes, test kennt nur den eigenen, nichts wird überschrieben, Rechte nur für root und Dienst", async () => {
  const w = mkdtempSync(join(tmpdir(), "uk-geh-"));
  try {
    const P = pfade(w);
    for (const [p] of verzeichnisse(P)) mkdirSync(p, { recursive: true });
    const eigentum = {};
    const sys = { chown: (p, b, g) => { eigentum[p] = b + ":" + g; return 0; } };
    await geheimnisse({ P, sys });
    const codes = JSON.parse(readFileSync(join(P.etc, "codes.json"), "utf8"));
    assert.equal(new Set(Object.values(codes)).size, 3);
    for (const c of Object.values(codes)) assert.ok(c.replace(/-/g, "").length >= 20);
    const te = readFileSync(join(P.etc, "test.env"), "utf8"), le = readFileSync(join(P.etc, "live.env"), "utf8");
    assert.match(te, new RegExp("^SETUP_CODE=" + codes.test + "$", "m"));
    assert.ok(!te.includes(codes.live) && !te.includes(codes.system) && !le.includes(codes.system));
    assert.notEqual(/SETTINGS_SECRET=(.*)/.exec(te)[1], /SETTINGS_SECRET=(.*)/.exec(le)[1]);
    assert.ok(/SETTINGS_SECRET=(.*)/.exec(le)[1].length >= 40);
    const modus = (p) => statSync(p).mode & 0o777;
    assert.equal(modus(join(P.etc, "codes.json")), 0o600); assert.equal(eigentum[join(P.etc, "codes.json")], "root:root");
    assert.equal(modus(join(P.etc, "test.env")), 0o640); assert.equal(eigentum[join(P.etc, "test.env")], "root:" + BENUTZER.test);
    assert.equal(modus(join(P.etc, "umzug", "signatur.pem")), 0o600);
    const sc = JSON.parse(readFileSync(join(P.systemDienst, "systemcode.json"), "utf8"));
    assert.ok(!JSON.stringify(sc).includes(normalisiereCode(codes.system)));
    assert.equal(await pruefe(normalisiereCode(codes.system), sc), true);
    assert.equal(eigentum[join(P.systemDienst, "systemcode.json")], "root:" + BENUTZER.system);
    const umzug = JSON.parse(readFileSync(join(P.zustand, "umzug.json"), "utf8"));
    assert.deepEqual(umzug.schluessel.map((x) => x.zweck), ["signatur", "verschluesselung"]);
    // zweiter Lauf: nichts ändert sich
    const vorher = ["codes.json", "live.env", "test.env", "umzug/signatur.pem", "umzug/verschluesselung.pem"].map((f) => readFileSync(join(P.etc, f), "utf8"));
    await geheimnisse({ P, sys });
    assert.deepEqual(["codes.json", "live.env", "test.env", "umzug/signatur.pem", "umzug/verschluesselung.pem"].map((f) => readFileSync(join(P.etc, f), "utf8")), vorher);
    // Drucker-Adresse: genau die, die die Laufzeit annimmt – je Instanz der eigene Drucker
    for (const [i, t] of [["live", le], ["test", te]]) {
      const url = /^RENDER_MOCK_URL=(.*)$/m.exec(t)[1];
      assert.equal(url, druckerAdresse(i)); assert.ok(printerUrlOk(url), "die Laufzeit nimmt " + url + " an");
      assert.equal(new URL(url).port, String(DRUCK_PORT[i]));
    }
    // eine Umgebungsdatei mit der alten Adresse (ohne Pfad, so bis 1.H6 Teil B): nur diese Zeile wird angeglichen, Geheimnisse bleiben, Rechte bleiben
    const alt = le.replace(/^RENDER_MOCK_URL=.*$/m, "RENDER_MOCK_URL=http://127.0.0.1:8801");
    assert.ok(!printerUrlOk("http://127.0.0.1:8801"), "die alte Adresse nahm die Laufzeit nicht an");
    writeFileSync(join(P.etc, "live.env"), alt, { mode: 0o640 });
    delete eigentum[join(P.etc, "live.env")];
    await geheimnisse({ P, sys });
    const neu = readFileSync(join(P.etc, "live.env"), "utf8");
    assert.equal(neu, le, "nur die Drucker-Zeile geändert");
    assert.equal(modus(join(P.etc, "live.env")), 0o640); assert.equal(eigentum[join(P.etc, "live.env")], "root:" + BENUTZER.live);
    // eine Umgebungsdatei, die kein normales File ist, wird nicht angefasst
    rmSync(join(P.etc, "test.env")); symlinkSync(join(P.etc, "live.env"), join(P.etc, "test.env"));
    await assert.rejects(geheimnisse({ P, sys }), (e) => e.klasse === "umgebung");
    assert.equal(readFileSync(join(P.etc, "live.env"), "utf8"), le);
    // eine unlesbare Datei der Codes wird nicht ersetzt
    writeFileSync(join(P.etc, "codes.json"), "kaputt");
    await assert.rejects(geheimnisse({ P, sys }), (e) => e.klasse === "codes_unlesbar");
  } finally { rmSync(w, { recursive: true, force: true }); }
});

test("Umgebungsdatei angleichen: nur die Drucker-Zeile, jede andere Zeile Byte für Byte; ohne Änderung null", () => {
  const soll = "RENDER_MOCK_URL=" + druckerAdresse("test");
  const t = "# Kopf\nSETTINGS_SECRET=geheim-erfunden\nSETUP_CODE=AAAA-BBBB\nPUBLIC_URL=https://test.unterricks.de\nRENDER_MOCK_URL=http://127.0.0.1:8802\n";
  assert.equal(umgebungAngleichen(t, "test"), t.replace("RENDER_MOCK_URL=http://127.0.0.1:8802", soll));
  assert.equal(umgebungAngleichen(t.replace("http://127.0.0.1:8802", druckerAdresse("test")), "test"), null);
  // fehlt die Zeile: vor dem abschließenden Zeilenumbruch ergänzt; doppelte Zeilen: nur eine bleibt
  assert.equal(umgebungAngleichen("A=1\n", "test"), "A=1\n" + soll + "\n");
  assert.equal(umgebungAngleichen("A=1", "test"), "A=1\n" + soll + "\n");
  assert.equal(umgebungAngleichen("RENDER_MOCK_URL=x\nB=2\nRENDER_MOCK_URL=y\n", "test"), soll + "\nB=2\n");
  // der Drucker von live steht nie in der Datei von test
  assert.ok(!umgebungAngleichen(t, "test").includes(":" + DRUCK_PORT.live));
});

// Soll aus der Sicherheitsprüfung von #24: die Regeldatei kam an ihren Ort, bevor sie geprüft war – eine ungültige ließe nftables beim nächsten
// Neustart ohne jede Regel starten. Jetzt: erst „nft -c“ auf eine Prüfdatei (nur root), dann ablegen.
test("Firewall: geprüft mit nft -c vor dem Ablegen; ungültig → Schritt 130, Prüfdatei weg", () => {
  const w = mkdtempSync(join(tmpdir(), "uk-nft-"));
  try {
    const P = pfade(w), aufrufe = [];
    const sys = (code) => ({ befehl: (cmd, args) => { aufrufe.push([cmd, ...args]); assert.equal(readFileSync(args[2], "utf8"), firewall()); assert.equal(statSync(args[2]).mode & 0o777, 0o600); return { code }; } });
    pruefeFirewall({ sys: sys(0), P, inhalt: firewall() });
    assert.deepEqual(aufrufe.map((a) => a.slice(0, 3)), [["nft", "-c", "-f"]]);
    assert.throws(() => pruefeFirewall({ sys: sys(1), P, inhalt: firewall() }), (e) => e.nummer === 130 && e.klasse === "firewall_ungueltig");
    assert.deepEqual(readdirSync(P.zustand), [], "keine Prüfdatei bleibt liegen");
    // in Schritt 130 steht die Prüfung vor dem Ablegen, nur für die Regeldatei
    const quelle = readFileSync(new URL("../../server/system/einrichten.mjs", import.meta.url), "utf8");
    const schritt = quelle.slice(quelle.indexOf('await s(130, "systemdateien"'), quelle.indexOf('await s(140, "caddy"'));
    assert.ok(schritt.indexOf("pruefeFirewall(") > 0 && schritt.indexOf("pruefeFirewall(") < schritt.indexOf("schreibeAtomar("));
    assert.ok(Object.hasOwn(systemDateien({ P, node: "/usr/bin/node" }), FIREWALL_DATEI));
  } finally { rmSync(w, { recursive: true, force: true }); }
});

// Übersprungen, wenn nft fehlt, nicht prüfen darf oder ein Benutzer aus den Regeln (meta skuid "uk-…") hier nicht existiert – dann scheiterte
// „nft -c“ am Rechner, nicht an den Regeln (Gegenlesen von #26)
const nftGrund = () => {
  if (spawnSync("nft", ["-c", "-f", "/dev/null"]).status !== 0) return "nft fehlt hier oder darf nicht prüfen";
  const fehlt = [...new Set([...firewall().matchAll(/skuid "([a-z0-9-]+)"/g)].map((m) => m[1]))].filter((b) => spawnSync("getent", ["passwd", b]).status !== 0);
  return fehlt.length ? "Benutzer fehlen hier: " + fehlt.join(", ") : false;
};
test("nft -c an den erzeugten Regeln (wenn nft, Rechte und die Benutzer da sind; in der CI im Container-Lauf)", { skip: nftGrund() }, () => {
  const w = mkdtempSync(join(tmpdir(), "uk-nft-"));
  try {
    pruefeFirewall({ sys: { befehl: (cmd, args) => ({ code: spawnSync(cmd, args).status }) }, P: pfade(w), inhalt: firewall() });
    assert.throws(() => pruefeFirewall({ sys: { befehl: (cmd, args) => ({ code: spawnSync(cmd, args).status }) }, P: pfade(w), inhalt: firewall().replace("policy drop;", "policy kaputt;") }), (e) => e.klasse === "firewall_ungueltig");
  } finally { rmSync(w, { recursive: true, force: true }); }
});

test("Konsole: drei beschriftete Codes; Installationskennung im festen Format", () => {
  const t = konsolenText({ system: "AAAA-BBBB-CCCC-DDDD-EEEE-FFFF", test: "GGGG-HHHH-JJJJ-KKKK-LLLL-MMMM", live: "NNNN-PPPP-QQQQ-RRRR-SSSS-TTTT" });
  assert.match(t, /Systemcode: +AAAA-/); assert.match(t, /Einrichtung test: +GGGG-/); assert.match(t, /Einrichtung live: +NNNN-/);
  for (let i = 0; i < 20; i++) assert.match(neueKennung(), /^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/);
});

test("shellcheck (wenn vorhanden; in der CI im Job „einrichtung“)", { skip: spawnSync("shellcheck", ["--version"]).status !== 0 ? "shellcheck fehlt hier" : false }, () => {
  const r = spawnSync("shellcheck", ["-x", "server/einrichten.sh", "test/system/einrichten-container.sh", "test/system/einrichten-innen.sh"], { cwd: REPO, encoding: "utf8" });
  assert.equal(r.status, 0, r.stdout);
});
