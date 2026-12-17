# Getting LEO onto your iPhone for free

LEO's widget can reach your home screen three ways. None of them needs the $99 Apple Developer Program.

| Way | Needs | Cost | Widget updates | Re-install? |
| --- | --- | --- | --- | --- |
| **1. Scriptable widget** (start here) | Just your iPhone | Free | Every 5 to 30 minutes, iOS decides | Never |
| **2. Native app from a Mac** | A Mac with Xcode 26, free Apple ID | Free | iOS's schedule, plus every time you open the app | Every 7 days, from the Mac |
| **3. Native app without a Mac** (advanced) | SideStore or AltStore, free Apple ID | Free | Same as 2 | Every 7 days, SideStore can do it on the phone |

The **$99 program** adds only two things: instant widget updates through Apple's push service, and apps that
don't expire after 7 days. LEO works without both.

## 1. Scriptable widget (no Mac, no fee)

[Scriptable](https://apps.apple.com/app/scriptable/id1405459188) is a free App Store app that draws widgets from a
small script. LEO's website makes the script for you, with a key that can only *read* your widget.

1. Install **Scriptable** from the App Store.
2. Open your LEO site, sign in, go to **Settings**, open **Put the LEO widget on your iPhone** and tap **Make my widget script**, then **Copy**.
3. In Scriptable, tap **+**, paste, and rename the script **LEO** (tap the title at the top).
4. Long-press your home screen, tap **Edit**, then **Add Widget**, pick **Scriptable**, choose a size and add it.
5. Tap the new widget (while still editing), set **Script** to **LEO**. Done.

It works for small, medium and large home screen widgets and the Lock Screen (inline, circular, rectangular).

The script you paste is a small loader: each time the widget refreshes, it fetches the newest widget design
from your LEO site (`/api/widget-script`) and keeps the last working copy on the phone. So widget changes
arrive by themselves, it still works offline, and you only ever paste it once. If you pasted a script before
December 16, 2026, paste the new one once (same steps) to get this.
Leave Scriptable's **When Interacting** option as it is: the LEO script decides what a tap does (see below).

### On the Lock Screen

1. Touch and hold the Lock Screen, tap **Customize**, then **Lock Screen**.
2. Tap the widget row under the clock (or the date line above the clock for the one-line size).
3. Choose **Scriptable**, then the wide size (best for notes), the round one (days to go) or the one-line one.
4. Tap the new widget and set **Script** to **LEO**. Tap **Done**.

iOS draws Lock Screen widgets in one color that matches your wallpaper, so they show text, not photos or colors.
To use a Lock Screen widget's tap, unlock first.

### What a tap does

Pick it on the LEO website in **Settings → Widget**. The widget picks up the choice at its next refresh,
with no new script:

- **Open LEO in Safari** (default). Safari keeps its own sign-in, separate from the home screen app,
  so sign in once in Safari and it's ready from then on.
- **Refresh the widget.** Opens Scriptable for a second, which makes iOS redraw the widget right away.
- **Try the Home Screen app.** Uses an undocumented `webapp://` link that opens LEO's home screen app on
  some iPhones. If a tap does nothing, pick another choice.

Apple makes every widget tap open the widget's own app first, so Scriptable flashes open and then passes the
link on. iOS also doesn't let a link open a home screen web app directly (links go to Safari), so these are the
real options without a native app. For the full LEO app in one tap, put the LEO icon right next to the widget.

### How fast does it update?

iOS decides when widgets refresh. For a widget you look at often that's usually every 5 to 30 minutes, and it can't
be pushed for free. What LEO does about it:

- Each widget gets roughly 40 to 70 refreshes a day from iOS, so the server tells each widget when its next
  refresh is worth it: every 5 minutes for half an hour after a note or while your partner has LEO open,
  every 10 minutes for two hours after that, the minute a scheduled note comes out, every 20 minutes otherwise,
  and once at the end of your quiet hours overnight (11 pm to 7 am if you haven't set any). A fixed short
  interval used up the whole day's refreshes by evening.
- Photos are shrunk and saved on the phone once, so a refresh only downloads the small note data. Big photos
  were the main reason a refresh could fail silently (widgets get very little memory).
- LEO **Settings → Your widget** shows when each phone's widget last updated and whether it's on the
  self-updating script. On Home, your own notes show **✓ on their widget** once their widget has picked them up.
- With **Scriptable 1.8 or later**, medium and large widgets show a **↻** button with the time of the last
  update. One tap updates the widget in place. Update Scriptable in the App Store if you don't see it.
- When a notification arrives, LEO's Home Screen icon gets a badge right away.
- The **Refresh the widget** tap choice above does the same through Scriptable.
- **LEO itself updates instantly** while it's open (a live connection to the server), and notifications arrive
  right away. Turning notifications off doesn't stop the widget or LEO from updating.
- Only the paid Apple Developer Program route (a native app with Apple's push service) can update the widget
  within seconds without anyone touching the phone.

### Make it update by itself when a note arrives (iOS 27)

iOS 27 can run a shortcut when a notification arrives. Pointing that at Scriptable's **Refresh All Widgets**
makes the widget update within seconds of your partner's note, for free. Two parts of this aren't confirmed by
Apple for home screen web apps, so test it once on each phone.

1. Make sure LEO notifications are on (LEO → Settings → Notifications).
2. Open the **Shortcuts** app, tap **Automation**, then **+**.
3. Pick **Notification**, choose **LEO** as the app, and pick **Run Immediately**.
4. Tap **New Blank Automation**, add the action **Refresh All Widgets** from **Scriptable**, then tap **Done**.
5. If you see **Allow Running When Locked**, turn it on.
6. Lock your phone and ask your partner to send a note. If the widget changes within a minute, it works.

If Scriptable pops open each time, or LEO isn't in the app list, turn the automation off. A note sent with
**Notify** unticked doesn't trigger it, since no notification arrives. iOS can still skip a refresh now and then.

The widget shows your partner's latest note, mood, photo or doodle, plus little pills for 💗 thinking of you,
their ❤️ on your note, days together and your next countdown. Pick its colors in **Settings → Widget colors**;
the widget picks them up at its next refresh.

To **send** from your phone: open your LEO site in Safari, tap **Share**, then **Add to Home Screen**.
It then opens like an app.

### Notifications (free)

Once LEO is on your home screen (iOS 16.4 or later), open it from the icon, go to **Settings** and tap
**Turn on notifications**, then **Allow**. You'll get a banner when your partner sends a note, photo, doodle,
heart or "thinking of you". Set **Quiet hours** so nothing buzzes overnight. Do this on each phone.

To send something without a pop-up on your partner's phone, untick **Notify** next to **Send**. Their widget and
LEO still update; they just don't get a banner.

Notifications only work from the home screen icon, not from a Safari tab. That's an iPhone rule.

### Optional: a "Send LEO note" Shortcut

Make a Shortcut so you can send a note from Siri or the home screen:

1. In the Shortcuts app, make a new shortcut called **Send LEO note**.
2. Add **Ask for Input** (Text), prompt "Note for my partner".
3. Add **Get Contents of URL**:
   - URL: `https://<your LEO address>/ai/note`
   - Method: **POST**
   - Headers: `Authorization` = `Bearer <your AI key>` (make it in LEO, under the AI section)
   - Request Body: **JSON** with `text` = *Provided Input* and `via` = `shortcut`
4. Say "Hey Siri, send LEO note".

## 2. Native app from a Mac (free Apple ID)

See [ios/README.md](../ios/README.md). In short: install Xcode, run `xcodegen` in `ios/`, open the project,
pick your free Apple ID "Personal Team" under Signing for both targets, plug in your iPhone and press Run.

Free Apple ID limits: the app stops opening after 7 days until you press Run again, and you can have up
to 3 such apps on one phone. Push isn't available, so the widget updates on iOS's own schedule and when you open the app.

## 3. Native app without a Mac (advanced)

GitHub can build the app on its own Mac computers: the **iOS build** workflow in this repo makes an unsigned
`LEO-unsigned.ipa` (Actions tab, open the latest run, download the artifact).

You can install that file with [SideStore](https://sidestore.io) or [AltStore](https://altstore.io) using a free Apple ID.
They re-sign it every 7 days for you. Setting them up takes a computer once (Windows works) and some patience,
so try the Scriptable widget first.
