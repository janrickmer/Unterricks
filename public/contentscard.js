// contentscard.js – Karte „Inhalte dieser Sitzung“ auf der Sitzungsseite der Lehrkraft (Nachtrag 65 vom 02.12.2026; Gymnasium ab Jahrgang 5, zugeklappt unter den
// Fachbegriffen). Zeigt, ob es Phasentexte gibt (von Claude, save_phasentexte), ob sie zum Schulportal-Eintrag passen, welche Phasen abgeschlossen sind und den Stand der
// PDF „Inhalte dieser Sitzung“ (entsteht am Zwischenstopp bzw. nach dem Ende der Sitzung, worker/contents.js) – mit „Herunterladen“, sobald sie gedruckt ist. Zum
// Lesen aufklappbar die Texte selbst. Bearbeiten nur über Claude (wie den „Ablauf Schritt für Schritt“). Ein ausstehender Druck kommt in die gemeinsame Warteschlange
// des Tabs (designrender.js) – scheitert er, versucht der Server es beim nächsten Abruf erneut.
import { h, clear, busy, errToast, downloadUrl, nn } from "./ui.js";
import { tapi } from "./teacher.js";
import { onLeave } from "./app.js";
import { lessonTimes, fmtClockBerlin, fmtDayBerlin, fmtStampBerlin, portalPhases, hasStop } from "./shared.js";
import { completePhases } from "./phaseanchor.js";
import { CONTENTS_TITLE, CONTENTS_SOURCE, phaseTextsFits, phaseLabels } from "./phasetexts.js";
import { designState, printQueue } from "./designrender.js";

export const CONTENTS_INTRO = "Zu jeder Phase schreibt Claude beim Planen einen kurzen Text für die Schüler:innen – in der Sprache des Jahrgangs –, was sie dort an Fachwissen lernen. " +
  "Am Zwischenstopp (ohne Zwischenstopp nach dem Ende der Sitzung) fasst Unterricks die Texte der abgeschlossenen Phasen zur PDF „" + CONTENTS_TITLE + "“ zusammen; " +
  "die Schüler:innen finden sie in ihrer Ansicht direkt unter der Präsentation.";
export const CONTENTS_NONE = "Noch keine Phasentexte – Claude schreibt sie beim Planen („Stunde mit Claude planen“ bzw. „… ändern“).";
const list = (ns) => (ns.length === 1 ? "Phase " + ns[0] : "Phasen " + ns.slice(0, -1).join(", ") + " und " + ns[ns.length - 1]);

/* id = Sitzung, L() = Sitzungsdaten (phaseTexts, contents, portal, date, startTime, durationMin), files() = Dateien der Sitzung (st.files), plan() = Schulportal-Eintrag
   (auch ungespeichert), absent() = Selbstlern-Phase bzw. Vertretung aktiv */
