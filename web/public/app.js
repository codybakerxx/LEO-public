// LEO web client. Talks to the same API as the Scriptable widget and the AI connector.
const $ = (id) => document.getElementById(id);
const state = { token: localStorage.getItem("leo.token"), me: null, widget: null, status: null, settings: null, list: localStorage.getItem("leo.list") || "Date ideas", tab: "home", imgs: {}, notify: true, later: false };
const MOODS = [["😊", "happy"], ["🥰", "loved"], ["😴", "sleepy"], ["😩", "stressed"], ["🤒", "sick"], ["🥳", "excited"], ["😢", "sad"], ["☕", "need coffee"], ["🏃", "busy"], ["🍕", "hungry"]];
const PHRASES = ["Good morning ☀️", "Love you ❤️", "Miss you", "Thinking of you", "On my way 🚗", "Good night 🌙"];
const INKS = ["#241629", "#ff7a90", "#ffb38a", "#f5c542", "#4caf7d", "#3d8bd9", "#8e5bd9", "#ffffff"];

async function api(path, opts = {}) {
  const isJson = opts.body && typeof opts.body === "object" && !(opts.body instanceof Blob);
  const res = await fetch(path, {
    ...opts,
    headers: { ...(isJson ? { "content-type": "application/json" } : {}), ...(state.token ? { authorization: `Bearer ${state.token}` } : {}), ...(opts.headers || {}) },
    body: isJson ? JSON.stringify(opts.body) : opts.body,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || `Request failed (${res.status})`), { status: res.status });
  return data;
}
let sayTimer = null;
const say = (t) => { $("msg").textContent = t; clearTimeout(sayTimer); if (t) sayTimer = setTimeout(() => ($("msg").textContent = ""), 4000); };
const tryit = (fn) => async (...a) => { try { await fn(...a); } catch (e) { say(e.message); } };
const ago = (ms) => { const m = Math.round((Date.now() - ms) / 60000); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };
const clock = (ms) => new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const when = (ms) => new Date(ms).toLocaleString([], { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const dayLabel = (ms) => {
  const d = new Date(ms), t = new Date(); const y = new Date(); y.setDate(t.getDate() - 1);
  if (d.toDateString() === t.toDateString()) return "Today";
  if (d.toDateString() === y.toDateString()) return "Yesterday";
  return d.toLocaleDateString([], { weekday: "long", month: "short", day: "numeric" });
};
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const setToken = (t) => { state.token = t; t ? localStorage.setItem("leo.token", t) : localStorage.removeItem("leo.token"); };
const myTz = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const partnerName = () => state.me?.partner?.name ?? "your partner";

const icon = (key) => `<svg class="icon i-${key}" aria-hidden="true"><use href="/icons.svg#${key}"/></svg>`;
function show(id) {
  for (const s of ["auth", "pair", "main", "loading", "retry"]) $(s).classList.toggle("hidden", s !== id);
  $("welcome").classList.toggle("hidden", id !== "auth" && id !== "pair");
}

const systemTheme = matchMedia("(prefers-color-scheme: dark)");
function renderAppearance() {
  const mode = localStorage.getItem("leo.appearance") || "system";
  const dark = mode === "system" ? systemTheme.matches : mode === "dark";
  document.documentElement.dataset.color = dark ? "dark" : "light";
  $("appearance").value = mode;
  $("themeColor").content = dark ? "#1c171e" : "#fcf9f6";
  $("appearanceBtn").innerHTML = icon(dark ? "sun" : "moon");
  $("appearanceBtn").title = dark ? "Switch to light mode" : "Switch to dark mode";
  $("appearanceBtn").setAttribute("aria-label", $("appearanceBtn").title);
}
function setAppearance(value) {
  localStorage.setItem("leo.appearance", value);
  renderAppearance();
}
$("appearance").onchange = (e) => setAppearance(e.target.value);
$("appearanceBtn").onclick = () => setAppearance(document.documentElement.dataset.color === "dark" ? "light" : "dark");
systemTheme.addEventListener("change", renderAppearance);
renderAppearance();

// ---- Sign in ---------------------------------------------------------------
let accountsOpen = false, authMode = "login";
function showPasscode(visible) {
  $("passcode").type = visible ? "text" : "password";
  $("reveal").innerHTML = icon(visible ? "hide" : "eye");
  $("reveal").setAttribute("aria-label", visible ? "Hide passcode" : "Show passcode");
  $("reveal").setAttribute("aria-pressed", String(visible));
}
function setAuthMode(mode) {
  authMode = mode;
  const reset = mode === "reset", signup = mode === "signup";
  $("authError").textContent = "";
  $("authTitle").textContent = reset ? "Reset passcode" : signup ? "Join LEO" : "Welcome back";
  $("authIntro").textContent = reset ? "Use your setup code to reset your passcode. This signs you out on other devices."
    : signup ? "Use the setup code you share with your partner." : "Sign in to your space for two.";
  $("authForm").classList.toggle("hidden", reset);
  $("resetForm").classList.toggle("hidden", !reset);
  $("setupHint").classList.toggle("hidden", !signup);
  $("setupCode").required = signup;
  $("setupCode").disabled = !signup;
  $("passcode").autocomplete = signup ? "new-password" : "current-password";
  $("passcode").minLength = signup ? 6 : 1;
  $("passcode").placeholder = signup ? "At least 6 characters" : "Your passcode";
  $("signupBtn").classList.toggle("hidden", !signup);
  $("loginBtn").disabled = mode !== "login";
  $("signupBtn").disabled = !signup;
  $("resetBtn").disabled = !reset;
  $("backToLogin").classList.toggle("hidden", mode === "login");
  for (const id of ["loginBtn", "forgot"]) $(id).classList.toggle("hidden", mode !== "login");
  $("createPrompt").classList.toggle("hidden", !accountsOpen || mode !== "login");
  if (reset) $("resetName").value = $("name").value;
  showPasscode(false);
}
async function showAuth() {
  setAuthMode("login");
  show("auth");
  const result = await api("/api/setup-status").catch(() => null);
  accountsOpen = !!result?.accounts_open;
  $("createPrompt").classList.toggle("hidden", !accountsOpen || authMode !== "login");
  if (!result) $("authError").textContent = "Can’t reach LEO. Check your connection and try again.";
}
$("forgot").onclick = () => setAuthMode("reset");
$("backToLogin").onclick = () => setAuthMode("login");
$("createAccount").onclick = () => setAuthMode("signup");
$("reveal").onclick = () => showPasscode($("passcode").type === "password");
$("authForm").onsubmit = $("resetForm").onsubmit = async (e) => {
  e.preventDefault();
  const mode = authMode;
  const submit = $(mode + "Btn");
  if (submit.disabled) return;
  submit.disabled = true;
  $("authError").textContent = "";
  try {
    const body = mode === "reset"
      ? { name: $("resetName").value, setup_code: $("resetCode").value, new_passcode: $("resetPass").value }
      : { name: $("name").value, passcode: $("passcode").value, ...(mode === "signup" ? { setup_code: $("setupCode").value } : {}) };
    const { token } = await api(mode === "reset" ? "/api/reset-passcode" : "/api/" + mode, { method: "POST", body });
    setToken(token);
    $("resetForm").reset();
    $("authForm").reset();
    await refresh();
  } catch (error) {
    $("authError").textContent = error.message;
  } finally {
    submit.disabled = mode !== authMode;
  }
};
$("signOutBtn").onclick = $("pairSignOut").onclick = async () => {
  live?.close();
  await api("/api/logout", { method: "POST" }).catch(() => {});
  setToken(null);
  // Drop private media, drafts, generated keys and open settings before switching accounts.
  location.reload();
};
$("retryBtn").onclick = $("checkBtn").onclick = () => refresh();

// ---- Navigation ------------------------------------------------------------
function openTab(name) {
  state.tab = name;
  document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("hidden", t.id !== `tab-${name}`));
  for (const b of document.querySelectorAll("#tabs button")) {
    const active = b.dataset.go === name;
    b.classList.toggle("on", active);
    if (active) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  }
  if (name === "lists") loadLists().catch((e) => say(e.message));
  if (name === "dates") loadDates().catch((e) => say(e.message));
  if (name === "settings") loadSettings().catch((e) => say(e.message));
  if (name === "draw") redraw();
  if (name === "home") { noteChanged(); paintGreeting(); }
  window.scrollTo({ top: 0 });
}
$("main").addEventListener("click", (event) => {
  const trigger = event.target.closest("[data-go]");
  if (!trigger) return;
  openTab(trigger.dataset.go);
  if (trigger.id === "myWidgetLine") $("widgetStatus").scrollIntoView({ block: "center" });
});
for (const dialog of document.querySelectorAll("dialog")) {
  dialog.onclick = (e) => {
    if (e.target === dialog || e.target.closest("[data-close]")) dialog.close();
  };
}

// ---- Home ------------------------------------------------------------------
async function refresh() {
  if (!state.token) return showAuth();
  try {
    state.me = await api("/api/me");
    document.querySelectorAll(".me-name").forEach((e) => (e.textContent = state.me.user.name));
    if (!state.me.paired) return show("pair");
    document.querySelectorAll(".partner-name").forEach((e) => (e.textContent = partnerName()));
    if (!state.settings) {
      state.settings = await api("/api/settings");
      if (state.settings.time_zone !== myTz()) api("/api/settings", { method: "PATCH", body: { time_zone: myTz() } }).catch(() => {});
    }
    paintGreeting();
    markMood();
    show("main");
    noteChanged();
    await loadHome();
    connectLive();
  } catch (error) {
    if (error.status === 401) { setToken(null); return showAuth(); }
    show("retry");
  }
}

function paintGreeting() {
  const date = new Date(), hour = date.getHours();
  $("today").textContent = date.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" });
  $("greeting").textContent = `Good ${hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening"}, ${state.me.user.name}`;
}
function avatar(mine) {
  const name = mine ? state.me.user.name : partnerName();
  return `<span aria-hidden="true" class="avatar ${mine ? "mine" : "theirs"}">${esc(Array.from(name.trim())[0]?.toUpperCase())}</span>`;
}
function countdownLabel(days) {
  return days === 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`;
}
function milestones(w) {
  const d = w.days_together, c = w.next_countdown;
  const together = d == null ? "" : `<button data-go="dates">${icon("heart")}<span>${d.toLocaleString()} ${d === 1 ? "day" : "days"} together</span></button>`;
  const countdown = c ? `<button data-go="dates">${icon("calendar")}<span>${esc(c.title)} ${countdownLabel(c.days_left)}</span></button>` : "";
  $("milestones").innerHTML = together + countdown;
}

// Cache in-flight requests as well as object URLs. A feed thumbnail and the
// featured post often reference the same private photo.
async function authedImage(url) {
  const path = new URL(url, location.href).pathname;
  if (!state.imgs[path]) {
    state.imgs[path] = fetch(path, { headers: { authorization: `Bearer ${state.token}` } })
      .then(async (r) => {
        if (!r.ok) throw new Error("Image unavailable");
        return URL.createObjectURL(await r.blob());
      }).catch(() => { delete state.imgs[path]; return null; });
  }
  return state.imgs[path];
}
function viewImage(image) {
  if (!image?.src) return;
  $("fullImage").src = image.src;
  $("fullImage").alt = image.alt;
  $("viewer").showModal();
}
$("pvDoodle").onclick = () => viewImage($("pvImage"));
function paintTheme(theme) {
  const p = $("preview");
  p.style.setProperty("--w1", theme.bg[0]);
  p.style.setProperty("--w2", theme.bg[1]);
  p.dataset.theme = theme.key;
}

let homeRequest = 0;
async function loadHome() {
  const seq = ++homeRequest;
  const [w, status] = await Promise.all([api("/api/widget"), api("/api/widget-status").catch(() => null)]);
  if (seq !== homeRequest) return;
  state.widget = w;
  state.status = status;
  paintTheme(w.theme);
  paintGreeting();
  milestones(w);
  const presence = status?.partner_open ? " · LEO open" : "";
  $("partnerChip").innerHTML = avatar(true) + avatar(false) + (presence ? '<span class="live"></span>' : "");
  $("partnerChip").title = `${state.me.user.name} & ${partnerName()}${presence}`;
  $("partnerChip").setAttribute("aria-label", $("partnerChip").title + " · Settings");

  const doodle = w.photo?.kind === "drawing" && (!w.note || w.photo.sent_at >= w.note.sent_at);
  const target = (doodle || !w.note) ? w.photo : w.note;
  const preview = $("preview");
  $("pvWho").textContent = `From ${w.partner.name}`;
  $("pvWhen").textContent = target ? ago(target.sent_at) + viaLabel(target.via) : "";
  $("pvNote").textContent = doodle ? "" : w.note?.text ?? (w.photo ? w.photo.caption : "Your first note will appear here.");
  preview.classList.toggle("long-note", $("pvNote").textContent.length > 75);
  const pills = [];
  if (w.mood) pills.push(`${w.mood.emoji} ${w.mood.label ? "Feeling " + w.mood.label : ""}`);
  if (w.thinking_of_you) pills.push(`Thinking of you · ${ago(w.thinking_of_you.sent_at)}`);
  if (w.partner_reacted) pills.push(`${w.partner_reacted.emoji} on your ${w.partner_reacted.to === "drawing" ? "doodle" : w.partner_reacted.to === "tap" ? "thinking of you" : w.partner_reacted.to}`);
  $("pvPills").innerHTML = pills.map((s) => `<span>${esc(s)}</span>`).join("");
  const heart = $("pvHeart");
  heart.classList.toggle("hidden", !target);
  heart.dataset.id = target?.id ?? "";
  heart.setAttribute("aria-pressed", String(!!target?.my_reaction));
  heart.setAttribute("aria-label", target?.my_reaction ? "Remove heart" : "Send a heart");
  paintWidgetLines();

  // Don't block text and activity while the private image loads.
  const media = w.photo ? authedImage(w.photo.url) : Promise.resolve(null);
  if (preview.dataset.photo !== w.photo?.id) {
    preview.style.removeProperty("--photo");
    preview.classList.remove("photo");
    $("pvDoodle").classList.add("hidden");
  }
  preview.dataset.photo = w.photo?.id || "";
  media.then((url) => {
    if (seq !== homeRequest) return;
    $("pvDoodle").classList.toggle("hidden", !doodle || !url);
    preview.classList.toggle("photo", !!url && !doodle);
    if (url && doodle) $("pvImage").src = url;
    if (url && !doodle) preview.style.setProperty("--photo", `url("${url}")`);
    if (w.photo && !url && !w.note) $("pvNote").textContent = "This image couldn’t load.";
  });
  await loadFeed();
}

function paintWidgetLines() {
  const s = state.status, line = $("myWidgetLine");
  let text = "Widget settings", warn = false;
  if (s) {
    if (!s.mine) text = "Set up your widget";
    else if (!s.mine.self_updating) { text = "Update your widget script"; warn = true; }
    else { text = `Widget updated ${ago(s.mine.seen_at)}`; warn = Date.now() - s.mine.seen_at > 3 * 3600_000; }
  }
  line.innerHTML = icon("phone") + esc(text) + icon("next");
  line.classList.toggle("warn", warn);
  const p = s?.partner;
  $("theirWidgetLine").textContent = s?.partner_open ? `${partnerName()} has LEO open`
    : p ? `${partnerName()}’s widget updated ${ago(p.seen_at)}` : `Paired with ${partnerName()}`;
}

// ---- Activity --------------------------------------------------------------
const viaLabel = (via) => via === "ai" ? " · via AI" : via === "shortcut" ? " · via Shortcut" : "";
let posts = [], expanded = false, feedRequest = 0;
async function loadFeed() {
  const seq = ++feedRequest;
  const result = await api("/api/feed?limit=30");
  if (seq !== feedRequest) return;
  posts = result.posts;
  renderFeed();
}
function postBody(p, mine) {
  if (p.kind === "mood") return `<span class="subtle">Feeling ${esc(p.text || "")} ${esc(p.emoji)}</span>`;
  if (p.kind === "tap") return `<span class="tap-line">${icon("tap")}${mine ? "Thinking of " + esc(partnerName()) : "Thinking of you"}</span>`;
  if (p.kind === "photo" || p.kind === "drawing") {
    const type = p.kind === "drawing" ? "Doodle" : "Photo";
    const photo = p.media_key
      ? `<button class="thumbnail ${p.kind}" aria-label="View ${type.toLowerCase()}"><img data-src="/api/photos/${encodeURIComponent(p.media_key)}" alt="${type}"/></button>`
      : `<span class="meta">${type} no longer available</span>`;
    return photo + (p.text ? `<div class="caption">${esc(p.text)}</div>` : "");
  }
  return esc(p.text);
}
function postRow(p) {
  const mine = p.author_id === state.me.user.id;
  const at = p.show_at ?? p.created_at;
  const canReact = !p.scheduled && !["mood","tap"].includes(p.kind);
  const seen = mine && canReact && (state.status?.partner?.seen_at ?? 0) >= at;
  let action = "";
  if (p.scheduled) action = `<button class="link cancel" data-cancel="${esc(p.id)}">Cancel</button>`;
  else if (canReact && !mine) {
    action = `<button class="icon-btn react" data-react="${esc(p.id)}" aria-pressed="${!!p.reaction}" aria-label="${p.reaction ? "Remove heart" : "Send a heart"}">${icon("heart")}</button>`;
  } else if (p.reaction) action = `<span class="react received" title="${esc(partnerName())} reacted">${p.reaction === "❤️" ? icon("heart") : esc(p.reaction)}</span>`;
  const date = dayLabel(at);
  const stamp = p.scheduled ? "Scheduled · " + when(at) : date === "Today" ? clock(at) : date + " · " + clock(at);
  return `<li class="post${p.scheduled ? " scheduled" : ""}">
    ${avatar(mine)}
    <div class="post-main">
      <div class="post-head">
        <strong>${esc(mine ? "You" : partnerName())}${seen ? `<span class="tick" role="img" title="On their widget" aria-label="On their widget">${icon("check")}</span>` : ""}</strong>
        <time datetime="${new Date(at).toISOString()}">${esc(stamp)}${viaLabel(p.via)}</time>
      </div>
      <div class="post-body">${postBody(p, mine)}</div>
    </div>${action}</li>`;
}
function renderFeed() {
  const filter = $("feedFilter").value;
  const matches = posts.filter((p) => filter === "all" || (filter === "scheduled" ? p.scheduled : p.kind === filter));
  const shown = expanded ? matches : matches.slice(0, 5);
  $("filterName").textContent = $("feedFilter").selectedOptions[0].text;
  $("feed").innerHTML = shown.map(postRow).join("") ||
    `<li class="empty">${icon("mail")}${filter === "all" ? "Your notes, photos and doodles will appear here." : "No recent activity in this category."}</li>`;
  $("feedMore").classList.toggle("hidden", matches.length <= 5);
  $("feedMore").setAttribute("aria-expanded", String(expanded));
  $("feedMore").innerHTML = expanded ? "Show less" : "View all activity " + icon("arrow");
  for (const img of $("feed").querySelectorAll("img")) {
    authedImage(img.dataset.src).then((url) => {
      if (url) img.src = url;
      else img.parentElement.replaceWith("Image unavailable");
    });
  }
}
$("feedFilter").onchange = () => { expanded = false; renderFeed(); };
$("feedMore").onclick = () => {
  expanded = !expanded;
  renderFeed();
  if (!expanded) document.querySelector(".journal").scrollIntoView({ block: "start" });
};
async function react(button, id) {
  if (!id || button.disabled) return;
  const on = button.getAttribute("aria-pressed") === "true";
  button.disabled = true;
  try {
    await api(`/api/posts/${encodeURIComponent(id)}/react`, { method: "POST", body: { emoji: on ? null : "❤️" } });
    say(on ? "Heart removed" : "Heart sent");
    await loadHome();
  } finally { button.disabled = false; }
}
$("feed").onclick = tryit(async (e) => {
  const r = e.target.closest("[data-react]"), c = e.target.closest("[data-cancel]"), thumb = e.target.closest(".thumbnail");
  if (thumb) viewImage(thumb.querySelector("img"));
  if (r) await react(r, r.dataset.react);
  if (c && confirm("Cancel this scheduled note?")) { await api(`/api/posts/${c.dataset.cancel}`, { method: "DELETE" }); say("Cancelled"); await loadFeed(); }
});
$("pvHeart").onclick = tryit(() => react($("pvHeart"), $("pvHeart").dataset.id));

// ---- Notes and quick actions -----------------------------------------------
const note = $("noteText");
let sending = false;
function noteChanged() {
  note.style.height = "auto";
  note.style.height = Math.min(note.scrollHeight, 180) + "px";
  const n = note.value.length;
  $("noteCount").textContent = n > 220 ? `${280 - n} left` : "";
  $("noteBtn").disabled = sending || !note.value.trim();
}
note.oninput = noteChanged;
note.onkeydown = (e) => {
  if (!e.isComposing && e.key === "Enter" && !e.shiftKey && matchMedia("(hover: hover)").matches) {
    e.preventDefault();
    $("noteBtn").click();
  }
};
function toggleNotify() {
  state.notify = !state.notify;
  for (const id of ["notifyChip", "drawNotify"]) {
    $(id).setAttribute("aria-pressed", String(state.notify));
    $(id).innerHTML = state.notify ? icon("bell") + "<span>Notify</span>" : icon("quiet") + "<span>Quiet</span>";
    $(id).title = state.notify ? "Notifications on for notes, photos and doodles" : "Send notes, photos and doodles quietly";
  }
}
$("notifyChip").onclick = $("drawNotify").onclick = toggleNotify;
$("laterChip").onclick = () => {
  state.later = !state.later;
  $("laterChip").setAttribute("aria-pressed", String(state.later));
  $("scheduleField").classList.toggle("hidden", !state.later);
  $("noteBtn").innerHTML = state.later ? "Schedule " + icon("clock") : "Send " + icon("send");
  if (state.later && !$("laterAt").value) {
    const t = new Date(Date.now() + 86400000); t.setHours(7, 0, 0, 0);
    $("laterAt").value = new Date(t - t.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  }
};
function disclosure(trigger, panel) {
  const open = $(panel).classList.toggle("hidden") === false;
  $(trigger).setAttribute("aria-expanded", String(open));
}
$("phraseChip").onclick = () => disclosure("phraseChip", "phrases");
$("phrases").innerHTML = PHRASES.map((p) => `<button>${esc(p)}</button>`).join("");
$("phrases").onclick = (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const addition = (note.value.trim() ? " " : "") + b.textContent;
  if (note.value.length + addition.length > note.maxLength) return say("This phrase won’t fit in your note.");
  note.value += addition;
  $("phraseChip").click();
  noteChanged();
  note.focus();
};
$("noteBtn").onclick = tryit(async () => {
  if (!note.value.trim() || sending) return;
  const time = Date.parse($("laterAt").value);
  if (state.later && (!Number.isFinite(time) || time <= Date.now() + 60000)) {
    $("laterAt").focus();
    return say("Pick a time at least a minute ahead.");
  }
  const body = { text: note.value, via: "web", notify: state.notify, ...(state.later ? { send_at: new Date(time).toISOString() } : {}) };
  sending = true;
  noteChanged();
  try {
    const r = await api("/api/notes", { method: "POST", body });
    if (body.text === note.value) note.value = "";
    if (state.later) $("laterChip").click();
    $("laterAt").value = "";
    say(r.scheduled ? `Scheduled for ${when(r.post.show_at)}` : body.notify ? "Note sent" : "Sent quietly");
    await loadHome();
  } finally {
    sending = false;
    noteChanged();
  }
});

$("tapBtn").onclick = tryit(async () => {
  $("tapBtn").disabled = true;
  try {
    await api("/api/tap", { method: "POST" });
    say(`${partnerName()} will know you’re thinking of them`);
    await loadHome();
  } finally { $("tapBtn").disabled = false; }
});
$("photoBtn").onclick = () => $("photoInput").click();
$("photoInput").onchange = tryit(async (ev) => {
  const file = ev.target.files[0]; if (!file) return;
  ev.target.value = "";
  say("Sending photo…");
  await api(`/api/photos?notify=${state.notify ? 1 : 0}`, { method: "POST", body: await shrink(file), headers: { "content-type": "image/jpeg" } });
  say("Photo sent"); await loadHome();
});
$("moods").innerHTML = MOODS.map(([e, l]) => `<button title="${l}" data-e="${e}" data-l="${l}">${e}<span>${l}</span></button>`).join("");
function markMood() {
  const current = localStorage.getItem("leo.mood." + state.me.user.id);
  for (const b of $("moods").children) b.setAttribute("aria-pressed", String(b.dataset.e === current));
  if (current) $("moodToggle").title = "Your mood " + current;
}
$("moodToggle").onclick = () => disclosure("moodToggle", "moods");
$("moods").onclick = tryit(async (ev) => {
  const b = ev.target.closest("button"); if (!b) return;
  await api("/api/mood", { method: "POST", body: { emoji: b.dataset.e, label: b.dataset.l, via: "web" } });
  localStorage.setItem("leo.mood." + state.me.user.id, b.dataset.e);
  markMood();
  disclosure("moodToggle", "moods");
  say(`Mood set to ${b.dataset.l}`); await loadHome();
});

// Resize photos in the browser so they stay small (widget images don't need to be huge).
async function shrink(file) {
  const img = await createImageBitmap(file);
  const scale = Math.min(1, 1200 / Math.max(img.width, img.height));
  const canvas = Object.assign(document.createElement("canvas"), { width: Math.round(img.width * scale), height: Math.round(img.height * scale) });
  canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise((res) => canvas.toBlob(res, "image/jpeg", 0.82));
}

// ---- Draw ------------------------------------------------------------------
const pad = $("pad"), ctx = pad.getContext("2d");
const ink = { color: INKS[1], size: 14 };
let strokes = [], current = null;
function redraw() {
  const theme = state.widget?.theme ?? { bg: ["#3b1f4a", "#5a2f6e"] };
  const g = ctx.createLinearGradient(0, 0, pad.width, pad.height);
  g.addColorStop(0, theme.bg[0]); g.addColorStop(1, theme.bg[1]);
  ctx.fillStyle = g; ctx.fillRect(0, 0, pad.width, pad.height);
  $("undoBtn").disabled = $("clearBtn").disabled = $("drawSend").disabled = !strokes.length;
  ctx.lineCap = ctx.lineJoin = "round";
  for (const s of strokes) {
    ctx.strokeStyle = s.color; ctx.lineWidth = s.size; ctx.beginPath();
    s.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    if (s.pts.length === 1) ctx.lineTo(s.pts[0][0] + 0.1, s.pts[0][1]);
    ctx.stroke();
  }
}
const at = (e) => { const r = pad.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * pad.width, ((e.clientY - r.top) / r.height) * pad.height]; };
pad.onpointerdown = (e) => { pad.setPointerCapture(e.pointerId); current = { color: ink.color, size: ink.size, pts: [at(e)] }; strokes.push(current); redraw(); };
pad.onpointermove = (e) => { if (!current) return; current.pts.push(at(e)); redraw(); };
pad.onpointerup = pad.onpointercancel = () => { current = null; };
const colorNames = ["Ink", "Rose", "Peach", "Sunflower", "Mint", "Sky", "Violet", "White"];
$("inks").innerHTML = INKS.map((c, i) => `<button class="ink" style="--ink-color:${c}" data-ink="${c}" aria-label="${colorNames[i]} ink"></button>`).join("");
function selectTool(key, value) {
  ink[key === "ink" ? "color" : "size"] = key === "size" ? Number(value) : value;
  for (const x of document.querySelectorAll(`[data-${key}]`)) {
    x.setAttribute("aria-pressed", String(x.dataset[key] === value));
  }
}
for (const key of ["ink", "size"]) {
  for (const b of document.querySelectorAll(`[data-${key}]`)) b.onclick = () => selectTool(key, b.dataset[key]);
}
selectTool("ink", ink.color);
selectTool("size", String(ink.size));
$("undoBtn").onclick = () => { strokes.pop(); redraw(); };
$("clearBtn").onclick = () => { if (strokes.length && confirm("Clear the drawing?")) { strokes = []; redraw(); } };
$("drawSend").onclick = tryit(async () => {
  if (!strokes.length) return say("Draw something first");
  $("drawSend").disabled = true;
  const blob = await new Promise((r) => pad.toBlob(r, "image/png"));
  const cap = $("drawCaption").value.trim();
  await api(`/api/photos?kind=drawing&notify=${state.notify ? 1 : 0}${cap ? `&caption=${encodeURIComponent(cap)}` : ""}`, { method: "POST", body: blob, headers: { "content-type": "image/png" } }).finally(() => { $("drawSend").disabled = false; });
  strokes = []; $("drawCaption").value = ""; redraw();
  say("Doodle sent"); openTab("home"); await loadHome();
});

// ---- Lists -----------------------------------------------------------------
async function loadLists() {
  const { lists, items } = await api("/api/lists");
  if (!lists.includes(state.list)) lists.push(state.list);
  $("listChips").innerHTML = lists.map((l) => {
    const count = items.filter((i) => i.list === l && !i.done).length;
    return `<button aria-pressed="${l === state.list}" data-list="${esc(l)}">${esc(l)}<span>${count}</span></button>`;
  }).join("");
  const mine = items.filter((i) => i.list === state.list);
  $("listName").textContent = state.list;
  $("listCount").textContent = mine.length ? `${mine.filter((i) => i.done).length} of ${mine.length} done` : "";
  $("items").innerHTML = mine.map((i) => `<li class="${i.done ? "done" : ""}">
    <label><input type="checkbox" data-done="${esc(i.id)}" ${i.done ? "checked" : ""}/>
      <span><span>${esc(i.text)}</span><small>${i.added_by === state.me.user.id ? "You" : esc(partnerName())}${viaLabel(i.via)}</small></span>
    </label><button class="icon-btn" data-del="${esc(i.id)}" aria-label="Delete item">${icon("trash")}</button>
  </li>`).join("") || `<li class="empty">${icon("list")}Add your first item to share this list.</li>`;
}
async function selectList(name) {
  state.list = name;
  localStorage.setItem("leo.list", name);
  await loadLists();
  $("listChips").querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
}
$("listChips").onclick = tryit(async (e) => {
  const b = e.target.closest("button");
  if (b) await selectList(b.dataset.list);
});
$("newList").onclick = () => { $("listForm").reset(); $("listDialog").showModal(); };
$("listForm").onsubmit = tryit(async (e) => {
  e.preventDefault();
  const name = $("newListName").value.trim();
  if (!name) return;
  $("listDialog").close();
  await selectList(name);
  $("itemText").focus();
});
$("itemForm").onsubmit = tryit(async (e) => {
  e.preventDefault();
  if (!$("itemText").value.trim()) return;
  await api("/api/lists/items", { method: "POST", body: { list: state.list, text: $("itemText").value } });
  $("itemText").value = "";
  await loadLists();
});
$("items").onchange = tryit(async (e) => {
  const box = e.target.closest("[data-done]");
  if (!box) return;
  try {
    await api(`/api/lists/items/${box.dataset.done}`, { method: "PATCH", body: { done: box.checked } });
  } catch (err) { box.checked = !box.checked; throw err; }
  await loadLists();
});
$("items").onclick = tryit(async (e) => {
  const x = e.target.closest("[data-del]");
  if (x && confirm("Delete this item?")) { await api(`/api/lists/items/${x.dataset.del}`, { method: "DELETE" }); await loadLists(); }
});

// ---- Dates -----------------------------------------------------------------
async function loadDates() {
  const [{ countdowns }, me] = await Promise.all([api("/api/countdowns"), api("/api/me")]);
  state.me.together_since = me.together_since;
  // Match the date boundary used for days_left in the widget response.
  const today = new Date().toISOString().slice(0, 10);
  $("countdowns").innerHTML = countdowns.map((c) => {
    const date = new Date(c.date + "T12:00");
    const days = Math.round((Date.parse(c.date) - Date.parse(today)) / 86400000);
    return `<li><div><b>${esc(c.title)}</b><small>${date.toLocaleDateString([], { month: "long", day: "numeric", year: "numeric" })}</small></div>
      <span class="pill">${days === 0 ? "Today" : days === 1 ? "1 day" : days + " days"}</span>
      <button class="icon-btn" data-cd="${esc(c.id)}" aria-label="Delete countdown">${icon("trash")}</button></li>`;
  }).join("") || `<li class="empty">${icon("calendar")}Add a trip, anniversary or date night.</li>`;
  $("cdDate").min = today;
  $("since").max = today;
  if (!$("sinceForm").dataset.edited) $("since").value = state.me.together_since ?? "";
  const d = state.widget?.days_together;
  $("sinceNum").textContent = d != null ? d.toLocaleString() : "Us";
  $("sinceNote").textContent = d != null ? (d === 1 ? "day together" : "days together") : "When did it all start?";
}
$("countdowns").onclick = tryit(async (e) => {
  const b = e.target.closest("[data-cd]");
  if (b && confirm("Delete this countdown?")) {
    await api(`/api/countdowns/${b.dataset.cd}`, { method: "DELETE" });
    await Promise.all([loadDates(), loadHome()]);
  }
});
$("countdownForm").onsubmit = tryit(async (e) => {
  e.preventDefault();
  await api("/api/countdowns", { method: "POST", body: { title: $("cdTitle").value, date: $("cdDate").value } });
  $("countdownForm").reset();
  say("Countdown added");
  await Promise.all([loadDates(), loadHome()]);
});
$("since").oninput = () => { $("sinceForm").dataset.edited = "1"; };
$("sinceForm").onsubmit = tryit(async (e) => {
  e.preventDefault();
  const result = await api("/api/couple/together-since", { method: "POST", body: { date: $("since").value } });
  state.me.together_since = result.together_since;
  delete $("sinceForm").dataset.edited;
  say("Anniversary saved");
  await loadHome();
  await loadDates();
});

// ---- Settings: notifications, colors, widget, AI, passcode -----------------
const isIos = /iPhone|iPad|iPod/.test(navigator.userAgent);
const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const pushSupported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

async function currentSub() {
  if (!pushSupported) return null;
  const reg = await navigator.serviceWorker.getRegistration("/");
  return reg ? reg.pushManager.getSubscription() : null;
}
async function loadSettings() {
  const s = (state.settings = await api("/api/settings"));
  $("quietFrom").value = s.quiet_from ?? ""; $("quietTo").value = s.quiet_to ?? "";
  $("tapSelect").value = s.widget_tap || "site";
  paintWidgetStatus(await api("/api/widget-status").catch(() => null));
  $("swatches").innerHTML = s.themes.map((t) => `<button class="swatch ${t.key === s.theme ? "on" : ""}" aria-pressed="${t.key === s.theme}" data-theme="${t.key}" style="background:linear-gradient(135deg,${t.bg[0]},${t.bg[1]})"><span style="background:${t.accent}"></span>${esc(t.name)}</button>`).join("");
  const sub = await currentSub().catch(() => null);
  let help;
  if (isIos && !standalone) help = "On iPhone, notifications work once LEO is on your home screen: in Safari tap Share, then Add to Home Screen. Open LEO from the new icon and come back here.";
  else if (!pushSupported) help = "This browser can't show LEO notifications. On iPhone, add LEO to your home screen first (iOS 16.4 or later).";
  else if (Notification.permission === "denied") help = "Notifications are blocked for LEO. Turn them on in Settings, Notifications, LEO.";
  else help = sub ? `Notifications are on for this device. ${partnerName()}'s notes, photos, doodles and hearts will show up here.` : `Get a notification when ${partnerName()} sends a note, photo, doodle or heart. Free, no app needed.`;
  $("pushHelp").textContent = help;
  $("pushOnBtn").classList.toggle("hidden", Boolean(sub) || !pushSupported || (isIos && !standalone));
  $("pushTestBtn").classList.toggle("hidden", !sub);
  $("pushOffBtn").classList.toggle("hidden", !sub);
}
const keyBytes = (b64) => Uint8Array.from(atob(b64.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((b64.length + 3) % 4)), (c) => c.charCodeAt(0));
$("pushOnBtn").onclick = tryit(async () => {
  const perm = await Notification.requestPermission();
  if (perm !== "granted") return say("Notifications weren't allowed");
  const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  await navigator.serviceWorker.ready;
  const { publicKey } = await api("/api/push/key");
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) });
  await api("/api/push/subscribe", { method: "POST", body: sub.toJSON() });
  say("Notifications are on"); await loadSettings();
});
$("pushTestBtn").onclick = tryit(async () => { const r = await api("/api/push/test", { method: "POST" }); say(r.sent ? "Test sent. It should pop up in a moment." : "Nothing was sent. Check your quiet hours, or turn notifications off and on again."); });
$("pushOffBtn").onclick = tryit(async () => { const sub = await currentSub(); if (sub) { await api("/api/push/subscribe", { method: "DELETE", body: { endpoint: sub.endpoint } }); await sub.unsubscribe(); } say("Notifications off on this device"); await loadSettings(); });
$("quietBtn").onclick = tryit(async () => { await api("/api/settings", { method: "PATCH", body: { quiet_from: $("quietFrom").value || null, quiet_to: $("quietTo").value || null, time_zone: myTz() } }); say($("quietFrom").value ? `Quiet from ${$("quietFrom").value} to ${$("quietTo").value}` : "Quiet hours off"); });
$("swatches").onclick = tryit(async (e) => { const b = e.target.closest("[data-theme]"); if (!b) return; await api("/api/settings", { method: "PATCH", body: { theme: b.dataset.theme } }); say("Widget colors saved. Your widget picks them up at its next refresh."); await loadSettings(); state.widget = await api("/api/widget"); paintTheme(state.widget.theme); });

