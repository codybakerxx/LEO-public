import UIKit
import PhotosUI
import SwiftUI

struct HomeView: View {
    @Environment(AppModel.self) private var model
    @State private var note = ""
    @State private var photoItem: PhotosPickerItem?
    @State private var showSettings = false
    @State private var showMoods = false
    @State private var sending = false
    @FocusState private var editing: Bool

    private let moods = [("😊", "happy"), ("🥰", "loved"), ("😴", "sleepy"), ("😩", "stressed"),
                         ("🤒", "sick"), ("🥳", "excited"), ("😢", "sad"), ("☕", "need coffee"),
                         ("🏃", "busy"), ("🍕", "hungry")]

    private var greeting: String {
        let hour = Calendar.current.component(.hour, from: Date())
        return hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening"
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 18) {
                    VStack(alignment: .leading, spacing: 6) {
                        Text(Date.now, format: .dateTime.weekday(.wide).month(.wide).day())
                            .textCase(.uppercase).font(.caption.bold()).tracking(1).foregroundStyle(.secondary)
                        Text("\(greeting), \(model.me?.user.name ?? "")")
                            .font(.system(.title, design: .serif))
                        if let days = model.snapshot?.days_together {
                            Label("\(days) days together", systemImage: "heart.fill")
                                .font(.subheadline.weight(.medium)).foregroundStyle(LEOStyle.accent)
                        }
                    }
                    WidgetPreviewCard(snapshot: model.snapshot)
                    shortcuts
                    composer
                    ErrorText()
                    countdowns
                    activity
                }
                .padding(.horizontal, 16).padding(.vertical, 12)
                .frame(maxWidth: 640)
            }
            .background(LEOStyle.paper.ignoresSafeArea())
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Label("LEO", systemImage: "heart.fill").labelStyle(.titleAndIcon)
                        .font(.system(.title3, design: .serif)).foregroundStyle(LEOStyle.accent)
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button { showSettings = true } label: { Image(systemName: "gearshape") }
                        .accessibilityLabel("Settings")
                }
            }
            .sheet(isPresented: $showSettings) { SettingsView() }
            .scrollDismissesKeyboard(.interactively)
            .refreshable { await model.refresh() }
            .onChange(of: photoItem) { _, item in
                guard let item else { return }
                Task {
                    if let data = try? await item.loadTransferable(type: Data.self),
                       let jpeg = UIImage(data: data)?.preparingThumbnail(of: CGSize(width: 1200, height: 1200))?.jpegData(compressionQuality: 0.8) {
                        await model.sendPhoto(jpeg)
                    } else {
                        model.errorMessage = "Couldn’t open that photo."
                    }
                    photoItem = nil
                }
            }
        }
    }

    private func shortcut(_ title: String, _ symbol: String, _ color: Color) -> some View {
        VStack(spacing: 6) {
            Image(systemName: symbol)
                .font(.title3).foregroundStyle(color)
                .frame(width: 46, height: 46).background(color.opacity(0.12), in: Circle())
            Text(title).font(.caption.bold())
        }
        .frame(maxWidth: .infinity)
    }

    private var shortcuts: some View {
        VStack(spacing: 12) {
            HStack {
                Button { editing = true } label: { shortcut("Note", "envelope", LEOStyle.accent) }
                PhotosPicker(selection: $photoItem, matching: .images) { shortcut("Photo", "photo", .blue) }
                Button { showMoods.toggle() } label: { shortcut("Mood", "face.smiling", .orange) }
            }.buttonStyle(.plain)
            if showMoods {
                LazyVGrid(columns: Array(repeating: GridItem(.flexible()), count: 5)) {
                    ForEach(moods, id: \.0) { mood in
                        Button(mood.0) {
                            showMoods = false
                            Task { await model.setMood(mood.0, mood.1) }
                        }
                        .frame(minWidth: 44, minHeight: 44)
                        .font(.title).buttonStyle(.plain).accessibilityLabel(mood.1)
                    }
                }
                .leoCard()
            }
        }
    }

    private var composer: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack {
                Text("To \(model.me?.partner?.name ?? "you")").font(.system(.title2, design: .serif))
                Spacer()
                Image(systemName: "heart.text.square").font(.title).foregroundStyle(LEOStyle.accent.opacity(0.7))
            }
            TextField("Write a little note…", text: $note, axis: .vertical)
                .lineLimit(2...6).focused($editing)
            Divider()
            HStack {
                if note.utf16.count > 220 {
                    Text("\(note.utf16.count) / 280").font(.caption).foregroundStyle(.secondary)
                }
                Spacer()
                Button {
                    let draft = note
                    sending = true
                    Task {
                        await model.sendNote(draft)
                        if model.errorMessage == nil && note == draft {
                            note = ""
                            editing = false
                        }
                        sending = false
                    }
                } label: {
                    Label(sending ? "Sending…" : "Send", systemImage: "paperplane")
                }
                .buttonStyle(LEOAction())
                .disabled(sending || note.utf16.count > 280 || note.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            }
        }.leoCard()
    }

    private var countdowns: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack {
                Text("Countdowns").font(.system(.title2, design: .serif))
                Spacer()
                NavigationLink { AddCountdownView() } label: { Label("Add", systemImage: "plus") }
            }
            ForEach(model.countdowns) { c in
                Divider()
                LabeledContent(c.title, value: c.date)
            }
        }.leoCard()
    }

    private var activity: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("Recent activity").font(.system(.title2, design: .serif))
            if model.feed.isEmpty { Text("Your notes and photos will appear here.").foregroundStyle(.secondary) }
            ForEach(model.feed) { post in
                Divider()
                activityRow(post)
            }
        }.leoCard()
    }

    private func activityRow(_ post: Post) -> some View {
        let mine = post.author_id == model.me?.user.id
        let name = (mine ? model.me?.user.name : model.me?.partner?.name) ?? "Partner"
        let accent = mine ? Color.purple : LEOStyle.accent
        let sent = Date(timeIntervalSince1970: post.created_at / 1000)
        return HStack(alignment: .top, spacing: 12) {
            Text(String(name.prefix(1))).font(.subheadline.bold()).foregroundStyle(accent)
                .frame(width: 38, height: 38).background(accent.opacity(0.12), in: Circle())
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 5) {
                HStack {
                    Text(mine ? "You" : name).font(.subheadline.bold())
                    if post.via == "ai" { Text("via AI").font(.caption).foregroundStyle(.secondary) }
                    Spacer()
                    Text(sent, style: .relative).font(.caption).foregroundStyle(.secondary)
                }
                switch post.kind {
                case "mood": Text("Feeling \(post.text ?? "") \(post.emoji ?? "")")
                case "tap": Label(mine ? "Thinking of them" : "Thinking of you", systemImage: "heart")
                case "photo", "drawing":
                    Label(post.text ?? (post.kind == "photo" ? "Photo" : "Doodle"),
                          systemImage: post.kind == "photo" ? "photo" : "scribble")
                default: Text(post.text ?? "")
                }
            }
        }
    }
}