export function contentsCard({ id, L, files, plan, absent = () => false }) {
  const texts = h("p", { class: "small contents-texts", id: "contents-texts" });
  const pdf = h("p", { class: "small contents-pdf", id: "contents-pdf", role: "status" });
  const acts = h("div", { class: "row contents-acts" });
  const more = h("details", { class: "contents-more" });
  const el = h("section", { class: "card contents", id: "contents", "aria-labelledby": "contents-h" },
    h("div", { class: "section-title" }, h("h2", { id: "contents-h", text: CONTENTS_TITLE })),
    h("p", { class: "small muted contents-intro", text: CONTENTS_INTRO }), texts, pdf, acts, more);
  const rq = printQueue();
  let painted = "";
  const fileOf = () => (files() || []).find((f) => f.source === CONTENTS_SOURCE && f.area === "student") || null;
  function whenText() {
    const t = lessonTimes({ date: L().date, startTime: L().startTime, durationMin: L().durationMin });
    if (!t) return "nach dem Ende der Sitzung (dafür fehlen noch Beginn bzw. Dauer bei den Sitzungsdaten)";
    return "nach dem Ende der Sitzung (" + fmtDayBerlin(t.end) + ", " + fmtClockBerlin(t.end) + " Uhr)";
  }
  function paint() {
    const pt = L().phaseTexts || null, st = L().contents || null, f = fileOf(), text = plan(), key = JSON.stringify([pt, st, f && [f.status, f.design], text, L().date, L().startTime, L().durationMin, absent()]);
    if (key === painted) return;
    painted = key;
    // Phasentexte
    if (!pt) texts.textContent = CONTENTS_NONE;
    else {
      const fit = phaseTextsFits(pt, text);
      clear(texts).append(...nn("Phasentexte zu " + list(pt.items.map((x) => x.n)) + (pt.at ? " (von Claude, " + fmtStampBerlin(pt.at) + ")" : "") + ".",
        fit.missing.length ? " Ohne Text: " + phaseLabels(fit.missing) + "." : null,
        fit.changed ? h("span", { class: "warnc", text: " Der Schulportal-Eintrag wurde danach geändert – die Texte passen womöglich nicht mehr. Lassen Sie sie von Claude neu schreiben („Stunde mit Claude ändern“)." }) : null));
    }
    // PDF
    clear(acts);
    const d = f ? designState(f) : null, done = completePhases(text), stop = hasStop(text);
    if (absent()) pdf.textContent = "Für diese Sitzung gilt die Selbstlern-Phase – die PDF „" + CONTENTS_TITLE + "“ entsteht dort nicht.";
    else if (!pt) pdf.textContent = "";
    else if (!f) pdf.textContent = "Die PDF entsteht am Zwischenstopp – ohne Zwischenstopp " + whenText() + "." +
      (stop ? (done.some((n) => pt.items.some((x) => x.n === n)) ? " Sie wird gerade erstellt …" : " Noch ist keine Phase mit Text abgeschlossen.") : "");
    else {
      const ph = st && st.printed && st.printed.length ? " mit " + list(st.printed) : "";
      if (d && d.error) pdf.textContent = "Der Druck ist gescheitert" + (f.status === "ready" ? " – die Schüler:innen sehen noch die bisherige Fassung" + ph : "") + ". Meldung des Druckers: " + f.design.error;
      else if (f.status !== "ready") pdf.textContent = "Die PDF wird gerade erstellt …" + (st && st.err ? " (letzter Versuch: " + st.err + " – Unterricks versucht es erneut)" : "");
      else pdf.textContent = "Für die Schüler:innen sichtbar" + ph + (st && st.at ? " – erstellt am " + fmtStampBerlin(st.at) : "") + "." + (d && d.need ? " Eine neue Fassung wird gerade erstellt." : "");
      if (f.status === "ready") acts.append(h("button", { class: "btn small", type: "button", id: "contents-dl", onclick: (e) => busy(e.currentTarget, async () => {
        try { const r = await tapi("POST", "/api/teacher/files/" + f.id + "/link", { body: {} }); downloadUrl(r.url, f.name); } catch (err) { errToast(err); }
      }) }, "„" + f.name + "“ herunterladen"));
      if (d && d.need && !absent()) rq.add(f);   // ausstehend: druckt die gemeinsame Warteschlange des Tabs
    }
    // die Texte selbst (zum Lesen)
    const open = more.open;
    clear(more);
    more.hidden = !pt;
    if (pt) {
      const heads = new Map(portalPhases(text).map((p) => [p.n, p.label]));
      more.append(h("summary", { text: "Phasentexte lesen (" + pt.items.length + ")" }),
        h("dl", { class: "contents-list" }, pt.items.map((x) => h("div", { class: "contents-item" },
          h("dt", null, h("span", { text: "Phase " + x.n + (x.h ? " – " + x.h : heads.get(x.n) ? " – " + heads.get(x.n).replace(/^\d+\)\s*/, "") : "") }),
            stop && !done.includes(x.n) ? h("span", { class: "badge contents-open", text: "noch offen" }) : null),
          h("dd", null, x.t.split(/\n\s*\n/).map((p) => h("p", { text: p })))))));
      more.open = open;
    }
  }
  // gedruckt bzw. gescheitert (gemeinsame Warteschlange; die Materialliste hat die Datei in st.files schon aktualisiert)
  onLeave(rq.on({ done: (nf) => { const f = fileOf(); if (f && nf && nf.id === f.id) { Object.assign(f, nf); paint(); } }, fail: () => { painted = ""; paint(); } }));
  paint();
  return { el, paint, update(l) { if (!l) return; L().phaseTexts = l.phaseTexts || null; L().contents = l.contents || null; paint(); } };
}
