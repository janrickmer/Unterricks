// meinedaten.js – „Meine Daten auf diesem Gerät“ (#/schueler/daten, Paket 4.H7, E54): was beim Server und im Browser liegt, und ein Knopf zum Löschen.
// Ist das Gerät noch unbekannt, legt die Seite keins an (deshalb api() mit dem vorhandenen Token statt sapi()).
import { h, clear, api, store, confirmDialog, errToast, pageHead, fmtTime } from "./ui.js";
import { subjectName, classShort, fmtDay } from "./shared.js";

export const NOTHING = "Zu diesem Gerät ist nichts gespeichert.";
export const DELETE_ASK = "Gelöscht werden deine freigegebenen Argumentationswippen, deine geöffneten Sitzungen und die Kennung dieses Geräts, dazu deine Einträge in diesem Browser. " +
  "In Sicherungen, im Papierkorb deiner Lehrkraft und in Zählern gegen Missbrauch kann die Kennung noch stehen, bis deren Frist abläuft.";
const IN_BROWSER = "Nur in diesem Browser liegen: der Schlüssel, an dem Unterricks dein Gerät erkennt, deine Zustimmung zu den KI-Hilfen, ob du schon abgestimmt hast, deine eigenen Einträge, " +
  "deine Argumentationswippen, der Zwischenstand im Escape-Room, die Haken an erledigten Stationen und dein gewähltes Fallbeispiel.";
// Einträge der Schüler:innen im Browser; alles andere (Anmeldung der Lehrkraft u. a.) bleibt
const STUDENT_KEYS = ["u.stoken", "u.sl.", "u.esc.", "u.wippe.", "u.poll.", "u.collect.", "u.kihelp."];
export function forgetLocal(storage = localStorage) {
  const keys = [];
  for (let i = 0; i < storage.length; i++) keys.push(storage.key(i));
  // u.dev braucht auch die Anmeldung der Lehrkraft: bleibt, solange sie auf diesem Gerät angemeldet ist
  const all = storage.getItem("u.ttoken") ? STUDENT_KEYS : [...STUDENT_KEYS, "u.dev"];
  for (const k of keys) if (all.some((p) => (p.endsWith(".") ? k.startsWith(p) : k === p || k.startsWith(p + ".")))) storage.removeItem(k);
}

export async function myDataPage(app) {
  const main = h("main", { class: "narrow", "data-settle": "" });
  app.render(app.studentBar(), main, app.footer());
  const head = () => pageHead({ crumbs: [["#/schueler", "Meine Sitzungen"], "Meine Daten"], title: "Meine Daten auf diesem Gerät" });
  // Server kennt das Gerät nicht (mehr): im Browser kann trotzdem noch etwas liegen
  const empty = (text, local = true) => clear(main).append(head(), h("div", { class: "card" }, h("p", { role: "status", text }),
    local ? [h("p", { class: "small", text: IN_BROWSER }), h("button", { class: "btn danger", type: "button", onclick: async () => {
      if (!(await confirmDialog("Einträge im Browser löschen?", "Gelöscht werden deine Einträge in diesem Browser.", "Einträge löschen", true))) return;
      forgetLocal(); empty("Die Einträge in diesem Browser wurden gelöscht.", false);
    } }, "Einträge in diesem Browser löschen")] : null));
  const token = store.get("u.stoken");
  if (!token) return empty(NOTHING);
  let d;
  try { d = await api("GET", "/api/student/me/data", { token }); }
  catch (e) { return e && e.status === 401 ? empty(NOTHING) : clear(main).append(head(), h("p", { class: "err", role: "alert", text: e.message })); }
  const list = (items, none) => (items.length ? h("ul", null, items.map((x) => h("li", { text: x }))) : h("p", { class: "muted", text: none }));
  const del = h("button", { class: "btn danger", type: "button", onclick: async () => {
    if (!(await confirmDialog("Meine Daten löschen?", DELETE_ASK, "Meine Daten löschen", true))) return;
    try { await api("DELETE", "/api/student/me", { token }); } catch (e) { if (!e || e.status !== 401) return errToast(e); }
    forgetLocal();
    empty("Deine Daten wurden gelöscht.", false);
  } }, "Meine Daten löschen");
  clear(main).append(head(),
    h("div", { class: "card" }, h("h2", { text: "Beim Server gespeichert" }),
      h("p", { text: "Klasse und Fach: " + (d.profile.klass && d.profile.subject ? classShort(d.profile.klass) + ", " + subjectName(d.profile.subject) : "noch nicht gewählt") }),
      h("p", { text: "Zuletzt benutzt: " + fmtTime(d.lastSeen) }),
      h("h3", { text: "Geöffnete Sitzungen" }), list(d.lessons.map((l) => l.title + (l.date ? " (" + fmtDay(l.date) + ")" : "")), "Keine."),
      h("h3", { text: "Freigegebene Argumentationswippen" }), list(d.shares.map((x) => x.q + " – Kürzel " + x.code + " (" + x.title + ")"), "Keine.")),
    h("div", { class: "card" }, h("h2", { text: "In diesem Browser" }), h("p", { text: IN_BROWSER })),
    h("div", { class: "row" }, del));
}
