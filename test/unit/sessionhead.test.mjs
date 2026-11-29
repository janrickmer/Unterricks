// Nachträge 50 und 53 (Wünsche der Lehrkraft vom 29.11.2026): To-Do-Liste oben auf der Sitzungsseite, „Bisherige Unterrichtssitzungen zu diesem Thema“ bei den
// Schüler:innen, QR-Code zum Schüler-Link auf der Codefolie, „Stunde mit Claude ändern“ (Prompt mit der bisherigen Planung) und der Merker „Schulportal-Eintrag
// kopiert“ (Server). Frei erfundene Inhalte.
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
const { installDom, stubs } = await import("./fake-dom.mjs");
register(stubs);
installDom({ hash: "#/schueler/s/x" });
const S = await import("../../public/shared.js");
const P = await import("../../public/planning.js");
const T = await import("../../public/todo.js");
const US = await import("../../public/unitsessions.js");
const Q = await import("../../public/qr.js");
const CS = await import("../../public/codeslide.js");
const { fakeCtx } = await import("./fake-d1.mjs");
const L = await import("../../worker/lessons.js");
const { sha256Hex } = await import("../../worker/lib.js");

const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const PLAN = "**1) Einstieg**\n- Karikatur ~~Wer hat die Macht?~~\n\n**2) Partnerarbeit**\n- Feibeitsblatt ~~Gewaltenteilung~~ mit dem Code ~~K7Q-M4X~~";
const pres = { area: "presentation", name: "Praesentation.pdf" };

/* ---------- To-Do-Liste (public/todo.js) ---------- */
test("To-Do-Liste: nicht geplant, Entwurf von Claude, Feibeitsblatt aus früherer Sitzung, keine Präsentation – sonst leer", () => {
  assert.deepEqual(T.todoItems({ portal: PLAN, files: [pres], sheets: [{ code: "K7QM4X" }], drafts: [] }), [], "alles erledigt");
  const open = T.todoItems({ portal: "", files: [], drafts: [{ status: "draft", data: { title: "Die drei Gewalten" } }] });
  assert.equal(open.length, 3);
  assert.match(open[0], /^Stunde planen/);
  assert.equal(open[1], "Feibeitsblatt-Entwurf „Die drei Gewalten“ von Claude prüfen und anlegen (unter „Feibeitsblätter“).");
  assert.match(open[2], /^Präsentation hochladen/);
  // nur der Zwischenstopp gilt nicht als Planung
  assert.match(T.todoItems({ portal: S.STOP_LINE, files: [pres] })[0], /^Stunde planen/);
  // Feibeitsblatt mit einem Code, der nicht mit dieser Sitzung verknüpft ist (aus einer früheren Sitzung) → freischalten; der Sitzungscode zählt nicht
  const reuse = T.todoItems({ portal: PLAN, files: [pres], sheets: [] });
  assert.deepEqual(reuse, ["Feibeitsblatt mit dem Code K7Q-M4X (aus einer früheren Sitzung?) für diese Sitzung freischalten – unter „Feibeitsblätter“ mit seinem Code verknüpfen."]);
  assert.deepEqual(T.todoItems({ portal: PLAN, files: [pres], sheets: [], code: "K7QM4X" }), [], "der eigene Sitzungscode ist kein Feibeitsblatt");
  assert.deepEqual(T.todoItems({ portal: PLAN + "\n- noch einmal ~~K7Q-M4X~~", files: [pres] }).length, 1, "derselbe Code nur einmal");
  // Jg. 5/6 (analog): keine Feibeitsblätter
  assert.deepEqual(T.todoItems({ portal: PLAN, files: [pres], sheets: [], analog: true }), []);
  // angelegte Entwürfe und Entwürfe einer Vertretung zählen nicht
  assert.deepEqual(T.todoItems({ portal: PLAN, files: [pres], sheets: [{ code: "K7QM4X" }], drafts: [{ status: "created", data: { title: "x" } }, { status: "draft", source: "vertretung", data: { title: "y" } }] }), []);
  // Selbstlern-Phase bzw. laufende Vertretung: die Lehrkraft ist nicht da – nur die Entwürfe
  for (const status of ["selbstlern", "aktiv"]) {
    assert.deepEqual(T.todoItems({ portal: "", files: [], sheets: [], sub: { status }, drafts: [{ status: "draft", data: { title: "Z" } }] }), ["Feibeitsblatt-Entwurf „Z“ von Claude prüfen und anlegen (unter „Feibeitsblätter“)."], status);
  }
  assert.equal(T.todoItems().length, 2, "ohne Angaben: planen und Präsentation");
});

