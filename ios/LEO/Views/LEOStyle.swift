import SwiftUI
import UIKit

enum LEOStyle {
    static let paper = Color(uiColor: UIColor { style in
        style.userInterfaceStyle == .dark
            ? UIColor(red: 0.11, green: 0.09, blue: 0.12, alpha: 1)
            : UIColor(red: 0.99, green: 0.98, blue: 0.96, alpha: 1)
    })
    static let surface = Color(uiColor: UIColor { style in
        style.userInterfaceStyle == .dark
            ? UIColor(red: 0.16, green: 0.13, blue: 0.17, alpha: 1)
            : UIColor(red: 1, green: 0.996, blue: 0.99, alpha: 1)
    })
    static let berry = Color(red: 0.70, green: 0.22, blue: 0.35)
    static let accent = Color(uiColor: UIColor { style in
        style.userInterfaceStyle == .dark
            ? UIColor(red: 1, green: 0.61, blue: 0.69, alpha: 1)
            : UIColor(red: 0.66, green: 0.22, blue: 0.34, alpha: 1)
    })
}

extension View {
    func leoCard() -> some View {
        padding(18)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(LEOStyle.surface, in: RoundedRectangle(cornerRadius: 22))
            .overlay(RoundedRectangle(cornerRadius: 22).stroke(.primary.opacity(0.08)))
    }

    func leoField() -> some View {
        padding(14)
            .background(LEOStyle.surface, in: RoundedRectangle(cornerRadius: 14))
            .overlay(RoundedRectangle(cornerRadius: 14).stroke(.primary.opacity(0.14)))
    }
}

struct LEOAction: ButtonStyle {
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label.font(.headline)
            .padding(.horizontal, 20).frame(minHeight: 48)
            .foregroundStyle(.white)
            .background(LEOStyle.berry, in: RoundedRectangle(cornerRadius: 15))
            .opacity(isEnabled ? (configuration.isPressed ? 0.8 : 1) : 0.5)
    }
}

struct Dusk: View {
    var body: some View {
        GeometryReader { proxy in
            // Keep the sunset at the right-hand third on narrow screens.
            let width = max(proxy.size.width, proxy.size.height * 2.2)
            ZStack {
                Color(red: 0.22, green: 0.11, blue: 0.21)
                Image("dusk.jpg")
                    .resizable()
                    .scaledToFill()
                    .frame(width: width, height: proxy.size.height)
                    .offset(x: (proxy.size.width - width) * 0.74)
                    .frame(width: proxy.size.width, alignment: .leading)
                LinearGradient(colors: [.black.opacity(0.46), .clear], startPoint: .leading, endPoint: .trailing)
            }
            .frame(width: proxy.size.width, height: proxy.size.height)
            .clipped()
        }
        .accessibilityHidden(true)
    }
}

struct WelcomeArt: View {
    var body: some View {
        VStack(alignment: .leading) {
            Label("LEO", systemImage: "heart.fill")
                .font(.system(.title2, design: .serif, weight: .semibold))
            Spacer(minLength: 34)
            Text("Love\nEach Other")
                .font(.system(.largeTitle, design: .serif))
        }
        .foregroundStyle(.white)
        .padding(24)
        .frame(maxWidth: .infinity, minHeight: 228, alignment: .leading)
        .background { Dusk() }
        .clipShape(RoundedRectangle(cornerRadius: 26))
    }
}
