// Local check of free web push notifications. Run after smoke-test.mjs on the same fresh database,
// with ALLOW_HTTP_PUSH=1 in .dev.vars and `wrangler dev --test-scheduled`.
// It pretends to be Apple's push service: it receives each notification, checks the VAPID
// signature and decrypts the message the way an iPhone would (RFC 8291 / RFC 8292).
import http from "node:http";
import crypto from "node:crypto";
const BASE = process.argv[2] || "http://localhost:8787";
const check = (cond, label) => { if (!cond) throw new Error("FAILED: " + label); console.log("ok  " + label); };
const b64u = (buf) => Buffer.from(buf).toString("base64url");
const call = async (path, { token, ...opts } = {}) => {
  const res = await fetch(BASE + path, { ...opts, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: opts.body && JSON.stringify(opts.body) });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${opts.method || "GET"} ${path} -> ${res.status} ${JSON.stringify(data)}`);
  return data;
};

// The "phone": a P-256 key pair and auth secret, as a browser makes for PushManager.subscribe().
const ua = crypto.createECDH("prime256v1"); ua.generateKeys();
const authSecret = crypto.randomBytes(16);
const received = [];
let reply = 201;
const hkdf = (salt, ikm, info, len) => Buffer.from(crypto.hkdfSync("sha256", ikm, salt, info, len));
function decrypt(body) {
  const salt = body.subarray(0, 16), idlen = body[20], asPub = body.subarray(21, 21 + idlen), ct = body.subarray(21 + idlen);
  const secret = ua.computeSecret(asPub);
  const ikm = hkdf(authSecret, secret, Buffer.concat([Buffer.from("WebPush: info\0"), ua.getPublicKey(), asPub]), 32);
  const cek = hkdf(salt, ikm, Buffer.from("Content-Encoding: aes128gcm\0"), 16);
  const nonce = hkdf(salt, ikm, Buffer.from("Content-Encoding: nonce\0"), 12);
  const d = crypto.createDecipheriv("aes-128-gcm", cek, nonce);
  d.setAuthTag(ct.subarray(ct.length - 16));
  const plain = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
  check(plain[plain.length - 1] === 2, "padding delimiter is right");
  return JSON.parse(plain.subarray(0, plain.length - 1).toString());
}
function verifyVapid(header, expectedKey) {
  const [, t, k] = header.match(/^vapid t=([^,]+), ?k=(.+)$/);
  check(k === expectedKey, "VAPID key matches the one the website gives out");
  const [h, p, sig] = t.split(".");
  const pub = crypto.createPublicKey({ key: { kty: "EC", crv: "P-256", x: b64u(Buffer.from(k, "base64url").subarray(1, 33)), y: b64u(Buffer.from(k, "base64url").subarray(33)) }, format: "jwk" });
  const ok = crypto.verify("sha256", Buffer.from(`${h}.${p}`), { key: pub, dsaEncoding: "ieee-p1363" }, Buffer.from(sig, "base64url"));
  const claims = JSON.parse(Buffer.from(p, "base64url"));
  return ok && claims.aud === "http://127.0.0.1:9999" && claims.exp > Date.now() / 1000;
}
const server = http.createServer((req, res) => {
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => { received.push({ headers: req.headers, body: Buffer.concat(chunks) }); res.writeHead(reply); res.end(); });
}).listen(9999);
const waitFor = async (n, ms = 8000) => { const end = Date.now() + ms; while (received.length < n && Date.now() < end) await new Promise((r) => setTimeout(r, 100)); return received.length >= n; };

try {
  const sam = await call("/api/login", { method: "POST", body: { name: "sam", passcode: "sam-pass" } });
  const alex = await call("/api/login", { method: "POST", body: { name: "alex", passcode: "alex-reset-1" } });
  const { publicKey } = await call("/api/push/key", { token: sam.token });
  check(Buffer.from(publicKey, "base64url").length === 65, "server has a VAPID key");
  const sub = { endpoint: "http://127.0.0.1:9999/push/sam", keys: { p256dh: b64u(ua.getPublicKey()), auth: b64u(authSecret) } };
  await call("/api/push/subscribe", { method: "POST", token: sam.token, body: sub });
  check((await call("/api/settings", { token: sam.token })).notification_devices === 1, "Sam's phone is signed up for notifications");

  await call("/api/notes", { method: "POST", token: alex.token, body: { text: "Dinner at 7? 🍝" } });
  check(await waitFor(1), "a notification reaches the push service");
  const n1 = received[0];
  check(n1.headers["content-encoding"] === "aes128gcm" && Number(n1.headers.ttl) > 0, "notification uses the standard encryption");
  check(n1.headers.urgency === "high", "notifications are sent as urgent, so they arrive right away");
  check(verifyVapid(n1.headers.authorization, publicKey), "VAPID signature checks out");
  const msg = decrypt(n1.body);
  check(msg.title.includes("Alex") && msg.body === "Dinner at 7? 🍝", "decrypted notification says who and what");

  const t = await call("/api/push/test", { method: "POST", token: sam.token });
  check(t.sent === 1 && (await waitFor(2)) && decrypt(received[1].body).tag === "test", "test notification works");

  const nowLocal = new Date().toLocaleTimeString("en-GB", { timeZone: "UTC", hour: "2-digit", minute: "2-digit" });
  const inAnHour = new Date(Date.now() + 3600_000).toLocaleTimeString("en-GB", { timeZone: "UTC", hour: "2-digit", minute: "2-digit" });
  await call("/api/settings", { method: "PATCH", token: sam.token, body: { time_zone: "UTC", quiet_from: nowLocal, quiet_to: inAnHour } });
  await call("/api/tap", { method: "POST", token: alex.token });
  check(!(await waitFor(3, 2000)), "quiet hours hold notifications");
  await call("/api/settings", { method: "PATCH", token: sam.token, body: { quiet_from: null, quiet_to: null } });

  const q = await call("/api/notes", { method: "POST", token: alex.token, body: { text: "Shh, just for your widget", notify: false } });
  check(q.post.quiet === 1 && !(await waitFor(3, 2000)), "a quiet note sends no notification");
  check((await call("/api/widget", { token: sam.token })).note?.text === "Shh, just for your widget", "...but still shows on the widget");

  const soon = await call("/api/notes", { method: "POST", token: alex.token, body: { text: "Good morning from the past", send_at: new Date(Date.now() + 62_000).toISOString() } });
  check(soon.scheduled && !(await waitFor(3, 1500)), "scheduled note doesn't notify right away");
  console.log("...waiting about a minute for the scheduled note");
  await new Promise((r) => setTimeout(r, 63_000));
  const cron = await fetch(BASE + "/__scheduled?cron=*+*+*+*+*");
  check(cron.ok && (await waitFor(3)), "the every-minute timer delivers the scheduled note");
  check(decrypt(received[2].body).body === "Good morning from the past", "...with the right words");
  check((await call("/api/widget", { token: sam.token })).note?.text === "Good morning from the past", "...and it now shows on the widget");

  reply = 410;
  await call("/api/notes", { method: "POST", token: alex.token, body: { text: "Phone was reset" } });
  await waitFor(4);
  await new Promise((r) => setTimeout(r, 500));
  check((await call("/api/settings", { token: sam.token })).notification_devices === 0, "a phone that's gone is removed");
  console.log("\nPush checks passed.");
} finally {
  server.close();
}
