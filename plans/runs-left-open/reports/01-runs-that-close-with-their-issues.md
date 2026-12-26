# Runs that close with their Issues

Result: implemented, uncommitted. It continues the changes left by the first attempt.

## What changed

- `delivery.run-auto-close.ts` decides by D01 whether a Run may close, moves it to `verifying` when the result is `completed`, and closes it through `completeRun` as the server.
- It runs after an Issue closes (status change, bulk change, duplicate marking, merged pull request, Run finalize, plan reconcile, Run completion, lifecycle retry) and after sessions end (session end and sweeps, Execution update and report, machine heartbeat, runtime update, cancel).
- The Issue answer carries `closedRuns` in the API, SDK and MCP text.
- `run.complete` admits an orchestrator off the Run, of the same person or of an organization admin, once no session of the Run is queued or running. The delivery event names that session.
- `POST /delivery/runs/close-finished` and `eight76 runs close-finished [--dry-run] [--limit <n>]` apply the rule to the open Runs, page by page. Only an organization admin or a plain service credential may call it.

## Behaviour to know

- The person asking is the one the request names, else the creator of the calling session's Run. No session records its own person, so a request that names nobody, from a session on a shared Run, is judged as that Run's creator.
- As for a Run's own root, `completed` needs the Run in `verifying`. An orchestrator off an `implementing` Run moves it with `run.update` first.
- A delegated credential stays limited to its own Run.
- A request that names a session and passes another Execution as `finalizingExecutionId` is now refused. The API accepted it before.
- Moving Issues by editing the workflow states does not trigger a close. The command picks those Runs up.

## Verification

| Check | Result |
| --- | --- |
| Type checks: API, SDK, CLI, MCP | Passed |
| API unit tests: delivery, issues, agent-sessions, development-links, http | 2472 passed, 233 skipped |
| Database tests: new auto-close file, finalization, agent-sessions | 65 passed |
| Full delivery database suite, private Postgres 18 on port 55438 | 368 passed, 19 failed. The same 19 fail on an untouched copy of HEAD |
| MCP tests | 1124 passed |
| SDK tests | 2080 passed |
| CLI tests | 9 failed, in `session-updates`, `daemon/commands`, `daemon/engine`, `hook-lineage`, `integration` and `incident-replay`. All but `incident-replay` also fail on HEAD; it passed when run again, with the new command's test (17 passed) |
| ESLint on changed files | No errors |
| `docs.check` | Not run: the call failed without a project, then timed out twice |
| `close-finished` over HTTP or against real data | Not run. Its permission gate has no test |

## Left

- Review and commit.
- After release, run `eight76 runs close-finished --dry-run`, read the list, then run it without the flag.
