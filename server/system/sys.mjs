// sys.mjs – Befehle des Systems für die Systemebene (Paket 1.H6). Ausgaben von Befehlen landen nie auf der Statusseite und nie im Protokoll –
// nur Rückgabecodes und feste Fehlerklassen. Tests ersetzen dieses Objekt durch eine Attrappe.
import { spawnSync, spawn } from "node:child_process";
import { existsSync } from "node:fs";

/** Eigenschaften für Prozesse unter fremden Benutzern: nie Systemrechte, nie geerbt (der Prozess ist ein Kind von systemd, nicht von root) */
export const SANDBOX = ["NoNewPrivileges=yes", "ProtectSystem=strict", "ProtectHome=yes", "PrivateTmp=yes", "PrivateDevices=yes", "ProtectKernelTunables=yes",
  "ProtectKernelModules=yes", "ProtectControlGroups=yes", "RestrictSUIDSGID=yes", "LockPersonality=yes", "UMask=0077"];

export function erzeugeSys({ log = () => {} } = {}) {
  const befehl = (cmd, args, { timeoutMs = 120e3, env, eingabe, cwd } = {}) => {
    const r = spawnSync(cmd, args, { timeout: timeoutMs, env: env || { PATH: "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin", LANG: "C.UTF-8" },
      input: eingabe, cwd, maxBuffer: 8 * 1024 * 1024, encoding: "utf8" });
    return { code: r.status === null ? -1 : r.status, stdout: r.stdout || "", stderr: r.stderr || "", zeitUeberschreitung: r.error && r.error.code === "ETIMEDOUT" };
  };
  return {
    befehl,
    /** Prozess unter benutzer mit Sandbox, wartet aufs Ende → {code, stdout, stderr}. eigenschaften: weitere systemd-Eigenschaften */
    alsBenutzer({ benutzer, einheit, befehl: cmd, args = [], eigenschaften = [], timeoutMs = 1200e3, arbeitsverzeichnis }) {
      if (!existsSync("/run/systemd/system")) {
        // nur im Container-Test der Einrichtung (ohne systemd): Benutzerwechsel ohne neue Rechte, Umgebung nur aus den Eigenschaften
        const env = { PATH: "/usr/local/bin:/usr/bin:/bin", LANG: "C.UTF-8" };
        for (const k of ["HTTPS_PROXY", "HTTP_PROXY", "NO_PROXY", "https_proxy", "http_proxy", "no_proxy", "NODE_EXTRA_CA_CERTS"]) if (process.env[k]) env[k] = process.env[k];
        for (const e of eigenschaften) if (e.startsWith("Environment=")) for (const kv of e.slice(12).split(" ")) { const i = kv.indexOf("="); if (i > 0) env[kv.slice(0, i)] = kv.slice(i + 1); }
        return befehl("setpriv", ["--reuid=" + benutzer, "--regid=" + benutzer, "--init-groups", "--no-new-privs", "--", cmd, ...args], { timeoutMs, env, cwd: arbeitsverzeichnis });
      }
      const p = [...SANDBOX, ...eigenschaften, ...(arbeitsverzeichnis ? ["WorkingDirectory=" + arbeitsverzeichnis] : [])].flatMap((x) => ["-p", x]);
      return befehl("systemd-run", ["--wait", "--pipe", "--quiet", "--collect", "--service-type=exec", ...(einheit ? ["--unit=" + einheit] : []),
        "--uid=" + benutzer, "--gid=" + benutzer, ...p, "--", cmd, ...args], { timeoutMs });
    },
    /**
     * Hintergrund-Einheit unter benutzer starten (ohne zu warten) → code. socket: Eigenschaften einer transienten Socket-Einheit gleichen Namens
     * (z. B. ListenStream=…) – dann legt systemd den Socket an und startet den Dienst bei der ersten Verbindung; er bekommt ihn als Deskriptor 3.
     */
    starteEinheit({ benutzer, einheit, befehl: cmd, args = [], eigenschaften = [], socket = [] }) {
      const p = [...SANDBOX, ...eigenschaften].flatMap((x) => ["-p", x]);
      const s = socket.map((x) => "--socket-property=" + x);
      return befehl("systemd-run", ["--quiet", "--collect", "--service-type=exec", "--unit=" + einheit, ...s, "--uid=" + benutzer, "--gid=" + benutzer, ...p, "--", cmd, ...args], { timeoutMs: 30e3 }).code;
    },
    systemctl: (...args) => befehl("systemctl", args, { timeoutMs: 120e3 }).code,
    git: (repo, args, o = {}) => befehl("git", ["-c", "safe.directory=" + repo, "--git-dir=" + repo, ...args], { timeoutMs: 300e3, ...o }),
    chown: (pfad, benutzer, gruppe = benutzer, rekursiv = true) => befehl("chown", [...(rekursiv ? ["-R"] : []), "-h", benutzer + ":" + gruppe, pfad]).code,
    log,
    spawn,
  };
}
