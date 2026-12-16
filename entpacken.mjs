// Diagnose (Wegwerf, nicht Teil von Unterricks): Warum scheitert Schritt 11 „entpacken“ unter systemd?
// Stellt den Aufruf aus server/ausrollen/ausrollen.mjs (baueStand) mit dem echten Code der Kopie nach, zeigt die Ausgabe von tar
// und lässt die Eigenschaften der Abschottung einzeln weg. Legt nur Wegwerf-Ordner (.diag-*) an und räumt sie wieder ab.
import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync, chmodSync, existsSync, readdirSync, writeFileSync, appendFileSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { randomBytes } from "node:crypto";

const ERST = "/opt/unterricks/erst";
const LOG = "/root/diag/log.txt";
const { erzeugeSys, SANDBOX } = await import(ERST + "/server/system/sys.mjs");
const { pfade, BENUTZER } = await import(ERST + "/server/system/pfade.mjs");

const P = pfade();
const sys = erzeugeSys();
const node = process.execPath;
const ordner = P.system;
const tar = join(ordner, ".diag-archiv.tar");
const bauWurzel = join(P.srv, ".diag-bau");
const TAR = "/usr/bin/tar";
const nur = process.argv[2] || "";

writeFileSync(LOG, "", { mode: 0o600 });
const zeile = (s) => { console.log(s.length > 156 ? s.slice(0, 155) + "~" : s); appendFileSync(LOG, s + "\n"); };
const logge = (s) => appendFileSync(LOG, s + "\n");
const liste = (kopf, teile, leer) => {
  if (!teile.length) return zeile(kopf + leer);
  let z = kopf;
  for (const t of teile) { if ((z + t).length > 150) { zeile(z); z = "     "; } z += t + ", "; }
  zeile(z.replace(/, $/, ""));
};
const erste = (t, n = 2) => String(t || "").trim().split("\n").filter(Boolean).slice(0, n).join(" / ");
const kurzBefehl = (cmd, a = []) => sys.befehl(cmd, a);

// gleiche Liste wie in ausrollen.mjs (bauEigenschaften), Stand 1299d8a
const bauEigenschaften = (schreibbar, heim, { ohneNetz = false } = {}) => [
  "ReadWritePaths=" + schreibbar.join(" "),
  "InaccessiblePaths=" + [P.etc, P.daten, P.sicherungen, P.sockets, P.zustand].map((pfad) => "-" + pfad).join(" "),
  "TemporaryFileSystem=/dev/shm:mode=1777",
  ...(ohneNetz ? ["PrivateNetwork=yes"] : []),
  "Nice=19", "CPUWeight=20", "IOWeight=20", "MemoryMax=900M", "RuntimeMaxSec=1500",
  "Environment=HOME=" + heim + " npm_config_cache=" + join(heim, "npm") + " npm_config_userconfig=/dev/null" +
    " npm_config_update_notifier=false CI=1 PATH=" + dirname(node) + ":/usr/bin:/bin",
];

let zaehler = 0;
const angelegt = [];
/** frisches Ziel und frisches HOME, genau wie baueStand sie anlegt */
function frisch() {
  const neu = join(ordner, ".diag-neu-" + (++zaehler));
  rmSync(neu, { recursive: true, force: true });
  mkdirSync(neu, { mode: 0o755 });
  const c = sys.chown(neu, BENUTZER.bau, BENUTZER.bau, false);
  mkdirSync(bauWurzel, { recursive: true, mode: 0o755 });
  const heim = join(bauWurzel, randomBytes(8).toString("hex"));
  mkdirSync(heim, { mode: 0o700 });
  sys.chown(heim, BENUTZER.bau);
  angelegt.push(neu);
  return { neu, heim, chown: c };
}
const weg = (neu) => rmSync(neu, { recursive: true, force: true });
const entpackt = (neu) => { try { return readdirSync(neu).length; } catch { return -1; } };
const tarArgs = (neu) => ["-xf", tar, "-C", neu, "--no-same-owner", "--no-same-permissions"];

/** systemd-run wie in sys.mjs (alsBenutzer), aber mit frei wählbaren Eigenschaften */
function roh(props, cmd, args, extra = {}) {
  const { ohnePipe = false, ...rest } = extra;
  const r = spawnSync("systemd-run", ["--wait", ...(ohnePipe ? [] : ["--pipe"]), "--quiet", "--collect", "--service-type=exec", "--uid=" + BENUTZER.bau, "--gid=" + BENUTZER.bau,
    ...props.flatMap((x) => ["-p", x]), "--", cmd, ...args],
    { timeout: 180e3, env: { PATH: "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin", LANG: "C.UTF-8" }, maxBuffer: 16 * 1024 * 1024, encoding: "utf8", ...rest });
  return { code: r.status === null ? -1 : r.status, stdout: String(r.stdout || ""), stderr: String(r.stderr || ""), fehler: r.error ? String(r.error.code || r.error.message) : "" };
}
const alle = (neu, heim) => [...SANDBOX, ...bauEigenschaften([neu, heim], heim), "WorkingDirectory=" + neu];

