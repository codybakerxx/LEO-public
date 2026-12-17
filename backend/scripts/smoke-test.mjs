// End-to-end check against a running LEO backend (default: local `npm run dev`).
// Usage: node scripts/smoke-test.mjs [base url] [setup code]
// Run it on a fresh database: it creates the two accounts.
const BASE = process.argv[2] || "http://localhost:8787";
const SETUP = process.argv[3] || "local-test-code";
const raw = async (path, { token, ...opts } = {}) =>
  fetch(BASE + path, { ...opts, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: opts.body && JSON.stringify(opts.body) });
const call = async (path, opts = {}) => {
  const res = await raw(path, opts);
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${opts.method || "GET"} ${path} -> ${res.status} ${JSON.stringify(data)}`);
  return data;
};
const check = (cond, label) => { if (!cond) throw new Error("FAILED: " + label); console.log("ok  " + label); };

check((await raw("/api/signup", { method: "POST", body: { name: "Mallory", passcode: "123456", setup_code: "wrong" } })).status === 403, "wrong setup code is refused");
const a = await call("/api/signup", { method: "POST", body: { name: "Alex", passcode: "alex-pass", setup_code: SETUP } });
const b = await call("/api/signup", { method: "POST", body: { name: "Sam", passcode: "sam-pass", setup_code: SETUP } });
check((await raw("/api/signup", { method: "POST", body: { name: "Third", passcode: "123456", setup_code: SETUP } })).status === 403, "a third account is refused (private)");
check(!(await call("/api/setup-status")).accounts_open, "sign-up closes after two people");
check((await call("/api/me", { token: a.token })).paired, "second person is paired automatically");
check((await raw("/api/login", { method: "POST", body: { name: "alex", passcode: "nope" } })).status === 401, "wrong passcode is refused");
const relog = await call("/api/login", { method: "POST", body: { name: "alex", passcode: "alex-pass" } });
check(Boolean(relog.token), "sign in with name and passcode");
check((await raw("/api/me")).status === 401, "API needs sign-in");
check((await raw("/robots.txt").then((r) => r.text())).includes("Disallow: /"), "search engines are kept out");

await call("/api/couple/together-since", { method: "POST", token: a.token, body: { date: "2023-02-14" } });
await call("/api/notes", { method: "POST", token: a.token, body: { text: "Good morning! ☀️" } });
await call("/api/mood", { method: "POST", token: a.token, body: { emoji: "🥰", label: "loved" } });
const future = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
await call("/api/countdowns", { method: "POST", token: b.token, body: { title: "Beach trip", date: future } });
const w = await call("/api/widget", { token: b.token });
check(w.note?.text === "Good morning! ☀️", "Sam's widget shows Alex's note");
check(w.mood?.emoji === "🥰", "Sam's widget shows Alex's mood");
check(w.days_together > 0, "days together counted");
check(w.next_countdown?.days_left === 10, "countdown shows 10 days left");

// Scriptable widget key: read-only
const { script } = await call("/api/widget-keys", { method: "POST", token: b.token });
const widgetKey = script.match(/LEO_KEY = "([^"]+)"/)[1];
check((await call("/api/widget", { token: widgetKey })).note?.text === "Good morning! ☀️", "Scriptable key reads the widget");
check((await raw("/api/notes", { method: "POST", token: widgetKey, body: { text: "x" } })).status === 403, "Scriptable key can't send");

// AI connector: MCP with the key in the URL (Claude) and in a header (ChatGPT)
const conn = await call("/api/connector-tokens", { method: "POST", token: b.token });
check((await raw("/api/notes", { method: "POST", token: conn.key, body: { text: "x" } })).status === 403, "AI key can't use the app API");
const mcp = async (path, headers, method, params) => {
  const res = await fetch(BASE + path, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...headers }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  return res.json();
};
const urlPath = new URL(conn.url).pathname;
const init = await mcp(urlPath, {}, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "smoke", version: "1" } });
check(init.result?.serverInfo?.name === "leo", "MCP initialize (key in URL)");
const list = await mcp("/mcp", { authorization: `Bearer ${conn.key}` }, "tools/list", {});
check(list.result.tools.find((t) => t.name === "get_widget")?.annotations?.readOnlyHint === true, "MCP with header key; read tools marked read-only");
const sent = await mcp(urlPath, {}, "tools/call", { name: "send_note", arguments: { text: "Love you, see you tonight" } });
check(!sent.result.isError, "MCP send_note works");
check((await call("/api/widget", { token: a.token })).note?.via === "ai", "Alex's widget shows Sam's AI-sent note");

// Plain HTTP AI endpoints (ChatGPT GPT actions, iPhone Shortcuts)
await call("/ai/note", { method: "POST", token: conn.key, body: { text: "From a Shortcut", via: "shortcut" } });
check((await call("/api/widget", { token: a.token })).note?.text === "From a Shortcut", "Shortcut/GPT note endpoint works");
check((await call("/openapi.json")).paths["/ai/note"], "OpenAPI file for ChatGPT GPT actions");

// ---- Version 2: hearts, taps, scheduled notes, doodles, lists, colors, passcodes ----
const alexNote = (await call("/api/widget", { token: b.token })).note;
await call(`/api/posts/${alexNote.id}/react`, { method: "POST", token: b.token, body: { emoji: "❤️" } });
check((await call("/api/widget", { token: a.token })).partner_reacted?.emoji === "❤️", "Alex sees Sam's heart on the widget");
check((await call("/api/widget", { token: b.token })).note?.my_reaction === "❤️", "Sam's widget remembers the heart");
const ownId = (await call("/api/feed", { token: a.token })).posts.find((p) => p.author_id === a.user.id && p.kind === "note").id;
check((await raw(`/api/posts/${ownId}/react`, { method: "POST", token: a.token, body: { emoji: "❤️" } })).status === 400, "you can't heart your own note");

await call("/api/tap", { method: "POST", token: a.token });
check(Boolean((await call("/api/widget", { token: b.token })).thinking_of_you), "thinking-of-you tap shows on the widget");

const later = await call("/api/notes", { method: "POST", token: a.token, body: { text: "Surprise for later", send_at: new Date(Date.now() + 3600_000).toISOString() } });
check(later.scheduled, "a note can be scheduled");
check((await call("/api/widget", { token: b.token })).note?.text !== "Surprise for later", "scheduled note stays hidden until its time");
check(!(await call("/api/feed", { token: b.token })).posts.some((p) => p.id === later.post.id), "partner's feed doesn't show it early");
check((await call("/api/feed", { token: a.token })).posts.find((p) => p.id === later.post.id)?.scheduled, "your own feed shows it as scheduled");
await call(`/api/posts/${later.post.id}`, { method: "DELETE", token: a.token });
check(!(await call("/api/feed", { token: a.token })).posts.some((p) => p.id === later.post.id), "a scheduled note can be cancelled");
await call("/api/settings", { method: "PATCH", token: b.token, body: { time_zone: "Asia/Kolkata" } });
const day = new Date(Date.now() + 20 * 86400000).toISOString().slice(0, 10);
const local = await call("/ai/note", { method: "POST", token: conn.key, body: { text: "AI later", send_at: `${day}T08:00` } });
check(local.show_at === `${day}T02:30:00.000Z`, "AI send_at without a zone is read in the sender's time zone");
await call(`/api/posts/${local.id}`, { method: "DELETE", token: b.token });

const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const up = await fetch(BASE + "/api/photos?kind=drawing&caption=For%20you", { method: "POST", headers: { authorization: `Bearer ${a.token}`, "content-type": "image/png" }, body: png });
check(up.status === 201, "a doodle uploads");
const wd = await call("/api/widget", { token: b.token });
check(wd.photo?.kind === "drawing" && wd.photo.caption === "For you", "widget shows the doodle");
const img = await fetch(wd.photo.url, { headers: { authorization: `Bearer ${widgetKey}` } });
check(img.ok && (await img.arrayBuffer()).byteLength === png.length, "Scriptable key can load the doodle image");

await call("/api/lists/items", { method: "POST", token: a.token, body: { list: "Date ideas", text: "Picnic at the lake" } });
const mcpAdd = await mcp(urlPath, {}, "tools/call", { name: "add_list_item", arguments: { list: "Groceries", text: "Strawberries" } });
check(!mcpAdd.result.isError, "MCP add_list_item works");
const lists = await call("/api/lists", { token: a.token });
check(lists.items.length === 2 && lists.lists.includes("Groceries"), "both people share the same lists");
const picnic = lists.items.find((i) => i.text === "Picnic at the lake");
await call(`/api/lists/items/${picnic.id}`, { method: "PATCH", token: b.token, body: { done: true } });
check((await call("/api/lists", { token: a.token })).items.find((i) => i.id === picnic.id).done === 1, "ticking an item shows for both");
const got = await mcp(urlPath, {}, "tools/call", { name: "get_lists", arguments: {} });
check(got.result.content[0].text.includes("Strawberries"), "MCP get_lists reads the lists");
const tap2 = await mcp(urlPath, {}, "tools/call", { name: "send_thinking_of_you", arguments: {} });
check(!tap2.result.isError, "MCP send_thinking_of_you works");
const r2 = await mcp(urlPath, {}, "tools/call", { name: "react_to_latest", arguments: { emoji: "❤️" } });
check(!r2.result.isError, "MCP react_to_latest works");

const st = await call("/api/settings", { token: b.token });
check(st.themes.length >= 6 && st.theme === "plum", "six widget colors to pick from");
await call("/api/settings", { method: "PATCH", token: b.token, body: { theme: "ocean", quiet_from: "22:00", quiet_to: "07:00" } });
check((await call("/api/widget", { token: b.token })).theme.name === "Ocean", "widget colors change");
check((await raw("/api/settings", { method: "PATCH", token: b.token, body: { theme: "nope" } })).status === 400, "unknown color is refused");
await call("/api/settings", { method: "PATCH", token: b.token, body: { quiet_from: null, quiet_to: null } });

check((await raw("/api/passcode", { method: "POST", token: a.token, body: { current: "wrong", new_passcode: "alex-new-pass" } })).status === 403, "changing passcode needs the current one");
await call("/api/passcode", { method: "POST", token: a.token, body: { current: "alex-pass", new_passcode: "alex-new-pass" } });
check((await raw("/api/me", { token: relog.token })).status === 401, "changing passcode signs out other devices");
check((await raw("/api/me", { token: a.token })).ok, "...but keeps this one");
check((await raw("/api/reset-passcode", { method: "POST", body: { name: "alex", setup_code: "wrong", new_passcode: "x-123456" } })).status === 403, "reset needs the setup code");
const reset = await call("/api/reset-passcode", { method: "POST", body: { name: "alex", setup_code: SETUP, new_passcode: "alex-reset-1" } });
check(Boolean(reset.token) && (await raw("/api/me", { token: a.token })).status === 401, "forgot passcode reset works and signs out old sessions");
check((await raw("/api/login", { method: "POST", body: { name: "alex", passcode: "alex-reset-1" } })).ok, "new passcode signs in");
a.token = reset.token;
check((await call("/api/widget", { token: widgetKey })).paired, "widget key keeps working after a passcode change");
console.log("\nAll checks passed.");
