import Foundation
import WidgetKit

/// Receives the WidgetKit push token and sends it to the LEO backend, so the backend can
/// wake this widget the moment your partner sends something (iOS 26+).
struct LEOWidgetPushHandler: WidgetPushHandler {
    func pushTokenDidChange(_ pushInfo: WidgetPushInfo, widgets: [WidgetInfo]) {
        let hex = pushInfo.token.map { String(format: "%02x", $0) }.joined()
        Task { try? await LEOAPI().registerPushToken(hex, kind: "widget") }
    }
}
