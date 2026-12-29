// competences.js – Kompetenzbereiche je Fach (Umbau 3.H3, docs/umbau/DATENMODELL.md 8.2): lesen, prüfen, speichern, dazu die Routen. Die reinen Regeln (Stand,
// geltende Liste, Grenzen) stehen in public/competences.js. Nur diese Datei schreibt die Tabelle competences.
import { bad, json, readJson } from "./lib.js";
import { requireTeacher } from "./auth.js";
import { isValidSubject } from "../public/shared.js";
import { KC_SEK1 } from "../public/bases-detect.js";
import { LEVELS, checkNames } from "../public/competences.js";

const parseJ = (s, d) => { try { const v = JSON.parse(s); return v ?? d; } catch { return d; } };
const listOut = (r) => {
  if (!r) return null;
  const prev = parseJ(r.previous, null);
  return { names: parseJ(r.names, []), source: r.source || null, previous: prev && Array.isArray(prev.names) ? { names: prev.names, source: prev.source || null } : null, updatedAt: r.updated_at };
};

/* → {lists: {sek1, ob}, docs: {kcSek1, kcgo}} – beide Listen und ob die Dokumente hochgeladen sind, aus denen Claude sie liest */
export async function loadCompetences(db, subject) {
  const [a, b] = await db.batch([
    db.prepare("SELECT level, names, source, previous, updated_at FROM competences WHERE subject=?1").bind(subject),
    db.prepare("SELECT DISTINCT kind FROM bases WHERE subject=?1 AND kind IN ('" + KC_SEK1 + "', 'kcgo')").bind(subject),
  ]);
  const by = new Map((a.results || []).map((r) => [r.level, r])), kinds = new Set((b.results || []).map((r) => r.kind));
  return { lists: { sek1: listOut(by.get("sek1")), ob: listOut(by.get("ob")) }, docs: { kcSek1: kinds.has(KC_SEK1), kcgo: kinds.has("kcgo") } };
}

/* Speichern: Die Liste davor wandert mit ihrer Herkunft nach previous. Ersetzt Claude eine Liste von Claude, bleibt eine Liste der Lehrkraft dort stehen.
   Eine unveränderte Liste ändert nichts. → {before: Namen | null, names, changed} */
export async function saveCompetences(db, subject, level, raw, source, now) {
  if (!LEVELS.includes(level)) throw bad("Unbekannte Stufe (sek1 oder ob).");
  const { names, error } = checkNames(raw);
  if (error) throw bad(error);
  const cur = await db.prepare("SELECT names FROM competences WHERE subject=?1 AND level=?2").bind(subject, level).first();
  const before = cur ? parseJ(cur.names, []) : null;
  const next = JSON.stringify(names);
  // die Bedingungen rechnen mit dem Stand vor dem Speichern (SQLite wertet alle SET-Ausdrücke an der alten Zeile aus)
  await db.prepare("INSERT INTO competences(subject, level, names, source, previous, updated_at) VALUES(?1, ?2, ?3, ?4, NULL, ?5) " +
    "ON CONFLICT(subject, level) DO UPDATE SET " +
    "previous = CASE WHEN competences.names=excluded.names THEN competences.previous " +
    "WHEN excluded.source='claude' AND competences.source='claude' AND json_extract(competences.previous,'$.source')='lehrkraft' THEN competences.previous " +
    "ELSE json_object('names', json(competences.names), 'source', competences.source) END, " +
    "source = CASE WHEN competences.names=excluded.names THEN competences.source ELSE excluded.source END, " +
    "updated_at = CASE WHEN competences.names=excluded.names THEN competences.updated_at ELSE excluded.updated_at END, " +
    "names = excluded.names").bind(subject, level, next, source, now).run();
  return { before, names, changed: !before || JSON.stringify(before) !== next };
}

/* „Vorige Liste zurückholen“: geltende und vorige Liste tauschen (samt Herkunft) */
export async function restoreCompetences(db, subject, level, now) {
  if (!LEVELS.includes(level)) throw bad("Unbekannte Stufe (sek1 oder ob).");
  const r = await db.prepare("UPDATE competences SET names = json_extract(previous,'$.names'), source = json_extract(previous,'$.source'), " +
    "previous = json_object('names', json(names), 'source', source), updated_at=?3 WHERE subject=?1 AND level=?2 AND previous IS NOT NULL RETURNING names")
    .bind(subject, level, now).first();
  if (!r) throw bad("Es gibt keine vorige Liste.");
  return parseJ(r.names, []);
}

/* ---------- Routen (nur die Lehrkraft, DATENMODELL 12) ---------- */
const answer = async (c, subject, extra = {}) => json({ ok: true, subject, ...(await loadCompetences(c.db, subject)), ...extra });
export async function routeCompetencesGet(c, subject) {
  await requireTeacher(c);
  if (!isValidSubject(subject)) throw bad("Unbekanntes Fach.");
  return answer(c, subject);
}
export async function routeCompetencesPut(c, subject) {
  await requireTeacher(c);
  if (!isValidSubject(subject)) throw bad("Unbekanntes Fach.");
  const body = await readJson(c.request, 10000);
  if (body.restore === true) { await restoreCompetences(c.db, subject, body.level, c.now); return answer(c, subject); }
  const r = await saveCompetences(c.db, subject, body.level, body.names, "lehrkraft", c.now);
  return answer(c, subject, { changed: r.changed });
}