/* ---------- Bisherige Sitzungen zu diesem Thema (public/unitsessions.js) ---------- */
test("Bisherige Sitzungen: erst ab zwei Sitzungen, Fragestellung groß, Datum und Länge klein, aktuelle hervorgehoben ohne Link, Aufklappzustand bleibt", () => {
  const box = US.unitSessionsBox();
  document.getElementById("app").append(box.el);
  box.update([{ id: "a".repeat(16), title: "Wer hat die Macht?", date: "2026-11-17", durationMin: 45, current: true }]);
  assert.equal(box.el.children.length, 0, "eine einzelne Sitzung: kein Bereich");
  const list = [
    { id: "a".repeat(16), title: "Wer hat die Macht?", date: "2026-11-17", durationMin: 45, current: false },
    { id: "b".repeat(16), title: "Warum braucht es Gerichte?", date: "2026-11-19", durationMin: 90, current: true },
    { id: "c".repeat(16), title: "<b>Ohne</b> Termin", date: null, durationMin: null, current: false },
    { id: "kaputt", title: "falsche Kennung" },
  ];
  box.update(list);
  const d = box.el.querySelector("details.unitsess");
  assert.ok(d && !d.open, "zugeklappt");
  assert.equal(d.querySelector("summary h2").textContent, US.UNIT_SESSIONS_TITLE);
  assert.equal(US.UNIT_SESSIONS_TITLE, "Bisherige Unterrichtssitzungen zu diesem Thema auf Unterricks");
  const items = $$("li.us-item", d);
  assert.equal(items.length, 3, "ungültige Kennungen fallen weg");
  assert.deepEqual(items.map((li) => li.querySelector(".us-q").textContent), ["Wer hat die Macht?", "Warum braucht es Gerichte?", "<b>Ohne</b> Termin"], "nur Text, kein HTML");
  assert.equal(items[0].querySelector("a.us-link").getAttribute("href"), "#/schueler/s/" + "a".repeat(16));
  assert.ok(items[1].classList.contains("current") && !items[1].querySelector("a") && items[1].querySelector("[aria-current=page]"), "aktuelle Sitzung ohne Link");
  assert.equal(items[1].querySelector(".us-here").textContent, "Diese Sitzung");
  assert.equal(items[0].querySelector(".us-meta").textContent, S.fmtDay("2026-11-17") + " · 45 Minuten");
  assert.equal(items[2].querySelector(".us-meta").textContent, "ohne Termin");
  // aufgeklappt bleibt aufgeklappt, auch wenn eine weitere Sitzung dazukommt
  d.open = true;
  box.update([...list, { id: "e".repeat(16), title: "Neu", date: "2026-11-24", durationMin: 45, current: false }]);
  const d2 = box.el.querySelector("details.unitsess");
  assert.ok(d2 !== d && d2.open && $$("li.us-item", d2).length === 4);
  // dieselbe Liste: nichts neu gebaut
  box.update([...list, { id: "e".repeat(16), title: "Neu", date: "2026-11-24", durationMin: 45, current: false }]);
  assert.equal(box.el.querySelector("details.unitsess"), d2);
  box.el.remove();
});

