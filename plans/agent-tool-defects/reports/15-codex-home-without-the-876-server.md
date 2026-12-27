# Codex home without the 876 server

## Summary

Codex launches now add the canonical `876-projects` MCP command and args when the worker's Codex home does not define the server. When the section is already present, the command is unchanged. `forwardCodexMcpEnv` remains pure and receives a `serverMissing` boolean; the worker's `config.toml` is read by a caller-side helper.

## Changes

- Exported `tomlSection` from `cli/src/sync.ts` and reused it to check whether the Codex config defines the server.
- Added `codexMcpServerMissing(env)`, which resolves `CODEX_HOME` or `~/.codex`, reads `config.toml`, and treats a missing or unreadable file as missing without writing to it.
- Added the `serverMissing` boolean to `forwardCodexMcpEnv`. When true, it inserts `-c mcp_servers.876-projects.command=...` and `-c mcp_servers.876-projects.args=...` from `CANONICAL_PROJECTS_MCP` before `-c mcp_servers.876-projects.env_vars=...`.
- Updated every forwarding caller to pass the worker environment and the resulting boolean: delegation launches through `forwardInjectedEnv`, launch recipes, resumes, offline launches, and both interactive `run` paths.
- Added and updated tests covering a present section, a missing section, no config file, an unreadable config, and the caller command argument order.

## How it works now

Each Codex launch path reads the worker's effective environment. `codexMcpServerMissing(env)` resolves `CODEX_HOME` or `~/.codex`, reads `config.toml` with `readFileSync`, and passes the result through `tomlSection` from `sync.ts`. A readable file with `[mcp_servers.876-projects]` or `[mcp_servers."876-projects"]` leaves the command as before. A missing section, missing file, or unreadable file passes `serverMissing: true` to the pure `forwardCodexMcpEnv`, which adds the canonical command and args before `env_vars` so Codex receives a complete stdio server definition.

## Changed files

- `cli/src/sync.ts`
- `cli/src/harnesses/command.ts`
- `cli/src/harnesses/command.test.ts`
- `cli/src/daemon/launch/worker-env.ts`
- `cli/src/daemon/launch/worker-env.test.ts`
- `cli/src/daemon/delegations.ts`
- `cli/src/daemon/delegations.test.ts`
- `cli/src/daemon/launch-recipe.ts`
- `cli/src/daemon/resume-launch.ts`
- `cli/src/daemon/offline-launch.ts`
- `cli/src/daemon/run-command.ts`

## Verification

Ran from `/root/wt/pd-cli`.

| Check | Observed |
| --- | --- |
| `pnpm --dir cli exec vitest run src/harnesses/command src/sync --maxWorkers=2` before implementation | observed: failed as expected; 1 test file failed, 4 tests failed because `codexMcpServerMissing` did not exist, and 107 tests passed. |
| `pnpm --dir cli exec vitest run src/harnesses/command src/sync --maxWorkers=2` after implementation | observed: passed; 2 test files and 111 tests passed. |
| `pnpm exec prettier --write` on the changed TypeScript files | observed: completed. Unrelated pre-existing reflow in `cli/src/sync.ts` and `cli/src/harnesses/command.test.ts` was reverted to keep the diff focused. |

not run: typechecks, lint, other test files, builds, or live launch verification. The Brief named only the vitest command above.

876 workflows:

- observed: `docs.check` on the changed paths reported the existing `how-to:cli/launch-a-coding-tool` page as stale (draft) and left two open requirements: informational module coverage `module:cli/seed-sdk-cli` and contract overview coverage `overview:cli/@876/agent-runtime`. `completionBlocked` was false and no documentation pages were drafted or changed.
- observed: the first `projects_context` call timed out and succeeded on retry. `docs.check` without a project, and with project key `PROJ`, was refused; retrying with the authorized project ID succeeded.

## Deviations

None.

## Known limitations

- No live Codex worker was launched against a missing-server home; coverage is through unit and caller tests.
- Typecheck and lint were not run because the Brief specified only the vitest command.

## Follow-up actions

None for this Brief. The `docs.check` requirements remain open for Run-level documentation work; `completionBlocked` was false.
