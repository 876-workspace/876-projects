# Recovered worker changes and remaining test failures

## Summary

All 28 changed files in the source checkout are accounted for. Ten were still needed in whole or in
part, one was dropped because it reverses newer behaviour, fourteen were already covered on this
branch and three belong to phases 4 and 5.

The MCP and SDK suites pass in full. The CLI suite has 8 failing tests and the API suite has 2. Nine
of the 10 need edits in files that phases 4 and 5 own. The tenth is outside the Brief's scope. All 10
also fail on `origin/main`. The exact edits are under Follow-up actions. The objective "all four suites pass in full" is therefore not yet met.

Three defects in product code were found and fixed:

- A Brief's dependency notes left out follow-ups written under the current report headings.
- A fast worker could be recorded as lost, without its exit code.
- A launch could answer `queued` with no reason.

The session ran in Claude Code with model Sonnet 5.6.

## Changes

### Delegate CLI and daemon tests (PROJ-1121)

- **Delegate tests.** Cause: `eight76 delegate` now launches through the launch recipe path, and the
  tests still asserted the direct daemon launch. Fix: rewrote the tests from the source checkout,
  kept the newer dry-run test from this branch, restored the four native session binding cases on the
  new path and added a test for the other-machine refusal. The test was wrong.
- **Fast worker recorded as lost (code).** Cause: the daemon attached its exit handler only after it
  had recorded the start, which includes running git. A worker that exited first was judged `lost`
  after two polls. Fix: keep the exit status as soon as the child is tracked. A new test reproduced
  `lost` with no exit code before the fix.
- **Launch answered without a reason (code).** Cause: when the periodic admission round already held
  the new entry, `launch` returned before that round decided. Fix: `launch` waits for the round. A
  new test reproduced `reasonCode: null` before the fix.
- **Tests that failed only on a busy host.** They now wait for the event itself: a signal file, the
  child's exit, a second poll of the output, the dependency lookup or the second command's first
  line. Tests that need two workers at once now set the limit, because the default follows the core
  count.
- **Test isolation.** Cause: test daemons could reach the host's Rex server and count its workers,
  and tests inherited the session's `PROJECTS_*`, `CLAUDE*` and `REX_*` variables. Fix:
  `cli/vitest.config.ts` removes those variables and points Rex at a directory that does not exist.
  Failing tests in `commands.test.ts` and `engine-board.test.ts` then passed with no change to those
  files.

### API delivery tests (PROJ-1135)

- **Dependency notes (code).** Cause: the context service looked for the old `not-done` and `handoff`
  headings only. The two section contracts were merged into "Follow-up actions" in PROJ-723. Fix:
  read the merged contract's heading and its synonyms, and emit one note per matching section. The
  code was wrong. The two failing tests pass without changes to what they expected.
- **Launch recipe route.** Cause: the recipe gained a `warnings` field with a default, and the test
  fixture did not have it. The test was wrong.

### Recovery of uncommitted changes (PROJ-1167)

In every needed row the test was wrong and the code was right.

