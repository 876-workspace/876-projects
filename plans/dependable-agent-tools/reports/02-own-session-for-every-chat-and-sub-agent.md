# Own session for every chat and sub-agent

Issues: PROJ-1543, PROJ-1542, PROJ-1536

## Summary

The tools of a chat act as the session of that chat, also when many chats share one `claude remote-control` server. A sub-agent that starts with its own Issue is shown on that Issue and claims it, under its parent.

## Cause

As the Brief says. The native installer names the process after its version, so the walk up the process tree passed the chat and took the server. Two walks with different rules made it possible: one skipped the server, the other returned it. In the API a start with a parent took Run and Issue of the parent and dropped the rest.

## Changes

- `sdk/src/agent-lineage.ts`: `matchHarnessProcess` knows the native installer by its path, `isSharedHost` knows the server, and `findHarnessProcess` is the only walk. A server ends the walk, so nothing above it is taken either. `readPidEntry` ignores and removes an entry of a server.
- `mcp`: `findHarnessAncestor` and the binding at start use that walk. After `/clear`, the session comes from the conversation in the chat's own entry.
- `cli/src/daemon/observer.ts`: uses the same two functions, so the chats of the native installer now appear. `hook-run.ts` needed no change.
- API `start` with a parent: see the next part. `moveInProcessSubagents` leaves a child with its own Issue alone. `update` accepts the Issue the session is already on.
- `apps/api/src/modules/issues/issues.repository.ts` (outside the Scope): closing an Issue lists the sessions still running on it. It now goes by the Issue of the session itself.
- `.changeset/own-chat-sessions.md`.

After the review of the pull request:

- `resolveAncestorEntry` stops at a server too. A chat under a server that was started inside another chat no longer gets the session of that outer chat.
- A command line that cannot be read is told apart from an empty one. A process that could be Claude Code then gives no session, in both walks and in `readPidEntry`, and its entry stays for a later read. That covers a process named `claude`, after a version, or after an interpreter such as `node`.

## Own decisions

- **Issue of a child.** The live view, the session tree and the claims already prefer `Execution.assignedIssueId`, so a child stays in the Run of its parent and carries its Issue there.
- **Issue in another Project.** There the child joins the Run of its Issue. Sessions are shown by the Project of their Run, so otherwise readers of the parent's Project would see an Issue they may not open.
- **Parent in a closed Project.** The caller must be able to write there too. Without this, naming an Issue elsewhere passed the check of rights (finding 2).
- **Child of a child.** Without an Issue of its own it takes that of its parent. Under a Brief worker it stays as today.
- **The word `rc`.** It counts as the subcommand only when flags and their values stand before it, because a prompt can hold it.
- **The desktop app** (`Claude` on macOS) is not Claude Code.

## Checks

| Check | Result |
| --- | --- |
| New tests on the old code | fail as expected: sdk 9, mcp 3, cli 1, database 4, access matrix 1 |
| `sdk`, all tests | 2163 pass |
| `mcp`, all tests, with `gateway/session.test.ts` and `security.test.ts` | 1196 pass, 3 expected failures |
| `cli`, all tests | 2908 pass, 6 fail, 1 skipped. Three ran into the 5 second limit under load and pass alone. Three depend on the git settings of the machine (finding 9) and also fail without this change |
| `apps/api`: agent sessions, claims, issues | 794 pass |
| `apps/api`: delivery, http, handoffs | 1755 pass |
| Database tests of agent sessions and claims, PostgreSQL 16 | 57 pass, 2 fail. The same 2 fail without this change (finding 8) |
| Project access matrix, PostgreSQL 16 | 9 pass |
| Typecheck of sdk, mcp, cli, api | pass |

## Not run

- By this task, a real remote-control server with two chats. The review says it tried the walk on one and each chat was found as itself. The process trees in the tests are those of the Brief, for Linux and macOS.
- The full API suite: stopped after 10 minutes before it gave a result. The other database suites were not started.
- PostgreSQL 18, which CI uses. The CI job `verify` fails on the plan branch too, on the column type of `ReminderOffset.retryAt`, which this change does not touch.

## Known limitations

- An old entry of a server goes away the next time something reads it, usually the next hook of any chat below it.
- The Run that a child opens in another Project stays open when the child ends, as with a Brief of another Run.
- A session that already exists under its parent keeps its Issue when it is started again with another one.
