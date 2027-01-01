# Findings of Phase 4

Defects and gaps noticed while repairing the launch rules. None of them is repaired here. Line numbers are those of this branch.

## A launch while Projects is unreachable runs without any rule

- Where: `cli/src/daemon/run-command.ts`, `offline()`, and `cli/src/daemon/offline-launch.ts`, the call of `resolveLaunchTarget`.
- What is wrong: `eight76 run` starts a worker on this machine when the API cannot be reached, answers 402, or answers 5xx without a code of its own (`isProjectsOutageStatus` in `sdk/src/api-availability.ts` also counts `projects/internal-error`). That launch gets no model rules, no list of allowed models and no Brief size limits. It warns about the access of the worker, and not about the missing rules. An organization that denies a model notices that model at work after an outage.
- What should happen: D02 says that no launch goes on without its rules. Either this launch is refused, or it uses the last rules that this machine has read.
- Read, not run. Sure about the code. Left alone because the Brief does not name it and a refusal would remove the offline launch as a feature.

## A model whose family cannot be looked up passes a rule on families

- Where: `cli/src/model-catalog.ts`, `resolveModelFamilies`, and `cli/src/daemon/launch-target.ts`, `allowed`.
- What is wrong: a failed lookup of the catalog gives the family `null`. A rule that denies `family: gemini-*` does not match `null`, so the model is allowed. The same happens in `resolveLaunchTarget` for a model whose effort suffix was cut off, because the lookup asked for the name with the suffix.
- What should happen: an unknown family is not a yes while a rule names a family.
- Read, not run. Sure about the code, not about how often it happens.

## Two launches differ in what they do when the worker access cannot be read

- Where: `cli/src/daemon/launch/access.ts`, `resolveLaunchAccess`, against `cli/src/daemon/launch-recipe.ts`.
- What is wrong: the older launch path falls back to the access of the local install, which can be `trusted` although the organization asks for `standard`. The recipe path refuses. The organization notices a worker with more access than it allows.
- What should happen: D02 reads as a refusal in both. Phase 5 may delete the older path.
- Read, and seen in the test "keeps the install’s own standard access when the preferences cannot be read".

## A new organization keeps no profile when its settings fail once

- Where: `apps/api/src/modules/tenants/tenants.service.ts`, the call of `applyProfile`.
- What is wrong: the profile is applied once, at the creation of the tenant. Any failure is a log line, and nothing applies it later. With this phase a failing provider of the locks also counts as such a failure, because no setting is written while the locks are unknown.
- What should happen: a retry, or a marker that the profile is still to be applied.
- Read, not run.

## A launch can leave an empty Run behind

- Where: `apps/api/src/modules/delivery/delivery.managed-delegation-service.ts`, `runForIssue`.
- What is wrong: a launch that names an Issue opens a Run for it before the other checks. A launch that is refused afterwards, for a denied model, a depth or an execution rule, leaves that Run without work. Only the refusal for unread rules now comes before it.
- What should happen: the Run is opened in the transaction that creates the worker.
- Read, not run.

## Moves of Issues after a deployment are lost without a word

- Where: `apps/api/src/modules/releases/deployments.service.ts`, the two calls of `moveIssuesOnProduction(...).catch(() => [])`, and `release-adoption.ts`.
- What is wrong: an error is dropped without a log line, and nothing tries again. The Issues of a release stay in their old state, and nobody sees why.
- What should happen: a log line at least.
- Read, not run.

## The daemon has a reader of settings that nothing calls

- Where: `cli/src/daemon/api.ts`, `preferences` of `DaemonApi`.
- What is wrong: dead code, no caller in `cli` or `mcp`.
- Searched with `git grep`, so quite sure.

## A rule asks for a check that does not exist

- Where: `.agents/rules/api-backend.md`, "Required checks", names `pnpm --filter <workspace> boundaries`. `apps/api/package.json` has no such script.
- What should happen: the script comes back, or the rule drops it. Ran it: "Command boundaries not found".

## Tests that fail without this phase

Seen on the plan branch at `2953b028` too, in a clone with its history and PostgreSQL:

- `apps/api`, delivery database suite: `live-records` "answers level 1 of the example within its size", `session-tree` "never keeps a revision when time alone changed the answer", `work-handoffs.settlement` "keeps a finished item finished when the agent reports late".
- `cli`: two cases of `knowledge-sync.test.ts` and "finds a squash-merge commit for --pr on main" of `run-finalize.test.ts`.
- Cause not looked for. The `cli` cases may depend on the Git setup of the machine: not confirmed, a run on the test machine settles it.
