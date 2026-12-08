// fbrevise.js – Seite „Checkliste und Musterlösungen mit Claude“ (#/lk/feibeitsblatt/<Code>, Nachtrag 67). Ablauf in fbrevise-lib.js:
// 1. mit Feibeitsblatt verbinden (gespeicherte Verbindung oder Türcode + Passwort), Blatt, Checkliste und Lösungsteil lesen;
// 2. „Mit Claude schreiben“: Schnappschuss als Überarbeitung in Unterricks ablegen, Prompt kopieren, in claude.ai mit dem Connector „Unterricks“ einfügen;
// 3. zurück auf dieser Seite (sie sieht beim Zurückkehren nach): Claudes Vorschlag prüfen, ändern und bestätigen → PUT …/checklist und …/solution des Feibeitsblatts
//    mit ai: true, by: "claude". Die KI des Feibeitsblatts kommt hier nicht vor (Notlösung bleibt im Feibeitsblatt selbst).
// Inhalte des Blattes und von Claude nur per textContent bzw. value – nie innerHTML.
import { h, clear, toast, errToast, busy, confirmDialog, pageHead, stateLine, icon } from "./ui.js";
import { render, onLeave } from "./app.js";
import { T, tapi, teacherBar, teacherFoot, fbAutoConnect, fbUnlock, fbStore, askTeacherPassword } from "./teacher.js";
import { formatCode, normalizeCode, isValidCode, FB_CHECK, fbGrade } from "./shared.js";
import { revSnapshot, revPrompt, revGradeLabel, REV, revNeedsPoints, REV_TYPE_NAME } from "./fbrevise-lib.js";
import { checklistFields, solutionFields, fbTaskList } from "./fbcheck.js";
import { claudeHandoff } from "./claude.js";
import { EDIT_TITLE, EDIT_INTRO, editSections, editDoneNotice, fbEditHref } from "./fbedit.js";

export const REV_TITLE = "Checkliste und Musterlösungen mit Claude";
export const REV_INTRO = "Claude schreibt zu Ihrem Feibeitsblatt eine konkrete Checkliste – die Grundlage des KI-Feedbacks (ohne bestätigte Checkliste gibt es zu Text- und " +
  "Tabellenaufgaben keines) – und den Lösungsteil (Musterlösungen, Informationen zur Sachlage, Fachbegriffe) für die Lösungs-PDF der Schüler:innen. Sie prüfen alles hier und " +
  "bestätigen es; erst dann gilt es im Feibeitsblatt.";
const errText = (e) => String((e && e.message) || e || "unbekannter Fehler").replace(/[.\s]+$/, "");

