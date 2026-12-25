# Runbook

## Roles

- **Claude Duet** writes Phases 1 to 4 in its cloud session, from this folder. It does not use 876 Projects, does not delegate, and does not merge.
- **The orchestrator** reviews and merges each pull request, updates 876 Projects, releases, and writes Phase 5.

## Needed before the start

All three other plans; from "AI usage and cost accounting" at least Phases 1 to 8.

## Status

| Phase | Branch | Needs | Pull request | Status |
| --- | --- | --- | --- | --- |
| 1 | `feature/api-spend-in-usage-ring-01-spend-storage` |  | | After the plans above |
| 2 | `feature/api-spend-in-usage-ring-02-spend-readers` | 1 | | After Phase 1 |
| 3 | `feature/api-spend-in-usage-ring-03-spend-limit` | 2 | | After Phase 2 |
| 4 | `feature/api-spend-in-usage-ring-04-ring-and-sheet` | 3 | | After Phase 3 |
| 5 | None | Release | | After the release |

Every pull request goes into `feature/api-spend-in-usage-ring`. Each branch starts from the one before it when that one is not merged yet.

## Review of each phase, by the orchestrator

1. Read the report and the changed files, then the parts with risk: money, access, keys and migrations.
2. Run the test files of the Brief and the typecheck of the touched packages.
3. Merge, move the phase's Issues to Done, import the report, and update the table above.

## Release, by the orchestrator

Check with the other orchestrators who releases the repository.

1. Merge main into the integration branch. Run the full typecheck and the database tests.
2. Show the owner the screenshots of Phase 4.
3. Back up the database, apply the migration, deploy the API, merge to main and deploy the web app.
4. Compare one Vercel account with its dashboard.
5. Check with a second person's sign-in that they do not see the amounts.

## Resume

1. Read the table above and the open pull requests.
2. Review the oldest one that is in review.
3. When Duet stopped, start it again with `duet-prompt.txt`. It continues at the first phase that is not in review.
