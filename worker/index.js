// index.js – Einstieg des Unterricks-Workers: Routing, Fehlerbehandlung, Sicherheitskopfzeilen der Seite, Durable Object.
import { HttpError, json, fail, clientIp, corsHeaders, withCors } from "./lib.js";
import { ensureSchema, schemaWarm, cleanupStatements } from "./db.js";
import * as A from "./auth.js";
import * as L from "./lessons.js";
import * as F from "./files.js";
import * as S from "./student.js";
import * as LV from "./live.js";
import * as WS from "./wippeshare.js";
import * as IM from "./impressum.js";
import * as AI from "./ai.js";
import * as M from "./mcp.js";
import * as B from "./bases.js";
import * as U from "./units.js";
import * as SUB from "./substitute.js";
import * as R from "./reset.js";
import * as RN from "./render.js";
import * as CS from "./courses.js";
import * as TT from "./timetable.js";
import * as GS from "./gs.js";
import * as CA from "./cards.js";
import * as PA from "./parents.js";
import * as KL from "./colleagues.js";
import * as PJ from "./printjobs.js";
import * as BM from "./beamer.js";
import * as PC from "./podcast.js";
import * as FD from "./freedays.js";
import * as SY from "./schoolyear.js";
import * as RV from "./fbrevise.js";
import * as TR from "./trash.js";
import * as SI from "./sicherung.js";
import * as UZ from "./umzug.js";
import * as KS from "./classes.js";
import * as KO from "./competences.js";
import { eingefroren, istExport, istMcp, umgezogenApi, umgezogenMcp, umleitung } from "./umgezogen.js";

export { LiveRoom } from "./live.js";

const DEFAULT_FB_API = "https://feibeitsblatt.feindt.workers.dev";
const DEFAULT_FB_URL = "https://feibeitsblatt.janrickmer.de/";
const ID = "([a-f0-9]{16})";
const GSID = "(gs[a-f0-9]{8})";
const KLID = "(g[sy][a-f0-9]{8})";   // Klasse bzw. Kurs in einem Schuljahr (courses.id; in der Grundschule zugleich der Kurs)
const YEAR = "(\\d{4}(?:-|/|%2[Ff])\\d{2})";   // Schuljahr in der Adresse: „2026-27“ (Nachtrag 55; auch „2026/27“ bzw. kodiert)

