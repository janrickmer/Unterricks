// grundschule.js – was es nur in der Grundschule gibt: die Eingaben eines Kurses (courseFields, auch im Formular „Neue Klasse / neuer Kurs“), auf der Seite des Kurses (classes.js) die Karten
// „Fach, Klassen und Beschreibung“ und „Planungsgrundlagen“, dazu der Hinweis „Diese Einheit braucht eine Überarbeitung“ (reviseBox) und die Vorschau der Elternansicht.
// Fach der Einheiten und Sitzungen: „gs“, Klasse = Kurs-ID.
import { h, clear, nn, pageHead, toast, errToast, busy, confirmDialog, icon, stateLine, setFach } from "./ui.js";
import { render, go } from "./app.js";
import { tapi, teacherBar, teacherFoot } from "./teacher.js";
import { fmtClockBerlin, normalizeGsCourse, GS_CLASS_LETTERS, GS_LIMITS } from "./shared.js";
import { claudeGymRevisionPrompt, reviseItems, reviseKind, revisePending, reviseCause, endOf, reviseTexts, undatedOf } from "./planning.js";
import { baseLink, uploadBaseFile, editBase, basePdfButton } from "./bases.js";
import { parentViewDom } from "./parents.js";
import { claudeHandoff } from "./claude.js";
import { claudeUnitRevisionPrompt } from "./gsplanning.js";
import { shiftDialog } from "./planpreview.js";

/* Eingaben eines Kurses: Jahrgang, Klassen, Fach (Religion oder anderes), Beschreibung. cur = bisheriger Kurs (Bearbeiten) oder null.
   → {el, read() → Rohdaten für normalizeGsCourse, focusFor(meldung), other() (anderes Fach gewählt?), onSubject(fn)} */
export function courseFields(cur, idp) {
  let grade = cur ? cur.grade : null;
  const classes = new Set(cur ? cur.classes : []);
  const subjectListeners = [];
  const gradeBox = h("div", { class: "row gs-radios" }, [1, 2, 3, 4].map((g) => h("label", { class: "chk" },
    h("input", { type: "radio", name: idp + "-grade", value: String(g), checked: grade === g ? true : null, onchange: () => { grade = g; paintClasses(); } }), "Jahrgang " + g)));
  const classBox = h("div", { class: "row gs-radios" });
  const paintClasses = () => clear(classBox).append(...GS_CLASS_LETTERS.map((x) => h("label", { class: "chk" },
    h("input", { type: "checkbox", value: x, checked: classes.has(x) ? true : null, onchange: (e) => { if (e.target.checked) classes.add(x); else classes.delete(x); } }), (grade || "") + x)));
  paintClasses();
  const relig = h("input", { type: "radio", name: idp + "-subj", value: "religion", checked: !cur || cur.religion ? true : null });
  const other = h("input", { type: "radio", name: idp + "-subj", value: "other", checked: cur && !cur.religion ? true : null });
  const name = h("input", { id: idp + "-name", maxlength: String(GS_LIMITS.subjectName), value: cur && !cur.religion ? cur.subjectName : "", placeholder: "z. B. Sachunterricht" });
  const nameField = h("div", { class: "field" + (other.checked ? "" : " hidden") }, h("label", { for: idp + "-name" }, "Name des Fachs"), name);
  const sync = () => { nameField.classList.toggle("hidden", !other.checked); for (const fn of subjectListeners) fn(other.checked); };
  relig.addEventListener("change", sync); other.addEventListener("change", sync);
  const desc = h("textarea", { id: idp + "-desc", rows: "3", maxlength: String(GS_LIMITS.description), value: cur ? cur.description || "" : "", "aria-describedby": idp + "-desc-h" });
  const el = h("div", { class: "stack" },
    h("fieldset", null, h("legend", { text: "Jahrgang" }), gradeBox),
    h("fieldset", { "aria-describedby": idp + "-cls-h" }, h("legend", { text: "Klassen im Kurs (höchstens drei)" }), classBox,
      h("p", { class: "hint", id: idp + "-cls-h", text: "Alle Kinder aus einer Klasse oder gemischt aus bis zu drei Klassen." })),
    h("fieldset", null, h("legend", { text: "Fach" }), h("div", { class: "row gs-radios" }, h("label", { class: "chk" }, relig, "Religion (evangelisch)"), h("label", { class: "chk" }, other, "Anderes Fach")), nameField),
    h("div", { class: "field" }, h("label", { for: idp + "-desc" }, "Beschreibung des Fachs (optional)"), desc,
      h("p", { class: "hint", id: idp + "-desc-h", text: "Damit Claude das Ziel des Unterrichts in diesem Kurs kennt, z. B. „Wir lernen Geschichten aus der Bibel kennen und …“. Nur für die Planung, nicht für Eltern." })));
  const read = () => ({ grade, classes: [...classes], religion: !other.checked, subjectName: other.checked ? name.value : undefined, description: desc.value });
  const focusFor = (msg) => {
    const t = /Jahrgang/.test(msg) ? gradeBox.querySelector("input") : /Klasse/.test(msg) ? classBox.querySelector("input") : /Namen? des Fachs/.test(msg) ? name : /Beschreibung/.test(msg) ? desc : null;
    if (t) t.focus();
  };
  return { el, read, focusFor, other: () => other.checked, onSubject: (fn) => subjectListeners.push(fn) };
}
/* ---------- Karten auf der Seite eines Grundschulkurses (classes.js, classPage) ----------
 * course = Eintrag aus GET /api/teacher/courses/<Kennung> (der Kurs selbst steht in course.gs), reload(focus, part) lädt neu und baut nur die geänderten Karten auf (Abschlussprüfung F30). */
