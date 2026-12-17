// LEO AI connector: a small Model Context Protocol (MCP) server over Streamable HTTP.
// Add  https://<your-leo-domain>/mcp/<connector token>  as a custom connector in Claude
// (or any MCP-capable assistant) and you can say "send Sam a good-morning note on LEO",
// "schedule a note for 7am", "add sushi to our date ideas" or "heart Sam's last note".
//
// Works in Claude (custom connector) and ChatGPT (custom MCP app). Auth: a secret connector token,
// either in the URL (/mcp/<token>) or as "Authorization: Bearer <token>" (/mcp).
// Each person makes their own in LEO's settings and can revoke it any time.
import type { Env, User } from "./types";
import { HttpError } from "./lib";
import * as svc from "./service";

const PROTOCOL_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26"];

const tools = [
  {
    name: "send_note",
    description: "Send a short note to the user's partner. It appears on the partner's LEO home screen widget and as a notification. Write it in the user's own voice, first person. Keep it under 280 characters. To schedule it (\"send this at 7am tomorrow\"), set send_at: a local time like 2026-12-13T07:00 is read in the user's time zone, which get_widget reports.",
    annotations: { title: "Send a note", readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    inputSchema: { type: "object", properties: { text: { type: "string", maxLength: 280 }, send_at: { type: "string", description: "Optional. When the partner should see it, e.g. 2026-12-13T07:00" }, notify: { type: "boolean", description: "Optional. false = send quietly: it updates the partner's widget but no notification pops up. Only when the user asks for a quiet note." } }, required: ["text"] },
  },
  {
    name: "send_thinking_of_you",
    description: "Send a wordless 'thinking of you' to the partner: a heart on their widget and a notification.",
    annotations: { title: "Send a thinking-of-you", readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "react_to_latest",
    description: "React to the partner's most recent note, photo, doodle or thinking-of-you. Default emoji is a red heart.",
    annotations: { title: "React to their latest post", readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: { type: "object", properties: { emoji: { type: "string" } } },
  },
  {
    name: "add_list_item",
    description: "Add an item to one of the couple's shared lists, such as Bucket list, Date ideas or Groceries (or a new list name).",
    annotations: { title: "Add to a shared list", readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    inputSchema: { type: "object", properties: { list: { type: "string", maxLength: 30 }, text: { type: "string", maxLength: 140 } }, required: ["list", "text"] },
  },
  {
    name: "get_lists",
    description: "Read the couple's shared lists. Optionally just one list by name. Items have ids for check_list_item.",
    annotations: { title: "Read shared lists", readOnlyHint: true, openWorldHint: false },
    inputSchema: { type: "object", properties: { list: { type: "string" } } },
  },
  {
    name: "check_list_item",
    description: "Tick a shared list item off (done: true, the default) or put it back (done: false). Use an id from get_lists.",
    annotations: { title: "Tick off a list item", readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: { type: "object", properties: { id: { type: "string" }, done: { type: "boolean" } }, required: ["id"] },
  },
  {
    name: "set_mood",
    description: "Set the user's current mood, shown on the partner's widget as an emoji and an optional short label.",
    annotations: { title: "Set my mood", readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: { type: "object", properties: { emoji: { type: "string" }, label: { type: "string", maxLength: 60 } }, required: ["emoji"] },
  },
  {
    name: "add_countdown",
    description: "Add a shared countdown (a trip, anniversary, date night) that both partners see. date is YYYY-MM-DD.",
    annotations: { title: "Add a countdown", readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    inputSchema: { type: "object", properties: { title: { type: "string" }, date: { type: "string" } }, required: ["title", "date"] },
  },
  {
    name: "get_widget",
    description: "Read what is on the user's LEO widget right now: the partner's latest note, mood and photo, days together and the next countdown.",
    annotations: { title: "Read my widget", readOnlyHint: true, openWorldHint: false },
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "recent_activity",
    description: "List the couple's most recent LEO posts (notes, moods, photos, doodles, thinking-of-yous), newest first, including the user's own scheduled notes.",
    annotations: { title: "Recent activity", readOnlyHint: true, openWorldHint: false },
    inputSchema: { type: "object", properties: { limit: { type: "number", minimum: 1, maximum: 50 } } },
  },
];

type Rpc = { jsonrpc: "2.0"; id?: string | number | null; method: string; params?: any };

async function callTool(env: Env, user: User, origin: string, name: string, args: any) {
  switch (name) {
    case "send_note": {
      const r = await svc.sendNote(env, user, args?.text, "ai", args?.send_at, args?.notify !== false);
      return r.scheduled ? `Scheduled. Your partner will see it at ${new Date(r.post.show_at!).toISOString()} (UTC).` : "Sent. It will show on your partner's widget.";
    }
    case "send_thinking_of_you": { await svc.sendTap(env, user, "ai"); return "Sent a thinking-of-you."; }
    case "react_to_latest": { const r = await svc.reactToLatest(env, user, args?.emoji); return `Reacted ${r.reaction} to their latest post.`; }
    case "add_list_item": { const i = await svc.addListItem(env, user, args?.list, args?.text, "ai"); return `Added "${i.text}" to ${i.list}.`; }
    case "get_lists": {
      const { lists, items } = await svc.listItems(env, user, args?.list);
      return JSON.stringify({ lists, items: items.map((i) => ({ id: i.id, list: i.list, text: i.text, done: Boolean(i.done) })) }, null, 2);
    }
    case "check_list_item": { const r = await svc.setListItemDone(env, user, args?.id, args?.done ?? true); return r.done ? "Ticked off." : "Put back on the list."; }
    case "set_mood": { await svc.setMood(env, user, args?.emoji, args?.label, "ai"); return "Mood updated."; }
    case "add_countdown": { const c = await svc.addCountdown(env, user, args?.title, args?.date); return `Countdown "${c.title}" added for ${c.date}.`; }
    case "get_widget": {
      const snap: any = await svc.widgetSnapshot(env, user, origin);
      delete snap.theme;
      if (snap.photo) delete snap.photo.url; // the AI can't open it without the key
      const s = await svc.getSettings(env, user);
      return JSON.stringify({ ...snap, now: new Date().toISOString(), your_time_zone: s.time_zone ?? "unknown (treat times as UTC)" }, null, 2);
    }
    case "recent_activity": {
      const posts = await svc.feed(env, user, Number(args?.limit) || 10);
      return JSON.stringify(posts.map((p) => svc.describePost(p, user)), null, 2);
    }
    default: throw new HttpError(404, `Unknown tool: ${name}`);
  }
}

async function handleOne(env: Env, user: User, origin: string, msg: Rpc) {
  const ok = (result: unknown) => ({ jsonrpc: "2.0", id: msg.id ?? null, result });
  switch (msg.method) {
    case "initialize": {
      const asked = msg.params?.protocolVersion;
      return ok({
        protocolVersion: PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0],
        capabilities: { tools: {} },
        serverInfo: { name: "leo", title: "LEO", version: "0.3.0" },
        instructions: "LEO puts notes, moods, countdowns and shared lists on a couple's iPhone home screen widgets, and notifies the partner. Anything you send appears to the user's partner as coming from the user, so only send what the user asked you to send, and show them the words first if they didn't give them.",
      });
    }
    case "ping": return ok({});
    case "tools/list": return ok({ tools });
    case "tools/call": {
      try {
        const text = await callTool(env, user, origin, msg.params?.name, msg.params?.arguments ?? {});
        return ok({ content: [{ type: "text", text }] });
      } catch (e) {
        return ok({ isError: true, content: [{ type: "text", text: e instanceof Error ? e.message : "Something went wrong" }] });
      }
    }
    default:
      return { jsonrpc: "2.0", id: msg.id ?? null, error: { code: -32601, message: `Method not found: ${msg.method}` } };
  }
}

export async function handleMcp(env: Env, user: User, req: Request): Promise<Response> {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405, headers: { allow: "POST" } });
  const origin = new URL(req.url).origin;
  let body: Rpc | Rpc[];
  try { body = await req.json(); } catch { return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400 }); }
  const batch = Array.isArray(body) ? body : [body];
  const responses = [];
  for (const msg of batch) {
    if (msg.id === undefined) continue; // notifications (e.g. notifications/initialized) need no reply
    responses.push(await handleOne(env, user, origin, msg));
  }
  if (!responses.length) return new Response(null, { status: 202 });
  return Response.json(Array.isArray(body) ? responses : responses[0]);
}
