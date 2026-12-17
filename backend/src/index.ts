import { Hono } from "hono";
import type { Env, TokenKind, User } from "./types";
import { HttpError, clean, now, sha256 } from "./lib";
import * as svc from "./service";
import * as auth from "./auth";
import { handleMcp } from "./mcp";
import { apnsConfigured } from "./apns";
import { scriptableWidget, scriptableWidgetCode } from "./scriptable";
import { openapi } from "./openapi";
import { notifyUser, rememberOrigin, vapidKeys } from "./webpush";
export { LiveRoom } from "./live";

type Ctx = { Bindings: Env; Variables: { user: User; kind: TokenKind } };
const app = new Hono<Ctx>();

app.onError((err, c) => {
  if (err instanceof HttpError) return c.json({ error: err.message }, err.status as any);
  console.error(err);
  return c.json({ error: "Something went wrong" }, 500);
});

// Private site: keep search engines out.
// (A live WebSocket answer, status 101, has fixed headers and is left alone.)
app.use("*", async (c, next) => { await next(); if (c.res.status !== 101) c.res.headers.set("X-Robots-Tag", "noindex, nofollow"); });
// API answers are always fresh: never let the phone, Scriptable or a proxy reuse an old one.
app.use("/api/*", async (c, next) => { await next(); if (c.res.status !== 101 && !c.res.headers.has("cache-control")) c.res.headers.set("cache-control", "no-store"); });
app.use("/ai/*", async (c, next) => { await next(); if (!c.res.headers.has("cache-control")) c.res.headers.set("cache-control", "no-store"); });
app.get("/health", (c) => c.json({ ok: true, app: c.env.APP_NAME, widget_push: apnsConfigured(c.env) }));
app.get("/openapi.json", (c) => c.json(openapi(new URL(c.req.url).origin)));

// ---- Sign in (private: setup code + max 2 accounts) -----------------------
app.get("/api/setup-status", async (c) => c.json(await auth.setupStatus(c.env)));
app.post("/api/signup", async (c) => c.json(await auth.signup(c.env, await c.req.json().catch(() => ({}))), 201));
app.post("/api/login", async (c) => c.json(await auth.login(c.env, await c.req.json().catch(() => ({})))));
// Forgot your passcode: the setup code lets you pick a new one.
app.post("/api/reset-passcode", async (c) => c.json(await auth.resetPasscode(c.env, await c.req.json().catch(() => ({})))));

// Instant updates: an open LEO page keeps a WebSocket here (see live.ts). Browsers can't add headers
// to a WebSocket, so the sign-in key comes in the address; only app keys (not widget or AI keys) work.
app.get("/api/live", async (c) => {
  if (c.req.header("upgrade")?.toLowerCase() !== "websocket") throw new HttpError(426, "Expected a WebSocket");
  const user = await auth.userForToken(c.env, c.req.query("token") ?? "");
  if (!user || user.kind !== "app") throw new HttpError(401, "Please sign in");
  if (!c.env.LIVE) throw new HttpError(503, "Instant updates aren't set up on this server");
  return c.env.LIVE.get(c.env.LIVE.idFromName(user.id)).fetch(c.req.raw);
});

// Which token kinds may use which routes.
//   widget tokens (pasted into Scriptable) can only read the widget, its photo and the widget's drawing code.
const WIDGET_OK = (method: string, path: string) =>
  method === "GET" && (path === "/api/widget" || path === "/api/widget-script" || path.startsWith("/api/photos/"));

app.use("/api/*", async (c, next) => {
  const user = await auth.userForToken(c.env, auth.bearer(c.req.raw));
  if (!user) throw new HttpError(401, "Please sign in");
  if (user.kind === "connector") throw new HttpError(403, "AI connector keys only work on the AI endpoints");
  if (user.kind === "widget" && !WIDGET_OK(c.req.method, c.req.path)) throw new HttpError(403, "This widget key is read-only");
  c.set("user", { id: user.id, name: user.name, created_at: user.created_at });
  c.set("kind", user.kind);
  await next();
});