const ROUTES = [
  ["GET", "/api/health", async () => json({ ok: true, service: "unterricks" }), { noDb: true }],
  ["GET", "/api/health/pdf", RN.routeHealthPdf],
  ["GET", "/api/config", async (c) => json({ ok: true, feibeitsblattApi: fbApi(c.env), feibeitsblattUrl: c.env.FEIBEITSBLATT_URL || DEFAULT_FB_URL }), { noDb: true }],
  // Umzug (Paket 1.H7): signierter Nur-Lese-Export für den neuen Server – jede Methode; ohne gültige Signatur wie eine unbekannte Route
  // (Prüfung vor jedem Datenbankzugriff, deshalb noDb: kein ensureSchema, kein Aufräumen)
  ["*", "/api/umzug/(.*)", UZ.routeUmzug, { noDb: true }],
  // Lehrkraft: Zugang
  ["POST", "/api/teacher/status", A.routeTeacherStatus],
  ["POST", "/api/teacher/salt", A.routeTeacherSalt],
  ["POST", "/api/teacher/setup", A.routeTeacherSetup],
  ["POST", "/api/teacher/login", A.routeTeacherLogin],
  ["POST", "/api/teacher/logout", A.routeTeacherLogout],
  ["GET", "/api/teacher/me", A.routeTeacherMe],
  ["POST", "/api/teacher/password", A.routeTeacherPassword],
  ["POST", "/api/teacher/verify-password", A.routeTeacherVerify],
  // Zurücksetzen (Einstellungen) und Übersicht für die Sicherung
  ["GET", "/api/teacher/reset", R.routeResetStatus],
  ["POST", "/api/teacher/reset", R.routeReset],
  ["POST", "/api/teacher/reset/cleanup", R.routeResetCleanup],
  ["GET", "/api/teacher/backup", R.routeBackupIndex],
  // Abschnitt „Sicherung“ (Paket 1.H6): nur mit env.SICHERUNG der Laufzeit des eigenen Servers, sonst 404 wie eine unbekannte Route
  ["GET", "/api/teacher/sicherung", SI.routeSicherungZustand],
  ["POST", "/api/teacher/sicherung/schluessel", SI.routeSicherungSchluessel],
  ["POST", "/api/teacher/sicherung/ticket", SI.routeSicherungTicket],
  ["GET", "/api/sicherung/download", SI.routeSicherungDownload, { noDb: true }],
  // Bisheriges Schuljahr sichern und löschen (Nachtrag 55): Schuljahre mit Einträgen, Übersicht für die Sicherung eines Schuljahres, Löschen
  ["GET", "/api/teacher/schoolyears", SY.routeSchoolYears],
  ["GET", "/api/teacher/schoolyears/" + YEAR + "/index", SY.routeSchoolYearIndex],
  ["POST", "/api/teacher/schoolyears/" + YEAR + "/delete", SY.routeSchoolYearDelete],
  ["POST", "/api/teacher/devices/forget", A.routeTeacherForgetDevices],
  ["GET", "/api/teacher/fb-link", A.routeFbLinkGet],
  ["PUT", "/api/teacher/fb-link", A.routeFbLinkPut],
  ["DELETE", "/api/teacher/fb-link", A.routeFbLinkDelete],
  // Lehrkraft: KI und Connector
  ["GET", "/api/teacher/ai", AI.routeAiGet],
  ["PUT", "/api/teacher/ai", AI.routeAiPut],
  ["POST", "/api/teacher/ai/models", AI.routeAiModels],
  ["POST", "/api/teacher/ai/test", AI.routeAiTest],
  ["GET", "/api/teacher/mcp", M.routeMcpGet],
  ["POST", "/api/teacher/mcp", M.routeMcpCreate],
  ["DELETE", "/api/teacher/mcp", M.routeMcpDelete],
  // Fach-Einstellungen und Planungsgrundlagen
  ["GET", "/api/subjects", B.routeSubjectsPublic],
  ["GET", "/api/impressum", IM.routeImpressum],   // Impressum und Datenschutzhinweis (Paket 4.H7)
  ["PUT", "/api/teacher/impressum", IM.routeImpressumPut],
  ["GET", "/api/teacher/subjects", B.routeSubjectsGet],
  ["PUT", "/api/teacher/subjects/(powi|evrel|ethik)", B.routeSubjectPut],
  ["GET", "/api/teacher/competences/(powi|evrel|ethik)", KO.routeCompetencesGet],
  ["PUT", "/api/teacher/competences/(powi|evrel|ethik)", KO.routeCompetencesPut],
  ["GET", "/api/teacher/bases", B.routeBasesList],
  ["POST", "/api/teacher/bases", B.routeBaseCreate],
  ["PUT", "/api/teacher/bases/" + ID + "/pages", B.routeBasePages],
  ["PATCH", "/api/teacher/bases/" + ID, B.routeBasePatch],
  ["DELETE", "/api/teacher/bases/" + ID, B.routeBaseDelete],
  ["GET", "/api/teacher/bases/" + ID + "/text", B.routeBaseText],
  ["GET", "/api/teacher/bases/" + ID, B.routeBaseGet],
  ["POST", "/api/teacher/bases/" + ID + "/pdf", B.routeBasePdf],
  ["POST", "/api/teacher/bases/" + ID + "/link", B.routeBaseLink],
  ["GET", "/api/teacher/basis", B.routeBasisPreview],
  // Unterrichtseinheiten
  ["GET", "/api/teacher/units", U.routeUnitsList],
  ["GET", "/api/teacher/schedule", U.routeSchedule],
  ["GET", "/api/teacher/print-next", PJ.routePrintNext],   // Druckaufträge: nächster Arbeitstag und heute bis zum Ende der jeweiligen Sitzung (Startseite)
  ["GET", "/api/teacher/print-days", PJ.routePrintDays],
  ["GET", "/api/teacher/print-day", PJ.routePrintDay],
  // Podcast für den kommenden Unterricht (Nachtrag 22, Startseite): Grundlage, Ablage der Audiodatei, Link zum Abspielen, Löschen
  ["GET", "/api/teacher/podcast", PC.routePodcastList],
  ["POST", "/api/teacher/podcast", PC.routePodcastUpload],
  ["GET", "/api/teacher/podcast/plan", PC.routePodcastPlan],
  ["POST", "/api/teacher/podcast/" + ID + "/link", PC.routePodcastLink],
  ["DELETE", "/api/teacher/podcast/" + ID, PC.routePodcastDelete],
  // Unterrichtsfreie Tage (Einstellungen, Nachtrag 24)
  ["GET", "/api/teacher/free-days", FD.routeFreeDaysList],
  ["POST", "/api/teacher/free-days/preview", FD.routeFreeDaysPreview],
  ["POST", "/api/teacher/free-days", FD.routeFreeDayCreate],
  ["PUT", "/api/teacher/free-days/" + ID, FD.routeFreeDayPut],
  ["DELETE", "/api/teacher/free-days/" + ID, FD.routeFreeDayDelete],
  // Stundenplan ab einem Datum ändern, A- und B-Wochen tauschen (Umbau 3.H4)
  ["POST", "/api/teacher/timetable/preview", TT.routeTimetablePreview],
  ["POST", "/api/teacher/timetable", TT.routeTimetableSave],
  ["PUT", "/api/teacher/school-weeks", TT.routeSchoolWeeksPut],
  ["GET", "/api/teacher/course-settings", CS.routeCourseSettingsGet],
  ["PUT", "/api/teacher/course-settings", CS.routeCourseSettingsPut],
  // Klassen und Kurse beider Schulen je Schuljahr, mit ihrem Stundenplan (Umbau 3.H2)
  ["GET", "/api/teacher/courses", KS.routeCourses],
  ["POST", "/api/teacher/courses", KS.routeCourseCreate],
  ["GET", "/api/teacher/courses/" + KLID, KS.routeCourseGet],
  ["PATCH", "/api/teacher/courses/" + KLID, KS.routeCoursePatch],
  ["DELETE", "/api/teacher/courses/" + KLID, KS.routeCourseDelete],
  ["POST", "/api/teacher/units", U.routeUnitCreate],
  // Grundschule: Kurse der Jahrgänge 1–4
  ["GET", "/api/teacher/gs/courses", GS.routeGsCourses],
  ["POST", "/api/teacher/gs/courses", GS.routeGsCourseCreate],
  ["GET", "/api/teacher/gs/courses/" + GSID, GS.routeGsCourseGet],
  ["PATCH", "/api/teacher/gs/courses/" + GSID, GS.routeGsCoursePatch],
  ["DELETE", "/api/teacher/gs/courses/" + GSID, GS.routeGsCourseDelete],
  ["GET", "/api/teacher/units/" + ID, U.routeUnitGet],
  ["PATCH", "/api/teacher/units/" + ID, U.routeUnitPatch],
  ["DELETE", "/api/teacher/units/" + ID, U.routeUnitDelete],
  ["POST", "/api/teacher/units/" + ID + "/sessions", U.routeUnitSessions],
  ["GET", "/api/teacher/units/" + ID + "/share", U.routeUnitShare],   // Nachtrag 39: Sitzungen und Absätze für „mit KollegInnen teilen“
  ["PUT", "/api/teacher/units/" + ID + "/rows/([a-f0-9]{8})", U.routeUnitRowPut],
  ["POST", "/api/teacher/units/" + ID + "/cancel/undo", GS.routeCancelUndo],
  ["POST", "/api/teacher/lessons/" + ID + "/cancel", GS.routeLessonCancel],
  // Krankheitsvertretung
  ["POST", "/api/teacher/lessons/" + ID + "/substitute/discard", SUB.routeSubstituteDiscard],
  ["POST", "/api/teacher/lessons/" + ID + "/substitute/restore", SUB.routeSubstituteRestore],
  ["POST", "/api/teacher/lessons/" + ID + "/substitute/transfer", SUB.routeSubstituteTransfer],
  // Leitpräsentation und Erklärvideo bzw. -podcast einer Selbstlern-Phase (Nachtrag 75)
  ["POST", "/api/teacher/lessons/" + ID + "/selbstlern/guide", SUB.routeGuideUpload],
  ["PUT", "/api/teacher/lessons/" + ID + "/selbstlern/guide", SUB.routeGuidePut],
  ["DELETE", "/api/teacher/lessons/" + ID + "/selbstlern/guide", SUB.routeGuideDelete],
  ["PUT", "/api/teacher/lessons/" + ID + "/selbstlern/folien", SUB.routeFolienPut],   // Umbau 4.H5: Folien der Stationen von Hand
  ["POST", "/api/teacher/lessons/" + ID + "/selbstlern/media", SUB.routeMediaUpload],
  ["DELETE", "/api/teacher/lessons/" + ID + "/selbstlern/media", SUB.routeMediaDelete],
  ["GET", "/api/teacher/lessons/" + ID + "/escape", SUB.routeTeacherEscape],
  ["GET", "/api/student/lessons/" + ID + "/escape", SUB.routeStudentEscape],
  // Lehrkraft: Sitzungen
  ["GET", "/api/teacher/lessons", L.routeLessonsList],
  ["POST", "/api/teacher/lessons", L.routeLessonCreate],
  ["GET", "/api/teacher/lessons/" + ID, L.routeLessonGet],
  // Schüleransicht ausprobieren (Umbau 4.H3): nur lesend
  ["GET", "/api/teacher/lessons/" + ID + "/student-view", S.routeTeacherStudentView],
  ["POST", "/api/teacher/files/" + ID + "/student-link", S.routeTeacherStudentFileLink],
  ["POST", "/api/teacher/lessons/" + ID + "/student-presentation-link", S.routeTeacherStudentPresentationLink],
  ["POST", "/api/teacher/lessons/" + ID + "/student-presentation-slides", S.routeTeacherStudentPresentationSlides],
  ["GET", "/api/teacher/lessons/" + ID + "/stamp", L.routeLessonStamp],   // Stand der Sitzung (Ansicht für den Unterricht, Nachtrag 35)
  ["PATCH", "/api/teacher/lessons/" + ID, L.routeLessonPatch],
  ["POST", "/api/teacher/lessons/" + ID + "/portal-copied", L.routeLessonPortalCopied],
  ["DELETE", "/api/teacher/lessons/" + ID, L.routeLessonDelete],
  // Papierkorb (Nachtrag 74): was Claude über den Konnektor gelöscht hat – ansehen, wiederherstellen, endgültig löschen, leeren
  ["GET", "/api/teacher/trash", TR.routeTrashList],
  ["POST", "/api/teacher/trash/" + ID + "/restore", TR.routeTrashRestore],
  ["DELETE", "/api/teacher/trash/" + ID, TR.routeTrashDelete],
  ["DELETE", "/api/teacher/trash", TR.routeTrashEmpty],
  ["PUT", "/api/teacher/lessons/" + ID + "/portal", L.routePortalPut],
  ["PUT", "/api/teacher/lessons/" + ID + "/portal-refs", L.routePortalRefs],   // nur die PDF-Verweise umschreiben (Laden einer Sitzung der Grundschule, Nachtrag 55)
  ["PUT", "/api/teacher/lessons/" + ID + "/card-prints", L.routeCardPrints],   // Druckangaben für Bildkarten anderer Sitzungen (Nachtrag 31b)
  ["POST", "/api/teacher/lessons/" + ID + "/portal/generate", L.routePortalGenerate],
  ["POST", "/api/teacher/lessons/" + ID + "/chat", L.routeChatPost],
  ["POST", "/api/teacher/lessons/" + ID + "/chat/answer", L.routeChatAnswer],
  ["DELETE", "/api/teacher/lessons/" + ID + "/chat", L.routeChatClear],
  ["DELETE", "/api/teacher/lessons/" + ID + "/chat/(\\d+)", L.routeChatDeleteOne],
  ["POST", "/api/teacher/lessons/" + ID + "/fb-drafts/generate", L.routeDraftGenerate],
  ["PUT", "/api/teacher/fb-drafts/" + ID, L.routeDraftPut],
  ["DELETE", "/api/teacher/fb-drafts/" + ID, L.routeDraftDelete],
  ["POST", "/api/teacher/fb-drafts/" + ID + "/created", L.routeDraftCreated],
  // Checkliste und Lösungsteil eines bestehenden Feibeitsblatts mit Claude (Nachtrag 67)
  ["POST", "/api/teacher/fb-revisions", RV.routeRevisionCreate],
  ["GET", "/api/teacher/fb-revisions/code/([A-Za-z0-9%-]{1,20})", RV.routeRevisionForCode],
  ["GET", "/api/teacher/fb-revisions/" + ID, RV.routeRevisionGet],
  ["POST", "/api/teacher/fb-revisions/" + ID + "/done", RV.routeRevisionDone],
  ["POST", "/api/teacher/fb-revisions/" + ID + "/release", RV.routeRevisionRelease],
  ["GET", "/api/teacher/lessons/" + ID + "/fb-revisions", RV.routeLessonRevisions],
  ["DELETE", "/api/teacher/fb-revisions/" + ID, RV.routeRevisionDelete],
  ["POST", "/api/teacher/lessons/" + ID + "/sheets", L.routeSheetLink],
  ["DELETE", "/api/teacher/lessons/" + ID + "/sheets/([A-Za-z0-9%-]{1,20})", L.routeSheetUnlink],
  ["POST", "/api/teacher/lessons/" + ID + "/sheets/([A-Za-z0-9%-]{1,20})/notfall", F.routeNotfallUpload],
  ["GET", "/api/teacher/notfall", F.routeNotfallList],
  ["POST", "/api/teacher/lessons/" + ID + "/reveal", L.routeLessonReveal],   // Material mit Materialfolie jetzt freigeben (Nachtrag 44)
  // Lehrkraft: Dateien und Präsentation
  ["POST", "/api/teacher/lessons/" + ID + "/files", F.routeFileUpload],
  ["POST", "/api/teacher/lessons/" + ID + "/texts", F.routeTextCreate],
  ["POST", "/api/teacher/lessons/" + ID + "/links", F.routeLinkCreate],
  ["POST", "/api/teacher/lessons/" + ID + "/print", F.routePrintUpload],
  ["POST", "/api/teacher/lessons/" + ID + "/import", L.routeLessonImport],
  ["PATCH", "/api/teacher/files/" + ID, F.routeFilePatch],
  ["POST", "/api/teacher/files/" + ID + "/render", F.routeFileRender],
  ["POST", "/api/teacher/lessons/" + ID + "/designs", F.routeDesignCreate],
  ["GET", "/api/teacher/files/" + ID + "/html", F.routeFileHtml],
  ["GET", "/api/teacher/render", F.routeRenderUsage],
  ["GET", "/api/teacher/storage", F.routeStorage],   // belegter Speicher für die Fußzeile der Lehrkraft (Nachtrag 30)
  ["DELETE", "/api/teacher/files/" + ID, F.routeFileDelete],
  ["POST", "/api/teacher/files/" + ID + "/link", F.routeTeacherFileLink],
  ["POST", "/api/teacher/files/" + ID + "/release", F.routeFileRelease],   // Musterlösung einer Selbstlern-Phase jetzt freigeben (Nachtrag 63)
  ["POST", "/api/teacher/lessons/" + ID + "/presentation", F.routePresentationUpload],
  ["PUT", "/api/teacher/files/" + ID + "/slides/(\\d{1,3})", F.routeSlideUpload],
  ["POST", "/api/teacher/files/" + ID + "/ready", F.routePresentationReady],
  ["GET", "/api/teacher/files/" + ID + "/slides", F.routeTeacherSlides],
  ["PUT", "/api/teacher/files/" + ID + "/phases", F.routePhasesPut],
  ["PUT", "/api/teacher/files/" + ID + "/videos", F.routeVideosPut],
  ["PUT", "/api/teacher/files/" + ID + "/polls", F.routePollsPut],
  ["PUT", "/api/teacher/files/" + ID + "/collects", F.routeCollectsPut],   // Wortwolken- und Textbündelfolien (Nachtrag 54)
  ["PUT", "/api/teacher/files/" + ID + "/wippes", F.routeWippesPut],   // Wippe- und Plenums-Folien (Nachtrag 70)
  // Notizen der Lehrkraft zu den Folien (Nachtrag 20): Fassung ohne Notizen für Schüler:innen, Notizen, Anmerkungs-PDF – nur angemeldet
  // Foto vom Tafelbild in der Sicherungsfolie (Nachtrag 64): Upload-Seite (Sitzung + Folie aus dem QR-Code), Liste, Hochladen, Entfernen
  ["GET", "/api/teacher/lessons/" + ID + "/tafel/(\\d{1,3})", F.routeTafelInfo],
  ["GET", "/api/teacher/files/" + ID + "/tafel", F.routeTafelList],
  ["POST", "/api/teacher/files/" + ID + "/tafel/(\\d{1,3})", F.routeTafelUpload],
  ["DELETE", "/api/teacher/files/" + ID + "/tafel/(\\d{1,3})", F.routeTafelDelete],
  ["PUT", "/api/teacher/files/" + ID + "/clean", F.routeCleanPut],
  ["GET", "/api/teacher/files/" + ID + "/notes", F.routeNotesGet],
  ["PUT", "/api/teacher/files/" + ID + "/notes", F.routeNotesPut],
  ["PUT", "/api/teacher/files/" + ID + "/annotated", F.routeAnnotatedPut],
  // Bildkarten (Grundschule)
  ["POST", "/api/teacher/lessons/" + ID + "/cards", CA.routeCardsUpload],
  ["POST", "/api/teacher/files/" + ID + "/cards/ready", CA.routeCardsReady],
  ["GET", "/api/teacher/files/" + ID + "/cards", CA.routeCardsGet],
  ["PUT", "/api/teacher/files/" + ID + "/cards", CA.routeCardsPut],
  ["GET", "/api/teacher/cards/pending", CA.routeCardsPending],
  // Elternansicht (Grundschule): Link der Sitzung, Vorschau der Lehrkraft; öffentlich nur über das geheime Token im POST-Rumpf
  ["GET", "/api/teacher/lessons/" + ID + "/parent-link", PA.routeTeacherParentLink],
  ["POST", "/api/teacher/lessons/" + ID + "/parent-link", PA.routeTeacherParentLink],
  ["GET", "/api/teacher/lessons/" + ID + "/parents", PA.routeTeacherParentPreview],
  ["GET", "/api/teacher/lessons/" + ID + "/parents/previous", PA.routeTeacherParentPrevious],
  // Freigabe-Links für Kolleg:innen (Nachtrag 51): Lehrkraft legt an, listet, deaktiviert; die Ansicht ist öffentlich (Token im POST-Rumpf)
  ["GET", "/api/teacher/colleague-links", KL.routeColleagueLinks],
  ["POST", "/api/teacher/colleague-links", KL.routeColleagueLinkCreate],
  ["DELETE", "/api/teacher/colleague-links/" + ID, KL.routeColleagueLinkDelete],
  ["POST", "/api/kollegium/ansicht", KL.routeColleagueView],
  ["POST", "/api/kollegium/datei", KL.routeColleagueFile],
  ["POST", "/api/eltern/sitzung", PA.routeParentLesson],
  ["POST", "/api/eltern/verlauf", PA.routeParentPrevious],
  ["POST", "/api/eltern/datei", PA.routeParentFile],
  ["PUT", "/api/teacher/files/" + ID + "/shown", F.routeShownPut],
  ["DELETE", "/api/teacher/files/" + ID + "/shown", F.routeShownDelete],
  ["POST", "/api/teacher/lessons/" + ID + "/live-ticket", LV.routeTeacherLiveTicket],
  ["GET", "/api/teacher/lessons/" + ID + "/live", LV.routeTeacherLiveState],
  ["POST", "/api/teacher/lessons/" + ID + "/live/stop", LV.routeTeacherLiveStop],
  ["GET", "/api/teacher/lessons/" + ID + "/polls", LV.routeTeacherPolls],
  ["POST", "/api/teacher/lessons/" + ID + "/polls/reset", LV.routeTeacherPollReset],
  ["GET", "/api/teacher/lessons/" + ID + "/wippe-shares", WS.routeTeacherShares],   // freigegebene Wippen (Paket 4.H4)
  ["POST", "/api/teacher/lessons/" + ID + "/wippe-shares/delete", WS.routeTeacherShareDelete],
  // Wortwolke und Textbündel (Nachtrag 54): Stand aller Sammlungen, einen Eintrag aus- bzw. einblenden, Ergebnis löschen
  ["GET", "/api/teacher/lessons/" + ID + "/collects", LV.routeTeacherCollects],
  ["POST", "/api/teacher/lessons/" + ID + "/collects/hide", LV.routeTeacherCollectHide],
  ["POST", "/api/teacher/lessons/" + ID + "/collects/reset", LV.routeTeacherCollectReset],
  // Beamer über ein zweites Gerät (Nachtrag 15): koppeln und trennen (Lehrkraft), Beamer-Code und Live-Verbindung des Geräts (öffentlich)
  ["POST", "/api/teacher/lessons/" + ID + "/beamer", BM.routeTeacherBeamerPair],
  ["POST", "/api/teacher/lessons/" + ID + "/beamer/disconnect", BM.routeTeacherBeamerDisconnect],
  ["POST", "/api/beamer/pair", BM.routeBeamerPair],
  ["POST", "/api/beamer/pair/poll", BM.routeBeamerPoll],
  ["POST", "/api/beamer/live-ticket", BM.routeBeamerTicket],
  ["POST", "/api/beamer/live", BM.routeBeamerLive, { noDb: true }],
  // Schüler:innen
  ["POST", "/api/student/login", A.routeStudentLogin],
  ["GET", "/api/student/me", S.routeStudentMe],
  ["GET", "/api/student/me/data", WS.routeStudentData],
  ["DELETE", "/api/student/me", WS.routeStudentForget],
  ["PUT", "/api/student/profile", A.routeStudentProfile],
  ["POST", "/api/student/join", S.routeStudentJoin],
  ["POST", "/api/student/open", S.routeStudentOpen],
  ["GET", "/api/student/lessons/" + ID, S.routeStudentLesson],
  ["POST", "/api/student/files/" + ID + "/link", S.routeStudentFileLink],
  ["POST", "/api/student/lessons/" + ID + "/presentation-link", S.routeStudentPresentationLink],
  ["POST", "/api/student/lessons/" + ID + "/presentation-slides", S.routeStudentPresentationSlides],
  ["POST", "/api/student/lessons/" + ID + "/ask", S.routeStudentAsk],
  ["POST", "/api/student/lessons/" + ID + "/explain", S.routeStudentExplain],
  ["POST", "/api/student/lessons/" + ID + "/live-ticket", S.routeStudentLiveTicket],
  ["GET", "/api/student/lessons/" + ID + "/live", S.routeStudentLiveState],
  ["POST", "/api/student/lessons/" + ID + "/poll", S.routeStudentPollVote],
  ["POST", "/api/student/lessons/" + ID + "/collect", S.routeStudentCollect],   // Wortwolke bzw. Textbündel (Nachtrag 54)
  ["POST", "/api/student/lessons/" + ID + "/plenum", S.routeStudentPlenum],   // Plenums-Argumente bewerten (Nachtrag 70)
  ["POST", "/api/student/lessons/" + ID + "/wippe-share", WS.routeStudentShare],
  ["POST", "/api/student/lessons/" + ID + "/wippe-unshare", WS.routeStudentUnshare],
  // Ausliefern über signierte Links und Live-Verbindung
  ["GET", "/api/dl/" + ID, F.routeDownload],
  ["GET", "/api/base/" + ID, B.routeBaseFile],
  ["GET", "/api/slide/" + ID + "/(\\d{1,3})", F.routeSlide],
  ["GET", "/api/tafel/" + ID + "/(\\d{1,3})", F.routeTafelPhoto],   // Foto vom Tafelbild (Nachtrag 64, signierter Link)
  ["GET", "/api/card/" + ID + "/(\\d{1,2})", CA.routeCardImage],
  ["GET", "/api/podcast/" + ID, PC.routePodcastStream],    // Podcast abspielen (signierter Link, Range-Anfragen)
  ["HEAD", "/api/podcast/" + ID, PC.routePodcastStream],
  ["GET", "/api/live/" + ID, LV.routeLiveSocket],
].map(([method, pat, handler, opts]) => ({ method, re: new RegExp("^" + pat + "$"), handler, opts: opts || {} }));

