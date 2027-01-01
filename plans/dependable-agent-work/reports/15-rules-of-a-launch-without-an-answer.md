# Rules of a launch without an answer

Phase 15, D02. Issues: PROJ-1624, PROJ-1625.

## Summary

A rule that names a model family still holds when the catalog or Projects does not answer. An unknown family is its own answer, and the launch is refused. A rule that names the model itself still decides. An offline launch uses the rules and the families this machine last read, when they are at most 7 days old, and refuses when it has none.

## Cause

Both faults are as the Brief says.

- `selectorMatches` returns false when a rule names a family and `modelFamily` is null. `checkModelPolicy` then answered yes, so a denied family passed.
- `launchOffline` called `resolveLaunchTarget` with no rules and no families, and said nothing about that.

## Changes

- `checkModelPolicy` answers `family-unknown`, with the rule, when a rule names a family, the rest of that rule fits, and the family is not known. A fully matching deny still comes first. An allow entry that names this model, and does not itself depend on an unknown family, is a yes. A size limit is part of that check only when the Brief size is known. `selectorMatches` is unchanged, so a missing family still does not match.
- The daemon and the recipe path look a family up by the name without an effort suffix (`modelNameWithoutEffort`). The lookup tries three times, half a second apart, three seconds each. A failed lookup is not stored. A catalog row with no family is stored, and the refusal names the rule. No row, an empty body, or a thrown error is a failed lookup.
- Each successful rules read on `startDelegation` and on the recipe path is kept at `~/.876/cache/delegation-rules/<org>/<project>.json`, mode 0600. An offline launch uses that file when it is at most 7 days old, checks the model by it, and warns with the age. No file, a broken file, a file older than 7 days, another organization, or another Project is a refusal, and the message says which. A partial file is not read as empty rules.
- Saved families in `~/.876/cache/model-families.json` serve an offline launch the same way: 7 days, owner-only, a broken or foreign file is none.
- The API refuses a named model whose family rule cannot be applied. A resolved model with no family is `projects/model-not-allowed` (403) and names the rule. No resolved model is `projects/launch-rules-unavailable` (503). The notice for a worker that is already running names the rule and says the child was not stopped.

## Callers of checkModelPolicy