app.get("/api/me", async (c) => {
  const user = c.get("user");
  const couple = await svc.coupleFor(c.env, user);
  let partner = null;
  if (couple?.user_b) {
    const pid = couple.user_a === user.id ? couple.user_b : couple.user_a;
    partner = await c.env.DB.prepare(`SELECT id, name FROM users WHERE id = ?`).bind(pid).first();
  }
  return c.json({ user, paired: Boolean(couple?.user_b), partner, together_since: couple?.together_since ?? null });
});
app.post("/api/logout", async (c) => {
  await c.env.DB.prepare(`DELETE FROM sessions WHERE token_hash = ?`).bind(await sha256(auth.bearer(c.req.raw))).run();
  return c.json({ ok: true });
});
app.post("/api/passcode", async (c) => c.json(await auth.changePasscode(c.env, c.get("user"), await c.req.json(), auth.bearer(c.req.raw))));
app.get("/api/settings", async (c) => c.json(await svc.getSettings(c.env, c.get("user"))));
app.patch("/api/settings", async (c) => c.json(await svc.updateSettings(c.env, c.get("user"), await c.req.json())));

// ---- Pairing (private mode pairs automatically; codes stay for flexibility) ----
app.post("/api/pair/invite", async (c) => c.json(await svc.createInvite(c.env, c.get("user"))));
app.post("/api/pair/join", async (c) => c.json(await svc.joinInvite(c.env, c.get("user"), (await c.req.json()).code)));
app.post("/api/couple/together-since", async (c) => c.json(await svc.setTogetherSince(c.env, c.get("user"), (await c.req.json()).date)));

// ---- Sending things to your partner ---------------------------------------
app.post("/api/notes", async (c) => {
  const b = await c.req.json();
  return c.json(await svc.sendNote(c.env, c.get("user"), b.text, b.via === "web" ? "web" : "app", b.send_at, b.notify !== false), 201);
});
app.post("/api/tap", async (c) => c.json(await svc.sendTap(c.env, c.get("user"), "web"), 201));
app.post("/api/posts/:id/react", async (c) => c.json(await svc.react(c.env, c.get("user"), c.req.param("id"), (await c.req.json().catch(() => ({}))).emoji)));
app.delete("/api/posts/:id", async (c) => c.json(await svc.cancelScheduled(c.env, c.get("user"), c.req.param("id"))));
app.post("/api/mood", async (c) => {
  const b = await c.req.json();
  return c.json(await svc.setMood(c.env, c.get("user"), b.emoji, b.label, b.via === "web" ? "web" : "app"), 201);
});
app.post("/api/photos", async (c) => {
  const type = c.req.header("content-type") ?? "";
  const kind = c.req.query("kind") === "drawing" ? "drawing" : "photo";
  const notify = c.req.query("notify") !== "0";
  return c.json(await svc.sendPhoto(c.env, c.get("user"), await c.req.arrayBuffer(), type, c.req.query("caption") || null, kind, notify), 201);
});
app.get("/api/photos/:key{.+}", async (c) => {
  const photo = await svc.photoForUser(c.env, c.get("user"), decodeURIComponent(c.req.param("key")));
  return new Response(photo.body, { headers: { "content-type": photo.contentType, "cache-control": "private, max-age=86400" } });
});
app.get("/api/feed", async (c) => c.json({ posts: await svc.feed(c.env, c.get("user"), Number(c.req.query("limit")) || 50) }));
app.get("/api/countdowns", async (c) => c.json({ countdowns: await svc.listCountdowns(c.env, c.get("user")) }));
app.post("/api/countdowns", async (c) => {
  const b = await c.req.json();
  return c.json(await svc.addCountdown(c.env, c.get("user"), b.title, b.date), 201);
});
app.delete("/api/countdowns/:id", async (c) => c.json(await svc.deleteCountdown(c.env, c.get("user"), c.req.param("id"))));

