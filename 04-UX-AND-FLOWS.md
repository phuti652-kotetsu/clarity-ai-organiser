# UX specification

## Design intent
Quiet, professional productivity UI; no decorative gradient dashboards, excessive cards, emoji-heavy labels or fabricated metrics. Strong typography, restrained spacing, visible hierarchy, accessible controls.

## Navigation
- **Workspace**: actions grouped by Today / Upcoming / No date, with open/completed filter, project filter, priority and source link. Today is derived from the configured timezone.
- **Capture**: project selector (optional), large paste field, Analyse button, editable review state, Save approved actions.
- **Notes**: saved note list and detail view showing original text, reviewed summary and linked actions.

## Primary workflow
Paste -> Analyse (loading) -> Review summary/actions -> Correct, remove or add -> Save -> Workspace -> Complete/reopen/edit -> Inspect source note.

## States
Empty notes, empty tasks, AI error, invalid input, loading, saving, saved confirmation, no actions extracted, unknown due date, and narrow mobile layout. All controls usable without hover.

## Copy examples
- No actions: 'No action items found. You can still save the note or add one manually.'
- Missing owner: 'Not specified'
- Uncertain due date: 'Next week (date not confirmed)'
- AI failure: 'Could not analyse this note. Your text is still here. Check your AI configuration or try again.'
