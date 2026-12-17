import Foundation
import Observation
import WidgetKit

@MainActor
@Observable
final class AppModel {
    enum Stage { case loading, signedOut, unpaired, paired }

    var stage: Stage = .loading
    var me: MeResponse?
    var snapshot: WidgetSnapshot?
    var feed: [Post] = []
    var countdowns: [CountdownItem] = []
    var errorMessage: String?

    private var api: LEOAPI { LEOAPI() }

    func refresh() async {
        guard SharedStore.token != nil else { stage = .signedOut; return }
        do {
            let me = try await api.me()
            self.me = me
            stage = me.paired ? .paired : .unpaired
            if me.paired {
                async let snap = api.widget()
                async let posts = api.feed()
                async let cds = api.countdowns()
                snapshot = try await snap
                feed = try await posts
                countdowns = try await cds
                WidgetCenter.shared.reloadAllTimelines()
            }
        } catch {
            errorMessage = error.localizedDescription
            if me == nil { stage = .signedOut }
        }
    }

    var accountsOpen = false

    func loadSetupStatus() async {
        accountsOpen = (try? await api.setupStatus().accounts_open) ?? false
    }

    func signUp(name: String, passcode: String, setupCode: String) async {
        await run {
            let r = try await self.api.signup(name: name, passcode: passcode, setupCode: setupCode)
            SharedStore.token = r.token
        }
    }

    func signIn(name: String, passcode: String) async {
        await run {
            let r = try await self.api.login(name: name, passcode: passcode)
            SharedStore.token = r.token
        }
    }

    func createInvite() async -> String? {
        do { return try await api.createInvite().code } catch { errorMessage = error.localizedDescription; return nil }
    }

    func join(code: String) async { await run { try await self.api.join(code: code) } }
    func sendNote(_ text: String) async { await run { try await self.api.sendNote(text) } }
    func setMood(_ emoji: String, _ label: String) async { await run { try await self.api.setMood(emoji: emoji, label: label) } }
    func sendPhoto(_ jpeg: Data) async { await run { try await self.api.sendPhoto(jpeg) } }
    func addCountdown(title: String, date: Date) async { await run { try await self.api.addCountdown(title: title, date: Self.iso(date)) } }
    func setTogetherSince(_ date: Date) async { await run { try await self.api.setTogetherSince(Self.iso(date)) } }

    func makeConnectorLink() async -> ConnectorResponse? {
        do { return try await api.makeConnectorLink() } catch { errorMessage = error.localizedDescription; return nil }
    }

    func signOut() {
        let api = self.api
        Task { try? await api.logout() }
        SharedStore.token = nil
        SharedStore.cachedSnapshot = nil
        me = nil; snapshot = nil; feed = []; countdowns = []
        stage = .signedOut
        WidgetCenter.shared.reloadAllTimelines()
    }

    private func run(_ work: @escaping () async throws -> Void) async {
        errorMessage = nil
        do { try await work(); await refresh() } catch { errorMessage = error.localizedDescription }
    }

    static func iso(_ date: Date) -> String {
        let f = DateFormatter(); f.calendar = Calendar(identifier: .gregorian); f.dateFormat = "yyyy-MM-dd"
        return f.string(from: date)
    }
}
