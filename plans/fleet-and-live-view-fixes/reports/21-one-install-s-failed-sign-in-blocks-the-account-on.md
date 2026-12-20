# One install's failed sign-in blocks the account on every machine: report

Issue: PROJ-1096. Branch: `fix/proj-1096-one-install-s-failed-sign-in-b`. Pull request: https://github.com/876-workspace/876-projects/pull/524 (into `main`).

## Summary

Sign-in refusals are recorded per install (machine and config folder, stored in the route record's bucket), by worker exits and by `eight76 usage parse`. Only that install's launches, retries and usage view see the refusal. Other installs launch with a warning that names the refused one. A successful read or run on the refused install clears it.

## Changed files

- `cli/src/daemon/account-refusal.ts` (`installScope`, `describeInstall`, `installRefusalRecord`, `otherInstallRefusals`, install-scoped `accountRefusal`/`clearAccountRefusal`)
- `cli/src/daemon/launch/exit.ts`, `cli/src/daemon/usage-command.ts` (record per install)
- `cli/src/daemon/route-suspension.ts` (install-scoped matching)
- `cli/src/daemon/delegations.ts` (warning for other installs)
- `cli/src/daemon/usage-snapshot.ts` (per-install refusal and clearing)
- `cli/src/daemon/account-refusal.test.ts`, `cli/src/daemon/delegations.test.ts`, `cli/src/daemon/usage-snapshot.test.ts`

## Checks

| Command | Result |
| --- | --- |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon/delegations.test.ts src/daemon/account-refusal.test.ts src/daemon/usage-command.test.ts src/daemon/launch src/daemon/route-suspension.test.ts src/daemon/wait-health.test.ts src/daemon/usage-preflight.test.ts` | 184 passed |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon/usage-snapshot.test.ts` | 30 passed |
| `pnpm --filter @876/agent-runtime typecheck` | passed |
| `pnpm check:architecture` | passed |

## Deviations

- The install scope is carried in the existing `bucket` field rather than a new API field, to avoid a schema change.

## Left undone

- The server's account summary still counts any suspended route on the account; making it install-aware is a separate API change.
