# LEO backend

One Cloudflare Worker that serves the private website (`../web/public`), the API and the AI connector.
Fits Cloudflare's free plan. Step-by-step setup: [docs/SETUP.md](../docs/SETUP.md).

## Run it on your computer

```sh
cd backend
npm install
printf 'SETUP_CODE=local-test-code\nALLOW_HTTP_PUSH=1\n' > .dev.vars
npm run db:migrate:local
npx wrangler dev --test-scheduled   # http://localhost:8787
npm run smoke          # in another terminal, on a fresh local database
npm run push-test      # right after, on the same database (takes about a minute)
```

`npm run smoke` creates two accounts, checks that a third is refused, signs in, sends notes, moods, countdowns,
hearts, taps, scheduled notes, doodles and list items, changes widget colors, changes and resets a passcode,
checks the read-only widget key, and tests the AI connector both ways (MCP and plain HTTP).

`npm run push-test` pretends to be Apple's push service: it checks the VAPID signature, decrypts each
notification, and checks quiet hours, scheduled delivery by the 5-minute timer, and removal of gone phones.

`npm run setup` (or `setup.cmd` at the top of the repo) puts LEO online or updates it. See [docs/SETUP.md](../docs/SETUP.md).

## Files

| File | What it does |
| --- | --- |
| `src/index.ts` | Routes and who may call what |
| `src/auth.ts` | Passcodes, setup code, 2-account limit, lockout |
| `src/service.ts` | Notes, moods, photos, doodles, hearts, taps, scheduled notes, lists, countdowns, settings, widget snapshot |
| `src/webpush.ts` | Free notifications: VAPID key, message encryption, quiet hours |
| `src/time.ts` | Time zones for scheduled notes |
| `src/themes.ts` | Widget color sets |
| `src/mcp.ts` | AI connector (MCP) for Claude and ChatGPT |
| `src/openapi.ts` | `/openapi.json` for ChatGPT custom GPTs |
| `src/scriptable.ts` | Makes the Scriptable widget script |
| `src/apns.ts` | Optional instant widget pushes (paid Apple program only) |
| `migrations/` | Database tables |
| `scripts/setup.mjs` | One-step setup and update on Cloudflare |
