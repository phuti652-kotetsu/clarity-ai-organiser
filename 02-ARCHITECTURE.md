# Architecture decision record (ADR-001): Clarity MVP

## Status

**Implemented for a local, single-user MVP.** The app has not been deployed to a cloud host. The public source repository and a publicly exposed running service are separate concerns; this application is not ready for unrestricted public access.

## Stack

- Next.js 16 App Router, React 19 and TypeScript for the UI and server route handlers.
- Tailwind CSS 4 and shadcn/ui components for the responsive interface.
- Drizzle ORM and SQLite through `better-sqlite3` for local persistence.
- Zod for request and provider-response validation; Vitest and React Testing Library for automated tests.
- Official Google `@google/genai` SDK for server-only Gemini requests.

The application targets local development with Node.js 24.x. SQLite avoids a separate database service for the recruitment demo, but its file must be on durable storage if hosted.

## Data flow

1. The browser sends the note text and an explicit analysis reference date to `POST /api/analyse`.
2. The route validates the request and delegates to a server-only provider adapter. `GEMINI_API_KEY` is read only on the server; `GEMINI_MODEL` selects the configured model.
3. The provider requests JSON output. The application validates the response with Zod and returns a draft; it does not write to the database.
4. The user edits the draft and explicitly saves it through the notes API.
5. The server validates the reviewed payload and inserts the note and approved actions in one SQLite transaction.
6. Workspace and Notes read persisted data. Task mutations are validated server-side and preserve the source-note relationship.

## Data and date decisions

- Preserve original note text and source evidence.
- Store due dates as date-only `YYYY-MM-DD` values, not UTC timestamps.
- Group date-based tasks in `Africa/Johannesburg`.
- Keep vague timing as source wording and uncertainty metadata; do not manufacture a calendar date.
- Keep owner null when not supported by the note.
- Priority is user-controlled, defaulting to Normal; it is not inferred by AI.
- Keep task-to-note provenance through the task's source-note reference.

## Provider and safety boundary

The verified local model configuration is `gemini-3.5-flash-lite`; model availability and quotas remain account-dependent. The provider requests structured JSON, uses a bounded timeout and avoids automatic retries. Zod rejects invalid model output before it reaches the review workflow. Pasted notes are untrusted content, and the provider cannot execute app actions or write to storage.

## Hosting and security boundary

SQLite is selected for a local demo, not assumed durable on an ephemeral serverless filesystem. The MVP has no authentication or user isolation. Before public service exposure, protect every read and mutation route, add access control and abuse/rate controls, require HTTPS, restrict ingress, and design persistent storage, backup and recovery. No cloud deployment is part of this project.
