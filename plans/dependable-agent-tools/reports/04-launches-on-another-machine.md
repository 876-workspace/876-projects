# Launches on another machine

## Summary

`eight76 delegate --brief <id> --machine <name>` creates the execution under the calling session, sends the start to the daemon of the named machine, and prints the same JSON as a local launch. The daemon there runs the same launch recipe in Rex as a launch made on that machine. It has been tested with stand-ins for Projects and Rex, not yet between two real machines.

## Cause

As the Brief says: `cli.ts` sent every `delegate` without `--dry-run` to `commandRecipeInner`, which refused any other machine. The way to another machine stood in `commandDelegateInner`, which only the dry run reached. A second cause would have shown next: the daemon on the target did not use the recipe path. It called `startDelegation`, which starts a process of its own unless the install names Rex.

## Changes

- `cli/src/cli.ts`: a launch, a recipe and a dry run find their machine through one function, `resolveLaunchMachine`, before anything is created. `commandDelegateInner` became `previewDelegate`; its launch half is gone, and so is `native-worker-command.ts`, which only that half called.
- `cli/src/daemon/remote-launch.ts` (new): sends the start and waits for the answer.
- `cli/src/daemon/delegate-start.ts` (new): what the daemon does with a start from another machine.
- `cli/src/daemon/recipe-launch.ts` (new): the recipe launch taken out of `commandRecipeInner`, now used by the command line and the daemon.
- `cli/src/daemon/index.ts`, `command-channel.ts`: the command `delegate_start` runs that code. Retry in the live view sends the same command, so it takes the recipe path as well.
- `cli/src/daemon/delegate-admission.ts`: no more automatic choice of another machine. A folder that only another machine has is an error that names it.
- `cli/src/daemon/independent.ts`: `PARENT_HINT` names the command to run and where.
- Outside the Scope, as small as possible: `command-delivery.ts` (below), `run-command.ts` (a helper taken out of `startCallingSession` so the dry run can ask the same question), `index.ts` (an export of the removed file), `cli/README.md`.

## What a start from another machine did before, and does now

| | Before (`startDelegation`) | Now (the recipe path, as a launch made there) |
| --- | --- | --- |
| Runtime | A process of the daemon, or T3 or Rex when the install says so | Rex. A T3 install is refused, as it is there |
| Route | May choose among several accounts and change after a refusal | The one route the recipe resolves |
| Credential | Renewed while the worker runs | Two hours, or `--max-runtime`, without renewal (finding 2) |
| `--max-runtime` | Stops the worker | Only sets the life of the credential (finding 6) |
| Memory and slots | The daemon's queue holds the launch | A warning, no queue |
| `--after` | The daemon's queue, kept over a restart | See the decisions below |
| Report path | Passed on | Not used; no caller sends one |

## Own decisions

1. **Waiting for other workers.** The recipe path waits inside the launching process. In the daemon that would block every other command, so the daemon answers `queued` with the workers it waits for, asks Projects every 15 seconds whether they have finished, and then launches. That also works when they ran on other machines. An update of the daemon waits until no launch is waiting. When the daemon is stopped, the waiting launch is ended with that reason.
2. **Time to wait for the answer.** 75 seconds instead of 15, because an idle daemon asks for commands only every 60 seconds. An explicit `--confirm-timeout` is used instead, and `--no-confirm` does not wait.
3. **When a command has expired** is decided by Projects alone. Before, the clock of this machine could call a launch failed that the other daemon could still take.
4. **A launch and its preview refuse a folder that exists nowhere** before an execution is created. Before, a local launch created one and then ended it.
5. **A relative `--cwd`** is refused for another machine, because it would mean a folder of this one.
6. **No tool is chosen here** for another machine when only a model is given. The target chooses.
7. **The preview refuses** when no parent can be found, when `--access standard` is given and for T3, as the launch does.
8. **Commits.** Removing the launch half of the old path is in the same commit as the change, because both use the same function signatures. Removing `native-worker-command.ts` is a commit of its own.

## Checks

| Check | Result |
| --- | --- |
| `vitest run` of the whole `cli` package, in three parts | 2,928 passed, 4 failed, 1 skipped (2,933) |
| The same 4 failures without the change | `knowledge-sync.test.ts` (2) and `run-finalize.test.ts` (1) fail on the plan branch too, because this computer rewrites Git addresses. `engine.test.ts` "report ready" fails now and then, also on the plan branch in each of three runs |
| `delegate-cli`, `delegate-recipe`, `delegate-start`, `command-channel`, `command-delivery`, `delegations`, `independent`, `run-command` | All passed |
| The new `delegate-cli.test.ts` on the old code | 16 of 43 fail, among them "sends the start to that machine once and prints its answer" |
| Typecheck of `cli` and of `mcp` | Passed |
| `eslint` on the changed files | No new error. Three older `prefer-const` errors in `index.ts` stay |
| `pnpm check:database` | Fails on `ReminderOffset.retryAt`, not part of this change (finding 14) |
| Checks on GitHub | `attribution` and `metadata` passed. `verify` runs `pnpm check:database` before the tests and is expected to stop there for the reason above. An earlier run did not start, because GitHub reported a problem with the billing of the account |

The daemon test starts a real daemon, which takes the command from a stand-in for Projects and reports the refusal of a missing folder.

## Not run

- A launch between two real machines, and any launch with a real Rex or a real AI tool. The orchestrator does this before the merge.
- No database test: the Brief names none and the API did not change.

## Acceptance criteria

- [x] All cases of the Brief have a test and pass. The first fails on the old code.
- [x] The advice in `PARENT_HINT` works in the tests: a launch with `--machine` from the machine of the session has that session as its parent. Not tried over ssh.

## Known limitations

- Both machines need the new version. An old daemon would start the worker in the old way.
- A daemon that crashes while a launch waits for other workers leaves that launch queued. A normal stop ends it.
- `queued` for memory or slots never comes from the recipe path, because that path has no such queue. When a daemon answers `queued`, the command line shows its reason.
- A model named without a tool is still looked up with the tools of this machine, so an unknown model can be refused here although the target knows it. `--harness` avoids that.
- Two hours of credential now also hold for workers started from another machine and for Retry. Finding 2 should be settled before long jobs are sent this way.