function melde(name, r, neu) {
  const n = neu ? entpackt(neu) : null;
  const gut = r.code === 0;
  zeile((gut ? "ok   " : "F" + String(r.code).padEnd(4)) + name + (n === null ? "" : " [" + n + " Eintr.]") + (gut ? "" : " | " + erste(r.stderr || r.stdout || r.fehler)));
  logge("  --- " + name + " code=" + r.code + "\n  stderr: " + String(r.stderr).trim().split("\n").slice(0, 40).join("\n          ") + "\n  stdout: " + String(r.stdout).trim().split("\n").slice(0, 40).join("\n          "));
  return gut;
}

try {
  // ---------- Kopfzeilen ----------
  const stand = kurzBefehl("git", ["-C", ERST, "rev-parse", "HEAD"]).stdout.trim();
  const os = (() => { try { return /PRETTY_NAME="?([^"\n]*)/.exec(readFileSync("/etc/os-release", "utf8"))[1]; } catch { return "?"; } })();
  zeile("System: " + os + " | Kernel " + kurzBefehl("uname", ["-r"]).stdout.trim() + " | " + erste(kurzBefehl("systemctl", ["--version"]).stdout, 1) +
    " | " + erste(kurzBefehl(TAR, ["--version"]).stdout, 1) + " | node " + process.version);
  zeile("Stand der Kopie: " + stand);
  rmSync(tar, { force: true });
  const a = sys.git(P.repo, ["archive", "--format=tar", "-o", tar, stand]);
  if (a.code !== 0) { zeile("Archiv: F" + a.code + " " + erste(a.stderr)); throw new Error("archiv"); }
  chmodSync(tar, 0o644);

  if (!nur || nur === "a") {
    // ---------- A: genau der Aufruf aus baueStand über den echten Code ----------
    const { neu, heim, chown } = frisch();
    const r = sys.alsBenutzer({ benutzer: BENUTZER.bau, befehl: TAR, args: tarArgs(neu), arbeitsverzeichnis: neu, eigenschaften: bauEigenschaften([neu, heim], heim) });
    if (chown !== 0) zeile("chown auf das Ziel: Code " + chown);
    melde("A echter Aufruf (sys.alsBenutzer)", r, neu);
    const voll = String(r.stderr).trim().split("\n").filter(Boolean);
    for (const z of voll.slice(0, 6)) zeile("     > " + z);
    if (voll.length > 6) zeile("     > ... (" + voll.length + " Zeilen, ganz in " + LOG + ")");
    weg(neu);
  }

  if (!nur || nur === "b") {
    // ---------- B: Gegenproben ----------
    { const { neu } = frisch(); melde("B1 ohne jede Eigenschaft (nur Benutzer)", roh([], TAR, tarArgs(neu)), neu); weg(neu); }
    { const { neu, heim } = frisch(); melde("B2 alle Eigenschaften, eigener Aufruf", roh(alle(neu, heim), TAR, tarArgs(neu)), neu); weg(neu); }
  }

  if (!nur || nur === "c") {
    // ---------- C: je eine Eigenschaft weglassen ----------
    const { neu: n0, heim: h0 } = frisch();
    const namen = alle(n0, h0).map((x) => x.split("=")[0]);
    weg(n0);
    const hilft = [], bleibt = [];
    for (let i = 0; i < namen.length; i++) {
      const { neu, heim } = frisch();
      const props = alle(neu, heim).filter((_, j) => j !== i);
      const r = roh(props, TAR, tarArgs(neu));
      logge("  --- C ohne " + namen[i] + " code=" + r.code + " stderr: " + erste(r.stderr, 3));
      (r.code === 0 ? hilft : bleibt).push(namen[i] + (r.code === 0 ? "" : "(" + r.code + ")"));
      weg(neu);
    }
    liste("C  weglassen hilft bei: ", hilft, "keiner einzelnen Eigenschaft");
    liste("C  weiter Fehler ohne:  ", bleibt, "-");

    // ---------- D: je eine Eigenschaft allein (zusammen mit den Schreibrechten) ----------
    const schadet = [];
    for (let i = 0; i < namen.length; i++) {
      if (namen[i] === "ReadWritePaths") continue;
      const { neu, heim } = frisch();
      const voll = alle(neu, heim);
      const r = roh([voll[namen.indexOf("ReadWritePaths")], voll[i]], TAR, tarArgs(neu));
      logge("  --- D nur " + namen[i] + " code=" + r.code + " stderr: " + erste(r.stderr, 3));
      if (r.code !== 0) schadet.push(namen[i] + "(" + r.code + "): " + erste(r.stderr, 1).slice(0, 70));
      weg(neu);
    }
    zeile("D  allein schon Fehler: " + (schadet.join(" ; ") || "bei keiner einzelnen Eigenschaft"));
  }

  if (!nur || nur === "e") {
    // ---------- E: Blick von innen (gleiche Abschottung, Shell statt tar) ----------
    const { neu, heim } = frisch();
    const skript = [
      "id",
      "echo \"Marke: $(cat /proc/self/attr/current 2>&1)\"",
      "grep -E '^(Seccomp|NoNewPrivs|CapEff):' /proc/self/status | tr '\\n' ' '; echo",
      "echo \"umask $(umask) pwd $(pwd)\"",
      "ls -ld /opt/unterricks/system \"$1\" \"$2\" 2>&1",
      "head -c 1024 \"$2\" | wc -c | sed 's/^/Archiv lesbar, Bytes: /'",
      "touch \"$1/.probe\" 2>&1 && echo 'Datei anlegen: ok'",
      "mkdir \"$1/.d\" 2>&1 && echo 'Ordner anlegen: ok'",
      "awk '$5 == \"/\" || $5 ~ /^\\/opt\\/unterricks/ || $5 ~ /^\\/srv\\/unterricks/ { print \"eingehängt:\", $5, $6 }' /proc/self/mountinfo | head -n 6",
      "echo \"tar -t: $(tar -tf \"$2\" 2>&1 | wc -l) Zeilen\"",
      "tar -xf \"$2\" -C \"$1\" --no-same-owner --no-same-permissions > \"$1/.aus\" 2>&1; echo \"tar von innen (Ausgabe in Datei): Code $?\"; head -n 4 \"$1/.aus\"",
    ].join("; ");
    const r = roh(alle(neu, heim), "/bin/sh", ["-c", skript, "sh", neu, tar]);
    zeile("E  Blick von innen (Code " + r.code + "):");
    for (const z of (r.stdout + (r.stderr ? "\nstderr: " + r.stderr : "")).trim().split("\n").slice(0, 22)) zeile("     " + z);
    weg(neu);
  }

  if (!nur || nur === "f") {
    // ---------- F: andere Wege mit allen Eigenschaften ----------
    { const { neu, heim } = frisch(); melde("F1 tar ohne -C (Arbeitsverzeichnis)", roh(alle(neu, heim), TAR, ["-xf", tar, "--no-same-owner", "--no-same-permissions"]), neu); weg(neu); }
    { const { neu, heim } = frisch(); melde("F2 tar ohne --no-same-permissions", roh(alle(neu, heim), TAR, ["-xf", tar, "-C", neu, "--no-same-owner"]), neu); weg(neu); }
    { const { neu, heim } = frisch(); melde("F3 tar liest von der Eingabe", roh(alle(neu, heim), TAR, ["-xf", "-", "-C", neu, "--no-same-owner", "--no-same-permissions"], { input: readFileSync(tar), encoding: "buffer" }), neu); weg(neu); }
    { const { neu, heim } = frisch(); melde("F4 tar -v (Ausgabe auf stdout)", roh(alle(neu, heim), TAR, ["-xvf", tar, "-C", neu, "--no-same-owner", "--no-same-permissions"]), neu); weg(neu); }
    { const { neu, heim } = frisch(); melde("F7 tar ohne --pipe (Ausgabe ins Journal)", roh(alle(neu, heim), TAR, tarArgs(neu), { ohnePipe: true }), neu); weg(neu); }
    if (existsSync("/usr/bin/python3")) { const { neu, heim } = frisch(); melde("F5 python3 -m tarfile", roh(alle(neu, heim), "/usr/bin/python3", ["-m", "tarfile", "-e", tar, neu]), neu); weg(neu); }
    if (existsSync("/usr/bin/busybox")) { const { neu, heim } = frisch(); melde("F6 busybox tar", roh(alle(neu, heim), "/usr/bin/busybox", ["tar", "-xf", tar, "-C", neu]), neu); weg(neu); }
  }
  const k = kurzBefehl("journalctl", ["-k", "-b", "--no-pager", "-n", "400", "-o", "cat"]).stdout.split("\n").filter((z) => /comm="tar"|type=1326|seccomp/i.test(z)).slice(-3);
  zeile("Kernel-Protokoll zu tar/seccomp: " + (k.length ? "" : "nichts"));
  for (const z of k) zeile("     " + z);
} catch (e) {
  zeile("Abbruch: " + (e && e.message));
} finally {
  for (const d of angelegt) weg(d);
  rmSync(tar, { force: true });
  rmSync(bauWurzel, { recursive: true, force: true });
  zeile("fertig - ganzes Protokoll: " + LOG);
}
