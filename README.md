# LEO · Love Each Other

> **Public copy.** This is a read-and-fork copy of LEO. The live version is private, and the auto-deploy and iPhone build workflows are left out of this copy. To run your own, follow docs/SETUP.md with your own Cloudflare account.

A private, free website and iPhone widget for two people. Your partner's latest note, mood, photo or doodle
sits on your home screen and lock screen. Send one from the website, from Siri, or by asking Claude or ChatGPT.
Hearts, "thinking of you" taps, scheduled notes, shared lists, widget colors and free iPhone notifications included.

> **AI assistants (Claude, ChatGPT):** read [HANDOFF.md](HANDOFF.md) and its newest log entry before making changes, and add an entry when you finish.

## Start here

1. [docs/SETUP.md](docs/SETUP.md): put LEO online on Cloudflare's free plan. On Windows, double-click **`setup.cmd`**.
2. [docs/IPHONE_WIDGET.md](docs/IPHONE_WIDGET.md): get the widget on your iPhone with the free Scriptable app. No Mac needed.
3. [docs/AI_CONNECTOR.md](docs/AI_CONNECTOR.md): connect LEO to Claude and ChatGPT.
4. [docs/AUTO_DEPLOY.md](docs/AUTO_DEPLOY.md): add two Cloudflare keys once, and every change goes online by itself.

Plans: [docs/FEATURES.md](docs/FEATURES.md) · How it fits together: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · Questions: [docs/QUESTIONS.md](docs/QUESTIONS.md)

## What's here

| Folder | What it is |
| --- | --- |
| `backend/` | The server: private sign-in, API, AI connector, website host (one Cloudflare Worker) |
| `web/` | The website (works as a home screen web app on iPhone) |
| `ios/` | Optional native iPhone app and widget (SwiftUI + WidgetKit) |
| `.github/workflows/` | Deploys LEO to Cloudflare on every push to main; builds the iPhone app on GitHub's Macs |
| `docs/` | Plans and guides |

## Status (Dec 16, 2026)

- Online on Cloudflare (first put there with `setup.cmd`). Website, backend, private sign-in, notifications,
  Scriptable widget and AI connector pass the local tests (`backend/scripts/smoke-test.mjs`, `push-test.mjs`,
  `widget-test.mjs`), which also run on GitHub before every deploy.
- Auto-deploy is set up in `.github/workflows/deploy.yml`; it goes live once the two Cloudflare keys are added (docs/AUTO_DEPLOY.md).
- The native iPhone app builds successfully on GitHub's Macs. It can't be installed without a Mac or SideStore, so it's optional,
  and it doesn't show doodles, hearts or widget colors yet.

## Try it on your computer

```sh
cd backend
npm install
printf 'SETUP_CODE=local-test-code\nALLOW_HTTP_PUSH=1\n' > .dev.vars
npm run db:migrate:local
npm run dev        # http://localhost:8787
```
