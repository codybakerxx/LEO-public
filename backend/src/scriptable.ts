// Builds the script for the free Scriptable app (App Store), which draws LEO's home screen and
// lock screen widget without Xcode, a Mac or an Apple Developer account.
//
// What people paste is a small loader (scriptableWidget). Each time it runs it fetches the widget's
// real drawing code (scriptableWidgetCode) from this Worker, so a widget change goes live with the next
// deploy and nobody has to paste a new script. The loader keeps the last copy that ran without an error,
// so the widget still works offline, or if a new version ever breaks.

// Bump when the loader's contract with the code changes (module.exports = async (LEO_URL, LEO_KEY) => {}).
export const WIDGET_CODE_MARK = "// LEO widget code v1";

export function scriptableWidget(origin: string, token: string): string {
  return `// LEO widget for Scriptable. Paste this whole script into a new Scriptable script named "LEO".
// It uses a read-only key: it can show your widget but can't send anything.
// This is a small loader. Each time it runs it gets the newest widget design from your LEO site,
// so you never need to paste it again. It keeps the last working copy for when you're offline.
const LEO_URL = ${JSON.stringify(origin)};
const LEO_KEY = ${JSON.stringify(token)};

const fm = FileManager.local();
const dir = fm.documentsDirectory();
const goodPath = fm.joinPath(dir, "leo-widget-code.js");
const newPath = fm.joinPath(dir, "leo-widget-code-new.js");

// Loads saved widget code with Scriptable's importModule, or runs it directly if that isn't possible.
function load(path) {
  try { const m = importModule(path); if (typeof m === "function") return m; } catch (e) {}
  const module = { exports: {} };
  new Function("module", "exports", fm.readString(path))(module, module.exports);
  return module.exports;
}
async function run(path) {
  const draw = load(path);
  if (typeof draw !== "function") throw new Error("not LEO widget code");
  await draw(LEO_URL, LEO_KEY);
}

let fresh = null;
try {
  const r = new Request(LEO_URL + "/api/widget-script?t=" + Date.now());
  r.headers = { Authorization: "Bearer " + LEO_KEY };
  r.timeoutInterval = 10;
  const text = await r.loadString();
  if (r.response && r.response.statusCode === 200 && text.startsWith(${JSON.stringify(WIDGET_CODE_MARK)})) fresh = text;
} catch (e) {}

let done = false;
if (fresh) {
  const same = fm.fileExists(goodPath) && fm.readString(goodPath) === fresh;
  try {
    if (!same) fm.writeString(newPath, fresh);
    await run(same ? goodPath : newPath);
    if (!same) fm.writeString(goodPath, fresh);
    done = true;
  } catch (e) {}
}
if (!done && fm.fileExists(goodPath)) {
  try { await run(goodPath); done = true; } catch (e) {}
}
if (!done) {
  const w = new ListWidget();
  const g = new LinearGradient(); g.colors = [new Color("#3b1f4a"), new Color("#5a2f6e")]; g.locations = [0, 1];
  w.backgroundGradient = g;
  const t = w.addText("LEO can't connect right now");
  t.textColor = Color.white(); t.font = Font.boldRoundedSystemFont(14);
  w.url = LEO_URL + "/?from=widget";
  w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000);
  if (config.runsInWidget) Script.setWidget(w); else await w.presentMedium();
  Script.complete();
}
`;
}

