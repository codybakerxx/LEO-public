import { DurableObject } from "cloudflare:workers";
import type { Env } from "./types";

// Instant updates for the LEO website and home screen web app.
// Each person has one small "room" (a Durable Object, free on Cloudflare's plan). While LEO is open,
// the page keeps a WebSocket to its room. When something changes for that person, the server pings the
// room and every open page reloads its data at once, instead of waiting for the next check.
// Hibernation means an idle room costs nothing while it waits.
export class LiveRoom extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Keep-alive pings are answered without waking the room.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === "/count") return Response.json({ open: this.ctx.getWebSockets().length });
    if (url.pathname === "/changed") {
      const msg = JSON.stringify({ type: "changed", what: url.searchParams.get("what") ?? "", at: Date.now() });
      for (const ws of this.ctx.getWebSockets()) {
        try { ws.send(msg); } catch { /* closed while sending */ }
      }
      return new Response("ok");
    }
    if (req.headers.get("Upgrade")?.toLowerCase() !== "websocket") return new Response("Expected a WebSocket", { status: 426 });
    // A person rarely has more than a few devices open; drop the oldest if something leaks.
    const open = this.ctx.getWebSockets();
    if (open.length >= 8) try { open[0].close(1000, "Too many open pages"); } catch {}
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  async webSocketMessage() { /* pages only send "ping", answered automatically */ }
  async webSocketClose(ws: WebSocket, code: number, reason: string) { try { ws.close(code, reason); } catch {} }
  async webSocketError(ws: WebSocket) { try { ws.close(1011, "error"); } catch {} }
}

/** Tell every open LEO page of this person that something changed. Never throws. */
export async function tellLive(env: Env, userId: string, what = "") {
  if (!env.LIVE) return;
  try {
    const stub = env.LIVE.get(env.LIVE.idFromName(userId));
    await stub.fetch(`https://live/changed?what=${encodeURIComponent(what)}`, { method: "POST" });
  } catch (e) { console.warn("live update failed", e); }
}

/** True while this person has LEO open somewhere (a live page connected). Never throws. */
export async function isLive(env: Env, userId: string): Promise<boolean> {
  if (!env.LIVE) return false;
  try {
    const r = await env.LIVE.get(env.LIVE.idFromName(userId)).fetch("https://live/count");
    return ((await r.json()) as { open: number }).open > 0;
  } catch { return false; }
}
