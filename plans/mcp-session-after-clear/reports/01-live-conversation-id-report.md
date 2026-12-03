# Live conversation id in the MCP server

Issue: PROJ-278

## Summary

The MCP server now reads the pid entry of its own Claude Code ancestor on each tool call. When the entry names another conversation than the environment, that id is used for work authorization, local session state, `session.start`, delegation and guidance keys. On a change the server drops the process-wide current session and the caches tied to it, and adopts the new conversation's session. It does not end the earlier one. Typecheck of the whole package could not run within the memory limit; the changed files were type checked one by one. Two known MCP tests still fail.

## How it works now

- `withLiveWorkSession` (`mcp/src/work-session.ts`) wraps both tool entry points, the gateway and tool authorization. It calls `refreshNativeSession`, which pins the resolved id to the request. Nested calls inherit it. `nativeWorkSessionKey` returns the request thread or pinned id, then the pid entry id, then the environment id.
- The entry is read with `findHarnessPid('claude-code', process.ppid)` and `readPidEntry`. Only the harness pid is cached. Readings run one at a time.
- No override applies for a request `threadId`, Codex or Muse environment ids, `PROJECTS_EXECUTION_ID`, `PROJECTS_CALLER_EXECUTION_ID`, `PROJECTS_DELEGATION_TOKEN`, a bound principal, or a client that is not Claude Code. The client is the request envelope name, else the initialize name, else the environment.
- A missing, unreadable, stale, other-harness or `agex_` entry keeps the environment id.
- When the environment names no conversation, a valid entry supplies the id. Gaining a first id this way drops nothing.
- On a change: the current session, owned and detached children, Brief joins, ended bound organizations, the pid adoption flag, the cached pid entry and the reported role are cleared. The new session comes from the new conversation's local state, or from the entry's execution id when there is no state file.
- `session.start` naming an Issue then follows the existing bucket rules on the hook's session and sends its native ref. For a conversation taken from the pid entry, its recorded model and effort rank above the process flags and environment; a transcript model still ranks first.
- `session.start` now reads and writes the pid entry through the same process inspection, with `registerPid` in place of `updatePidEntry`.

## Changed files

- `mcp/src/work-session.ts`
- `mcp/src/agent-session-tools.ts`
- `mcp/src/client-identity.ts`
- `mcp/src/gateway/index.ts`
- `mcp/src/gateway/session.ts`
- `mcp/src/server.ts`
- `mcp/src/tool-authorization.ts`
- `mcp/src/live-native-session.test.ts` (new)
- `.changeset/mcp-session-after-clear.md` (new, `@876/projects-mcp` patch)

No `sdk` file changed. No agent-facing text was added, so there is no `TODO(guidance)`.

## Checks

All commands ran through `eight76 heavy --class test --memory 1800M --max-wait 15m --` with `NODE_OPTIONS=--max-old-space-size=1536`.

| Command | Result | Evidence |
| --- | --- | --- |
| `pnpm --filter @876/projects-mcp exec vitest run --maxWorkers=1 src/work-session src/agent-session-tools src/gateway src/server src/client-identity src/live-native-session` | 233 passed, 2 failed | observed. The failures are the two named in the Brief: `server.test.ts` "registers an inputSchema for every operation with rich metadata" and `gateway/session.test.ts` "lets a parent end its own direct child ... (PROJ-218)". Not rerun on `main` here. |
| `pnpm --filter @876/projects-mcp exec vitest run --maxWorkers=1 src/tool-authorization src/work-authorization src/delegate-tools src/parent-session-resolution src/module-boundary src/live-guidance src/handlers.parent-resolution` | 75 passed | observed |
| `pnpm --filter @876/projects exec vitest run --maxWorkers=1 src/agent-lineage src/agent-session-state` | 16 passed, 1 file matched | observed |
| `pnpm --filter @876/projects-mcp typecheck` | out of memory at the 1536 MB heap | could-not-run-here. Whether `main` also runs out was not checked. |
| TypeScript API script over the changed source files and the new test (syntax and semantic diagnostics per file, package `tsconfig.json`) | 0 diagnostics in 8 files | observed. This does not check unchanged files. |
| Full MCP test suite, lint, build | none | not-run |
| A real `/clear` in Claude Code against a rebuilt server | none | not-run |

## Known limitations

- Run `pnpm --filter @876/projects-mcp typecheck` on a machine with more memory before merging.
- The reset of the reported role has no test of its own.
- The fallback reading of the entry follows the Brief strictly: if the entry disappears after a change (for example between the SessionEnd and SessionStart hooks), a call in that gap goes back to the environment id.
- If the hook has not yet written the new conversation's session when the first call arrives, no session is adopted eagerly. Gateway calls pick it up from local state later; `session.start` sends the new native ref.
- A clear that happens while a `session.start` is running can still let that call record its execution id on the new entry.
- "One `session.start` on the hook's native ref moves that session" is asserted against a mocked API; the server-side move was not exercised.
- On macOS each Claude Code tool call runs `ps` to check the entry's start time.

## Review by the orchestrator

Diff reviewed, committed and rebased on `main`. Observed afterwards: SDK build passed; MCP typecheck passed; full MCP suite 1097 passed and 3 failed, the same 3 as on `main`; a read-only resolution against a real cleared Claude Code process returned the current conversation id. A real `/clear` against a rebuilt server was not run.
