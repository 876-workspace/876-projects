# Run steps in session reads

Issue: PROJ-1084 · Report: `plans/live-agent-list/reports/01-run-steps-in-session-reads.md`

## Objective

The session list carries no Run steps. A single worker session carries only its Brief's step, and that step follows the worker.

## Scope

`apps/api/src/modules/agent-sessions/`, `src/features/agents/presence/`, and any reader of `runSteps` from a list.

## Requirements

- [ ] Merge `origin/feature/low-friction-agent-launches` first.
- [ ] In `agent-session.mapper.ts`, select `stepId` in the `brief` include and move step selection from `mapSession` to an exported `sessionRunSteps(row, briefId)`:

| Session | Steps returned |
| --- | --- |
| Root | All steps of the Run, stored status |
| Worker without a Brief, or with no step on itself or its Brief | None |
| Worker, step `completed` or `canceled` | Its step, unchanged |
| Worker ended `completed` | Its step as `completed` |
| Worker live, step `planned` or `ready` | Its step as `running` |
| Any other worker | Its step, unchanged |

- [ ] The step is the session's own `stepId`, else the Brief's `stepId`.
- [ ] In `agent-session.service.ts`, `list` removes `runSteps` from every session it returns, children included. Single-session reads keep them.
- [ ] Search the API, SDK, CLI, MCP and web for code that reads `runSteps` from a list result. Make it read the single session or the Run, or remove it if nothing uses it. List each one in the report.

Start from `git show origin/fix/proj-1084-every-session-in-a-run-shows-a`, which has both helpers and their tests. Don't cherry-pick it: four files conflict.

## Constraints

- Follow `AGENTS.md`. No compatibility aliases and no version fields.
- Keep only tests that catch a realistic mistake.
- Don't commit, push or start other agents. Leave the changes in the worktree.

## Verification

Run these at the same time:

- `pnpm --filter @876/projects-api exec vitest run src/modules/agent-sessions/`
- `pnpm exec vitest run --config vitest.config.ts src/features/agents/presence`
- `pnpm --filter @876/projects-mcp exec vitest run src/agent-session-tools.test.ts`

Then type check the API with 8 GB: `NODE_OPTIONS=--max-old-space-size=8192 pnpm --filter @876/projects-api typecheck`. Report each result as seen, and compare any failure with the launches branch.

## Deliverables

The uncommitted change and the report.
