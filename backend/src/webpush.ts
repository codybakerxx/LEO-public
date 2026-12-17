// Free push notifications through the standard Web Push protocol.
// On iPhone this works for websites added to the home screen (iOS 16.4 and later),
// so LEO can say "Sam sent you a note" without the paid Apple Developer Program.
//   RFC 8291 (message encryption, aes128gcm) and RFC 8292 (VAPID).
// The VAPID signing key is made automatically the first time and kept in D1.
import type { Env } from "./types";

const enc = new TextEncoder();

export function b64url(data: ArrayBuffer | Uint8Array | string): string {
  const bytes = typeof data === "string" ? enc.encode(data) : new Uint8Array(data);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export function unb64url(s: string): Uint8Array {
  const pad = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  return Uint8Array.from(atob(pad), (c) => c.charCodeAt(0));
}
const concat = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
};

type Vapid = { publicKey: string; privateJwk: JsonWebKey };
let cached: Vapid | null = null;

export async function vapidKeys(env: Env): Promise<Vapid> {
  if (cached) return cached;
  const row = await env.DB.prepare(`SELECT value FROM app_config WHERE key = 'vapid'`).first<{ value: string }>();
  if (row) return (cached = JSON.parse(row.value));
  const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const raw = (await crypto.subtle.exportKey("raw", pair.publicKey)) as ArrayBuffer;
  const made: Vapid = { publicKey: b64url(raw), privateJwk: (await crypto.subtle.exportKey("jwk", pair.privateKey)) as JsonWebKey };
  // If two requests race, keep whichever was saved first.
  await env.DB.prepare(`INSERT OR IGNORE INTO app_config (key, value) VALUES ('vapid', ?)`).bind(JSON.stringify(made)).run();
  const saved = await env.DB.prepare(`SELECT value FROM app_config WHERE key = 'vapid'`).first<{ value: string }>();
  return (cached = JSON.parse(saved!.value));
}

async function vapidHeader(env: Env, endpoint: string, subject: string) {
  const { publicKey, privateJwk } = await vapidKeys(env);
  const key = await crypto.subtle.importKey("jwk", privateJwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const header = b64url(JSON.stringify({ typ: "JWT", alg: "ES256" }));
  const claims = b64url(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject }));
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(`${header}.${claims}`));
  return `vapid t=${header}.${claims}.${b64url(sig)}, k=${publicKey}`;
}

async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, bytes: number) {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, bytes * 8));
}

/** Encrypts a payload for one subscription (RFC 8291, aes128gcm, a single record). */
export async function encryptPayload(p256dh: string, authSecret: string, payload: string): Promise<Uint8Array> {
  const uaPublic = unb64url(p256dh);
  const auth = unb64url(authSecret);
  const local = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair;
  const asPublic = new Uint8Array((await crypto.subtle.exportKey("raw", local.publicKey)) as ArrayBuffer);
  const uaKey = await crypto.subtle.importKey("raw", uaPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey } as any, local.privateKey, 256));

  const ikm = await hkdf(auth, shared, concat(enc.encode("WebPush: info\0"), uaPublic, asPublic), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);

  const plain = concat(enc.encode(payload), new Uint8Array([2])); // 0x02 = last (only) record
  const aes = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aes, plain));

  const header = new Uint8Array(16 + 4 + 1 + asPublic.length);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, 4096);
  header[20] = asPublic.length;
  header.set(asPublic, 21);
  return concat(header, cipher);
}

type Sub = { endpoint: string; p256dh: string; auth: string };
export type PushMessage = { title: string; body: string; url?: string; tag?: string };

/** True when it's inside the person's quiet hours right now. */
export function inQuietHours(quietFrom: string | null, quietTo: string | null, timeZone: string | null, at = new Date()): boolean {
  if (!quietFrom || !quietTo || quietFrom === quietTo) return false;
  let hm: string;
  try {
    hm = new Intl.DateTimeFormat("en-GB", { timeZone: timeZone || "UTC", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(at);
  } catch { return false; }
  return quietFrom < quietTo ? hm >= quietFrom && hm < quietTo : hm >= quietFrom || hm < quietTo;
}

/** LEO's own web address, used as the VAPID contact. Saved when someone turns notifications on. */
export async function rememberOrigin(env: Env, origin: string) {
  await env.DB.prepare(`INSERT INTO app_config (key, value) VALUES ('origin', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).bind(origin).run();
}

/** Sends a notification to every device a person turned notifications on for. Never throws. */
export async function notifyUser(env: Env, userId: string, msg: PushMessage): Promise<number> {
  try {
    const user = await env.DB.prepare(`SELECT quiet_from, quiet_to, time_zone FROM users WHERE id = ?`).bind(userId)
      .first<{ quiet_from: string | null; quiet_to: string | null; time_zone: string | null }>();
    if (!user || inQuietHours(user.quiet_from, user.quiet_to, user.time_zone)) return 0;
    const { results: subs } = await env.DB.prepare(`SELECT endpoint, p256dh, auth FROM web_push_subs WHERE user_id = ?`).bind(userId).all<Sub>();
    if (!subs.length) return 0;
    // VAPID "sub" is a way to reach whoever runs the server: LEO's own web address.
    const origin = (await env.DB.prepare(`SELECT value FROM app_config WHERE key = 'origin'`).first<{ value: string }>())?.value ?? "https://leo.workers.dev";
    let sent = 0;
    for (const sub of subs) {
      try {
        const body = await encryptPayload(sub.p256dh, sub.auth, JSON.stringify(msg));
        const res = await fetch(sub.endpoint, {
          method: "POST",
          headers: {
            authorization: await vapidHeader(env, sub.endpoint, origin),
            "content-encoding": "aes128gcm",
            "content-type": "application/octet-stream",
            ttl: "86400",
            urgency: "high", // deliver right away, even when the phone is saving power
          },
          body,
        });
        if (res.status === 404 || res.status === 410) {
          await env.DB.prepare(`DELETE FROM web_push_subs WHERE endpoint = ?`).bind(sub.endpoint).run();
        } else if (res.ok) sent++;
        else console.warn("web push failed", res.status, await res.text().catch(() => ""));
      } catch (e) { console.warn("web push error", e); }
    }
    return sent;
  } catch (e) { console.warn("notify error", e); return 0; }
}
