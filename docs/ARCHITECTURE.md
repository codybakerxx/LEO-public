# How LEO fits together

```
 Website (Safari, added to home screen) ──┐
 Scriptable widget (read-only key) ───────┤      ┌──────────────────────────────┐
 Native app + widget (optional) ──────────┼─────▶│ Cloudflare Worker "leo"      │
 Claude (MCP link) ───────────────────────┤      │  /         private website   │
 ChatGPT (MCP link or GPT Action) ────────┤      │  /api/*    app API           │
 iPhone Shortcut (/ai/note) ──────────────┘      │  /mcp      AI connector      │
                                                 │  /ai/*     AI HTTP endpoints │
                                                 │  D1 database, KV photos      │
                                                 │  every 5 min: scheduled notes│
                                                 └──────────────┬───────────────┘
                                                                │ Web Push (VAPID)
                                                 Apple's push service ─▶ iPhone banner
```

## Recommended stack

| Piece | Choice | Why |
| --- | --- | --- |
| Widget (now) | Scriptable script made by the website | Free, no Mac, home and lock screen |
| iPhone app (optional) | SwiftUI + WidgetKit, iOS 26+, built by GitHub Actions on macOS | For later; needs a Mac or SideStore to install |
| Backend | Cloudflare Worker (TypeScript + Hono) | One small server for API, website and AI connector; free plan; you already have a Cloudflare account |
| Database | Cloudflare D1 (SQLite) | Free, lives next to the Worker |
| Photos | Workers KV | Free with no payment method (R2 asks for one) |
| Website | Plain HTML/CSS/JS served by the same Worker | No build step; works as a home screen web app |
| Sign-in | Name + passcode (PBKDF2), setup code, 2-account limit | Private without paying for anything |
| AI connector | MCP server + plain HTTP endpoints + OpenAPI file | MCP works in Claude and ChatGPT; OpenAPI covers ChatGPT custom GPTs |
| Notifications | Standard Web Push to LEO on the home screen (iOS 16.4+) | Free; no Apple program; encryption and VAPID done in the Worker with WebCrypto |
| Scheduled notes | Cloudflare Cron Trigger every minute | Free plan includes cron |
| Instant updates | One Durable Object per person; open pages keep a WebSocket (hibernating, free plan) | SQLite-backed Durable Objects are free |
| Instant widget push (optional) | APNs WidgetKit push | Only with the paid Apple program; switched off |

## How notifications work (free)

1. In LEO on the home screen, Settings → **Turn on notifications** registers `sw.js`, asks iOS for permission,
   and calls `PushManager.subscribe` with LEO's public VAPID key (`GET /api/push/key`).
2. The phone's push address and keys go to `POST /api/push/subscribe` (up to 5 devices per person).
3. When your partner sends something, the Worker encrypts a short message (RFC 8291, aes128gcm), signs a
   VAPID token (RFC 8292, ES256) and posts it to Apple's push service. Gone devices (404/410) are removed.
4. Quiet hours (in your own time zone) skip the banner; the post still lands on the widget.

The VAPID key is made on first use and kept in the `app_config` table, so there's nothing to set up.
`scripts/push-test.mjs` checks the whole path locally by pretending to be the push service and decrypting.

## How the widget gets updates

A widget can't keep a live connection open. iOS decides when it runs.

**Scriptable widget (what LEO uses now):** it asks to refresh every 10 minutes, and iOS usually runs it every
5 to 30 minutes (never more often than about every 5). It keeps the last update, so it still shows something offline.
Ways to refresh it sooner: the ↻ button (Scriptable 1.8+, an interactive widget button that iOS always honors) or
the "Refresh the widget" tap choice, which opens Scriptable. A web push can't wake it.

**LEO website and home screen app:** instant. Each person has a `LiveRoom` Durable Object; open pages keep a
hibernating WebSocket to it, and every change pings the right rooms. A notification arriving while LEO is open also
tells the page to reload. If the connection drops, the page checks every 10 seconds until it's back.

**Native widget (optional, later):** three layers.

