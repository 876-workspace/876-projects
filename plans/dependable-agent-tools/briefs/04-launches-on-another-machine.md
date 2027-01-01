# Launches on another machine

Issue: PROJ-1506. Report: `reports/04-launches-on-another-machine.md`

## Objective

`eight76 delegate --brief <id> --machine <name>` starts the worker on that machine, from any machine of the fleet.

## Scope

- `cli/src/cli.ts`: `commandRecipeInner`, `commandDelegateInner` and the routing near line 3365
- `cli/src/daemon/command-channel.ts`, `index.ts` and `delegations.ts`, only where a start from another machine needs it
- `cli/src/daemon/independent.ts`, the text of `PARENT_HINT`

## Current code

- `cli.ts:3365-3380` sends `delegate --dry-run` to `commandDelegate` and every other `delegate` to `commandRecipe` with `launch = true`.
- `commandRecipeInner` refuses at `:1389-1400` when `--machine` or `--on` names another machine: "Request the recipe on the target machine."
- `commandDelegateInner` holds the way to another machine: `resolveDelegateTargetMachine` (`:2085`), `submitDelegateStart` (`:2437`), the wait for the answer and its errors. After the change to recipes only `--dry-run` reaches it, and that ends before this part. So a dry run says yes and the launch always fails.
- On the target, the daemon takes a `delegate_start` command (`command-channel.ts:255`) and calls `startDelegation` (`index.ts:949`).
- Over ssh on the target, the launch says: "No calling session was found … launch from your home machine with --machine <name>." That is the way that fails.

## Target design

1. `delegate` resolves the machine first, by the same function in all cases. This machine: the recipe path, as today. Another machine: the execution is created here with the caller as its parent, and the start is sent to the other daemon.
2. `delegate` without `--machine`, in a folder that does not exist here but on exactly one other machine, is an error that names the machine to add. It does not go there by itself.
3. The worker on the target runs as a launch made there would: same runtime (Rex), same environment, same records. Compare what `startDelegation` does today with `commandRecipeInner` on that machine, and list the differences in the report. If the daemon starts it without Rex, move it to the recipe path there and use the code that exists. Do not write a third way.
4. `--cwd` and `--worktree` mean folders of the target. The target checks them and answers with the path that is missing. Nothing on this machine is checked for them.
5. The answer is the same JSON as for a local launch, with `machine` naming the target. If the target queues it for memory or slots, the state is `queued` with the reason it gives. If the daemon there does not answer in time, the state is `waiting` with the id of the command, and the worker is not called failed while the command can still be taken.
6. `eight76 recipe --machine <other>` prints a recipe and starts nothing. It stays refused, with a text that names `eight76 delegate --machine`.
7. No launch happens twice: when the wait here ends and the target takes the command later, there is one worker and one execution.
8. Remove what is left of the old local path in `commandDelegateInner` when nothing reaches it. Keep what `--dry-run` needs. If that is large, do it as a commit of its own.

## Tests to write

| Case | Expected |
| --- | --- |
| `--machine` names another machine that is online | `submitDelegateStart` called once, no recipe built here |
| `--machine` names this machine, by label and by id | The recipe path |
| Unknown machine | Refused with the names that exist; no execution created |
| The target reports a missing folder | Refused with that path; the execution is ended |
| The target queues | `queued` with its reason |
| No answer in time, taken later | `waiting`; one worker |
| `--dry-run` and the launch, same arguments | The same machine and the same refusals |

## Constraints

- The caller stays the parent and the token of the worker stays limited as it is today. Grants pass through `capabilities` as in the present call.
- No ssh from the command line.

## Acceptance criteria

- [ ] All cases pass, and the first fails on `main`.
- [ ] The advice in `PARENT_HINT` works.

## Verification

The tests of `cli/src/daemon/delegate-cli.test.ts`, `delegate-recipe.test.ts`, `command-channel.test.ts` and `delegations.test.ts`, those you add, and the typecheck of `cli`. The orchestrator tests it between the two real machines before the merge.
