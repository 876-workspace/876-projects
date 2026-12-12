# Goal links and issue types could not be set from the web app

Seen on 2026-12-12 at https://projects.62-238-47-40.sslip.io while filing PROJ-776 to PROJ-786. Not
filed as a bug; the owner decides.

## What happened

- `/issues/<key>/edit` shows "Issue editing options could not be loaded: Not found". Type and goal
  can't be changed after filing.
- The advanced create form (`/issues/new?parent=...`), which has type and goal fields, fails with
  "Enter valid issue details." (422) on every submit.
- `/issues/new?project=<project id>` shows "Not found".
- Plain `/issues/new` works but has no type or goal field, so every issue was filed as Task with no goal.

## Cause of the 422 (read in code at cf0135c)

The advanced form always sends `summary`. `createIssueSchema` in `src/app/api/issues/route.ts` is a
`z.strictObject` without `summary`, so the API route rejects the whole body. Adding `summary` to the
schema (and passing it on) should let the form submit. The edit page's "Not found" was not traced.

## Workaround used

Each issue description opens with its intended type, the goal name and its summary. A comment on the
goal lists all eleven issues by release. `plan.md` and `runbook.md` repeat the mapping.
