// knowledgecard.js – Karte „Fachwissen für die Lehrkraft“ auf der Sitzungsseite (Nachtrag 68, Änderung 3; Gymnasium Jg. 5 bis Q4). Aufklappbar (zugeklappt mit
// Wortzahl bzw. „noch leer“ im Kopf), darin der Text von Claude bzw. der Lehrkraft (nur textContent, Absätze bleiben), „Stand: …“ und – wurde der
// Schulportal-Eintrag danach geändert – ein Hinweis. „Bearbeiten“ öffnet ein Textfeld; gespeichert wird mit dem Stand, auf dem die Bearbeitung beruht
// (teacherKnowledgeBase): Hat inzwischen jemand anderes gespeichert (z. B. Claude über den Connector), fragt die Seite wie bei der Zusammenfassung (Vorbild
// public/tsummary.js), welche Fassung gelten soll. Nie für Schüler:innen.
import { h, clear, modal, confirmDialog, stateLine, icon } from "./ui.js";
import { onLeave } from "./app.js";
import { tapi } from "./teacher.js";
import { fmtStampBerlin } from "./shared.js";
import { KNOWLEDGE_TITLE, KNOWLEDGE_MAX, KNOWLEDGE_WORDS, KNOWLEDGE_EMPTY, KNOWLEDGE_STALE, KNOWLEDGE_INTRO, knowledgeParagraphs, knowledgeOutdated, knowledgeBadge, knowledgeWords, KNOWLEDGE_ADD_LABEL, knowledgeHandoff } from "./knowledge.js";
import { claudeHandoff } from "./claude.js";
import { summaryHead } from "./shared.js";

/* id = Sitzung, L() = Sitzungsdaten (wird bei Änderungen mitgeführt), planText() = aktueller Schulportal-Eintrag (auch ungespeichert im Editor), onChange() = nach jeder
   Änderung des Textes (z. B. „Ich bin jetzt im Unterricht“ zeichnet neu) */