struct WidgetPreviewCard: View {
    let snapshot: WidgetSnapshot?
    @State private var image: UIImage?

    private var drawing: Bool {
        guard let photo = snapshot?.photo else { return false }
        return photo.kind == "drawing" && photo.sent_at >= (snapshot?.note?.sent_at ?? 0)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Label("From \(snapshot?.partner?.name ?? "your partner")", systemImage: "envelope")
                .font(.subheadline.bold())
            if drawing, let image {
                Image(uiImage: image).resizable().scaledToFit()
                    .frame(maxWidth: .infinity, maxHeight: 260)
                    .accessibilityLabel("Your partner’s doodle")
            } else {
                Text(snapshot?.note?.text ?? snapshot?.photo?.caption ?? (image == nil ? "Your first note will appear here." : ""))
                    .font(.system(.title2, design: .serif))
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.trailing, 50)
            }
            if let mood = snapshot?.mood {
                Text("\(mood.emoji ?? "") \(mood.label ?? "")")
                    .font(.subheadline).padding(.horizontal, 11).padding(.vertical, 6)
                    .background(.black.opacity(0.28), in: Capsule())
            }
            if let c = snapshot?.next_countdown {
                Label("\(c.title) in \(c.days_left) days", systemImage: "calendar").font(.caption)
            }
        }
        .foregroundStyle(.white)
        .padding(20)
        .frame(maxWidth: .infinity, minHeight: 220, alignment: .leading)
        .background {
            if let image, !drawing {
                GeometryReader { proxy in
                    Image(uiImage: image).resizable().scaledToFill()
                        .frame(width: proxy.size.width, height: proxy.size.height)
                        .overlay(Color.black.opacity(0.54)).clipped()
                }
            } else {
                Dusk()
            }
        }
        .clipShape(RoundedRectangle(cornerRadius: 24))
        .task(id: snapshot?.photo?.url) {
            image = nil
            guard let source = snapshot?.photo?.url, let components = URLComponents(string: source),
                  components.percentEncodedPath.hasPrefix("/api/photos/"),
                  let url = URL(string: components.percentEncodedPath, relativeTo: LEOConfig.apiBase),
                  let data = try? await LEOAPI().imageData(at: url), !Task.isCancelled else { return }
            image = UIImage(data: data)
        }
    }
}

