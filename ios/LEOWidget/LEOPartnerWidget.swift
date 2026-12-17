import SwiftUI
import WidgetKit

struct LEOPartnerWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: LEOConfig.widgetKind, provider: Provider()) { entry in
            LEOWidgetView(entry: entry)
                .containerBackground(for: .widget) { LEOTheme.background }
        }
        .configurationDisplayName("From your partner")
        .description("Their latest note, mood and photo, plus your next countdown.")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge, .accessoryRectangular, .accessoryCircular, .accessoryInline])
        .pushHandler(LEOWidgetPushHandler.self)
    }
}

enum LEOTheme {
    static let plum = Color(red: 0.23, green: 0.12, blue: 0.29)
    static let rose = Color(red: 1.0, green: 0.48, blue: 0.56)
    static let peach = Color(red: 1.0, green: 0.70, blue: 0.54)
    static let background = LinearGradient(colors: [plum, Color(red: 0.35, green: 0.18, blue: 0.43)], startPoint: .topLeading, endPoint: .bottomTrailing)
}

struct LEOWidgetView: View {
    @Environment(\.widgetFamily) private var family
    let entry: LEOEntry

    var body: some View {
        if !entry.signedIn {
            message("Open LEO to sign in")
        } else if let s = entry.snapshot, s.paired {
            switch family {
            case .accessoryInline: Text("\(s.mood?.emoji ?? "💌") \(s.note?.text ?? "LEO")")
            case .accessoryCircular: circular(s)
            case .accessoryRectangular: rectangular(s)
            case .systemSmall: small(s)
            default: medium(s)
            }
        } else {
            message("Open LEO to pair with your partner")
        }
    }

    private func message(_ text: String) -> some View {
        Text(text).font(.headline).foregroundStyle(.white).multilineTextAlignment(.center)
    }

    private func header(_ s: WidgetSnapshot) -> some View {
        HStack(spacing: 4) {
            Text(s.mood?.emoji ?? "💌")
            Text(s.partner?.name ?? "Partner").font(.caption.bold())
            Spacer()
            if let sent = s.note?.sent_at {
                Text(Date(timeIntervalSince1970: sent / 1000), style: .relative).font(.caption2).foregroundStyle(.white.opacity(0.7))
            }
        }
        .foregroundStyle(.white)
    }

    private func small(_ s: WidgetSnapshot) -> some View {
        ZStack {
            if let photo = entry.photo {
                Image(uiImage: photo).resizable().scaledToFill().overlay(Color.black.opacity(0.35))
            }
            VStack(alignment: .leading, spacing: 6) {
                header(s)
                Spacer(minLength: 0)
                Text(s.note?.text ?? "No note yet").font(.system(.subheadline, design: .rounded).weight(.semibold))
                    .foregroundStyle(.white).lineLimit(4).minimumScaleFactor(0.7)
            }
        }
    }

    private func medium(_ s: WidgetSnapshot) -> some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 8) {
                header(s)
                Text(s.note?.text ?? "No note yet").font(.system(.headline, design: .rounded))
                    .foregroundStyle(.white).lineLimit(4).minimumScaleFactor(0.7)
                Spacer(minLength: 0)
                HStack {
                    if let d = s.days_together { pill("\(d) days") }
                    if let c = s.next_countdown { pill("\(c.title) in \(c.days_left)d") }
                }
            }
            if let photo = entry.photo {
                Image(uiImage: photo).resizable().scaledToFill().frame(width: 110).clipShape(RoundedRectangle(cornerRadius: 16))
            }
        }
    }

    private func pill(_ text: String) -> some View {
        Text(text).font(.caption2.bold()).padding(.horizontal, 8).padding(.vertical, 4)
            .background(LEOTheme.peach.opacity(0.9), in: Capsule()).foregroundStyle(LEOTheme.plum)
    }

    private func rectangular(_ s: WidgetSnapshot) -> some View {
        VStack(alignment: .leading) {
            Text("\(s.mood?.emoji ?? "💌") \(s.partner?.name ?? "")").font(.caption.bold())
            Text(s.note?.text ?? "No note yet").font(.caption).lineLimit(2)
        }
    }

    private func circular(_ s: WidgetSnapshot) -> some View {
        VStack(spacing: 0) {
            Text(s.next_countdown.map { "\($0.days_left)" } ?? s.days_together.map { "\($0)" } ?? "♥").font(.headline)
            Text(s.next_countdown == nil ? "days" : "to go").font(.caption2)
        }
    }
}

#Preview(as: .systemMedium) {
    LEOPartnerWidget()
} timeline: {
    LEOEntry(date: .now, snapshot: .placeholder, signedIn: true, photo: nil)
}
