# Phase 4c report: CLI hooks, launcher and delegation text

Status: final for CLI scope; one unrelated typecheck error.

## What changed
- `cli/src/integration/hook-normalize.ts`, `hook-run.ts`, `hook-config.ts`, `hook-notices.ts`, `hook-client.ts` (no change needed), `cli/src/cli.ts` (text only), `cli/src/daemon/{delegations,fleet-command,usage-probe}.ts`, `cli/src/release.ts`, and tests `integration.test.ts`, `hook-lineage.test.ts`, `hook-notices.test.ts`, `delegations.test.ts`, `delegate-cli.test.ts`, `taps/codex-stream.test.ts`, fixture `daemon/taps/__fixtures__/codex-exec.jsonl`.
- `mcp/templates/hooks/{claude-code/settings.example.json,cursor/hooks.example.json,opencode/eight76.plugin.js}`: the in-sync test (`integration.test.ts` "hook templates stay in sync with the generator") compares these with `hook-config.ts`, so they changed together (4b-owned paths).

## Confirm first
- Patterns found: Claude/Codex PostToolUse matcher `mcp__.*876.*__session_start`; Cursor `MCP:.*session_start`; opencode plugin regex `/todowrite|session_start/`; `isSessionStartTool` and `isDelegateTool` in `hook-normalize.ts` matched tool-name suffix `session_start` / `delegate` with `876` in the name.
- Launcher "connected": no tool-name rule in `cli`. `hook-run.ts:901` calls `api.connected` on the session's first hook, and the daemon (`engine.ts:1000`) just reads `runtimeStatus`. The tool-name-dependent part is `mcp/src/handlers.ts:3079` (mcp/src, not edited): it sets `connected` on the first call of specific tools; it must accept any `projects_*` tool (agent-text section 8).
- `hook-config.ts` writes the Claude PreToolUse matcher `Bash` and `Agent|Task`; the todo/session matcher is a PostToolUse one.

## Behaviour changes
- `hook-config.ts:41-43` `TODO_MATCHER_CLAUDE`/`TODO_MATCHER_CODEX`: `mcp__.*876.*__session_start` -> `mcp__.*876.*__projects_session` (matches agent-text section 8; the Claude line is exactly `TodoWrite|TaskCreate|TaskUpdate|mcp__.*876.*__projects_session`).
- `hook-config.ts:82` (Cursor): `MCP:.*session_start` -> `MCP:.*projects_session`.
- `hook-config.ts:~303` (opencode plugin): `/todowrite|session_start/` -> `/todowrite|projects_session/`.
- `hook-normalize.ts` `isSessionStartTool(toolName, toolInput)`: name ends `projects_session` AND `toolInput.action === 'start'` (was name ends `session_start`).
- `hook-normalize.ts` `isDelegateTool(toolName, toolInput)`: name ends `projects_workflow` AND `toolInput.name === 'delegate.start'` (was name ends `delegate`).
- `hook-normalize.ts` notices event now carries `toolInput` so the delegating-window check can read it; `hook-run.ts:476` and `:1062` pass it.
- Every `projects_session` call fires the todo hook (was only start); the handler still only binds on `action: start`.

## Text
- Hook lines (`hook-run.ts:338-341`), notices hook (`hook-notices.ts:26`), worker launch prompt (`delegations.ts:169,178`), `cli.ts:812,871`, `release.ts:296`, `fleet-command.ts:161`, `usage-probe.ts:469` rewritten per agent-text section 7. `projects_context(brief=...)` call syntax became "projects_context with brief".
- `cli/src/daemon/__tests__/acceptance/*.sh` mention `fleet_status` (manual acceptance text): left unchanged, they are operator notes (use `eight76 fleet`).

## Decisions made
- Codex tap fixture: tool `issue_get` -> `projects_read` with `resource: "issue"` argument; test expects `876.projects_read`.
- `sdk/src/runtime/__fixtures__/**`: contain no tool-call events; matches were text and recorded source patches. Left unchanged.
- `scripts/claude/**`: only the `eight76 delegate` CLI command, not a tool; unchanged.

## Checks
- `pnpm --dir cli exec vitest run src/integration src/daemon src/delegation.test.ts` -> 75 files, 777 passed, 1 skipped -> observed
- `pnpm --dir cli exec vitest run src/daemon/taps` -> 54 passed -> observed
- `pnpm --dir cli typecheck` -> one error, `src/release.test.ts(105,3)` (`publicChangelog` optional vs required in a ReleaseUnit literal); that file and type are not touched by this phase -> observed, unrelated
- legacy-name `rg` over `cli/src scripts/claude sdk/src/runtime/__fixtures__` -> remaining hits are the verb "delegate", the CLI command `eight76 delegate`, the kind `'delegate'`, `fleet_status` in acceptance shell notes -> observed

## TODO(guidance)
- None.

## For mcp/src (not edited)
- `mcp/src/handlers.ts:3079`: `runtimeStatus: 'connected'` must be set on the first call of any tool whose bare name starts with `projects_`.
- `mcp/src/capture/hook-normalizers.ts` mentions `session_start`: check it against the new tool names.
