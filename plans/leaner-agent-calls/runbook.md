# Runbook

## Roles

- **Workers** write one phase each, in their own worktree. They do not commit.
- **The orchestrator** launches, reviews, commits, merges, updates 876 Projects, releases, and does Phase 12.

This plan was written by one orchestrator session and handed to another. No worker was launched while planning.

## Status

| Phase | Branch | Needs | Pull request | Status |
| --- | --- | --- | --- | --- |
| 1 | `feature/leaner-agent-calls-01-size-check` | | | Ready |
| 2 | `feature/leaner-agent-calls-02-plans-and-models` | | | Ready, first |
| 3 | `feature/leaner-agent-calls-03-context` | 1, 2 | | After Phase 2 |
| 4 | `feature/leaner-agent-calls-04-fleet-changes` | 3 | | After Phase 3 |
| 5 | `feature/leaner-agent-calls-05-short-reads` | 1 | | After Phase 1 |
| 6 | `feature/leaner-agent-calls-06-errors` | 1 | | After Phase 1 |
| 7 | `feature/leaner-agent-calls-07-commit-hook` | | | Ready |
| 8 | `feature/leaner-agent-calls-08-runs` | | | Ready |
| 9 | `feature/leaner-agent-calls-09-steps` | 6 | | After Phase 6 |
| 10 | `feature/leaner-agent-calls-10-close-delivered` | Launches plan, Phase 11 | | Waiting |
| 11 | `feature/leaner-agent-calls-11-docs-pages` | | | Ready |
| 12 | None | Release | | After the release |

The integration branch `feature/leaner-agent-calls` started from `feature/low-friction-agent-launches`. Merge that branch in before each phase starts and before each pull request. When it is on `main`, merge `main` instead.

## Review, by the orchestrator

1. Read the report, then the whole diff of a phase that a small model wrote.
2. Compare the sizes in the report with `pnpm --filter @876/projects-mcp check:sizes`.
3. Phases 8, 10 and 11: read each query and each check of rights line by line.
4. Phase 2: try the reader on every account of a machine, and compare it with `agy models`.
5. Merge, and move the phase's Issues.

## Release

1. The launches branch is released first, or together with this one.
2. Back up the database, apply the migrations, deploy the API, then merge to `main` so that the tools rebuild.
3. On each machine: `eight76 accounts list`. Every Antigravity account shows its plan and models.
4. Run the measurement of the research file again.
5. Phase 12.

## Resume

Read the status table and the open pull requests, and go on with the first phase whose needs are met.
