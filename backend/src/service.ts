// Core LEO actions. The REST API (website + app), the Scriptable widget and the AI connector
// all call these, so a note sent from Claude behaves exactly like one typed on the website.
import type { Couple, Countdown, Env, ListItem, Post, User, WidgetTap } from "./types";
import { HttpError, clean, isIsoDate, newId, newInviteCode, now } from "./lib";
import { pushWidgetReload as apnsWidgetReload } from "./apns";
import { isLive, tellLive } from "./live";
import { notifyUser, type PushMessage } from "./webpush";
import { themeFor, THEMES } from "./themes";
import { isHourMinute, minutesLeftInWindow, parseSendAt, validTimeZone } from "./time";

const INVITE_TTL_MS = 48 * 60 * 60 * 1000;
const MAX_SCHEDULE_MS = 60 * 86_400_000;   // schedule notes up to 60 days ahead
const KEEP_IMAGES = 40;                     // older photos and doodles are tidied away to stay well inside the free plan
const TAP_SHOWS_MS = 12 * 3_600_000;        // a "thinking of you" shows on the widget for 12 hours
const REACTION_SHOWS_MS = 48 * 3_600_000;
const VISIBLE = `COALESCE(show_at, created_at)`;
const WIDGET_TAPS: WidgetTap[] = ["site", "refresh", "app"];

/** Something changed for this person: open LEO pages update at once (free), and the native widget
 *  reloads too if the paid Apple push is set up. The Scriptable widget can't be pushed; iOS refreshes it. */
async function pushWidgetReload(env: Env, userId: string, what = "") {
  await Promise.all([apnsWidgetReload(env, userId), tellLive(env, userId, what)]);
}
const tellBoth = (env: Env, a: string, b: string, what: string) => Promise.all([pushWidgetReload(env, a, what), pushWidgetReload(env, b, what)]);

export async function coupleFor(env: Env, user: User): Promise<Couple | null> {
  return env.DB.prepare(`SELECT * FROM couples WHERE user_a = ? OR user_b = ? ORDER BY created_at DESC LIMIT 1`)
    .bind(user.id, user.id).first<Couple>();
}

async function requirePaired(env: Env, user: User): Promise<{ couple: Couple; partnerId: string }> {
  const couple = await coupleFor(env, user);
  if (!couple || !couple.user_b) throw new HttpError(409, "You're not paired with a partner yet");
  return { couple, partnerId: couple.user_a === user.id ? couple.user_b : couple.user_a };
}

export async function createInvite(env: Env, user: User) {
  let couple = await coupleFor(env, user);
  if (couple?.user_b) throw new HttpError(409, "You're already paired");
  if (!couple) {
    couple = { id: newId("cpl"), user_a: user.id, user_b: null, together_since: null, created_at: now() };
    await env.DB.prepare(`INSERT INTO couples (id, user_a, created_at) VALUES (?, ?, ?)`).bind(couple.id, user.id, couple.created_at).run();
  }
  await env.DB.prepare(`DELETE FROM invites WHERE couple_id = ?`).bind(couple.id).run();
  const code = newInviteCode();
  const expires_at = now() + INVITE_TTL_MS;
  await env.DB.prepare(`INSERT INTO invites (code, couple_id, expires_at) VALUES (?, ?, ?)`).bind(code, couple.id, expires_at).run();
  return { code, expires_at };
}

export async function joinInvite(env: Env, user: User, rawCode: unknown) {
  const code = clean(rawCode, 12, "code").toUpperCase();
  const invite = await env.DB.prepare(`SELECT * FROM invites WHERE code = ?`).bind(code).first<{ couple_id: string; expires_at: number }>();
  if (!invite || invite.expires_at < now()) throw new HttpError(404, "That code didn't work. Ask your partner for a new one.");
  const couple = await env.DB.prepare(`SELECT * FROM couples WHERE id = ?`).bind(invite.couple_id).first<Couple>();
  if (!couple || couple.user_b) throw new HttpError(409, "That code has already been used");
  if (couple.user_a === user.id) throw new HttpError(400, "That's your own code. Send it to your partner.");
  const mine = await coupleFor(env, user);
  if (mine?.user_b) throw new HttpError(409, "You're already paired");
  if (mine) await env.DB.prepare(`DELETE FROM couples WHERE id = ? AND user_b IS NULL`).bind(mine.id).run();
  await env.DB.batch([
    env.DB.prepare(`UPDATE couples SET user_b = ? WHERE id = ?`).bind(user.id, couple.id),
    env.DB.prepare(`DELETE FROM invites WHERE couple_id = ?`).bind(couple.id),
  ]);
  await pushWidgetReload(env, couple.user_a);
  return { couple_id: couple.id };
}

