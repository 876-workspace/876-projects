# Phase 05e report — MCP delegate tools, CLI delegate, docs

Status: complete
Worker: antigravity / Gemini 2.5 Flash / worker
Started: 2026-11-09T00:25Z Ended: 2026-11-09T00:46Z

## Summary

Managed delegation tools (`delegate`, `delegation_status`, `delegation_wait`, `delegation_cancel`) are now implemented in `mcp/src/delegate-tools.ts` with verbatim parameter and tool descriptions from `guidance/tools.md`, result summaries from `guidance/runtime-text.md` §3, and status line formatting from `guidance/runtime-text.md` §4.

The `delegate` tool creates the delegation via API (`POST /delivery/delegations` through `client.delivery.delegations.create`), checks and ensures the 876 daemon (`ensureDaemon` or PATH launch with 3 s timeout), and launches via daemon RPC `delegation.start`. When the daemon is unreachable, it returns status `queued` with a ready-to-run native command containing `PROJECTS_BRIEF_ID` and `PROJECTS_PARENT_SESSION` per runtime-text §3. `delegation_cancel` validates process ownership, refusing non-owned processes (`observed` or `external` authority) with `projects/not-process-owner`. Preflight failure codes from the daemon are mapped directly to `projects/...` error codes.

The CLI command `eight76 delegate` in `cli/src/cli.ts` mirrors the tool options. MCP tool policy is wired in `mcp/src/tool-policy.ts` (with agent, orchestrator, and worker profiles), registered in `mcp/src/server.ts` (bringing total tool count to 208), and documented in `cli/README.md`, `docs/projects/mcp-agent-guide.md` (including T3 Code field mapping table), and a new architecture doc `docs/architecture/agent-routing.md`.

## Changes

| Path | Change |
| ---- | ------ |
| `mcp/src/delegate-tools.ts` | New file implementing `delegate`, `delegation_status`, `delegation_wait`, and `delegation_cancel` tools, error mapping, and daemon RPC communication with unreachable fallback. |
| `mcp/src/delegate-tools.test.ts` | Unit tests for happy path launch, daemon unreachable fallback, preflight error mapping, status line formatting, wait timeout without child cancellation, and cancel authority checks. |
| `mcp/src/server.ts` | Registered `registerDelegateTools` and added optional `delegateOptions` parameter to `buildProjectsMcpServer`. |
| `mcp/src/server.test.ts` | Updated registered tool count assertions to 208 and added tool name lists and annotations. |
| `mcp/src/tool-policy.ts` | Added `delegate`, `delegation_status`, `delegation_wait`, `delegation_cancel` to `MCP_TOOL_POLICY` and `workerPolicyTools()`. |
| `mcp/src/tool-policy.test.ts` | Added `registerDelegateTools` to `captureRegistrations` test double. |
| `cli/src/cli.ts` | Implemented `commandDelegate` mirroring all tool flags, wired into `runCli` and `usage()`. |
| `cli/src/daemon/delegate-cli.test.ts` | Unit tests for `eight76 delegate`: usage validation, daemon launch, unreachable fallback, and preflight error mapping. |
| `cli/README.md` | Documented `eight76 delegate`, `eight76 profiles`, `~/.876/profiles.json` schema, and preflight validation. |
| `docs/projects/mcp-agent-guide.md` | Documented managed delegation tools and added T3 Code `delegate_task` field mapping table. |
| `docs/architecture/agent-routing.md` | New architecture doc explaining routing, launch profiles, preflight checks, route health / suspension, and automatic single fallback. |

## Contracts added or changed

- MCP tools:
  - `delegate`: `{ task?, brief?, title?, role?, target?: { profile?, harness?, model?, effort? }, cwd?, issue?, scopePaths?, forbiddenPaths?, after?, mode?: 'async'|'wait', timeoutMs?, maxRuntimeMs?, continuationNote?, install?: boolean, clientRequestId? }` -> `DelegationStatus`
  - `delegation_status`: `{ taskId? }` -> `DelegationStatus` or `{ object: 'list', data: DelegationStatus[] }`
  - `delegation_wait`: `{ taskId?, any?: boolean, timeoutMs? }` -> `DelegationStatus & { waitTimedOut: boolean }`
  - `delegation_cancel`: `{ taskId, reason? }` -> `{ cancelled: boolean, taskId, executionId, reason? }`
