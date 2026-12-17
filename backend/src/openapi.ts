// OpenAPI description of LEO's AI endpoints. Paste https://<your-leo>/openapi.json into a
// ChatGPT custom GPT's "Actions" (auth: API key, Bearer) as the second way to use LEO from ChatGPT.
export function openapi(origin: string) {
  const ok = { "200": { description: "Done", content: { "application/json": { schema: { type: "object" } } } } };
  const body = (props: Record<string, unknown>, required: string[]) => ({
    required: true,
    content: { "application/json": { schema: { type: "object", properties: props, required } } },
  });
  return {
    openapi: "3.1.0",
    info: { title: "LEO", version: "0.4.0", description: "Put notes, moods, countdowns and shared lists on a couple's iPhone home screen widgets. Anything sent appears to the user's partner as coming from the user, so only send what the user asked for." },
    servers: [{ url: origin }],
    components: { securitySchemes: { bearer: { type: "http", scheme: "bearer" } }, schemas: {} },
    security: [{ bearer: [] }],
    paths: {
      "/ai/note": { post: { operationId: "sendNote", summary: "Send a short note to the partner's widget, in the user's own voice. Optional send_at schedules it: a local time like 2026-12-13T07:00 is read in the user's time zone, or include an offset.", requestBody: body({ text: { type: "string", maxLength: 280 }, send_at: { type: "string", description: "Optional. When the partner should see it." }, notify: { type: "boolean", description: "Optional. false = quiet: updates the widget without a notification. Only when the user asks." } }, ["text"]), responses: ok } },
      "/ai/thinking-of-you": { post: { operationId: "sendThinkingOfYou", summary: "Send a wordless 'thinking of you' to the partner's widget and phone", responses: ok } },
      "/ai/react": { post: { operationId: "reactToLatest", summary: "React (default a heart) to the partner's most recent post", requestBody: body({ emoji: { type: "string" } }, []), responses: ok } },
      "/ai/lists": { get: { operationId: "getLists", summary: "Read the couple's shared lists (bucket list, date ideas, groceries...). Optional ?list=Groceries", parameters: [{ name: "list", in: "query", required: false, schema: { type: "string" } }], responses: ok } },
      "/ai/list": { post: { operationId: "addListItem", summary: "Add an item to a shared list", requestBody: body({ list: { type: "string", description: "e.g. Bucket list, Date ideas, Groceries" }, text: { type: "string", maxLength: 140 } }, ["list", "text"]), responses: ok } },
      "/ai/list/check": { post: { operationId: "checkListItem", summary: "Tick a list item off (done true) or back on (done false), by id from getLists", requestBody: body({ id: { type: "string" }, done: { type: "boolean" } }, ["id"]), responses: ok } },
      "/ai/mood": { post: { operationId: "setMood", summary: "Set the user's mood (emoji plus optional label)", requestBody: body({ emoji: { type: "string" }, label: { type: "string", maxLength: 60 } }, ["emoji"]), responses: ok } },
      "/ai/countdown": { post: { operationId: "addCountdown", summary: "Add a shared countdown; date is YYYY-MM-DD", requestBody: body({ title: { type: "string" }, date: { type: "string" } }, ["title", "date"]), responses: ok } },
      "/ai/widget": { get: { operationId: "getWidget", summary: "Read what is on the user's widget: partner's latest note, mood, photo, days together, next countdown", responses: ok } },
      "/ai/recent": { get: { operationId: "recentActivity", summary: "List the couple's recent posts, newest first", responses: ok } },
    },
  };
}
