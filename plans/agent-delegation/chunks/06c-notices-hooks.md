# Chunk 06c — Claude Code hook notices and harness coverage

Parent brief: `briefs/06-orchestrator-notifications.md` — implement **§C only**.
Depends on: 06b.

Files you own: `cli/src/integration/hook-run.ts`, `hook-config.ts`, `hook-normalize.ts`, `sdk/src/agent-session-state.ts` (the `delegating` flag), tests, `docs/architecture/harness-capture-contracts.md` (coverage table), `docs/projects/mcp-agent-guide.md` (notices section).
Not in this chunk: MCP, API.

Done when:

- A sync `PostToolUse` entry returns `''` without network for sessions with no children/delegation in 24 h; active sessions get the notice block as `additionalContext` (daemon first, API second, ≤ 1.5 s).
- `UserPromptSubmit` gives the same block; `Stop` gives the Stop lead line plus terminal notices once, never twice for the same notices.
- Coverage table (harness × mechanism) written from documented contracts only.

Tests to run: `pnpm --filter @876/agent-runtime exec vitest run src/integration`; CLI typecheck once.
Report: `reports/06c-notices-hooks-report.md`