const fbApi = (env) => String(env.FEIBEITSBLATT_API || DEFAULT_FB_API).replace(/\/+$/, "");

async function handleApi(request, env, ctx, path) {
  let allowed = [];
  for (const r of ROUTES) {
    const m = r.re.exec(path);
    if (!m) continue;
    if (r.method !== request.method && r.method !== "*") { allowed.push(r.method); continue; }
    const c = { request, env, db: env.DB, now: Date.now(), ip: clientIp(request), waitUntil: (p) => ctx && ctx.waitUntil && ctx.waitUntil(p) };
    if (!r.opts.noDb) {
      c.warm = schemaWarm();   // Schema schon vor dieser Anfrage angelegt (siehe db.js)
      await ensureSchema(env.DB);
      await KS.coursesReady(env.DB);   // Klassen für ältere Einheiten und Sitzungen (einmal je Prozess)
      await U.rowsReady(env.DB);   // Termine, die in älteren Einheiten nur in der Sitzung stehen (ebenso)
      if (Math.random() < 0.01) {
        c.waitUntil(env.DB.batch(cleanupStatements(env.DB, c.now)).catch(() => {}));
        c.waitUntil(PC.cleanupPodcasts(c, { sweep: true }).catch(() => {}));   // abgelaufene Podcasts und liegen gebliebene Dateien
        c.waitUntil(TR.purgeTrash(c, { budget: 8 }).catch(() => {}));   // Papierkorb (Nachtrag 74): nach 30 Tagen endgültig
      }
    }
    return r.handler(c, ...m.slice(1));
  }
  if (allowed.length) return fail(405, "method_not_allowed", "Diese Aktion ist hier nicht erlaubt.");
  return fail(404, "not_found", "Nicht gefunden.");
}