/* Fach, Klassen und Beschreibung ändern; löschen nur ohne Einheiten und Sitzungen (empty) */
export function gsCourseCard({ course, empty, reload }) {
  const f = courseFields(course.gs, "gse"), url = "/api/teacher/courses/" + course.id;
  const err = h("p", { class: "err", role: "alert" });
  const save = h("button", { class: "btn primary gse-save", type: "button" }, "Speichern");
  save.addEventListener("click", () => busy(save, async () => {
    clear(err);
    const raw = f.read();
    try { normalizeGsCourse(raw, { partial: true, current: course.gs }); } catch (x) { stateLine(err, x.message, "err"); f.focusFor(x.message); return; }
    try { await tapi("PATCH", url, { body: raw }); toast("Kurs gespeichert.", "ok"); await reload("section.gs-edit button.gse-save", "course"); }
    catch (x) { stateLine(err, x.message, "err"); }
  }, "Speichere …"));
  const del = empty ? h("button", { class: "btn ghost danger", type: "button", onclick: async () => {
    if (!(await confirmDialog("Kurs löschen?", "„" + course.label + "“ mit seinen Kurseinstellungen und seinen eigenen Planungsgrundlagen löschen?", "Kurs löschen", true))) return;
    try { await tapi("DELETE", url); toast("Kurs gelöscht.", "ok"); go("#/lk/klassen"); } catch (x) { errToast(x); }
  } }, icon("trash"), "Kurs löschen") : null;
  return h("section", { class: "card gs-edit", "aria-labelledby": "gse-h" }, h("h2", { id: "gse-h", text: "Fach, Klassen und Beschreibung" }), h("div", { class: "class-form" }, f.el), err,
    h("div", { class: "row end" }, del, save),
    empty ? null : h("p", { class: "hint", text: "Löschen lässt sich ein Kurs erst, wenn er keine Unterrichtseinheiten und Sitzungen mehr hat." }));
}
/* Planungsgrundlagen: Religion → Stand des Curriculums bei Ev. Religion (basis; null, wenn der Abruf scheiterte: dann keine Aussage dazu); alle → eigene Grundlagen des Kurses (bases:
   hochladen, bearbeiten, löschen) */