| Source file | Category | Reason |
| --- | --- | --- |
| `cli/src/charter-block.test.ts` | Needed | The repository self-check expects a block this standalone repository has not had since its first public release. |
| `cli/src/delegation.test.ts` | Needed | Two more `PreToolUse` entries are expected. |
| `cli/src/heavy-socket.test.ts` | Needed | A worker is queued at 90% memory pressure, and the queue message changed. |
| `cli/src/daemon/processes.test.ts` | Needed | The user manager now falls back to `/run/user/<uid>`. |
| `cli/src/guard/guard.test.ts` | Needed | The test bundle must include `@876/projects` and `zod`. |
| `cli/src/daemon/__tests__/fleet-acceptance.live.integration.test.ts` | Needed | An early crash now puts its diagnostic in the recovery report (PROJ-1012). |
| `cli/src/daemon/__tests__/fleet-acceptance.usage.integration.test.ts` | Needed | The fake API must answer the organization's delegation access preference. |
| `cli/src/daemon/__tests__/incident-replay.integration.test.ts` | Needed, partly | Kept the preference fake. Replaced a longer fixed lifetime with a release file and split the second case into test 7b. |
| `cli/src/daemon/engine.test.ts` | Needed | The out-of-memory test waits until the descendant is seen. |
| `cli/src/daemon/delegate-cli.test.ts` | Needed, merged | See PROJ-1121 above. The source copy of the dry-run test was older than the one here. |
| `cli/src/daemon/daemon.integration.test.ts` | Conflicts, dropped | It expects a launch to queue on low memory, which PR #527 made advice only. |
| `cli/src/daemon/commands.test.ts` | Already present | The worker limit it sets is already set here. |
| `cli/src/daemon/offline-launch.test.ts` | Already present | The file passes here without the change. |
| `mcp/src/claim-tools.ts`, `custom-field-tools.ts`, `delegate-tools.ts` | Already present | The fields have equivalent descriptions here. |
| `mcp/src/gateway/summaries.ts`, `schemas.ts` | Already present or obsolete | Every described field that still exists is described here. The other paths belong to an older output shape. |
| `sdk/src/project-directory.ts` | Already present | Equivalent descriptions came with PR #549. |
| `mcp/src/fleet.test.ts`, `usage-tools.test.ts` | Already present | Identical here. |
| `mcp/src/agent-session-tools.test.ts`, `gateway/security.test.ts`, `gateway/session.test.ts`, `operations/registry.test.ts` | Already present, dropped | The MCP suite passes without them. |
| `cli/src/integration/integration.test.ts`, `hook-lineage.test.ts` | Owned by phase 4 | See Follow-up actions. |
| `cli/src/daemon/account-launch-feedback.test.ts` | Owned by phase 5 | See Follow-up actions. |

## Changed files

- `apps/api/src/modules/delivery/delivery.context-service.ts`
- `apps/api/src/modules/delivery/__tests__/delivery.brief-context.test.ts`
- `apps/api/src/modules/delivery/__tests__/delivery.delegations-http.test.ts`
- `cli/src/daemon/engine.ts`
- `cli/src/daemon/engine.test.ts`
- `cli/src/daemon/engine-admission.test.ts`
- `cli/src/daemon/daemon.integration.test.ts`
- `cli/src/daemon/delegations.test.ts`
- `cli/src/daemon/delegate-cli.test.ts`
- `cli/src/daemon/processes.test.ts`
- `cli/src/daemon/__fixtures__/fake-harness/never-connect-sleep.mjs`
- `cli/src/daemon/__tests__/fleet-acceptance.live.integration.test.ts`
- `cli/src/daemon/__tests__/fleet-acceptance.usage.integration.test.ts`
- `cli/src/daemon/__tests__/incident-replay.integration.test.ts`
- `cli/src/heavy-socket.test.ts`
- `cli/src/charter-block.test.ts`
- `cli/src/delegation.test.ts`
- `cli/src/guard/guard.test.ts`
- `cli/vitest.config.ts`
- `plans/agent-and-fleet-defect-repairs/reports/06-uncommitted-worker-changes.md`

## How it works now

- A dependency's follow-ups reach the next Brief under the heading its report used.
- A worker's exit status is kept from the moment the daemon tracks its process.
- `launch` answers only after the entry has been evaluated.
- CLI tests run without the caller's session variables and without the host's Rex server.

## Verification

