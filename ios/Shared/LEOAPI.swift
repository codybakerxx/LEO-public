import Foundation

struct LEOAPIError: LocalizedError { let message: String; var errorDescription: String? { message } }

/// Client for the LEO backend. Used by both the app and the widget extension.
struct LEOAPI: Sendable {
    var base = LEOConfig.apiBase
    var token: String? = SharedStore.token

    private func request(_ method: String, _ path: String, json: [String: Any]? = nil,
                         body: Data? = nil, contentType: String = "application/json") async throws -> Data {
        guard let url = URL(string: "/" + path, relativeTo: base) else { throw LEOAPIError(message: "Bad address") }
        var req = URLRequest(url: url)
        req.httpMethod = method
        req.timeoutInterval = 15
        req.setValue(contentType, forHTTPHeaderField: "Content-Type")
        if let token { req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        if let json { req.httpBody = try JSONSerialization.data(withJSONObject: json) }
        if let body { req.httpBody = body }
        let (data, response) = try await URLSession.shared.data(for: req)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(status) else {
            let msg = (try? JSONSerialization.jsonObject(with: data) as? [String: Any])?["error"] as? String
            throw LEOAPIError(message: msg ?? "Something went wrong (\(status))")
        }
        return data
    }

    private func decode<T: Decodable>(_ type: T.Type, _ data: Data) throws -> T { try JSONDecoder().decode(T.self, from: data) }

    func setupStatus() async throws -> SetupStatus { try decode(SetupStatus.self, await request("GET", "api/setup-status")) }
    func signup(name: String, passcode: String, setupCode: String) async throws -> SignupResponse {
        try decode(SignupResponse.self, await request("POST", "api/signup", json: ["name": name, "passcode": passcode, "setup_code": setupCode]))
    }
    func login(name: String, passcode: String) async throws -> SignupResponse {
        try decode(SignupResponse.self, await request("POST", "api/login", json: ["name": name, "passcode": passcode]))
    }
    func logout() async throws { _ = try await request("POST", "api/logout") }
    func me() async throws -> MeResponse { try decode(MeResponse.self, await request("GET", "api/me")) }
    func createInvite() async throws -> InviteResponse { try decode(InviteResponse.self, await request("POST", "api/pair/invite")) }
    func join(code: String) async throws { _ = try await request("POST", "api/pair/join", json: ["code": code]) }
    func widget() async throws -> WidgetSnapshot { try decode(WidgetSnapshot.self, await request("GET", "api/widget")) }
    func feed() async throws -> [Post] { try decode(FeedResponse.self, await request("GET", "api/feed?limit=30")).posts }
    func sendNote(_ text: String) async throws { _ = try await request("POST", "api/notes", json: ["text": text]) }
    func setMood(emoji: String, label: String) async throws { _ = try await request("POST", "api/mood", json: ["emoji": emoji, "label": label]) }
    func sendPhoto(_ jpeg: Data) async throws { _ = try await request("POST", "api/photos", body: jpeg, contentType: "image/jpeg") }
    func addCountdown(title: String, date: String) async throws { _ = try await request("POST", "api/countdowns", json: ["title": title, "date": date]) }
    func countdowns() async throws -> [CountdownItem] { try decode(CountdownsResponse.self, await request("GET", "api/countdowns")).countdowns }
    func setTogetherSince(_ date: String) async throws { _ = try await request("POST", "api/couple/together-since", json: ["date": date]) }
    func makeConnectorLink() async throws -> ConnectorResponse { try decode(ConnectorResponse.self, await request("POST", "api/connector-tokens")) }
    func registerPushToken(_ token: String, kind: String) async throws { _ = try await request("POST", "api/push-tokens", json: ["token": token, "kind": kind]) }

    /// Downloads an image the API serves (photos need the bearer token).
    func imageData(at url: URL) async throws -> Data {
        var req = URLRequest(url: url)
        if let token { req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        return try await URLSession.shared.data(for: req).0
    }
}