// ---- Shared lists -------------------------------------------------------------
app.get("/api/lists", async (c) => c.json(await svc.listItems(c.env, c.get("user"), c.req.query("list"))));
app.post("/api/lists/items", async (c) => { const b = await c.req.json(); return c.json(await svc.addListItem(c.env, c.get("user"), b.list, b.text), 201); });
app.patch("/api/lists/items/:id", async (c) => c.json(await svc.setListItemDone(c.env, c.get("user"), c.req.param("id"), (await c.req.json()).done)));
app.delete("/api/lists/items/:id", async (c) => c.json(await svc.deleteListItem(c.env, c.get("user"), c.req.param("id"))));

// ---- Free notifications (web push, for LEO added to the iPhone home screen) ----
app.get("/api/push/key", async (c) => c.json({ publicKey: (await vapidKeys(c.env)).publicKey }));
app.post("/api/push/subscribe", async (c) => {
  await rememberOrigin(c.env, new URL(c.req.url).origin);
  return c.json(await svc.savePushSubscription(c.env, c.get("user"), await c.req.json()), 201);
});
app.delete("/api/push/subscribe", async (c) => {
  const b = await c.req.json().catch(() => ({}));
  await c.env.DB.prepare(`DELETE FROM web_push_subs WHERE user_id = ? AND endpoint = ?`).bind(c.get("user").id, String(b.endpoint ?? "")).run();
  return c.json({ ok: true });
});
app.post("/api/push/test", async (c) => {
  const sent = await notifyUser(c.env, c.get("user").id, { title: "💌 LEO", body: "Notifications are on. This is what they'll look like.", tag: "test", url: "/" });
  return c.json({ sent });
});

// What the home screen widget shows (native widget and Scriptable widget both call this).
app.get("/api/widget", async (c) => {
  if (c.get("kind") === "widget") c.executionCtx.waitUntil(svc.markWidgetSeen(c.env, c.get("user").id, "data", c.req.query("family") ?? null).catch(() => {}));
  return c.json(await svc.widgetSnapshot(c.env, c.get("user"), new URL(c.req.url).origin));
});
// When each of your widgets last updated (shown in LEO, and as ✓ on notes that reached their widget).
app.get("/api/widget-status", async (c) => c.json(await svc.widgetStatus(c.env, c.get("user"))));
// The Scriptable widget's drawing code. The pasted loader fetches it on every run, so widget changes
// go live with each deploy and nobody pastes a new script.
app.get("/api/widget-script", (c) => {
  if (c.get("kind") === "widget") c.executionCtx.waitUntil(svc.markWidgetSeen(c.env, c.get("user").id, "code", null).catch(() => {}));
  return c.body(scriptableWidgetCode(), 200, { "content-type": "application/javascript; charset=utf-8", "cache-control": "no-store" });
});

app.post("/api/push-tokens", async (c) => {
  const b = await c.req.json();
  const kind = b.kind === "widget" ? "widget" : "app";
  await c.env.DB.prepare(
    `INSERT INTO push_tokens (token, user_id, kind, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(token) DO UPDATE SET user_id = excluded.user_id, kind = excluded.kind, updated_at = excluded.updated_at`
  ).bind(clean(b.token, 200, "token"), c.get("user").id, kind, now()).run();
  return c.json({ ok: true });
});

// ---- Keys you make in Settings ----------------------------------------------
// Scriptable widget: a read-only key, returned inside a ready-to-paste loader script.
app.post("/api/widget-keys", async (c) => {
  const token = await auth.issueToken(c.env, c.get("user").id, "widget", "Scriptable widget");
  return c.json({ script: scriptableWidget(new URL(c.req.url).origin, token) }, 201);
});
// AI connector for Claude and ChatGPT.
app.post("/api/connector-tokens", async (c) => {
  const token = await auth.issueToken(c.env, c.get("user").id, "connector", "AI connector");
  const origin = new URL(c.req.url).origin;
  return c.json({
    url: `${origin}/mcp/${token}`,
    key: token,
    openapi_url: `${origin}/openapi.json`,
    note: "Anyone with this link or key can post as you, so keep it private.",
  }, 201);
});
// Turn off every widget key and AI link for your account.
app.delete("/api/keys", async (c) => {
  await c.env.DB.prepare(`DELETE FROM sessions WHERE user_id = ? AND kind IN ('connector', 'widget')`).bind(c.get("user").id).run();
  return c.json({ ok: true });
});

