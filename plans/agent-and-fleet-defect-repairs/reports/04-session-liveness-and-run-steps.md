# Keep working sessions alive and show real step progress

## Summary

All five requirements are done. A session that calls 876 stays open, a session
ended only as lost reopens when it calls again, and a Run step now moves to
running and completed with its work. The work is not committed.

An earlier worker had done requirements 1 to 4 in the commit on this branch.
They were reviewed and kept, with one module boundary break fixed. Requirement 5
had not been started.

Five API tests and six CLI hook tests fail. None of them comes from this work:
they fail in the same way on `origin/main` or on the integration branch.

## Changes

### PROJ-1162: Working orchestrator session ended as lost

- Cause: reads and writes through 876 did not move the session's activity time,
  so the orphan rules ended a session that was still working. The connection
  could also stay bound to an earlier session and then could not end the newer
  one.
- Fix (earlier worker): every authorized call that names a session or carries a
  worker token counts as activity, written at most once a minute. A session
  ended only as lost reopens when it calls again, unless its Run closed, its
  parent ended on purpose or it filed a final report. After a resume, restart or
  compaction the hook binds to the newest open session of the conversation. A
  caller may end another session of its own native session, and nobody else's.
- Fix (this attempt): the new activity writer is imported through a runtime
  service, because two modules imported the runtime repository directly and the
  module boundary test forbids that.

### PROJ-1110: Orchestrator session bound to another orchestrator's Issue

- Cause: a session started by a hook from a todo list, and a parent nobody had
  registered, could be placed on an Issue that was not theirs.
- Fix (earlier worker): hook starts name no Issue, and an unknown parent starts
  on the standing Issue.
- Reviewed: the fleet board already shows "no Issue yet" for a session on the
  standing Issue. No path was found that takes an Issue from the most recent
  claim on a machine.

### PROJ-1084: Run steps stay planned

- Cause: only a Brief reaching a final state moved a step. Starting a worker,
  opening a pull request, closing the phase Issue and accepting a worker's
  result all left it unchanged.
- Fix: all changes go through the existing status cascade, which now has one
  step writer.
  - A starting worker moves its Brief's step from planned or ready to running.
  - An opened pull request linked to a phase Issue does the same. A link that
    only relates to the Issue is ignored.
  - A step is completed when every Issue of its phase is Done. This runs inside
    the Issue's own transaction, so it covers every way an Issue closes.
  - Accepting a worker's result now completes the step as well as the Brief.

### Decisions made during the work

- There is no in-review step status, so an opened pull request uses running, the
  nearest existing one. No status was added.
- Held, blocked, completed and canceled steps are not moved to running. A hold or
  a block is set on purpose.
- A phase with several Issues completes its step only when all of them are Done,
  the same rule Run finalize uses to close Briefs.

## Changed files

Changed by this attempt:

- `apps/api/src/modules/delivery/delivery.status-cascade.ts`
- `apps/api/src/modules/delivery/delivery.execution-service.ts`
- `apps/api/src/modules/delivery/delivery.delegation-service.ts` (formatting only)
- `apps/api/src/modules/development-links/development-links.webhook.ts`
- `apps/api/src/modules/issues/issues.service.ts`
- `apps/api/src/modules/agent-sessions/agent-session.repository.ts`
- `apps/api/src/modules/runtime/runtime.activity.service.ts` (new)
- `apps/api/src/modules/delivery/__tests__/delivery.step-progress.test.ts` (new)
- `apps/api/src/modules/delivery/__tests__/delivery.test.ts`
- `apps/api/src/modules/issues/__tests__/issue-transitions.test.ts`
- `apps/api/src/modules/issues/__tests__/issues.test.ts`
- `apps/api/src/modules/issues/__tests__/issues.auto-assignee.test.ts`
- `apps/api/src/workers/__tests__/development-automation.test.ts`
- `apps/api/src/modules/agent-sessions/agent-session.liveness.test.ts`
  (formatting and a lint comment)
- `apps/api/src/modules/agent-sessions/agent-session.service.test.ts`
  (formatting only)

Four existing Issue and automation tests run the real Issue service on a mocked
database client, which has no phase tables. Their mocks were extended. No
assertion was removed or weakened.

## Verification

| Check | Command | Result |
| --- | --- | --- |
| New step tests before the fix | `vitest run delivery.step-progress.test.ts` | observed: 16 failed, 6 passed |
| Acceptance step test before the fix | `vitest run delivery.test.ts -t "acceptance completes"` | observed: 1 failed |
| Whole API suite | `pnpm --filter @876/projects-api exec vitest run` | observed: 7809 passed, 5 failed, 467 skipped |
| MCP session tools | `pnpm --filter @876/projects-mcp exec vitest run src/agent-session-tools.test.ts` | observed: 42 passed |
| CLI hook tests, clean environment | `pnpm --filter @876/agent-runtime exec vitest run src/integration` | observed: 208 passed, 6 failed |
| Typechecks of sdk, api, mcp and cli | `pnpm --filter <package> typecheck` | observed: all four pass |
| Lint of changed files | `eslint` on the changed files | observed: one error in `development-automation.test.ts` line 78, present before this work; nine unused-variable warnings |
| Module tests on `origin/main` | the three delivery files below, in a scratch copy | observed: the same four tests fail |
| CLI hook tests on `origin/main` and on the integration branch | `vitest run src/integration`, in scratch copies | observed: the same six tests fail |

Failing API tests:

- `delivery.brief-context.test.ts` (two tests),
  `delivery.delegations-http.test.ts` and
  `delivery.execution-sweep.test.ts` (one each) fail on `origin/main`.
- `module-boundaries.test.ts` lists `agent-session.service.ts`,
  `delivery.machine-service.ts` and `issue-claim.uncommitted.ts`. The same three
  imports are on the integration branch. On `origin/main` the test also fails,
  with a different list.

Three more CLI tests fail only when the tests inherit this worker's `PROJECTS_*`
and harness environment variables. They pass with a clean environment.

## Deviations

- The API suite was run whole rather than file by file, because the Issue
  service change reaches many modules.
- Scratch copies of `origin/main` and the integration branch were made under
  `/tmp` to compare failures, and removed afterwards.
- Files that were not formatted before this work were not reformatted.

## Known limitations

- A pull request moves a step only when it is linked to a phase Issue. A pull
  request with no Issue link relies on the worker start to move the step.
- An Issue that was already Done when its phase was imported does not complete
  the step.
- Reopening a phase Issue does not reopen a completed step.
- MCP allows ending any other session of the caller's own native session, not
  only an earlier one.
- A worker marked lost can use its delegation token again when it calls, which
  is how requirement 2 works for workers.

## Documentation

`docs.check` ran on the changed source files. Still open for the orchestrator:

- Overview pages for `apps/api`, `cli` and `mcp`. These are contract
  requirements, so a no-impact reason is refused.
- Module pages for the Projects API and Projects MCP. The Run holds an earlier
  no-impact reason for MCP that mentions only parameter descriptions; it does not
  describe this change, which lets a caller end its own earlier session.

The sign-in and connection requirements were resolved with no-impact reasons.
