# Offline launches keep the profile's access

Issue: PROJ-1005
Repository: 876-projects, branch `fix/offline-launch-access` from `origin/main`. Do not commit.

## Objective

A launch must never drop a worker to standard access without the caller choosing it. Today, when the daemon or the Projects API cannot be reached, `eight76 delegate` silently starts an `offline-*` execution with `access: 'standard'`, so a claude3 Sonnet worker comes up unable to edit, and the orchestrator only sees a warning.

## Current code (origin/main)

- `cli/src/daemon/offline-launch.ts:241` warns "Launching locally" and `:253` warns "Worker preferences cannot be verified offline; using standard access.", then builds the command with `access: 'standard'` (around :254-270).
- `cli/src/daemon/delegations.ts:646` does the same when preferences "could not be verified".
- `cli/src/native-worker-command.ts:99` holds a related standard-access fallback; read it and decide whether it is the same path.
- Callers: `cli/src/cli.ts:1249` and `cli/src/daemon/run-command.ts:1096` call `launchOffline`.

## Target behaviour

| Situation | Result |
| --- | --- |
| Online, preferences read | Unchanged |
| Preferences unreadable, profile is local (`~/.876` route has an access value) | Use the route's own access from the local profile; print which access was used and why |
| Preferences unreadable and no local access value | Fail with exit code non-zero and a message naming the cause (API unreachable, 401, 500) and the flag to choose `--access standard` explicitly |
| Caller passed `--access standard` | Launch with standard access as asked |

No silent downgrade remains anywhere. Delete the standard-access fallback rather than keeping it behind a flag (pre-launch: no compatibility code).

## Tests

Add or update vitest cases next to `offline-launch.ts` and `delegations.ts` for each table row. Run `pnpm --filter <cli package> exec vitest run <those files>` and `tsc --noEmit` in the CLI package.

## Report

Write `plans/rex-execution-runtime/reports/11-offline-launch-full-access.md` in your working tree: cause, files changed, test output.
