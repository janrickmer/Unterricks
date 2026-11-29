// colleaguelink.js – Knopf „Per Link mit Kolleg:in teilen“ neben den ZIP-Knöpfen jeder Sitzung („Alle Unterlagen dieser Sitzung“) und jeder Unterrichtseinheit
// („Mit Kolleg:innen teilen“) – Nachtrag 51, Wunsch der Lehrkraft vom 29.11.2026. Der Dialog fragt zuerst nach dem Namen der Kollegin bzw. des Kollegen
// (jeder Link gehört zu genau einer Person), listet die Links dieser Sitzung bzw. Einheit mit „Link kopieren“ und „Deaktivieren“. Was der Link zeigt:
// colleague.js (Server: worker/colleagues.js). Auf der Seite einer Lerngruppe (Nachtrag 57) fragt der Dialog zuerst, welche Einheit geteilt wird. Nur textContent/DOM-APIs.
import { h, clear, icon, modal, busy, copyText, confirmDialog, errToast } from "./ui.js";
import { tapi } from "./teacher.js";
import { fmtStampBerlin } from "./shared.js";

export const COLLEAGUE_BUTTON = "Per Link mit Kolleg:in teilen";
export const COLLEAGUE_WHAT = {
  lesson: "Der Link zeigt diese Sitzung nur zum Ansehen: Schulportal-Eintrag bzw. Verlaufsplan, Zusammenfassung, Kurzplan, Hausaufgabe und die Dateien für die Lehrkraft zum Herunterladen – immer im aktuellen Stand.",
  unit: "Der Link zeigt diese Unterrichtseinheit nur zum Ansehen: das Leupold-Schema und alle Sitzungen mit Schulportal-Eintrag bzw. Verlaufsplan, Zusammenfassung, Kurzplan, Hausaufgabe und den Dateien für die Lehrkraft – immer im aktuellen Stand, auch Sitzungen, die Sie später planen.",
};
export const COLLEAGUE_NEVER = "Nie zu sehen: Ihre Ideen, der Planungsverlauf, Sitzungs- und Feibeitsblatt-Codes und Abgaben. Jeder Link gehört zu genau einer Person; deaktivieren Sie ihn, führt er sofort ins Leere.";
const NAME_MAX = 80;

/* {scope: "lesson"|"unit", id (Kennung bzw. Funktion), choices?} → Knopf. choices (Seite einer Lerngruppe, Nachtrag 57) = [{id, label}] der Einheiten: Der Dialog
   fragt dann zuerst, welche geteilt wird (vorausgewählt id); Links und neue Links gelten für die gewählte Einheit. */
export function colleagueLinkButton({ scope, id, choices = null }) {
  const btn = h("button", { class: "btn", type: "button", dataset: { k: "colleague-link" } }, icon("link"), COLLEAGUE_BUTTON);
  btn.addEventListener("click", () => openDialog(scope, typeof id === "function" ? id() : id, btn, Array.isArray(choices) && choices.length ? choices : null));
  return btn;
}

