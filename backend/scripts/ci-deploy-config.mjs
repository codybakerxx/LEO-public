// Used by the GitHub deploy (.github/workflows/deploy.yml). Fills in wrangler.toml with the IDs of the
// database (leo-db) and photo storage (leo-photos) that setup.cmd already made, by looking them up by name
// on the Cloudflare account. It never creates or deletes anything: if one is missing it stops, so a deploy
// can't point LEO at a new, empty database.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const backend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const tomlPath = path.join(backend, "wrangler.toml");
const fail = (text) => { console.error(`::error::${text}`); process.exit(1); };

function wrangler(args) {
  const res = spawnSync(`npx wrangler ${args}`, { cwd: backend, shell: true, encoding: "utf8", env: { ...process.env, WRANGLER_SEND_METRICS: "false" } });
  if (res.status !== 0) fail(`"wrangler ${args}" didn't work:\n${res.stdout}\n${res.stderr}`);
  return res.stdout;
}
const jsonIn = (text) => { const i = text.search(/[[{]/); try { return JSON.parse(text.slice(i, text.lastIndexOf(text[i] === "[" ? "]" : "}") + 1)); } catch { return null; } };

let toml = fs.readFileSync(tomlPath, "utf8");

const dbs = jsonIn(wrangler("d1 list --json")) ?? fail("Couldn't read the list of databases.");
const dbId = dbs.find((d) => d.name === "leo-db")?.uuid;
if (!/^[0-9a-f-]{36}$/.test(dbId ?? "")) fail('No database named "leo-db" on this Cloudflare account. Check that CLOUDFLARE_ACCOUNT_ID is the account LEO is on.');
toml = toml.replace(/database_id = "[^"]*"/, `database_id = "${dbId}"`);

const kvs = jsonIn(wrangler("kv namespace list")) ?? fail("Couldn't read the list of storage namespaces.");
const kvId = kvs.find((n) => n.title === "leo-photos")?.id;
if (!/^[0-9a-f]{32}$/.test(kvId ?? "")) fail('No photo storage named "leo-photos" on this Cloudflare account.');
toml = toml.replace(/(binding = "PHOTOS"\r?\nid = )"[^"]*"/, `$1"${kvId}"`);

if (!toml.includes(`database_id = "${dbId}"`) || !toml.includes(`id = "${kvId}"`)) fail("Couldn't fill in wrangler.toml.");
fs.writeFileSync(tomlPath, toml);
console.log(`Using database leo-db (${dbId.slice(0, 8)}…) and photo storage leo-photos (${kvId.slice(0, 8)}…).`);