export async function setTogetherSince(env: Env, user: User, date: unknown) {
  const { couple, partnerId } = await requirePaired(env, user);
  if (!isIsoDate(date)) throw new HttpError(400, "date must look like 2024-02-14");
  await env.DB.prepare(`UPDATE couples SET together_since = ? WHERE id = ?`).bind(date, couple.id).run();
  await Promise.all([pushWidgetReload(env, partnerId), pushWidgetReload(env, user.id)]);
  return { together_since: date };
}

// ---- Posts: notes, moods, photos, doodles, thinking-of-you taps -------------

function messageFor(post: Post, name: string): PushMessage | null {
  const tag = post.kind;
  switch (post.kind) {
    case "note": return { title: `💌 ${name}`, body: post.text ?? "", tag };
    case "photo": return { title: `📸 ${name} sent a photo`, body: post.text ?? "Open LEO to see it", tag };
    case "drawing": return { title: `🎨 ${name} drew you something`, body: post.text ?? "Open LEO to see it", tag };
    case "tap": return { title: `💗 ${name} is thinking of you`, body: "Tap to send one back", tag };
    default: return null; // moods update the widget quietly
  }
}

async function tellPartner(env: Env, partnerId: string, post: Post, senderName: string) {
  const msg = messageFor(post, senderName);
  if (msg) await notifyUser(env, partnerId, { ...msg, url: "/" });
}

