// papierkorb.js – Seite „Papierkorb“ (#/lk/papierkorb, Nachtrag 74): Was Claude über den Konnektor gelöscht hat (Material, Feibeitsblatt-Entwürfe und
// -Verknüpfungen, Sitzungen, Unterrichtseinheiten), liegt hier TRASH_DAYS Tage. Wiederherstellen mit einem Klick, endgültig löschen einzeln oder alles.
// Dazu Sitzungen, die die Lehrkraft bei einem Ausfall in den Papierkorb gelegt hat (Umbau 3.H4 Teil B). Titel und Orte nur per textContent.
import { h, clear, busy, confirmDialog, pageHead, icon } from "./ui.js";
import { render, onLeave } from "./app.js";
import { tapi, teacherBar, teacherFoot } from "./teacher.js";
import { TRASH_DAYS, TRASH_KIND_LABEL, trashWhere, trashDetails, trashDay } from "./trashlib.js";

export const TRASH_TITLE = "Papierkorb";
export const TRASH_INTRO = "Hier liegt, was Claude über den Konnektor gelöscht hat – Material, Feibeitsblatt-Entwürfe und -Verknüpfungen, Sitzungen und " +
  "Unterrichtseinheiten – und Sitzungen, die Sie bei einem Ausfall in den Papierkorb gelegt haben. Sie können es " + TRASH_DAYS + " Tage lang mit einem Klick wiederherstellen; danach löscht Unterricks es endgültig. " +
  "Was Sie sonst selbst in Unterricks löschen, landet nicht hier – dort fragt vorher ein Dialog nach.";
const SOON_MS = 3 * 86400e3;   // „nur noch … Tage“ hervorheben

/* wohin nach dem Wiederherstellen: Sitzung oder Einheit */
function targetLink(r) {
  const t = (r && r.target) || {};
  if (t.lessonId) return h("a", { href: "#/lk/s/" + t.lessonId, text: "Sitzung öffnen" });
  if (t.unitId) return h("a", { href: "#/lk/u/" + t.unitId, text: "Einheit öffnen" });
  return null;
}

