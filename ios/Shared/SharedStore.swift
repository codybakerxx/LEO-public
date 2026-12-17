import Foundation

/// Small shared storage the app and widget both read (App Group container).
/// Plan: move the token into a shared Keychain access group before launch.
enum SharedStore {
    private static var defaults: UserDefaults { UserDefaults(suiteName: LEOConfig.appGroup) ?? .standard }

    static var token: String? {
        get { defaults.string(forKey: "leo.token") }
        set { defaults.set(newValue, forKey: "leo.token") }
    }

    /// Last snapshot the widget saw, so it can show something even when offline.
    static var cachedSnapshot: WidgetSnapshot? {
        get { defaults.data(forKey: "leo.snapshot").flatMap { try? JSONDecoder().decode(WidgetSnapshot.self, from: $0) } }
        set { defaults.set(newValue.flatMap { try? JSONEncoder().encode($0) }, forKey: "leo.snapshot") }
    }
}
