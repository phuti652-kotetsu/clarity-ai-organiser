# Test plan and sample notes

Three different **fictional** fixtures must be committed under `samples/` and exercised against the actual model during development. Record observed output and corrections; do not invent test outcomes.

## Fixture 1: explicit ownership and date
> Project check-in, 5 January 2027. Phuti will finish the login error tests by 7 January 2027. Lerato will review the README by 8 January 2027. We agreed the app must keep API keys out of GitHub.
Expected: summary; two actions with named owners and explicit dates; no action invented for the general agreement unless phrased as a task.

## Fixture 2: ambiguous and relative dates
> The document preview still needs attention. I should investigate it soon. Maybe revisit the search experience next week. We haven't decided who owns the integration check.
Expected: actionable items with no invented precise dates; unclear owners remain null; vague timing preserved.

## Fixture 3: noisy transcript and no clear tasks
> Um, today's study group was mostly about how embeddings differ from keyword search. We talked through examples, then chatted about exams. Nothing was assigned and we didn't set deadlines.
Expected: faithful summary; zero tasks is acceptable; no fabricated assignments.

## Automated tests
- Valid structured extraction maps to draft model.
- Missing owner/date stay null; vague date is not fabricated.
- Malformed/extra/empty model payload fails safely.
- Input validation and size limits work.
- Save after review persists edited task and source note; reload retrieves it.
- Status changes and filters behave correctly.
- Prompt-injection-like instructions inside notes do not alter app behavior.

## Manual checks
Desktop and 375px mobile; keyboard navigation; empty/loading/error states; restart persistence; no secrets in client bundle/repository; fresh-clone setup. Keep a short test log with date, command, outcome, issues and fixes.