// Settings card: is each phone's widget on the self-updating script, and when did it last update?
function paintWidgetStatus(st) {
  if (!st) return;
  state.status = st;
  paintWidgetLines();
  const row = (who, w, isMe) => {
    if (!w) return `<li class="warn"><span class="dot"></span><span><b>${esc(who)}:</b> no widget yet${isMe ? ". The steps are below." : "."}</span></li>`;
    if (!w.self_updating) return `<li class="warn"><span class="dot"></span><span><b>${esc(who)}:</b> updated ${ago(w.seen_at)}, on the old script. Paste the new one once (steps below) so it updates itself.</span></li>`;
    const stale = Date.now() - w.seen_at > 3 * 3600_000;
    return `<li class="${stale ? "warn" : "ok"}"><span class="dot"></span><span><b>${esc(who)}:</b> updated ${ago(w.seen_at)}, updates automatically.${stale ? " iPhone may be holding it back. Open Scriptable once to wake it." : ""}</span></li>`;
  };
  $("widgetStatus").innerHTML = row("Your widget", st.mine, true) + row(`${partnerName()}'s widget`, st.partner, false);
}
$("tapSelect").onchange = tryit(async (e) => {
  const v = e.target.value; if (!v) return;
  await api("/api/settings", { method: "PATCH", body: { widget_tap: v } });
  say(v === "refresh" ? "A tap will refresh your widget" : v === "app" ? "A tap will try the Home Screen app" : "A tap will open LEO in Safari");
});
$("widgetBtn").onclick = tryit(async () => { const { script } = await api("/api/widget-keys", { method: "POST" }); $("widgetScript").value = script; $("widgetScript").classList.remove("hidden"); $("copyWidgetBtn").classList.remove("hidden"); });
$("copyWidgetBtn").onclick = () => copy($("widgetScript").value);
$("connectorBtn").onclick = tryit(async () => {
  const r = await api("/api/connector-tokens", { method: "POST" });
  $("connectorUrl").value = r.url; $("connectorKey").value = r.key; $("openapiUrl").textContent = r.openapi_url;
  $("connectorOut").classList.remove("hidden"); say(r.note);
});
$("revokeBtn").onclick = tryit(async () => { if (!confirm("Turn off every widget script and AI link you've made? You can make new ones after.")) return; await api("/api/keys", { method: "DELETE" }); $("connectorOut").classList.add("hidden"); $("widgetScript").classList.add("hidden"); $("copyWidgetBtn").classList.add("hidden"); $("connectorUrl").value = $("connectorKey").value = $("widgetScript").value = ""; say("All turned off"); });
$("passBtn").onclick = tryit(async () => { await api("/api/passcode", { method: "POST", body: { current: $("curPass").value, new_passcode: $("newPass").value } }); $("curPass").value = $("newPass").value = ""; say("Passcode changed. Your other devices were signed out."); });
document.addEventListener("click", (ev) => { const id = ev.target.dataset?.copy; if (id) copy($(id).value); });
async function copy(text) {
  try { await navigator.clipboard.writeText(text); say("Copied"); }
  catch { say("Couldn’t copy. Press and hold to copy instead."); }
}

