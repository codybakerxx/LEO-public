import SwiftUI

@main
struct LEOApp: App {
    @State private var model = AppModel()

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(model)
                .tint(LEOStyle.accent)
                .task { await model.refresh() }
        }
    }
}

struct RootView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        switch model.stage {
        case .loading: ProgressView()
        case .signedOut: OnboardingView()
        case .unpaired: PairingView()
        case .paired: HomeView()
        }
    }
}
