# Runbook

## Roles

- **Claude Duet** writes Phases 1 to 6 in its own cloud session, from this folder. It works from Git alone, does not use 876 Projects, does not delegate, and does not merge or deploy.
- **The orchestrator** reviews and merges each pull request into `feature/live-view-data`, keeps that branch current with its base, updates 876 Projects, releases, and writes Phase 7.

The prompt for Claude Duet is `duet-prompt.txt`.

## Status

| Phase | Branch | Needs | Who | Pull request | Status |
| --- | --- | --- | --- | --- | --- |
| 1 | `feature/live-view-data-01-todo-progress` | | Claude Duet | | Ready |
| 2 | `feature/live-view-data-02-record-contract` | | Claude Duet | | Ready |
| 3 | `feature/live-view-data-03-record-requests` | 2 | Claude Duet | | After Phase 2 |
| 4 | `feature/live-view-data-04-changes` | 3 | Claude Duet | | After Phase 3 |
| 5 | `feature/live-view-data-05-command-line-and-mcp` | 3, 4 | Claude Duet | | After Phase 4 |
| 6 | `feature/live-view-data-06-browser-and-home` | 4, 5 | Claude Duet | | After Phase 5 |
| 7 | None | All, released | The orchestrator | | After the release |

Every pull request goes into `feature/live-view-data`. Phases 5 and 6 can be written without each other, but Phase 5 renames a type that Phase 6 uses, so Phase 6 comes second.

## While the phases are written, by the orchestrator

1. `feature/live-view-data` starts from `feature/low-friction-agent-launches`, which is not on main. Merge that branch, `feature/leaner-agent-calls` once it is in it, and main into `feature/live-view-data` whenever they move. Main already changed `agent-sessions/index.ts` and the Home test.
2. Run the database tests of Phases 3 and 4 on powerhouse if a report says "Not run".
3. Read the diff of Phases 3 and 4 for access first: every count, filter, expanded record and `deleted` entry.
4. After each merge, set the phase's Issue to Done, import the plan again, and update the table above.

## Release, by the orchestrator

1. Release only after or together with `feature/low-friction-agent-launches`.
2. Run the full typecheck and the changed tests on powerhouse.
3. Deploy the API. There is no migration.
4. Merge to main. The machines rebuild their tools from main. Until a machine has done that, its `eight76 live` fails with "not found"; nothing else reads the removed route.
5. Deploy the web app, in the same release.
6. On both machines run `eight76 live`, `eight76 live <id>` and `eight76 live <id> --json`, and read `session.live` over MCP.
7. Open Home and the network panel for three minutes: only `/api/agent-sessions` repeats.
8. Write Phase 7, close the Issues and finalize the Run.
