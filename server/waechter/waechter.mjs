// waechter.mjs – der Wächter (Paket 1.H6, ZIELBILD 5): läuft alle 30 Minuten in GitHub Actions, prüft /api/health und das Alter der
// Statusseite samt dem Feld „Dienste“. Bei Ausfall öffnet er ein Issue mit festem Titel und festem Text (ohne Inhalte vom Server) – kein zweites, solange eines offen
// ist – und schließt es bei Erholung. Sein Protokoll enthält nur Namen und Statuscodes (die Protokolle von Actions sind öffentlich).
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const TITEL = "Wächter: Server nicht erreichbar";
export const TEXT = "Der Wächter hat bemerkt, dass der Server nicht wie erwartet antwortet. Bitte sehen Sie auf der Statusseite nach: " +
  "https://test.unterricks.de/status/ – dieses Issue schließt sich von selbst, sobald der Server wieder antwortet.";
export const MAX_ALTER_MS = 60 * 60e3;   // die Statusseite erneuert sich etwa alle zwei Minuten; ein langer Lauf (Systemebene, Lasttest) darf sie bis zu einer Stunde liegen lassen

/** Ziele prüfen → {ok, zeilen} (Zeilen nur mit Namen, Pfad und Statuscode bzw. „veraltet“) */
export async function pruefeZiele({ ziele, holen = fetch, jetzt = Date.now(), timeoutMs = 20e3 }) {
  const zeilen = []; let ok = true;
  const hole = async (url) => { try { return await holen(url, { redirect: "manual", signal: AbortSignal.timeout(timeoutMs), headers: { "user-agent": "unterricks-waechter" } }); } catch { return null; } };
  for (const name of ziele) {
    if (!/^[a-z0-9.-]+$/.test(name)) throw new Error("Ziel ungültig");
    const h = await hole("https://" + name + "/api/health");
    zeilen.push(name + " /api/health " + (h ? h.status : "keine Antwort"));
    if (!h || h.status !== 200) ok = false;
    const s = await hole("https://" + name + "/status/status.json");
    let frisch = false, dienste = null;
    if (s && s.status === 200) {
      try {
        const j = await s.json(); frisch = Number.isFinite(j.erzeugt) && jetzt - j.erzeugt <= MAX_ALTER_MS && j.erzeugt <= jetzt + 5 * 60e3;
        // „Dienste“ (seit #28): das Ausrollen fragt systemd und beide Instanzen über ihren Socket – so meldet der Wächter auch eine Instanz „live“, die nicht antwortet
        // Die Seite erneuern auch die Sicherung und ein Lauf, der die Systemebene aktualisiert – das Feld selbst muss deshalb ebenfalls frisch sein.
        const d = j.dienste;
        if (d && typeof d === "object") {
          if (!Number.isFinite(d.zeit) || jetzt - d.zeit > MAX_ALTER_MS) dienste = "veraltet";
          else dienste = !(Array.isArray(d.inaktiv) && d.inaktiv.length) && d.antwort?.live !== false && d.antwort?.test !== false ? "in Ordnung" : "nicht in Ordnung";
        }
      } catch {}
    }
    zeilen.push(name + " /status/status.json " + (s ? s.status : "keine Antwort") + (s && s.status === 200 ? (frisch ? " aktuell" : " veraltet") : ""));
    if (!frisch) ok = false;
    if (frisch && dienste !== null) { zeilen.push(name + " Dienste " + dienste); if (dienste !== "in Ordnung") ok = false; }
  }
  return { ok, zeilen };
}

/** api: {offene() → [{number, title, pull_request?}], oeffne(titel, text), schliesse(nummer)} → "geöffnet" | "geschlossen" | "unverändert" */
export async function waechter({ ziele, api, holen, jetzt, log = console.log }) {
  const r = await pruefeZiele({ ziele, holen, jetzt });
  for (const z of r.zeilen) log(z);
  // nur eigene Issues (vom Actions-Bot): ein fremdes mit demselben Titel unterdrückt die Meldung nicht und wird nicht geschlossen
  const offen = (await api.offene()).filter((i) => i.title === TITEL && !i.pull_request && i.user?.login === "github-actions[bot]");
  if (!r.ok && offen.length === 0) { await api.oeffne(TITEL, TEXT); log("Issue geöffnet"); return "geöffnet"; }
  if (r.ok && offen.length) { for (const i of offen) await api.schliesse(i.number); log("Issue geschlossen"); return "geschlossen"; }
  log(r.ok ? "alles in Ordnung" : "Issue ist schon offen");
  return "unverändert";
}

/** REST-Schnittstelle von GitHub für die Issues dieses Repositorys */
export function githubApi({ repo, token, holen = fetch }) {
  const rufe = async (methode, pfad, body) => {
    const r = await holen("https://api.github.com/repos/" + repo + pfad, { method: methode, headers: { authorization: "Bearer " + token, accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", "user-agent": "unterricks-waechter" },
      body: body ? JSON.stringify(body) : undefined });
    if (!r.ok) throw new Error("GitHub antwortet mit " + r.status);
    return r.json();
  };
  return {
    offene: () => rufe("GET", "/issues?state=open&per_page=100"),
    oeffne: (title, text) => rufe("POST", "/issues", { title, body: text }),
    schliesse: (n) => rufe("PATCH", "/issues/" + Number(n), { state: "closed", state_reason: "completed" }),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const k = JSON.parse(readFileSync(new URL("./ziele.json", import.meta.url), "utf8"));
  if (!k.aktiv) { console.log("Wächter noch nicht eingeschaltet (server/waechter/ziele.json)."); process.exit(0); }
  const repo = process.env.GITHUB_REPOSITORY, token = process.env.GITHUB_TOKEN;
  if (!repo || !token) { console.error("GITHUB_REPOSITORY oder GITHUB_TOKEN fehlt."); process.exit(2); }
  try { await waechter({ ziele: k.ziele, api: githubApi({ repo, token }) }); }
  catch (e) { console.error("Wächter: " + (e && e.message ? e.message.replace(/[^\wäöüÄÖÜß .:-]/g, "") : "Fehler")); process.exit(1); }
}
