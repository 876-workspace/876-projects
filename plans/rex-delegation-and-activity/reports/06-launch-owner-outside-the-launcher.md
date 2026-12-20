# Launch owner outside the launcher

## Summary

The launch steps `startDelegation` ran inline now live in `cli/src/daemon/launch/`. The process path and the Rex path both call them in one order: brief, route, access, preflight, prompt, token, env, command. `delegations.ts` keeps orchestration. Nothing was copied and there are no re-exports; every importer points at the new module.

## Changed files

- New `launch/access.ts`: `resolveLaunchCapabilities`, `resolveLaunchAccess` (policy check, route clamp, unverified refusal) and `accessWarnings`.
- New `launch/token.ts`: `issueLaunchToken`, `delegationTtlSeconds`, and the credential refresh.
- New `launch/reject-reasons.ts`: `rejectReasonForStartCode`, `endReasonFor` and `rejectReasonForRexError`.
- New `launch/worker-prompt.ts`: `loadLaunchBrief`, `buildWorkerPreamble`, `goalObjective` and `guardWorkerPrompt`.
- New `launch/worker-env.ts`: `buildWorkerEnv`, `workerInjection` and `forwardInjectedEnv`.
- New `launch/route.ts`: `resolveLaunchRoute`, `runLaunchPreflight` and `recheckWorkspaceInstall`. `preflight.ts` and `launch-target.ts` are untouched.
- Tests, one per module: `launch/{access,token,reject-reasons,worker-prompt,worker-env,route}.test.ts`.
- `delegations.ts` now calls the modules. The Rex failure path sets the typed `reason` from `RexLaunchError.kind`, and `failStartup` keeps a reason that is already set.
- Importers updated: `cli.ts`, `native-worker-command.ts`, `daemon/{run-command,launch-recipe,restart-command}.ts`.
- `delegations.test.ts`: the preamble tests moved to `launch/worker-prompt.test.ts`. A new test, "runs the access, token, prompt, env and route steps for a Rex launch", checks that a Rex launch reads the access policy, issues one token, and passes the prompt, injected env and Codex MCP env forwarding to `runInRex`.
- `launch-recipe-builder.test.ts`: its mock now targets `launch/worker-prompt.js`.

## Checks

| Check | Result |
| --- | --- |
| `pnpm --filter ./cli exec vitest run src/daemon/delegations.test.ts src/daemon/launch` | Observed: 11 files, 136 tests passed. |
| `vitest run src/daemon/launch-recipe-builder.test.ts` | Observed: passed. It ran in the first batch of 11 files. |
| `pnpm --filter ./cli typecheck` | Observed: clean. |
| `pnpm check:architecture` | Observed: passed. |

An earlier run of "spawns a delegated worker only after both predecessors finalize" failed twice with "cancel timed out". It passed on the pre-change code, then passed on three later runs of the changed code, including the full file. I treat it as load-sensitive, but the cause was not found.

## Deviations

- Every `RexLaunchError` kind maps to `invalid-config`. No Rex kind describes an authorization or credential failure, so none maps to `unauthorized` or `invalid-credentials`.
- The Rex branch was already placed after the shared access, token, prompt and env steps in `startDelegation`, so no reordering was needed. The shared steps are now explicit module calls.
- `forwardInjectedEnv` is a thin helper over `forwardCodexMcpEnv` that takes the injection record. It adds no behaviour.
- The 876 MCP tools were not available, so I did not call `projects_context`, `execution.report` or `projects_session end`. I worked from the Brief text in the prompt.