function errorResponse(e) {
  if (e instanceof HttpError) return fail(e.status, e.code, e.message, e.extra || {});
  console.error("Fehler", e && e.stack ? e.stack.split("\n").slice(0, 3).join(" ") : String(e));
  if (/D1|SQLITE|too many|limit/i.test(String(e && e.message))) return fail(503, "db_unavailable", "Die Datenbank ist gerade nicht erreichbar. Bitte später erneut versuchen.");
  return fail(500, "server_error", "Interner Fehler. Bitte erneut versuchen.");
}

function withHeaders(res, extra) {
  const h = new Headers(res.headers);
  for (const [k, v] of Object.entries(extra)) h.set(k, v);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}

/* Eingebettete Videos einer Selbstlern-Phase (Nachtrag 29 Teil B): nur der Player von youtube-nocookie.com, erst nach dem Klick der Schüler:innen –
   gleich in public/_headers und in der <meta>-CSP für GitHub Pages (scripts/build.mjs); test/unit/selbstlernview.test.mjs vergleicht alle drei */
const FRAME_SRC = "https://www.youtube-nocookie.com";
function securityHeaders(res, request, env) {
  const h = new Headers(res.headers);
  h.set("X-Content-Type-Options", "nosniff");
  h.set("Referrer-Policy", "no-referrer");
  h.set("X-Frame-Options", "DENY");
  h.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  if ((h.get("content-type") || "").includes("text/html")) {
    const host = new URL(request.url).host;
    h.set("Content-Security-Policy", [
      "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:", "font-src 'self'", "media-src 'self'",
      "connect-src 'self' wss://" + host + " ws://" + host + " " + fbApi(env), "worker-src 'self' blob:", "frame-src " + FRAME_SRC,
      "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
    ].join("; "));
    h.set("Cache-Control", "no-cache");
    h.set("X-Robots-Tag", "noindex, nofollow");   // die Seite (auch die Elternansicht) nie in Suchmaschinen
  }
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}

