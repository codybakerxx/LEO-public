import SwiftUI

struct OnboardingView: View {
    @Environment(AppModel.self) private var model
    @State private var name = ""
    @State private var passcode = ""
    @State private var setupCode = ""
    @State private var creating = false
    @State private var busy = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 24) {
                WelcomeArt()
                VStack(alignment: .leading, spacing: 8) {
                    Text(creating ? "Join LEO" : "Welcome back")
                        .font(.system(.largeTitle, design: .serif))
                    Text(creating ? "Use the setup code you share with your partner." : "Sign in to your space for two.")
                        .foregroundStyle(.secondary)
                }
                VStack(alignment: .leading, spacing: 14) {
                    Text("First name").font(.subheadline.bold())
                    TextField("Your name", text: $name)
                        .textContentType(.username).textInputAutocapitalization(.words)
                        .autocorrectionDisabled().leoField()
                    Text("Passcode").font(.subheadline.bold())
                    SecureField(creating ? "At least 6 characters" : "Your passcode", text: $passcode)
                        .textContentType(creating ? .newPassword : .password).leoField()
                    if creating {
                        Text("Setup code").font(.subheadline.bold())
                        SecureField("Shared setup code", text: $setupCode).leoField()
                    }
                    ErrorText()
                    Button {
                        busy = true
                        Task {
                            if creating {
                                await model.signUp(name: name, passcode: passcode, setupCode: setupCode)
                            } else {
                                await model.signIn(name: name, passcode: passcode)
                            }
                            busy = false
                        }
                    } label: {
                        HStack {
                            Text(creating ? "Create my account" : "Sign in")
                            Image(systemName: "arrow.right")
                        }.frame(maxWidth: .infinity)
                    }
                    .buttonStyle(LEOAction())
                    .disabled(busy || name.isEmpty || passcode.isEmpty || (creating && (passcode.count < 6 || setupCode.isEmpty)))

                    if model.accountsOpen {
                        Button(creating ? "Back to sign in" : "Create an account") {
                            creating.toggle()
                            model.errorMessage = nil
                        }
                        .disabled(busy)
                        .frame(maxWidth: .infinity, minHeight: 44)
                    }
                }
            }
            .padding(18)
            .frame(maxWidth: 540)
        }
        .background(LEOStyle.paper.ignoresSafeArea())
        .scrollDismissesKeyboard(.interactively)
        .task { await model.loadSetupStatus() }
    }
}

struct ErrorText: View {
    @Environment(AppModel.self) private var model
    var body: some View {
        if let e = model.errorMessage {
            Text(e).font(.footnote).foregroundStyle(.red).multilineTextAlignment(.center)
        }
    }
}
