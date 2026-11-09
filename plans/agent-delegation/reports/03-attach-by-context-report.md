# Phase 03 report — Attach by context

Status: complete
Worker: Claude Code / Sonnet 5.5 (continued a Codex attempt that ran out of usage; its edits were reviewed and kept)
Started: 2026-11-08 Ended: 2026-11-08

## Summary

Child agents now attach by context. Claude Code SessionStart appends `export PROJECTS_PARENT_SESSION=claude-code:<id>` once to `CLAUDE_ENV_FILE`; every harness SessionStart registers its harness pid in `~/.876/pids/<pid>.json`. Lineage resolves managed execution, then `PROJECTS_PARENT_SESSION`, then process ancestry, then none (lazy root, unchanged); a parent starts the child immediately with `parent`, own `nativeRef` and `briefId`. PreToolUse Bash records delegate launch intents used to title the child. SessionEnd writes a synthetic recovery report for a child without a report and deletes the pid entry. MCP adopts the execution from the pid registry at startup; `brief_context` is now an idempotent join (attempts endpoint, adopt execution, update pid entry, runtime-update `connected`, fail-open with a warning).

## Changes

| Path                                                                               | Change                                                                                                                                                                             |
| ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| sdk/src/agent-lineage.ts (+test), sdk/package.json                                 | Lineage module and `./agent-lineage` export (also `removePidEntry`; `io` injectable last arg)                                                                                      |
| sdk/src/agent-session-state.ts                                                     | Launch intent shape (`kind: 'delegate'`, `harness`, `agentId`, `matched`)                                                                                                          |
| sdk/src/types/agent-sessions.ts, resources/agent-sessions.ts                       | `report.isRecovery` optional field                                                                                                                                                 |
| cli/src/integration/hook-run.ts, hook-normalize.ts, hook-client.ts, hook-config.ts | SessionStart registration/env file/lineage attach, delegate intents, recovery at SessionEnd, `connected`/`recover` client calls, installed GUIDANCE_NUDGE and ACTIVE_LINE variants |
| cli/src/integration/{integration,hook-lineage}.test.ts                             | Tests; mocks now implement `connected`/`recover`                                                                                                                                   |
| mcp/src/agent-session-tools.ts, server.ts                                          | `adoptPidSession` on initialized; session_start description (verbatim)                                                                                                             |
| mcp/src/handlers.ts, schemas.ts, tool-definitions.ts, tool-policy.ts               | `brief_context` join, description/param text verbatim, non-read-only idempotent annotations, output `attempt`/`attempts`                                                           |
| mcp/templates/hooks/opencode/eight76.plugin.js                                     | GUIDANCE_NUDGE text                                                                                                                                                                |
| mcp tests, docs/projects/mcp-agent-guide.md                                        | Tests and docs                                                                                                                                                                     |

## Contracts added or changed

Env: `PROJECTS_PARENT_SESSION` (`agex_…` or `<harness>:<id>[#agent]`), `PROJECTS_BRIEF_ID`. Files: `~/.876/pids/<pid>.json` (0600, atomic). MCP `brief_context` output adds `attempt`, `attempts`. Hook client adds `connected(id)` and `recover(id, cwd)` (sourceRef `hook:recovery:<executionId>`, kind `recovery`, status `partial`).

## Decisions taken during implementation

- ACTIVE_LINE uses the Brief id where the guidance says `{briefKey}` (the hook has no key without a network call) and `session <parentExecutionId>` for `{parentLabel}` (no parent title is known locally).
- A child with an execution-id parent stores that id in `parentNativeId` so SessionEnd knows it is a child; `recover` re-checks `parentId` and `report` on the server.
- Restored the old early return for a subagent whose parent has no session.
- Per-harness SessionStart events were not changed in `hook-config.ts` (existing SessionStart/session.created events used).

## Verification

| Command                                                                    | Result             | Observed / not run / could not run here |
| -------------------------------------------------------------------------- | ------------------ | --------------------------------------- |
| cli vitest run src/integration                                             | 79 passed          | observed                                |
| sdk vitest run src/agent-lineage.test.ts                                   | 7 passed           | observed                                |
| mcp vitest run agent-session-tools.test.ts handlers.delivery.test.ts       | 72 passed          | observed                                |
| mcp tsc --noEmit                                                           | clean              | observed                                |
| cli tsc --noEmit                                                           | clean              | observed                                |
| eslint on main changed source files                                        | clean              | observed                                |
| sdk/api tsc                                                                | not run (host OOM) | not run                                 |
| Manual `env \| grep PROJECTS_PARENT_SESSION` in a live Claude Code session |                    | not run                                 |

## Out-of-scope edits

sdk/src/types/agent-sessions.ts and resources/agent-sessions.ts (`isRecovery`), needed by the recovery check; opencode plugin nudge text.

## Not done / remaining work

- Orchestrator: manual live check of the env var; install hooks.
- `isRecovery` must be produced by the API (Phase 02 owns it); the hook only reads `session.report`.
- SDK tests do not cover each harness's node-hosted cmdline beyond codex.

## Notes for later phases

`resolveLineage`, `findHarnessPid`, `readPidEntry`, `updatePidEntry`, `removePidEntry` in `@876/projects/agent-lineage`; MCP `getCurrentPidEntry`/`adoptPidSession` in agent-session-tools.ts.

## Orchestrator review

Verdict: **accepted with fixes** (2026-11-08). Codex started the phase and ran out of usage; a Sonnet (medium) subagent finished it from Codex's edits.

Fixes made by the orchestrator:

- Removed `isRecovery` from the SDK session report type and schema: nothing produced or read it.
- One parent input: the hook client and `ensureSession` accepted both `parentSessionId` and a separate lineage parent and converted between them in two places. Both now take only `parent: { sessionId } | { nativeRef }` (D17: no dual fields); tests updated.
- New `parentInput()` in `sdk/src/agent-lineage.ts` replaces two copies of the lineage-parent → API-parent conversion (hook and MCP).
- `brief_context`: a failed `connected` runtime update no longer reports the whole join as failed. Sessions without a runtime binding (every session until the Phase 04 daemon binds them) would otherwise always show the warning. It is now best effort.
- Added to the Phase 04 brief: skip the hook's SessionEnd recovery report when the daemon watches the session (D06 order).

Decision on the ACTIVE_LINE placeholders: accepted as built. The hook shows the Brief id and `session <parent id>` where the guidance names `{briefKey}`/`{parentLabel}`; adding them to the session-start response is not worth an API change now.

Checks (all observed): CLI `vitest run src/integration` → 79 passed; SDK `vitest run src/agent-lineage.test.ts` → 7 passed (with `src/types src/resources/agent-sessions.test.ts` → 81); MCP `vitest run src/agent-session-tools.test.ts src/handlers.delivery.test.ts` → 72 passed; MCP `tsc --noEmit` → 0 errors; CLI `tsc --noEmit` → 0 errors; `pnpm agent-tools:build` → ok. Not run: the live check that a Claude Code Bash command sees `PROJECTS_PARENT_SESSION` (needs a new Claude Code session with the rebuilt hooks; part of the Phase 11 smoke).