// ---- AI connector: MCP (Claude, ChatGPT) ------------------------------------
async function connectorUser(env: Env, token: string): Promise<User> {
  const user = await auth.userForToken(env, token);
  if (!user || user.kind !== "connector") throw new HttpError(401, "Unknown or revoked connector key");
  return { id: user.id, name: user.name, created_at: user.created_at };
}
app.all("/mcp/:token", async (c) => handleMcp(c.env, await connectorUser(c.env, c.req.param("token")), c.req.raw));
app.all("/mcp", async (c) => handleMcp(c.env, await connectorUser(c.env, auth.bearer(c.req.raw)), c.req.raw));

// ---- AI connector: plain HTTP (ChatGPT custom GPT actions, iPhone Shortcuts) ----
app.use("/ai/*", async (c, next) => { c.set("user", await connectorUser(c.env, auth.bearer(c.req.raw))); await next(); });
const viaOf = (b: any) => (b?.via === "shortcut" ? "shortcut" : "ai");
app.post("/ai/note", async (c) => {
  const b = await c.req.json();
  const r = await svc.sendNote(c.env, c.get("user"), b.text, viaOf(b), b.send_at, b.notify !== false);
  return c.json({
    ok: true, id: r.post.id, scheduled: r.scheduled, show_at: r.scheduled ? new Date(r.post.show_at!).toISOString() : null,
    message: r.scheduled ? `Scheduled for ${new Date(r.post.show_at!).toISOString()} (UTC). Your partner sees it then.` : "Sent to your partner's widget.",
  });
});
app.post("/ai/thinking-of-you", async (c) => { const b = await c.req.json().catch(() => ({})); await svc.sendTap(c.env, c.get("user"), viaOf(b)); return c.json({ ok: true, message: "Sent a thinking-of-you." }); });
app.post("/ai/react", async (c) => { const b = await c.req.json().catch(() => ({})); return c.json({ ok: true, ...(await svc.reactToLatest(c.env, c.get("user"), b.emoji)) }); });
app.get("/ai/lists", async (c) => c.json(await svc.listItems(c.env, c.get("user"), c.req.query("list"))));
app.post("/ai/list", async (c) => { const b = await c.req.json(); return c.json({ ok: true, item: await svc.addListItem(c.env, c.get("user"), b.list, b.text, "ai") }); });
app.post("/ai/list/check", async (c) => { const b = await c.req.json(); return c.json({ ok: true, ...(await svc.setListItemDone(c.env, c.get("user"), b.id, b.done ?? true)) }); });
app.post("/ai/mood", async (c) => { const b = await c.req.json(); await svc.setMood(c.env, c.get("user"), b.emoji, b.label, viaOf(b)); return c.json({ ok: true, message: "Mood updated." }); });
app.post("/ai/countdown", async (c) => { const b = await c.req.json(); return c.json({ ok: true, countdown: await svc.addCountdown(c.env, c.get("user"), b.title, b.date) }); });
app.get("/ai/widget", async (c) => c.json(await svc.widgetSnapshot(c.env, c.get("user"), new URL(c.req.url).origin)));
app.get("/ai/recent", async (c) => {
  const me = c.get("user");
  const posts = await svc.feed(c.env, me, 15);
  return c.json({ posts: posts.map((p) => svc.describePost(p, me)) });
});

export default {
  fetch: app.fetch,
  // Cron (every minute, free): delivers scheduled notes and tidies up.
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(svc.runScheduled(env));
  },
};
