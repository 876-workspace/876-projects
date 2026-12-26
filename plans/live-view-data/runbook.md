# Runbook

## Roles

- **Fleet workers** write Phases 1 to 6: Claude Sonnet at high effort and Codex GPT 6.2 Sol at high effort. The owner chose this on 2026-12-26 in place of Claude Duet. Workers edit and report. They do not commit, merge or deploy.
- **The orchestrator** reviews, commits and merges each pull request into `feature/live-view-data`, keeps that branch current with its base, updates 876 Projects, releases, and writes Phase 7.

## Status

| Phase | Branch | Needs | Who | Pull request | Status |
| --- | --- | --- | --- | --- | --- |
| 1 | `feature/live-view-data-01-todo-progress` | | Sonnet | #662 | Merged |
| 2 | `feature/live-view-data-02-record-contract` | | Sonnet | #661 | Merged |
| 3 | `feature/live-view-data-03-record-requests` | 2 | Sonnet | #666 | Merged |
| 4 | `feature/live-view-data-04-changes` | 3 | Sonnet | #668 | Merged |
| 5 | `feature/live-view-data-05-command-line-and-mcp` | 3, 4 | Sonnet | #665 | Merged |
| 6 | `feature/live-view-data-06-browser-and-home` | 4, 5 | Sonnet | #664 | Merged |
| 8 | `feature/live-view-data-08-home-refresh` | | Sonnet | #663 | Merged |
| 10 | `feature/live-view-data-10-old-view-removal` | 3 to 6 | Sonnet | #670 | Merged |
| 9 | `feature/live-view-data-09-home-snapshot` | | Sonnet | | In progress |
| 11 | `feature/live-view-data-11-sub-agent-sessions` | | Sonnet | #671 | Merged |
| 7 | None | All, released | The orchestrator | | After the release |

Every pull request goes into `feature/live-view-data`. Phases 5 and 6 can be written without each other, but Phase 5 renames a type that Phase 6 uses, so Phase 6 comes second.

## While the phases are written, by the orchestrator

1. Main contains the launch and shorter-call branches since 2026-12-25. Merge main into `feature/live-view-data` whenever it moves.
2. Run the database tests of Phases 3 and 4 on powerhouse if a report says "Not run".
3. After Phase 4, remove the old route, `sdk/src/live-view.ts` and `agentSessions.live`, rename `LiveAgentRecord` to `LiveAgent`, and make the API use `sdk/src/live-order.ts`.
4. Read the diff of Phases 3 and 4 for access first: every count, filter, expanded record and `deleted` entry.
5. After each merge, set the phase's Issue to Done, import the plan again, and update the table above.

## Release, by the orchestrator

1. The launch branch is already released. Agree the release with the usage accounting orchestrator first.
2. Run the full typecheck and the changed tests on powerhouse.
3. Deploy the API. There is no migration.
4. Merge to main. The machines rebuild their tools from main. Until a machine has done that, its `eight76 live` fails with "not found"; nothing else reads the removed route.
5. Deploy the web app, in the same release.
6. On both machines run `eight76 live`, `eight76 live <id>` and `eight76 live <id> --json`, and read `session.live` over MCP.
7. Open Home and the network panel for three minutes: only `/api/agent-sessions` repeats.
8. Write Phase 7, close the Issues and finalize the Run.
