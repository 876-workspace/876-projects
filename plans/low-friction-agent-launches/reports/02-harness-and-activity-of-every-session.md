# Harness and activity of every session

## Summary

Every session now carries one name for its tool, the catalog key, from the SDK's single list of launch profiles, and a migration rewrites the names already stored. The fleet board accepts updates that include Rex workers again. Activity is no longer refused when a session moves to another project or names its tool differently from its observer, and the daemon registers a new observer when the old one has stopped. Progress counts runtime, tool and hook activity, a session without an observer reads `unknown`, and the process stale limit follows from the heartbeat. OpenCode 1.x plugins send the model with its provider, and setup keeps one managed copy across `plugin/` and `plugins/`.

## Changes

### 1. Fleet board updates

- `admissionContext` in `cli/src/daemon/engine.ts` builds each `live` entry from `key`, `pid` and `startTime` only. The test parses the request with `claimExecutionRequestSchema` while a Rex worker with an extra `executionId` is present, and fails without the fix.
- Other strict-schema sends checked: board rounds, finishes, holds and capacity are built field by field in the daemon; runtime events are built by `toRuntimeIngest` and stripped by `sanitizeRuntimeEventsBody`; the machine heartbeat is built and retried without keys the server names as unrecognised (`withoutUnrecognizedKeys`). No other send passes an object it did not build.
- `eight76 fleet board` reads the leases the API stores, so the Rex workers count once the update is accepted. Checked by reading the code, not against a live board.

### 2. One list of tools and one name for each

- New `sdk/src/ai-catalog/seed/harnesses/harness-names.ts`: `normalizeHarnessName`, `launchHarnessId` (moved from `cli/src/harness.ts`) and `harnessCatalogKey`, which returns the catalog key for a launch name, catalog key, binary or MCP client name in any case and with any separators, or the name as given in lower case.
- `sdk/src/agent-lineage.ts`: `HarnessKey`, `harnesses`, process names, `matchHarnessProcess` and `harnessRefKey` are derived from the launch profiles. Gemini stays as a hook-only tool, because its hooks and old `gemini:` session references still exist. Grok, Kilo, Cline, Muse and Copilot are recognised from their processes.
- `harnessFromEnv` only reads variables that a tool's documentation or source shows it sets, with the source in a comment.
- The MCP server's private tool lists (`harnessKey`, `toPidHarnessKey`, `toApiHarness`, its own `matchHarnessProcess`) are deleted and use the SDK. OpenCode's client name alone names the tool.
- The API stores the catalog key wherever a session, execution, binding, launch or attempt names a tool (session and delivery schemas, managed delegations, native references, binding and observer services). `runtime.identity.ts` is deleted.
- Model rules and execution rules compare tool names by catalog key, so a rule written as `codex` still matches a launch stored as `codex-cli`.
- Migration `20261225000000_store_harness_catalog_keys` rewrites the stored names in `projects_executions.harness_key`, `projects_harness_sessions.harness_key`, `projects_execution_runtime_bindings.harness`, `projects_execution_launch_provenance.requested_harness` and `resolved_harness`, `projects_run_dispatch_attempts.harness` and `projects_runtime_observer_instances.harness_key`, and lowers unknown names. An observer row whose new name would collide with an existing one for the same session keeps its old name. Session references are left alone. It also adds `projects_runtime_observer_instances.moved_from_project_id`.

### 3. A session without a tool

- A reported tool, model or version already fills only what the session lacks and never replaces an observed one (`agent-session.service.ts`, identity sources). No change was needed.
- A failed launch already stores the tool that was asked for when its execution is created.
- The live view shows "Not started" instead of "Unknown harness" for a launch that failed before a tool was chosen (`launchFailed` on the presence row).

### 4. OpenCode