| Check | Result | Observation |
| --- | --- | --- |
| CLI full suite before changes, session variables removed | Failed | 78 failed, 2432 passed, 1 skipped, 19 files. |
| CLI full suite on an export of `origin/main` (817c15379) | Failed | 81 failed, 2383 passed, 1 skipped, 19 files. |
| CLI full suite after changes | Failed | 8 failed, 2495 passed, 1 skipped, 4 files. All 8 are in phase 4 or 5 files. |
| MCP full suite | Passed | 1291 passed in 131 files. |
| SDK full suite | Passed | 2947 passed in 276 files. |
| API full suite after changes | Failed | 7768 passed, 2 failed, 467 skipped. |
| The 4 API files that failed before changes, on `origin/main` | Failed | 6 failed, 47 passed. Both remaining failures also happen there. |
| 5 busy-host daemon files and incident replay, three rounds pinned to 2 loaded cores | Passed | 145 of 145 in each round, on the final code. |
| `delegations.test.ts`, three runs unpinned | Passed | 60 of 60 each time. |
| `delegations.test.ts`, three runs pinned to 2 loaded cores | Failed in 2 of 3 | Daemon calls passed the client's 2 second limit, and one test passed its 20 second limit. |
| Typecheck of the SDK, MCP and API packages | Passed | Exit 0. |
| Typecheck of the CLI package after the last code change | Passed | Exit 0. |
| `pnpm check:architecture` | Passed | Exit 0. |
| `pnpm check:database` | Passed | 200 known violations, all in the baseline. |
| ESLint on changed files | Passed | No errors. The warnings are on lines this work did not change. |
| Prettier on changed files | Partly | Files that were formatted before are still formatted. Others already failed the check and were left. |
| 876 documentation check | Not run | The call was refused: the project is outside this session's scope. |

The first CLI run inherited this session's variables, including its delegation token and the service
address. It had 87 failures. The figures above come from runs with those variables removed.

The `origin/main` runs used an export of that commit with this checkout's installed dependencies.

## Follow-up actions

Phase 4:

- `cli/src/integration/integration.test.ts`: apply the source checkout's changes. Mock
  `@876/projects/agent-lineage` so that `findHarnessPid` resolves to `null`, and add
  `identityNativeRef` to the expected update calls. Keep the `unplanned: true` that phase 4 adds.
- `cli/src/integration/hook-lineage.test.ts`: add `executionStatus: 'running',` after
  `state: 'active',` in the recovery report session fixture. With both edits, 108 of 108 passed in
  temporary copies.
- `apps/api/src/modules/delivery/delivery.execution-sweep.test.ts`: add `retiredAt: null` to the
  expected `findMachines` filter. The file then passed, 10 of 10, in a temporary copy.

Phase 5:

- `cli/src/daemon/account-launch-feedback.test.ts`: change the expression to
  `/agy1[\s\S]*neon\/rolling: available, 20% used[\s\S]*agy2/`.
- `cli/src/daemon/usage-preflight-command.test.ts`: import `installScope` from
  `./account-refusal.js`, compute `installScope(undefined, 'agy', { HOME: home }, home)` and pass it
  as `bucket` in both the health scope key and the suspended route. Refusals are now held per
  install. Both phase 5 files passed with these edits in temporary copies.

Orchestrator:

- `module-boundaries.test.ts` still reports the three imports listed in the phase 10 report.

Worth separate work:

- `commandDelegateInner` in `cli/src/cli.ts` still holds the direct daemon launch after its dry-run
  return. Nothing reaches it.
- The launch path parses `--wait`, `--timeout`, `--max-wait`, `--confirm-timeout` and `--install` and
  never reads them. The CLI README still documents `--wait` and `--install`.

## Deviations and known limitations

- `cli/src/daemon/engine.ts` and `delivery.context-service.ts` changed in addition to tests.
- `delegate-cli.test.ts` went from 43 tests to 29. The removed tests covered the unreachable daemon
  launch: launch confirmation, the daemon requirement for `--after`, printing the native command,
  remote dispatch and placement, and the warning about unrecorded `--after` dependencies.
- `charter-block.test.ts` no longer checks this repository's own `AGENTS.md`.
- In `engine-admission.test.ts`, the slow tick test no longer requires the unrelated launch to take
  under one second. It now requires the launch to finish while the slow tick is still held, which is
  the behaviour the limit stood for.
- The live fleet acceptance test now expects the crash diagnostic in the recovery report. The
  redaction removes secrets, so other private content in an error line can remain.
- 876 Projects refused both `execution.report` and ending the session, because the delegation
  credential was no longer valid. This file is the only copy of the report, and the session and its
  task list are still open there.
- `delegations.test.ts` is not one of the five busy-host files named in the Brief. Under the
  artificial load it can still pass the daemon client's time limits. Raising a limit would not be a
  repair, so it was left.