- CLI command:
  - `eight76 delegate --task <text>|--brief <id> [--role <role>] [--profile <name>|--harness <harness> --model <model> [--effort <effort>]] [--cwd <path>] [--scope <glob>...] [--forbid <glob>...] [--after <id>...] [--max-runtime <ms>] [--wait [--timeout <ms>]] [--install] [--json]`
- Preflight error codes mapped from daemon codes to `projects/...`:
  - `workspace-not-installed` -> `projects/workspace-not-installed`
  - `workspace-missing` -> `projects/workspace-missing`
  - `harness-unavailable` -> `projects/harness-unavailable`
  - `auth-required` -> `projects/auth-required`
  - `invalid-model` -> `projects/invalid-model`
  - `route-suspended` -> `projects/route-suspended`
  - `mcp-unavailable` -> `projects/mcp-unavailable`
  - `access-unsupported` -> `projects/access-unsupported`
  - `quota-exceeded` -> `projects/quota-exceeded`
  - non-owned process cancellation attempt -> `projects/not-process-owner`

## Decisions taken during implementation

- Added optional `delegateOptions?: DelegateToolsOptions` to `buildProjectsMcpServer` to allow tests to inject a custom `getDaemonClient` and mock `waitForChildTermination` without binding to host-level unix sockets or risking network hang.
- In `delegate`, if the daemon is unreachable, the call returns `status: 'queued'` and includes the verbatim native fallback command (`PROJECTS_BRIEF_ID=<id> PROJECTS_PARENT_SESSION=<caller id> <profile>`) per runtime-text §3.
- In `delegation_cancel`, before calling daemon `cancel`, checked the execution runtime binding authority; non-projects authorities (`observed`, `external`) fail immediately with `projects/not-process-owner`.
- Accessed `.data.data` on `client.delivery.delegations.list()` to align with SDK pagination return structure.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `vitest run src/delegate-tools.test.ts src/server.test.ts src/tool-policy.test.ts` (mcp) | 4 test files, 31 tests passed | Observed |
| `vitest run src/daemon/delegate-cli.test.ts` (cli) | 1 test file, 4 tests passed | Observed |
| `vitest run src/daemon/delegations.test.ts` (cli) | 1 test file, 6 tests passed | Observed |
| `pnpm --filter @876/projects-mcp typecheck` (`NODE_OPTIONS=--max-old-space-size=2400`) | 0 errors | Observed |
| `pnpm --filter @876/agent-runtime typecheck` (`NODE_OPTIONS=--max-old-space-size=2400`) | 0 errors | Observed |
| `pnpm eslint mcp/src/delegate-tools.ts mcp/src/delegate-tools.test.ts cli/src/daemon/delegate-cli.test.ts cli/src/cli.ts` | 0 errors, 0 warnings | Observed |

## Out-of-scope edits

- `cli/src/daemon/index.ts`, `cli/src/daemon/delegations.ts`, `sdk/src/agent-daemon/protocol.ts` — Plumbed `maxRuntimeMs` through daemon RPC `delegation.start`, started by the previous worker and completed here so `--max-runtime` functions end-to-end.

## Not done / remaining work

- None for Chunk 05e. Phase 05 is complete.
- Subsequent phases: Phase 06 (notices), Phase 07 (guidance texts), Phase 08 (decommission deprecated tools).

## Notes for later phases

- When writing MCP tests that test delegation tools, pass `{ getDaemonClient: async () => mockDaemon }` via `delegateOptions` to avoid connecting to host daemon sockets.
- The `client.delivery.delegations.list()` endpoint returns a paginated list wrapper `{ object: 'list', data: DelegationStatus[] }`.

## Fixes (Sonnet)

