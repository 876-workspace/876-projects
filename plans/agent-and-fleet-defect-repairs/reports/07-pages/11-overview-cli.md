Target: software overview page of `cli` (create it, or update it if the documentation check finds one).
Unit key: `overview:cli/overview`. Kind: `overview`.
Summary: The eight76 command line tool: sign-in, hooks, delegation, the machine daemon and record commands.

# 876 command line tool

## In plain words

`@876/agent-runtime` provides `eight76`, which connects agent harnesses on a machine to 876 Projects.

## Who uses it

People who set up machines, orchestrators that launch workers, and the hooks and scheduled jobs on those machines.

## What it does

- Signs in, sets up harness hooks and checks them with `eight76 doctor`.
- Launches and follows workers, and shows running agents with `eight76 live`.
- Imports plan folders and finalizes Runs.
- Manages the fleet and collects account usage.
- Answers `--help` and `-h` for every command before it reads credentials or calls the server.
- Runs related tests and typechecks for changed packages with `eight76 check --changed`.

## What it is made of

These are the main parts. It is not a full list.

| Part                                  | Role                                                        |
| ------------------------------------- | ----------------------------------------------------------- |
| `src/help.ts`                         | The usage text of every command                             |
| `src/plans.ts`, `src/run-finalize.ts` | Plan import and Run finalize                                |
| `src/live-command.ts`, `src/check.ts` | The `live` and `check` commands                             |
| `src/integration/`                    | Harness hooks, setup and doctor                             |
| `src/daemon/`                         | Delegation, worktrees, accounts, fleet and usage collection |
| `scripts/usage-sync-worker.mjs`       | The scheduled usage read                                    |

Two behaviours of delegated workers matter to the person running them. A worker's prompt is passed through a file only its owner can read, not on the command line. Worktree cleanup releases only branches and worktrees that 876 recorded creating.

A Codex sign-in belongs to one machine. Copying `auth.json` between machines can revoke it, so sign in on each machine.

## What it depends on

`@876/projects` for the API client and contracts.

## Sources

- `cli/package.json`
- `cli/src/help.ts`
- `cli/src/check.ts`
- `cli/src/harnesses/worker-prompt-input.ts`
- `cli/src/daemon/worktree.ts`
- `cli/src/integration/doctor.ts`
