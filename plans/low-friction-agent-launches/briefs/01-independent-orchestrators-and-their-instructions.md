# Independent orchestrators and their instructions

## Objective

A launched orchestrator stands on its own, is told it may commit and push, and receives everything the launcher wrote.

## Scope

- `cli/src/daemon/launch/worker-prompt.ts` and every caller of `buildWorkerPreamble`: `cli/src/native-worker-command.ts`, `cli/src/daemon/run-command.ts`, `launch-recipe.ts`, `delegations.ts`, `resume-launch.ts`, `runtimes/t3.ts`
- `cli/src/daemon/run-command.ts`, `reparent-command.ts`, `cli/src/cli.ts`
- `mcp/src/delegate-tools.ts`
- The files changed by the branch `fix/independent-orchestrators` (pull request 574)
- The tests beside these files

Read `../plan.md`, `../decisions/D02-parent-of-a-launched-session.md` and `../decisions/D03-commit-merge-and-deploy-rights.md` first.

## Requirements

### 1. Start from pull request 574

Merge `origin/fix/independent-orchestrators` into your branch with a merge commit. Two files conflict: `cli/src/cli.ts` and `cli/src/daemon/run-command.ts`. Main has since changed how the model and tool are chosen in both; keep main's version of that and add the branch's `--independent` handling around it. Read the whole branch diff, because this phase builds on it: `launchedByExecutionId`, `independent` on a delegation, and `parentId: null` on a session update.

### 2. Orchestrators are independent by default

| Launch | Parent | `launchedBy` |
| --- | --- | --- |
| Role orchestrator, no `--parent` | None | The calling session, if known |
| Role orchestrator, `--parent <id>` | That session | Empty |
| Any other role, caller known | The calling session | Empty |
| Any other role, `--parent <id>` | That session | Empty |
| Any other role, no caller, one live orchestrator on the same Issue | That orchestrator, named in the output | Empty |
| Any other role, no caller, none or several | Refused | |

Remove the `--independent` flag, because the role decides. The refusal names the candidates when there are several, and says: pass `--parent <id>`, or launch from your home machine with `--machine <name>`.

`createParentOrchestratorExecution` may still open the record of a caller whose native reference is known. It never creates a session without one. Delete that path and the warning that announces it.

A delegated worker's token still cannot launch an orchestrator or an independent session. Keep the checks and tests of pull request 574.

### 3. Launch instructions

Split `buildWorkerPreamble` into one builder that takes the role. For every role except orchestrator the text stays exactly as it is today; pin it with a test. For an orchestrator the text says, in this order:

1. You are the orchestrator of this delivery, with the Brief or task named.
2. Call `projects_context` first.
3. The folder to work in.
4. You may commit and push the branches of this delivery. Merge or deploy only when an approval in `projects_context` or the person who launched you says so.
5. Launch workers with `eight76 delegate`, review their changes, and commit them yourself.
6. The lines about the todo list, the final report and what to do when 876 refuses a call, as workers get them.

It never contains "Do not commit", "delegated worker" or a list of forbidden Git commands. Every caller passes the role, including resume, T3, attach and the offline launch.

### 4. Prompt together with a Brief

`eight76 run --brief <id> -- "text"` drops the text today, because the request sends either `briefId` or `task`. Send the text as the launch's `continuationNote`, and show it to the agent under the heading "Instructions for this launch", after the Brief. Do the same for `--attach`, where the prompt replaces the Brief today, and for `eight76 delegate --brief --task`, if that command accepts both.

### 5. Detach a session

`eight76 reparent <id> --root` makes a session independent through `parentId: null`. Without `--parent` or `--root` the command prints its usage and exits with 2, instead of silently choosing the caller. An unknown option is refused by name. The answer reports the parent that the API returned, not the one that was asked for, and is an error when they differ.

### 6. Parent in another project

One delivery often covers two projects. `reparent` in `agent-session.service.ts` refuses a parent whose Run is in another project (`parent.run.projectId !== row.run.projectId`).

- A session may move under a live session of another project in the same organization when the caller may manage sessions in both projects. Without access to one of them, the answer is the same as for a session that does not exist, so it reveals nothing.
- Only the lineage moves. The worker keeps its Run, Issue, project and claims.
- A launch with `--parent` across projects follows the same rule. Check `createDelegation`, the depth limit, cancel, `eight76 children` and the notices for places that assume one project.
- A person who can read only the worker's project sees that a parent exists, without its title. Pull request 574 does this for `launchedBy`; use the same function.

## Constraints

- No compatibility paths, aliases or version fields. Delete what you replace.
- Permission checks stay in the API.
- Keep the migration of pull request 574 as it is.

## Out of scope

Settings for agent types, and rights beyond the text above.

## Verification

- `vitest run` on every test file you change and the existing tests of every file you change, in `cli`, `mcp`, `sdk` and `apps/api`.
- Typecheck of those four packages.
- New tests cover every row of the parent table, both prompt texts, a Brief with a prompt, a move across projects with access to both and to only one, and `reparent` with `--root`, with nothing and with an unknown option.

## Deliverables

The code, the tests and `plans/low-friction-agent-launches/reports/01-independent-orchestrators-and-their-instructions.md`.
