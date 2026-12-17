// Private sign-in: name + passcode, a shared SETUP_CODE to create accounts,
// and a hard cap of MAX_USERS accounts (2 = just you and your partner).
import type { Env, TokenKind, User } from "./types";
import { HttpError, clean, newId, newToken, now, sha256 } from "./lib";
import { coupleFor } from "./service";

const ITERATIONS = 100_000; // the most Cloudflare Workers allow for PBKDF2
const LOCK_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 8;

function hex(buf: ArrayBuffer | Uint8Array) {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function hashPasscode(passcode: string, saltHex: string): Promise<string> {
  const salt = Uint8Array.from(saltHex.match(/../g)!.map((h) => parseInt(h, 16)));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(passcode), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: ITERATIONS }, key, 256);
  return hex(bits);
}

/** Compare two strings without leaking how much of them matched. */
function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function issueToken(env: Env, userId: string, kind: TokenKind, label: string | null = null) {
  const token = newToken(kind === "connector" ? "leoai" : kind === "widget" ? "leow" : "leo");
  await env.DB.prepare(`INSERT INTO sessions (token_hash, user_id, kind, label, created_at) VALUES (?, ?, ?, ?, ?)`)
    .bind(await sha256(token), userId, kind, label, now()).run();
  return token;
}

export async function signup(env: Env, body: any) {
  if (!env.SETUP_CODE) throw new HttpError(503, "LEO isn't set up yet: the SETUP_CODE secret is missing");
  const code = typeof body.setup_code === "string" ? body.setup_code.trim() : "";
  if (!safeEqual(await sha256(code), await sha256(env.SETUP_CODE))) throw new HttpError(403, "That setup code isn't right");
  const name = clean(body.name, 40, "name");
  const passcode = clean(body.passcode, 128, "passcode");
  if (passcode.length < 6) throw new HttpError(400, "Pick a passcode with at least 6 characters");

  const max = Number(env.MAX_USERS || "2");
  const count = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM users`).first<{ n: number }>())!.n;
  if (count >= max) throw new HttpError(403, "This LEO is private and already has its two people");

  const nameKey = name.toLowerCase();
  if (await env.DB.prepare(`SELECT 1 FROM users WHERE name_key = ?`).bind(nameKey).first()) {
    throw new HttpError(409, "That name is taken here. Try adding a last initial.");
  }
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  const user: User = { id: newId("usr"), name, created_at: now() };
  await env.DB.prepare(`INSERT INTO users (id, name, name_key, password_hash, password_salt, created_at) VALUES (?, ?, ?, ?, ?, ?)`)
    .bind(user.id, name, nameKey, await hashPasscode(passcode, salt), salt, user.created_at).run();

  // Private mode: the second person is paired with the first automatically.
  if (max === 2) await autoPair(env, user);
  return { user, token: await issueToken(env, user.id, "app") };
}

async function autoPair(env: Env, user: User) {
  const open = await env.DB.prepare(`SELECT * FROM couples WHERE user_b IS NULL AND user_a != ? ORDER BY created_at LIMIT 1`).bind(user.id).first<{ id: string }>();
  if (open) {
    await env.DB.prepare(`UPDATE couples SET user_b = ? WHERE id = ?`).bind(user.id, open.id).run();
    return;
  }
  const first = await env.DB.prepare(`SELECT id FROM users WHERE id != ? ORDER BY created_at LIMIT 1`).bind(user.id).first<{ id: string }>();
  if (first && !(await coupleFor(env, { id: first.id, name: "", created_at: 0 }))) {
    await env.DB.prepare(`INSERT INTO couples (id, user_a, user_b, created_at) VALUES (?, ?, ?, ?)`)
      .bind(newId("cpl"), first.id, user.id, now()).run();
  }
}

export async function login(env: Env, body: any) {
  const nameKey = clean(body.name, 40, "name").toLowerCase();
  const passcode = typeof body.passcode === "string" ? body.passcode : "";
  const since = now() - LOCK_WINDOW_MS;
  const fails = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM login_failures WHERE name_key = ? AND at > ?`).bind(nameKey, since).first<{ n: number }>())!.n;
  if (fails >= MAX_FAILURES) throw new HttpError(429, "Too many tries. Wait 15 minutes and try again.");

  const row = await env.DB.prepare(`SELECT * FROM users WHERE name_key = ?`).bind(nameKey)
    .first<User & { password_hash: string; password_salt: string }>();
  const ok = row ? safeEqual(await hashPasscode(passcode, row.password_salt), row.password_hash) : false;
  if (!row || !ok) {
    await env.DB.prepare(`INSERT INTO login_failures (name_key, at) VALUES (?, ?)`).bind(nameKey, now()).run();
    throw new HttpError(401, "That name and passcode don't match");
  }
  await env.DB.prepare(`DELETE FROM login_failures WHERE name_key = ?`).bind(nameKey).run();
  return { user: { id: row.id, name: row.name, created_at: row.created_at }, token: await issueToken(env, row.id, "app") };
}