1. **WidgetKit push (iOS 26+, paid Apple program only).** The widget's `LEOWidgetPushHandler` gets a push token
   and sends it to `/api/push-tokens`. When your partner sends something, the backend sends an APNs
   request with `apns-push-type: widgets` and `"content-changed": true`. iOS then reloads the
   widget, which calls `GET /api/widget`. Apple budgets these pushes, so they're fast most of the
   time but not guaranteed to be instant.
2. **App refresh.** Whenever the app is opened, it calls `WidgetCenter.shared.reloadAllTimelines()`.
3. **Timeline fallback.** Every widget timeline asks to be refreshed again after 30 minutes.

The widget caches the last snapshot in the App Group, so it still shows something offline.

## Data model (D1)

- `users`: id, name, passcode hash, widget colors, time zone, quiet hours
- `login_failures`: wrong-passcode attempts, for the 15-minute lockout
- `sessions`: hashed keys, kind `app` (signed in), `widget` (read-only, Scriptable) or `connector` (AI)
- `couples`: the two user ids and the "together since" date
- `invites`: 6-letter pairing codes, expire after 48 hours
- `posts`: notes, moods, photos, drawings, taps, with `via` = app, web or ai; `show_at` for scheduled notes; one `reaction` from the partner
- `countdowns`: title and date, shared by the couple
- `push_tokens`: APNs tokens per user, kind `widget` or `app` (paid option)
- `web_push_subs`: each phone's Web Push address and keys
- `list_items`: shared list items (list name, text, done, who added it)
- `app_config`: the VAPID key and the site's address

## API

| Method and path | What it does |
| --- | --- |
| `GET /api/setup-status` | Whether accounts can still be created |
| `POST /api/signup` | `{name, passcode, setup_code}` → user and token |
| `POST /api/login` | `{name, passcode}` → token |
| `POST /api/logout` | Sign out this device |
| `GET /api/me` | Who you are and who you're paired with |
| `POST /api/pair/invite` | Make a pairing code |
| `POST /api/pair/join` | `{code}` pair with your partner |
| `POST /api/couple/together-since` | `{date}` set your anniversary |
| `POST /api/reset-passcode` | `{name, setup_code, new_passcode}` forgot-passcode reset |
| `POST /api/passcode` | `{current, new_passcode}` change passcode (signs out other devices) |
| `GET/PATCH /api/settings` | Widget colors, time zone, quiet hours |
| `POST /api/notes` | `{text, send_at?}` send a note now or later |
| `DELETE /api/posts/:id` | Cancel a scheduled note |
| `POST /api/tap` | Thinking of you |
| `POST /api/posts/:id/react` | `{emoji}` heart your partner's post (`null` takes it back) |
| `POST /api/mood` | `{emoji, label}` set your mood |
| `POST /api/photos?kind=drawing&caption=` | Raw JPEG/PNG body, sends a photo or doodle (newest 40 kept) |
| `GET /api/photos/:key` | Fetch a photo (only your couple's) |
| `GET/POST /api/countdowns`, `DELETE /api/countdowns/:id` | Countdowns |
| `GET /api/lists`, `POST /api/lists/items`, `PATCH/DELETE /api/lists/items/:id` | Shared lists |
| `GET /api/push/key`, `POST/DELETE /api/push/subscribe`, `POST /api/push/test` | Notifications |
| `GET /api/widget` | Everything your widget shows, in one response |
| `GET /api/feed` | Recent posts |
| `POST /api/push-tokens` | `{token, kind}` register an APNs token |
| `POST /api/widget-keys` | Make a read-only key and a ready-made Scriptable script |
| `POST /api/connector-tokens` | Make your private AI link and key |
| `DELETE /api/keys` | Turn off all your widget keys and AI links |
| `POST /mcp/:key` or `/mcp` (Bearer) | The AI connector (MCP) for Claude and ChatGPT |
| `/ai/note`, `/ai/thinking-of-you`, `/ai/react`, `/ai/lists`, `/ai/list`, `/ai/list/check`, `/ai/mood`, `/ai/countdown`, `/ai/widget`, `/ai/recent` | Same tools over plain HTTP (ChatGPT GPT actions, Shortcuts) |
| `GET /openapi.json` | Description of the `/ai` endpoints for ChatGPT |

## Still to do

- OAuth for the AI connector.
- Update the optional native app to show doodles, hearts and widget colors.
