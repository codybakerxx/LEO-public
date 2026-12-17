# Putting LEO online (free)

Everything runs on Cloudflare's free plan: one Worker, a D1 database and a KV store for photos.
No payment method is needed. You do this once, on your Windows laptop, and it takes about 10 minutes.

## What you need

- Your Cloudflare account (you already have one).
- **Node.js**: download the **LTS** version from [nodejs.org](https://nodejs.org) and install it (click Next through the installer).
- This repo on your laptop: on GitHub, tap **Code**, then **Download ZIP**, then right-click the ZIP and **Extract All**.

## The easy way (Windows)

1. Open the extracted **LEO** folder and double-click **`setup.cmd`**.
   If Windows shows "Windows protected your PC", tap **More info**, then **Run anyway**.
2. A Cloudflare page opens in your browser. Sign in and tap **Allow**, then go back to the black window.
3. If it asks you to pick a `workers.dev` name, type one (for example your first name) and press Enter.
4. When it says **LEO is online**, it shows your LEO address and your private **setup code**.
   Both are also saved in `backend/.leo-setup.json` on your laptop.

On a Mac or Linux, run `./setup.sh` in a terminal instead.

**To update LEO later:** set up [AUTO_DEPLOY.md](AUTO_DEPLOY.md) once (two keys, from your phone), and every change
goes online by itself. The old way still works as a backup: download the ZIP again, copy your old
`backend/.leo-setup.json` into the new folder's `backend` folder, and double-click `setup.cmd` again.
It finds your database and photos by name and keeps your setup code. (Without that file it still works,
and just makes a new setup code.)

## Then, on your iPhones

1. Open your LEO address in Safari. Type your first name, a passcode (6+ characters) and the setup code,
   and tap **Create my account**.
2. Send your partner the address and the setup code. When they create their account, you're paired automatically.
   After that nobody else can make an account, even with the setup code.
3. In Safari tap **Share**, then **Add to Home Screen**. Open LEO from the new icon, go to **Settings** and tap
   **Turn on notifications**.
4. Add the widget: **Settings → Put the LEO widget on your iPhone** (uses the free Scriptable app). See [IPHONE_WIDGET.md](IPHONE_WIDGET.md).
5. Optional: connect Claude or ChatGPT from **Settings → Ask Claude or ChatGPT**. See [AI_CONNECTOR.md](AI_CONNECTOR.md).

**Forgot your passcode?** On the sign-in screen, open **Forgot your passcode?** and use the setup code.

## The manual way (if setup.cmd doesn't work)

Open a terminal in the `backend` folder and run these one at a time:

```sh
npm install
npx wrangler login                              # opens Cloudflare in your browser; approve it
npx wrangler d1 create leo-db                   # copy the database_id it prints into wrangler.toml
npx wrangler kv namespace create leo-photos     # copy the id it prints into wrangler.toml (kv_namespaces)
npm run db:migrate:remote
npm run deploy                                  # prints your address, like https://leo.<you>.workers.dev
npx wrangler secret put SETUP_CODE              # type a phrase only you two know, e.g. "pancakes-in-paris"
```

## Keeping it private

- Only two accounts can ever exist (`MAX_USERS = "2"` in `wrangler.toml`).
- Making an account needs the setup code; signing in needs your passcode. Wrong passcodes lock that name out for 15 minutes after 8 tries.
- Search engines are told not to list the site.
- Widget scripts and AI links are separate keys. Turn them all off from the website any time.
- Want an extra lock on the website? Cloudflare Zero Trust (free for up to 50 people) can put an email check
  in front of the site's pages. If you set that up, exclude `/api/*`, `/mcp*`, `/ai/*` and `/openapi.json`,
  or the widget and AI connector will stop working.

## Free plan limits (plenty for two people)

| Service | Free amount |
| --- | --- |
| Workers | 100,000 requests a day |
| Durable Objects (instant updates) | 100,000 requests a day |
| D1 database | 5 GB |
| KV (photos) | 1 GB, 1,000 new photos a day (LEO keeps the newest 40, so it stays tiny) |
