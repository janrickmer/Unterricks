// hauptmodul.mjs – „Wurde diese Datei direkt gestartet?“ (Hotfix zu 1.H6). Auf dem Server starten Dienste und Zeitgeber über den Verweis
// „aktuell“ (…/aktuell/server/…). Node löst den Verweis für import.meta.url auf, process.argv[1] behält ihn – ein Vergleich der beiden
// Zeichenketten sagt dann „nein“, und der Dienst endet sofort und ohne Fehler (systemd: „Deactivated successfully“, Neustart in Schleife; das
// Ausrollen läuft, ohne etwas zu tun). Deshalb zählt hier der echte Pfad hinter argv[1].
import { realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** metaUrl: import.meta.url der fragenden Datei → true, wenn Node genau diese Datei als Hauptmodul gestartet hat (auch über einen Verweis) */
export function istHauptmodul(metaUrl, argv1 = process.argv[1]) {
  if (!argv1) return false;
  try { return metaUrl === pathToFileURL(realpathSync(argv1)).href; } catch { return false; }
}
