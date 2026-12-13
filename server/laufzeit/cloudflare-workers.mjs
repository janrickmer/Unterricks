// cloudflare-workers.mjs – was der Worker aus „cloudflare:workers“ braucht (geladen über haken.mjs): die Basisklasse der Durable Objects
// (worker/live.js: class LiveRoom extends DurableObject). Die Räume selbst stellt raeume.mjs bereit (env.LIVE), WebSocketPair,
// WebSocketRequestResponsePair und die Antwort mit Status 101 ws.mjs (installiereGlobale) – beide seit Paket 1.H3.
export class DurableObject {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; }
}
