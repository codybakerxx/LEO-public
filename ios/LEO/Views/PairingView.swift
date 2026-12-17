import SwiftUI

struct PairingView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                WelcomeArt()
                Text("Hi, \(model.me?.user.name ?? "")")
                    .font(.system(.largeTitle, design: .serif))
                Text("Your space is ready. When your partner creates an account with the same setup code, you’ll be paired automatically.")
                    .foregroundStyle(.secondary)
                ErrorText()
                Button { Task { await model.refresh() } } label: {
                    Label("Check again", systemImage: "arrow.clockwise")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(LEOAction())
                Button("Sign out", role: .destructive) { model.signOut() }
                    .frame(maxWidth: .infinity, minHeight: 44)
            }
            .padding(18)
            .frame(maxWidth: 540)
        }
        .background(LEOStyle.paper.ignoresSafeArea())
    }
}
