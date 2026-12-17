// One-step setup for LEO on Cloudflare's free plan. Safe to run again: it reuses what already exists
// and just updates LEO to the newest version.
// Run it with setup.cmd (Windows, double-click) or `npm run setup` in the backend folder.
import { spawnSync } from "node:child_process";
import { randomInt } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const backend = path.resolve(here, "..");
const tomlPath = path.join(backend, "wrangler.toml");
const savedPath = path.join(backend, ".leo-setup.json"); // git-ignored
const isWin = process.platform === "win32";
const step = (n, text) => console.log(`\n[${n}/6] ${text}`);
const fail = (text) => { console.error(`\n✋ ${text}\n`); process.exit(1); };

// Runs a wrangler command. "quiet" captures the output instead of showing it.
function wrangler(args, { quiet = false, input, env = {} } = {}) {
  const res = spawnSync(`npx --yes wrangler ${args}`, {
    cwd: backend, shell: true, encoding: "utf8", input,
    stdio: quiet || input !== undefined ? ["pipe", "pipe", "pipe"] : "inherit",
    env: { ...process.env, WRANGLER_SEND_METRICS: "false", ...env },
  });
  return { ok: res.status === 0, out: `${res.stdout ?? ""}\n${res.stderr ?? ""}` };
}
const jsonIn = (text) => { const i = text.search(/[[{]/); try { return JSON.parse(text.slice(i, text.lastIndexOf(text[i] === "[" ? "]" : "}") + 1)); } catch { return null; } };
const WORDS = "apple berry candle cocoa daisy ember fern honey lemon maple mango meadow mint ocean otter pancake peach pebble plum poppy river rose sunny tulip velvet willow".split(" ");
const newCode = () => `${WORDS[randomInt(WORDS.length)]}-${WORDS[randomInt(WORDS.length)]}-${randomInt(10, 100)}`;

console.log("💌 Setting up LEO on your Cloudflare account (free plan).");
const saved = fs.existsSync(savedPath) ? JSON.parse(fs.readFileSync(savedPath, "utf8")) : {};
if (Number(process.versions.node.split(".")[0]) < 20) fail("LEO needs Node.js 20 or newer. Install the LTS version from https://nodejs.org and run this again.");

step(1, "Signing in to Cloudflare");
if (!/You are logged in|associated with the email/i.test(wrangler("whoami", { quiet: true }).out)) {
  console.log("A Cloudflare page will open in your browser. Sign in and tap Allow, then come back here.");
  if (!wrangler("login").ok) fail("Cloudflare sign-in didn't finish. Run setup again and approve it in the browser.");
}

step(2, "Making the database");
let toml = fs.readFileSync(tomlPath, "utf8");
let dbId = toml.match(/database_id = "([0-9a-f-]{36})"/)?.[1];
if (!dbId) {
  const list = jsonIn(wrangler("d1 list --json", { quiet: true }).out) ?? [];
  dbId = list.find((d) => d.name === "leo-db")?.uuid;
  if (!dbId) dbId = wrangler("d1 create leo-db", { quiet: true }).out.match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/)?.[1];
  if (!dbId) fail("Couldn't make the database. Open https://dash.cloudflare.com once to finish setting up your account, then run setup again.");
  toml = toml.replace(/database_id = "[^"]*"/, `database_id = "${dbId}"`);
  fs.writeFileSync(tomlPath, toml);
}
console.log(`Database ready (${dbId.slice(0, 8)}…).`);

step(3, "Making the photo storage");
let kvId = toml.match(/binding = "PHOTOS"\r?\nid = "([0-9a-f]{32})"/)?.[1];
if (!kvId) {
  const list = jsonIn(wrangler("kv namespace list", { quiet: true }).out) ?? [];
  kvId = list.find((n) => n.title === "leo-photos")?.id;
  if (!kvId) kvId = wrangler("kv namespace create leo-photos", { quiet: true }).out.match(/\b([0-9a-f]{32})\b/)?.[1];
  if (!kvId) fail("Couldn't make the photo storage. Run setup again in a minute.");
  toml = toml.replace(/(binding = "PHOTOS"\r?\nid = )"[^"]*"/, `$1"${kvId}"`);
  fs.writeFileSync(tomlPath, toml);
}
console.log(`Photo storage ready (${kvId.slice(0, 8)}…).`);

step(4, "Setting up the database tables");
if (!wrangler("d1 migrations apply leo-db --remote --force").ok) fail("The database update didn't finish. Run setup again.");

step(5, "Putting LEO online");
// Deploy runs in the open window so Cloudflare can ask questions (like picking a workers.dev name the
// first time). Its log file is read afterwards to find LEO's web address.
const logFile = path.join(backend, ".wrangler", "setup-logs", `deploy-${Date.now()}.log`);
fs.mkdirSync(path.dirname(logFile), { recursive: true });
const deploy = wrangler("deploy", { env: { WRANGLER_LOG_PATH: logFile } });
if (!deploy.ok) fail("Putting LEO online didn't finish. If it asked you to pick a workers.dev name, run setup again and pick one.");
const deployLog = fs.existsSync(logFile) ? fs.readFileSync(logFile, "utf8") : "";
const url = (deployLog.match(/https:\/\/leo\.[a-z0-9.-]+\.workers\.dev/i) ?? deployLog.match(/https:\/\/[a-z0-9.-]+\.workers\.dev/i))?.[0] ?? saved.url ?? null;

step(6, "Setting your private setup code");
const code = saved.setup_code ?? newCode();
if (!wrangler("secret put SETUP_CODE", { input: code + "\n" }).ok) fail("Couldn't save the setup code. Run setup again.");
fs.writeFileSync(savedPath, JSON.stringify({ url, setup_code: code, updated: new Date().toISOString() }, null, 2));

console.log(`
✅ LEO is online.

   Your LEO:     ${url ?? "(look for the https://…workers.dev address above)"}
   Setup code:   ${code}

Next:
  1. Open your LEO on your iPhone in Safari. Type your first name, pick a passcode,
     type the setup code, and tap Create my account.
  2. Send your partner the address and the setup code so they can do the same.
  3. In Safari tap Share, then Add to Home Screen. Open LEO from the new icon,
     go to Settings and turn on notifications.
  4. For the home screen widget, follow Settings > "Put the LEO widget on your iPhone".

Keep the setup code private. It's also saved in backend/.leo-setup.json on this computer.
To update LEO later, run setup again, or set up docs/AUTO_DEPLOY.md once so changes go online by themselves.
`);
