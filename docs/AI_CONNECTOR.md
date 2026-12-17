# LEO AI connector (Claude and ChatGPT)

Ask your AI things like:

- "Send Sam a good-morning note on LEO."
- "Set my LEO mood to stressed, big meeting today."
- "Add a LEO countdown for our Paris trip on March 3."
- "What's Sam's latest LEO note?"
- "Schedule a LEO note for Sam at 7am tomorrow: good luck today, you've got this."
- "Tell Sam on LEO I'm thinking of them." / "Heart Sam's last LEO note."
- "Add sushi night to our LEO date ideas." / "What's on our LEO grocery list?"

## How it works

LEO's backend includes an **MCP server**. MCP (Model Context Protocol) is the open standard that both Claude and
ChatGPT use to connect to outside services, so one server works for both.

| Tool | What it does | Marked as |
| --- | --- | --- |
| `send_note` | Sends a note to your partner's widget (shows "via AI"); `send_at` schedules it for later; `notify: false` sends it quietly, without a notification | write |
| `send_thinking_of_you` | A wordless 💗 on their widget | write |
| `react_to_latest` | Hearts (or any emoji) their most recent note, photo or doodle | write |
| `add_list_item` | Adds to a shared list (bucket list, date ideas, groceries, or a new one) | write |
| `check_list_item` | Ticks a list item off, or back on | write |
| `get_lists` | Reads your shared lists | read-only |
| `set_mood` | Sets your mood emoji and label | write |
| `add_countdown` | Adds a shared countdown | write |
| `get_widget` | Reads what's on your widget right now, plus your local time and time zone | read-only |
| `recent_activity` | Lists recent notes, moods, photos, doodles, taps and hearts | read-only |

The AI tools call the same code as the app, so an AI-sent note updates the widget and sends a notification like a typed one.

Scheduled times like `2026-12-13T07:00` are read in **your** time zone (the website saves it when you sign in),
so "7am tomorrow" means 7am where you are. Scheduled notes go out within a minute of their time.

## Your private link and key

On the website (AI section) or in the app (Settings), tap **Make my AI link**. You get:

- a **link**: `https://<your LEO>/mcp/<secret>` for Claude and ChatGPT apps, and
- a **key**: the same secret on its own, for ChatGPT custom GPTs and iPhone Shortcuts.

The secret works like a password: anyone with it can post as you. You can turn all of them off from the website.
An AI key can only use the AI tools; it can't sign in to your account.

## Claude

Custom connectors work on every Claude plan; the free plan allows one.

1. Claude: **Settings**, then **Connectors**, then **Add custom connector**.
2. Name it **LEO**, paste your link, save. Leave the sign-in settings empty.
3. In a chat, ask Claude to send a note. It shows up as "via AI" on your partner's widget.

## ChatGPT

ChatGPT has two ways in. Which one you can use depends on your ChatGPT plan, and OpenAI changes this often.

**A. Custom app or connector (MCP).** On ChatGPT on the web, add a custom app or connector with your LEO link and
no authentication. OpenAI's help pages say personal plans currently have limits here (some plans only allow
read-only tools), so this may only work on some plans.

**B. Custom GPT with Actions.** Make a GPT (on plans that can create GPTs), open **Configure**, then **Actions**,
then **Import from URL** and enter `https://<your LEO>/openapi.json`. Set **Authentication** to **API Key**,
type **Bearer**, and paste your key. Each of you makes your own GPT with your own key.

ChatGPT asks you to confirm before a tool sends something. That's expected.

## Later

- Sign in with OAuth instead of a pasted link (both Claude and ChatGPT support it).
