# Product requirements | Clarity MVP

## Problem and outcome
People juggling study and development projects capture messy notes but lose follow-ups. Clarity converts notes into reviewable actions and keeps them in one simple workspace.

## Personas and boundaries
Primary user: one local personal user. No accounts, collaboration, email/calendar integration, voice recording, background agents, notifications, RAG, analytics dashboards or multi-tenancy in MVP.

## Functional requirements
- FR-01 Notes: user can paste text, choose an optional project, submit for analysis; reject blank/oversized input with helpful error.
- FR-02 Analysis: return concise summary and zero or more discrete actions with title, optional owner, optional due date, source evidence and uncertainty where relevant.
- FR-03 Review: user can edit/delete/add proposed actions and edit summary before save; nothing persists until explicitly confirmed.
- FR-04 Persistence: save original note, reviewed summary, approved actions and project association; reload after application restart.
- FR-05 Workspace: list actions across all notes, show source note/project, due status, completion status, and explicit priority; filter by open/completed, project and due bucket.
- FR-06 Task management: edit title/owner/date/priority; mark complete and reopen; delete with confirmation.
- FR-07 Source: open originating note from each AI-derived task; preserve original input unmodified.
- FR-08 Failure handling: AI unavailable, invalid model response, network failure and ambiguous content must produce actionable messages without losing typed notes.
- FR-09 Local-first demo: local setup documented and repeatable; a live link is optional if local run instructions are clear.

## Non-functional requirements
- NFR-01 Secrets server-side only; `.env*` ignored except `.env.example`; never print secrets in logs.
- NFR-02 Input limits and schema validation on server; no unsafe HTML rendering of notes.
- NFR-03 Keyboard-accessible forms, labels, contrast, mobile-responsive layouts, clear loading/empty/error states.
- NFR-04 Tests for extraction validation, due-date uncertainty, persistence and review workflow.
- NFR-05 No fabricated facts, mock model output masquerading as real AI, or silent changes to user data.

## Acceptance scenarios
1. Notes with named owner and explicit date yield a reviewable action with those values.
2. Notes without owner/date keep those fields empty, not guessed.
3. Vague timing such as 'next week' is shown as uncertain text and **not** silently converted into a precise date.
4. Two saved notes contribute actions to one list; changes persist across reloads.
5. User edits a proposed action before save; only edited value persists.
6. Completing/reopening tasks updates counts and filters.
7. Invalid API response or missing key gives useful error and preserves input.
