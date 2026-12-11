// Knapper Reporter für `node --test` (npm run test:kurz): bei Erfolg eine Zeile, bei Fehlschlägen je Test Name, datei:zeile und Meldung.
// Suites werden nicht mitgezählt; Meldungen auf wenige Zeilen gekürzt.
import { relative } from "node:path";

const kuerzen = (s, max = 600) => (s.length > max ? s.slice(0, max) + " …" : s);

function meldung(err) {
  if (!err) return "(keine Meldung)";
  const cause = err.cause && typeof err.cause === "object" ? err.cause : err;
  const zeilen = [];
  if (cause.code === "ERR_ASSERTION" || "expected" in cause || "actual" in cause) {
    zeilen.push(String(cause.message || "").split("\n")[0]);
    if ("expected" in cause) zeilen.push("erwartet: " + kuerzen(String(typeof cause.expected === "string" ? cause.expected : JSON.stringify(cause.expected)), 200));
    if ("actual" in cause) zeilen.push("erhalten: " + kuerzen(String(typeof cause.actual === "string" ? cause.actual : JSON.stringify(cause.actual)), 200));
  } else {
    zeilen.push(String(cause.message || cause).split("\n").slice(0, 3).join("\n"));
  }
  return kuerzen(zeilen.join("\n"));
}

export default async function* kurzReporter(source) {
  const t0 = Date.now();
  let bestanden = 0, fehl = 0, uebersprungen = 0;
  const fehler = [];
  for await (const ev of source) {
    if (ev.type === "test:pass" && ev.data.details?.type !== "suite") {
      if (ev.data.skip || ev.data.todo) uebersprungen++; else bestanden++;
    } else if (ev.type === "test:fail" && ev.data.details?.type !== "suite") {
      fehl++;
      const d = ev.data;
      const datei = d.file ? relative(process.cwd(), d.file) : "?";
      fehler.push(`✗ ${d.name}\n  ${datei}:${d.line ?? "?"}\n  ${meldung(d.details?.error).replace(/\n/g, "\n  ")}`);
    }
  }
  const sek = ((Date.now() - t0) / 1000).toFixed(1).replace(".", ",");
  if (fehler.length) yield fehler.join("\n") + "\n";
  yield `Unit: ${bestanden} bestanden, ${fehl} fehlgeschlagen${uebersprungen ? ", " + uebersprungen + " übersprungen" : ""}, ${sek} s\n`;
  if (fehl) process.exitCode = 1;
}
