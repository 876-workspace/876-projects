# Runbook

## Roles

- **Claude Duet** writes Phases 1 to 11 in its cloud session, from this folder. It does not use 876 Projects, does not delegate, and does not merge.
- **The orchestrator** reviews and merges each pull request, updates 876 Projects, releases, runs the machine steps below, and writes Phase 12.

## Status

| Phase | Branch | Needs | Pull request | Status |
| --- | --- | --- | --- | --- |
| 1 | `feature/ai-usage-accounting-01-token-totals` | | #646 | In review |
| 2 | `feature/ai-usage-accounting-02-usage-records` | 1 | #647 | In review |
| 3 | `feature/ai-usage-accounting-03-claude-sessions` | 2 | #648 | In review |
| 4 | `feature/ai-usage-accounting-04-codex-sessions` | 3 | #649 | In review |
| 5 | `feature/ai-usage-accounting-05-other-tools` | 4 | #650 | In review |
| 6 | `feature/ai-usage-accounting-06-prices-and-cost` | 1, 2 | #651 | In review |
| 7 | `feature/ai-usage-accounting-07-telemetry` | 3, 6 | #652 | In review |
| 8 | `feature/ai-usage-accounting-08-daily-totals` | 6 | #653 | In review |
| 9 | `feature/ai-usage-accounting-09-groupings` | 8 | #654 | In review |
| 10 | `feature/ai-usage-accounting-10-panels` | 9 | #656 | In review |
| 11 | `feature/ai-usage-accounting-11-history` | 10 | #657 | In review |
| 12 | None | Release | | After the release |
| 13 | `review/ai-usage-accounting` | 1 to 11 | | Committed |
| 14 | `review/ai-usage-accounting` | 13 | | In progress |

Every pull request goes into `feature/ai-usage-accounting`. Each branch starts from the one before it when that one is not merged yet.

## Review of each phase, by the orchestrator

1. Read the report and the changed files, then the parts with risk: merge rules, money, access, migrations.
2. Run the test files of the Brief and the typecheck of the touched packages. Database tests need a throwaway Postgres, never the live one.
3. Merge, move the phase's Issues to Done, import the report, and update the table above.

## Release, by the orchestrator

1. Merge main into `feature/ai-usage-accounting`. Run the full typecheck, the unit tests of changed files and the delivery database tests.
2. Show the owner the screenshots of Phases 10 and 11.
3. Check with the other orchestrators who releases the repository, and that `feature/low-friction-agent-launches` is released or merged in.
4. Back up the database. Apply the migrations and deploy the API from the integration branch.
5. Refresh the catalog, so that the one-hour prices exist.
6. Merge to main. Installed tools rebuild from it. Deploy the web app.

Between steps 4 and 6, old tools send the old usage fields and the API refuses them. The re-read below recovers that usage. Keep the gap short.

## Machine steps after the release

Do these within a day of the release, because the tools delete old session files.

1. On each machine: `eight76 usage rescan --since <oldest session file>`, read the summary, then repeat with `--apply`.
2. `pnpm --filter @876/projects-api usage:recompute`, first as a dry run, then with `--apply`.
3. Compare three real sessions with an independent count, `npx ccusage@latest claude session --json` and its Codex counterpart: one Claude session with sub-agents, one resumed Claude session, one Codex session. Tokens agree within 1%. Record the figures in a report.
4. Launch one Claude worker. Compare the telemetry and session-file records of one request, and check that a background request appears.
5. Open one execution on the run, Issue, report and history pages and through `usage.summary`. All show the same figures.
6. Check the request rate and processor time of `/runtime/otlp` after an hour of normal work. If it is too high, raise the export interval.

## Resume

1. Read this table and the open pull requests into `feature/ai-usage-accounting`.
2. Review the oldest pull request that is in review.
3. When Duet stopped, start it again with `duet-prompt.txt`. It continues at the first phase that is not in review.