// The widget's drawing code, served at /api/widget-script and run by the loader above through
// Scriptable's importModule. Change the widget here: it reaches both phones at their next refresh.
export function scriptableWidgetCode(): string {
  return `${WIDGET_CODE_MARK}
module.exports = async function (LEO_URL, LEO_KEY) {
const fm = FileManager.local();
const cachePath = fm.joinPath(fm.documentsDirectory(), "leo-cache.json");

async function load(path, kind) {
  const r = new Request(LEO_URL + path);
  r.headers = { Authorization: "Bearer " + LEO_KEY };
  r.timeoutInterval = 15;
  return kind === "image" ? await r.loadImage() : await r.loadJSON();
}

const family = config.widgetFamily || "medium";
let data, live = false;
try {
  data = await load("/api/widget?family=" + encodeURIComponent(family) + "&t=" + Date.now());
  if (data.error) throw new Error(data.error);
  fm.writeString(cachePath, JSON.stringify(data));
  live = true;
} catch (e) {
  data = fm.fileExists(cachePath) ? JSON.parse(fm.readString(cachePath)) : null;
}

// Colors come from the theme you pick on the LEO website (Settings, Widget colors).
const T = (data && data.theme) || { bg: ["#3b1f4a", "#5a2f6e"], accent: "#ffb38a", text: "#ffffff" };
const BG1 = new Color(T.bg[0]), BG2 = new Color(T.bg[1]), ACCENT = new Color(T.accent), WHITE = new Color(T.text);
const bgGradient = () => { const g = new LinearGradient(); g.colors = [BG1, BG2]; g.locations = [0, 1]; return g; };

function ago(ms) {
  const m = Math.round((Date.now() - ms) / 60000);
  return m < 1 ? "just now" : m < 60 ? m + "m ago" : m < 1440 ? Math.round(m / 60) + "h ago" : Math.round(m / 1440) + "d ago";
}

// Photos are shrunk to widget size (and darkened behind a note) once, then kept on the phone.
// iOS gives a widget about 30 MB and drops a refresh that goes over, or whose picture is too big,
// so a full-size photo can quietly stop the widget from updating. A kept copy also makes each
// refresh quicker: only the small data download is left.
async function widgetPhoto(photo, darken) {
  const docs = fm.documentsDirectory();
  const path = fm.joinPath(docs, "leo-photo-" + String(photo.id).replace(/[^a-zA-Z0-9_-]/g, "") + (darken ? "-d" : "") + ".jpg");
  try { if (fm.fileExists(path)) { const kept = fm.readImage(path); if (kept) return kept; } } catch (e) {}
  const img = await load(photo.url.replace(/^https?:\\/\\/[^/]+/, ""), "image");
  let out = img;
  try {
    const scale = Math.min(1, 900 / Math.max(img.size.width, img.size.height));
    const ctx = new DrawContext();
    ctx.respectScreenScale = false; ctx.opaque = true;
    ctx.size = new Size(Math.round(img.size.width * scale), Math.round(img.size.height * scale));
    ctx.drawImageInRect(img, new Rect(0, 0, ctx.size.width, ctx.size.height));
    if (darken) { ctx.setFillColor(new Color("#000000", 0.4)); ctx.fillRect(new Rect(0, 0, ctx.size.width, ctx.size.height)); }
    out = ctx.getImage();
  } catch (e) {}
  try {
    for (const f of fm.listContents(docs)) if (String(f).startsWith("leo-photo-")) fm.remove(fm.joinPath(docs, f));
    fm.writeImage(path, out);
  } catch (e) {}
  return out;
}

const lockScreen = family.startsWith("accessory");
const w = new ListWidget();
// When to look again. iOS decides when widgets refresh and gives each one roughly 40 to 70 refreshes
// a day, never sooner than about 5 minutes apart. LEO's server picks the time (data.refresh): every
// 5 minutes right after a note or while your partner has LEO open, the minute one of their scheduled
// notes comes out, every 20 minutes otherwise, and rarely during your quiet hours.
const nowDate = new Date();
let nextAt = live && data && data.refresh && data.refresh.at > Date.now() ? data.refresh.at : 0;
if (!nextAt) {
  const lastAt = data && data.paired ? Math.max((data.note && data.note.sent_at) || 0, (data.photo && data.photo.sent_at) || 0) : 0;
  nextAt = Date.now() + (live && Date.now() - lastAt < 30 * 60 * 1000 ? 5 : live ? 20 : 10) * 60 * 1000;
}
w.refreshAfterDate = new Date(nextAt);
const updatedAt = nowDate.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

// What a tap does. You choose it on the LEO website (Settings, Widget), no new script needed.
//   site    = open LEO in Safari
//   refresh = open Scriptable, which refreshes this widget right away
//   app     = try to open LEO's home screen app (works on some iPhones)
// Apple opens the widget's own app (Scriptable) first on every tap; Scriptable then opens this link.
const TAP = (data && data.widget_tap) || "site";
if (TAP === "refresh") w.url = "scriptable:///run/" + encodeURIComponent(Script.name());
else if (TAP === "app") w.url = "webapp://" + LEO_URL.replace(/^https?:\\/\\//, "").replace(/\\/.*$/, "") + "/";
else w.url = LEO_URL + "/?from=widget";

// Scriptable 1.8 and later can put a refresh button on the widget: one tap reloads it in place.
function addRefresh(stack, color) {
  if (typeof stack.addRefreshButton !== "function") return;
  try {
    const b = stack.addRefreshButton("↻ " + updatedAt);
    if (b && color && "textColor" in b) b.textColor = color;
  } catch (e) {}
}

if (!data || !data.paired) {
  const t = w.addText(data ? "Open LEO to finish pairing" : "LEO can't connect right now");
  t.textColor = WHITE; t.font = Font.boldRoundedSystemFont(14);
  if (!lockScreen) w.backgroundGradient = bgGradient();
} else if (family === "accessoryInline") {
  w.addText(data.thinking_of_you ? "💗 " + data.partner.name + " is thinking of you" : (data.mood ? data.mood.emoji + " " : "💌 ") + (data.note ? data.note.text : "LEO"));
} else if (family === "accessoryCircular") {
  // Lock Screen widgets are drawn in one color that matches your wallpaper, so they use text only.
  w.addAccessoryWidgetBackground = true;
  const n = data.next_countdown ? data.next_countdown.days_left : data.days_together;
  const a = w.addText(n == null ? "♥" : String(n)); a.font = Font.boldRoundedSystemFont(20); a.centerAlignText();
  const b = w.addText(data.next_countdown ? "to go" : "days"); b.font = Font.systemFont(10); b.centerAlignText();
} else if (family === "accessoryRectangular") {
  const a = w.addText((data.thinking_of_you ? "💗 " : data.mood ? data.mood.emoji + " " : "💌 ") + data.partner.name); a.font = Font.boldSystemFont(13);
  const b = w.addText(data.note ? data.note.text : "No note yet"); b.font = Font.systemFont(13); b.lineLimit = 2;
  const when = data.note && data.note.sent_at ? ago(data.note.sent_at) : null;
  if (when) { const c = w.addText(when); c.font = Font.systemFont(11); c.textOpacity = 0.7; }
} else {
  w.backgroundGradient = bgGradient();
  // A doodle newer than the latest note takes over the widget; photos sit behind the note.
  const doodle = data.photo && data.photo.kind === "drawing" && (!data.note || data.photo.sent_at >= data.note.sent_at);
  if (data.photo) {
    try { w.backgroundImage = await widgetPhoto(data.photo, !doodle); } catch (e) {}
  }
  w.setPadding(14, 14, 14, 14);

  const head = w.addStack(); head.centerAlignContent();
  if (doodle) { head.backgroundColor = new Color("#000000", 0.45); head.cornerRadius = 10; head.setPadding(3, 8, 3, 8); }
  const who = head.addText((data.mood ? data.mood.emoji + "  " : "💌  ") + data.partner.name);
  who.textColor = WHITE; who.font = Font.boldRoundedSystemFont(13);
  head.addSpacer();
  const shownAt = doodle ? data.photo.sent_at : data.note && data.note.sent_at;
  if (shownAt) { const when = head.addText(ago(shownAt)); when.textColor = new Color(T.text, 0.75); when.font = Font.systemFont(11); }
  if (family !== "small") { head.addSpacer(6); addRefresh(head, WHITE); }

  w.addSpacer();
  if (!doodle) {
    const note = w.addText(data.note ? data.note.text : "No note yet");
    note.textColor = WHITE; note.font = Font.semiboldRoundedSystemFont(family === "small" ? 15 : 18);
    note.lineLimit = family === "large" ? 8 : 4; note.minimumScaleFactor = 0.7;
    w.addSpacer();
  }

  const pills = [];
  if (data.thinking_of_you) pills.push("💗 thinking of you");
  if (data.partner_reacted && family !== "small") pills.push(data.partner_reacted.emoji + " on your " + (data.partner_reacted.to === "drawing" ? "doodle" : data.partner_reacted.to));
  if (data.days_together != null && family !== "small") pills.push(data.days_together + " days");
  if (data.next_countdown && family !== "small") pills.push(data.next_countdown.title + " in " + data.next_countdown.days_left + "d");
  if (pills.length) {
    const row = w.addStack(); row.spacing = 6;
    for (const text of pills.slice(0, family === "large" ? 4 : family === "small" ? 1 : 2)) {
      const p = row.addStack(); p.backgroundColor = ACCENT; p.cornerRadius = 9; p.setPadding(3, 8, 3, 8);
      const t = p.addText(text); t.font = Font.boldSystemFont(11); t.textColor = BG1; t.lineLimit = 1;
    }
  }
}

if (config.runsInWidget) Script.setWidget(w); else await w.presentMedium();
Script.complete();
};
`;
}
