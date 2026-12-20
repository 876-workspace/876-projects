# Same account listed twice in fleet status: report

Issue: PROJ-1105. Branch: `fix/proj-1105-same-account-listed-twice-in-f`. Pull request: https://github.com/876-workspace/876-projects/pull/525 (into `main`).

## Summary

`eight76 fleet status` now prints one row per provider account (`groupFleetAccounts`). Entries are grouped by normalized provider and name, the linked entry leads, and the other installs are named once as "install not linked to this account".

## Changed files

- `cli/src/daemon/fleet-command.ts`
- `cli/src/daemon/fleet-command.test.ts`

## Checks

| Command | Result |
| --- | --- |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon/fleet-command.test.ts` | 22 passed |
| `pnpm --filter @876/agent-runtime typecheck` | passed |
| `pnpm check:architecture` | passed |

## Deviations

- This is a display change only, as the Issue scopes it; record linking stays with PROJ-1046 and PROJ-1047.

## Left undone

- The JSON output still carries the server's separate entries.
