// Runs the pasted Scriptable loader against a running LEO backend inside a pretend Scriptable app,
// so the loader and the widget code it downloads are checked without an iPhone.
// Run after smoke-test.mjs on the same database (it needs the two accounts and a note).
// Usage: node scripts/widget-test.mjs [base url]
import vm from "node:vm";
const BASE = process.argv[2] || "http://localhost:8787";
const check = (cond, label) => { if (!cond) throw new Error("FAILED: " + label); console.log("ok  " + label); };
const call = async (path, { token, ...opts } = {}) => {
  const res = await fetch(BASE + path, { ...opts, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: opts.body && JSON.stringify(opts.body) });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${opts.method || "GET"} ${path} -> ${res.status} ${JSON.stringify(data)}`);
  return data;
};

const { token } = await call("/api/login", { method: "POST", body: { name: "sam", passcode: "sam-pass" } });
const { script } = await call("/api/widget-keys", { method: "POST", token });
check(script.length < 4000 && script.includes("/api/widget-script"), "the pasted script is a small loader");
const key = script.match(/LEO_KEY = "([^"]+)"/)[1];
check((await fetch(BASE + "/api/widget-script", { headers: { authorization: `Bearer ${key}` } })).status === 200, "widget key can fetch the widget code");
check((await fetch(BASE + "/api/widget-script")).status === 401, "widget code needs a key");

// ---- A pretend Scriptable app ----------------------------------------------------------------------
const files = new Map(); // shared between runs, like the phone's storage
function scriptable({ offline = false, serve } = {}) {
  const shown = { texts: [], widget: null, imagesSaved: 0, downloads: [] };
  // Any drawing object: records text, accepts any setting, and any method returns another drawing object.
  const thing = () => new Proxy({}, {
    get: (t, p) => (p in t ? t[p] : p === "addText" ? (s) => { shown.texts.push(String(s)); return thing(); } : p === "then" ? undefined : () => thing()),
    set: (t, p, v) => { t[p] = v; return true; },
  });
  const ctx = {
    console, Date, JSON, Math, Promise, Error, encodeURIComponent,
    config: { runsInWidget: true, widgetFamily: "medium" },
    Script: { name: () => "LEO", setWidget: (w) => { shown.widget = w; }, complete: () => {} },
    FileManager: { local: () => ({
      documentsDirectory: () => "/docs", joinPath: (a, b) => `${a}/${b}`,
      fileExists: (p) => files.has(p), readString: (p) => files.get(p), writeString: (p, s) => { files.set(p, s); },
      readImage: (p) => (files.has(p) ? thing() : null), writeImage: (p) => { files.set(p, "<image>"); shown.imagesSaved++; },
      listContents: (d) => [...files.keys()].filter((p) => p.startsWith(d + "/")).map((p) => p.slice(d.length + 1)), remove: (p) => { files.delete(p); },
    }) },
    Request: class {
      constructor(url) { this.url = url; this.headers = {}; this.response = null; }
      async #get() {
        if (offline) throw new Error("The Internet connection appears to be offline.");
        const path = new URL(this.url).pathname;
        shown.downloads.push(path);
        const res = serve?.(path) ?? await fetch(this.url, { headers: this.headers });
        this.response = { statusCode: res.status };
        return res;
      }
      async loadString() { return (await this.#get()).text(); }
      async loadJSON() { return (await this.#get()).json(); }
      async loadImage() { await this.#get(); return thing(); }
    },
    ListWidget: function () { return thing(); }, LinearGradient: function () { return thing(); },
    DrawContext: function () { return thing(); }, Rect: function () { return thing(); }, Size: function () { return thing(); },
    Color: Object.assign(function () { return thing(); }, { white: () => thing() }),
    Font: new Proxy({}, { get: () => () => thing() }),
    importModule: (path) => {
      const module = { exports: {} };
      vm.runInContext(`(function (module, exports) {\n${files.get(path)}\n})`, ctx)(module, module.exports);
      return module.exports;
    },
  };
  vm.createContext(ctx);
  return { ctx, shown, run: () => vm.runInContext(`(async () => {\n${script}\n})()`, ctx) };
}

const notePosted = (await call("/api/widget", { token })).note?.text;

let phone = scriptable();
await phone.run();
check(phone.shown.widget && phone.shown.texts.includes(notePosted), "loader downloads the widget code and draws the note");
check([...files.keys()].some((p) => p.endsWith("leo-widget-code.js")), "loader keeps a working copy");

phone = scriptable({ offline: true });
await phone.run();
check(phone.shown.widget && phone.shown.texts.includes(notePosted), "offline: the kept copy draws the last note");

const broken = (path) => (path === "/api/widget-script" ? new Response("// LEO widget code v1\nmodule.exports = async function () { throw new Error('bad build'); };") : null);
phone = scriptable({ serve: broken });
await phone.run();
check(phone.shown.texts.includes(notePosted), "a broken new version falls back to the kept copy");

files.clear();
phone = scriptable({ offline: true });
await phone.run();
check(phone.shown.widget && phone.shown.texts.some((t) => t.includes("can't connect")), "first run offline shows a clear message");

// The same code also runs without importModule (the loader's backup path).
files.clear();
phone = scriptable();
phone.ctx.importModule = () => { throw new Error("no modules here"); };
await phone.run();
check(phone.shown.texts.includes(notePosted), "works without importModule too");

// The server tells the widget when to look again: soon right after a note.
const snap = await call("/api/widget", { token: key });
check(snap.refresh && snap.refresh.minutes <= 5 && snap.refresh.reason === "recent", "widget looks again in 5 minutes right after a note");
check(phone.shown.widget.refreshAfterDate instanceof Date || typeof phone.shown.widget.refreshAfterDate === "object", "widget asks iOS for its next refresh time");

// The website can tell when the widget last updated and that it runs the self-updating code.
const status = await call("/api/widget-status", { token });
check(status.mine && status.mine.seen_at > Date.now() - 60000 && status.mine.self_updating, "LEO knows the widget updated just now, on the self-updating script");

// Photos are shrunk once and kept on the phone, so later refreshes skip the photo download.
const alex = await call("/api/login", { method: "POST", body: { name: "alex", passcode: "alex-reset-1" } }); // smoke-test reset it
const png = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));
const up = await fetch(BASE + "/api/photos?notify=0", { method: "POST", headers: { authorization: `Bearer ${alex.token}`, "content-type": "image/png" }, body: png });
check(up.ok, "Alex sends a photo");
files.clear();
phone = scriptable();
await phone.run();
check(phone.shown.imagesSaved === 1 && phone.shown.downloads.some((p) => p.startsWith("/api/photos/")), "first refresh downloads the photo and keeps a widget-size copy");
phone = scriptable();
await phone.run();
check(!phone.shown.downloads.some((p) => p.startsWith("/api/photos/")), "next refresh uses the kept photo, no download");

console.log("\nWidget checks passed.");