/* ---------- QR-Code zum Schüler-Link (public/qr.js, public/codeslide.js) ---------- */
test("Codefolie: QR-Code zum Schüler-Link der Sitzung, Sitzungscode klein als Ersatz; der SVG-Pfad zeichnet genau die dunklen Module", () => {
  const link = S.sessionLink("K7Q-M4X");
  assert.equal(link, "https://unterricks.janrickmer.de/#/schueler/code/K7QM4X");
  const q = Q.qrMatrix(link), p = Q.qrPath(link);
  assert.ok(q.version <= 4, "kurz genug für einen gut lesbaren Code");
  assert.equal(p.size, q.size + 8, "Ruhezone von 4 Modulen");
  const cells = new Set([...p.d.matchAll(/M(\d+) (\d+)h1v1h-1z/g)].map((m) => (m[2] - 4) * q.size + (m[1] - 4)));
  const dark = q.dark.reduce((a, v, i) => (v ? a.concat(i) : a), []);
  assert.deepEqual([...cells].sort((a, b) => a - b), dark, "jedes dunkle Modul genau einmal");
  // Suchmuster oben links: 7×7 Rahmen
  for (let i = 0; i < 7; i++) assert.ok(q.dark[i] && q.dark[6 * q.size + i] && q.dark[i * q.size] && q.dark[i * q.size + 6]);
  const el = CS.codeSlideDom({ code: "K7QM4X", title: "Gewaltenteilung" });
  const svg = el.querySelector("svg.qr");
  assert.ok(svg && svg.getAttribute("role") === "img" && svg.getAttribute("aria-label") === "QR-Code zum Schüler-Link dieser Sitzung");
  assert.equal(svg.querySelector("path").getAttribute("d"), p.d);
  assert.equal(el.querySelector(".qrbox figcaption").textContent, CS.CODE_SLIDE_HOW);
  assert.equal(el.querySelector(".cs-how").textContent, CS.CODE_SLIDE_FALLBACK("unterricks.janrickmer.de", "K7Q-M4X"));
  assert.equal(el.querySelector(".cs-how .c").textContent, "K7Q-M4X");
  assert.equal(el.querySelector(".cs-line").textContent, "Gewaltenteilung");
  // Platzhalterfolie: Überschrift von dort
  const task = CS.codeSlideDom({ code: "K7QM4X", lines: ["Bearbeitet M1", "Die drei Gewalten"] });
  assert.ok(task.classList.contains("cs-task"));
  assert.deepEqual($$(".cs-line", task).map((x) => x.textContent), ["Bearbeitet M1", "Die drei Gewalten"]);
});

/* ---------- „Stunde mit Claude ändern“ (public/planning.js) ---------- */
test("Prompt „Stunde mit Claude ändern“: bisherige Planung und Zusammenfassung im Prompt, Claude fragt zuerst, was sich ändern soll", () => {
  const ctx = { lessonId: "a".repeat(16), subject: "powi", klass: "8B", lesson: { title: "Gewaltenteilung", topic: "Gewaltenteilung", durationMin: 45, date: "2026-11-17", startTime: "08:00" },
    materials: [], sheets: [], messages: [], portal: PLAN, teacherSummary: "Zu Beginn eine Karikatur, danach Partnerarbeit." };
  const plan = P.claudeLessonPrompt(ctx), re = P.claudeLessonPrompt({ ...ctx, replan: true });
  assert.ok(!plan.includes("## Bisherige Planung dieser Sitzung") && plan.includes("Frage mich dann nach der Dauer"), "ohne replan wie bisher");
  assert.ok(re.includes("## Bisherige Planung dieser Sitzung (Schulportal-Eintrag)\nDiese Sitzung ist schon geplant. So sieht ihr Schulportal-Eintrag gerade aus:\n<<<\n" + PLAN + "\n>>>"));
  assert.ok(re.includes("Zusammenfassung der Sitzung für die Lehrkraft:\n<<<\nZu Beginn eine Karikatur, danach Partnerarbeit.\n>>>"));
  assert.ok(re.includes("Frage mich dann zuerst, was genau an dieser Planung umgeplant werden soll (was bleibt, was sich ändert und warum), und warte auf meine Antwort. Ändere nichts, was ich nicht nenne."));
  assert.ok(!re.includes("Frage mich dann nach der Dauer"));
  // ohne Schulportal-Eintrag gibt es nichts zu ändern
  assert.equal(P.claudeLessonPrompt({ ...ctx, portal: "  ", replan: true }), P.claudeLessonPrompt({ ...ctx, portal: "  " }));
  const noSum = P.claudeLessonPrompt({ ...ctx, replan: true, teacherSummary: "" });
  assert.ok(noSum.includes("## Bisherige Planung") && !noSum.includes("Zusammenfassung der Sitzung für die Lehrkraft:\n<<<"));
});

