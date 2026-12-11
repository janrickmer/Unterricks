// Auswahl der E2E-Schritte (reine Funktionen, keine Abhängigkeiten – Unit-Test: test/unit/e2efilter.test.mjs).
// Ein Schritt ist { name, art: "basis" | "wählbar", braucht: [Name, …] | "davor" }.
//   basis    – läuft immer (Dienste, Zugang, KI/Connector: schaffen Zustand für alle anderen)
//   wählbar  – läuft nur mit --nur (oder ohne --nur)
//   braucht  – Schritte, die vorher laufen müssen; "davor" = alle wählbaren Schritte davor (nicht einzeln geprüft)

/** Zerlegt „a,b“ bzw. ["a,b","c"] in eine Liste von Namen (ohne Leerraum und Leereinträge). */
export function parseNur(arg) {
  const list = Array.isArray(arg) ? arg : [arg];
  return list.flatMap((s) => String(s ?? "").split(",")).map((s) => s.trim()).filter(Boolean);
}

/** Direkte Abhängigkeiten eines Schritts als Namensliste. */
export function directNeeds(steps, i) {
  const s = steps[i];
  if (s.braucht === "davor") return steps.slice(0, i).filter((x) => x.art !== "basis").map((x) => x.name);
  return s.braucht || [];
}

/**
 * Wählt die auszuführenden Schritte aus. Gibt die Namen in der ursprünglichen Reihenfolge zurück.
 * Leere Auswahl = alle Schritte. Ein unbekannter Name wirft einen Fehler, der die gültigen Namen nennt.
 */
export function selectSteps(steps, names = []) {
  const known = new Map(steps.map((s, i) => [s.name, i]));
  if (known.size !== steps.length) throw new Error("Schrittnamen sind nicht eindeutig.");
  const want = parseNur(names);
  for (const n of want) {
    if (!known.has(n)) throw new Error(`Unbekannter Schritt „${n}“. Gültige Namen: ${steps.map((s) => s.name).join(", ")}`);
  }
  if (!want.length) return steps.map((s) => s.name);
  const take = new Set(steps.filter((s) => s.art === "basis").map((s) => s.name));
  const stack = [...want];
  while (stack.length) {
    const n = stack.pop();
    if (take.has(n)) continue;
    take.add(n);
    const i = known.get(n);
    for (const d of directNeeds(steps, i)) {
      if (!known.has(d)) throw new Error(`Schritt „${n}“ braucht den unbekannten Schritt „${d}“.`);
      if (known.get(d) >= i) throw new Error(`Schritt „${n}“ braucht „${d}“, der erst danach läuft.`);
      stack.push(d);
    }
  }
  return steps.filter((s) => take.has(s.name)).map((s) => s.name);
}

/** Zeilen für --liste: Name, Art, braucht, Überschrift. */
export function listLines(steps, titles = {}) {
  return steps.map((s, i) => {
    const b = s.braucht === "davor" ? "alles davor (nicht einzeln geprüft)" : (s.braucht || []).join(", ") || "–";
    return `${s.name.padEnd(26)} ${s.art.padEnd(8)} braucht: ${b}${s.hinweis ? "  [" + s.hinweis + "]" : ""}\n    ${titles[s.name] || ""}`;
  });
}
