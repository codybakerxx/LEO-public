// Sends WidgetKit push notifications through Apple Push Notification service (APNs).
// A widget push tells iOS "this widget's content changed, reload its timeline".
// Docs: developer.apple.com/documentation/widgetkit/updating-widgets-with-widgetkit-push-notifications
import type { Env } from "./types";

let cachedJwt: { token: string; issuedAt: number } | null = null;

function b64url(data: ArrayBuffer | Uint8Array | string): string {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(data);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function apnsJwt(env: Env): Promise<string> {
  // APNs accepts a token for up to an hour; refresh every 50 minutes.
  if (cachedJwt && Date.now() - cachedJwt.issuedAt < 50 * 60 * 1000) return cachedJwt.token;
  const pem = env.APNS_PRIVATE_KEY!.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const header = b64url(JSON.stringify({ alg: "ES256", kid: env.APNS_KEY_ID }));
  const claims = b64url(JSON.stringify({ iss: env.APNS_TEAM_ID, iat: Math.floor(Date.now() / 1000) }));
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(`${header}.${claims}`));
  const token = `${header}.${claims}.${b64url(sig)}`;
  cachedJwt = { token, issuedAt: Date.now() };
  return token;
}

export function apnsConfigured(env: Env): boolean {
  return Boolean(env.APNS_KEY_ID && env.APNS_TEAM_ID && env.APNS_PRIVATE_KEY);
}

/** Ask every LEO widget on this user's phone(s) to reload. Silently skips if APNs isn't set up yet. */
export async function pushWidgetReload(env: Env, userId: string): Promise<number> {
  if (!apnsConfigured(env)) return 0;
  const { results } = await env.DB.prepare(`SELECT token FROM push_tokens WHERE user_id = ? AND kind = 'widget'`)
    .bind(userId).all<{ token: string }>();
  if (!results.length) return 0;
  const host = env.APNS_ENV === "production" ? "api.push.apple.com" : "api.sandbox.push.apple.com";
  const jwt = await apnsJwt(env);
  let sent = 0;
  for (const { token } of results) {
    const res = await fetch(`https://${host}/3/device/${token}`, {
      method: "POST",
      headers: {
        authorization: `bearer ${jwt}`,
        "apns-push-type": "widgets",
        "apns-topic": `${env.APNS_BUNDLE_ID}.push-type.widgets`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ aps: { "content-changed": true } }),
    });
    if (res.ok) sent++;
    else if (res.status === 410 || res.status === 400) {
      // Token is no longer valid; forget it.
      await env.DB.prepare(`DELETE FROM push_tokens WHERE token = ?`).bind(token).run();
    }
  }
  return sent;
}
