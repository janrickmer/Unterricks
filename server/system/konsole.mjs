// konsole.mjs – schreibt die drei Codes beschriftet auf den Bildschirm der Konsole (Paket 1.H6, ZIELBILD 7): nur dorthin – nicht nach
// /etc/issue, nicht ins Journal (die Einheit verwirft Ausgaben), nicht auf die Statusseite. Läuft nach jedem Neustart (unterricks-codes.service).
import { readFileSync, openSync, writeSync, closeSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import { pfade, NAMEN } from "./pfade.mjs";

export function konsolenText(codes) {
  return "\n\n==================== Unterricks ====================\n" +
    "Diese Codes stehen nur auf diesem Bildschirm und erscheinen nach jedem Neustart wieder.\nSie müssen sie nicht aufschreiben. Nie in einen Chat kopieren.\n\n" +
    "  Systemcode:        " + codes.system + "\n" +
    "  Einrichtung test:  " + codes.test + "\n" +
    "  Einrichtung live:  " + codes.live + "\n\n" +
    "Freigabe:    https://" + NAMEN.system + "/freigabe/\n" +
    "Statusseite: https://" + NAMEN.test + "/status/\n" +
    "=====================================================\n\n";
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const P = pfade();
  const codes = JSON.parse(readFileSync(join(P.etc, "codes.json"), "utf8"));
  for (const gerät of ["/dev/tty1"]) {
    try { const fd = openSync(gerät, "w"); writeSync(fd, konsolenText(codes)); closeSync(fd); } catch {}
  }
}
