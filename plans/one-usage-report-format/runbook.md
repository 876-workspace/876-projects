# Runbook

## Roles

- **Claude Duet** writes Phases 1 to 5 in its cloud session, from this folder. It does not use 876 Projects, does not delegate, and does not merge.
- **The orchestrator** reviews and merges each pull request, updates 876 Projects, releases, and writes Phase 6.

## Needed before the start

Nothing. It can start now, beside "AI usage and cost accounting".

## Status

| Phase | Branch | Needs | Pull request | Status |
| --- | --- | --- | --- | --- |
| 1 | `feature/one-usage-report-format-01-report-contract` |  | | Ready |
| 2 | `feature/one-usage-report-format-02-storage-and-heartbeat` | 1 | | After Phase 1 |
| 3 | `feature/one-usage-report-format-03-provider-readers` | 2 | | After Phase 2 |
| 4 | `feature/one-usage-report-format-04-screens-and-launches` | 3 | | After Phase 3 |
| 5 | `feature/one-usage-report-format-05-command-output` | 4 | | After Phase 4 |
| 6 | None | Release | | After the release |

Every pull request goes into `feature/one-usage-report-format`. Each branch starts from the one before it when that one is not merged yet.

## Review of each phase, by the orchestrator

1. Read the report and the changed files, then the parts with risk: money, access, keys and migrations.
2. Run the test files of the Brief and the typecheck of the touched packages.
3. Merge, move the phase's Issues to Done, import the report, and update the table above.

## Release, by the orchestrator

Check with the other orchestrators who releases the repository.

1. Merge main into the integration branch. Run the full typecheck and the delivery database tests with a throwaway Postgres.
2. Back up the database, apply the migration and deploy the API.
3. Merge to main, so that the tools rebuild, and deploy the web app. Between these steps old daemons send to an address that is gone; keep the gap short.
4. On each machine, run `eight76 usage` and compare every account with the figures from before the release.
5. Check that `POST /delivery/limit-snapshots` gets no requests, and compare the requests per machine and hour with the day before.

## Resume

1. Read the table above and the open pull requests.
2. Review the oldest one that is in review.
3. When Duet stopped, start it again with `duet-prompt.txt`. It continues at the first phase that is not in review.
