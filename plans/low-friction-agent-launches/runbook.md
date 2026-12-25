# Runbook

## Roles

- **Claude Duet** writes Phases 1 to 12 in its own cloud session, from this folder. It does not use 876 Projects, does not delegate, and does not merge.
- **The orchestrator** reviews and merges each pull request, updates 876 Projects, releases, and writes Phase 13.

## Changes to the Briefs

Claude Duet: after each pull, read this list. When a phase you have started or finished is named with a later date than your work, reread its Brief and add what is new to that phase's branch and pull request.

| Date (UTC) | Phase | Added |
| --- | --- | --- |
| 2026-12-25 00:11 | 1 | Section 6, parent in another project |
| 2026-12-25 00:11 | 2 | Section 1, the board follows a changed parent |
| 2026-12-25 00:11 | 4 | Section 2, allowed fields in errors; section 5, context without an Issue |
| 2026-12-25 00:11 | 7 | Section 5, one notice for one final report |
| 2026-12-25 00:14 | 12 | Section 3, Grok model missing from the bundled data |
| 2026-12-25 00:17 | 4 | Section 6, size and Issue of the context |
| 2026-12-25 00:17 | 5 | Section 2, rights of a launched orchestrator and of the Writer |
| 2026-12-25 00:17 | 6 | Section 2, refused and short-lived launches; section 6, clear answers |
| 2026-12-25 00:17 | 12 | Section 4, database settings of the catalog sync |

## Status

| Phase | Branch | Pull request | Status |
| --- | --- | --- | --- |
| 1 | `feature/low-friction-agent-launches-01-independent-orchestrators` | | Ready |
| 2 | `feature/low-friction-agent-launches-02-harness-and-activity` | | Ready |
| 3 | `feature/low-friction-agent-launches-03-unavailable-876` | | Ready |
| 4 | `feature/low-friction-agent-launches-04-record-calls` | | Ready |
| 5 | `feature/low-friction-agent-launches-05-agent-types` | | After Phase 1 |
| 6 | `feature/low-friction-agent-launches-06-launch-check` | | After Phase 5 |
| 7 | `feature/low-friction-agent-launches-07-end-states` | | After Phase 5 |
| 8 | `feature/low-friction-agent-launches-08-delivery-approval` | | After Phase 5 |
| 9 | `feature/low-friction-agent-launches-09-handover` | | After Phases 7 and 8 |
| 10 | `feature/low-friction-agent-launches-10-batch-runs` | | After Phase 6 |
| 11 | `feature/low-friction-agent-launches-11-plan-import-and-finalize` | | Ready |
| 12 | `feature/low-friction-agent-launches-12-local-checks` | | Ready |
| 13 | None | | After the release |

Every pull request goes into `feature/low-friction-agent-launches`.

## Release, by the orchestrator

1. Merge main into the integration branch, and run the full typecheck and the tests of the changed files on powerhouse.
2. Show the owner the screenshots of Phases 5 and 8.
3. Back up the database, then deploy the API and its migrations from the integration branch. Check that the command line tools in use still work against it.
4. Merge the integration branch to main. The machines rebuild their tools from main. Check both with `eight76 doctor`, and run `eight76 setup` for the OpenCode plugin.
5. Deploy the web app.
6. Do the checks under Verification in `plan.md`.
7. Close pull request 574 as merged through this branch, close the Issues, write Phase 13 and finalize the Run.
