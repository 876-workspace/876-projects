# Runbook

## Roles

- **Claude Duet** writes Phases 1 to 12 in its own cloud session, from this folder. It does not use 876 Projects, does not delegate, and does not merge.
- **Local workers** write Phases 14 to 19, each in its own worktree. They do not commit.
- **The orchestrator** reviews and merges each pull request, updates 876 Projects, releases, and writes Phase 13.

## Changes to the Briefs

Claude Duet: the Briefs of Phases 1 to 12 are as they were first written. Phases 14 to 19 belong to local workers, not to you. Their fixes arrive in `feature/low-friction-agent-launches`, so merge that branch into yours before each pull request, and keep them.

## Status

| Phase | Branch | Pull request | Status |
| --- | --- | --- | --- |
| 1 | `feature/low-friction-agent-launches-01-independent-orchestrators` | 595 | Merged |
| 2 | `feature/low-friction-agent-launches-02-harness-and-activity` | 599 | Merged |
| 3 | `feature/low-friction-agent-launches-03-unavailable-876` | 601 | Merged |
| 4 | `feature/low-friction-agent-launches-04-record-calls` | 604 | Merged |
| 5 | `feature/low-friction-agent-launches-05-agent-types` | 610 | In review |
| 6 | `feature/low-friction-agent-launches-06-launch-check` | | After Phase 5 |
| 7 | `feature/low-friction-agent-launches-07-end-states` | | After Phase 5 |
| 8 | `feature/low-friction-agent-launches-08-delivery-approval` | | After Phase 5 |
| 9 | `feature/low-friction-agent-launches-09-handover` | | After Phases 7 and 8 |
| 10 | `feature/low-friction-agent-launches-10-batch-runs` | | After Phase 6 |
| 11 | `feature/low-friction-agent-launches-11-plan-import-and-finalize` | | Ready |
| 12 | `feature/low-friction-agent-launches-12-local-checks` | | Ready |
| 13 | None | | After the release |
| 14 | `feature/low-friction-agent-launches-14-context-and-reports` | with Phase 20 | Merged |
| 15 | `feature/low-friction-agent-launches-15-launch-answers` | with Phase 20 | Merged |
| 16 | `feature/low-friction-agent-launches-16-moved-sessions` | with Phase 20 | Merged |
| 17 | `feature/low-friction-agent-launches-17-old-fixes` | 597 | Merged |
| 18 | `feature/low-friction-agent-launches-18-mcp-operations` | 593 | Merged |
| 19 | `feature/low-friction-agent-launches-19-run-states` | 598 | Merged |
| 20 | `feature/low-friction-agent-launches-20-local-phases` | | In review |

Every pull request goes into `feature/low-friction-agent-launches`.

## Release, by the orchestrator

1. Merge main into the integration branch, and run the full typecheck and the tests of the changed files on powerhouse.
2. Show the owner the screenshots of Phases 5 and 8.
3. Back up the database, then deploy the API and its migrations from the integration branch. Check that the command line tools in use still work against it.
4. Merge the integration branch to main. The machines rebuild their tools from main. Check both with `eight76 doctor`, and run `eight76 setup` for the OpenCode plugin.
5. Deploy the web app.
6. Do the checks under Verification in `plan.md`.
7. Close pull request 574 as merged through this branch, close the Issues, write Phase 13 and finalize the Run.
