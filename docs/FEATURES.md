# LEO feature plan

LEO (Love Each Other) is an iPhone app, a website and an AI connector that let two partners
put little things on each other's home screen: a note, a mood, a photo, a doodle, a countdown.
The home screen widget is the heart of it. Everything else exists to feed the widget.

Apps in this category (for example Couple Joy, Couple Widgets, Locket) offer widgets, pairing,
mood sharing, photo or drawing posts, day counters and countdowns, plus games and quizzes. LEO keeps the
core small, stays private and free, and adds one thing the others don't have:
**you can ask Claude or ChatGPT to update your partner's widget for you.**

## Who it's for

Cody and his partner. LEO is **private and free**: one site, two accounts, no App Store, no fees.

- **Private:** only two accounts can exist; making one needs a shared setup code; search engines are kept out.
- **Free:** runs on Cloudflare's free plan; the iPhone widget works through the free Scriptable app,
  so no Mac and no $99 Apple Developer Program are needed. See [IPHONE_WIDGET.md](IPHONE_WIDGET.md).

## Version 1 (done)

| Feature | What it does | Status |
| --- | --- | --- |
| Private sign-in | Name + passcode; setup code to create an account; only 2 accounts | Works |
| Pairing | Second person is paired automatically | Works |
| Notes on the widget | Up to 280 characters, shows on partner's home and lock screen | Works |
| Mood | One-tap emoji plus a word ("sleepy", "need coffee") | Works |
| Photo on the widget | Pick a photo, it appears on their widget | Works (stored in Workers KV, free) |
| Days together | Set your anniversary date, widget counts the days | Works |
| Countdowns | Trips, anniversaries, date nights, shared by both | Works |
| iPhone widget (no Mac) | Scriptable widget: home screen and lock screen, read-only key | Works, script made by the website |
| Website | Sign in, send notes, moods, photos, countdowns; add to home screen like an app | Works |
| AI connector | "Send Sam a good-morning note" from Claude or ChatGPT | Works (one link; plus a ChatGPT GPT option) |
| iPhone Shortcut | "Hey Siri, send LEO note" | Steps in IPHONE_WIDGET.md |
| Native iPhone app | SwiftUI app + WidgetKit widget | Builds on GitHub's Macs; installing needs a Mac or SideStore |
| Recent activity | A simple list of what you've both sent | Works |

## Version 2 (done, all free)

| Feature | What it does | Status |
| --- | --- | --- |
| Doodles | Draw with your finger in the Draw tab; it fills their widget until the next note | Works |
| Hearts | Tap ♡ on their note, photo or doodle; their widget shows "❤️ on your note" for 2 days | Works |
| Thinking of you | One button, no words; a 💗 shows on their widget for 12 hours | Works |
| Notifications | "Sam sent you a note" banners on iPhone, free, through LEO on the home screen (iOS 16.4+) | Works |
| Quiet hours | No banners overnight; the widget still updates | Works |
| Scheduled notes | Write tonight, show at 7 a.m.; cancel any time before | Works (checked every minute) |
| Shared lists | Bucket list, date ideas, groceries, or your own lists; tick things off together | Works |
| Widget colors | Six color sets (Plum, Rose, Ocean, Forest, Sunset, Midnight), each person picks their own | Works |
| AI tools | AI can schedule notes, send "thinking of you", heart their last post and use the lists | Works |
| Change or reset passcode | Change it in Settings; forgot it? reset with the setup code | Works |
| Stays free | Only the newest 40 photos and doodles are kept, so storage never fills | Works |
| One-step setup | Double-click `setup.cmd` on Windows; run it again to update | Works |

## Version 2.1 (done, all free): faster

| Feature | What it does | Status |
| --- | --- | --- |
| Instant updates in LEO | While LEO is open, a live connection shows new notes, hearts and list changes at once | Works |
| Widget refresh button | ↻ on medium and large widgets updates them on the spot (Scriptable 1.8+) | Written, needs a check on a phone |
| Widget status | Settings shows when each widget last updated and if it self-updates; your notes show ✓ once on their widget | Works |
| Smarter widget timing | The server picks each widget's next refresh (5 min when it's busy, 20 when quiet, on time for scheduled notes); photos are cached small on the phone | Works |
| Widget tap choice | Settings → Widget: open LEO in Safari, refresh the widget, or try the home screen app | Works (the home screen app choice works on some iPhones) |
| Send quietly | Untick Notify: their widget and LEO update, no notification | Works |
| Lock Screen widget | Steps in Settings; drawn in one color to match the wallpaper | Works |
| Faster notifications | Sent as urgent, so the phone shows them right away | Works |

## Version 3 ideas

- **Distance:** how far apart you are, only if both turn it on (never live tracking).
- **AI connector over OAuth:** sign in from the AI app instead of pasting a private link.
- **Instant widget updates:** only with the paid Apple Developer Program (code is ready, switched off).
  Until then the Scriptable widget refreshes on iOS's schedule, and notifications tell you right away.

## Later ideas

- Daily question or "who's more likely to" games, with answers revealed when both reply.
- Streaks for days you've both posted.
- Memories: "a year ago today" from your own posts.
- Apple Watch complication and an iPad widget.
- Live Activity for a countdown on its final day.

## What LEO won't do

- No ads, no fees, no App Store, no strangers.
- Location is never shared unless both partners switch it on, and it shows distance only.
- The AI connector only sends what you ask it to; your partner sees "via AI" on those posts.
