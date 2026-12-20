# T3 and plain-shell launch path

## Summary

Implemented PROJ-1071. T3 delegation launches now use the shared `cli/src/daemon/launch/` access, token, worker prompt and worker env modules. The `none` runtime option is removed from the CLI, MCP, SDK and CLI documentation. The Rex-unavailable hint now tells users to install or start Rex and run `eight76 doctor`.

## Changed files

- `cli/src/daemon/runtimes/t3.ts`: builds the T3 launch from shared access, token, prompt and env modules; guards the prompt; revokes tokens on failure and observer cleanup; requires the launch client without importing `delegations.ts`.
- `cli/src/daemon/delegations.ts`: passes shared launch inputs to T3 instead of building the prompt or rejecting T3 launches because of grants or orchestrator role.
- `cli/src/daemon/launch/access.ts`: selects the clamped route, adds `resolveLaunchRouteAccess` for a single T3 route and owns its project-client parameter.
- `cli/src/daemon/launch/token.ts`: uses the launch-project client type directly, accepts the narrowed launch client and forwards worker capabilities and explicit grants.
- `cli/src/cli.ts`: removes the direct process `none` branch, updates usage, and rejects `--runtime none` as an unknown delegate option.
- `sdk/src/delivery/launch-recipe.ts`: removes `none` from the launch recipe runtime enum.
- `mcp/src/delegate-tools.ts`: removes `none` from the delegate schema and uses the shared Rex-unavailable hint.
- `cli/src/runtimes/rex-runner.ts`: replaces the `--runtime none` hint with Rex installation/start and `eight76 doctor` guidance.
- `cli/README.md`: documents `--runtime rex|t3`.
- Tests: `cli/src/daemon/runtimes/t3.test.ts`, `cli/src/daemon/delegate-recipe.test.ts`, `cli/src/daemon/delegations.test.ts`, `cli/src/daemon/rex-recipe-launcher.test.ts`, `cli/src/runtimes/rex-runner.test.ts`, `cli/src/daemon/launch/access.test.ts`, `cli/src/daemon/launch/token.test.ts`, `mcp/src/delegate-tools.test.ts`, `mcp/src/delegate-recipe.test.ts`, and `sdk/src/delivery/launch-recipe.test.ts`.

## Verification

| Check | Result |
| --- | --- |
| `pnpm --filter ./cli exec vitest run src/daemon/runtimes/t3.test.ts src/daemon/delegate-recipe.test.ts src/daemon/delegations.test.ts src/runtimes/rex-runner.test.ts src/daemon/rex-recipe-launcher.test.ts src/daemon/launch/access.test.ts src/daemon/launch/token.test.ts` | Passed: 7 files, 108 tests. |
| `pnpm --filter ./mcp exec vitest run src/delegate-tools.test.ts src/delegate-recipe.test.ts` | Passed: 2 files, 32 tests. |
| `pnpm --filter ./sdk exec vitest run src/delivery/launch-recipe.test.ts` | Passed: 1 file, 3 tests. |
| `pnpm --filter ./cli typecheck` | Passed. |
| `pnpm check:architecture` | Passed: `API source, Prisma ownership, package delegation and deployment entrypoint boundaries passed.` |
| `git diff --check` | Passed. |
| `pnpm --filter ./mcp typecheck` | Failed on an unrelated existing error in `mcp/src/docs-publication-tools.test.ts(71,5)`: `Property 'missing' is missing` in the mocked `docs_publication.list` response. |
| `pnpm --filter ./sdk typecheck` | Passed. |

## Deviations

- T3 has no supported `t3_thread_launch` environment parameter in the available MCP contract, so `buildWorkerEnv` is evaluated during launch preparation and validated but its child environment is not sent to T3. The token is not placed in the prompt or passed as an unsupported tool field; T3 continues to use its existing MCP transport.
- `pnpm --filter ./mcp typecheck` remains blocked by the pre-existing docs-publication test fixture error; no MCP docs-publication files were changed.

## Known limitations

The T3 launch path is verified against mocked T3 MCP tools and Projects clients, not a live T3 server.

## Follow-up actions

None. No commit was created.