export function gsBasesCard({ course, bases, basis, reload }) {
  const gs = course.gs, status = !basis ? null : basis.missing.length ? h("div", { class: "notice warn" }, "Es fehlt noch: " + basis.missing.join("; ") + ".")
    : gs.religion ? h("p", { class: "small ok" }, icon("check"), "Das Schulcurriculum Ev. Religion (Grundschule) für Jahrgang " + gs.grade + " liegt vor.") : null;
  const kind = h("select", { "aria-label": "Art der Planungsgrundlage des Kurses" }, h("option", { value: "gs-curriculum" }, "Curriculum (Jahrgänge 1–4)"), h("option", { value: "sonstiges" }, "Andere Planungsgrundlage"));
  const st = h("p", { class: "small", role: "status" });
  const inp = h("input", { type: "file", accept: "application/pdf,.pdf", class: "sr-only", tabindex: "-1", "aria-hidden": "true" });
  const pick = h("button", { class: "btn small gsb-pick", type: "button", onclick: () => inp.click() }, icon("up"), "PDF auswählen …");
  inp.addEventListener("change", () => {
    const file = inp.files[0]; inp.value = "";
    if (!file) return;
    busy(pick, async () => {
      if (!/\.pdf$/i.test(file.name) && file.type !== "application/pdf") { stateLine(st, "Bitte eine PDF-Datei wählen.", "err"); return; }
      try {
        const r = await uploadBaseFile({ subject: course.id, kind: kind.value, title: file.name.replace(/\.pdf$/i, "").replace(/[_]+/g, " ").slice(0, 200), file, onStatus: (t) => stateLine(st, t) });
        if (r.pdfError) toast("Der Text ist gespeichert, die Original-PDF nicht (" + String(r.pdfError).replace(/\.$/, "") + "). Sie können sie mit „Original-PDF hinzufügen“ ergänzen.", "err", 9000);
        else toast("„" + r.base.title + "“ gespeichert (" + r.pages + " Seiten).", "ok");
        await reload("section.gs-bases button.gsb-pick", "bases");
      } catch (x) { stateLine(st, ""); errToast(x); }
    }, "Speichere …");
  });
  const own = h("div", { class: "list" }, bases.length ? bases.map((b) => h("div", { class: "item", dataset: { base: b.id } },
    h("div", { class: "main" }, h("div", { class: "name" }, baseLink({ id: b.id, title: b.title })), h("div", { class: "meta", text: [b.kindLabel, b.pages + " Seiten", b.pdf ? "Original-PDF gespeichert" : "nur Text gespeichert"].join(" · ") })),
    h("div", { class: "acts" },
      // fehlt die Original-PDF (Hochladen gescheitert), lässt sie sich hier nachreichen – wie unter „Planungsgrundlagen“ am Gymnasium (F12)
      basePdfButton(b, { onSaved: () => reload('[data-base="' + b.id + '"] button.bpdf', "bases") }),
      h("button", { class: "btn small gsb-edit", type: "button", "aria-label": "„" + b.title + "“ bearbeiten", onclick: () => editBase(b, { onSaved: () => reload('[data-base="' + b.id + '"] button.gsb-edit', "bases") }) }, "Bearbeiten"),
      h("button", { class: "btn small ghost danger", type: "button", "aria-label": "„" + b.title + "“ löschen", onclick: async () => {
        if (!(await confirmDialog("Planungsgrundlage löschen", "„" + b.title + "“ mit allen Seitentexten löschen? Bereits geplante Einheiten bleiben erhalten.", "Löschen", true))) return;
        try { await tapi("DELETE", "/api/teacher/bases/" + b.id); toast("Gelöscht.", "ok"); await reload("section.gs-bases button.gsb-pick", "bases"); } catch (x) { errToast(x); }
      } }, icon("trash"))))) : [h("p", { class: "small muted", text: "Noch keine eigenen Planungsgrundlagen." })]);
  return h("section", { class: "card gs-bases", "aria-labelledby": "gsb-h" }, h("h2", { id: "gsb-h", text: "Planungsgrundlagen" }),
    ...nn(status, gs.religion ? h("p", { class: "small" }, "Das Schulcurriculum der Grundschule liegt bei ", h("a", { href: "#/lk/grundlagen/evrel" }, "Planungsgrundlagen Ev. Religion"), ".") : null),
    h("h3", { text: "Eigene Planungsgrundlagen des Kurses" }), own,
    h("div", { class: "row" }, kind, pick, inp), st);
}

/* ---------- Vorschau der Elternansicht #/lk/eltern/<Sitzung>[/<vorherige Sitzung>] ----------
   Zeigt der Lehrkraft, was Eltern nach dem Unterricht sehen – ohne Zeitsperre und ohne Link (Dateien öffnen über #/lk/datei/<id>). */
