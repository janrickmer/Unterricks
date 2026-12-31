// Paket 1.H7 (Sicherheitsprüfung des Imports, B1): Jede Tabelle und jede Spalte des Schemas ist für das Ziel „test“ eingeordnet –
// „inhalt“ (geht hinüber), „zugang“ (wird beim Entschärfen geleert bzw. auf NULL gesetzt, siehe ENTSCHAERFEN in server/umzug/aufbau.mjs),
// „neu“ (wird neu vergeben: Sitzungscodes) oder bei settings eine Erlaubt-Liste der Schlüssel. Eine neue Tabelle oder Spalte (worker/db.js)
// lässt diesen Test scheitern, bis jemand entschieden hat, ob sie ein Zugang ist (E22, E28). Codes von Feibeitsblättern sind Verweise auf das
// alte Feibeitsblatt (eigener Dienst); die Verbindung dorthin (settings fb_link) geht auf „test“ nicht mit – sie sind deshalb Inhalt.
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { legeSchemaAn } from "../../server/umzug/daten.mjs";
import { ENTSCHAERFEN } from "../../server/umzug/aufbau.mjs";

const ZUGANG = "zugang";
const inhalt = (liste, sonst = {}) => ({ ...Object.fromEntries(liste.split(",").map((s) => [s, "inhalt"])), ...sonst });

const EINORDNUNG = {
  // ganze Tabellen, die beim Entschärfen geleert werden (Zugänge, Papierkorb samt Dateien, Podcasts, Sperren)
  teacher: ZUGANG, teacher_tokens: ZUGANG, trusted_devices: ZUGANG, beamer_pairs: ZUGANG, student_devices: ZUGANG, student_access: ZUGANG,
  colleague_links: ZUGANG, trash: ZUGANG, podcasts: ZUGANG, locks: ZUGANG, wippe_shares: ZUGANG,
  // settings: nur die Schlüssel aus ENTSCHAERFEN.settingsErlaubt
  settings: "erlaubt-liste",
  // Tabellen mit Inhalt, Spalte für Spalte
  lessons: inhalt("id,subject,klass,title,topic,duration_min,lesson_date,ideas,portal,portal_version,portal_updated_at,portal_source,created_at,updated_at," +
    "homework,unit_id,unit_row,start_time,student_ai,parent_summary,parent_note,cancelled,stop_decision,teacher_summary,teacher_summary_at,share_text," +
    "teacher_summary_plan,plan_saved_at,bring,card_prints,teacher_plan,gs_steps,reveals,terms,polls,collects,wippes,portal_copied,phase_texts,contents," +
    "teacher_knowledge,teacher_knowledge_at,teacher_knowledge_plan,course_id", { code: "neu", parent_hash: ZUGANG, parent_sealed: ZUGANG }),
  units: inhalt("id,subject,klass,title,status,params,plan,rows,version,source,created_at,updated_at,course_id,times_before,competences", { revise: ZUGANG }),
  files: inhalt("id,lesson_id,area,kind,name,mime,size,text,pages,status,source,created_at,updated_at,fb_code,fb_sig,shown_until,cut_size,code_slides," +
    "print_copies,print_duplex,print_color,html,html_at,pdf_at,render_error,cards,card_pages,card_img_at,notes,clean_size,notes_of,slide_phases," +
    "video_slides,poll_slides,collect_slides,wippe_slides,release_after,released_at,tafel_slides,tafel_photos,tafel_size"),
  base_pages: inhalt("base_id,n,text"),
  bases: inhalt("id,subject,kind,title,scope,note,file_name,pages,sections,created_at,updated_at,pdf_size,pdf_at"),
  chat: inhalt("id,lesson_id,role,content,model,mode,created_at"),
  competences: inhalt("subject,level,names,source,previous,updated_at"),
  course_settings: inhalt("subject,klass,weekdays,class_size,updated_at,mirror_at"),
  course_times: inhalt("course_id,valid_from,weekdays,created_at,updated_at"),
  courses: inhalt("id,subject,group_key,school_year,members,members_mirror,class_size,created_at,updated_at"),
  fb_drafts: inhalt("id,lesson_id,data,source,status,sheet_code,created_at,updated_at"),
  fb_revisions: inhalt("id,code,data,result,status,created_at,updated_at"),
  fb_sheets: inhalt("lesson_id,code,title,created_at,kind"),
  free_days: inhalt("id,date_from,date_to,label,scope,created_at,updated_at"),
  gs_courses: inhalt("id,grade,classes,religion,subject_name,description,school_year,created_at,updated_at"),
  render_gate: inhalt("k,until"),
  render_usage: inhalt("day,ms,n"),
  reset_queue: inhalt("lesson_id,queued_at"),
  school_weeks: inhalt("school,monday,week,created_at,updated_at"),
  slides: inhalt("file_id,n,size,w,h"),
  substitutes: inhalt("lesson_id,status,proposal,archive,created_at,updated_at,confirmed_at"),
};

function schema() {
  const db = new DatabaseSync(":memory:");
  try {
    legeSchemaAn(db);
    return Object.fromEntries(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all()
      .map((t) => [t.name, db.prepare("SELECT name FROM pragma_table_info(?)").all(t.name).map((c) => c.name)]));
  } finally { db.close(); }
}

test("Schema: jede Tabelle und jede Spalte ist als Inhalt oder Zugang eingeordnet", () => {
  const s = schema();
  for (const t of Object.keys(s)) assert.ok(Object.hasOwn(EINORDNUNG, t), "neue Tabelle „" + t + "“: Inhalt oder Zugang? (hier und in ENTSCHAERFEN entscheiden)");
  for (const t of Object.keys(EINORDNUNG)) assert.ok(Object.hasOwn(s, t), "Tabelle „" + t + "“ gibt es nicht mehr");
  for (const [t, e] of Object.entries(EINORDNUNG)) {
    if (typeof e !== "object") continue;
    for (const c of s[t]) assert.ok(Object.hasOwn(e, c), "neue Spalte „" + t + "." + c + "“: Inhalt oder Zugang? (hier und in ENTSCHAERFEN entscheiden)");
    for (const c of Object.keys(e)) assert.ok(s[t].includes(c), "Spalte „" + t + "." + c + "“ gibt es nicht mehr");
  }
});

test("Schema: die Zugänge sind genau die, die ENTSCHAERFEN leert; settings nur mit Erlaubt-Liste", () => {
  const tabellen = Object.entries(EINORDNUNG).filter(([, e]) => e === ZUGANG).map(([t]) => t).sort();
  assert.deepEqual([...ENTSCHAERFEN.leeren].sort(), tabellen);
  const spalten = Object.entries(EINORDNUNG).filter(([, e]) => typeof e === "object")
    .flatMap(([t, e]) => Object.entries(e).filter(([, a]) => a === ZUGANG).map(([c]) => t + "." + c)).sort();
  assert.deepEqual(ENTSCHAERFEN.spalten.map(([t, c]) => t + "." + c).sort(), spalten);
  // ein weiterer Schlüssel in settings geht erst hinüber, wenn er hier eingetragen ist (mcp, ai, fb_link und storage_used bleiben draußen)
  assert.equal(EINORDNUNG.settings, "erlaubt-liste");
  assert.deepEqual(ENTSCHAERFEN.settingsErlaubt, ["subjects"]);
  // neu vergeben werden nur die Sitzungscodes
  const neu = Object.entries(EINORDNUNG).filter(([, e]) => typeof e === "object").flatMap(([t, e]) => Object.entries(e).filter(([, a]) => a === "neu").map(([c]) => t + "." + c));
  assert.deepEqual(neu, ["lessons.code"]);
});