export default {
  /* Auftrag „nachdrucken“ der Laufzeit des eigenen Servers (Paket 1.H4 C); bei Cloudflare nie aufgerufen */
  async nachdrucken(env, opts) { return F.printPendingDesigns(env, opts); },
  /* Auftrag „podcasts“ der Laufzeit: löscht Podcasts, deren letzte Stunde vorbei ist (Umbau 4.H6) */
  async podcasts(env, now = Date.now()) { if (eingefroren(env)) return 0; await ensureSchema(env.DB); return PC.cleanupPodcasts({ db: env.DB, env, now }); },
  /* Auftrag „pruefwerte“ der Laufzeit (Paket 4.H7): Netz unter den Weckern der Live-Räume – jeder Raum entscheidet selbst, was fällig ist. Ein Raum,
     der scheitert, hält die übrigen nicht auf */
  async pruefwerte(env) {
    if (eingefroren(env) || !env.LIVE || !env.LIVE.mitVorsatz) return 0;
    const ids = env.LIVE.mitVorsatz(["pv:", "cv:", "pr:"]);
    let fehler = 0;
    for (const id of ids) {
      try { if (!(await env.LIVE.get(env.LIVE.idFromString(id)).fetch("https://live/pruefwerte", { method: "POST" })).ok) fehler++; } catch { fehler++; }
    }
    if (fehler) throw new Error("Prüfwerte: " + fehler + " Räume gescheitert");
    return ids.length;
  },
  async scheduled(controller, env) {
    if (eingefroren(env)) return;   // 2.H1: nach dem Einfrieren räumt nichts mehr auf
    await ensureSchema(env.DB);
    await env.DB.batch(cleanupStatements(env.DB, Date.now()));
    try { await R.cleanupRound({ db: env.DB, env, now: Date.now() }); } catch {}   // Dateien nach einem unterbrochenen Zurücksetzen
    try { await PC.cleanupPodcasts({ db: env.DB, env, now: Date.now() }, { sweep: true }); } catch {}   // Podcasts, deren letzte Stunde vorbei ist
    try { await TR.purgeTrash({ db: env.DB, env, now: Date.now() }); } catch {}   // Papierkorb (Nachtrag 74)
    try { await KS.assignCourses(env.DB); } catch {}   // Klassen: was noch keinen Eintrag hat, und der Spiegel für den vorigen Stand (Umbau 3.H2)
    try { await U.fillRows(env.DB); } catch {}   // Termine, die nur in der Sitzung stehen
  },
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, "") : url.pathname;
    try {
      if (path === "/mcp" || path.startsWith("/mcp/")) {
        if (eingefroren(env)) return umgezogenMcp();   // vor jedem Blick auf den Schlüssel im Pfad (2.H1)
        const tok = path.startsWith("/mcp/") ? decodeURIComponent(path.slice(5)) : "";
        const c = { request, env, db: env.DB, now: Date.now(), ip: clientIp(request), waitUntil: (p) => ctx && ctx.waitUntil && ctx.waitUntil(p) };
        await ensureSchema(env.DB);
        await KS.coursesReady(env.DB); await U.rowsReady(env.DB);
        return await M.routeMcp(c, tok);
      }
      if (path === "/api" || path.startsWith("/api/")) {
        const cors = corsHeaders(request, env);
        if (request.method === "OPTIONS") return new Response(null, { status: cors ? 204 : 403, headers: cors || {} });
        if (eingefroren(env) && !istExport(path)) return withCors(umgezogenApi(), cors);   // vor Routen und Datenbank (2.H1)
        // Elternansicht: alle Antworten (auch Fehler) nie zwischenspeichern und nie in Suchmaschinen
        const robots = path.startsWith("/api/eltern/") || path.startsWith("/api/kollegium/") ? (res) => withHeaders(res, PA.PARENT_HEADERS) : (res) => res;
        try { return withCors(robots(await handleApi(request, env, ctx, path)), cors); }
        catch (e) { return withCors(robots(errorResponse(e)), cors); }
      }
    } catch (e) { return errorResponse(e); }
    // Umgeleitet (2.H1): die Seite samt allen Dateien auf die neue Adresse; Adressen mit einem Connector-Schlüssel nie
    const um = umleitung(request, env);
    if (um) return istMcp(url.pathname) ? umgezogenMcp() : um;
    const res = await env.ASSETS.fetch(request);
    return securityHeaders(res, request, env);
  },
};
