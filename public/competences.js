// competences.js – Kompetenzbereiche je Fach und die Kompetenz je Stunde (Umbau 3.H3, docs/umbau/DATENMODELL.md 8): reine Regeln, die Server und Seite gemeinsam
// nutzen. Im Code und in den Texten stehen keine Namen von Kompetenzbereichen – sie kommen aus der Liste des Fachs (einzige Ausnahme: die Reihenfolge in
// Politik und Wirtschaft, kompetenzFolge in planning.js).
import { isSek1Class } from "./bases-detect.js";
import { normalizeCompetence, COMPETENCE_LIMITS } from "./planning.js";

export const LEVELS = ["sek1", "ob"];
export const LEVEL_TITLE = { sek1: "Sekundarstufe I (Jahrgänge 5–10)", ob: "Oberstufe (E- und Q-Phase)" };
export const NAMES_MAX = 12, NAME_MAX = COMPETENCE_LIMITS.bereich;
export const levelOfClass = (klass) => (isSek1Class(klass) ? "sek1" : "ob");

/* Liste prüfen (DATENMODELL 8.2): 1–12 Namen, je eine Zeile bis 80 Zeichen, ohne Doppelte (Groß- und Kleinschreibung egal) und Steuerzeichen. Was nicht passt, wird
   abgelehnt, nie gekürzt → {names} oder {error} */