async function addPost(env: Env, user: User, post: Partial<Post> & { kind: string }, via: string, showAt: number | null = null, notify = true) {
  const { couple, partnerId } = await requirePaired(env, user);
  const created = now();
  const scheduled = showAt != null && showAt > created + 60_000;
  if (scheduled && showAt! > created + MAX_SCHEDULE_MS) throw new HttpError(400, "Notes can be scheduled up to 60 days ahead");
  const row: Post = {
    id: newId("pst"), couple_id: couple.id, author_id: user.id, kind: post.kind,
    text: post.text ?? null, emoji: post.emoji ?? null, media_key: post.media_key ?? null, via, created_at: created,
    show_at: scheduled ? showAt : null, notified: scheduled ? 0 : 1, reaction: null, reacted_at: null, quiet: notify ? 0 : 1,
  };
  await env.DB.prepare(
    `INSERT INTO posts (id, couple_id, author_id, kind, text, emoji, media_key, via, created_at, show_at, notified, quiet) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(row.id, row.couple_id, row.author_id, row.kind, row.text, row.emoji, row.media_key, row.via, row.created_at, row.show_at, row.notified, row.quiet).run();
  if (!scheduled) {
    // Quiet posts skip the notification; the widget and open LEO pages still update.
    if (notify) await tellPartner(env, partnerId, row, user.name);
    await tellBoth(env, partnerId, user.id, "post");
  } else await pushWidgetReload(env, user.id, "post");
  return { post: row, scheduled };
}

async function timeZoneOf(env: Env, userId: string) {
  return (await env.DB.prepare(`SELECT time_zone FROM users WHERE id = ?`).bind(userId).first<{ time_zone: string | null }>())?.time_zone ?? null;
}

export async function sendNote(env: Env, user: User, text: unknown, via = "app", sendAt?: unknown, notify = true) {
  const body = clean(text, 280, "text");
  const showAt = sendAt == null || sendAt === "" ? null : parseSendAt(sendAt, await timeZoneOf(env, user.id));
  if (showAt != null && showAt < now() - 5 * 60_000) throw new HttpError(400, "That time has already passed");
  return addPost(env, user, { kind: "note", text: body }, via, showAt, notify);
}

export const setMood = (env: Env, user: User, emoji: unknown, label: unknown, via = "app") =>
  addPost(env, user, { kind: "mood", emoji: clean(emoji, 16, "emoji"), text: label == null || label === "" ? null : clean(label, 60, "label") }, via);

export const sendTap = (env: Env, user: User, via = "app") => addPost(env, user, { kind: "tap", emoji: "💗" }, via);

export async function sendPhoto(env: Env, user: User, body: ArrayBuffer, contentType: string, caption: string | null, kind: "photo" | "drawing" = "photo", notify = true) {
  if (!/^image\/(jpeg|png|heic|webp)$/.test(contentType)) throw new HttpError(415, "Photos must be JPEG, PNG, HEIC or WebP");
  if (body.byteLength > 5 * 1024 * 1024) throw new HttpError(413, "Photos must be 5 MB or smaller");
  if (!body.byteLength) throw new HttpError(400, "The picture was empty");
  const { couple } = await requirePaired(env, user);
  const key = `${couple.id}/${newId(kind === "drawing" ? "drw" : "img")}`;
  await env.PHOTOS.put(key, body, { metadata: { contentType } });
  const result = await addPost(env, user, { kind, media_key: key, text: caption ? clean(caption, 140, "caption") : null }, "app", null, notify);
  await tidyImages(env, couple.id);
  return result;
}

/** Keeps only the newest pictures, so storage stays far inside Cloudflare's free limits. */
async function tidyImages(env: Env, coupleId: string) {
  const { results } = await env.DB.prepare(
    `SELECT id, media_key FROM posts WHERE couple_id = ? AND media_key IS NOT NULL ORDER BY created_at DESC LIMIT 20 OFFSET ?`
  ).bind(coupleId, KEEP_IMAGES).all<{ id: string; media_key: string }>();
  for (const r of results) {
    await env.PHOTOS.delete(r.media_key);
    await env.DB.prepare(`UPDATE posts SET media_key = NULL WHERE id = ?`).bind(r.id).run();
  }
}

/** Heart (or any emoji) on one of your partner's posts. emoji null takes it off. */
export async function react(env: Env, user: User, postId: unknown, emoji: unknown) {
  const { couple, partnerId } = await requirePaired(env, user);
  const id = clean(postId, 64, "post");
  const post = await env.DB.prepare(`SELECT * FROM posts WHERE id = ? AND couple_id = ?`).bind(id, couple.id).first<Post>();
  if (!post || (post.show_at ?? post.created_at) > now()) throw new HttpError(404, "That post isn't there");
  if (post.author_id === user.id) throw new HttpError(400, "You can only react to your partner's posts");
  const value = emoji == null || emoji === "" ? null : clean(emoji, 16, "emoji");
  await env.DB.prepare(`UPDATE posts SET reaction = ?, reacted_at = ? WHERE id = ?`).bind(value, value ? now() : null, id).run();
  if (value && !post.reaction) {
    const what = post.kind === "tap" ? "thinking of you" : post.kind === "drawing" ? "doodle" : post.kind;
    await notifyUser(env, partnerId, { title: `${value} ${user.name} reacted to your ${what}`, body: post.text ?? "", tag: "reaction", url: "/" });
  }
  await tellBoth(env, partnerId, user.id, "reaction");
  return { id, reaction: value };
}

/** Reacts to the partner's most recent post (used by the AI connector: "heart Sam's last note"). */
export async function reactToLatest(env: Env, user: User, emoji: unknown) {
  const { couple, partnerId } = await requirePaired(env, user);
  const latest = await env.DB.prepare(`SELECT id FROM posts WHERE couple_id = ? AND author_id = ? AND ${VISIBLE} <= ? AND kind != 'mood' ORDER BY ${VISIBLE} DESC LIMIT 1`)
    .bind(couple.id, partnerId, now()).first<{ id: string }>();
  if (!latest) throw new HttpError(404, "Your partner hasn't sent anything yet");
  return react(env, user, latest.id, emoji ?? "❤️");
}

export async function cancelScheduled(env: Env, user: User, postId: unknown) {
  const id = clean(postId, 64, "post");
  const r = await env.DB.prepare(`DELETE FROM posts WHERE id = ? AND author_id = ? AND notified = 0 AND show_at > ?`).bind(id, user.id, now()).run();
  if (!r.meta.changes) throw new HttpError(404, "That scheduled note isn't there anymore");
  await pushWidgetReload(env, user.id, "post");
  return { ok: true };
}

/** Cron: delivers scheduled notes whose time has come, and tidies up. */
export async function runScheduled(env: Env) {
  const { results } = await env.DB.prepare(`SELECT * FROM posts WHERE notified = 0 AND show_at <= ? LIMIT 50`).bind(now()).all<Post>();
  for (const post of results) {
    await env.DB.prepare(`UPDATE posts SET notified = 1 WHERE id = ?`).bind(post.id).run();
    const couple = await env.DB.prepare(`SELECT * FROM couples WHERE id = ?`).bind(post.couple_id).first<Couple>();
    const author = await env.DB.prepare(`SELECT name FROM users WHERE id = ?`).bind(post.author_id).first<{ name: string }>();
    if (!couple?.user_b || !author) continue;
    const partnerId = couple.user_a === post.author_id ? couple.user_b : couple.user_a;
    if (!post.quiet) await tellPartner(env, partnerId, post, author.name);
    await tellBoth(env, partnerId, post.author_id, "post");
  }
  await env.DB.prepare(`DELETE FROM login_failures WHERE at < ?`).bind(now() - 86_400_000).run();
  return { delivered: results.length };
}

// ---- Countdowns ----------------------------------------------------------------

export async function addCountdown(env: Env, user: User, title: unknown, date: unknown) {
  const { couple, partnerId } = await requirePaired(env, user);
  if (!isIsoDate(date)) throw new HttpError(400, "date must look like 2026-02-14");
  const row: Countdown = { id: newId("cd"), couple_id: couple.id, title: clean(title, 60, "title"), date, created_by: user.id, created_at: now() };
  await env.DB.prepare(`INSERT INTO countdowns (id, couple_id, title, date, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)`)
    .bind(row.id, row.couple_id, row.title, row.date, row.created_by, row.created_at).run();
  const days = Math.round((Date.parse(date) - Date.parse(new Date().toISOString().slice(0, 10))) / 86_400_000);
  await notifyUser(env, partnerId, { title: `📅 ${user.name} added a countdown`, body: `${row.title}: ${days} days to go`, tag: "countdown", url: "/" });
  await Promise.all([pushWidgetReload(env, partnerId), pushWidgetReload(env, user.id)]);
  return row;
}

export async function deleteCountdown(env: Env, user: User, id: unknown) {
  const { couple, partnerId } = await requirePaired(env, user);
  await env.DB.prepare(`DELETE FROM countdowns WHERE id = ? AND couple_id = ?`).bind(clean(id, 64, "id"), couple.id).run();
  await tellBoth(env, partnerId, user.id, "countdown");
  return { ok: true };
}

export async function listCountdowns(env: Env, user: User): Promise<Countdown[]> {
  const couple = await coupleFor(env, user);
  if (!couple) return [];
  const today = new Date().toISOString().slice(0, 10);
  const { results } = await env.DB.prepare(`SELECT * FROM countdowns WHERE couple_id = ? AND date >= ? ORDER BY date ASC`)
    .bind(couple.id, today).all<Countdown>();
  return results;
}

// ---- Feed and widget ----------------------------------------------------------

/** Posts you can see: everything that's out, plus your own scheduled notes. Newest first. */
export async function feed(env: Env, user: User, limit = 50): Promise<(Post & { scheduled: boolean })[]> {
  const couple = await coupleFor(env, user);
  if (!couple) return [];
  const t = now();
  const { results } = await env.DB.prepare(
    `SELECT * FROM posts WHERE couple_id = ? AND (author_id = ? OR ${VISIBLE} <= ?) ORDER BY ${VISIBLE} DESC LIMIT ?`
  ).bind(couple.id, user.id, t, Math.min(Math.max(limit, 1), 200)).all<Post>();
  return results.map((p) => ({ ...p, scheduled: (p.show_at ?? 0) > t }));
}

/** Everything the home screen widget shows, in one small response. */
export async function widgetSnapshot(env: Env, user: User, origin: string) {
  const me = await env.DB.prepare(`SELECT theme, widget_tap, time_zone, quiet_from, quiet_to FROM users WHERE id = ?`).bind(user.id)
    .first<{ theme: string; widget_tap: string | null; time_zone: string | null; quiet_from: string | null; quiet_to: string | null }>();
  const theme = themeFor(me?.theme);
  // What tapping the Scriptable widget does. The script reads this at every refresh, so changing it needs no new script.
  const widget_tap = WIDGET_TAPS.includes(me?.widget_tap as WidgetTap) ? me!.widget_tap : "site";
  const couple = await coupleFor(env, user);
  if (!couple || !couple.user_b) return { paired: false, theme, widget_tap };
  const partnerId = couple.user_a === user.id ? couple.user_b : couple.user_a;
  const partner = await env.DB.prepare(`SELECT id, name FROM users WHERE id = ?`).bind(partnerId).first<{ id: string; name: string }>();
  const t = now();
  const latest = (kinds: string[]) =>
    env.DB.prepare(`SELECT * FROM posts WHERE couple_id = ? AND author_id = ? AND kind IN (${kinds.map(() => "?").join(",")}) AND ${VISIBLE} <= ? ORDER BY ${VISIBLE} DESC LIMIT 1`)
      .bind(couple.id, partnerId, ...kinds, t).first<Post>();
  const [note, mood, image, tap, countdowns, reacted] = await Promise.all([
    latest(["note"]), latest(["mood"]), env.DB.prepare(
      `SELECT * FROM posts WHERE couple_id = ? AND author_id = ? AND kind IN ('photo','drawing') AND media_key IS NOT NULL AND ${VISIBLE} <= ? ORDER BY ${VISIBLE} DESC LIMIT 1`
    ).bind(couple.id, partnerId, t).first<Post>(), latest(["tap"]), listCountdowns(env, user),
    env.DB.prepare(`SELECT * FROM posts WHERE couple_id = ? AND author_id = ? AND reaction IS NOT NULL AND reacted_at > ? ORDER BY reacted_at DESC LIMIT 1`)
      .bind(couple.id, user.id, t - REACTION_SHOWS_MS).first<Post>(),
  ]);
  const next = countdowns[0];
  const refresh = await refreshPlan(env, couple.id, user.id, partnerId, me);
  const dayMs = 86_400_000;
  const todayUtc = Date.parse(new Date().toISOString().slice(0, 10));
  const at = (p: Post) => p.show_at ?? p.created_at;
  return {
    paired: true,
    partner: { name: partner?.name ?? "Your partner" },
    note: note ? { id: note.id, text: note.text, sent_at: at(note), via: note.via, my_reaction: note.reaction } : null,
    mood: mood ? { emoji: mood.emoji, label: mood.text, sent_at: at(mood) } : null,
    photo: image ? { id: image.id, kind: image.kind, url: `${origin}/api/photos/${encodeURIComponent(image.media_key!)}`, caption: image.text, sent_at: at(image), my_reaction: image.reaction } : null,
    thinking_of_you: tap && t - at(tap) < TAP_SHOWS_MS ? { sent_at: at(tap) } : null,
    partner_reacted: reacted ? { emoji: reacted.reaction, to: reacted.kind, text: reacted.text ? reacted.text.slice(0, 40) : null, at: reacted.reacted_at } : null,
    days_together: couple.together_since ? Math.floor((todayUtc - Date.parse(couple.together_since)) / dayMs) : null,
    next_countdown: next ? { title: next.title, date: next.date, days_left: Math.round((Date.parse(next.date) - todayUtc) / dayMs) } : null,
    theme,
    widget_tap,
    refresh,
  };
}

// ---- When the widget should look again ----------------------------------------
// iOS gives each widget roughly 40 to 70 refreshes a day and never refreshes sooner than about 5 minutes,
// so LEO spends them where a new note is likely: right after anything was sent, while your partner has
// LEO open, and exactly when one of their scheduled notes comes out. Few at night (your quiet hours,
// or 11 pm to 7 am if you haven't set any). The widget asks iOS for this time; iOS has the last word.
const FAST_MIN = 5, WARM_MIN = 10, DAY_MIN = 20;

async function refreshPlan(env: Env, coupleId: string, userId: string, partnerId: string,
  me: { time_zone: string | null; quiet_from: string | null; quiet_to: string | null } | null) {
  const t = now();
  const [last, due, partnerOpen] = await Promise.all([
    env.DB.prepare(`SELECT MAX(${VISIBLE}) AS at FROM posts WHERE couple_id = ? AND ${VISIBLE} <= ?`).bind(coupleId, t).first<{ at: number | null }>(),
    env.DB.prepare(`SELECT MIN(show_at) AS at FROM posts WHERE couple_id = ? AND author_id = ? AND notified = 0 AND show_at > ?`).bind(coupleId, partnerId, t).first<{ at: number | null }>(),
    isLive(env, partnerId),
  ]);
  const sinceLast = last?.at ? t - last.at : Infinity;
  let minutes = DAY_MIN, reason = "day";
  const night = me?.quiet_from && me?.quiet_to
    ? minutesLeftInWindow(me.quiet_from, me.quiet_to, me.time_zone, t)
    : minutesLeftInWindow("23:00", "07:00", me?.time_zone ?? "America/Chicago", t);
  if (partnerOpen) { minutes = FAST_MIN; reason = "partner_open"; }
  else if (sinceLast < 30 * 60_000) { minutes = FAST_MIN; reason = "recent"; }
  else if (sinceLast < 2 * 3_600_000) { minutes = WARM_MIN; reason = "warm"; }
  else if (night != null) { minutes = Math.max(DAY_MIN, night); reason = "night"; }
  let at = t + minutes * 60_000;
  // A scheduled note from your partner: look the minute it comes out (the cron delivers within a minute).
  if (due?.at && due.at + 60_000 < at) { at = Math.max(t + 60_000, due.at + 60_000); reason = "scheduled"; }
  return { at, minutes: Math.round((at - t) / 60_000), reason };
}

/** Remember that this person's Scriptable widget just loaded (data, or its self-updating code). */
export async function markWidgetSeen(env: Env, userId: string, what: "data" | "code", family: string | null) {
  const t = now();
  const fam = family && /^[a-zA-Z]{3,30}$/.test(family) ? family : null;
  if (what === "data") {
    await env.DB.prepare(`INSERT INTO widget_seen (user_id, seen_at, family) VALUES (?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET seen_at = excluded.seen_at, family = COALESCE(excluded.family, widget_seen.family)`).bind(userId, t, fam).run();
    // Your partner's open LEO page updates its "on their widget" ticks right away.
    const couple = await coupleFor(env, { id: userId, name: "", created_at: 0 });
    const partnerId = couple?.user_b ? (couple.user_a === userId ? couple.user_b : couple.user_a) : null;
    if (partnerId) await tellLive(env, partnerId, "widget");
  } else {
    await env.DB.prepare(`INSERT INTO widget_seen (user_id, seen_at, code_at) VALUES (?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET code_at = excluded.code_at`).bind(userId, t, t).run();
  }
}

/** When each of you last had your widget update. Lets the website show "on their widget" ticks. */
export async function widgetStatus(env: Env, user: User) {
  const couple = await coupleFor(env, user);
  const partnerId = couple?.user_b ? (couple.user_a === user.id ? couple.user_b : couple.user_a) : null;
  const row = (id: string | null) => id
    ? env.DB.prepare(`SELECT seen_at, code_at, family FROM widget_seen WHERE user_id = ?`).bind(id).first<{ seen_at: number; code_at: number | null; family: string | null }>()
    : Promise.resolve(null);
  const [mine, theirs, partnerOpen] = await Promise.all([row(user.id), row(partnerId), partnerId ? isLive(env, partnerId) : false]);
  const shape = (r: Awaited<ReturnType<typeof row>>) => r ? { seen_at: r.seen_at, self_updating: r.code_at != null && r.seen_at - r.code_at < 3_600_000, family: r.family } : null;
  return { mine: shape(mine), partner: shape(theirs), partner_open: partnerOpen, now: now() };
}

export async function photoForUser(env: Env, user: User, key: string) {
  const couple = await coupleFor(env, user);
  if (!couple || !key.startsWith(couple.id + "/")) throw new HttpError(404, "Not found");
  const { value, metadata } = await env.PHOTOS.getWithMetadata<{ contentType: string }>(key, "arrayBuffer");
  if (!value) throw new HttpError(404, "Not found");
  return { body: value, contentType: metadata?.contentType ?? "image/jpeg" };
}

// ---- Shared lists ------------------------------------------------------------

export const SUGGESTED_LISTS = ["Bucket list", "Date ideas", "Groceries"];

export async function addListItem(env: Env, user: User, list: unknown, text: unknown, via = "app") {
  const { couple, partnerId } = await requirePaired(env, user);
  const item: ListItem = {
    id: newId("li"), couple_id: couple.id, list: clean(list ?? "Bucket list", 30, "list"), text: clean(text, 140, "text"),
    done: 0, added_by: user.id, via, created_at: now(), done_at: null,
  };
  const open = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM list_items WHERE couple_id = ? AND done = 0`).bind(couple.id).first<{ n: number }>())!.n;
  if (open >= 500) throw new HttpError(400, "That's a lot of open items. Tick some off first.");
  await env.DB.prepare(`INSERT INTO list_items (id, couple_id, list, text, done, added_by, via, created_at) VALUES (?, ?, ?, ?, 0, ?, ?, ?)`)
    .bind(item.id, item.couple_id, item.list, item.text, item.added_by, item.via, item.created_at).run();
  await tellBoth(env, partnerId, user.id, "list");
  return item;
}

/** Open items, plus items ticked off in the last 7 days. */
export async function listItems(env: Env, user: User, list?: unknown) {
  const couple = await coupleFor(env, user);
  if (!couple) return { lists: SUGGESTED_LISTS, items: [] as ListItem[] };
  const since = now() - 7 * 86_400_000;
  const name = typeof list === "string" && list.trim() ? list.trim() : null;
  const { results } = await env.DB.prepare(
    `SELECT * FROM list_items WHERE couple_id = ? AND (done = 0 OR done_at > ?) ${name ? "AND lower(list) = lower(?)" : ""} ORDER BY done ASC, created_at DESC LIMIT 300`
  ).bind(...[couple.id, since, ...(name ? [name] : [])]).all<ListItem>();
  const names = new Set(SUGGESTED_LISTS);
  const { results: used } = await env.DB.prepare(`SELECT DISTINCT list FROM list_items WHERE couple_id = ?`).bind(couple.id).all<{ list: string }>();
  used.forEach((u) => names.add(u.list));
  return { lists: [...names], items: results };
}

export async function setListItemDone(env: Env, user: User, id: unknown, done: unknown) {
  const { couple, partnerId } = await requirePaired(env, user);
  const isDone = done !== false && done !== 0;
  const r = await env.DB.prepare(`UPDATE list_items SET done = ?, done_at = ? WHERE id = ? AND couple_id = ?`)
    .bind(isDone ? 1 : 0, isDone ? now() : null, clean(id, 64, "id"), couple.id).run();
  if (!r.meta.changes) throw new HttpError(404, "That item isn't on your lists");
  await tellBoth(env, partnerId, user.id, "list");
  return { id, done: isDone };
}

export async function deleteListItem(env: Env, user: User, id: unknown) {
  const { couple, partnerId } = await requirePaired(env, user);
  await env.DB.prepare(`DELETE FROM list_items WHERE id = ? AND couple_id = ?`).bind(clean(id, 64, "id"), couple.id).run();
  await tellBoth(env, partnerId, user.id, "list");
  return { ok: true };
}

// ---- Settings ------------------------------------------------------------------

export async function getSettings(env: Env, user: User) {
  const row = await env.DB.prepare(`SELECT theme, time_zone, quiet_from, quiet_to, widget_tap FROM users WHERE id = ?`).bind(user.id)
    .first<{ theme: string; time_zone: string | null; quiet_from: string | null; quiet_to: string | null; widget_tap: string | null }>();
  const devices = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM web_push_subs WHERE user_id = ?`).bind(user.id).first<{ n: number }>())!.n;
  return { ...row, theme: themeFor(row?.theme).key, notification_devices: devices, themes: Object.entries(THEMES).map(([key, t]) => ({ key, ...t })) };
}

export async function updateSettings(env: Env, user: User, b: any) {
  const sets: string[] = [];
  const vals: unknown[] = [];
  if (b.theme !== undefined) {
    if (!THEMES[b.theme]) throw new HttpError(400, "Unknown theme");
    sets.push("theme = ?"); vals.push(b.theme);
  }
  if (b.widget_tap !== undefined) {
    if (!WIDGET_TAPS.includes(b.widget_tap)) throw new HttpError(400, "widget_tap is site, refresh or app");
    sets.push("widget_tap = ?"); vals.push(b.widget_tap);
  }
  if (b.time_zone !== undefined) {
    if (!validTimeZone(b.time_zone)) throw new HttpError(400, "Unknown time zone");
    sets.push("time_zone = ?"); vals.push(b.time_zone);
  }
  if (b.quiet_from !== undefined || b.quiet_to !== undefined) {
    const off = !b.quiet_from && !b.quiet_to;
    if (!off && !(isHourMinute(b.quiet_from) && isHourMinute(b.quiet_to))) throw new HttpError(400, "Quiet hours look like 22:00 to 07:00");
    sets.push("quiet_from = ?", "quiet_to = ?"); vals.push(off ? null : b.quiet_from, off ? null : b.quiet_to);
  }
  if (sets.length) await env.DB.prepare(`UPDATE users SET ${sets.join(", ")} WHERE id = ?`).bind(...vals, user.id).run();
  if (b.theme !== undefined || b.widget_tap !== undefined) await pushWidgetReload(env, user.id, "settings");
  return getSettings(env, user);
}

export async function savePushSubscription(env: Env, user: User, b: any) {
  const endpoint = clean(b?.endpoint, 1000, "endpoint");
  const url = new URL(endpoint);
  if (url.protocol !== "https:" && !(env.ALLOW_HTTP_PUSH === "1" && url.protocol === "http:")) throw new HttpError(400, "That isn't a push address");
  const p256dh = clean(b?.keys?.p256dh, 200, "p256dh");
  const auth = clean(b?.keys?.auth, 100, "auth");
  await env.DB.prepare(
    `INSERT INTO web_push_subs (endpoint, user_id, p256dh, auth, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth`
  ).bind(endpoint, user.id, p256dh, auth, now()).run();
  const n = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM web_push_subs WHERE user_id = ?`).bind(user.id).first<{ n: number }>())!.n;
  if (n > 5) {
    await env.DB.prepare(`DELETE FROM web_push_subs WHERE user_id = ? AND endpoint NOT IN (SELECT endpoint FROM web_push_subs WHERE user_id = ? ORDER BY created_at DESC LIMIT 5)`)
      .bind(user.id, user.id).run();
  }
  return { ok: true };
}

/** A post in plain words, for the AI connector. */
export function describePost(p: Post & { scheduled?: boolean }, me: User) {
  return {
    id: p.id, from: p.author_id === me.id ? "you" : "partner", kind: p.kind, text: p.text, emoji: p.emoji,
    at: new Date(p.show_at ?? p.created_at).toISOString(), ...(p.scheduled ? { scheduled: true } : {}),
    ...(p.reaction ? { reaction: p.reaction } : {}), ...(p.via !== "app" && p.via !== "web" ? { via: p.via } : {}),
  };
}