| Caller                                                        | An unknown family                                                                                                                                                                                                                |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sdk/src/delegation-policy.ts`                                | The verdict `family-unknown`. It is not `ok`.                                                                                                                                                                                    |
| `cli/src/daemon/launch-target.ts` `allowed`                   | The route is skipped. If every route is blocked by a failed lookup, the launch throws `launch-rules-unavailable`. If the catalog knows the model and it has no family, the launch throws `route-unavailable` and names the rule. |
| `delivery.managed-delegation-service.ts` `createDelegation`   | Does not create the delegation. No family on a resolved model is 403 and names the rule. No resolved model is 503.                                                                                                               |
| `delivery.notice-service.ts` `producePolicyModelDeniedNotice` | Writes the notice. The summary names the rule and says the child was not stopped. It does not say that no worker was started.                                                                                                    |

No other caller. Grep of `checkModelPolicy(` is those four.

## Own decisions

- The temporary refusal reuses `launch-rules-unavailable`, which the daemon already maps to `unauthorized`. The named "catalog has no family" refusal reuses `route-unavailable` and `projects/model-not-allowed`, with the message replaced. No new error code.
- The recipe path still does not check a named model a second time. The API did. Both paths share the suffix strip and the retry inside `resolveLaunchWithSdk` for a route chosen on the daemon.
- `run-command` offline passes the Project from the connect session when it has one, and otherwise the only saved Project of the organization. It passes the size of the Brief when the Brief was read before Projects stopped answering. Otherwise the size limits are not checked, and a warning says so. Inventing a size would apply the wrong limit.
- The automatic fallback saves the rules it reads, as the other launch paths do.

## Acceptance

| Criterion                                                                                   | State                                                              |
| ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| A denied family whose lookup fails is refused as temporary                                  | Met. Daemon code `launch-rules-unavailable`. API 503.              |
| A denied family, and the catalog knows the model has none, is refused and the rule is named | Met. Daemon `route-unavailable`. API 403.                          |
| An exact model allow starts while the family is unknown                                     | Met, daemon and API.                                               |
| No family rule, and the lookup fails, starts. The catalog is not asked.                     | Met.                                                               |
| An effort suffix of a denied family is refused, looked up without the suffix                | Met.                                                               |
| Offline, yesterday's rules deny the model                                                   | Refused. A saved family applies a family deny the same way.        |
| Offline, yesterday's rules allow it                                                         | Starts. The warning says `saved 1 day ago`.                        |
| Offline: no file, broken file, 8-day file, another organization's file                      | Each refused, and the message says which.                          |
| No caller treats an unknown family as a yes                                                 | Met. Callers are listed above.                                     |
| An offline launch that was possible with known rules is still possible                      | Met. Existing offline tests start once allowing rules are on disk. |

## Checks

| Command                                                                                                                                                                  | Result                                                                                                                                                                                                                                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cd sdk && pnpm exec vitest run src/delegation-policy.test.ts`                                                                                                           | Pass. 6 tests. Observed.                                                                                                                                                                                                                                                          |
| `cd cli && pnpm exec vitest run src/model-catalog.test.ts src/daemon/launch-target.test.ts src/daemon/offline-launch.test.ts`                                            | Launch target 25 pass. Offline 27 pass. Model catalog 24 pass, 1 fail: `passes a retired id through with one warning` timed out at 5000ms. The same test alone timed out again. Observed. Not this change: a retired id is not launchable, so the test probes the machine's tool. |
| `cd cli && pnpm exec vitest run src/daemon/launch-target.test.ts`                                                                                                        | Pass. 25 tests, after the type fix. Observed.                                                                                                                                                                                                                                     |
| `cd apps/api && pnpm generate`                                                                                                                                           | Pass. Prisma client was missing in this worktree, so the managed-delegation suite could not load. Observed.                                                                                                                                                                       |
| `cd apps/api && pnpm exec vitest run src/modules/delivery/__tests__/delivery.managed-delegation-service.test.ts src/modules/delivery/__tests__/delivery.notices.test.ts` | Pass. 41 and 22 tests. Observed. The suite logs `handoff_settlement_failed` and still passes.                                                                                                                                                                                     |
| `cd sdk && pnpm typecheck`                                                                                                                                               | Pass. Observed.                                                                                                                                                                                                                                                                   |
| `cd cli && pnpm typecheck`                                                                                                                                               | Pass, after `ModelSelector` was imported from preferences. The first run failed on that import and on the new test mocks. Observed.                                                                                                                                               |
| `cd mcp && pnpm typecheck`                                                                                                                                               | Pass, after the same import fix. The first run failed on it. Observed.                                                                                                                                                                                                            |
| `cd apps/api && pnpm typecheck`                                                                                                                                          | Not a type error. `tsc` aborted, JavaScript heap out of memory, exit 134. Observed.                                                                                                                                                                                               |
| `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 pnpm exec tsc --noEmit`                                                                                           | Pass. Observed.                                                                                                                                                                                                                                                                   |

## Repairs after review

- An unknown family refuses only where a rule could change the answer. A size limit that the Brief is within no longer refuses the launch, and neither does an allow list that already matches.
- A deny or a size limit that names a model also holds for the name with an effort suffix. The allow list is not widened. `modelNameWithoutEffort` in `sdk/src/delegation-policy.ts` is the one place that removes the suffix.
- The automatic fallback saves the rules it reads.
- An offline launch checks the size of the Brief when the Brief was read before the outage, and otherwise warns that the size limits were not checked.
- Later: a launch on a tool's own default names no model, so no family size limit refuses it; deny and allow rules are unchanged. The API takes the family of an unknown suffixed name from the name without the suffix. Each has a test that fails without it; `sdk`, the two API test files, the `cli` launch tests and the `sdk`, `cli` and `apps/api` typechecks pass.

| Command                                                                    | Result                     |
| -------------------------------------------------------------------------- | -------------------------- |
| `sdk`: `vitest run src/delegation-policy.test.ts`                          | Pass, 10 tests.            |
| `cli`: `vitest run src/daemon/offline-launch.test.ts`                      | Pass, 29 tests.            |
| `cli`: `vitest run src/daemon/delegations.test.ts`                         | Pass, 64 tests.            |
| `cli`: `vitest run src/daemon/launch-target.test.ts`                       | Pass, 25 tests.            |
| `cli`: `vitest run src/model-catalog.test.ts`                              | Pass, 24 tests.            |
| `cli`: `vitest run src/daemon/run-command.test.ts`                         | Pass, 70 tests.            |
| `apps/api`: the managed delegation and notice tests, after `pnpm generate` | Pass, 41 and 22 tests.     |
| `sdk` and `cli` typecheck                                                  | Pass, with a 4096 MB heap. |

## Defects noticed

- `cli/src/model-catalog.test.ts:239` and `cli/src/model-catalog.ts:227`. `passes a retired id through with one warning` probes a real tool because a retired model is not in `LAUNCHABLE`. On this machine that probe exceeds the 5 second timeout. Ran twice. The diff does not touch `resolveCheckedLaunchModel`. High confidence this change did not cause it. Not confirmed on a machine without that tool.
- `apps/api/src/modules/work-handoffs/work-handoffs.repository.ts:579`. During the managed-delegation tests, `findExecutionBriefId` threw because `prisma.execution` was undefined (`findFirst`). `settleHandoffsSafely` logs `handoff_settlement_failed` and the test still passes, so a successful create does not settle the handoff under that mock. Ran, saw the log. Not introduced here. Not confirmed as a production bug: the test mock may simply omit `prisma.execution`.
