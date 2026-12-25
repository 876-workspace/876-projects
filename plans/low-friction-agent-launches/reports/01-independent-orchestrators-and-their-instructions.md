# Independent orchestrators and their instructions

## Summary

An orchestrator now stands on its own unless `--parent` names one, and it is told that it may commit and push its delivery's branches. Every other role runs under `--parent`, else its caller, else the one live orchestrator on its Issue; with none or several the launch is refused and names the candidates. No launch creates a parent session any more. A prompt given with a Brief reaches the agent as "Instructions for this launch". `eight76 reparent` takes `--parent` or `--root`.

## Changes

- Merged `origin/fix/independent-orchestrators` (pull request 574) with a merge commit. The two conflicts in `cli/src/cli.ts` and `cli/src/daemon/run-command.ts` keep main's model and tool choice and add the branch's launcher handling around it.
- Repaired a fault the merge left: main had made `treeWithReports` synchronous, and pull request 574's `await nameLaunchers(...)` inside it no longer compiled. The launcher names are now read in `treesOf`, after the tree is built.
- `cli/src/daemon/independent.ts`: `placeLaunch` applies the parent table of the Brief; `findIssueOrchestrators` lists the live orchestrators on the launch's Issue (from `--issue`, or the Brief's Run). `independentLaunchError` and `nestedOrchestratorNotice` are deleted.
- `eight76 run`, `eight76 delegate` (recipe path and `--dry-run` path) and `eight76 recipe` use `placeLaunch`. `--independent` is removed from all three and is refused as an unknown option.
- `createParentOrchestratorExecution` takes a required harness reference and only opens the record of a caller whose conversation is known; the path that created a parent for an unknown caller and its warning are deleted. `startCallingSession` returns no session without a reference.
- `buildWorkerPreamble` is replaced by `buildLaunchPreamble({ role, ... })`. The worker text is unchanged and pinned by a test. The orchestrator text follows the order of the Brief and has no "Do not commit" or worker limits. Every caller passes the role: run (attach), delegations, launch recipe, resume, T3 and the native fallback.
- `eight76 run --brief <id> -- "text"` and `eight76 delegate --brief <id> --task "text"` send the text as `continuationNote` with the Brief, and `--attach` puts it under "Instructions for this launch" after the Brief instead of replacing it.
- `eight76 reparent`: `--root` detaches; without `--parent` or `--root` it prints its usage and exits with 2; an unknown option is refused by name; the answer reports the parent the API stored and is an error when it differs.
- MCP `delegate.start`: the `independent` input is removed; `role: "orchestrator"` launches one at the top level.

## Changed files

- `apps/api/src/modules/agent-sessions/agent-session.service.ts`
- `cli/src/cli.ts`, `cli/src/native-worker-command.ts`
- `cli/src/daemon/independent.ts`, `independent.test.ts`, `run-command.ts`, `run-command.test.ts`, `reparent-command.ts`, `reparent-command.test.ts`, `delegations.ts`, `launch-recipe.ts`, `launch-recipe-builder.test.ts`, `resume-launch.ts`, `runtimes/t3.ts`, `delegate-cli.test.ts`, `launch/worker-prompt.ts`, `launch/worker-prompt.test.ts`
- `mcp/src/delegate-tools.ts`, `mcp/src/delegate-tools.test.ts`
- The files of pull request 574, through the merge.

## Verification

| Check | Result |
| --- | --- |
| `cli: pnpm exec vitest run` (whole suite, after merging main at `fc585276`) | 40 failed; main in a separate worktree has 42. No new failure; two of main's failures are gone (one deleted with its feature) |
| `cli: pnpm exec vitest run src/daemon/independent.test.ts src/daemon/run-command.test.ts src/daemon/delegate-cli.test.ts` | 91 passed |
| `cli: pnpm exec vitest run src/daemon/reparent-command.test.ts src/daemon/launch/worker-prompt.test.ts src/daemon/launch-recipe-builder.test.ts` | passed |
| `cli: pnpm typecheck` | passed |
| `apps/api: pnpm generate && pnpm typecheck` | passed |
| `apps/api: pnpm exec vitest run src/modules/agent-sessions src/modules/delivery/__tests__/delivery.independent-delegation.test.ts` | 226 passed, 28 skipped |
| `mcp: pnpm exec vitest run src/delegate-tools.test.ts` | 24 passed |
| `mcp: pnpm typecheck` | passed |
| `sdk: pnpm typecheck` | passed |
| Web app typecheck | Not run on the last state: this phase changes no web or SDK file after section 6 moved out |

Failing on main and still failing here (40): tests in `charter-block`, `fleet-acceptance.live`, `fleet-acceptance.usage`, `incident-replay`, `account-consent`, `account-launch-feedback`, `keepalive-command`, `offline-launch`, `processes`, `usage-preflight-command`, `delegation`, `guard`, `heavy-socket`, `hook-lineage`, `integration`, `knowledge-sync` and `run-finalize`.

Existing tests whose expectation changed or that were removed:

- `worker-prompt.test.ts` "adds the continuation line": the note is now shown under "Instructions for this launch", so the old sentence is no longer expected.
- `run-command.test.ts`: "forwards the role and additional grants" uses the reviewer role, because an orchestrator with only a prompt is now refused; "needs a calling Execution" expects the new refusal; "creates a parent orchestrator session…" (PROJ-164), "forwards --issue … when auto-creating a parent" (PROJ-246) and "warns in --json output when it has to create a new parent" are removed with the feature they tested; the `--independent` cases are replaced.
- `independent.test.ts`: the `--independent` cases and the `reparent --independent` cases are replaced by the parent table and by `reparent-command.test.ts`.
- `reparent-command.test.ts`: "moves the worker under the calling session by default" is removed, because the command no longer chooses the caller.
- `delegate-cli.test.ts`: the usage line and the refusal without a caller.
- `run-command.test.ts` "creates a parent orchestrator session…" (PROJ-164) failed on main and is deleted with the feature.
- `delegate-tools.test.ts`: the independent launch is asked for with `role: "orchestrator"`.

## Deviations

- The Brief's table says "no caller, one live orchestrator on the same Issue". There is no list filter by Issue, so the CLI reads the live sessions (up to 200 roots with their trees) and filters orchestrators on the Issue named by `--issue` or the Brief's Run.
- An orchestrator with neither `--brief` nor `--issue` and no `--parent` is refused in the CLI, because the API already refuses an independent launch without work of its own.
- The orchestrator text keeps the "Objective" line right after its first line, and the Codex goal line stays first when it applies.
- A continuation note of a retry is shown under the same heading as launch instructions; the old "This continues earlier work…" sentence is gone, because both are instructions for that launch.
- Merged origin/main at `fc585276` (pull request 591, launch without a model) with no conflict; its fixes are kept.
- `eight76 delegate` without `--dry-run` runs through the recipe path in `cli.ts`; both paths use `placeLaunch`. A refusal there exits with 1 (`invalid-config`), as the recipe path does for its other refusals.
- `prettier --write` reformatted a few lines of the changed files beyond the edited ones.

## Known limitations

- No migration in this phase beyond the one of pull request 574, kept as it is.
- Section 6 of the first version of this Brief (a parent in another project) moved to Phase 16, which local workers build, so it is not in this pull request.
- `findIssueOrchestrators` reads at most 200 live roots; a tenant with more live roots could miss its orchestrator and refuse the launch.
