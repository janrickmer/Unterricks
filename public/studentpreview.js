// studentpreview.js – „Schüleransicht ausprobieren“ (Umbau 4.H3, E58): #/lk/schueler/<Sitzung>[/<Stand>]. Die Seite selbst ist studentRoom (app.js) –
// hier nur, womit sie in der Vorschau arbeitet: Anfragen gehen an die Routen der Lehrkraft, Eingaben bleiben im Arbeitsspeicher, gesendet wird nichts.
import { h, store, api } from "./ui.js";
import { fmtDayBerlin, fmtClockBerlin } from "./shared.js";

export const PREVIEW_TITLE = "Vorschau: So sehen Schüler:innen diese Sitzung";
export const PREVIEW_STANDS = [["beginn", "Zu Beginn"], ["danach", "Nach der Stunde"], ["naechste", "Ab der nächsten Stunde"]];
export const PREVIEW_NOT_SENT = "In der Vorschau wird nichts gesendet.";
export const PREVIEW_LIVE = "Die Präsentation läuft gerade. Live sehen Schüler:innen hier die Folie.";

const route = (id, stand) => "#/lk/schueler/" + id + (stand === "beginn" ? "" : "/" + stand);
// die Adressen der Schüler:innen, die nur lesen → die Route der Lehrkraft; alles andere wird nicht gesendet
const MAP = [
  ["GET", /^\/api\/student\/lessons\/([a-f0-9]{16})$/, (id, stand) => "lessons/" + id + "/student-view?stand=" + stand],
  ["POST", /^\/api\/student\/files\/([a-f0-9]{16})\/link$/, (id) => "files/" + id + "/student-link"],
  ["POST", /^\/api\/student\/lessons\/([a-f0-9]{16})\/presentation-link$/, (id) => "lessons/" + id + "/student-presentation-link"],
  ["POST", /^\/api\/student\/lessons\/([a-f0-9]{16})\/presentation-slides$/, (id) => "lessons/" + id + "/student-presentation-slides"],
];
/* wann der gezeigte Stand bei den Schüler:innen wirklich gilt (from vom Server; null = dafür fehlt noch eine Angabe) */
export function previewSince(stand, from) {
  if (stand === "beginn") return "";
  if (from) return "Für Schüler:innen gilt das ab " + fmtDayBerlin(from) + ", " + fmtClockBerlin(from) + " Uhr.";
  return stand === "danach" ? "Für Schüler:innen gilt das erst, wenn Datum, Beginn und Dauer eingetragen sind." : "Für Schüler:innen gilt das erst, wenn es eine nächste Sitzung dieser Lerngruppe gibt.";
}

export function previewIo(lessonId, stand) {
  const mem = new Map();
  return {
    preview: { stand },
    liveText: PREVIEW_LIVE,
    // wie store (ui.js), aber nur für diese Seite
    store: { get: (k) => (mem.has(k) ? mem.get(k) : null), set: (k, v) => mem.set(k, String(v)), del: (k) => mem.delete(k) },
    sapi: async (method, path, o = {}) => {
      for (const [m, re, to] of MAP) {
        const x = m === method && re.exec(path);
        if (x) return api(method, "/api/teacher/" + to(x[1], stand), { ...o, token: store.get("u.ttoken") });
      }
      throw new Error(PREVIEW_NOT_SENT);
    },
    authFailed: (e) => { if (!e || e.status !== 401) return false; location.hash = "#/lehrkraft"; return true; },
    lessonHref: (id) => route(id, stand),
    escapeHref: "#/lk/escape/" + lessonId,
    back: ["#/lk/s/" + lessonId, "Zur Sitzung"],
  };
}

/* Kopfzeile der Vorschau (bleibt beim Scrollen stehen): Titel, die drei Stände, „Zur Sitzung“; darunter, ab wann der Stand gilt */
let focusStand = null;
export function previewBar(lessonId, stand) {
  const since = h("p", { class: "preview-since" });
  const buttons = PREVIEW_STANDS.map(([id, label]) => h("button", { class: "btn small", type: "button", "aria-pressed": String(id === stand), dataset: { stand: id },
    onclick: () => { if (id !== stand) { focusStand = id; location.replace(route(lessonId, id)); } } }, label));
  const el = h("header", { class: "previewbar" },
    h("div", { class: "inner" }, h("strong", { class: "preview-title", text: PREVIEW_TITLE }),
      h("div", { class: "preview-stands", role: "group", "aria-label": "Stand der Vorschau" }, buttons),
      h("a", { class: "btn small ghost", href: "#/lk/s/" + lessonId }, "Zur Sitzung")),
    since);
  if (focusStand === stand) queueMicrotask(() => { const b = el.querySelector('[data-stand="' + stand + '"]'); if (b) b.focus({ preventScroll: true }); });
  focusStand = null;
  return { el, set(from) { since.textContent = previewSince(stand, from); since.hidden = !since.textContent; } };
}
