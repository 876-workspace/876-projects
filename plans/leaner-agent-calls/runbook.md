# Runbook

## Roles

Decided by the owner on 2026-12-25:

- **A small model** (DeepSeek Flash), launched by the orchestrator, writes Phases 1, 7, 8, 11a, 5, 6 and 3. Its workers do not commit.
- **Claude Duet** writes Phases 2, 11b, 9, 10, 4 and 12 in its cloud session, from this folder. It does not use 876 Projects, does not delegate, and does not merge. The owner starts it with `duet-prompt.txt`.
- **The orchestrator** launches the small model, reviews and merges every phase, updates 876 Projects, releases, and does the part of Phase 12 that comes after the release.

## Status

| Phase | Writer | Branch | Needs | Pull request | Status |
| --- | --- | --- | --- | --- | --- |
| 1 | Small model | `feature/leaner-agent-calls-01-size-check` | | | Started |
| 7 | Small model | `feature/leaner-agent-calls-07-commit-hook` | | | Started |
| 8 | Small model | `feature/leaner-agent-calls-08-runs` | `fix/runs-left-open` merged | | Waiting |
| 11a | Small model | `feature/leaner-agent-calls-11a-read-docs-page` | | | Ready |
| 5 | Small model | `feature/leaner-agent-calls-05-short-reads` | 1 | | After Phase 1 |
| 6 | Small model | `feature/leaner-agent-calls-06-errors` | 1 | | After Phase 1 |
| 3 | Small model | `feature/leaner-agent-calls-03-context` | 1, 2 | | After Phase 2 |
| 2 | Claude Duet | `feature/leaner-agent-calls-02-plans-and-models` | | | Ready, first |
| 11b | Claude Duet | `feature/leaner-agent-calls-11b-docs-projects` | 11a | | After Phase 11a |
| 9 | Claude Duet | `feature/leaner-agent-calls-09-steps` | 6 | | After Phase 6 |
| 10 | Claude Duet | `feature/leaner-agent-calls-10-close-delivered` | Launches plan, Phase 11 | | Waiting |
| 4 | Claude Duet | `feature/leaner-agent-calls-04-fleet-changes` | 3 | | After Phase 3 |
| 12 | Claude Duet, then the orchestrator | `feature/leaner-agent-calls-12-guidance` | All others | | Last |

Each writer changes only the rows of its own phases.

The integration branch `feature/leaner-agent-calls` started from `feature/low-friction-agent-launches`. Merge that branch in before each phase starts and before each pull request. When it is on `main`, merge `main` instead.

## Where the two groups meet

- **Phase 2, then 3, then 4.** Phase 3 waits for Phase 2, and Phase 4 waits for Phase 3. Review Phase 2 first, because two phases depend on it. Phases 3 and 4 both change the context answer and never run at the same time.
- **Phase 6 before 9, and 11a before 11b.** Review these early too, so that Duet does not run out of work.
- Phases 5, 6 and 9 all touch `mcp/src/gateway`. Merge each as soon as it is reviewed.
- When Duet stops because something is missing, merge that and start it again with the same prompt.

## Review, by the orchestrator

1. Read the report, then the whole diff of a phase that a small model wrote.
2. Compare the sizes in the report with `pnpm --filter @876/projects-mcp check:sizes`.
3. Phases 8, 10 and 11b: read each query and each check of rights line by line.
4. Phase 2: Duet has no accounts to try it on. Run the reader on every account of a machine, and compare it with `agy models`.
5. Merge, and move the phase's Issues. PROJ-1368 closes after 11b, and PROJ-1369 after the part that follows the release.

## Release

1. The launches branch is released first, or together with this one.
2. Back up the database, apply the migrations, deploy the API, then merge to `main` so that the tools rebuild.
3. On each machine: `eight76 accounts list`. Every Antigravity account shows its plan and models.
4. Run the measurement of the research file again, and put both tables in a report.
5. Start an orchestrator session, change the plan of a test account, and see that the change arrives without a question.
6. The part of Phase 12 that comes after the release.

## Resume

Read the status table and the open pull requests, and go on with the first phase whose needs are met.
