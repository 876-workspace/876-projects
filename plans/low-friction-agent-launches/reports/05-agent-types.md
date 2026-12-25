# Agent types

## Summary

One table in `sdk/src/agent-types.ts` now defines each agent type: its name, Git rights, which files it edits, whether it needs packages, its parent rule, its authority and its instructions. `eight76 run`, `eight76 delegate`, `eight76 recipe` and the `delegate.start` workflow take `type` in place of `role`; the stored column and the API field stay `role`. The API resolves the type when it creates a delegation (built-in, `writer`, or a custom type from `delegation.agentTypes`), stores the base key as `role` and the key and name on the execution, and refuses an unknown type with the list. The launch prompt, the parent rule, read-only mode, the default route and the package step all read the definition. Settings > Agents & planning has an "Agent types" section, and the live view shows the type's name where it showed the role.

## Changes

### 1. The definitions

- `AGENT_TYPES` holds the seven rows of the Brief's table with `calledAs`, `bounds` (the line on what it may not do) and `instructions`. The implementer's text is today's worker text, unchanged; reviewers, verifiers and researchers are told not to change any file; the planner may change only `plans/`, the documenter (shown as "Writer") only documentation and records.
- `SHARED_AGENT_LINES` holds the `projects_context`, todo, check, report and refusal lines once. `buildLaunchPreamble` takes the definition and adds the check line only for a worker type that edits all files.
- `executionFunctionRoleToAuthority`, `DELEGATION_ROLES` and `EXECUTION_ROLES` read from the table.
- `resolveAgentType` turns a key, `writer` or a custom type into a definition, or an error that lists every type. `agentTypeForBriefKind` replaces the body of `roleForBriefKind`, which now calls it.

### 2. Launching with a type

- `--type` replaces `--role` in `eight76 run`, `eight76 delegate` and `eight76 recipe`; `delegate.start` takes `type`. `requestedAgentType` (CLI, also used by MCP) checks the name against the organization's types before anything is created. Without a name the API decides by the Brief's kind; a task is an implementer.
- The parent rule reads `type.parent` (`placeLaunch`), the launcher's ceiling reads `type.authority` (`resolveLaunchCapabilities`, T3 included), and `delegate.start` sends `independent` for a type with no parent. The `role === 'orchestrator'` checks these replaced are gone; the permission checks in the API and the MCP server stay.
- The API (`delivery.agent-type.ts`, `createDelegation`) resolves the type with the project's `delegation.agentTypes`, stores the base key as `role`, and stores `{ key, name }` as `runtimeConfiguration.agentType`. A re-attribution keeps it. A worker principal may not launch a type whose base has orchestrator authority, custom or not.
- A type that edits no files starts in the tool's read-only mode when its launch profile has one (`readOnlyFlags`: Claude Code `--permission-mode plan`, Codex `--sandbox read-only`); full access is then not added. Otherwise the launch warns in one line that only the instructions guard it.
- A type's default route (`harness:model` or a model) is tried before the routes of its role.
- Offline launches resolve the built-in types only and refuse a custom type until 876 Projects is reachable.

### 3. Changing types

- `delegation.agentTypes` (organization and project): per built-in type, extra instructions (at most 2,000 characters), default route and package need; custom types with key, name, base and the same fields, plus `commits: false` and narrower `edits`. The schema refuses a custom type that commits when its base may not, edits more than its base, reuses a built-in key or `writer`, or names any other field.
- Settings > Agents & planning (and project settings) show "Agent types": every type with what it may do, and an Edit sheet with the existing form components. Without `settings.edit` the list has no controls; the preferences API already refuses the write.

### 4. Installing packages

- `delegation.packageInstall` (organization, project, user): `install` (default), `ask` or `skip`. `packageStep` gives the table's answer; `--install` and `--no-install` (and `install` on `delegate.start`) win over the setting.
- `runWorkspaceInstall` picks the package manager from `packageManager`, else the lockfile (pnpm, npm, yarn, bun), and refuses with the reason when neither names one. Under the daemon it holds a lock per folder, so a second launch waits and finds the packages there. A failed install refuses the launch with the last 20 lines of its output.
- The daemon's status lists each launch that is installing packages ("installing packages in <folder>").
- A new worktree follows the same step: installed, refused for `ask`, or started with a warning.

### 5. Live view

- Session identity carries `typeName`: the stored name, else the built-in name of the role. The row and the chip show it where they showed the role; a custom type shows its own name even on the implementer base. No layout change.

## Changed files