export function knowledgeCard({ id, L, planText = () => L().portal || "", onChange = () => {} }) {
  let editing = false, saving = false, pending = null;
  const state = h("span", { class: "save-state", role: "status" });
  const badge = h("span", { class: "small muted know-badge", id: "know-badge" });
  const editBtn = h("button", { class: "btn", type: "button", id: "know-edit-btn", "aria-expanded": "false", "aria-controls": "know-edit", "aria-describedby": "know-h" }, icon("edit"), h("span", { text: "Bearbeiten" }));
  const body = h("div", { class: "know-text", id: "know-text" });
  const empty = h("p", { class: "know-empty muted", text: KNOWLEDGE_EMPTY });
  const meta = h("p", { class: "know-meta" });
  const addBtn = h("button", { class: "btn primary know-add", type: "button", onclick: () => claudeHandoff(knowledgeHandoff([{ id, head: summaryHead(L()) }])) }, KNOWLEDGE_ADD_LABEL);
  const note = h("p", { class: "notice warn know-note hidden" });
  const ta = h("textarea", { id: "know-ta", rows: "10", maxlength: String(KNOWLEDGE_MAX), spellcheck: "true", "aria-describedby": "know-ta-h know-count" });
  const count = h("span", { class: "know-count", id: "know-count" });
  const saveBtn = h("button", { class: "btn primary", type: "button" }, "Speichern");
  const cancelBtn = h("button", { class: "btn", type: "button" }, "Abbrechen");
  const edit = h("div", { class: "know-edit hidden", id: "know-edit" },
    h("div", { class: "field" }, h("label", { for: "know-ta" }, KNOWLEDGE_TITLE), ta,
      h("p", { class: "hint", id: "know-ta-h", text: "Sachlich und fachlich korrekt: die Grundzüge des Fachwissens, das Sie für diese Stunde brauchen – etwa " + KNOWLEDGE_WORDS.min + " bis " +
        KNOWLEDGE_WORDS.max + " Wörter in schlichten Absätzen (Leerzeile = neuer Absatz). Bitte keine Namen von Schüler:innen. Zum Löschen das Feld leeren und speichern." }),
      h("p", { class: "hint" }, count)),
    h("div", { class: "row" }, saveBtn, cancelBtn));
  const inner = h("div", { class: "fold-body know-body" },
    h("p", { class: "small muted know-intro", text: KNOWLEDGE_INTRO }), body, empty, meta, note,
    h("div", { class: "row know-acts" }, addBtn, editBtn, state), edit);
  const el = h("details", { class: "card fold know", id: "knowfold" },
    h("summary", { class: "fold-sum" }, h("h2", { id: "know-h", text: KNOWLEDGE_TITLE }), badge), inner);

  const text = () => String(L().teacherKnowledge || "");
  const stale = () => knowledgeOutdated(text(), L().teacherKnowledgePlan, planText());
  function paintNote() {
    const msg = text().trim() && stale() ? KNOWLEDGE_STALE : "";
    if (note.textContent !== msg) { note.textContent = ""; if (msg) note.append(msg); }
    note.classList.toggle("hidden", !msg);
    const b = knowledgeBadge(text()) + (msg ? " · Planung danach geändert" : "");
    if (badge.textContent !== b) badge.textContent = b;
  }
  function paintBody() {
    const ps = knowledgeParagraphs(text());
    clear(body).append(...ps.map((p) => h("p", { text: p })));
    body.classList.toggle("hidden", editing || !ps.length);
    empty.classList.toggle("hidden", editing || !!ps.length);
    addBtn.classList.toggle("hidden", editing || !!ps.length);
    meta.textContent = ps.length && L().teacherKnowledgeAt ? "Stand: " + fmtStampBerlin(L().teacherKnowledgeAt) + " · " + knowledgeWords(text()) + " Wörter" : "";
    meta.classList.toggle("hidden", editing || !meta.textContent);
  }
  const paint = () => { paintBody(); paintNote(); };
  // das Textfeld wächst mit dem Text (bis gut zwei Drittel der Fensterhöhe) – wie bei der Zusammenfassung
  const grow = () => {
    if (!ta.scrollHeight || !ta.style) return;
    ta.style.height = "auto";
    ta.style.height = Math.min(ta.scrollHeight + 2, Math.max(240, Math.round((window.innerHeight || 800) * 0.68))) + "px";
  };
  const paintCount = () => { count.textContent = ta.value.length.toLocaleString("de-DE") + " von " + KNOWLEDGE_MAX.toLocaleString("de-DE") + " Zeichen · " + knowledgeWords(ta.value) + " Wörter"; };
  const apply = (l) => {
    Object.assign(L(), { teacherKnowledge: l.teacherKnowledge || "", teacherKnowledgeAt: l.teacherKnowledgeAt ?? null, teacherKnowledgePlan: l.teacherKnowledgePlan || null });
    try { onChange(); } catch {}
  };
  const dirty = () => editing && ta.value !== text();
  // Fokus nach dem Schließen zurück auf „Bearbeiten“ – nur, wenn er im Textfeld bzw. in der Karte lag oder (verborgenes Feld) auf body gefallen ist
  const focusBack = () => { const a = document.activeElement; if (!a || a === document.body || el.contains(a)) editBtn.focus(); };
  function setEditing(on) {
    editing = on;
    edit.classList.toggle("hidden", !on);
    editBtn.classList.toggle("hidden", on);
    editBtn.setAttribute("aria-expanded", on ? "true" : "false");
    if (!on && pending) { apply(pending); pending = null; }
    paintBody(); paintNote();
  }
  editBtn.addEventListener("click", () => {
    ta.value = text(); paintCount(); stateLine(state, "");
    setEditing(true); grow();
    ta.focus({ preventScroll: true });
    if (typeof ta.setSelectionRange === "function") ta.setSelectionRange(0, 0);
  });
  ta.addEventListener("input", () => { paintCount(); grow(); });
  ta.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); save(false); } });
  async function save(force) {
    if (saving) return;
    saving = true; saveBtn.disabled = true; cancelBtn.disabled = true; stateLine(state, "Speichere …");
    const value = ta.value;
    let other = null;
    try {
      const r = await tapi("PATCH", "/api/teacher/lessons/" + id, { body: force ? { teacherKnowledge: value } : { teacherKnowledge: value, teacherKnowledgeBase: L().teacherKnowledgeAt ?? null } });
      pending = null; apply(r.lesson); setEditing(false);
      stateLine(state, text().trim() ? "Gespeichert" : "Gelöscht", "ok");
      focusBack();
    } catch (e) {
      if (e && e.status === 409 && e.data && e.data.current) { other = e.data.current; stateLine(state, ""); }
      else stateLine(state, e && e.message ? e.message : "Nicht gespeichert.", "err");
    } finally { saving = false; saveBtn.disabled = false; cancelBtn.disabled = false; }
    if (other) await conflict(other, value);
  }
  function conflict(cur, mine) {
    return new Promise((resolve) => {
      modal({ title: "Das Fachwissen wurde inzwischen geändert", wide: true, onClose: () => resolve(),
        body: (m) => m.append(h("p", { text: "Das „" + KNOWLEDGE_TITLE + "“ wurde an anderer Stelle geändert (z. B. von Claude über den Connector" + (cur.at ? ", Stand " + fmtStampBerlin(cur.at) : "") + "). Welche Fassung soll gelten?" }),
          h("div", { class: "portal-wrap" }, h("div", null, h("h3", { text: "Ihre Fassung" }), h("pre", { class: "portal-preview tsum-pre", text: mine || "(leer)" })),
            h("div", null, h("h3", { text: "Gespeicherte Fassung" }), h("pre", { class: "portal-preview tsum-pre", text: cur.text || "(leer)" })))),
        actions: [
          { label: "Gespeicherte Fassung übernehmen", onClick: () => {
            pending = null; apply({ teacherKnowledge: cur.text, teacherKnowledgeAt: cur.at, teacherKnowledgePlan: cur.plan }); setEditing(false); stateLine(state, "Gespeicherte Fassung übernommen", "ok");
            setTimeout(focusBack, 0);
          } },
          { label: "Meine Fassung speichern", class: "primary", onClick: () => { save(true); } },
        ] });
    });
  }
  saveBtn.addEventListener("click", () => save(false));
  cancelBtn.addEventListener("click", async () => {
    if (dirty() && !(await confirmDialog("Änderungen verwerfen?", "Ihre Änderungen am Fachwissen gehen verloren.", "Verwerfen", true))) return;
    setEditing(false); stateLine(state, ""); focusBack();
  });
  const beforeUnload = (e) => { if (dirty()) { e.preventDefault(); e.returnValue = ""; } };
  window.addEventListener("beforeunload", beforeUnload);
  onLeave(() => window.removeEventListener("beforeunload", beforeUnload));
  paint();
  return {
    el, paint, paintNote, dirty,
    // Stand von außen (Claude über den Connector, beim Zurückkehren in den Tab): nie in eine laufende Bearbeitung – die übernimmt ihn erst danach
    update(l) {
      if (!l) return;
      const changed = (l.teacherKnowledge || "") !== text() || (l.teacherKnowledgeAt ?? null) !== (L().teacherKnowledgeAt ?? null) || (l.teacherKnowledgePlan || null) !== (L().teacherKnowledgePlan || null);
      if (!changed) return;
      if (editing || saving) { pending = l; return; }
      apply(l); paint(); stateLine(state, "Aktualisiert");
    },
  };
}