/** Change your passcode while signed in. Signs out your other devices (widget keys and AI links keep working). */
export async function changePasscode(env: Env, user: User, body: any, currentToken: string) {
  const row = await env.DB.prepare(`SELECT password_hash, password_salt FROM users WHERE id = ?`).bind(user.id).first<{ password_hash: string; password_salt: string }>();
  const current = typeof body.current === "string" ? body.current : "";
  if (!row || !safeEqual(await hashPasscode(current, row.password_salt), row.password_hash)) throw new HttpError(403, "Your current passcode isn't right");
  await setPasscode(env, user.id, body.new_passcode);
  await env.DB.prepare(`DELETE FROM sessions WHERE user_id = ? AND kind = 'app' AND token_hash != ?`).bind(user.id, await sha256(currentToken)).run();
  return { ok: true };
}

/** Forgot your passcode? Anyone with the setup code can set a new one. Signs out all your devices. */
export async function resetPasscode(env: Env, body: any) {
  if (!env.SETUP_CODE) throw new HttpError(503, "LEO isn't set up yet: the SETUP_CODE secret is missing");
  const nameKey = clean(body.name, 40, "name").toLowerCase();
  const key = "reset:" + nameKey;
  const fails = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM login_failures WHERE name_key = ? AND at > ?`).bind(key, now() - LOCK_WINDOW_MS).first<{ n: number }>())!.n;
  if (fails >= 5) throw new HttpError(429, "Too many tries. Wait 15 minutes and try again.");
  const code = typeof body.setup_code === "string" ? body.setup_code.trim() : "";
  const user = await env.DB.prepare(`SELECT id, name, created_at FROM users WHERE name_key = ?`).bind(nameKey).first<User>();
  if (!user || !safeEqual(await sha256(code), await sha256(env.SETUP_CODE))) {
    await env.DB.prepare(`INSERT INTO login_failures (name_key, at) VALUES (?, ?)`).bind(key, now()).run();
    throw new HttpError(403, "That name and setup code don't match");
  }
  await setPasscode(env, user.id, body.new_passcode);
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM sessions WHERE user_id = ? AND kind = 'app'`).bind(user.id),
    env.DB.prepare(`DELETE FROM login_failures WHERE name_key IN (?, ?)`).bind(key, nameKey),
  ]);
  return { user, token: await issueToken(env, user.id, "app") };
}

async function setPasscode(env: Env, userId: string, raw: unknown) {
  const passcode = clean(raw, 128, "new passcode");
  if (passcode.length < 6) throw new HttpError(400, "Pick a passcode with at least 6 characters");
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  await env.DB.prepare(`UPDATE users SET password_hash = ?, password_salt = ? WHERE id = ?`).bind(await hashPasscode(passcode, salt), salt, userId).run();
}

/** Public info for the sign-in screen: whether accounts can still be created. */
export async function setupStatus(env: Env) {
  const max = Number(env.MAX_USERS || "2");
  const count = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM users`).first<{ n: number }>())!.n;
  return { accounts_open: count < max && Boolean(env.SETUP_CODE) };
}

export async function userForToken(env: Env, token: string): Promise<(User & { kind: TokenKind }) | null> {
  if (!token) return null;
  const row = await env.DB.prepare(
    `SELECT users.id, users.name, users.created_at, sessions.kind FROM sessions JOIN users ON users.id = sessions.user_id WHERE token_hash = ?`
  ).bind(await sha256(token)).first<User & { kind: TokenKind }>();
  return row ?? null;
}

export function bearer(req: Request): string {
  return req.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim() ?? "";
}
