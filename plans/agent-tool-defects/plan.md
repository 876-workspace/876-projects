# Twenty small defects of the agent tools

Base: `main`
Plan Issue: PROJ-1509

## Summary

Twenty separate defects of the API, the MCP server, the SDK and `eight76`. Each has its own Issue, Brief and commit. Three workers run side by side, each in its own part of the code.

## Phases

| Phase | Name | Issue | Needs | Brief |
| --- | --- | --- | --- | --- |
| 1 | Key ranges in the Issues line of a pull request | PROJ-1498 | none | briefs/01-key-ranges-in-the-issues-line.md |
| 2 | Issue search with several words | PROJ-1489 | none | briefs/02-issue-search-with-several-words.md |
| 3 | Goal of another project in the answer | PROJ-1477 | none | briefs/03-goal-of-another-project.md |
| 4 | Reason in the refusal of a plan | PROJ-1458 | none | briefs/04-reason-in-a-refused-plan.md |
| 5 | Durations in hours in Issue filters | PROJ-1478 | none | briefs/05-durations-in-hours.md |
| 6 | Key as a field of an Issue | PROJ-1488 | none | briefs/06-key-as-a-field-of-an-issue.md |
| 7 | Issue types in the help for creating an Issue | PROJ-1476 | none | briefs/07-issue-types-in-the-help.md |
| 8 | Dry run of a new Issue | PROJ-1475 | none | briefs/08-dry-run-of-a-new-issue.md |
| 8a | API check of a new Issue | PROJ-1475 | none | briefs/08a-api-check-of-a-new-issue.md |
| 9 | Workers named in the refusal to end a session | PROJ-1470 | none | briefs/09-workers-named-in-the-refusal-to-end.md |
| 10 | New session after an ended one | PROJ-1479 | none | briefs/10-new-session-after-an-ended-one.md |
| 11 | Account state with a fresh reading | PROJ-1480 | none | briefs/11-account-state-with-a-fresh-reading.md |
| 12 | Name of a new orchestrator | PROJ-1468 | none | briefs/12-name-of-a-new-orchestrator.md |
| 13 | Limits and refs in tool calls | PROJ-1464 | none | briefs/13-limits-and-refs-in-tool-calls.md |
| 14 | Current entry in the to-do reminder | PROJ-1449 | none | briefs/14-current-entry-in-the-to-do-reminder.md |
| 15 | Codex home without the 876 server | PROJ-1501 | none | briefs/15-codex-home-without-the-876-server.md |
| 16 | Daemon restart with an installed service | PROJ-1430 | none | briefs/16-daemon-restart-with-an-installed-service.md |
| 17 | Memory of the SDK typecheck | PROJ-1412 | none | briefs/17-memory-of-the-sdk-typecheck.md |
| 18 | Inactivity test of eight76 wait | PROJ-1188 | none | briefs/18-inactivity-test-on-a-fast-machine.md |
| 19 | Session tests under load | PROJ-1216 | none | briefs/19-session-tests-under-load.md |

Phase 14 repairs PROJ-1449 and PROJ-1494, which have one cause.

## Order

| Lane | Phases | Part of the code |
| --- | --- | --- |
| API | 1 to 4, after PROJ-1508 | `apps/api` |
| Tools | 5 to 13 | `mcp`, `sdk` |
| Command line | 14 to 19 | `cli`, tests |

## Verification

The orchestrator reads every diff, runs the changed tests again and the typechecks once for each lane. The release waits for the owner.
