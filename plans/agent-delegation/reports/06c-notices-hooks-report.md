# Phase 06c report — Claude Code hook notices and harness coverage

Status: complete
Worker: Claude Code / Sonnet 5.5 / low
Started: 2026-11-09 01:55 UTC Ended: 2026-11-09 02:08 UTC

## Summary

Sessions that delegate now receive the notice block as hook context. A new synchronous, catch-all Claude Code `PostToolUse` entry (`PostToolUseNotices`) reads only the local session state and returns `''` without network unless the session has open sub-agent children or a `delegating: { until }` flag from the last 24 h. Active sessions ask the daemon (`notices.unseen`, then `notices.seen`) and fall back to the API inside one 1.5 s budget. `UserPromptSubmit` returns the same block. `Stop` returns the Stop lead line plus terminal notices (`child.exited`, `child.lost`, `route.suspended`) once; it does nothing when `stop_hook_active` is true, and a notice is only delivered after the server's `seen` call claimed it, so the same notices are never delivered twice (also not across the MCP appender and hooks). Gemini CLI (`AfterTool`, `BeforeAgent`) and Cursor (`postToolUse`) get the same mechanism where their contracts are documented. The coverage table (harness x mechanism) is in `docs/architecture/harness-capture-contracts.md`.

## Changes

| Path | Change |
| ---- | ------ |
| `cli/src/integration/hook-notices.ts` (new) | `isDelegating`, `delegatingUntil`, `noticeBlock` (daemon first, API second, 1.5 s budget, claim-based delivery), `STOP_NOTICE_LEAD` (runtime-text §5 verbatim), `TERMINAL_NOTICE_KINDS`. |
| `cli/src/integration/hook-run.ts` | `handleNotices` (offline fast path), `noticeContext` (per-trigger harness table), notices on `prompt` and Stop (`identity` with `stop`), `delegating` set on delegate launch intent and when a child attaches to its parent, `contextOutput` maps `tool` -> PostToolUse/AfterTool and `identity` -> Stop. |
| `cli/src/integration/hook-config.ts` | `MatcherEntry.arg`; notice-only entries: Claude `PostToolUse` (sync, no matcher, `PostToolUseNotices`), Cursor `postToolUseNotices`, Gemini `AfterToolNotices`. |
| `cli/src/integration/hook-normalize.ts` | New `notices` event kind (`posttoolusenotices`/`aftertoolnotices`), `stop: { hookActive }` on Stop identity events, `isDelegateTool`. |
| `cli/src/integration/hook-client.ts` | `HookSessionApi.unseenNotices` / `markNoticesSeen` (API fallback). |
| `sdk/src/agent-session-state.ts` | `delegating?: { until }` flag. |
| `cli/src/integration/hook-notices.test.ts` (new) | 13 tests: inactive offline, daemon-first, API fallback, children, delegate-tool flag, unclaimed not delivered, sub-agent skipped, Gemini/Cursor shape, UserPromptSubmit, Stop once / `stop_hook_active` / inactive, hook entry shape. |
| `cli/src/integration/hook-lineage.test.ts`, `integration.test.ts` | Mocks gained the two notice methods; `delegating` assertions; PostToolUse entry counts (3 -> 4, async flags). |
| `docs/architecture/harness-capture-contracts.md` | "Notice injection" section with the coverage table (contracts verified 2026-11-09). |
| `docs/projects/mcp-agent-guide.md` | "Orchestrator notices" section. |

## Contracts added or changed

- Hook event names (installed by `eight76 setup`, re-run required): `eight76 hook claude-code PostToolUseNotices`, `eight76 hook cursor postToolUseNotices`, `eight76 hook gemini AfterToolNotices`.
- Hook outputs: Claude `{"hookSpecificOutput":{"hookEventName":"PostToolUse|UserPromptSubmit|Stop","additionalContext":...}}`; Gemini `AfterTool`/`BeforeAgent` same shape; Cursor `{"additional_context":...}`.
- `SessionState.delegating?: { until: number }` (ms).
- `HookSessionApi`: `unseenNotices(id, timeoutMs)`, `markNoticesSeen(id, ids, timeoutMs)`.
- `formatNoticeBlock(notices, nowMs?, omitted = 0)` and the other formatters now live in `@876/projects/notices`.

