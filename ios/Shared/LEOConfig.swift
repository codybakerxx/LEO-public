import Foundation

enum LEOConfig {
    /// Where the LEO backend lives. `localhost` works in the iOS Simulator while
    /// `npm run dev` is running in /backend. Change this to your deployed address
    /// (for example https://leo.<your-subdomain>.workers.dev) to test on a real iPhone.
    static let apiBase = URL(string: "http://localhost:8787")!

    /// Shared container so the app and the widget see the same sign-in and cached data.
    static let appGroup = "group.com.leo.app"

    static let widgetKind = "LEOPartnerWidget"
}
