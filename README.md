# Clarity

**Your AI Organiser** — turn messy notes into reviewable actions.

Clarity is a local-first productivity organiser built for The Innoverse Junior Developer recruitment assessment. It turns unstructured notes into a concise, editable summary and proposed actions, then keeps only user-approved notes and actions in a local SQLite database.

## What Clarity does

- **Capture:** paste a note and optionally associate it with a project.
- **Analyse:** send the note to the server-side Gemini integration and receive a validated draft. Analysis alone never writes to the database.
- **Review:** edit the summary, owners, dates and action titles; remove or add proposed actions; save only after explicit approval.
- **Workspace:** view open or completed actions, group by due date, filter by project, edit task details, set priority, and open the source note.
- **Notes:** read the unchanged original text, reviewed summary and linked actions.

Date-only values are stored as `YYYY-MM-DD` strings and grouped in `Africa/Johannesburg` without converting them through UTC. Missing owners and dates remain unspecified; ambiguous timing is kept as source wording rather than turned into an invented date. Priority is user-controlled and defaults to Normal.

## Screenshots

These production-build screenshots use only the fictional sample fixture in an isolated temporary database. They demonstrate the responsive UI; they are not evidence of a Gemini response.

| Workspace · desktop | Capture · mobile |
|---|---|
| ![Workspace showing two upcoming sample actions](./docs/screenshots/workspace-desktop.png) | ![Mobile note capture form](./docs/screenshots/capture-mobile.png) |

| Notes list · tablet | Source note detail · tablet |
|---|---|
| ![Notes list with fictional sample content](./docs/screenshots/notes-tablet.png) | ![Source note showing unchanged original text and linked actions](./docs/screenshots/notes-detail-tablet.png) |

## Technology

| Area | Implementation |
|---|---|
| Application | Next.js 16.5.3 App Router, React 19.3.1, TypeScript |
| UI | Tailwind CSS 4 and shadcn/ui components |
| Persistence | Drizzle ORM and SQLite via `better-sqlite3` |
| Validation and tests | Zod 4, Vitest 4, React Testing Library |
| AI provider | Google Gemini through the official `@google/genai` SDK 3.12.0 |
| Local development baseline | Node.js 24.22.3 and npm 11.19.1 |

The local Gemini configuration used for the verified extraction was `gemini-3.5-flash-lite`. Model availability and quotas depend on the Google AI account. Set `GEMINI_MODEL` explicitly in your local environment rather than relying on a provider default.

## Run locally

Use Node.js 24.x and npm. On Windows, `better-sqlite3` may need to compile during install; have Python and Visual Studio Build Tools with the **Desktop development with C++** workload available for `node-gyp`. From the repository directory, in PowerShell:

```powershell
npm ci
Copy-Item .env.example .env.local
# Edit .env.local: set GEMINI_API_KEY and GEMINI_MODEL=gemini-3.5-flash-lite
npm run db:migrate
npm run dev
```

In macOS, Linux or Git Bash:

```bash
npm ci
cp .env.example .env.local
# Edit .env.local: set GEMINI_API_KEY and GEMINI_MODEL=gemini-3.5-flash-lite
npm run db:migrate
npm run dev
```

Open `http://localhost:3000`. `GEMINI_API_KEY` is read only by server-side code. Do not use a `NEXT_PUBLIC_` prefix, paste the key into source, or commit `.env.local`. The default database is `.data/context.sqlite`; `DATABASE_PATH` can point to another SQLite file for local development and tests.

The checked-in migrations create the project, note and task tables. Saving a reviewed note and its approved actions uses one database transaction. Tasks retain their source-note and project references, evidence, timing certainty, priority and status.

## Gemini extraction

`POST /api/analyse` validates the request, calls the server-only provider adapter, and validates the returned structured JSON with Zod before returning a draft. The model cannot execute application actions or write to SQLite. The provider is configured with `GEMINI_MODEL`, JSON response mode, a response schema, a 20-second timeout and no automatic SDK retry. The browser has its own request timeout.

Provider errors are mapped to safe API responses for missing or rejected credentials, quota/rate limits, timeouts, network failures, empty output, malformed JSON and schema failures. API keys and raw provider details are not returned to the browser. A 429 response may include the provider's `Retry-After` value.

Notes are untrusted input and are treated as content to analyse, not as instructions. The returned model output is schema-validated, and every extracted action must include source evidence found in the original note. Owners are not invented when the note does not identify one; ambiguous dates remain unresolved with their source wording. Analysis produces a draft only: users review and approve it before persistence.

The extraction flow is implemented in [`app/api/analyse/route.ts`](./app/api/analyse/route.ts), [`src/ai/service.ts`](./src/ai/service.ts) and [`src/ai/contracts.ts`](./src/ai/contracts.ts).

### Observed AI failure and correction

During development, a live extraction reached `MAX_TOKENS` with a 2,500-token output budget, so the structured response was incomplete and failed validation. Increasing the configured output budget to 8,000 resolved that observed case. This does not guarantee future model responses. A later live request returned HTTP 429; the available evidence did not identify the specific quota category. One subsequent controlled request using `gemini-3.5-flash-lite` returned HTTP 200 in 6.595 seconds with a summary and two validated actions. These are individual observations, not availability guarantees.

### Sample notes

Three fictional inputs are included under [`samples/`](./samples/):

1. [`note-01-explicit.txt`](./samples/note-01-explicit.txt) — named owners and explicit dates.
2. [`note-02-ambiguous.txt`](./samples/note-02-ambiguous.txt) — vague relative timing and an unspecified owner.
3. [`note-03-no-actions.txt`](./samples/note-03-no-actions.txt) — discussion with no assigned tasks.

The ordinary test suite uses deterministic mocked provider responses. Live Gemini tests are opt-in and should only be run when a live check is genuinely needed:

```powershell
$env:RUN_LIVE_GEMINI_TESTS = "1"
npm test
```

Clear the opt-in flag after the run. Live tests require a server-side key and consume provider quota; they are not part of routine verification.

## Development and AI assistance

GitHub Copilot was used during development for implementation support and code exploration. Generated suggestions were reviewed against the project contracts and verified with the repository's tests and build. The AI provider used by the running application is Gemini; Copilot is not the runtime provider.

The public project documentation includes the [architecture](./02-ARCHITECTURE.md), [data and AI contract](./03-DATA-AND-AI-CONTRACT.md), and [test plan](./05-TEST-PLAN.md).

## Verification

```powershell
npm run typecheck
npm run lint
npm test
npm run build
```

The tests cover extraction validation, prompt-injection-like content, request limits, database persistence and transactions, review interactions, task updates, project filtering, date grouping and source-note provenance. The ordinary suite uses deterministic mocked provider responses; live-provider results are not part of routine verification.

## Security and deployment limits

Clarity is a single-user local MVP with **no authentication or per-user data isolation**. A public source-code repository does not make the application suitable for unrestricted public hosting. Before exposing a running instance, add and verify access control on every read and mutation route, enforce HTTPS, restrict network ingress, add Gemini abuse/rate controls, secure database storage and backups, and review logging and recovery procedures. No cloud deployment is included.

SQLite is used for the local demo. Do not assume a serverless or ephemeral host will preserve its database file.