// mode „edit“ (Nachtrag 71, #/lk/feibeitsblatt/<Code>/aendern): das Blatt selbst mit Claude ändern – Abschnitte in fbedit.js
export async function fbRevisePage(rawCode, mode = "check") {
  const code = normalizeCode(String(rawCode || "")), edit = mode === "edit", TITLE = edit ? EDIT_TITLE : REV_TITLE;
  const main = h("main", { class: "narrow fbrev" + (edit ? " fbedit" : "") });
  render(teacherBar(null), main, teacherFoot());
  const head = pageHead({ fach: null, crumbs: [["#/lk", "Startseite"], TITLE], title: TITLE, sub: isValidCode(code) ? "Feibeitsblatt " + formatCode(code) : "" });
  const body = h("div", { class: "stack" });
  main.append(head, body);
  if (!isValidCode(code)) { body.append(h("p", { class: "err", text: "Das ist kein gültiger Feibeitsblatt-Code (6 Zeichen, z. B. AEH-4VY)." })); return; }
  let run = 0, left = false;
  onLeave(() => { left = true; run++; });
  const fb = T.fb;
  // Zustand der Seite
  const S = { sheet: null, ck: null, sol: null, rev: null, klassGrade: null, klassTitle: null, waiting: false };

  /* ---------- Verbindung ---------- */
  const status = h("p", { class: "small", role: "status" });
  async function start() {
    const my = ++run;
    clear(body).append(status);
    stateLine(status, "Verbinde mit Feibeitsblatt …");
    await fbAutoConnect(T.fbLink.state === "error");
    if (my !== run || left) return;
    if (!fb.connected) { clear(body).append(...connectUi(T.fbLink)); return; }
    await load(my);
  }
  function connectUi(lk) {
    const out = [h("p", { class: "small", text: edit ? EDIT_INTRO : REV_INTRO }), h("div", { class: "notice", text: "Zum Lesen des Blattes und zum " + (edit ? "Veröffentlichen" : "Bestätigen") + " braucht diese Seite Ihre Verbindung zu Feibeitsblatt." })];
    if (lk.state === "locked") {
      const upw = h("input", { type: "password", autocomplete: "current-password", "aria-label": "Ihr Unterricks-Passwort", placeholder: "Unterricks-Passwort" });
      const ubtn = h("button", { class: "btn primary", type: "submit" }, "Entsperren"), umsg = h("p", { class: "err", role: "alert" });
      out.push(h("p", { class: "small", text: "Ihre Feibeitsblatt-Verbindung ist verschlüsselt in Ihrem Benutzerkonto gespeichert. Entsperren Sie sie auf diesem Gerät einmal mit Ihrem Unterricks-Passwort." }),
        h("form", { class: "row", onsubmit: (e) => { e.preventDefault(); umsg.textContent = ""; busy(ubtn, async () => {
          try { await fbUnlock(upw.value); } catch (err) { umsg.textContent = err.message; return; }
          await fbAutoConnect(true); start();
        }, "Entsperre …"); } }, h("div", { class: "grow" }, upw), ubtn), umsg);
      return out;
    }
    const door = h("input", { inputmode: "numeric", autocomplete: "off", placeholder: "Türcode", "aria-label": "Türcode des Feibeitsblatts", style: { maxWidth: "9rem" } });
    const pw = h("input", { type: "password", autocomplete: "off", placeholder: "Feibeitsblatt-Passwort", "aria-label": "Feibeitsblatt-Passwort" });
    const btn = h("button", { class: "btn primary", type: "submit" }, "Verbinden");
    const save = h("input", { type: "checkbox", checked: true });
    if (lk.state === "invalid") out.push(h("div", { class: "notice warn", text: "Die gespeicherte Feibeitsblatt-Verbindung gilt nicht mehr – bitte verbinden Sie sich neu." }));
    if (lk.state === "error") out.push(h("div", { class: "notice warn", text: "Die gespeicherte Verbindung ließ sich gerade nicht herstellen: " + (lk.msg || "") }));
    out.push(h("form", { class: "stack", onsubmit: (e) => { e.preventDefault(); busy(btn, async () => {
      try {
        await fb.connect(door.value, pw.value);
        if (save.checked) { try { await fbStore(() => askTeacherPassword("Zum Verschlüsseln der Feibeitsblatt-Verbindung braucht dieses Gerät einmal Ihr Unterricks-Passwort.")); } catch (err) { errToast(err); } }
        start();
      } catch (err) { errToast(err); }
    }, "Verbinde …"); } },
      h("div", { class: "row" }, door, h("div", { class: "grow" }, pw), btn),
      h("label", { class: "checkrow small" }, save, h("span", { text: "Verbindung verschlüsselt in meinem Benutzerkonto speichern" }))));
    return out;
  }

  /* ---------- Laden ---------- */
  async function load(my) {
    stateLine(status, "Lade das Feibeitsblatt …");
    try {
      const [sh, ck, so, rv] = await Promise.all([fb.getSheet(code), fb.checklistGet(code), fb.solutionGet(code).catch((e) => { if (e && e.status === 404) return { solution: null, old: true }; throw e; }),
        tapi("GET", "/api/teacher/fb-revisions/code/" + code + "?mode=" + (edit ? "edit" : "check"))]);
      if (my !== run || left) return;
      S.sheet = sh.sheet; S.ck = ck.checklist || null; S.sol = so.solution || null; S.solOld = !!so.old;
      S.rev = rv.revision; S.klassGrade = fbGrade(rv.grade); S.klassTitle = rv.title; S.waiting = !!(S.rev && S.rev.status === "open");
      paint();
    } catch (e) {
      if (my !== run || left) return;
      clear(body).append(h("p", { class: "err", role: "alert", text: (e && e.status === 404 ? "Dieses Feibeitsblatt gibt es nicht (mehr) – vielleicht wurde es gelöscht." : "Das Feibeitsblatt ließ sich gerade nicht laden: " + errText(e) + ".") }),
        h("button", { class: "btn", type: "button", onclick: () => start() }, "Erneut versuchen"));
    }
  }
  // beim Zurückkehren aus claude.ai: nachsehen, ob Claude gespeichert hat (nur solange auf einen Vorschlag gewartet wird)
  const recheck = () => { if (!left && S.waiting && document.visibilityState === "visible") refreshRevision(); };
  document.addEventListener("visibilitychange", recheck); window.addEventListener("focus", recheck);
  onLeave(() => { document.removeEventListener("visibilitychange", recheck); window.removeEventListener("focus", recheck); });
  let refreshing = false;
  async function refreshRevision(manual = false) {
    if (refreshing || !S.rev) return;
    refreshing = true;
    const my = run;
    try {
      const r = await tapi("GET", "/api/teacher/fb-revisions/" + S.rev.id);
      if (my !== run || left) return;
      const was = S.rev.status;
      S.rev = r.revision;
      if (S.rev.status === "proposed" && (was !== "proposed" || manual)) {
        S.waiting = false; paint(true);
        toast(edit ? "Claude hat eine neue Fassung vorgeschlagen – bitte prüfen und veröffentlichen." : "Claude hat Checkliste und Lösungsteil vorgeschlagen – bitte prüfen und bestätigen.", "ok", 6000);
      }
      else if (manual) toast("Claude hat noch nichts gespeichert.", "", 4000);
    } catch (e) { if (manual) errToast(e); }
    finally { refreshing = false; }
  }

  /* ---------- Anzeige ---------- */
  const tasksOf = () => (S.sheet.tasks || []).map((t) => ({ type: String((t && t.answer && t.answer.type) || "text"), text: String((t && t.text) || "") }));
  function stateBox() {
    const fin = S.ck && S.ck.final, sfin = S.sol && S.sol.final;
    const by = (x) => (x && x.ai === true ? (x.by === "claude" ? " (aus einem Vorschlag von Claude)" : " (aus einem Vorschlag der KI des Feibeitsblatts)") : x ? " (von Ihnen geschrieben)" : "");
    const tasks = tasksOf(), open = tasks.map((t, i) => (revNeedsPoints(t.type) && !(fin && (fin.tasks || []).some((x) => x.n === i + 1 && (x.points || []).length)) ? i + 1 : 0)).filter(Boolean);
    return h("section", { class: "card fbrev-state", "aria-labelledby": "fbrev-state-h" }, h("h2", { id: "fbrev-state-h", text: "„" + S.sheet.title + "“ (" + formatCode(code) + ")" }),
      h("ul", { class: "small" },
        h("li", { text: tasks.length + (tasks.length === 1 ? " Aufgabe: " : " Aufgaben: ") + tasks.map((t, i) => (i + 1) + " " + REV_TYPE_NAME[t.type]).join(", ") }),
        h("li", { text: fin ? "Bestätigte Checkliste" + by(fin) + (open.length ? " – zu " + fbTaskList(open) + " ohne Punkte (dort kein KI-Feedback)" : "") + "." : "Noch keine bestätigte Checkliste – zu Text- und Tabellenaufgaben gibt es noch kein KI-Feedback." }),
        h("li", { text: S.solOld ? "Ihr Feibeitsblatt kennt den Lösungsteil noch nicht (ältere Version)." : sfin ? "Bestätigter Lösungsteil" + by(sfin) + "." : "Noch kein bestätigter Lösungsteil." })));
  }
  function paint(focusReview = false) {
    if (edit) {
      clear(body).append(h("p", { class: "small", text: EDIT_INTRO }), stateBox(), ...editSections(editCtx),
        h("p", { class: "small" }, "Nur Checkliste und Musterlösungen schreiben lassen: ", h("a", { href: "#/lk/feibeitsblatt/" + code }, REV_TITLE)));
      if (focusReview) setTimeout(() => { const hd = body.querySelector("#fbedit-review-h"); if (hd && hd.isConnected) hd.focus(); }, 0);
      return;
    }
    clear(body).append(h("p", { class: "small", text: REV_INTRO }), stateBox());
    if (S.rev && S.rev.status === "proposed" && S.rev.result) body.append(reviewSection(focusReview));
    body.append(askSection(),
      h("p", { class: "small" }, "Das Blatt selbst ändern (Aufgaben, Material, Antwortart, Infokästen …): ", h("a", { href: fbEditHref(code), id: "fbrev-edit-link" }, EDIT_TITLE)));
  }
  // Nachtrag 71: Zugriff der Abschnitte aus fbedit.js auf den Zustand dieser Seite
  const editCtx = { code, fb, S, paint: (f) => paint(f), reload: () => start(), live: () => !left, refreshRevision: (m) => refreshRevision(m),
    done: async (out) => {
      S.rev = null; S.waiting = false;
      try {
        const [sh, ck, so] = await Promise.all([fb.getSheet(code), fb.checklistGet(code), S.solOld ? Promise.resolve({ solution: null }) : fb.solutionGet(code)]);
        S.sheet = sh.sheet; S.ck = ck.checklist || null; S.sol = so.solution || null;
      } catch {}
      if (left) return;
      paint();
      const n = editDoneNotice(out);
      body.insertBefore(n, body.firstChild); n.focus();
    } };

  /* „Mit Claude schreiben“: Jahrgangsstufe, Wunsch, Prompt */
  function askSection() {
    const fin = S.ck && S.ck.final;
    const g0 = fbGrade(fin && fin.grade) || fbGrade(S.ck && S.ck.draft && S.ck.draft.grade) || S.klassGrade;
    const grade = h("select", { id: "fbrev-grade" }, h("option", { value: "", text: "Bitte wählen …" }),
      Array.from({ length: FB_CHECK.gradeMax - FB_CHECK.gradeMin + 1 }, (_, k) => FB_CHECK.gradeMin + k).map((g) => h("option", { value: String(g), selected: g === g0 ? true : null, text: revGradeLabel(g) })));
    const wish = h("textarea", { id: "fbrev-wish", rows: "3", maxlength: String(REV.wish), placeholder: "z. B. „Die Punkte zu Aufgabe 2 sollen die drei Gewaltenteilungs-Ebenen nennen.“" });
    const err = h("p", { class: "err", role: "alert" });
    const btn = h("button", { class: "btn primary", type: "button", id: "fbrev-go" }, "Mit Claude schreiben");
    const waiting = S.rev && S.rev.status === "open";
    btn.addEventListener("click", () => busy(btn, async () => {
      err.textContent = "";
      const g = fbGrade(Number(grade.value));
      if (!g) { err.textContent = "Bitte wählen Sie die Jahrgangsstufe der Lerngruppe – Claude schreibt danach altersgemäß."; grade.focus(); return; }
      let rev;
      try {
        const data = revSnapshot({ ...S.sheet, code }, S.ck, S.sol, g);
        if (!data) throw new Error("Das Blatt hat keine Aufgaben");
        data.wish = wish.value;
        rev = (await tapi("POST", "/api/teacher/fb-revisions", { body: { data } })).revision;
      } catch (e) { err.textContent = "Die Überarbeitung ließ sich nicht anlegen: " + errText(e) + "."; return; }
      S.rev = rev; S.waiting = true;
      claudeHandoff({ title: REV_TITLE, intro: "Claude liest „" + S.sheet.title + "“ über den Connector, schreibt eine konkrete Checkliste und den Lösungsteil und speichert sie in Unterricks. " +
        "Danach prüfen und bestätigen Sie alles auf dieser Seite.", prompt: () => revPrompt(rev.id, rev.data),
        after: "Wenn Claude gespeichert hat, kommen Sie auf diese Seite zurück – sie zeigt Claudes Vorschlag dann zum Prüfen und Bestätigen." });
      paint();
    }, "Wird vorbereitet …"));
    return h("section", { class: "card fbrev-ask", "aria-labelledby": "fbrev-ask-h" }, h("h2", { id: "fbrev-ask-h", text: S.rev && S.rev.status === "proposed" ? "Neu mit Claude schreiben" : "Mit Claude schreiben" }),
      waiting ? h("div", { class: "notice fbrev-wait" }, h("p", { class: "small", text: "Claude hat zu dieser Überarbeitung noch nichts gespeichert. Ist der Chat in claude.ai fertig, sieht diese Seite beim Zurückkehren nach – oder:" }),
        h("div", { class: "row" }, h("button", { class: "btn", type: "button", id: "fbrev-check", onclick: (e) => busy(e.currentTarget, () => refreshRevision(true), "Sehe nach …") }, "Nach Claudes Vorschlag sehen"),
          h("button", { class: "btn ghost", type: "button", onclick: () => claudeHandoff({ title: REV_TITLE, prompt: () => revPrompt(S.rev.id, S.rev.data) }) }, "Prompt erneut kopieren"))) : null,
      h("div", { class: "field" }, h("label", { for: "fbrev-grade", text: "Jahrgangsstufe der Lerngruppe" }), grade,
        S.klassTitle && S.klassGrade ? h("p", { class: "hint", text: "Vorgeschlagen aus der Sitzung, mit der das Blatt verknüpft ist." }) : null),
      h("div", { class: "field" }, h("label", { for: "fbrev-wish", text: "Ihr Wunsch an Claude (optional)" }), wish,
        h("p", { class: "hint", text: "Claude übernimmt außerdem Ihre Vorschläge für die Checkliste aus dem Feibeitsblatt und – falls vorhanden – den bisher bestätigten Stand." })),
      err, h("div", { class: "row" }, btn));
  }

  /* Claudes Vorschlag prüfen, ändern, bestätigen */
  function reviewSection(focus) {
    const rev = S.rev, res = rev.result, tasks = tasksOf();
    const points = new Map(res.tasks.filter((t) => t.points.length).map((t) => [t.n, t.points]));
    const ckF = checklistFields(tasks, points), soF = solutionFields(tasks, { tasks: res.tasks.map((t) => ({ n: t.n, text: t.text })), sachlage: res.sachlage, terms: res.terms });
    const g = fbGrade(rev.data.grade);
    const stat = h("p", { class: "small", role: "status" });
    const save = h("button", { class: "btn primary", type: "button", id: "fbrev-save" }, "Bestätigen und ins Feibeitsblatt übertragen");
    const drop = h("button", { class: "btn ghost", type: "button" }, "Vorschlag verwerfen");
    save.addEventListener("click", () => busy(save, async () => {
      stat.textContent = "";
      const c = ckF.read(), s = soF.read();
      if (c.errors.length) { stat.textContent = "Bitte prüfen: " + c.errors[0]; if (c.bad) c.bad.focus(); return; }
      if (s.errors.length) { stat.textContent = "Bitte prüfen: " + s.errors[0]; if (s.bad) s.bad.focus(); return; }
      if (c.open.length && !(await confirmDialog("Ohne Punkte zu " + fbTaskList(c.open) + "?", "Zu " + fbTaskList(c.open) + " gibt es dann keine Checkliste – und damit dort kein KI-Feedback.", "Trotzdem bestätigen"))) return;
      try { await fb.checklistSave(code, true, c.tasks, g, "claude"); }
      catch (e) { stat.textContent = "Die Checkliste ließ sich nicht ins Feibeitsblatt übertragen: " + errText(e) + ". Bitte erneut versuchen."; return; }
      let solNote = S.solOld ? " Den Lösungsteil kennt Ihr Feibeitsblatt noch nicht." : "";
      if (!S.solOld) {
        try { await fb.solutionSave(code, true, s.part, "claude"); }
        catch (e) { solNote = e && e.status === 404 ? " Den Lösungsteil kennt Ihr Feibeitsblatt noch nicht." : " Der Lösungsteil ließ sich nicht übertragen: " + errText(e) + "."; }
      }
      try { await tapi("POST", "/api/teacher/fb-revisions/" + rev.id + "/done"); } catch {}
      S.rev = null; S.waiting = false;
      try { const [ck, so] = await Promise.all([fb.checklistGet(code), S.solOld ? Promise.resolve({ solution: null }) : fb.solutionGet(code)]); S.ck = ck.checklist || null; S.sol = so.solution || null; } catch {}
      paint();
      const done = h("div", { class: "notice ok fbrev-done", tabindex: "-1", role: "status" }, h("span", { class: "ok" }, icon("check"),
        solNote ? "Die Checkliste von Claude ist bestätigt und im Feibeitsblatt." + solNote : "Checkliste und Lösungsteil von Claude sind bestätigt und im Feibeitsblatt."),
        " ", h("a", { href: T.config.feibeitsblattUrl, target: "_blank", rel: "noopener" }, "Feibeitsblatt öffnen"),
        h("p", { class: "hint", text: "Ein geöffnetes Feibeitsblatt zeigt den neuen Stand, sobald Sie dorthin zurückkehren." }));
      body.insertBefore(done, body.firstChild); done.focus();
    }, "Wird übertragen …"));
    drop.addEventListener("click", async () => {
      if (!(await confirmDialog("Vorschlag verwerfen?", "Claudes Vorschlag wird gelöscht; im Feibeitsblatt ändert sich nichts.", "Verwerfen", true))) return;
      try { await tapi("DELETE", "/api/teacher/fb-revisions/" + rev.id); S.rev = null; S.waiting = false; paint(); } catch (e) { errToast(e); }
    });
    const sec = h("section", { class: "card fbrev-review", "aria-labelledby": "fbrev-review-h" },
      h("h2", { id: "fbrev-review-h", tabindex: "-1", text: "Vorschlag von Claude prüfen und bestätigen" }),
      h("p", { class: "small", text: "Claude hat am " + new Date(res.at || rev.updatedAt).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" }) + " Uhr vorgeschlagen" +
        (g ? " (" + revGradeLabel(g) + ")" : "") + ". Bitte prüfen und ändern Sie die Punkte – erst mit „Bestätigen“ gelten sie im Feibeitsblatt." }),
      h("h3", { text: "Checkliste" }), ckF.el, h("h3", { text: "Lösungsteil" }), S.solOld ? h("p", { class: "small muted", text: "Ihr Feibeitsblatt kennt den Lösungsteil noch nicht – er wird nicht übertragen." }) : soF.el,
      stat, h("div", { class: "row" }, save, drop));
    if (focus) setTimeout(() => { const hd = sec.querySelector("#fbrev-review-h"); if (hd && hd.isConnected) hd.focus(); }, 0);
    return sec;
  }

  start();
}
