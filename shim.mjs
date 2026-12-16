// Diagnose-Hilfe (Wegwerf, nicht Teil von Unterricks): schreibt jeden Befehl, den die Einrichtung startet, mit Rückgabecode nach
// /root/diag/befehle.log (nur root lesbar) - bei einem Fehlschlag samt den letzten Zeilen seiner Ausgabe. Geladen über NODE_OPTIONS=--import.
import { createRequire, syncBuiltinESMExports } from "node:module";
import { appendFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const cp = require("node:child_process");
const LOG = "/root/diag/befehle.log";
const orig = cp.spawnSync;
const txt = (x) => (x == null ? "" : Buffer.isBuffer(x) ? x.toString("utf8") : String(x));
let n = 0;
cp.spawnSync = function (cmd, args, opts) {
  const t0 = Date.now();
  const r = orig.apply(this, arguments);
  n++;
  try {
    const code = r.status === null ? "signal:" + r.signal : r.status;
    let z = "#" + n + " code=" + code + " ms=" + (Date.now() - t0) + " " + [cmd, ...(Array.isArray(args) ? args : [])].join(" ").slice(0, 900) + "\n";
    if (r.status !== 0) {
      const e = txt(r.stderr).trim(), o = txt(r.stdout).trim();
      if (e) z += "  stderr: " + e.split("\n").slice(-14).join("\n          ") + "\n";
      if (o) z += "  stdout: " + o.split("\n").slice(-8).join("\n          ") + "\n";
      if (r.error) z += "  fehler: " + (r.error.code || r.error.message) + "\n";
    }
    appendFileSync(LOG, z, { mode: 0o600 });
  } catch {}
  return r;
};
syncBuiltinESMExports();
