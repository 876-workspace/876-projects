# New Claude installs need manual account setup before delegate accepts them: report

Issue: PROJ-1106. Branch: `fix/proj-1106-new-claude-installs-need-manua`. Pull request: https://github.com/876-workspace/876-projects/pull/517 (into `main`).

## Summary

A launch that names an account with no install now adds and maps detected signed-in installs first (`readAccountsForLaunch`, built on `applyDetectedAccounts`). New Claude installs on root machines take `rootSandbox` from their sibling Claude installs (`siblingRootSandbox`), and `accounts map` accepts `--root-sandbox` and `--no-root-sandbox`.

## Changed files

- `cli/src/daemon/accounts.ts` (`siblingRootSandbox`, `readAccountsForLaunch`, root sandbox default in `applyDetectedAccounts` and `attachDetectedInstances`)
- `cli/src/daemon/accounts-command.ts` (`map` flags, `isRoot` dependency, `detect --apply`)
- `cli/src/daemon/launch-target.ts`, `cli/src/daemon/offline-launch.ts`, `cli/src/daemon/preflight.ts`, `cli/src/daemon/run-command.ts` (resolve with `readAccountsForLaunch`)
- `cli/src/daemon/new-install-setup.test.ts` (new)

## Checks

| Command | Result |
| --- | --- |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon/new-install-setup.test.ts` | 7 passed |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon/accounts.test.ts src/daemon/accounts-command.test.ts src/daemon/preflight.test.ts src/daemon/launch-target.test.ts src/daemon/offline-launch.test.ts src/daemon/run-command.test.ts src/daemon/delegations.test.ts src/daemon/root-sandbox.test.ts src/daemon/launch-recipe-builder.test.ts` | 206 passed, 5 failed (`offline-launch.test.ts`, same on `main`) |
| `pnpm --filter @876/agent-runtime typecheck` | passed |
| `pnpm check:architecture` | passed |

## Deviations

- The MCP criterion is not implemented on this branch: PROJ-1087 (#511) owns registering the 876 MCP server for installs (at preflight and on `accounts map`). Repeating it on a `main`-based branch would duplicate and conflict with that PR.

## Left undone

- MCP registration for new installs lands with #511.
- First-use mapping only runs when the launch names an account.