- SDK: `agent-types.ts` (new), `agent-authority.ts`, `delegations.ts`, `delivery-enums.ts`, `ai-runtime.ts`, `preferences/catalog.ts`, `types/agent-sessions.ts`, `resources/agent-sessions.ts`, `agent-daemon/protocol.ts`, `ai-catalog/seed/harnesses/launch-profile.ts`, `launch-profiles.ts`, `guidance/seed.ts`, `guidance/agent-instructions.ts`, `package.json`, `public-exports.json`.
- CLI: `cli.ts`, `index.ts`, `native-worker-command.ts`, `harnesses/command.ts`, `daemon/delegations.ts`, `daemon/run-command.ts`, `daemon/launch-recipe.ts`, `daemon/launch-target.ts`, `daemon/preflight.ts`, `daemon/independent.ts`, `daemon/offline-launch.ts`, `daemon/offline-executions.ts`, `daemon/resume-launch.ts`, `daemon/runtimes/t3.ts`, `daemon/index.ts`, `daemon/commands.ts`, `daemon/launch/agent-type.ts` (new), `daemon/launch/packages.ts` (new), `daemon/launch/route.ts`, `daemon/launch/worker-prompt.ts`, `daemon/launch/workspace.ts`, `README.md`.
- MCP: `delegate-tools.ts`, `gateway/context.ts`, `docs-tool-text.ts`.
- API: `delivery/delivery.agent-type.ts` (new), `delivery.managed-delegation-service.ts`, `delivery.schemas.ts`, `delivery.execution-service.ts`, `brief-attempts.ts`, `agent-sessions/agent-session.mapper.ts`.
- Web: `features/preferences/agent-types-section.tsx` (new), `app/(app)/settings/agents/page.tsx`, `app/(app)/projects/[projectId]/settings/page.tsx`, `features/agents/presence/agent-row.tsx`, `execution-list.tsx`, `adapter.ts`, `types.ts`.
- Tests beside these files, and identity fixtures that gained `typeName`.

## Verification

| Check | Result |
| --- | --- |
| `cd sdk && npx vitest run` | 2,074 passed |
| `cd cli && npx vitest run` | 2,841 passed, 37 failed; all 37 fail on main (`fc585276`) too, 5 that fail on main pass here |
| `cd mcp && npx vitest run` | 1,123 passed |
| `cd apps/api && npx vitest run src/modules/delivery src/modules/agent-sessions src/modules/preferences src/modules/runtime` | 1,951 passed, 199 skipped (database tests) |
| `npx vitest run -c vitest.delivery-db.config.ts` on managed delegations, delegation lifecycle, agent sessions and one Brief, against a local migrated Postgres | 58 passed, 3 failed; the same 3 in `delivery.one-brief.integration.test.ts` fail on main |
| `npx vitest run src/features/agents src/features/preferences src/features/fleet src/features/home src/features/delivery src/app/(app)/settings src/app/(app)/projects/[projectId]/settings src/app/api/preferences` | 675 passed |
| `npx tsc --noEmit -p .` in `sdk`, `cli`, `mcp`, `apps/api` (after `pnpm generate`) and the root | No errors |
| New tests | every row through `run`, `delegate` and `delegate.start` (and `writer`); every cell of the package table (`packages.test.ts`, `route.test.ts`); custom types that widen their base; a worker refused a type on the orchestrator base at the API |
| Screenshots of the settings section on desktop and phone | Not run: the app needs a signed-in session against an API, which this environment does not have |

Existing tests whose expectations changed:

- `daemon/launch/route.test.ts`: `runLaunchPreflight` and `recheckWorkspaceInstall` take the package step instead of `allowed`/`install`; the cases now cover install, ask, skip and none.
- `daemon/preflight.test.ts` `runWorkspaceInstall`: the folder now has a `pnpm-lock.yaml`, since the install picks its package manager.
- `daemon/run-command.test.ts`, `daemon/independent.test.ts`, `mcp/src/delegate-tools.test.ts`: `--role`/`role` became `--type`/`type`.
- `sdk/src/resources/agent-sessions.test.ts` and identity fixtures across the CLI, MCP and web: `typeName` added.
- `cli/src/daemon/launch/worker-prompt.test.ts`: takes a definition instead of a role; the expected texts are unchanged.

## Deviations

- The Brief says the API "stores its key and name on the execution, using an existing JSON field". It is `runtimeConfiguration.agentType`, added to `executionConfigurationSchema`; re-attribution keeps it.
- "The parent rule reads the definition": the API does not force independence by type, because `--parent` keeps launching an orchestrator under a session as Phase 1 allows. The launchers decide by `type.parent`; the API checks authority.
- The CLI checks a custom type against the organization's setting before creating anything. A type set only on a project is checked by the API.
- "Show installing packages as the launch's state": shown in `eight76 daemon status`; the API's runtime states were left as they are, since a new state there is outside this Brief.
- A new worktree still installs with the worktree's own command (`detectWorktreeInstallCommand`, lockfile only); the step decides whether it runs.
- A project's `delegation.agentTypes` replaces the organization's whole value, as every preference resolves.

## Known limitations

- Only Claude Code and Codex have a read-only mode in their launch profiles; other tools rely on the instructions and say so. A verifier under Codex's read-only sandbox cannot write test caches; its checks may fail where they write files.
- Offline launches (876 Projects unreachable) take built-in types only.