struct AddCountdownView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var title = ""
    @State private var date = Date().addingTimeInterval(7 * 86_400)

    var body: some View {
        Form {
            TextField("What's coming up?", text: $title)
            DatePicker("Date", selection: $date, in: Date()..., displayedComponents: .date)
            Button("Add") { Task { await model.addCountdown(title: title, date: date); dismiss() } }.disabled(title.isEmpty)
        }
        .scrollContentBackground(.hidden)
        .background(LEOStyle.paper)
        .navigationTitle("New countdown")
    }
}

struct SettingsView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var together = Date()
    @State private var connector: ConnectorResponse?

    var body: some View {
        NavigationStack {
            Form {
                Section("Together since") {
                    DatePicker("Date", selection: $together, in: ...Date(), displayedComponents: .date)
                    Button("Save") { Task { await model.setTogetherSince(together) } }
                }
                Section {
                    if let connector {
                        Text("Link for Claude and ChatGPT").font(.caption).foregroundStyle(.secondary)
                        Text(connector.url).font(.footnote.monospaced()).textSelection(.enabled)
                        ShareLink(item: connector.url) { Label("Copy or share the link", systemImage: "doc.on.doc") }
                        Text("Key for a ChatGPT custom GPT (API key, Bearer)").font(.caption).foregroundStyle(.secondary)
                        Text(connector.key).font(.footnote.monospaced()).textSelection(.enabled)
                    } else {
                        Button("Make my AI link") { Task { connector = await model.makeConnectorLink() } }
                    }
                } header: { Text("Ask Claude or ChatGPT to update LEO") } footer: {
                    Text("In Claude: Settings, Connectors, Add custom connector, paste the link. Anyone with the link can post as you, so keep it private.")
                }
                Section { Button("Sign out", role: .destructive) { model.signOut(); dismiss() } }
            }
            .scrollContentBackground(.hidden)
            .background(LEOStyle.paper)
            .navigationTitle("Settings")
            .onAppear {
                guard let saved = model.me?.together_since else { return }
                let formatter = DateFormatter()
                formatter.locale = Locale(identifier: "en_US_POSIX")
                formatter.dateFormat = "yyyy-MM-dd"
                if let date = formatter.date(from: saved) { together = date }
            }
            .toolbar { Button("Done") { dismiss() } }
        }
    }
}
