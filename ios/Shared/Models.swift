import Foundation

struct LEOUser: Codable, Sendable, Identifiable { let id: String; let name: String }

struct MeResponse: Codable, Sendable {
    let user: LEOUser
    let paired: Bool
    let partner: LEOUser?
    let together_since: String?
}

struct SignupResponse: Codable, Sendable { let user: LEOUser; let token: String }
struct InviteResponse: Codable, Sendable { let code: String; let expires_at: Double }
struct ConnectorResponse: Codable, Sendable { let url: String; let key: String; let openapi_url: String; let note: String }
struct SetupStatus: Codable, Sendable { let accounts_open: Bool }

/// Everything the home screen widget shows. Mirrors GET /api/widget.
struct WidgetSnapshot: Codable, Sendable {
    struct Partner: Codable, Sendable { let name: String }
    struct Note: Codable, Sendable { let text: String?; let sent_at: Double; let via: String }
    struct Mood: Codable, Sendable { let emoji: String?; let label: String?; let sent_at: Double }
    struct Photo: Codable, Sendable { let url: String; let kind: String?; let caption: String?; let sent_at: Double }
    struct Countdown: Codable, Sendable { let title: String; let date: String; let days_left: Int }

    let paired: Bool
    let partner: Partner?
    let note: Note?
    let mood: Mood?
    let photo: Photo?
    let days_together: Int?
    let next_countdown: Countdown?

    static let placeholder = WidgetSnapshot(
        paired: true,
        partner: Partner(name: "Sam"),
        note: Note(text: "Good luck today! Dinner's on me 💛", sent_at: Date().timeIntervalSince1970 * 1000, via: "app"),
        mood: Mood(emoji: "🥰", label: "loved", sent_at: Date().timeIntervalSince1970 * 1000),
        photo: nil,
        days_together: 1284,
        next_countdown: Countdown(title: "Beach trip", date: "2027-01-01", days_left: 12)
    )
}

struct Post: Codable, Sendable, Identifiable {
    let id: String
    let author_id: String
    let kind: String
    let text: String?
    let emoji: String?
    let via: String
    let created_at: Double
}
struct FeedResponse: Codable, Sendable { let posts: [Post] }

struct CountdownItem: Codable, Sendable, Identifiable { let id: String; let title: String; let date: String }
struct CountdownsResponse: Codable, Sendable { let countdowns: [CountdownItem] }
