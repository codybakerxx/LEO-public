# LEO handoff

> **Public copy.** This is a read-and-fork copy of LEO. The live version is private, and the auto-deploy and iPhone build workflows are left out of this copy. To run your own, follow docs/SETUP.md with your own Cloudflare account.

Shared notes for the AI assistants working on this repo (Claude and ChatGPT). **Read this file and the newest
entry in the Handoff log at the bottom before you change anything**, since the other assistant may have pushed
in between. When you finish, add a dated entry to the log: what you changed, what you checked, what's next.

## What LEO is

LEO (Love Each Other) is a private, free website and iPhone widget for Cody and his partner, and only them.
Your partner's latest note, mood, photo or doodle shows on your Home Screen and Lock Screen. You can send from
the website (works as a Home Screen web app), or by asking Claude or ChatGPT through LEO's AI connector.
Also: hearts, "thinking of you" taps, scheduled notes, shared lists, countdowns, widget colors, free web push.

Ground rules from Cody: keep it **free** (Cloudflare free plan, free Scriptable app, no $99 Apple program),
**private** (two accounts max, hidden from search), and never lose their accounts or data.

## Stack and layout

| Path | What it is |
| --- | --- |
| `backend/src/index.ts` | Cloudflare Worker (Hono): API routes, cron, static website, MCP route |
| `backend/src/service.ts` | Most app logic: posts, widget snapshot, refresh plan, widget status, lists |
| `backend/src/auth.ts` | Sign-in, passcodes, tokens (`app`, `widget` read-only, `connector`) |
| `backend/src/scriptable.ts` | The Scriptable loader and the widget code it downloads (`/api/widget-script`) |
| `backend/src/live.ts` | `LiveRoom` Durable Object: per-person WebSockets so open LEO pages update instantly |
| `backend/src/mcp.ts`, `openapi.ts` | AI connector: MCP at `/mcp/<key>`, plus `/ai/*` and `/openapi.json` for a custom GPT |
| `backend/src/webpush.ts` | Free web push (VAPID key made on first use and stored in D1) |
| `backend/src/apns.ts` | Native-app push, off unless APNs keys exist (needs the paid Apple program) |
| `backend/migrations/` | D1 schema, numbered. Add a new file for every change; never edit an applied one |
| `backend/scripts/` | Tests (`smoke-test`, `push-test`, `widget-test`, `live-test`) and `setup.mjs` |
| `web/public/` | The website: `index.html`, `app.js`, `styles.css`, `sw.js` (push), fonts, icons |
| `ios/` | Optional native SwiftUI app + WidgetKit (builds unsigned on GitHub; not installed on their phones) |
| `docs/` | Guides for Cody: SETUP, IPHONE_WIDGET, AI_CONNECTOR, AUTO_DEPLOY, FEATURES, ARCHITECTURE |

Bindings (`backend/wrangler.toml`): D1 `DB` = `leo-db`, KV `PHOTOS` = `leo-photos` (newest 40 images kept),
Durable Object `LIVE`, static `ASSETS`, cron every minute (scheduled notes). Secret `SETUP_CODE` is set on
Cloudflare.

## Deploying

- **Every push to `main` deploys by itself** (`.github/workflows/deploy.yml`): typecheck, local tests, then
  D1 migrations `--remote` and `wrangler deploy --keep-vars`. The repo secrets `CLOUDFLARE_API_TOKEN` and
  `CLOUDFLARE_ACCOUNT_ID` are already set. Check the "Deploy LEO" run after you push.
- Pushes that only touch `docs/**`, `ios/**` or `*.md` don't deploy (paths-ignore).
- The workflow finds `leo-db` and `leo-photos` by name and never creates new ones. Don't rename them.
- **Never commit secrets**: `.dev.vars`, `backend/.leo-setup.json` (Cody's URL + setup code), API keys,
  tokens, passcodes, `*.p8`. They're in `.gitignore`; keep it that way.
- Cody no longer runs `setup.cmd` for updates.

## Testing

```sh
cd backend
npm ci
printf 'SETUP_CODE=local-test-code\nALLOW_HTTP_PUSH=1\n' > .dev.vars
npx wrangler d1 migrations apply leo-db --local
npx wrangler dev --test-scheduled --port 8787 &   # --test-scheduled is needed by push-test
npm run typecheck
npm run smoke && npm run push-test && npm run widget-test   # same order as CI, on a fresh local DB
```

`live-test` needs its own fresh local DB (delete `backend/.wrangler/state`, migrate again); it isn't in CI.
Tests create two accounts, so a reused DB makes signup fail with "already has its two people".

## The widget (Scriptable)

- Each phone pastes a small **loader** once (LEO Settings → Put the widget on your iPhone). On every refresh it
  downloads the newest widget code from `/api/widget-script` (must start with `// LEO widget code v1`) and
  keeps the last good copy. So widget changes ship with a normal deploy. **Don't change the loader** unless
  you must: changing it means both phones paste again.
- iOS decides refresh timing (about every 5 minutes at best, roughly 40 to 70 refreshes a day). No server can
  push a Scriptable widget. LEO's lever is `refresh` in `/api/widget`: `refreshPlan()` in `service.ts` picks
  5 min when busy or the partner has LEO open, on the minute for a scheduled note, 10 min warm, 20 min quiet,
  and the end of quiet hours overnight. The widget code uses it for `refreshAfterDate`.
- Photos are cached on the phone per photo id at ≤900px to stay under the widget memory limit.
- `widget_seen` (migration 0004) records each widget's last data/code fetch. `/api/widget-status` powers the
  Settings "Your widget" card, the "✓ on their widget" ticks and the partner's live dot.
- Widget keys are read-only and can't open live connections.

## Current state (Dec 17, 2026)

- Live, with the Scriptable widget in use; Cody says the new look is great.
- Auto-deploy working. Web redesign (PR #1, fonts, icons, dusk image, iOS views) merged and deployed.
- Not yet checked on a real phone: the widget ↻ refresh button (Scriptable 1.8+), the iOS 27 Shortcuts
  automation (notification from LEO → Scriptable "Refresh All Widgets"), and whether both phones run the loader
  (the Settings status card shows this).
- Native iOS app is optional and behind the website on features (no doodles, hearts, colors).

## Known limits

- Instant widget updates need a native app with APNs (paid Apple program). Out of scope while LEO stays free.
- Apple opens Scriptable first on every widget tap; a link can't open a Home Screen web app directly.
- The cloud assistants' network may not reach the live site, so check deploys through the GitHub Actions run.

## Open ideas

- Confirm the ↻ button and Shortcuts automation on a phone; drop or fix what doesn't work.
- Bark app as a fallback trigger for widget refresh if the Shortcuts automation can't see LEO.
- Bring the native iOS app up to date only if Cody wants it.

## Handoff log

Newest last. Format: `YYYY-MM-DD, who: what changed; what was checked; what's next.`

- 2026-12-17, Claude: Cleaner web layout, server-picked widget refresh timing, phone photo cache, widget
  status (`widget_seen`, `/api/widget-status`), commit ce68740; all tests passed and deploy passed. Then PR #1
  (web + iOS redesign) was merged on top and deployed. Added this HANDOFF.md. Next: check the ↻ button and the
  Shortcuts automation on a phone.
