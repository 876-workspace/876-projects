# Vercel AI Gateway key stored in plain text in profiles.json: report

Issue: PROJ-1101. Branch: `fix/proj-1101-vercel-ai-gateway-key-stored-i`. Pull request: https://github.com/876-workspace/876-projects/pull/521 (into `main`).

## Summary

Installs and launch profiles can name an `envFile` (mode 600, `NAME=value` lines). The worker environment, through `headlessInstallEnv`, and the usage readers, through `profileEnvironment`, get its values. A launch profile with a literal secret is refused when selected or imported and listed by `eight76 doctor`; `accounts.json` already refused them.

## Changed files

- `cli/src/daemon/install-env-file.ts` (new)
- `cli/src/daemon/accounts.ts`, `cli/src/daemon/launch-target.ts`, `cli/src/daemon/root-sandbox.ts`, `cli/src/daemon/usage-snapshot.ts` (`envFile` carried and loaded)
- `cli/src/daemon/import-profiles.ts` (`envFile`, `profileSecretKeys`, `findProfileSecrets`, refusals)
- `cli/src/cli.ts` (doctor)
- `cli/src/daemon/install-env-file.test.ts` (new)

## Checks

| Command | Result |
| --- | --- |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon/install-env-file.test.ts src/daemon/import-profiles.test.ts src/daemon/root-sandbox.test.ts src/daemon/accounts.test.ts src/daemon/launch-target.test.ts src/daemon/usage-snapshot.test.ts` | 66 passed |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon/preflight.test.ts src/daemon/delegations.test.ts src/daemon/launch-recipe.test.ts src/cli.test.ts` | 132 passed |
| `pnpm --filter @876/agent-runtime typecheck` | passed |
| `pnpm check:architecture` | passed |

## Deviations

None.

## Left undone

- Rotating the key in Vercel and moving it into the env file on powerhouse and hz-main are owner steps; no machine's files were touched.