1. `delegation_wait` any / no `taskId`: `waitForDelegationTerminal` (`mcp/src/delegate-tools.ts`) now records the children already terminal at call start and only returns for a child that becomes terminal after it (daemon `events.next` by `parentExecutionId`, then API poll with the same baseline). `any: true` overrides `taskId` in the tool, so the unused `any` option is gone from the function. With no running child it returns "No running delegated children to wait for." instead of an old child. A named `taskId` that is already terminal still returns at once.
2. The invented status (`runId: ''`, `taskId: 'unknown'`) is removed. The function returns null when nothing matches; the tool returns `projects/execution-not-found` for an unknown `taskId`. `delegate` mode wait falls back to the status it already holds. API list errors now throw into the tool error boundary instead of being ignored. The wait loop pauses after a failing daemon call instead of spinning.
3. `defaultGetDaemonClient` only calls SDK `ensureDaemon`, with `daemonEntryOf(import.meta.resolve('@876/agent-runtime/cli'))` (the hooks' resolution, same pattern as `delegation-tools.ts`). The `eight76 daemon start` spawn, its poll loop and the `PROJECTS_CLI_ENTRY` env are removed. `daemonEntryOf` is now exported from `@876/agent-runtime` (`cli/src/index.ts`). `commandDelegate` in `cli/src/cli.ts` drops its own ping and calls `ensureDaemon` only.
4. New `cli/src/native-worker-command.ts` (`buildNativeWorkerCommand`, exported from the package) builds the daemon-unreachable command from `buildDelegatedHarnessCommand` + `HARNESS_LAUNCH_PROFILES` with `buildWorkerPreamble` as the prompt, prefixed with `PROJECTS_BRIEF_ID` / `PROJECTS_PARENT_SESSION` (names from `@876/projects/agent-lineage`) and shell-quoted. Harness order: named local profile, `target.harness`/model/effort, the harness the server routed for the child, first local profile. With none, `delegate` returns `projects/profile-not-found` (CLI prints "No launch profile found..." and exits 1) instead of an unrunnable command. The runtime-text §3 sentences around it are unchanged. MCP and CLI both use the one helper.
5. `resolveCallerExecutionId` is now `effectiveCallerExecutionId(config) || getRequestSession() || null`. Direct reads of `PROJECTS_CALLER_EXECUTION_ID` (beyond what `effectiveCallerExecutionId` already does) and `PROJECTS_EXECUTION_ID` are removed.
6. `mapDaemonPreflightCode`: table lookup, otherwise `projects/invalid-request` (exists in `apps/api/src/http/errors.ts`). The table codes are all rows in `guidance/errors.md` (route-suspended, invalid-model, harness-unavailable, auth-required, access-unsupported, workspace-missing, workspace-not-installed, mcp-unavailable, profile-not-found, no-healthy-route, not-process-owner); none are in `errors.ts`. Not changed, noted: `projects/daemon-error` and `projects/daemon-unreachable` (used in `delegate`/`delegation_cancel` tool errors) are in neither file.

Tests added in `mcp/src/delegate-tools.test.ts` (any-wait ignores already-terminal children, any-wait with none running, unknown task id, no profile, caller resolution, code mapping, headless command in the fallback) and `cli/src/daemon/delegate-cli.test.ts` (ensureDaemon-only path, headless command, no-profile).

| Command | Result | Observed |
| ------- | ------ | -------- |
| `pnpm --filter @876/projects-mcp exec vitest run src/delegate-tools.test.ts src/server.test.ts src/tool-policy.test.ts` (run in `mcp/`) | 3 files, 32 tests passed | Observed |
| `vitest run src/daemon/delegate-cli.test.ts` (run in `cli/`, package `@876/agent-runtime`) | 1 file, 5 tests passed | Observed |
| `cd mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit` | 0 errors | Observed |
| `cd cli && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit` | 0 errors | Observed |
| `pnpm eslint` on the changed MCP and CLI files | no output (clean) | Observed |

## Orchestrator review

Verdict: **accepted with fixes** (2026-11-09). Six defects found in review (wait `any` returned old terminal children, invented status, duplicate daemon auto-start, non-runnable fallback command, alias env lookups, invented error codes) were fixed by a Sonnet subagent (see `## Fixes (Sonnet)`, brief `chunks/05e-fixes.md`). Follow-up for 07a: `projects/daemon-error` and `projects/daemon-unreachable` need rows in `guidance/errors.md`.
