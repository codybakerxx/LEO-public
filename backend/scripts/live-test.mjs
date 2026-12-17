// Checks instant updates, quiet sends and the widget tap setting against a running LEO backend.
// Usage: node scripts/live-test.mjs [base url] [setup code]   (fresh database: it creates the two accounts)
const BASE = process.argv[2] || "http://localhost:8787";
const SETUP = process.argv[3] || "local-test-code";
const raw = (path, { token, ...opts } = {}) =>
  fetch(BASE + path, { ...opts, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: opts.body && JSON.stringify(opts.body) });
const call = async (path, opts = {}) => {
  const res = await raw(path, opts);
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${opts.method || "GET"} ${path} -> ${res.status} ${JSON.stringify(data)}`);
  return data;
};
const check = (cond, label) => { if (!cond) throw new Error("FAILED: " + label); console.log("ok  " + label); };
const wsUrl = (token) => BASE.replace(/^http/, "ws") + "/api/live?token=" + encodeURIComponent(token);

function openLive(token) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl(token));
    const events = [];
    ws.onmessage = (e) => events.push(e.data);
    ws.onopen = () => resolve({ ws, events });
    ws.onerror = () => reject(new Error("WebSocket failed"));
  });
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(events, n, ms = 3000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (events.length >= n) return true; await wait(25); }
  return false;
}

const a = await call("/api/signup", { method: "POST", body: { name: "Alex", passcode: "alex-pass", setup_code: SETUP } });
const b = await call("/api/signup", { method: "POST", body: { name: "Sam", passcode: "sam-pass", setup_code: SETUP } });

// Instant updates
const samLive = await openLive(b.token);
const alexLive = await openLive(a.token);
const t0 = Date.now();
await call("/api/notes", { method: "POST", token: a.token, body: { text: "Live hello" } });
check(await waitFor(samLive.events, 1), `partner's open page hears about a new note at once (${Date.now() - t0} ms)`);
check(JSON.parse(samLive.events[0]).type === "changed", "the ping says something changed");
check(await waitFor(alexLive.events, 1), "the sender's other open pages hear about it too");
samLive.ws.send("ping");
check(await waitFor(samLive.events, 2), "keep-alive ping is answered");
check(samLive.events[1] === "pong", "...with pong");

const before = samLive.events.length;
await call("/api/lists/items", { method: "POST", token: a.token, body: { list: "Date ideas", text: "Picnic" } });
check(await waitFor(samLive.events, before + 1), "list changes reach the partner at once");
const w = await call("/api/widget", { token: b.token });
await call(`/api/posts/${w.note.id}/react`, { method: "POST", token: b.token, body: { emoji: "❤️" } });
check(await waitFor(alexLive.events, 3), "a heart reaches the sender at once");

// Quiet sends
const quiet = await call("/api/notes", { method: "POST", token: a.token, body: { text: "Quiet one", notify: false } });
check(quiet.post.quiet === 1, "a note can be sent quietly (no notification)");
const loud = await call("/api/notes", { method: "POST", token: a.token, body: { text: "Loud one" } });
check(loud.post.quiet === 0, "notes notify by default");
check((await call("/api/widget", { token: b.token })).note.text === "Loud one", "the widget still shows the newest note");

// Who may open a live connection
check((await raw("/api/live?token=" + a.token)).status === 426, "live needs a WebSocket");
const wk = await call("/api/widget-keys", { method: "POST", token: b.token });
const widgetKey = wk.script.match(/const LEO_KEY = "([^"]+)"/)[1];
const refused = await new Promise((r) => { const ws = new WebSocket(wsUrl(widgetKey)); ws.onopen = () => { ws.close(); r(false); }; ws.onerror = () => r(true); });
check(refused, "a widget key can't open a live connection");
const refused2 = await new Promise((r) => { const ws = new WebSocket(wsUrl("nope")); ws.onopen = () => { ws.close(); r(false); }; ws.onerror = () => r(true); });
check(refused2, "a wrong key can't open a live connection");

// Widget tap setting and fresh answers
const snap = await raw("/api/widget", { token: widgetKey });
check(snap.headers.get("cache-control") === "no-store", "widget answers are never cached");
check((await snap.json()).widget_tap === "site", "widget taps open the site by default");
const s = await call("/api/settings", { method: "PATCH", token: b.token, body: { widget_tap: "refresh" } });
check(s.widget_tap === "refresh", "widget tap choice saves");
check((await call("/api/widget", { token: widgetKey })).widget_tap === "refresh", "the widget script sees the new tap choice");
check((await raw("/api/settings", { method: "PATCH", token: b.token, body: { widget_tap: "nope" } })).status === 400, "an unknown tap choice is refused");
// The pasted script is a small loader; the widget code it fetches has the refresh button and tap choice.
const code = await (await raw("/api/widget-script", { token: widgetKey })).text();
check(wk.script.includes("/api/widget-script") && script(code), "the widget code has the refresh button, tap choice and server timing");
function script(src) { return src.includes("addRefreshButton") && src.includes("scriptable:///run/") && src.includes("webapp://") && src.includes("data.refresh") && src.includes("/api/widget?family="); }

samLive.ws.close(); alexLive.ws.close();
console.log("\nAll live checks passed.");