function openDialog(scope, id0, opener, choices = null) {
  let links = null, run = 0, id = id0;
  const list = h("div", { class: "kl-links" }, h("p", { class: "muted small", text: "Lade die Links …" }));
  const status = h("p", { class: "small kl-status", role: "status" });
  const name = h("input", { type: "text", id: "kl-name", maxlength: String(NAME_MAX), autocomplete: "off", "aria-describedby": "kl-name-h",
    onkeydown: (e) => { if (e.key === "Enter") { e.preventDefault(); make(); } } });
  const create = h("button", { class: "btn primary", type: "button", id: "kl-create", onclick: () => make() }, icon("plus"), "Link erstellen und kopieren");
  const form = h("div", { class: "kl-form" },
    h("div", { class: "field" }, h("label", { for: "kl-name" }, "Name der Kollegin bzw. des Kollegen"), name,
      h("p", { class: "hint", id: "kl-name-h", text: "Der Link gehört dann nur dieser Person – so wissen Sie später, wem Sie welchen Link gegeben haben." })),
    h("div", { class: "row" }, create));
  const say = (t) => { status.textContent = ""; setTimeout(() => { if (status.isConnected) status.textContent = t; }, 60); };
  async function copyLink(l) {
    if (!l.url) { say("Dieser Link lässt sich nicht mehr kopieren – bitte deaktivieren und neu erstellen."); return; }
    say((await copyText(l.url)) ? "Der Link für " + l.name + " ist kopiert." : "Kopieren hat nicht geklappt – bitte den Link markieren und selbst kopieren: " + l.url);
  }
  function paint(focusId = null) {
    clear(list);
    if (!links.length) { list.append(h("p", { class: "muted small", text: "Noch keine Links." })); return; }
    list.append(h("ul", { class: "kl-linklist" }, links.map((l) => {
      const cp = h("button", { class: "btn small", type: "button", dataset: { k: "copy:" + l.id }, "aria-label": "Link für " + l.name + " kopieren", onclick: () => copyLink(l) }, icon("copy"), "Link kopieren");
      const off = h("button", { class: "btn small ghost danger", type: "button", dataset: { k: "off:" + l.id }, "aria-label": "Link für " + l.name + " deaktivieren", onclick: (e) => remove(l, e.currentTarget) }, icon("trash"), "Deaktivieren");
      const meta = "erstellt am " + fmtStampBerlin(l.createdAt) + (l.lastUsed ? " · zuletzt geöffnet am " + fmtStampBerlin(l.lastUsed) : " · noch nicht geöffnet");
      return h("li", { class: "kl-link", dataset: { link: l.id } }, h("div", { class: "main" }, h("strong", { class: "kl-who", text: l.name }), h("span", { class: "small muted", text: meta }),
        l.url ? h("input", { class: "kl-url", type: "text", readonly: "", value: l.url, "aria-label": "Link für " + l.name, onfocus: (e) => e.currentTarget.select() }) : null),
        h("div", { class: "acts" }, cp, off));
    })));
    if (focusId) { const b = list.querySelector('[data-k="copy:' + focusId + '"]'); if (b) b.focus(); }
  }
  async function load() {
    const mine = ++run;
    try { const r = await tapi("GET", "/api/teacher/colleague-links?scope=" + scope + "&id=" + id); if (mine !== run) return; links = r.links || []; paint(); }
    catch (e) { if (mine !== run) return; clear(list).append(h("p", { class: "err small", text: "Die Links ließen sich nicht laden: " + (e.message || e) })); }
  }
  async function make() {
    const n = name.value.replace(/\s+/g, " ").trim();
    if (!n) { say("Bitte geben Sie zuerst den Namen der Kollegin bzw. des Kollegen ein."); name.focus(); return; }
    await busy(create, async () => {
      try {
        const forId = id, r = await tapi("POST", "/api/teacher/colleague-links", { body: { scope, id: forId, name: n } });
        name.value = "";
        if (forId === id) { links = [...(links || []), r.link]; paint(r.link.id); }   // inzwischen eine andere Einheit gewählt: deren Liste bleibt
        await copyLink(r.link);
      } catch (e) { errToast(e); }
    }, "Erstelle …");
  }
  async function remove(l, btn) {
    if (!(await confirmDialog("Link deaktivieren?", "Der Link für " + l.name + " funktioniert danach nicht mehr – auch nicht, wenn er schon weitergegeben wurde. Einen neuen Link können Sie jederzeit erstellen.", "Deaktivieren", true))) return;
    await busy(btn, async () => {
      try { await tapi("DELETE", "/api/teacher/colleague-links/" + l.id); links = links.filter((x) => x.id !== l.id); paint(); say("Der Link für " + l.name + " ist deaktiviert."); name.focus(); }
      catch (e) { errToast(e); }
    }, "Deaktiviere …");
  }
  // Seite einer Lerngruppe (Nachtrag 57): erst die Einheit wählen – die Liste darunter zeigt die Links dieser Einheit
  const pick = choices ? h("fieldset", { class: "kl-pick" }, h("legend", { text: "Welche Unterrichtseinheit möchten Sie teilen?" }),
    ...choices.map((c) => h("label", { class: "checkrow" }, h("input", { type: "radio", name: "kl-unit", value: c.id, checked: c.id === id ? true : null,
      onchange: (e) => { if (!e.currentTarget.checked || id === c.id) return; id = c.id; links = null; clear(list).append(h("p", { class: "muted small", text: "Lade die Links …" })); say(""); load(); } }), h("span", { text: c.label })))) : null;
  modal({ title: COLLEAGUE_BUTTON, wide: true, body: (el) => el.append(...[
    pick, h("p", { class: "small", text: COLLEAGUE_WHAT[scope] || "" }), h("p", { class: "small muted", text: COLLEAGUE_NEVER }),
    form, status, h("h3", { class: "kl-h3", text: "Bisher erstellte Links" + (choices ? " zu dieser Einheit" : "") }), list].filter(Boolean)),
  actions: [{ label: "Fertig" }], onClose: () => { run++; } });
  load();
}