## Decisions taken during implementation

- Own event name for the catch-all entry: reusing `PostToolUse` would run the full bookkeeping handler (pid scan, credentials, activity updates) for every tool call.
- `Stop` is wired for Claude Code only. The brief's contract (`additionalContext` on Stop continues the conversation) was re-verified in the Claude hooks doc; Codex documents Stop only as `decision: "block"` + `reason`, Cursor's `stop` uses `followup_message` and is not an installed event, Gemini `AfterAgent` has no context injection.
- Codex has no installed hooks (`hooks: null` in its launch profile), so it stays MCP-only even though its PostToolUse/UserPromptSubmit accept `additionalContext`.
- Delivery is claim-based: the server's `seen` result lists only newly marked ids, so only those are shown. This gives exactly-once across the MCP appender and hooks, and fail-open on a failed mark (nothing shown).
- Moved the pure formatters from `mcp/src/notice-appender.ts` to `sdk/src/notices.ts` so the CLI reuses them (single owner); the MCP now imports them and their tests moved to `sdk/src/notices.test.ts`.
- Stop with notices non-terminal-only leaves non-terminal notices unseen for the next PostToolUse/prompt.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `pnpm --filter @876/agent-runtime exec vitest run src/integration src/daemon/notices.test.ts src/daemon/events-route.test.ts` | 7 files, 100 tests passed | Observed |
| `pnpm --filter @876/projects exec vitest run src/notices.test.ts` | 9 passed | Observed |
| `pnpm --filter @876/projects-mcp exec vitest run src/notice-appender.test.ts` | 8 passed | Observed |
| `cd cli && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit` | exit 0, no output | Observed |
| `cd mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit` | exit 0, no output | Observed |
| `pnpm exec eslint` on all changed ts files | clean | Observed |
| `pnpm exec prettier --write` on changed files | formatted | Observed |
| SDK `tsc` | types not checked on this host | Could not run here |

## Out-of-scope edits

- `mcp/src/notice-appender.ts`, `mcp/src/notice-appender.test.ts`, `sdk/src/notices.ts`, `sdk/src/notices.test.ts` — formatter move (see decisions).
- `cli/src/daemon/hook.ts` — `daemonUnseenNotices` / `daemonMarkNoticesSeen` next to the other daemon-for-hook helpers.
- `mcp/templates/hooks/claude-code/settings.example.json`, `mcp/templates/hooks/cursor/hooks.example.json` — templates must equal the generator (test "hook templates stay in sync").
- `docs/architecture/harness-capture-contracts.md` — Prettier also realigned one existing table's whitespace.

## Not done / remaining work

- None for this chunk. Users must re-run `eight76 setup` to install the new hook entries. Opencode/agy/Codex rely on MCP notices.

## Notes for later phases

- Vitest sets `PROJECTS_DAEMON=off` for the CLI package; tests that need the daemon must pass `PROJECTS_DAEMON: 'on'` in `env` (see `fakeDaemon` in `hook-notices.test.ts`).
- Hook entry point for notices on other triggers: `noticeContext(harness, trigger, state, deps, api)` in `hook-run.ts`; extend `NOTICE_HARNESSES` only with documented contracts.

## Orchestrator review

Verdict: **accepted** (2026-11-09; implemented by a Sonnet subagent). Out-of-scope moves (formatters into `sdk/src/notices.ts`, daemon hook helpers, hook templates) accepted. Delivery claims notices through `seen` so the MCP appender and hooks never show one twice; Stop is inert when `stop_hook_active`.
Checks (observed): CLI `src/integration` + daemon notices 97/97; MCP notice-appender/server/delegate-tools 30/30; SDK notices 9/9. Users must re-run `eight76 setup` for the new hook entries (note for 07b docs).