// Keep the service worker up to date if notifications were turned on before.
if (pushSupported) navigator.serviceWorker.getRegistration("/").then((r) => r?.update()).catch(() => {});

// ---- Instant updates ----------------------------------------------------------
// While LEO is open it keeps a live connection to the server. The moment your partner sends something
// (or anything else changes), the server pings it and this page reloads its data. If the connection
// drops, a quick check every 10 seconds covers the gap until it's back.
let live = null, liveTries = 0, liveTimer = null, changeTimer = null;
function onChange() {
  clearTimeout(changeTimer);
  changeTimer = setTimeout(async () => {
    if (!state.me?.paired) return refresh().catch(() => {});
    await loadHome().catch(() => {});
    if (state.tab === "lists") loadLists().catch(() => {});
    if (state.tab === "dates") loadDates().catch(() => {});
  }, 150);
}
function connectLive() {
  if (!state.token || !state.me || document.visibilityState !== "visible" || !("WebSocket" in window)) return;
  if (live && live.readyState <= 1) return;
  const ws = (live = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/live?token=${encodeURIComponent(state.token)}`));
  ws.onopen = () => { liveTries = 0; clearInterval(liveTimer); liveTimer = setInterval(() => ws.readyState === 1 && ws.send("ping"), 25000); };
  ws.onmessage = (e) => { if (e.data !== "pong") onChange(); };
  ws.onclose = () => {
    clearInterval(liveTimer);
    if (live === ws) live = null;
    if (document.visibilityState === "visible" && state.token) setTimeout(connectLive, Math.min(30000, 1000 * 2 ** liveTries++));
  };
}
const liveOk = () => live && live.readyState === 1;
// A notification that arrives while LEO is open also refreshes it right away.
if (pushSupported) navigator.serviceWorker.addEventListener?.("message", (e) => { if (e.data?.type === "leo-changed") onChange(); });
const clearBadge = () => { try { navigator.clearAppBadge?.(); } catch {} };
clearBadge();
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  clearBadge();
  if (!state.token) return;
  onChange(); connectLive();
});
setInterval(() => state.me?.paired && document.visibilityState === "visible" && !liveOk() && onChange(), 10000);

// Opened from the widget in Safari (not the home screen app): say how to get the full app.
if (isIos && !standalone && new URLSearchParams(location.search).has("from")) $("safariBanner").classList.remove("hidden");

refresh();
