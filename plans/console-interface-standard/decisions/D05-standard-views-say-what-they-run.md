# Standard views say what they run

## Context

On the Issues list, `/issues?view=mine`, `?view=created` and `?view=all` also apply the default Active status, because `resolveListView` falls back to `active` when `status` is absent. The heading reads "My Issues", "Issues: Created by me" or "Issues: Workspace", and completed issues are left out with no sign of it. PROJ-751 fixed this for saved views only.

## Decision

Every condition a list runs is part of the selected view or appears in the summary line. Nothing is added silently. Status is a condition like any other, not a second dropdown.

Issues has these standard views:

| View | Heading | Conditions |
| --- | --- | --- |
| `active` (default) | Active issues | State category is backlog, unstarted or started |
| `mine` | My issues | Assignee is me; category is backlog, unstarted or started |
| `created` | Created by me | Creator is me |
| `started` | In progress issues | Category is started |
| `completed` | Completed issues | Category is completed |
| `canceled` | Canceled issues | Category is canceled |
| `all` | All issues | None |

"Workspace" is removed; it duplicates All issues. The description of `mine` in the view menu says that finished issues are left out.

The page title shows the heading only, such as "Active goals". It never shows "Goals: Active". Lists of current work default to Active; ledgers and history (runs, reports, activity, time entries, deliveries) default to All.

## Rationale

People act on what the heading tells them.

## Consequences

Phase 6 needs a test for each standard view that checks the conditions sent to the API.