const longWhen = (ms) => new Date(ms).toLocaleDateString("de-DE", { weekday: "long", day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Berlin" }) + ", " + fmtClockBerlin(ms) + " Uhr";
let previewOf = null;   // Vorschau, die zuletzt offen war: Navigation darin (auch „← Zur Sitzung“) setzt den Fokus auf die Überschrift
export async function parentsPreviewPage(id, other = null) {
  const within = previewOf === id;
  previewOf = id;
  const main = h("main", { class: "narrow parents parents-preview" }, h("div", { class: "skeleton", text: "Lade …" }));
  render(teacherBar("classes"), main, teacherFoot());
  const target = other && other !== id ? other : id;
  const load = () => tapi("GET", "/api/teacher/lessons/" + target + "/parents" + (target !== id ? "?anchor=" + id : ""));
  let d;
  try { d = await load(); }
  catch (e) {
    clear(main).append(pageHead({ fach: "gs", title: "Elternansicht (Vorschau)" }), h("p", { class: "notice err", role: "alert", text: e.message }),
      h("p", null, h("a", { class: "btn", href: "#/lk/s/" + id }, "Zur Sitzung")));
    return;
  }
  if (!main.isConnected) return;
  const when = d.opensAt ? "freigeschaltet ab " + longWhen(d.opensAt) : "freigeschaltet erst, wenn ein Termin eingetragen ist";
  const view = parentViewDom(d, {
    isAnchor: target === id,
    openFileHref: (fid) => "#/lk/datei/" + fid,
    sessionHref: (lid) => "#/lk/eltern/" + id + (lid && lid !== id ? "/" + lid : ""),
    loadPrevious: () => tapi("GET", "/api/teacher/lessons/" + id + "/parents/previous"),
    reload: load,
  });
  clear(main).append(
    h("div", { class: "notice pv-banner", role: "note", text: "Vorschau: So sehen Eltern diese Sitzung nach dem Unterricht (" + when + "). Den Link bekommen Sie mit „Sitzungslink für Eltern kopieren“." }),
    view,
    h("p", { class: "small" }, h("a", { href: "#/lk/s/" + target }, "Zur Sitzung (Lehreransicht)")));
  setFach("gs");
  if ((other || within) && (!document.activeElement || document.activeElement === document.body)) view.focusHeading();
}

/* In der Einheit ist noch etwas offen, das sich auf dem Server geändert hat (auch units.js) */
export const OLD_STATE = "Diese Seite zeigt noch den alten Stand der Einheit. Speichern lässt sie sich erst nach dem Neuladen, und dabei gehen Ihre Änderungen verloren. Bitte kopieren Sie vorher, was Sie behalten möchten.";

/* ---------- Roter Kasten „Einheit überarbeiten“ (Einheit und jede ihrer Sitzungen, beide Schulformen) ----------
 * Nach Ausfällen, nach dem Verschieben wegen unterrichtsfreier Tage (Nachtrag 24) und nach einem neuen Stundenplan (Umbau 3.H4). Die Sätze sind dieselben wie unter dem Kalender und in den
 * Einstellungen (reviseTexts in planning.js). Liegen die Sitzungen nach „Nur speichern“ noch auf den alten Terminen, steht hier zuerst „Sitzungen jetzt verschieben“.
 * unit = Einheit wie vom Server (mit revise; lessons nur bei GET /api/teacher/units/<id> – sonst lädt der Kasten sie für den Prompt nach).
 * opt.unitLink: Link „Zur Einheit“ (auf Sitzungsseiten); opt.onChange(unit|null): nach „Erledigt“, „rückgängig“ und „Sitzungen jetzt verschieben“ (Seite neu aufbauen);
 * opt.unsaved(unit): Ginge bei diesem Neuaufbau etwas Ungespeichertes verloren? ja/nein oder, woran („den Gegenständen zum Mitbringen“); opt.undoNote(): Zusatz zur Frage vor „rückgängig“. */
export function reviseBox(unit, opt = {}) {
  const rv = unit && unit.revise;
  if (!rv || !rv.open) return null;
  // der Prompt braucht die ganze Einheit (Sitzungen, Kurs): auf Sitzungsseiten im Hintergrund nachladen; ist sie beim Klick noch nicht da (oder
  // scheiterte das Laden), lädt der Knopf sie, bevor sich der Dialog öffnet – nie ein Prompt aus der unvollständigen Einheit (Abschlussprüfung F14)
  let full = Array.isArray(unit.lessons) ? unit : null, fullP = null;
  const loadFull = () => (full ? Promise.resolve(full) : fullP || (fullP = tapi("GET", "/api/teacher/units/" + unit.id)
    .then((r) => { if (!r.unit || !Array.isArray(r.unit.lessons)) throw new Error("Die Einheit ist unvollständig."); return (full = r.unit); })
    .finally(() => { fullP = null; })));
  if (!full) loadFull().catch(() => {});
  const items = reviseItems(rv), kinds = new Set(items.map(reviseKind)), only = (k) => kinds.size === 1 && kinds.has(k), pending = revisePending(rv), gymU = unit.subject !== "gs", hid = "rv-h-" + unit.id;
  const text = reviseTexts({ items, undated: undatedOf(unit.rows), end: endOf(unit.params || {}) });
  const claudeBtn = h("button", { class: "btn" + (pending ? "" : " primary"), type: "button", onclick: async (e) => {
    const b = e.currentTarget;
    let u = full;
    if (!u) {
      await busy(b, async () => {
        try { u = await loadFull(); }
        catch (x) { toast("Der Prompt braucht die ganze Einheit; sie ließ sich gerade nicht laden (" + String(x.message || x).replace(/\.$/, "") + "). Bitte versuchen Sie es noch einmal.", "err", 9000); }
      }, "Lade die Einheit …");
      // gescheitert: der gesperrte Knopf hat den Fokus womöglich an body verloren – dann zurück auf ihn (nie, wenn er inzwischen woanders liegt)
      if (!u) { const a = document.activeElement; if ((!a || a === document.body) && b.isConnected) b.focus(); return; }
      if (!box.isConnected) return;
      // inzwischen woanders weitergearbeitet: den Dialog nicht dazwischenschieben (der nächste Klick öffnet ihn sofort)
      const a = document.activeElement;
      if (a && a !== document.body && !box.contains(a)) { toast("Die Einheit ist geladen – wählen Sie „Einheit mit Claude überarbeiten“ noch einmal.", "", 6000); return; }
      // der Dialog gibt den Fokus beim Schließen an das zurück, was ihn beim Öffnen hatte – also wieder an diesen Knopf (nur, wenn er auf body fiel)
      if ((!a || a === document.body) && b.isConnected) b.focus();
    }
    claudeHandoff({ title: only("free") ? "Einheit nach unterrichtsfreien Tagen überarbeiten" : only("plan") ? "Einheit nach dem neuen Stundenplan überarbeiten" : kinds.has("plan") ? "Einheit überarbeiten" : "Einheit nach Ausfällen überarbeiten",
      intro: pending ? "Bitte wählen Sie zuerst „Sitzungen jetzt verschieben“. Danach prüft Claude, ob die Inhalte an den neuen Terminen passen, und speichert erst nach Ihrer Zustimmung."
        : only("plan") ? "Unterricks hat die Stunden schon auf die neuen Termine verteilt. Claude prüft, ob die Inhalte dort passen, und speichert erst nach Ihrer Zustimmung."
          : "Claude schlägt Ihnen vor, wie die Einheit trotz " + (kinds.has("free") && !kinds.has("ausfall") ? "der wegfallenden Termine" : "der Ausfälle") + " ihre Lernaufgabe erreicht, und speichert erst nach Ihrer Zustimmung.",
      after: pending ? "Der Hinweis bleibt, bis die Sitzungen verschoben sind und die Einheit überarbeitet ist." : "Wenn Claude die Einheit gespeichert hat, kommen Sie hierher zurück: Die Seite lädt " + (only("plan") ? "den neuen Stand" : "die neuen Termine") + " beim Zurückkehren – der " + (gymU ? "" : "rote ") + "Hinweis verschwindet dann.",
      prompt: () => (gymU ? claudeGymRevisionPrompt({ unit: u, now: Date.now() }) : claudeUnitRevisionPrompt({ unit: u, now: Date.now() })) });
  } }, "Einheit mit Claude überarbeiten");
  const doneBtn = h("button", { class: "btn", type: "button", onclick: (e) => busy(e.currentTarget, async () => {
    // mit den Ausfällen, die dieser Kasten zeigt: eine inzwischen dazugekommene Krankmeldung schließt er nicht mit (der Server antwortet dann 409)
    try { const r = await tapi("PATCH", "/api/teacher/units/" + unit.id, { body: { reviseDone: true, reviseSeen: items.map((x) => x.id) } }); toast("Hinweis entfernt.", "ok"); if (opt.onChange) opt.onChange(r.unit); refocus(); }
    catch (x) { errToast(x); }
  }) }, icon("check"), "Erledigt – Hinweis entfernen");
  const undoBtn = rv.canUndo ? h("button", { class: "btn ghost danger", type: "button", onclick: async (e) => {
    const b = e.currentTarget;
    if (!(await confirmDialog("Krankmeldung rückgängig machen", "Krankmeldung rückgängig machen? Die Termine werden wie vorher; der Ausfall-Eintrag wird gelöscht." + (opt.undoNote ? opt.undoNote() : ""), "Rückgängig machen", true))) return;
    busy(b, async () => {
      try { const r = await tapi("POST", "/api/teacher/units/" + unit.id + "/cancel/undo", { body: { undoId: rv.undoId } }); toast("Krankmeldung rückgängig gemacht – die Termine sind wie vorher.", "ok"); if (opt.onChange) opt.onChange(r.unit); refocus(); }
      catch (x) { errToast(x); }
    });
  } }, "Krankmeldung rückgängig machen") : null;
  // „Nur speichern“ beim neuen Stundenplan: jetzt verteilen – mit einer neuen Vorschau nur dieser Einheit (planpreview.js)
  const shiftBtn = pending ? h("button", { class: "btn primary", type: "button", onclick: () => {
    const left = (nu) => (opt.unsaved && opt.unsaved(nu)) || "", first = left();   // true: an der Einheit selbst; ein Text sagt, woran auf der Seite einer Sitzung
    if (first) { toast("Bitte speichern Sie zuerst Ihre Änderungen an " + (first === true ? "der Einheit" : first) + ". Danach lassen sich die Sitzungen verschieben.", "err", 7000); return; }
    const root = box.closest("main") || box;   // ist die Lehrkraft inzwischen auf einer anderen Seite, bleibt sie dort
    shiftDialog(unit, async () => {
      try {
        const r = root.isConnected && await tapi("GET", "/api/teacher/units/" + unit.id);
        if (!root.isConnected) return;
        const open = left(), typed = left(r.unit);   // das Fenster war schon zu, während noch gespeichert wurde, und die Lehrkraft hat weitergearbeitet: Ihre Eingaben bleiben stehen
        if (typed) {
          if (r.unit.version !== unit.version) toast(typed === true ? OLD_STATE : "Hier stehen noch die Termine von vorher. Bitte speichern Sie Ihre Änderungen an " + typed + " und laden Sie die Seite dann neu.", "", 12000);
          return;
        }
        if (opt.onChange) opt.onChange(r.unit);
        if (!open) refocus();   // sonst arbeitet sie weiter unten in den Rahmendaten: Die Seite springt nicht nach oben
      } catch (x) { errToast(x); }
    });
  } }, "Sitzungen jetzt verschieben") : null;
  // Verschwindet der Kasten (Erledigt, rückgängig), fiele der Fokus auf body: dann – und nur dann – auf die Überschrift der (neu aufgebauten) Seite
  const refocus = () => {
    let n = 0;
    const tick = () => {
      const a = document.activeElement;
      if (a && a !== document.body) return;
      const h1 = !box.isConnected ? document.querySelector("main h1") : null;
      if (h1) { if (!h1.hasAttribute("tabindex")) h1.setAttribute("tabindex", "-1"); h1.focus(); }
      else if (++n < 30) setTimeout(tick, 100);
    };
    setTimeout(tick, 0);
  };
  const box = h("section", { class: "card revisebox", role: "region", "aria-labelledby": hid },
    h("h2", { id: hid }, icon("alert"), h("span", { text: "Die Einheit muss wegen " + reviseCause(items) + " überarbeitet werden" })),
    ...text.map((t) => h("p", { text: t })),
    h("div", { class: "row" }, shiftBtn, claudeBtn, doneBtn, undoBtn, opt.unitLink ? h("a", { class: "btn ghost", href: "#/lk/u/" + unit.id }, "Zur Einheit") : null));
  return box;
}