export function checkNames(raw) {
  if (!Array.isArray(raw) || !raw.length) return { error: "Bitte mindestens einen Kompetenzbereich angeben." };
  if (raw.length > NAMES_MAX) return { error: "Höchstens " + NAMES_MAX + " Kompetenzbereiche – es sind " + raw.length + "." };
  const names = [], seen = new Set();
  for (let i = 0; i < raw.length; i++) {
    const tag = "Kompetenzbereich " + (i + 1);
    if (typeof raw[i] !== "string") return { error: tag + " ist kein Text." };
    if (/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(raw[i])) return { error: tag + " enthält einen Zeilenumbruch oder ein Steuerzeichen." };
    const name = raw[i].replace(/\s+/g, " ").trim();
    if (!name) return { error: tag + " ist leer." };
    if (name.length > NAME_MAX) return { error: tag + " ist zu lang (höchstens " + NAME_MAX + " Zeichen)." };
    if (/["„“”]/.test(name)) return { error: tag + " enthält Anführungszeichen. Bitte ohne sie eintragen." };
    const key = name.toLocaleLowerCase("de");
    if (seen.has(key)) return { error: "„" + name + "“ steht doppelt in der Liste." };
    seen.add(key);
    names.push(name);
  }
  return { names };
}

/* lists = {sek1: {names}|null, ob: {names}|null} → die Namen, die für die Klasse gelten (E40): Jahrgänge 5–10 „sek1“; E- und Q-Phase „ob“, ist sie leer, „sek1“ */
export function applicableList(lists, klass) {
  const of = (l) => (l && Array.isArray(l.names) ? l.names : []);
  const sek1 = of(lists && lists.sek1);
  if (levelOfClass(klass) === "sek1") return sek1;
  const ob = of(lists && lists.ob);
  return ob.length ? ob : sek1;
}
/* … und ob dabei die Liste der Oberstufe gilt (nur dann steht „(KCGO)“ an der Kompetenz) */
export const upperListApplies = (lists, klass) => levelOfClass(klass) === "ob" && !!(lists && lists.ob && lists.ob.names && lists.ob.names.length);

/* Stand je Fach und Stufe (Paket 3.H3 B, E40); es gilt die erste Zeile, die passt:
     bestaetigt – eigene Liste der Stufe
     vorgelegt  – Sek I: Kerncurriculum Sek I hochgeladen; E/Q: KCGO hochgeladen (bis dahin gilt dort die Liste der Sek I, wenn es sie gibt)
     ersatz     – E/Q: die Liste der Sek I
     vorgelegt  – E/Q: Kerncurriculum Sek I hochgeladen (Claude liest die Bereiche daraus und speichert sie als „sek1“)
     fehlt      – nichts davon
   docs = {kcSek1, kcgo} (hochgeladen?). → {state, names: geltende Namen, from: Stufe dieser Liste | null, doc: Art, aus der Claude liest | null} */
export function competenceState(lists, docs, level) {
  const of = (l) => (l && l.names && l.names.length ? l.names : null), d = docs || {};
  const own = of(lists && lists[level]);
  if (own) return { state: "bestaetigt", names: own, from: level, doc: null };
  if (level === "sek1") return d.kcSek1 ? { state: "vorgelegt", names: [], from: null, doc: "kc-sek1" } : { state: "fehlt", names: [], from: null, doc: null };
  const sek1 = of(lists && lists.sek1);
  if (d.kcgo) return { state: "vorgelegt", names: sek1 || [], from: sek1 ? "sek1" : null, doc: "kcgo" };
  if (sek1) return { state: "ersatz", names: sek1, from: "sek1", doc: null };
  if (d.kcSek1) return { state: "vorgelegt", names: [], from: null, doc: "kc-sek1" };
  return { state: "fehlt", names: [], from: null, doc: null };
}

export const quoted = (names) => names.map((n) => "„" + n + "“").join(", ");

/* Kompetenz einer Stunde prüfen (DATENMODELL 8.1), gemeinsam für Seite und Server. raw = {bereich, text} | null | undefined; names = geltende Liste;
   before = bisher an dieser Zeile gespeichert. Ein neu gewählter Bereich muss in der Liste stehen (Groß- und Kleinschreibung egal, gespeichert wird die Schreibweise
   der Liste); ein schon gespeicherter, der nicht mehr in der Liste steht, bleibt gültig.
   → {value: {bereich, text}} | {value: null} (leeren) | {value: undefined} (nicht genannt, der gespeicherte bleibt) | {error} */
export function cleanKompetenz(raw, names, before = null) {
  if (raw === undefined || raw === null) return { value: raw };
  if (typeof raw !== "object" || Array.isArray(raw)) return { error: "kompetenz ist {bereich, text} oder null." };
  const k = normalizeCompetence(raw);
  if (!k) return { error: "Bei kompetenz bitte bereich angeben (oder kompetenz: null zum Leeren)." };
  if (typeof raw.text === "string" && raw.text.replace(/\s+/g, " ").trim().length > COMPETENCE_LIMITS.text)
    return { error: "Der Satz zur Kompetenz ist zu lang (höchstens " + COMPETENCE_LIMITS.text + " Zeichen)." };
  const low = (s) => s.toLocaleLowerCase("de"), want = low(String(raw.bereich).replace(/\s+/g, " ").trim());
  const listed = (names || []).find((n) => low(n) === want);
  if (listed) return { value: { bereich: listed, text: k.text } };
  if (before && before.bereich && low(before.bereich) === want) return { value: { bereich: before.bereich, text: k.text } };
  return (names || []).length
    ? { error: "„" + k.bereich + "“ steht nicht in den geltenden Kompetenzbereichen (" + quoted(names) + "). Bitte genau einen davon angeben." }
    // noList: Der Satz hier ist für Claude; die Seite zeigt der Lehrkraft stattdessen NO_LIST_TEACHER
    : { error: "Für dieses Fach sind noch keine Kompetenzbereiche hinterlegt. Kläre sie zuerst mit der Lehrkraft und speichere sie nach ihrer Zustimmung mit save_kompetenzbereiche.", noList: true };
}
export const NO_LIST_TEACHER = "Für dieses Fach sind noch keine Kompetenzbereiche gespeichert. Tragen Sie sie zuerst unter „Planungsgrundlagen“ ein – es wurde nichts geändert.";

// Laden einer Einheit als Datei: Zeilen ohne die Kompetenzen, deren Name nicht in der geltenden Liste steht, und der Satz dazu für die Meldung
export function withoutUnlisted(rows, names) {
  const low = (s) => String(s).toLocaleLowerCase("de"), known = new Set((names || []).map(low));
  let dropped = 0;
  const out = rows.map((row) => {
    if (!row.kompetenz || known.has(low(row.kompetenz.bereich))) return row;
    const { kompetenz, ...rest } = row; dropped++; return rest;
  });
  return { rows: out, dropped };
}
export const droppedNote = (n) => (n ? " " + (n === 1 ? "1 Kompetenz steht" : n + " Kompetenzen stehen") + " nicht in den geltenden Kompetenzbereichen und wurde" + (n === 1 ? "" : "n") + " nicht übernommen." : "");
