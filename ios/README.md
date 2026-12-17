# LEO for iPhone (optional)

SwiftUI app plus a WidgetKit home screen and lock screen widget.

**No Mac?** You don't need this folder. Use the free Scriptable widget instead: [docs/IPHONE_WIDGET.md](../docs/IPHONE_WIDGET.md).
GitHub builds this app on its own Macs (Actions tab, **iOS build**), which checks the code and makes an unsigned
`.ipa` for SideStore or AltStore.

| Folder | What's in it |
| --- | --- |
| `LEO/` | The app: sign up, pair, send notes, moods, photos, countdowns, AI link |
| `LEOWidget/` | The widget extension: shows your partner's latest note, mood, photo and countdown |
| `Shared/` | Code both use: API client, data models, shared storage (App Group) |
| `project.yml` | Recipe that generates the Xcode project with [XcodeGen](https://github.com/yonaskolb/XcodeGen) |

## Build it (needs a Mac)

1. Install Xcode 26 or newer from the Mac App Store.
2. In Terminal: `brew install xcodegen`, then `cd ios && xcodegen`. This creates `LEO.xcodeproj`.
3. Open `LEO.xcodeproj`. For both the **LEO** and **LEOWidgetExtension** targets, open *Signing & Capabilities* and pick your free Apple ID "Personal Team".
   - The app runs for 7 days, then needs another Run from Xcode.
   - Instant widget pushes need the paid program, so they're switched off.
4. If Xcode says the bundle ID or App Group is taken, change `com.leo.app` and `group.com.leo.app` to something of your own in `project.yml` and `Shared/LEOConfig.swift`, then run `xcodegen` again.
5. Start the backend (`cd backend && npm run dev`), pick an iPhone simulator and press Run.
6. Add the widget: long-press the home screen, tap **Edit > Add Widget**, search for LEO.

To use a real iPhone, deploy the backend first and change `apiBase` in `Shared/LEOConfig.swift` to its address.

## Notes

- Minimum iOS is 26 (the widget includes the optional WidgetKit push handler that iOS 26 added).
- Sign-in matches the website: name, passcode, and the setup code the first time.
