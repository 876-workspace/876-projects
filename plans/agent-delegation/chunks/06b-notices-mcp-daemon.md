# Chunk 06b — MCP notice appender, status text, daemon notice methods

Parent brief: `briefs/06-orchestrator-notifications.md` — implement **§B and §D only**.
Depends on: 06a.

Files you own: `mcp/src/**` (appender built on the `mcp/src/live-guidance.ts` mechanism, status formatting), `cli/src/daemon/**` (`notices.unseen`, `notices.seen`, route events in `events.next`, `startupUnconfirmed` metadata), tests.
Not in this chunk: Claude Code hooks.

Done when:

- Tool results get the notice block from `guidance/runtime-text.md` §5 (≤ 5 lines + count), checked at most every 15 s (immediately after `delegate*`/`session_*` calls), marked seen, failing open, never altering the tool's own result or error.
- `delegation_status` text uses the status lines from runtime-text §4 with the next-step hint.
- Daemon methods exist with a 10 s cache and tests.

Tests to run: touched MCP and CLI tests; MCP typecheck; CLI typecheck once.
Report: `reports/06b-notices-mcp-daemon-report.md`