- OpenCode 1.x (https://opencode.ai/v1/docs/plugins/): local plugins load from `.opencode/plugins/` and `~/.config/opencode/plugins/`; a plugin is `async ({ project, client, $, directory, worktree }) => hooks`. Events: `command.executed`, `file.edited`, `file.watcher.updated`, `installation.updated`, `lsp.client.diagnostics`, `lsp.updated`, `message.part.removed`, `message.part.updated`, `message.removed`, `message.updated`, `permission.asked`, `permission.replied`, `server.connected`, `session.created`, `session.compacted`, `session.deleted`, `session.diff`, `session.error`, `session.idle`, `session.status`, `session.updated`, `todo.updated`, `shell.env`, `tool.execute.before`, `tool.execute.after` and the `tui.*` events.
- OpenCode 2.x (https://opencode.ai/docs/build/plugins, https://opencode.ai/docs/migrate-v1/): a plugin is `Plugin.define({ id, setup(ctx) })` from `@opencode/plugin`, events come from `ctx.event.subscribe` (`session.idle` is shown), tools are hooked with `ctx.tool.hook("execute.before", ...)`, and "V1 plugin implementations do not run in V2". 2.x reads `.opencode/plugin/` and `.opencode/plugins/`.
- `opencodePluginSource` and the template send the model as `providerID/modelID` when a provider is given (for example `deepseek/deepseek-chat`). The 1.x plugin is unchanged otherwise.
- `eight76 setup` keeps one managed copy and removes other managed copies from `plugin/` and `plugins/` (those that start with the "Managed by" line or run `npx -y eight76`); it never removes a file it did not write. `eight76 doctor` warns when more than one managed copy exists.

### 5. Activity that is refused

- Cause proven with failing ingest tests: an event naming the session's first project after the session moved, and an event naming the tool as `claude` while the observer stores `claude-code`. Both are fixed.
- When the authorised session update moves a session to another project, `moveRuntimeProject` moves its open bindings and their observers and records the old project in `moved_from_project_id`; events naming either project are accepted. An event for a third project is still refused, and the existing cross-session and cross-execution tests are kept.
- When the API refuses a session's events because its observer stopped (`runtime-observer-not-found`, `runtime-credential-invalid` or `runtime-binding-invalid`), the outbox drops every queued batch of that observer with one log line, and the engine has the tap register a new observer for the events that follow while the process is alive.

### 6. Progress and stalled

- `progressStatus` also counts the newest runtime event, tool call and MCP or hook activity. A session whose tool has no observer reads `unknown`, never `no_progress`, and its files read as unknown (`filesTouched.count` is `null`) instead of 0. The digest's quiet query counts the same activity.
- `AGENT_PROCESS_HEARTBEAT_MS` (5 minutes) is shared by the daemon and the API; `AGENT_PROCESS_STALE_MS` is two missed beats plus one minute (11 minutes). The daemon still sends the heartbeat every 5 minutes. The unused `AGENT_PROCESS_LOST_MS` (10 minutes, shorter than the new stale limit) is deleted.

## Changed files

- `sdk/src/ai-catalog/seed/harnesses/harness-names.ts` (new), `sdk/src/ai-catalog/seed/index.ts`, `sdk/src/agent-lineage.ts`, `sdk/src/agent-lineage.test.ts`, `sdk/src/delegation-policy.ts`, `sdk/src/types/agent-sessions.ts`, `sdk/src/types/agent-sessions.test.ts`
- `apps/api/prisma/migrations/20261225000000_store_harness_catalog_keys/migration.sql` (new), `apps/api/prisma/schema/runtime.prisma`
- `apps/api/src/modules/agent-sessions/`: `agent-session.mapper.ts`, `agent-session.mapper.test.ts`, `agent-session.schemas.ts`, `agent-session.service.ts`, `agent-session.service.test.ts`, `agent-session.tree-repository.ts`
- `apps/api/src/modules/delivery/`: `delivery.execution-policy.ts`, `delivery.execution-service.ts`, `delivery.managed-delegation-service.ts`, `delivery.schemas.ts`, `__tests__/delivery.managed-delegation-service.test.ts`
- `apps/api/src/modules/runtime/`: `index.ts`, `runtime.binding.service.ts`, `runtime.identity.ts` (deleted), `runtime.ingest.service.ts`, `runtime.observer.service.ts`, `runtime.repository.ts`, `__tests__/runtime.capabilities.test.ts`, `__tests__/runtime.ingest.service.test.ts`
- `cli/src/cli.ts`, `cli/src/harness.ts`, `cli/src/harness.test.ts`, `cli/src/model-catalog.ts`, `cli/src/models-command.ts`, `cli/src/native-worker-command.ts`
- `cli/src/daemon/`: `api.ts`, `api.test.ts`, `delegations.ts`, `engine.ts`, `engine-board.test.ts`, `heartbeat.ts`, `index.ts`, `launch-recipe.ts`, `launch-tap.ts`, `launch-target.ts`, `offline-launch.ts`, `outbox.ts`, `outbox.test.ts`, `preflight.ts`, `resume-launch.ts`, `run-command.ts`, `taps/runner.ts`, `taps/runner.test.ts`
- `cli/src/integration/`: `doctor.ts`, `hook-config.ts`, `opencode-plugin.test.ts`, `setup.ts`, `setup.test.ts` (new); `cli/src/runtimes/rex-forwarder.test.ts`
- `mcp/src/agent-session-tools.ts`, `agent-session-tools.test.ts`, `client-identity.ts`, `client-identity.test.ts`, `work-session.ts`, `mcp/templates/hooks/opencode/eight76.plugin.js`
- `src/features/agents/presence/adapter.ts`, `agent-row.tsx`, `agent-row.test.tsx`, `types.ts`, `src/features/agents/fleet/runtime-activity-model.ts`, `fleet/group-by-user.test.ts`, `src/features/agents/agents-page.test.tsx`

## Verification

| Check | Result |
| --- | --- |
| `cli: pnpm exec vitest run` (whole suite) | 44 failed, 2583 passed. Main has 42 failures. Of the new ones, `engine-board.test.ts` "defers a granted reservation" and `hook-requests.test.ts` "works offline" pass when run alone, three times each, here and on main; they fail only under the full suite's load. `session-artifacts.test.ts` "unverified harness" was a real fault and is fixed |
| `cli: pnpm exec vitest run src/daemon/outbox.test.ts src/daemon/api.test.ts src/daemon/launch-tap.test.ts src/daemon/taps src/daemon/engine* src/daemon/heartbeat.test.ts src/daemon/session-artifacts.test.ts` | passed |
| `cli: pnpm exec vitest run src/integration/opencode-plugin.test.ts src/integration/setup.test.ts` | passed |
| `cli: pnpm typecheck` | passed |
| `sdk: pnpm exec vitest run` | 2055 passed |
| `sdk: pnpm typecheck` | passed |
| `mcp: pnpm exec vitest run` | 1028 passed |
| `mcp: pnpm typecheck` | passed |
| `apps/api: pnpm generate && pnpm typecheck` | passed |
| `apps/api: pnpm exec vitest run src/modules/runtime src/modules/agent-sessions` | 319 passed, 28 skipped |
| `apps/api: pnpm exec vitest run src/modules/delivery` | 640 passed, 8 skipped |
| Web: `tsc --noEmit` | passed |
| Web: `vitest run src/features` | 2366 passed after the two stale-heartbeat fixtures below |
| Migration on an empty database (`prisma migrate deploy`, Postgres 16) | applied |
| Migration on a database with old names (all earlier migrations, rows with `claude`, `grok`, `codex`, `kilo`, `cursor-agent`, `agy`, `copilot`, `warp`, `Some Tool`, a colliding observer pair, then this migration) | applied; names became `claude-code`, `grok-build`, `codex-cli`, `kilo-code`, `cursor`, `antigravity`, `github-copilot`, `warp-agent`, `some tool`; the colliding observer kept `claude` |

Existing tests whose expectation changed:

- `sdk/src/types/agent-sessions.test.ts`: `AGENT_PROCESS_STALE_MS` is 660000 instead of 180000, and the expectation of `AGENT_PROCESS_LOST_MS` is removed with the constant.
- `apps/api/.../agent-session.service.test.ts`: "tracks progress independently of server activity" now gives the session an observer to read `no_progress` and checks `unknown` without one; "reports no progress for a live execution" gives the root an observer; "uses the same liveness projection" uses a heartbeat 661 s old for the stale row.
- `apps/api/.../agent-session.mapper.test.ts`: a session without runtime inputs has `filesTouched.count` null.
- `apps/api/.../delivery.managed-delegation-service.test.ts`: the execution rules receive `codex-cli`, the stored catalog key.
- `mcp/src/client-identity.test.ts` and `agent-session-tools.test.ts`: the MCP server reports `codex-cli` instead of `codex`.
- `cli/src/daemon/api.test.ts`: a mint refused with `runtime-observer-not-found` is marked `observerGone`.
- `src/features/agents/fleet/group-by-user.test.ts` and `agents-page.test.tsx`: the stale process's heartbeat is 661 s old instead of 181 s.

## Deviations

- Gemini has no launch profile but is kept as a hook-only tool in the SDK, because its hooks and existing `gemini:` session references need it.
- The migration keeps the old name on an observer row whose rewrite would break the unique key of its session, instead of deleting either row.
- OpenCode 2.x: its pages do not document the payload fields for the session id, model and provider, and 2.x does not run 1.x plugins. A 2.x plugin is not generated and the 1.x plugin is left as it is. A 2.x plugin needs those fields from OpenCode's source or a recorded 2.x event.
- Tests against recorded events cover 1.x only, for the same reason.
- Fleet board showing the Issue of each Rex worker was checked by reading the code, not on a live board.

## Known limitations

- Rows written by an old daemon or MCP server after the migration may carry old names until those clients update; the API normalises names on every write, so only rows written past the API (none known) would stay old.
- Prettier reports many touched files as unformatted; they were already unformatted on main, so they were left as they are.
