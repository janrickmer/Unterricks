// cloudflare-workers.mjs – was der Worker aus „cloudflare:workers“ braucht (geladen über haken.mjs). Paket 1.H2: nur die Basisklasse der
// Durable Objects (worker/live.js: class LiveRoom extends DurableObject). Die Live-Räume selbst (env.LIVE, WebSockets) baut Paket 1.H3.
export class DurableObject {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; }
}
