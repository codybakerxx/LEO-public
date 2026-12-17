import SwiftUI
import UIKit
import WidgetKit

struct LEOEntry: TimelineEntry {
    let date: Date
    let snapshot: WidgetSnapshot?
    let signedIn: Bool
    let photo: UIImage?
}

/// Fetches the partner's latest note, mood, photo and countdown for the widget.
/// iOS calls this on its own schedule, when the app calls WidgetCenter.reloadAllTimelines(),
/// and when a WidgetKit push arrives from the backend (see LEOWidgetPushHandler).
struct Provider: TimelineProvider {
    func placeholder(in context: Context) -> LEOEntry {
        LEOEntry(date: .now, snapshot: .placeholder, signedIn: true, photo: nil)
    }

    func getSnapshot(in context: Context, completion: @escaping (LEOEntry) -> Void) {
        if context.isPreview { completion(placeholder(in: context)); return }
        Task { completion(await loadEntry()) }
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<LEOEntry>) -> Void) {
        Task {
            let entry = await loadEntry()
            // Ask again in 30 minutes as a fallback; pushes make updates arrive sooner.
            completion(Timeline(entries: [entry], policy: .after(.now.addingTimeInterval(30 * 60))))
        }
    }

    private func loadEntry() async -> LEOEntry {
        guard SharedStore.token != nil else { return LEOEntry(date: .now, snapshot: nil, signedIn: false, photo: nil) }
        let api = LEOAPI()
        do {
            let snap = try await api.widget()
            SharedStore.cachedSnapshot = snap
            var image: UIImage?
            if let s = snap.photo?.url, let url = URL(string: s), let data = try? await api.imageData(at: url) {
                image = UIImage(data: data)?.preparingThumbnail(of: CGSize(width: 600, height: 600))
            }
            return LEOEntry(date: .now, snapshot: snap, signedIn: true, photo: image)
        } catch {
            return LEOEntry(date: .now, snapshot: SharedStore.cachedSnapshot, signedIn: true, photo: nil)
        }
    }
}