/* ---------- Merker „Schulportal-Eintrag kopiert“ (worker/lessons.js) ---------- */
const TOKEN = "lehrkraft-token-123", NOW = Date.parse("2026-11-29T10:00:00Z");
const callAs = (tok) => async (c, fn, method, path, body, ...args) => {
  const req = new Request("https://unterricks.test" + path, { method, headers: { ...(tok ? { Authorization: "Bearer " + tok } : {}), "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  try { const res = await fn({ ...c, request: req, ip: "1.2.3.4", waitUntil: () => {} }, ...args); return { status: res.status, data: await res.json() }; }
  catch (e) { return { status: e.status || 500, data: { error: e.message, code: e.code } }; }
};
test("Merker „Schulportal-Eintrag kopiert“: nur angemeldet, nur ein SHA-256-Wert, erscheint in der Sitzung", async () => {
  const c = fakeCtx({ SETTINGS_SECRET: "nur-test-geheimnis-1234" });
  c.now = NOW;
  await c.db.prepare("INSERT INTO teacher_tokens(token_hash, device_hash, created_at, expires_at, last_used) VALUES(?1, 'd', ?2, ?3, ?2)").bind(await sha256Hex(TOKEN), c.now, c.now + 3600e3).run();
  const l = await L.createLesson(c.db, { subject: "powi", klass: "8B", title: "Gewaltenteilung", date: "2026-11-30", startTime: "08:00", durationMin: 45 }, c.now);
  const path = "/api/teacher/lessons/" + l.id + "/portal-copied", hash = await S.sha256Text("Eintrag");
  assert.match(hash, /^[0-9a-f]{64}$/);
  assert.equal((await callAs(null)(c, L.routeLessonPortalCopied, "POST", path, { hash }, l.id)).status, 401);
  for (const bad of [{}, { hash: "abc" }, { hash: hash.toUpperCase() }, { hash: 5 }]) assert.equal((await callAs(TOKEN)(c, L.routeLessonPortalCopied, "POST", path, bad, l.id)).status, 400, JSON.stringify(bad));
  assert.equal((await callAs(TOKEN)(c, L.routeLessonPortalCopied, "POST", "/api/teacher/lessons/" + "f".repeat(16) + "/portal-copied", { hash }, "f".repeat(16))).status, 404);
  const r = await callAs(TOKEN)(c, L.routeLessonPortalCopied, "POST", path, { hash }, l.id);
  assert.deepEqual([r.status, r.data.portalCopied], [200, hash]);
  const g = await callAs(TOKEN)(c, L.routeLessonGet, "GET", "/api/teacher/lessons/" + l.id, undefined, l.id);
  assert.equal(g.data.lesson.portalCopied, hash);
});

test("Startsperre: der Schalter DEV_IGNORE_START_GATE gibt es nur im lokalen E2E-Test – nie in wrangler.jsonc, im Ausrollen oder im Code der Seite", async () => {
  const { readFileSync, readdirSync } = await import("node:fs");
  const root = new URL("../../", import.meta.url), read = (p) => readFileSync(new URL(p, root), "utf8");
  assert.ok(!read("wrangler.jsonc").includes("DEV_IGNORE_START_GATE"));
  for (const f of readdirSync(new URL(".github/workflows/", root))) assert.ok(!read(".github/workflows/" + f).includes("DEV_IGNORE_START_GATE"), f);
  for (const f of readdirSync(new URL("public/", root)).filter((x) => x.endsWith(".js"))) assert.ok(!read("public/" + f).includes("DEV_IGNORE_START_GATE"), f);
  const st = read("worker/student.js");
  assert.ok(st.includes('c.env.DEV_IGNORE_START_GATE === "1"') && (st.match(/lessonStarted\(/g) || []).length === 2, "nur über started(): genau \"1\"");
  // die Liste „Bisherige Unterrichtssitzungen“ nimmt immer den echten Beginn (sonst nennte sie mit dem Schalter spätere Sitzungen samt Titel und Kennung)
  assert.ok(/const unit = [^\n]*lessonStarted\(x\.lesson_date, x\.start_time, c\.now\)/.test(st), "Liste der Einheit ohne Schalter");
  assert.ok(read("test/e2e/run.mjs").includes('"DEV_IGNORE_START_GATE:1"'));
});