export async function trashPage() {
  const main = h("main", { class: "narrow trashpage" });
  render(teacherBar("settings"), main, teacherFoot());
  const status = h("p", { class: "small", role: "status", id: "trash-status" });
  const list = h("div", { class: "stack", id: "trash-list" }, h("div", { class: "skeleton", text: "Lade …" }));
  const emptyBtn = h("button", { type: "button", class: "btn danger", id: "trash-empty", hidden: true }, icon("trash"), h("span", { text: "Papierkorb leeren" }));
  main.append(pageHead({ crumbs: [["#/lk", "Startseite"], ["#/lk/einstellungen", "Einstellungen"], TRASH_TITLE], title: TRASH_TITLE }),
    h("p", { class: "hint", id: "trash-intro", text: TRASH_INTRO }), status, list, h("div", { class: "row trash-foot" }, emptyBtn));
  let run = 0, left = false;
  onLeave(() => { left = true; run++; });
  status.setAttribute("tabindex", "-1");
  // Fokus, nachdem ein Eintrag verschwunden ist: nächster Eintrag, sonst die Meldung
  const focusRest = () => { const next = list.querySelector("button[data-act='restore']"); (next || status).focus(); };
  const say = (text, kind = "") => { status.textContent = text; status.className = "small" + (kind === "err" ? " err" : kind === "ok" ? " okc" : ""); };

  async function load(focusTo) {
    const my = ++run;
    let r;
    try { r = await tapi("GET", "/api/teacher/trash"); }
    catch (e) { if (my === run && !left) clear(list).append(h("p", { class: "err", text: e.message })); return; }
    if (my !== run || left) return;
    const items = (Array.isArray(r.items) ? r.items : []).filter((t) => !t.expired), courses = r.courses || {};
    emptyBtn.hidden = !items.length;
    if (!items.length) { clear(list).append(h("p", { class: "empty", id: "trash-none", text: "Der Papierkorb ist leer." })); if (focusTo) focusTo(); return; }
    clear(list).append(h("ul", { class: "trashlist", "aria-label": "Einträge im Papierkorb" }, items.map((t) => itemEl(t, (k) => courses[k] || ""))));
    if (focusTo) focusTo();
  }

  function itemEl(t, courseLabel) {
    const det = trashDetails(t), where = trashWhere(t, courseLabel), soon = t.until - Date.now() < SOON_MS;
    const restore = h("button", { type: "button", class: "btn small primary", dataset: { act: "restore" } }, "Wiederherstellen");
    const drop = h("button", { type: "button", class: "btn small ghost danger", dataset: { act: "drop" } }, "Endgültig löschen");
    const hid = "tr-" + t.id;
    const li = h("li", { class: "card trashitem", dataset: { id: t.id, kind: t.kind } },
      h("div", { class: "trashitem-head" }, h("span", { class: "trashkind", text: TRASH_KIND_LABEL[t.kind] || "Eintrag" }), h("h2", { id: hid, class: "trashitem-title", text: t.title })),
      where ? h("p", { class: "small trashitem-where", text: where }) : null,
      det ? h("p", { class: "small muted", text: det.charAt(0).toUpperCase() + det.slice(1) + "." }) : null,
      h("p", { class: "small" + (soon ? " warnc" : " muted") }, "Gelöscht am " + trashDay(t.deletedAt) + (t.by === "lehrkraft" ? " von Ihnen (Ausfall) · wieder" : " von Claude · wieder") + "herstellbar bis " + trashDay(t.until)),
      h("div", { class: "row" }, restore, drop));
    restore.setAttribute("aria-describedby", hid); drop.setAttribute("aria-describedby", hid);
    restore.addEventListener("click", () => busy(restore, async () => {
      say("");
      try {
        const r = await tapi("POST", "/api/teacher/trash/" + t.id + "/restore", { body: {} });
        await load();
        if (left) return;
        clear(status).append(TRASH_KIND_LABEL[t.kind] + " „" + t.title + "“ ist wiederhergestellt." + (r.notes && r.notes.length ? " " + r.notes.join(" ") : "") + " ");
        const a = targetLink(r); if (a) status.append(a);
        status.className = "small okc";
        (a || status).focus();   // der Knopf ist mit seinem Eintrag verschwunden
      } catch (e) { say(e.message, "err"); }
    }));
    drop.addEventListener("click", async () => {
      const ok = await confirmDialog("Endgültig löschen?", TRASH_KIND_LABEL[t.kind] + " „" + t.title + "“ wird endgültig gelöscht" +
        (t.kind === "lesson" || t.kind === "unit" ? " – mit allen Dateien und Planungen" : "") + ". Das lässt sich nicht rückgängig machen.", "Endgültig löschen", true);
      if (!ok || left) return;
      await busy(drop, async () => {
        try {
          await tapi("DELETE", "/api/teacher/trash/" + t.id);
          say("„" + t.title + "“ ist endgültig gelöscht.", "ok");
          await load(focusRest);
        } catch (e) { say(e.message, "err"); }
      });
    });
    return li;
  }

  emptyBtn.addEventListener("click", async () => {
    const n = list.querySelectorAll(".trashitem").length;
    const ok = await confirmDialog("Papierkorb leeren?", (n === 1 ? "Der Eintrag wird" : "Alle " + n + " Einträge werden") +
      " endgültig gelöscht – mit allen Dateien und Planungen darin. Das lässt sich nicht rückgängig machen.", "Papierkorb leeren", true);
    if (!ok || left) return;
    await busy(emptyBtn, async () => {
      try {
        // in Runden: der Server löscht je Aufruf nur einen Teil der Dateien (Free-Plan)
        for (let i = 0; i < 40; i++) {
          const r = await tapi("DELETE", "/api/teacher/trash");
          if (left) return;
          if (!r.pending) break;
          say("Wird geleert … (" + r.pending + " Einträge übrig)");
        }
        say("Der Papierkorb ist leer.", "ok");
        await load(focusRest);
      } catch (e) { say(e.message, "err"); await load(); }
    });
  });
  await load();
}
