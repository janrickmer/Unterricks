// zielstand.mjs – läuft als Benutzer der Ziel-Instanz (sys.alsBenutzer, Sandbox, ohne Netz), nie als root: liest aus deren Datenbank nur, ob sie
// Inhalte hat, und den Lehrkraft-Zugang (Zeile teacher). Die Datenbank der Testinstanz gehört ihr – dort läuft noch nicht abgenommener Code; root
// öffnet sie deshalb nicht selbst (Paket 1.H7). Ausgabe: eine JSON-Zeile {teacher, zeilen, objekte}; root prüft jedes Feld streng.
// Aufruf: node zielstand.mjs <Datenverzeichnis>
import { DatabaseSync } from "node:sqlite";
import { existsSync } from "node:fs";
import { join } from "node:path";

// Tabellen, die nicht als Inhalt zählen (Zugang und Kurzlebiges)
const KEIN_INHALT = new Set(["teacher", "teacher_tokens", "trusted_devices", "locks", "settings", "beamer_pairs", "render_gate", "render_usage"]);
const daten = process.argv[2];
const out = { teacher: null, zeilen: 0, objekte: 0 };
const zaehle = (pfad, fn) => {
  if (!existsSync(pfad)) return;
  const db = new DatabaseSync(pfad, { readOnly: true });
  try { db.exec("PRAGMA busy_timeout = 10000"); fn(db); } finally { db.close(); }
};
try {
  zaehle(join(daten, "db.sqlite"), (db) => {
    const namen = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all().map((r) => r.name);
    for (const t of namen) if (!KEIN_INHALT.has(t) && /^[a-z][a-z0-9_]{0,40}$/.test(t)) out.zeilen += Number(db.prepare('SELECT count(*) AS n FROM "' + t + '"').get().n);
    if (namen.includes("teacher")) {
      const r = db.prepare("SELECT id, username, salt, iterations, auth_hash, created_at, updated_at FROM teacher WHERE id = 1").get();
      out.teacher = r ? { ...r } : null;
    }
  });
  zaehle(join(daten, "dateien", "verzeichnis.sqlite"), (db) => {
    const da = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'objekte'").get();
    if (da) out.objekte = Number(db.prepare("SELECT count(*) AS n FROM objekte").get().n);
  });
  process.stdout.write(JSON.stringify(out) + "\n");
} catch {
  process.exitCode = 2;
}
